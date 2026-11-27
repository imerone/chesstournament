// ============================================================================
// SWISS TIEBREAKERS
// ============================================================================
// Implements standard Swiss tournament tiebreakers:
// - Buchholz (sum of opponents' scores)
// - Buchholz Cut-1 (drop lowest opponent)
// - Median Buchholz (drop highest and lowest)
// - Sonneborn-Berger (weighted by results)
// - Cumulative (running total of round scores)
// - Direct Encounter (head-to-head)
// - Wins (total number of wins)
// ============================================================================

import type {
    Tournament,
    Team,
    Player,
    SwissTiebreak,
} from '../types'
import { computeSwissScores, type SwissScore } from './swiss'

// ============================================================================
// TYPES
// ============================================================================

export interface SwissTiebreakValues {
    teamId: string
    points: number
    buchholz: number
    buchholzCut1: number
    medianBuchholz: number
    sonnebornBerger: number
    cumulative: number
    wins: number
}

export interface DirectEncounterResult {
    played: boolean
    result: 'win' | 'loss' | 'draw' | null
    points: number
}

// ============================================================================
// TIEBREAKER CALCULATIONS
// ============================================================================

/**
 * Calculate Buchholz score for a team
 * Sum of all opponents' final points
 */
export function calculateBuchholz(
    teamId: string,
    scores: Map<string, SwissScore>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore) return 0

    let buchholz = 0
    for (const oppId of teamScore.opponents) {
        const oppScore = scores.get(oppId)
        if (oppScore) {
            buchholz += oppScore.points
        }
    }

    return buchholz
}

/**
 * Calculate Buchholz Cut-1 score
 * Sum of opponents' points, dropping the lowest opponent
 */
export function calculateBuchholzCut1(
    teamId: string,
    scores: Map<string, SwissScore>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore || teamScore.opponents.length === 0) return 0

    const opponentScores: number[] = []
    for (const oppId of teamScore.opponents) {
        const oppScore = scores.get(oppId)
        if (oppScore) {
            opponentScores.push(oppScore.points)
        }
    }

    if (opponentScores.length <= 1) {
        return opponentScores[0] || 0
    }

    // Sort ascending and remove lowest
    opponentScores.sort((a, b) => a - b)
    opponentScores.shift() // Remove lowest

    return opponentScores.reduce((sum, pts) => sum + pts, 0)
}

/**
 * Calculate Median Buchholz score
 * Sum of opponents' points, dropping highest and lowest
 */
export function calculateMedianBuchholz(
    teamId: string,
    scores: Map<string, SwissScore>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore || teamScore.opponents.length === 0) return 0

    const opponentScores: number[] = []
    for (const oppId of teamScore.opponents) {
        const oppScore = scores.get(oppId)
        if (oppScore) {
            opponentScores.push(oppScore.points)
        }
    }

    if (opponentScores.length <= 2) {
        // If 2 or fewer opponents, just return sum
        return opponentScores.reduce((sum, pts) => sum + pts, 0)
    }

    // Sort ascending and remove lowest and highest
    opponentScores.sort((a, b) => a - b)
    opponentScores.shift() // Remove lowest
    opponentScores.pop()   // Remove highest

    return opponentScores.reduce((sum, pts) => sum + pts, 0)
}

/**
 * Calculate Sonneborn-Berger score
 * Sum(opponent score for wins) + 0.5 * Sum(opponent score for draws)
 */
export function calculateSonnebornBerger(
    teamId: string,
    tournament: Tournament,
    scores: Map<string, SwissScore>,
    playerTeamMap?: Map<string, string>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore) return 0

    let sb = 0

    // Process each round to find results against each opponent
    for (const round of tournament.rounds) {
        for (const match of round.matches) {
            // Skip bye matches
            if (match.awayTeamId === null) continue

            let ourTeamIsHome = match.homeTeamId === teamId
            let ourTeamIsAway = match.awayTeamId === teamId

            if (!ourTeamIsHome && !ourTeamIsAway) continue

            const opponentId = ourTeamIsHome ? match.awayTeamId : match.homeTeamId
            const opponentScore = scores.get(opponentId)
            if (!opponentScore) continue

            // Calculate match result
            const matchResult = calculateMatchResultFromGames(match, ourTeamIsHome, playerTeamMap)

            if (matchResult === 'win') {
                sb += opponentScore.points
            } else if (matchResult === 'draw') {
                sb += opponentScore.points * 0.5
            }
            // Losses contribute 0
        }
    }

    return sb
}

