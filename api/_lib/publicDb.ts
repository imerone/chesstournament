import fs from 'node:fs'
import path from 'node:path'
import { neon } from '@neondatabase/serverless'

export type DbProviderKind = 'upstash-redis' | 'postgres' | 'supabase' | 'local-file' | 'none'

export interface PublicDbEntry {
  updatedAt: string
  tournament: Record<string, unknown>
}

export interface DbProviderStatus {
  provider: DbProviderKind
  databaseConfigured: boolean
}

export interface PublicDbReadResult {
  ok: boolean
  entry: PublicDbEntry | null
  provider: DbProviderKind
  upstreamError?: boolean
  error?: string
}

export interface PublicDbWriteResult {
  ok: boolean
  updatedAt?: string
  provider: DbProviderKind
  upstreamError?: boolean
  error?: string
}

const LOCAL_CACHE_DIR = path.resolve(process.cwd(), '.curius-cache')
const LOCAL_CACHE_FILE = path.join(LOCAL_CACHE_DIR, 'public-tournaments.json')
const memoryCache = new Map<string, PublicDbEntry>()
let pgSchemaInitialized = false

function normalizeCode(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return ''
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)
}

function getRedisEnv(): { url: string; token: string } | null {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim()
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()
  if (url && token) return { url: url.replace(/\/$/, ''), token }
  return null
}

function getSupabaseEnv(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '')
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (url && key) return { url, key }
  return null
}

function isJwtToken(key: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key.trim())
}

/**
 * Builds Supabase PostgREST headers supporting BOTH legacy service_role JWTs (`eyJ...`)
 * and modern opaque Supabase secret keys (`sb_secret_...`).
 * Modern `sb_secret_...` keys fail with HTTP 401 if placed in `Authorization: Bearer`.
 */
function buildSupabaseHeaders(key: string, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: key,
    ...extra,
  }
  if (isJwtToken(key)) {
    headers.Authorization = `Bearer ${key}`
  }
  return headers
}

function getPostgresUrl(): string | null {
  const url = (process.env.POSTGRES_URL || process.env.DATABASE_URL || '').trim()
  return url || null
}

/**
 * Resolves the active persistence backend.
 * Prioritizes Supabase over generic Postgres because Vercel's Supabase integration
 * often populates both SUPABASE_* and POSTGRES_URL (which should route via Supabase REST, not Neon).
 */
export function getDbProviderStatus(): DbProviderStatus {
  if (getRedisEnv()) return { provider: 'upstash-redis', databaseConfigured: true }
  if (getSupabaseEnv()) return { provider: 'supabase', databaseConfigured: true }
  if (getPostgresUrl()) return { provider: 'postgres', databaseConfigured: true }
  if (!process.env.VERCEL) return { provider: 'local-file', databaseConfigured: true }
  return { provider: 'none', databaseConfigured: false }
}

/**
 * Strips any API keys, JWTs, Bearer tokens, connection strings, or Supabase hostnames
 * before returning backend diagnostics.
 */
function redactSecretText(raw: string, secrets: string[] = []): string {
  let out = raw || ''
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join('[redacted]')
  }
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9._-]*/g, '[redacted-jwt]')
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9._-]+/gi, '[redacted-sb-key]')
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, '[redacted-dsn]')
    .replace(/https?:\/\/[a-z0-9-]+\.supabase\.co\b/gi, '[supabase-host]')
    .trim()
  return out.length > 240 ? `${out.slice(0, 237)}...` : out
}

