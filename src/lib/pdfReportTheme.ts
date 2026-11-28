import type { jsPDF } from 'jspdf'
import type { GameResult, GenderCategory, Round, ScheduleEvent, Tournament, TournamentFormat, TournamentRegulations } from '../types'
import { getTranslationsForLanguage, type Language } from '../i18n'
import { fontData } from './fonts'

/**
 * Reference PDF A4 Geometry (210 x 297 mm, 12.7 mm = 0.5 in margins, 184.6 mm content width).
 */
export const REF_A4 = {
  width: 210,
  height: 297,
  marginX: 12.7,
  contentW: 184.6,
  headerY: 8.5,
  headerRuleY: 11.3,
  titleY: 20.1,
  subtitleY: 28.0,
  firstTableY: 37.4,
  bodyTopY: 18,
  footerRuleY: 286.8,
  footerTextY: 292.4,
  bottomMargin: 16.5,
} as const

export interface PdfColorScheme {
  accent: [number, number, number]
  accentRule: [number, number, number]
  labelBg: [number, number, number]
  labelFg: [number, number, number]
  ink: [number, number, number]
  slate: [number, number, number]
  muted: [number, number, number]
  border: [number, number, number]
  iceRow: [number, number, number]
  white: [number, number, number]
}

/**
 * Exact RGB palette extracted from Narxoz_Chess_Tournament_Official_Report_2026.pdf
 * plus an editorial Sapphire variant when generating standalone Curius reports.
 */
export function getPdfColorScheme(variant: 'narxoz' | 'curius'): PdfColorScheme {
  if (variant === 'curius') {
    return {
      accent: [30, 64, 175],
      accentRule: [37, 99, 235],
      labelBg: [239, 246, 255],
      labelFg: [30, 64, 175],
      ink: [16, 24, 44],
      slate: [83, 101, 125],
      muted: [122, 138, 160],
      border: [201, 212, 222],
      iceRow: [242, 245, 250],
      white: [255, 255, 255],
    }
  }
  return {
    accent: [165, 30, 55],
    accentRule: [166, 31, 56],
    labelBg: [255, 242, 242],
    labelFg: [165, 30, 55],
    ink: [16, 24, 44],
    slate: [83, 101, 125],
    muted: [122, 138, 160],
    border: [201, 212, 222],
    iceRow: [242, 245, 250],
    white: [255, 255, 255],
  }
}

export function registerEditorialFonts(doc: jsPDF): { sans: string; serif: string } {
  try {
    for (const f of fontData) {
      const fileName = `${f.name}-${f.style}.ttf`
      doc.addFileToVFS(fileName, f.base64)
      doc.addFont(fileName, f.name, f.style)
    }
    doc.setFont('DejaVuSerif', 'normal')
    return { sans: 'DejaVuSans', serif: 'DejaVuSerif' }
  } catch {
    doc.setFont('helvetica', 'normal')
    return { sans: 'helvetica', serif: 'helvetica' }
  }
}

export function drawScaledLogo(
  doc: jsPDF,
  dataUrl: string | null | undefined,
  x: number,
  y: number,
  maxH: number,
  maxW?: number
): { width: number; height: number } {
  if (!dataUrl) return { width: 0, height: 0 }
  try {
    const props = doc.getImageProperties(dataUrl)
    const ratio = props.width && props.height ? props.width / props.height : 1
    let h = maxH
    let w = h * ratio
    if (maxW && w > maxW) {
      w = maxW
      h = w / ratio
    }
    doc.addImage(dataUrl, 'PNG', x, y, w, h)
    return { width: w, height: h }
  } catch {
    return { width: 0, height: 0 }
  }
}

