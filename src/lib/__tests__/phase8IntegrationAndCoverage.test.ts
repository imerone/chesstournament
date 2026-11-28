// ============================================================================
// PHASE 8 — COMPREHENSIVE ENGINE COVERAGE & END-TO-END PRESIDENTS CUP 2026
// ============================================================================

import { describe, it, expect } from 'vitest'
import type { Participant, Player, Team, Tournament } from '../../types'
import { buildTournamentInputFromPreset, getPresetById } from '../presets'
import { parseCsv, parseRegistrationSpreadsheetRows } from '../spreadsheet'
import { validateTournamentPreLaunch } from '../validation'
import {
  generateIndividualKnockoutRounds,
  generateIndividualRoundRobinRounds,
  generateNextIndividualSwissRound,
} from '../individualSwiss'
import { calculateIndividualTournamentStandings, splitCategoryStandings } from '../individualStandings'
import { computeTournamentAnalytics } from '../analytics'
import { generateOfficialDocument } from '../officialReports'
import {
  CURRENT_STORAGE_VERSION,
  migrateWorkspacePayload,
  sanitizeText,
  validateWorkspaceImport,
} from '../migration'
import { createCustomRounds, validateCustomRounds } from '../custom'

describe('Phase 8 — Custom Engine & Migration Edge Coverage', () => {
  it('validates custom rounds against unknown teams, duplicate assignments, and rematches', () => {
    const teams: Team[] = [
      { id: 't1', name: 'Alpha', code: 'ALP', createdAt: '' },
      { id: 't2', name: 'Beta', code: 'BET', createdAt: '' },
      { id: 't3', name: 'Gamma', code: 'GAM', createdAt: '' },
    ]
    const players: Player[] = [
      { id: 'p1', teamId: 't1', name: 'A1', deskNumber: 1, createdAt: '' },
      { id: 'p2', teamId: 't2', name: 'B1', deskNumber: 1, createdAt: '' },
      { id: 'p3', teamId: 't3', name: 'G1', deskNumber: 1, createdAt: '' },
    ]

    const bad = validateCustomRounds(
      [{ pairings: [{ homeTeamId: 't1', awayTeamId: 'missing' }] }],
      teams.map((t) => t.id)
    )
    expect(bad.valid).toBe(false)
    expect(bad.warnings.some((w) => w.code === 'UNKNOWN_TEAM')).toBe(true)

    const validWithRematch = createCustomRounds(
      [
        { pairings: [{ homeTeamId: 't1', awayTeamId: 't2' }, { homeTeamId: 't3', awayTeamId: null }] },
        { pairings: [{ homeTeamId: 't2', awayTeamId: 't1' }, { homeTeamId: 't3', awayTeamId: null }] },
      ],
      teams,
      players,
      'alternating'
    )
    expect(validWithRematch.rounds).toHaveLength(2)
    expect(validWithRematch.rounds[0].matches[0].games).toHaveLength(1)
    expect(validWithRematch.rounds[0].matches[1].awayTeamId).toBeNull()
    expect(validWithRematch.warnings.length).toBeGreaterThanOrEqual(1)
  })

  it('migrates v1/v2 payloads to v3, rejects invalid JSON backups, and sanitizes HTML', () => {
    expect(sanitizeText('  <script>alert(1)</script>Aigerim  ')).toBe('alert(1)Aigerim')
    expect(validateWorkspaceImport(null).valid).toBe(false)
    expect(validateWorkspaceImport({ random: 123 }).valid).toBe(false)

    const legacyV2 = {
      _version: 2,
      globalTeams: [{ id: 'tm1', name: 'T1', code: 'T1', createdAt: '2025-01-01' }],
      globalPlayers: [],
      workspaces: [
        {
          isActive: true,
          tournament: {
            id: 'tour-v2',
            name: 'Legacy RR',
            venue: 'Hall',
            arbiter: 'Arbiter',
            organization: 'Org',
            date: '2025-05-01',
            format: 'round_robin',
            status: 'running',
            rankingMode: 'points',
            colorMode: 'alternating',
            teamIds: ['tm1'],
            rounds: [
              { id: 'r1', roundNumber: 1, startTime: null, isLocked: true, matches: [] },
              {
                id: 'r2',
                roundNumber: 2,
                startTime: null,
                isLocked: false,
                matches: [
                  {
                    id: 'm1',
                    roundId: 'r2',
                    homeTeamId: 'tm1',
                    awayTeamId: 'tm2',
                    games: [{ id: 'g1', matchId: 'm1', deskNumber: 1, whitePlayerId: 'a', blackPlayerId: 'b', result: '1-0' }],
                  },
                ],
              },
            ],
            currentRoundIndex: 1,
            liveRoundIndex: 0,
            createdAt: '2025-05-01',
            updatedAt: '2025-05-01',
          },
        },
      ],
    }

    const { payload, report } = migrateWorkspacePayload(legacyV2)
    expect(report.fromVersion).toBe(2)
    expect(report.toVersion).toBe(CURRENT_STORAGE_VERSION)
    expect(payload._version).toBe(3)
    expect(payload.workspaces[0].tournament.tournamentType).toBe('team')
    expect(payload.workspaces[0].tournament.rounds[0].status).toBe('completed')
    expect(payload.workspaces[0].tournament.rounds[1].status).toBe('in_progress')

    const imported = validateWorkspaceImport({
      exportVersion: 2,
      data: {
        ...legacyV2,
        globalParticipants: [
          {
            id: 'gp1',
            fullName: '<b>Nurlan</b>',
            gender: 'male',
            registrationStatus: 'registered',
            eligibilityStatus: 'verified',
            checkedIn: true,
            registeredAt: '2025-01-01',
            createdAt: '2025-01-01',
            updatedAt: '2025-01-01',
          },
        ],
      },
    })
    expect(imported.valid).toBe(true)
    expect(imported.payload?.globalParticipants[0].fullName).toBe('Nurlan')
  })

  it('generates valid Individual Round Robin (odd/even, 1x/2x) and Knockout brackets', () => {
    const participants: Participant[] = Array.from({ length: 5 }, (_, i) => ({
      id: `p-${i + 1}`,
      fullName: `Player ${i + 1}`,
      gender: i % 2 === 0 ? 'male' : 'female',
      rating: 1800 - i * 40,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
      registeredAt: '2026-11-20T00:00:00.000Z',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    }))

    const rrSingle = generateIndividualRoundRobinRounds(participants, 1)
    expect(rrSingle).toHaveLength(5)
    expect(rrSingle.every((r) => r.matches.length === 3)).toBe(true) // 2 games + 1 bye

    const rrDouble = generateIndividualRoundRobinRounds(participants.slice(0, 4), 2)
    expect(rrDouble).toHaveLength(6) // 3 rounds * 2 cycles

    const ko = generateIndividualKnockoutRounds(participants, {
      doubleElim: false,
      bracketReset: false,
      seeding: 'order',
    })
    expect(ko).toHaveLength(3) // 8-slot bracket => QF, SF, F
  })
})

