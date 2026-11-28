import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { neon } from '@neondatabase/serverless'
import {
  buildSupabaseHeaders,
  formatNetworkError,
  formatSupabaseHttpError,
  getDbProviderStatus,
  getPostgresUrl,
  getRedisEnv,
  getSupabaseEnv,
  redactSecretText,
  validateSupabaseApiUrl,
  type DbProviderKind,
} from './publicDb.js'

export type AuthUserRole = 'admin' | 'arbiter' | 'user'

export interface ServerUserRecord {
  id: string
  username: string
  name: string
  role: AuthUserRole
  isActive: boolean
  passwordHash: string
  tokenVersion: number
  mustChangePassword: boolean
  createdBy: string | null
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
}

export type PublicUserView = Omit<ServerUserRecord, 'passwordHash'>

export interface SessionTokenPayload {
  uid: string
  role: AuthUserRole
  tv: number
  iat: number
  exp: number
}

export const SESSION_COOKIE_NAME = 'curius_sid'
export const SESSION_TTL_SECONDS = 12 * 60 * 60 // 12 hours
const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_KEYLEN = 64

function getLocalAuthDir(): string {
  return process.env.CURIUS_CACHE_DIR
    ? path.resolve(process.env.CURIUS_CACHE_DIR)
    : path.resolve(process.cwd(), '.curius-cache')
}

function getLocalUsersFile(): string {
  return path.join(getLocalAuthDir(), 'users.json')
}

function getLocalSecretFile(): string {
  return path.join(getLocalAuthDir(), '.session-secret')
}

let pgUsersSchemaReady = false
let cachedLocalUsers: ServerUserRecord[] | null = null
let bootstrapPromise: Promise<void> | null = null

export function toPublicUserView(u: ServerUserRecord): PublicUserView {
  const { passwordHash: _omitted, ...safe } = u
  return safe
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase()
}

export function validateUsername(raw: string): { ok: boolean; normalized: string; error?: string } {
  const normalized = normalizeUsername(raw || '')
  if (!normalized || normalized.length < 2 || normalized.length > 48) {
    return { ok: false, normalized, error: 'Username must be 2–48 characters.' }
  }
  if (!/^[a-z0-9][a-z0-9._@-]{1,47}$/.test(normalized)) {
    return {
      ok: false,
      normalized,
      error: 'Username may only contain letters, numbers, dots, underscores, @, or hyphens.',
    }
  }
  return { ok: true, normalized }
}

export function validatePasswordStrength(raw: string): { ok: boolean; error?: string } {
  if (typeof raw !== 'string' || raw.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' }
  }
  if (raw.length > 128) {
    return { ok: false, error: 'Password cannot exceed 128 characters.' }
  }
  return { ok: true }
}

export async function hashPasswordScrypt(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, key) => {
        if (err) reject(err)
        else resolve(key)
      }
    )
  })
  return `scrypt$${SCRYPT_N}$${salt}$${derived.toString('hex')}`
}

export async function verifyPasswordHash(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$')
    if (parts.length !== 4) return false
    const N = Number(parts[1]) || SCRYPT_N
    const salt = parts[2]
    const expectedHex = parts[3]
    if (!salt || !expectedHex) return false
    const expectedBuf = Buffer.from(expectedHex, 'hex')
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, salt, expectedBuf.length, { N, r: SCRYPT_R, p: SCRYPT_P }, (err, key) => {
        if (err) reject(err)
        else resolve(key)
      })
    })
    return derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf)
  }

  // Optional compatibility for PBKDF2 stored format: pbkdf2$iterations$saltHex$hashHex
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$')
    if (parts.length !== 4) return false
    const iterations = Number(parts[1]) || 100_000
    const saltBuf = Buffer.from(parts[2], 'hex')
    const expectedBuf = Buffer.from(parts[3], 'hex')
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.pbkdf2(password, saltBuf, iterations, expectedBuf.length, 'sha256', (err, key) => {
        if (err) reject(err)
        else resolve(key)
      })
    })
    return derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf)
  }

  return false
}

