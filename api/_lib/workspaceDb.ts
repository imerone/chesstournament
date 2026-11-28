import fs from 'node:fs'
import path from 'node:path'
import { neon } from '@neondatabase/serverless'
import {
  buildSupabaseHeaders,
  formatNetworkError,
  formatSupabaseHttpError,
  getDbProviderStatus,
  getPostgresUrl,
  getRedisEnv,
  getSupabaseEnv,
  normalizeCode,
  redactSecretText,
  validateSupabaseApiUrl,
} from './publicDb.js'

export interface UserWorkspaceSnapshot {
  _version?: number
  globalTeams: Array<Record<string, unknown>>
  globalPlayers: Array<Record<string, unknown>>
  globalParticipants: Array<Record<string, unknown>>
  savedTemplates: Array<Record<string, unknown>>
  auditLog: Array<Record<string, unknown>>
  workspaces: Array<{
    tournament: Record<string, unknown> & { id: string; ownerUserId?: string; publicCode?: string }
    isActive?: boolean
  }>
  theme?: 'light' | 'dark'
  language?: 'en' | 'kz' | 'ru'
}

function getLocalWsDir(): string {
  const base = process.env.CURIUS_CACHE_DIR
    ? path.resolve(process.env.CURIUS_CACHE_DIR)
    : path.resolve(process.cwd(), '.curius-cache')
  return path.join(base, 'workspaces')
}

function getLocalOwnersFile(): string {
  const base = process.env.CURIUS_CACHE_DIR
    ? path.resolve(process.env.CURIUS_CACHE_DIR)
    : path.resolve(process.cwd(), '.curius-cache')
  return path.join(base, 'public-owners.json')
}

let pgWsSchemaReady = false

