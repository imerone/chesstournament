// ============================================================================
// PHASE 3: REGISTRATION, GOOGLE FORMS CSV/XLSX & ELIGIBILITY TESTS
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
  buildXlsx,
  exportParticipantsTable,
  parseCsv,
  parseExplicitGender,
  parseRegistrationSpreadsheetRows,
  parseXlsx,
  serializeCsv,
} from '../spreadsheet'
import {
  computeRegistrationStats,
  detectDuplicateParticipant,
  evaluateRegistrationPermission,
} from '../registration'
import type { Participant } from '../../types'

describe('CSV & Native OOXML XLSX Import/Export', () => {
  it('parses and exports UTF-8 CSV with Cyrillic and Kazakh characters cleanly', () => {
    const headers = ['Timestamp', 'Full Name', 'Student ID', 'Faculty', 'Course', 'Gender', 'Rating', 'Email']
    const rows = [
      ['2026-11-26 10:15', 'Әлихан Сейітқазы', 'NRX-001', 'SBIP', '1', 'Male', '1750', 'alihan@narxoz.kz'],
      ['2026-11-26 10:20', 'Айгерім Төлеу', 'NRX-002', 'Economics', '1', 'Женский', '1620', 'aigerim@narxoz.kz'],
    ]

    const csv = serializeCsv(headers, rows)
    const parsed = parseCsv(csv)
    expect(parsed.headers).toEqual(headers)
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0][1]).toBe('Әлихан Сейітқазы')
    expect(parsed.rows[1][5]).toBe('Женский')
  })

  it('builds and parses real OOXML .xlsx spreadsheets with UTF-8 Cyrillic/Kazakh text', () => {
    const headers = ['ФИО', 'ID студента', 'Факультет', 'Курс', 'Пол', 'Рейтинг']
    const rows = [
      ['Ерлан Қасымов', 'N2026-10', 'SBIP', 1, 'Ер', 1800],
      ['Диана Нұрлан', 'N2026-11', 'Law', 2, 'Әйел', 1550],
    ]

    const xlsxBytes = buildXlsx('Participants', headers, rows)
    expect(xlsxBytes.byteLength).toBeGreaterThan(200)

    const parsed = parseXlsx(xlsxBytes)
    expect(parsed.headers).toEqual(headers)
    expect(parsed.rows).toHaveLength(2)
    expect(parsed.rows[0][0]).toBe('Ерлан Қасымов')
    expect(parsed.rows[1][4]).toBe('Әйел')
  })

  it('never infers gender from names and flags duplicates & ineligible years', () => {
    const csv = [
      'Timestamp,Full Name,Student ID,Faculty,Year,Gender,Email,Phone',
      '2026-11-26T09:00:00Z,Alina Kim,S101,SBIP,1,,alina@narxoz.kz,+77001112233',
      '2026-11-26T09:05:00Z,Timur Omarov,S102,SBIP,1,Male,timur@narxoz.kz,+77001112234',
      '2026-11-26T09:10:00Z,Timur Omarov Duplicate,S102,SBIP,1,Male,timur2@narxoz.kz,+77001112235',
      '2026-11-26T09:15:00Z,Senior Student,S103,SBIP,3,Female,senior@narxoz.kz,+77001112236',
    ].join('\n')

    const { headers, rows } = parseCsv(csv)
    const preview = parseRegistrationSpreadsheetRows(headers, rows, [], {
      source: 'google_forms',
      eligibleAcademicYears: [1],
    })

    // Alina Kim had blank gender -> MUST remain 'unspecified' (NOT guessed as female)
    expect(preview.validRows[0].participant.gender).toBe('unspecified')
    expect(preview.validRows[0].warnings.some((w) => w.includes('not specified'))).toBe(true)

    // Timur Omarov valid 1st year
    expect(preview.validRows[1].participant.eligibilityStatus).toBe('verified')
    expect(preview.validRows[1].participant.gender).toBe('male')

    // Duplicate S102 caught
    expect(preview.duplicates).toHaveLength(1)
    expect(preview.duplicates[0].duplicateOf?.reason).toContain('S102')

    // Senior Student year 3 flagged ineligible
    expect(preview.validRows[2].participant.eligibilityStatus).toBe('ineligible')
  })

  it('explicitly maps EN/RU/KZ gender strings and redacts sensitive fields in public export', () => {
    expect(parseExplicitGender('Male')).toBe('male')
    expect(parseExplicitGender('Әйел')).toBe('female')
    expect(parseExplicitGender('unknown')).toBe('unspecified')

    const sample: Participant[] = [
      {
        id: 'p1',
        fullName: 'Test Player',
        studentId: 'SECRET-ID-99',
        university: 'Narxoz',
        faculty: 'SBIP',
        academicYear: 1,
        gender: 'female',
        email: 'secret@narxoz.kz',
        phone: '+77770000000',
        registeredAt: '2026-11-26',
        registrationStatus: 'registered',
        eligibilityStatus: 'verified',
        checkedIn: true,
        createdAt: '2026-11-26',
        updatedAt: '2026-11-26',
      },
    ]

    const publicExport = exportParticipantsTable(sample, {
      includeSensitiveContactAndStudentId: false,
    })
    expect(publicExport.headers).not.toContain('Student ID')
    expect(publicExport.headers).not.toContain('Email')
    expect(JSON.stringify(publicExport.rows)).not.toContain('SECRET-ID-99')
    expect(JSON.stringify(publicExport.rows)).not.toContain('secret@narxoz.kz')
  })
})

describe('Registration Dashboard, Duplicate Detection & Deadline Lock', () => {
  it('computes dashboard metrics, duplicate matches, and deadline override permissions', () => {
    const base: Participant = {
      id: '1',
      fullName: 'Amina Serik',
      studentId: 'ID1',
      gender: 'female',
      registeredAt: '2026-11-26',
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
      createdAt: '2026-11-26',
      updatedAt: '2026-11-26',
    }
    const p2: Participant = { ...base, id: '2', fullName: 'Baurzhan', studentId: 'ID2', gender: 'male', checkedIn: false, eligibilityStatus: 'pending' }
    const p3: Participant = { ...base, id: '3', fullName: 'Withdrawn Player', studentId: 'ID3', registrationStatus: 'withdrawn' }

    const stats = computeRegistrationStats([base, p2, p3], {
      separateMenAndWomen: true,
      minFemaleParticipantsForPrizes: 3,
      divisionMode: 'combined_with_category_prizes',
    })

    expect(stats.totalRegistered).toBe(3)
    expect(stats.activeCount).toBe(2)
    expect(stats.checkedIn).toBe(1)
    expect(stats.notCheckedIn).toBe(1)
    expect(stats.withdrawn).toBe(1)
    expect(stats.femalePrizesEligible).toBe(false)

    const dup = detectDuplicateParticipant({ fullName: 'Other', studentId: 'id1' }, [base])
    expect(dup?.participant.id).toBe('1')

    const regCfg = {
      mode: 'online_form' as const,
      deadline: '2026-11-27T12:00:00',
      locked: false,
      allowManualOverrideAfterDeadline: true,
    }
    const userAfter = evaluateRegistrationPermission(regCfg, 'user', new Date('2026-11-27T13:00:00'))
    expect(userAfter.isLocked).toBe(true)
    expect(userAfter.canRegisterWithOverride).toBe(false)

    const adminAfter = evaluateRegistrationPermission(regCfg, 'admin', new Date('2026-11-27T13:00:00'))
    expect(adminAfter.isLocked).toBe(true)
    expect(adminAfter.canRegisterWithOverride).toBe(true)
  })
})
