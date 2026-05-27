// ============================================================================
// ROUND ROBIN PAIRING ENGINE — Generalized Circle Method
// ============================================================================
// Supports any team count (2..64+), single and double round robin.
// Uses penalty-based optimizer for home/away assignment.
// No hardcoded templates.
// ============================================================================

import { v4 as uuidv4 } from 'uuid'
import type {
  Team,
  Player,
  Round,
  Match,
  Game,
  RoundPairing,
  TeamPairing,
  PlayerColor,
  PairingWarning,
} from '../types'
import {
  optimizeRoundSides,
  buildSideHistories,
  generateValidationReport,
  type PenaltyReport,
} from './pairingPenalty'

// ============================================================================
// CIRCLE METHOD — Raw Pairing Generation
// ============================================================================

/**
 * Generate round robin pairings using the standard circle (polygon) method.
 * Works for any N ≥ 2.
 *
 * For N teams (even): N-1 rounds, N/2 matches per round.
 * For N teams (odd):  N rounds, (N-1)/2 matches + 1 BYE per round.
 *
 * Algorithm: Fix team[0], rotate teams[1..N-1] clockwise each round.
 * Pair team[i] with team[N-1-i] within the rotated array.
 *
 * @returns Raw pairings (teamA vs teamB, no home/away assignment yet)
 */
export function generateCirclePairings(
  teamIds: string[]
): Array<{ pairings: Array<{ teamA: string; teamB: string }>; byeTeamId?: string }> {
  if (teamIds.length < 2) return []

  const isOdd = teamIds.length % 2 !== 0
  const teams = isOdd ? [...teamIds, 'BYE'] : [...teamIds]
  const n = teams.length
  const numRounds = n - 1

  const rounds: Array<{ pairings: Array<{ teamA: string; teamB: string }>; byeTeamId?: string }> = []

  // Fixed element is teams[0], rotating pool is teams[1..n-1]
  const fixed = teams[0]
  let pool = teams.slice(1)

  for (let round = 0; round < numRounds; round++) {
    const roundPairings: Array<{ teamA: string; teamB: string }> = []
    let byeTeamId: string | undefined

    // Pair fixed with pool[0]
    const opponent = pool[0]
    if (fixed === 'BYE') {
      byeTeamId = opponent
    } else if (opponent === 'BYE') {
      byeTeamId = fixed
    } else {
      // Alternate who is listed first for variety
      if (round % 2 === 0) {
        roundPairings.push({ teamA: fixed, teamB: opponent })
      } else {
        roundPairings.push({ teamA: opponent, teamB: fixed })
      }
    }

    // Pair remaining: pool[i] with pool[n-2-i]
    for (let i = 1; i < pool.length / 2 + 0.5; i++) {
      const j = pool.length - i
      if (i >= j) break
      const a = pool[i]
      const b = pool[j]

      if (a === 'BYE') {
        byeTeamId = b
      } else if (b === 'BYE') {
        byeTeamId = a
      } else {
        roundPairings.push({ teamA: a, teamB: b })
      }
    }

    rounds.push({ pairings: roundPairings, byeTeamId })

    // Rotate pool: last element moves to front
    pool = [pool[pool.length - 1], ...pool.slice(0, pool.length - 1)]
  }

  return rounds
}

/**
 * Generate pairings with home/away optimization.
 * Returns RoundPairing[] with optimized side assignments.
 */