/**
 * Helper to calculate match result from games
 * Uses player-to-team mapping to correctly determine home/away points
 */
function calculateMatchResultFromGames(
    match: { homeTeamId: string; games: { result: string | null; whitePlayerId: string; blackPlayerId: string; deskNumber: number }[] },
    isHome: boolean,
    playerTeamMap?: Map<string, string>
): 'win' | 'loss' | 'draw' {
    let homePoints = 0
    let awayPoints = 0

    for (const game of match.games) {
        if (!game.result) continue

        // Use player-to-team map if available, otherwise fall back to desk heuristic
        let isHomeWhite: boolean
        if (playerTeamMap && playerTeamMap.size > 0) {
            const whiteTeamId = playerTeamMap.get(game.whitePlayerId)
            isHomeWhite = whiteTeamId === match.homeTeamId
        } else {
            isHomeWhite = game.deskNumber % 2 === 1 // Legacy fallback
        }

        if (game.result === '1-0' || game.result === '1-0F' || game.result === 'BYE') { // White wins
            if (isHomeWhite) homePoints += 1
            else awayPoints += 1
        } else if (game.result === '0-1' || game.result === '0-1F') { // Black wins
            if (isHomeWhite) awayPoints += 1
            else homePoints += 1
        } else if (game.result === '0.5-0.5') { // Draw
            homePoints += 0.5
            awayPoints += 0.5
        }
    }

    const ourPoints = isHome ? homePoints : awayPoints
    const theirPoints = isHome ? awayPoints : homePoints

    if (ourPoints > theirPoints) return 'win'
    if (ourPoints < theirPoints) return 'loss'
    return 'draw'
}

/**
 * Calculate Cumulative score
 * Sum of round-by-round running point totals
 */
export function calculateCumulative(
    teamId: string,
    tournament: Tournament,
    config: { win: number; draw: number; loss: number },
    playerTeamMap?: Map<string, string>
): number {
    let cumulative = 0
    let runningPoints = 0

    for (const round of tournament.rounds) {
        for (const match of round.matches) {
            let ourTeamIsHome = match.homeTeamId === teamId
            let ourTeamIsAway = match.awayTeamId === teamId

            if (!ourTeamIsHome && !ourTeamIsAway) continue

            // Handle bye
            if (match.awayTeamId === null) {
                runningPoints += config.win // Bye typically gives full points
                cumulative += runningPoints
                continue
            }

            const matchResult = calculateMatchResultFromGames(match, ourTeamIsHome, playerTeamMap)

            if (matchResult === 'win') {
                runningPoints += config.win
            } else if (matchResult === 'draw') {
                runningPoints += config.draw
            } else {
                runningPoints += config.loss
            }

            cumulative += runningPoints
        }
    }

    return cumulative
}

/**
 * Calculate Direct Encounter result between two teams
 */
export function calculateDirectEncounter(
    teamA: string,
    teamB: string,
    tournament: Tournament,
    playerTeamMap?: Map<string, string>
): DirectEncounterResult {
    for (const round of tournament.rounds) {
        for (const match of round.matches) {
            if (match.awayTeamId === null) continue

            const isMatchAB =
                (match.homeTeamId === teamA && match.awayTeamId === teamB) ||
                (match.homeTeamId === teamB && match.awayTeamId === teamA)

            if (!isMatchAB) continue

            const teamAIsHome = match.homeTeamId === teamA
            const matchResult = calculateMatchResultFromGames(match, teamAIsHome, playerTeamMap)

            return {
                played: true,
                result: matchResult,
                points: matchResult === 'win' ? 1 : matchResult === 'draw' ? 0.5 : 0,
            }
        }
    }

    return { played: false, result: null, points: 0 }
}

/**
 * Calculate all tiebreak values for all teams
 */
