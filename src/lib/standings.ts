// ============================================================================
// STANDINGS CALCULATOR
// ============================================================================
// 
// Calculates team, individual, and desk standings according to the specification.
//
// TEAM RANKING CRITERIA (in order):
// 1. Match Points (МО) - 1/0.5/0 for win/draw/loss
// 2. Board Points (ОД) - Sum of all game points  
// 3. Direct Encounter (Личная встреча)
// 4. Sonneborn-Berger (КЗБ)
// 5. Buchholz (КБ)
//
// INDIVIDUAL RANKING CRITERIA (in order):
// 1. Total Points (with BH if enabled)
// 2. Points without BH
// 3. Number of Wins
// 4. Desk Number (lower = stronger)
// ============================================================================

import type {
  Team,
  Player,
  Round,
  Match,
  GameResult,
  TeamStanding,
  PlayerStanding,
  DeskStandings,
} from '../types'

export type StandingsMode = 'locked' | 'all'

function pickRounds(rounds: Round[], mode: StandingsMode): Round[] {
  if (mode === 'all') return rounds
  return rounds.filter((r) => r.isLocked)
}

// ============================================================================
// GAME POINT CALCULATIONS
// ============================================================================

/**
 * Get points for white player from a game result
 */
export function getWhitePoints(result: GameResult | null): number {
  switch (result) {
    case '1-0': return 1    // White wins
    case '0-1': return 0    // Black wins
    case '0.5-0.5': return 0.5 // Draw
    default: return 0    // No result yet
  }
}

/**
 * Get points for black player from a game result
 */
export function getBlackPoints(result: GameResult | null): number {
  switch (result) {
    case '1-0': return 0    // White wins
    case '0-1': return 1    // Black wins
    case '0.5-0.5': return 0.5 // Draw
    default: return 0    // No result yet
  }
}

/**
 * Check if a result counts as a win for white
 */
export function isWhiteWin(result: GameResult | null): boolean {
  return result === '1-0'
}

/**
 * Check if a result counts as a win for black
 */
export function isBlackWin(result: GameResult | null): boolean {
  return result === '0-1'
}

/**
 * Check if a result is a draw
 */
export function isDraw(result: GameResult | null): boolean {
  return result === '0.5-0.5'
}

// ============================================================================
// TEAM STANDINGS
// ============================================================================

function getDeskWeight(desk: number, maxDesk: number, alpha: number): number {
  if (maxDesk <= 1) return 1.0
  // Formula: W(d) = 1 + alpha * (max - d)/(max-1)
  return 1.0 + alpha * (maxDesk - desk) / (maxDesk - 1)
}

/**
 * Calculate all team standings
 * 
 * RANKING CRITERIA:
 * 1. Match Points (Win=1, Draw=0.5, Loss=0)
 * 2. Total Wins
 * 3. Alphabetical
 * 
 * Note: TB-Desk and TB-Black are PLAYER-ONLY tie-breakers, not team tie-breakers
 */
