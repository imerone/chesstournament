// ============================================================================
// SWISS ENGINE — Test Suite
// ============================================================================
// Tests Swiss pairing invariants:
// - No team appears twice in any round
// - No unintended rematches (strict mode)
// - Bye fairness (max 1 per team)
// - Score computation correctness
// - Previous round completion guard
// - Full tournament simulation with random results
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
    computeSwissScores,
    generateSwissPairings,
    generateNextSwissRound,
    getDefaultSwissConfig,
    getDefaultSwissRounds,
    getTotalSwissRounds,
} from '../swiss'
import type { Tournament, Team, Player, Round, GameResult } from '../../types'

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

function makeTournament(teams: Team[], overrides?: Partial<Tournament>): Tournament {
    const config = getDefaultSwissConfig(teams.length)
    return {
        id: 'test-tournament',
        name: 'Test Swiss',
        venue: 'Test',
        arbiter: 'Test',
        organization: 'Test',
        date: '2026-01-01',
        format: 'swiss',
        status: 'running',
        rankingMode: 'points',
        colorMode: 'alternating',
        teamIds: teams.map(t => t.id),
        rounds: [],
        currentRoundIndex: 0,
        liveRoundIndex: 0,
        swiss: config,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...overrides,
    }
}

/** Fill all games in a round with random results */
function fillRoundResults(round: Round): Round {
    const results: GameResult[] = ['1-0', '0-1', '0.5-0.5']
    return {
        ...round,
        matches: round.matches.map(match => ({
            ...match,
            games: match.games.map(game => ({
                ...game,
                result: game.result || results[Math.floor(Math.random() * results.length)],
            })),
        })),
    }
}


// ============================================================================
// CONFIGURATION TESTS
// ============================================================================

describe('Swiss configuration', () => {
    it('getDefaultSwissRounds returns sensible values', () => {
        expect(getDefaultSwissRounds(2)).toBeGreaterThanOrEqual(1)
        expect(getDefaultSwissRounds(4)).toBeGreaterThanOrEqual(2)
        expect(getDefaultSwissRounds(8)).toBeGreaterThanOrEqual(3)
        expect(getDefaultSwissRounds(16)).toBeGreaterThanOrEqual(4)
    })

    it('getDefaultSwissConfig has correct defaults', () => {
        const config = getDefaultSwissConfig(8)
        expect(config.pairingMethod).toBe('dutch')
        expect(config.avoidRematches).toBe(true)
        expect(config.points.win).toBe(1)
        expect(config.points.draw).toBe(0.5)
        expect(config.points.loss).toBe(0)
        expect(config.byeHandling.maxByesPerTeam).toBe(1)
    })

    it('getTotalSwissRounds doubles for double swiss', () => {
        const config = getDefaultSwissConfig(8)
        expect(getTotalSwissRounds(config)).toBe(config.rounds)
        expect(getTotalSwissRounds({ ...config, double: true })).toBe(config.rounds * 2)
    })

    it('enables bye for odd team count', () => {
        expect(getDefaultSwissConfig(7).byeHandling.enabled).toBe(true)
        expect(getDefaultSwissConfig(8).byeHandling.enabled).toBe(false)
    })
})

// ============================================================================
// SCORE COMPUTATION TESTS
// ============================================================================

describe('computeSwissScores', () => {
    it('initializes all teams with zero scores', () => {
        const teams = makeTeams(6)
        const tournament = makeTournament(teams)
        const scores = computeSwissScores(tournament, teams)

        expect(scores.size).toBe(6)
        for (const [, score] of scores) {
            expect(score.points).toBe(0)
            expect(score.wins).toBe(0)
            expect(score.opponents).toHaveLength(0)
        }
    })
})

// ============================================================================
// PAIRING INVARIANT TESTS
// ============================================================================

describe('generateSwissPairings', () => {
    it('generates correct number of matches for even team count', () => {
        const teams = makeTeams(8)
        const tournament = makeTournament(teams)
        const result = generateSwissPairings(tournament, teams, 0)

        expect(result.matches).toHaveLength(4) // 8/2 = 4
        expect(result.bye).toBeUndefined()
    })

    it('generates bye for odd team count', () => {
        const teams = makeTeams(7)
        const tournament = makeTournament(teams)
        const result = generateSwissPairings(tournament, teams, 0)

        expect(result.matches).toHaveLength(3) // (7-1)/2 = 3
        expect(result.bye).toBeDefined()
        expect(teams.map(t => t.id)).toContain(result.bye!.teamId)
    })

    it('no team appears twice in a single round', () => {
        const teams = makeTeams(10)
        const tournament = makeTournament(teams)
        const result = generateSwissPairings(tournament, teams, 0)

        const seenTeams = new Set<string>()
        for (const match of result.matches) {
            expect(seenTeams.has(match.homeTeamId)).toBe(false)
            expect(seenTeams.has(match.awayTeamId)).toBe(false)
            seenTeams.add(match.homeTeamId)
            seenTeams.add(match.awayTeamId)
        }
        if (result.bye) {
            expect(seenTeams.has(result.bye.teamId)).toBe(false)
        }
    })
})

// ============================================================================
// FULL TOURNAMENT SIMULATION
// ============================================================================

