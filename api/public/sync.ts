import type { VercelRequest, VercelResponse } from '@vercel/node'
import { savePublicTournamentToDb } from '../_lib/publicDb.js'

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
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as {
      tournamentCode?: string
      tournament?: Record<string, unknown>
    }
    const payload = body?.tournament
    const code = body?.tournamentCode || String(payload?.tournamentCode || '')

    if (!code || !payload) {
      return res.status(400).json({ ok: false, error: 'Missing tournamentCode or tournament payload' })
    }

    const result = await savePublicTournamentToDb(code, payload)
    if (!result.ok) {
      const status = result.provider === 'none' ? 503 : result.upstreamError ? 502 : 400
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
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Sync failed',
    })
  }
}
