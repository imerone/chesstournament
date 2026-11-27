import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import os from 'os'
import fs from 'fs'
import type { IncomingMessage, ServerResponse } from 'http'
import type { AddressInfo } from 'net'

interface CachedSnapshotEntry {
  updatedAt: string
  roster: Record<string, unknown>
}

function getPreferredLanIps(): string[] {
  const ifaces = os.networkInterfaces()
  const candidates: Array<{ ip: string; score: number }> = []

  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue
    const lowerName = name.toLowerCase()
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue
      if (info.address.startsWith('127.') || info.address.startsWith('169.254.')) continue

      let score = 10
      if (lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan')) score += 40
      else if (lowerName.includes('ethernet') || lowerName.includes('eth')) score += 30

      // Deprioritize virtual adapters, WSL, Docker, or Windows hotspot gateway (.137.1)
      if (
        lowerName.includes('vethernet') ||
        lowerName.includes('wsl') ||
        lowerName.includes('virtual') ||
        lowerName.includes('vmware') ||
        lowerName.includes('vbox') ||
        lowerName.includes('docker') ||
        lowerName.includes('local area connection* ')
      ) {
        score -= 35
      }
      if (info.address.startsWith('192.168.137.')) score -= 25
      if (info.address.startsWith('192.168.') || info.address.startsWith('10.')) score += 5

      candidates.push({ ip: info.address, score })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return Array.from(new Set(candidates.map((c) => c.ip)))
}

function stripPiiDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripPiiDeep)
  if (value && typeof value === 'object') {
    const forbidden = new Set(['studentId', 'email', 'phone', 'passwordHash', 'salt', 'resetCode'])
    const clean: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (forbidden.has(k)) continue
      clean[k] = stripPiiDeep(v)
    }
    return clean
  }
  return value
}

function curiusPublicRelayPlugin(): Plugin {
  const cacheDir = path.resolve(__dirname, '.curius-cache')
  const cacheFile = path.join(cacheDir, 'public-snapshots.json')
  const store = new Map<string, CachedSnapshotEntry>()

  try {
    if (fs.existsSync(cacheFile)) {
      const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as Record<string, CachedSnapshotEntry>
      for (const [id, entry] of Object.entries(parsed)) {
        if (id && entry?.roster) store.set(id, entry)
      }
    }
  } catch {
    // Ignore corrupt cache on startup
  }

  const persistStore = () => {
    try {
      fs.mkdirSync(cacheDir, { recursive: true })
      fs.writeFileSync(cacheFile, JSON.stringify(Object.fromEntries(store.entries())), 'utf8')
    } catch {
      // Ignore write error in read-only env
    }
  }

  const attachRoutes = (
    middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void },
    getHttpServer: () => { address: () => string | AddressInfo | null } | null | undefined,
    fallbackPort: number
  ) => {
    middlewares.use((req, res, next) => {
      const urlStr = req.url || '/'
      if (!urlStr.startsWith('/api/public-')) return next()

      const parsedUrl = new URL(urlStr, 'http://localhost')

      if (parsedUrl.pathname === '/api/public-info' && req.method === 'GET') {
        const srv = getHttpServer()
        const addr = srv?.address()
        const boundObj = addr && typeof addr === 'object' ? addr : null
        const port = boundObj?.port || Number(req.headers.host?.split(':')[1]) || fallbackPort
        const boundHost = boundObj?.address || ''
        const lanAccessible = !boundHost || boundHost === '0.0.0.0' || boundHost === '::' || boundHost === '::0'
        const lanIps = getPreferredLanIps()
        const lanOrigins = lanIps.map((ip) => `http://${ip}:${port}`)

        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(
          JSON.stringify({
            ok: true,
            relay: true,
            lanAccessible,
            port,
            lanOrigins,
            preferredOrigin: lanOrigins[0] || null,
          })
        )
        return
      }

      if (parsedUrl.pathname === '/api/public-snapshot' && req.method === 'GET') {
        const tid = parsedUrl.searchParams.get('tournamentId') || ''
        const entry = tid ? store.get(tid) : undefined
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        if (!entry) {
          res.statusCode = 404
          res.end(JSON.stringify({ ok: false, relay: true, error: 'Snapshot not found' }))
          return
        }
        res.statusCode = 200
        res.end(JSON.stringify({ ok: true, relay: true, updatedAt: entry.updatedAt, roster: entry.roster }))
        return
      }

      if (parsedUrl.pathname === '/api/public-snapshot' && req.method === 'POST') {
        const chunks: Buffer[] = []
        let size = 0
        req.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size <= 2_000_000) chunks.push(chunk)
        })
        req.on('end', () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              tournamentId?: string
              roster?: unknown
            }
            const tid = typeof body.tournamentId === 'string' ? body.tournamentId.trim() : ''
            if (!tid || !body.roster || typeof body.roster !== 'object') {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: false, error: 'Missing tournamentId or roster' }))
              return
            }
            const cleanRoster = stripPiiDeep(body.roster) as Record<string, unknown>
            const updatedAt = new Date().toISOString()
            store.set(tid, { updatedAt, roster: cleanRoster })
            persistStore()
            res.statusCode = 200
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: true, relay: true, updatedAt }))
          } catch {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }))
          }
        })
        return
      }

      next()
    })
  }

  return {
    name: 'curius-public-relay',
    configureServer(server) {
      attachRoutes(server.middlewares, () => server.httpServer, server.config.server.port || 5173)
    },
    configurePreviewServer(server) {
      attachRoutes(server.middlewares, () => server.httpServer, 4173)
    },
  }
}

export default defineConfig({
  plugins: [react(), curiusPublicRelayPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  base: '/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 4173,
    host: true,
  },
})