function getSessionSigningKey(): Buffer {
  const explicit = (process.env.AUTH_SESSION_SECRET || process.env.SESSION_SECRET || '').trim()
  if (explicit) {
    return crypto.createHash('sha256').update(explicit).digest()
  }

  const dbSecret = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ''
  ).trim()

  if (dbSecret) {
    return crypto.createHmac('sha256', dbSecret).update('curius-session-signing-v1').digest()
  }

  if (!process.env.VERCEL) {
    try {
      const secretFile = getLocalSecretFile()
      if (fs.existsSync(secretFile)) {
        const hex = fs.readFileSync(secretFile, 'utf8').trim()
        if (hex.length >= 32) return Buffer.from(hex, 'hex')
      }
      fs.mkdirSync(getLocalAuthDir(), { recursive: true })
      const generated = crypto.randomBytes(32)
      fs.writeFileSync(secretFile, generated.toString('hex'), { mode: 0o600 })
      return generated
    } catch {
      // Ephemeral process secret fallback if filesystem is strictly read-only in dev
      return crypto.createHash('sha256').update(`${process.cwd()}|${process.pid}`).digest()
    }
  }

  throw new Error('AUTH_SESSION_SECRET or server DB secret is required on Vercel.')
}

export function signSessionToken(user: Pick<ServerUserRecord, 'id' | 'role' | 'tokenVersion'>): string {
  const nowSec = Math.floor(Date.now() / 1000)
  const payload: SessionTokenPayload = {
    uid: user.id,
    role: user.role,
    tv: user.tokenVersion,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = crypto.createHmac('sha256', getSessionSigningKey()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifySignedSessionToken(token: string | null | undefined): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null
  const dotIdx = token.indexOf('.')
  if (dotIdx <= 0) return null
  const encoded = token.slice(0, dotIdx)
  const providedSig = token.slice(dotIdx + 1)
  if (!encoded || !providedSig) return null

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSigningKey())
      .update(encoded)
      .digest('base64url')
    const providedBuf = Buffer.from(providedSig, 'utf8')
    const expectedBuf = Buffer.from(expectedSig, 'utf8')
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload
    if (!parsed?.uid || typeof parsed.exp !== 'number' || typeof parsed.tv !== 'number') {
      return null
    }
    const nowSec = Math.floor(Date.now() / 1000)
    if (nowSec > parsed.exp) return null
    return parsed
  } catch {
    return null
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!cookieHeader) return out
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    const k = part.slice(0, eq).trim()
    const v = part.slice(eq + 1).trim()
    if (k) {
      try {
        out[k] = decodeURIComponent(v)
      } catch {
        out[k] = v
      }
    }
  }
  return out
}

function isHttpsRequest(req: IncomingMessage): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase()
  return proto.includes('https') || Boolean(process.env.VERCEL && !String(req.headers.host || '').startsWith('127.0.0.1') && !String(req.headers.host || '').startsWith('localhost'))
}

function appendSetCookie(res: ServerResponse, cookieValue: string) {
  const existing = res.getHeader('Set-Cookie')
  if (!existing) {
    res.setHeader('Set-Cookie', cookieValue)
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieValue])
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieValue])
  }
}

export function setSessionCookie(res: ServerResponse, req: IncomingMessage, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ]
  if (isHttpsRequest(req)) parts.push('Secure')
  appendSetCookie(res, parts.join('; '))
}

export function clearSessionCookie(res: ServerResponse, req: IncomingMessage): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ]
  if (isHttpsRequest(req)) parts.push('Secure')
  appendSetCookie(res, parts.join('; '))
}

// ============================================================================
// DATABASE STORAGE LAYER FOR USERS (Supabase / Neon Postgres / Upstash / Local)
// ============================================================================

async function ensurePgUsersTable(sql: ReturnType<typeof neon<false, false>>) {
  if (pgUsersSchemaReady) return
  await sql`
    CREATE TABLE IF NOT EXISTS curius_users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      password_hash TEXT NOT NULL,
      token_version INTEGER NOT NULL DEFAULT 1,
      must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    )
  `
  pgUsersSchemaReady = true
}

function readLocalUsers(): ServerUserRecord[] {
  if (cachedLocalUsers) return cachedLocalUsers
  try {
    const file = getLocalUsersFile()
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (Array.isArray(parsed)) {
        cachedLocalUsers = parsed as ServerUserRecord[]
        return cachedLocalUsers
      }
    }
  } catch {
    // Ignore corrupt local file
  }
  cachedLocalUsers = []
  return cachedLocalUsers
}

