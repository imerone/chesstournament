import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import os from 'os'
import type { IncomingMessage, ServerResponse } from 'http'
import type { AddressInfo } from 'net'
import {
  getDbProviderStatus,
  probePublicDbConnection,
  readPublicTournamentFromDb,
  savePublicTournamentToDb,
} from './api/_lib/publicDb'

const SERVER_DB_ENV_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'POSTGRES_URL',
  'DATABASE_URL',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
] as const

/**
 * Loads DB credentials from `.env` / `.env.local` exclusively into Node's `process.env`
 * for Vite's dev/preview server middleware, keeping secrets out of frontend client bundles.
 */
function loadServerDbEnv(mode: string): void {
  const loaded = loadEnv(mode, process.cwd(), '')
  for (const key of SERVER_DB_ENV_KEYS) {
    if (!process.env[key] && loaded[key]) {
      process.env[key] = loaded[key]
    }
  }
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

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.end(JSON.stringify(data))
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size <= 2_000_000) chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function curiusPublicApiPlugin(): Plugin {
  const attachRoutes = (
    middlewares: { use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void },
    getHttpServer: () => { address: () => string | AddressInfo | null } | null | undefined,
    fallbackPort: number
  ) => {
    middlewares.use((req, res, next) => {
      const urlStr = req.url || '/'
      if (!urlStr.startsWith('/api/public')) return next()

      const parsedUrl = new URL(urlStr, 'http://localhost')
      const pathname = parsedUrl.pathname

      if (pathname === '/api/public-info' && req.method === 'GET') {
        const srv = getHttpServer()
        const addr = srv?.address()
        const boundObj = addr && typeof addr === 'object' ? addr : null
        const port = boundObj?.port || Number(req.headers.host?.split(':')[1]) || fallbackPort
        const boundHost = boundObj?.address || ''
        const lanAccessible = !boundHost || boundHost === '0.0.0.0' || boundHost === '::' || boundHost === '::0'
        const lanIps = getPreferredLanIps()
        const lanOrigins = lanIps.map((ip) => `http://${ip}:${port}`)

        return sendJson(res, 200, {
          ok: true,
          relay: true,
          lanAccessible,
          port,
          lanOrigins,
          preferredOrigin: lanOrigins[0] || null,
        })
      }

      if (pathname === '/api/public/health' && req.method === 'GET') {
        const wantProbe = parsedUrl.searchParams.get('probe') === '1' || parsedUrl.searchParams.get('probe') === 'true'
        if (!wantProbe) {
          return sendJson(res, 200, {
            ok: true,
            relay: true,
            ...getDbProviderStatus(),
          })
        }
        void (async () => {
          const probe = await probePublicDbConnection()
          return sendJson(res, probe.reachable ? 200 : probe.databaseConfigured ? 502 : 200, {
            ok: probe.reachable,
            relay: true,
            ...probe,
          })
        })()
        return
      }

      if (pathname === '/api/public/sync' && req.method === 'POST') {
        void (async () => {
          try {
            const body = (await readJsonBody(req)) as {
              tournamentCode?: string
              tournament?: Record<string, unknown>
            }
            const payload = body?.tournament
            const code = body?.tournamentCode || String(payload?.tournamentCode || '')
            if (!code || !payload) {
              return sendJson(res, 400, { ok: false, error: 'Missing tournamentCode or tournament payload' })
            }
            const result = await savePublicTournamentToDb(code, payload)
            if (!result.ok) {
              const status = result.provider === 'none' ? 503 : result.upstreamError ? 502 : 400
              return sendJson(res, status, {
                ok: false,
                relay: true,
                provider: result.provider,
                error: result.error,
              })
            }
            return sendJson(res, 200, {
              ok: true,
              relay: true,
              tournamentCode: String(payload.tournamentCode || code).toUpperCase(),
              provider: result.provider,
              updatedAt: result.updatedAt,
            })
          } catch {
            return sendJson(res, 400, { ok: false, error: 'Invalid JSON payload' })
          }
        })()
        return
      }

      // Match /api/public/t/:code and /api/public/t/:code/p/:playerCode
      const playerMatch = pathname.match(/^\/api\/public\/t\/([A-Za-z0-9_-]+)\/p\/([A-Za-z0-9_-]+)\/?$/)
      if (playerMatch && req.method === 'GET') {
        void (async () => {
          const status = getDbProviderStatus()
          if (!status.databaseConfigured) {
            return sendJson(res, 503, { ok: false, relay: true, databaseConfigured: false, error: 'Shared database is not configured.' })
          }
          const code = decodeURIComponent(playerMatch[1]).toUpperCase()
          const pCode = decodeURIComponent(playerMatch[2]).toUpperCase()
          const lookup = await readPublicTournamentFromDb(code)
          if (lookup.upstreamError) {
            return sendJson(res, 502, { ok: false, relay: true, provider: lookup.provider, error: lookup.error || 'Database lookup failed' })
          }
          if (!lookup.entry) return sendJson(res, 404, { ok: false, relay: true, error: 'Tournament not found' })
          const players = Array.isArray(lookup.entry.tournament.players)
            ? (lookup.entry.tournament.players as Array<Record<string, unknown>>)
            : []
          const player = players.find((p) => String(p.playerCode || '').toUpperCase() === pCode) || null
          if (!player) return sendJson(res, 404, { ok: false, relay: true, error: 'Player not found' })
          return sendJson(res, 200, {
            ok: true,
            relay: true,
            updatedAt: lookup.entry.updatedAt,
            tournament: lookup.entry.tournament,
            player,
          })
        })()
        return
      }

      const tourMatch = pathname.match(/^\/api\/public\/t\/([A-Za-z0-9_-]+)\/?$/)
      if (tourMatch && req.method === 'GET') {
        void (async () => {
          const status = getDbProviderStatus()
          if (!status.databaseConfigured) {
            return sendJson(res, 503, { ok: false, relay: true, databaseConfigured: false, error: 'Shared database is not configured.' })
          }
          const code = decodeURIComponent(tourMatch[1]).toUpperCase()
          const lookup = await readPublicTournamentFromDb(code)
          if (lookup.upstreamError) {
            return sendJson(res, 502, { ok: false, relay: true, provider: lookup.provider, error: lookup.error || 'Database lookup failed' })
          }
          if (!lookup.entry) return sendJson(res, 404, { ok: false, relay: true, error: 'Tournament not found' })
          return sendJson(res, 200, {
            ok: true,
            relay: true,
            updatedAt: lookup.entry.updatedAt,
            tournament: lookup.entry.tournament,
          })
        })()
        return
      }

      next()
    })
  }

  return {
    name: 'curius-public-api',
    configureServer(server) {
      loadServerDbEnv(server.config.mode)
      attachRoutes(server.middlewares, () => server.httpServer, server.config.server.port || 5173)
    },
    configurePreviewServer(server) {
      loadServerDbEnv(server.config.mode)
      attachRoutes(server.middlewares, () => server.httpServer, 4173)
    },
  }
}

export default defineConfig({
  plugins: [react(), curiusPublicApiPlugin()],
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
