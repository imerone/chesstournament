// ============================================================================
// SPREADSHEET (CSV & NATIVE OOXML .XLSX) IMPORT/EXPORT — Curius v3.0
// ============================================================================
// Pure TypeScript implementation using `fflate` (no unsafe third-party xlsx libs).
// Works identically in browser and Node/Vitest environments.
// Supports Google Forms CSV/Excel exports with EN/RU/KZ column headers.
// ============================================================================

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { GenderCategory, Participant, ParticipantInput } from '../types'
import { sanitizeText } from './migration'

// ============================================================================
// RFC-4180 CSV PARSER & SERIALIZER
// ============================================================================

export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const clean = text.replace(/^\uFEFF/, '') // Strip UTF-8 BOM
  const records: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    const next = clean[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
    } else {
      if (ch === '"') {
        inQuotes = true
      } else if (ch === ',') {
        currentRow.push(currentField.trim())
        currentField = ''
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField.trim())
        records.push(currentRow)
        currentRow = []
        currentField = ''
        i++
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField.trim())
        records.push(currentRow)
        currentRow = []
        currentField = ''
      } else {
        currentField += ch
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    records.push(currentRow)
  }

  const nonEmpty = records.filter((r) => r.some((cell) => cell.length > 0))
  if (nonEmpty.length === 0) return { headers: [], rows: [] }

  // Detect semicolon-delimited CSV if single column contains semicolons
  if (nonEmpty[0].length === 1 && nonEmpty[0][0].includes(';')) {
    const splitSemi = nonEmpty.map((r) => r[0].split(';').map((c) => c.trim()))
    return { headers: splitSemi[0], rows: splitSemi.slice(1) }
  }

  return { headers: nonEmpty[0], rows: nonEmpty.slice(1) }
}

export function serializeCsv(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const escape = (val: string | number | boolean | null | undefined): string => {
    if (val === null || val === undefined) return ''
    const str = String(val)
    // Neutralize CSV formula injection (=, +, -, @) while preserving numeric values
    const safe =
      typeof val === 'string' && /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
    if (/[",\n\r]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`
    }
    return safe
  }

  const headerLine = headers.map(escape).join(',')
  const bodyLines = rows.map((row) => row.map(escape).join(','))
  return '\uFEFF' + [headerLine, ...bodyLines].join('\r\n')
}

// ============================================================================
// NATIVE OOXML .XLSX PARSER & BUILDER (via fflate)
// ============================================================================

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
}

function encodeXmlEntities(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function colRefToIndex(ref: string): number {
  const match = /^([A-Z]+)/i.exec(ref)
  if (!match) return 0
  const letters = match[1].toUpperCase()
  let idx = 0
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64)
  }
  return idx - 1
}

