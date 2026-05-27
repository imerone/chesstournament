// ============================================================================
// PDF GENERATION MODULE
// ============================================================================
//
// Р“РµРЅРµСЂРёСЂСѓРµС‚ РїСЂРѕС„РµСЃСЃРёРѕРЅР°Р»СЊРЅС‹Рµ PDF-РѕС‚С‡С‘С‚С‹ РґР»СЏ С€Р°С…РјР°С‚РЅС‹С… С‚СѓСЂРЅРёСЂРѕРІ
// Генерирует профессиональные PDF-отчёты для шахматных турниров
// с полной поддержкой кириллицы через встроенные шрифты DejaVu
// Использует jsPDF и jspdf-autotable для вёрстки и таблиц
// ============================================================================

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  Tournament,
  Team,
  Player,
  Round,
} from '../types'
import { ru as ruTranslations } from '../i18n/ru'
import { fontData } from './fonts'

// All PDFs are strictly Russian
const t_pdf = ruTranslations

// PDF Configuration (A4)
const PAGE_WIDTH = 210 // A4 width in mm
const PAGE_HEIGHT = 297 // A4 height in mm
const MARGIN_LEFT = 20
const MARGIN_RIGHT = 20
const MARGIN_TOP = 20

// University Red Theme
// University Red Theme

// Font names (after loading)
let FONT_SANS: string | null = null
let FONT_SERIF: string | null = null

// ============================================================================
// FONT SETUP WITH DEJAVU (CYRILLIC SUPPORT)
// ============================================================================

/**
 * Load DejaVu fonts into jsPDF for proper Cyrillic rendering
 */
function loadFonts(doc: jsPDF): void {
  try {
    for (const font of fontData) {
      const fileName = `${font.name}-${font.style}.ttf`
      doc.addFileToVFS(fileName, font.base64)
      doc.addFont(fileName, font.name, font.style)
    }

    FONT_SANS = 'DejaVuSans'
    FONT_SERIF = 'DejaVuSerif'

    doc.setFont(FONT_SANS, 'normal')
  } catch (error) {
    console.warn('Failed to load DejaVu fonts, falling back to Helvetica:', error)
    FONT_SANS = 'helvetica'
    FONT_SERIF = 'helvetica'
    doc.setFont('helvetica')
  }
}

/**
 * Initialize PDF with proper settings for Cyrillic text
 */
function initializePDF(orientation: 'portrait' | 'landscape' = 'portrait'): jsPDF {
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  // Load embedded DejaVu fonts for Cyrillic
  loadFonts(doc)

  // Set document metadata
  doc.setProperties({
    title: t_pdf.pdf.tournamentReport,
    subject: '',
    author: '',
    keywords: 'шахматы, турнир, круговая система, командный зачёт',
    creator: 'Curius v2.0',
  })

  return doc
}



// ============================================================================
// ROUND SHEET GENERATION
// ============================================================================

