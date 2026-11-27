// ============================================================================
// CURIUS v3.1 — SIMPLIFIED THREE-OPTION PDF REPORT GENERATOR
// ============================================================================
// Provides ONLY 3 clear institutional / application PDF workflows:
//   A. Narxoz University Official Report (Cover, Rules, Standings, Categories, Protocols, Approval)
//   B. Curius Application Report (Summary, Participants, Standings, Rounds, Statistics)
//   C. Printable Tables & One-Page A4 Round Pairing Sheets
// 100% localized in EN, RU, and KZ using embedded DejaVu Cyrillic Extended fonts.
// ============================================================================

import { jsPDF } from 'jspdf'
import autoTable, { type UserOptions } from 'jspdf-autotable'
import type {
  GameResult,
  GenderCategory,
  Participant,
  Player,
  Round,
  Team,
  Tournament,
  TournamentFormat,
} from '../types'
import { getTranslationsForLanguage, type Language } from '../i18n'
import { fontData } from './fonts'
import { getBrandingConfig, loadBrandingLogoDataUrl, resolveBrandingTemplate } from './branding'
import { calculateIndividualTournamentStandings, splitCategoryStandings } from './individualStandings'
import {
  calculateKnockoutStandings,
  calculateMatchScore,
  calculateSwissTeamStandings,
  calculateTeamStandings,
} from './standings'
import { computeTournamentAnalytics } from './analytics'

export type V3ReportKind =
  | 'narxoz_official'
  | 'curius_application'
  | 'round_pairing_sheet'
  | 'final_standings_sheet'

export interface V3ReportOptions {
  language?: Language
  roundIndex?: number
  logoDataUrl?: string | null
  generatedAt?: Date
}

type JsPdfAutoTable = jsPDF & { lastAutoTable?: { finalY: number } }

const A4 = { width: 210, height: 297, marginX: 15, topY: 18, bottomY: 18 }