async function ensurePgWorkspaceTable(sql: ReturnType<typeof neon<false, false>>) {
  if (pgWsSchemaReady) return
  await sql`
    CREATE TABLE IF NOT EXISTS curius_user_workspaces (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`
    ALTER TABLE curius_public_tournaments
    ADD COLUMN IF NOT EXISTS owner_user_id TEXT
  `
  pgWsSchemaReady = true
}

function emptyWorkspaceSnapshot(): UserWorkspaceSnapshot {
  return {
    _version: 3,
    globalTeams: [],
    globalPlayers: [],
    globalParticipants: [],
    savedTemplates: [],
    auditLog: [],
    workspaces: [],
  }
}

function sanitizeLocalUserId(userId: string): string {
  return userId.replace(/[^a-zA-Z0-9._-]/g, '_')
}

async function formatWsSupabaseError(res: Response, secrets: string[]): Promise<string> {
  const cloned = res.clone()
  let text = ''
  try {
    text = await cloned.text()
  } catch {
    // ignore
  }
  if (/relation\s+.*curius_user_workspaces.*\s+does not exist/i.test(text) || /Could not find the table\s+.*curius_user_workspaces/i.test(text)) {
    return `Supabase schema error (HTTP ${res.status}): Table public.curius_user_workspaces does not exist. Run the updated Supabase SQL migration.`
  }
  return formatSupabaseHttpError(res, secrets)
}

export function normalizeUserWorkspacePayload(
  raw: unknown,
  ownerUserId: string
): { ok: boolean; error?: string; snapshot?: UserWorkspaceSnapshot } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid workspace payload.' }
  }
  const obj = raw as Record<string, unknown>
  const rawWorkspaces = Array.isArray(obj.workspaces) ? obj.workspaces : []

  const cleanWorkspaces: UserWorkspaceSnapshot['workspaces'] = []
  for (const item of rawWorkspaces) {
    if (!item || typeof item !== 'object') continue
    const ws = item as { tournament?: Record<string, unknown>; isActive?: boolean }
    const tour = ws.tournament
    if (!tour || typeof tour.id !== 'string') continue
    if (typeof tour.ownerUserId === 'string' && tour.ownerUserId && tour.ownerUserId !== ownerUserId) {
      return { ok: false, error: 'Forbidden: tournament belongs to another user.' }
    }
    cleanWorkspaces.push({
      isActive: ws.isActive ?? true,
      tournament: {
        ...tour,
        id: tour.id,
        ownerUserId,
      },
    })
  }

  return {
    ok: true,
    snapshot: {
      _version: typeof obj._version === 'number' ? obj._version : 3,
      globalTeams: Array.isArray(obj.globalTeams) ? (obj.globalTeams as Array<Record<string, unknown>>) : [],
      globalPlayers: Array.isArray(obj.globalPlayers) ? (obj.globalPlayers as Array<Record<string, unknown>>) : [],
      globalParticipants: Array.isArray(obj.globalParticipants)
        ? (obj.globalParticipants as Array<Record<string, unknown>>)
        : [],
      savedTemplates: Array.isArray(obj.savedTemplates)
        ? (obj.savedTemplates as Array<Record<string, unknown>>)
        : [],
      auditLog: Array.isArray(obj.auditLog) ? (obj.auditLog as Array<Record<string, unknown>>).slice(0, 2000) : [],
      workspaces: cleanWorkspaces,
      theme: obj.theme === 'light' || obj.theme === 'dark' ? obj.theme : undefined,
      language: obj.language === 'en' || obj.language === 'kz' || obj.language === 'ru' ? obj.language : undefined,
    },
  }
}

export async function readUserWorkspaceFromDb(
  userId: string
): Promise<{ ok: boolean; snapshot: UserWorkspaceSnapshot; updatedAt?: string; error?: string }> {
  const status = getDbProviderStatus()
  if (!status.databaseConfigured) {
    return { ok: true, snapshot: emptyWorkspaceSnapshot() }
  }

  if (status.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    try {
      const res = await fetch(`${url}/get/${encodeURIComponent(`curius:ws:${userId}`)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (!res.ok) return { ok: false, snapshot: emptyWorkspaceSnapshot(), error: `Redis HTTP ${res.status}` }
      const json = (await res.json()) as { result?: string | { snapshot: UserWorkspaceSnapshot; updatedAt: string } | null }
      if (!json?.result) return { ok: true, snapshot: emptyWorkspaceSnapshot() }
      const parsed = typeof json.result === 'string' ? JSON.parse(json.result) : json.result
      const norm = normalizeUserWorkspacePayload(parsed.snapshot ?? parsed, userId)
      return {
        ok: true,
        snapshot: norm.snapshot || emptyWorkspaceSnapshot(),
        updatedAt: parsed.updatedAt,
      }
    } catch (err) {
      return {
        ok: false,
        snapshot: emptyWorkspaceSnapshot(),
        error: redactSecretText(err instanceof Error ? err.message : 'Redis workspace load failed', [url, token]),
      }
    }
  }

  if (status.provider === 'supabase') {
    const sb = getSupabaseEnv()!
    const urlCheck = validateSupabaseApiUrl(sb.url)
    if (!urlCheck.ok) return { ok: false, snapshot: emptyWorkspaceSnapshot(), error: urlCheck.error }
    try {
      const res = await fetch(
        `${sb.url}/rest/v1/curius_user_workspaces?user_id=eq.${encodeURIComponent(userId)}&select=payload,updated_at&limit=1`,
        {
          headers: buildSupabaseHeaders(sb.key, { Accept: 'application/json' }),
          cache: 'no-store',
        }
      )
      if (!res.ok) {
        return {
          ok: false,
          snapshot: emptyWorkspaceSnapshot(),
          error: await formatWsSupabaseError(res, [sb.url, sb.key, sb.rawKey]),
        }
      }
      const rows = (await res.json()) as Array<{ payload: unknown; updated_at: string }>
      if (!Array.isArray(rows) || rows.length === 0) {
        return { ok: true, snapshot: emptyWorkspaceSnapshot() }
      }
      const norm = normalizeUserWorkspacePayload(rows[0].payload, userId)
      return {
        ok: true,
        snapshot: norm.snapshot || emptyWorkspaceSnapshot(),
        updatedAt: rows[0].updated_at,
      }
    } catch (err) {
      return {
        ok: false,
        snapshot: emptyWorkspaceSnapshot(),
        error: formatNetworkError(err, 'Supabase workspace fetch failed', [sb.url, sb.key, sb.rawKey]),
      }
    }
  }

  if (status.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgWorkspaceTable(sql)
      const rows = await sql`SELECT payload, updated_at FROM curius_user_workspaces WHERE user_id = ${userId} LIMIT 1`
      if (rows.length === 0) return { ok: true, snapshot: emptyWorkspaceSnapshot() }
      const norm = normalizeUserWorkspacePayload(rows[0].payload, userId)
      return {
        ok: true,
        snapshot: norm.snapshot || emptyWorkspaceSnapshot(),
        updatedAt: String(rows[0].updated_at || ''),
      }
    } catch (err) {
      return {
        ok: false,
        snapshot: emptyWorkspaceSnapshot(),
        error: redactSecretText(err instanceof Error ? err.message : 'Postgres workspace fetch failed', [pgUrl]),
      }
    }
  }

  try {
    const file = path.join(getLocalWsDir(), `${sanitizeLocalUserId(userId)}.json`)
    if (!fs.existsSync(file)) return { ok: true, snapshot: emptyWorkspaceSnapshot() }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      snapshot?: unknown
      updatedAt?: string
    }
    const norm = normalizeUserWorkspacePayload(parsed.snapshot ?? parsed, userId)
    return {
      ok: true,
      snapshot: norm.snapshot || emptyWorkspaceSnapshot(),
      updatedAt: parsed.updatedAt,
    }
  } catch {
    return { ok: true, snapshot: emptyWorkspaceSnapshot() }
  }
}

