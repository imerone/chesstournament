// ============================================================================
// PHASE 6 & v3.1 — OFFICIAL PDF REPORTS TESTS (EN / RU / KZ + ONE-PAGE ROUND PDF)
// ============================================================================

import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import type { AuditLogEntry, Participant, Tournament } from '../../types'
import { buildTournamentInputFromPreset, getPresetById } from '../presets'
import {
  generateOfficialDocument,
  type OfficialDocumentType,
  type PdfLanguage,
} from '../officialReports'
import { buildV3ReportSync } from '../v3Reports'

const ALL_DOC_TYPES: OfficialDocumentType[] = [
  'regulations',
  'registration_list',
  'check_in_list',
  'pairing_sheet',
  'round_protocols',
  'overall_standings',
  'men_standings',
  'women_standings',
  'full_report',
  'arbiter_report',
  'prize_certificates',
  'completion_audit',
]

function loadPngDataUrl(relPath: string): string {
  const bytes = fs.readFileSync(path.resolve(process.cwd(), relPath))
  return `data:image/png;base64,${bytes.toString('base64')}`
}

function makeParticipant(id: string, name: string, gender: 'male' | 'female', rating: number): Participant {
  const now = '2026-11-26T10:00:00.000Z'
  return {
    id,
    fullName: name,
    studentId: `NRX-${id}`,
    university: 'Narxoz University',
    faculty: 'SBIP',
    academicYear: 1,
    gender,
    rating,
    registeredAt: now,
    registrationSource: 'manual',
    registrationStatus: id === 'p4' ? 'withdrawn' : 'registered',
    eligibilityStatus: 'verified',
    checkedIn: true,
    withdrawnAt: id === 'p4' ? now : undefined,
    withdrawnRound: id === 'p4' ? 1 : undefined,
    withdrawnReason: id === 'p4' ? 'Medical' : undefined,
    createdAt: now,
    updatedAt: now,
  }
}

function makeFixture(): {
  tournament: Tournament
  participants: Participant[]
  auditLog: AuditLogEntry[]
} {
  const preset = getPresetById('presidents_cup_2026')!
  const input = buildTournamentInputFromPreset(preset)
  const participants: Participant[] = [
    makeParticipant('p1', 'Алибек Қасымхан', 'male', 1900),
    makeParticipant('p2', 'Айдана Сейіт', 'female', 1820),
    makeParticipant('p3', 'Дамир Нұрланов', 'male', 1750),
    makeParticipant('p4', 'Ерлан Тұрсын', 'male', 1650),
  ]

  const tournament: Tournament = {
    id: 't-cup-2026',
    name: input.name,
    description: input.description,
    venue: input.venue,
    arbiter: input.arbiter || 'Қанат Бас Төреші',
    organization: input.organization,
    date: input.date,
    tournamentType: 'individual',
    brandingTemplate: 'narxoz',
    format: 'swiss',
    status: 'running',
    rankingMode: 'points',
    colorMode: 'alternating',
    language: 'ru',
    teamIds: [],
    participantIds: participants.map((p) => p.id),
    swiss: input.swiss,
    regulations: input.regulations,
    currentRoundIndex: 0,
    liveRoundIndex: 0,
    rounds: [
      {
        id: 'r1',
        roundNumber: 1,
        status: 'completed',
        startTime: '2026-11-29T06:10:00.000Z',
        isLocked: false,
        matches: [
          {
            id: 'm1',
            roundId: 'r1',
            homeTeamId: 'p1',
            awayTeamId: 'p3',
            matchType: 'individual',
            boardNumber: 1,
            games: [
              {
                id: 'g1',
                matchId: 'm1',
                deskNumber: 1,
                whitePlayerId: 'p1',
                blackPlayerId: 'p3',
                result: '1-0',
                verified: true,
              },
            ],
          },
          {
            id: 'm2',
            roundId: 'r1',
            homeTeamId: 'p2',
            awayTeamId: 'p4',
            matchType: 'individual',
            boardNumber: 2,
            games: [
              {
                id: 'g2',
                matchId: 'm2',
                deskNumber: 1,
                whitePlayerId: 'p2',
                blackPlayerId: 'p4',
                result: '1-0F',
                verified: true,
              },
            ],
          },
        ],
      },
    ],
    createdAt: '2026-11-26T00:00:00.000Z',
    updatedAt: '2026-11-29T07:00:00.000Z',
  }

  const auditLog: AuditLogEntry[] = [
    {
      id: 'aud-1',
      tournamentId: tournament.id,
      timestamp: '2026-11-29T06:25:00.000Z',
      userId: 'arb-1',
      userName: 'Chief Arbiter',
      userRole: 'arbiter',
      action: 'withdraw_participant',
      entityType: 'participant',
      entityId: 'p4',
      reason: 'Medical withdrawal',
    },
  ]

  return { tournament, participants, auditLog }
}

