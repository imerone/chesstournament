import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleProtectedPublicSync } from '../_lib/httpHandlers.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' })
  }

  await handleProtectedPublicSync(req, res)
}
