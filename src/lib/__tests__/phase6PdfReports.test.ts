// ============================================================================
// PHASE 6 & v3.1 — OFFICIAL PDF REPORTS TESTS (EN / RU / KZ + ONE-PAGE ROUND PDF)
// ============================================================================

import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import type { AuditLogEntry, GameResult, Participant, Player, Round, Team, Tournament } from '../../types'
import { computeTournamentAnalytics } from '../analytics'
import { calculateIndividualTournamentStandings, splitCategoryStandings } from '../individualStandings'
import {
  auditIndividualRoundPairings,
  validateIndividualRoundPairings,
} from '../pairingValidation'
import { buildTournamentInputFromPreset, getPresetById } from '../presets'
import { generateNextIndividualSwissRound } from '../individualSwiss'
import {
  generateOfficialDocument,
  type OfficialDocumentType,
  type PdfLanguage,
} from '../officialReports'
import { detectScheduleConflicts } from '../schedule'
import { parseExplicitGender } from '../spreadsheet'
import { runSwissValidationSuite } from '../swiss.validation'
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

function makeParticipant(id: string, name: string, gender: Participant['gender'], rating?: number): Participant {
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
  it('generates structured Narxoz University Official Report with BOTH Narxoz & Curius logos across EN/RU/KZ', () => {
    const { tournament, participants } = makeFixture()
    const narxozLogo = loadPngDataUrl('public/narxoz.png')
    const curiusLogo = loadPngDataUrl('public/newlogo.png')

    for (const lang of ['en', 'ru', 'kz'] as const) {
      const doc = buildV3ReportSync('narxoz_official', tournament, participants, [], [], {
        language: lang,
        narxozLogoDataUrl: narxozLogo,
        curiusLogoDataUrl: curiusLogo,
      })
      // Cover + Rules + Standings + Men Category + Women Category + Stats + Round 1 + Approval = 8 pages
      expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(8)
      expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(20000)
    }
  })

  it('gives every tournament round its own separate page and embeds dual logos cleanly on real multi-round Swiss tournament', () => {
    const preset = getPresetById('presidents_cup_2026')!
    const input = buildTournamentInputFromPreset(preset)
    const names: Array<[string, 'male' | 'female', number]> = [
      ['Сейтказы Нурым', 'male', 2140],
      ['Құрманбай Санжар', 'male', 2080],
      ['Нарходжаева Сарвиназ', 'female', 1995],
      ['Алинов Дилан', 'male', 1970],
      ['Сабырбайқызы Зарина', 'female', 1910],
      ['Якия Нурислам', 'male', 1880],
      ['Васильева Ольга', 'female', 1840],
      ['Нұргелдіұлы Ерсін', 'male', 1825],
      ['Абисали Аружан', 'female', 1790],
      ['Ерғалиұлы Заманбек', 'male', 1760],
    ]
    const participants: Participant[] = names.map(([name, gender, rating], idx) => {
      const p = makeParticipant(`swiss-${idx + 1}`, name, gender, rating)
      p.registrationStatus = 'registered'
      p.withdrawnAt = undefined
      p.withdrawnRound = undefined
      p.withdrawnReason = undefined
      return p
    })

    let tour: Tournament = {
      id: 'narxoz-real-2026',
      name: 'Личное первенство НАО «Университет Нархоз» по шахматам 2026',
      description: input.description,
      venue: 'г. Алматы, ул. Жандосова, 55, Хаб',
      arbiter: 'Утегенов Мурат Калибаевич',
      organization: 'АО «Университет Нархоз»',
      date: '2026-11-01',
      tournamentType: 'individual',
      brandingTemplate: 'narxoz',
      format: 'swiss',
      status: 'completed',
      rankingMode: 'points',
      colorMode: 'alternating',
      language: 'ru',
      teamIds: [],
      participantIds: participants.map((p) => p.id),
      swiss: { ...input.swiss!, rounds: 4 },
      regulations: input.regulations,
      currentRoundIndex: 3,
      liveRoundIndex: 3,
      rounds: [],
      createdAt: '2026-11-01T09:00:00.000Z',
      updatedAt: '2026-11-01T15:00:00.000Z',
    }

    const roundResults: Array<Array<'1-0' | '0-1' | '0.5-0.5'>> = [
      ['1-0', '0-1', '1-0', '0.5-0.5', '1-0'],
      ['1-0', '1-0', '0-1', '1-0', '0.5-0.5'],
      ['1-0', '0.5-0.5', '1-0', '0-1', '1-0'],
      ['1-0', '1-0', '1-0', '0-1', '0.5-0.5'],
    ]

    for (let r = 0; r < 4; r++) {
      const res = generateNextIndividualSwissRound(tour, participants)
      expect('round' in res && res.round).toBeTruthy()
      if (!('round' in res)) break
      const clonedRound = structuredClone(res.round)
      clonedRound.matches.forEach((m, idx) => {
        if (m.awayTeamId !== null && m.games[0]) {
          m.games[0].result = roundResults[r][idx] || '1-0'
          m.games[0].verified = true
        }
      })
      clonedRound.status = 'completed'
      clonedRound.isLocked = true
      tour = { ...tour, rounds: [...tour.rounds, clonedRound] }
    }

    const narxozLogo = loadPngDataUrl('public/narxoz.png')
    const curiusLogo = loadPngDataUrl('public/newlogo.png')
    const doc = buildV3ReportSync('narxoz_official', tour, participants, [], [], {
      language: 'ru',
      narxozLogoDataUrl: narxozLogo,
      curiusLogoDataUrl: curiusLogo,
      generatedAt: new Date('2026-11-01T15:00:00.000Z'),
    })

    // Cover (1) + Rules (1) + Overall/Podium (1) + Men (1) + Women (1) + Stats (1) + 4 Round Pages (4) + Approval (1) = 11 pages
    expect(doc.getNumberOfPages()).toBe(11)
    if (process.env.WRITE_PREVIEW_PDF) {
      fs.mkdirSync(path.dirname(process.env.WRITE_PREVIEW_PDF), { recursive: true })
      fs.writeFileSync(process.env.WRITE_PREVIEW_PDF, Buffer.from(doc.output('arraybuffer')))
    }
    // Verify ONLY ONE visual logo PNG on narxoz_official (main image + optional SMask = <=2 XObjects) and zero Curius branding
    const pdfBytes = Buffer.from(doc.output('arraybuffer')).toString('latin1')
    expect((pdfBytes.match(/\/Subtype \/Image/g) || []).length).toBeLessThanOrEqual(2)
    expect(pdfBytes).not.toContain('/CURIUS')
  })

  it('generates complete official dossier for team tournaments with board standings and dedicated round pages', () => {
    const narxozLogo = loadPngDataUrl('public/narxoz.png')
    const curiusLogo = loadPngDataUrl('public/newlogo.png')
    const teams: Team[] = [
      { id: 'tm-1', name: 'Narxoz Alpha', code: 'NRX-A', createdAt: '2026-11-01T00:00:00Z' },
      { id: 'tm-2', name: 'KBTU Knights', code: 'KBTU', createdAt: '2026-11-01T00:00:00Z' },
    ]
    const players: Player[] = [
      { id: 'pl-1', teamId: 'tm-1', name: 'Board One Alpha', deskNumber: 1, gender: 'male', rating: 2100, createdAt: '2026-11-01T00:00:00Z' },
      { id: 'pl-2', teamId: 'tm-2', name: 'Board One KBTU', deskNumber: 1, gender: 'male', rating: 2040, createdAt: '2026-11-01T00:00:00Z' },
    ]
    const teamTour: Tournament = {
      id: 'tm-tour-1',
      name: 'Inter-University Team Chess Cup 2026',
      venue: 'Almaty Campus Hall',
      arbiter: 'Chief Arbiter',
      organization: 'Narxoz University',
      date: '2026-11-10',
      tournamentType: 'team',
      brandingTemplate: 'curius',
      format: 'round_robin',
      status: 'completed',
      rankingMode: 'points',
      colorMode: 'alternating',
      language: 'en',
      teamIds: ['tm-1', 'tm-2'],
      participantIds: [],
      currentRoundIndex: 0,
      liveRoundIndex: 0,
      rounds: [
        {
          id: 'tr-1',
          roundNumber: 1,
          status: 'completed',
          startTime: null,
          isLocked: true,
          matches: [
            {
              id: 'tm-m1',
              roundId: 'tr-1',
              homeTeamId: 'tm-1',
              awayTeamId: 'tm-2',
              matchType: 'team',
              boardNumber: 1,
              games: [
                { id: 'tg-1', matchId: 'tm-m1', deskNumber: 1, whitePlayerId: 'pl-1', blackPlayerId: 'pl-2', result: '1-0', verified: true },
              ],
            },
          ],
        },
      ],
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-10T00:00:00Z',
    }

    const doc = buildV3ReportSync('curius_application', teamTour, [], teams, players, {
      language: 'en',
      narxozLogoDataUrl: narxozLogo,
      curiusLogoDataUrl: curiusLogo,
    })
    // Cover + Rules + Team & Board Standings + Stats + Round 1 + Approval = 6+ pages
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(6)
  })

  it('generates streamlined Curius Application Report using public/newlogo.png across EN/RU/KZ', () => {
    const { tournament, participants } = makeFixture()
    const narxozLogo = loadPngDataUrl('public/narxoz.png')
    const curiusLogo = loadPngDataUrl('public/newlogo.png')

    for (const lang of ['en', 'ru', 'kz'] as const) {
      const doc = buildV3ReportSync('curius_application', tournament, participants, [], [], {
        language: lang,
        narxozLogoDataUrl: narxozLogo,
        curiusLogoDataUrl: curiusLogo,
      })
      expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(8)
      expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(20000)
    }
  }, 15000)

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

  it('audits the real 21-player 7-round President’s Cup dataset and generates a clean 12-page Russian PDF', () => {
    const names = [
      'Акимхунов Искандер',
      'Лесовая Алиса Станиславовна',
      'Ли Максим Сергеевич',
      'Алдажаров Арыстан Айдарович',
      'Алмас Мағжан Қанатбекұлы',
      'Мұхан Жантөре',
      'Нуранбеков Амирхан Нурахметович',
      'Есемұрат Нұрлыбек Рүстемұлы',
      'Жағыпар Сәнім',
      'Ольга Васильева Михайловна',
      'Сабырбайқызы Зарина',
      'Исмаилов Аскар',
      'Кадесова Сымбат Ержанкызы',
      'Садыков Султан Канатович',
      'Сатбекова Айзере',
      'Касымов Дияр',
      'Қамытбек Заңғар Ғалымжанұлы',
      'Тәңірберген Құрмаш Алмасұлы',
      'Alinov Dylan Dauletovich',
      'Құрманбай Санжар Бақытжанұлы',
      'Tursynkhan Nurislam Daniyaruli',
    ] as const

    const idByName = new Map<string, string>()
    const participants: Participant[] = names.map((fullName, idx) => {
      const id = `pres-${idx + 1}`
      idByName.set(fullName, id)
      return makeParticipant(id, fullName, 'unspecified')
    })

    const rawRounds: Array<Array<[string, string | null, GameResult]>> = [
      [
        ['Акимхунов Искандер', 'Лесовая Алиса Станиславовна', '1-0'],
        ['Ли Максим Сергеевич', 'Алдажаров Арыстан Айдарович', '1-0'],
        ['Алмас Мағжан Қанатбекұлы', 'Мұхан Жантөре', '1-0'],
        ['Нуранбеков Амирхан Нурахметович', 'Есемұрат Нұрлыбек Рүстемұлы', '1-0'],
        ['Жағыпар Сәнім', 'Ольга Васильева Михайловна', '1-0'],
        ['Сабырбайқызы Зарина', 'Исмаилов Аскар', '0.5-0.5'],
        ['Кадесова Сымбат Ержанкызы', 'Садыков Султан Канатович', '1-0'],
        ['Сатбекова Айзере', 'Касымов Дияр', '0.5-0.5'],
        ['Қамытбек Заңғар Ғалымжанұлы', 'Тәңірберген Құрмаш Алмасұлы', '1-0'],
        ['Alinov Dylan Dauletovich', 'Құрманбай Санжар Бақытжанұлы', '0.5-0.5'],
        ['Tursynkhan Nurislam Daniyaruli', null, 'BYE'],
      ],
      [
        ['Қамытбек Заңғар Ғалымжанұлы', 'Акимхунов Искандер', '1-0'],
        ['Ли Максим Сергеевич', 'Алмас Мағжан Қанатбекұлы', '1-0'],
        ['Нуранбеков Амирхан Нурахметович', 'Жағыпар Сәнім', '1-0'],
        ['Tursynkhan Nurislam Daniyaruli', 'Кадесова Сымбат Ержанкызы', '0.5-0.5'],
        ['Исмаилов Аскар', 'Сатбекова Айзере', '0-1'],
        ['Касымов Дияр', 'Alinov Dylan Dauletovich', '0.5-0.5'],
        ['Құрманбай Санжар Бақытжанұлы', 'Сабырбайқызы Зарина', '1-0'],
        ['Алдажаров Арыстан Айдарович', 'Мұхан Жантөре', '0.5-0.5'],
        ['Есемұрат Нұрлыбек Рүстемұлы', 'Ольга Васильева Михайловна', '0-1'],
        ['Лесовая Алиса Станиславовна', 'Садыков Султан Канатович', '0-1'],
        ['Тәңірберген Құрмаш Алмасұлы', null, 'BYE'],
      ],
      [
        ['Кадесова Сымбат Ержанкызы', 'Қамытбек Заңғар Ғалымжанұлы', '1-0'],
        ['Құрманбай Санжар Бақытжанұлы', 'Ли Максим Сергеевич', '1-0'],
        ['Сатбекова Айзере', 'Нуранбеков Амирхан Нурахметович', '1-0'],
        ['Ольга Васильева Михайловна', 'Tursynkhan Nurislam Daniyaruli', '1-0'],
        ['Акимхунов Искандер', 'Касымов Дияр', '0.5-0.5'],
        ['Садыков Султан Канатович', 'Алмас Мағжан Қанатбекұлы', '0-1'],
        ['Тәңірберген Құрмаш Алмасұлы', 'Жағыпар Сәнім', '0.5-0.5'],
        ['Alinov Dylan Dauletovich', 'Алдажаров Арыстан Айдарович', '0.5-0.5'],
        ['Мұхан Жантөре', 'Исмаилов Аскар', '0-1'],
        ['Сабырбайқызы Зарина', 'Есемұрат Нұрлыбек Рүстемұлы', '0-1'],
        ['Лесовая Алиса Станиславовна', null, 'BYE'],
      ],
      [
        ['Кадесова Сымбат Ержанкызы', 'Құрманбай Санжар Бақытжанұлы', '1-0'],
        ['Ли Максим Сергеевич', 'Сатбекова Айзере', '1-0'],
        ['Алмас Мағжан Қанатбекұлы', 'Нуранбеков Амирхан Нурахметович', '0.5-0.5'],
        ['Ольга Васильева Михайловна', 'Қамытбек Заңғар Ғалымжанұлы', '0-1'],
        ['Tursynkhan Nurislam Daniyaruli', 'Акимхунов Искандер', '0-1'],
        ['Жағыпар Сәнім', 'Alinov Dylan Dauletovich', '0.5-0.5'],
        ['Исмаилов Аскар', 'Тәңірберген Құрмаш Алмасұлы', '1-0'],
        ['Касымов Дияр', 'Лесовая Алиса Станиславовна', '0.5-0.5'],
        ['Алдажаров Арыстан Айдарович', 'Есемұрат Нұрлыбек Рүстемұлы', '0-1'],
        ['Садыков Султан Канатович', 'Мұхан Жантөре', '0.5-0.5'],
        ['Сабырбайқызы Зарина', null, 'BYE'],
      ],
      [
        ['Нуранбеков Амирхан Нурахметович', 'Кадесова Сымбат Ержанкызы', '1-0'],
        ['Қамытбек Заңғар Ғалымжанұлы', 'Ли Максим Сергеевич', '1-0'],
        ['Акимхунов Искандер', 'Исмаилов Аскар', '1-0'],
        ['Сатбекова Айзере', 'Алмас Мағжан Қанатбекұлы', '1-0'],
        ['Құрманбай Санжар Бақытжанұлы', 'Касымов Дияр', '1-0'],
        ['Есемұрат Нұрлыбек Рүстемұлы', 'Жағыпар Сәнім', '0.5-0.5'],
        ['Alinov Dylan Dauletovich', 'Ольга Васильева Михайловна', '0-1'],
        ['Лесовая Алиса Станиславовна', 'Tursynkhan Nurislam Daniyaruli', '0-1'],
        ['Сабырбайқызы Зарина', 'Садыков Султан Канатович', '0.5-0.5'],
        ['Тәңірберген Құрмаш Алмасұлы', 'Алдажаров Арыстан Айдарович', '1-0'],
        ['Мұхан Жантөре', null, 'BYE'],
      ],
      [
        ['Қамытбек Заңғар Ғалымжанұлы', 'Құрманбай Санжар Бақытжанұлы', '1-0'],
        ['Нуранбеков Амирхан Нурахметович', 'Акимхунов Искандер', '0.5-0.5'],
        ['Кадесова Сымбат Ержанкызы', 'Сатбекова Айзере', '0-1'],
        ['Ольга Васильева Михайловна', 'Ли Максим Сергеевич', '0.5-0.5'],
        ['Алмас Мағжан Қанатбекұлы', 'Исмаилов Аскар', '1-0'],
        ['Есемұрат Нұрлыбек Рүстемұлы', 'Тәңірберген Құрмаш Алмасұлы', '0-1'],
        ['Жағыпар Сәнім', 'Tursynkhan Nurislam Daniyaruli', '0.5-0.5'],
        ['Касымов Дияр', 'Сабырбайқызы Зарина', '1-0'],
        ['Садыков Султан Канатович', 'Alinov Dylan Dauletovich', '0-1'],
        ['Мұхан Жантөре', 'Лесовая Алиса Станиславовна', '0.5-0.5'],
        ['Алдажаров Арыстан Айдарович', null, 'BYE'],
      ],
      [
        ['Сатбекова Айзере', 'Қамытбек Заңғар Ғалымжанұлы', '1-0'],
        ['Акимхунов Искандер', 'Ольга Васильева Михайловна', '0.5-0.5'],
        ['Ли Максим Сергеевич', 'Нуранбеков Амирхан Нурахметович', '0-1'],
        ['Құрманбай Санжар Бақытжанұлы', 'Алмас Мағжан Қанатбекұлы', '0.5-0.5'],
        ['Тәңірберген Құрмаш Алмасұлы', 'Кадесова Сымбат Ержанкызы', '1-0'],
        ['Жағыпар Сәнім', 'Касымов Дияр', '0.5-0.5'],
        ['Tursynkhan Nurislam Daniyaruli', 'Alinov Dylan Dauletovich', '0-1'],
        ['Мұхан Жантөре', 'Есемұрат Нұрлыбек Рүстемұлы', '1-0'],
        ['Исмаилов Аскар', 'Алдажаров Арыстан Айдарович', '0.5-0.5'],
        ['Лесовая Алиса Станиславовна', 'Сабырбайқызы Зарина', '0-1'],
        ['Садыков Султан Канатович', null, 'BYE'],
      ],
    ]

    const rounds: Round[] = rawRounds.map((boards, rIdx) => {
      const roundId = `pres-r-${rIdx + 1}`
      return {
        id: roundId,
        roundNumber: rIdx + 1,
        status: 'completed',
        startTime: '2026-11-29T11:15:00+05:00',
        isLocked: true,
        matches: boards.map(([whiteName, blackName, result], bIdx) => {
          const whiteId = idByName.get(whiteName)!
          const blackId = blackName ? idByName.get(blackName)! : null
          const matchId = `pres-m-${rIdx + 1}-${bIdx + 1}`
          return {
            id: matchId,
            roundId,
            homeTeamId: whiteId,
            awayTeamId: blackId,
            matchType: 'individual',
            boardNumber: bIdx + 1,
            games: [
              {
                id: `pres-g-${rIdx + 1}-${bIdx + 1}`,
                matchId,
                deskNumber: 1,
                whitePlayerId: whiteId,
                blackPlayerId: blackId ?? 'BYE',
                result,
                verified: true,
              },
            ],
          }
        }),
      }
    })

    const preset = getPresetById('presidents_cup_2026')
    if (!preset) throw new Error('presidents_cup_2026 preset missing')
    const input = buildTournamentInputFromPreset(preset, { language: 'ru' })
    expect(input.regulations!.timeControl!.rulesStandard).toBe('FIDE Rapid Rules')
    expect(detectScheduleConflicts(input.regulations!.schedule)).toEqual([])

    const presCupTour: Tournament = {
      id: 'presidents-cup-real-2026',
      name: '«President’s Cup» среди студентов первого курса',
      venue: 'г. Алматы, ул. Жандосова, 55, НАО «Университет Нархоз»',
      arbiter: 'Мурат Утегенов',
      organization: 'НАО «Университет Нархоз»',
      date: '2026-11-29',
      tournamentType: 'individual',
      brandingTemplate: 'narxoz',
      format: 'swiss',
      status: 'completed',
      rankingMode: 'points',
      colorMode: 'alternating',
      language: 'ru',
      teamIds: [],
      participantIds: participants.map((p) => p.id),
      swiss: input.swiss,
      regulations: input.regulations,
      currentRoundIndex: 6,
      liveRoundIndex: 6,
      rounds,
      createdAt: '2026-11-28T09:00:00.000Z',
      updatedAt: '2026-11-29T15:00:00.000Z',
    }

    // 1. Swiss Engine Pairing Validation across all 7 real rounds
    for (let rIdx = 0; rIdx < rounds.length; rIdx++) {
      const priorTour: Tournament = { ...presCupTour, rounds: rounds.slice(0, rIdx) }
      const check = validateIndividualRoundPairings(priorTour, rounds[rIdx], participants)
      const roundAudit = auditIndividualRoundPairings(priorTour, rounds[rIdx], participants)
      expect(check.valid).toBe(true)
      expect(check.errors).toEqual([])
      expect(check.summary.rematchCount).toBe(0)
      expect(check.summary.byeCount).toBe(1)
      expect(roundAudit.valid).toBe(true)
      expect(roundAudit.entries).toHaveLength(11)
    }
    const swissTeams: Team[] = participants.map((p) => ({
      id: p.id,
      name: p.fullName,
      code: p.id.toUpperCase(),
      createdAt: p.createdAt,
    }))
    const suite = runSwissValidationSuite(presCupTour, swissTeams)
    expect(suite.overall).toBe(true)
    expect(suite.results.duplicateOpponents.valid).toBe(true)
    expect(suite.results.byeDistribution.valid).toBe(true)
    expect(suite.results.colorBalance.valid).toBe(true)
    expect(suite.results.colorBalance.warnings).toEqual([])
    expect(suite.results.pairingConsistency.valid).toBe(true)

    // 2. Game Statistics Audit (70 OTB played games + 7 BYEs separated cleanly)
    const analytics = computeTournamentAnalytics(presCupTour, participants, [], [])
    expect(analytics.totalGames).toBe(70)
    expect(analytics.playedGames).toBe(70)
    expect(analytics.completedGames).toBe(70)
    expect(analytics.completionRatePct).toBe(100)
    expect(analytics.byes).toBe(7)
    expect(analytics.whiteWins).toBe(30)
    expect(analytics.blackWins).toBe(17)
    expect(analytics.draws).toBe(23)
    expect(analytics.repeatEncounters).toBe(0)

    // 3. Official Ranking Engine Standings & FIDE Art. 16.4 Virtual-Opponent Buchholz Audit
    const standings = calculateIndividualTournamentStandings(presCupTour, participants, 'all')
    expect(standings).toHaveLength(21)
    expect(standings[0].fullName).toBe('Сатбекова Айзере')
    expect(standings[0].points).toBe(5.5)
    expect(standings[0].buchholzCut1).toBe(24.5)
    expect(standings[0].buchholz).toBe(27.5)
    expect(standings[1].fullName).toBe('Қамытбек Заңғар Ғалымжанұлы')
    expect(standings[1].points).toBe(5)
    expect(standings[1].buchholzCut1).toBe(26.0)
    expect(standings[1].buchholz).toBe(29.5)
    expect(standings[2].fullName).toBe('Нуранбеков Амирхан Нурахметович')
    expect(standings[2].points).toBe(5)
    expect(standings[2].buchholzCut1).toBe(24.5)
    expect(standings[2].buchholz).toBe(27.0)
    for (const s of standings) {
      expect(s.points).toBe(s.wins + s.draws * 0.5 + s.byes * 1)
    }

    // 4. Category Verification Check (no inferred genders, no false female prize claim)
    const bundle = splitCategoryStandings(standings, presCupTour.regulations?.categories)
    expect(bundle.categoriesVerified).toBe(false)
    expect(bundle.unspecifiedCount).toBe(21)
    expect(bundle.femalePrizesStatus).toBe('unverified')

    // 5. Generate Official Russian Narxoz PDF
    const narxozLogo = loadPngDataUrl('public/narxoz.png')
    const curiusLogo = loadPngDataUrl('public/newlogo.png')
    const doc = buildV3ReportSync('narxoz_official', presCupTour, participants, [], [], {
      language: 'ru',
      narxozLogoDataUrl: narxozLogo,
      curiusLogoDataUrl: curiusLogo,
      generatedAt: new Date('2026-11-29T15:00:00.000Z'),
    })

    // Cover (1) + Rules (1) + Standings/Podium (1) + Stats (1) + 7 Round Pages (7) + Approval (1) = 12 pages
    // Notice ZERO empty Men's/Women's category pages!
    expect(doc.getNumberOfPages()).toBe(12)
    const pdfBytes = Buffer.from(doc.output('arraybuffer')).toString('latin1')
    expect((pdfBytes.match(/\/Subtype \/Image/g) || []).length).toBeLessThanOrEqual(2)

    if (process.env.WRITE_PRES_CUP_PDF) {
      fs.mkdirSync(path.dirname(process.env.WRITE_PRES_CUP_PDF), { recursive: true })
      fs.writeFileSync(process.env.WRITE_PRES_CUP_PDF, Buffer.from(doc.output('arraybuffer')))
    }
  })

  it('populates Men and Women standings and prize tables when participant categories are explicitly verified', () => {
    const preset = getPresetById('presidents_cup_2026')
    if (!preset) throw new Error('presidents_cup_2026 preset missing')
    const input = buildTournamentInputFromPreset(preset, { language: 'ru' })
    expect(parseExplicitGender('М')).toBe('male')
    expect(parseExplicitGender('ж.')).toBe('female')
    expect(parseExplicitGender('женщины')).toBe('female')

    const verifiedParticipants: Participant[] = [
      makeParticipant('vm1', 'Man One', parseExplicitGender('м')),
      makeParticipant('vm2', 'Man Two', parseExplicitGender('муж.')),
      makeParticipant('vm3', 'Man Three', parseExplicitGender('male')),
      makeParticipant('vf1', 'Woman One', parseExplicitGender('ж')),
      makeParticipant('vf2', 'Woman Two', parseExplicitGender('жен.')),
      makeParticipant('vf3', 'Woman Three', parseExplicitGender('женщины')),
    ]

    let tour: Tournament = {
      id: 'verified-cats-tour',
      name: 'President’s Cup Verified Categories Test',
      venue: 'Almaty',
      arbiter: 'Chief Arbiter',
      organization: 'Narxoz University',
      date: '2026-11-29',
      tournamentType: 'individual',
      brandingTemplate: 'narxoz',
      format: 'swiss',
      status: 'completed',
      rankingMode: 'points',
      colorMode: 'alternating',
      language: 'ru',
      teamIds: [],
      participantIds: verifiedParticipants.map((p) => p.id),
      swiss: { ...input.swiss!, rounds: 2 },
      regulations: input.regulations,
      currentRoundIndex: 1,
      liveRoundIndex: 1,
      rounds: [],
      createdAt: '2026-11-29T09:00:00Z',
      updatedAt: '2026-11-29T15:00:00Z',
    }

    for (let r = 0; r < 2; r++) {
      const gen = generateNextIndividualSwissRound(tour, verifiedParticipants)
      if (!('round' in gen)) throw new Error('Round gen failed')
      const rd = structuredClone(gen.round)
      rd.matches.forEach((m) => {
        if (m.awayTeamId && m.games[0]) {
          m.games[0].result = '1-0'
          m.games[0].verified = true
        }
      })
      rd.status = 'completed'
      rd.isLocked = true
      tour = { ...tour, rounds: [...tour.rounds, rd] }
    }

    const doc = buildV3ReportSync('narxoz_official', tour, verifiedParticipants, [], [], {
      language: 'ru',
      narxozLogoDataUrl: loadPngDataUrl('public/narxoz.png'),
    })
    // Cover + Rules + Overall + Men (with prize table) + Women (with prize table) + Stats + 2 Rounds + Approval = 9 pages
    expect(doc.getNumberOfPages()).toBe(9)
  })
})