function indexToColRef(idx: number): string {
  let n = idx + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

export function parseXlsx(bytes: Uint8Array): { headers: string[]; rows: string[][] } {
  const files = unzipSync(bytes)

  // Parse shared strings if present
  const sharedStrings: string[] = []
  const ssFile = files['xl/sharedStrings.xml']
  if (ssFile) {
    const ssXml = strFromU8(ssFile)
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g
    let siMatch: RegExpExecArray | null
    while ((siMatch = siRegex.exec(ssXml)) !== null) {
      const inner = siMatch[1]
      const tParts: string[] = []
      const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g
      let tMatch: RegExpExecArray | null
      while ((tMatch = tRegex.exec(inner)) !== null) {
        tParts.push(decodeXmlEntities(tMatch[1]))
      }
      sharedStrings.push(tParts.join(''))
    }
  }

  // Locate first worksheet XML
  const sheetKey = Object.keys(files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort()[0]

  if (!sheetKey) {
    throw new Error('No worksheet found inside .xlsx archive.')
  }

  const sheetXml = strFromU8(files[sheetKey])
  const parsedRows: string[][] = []

  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g
  let rowMatch: RegExpExecArray | null
  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[1]
    const rowCells: string[] = []

    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g
    let cellMatch: RegExpExecArray | null
    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1]
      const body = cellMatch[2]
      const refMatch = /\br="([A-Z]+\d+)"/i.exec(attrs)
      const typeMatch = /\bt="([^"]+)"/i.exec(attrs)
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : rowCells.length
      const cellType = typeMatch ? typeMatch[1] : 'n'

      let value = ''
      if (cellType === 'inlineStr') {
        const tMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body)
        value = tMatch ? decodeXmlEntities(tMatch[1]) : ''
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : ''
        if (cellType === 's') {
          const ssIdx = parseInt(rawVal, 10)
          value = !Number.isNaN(ssIdx) && sharedStrings[ssIdx] !== undefined ? sharedStrings[ssIdx] : ''
        } else if (cellType === 'b') {
          value = rawVal === '1' ? 'TRUE' : 'FALSE'
        } else {
          value = rawVal
        }
      }

      while (rowCells.length <= colIdx) rowCells.push('')
      rowCells[colIdx] = value.trim()
    }

    if (rowCells.some((c) => c.length > 0)) {
      parsedRows.push(rowCells)
    }
  }

  if (parsedRows.length === 0) return { headers: [], rows: [] }
  const maxCols = Math.max(...parsedRows.map((r) => r.length))
  const normalized = parsedRows.map((r) => {
    const padded = [...r]
    while (padded.length < maxCols) padded.push('')
    return padded
  })

  return { headers: normalized[0], rows: normalized.slice(1) }
}

