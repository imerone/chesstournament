import { describe, expect, it } from 'vitest'
import {
  assignColorsForPair,
  computeIndividualSwissHistories,
  createIndividualSwissRound,
  generateIndividualSwissPairings,
  type IndividualSwissHistory,
} from '../individualSwiss'
import { calculateIndividualTournamentStandings, splitCategoryStandings } from '../individualStandings'
import { auditIndividualRoundPairings } from '../pairingValidation'
import { computeTournamentAnalytics } from '../analytics'
import { computeSwissScores } from '../swiss'
import { validateColorBalance } from '../swiss.validation'
import type { GameResult, Match, Participant, Round, SwissConfig, Tournament } from '../../types'

function buildParticipants(count: number, tournamentId = 't-audit'): Participant[] {
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1
    return {
      id: `p-${String(n).padStart(2, '0')}`,
      tournamentId,
      playerId: `global-${n}`,
      fullName: `Player ${String(n).padStart(2, '0')}`,
      studentId: `SID-${1000 + n}`,
      gender: n % 4 === 0 ? 'female' : 'male',
      university: 'Narxoz University',
      faculty: n % 2 === 0 ? 'DMD' : 'SE',
      academicYear: String((n % 4) + 1),
      rating: 2100 - idx * 25,
      club: 'Narxoz Chess',
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      registeredAt: '2026-01-01T00:00:00.000Z',
      checkedIn: true,
      seedingNumber: n,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as Participant
  })
}

function buildSwissTournament(
  participants: Participant[],
  roundsCount = 7,
  id = 't-audit',
  unplayedBuchholzMode: 'fide_virtual' | 'actual_points' = 'fide_virtual'
): Tournament {
  const swiss: SwissConfig = {
    rounds: roundsCount,
    points: { win: 1, draw: 0.5, loss: 0 },
    pairingMethod: 'dutch',
    avoidRematches: true,
    colorBalance: true,
    maxConsecutiveSameColor: 2,
    unplayedBuchholzMode,
    byeHandling: {
      enabled: true,
      points: 1,
      maxByesPerTeam: 1,
    },
    tiebreakOrder: ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter', 'drawing_of_lots'],
  }

  return {
    id,
    name: `Audit Swiss ${participants.length}P/${roundsCount}R`,
    date: '2026-04-10',
    venue: 'Narxoz Hall A',
    city: 'Almaty',
    tournamentType: 'individual',
    format: 'swiss',
    status: 'running',
    desksCount: 1,
    participantIds: participants.map((p) => p.id),
    teamIds: [],
    rounds: [],
    swiss,
    regulations: {
      timeControl: { baseMinutes: 15, incrementSeconds: 10 },
      categories: { separateMenAndWomen: true, minFemaleParticipantsForPrizes: 3 },
      schedule: [],
    },
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-10T00:00:00.000Z',
  } as unknown as Tournament
}

function scoreMatchResult(match: Match, result: GameResult): Match {
  const g = match.games[0]
  return {
    ...match,
    games: [
      {
        ...g,
        result,
      },
    ],
  }
}

function assertRoundInvariants(
  tournament: Tournament,
  participants: Participant[],
  round: Round,
  expectedDecisionsCount: number
) {
  const active = participants.filter((p) => p.registrationStatus === 'registered')
  const seen = new Set<string>()
  let byesInRound = 0

  for (const m of round.matches) {
    const g = m.games[0]
    if (m.awayTeamId === null || g.blackPlayerId === 'BYE') {
      byesInRound++
      expect(seen.has(g.whitePlayerId)).toBe(false)
      seen.add(g.whitePlayerId)
    } else {
      expect(g.whitePlayerId).toBeTruthy()
      expect(g.blackPlayerId).toBeTruthy()
      expect(g.whitePlayerId).not.toBe(g.blackPlayerId)
      expect(seen.has(g.whitePlayerId)).toBe(false)
      expect(seen.has(g.blackPlayerId)).toBe(false)
      seen.add(g.whitePlayerId)
      seen.add(g.blackPlayerId)
    }
  }

  expect(seen.size).toBe(active.length)
  expect(byesInRound).toBe(active.length % 2)
  expect(round.matches.length).toBe(expectedDecisionsCount)

  const audit = auditIndividualRoundPairings(tournament, round, participants)
  expect(audit.valid).toBe(true)
  expect(audit.report.summary.rematchCount).toBe(0)
  for (const b of audit.entries) {
    expect(b.isRematch).toBe(false)
    expect(b.pairingReason.length).toBeGreaterThan(5)
    expect(b.scoreGroupLabel.length).toBeGreaterThan(0)
    expect(b.whiteColorPreference.length).toBeGreaterThan(0)
  }

  const histories = computeIndividualSwissHistories(tournament, participants)
  for (const [pid, h] of histories.entries()) {
    expect(Math.abs(h.colorDiff), `${pid} colorDiff exceeds +-2`).toBeLessThanOrEqual(2)
    expect(h.consecutiveSameColor, `${pid} consecutive colors exceeds 2`).toBeLessThanOrEqual(2)
  }
}

