import dns from 'node:dns/promises'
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

function getLocalCacheDir(): string {
  return process.env.CURIUS_CACHE_DIR
    ? path.resolve(process.env.CURIUS_CACHE_DIR)
    : path.resolve(process.cwd(), '.curius-cache')
}

function getLocalCacheFile(): string {
  return path.join(getLocalCacheDir(), 'public-tournaments.json')
}

const memoryCache = new Map<string, PublicDbEntry>()
let pgSchemaInitialized = false

export function resetLocalDbMemoryCacheForTests(): void {
  memoryCache.clear()
}

export function normalizeCode(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return ''
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)
}

export function getRedisEnv(): { url: string; token: string } | null {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim()
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()
  if (url && token) return { url: url.replace(/\/$/, ''), token }
  return null
}

export type SupabaseKeyFormat = 'sb_secret' | 'sb_publishable' | 'jwt' | 'unknown'
export type SupabaseAuthSource = 'supabase-gateway' | 'postgrest' | 'unknown'

export interface SupabaseEnvConfig {
  url: string
  key: string
  rawKey: string
  keyEnvSource: 'SUPABASE_SECRET_KEY' | 'SUPABASE_SERVICE_ROLE_KEY'
  keyFormat: SupabaseKeyFormat
  hadBearerPrefix: boolean
  hadWhitespaceOrQuotes: boolean
}

