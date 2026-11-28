// ============================================================================
// PHASE 2: INDIVIDUAL SWISS, TIEBREAKS & VALIDATION TESTS — Curius v3.0
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
  computeIndividualSwissHistories,
  generateIndividualKnockoutRounds,
  generateIndividualRoundRobinRounds,
  generateIndividualSwissPairings,
  generateNextIndividualSwissRound,
} from '../individualSwiss'
import {
  calculateIndividualTournamentStandings,
  splitCategoryStandings,
} from '../individualStandings'
import {
  exportRoundPairingsCsv,
  parseImportedIndividualPairings,
  validateIndividualRoundPairings,
} from '../pairingValidation'
import { buildTournamentInputFromPreset, getPresetById } from '../presets'
import type { GameResult, Participant, Round, Tournament } from '../../types'

function makeParticipants(count: number, opts?: { femaleCount?: number }): Participant[] {
  const now = '2026-11-26T10:00:00.000Z'
  const femaleCount = opts?.femaleCount ?? Math.floor(count / 2)
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${String(i + 1).padStart(3, '0')}`,
    fullName: `Player ${String(i + 1).padStart(3, '0')}`,
    studentId: `NRX2026-${100 + i}`,
    university: 'Narxoz University',
    faculty: 'SBIP',
    academicYear: 1,
    gender: i < femaleCount ? 'female' : 'male',
    rating: 2000 - i * 15,
    registeredAt: now,
    registrationStatus: 'registered',
    eligibilityStatus: 'verified',
    checkedIn: true,
    createdAt: now,
    updatedAt: now,
  }))
}

function makeIndividualSwissTournament(
  participants: Participant[],
  overrides: Partial<Tournament> = {}
): Tournament {
  const preset = getPresetById('presidents_cup_2026')!
  const input = buildTournamentInputFromPreset(preset, {
    arbiter: 'IA A. Kadyrov',
    participantIds: participants.map((p) => p.id),
  })
  return {
    id: 'tour-ind-1',
    name: input.name,
    description: input.description,
    venue: input.venue,
    arbiter: input.arbiter,
    organization: input.organization,
    date: input.date,
    tournamentType: 'individual',
    format: 'swiss',
    status: 'running',
    rankingMode: 'points',
    colorMode: 'alternating',
    teamIds: [],
    participantIds: participants.map((p) => p.id),
    rounds: [],
    currentRoundIndex: 0,
    liveRoundIndex: 0,
    swiss: input.swiss,
    regulations: input.regulations,
    createdAt: '2026-11-26T10:00:00.000Z',
    updatedAt: '2026-11-26T10:00:00.000Z',
    ...overrides,
  }
}

/** Deterministic outcome generator based on board index and round number */
function resolveRoundDeterministically(round: Round, roundIndex: number): Round {
  const cycle: GameResult[] = ['1-0', '0-1', '0.5-0.5']
  return {
    ...round,
    isLocked: true,
    status: 'completed',
    matches: round.matches.map((m, idx) => ({
      ...m,
      games: m.games.map((g) => ({
        ...g,
        result: m.awayTeamId === null ? 'BYE' : cycle[(idx + roundIndex) % cycle.length],
      })),
    })),
  }
}

// ============================================================================
// DETERMINISTIC SWISS PAIRING & INVARIANTS
// ============================================================================

describe('Individual Dutch Swiss Pairing Engine', () => {
  it('produces 100% deterministic pairings for identical inputs', () => {
    const participants = makeParticipants(16)
    const t = makeIndividualSwissTournament(participants)

    const p1 = generateIndividualSwissPairings(t, participants, 0)
    const p2 = generateIndividualSwissPairings(t, participants, 0)

    expect(p1.error).toBeUndefined()
    expect(p1.pairings).toEqual(p2.pairings)
    // Round 1 Dutch S1/S2: Board 1 is #1 vs #9
    expect(p1.pairings[0].whiteParticipantId).toBe('p-001')
    expect(p1.pairings[0].blackParticipantId).toBe('p-009')
  })

  it('completes 7-round tournament for 20, 25 (odd), and 64 participants with zero rematches and bounded colors', () => {
    for (const count of [20, 25, 64]) {
      const participants = makeParticipants(count)
      let tour = makeIndividualSwissTournament(participants)

      for (let r = 0; r < 7; r++) {
        const gen = generateNextIndividualSwissRound(tour, participants)
        expect('round' in gen).toBe(true)
        if (!('round' in gen)) break

        // Validate pairings with pairingValidation
        const val = validateIndividualRoundPairings(tour, gen.round, participants)
        expect(val.errors).toEqual([])
        expect(val.valid).toBe(true)

        const resolved = resolveRoundDeterministically(gen.round, r)
        tour = { ...tour, rounds: [...tour.rounds, resolved] }
      }

      expect(tour.rounds).toHaveLength(7)

      const histories = computeIndividualSwissHistories(tour, participants)
      for (const h of histories.values()) {
        // Max 1 bye
        expect(h.byeCount).toBeLessThanOrEqual(1)
        // Color balance within [-2, +2]
        expect(Math.abs(h.colorDiff)).toBeLessThanOrEqual(2)
        // No 3-in-a-row same color
        for (let i = 2; i < h.colorHistory.length; i++) {
          const threeSame =
            h.colorHistory[i] === h.colorHistory[i - 1] &&
            h.colorHistory[i - 1] === h.colorHistory[i - 2]
          expect(threeSame).toBe(false)
        }
      }
    }
  })

  it('handles edge cases: N=1 fails gracefully, N=2 pairs once then stops on rematch prohibition', () => {
    const p1 = makeParticipants(1)
    const t1 = makeIndividualSwissTournament(p1)
    const res1 = generateNextIndividualSwissRound(t1, p1)
    expect('error' in res1).toBe(true)

    const p2 = makeParticipants(2)
    let t2 = makeIndividualSwissTournament(p2)
    const r1 = generateNextIndividualSwissRound(t2, p2)
    expect('round' in r1).toBe(true)
    if (!('round' in r1)) return
    t2 = { ...t2, rounds: [resolveRoundDeterministically(r1.round, 0)] }

    // Round 2 with 2 players would force a rematch -> MUST stop with error
    const r2Blocked = generateNextIndividualSwissRound(t2, p2)
    expect('error' in r2Blocked).toBe(true)

    // With explicit arbiter override -> allowed with warning
    const r2Override = generateNextIndividualSwissRound(t2, p2, { allowForcedRematch: true })
    expect('round' in r2Override).toBe(true)
    if ('round' in r2Override) {
      expect(r2Override.warnings.some((w) => w.code === 'FORCED_REMATCH_AUTHORIZED')).toBe(true)
    }
  })

  it('assigns bye to lowest-ranked player without prior bye and excludes withdrawn players', () => {
    const participants = makeParticipants(5)
    let tour = makeIndividualSwissTournament(participants)

    // Round 1: p-005 (lowest rating) gets bye
    const r1 = generateNextIndividualSwissRound(tour, participants)
    if (!('round' in r1)) throw new Error('R1 failed')
    const bye1 = r1.round.matches.find((m) => m.awayTeamId === null)
    expect(bye1?.homeTeamId).toBe('p-005')

    // Complete R1 with p-001 beating p-003, p-002 drawing p-004
    const resolvedR1: Round = {
      ...r1.round,
      isLocked: true,
      matches: r1.round.matches.map((m) => ({
        ...m,
        games: m.games.map((g) => ({
          ...g,
          result:
            m.awayTeamId === null
              ? 'BYE'
              : m.homeTeamId === 'p-001'
                ? '1-0'
                : '0.5-0.5',
        })),
      })),
    }
    tour = { ...tour, rounds: [resolvedR1] }

    // Withdraw p-004 -> remaining active = 4 (even, no bye!)
    const withWithdrawal = participants.map((p) =>
      p.id === 'p-004' ? { ...p, registrationStatus: 'withdrawn' as const } : p
    )
    const r2 = generateNextIndividualSwissRound(tour, withWithdrawal)
    if (!('round' in r2)) throw new Error('R2 failed')
    const allInR2 = r2.round.matches.flatMap((m) => [m.homeTeamId, m.awayTeamId])
    expect(allInR2).not.toContain('p-004')
    expect(r2.round.matches.every((m) => m.awayTeamId !== null)).toBe(true)

    // Round 1 results for p-004 still remain for p-002's Buchholz!
    const standings = calculateIndividualTournamentStandings(tour, withWithdrawal, 'all')
    const p2Standing = standings.find((s) => s.participantId === 'p-002')!
    expect(p2Standing.points).toBe(0.5)
    expect(p2Standing.buchholz).toBeGreaterThan(0)
  })

  it('supports late registration before round 2', () => {
    const initial = makeParticipants(4)
    let tour = makeIndividualSwissTournament(initial)
    const r1 = generateNextIndividualSwissRound(tour, initial)
    if (!('round' in r1)) throw new Error('R1 failed')
    tour = { ...tour, rounds: [resolveRoundDeterministically(r1.round, 0)] }

    // Late participant added
    const latePlayer = makeParticipants(1)[0]
    latePlayer.id = 'p-late'
    latePlayer.fullName = 'Late Entrant'
    const updatedParticipants = [...initial, latePlayer]
    tour = { ...tour, participantIds: updatedParticipants.map((p) => p.id) }

    const r2 = generateNextIndividualSwissRound(tour, updatedParticipants)
    expect('round' in r2).toBe(true)
    if (!('round' in r2)) return
    const pairedIds = r2.round.matches.flatMap((m) => [m.homeTeamId, m.awayTeamId])
    expect(pairedIds).toContain('p-late')
  })

  it('blocks next round if previous round has unresolved/disputed games unless arbiter overrides', () => {
    const participants = makeParticipants(4)
    let tour = makeIndividualSwissTournament(participants)
    const r1 = generateNextIndividualSwissRound(tour, participants)
    if (!('round' in r1)) throw new Error('R1 failed')
    tour = { ...tour, rounds: [r1.round] } // null results

    const blocked = generateNextIndividualSwissRound(tour, participants)
    expect('error' in blocked).toBe(true)

    const allowed = generateNextIndividualSwissRound(tour, participants, {
      allowIncompletePreviousRound: true,
    })
    expect('round' in allowed).toBe(true)
  })
})

// ============================================================================
// OFFICIAL TIEBREAKERS & RESULT SEMANTICS
// ============================================================================

describe('Individual Tiebreaks & Result Semantics', () => {
  function buildCustomRounds(
    specs: Array<Array<{ w: string; b: string | null; res: GameResult | null }>>
  ): Round[] {
    return specs.map((games, idx) => ({
      id: `r-${idx + 1}`,
      roundNumber: idx + 1,
      status: 'completed',
      startTime: null,
      isLocked: true,
      matches: games.map((g, gi) => ({
        id: `m-${idx + 1}-${gi + 1}`,
        roundId: `r-${idx + 1}`,
        matchType: 'individual',
        boardNumber: gi + 1,
        homeTeamId: g.w,
        awayTeamId: g.b,
        games: [
          {
            id: `g-${idx + 1}-${gi + 1}`,
            matchId: `m-${idx + 1}-${gi + 1}`,
            deskNumber: gi + 1,
            whitePlayerId: g.w,
            blackPlayerId: g.b ?? 'BYE',
            result: g.res ?? (g.b === null ? 'BYE' : null),
          },
        ],
      })),
    }))
  }

  it('applies Buchholz Cut-1 BEFORE Full Buchholz BEFORE Wins', () => {
    // Construct 6 players over 2 rounds where A and B both score 1.5/2:
    // Opponents of A: C (scores 2.0), D (scores 0.0) -> BH = 2.0, Cut-1 = 2.0
    // Opponents of B: E (scores 1.0), F (scores 1.0) -> BH = 2.0, Cut-1 = 1.0
    // Both have equal points (1.5) and equal Full Buchholz (2.0),
    // but A has higher Buchholz Cut-1 (2.0 > 1.0) -> A must rank #1!
    const participants = makeParticipants(6)
    const tour = makeIndividualSwissTournament(participants, {
      swiss: {
        rounds: 2,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        unplayedBuchholzMode: 'actual_points',
        byeHandling: { enabled: false, points: 1, maxByesPerTeam: 1 },
        tiebreakOrder: ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter', 'drawing_of_lots'],
      },
      rounds: buildCustomRounds([
        [
          { w: 'p-001', b: 'p-003', res: '0.5-0.5' }, // A draws C
          { w: 'p-002', b: 'p-005', res: '0.5-0.5' }, // B draws E
          { w: 'p-004', b: 'p-006', res: '0-1' },     // D loses to F (D=0, F=1)
        ],
        [
          { w: 'p-001', b: 'p-004', res: '1-0' },     // A beats D (A=1.5, D=0)
          { w: 'p-002', b: 'p-006', res: '1-0' },     // B beats F (B=1.5, F=1)
          { w: 'p-003', b: 'p-005', res: '1-0' },     // C beats E (C=1.5? wait C had 0.5+1=1.5! Let's check!)
        ],
      ]),
    })

    // Wait: C got 0.5 + 1 = 1.5, E got 0.5 + 0 = 0.5. Let's inspect standings math!
    const standings = calculateIndividualTournamentStandings(tour, participants, 'all')
    const a = standings.find((s) => s.participantId === 'p-001')!
    const b = standings.find((s) => s.participantId === 'p-002')!
    // A opponents: C (1.5) and D (0.0) -> BH = 1.5, Cut1 = 1.5
    // B opponents: E (0.5) and F (1.0) -> BH = 1.5, Cut1 = 1.0
    expect(a.points).toBe(1.5)
    expect(b.points).toBe(1.5)
    expect(a.buchholz).toBe(1.5)
    expect(b.buchholz).toBe(1.5)
    expect(a.buchholzCut1).toBe(1.5)
    expect(b.buchholzCut1).toBe(1.0)
    // A ranks ahead of B strictly due to Buchholz Cut-1!
    expect(a.rank).toBeLessThan(b.rank)
  })

  it('distinguishes 0.5-0.5 (draw), 0-0F (double forfeit), UNPLAYED, and 1-0F', () => {
    const participants = makeParticipants(4)
    const tour = makeIndividualSwissTournament(participants, {
      rounds: buildCustomRounds([
        [
          { w: 'p-001', b: 'p-002', res: '0.5-0.5' }, // Draw: 0.5 each
          { w: 'p-003', b: 'p-004', res: '0-0F' },    // Double forfeit: 0 each, 1 loss each
        ],
        [
          { w: 'p-001', b: 'p-003', res: '1-0F' },    // White forfeit win: p1=1.5, p3=0
          { w: 'p-002', b: 'p-004', res: 'UNPLAYED' },// Unplayed: p2=0.5, p4=0 (not counted as draw or loss)
        ],
      ]),
    })

    const standings = calculateIndividualTournamentStandings(tour, participants, 'all')
    const p1 = standings.find((s) => s.participantId === 'p-001')!
    const p2 = standings.find((s) => s.participantId === 'p-002')!
    const p3 = standings.find((s) => s.participantId === 'p-003')!
    const p4 = standings.find((s) => s.participantId === 'p-004')!

    expect(p1.points).toBe(1.5)
    expect(p1.forfeitWins).toBe(1)
    expect(p2.points).toBe(0.5)
    expect(p2.unplayed).toBe(1)
    expect(p2.draws).toBe(1)
    expect(p3.points).toBe(0)
    expect(p3.doubleForfeits).toBe(1)
    expect(p3.forfeitLosses).toBe(1)
    expect(p4.points).toBe(0)
    expect(p4.unplayed).toBe(1)
    expect(p4.doubleForfeits).toBe(1)
  })

  it('applies Direct Encounter only when tied group met each other, and supports Drawing of Lots', () => {
    const participants = makeParticipants(2)
    const tour = makeIndividualSwissTournament(participants, {
      swiss: {
        rounds: 1,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        unplayedBuchholzMode: 'actual_points',
        byeHandling: { enabled: false, points: 1, maxByesPerTeam: 1 },
        tiebreakOrder: ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter', 'drawing_of_lots'],
      },
      rounds: buildCustomRounds([
        [{ w: 'p-001', b: 'p-002', res: '0.5-0.5' }],
      ]),
    })

    // Tied after DE (drawn) with no Drawing of Lots -> shared rank label "1-2"
    const tiedStandings = calculateIndividualTournamentStandings(tour, participants, 'all')
    expect(tiedStandings[0].directEncounterApplied).toBe(true)
    expect(tiedStandings[0].tiedRankLabel).toBe('1-2')
    expect(tiedStandings[1].tiedRankLabel).toBe('1-2')

    // Now arbiter records Drawing of Lots favoring p-002 over p-001
    const withLots: Tournament = {
      ...tour,
      swiss: {
        ...tour.swiss!,
        drawingOfLots: [
          {
            id: 'lot-1',
            groupScore: 0.5,
            tiedEntityIds: ['p-001', 'p-002'],
            orderedEntityIds: ['p-002', 'p-001'],
            recordedBy: 'IA A. Kadyrov',
            recordedAt: '2026-11-29T14:15:00Z',
            note: 'Coin toss per regulation Art. 5',
          },
        ],
      },
    }
    const resolvedStandings = calculateIndividualTournamentStandings(withLots, participants, 'all')
    expect(resolvedStandings[0].participantId).toBe('p-002')
    expect(resolvedStandings[0].tiedRankLabel).toBe('1')
    expect(resolvedStandings[1].participantId).toBe('p-001')
    expect(resolvedStandings[1].tiedRankLabel).toBe('2')
  })

  it('splits Men/Women classifications and flags < 3 women female prize rule', () => {
    const participants = makeParticipants(6, { femaleCount: 2 }) // Only 2 women
    const tour = makeIndividualSwissTournament(participants, {
      rounds: buildCustomRounds([
        [
          { w: 'p-001', b: 'p-004', res: '1-0' },
          { w: 'p-002', b: 'p-005', res: '0.5-0.5' },
          { w: 'p-003', b: 'p-006', res: '1-0' },
        ],
      ]),
    })

    const overall = calculateIndividualTournamentStandings(tour, participants, 'all')
    const bundle = splitCategoryStandings(overall, tour.regulations?.categories)

    expect(bundle.women).toHaveLength(2)
    expect(bundle.men).toHaveLength(4)
    expect(bundle.femalePrizesAwarded).toBe(false)
    expect(bundle.femalePrizeNotice).toContain('NOT awarded')

    // With 3 women -> eligible
    const p3Women = makeParticipants(6, { femaleCount: 3 })
    const t3 = makeIndividualSwissTournament(p3Women, { rounds: tour.rounds })
    const bundle3 = splitCategoryStandings(
      calculateIndividualTournamentStandings(t3, p3Women, 'all'),
      t3.regulations?.categories
    )
    expect(bundle3.femalePrizesAwarded).toBe(true)
    expect(bundle3.femalePrizeNotice).toBeNull()
  })
})

// ============================================================================
// CSV PAIRING EXPORT / IMPORT & INDIVIDUAL RR/KO
// ============================================================================

describe('Pairing Export/Import & Individual RR/KO', () => {
  it('exports and re-imports pairings accurately via CSV', () => {
    const participants = makeParticipants(4)
    const tour = makeIndividualSwissTournament(participants)
    const r1 = generateNextIndividualSwissRound(tour, participants)
    if (!('round' in r1)) throw new Error('R1 failed')

    const csv = exportRoundPairingsCsv(r1.round, participants)
    const parsed = parseImportedIndividualPairings(csv, participants, 1)
    expect(parsed.errors).toEqual([])
    expect(parsed.round?.matches).toHaveLength(2)
  })

  it('generates valid Individual Round Robin and Knockout brackets', () => {
    const participants = makeParticipants(5)
    const rr = generateIndividualRoundRobinRounds(participants, 1)
    expect(rr).toHaveLength(5) // Odd 5 -> 5 rounds with 1 bye each

    const ko = generateIndividualKnockoutRounds(participants, {
      doubleElim: false,
      bracketReset: false,
      seeding: 'order',
    })
    expect(ko).toHaveLength(3) // Next pow2 = 8 -> 3 rounds
  })

  it('distinguishes unverified categories from definitively not-awarded female prizes', () => {
    const unspecifiedParticipants = makeParticipants(3).map((p) => ({
      ...p,
      gender: 'unspecified' as const,
    }))
    const tour = makeIndividualSwissTournament(unspecifiedParticipants)
    const standings = calculateIndividualTournamentStandings(tour, unspecifiedParticipants, 'all')
    const bundle = splitCategoryStandings(standings, {
      separateMenAndWomen: true,
      minFemaleParticipantsForPrizes: 3,
      divisionMode: 'combined_with_category_prizes',
    })

    expect(bundle.categoriesVerified).toBe(false)
    expect(bundle.unspecifiedCount).toBe(3)
    expect(bundle.femalePrizesAwarded).toBe(false)
    expect(bundle.femalePrizesStatus).toBe('unverified')
    expect(bundle.femalePrizeNotice).toContain('Category verification pending')
    expect(bundle.femalePrizeNotice).not.toContain('NOT awarded')
  })
})
