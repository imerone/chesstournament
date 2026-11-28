import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleWorkspaceEndpoint } from '../_lib/httpHandlers.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  await handleWorkspaceEndpoint(req, res)
}