export function fmtFormatLabel(format: TournamentFormat, lang: Language): string {
  const map: Record<Language, Record<TournamentFormat, string>> = {
    en: {
      swiss: 'Swiss System',
      round_robin: 'Round Robin',
      knockout: 'Knockout System',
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

export function fmtTiebreakLabel(tb: string, lang: Language): string {
  const dict: Record<Language, Record<string, string>> = {
    en: {
      buchholz_cut1: 'Buchholz Cut-1 (excluding lowest score)',
      buchholz: 'Full Buchholz',
      wins: 'Number of Victories',
      direct_encounter: 'Direct Encounter (if played)',
      drawing_of_lots: 'Drawing of Lots',
      median_buchholz: 'Median Buchholz',
      sonneborn_berger: 'Sonneborn-Berger',
      cumulative: 'Cumulative',
    },
    ru: {
      buchholz_cut1: 'Усечённый коэффициент Бухгольца (без худшего результата)',
      buchholz: 'Полный коэффициент Бухгольца',
      wins: 'Количество побед',
      direct_encounter: 'Результат личной встречи (если состоялась)',
      drawing_of_lots: 'Жребий',
      median_buchholz: 'Медианный Бухгольц',
      sonneborn_berger: 'Коэффициент Зоннеборна-Бергера',
      cumulative: 'Прогрессивный коэффициент',
    },
    kz: {
      buchholz_cut1: 'Қысқартылған Бухгольц (ең төменгі нәтижесіз)',
      buchholz: 'Толық Бухгольц коэффициенті',
      wins: 'Жеңіс саны',
      direct_encounter: 'Жеке кездесу нәтижесі (ойналса)',
      drawing_of_lots: 'Жеребе',
      median_buchholz: 'Медианалық Бухгольц',
      sonneborn_berger: 'Зоннеборн-Бергер коэффициенті',
      cumulative: 'Прогрессивті коэффициент',
    },
  }
  return dict[lang][tb] || tb
}

export function fmtGenderLabel(g: GenderCategory, lang: Language): string {
  const dict = getTranslationsForLanguage(lang).v3.participants
  if (g === 'male') return dict.genderMale
  if (g === 'female') return dict.genderFemale
  if (g === 'other') return dict.genderOther
  return dict.genderUnspecified
}

export function fmtGenderAbbr(g: GenderCategory, lang: Language): string {
  if (g === 'male') return lang === 'ru' ? 'М' : lang === 'kz' ? 'Е' : 'M'
  if (g === 'female') return lang === 'ru' ? 'Ж' : lang === 'kz' ? 'Ә' : 'W'
  return '—'
}

export function fmtGameResultLabel(res: GameResult | null | undefined, isBye: boolean, lang: Language): string {
  const r = getTranslationsForLanguage(lang).v3.rounds
  if (isBye || res === 'BYE') return r.byePoint
  if (!res) return '—'
  if (res === '0.5-0.5') return '1/2-1/2'
  if (res === 'UNPLAYED') return r.unplayed
  if (res === 'DISPUTED') return r.disputed
  return res
}

export function fmtDecimalScore(n: number, decimals = 1): string {
  if (!Number.isFinite(n)) return '—'
  return n.toFixed(decimals)
}

export function fmtReportDate(d: Date, lang: Language): string {
  const locale = lang === 'ru' ? 'ru-RU' : lang === 'kz' ? 'kk-KZ' : 'en-US'
  try {
    return d.toLocaleDateString(locale, { year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch {
    return d.toISOString().split('T')[0]
  }
}

export function isTournamentFinalized(tournament: Tournament): boolean {
  if (tournament.status === 'completed') return true
  if (tournament.rounds.length === 0) return false
  return tournament.rounds.every((r) =>
    r.matches.every((m) => m.awayTeamId === null || m.games.every((g) => g.result !== null && g.result !== 'DISPUTED'))
  )
}

export function countCompletedRounds(sortedRounds: Round[]): number {
  return sortedRounds.filter(
    (r) =>
      r.status === 'completed' ||
      r.isLocked ||
      (r.matches.length > 0 &&
        r.matches.every(
          (m) => m.awayTeamId === null || m.games.every((g) => g.result !== null && g.result !== 'DISPUTED')
        ))
  ).length
}

export function fmtRulesStandardLabel(rulesStandard: string | undefined, lang: Language): string {
  if (!rulesStandard) return ''
  const norm = rulesStandard.toLowerCase()
  const pdfT = getTranslationsForLanguage(lang).v3.pdf
  if (norm.includes('rapid') || norm.includes('рапид')) return pdfT.rapidRulesLabel
  if (norm.includes('blitz') || norm.includes('блиц')) return pdfT.blitzRulesLabel
  if (norm.includes('standard') || norm.includes('classic') || norm.includes('класс')) {
    return lang === 'ru'
      ? 'Классические правила ФИДЕ'
      : lang === 'kz'
        ? 'ФИДЕ классикалық ережелері'
        : 'FIDE Standard Rules'
  }
  return rulesStandard
}

export function fmtTimeControlLabel(
  tc: TournamentRegulations['timeControl'] | undefined,
  lang: Language,
  includeRules = true
): string {
  if (!tc) return '—'
  const pdfT = getTranslationsForLanguage(lang).v3.pdf
  const notation = `${tc.initialMinutes}+${tc.incrementSeconds}`
  let base: string
  if (
    tc.initialMinutes === 10 &&
    tc.incrementSeconds === 0 &&
    (!tc.label || /^10\s+minutes?\s+per\s+player/i.test(tc.label))
  ) {
    base = pdfT.timeControlTenZero
  } else if (tc.label && !/^\d+\s+minutes?\s+per\s+player/i.test(tc.label)) {
    base = tc.label
  } else if (lang === 'ru') {
    base = `${notation} (${tc.initialMinutes} мин. + ${tc.incrementSeconds} сек./ход)`
  } else if (lang === 'kz') {
    base = `${notation} (${tc.initialMinutes} мин. + ${tc.incrementSeconds} сек./жүріс)`
  } else {
    base = tc.label || notation
  }

  const rules = includeRules && tc.rulesStandard ? fmtRulesStandardLabel(tc.rulesStandard, lang) : ''
  return rules ? `${base} • ${rules}` : base
}

export function fmtScheduleEventText(ev: ScheduleEvent, lang: Language): string {
  if (lang === 'en') {
    return ev.description ? `${ev.title} (${ev.description})` : ev.title
  }

  const titleLower = ev.title.toLowerCase().trim()
  const descLower = (ev.description || '').toLowerCase()

  if (ev.id === 'opening-ceremony' || titleLower === 'opening ceremony' || titleLower === 'opening ceremony & technical check') {
    return lang === 'ru'
      ? 'Торжественное открытие (официальная церемония открытия в библиотеке Нархоз, 2-й этаж)'
      : 'Ашылу салтанаты (Нархоз кітапханасындағы ресми ашылу рәсімі, 2-қабат)'
  }

  if (ev.id === 'rounds-1-7' || /^rounds\s+1[–-]7$/i.test(ev.title.trim())) {
    const isBlitz = descLower.includes('blitz')
    const std = isBlitz ? getTranslationsForLanguage(lang).v3.pdf.blitzRulesLabel : getTranslationsForLanguage(lang).v3.pdf.rapidRulesLabel
    return lang === 'ru'
      ? `Туры 1–7 (личный турнир по швейцарской системе, 7 туров • 10+0, ${std})`
      : `1–7 турлар (швейцария жүйесі бойынша жеке турнир, 7 тур • 10+0, ${std})`
  }

  if (
    ev.id === 'award-ceremony' ||
    ev.id === 'closing-ceremony' ||
    titleLower === 'award ceremony and closing' ||
    titleLower === 'closing ceremony & awarding'
  ) {
    return lang === 'ru'
      ? 'Церемония награждения и закрытие (награждение победителей и призёров, закрытие турнира)'
      : 'Марапаттау және жабылу рәсімі (жеңімпаздар мен жүлдегерлерді марапаттау, турнирді жабу)'
  }

  return ev.description ? `${ev.title} (${ev.description})` : ev.title
}
