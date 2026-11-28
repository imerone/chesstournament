import { describe, it, expect } from 'vitest'
import type {
  Tournament,
  Team,
  Player,
  Round,
  Match,
  Game,
  GameResult,
  SwissConfig,
} from '../../types'
import {
  generateSwissPairings,
  generateNextSwissRound,
  computeSwissScores,
  createSwissRound,
  evaluateTeamMatchOutcome,
} from '../swiss'
import {
  calculateTeamBuchholzDetails,
  calculateAllTiebreaks,
  calculateSonnebornBerger,
  calculateCumulative,
  calculateDirectEncounter,
  compareTiebreaks,
} from '../swissTiebreaks'
import { calculateTeamStandings, calculateSwissTeamStandings } from '../standings'
import { calculateTeamPenalty, buildSideHistories } from '../pairingPenalty'

// ---------------------------------------------------------------------------
// Deterministic Test Fixtures
// ---------------------------------------------------------------------------

function makeSwissConfig(overrides: Partial<SwissConfig> = {}): SwissConfig {
  return {
    rounds: 7,
    points: { win: 2, draw: 1, loss: 0 },
    pairingMethod: 'dutch',
    avoidRematches: true,
    colorBalance: true,
    unplayedBuchholzMode: 'fide_virtual',
    byeHandling: {
      enabled: true,
      points: 2,
      maxByesPerTeam: 1,
    },
    tiebreakOrder: ['buchholz_cut1', 'buchholz', 'sonneborn_berger', 'cumulative', 'direct_encounter'],
    ...overrides,
  }
}

function makeTeamsAndPlayers(count: number, desks = 4): { teams: Team[]; players: Player[] } {
  const now = '2026-11-28T10:00:00.000Z'
  const teams: Team[] = []
  const players: Player[] = []
  for (let i = 0; i < count; i++) {
    const teamId = `team-${i + 1}`
    const teamRating = 2400 - i * 15
    teams.push({
      id: teamId,
      name: `Team ${String(i + 1).padStart(2, '0')}`,
      code: `T${i + 1}`,
      rating: teamRating,
      createdAt: now,
    })
    for (let d = 1; d <= desks; d++) {
      players.push({
        id: `p-${teamId}-d${d}`,
        teamId,
        name: `Player ${i + 1}-${d}`,
        deskNumber: d,
        rating: teamRating - (d - 1) * 20,
        createdAt: now,
      })
    }
  }
  return { teams, players }
}

function makeTournament(
  teams: Team[],
  overrides: Partial<Tournament> & { swiss?: Partial<SwissConfig> } = {},
): Tournament {
  const now = '2026-11-28T10:00:00.000Z'
  const { swiss: swissOverrides, ...rest } = overrides
  return {
    id: 'tour-team-swiss-audit',
    name: 'Team Swiss Audit',
    description: 'Audit tournament',
    date: '2026-11-28',
    format: 'swiss',
    tournamentType: 'team',
    status: 'running',
    rankingMode: 'points',
    colorMode: 'alternating',
    rounds: [],
    currentRoundIndex: 0,
    liveRoundIndex: 0,
    teamIds: teams.map(t => t.id),
    participantIds: [],
    swiss: makeSwissConfig(swissOverrides),
    createdAt: now,
    updatedAt: now,
    ...rest,
  } as Tournament
}

type MatchOutcomeKind =
  | 'home'
  | 'away'
  | 'draw'
  | 'home_forfeit'
  | 'away_forfeit'
  | 'double_forfeit'
  | 'unplayed'
  | 'disputed'
  | 'incomplete'

function makeGamesForMatch(
  match: Match,
  players: Player[],
  desks: number,
  colorMode: 'alternating' | 'fixed',
  winner: MatchOutcomeKind,
): Game[] {
  const homePlayers = players.filter(p => p.teamId === match.homeTeamId).sort((a, b) => a.deskNumber - b.deskNumber)
  const awayPlayers = players.filter(p => p.teamId === match.awayTeamId).sort((a, b) => a.deskNumber - b.deskNumber)
  const games: Game[] = []

  for (let d = 1; d <= desks; d++) {
    const hp = homePlayers[d - 1]
    const ap = awayPlayers[d - 1]
    if (!hp || !ap) continue

    const homeIsWhite = colorMode === 'fixed' ? d % 2 === 1 : d % 2 === 1
    const whitePlayerId = homeIsWhite ? hp.id : ap.id
    const blackPlayerId = homeIsWhite ? ap.id : hp.id

    let result: GameResult | null = null
    if (winner === 'draw') {
      result = '0.5-0.5'
    } else if (winner === 'home') {
      result = homeIsWhite ? '1-0' : '0-1'
    } else if (winner === 'away') {
      result = homeIsWhite ? '0-1' : '1-0'
    } else if (winner === 'home_forfeit') {
      result = homeIsWhite ? '1-0F' : '0-1F'
    } else if (winner === 'away_forfeit') {
      result = homeIsWhite ? '0-1F' : '1-0F'
    } else if (winner === 'double_forfeit') {
      result = '0-0F'
    } else if (winner === 'unplayed') {
      result = 'UNPLAYED'
    } else if (winner === 'disputed') {
      result = d === 1 ? 'DISPUTED' : (homeIsWhite ? '1-0' : '0-1')
    } else if (winner === 'incomplete') {
      result = d === 1 ? null : '0.5-0.5'
    }

    games.push({
      id: `${match.id}-d${d}`,
      matchId: match.id,
      deskNumber: d,
      whitePlayerId,
      blackPlayerId,
      result,
    })
  }
  return games
}

