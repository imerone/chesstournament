import type {
  EligibilityStatus,
  GenderCategory,
  Participant,
  ParticipantInput,
  Player,
  Team,
} from '../types'
import { parseCsv } from './spreadsheet'

export interface BulkPlayerDraft {
  rowId: string
  fullName: string
  studentId: string
  gender: GenderCategory
  university: string
  faculty: string
  academicYear: string
  rating: string
  eligibilityStatus: EligibilityStatus
}

export interface ValidatedBulkPlayerRow extends BulkPlayerDraft {
  valid: boolean
  isDuplicate: boolean
  errors: string[]
}

export interface BulkTeamDraft {
  rowId: string
  name: string
  code: string
  membersText: string
  assignedPlayerIds: string[]
}

export interface ValidatedBulkTeamRow extends BulkTeamDraft {
  valid: boolean
  isDuplicate: boolean
  errors: string[]
  parsedMembers: string[]
}

function normalizeText(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function normalizeGenderInput(raw: string | undefined): GenderCategory {
  const v = normalizeText(raw || '')
  if (!v) return 'unspecified'
  if (
    v === 'men' ||
    v === 'man' ||
    v === 'male' ||
    v === 'm' ||
    v === 'м' ||
    v === 'муж' ||
    v === 'мужской' ||
    v === 'мужчины' ||
    v === 'ер' ||
    v === 'ерлер'
  ) {
    return 'male'
  }
  if (
    v === 'women' ||
    v === 'woman' ||
    v === 'female' ||
    v === 'f' ||
    v === 'w' ||
    v === 'ж' ||
    v === 'жен' ||
    v === 'женский' ||
    v === 'женщины' ||
    v === 'әйел' ||
    v === 'әйелдер'
  ) {
    return 'female'
  }
  if (v === 'other' || v === 'другое' || v === 'басқа') {
    return 'other'
  }
  return 'unspecified'
}

export function normalizeEligibilityInput(raw: string | undefined): EligibilityStatus {
  const v = normalizeText(raw || '')
  if (
    v === 'verified' ||
    v === 'eligible' ||
    v === 'approved' ||
    v === 'ok' ||
    v === 'yes' ||
    v === 'расталған' ||
    v === 'подтверждён' ||
    v === 'подтвержден' ||
    v === 'допущен'
  ) {
    return 'verified'
  }
  if (
    v === 'ineligible' ||
    v === 'rejected' ||
    v === 'no' ||
    v === 'не допущен' ||
    v === 'рұқсат жоқ'
  ) {
    return 'ineligible'
  }
  return 'pending'
}

function splitStructuredLine(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((c) => c.trim())
  }
  if (line.includes(';')) {
    return line.split(';').map((c) => c.trim())
  }
  if (line.includes(',')) {
    const { headers } = parseCsv(line)
    if (headers.length > 1) return headers.map((c) => c.trim())
  }
  if (/\s{2,}/.test(line)) {
    const chunks = line.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean)
    // Handle pasted monospace lines like "Daniyar Smagulov 12346    Men    Narxoz"
    // where a single space separates name and numeric Student ID before 2+ spaces.
    if (chunks.length >= 2) {
      const firstMatch = chunks[0].match(/^(.+?)\s+(\d{3,})$/)
      if (firstMatch) {
        return [firstMatch[1].trim(), firstMatch[2].trim(), ...chunks.slice(1)]
      }
    }
    return chunks
  }
  return [line.trim()]
}

function isPlayerHeaderRow(cols: string[]): boolean {
  if (cols.length < 2) return false
  const first = normalizeText(cols[0])
  return (
    first === 'full legal name' ||
    first === 'full name' ||
    first === 'name' ||
    first === 'player' ||
    first === 'фио' ||
    first === 'полное фио' ||
    first === 'аты-жөні' ||
    first === 'толық аты-жөні'
  )
}

