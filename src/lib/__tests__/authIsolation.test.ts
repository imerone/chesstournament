// ============================================================================
// SECURITY, AUTHENTICATION, RBAC & PER-USER TOURNAMENT ISOLATION TESTS
// ============================================================================

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import {
  authenticateUser,
  hashPasswordScrypt,
  resetLocalAuthMemoryCacheForTests,
  SESSION_COOKIE_NAME,
  verifyPasswordHash,
  verifySignedSessionToken,
} from '../../../api/_lib/authDb'
import {
  handleAdminUsersEndpoint,
  handleAuthEndpoint,
  handleProtectedPublicSync,
  handleWorkspaceEndpoint,
} from '../../../api/_lib/httpHandlers'
import { resetLocalDbMemoryCacheForTests, readPublicTournamentFromDb } from '../../../api/_lib/publicDb'
import { useWorkspaceStore } from '../../stores/workspaceStore'

function createMockReq(options: {
  method: string
  url: string
  headers?: Record<string, string>
  body?: unknown
}): IncomingMessage {
  const emitter = new EventEmitter() as IncomingMessage & { body?: unknown }
  emitter.method = options.method
  emitter.url = options.url
  emitter.headers = options.headers || {}
  if (options.body !== undefined) {
    emitter.body = options.body
  }
  return emitter
}

function createMockRes(): {
  res: ServerResponse
  getStatus: () => number
  getHeaders: () => Record<string, string | string[]>
  getJson: <T = any>() => T
} {
  const headers: Record<string, string | string[]> = {}
  let statusCode = 200
  let rawBody = ''

  const res = {
    set statusCode(code: number) {
      statusCode = code
    },
    get statusCode() {
      return statusCode
    },
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = value
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()]
    },
    end(chunk?: string | Buffer) {
      if (chunk) rawBody += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : chunk
      return this
    },
  } as unknown as ServerResponse

  return {
    res,
    getStatus: () => statusCode,
    getHeaders: () => headers,
    getJson: <T = any>() => JSON.parse(rawBody || '{}') as T,
  }
}

function extractSessionCookie(headers: Record<string, string | string[]>): string {
  const raw = headers['set-cookie']
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  for (const item of list) {
    if (item.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      return item.split(';')[0]
    }
  }
  return ''
}

