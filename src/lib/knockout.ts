// ============================================================================
// KNOCKOUT (ELIMINATION) PAIRING ENGINE
// ============================================================================
// Supports:
// - Single Elimination (SE): standard bracket, byes for non-power-of-2
// - Double Elimination (DE): winners + losers brackets, grand final, bracket reset
// - Seeding: by team order or random (deterministic)
// - Bracket advancement: winner of match populates next-round slot
// ============================================================================

import { v4 as uuidv4 } from 'uuid'
import type {
    Team,
    Player,
    Round,
    Match,
    Game,
    KnockoutConfig,
    BracketData,
    BracketSlot,
    PairingWarning,
} from '../types'
import { getPlayerColor } from './roundRobin'

// ============================================================================
// DEFAULTS
// ============================================================================

export function getDefaultKnockoutConfig(): KnockoutConfig {
    return {
        doubleElim: false,
        bracketReset: false,
        seeding: 'order',
    }
}

// ============================================================================
// SEEDING
// ============================================================================

/**
 * Deterministic pseudo-random number generator (simple LCG).
 * Returns a function that generates random numbers in [0, 1).
 */
function seededRandom(seed: number): () => number {
    let state = seed
    return () => {
        state = (state * 1664525 + 1013904223) & 0xffffffff
        return (state >>> 0) / 0x100000000
    }
}

/**
 * Seed teams according to config.
 * Returns ordered team IDs for bracket placement.
 */
export function seedTeams(
    teamIds: string[],
    teams: Team[],
    config: KnockoutConfig
): string[] {
    if (config.seeding === 'random') {
        const rng = seededRandom(config.seed || Date.now())
        const shuffled = [...teamIds]
        // Fisher-Yates shuffle
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
        }
        return shuffled
    }

    // 'order' seeding: sort by team rating (if available), then by original order
    const sorted = [...teamIds].sort((a, b) => {
        const teamA = teams.find(t => t.id === a)
        const teamB = teams.find(t => t.id === b)
        const ratingA = teamA?.rating ?? Infinity
        const ratingB = teamB?.rating ?? Infinity
        if (ratingA !== ratingB) return ratingB - ratingA // Higher rating = higher seed
        return teamIds.indexOf(a) - teamIds.indexOf(b)
    })
    return sorted
}

// ============================================================================
// BRACKET STRUCTURE
// ============================================================================

/**
 * Get the next power of 2 >= n.
 */
function nextPowerOf2(n: number): number {
    let p = 1
    while (p < n) p *= 2
    return p
}

/**
 * Generate standard bracket seeding positions.
 * Higher seeds play lower seeds. Byes go to higher seeds.
 *
 * For 8-team bracket: [1,8,4,5,2,7,3,6]
 * This ensures top seeds are on opposite sides of the bracket.
 */
function generateBracketOrder(size: number): number[] {
    if (size === 1) return [0]
    if (size === 2) return [0, 1]

    const result: number[] = [0, 1]

    while (result.length < size) {
        const newResult: number[] = []
        const n = result.length
        for (const r of result) {
            newResult.push(r)
            newResult.push(2 * n - 1 - r)
        }
        Object.assign(result, [])
        result.length = 0
        result.push(...newResult)
    }

    return result
}

// ============================================================================
// SINGLE ELIMINATION
// ============================================================================

/**
 * Generate a Single Elimination bracket.
 *
 * @param teams - Participating teams
 * @param players - All players
 * @param config - Knockout configuration
 * @returns Rounds and bracket data for the tournament
 */