function writeLocalUsers(users: ServerUserRecord[]): void {
  cachedLocalUsers = users
  try {
    fs.mkdirSync(getLocalAuthDir(), { recursive: true })
    fs.writeFileSync(getLocalUsersFile(), JSON.stringify(users, null, 2), 'utf8')
  } catch {
    // Read-only fs
  }
}

export function resetLocalAuthMemoryCacheForTests(): void {
  cachedLocalUsers = null
  bootstrapPromise = null
}

function mapSupabaseRow(row: Record<string, unknown>): ServerUserRecord {
  return {
    id: String(row.id),
    username: normalizeUsername(String(row.username || '')),
    name: String(row.name || row.username || ''),
    role: (row.role === 'admin' || row.role === 'arbiter' ? row.role : 'user') as AuthUserRole,
    isActive: row.is_active !== false,
    passwordHash: String(row.password_hash || ''),
    tokenVersion: Number(row.token_version || 1),
    mustChangePassword: Boolean(row.must_change_password),
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
  }
}

function toSupabaseRow(u: ServerUserRecord): Record<string, unknown> {
  return {
    id: u.id,
    username: normalizeUsername(u.username),
    name: u.name,
    role: u.role,
    is_active: u.isActive,
    password_hash: u.passwordHash,
    token_version: u.tokenVersion,
    must_change_password: u.mustChangePassword,
    created_by: u.createdBy,
    created_at: u.createdAt,
    updated_at: u.updatedAt,
    last_login_at: u.lastLoginAt,
  }
}

async function formatAuthSupabaseError(res: Response, secrets: string[]): Promise<string> {
  const cloned = res.clone()
  let text = ''
  try {
    text = await cloned.text()
  } catch {
    // ignore
  }
  if (/relation\s+.*curius_users.*\s+does not exist/i.test(text) || /Could not find the table\s+.*curius_users/i.test(text) || text.includes('"PGRST205"') || text.includes('"42P01"')) {
    return `Supabase schema error (HTTP ${res.status}): Table public.curius_users does not exist. Run the updated Supabase SQL migration.`
  }
  return formatSupabaseHttpError(res, secrets)
}