export function calculateAllTiebreaks(
    tournament: Tournament,
    teams: Team[],
    players?: Player[]
): Map<string, SwissTiebreakValues> {
    const scores = computeSwissScores(tournament, teams, players)
    const config = tournament.swiss?.points || { win: 1, draw: 0.5, loss: 0 }
    const tiebreaks = new Map<string, SwissTiebreakValues>()

    // Build player-to-team map
    const playerTeamMap = new Map<string, string>()
    if (players) {
        for (const p of players) {
            playerTeamMap.set(p.id, p.teamId)
        }
    }

    for (const team of teams) {
        const teamScore = scores.get(team.id)

        tiebreaks.set(team.id, {
            teamId: team.id,
            points: teamScore?.points || 0,
            buchholz: calculateBuchholz(team.id, scores),
            buchholzCut1: calculateBuchholzCut1(team.id, scores),
            medianBuchholz: calculateMedianBuchholz(team.id, scores),
            sonnebornBerger: calculateSonnebornBerger(team.id, tournament, scores, playerTeamMap),
            cumulative: calculateCumulative(team.id, tournament, config, playerTeamMap),
            wins: teamScore?.wins || 0,
        })
    }

    return tiebreaks
}

/**
 * Compare two teams using the tournament's tiebreak order
 * Returns: negative if A < B, positive if A > B, 0 if equal
 */
export function compareTiebreaks(
    teamAId: string,
    teamBId: string,
    tiebreaks: Map<string, SwissTiebreakValues>,
    tiebreakOrder: SwissTiebreak[],
    tournament: Tournament,
    players?: Player[]
): number {
    const a = tiebreaks.get(teamAId)
    const b = tiebreaks.get(teamBId)

    if (!a || !b) return 0

    // Build player-to-team map for direct encounter
    const playerTeamMap = new Map<string, string>()
    if (players) {
        for (const p of players) {
            playerTeamMap.set(p.id, p.teamId)
        }
    }

    // First compare by points
    if (b.points !== a.points) {
        return b.points - a.points // Descending
    }

    // Then apply tiebreakers in order
    for (const tiebreak of tiebreakOrder) {
        let diff = 0

        switch (tiebreak) {
            case 'buchholz':
                diff = b.buchholz - a.buchholz
                break
            case 'buchholz_cut1':
                diff = b.buchholzCut1 - a.buchholzCut1
                break
            case 'median_buchholz':
                diff = b.medianBuchholz - a.medianBuchholz
                break
            case 'sonneborn_berger':
                diff = b.sonnebornBerger - a.sonnebornBerger
                break
            case 'cumulative':
                diff = b.cumulative - a.cumulative
                break
            case 'direct_encounter':
                const de = calculateDirectEncounter(teamAId, teamBId, tournament, playerTeamMap)
                if (de.played) {
                    if (de.result === 'win') diff = -1 // A wins, so A > B
                    else if (de.result === 'loss') diff = 1 // A loses, so A < B
                }
                break
            case 'wins':
                diff = b.wins - a.wins
                break
            case 'drawing_of_lots': {
                const lots = tournament.swiss?.drawingOfLots || []
                for (const decision of lots) {
                    const idxA = decision.orderedEntityIds.indexOf(teamAId)
                    const idxB = decision.orderedEntityIds.indexOf(teamBId)
                    if (idxA !== -1 && idxB !== -1 && idxA !== idxB) {
                        diff = idxA - idxB
                        break
                    }
                }
                break
            }
        }

        if (diff !== 0) return diff
    }

    return 0 // Completely tied
}

/**
 * Sort teams by Swiss standings (points + tiebreakers)
 */
export function sortBySwissStandings(
    teams: Team[],
    tournament: Tournament
): Team[] {
    const tiebreakOrder = tournament.swiss?.tiebreakOrder ||
        ['buchholz', 'sonneborn_berger', 'wins'] as SwissTiebreak[]
    const tiebreaks = calculateAllTiebreaks(tournament, teams)

    return [...teams].sort((a, b) =>
        compareTiebreaks(a.id, b.id, tiebreaks, tiebreakOrder, tournament)
    )
}

// ============================================================================
// EXPORTS
// ============================================================================

export const SwissTiebreaks = {
    calculateBuchholz,
    calculateBuchholzCut1,
    calculateMedianBuchholz,
    calculateSonnebornBerger,
    calculateCumulative,
    calculateDirectEncounter,
    calculateAllTiebreaks,
    compareTiebreaks,
    sortBySwissStandings,
}