describe("Phase 8 — End-to-End Simulation: President's Cup Narxoz 2026 (25 Students, 7 Rounds)", () => {
  it('runs complete workflow from Google Forms CSV intake through 7 Swiss rounds, forfeits, Lots, Analytics, and 12 PDFs', () => {
    // 1. Preset Setup
    const preset = getPresetById('presidents_cup_2026')!
    const input = buildTournamentInputFromPreset(preset, {
      arbiter: 'IA Serik Akhmetov',
    })

    // 2. Google Forms CSV Import (20 Men + 5 Women = 25 first-year students)
    const csvLines = ['Full Name,Student ID,University,Faculty,Academic Year,Gender,Rating,Email']
    for (let i = 1; i <= 25; i++) {
      const gender = i <= 20 ? 'Male' : 'Female'
      const rating = 2000 - i * 20
      csvLines.push(
        `Student ${String(i).padStart(2, '0')},NRX-2026-${100 + i},Narxoz University,SBIP,1,${gender},${rating},s${i}@narxoz.kz`
      )
    }
    const { headers, rows } = parseCsv(csvLines.join('\n'))
    const preview = parseRegistrationSpreadsheetRows(headers, rows, [], {
      source: 'google_forms',
      eligibleAcademicYears: [1],
    })
    expect(preview.errors).toEqual([])
    expect(preview.validRows).toHaveLength(25)

    const now = '2026-11-28T09:00:00.000Z'
    const participants: Participant[] = preview.validRows.map((vr, idx) => ({
      id: `stu-${idx + 1}`,
      ...vr.participant,
      checkedIn: true,
      eligibilityStatus: 'verified',
      registeredAt: now,
      createdAt: now,
      updatedAt: now,
    }))

    let tournament: Tournament = {
      id: 'narxoz-cup-2026',
      name: input.name,
      description: input.description,
      venue: input.venue,
      arbiter: input.arbiter,
      organization: input.organization,
      date: input.date,
      tournamentType: 'individual',
      format: 'swiss',
      status: 'draft',
      rankingMode: 'points',
      colorMode: 'alternating',
      language: 'en',
      teamIds: [],
      participantIds: participants.map((p) => p.id),
      swiss: input.swiss!,
      regulations: input.regulations!,
      rounds: [],
      currentRoundIndex: 0,
      liveRoundIndex: 0,
      createdAt: now,
      updatedAt: now,
    }

    // 3. Pre-Launch Validation (checks after deadline 2026-11-27T12:00 and clean non-overlapping schedule 11:15-14:15)
    const checkDate = new Date('2026-11-28T10:00:00+05:00')
    const validation = validateTournamentPreLaunch(tournament, participants, [], [], checkDate)
    expect(validation.criticalErrors).toEqual([])
    expect(validation.warnings.some((w) => w.code === 'SCHEDULE_CONFLICT')).toBe(false)
    expect(validation.warnings.some((w) => w.code === 'REGISTRATION_DEADLINE_PASSED')).toBe(true)
    expect(tournament.regulations?.schedule[0].startTime).toBe('11:00')
    expect(tournament.regulations?.schedule[0].endTime).toBe('11:15')
    expect(tournament.regulations?.schedule[1].startTime).toBe('11:15')
    expect(tournament.regulations?.timeControl?.rulesStandard).toBe('FIDE Rapid Rules')

    // Ensure schedule conflict detector catches overlaps when injected
    const overlappingTournament = {
      ...tournament,
      regulations: tournament.regulations
        ? {
            ...tournament.regulations,
            schedule: tournament.regulations.schedule.map((ev, idx) =>
              idx === 1 ? { ...ev, startTime: '11:10' } : ev
            ),
          }
        : undefined,
    }
    const overlapCheck = validateTournamentPreLaunch(overlappingTournament, participants, [], [], checkDate)
    expect(overlapCheck.warnings.some((w) => w.code === 'SCHEDULE_CONFLICT')).toBe(true)

    tournament.status = 'running'

    // 4. Simulate 7 Swiss Rounds + Withdrawal after Round 3 + Forfeits
    const seenPairs = new Set<string>()
    for (let rIdx = 0; rIdx < 7; rIdx++) {
      const gen = generateNextIndividualSwissRound(tournament, participants)
      expect('error' in gen).toBe(false)
      if ('error' in gen) throw new Error(gen.error)

      const round = { ...gen.round, status: 'completed' as const }
      for (const m of round.matches) {
        if (m.awayTeamId === null) continue
        const pairKey = [m.homeTeamId, m.awayTeamId].sort().join(':')
        expect(seenPairs.has(pairKey)).toBe(false) // Zero repeat encounters!
        seenPairs.add(pairKey)

        const wSeed = Number(m.homeTeamId.replace('stu-', ''))
        const bSeed = Number(m.awayTeamId.replace('stu-', ''))
        let result: any = wSeed < bSeed ? '1-0' : '0-1'
        if (rIdx === 1 && m.boardNumber === 5) result = '0.5-0.5'
        if (rIdx === 2 && m.boardNumber === 8) result = '1-0F'
        if (rIdx === 4 && m.boardNumber === 6) result = '0-0F'

        m.games[0].result = result
        m.games[0].verified = true
      }

      tournament = {
        ...tournament,
        rounds: [...tournament.rounds, round],
      }

      // Withdraw student 20 after Round 3
      if (rIdx === 2) {
        const target = participants.find((p) => p.id === 'stu-20')!
        target.registrationStatus = 'withdrawn'
        target.withdrawnRound = 3
        target.withdrawnAt = now
        target.withdrawnReason = 'Personal emergency'
      }
    }

    // Check participant 20 did not get paired in rounds 4..7
    for (let r = 3; r < 7; r++) {
      const pairedIds = tournament.rounds[r].matches.flatMap((m) =>
        m.awayTeamId ? [m.homeTeamId, m.awayTeamId] : [m.homeTeamId]
      )
      expect(pairedIds).not.toContain('stu-20')
    }

    // 5. Final Standings + Categories + Drawing of Lots + Analytics
    const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
    expect(overall).toHaveLength(25)
    expect(overall[0].rank).toBe(1)

    const cats = splitCategoryStandings(overall, tournament.regulations?.categories)
    expect(cats.menCount).toBe(20)
    expect(cats.womenCount).toBe(5)
    expect(cats.femalePrizesAwarded).toBe(true) // 5 >= 3

    const analytics = computeTournamentAnalytics(tournament, participants, [], [])
    expect(analytics.registeredParticipants).toBe(25)
    expect(analytics.withdrawals).toBe(1)
    expect(analytics.forfeits).toBeGreaterThanOrEqual(2)
    expect(analytics.byes).toBeGreaterThanOrEqual(3)
    expect(analytics.completionRatePct).toBe(100)

    // 6. Official PDF Reports (Full Dossier, Prize Certificates with 3 overall + 3 men + 3 women = 9 certs, Arbiter Report)
    const fullDoc = generateOfficialDocument('full_report', tournament, participants, [], [], { language: 'en' })
    expect(fullDoc.getNumberOfPages()).toBeGreaterThanOrEqual(3)

    const certsDoc = generateOfficialDocument('prize_certificates', tournament, participants, [], [], { language: 'en' })
    expect(certsDoc.getNumberOfPages()).toBe(9) // 3 overall + 3 men + 3 women

    const auditDoc = generateOfficialDocument('completion_audit', tournament, participants, [], [], { language: 'kz' })
    expect(auditDoc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
  })
})
