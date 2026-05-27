// ============================================================================
// STANDINGS CALCULATOR — Test Suite
// ============================================================================
// Validates: point calculations, ranking correctness, pure derivation
// (standings computed from match data only), tiebreak ordering, and
// format-specific standings (RR, Swiss, KO).
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
    getWhitePoints,
    getBlackPoints,
    isWhiteWin,
    isBlackWin,
    isDraw,
    calculateTeamStandings,
    calculateIndividualStandings,
    calculateMatchScore,
    formatScore,
    getTournamentStatistics,
} from '../standings'
import type { Team, Player, Round, Match, Game, GameResult } from '../../types'
import { v4 as uuidv4 } from 'uuid'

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

function makeGame(
    matchId: string,
    homePlayerId: string,
    awayPlayerId: string,
    desk: number,
    result: GameResult | null
): Game {
    return {
        id: uuidv4(),
        matchId,
        deskNumber: desk,
        whitePlayerId: homePlayerId,
        blackPlayerId: awayPlayerId,
        result,
    }
}

function makeMatch(
    roundId: string,
    homeTeamId: string,
    awayTeamId: string | null,
    games: Game[]
): Match {
    const id = uuidv4()
    return {
        id,
        roundId,
        homeTeamId,
        awayTeamId,
        games,
    }
}

function makeRound(roundNumber: number, matches: Match[], locked: boolean = true): Round {
    const id = uuidv4()
    // Fix roundId on matches
    matches.forEach(m => { (m as any).roundId = id })
    return {
        id,
        roundNumber,
        startTime: null,
        isLocked: locked,
        matches,
    }
}

/** Build a complete round between two teams with specified results */
function buildRound(
    roundNumber: number,
    homeTeam: Team,
    awayTeam: Team,
    players: Player[],
    results: (GameResult | null)[],
    locked: boolean = true
): Round {
    const homePlayers = players.filter(p => p.teamId === homeTeam.id).sort((a, b) => a.deskNumber - b.deskNumber)
    const awayPlayers = players.filter(p => p.teamId === awayTeam.id).sort((a, b) => a.deskNumber - b.deskNumber)

    const matchId = uuidv4()
    const games: Game[] = []
    for (let i = 0; i < Math.min(homePlayers.length, awayPlayers.length, results.length); i++) {
        games.push(makeGame(matchId, homePlayers[i].id, awayPlayers[i].id, i + 1, results[i]))
    }

    const match = makeMatch('', homeTeam.id, awayTeam.id, games)
    match.id = matchId
    return makeRound(roundNumber, [match], locked)
}

// ============================================================================
// POINT CALCULATION TESTS
// ============================================================================

describe('Game point calculations', () => {
    it('getWhitePoints returns correct values', () => {
        expect(getWhitePoints('1-0')).toBe(1)
        expect(getWhitePoints('0-1')).toBe(0)
        expect(getWhitePoints('0.5-0.5')).toBe(0.5)
        expect(getWhitePoints(null)).toBe(0)
    })

    it('getBlackPoints returns correct values', () => {
        expect(getBlackPoints('1-0')).toBe(0)
        expect(getBlackPoints('0-1')).toBe(1)
        expect(getBlackPoints('0.5-0.5')).toBe(0.5)
        expect(getBlackPoints(null)).toBe(0)
    })

    it('white and black points always sum to 1 for decisive results', () => {
        const results: GameResult[] = ['1-0', '0-1', '0.5-0.5']
        for (const r of results) {
            expect(getWhitePoints(r) + getBlackPoints(r)).toBe(1)
        }
    })

    it('isWhiteWin/isBlackWin/isDraw correctly classify results', () => {
        expect(isWhiteWin('1-0')).toBe(true)
        expect(isWhiteWin('0-1')).toBe(false)
        expect(isBlackWin('0-1')).toBe(true)
        expect(isBlackWin('1-0')).toBe(false)
        expect(isDraw('0.5-0.5')).toBe(true)
        expect(isDraw('1-0')).toBe(false)
    })
})

// ============================================================================
// FORMAT SCORE TESTS
// ============================================================================

describe('formatScore', () => {
    it('formats whole numbers without decimal', () => {
        expect(formatScore(3)).toBe('3')
        expect(formatScore(0)).toBe('0')
    })

    it('formats half values correctly', () => {
        expect(formatScore(2.5)).toBe('2.5')
        expect(formatScore(0.5)).toBe('0.5')
    })
})

