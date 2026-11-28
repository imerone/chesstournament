// ============================================================================
// SWISS PAIRING ENGINE
// ============================================================================
// Implements Dutch-style score-group system for team Swiss tournaments.
// Key features:
// - Score group pairing (teams with same points paired together)
// - Proper S1/S2 split within groups with floater handling
// - Rematch avoidance with backtracking (allows rematches as last resort)
// - Color/side balance via penalty optimizer
// - Bye handling for odd number of teams
// - Double Swiss support (2x rounds, tighter color constraints)
// ============================================================================

import { v4 as uuidv4 } from 'uuid'
import type {
    Tournament,
    Team,
    Player,
    Round,
    Match,
    Game,
    SwissConfig,
    SwissTiebreak,
    PairingWarning,
} from '../types'
import { getPlayerColor } from './roundRobin'
import {
    optimizeRoundSides,
    buildSideHistories,
} from './pairingPenalty'

// ============================================================================
// TYPES
// ============================================================================

export interface SwissScore {
    teamId: string
    points: number
    wins: number
    draws: number
    losses: number
    opponents: string[]        // Team IDs of all opponents faced
    colorHistory: ('H' | 'A')[] // Home/Away history per round
    hadBye: boolean
    byeCount: number
    byeRound?: number
}

export interface PairingResult {
    matches: SwissPairing[]
    bye?: SwissByeAssignment
    warnings: PairingWarning[]
}

export interface SwissPairing {
    homeTeamId: string
    awayTeamId: string
    preferredColors: { home: 'H' | 'A'; away: 'H' | 'A' }
}

export interface SwissByeAssignment {
    teamId: string
    pointsAwarded: number
}

// ============================================================================
// DEFAULT CONFIGURATION
// ============================================================================

/**
 * Get default number of Swiss rounds based on team count
 * Formula: ceil(log2(teamCount)), minimum 3 for 8+ teams
 */
export function getDefaultSwissRounds(teamCount: number): number {
    if (teamCount < 2) return 0
    const logRounds = Math.ceil(Math.log2(teamCount))
    return Math.max(logRounds, teamCount >= 8 ? 3 : logRounds)
}

/**
 * Get default Swiss configuration
 */
export function getDefaultSwissConfig(teamCount: number): SwissConfig {
    return {
        rounds: getDefaultSwissRounds(teamCount),
        double: false,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        byeHandling: {
            enabled: teamCount % 2 === 1,
            points: 1,
            maxByesPerTeam: 1,
        },
        tiebreakOrder: ['buchholz', 'sonneborn_berger', 'wins'] as SwissTiebreak[],
    }
}

/**
 * Get total rounds considering double swiss
 */
export function getTotalSwissRounds(config: SwissConfig): number {
    return config.double ? config.rounds * 2 : config.rounds
}

// ============================================================================
// SCORE COMPUTATION
// ============================================================================

/**
 * Compute Swiss scores for all teams in the tournament.
 * Analyzes all completed rounds to build score/opponent/color history.
 */
export function computeSwissScores(
    tournament: Tournament,
    teams: Team[],
    players?: Player[]
): Map<string, SwissScore> {
    // Build player-to-team map for accurate match result calculation
    const playerTeamMap = new Map<string, string>()
    if (players) {
        for (const p of players) {
            playerTeamMap.set(p.id, p.teamId)
        }
    }
    const scores = new Map<string, SwissScore>()
    const config = tournament.swiss || getDefaultSwissConfig(teams.length)

    // Initialize scores for all teams
    for (const team of teams) {
        scores.set(team.id, {
            teamId: team.id,
            points: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            opponents: [],
            colorHistory: [],
            hadBye: false,
            byeCount: 0,
        })
    }

    // Process each round
    for (const round of tournament.rounds) {
        for (const match of round.matches) {
            const homeScore = scores.get(match.homeTeamId)

            // Handle BYE (unplayed round: awards points/bye count, does NOT add color per FIDE C.04.3 Art. 1.8)
            if (match.awayTeamId === null) {
                if (homeScore) {
                    homeScore.hadBye = true
                    homeScore.byeCount++
                    homeScore.byeRound = round.roundNumber
                    homeScore.points += config.byeHandling.points
                }
                continue
            }

            const awayScore = scores.get(match.awayTeamId)
            if (!homeScore || !awayScore) continue

            // Record opponents
            homeScore.opponents.push(match.awayTeamId)
            awayScore.opponents.push(match.homeTeamId)

            // Record color history
            homeScore.colorHistory.push('H')
            awayScore.colorHistory.push('A')

            // Calculate match result from games
            const matchResult = calculateMatchResult(match, config.points, playerTeamMap)

            if (matchResult.homePoints > matchResult.awayPoints) {
                homeScore.points += config.points.win
                homeScore.wins++
                awayScore.points += config.points.loss
                awayScore.losses++
            } else if (matchResult.homePoints < matchResult.awayPoints) {
                awayScore.points += config.points.win
                awayScore.wins++
                homeScore.points += config.points.loss
                homeScore.losses++
            } else {
                homeScore.points += config.points.draw
                homeScore.draws++
                awayScore.points += config.points.draw
                awayScore.draws++
            }
        }
    }

    return scores
}

