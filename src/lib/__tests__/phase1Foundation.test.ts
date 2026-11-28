// ============================================================================
// PHASE 1 FOUNDATION TEST SUITE — Curius v3.0
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
  BUILT_IN_PRESETS,
  PRESIDENTS_CUP_TIEBREAK_ORDER,
  buildTournamentInputFromPreset,
  getPresetById,
} from '../presets'
import { detectScheduleConflicts, getRegistrationDeadlineStatus, parseTimeToMinutes } from '../schedule'
import { validateTournamentPreLaunch } from '../validation'
import { migrateWorkspacePayload, sanitizeText, validateWorkspaceImport } from '../migration'
import type { Participant, TournamentInput } from '../../types'

function makeParticipant(id: string, overrides: Partial<Participant> = {}): Participant {
  const now = '2026-11-26T10:00:00.000Z'
  return {
    id,
    fullName: `Student ${id}`,
    studentId: `S-${id}`,
    university: 'Narxoz University',
    faculty: 'SBIP',
    academicYear: 1,
    gender: 'male',
    registeredAt: now,
    registrationStatus: 'registered',
    eligibilityStatus: 'verified',
    checkedIn: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe("President's Cup 2026 Preset", () => {
  it('contains exact official configuration and tiebreak priority', () => {
    const preset = getPresetById('presidents_cup_2026')
    expect(preset).toBeDefined()
    expect(BUILT_IN_PRESETS.length).toBeGreaterThanOrEqual(7)

    const input = buildTournamentInputFromPreset(preset!)
    expect(input.name).toBe("President's Cup — Narxoz University Chess Tournament 2026")
    expect(input.date).toBe('2026-11-29')
    expect(input.tournamentType).toBe('individual')
    expect(input.format).toBe('swiss')
    expect(input.swiss?.rounds).toBe(7)
    expect(input.swiss?.tiebreakOrder).toEqual([
      'buchholz_cut1',
      'buchholz',
      'wins',
      'direct_encounter',
      'drawing_of_lots',
    ])
    expect(input.swiss?.tiebreakOrder).not.toContain('sonneborn_berger')
    expect(input.regulations?.timeControl?.initialMinutes).toBe(10)
    expect(input.regulations?.timeControl?.incrementSeconds).toBe(0)
    expect(input.regulations?.timeControl?.rulesStandard).toBe('FIDE Rapid Rules')
    expect(input.regulations?.officialPairingSoftware).toBe('Sevilla')
    expect(input.regulations?.noShowThresholdMinutes).toBe(10)
    expect(input.regulations?.categories.separateMenAndWomen).toBe(true)
    expect(input.regulations?.categories.minFemaleParticipantsForPrizes).toBe(3)
    expect(input.regulations?.registration.deadline).toBe('2026-11-27T12:00:00')
    expect(input.venue).toBe('Narxoz University, Almaty, Zhandosova Street 55, Library, second floor')
    expect(input.organization).toBe('School of Basic and Interdisciplinary Programs, Narxoz University')
    expect(PRESIDENTS_CUP_TIEBREAK_ORDER).toHaveLength(5)
  })
})

describe('Schedule Conflict & Deadline Detection', () => {
  it('ensures President’s Cup 2026 schedule has no overlap and flags injected overlaps', () => {
    const preset = getPresetById('presidents_cup_2026')!
    const input = buildTournamentInputFromPreset(preset)
    const schedule = input.regulations!.schedule

    expect(detectScheduleConflicts(schedule)).toEqual([])
    expect(schedule[0].startTime).toBe('11:00')
    expect(schedule[0].endTime).toBe('11:15')
    expect(schedule[1].startTime).toBe('11:15')
    expect(schedule[1].endTime).toBe('14:15')

    const overlappingSchedule = schedule.map((ev, idx) =>
      idx === 1 ? { ...ev, startTime: '11:10' } : ev
    )
    const conflicts = detectScheduleConflicts(overlappingSchedule)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].severity).toBe('warning')
    expect(conflicts[0].message).toContain('5 min overlap')
    expect(conflicts[0].eventATitle).toBe('Opening ceremony')
    expect(conflicts[0].eventBTitle).toBe('Rounds 1–7')
  })

  it('detects invalid/inverted time ranges and parses valid times', () => {
    expect(parseTimeToMinutes('11:10')).toBe(670)
    expect(parseTimeToMinutes('99:99')).toBeNull()
    const bad = detectScheduleConflicts([
      { id: '1', title: 'Bad Event', startTime: '14:00', endTime: '13:00' },
    ])
    expect(bad[0].severity).toBe('error')
  })

  it('flags when registration deadline has passed', () => {
    const preset = getPresetById('presidents_cup_2026')!
    const input = buildTournamentInputFromPreset(preset)

    const before = getRegistrationDeadlineStatus(
      input.regulations!.registration,
      new Date('2026-11-27T10:00:00')
    )
    expect(before.isPastDeadline).toBe(false)

    const after = getRegistrationDeadlineStatus(
      input.regulations!.registration,
      new Date('2026-11-27T13:00:00')
    )
    expect(after.isPastDeadline).toBe(true)
    expect(after.isEffectivelyLocked).toBe(true)
    expect(after.warningMessage).toContain('passed')
  })
})

