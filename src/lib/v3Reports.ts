// ============================================================================
// CURIUS OFFICIAL PDF REPORT GENERATOR (Reference-Matched Editorial Design)
// ============================================================================
// Reproduces the official Narxoz Chess Tournament Report publication standard:
//   - A4 portrait, 12.7 mm margins (184.6 mm content grid)
//   - DejaVuSerif editorial typography + DejaVuSans support across EN / RU / KZ
//   - Cover Page: Official Narxoz University logo on left for narxoz_official,
//     or Curius branding for standalone Curius application reports
//   - Regulations & Schedule page, Detailed Overall & Category Standings,
//     Statistical Summary + Round Breakdown, Dedicated Page Per Round, and
//     Official Signature / Approval Page
// ============================================================================

import { jsPDF } from 'jspdf'
import autoTable, { type UserOptions } from 'jspdf-autotable'
import type { Participant, Player, Round, Team, Tournament } from '../types'
import { getTranslationsForLanguage, type Language } from '../i18n'
import { getBrandingConfig, loadBrandingLogoDataUrl, resolveBrandingTemplate } from './branding'
import { calculateIndividualTournamentStandings, splitCategoryStandings } from './individualStandings'
import {
  calculateIndividualStandings,
  calculateKnockoutStandings,
  calculateMatchScore,
  calculateSwissTeamStandings,
  calculateTeamStandings,
} from './standings'
import { computeTournamentAnalytics } from './analytics'
import { detectScheduleConflicts } from './schedule'
import {
  countCompletedRounds,
  drawScaledLogo,
  fmtDecimalScore,
  fmtFormatLabel,
  fmtGameResultLabel,
  fmtGenderAbbr,
  fmtGenderLabel,
  fmtReportDate,
  fmtScheduleEventText,
  fmtTiebreakLabel,
  fmtTimeControlLabel,
  getPdfColorScheme,
  isTournamentFinalized,
  REF_A4,
  registerEditorialFonts,
  type PdfColorScheme,
} from './pdfReportTheme'

export type V3ReportKind =
  | 'narxoz_official'
  | 'curius_application'
  | 'round_pairing_sheet'
  | 'final_standings_sheet'

export interface V3ReportOptions {
  language?: Language
  roundIndex?: number
  /** Primary branding logo Data URL (preserved for backwards-compatible callers). */
  logoDataUrl?: string | null
  /** Optional secondary co-branding logo Data URL for dual-logo cover pages. */
  secondaryLogoDataUrl?: string | null
  /** Explicit Narxoz emblem override (takes precedence if provided). */
  narxozLogoDataUrl?: string | null
  /** Explicit Curius emblem override (takes precedence if provided). */
  curiusLogoDataUrl?: string | null
  generatedAt?: Date
}

type JsPdfAutoTable = jsPDF & { lastAutoTable?: { finalY: number } }

class V3PdfBuilder {
  private doc!: JsPdfAutoTable
  private fonts = { sans: 'DejaVuSans', serif: 'DejaVuSerif' }
  private scheme: PdfColorScheme = getPdfColorScheme('narxoz')
  private y: number = REF_A4.bodyTopY

  private renderEditorialTable(options: UserOptions, compact = false) {
    const scheme = this.scheme
    const extraMargin =
      options.margin && typeof options.margin === 'object' && !Array.isArray(options.margin)
        ? options.margin
        : {}
    autoTable(this.doc, {
      ...options,
      startY: this.y,
      margin: {
        left: REF_A4.marginX,
        right: REF_A4.marginX,
        top: REF_A4.bodyTopY,
        bottom: REF_A4.bottomMargin,
        ...extraMargin,
      },
      tableWidth: REF_A4.contentW,
      showHead: 'everyPage',
      styles: {
        font: this.fonts.serif,
        fontSize: compact ? 7.6 : 8.2,
        textColor: scheme.ink,
        cellPadding: compact ? { top: 1.15, right: 1.4, bottom: 1.15, left: 1.4 } : { top: 1.55, right: 1.8, bottom: 1.55, left: 1.8 },
        lineColor: scheme.border,
        lineWidth: 0.16,
        overflow: 'linebreak',
        valign: 'middle',
        ...(options.styles || {}),
      },
      headStyles: {
        font: this.fonts.serif,
        fontStyle: 'bold',
        fontSize: compact ? 7.6 : 8.2,
        fillColor: scheme.accentRule,
        textColor: scheme.white,
        halign: 'center',
        cellPadding: compact ? { top: 1.35, right: 1.4, bottom: 1.35, left: 1.4 } : { top: 1.7, right: 1.8, bottom: 1.7, left: 1.8 },
        ...(options.headStyles || {}),
      },
      bodyStyles: {
        fillColor: scheme.white,
        ...(options.bodyStyles || {}),
      },
      alternateRowStyles: {
        fillColor: scheme.iceRow,
        ...(options.alternateRowStyles || {}),
      },
    })
    this.y = (this.doc.lastAutoTable?.finalY ?? this.y + 10) + 5.5
  }

  private renderKeyValuePassportTable(
    rows: string[][],
    columnStyles: UserOptions['columnStyles'],
    head?: string[][]
  ) {
    const scheme = this.scheme
    const isFourCol = (rows[0]?.length ?? 0) === 4
    this.renderEditorialTable({
      head,
      body: rows,
      columnStyles,
      didParseCell: (data) => {
        if (data.section !== 'body') return
        const isLabelCol = isFourCol ? data.column.index === 0 || data.column.index === 2 : data.column.index === 0
        if (isLabelCol) {
          data.cell.styles.fillColor = scheme.labelBg
          data.cell.styles.textColor = scheme.labelFg
          data.cell.styles.fontStyle = 'bold'
        } else {
          data.cell.styles.fillColor = data.row.index % 2 === 0 ? scheme.iceRow : scheme.white
          data.cell.styles.textColor = scheme.ink
          data.cell.styles.fontStyle = 'normal'
        }
      },
    })
  }

  private startEditorialPage(title: string, subtitle?: string) {
    this.doc.addPage()
    this.drawSectionHeading(title, subtitle, true)
  }

  private drawSectionHeading(title: string, subtitle?: string, atPageTop = false) {
    if (!atPageTop && this.y > REF_A4.height - REF_A4.bottomMargin - 28) {
      this.doc.addPage()
      this.y = REF_A4.titleY
    } else if (atPageTop) {
      this.y = REF_A4.titleY
    } else {
      this.y += 2
    }

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(atPageTop ? 17.5 : 13)
    this.doc.setTextColor(...this.scheme.accent)
    const titleLines = this.doc.splitTextToSize(title.toUpperCase(), REF_A4.contentW)
    this.doc.text(titleLines, REF_A4.marginX, this.y)
    this.y += titleLines.length * (atPageTop ? 6.6 : 5.2) + 1.5

    if (subtitle) {
      this.doc.setFont(this.fonts.serif, 'normal')
      this.doc.setFontSize(atPageTop ? 10.0 : 8.8)
      this.doc.setTextColor(...this.scheme.slate)
      const subLines = this.doc.splitTextToSize(subtitle, REF_A4.contentW)
      this.doc.text(subLines, REF_A4.marginX, this.y)
      this.y += subLines.length * 4.2 + 3.5
    } else {
      this.y += 2
    }
  }

