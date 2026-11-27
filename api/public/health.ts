import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getDbProviderStatus, probePublicDbConnection } from '../_lib/publicDb.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const status = getDbProviderStatus()
  res.setHeader('Cache-Control', 'no-store')
  const wantProbe = req.query?.probe === '1' || req.query?.probe === 'true'
  if (!wantProbe) {
    return res.status(200).json({
      ok: true,
      relay: true,
      ...status,
    })
  }

  const probe = await probePublicDbConnection()
  return res.status(probe.reachable ? 200 : status.databaseConfigured ? 502 : 200).json({
    ok: probe.reachable,
    relay: true,
    ...probe,
  })
}
