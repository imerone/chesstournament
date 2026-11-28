// ============================================================================
// OFFICIAL TOURNAMENT PDF DOCUMENT GENERATOR — Curius v3.0
// ============================================================================
// Generates 12 official printable A4 PDF documents with full English, Russian,
// and Kazakh (Cyrillic Extended) typography via embedded DejaVu fonts.
// Works identically in browser downloads and Node Vitest verification.
// Never fabricates results, ratings, approvals, or signatures.
// ============================================================================

import { jsPDF } from 'jspdf'
import autoTable, { type UserOptions } from 'jspdf-autotable'
import type {
  AuditLogEntry,
  DrawingOfLotsDecision,
  GameResult,
  IndividualStanding,
  Participant,
  Player,
  Round,
  ScheduleConflict,
  Team,
  Tournament,
} from '../types'
import { fontData } from './fonts'
import {
  calculateIndividualTournamentStandings,
  splitCategoryStandings,
} from './individualStandings'
import { computeTournamentAnalytics } from './analytics'
import { computeRegistrationStats } from './registration'
import { detectScheduleConflicts, getRegistrationDeadlineStatus } from './schedule'
import { validateTournamentPreLaunch } from './validation'
import { calculateTeamStandings } from './standings'

export type OfficialDocumentType =
  | 'regulations'
  | 'registration_list'
  | 'check_in_list'
  | 'pairing_sheet'
  | 'round_protocols'
  | 'overall_standings'
  | 'men_standings'
  | 'women_standings'
  | 'full_report'
  | 'arbiter_report'
  | 'prize_certificates'
  | 'completion_audit'

export type PdfLanguage = 'en' | 'ru' | 'kz'

export interface OfficialDocumentOptions {
  language?: PdfLanguage
  roundIndex?: number
  includeStudentIdsInRegistration?: boolean
  auditLog?: AuditLogEntry[]
  generatedAt?: Date
}

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number }
}

const A4_PORTRAIT = { width: 210, height: 297, marginX: 15, topY: 22, bottomY: 20 }
const A4_LANDSCAPE = { width: 297, height: 210, marginX: 16, topY: 20, bottomY: 18 }

const PALETTE = {
  primary: [153, 27, 46] as [number, number, number], // Narxoz / Academic Crimson
  dark: [24, 24, 27] as [number, number, number],
  muted: [100, 116, 139] as [number, number, number],
  border: [203, 213, 225] as [number, number, number],
  lightBg: [248, 250, 252] as [number, number, number],
  warnBg: [254, 243, 199] as [number, number, number],
  warnText: [146, 64, 14] as [number, number, number],
  errBg: [254, 226, 226] as [number, number, number],
  errText: [153, 27, 27] as [number, number, number],
  okBg: [220, 252, 231] as [number, number, number],
  okText: [22, 101, 52] as [number, number, number],
}

interface PdfLabels {
  systemStamp: string
  page: string
  of: string
  generated: string
  provisionalNotice: string
  finalBanner: string
  organizer: string
  venue: string
  date: string
  chiefArbiter: string
  format: string
  timeControl: string
  noShow: string
  pairingSoftware: string
  repeatEncounters: string
  prohibited: string
  allowed: string
  tiebreakOrder: string
  scoring: string
  schedule: string
  scheduleOverlapTitle: string
  participantSig: string
  whiteSig: string
  blackSig: string
  chiefArbiterSig: string
  organizerSig: string
  blankSigHint: string
  provisional: string
  finalStatus: string
  femalePrizesOmitted: string
  round: string
  board: string
  white: string
  black: string
  result: string
  signature: string
  status: string
  note: string
  rank: string
  player: string
  category: string
  rating: string
  played: string
  wdl: string
  points: string
  bhCut1: string
  bh: string
  wins: string
  directEnc: string
  lots: string
  noData: string
  titles: Record<OfficialDocumentType, string>
  tiebreakNames: Record<string, string>
}

