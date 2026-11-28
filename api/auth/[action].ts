import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleAuthEndpoint } from '../_lib/httpHandlers.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  const rawAction = Array.isArray(req.query.action) ? req.query.action[0] : req.query.action
  await handleAuthEndpoint(req, res, String(rawAction || ''))
}