function stripWrappingQuotes(val: string): string {
  return val.trim().replace(/^['"]+|['"]+$/g, '').trim()
}

function normalizeSupabaseKey(raw: string): {
  key: string
  hadBearerPrefix: boolean
  hadWhitespaceOrQuotes: boolean
} {
  const unwrapped = stripWrappingQuotes(raw)
  const hadBearerPrefix = /^Bearer\s+/i.test(unwrapped)
  const cleaned = unwrapped.replace(/^Bearer\s+/i, '').replace(/[\r\n\s]+/g, '')
  return {
    key: cleaned,
    hadBearerPrefix,
    hadWhitespaceOrQuotes: cleaned !== raw,
  }
}

export function classifySupabaseKey(key: string): SupabaseKeyFormat {
  if (key.startsWith('sb_secret_')) return 'sb_secret'
  if (key.startsWith('sb_publishable_')) return 'sb_publishable'
  if (isJwtToken(key)) return 'jwt'
  return 'unknown'
}

export function getSupabaseEnv(): SupabaseEnvConfig | null {
  const url = stripWrappingQuotes(process.env.SUPABASE_URL || '')
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '')
  const secretRaw = process.env.SUPABASE_SECRET_KEY || ''
  const legacyRaw = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  const useSecretVar = secretRaw.trim().length > 0
  const rawKey = useSecretVar ? secretRaw : legacyRaw
  const keyEnvSource = useSecretVar ? 'SUPABASE_SECRET_KEY' : 'SUPABASE_SERVICE_ROLE_KEY'
  const norm = normalizeSupabaseKey(rawKey)
  if (url && norm.key) {
    return {
      url,
      key: norm.key,
      rawKey,
      keyEnvSource,
      keyFormat: classifySupabaseKey(norm.key),
      hadBearerPrefix: norm.hadBearerPrefix,
      hadWhitespaceOrQuotes: norm.hadWhitespaceOrQuotes,
    }
  }
  return null
}

function classifySupabaseHost(hostname: string): string {
  const h = hostname.toLowerCase()
  if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1') return 'localhost'
  if (h === 'supabase.com' || h.endsWith('.supabase.com')) return 'supabase.com'
  if (h.startsWith('db.') && h.endsWith('.supabase.co')) return 'db.<ref>.supabase.co'
  if (h.endsWith('.supabase.co')) return '<ref>.supabase.co'
  return 'custom-host'
}

interface SupabaseUrlCheckResult {
  ok: boolean
  parsed?: URL
  scheme?: string
  hostShape: string
  error?: string
}

export function validateSupabaseApiUrl(urlStr: string): SupabaseUrlCheckResult {
  let parsed: URL
  try {
    parsed = new URL(urlStr)
  } catch {
    return {
      ok: false,
      hostShape: 'invalid-url',
      error: 'Invalid SUPABASE_URL format. Expected https://<project-ref>.supabase.co from Supabase Settings → API.',
    }
  }

  const scheme = parsed.protocol.replace(/:$/, '').toLowerCase()
  const hostShape = classifySupabaseHost(parsed.hostname || '')

  if (scheme === 'postgres' || scheme === 'postgresql') {
    return {
      ok: false,
      scheme,
      hostShape,
      error:
        'SUPABASE_URL uses a PostgreSQL connection string instead of https://. Set SUPABASE_URL to https://<project-ref>.supabase.co (Project Settings → API).',
    }
  }

  if (scheme !== 'https' && scheme !== 'http') {
    return {
      ok: false,
      scheme,
      hostShape,
      error: `Invalid SUPABASE_URL protocol "${scheme}". Expected https://<project-ref>.supabase.co.`,
    }
  }

  if (hostShape === 'db.<ref>.supabase.co') {
    return {
      ok: false,
      scheme,
      hostShape,
      error:
        'SUPABASE_URL points to the direct Postgres host (db.*.supabase.co) instead of the HTTPS API URL (https://<project-ref>.supabase.co).',
    }
  }

  if (hostShape === 'supabase.com') {
    return {
      ok: false,
      scheme,
      hostShape,
      error:
        'SUPABASE_URL points to the Supabase web dashboard (supabase.com) instead of your Project API URL (https://<project-ref>.supabase.co).',
    }
  }

  if (process.env.VERCEL && hostShape === 'localhost') {
    return {
      ok: false,
      scheme,
      hostShape,
      error: 'SUPABASE_URL points to localhost, which is unreachable from Vercel serverless functions.',
    }
  }

  return { ok: true, parsed, hostShape }
}

/**
 * Unwraps Node/Undici Error + recursive `.cause` / `AggregateError.errors` chains
 * so transport failures report underlying DNS/TLS/socket codes instead of opaque "fetch failed".
 */
function extractNetworkErrorDetails(
  err: unknown,
  fallback: string,
  secrets: string[] = []
): { code?: string; causeText?: string; formatted: string } {
  const topMsg = err instanceof Error && err.message ? err.message : fallback
  const codes: string[] = []
  const messages: string[] = []

  const visit = (node: unknown, depth: number) => {
    if (!node || depth > 4 || typeof node !== 'object') return
    const rec = node as { code?: unknown; errno?: unknown; syscall?: unknown; message?: unknown; cause?: unknown; errors?: unknown[] }
    if (typeof rec.code === 'string' && rec.code && !codes.includes(rec.code)) {
      codes.push(rec.code)
    }
    if (typeof rec.message === 'string' && rec.message && rec.message !== topMsg && !messages.includes(rec.message)) {
      messages.push(rec.message)
    }
    if (Array.isArray(rec.errors) && rec.errors.length > 0) {
      visit(rec.errors[0], depth + 1)
    }
    if (rec.cause) {
      visit(rec.cause, depth + 1)
    }
  }

  visit(err, 0)

  const codeStr = codes.join('/')
  const deepestMsg = messages[messages.length - 1]
  const rawParts = [topMsg, codeStr ? `[${codeStr}]` : '', deepestMsg ? `(${deepestMsg})` : ''].filter(Boolean)

  return {
    code: codes[0],
    causeText: deepestMsg ? redactSecretText(deepestMsg, secrets) : undefined,
    formatted: redactSecretText(rawParts.join(' '), secrets),
  }
}

export function formatNetworkError(err: unknown, fallback: string, secrets: string[] = []): string {
  return extractNetworkErrorDetails(err, fallback, secrets).formatted
}

function isJwtToken(key: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key.trim())
}

/**
 * Builds Supabase PostgREST headers supporting BOTH legacy service_role JWTs (`eyJ...`)
 * and modern opaque Supabase secret keys (`sb_secret_...`).
 * Per Supabase API key documentation, `sb_secret_` keys are not JWTs: they are sent strictly
 * in the `apikey` header (never in `Authorization: Bearer`) alongside a non-browser User-Agent.
 */
export function buildSupabaseHeaders(key: string, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: key,
    'User-Agent': 'curius-server/3.0',
    ...extra,
  }
  if (isJwtToken(key)) {
    headers.Authorization = `Bearer ${key}`
  }
  return headers
}