export function generateRRPairings(
  teamIds: string[],
  cycles: 1 | 2 = 1
): { rounds: RoundPairing[]; report: PenaltyReport; warnings: PairingWarning[] } {
  const rawRounds = generateCirclePairings(teamIds)
  const allWarnings: PairingWarning[] = []

  // Build optimized rounds for cycle 1
  const histories = buildSideHistories(teamIds, [])
  const optimizedRounds: RoundPairing[] = []

  for (let i = 0; i < rawRounds.length; i++) {
    const raw = rawRounds[i]
    const { optimized, report } = optimizeRoundSides(raw.pairings, histories, raw.byeTeamId)
    allWarnings.push(...report.warnings)

    optimizedRounds.push({
      roundNumber: i + 1,
      pairings: optimized,
    })

    // Update histories for next round
    for (const p of optimized) {
      if (p.awayTeamId === null) {
        histories.get(p.homeTeamId)?.push('B')
      } else {
        histories.get(p.homeTeamId)?.push('H')
        histories.get(p.awayTeamId)?.push('A')
      }
    }
  }

  // Cycle 2 (double RR): swap home/away from cycle 1
  if (cycles === 2) {
    const cycle1Length = optimizedRounds.length
    for (let i = 0; i < cycle1Length; i++) {
      const original = optimizedRounds[i]
      const swappedPairings: TeamPairing[] = original.pairings.map(p => {
        if (p.awayTeamId === null) {
          // BYE stays the same
          return { homeTeamId: p.homeTeamId, awayTeamId: null }
        }
        // Swap home/away
        return { homeTeamId: p.awayTeamId, awayTeamId: p.homeTeamId }
      })

      optimizedRounds.push({
        roundNumber: cycle1Length + i + 1,
        pairings: swappedPairings,
      })

      // Update histories
      for (const p of swappedPairings) {
        if (p.awayTeamId === null) {
          histories.get(p.homeTeamId)?.push('B')
        } else {
          histories.get(p.homeTeamId)?.push('H')
          histories.get(p.awayTeamId)?.push('A')
        }
      }
    }
  }

  // Final validation report
  const roundPairingsForReport = optimizedRounds.map(r => r.pairings)
  const finalReport = generateValidationReport(teamIds, roundPairingsForReport)
  allWarnings.push(...finalReport.warnings)

  return { rounds: optimizedRounds, report: finalReport, warnings: allWarnings }
}

// ============================================================================
// COLOR ASSIGNMENT
// ============================================================================

export function getPlayerColor(
  deskNumber: number,
  isHomeTeam: boolean,
  colorMode: 'alternating' | 'fixed' = 'alternating'
): PlayerColor {
  if (colorMode === 'fixed') {
    // Fixed mode: all home players play white, all away players play black
    return isHomeTeam ? 'white' : 'black'
  }

  // Alternating mode: odd desks white for home, even desks black for home
  if (isHomeTeam) {
    return deskNumber % 2 === 1 ? 'white' : 'black'
  } else {
    return deskNumber % 2 === 1 ? 'black' : 'white'
  }
}

// ============================================================================
// ROUND GENERATION — Full Round/Match/Game objects
// ============================================================================