export async function generateRoundSheet(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  round: Round
): Promise<jsPDF> {
  const doc = initializePDF('portrait')
  const ru = ruTranslations // Strictly Russian for protocol

  // Get team map
  const teamMap = new Map(teams.map((t) => [t.id, t]))
  const playerMap = new Map(players.map((p) => [p.id, p]))

  let yPos = MARGIN_TOP

  // HEADER - Compact
  doc.setFontSize(14)
  doc.setFont(FONT_SANS || 'helvetica', 'bold')
  doc.text(tournament.name, PAGE_WIDTH / 2, yPos, { align: 'center' })
  yPos += 7
  doc.text(`${ru.round.roundN} ${round.roundNumber}`, PAGE_WIDTH / 2, yPos, { align: 'center' })
  yPos += 8

  // Matches
  for (let matchIndex = 0; matchIndex < round.matches.length; matchIndex++) {
    const match = round.matches[matchIndex]
    const homeTeam = teamMap.get(match.homeTeamId)
    const awayTeam = match.awayTeamId ? teamMap.get(match.awayTeamId) : null

    // Check for page overflow
    const estimatedMatchHeight = awayTeam ? (match.games.length * 8 + 20) : 12
    if (yPos + estimatedMatchHeight > PAGE_HEIGHT - 15) {
      doc.addPage()
      yPos = MARGIN_TOP
    }

    // BYE
    if (!awayTeam) {
      doc.setFontSize(11)
      doc.setFont(FONT_SANS || 'helvetica', 'bold')
      doc.text(`${homeTeam?.code || homeTeam?.name} - ${ru.match.bye}`, PAGE_WIDTH / 2, yPos, { align: 'center' })
      yPos += 10
      continue
    }

    // MATCH INFO
    doc.setFontSize(11)
    doc.setFont(FONT_SANS || 'helvetica', 'bold')

    // Left Team (Home)
    doc.text(`${homeTeam?.code || homeTeam?.name || ''} (${ru.match.home})`, MARGIN_LEFT, yPos)

    // VS
    doc.setFontSize(9)
    doc.text('VS', PAGE_WIDTH / 2, yPos, { align: 'center' })

    // Right Team (Away)
    doc.setFontSize(11)
    doc.text(`${awayTeam?.code || awayTeam?.name || ''} (${ru.match.away})`, PAGE_WIDTH - MARGIN_RIGHT, yPos, { align: 'right' })

    yPos += 5

    // Games Data
    const gamesData = match.games.map((game) => {
      const whitePlayer = playerMap.get(game.whitePlayerId)
      const blackPlayer = playerMap.get(game.blackPlayerId)
      const whiteTeam = whitePlayer ? teamMap.get(whitePlayer.teamId) : null
      const blackTeam = blackPlayer ? teamMap.get(blackPlayer.teamId) : null
      const whiteName = whitePlayer ? `${whitePlayer.name} (${whiteTeam?.code || ''})` : ''
      const blackName = blackPlayer ? `${blackPlayer.name} (${blackTeam?.code || ''})` : ''

      return [
        game.deskNumber.toString(),
        whiteName,
        '', // Result 
        blackName,
        '', // Signature
      ]
    })

    autoTable(doc, {
      startY: yPos,
      head: [[ru.game.desk, ru.game.white, ru.game.result, ru.game.black, ru.pdf.signature]],
      body: gamesData,
      margin: { left: MARGIN_LEFT, right: MARGIN_RIGHT },
      theme: 'grid',
      headStyles: {
        fillColor: [245, 245, 245],
        textColor: 0,
        lineWidth: 0.1,
        lineColor: 0,
        fontStyle: 'bold',
        halign: 'center',
        font: FONT_SANS || 'helvetica',
        fontSize: 8,
      },
      styles: {
        font: FONT_SANS || 'helvetica',
        fontSize: 9,
        cellPadding: 1.5, // Ultra compact
        textColor: 0,
        lineColor: 0,
        lineWidth: 0.1,
        valign: 'middle',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { halign: 'left' },
        2: { halign: 'center', cellWidth: 15 },
        3: { halign: 'left' },
        4: { halign: 'center', cellWidth: 20 },
      },
    })

    yPos = (doc as any).lastAutoTable.finalY + 4

    // TOTAL SCORE & SIGNATURES (Combined line)
    doc.setFontSize(9)
    doc.setFont(FONT_SANS || 'helvetica', 'bold')
    doc.text(`${ru.match.score}:  __________ : __________    ${ru.team.captain}: _________ / _________`, PAGE_WIDTH / 2, yPos, { align: 'center' })

    yPos += 10
  }

  // FINAL FOOTER
  if (yPos > PAGE_HEIGHT - 15) {
    doc.addPage()
    yPos = MARGIN_TOP
  }
  yPos += 3
  doc.setFontSize(9)
  doc.text(`${ru.pdf.arbiterSignature}: _______________________`, MARGIN_LEFT, yPos)

  doc.setFontSize(8)
  doc.text(new Date().toLocaleDateString('ru-RU'), PAGE_WIDTH - MARGIN_RIGHT, PAGE_HEIGHT - 8, { align: 'right' })

  return doc
}

// ============================================================================
// FULL TOURNAMENT REPORT GENERATION
// ============================================================================


// ============================================================================
// FULL TOURNAMENT REPORT GENERATION
// ============================================================================

const LOGO_PATH = '/logo.png' // Utilizing public folder