export function getPostgresUrl(): string | null {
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
export function redactSecretText(raw: string, secrets: string[] = []): string {
  let out = raw || ''
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join('[redacted]')
  }
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9._-]*/g, '[redacted-jwt]')
    .replace(/sb_(?:secret|publishable|temp)_[A-Za-z0-9._-]+/gi, '[redacted-sb-key]')
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, '[redacted-dsn]')
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)+supabase\.co\b/gi, '[supabase-host]')
    .replace(/\b(?:[a-z0-9-]+\.)+supabase\.co\b/gi, '[supabase-host]')
    .replace(/[\r\n]+/g, ' ')
    .trim()
  return out.length > 240 ? `${out.slice(0, 237)}...` : out
}

interface ParsedSupabaseHttpError {
  authSource: SupabaseAuthSource
  upstreamCode?: string
  upstreamMessage: string
  wwwAuthenticate?: string
  bodyLength: number
  formatted: string
}

export async function inspectSupabaseHttpError(res: Response, secrets: string[]): Promise<ParsedSupabaseHttpError> {
  let code = ''
  let message = ''
  let hint = ''
  let rawBody = ''
  try {
    rawBody = await res.text()
    if (rawBody) {
      try {
        const parsed = JSON.parse(rawBody) as {
          code?: unknown
          message?: unknown
          hint?: unknown
          msg?: unknown
          error?: unknown
          error_description?: unknown
        }
        code = typeof parsed.code === 'string' ? parsed.code : ''
        message =
          typeof parsed.message === 'string'
            ? parsed.message
            : typeof parsed.msg === 'string'
              ? parsed.msg
              : typeof parsed.error_description === 'string'
                ? parsed.error_description
                : typeof parsed.error === 'string'
                  ? parsed.error
                  : ''
        hint = typeof parsed.hint === 'string' ? parsed.hint : ''
      } catch {
        message = rawBody
      }
    }
  } catch {
    // Ignore unreadable response body
  }

  const wwwAuthRaw = res.headers?.get('www-authenticate') || ''
  const sbErrorHeader = res.headers?.get('x-sb-error-code') || ''
  const safeWwwAuth = wwwAuthRaw ? redactSecretText(wwwAuthRaw, secrets) : undefined
  const safeMsg = redactSecretText([message, hint ? `(${hint})` : ''].filter(Boolean).join(' '), secrets)
  const upstreamCode = redactSecretText(code || sbErrorHeader, secrets) || undefined

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    /relation\s+.*curius_public_tournaments.*\s+does not exist/i.test(message) ||
    /Could not find the table\s+.*curius_public_tournaments/i.test(message)
  ) {
    return {
      authSource: 'postgrest',
      upstreamCode,
      upstreamMessage: safeMsg,
      wwwAuthenticate: safeWwwAuth,
      bodyLength: rawBody.length,
      formatted: `Supabase schema error (HTTP ${res.status}): Table public.curius_public_tournaments does not exist. Run the Supabase SQL migration.`,
    }
  }

  // Classify whether 401/403 originated at Supabase API Gateway vs PostgREST
  const isPostgrest =
    /^PGRST/i.test(code) ||
    code === '42501' ||
    /JWSError|PostgREST|permission denied|No suitable key|role\s+"/i.test(`${message} ${wwwAuthRaw}`)
  const isGateway =
    Boolean(sbErrorHeader) ||
    /Invalid API key|No API key found|Forbidden use of secret API key|API key/i.test(message) ||
    (!isPostgrest && rawBody.trim().length === 0)
  const authSource: SupabaseAuthSource = isPostgrest ? 'postgrest' : isGateway ? 'supabase-gateway' : 'unknown'

  if (res.status === 401 || res.status === 403) {
    const detailText =
      safeMsg ||
      (rawBody.trim().length === 0
        ? 'empty response body (gateway rejected API key or User-Agent context)'
        : `HTTP ${res.status}`)
    const parts = [
      `Supabase ${authSource} auth error (HTTP ${res.status})`,
      upstreamCode ? `[${upstreamCode}]` : '',
      `: ${detailText}`,
      safeWwwAuth ? ` | www-authenticate: ${safeWwwAuth}` : '',
    ]
    return {
      authSource,
      upstreamCode,
      upstreamMessage: detailText,
      wwwAuthenticate: safeWwwAuth,
      bodyLength: rawBody.length,
      formatted: redactSecretText(parts.filter(Boolean).join(''), secrets),
    }
  }

  const parts = [
    `Supabase error HTTP ${res.status}`,
    upstreamCode ? `[${upstreamCode}]` : '',
    safeMsg,
  ]
    .filter(Boolean)
    .join(' ')

  return {
    authSource,
    upstreamCode,
    upstreamMessage: safeMsg,
    wwwAuthenticate: safeWwwAuth,
    bodyLength: rawBody.length,
    formatted: redactSecretText(parts, secrets),
  }
}