const LABELS: Record<PdfLanguage, PdfLabels> = {
  en: {
    systemStamp: 'Curius v3.0 — Official Tournament Documentation',
    page: 'Page',
    of: 'of',
    generated: 'Generated',
    provisionalNotice: 'PROVISIONAL DOCUMENT — Some tournament rounds or game results remain unresolved.',
    finalBanner: 'FINAL OFFICIAL CLASSIFICATION — All tournament games are resolved.',
    organizer: 'Organizer',
    venue: 'Venue',
    date: 'Date',
    chiefArbiter: 'Chief Arbiter',
    format: 'Format',
    timeControl: 'Time Control',
    noShow: 'No-Show Threshold',
    pairingSoftware: 'Official Pairing Software',
    repeatEncounters: 'Repeat Encounters',
    prohibited: 'Prohibited',
    allowed: 'Permitted by rule',
    tiebreakOrder: 'Official Tiebreak Priority',
    scoring: 'Scoring System',
    schedule: 'Official Schedule',
    scheduleOverlapTitle: 'ADMINISTRATIVE SCHEDULING CONFLICT DETECTED',
    participantSig: 'Signature',
    whiteSig: 'White Sig.',
    blackSig: 'Black Sig.',
    chiefArbiterSig: 'Chief Arbiter Signature',
    organizerSig: 'Tournament Organizer Signature',
    blankSigHint: 'Signed manually after physical verification',
    provisional: 'PROVISIONAL',
    finalStatus: 'FINAL',
    femalePrizesOmitted: 'Female prize places are NOT awarded under tournament regulations due to insufficient female participants.',
    round: 'Round',
    board: 'Bd',
    white: 'White',
    black: 'Black',
    result: 'Result',
    signature: 'Signature',
    status: 'Status',
    note: 'Arbiter Note',
    rank: 'Rank',
    player: 'Participant',
    category: 'Cat.',
    rating: 'Rating',
    played: 'Pl',
    wdl: 'W/D/L',
    points: 'Pts',
    bhCut1: 'BH-C1',
    bh: 'BH',
    wins: 'Wins',
    directEnc: 'DE',
    lots: 'Lots',
    noData: 'No records available yet for this section.',
    titles: {
      regulations: 'OFFICIAL TOURNAMENT REGULATIONS',
      registration_list: 'PARTICIPANT REGISTRATION LIST',
      check_in_list: 'TOURNAMENT HALL CHECK-IN SHEET',
      pairing_sheet: 'OFFICIAL PAIRING SHEET',
      round_protocols: 'TOURNAMENT ROUND PROTOCOLS',
      overall_standings: 'OVERALL TOURNAMENT STANDINGS',
      men_standings: "MEN'S CLASSIFICATION STANDINGS",
      women_standings: "WOMEN'S CLASSIFICATION STANDINGS",
      full_report: 'COMPREHENSIVE OFFICIAL TOURNAMENT REPORT',
      arbiter_report: 'ARBITER OPERATIONS & EXCEPTION REPORT',
      prize_certificates: 'OFFICIAL PRIZE-WINNER CERTIFICATES',
      completion_audit: 'TOURNAMENT COMPLETION & READINESS AUDIT',
    },
    tiebreakNames: {
      buchholz_cut1: 'Buchholz Cut-1',
      buchholz: 'Full Buchholz',
      wins: 'Number of Victories',
      direct_encounter: 'Direct Encounter',
      drawing_of_lots: 'Drawing of Lots',
      median_buchholz: 'Median Buchholz',
      sonneborn_berger: 'Sonneborn-Berger',
      cumulative: 'Cumulative',
    },
  },
  ru: {
    systemStamp: 'Curius v3.0 — Официальная турнирная документация',
    page: 'Стр.',
    of: 'из',
    generated: 'Сформировано',
    provisionalNotice: 'ПРЕДВАРИТЕЛЬНЫЙ ДОКУМЕНТ — В турнире имеются незавершённые туры или партии.',
    finalBanner: 'ОКОНЧАТЕЛЬНЫЙ ЗАЧЁТ — Все партии турнира завершены.',
    organizer: 'Организатор',
    venue: 'Место проведения',
    date: 'Дата',
    chiefArbiter: 'Главный судья',
    format: 'Система',
    timeControl: 'Контроль времени',
    noShow: 'Время опоздания',
    pairingSoftware: 'Программа жеребьёвки',
    repeatEncounters: 'Повторные встречи',
    prohibited: 'Запрещены',
    allowed: 'Допускаются по регламенту',
    tiebreakOrder: 'Приоритет дополнительных показателей',
    scoring: 'Система начисления очков',
    schedule: 'Официальное расписание',
    scheduleOverlapTitle: 'ОБНАРУЖЕН КОНФЛИКТ В РАСПИСАНИИ',
    participantSig: 'Подпись',
    whiteSig: 'Подп. Б',
    blackSig: 'Подп. Ч',
    chiefArbiterSig: 'Подпись главного судьи',
    organizerSig: 'Подпись организатора',
    blankSigHint: 'Заверяется вручную после проверки',
    provisional: 'ПРЕДВАРИТЕЛЬНО',
    finalStatus: 'ИТОГ',
    femalePrizesOmitted: 'Женские призовые места НЕ присуждаются согласно положению из-за недостаточного числа участниц.',
    round: 'Тур',
    board: 'Дос',
    white: 'Белые',
    black: 'Чёрные',
    result: 'Рез.',
    signature: 'Подпись',
    status: 'Статус',
    note: 'Примечание судьи',
    rank: 'Место',
    player: 'Участник',
    category: 'Кат.',
    rating: 'Рейт.',
    played: 'Игр',
    wdl: 'В/Н/П',
    points: 'Очки',
    bhCut1: 'БХ-Ус1',
    bh: 'БХ',
    wins: 'Поб.',
    directEnc: 'ЛВ',
    lots: 'Жреб.',
    noData: 'Данные для этого раздела пока отсутствуют.',
    titles: {
      regulations: 'ОФИЦИАЛЬНОЕ ПОЛОЖЕНИЕ О ТУРНИРЕ',
      registration_list: 'СПИСОК ЗАРЕГИСТРИРОВАННЫХ УЧАСТНИКОВ',
      check_in_list: 'ЛИСТ ОЧНОЙ РЕГИСТРАЦИИ (CHECK-IN)',
      pairing_sheet: 'ЖЕРЕБЬЁВОЧНЫЙ ЛИСТ ТУРА',
      round_protocols: 'ПРОТОКОЛЫ ТУРОВ',
      overall_standings: 'ОБЩАЯ ТУРНИРНАЯ ТАБЛИЦА',
      men_standings: 'ИТОГИ В МУЖСКОМ ЗАЧЁТЕ',
      women_standings: 'ИТОГИ В ЖЕНСКОМ ЗАЧЁТЕ',
      full_report: 'ПОЛНЫЙ ОФИЦИАЛЬНЫЙ ОТЧЁТ О ТУРНИРЕ',
      arbiter_report: 'ОТЧЁТ СУДЕЙСКОЙ КОЛЛЕГИИ И ИСКЛЮЧЕНИЙ',
      prize_certificates: 'ДИПЛОМЫ ПРИЗЁРОВ ТУРНИРА',
      completion_audit: 'АУДИТ ЗАВЕРШЕНИЯ И ГОТОВНОСТИ ТУРНИРА',
    },
    tiebreakNames: {
      buchholz_cut1: 'Усечённый Бухгольц (Cut-1)',
      buchholz: 'Полный Бухгольц',
      wins: 'Количество побед',
      direct_encounter: 'Личная встреча',
      drawing_of_lots: 'Жребий',
      median_buchholz: 'Медианный Бухгольц',
      sonneborn_berger: 'Зоннеборн-Бергер',
      cumulative: 'Прогрессивный коэффициент',
    },
  },
  kz: {
    systemStamp: 'Curius v3.0 — Ресми турнир құжаттамасы',
    page: 'Бет',
    of: '/',
    generated: 'Жасалды',
    provisionalNotice: 'АЛДЫН АЛА ҚҰЖАТ — Аяқталмаған турлар немесе партиялар бар.',
    finalBanner: 'ҚОРЫТЫНДЫ ЕСЕП — Барлық партиялар аяқталды.',
    organizer: 'Ұйымдастырушы',
    venue: 'Өткізу орны',
    date: 'Күні',
    chiefArbiter: 'Бас төреші',
    format: 'Жүйесі',
    timeControl: 'Уақыт бақылауы',
    noShow: 'Кешігу шегі',
    pairingSoftware: 'Жеребе бағдарламасы',
    repeatEncounters: 'Қайта кездесулер',
    prohibited: 'Тыйым салынған',
    allowed: 'Ереже бойынша рұқсат етілген',
    tiebreakOrder: 'Қосымша көрсеткіштер реті',
    scoring: 'Ұпай есептеу жүйесі',
    schedule: 'Ресми кесте',
    scheduleOverlapTitle: 'КЕСТЕДЕ ҚАЙШЫЛЫҚ АНЫҚТАЛДЫ',
    participantSig: 'Қолы',
    whiteSig: 'Ақ қолы',
    blackSig: 'Қара қолы',
    chiefArbiterSig: 'Бас төрешінің қолы',
    organizerSig: 'Ұйымдастырушының қолы',
    blankSigHint: 'Тексеруден кейін қолмен қойылады',
    provisional: 'АЛДЫН АЛА',
    finalStatus: 'ҚОРЫТЫНДЫ',
    femalePrizesOmitted: 'Әйелдер арасындағы жүлделі орындар қатысушылар саны жеткіліксіз болғандықтан берілмейді.',
    round: 'Тур',
    board: 'Тақ',
    white: 'Ақтар',
    black: 'Қаралар',
    result: 'Нәт.',
    signature: 'Қолы',
    status: 'Мәртебе',
    note: 'Төреші ескертпесі',
    rank: 'Орын',
    player: 'Қатысушы',
    category: 'Сат.',
    rating: 'Рейт.',
    played: 'Ойын',
    wdl: 'Ж/Т/Ұ',
    points: 'Ұпай',
    bhCut1: 'БХ-1',
    bh: 'БХ',
    wins: 'Жеңіс',
    directEnc: 'ЖК',
    lots: 'Жеребе',
    noData: 'Бұл бөлім бойынша деректер әлі жоқ.',
    titles: {
      regulations: 'ТУРНИРДІҢ РЕСМИ ЕРЕЖЕСІ',
      registration_list: 'ТІРКЕЛГЕН ҚАТЫСУШЫЛАР ТІЗІМІ',
      check_in_list: 'ТІКЕЛЕЙ ТІРКЕУ ПАРАҒЫ (CHECK-IN)',
      pairing_sheet: 'ТУР ЖЕРЕБЕ ПАРАҒЫ',
      round_protocols: 'ТУР ХАТТАМАЛАРЫ',
      overall_standings: 'ЖАЛПЫ ТУРНИР КЕСТЕСІ',
      men_standings: 'ЕРЛЕР САНАТЫНЫҢ ҚОРЫТЫНДЫСЫ',
      women_standings: 'ӘЙЕЛДЕР САНАТЫНЫҢ ҚОРЫТЫНДЫСЫ',
      full_report: 'ТУРНИР ТУРАЛЫ ТОЛЫҚ РЕСМИ ЕСЕП',
      arbiter_report: 'ТӨРЕШІЛЕР АЛҚАСЫНЫҢ ЕСЕБІ',
      prize_certificates: 'ЖҮЛДЕГЕРЛЕР ДИПЛОМДАРЫ',
      completion_audit: 'ТУРНИРДІ АЯҚТАУ ЖӘНЕ ДАЙЫНДЫҚ АУДИТІ',
    },
    tiebreakNames: {
      buchholz_cut1: 'Қысқартылған Бухгольц (Cut-1)',
      buchholz: 'Толық Бухгольц',
      wins: 'Жеңіс саны',
      direct_encounter: 'Жеке кездесу',
      drawing_of_lots: 'Жеребе тарту',
      median_buchholz: 'Медианалық Бухгольц',
      sonneborn_berger: 'Зоннеборн-Бергер',
      cumulative: 'Прогрессивті коэффициент',
    },
  },
}