export function generateSingleElimBracket(
    teams: Team[],
    players: Player[],
    config: KnockoutConfig,
    colorMode: 'alternating' | 'fixed' = 'alternating'
): {
    rounds: Round[]
    bracketData: BracketData
    warnings: PairingWarning[]
} {
    const warnings: PairingWarning[] = []
    const teamIds = teams.map(t => t.id)
    const seeded = seedTeams(teamIds, teams, config)
    const bracketSize = nextPowerOf2(seeded.length)
    const numRounds = Math.log2(bracketSize)
    const numByes = bracketSize - seeded.length

    if (numByes > 0) {
        warnings.push({
            severity: 'info',
            code: 'BRACKET_BYES',
            message: `${numByes} bye(s) in first round for ${seeded.length}-team bracket`,
        })
    }

    // Generate bracket positions
    const bracketOrder = generateBracketOrder(bracketSize)

    // Fill bracket: real teams + null placeholders (byes)
    const bracketTeams: (string | null)[] = new Array(bracketSize).fill(null)
    for (let i = 0; i < seeded.length; i++) {
        bracketTeams[bracketOrder[i]] = seeded[i]
    }

    const slots: BracketSlot[] = []
    const rounds: Round[] = []
    const allMatches: Match[] = []

    // Generate first round matches
    const firstRoundMatches: Match[] = []
    const firstRoundId = uuidv4()

    for (let i = 0; i < bracketSize; i += 2) {
        const teamA = bracketTeams[i]
        const teamB = bracketTeams[i + 1]

        const matchId = uuidv4()

        if (teamA === null && teamB === null) {
            // Both byes — shouldn't happen with proper seeding
            continue
        }

        if (teamA === null) {
            // teamB gets a bye (auto-advance)
            const match: Match = {
                id: matchId,
                roundId: firstRoundId,
                homeTeamId: teamB!,
                awayTeamId: null,
                games: [],
                bracketStage: 'winners',
                bracketPosition: i / 2,
            }
            firstRoundMatches.push(match)
        } else if (teamB === null) {
            // teamA gets a bye (auto-advance)
            const match: Match = {
                id: matchId,
                roundId: firstRoundId,
                homeTeamId: teamA,
                awayTeamId: null,
                games: [],
                bracketStage: 'winners',
                bracketPosition: i / 2,
            }
            firstRoundMatches.push(match)
        } else {
            // Real match
            const games = createGamesForMatch(matchId, teamA, teamB, players, colorMode)
            const match: Match = {
                id: matchId,
                roundId: firstRoundId,
                homeTeamId: teamA,
                awayTeamId: teamB,
                games,
                bracketStage: 'winners',
                bracketPosition: i / 2,
            }
            firstRoundMatches.push(match)
        }
    }

    rounds.push({
        id: firstRoundId,
        roundNumber: 1,
        startTime: null,
        isLocked: false,
        matches: firstRoundMatches,
        bracketStage: 'winners',
    })
    allMatches.push(...firstRoundMatches)

    // Generate subsequent rounds with placeholder matches
    let prevRoundMatches = firstRoundMatches
    for (let roundNum = 2; roundNum <= numRounds; roundNum++) {
        const roundId = uuidv4()
        const roundMatches: Match[] = []

        for (let i = 0; i < prevRoundMatches.length; i += 2) {
            const matchId = uuidv4()

            // Figure out who advances from previous round
            const sourceA = prevRoundMatches[i]
            const sourceB = prevRoundMatches[i + 1]

            // Auto-advance byes
            let homeTeam: string | null = null
            let awayTeam: string | null = null

            if (sourceA && sourceA.awayTeamId === null) {
                // Bye match - auto-advance
                homeTeam = sourceA.homeTeamId
            }
            if (sourceB && sourceB.awayTeamId === null) {
                awayTeam = sourceB.homeTeamId
            }

            // Create advancement slots for non-bye matches
            if (sourceA && sourceA.awayTeamId !== null) {
                slots.push({
                    matchId,
                    sourceMatchId: sourceA.id,
                    side: 'home',
                })
            }
            if (sourceB && sourceB.awayTeamId !== null) {
                slots.push({
                    matchId,
                    sourceMatchId: sourceB.id,
                    side: 'away',
                })
            }

            const games = (homeTeam && awayTeam)
                ? createGamesForMatch(matchId, homeTeam, awayTeam, players, colorMode)
                : []

            const match: Match = {
                id: matchId,
                roundId,
                homeTeamId: homeTeam || '_pending',
                awayTeamId: awayTeam,
                games,
                bracketStage: 'winners',
                bracketPosition: i / 2,
                sourceMatchIds: [
                    sourceA?.id,
                    sourceB?.id,
                ].filter(Boolean) as string[],
            }
            roundMatches.push(match)
        }

        rounds.push({
            id: roundId,
            roundNumber: roundNum,
            startTime: null,
            isLocked: false,
            matches: roundMatches,
            bracketStage: 'winners',
        })
        allMatches.push(...roundMatches)
        prevRoundMatches = roundMatches
    }

    const bracketData: BracketData = {
        type: 'single',
        slots,
        winnersRoundCount: numRounds,
        losersRoundCount: 0,
        eliminatedTeams: [],
    }

    return { rounds, bracketData, warnings }
}

// ============================================================================
// DOUBLE ELIMINATION
// ============================================================================

