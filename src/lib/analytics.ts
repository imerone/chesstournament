// ============================================================================
// TOURNAMENT ANALYTICS & REAL-DATA STATISTICS — Curius v3.0
// ============================================================================
// Derives all statistics strictly from actual tournament records (never mocked).
// ============================================================================

import type { Participant, Player, Team, Tournament } from '../types'
import { calculateIndividualTournamentStandings } from './individualStandings'
import { computeIndividualSwissHistories } from './individualSwiss'
import { computeRegistrationStats } from './registration'

export interface RoundResultBreakdown {
  roundNumber: number
  totalGames: number
  playedGames: number
  whiteWins: number
  blackWins: number
  draws: number
  forfeits: number
  byes: number
  unplayed: number
  disputed: number
  pending: number
}

export interface TournamentAnalyticsSummary {
  registeredParticipants: number
  actualParticipants: number // Active + checked-in or played >= 1 game
  attendanceRatePct: number
  totalGames: number
  completedGames: number // Settled pairings (excludes null, DISPUTED, and UNPLAYED)
  playedGames: number // Actual over-the-board games (1-0, 0-1, 0.5-0.5)
  wins: number // 1-0 + 0-1 (+ forfeit wins if tracked cleanly; whiteWins + blackWins = OTB wins)
  whiteWins: number
  blackWins: number
  draws: number
  forfeits: number
  forfeitWins: number
  doubleForfeits: number
  byes: number
  withdrawals: number
  disputedGames: number
  pendingGames: number
  unplayedGames: number
  repeatEncounters: number
  menCount: number
  womenCount: number
  averageScore: number
  mostCommonResult: string
  completionRatePct: number
  resultsByRound: RoundResultBreakdown[]
  topPerformers: Array<{ name: string; points: number; category: string }>
}

export function computeTournamentAnalytics(
  tournament: Tournament,
  participants: Participant[],
  teams: Team[],
  players: Player[]
): TournamentAnalyticsSummary {
  const isIndividual = tournament.tournamentType === 'individual'
  const regStats = isIndividual
    ? computeRegistrationStats(participants, tournament.regulations?.categories)
    : null

  let totalGames = 0
  let completedGames = 0
  let playedGames = 0
  let whiteWins = 0
  let blackWins = 0
  let draws = 0
  let forfeits = 0
  let forfeitWins = 0
  let doubleForfeits = 0
  let byes = 0
  let unplayedGames = 0
  let disputedGames = 0
  let pendingGames = 0

  const resultFreq = new Map<string, number>()
  const resultsByRound: RoundResultBreakdown[] = []

  // Track repeat encounters cleanly
  const seenPairs = new Set<string>()
  let repeatEncounters = 0

  for (const round of tournament.rounds) {
    const rb: RoundResultBreakdown = {
      roundNumber: round.roundNumber,
      totalGames: 0,
      playedGames: 0,
      whiteWins: 0,
      blackWins: 0,
      draws: 0,
      forfeits: 0,
      byes: 0,
      unplayed: 0,
      disputed: 0,
      pending: 0,
    }

    for (const match of round.matches) {
      if (match.awayTeamId !== null && match.homeTeamId && match.awayTeamId !== '_pending') {
        const pairKey = [match.homeTeamId, match.awayTeamId].sort().join(':')
        if (seenPairs.has(pairKey)) repeatEncounters++
        else seenPairs.add(pairKey)
      }

      if (match.awayTeamId === null && match.games.length === 0) {
        byes++
        rb.byes++
        continue
      }

      for (const game of match.games) {
        if (match.awayTeamId === null || game.result === 'BYE') {
          byes++
          rb.byes++
          continue
        }

        totalGames++
        rb.totalGames++

        if (game.result === null) {
          pendingGames++
          rb.pending++
          continue
        }

        if (game.result === 'DISPUTED') {
          disputedGames++
          rb.disputed++
          continue
        }

        if (game.result === 'UNPLAYED') {
          unplayedGames++
          rb.unplayed++
          // UNPLAYED is NOT a completed/played game!
          continue
        }

        completedGames++
        resultFreq.set(game.result, (resultFreq.get(game.result) || 0) + 1)

        switch (game.result) {
          case '1-0':
            whiteWins++
            playedGames++
            rb.whiteWins++
            rb.playedGames++
            break
          case '0-1':
            blackWins++
            playedGames++
            rb.blackWins++
            rb.playedGames++
            break
          case '0.5-0.5':
            draws++
            playedGames++
            rb.draws++
            rb.playedGames++
            break
          case '1-0F':
          case '0-1F':
            forfeits++
            forfeitWins++
            rb.forfeits++
            break
          case '0-0F':
            forfeits++
            doubleForfeits++
            rb.forfeits++
            break
        }
      }
    }

    resultsByRound.push(rb)
  }

  let mostCommonResult = '—'
  let maxFreq = 0
  for (const [res, count] of resultFreq) {
    if (count > maxFreq) {
      maxFreq = count
      mostCommonResult = `${res} (${count})`
    }
  }

  const wins = whiteWins + blackWins
  const completionRatePct = totalGames > 0 ? Math.round((completedGames / totalGames) * 100) : 0

  let registeredParticipants = 0
  let actualParticipants = 0
  let withdrawals = 0
  let menCount = 0
  let womenCount = 0
  let averageScore = 0
  let topPerformers: Array<{ name: string; points: number; category: string }> = []

  if (isIndividual && regStats) {
    const histories = computeIndividualSwissHistories(tournament, participants)
    registeredParticipants = regStats.totalRegistered
    actualParticipants = participants.filter((p) => {
      if (p.registrationStatus === 'withdrawn' || p.registrationStatus === 'disqualified') {
        const h = histories.get(p.id)
        return h ? h.colorHistory.length > 0 : false
      }
      return p.checkedIn || (histories.get(p.id)?.colorHistory.length ?? 0) > 0
    }).length
    withdrawals = regStats.withdrawn
    menCount = regStats.menCount
    womenCount = regStats.womenCount

    const standings = calculateIndividualTournamentStandings(tournament, participants, 'all')
    if (standings.length > 0) {
      const sum = standings.reduce((acc, s) => acc + s.points, 0)
      averageScore = Number((sum / standings.length).toFixed(2))
      topPerformers = standings.slice(0, 5).map((s) => ({
        name: s.fullName,
        points: s.points,
        category: s.gender,
      }))
    }
  } else {
    registeredParticipants = players.length || teams.length
    actualParticipants = players.length || teams.length
  }

  const attendanceRatePct =
    registeredParticipants > 0
      ? Math.round((actualParticipants / registeredParticipants) * 100)
      : 0

  return {
    registeredParticipants,
    actualParticipants,
    attendanceRatePct,
    totalGames,
    completedGames,
    playedGames,
    wins,
    whiteWins,
    blackWins,
    draws,
    forfeits,
    forfeitWins,
    doubleForfeits,
    byes,
    withdrawals,
    disputedGames,
    pendingGames,
    unplayedGames,
    repeatEncounters,
    menCount,
    womenCount,
    averageScore,
    mostCommonResult,
    completionRatePct,
    resultsByRound,
    topPerformers,
  }
}
