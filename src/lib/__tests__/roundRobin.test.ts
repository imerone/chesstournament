// ============================================================================
// ROUND ROBIN ENGINE — Test Suite
// ============================================================================
// Tests invariants for N=2..16, single and double cycles.
// Validates: round counts, pairing completeness, BYE fairness,
// no duplicate teams per round, and home/away streak limits.
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
    generateCirclePairings,
    generateRRPairings,
    generateRounds,
    validateRRInvariants,
    validateHomeAwayAlternation,
} from '../roundRobin'
import type { Team, Player } from '../../types'

// ============================================================================
// HELPERS
// ============================================================================

function makeTeams(n: number): Team[] {
    return Array.from({ length: n }, (_, i) => ({
        id: `team-${i + 1}`,
        name: `Team ${i + 1}`,
        code: `T${i + 1}`,
        createdAt: new Date().toISOString(),
    }))
}

function makePlayers(teams: Team[], desksPerTeam: number = 2): Player[] {
    const players: Player[] = []
    for (const team of teams) {
        for (let d = 1; d <= desksPerTeam; d++) {
            players.push({
                id: `player-${team.id}-d${d}`,
                name: `Player ${team.code}-${d}`,
                teamId: team.id,
                deskNumber: d,
                createdAt: new Date().toISOString(),
            })
        }
    }
    return players
}

// ============================================================================
// CIRCLE PAIRING TESTS
// ============================================================================

describe('generateCirclePairings', () => {
    it('returns empty for fewer than 2 teams', () => {
        expect(generateCirclePairings([])).toHaveLength(0)
        expect(generateCirclePairings(['a'])).toHaveLength(0)
    })

    it('generates N-1 rounds for even N', () => {
        for (const n of [2, 4, 6, 8, 16]) {
            const ids = Array.from({ length: n }, (_, i) => `t${i}`)
            const rounds = generateCirclePairings(ids)
            expect(rounds).toHaveLength(n - 1)
        }
    })

    it('generates N rounds for odd N', () => {
        for (const n of [3, 5, 7, 9, 15]) {
            const ids = Array.from({ length: n }, (_, i) => `t${i}`)
            const rounds = generateCirclePairings(ids)
            expect(rounds).toHaveLength(n)
        }
    })

    it('assigns exactly one BYE per round for odd N', () => {
        const ids = ['a', 'b', 'c', 'd', 'e']
        const rounds = generateCirclePairings(ids)

        for (const round of rounds) {
            expect(round.byeTeamId).toBeDefined()
            expect(ids).toContain(round.byeTeamId)
        }
    })

    it('distributes BYEs equally for odd N', () => {
        const ids = Array.from({ length: 7 }, (_, i) => `t${i}`)
        const rounds = generateCirclePairings(ids)
        const byeCounts = new Map<string, number>()

        for (const round of rounds) {
            if (round.byeTeamId) {
                byeCounts.set(round.byeTeamId, (byeCounts.get(round.byeTeamId) || 0) + 1)
            }
        }

        // Each team should have exactly 1 bye in a single cycle of 7 teams
        for (const id of ids) {
            expect(byeCounts.get(id) || 0).toBe(1)
        }
    })

    it('never has BYEs for even N', () => {
        const ids = Array.from({ length: 8 }, (_, i) => `t${i}`)
        const rounds = generateCirclePairings(ids)

        for (const round of rounds) {
            expect(round.byeTeamId).toBeUndefined()
        }
    })
})

// ============================================================================
// ROUND ROBIN PAIRING OPTIMIZATION TESTS
// ============================================================================

describe('generateRRPairings', () => {
    it('produces valid pairings for N=4 single cycle', () => {
        const ids = ['a', 'b', 'c', 'd']
        const { rounds } = generateRRPairings(ids, 1)

        expect(rounds).toHaveLength(3) // 4-1 = 3

        const pairSet = new Set<string>()
        for (const round of rounds) {
            for (const p of round.pairings) {
                if (p.awayTeamId) {
                    pairSet.add([p.homeTeamId, p.awayTeamId].sort().join(':'))
                }
            }
        }

        // C(4,2) = 6 unique pairs
        expect(pairSet.size).toBe(6)
    })

    it('doubles round count for 2 cycles', () => {
        const ids = ['a', 'b', 'c', 'd']
        const { rounds } = generateRRPairings(ids, 2)
        expect(rounds).toHaveLength(6) // (4-1)*2 = 6
    })

    it('cycle 2 has swapped home/away compared to cycle 1', () => {
        const ids = ['a', 'b', 'c', 'd']
        const { rounds } = generateRRPairings(ids, 2)
        const cycle1 = rounds.slice(0, 3)
        const cycle2 = rounds.slice(3, 6)

        for (let i = 0; i < cycle1.length; i++) {
            for (let j = 0; j < cycle1[i].pairings.length; j++) {
                const p1 = cycle1[i].pairings[j]
                const p2 = cycle2[i].pairings[j]

                if (p1.awayTeamId && p2.awayTeamId) {
                    // Home/away should be swapped
                    expect(p2.homeTeamId).toBe(p1.awayTeamId)
                    expect(p2.awayTeamId).toBe(p1.homeTeamId)
                }
            }
        }
    })
})