async function formatSupabaseHttpError(res: Response, secrets: string[]): Promise<string> {
  let code = ''
  let message = ''
  let hint = ''
  try {
    const bodyText = await res.text()
    if (bodyText) {
      try {
        const parsed = JSON.parse(bodyText) as { code?: string; message?: string; hint?: string }
        code = typeof parsed.code === 'string' ? parsed.code : ''
        message = typeof parsed.message === 'string' ? parsed.message : ''
        hint = typeof parsed.hint === 'string' ? parsed.hint : ''
      } catch {
        message = bodyText
      }
    }
  } catch {
    // Ignore unreadable response body
  }

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    /relation\s+.*curius_public_tournaments.*\s+does not exist/i.test(message) ||
    /Could not find the table\s+.*curius_public_tournaments/i.test(message)
  ) {
    return `Supabase schema error (HTTP ${res.status}): Table public.curius_public_tournaments does not exist. Run the Supabase SQL migration.`
  }

  if (res.status === 401 || res.status === 403) {
    return `Supabase authentication error (HTTP ${res.status}): Check SUPABASE_SERVICE_ROLE_KEY or table RLS policies.`
  }

  const parts = [
    `Supabase error HTTP ${res.status}`,
    code ? `[${code}]` : '',
    message || '',
    hint ? `(${hint})` : '',
  ]
    .filter(Boolean)
    .join(' ')

  return redactSecretText(parts, secrets)
}

function wrapSanitizedEntry(updatedAtRaw: unknown, payloadRaw: unknown): PublicDbEntry | null {
  const sanitized = sanitizePublicTournamentPayload(payloadRaw)
  if (!sanitized) return null
  const parsed =
    typeof updatedAtRaw === 'string' || updatedAtRaw instanceof Date ? new Date(updatedAtRaw) : null
  const updatedAt = parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : new Date().toISOString()
  return {
    updatedAt,
    tournament: sanitized,
  }
}

const FORBIDDEN_PUBLIC_KEYS = new Set([
  'id',
  'tournamentId',
  'participantId',
  'playerId',
  'opponentId',
  'teamId',
  'studentId',
  'email',
  'phone',
  'fideId',
  'passwordHash',
  'salt',
  'iterations',
  'resetCode',
])

/**
 * Strictly removes internal UUIDs and private student information from any payload
 * stored into or served out of the public database.
 */
export function sanitizePublicTournamentPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const src = raw as Record<string, unknown>
  const code = normalizeCode(String(src.tournamentCode || ''))
  if (!code || code.length < 4) return null

  const cleanDeep = (val: unknown): unknown => {
    if (Array.isArray(val)) return val.map(cleanDeep)
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (FORBIDDEN_PUBLIC_KEYS.has(k)) continue
        out[k] = cleanDeep(v)
      }
      return out
    }
    return val
  }

  const sanitized = cleanDeep(src) as Record<string, unknown>
  sanitized.tournamentCode = code
  return sanitized
}

function loadLocalStore(): void {
  if (memoryCache.size > 0) return
  try {
    if (fs.existsSync(LOCAL_CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_CACHE_FILE, 'utf8')) as Record<string, PublicDbEntry>
      for (const [k, v] of Object.entries(parsed)) {
        if (k && v?.tournament) memoryCache.set(normalizeCode(k), v)
      }
    }
  } catch {
    // Ignore corrupt local dev cache
  }
}

function flushLocalStore(): void {
  try {
    fs.mkdirSync(LOCAL_CACHE_DIR, { recursive: true })
    fs.writeFileSync(LOCAL_CACHE_FILE, JSON.stringify(Object.fromEntries(memoryCache.entries())), 'utf8')
  } catch {
    // Read-only filesystem
  }
}

