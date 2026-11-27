import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getDbProviderStatus, getPublicTournamentFromDb } from '../../../../_lib/publicDb.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' })
  }

  const rawCode = Array.isArray(req.query.code) ? req.query.code[0] : req.query.code
  const rawPlayer = Array.isArray(req.query.playerCode) ? req.query.playerCode[0] : req.query.playerCode
  const code = (rawCode || '').trim().toUpperCase()
  const playerCode = (rawPlayer || '').trim().toUpperCase()

  if (!code || !playerCode) {
    return res.status(400).json({ ok: false, error: 'Missing tournament or player code' })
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

  const entry = await getPublicTournamentFromDb(code)
  if (!entry) {
    return res.status(404).json({ ok: false, relay: true, error: 'Tournament not found' })
  }

  const players = Array.isArray(entry.tournament.players)
    ? (entry.tournament.players as Array<Record<string, unknown>>)
    : []
  const matched = players.find((p) => String(p.playerCode || '').toUpperCase() === playerCode) || null
  if (!matched) {
    return res.status(404).json({ ok: false, relay: true, error: 'Player not found in tournament' })
  }

  return res.status(200).json({
    ok: true,
    relay: true,
    updatedAt: entry.updatedAt,
    tournament: entry.tournament,
    player: matched,
  })
}
