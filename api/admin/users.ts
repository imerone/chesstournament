import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleAdminUsersEndpoint } from '../_lib/httpHandlers.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  await handleAdminUsersEndpoint(req, res)
}