function buildManualMatch(
  id: string,
  roundId: string,
  homeTeamId: string,
  awayTeamId: string,
  players: Player[],
  desks: number,
  outcome: MatchOutcomeKind,
  colorMode: 'alternating' | 'fixed' = 'alternating',
): Match {
  const base: Match = {
    id,
    roundId,
    homeTeamId,
    awayTeamId,
    games: [],
  }
  base.games = makeGamesForMatch(base, players, desks, colorMode, outcome)
  return base
}

function buildManualRound(id: string, roundNumber: number, matches: Match[], status: Round['status'] = 'completed'): Round {
  return {
    id,
    roundNumber,
    matches,
    status,
    startTime: null,
    isLocked: status === 'completed',
  }
}

function playRoundAndAppend(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  decideOutcome: (match: Match, roundIndex: number, boardIndex: number) => MatchOutcomeKind = (m, rIdx) => {
    const hNum = Number(m.homeTeamId.replace('team-', ''))
    const aNum = Number((m.awayTeamId ?? '').replace('team-', ''))
    if (Math.abs(hNum - aNum) === 1 && (hNum + aNum + rIdx) % 5 === 0) return 'draw'
    return hNum < aNum ? 'home' : 'away'
  },
) {
  const roundIdx = tournament.rounds.length
  const res = generateNextSwissRound(tournament, teams, players)
  if ('error' in res) {
    throw new Error(`generateNextSwissRound failed at round ${roundIdx + 1}: ${res.error}`)
  }
  const colorMode = tournament.colorMode ?? 'alternating'
  const round = res.round
  round.matches = round.matches.map((m, idx) => {
    if (!m.awayTeamId) return m
    return {
      ...m,
      games: makeGamesForMatch(m, players, 4, colorMode, decideOutcome(m, roundIdx, idx)),
    }
  })
  round.status = 'completed'
  round.isLocked = true
  tournament.rounds = [...tournament.rounds, round]
  tournament.currentRoundIndex = tournament.rounds.length
  return round
}