export async function listServerUsersRaw(): Promise<{ ok: boolean; users: ServerUserRecord[]; provider: DbProviderKind; error?: string }> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return { ok: false, users: [], provider: 'none', error: 'Database is not configured.' }
  }

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    try {
      const res = await fetch(`${url}/get/${encodeURIComponent('curius:auth:users')}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (!res.ok) return { ok: false, users: [], provider: status.provider, error: `Redis HTTP ${res.status}` }
      const json = (await res.json()) as { result?: string | ServerUserRecord[] | null }
      if (!json?.result) return { ok: true, users: [], provider: status.provider }
      const users = typeof json.result === 'string' ? (JSON.parse(json.result) as ServerUserRecord[]) : json.result
      return { ok: true, users: Array.isArray(users) ? users : [], provider: status.provider }
    } catch (err) {
      return { ok: false, users: [], provider: status.provider, error: redactSecretText(err instanceof Error ? err.message : 'Redis failed', [url, token]) }
    }
  }

  if (status.provider === 'supabase') {
    const sb = getSupabaseEnv()!
    const urlCheck = validateSupabaseApiUrl(sb.url)
    if (!urlCheck.ok) return { ok: false, users: [], provider: status.provider, error: urlCheck.error }
    try {
      const res = await fetch(`${sb.url}/rest/v1/curius_users?select=*&order=created_at.desc`, {
        headers: buildSupabaseHeaders(sb.key, { Accept: 'application/json' }),
        cache: 'no-store',
      })
      if (!res.ok) {
        return { ok: false, users: [], provider: status.provider, error: await formatAuthSupabaseError(res, [sb.url, sb.key, sb.rawKey]) }
      }
      const rows = (await res.json()) as Array<Record<string, unknown>>
      return { ok: true, users: Array.isArray(rows) ? rows.map(mapSupabaseRow) : [], provider: status.provider }
    } catch (err) {
      return { ok: false, users: [], provider: status.provider, error: formatNetworkError(err, 'Supabase users fetch failed', [sb.url, sb.key, sb.rawKey]) }
    }
  }

  if (status.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgUsersTable(sql)
      const rows = await sql`SELECT * FROM curius_users ORDER BY created_at DESC`
      return { ok: true, users: rows.map((r) => mapSupabaseRow(r as Record<string, unknown>)), provider: status.provider }
    } catch (err) {
      return { ok: false, users: [], provider: status.provider, error: redactSecretText(err instanceof Error ? err.message : 'Postgres error', [pgUrl]) }
    }
  }

  return { ok: true, users: readLocalUsers(), provider: 'local-file' }
}

async function upsertUserRaw(user: ServerUserRecord): Promise<{ ok: boolean; error?: string }> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) return { ok: false, error: 'Database is not configured.' }

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    const existing = await listServerUsersRaw()
    if (!existing.ok) return { ok: false, error: existing.error }
    const next = [...existing.users.filter((u) => u.id !== user.id), user]
    try {
      const res = await fetch(`${url}/set/${encodeURIComponent('curius:auth:users')}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      })
      if (!res.ok) return { ok: false, error: `Redis HTTP ${res.status}` }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: redactSecretText(err instanceof Error ? err.message : 'Redis save failed', [url, token]) }
    }
  }

  if (status.provider === 'supabase') {
    const sb = getSupabaseEnv()!
    try {
      const res = await fetch(`${sb.url}/rest/v1/curius_users?on_conflict=id`, {
        method: 'POST',
        headers: buildSupabaseHeaders(sb.key, {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify(toSupabaseRow(user)),
      })
      if (!res.ok) {
        return { ok: false, error: await formatAuthSupabaseError(res, [sb.url, sb.key, sb.rawKey]) }
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: formatNetworkError(err, 'Supabase user write failed', [sb.url, sb.key, sb.rawKey]) }
    }
  }

  if (status.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgUsersTable(sql)
      await sql`
        INSERT INTO curius_users (
          id, username, name, role, is_active, password_hash, token_version,
          must_change_password, created_by, created_at, updated_at, last_login_at
        ) VALUES (
          ${user.id}, ${normalizeUsername(user.username)}, ${user.name}, ${user.role},
          ${user.isActive}, ${user.passwordHash}, ${user.tokenVersion},
          ${user.mustChangePassword}, ${user.createdBy}, ${user.createdAt}::timestamptz,
          ${user.updatedAt}::timestamptz, ${user.lastLoginAt}::timestamptz
        )
        ON CONFLICT (id) DO UPDATE SET
          username = EXCLUDED.username,
          name = EXCLUDED.name,
          role = EXCLUDED.role,
          is_active = EXCLUDED.is_active,
          password_hash = EXCLUDED.password_hash,
          token_version = EXCLUDED.token_version,
          must_change_password = EXCLUDED.must_change_password,
          updated_at = EXCLUDED.updated_at,
          last_login_at = EXCLUDED.last_login_at
      `
      return { ok: true }
    } catch (err) {
      return { ok: false, error: redactSecretText(err instanceof Error ? err.message : 'Postgres user write failed', [pgUrl]) }
    }
  }

  const users = readLocalUsers()
  writeLocalUsers([...users.filter((u) => u.id !== user.id), user])
  return { ok: true }
}

async function deleteUserRaw(userId: string): Promise<{ ok: boolean; error?: string }> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) return { ok: false, error: 'Database is not configured.' }

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    const existing = await listServerUsersRaw()
    if (!existing.ok) return { ok: false, error: existing.error }
    const next = existing.users.filter((u) => u.id !== userId)
    try {
      const res = await fetch(`${url}/set/${encodeURIComponent('curius:auth:users')}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      })
      return res.ok ? { ok: true } : { ok: false, error: `Redis HTTP ${res.status}` }
    } catch (err) {
      return { ok: false, error: redactSecretText(err instanceof Error ? err.message : 'Redis delete failed', [url, token]) }
    }
  }

  if (status.provider === 'supabase') {
    const sb = getSupabaseEnv()!
    try {
      const res = await fetch(`${sb.url}/rest/v1/curius_users?id=eq.${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: buildSupabaseHeaders(sb.key),
      })
      if (!res.ok) {
        return { ok: false, error: await formatAuthSupabaseError(res, [sb.url, sb.key, sb.rawKey]) }
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: formatNetworkError(err, 'Supabase user delete failed', [sb.url, sb.key, sb.rawKey]) }
    }
  }

  if (status.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgUsersTable(sql)
      await sql`DELETE FROM curius_users WHERE id = ${userId}`
      return { ok: true }
    } catch (err) {
      return { ok: false, error: redactSecretText(err instanceof Error ? err.message : 'Postgres delete failed', [pgUrl]) }
    }
  }

  const users = readLocalUsers()
  writeLocalUsers(users.filter((u) => u.id !== userId))
  return { ok: true }
}