describe('Pre-Launch Validation Engine', () => {
  it('blocks launch when arbiter or participants are missing and flags warnings', () => {
    const preset = getPresetById('presidents_cup_2026')!
    const input = buildTournamentInputFromPreset(preset)
    const report = validateTournamentPreLaunch(input, [], [], [], new Date('2026-11-28T10:00:00'))

    expect(report.canLaunch).toBe(false)
    expect(report.criticalErrors.some((e) => e.code === 'MISSING_ARBITER')).toBe(true)
    expect(report.criticalErrors.some((e) => e.code === 'INSUFFICIENT_PARTICIPANTS')).toBe(true)
    expect(report.warnings.some((w) => w.code === 'SCHEDULE_CONFLICT')).toBe(false)
    expect(report.warnings.some((w) => w.code === 'REGISTRATION_DEADLINE_PASSED')).toBe(true)

    const overlappingInput = {
      ...input,
      regulations: input.regulations
        ? {
            ...input.regulations,
            schedule: input.regulations.schedule.map((ev, idx) =>
              idx === 1 ? { ...ev, startTime: '11:10' } : ev
            ),
          }
        : undefined,
    }
    const overlapReport = validateTournamentPreLaunch(overlappingInput, [], [], [], new Date('2026-11-28T10:00:00'))
    expect(overlapReport.warnings.some((w) => w.code === 'SCHEDULE_CONFLICT')).toBe(true)
  })

  it('passes critical validation with valid 1st-year participants and warns if < 3 women', () => {
    const preset = getPresetById('presidents_cup_2026')!
    const p1 = makeParticipant('p1', { gender: 'male' })
    const p2 = makeParticipant('p2', { gender: 'female' })
    const p3 = makeParticipant('p3', { gender: 'female' })
    const p4 = makeParticipant('p4', { gender: 'male' })

    const input: TournamentInput = buildTournamentInputFromPreset(preset, {
      arbiter: 'IA A. Kadyrov',
      participantIds: [p1.id, p2.id, p3.id, p4.id],
    })

    const report = validateTournamentPreLaunch(
      input,
      [p1, p2, p3, p4],
      [],
      [],
      new Date('2026-11-26T10:00:00')
    )
    expect(report.canLaunch).toBe(true)
    expect(report.warnings.some((w) => w.code === 'INSUFFICIENT_FEMALE_FOR_PRIZES')).toBe(true)
    expect(report.summary.womenCount).toBe(2)
    expect(report.summary.menCount).toBe(2)
  })

  it('blocks launch if ineligible academic year student is active', () => {
    const preset = getPresetById('presidents_cup_2026')!
    const p1 = makeParticipant('p1', { academicYear: 1 })
    const p2 = makeParticipant('p2', { academicYear: 3 })
    const input = buildTournamentInputFromPreset(preset, {
      arbiter: 'IA A. Kadyrov',
      participantIds: [p1.id, p2.id],
    })

    const report = validateTournamentPreLaunch(input, [p1, p2], [], [], new Date('2026-11-26T10:00:00'))
    expect(report.canLaunch).toBe(false)
    expect(report.criticalErrors.some((e) => e.code === 'ACADEMIC_YEAR_ELIGIBILITY_MISMATCH')).toBe(true)
  })
})

describe('Data Migration & Import Validation', () => {
  it('migrates v2 team payload to v3 non-destructively', () => {
    const v2Raw = {
      _version: 2,
      globalTeams: [{ id: 't1', name: 'Alpha', code: 'ALP', createdAt: '2026-01-01' }],
      globalPlayers: [
        { id: 'pl1', teamId: 't1', name: 'Player 1', deskNumber: 1, createdAt: '2026-01-01' },
      ],
      workspaces: [
        {
          isActive: true,
          tournament: {
            id: 'tour-1',
            name: 'Legacy Cup',
            venue: 'Hall A',
            arbiter: 'Arbiter',
            organization: 'Org',
            date: '2026-05-01',
            format: 'round_robin',
            status: 'running',
            rankingMode: 'points',
            colorMode: 'alternating',
            teamIds: ['t1'],
            rounds: [{ id: 'r1', roundNumber: 1, startTime: null, isLocked: true, matches: [] }],
            currentRoundIndex: 0,
            liveRoundIndex: 0,
            createdAt: '2026-01-01',
            updatedAt: '2026-01-01',
          },
        },
      ],
    }

    const { payload, report } = migrateWorkspacePayload(v2Raw)
    expect(payload._version).toBe(3)
    expect(report.fromVersion).toBe(2)
    expect(report.migratedTournaments).toBe(1)
    expect(report.migratedParticipants).toBe(1)
    expect(payload.workspaces[0].tournament.tournamentType).toBe('team')
    expect(payload.workspaces[0].tournament.rounds[0].status).toBe('completed')
    expect(payload.globalParticipants[0].id).toBe('pl1')
    expect(payload.globalParticipants[0].fullName).toBe('Player 1')
  })

  it('rejects malformed imports and strips XSS HTML tags', () => {
    const bad = validateWorkspaceImport([1, 2, 3])
    expect(bad.valid).toBe(false)

    expect(sanitizeText('<script>alert(1)</script>Alice')).toBe('alert(1)Alice')

    const valid = validateWorkspaceImport({
      exportVersion: '3.0',
      data: {
        globalTeams: [],
        globalParticipants: [
          {
            id: 'p1',
            fullName: '<b>Bob</b>',
            gender: 'male',
            registeredAt: '2026-01-01',
            registrationStatus: 'registered',
            eligibilityStatus: 'verified',
            checkedIn: false,
            createdAt: '2026-01-01',
            updatedAt: '2026-01-01',
          },
        ],
        workspaces: [],
      },
    })
    expect(valid.valid).toBe(true)
    expect(valid.payload?.globalParticipants[0].fullName).toBe('Bob')
  })
})