export async function formatSupabaseHttpError(res: Response, secrets: string[]): Promise<string> {
  return (await inspectSupabaseHttpError(res, secrets)).formatted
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
  'ownerUserId',
  'owner_user_id',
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
    const file = getLocalCacheFile()
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, PublicDbEntry>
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
    fs.mkdirSync(getLocalCacheDir(), { recursive: true })
    fs.writeFileSync(getLocalCacheFile(), JSON.stringify(Object.fromEntries(memoryCache.entries())), 'utf8')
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
    const sbEnv = getSupabaseEnv()!
    const { url, key, rawKey, keyFormat } = sbEnv
    const urlCheck = validateSupabaseApiUrl(url)
    if (!urlCheck.ok) {
      return { ok: false, provider: status.provider, upstreamError: true, error: urlCheck.error }
    }
    if (keyFormat === 'sb_publishable') {
      return {
        ok: false,
        provider: status.provider,
        upstreamError: true,
        error:
          'Configured Supabase key is a publishable key (sb_publishable_...), which cannot bypass RLS. Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY to your sb_secret_... secret key.',
      }
    }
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
          error: await formatSupabaseHttpError(res, [url, key, rawKey]),
        }
      }
      return { ok: true, updatedAt, provider: status.provider }
    } catch (err) {
      return {
        ok: false,
        provider: status.provider,
        upstreamError: true,
        error: formatNetworkError(err, 'Supabase request failed', [url, key, rawKey]),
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
    const sbEnv = getSupabaseEnv()!
    const { url, key, rawKey, keyFormat } = sbEnv
    const urlCheck = validateSupabaseApiUrl(url)
    if (!urlCheck.ok) {
      return {
        ok: false,
        entry: null,
        provider: status.provider,
        upstreamError: true,
        error: urlCheck.error,
      }
    }
    if (keyFormat === 'sb_publishable') {
      return {
        ok: false,
        entry: null,
        provider: status.provider,
        upstreamError: true,
        error:
          'Configured Supabase key is a publishable key (sb_publishable_...), which cannot bypass RLS. Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY to your sb_secret_... secret key.',
      }
    }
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
          error: await formatSupabaseHttpError(res, [url, key, rawKey]),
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
        error: formatNetworkError(err, 'Supabase request failed', [url, key, rawKey]),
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
    const cacheFile = getLocalCacheFile()
    if (fs.existsSync(cacheFile)) {
      const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as Record<string, PublicDbEntry>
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
 * so `/api/public/health?probe=1` can detect URL, DNS, TLS, network, auth, or schema errors
 * while returning safe redacted diagnostics (never exposing API keys, DSNs, or full secrets).
 */
export async function probePublicDbConnection(): Promise<{
  provider: DbProviderKind
  databaseConfigured: boolean
  reachable: boolean
  error?: string
  diagnostics?: {
    urlValid: boolean
    scheme?: string
    hostShape?: string
    dnsResolved?: boolean
    dnsAddressCount?: number
    dnsErrorCode?: string
    keyEnvSource?: 'SUPABASE_SECRET_KEY' | 'SUPABASE_SERVICE_ROLE_KEY'
    keyFormat?: SupabaseKeyFormat
    keyLength?: number
    hadBearerPrefix?: boolean
    hadWhitespaceOrQuotes?: boolean
    authHeadersSent?: string[]
    httpStatus?: number
    authSource?: SupabaseAuthSource
    upstreamCode?: string
    upstreamMessage?: string
    wwwAuthenticate?: string
    bodyLength?: number
    fetchErrorCode?: string
    fetchCause?: string
  }
}> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return { ...status, reachable: false, error: 'Shared database is not configured.' }
  }

  if (status.provider === 'supabase') {
    const sbEnv = getSupabaseEnv()!
    const { url, key, rawKey, keyEnvSource, keyFormat, hadBearerPrefix, hadWhitespaceOrQuotes } = sbEnv
    const requestHeaders = buildSupabaseHeaders(key, { Accept: 'application/json' })
    const authHeadersSent = Object.keys(requestHeaders).filter((h) => h.toLowerCase() === 'apikey' || h.toLowerCase() === 'authorization')
    const urlCheck = validateSupabaseApiUrl(url)
    if (!urlCheck.ok || !urlCheck.parsed) {
      return {
        ...status,
        reachable: false,
        error: urlCheck.error,
        diagnostics: {
          urlValid: false,
          scheme: urlCheck.scheme,
          hostShape: urlCheck.hostShape,
          keyEnvSource,
          keyFormat,
          keyLength: key.length,
          hadBearerPrefix,
          hadWhitespaceOrQuotes,
          authHeadersSent,
        },
      }
    }
    const parsedUrl = urlCheck.parsed

    if (keyFormat === 'sb_publishable') {
      return {
        ...status,
        reachable: false,
        error:
          'Configured Supabase key is a publishable key (sb_publishable_...), which cannot bypass RLS. Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY to your sb_secret_... secret key.',
        diagnostics: {
          urlValid: true,
          scheme: parsedUrl.protocol.replace(/:$/, ''),
          hostShape: urlCheck.hostShape,
          keyEnvSource,
          keyFormat,
          keyLength: key.length,
          hadBearerPrefix,
          hadWhitespaceOrQuotes,
          authHeadersSent,
        },
      }
    }

    let dnsResolved = false
    let dnsAddressCount = 0
    let dnsErrorCode: string | undefined
    try {
      const addrs = await dns.lookup(parsedUrl.hostname, { all: true })
      dnsResolved = Array.isArray(addrs) && addrs.length > 0
      dnsAddressCount = Array.isArray(addrs) ? addrs.length : 0
    } catch (dnsErr) {
      dnsResolved = false
      dnsErrorCode =
        dnsErr && typeof dnsErr === 'object' && 'code' in dnsErr && typeof (dnsErr as { code?: unknown }).code === 'string'
          ? (dnsErr as { code: string }).code
          : 'DNS_LOOKUP_FAILED'
    }

    try {
      const res = await fetch(`${url}/rest/v1/curius_public_tournaments?select=public_code&limit=1`, {
        headers: requestHeaders,
        cache: 'no-store',
        signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(8000) : undefined,
      })
      if (!res.ok) {
        const parsedErr = await inspectSupabaseHttpError(res, [url, key, rawKey])
        return {
          ...status,
          reachable: false,
          error: parsedErr.formatted,
          diagnostics: {
            urlValid: true,
            scheme: parsedUrl.protocol.replace(/:$/, ''),
            hostShape: urlCheck.hostShape,
            dnsResolved,
            dnsAddressCount,
            dnsErrorCode,
            keyEnvSource,
            keyFormat,
            keyLength: key.length,
            hadBearerPrefix,
            hadWhitespaceOrQuotes,
            authHeadersSent,
            httpStatus: res.status,
            authSource: parsedErr.authSource,
            upstreamCode: parsedErr.upstreamCode,
            upstreamMessage: parsedErr.upstreamMessage,
            wwwAuthenticate: parsedErr.wwwAuthenticate,
            bodyLength: parsedErr.bodyLength,
          },
        }
      }
      return {
        ...status,
        reachable: true,
        diagnostics: {
          urlValid: true,
          scheme: parsedUrl.protocol.replace(/:$/, ''),
          hostShape: urlCheck.hostShape,
          dnsResolved,
          dnsAddressCount,
          dnsErrorCode,
          keyEnvSource,
          keyFormat,
          keyLength: key.length,
          hadBearerPrefix,
          hadWhitespaceOrQuotes,
          authHeadersSent,
          httpStatus: res.status,
        },
      }
    } catch (err) {
      const net = extractNetworkErrorDetails(err, 'Supabase probe failed', [url, key, rawKey])
      return {
        ...status,
        reachable: false,
        error: net.formatted,
        diagnostics: {
          urlValid: true,
          scheme: parsedUrl.protocol.replace(/:$/, ''),
          hostShape: urlCheck.hostShape,
          dnsResolved,
          dnsAddressCount,
          dnsErrorCode,
          keyEnvSource,
          keyFormat,
          keyLength: key.length,
          hadBearerPrefix,
          hadWhitespaceOrQuotes,
          authHeadersSent,
          fetchErrorCode: net.code,
          fetchCause: net.causeText,
        },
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