export function generateRounds(
  teams: Team[],
  players: Player[],
  colorMode: 'alternating' | 'fixed' = 'alternating',
  cycles: 1 | 2 = 1
): Round[] {
  if (teams.length < 2) return []

  const teamIds = teams.map(t => t.id)
  const { rounds: pairings } = generateRRPairings(teamIds, cycles)

  const rounds: Round[] = pairings.map((roundPairing) => {
    const roundId = uuidv4()

    const matches: Match[] = roundPairing.pairings.map((pairing) => {
      const matchId = uuidv4()

      // BYE match
      if (!pairing.awayTeamId) {
        return {
          id: matchId,
          roundId,
          homeTeamId: pairing.homeTeamId,
          awayTeamId: null,
          games: []
        }
      }

      // Regular match - create games
      const homeTeam = teams.find(t => t.id === pairing.homeTeamId)
      const awayTeam = teams.find(t => t.id === pairing.awayTeamId)

      if (!homeTeam || !awayTeam) {
        return {
          id: matchId,
          roundId,
          homeTeamId: pairing.homeTeamId,
          awayTeamId: pairing.awayTeamId,
          games: []
        }
      }

      const homePlayers = players.filter(p => p.teamId === homeTeam.id)
      const awayPlayers = players.filter(p => p.teamId === awayTeam.id)

      // Find all unique desk numbers involved in this match
      const allDeskNumbers = [...new Set([
        ...homePlayers.map(p => p.deskNumber),
        ...awayPlayers.map(p => p.deskNumber)
      ])].sort((a, b) => a - b)

      const games: Game[] = []
      for (const desk of allDeskNumbers) {
        const homePlayer = homePlayers.find(p => p.deskNumber === desk)
        const awayPlayer = awayPlayers.find(p => p.deskNumber === desk)

        if (homePlayer && awayPlayer) {
          const homeColor = getPlayerColor(desk, true, colorMode)
          games.push({
            id: uuidv4(),
            matchId,
            deskNumber: desk,
            whitePlayerId: homeColor === 'white' ? homePlayer.id : awayPlayer.id,
            blackPlayerId: homeColor === 'white' ? awayPlayer.id : homePlayer.id,
            result: null
          })
        }
      }

      return {
        id: matchId,
        roundId,
        homeTeamId: pairing.homeTeamId,
        awayTeamId: pairing.awayTeamId,
        games
      }
    })

    return {
      id: roundId,
      roundNumber: roundPairing.roundNumber,
      startTime: null,
      isLocked: false,
      matches
    }
  })

  return rounds
}

// ============================================================================
// VALIDATION
// ============================================================================

/**
 * Validate Round Robin invariants:
 * - Each pair meets exactly `cycles` times
 * - No team plays twice in any round
 * - Correct round count
 * - Correct bye handling for odd team count
 */
export function validateRRInvariants(
  rounds: Round[],
  teamIds: string[],
  cycles: 1 | 2 = 1
): { valid: boolean; errors: string[] } {
  const errors: string[] = []
  const n = teamIds.length
  const isOdd = n % 2 !== 0
  const expectedRounds = isOdd ? n * cycles : (n - 1) * cycles

  // Check round count
  if (rounds.length !== expectedRounds) {
    errors.push(`Expected ${expectedRounds} rounds, got ${rounds.length}`)
  }

  // Track pairings
  const pairingCount = new Map<string, number>()


  for (const round of rounds) {
    const teamsThisRound = new Set<string>()

    for (const match of round.matches) {
      // Check team plays at most once per round
      if (teamsThisRound.has(match.homeTeamId)) {
        errors.push(`Team ${match.homeTeamId} plays twice in round ${round.roundNumber}`)
      }
      teamsThisRound.add(match.homeTeamId)

      if (match.awayTeamId) {
        if (teamsThisRound.has(match.awayTeamId)) {
          errors.push(`Team ${match.awayTeamId} plays twice in round ${round.roundNumber}`)
        }
        teamsThisRound.add(match.awayTeamId)

        // Track pairing
        const key = [match.homeTeamId, match.awayTeamId].sort().join(':')
        pairingCount.set(key, (pairingCount.get(key) || 0) + 1)
      }
    }
  }

  // Check each pair meets exactly `cycles` times
  for (let i = 0; i < teamIds.length; i++) {
    for (let j = i + 1; j < teamIds.length; j++) {
      const key = [teamIds[i], teamIds[j]].sort().join(':')
      const count = pairingCount.get(key) || 0
      if (count !== cycles) {
        errors.push(`Teams ${teamIds[i]} vs ${teamIds[j]}: expected ${cycles} meetings, got ${count}`)
      }
    }
  }

  // Check BYEs for odd team count
  if (isOdd) {
    const byeCounts = new Map<string, number>()
    for (const round of rounds) {
      for (const match of round.matches) {
        if (match.awayTeamId === null) {
          byeCounts.set(match.homeTeamId, (byeCounts.get(match.homeTeamId) || 0) + 1)
        }
      }
    }
    for (const id of teamIds) {
      const count = byeCounts.get(id) || 0
      if (count !== cycles) {
        errors.push(`Team ${id}: expected ${cycles} bye(s), got ${count}`)
      }
    }
  }

  return { valid: errors.length === 0, errors }
}

