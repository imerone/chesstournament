// ============================================================================
// STANDINGS CALCULATOR
// ============================================================================
// 
// Calculates team, individual, and desk standings according to the specification.
//
// TEAM RANKING CRITERIA (in order) for ROUND ROBIN:
// 1. Match Points (МО) - 1/0.5/0 for win/draw/loss
// 2. Board Points (ОД) - Sum of all game points  
// 3. Direct Encounter (Личная встреча)
// 4. Sonneborn-Berger (КЗБ)
// 5. Buchholz (КБ)
//
// TEAM RANKING CRITERIA for SWISS:
// 1. Match Points
// 2. Tiebreakers as configured (Buchholz, Sonneborn-Berger, Wins, etc.)
//
// INDIVIDUAL RANKING CRITERIA (in order):
// 1. Total Points (with BH if enabled)
// 2. Points without BH
// 3. Number of Wins
// 4. Desk Number (lower = stronger)
// ============================================================================

import type {
  Tournament,
  Team,
  Player,
  Round,
  Match,
  GameResult,
  TeamStanding,
  PlayerStanding,
  DeskStandings,
} from '../types'
import { computeSwissScores } from './swiss'
import { calculateAllTiebreaks, compareTiebreaks } from './swissTiebreaks'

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
    case '1-0':
    case '1-0F':
    case 'BYE':
      return 1
    case '0.5-0.5':
      return 0.5
    case '0-1':
    case '0-1F':
    case '0-0F':
    case 'UNPLAYED':
    case 'DISPUTED':
    default:
      return 0
  }
}

/**
 * Get points for black player from a game result
 */
export function getBlackPoints(result: GameResult | null): number {
  switch (result) {
    case '0-1':
    case '0-1F':
      return 1
    case '0.5-0.5':
      return 0.5
    case '1-0':
    case '1-0F':
    case '0-0F':
    case 'BYE':
    case 'UNPLAYED':
    case 'DISPUTED':
    default:
      return 0
  }
}

/**
 * Check if a result counts as a win for white (board or forfeit)
 */
export function isWhiteWin(result: GameResult | null): boolean {
  return result === '1-0' || result === '1-0F'
}

/**
 * Check if a result counts as a win for black (board or forfeit)
 */
export function isBlackWin(result: GameResult | null): boolean {
  return result === '0-1' || result === '0-1F'
}

/**
 * Check if a result is a draw
 */
export function isDraw(result: GameResult | null): boolean {
  return result === '0.5-0.5'
}

/**
 * Check if a result represents a forfeit
 */
export function isForfeitResult(result: GameResult | null): boolean {
  return result === '1-0F' || result === '0-1F' || result === '0-0F'
}

/**
 * Check if a game was definitively resolved (not null, not DISPUTED)
 */