export function calculateTeamStandings(
  teams: Team[],
  players: Player[],
  rounds: Round[],
  rankingMode: 'points' | 'wins' = 'points',
  mode: StandingsMode = 'locked'
): TeamStanding[] {
  const ALPHA = 0.50
  const BETA = 0.10 // Default as fallback
  const relevantRounds = pickRounds(rounds, mode)
  const playerMap = new Map(players.map(p => [p.id, p]))

  // Get max desk for TB-Desk weight calculation
  const maxDesk = Math.max(1, ...players.map(p => p.deskNumber))

  const teamStats = new Map<string, TeamStanding>()

  // Initialize
  teams.forEach(team => {
    teamStats.set(team.id, {
      teamId: team.id,
      teamName: team.name,
      teamCode: team.code,
      rank: 0,
      played: 0,
      points: 0,
      totalWins: 0,
      draws: 0,
      losses: 0,
      tbDesk: 0,   // Sum of all player TB-Desk values
      tbBlack: 0   // Sum of all player TB-Black values
    })
  })

  // Process Games
  for (const round of relevantRounds) {
    for (const match of round.matches) {
      if (match.awayTeamId === null) continue // BYE

      let gamesA = 0, gamesB = 0 // For determination of match winner (points)
      let matchPlayed = false

      // Process games for TBs and Game Points
      for (const game of match.games) {
        if (game.result === null) continue
        matchPlayed = true

        const whitePlayer = playerMap.get(game.whitePlayerId)
        const blackPlayer = playerMap.get(game.blackPlayerId)
        if (!whitePlayer || !blackPlayer) continue

        const whiteStats = teamStats.get(whitePlayer.teamId)
        const blackStats = teamStats.get(blackPlayer.teamId)
        if (!whiteStats || !blackStats) continue

        // Game Points (standard)
        const ptsWhite = getWhitePoints(game.result)
        const ptsBlack = getBlackPoints(game.result)

        // Accumulate for Match Winner determination
        if (whitePlayer.teamId === match.homeTeamId) {
          gamesA += ptsWhite; gamesB += ptsBlack
        } else {
          gamesA += ptsBlack; gamesB += ptsWhite
        }

        // Board Results Summation (The "sum" requested by user)
        whiteStats.played++
        blackStats.played++
        if (ptsWhite === 1) {
          whiteStats.totalWins++
          blackStats.losses++
        } else if (ptsWhite === 0.5) {
          whiteStats.draws++
          blackStats.draws++
        } else {
          whiteStats.losses++
          blackStats.totalWins++
        }

        // TB-Desk
        const whiteWeight = getDeskWeight(whitePlayer.deskNumber, maxDesk, ALPHA)
        const blackWeight = getDeskWeight(blackPlayer.deskNumber, maxDesk, ALPHA)
        whiteStats.tbDesk += ptsWhite * whiteWeight
        blackStats.tbDesk += ptsBlack * blackWeight

        // TB-Black
        whiteStats.tbBlack += ptsWhite
        blackStats.tbBlack += ptsBlack * (1 + BETA)
      }

      // Match Level Points
      const homeStats = teamStats.get(match.homeTeamId)
      const awayStats = teamStats.get(match.awayTeamId)

      if (homeStats && awayStats && matchPlayed) {
        if (rankingMode === 'points') {
          // Ranking Mode: Match Points (Win=2, Draw=1, Loss=0)
          if (gamesA > gamesB) {
            homeStats.points += 2.0
          } else if (gamesB > gamesA) {
            awayStats.points += 2.0
          } else {
            homeStats.points += 1.0
            awayStats.points += 1.0
          }
        } else {
          // Ranking Mode: Game Points (Sum of board points)
          homeStats.points += gamesA
          awayStats.points += gamesB
        }
      }
    }
  }

  const standings = Array.from(teamStats.values())

  // Sort standings - Teams now use TB-Desk and TB-Black as tiebreakers
  standings.sort((a, b) => {
    // 1. Match Points (descending)
    if (b.points !== a.points) return b.points - a.points

    // 2. TB-Desk (descending)
    if (b.tbDesk !== a.tbDesk) return b.tbDesk - a.tbDesk

    // 3. TB-Black (descending)
    if (b.tbBlack !== a.tbBlack) return b.tbBlack - a.tbBlack

    // 4. Total Wins (descending)
    if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins

    // 5. Alphabetical
    return a.teamName.localeCompare(b.teamName)
  })

  // Rank
  standings.forEach((s, i) => s.rank = i + 1)
  return standings
}

// ============================================================================
// INDIVIDUAL STANDINGS
// ============================================================================

export function calculateIndividualStandings(
  teams: Team[],
  players: Player[],
  rounds: Round[],
  blackHandicapEnabled: boolean = false,
  blackHandicapValue: number = 0.1,
  mode: StandingsMode = 'locked'
): PlayerStanding[] {
  const ALPHA = 0.50 // Default weight for desk tie-break
  const BETA = blackHandicapEnabled ? blackHandicapValue : 0.0 // Bonus for black games

  const relevantRounds = pickRounds(rounds, mode)
  const teamMap = new Map(teams.map(t => [t.id, t]))

  // Max Desk
  const maxDesk = Math.max(1, ...players.map(p => p.deskNumber))

  const playerStats = new Map<string, PlayerStanding>()

  players.forEach(p => {
    playerStats.set(p.id, {
      playerId: p.id,
      playerName: p.name,
      teamId: p.teamId,
      teamName: teamMap.get(p.teamId)?.name || '',
      deskNumber: p.deskNumber,
      rank: 0,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      totalPoints: 0, // Used for main Points
      pointsWithoutBH: 0, // Legacy
      blackHandicapEarned: 0, // Legacy
      gamesAsWhite: 0,
      gamesAsBlack: 0,
      tbDesk: 0,
      tbBlack: 0
    })
  })

  // Process Games
  for (const round of relevantRounds) {
    for (const match of round.matches) {
      if (match.awayTeamId === null) continue
      for (const game of match.games) {
        if (game.result === null) continue

        const wP = playerStats.get(game.whitePlayerId)
        const bP = playerStats.get(game.blackPlayerId)
        if (!wP || !bP) continue

        const ptsWhite = getWhitePoints(game.result)
        const ptsBlack = getBlackPoints(game.result)

        // White
        wP.played++; wP.gamesAsWhite++
        if (isWhiteWin(game.result)) wP.won++
        else if (isDraw(game.result)) wP.drawn++
        else wP.lost++

        wP.totalPoints += ptsWhite

        // TBs
        const wW = getDeskWeight(wP.deskNumber, maxDesk, ALPHA)
        wP.tbDesk += ptsWhite * wW
        wP.tbBlack += ptsWhite // Points as white are weighted 1.0

        // Black
        bP.played++; bP.gamesAsBlack++
        if (isBlackWin(game.result)) bP.won++
        else if (isDraw(game.result)) bP.drawn++
        else bP.lost++

        bP.totalPoints += ptsBlack

        // TBs
        const wB = getDeskWeight(bP.deskNumber, maxDesk, ALPHA)
        bP.tbDesk += ptsBlack * wB
        bP.tbBlack += ptsBlack * (1 + BETA)
      }
    }
  }

  const standings = Array.from(playerStats.values())

  // Sort
  standings.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints
    if (b.tbDesk !== a.tbDesk) return b.tbDesk - a.tbDesk
    if (b.tbBlack !== a.tbBlack) return b.tbBlack - a.tbBlack
    if (b.won !== a.won) return b.won - a.won
    // Desk asc
    // if (a.deskNumber !== b.deskNumber) return a.deskNumber - b.deskNumber // Maybe not needed if TB-Desk handles it
    return a.playerName.localeCompare(b.playerName)
  })

  standings.forEach((s, i) => s.rank = i + 1)
  return standings
}

