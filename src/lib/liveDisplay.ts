// ============================================================================
// LIVE TOURNAMENT DISPLAY DATA RESOLVER — Curius v3.1
// ============================================================================
// Pure data selectors for Live Standings & Current Round pop-out windows.
// Supports both Individual and Team tournaments without stale cross-tournament
// leakage or exposing sensitive PII (studentId, email, phone).
// ============================================================================

import type { Participant, Player, Team, Tournament } from '../types'

export interface WorkspaceLike {
  tournament: Tournament
  isActive?: boolean
}
import { getTranslationsForLanguage, type Language } from '../i18n'
import { calculateIndividualTournamentStandings, splitCategoryStandings } from './individualStandings'
import {
  calculateKnockoutStandings,
  calculateMatchScore,
  calculateSwissTeamStandings,
  calculateTeamStandings,
} from './standings'

export interface PublicIndividualStandingRow {
  participantId: string
  rankLabel: string
  fullName: string
  gender: 'male' | 'female' | 'other' | 'unspecified'
  points: number
  wins: number
  draws: number
  losses: number
  buchholzCut1: number
  buchholz: number
  rankNumeric: number
}

export interface PublicTeamStandingRow {
  teamId: string
  rank: number
  teamName: string
  teamCode: string
  points: number
  wins: number
  draws: number
  losses: number
  tiebreakPrimary: number
  tiebreakSecondary: number
}

export interface LiveStandingsViewData {
  isIndividual: boolean
  overallIndividual: PublicIndividualStandingRow[]
  menLeaders: PublicIndividualStandingRow[]
  womenLeaders: PublicIndividualStandingRow[]
  separateMenAndWomen: boolean
  femalePrizesAwarded: boolean
  femalePrizeNotice: string | null
  teamRows: PublicTeamStandingRow[]
}

export type LiveMatchStatus = 'playing' | 'finished' | 'bye' | 'disputed'

export interface LiveRoundMatchRow {
  id: string
  boardNumber: number
  whiteLabel: string
  blackLabel: string
  resultText: string
  status: LiveMatchStatus
  isComplete: boolean
}

export interface LiveCurrentRoundViewData {
  isIndividual: boolean
  roundNumber: number
  totalConfiguredRounds: number
  roundStatus: string
  hasMatches: boolean
  matches: LiveRoundMatchRow[]
}

/**
 * Resolve which tournament workspace a pop-out window should render.
 * - If URL query `tournamentId` is given, strictly select only that workspace (never falls back to another stale tournament).
 * - Otherwise resolve `activeWorkspaceId`, defaulting cleanly to `null` if none active.
 */
export function resolveLiveTournament(
  workspaces: WorkspaceLike[],
  activeWorkspaceId: string | null,
  urlTournamentId?: string | null
): Tournament | null {
  if (urlTournamentId) {
    return workspaces.find((ws) => ws.tournament.id === urlTournamentId)?.tournament || null
  }
  if (!activeWorkspaceId) return null
  return workspaces.find((ws) => ws.tournament.id === activeWorkspaceId)?.tournament || null
}

function toPublicIndividualRow(s: {
  participantId: string
  tiedRankLabel: string
  fullName: string
  gender: 'male' | 'female' | 'other' | 'unspecified'
  points: number
  wins: number
  draws: number
  losses: number
  buchholzCut1: number
  buchholz: number
  rank: number
}): PublicIndividualStandingRow {
  return {
    participantId: s.participantId,
    rankLabel: s.tiedRankLabel,
    fullName: s.fullName,
    gender: s.gender,
    points: s.points,
    wins: s.wins,
    draws: s.draws,
    losses: s.losses,
    buchholzCut1: s.buchholzCut1,
    buchholz: s.buchholz,
    rankNumeric: s.rank,
  }
}

export function computeLiveStandingsDisplayData(
  tournament: Tournament,
  participants: Participant[],
  teams: Team[],
  players: Player[],
  lang: Language = 'en'
): LiveStandingsViewData {
  const isIndividual = tournament.tournamentType === 'individual'
  const dict = getTranslationsForLanguage(lang)

  if (isIndividual) {
    const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
    const cats = splitCategoryStandings(overall, tournament.regulations?.categories)
    return {
      isIndividual: true,
      overallIndividual: cats.overall.map(toPublicIndividualRow),
      menLeaders: cats.men.map(toPublicIndividualRow),
      womenLeaders: cats.women.map(toPublicIndividualRow),
      separateMenAndWomen: Boolean(tournament.regulations?.categories?.separateMenAndWomen),
      femalePrizesAwarded: cats.femalePrizesAwarded,
      femalePrizeNotice: cats.femalePrizesAwarded ? null : dict.v3.standings.femalePrizesNotAwarded,
      teamRows: [],
    }
  }

  const rawTeams =
    tournament.format === 'swiss'
      ? calculateSwissTeamStandings(tournament, teams, players, 'all')
      : tournament.format === 'knockout'
        ? calculateKnockoutStandings(tournament, teams, players, 'all')
        : calculateTeamStandings(teams, players, tournament.rounds, tournament.rankingMode, 'all')

  return {
    isIndividual: false,
    overallIndividual: [],
    menLeaders: [],
    womenLeaders: [],
    separateMenAndWomen: false,
    femalePrizesAwarded: false,
    femalePrizeNotice: null,
    teamRows: rawTeams.map((t) => ({
      teamId: t.teamId,
      rank: t.rank,
      teamName: t.teamName,
      teamCode: t.teamCode,
      points: t.points,
      wins: t.matchWins,
      draws: t.matchDraws,
      losses: t.matchLosses,
      tiebreakPrimary: t.buchholzCut1 ?? t.tbDesk,
      tiebreakSecondary: t.buchholz ?? t.tbBlack,
    })),
  }
}

