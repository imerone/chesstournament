// ============================================================================
// PHASE 4 — SWISS PAIRING AUDIT & 20-PLAYER REPRODUCIBLE TEST SUITE (TASK 4)
// ============================================================================

import { describe, it, expect } from 'vitest'
import type { GameResult, Participant, Tournament } from '../../types'
import { buildTournamentInputFromPreset, getPresetById } from '../presets'
import { generateNextIndividualSwissRound } from '../individualSwiss'
import { auditIndividualRoundPairings, validateIndividualRoundPairings } from '../pairingValidation'
import { calculateIndividualTournamentStandings } from '../individualStandings'

function build20Players(): Participant[] {
  const now = '2026-11-27T10:00:00.000Z'
  return Array.from({ length: 20 }, (_, i) => ({
    id: `p-${String(i + 1).padStart(2, '0')}`,
    fullName: `Player ${String(i + 1).padStart(2, '0')}`,
    gender: i % 4 === 0 ? 'female' : 'male',
    rating: 2000 - i * 25,
    registrationStatus: 'registered',
    eligibilityStatus: 'verified',
    checkedIn: true,
    registeredAt: now,
    createdAt: now,
    updatedAt: now,
  }))
}

function makeSwissTournament(participants: Participant[], roundsCount = 5): Tournament {
  const preset = getPresetById('individual_swiss')!
  const input = buildTournamentInputFromPreset(preset)
  return {
    id: 'swiss-audit-20',
    name: '20-Player Swiss Audit Tournament',
    venue: 'Hall A',
    arbiter: 'IA Auditor',
    organization: 'Curius',
    date: '2026-11-29',
    tournamentType: 'individual',
    brandingTemplate: 'curius',
    format: 'swiss',
    status: 'running',
    rankingMode: 'points',
    colorMode: 'alternating',
    teamIds: [],
    participantIds: participants.map((p) => p.id),
    swiss: {
      ...input.swiss!,
      rounds: roundsCount,
      avoidRematches: true,
      colorBalance: true,
      maxConsecutiveSameColor: 2,
    },
    rounds: [],
    currentRoundIndex: 0,
    liveRoundIndex: 0,
    createdAt: '2026-11-27T10:00:00.000Z',
    updatedAt: '2026-11-27T10:00:00.000Z',
  }
}