export function parseBulkPlayersText(rawText: string): BulkPlayerDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const drafts: BulkPlayerDraft[] = []

  lines.forEach((line, idx) => {
    const cols = splitStructuredLine(line)
    if (idx === 0 && isPlayerHeaderRow(cols)) {
      return
    }

    // Method A: Simple single-column line -> Full Legal Name only
    if (cols.length === 1) {
      drafts.push({
        rowId: `bulk-p-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        fullName: cols[0],
        studentId: '',
        gender: 'unspecified',
        university: '',
        faculty: '',
        academicYear: '',
        rating: '',
        eligibilityStatus: 'pending',
      })
      return
    }

    // Method B: Structured paste in exact field order:
    // Full Legal Name | Student ID | Gender | University | Faculty | Year | Rating | Eligibility
    drafts.push({
      rowId: `bulk-p-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      fullName: cols[0] || '',
      studentId: cols[1] || '',
      gender: normalizeGenderInput(cols[2]),
      university: cols[3] || '',
      faculty: cols[4] || '',
      academicYear: cols[5] || '',
      rating: cols[6] || '',
      eligibilityStatus: normalizeEligibilityInput(cols[7]),
    })
  })

  return drafts
}

export function validateBulkPlayerRows(
  rows: BulkPlayerDraft[],
  existingParticipants: Participant[]
): {
  validated: ValidatedBulkPlayerRow[]
  validCount: number
  invalidCount: number
  duplicateCount: number
} {
  const existingNames = new Set(existingParticipants.map((p) => normalizeText(p.fullName)))
  const existingIds = new Set(
    existingParticipants
      .map((p) => (p.studentId ? normalizeText(p.studentId) : ''))
      .filter(Boolean)
  )

  const seenNames = new Set<string>()
  const seenIds = new Set<string>()

  let validCount = 0
  let invalidCount = 0
  let duplicateCount = 0

  const validated: ValidatedBulkPlayerRow[] = rows.map((row) => {
    const errors: string[] = []
    const cleanName = normalizeText(row.fullName)
    const cleanId = normalizeText(row.studentId)

    if (!cleanName) {
      errors.push('missing_name')
    }

    if (row.academicYear.trim() !== '') {
      const yr = Number(row.academicYear)
      if (!Number.isFinite(yr) || yr < 1 || yr > 10) {
        errors.push('invalid_year')
      }
    }

    if (row.rating.trim() !== '') {
      const rt = Number(row.rating)
      if (!Number.isFinite(rt) || rt < 0 || rt > 3500) {
        errors.push('invalid_rating')
      }
    }

    const isDupName = cleanName.length > 0 && (existingNames.has(cleanName) || seenNames.has(cleanName))
    const isDupId = cleanId.length > 0 && (existingIds.has(cleanId) || seenIds.has(cleanId))
    const isDuplicate = isDupName || isDupId

    if (cleanName) seenNames.add(cleanName)
    if (cleanId) seenIds.add(cleanId)

    if (isDuplicate) {
      errors.push('duplicate')
      duplicateCount++
    }

    const valid = errors.length === 0
    if (valid) validCount++
    else invalidCount++

    return {
      ...row,
      valid,
      isDuplicate,
      errors,
    }
  })

  return { validated, validCount, invalidCount, duplicateCount }
}

export function bulkDraftToParticipantInput(row: BulkPlayerDraft): ParticipantInput {
  const yrNum = row.academicYear.trim() ? Number(row.academicYear) : undefined
  const rtNum = row.rating.trim() ? Number(row.rating) : undefined
  return {
    fullName: row.fullName.trim(),
    studentId: row.studentId.trim() || undefined,
    gender: row.gender,
    university: row.university.trim() || undefined,
    faculty: row.faculty.trim() || undefined,
    academicYear: yrNum !== undefined && Number.isFinite(yrNum) ? yrNum : undefined,
    rating: rtNum !== undefined && Number.isFinite(rtNum) ? rtNum : undefined,
    eligibilityStatus: row.eligibilityStatus,
    registrationStatus: 'registered',
    registrationSource: 'manual',
    checkedIn: true,
  }
}

// ============================================================================
// TEAMS BULK PASTE
// ============================================================================

export function generateUniqueTeamCode(name: string, usedCodes: Set<string>): string {
  const words = name
    .trim()
    .toUpperCase()
    .replace(/[^A-ZА-ЯЁ0-9\s]/gi, '')
    .split(/\s+/)
    .filter(Boolean)

  let base = ''
  if (words.length >= 2) {
    base = words.map((w) => w[0]).join('').slice(0, 4)
  } else if (words.length === 1) {
    base = words[0].slice(0, 3)
  }
  base = base.replace(/[^A-Z0-9]/g, '')
  if (base.length < 2) {
    base = (base + 'TM').slice(0, 3)
  }

  let candidate = base.slice(0, 5)
  let counter = 1
  while (usedCodes.has(candidate)) {
    const suffix = String(counter++)
    candidate = base.slice(0, Math.max(1, 5 - suffix.length)) + suffix
  }
  usedCodes.add(candidate)
  return candidate
}