// ============================================================================
// DESK STANDINGS
// ============================================================================

export function calculateDeskStandings(
  teams: Team[],
  players: Player[],
  rounds: Round[],
  blackHandicapEnabled: boolean,
  blackHandicapValue: number,
  mode: StandingsMode = 'locked'
): DeskStandings[] {
  const all = calculateIndividualStandings(teams, players, rounds, blackHandicapEnabled, blackHandicapValue, mode)
  const deskNumbers = [...new Set(players.map(p => p.deskNumber))].sort((a, b) => a - b)

  return deskNumbers.map(d => {
    const ds = all.filter(p => p.deskNumber === d)
    // Re-sort just in case, though global sort handles points/tb
    // Sort logic same as above
    ds.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints
      if (b.tbDesk !== a.tbDesk) return b.tbDesk - a.tbDesk
      if (b.tbBlack !== a.tbBlack) return b.tbBlack - a.tbBlack
      if (b.won !== a.won) return b.won - a.won
      return a.playerName.localeCompare(b.playerName)
    })

    ds.forEach((s, i) => s.rank = i + 1)

    return {
      deskNumber: d,
      standings: ds
    }
  })
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Calculate match score for display (e.g., "3.5 - 2.5")
 */
export function calculateMatchScore(
  match: Match,
  players: Player[]
): { home: number; away: number } {
  if (match.awayTeamId === null) {
    return { home: 0, away: 0 }
  }

  const playerMap = new Map(players.map(p => [p.id, p]))
  let home = 0
  let away = 0

  for (const game of match.games) {
    if (game.result === null) continue

    const whitePlayer = playerMap.get(game.whitePlayerId)
    const blackPlayer = playerMap.get(game.blackPlayerId)

    if (!whitePlayer || !blackPlayer) continue

    const whitePoints = getWhitePoints(game.result)
    const blackPoints = getBlackPoints(game.result)

    if (whitePlayer.teamId === match.homeTeamId) {
      home += whitePoints
      away += blackPoints
    } else {
      home += blackPoints
      away += whitePoints
    }
  }

  return { home, away }
}

/**
 * Format a score for display (handles .5 values)
 */
export function formatScore(score: number): string {
  // Always show as decimal (e.g., 2.5 instead of 2½)
  return score.toFixed(1).replace(/\.0$/, '')  // Remove .0 for whole numbers, keep .5 for halves
}

/**
 * Get tournament statistics
 */
export function getTournamentStatistics(
  _teams: Team[],
  _players: Player[],
  rounds: Round[],
  mode: StandingsMode = 'locked'
): {
  totalGames: number
  completedGames: number
  whiteWins: number
  blackWins: number
  draws: number
  forfeits: number
} {
  let totalGames = 0
  let completedGames = 0
  let whiteWins = 0
  let blackWins = 0
  let draws = 0
  let forfeits = 0

  for (const round of pickRounds(rounds, mode)) {
    for (const match of round.matches) {
      for (const game of match.games) {
        totalGames++

        if (game.result !== null) {
          completedGames++

          switch (game.result) {
            case '1-0':
              whiteWins++
              break
            case '0-1':
              blackWins++
              break
            case '0.5-0.5':
              draws++
              break
          }
        }
      }
    }
  }

  return {
    totalGames,
    completedGames,
    whiteWins,
    blackWins,
    draws,
    forfeits,
  }
}
