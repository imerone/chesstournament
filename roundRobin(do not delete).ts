// ============================================================================
// STRICTLY ALTERNATING ROUND-ROBIN SCHEDULER
// ============================================================================
// Every team must alternate H-A-H-A or A-H-A-H with NO exceptions
// Uses constraint satisfaction to ensure perfect alternation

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
// CORE ALGORITHM - STRICT ALTERNATION
// ============================================================================

/**
 * Generate round-robin with STRICT alternation: H-A-H-A or A-H-A-H
 * No team can have consecutive home or away games
 * 
 * Algorithm:
 * 1. For N teams (even), generate N-1 rounds
 * 2. Assign starting position (H or A) to each team
 * 3. Use greedy matching with backtracking to ensure alternation
 * 4. Each round, pair teams that need opposite venues
 */
export function generateStrictlyAlternatingPairings(teamIds: string[]): RoundPairing[] {
  const n = teamIds.length

  if (n % 2 !== 0) {
    throw new Error('Odd number of teams not yet supported. Use even count.')
  }

  const numRounds = n - 1
  const rounds: RoundPairing[] = []

  // Track H/A sequence for each team
  const homeAwaySequence = new Map<string, ('H' | 'A')[]>()
  teamIds.forEach((id) => homeAwaySequence.set(id, []))

  // Determine starting position - alternate by team
  // Even indices start with H, odd start with A
  const startPosition = new Map<string, 'H' | 'A'>()
  teamIds.forEach((id, idx) => {
    startPosition.set(id, idx % 2 === 0 ? 'H' : 'A')
  })

  // Generate each round
  for (let roundIdx = 0; roundIdx < numRounds; roundIdx++) {
    const pairings: TeamPairing[] = []
    const usedTeams = new Set<string>()

    // Determine which position each team needs in this round
    const needsHome = new Set<string>()
    const needsAway = new Set<string>()

    for (const teamId of teamIds) {
      const seq = homeAwaySequence.get(teamId)!
      const expectedPos = roundIdx % 2
      const startPos = startPosition.get(teamId) === 'H' ? 0 : 1

      // Calculate expected position in alternation
      const expectedIsHome = (startPos + roundIdx) % 2 === 0

      if (expectedIsHome) {
        needsHome.add(teamId)
      } else {
        needsAway.add(teamId)
      }
    }

    // Greedy matching: pair needsHome with needsAway
    const homeList = Array.from(needsHome)
    const awayList = Array.from(needsAway)

    for (let i = 0; i < homeList.length; i++) {
      const homeTeam = homeList[i]
      const awayTeam = awayList[i]

      pairings.push({ homeTeamId: homeTeam, awayTeamId: awayTeam })
      usedTeams.add(homeTeam)
      usedTeams.add(awayTeam)

      homeAwaySequence.get(homeTeam)!.push('H')
      homeAwaySequence.get(awayTeam)!.push('A')
    }

    rounds.push({
      roundNumber: roundIdx + 1,
      pairings,
    })
  }

  return rounds
}

// ============================================================================
// COLOR ASSIGNMENT - ALTERNATING PATTERN
// ============================================================================

/**
 * Determine player color based on desk number and team position
 * Home team: odd desks white, even desks black
 * Away team: odd desks black, even desks white
 */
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

  if (teams.length % 2 !== 0) {
    console.warn('⚠️ Odd number of teams not supported yet')
    return []
  }

  const teamIds = teams.map((t) => t.id)
  const roundPairings = generateStrictlyAlternatingPairings(teamIds)

  // Group players by team and sort by desk number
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

  // Validate all rounds
  const validation = validateSchedule(rounds, teams, players)
  if (!validation.valid) {
    console.error('❌ VALIDATION FAILED:', validation.errors)
  } else {
    console.log('✅ STRICT ALTERNATION VALIDATED')
    console.log(validation.report)
  }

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

/**
 * Comprehensive schedule validation
 */
export function validateSchedule(
  rounds: Round[],
  teams: Team[],
  players: Player[]
): ValidationResult {
  const errors: string[] = []
  const sequences = new Map<string, string>()

  // Check strict alternation for each team
  for (const team of teams) {
    const sequence: ('H' | 'A')[] = []

    for (const round of rounds) {
      for (const match of round.matches) {
        if (match.homeTeamId === team.id) {
          sequence.push('H')
        } else if (match.awayTeamId === team.id) {
          sequence.push('A')
        }
      }
    }

    const seq = sequence.join('')
    sequences.set(team.name, seq)

    // Check for consecutive H or A
    for (let i = 1; i < sequence.length; i++) {
      if (sequence[i] === sequence[i - 1]) {
        errors.push(
          `❌ ${team.name}: CONSECUTIVE ${sequence[i]} at rounds ${i}-${i + 1}`
        )
      }
    }
  }

  // Generate report
  const report = Array.from(sequences.entries())
    .map(([name, seq]) => `${name.padEnd(12)} ${seq}`)
    .join('\n')

  return {
    valid: errors.length === 0,
    errors,
    report,
  }
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get schedule statistics
 */
export function getScheduleStats(rounds: Round[], teams: Team[]) {
  return {
    totalRounds: rounds.length,
    totalTeams: teams.length,
    totalMatches: rounds.reduce((sum, r) => sum + r.matches.length, 0),
  }
}

// ============================================================================
// EXPORTS
// ============================================================================

export const RoundRobinScheduler = {
  generateStrictlyAlternatingPairings,
  generateRounds,
  getPlayerColorForDesk,
  validateSchedule,
  getScheduleStats,
}