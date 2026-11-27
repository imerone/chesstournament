import { resolveBrandingTemplate } from './branding'
import { calculateIndividualTournamentStandings } from './individualStandings'
import { deriveDeterministicPublicCode, normalizePublicCode } from './publicIds'
import type { BrandingTemplate, GameResult, GenderCategory, Participant, Player, Team, Tournament } from '../types'

const PUBLIC_BASE_URL_STORAGE_KEY = 'curius-public-base-url'

export interface PublicPlayerRoundHistory {
  roundNumber: number
  boardNumber: number
  color: 'W' | 'B' | 'BYE'
  opponentCode: string | null
  opponentName: string
  opponentRating: number | null
  result: GameResult | null
  pointsEarned: number
  isBye: boolean
  isForfeit: boolean
  isUnplayed: boolean
}

export interface PublicPlayerProfile {
  playerCode: string
  fullName: string
  gender: GenderCategory
  university: string
  faculty: string
  academicYear: string
  rating: number | null
  teamName?: string
  rank: number
  rankLabel: string
  points: number
  played: number
  overTheBoardPlayed: number
  wins: number
  draws: number
  losses: number
  forfeitWins: number
  forfeitLosses: number
  byes: number
  unplayed: number
  buchholzCut1: number
  buchholz: number
  whiteGames: number
  blackGames: number
  whiteScore: number
  blackScore: number
  whiteScorePct: number
  blackScorePct: number
  performancePct: number
  colorSequence: ('W' | 'B' | '-')[]
  isProvisional: boolean
  roundsHistory: PublicPlayerRoundHistory[]
}

export interface PublicSpectatorRosterResult {
  tournamentCode: string
  brandingTemplate: BrandingTemplate
  tournamentName: string
  venue: string
  date: string
  status: Tournament['status']
  isIndividual: boolean
  totalRounds: number
  completedRounds: number
  players: PublicPlayerProfile[]
}

export interface PublicRelayInfo {
  ok: boolean
  relay: boolean
  lanAccessible: boolean
  port: number
  lanOrigins: string[]
  preferredOrigin: string | null
}

export interface PublicDbHealthStatus {
  ok: boolean
  relay: boolean
  databaseConfigured: boolean
  provider: string
}

function scoreForResult(res: GameResult | null, side: 'W' | 'B', winPts = 1, drawPts = 0.5, byePts = 1): number {
  if (!res) return 0
  if (res === 'BYE') return side === 'W' ? byePts : 0
  if (res === '1-0' || res === '1-0F') return side === 'W' ? winPts : 0
  if (res === '0-1' || res === '0-1F') return side === 'B' ? winPts : 0
  if (res === '0.5-0.5') return drawPts
  return 0
}

/**
 * Computes sanitized, PII-free, UUID-free public tournament & player statistics.
 * Uses only separate public identifiers (`tournamentCode`, `playerCode`, `opponentCode`)
 * and strips internal UUIDs (`id`, `participantId`, `playerId`) as well as private
 * student information (`studentId`, `email`, `phone`, `fideId`).
 */