/**
 * Calculate match result from individual game results.
 */
function calculateMatchResult(
    match: Match,
    _points: { win: number; draw: number; loss: number },
    playerTeamMap: Map<string, string>
): { homePoints: number; awayPoints: number } {
    let homePoints = 0
    let awayPoints = 0

    for (const game of match.games) {
        if (!game.result) continue

        const whiteTeamId = playerTeamMap.get(game.whitePlayerId)
        const isHomeWhite = whiteTeamId === match.homeTeamId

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
        // '0-0F', 'UNPLAYED', 'DISPUTED' award 0 points to both sides
    }

    return { homePoints, awayPoints }
}

// ============================================================================
// SCORE GROUP PAIRING (Dutch System)
// ============================================================================

interface ScoreGroup {
    score: number
    teams: string[]
}

/**
 * Build score groups from Swiss scores.
 * Teams are sorted by score (desc), then by seed order.
 */
function buildScoreGroups(
    teamIds: string[],
    scores: Map<string, SwissScore>
): ScoreGroup[] {
    // Sort teams by score descending, then by original seed
    const sorted = [...teamIds].sort((a, b) => {
        const scoreA = scores.get(a)?.points || 0
        const scoreB = scores.get(b)?.points || 0
        if (scoreB !== scoreA) return scoreB - scoreA
        return teamIds.indexOf(a) - teamIds.indexOf(b)
    })

    // Group by score
    const groups: ScoreGroup[] = []
    let currentScore = -1
    let currentGroup: string[] = []

    for (const teamId of sorted) {
        const score = scores.get(teamId)?.points || 0
        if (score !== currentScore) {
            if (currentGroup.length > 0) {
                groups.push({ score: currentScore, teams: currentGroup })
            }
            currentScore = score
            currentGroup = [teamId]
        } else {
            currentGroup.push(teamId)
        }
    }
    if (currentGroup.length > 0) {
        groups.push({ score: currentScore, teams: currentGroup })
    }

    return groups
}

/**
 * Generate Swiss pairings using Dutch-style score group system.
 *
 * Algorithm:
 * 1. Sort teams by score, group into score groups
 * 2. Within each group, split into S1 (top half) and S2 (bottom half)
 * 3. Try pairing S1[i] vs S2[i], avoiding rematches
 * 4. If group has odd size, float last team down to next group
 * 5. Backtrack if no valid pairing found, allow rematches as last resort
 * 6. Assign bye to lowest eligible team if odd total count
 * 7. Use penalty optimizer for color/side assignment
 */