// ============================================================================
// FONT & DOC INITIALIZATION
// ============================================================================

function loadDejavuFonts(doc: jsPDF): { sans: string; serif: string } {
  try {
    for (const f of fontData) {
      const fileName = `${f.name}-${f.style}.ttf`
      doc.addFileToVFS(fileName, f.base64)
      doc.addFont(fileName, f.name, f.style)
    }
    doc.setFont('DejaVuSans', 'normal')
    return { sans: 'DejaVuSans', serif: 'DejaVuSerif' }
  } catch {
    doc.setFont('helvetica', 'normal')
    return { sans: 'helvetica', serif: 'helvetica' }
  }
}

function fmtDateTime(date: Date): string {
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

function fmtIsoShort(iso?: string | null): string {
  if (!iso) return '—'
  return iso.replace('T', ' ').slice(0, 16)
}

function genderShort(gender: string): string {
  if (gender === 'male') return 'M'
  if (gender === 'female') return 'F'
  if (gender === 'other') return 'O'
  return '—'
}

function formatResult(res: GameResult | null | undefined, hasBye: boolean): string {
  if (hasBye || res === 'BYE') return 'BYE (1-0)'
  if (!res) return '...'
  if (res === '0.5-0.5') return '½ - ½'
  return res
}

function isTournamentComplete(tournament: Tournament): boolean {
  if (tournament.rounds.length === 0) return false
  return tournament.rounds.every((round) =>
    round.matches.every((m) =>
      m.awayTeamId === null ? true : m.games.every((g) => g.result !== null && g.result !== 'DISPUTED')
    )
  )
}

// ============================================================================
// CORE PDF GENERATOR CLASS
// ============================================================================

export class OfficialPdfGenerator {
  private doc!: JsPdfWithAutoTable
  private fonts = { sans: 'DejaVuSans', serif: 'DejaVuSerif' }
  private labels!: PdfLabels
  private orientation: 'portrait' | 'landscape' = 'portrait'
  private y = 22
  private generatedAt = new Date()

  private get geom() {
    return this.orientation === 'landscape' ? A4_LANDSCAPE : A4_PORTRAIT
  }

  private initDoc(orientation: 'portrait' | 'landscape', lang: PdfLanguage, docTitle: string, generatedAt: Date) {
    this.orientation = orientation
    this.labels = LABELS[lang]
    this.generatedAt = generatedAt
    this.doc = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true }) as JsPdfWithAutoTable
    this.fonts = loadDejavuFonts(this.doc)
    this.doc.setProperties({
      title: docTitle,
      creator: 'Curius v3.0',
      subject: this.labels.systemStamp,
    })
    this.y = this.geom.topY
  }

  private drawPageHeader(tournament: Tournament, title: string, subtitle?: string) {
    const g = this.geom
    const d = this.doc

    // Top accent bar
    d.setFillColor(...PALETTE.primary)
    d.rect(g.marginX, 10, g.width - g.marginX * 2, 1.4, 'F')

    d.setFont(this.fonts.sans, 'bold')
    d.setFontSize(8.5)
    d.setTextColor(...PALETTE.primary)
    d.text((tournament.organization || 'CURIUS').toUpperCase(), g.marginX, 15.5)

    d.setFont(this.fonts.sans, 'normal')
    d.setFontSize(8)
    d.setTextColor(...PALETTE.muted)
    d.text(`${tournament.date || ''}  |  ${tournament.venue || ''}`, g.width - g.marginX, 15.5, { align: 'right' })

    d.setFont(this.fonts.serif, 'bold')
    d.setFontSize(14)
    d.setTextColor(...PALETTE.dark)
    d.text(title, g.marginX, 23)

    d.setFont(this.fonts.sans, 'bold')
    d.setFontSize(10.5)
    d.setTextColor(...PALETTE.primary)
    d.text(tournament.name, g.marginX, 29)

    let cursor = 34
    if (subtitle) {
      d.setFont(this.fonts.sans, 'normal')
      d.setFontSize(8.5)
      d.setTextColor(...PALETTE.muted)
      const wrapped = d.splitTextToSize(subtitle, g.width - g.marginX * 2)
      d.text(wrapped, g.marginX, cursor)
      cursor += wrapped.length * 4.2 + 2
    }

    d.setDrawColor(...PALETTE.border)
    d.setLineWidth(0.3)
    d.line(g.marginX, cursor, g.width - g.marginX, cursor)
    this.y = cursor + 6
  }

  private ensureSpace(neededMm: number, repeatTitle?: string, tournament?: Tournament) {
    const g = this.geom
    if (this.y + neededMm > g.height - g.bottomY) {
      this.doc.addPage()
      if (tournament && repeatTitle) {
        this.drawPageHeader(tournament, repeatTitle)
      } else {
        this.y = g.topY
      }
    }
  }

  private drawSectionHeading(text: string, tournament?: Tournament) {
    this.ensureSpace(14, undefined, tournament)
    const g = this.geom
    this.doc.setFillColor(...PALETTE.lightBg)
    this.doc.setDrawColor(...PALETTE.primary)
    this.doc.rect(g.marginX, this.y - 4.2, g.width - g.marginX * 2, 7.2, 'F')
    this.doc.rect(g.marginX, this.y - 4.2, 1.5, 7.2, 'F')

    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(10)
    this.doc.setTextColor(...PALETTE.dark)
    this.doc.text(text, g.marginX + 4, this.y + 0.8)
    this.y += 7
  }

  private drawBanner(text: string, variant: 'info' | 'warn' | 'err' | 'ok') {
    const g = this.geom
    const bg =
      variant === 'err' ? PALETTE.errBg :
      variant === 'warn' ? PALETTE.warnBg :
      variant === 'ok' ? PALETTE.okBg : PALETTE.lightBg
    const fg =
      variant === 'err' ? PALETTE.errText :
      variant === 'warn' ? PALETTE.warnText :
      variant === 'ok' ? PALETTE.okText : PALETTE.dark

    const lines = this.doc.splitTextToSize(text, g.width - g.marginX * 2 - 8)
    const height = Math.max(9, lines.length * 4.4 + 4.5)
    this.ensureSpace(height + 4)

    this.doc.setFillColor(...bg)
    this.doc.setDrawColor(...fg)
    this.doc.setLineWidth(0.25)
    this.doc.roundedRect(g.marginX, this.y, g.width - g.marginX * 2, height, 1.5, 1.5, 'FD')

    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(...fg)
    this.doc.text(lines, g.marginX + 4, this.y + 5.2)
    this.y += height + 4
  }

  private renderTable(options: UserOptions) {
    const g = this.geom
    autoTable(this.doc, {
      ...options,
      startY: this.y,
      margin: { left: g.marginX, right: g.marginX, top: g.topY, bottom: g.bottomY },
      showHead: 'everyPage',
      styles: {
        font: this.fonts.sans,
        fontSize: 8,
        textColor: PALETTE.dark,
        cellPadding: 2,
        lineColor: PALETTE.border,
        lineWidth: 0.15,
        overflow: 'linebreak',
        ...(options.styles || {}),
      },
      headStyles: {
        font: this.fonts.sans,
        fontStyle: 'bold',
        fontSize: 8,
        fillColor: PALETTE.primary,
        textColor: [255, 255, 255],
        halign: 'left',
        ...(options.headStyles || {}),
      },
      alternateRowStyles: {
        fillColor: [249, 250, 251],
        ...(options.alternateRowStyles || {}),
      },
    })
    this.y = (this.doc.lastAutoTable?.finalY ?? this.y + 10) + 6
  }

  private drawSignatureBlock(tournament: Tournament) {
    this.ensureSpace(28)
    const g = this.geom
    const boxW = (g.width - g.marginX * 2 - 12) / 2

    this.doc.setDrawColor(...PALETTE.border)
    this.doc.setLineWidth(0.3)

    // Left: Chief Arbiter
    const leftX = g.marginX
    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(...PALETTE.dark)
    this.doc.text(this.labels.chiefArbiterSig, leftX, this.y + 4)
    this.doc.setFont(this.fonts.sans, 'normal')
    this.doc.setFontSize(8)
    this.doc.setTextColor(...PALETTE.muted)
    this.doc.text(tournament.arbiter || '________________________', leftX, this.y + 9)
    this.doc.line(leftX, this.y + 19, leftX + boxW, this.y + 19)
    this.doc.setFontSize(7)
    this.doc.text(this.labels.blankSigHint, leftX, this.y + 23)

    // Right: Organizer
    const rightX = g.marginX + boxW + 12
    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(...PALETTE.dark)
    this.doc.text(this.labels.organizerSig, rightX, this.y + 4)
    this.doc.setFont(this.fonts.sans, 'normal')
    this.doc.setFontSize(8)
    this.doc.setTextColor(...PALETTE.muted)
    this.doc.text(tournament.organization || '________________________', rightX, this.y + 9)
    this.doc.line(rightX, this.y + 19, rightX + boxW, this.y + 19)
    this.doc.setFontSize(7)
    this.doc.text(this.labels.blankSigHint, rightX, this.y + 23)

    this.y += 28
  }

  private stampAllPageFooters() {
    const total = this.doc.getNumberOfPages()
    const stampTime = fmtDateTime(this.generatedAt)
    for (let p = 1; p <= total; p++) {
      this.doc.setPage(p)
      const pw = this.doc.internal.pageSize.getWidth()
      const ph = this.doc.internal.pageSize.getHeight()
      const mx = this.geom.marginX

      this.doc.setDrawColor(...PALETTE.border)
      this.doc.setLineWidth(0.25)
      this.doc.line(mx, ph - 12, pw - mx, ph - 12)

      this.doc.setFont(this.fonts.sans, 'normal')
      this.doc.setFontSize(7.5)
      this.doc.setTextColor(...PALETTE.muted)
      this.doc.text(`${this.labels.systemStamp}  |  ${this.labels.generated}: ${stampTime}`, mx, ph - 7.5)
      this.doc.text(`${this.labels.page} ${p} ${this.labels.of} ${total}`, pw - mx, ph - 7.5, { align: 'right' })
    }
  }

  // ==========================================================================
  // PUBLIC ENTRYPOINT
  // ==========================================================================

  public generateDocument(
    docType: OfficialDocumentType,
    tournament: Tournament,
    participants: Participant[],
    teams: Team[] = [],
    players: Player[] = [],
    options: OfficialDocumentOptions = {}
  ): jsPDF {
    const lang: PdfLanguage = options.language ?? tournament.language ?? 'en'
    const generatedAt = options.generatedAt ?? new Date()
    const isCert = docType === 'prize_certificates'
    const isLandscapeTable = docType === 'overall_standings' || docType === 'registration_list'
    const orientation: 'portrait' | 'landscape' = isCert || isLandscapeTable ? 'landscape' : 'portrait'

    this.initDoc(orientation, lang, LABELS[lang].titles[docType], generatedAt)

    switch (docType) {
      case 'regulations':
        this.buildRegulations(tournament)
        break
      case 'registration_list':
        this.buildRegistrationList(tournament, participants, options.includeStudentIdsInRegistration ?? false)
        break
      case 'check_in_list':
        this.buildCheckInList(tournament, participants)
        break
      case 'pairing_sheet':
        this.buildPairingSheet(tournament, participants, teams, options.roundIndex ?? tournament.currentRoundIndex)
        break
      case 'round_protocols':
        this.buildRoundProtocols(tournament, participants, teams, options.roundIndex)
        break
      case 'overall_standings':
        this.buildStandingsDoc(tournament, participants, teams, players, 'overall')
        break
      case 'men_standings':
        this.buildStandingsDoc(tournament, participants, teams, players, 'men')
        break
      case 'women_standings':
        this.buildStandingsDoc(tournament, participants, teams, players, 'women')
        break
      case 'full_report':
        this.buildFullReport(tournament, participants, teams, players, options.auditLog || [])
        break
      case 'arbiter_report':
        this.buildArbiterReport(tournament, participants, teams, players, options.auditLog || [])
        break
      case 'prize_certificates':
        this.buildPrizeCertificates(tournament, participants)
        break
      case 'completion_audit':
        this.buildCompletionAudit(tournament, participants, teams, players)
        break
    }

    this.stampAllPageFooters()
    return this.doc
  }

  // ==========================================================================
  // 1. OFFICIAL REGULATIONS
  // ==========================================================================

  private buildRegulations(tournament: Tournament) {
    this.drawPageHeader(tournament, this.labels.titles.regulations)

    const reg = tournament.regulations
    const swiss = tournament.swiss
    const metaRows: string[][] = [
      [this.labels.organizer, tournament.organization || '—'],
      [this.labels.venue, tournament.venue || '—'],
      [this.labels.date, tournament.date || '—'],
      [this.labels.chiefArbiter, tournament.arbiter || '—'],
      [this.labels.format, `${tournament.tournamentType || 'team'} / ${tournament.format}`],
      [this.labels.timeControl, reg?.timeControl ? `${reg.timeControl.label} (${reg.timeControl.rulesStandard})` : '—'],
      [this.labels.noShow, reg?.noShowThresholdMinutes !== undefined ? `${reg.noShowThresholdMinutes} min` : '—'],
      [
        this.labels.pairingSoftware,
        reg?.officialPairingSoftware
          ? `${reg.officialPairingSoftware} (Curius v3.0 Dutch pairing / import-export supported)`
          : 'Curius v3.0 Internal Pairing Engine',
      ],
      [this.labels.repeatEncounters, reg?.prohibitRepeatEncounters === false ? this.labels.allowed : this.labels.prohibited],
      [
        this.labels.scoring,
        swiss
          ? `Win: ${swiss.points.win}, Draw: ${swiss.points.draw}, Loss: ${swiss.points.loss}`
          : 'Win: 1, Draw: 0.5, Loss: 0',
      ],
      [
        this.labels.tiebreakOrder,
        swiss?.tiebreakOrder?.length
          ? swiss.tiebreakOrder.map((tb, i) => `${i + 1}. ${this.labels.tiebreakNames[tb] || tb}`).join(' -> ')
          : '1. Buchholz Cut-1 -> 2. Full Buchholz -> 3. Wins -> 4. Direct Encounter -> 5. Drawing of Lots',
      ],
    ]

    if (reg?.categories) {
      metaRows.push([
        'Categories & Prizes',
        `Separate Men/Women: ${reg.categories.separateMenAndWomen ? 'Yes' : 'No'} | Min Women for Female Prizes: ${reg.categories.minFemaleParticipantsForPrizes} | Mode: ${reg.categories.divisionMode}`,
      ])
      if (reg.categories.eligibilityRule) {
        metaRows.push(['Eligibility', reg.categories.eligibilityRule])
      }
    }

    if (reg?.registration?.deadline) {
      const dl = getRegistrationDeadlineStatus(reg.registration, this.generatedAt)
      metaRows.push(['Registration', `Mode: ${reg.registration.mode} | Deadline: ${fmtIsoShort(reg.registration.deadline)} (${dl.isEffectivelyLocked || dl.isPastDeadline ? 'CLOSED' : 'OPEN'})`])
    }

    this.drawSectionHeading('1. General Provisions & Rules', tournament)
    this.renderTable({
      head: [['Parameter', 'Official Specification']],
      body: metaRows,
      columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold' } },
    })

    // Schedule & Conflict disclosure
    const schedule = reg?.schedule || []
    if (schedule.length > 0) {
      this.drawSectionHeading(`2. ${this.labels.schedule}`, tournament)
      this.renderTable({
        head: [['Time', 'Event', 'Notes']],
        body: schedule.map((ev) => [`${ev.startTime} - ${ev.endTime}`, ev.title, ev.description || tournament.venue || '—']),
      })

      const conflicts: ScheduleConflict[] = detectScheduleConflicts(schedule)
      if (conflicts.length > 0) {
        this.drawBanner(
          `${this.labels.scheduleOverlapTitle}: ${conflicts.map((c) => c.message).join(' | ')}`,
          'warn'
        )
      }
    }

    if (reg?.announcements?.length) {
      this.drawSectionHeading('3. Official Notices', tournament)
      for (const note of reg.announcements) {
        this.drawBanner(note, 'info')
      }
    }

    this.drawSignatureBlock(tournament)
  }

  // ==========================================================================
  // 2. PARTICIPANT REGISTRATION LIST
  // ==========================================================================

  private buildRegistrationList(tournament: Tournament, participants: Participant[], includeStudentId: boolean) {
    const stats = computeRegistrationStats(participants, tournament.regulations?.categories)
    this.drawPageHeader(
      tournament,
      this.labels.titles.registration_list,
      `Total: ${stats.totalRegistered} | Active: ${stats.activeCount} | Checked In: ${stats.checkedIn} | Eligible: ${stats.eligibleVerified} | Men: ${stats.menCount} | Women: ${stats.womenCount} | Withdrawn: ${stats.withdrawn}`
    )

    if (participants.length === 0) {
      this.drawBanner(this.labels.noData, 'info')
      return
    }

    const head = includeStudentId
      ? ['#', this.labels.player, 'Student ID', this.labels.category, 'Faculty / Univ.', 'Yr', this.labels.rating, 'Reg. Status', 'Eligibility', 'Check-In', 'Source']
      : ['#', this.labels.player, this.labels.category, 'Faculty / Univ.', 'Yr', this.labels.rating, 'Reg. Status', 'Eligibility', 'Check-In', 'Source']

    const body = participants.map((p, idx) => {
      const rowBase = [
        String(idx + 1),
        p.fullName,
      ]
      if (includeStudentId) rowBase.push(p.studentId || '—')
      rowBase.push(
        genderShort(p.gender),
        [p.faculty, p.university].filter(Boolean).join(' / ') || '—',
        p.academicYear !== undefined ? String(p.academicYear) : '—',
        p.rating ? String(p.rating) : '—',
        p.registrationStatus,
        p.eligibilityStatus,
        p.checkedIn ? 'YES' : 'NO',
        p.registrationSource || 'manual'
      )
      return rowBase
    })

    this.renderTable({ head: [head], body })
    this.drawSignatureBlock(tournament)
  }

  // ==========================================================================
  // 3. CHECK-IN LIST
  // ==========================================================================

  private buildCheckInList(tournament: Tournament, participants: Participant[]) {
    const active = participants.filter((p) => p.registrationStatus !== 'withdrawn' && p.registrationStatus !== 'disqualified')
    const checkedIn = active.filter((p) => p.checkedIn).length

    this.drawPageHeader(
      tournament,
      this.labels.titles.check_in_list,
      `Active Roster: ${active.length} | Checked In: ${checkedIn} | Pending: ${active.length - checkedIn} | No-Show Threshold: ${tournament.regulations?.noShowThresholdMinutes ?? 10} min`
    )

    if (active.length === 0) {
      this.drawBanner(this.labels.noData, 'info')
      return
    }

    this.renderTable({
      head: [['#', this.labels.player, 'Student ID', this.labels.category, 'Yr', 'Eligibility', 'Checked', this.labels.participantSig]],
      body: active.map((p, idx) => [
        String(idx + 1),
        p.fullName,
        p.studentId || '—',
        genderShort(p.gender),
        p.academicYear !== undefined ? String(p.academicYear) : '—',
        p.eligibilityStatus,
        p.checkedIn ? '[X]' : '[ ]',
        '',
      ]),
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        6: { cellWidth: 16, halign: 'center' },
        7: { cellWidth: 38 },
      },
      styles: { minCellHeight: 8 },
    })

    this.drawSignatureBlock(tournament)
  }

  // ==========================================================================
  // 4. PAIRING SHEET (SELECTED ROUND)
  // ==========================================================================

  private buildPairingSheet(tournament: Tournament, participants: Participant[], teams: Team[], roundIndex: number) {
    const round = tournament.rounds[roundIndex] ?? tournament.rounds[tournament.rounds.length - 1]
    if (!round) {
      this.drawPageHeader(tournament, this.labels.titles.pairing_sheet)
      this.drawBanner(this.labels.noData, 'info')
      return
    }

    const tc = tournament.regulations?.timeControl?.label || ''
    this.drawPageHeader(
      tournament,
      `${this.labels.titles.pairing_sheet} — ${this.labels.round} ${round.roundNumber}`,
      `${this.labels.status}: ${round.status || 'generated'} | ${tc} | ${this.labels.noShow}: ${tournament.regulations?.noShowThresholdMinutes ?? 10} min`
    )

    if (round.pairingWarnings?.length) {
      this.drawBanner(
        `Pairing Warnings (${round.pairingWarnings.length}): ` +
          round.pairingWarnings.map((w) => `[${w.severity.toUpperCase()}] ${w.message}`).join(' ; '),
        round.pairingWarnings.some((w) => w.severity === 'error') ? 'err' : 'warn'
      )
    }

    const pMap = new Map(participants.map((p) => [p.id, p]))
    const tMap = new Map(teams.map((t) => [t.id, t]))

    // Compute prior points before this round for public reference
    const priorScores = new Map<string, number>()
    if (tournament.tournamentType === 'individual') {
      const priorTournament: Tournament = {
        ...tournament,
        rounds: tournament.rounds.filter((r) => r.roundNumber < round.roundNumber),
      }
      const priorRows = calculateIndividualTournamentStandings(priorTournament, participants, 'all')
      for (const r of priorRows) priorScores.set(r.participantId, r.points)
    }

    const rows = round.matches.map((m, idx) => {
      const board = String(m.boardNumber ?? idx + 1)
      if (tournament.tournamentType === 'individual') {
        const w = pMap.get(m.homeTeamId)
        const b = m.awayTeamId ? pMap.get(m.awayTeamId) : null
        const wPts = priorScores.get(m.homeTeamId) ?? 0
        const bPts = m.awayTeamId ? (priorScores.get(m.awayTeamId) ?? 0) : 0
        return [
          board,
          `${w?.fullName || m.homeTeamId} (${wPts})`,
          '____ - ____',
          b ? `${b.fullName} (${bPts})` : 'BYE',
          '',
          '',
        ]
      }
      const home = tMap.get(m.homeTeamId)?.name || m.homeTeamId
      const away = m.awayTeamId ? tMap.get(m.awayTeamId)?.name || m.awayTeamId : 'BYE'
      return [board, home, '____ - ____', away, '', '']
    })

    this.renderTable({
      head: [[this.labels.board, this.labels.white, this.labels.result, this.labels.black, this.labels.whiteSig, this.labels.blackSig]],
      body: rows,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 26, halign: 'center' },
        4: { cellWidth: 24 },
        5: { cellWidth: 24 },
      },
      styles: { minCellHeight: 8.5 },
    })
  }

  // ==========================================================================
  // 5. ROUND PROTOCOLS (SINGLE OR ALL ROUNDS)
  // ==========================================================================

  private buildRoundProtocols(tournament: Tournament, participants: Participant[], teams: Team[], roundIndex?: number) {
    this.drawPageHeader(tournament, this.labels.titles.round_protocols)
    const rounds: Round[] =
      roundIndex !== undefined && tournament.rounds[roundIndex]
        ? [tournament.rounds[roundIndex]]
        : tournament.rounds

    if (rounds.length === 0) {
      this.drawBanner(this.labels.noData, 'info')
      return
    }

    const pMap = new Map(participants.map((p) => [p.id, p]))
    const tMap = new Map(teams.map((t) => [t.id, t]))

    for (const r of rounds) {
      this.drawSectionHeading(
        `${this.labels.round} ${r.roundNumber} (${r.status || 'generated'})` +
          (r.manualOverridesCount ? ` — Overrides: ${r.manualOverridesCount}` : ''),
        tournament
      )

      const rows: string[][] = []
      r.matches.forEach((m, idx) => {
        const board = String(m.boardNumber ?? idx + 1)
        if (tournament.tournamentType === 'individual') {
          const g = m.games[0]
          const w = pMap.get(m.homeTeamId)?.fullName || m.homeTeamId
          const b = m.awayTeamId ? pMap.get(m.awayTeamId)?.fullName || m.awayTeamId : 'BYE'
          const res = formatResult(g?.result, m.awayTeamId === null)
          const ver = g?.verified ? 'YES' : 'NO'
          const note = g?.arbiterNote || m.arbiterNote || ''
          rows.push([board, w, res, b, ver, note])
        } else {
          const home = tMap.get(m.homeTeamId)?.name || m.homeTeamId
          const away = m.awayTeamId ? tMap.get(m.awayTeamId)?.name || m.awayTeamId : 'BYE'
          const res = m.games.map((g) => formatResult(g.result, m.awayTeamId === null)).join(' | ') || '—'
          rows.push([board, home, res, away, m.games.every((g) => g.verified) ? 'YES' : 'NO', m.arbiterNote || ''])
        }
      })

      this.renderTable({
        head: [[this.labels.board, this.labels.white, this.labels.result, this.labels.black, 'Verified', this.labels.note]],
        body: rows,
        columnStyles: {
          0: { cellWidth: 11, halign: 'center' },
          2: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
          4: { cellWidth: 16, halign: 'center' },
        },
      })
    }

    this.drawSignatureBlock(tournament)
  }

  // ==========================================================================
  // 6 / 7 / 8. STANDINGS (OVERALL / MEN / WOMEN)
  // ==========================================================================

  private renderStandingsTable(rows: IndividualStanding[]) {
    if (rows.length === 0) {
      this.drawBanner(this.labels.noData, 'info')
      return
    }

    this.renderTable({
      head: [[
        this.labels.rank,
        this.labels.player,
        this.labels.category,
        this.labels.rating,
        this.labels.played,
        this.labels.wdl,
        this.labels.points,
        this.labels.bhCut1,
        this.labels.bh,
        this.labels.wins,
        this.labels.directEnc,
        this.labels.lots,
      ]],
      body: rows.map((s) => [
        s.tiedRankLabel,
        s.fullName,
        genderShort(s.gender),
        s.rating ? String(s.rating) : '—',
        String(s.played),
        `${s.wins}/${s.draws}/${s.losses}`,
        String(s.points),
        String(s.buchholzCut1),
        String(s.buchholz),
        String(s.wins),
        s.directEncounterScore !== null ? String(s.directEncounterScore) : '—',
        s.drawingOfLotsRank ? `#${s.drawingOfLotsRank}` : '—',
      ]),
      columnStyles: {
        0: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 11, halign: 'center' },
        6: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      },
    })
  }

  private renderLotsDecisions(decisions?: DrawingOfLotsDecision[]) {
    if (!decisions || decisions.length === 0) return
    this.drawSectionHeading('Drawing of Lots Decisions (Arbiter Recorded)')
    this.renderTable({
      head: [['Score Group', 'Ordered Participant IDs', 'Recorded By', 'Date', 'Note']],
      body: decisions.map((d) => [
        String(d.groupScore),
        d.orderedEntityIds.join(' > '),
        d.recordedBy,
        fmtIsoShort(d.recordedAt),
        d.note || '—',
      ]),
    })
  }

  private buildStandingsDoc(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    scope: 'overall' | 'men' | 'women'
  ) {
    const complete = isTournamentComplete(tournament)
    const statusLabel = complete ? this.labels.finalStatus : this.labels.provisional
    const title =
      scope === 'men'
        ? this.labels.titles.men_standings
        : scope === 'women'
          ? this.labels.titles.women_standings
          : this.labels.titles.overall_standings

    const tbText = (tournament.swiss?.tiebreakOrder || ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter', 'drawing_of_lots'])
      .map((tb, idx) => `${idx + 1}. ${this.labels.tiebreakNames[tb] || tb}`)
      .join(' | ')

    this.drawPageHeader(tournament, `${title} [${statusLabel}]`, `${this.labels.tiebreakOrder}: ${tbText}`)
    this.drawBanner(complete ? this.labels.finalBanner : this.labels.provisionalNotice, complete ? 'ok' : 'warn')

    if (tournament.tournamentType !== 'individual') {
      const teamRows = calculateTeamStandings(teams, players, tournament.rounds, tournament.rankingMode, 'all')
      this.renderTable({
        head: [['Rank', 'Team', 'Pts', 'Match W/D/L', 'TB-Desk', 'TB-Black']],
        body: teamRows.map((r) => [
          String(r.rank),
          r.teamName,
          String(r.points),
          `${r.matchWins}/${r.matchDraws}/${r.matchLosses}`,
          r.tbDesk.toFixed(2),
          r.tbBlack.toFixed(2),
        ]),
      })
      this.drawSignatureBlock(tournament)
      return
    }

    const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
    const bundle = splitCategoryStandings(overall, tournament.regulations?.categories)

    if (scope === 'women') {
      if (bundle.femalePrizesStatus === 'not_awarded') {
        this.drawBanner(
          `${this.labels.femalePrizesOmitted} (${bundle.womenCount} / min ${bundle.minFemaleParticipants})`,
          'warn'
        )
      } else if (bundle.femalePrizesStatus === 'unverified' && bundle.femalePrizeNotice) {
        this.drawBanner(bundle.femalePrizeNotice, 'warn')
      }
      if (bundle.women.length > 0) {
        this.renderStandingsTable(bundle.women)
      }
    } else if (scope === 'men') {
      this.renderStandingsTable(bundle.men)
    } else {
      this.renderStandingsTable(bundle.overall)
    }

    this.renderLotsDecisions(tournament.swiss?.drawingOfLots)
    this.drawSignatureBlock(tournament)
  }

  // ==========================================================================
  // 9. COMPREHENSIVE FULL REPORT
  // ==========================================================================

  private buildFullReport(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    auditLog: AuditLogEntry[]
  ) {
    const complete = isTournamentComplete(tournament)
    this.drawPageHeader(
      tournament,
      this.labels.titles.full_report,
      `${tournament.format.toUpperCase()} | ${complete ? this.labels.finalStatus : this.labels.provisional} | ${this.labels.chiefArbiter}: ${tournament.arbiter || '—'}`
    )
    this.drawBanner(complete ? this.labels.finalBanner : this.labels.provisionalNotice, complete ? 'ok' : 'warn')

    // Analytics & Registration Summary
    const analytics = computeTournamentAnalytics(tournament, participants, teams, players)
    this.drawSectionHeading('1. Executive Summary & Analytics', tournament)
    this.renderTable({
      head: [['Metric', 'Value', 'Metric', 'Value']],
      body: [
        ['Registered Participants', String(analytics.registeredParticipants), 'Checked In / Active', `${analytics.actualParticipants} (${analytics.attendanceRatePct}%)`],
        ['Men / Women', `${analytics.menCount} / ${analytics.womenCount}`, 'Withdrawals', String(analytics.withdrawals)],
        ['Total Games', String(analytics.totalGames), 'Completion Rate', `${analytics.completionRatePct}% (${analytics.completedGames}/${analytics.totalGames})`],
        ['White / Black Wins / Draws', `${analytics.whiteWins} / ${analytics.blackWins} / ${analytics.draws}`, 'Forfeits / Byes / Disputed', `${analytics.forfeits} / ${analytics.byes} / ${analytics.disputedGames}`],
        ['Average Score', String(analytics.averageScore), 'Most Common Result', analytics.mostCommonResult],
      ],
    })

    // Regulations & Schedule Conflicts
    const conflicts = detectScheduleConflicts(tournament.regulations?.schedule || [])
    if (conflicts.length > 0) {
      this.drawBanner(`${this.labels.scheduleOverlapTitle}: ${conflicts.map((c) => c.message).join(' | ')}`, 'warn')
    }

    // Overall + Category Standings + Tiebreak Inspection
    if (tournament.tournamentType === 'individual') {
      const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
      const bundle = splitCategoryStandings(overall, tournament.regulations?.categories)

      this.drawSectionHeading('2. Overall Standings', tournament)
      this.renderStandingsTable(bundle.overall)

      if (bundle.men.length > 0 || bundle.women.length > 0) {
        this.drawSectionHeading("3. Men's & Women's Classifications", tournament)
        if (bundle.men.length > 0) {
          this.renderStandingsTable(bundle.men)
        }
        if (bundle.femalePrizesStatus === 'not_awarded') {
          this.drawBanner(
            `${this.labels.femalePrizesOmitted} (${bundle.womenCount} / min ${bundle.minFemaleParticipants})`,
            'warn'
          )
        } else if (bundle.femalePrizesStatus === 'unverified' && bundle.femalePrizeNotice) {
          this.drawBanner(bundle.femalePrizeNotice, 'warn')
        }
        if (bundle.women.length > 0) {
          this.renderStandingsTable(bundle.women)
        }
      }

      // Top players tiebreak audit breakdown
      if (bundle.overall.length > 0) {
        this.drawSectionHeading('4. Tiebreak Calculation Inspection (Top 10)', tournament)
        this.renderTable({
          head: [['Rank', 'Participant', 'Pts', 'BH-C1', 'BH', 'Opponent Buchholz Contributions']],
          body: bundle.overall.slice(0, 10).map((s) => [
            s.tiedRankLabel,
            s.fullName,
            String(s.points),
            String(s.buchholzCut1),
            String(s.buchholz),
            s.tiebreakBreakdown
              .map((d) => `R${d.roundNumber}:${d.opponentName.split(' ')[0]}(${d.opponentBuchholzScore}${d.droppedInCut1 ? '*' : ''})`)
              .join(', '),
          ]),
        })
      }
    }

    // Round Protocols Summary
    this.drawSectionHeading('5. Round-by-Round Summary', tournament)
    this.renderTable({
      head: [['Round', 'Status', 'Games', 'White W', 'Black W', 'Draws', 'Forfeits', 'Byes', 'Disputed', 'Pending']],
      body: analytics.resultsByRound.map((rb) => [
        `R${rb.roundNumber}`,
        tournament.rounds.find((r) => r.roundNumber === rb.roundNumber)?.status || 'generated',
        String(rb.totalGames),
        String(rb.whiteWins),
        String(rb.blackWins),
        String(rb.draws),
        String(rb.forfeits),
        String(rb.byes),
        String(rb.disputed),
        String(rb.pending),
      ]),
    })

    // Arbiter Notes & Exceptions
    this.appendExceptionsSection(tournament, participants, auditLog, '6.')
    this.drawSignatureBlock(tournament)
  }

  // ==========================================================================
  // 10. ARBITER OPERATIONS REPORT
  // ==========================================================================

  private buildArbiterReport(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    auditLog: AuditLogEntry[]
  ) {
    this.drawPageHeader(tournament, this.labels.titles.arbiter_report, `${this.labels.chiefArbiter}: ${tournament.arbiter || '—'}`)

    const validation = validateTournamentPreLaunch(tournament, participants, teams, players, this.generatedAt)
    if (tournament.preLaunchOverride) {
      this.drawBanner(
        `Pre-Launch Override Logged by ${tournament.preLaunchOverride.overriddenBy} at ${fmtIsoShort(tournament.preLaunchOverride.overriddenAt)}: ${tournament.preLaunchOverride.reason}`,
        'warn'
      )
    }

    if (validation.warnings.length > 0 || validation.criticalErrors.length > 0) {
      this.drawSectionHeading('1. Validation & Schedule Warnings', tournament)
      this.renderTable({
        head: [['Severity', 'Code', 'Message']],
        body: [...validation.criticalErrors, ...validation.warnings].map((v) => [v.severity.toUpperCase(), v.code, v.message]),
      })
    }

    // Pairing Warnings across rounds
    const pairingRows: string[][] = []
    for (const r of tournament.rounds) {
      for (const w of r.pairingWarnings || []) {
        pairingRows.push([`R${r.roundNumber}`, w.severity.toUpperCase(), w.code, w.message])
      }
      if (r.manualOverridesCount) {
        pairingRows.push([`R${r.roundNumber}`, 'INFO', 'MANUAL_OVERRIDE', `Manual pairing overrides: ${r.manualOverridesCount}${r.pairingAuditNote ? ` — ${r.pairingAuditNote}` : ''}`])
      }
    }
    this.drawSectionHeading('2. Pairing Engine Warnings & Overrides', tournament)
    if (pairingRows.length > 0) {
      this.renderTable({ head: [['Round', 'Severity', 'Code', 'Details']], body: pairingRows })
    } else {
      this.drawBanner('No pairing warnings or manual pairing overrides recorded.', 'ok')
    }

    this.appendExceptionsSection(tournament, participants, auditLog, '3.')
    this.renderLotsDecisions(tournament.swiss?.drawingOfLots)
    this.drawSignatureBlock(tournament)
  }

  private appendExceptionsSection(
    tournament: Tournament,
    participants: Participant[],
    auditLog: AuditLogEntry[],
    prefix: string
  ) {
    const withdrawn = participants.filter((p) => p.registrationStatus === 'withdrawn' || p.registrationStatus === 'disqualified')
    this.drawSectionHeading(`${prefix} Withdrawals, Forfeits, Disputes & Corrections`, tournament)
    if (withdrawn.length > 0) {
      this.renderTable({
        head: [['Participant', 'Status', 'Round', 'Timestamp', 'Reason']],
        body: withdrawn.map((p) => [
          p.fullName,
          p.registrationStatus,
          p.withdrawnRound ? `R${p.withdrawnRound}` : '—',
          fmtIsoShort(p.withdrawnAt),
          p.withdrawnReason || '—',
        ]),
      })
    }

    const gameExceptions: string[][] = []
    const pMap = new Map(participants.map((p) => [p.id, p.fullName]))
    for (const r of tournament.rounds) {
      for (const m of r.matches) {
        for (const g of m.games) {
          const isExc =
            g.result === '1-0F' ||
            g.result === '0-1F' ||
            g.result === '0-0F' ||
            g.result === 'DISPUTED' ||
            g.result === 'UNPLAYED' ||
            (g.correctionHistory && g.correctionHistory.length > 0)
          if (isExc) {
            const wName = pMap.get(g.whitePlayerId) || pMap.get(m.homeTeamId) || m.homeTeamId
            const bName = g.blackPlayerId ? (pMap.get(g.blackPlayerId) || g.blackPlayerId) : 'BYE'
            gameExceptions.push([
              `R${r.roundNumber} Bd ${m.boardNumber ?? '-'}`,
              `${wName} vs ${bName}`,
              g.result || 'Pending',
              String(g.correctionHistory?.length ?? 0),
              g.arbiterNote || m.arbiterNote || '—',
            ])
          }
        }
      }
    }

    if (gameExceptions.length > 0) {
      this.renderTable({
        head: [['Round / Bd', 'Encounter', 'Result', 'Corrections', 'Arbiter Note']],
        body: gameExceptions,
      })
    } else if (withdrawn.length === 0) {
      this.drawBanner('No withdrawals, forfeits, disputed games, or result corrections recorded.', 'ok')
    }

    const relevantAudit = auditLog
      .filter((e) => !e.tournamentId || e.tournamentId === tournament.id)
      .slice(0, 30)
    if (relevantAudit.length > 0) {
      this.drawSectionHeading('Audit Log Excerpt (Latest 30 Entries)', tournament)
      this.renderTable({
        head: [['Time', 'Actor', 'Action', 'Entity', 'Reason']],
        body: relevantAudit.map((e) => [
          fmtIsoShort(e.timestamp),
          `${e.userName} (${e.userRole})`,
          e.action,
          e.entityType,
          e.reason || '—',
        ]),
      })
    }
  }

  // ==========================================================================
  // 11. PRIZE CERTIFICATES (TOP 3 OVERALL, MEN, WOMEN)
  // ==========================================================================

  private buildPrizeCertificates(tournament: Tournament, participants: Participant[]) {
    if (tournament.tournamentType !== 'individual') {
      this.drawPageHeader(tournament, this.labels.titles.prize_certificates)
      this.drawBanner('Individual prize certificates apply to individual tournaments.', 'info')
      return
    }

    const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
    const bundle = splitCategoryStandings(overall, tournament.regulations?.categories)

    interface AwardItem {
      categoryLabel: string
      place: number
      row: IndividualStanding
    }

    const awards: AwardItem[] = []
    bundle.overall.slice(0, 3).forEach((row, i) => awards.push({ categoryLabel: 'OVERALL CLASSIFICATION', place: i + 1, row }))
    bundle.men.slice(0, 3).forEach((row, i) => awards.push({ categoryLabel: "MEN'S CLASSIFICATION", place: i + 1, row }))
    if (bundle.femalePrizesAwarded) {
      bundle.women.slice(0, 3).forEach((row, i) => awards.push({ categoryLabel: "WOMEN'S CLASSIFICATION", place: i + 1, row }))
    }

    if (awards.length === 0) {
      this.drawPageHeader(tournament, this.labels.titles.prize_certificates)
      this.drawBanner(this.labels.noData, 'warn')
      return
    }

    awards.forEach((award, idx) => {
      if (idx > 0) this.doc.addPage()
      const g = this.geom
      const d = this.doc

      // Double ornamental certificate border
      d.setDrawColor(...PALETTE.primary)
      d.setLineWidth(1.5)
      d.rect(12, 12, g.width - 24, g.height - 24)
      d.setLineWidth(0.4)
      d.rect(15, 15, g.width - 30, g.height - 30)

      d.setFont(this.fonts.sans, 'bold')
      d.setFontSize(11)
      d.setTextColor(...PALETTE.primary)
      d.text((tournament.organization || 'CURIUS UNIVERSITY CHESS').toUpperCase(), g.width / 2, 34, { align: 'center' })

      d.setFont(this.fonts.serif, 'bold')
      d.setFontSize(26)
      d.setTextColor(...PALETTE.dark)
      d.text('CERTIFICATE OF ACHIEVEMENT', g.width / 2, 54, { align: 'center' })

      d.setFont(this.fonts.sans, 'bold')
      d.setFontSize(13)
      d.setTextColor(...PALETTE.primary)
      d.text(`${award.place}${award.place === 1 ? 'ST' : award.place === 2 ? 'ND' : 'RD'} PLACE — ${award.categoryLabel}`, g.width / 2, 70, { align: 'center' })

      d.setFont(this.fonts.sans, 'normal')
      d.setFontSize(11)
      d.setTextColor(...PALETTE.muted)
      d.text('Awarded to', g.width / 2, 86, { align: 'center' })

      d.setFont(this.fonts.serif, 'bold')
      d.setFontSize(22)
      d.setTextColor(...PALETTE.dark)
      d.text(award.row.fullName, g.width / 2, 102, { align: 'center' })

      d.setFont(this.fonts.sans, 'normal')
      d.setFontSize(11)
      d.setTextColor(...PALETTE.dark)
      d.text(
        `${tournament.name}   |   Score: ${award.row.points} pts   |   Buchholz Cut-1: ${award.row.buchholzCut1}`,
        g.width / 2,
        118,
        { align: 'center' }
      )

      d.setFontSize(10)
      d.setTextColor(...PALETTE.muted)
      d.text(`${tournament.venue}   |   ${tournament.date}`, g.width / 2, 130, { align: 'center' })

      if (!isTournamentComplete(tournament)) {
        d.setFont(this.fonts.sans, 'bold')
        d.setFontSize(8.5)
        d.setTextColor(...PALETTE.warnText)
        d.text('PROVISIONAL — Subject to final round confirmation', g.width / 2, 142, { align: 'center' })
      }

      this.y = 152
      this.drawSignatureBlock(tournament)
    })

    if (bundle.femalePrizesStatus === 'not_awarded') {
      this.doc.addPage()
      this.drawPageHeader(tournament, this.labels.titles.prize_certificates)
      this.drawBanner(
        `${this.labels.femalePrizesOmitted} (${bundle.womenCount} / min ${bundle.minFemaleParticipants}) — Female prize certificates intentionally omitted.`,
        'warn'
      )
    }
  }

  // ==========================================================================
  // 12. COMPLETION AUDIT
  // ==========================================================================

  private buildCompletionAudit(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[]
  ) {
    this.drawPageHeader(tournament, this.labels.titles.completion_audit)

    const validation = validateTournamentPreLaunch(tournament, participants, teams, players, this.generatedAt)
    const pendingList: string[][] = []

    const roundRows = tournament.rounds.map((r) => {
      let total = 0
      let resolved = 0
      let disputed = 0
      let unverified = 0
      let pending = 0
      r.matches.forEach((m, idx) => {
        if (m.awayTeamId === null) {
          total++
          resolved++
          return
        }
        m.games.forEach((g) => {
          total++
          if (g.result === null) {
            pending++
            pendingList.push([`R${r.roundNumber} Bd ${m.boardNumber ?? idx + 1}`, 'Pending result', m.homeTeamId])
          } else if (g.result === 'DISPUTED') {
            disputed++
            pendingList.push([`R${r.roundNumber} Bd ${m.boardNumber ?? idx + 1}`, 'DISPUTED', g.arbiterNote || 'Requires arbiter resolution'])
          } else {
            resolved++
          }
          if (g.result !== null && !g.verified) unverified++
        })
      })
      return [`R${r.roundNumber}`, r.status || 'generated', String(total), String(resolved), String(pending), String(disputed), String(unverified)]
    })

    const hasBlockers =
      tournament.rounds.length === 0 ||
      pendingList.length > 0 ||
      validation.criticalErrors.length > 0

    this.drawBanner(
      hasBlockers
        ? 'ACTION REQUIRED BEFORE OFFICIAL CLOSURE — Unresolved games or validation issues exist.'
        : 'READY FOR OFFICIAL ARCHIVAL — All generated rounds and games are resolved.',
      hasBlockers ? 'warn' : 'ok'
    )

    this.drawSectionHeading('1. Round Completion Matrix', tournament)
    if (roundRows.length > 0) {
      this.renderTable({
        head: [['Round', 'Status', 'Total', 'Resolved', 'Pending', 'Disputed', 'Unverified']],
        body: roundRows,
      })
    } else {
      this.drawBanner('No rounds have been generated yet.', 'warn')
    }

    if (pendingList.length > 0) {
      this.drawSectionHeading('2. Unresolved / Disputed Games', tournament)
      this.renderTable({ head: [['Location', 'Issue', 'Details']], body: pendingList })
    }

    if (validation.warnings.length > 0 || validation.criticalErrors.length > 0) {
      this.drawSectionHeading('3. Configuration & Schedule Checks', tournament)
      this.renderTable({
        head: [['Severity', 'Code', 'Message']],
        body: [...validation.criticalErrors, ...validation.warnings].map((i) => [i.severity.toUpperCase(), i.code, i.message]),
      })
    }

    this.drawSignatureBlock(tournament)
  }
}

export function generateOfficialDocument(
  docType: OfficialDocumentType,
  tournament: Tournament,
  participants: Participant[],
  teams: Team[] = [],
  players: Player[] = [],
  options: OfficialDocumentOptions = {}
): jsPDF {
  const generator = new OfficialPdfGenerator()
  return generator.generateDocument(docType, tournament, participants, teams, players, options)
}