  private stampRunningChrome(
    tournament: Tournament,
    orgLabel: string,
    lang: Language,
    generatedAt: Date,
    isSinglePage = false
  ) {
    const pdfT = getTranslationsForLanguage(lang).v3.pdf
    const total = this.doc.getNumberOfPages()
    const stampDate = fmtReportDate(generatedAt, lang)
    const yearMatch = (tournament.date || '').match(/\d{4}/)
    const year = yearMatch ? yearMatch[0] : String(generatedAt.getFullYear())
    const shortName =
      tournament.name.length > 52 ? `${tournament.name.slice(0, 49).trim()}...` : tournament.name
    const shortOrg = orgLabel.length > 26 ? `${orgLabel.slice(0, 24).trim()}.` : orgLabel
    const topRunner = `${shortName.toUpperCase()}  •  ${shortOrg.toUpperCase()}  •  ${year}`

    for (let page = 1; page <= total; page++) {
      this.doc.setPage(page)

      // Running header on pages 2..N of multi-page reports (exact reference design)
      if (!isSinglePage && page >= 2) {
        this.doc.setFont(this.fonts.serif, 'normal')
        this.doc.setFontSize(8.2)
        this.doc.setTextColor(...this.scheme.slate)
        this.doc.text(topRunner, REF_A4.marginX, REF_A4.headerY)

        this.doc.setDrawColor(...this.scheme.accentRule)
        this.doc.setLineWidth(0.28)
        this.doc.line(REF_A4.marginX, REF_A4.headerRuleY, REF_A4.width - REF_A4.marginX, REF_A4.headerRuleY)
      }

      // Running footer rule + bilingual/localized document line + page counter
      this.doc.setDrawColor(...this.scheme.border)
      this.doc.setLineWidth(0.19)
      this.doc.line(REF_A4.marginX, REF_A4.footerRuleY, REF_A4.width - REF_A4.marginX, REF_A4.footerRuleY)

      this.doc.setFont(this.fonts.serif, 'normal')
      this.doc.setFontSize(8.0)
      this.doc.setTextColor(...this.scheme.muted)
      this.doc.text(`${orgLabel}  •  ${pdfT.runningHeaderTag}  (${stampDate})`, REF_A4.marginX, REF_A4.footerTextY)
      this.doc.text(
        `${pdfT.page} ${page} ${pdfT.of} ${total}`,
        REF_A4.width - REF_A4.marginX,
        REF_A4.footerTextY,
        { align: 'right' }
      )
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
    this.fonts = registerEditorialFonts(this.doc)
    this.y = REF_A4.bodyTopY

    const template =
      kind === 'narxoz_official'
        ? 'narxoz'
        : kind === 'curius_application'
          ? 'curius'
          : resolveBrandingTemplate(tournament)

    this.scheme = getPdfColorScheme(template)
    const brand = getBrandingConfig(template, lang)

    const narxozLogo =
      options.narxozLogoDataUrl ??
      (template === 'narxoz' ? options.logoDataUrl : options.secondaryLogoDataUrl) ??
      null
    const curiusLogo =
      options.curiusLogoDataUrl ??
      (template === 'curius' ? options.logoDataUrl : options.secondaryLogoDataUrl) ??
      null

    this.doc.setProperties({
      title: `${tournament.name} — ${kind}`,
      creator: template === 'narxoz' ? tournament.organization || pdfT.universityHeader : `${brand.brandTitle} / Curius`,
    })

    if (kind === 'narxoz_official' || kind === 'curius_application') {
      this.buildOfficialDossier({
        variant: template,
        tournament,
        participants,
        teams,
        players,
        lang,
        narxozLogo,
        curiusLogo,
        generatedAt,
      })
      const footerOrg =
        template === 'narxoz'
          ? tournament.organization || pdfT.universityHeader
          : tournament.organization || 'CURIUS'
      this.stampRunningChrome(tournament, footerOrg, lang, generatedAt, false)
    } else if (kind === 'round_pairing_sheet') {
      this.buildOnePageRoundSheet(
        tournament,
        participants,
        teams,
        options.roundIndex ?? tournament.currentRoundIndex,
        lang,
        brand.brandTitle,
        narxozLogo || curiusLogo
      )
      this.stampRunningChrome(tournament, brand.brandTitle, lang, generatedAt, true)
    } else {
      this.buildFinalStandingsSheet(
        tournament,
        participants,
        teams,
        players,
        lang,
        brand.brandTitle,
        narxozLogo,
        curiusLogo
      )
      this.stampRunningChrome(tournament, brand.brandTitle, lang, generatedAt, false)
    }

    return this.doc
  }

  // ==========================================================================
  // FULL OFFICIAL EDITORIAL DOSSIER (COVER -> RULES -> STANDINGS -> STATS -> ROUNDS -> APPROVAL)
  // ==========================================================================

  private buildOfficialDossier(params: {
    variant: 'narxoz' | 'curius'
    tournament: Tournament
    participants: Participant[]
    teams: Team[]
    players: Player[]
    lang: Language
    narxozLogo: string | null
    curiusLogo: string | null
    generatedAt: Date
  }) {
    const { variant, tournament, participants, teams, players, lang, narxozLogo, curiusLogo, generatedAt } = params
    const sortedRounds = [...tournament.rounds].sort((a, b) => a.roundNumber - b.roundNumber)

    // PAGE 1 — Co-Branded Official Cover / Landing Page
    this.renderCoverPage(variant, tournament, participants, teams, sortedRounds, lang, narxozLogo, curiusLogo, generatedAt)

    // PAGE 2 — Regulations, Rules, Tiebreaks & Schedule
    this.renderRegulationsPage(tournament, sortedRounds, lang)

    // PAGE 3+ — Final Overall Standings (and Podium / Board Standings)
    this.renderStandingsPages(tournament, participants, teams, players, lang)

    // NEXT PAGES — Men's & Women's Category Standings (Individual tournaments)
    if (tournament.tournamentType === 'individual') {
      this.renderCategoryStandingsPages(tournament, participants, lang)
    }

    // NEXT PAGE — Tournament Statistics Summary & Round Breakdown
    this.renderStatisticsPage(tournament, participants, teams, players, sortedRounds, lang)

    // DEDICATED SEPARATE PAGE PER ROUND (Requirement #3)
    this.renderDedicatedRoundPages(tournament, participants, teams, players, sortedRounds, lang)

    // FINAL PAGE — Official Approval & Signature Block
    this.renderApprovalPage(tournament, lang)
  }

  private renderCoverPage(
    variant: 'narxoz' | 'curius',
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    sortedRounds: Round[],
    lang: Language,
    narxozLogo: string | null,
    curiusLogo: string | null,
    generatedAt: Date
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const isInd = tournament.tournamentType === 'individual'
    const finalStatus = isTournamentFinalized(tournament) ? pdfT.finalOfficial : pdfT.provisional
    const totalRounds = tournament.swiss?.rounds || sortedRounds.length
    const completedRounds = countCompletedRounds(sortedRounds)

    // Cover branding: official Narxoz report carries ONLY the Narxoz logo on the left (no Curius branding).
    const primaryLogo = variant === 'narxoz' ? narxozLogo : curiusLogo
    const partnerLogo = variant === 'curius' ? narxozLogo : null
    const hasDistinctPartner = Boolean(partnerLogo && partnerLogo !== primaryLogo)

    const leftLogoDim = drawScaledLogo(this.doc, primaryLogo, REF_A4.marginX, 16.5, 14.5, 24)
    const textX = leftLogoDim.width > 0 ? REF_A4.marginX + leftLogoDim.width + 4.5 : REF_A4.marginX

    const mastheadTitle =
      variant === 'narxoz'
        ? !tournament.organization ||
          tournament.organization.toLowerCase().includes('narxoz') ||
          tournament.organization.toLowerCase().includes('нархоз')
          ? `НАРХОЗ УНИВЕРСИТЕТІ  •  NARXOZ UNIVERSITY`
          : tournament.organization.toUpperCase()
        : `CURIUS  •  ${(tournament.organization || pdfT.universityHeader).toUpperCase()}`

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(10.5)
    this.doc.setTextColor(...this.scheme.accent)
    const mastLines = this.doc.splitTextToSize(mastheadTitle, hasDistinctPartner ? 105 : 145)
    this.doc.text(mastLines, textX, 22.0)

    this.doc.setFont(this.fonts.serif, 'normal')
    this.doc.setFontSize(8.2)
    this.doc.setTextColor(...this.scheme.slate)
    this.doc.text(pdfT.coverDocSubtitle, textX, 22.0 + mastLines.length * 4.4 + 0.6)

    if (hasDistinctPartner && partnerLogo) {
      const rightLogoDim = drawScaledLogo(
        this.doc,
        partnerLogo,
        REF_A4.width - REF_A4.marginX - 13.5,
        16.8,
        13.5,
        13.5
      )
      const rightLabelX = REF_A4.width - REF_A4.marginX - rightLogoDim.width - 3
      this.doc.setFont(this.fonts.serif, 'bold')
      this.doc.setFontSize(8.5)
      this.doc.setTextColor(...this.scheme.ink)
      this.doc.text('NARXOZ', rightLabelX, 22.5, { align: 'right' })
      this.doc.setFont(this.fonts.serif, 'normal')
      this.doc.setFontSize(7.2)
      this.doc.setTextColor(...this.scheme.slate)
      this.doc.text(pdfT.universityHeader, rightLabelX, 26.8, { align: 'right' })
    }

    // Crimson header separator rule (y = 38.8mm)
    this.doc.setDrawColor(...this.scheme.accentRule)
    this.doc.setLineWidth(0.39)
    this.doc.line(REF_A4.marginX, 38.8, REF_A4.width - REF_A4.marginX, 38.8)

    // Centered Hero Title Composition (tight, balanced spacing without excess blank gap)
    const centerX = REF_A4.width / 2
    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(17.0)
    this.doc.setTextColor(...this.scheme.accent)
    this.doc.text(pdfT.officialTitle.toUpperCase(), centerX, 60.0, { align: 'center' })

    this.doc.setDrawColor(...this.scheme.accentRule)
    this.doc.setLineWidth(0.39)
    this.doc.line(centerX - 18, 65.5, centerX + 18, 65.5)

    this.doc.setFont(this.fonts.serif, 'normal')
    this.doc.setFontSize(10.2)
    this.doc.setTextColor(...this.scheme.slate)
    this.doc.text(`${pdfT.protocolSubtitle}  •  ${finalStatus}`, centerX, 72.5, { align: 'center' })

    // Dynamically size Tournament Title cleanly between y=87 and y=148
    const upperName = tournament.name.toUpperCase()
    let heroFont = 21.5
    let heroStep = 9.0
    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(heroFont)
    let titleLines: string[] = this.doc.splitTextToSize(upperName, 168)
    if (titleLines.length > 5) {
      heroFont = 17.5
      heroStep = 7.5
      this.doc.setFontSize(heroFont)
      titleLines = this.doc.splitTextToSize(upperName, 172)
    }
    if (titleLines.length > 6) {
      heroFont = 15.0
      heroStep = 6.4
      this.doc.setFontSize(heroFont)
      titleLines = this.doc.splitTextToSize(upperName, 174)
    }
    this.doc.setTextColor(...this.scheme.ink)
    const startHeroY = 88.0
    const visibleLines = titleLines.slice(0, 7)
    visibleLines.forEach((ln, idx) => {
      this.doc.text(ln, centerX, startHeroY + idx * heroStep, { align: 'center' })
    })

    const dateLineY = Math.min(144, startHeroY + visibleLines.length * heroStep + 7)
    this.doc.setFont(this.fonts.serif, 'normal')
    this.doc.setFontSize(11.0)
    this.doc.setTextColor(...this.scheme.slate)
    const coverDate = tournament.date || fmtReportDate(generatedAt, lang)
    const dateLines = this.doc.splitTextToSize(coverDate, 172)
    this.doc.text(dateLines, centerX, dateLineY, { align: 'center' })

    // 4-Column Blush-and-Ice Passport Summary Table
    const menCount = participants.filter((p) => p.gender === 'male').length
    const womenCount = participants.filter((p) => p.gender === 'female').length
    const unspecCount = participants.filter((p) => p.gender === 'unspecified' || p.gender === 'other').length
    const categoryText = isInd
      ? unspecCount > 0 && menCount === 0 && womenCount === 0
        ? `${participants.length} (${dict.v3.participants.genderUnspecified})`
        : unspecCount > 0
          ? `${dict.v3.participants.genderMale}: ${menCount}; ${dict.v3.participants.genderFemale}: ${womenCount}; ${dict.v3.participants.genderUnspecified}: ${unspecCount}`
          : `${dict.v3.participants.genderMale}: ${menCount}; ${dict.v3.participants.genderFemale}: ${womenCount}`
      : `${dict.v3.wizard.typeTeam} (${teams.length})`

    this.y = Math.max(150, dateLineY + dateLines.length * 5.2 + 9)
    this.renderKeyValuePassportTable(
      [
        [
          pdfT.organizer,
          tournament.organization || pdfT.universityHeader,
          pdfT.format,
          `${fmtFormatLabel(tournament.format, lang)} (${isInd ? dict.v3.wizard.typeIndividual : dict.v3.wizard.typeTeam})`,
        ],
        [pdfT.date, tournament.date || '—', pdfT.venue, tournament.venue || '—'],
        [
          pdfT.chiefArbiter,
          tournament.arbiter || '—',
          pdfT.rounds,
          `${completedRounds} / ${totalRounds}`,
        ],
        [
          pdfT.timeControl,
          fmtTimeControlLabel(tournament.regulations?.timeControl, lang, true),
          isInd ? pdfT.participantsCount : pdfT.teamsCount,
          String(isInd ? participants.length : teams.length),
        ],
        [pdfT.categoriesLabel, categoryText, pdfT.verificationLabel, finalStatus],
      ],
      {
        0: { cellWidth: 36.3 },
        1: { cellWidth: 56.4 },
        2: { cellWidth: 37.0 },
        3: { cellWidth: 54.9 },
      }
    )

    // Keep bottom area clean without repeating venue text already shown in the Passport table
  }

  private renderRegulationsPage(tournament: Tournament, sortedRounds: Round[], lang: Language) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const isInd = tournament.tournamentType === 'individual'

    this.startEditorialPage(pdfT.rulesSection, pdfT.rulesSubtitle)

    const tbList = isInd
      ? tournament.swiss?.tiebreakOrder || [
        'buchholz_cut1',
        'buchholz',
        'wins',
        'direct_encounter',
        'drawing_of_lots',
      ]
      : ['points', 'tb_desk', 'tb_black', 'wins']

    const tbFormatted = tbList.map((tb, i) => `${i + 1}. ${fmtTiebreakLabel(tb, lang)}`).join('\n')

    const boolYes = lang === 'ru' ? 'Да' : lang === 'kz' ? 'Иә' : 'Yes'
    const boolNo = lang === 'ru' ? 'Нет' : lang === 'kz' ? 'Жоқ' : 'No'
    const catRule = tournament.regulations?.categories
      ? `${dict.v3.wizard.separateMenWomen}: ${tournament.regulations.categories.separateMenAndWomen ? boolYes : boolNo}\n${dict.v3.wizard.minFemaleForPrizes}: ${tournament.regulations.categories.minFemaleParticipantsForPrizes}`
      : isInd
        ? dict.v3.wizard.typeIndividual
        : dict.v3.wizard.typeTeam

    const winPts = tournament.swiss?.points?.win ?? 1
    const drawPts = tournament.swiss?.points?.draw ?? 0.5
    const lossPts = tournament.swiss?.points?.loss ?? 0
    const scoringStr = `${pdfT.scoringValues} (${winPts} / ${drawPts} / ${lossPts})`
    const repeatStr =
      tournament.regulations?.prohibitRepeatEncounters === false
        ? dict.v3.rules.allowed
        : dict.v3.rules.prohibited

    this.renderKeyValuePassportTable(
      [
        [
          pdfT.systemLabel,
          `${fmtFormatLabel(tournament.format, lang)} (${isInd ? dict.v3.wizard.typeIndividual : dict.v3.wizard.typeTeam}) • ${pdfT.rounds}: ${tournament.swiss?.rounds || sortedRounds.length} • ${dict.v3.rules.repeatEncounters}: ${repeatStr}`,
        ],
        [
          pdfT.timeControl,
          `${fmtTimeControlLabel(tournament.regulations?.timeControl, lang, true)} • ${pdfT.noShowLabel}: ${tournament.regulations?.noShowThresholdMinutes ?? 10} ${pdfT.noShowMinutesSuffix}`,
        ],
        [pdfT.scoringLabel, scoringStr],
        [pdfT.tiebreakLabel, tbFormatted],
        [pdfT.categoriesLabel, catRule],
        [
          pdfT.verificationLabel,
          `${isTournamentFinalized(tournament) ? pdfT.finalOfficial : pdfT.provisional} • ${pdfT.chiefArbiter}: ${tournament.arbiter || '—'}`,
        ],
      ],
      {
        0: { cellWidth: 46.5 },
        1: { cellWidth: 138.1 },
      },
      [[pdfT.sectionCol, pdfT.provisionCol]]
    )

    const tc = tournament.regulations?.timeControl
    if (tc?.rulesStandard?.toLowerCase().includes('rapid') && tc.initialMinutes === 10 && tc.incrementSeconds === 0) {
      this.doc.setFont(this.fonts.serif, 'normal')
      this.doc.setFontSize(8.2)
      this.doc.setTextColor(...this.scheme.slate)
      const noteLines = this.doc.splitTextToSize(pdfT.rapidTenZeroNote, REF_A4.contentW)
      this.doc.text(noteLines, REF_A4.marginX, this.y)
      this.y += noteLines.length * 3.8 + 4.0
    }

    const scheduleRows = tournament.regulations?.schedule || []
    if (scheduleRows.length > 0) {
      this.drawSectionHeading(dict.v3.reports.scheduleTitle, undefined, false)
      const conflicts = detectScheduleConflicts(scheduleRows)
      if (conflicts.length > 0) {
        this.doc.setFont(this.fonts.serif, 'bold')
        this.doc.setFontSize(8.4)
        this.doc.setTextColor(...this.scheme.accent)
        const warnText = `${pdfT.scheduleConflictWarning} ${conflicts.map((c) => c.message).join('; ')}`
        const warnLines = this.doc.splitTextToSize(warnText, REF_A4.contentW)
        this.doc.text(warnLines, REF_A4.marginX, this.y)
        this.y += warnLines.length * 3.9 + 2.5
      }
      const timeHeader = lang === 'ru' ? 'Время' : lang === 'kz' ? 'Уақыт' : 'Time'
      this.renderEditorialTable({
        head: [[timeHeader, dict.v3.reports.scheduleTitle]],
        body: scheduleRows.map((ev) => [
          [ev.startTime, ev.endTime].filter(Boolean).join('–') || '—',
          fmtScheduleEventText(ev, lang),
        ]),
        columnStyles: {
          0: { cellWidth: 44.1, halign: 'center', fontStyle: 'bold' },
          1: { cellWidth: 140.5 },
        },
        headStyles: { halign: 'left' },
      })
    }
  }

