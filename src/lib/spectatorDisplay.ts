import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { resolveBrandingTemplate } from './branding'
import { calculateIndividualTournamentStandings } from './individualStandings'
import type { BrandingTemplate, GameResult, GenderCategory, Participant, Player, Team, Tournament } from '../types'

const PUBLIC_BASE_URL_STORAGE_KEY = 'curius-public-base-url'

export interface PublicPlayerRoundHistory {
  roundNumber: number
  boardNumber: number
  color: 'W' | 'B' | 'BYE'
  opponentId: string | null
  opponentName: string
  opponentRating: number | null
  result: GameResult | null
  pointsEarned: number
  isBye: boolean
  isForfeit: boolean
  isUnplayed: boolean
}

export interface PublicPlayerProfile {
  participantId: string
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
  tournamentId: string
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

function scoreForResult(res: GameResult | null, side: 'W' | 'B', winPts = 1, drawPts = 0.5, byePts = 1): number {
  if (!res) return 0
  if (res === 'BYE') return side === 'W' ? byePts : 0
  if (res === '1-0' || res === '1-0F') return side === 'W' ? winPts : 0
  if (res === '0-1' || res === '0-1F') return side === 'B' ? winPts : 0
  if (res === '0.5-0.5') return drawPts
  return 0
}

/**
 * Computes sanitized, PII-free player profiles & round-by-round histories
 * for the unauthenticated public `/spectator` mobile page and QR code lookup.
 * Explicitly omits `studentId`, `email`, `phone`, and credential fields.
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

  const baseMeta = {
    tournamentId: tournament.id,
    brandingTemplate: resolveBrandingTemplate(tournament),
    tournamentName: tournament.name,
    venue: tournament.venue || '',
    date: tournament.date || '',
    status: tournament.status,
    isIndividual,
    totalRounds,
    completedRounds,
  }

  if (isIndividual) {
    const pIds = new Set(tournament.participantIds || [])
    const scoped = participants.filter((p) => pIds.has(p.id))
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
              opponentId: oppId || null,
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
        participantId: p.id,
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

  // Team tournament player public stats (no PII)
  const teamIds = new Set(tournament.teamIds || [])
  const teamMap = new Map(teams.map((t) => [t.id, t]))
  const scopedPlayers = players.filter((pl) => teamIds.has(pl.teamId))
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
            opponentId: oppId || null,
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
      participantId: pl.id,
      fullName: pl.name,
      gender: 'unspecified',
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
// URL ORIGIN RESOLUTION, RELAY SYNC & PORTABLE COMPRESSED FALLBACK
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

  const fallback = browserOrigin || 'https://curius.app'
  return { origin: fallback, isLocalhost: isLocalhostOrigin(fallback) }
}

function uint8ToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToUint8(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4)
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

const GENDER_TO_CODE: Record<GenderCategory, number> = {
  male: 0,
  female: 1,
  other: 2,
  unspecified: 3,
}
const CODE_TO_GENDER: GenderCategory[] = ['male', 'female', 'other', 'unspecified']

/**
 * Encodes a PII-free compact spectator roster snapshot using DEFLATE + base64url
 * so QR links still render on phones when hosted on pure static CDNs with no relay backend.
 */
export function encodePortableRosterPayload(roster: PublicSpectatorRosterResult): string {
  const compact = [
    1, // schema v1
    roster.tournamentId,
    roster.brandingTemplate === 'narxoz' ? 1 : 0,
    roster.tournamentName,
    roster.venue,
    roster.date,
    roster.status,
    roster.isIndividual ? 1 : 0,
    roster.totalRounds,
    roster.completedRounds,
    roster.players.map((p) => [
      p.participantId,
      p.fullName,
      GENDER_TO_CODE[p.gender] ?? 3,
      p.university,
      p.faculty,
      p.academicYear,
      p.rating,
      p.teamName || '',
      p.rank,
      p.rankLabel,
      p.points,
      p.played,
      p.wins,
      p.draws,
      p.losses,
      p.buchholzCut1,
      p.buchholz,
      p.whiteGames,
      p.blackGames,
      p.whiteScore,
      p.blackScore,
      p.roundsHistory.map((h) => [
        h.roundNumber,
        h.boardNumber,
        h.color === 'W' ? 0 : h.color === 'B' ? 1 : 2,
        h.opponentId || '',
        h.opponentName,
        h.opponentRating,
        h.result,
        h.pointsEarned,
      ]),
    ]),
  ]
  const compressed = deflateSync(strToU8(JSON.stringify(compact)), { level: 9 })
  return uint8ToBase64Url(compressed)
}

export function decodePortableRosterPayload(token: string): PublicSpectatorRosterResult | null {
  try {
    const raw = strFromU8(inflateSync(base64UrlToUint8(token.trim())))
    const arr = JSON.parse(raw) as unknown[]
    if (!Array.isArray(arr) || arr[0] !== 1) return null

    const [
      ,
      tournamentId,
      tplCode,
      tournamentName,
      venue,
      date,
      status,
      indCode,
      totalRounds,
      completedRounds,
      rawPlayers,
    ] = arr as [
      number,
      string,
      number,
      string,
      string,
      string,
      Tournament['status'],
      number,
      number,
      number,
      unknown[][],
    ]

    const players: PublicPlayerProfile[] = (rawPlayers || []).map((row) => {
      const [
        participantId,
        fullName,
        gCode,
        university,
        faculty,
        academicYear,
        rating,
        teamName,
        rank,
        rankLabel,
        points,
        played,
        wins,
        draws,
        losses,
        buchholzCut1,
        buchholz,
        whiteGames,
        blackGames,
        whiteScore,
        blackScore,
        rawHist,
      ] = row as [
        string,
        string,
        number,
        string,
        string,
        string,
        number | null,
        string,
        number,
        string,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        unknown[][],
      ]

      const roundsHistory: PublicPlayerRoundHistory[] = (rawHist || []).map((hr) => {
        const [rn, bn, cc, oppId, oppName, oppRating, res, pts] = hr as [
          number,
          number,
          number,
          string,
          string,
          number | null,
          GameResult | null,
          number,
        ]
        const color: 'W' | 'B' | 'BYE' = cc === 0 ? 'W' : cc === 1 ? 'B' : 'BYE'
        return {
          roundNumber: rn,
          boardNumber: bn,
          color,
          opponentId: oppId || null,
          opponentName: oppName,
          opponentRating: oppRating,
          result: res,
          pointsEarned: pts,
          isBye: color === 'BYE' || res === 'BYE',
          isForfeit: res === '1-0F' || res === '0-1F' || res === '0-0F',
          isUnplayed: res === 'UNPLAYED',
        }
      })

      const colorSequence: ('W' | 'B' | '-')[] = roundsHistory.map((h) => {
        const isOtb = h.result === '1-0' || h.result === '0-1' || h.result === '0.5-0.5'
        return isOtb && (h.color === 'W' || h.color === 'B') ? h.color : '-'
      })

      return {
        participantId,
        fullName,
        gender: CODE_TO_GENDER[gCode] ?? 'unspecified',
        university,
        faculty,
        academicYear,
        rating,
        teamName: teamName || undefined,
        rank,
        rankLabel,
        points,
        played,
        overTheBoardPlayed: whiteGames + blackGames,
        wins,
        draws,
        losses,
        forfeitWins: 0,
        forfeitLosses: 0,
        byes: roundsHistory.filter((h) => h.isBye).length,
        unplayed: roundsHistory.filter((h) => h.isUnplayed).length,
        buchholzCut1,
        buchholz,
        whiteGames,
        blackGames,
        whiteScore,
        blackScore,
        whiteScorePct: whiteGames > 0 ? Math.round((whiteScore / whiteGames) * 100) : 0,
        blackScorePct: blackGames > 0 ? Math.round((blackScore / blackGames) * 100) : 0,
        performancePct: played > 0 ? Math.round((points / played) * 100) : 0,
        colorSequence,
        isProvisional: status !== 'completed',
        roundsHistory,
      }
    })

    return {
      tournamentId,
      brandingTemplate: tplCode === 1 ? 'narxoz' : 'curius',
      tournamentName,
      venue,
      date,
      status,
      isIndividual: indCode === 1,
      totalRounds,
      completedRounds,
      players,
    }
  } catch {
    return null
  }
}

export interface BuildSpectatorUrlOptions {
  tournamentId: string
  playerId?: string | null
  origin?: string
  portableRoster?: PublicSpectatorRosterResult | null
  includePortableFallback?: boolean
}

/**
 * Builds the unauthenticated mobile-friendly `/spectator` URL for QR linking.
 * Supports passing either an explicit options object or `(tournamentId, origin)`.
 */
export function buildSpectatorUrl(
  tournamentIdOrOpts: string | BuildSpectatorUrlOptions,
  originArg?: string
): string {
  const opts: BuildSpectatorUrlOptions =
    typeof tournamentIdOrOpts === 'string'
      ? { tournamentId: tournamentIdOrOpts, origin: originArg }
      : tournamentIdOrOpts

  const base =
    (opts.origin && normalizeBaseOrigin(opts.origin)) || resolvePublicSpectatorOrigin().origin
  const params = new URLSearchParams()
  params.set('tournamentId', opts.tournamentId)
  if (opts.playerId) params.set('playerId', opts.playerId)

  let url = `${base.replace(/\/$/, '')}/spectator?${params.toString()}`
  if (opts.includePortableFallback && opts.portableRoster) {
    try {
      const encoded = encodePortableRosterPayload(opts.portableRoster)
      // Keep QR URL reliably within mobile camera Level M comfortable density (< 1800 chars)
      if (encoded.length + url.length + 3 <= 1800) {
        url += `#d=${encoded}`
      }
    } catch {
      // Omit portable payload on unexpected compression failure
    }
  }
  return url
}

export function buildSpectatorRelativePath(tournamentId: string, playerId?: string | null): string {
  const params = new URLSearchParams()
  params.set('tournamentId', tournamentId)
  if (playerId) params.set('playerId', playerId)
  return `/spectator?${params.toString()}`
}

export function parseSpectatorRouteParams(
  pathname: string,
  search: string,
  hash = ''
): { tournamentId: string | null; playerId: string | null; portableData: string | null } {
  const sp = new URLSearchParams(search)
  const cleanSegments = pathname
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .split('/')
    .filter(Boolean)

  // Support /spectator/:tournamentId/:playerId as well as ?tournamentId=...&playerId=...
  const pathTournamentId = cleanSegments[0] === 'spectator' && cleanSegments[1] ? decodeURIComponent(cleanSegments[1]) : null
  const pathPlayerId = cleanSegments[0] === 'spectator' && cleanSegments[2] ? decodeURIComponent(cleanSegments[2]) : null

  const tournamentId = sp.get('tournamentId') || sp.get('t') || pathTournamentId
  const playerId = sp.get('playerId') || sp.get('p') || pathPlayerId

  let portableData = sp.get('d')
  if (!portableData && hash) {
    const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
    portableData = hashParams.get('d')
  }

  return { tournamentId, playerId, portableData }
}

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

export async function publishPublicRosterSnapshot(
  tournamentId: string,
  roster: PublicSpectatorRosterResult
): Promise<boolean> {
  if (typeof fetch === 'undefined' || !tournamentId) return false
  try {
    const res = await fetch('/api/public-snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tournamentId, roster }),
    })
    const ct = res.headers.get('content-type') || ''
    if (!res.ok || !ct.includes('application/json')) return false
    const data = (await res.json()) as { ok?: boolean; relay?: boolean }
    return Boolean(data?.ok && data?.relay)
  } catch {
    return false
  }
}

export async function fetchPublicRosterSnapshot(
  tournamentId: string
): Promise<{ updatedAt: string; roster: PublicSpectatorRosterResult } | null> {
  if (typeof fetch === 'undefined' || !tournamentId) return null
  try {
    const res = await fetch(`/api/public-snapshot?tournamentId=${encodeURIComponent(tournamentId)}`, {
      cache: 'no-store',
    })
    const ct = res.headers.get('content-type') || ''
    if (!res.ok || !ct.includes('application/json')) return null
    const data = (await res.json()) as { ok?: boolean; relay?: boolean; updatedAt?: string; roster?: PublicSpectatorRosterResult }
    if (!data?.ok || !data?.relay || !data?.roster) return null
    return { updatedAt: data.updatedAt || '', roster: data.roster }
  } catch {
    return null
  }
}