export function computeCurrentRoundDisplayData(
  tournament: Tournament,
  participants: Participant[],
  teams: Team[],
  players: Player[],
  lang: Language = 'en'
): LiveCurrentRoundViewData {
  const isIndividual = tournament.tournamentType === 'individual'
  const dict = getTranslationsForLanguage(lang)
  const rounds = tournament.rounds
  const targetIdx =
    rounds.length === 0
      ? -1
      : Math.min(
          Math.max(0, tournament.liveRoundIndex ?? tournament.currentRoundIndex ?? rounds.length - 1),
          rounds.length - 1
        )
  const round = targetIdx >= 0 ? rounds[targetIdx] : undefined
  const totalConfiguredRounds = tournament.swiss?.rounds || rounds.length

  if (!round || round.matches.length === 0) {
    return {
      isIndividual,
      roundNumber: round?.roundNumber ?? 0,
      totalConfiguredRounds,
      roundStatus: round?.status || 'draft',
      hasMatches: false,
      matches: [],
    }
  }

  const pMap = new Map(participants.map((p) => [p.id, p.fullName]))
  const tMap = new Map(teams.map((tm) => [tm.id, tm.name]))

  const matches: LiveRoundMatchRow[] = round.matches.map((m, idx) => {
    const boardNumber = m.boardNumber ?? idx + 1
    if (isIndividual) {
      const whiteLabel = pMap.get(m.homeTeamId) || m.homeTeamId
      if (m.awayTeamId === null) {
        return {
          id: m.id,
          boardNumber,
          whiteLabel,
          blackLabel: dict.v3.rounds.bye,
          resultText: dict.v3.rounds.byePoint,
          status: 'bye',
          isComplete: true,
        }
      }
      const blackLabel = pMap.get(m.awayTeamId) || m.awayTeamId
      const g = m.games[0]
      const res = g?.result ?? null
      const status: LiveMatchStatus =
        res === 'DISPUTED' ? 'disputed' : res !== null ? 'finished' : 'playing'
      const resultText =
        res === null
          ? '— : —'
          : res === '0.5-0.5'
            ? '½ – ½'
            : res === 'UNPLAYED'
              ? dict.v3.rounds.unplayed
              : res === 'DISPUTED'
                ? dict.v3.rounds.disputed
                : res
      return {
        id: m.id,
        boardNumber,
        whiteLabel,
        blackLabel,
        resultText,
        status,
        isComplete: status === 'finished',
      }
    }

    // Team match score aggregation across all team boards
    const whiteLabel = tMap.get(m.homeTeamId) || m.homeTeamId
    if (m.awayTeamId === null) {
      return {
        id: m.id,
        boardNumber,
        whiteLabel,
        blackLabel: dict.v3.rounds.bye,
        resultText: dict.v3.rounds.bye,
        status: 'bye',
        isComplete: true,
      }
    }

    const blackLabel = tMap.get(m.awayTeamId) || m.awayTeamId
    const hasDisputed = m.games.some((g) => g.result === 'DISPUTED')
    const hasAnyEntered = m.games.some((g) => g.result !== null)
    const allResolved = m.games.length > 0 && m.games.every((g) => g.result !== null && g.result !== 'DISPUTED')
    const score = calculateMatchScore(m, players)

    const status: LiveMatchStatus = hasDisputed ? 'disputed' : allResolved ? 'finished' : 'playing'
    const resultText = hasAnyEntered ? `${score.home} : ${score.away}` : '— : —'

    return {
      id: m.id,
      boardNumber,
      whiteLabel,
      blackLabel,
      resultText,
      status,
      isComplete: allResolved,
    }
  })

  return {
    isIndividual,
    roundNumber: round.roundNumber,
    totalConfiguredRounds,
    roundStatus: round.status || (round.isLocked ? 'completed' : 'in_progress'),
    hasMatches: matches.length > 0,
    matches,
  }
}