// Helper: Calculate Report Data matching Python script logic exactly
function calculateReportData(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  rounds: Round[]
) {
  // 1. Calculate TB params
  const maxDesk = players.reduce((max, p) => Math.max(max, p.deskNumber), 1)
  const alpha = 0.5 // Default
  const beta = (tournament.blackHandicapEnabled) ? (tournament.blackHandicapValue || 0.10) : 0.10
  const rankingMode = tournament.rankingMode || 'points'

  const deskWeight = (d: number) => maxDesk <= 1 ? 1.0 : (1.0 + alpha * (maxDesk - d) / (maxDesk - 1))

  // 2. Accumulators
  const teamStats = new Map<string, {
    points: number,
    wins: number,
    draws: number,
    losses: number,
    tbDesk: number,
    tbBlack: number
  }>()

  teams.forEach(t => teamStats.set(t.id, { points: 0, wins: 0, draws: 0, losses: 0, tbDesk: 0, tbBlack: 0 }))

  const playerStats = new Map<string, {
    points: number,
    wins: number,
    draws: number,
    losses: number,
    tbDesk: number,
    tbBlack: number
  }>()

  players.forEach(p => playerStats.set(p.id, { points: 0, wins: 0, draws: 0, losses: 0, tbDesk: 0, tbBlack: 0 }))

  // 3. Process Rounds
  rounds.forEach(round => {
    round.matches.forEach(match => {
      const taId = match.homeTeamId
      const tbId = match.awayTeamId // Can be null

      if (!tbId) return // Skip BYE for team stats (or handle per rules)

      let aWinsCount = 0 // Game points for home team
      let bWinsCount = 0 // Game points for away team

      match.games.forEach(game => {
        const whiteId = game.whitePlayerId
        const blackId = game.blackPlayerId
        const res = game.result

        let wPts = 0, bPts = 0
        if (res === '1-0') {
          wPts = 1
          const p = players.find(x => x.id === whiteId)
          if (p && p.teamId === taId) aWinsCount++
          else if (p && p.teamId === tbId) bWinsCount++
        }
        else if (res === '0-1') {
          bPts = 1
          const p = players.find(x => x.id === blackId)
          if (p && p.teamId === taId) aWinsCount++
          else if (p && p.teamId === tbId) bWinsCount++
        }
        else if (res === '0.5-0.5') {
          wPts = 0.5;
          bPts = 0.5;
          aWinsCount += 0.5;
          bWinsCount += 0.5;
        }

        // Player Stats & TB
        const processPlayer = (pid: string, pts: number, isBlack: boolean) => {
          if (!pid) return
          const stats = playerStats.get(pid)
          if (stats) {
            stats.points += pts
            if (pts === 1) stats.wins++
            if (pts === 0.5) stats.draws++
            if (pts === 0) stats.losses++

            const w = deskWeight(game.deskNumber)
            stats.tbDesk += pts * w
            if (isBlack) stats.tbBlack += pts * (1 + beta)
            else stats.tbBlack += pts
          }

          // Team TB accumulators
          const p = players.find(x => x.id === pid)
          if (p) {
            const ts = teamStats.get(p.teamId)
            if (ts) {
              ts.tbDesk += pts * deskWeight(game.deskNumber)
              if (isBlack) ts.tbBlack += pts * (1 + beta)
              else ts.tbBlack += pts
            }
          }
        }

        processPlayer(whiteId, wPts, false)
        processPlayer(blackId, bPts, true)
      })

      // Match Points
      const taS = teamStats.get(taId)
      const tbS = teamStats.get(tbId)

      if (taS && tbS) {
        if (rankingMode === 'points') {
          // Ranking Mode: Match Points (Win=1, Draw=0.5, Loss=0)
          if (aWinsCount > bWinsCount) {
            taS.points += 1.0; taS.wins++
            tbS.losses++
          } else if (bWinsCount > aWinsCount) {
            tbS.points += 1.0; tbS.wins++
            taS.losses++
          } else if (aWinsCount > 0 || bWinsCount > 0) { // Only award draw points if there were actual game points
            taS.points += 0.5; taS.draws++
            tbS.points += 0.5; tbS.draws++
          }
        } else {
          // Ranking Mode: Game Points (Sum of wins)
          taS.points += aWinsCount
          tbS.points += bWinsCount
          if (aWinsCount > bWinsCount) taS.wins++
          else if (bWinsCount > aWinsCount) tbS.wins++
          else if (aWinsCount === bWinsCount) { // If game points are equal, it's a draw
            taS.draws++
            tbS.draws++
          }
        }
      }
    })
  })

  // 4. Sort Team Stats
  const teamStandings = Array.from(teamStats.entries()).map(([id, s]) => {
    const t = teams.find(x => x.id === id)
    return {
      id,
      name: t?.name || '?',
      code: t?.code || '?',
      ...s
    }
  }).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    if (b.tbDesk !== a.tbDesk) return b.tbDesk - a.tbDesk
    if (b.tbBlack !== a.tbBlack) return b.tbBlack - a.tbBlack
    return a.name.localeCompare(b.name)
  })

  // 5. Sort Player Stats
  const playerStandings = Array.from(playerStats.entries()).map(([id, s]) => {
    const p = players.find(x => x.id === id)
    return {
      id,
      name: p?.name || '?',
      teamId: p?.teamId || '',
      deskNumber: p?.deskNumber || 0,
      ...s
    }
  }).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    if (b.tbDesk !== a.tbDesk) return b.tbDesk - a.tbDesk
    if (b.tbBlack !== a.tbBlack) return b.tbBlack - a.tbBlack
    return a.name.localeCompare(b.name)
  })

  return { teamStandings, playerStandings, alpha, beta }
}