async function ensurePgTable(sql: ReturnType<typeof neon<false, false>>) {
  if (pgSchemaInitialized) return
  await sql`
    CREATE TABLE IF NOT EXISTS curius_public_tournaments (
      public_code TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  pgSchemaInitialized = true
}

export async function savePublicTournamentToDb(
  codeRaw: string,
  payloadRaw: unknown
): Promise<PublicDbWriteResult> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return {
      ok: false,
      provider: 'none',
      error: 'DATABASE_NOT_CONFIGURED: Connect Upstash Redis, Supabase, or Neon Postgres in Vercel environment variables.',
    }
  }

  const code = normalizeCode(codeRaw)
  const sanitized = sanitizePublicTournamentPayload(payloadRaw)
  if (!code || !sanitized) {
    return { ok: false, provider: status.provider, error: 'Invalid tournament publicCode or payload.' }
  }

  const updatedAt = new Date().toISOString()
  const entry: PublicDbEntry = { updatedAt, tournament: sanitized }

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    const key = `curius:public:t:${code}`
    try {
      const res = await fetch(`${url}/set/${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(entry),
      })
      if (!res.ok) {
        return { ok: false, provider: status.provider, upstreamError: true, error: `Redis error HTTP ${res.status}` }
      }
      return { ok: true, updatedAt, provider: status.provider }
    } catch (err) {
      return {
        ok: false,
        provider: status.provider,
        upstreamError: true,
        error: redactSecretText(err instanceof Error ? err.message : 'Redis request failed', [url, token]),
      }
    }
  }

  if (status.provider === 'supabase') {
    const { url, key } = getSupabaseEnv()!
    try {
      const res = await fetch(`${url}/rest/v1/curius_public_tournaments?on_conflict=public_code`, {
        method: 'POST',
        headers: buildSupabaseHeaders(key, {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify({
          public_code: code,
          payload: sanitized,
          updated_at: updatedAt,
        }),
      })
      if (!res.ok) {
        return {
          ok: false,
          provider: status.provider,
          upstreamError: true,
          error: await formatSupabaseHttpError(res, [url, key]),
        }
      }
      return { ok: true, updatedAt, provider: status.provider }
    } catch (err) {
      return {
        ok: false,
        provider: status.provider,
        upstreamError: true,
        error: redactSecretText(err instanceof Error ? err.message : 'Supabase request failed', [url, key]),
      }
    }
  }

  if (status.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgTable(sql)
      await sql`
        INSERT INTO curius_public_tournaments (public_code, payload, updated_at)
        VALUES (${code}, ${JSON.stringify(sanitized)}::jsonb, ${updatedAt}::timestamptz)
        ON CONFLICT (public_code)
        DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at
      `
      return { ok: true, updatedAt, provider: status.provider }
    } catch (err) {
      return {
        ok: false,
        provider: status.provider,
        upstreamError: true,
        error: redactSecretText(err instanceof Error ? err.message : 'Postgres query failed', [pgUrl]),
      }
    }
  }

  // Local development / Playwright persistent JSON store
  loadLocalStore()
  memoryCache.set(code, entry)
  flushLocalStore()
  return { ok: true, updatedAt, provider: 'local-file' }
}

/**
 * Reads a public tournament entry and re-applies sanitization across all storage backends
 * while distinguishing backend/network errors from missing tournaments.
 */
