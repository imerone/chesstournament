// ============================================================================
// STRICTLY ALTERNATING ROUND-ROBIN SCHEDULER
// ============================================================================
// Every team must alternate H-A-H-A or A-H-A-H with NO exceptions
// Uses constraint satisfaction - not rotation

import { v4 as uuidv4 } from 'uuid'
import type {
  Team,
  Player,
  Round,
  Match,
  Game,
} from './src/types'

// ============================================================================
// TYPES
// ============================================================================

interface TeamPairing {
  homeTeamId: string
  awayTeamId: string | null
}

interface RoundPairing {
  roundNumber: number
  pairings: TeamPairing[]
}

// ============================================================================
// CORE ALGORITHM - CONSTRAINT SATISFACTION
// ============================================================================

/**
 * Generate round-robin with STRICT alternation: H-A-H-A or A-H-A-H
 * 
 * For odd teams:
 * - Add BYE to make even
 * - BYE participates in alternation
 * 
 * Algorithm:
 * 1. Assign starting position (H or A) to minimize conflicts
 * 2. For each round, determine which teams need H and which need A
 * 3. Greedily match teams ensuring no team plays twice
 * 4. If matching fails, backtrack and try different starting position
 */
export function generateStrictlyAlternatingPairings(teamIds: string[]): RoundPairing[] {
  const n = teamIds.length
  const isOdd = n % 2 !== 0

  // Add BYE if odd
  const allTeams = isOdd ? [...teamIds, 'BYE'] : [...teamIds]
  const totalTeams = allTeams.length
  const numRounds = totalTeams - 1

  // Try different starting positions until one works
  for (let startPattern = 0; startPattern < 2; startPattern++) {
    const result = tryGenerateSchedule(allTeams, numRounds, startPattern)
    if (result) {
      return result
    }
  }

  // Fallback - shouldn't happen
  throw new Error('Could not generate valid schedule')
}

/**
 * Try to generate schedule with a specific starting pattern
 * Returns null if pattern doesn't work, array of rounds if it does
 */
function tryGenerateSchedule(
  teams: string[],
  numRounds: number,
  startPattern: number
): RoundPairing[] | null {
  const totalTeams = teams.length
  const rounds: RoundPairing[] = []

  // Assign starting position based on pattern
  const startPosition = new Map<string, 'H' | 'A'>()
  teams.forEach((id, idx) => {
    if (startPattern === 0) {
      startPosition.set(id, idx % 2 === 0 ? 'H' : 'A')
    } else {
      startPosition.set(id, idx % 2 === 0 ? 'A' : 'H')
    }
  })

  // Track what each team has played
  const played = new Map<string, ('H' | 'A')[]>()
  teams.forEach((id) => played.set(id, []))

  // Generate each round
  for (let roundIdx = 0; roundIdx < numRounds; roundIdx++) {
    const pairings: TeamPairing[] = []
    const usedTeams = new Set<string>()

    // Determine what each team needs in this round
    const needsHome: string[] = []
    const needsAway: string[] = []

    for (const teamId of teams) {
      if (usedTeams.has(teamId)) continue

      const startPos = startPosition.get(teamId) === 'H' ? 0 : 1
      const expectedIsHome = (startPos + roundIdx) % 2 === 0

      if (expectedIsHome) {
        needsHome.push(teamId)
      } else {
        needsAway.push(teamId)
      }
    }

    // Greedy matching: pair each home with an away team
    // Prefer teams that haven't played each other yet
    const matched = new Set<string>()

    for (const homeTeam of needsHome) {
      // Find an unmatched away team
      let awayTeam: string | null = null

      // First try: teams that haven't played each other yet
      for (const candidate of needsAway) {
        if (!matched.has(candidate) && !hasPlayedEachOther(homeTeam, candidate, rounds)) {
          awayTeam = candidate
          break
        }
      }

      // Fallback: just find any unmatched away team
      if (!awayTeam) {
        for (const candidate of needsAway) {
          if (!matched.has(candidate)) {
            awayTeam = candidate
            break
          }
        }
      }

      if (!awayTeam) {
        // Matching failed - this starting position doesn't work
        return null
      }

      matched.add(homeTeam)
      matched.add(awayTeam)
      usedTeams.add(homeTeam)
      usedTeams.add(awayTeam)

      // If away is BYE, set to null
      const awayTeamId = awayTeam === 'BYE' ? null : awayTeam

      pairings.push({
        homeTeamId: homeTeam,
        awayTeamId,
      })

      played.get(homeTeam)!.push('H')
      if (awayTeam !== 'BYE') {
        played.get(awayTeam)!.push('A')
      }
    }

    rounds.push({
      roundNumber: roundIdx + 1,
      pairings,
    })
  }

  return rounds
}

/**
 * Check if two teams have already played each other
 */
function hasPlayedEachOther(team1: string, team2: string, rounds: RoundPairing[]): boolean {
  for (const round of rounds) {
    for (const pairing of round.pairings) {
      if (pairing.homeTeamId === team1 && pairing.awayTeamId === team2) return true
      if (pairing.homeTeamId === team2 && pairing.awayTeamId === team1) return true
    }
  }
  return false
}