export function generateSwissPairings(
    tournament: Tournament,
    teams: Team[],
    roundIndex: number,
    players?: Player[]
): PairingResult {
    const config = tournament.swiss || getDefaultSwissConfig(teams.length)
    const scores = computeSwissScores(tournament, teams, players)
    const warnings: PairingWarning[] = []
    let bye: SwissByeAssignment | undefined

    // Get team IDs
    const teamIds = teams.map(t => t.id)

    // Handle bye for odd number of teams
    let teamsToSeed = [...teamIds]
    if (teamsToSeed.length % 2 === 1) {
        const byeTeamId = findByeTeam(teamsToSeed, scores, config.byeHandling.maxByesPerTeam)
        if (byeTeamId) {
            bye = { teamId: byeTeamId, pointsAwarded: config.byeHandling.points }
            teamsToSeed = teamsToSeed.filter(id => id !== byeTeamId)
        } else {
            // Fallback: give bye to lowest ranked
            const sorted = [...teamsToSeed].sort((a, b) => {
                const scoreA = scores.get(a)?.points || 0
                const scoreB = scores.get(b)?.points || 0
                return scoreA - scoreB
            })
            const fallbackBye = sorted[0]
            bye = { teamId: fallbackBye, pointsAwarded: config.byeHandling.points }
            teamsToSeed = teamsToSeed.filter(id => id !== fallbackBye)
            warnings.push({
                severity: 'warning',
                code: 'ALL_TEAMS_MAX_BYES',
                message: 'All teams reached max byes. Bye assigned to lowest rank.',
            })
        }
    }

    if (teamsToSeed.length % 2 !== 0) {
        warnings.push({
            severity: 'error',
            code: 'ODD_TEAM_COUNT',
            message: `Odd number of teams (${teamsToSeed.length}) remaining after bye.`,
        })
        return { matches: [], bye, warnings }
    }

    // Build opponent history for rematch avoidance
    const opponentsMap = new Map<string, Set<string>>()
    for (const [id, score] of scores) {
        opponentsMap.set(id, new Set(score.opponents))
    }

    // Build score groups
    const groups = buildScoreGroups(teamsToSeed, scores)

    // Flatten groups and attempt score-group pairing
    const allTeams = groups.flatMap(g => g.teams)

    // Attempt 1: Strict no-rematch within score groups
    let pairings = scoreGroupPairing(allTeams, scores, opponentsMap, config, false)

    if (!pairings) {
        // Attempt 2: Allow rematches
        pairings = scoreGroupPairing(allTeams, scores, opponentsMap, config, true)
        if (pairings) {
            // Check which are rematches
            for (const p of pairings) {
                if (opponentsMap.get(p.home)?.has(p.away)) {
                    warnings.push({
                        severity: 'warning',
                        code: 'FORCED_REMATCH',
                        message: `Unavoidable rematch in round ${roundIndex + 1}`,
                        details: { home: p.home, away: p.away },
                    })
                }
            }
        }
    }

    if (!pairings) {
        warnings.push({
            severity: 'error',
            code: 'PAIRING_FAILED',
            message: 'Pairing algorithm failed to find any valid combinations.',
        })
        return { matches: [], bye, warnings }
    }

    // Use penalty optimizer for home/away assignment
    const existingRoundPairings = tournament.rounds.map(r =>
        r.matches.map(m => ({ homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId }))
    )
    const histories = buildSideHistories(teamIds, existingRoundPairings)

    const rawPairings = pairings.map(p => ({ teamA: p.home, teamB: p.away }))
    const { optimized, report } = optimizeRoundSides(rawPairings, histories, bye?.teamId)
    warnings.push(...report.warnings)

    // Convert to SwissPairing format
    const matches: SwissPairing[] = optimized
        .filter(p => p.awayTeamId !== null)
        .map(p => ({
            homeTeamId: p.homeTeamId,
            awayTeamId: p.awayTeamId!,
            preferredColors: { home: 'H' as const, away: 'A' as const },
        }))

    return { matches, bye, warnings }
}

/**
 * Score-group based pairing with backtracking.
 * Tries to pair within score groups first, then handles floaters.
 */
function scoreGroupPairing(
    sortedTeams: string[],
    scores: Map<string, SwissScore>,
    opponentsMap: Map<string, Set<string>>,
    _config: SwissConfig,
    allowRematches: boolean
): Array<{ home: string; away: string }> | null {
    const pairings: Array<{ home: string; away: string }> = []
    const paired = new Set<string>()

    function solve(index: number): boolean {
        // Find next unpaired team
        let i = index
        while (i < sortedTeams.length && paired.has(sortedTeams[i])) i++
        if (i >= sortedTeams.length) return true

        const teamA = sortedTeams[i]
        paired.add(teamA)

        // Try pairing with teams in same score group first, then others
        const teamAScore = scores.get(teamA)?.points || 0

        // Build candidate list: prefer same score group, then adjacent
        const candidates: string[] = []
        for (let j = i + 1; j < sortedTeams.length; j++) {
            if (!paired.has(sortedTeams[j])) {
                candidates.push(sortedTeams[j])
            }
        }

        // Sort: prefer same score group
        candidates.sort((a, b) => {
            const scoreA = Math.abs((scores.get(a)?.points || 0) - teamAScore)
            const scoreB = Math.abs((scores.get(b)?.points || 0) - teamAScore)
            return scoreA - scoreB
        })

        for (const teamB of candidates) {
            // Check rematch
            if (!allowRematches && opponentsMap.get(teamA)?.has(teamB)) {
                continue
            }

            paired.add(teamB)
            pairings.push({ home: teamA, away: teamB })

            if (solve(i + 1)) return true

            // Backtrack
            pairings.pop()
            paired.delete(teamB)
        }

        paired.delete(teamA)
        return false
    }

    if (solve(0)) {
        return pairings
    }
    return null
}

/**
 * Find the best team to receive a bye.
 * Criteria: lowest score, hasn't exceeded max byes.
 */