export async function readPublicTournamentFromDb(codeRaw: string): Promise<PublicDbReadResult> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return {
      ok: false,
      entry: null,
      provider: 'none',
      upstreamError: false,
      error: 'Shared database is not configured.',
    }
  }

  const code = normalizeCode(codeRaw)
  if (!code) {
    return { ok: true, entry: null, provider: status.provider }
  }

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    const key = `curius:public:t:${code}`
    try {
      const res = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (!res.ok) {
        return {
          ok: false,
          entry: null,
          provider: status.provider,
          upstreamError: true,
          error: `Redis error HTTP ${res.status}`,
        }
      }
      const json = (await res.json()) as { result?: string | PublicDbEntry | null }
      if (!json?.result) return { ok: true, entry: null, provider: status.provider }
      const rawEntry = typeof json.result === 'string' ? (JSON.parse(json.result) as PublicDbEntry) : json.result
      const entry = wrapSanitizedEntry(rawEntry?.updatedAt, rawEntry?.tournament)
      return { ok: true, entry, provider: status.provider }
    } catch (err) {
      return {
        ok: false,
        entry: null,
        provider: status.provider,
        upstreamError: true,
        error: redactSecretText(err instanceof Error ? err.message : 'Redis request failed', [url, token]),
      }
    }
  }

  if (status.provider === 'supabase') {
    const { url, key } = getSupabaseEnv()!
    try {
      const res = await fetch(
        `${url}/rest/v1/curius_public_tournaments?public_code=eq.${encodeURIComponent(code)}&select=payload,updated_at&limit=1`,
        {
          headers: buildSupabaseHeaders(key, {
            Accept: 'application/json',
          }),
          cache: 'no-store',
        }
      )
      if (!res.ok) {
        return {
          ok: false,
          entry: null,
          provider: status.provider,
          upstreamError: true,
          error: await formatSupabaseHttpError(res, [url, key]),
        }
      }
      const rows = (await res.json()) as Array<{ payload: Record<string, unknown>; updated_at: string }>
      if (!Array.isArray(rows) || rows.length === 0) {
        return { ok: true, entry: null, provider: status.provider }
      }
      const entry = wrapSanitizedEntry(rows[0].updated_at, rows[0].payload)
      return { ok: true, entry, provider: status.provider }
    } catch (err) {
      return {
        ok: false,
        entry: null,
        provider: status.provider,
        upstreamError: true,
        error: redactSecretText(err instanceof Error ? err.message : 'Supabase request failed', [url, key]),
      }
    }
  }

  if (status.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgTable(sql)
      const rows = (await sql`
        SELECT payload, updated_at FROM curius_public_tournaments WHERE public_code = ${code} LIMIT 1
      `) as Array<{ payload: Record<string, unknown>; updated_at: string | Date }>
      if (!rows || rows.length === 0) {
        return { ok: true, entry: null, provider: status.provider }
      }
      const entry = wrapSanitizedEntry(rows[0].updated_at, rows[0].payload)
      return { ok: true, entry, provider: status.provider }
    } catch (err) {
      return {
        ok: false,
        entry: null,
        provider: status.provider,
        upstreamError: true,
        error: redactSecretText(err instanceof Error ? err.message : 'Postgres query failed', [pgUrl]),
      }
    }
  }

  // Always reload local file if cache missed (helps across worker processes)
  try {
    if (fs.existsSync(LOCAL_CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_CACHE_FILE, 'utf8')) as Record<string, PublicDbEntry>
      if (parsed[code]?.tournament) {
        const sanitizedEntry = wrapSanitizedEntry(parsed[code].updatedAt, parsed[code].tournament)
        if (sanitizedEntry) {
          memoryCache.set(code, sanitizedEntry)
          return { ok: true, entry: sanitizedEntry, provider: 'local-file' }
        }
      }
    }
  } catch {
    // Fall back to in-memory cache
  }
  loadLocalStore()
  const cached = memoryCache.get(code)
  const sanitizedCached = cached ? wrapSanitizedEntry(cached.updatedAt, cached.tournament) : null
  return { ok: true, entry: sanitizedCached, provider: 'local-file' }
}

export async function getPublicTournamentFromDb(codeRaw: string): Promise<PublicDbEntry | null> {
  const result = await readPublicTournamentFromDb(codeRaw)
  return result.entry
}

/**
 * Performs a non-destructive read check against the configured database/table
 * so `/api/public/health?probe=1` can detect auth, RLS, or missing-table errors.
 */
export async function probePublicDbConnection(): Promise<{
  provider: DbProviderKind
  databaseConfigured: boolean
  reachable: boolean
  error?: string
}> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return { ...status, reachable: false, error: 'Shared database is not configured.' }
  }

  if (status.provider === 'supabase') {
    const { url, key } = getSupabaseEnv()!
    try {
      const res = await fetch(`${url}/rest/v1/curius_public_tournaments?select=public_code&limit=1`, {
        headers: buildSupabaseHeaders(key, { Accept: 'application/json' }),
        cache: 'no-store',
      })
      if (!res.ok) {
        return {
          ...status,
          reachable: false,
          error: await formatSupabaseHttpError(res, [url, key]),
        }
      }
      return { ...status, reachable: true }
    } catch (err) {
      return {
        ...status,
        reachable: false,
        error: redactSecretText(err instanceof Error ? err.message : 'Supabase probe failed', [url, key]),
      }
    }
  }

  if (status.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgTable(sql)
      await sql`SELECT public_code FROM curius_public_tournaments LIMIT 1`
      return { ...status, reachable: true }
    } catch (err) {
      return {
        ...status,
        reachable: false,
        error: redactSecretText(err instanceof Error ? err.message : 'Postgres probe failed', [pgUrl]),
      }
    }
  }

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    try {
      const res = await fetch(`${url}/ping`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (!res.ok) return { ...status, reachable: false, error: `Redis error HTTP ${res.status}` }
      return { ...status, reachable: true }
    } catch (err) {
      return {
        ...status,
        reachable: false,
        error: redactSecretText(err instanceof Error ? err.message : 'Redis probe failed', [url, token]),
      }
    }
  }

  return { ...status, reachable: true }
}