/**
 * Ensures at least one Administrator exists when bootstrapping an empty user store.
 * Credentials are read server-side from `CURIUS_ADMIN_USERNAME` / `CURIUS_ADMIN_PASSWORD`
 * (never compiled into client JavaScript).
 */
export async function ensureBootstrapAdmin(): Promise<{ ok: boolean; error?: string }> {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      const res = await listServerUsersRaw()
      if (!res.ok) throw new Error(res.error || 'Failed to read user store')
      const hasAnyAdmin = res.users.some((u) => u.role === 'admin' && u.isActive)
      if (hasAnyAdmin) return

      const envUser = (process.env.CURIUS_ADMIN_USERNAME || 'admin').trim().toLowerCase()
      const envPass = (process.env.CURIUS_ADMIN_PASSWORD || '').trim()
      const password = envPass || 'curius2024'
      const now = new Date().toISOString()

      const existingSame = res.users.find((u) => u.username === envUser)
      if (existingSame) {
        if (!existingSame.isActive || existingSame.role !== 'admin') {
          await upsertUserRaw({
            ...existingSame,
            role: 'admin',
            isActive: true,
            updatedAt: now,
          })
        }
        return
      }

      const passwordHash = await hashPasswordScrypt(password)
      const adminUser: ServerUserRecord = {
        id: 'admin-id-default',
        username: envUser,
        name: 'Chief Administrator',
        role: 'admin',
        isActive: true,
        passwordHash,
        tokenVersion: 1,
        mustChangePassword: !envPass,
        createdBy: 'system',
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
      }
      const writeRes = await upsertUserRaw(adminUser)
      if (!writeRes.ok) throw new Error(writeRes.error || 'Failed to seed initial administrator')
    })()
  }

  try {
    await bootstrapPromise
    return { ok: true }
  } catch (err) {
    bootstrapPromise = null
    return { ok: false, error: err instanceof Error ? err.message : 'Admin initialization failed' }
  }
}

export async function authenticateUser(
  identifierRaw: string,
  passwordRaw: string
): Promise<{
  ok: boolean
  status: number
  user?: PublicUserView
  token?: string
  error?: string
}> {
  const boot = await ensureBootstrapAdmin()
  if (!boot.ok) {
    return { ok: false, status: 503, error: boot.error }
  }

  const identifier = normalizeUsername(identifierRaw || '')
  if (!identifier || !passwordRaw) {
    return { ok: false, status: 400, error: 'Username and password are required.' }
  }

  const list = await listServerUsersRaw()
  if (!list.ok) {
    return { ok: false, status: 503, error: list.error || 'Auth backend unavailable' }
  }

  // Support root bootstrap alias 'admin@curius.lol' for legacy muscle memory if username is 'admin'
  const user =
    list.users.find((u) => u.username === identifier) ||
    (identifier === 'admin@curius.lol'
      ? list.users.find((u) => u.id === 'admin-id-default' || u.username === 'admin')
      : undefined)

  if (!user) {
    return { ok: false, status: 401, error: 'Invalid username or password.' }
  }

  const valid = await verifyPasswordHash(passwordRaw, user.passwordHash)
  if (!valid) {
    return { ok: false, status: 401, error: 'Invalid username or password.' }
  }

  if (!user.isActive) {
    return { ok: false, status: 403, error: 'This account has been disabled by an administrator.' }
  }

  const now = new Date().toISOString()
  const updated: ServerUserRecord = { ...user, lastLoginAt: now }
  await upsertUserRaw(updated)

  const token = signSessionToken(updated)
  return {
    ok: true,
    status: 200,
    user: toPublicUserView(updated),
    token,
  }
}

