
// ============================================================================
// BERGER TABLES - ROUND ROBIN ALGORITHM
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
  PlayerColor
} from '../types'

// ============================================================================
// CONFIGURATION
// ============================================================================



// ============================================================================
// PAIRING ALGORITHM - TODO: IMPLEMENT
// ============================================================================

export function generateBergerPairings(teamIds: string[]): RoundPairing[] {
  console.log('🔵 generateBergerPairings called with teams:', teamIds)

  // Step 1: Handle odd teams by adding BYE
  const hasOddTeams = teamIds.length % 2 !== 0
  const teams = hasOddTeams ? [...teamIds, 'BYE'] : [...teamIds]
  const n = teams.length
  const numRounds = n - 1

  // Step 2: Generate pairings using Berger table (circle method)
  const allPairings: Array<{ round: number; teamA: string; teamB: string }> = []
  let rotation = [...teams]

  for (let round = 0; round < numRounds; round++) {
    for (let i = 0; i < n / 2; i++) {
      allPairings.push({
        round,
        teamA: rotation[i],
        teamB: rotation[n - 1 - i]
      })
    }
    rotation = [rotation[0], rotation[n - 1], ...rotation.slice(1, n - 1)]
  }

  console.log('🔵 Generated', allPairings.length, 'pairings across', numRounds, 'rounds')

  // Step 3: Create optimal H/A assignment using global optimization
  // Key insight: assign H/A to maximize alternation while ensuring balance

  // For each pairing, we have 2 choices: (teamA=H, teamB=A) or (teamA=A, teamB=H)
  // We want to find an assignment that minimizes consecutive H/A and maximizes balance

  // Initialize tracking
  const teamSchedule = new Map<string, ('H' | 'A' | 'B')[]>()
  teamIds.forEach(id => teamSchedule.set(id, []))

  // Separate BYE pairings and real pairings
  interface Pairing {
    round: number
    teamA: string
    teamB: string
    isBye: boolean
    realTeam?: string  // For BYE pairings
  }

  const pairingsByRound: Pairing[][] = []
  for (let r = 0; r < numRounds; r++) {
    pairingsByRound[r] = []
  }

  for (const p of allPairings) {
    const isBye = p.teamA === 'BYE' || p.teamB === 'BYE'
    const realTeam = p.teamA === 'BYE' ? p.teamB : (p.teamB === 'BYE' ? p.teamA : undefined)
    pairingsByRound[p.round].push({
      round: p.round,
      teamA: p.teamA,
      teamB: p.teamB,
      isBye,
      realTeam
    })
  }

  // Process round by round with smart H/A assignment
  const rounds: RoundPairing[] = []

  for (let round = 0; round < numRounds; round++) {
    const roundPairings = pairingsByRound[round]
    const pairings: TeamPairing[] = []

    // First, handle BYE matches - assign based on what's needed for balance
    for (const p of roundPairings) {
      if (p.isBye && p.realTeam) {
        const schedule = teamSchedule.get(p.realTeam) || []

        // BYE doesn't affect consecutive, but helps balance
        schedule.push('B')
        teamSchedule.set(p.realTeam, schedule)

        pairings.push({ homeTeamId: p.realTeam, awayTeamId: null })
      }
    }

    // Now handle real matches
    const realPairings = roundPairings.filter(p => !p.isBye)

    // Sort pairings by urgency: teams with HH or AA pattern go first (most constrained)
    const getUrgency = (teamId: string): number => {
      const schedule = teamSchedule.get(teamId) || []
      const realGames = schedule.filter(s => s !== 'B')
      if (realGames.length < 2) return 0
      const last2 = realGames.slice(-2)
      if (last2[0] === last2[1]) return 2  // Has HH or AA - very urgent
      return 0
    }

    // Sort by total urgency of both teams
    realPairings.sort((a, b) => {
      const urgA = getUrgency(a.teamA) + getUrgency(a.teamB)
      const urgB = getUrgency(b.teamA) + getUrgency(b.teamB)
      return urgB - urgA  // Most urgent first
    })

    // Calculate balance limits - each team should have targetH = targetA = totalGames/2
    const totalGames = hasOddTeams ? numRounds - 1 : numRounds  // 8 games for 9 teams
    const targetH = Math.ceil(totalGames / 2)  // 4 for 8 games
    const targetA = Math.floor(totalGames / 2)  // 4 for 8 games

    for (const p of realPairings) {
      const scheduleA = teamSchedule.get(p.teamA) || []
      const scheduleB = teamSchedule.get(p.teamB) || []
      const realA = scheduleA.filter(s => s !== 'B')
      const realB = scheduleB.filter(s => s !== 'B')

      // Count current H/A
      const hCountA = realA.filter(s => s === 'H').length
      const aCountA = realA.filter(s => s === 'A').length
      const hCountB = realB.filter(s => s === 'H').length
      const aCountB = realB.filter(s => s === 'A').length

      // Calculate remaining games for each team
      const gamesPlayedA = hCountA + aCountA
      const gamesPlayedB = hCountB + aCountB
      const remainingA = totalGames - gamesPlayedA
      const remainingB = totalGames - gamesPlayedB

      // Dynamic max limits based on remaining games
      // If a team needs X more H to reach target, they can have at most (current + remaining) H
      // But also, if they have too many H, they MUST take A for remaining games
      const hNeededA = targetH - hCountA  // How many more H does A need?
      const aNeededA = targetA - aCountA  // How many more A does A need?
      const hNeededB = targetH - hCountB
      const aNeededB = targetA - aCountB

      // A team MUST be home if: they need more H than remaining games allow (i.e., all remaining must be H)
      const aMustBeHome = hNeededA > 0 && hNeededA >= remainingA
      const bMustBeHome = hNeededB > 0 && hNeededB >= remainingB
      // A team MUST be away if: they need more A than remaining games allow
      const aMustBeAway = aNeededA > 0 && aNeededA >= remainingA
      const bMustBeAway = aNeededB > 0 && aNeededB >= remainingB

      // Check for consecutive patterns (to prevent 3+ in a row)
      const last2A = realA.slice(-2)
      const last2B = realB.slice(-2)
      const aHasHH = last2A.length >= 2 && last2A[0] === 'H' && last2A[1] === 'H'
      const aHasAA = last2A.length >= 2 && last2A[0] === 'A' && last2A[1] === 'A'
      const bHasHH = last2B.length >= 2 && last2B[0] === 'H' && last2B[1] === 'H'
      const bHasAA = last2B.length >= 2 && last2B[0] === 'A' && last2B[1] === 'A'

      // Get last game for alternation preference
      const lastA = realA.length > 0 ? realA[realA.length - 1] : null
      const lastB = realB.length > 0 ? realB[realB.length - 1] : null

      let homeTeam: string
      let awayTeam: string

      // PRIORITY 0: Hard balance constraints (MUST rules)
      if (aMustBeHome && !bMustBeHome) {
        homeTeam = p.teamA
        awayTeam = p.teamB
      } else if (bMustBeHome && !aMustBeHome) {
        homeTeam = p.teamB
        awayTeam = p.teamA
      } else if (aMustBeAway && !bMustBeAway) {
        homeTeam = p.teamB
        awayTeam = p.teamA
      } else if (bMustBeAway && !aMustBeAway) {
        homeTeam = p.teamA
        awayTeam = p.teamB
      }
      // PRIORITY 0.5: Already at max H or A (cannot exceed targetH or targetA)
      else if (hCountA >= targetH && hCountB < targetH) {
        // A has enough H, must be away
        homeTeam = p.teamB
        awayTeam = p.teamA
      } else if (hCountB >= targetH && hCountA < targetH) {
        // B has enough H, must be away
        homeTeam = p.teamA
        awayTeam = p.teamB
      } else if (aCountA >= targetA && aCountB < targetA) {
        // A has enough A, must be home
        homeTeam = p.teamA
        awayTeam = p.teamB
      } else if (aCountB >= targetA && aCountA < targetA) {
        // B has enough A, must be home
        homeTeam = p.teamB
        awayTeam = p.teamA
      }
      // PRIORITY 1: Avoid 3+ consecutive (MUST rules)
      else if (aHasHH && !bHasHH) {
        homeTeam = p.teamB
        awayTeam = p.teamA
      } else if (bHasHH && !aHasHH) {
        homeTeam = p.teamA
        awayTeam = p.teamB
      } else if (aHasAA && !bHasAA) {
        homeTeam = p.teamA
        awayTeam = p.teamB
      } else if (bHasAA && !aHasAA) {
        homeTeam = p.teamB
        awayTeam = p.teamA
      }
      // Conflict: both have HH or both have AA
      else if (aHasHH && bHasHH) {
        // Both need A - pick based on who needs more A
        if (aNeededA >= aNeededB) {
          homeTeam = p.teamB
          awayTeam = p.teamA
        } else {
          homeTeam = p.teamA
          awayTeam = p.teamB
        }
      } else if (aHasAA && bHasAA) {
        // Both need H - pick based on who needs more H
        if (hNeededA >= hNeededB) {
          homeTeam = p.teamA
          awayTeam = p.teamB
        } else {
          homeTeam = p.teamB
          awayTeam = p.teamA
        }
      }
      // PRIORITY 2: Strict alternation (H-A-H-A pattern)
      else if (lastA === 'H' && lastB === 'A') {
        // A wants A, B wants H - perfect match
        homeTeam = p.teamB
        awayTeam = p.teamA
      } else if (lastA === 'A' && lastB === 'H') {
        // A wants H, B wants A - perfect match
        homeTeam = p.teamA
        awayTeam = p.teamB
      }
      // PRIORITY 3: Both want same status - use balance as tiebreaker
      else {
        // Calculate who is further from balance
        const balanceA = hCountA - aCountA  // positive = too many H
        const balanceB = hCountB - aCountB

        if (lastA === 'H' && lastB === 'H') {
          // Both want A - give A to whoever has more H (more unbalanced toward H)
          if (balanceA >= balanceB) {
            homeTeam = p.teamB
            awayTeam = p.teamA
          } else {
            homeTeam = p.teamA
            awayTeam = p.teamB
          }
        } else if (lastA === 'A' && lastB === 'A') {
          // Both want H - give H to whoever has more A (more unbalanced toward A)
          if (balanceA <= balanceB) {
            homeTeam = p.teamA
            awayTeam = p.teamB
          } else {
            homeTeam = p.teamB
            awayTeam = p.teamA
          }
        } else {
          // No last game (first round) - use balance
          if (balanceA < balanceB) {
            homeTeam = p.teamA
            awayTeam = p.teamB
          } else if (balanceB < balanceA) {
            homeTeam = p.teamB
            awayTeam = p.teamA
          } else {
            // Perfect tie - use team index for determinism
            homeTeam = p.teamA
            awayTeam = p.teamB
          }
        }
      }

      // Record assignment
      pairings.push({ homeTeamId: homeTeam, awayTeamId: awayTeam })
      teamSchedule.get(homeTeam)?.push('H')
      teamSchedule.get(awayTeam)?.push('A')
    }

    rounds.push({ roundNumber: round + 1, pairings })

    console.log(`🔵 Round ${round + 1}:`, pairings.map(p =>
      p.awayTeamId ? `${p.homeTeamId}(H) vs ${p.awayTeamId}(A)` : `${p.homeTeamId}(BYE)`
    ).join(' | '))
  }

  // =========================================================================
  // POST-PROCESSING REPAIR PHASE
  // Aggressive repair that FORCES fixes for consecutive violations
  // =========================================================================

  // Rebuild schedule from rounds for repair
  const rebuildSchedule = () => {
    const schedule = new Map<string, ('H' | 'A' | 'B')[]>()
    teamIds.forEach(id => schedule.set(id, []))

    for (const round of rounds) {
      for (const match of round.pairings) {
        if (match.awayTeamId === null) {
          schedule.get(match.homeTeamId)?.push('B')
        } else {
          schedule.get(match.homeTeamId)?.push('H')
          schedule.get(match.awayTeamId)?.push('A')
        }
      }
    }
    return schedule
  }

  // Find teams with 3+ consecutive violations
  const getConsecutiveViolations = (schedule: Map<string, ('H' | 'A' | 'B')[]>) => {
    const violations: { teamId: string; type: 'H' | 'A'; startRealIdx: number; endRealIdx: number }[] = []

    for (const teamId of teamIds) {
      const seq = schedule.get(teamId) || []
      const real = seq.filter(s => s !== 'B')

      for (let i = 0; i < real.length - 2; i++) {
        if (real[i] === real[i + 1] && real[i + 1] === real[i + 2]) {
          violations.push({ teamId, type: real[i] as 'H' | 'A', startRealIdx: i, endRealIdx: i + 2 })
        }
      }
    }
    return violations
  }

  // Get balance violations
  const getBalanceViolations = (schedule: Map<string, ('H' | 'A' | 'B')[]>) => {
    const violations: { teamId: string; hCount: number; aCount: number; diff: number }[] = []

    for (const teamId of teamIds) {
      const seq = schedule.get(teamId) || []
      const real = seq.filter(s => s !== 'B')
      const hCount = real.filter(s => s === 'H').length
      const aCount = real.filter(s => s === 'A').length
      const diff = hCount - aCount
      if (Math.abs(diff) > 1) {
        violations.push({ teamId, hCount, aCount, diff })
      }
    }
    return violations
  }

  // Calculate total score
  const getScore = () => {
    const schedule = rebuildSchedule()
    const consec = getConsecutiveViolations(schedule)
    const balance = getBalanceViolations(schedule)
    return consec.length * 100 + balance.length * 50
  }

  // Find matches involving a team in specific rounds
  const findMatchesForTeam = (teamId: string) => {
    const matches: { roundIdx: number; matchIdx: number; isHome: boolean }[] = []
    for (let r = 0; r < rounds.length; r++) {
      for (let m = 0; m < rounds[r].pairings.length; m++) {
        const match = rounds[r].pairings[m]
        if (match.homeTeamId === teamId) {
          matches.push({ roundIdx: r, matchIdx: m, isHome: true })
        } else if (match.awayTeamId === teamId) {
          matches.push({ roundIdx: r, matchIdx: m, isHome: false })
        }
      }
    }
    return matches
  }

  // Swap a match's H/A
  const swapMatch = (roundIdx: number, matchIdx: number) => {
    const match = rounds[roundIdx].pairings[matchIdx]
    if (match.awayTeamId === null) return false
    const temp = match.homeTeamId
    match.homeTeamId = match.awayTeamId
    match.awayTeamId = temp
    return true
  }

  // Try to fix consecutive violations for a specific team
  const fixConsecutiveForTeam = (teamId: string, type: 'H' | 'A'): boolean => {
    const matches = findMatchesForTeam(teamId)
    rebuildSchedule()  // Ensure schedule is up to date

    // Find which rounds have the problematic consecutive pattern
    // We need to flip one of the H's to A (or vice versa)
    const problematicMatches = matches.filter(m => {
      const match = rounds[m.roundIdx].pairings[m.matchIdx]
      if (match.awayTeamId === null) return false
      return m.isHome === (type === 'H')
    })

    const oldScore = getScore()

    // Try swapping each problematic match
    for (const pm of problematicMatches) {
      if (swapMatch(pm.roundIdx, pm.matchIdx)) {
        const newScore = getScore()
        if (newScore < oldScore) {
          console.log(`🔧 Fixed consecutive for ${teamId}: swapped R${pm.roundIdx + 1} (${oldScore}→${newScore})`)
          return true
        }
        // Revert
        swapMatch(pm.roundIdx, pm.matchIdx)
      }
    }

    // If single swaps don't work, try double swaps
    for (let i = 0; i < problematicMatches.length; i++) {
      const pm1 = problematicMatches[i]
      if (!swapMatch(pm1.roundIdx, pm1.matchIdx)) continue

      // Try swapping any other match in the schedule
      for (let r = 0; r < rounds.length; r++) {
        for (let m = 0; m < rounds[r].pairings.length; m++) {
          if (r === pm1.roundIdx && m === pm1.matchIdx) continue
          const match = rounds[r].pairings[m]
          if (match.awayTeamId === null) continue

          if (swapMatch(r, m)) {
            const newScore = getScore()
            if (newScore < oldScore) {
              console.log(`🔧 Double fix for ${teamId}: R${pm1.roundIdx + 1} + R${r + 1} (${oldScore}→${newScore})`)
              return true
            }
            // Revert second swap
            swapMatch(r, m)
          }
        }
      }

      // Revert first swap
      swapMatch(pm1.roundIdx, pm1.matchIdx)
    }

    return false
  }

  // Try all single swaps
  const repairSingleSwaps = (): boolean => {
    const oldScore = getScore()
    for (let r = 0; r < rounds.length; r++) {
      for (let m = 0; m < rounds[r].pairings.length; m++) {
        const match = rounds[r].pairings[m]
        if (match.awayTeamId === null) continue

        if (swapMatch(r, m)) {
          const newScore = getScore()
          if (newScore < oldScore) {
            console.log(`🔧 Improved: swapped R${r + 1} (${oldScore}→${newScore})`)
            return true
          }
          // Revert
          swapMatch(r, m)
        }
      }
    }
    return false
  }

  // Try double swaps
  const repairDoubleSwaps = (): boolean => {
    const oldScore = getScore()

    for (let r1 = 0; r1 < rounds.length; r1++) {
      for (let m1 = 0; m1 < rounds[r1].pairings.length; m1++) {
        const match1 = rounds[r1].pairings[m1]
        if (match1.awayTeamId === null) continue

        swapMatch(r1, m1)

        for (let r2 = r1; r2 < rounds.length; r2++) {
          const startM = r2 === r1 ? m1 + 1 : 0
          for (let m2 = startM; m2 < rounds[r2].pairings.length; m2++) {
            const match2 = rounds[r2].pairings[m2]
            if (match2.awayTeamId === null) continue

            swapMatch(r2, m2)

            const newScore = getScore()
            if (newScore < oldScore) {
              console.log(`🔧 Double swap: R${r1 + 1} + R${r2 + 1} (${oldScore}→${newScore})`)
              return true
            }

            // Revert second swap
            swapMatch(r2, m2)
          }
        }

        // Revert first swap
        swapMatch(r1, m1)
      }
    }
    return false
  }

  // Main repair loop
  console.log(`🔧 Initial score: ${getScore()}`)

  let improved = true
  let iterations = 0
  while (improved && iterations < 300) {
    improved = false
    iterations++

    const schedule = rebuildSchedule()
    const consecViolations = getConsecutiveViolations(schedule)

    // Priority 1: Fix consecutive violations
    for (const v of consecViolations) {
      if (fixConsecutiveForTeam(v.teamId, v.type)) {
        improved = true
        break
      }
    }
    if (improved) continue

    // Priority 2: Single swaps
    if (repairSingleSwaps()) { improved = true; continue }

    // Priority 3: Double swaps (always try when there are still violations)
    const hasViolations = getScore() > 0
    if (hasViolations && repairDoubleSwaps()) { improved = true; continue }
  }

  console.log(`🔧 Final score: ${getScore()} after ${iterations} iterations`)

  // Log final sequences after repair
  const finalSchedule = rebuildSchedule()
  console.log('📊 Final H/A sequences:')
  teamIds.forEach(id => {
    const seq = finalSchedule.get(id) || []
    const real = seq.filter((s: string) => s !== 'B')
    const hc = real.filter((s: string) => s === 'H').length
    const ac = real.filter((s: string) => s === 'A').length
    console.log(`  ${id}: ${seq.join('')} (H=${hc}, A=${ac})`)
  })

  console.log('✅ Generated rounds with Berger table + optimized H/A')

  return rounds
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
// ROUND GENERATION
// ============================================================================

export function generateRounds(
  teams: Team[],
  players: Player[],
  colorMode: 'alternating' | 'fixed' = 'alternating'
): Round[] {
  console.log('🎲 generateRounds called')

  const teamIds = teams.map(t => t.id)
  const pairings = generateBergerPairings(teamIds)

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
): { valid: boolean; errors: string[] } {
  const errors: string[] = []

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
    for (let i = 1; i < realStatuses.length; i++) {
      if (realStatuses[i] === realStatuses[i - 1]) {
        errors.push(`Team ${team.name}: Consecutive ${realStatuses[i]}`)
        break
      }
    }
  }

  return { valid: errors.length === 0, errors }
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
  generateBergerPairings,
  generateRounds,
  getPlayerColor,
  validateRoundColors,
  validateHomeAwayAlternation,
  validateAllRoundsColors,
  getPlayerColorStats,
}