export function buildPublicSpectatorRoster(
  tournament: Tournament,
  participants: Participant[],
  teams: Team[],
  players: Player[]
): PublicSpectatorRosterResult {
  const isIndividual = tournament.tournamentType === 'individual'
  const sortedRounds = [...tournament.rounds].sort((a, b) => a.roundNumber - b.roundNumber)
  const completedRounds = sortedRounds.filter((r) => r.status === 'completed' || r.isLocked).length
  const totalRounds = tournament.swiss?.rounds ?? (sortedRounds.length || 7)

  const tournamentCode =
    normalizePublicCode(tournament.publicCode) ||
    deriveDeterministicPublicCode(tournament.id, new Set<string>(), 6)

  const baseMeta = {
    tournamentCode,
    brandingTemplate: resolveBrandingTemplate(tournament),
    tournamentName: tournament.name,
    venue: tournament.venue || '',
    date: tournament.date || '',
    status: tournament.status,
    isIndividual,
    totalRounds,
    completedRounds,
  }

  const usedEntityCodes = new Set<string>()
  const codeFor = (entity: { id: string; publicCode?: string }): string => {
    const existing = normalizePublicCode(entity.publicCode)
    if (existing) {
      usedEntityCodes.add(existing)
      return existing
    }
    return deriveDeterministicPublicCode(entity.id, usedEntityCodes, 6)
  }

  if (isIndividual) {
    const pIds = new Set(tournament.participantIds || [])
    const scoped = participants.filter((p) => pIds.has(p.id))
    const pCodeMap = new Map(scoped.map((p) => [p.id, codeFor(p)]))
    const pMap = new Map(scoped.map((p) => [p.id, p]))
    const standings = calculateIndividualTournamentStandings(tournament, scoped, 'all')
    const stMap = new Map(standings.map((s) => [s.participantId, s]))

    const profiles: PublicPlayerProfile[] = scoped.map((p) => {
      const st = stMap.get(p.id)
      const history: PublicPlayerRoundHistory[] = []
      const colorSeq: ('W' | 'B' | '-')[] = []
      let whiteGames = 0
      let blackGames = 0
      let whiteScore = 0
      let blackScore = 0

      for (const rnd of sortedRounds) {
        let matched = false
        for (const m of rnd.matches) {
          for (const g of m.games) {
            const isW = g.whitePlayerId === p.id
            const isB = g.blackPlayerId === p.id
            if (!isW && !isB) continue
            matched = true

            const isBye = g.result === 'BYE' || m.awayTeamId === null || g.blackPlayerId === 'BYE'
            const isUnplayed = g.result === 'UNPLAYED'
            const isForfeit = g.result === '1-0F' || g.result === '0-1F' || g.result === '0-0F'
            const color: 'W' | 'B' | 'BYE' = isBye ? 'BYE' : isW ? 'W' : 'B'
            const oppId = isBye ? null : isW ? g.blackPlayerId : g.whitePlayerId
            const opp = oppId ? pMap.get(oppId) : undefined
            const oppCode = oppId ? pCodeMap.get(oppId) || null : null
            const pts = scoreForResult(
              g.result,
              isW ? 'W' : 'B',
              tournament.swiss?.points?.win ?? 1,
              tournament.swiss?.points?.draw ?? 0.5,
              tournament.swiss?.byeHandling?.points ?? 1
            )

            const isOtb = g.result === '1-0' || g.result === '0-1' || g.result === '0.5-0.5'
            if (isOtb && !isBye) {
              if (color === 'W') {
                whiteGames++
                whiteScore += pts
                colorSeq.push('W')
              } else {
                blackGames++
                blackScore += pts
                colorSeq.push('B')
              }
            } else {
              colorSeq.push('-')
            }

            history.push({
              roundNumber: rnd.roundNumber,
              boardNumber: m.boardNumber ?? 1,
              color,
              opponentCode: oppCode,
              opponentName: isBye ? 'BYE' : opp?.fullName || '—',
              opponentRating: opp?.rating ?? null,
              result: g.result,
              pointsEarned: pts,
              isBye,
              isForfeit,
              isUnplayed,
            })
            break
          }
          if (matched) break
        }
      }

      const playedCount = st?.played ?? 0
      const otbTotal = whiteGames + blackGames
      const totalPts = st?.points ?? 0

      return {
        playerCode: pCodeMap.get(p.id)!,
        fullName: p.fullName,
        gender: p.gender,
        university: p.university || '',
        faculty: p.faculty || '',
        academicYear: String(p.academicYear || ''),
        rating: p.rating ?? null,
        rank: st?.rank ?? scoped.length,
        rankLabel: st?.tiedRankLabel ?? String(st?.rank ?? '—'),
        points: totalPts,
        played: playedCount,
        overTheBoardPlayed: st?.overTheBoardPlayed ?? otbTotal,
        wins: st?.wins ?? 0,
        draws: st?.draws ?? 0,
        losses: st?.losses ?? 0,
        forfeitWins: st?.forfeitWins ?? 0,
        forfeitLosses: st?.forfeitLosses ?? 0,
        byes: st?.byes ?? 0,
        unplayed: st?.unplayed ?? 0,
        buchholzCut1: st?.buchholzCut1 ?? 0,
        buchholz: st?.buchholz ?? 0,
        whiteGames,
        blackGames,
        whiteScore,
        blackScore,
        whiteScorePct: whiteGames > 0 ? Math.round((whiteScore / whiteGames) * 100) : 0,
        blackScorePct: blackGames > 0 ? Math.round((blackScore / blackGames) * 100) : 0,
        performancePct: playedCount > 0 ? Math.round((totalPts / playedCount) * 100) : 0,
        colorSequence: colorSeq,
        isProvisional: st?.isProvisional ?? true,
        roundsHistory: history,
      }
    })

    profiles.sort((a, b) => a.rank - b.rank || b.points - a.points || a.fullName.localeCompare(b.fullName))
    return { ...baseMeta, players: profiles }
  }

  // Team tournament player public stats (UUID-free & PII-free)
  const teamIds = new Set(tournament.teamIds || [])
  const teamMap = new Map(teams.map((t) => [t.id, t]))
  const scopedPlayers = players.filter((pl) => teamIds.has(pl.teamId))
  const plCodeMap = new Map(scopedPlayers.map((pl) => [pl.id, codeFor(pl)]))
  const plMap = new Map(players.map((pl) => [pl.id, pl]))

  const rawProfiles: PublicPlayerProfile[] = scopedPlayers.map((pl) => {
    const team = teamMap.get(pl.teamId)
    const history: PublicPlayerRoundHistory[] = []
    const colorSeq: ('W' | 'B' | '-')[] = []
    let points = 0
    let played = 0
    let otbPlayed = 0
    let wins = 0
    let draws = 0
    let losses = 0
    let forfeitWins = 0
    let forfeitLosses = 0
    let unplayed = 0
    let whiteGames = 0
    let blackGames = 0
    let whiteScore = 0
    let blackScore = 0

    for (const rnd of sortedRounds) {
      for (const m of rnd.matches) {
        for (const g of m.games) {
          const isW = g.whitePlayerId === pl.id
          const isB = g.blackPlayerId === pl.id
          if (!isW && !isB) continue

          const side: 'W' | 'B' = isW ? 'W' : 'B'
          const oppId = isW ? g.blackPlayerId : g.whitePlayerId
          const opp = oppId ? plMap.get(oppId) : undefined
          const oppCode = oppId ? plCodeMap.get(oppId) || null : null
          const pts = scoreForResult(g.result, side)
          const isOtb = g.result === '1-0' || g.result === '0-1' || g.result === '0.5-0.5'
          const isForfeit = g.result === '1-0F' || g.result === '0-1F' || g.result === '0-0F'
          const isUnplayed = g.result === 'UNPLAYED'
          const isBye = g.result === 'BYE'

          if (g.result !== null && g.result !== 'DISPUTED') {
            points += pts
            if (isOtb) {
              otbPlayed++
              played++
              if (pts === 1) wins++
              else if (pts === 0.5) draws++
              else losses++
              if (side === 'W') {
                whiteGames++
                whiteScore += pts
                colorSeq.push('W')
              } else {
                blackGames++
                blackScore += pts
                colorSeq.push('B')
              }
            } else if (isForfeit) {
              played++
              if (pts === 1) {
                wins++
                forfeitWins++
              } else {
                losses++
                forfeitLosses++
              }
              colorSeq.push('-')
            } else if (isUnplayed) {
              unplayed++
              colorSeq.push('-')
            }
          }

          history.push({
            roundNumber: rnd.roundNumber,
            boardNumber: m.boardNumber ?? 1,
            color: isBye ? 'BYE' : side,
            opponentCode: oppCode,
            opponentName: opp?.name || (isBye ? 'BYE' : '—'),
            opponentRating: opp?.rating ?? null,
            result: g.result,
            pointsEarned: pts,
            isBye,
            isForfeit,
            isUnplayed,
          })
        }
      }
    }

    return {
      playerCode: plCodeMap.get(pl.id)!,
      fullName: pl.name,
      gender: pl.gender || 'unspecified',
      university: '',
      faculty: '',
      academicYear: '',
      rating: pl.rating ?? null,
      teamName: team?.name || '',
      rank: 0,
      rankLabel: '—',
      points,
      played,
      overTheBoardPlayed: otbPlayed,
      wins,
      draws,
      losses,
      forfeitWins,
      forfeitLosses,
      byes: 0,
      unplayed,
      buchholzCut1: 0,
      buchholz: 0,
      whiteGames,
      blackGames,
      whiteScore,
      blackScore,
      whiteScorePct: whiteGames > 0 ? Math.round((whiteScore / whiteGames) * 100) : 0,
      blackScorePct: blackGames > 0 ? Math.round((blackScore / blackGames) * 100) : 0,
      performancePct: played > 0 ? Math.round((points / played) * 100) : 0,
      colorSequence: colorSeq,
      isProvisional: tournament.status !== 'completed',
      roundsHistory: history,
    }
  })

  rawProfiles.sort((a, b) => b.points - a.points || b.wins - a.wins || a.fullName.localeCompare(b.fullName))
  rawProfiles.forEach((p, idx) => {
    p.rank = idx + 1
    p.rankLabel = String(idx + 1)
  })

  return { ...baseMeta, players: rawProfiles }
}