  private renderStandingsPages(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const rptT = dict.v3.reports
    const finalStatus = isTournamentFinalized(tournament) ? pdfT.finalOfficial : pdfT.provisional

    this.startEditorialPage(
      `${pdfT.overallStandingsSection}`,
      `${pdfT.overallSubtitle} (${finalStatus})`
    )

    if (tournament.tournamentType === 'individual') {
      const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
      if (overall.length === 0) {
        this.doc.setFont(this.fonts.serif, 'normal')
        this.doc.setFontSize(9.5)
        this.doc.setTextColor(...this.scheme.slate)
        this.doc.text(pdfT.noGamesYet, REF_A4.marginX, this.y + 4)
        this.y += 10
        return
      }

      const bundle = splitCategoryStandings(overall, tournament.regulations?.categories)
      const catAbbrHeader = lang === 'ru' ? 'Кат.' : lang === 'kz' ? 'Сат.' : 'Cat.'
      const pMap = new Map(participants.map((p) => [p.id, p]))
      const hasRatings = participants.some((p) => p.rating !== undefined && p.rating !== null)

      if (hasRatings) {
        this.renderEditorialTable(
          {
            head: [
              [
                pdfT.rank,
                pdfT.name,
                catAbbrHeader,
                pdfT.ratingCol,
                rptT.playedCol,
                pdfT.points,
                pdfT.winsAbbr,
                pdfT.drawsAbbr,
                pdfT.lossesAbbr,
                rptT.byesCol,
                pdfT.bhCut1,
                pdfT.bh,
                pdfT.scorePctCol,
              ],
            ],
            body: overall.map((s) => {
              const p = pMap.get(s.participantId)
              const denom = s.played + s.byes
              const pct = denom > 0 ? `${Math.round((s.points / denom) * 100)}%` : '—'
              return [
                s.tiedRankLabel,
                s.fullName,
                fmtGenderAbbr(s.gender, lang),
                p?.rating !== undefined && p?.rating !== null ? String(p.rating) : '—',
                String(s.played),
                fmtDecimalScore(s.points, 1),
                String(s.wins),
                String(s.draws),
                String(s.losses),
                String(s.byes),
                fmtDecimalScore(s.buchholzCut1, 1),
                fmtDecimalScore(s.buchholz, 1),
                pct,
              ]
            }),
            columnStyles: {
              0: { cellWidth: 13.5, halign: 'center', fontStyle: 'bold' },
              1: { cellWidth: 42.1, halign: 'left' },
              2: { cellWidth: 10.0, halign: 'center' },
              3: { cellWidth: 12.0, halign: 'right' },
              4: { cellWidth: 9.0, halign: 'center' },
              5: { cellWidth: 12.0, halign: 'right', fontStyle: 'bold' },
              6: { cellWidth: 8.0, halign: 'center' },
              7: { cellWidth: 8.0, halign: 'center' },
              8: { cellWidth: 8.0, halign: 'center' },
              9: { cellWidth: 10.0, halign: 'center' },
              10: { cellWidth: 18.5, halign: 'right' },
              11: { cellWidth: 17.5, halign: 'right' },
              12: { cellWidth: 16.0, halign: 'right' },
            },
          },
          true
        )
      } else {
        this.renderEditorialTable(
          {
            head: [
              [
                pdfT.rank,
                pdfT.name,
                catAbbrHeader,
                rptT.playedCol,
                pdfT.points,
                pdfT.winsAbbr,
                pdfT.drawsAbbr,
                pdfT.lossesAbbr,
                rptT.byesCol,
                pdfT.bhCut1,
                pdfT.bh,
                pdfT.scorePctCol,
              ],
            ],
            body: overall.map((s) => {
              const denom = s.played + s.byes
              const pct = denom > 0 ? `${Math.round((s.points / denom) * 100)}%` : '—'
              return [
                s.tiedRankLabel,
                s.fullName,
                fmtGenderAbbr(s.gender, lang),
                String(s.played),
                fmtDecimalScore(s.points, 1),
                String(s.wins),
                String(s.draws),
                String(s.losses),
                String(s.byes),
                fmtDecimalScore(s.buchholzCut1, 1),
                fmtDecimalScore(s.buchholz, 1),
                pct,
              ]
            }),
            columnStyles: {
              0: { cellWidth: 13.5, halign: 'center', fontStyle: 'bold' },
              1: { cellWidth: 51.6, halign: 'left' },
              2: { cellWidth: 11.0, halign: 'center' },
              3: { cellWidth: 9.5, halign: 'center' },
              4: { cellWidth: 12.5, halign: 'right', fontStyle: 'bold' },
              5: { cellWidth: 8.5, halign: 'center' },
              6: { cellWidth: 8.5, halign: 'center' },
              7: { cellWidth: 8.5, halign: 'center' },
              8: { cellWidth: 11.5, halign: 'center' },
              9: { cellWidth: 18.5, halign: 'right' },
              10: { cellWidth: 17.5, halign: 'right' },
              11: { cellWidth: 13.5, halign: 'right' },
            },
          },
          true
        )
      }

      // Top 3 Podium & Tiebreak Audit Note
      this.drawSectionHeading(pdfT.podiumTitle, undefined, false)
      this.renderEditorialTable(
        {
          head: [[pdfT.rank, pdfT.name, pdfT.points, rptT.wdlCol, rptT.byesCol, pdfT.bhCut1, pdfT.bh]],
          body: overall.slice(0, 3).map((s) => [
            s.tiedRankLabel,
            s.fullName,
            fmtDecimalScore(s.points, 1),
            `${s.wins}-${s.draws}-${s.losses}`,
            String(s.byes),
            fmtDecimalScore(s.buchholzCut1, 1),
            fmtDecimalScore(s.buchholz, 1),
          ]),
          columnStyles: {
            0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 66.6, halign: 'left', fontStyle: 'bold' },
            2: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
            3: { cellWidth: 22, halign: 'center' },
            4: { cellWidth: 14, halign: 'center' },
            5: { cellWidth: 24, halign: 'right' },
            6: { cellWidth: 24, halign: 'right' },
          },
        },
        false
      )

      if (!bundle.categoriesVerified && tournament.regulations?.categories?.separateMenAndWomen) {
        this.doc.setFont(this.fonts.serif, 'bold')
        this.doc.setFontSize(8.4)
        this.doc.setTextColor(...this.scheme.accent)
        const catMsg = pdfT.categoriesVerificationBanner
          .replace('{n}', String(bundle.unspecifiedCount))
          .replace('{total}', String(overall.length))
        const lines = this.doc.splitTextToSize(catMsg, REF_A4.contentW)
        this.doc.text(lines, REF_A4.marginX, this.y)
        this.y += lines.length * 4.0 + 3.0
      }
      return
    }

