import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getDbProviderStatus, readPublicTournamentFromDb } from '../../_lib/publicDb.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' })
  }

  const rawCode = Array.isArray(req.query.code) ? req.query.code[0] : req.query.code
  const code = (rawCode || '').trim().toUpperCase()
  if (!code) {
    return res.status(400).json({ ok: false, error: 'Missing tournament public code' })
  }

  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return res.status(503).json({
      ok: false,
      relay: true,
      databaseConfigured: false,
      error: 'Shared database is not configured.',
    })
  }

  const lookup = await readPublicTournamentFromDb(code)
  if (lookup.upstreamError) {
    return res.status(502).json({
      ok: false,
      relay: true,
      provider: lookup.provider,
      error: lookup.error || 'Database lookup failed',
    })
  }
  if (!lookup.entry) {
    return res.status(404).json({ ok: false, relay: true, error: 'Tournament not found' })
  }

  return res.status(200).json({
    ok: true,
    relay: true,
    updatedAt: lookup.entry.updatedAt,
    tournament: lookup.entry.tournament,
  })
}