describe('Curius Swiss Engine Full FIDE Dutch Audit & Regression Suite', () => {
  it('reproduces Narxoz Round 6 UNPLAYED bug: prevents Round 7 rematch AND excludes UNPLAYED from completion%', () => {
    const participants = buildParticipants(20, 't-narxoz-bug')
    participants[5].fullName = 'Malika Tursyn'
    participants[6].fullName = 'Adilet Kenzhebay'
    let tournament = buildSwissTournament(participants, 7, 't-narxoz-bug')

    for (let r = 1; r <= 6; r++) {
      const pairing = generateIndividualSwissPairings(tournament, participants, r)
      const rematches = pairing.pairings.filter((p) => p.isRematch).length
      expect(rematches).toBe(0)

      let round = createIndividualSwissRound(r, pairing)
      round = {
        ...round,
        status: 'completed',
        isLocked: true,
        matches: round.matches.map((m, idx) => {
          if (m.awayTeamId === null) return m
          if (r === 6 && idx === 3) return scoreMatchResult(m, 'UNPLAYED')
          if (r === 6 && idx === 7) return scoreMatchResult(m, '1-0F')
          const res: GameResult = (r + idx) % 5 === 0 ? '0.5-0.5' : (idx + r) % 2 === 0 ? '1-0' : '0-1'
          return scoreMatchResult(m, res)
        }),
      }
      tournament = { ...tournament, rounds: [...tournament.rounds, round] }
    }

    const r6UnplayedMatch = tournament.rounds[5].matches[3]
    const unplayedW = r6UnplayedMatch.games[0].whitePlayerId
    const unplayedB = r6UnplayedMatch.games[0].blackPlayerId

    const hBeforeR7 = computeIndividualSwissHistories(tournament, participants)
    expect(hBeforeR7.get(unplayedW)!.opponents.has(unplayedB)).toBe(true)
    expect(hBeforeR7.get(unplayedB)!.opponents.has(unplayedW)).toBe(true)
    expect(hBeforeR7.get(unplayedW)!.playedOpponents.has(unplayedB)).toBe(false)

    // Generate Round 7 — must NEVER rematch UNPLAYED Round 6 pair!
    const r7Pairing = generateIndividualSwissPairings(tournament, participants, 7)
    expect(r7Pairing.pairings.filter((p) => p.isRematch).length).toBe(0)

    const rematchedUnplayed = r7Pairing.pairings.some(
      (d) =>
        (d.whiteParticipantId === unplayedW && d.blackParticipantId === unplayedB) ||
        (d.whiteParticipantId === unplayedB && d.blackParticipantId === unplayedW)
    )
    expect(rematchedUnplayed).toBe(false)

    let r7 = createIndividualSwissRound(7, r7Pairing)
    r7 = {
      ...r7,
      status: 'completed',
      isLocked: true,
      matches: r7.matches.map((m, idx) => (m.awayTeamId === null ? m : scoreMatchResult(m, idx % 2 === 0 ? '1-0' : '0-1'))),
    }
    tournament = { ...tournament, rounds: [...tournament.rounds, r7] }

    const analytics = computeTournamentAnalytics(tournament, participants, [], [])
    expect(analytics.totalGames).toBe(70)
    expect(analytics.completedGames).toBe(69)
    expect(analytics.unplayedGames).toBe(1)
    expect(analytics.forfeitWins).toBe(1)
    expect(analytics.forfeits).toBe(1)
    expect(analytics.playedGames).toBe(68)
    expect(analytics.completionRatePct).toBe(99)
    expect(analytics.completionRatePct).toBeLessThan(100)
    expect(analytics.repeatEncounters).toBe(0)
    expect(analytics.resultsByRound[5].unplayed).toBe(1)
    expect(analytics.resultsByRound[5].forfeits).toBe(1)
    expect(analytics.resultsByRound[5].playedGames).toBe(8)
  })

  it('completes 20-player 7-round tournaments cleanly across varied result patterns with 0 rematches and valid colors/scores', () => {
    const patterns: Array<{
      name: string
      pickResult: (r: number, boardIdx: number) => GameResult
    }> = [
      {
        name: 'Top-board mixed decisive & draws',
        pickResult: (r, i) => ((r * 3 + i) % 4 === 0 ? '0.5-0.5' : (r + i) % 3 === 0 ? '0-1' : '1-0'),
      },
      {
        name: 'Heavy draws + upsets + Round 4 forfeit',
        pickResult: (r, i) => {
          if (r === 4 && i === 6) return '0-1F'
          if ((r + i) % 2 === 0) return '0.5-0.5'
          return i % 3 === 0 ? '0-1' : '1-0'
        },
      },
    ]

    for (const pattern of patterns) {
      const participants = buildParticipants(20, 't-20p')
      let tournament = buildSwissTournament(participants, 7, 't-20p')

      for (let r = 1; r <= 7; r++) {
        const pairing = generateIndividualSwissPairings(tournament, participants, r)
        const rematches = pairing.pairings.filter((p) => p.isRematch).length
        const colorViolations = pairing.warnings.filter((w) => w.code === 'COLOR_STREAK_VIOLATION').length
        expect(rematches, `${pattern.name} R${r}`).toBe(0)
        expect(colorViolations, `${pattern.name} R${r} colors`).toBe(0)

        let round = createIndividualSwissRound(r, pairing)
        round = {
          ...round,
          status: 'completed',
          isLocked: true,
          matches: round.matches.map((m, idx) => (m.awayTeamId === null ? m : scoreMatchResult(m, pattern.pickResult(r, idx)))),
        }
        tournament = { ...tournament, rounds: [...tournament.rounds, round] }
        assertRoundInvariants(tournament, participants, round, pairing.pairings.length)
      }

      const analytics = computeTournamentAnalytics(tournament, participants, [], [])
      expect(analytics.repeatEncounters).toBe(0)
      const standings = calculateIndividualTournamentStandings(tournament, participants, 'all')
      const totalPts = standings.reduce((s, st) => s + st.points, 0)
      expect(totalPts).toBeCloseTo(70, 5)
    }
  })

  it('completes 21-player 7-round tournament (odd player count, unique byes, late withdrawal) with 0 rematches', () => {
    const participants = buildParticipants(21, 't-21p')
    let tournament = buildSwissTournament(participants, 7, 't-21p')
    const byeRecipients = new Set<string>()

    for (let r = 1; r <= 7; r++) {
      if (r === 5) {
        participants[18] = { ...participants[18], registrationStatus: 'withdrawn' }
      }

      const pairing = generateIndividualSwissPairings(tournament, participants, r)
      expect(pairing.pairings.filter((p) => p.isRematch).length, `21P R${r}`).toBe(0)

      const byeDec = pairing.pairings.find((d) => d.isBye)
      const expectedActiveCount = r >= 5 ? 20 : 21
      if (expectedActiveCount % 2 === 1) {
        expect(byeDec).toBeDefined()
        expect(byeRecipients.has(byeDec!.whiteParticipantId)).toBe(false)
        byeRecipients.add(byeDec!.whiteParticipantId)
      } else {
        expect(byeDec).toBeUndefined()
      }

      let round = createIndividualSwissRound(r, pairing)
      round = {
        ...round,
        status: 'completed',
        isLocked: true,
        matches: round.matches.map((m, idx) =>
          m.awayTeamId === null ? m : scoreMatchResult(m, (r + idx) % 4 === 1 ? '0.5-0.5' : idx % 2 === 0 ? '1-0' : '0-1')
        ),
      }
      tournament = { ...tournament, rounds: [...tournament.rounds, round] }
      assertRoundInvariants(tournament, participants, round, pairing.pairings.length)
    }

    const analytics = computeTournamentAnalytics(tournament, participants, [], [])
    expect(analytics.repeatEncounters).toBe(0)
    expect(analytics.byes).toBe(4) // Rounds 1..4 had 21 active players
  })

  it('completes 32-player 7-round tournament (large multi-bracket S1/S2 solver) cleanly with 0 rematches', () => {
    const participants = buildParticipants(32, 't-32p')
    let tournament = buildSwissTournament(participants, 7, 't-32p')

    for (let r = 1; r <= 7; r++) {
      const pairing = generateIndividualSwissPairings(tournament, participants, r)
      expect(pairing.pairings.filter((p) => p.isRematch).length, `32P R${r}`).toBe(0)
      expect(pairing.warnings.filter((w) => w.code === 'COLOR_STREAK_VIOLATION').length, `32P R${r} colors`).toBe(0)

      let round = createIndividualSwissRound(r, pairing)
      round = {
        ...round,
        status: 'completed',
        isLocked: true,
        matches: round.matches.map((m, idx) =>
          m.awayTeamId === null ? m : scoreMatchResult(m, idx % 5 === 0 ? '0.5-0.5' : (idx + r) % 2 === 0 ? '1-0' : '0-1')
        ),
      }
      tournament = { ...tournament, rounds: [...tournament.rounds, round] }
      assertRoundInvariants(tournament, participants, round, pairing.pairings.length)
    }

    const analytics = computeTournamentAnalytics(tournament, participants, [], [])
    expect(analytics.totalGames).toBe(112)
    expect(analytics.completedGames).toBe(112)
    expect(analytics.completionRatePct).toBe(100)
    expect(analytics.repeatEncounters).toBe(0)
  })

  it('follows FIDE Dutch S1/S2 Round 1 and Art. 5.2.3 backwards color history tiebreak', () => {
    const participants = buildParticipants(20, 't-fide-ref')
    const tournament = buildSwissTournament(participants, 7, 't-fide-ref')

    // Round 1 S1={1..10} vs S2={11..20}
    const r1 = generateIndividualSwissPairings(tournament, participants, 1)
    expect(r1.pairings[0].whiteParticipantId).toBe('p-01')
    expect(r1.pairings[0].blackParticipantId).toBe('p-11')
    expect(r1.pairings[1].whiteParticipantId).toBe('p-12')
    expect(r1.pairings[1].blackParticipantId).toBe('p-02')

    // FIDE C.04.3 Art. 5.2.3 backwards color history comparison:
    // Both p-01 and p-02 have colorDiff=0, lastColor='B' (mild 'W' preference).
    // p-01 played ['B', 'W', 'W', 'B']; p-02 played ['W', 'B', 'W', 'B'].
    // Backwards check: R4=B/B, R3=W/W, R2 -> p-01 played W while p-02 played B.
    // Therefore p-02 gets White and p-01 gets Black.
    const histories = computeIndividualSwissHistories(tournament, participants)
    const testMap = new Map<string, IndividualSwissHistory>(histories)
    testMap.set('p-01', {
      ...histories.get('p-01')!,
      points: 2,
      whiteCount: 2,
      blackCount: 2,
      colorDiff: 0,
      lastColor: 'B',
      consecutiveSameColor: 1,
      colorHistory: ['B', 'W', 'W', 'B'],
      preferredColor: 'W',
      prefStrength: 'mild',
    })
    testMap.set('p-02', {
      ...histories.get('p-02')!,
      points: 2,
      whiteCount: 2,
      blackCount: 2,
      colorDiff: 0,
      lastColor: 'B',
      consecutiveSameColor: 1,
      colorHistory: ['W', 'B', 'W', 'B'],
      preferredColor: 'W',
      prefStrength: 'mild',
    })

    const pairResult = assignColorsForPair('p-01', 'p-02', testMap, 0, true, 2)
    expect(pairResult.white).toBe('p-02')
    expect(pairResult.black).toBe('p-01')
  })

  it('retries next eligible BYE candidate when lowest-score player would strand remaining subset', () => {
    const p9 = buildParticipants(9, 't-bye9')
    let t9 = buildSwissTournament(p9, 7, 't-bye9')

    const rSpecs: Array<Array<[string, string | null, GameResult]>> = [
      [
        ['p-02', 'p-04', '1-0'],
        ['p-05', 'p-03', '0-1'],
        ['p-06', 'p-09', '1-0'],
        ['p-07', 'p-08', '1-0'],
        ['p-01', null, 'BYE'],
      ],
      [
        ['p-02', 'p-06', '1-0'],
        ['p-04', 'p-07', '1-0'],
        ['p-05', 'p-09', '0-1'],
        ['p-01', 'p-08', '1-0'],
        ['p-03', null, 'BYE'],
      ],
      [
        ['p-02', 'p-03', '0.5-0.5'],
        ['p-04', 'p-09', '1-0'],
        ['p-05', 'p-08', '0-1'],
        ['p-01', 'p-07', '1-0'],
        ['p-06', null, 'BYE'],
      ],
      [
        ['p-02', 'p-08', '1-0'],
        ['p-04', 'p-03', '0-1'],
        ['p-05', 'p-06', '0-1'],
        ['p-01', 'p-09', '1-0'],
        ['p-07', null, 'BYE'],
      ],
      [
        ['p-02', 'p-09', '1-0'],
        ['p-04', 'p-06', '1-0'],
        ['p-05', 'p-07', '0-1'],
        ['p-01', 'p-03', '0.5-0.5'],
        ['p-08', null, 'BYE'],
      ],
      [
        ['p-02', 'p-07', '1-0'],
        ['p-04', 'p-08', '1-0'],
        ['p-05', 'p-01', '0-1'],
        ['p-03', 'p-06', '1-0'],
        ['p-09', null, 'BYE'],
      ],
    ]

    for (let r = 1; r <= 6; r++) {
      const roundId = `t-bye9-r${r}`
      const matches: Match[] = rSpecs[r - 1].map(([w, b, res], idx) => {
        const isBye = b === null
        const matchId = `${roundId}-m${idx + 1}`
        return {
          id: matchId,
          roundId,
          matchType: 'individual',
          boardNumber: idx + 1,
          homeTeamId: w,
          awayTeamId: b,
          games: [
            {
              id: `${roundId}-g${idx + 1}`,
              matchId,
              deskNumber: idx + 1,
              whitePlayerId: w,
              blackPlayerId: isBye ? 'BYE' : b!,
              result: res,
            },
          ],
        }
      })
      t9 = {
        ...t9,
        rounds: [
          ...t9.rounds,
          {
            id: roundId,
            roundNumber: r,
            status: 'completed',
            startTime: null,
            isLocked: true,
            matches,
          },
        ],
      }
    }

    // Giving BYE to lowest-ranked p-05 strands {p-02, p-04} competing for sole unplayed opponent p-01;
    // Engine must retry next eligible candidate (p-02 or p-04) to yield 0 rematches.
    const r7ByeRetry = generateIndividualSwissPairings(t9, p9, 7)
    expect(r7ByeRetry.pairings.filter((p) => p.isRematch).length).toBe(0)
    const byeDec = r7ByeRetry.pairings.find((d) => d.isBye)
    expect(byeDec).toBeDefined()
    expect(byeDec!.whiteParticipantId).not.toBe('p-05')
    expect(['p-02', 'p-04']).toContain(byeDec!.whiteParticipantId)
  })

  it('independently verifies Buchholz Cut-1, Full Buchholz, Wins, Direct Encounter, and category split', () => {
    const players = buildParticipants(6, 't-tb-exact')
    players[0].gender = 'male'
    players[1].gender = 'male'
    players[2].gender = 'female'
    players[3].gender = 'female'
    players[4].gender = 'female'
    players[5].gender = 'male'

    const makeFixedRound = (r: number, pairs: Array<[string, string, GameResult]>): Round => {
      const roundId = `t-tb-r${r}`
      return {
        id: roundId,
        roundNumber: r,
        status: 'completed',
        startTime: null,
        isLocked: true,
        matches: pairs.map(([w, b, res], i) => {
          const matchId = `m-${r}-${i + 1}`
          return {
            id: matchId,
            roundId,
            matchType: 'individual',
            boardNumber: i + 1,
            homeTeamId: w,
            awayTeamId: b,
            games: [
              {
                id: `g-${r}-${i + 1}`,
                matchId,
                deskNumber: i + 1,
                whitePlayerId: w,
                blackPlayerId: b,
                result: res,
              },
            ],
          }
        }),
      }
    }

    const rounds = [
      // R1: p1-p4 1-0, p2-p5 1-0, p3-p6 0.5-0.5
      makeFixedRound(1, [
        ['p-01', 'p-04', '1-0'],
        ['p-02', 'p-05', '1-0'],
        ['p-03', 'p-06', '0.5-0.5'],
      ]),
      // R2: p1-p2 0.5-0.5, p3-p4 1-0, p5-p6 1-0F
      makeFixedRound(2, [
        ['p-01', 'p-02', '0.5-0.5'],
        ['p-03', 'p-04', '1-0'],
        ['p-05', 'p-06', '1-0F'],
      ]),
      // R3: p1-p3 1-0, p2-p6 1-0, p4-p5 UNPLAYED
      makeFixedRound(3, [
        ['p-01', 'p-03', '1-0'],
        ['p-02', 'p-06', '1-0'],
        ['p-04', 'p-05', 'UNPLAYED'],
      ]),
    ]

    // 1) Verify 'actual_points' Buchholz (no FIDE virtual 0.5 adjustments)
    const tournamentActual: Tournament = {
      ...buildSwissTournament(players, 3, 't-tb-exact', 'actual_points'),
      rounds,
    }
    const actualStandings = calculateIndividualTournamentStandings(tournamentActual, players, 'all')
    const mapAct = new Map(actualStandings.map((s) => [s.participantId, s]))

    expect(mapAct.get('p-01')!.points).toBe(2.5)
    expect(mapAct.get('p-02')!.points).toBe(2.5)
    expect(mapAct.get('p-03')!.points).toBe(1.5)
    expect(mapAct.get('p-04')!.points).toBe(0.0)
    expect(mapAct.get('p-05')!.points).toBe(1.0)
    expect(mapAct.get('p-06')!.points).toBe(0.5)

    // p1 opps raw: p4 (0.0), p2 (2.5), p3 (1.5) => BH = 4.0, BH-C1 = 4.0
    expect(mapAct.get('p-01')!.buchholz).toBe(4.0)
    expect(mapAct.get('p-01')!.buchholzCut1).toBe(4.0)
    // p2 opps raw: p5 (1.0), p1 (2.5), p6 (0.5) => BH = 4.0, BH-C1 = 3.5
    expect(mapAct.get('p-02')!.buchholz).toBe(4.0)
    expect(mapAct.get('p-02')!.buchholzCut1).toBe(3.5)
    expect(actualStandings[0].participantId).toBe('p-01')
    expect(actualStandings[1].participantId).toBe('p-02')

    // 2) Verify 'fide_virtual' Buchholz adjustments (FIDE C.07 Art. 16.3.2 trailing UNPLAYED=0.5, Art. 16.4 own unplayed/forfeit=myRaw)
    const tournamentFide: Tournament = {
      ...buildSwissTournament(players, 3, 't-tb-exact', 'fide_virtual'),
      rounds,
    }
    const fideStandings = calculateIndividualTournamentStandings(tournamentFide, players, 'all')
    const mapFide = new Map(fideStandings.map((s) => [s.participantId, s]))
    // p4 had trailing R3 UNPLAYED -> adj(p4) = 0 + 0 + 0.5 = 0.5 => p1 BH = 0.5 + 2.5 + 1.5 = 4.5
    expect(mapFide.get('p-01')!.buchholz).toBe(4.5)
    // p5 had R2 1-0F (dummy myRaw=1.0) and R3 UNPLAYED (dummy myRaw=1.0) + R1 p2 (2.5) => BH = 2.5 + 1.0 + 1.0 = 4.5, BH-C1 = 3.5
    expect(mapFide.get('p-05')!.buchholz).toBe(4.5)
    expect(mapFide.get('p-05')!.buchholzCut1).toBe(3.5)

    // Category split honors 3-female threshold
    const cat = splitCategoryStandings(actualStandings, {
      separateMenAndWomen: true,
      divisionMode: 'combined_with_category_prizes',
      minFemaleParticipantsForPrizes: 3,
    })
    expect(cat.femalePrizesAwarded).toBe(true)
    expect(cat.women.map((f) => f.participantId)).toEqual(['p-03', 'p-05', 'p-04'])
    expect(cat.men.map((m) => m.participantId)).toEqual(['p-01', 'p-02', 'p-06'])

    // Analytics verification
    const analytics = computeTournamentAnalytics(tournamentActual, players, [], [])
    expect(analytics.totalGames).toBe(9)
    expect(analytics.playedGames).toBe(7)
    expect(analytics.forfeitWins).toBe(1)
    expect(analytics.unplayedGames).toBe(1)
    expect(analytics.completedGames).toBe(8)
    expect(analytics.completionRatePct).toBe(89)
  })

  it('resolves equal-score ties using Direct Encounter only when full tied group met OTB', () => {
    // 4-player fixture where tiebreak order starts with direct_encounter
    const players = buildParticipants(4, 't-de')
    const baseTournament = buildSwissTournament(players, 3, 't-de', 'actual_points')
    baseTournament.swiss!.tiebreakOrder = ['direct_encounter', 'buchholz_cut1', 'buchholz', 'wins', 'drawing_of_lots']

    const makeR = (r: number, pairs: Array<[string, string, GameResult]>): Round => {
      const roundId = `t-de-r${r}`
      return {
        id: roundId,
        roundNumber: r,
        status: 'completed',
        startTime: null,
        isLocked: true,
        matches: pairs.map(([w, b, res], i) => ({
          id: `de-m-${r}-${i}`,
          roundId,
          matchType: 'individual',
          boardNumber: i + 1,
          homeTeamId: w,
          awayTeamId: b,
          games: [{ id: `de-g-${r}-${i}`, matchId: `de-m-${r}-${i}`, deskNumber: 1, whitePlayerId: w, blackPlayerId: b, result: res }],
        })),
      }
    }

    // Complete 2-round table: p-03 finishes 2.0; p-02 & p-01 tie at 1.0 (p-02 beat p-01 OTB in R1)
    const tDirect: Tournament = {
      ...baseTournament,
      rounds: [
        makeR(1, [
          ['p-01', 'p-02', '0-1'], // p-02 beats p-01 OTB
          ['p-03', 'p-04', '1-0'],
        ]),
        makeR(2, [
          ['p-02', 'p-03', '0-1'], // p-03 = 2.0, p-02 = 1.0
          ['p-01', 'p-04', '1-0'], // p-01 = 1.0, p-04 = 0.0
        ]),
      ],
    }

    const standings = calculateIndividualTournamentStandings(tDirect, players, 'all')
    expect(standings[0].participantId).toBe('p-03')
    expect(standings[1].participantId).toBe('p-02')
    expect(standings[1].points).toBe(1.0)
    expect(standings[2].participantId).toBe('p-01')
    expect(standings[2].points).toBe(1.0)
    expect(standings[1].directEncounterApplied).toBe(true)
    expect(standings[1].directEncounterScore).toBe(1)
    expect(standings[2].directEncounterScore).toBe(0)
  })

  it('prefers strict Pass 1 [C1+C3] BYE candidate over Pass 2 C3 violation when both are in same lowest score group', () => {
    const p9 = buildParticipants(9, 't-bye-c3')
    const base = buildSwissTournament(p9, 5, 't-bye-c3')

    const makeMatch = (roundId: string, idx: number, w: string, b: string | null, res: GameResult): Match => ({
      id: `${roundId}-m${idx}`,
      roundId,
      matchType: 'individual',
      boardNumber: idx + 1,
      homeTeamId: w,
      awayTeamId: b,
      games: [{
        id: `${roundId}-g${idx}`,
        matchId: `${roundId}-m${idx}`,
        deskNumber: 1,
        whitePlayerId: w,
        blackPlayerId: b ?? 'BYE',
        result: res,
      }],
    })

    const t9: Tournament = {
      ...base,
      rounds: [
        {
          id: 'r1', roundNumber: 1, status: 'completed', startTime: null, isLocked: true,
          matches: [
            makeMatch('r1', 0, 'p-05', 'p-03', '0-1'),
            makeMatch('r1', 1, 'p-06', 'p-04', '0-1'),
            makeMatch('r1', 2, 'p-02', 'p-07', '1-0'),
            makeMatch('r1', 3, 'p-09', 'p-08', '1-0'),
            makeMatch('r1', 4, 'p-01', null, 'BYE'),
          ],
        },
        {
          id: 'r2', roundNumber: 2, status: 'completed', startTime: null, isLocked: true,
          matches: [
            makeMatch('r2', 0, 'p-03', 'p-06', '1-0'),
            makeMatch('r2', 1, 'p-04', 'p-07', '1-0'),
            makeMatch('r2', 2, 'p-01', 'p-05', '1-0'),
            makeMatch('r2', 3, 'p-02', 'p-08', '1-0'),
            makeMatch('r2', 4, 'p-09', null, 'BYE'),
          ],
        },
        {
          id: 'r3', roundNumber: 3, status: 'completed', startTime: null, isLocked: true,
          matches: [
            makeMatch('r3', 0, 'p-03', 'p-07', '1-0'),
            makeMatch('r3', 1, 'p-04', 'p-05', '1-0'),
            makeMatch('r3', 2, 'p-01', 'p-08', '1-0'),
            makeMatch('r3', 3, 'p-06', 'p-09', '0-1'),
            makeMatch('r3', 4, 'p-02', null, 'BYE'),
          ],
        },
      ],
    }

    const r4 = generateIndividualSwissPairings(t9, p9, 3)
    expect(r4.error).toBeUndefined()
    expect(r4.warnings.some((w) => w.code === 'COLOR_STREAK_RELAXED' || w.code === 'COLOR_STREAK_VIOLATION')).toBe(false)
    expect(r4.pairings.every((d) => !d.isRematch && d.colorPenalty < 50000)).toBe(true)
    const byeDec = r4.pairings.find((d) => d.isBye)
    expect(byeDec?.whiteParticipantId).not.toBe('p-08')
  })

  it('does not pollute colorHistory with fake Home colors when computing BYE scores in swiss.ts', () => {
    const participants = buildParticipants(5, 't-bye-color')
    const base = buildSwissTournament(participants, 3, 't-bye-color')
    const tWithBye: Tournament = {
      ...base,
      rounds: [
        {
          id: 'r1', roundNumber: 1, status: 'completed', startTime: null, isLocked: true,
          matches: [
            { id: 'm1', roundId: 'r1', matchType: 'individual', boardNumber: 1, homeTeamId: 'p-01', awayTeamId: 'p-02', games: [{ id: 'g1', matchId: 'm1', deskNumber: 1, whitePlayerId: 'p-01', blackPlayerId: 'p-02', result: '1-0' }] },
            { id: 'm2', roundId: 'r1', matchType: 'individual', boardNumber: 2, homeTeamId: 'p-03', awayTeamId: 'p-04', games: [{ id: 'g2', matchId: 'm2', deskNumber: 1, whitePlayerId: 'p-03', blackPlayerId: 'p-04', result: '1-0' }] },
            { id: 'm3', roundId: 'r1', matchType: 'individual', boardNumber: 3, homeTeamId: 'p-05', awayTeamId: null, games: [{ id: 'g3', matchId: 'm3', deskNumber: 1, whitePlayerId: 'p-05', blackPlayerId: 'BYE', result: 'BYE' }] },
          ],
        },
        {
          id: 'r2', roundNumber: 2, status: 'completed', startTime: null, isLocked: true,
          matches: [
            { id: 'm4', roundId: 'r2', matchType: 'individual', boardNumber: 1, homeTeamId: 'p-05', awayTeamId: 'p-01', games: [{ id: 'g4', matchId: 'm4', deskNumber: 1, whitePlayerId: 'p-05', blackPlayerId: 'p-01', result: '0-1' }] },
            { id: 'm5', roundId: 'r2', matchType: 'individual', boardNumber: 2, homeTeamId: 'p-02', awayTeamId: 'p-03', games: [{ id: 'g5', matchId: 'm5', deskNumber: 1, whitePlayerId: 'p-02', blackPlayerId: 'p-03', result: '0-1' }] },
          ],
        },
        {
          id: 'r3', roundNumber: 3, status: 'completed', startTime: null, isLocked: true,
          matches: [
            { id: 'm6', roundId: 'r3', matchType: 'individual', boardNumber: 1, homeTeamId: 'p-05', awayTeamId: 'p-02', games: [{ id: 'g6', matchId: 'm6', deskNumber: 1, whitePlayerId: 'p-05', blackPlayerId: 'p-02', result: '1-0' }] },
          ],
        },
      ],
    }

    const teams = participants.map((p) => ({ id: p.id, name: p.fullName, code: p.id, createdAt: p.createdAt }))
    const scores = computeSwissScores(tWithBye, teams)
    expect(scores.get('p-05')!.colorHistory).toEqual(['H', 'H'])
    const colorCheck = validateColorBalance(tWithBye, teams)
    expect(colorCheck.warnings).toEqual([])
  })
})