export function validateRoundColors(round: Round, players: Player[]): boolean {
  for (const match of round.matches) {
    if (!match.awayTeamId) continue

    for (const game of match.games) {
      const expectedHomeColor = getPlayerColor(game.deskNumber, true)
      const homePlayer = players.find(p => p.teamId === match.homeTeamId && p.deskNumber === game.deskNumber)

      if (homePlayer) {
        if (expectedHomeColor === 'white' && game.whitePlayerId !== homePlayer.id) {
          return false
        }
        if (expectedHomeColor === 'black' && game.blackPlayerId !== homePlayer.id) {
          return false
        }
      }
    }
  }
  return true
}

export function validateHomeAwayAlternation(
  rounds: Round[],
  teams: Team[]
): { valid: boolean; errors: string[]; streakInfo: Map<string, { maxStreak: number; twoStreaks: number }> } {
  const errors: string[] = []
  const streakInfo = new Map<string, { maxStreak: number; twoStreaks: number }>()

  for (const team of teams) {
    const statuses: ('home' | 'away' | 'bye')[] = []

    for (const round of rounds) {
      for (const match of round.matches) {
        if (match.homeTeamId === team.id) {
          statuses.push(match.awayTeamId ? 'home' : 'bye')
        } else if (match.awayTeamId === team.id) {
          statuses.push('away')
        }
      }
    }

    const realStatuses = statuses.filter(s => s !== 'bye')
    let maxStreak = 1
    let currentStreak = 1
    let twoStreaks = 0

    for (let i = 1; i < realStatuses.length; i++) {
      if (realStatuses[i] === realStatuses[i - 1]) {
        currentStreak++
        if (currentStreak === 2) twoStreaks++
        if (currentStreak >= 3) {
          errors.push(`Team ${team.name}: ${currentStreak}-streak of ${realStatuses[i]}`)
        }
      } else {
        currentStreak = 1
      }
      maxStreak = Math.max(maxStreak, currentStreak)
    }

    streakInfo.set(team.id, { maxStreak, twoStreaks })
  }

  return { valid: errors.length === 0, errors, streakInfo }
}

export function getPlayerColorStats(
  playerId: string,
  rounds: Round[]
): { asWhite: number; asBlack: number; pattern: string[]; isAlternating: boolean } {
  let asWhite = 0
  let asBlack = 0
  const pattern: string[] = []

  for (const round of rounds) {
    for (const match of round.matches) {
      for (const game of match.games) {
        if (game.whitePlayerId === playerId) {
          asWhite++
          pattern.push('W')
        } else if (game.blackPlayerId === playerId) {
          asBlack++
          pattern.push('B')
        }
      }
    }
  }

  let isAlternating = true
  for (let i = 1; i < pattern.length; i++) {
    if (pattern[i] === pattern[i - 1]) {
      isAlternating = false
      break
    }
  }

  return { asWhite, asBlack, pattern, isAlternating }
}

export function validateAllRoundsColors(
  rounds: Round[],
  players: Player[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = []

  for (const player of players) {
    const stats = getPlayerColorStats(player.id, rounds)
    if (!stats.isAlternating && stats.pattern.length > 1) {
      errors.push(`Player ${player.name}: Non-alternating colors (${stats.pattern.join('-')})`)
    }
  }

  return { valid: errors.length === 0, errors }
}

// ============================================================================
// EXPORTS
// ============================================================================

export const BergerTables = {
  generateCirclePairings,
  generateRRPairings,
  generateRounds,
  getPlayerColor,
  validateRoundColors,
  validateHomeAwayAlternation,
  validateAllRoundsColors,
  getPlayerColorStats,
  validateRRInvariants,
}