import type { IncomingMessage, ServerResponse } from 'node:http'
import { URL } from 'node:url'
import {
  authenticateUser,
  changeOwnPassword,
  clearSessionCookie,
  createUserByAdmin,
  deleteUserByAdmin,
  listPublicUsersForAdmin,
  setSessionCookie,
  updateUserByAdmin,
  verifyRequestSession,
  type AuthUserRole,
} from './authDb.js'
import { savePublicTournamentToDb } from './publicDb.js'
import {
  claimOrVerifyPublicCodeOwner,
  readUserWorkspaceFromDb,
  recordPublicCodeOwnerAfterSync,
  saveUserWorkspaceToDb,
} from './workspaceDb.js'

type BodyCarrier = IncomingMessage & { body?: unknown }

export function sendApiJson(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.end(JSON.stringify(data))
}

export async function readApiJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  const carrier = req as BodyCarrier
  if (carrier.body && typeof carrier.body === 'object' && !Buffer.isBuffer(carrier.body)) {
    return carrier.body as Record<string, unknown>
  }
  if (typeof carrier.body === 'string' && carrier.body.trim()) {
    return JSON.parse(carrier.body) as Record<string, unknown>
  }
  if (Buffer.isBuffer(carrier.body) && carrier.body.length > 0) {
    return JSON.parse(carrier.body.toString('utf8')) as Record<string, unknown>
  }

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