// ============================================================================
// TEAM STANDINGS — PURE DERIVATION
// ============================================================================

describe('calculateTeamStandings', () => {
    it('returns empty standings for no rounds', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const standings = calculateTeamStandings(teams, players, [], 'points', 'all')

        expect(standings).toHaveLength(4)
        for (const s of standings) {
            expect(s.points).toBe(0)
            expect(s.played).toBe(0)
        }
    })

    it('calculates correct match winner (points mode)', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        // Team 1 wins both boards → match win (1 point)
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', '1-0'])
        const standings = calculateTeamStandings(teams, players, [round], 'points', 'all')

        const team1 = standings.find(s => s.teamId === 'team-1')!
        const team2 = standings.find(s => s.teamId === 'team-2')!

        expect(team1.points).toBe(1) // Match win
        expect(team2.points).toBe(0)
        expect(team1.matchWins).toBe(1)
        expect(team2.matchLosses).toBe(1)
    })

    it('calculates match draw correctly', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        // Team 1 wins board 1, Team 2 wins board 2 → match draw
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', '0-1'])
        const standings = calculateTeamStandings(teams, players, [round], 'points', 'all')

        const team1 = standings.find(s => s.teamId === 'team-1')!
        const team2 = standings.find(s => s.teamId === 'team-2')!

        expect(team1.points).toBe(0.5)
        expect(team2.points).toBe(0.5)
        expect(team1.matchDraws).toBe(1)
        expect(team2.matchDraws).toBe(1)
    })

    it('ranks teams by points descending', () => {
        const teams = makeTeams(3)
        const players = makePlayers(teams)
        // T1 beats T2, T3 beats T1, T2 beats T3 → each has 1 point, tiebreaks decide
        const r1 = buildRound(1, teams[0], teams[1], players, ['1-0', '1-0'])
        const r2 = buildRound(2, teams[2], teams[0], players, ['1-0', '1-0'])
        const r3 = buildRound(3, teams[1], teams[2], players, ['1-0', '1-0'])

        const standings = calculateTeamStandings(teams, players, [r1, r2, r3], 'points', 'all')

        // All should have 1 point (1 win each)
        for (const s of standings) {
            expect(s.points).toBe(1)
        }
        // Ranks should be 1, 2, 3
        expect(standings[0].rank).toBe(1)
        expect(standings[1].rank).toBe(2)
        expect(standings[2].rank).toBe(3)
    })

    it('only includes locked rounds when mode is "locked"', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const lockedRound = buildRound(1, teams[0], teams[1], players, ['1-0', '1-0'], true)
        const unlockedRound = buildRound(2, teams[1], teams[0], players, ['1-0', '1-0'], false)

        const standings = calculateTeamStandings(teams, players, [lockedRound, unlockedRound], 'points', 'locked')

        const team1 = standings.find(s => s.teamId === 'team-1')!
        // Only locked round counts: T1 won
        expect(team1.points).toBe(1)
        expect(team1.matchWins).toBe(1)
    })

    it('includes all rounds when mode is "all"', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const lockedRound = buildRound(1, teams[0], teams[1], players, ['1-0', '1-0'], true)
        const unlockedRound = buildRound(2, teams[1], teams[0], players, ['1-0', '1-0'], false)

        const standings = calculateTeamStandings(teams, players, [lockedRound, unlockedRound], 'points', 'all')

        const team1 = standings.find(s => s.teamId === 'team-1')!
        const team2 = standings.find(s => s.teamId === 'team-2')!
        // Each won 1 match
        expect(team1.points).toBe(1)
        expect(team2.points).toBe(1)
    })

    it('wins mode sums board points instead of match points', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        // Team 1 wins board 1, draw on board 2
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', '0.5-0.5'])
        const standings = calculateTeamStandings(teams, players, [round], 'wins', 'all')

        const team1 = standings.find(s => s.teamId === 'team-1')!
        const team2 = standings.find(s => s.teamId === 'team-2')!

        expect(team1.points).toBe(1.5) // 1 + 0.5
        expect(team2.points).toBe(0.5) // 0 + 0.5
    })
})

// ============================================================================
// INDIVIDUAL STANDINGS
// ============================================================================

