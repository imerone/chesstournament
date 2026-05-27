// ============================================================================
// KNOCKOUT ENGINE — Test Suite
// ============================================================================
// Tests bracket structure, seeding, BYE handling, advancement,
// and validation for single and double elimination.
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
    generateSingleElimBracket,
    generateDoubleElimBracket,
    resolveBracketAdvancement,
    validateKnockoutState,
    getDefaultKnockoutConfig,
    seedTeams,
    getBracketRoundName,
} from '../knockout'
import type { Team, Player, KnockoutConfig } from '../../types'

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
// SEEDING TESTS
// ============================================================================

describe('seedTeams', () => {
    it('order seeding preserves team order when no ratings', () => {
        const teams = makeTeams(4)
        const config = getDefaultKnockoutConfig()
        const seeded = seedTeams(teams.map(t => t.id), teams, config)
        expect(seeded).toEqual(teams.map(t => t.id))
    })

    it('order seeding sorts by rating descending', () => {
        const teams = makeTeams(4).map((t, i) => ({
            ...t,
            rating: [1500, 1800, 1600, 1700][i],
        }))
        const config = getDefaultKnockoutConfig()
        const seeded = seedTeams(teams.map(t => t.id), teams, config)
        // 1800, 1700, 1600, 1500
        expect(seeded[0]).toBe('team-2') // rating 1800
        expect(seeded[1]).toBe('team-4') // rating 1700
    })

    it('random seeding is deterministic with same seed', () => {
        const teams = makeTeams(8)
        const config: KnockoutConfig = { ...getDefaultKnockoutConfig(), seeding: 'random', seed: 42 }
        const seeded1 = seedTeams(teams.map(t => t.id), teams, config)
        const seeded2 = seedTeams(teams.map(t => t.id), teams, config)
        expect(seeded1).toEqual(seeded2)
    })
})

// ============================================================================
// SINGLE ELIMINATION TESTS
// ============================================================================

describe('Single Elimination bracket', () => {
    const testCases = [4, 5, 6, 8, 16]

    for (const n of testCases) {
        describe(`N=${n} teams`, () => {
            const teams = makeTeams(n)
            const players = makePlayers(teams)
            const config = getDefaultKnockoutConfig()

            it('generates correct round count', () => {
                const { rounds } = generateSingleElimBracket(teams, players, config)
                const expectedRounds = Math.ceil(Math.log2(n))
                expect(rounds).toHaveLength(expectedRounds)
            })

            it('passes validation', () => {
                const { rounds, bracketData } = generateSingleElimBracket(teams, players, config)
                const teamIds = teams.map(t => t.id)
                const validation = validateKnockoutState(rounds, bracketData, teamIds)
                expect(validation.errors).toEqual([])
                expect(validation.valid).toBe(true)
            })

            it('no team appears twice in first round', () => {
                const { rounds } = generateSingleElimBracket(teams, players, config)
                const seen = new Set<string>()
                for (const match of rounds[0].matches) {
                    if (match.homeTeamId !== '_pending') {
                        expect(seen.has(match.homeTeamId)).toBe(false)
                        seen.add(match.homeTeamId)
                    }
                    if (match.awayTeamId && match.awayTeamId !== '_pending') {
                        expect(seen.has(match.awayTeamId)).toBe(false)
                        seen.add(match.awayTeamId)
                    }
                }
            })

            if (n !== 4 && n !== 8 && n !== 16) {
                it('generates BYE matches for non-power-of-2', () => {
                    const { rounds } = generateSingleElimBracket(teams, players, config)
                    const byeMatches = rounds[0].matches.filter(m => m.awayTeamId === null)
                    expect(byeMatches.length).toBeGreaterThan(0)
                })
            }

            it('creates games for real matches', () => {
                const { rounds } = generateSingleElimBracket(teams, players, config)
                for (const match of rounds[0].matches) {
                    if (match.awayTeamId !== null) {
                        expect(match.games.length).toBeGreaterThan(0)
                    }
                }
            })
        })
    }
})

// ============================================================================
// BRACKET ADVANCEMENT TESTS
// ============================================================================

describe('Bracket advancement', () => {
    it('populates winner into next round match', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const config = getDefaultKnockoutConfig()
        const { rounds, bracketData } = generateSingleElimBracket(teams, players, config)

        // Pick first match and simulate a winner
        const firstMatch = rounds[0].matches.find(m => m.awayTeamId !== null)!
        const winnerId = firstMatch.homeTeamId
        const loserId = firstMatch.awayTeamId!

        const result = resolveBracketAdvancement(
            rounds, bracketData, firstMatch.id, winnerId, loserId, players
        )

        // Winner should appear in the next round
        const nextRound = result.rounds[1]
        const nextMatches = nextRound.matches
        const hasWinner = nextMatches.some(m =>
            m.homeTeamId === winnerId || m.awayTeamId === winnerId
        )
        expect(hasWinner).toBe(true)
    })

    it('eliminates loser in single elim', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const config = getDefaultKnockoutConfig()
        const { rounds, bracketData } = generateSingleElimBracket(teams, players, config)

        const firstMatch = rounds[0].matches.find(m => m.awayTeamId !== null)!
        const winnerId = firstMatch.homeTeamId
        const loserId = firstMatch.awayTeamId!

        const result = resolveBracketAdvancement(
            rounds, bracketData, firstMatch.id, winnerId, loserId, players
        )

        expect(result.bracketData.eliminatedTeams).toContain(loserId)
    })
})

// ============================================================================
// DOUBLE ELIMINATION TESTS
// ============================================================================

describe('Double Elimination bracket', () => {
    it('generates more rounds than single elim', () => {
        const teams = makeTeams(8)
        const players = makePlayers(teams)
        const seConfig: KnockoutConfig = { ...getDefaultKnockoutConfig(), doubleElim: false }
        const deConfig: KnockoutConfig = { ...getDefaultKnockoutConfig(), doubleElim: true }

        const se = generateSingleElimBracket(teams, players, seConfig)
        const de = generateDoubleElimBracket(teams, players, deConfig)

        expect(de.rounds.length).toBeGreaterThan(se.rounds.length)
    })

    it('includes grand final match', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const config: KnockoutConfig = { ...getDefaultKnockoutConfig(), doubleElim: true }
        const { bracketData } = generateDoubleElimBracket(teams, players, config)

        expect(bracketData.grandFinalMatchId).toBeDefined()
        expect(bracketData.type).toBe('double')
    })

    it('includes reset match when bracketReset is enabled', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const config: KnockoutConfig = { ...getDefaultKnockoutConfig(), doubleElim: true, bracketReset: true }
        const { bracketData } = generateDoubleElimBracket(teams, players, config)

        expect(bracketData.resetMatchId).toBeDefined()
    })

    it('does not include reset match when bracketReset is disabled', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const config: KnockoutConfig = { ...getDefaultKnockoutConfig(), doubleElim: true, bracketReset: false }
        const { bracketData } = generateDoubleElimBracket(teams, players, config)

        expect(bracketData.resetMatchId).toBeUndefined()
    })
})

// ============================================================================
// ROUND NAMING
// ============================================================================

describe('getBracketRoundName', () => {
    it('names final rounds correctly', () => {
        expect(getBracketRoundName(4, 4)).toBe('Final')
        expect(getBracketRoundName(3, 4)).toBe('Semifinal')
        expect(getBracketRoundName(2, 4)).toBe('Quarterfinal')
        expect(getBracketRoundName(1, 4)).toBe('Round of 16')
    })
})
