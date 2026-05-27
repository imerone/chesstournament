// ============================================================================
// CUSTOM TOURNAMENT SYSTEM
// ============================================================================
// Allows manual round/pairing definition with validation.
// Users define who plays whom in each round.
// System validates and creates proper Round/Match/Game objects.
// ============================================================================

import { v4 as uuidv4 } from 'uuid'
import type {
    Team,
    Player,
    Round,
    Match,
    Game,
    RoundDefinition,
    PairingWarning,
} from '../types'
import { getPlayerColor } from './roundRobin'

// ============================================================================
// VALIDATION
// ============================================================================

/**
 * Validate custom round definitions.
 * Checks:
 * - No team plays twice in any round
 * - All referenced teams exist
 * - Warns on rematches across rounds
 */
export function validateCustomRounds(
    roundDefs: RoundDefinition[],
    teamIds: string[]
): { valid: boolean; warnings: PairingWarning[] } {
    const warnings: PairingWarning[] = []
    const teamSet = new Set(teamIds)
    const pairingHistory = new Map<string, number[]>() // "a:b" -> round numbers
    let hasError = false

    for (let ri = 0; ri < roundDefs.length; ri++) {
        const round = roundDefs[ri]
        const teamsInRound = new Set<string>()

        for (const pairing of round.pairings) {
            // Check home team exists
            if (!teamSet.has(pairing.homeTeamId)) {
                warnings.push({
                    severity: 'error',
                    code: 'UNKNOWN_TEAM',
                    message: `Round ${ri + 1}: Unknown team "${pairing.homeTeamId}"`,
                })
                hasError = true
            }

            // Check away team exists (if not BYE)
            if (pairing.awayTeamId !== null && !teamSet.has(pairing.awayTeamId)) {
                warnings.push({
                    severity: 'error',
                    code: 'UNKNOWN_TEAM',
                    message: `Round ${ri + 1}: Unknown team "${pairing.awayTeamId}"`,
                })
                hasError = true
            }

            // Check team doesn't play twice in same round
            if (teamsInRound.has(pairing.homeTeamId)) {
                warnings.push({
                    severity: 'error',
                    code: 'DUPLICATE_TEAM_IN_ROUND',
                    message: `Round ${ri + 1}: Team "${pairing.homeTeamId}" plays more than once`,
                })
                hasError = true
            }
            teamsInRound.add(pairing.homeTeamId)

            if (pairing.awayTeamId !== null) {
                if (teamsInRound.has(pairing.awayTeamId)) {
                    warnings.push({
                        severity: 'error',
                        code: 'DUPLICATE_TEAM_IN_ROUND',
                        message: `Round ${ri + 1}: Team "${pairing.awayTeamId}" plays more than once`,
                    })
                    hasError = true
                }
                teamsInRound.add(pairing.awayTeamId)

                // Track rematch history
                const key = [pairing.homeTeamId, pairing.awayTeamId].sort().join(':')
                if (!pairingHistory.has(key)) {
                    pairingHistory.set(key, [])
                }
                pairingHistory.get(key)!.push(ri + 1)
            }
        }
    }

    // Check for rematches
    for (const [key, rounds] of pairingHistory) {
        if (rounds.length > 1) {
            const [a, b] = key.split(':')
            warnings.push({
                severity: 'warning',
                code: 'REMATCH_DETECTED',
                message: `Teams "${a}" and "${b}" meet in rounds ${rounds.join(', ')}`,
                details: { teamA: a, teamB: b, rounds },
            })
        }
    }

    return { valid: !hasError, warnings }
}

// ============================================================================
// ROUND CREATION
// ============================================================================

/**
 * Create Round objects from custom round definitions.
 */
export function createCustomRounds(
    roundDefs: RoundDefinition[],
    teams: Team[],
    players: Player[],
    colorMode: 'alternating' | 'fixed' = 'alternating'
): { rounds: Round[]; warnings: PairingWarning[] } {
    const teamIds = teams.map(t => t.id)
    const validation = validateCustomRounds(roundDefs, teamIds)

    if (!validation.valid) {
        return { rounds: [], warnings: validation.warnings }
    }

    const rounds: Round[] = roundDefs.map((def, index) => {
        const roundId = uuidv4()
        const matches: Match[] = def.pairings.map(pairing => {
            const matchId = uuidv4()

            // BYE match
            if (pairing.awayTeamId === null) {
                return {
                    id: matchId,
                    roundId,
                    homeTeamId: pairing.homeTeamId,
                    awayTeamId: null,
                    games: [],
                }
            }

            // Regular match
            const homePlayers = players
                .filter(p => p.teamId === pairing.homeTeamId)
                .sort((a, b) => a.deskNumber - b.deskNumber)
            const awayPlayers = players
                .filter(p => p.teamId === pairing.awayTeamId!)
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

            return {
                id: matchId,
                roundId,
                homeTeamId: pairing.homeTeamId,
                awayTeamId: pairing.awayTeamId,
                games,
            }
        })

        return {
            id: roundId,
            roundNumber: index + 1,
            startTime: null,
            isLocked: false,
            matches,
        }
    })

    return { rounds, warnings: validation.warnings }
}

// ============================================================================
// EXPORTS
// ============================================================================

export const CustomEngine = {
    validateCustomRounds,
    createCustomRounds,
}
