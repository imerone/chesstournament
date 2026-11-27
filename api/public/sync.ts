import type { VercelRequest, VercelResponse } from '@vercel/node'
import { savePublicTournamentToDb } from '../_lib/publicDb.js'

async function readParsedSyncBody(req: VercelRequest): Promise<Record<string, unknown> | null> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>
  }
  if (Buffer.isBuffer(req.body) && req.body.length > 0) {
    return JSON.parse(req.body.toString('utf8')) as Record<string, unknown>
  }
  // Fallback for runtimes that leave req.body unparsed on incoming streams
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > 4_000_000) throw new Error('Payload too large')
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  return text ? (JSON.parse(text) as Record<string, unknown>) : null
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    return res.status(204).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' })
  }

  try {
    const body = (await readParsedSyncBody(req)) as {
      tournamentCode?: string
      tournament?: Record<string, unknown>
    } | null
    const payload = body?.tournament
    const code = body?.tournamentCode || String(payload?.tournamentCode || '')

    if (!code || !payload) {
      return res.status(400).json({ ok: false, error: 'Missing tournamentCode or tournament payload' })
    }

    const result = await savePublicTournamentToDb(code, payload)
    if (!result.ok) {
      const status = result.provider === 'none' ? 503 : result.upstreamError ? 502 : 400
      console.warn(`[curius/sync] failed (${status}) provider=${result.provider}: ${result.error}`)
      return res.status(status).json({
        ok: false,
        relay: true,
        provider: result.provider,
        error: result.error,
      })
    }

    return res.status(200).json({
      ok: true,
      relay: true,
      tournamentCode: String(payload.tournamentCode || code).toUpperCase(),
      provider: result.provider,
      updatedAt: result.updatedAt,
    })
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Sync failed',
    })
  }
}
