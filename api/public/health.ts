import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getDbProviderStatus } from '../_lib/publicDb.js'

export default function handler(_req: VercelRequest, res: VercelResponse) {
  const status = getDbProviderStatus()
  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json({
    ok: true,
    relay: true,
    ...status,
  })
}