describe('Phase 6 — Official PDF Documents Suite', () => {
  it('renders all 12 legacy v3.0 document types cleanly in Node', () => {
    const { tournament, participants, auditLog } = makeFixture()
    for (const docType of ALL_DOC_TYPES) {
      const doc = generateOfficialDocument(docType, tournament, participants, [], [], {
        language: 'en',
        roundIndex: 0,
        auditLog,
      })
      expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
      expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(5000)
    }
  })

  it('supports EN, RU, and KZ Cyrillic Extended characters without throwing', () => {
    const { tournament, participants, auditLog } = makeFixture()
    const langs: PdfLanguage[] = ['en', 'ru', 'kz']
    for (const lang of langs) {
      const doc = generateOfficialDocument('full_report', tournament, participants, [], [], {
        language: lang,
        auditLog,
      })
      expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
    }
  })

  it('omits female prize certificates when female count < minimum threshold (1 < 3)', () => {
    const { tournament, participants } = makeFixture()
    const doc = generateOfficialDocument('prize_certificates', tournament, participants, [], [], {
      language: 'en',
    })
    expect(doc.getNumberOfPages()).toBe(7)
  })
})

describe('v3.1 Simplified Reports & Branding Templates', () => {
  it('generates structured Narxoz University Official Report with official public/narxoz.png across EN/RU/KZ', () => {
    const { tournament, participants } = makeFixture()
    const narxozLogo = loadPngDataUrl('public/narxoz.png')

    for (const lang of ['en', 'ru', 'kz'] as const) {
      const doc = buildV3ReportSync('narxoz_official', tournament, participants, [], [], {
        language: lang,
        logoDataUrl: narxozLogo,
      })
      // 6 structured sections: Cover, Rules, Final Standings, Category Standings, Protocols, Statistics/Approval
      expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(6)
      expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(15000)
    }
  })

  it('generates streamlined Curius Application Report using public/newlogo.png across EN/RU/KZ', () => {
    const { tournament, participants } = makeFixture()
    const curiusLogo = loadPngDataUrl('public/newlogo.png')

    for (const lang of ['en', 'ru', 'kz'] as const) {
      const doc = buildV3ReportSync('curius_application', tournament, participants, [], [], {
        language: lang,
        logoDataUrl: curiusLogo,
      })
      expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1)
      expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(15000)
    }
  })

  it('fits Round Pairing Sheet strictly onto ONE A4 page even for a 40-player (20-board) round', () => {
    const { tournament } = makeFixture()
    const narxozLogo = loadPngDataUrl('public/narxoz.png')

    // Build a 40-player (20 boards) round
    const manyParticipants: Participant[] = Array.from({ length: 40 }, (_, i) =>
      makeParticipant(`bp-${i + 1}`, `Participant Full Name ${i + 1}`, i % 2 === 0 ? 'male' : 'female', 1900 - i * 10)
    )
    const manyMatches = Array.from({ length: 20 }, (_, i) => ({
      id: `bm-${i + 1}`,
      roundId: 'br1',
      homeTeamId: `bp-${i * 2 + 1}`,
      awayTeamId: `bp-${i * 2 + 2}`,
      matchType: 'individual' as const,
      boardNumber: i + 1,
      games: [],
    }))
    const bigTournament: Tournament = {
      ...tournament,
      participantIds: manyParticipants.map((p) => p.id),
      rounds: [{ id: 'br1', roundNumber: 1, status: 'published', startTime: null, isLocked: false, matches: manyMatches }],
    }

    const doc = buildV3ReportSync('round_pairing_sheet', bigTournament, manyParticipants, [], [], {
      language: 'kz',
      roundIndex: 0,
      logoDataUrl: narxozLogo,
    })
    expect(doc.getNumberOfPages()).toBe(1)
  })
})