export async function generateFullReport(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  rounds: Round[]
): Promise<jsPDF> {
  const doc = initializePDF('portrait')
  const PAGE_WIDTH = doc.internal.pageSize.width
  const PAGE_HEIGHT = doc.internal.pageSize.height

  const { teamStandings, playerStandings, alpha, beta } = calculateReportData(tournament, teams, players, rounds)

  // HEADER FUNCTION
  const addHeader = (logo: boolean, line: boolean) => {
    if (logo) {
      try {
        const props = doc.getImageProperties(LOGO_PATH)
        const aspect = props.width / props.height
        const h = 18
        const w = h * aspect
        // Position logo at top left
        doc.addImage(LOGO_PATH, 'PNG', 20, 10, w, h)
      } catch (e) {
        // Fallback to fixed size if props fail
        try { doc.addImage(LOGO_PATH, 'PNG', 20, 10, 45, 15) } catch (err) { }
      }
    }
    if (line) {
      doc.setDrawColor(193, 18, 31)
      doc.setLineWidth(0.5)
      const y = 38
      doc.line(20, y, PAGE_WIDTH - 20, y)
    }
  }

  // FOOTER FUNCTION
  const addFooter = () => {
    const y = PAGE_HEIGHT - 10
    doc.setFontSize(9)
    doc.setFont(FONT_SERIF || 'helvetica', 'normal')
    doc.setTextColor(0)
    doc.text(tournament.date || '', 20, y)
    doc.text(tournament.venue || '', PAGE_WIDTH - 20, y, { align: 'right' })
  }

  // 1. TITLE PAGE (Dynamic)
  addHeader(false, true)

  let yPos = 80

  // Tournament Name
  doc.setFontSize(24)
  doc.setFont(FONT_SERIF || 'helvetica', 'bold')
  doc.setTextColor(193, 18, 31)
  const tName = tournament.name ? tournament.name.toUpperCase() : t_pdf.pdf.tournamentReport

  // Wrap text
  const nameLines = doc.splitTextToSize(tName, PAGE_WIDTH - 60)
  doc.text(nameLines, PAGE_WIDTH / 2, yPos, { align: 'center' })

  yPos += (nameLines.length * 10) + 15

  // Description
  if (tournament.description) {
    doc.setFontSize(14)
    doc.setTextColor(33, 37, 41) // Dark grey/black
    doc.setFont(FONT_SANS || 'helvetica', 'normal')
    const descLines = doc.splitTextToSize(tournament.description, PAGE_WIDTH - 80)
    doc.text(descLines, PAGE_WIDTH / 2, yPos, { align: 'center' })
    yPos += (descLines.length * 8) + 10
  }

  // Organization
  if (tournament.organization) {
    doc.setFontSize(12)
    doc.setTextColor(33, 37, 41)
    doc.setFont(FONT_SANS || 'helvetica', 'bold')
    doc.text(tournament.organization, PAGE_WIDTH / 2, yPos, { align: 'center' })
    yPos += 15
  }

  yPos += 30

  // Footer on page 1
  addFooter()


  // 2. METHODOLOGY
  doc.addPage()
  addHeader(false, true)
  yPos = 50

  doc.setFontSize(16)
  doc.setTextColor(193, 18, 31)
  doc.setFont(FONT_SERIF || 'helvetica', 'bold')
  doc.text('Методика и проверяемость расчётов', 20, yPos)
  yPos += 10

  doc.setFontSize(10)
  doc.setTextColor(0)
  doc.setFont(FONT_SERIF || 'helvetica', 'normal')

  const methodText = [
    'Настоящий отчёт формализует процедуру подсчёта результатов по командам и игрокам с',
    'прозрачной реконструкцией всех промежуточных шагов и проверок.',
    '',
    '1) Базовые очки:',
    'На каждой доске: победа=1, ничья=0.5, поражение=0. Командный счёт - сумма очков.',
    '',
    `2) Вес доски (TB-Desk):`,
    `W(d) = 1 + ${alpha} * (Dmax - d)/(Dmax - 1).`,
    '',
    `3) Бонус за игру чёрными (TB-Black):`,
    `Очки чёрными умножаются на (1 + ${beta}).`,
    '',
    '4) Порядок сравнения:',
    'Points, затем TB-Desk, затем TB-Black, затем число побед.',
  ]

  methodText.forEach(line => {
    if (line.includes('1)') || line.includes('2)') || line.includes('3)') || line.includes('4)')) {
      doc.setFont(FONT_SERIF || 'helvetica', 'bold')
    } else {
      doc.setFont(FONT_SERIF || 'helvetica', 'normal')
    }
    doc.text(line, 20, yPos)
    yPos += 5
  })

  // 3. TEAM STANDINGS
  doc.addPage()
  addHeader(false, true)
  yPos = 60

  doc.setFontSize(16)
  doc.setTextColor(193, 18, 31)
  doc.setFont(FONT_SERIF || 'helvetica', 'bold')
  doc.text('Командный зачёт', 20, yPos)
  yPos += 10

  // Sort teams is no longer needed as teamStandings is already sorted
  const sortedTeams = teamStandings

  const teamTableData = sortedTeams.map((s, i) => {
    return [
      (i + 1).toString(),
      s.name,
      s.points.toFixed(1),
      s.wins.toString(),
      s.draws.toString(),
      s.losses.toString(),
      s.tbDesk.toFixed(2),
      s.tbBlack.toFixed(2)
    ]
  })

  // @ts-ignore
  doc.autoTable({
    startY: yPos,
    head: [['Место', 'Команда', 'Очки', 'Победы', 'Ничьи', 'Пораж.', 'TB-Desk', 'TB-Black']],
    body: teamTableData,
    theme: 'grid',
    headStyles: { fillColor: [193, 18, 31], textColor: 255, fontStyle: 'bold', font: FONT_SERIF || 'helvetica' },
    styles: { fontSize: 9, font: FONT_SERIF || 'helvetica' },
    // Zebra? autoTable handles striped default? No, grid is lines. 
    // Python uses zebra. I'll use striped theme but customize colors?
  })

  // 4. PLAYER STANDINGS
  doc.addPage()
  addHeader(false, true)
  yPos = 60
  doc.setFontSize(16)
  doc.setTextColor(193, 18, 31)
  doc.setFont(FONT_SERIF || 'helvetica', 'bold')
  doc.text('Личный зачёт', 20, yPos)
  yPos += 10

  // Sort players is no longer needed as playerStandings is already sorted 
  const sortedPlayers = playerStandings

  const playerTableData = sortedPlayers.slice(0, 100).map((s, i) => {
    const t = teams.find(t => t.id === s.teamId)
    return [
      (i + 1).toString(),
      s.name,
      t?.name || '',
      s.deskNumber.toString(),
      s.points.toFixed(1),
      s.wins.toString(),
      s.draws.toString(),
      s.losses.toString(),
      s.tbDesk.toFixed(2),
      s.tbBlack.toFixed(2)
    ]
  })

  // @ts-ignore
  doc.autoTable({
    startY: yPos,
    head: [['Место', 'Игрок', 'Команда', 'Доска', 'Очки', 'В', 'Н', 'П', 'TB-Desk', 'TB-Black']],
    body: playerTableData,
    theme: 'grid',
    headStyles: { fillColor: [193, 18, 31], textColor: 255, fontStyle: 'bold', font: FONT_SERIF || 'helvetica' },
    styles: { fontSize: 9, font: FONT_SERIF || 'helvetica' }
  })


  // 5. BOARD PRIZES
  doc.addPage()
  addHeader(false, true)
  yPos = 60

  doc.setFontSize(16)
  doc.setTextColor(193, 18, 31)
  doc.setFont(FONT_SERIF || 'helvetica', 'bold')
  doc.text('Призы по доскам', 20, yPos)
  yPos += 10

  // Logic: Group players by desk
  const prizeTableBody: (string)[][] = []
  const detailTableBody: (string)[][] = []

  const deskNumbers = [...new Set(playerStandings.map(p => p.deskNumber))].sort((a, b) => a - b)

  deskNumbers.forEach(d => {
    const dPlayers = playerStandings.filter(p => p.deskNumber === d)
    // They are already sorted globally, but we might want to re-sort them just in case within the desk
    // Actually globally points/TBs are sufficient.

    const winner = dPlayers[0]
    const runnerUp = dPlayers[1]

    const wTeam = winner ? teams.find(t => t.id === winner.teamId) : null
    const rTeam = runnerUp ? teams.find(t => t.id === runnerUp.teamId) : null

    prizeTableBody.push([
      d.toString(),
      winner ? winner.name : '—',
      wTeam ? wTeam.name : '—',
      winner ? winner.points.toFixed(1) : '',
      runnerUp ? runnerUp.name : '—',
      rTeam ? rTeam.name : '—',
      runnerUp ? runnerUp.points.toFixed(1) : ''
    ])

    if (winner) DETAIL_ROW(winner)
    if (runnerUp) DETAIL_ROW(runnerUp)

    function DETAIL_ROW(s: any) {
      const t = teams.find(x => x.id === s.teamId)
      detailTableBody.push([
        s.deskNumber.toString(),
        s.name,
        t?.name || '',
        s.points.toFixed(1),
        s.tbDesk.toFixed(2),
        s.tbBlack.toFixed(2)
      ])
    }
  })

  // 1. Prize Table
  // @ts-ignore
  doc.autoTable({
    startY: yPos,
    head: [['Доска', 'Победитель', 'Команда', 'Очки', '2 место', 'Команда', 'Очки']],
    body: prizeTableBody,
    theme: 'grid',
    headStyles: { fillColor: [193, 18, 31], textColor: 255, fontStyle: 'bold', font: FONT_SERIF || 'helvetica' },
    styles: { fontSize: 8, font: FONT_SERIF || 'helvetica' }
  })

  // @ts-ignore
  yPos = doc.lastAutoTable.finalY + 10

  doc.setFontSize(14)
  doc.setTextColor(193, 18, 31)
  doc.setFont(FONT_SERIF || 'helvetica', 'bold')
  if (yPos > PAGE_HEIGHT - 40) { doc.addPage(); yPos = 30; }
  doc.text('Детализация по призёрам (пер-досочные тай-брейки)', 20, yPos)
  yPos += 8

  // 2. Detail Table
  // @ts-ignore
  doc.autoTable({
    startY: yPos,
    head: [['Доска', 'Игрок', 'Команда', 'Очки', 'TB-Desk', 'TB-Black']],
    body: detailTableBody,
    theme: 'grid',
    headStyles: { fillColor: [193, 18, 31], textColor: 255, fontStyle: 'bold', font: FONT_SERIF || 'helvetica' },
    styles: { fontSize: 8, font: FONT_SERIF || 'helvetica' }
  })

  // 6. ROUNDS — Detailed calculation breakdown

  const sortedRounds = [...rounds].sort((a, b) => a.roundNumber - b.roundNumber)
  const maxDesk = players.reduce((max, p) => Math.max(max, p.deskNumber), 1)
  const deskWeight = (d: number) => maxDesk <= 1 ? 1.0 : (1.0 + alpha * (maxDesk - d) / (maxDesk - 1))

  for (const round of sortedRounds) {
    doc.addPage()
    // No Header
    yPos = 30
    doc.setFontSize(14)
    doc.setTextColor(193, 18, 31)
    doc.setFont(FONT_SERIF || 'helvetica', 'bold')
    doc.text(`Тур ${round.roundNumber}`, 20, yPos)
    yPos += 10

    const pairings = round.matches
    for (const m of pairings) {
      const tA = teams.find(t => t.id === m.homeTeamId)
      const tB = teams.find(t => t.id === m.awayTeamId)
      if (!tB) continue



      // Build detailed game rows
      const gData: (string | number)[][] = []
      let totalPtsA = 0, totalPtsB = 0

      m.games.forEach(g => {
        const whitePlayer = players.find(p => p.id === g.whitePlayerId)
        const blackPlayer = players.find(p => p.id === g.blackPlayerId)

        // Determine home (A) vs away (B)
        let playerA = whitePlayer
        let playerB = blackPlayer
        let blackSide = 'B' // B plays black by default

        if (whitePlayer && whitePlayer.teamId !== m.homeTeamId) {
          // Home team plays black
          playerA = blackPlayer
          playerB = whitePlayer
          blackSide = 'A'
        }

        // Calculate points
        let ptsA = 0, ptsB = 0
        const res = g.result
        if (res === '1-0') {
          if (whitePlayer?.teamId === m.homeTeamId) { ptsA = 1; ptsB = 0 }
          else { ptsA = 0; ptsB = 1 }
        } else if (res === '0-1') {
          if (blackPlayer?.teamId === m.homeTeamId) { ptsA = 1; ptsB = 0 }
          else { ptsA = 0; ptsB = 1 }
        } else if (res === '0.5-0.5') {
          ptsA = 0.5; ptsB = 0.5
        }

        totalPtsA += ptsA
        totalPtsB += ptsB

        const wd = deskWeight(g.deskNumber)
        const tbDeskA = ptsA * wd
        const tbDeskB = ptsB * wd

        gData.push([
          g.deskNumber.toString(),
          playerA?.name || '—',
          playerB?.name || '—',
          res || '',
          ptsA.toFixed(2),
          ptsB.toFixed(2),
          wd.toFixed(3),
          tbDeskA.toFixed(3),
          tbDeskB.toFixed(3),
          blackSide
        ])
      })

      // Totals row
      gData.push([
        '',
        '',
        '',
        'Итого:',
        totalPtsA.toFixed(2),
        totalPtsB.toFixed(2),
        '',
        '',
        '',
        ''
      ])

      // Match header text
      doc.setFontSize(10)
      doc.setTextColor(0)
      doc.setFont(FONT_SERIF || 'helvetica', 'bold')
      doc.text(`${tA?.code || tA?.name} vs ${tB?.code || tB?.name} — ${t_pdf.match.score}: ${totalPtsA} : ${totalPtsB}`, 20, yPos)
      yPos += 6

      // Check page overflow
      const estimatedHeight = (gData.length + 1) * 6 + 10
      if (yPos + estimatedHeight > PAGE_HEIGHT - 20) {
        doc.addPage()
        yPos = 30
      }

      // @ts-ignore
      doc.autoTable({
        startY: yPos,
        head: [['Доска', 'A (игрок)', 'B (игрок)', 'Результат', 'Очки A', 'Очки B', 'W(d)', 'TB-Desk A', 'TB-Desk B', 'Чёрные']],
        body: gData,
        margin: { left: 20, right: 20 },
        theme: 'grid',
        styles: {
          fontSize: 7,
          font: FONT_SERIF || 'helvetica',
          cellPadding: 1.5,
          halign: 'center',
          valign: 'middle'
        },
        headStyles: {
          fillColor: [193, 18, 31],
          textColor: 255,
          fontStyle: 'bold',
          fontSize: 7
        },
        columnStyles: {
          0: { cellWidth: 14 },  // Доска
          1: { cellWidth: 35, halign: 'left' },  // A (игрок)
          2: { cellWidth: 35, halign: 'left' },  // B (игрок)
          3: { cellWidth: 18 },  // Результат
          4: { cellWidth: 15 },  // Очки A
          5: { cellWidth: 15 },  // Очки B
          6: { cellWidth: 14 },  // W(d)
          7: { cellWidth: 18 },  // TB-Desk A
          8: { cellWidth: 18 },  // TB-Desk B
          9: { cellWidth: 14 },  // Чёрные
        },
        didParseCell: (data: any) => {
          // Style the totals row
          if (data.section === 'body' && data.row.index === gData.length - 1) {
            data.cell.styles.fontStyle = 'bold'
            data.cell.styles.fillColor = [245, 245, 245]
          }
        }
      })

      // @ts-ignore
      yPos = doc.lastAutoTable.finalY + 10
    }
  }

  return doc
}