// ============================================================================
// FULL ROUND GENERATION TESTS (Round/Match/Game objects)
// ============================================================================

describe('generateRounds', () => {
    const testCases = [2, 3, 4, 5, 6, 8, 16]

    for (const n of testCases) {
        describe(`N=${n} teams`, () => {
            const teams = makeTeams(n)
            const players = makePlayers(teams)
            const teamIds = teams.map(t => t.id)

            it('single cycle: passes all RR invariants', () => {
                const rounds = generateRounds(teams, players, 'alternating', 1)
                const validation = validateRRInvariants(rounds, teamIds, 1)
                expect(validation.errors).toEqual([])
                expect(validation.valid).toBe(true)
            })

            it('double cycle: passes all RR invariants', () => {
                const rounds = generateRounds(teams, players, 'alternating', 2)
                const validation = validateRRInvariants(rounds, teamIds, 2)
                expect(validation.errors).toEqual([])
                expect(validation.valid).toBe(true)
            })

            it('single cycle: no home/away streak > 2', () => {
                const rounds = generateRounds(teams, players, 'alternating', 1)
                const validation = validateHomeAwayAlternation(rounds, teams)

                if (n >= 4) {
                    // With 4+ teams, optimizer should prevent 3-streaks
                    expect(validation.errors).toEqual([])
                }
                // For N=2,3 the algorithm may have legitimate constraints
            })

            it('creates correct number of games per match', () => {
                const rounds = generateRounds(teams, players, 'alternating', 1)

                for (const round of rounds) {
                    for (const match of round.matches) {
                        if (match.awayTeamId === null) {
                            // BYE: no games
                            expect(match.games).toHaveLength(0)
                        } else {
                            // Regular: 2 games (2 desks per team)
                            expect(match.games).toHaveLength(2)
                        }
                    }
                }
            })
        })
    }
})

// ============================================================================
// INVARIANT VALIDATION TESTS
// ============================================================================

describe('validateRRInvariants', () => {
    it('detects wrong round count', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const rounds = generateRounds(teams, players, 'alternating', 1)
        // Remove one round
        const truncated = rounds.slice(0, -1)
        const validation = validateRRInvariants(truncated, teams.map(t => t.id), 1)
        expect(validation.valid).toBe(false)
        expect(validation.errors.some(e => e.includes('Expected'))).toBe(true)
    })

    it('accepts valid rounds', () => {
        const teams = makeTeams(6)
        const players = makePlayers(teams)
        const rounds = generateRounds(teams, players)
        const validation = validateRRInvariants(rounds, teams.map(t => t.id))
        expect(validation.valid).toBe(true)
    })
})

// ============================================================================
// BYE HANDLING TESTS (odd team counts)
// ============================================================================

describe('BYE handling', () => {
    const oddCounts = [3, 5, 7, 9]

    for (const n of oddCounts) {
        it(`N=${n}: each team gets exactly 1 BYE per cycle`, () => {
            const teams = makeTeams(n)
            const players = makePlayers(teams)
            const rounds = generateRounds(teams, players, 'alternating', 1)

            const byeCount = new Map<string, number>()
            for (const round of rounds) {
                for (const match of round.matches) {
                    if (match.awayTeamId === null) {
                        byeCount.set(match.homeTeamId, (byeCount.get(match.homeTeamId) || 0) + 1)
                    }
                }
            }

            for (const team of teams) {
                expect(byeCount.get(team.id) || 0).toBe(1)
            }
        })

        it(`N=${n}: each team gets exactly 2 BYEs per double cycle`, () => {
            const teams = makeTeams(n)
            const players = makePlayers(teams)
            const rounds = generateRounds(teams, players, 'alternating', 2)

            const byeCount = new Map<string, number>()
            for (const round of rounds) {
                for (const match of round.matches) {
                    if (match.awayTeamId === null) {
                        byeCount.set(match.homeTeamId, (byeCount.get(match.homeTeamId) || 0) + 1)
                    }
                }
            }

            for (const team of teams) {
                expect(byeCount.get(team.id) || 0).toBe(2)
            }
        })
    }
})