/**
 * Generate a Double Elimination bracket.
 * Winners bracket + Losers bracket + Grand Final (+ optional bracket reset).
 */
export function generateDoubleElimBracket(
    teams: Team[],
    players: Player[],
    config: KnockoutConfig,
    colorMode: 'alternating' | 'fixed' = 'alternating'
): {
    rounds: Round[]
    bracketData: BracketData
    warnings: PairingWarning[]
} {
    // Start with a single elimination bracket for the winners side
    const { rounds: winnersRounds, bracketData: seBracket, warnings } =
        generateSingleElimBracket(teams, players, config, colorMode)

    const slots: BracketSlot[] = [...seBracket.slots]
    const numWinnersRounds = seBracket.winnersRoundCount

    // Losers bracket: approximately 2 * (numWinnersRounds - 1) rounds
    // Teams drop to losers bracket when they lose in winners bracket
    // For now, we create placeholder rounds
    const losersRoundCount = Math.max(1, (numWinnersRounds - 1) * 2)

    const losersRounds: Round[] = []
    for (let i = 0; i < losersRoundCount; i++) {
        const roundId = uuidv4()
        losersRounds.push({
            id: roundId,
            roundNumber: winnersRounds.length + i + 1,
            startTime: null,
            isLocked: false,
            matches: [], // Will be populated as losers drop down
            bracketStage: 'losers',
        })
    }

    // Grand Final
    const grandFinalRoundId = uuidv4()
    const grandFinalMatchId = uuidv4()
    const grandFinalRound: Round = {
        id: grandFinalRoundId,
        roundNumber: winnersRounds.length + losersRoundCount + 1,
        startTime: null,
        isLocked: false,
        matches: [{
            id: grandFinalMatchId,
            roundId: grandFinalRoundId,
            homeTeamId: '_pending',
            awayTeamId: null,
            games: [],
            bracketStage: 'grand_final',
            bracketPosition: 0,
        }],
        bracketStage: 'grand_final',
    }

    // Optional bracket reset
    let resetMatchId: string | undefined
    const allRounds = [...winnersRounds, ...losersRounds, grandFinalRound]

    if (config.bracketReset) {
        const resetRoundId = uuidv4()
        resetMatchId = uuidv4()
        allRounds.push({
            id: resetRoundId,
            roundNumber: allRounds.length + 1,
            startTime: null,
            isLocked: false,
            matches: [{
                id: resetMatchId,
                roundId: resetRoundId,
                homeTeamId: '_pending',
                awayTeamId: null,
                games: [],
                bracketStage: 'reset',
                bracketPosition: 0,
            }],
            bracketStage: 'reset',
        })
    }

    const bracketData: BracketData = {
        type: 'double',
        slots,
        winnersRoundCount: numWinnersRounds,
        losersRoundCount,
        grandFinalMatchId,
        resetMatchId,
        eliminatedTeams: [],
    }

    return { rounds: allRounds, bracketData, warnings }
}

// ============================================================================
// BRACKET ADVANCEMENT
// ============================================================================

/**
 * Resolve bracket advancement after a match result is entered.
 * Populates the winner into the next match slot.
 *
 * @param rounds - Current tournament rounds
 * @param bracketData - Current bracket state
 * @param matchId - The match that was just completed
 * @param winnerId - The winning team's ID
 * @param loserId - The losing team's ID
 * @param players - All players (for creating games)
 * @param colorMode - Color assignment mode
 * @returns Updated rounds and bracket data
 */
