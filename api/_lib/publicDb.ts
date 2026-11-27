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

const LOCAL_CACHE_DIR = path.resolve(process.cwd(), '.curius-cache')
const LOCAL_CACHE_FILE = path.join(LOCAL_CACHE_DIR, 'public-tournaments.json')
const memoryCache = new Map<string, PublicDbEntry>()
let pgSchemaInitialized = false

function normalizeCode(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return ''
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)
}

function getRedisEnv(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  if (url && token) return { url: url.replace(/\/$/, ''), token }
  return null
}

function getSupabaseEnv(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (url && key) return { url: url.replace(/\/$/, ''), key }
  return null
}

function getPostgresUrl(): string | null {
  return process.env.POSTGRES_URL || process.env.DATABASE_URL || null
}

export function getDbProviderStatus(): DbProviderStatus {
  if (getRedisEnv()) return { provider: 'upstash-redis', databaseConfigured: true }
  if (getPostgresUrl()) return { provider: 'postgres', databaseConfigured: true }
  if (getSupabaseEnv()) return { provider: 'supabase', databaseConfigured: true }
  if (!process.env.VERCEL) return { provider: 'local-file', databaseConfigured: true }
  return { provider: 'none', databaseConfigured: false }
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
): Promise<{ ok: boolean; updatedAt?: string; provider: DbProviderKind; error?: string }> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return {
      ok: false,
      provider: 'none',
      error: 'DATABASE_NOT_CONFIGURED: Connect Upstash Redis, Neon Postgres, or Supabase in Vercel environment variables.',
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
    const res = await fetch(`${url}/set/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(entry),
    })
    if (!res.ok) {
      return { ok: false, provider: status.provider, error: `Redis error HTTP ${res.status}` }
    }
    return { ok: true, updatedAt, provider: status.provider }
  }

  if (status.provider === 'postgres') {
    const sql = neon(getPostgresUrl()!)
    await ensurePgTable(sql)
    await sql`
      INSERT INTO curius_public_tournaments (public_code, payload, updated_at)
      VALUES (${code}, ${JSON.stringify(sanitized)}::jsonb, ${updatedAt}::timestamptz)
      ON CONFLICT (public_code)
      DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at
    `
    return { ok: true, updatedAt, provider: status.provider }
  }

  if (status.provider === 'supabase') {
    const { url, key } = getSupabaseEnv()!
    const res = await fetch(`${url}/rest/v1/curius_public_tournaments?on_conflict=public_code`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        public_code: code,
        payload: sanitized,
        updated_at: updatedAt,
      }),
    })
    if (!res.ok) {
      return { ok: false, provider: status.provider, error: `Supabase error HTTP ${res.status}` }
    }
    return { ok: true, updatedAt, provider: status.provider }
  }

  // Local development / Playwright persistent JSON store
  loadLocalStore()
  memoryCache.set(code, entry)
  flushLocalStore()
  return { ok: true, updatedAt, provider: 'local-file' }
}

export async function getPublicTournamentFromDb(codeRaw: string): Promise<PublicDbEntry | null> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) return null

  const code = normalizeCode(codeRaw)
  if (!code) return null

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    const key = `curius:public:t:${code}`
    const res = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (!res.ok) return null
    const json = (await res.json()) as { result?: string | PublicDbEntry | null }
    if (!json?.result) return null
    const entry = typeof json.result === 'string' ? (JSON.parse(json.result) as PublicDbEntry) : json.result
    return entry?.tournament ? entry : null
  }

  if (status.provider === 'postgres') {
    const sql = neon(getPostgresUrl()!)
    await ensurePgTable(sql)
    const rows = (await sql`
      SELECT payload, updated_at FROM curius_public_tournaments WHERE public_code = ${code} LIMIT 1
    `) as Array<{ payload: Record<string, unknown>; updated_at: string | Date }>
    if (!rows || rows.length === 0) return null
    return {
      updatedAt: new Date(rows[0].updated_at).toISOString(),
      tournament: rows[0].payload,
    }
  }

  if (status.provider === 'supabase') {
    const { url, key } = getSupabaseEnv()!
    const res = await fetch(
      `${url}/rest/v1/curius_public_tournaments?public_code=eq.${encodeURIComponent(code)}&select=payload,updated_at&limit=1`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
        },
        cache: 'no-store',
      }
    )
    if (!res.ok) return null
    const rows = (await res.json()) as Array<{ payload: Record<string, unknown>; updated_at: string }>
    if (!Array.isArray(rows) || rows.length === 0) return null
    return {
      updatedAt: rows[0].updated_at,
      tournament: rows[0].payload,
    }
  }

  // Always reload local file if cache missed (helps across worker processes)
  try {
    if (fs.existsSync(LOCAL_CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_CACHE_FILE, 'utf8')) as Record<string, PublicDbEntry>
      if (parsed[code]?.tournament) {
        memoryCache.set(code, parsed[code])
        return parsed[code]
      }
    }
  } catch {
    // Fall back to in-memory cache
  }
  loadLocalStore()
  return memoryCache.get(code) || null
}