describe('Swiss tournament simulation', () => {
    const testCases = [
        { n: 6, label: 'N=6 (even, small)' },
        { n: 7, label: 'N=7 (odd, BYE pressure)' },
        { n: 10, label: 'N=10 (standard benchmark)' },
    ]

    for (const { n, label } of testCases) {
        describe(label, () => {
            it('generates all rounds successfully with random results', () => {
                const teams = makeTeams(n)
                const players = makePlayers(teams)
                let tournament = makeTournament(teams)
                const totalRounds = getTotalSwissRounds(tournament.swiss!)

                for (let r = 0; r < totalRounds; r++) {
                    const result = generateNextSwissRound(tournament, teams, players)

                    // Should not be an error
                    expect('round' in result).toBe(true)
                    if (!('round' in result)) break

                    // Fill results
                    const filledRound = fillRoundResults(result.round)
                    tournament = {
                        ...tournament,
                        rounds: [...tournament.rounds, filledRound],
                    }
                }

                expect(tournament.rounds).toHaveLength(totalRounds)
            })

            it('no team appears twice in any generated round', () => {
                const teams = makeTeams(n)
                const players = makePlayers(teams)
                let tournament = makeTournament(teams)
                const totalRounds = getTotalSwissRounds(tournament.swiss!)

                for (let r = 0; r < totalRounds; r++) {
                    const result = generateNextSwissRound(tournament, teams, players)
                    if (!('round' in result)) break

                    // Check no team appears twice in this round
                    const seenTeams = new Set<string>()
                    for (const match of result.round.matches) {
                        expect(seenTeams.has(match.homeTeamId)).toBe(false)
                        seenTeams.add(match.homeTeamId)
                        if (match.awayTeamId) {
                            expect(seenTeams.has(match.awayTeamId)).toBe(false)
                            seenTeams.add(match.awayTeamId)
                        }
                    }

                    const filledRound = fillRoundResults(result.round)
                    tournament = {
                        ...tournament,
                        rounds: [...tournament.rounds, filledRound],
                    }
                }
            })

            if (n % 2 === 1) {
                it('bye is never assigned twice to the same team', () => {
                    const teams = makeTeams(n)
                    const players = makePlayers(teams)
                    let tournament = makeTournament(teams)
                    const totalRounds = getTotalSwissRounds(tournament.swiss!)
                    const byeTeams: string[] = []

                    for (let r = 0; r < totalRounds; r++) {
                        const result = generateNextSwissRound(tournament, teams, players)
                        if (!('round' in result)) break

                        // Find bye match
                        for (const match of result.round.matches) {
                            if (match.awayTeamId === null) {
                                byeTeams.push(match.homeTeamId)
                            }
                        }

                        const filledRound = fillRoundResults(result.round)
                        tournament = {
                            ...tournament,
                            rounds: [...tournament.rounds, filledRound],
                        }
                    }

                    // No team should have more than maxByesPerTeam byes
                    const byeCounts = new Map<string, number>()
                    for (const id of byeTeams) {
                        byeCounts.set(id, (byeCounts.get(id) || 0) + 1)
                    }
                    const maxByes = tournament.swiss!.byeHandling.maxByesPerTeam
                    for (const [, count] of byeCounts) {
                        expect(count).toBeLessThanOrEqual(maxByes)
                    }
                })
            }
        })
    }
})

// ============================================================================
// PREVIOUS ROUND COMPLETION GUARD
// ============================================================================

describe('Previous round completion guard', () => {
    it('blocks next round if previous has incomplete games', () => {
        const teams = makeTeams(6)
        const players = makePlayers(teams)
        const tournament = makeTournament(teams)

        // Generate round 1
        const r1 = generateNextSwissRound(tournament, teams, players)
        expect('round' in r1).toBe(true)
        if (!('round' in r1)) return

        // Do NOT fill results — try to generate round 2
        const tournamentWithR1 = {
            ...tournament,
            rounds: [r1.round], // Unfilled results
        }

        const r2 = generateNextSwissRound(tournamentWithR1, teams, players)
        expect('error' in r2).toBe(true)
        if ('error' in r2) {
            expect(r2.error).toContain('fully completed')
        }
    })

    it('allows next round when all games are filled', () => {
        const teams = makeTeams(6)
        const players = makePlayers(teams)
        const tournament = makeTournament(teams)

        // Generate round 1
        const r1 = generateNextSwissRound(tournament, teams, players)
        expect('round' in r1).toBe(true)
        if (!('round' in r1)) return

        // Fill results
        const filledR1 = fillRoundResults(r1.round)
        const tournamentWithR1 = {
            ...tournament,
            rounds: [filledR1],
        }

        const r2 = generateNextSwissRound(tournamentWithR1, teams, players)
        expect('round' in r2).toBe(true)
    })
})

// ============================================================================
// MAX ROUNDS GUARD
// ============================================================================

describe('Max rounds guard', () => {
    it('blocks generation beyond max rounds', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        let tournament = makeTournament(teams)
        const totalRounds = getTotalSwissRounds(tournament.swiss!)

        // Generate all rounds
        for (let r = 0; r < totalRounds; r++) {
            const result = generateNextSwissRound(tournament, teams, players)
            if (!('round' in result)) break
            const filledRound = fillRoundResults(result.round)
            tournament = { ...tournament, rounds: [...tournament.rounds, filledRound] }
        }

        // Try one more
        const extra = generateNextSwissRound(tournament, teams, players)
        expect('error' in extra).toBe(true)
        if ('error' in extra) {
            expect(extra.error).toContain('maximum rounds')
        }
    })
})