// ============================================================================
// URL ORIGIN RESOLUTION & SHORT CLEAN ROUTES (/s/:code & /s/:code/p/:playerCode)
// ============================================================================

export function isLocalhostOrigin(urlOrHost: string): boolean {
  const raw = (urlOrHost || '').trim()
  if (!raw) return true
  try {
    const host = new URL(raw.includes('://') ? raw : `http://${raw}`).hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1' || host === '[::1]'
  } catch {
    return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(raw)
  }
}

export function normalizeBaseOrigin(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`)
    return url.origin
  } catch {
    return ''
  }
}

export function getSavedPublicOrigin(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(PUBLIC_BASE_URL_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function savePublicOrigin(rawOrigin: string): void {
  if (typeof window === 'undefined') return
  try {
    const normalized = normalizeBaseOrigin(rawOrigin)
    if (normalized) {
      window.localStorage.setItem(PUBLIC_BASE_URL_STORAGE_KEY, normalized)
    } else {
      window.localStorage.removeItem(PUBLIC_BASE_URL_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function resolvePublicSpectatorOrigin(detectedLanOrigin?: string | null): {
  origin: string
  isLocalhost: boolean
} {
  const saved = normalizeBaseOrigin(getSavedPublicOrigin())
  if (saved) {
    return { origin: saved, isLocalhost: isLocalhostOrigin(saved) }
  }

  const envUrl = normalizeBaseOrigin(
    (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string> }).env?.VITE_PUBLIC_URL) || ''
  )
  if (envUrl) {
    return { origin: envUrl, isLocalhost: isLocalhostOrigin(envUrl) }
  }

  const browserOrigin =
    typeof window !== 'undefined' && window.location?.origin ? normalizeBaseOrigin(window.location.origin) : ''

  if (browserOrigin && !isLocalhostOrigin(browserOrigin)) {
    return { origin: browserOrigin, isLocalhost: false }
  }

  const lan = detectedLanOrigin ? normalizeBaseOrigin(detectedLanOrigin) : ''
  if (lan && !isLocalhostOrigin(lan)) {
    return { origin: lan, isLocalhost: false }
  }

  const fallback = browserOrigin || 'https://curius.lol'
  return { origin: fallback, isLocalhost: isLocalhostOrigin(fallback) }
}

export interface BuildSpectatorUrlOptions {
  tournamentCode: string
  playerCode?: string | null
  origin?: string
}

/**
 * Builds crisp short public URLs WITHOUT hash data bloat:
 * - https://curius.lol/s/ABC123
 * - https://curius.lol/s/ABC123/p/XYZ789
 */
export function buildSpectatorRelativePath(tournamentCode: string, playerCode?: string | null): string {
  const tCode = normalizePublicCode(tournamentCode) || encodeURIComponent(tournamentCode)
  const pCode = playerCode ? normalizePublicCode(playerCode) || encodeURIComponent(playerCode) : ''
  return pCode ? `/s/${tCode}/p/${pCode}` : `/s/${tCode}`
}

export function buildSpectatorUrl(
  tournamentCodeOrOpts: string | BuildSpectatorUrlOptions,
  originArg?: string
): string {
  const opts: BuildSpectatorUrlOptions =
    typeof tournamentCodeOrOpts === 'string'
      ? { tournamentCode: tournamentCodeOrOpts, origin: originArg }
      : tournamentCodeOrOpts

  const base =
    (opts.origin && normalizeBaseOrigin(opts.origin)) || resolvePublicSpectatorOrigin().origin
  return `${base.replace(/\/$/, '')}${buildSpectatorRelativePath(opts.tournamentCode, opts.playerCode)}`
}

export function parseSpectatorRouteParams(
  pathname: string,
  search = ''
): { tournamentCode: string | null; playerCode: string | null } {
  const sp = new URLSearchParams(search)
  const segs = pathname
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .split('/')
    .filter(Boolean)

  // Primary clean short URLs: /s/:tournamentCode and /s/:tournamentCode/p/:playerCode
  if (segs[0] === 's' && segs[1]) {
    const tournamentCode = normalizePublicCode(decodeURIComponent(segs[1])) || decodeURIComponent(segs[1])
    let playerCode: string | null = null
    if (segs[2] === 'p' && segs[3]) {
      playerCode = normalizePublicCode(decodeURIComponent(segs[3])) || decodeURIComponent(segs[3])
    } else if (segs[2] && segs[2] !== 'p') {
      playerCode = normalizePublicCode(decodeURIComponent(segs[2])) || decodeURIComponent(segs[2])
    }
    return { tournamentCode, playerCode }
  }

  // Legacy /spectator/:code/:playerCode compatibility
  if (segs[0] === 'spectator') {
    const pathT = segs[1] ? decodeURIComponent(segs[1]) : null
    const pathP = segs[2] === 'p' && segs[3] ? decodeURIComponent(segs[3]) : segs[2] ? decodeURIComponent(segs[2]) : null
    return {
      tournamentCode: sp.get('c') || sp.get('tournamentCode') || sp.get('tournamentId') || sp.get('t') || pathT,
      playerCode: sp.get('p') || sp.get('playerCode') || sp.get('playerId') || pathP,
    }
  }

  return {
    tournamentCode: sp.get('c') || sp.get('tournamentCode') || sp.get('t') || null,
    playerCode: sp.get('p') || sp.get('playerCode') || null,
  }
}

// ============================================================================
// PUBLIC DATABASE API CLIENT (/api/public/health, /sync, /t/:code)
// ============================================================================

export async function fetchPublicRelayInfo(): Promise<PublicRelayInfo | null> {
  if (typeof fetch === 'undefined') return null
  try {
    const res = await fetch('/api/public-info', { cache: 'no-store' })
    const ct = res.headers.get('content-type') || ''
    if (!res.ok || !ct.includes('application/json')) return null
    const data = (await res.json()) as PublicRelayInfo
    return data?.relay ? data : null
  } catch {
    return null
  }
}

export async function fetchPublicDbHealth(probe = false): Promise<(PublicDbHealthStatus & { reachable?: boolean; error?: string }) | null> {
  if (typeof fetch === 'undefined') return null
  try {
    const res = await fetch(probe ? '/api/public/health?probe=1' : '/api/public/health', { cache: 'no-store' })
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return null
    return (await res.json()) as PublicDbHealthStatus & { reachable?: boolean; error?: string }
  } catch {
    return null
  }
}

export async function publishPublicTournament(
  roster: PublicSpectatorRosterResult
): Promise<{ ok: boolean; provider?: string; updatedAt?: string; upstreamError?: boolean; error?: string }> {
  if (typeof fetch === 'undefined' || !roster?.tournamentCode) {
    return { ok: false, error: 'Unavailable' }
  }
  try {
    const res = await fetch('/api/public/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tournamentCode: roster.tournamentCode,
        tournament: roster,
      }),
    })
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) {
      const text = await res.text().catch(() => '')
      const preview = text ? `: ${text.replace(/\s+/g, ' ').slice(0, 120)}` : ''
      return { ok: false, upstreamError: res.status >= 500, error: `HTTP ${res.status}${preview}` }
    }
    const data = (await res.json()) as {
      ok?: boolean
      provider?: string
      updatedAt?: string
      error?: string
    }
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        provider: data?.provider,
        upstreamError: res.status >= 500 && res.status !== 503,
        error: data?.error || `HTTP ${res.status}`,
      }
    }
    return { ok: true, provider: data.provider, updatedAt: data.updatedAt }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' }
  }
}

export async function fetchPublicTournamentByCode(
  tournamentCode: string,
  playerCode?: string | null
): Promise<{
  ok: boolean
  found: boolean
  databaseConfigured: boolean
  upstreamError?: boolean
  updatedAt?: string
  tournament?: PublicSpectatorRosterResult
  error?: string
}> {
  if (typeof fetch === 'undefined' || !tournamentCode) {
    return { ok: false, found: false, databaseConfigured: false, error: 'Missing code' }
  }
  try {
    const normCode = normalizePublicCode(tournamentCode) || tournamentCode.trim().toUpperCase()
    const normPlayer = playerCode ? normalizePublicCode(playerCode) || playerCode.trim().toUpperCase() : ''
    const url = normPlayer
      ? `/api/public/t/${encodeURIComponent(normCode)}/p/${encodeURIComponent(normPlayer)}`
      : `/api/public/t/${encodeURIComponent(normCode)}`

    const res = await fetch(url, { cache: 'no-store' })
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) {
      return { ok: false, found: false, databaseConfigured: false, error: `Unexpected HTTP ${res.status}` }
    }
    const data = (await res.json()) as {
      ok?: boolean
      databaseConfigured?: boolean
      updatedAt?: string
      tournament?: PublicSpectatorRosterResult
      error?: string
    }
    if (res.status === 503) {
      return { ok: false, found: false, databaseConfigured: false, error: data?.error || 'DB unconfigured' }
    }
    if (res.status >= 500) {
      return {
        ok: false,
        found: false,
        databaseConfigured: true,
        upstreamError: true,
        error: data?.error || `HTTP ${res.status}`,
      }
    }
    if (res.status === 404 || !data?.ok || !data?.tournament) {
      return { ok: false, found: false, databaseConfigured: true, error: data?.error || 'Tournament not found' }
    }
    return {
      ok: true,
      found: true,
      databaseConfigured: true,
      updatedAt: data.updatedAt,
      tournament: data.tournament,
    }
  } catch (err) {
    return {
      ok: false,
      found: false,
      databaseConfigured: true,
      upstreamError: true,
      error: err instanceof Error ? err.message : 'Network error',
    }
  }
}