export function isResolvedResult(result: GameResult | null): boolean {
  return result !== null && result !== 'DISPUTED'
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
      matchWins: 0,
      matchDraws: 0,
      matchLosses: 0,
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
        if (!isResolvedResult(game.result) || game.result === 'UNPLAYED') continue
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

        // Board Results Summation
        whiteStats.played++
        blackStats.played++
        if (isWhiteWin(game.result)) {
          whiteStats.totalWins++
          blackStats.losses++
        } else if (isBlackWin(game.result)) {
          whiteStats.losses++
          blackStats.totalWins++
        } else if (isDraw(game.result)) {
          whiteStats.draws++
          blackStats.draws++
        } else if (game.result === '0-0F') {
          whiteStats.losses++
          blackStats.losses++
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
        const hasAnyDecisiveOrDraw = match.games.some(
          g => g.result === '1-0' || g.result === '0-1' || g.result === '0.5-0.5' || g.result === '1-0F' || g.result === '0-1F' || g.result === 'BYE'
        )
        const isDoubleForfeitMatch = !hasAnyDecisiveOrDraw && match.games.some(g => g.result === '0-0F')

        // Track match-level wins/draws/losses
        if (isDoubleForfeitMatch) {
          // 0-0 double forfeit awards 0 points (loss) to both sides
          homeStats.matchLosses++
          awayStats.matchLosses++
        } else if (gamesA > gamesB) {
          homeStats.matchWins++
          awayStats.matchLosses++
        } else if (gamesB > gamesA) {
          awayStats.matchWins++
          homeStats.matchLosses++
        } else {
          homeStats.matchDraws++
          awayStats.matchDraws++
        }

        if (rankingMode === 'points') {
          // Ranking Mode: Match Points (Win=1, Draw=0.5, Loss=0)
          if (!isDoubleForfeitMatch) {
            if (gamesA > gamesB) {
              homeStats.points += 1.0
            } else if (gamesB > gamesA) {
              awayStats.points += 1.0
            } else {
              homeStats.points += 0.5
              awayStats.points += 0.5
            }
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
        if (!isResolvedResult(game.result) || game.result === 'UNPLAYED') continue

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

        if (game.result !== null && game.result !== 'DISPUTED') {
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
            case '1-0F':
              whiteWins++
              forfeits++
              break
            case '0-1F':
              blackWins++
              forfeits++
              break
            case '0-0F':
              forfeits++
              break
            case 'UNPLAYED':
            case 'BYE':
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

// ============================================================================
// SWISS TEAM STANDINGS
// ============================================================================

/**
 * Calculate team standings for Swiss format tournaments
 * Uses Swiss-specific tiebreakers from the tournament configuration
 */
export function calculateSwissTeamStandings(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  mode: StandingsMode = 'locked'
): TeamStanding[] {
  const relevantRounds = pickRounds(tournament.rounds, mode)

  // Create a tournament object with only relevant rounds
  const tournamentForCalc = {
    ...tournament,
    rounds: relevantRounds,
  }

  // Compute Swiss scores
  const scores = computeSwissScores(tournamentForCalc, teams, players)

  // Calculate all tiebreaks
  const tiebreaks = calculateAllTiebreaks(tournamentForCalc, teams, players)

  // Get tiebreak order from config
  const tiebreakOrder = tournament.swiss?.tiebreakOrder ||
    ['buchholz', 'sonneborn_berger', 'wins']

  // Build standings array
  const standings: TeamStanding[] = teams.map(team => {
    const score = scores.get(team.id)
    const tb = tiebreaks.get(team.id)

    return {
      teamId: team.id,
      teamName: team.name,
      teamCode: team.code,
      rank: 0,
      played: score?.opponents.length || 0,
      points: score?.points || 0,
      totalWins: score?.wins || 0,
      draws: score?.draws || 0,
      losses: score?.losses || 0,
      matchWins: score?.wins || 0,
      matchDraws: score?.draws || 0,
      matchLosses: score?.losses || 0,
      tbDesk: 0,   // Not used for Swiss
      tbBlack: 0,  // Not used for Swiss
      // Swiss-specific tiebreakers
      buchholz: tb?.buchholz || 0,
      buchholzCut1: tb?.buchholzCut1 || 0,
      medianBuchholz: tb?.medianBuchholz || 0,
      sonnebornBerger: tb?.sonnebornBerger || 0,
      cumulative: tb?.cumulative || 0,
    }
  })

  // Sort using Swiss tiebreaker comparison
  standings.sort((a, b) =>
    compareTiebreaks(a.teamId, b.teamId, tiebreaks, tiebreakOrder, tournamentForCalc, players)
  )

  // Assign ranks
  standings.forEach((s, i) => s.rank = i + 1)

  return standings
}

// ============================================================================
// KNOCKOUT STANDINGS
// ============================================================================

/**
 * Calculate team standings for Knockout format tournaments.
 * Rankings based on elimination round:
 * - Winner: rank 1
 * - Finalist: rank 2
 * - Semifinalists: rank 3-4
 * - Quarterfinalists: rank 5-8
 * etc.
 */
export function calculateKnockoutStandings(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  mode: StandingsMode = 'locked'
): TeamStanding[] {
  const relevantRounds = pickRounds(tournament.rounds, mode)

  // Build player-to-team map for accurate result calculation
  const playerTeamMap = new Map<string, string>()
  for (const p of players) {
    playerTeamMap.set(p.id, p.teamId)
  }

  // Track when each team was eliminated and their match stats
  const eliminationRound = new Map<string, number>()
  const teamMatchStats = new Map<string, { wins: number; losses: number; draws: number; played: number; boardWins: number; boardDraws: number; boardLosses: number; boardPlayed: number }>()

  for (const team of teams) {
    teamMatchStats.set(team.id, { wins: 0, losses: 0, draws: 0, played: 0, boardWins: 0, boardDraws: 0, boardLosses: 0, boardPlayed: 0 })
  }

  // Process rounds to find elimination and calculate stats
  for (const round of relevantRounds) {
    for (const match of round.matches) {
      if (!match.awayTeamId || match.awayTeamId === '_pending') continue
      if (!match.homeTeamId || match.homeTeamId === '_pending') continue

      // Check if match has results
      const hasResults = match.games.some(g => g.result !== null)
      if (!hasResults) continue

      // Calculate match result using player-to-team mapping
      let homePoints = 0
      let awayPoints = 0
      for (const game of match.games) {
        if (!game.result) continue

        const whiteTeamId = playerTeamMap.get(game.whitePlayerId)
        const isHomeWhite = whiteTeamId === match.homeTeamId

        const homeStats = teamMatchStats.get(match.homeTeamId)
        const awayStats = teamMatchStats.get(match.awayTeamId)

        if (game.result === '1-0' || game.result === '1-0F' || game.result === 'BYE') { // White wins
          if (isHomeWhite) {
            homePoints += 1
            if (homeStats) { homeStats.boardWins++; homeStats.boardPlayed++ }
            if (awayStats) { awayStats.boardLosses++; awayStats.boardPlayed++ }
          } else {
            awayPoints += 1
            if (awayStats) { awayStats.boardWins++; awayStats.boardPlayed++ }
            if (homeStats) { homeStats.boardLosses++; homeStats.boardPlayed++ }
          }
        } else if (game.result === '0-1' || game.result === '0-1F') { // Black wins
          if (isHomeWhite) {
            awayPoints += 1
            if (awayStats) { awayStats.boardWins++; awayStats.boardPlayed++ }
            if (homeStats) { homeStats.boardLosses++; homeStats.boardPlayed++ }
          } else {
            homePoints += 1
            if (homeStats) { homeStats.boardWins++; homeStats.boardPlayed++ }
            if (awayStats) { awayStats.boardLosses++; awayStats.boardPlayed++ }
          }
        } else if (game.result === '0.5-0.5') { // Draw
          homePoints += 0.5
          awayPoints += 0.5
          if (homeStats) { homeStats.boardDraws++; homeStats.boardPlayed++ }
          if (awayStats) { awayStats.boardDraws++; awayStats.boardPlayed++ }
        }
      }

      // Track match-level results
      const homeStats = teamMatchStats.get(match.homeTeamId)
      const awayStats = teamMatchStats.get(match.awayTeamId)
      if (homeStats) homeStats.played++
      if (awayStats) awayStats.played++

      if (homePoints > awayPoints) {
        if (homeStats) homeStats.wins++
        if (awayStats) awayStats.losses++
      } else if (awayPoints > homePoints) {
        if (awayStats) awayStats.wins++
        if (homeStats) homeStats.losses++
      } else {
        if (homeStats) homeStats.draws++
        if (awayStats) awayStats.draws++
      }

      // Loser is eliminated in this round
      const loserId = homePoints < awayPoints ? match.homeTeamId : match.awayTeamId
      if (!eliminationRound.has(loserId)) {
        eliminationRound.set(loserId, round.roundNumber)
      }
    }
  }

  // Build standings
  const totalRounds = relevantRounds.length
  const standings: TeamStanding[] = teams.map(team => {
    const elimRound = eliminationRound.get(team.id)
    const stats = teamMatchStats.get(team.id)
    const bracketPosition = !elimRound ? 'active'
      : elimRound === totalRounds ? 'finalist'
        : elimRound === totalRounds - 1 ? 'semifinalist'
          : `round_${elimRound}`

    return {
      teamId: team.id,
      teamName: team.name,
      teamCode: team.code,
      rank: 0,
      played: stats?.boardPlayed || 0,
      points: stats?.wins || 0,
      totalWins: stats?.boardWins || 0,
      draws: stats?.boardDraws || 0,
      losses: stats?.boardLosses || 0,
      matchWins: stats?.wins || 0,
      matchDraws: stats?.draws || 0,
      matchLosses: stats?.losses || 0,
      tbDesk: 0,
      tbBlack: 0,
      eliminatedInRound: elimRound,
      bracketPosition,
    }
  })

  // Sort: non-eliminated first, then by elimination round descending (later = better)
  standings.sort((a, b) => {
    const aElim = a.eliminatedInRound ?? Infinity
    const bElim = b.eliminatedInRound ?? Infinity
    if (bElim !== aElim) return bElim - aElim
    // Tiebreak: more match wins = better
    return b.matchWins - a.matchWins
  })

  // Assign ranks
  standings.forEach((s, i) => s.rank = i + 1)

  return standings
}