describe('Server Scrypt Auth, Cookie Signing, Disabled Accounts & Multi-Tenant API Isolation', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'curius-auth-test-'))
  const origCwd = process.cwd()
  const savedEnv = { ...process.env }

  beforeEach(() => {
    vi.restoreAllMocks()
    process.chdir(tmpRoot)
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_SECRET_KEY
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.POSTGRES_URL
    delete process.env.DATABASE_URL
    delete process.env.KV_REST_API_URL
    delete process.env.KV_REST_API_TOKEN
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    delete process.env.VERCEL
    process.env.CURIUS_CACHE_DIR = path.join(tmpRoot, '.curius-cache')
    process.env.AUTH_SESSION_SECRET = 'test-hmac-secret-at-least-32-chars-long!'
    process.env.CURIUS_ADMIN_USERNAME = 'admin'
    process.env.CURIUS_ADMIN_PASSWORD = 'AdminStrongPassword!2026'

    fs.rmSync(path.join(tmpRoot, '.curius-cache'), { recursive: true, force: true })
    resetLocalAuthMemoryCacheForTests()
    resetLocalDbMemoryCacheForTests()
  })

  afterAll(() => {
    process.chdir(origCwd)
    process.env = savedEnv
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  })

  it('hashes passwords securely using salted scrypt and detects tampered session tokens', async () => {
    const hash1 = await hashPasswordScrypt('OrganizerPass#99')
    const hash2 = await hashPasswordScrypt('OrganizerPass#99')

    expect(hash1.startsWith('scrypt$')).toBe(true)
    expect(hash1).not.toBe(hash2) // unique per-user random salt
    expect(await verifyPasswordHash('OrganizerPass#99', hash1)).toBe(true)
    expect(await verifyPasswordHash('WrongPass#99', hash1)).toBe(false)

    const auth = await authenticateUser('admin', 'AdminStrongPassword!2026')
    expect(auth.ok).toBe(true)
    expect(auth.token).toBeTruthy()
    expect(verifySignedSessionToken(auth.token)).not.toBeNull()

    // Tampered token signature must fail verification
    const [payloadB64, sigB64] = auth.token!.split('.')
    const tamperedPayload = Buffer.from(
      JSON.stringify({ uid: 'fake-admin', role: 'admin', tv: 1, iat: 9999999999, exp: 9999999999 })
    ).toString('base64url')
    expect(verifySignedSessionToken(`${tamperedPayload}.${sigB64}`)).toBeNull()
    expect(verifySignedSessionToken(`${payloadB64}.invalidSig`)).toBeNull()
  })

  it('blocks public registration endpoints with 403 and protects all private endpoints against anonymous access', async () => {
    for (const action of ['register', 'signup']) {
      const mRes = createMockRes()
      await handleAuthEndpoint(
        createMockReq({
          method: 'POST',
          url: `/api/auth/${action}`,
          body: { username: 'attacker', password: 'Password123!' },
        }),
        mRes.res,
        action
      )
      expect(mRes.getStatus()).toBe(403)
      expect(mRes.getJson().ok).toBe(false)
    }

    // Anonymous /session returns authenticated: false cleanly
    const sessRes = createMockRes()
    await handleAuthEndpoint(createMockReq({ method: 'GET', url: '/api/auth/session' }), sessRes.res, 'session')
    expect(sessRes.getStatus()).toBe(200)
    expect(sessRes.getJson().authenticated).toBe(false)

    // Anonymous requests to private APIs must return 401
    const adminRes = createMockRes()
    await handleAdminUsersEndpoint(createMockReq({ method: 'GET', url: '/api/admin/users' }), adminRes.res)
    expect(adminRes.getStatus()).toBe(401)

    const wsRes = createMockRes()
    await handleWorkspaceEndpoint(createMockReq({ method: 'GET', url: '/api/workspace' }), wsRes.res)
    expect(wsRes.getStatus()).toBe(401)

    const syncRes = createMockRes()
    await handleProtectedPublicSync(
      createMockReq({
        method: 'POST',
        url: '/api/public/sync',
        body: { tournamentCode: 'ABCD12', tournament: { tournamentCode: 'ABCD12', tournamentName: 'X', players: [] } },
      }),
      syncRes.res
    )
    expect(syncRes.getStatus()).toBe(401)
  })

  it('enforces admin user creation, unique username, disable revocation, and strict per-user tournament isolation', async () => {
    // 1. Admin logs in cleanly
    const loginRes = createMockRes()
    await handleAuthEndpoint(
      createMockReq({
        method: 'POST',
        url: '/api/auth/login',
        body: { username: 'admin', password: 'AdminStrongPassword!2026' },
      }),
      loginRes.res,
      'login'
    )
    expect(loginRes.getStatus()).toBe(200)
    const adminCookie = extractSessionCookie(loginRes.getHeaders())
    expect(adminCookie).toContain(`${SESSION_COOKIE_NAME}=`)

    // 2. Admin creates User A & User B with unique usernames and passwords
    const createARes = createMockRes()
    await handleAdminUsersEndpoint(
      createMockReq({
        method: 'POST',
        url: '/api/admin/users',
        headers: { cookie: adminCookie },
        body: { username: 'Coach_Alpha', name: 'Coach Alpha', password: 'AlphaPass!2026', role: 'user' },
      }),
      createARes.res
    )
    expect(createARes.getStatus()).toBe(201)
    const userA = createARes.getJson().user
    expect(userA.username).toBe('coach_alpha')
    expect(createARes.getJson().user.passwordHash).toBeUndefined()

    // Duplicate username (case-insensitive) is rejected with 409
    const dupRes = createMockRes()
    await handleAdminUsersEndpoint(
      createMockReq({
        method: 'POST',
        url: '/api/admin/users',
        headers: { cookie: adminCookie },
        body: { username: 'COACH_ALPHA', name: 'Dup', password: 'AnotherPass!2026', role: 'user' },
      }),
      dupRes.res
    )
    expect(dupRes.getStatus()).toBe(409)

    const createBRes = createMockRes()
    await handleAdminUsersEndpoint(
      createMockReq({
        method: 'POST',
        url: '/api/admin/users',
        headers: { cookie: adminCookie },
        body: { username: 'coach_beta', name: 'Coach Beta', password: 'BetaPass!2026', role: 'user' },
      }),
      createBRes.res
    )
    expect(createBRes.getStatus()).toBe(201)
    const userB = createBRes.getJson().user

    // 3. Log in as User A & User B
    const loginA = createMockRes()
    await handleAuthEndpoint(
      createMockReq({
        method: 'POST',
        url: '/api/auth/login',
        body: { username: 'coach_alpha', password: 'AlphaPass!2026' },
      }),
      loginA.res,
      'login'
    )
    expect(loginA.getStatus()).toBe(200)
    const cookieA = extractSessionCookie(loginA.getHeaders())

    const loginB = createMockRes()
    await handleAuthEndpoint(
      createMockReq({
        method: 'POST',
        url: '/api/auth/login',
        body: { username: 'coach_beta', password: 'BetaPass!2026' },
      }),
      loginB.res,
      'login'
    )
    expect(loginB.getStatus()).toBe(200)
    const cookieB = extractSessionCookie(loginB.getHeaders())

    // 4. Non-admin User A must get 403 on /api/admin/users
    const userAAdminAttempt = createMockRes()
    await handleAdminUsersEndpoint(
      createMockReq({ method: 'GET', url: '/api/admin/users', headers: { cookie: cookieA } }),
      userAAdminAttempt.res
    )
    expect(userAAdminAttempt.getStatus()).toBe(403)

    // 5. User A saves Tournament A; User B saves Tournament B
    const putARes = createMockRes()
    await handleWorkspaceEndpoint(
      createMockReq({
        method: 'PUT',
        url: '/api/workspace',
        headers: { cookie: cookieA },
        body: {
          workspace: {
            workspaces: [
              {
                isActive: true,
                tournament: {
                  id: 't-alpha-1',
                  name: 'Alpha Private Open',
                  publicCode: 'ALPH01',
                },
              },
            ],
            globalTeams: [],
            globalPlayers: [],
            globalParticipants: [],
            savedTemplates: [],
            auditLog: [],
          },
        },
      }),
      putARes.res
    )
    expect(putARes.getStatus()).toBe(200)
    expect(putARes.getJson().workspace.workspaces[0].tournament.ownerUserId).toBe(userA.id)

    const putBRes = createMockRes()
    await handleWorkspaceEndpoint(
      createMockReq({
        method: 'PUT',
        url: '/api/workspace',
        headers: { cookie: cookieB },
        body: {
          workspace: {
            workspaces: [
              {
                isActive: true,
                tournament: {
                  id: 't-beta-1',
                  name: 'Beta Private Cup',
                  publicCode: 'BETA02',
                },
              },
            ],
            globalTeams: [],
            globalPlayers: [],
            globalParticipants: [],
            savedTemplates: [],
            auditLog: [],
          },
        },
      }),
      putBRes.res
    )
    expect(putBRes.getStatus()).toBe(200)

    // User B GET /api/workspace sees ONLY Beta Private Cup, never Alpha Private Open
    const getBRes = createMockRes()
    await handleWorkspaceEndpoint(
      createMockReq({ method: 'GET', url: '/api/workspace', headers: { cookie: cookieB } }),
      getBRes.res
    )
    expect(getBRes.getStatus()).toBe(200)
    const bTours = getBRes.getJson().workspace.workspaces
    expect(bTours).toHaveLength(1)
    expect(bTours[0].tournament.id).toBe('t-beta-1')

    // Cross-tenant hijack check: User B claiming User A's ownerUserId in PUT /api/workspace returns 403
    const crossPut = createMockRes()
    await handleWorkspaceEndpoint(
      createMockReq({
        method: 'PUT',
        url: '/api/workspace',
        headers: { cookie: cookieB },
        body: {
          workspace: {
            workspaces: [{ isActive: true, tournament: { id: 't-alpha-1', ownerUserId: userA.id, name: 'Stolen' } }],
            globalTeams: [],
            globalPlayers: [],
            globalParticipants: [],
            savedTemplates: [],
            auditLog: [],
          },
        },
      }),
      crossPut.res
    )
    expect(crossPut.getStatus()).toBe(403)

    // 6. Public QR Sync & Ownership Protection
    const syncARes = createMockRes()
    await handleProtectedPublicSync(
      createMockReq({
        method: 'POST',
        url: '/api/public/sync',
        headers: { cookie: cookieA },
        body: {
          tournamentCode: 'ALPH01',
          tournament: {
            tournamentCode: 'ALPH01',
            ownerUserId: userA.id,
            tournamentName: 'Alpha Private Open',
            date: '2026-11-29',
            players: [],
          },
        },
      }),
      syncARes.res
    )
    expect(syncARes.getStatus()).toBe(200)

    // User B cannot overwrite User A's public tournament code ALPH01
    const syncHijackRes = createMockRes()
    await handleProtectedPublicSync(
      createMockReq({
        method: 'POST',
        url: '/api/public/sync',
        headers: { cookie: cookieB },
        body: {
          tournamentCode: 'ALPH01',
          tournament: {
            tournamentCode: 'ALPH01',
            tournamentName: 'Hijacked Cup',
            players: [],
          },
        },
      }),
      syncHijackRes.res
    )
    expect(syncHijackRes.getStatus()).toBe(403)

    // Sanitized public tournament read remains intact and omits ownerUserId
    const pubRead = await readPublicTournamentFromDb('ALPH01')
    expect(pubRead.ok).toBe(true)
    expect(pubRead.entry?.tournament.tournamentName).toBe('Alpha Private Open')
    expect(pubRead.entry?.tournament.ownerUserId).toBeUndefined()

    // 7. Admin disables User A -> active cookie is IMMEDIATELY revoked across session & workspace APIs
    const disableRes = createMockRes()
    await handleAdminUsersEndpoint(
      createMockReq({
        method: 'PATCH',
        url: '/api/admin/users',
        headers: { cookie: adminCookie },
        body: { id: userA.id, isActive: false },
      }),
      disableRes.res
    )
    expect(disableRes.getStatus()).toBe(200)
    expect(disableRes.getJson().user.isActive).toBe(false)

    // Existing User A cookie immediately fails session & workspace checks
    const revokedWsRes = createMockRes()
    await handleWorkspaceEndpoint(
      createMockReq({ method: 'GET', url: '/api/workspace', headers: { cookie: cookieA } }),
      revokedWsRes.res
    )
    expect(revokedWsRes.getStatus()).toBe(403)

    const disabledLoginRes = createMockRes()
    await handleAuthEndpoint(
      createMockReq({
        method: 'POST',
        url: '/api/auth/login',
        body: { username: 'coach_alpha', password: 'AlphaPass!2026' },
      }),
      disabledLoginRes.res,
      'login'
    )
    expect(disabledLoginRes.getStatus()).toBe(403)

    // 8. Admin resets User B password -> old cookie B immediately fails (tokenVersion bumped)
    const resetBRes = createMockRes()
    await handleAdminUsersEndpoint(
      createMockReq({
        method: 'PATCH',
        url: '/api/admin/users',
        headers: { cookie: adminCookie },
        body: { id: userB.id, password: 'NewBetaPassword!2027' },
      }),
      resetBRes.res
    )
    expect(resetBRes.getStatus()).toBe(200)

    const staleBWs = createMockRes()
    await handleWorkspaceEndpoint(
      createMockReq({ method: 'GET', url: '/api/workspace', headers: { cookie: cookieB } }),
      staleBWs.res
    )
    expect(staleBWs.getStatus()).toBe(401)
  })

  it('isolates Zustand workspaceStore per authenticated user ID without cross-user contamination', async () => {
    await useWorkspaceStore.getState().initializeForUser({ id: 'usr-a', name: 'Alice', role: 'user' })
    useWorkspaceStore.getState().createWorkspace({
      name: 'Alice Cup',
      venue: 'Hall A',
      arbiter: 'Alice',
      organization: 'Club A',
      date: '2026-12-01',
      format: 'swiss',
      tournamentType: 'individual',
      rankingMode: 'points',
      colorMode: 'alternating',
      teamIds: [],
      participantIds: [],
    })
    expect(useWorkspaceStore.getState().workspaces).toHaveLength(1)
    expect(useWorkspaceStore.getState().workspaces[0].tournament.ownerUserId).toBe('usr-a')

    await useWorkspaceStore.getState().clearUserSessionData()
    expect(useWorkspaceStore.getState().workspaces).toHaveLength(0)

    await useWorkspaceStore.getState().initializeForUser({ id: 'usr-b', name: 'Bob', role: 'user' })
    expect(useWorkspaceStore.getState().workspaces).toHaveLength(0)
  })
})