export function buildXlsx(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): Uint8Array {
  const safeSheet = encodeXmlEntities(sheetName.slice(0, 31) || 'Sheet1')
  const allRows = [headers, ...rows]

  const xmlRows = allRows
    .map((row, rIdx) => {
      const cells = row
        .map((val, cIdx) => {
          if (val === null || val === undefined || val === '') return ''
          const ref = `${indexToColRef(cIdx)}${rIdx + 1}`
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" t="n"><v>${val}</v></c>`
          }
          const str = encodeXmlEntities(String(val))
          return `<c r="${ref}" t="inlineStr"><is><t>${str}</t></is></c>`
        })
        .filter(Boolean)
        .join('')
      return `<row r="${rIdx + 1}">${cells}</row>`
    })
    .join('')

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${safeSheet}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${xmlRows}</sheetData>
</worksheet>`

  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rootRels),
    'xl/workbook.xml': strToU8(workbook),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRels),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml),
  })
}

// ============================================================================
// GOOGLE FORMS / EXCEL / CSV PARTICIPANT REGISTRATION MAPPER
// ============================================================================

export type RegistrationColumnField =
  | 'timestamp'
  | 'fullName'
  | 'studentId'
  | 'university'
  | 'faculty'
  | 'academicYear'
  | 'gender'
  | 'fideId'
  | 'rating'
  | 'email'
  | 'phone'

export function inferColumnMapping(headers: string[]): Record<number, RegistrationColumnField | null> {
  const mapping: Record<number, RegistrationColumnField | null> = {}
  headers.forEach((raw, idx) => {
    const h = raw.toLowerCase().trim()
    if (/timestamp|отметка времени|уақыт|registered/i.test(h)) {
      mapping[idx] = 'timestamp'
    } else if (/student.?id|id студента|студенттік|номер билета|билет/i.test(h)) {
      mapping[idx] = 'studentId'
    } else if (/fide/i.test(h)) {
      mapping[idx] = 'fideId'
    } else if (/full.?name|name|фио|ф\.и\.о|имя|аты-жөні|тегі/i.test(h)) {
      mapping[idx] = 'fullName'
    } else if (/university|университет|вуз|универ/i.test(h)) {
      mapping[idx] = 'university'
    } else if (/faculty|school|факультет|высшая школа|мектеп|школа/i.test(h)) {
      mapping[idx] = 'faculty'
    } else if (/year|course|курс|оқу жылы/i.test(h)) {
      mapping[idx] = 'academicYear'
    } else if (/gender|sex|category|пол|категория|жынысы/i.test(h)) {
      mapping[idx] = 'gender'
    } else if (/rating|elo|рейтинг|эло/i.test(h)) {
      mapping[idx] = 'rating'
    } else if (/email|e-mail|почта|эл\.?\s*почта/i.test(h)) {
      mapping[idx] = 'email'
    } else if (/phone|tel|whatsapp|телефон|нөмір/i.test(h)) {
      mapping[idx] = 'phone'
    } else {
      mapping[idx] = null
    }
  })
  return mapping
}

/**
 * Explicitly parse gender category from user-provided field only.
 * NEVER infers gender from participant names.
 */
export function parseExplicitGender(raw: string): GenderCategory {
  const v = (raw || '').toLowerCase().trim()
  if (!v) return 'unspecified'
  if (/^(m|male|man|men|м|м\.|муж|муж\.|мужской|мужчина|мужчины|ер|еркек|ерлер)$/.test(v)) return 'male'
  if (/^(f|female|woman|women|ж|ж\.|жен|жен\.|женский|женщина|женщины|әйел|әйелдер|қыздар|қыз)$/.test(v)) return 'female'
  if (/^(other|non-binary|другое|басқа)$/.test(v)) return 'other'
  return 'unspecified'
}

export function parseAcademicYear(raw: string): number | string | undefined {
  const clean = sanitizeText(raw)
  if (!clean) return undefined
  const digitMatch = /(\d+)/.exec(clean)
  if (digitMatch) {
    const n = parseInt(digitMatch[1], 10)
    if (n >= 1 && n <= 8) return n
  }
  return clean
}

export interface ImportedParticipantRowResult {
  rowIndex: number
  participant: ParticipantInput
  duplicateOf?: { id: string; fullName: string; reason: string }
  warnings: string[]
}

export interface RegistrationImportPreview {
  validRows: ImportedParticipantRowResult[]
  duplicates: ImportedParticipantRowResult[]
  errors: Array<{ rowIndex: number; message: string }>
}

export function parseRegistrationSpreadsheetRows(
  headers: string[],
  rows: string[][],
  existingParticipants: Participant[],
  options?: {
    source?: 'csv_import' | 'xlsx_import' | 'google_forms'
    eligibleAcademicYears?: number[]
    customMapping?: Record<number, RegistrationColumnField | null>
  }
): RegistrationImportPreview {
  const mapping = options?.customMapping || inferColumnMapping(headers)
  const validRows: ImportedParticipantRowResult[] = []
  const duplicates: ImportedParticipantRowResult[] = []
  const errors: Array<{ rowIndex: number; message: string }> = []

  const seenInBatch: Array<{ id: string; fullName: string; studentId?: string; email?: string }> = []

  rows.forEach((row, idx) => {
    const rowNumber = idx + 2 // 1-indexed + header row
    const extracted: Partial<Record<RegistrationColumnField, string>> = {}

    Object.entries(mapping).forEach(([colIdxStr, field]) => {
      if (!field) return
      const val = row[Number(colIdxStr)]
      if (val !== undefined && val !== '') {
        extracted[field] = sanitizeText(val)
      }
    })

    const fullName = extracted.fullName?.trim()
    if (!fullName) {
      errors.push({ rowIndex: rowNumber, message: `Row ${rowNumber}: Missing full name.` })
      return
    }

    const gender = parseExplicitGender(extracted.gender || '')
    const academicYear = parseAcademicYear(extracted.academicYear || '')
    const ratingNum = extracted.rating ? parseInt(extracted.rating, 10) : undefined
    const rating = ratingNum && !Number.isNaN(ratingNum) && ratingNum > 0 ? ratingNum : undefined

    const warnings: string[] = []
    if (gender === 'unspecified') {
      warnings.push('Gender/category not specified; must be verified manually.')
    }

    let eligibilityStatus: 'pending' | 'verified' | 'ineligible' = 'pending'
    let eligibilityNote: string | undefined
    if (options?.eligibleAcademicYears && options.eligibleAcademicYears.length > 0) {
      if (typeof academicYear === 'number') {
        if (options.eligibleAcademicYears.includes(academicYear)) {
          eligibilityStatus = 'verified'
        } else {
          eligibilityStatus = 'ineligible'
          eligibilityNote = `Academic year ${academicYear} does not match eligible year(s): ${options.eligibleAcademicYears.join(', ')}`
          warnings.push(eligibilityNote)
        }
      }
    }

    const participant: ParticipantInput = {
      fullName,
      studentId: extracted.studentId,
      university: extracted.university,
      faculty: extracted.faculty,
      academicYear,
      gender,
      fideId: extracted.fideId,
      rating,
      email: extracted.email,
      phone: extracted.phone,
      registeredAt: extracted.timestamp ? new Date(extracted.timestamp).toISOString() : undefined,
      registrationSource: options?.source || 'google_forms',
      registrationStatus: 'registered',
      eligibilityStatus,
      eligibilityNote,
      checkedIn: false,
    }

    // Duplicate detection against existing DB & current batch
    const normName = fullName.toLowerCase()
    const normSid = extracted.studentId?.toLowerCase()
    const normEmail = extracted.email?.toLowerCase()

    let duplicateOf: { id: string; fullName: string; reason: string } | undefined
    for (const ex of [...existingParticipants, ...seenInBatch]) {
      if (normSid && ex.studentId && ex.studentId.toLowerCase() === normSid) {
        duplicateOf = { id: ex.id, fullName: ex.fullName, reason: `Duplicate Student ID (${extracted.studentId})` }
        break
      }
      if (normEmail && ex.email && ex.email.toLowerCase() === normEmail) {
        duplicateOf = { id: ex.id, fullName: ex.fullName, reason: `Duplicate Email (${extracted.email})` }
        break
      }
      if (ex.fullName.toLowerCase() === normName) {
        duplicateOf = { id: ex.id, fullName: ex.fullName, reason: `Duplicate Full Name (${fullName})` }
        break
      }
    }

    const entry: ImportedParticipantRowResult = {
      rowIndex: rowNumber,
      participant,
      duplicateOf,
      warnings,
    }

    if (duplicateOf) {
      duplicates.push(entry)
    } else {
      validRows.push(entry)
      seenInBatch.push({
        id: `batch-${rowNumber}`,
        fullName,
        studentId: extracted.studentId,
        email: extracted.email,
      })
    }
  })

  return { validRows, duplicates, errors }
}

// ============================================================================
// PARTICIPANT LIST EXPORT HELPERS
// ============================================================================

export function exportParticipantsTable(
  participants: Participant[],
  options: { includeSensitiveContactAndStudentId: boolean }
): { headers: string[]; rows: string[][] } {
  const headers = options.includeSensitiveContactAndStudentId
    ? [
        'ID',
        'Full Name',
        'Student ID',
        'University',
        'Faculty',
        'Academic Year',
        'Gender/Category',
        'FIDE ID',
        'Rating',
        'Email',
        'Phone',
        'Registration Status',
        'Eligibility',
        'Checked In',
        'Registered At',
      ]
    : [
        'Full Name',
        'University',
        'Faculty',
        'Academic Year',
        'Gender/Category',
        'FIDE ID',
        'Rating',
        'Registration Status',
        'Eligibility',
        'Checked In',
      ]

  const rows = participants.map((p) =>
    options.includeSensitiveContactAndStudentId
      ? [
          p.id,
          p.fullName,
          p.studentId || '',
          p.university || '',
          p.faculty || '',
          p.academicYear !== undefined ? String(p.academicYear) : '',
          p.gender,
          p.fideId || '',
          p.rating !== undefined ? String(p.rating) : '',
          p.email || '',
          p.phone || '',
          p.registrationStatus,
          p.eligibilityStatus,
          p.checkedIn ? 'Yes' : 'No',
          p.registeredAt,
        ]
      : [
          p.fullName,
          p.university || '',
          p.faculty || '',
          p.academicYear !== undefined ? String(p.academicYear) : '',
          p.gender,
          p.fideId || '',
          p.rating !== undefined ? String(p.rating) : '',
          p.registrationStatus,
          p.eligibilityStatus,
          p.checkedIn ? 'Yes' : 'No',
        ]
  )

  return { headers, rows }
}