function loadDejavu(doc: jsPDF) {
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

function addLogoScaled(doc: jsPDF, logoDataUrl: string | null | undefined, x: number, y: number, maxH: number): number {
  if (!logoDataUrl) return 0
  try {
    const props = doc.getImageProperties(logoDataUrl)
    const ratio = props.width && props.height ? props.width / props.height : 1
    const h = maxH
    const w = h * ratio
    doc.addImage(logoDataUrl, 'PNG', x, y, w, h)
    return w
  } catch {
    return 0
  }
}

function fmtFormat(format: TournamentFormat, lang: Language): string {
  const map: Record<Language, Record<TournamentFormat, string>> = {
    en: {
      swiss: 'Swiss System',
      round_robin: 'Round Robin',
      knockout: 'Knockout',
      custom: 'Custom Pairings',
    },
    ru: {
      swiss: 'Швейцарская система',
      round_robin: 'Круговая система',
      knockout: 'Олимпийская система',
      custom: 'Ручная жеребьёвка',
    },
    kz: {
      swiss: 'Швейцария жүйесі',
      round_robin: 'Дөңгелек жүйе',
      knockout: 'Олимпиадалық жүйе',
      custom: 'Қолмен жеребе',
    },
  }
  return map[lang][format] || format
}

function fmtTiebreak(tb: string, lang: Language): string {
  const dict: Record<Language, Record<string, string>> = {
    en: {
      buchholz_cut1: 'Buchholz Cut-1',
      buchholz: 'Full Buchholz',
      wins: 'Number of Victories',
      direct_encounter: 'Direct Encounter',
      drawing_of_lots: 'Drawing of Lots',
      median_buchholz: 'Median Buchholz',
      sonneborn_berger: 'Sonneborn-Berger',
      cumulative: 'Cumulative',
    },
    ru: {
      buchholz_cut1: 'Усечённый Бухгольц (Cut-1)',
      buchholz: 'Полный Бухгольц',
      wins: 'Количество побед',
      direct_encounter: 'Личная встреча',
      drawing_of_lots: 'Жребий',
      median_buchholz: 'Медианный Бухгольц',
      sonneborn_berger: 'Зоннеборн-Бергер',
      cumulative: 'Прогрессивный',
    },
    kz: {
      buchholz_cut1: 'Қысқартылған Бухгольц (-1)',
      buchholz: 'Толық Бухгольц',
      wins: 'Жеңіс саны',
      direct_encounter: 'Жеке кездесу',
      drawing_of_lots: 'Жеребе',
      median_buchholz: 'Медианалық Бухгольц',
      sonneborn_berger: 'Зоннеборн-Бергер',
      cumulative: 'Прогрессивті',
    },
  }
  return dict[lang][tb] || tb
}

function fmtGender(g: GenderCategory, lang: Language): string {
  const dict = getTranslationsForLanguage(lang).v3.participants
  if (g === 'male') return dict.genderMale
  if (g === 'female') return dict.genderFemale
  if (g === 'other') return dict.genderOther
  return dict.genderUnspecified
}

function fmtResult(res: GameResult | null | undefined, isBye: boolean, lang: Language): string {
  const p = getTranslationsForLanguage(lang).v3.pdf
  const r = getTranslationsForLanguage(lang).v3.rounds
  if (isBye || res === 'BYE') return r.byePoint
  if (!res) return '—'
  if (res === '0.5-0.5') return '½ - ½'
  if (res === 'UNPLAYED') return r.unplayed
  if (res === 'DISPUTED') return r.disputed
  return res
  void p
}

function isTournamentFinal(tournament: Tournament): boolean {
  if (tournament.rounds.length === 0) return false
  return tournament.rounds.every((r) =>
    r.matches.every((m) => m.awayTeamId === null || m.games.every((g) => g.result !== null && g.result !== 'DISPUTED'))
  )
}

function fmtDate(d: Date, lang: Language): string {
  const locale = lang === 'ru' ? 'ru-RU' : lang === 'kz' ? 'kk-KZ' : 'en-US'
  try {
    return d.toLocaleDateString(locale, { year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch {
    return d.toISOString().split('T')[0]
  }
}

class V3PdfBuilder {
  private doc!: JsPdfAutoTable
  private fonts = { sans: 'DejaVuSans', serif: 'DejaVuSerif' }
  private y = A4.topY

  private renderTable(options: UserOptions, accentRgb: [number, number, number]) {
    autoTable(this.doc, {
      ...options,
      startY: this.y,
      margin: { left: A4.marginX, right: A4.marginX, top: A4.topY, bottom: A4.bottomY },
      showHead: 'everyPage',
      styles: {
        font: this.fonts.sans,
        fontSize: 8.5,
        textColor: [24, 24, 27],
        cellPadding: 2.2,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        overflow: 'linebreak',
        ...(options.styles || {}),
      },
      headStyles: {
        font: this.fonts.sans,
        fontStyle: 'bold',
        fontSize: 8.5,
        fillColor: accentRgb,
        textColor: [255, 255, 255],
        ...(options.headStyles || {}),
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
        ...(options.alternateRowStyles || {}),
      },
    })
    this.y = (this.doc.lastAutoTable?.finalY ?? this.y + 10) + 6
  }

  private drawSectionBar(title: string, accentRgb: [number, number, number]) {
    if (this.y > A4.height - A4.bottomY - 22) {
      this.doc.addPage()
      this.y = A4.topY
    }
    this.doc.setFillColor(248, 250, 252)
    this.doc.rect(A4.marginX, this.y - 4.5, A4.width - A4.marginX * 2, 7.5, 'F')
    this.doc.setFillColor(...accentRgb)
    this.doc.rect(A4.marginX, this.y - 4.5, 1.8, 7.5, 'F')

    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(10.5)
    this.doc.setTextColor(24, 24, 27)
    this.doc.text(title, A4.marginX + 4.5, this.y + 0.5)
    this.y += 7
  }

  private stampFooters(brandLabel: string, lang: Language, generatedAt: Date, accentRgb: [number, number, number] = [153, 27, 46], headerTitle = '') {
    const p = getTranslationsForLanguage(lang).v3.pdf
    const total = this.doc.getNumberOfPages()
    const stampDate = fmtDate(generatedAt, lang)

    for (let page = 1; page <= total; page++) {
      this.doc.setPage(page)
      const pw = this.doc.internal.pageSize.getWidth()
      const ph = this.doc.internal.pageSize.getHeight()

      // Running header on pages 2..N for multi-page official reports
      if (total > 1 && page >= 2) {
        this.doc.setFont(this.fonts.sans, 'bold')
        this.doc.setFontSize(7.5)
        this.doc.setTextColor(...accentRgb)
        this.doc.text(brandLabel, A4.marginX, 9.5)
        if (headerTitle) {
          this.doc.setFont(this.fonts.sans, 'normal')
          this.doc.setTextColor(100, 116, 139)
          this.doc.text(headerTitle, pw - A4.marginX, 9.5, { align: 'right' })
        }
        this.doc.setDrawColor(...accentRgb)
        this.doc.setLineWidth(0.3)
        this.doc.line(A4.marginX, 11.5, pw - A4.marginX, 11.5)
      }

      this.doc.setDrawColor(203, 213, 225)
      this.doc.setLineWidth(0.25)
      this.doc.line(A4.marginX, ph - 12, pw - A4.marginX, ph - 12)

      this.doc.setFont(this.fonts.sans, 'normal')
      this.doc.setFontSize(7.5)
      this.doc.setTextColor(100, 116, 139)
      this.doc.text(`${brandLabel}  •  ${p.generated}: ${stampDate}`, A4.marginX, ph - 7.5)
      this.doc.text(`${p.page} ${page} ${p.of} ${total}`, pw - A4.marginX, ph - 7.5, { align: 'right' })
    }
  }

  public build(
    kind: V3ReportKind,
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    options: V3ReportOptions = {}
  ): jsPDF {
    const lang: Language = options.language ?? tournament.language ?? 'en'
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const generatedAt = options.generatedAt ?? new Date()

    this.doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true }) as JsPdfAutoTable
    this.fonts = loadDejavu(this.doc)
    this.y = A4.topY

    const template =
      kind === 'narxoz_official'
        ? 'narxoz'
        : kind === 'curius_application'
          ? 'curius'
          : resolveBrandingTemplate(tournament)

    const brand = getBrandingConfig(template, lang)

    this.doc.setProperties({
      title: `${tournament.name} — ${kind}`,
      creator: brand.brandTitle,
    })

    if (kind === 'narxoz_official') {
      this.buildNarxozOfficial(tournament, participants, teams, players, lang, brand.accentRgb, options.logoDataUrl)
      this.stampFooters(pdfT.universityHeader, lang, generatedAt, brand.accentRgb, tournament.name)
    } else if (kind === 'curius_application') {
      this.buildCuriusReport(tournament, participants, teams, players, lang, brand.accentRgb, options.logoDataUrl)
      this.stampFooters('Curius v3.1', lang, generatedAt, brand.accentRgb, tournament.name)
    } else if (kind === 'round_pairing_sheet') {
      this.buildOnePageRoundSheet(
        tournament,
        participants,
        teams,
        options.roundIndex ?? tournament.currentRoundIndex,
        lang,
        brand.brandTitle,
        brand.accentRgb,
        options.logoDataUrl
      )
      this.stampFooters(brand.brandTitle, lang, generatedAt)
    } else {
      this.buildFinalStandingsSheet(
        tournament,
        participants,
        teams,
        players,
        lang,
        brand.brandTitle,
        brand.accentRgb,
        options.logoDataUrl
      )
      this.stampFooters(brand.brandTitle, lang, generatedAt)
    }

    return this.doc
  }

  // ==========================================================================
  // A. NARXOZ UNIVERSITY OFFICIAL REPORT
  // ==========================================================================

  private buildNarxozOfficial(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language,
    accent: [number, number, number],
    logoDataUrl?: string | null
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const isInd = tournament.tournamentType === 'individual'
    const activeCount = isInd ? participants.length : teams.length
    const roundsCount = tournament.swiss?.rounds || tournament.rounds.length
    const finalStatus = isTournamentFinal(tournament) ? pdfT.finalOfficial : pdfT.provisional
    const analytics = computeTournamentAnalytics(tournament, participants, teams, players)

    // PAGE 1 — COVER AND SUMMARY
    this.doc.setFillColor(...accent)
    this.doc.rect(A4.marginX, 14, A4.width - A4.marginX * 2, 2, 'F')

    const logoW = addLogoScaled(this.doc, logoDataUrl, A4.marginX, 21, 18)
    const headerTextX = logoW > 0 ? A4.marginX + logoW + 6 : A4.marginX

    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(11)
    this.doc.setTextColor(...accent)
    this.doc.text(pdfT.universityHeader, headerTextX, 27)

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(17)
    this.doc.setTextColor(24, 24, 27)
    this.doc.text(pdfT.officialTitle, headerTextX, 35)

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(15)
    this.doc.setTextColor(...accent)
    const titleLines = this.doc.splitTextToSize(tournament.name, A4.width - A4.marginX * 2)
    this.doc.text(titleLines, A4.marginX, 50)
    this.y = 52 + titleLines.length * 6.5

    this.doc.setFont(this.fonts.sans, 'normal')
    this.doc.setFontSize(9.5)
    this.doc.setTextColor(100, 116, 139)
    this.doc.text(`${pdfT.coverSubtitle} (${finalStatus})`, A4.marginX, this.y)
    this.y += 8

    this.renderTable(
      {
        head: [[pdfT.coverSubtitle, '', '', '']],
        body: [
          [pdfT.organizer, tournament.organization || pdfT.universityHeader, pdfT.date, tournament.date || '—'],
          [pdfT.venue, tournament.venue || '—', pdfT.format, fmtFormat(tournament.format, lang)],
          [pdfT.rounds, String(roundsCount), isInd ? pdfT.participantsCount : pdfT.teamsCount, String(activeCount)],
          [pdfT.timeControl, tournament.regulations?.timeControl?.label || '10+0', pdfT.chiefArbiter, tournament.arbiter || '—'],
          [pdfT.officialTitle, finalStatus, pdfT.categoriesLabel, isInd ? dict.v3.wizard.typeIndividual : dict.v3.wizard.typeTeam],
        ],
        columnStyles: {
          0: { cellWidth: 38, fontStyle: 'bold' },
          2: { cellWidth: 42, fontStyle: 'bold' },
        },
      },
      accent
    )

    // PAGE 2 — OFFICIAL RULES & SCHEDULE
    this.doc.addPage()
    this.y = A4.topY
    this.drawSectionBar(pdfT.rulesSection, accent)
    const tiebreaks = (
      tournament.swiss?.tiebreakOrder || ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter', 'drawing_of_lots']
    )
      .map((tb, i) => `${i + 1}. ${fmtTiebreak(tb, lang)}`)
      .join('  ->  ')

    const catRule = tournament.regulations?.categories
      ? `${dict.v3.wizard.separateMenWomen}: ${tournament.regulations.categories.separateMenAndWomen ? '✓' : '—'} | ${dict.v3.wizard.minFemaleForPrizes}: ${tournament.regulations.categories.minFemaleParticipantsForPrizes}`
      : '—'

    this.renderTable(
      {
        head: [[pdfT.rulesSection, '']],
        body: [
          [pdfT.systemLabel, `${fmtFormat(tournament.format, lang)} (${isInd ? dict.v3.wizard.typeIndividual : dict.v3.wizard.typeTeam})`],
          [pdfT.scoringLabel, pdfT.scoringValues],
          [pdfT.tiebreakLabel, tiebreaks],
          [pdfT.timeControl, tournament.regulations?.timeControl?.label || '10+0'],
          [pdfT.noShowLabel, `${tournament.regulations?.noShowThresholdMinutes ?? 10} min`],
          [dict.v3.rules.repeatEncounters, tournament.regulations?.prohibitRepeatEncounters === false ? dict.v3.rules.allowed : dict.v3.rules.prohibited],
          [pdfT.categoriesLabel, catRule],
        ],
        columnStyles: { 0: { cellWidth: 58, fontStyle: 'bold' } },
      },
      accent
    )

    const scheduleRows = tournament.regulations?.schedule || []
    if (scheduleRows.length > 0) {
      this.drawSectionBar(dict.v3.reports.scheduleTitle, accent)
      this.renderTable(
        {
          head: [['#', dict.v3.reports.scheduleTitle, pdfT.date, pdfT.venue]],
          body: scheduleRows.map((ev, idx) => [
            String(idx + 1),
            ev.title,
            [ev.startTime, ev.endTime].filter(Boolean).join(' – ') || '—',
            ev.description || tournament.venue || '—',
          ]),
          columnStyles: { 0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' } },
        },
        accent
      )
    }

    // PAGE 3 — FINAL STANDINGS
    this.doc.addPage()
    this.y = A4.topY
    this.drawSectionBar(`${pdfT.overallStandingsSection} (${finalStatus})`, accent)
    this.renderOverallStandingsTable(tournament, participants, teams, players, lang, accent)

    // PAGE 4 — CATEGORY STANDINGS
    this.doc.addPage()
    this.y = A4.topY
    this.drawSectionBar(pdfT.categoryStandingsSection, accent)
    this.renderCategoryStandingsSection(tournament, participants, teams, players, lang, accent)

    // PAGE 5 ONWARD — ROUND PROTOCOLS
    this.doc.addPage()
    this.y = A4.topY
    this.drawSectionBar(pdfT.protocolsSection, accent)
    this.renderRoundProtocolsSection(tournament, participants, teams, players, lang, accent)

    // FINAL PAGE — STATISTICS & APPROVAL
    this.doc.addPage()
    this.y = A4.topY
    this.drawSectionBar(pdfT.statisticsSection, accent)
    this.renderTable(
      {
        head: [[pdfT.statisticsSection, '']],
        body: [
          [pdfT.totalGames, String(analytics.totalGames)],
          [dict.v3.reports.playedOtb, String(analytics.playedGames)],
          [pdfT.completedGames, `${analytics.completedGames} (${analytics.completionRatePct}%)`],
          [pdfT.whiteWins, String(analytics.whiteWins)],
          [pdfT.blackWins, String(analytics.blackWins)],
          [pdfT.draws, String(analytics.draws)],
          [dict.v3.reports.forfeitsBreakdown, `${analytics.forfeits} (${analytics.forfeitWins} / ${analytics.doubleForfeits})`],
          [dict.v3.reports.unplayedBoards, String(analytics.unplayedGames)],
          [dict.v3.reports.byesAwarded, String(analytics.byes)],
          [dict.v3.reports.repeatEncountersCheck, String(analytics.repeatEncounters)],
          [pdfT.withdrawals, String(analytics.withdrawals)],
        ],
        columnStyles: { 0: { cellWidth: 84, fontStyle: 'bold' } },
      },
      accent
    )

    this.drawSignatureArea(tournament, lang)
  }

  // ==========================================================================
  // B. CURIUS APPLICATION REPORT
  // ==========================================================================

  private buildCuriusReport(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language,
    accent: [number, number, number],
    logoDataUrl?: string | null
  ) {
    const pdfT = getTranslationsForLanguage(lang).v3.pdf
    const isInd = tournament.tournamentType === 'individual'
    const analytics = computeTournamentAnalytics(tournament, participants, teams, players)

    const logoW = addLogoScaled(this.doc, logoDataUrl, A4.marginX, 16, 13)
    const hx = logoW > 0 ? A4.marginX + logoW + 4 : A4.marginX
    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(9.5)
    this.doc.setTextColor(...accent)
    this.doc.text('CURIUS', hx, 21)

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(14)
    this.doc.setTextColor(24, 24, 27)
    this.doc.text(`${pdfT.curiusReportTitle}: ${tournament.name}`, hx, 27)
    this.y = 35

    // Summary
    this.renderTable(
      {
        body: [
          [pdfT.date, tournament.date || '—', pdfT.venue, tournament.venue || '—'],
          [pdfT.format, fmtFormat(tournament.format, lang), pdfT.timeControl, tournament.regulations?.timeControl?.label || '—'],
          [pdfT.chiefArbiter, tournament.arbiter || '—', pdfT.organizer, tournament.organization || '—'],
        ],
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 32 }, 2: { fontStyle: 'bold', cellWidth: 34 } },
      },
      accent
    )

    // Participants / Teams
    this.drawSectionBar(pdfT.participantsListSection, accent)
    if (isInd) {
      this.renderTable(
        {
          head: [['#', pdfT.name, pdfT.category, 'ID / Rating']],
          body: participants.map((p, idx) => [
            String(idx + 1),
            p.fullName,
            fmtGender(p.gender, lang),
            p.rating ? String(p.rating) : '—',
          ]),
        },
        accent
      )
    } else {
      this.renderTable(
        {
          head: [['#', pdfT.teamName, 'Code']],
          body: teams.map((t, idx) => [String(idx + 1), t.name, t.code]),
        },
        accent
      )
    }

    // Standings
    this.drawSectionBar(pdfT.overallStandingsSection, accent)
    this.renderOverallStandingsTable(tournament, participants, teams, players, lang, accent)

    // All rounds & results
    this.drawSectionBar(pdfT.protocolsSection, accent)
    this.renderRoundProtocolsSection(tournament, participants, teams, players, lang, accent)

    // Statistics
    this.drawSectionBar(pdfT.statisticsSection, accent)
    const rptT = getTranslationsForLanguage(lang).v3.reports
    this.renderTable(
      {
        head: [[pdfT.totalGames, rptT.playedOtb, pdfT.completedGames, pdfT.whiteWins, pdfT.blackWins, pdfT.draws, pdfT.forfeits, rptT.unplayedBoards]],
        body: [[
          String(analytics.totalGames),
          String(analytics.playedGames),
          `${analytics.completedGames} (${analytics.completionRatePct}%)`,
          String(analytics.whiteWins),
          String(analytics.blackWins),
          String(analytics.draws),
          String(analytics.forfeits),
          String(analytics.unplayedGames),
        ]],
      },
      accent
    )
  }

  // ==========================================================================
  // C1. PRINTABLE ONE-PAGE A4 ROUND PAIRING SHEET
  // ==========================================================================

  private buildOnePageRoundSheet(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    roundIndex: number,
    lang: Language,
    brandTitle: string,
    accent: [number, number, number],
    logoDataUrl?: string | null
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const round: Round | undefined = tournament.rounds[roundIndex] ?? tournament.rounds[tournament.rounds.length - 1]

    const logoW = addLogoScaled(this.doc, logoDataUrl, A4.marginX, 12, 12)
    const hx = logoW > 0 ? A4.marginX + logoW + 4 : A4.marginX

    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(...accent)
    this.doc.text(brandTitle, hx, 16)

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(13)
    this.doc.setTextColor(24, 24, 27)
    const roundTitle = round ? `${pdfT.pairingSheetTitle} — ${pdfT.roundTitle} ${round.roundNumber}` : pdfT.pairingSheetTitle
    this.doc.text(roundTitle, hx, 21.5)

    this.doc.setFont(this.fonts.sans, 'normal')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(82, 82, 91)
    this.doc.text(`${tournament.name}   •   ${tournament.date || ''}`, A4.marginX, 29)
    this.y = 33

    if (!round || round.matches.length === 0) {
      this.doc.setFontSize(10)
      this.doc.text(pdfT.noGamesYet, A4.marginX, this.y + 6)
      return
    }

    const isInd = tournament.tournamentType === 'individual'
    const pMap = new Map(participants.map((p) => [p.id, p.fullName]))
    const tMap = new Map(teams.map((tm) => [tm.id, tm.name]))

    const rows = round.matches.map((m, idx) => {
      const board = String(m.boardNumber ?? idx + 1)
      const whiteName = isInd ? (pMap.get(m.homeTeamId) || m.homeTeamId) : (tMap.get(m.homeTeamId) || m.homeTeamId)
      const blackName =
        m.awayTeamId === null
          ? dict.v3.rounds.bye
          : isInd
            ? (pMap.get(m.awayTeamId) || m.awayTeamId)
            : (tMap.get(m.awayTeamId) || m.awayTeamId)

      return [board, whiteName, blackName, m.awayTeamId === null ? dict.v3.rounds.byePoint : '_____ : _____']
    })

    // Dynamically scale row density so any tournament size fits strictly on ONE A4 page!
    // Available vertical height after header (~33mm) and footer/volunteer notes (~34mm) = ~212mm
    const rowCount = rows.length
    const availableHeightMm = 210
    const rowBudgetMm = availableHeightMm / Math.max(1, rowCount + 1)
    const fontSize = Math.max(6.5, Math.min(9.5, rowBudgetMm * 0.58))
    const cellPadding = Math.max(0.8, Math.min(2.6, rowBudgetMm * 0.16))

    autoTable(this.doc, {
      startY: this.y,
      margin: { left: A4.marginX, right: A4.marginX, top: A4.topY, bottom: 26 },
      pageBreak: 'avoid',
      rowPageBreak: 'avoid',
      head: [[pdfT.board, pdfT.white, pdfT.black, pdfT.result]],
      body: rows,
      styles: {
        font: this.fonts.sans,
        fontSize,
        cellPadding,
        textColor: [24, 24, 27],
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        overflow: 'ellipsize',
      },
      headStyles: {
        font: this.fonts.sans,
        fontStyle: 'bold',
        fontSize: Math.min(9, fontSize + 0.5),
        fillColor: accent,
        textColor: [255, 255, 255],
      },
      columnStyles: {
        0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 66 },
        2: { cellWidth: 66 },
        3: { cellWidth: 32, halign: 'center' },
      },
    })

    const tableEndY = this.doc.lastAutoTable?.finalY ?? 240
    const notesY = Math.min(tableEndY + 6, A4.height - 30)
    this.doc.setDrawColor(203, 213, 225)
    this.doc.rect(A4.marginX, notesY, A4.width - A4.marginX * 2, 14)
    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(8)
    this.doc.setTextColor(82, 82, 91)
    this.doc.text(`${pdfT.volunteerNotes}:`, A4.marginX + 3, notesY + 5)
  }

  // ==========================================================================
  // C2. PRINTABLE FINAL STANDINGS SHEET
  // ==========================================================================

  private buildFinalStandingsSheet(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language,
    brandTitle: string,
    accent: [number, number, number],
    logoDataUrl?: string | null
  ) {
    const pdfT = getTranslationsForLanguage(lang).v3.pdf
    const logoW = addLogoScaled(this.doc, logoDataUrl, A4.marginX, 13, 12)
    const hx = logoW > 0 ? A4.marginX + logoW + 4 : A4.marginX

    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(9)
    this.doc.setTextColor(...accent)
    this.doc.text(brandTitle, hx, 18)

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(14)
    this.doc.setTextColor(24, 24, 27)
    this.doc.text(`${pdfT.standingsSheetTitle}: ${tournament.name}`, hx, 24)
    this.y = 32

    this.renderOverallStandingsTable(tournament, participants, teams, players, lang, accent)
    this.drawSignatureArea(tournament, lang)
  }

  // ==========================================================================
  // SHARED SECTION RENDERERS
  // ==========================================================================

  private renderOverallStandingsTable(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language,
    accent: [number, number, number]
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const rptT = dict.v3.reports
    if (tournament.tournamentType === 'individual') {
      const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
      this.renderTable(
        {
          head: [[pdfT.rank, pdfT.name, pdfT.points, rptT.wdlCol, pdfT.bhCut1, pdfT.bh, pdfT.category]],
          body: overall.map((s) => [
            s.tiedRankLabel,
            s.fullName,
            String(s.points),
            `${s.wins}-${s.draws}-${s.losses}`,
            s.buchholzCut1.toFixed(1),
            s.buchholz.toFixed(1),
            fmtGender(s.gender, lang),
          ]),
          columnStyles: {
            0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
            2: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
            3: { cellWidth: 18, halign: 'center' },
            4: { cellWidth: 22, halign: 'center' },
            5: { cellWidth: 22, halign: 'center' },
          },
        },
        accent
      )
      return
    }

    const teamRows =
      tournament.format === 'swiss'
        ? calculateSwissTeamStandings(tournament, teams, players, 'all')
        : tournament.format === 'knockout'
          ? calculateKnockoutStandings(tournament, teams, players, 'all')
          : calculateTeamStandings(teams, players, tournament.rounds, tournament.rankingMode, 'all')

    this.renderTable(
      {
        head: [[pdfT.rank, pdfT.teamName, pdfT.points, pdfT.wins, pdfT.bhCut1, pdfT.bh]],
        body: teamRows.map((r) => [
          String(r.rank),
          r.teamName,
          String(r.points),
          String(r.matchWins),
          (r.buchholzCut1 ?? r.tbDesk).toFixed(1),
          (r.buchholz ?? r.tbBlack).toFixed(1),
        ]),
        columnStyles: {
          0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
        },
      },
      accent
    )
  }

  private renderCategoryStandingsSection(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language,
    accent: [number, number, number]
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const rptT = dict.v3.reports
    if (tournament.tournamentType === 'individual') {
      const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
      const overallRankMap = new Map(overall.map((s) => [s.participantId, s.tiedRankLabel]))
      const bundle = splitCategoryStandings(overall, tournament.regulations?.categories)

      this.drawSectionBar(`${pdfT.menCategory} (${pdfT.prizePositions}: 1–3)`, accent)
      this.renderTable(
        {
          head: [[rptT.categoryRankCol, rptT.overallRankCol, pdfT.name, pdfT.points, rptT.wdlCol, pdfT.bhCut1, pdfT.bh]],
          body: bundle.men.map((s) => [
            s.tiedRankLabel,
            overallRankMap.get(s.participantId) || '—',
            s.fullName,
            String(s.points),
            `${s.wins}-${s.draws}-${s.losses}`,
            s.buchholzCut1.toFixed(1),
            s.buchholz.toFixed(1),
          ]),
          columnStyles: {
            0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 14, halign: 'center' },
            3: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
            4: { cellWidth: 18, halign: 'center' },
          },
        },
        accent
      )

      this.drawSectionBar(pdfT.womenCategory, accent)
      if (!bundle.femalePrizesAwarded) {
        this.doc.setFont(this.fonts.sans, 'bold')
        this.doc.setFontSize(8.5)
        this.doc.setTextColor(146, 64, 14)
        const noticeLines = this.doc.splitTextToSize(pdfT.femalePrizesOmitted, A4.width - A4.marginX * 2)
        this.doc.text(noticeLines, A4.marginX, this.y)
        this.y += noticeLines.length * 4.5 + 3
      }
      if (bundle.women.length > 0) {
        this.renderTable(
          {
            head: [[rptT.categoryRankCol, rptT.overallRankCol, pdfT.name, pdfT.points, rptT.wdlCol, pdfT.bhCut1, pdfT.bh]],
            body: bundle.women.map((s) => [
              s.tiedRankLabel,
              overallRankMap.get(s.participantId) || '—',
              s.fullName,
              String(s.points),
              `${s.wins}-${s.draws}-${s.losses}`,
              s.buchholzCut1.toFixed(1),
              s.buchholz.toFixed(1),
            ]),
            columnStyles: {
              0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
              1: { cellWidth: 14, halign: 'center' },
              3: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
              4: { cellWidth: 18, halign: 'center' },
            },
          },
          accent
        )
      }
      return
    }

    // Team tournament top prize places
    const teamRows =
      tournament.format === 'swiss'
        ? calculateSwissTeamStandings(tournament, teams, players, 'all')
        : calculateTeamStandings(teams, players, tournament.rounds, tournament.rankingMode, 'all')

    this.renderTable(
      {
        head: [[pdfT.prizePositions, pdfT.teamName, pdfT.points]],
        body: teamRows.slice(0, 3).map((r) => [String(r.rank), r.teamName, String(r.points)]),
      },
      accent
    )
  }

  private renderRoundProtocolsSection(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language,
    accent: [number, number, number]
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const isInd = tournament.tournamentType === 'individual'
    const pMap = new Map(participants.map((p) => [p.id, p.fullName]))
    const tMap = new Map(teams.map((tm) => [tm.id, tm.name]))

    if (tournament.rounds.length === 0) {
      this.doc.setFont(this.fonts.sans, 'normal')
      this.doc.setFontSize(9)
      this.doc.text(pdfT.noGamesYet, A4.marginX, this.y + 4)
      this.y += 10
      return
    }

    for (const r of tournament.rounds) {
      this.drawSectionBar(`${pdfT.roundTitle} ${r.roundNumber}`, accent)
      const body = r.matches.map((m, idx) => {
        const board = String(m.boardNumber ?? idx + 1)
        if (isInd) {
          const wName = pMap.get(m.homeTeamId) || m.homeTeamId
          const bName = m.awayTeamId ? (pMap.get(m.awayTeamId) || m.awayTeamId) : dict.v3.rounds.bye
          const res = fmtResult(m.games[0]?.result, m.awayTeamId === null, lang)
          return [board, wName, bName, res]
        }
        const hName = tMap.get(m.homeTeamId) || m.homeTeamId
        const aName = m.awayTeamId ? (tMap.get(m.awayTeamId) || m.awayTeamId) : dict.v3.rounds.bye
        const score = calculateMatchScore(m, players)
        const res = m.awayTeamId === null ? dict.v3.rounds.bye : `${score.home} : ${score.away}`
        return [board, hName, aName, res]
      })

      this.renderTable(
        {
          head: [[pdfT.board, pdfT.white, pdfT.black, pdfT.result]],
          body,
          columnStyles: {
            0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
            3: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
          },
        },
        accent
      )
    }
  }

  private drawSignatureArea(tournament: Tournament, lang: Language) {
    const pdfT = getTranslationsForLanguage(lang).v3.pdf
    if (this.y > A4.height - 46) {
      this.doc.addPage()
      this.y = A4.topY
    }

    const colW = (A4.width - A4.marginX * 2 - 14) / 2
    this.doc.setDrawColor(148, 163, 184)
    this.doc.setLineWidth(0.3)

    // Arbiter
    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(24, 24, 27)
    this.doc.text(pdfT.signatureArbiter, A4.marginX, this.y + 4)
    this.doc.setFont(this.fonts.sans, 'normal')
    this.doc.text(tournament.arbiter || '________________', A4.marginX, this.y + 9)
    this.doc.line(A4.marginX, this.y + 18, A4.marginX + colW, this.y + 18)

    // Organizer
    const rx = A4.marginX + colW + 14
    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.text(pdfT.signatureOrganizer, rx, this.y + 4)
    this.doc.setFont(this.fonts.sans, 'normal')
    this.doc.text(tournament.organization || '________________', rx, this.y + 9)
    this.doc.line(rx, this.y + 18, rx + colW, this.y + 18)

    // Approval date
    this.doc.setFont(this.fonts.sans, 'bold')
    this.doc.text(`${pdfT.approvalDate}: ________________________`, A4.marginX, this.y + 27)
    this.y += 32
  }
}

export function buildV3ReportSync(
  kind: V3ReportKind,
  tournament: Tournament,
  participants: Participant[],
  teams: Team[] = [],
  players: Player[] = [],
  options: V3ReportOptions = {}
): jsPDF {
  return new V3PdfBuilder().build(kind, tournament, participants, teams, players, options)
}

export async function generateV3Report(
  kind: V3ReportKind,
  tournament: Tournament,
  participants: Participant[],
  teams: Team[] = [],
  players: Player[] = [],
  options: V3ReportOptions = {}
): Promise<jsPDF> {
  const template =
    kind === 'narxoz_official'
      ? 'narxoz'
      : kind === 'curius_application'
        ? 'curius'
        : resolveBrandingTemplate(tournament)
  const brand = getBrandingConfig(template, options.language ?? 'en')
  const logoDataUrl = await loadBrandingLogoDataUrl(brand.logoPath, options.logoDataUrl)

  return buildV3ReportSync(kind, tournament, participants, teams, players, {
    ...options,
    logoDataUrl,
  })
}