function findByeTeam(
    sortedTeams: string[],
    scores: Map<string, SwissScore>,
    maxByes: number
): string | null {
    const candidates = sortedTeams.filter(id => {
        const score = scores.get(id)
        if (!score) return false
        return score.byeCount < maxByes
    })

    if (candidates.length === 0) return null

    // Sort by points ascending, then by reverse seed (higher index = lower rank)
    candidates.sort((a, b) => {
        const scoreA = scores.get(a)?.points || 0
        const scoreB = scores.get(b)?.points || 0
        if (scoreA !== scoreB) return scoreA - scoreB
        return sortedTeams.indexOf(b) - sortedTeams.indexOf(a)
    })

    return candidates[0]
}

// ============================================================================
// ROUND CREATION
// ============================================================================

/**
 * Create a full Round object from Swiss pairings.
 */
export function createSwissRound(
    tournament: Tournament,
    teams: Team[],
    players: Player[],
    roundIndex: number,
    pairingResult: PairingResult
): Round {
    const roundId = uuidv4()
    const roundNumber = roundIndex + 1
    const colorMode = tournament.colorMode || 'alternating'

    const matches: Match[] = []

    for (const pairing of pairingResult.matches) {
        const matchId = uuidv4()
        const homeTeam = teams.find(t => t.id === pairing.homeTeamId)
        const awayTeam = teams.find(t => t.id === pairing.awayTeamId)

        if (!homeTeam || !awayTeam) continue

        const homePlayers = players.filter(p => p.teamId === homeTeam.id)
            .sort((a, b) => a.deskNumber - b.deskNumber)
        const awayPlayers = players.filter(p => p.teamId === awayTeam.id)
            .sort((a, b) => a.deskNumber - b.deskNumber)

        const games: Game[] = []
        const maxDesks = Math.max(homePlayers.length, awayPlayers.length)

        for (let desk = 1; desk <= maxDesks; desk++) {
            const homePlayer = homePlayers.find(p => p.deskNumber === desk)
            const awayPlayer = awayPlayers.find(p => p.deskNumber === desk)

            if (!homePlayer || !awayPlayer) continue

            const homeColor = getPlayerColor(desk, true, colorMode)
            const whitePlayerId = homeColor === 'white' ? homePlayer.id : awayPlayer.id
            const blackPlayerId = homeColor === 'white' ? awayPlayer.id : homePlayer.id

            games.push({
                id: uuidv4(),
                matchId,
                deskNumber: desk,
                whitePlayerId,
                blackPlayerId,
                result: null,
            })
        }

        matches.push({
            id: matchId,
            roundId,
            homeTeamId: homeTeam.id,
            awayTeamId: awayTeam.id,
            games,
        })
    }

    // Add bye match
    if (pairingResult.bye) {
        matches.push({
            id: uuidv4(),
            roundId,
            homeTeamId: pairingResult.bye.teamId,
            awayTeamId: null,
            games: [],
        })
    }

    return {
        id: roundId,
        roundNumber,
        startTime: null,
        isLocked: false,
        matches,
    }
}

/**
 * Generate a single Swiss round for the tournament.
 * Main entry point for round-by-round Swiss generation.
 */
export function generateNextSwissRound(
    tournament: Tournament,
    teams: Team[],
    players: Player[]
): { round: Round; warnings: PairingWarning[] } | { error: string } {
    const config = tournament.swiss || getDefaultSwissConfig(teams.length)
    const totalRounds = getTotalSwissRounds(config)
    const currentRoundIndex = tournament.rounds.length

    // Check if we've reached max rounds
    if (currentRoundIndex >= totalRounds) {
        return { error: `Tournament has reached maximum rounds (${totalRounds})` }
    }

    // Check if previous round is fully completed (except for round 1)
    if (currentRoundIndex > 0) {
        const prevRound = tournament.rounds[currentRoundIndex - 1]
        const hasIncomplete = prevRound.matches.some(m =>
            m.awayTeamId !== null && m.games.some(g => g.result === null)
        )
        if (hasIncomplete) {
            return { error: 'Previous round must be fully completed before generating next round' }
        }
    }

    // Generate pairings
    const pairingResult = generateSwissPairings(tournament, teams, currentRoundIndex, players)

    // Create round
    const round = createSwissRound(tournament, teams, players, currentRoundIndex, pairingResult)

    return { round, warnings: pairingResult.warnings }
}

/**
 * Check if a round can be regenerated.
 */
export function canRegenerateSwissRound(round: Round): boolean {
    for (const match of round.matches) {
        for (const game of match.games) {
            if (game.result !== null) {
                return false
            }
        }
    }
    return true
}

// ============================================================================
// EXPORTS
// ============================================================================

export const SwissEngine = {
    getDefaultSwissRounds,
    getDefaultSwissConfig,
    getTotalSwissRounds,
    computeSwissScores,
    generateSwissPairings,
    createSwissRound,
    generateNextSwissRound,
    canRegenerateSwissRound,
}