    // Team Standings + Board Individual Standings
    const teamRows =
      tournament.format === 'swiss'
        ? calculateSwissTeamStandings(tournament, teams, players, 'all')
        : tournament.format === 'knockout'
          ? calculateKnockoutStandings(tournament, teams, players, 'all')
          : calculateTeamStandings(teams, players, tournament.rounds, tournament.rankingMode, 'all')

    this.renderEditorialTable(
      {
        head: [[pdfT.rank, pdfT.teamName, pdfT.points, pdfT.winsAbbr, pdfT.drawsAbbr, pdfT.lossesAbbr, pdfT.bhCut1, pdfT.bh]],
        body: teamRows.map((r) => [
          String(r.rank),
          r.teamName,
          fmtDecimalScore(r.points, 1),
          String(r.matchWins),
          String(r.matchDraws),
          String(r.matchLosses),
          fmtDecimalScore(r.buchholzCut1 ?? r.tbDesk, 1),
          fmtDecimalScore(r.buchholz ?? r.tbBlack, 1),
        ]),
        columnStyles: {
          0: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
          1: { cellWidth: 70.6, halign: 'left', fontStyle: 'bold' },
          2: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
          3: { cellWidth: 12, halign: 'center' },
          4: { cellWidth: 12, halign: 'center' },
          5: { cellWidth: 12, halign: 'center' },
          6: { cellWidth: 22.5, halign: 'right' },
          7: { cellWidth: 22.5, halign: 'right' },
        },
      },
      false
    )