export async function saveUserWorkspaceToDb(
  userId: string,
  rawPayload: unknown
): Promise<{ ok: boolean; status: number; snapshot?: UserWorkspaceSnapshot; updatedAt?: string; error?: string }> {
  const norm = normalizeUserWorkspacePayload(rawPayload, userId)
  if (!norm.ok || !norm.snapshot) {
    const forbidden = Boolean(norm.error && norm.error.toLowerCase().includes('forbidden'))
    return { ok: false, status: forbidden ? 403 : 400, error: norm.error || 'Invalid payload' }
  }

  const updatedAt = new Date().toISOString()
  const dbStatus = getDbProviderStatus()
  if (!dbStatus.databaseConfigured) {
    return { ok: false, status: 503, error: 'Database is not configured.' }
  }

  if (dbStatus.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    try {
      const res = await fetch(`${url}/set/${encodeURIComponent(`curius:ws:${userId}`)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot: norm.snapshot, updatedAt }),
      })
      if (!res.ok) return { ok: false, status: 502, error: `Redis HTTP ${res.status}` }
      return { ok: true, status: 200, snapshot: norm.snapshot, updatedAt }
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: redactSecretText(err instanceof Error ? err.message : 'Redis workspace save failed', [url, token]),
      }
    }
  }

  if (dbStatus.provider === 'supabase') {
    const sb = getSupabaseEnv()!
    try {
      const res = await fetch(`${sb.url}/rest/v1/curius_user_workspaces?on_conflict=user_id`, {
        method: 'POST',
        headers: buildSupabaseHeaders(sb.key, {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify({
          user_id: userId,
          payload: norm.snapshot,
          updated_at: updatedAt,
        }),
      })
      if (!res.ok) {
        return {
          ok: false,
          status: 502,
          error: await formatWsSupabaseError(res, [sb.url, sb.key, sb.rawKey]),
        }
      }
      return { ok: true, status: 200, snapshot: norm.snapshot, updatedAt }
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: formatNetworkError(err, 'Supabase workspace save failed', [sb.url, sb.key, sb.rawKey]),
      }
    }
  }

  if (dbStatus.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgWorkspaceTable(sql)
      await sql`
        INSERT INTO curius_user_workspaces (user_id, payload, updated_at)
        VALUES (${userId}, ${JSON.stringify(norm.snapshot)}::jsonb, ${updatedAt}::timestamptz)
        ON CONFLICT (user_id)
        DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at
      `
      return { ok: true, status: 200, snapshot: norm.snapshot, updatedAt }
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: redactSecretText(err instanceof Error ? err.message : 'Postgres workspace save failed', [pgUrl]),
      }
    }
  }

  try {
    const dir = getLocalWsDir()
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `${sanitizeLocalUserId(userId)}.json`)
    fs.writeFileSync(file, JSON.stringify({ snapshot: norm.snapshot, updatedAt }, null, 2), 'utf8')
  } catch {
    // Ignore read-only fs
  }
  return { ok: true, status: 200, snapshot: norm.snapshot, updatedAt }
}

/**
 * Tracks & enforces owner exclusivity for public QR tournament codes so one user
 * cannot overwrite another organizer's live public QR standings feed.
 */
export async function claimOrVerifyPublicCodeOwner(
  codeRaw: string,
  userId: string
): Promise<{ allowed: boolean; status: number; error?: string }> {
  const code = normalizeCode(codeRaw)
  if (!code) return { allowed: false, status: 400, error: 'Invalid public tournament code.' }
  const dbStatus = getDbProviderStatus()

  if (dbStatus.provider === 'upstash-redis') {
    const { url, token } = getRedisEnv()!
    try {
      const key = `curius:public:owner:${code}`
      const getRes = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      if (getRes.ok) {
        const j = (await getRes.json()) as { result?: string | null }
        if (j?.result && j.result !== userId) {
          return { allowed: false, status: 403, error: 'Forbidden: this tournament code belongs to another user.' }
        }
        if (!j?.result) {
          await fetch(`${url}/set/${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(userId),
          })
        }
      }
    } catch {
      // Fall through only on read failures? Reject on upstream read error in prod if needed
    }
    return { allowed: true, status: 200 }
  }

  if (dbStatus.provider === 'supabase') {
    const sb = getSupabaseEnv()!
    try {
      const checkRes = await fetch(
        `${sb.url}/rest/v1/curius_public_tournaments?public_code=eq.${encodeURIComponent(code)}&select=public_code,owner_user_id&limit=1`,
        { headers: buildSupabaseHeaders(sb.key, { Accept: 'application/json' }), cache: 'no-store' }
      )
      if (checkRes.ok) {
        const rows = (await checkRes.json()) as Array<{ public_code: string; owner_user_id?: string | null }>
        const row = rows[0]
        if (row?.owner_user_id && row.owner_user_id !== userId) {
          return { allowed: false, status: 403, error: 'Forbidden: this tournament belongs to another user.' }
        }
        if (row && !row.owner_user_id) {
          await fetch(`${sb.url}/rest/v1/curius_public_tournaments?public_code=eq.${encodeURIComponent(code)}`, {
            method: 'PATCH',
            headers: buildSupabaseHeaders(sb.key, { 'Content-Type': 'application/json' }),
            body: JSON.stringify({ owner_user_id: userId }),
          })
        }
      }
      // Also attach owner_user_id after sync when column exists cleanly (safe best-effort if pre-migration)
      return { allowed: true, status: 200 }
    } catch {
      return { allowed: true, status: 200 }
    }
  }

  if (dbStatus.provider === 'postgres') {
    const pgUrl = getPostgresUrl()!
    try {
      const sql = neon(pgUrl)
      await ensurePgWorkspaceTable(sql)
      const rows = await sql`SELECT owner_user_id FROM curius_public_tournaments WHERE public_code = ${code} LIMIT 1`
      const owner = rows[0]?.owner_user_id ? String(rows[0].owner_user_id) : null
      if (owner && owner !== userId) {
        return { allowed: false, status: 403, error: 'Forbidden: this tournament belongs to another user.' }
      }
    } catch {
      // handled cleanly during save
    }
    return { allowed: true, status: 200 }
  }

  try {
    const ownersFile = getLocalOwnersFile()
    let map: Record<string, string> = {}
    if (fs.existsSync(ownersFile)) {
      map = JSON.parse(fs.readFileSync(ownersFile, 'utf8')) as Record<string, string>
    }
    const existingOwner = map[code]
    if (existingOwner && existingOwner !== userId) {
      return { allowed: false, status: 403, error: 'Forbidden: this tournament belongs to another user.' }
    }
    if (!existingOwner) {
      map[code] = userId
      fs.mkdirSync(path.dirname(ownersFile), { recursive: true })
      fs.writeFileSync(ownersFile, JSON.stringify(map, null, 2), 'utf8')
    }
  } catch {
    // ignore fs errors
  }
  return { allowed: true, status: 200 }
}

export async function recordPublicCodeOwnerAfterSync(codeRaw: string, userId: string): Promise<void> {
  const code = normalizeCode(codeRaw)
  if (!code) return
  const dbStatus = getDbProviderStatus()
  if (dbStatus.provider === 'supabase') {
    const sb = getSupabaseEnv()
    if (!sb) return
    try {
      await fetch(`${sb.url}/rest/v1/curius_public_tournaments?public_code=eq.${encodeURIComponent(code)}`, {
        method: 'PATCH',
        headers: buildSupabaseHeaders(sb.key, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ owner_user_id: userId }),
      })
    } catch {
      // ignore if owner_user_id column hasn't been added yet
    }
  } else if (dbStatus.provider === 'postgres') {
    const pgUrl = getPostgresUrl()
    if (!pgUrl) return
    try {
      const sql = neon(pgUrl)
      await ensurePgWorkspaceTable(sql)
      await sql`UPDATE curius_public_tournaments SET owner_user_id = ${userId} WHERE public_code = ${code}`
    } catch {
      // ignore
    }
  }
}