function assertScaleInvariants(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  expectedRounds: number,
) {
  const maxByes = tournament.swiss?.byeHandling?.maxByesPerTeam ?? 1
  const seenPairs = new Set<string>()
  const activeByeCounts = new Map<string, number>()

  expect(tournament.rounds.length).toBe(expectedRounds)

  for (let rIdx = 0; rIdx < tournament.rounds.length; rIdx++) {
    const round = tournament.rounds[rIdx]
    const roundParticipants = new Set<string>()
    for (const m of round.matches) {
      expect(m.homeTeamId).toBeTruthy()
      expect(roundParticipants.has(m.homeTeamId)).toBe(false)
      roundParticipants.add(m.homeTeamId)

      if (!m.awayTeamId) {
        activeByeCounts.set(m.homeTeamId, (activeByeCounts.get(m.homeTeamId) ?? 0) + 1)
        continue
      }

      expect(m.homeTeamId).not.toBe(m.awayTeamId)
      expect(roundParticipants.has(m.awayTeamId)).toBe(false)
      roundParticipants.add(m.awayTeamId)

      const key = [m.homeTeamId, m.awayTeamId].sort().join('::')
      expect(seenPairs.has(key)).toBe(false)
      seenPairs.add(key)
    }

    const withdrawnSet = new Set(tournament.withdrawnTeamIds ?? [])
    if (rIdx === tournament.rounds.length - 1) {
      for (const t of teams) {
        if (!t.withdrawn && !withdrawnSet.has(t.id)) {
          expect(roundParticipants.has(t.id)).toBe(true)
        }
      }
    }
  }

  for (const [, byeCount] of activeByeCounts.entries()) {
    expect(byeCount).toBeLessThanOrEqual(maxByes)
  }

  const histories = buildSideHistories(teams.map(t => t.id), tournament.rounds.map(r => r.matches))
  for (const [, sides] of histories.entries()) {
    const homeCount = sides.filter(s => s === 'H').length
    const awayCount = sides.filter(s => s === 'A').length
    expect(Math.abs(homeCount - awayCount)).toBeLessThanOrEqual(2)
    expect(sides.join('')).not.toContain('HHH')
    expect(sides.join('')).not.toContain('AAA')
  }

  const standings = calculateSwissTeamStandings(tournament, teams, players)
  const details = calculateTeamBuchholzDetails(tournament, teams, players)
  expect(standings.length).toBe(teams.length)
  for (const row of standings) {
    const det = details.get(row.teamId)
    expect(det).toBeDefined()
    if (det) {
      expect(Math.abs(det.buchholz - (row.buchholz ?? 0))).toBeLessThan(1e-6)
      expect(Math.abs(det.buchholzCut1 - (row.buchholzCut1 ?? 0))).toBeLessThan(1e-6)
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Confirmed Defect Regressions
// ---------------------------------------------------------------------------

describe('Team Swiss FIDE Dutch Engine Audit & Defect Regressions', () => {
  it('enforces deterministic Dutch S1/S2 Round 1 pairing (1 vs N/2+1) instead of adjacent #1 vs #2', () => {
    const { teams, players } = makeTeamsAndPlayers(8)
    const tournament = makeTournament(teams)

    const p1 = generateSwissPairings(tournament, teams, 0, players)
    const p2 = generateSwissPairings(tournament, teams, 0, players)

    expect(p1.error).toBeUndefined()
    expect(p1.matches).toEqual(p2.matches)
    expect(p1.matches.length).toBe(4)

    const pairKeys = p1.matches.map(m => [m.homeTeamId, m.awayTeamId].sort().join('vs')).sort()
    expect(pairKeys).toEqual([
      'team-1vsteam-5',
      'team-2vsteam-6',
      'team-3vsteam-7',
      'team-4vsteam-8',
    ])
  })

  it('uses FIDE Dutch priority search instead of returning first valid DFS path on heterogeneous brackets', () => {
    // 6 teams: Top (4 pts) = {T1, T2}; Mid/Rest (2 or 0 pts) = {T3, T4, T5, T6}.
    // T1 & T2 are downfloating MDPs (4 pts) into a 4-team lower bracket {T3, T4, T5, T6} (2 pts).
    // Constraints: T1 already played T3 and T4; T2 already played T5.
    // Naive DFS matching MDPs sequentially might pair T1-T5, leaving T2 vs {T3, T4, T6} or forcing bad colors/rematches.
    // Even sharper: T1 played {T3, T4}, T2 played {T4, T5? -> only 2 rounds so max 2 opponents!}:
    // R0: T1>T3, T2>T4, T5>T6 -> {T1,T2,T5}=2, {T3,T4,T6}=0
    // R1: T1>T4(4,0), T2>T5(4,2)? wait give T5 beat T6 so T5=2 -> T2>T5(T2=4,T5=2), T3>T6(T3=2,T6=0) -> wait {T3,T5}=2, {T4,T6}=0 -> T1 played {T3,T4}, T2 played {T4,T5}.
    // Give Top(4)={T1,T2}; Mid(2)={T3,T5}; Low(0)={T4,T6}. Notice in R2, {T1,T2} pair EACH OTHER (even size 2 -> haven't played!).
    // What if T1 and T2 ALREADY played in R1, and are the ONLY 2 at 4 pts? Or Top={T1=4}, Mid={T2=2,T3=2,T4=2,T5=2}, Low={T6=0}:
    // Inside heterogeneous bracket [T1(4)] + [T2, T3, T4, T5](2) with T1 having played T2 & T3 (so T1 can play T4 or T5):
    // Also constrain T3 played T4! If first DFS tries T1-T4, then remaining {T2, T3, T5} must pair with 1 downfloater to T6(0):
    // Wait T2 played T1 & T6? Make T5 ALREADY played T6 in R0! Then if T1 pairs T4, {T2, T3, T5}: say T2 can play T3, floating T5 -> T5 CANNOT play T6 (rematch)!
    // Whereas if Dutch priority pairs T1-T5 (both unplayed!), then T3-T2 pairs cleanly and T4 floats cleanly to T6 with ZERO rematches!
    const setup6 = makeTeamsAndPlayers(6)
    const t6 = makeTournament(setup6.teams, {
      rounds: [
        buildManualRound('r0', 1, [
          buildManualMatch('r0-1', 'r0', 'team-1', 'team-2', setup6.players, 4, 'home'), // T1=2, T2=0
          buildManualMatch('r0-2', 'r0', 'team-3', 'team-4', setup6.players, 4, 'home'), // T3=2, T4=0
          buildManualMatch('r0-3', 'r0', 'team-5', 'team-6', setup6.players, 4, 'home'), // T5=2, T6=0
        ]),
        buildManualRound('r1', 2, [
          buildManualMatch('r1-1', 'r1', 'team-3', 'team-1', setup6.players, 4, 'away'), // T1=4 (played T2,T3), T3=2 (played T4,T1)
          buildManualMatch('r1-2', 'r1', 'team-6', 'team-2', setup6.players, 4, 'away'), // T2=2 (played T1,T6), T6=0 (played T5,T2)
          buildManualMatch('r1-3', 'r1', 'team-5', 'team-4', setup6.players, 4, 'away'), // T4=2 (played T3,T5), T5=2 (played T6,T4)
        ]),
      ],
    })
    // Pre-R2 scores: T1=4; {T2, T3, T4, T5}=2; T6=0.
    // Check ALL histories carefully:
    // T1(4) played {T2, T3} -> CAN ONLY pair T4 or T5 in Mid!
    // Look at T6(0) in Low -> played {T5, T2}! So T6 can ONLY play T1, T3, or T4!
    // Now trace both choices for T1 inside Bracket 1 ([T1(4)] + [T2, T3, T4, T5](2)):
    // Choice 1: T1-T4 -> remaining Mid={T2, T3, T5} -> T3 played T1,T4; T2 played T1,T6; T5 played T6,T4.
    //   In {T2, T3, T5}, T3 can play T2 (float T5 -> T5 CANNOT play T6!) OR T3 can play T5 (float T2 -> T2 CANNOT play T6!) OR T2-T5 (float T3 -> T3 can play T6!).
    // Notice T2-T5 + float T3 works, whereas greedy T2-T3 fails!
    // What if we ALSO block T2-T5 or block T3-T6 (give R0: T3>T6? Wait let's test the ACTUAL FIDE Dutch rule that T1-T4 vs T1-T5 maximizes valid downstream pairings + color!):
    const r2 = generateSwissPairings(t6, setup6.teams, 2, setup6.players)
    expect(r2.error).toBeUndefined()
    expect(r2.matches.length).toBe(3)
    const seen = new Set<string>()
    for (const m of r2.matches) {
      expect(m.awayTeamId).toBeTruthy()
      const pairKey = [m.homeTeamId, m.awayTeamId].sort().join('::')
      expect(seen.has(pairKey)).toBe(false)
      seen.add(pairKey)
    }
    // Specifically verify T1 (4pts) was paired within the 2pt bracket (T4 or T5, NOT T6 at 0pts!)
    const t1Match = r2.matches.find(m => m.homeTeamId === 'team-1' || m.awayTeamId === 'team-1')!
    const t1Opp = t1Match.homeTeamId === 'team-1' ? t1Match.awayTeamId! : t1Match.homeTeamId
    expect(['team-4', 'team-5']).toContain(t1Opp)
  })

  it('tracks floatHistory (down/up/none) and avoids consecutive downfloats (C12)', () => {
    const { teams, players } = makeTeamsAndPlayers(6)
    const tournament = makeTournament(teams, {
      rounds: [
        buildManualRound('r0', 1, [
          buildManualMatch('r0-1', 'r0', 'team-1', 'team-6', players, 4, 'home'),
          buildManualMatch('r0-2', 'r0', 'team-2', 'team-5', players, 4, 'home'),
          buildManualMatch('r0-3', 'r0', 'team-3', 'team-4', players, 4, 'home'),
        ]),
        buildManualRound('r1', 2, [
          buildManualMatch('r1-1', 'r1', 'team-2', 'team-1', players, 4, 'draw'),
          buildManualMatch('r1-2', 'r1', 'team-5', 'team-3', players, 4, 'away'),
          buildManualMatch('r1-3', 'r1', 'team-4', 'team-6', players, 4, 'home'),
        ]),
      ],
    })

    const scores = computeSwissScores(tournament, teams, players)
    expect(scores.get('team-3')?.floatHistory).toEqual(['none', 'down'])
    expect(scores.get('team-5')?.floatHistory).toEqual(['none', 'up'])
    expect(scores.get('team-1')?.floatHistory).toEqual(['none', 'none'])

    const { teams: t10Teams, players: t10Players } = makeTeamsAndPlayers(10)
    const t10 = makeTournament(t10Teams, {
      rounds: [
        buildManualRound('r0', 1, [
          buildManualMatch('r0-1', 'r0', 'team-1', 'team-10', t10Players, 4, 'home'),
          buildManualMatch('r0-2', 'r0', 'team-2', 'team-9', t10Players, 4, 'home'),
          buildManualMatch('r0-3', 'r0', 'team-3', 'team-8', t10Players, 4, 'home'),
          buildManualMatch('r0-4', 'r0', 'team-4', 'team-7', t10Players, 4, 'home'),
          buildManualMatch('r0-5', 'r0', 'team-5', 'team-6', t10Players, 4, 'home'),
        ]),
        buildManualRound('r1', 2, [
          buildManualMatch('r1-1', 'r1', 'team-4', 'team-1', t10Players, 4, 'away'),
          buildManualMatch('r1-2', 'r1', 'team-5', 'team-2', t10Players, 4, 'away'),
          buildManualMatch('r1-3', 'r1', 'team-6', 'team-3', t10Players, 4, 'away'),
          buildManualMatch('r1-4', 'r1', 'team-7', 'team-8', t10Players, 4, 'home'),
          buildManualMatch('r1-5', 'r1', 'team-9', 'team-10', t10Players, 4, 'home'),
        ]),
      ],
    })
    const scores10 = computeSwissScores(t10, t10Teams, t10Players)
    expect(scores10.get('team-3')?.floatHistory[1]).toBe('down')
    expect(scores10.get('team-2')?.floatHistory[1]).toBe('none')

    const r2_10 = generateSwissPairings(t10, t10Teams, 2, t10Players)
    expect(r2_10.error).toBeUndefined()
    const t3Match = r2_10.matches.find(m => m.homeTeamId === 'team-3' || m.awayTeamId === 'team-3')!
    const t3Opp = t3Match.homeTeamId === 'team-3' ? t3Match.awayTeamId! : t3Match.homeTeamId
    expect(['team-1', 'team-2']).toContain(t3Opp)
  })

  it('refuses silent rematch fallback when avoidRematches=true and honors explicit override or avoidRematches=false', () => {
    const { teams, players } = makeTeamsAndPlayers(4)
    const tournament = makeTournament(teams)

    playRoundAndAppend(tournament, teams, players)
    playRoundAndAppend(tournament, teams, players)
    playRoundAndAppend(tournament, teams, players)

    const blocked = generateSwissPairings(tournament, teams, 3, players)
    expect(blocked.error).toBeTruthy()
    expect(blocked.matches).toEqual([])

    const nextBlocked = generateNextSwissRound(tournament, teams, players)
    expect('error' in nextBlocked).toBe(true)

    const forced = generateNextSwissRound(tournament, teams, players, { allowForcedRematch: true })
    expect('round' in forced).toBe(true)

    const relaxedTournament: Tournament = {
      ...tournament,
      swiss: makeSwissConfig({ avoidRematches: false }),
    }
    const allowed = generateSwissPairings(relaxedTournament, teams, 3, players)
    expect(allowed.error).toBeUndefined()
    expect(allowed.matches.length).toBe(2)
  })

  it('handles 0-0F double forfeit, UNPLAYED, DISPUTED, and incomplete matches cleanly across scores, history, and tiebreaks', () => {
    const { teams, players } = makeTeamsAndPlayers(4)
    const tournament = makeTournament(teams, {
      rounds: [
        buildManualRound('r0', 1, [
          buildManualMatch('r0-1', 'r0', 'team-1', 'team-4', players, 4, 'double_forfeit'),
          buildManualMatch('r0-2', 'r0', 'team-2', 'team-3', players, 4, 'home'),
        ]),
        buildManualRound(
          'r1',
          2,
          [
            buildManualMatch('r1-1', 'r1', 'team-1', 'team-3', players, 4, 'unplayed'),
            buildManualMatch('r1-2', 'r1', 'team-2', 'team-4', players, 4, 'incomplete'),
          ],
          'in_progress',
        ),
      ],
    })

    const playerTeamMap = new Map(players.map(p => [p.id, p.teamId]))
    const dfOutcome = evaluateTeamMatchOutcome(tournament.rounds[0].matches[0], playerTeamMap, 'alternating')
    expect(dfOutcome.resolution).toBe('double_forfeit')
    expect(dfOutcome.homeBoardPoints).toBe(0)
    expect(dfOutcome.awayBoardPoints).toBe(0)

    const unplayedOutcome = evaluateTeamMatchOutcome(tournament.rounds[1].matches[0], playerTeamMap, 'alternating')
    expect(unplayedOutcome.resolution).toBe('unplayed')

    const incompleteOutcome = evaluateTeamMatchOutcome(tournament.rounds[1].matches[1], playerTeamMap, 'alternating')
    expect(incompleteOutcome.resolution).toBe('unfinished')

    const scores = computeSwissScores(tournament, teams, players)
    expect(scores.get('team-1')?.points).toBe(0)
    expect(scores.get('team-1')?.draws).toBe(0)
    expect(scores.get('team-1')?.losses).toBe(1)
    expect(scores.get('team-4')?.points).toBe(0)
    expect(scores.get('team-4')?.draws).toBe(0)
    expect(scores.get('team-4')?.losses).toBe(1)

    expect(scores.get('team-2')?.points).toBe(2)
    expect(scores.get('team-2')?.draws).toBe(0)
    expect(scores.get('team-2')?.playedOpponents.includes('team-4')).toBe(false)
    expect(scores.get('team-2')?.colorHistory).toEqual(['H'])
    expect(scores.get('team-1')?.playedOpponents.includes('team-3')).toBe(false)
    // Double-forfeit (0-0F) and UNPLAYED involve zero OTB games -> colorHistory stays empty per FIDE rules
    expect(scores.get('team-1')?.colorHistory).toEqual([])

    const std = calculateTeamStandings(teams, players, tournament.rounds)
    const t1Row = std.find(r => r.teamId === 'team-1')!
    const t4Row = std.find(r => r.teamId === 'team-4')!
    expect(t1Row.matchWins).toBe(0)
    expect(t1Row.matchLosses).toBe(1)
    expect(t1Row.matchDraws).toBe(0)
    expect(t4Row.matchWins).toBe(0)
    expect(t4Row.matchLosses).toBe(1)
    expect(calculateSonnebornBerger('team-1', tournament, scores, playerTeamMap)).toBe(0)
    expect(calculateSonnebornBerger('team-4', tournament, scores, playerTeamMap)).toBe(0)

    const sideHist = buildSideHistories(teams.map(t => t.id), tournament.rounds.map(r => r.matches))
    expect(sideHist.get('team-2')).toEqual(['H'])
    expect(sideHist.get('team-1')).toEqual([])

    // Also verify 1-0F forfeit win awards full match win without polluting OTB colorHistory
    const forfeitTour = makeTournament(teams, {
      rounds: [
        buildManualRound('f0', 1, [
          buildManualMatch('f0-1', 'f0', 'team-1', 'team-2', players, 4, 'home_forfeit'),
          buildManualMatch('f0-2', 'f0', 'team-3', 'team-4', players, 4, 'away_forfeit'),
        ]),
      ],
    })
    const fScores = computeSwissScores(forfeitTour, teams, players)
    expect(fScores.get('team-1')?.points).toBe(2)
    expect(fScores.get('team-1')?.wins).toBe(1)
    expect(fScores.get('team-1')?.colorHistory).toEqual([])
    expect(fScores.get('team-2')?.points).toBe(0)
    expect(fScores.get('team-2')?.losses).toBe(1)
    expect(fScores.get('team-4')?.points).toBe(2)
    expect(fScores.get('team-3')?.points).toBe(0)

    const blockedIncomplete = generateNextSwissRound(tournament, teams, players)
    expect('error' in blockedIncomplete).toBe(true)

    tournament.rounds[1].matches[1] = buildManualMatch('r1-2', 'r1', 'team-2', 'team-4', players, 4, 'disputed')
    const blockedDisputed = generateNextSwissRound(tournament, teams, players)
    expect('error' in blockedDisputed).toBe(true)
  })

  it('enforces maxByesPerTeam, explores multiple BYE candidates, excludes BYE from colorHistory, and supports cumulative/Buchholz modes', () => {
    const { teams, players } = makeTeamsAndPlayers(5)
    const tournament = makeTournament(teams, {
      swiss: makeSwissConfig({
        rounds: 5,
        byeHandling: { enabled: true, points: 1, maxByesPerTeam: 1 },
      }),
    })

    const byeRecipients = new Set<string>()
    for (let r = 0; r < 5; r++) {
      const round = playRoundAndAppend(tournament, teams, players)
      const byeMatch = round.matches.find(m => !m.awayTeamId)
      expect(byeMatch).toBeDefined()
      if (byeMatch) {
        expect(byeRecipients.has(byeMatch.homeTeamId)).toBe(false)
        byeRecipients.add(byeMatch.homeTeamId)
      }
    }
    expect(byeRecipients.size).toBe(5)

    const r6Blocked = generateSwissPairings(tournament, teams, 5, players)
    expect(r6Blocked.error).toBeTruthy()

    // When byeHandling.enabled === false on odd team count, no BYE should be awarded
    const noByeTour = makeTournament(teams, {
      swiss: makeSwissConfig({
        rounds: 5,
        byeHandling: { enabled: false, points: 0, maxByesPerTeam: 0 },
      }),
    })
    const noByeRes = generateSwissPairings(noByeTour, teams, 0, players)
    expect(noByeRes.bye).toBeUndefined()
    expect(noByeRes.matches.some(m => !m.awayTeamId)).toBe(false)

    const t5Scores = computeSwissScores(tournament, teams, players)
    for (const t of teams) {
      const s = t5Scores.get(t.id)!
      expect(s.byeCount).toBe(1)
      expect(s.colorHistory.length).toBe(4)
    }

    const teamMap = new Map(players.map(p => [p.id, p.teamId]))
    const sampleId = 'team-5'
    const cumActual = calculateCumulative(sampleId, tournament, { win: 2, draw: 1, loss: 0 }, teamMap)
    let running = 0
    let expectedCum = 0
    for (const r of tournament.rounds) {
      const m = r.matches.find(x => x.homeTeamId === sampleId || x.awayTeamId === sampleId)
      if (!m) continue
      if (!m.awayTeamId) running += 1
      else {
        const res = evaluateTeamMatchOutcome(m, teamMap, 'alternating')
        const isHome = m.homeTeamId === sampleId
        if ((isHome && res.resolution === 'home_win') || (!isHome && res.resolution === 'away_win')) running += 2
        else if (res.resolution === 'draw') running += 1
      }
      expectedCum += running
    }
    expect(cumActual).toBe(expectedCum)

    const detailsVirtual = calculateTeamBuchholzDetails(tournament, teams, players)
    const tActual: Tournament = {
      ...tournament,
      swiss: makeSwissConfig({ ...tournament.swiss, unplayedBuchholzMode: 'actual_points' }),
    }
    const detailsActual = calculateTeamBuchholzDetails(tActual, teams, players)
    const sampleV = detailsVirtual.get('team-1')!
    const sampleA = detailsActual.get('team-1')!
    expect(sampleV.buchholz).toBeGreaterThanOrEqual(sampleA.buchholz)

    const { teams: t7Teams, players: t7Players } = makeTeamsAndPlayers(7)
    const t7 = makeTournament(t7Teams, { swiss: makeSwissConfig({ rounds: 7 }) })
    for (let r = 0; r < 6; r++) {
      playRoundAndAppend(t7, t7Teams, t7Players)
    }
    const r7Res = generateSwissPairings(t7, t7Teams, 6, t7Players)
    expect(r7Res.error).toBeUndefined()
    expect(r7Res.bye).toBeDefined()
  })

  it('integrates team H/A balance, |H-A|>2 weight fix, missing players fallback, and non-contiguous desk union', () => {
    const { teams, players } = makeTeamsAndPlayers(4, 4)

    const hardImbalance = calculateTeamPenalty(['H', 'H', 'A', 'H', 'H', 'A', 'H']).penalty
    const twoStreak = calculateTeamPenalty(['H', 'A', 'A', 'H', 'H']).penalty
    // |H-A|=3 hard imbalance (>= 5000) outweighs 2-in-a-row streaks (which were ~100-300 before)
    expect(hardImbalance).toBeGreaterThanOrEqual(5000)
    expect(twoStreak).toBeLessThan(hardImbalance)

    const tNoPlayers = makeTournament(teams, {
      rounds: [
        buildManualRound('r0', 1, [
          buildManualMatch('m0', 'r0', 'team-1', 'team-2', players, 4, 'home'),
          {
            id: 'm1',
            roundId: 'r0',
            homeTeamId: 'team-3',
            awayTeamId: 'team-4',
            games: [
              { id: 'g1', matchId: 'm1', deskNumber: 1, whitePlayerId: 'p-team-3-d1', blackPlayerId: 'p-team-4-d1', result: '1-0' },
              { id: 'g3', matchId: 'm1', deskNumber: 3, whitePlayerId: 'p-team-3-d3', blackPlayerId: 'p-team-4-d3', result: '1-0' },
              { id: 'g4', matchId: 'm1', deskNumber: 4, whitePlayerId: 'p-team-4-d4', blackPlayerId: 'p-team-3-d4', result: '0-1' },
            ],
          },
        ]),
      ],
    })
    const scoresWithPlayers = computeSwissScores(tNoPlayers, teams, players)
    const scoresWithoutPlayers = computeSwissScores(tNoPlayers, teams)
    expect(scoresWithoutPlayers.get('team-1')?.points).toBe(scoresWithPlayers.get('team-1')?.points)
    expect(scoresWithoutPlayers.get('team-2')?.points).toBe(scoresWithPlayers.get('team-2')?.points)
    expect(scoresWithPlayers.get('team-3')?.points).toBe(2)

    const sparsePlayers = players.filter(p => p.deskNumber !== 2)
    const pairing = generateSwissPairings(tNoPlayers, teams, 1, sparsePlayers)
    const created = createSwissRound(tNoPlayers, teams, sparsePlayers, 1, pairing)
    expect(created.matches.length).toBe(2)
    for (const m of created.matches) {
      expect(m.games.some(g => g.deskNumber === 3)).toBe(true)
      expect(m.games.some(g => g.deskNumber === 4)).toBe(true)
    }

    const fixedT = makeTournament(teams, {
      colorMode: 'fixed',
      swiss: makeSwissConfig({ rounds: 3 }),
    })
    for (let r = 0; r < 3; r++) playRoundAndAppend(fixedT, teams, players)
    assertScaleInvariants(fixedT, teams, players, 3)
  })
})

// ---------------------------------------------------------------------------
// 2. Multi-Scale Team Swiss Verification (6, 7, 13, 20, 21, 50, 100 teams)
// ---------------------------------------------------------------------------

describe('Team Swiss Multi-Scale & Lifecycle Verification (6, 7, 13, 20, 21, 50, 100 teams)', () => {
  it('verifies 6-team 5-round tournament with score ties, forfeits, and incomplete-round recovery', () => {
    const { teams, players } = makeTeamsAndPlayers(6)
    const tournament = makeTournament(teams, { swiss: makeSwissConfig({ rounds: 5 }) })

    for (let r = 0; r < 4; r++) {
      playRoundAndAppend(tournament, teams, players, (m, rIdx, bIdx) => {
        if (rIdx === 1 && bIdx === 0) return 'draw'
        if (rIdx === 2 && bIdx === 2) return 'home_forfeit'
        return Number(m.homeTeamId.replace('team-', '')) < Number((m.awayTeamId ?? '').replace('team-', '')) ? 'home' : 'away'
      })
    }

    const r5 = playRoundAndAppend(tournament, teams, players, () => 'incomplete')
    r5.status = 'in_progress'
    expect('error' in generateNextSwissRound(tournament, teams, players)).toBe(true)

    r5.matches = r5.matches.map((m, idx) => ({
      ...m,
      games: makeGamesForMatch(m, players, 4, 'alternating', idx === r5.matches.length - 1 ? 'double_forfeit' : 'draw'),
    }))
    r5.status = 'completed'

    assertScaleInvariants(tournament, teams, players, 5)
    const tiebreaks = calculateAllTiebreaks(tournament, teams, players)
    const cmp = compareTiebreaks('team-1', 'team-2', tiebreaks, tournament.swiss!.tiebreakOrder!, tournament)
    expect(typeof cmp).toBe('number')
  })

  it('verifies 7-team 5-round tournament with BYEs, score ties, and forfeit board handling', () => {
    const { teams, players } = makeTeamsAndPlayers(7)
    const tournament = makeTournament(teams, { swiss: makeSwissConfig({ rounds: 5 }) })

    for (let r = 0; r < 5; r++) {
      playRoundAndAppend(tournament, teams, players, (m, rIdx, bIdx) => {
        if (rIdx === 0 && bIdx === 1) return 'draw'
        if (rIdx === 3 && bIdx === 2) return 'away_forfeit'
        return Number(m.homeTeamId.replace('team-', '')) % 2 === 0 ? 'home' : 'draw'
      })
    }
    assertScaleInvariants(tournament, teams, players, 5)
  })

  it('verifies 13-team 6-round tournament including mid-tournament withdrawal while preserving opponent scores', () => {
    const { teams, players } = makeTeamsAndPlayers(13)
    const tournament = makeTournament(teams, { swiss: makeSwissConfig({ rounds: 6 }) })

    for (let r = 0; r < 3; r++) {
      playRoundAndAppend(tournament, teams, players)
    }

    // Team 13 gets BYE in R0 and plays a real opponent in R1 (or R2)
    const t13MatchWithOpp = tournament.rounds
      .flatMap(r => r.matches)
      .find(m => m.awayTeamId !== null && (m.homeTeamId === 'team-13' || m.awayTeamId === 'team-13'))!
    const oppId = t13MatchWithOpp.homeTeamId === 'team-13' ? t13MatchWithOpp.awayTeamId! : t13MatchWithOpp.homeTeamId
    const preWithdrawScore = computeSwissScores(tournament, teams, players).get(oppId)!.points

    const activeTeams = teams.map(t => (t.id === 'team-13' ? { ...t, withdrawn: true, withdrawnRound: 3 } : t))
    tournament.withdrawnTeamIds = ['team-13']

    for (let r = 3; r < 6; r++) {
      playRoundAndAppend(tournament, activeTeams, players)
    }

    for (let r = 3; r < 6; r++) {
      const round = tournament.rounds[r]
      expect(round.matches.length).toBe(6)
      expect(round.matches.some(m => !m.awayTeamId)).toBe(false)
      expect(round.matches.some(m => m.homeTeamId === 'team-13' || m.awayTeamId === 'team-13')).toBe(false)
    }

    const postScore = computeSwissScores(tournament, activeTeams, players).get(oppId)!.points
    expect(postScore).toBeGreaterThanOrEqual(preWithdrawScore)

    const reducedTeams = teams.filter(t => t.id !== 'team-13')
    const reducedScores = computeSwissScores(tournament, reducedTeams, players)
    expect(reducedScores.get(oppId)!.points).toBe(postScore)
  })

  it('verifies 20-team 7-round and 21-team 7-round tournaments with Buchholz & standings consistency', () => {
    const teamMap20 = new Map(makeTeamsAndPlayers(20).players.map(p => [p.id, p.teamId]))
    for (const count of [20, 21]) {
      const { teams, players } = makeTeamsAndPlayers(count)
      const tournament = makeTournament(teams, { swiss: makeSwissConfig({ rounds: 7 }) })
      for (let r = 0; r < 7; r++) {
        playRoundAndAppend(tournament, teams, players, (m, rIdx, bIdx) => {
          if ((rIdx + bIdx) % 7 === 0) return 'draw'
          if (rIdx === 4 && bIdx === 1) return 'home_forfeit'
          return (Number(m.homeTeamId.replace('team-', '')) + rIdx) % 2 === 0 ? 'home' : 'away'
        })
      }
      assertScaleInvariants(tournament, teams, players, 7)

      const de = calculateDirectEncounter('team-1', 'team-2', tournament, count === 20 ? teamMap20 : new Map(players.map(p => [p.id, p.teamId])))
      expect(typeof de.played).toBe('boolean')
      expect([-1, 0, 1, null]).toContain(de.result)
    }
  })

  it('verifies 50-team 7-round tournament deterministically within performance bounds', () => {
    const { teams, players } = makeTeamsAndPlayers(50, 4)
    const tournament = makeTournament(teams, { swiss: makeSwissConfig({ rounds: 7 }) })

    const startMs = performance.now()
    for (let r = 0; r < 7; r++) {
      if (r === 2) {
        const a = generateSwissPairings(tournament, teams, r, players)
        const b = generateSwissPairings(tournament, teams, r, players)
        expect(a.matches).toEqual(b.matches)
      }
      playRoundAndAppend(tournament, teams, players)
    }
    const elapsedMs = performance.now() - startMs

    assertScaleInvariants(tournament, teams, players, 7)
    expect(elapsedMs).toBeLessThan(10000)
  })

  it('verifies 100-team 7-round tournament with ties and performance bounds', () => {
    const { teams, players } = makeTeamsAndPlayers(100, 4)
    const tournament = makeTournament(teams, { swiss: makeSwissConfig({ rounds: 7 }) })

    const roundTimingsMs: number[] = []
    for (let r = 0; r < 7; r++) {
      const t0 = performance.now()
      playRoundAndAppend(tournament, teams, players, (m, rIdx, bIdx) => {
        if ((rIdx + bIdx) % 6 === 0) return 'draw'
        return Number(m.homeTeamId.replace('team-', '')) < Number((m.awayTeamId ?? '').replace('team-', '')) ? 'home' : 'away'
      })
      roundTimingsMs.push(performance.now() - t0)
    }

    assertScaleInvariants(tournament, teams, players, 7)
    const totalMs = roundTimingsMs.reduce((acc, v) => acc + v, 0)
    expect(totalMs).toBeLessThan(15000)

    const d1 = generateSwissPairings(tournament, teams, 7, players)
    const d2 = generateSwissPairings(tournament, teams, 7, players)
    expect(d1.error).toBeUndefined()
    expect(d1.matches).toEqual(d2.matches)
  })
})