    const indPlayers = calculateIndividualStandings(
      teams,
      players,
      tournament.rounds,
      Boolean(tournament.blackHandicapEnabled),
      tournament.blackHandicapValue ?? 0,
      'all'
    )
    if (indPlayers.length > 0) {
      this.drawSectionHeading(pdfT.playerBoardStandings, undefined, false)
      this.renderEditorialTable(
        {
          head: [[pdfT.rank, pdfT.name, pdfT.teamName, pdfT.board, pdfT.points, rptT.wdlCol, 'TB-Desk', 'TB-Black']],
          body: indPlayers.map((ps) => [
            String(ps.rank),
            ps.playerName,
            ps.teamName,
            String(ps.deskNumber),
            fmtDecimalScore(ps.totalPoints, 2).replace(/\.00$/, '.0'),
            `${ps.won}-${ps.drawn}-${ps.lost}`,
            fmtDecimalScore(ps.tbDesk, 2),
            fmtDecimalScore(ps.tbBlack, 2),
          ]),
          columnStyles: {
            0: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 46, halign: 'left' },
            2: { cellWidth: 40, halign: 'left' },
            3: { cellWidth: 12, halign: 'center' },
            4: { cellWidth: 16, halign: 'right', fontStyle: 'bold' },
            5: { cellWidth: 19.6, halign: 'center' },
            6: { cellWidth: 19, halign: 'right' },
            7: { cellWidth: 19, halign: 'right' },
          },
        },
        true
      )
    }
  }

  private renderCategoryStandingsPages(tournament: Tournament, participants: Participant[], lang: Language) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const rptT = dict.v3.reports
    const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
    const overallRankMap = new Map(overall.map((s) => [s.participantId, s.tiedRankLabel]))
    const bundle = splitCategoryStandings(overall, tournament.regulations?.categories)

    // Never add empty category pages or premature prize disclaimers when all genders are unverified
    if (bundle.men.length === 0 && bundle.women.length === 0) {
      return
    }

    const renderCategoryTable = (rows: typeof bundle.men) => {
      this.renderEditorialTable(
        {
          head: [
            [
              rptT.categoryRankCol,
              rptT.overallRankCol,
              pdfT.name,
              rptT.playedCol,
              pdfT.points,
              pdfT.winsAbbr,
              pdfT.drawsAbbr,
              pdfT.lossesAbbr,
              rptT.byesCol,
              pdfT.bhCut1,
              pdfT.bh,
            ],
          ],
          body: rows.map((s) => [
            s.tiedRankLabel,
            overallRankMap.get(s.participantId) || '—',
            s.fullName,
            String(s.played),
            fmtDecimalScore(s.points, 1),
            String(s.wins),
            String(s.draws),
            String(s.losses),
            String(s.byes),
            fmtDecimalScore(s.buchholzCut1, 1),
            fmtDecimalScore(s.buchholz, 1),
          ]),
          columnStyles: {
            0: { cellWidth: 16.0, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 15.0, halign: 'center' },
            2: { cellWidth: 53.1, halign: 'left' },
            3: { cellWidth: 9.5, halign: 'center' },
            4: { cellWidth: 13.0, halign: 'right', fontStyle: 'bold' },
            5: { cellWidth: 8.5, halign: 'center' },
            6: { cellWidth: 8.5, halign: 'center' },
            7: { cellWidth: 8.5, halign: 'center' },
            8: { cellWidth: 11.5, halign: 'center' },
            9: { cellWidth: 20.5, halign: 'right' },
            10: { cellWidth: 20.5, halign: 'right' },
          },
        },
        true
      )
    }

    const renderCategoryPrizeTable = (heading: string, rows: typeof bundle.men) => {
      const top3 = rows.slice(0, 3)
      if (top3.length === 0) return
      this.drawSectionHeading(heading, undefined, false)
      this.renderEditorialTable(
        {
          head: [[pdfT.rank, pdfT.name, pdfT.points, rptT.wdlCol, rptT.byesCol, pdfT.bhCut1, pdfT.bh]],
          body: top3.map((s) => [
            s.tiedRankLabel,
            s.fullName,
            fmtDecimalScore(s.points, 1),
            `${s.wins}-${s.draws}-${s.losses}`,
            String(s.byes),
            fmtDecimalScore(s.buchholzCut1, 1),
            fmtDecimalScore(s.buchholz, 1),
          ]),
          columnStyles: {
            0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 66.6, halign: 'left', fontStyle: 'bold' },
            2: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
            3: { cellWidth: 22, halign: 'center' },
            4: { cellWidth: 14, halign: 'center' },
            5: { cellWidth: 24, halign: 'right' },
            6: { cellWidth: 24, halign: 'right' },
          },
        },
        false
      )
    }

    if (bundle.men.length > 0) {
      this.startEditorialPage(
        pdfT.menCategory,
        `${pdfT.categoryStandingsSection} • ${pdfT.prizePositions}: 1–3 (${bundle.men.length})`
      )
      renderCategoryTable(bundle.men)
      renderCategoryPrizeTable(rptT.menPrizesTitle, bundle.men)
    }

    if (bundle.women.length > 0) {
      this.startEditorialPage(
        pdfT.womenCategory,
        `${pdfT.categoryStandingsSection} (${bundle.women.length})`
      )
      if (bundle.femalePrizesStatus === 'not_awarded') {
        this.doc.setFont(this.fonts.serif, 'bold')
        this.doc.setFontSize(8.8)
        this.doc.setTextColor(...this.scheme.accent)
        const noticeLines = this.doc.splitTextToSize(pdfT.femalePrizesOmitted, REF_A4.contentW)
        this.doc.text(noticeLines, REF_A4.marginX, this.y)
        this.y += noticeLines.length * 4.2 + 3.5
      } else if (bundle.femalePrizesStatus === 'unverified') {
        this.doc.setFont(this.fonts.serif, 'bold')
        this.doc.setFontSize(8.8)
        this.doc.setTextColor(...this.scheme.accent)
        const noticeLines = this.doc.splitTextToSize(pdfT.femalePrizesUnverified, REF_A4.contentW)
        this.doc.text(noticeLines, REF_A4.marginX, this.y)
        this.y += noticeLines.length * 4.2 + 3.5
      }
      renderCategoryTable(bundle.women)
      if (bundle.femalePrizesStatus === 'awarded') {
        renderCategoryPrizeTable(rptT.womenPrizesTitle, bundle.women)
      }
    }
  }

  private renderStatisticsPage(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    sortedRounds: Round[],
    lang: Language
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const rptT = dict.v3.reports
    const analytics = computeTournamentAnalytics(tournament, participants, teams, players)

    this.startEditorialPage(pdfT.statisticsSection, pdfT.statsSubtitle)

    const pct = (part: number, total: number) =>
      total > 0 ? `${part} (${Math.round((part / total) * 100)}%)` : '0'
    const unspecCount = participants.filter((p) => p.gender === 'unspecified' || p.gender === 'other').length
    const participantBreakdown =
      unspecCount > 0
        ? `${analytics.registeredParticipants} (${dict.v3.participants.genderMale}: ${analytics.menCount}; ${dict.v3.participants.genderFemale}: ${analytics.womenCount}; ${dict.v3.participants.genderUnspecified}: ${unspecCount})`
        : `${analytics.registeredParticipants} (${dict.v3.participants.genderMale}: ${analytics.menCount}; ${dict.v3.participants.genderFemale}: ${analytics.womenCount})`

    const summaryRows: string[][] = [
      [
        tournament.tournamentType === 'individual' ? pdfT.participantsCount : pdfT.teamsCount,
        tournament.tournamentType === 'individual' ? participantBreakdown : String(teams.length),
      ],
      [pdfT.rounds, `${countCompletedRounds(sortedRounds)} / ${tournament.swiss?.rounds || sortedRounds.length}`],
      [rptT.playedOtb, String(analytics.playedGames)],
      [pdfT.completedGames, `${analytics.completedGames} (${analytics.completionRatePct}%)`],
      [pdfT.whiteWins, pct(analytics.whiteWins, analytics.playedGames)],
      [pdfT.blackWins, pct(analytics.blackWins, analytics.playedGames)],
      [pdfT.draws, pct(analytics.draws, analytics.playedGames)],
      [rptT.forfeitsBreakdown, `${analytics.forfeits} (${analytics.forfeitWins} / ${analytics.doubleForfeits})`],
      [rptT.byesAwarded, String(analytics.byes)],
      [rptT.unplayedBoards, String(analytics.unplayedGames)],
      [pdfT.withdrawals, String(analytics.withdrawals)],
      [rptT.repeatEncountersCheck, String(analytics.repeatEncounters)],
    ]

    this.renderKeyValuePassportTable(
      summaryRows,
      {
        0: { cellWidth: 96.0 },
        1: { cellWidth: 88.6, halign: 'right' },
      },
      [[pdfT.metricCol, pdfT.valueCol]]
    )

    const fmtRndStatus = (rnd: Round | undefined) => {
      if (!rnd) return '—'
      const isDone =
        rnd.status === 'completed' ||
        rnd.isLocked ||
        (rnd.matches.length > 0 &&
          rnd.matches.every((m) => m.awayTeamId === null || m.games.every((g) => g.result !== null && g.result !== 'DISPUTED')))
      if (isDone) return lang === 'ru' ? 'Завершён' : lang === 'kz' ? 'Аяқталды' : 'Completed'
      if (rnd.status === 'published' || rnd.status === 'in_progress') {
        return lang === 'ru' ? 'Идёт' : lang === 'kz' ? 'Жүруде' : 'Active'
      }
      return rnd.status || '—'
    }

    if (analytics.resultsByRound.length > 0) {
      this.renderEditorialTable(
        {
          head: [
            [
              pdfT.roundTitle,
              pdfT.statusCol,
              rptT.playedCol,
              `${pdfT.winsAbbr} (1-0)`,
              `${pdfT.winsAbbr} (0-1)`,
              pdfT.drawsAbbr,
              rptT.byesCol,
              lang === 'ru' ? 'Техн.' : lang === 'kz' ? 'Техн.' : pdfT.forfeits,
            ],
          ],
          body: analytics.resultsByRound.map((rb) => {
            const rnd = sortedRounds.find((r) => r.roundNumber === rb.roundNumber)
            return [
              String(rb.roundNumber),
              fmtRndStatus(rnd),
              String(rb.totalGames),
              String(rb.whiteWins),
              String(rb.blackWins),
              String(rb.draws),
              String(rb.byes),
              String(rb.forfeits),
            ]
          }),
          columnStyles: {
            0: { cellWidth: 18.0, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 32.0, halign: 'center' },
            2: { cellWidth: 26.0, halign: 'center' },
            3: { cellWidth: 22.0, halign: 'center' },
            4: { cellWidth: 22.0, halign: 'center' },
            5: { cellWidth: 20.0, halign: 'center' },
            6: { cellWidth: 20.0, halign: 'center' },
            7: { cellWidth: 24.6, halign: 'center' },
          },
        },
        true
      )
    }

    if (analytics.repeatEncounters > 0) {
      this.doc.setFont(this.fonts.serif, 'bold')
      this.doc.setFontSize(8.5)
      this.doc.setTextColor(...this.scheme.accent)
      const msg = `${pdfT.repeatPairingsWarning} ${analytics.repeatEncounters}`
      this.doc.text(msg, REF_A4.marginX, this.y)
      this.y += 5
    }
  }

  private renderDedicatedRoundPages(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    sortedRounds: Round[],
    lang: Language
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const isInd = tournament.tournamentType === 'individual'

    if (sortedRounds.length === 0) {
      this.startEditorialPage(pdfT.protocolsSection, pdfT.noGamesYet)
      return
    }

    const pMap = new Map(participants.map((p) => [p.id, p]))
    const tMap = new Map(teams.map((tm) => [tm.id, tm]))
    const plMap = new Map(players.map((pl) => [pl.id, pl]))

    // Precompute authoritative cumulative points after each round for rich round tables
    const roundPointsMaps: Array<Map<string, number>> = sortedRounds.map((_, rIdx) => {
      const prefixRounds = sortedRounds.slice(0, rIdx + 1)
      if (isInd) {
        const rows = calculateIndividualTournamentStandings({ ...tournament, rounds: prefixRounds }, participants, 'all')
        return new Map(rows.map((r) => [r.participantId, r.points]))
      }
      const tRows =
        tournament.format === 'swiss'
          ? calculateSwissTeamStandings({ ...tournament, rounds: prefixRounds }, teams, players, 'all')
          : tournament.format === 'knockout'
            ? calculateKnockoutStandings({ ...tournament, rounds: prefixRounds }, teams, players, 'all')
            : calculateTeamStandings(teams, players, prefixRounds, tournament.rankingMode, 'all')
      return new Map(tRows.map((r) => [r.teamId, r.points]))
    })

    for (let rIdx = 0; rIdx < sortedRounds.length; rIdx++) {
      const round = sortedRounds[rIdx]
      const scoreAfterRound = roundPointsMaps[rIdx]

      let whiteW = 0
      let blackW = 0
      let draws = 0
      let byes = 0
      for (const m of round.matches) {
        if (m.awayTeamId === null) {
          byes++
          continue
        }
        for (const g of m.games) {
          if (g.result === '1-0') whiteW++
          else if (g.result === '0-1') blackW++
          else if (g.result === '0.5-0.5') draws++
          else if (g.result === 'BYE') byes++
        }
      }

      const subtitlePairsLabel = lang === 'ru' ? 'Пар' : lang === 'kz' ? 'Жұп' : 'Pairings'
      const subtitleByeLabel = lang === 'ru' ? 'БАЙ' : 'BYE'
      const sortedMatches = [...round.matches].sort(
        (a, b) => (a.boardNumber ?? Number.MAX_SAFE_INTEGER) - (b.boardNumber ?? Number.MAX_SAFE_INTEGER)
      )
      const subtitle = `${pdfT.roundProtocolSubtitle} (${subtitlePairsLabel}: ${sortedMatches.length} • 1-0: ${whiteW} • 0-1: ${blackW} • 1/2: ${draws}${byes > 0 ? ` • ${subtitleByeLabel}: ${byes}` : ''})`
      this.startEditorialPage(`${pdfT.roundProtocolPrefix} ${round.roundNumber}`, subtitle)

      if (sortedMatches.length === 0) {
        this.doc.setFont(this.fonts.serif, 'normal')
        this.doc.setFontSize(9.5)
        this.doc.setTextColor(...this.scheme.slate)
        this.doc.text(pdfT.noGamesYet, REF_A4.marginX, this.y + 4)
        continue
      }

      if (isInd) {
        const rows = sortedMatches.map((m, idx) => {
          const board = String(m.boardNumber ?? idx + 1)
          const white = pMap.get(m.homeTeamId)
          const black = m.awayTeamId ? pMap.get(m.awayTeamId) : undefined
          const wName = white ? (white.rating ? `${white.fullName} (${white.rating})` : white.fullName) : m.homeTeamId
          const bName =
            m.awayTeamId === null
              ? dict.v3.rounds.bye
              : black
                ? black.rating
                  ? `${black.fullName} (${black.rating})`
                  : black.fullName
                : m.awayTeamId
          const wPts = scoreAfterRound.get(m.homeTeamId)
          const bPts = m.awayTeamId ? scoreAfterRound.get(m.awayTeamId) : undefined
          const res = fmtGameResultLabel(m.games[0]?.result, m.awayTeamId === null, lang)
          return [
            board,
            wName,
            wPts !== undefined ? fmtDecimalScore(wPts, 1) : '—',
            bName,
            bPts !== undefined ? fmtDecimalScore(bPts, 1) : '—',
            res,
          ]
        })

        this.renderEditorialTable(
          {
            head: [[pdfT.board, pdfT.white, pdfT.points, pdfT.black, pdfT.points, pdfT.result]],
            body: rows,
            columnStyles: {
              0: { cellWidth: 14.0, halign: 'center', fontStyle: 'bold' },
              1: { cellWidth: 62.0, halign: 'left' },
              2: { cellWidth: 13.0, halign: 'right' },
              3: { cellWidth: 62.0, halign: 'left' },
              4: { cellWidth: 13.0, halign: 'right' },
              5: { cellWidth: 20.6, halign: 'center', fontStyle: 'bold' },
            },
          },
          rows.length > 24
        )
      } else {
        const matchRows = sortedMatches.map((m, idx) => {
          const board = String(m.boardNumber ?? idx + 1)
          const hName = tMap.get(m.homeTeamId)?.name || m.homeTeamId
          const aName = m.awayTeamId ? tMap.get(m.awayTeamId)?.name || m.awayTeamId : dict.v3.rounds.bye
          const score = calculateMatchScore(m, players)
          const res = m.awayTeamId === null ? dict.v3.rounds.bye : `${score.home} : ${score.away}`
          const hPts = scoreAfterRound.get(m.homeTeamId)
          const aPts = m.awayTeamId ? scoreAfterRound.get(m.awayTeamId) : undefined
          return [
            board,
            hName,
            hPts !== undefined ? fmtDecimalScore(hPts, 1) : '—',
            aName,
            aPts !== undefined ? fmtDecimalScore(aPts, 1) : '—',
            res,
          ]
        })

        this.renderEditorialTable(
          {
            head: [[pdfT.board, pdfT.white, pdfT.points, pdfT.black, pdfT.points, pdfT.result]],
            body: matchRows,
            columnStyles: {
              0: { cellWidth: 14.0, halign: 'center', fontStyle: 'bold' },
              1: { cellWidth: 60.0, halign: 'left', fontStyle: 'bold' },
              2: { cellWidth: 13.0, halign: 'right' },
              3: { cellWidth: 60.0, halign: 'left', fontStyle: 'bold' },
              4: { cellWidth: 13.0, halign: 'right' },
              5: { cellWidth: 24.6, halign: 'center', fontStyle: 'bold' },
            },
          },
          true
        )

        // Detailed Individual Desk Games on the same dedicated Round page
        const deskRows: string[][] = []
        sortedMatches.forEach((m, mIdx) => {
          const mb = String(m.boardNumber ?? mIdx + 1)
          m.games.forEach((g) => {
            const wPl = g.whitePlayerId ? plMap.get(g.whitePlayerId)?.name || g.whitePlayerId : dict.v3.rounds.bye
            const bPl = g.blackPlayerId ? plMap.get(g.blackPlayerId)?.name || g.blackPlayerId : dict.v3.rounds.bye
            deskRows.push([
              mb,
              String(g.deskNumber),
              wPl,
              bPl,
              fmtGameResultLabel(g.result, m.awayTeamId === null || g.result === 'BYE', lang),
            ])
          })
        })
        if (deskRows.length > 0) {
          this.renderEditorialTable(
            {
              head: [[pdfT.teamName, pdfT.board, pdfT.white, pdfT.black, pdfT.result]],
              body: deskRows,
              columnStyles: {
                0: { cellWidth: 18.0, halign: 'center', fontStyle: 'bold' },
                1: { cellWidth: 14.0, halign: 'center' },
                2: { cellWidth: 64.0, halign: 'left' },
                3: { cellWidth: 64.0, halign: 'left' },
                4: { cellWidth: 24.6, halign: 'center', fontStyle: 'bold' },
              },
            },
            true
          )
        }
      }
    }
  }

  private renderApprovalPage(tournament: Tournament, lang: Language) {
    const pdfT = getTranslationsForLanguage(lang).v3.pdf
    this.startEditorialPage(pdfT.approvalTitle, pdfT.approvalSubtitle)

    this.doc.setFont(this.fonts.serif, 'normal')
    this.doc.setFontSize(10.5)
    this.doc.setTextColor(...this.scheme.ink)
    const clauseLines = this.doc.splitTextToSize(pdfT.approvalClause, REF_A4.contentW)
    this.doc.text(clauseLines, REF_A4.marginX, this.y)
    this.y += clauseLines.length * 4.6 + 4.5

    this.doc.setFont(this.fonts.serif, 'normal')
    this.doc.setFontSize(9.2)
    this.doc.setTextColor(...this.scheme.slate)
    const discLines = this.doc.splitTextToSize(pdfT.approvalDisclaimer, REF_A4.contentW)
    this.doc.text(discLines, REF_A4.marginX, this.y)
    this.y += discLines.length * 4.2 + 12

    // Official horizontal signature lines matching Reference Page 17
    const rows: Array<{ label: string; name: string }> = [
      { label: pdfT.chiefArbiter, name: tournament.arbiter || '________________________' },
      { label: pdfT.organizer, name: tournament.organization || pdfT.universityHeader },
      { label: pdfT.approvalDate, name: '________________________' },
    ]

    for (const r of rows) {
      this.doc.setFont(this.fonts.serif, 'bold')
      this.doc.setFontSize(10.0)
      this.doc.setTextColor(...this.scheme.ink)
      const labelLines = this.doc.splitTextToSize(r.label, 70)
      this.doc.text(labelLines, REF_A4.marginX + 2.5, this.y)

      this.doc.setDrawColor(...this.scheme.slate)
      this.doc.setLineWidth(0.21)
      this.doc.line(88.0, this.y, 130.0, this.y)

      this.doc.setFont(this.fonts.serif, 'normal')
      this.doc.setFontSize(9.5)
      this.doc.setTextColor(...this.scheme.slate)
      const nameLines = this.doc.splitTextToSize(`/${r.name}/`, 63.0)
      this.doc.text(nameLines, 133.5, this.y)

      const maxLines = Math.max(labelLines.length, nameLines.length)
      this.y += Math.max(14, maxLines * 4.5 + 9)
    }

    this.y += 4
    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(10.0)
    this.doc.setTextColor(...this.scheme.accent)
    const locDate = [tournament.venue, tournament.date].filter(Boolean).join('  •  ')
    if (locDate) {
      this.doc.text(locDate, REF_A4.marginX, this.y)
    }
  }

  // ==========================================================================
  // PRINTABLE ONE-PAGE A4 ROUND PAIRING SHEET (matches Editorial Theme)
  // ==========================================================================

  private buildOnePageRoundSheet(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    roundIndex: number,
    lang: Language,
    brandTitle: string,
    logoDataUrl?: string | null
  ) {
    const dict = getTranslationsForLanguage(lang)
    const pdfT = dict.v3.pdf
    const round: Round | undefined = tournament.rounds[roundIndex] ?? tournament.rounds[tournament.rounds.length - 1]

    const logoDim = drawScaledLogo(this.doc, logoDataUrl, REF_A4.marginX, 12, 11, 20)
    const hx = logoDim.width > 0 ? REF_A4.marginX + logoDim.width + 4 : REF_A4.marginX

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(...this.scheme.accent)
    this.doc.text(brandTitle, hx, 16)

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(13.5)
    this.doc.setTextColor(...this.scheme.ink)
    const roundTitle = round ? `${pdfT.pairingSheetTitle} — ${pdfT.roundTitle} ${round.roundNumber}` : pdfT.pairingSheetTitle
    this.doc.text(roundTitle, hx, 21.5)

    this.doc.setFont(this.fonts.serif, 'normal')
    this.doc.setFontSize(8.5)
    this.doc.setTextColor(...this.scheme.slate)
    this.doc.text(`${tournament.name}   •   ${tournament.date || ''}`, REF_A4.marginX, 28.5)

    this.doc.setDrawColor(...this.scheme.accentRule)
    this.doc.setLineWidth(0.32)
    this.doc.line(REF_A4.marginX, 31.2, REF_A4.width - REF_A4.marginX, 31.2)
    this.y = 34

    if (!round || round.matches.length === 0) {
      this.doc.setFontSize(10)
      this.doc.text(pdfT.noGamesYet, REF_A4.marginX, this.y + 6)
      return
    }

    const isInd = tournament.tournamentType === 'individual'
    const pMap = new Map(participants.map((p) => [p.id, p.fullName]))
    const tMap = new Map(teams.map((tm) => [tm.id, tm.name]))

    const rows = round.matches.map((m, idx) => {
      const board = String(m.boardNumber ?? idx + 1)
      const whiteName = isInd ? pMap.get(m.homeTeamId) || m.homeTeamId : tMap.get(m.homeTeamId) || m.homeTeamId
      const blackName =
        m.awayTeamId === null
          ? dict.v3.rounds.bye
          : isInd
            ? pMap.get(m.awayTeamId) || m.awayTeamId
            : tMap.get(m.awayTeamId) || m.awayTeamId

      return [board, whiteName, blackName, m.awayTeamId === null ? dict.v3.rounds.byePoint : '_____ : _____']
    })

    // Dynamically fit ANY pairing table size cleanly on ONE A4 sheet
    const availableHeightMm = 210
    const rowBudgetMm = availableHeightMm / Math.max(1, rows.length + 1)
    const fontSize = Math.max(6.2, Math.min(9.0, rowBudgetMm * 0.56))
    const cellPadding = Math.max(0.75, Math.min(2.2, rowBudgetMm * 0.15))

    autoTable(this.doc, {
      startY: this.y,
      margin: { left: REF_A4.marginX, right: REF_A4.marginX, top: REF_A4.bodyTopY, bottom: 26 },
      tableWidth: REF_A4.contentW,
      pageBreak: 'avoid',
      rowPageBreak: 'avoid',
      head: [[pdfT.board, pdfT.white, pdfT.black, pdfT.result]],
      body: rows,
      styles: {
        font: this.fonts.serif,
        fontSize,
        cellPadding,
        textColor: this.scheme.ink,
        lineColor: this.scheme.border,
        lineWidth: 0.15,
        overflow: 'ellipsize',
      },
      headStyles: {
        font: this.fonts.serif,
        fontStyle: 'bold',
        fontSize: Math.min(8.8, fontSize + 0.5),
        fillColor: this.scheme.accentRule,
        textColor: this.scheme.white,
        halign: 'center',
      },
      alternateRowStyles: {
        fillColor: this.scheme.iceRow,
      },
      columnStyles: {
        0: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 66.3 },
        2: { cellWidth: 66.3 },
        3: { cellWidth: 34, halign: 'center' },
      },
    })

    const tableEndY = this.doc.lastAutoTable?.finalY ?? 240
    const notesY = Math.min(tableEndY + 5.5, REF_A4.height - 30)
    this.doc.setDrawColor(...this.scheme.border)
    this.doc.rect(REF_A4.marginX, notesY, REF_A4.contentW, 13.5)
    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(8.0)
    this.doc.setTextColor(...this.scheme.slate)
    this.doc.text(`${pdfT.volunteerNotes}:`, REF_A4.marginX + 3, notesY + 5)
  }

  // ==========================================================================
  // PRINTABLE FINAL STANDINGS SHEET
  // ==========================================================================

  private buildFinalStandingsSheet(
    tournament: Tournament,
    participants: Participant[],
    teams: Team[],
    players: Player[],
    lang: Language,
    brandTitle: string,
    narxozLogo?: string | null,
    curiusLogo?: string | null
  ) {
    const pdfT = getTranslationsForLanguage(lang).v3.pdf
    const primaryLogo = resolveBrandingTemplate(tournament) === 'narxoz' ? narxozLogo : curiusLogo
    const logoDim = drawScaledLogo(this.doc, primaryLogo, REF_A4.marginX, 13, 12, 22)
    const hx = logoDim.width > 0 ? REF_A4.marginX + logoDim.width + 4 : REF_A4.marginX

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(8.8)
    this.doc.setTextColor(...this.scheme.accent)
    this.doc.text(brandTitle, hx, 17.5)

    this.doc.setFont(this.fonts.serif, 'bold')
    this.doc.setFontSize(14.5)
    this.doc.setTextColor(...this.scheme.ink)
    this.doc.text(`${pdfT.standingsSheetTitle}: ${tournament.name}`, hx, 23.8)
    this.doc.setDrawColor(...this.scheme.accentRule)
    this.doc.setLineWidth(0.32)
    this.doc.line(REF_A4.marginX, 29.0, REF_A4.width - REF_A4.marginX, 29.0)
    this.y = 33.5

    if (tournament.tournamentType === 'individual') {
      const overall = calculateIndividualTournamentStandings(tournament, participants, 'all')
      const rptT = getTranslationsForLanguage(lang).v3.reports
      this.renderEditorialTable(
        {
          head: [[pdfT.rank, pdfT.name, pdfT.category, pdfT.points, rptT.wdlCol, pdfT.bhCut1, pdfT.bh]],
          body: overall.map((s) => [
            s.tiedRankLabel,
            s.fullName,
            fmtGenderLabel(s.gender, lang),
            fmtDecimalScore(s.points, 1),
            `${s.wins}-${s.draws}-${s.losses}`,
            fmtDecimalScore(s.buchholzCut1, 1),
            fmtDecimalScore(s.buchholz, 1),
          ]),
          columnStyles: {
            0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 66.6 },
            2: { cellWidth: 24, halign: 'center' },
            3: { cellWidth: 16, halign: 'right', fontStyle: 'bold' },
            4: { cellWidth: 18, halign: 'center' },
            5: { cellWidth: 22, halign: 'right' },
            6: { cellWidth: 22, halign: 'right' },
          },
        },
        true
      )
    } else {
      const teamRows =
        tournament.format === 'swiss'
          ? calculateSwissTeamStandings(tournament, teams, players, 'all')
          : tournament.format === 'knockout'
            ? calculateKnockoutStandings(tournament, teams, players, 'all')
            : calculateTeamStandings(teams, players, tournament.rounds, tournament.rankingMode, 'all')

      this.renderEditorialTable(
        {
          head: [[pdfT.rank, pdfT.teamName, pdfT.points, pdfT.winsAbbr, pdfT.drawsAbbr, pdfT.lossesAbbr, pdfT.bhCut1, pdfT.bh]],
          body: teamRows.map((r) => [
            String(r.rank),
            r.teamName,
            fmtDecimalScore(r.points, 1),
            String(r.matchWins),
            String(r.matchDraws),
            String(r.matchLosses),
            fmtDecimalScore(r.buchholzCut1 ?? r.tbDesk, 1),
            fmtDecimalScore(r.buchholz ?? r.tbBlack, 1),
          ]),
          columnStyles: {
            0: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 70.6 },
            2: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
            3: { cellWidth: 12, halign: 'center' },
            4: { cellWidth: 12, halign: 'center' },
            5: { cellWidth: 12, halign: 'center' },
            6: { cellWidth: 22.5, halign: 'right' },
            7: { cellWidth: 22.5, halign: 'right' },
          },
        },
        false
      )
    }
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
  const [narxozLogoDataUrl, curiusLogoDataUrl] = await Promise.all([
    loadBrandingLogoDataUrl('/narxoz.png', options.narxozLogoDataUrl),
    loadBrandingLogoDataUrl('/newlogo.png', options.curiusLogoDataUrl),
  ])

  return buildV3ReportSync(kind, tournament, participants, teams, players, {
    ...options,
    narxozLogoDataUrl,
    curiusLogoDataUrl,
  })
}