// ============================================================================
// COLOR ASSIGNMENT
// ============================================================================

export function getPlayerColorForDesk(
  deskNumber: number,
  isHomeTeam: boolean
): 'white' | 'black' {
  if (isHomeTeam) {
    return deskNumber % 2 === 1 ? 'white' : 'black'
  } else {
    return deskNumber % 2 === 1 ? 'black' : 'white'
  }
}

// ============================================================================
// ROUND GENERATION
// ============================================================================

export function generateRounds(
  teams: Team[],
  players: Player[]
): Round[] {
  if (teams.length < 2) {
    console.warn('⚠️ Less than 2 teams, returning empty rounds')
    return []
  }

  const teamIds = teams.map((t) => t.id)
  const roundPairings = generateStrictlyAlternatingPairings(teamIds)

  const playersByTeam = new Map<string, Player[]>()
  teams.forEach((team) => {
    const teamPlayers = players
      .filter((p) => p.teamId === team.id)
      .sort((a, b) => a.deskNumber - b.deskNumber)
    playersByTeam.set(team.id, teamPlayers)
  })

  const rounds: Round[] = []

  for (const roundPairing of roundPairings) {
    const roundId = uuidv4()
    const matches: Match[] = []

    for (const pairing of roundPairing.pairings) {
      const matchId = uuidv4()

      if (pairing.awayTeamId === null) {
        matches.push({
          id: matchId,
          roundId,
          homeTeamId: pairing.homeTeamId,
          awayTeamId: null,
          games: [],
        })
        continue
      }

      const homeTeamPlayers = playersByTeam.get(pairing.homeTeamId) || []
      const awayTeamPlayers = playersByTeam.get(pairing.awayTeamId) || []
      const minPlayers = Math.min(homeTeamPlayers.length, awayTeamPlayers.length)

      const games: Game[] = []
      for (let i = 0; i < minPlayers; i++) {
        const homePlayer = homeTeamPlayers[i]
        const awayPlayer = awayTeamPlayers[i]
        const deskNumber = homePlayer.deskNumber

        const homeColor = getPlayerColorForDesk(deskNumber, true)
        const whitePlayerId =
          homeColor === 'white' ? homePlayer.id : awayPlayer.id
        const blackPlayerId =
          homeColor === 'white' ? awayPlayer.id : homePlayer.id

        games.push({
          id: uuidv4(),
          matchId,
          deskNumber,
          whitePlayerId,
          blackPlayerId,
          result: null,
        })
      }

      matches.push({
        id: matchId,
        roundId,
        homeTeamId: pairing.homeTeamId,
        awayTeamId: pairing.awayTeamId,
        games,
      })
    }

    rounds.push({
      id: roundId,
      roundNumber: roundPairing.roundNumber,
      startTime: null,
      isLocked: false,
      matches,
    })
  }

  const validation = validateSchedule(rounds, teams)
  if (!validation.valid) {
    console.error('❌ VALIDATION FAILED:')
    validation.errors.forEach((e) => console.error(e))
  } else {
    console.log('✅ STRICT ALTERNATION VALIDATED')
  }

  console.log('\n📊 Schedule:')
  console.log(validation.report)

  return rounds
}

// ============================================================================
// VALIDATION
// ============================================================================

interface ValidationResult {
  valid: boolean
  errors: string[]
  report: string
}

export function validateSchedule(
  rounds: Round[],
  teams: Team[]
): ValidationResult {
  const errors: string[] = []
  const sequences = new Map<string, string>()

  for (const team of teams) {
    const sequence: ('H' | 'A' | 'B')[] = []

    for (const round of rounds) {
      for (const match of round.matches) {
        if (match.homeTeamId === team.id) {
          sequence.push(match.awayTeamId === null ? 'B' : 'H')
        } else if (match.awayTeamId === team.id) {
          sequence.push('A')
        }
      }
    }

    const seq = sequence.join('')
    sequences.set(team.name, seq)

    const noByeSeq = sequence.filter((s) => s !== 'B')
    for (let i = 1; i < noByeSeq.length; i++) {
      if (noByeSeq[i] === noByeSeq[i - 1]) {
        errors.push(
          `❌ ${team.name}: CONSECUTIVE ${noByeSeq[i]} at match ${i}-${i + 1}`
        )
      }
    }
  }

  const report = Array.from(sequences.entries())
    .map(([name, seq]) => `${name.padEnd(15)} ${seq}`)
    .join('\n')

  return {
    valid: errors.length === 0,
    errors,
    report,
  }
}

export function getScheduleStats(rounds: Round[], teams: Team[]) {
  return {
    totalRounds: rounds.length,
    totalTeams: teams.length,
    totalMatches: rounds.reduce((sum, r) => sum + r.matches.length, 0),
  }
}

export const RoundRobinScheduler = {
  generateStrictlyAlternatingPairings,
  generateRounds,
  getPlayerColorForDesk,
  validateSchedule,
  getScheduleStats,
}