export function parseBulkTeamsText(
  rawText: string,
  existingTeams: Team[],
  existingPlayers: Player[],
  existingParticipants: Participant[] = []
): BulkTeamDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const usedCodes = new Set(existingTeams.map((t) => t.code.trim().toUpperCase()))
  const drafts: BulkTeamDraft[] = []

  lines.forEach((line, idx) => {
    let cols: string[]
    if (line.includes('\t')) {
      cols = line.split('\t').map((c) => c.trim())
    } else if (line.includes('|')) {
      cols = line.split('|').map((c) => c.trim())
    } else if (line.includes(':')) {
      const colonIdx = line.indexOf(':')
      cols = [line.slice(0, colonIdx).trim(), line.slice(colonIdx + 1).trim()]
    } else if (line.includes(';')) {
      cols = line.split(';').map((c) => c.trim())
    } else {
      cols = [line.trim()]
    }

    if (idx === 0 && ['team', 'team name', 'команда', 'название команды'].includes(normalizeText(cols[0]))) {
      return
    }

    const name = cols[0] || ''
    let code = ''
    let membersRaw = ''

    if (cols.length >= 3) {
      code = cols[1].toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
      membersRaw = cols.slice(2).join(', ')
    } else if (cols.length === 2) {
      const second = cols[1]
      if (/^[A-Z0-9]{2,5}$/i.test(second.trim()) && !second.includes(',')) {
        code = second.trim().toUpperCase()
      } else {
        membersRaw = second
      }
    }

    if (!code) {
      code = generateUniqueTeamCode(name, usedCodes)
    } else {
      usedCodes.add(code)
    }

    // Match any listed member names against unassigned/existing players by name
    const memberNames = membersRaw
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)

    const matchedIds: string[] = []
    const unmatchedNames: string[] = []
    for (const mName of memberNames) {
      const normM = normalizeText(mName)
      const matchPlayer = existingPlayers.find((p) => normalizeText(p.name) === normM)
      if (matchPlayer) {
        matchedIds.push(matchPlayer.id)
      } else {
        const matchParticipant = existingParticipants.find((pt) => normalizeText(pt.fullName) === normM)
        if (matchParticipant) matchedIds.push(matchParticipant.id)
        else unmatchedNames.push(mName)
      }
    }

    drafts.push({
      rowId: `bulk-t-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      code,
      membersText: unmatchedNames.join(', '),
      assignedPlayerIds: matchedIds,
    })
  })

  return drafts
}

export function validateBulkTeamRows(
  rows: BulkTeamDraft[],
  existingTeams: Team[]
): {
  validated: ValidatedBulkTeamRow[]
  validCount: number
  invalidCount: number
  duplicateCount: number
} {
  const existingNames = new Set(existingTeams.map((t) => normalizeText(t.name)))
  const existingCodes = new Set(existingTeams.map((t) => t.code.trim().toUpperCase()))
  const seenNames = new Set<string>()
  const seenCodes = new Set<string>()

  let validCount = 0
  let invalidCount = 0
  let duplicateCount = 0

  const validated: ValidatedBulkTeamRow[] = rows.map((row) => {
    const errors: string[] = []
    const cleanName = normalizeText(row.name)
    const cleanCode = row.code.trim().toUpperCase()

    if (!cleanName) errors.push('missing_name')
    if (!cleanCode) errors.push('missing_code')

    const isDupName = cleanName.length > 0 && (existingNames.has(cleanName) || seenNames.has(cleanName))
    const isDupCode = cleanCode.length > 0 && (existingCodes.has(cleanCode) || seenCodes.has(cleanCode))
    const isDuplicate = isDupName || isDupCode

    if (cleanName) seenNames.add(cleanName)
    if (cleanCode) seenCodes.add(cleanCode)

    if (isDuplicate) {
      errors.push('duplicate')
      duplicateCount++
    }

    const parsedMembers = row.membersText
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)

    const valid = errors.length === 0
    if (valid) validCount++
    else invalidCount++

    return {
      ...row,
      code: cleanCode,
      valid,
      isDuplicate,
      errors,
      parsedMembers,
    }
  })

  return { validated, validCount, invalidCount, duplicateCount }
}