export async function handleAuthEndpoint(
  req: IncomingMessage,
  res: ServerResponse,
  action: string
): Promise<void> {
  const normAction = action.trim().toLowerCase()

  if (normAction === 'register' || normAction === 'signup') {
    sendApiJson(res, 403, {
      ok: false,
      error: 'Public registration is disabled. Accounts must be created by an administrator.',
    })
    return
  }

  if (normAction === 'session') {
    if (req.method !== 'GET') {
      sendApiJson(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    const sess = await verifyRequestSession(req)
    if (!sess.ok || !sess.user) {
      if (req.headers.cookie?.includes('curius_sid=')) {
        clearSessionCookie(res, req)
      }
      sendApiJson(res, 200, {
        ok: true,
        authenticated: false,
        user: null,
        error: sess.status === 403 ? sess.error : undefined,
      })
      return
    }
    sendApiJson(res, 200, { ok: true, authenticated: true, user: sess.user })
    return
  }

  if (normAction === 'login') {
    if (req.method !== 'POST') {
      sendApiJson(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    try {
      const body = (await readApiJsonBody(req)) || {}
      const username = String(body.username || body.email || '')
      const password = String(body.password || '')
      const auth = await authenticateUser(username, password)
      if (!auth.ok || !auth.user || !auth.token) {
        sendApiJson(res, auth.status, { ok: false, error: auth.error || 'Authentication failed' })
        return
      }
      setSessionCookie(res, req, auth.token)
      sendApiJson(res, 200, { ok: true, authenticated: true, user: auth.user })
    } catch {
      sendApiJson(res, 400, { ok: false, error: 'Invalid login payload' })
    }
    return
  }

  if (normAction === 'logout') {
    if (req.method !== 'POST') {
      sendApiJson(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    clearSessionCookie(res, req)
    sendApiJson(res, 200, { ok: true })
    return
  }

  if (normAction === 'change-password') {
    if (req.method !== 'POST') {
      sendApiJson(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    const sess = await verifyRequestSession(req)
    if (!sess.ok || !sess.user) {
      sendApiJson(res, sess.status, { ok: false, error: sess.error || 'Authentication required' })
      return
    }
    try {
      const body = (await readApiJsonBody(req)) || {}
      const currentPassword = String(body.currentPassword || '')
      const newPassword = String(body.newPassword || '')
      const changed = await changeOwnPassword(sess.user, currentPassword, newPassword)
      if (!changed.ok || !changed.user || !changed.token) {
        sendApiJson(res, changed.status, { ok: false, error: changed.error || 'Failed to update password' })
        return
      }
      setSessionCookie(res, req, changed.token)
      sendApiJson(res, 200, { ok: true, user: changed.user })
    } catch {
      sendApiJson(res, 400, { ok: false, error: 'Invalid JSON payload' })
    }
    return
  }

  sendApiJson(res, 404, { ok: false, error: 'Auth endpoint not found' })
}

export async function handleAdminUsersEndpoint(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const sess = await verifyRequestSession(req)
  if (!sess.ok || !sess.user) {
    sendApiJson(res, sess.status, { ok: false, error: sess.error || 'Authentication required' })
    return
  }
  if (sess.user.role !== 'admin') {
    sendApiJson(res, 403, { ok: false, error: 'Forbidden: administrator access required' })
    return
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost')

  if (req.method === 'GET') {
    const list = await listPublicUsersForAdmin()
    sendApiJson(res, list.status, list.ok ? { ok: true, users: list.users } : { ok: false, error: list.error })
    return
  }

  if (req.method === 'POST') {
    try {
      const body = (await readApiJsonBody(req)) || {}
      const created = await createUserByAdmin(sess.user, {
        username: String(body.username || ''),
        name: typeof body.name === 'string' ? body.name : undefined,
        password: String(body.password || ''),
        role: body.role as AuthUserRole | undefined,
      })
      sendApiJson(
        res,
        created.status,
        created.ok ? { ok: true, user: created.user } : { ok: false, error: created.error }
      )
    } catch {
      sendApiJson(res, 400, { ok: false, error: 'Invalid JSON payload' })
    }
    return
  }

  if (req.method === 'PATCH') {
    try {
      const body = (await readApiJsonBody(req)) || {}
      const id = String(body.id || parsedUrl.searchParams.get('id') || '')
      const updated = await updateUserByAdmin(sess.user, {
        id,
        name: typeof body.name === 'string' ? body.name : undefined,
        role: body.role as AuthUserRole | undefined,
        isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
        password: typeof body.password === 'string' ? body.password : undefined,
      })
      sendApiJson(
        res,
        updated.status,
        updated.ok ? { ok: true, user: updated.user } : { ok: false, error: updated.error }
      )
    } catch {
      sendApiJson(res, 400, { ok: false, error: 'Invalid JSON payload' })
    }
    return
  }

  if (req.method === 'DELETE') {
    let id = String(parsedUrl.searchParams.get('id') || '')
    if (!id) {
      try {
        const body = (await readApiJsonBody(req)) || {}
        id = String(body.id || '')
      } catch {
        // ignore missing body
      }
    }
    const del = await deleteUserByAdmin(sess.user, id)
    sendApiJson(res, del.status, del.ok ? { ok: true } : { ok: false, error: del.error })
    return
  }

  sendApiJson(res, 405, { ok: false, error: 'Method not allowed' })
}

export async function handleWorkspaceEndpoint(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const sess = await verifyRequestSession(req)
  if (!sess.ok || !sess.user) {
    sendApiJson(res, sess.status, { ok: false, error: sess.error || 'Authentication required' })
    return
  }

  if (req.method === 'GET') {
    const data = await readUserWorkspaceFromDb(sess.user.id)
    if (!data.ok) {
      sendApiJson(res, 502, { ok: false, error: data.error || 'Workspace load failed' })
      return
    }
    sendApiJson(res, 200, {
      ok: true,
      workspace: data.snapshot,
      updatedAt: data.updatedAt,
    })
    return
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    try {
      const body = await readApiJsonBody(req)
      const saved = await saveUserWorkspaceToDb(sess.user.id, body?.workspace ?? body)
      if (!saved.ok) {
        sendApiJson(res, saved.status, { ok: false, error: saved.error })
        return
      }
      sendApiJson(res, 200, {
        ok: true,
        workspace: saved.snapshot,
        updatedAt: saved.updatedAt,
      })
    } catch {
      sendApiJson(res, 400, { ok: false, error: 'Invalid workspace payload' })
    }
    return
  }

  if (req.method === 'DELETE') {
    const parsedUrl = new URL(req.url || '/', 'http://localhost')
    const tournamentId = String(parsedUrl.searchParams.get('tournamentId') || '')
    if (!tournamentId) {
      sendApiJson(res, 400, { ok: false, error: 'Missing tournamentId' })
      return
    }
    const loaded = await readUserWorkspaceFromDb(sess.user.id)
    if (!loaded.ok) {
      sendApiJson(res, 502, { ok: false, error: loaded.error || 'Workspace load failed' })
      return
    }
    const nextWorkspaces = loaded.snapshot.workspaces.filter((ws) => ws.tournament.id !== tournamentId)
    const saved = await saveUserWorkspaceToDb(sess.user.id, {
      ...loaded.snapshot,
      workspaces: nextWorkspaces,
    })
    sendApiJson(
      res,
      saved.status,
      saved.ok ? { ok: true, workspace: saved.snapshot, updatedAt: saved.updatedAt } : { ok: false, error: saved.error }
    )
    return
  }

  sendApiJson(res, 405, { ok: false, error: 'Method not allowed' })
}

export async function handleProtectedPublicSync(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const sess = await verifyRequestSession(req)
  if (!sess.ok || !sess.user) {
    sendApiJson(res, sess.status, { ok: false, error: sess.error || 'Authentication required' })
    return
  }

  try {
    const body = (await readApiJsonBody(req)) as {
      tournamentCode?: string
      tournament?: Record<string, unknown>
    } | null
    const payload = body?.tournament
    const code = body?.tournamentCode || String(payload?.tournamentCode || '')

    if (!code || !payload) {
      sendApiJson(res, 400, { ok: false, error: 'Missing tournamentCode or tournament payload' })
      return
    }

    if (typeof payload.ownerUserId === 'string' && payload.ownerUserId && payload.ownerUserId !== sess.user.id) {
      sendApiJson(res, 403, { ok: false, error: 'Forbidden: cannot publish another user tournament' })
      return
    }

    const ownership = await claimOrVerifyPublicCodeOwner(code, sess.user.id)
    if (!ownership.allowed) {
      sendApiJson(res, ownership.status, { ok: false, error: ownership.error || 'Forbidden' })
      return
    }

    const result = await savePublicTournamentToDb(code, payload)
    if (!result.ok) {
      const status = result.provider === 'none' ? 503 : result.upstreamError ? 502 : 400
      sendApiJson(res, status, {
        ok: false,
        relay: true,
        provider: result.provider,
        error: result.error,
      })
      return
    }

    await recordPublicCodeOwnerAfterSync(code, sess.user.id)
    sendApiJson(res, 200, {
      ok: true,
      relay: true,
      tournamentCode: String(payload.tournamentCode || code).toUpperCase(),
      provider: result.provider,
      updatedAt: result.updatedAt,
    })
  } catch (err) {
    sendApiJson(res, 400, {
      ok: false,
      error: err instanceof Error ? err.message : 'Sync failed',
    })
  }
}