export function resolveBracketAdvancement(
    rounds: Round[],
    bracketData: BracketData,
    matchId: string,
    winnerId: string,
    loserId: string,
    players: Player[],
    colorMode: 'alternating' | 'fixed' = 'alternating'
): {
    rounds: Round[]
    bracketData: BracketData
    warnings: PairingWarning[]
} {
    const warnings: PairingWarning[] = []
    const updatedRounds = rounds.map(r => ({ ...r, matches: r.matches.map(m => ({ ...m })) }))
    const updatedBracket = { ...bracketData, eliminatedTeams: [...bracketData.eliminatedTeams] }

    // Find advancement slots for this match
    const targetSlots = updatedBracket.slots.filter(s => s.sourceMatchId === matchId)

    for (const slot of targetSlots) {
        // Find target match
        for (const round of updatedRounds) {
            const targetMatch = round.matches.find(m => m.id === slot.matchId)
            if (targetMatch) {
                if (slot.side === 'home') {
                    targetMatch.homeTeamId = winnerId
                } else {
                    targetMatch.awayTeamId = winnerId
                }

                // If both sides are now populated, create games
                if (targetMatch.homeTeamId && targetMatch.homeTeamId !== '_pending' &&
                    targetMatch.awayTeamId && targetMatch.awayTeamId !== '_pending') {
                    targetMatch.games = createGamesForMatch(
                        targetMatch.id,
                        targetMatch.homeTeamId,
                        targetMatch.awayTeamId,
                        players,
                        colorMode
                    )
                }
                break
            }
        }
    }

    // Track elimination (single elim = immediate, double elim = after 2 losses)
    if (bracketData.type === 'single') {
        updatedBracket.eliminatedTeams.push(loserId)
    }
    // For double elim, loserId drops to losers bracket (handled separately)

    return { rounds: updatedRounds, bracketData: updatedBracket, warnings }
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Create games for a knockout match between two teams.
 */
function createGamesForMatch(
    matchId: string,
    homeTeamId: string,
    awayTeamId: string,
    players: Player[],
    colorMode: 'alternating' | 'fixed'
): Game[] {
    const homePlayers = players.filter(p => p.teamId === homeTeamId)
        .sort((a, b) => a.deskNumber - b.deskNumber)
    const awayPlayers = players.filter(p => p.teamId === awayTeamId)
        .sort((a, b) => a.deskNumber - b.deskNumber)

    const games: Game[] = []
    const maxDesks = Math.max(
        homePlayers.length > 0 ? Math.max(...homePlayers.map(p => p.deskNumber)) : 0,
        awayPlayers.length > 0 ? Math.max(...awayPlayers.map(p => p.deskNumber)) : 0
    )

    for (let desk = 1; desk <= maxDesks; desk++) {
        const homePlayer = homePlayers.find(p => p.deskNumber === desk)
        const awayPlayer = awayPlayers.find(p => p.deskNumber === desk)

        if (!homePlayer || !awayPlayer) continue

        const homeColor = getPlayerColor(desk, true, colorMode)
        games.push({
            id: uuidv4(),
            matchId,
            deskNumber: desk,
            whitePlayerId: homeColor === 'white' ? homePlayer.id : awayPlayer.id,
            blackPlayerId: homeColor === 'white' ? awayPlayer.id : homePlayer.id,
            result: null,
        })
    }

    return games
}

/**
 * Get bracket round name (for display purposes).
 */
export function getBracketRoundName(roundNumber: number, totalRounds: number): string {
    const roundsFromEnd = totalRounds - roundNumber + 1
    switch (roundsFromEnd) {
        case 1: return 'Final'
        case 2: return 'Semifinal'
        case 3: return 'Quarterfinal'
        default: return `Round of ${Math.pow(2, roundsFromEnd)}`
    }
}

/**
 * Validate knockout tournament state.
 */
export function validateKnockoutState(
    rounds: Round[],
    _bracketData: BracketData,
    teamIds: string[]
): { valid: boolean; errors: string[] } {
    const errors: string[] = []

    // Check bracket size
    const expectedBracketSize = nextPowerOf2(teamIds.length)
    const firstRoundMatches = rounds[0]?.matches.length || 0

    if (firstRoundMatches > expectedBracketSize / 2) {
        errors.push(`Too many first-round matches: ${firstRoundMatches}, expected ≤ ${expectedBracketSize / 2}`)
    }

    // Check no team appears twice in the same round
    for (const round of rounds) {
        const seen = new Set<string>()
        for (const match of round.matches) {
            if (match.homeTeamId !== '_pending') {
                if (seen.has(match.homeTeamId)) {
                    errors.push(`Team ${match.homeTeamId} appears twice in round ${round.roundNumber}`)
                }
                seen.add(match.homeTeamId)
            }
            if (match.awayTeamId && match.awayTeamId !== '_pending') {
                if (seen.has(match.awayTeamId)) {
                    errors.push(`Team ${match.awayTeamId} appears twice in round ${round.roundNumber}`)
                }
                seen.add(match.awayTeamId)
            }
        }
    }

    return { valid: errors.length === 0, errors }
}

// ============================================================================
// EXPORTS
// ============================================================================

export const KnockoutEngine = {
    getDefaultKnockoutConfig,
    seedTeams,
    generateSingleElimBracket,
    generateDoubleElimBracket,
    resolveBracketAdvancement,
    getBracketRoundName,
    validateKnockoutState,
}