// Helper for Protocol Style Round Sheets
export async function generateTournamentProtocols(
  tournament: Tournament,
  teams: Team[],
  players: Player[],
  rounds: Round[]
): Promise<jsPDF> {
  const doc = initializePDF('portrait')

  // Config
  const MARGIN = 10
  const PAGE_HEIGHT = doc.internal.pageSize.height
  const PAGE_WIDTH = doc.internal.pageSize.width
  const CONTENT_WIDTH = PAGE_WIDTH - (MARGIN * 2)

  // Sort teams
  const sortedTeams = [...teams].sort((a, b) => a.name.localeCompare(b.name))
  const playerMap = new Map(players.map(p => [p.id, p]))

  // Team Players Map
  const teamPlayers = new Map<string, Map<number, Player>>()
  players.forEach(p => {
    if (!teamPlayers.has(p.teamId)) teamPlayers.set(p.teamId, new Map())
    teamPlayers.get(p.teamId)!.set(p.deskNumber, p)
  })

  // 1. ROSTERS PAGE (Compact Grid - 2 Columns, rendered sequentially per column)
  let yPos = MARGIN + 25

  // Header
  doc.setFontSize(14)
  doc.setFont(FONT_SANS || 'helvetica', 'bold')
  doc.text(tournament.name, PAGE_WIDTH / 2, yPos, { align: 'center' })
  yPos += 10

  // Calculate max boards dynamically
  const maxBoards = Math.max(1, ...players.map(p => p.deskNumber))

  // Grid Calculations (2 columns)
  const COLS = 2
  const COL_GAP = 10
  const COL_WIDTH = (CONTENT_WIDTH - (COL_GAP * (COLS - 1))) / COLS

  // Distribute teams to columns
  const teamsPerCol = Math.ceil(sortedTeams.length / COLS)
  const col1Teams = sortedTeams.slice(0, teamsPerCol)
  const col2Teams = sortedTeams.slice(teamsPerCol)

  // Render both columns using a single autoTable with side-by-side data
  const rosterRows: string[][] = []
  const maxRows = Math.max(col1Teams.length, col2Teams.length)

  for (let i = 0; i < maxRows; i++) {
    const team1 = col1Teams[i]
    const team2 = col2Teams[i]

    // Team name row
    rosterRows.push([
      team1 ? team1.name : '',
      '',
      '',  // gap
      team2 ? team2.name : '',
      ''
    ])

    // Player rows
    for (let d = 1; d <= maxBoards; d++) {
      const p1 = team1 ? teamPlayers.get(team1.id)?.get(d) : undefined
      const p2 = team2 ? teamPlayers.get(team2.id)?.get(d) : undefined
      rosterRows.push([
        team1 ? d.toString() : '',
        team1 ? (p1 ? p1.name : '—') : '',
        '',  // gap
        team2 ? d.toString() : '',
        team2 ? (p2 ? p2.name : '—') : ''
      ])
    }
  }

  autoTable(doc, {
    startY: yPos,
    body: rosterRows,
    margin: { left: MARGIN, right: MARGIN },
    theme: 'plain',
    styles: {
      fontSize: 8,
      cellPadding: { top: 1, bottom: 1, left: 2, right: 2 },
      font: FONT_SANS || 'helvetica',
      textColor: 0,
      lineWidth: 0
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: COL_WIDTH - 10 },
      2: { cellWidth: COL_GAP },  // gap column
      3: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
      4: { cellWidth: COL_WIDTH - 10 }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const rowsPerTeam = maxBoards + 1 // 1 name row + board rows
        const innerRow = data.row.index % rowsPerTeam

        // Team name rows - bold and span
        if (innerRow === 0) {
          data.cell.styles.fontStyle = 'bold'
          data.cell.styles.fontSize = 9
          // Left column team name spans both sub-columns
          if (data.column.index === 0) {
            data.cell.colSpan = 2
          }
          // Right column team name spans both sub-columns
          if (data.column.index === 3) {
            data.cell.colSpan = 2
          }
          // Hide merged cells
          if (data.column.index === 1 || data.column.index === 4) {
            data.cell.text = ['']
          }
        }

        // Gap column always invisible
        if (data.column.index === 2) {
          data.cell.text = ['']
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index !== 2) {
        const rowsPerTeam = maxBoards + 1
        const innerRow = data.row.index % rowsPerTeam

        // Draw borders for player rows (not team name, not gap)
        if (innerRow > 0) {
          const isLeftCol = data.column.index <= 1
          const isRightCol = data.column.index >= 3

          if (isLeftCol || isRightCol) {
            doc.setDrawColor(180, 180, 180)
            doc.setLineWidth(0.1)
            // Draw cell border
            doc.rect(data.cell.x, data.cell.y, data.cell.width, data.cell.height)
          }
        }
      }
    }
  })

  doc.addPage()

  // 2. ROUND SHEETS - Home/Away team layout
  const teamMap = new Map(teams.map(t => [t.id, t]))
  const sortedRounds = [...rounds].sort((a, b) => a.roundNumber - b.roundNumber)

  for (const round of sortedRounds) {
    if (round !== sortedRounds[0]) {
      doc.addPage()
    }

    yPos = MARGIN + 20

    // Round Header: BOLD
    doc.setFontSize(14)
    doc.setFont(FONT_SANS || 'helvetica', 'bold')
    doc.text(`${t_pdf.round.round} ${round.roundNumber}`, MARGIN, yPos)
    yPos += 10

    for (const match of round.matches) {
      const homeTeam = teamMap.get(match.homeTeamId)
      const awayTeam = match.awayTeamId ? teamMap.get(match.awayTeamId) : null

      if (!awayTeam) {
        if (yPos + 10 > PAGE_HEIGHT - 10) {
          doc.addPage()
          yPos = MARGIN + 10
        }
        doc.setFontSize(10)
        doc.setFont(FONT_SANS || 'helvetica', 'bold')
        doc.text(`${homeTeam?.code || homeTeam?.name} - ${t_pdf.match.bye}`, MARGIN, yPos)
        yPos += 10
        continue
      }

      if (yPos + 40 > PAGE_HEIGHT - 10) {
        doc.addPage()
        yPos = MARGIN + 10
      }

      // Match Header Logic with Mixed Styling (Bold/Normal)
      doc.setFontSize(10)

      // 1. Home Team (Bold)
      doc.setFont(FONT_SANS || 'helvetica', 'bold')
      const homeText = `${homeTeam?.code || homeTeam?.name}`
      doc.text(homeText, MARGIN, yPos)
      const w1 = doc.getTextWidth(homeText)

      // 2. " vs " (Normal)
      doc.setFont(FONT_SANS || 'helvetica', 'normal')
      const vsText = ' vs '
      doc.text(vsText, MARGIN + w1, yPos)
      const w2 = doc.getTextWidth(vsText)

      // 3. Away Team (Bold)
      doc.setFont(FONT_SANS || 'helvetica', 'bold')
      const awayText = `${awayTeam?.code || awayTeam?.name}`
      doc.text(awayText, MARGIN + w1 + w2, yPos)
      const w3 = doc.getTextWidth(awayText)

      // 4. "    Счёт: " (Normal)
      doc.setFont(FONT_SANS || 'helvetica', 'normal')
      const scoreLabel = `    ${t_pdf.match.score}: `
      doc.text(scoreLabel, MARGIN + w1 + w2 + w3, yPos)
      const w4 = doc.getTextWidth(scoreLabel)

      // 5. "___________" (Bold)
      doc.setFont(FONT_SANS || 'helvetica', 'bold')
      doc.text('___________', MARGIN + w1 + w2 + w3 + w4, yPos)

      yPos += 5

      // Build games data: Home team player (left) vs Away team player (right)
      // Show color indicator (бел./чёр.) for each player
      const gamesData = match.games.map(game => {
        const whitePlayer = playerMap.get(game.whitePlayerId)
        const blackPlayer = playerMap.get(game.blackPlayerId)

        // Determine which player belongs to home team and which to away team
        let homePlayer: typeof whitePlayer = undefined
        let awayPlayer: typeof whitePlayer = undefined
        let homeColor = ''
        let awayColor = ''

        if (whitePlayer && whitePlayer.teamId === match.homeTeamId) {
          // Home team plays white, away team plays black
          homePlayer = whitePlayer
          awayPlayer = blackPlayer
          homeColor = 'бел.'
          awayColor = 'чёр.'
        } else {
          // Home team plays black, away team plays white
          homePlayer = blackPlayer
          awayPlayer = whitePlayer
          homeColor = 'чёр.'
          awayColor = 'бел.'
        }

        return [
          game.deskNumber.toString(),
          homePlayer ? `${homePlayer.name} (${homeColor})` : '—',
          awayPlayer ? `${awayPlayer.name} (${awayColor})` : '—',
          '', '', '', ''
        ]
      })

      // @ts-ignore
      doc.autoTable({
        startY: yPos,
        head: [[
          t_pdf.game.desk,
          homeTeam?.code || homeTeam?.name || 'Хозяева',
          awayTeam?.code || awayTeam?.name || 'Гости',
          t_pdf.game.result,
          '1', '2',
          t_pdf.game.playerSignature
        ]],
        body: gamesData,
        margin: { left: MARGIN, right: MARGIN },
        theme: 'grid',
        headStyles: {
          fillColor: [255, 255, 255],
          textColor: 0,
          fontStyle: 'bold',
          lineWidth: 0.1,
          lineColor: 0,
          fontSize: 9,
          font: FONT_SANS || 'helvetica',
          valign: 'middle'
        },
        styles: {
          fontSize: 9,
          textColor: 0,
          lineWidth: 0.1,
          lineColor: 0,
          cellPadding: 2,
          valign: 'middle',
          font: FONT_SANS || 'helvetica',
          fontStyle: 'normal',
        },
        columnStyles: {
          0: { cellWidth: 15, halign: 'center', fontStyle: 'bold' }, // Desk: 15mm
          1: { cellWidth: 47, halign: 'left' }, // Home team: 47mm
          2: { cellWidth: 47, halign: 'left' }, // Away team: 47mm
          3: { cellWidth: 25, halign: 'center' }, // Result: 25mm
          4: { cellWidth: 10, halign: 'center' }, // 1: 10mm
          5: { cellWidth: 10, halign: 'center' }, // 2: 10mm
          6: { cellWidth: 35, halign: 'center' }, // Signature: 35mm
        },
      })

      // @ts-ignore
      yPos = doc.lastAutoTable.finalY + 10
    }
  }

  return doc
}


// Helper to save PDF
// Helper to save PDF
export async function savePDF(doc: jsPDF, filename: string): Promise<boolean> {
  try {
    await doc.save(filename, { returnPromise: true })
    return true
  } catch (e) {
    console.error("Save PDF failed", e)
    return false
  }
}