export async function verifyRequestSession(req: IncomingMessage): Promise<{
  ok: boolean
  status: number
  user?: PublicUserView
  record?: ServerUserRecord
  error?: string
}> {
  const cookies = parseCookieHeader(req.headers.cookie)
  const rawToken = cookies[SESSION_COOKIE_NAME]
  const payload = verifySignedSessionToken(rawToken)
  if (!payload) {
    return { ok: false, status: 401, error: 'Authentication required.' }
  }

  const boot = await ensureBootstrapAdmin()
  if (!boot.ok) {
    return { ok: false, status: 503, error: boot.error }
  }

  const list = await listServerUsersRaw()
  if (!list.ok) {
    return { ok: false, status: 503, error: list.error || 'Auth backend unavailable' }
  }

  const user = list.users.find((u) => u.id === payload.uid)
  if (!user) {
    return { ok: false, status: 401, error: 'Session no longer valid.' }
  }
  if (!user.isActive) {
    return { ok: false, status: 403, error: 'Account is disabled.' }
  }
  if (user.tokenVersion !== payload.tv) {
    return { ok: false, status: 401, error: 'Session revoked. Please sign in again.' }
  }

  return {
    ok: true,
    status: 200,
    user: toPublicUserView(user),
    record: user,
  }
}

export async function listPublicUsersForAdmin(): Promise<{
  ok: boolean
  status: number
  users: PublicUserView[]
  error?: string
}> {
  const boot = await ensureBootstrapAdmin()
  if (!boot.ok) return { ok: false, status: 503, users: [], error: boot.error }
  const res = await listServerUsersRaw()
  if (!res.ok) return { ok: false, status: 503, users: [], error: res.error }
  return { ok: true, status: 200, users: res.users.map(toPublicUserView) }
}

export async function createUserByAdmin(
  adminActor: PublicUserView,
  input: { username: string; name?: string; password: string; role?: AuthUserRole }
): Promise<{ ok: boolean; status: number; user?: PublicUserView; error?: string }> {
  const uCheck = validateUsername(input.username || '')
  if (!uCheck.ok) return { ok: false, status: 400, error: uCheck.error }

  const pCheck = validatePasswordStrength(input.password || '')
  if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error }

  const boot = await ensureBootstrapAdmin()
  if (!boot.ok) return { ok: false, status: 503, error: boot.error }

  const existing = await listServerUsersRaw()
  if (!existing.ok) return { ok: false, status: 503, error: existing.error }

  if (existing.users.some((u) => u.username === uCheck.normalized)) {
    return { ok: false, status: 409, error: 'A user with this username already exists.' }
  }

  const role: AuthUserRole =
    input.role === 'admin' || input.role === 'arbiter' ? input.role : 'user'
  const cleanName = (input.name || uCheck.normalized).trim().slice(0, 80) || uCheck.normalized
  const now = new Date().toISOString()
  const passwordHash = await hashPasswordScrypt(input.password)

  const record: ServerUserRecord = {
    id: `usr_${crypto.randomUUID()}`,
    username: uCheck.normalized,
    name: cleanName,
    role,
    isActive: true,
    passwordHash,
    tokenVersion: 1,
    mustChangePassword: false,
    createdBy: adminActor.username,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  }

  const writeRes = await upsertUserRaw(record)
  if (!writeRes.ok) return { ok: false, status: 503, error: writeRes.error }
  return { ok: true, status: 201, user: toPublicUserView(record) }
}