describe('calculateIndividualStandings', () => {
    it('tracks individual player results correctly', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', '0-1'])
        const standings = calculateIndividualStandings(teams, players, [round], false, 0, 'all')

        // Player T1-d1 won (white), Player T1-d2 lost (white)
        const p1d1 = standings.find(s => s.playerId === 'player-team-1-d1')!
        const p1d2 = standings.find(s => s.playerId === 'player-team-1-d2')!

        expect(p1d1.totalPoints).toBe(1)
        expect(p1d1.won).toBe(1)
        expect(p1d2.totalPoints).toBe(0)
        expect(p1d2.lost).toBe(1)
    })

    it('tracks games as white/black', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', '0-1'])
        const standings = calculateIndividualStandings(teams, players, [round], false, 0, 'all')

        // White player for desk 1 of home team
        const p1d1 = standings.find(s => s.playerId === 'player-team-1-d1')!
        expect(p1d1.gamesAsWhite).toBe(1)
        expect(p1d1.gamesAsBlack).toBe(0)
    })

    it('produces standings for all players', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const standings = calculateIndividualStandings(teams, players, [], false, 0, 'all')
        expect(standings).toHaveLength(8) // 4 teams × 2 players
    })
})

// ============================================================================
// MATCH SCORE CALCULATION
// ============================================================================

describe('calculateMatchScore', () => {
    it('returns 0-0 for BYE match', () => {
        const match: Match = {
            id: 'test',
            roundId: 'r',
            homeTeamId: 'team-1',
            awayTeamId: null,
            games: [],
        }
        const score = calculateMatchScore(match, [])
        expect(score.home).toBe(0)
        expect(score.away).toBe(0)
    })

    it('calculates correct score for completed games', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const homePlayers = players.filter(p => p.teamId === 'team-1')
        const awayPlayers = players.filter(p => p.teamId === 'team-2')

        const matchId = 'match-1'
        const games: Game[] = [
            makeGame(matchId, homePlayers[0].id, awayPlayers[0].id, 1, '1-0'),
            makeGame(matchId, homePlayers[1].id, awayPlayers[1].id, 2, '0.5-0.5'),
        ]

        const match: Match = {
            id: matchId,
            roundId: 'r',
            homeTeamId: 'team-1',
            awayTeamId: 'team-2',
            games,
        }

        const score = calculateMatchScore(match, players)
        expect(score.home).toBe(1.5) // 1 + 0.5
        expect(score.away).toBe(0.5) // 0 + 0.5
    })
})

// ============================================================================
// TOURNAMENT STATISTICS
// ============================================================================

describe('getTournamentStatistics', () => {
    it('counts game results correctly', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', '0.5-0.5'])

        const stats = getTournamentStatistics(teams, players, [round], 'all')
        expect(stats.totalGames).toBe(2)
        expect(stats.completedGames).toBe(2)
        expect(stats.whiteWins).toBe(1)
        expect(stats.draws).toBe(1)
        expect(stats.blackWins).toBe(0)
    })

    it('tracks incomplete games', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', null])

        const stats = getTournamentStatistics(teams, players, [round], 'all')
        expect(stats.totalGames).toBe(2)
        expect(stats.completedGames).toBe(1)
    })
})

// ============================================================================
// PURE DERIVATION INVARIANTS
// ============================================================================

describe('Pure derivation invariants', () => {
    it('same input always produces same output (deterministic)', () => {
        const teams = makeTeams(4)
        const players = makePlayers(teams)
        const r1 = buildRound(1, teams[0], teams[1], players, ['1-0', '0-1'])
        const r2 = buildRound(2, teams[2], teams[3], players, ['1-0', '1-0'])
        const rounds = [r1, r2]

        const s1 = calculateTeamStandings(teams, players, rounds, 'points', 'all')
        const s2 = calculateTeamStandings(teams, players, rounds, 'points', 'all')

        // Same ranks and points
        for (let i = 0; i < s1.length; i++) {
            expect(s1[i].teamId).toBe(s2[i].teamId)
            expect(s1[i].points).toBe(s2[i].points)
            expect(s1[i].rank).toBe(s2[i].rank)
        }
    })

    it('total game points per team equal sum of individual game results', () => {
        const teams = makeTeams(2)
        const players = makePlayers(teams)
        const round = buildRound(1, teams[0], teams[1], players, ['1-0', '0.5-0.5'])
        const standings = calculateTeamStandings(teams, players, [round], 'points', 'all')

        const team1 = standings.find(s => s.teamId === 'team-1')!
        // W+D+L should equal total games played
        expect(team1.totalWins + team1.draws + team1.losses).toBe(team1.played)
    })
})