describe('Phase 4 — Swiss Score-Group Audit & 20-Player Reproducible Scenario', () => {
  it('audits the mathematical consistency of 20 players (10 matches): 3 wins, 10 draws, 7 losses requires 2 double forfeits (0-0F)', () => {
    const players = build20Players()
    let tournament = makeSwissTournament(players, 5)

    // Round 1 generation (all 20 in Score Group 0)
    const r1Gen = generateNextIndividualSwissRound(tournament, players)
    expect('error' in r1Gen).toBe(false)
    if ('error' in r1Gen) throw new Error(r1Gen.error)

    const r1 = r1Gen.round
    expect(r1.matches).toHaveLength(10)

    // S1 (p-01..p-10) paired strictly against S2 (p-11..p-20), NOT 1v2 / 3v4 rating-adjacent!
    const b1Set = new Set([r1.matches[0].homeTeamId, r1.matches[0].awayTeamId])
    expect(b1Set.has('p-01')).toBe(true)
    expect(b1Set.has('p-11')).toBe(true)

    // Mathematically consistent 10-match fixture yielding 3 player wins + 10 player draws + 7 player losses = 20 player results:
    // Boards 1-3: decisive ('1-0', '0-1', '1-0') -> 3 player wins + 3 player losses
    // Boards 4-8: 5 drawn games ('0.5-0.5')    -> 10 player draw outcomes (5 White draws + 5 Black draws)
    // Boards 9-10: 2 double forfeits ('0-0F')  -> 4 player losses (0 wins, 4 losses)
    // Total player outcomes: 3 Wins + 10 Draws + 7 Losses = 20 outcomes across 10 matches!
    const boardResults: GameResult[] = [
      '1-0',
      '0-1',
      '1-0',
      '0.5-0.5',
      '0.5-0.5',
      '0.5-0.5',
      '0.5-0.5',
      '0.5-0.5',
      '0-0F',
      '0-0F',
    ]
    r1.matches.forEach((m, idx) => {
      m.games[0].result = boardResults[idx]
      m.games[0].verified = true
    })
    tournament = { ...tournament, rounds: [r1] }

    const standingsAfterR1 = calculateIndividualTournamentStandings(tournament, players, 'all')
    const totalWins = standingsAfterR1.reduce((s, r) => s + r.wins, 0)
    const totalDraws = standingsAfterR1.reduce((s, r) => s + r.draws, 0)
    const totalLosses = standingsAfterR1.reduce((s, r) => s + r.losses, 0)

    expect(totalWins).toBe(3)
    expect(totalDraws).toBe(10)
    expect(totalLosses).toBe(7)
    expect(totalWins + totalDraws + totalLosses).toBe(20)

    // Check score groups formed for Round 2: {1.0: 3 players, 0.5: 10 players, 0.0: 7 players}
    // Notice 1.0 (size 3 = odd!) requires 1 valid downfloater to 0.5 group!
    const r2Gen = generateNextIndividualSwissRound(tournament, players)
    expect('error' in r2Gen).toBe(false)
    if ('error' in r2Gen) throw new Error(r2Gen.error)

    const auditR2 = auditIndividualRoundPairings({ ...tournament, rounds: [r1, r2Gen.round] }, r2Gen.round, players)
    expect(auditR2.valid).toBe(true)
    expect(auditR2.report.summary.rematchCount).toBe(0)
    expect(auditR2.scoreGroups.map((g) => ({ score: g.score, count: g.count }))).toEqual([
      { score: 1, count: 3 },
      { score: 0.5, count: 10 },
      { score: 0, count: 7 },
    ])

    // Board 1 MUST pair two 1.0-point players (score group 1), NOT rating 1 vs rating 2 blindly
    expect(auditR2.entries[0].whitePrevScore).toBe(1)
    expect(auditR2.entries[0].blackPrevScore).toBe(1)

    // Remaining 1.0-point player MUST float down cleanly into 0.5 group (1 floater from 1->0.5, leaving 9 in 0.5 + 1 -> 2nd floater 0.5->0, pairing all 7 in 0 group)
    const floaters = auditR2.entries.filter((e) => e.whiteFloatStatus !== 'none')
    expect(floaters.length).toBeGreaterThanOrEqual(1)
    expect(floaters.length).toBeLessThanOrEqual(2)
  })

  it('executes full 5-round 20-player Swiss verifying zero rematches, score-group clustering, color balance, and audit trails per round', () => {
    const players = build20Players()
    let tournament = makeSwissTournament(players, 5)
    const pairedHistory = new Set<string>()

    for (let r = 0; r < 5; r++) {
      const gen = generateNextIndividualSwissRound(tournament, players)
      expect('error' in gen).toBe(false)
      if ('error' in gen) throw new Error(gen.error)

      const round = gen.round
      const tempTournament: Tournament = { ...tournament, rounds: [...tournament.rounds, round] }
      const audit = auditIndividualRoundPairings(tempTournament, round, players)

      expect(audit.valid).toBe(true)
      expect(audit.entries).toHaveLength(10)
      expect(audit.report.summary.rematchCount).toBe(0)
      expect(audit.report.summary.colorViolationsCount).toBe(0)

      // Every board must record deterministic pre-round audit details & non-rematch
      for (const entry of audit.entries) {
        expect(entry.validationPassed).toBe(true)
        expect(entry.isRematch).toBe(false)
        expect(Math.abs(entry.whitePrevScore - (entry.blackPrevScore ?? entry.whitePrevScore))).toBeLessThanOrEqual(1.5)
        const pairKey = [entry.whiteId, entry.blackId].sort().join(':')
        expect(pairedHistory.has(pairKey)).toBe(false)
        pairedHistory.add(pairKey)
      }

      // Record varied realistic results (White wins, Black wins, Draws)
      round.matches.forEach((m, idx) => {
        const res: GameResult = idx % 3 === 0 ? '0.5-0.5' : idx % 2 === 0 ? '1-0' : '0-1'
        m.games[0].result = res
        m.games[0].verified = true
      })
      tournament = { ...tournament, rounds: [...tournament.rounds, round] }
    }

    const finalStandings = calculateIndividualTournamentStandings(tournament, players, 'all')
    expect(finalStandings).toHaveLength(20)
    // Verify top scorer points sum consistency (total points awarded over 5 rounds * 10 games = 50.0 pts)
    const sumPoints = finalStandings.reduce((s, row) => s + row.points, 0)
    expect(sumPoints).toBe(50)
  })

  it('rejects repeated opponents strictly when avoidRematches is true and flags forced rematches in validation', () => {
    const players = build20Players().slice(0, 4)
    let tournament = makeSwissTournament(players, 5)

    // In a 4-player Swiss round-robin saturation occurs after 3 rounds
    for (let r = 0; r < 3; r++) {
      const gen = generateNextIndividualSwissRound(tournament, players)
      expect('error' in gen).toBe(false)
      if ('error' in gen) throw new Error(gen.error)
      gen.round.matches.forEach((m) => {
        m.games[0].result = '1-0'
      })
      tournament = { ...tournament, rounds: [...tournament.rounds, gen.round] }
    }

    // Round 4 MUST refuse to generate silently when every unique pair already happened
    const blocked = generateNextIndividualSwissRound(tournament, players)
    expect('error' in blocked).toBe(true)

    // Validation must explicitly flag a manual repeat pairing as invalid
    const forced = generateNextIndividualSwissRound(tournament, players, { allowForcedRematch: true })
    expect('error' in forced).toBe(false)
    if (!('error' in forced)) {
      const rep = validateIndividualRoundPairings({ ...tournament, rounds: [...tournament.rounds, forced.round] }, forced.round, players)
      expect(rep.valid).toBe(false)
      expect(rep.summary.rematchCount).toBeGreaterThanOrEqual(1)
    }
  })

  it('handles odd participant count (19 players) with fair lowest-rank bye allocation and zero double-byes', () => {
    const players = build20Players().slice(0, 19)
    let tournament = makeSwissTournament(players, 5)
    const byeRecipients = new Set<string>()

    for (let r = 0; r < 5; r++) {
      const gen = generateNextIndividualSwissRound(tournament, players)
      expect('error' in gen).toBe(false)
      if ('error' in gen) throw new Error(gen.error)
      const round = gen.round
      const byes = round.matches.filter((m) => m.awayTeamId === null)
      expect(byes).toHaveLength(1)
      expect(byeRecipients.has(byes[0].homeTeamId)).toBe(false)
      byeRecipients.add(byes[0].homeTeamId)

      round.matches.forEach((m) => {
        if (m.awayTeamId !== null) m.games[0].result = r % 2 === 0 ? '1-0' : '0-1'
      })
      tournament = { ...tournament, rounds: [...tournament.rounds, round] }
    }
  })
})