export async function updateUserByAdmin(
  adminActor: PublicUserView,
  input: {
    id: string
    name?: string
    role?: AuthUserRole
    isActive?: boolean
    password?: string
  }
): Promise<{ ok: boolean; status: number; user?: PublicUserView; error?: string }> {
  if (!input.id) return { ok: false, status: 400, error: 'Missing user id.' }

  const list = await listServerUsersRaw()
  if (!list.ok) return { ok: false, status: 503, error: list.error }

  const target = list.users.find((u) => u.id === input.id)
  if (!target) return { ok: false, status: 404, error: 'User not found.' }

  const isSelf = target.id === adminActor.id
  const activeAdmins = list.users.filter((u) => u.role === 'admin' && u.isActive && u.id !== target.id)

  if (input.isActive === false) {
    if (isSelf) return { ok: false, status: 400, error: 'You cannot disable your own active admin account.' }
    if (target.role === 'admin' && activeAdmins.length === 0) {
      return { ok: false, status: 400, error: 'Cannot disable the last active administrator.' }
    }
  }

  if (input.role && input.role !== 'admin') {
    if (isSelf) return { ok: false, status: 400, error: 'You cannot demote your own administrator account.' }
    if (target.role === 'admin' && activeAdmins.length === 0) {
      return { ok: false, status: 400, error: 'Cannot demote the last active administrator.' }
    }
  }

  let nextHash = target.passwordHash
  let nextTokenVersion = target.tokenVersion
  let nextMustChange = target.mustChangePassword

  if (typeof input.password === 'string' && input.password.length > 0) {
    const pCheck = validatePasswordStrength(input.password)
    if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error }
    nextHash = await hashPasswordScrypt(input.password)
    nextTokenVersion += 1
    nextMustChange = false
  } else if (typeof input.isActive === 'boolean' && input.isActive !== target.isActive) {
    // Always increment tokenVersion when disabling or re-enabling to invalidate prior cookies
    nextTokenVersion += 1
  } else if (input.role && input.role !== target.role) {
    nextTokenVersion += 1
  }

  const nextUser: ServerUserRecord = {
    ...target,
    name: typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 80) : target.name,
    role: input.role === 'admin' || input.role === 'arbiter' || input.role === 'user' ? input.role : target.role,
    isActive: typeof input.isActive === 'boolean' ? input.isActive : target.isActive,
    passwordHash: nextHash,
    tokenVersion: nextTokenVersion,
    mustChangePassword: nextMustChange,
    updatedAt: new Date().toISOString(),
  }

  const writeRes = await upsertUserRaw(nextUser)
  if (!writeRes.ok) return { ok: false, status: 503, error: writeRes.error }
  return { ok: true, status: 200, user: toPublicUserView(nextUser) }
}

export async function changeOwnPassword(
  actor: PublicUserView,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; status: number; user?: PublicUserView; token?: string; error?: string }> {
  const pCheck = validatePasswordStrength(newPassword)
  if (!pCheck.ok) return { ok: false, status: 400, error: pCheck.error }

  const list = await listServerUsersRaw()
  if (!list.ok) return { ok: false, status: 503, error: list.error }

  const target = list.users.find((u) => u.id === actor.id)
  if (!target) return { ok: false, status: 404, error: 'User not found.' }

  const valid = await verifyPasswordHash(currentPassword, target.passwordHash)
  if (!valid) return { ok: false, status: 401, error: 'Current password is incorrect.' }

  const updated: ServerUserRecord = {
    ...target,
    passwordHash: await hashPasswordScrypt(newPassword),
    tokenVersion: target.tokenVersion + 1,
    mustChangePassword: false,
    updatedAt: new Date().toISOString(),
  }
  const writeRes = await upsertUserRaw(updated)
  if (!writeRes.ok) return { ok: false, status: 503, error: writeRes.error }

  return {
    ok: true,
    status: 200,
    user: toPublicUserView(updated),
    token: signSessionToken(updated),
  }
}

export async function deleteUserByAdmin(
  adminActor: PublicUserView,
  userId: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (!userId) return { ok: false, status: 400, error: 'Missing user id.' }
  if (userId === adminActor.id) {
    return { ok: false, status: 400, error: 'You cannot delete your own administrator account.' }
  }

  const list = await listServerUsersRaw()
  if (!list.ok) return { ok: false, status: 503, error: list.error }

  const target = list.users.find((u) => u.id === userId)
  if (!target) return { ok: false, status: 404, error: 'User not found.' }

  const remainingAdmins = list.users.filter((u) => u.id !== userId && u.role === 'admin' && u.isActive)
  if (target.role === 'admin' && remainingAdmins.length === 0) {
    return { ok: false, status: 400, error: 'Cannot delete the last active administrator.' }
  }

  const delRes = await deleteUserRaw(userId)
  if (!delRes.ok) return { ok: false, status: 503, error: delRes.error }
  return { ok: true, status: 200 }
}
