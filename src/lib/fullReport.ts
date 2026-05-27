
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
    Tournament,
    Team,
    Player,
    Round,
    GameResult
} from '../types'
import { fontData } from './fonts'
import { getWhitePoints, getBlackPoints } from './standings'

// ============================================================================
// CONSTANTS & GEOMETRY (POINTS)
// ============================================================================
// 1 point = 1/72 inch.
// A4 = 595.28 x 841.89 points
const PAGE = {
    W: 595.28,
    H: 841.89
}
const MARGIN = {
    LEFT: 24,
    RIGHT: 24,
    TOP: 40,
    BOTTOM: 24
}
const HEADER_RESERVE = 90
const CONTENT_WIDTH = PAGE.W - MARGIN.LEFT - MARGIN.RIGHT

const COLORS = {
    VIOLET: '#2563eb',
    LIGHT_VIOLET: '#eff6ff',
    BLACK: '#000000',
    WHITE: '#ffffff',
    GREY: '#d3d3d3'
}

const DEFAULT_TB_SETTINGS = {
    alpha: 0.5,
    beta: 0.10
}

// ============================================================================
// TYPES
// ============================================================================
interface FlatPairing {
    id: string
    round_id: string
    round_number: number
    team_a_id: string | null
    team_b_id: string | null
    is_bye: boolean
    team_a_points: number
    team_b_points: number
}

interface FlatBoardResult {
    id: string
    pairing_id: string
    round_id: string
    desk_number: number
    player_a_id: string | undefined
    player_b_id: string | undefined
    result: string
    player_a_color: string | undefined
    player_b_color: string | undefined
    white_player_id?: string
    black_player_id?: string
    // Calculated helpers
    a_is_black?: boolean
    b_is_black?: boolean
}

interface TransformedData {
    tournament: Tournament
    teams: Team[]
    players: Player[]
    rounds: Round[]
    pairings: FlatPairing[]
    board_results: FlatBoardResult[]
    settings: { alpha: number, beta: number }
}

interface TeamStandingRow {
    team_id: string
    name: string
    points: number
    wins: number
    draws: number
    losses: number
    tb_desk: number
    tb_black: number
}

interface PlayerStandingRow {
    player_id: string
    full_name: string
    team_id: string
    team_name: string
    desk_number: number
    points: number
    wins: number
    draws: number
    losses: number
    tb_desk: number
    tb_black: number
}

// ============================================================================
// GENERATOR CLASS
// ============================================================================
export class FullReportGenerator {
    private doc: jsPDF
    private y: number = 0
    private pageTemplate: 'First' | 'Default' | 'NoLogo' | 'NoHeaderFull' = 'First'
    private logoBase64: string | null = null

    private teamsById: Map<string, Team> = new Map()
    private playersById: Map<string, Player> = new Map()
    private tournament: Tournament | null = null

    constructor() {
        this.doc = new jsPDF({
            orientation: 'portrait',
            unit: 'pt',
            format: 'a4',
            compress: true
        })
        this.loadFonts()
        this.y = MARGIN.TOP
    }

    private loadFonts() {
        try {
            if (fontData && fontData.length > 0) {
                fontData.forEach(font => {
                    const fname = `${font.name}-${font.style}.ttf`
                    this.doc.addFileToVFS(fname, font.base64)
                    this.doc.addFont(fname, font.name, font.style)
                })
            }
        } catch (e) {
            console.error("Font loading failed", e)
        }
    }

    private setFont(type: 'Regular' | 'Bold', size: number = 10, color: string = COLORS.BLACK) {
        const fontName = 'DejaVuSerif'
        const style = type === 'Bold' ? 'bold' : 'normal'
        this.doc.setFont(fontName, style)
        this.doc.setFontSize(size)
        this.doc.setTextColor(color)
    }

    public async generate(
        tournament: Tournament,
        teams: Team[],
        players: Player[],
        rounds: Round[],
        logoUrl: string = '/newlogo.png' // Default to newlogo.png
    ): Promise<jsPDF> {
        this.teamsById = new Map(teams.map(t => [t.id, t]))
        this.playersById = new Map(players.map(p => [p.id, p]))
        this.tournament = tournament

        // 1. Prepare Data
        const data = this.transformData(tournament, teams, players, rounds)

        // 2. Load Logo
        await this.loadLogo(logoUrl)

        // 3. Render Pages
        this.setTemplate('First')
        this.addTitlePage(data)

        this.setTemplate('Default')
        this.addMethodologyPage(data)

        this.setTemplate('NoLogo')
        this.addTeamStandingsPage(data)

        this.setTemplate('Default')
        this.addPlayerStandingsPage(data)

        this.setTemplate('NoLogo')
        this.addBoardPrizesPage(data)

        this.setTemplate('NoHeaderFull')
        this.addRoundPages(data)

        return this.doc
    }

    // ------------------------------------------------------------------------
    // PAGE MANAGEMENT
    // ------------------------------------------------------------------------

    private setTemplate(tpl: 'First' | 'Default' | 'NoLogo' | 'NoHeaderFull') {
        this.pageTemplate = tpl
    }

    private addNewPage(tpl: 'First' | 'Default' | 'NoLogo' | 'NoHeaderFull' = 'Default') {
        this.doc.addPage()
        this.pageTemplate = tpl
        this.drawHeader()
        this.resetCursor()

        if (tpl === 'First') {
            this.drawFooterFirst()
        }
    }

    private resetCursor() {
        if (this.pageTemplate === 'NoHeaderFull') {
            this.y = MARGIN.TOP
        } else {
            this.y = MARGIN.TOP + HEADER_RESERVE + 25
        }
    }

    private drawHeader() {
        if (this.pageTemplate === 'NoHeaderFull') return

        const showLogo = (this.pageTemplate === 'First' || this.pageTemplate === 'Default')
        const showLine = true

        // Line Y
        const PDF_LINE_Y = MARGIN.TOP + HEADER_RESERVE

        if (showLogo && this.logoBase64) {
            try {
                const props = this.doc.getImageProperties(this.logoBase64)
                const aspect = props.width / props.height
                const imgH = 60
                const imgW = imgH * aspect
                this.doc.addImage(this.logoBase64, 'PNG', MARGIN.LEFT, PDF_LINE_Y - imgH - 10, imgW, imgH)
            } catch (e) {
                console.warn("Logo dimension calculation failed")
            }
        }

        if (showLine) {
            this.doc.setDrawColor(COLORS.VIOLET)
            this.doc.setLineWidth(1.6)
            this.doc.line(MARGIN.LEFT, PDF_LINE_Y, PAGE.W - MARGIN.RIGHT, PDF_LINE_Y)
        }
    }

    private drawFooterFirst() {
        if (!this.tournament) return
        const FOOTER_Y = PAGE.H - MARGIN.BOTTOM - 20
        this.setFont('Regular', 10, COLORS.BLACK)
        this.doc.text(this.tournament.date || "", MARGIN.LEFT, FOOTER_Y)
        this.doc.text(this.tournament.venue || "", PAGE.W - MARGIN.RIGHT, FOOTER_Y, { align: 'right' })
    }

    private async loadLogo(url: string) {
        try {
            if (typeof window !== 'undefined') {
                const response = await fetch(url)
                const blob = await response.blob()
                return new Promise<void>((resolve) => {
                    const reader = new FileReader()
                    reader.onloadend = () => {
                        this.logoBase64 = reader.result as string
                        resolve()
                    }
                    reader.readAsDataURL(blob)
                })
            }
        } catch (e) {
            console.warn("Logo load failed", e)
        }
    }

    // ------------------------------------------------------------------------
    // SECTIONS
    // ------------------------------------------------------------------------

    private addTitlePage(data: TransformedData) {
        this.pageTemplate = 'First'
        this.drawHeader()
        this.drawFooterFirst()
        this.resetCursor()

        this.y += 160

        // Title
        this.setFont('Bold', 24, COLORS.VIOLET)
        const title = (data.tournament.name || "YOUNG GENIUS CHESS CUP").toUpperCase()
        this.doc.text(title, PAGE.W / 2, this.y, { align: 'center' })

        this.y += 30

        // Description & Organization
        if (data.tournament.description) {
            this.setFont('Bold', 14, COLORS.BLACK)
            const descLines = this.doc.splitTextToSize(data.tournament.description, PAGE.W - 120)
            this.doc.text(descLines, PAGE.W / 2, this.y, { align: 'center' })
            this.y += (descLines.length * 18) + 10
        }

        if (data.tournament.organization) {
            this.setFont('Bold', 12, COLORS.BLACK)
            this.doc.text(data.tournament.organization, PAGE.W / 2, this.y, { align: 'center' })
            this.y += 20
        }

        this.y += 40

        // Tournament Format (if Swiss, show additional info)
        const format = data.tournament.format || 'round_robin'
        const formatDisplay = format === 'swiss' ? 'Swiss System' : 'Round Robin'
        this.setFont('Bold', 11, COLORS.BLACK)
        this.doc.text(`Формат: ${formatDisplay}`, MARGIN.LEFT, this.y)

        if (format === 'swiss' && data.tournament.swiss) {
            this.y += 16
            this.setFont('Regular', 10, COLORS.BLACK)
            const swissInfo = `Раундов: ${data.tournament.swiss.rounds} | Победа: ${data.tournament.swiss.points.win} | Ничья: ${data.tournament.swiss.points.draw}`
            this.doc.text(swissInfo, MARGIN.LEFT, this.y)
        }

        this.y += 20

        // Arbiter
        this.setFont('Bold', 11, COLORS.VIOLET)
        const arbiter = `Главный судья: ${data.tournament.arbiter}`
        this.doc.text(arbiter, PAGE.W - MARGIN.RIGHT, this.y, { align: 'right' })
    }

    private addMethodologyPage(data: TransformedData) {
        this.addNewPage('Default')
        this.resetCursor()

        this.setFont('Bold', 14, COLORS.VIOLET)
        this.doc.text("Методика и проверяемость расчётов", MARGIN.LEFT, this.y)
        this.y += 20

        const alpha = data.settings.alpha.toFixed(2)
        const beta = data.settings.beta.toFixed(2)

        this.addTextParagraph("Настоящий отчёт формализует процедуру подсчёта результатов по командам и игрокам с прозрачной реконструкцией всех промежуточных шагов и проверок. Методика применима к турнирам с фиксированной нумерацией досок и классической шкалой очков.")
        this.y += 8

        this.addBoldItem("1) Базовые очки.", "На каждой доске присваиваются очки: победа = 1, ничья = 0.5, поражение = 0. Командный счёт в матче — сумма очков игроков команды на соответствующих досках. Личный результат игрока — сумма его очков по всем турам.")

        this.addBoldItem("2) Вес доски (TB-Desk).", `W(d) = 1 + α·(Dmax − d)/(Dmax − 1), где d — номер доски, Dmax — число досок в матче, α = ${alpha}. Тай-брейк TB-Desk — сумма произведений очков на веса.`)

        this.addBoldItem("3) Бонус за игру чёрными (TB-Black).", `Очки, набранные чёрными, умножаются на (1 + β), β = ${beta}. Если цвет не указан, бонус не применяется, а TB-Black берётся из данных.`)

        this.addBoldItem("4) Порядок сравнения.", "Points ↓, затем TB-Desk ↓, затем TB-Black ↓, затем число побед ↓, затем алфавит.")

        this.addBoldItem("5) Проверяемость.", "Далее приведены таблицы-восстановления вкладов по доскам, матчам и цветам.")
    }

    private addTextParagraph(text: string) {
        this.setFont('Regular', 10, COLORS.BLACK)
        const lines = this.doc.splitTextToSize(text, CONTENT_WIDTH)
        this.doc.text(lines, MARGIN.LEFT, this.y)
        this.y += (lines.length * 14)
    }

    private addBoldItem(title: string, body: string) {
        this.setFont('Bold', 10, COLORS.BLACK)
        this.doc.text(title, MARGIN.LEFT, this.y)
        this.y += 14
        this.addTextParagraph(body)
        this.y += 6
    }

    private addTeamStandingsPage(data: TransformedData) {
        this.addNewPage('NoLogo')
        this.setFont('Bold', 14, COLORS.VIOLET)
        this.doc.text("Командный зачёт", MARGIN.LEFT, this.y)
        this.y += 16

        const rows = this.calculateTeamStandings(data)

        const head = [['Место', 'Команда', 'Очки', 'Победы', 'Ничьи', 'Пораж.', 'TB-Desk', 'TB-Black']]
        const body = rows.map((r, i) => [
            (i + 1).toString(),
            r.name,
            r.points.toFixed(1),
            r.wins.toString(),
            r.draws.toString(),
            r.losses.toString(),
            r.tb_desk.toFixed(2),
            r.tb_black.toFixed(2)
        ])

        this.drawTable(head, body, [45, 180, 50, 50, 50, 55, 60, 60])
    }

    private addPlayerStandingsPage(data: TransformedData) {
        this.addNewPage('Default')
        this.setFont('Bold', 14, COLORS.VIOLET)
        this.doc.text("Личный зачёт", MARGIN.LEFT, this.y)
        this.y += 16

        const rows = this.calculatePlayerStandings(data)

        const head = [['Место', 'Игрок', 'Команда', 'Доска', 'Очки', 'В', 'Н', 'П', 'TB-Desk', 'TB-Black']]
        const body = rows.map((r, i) => [
            (i + 1).toString(),
            r.full_name,
            r.team_name,
            r.desk_number.toString(),
            r.points.toFixed(1),
            r.wins.toString(),
            r.draws.toString(),
            r.losses.toString(),
            r.tb_desk.toFixed(2),
            r.tb_black.toFixed(2)
        ])

        this.drawTable(head, body, [45, 160, 140, 45, 45, 30, 30, 30, 55, 55])
    }

    private addBoardPrizesPage(data: TransformedData) {
        this.addNewPage('NoLogo')
        this.setFont('Bold', 14, COLORS.VIOLET)
        this.doc.text("Призы по доскам", MARGIN.LEFT, this.y)
        this.y += 16

        const ps = this.calculatePlayerStandings(data)
        const desks = new Set(ps.map(p => p.desk_number))
        const prizeRows: any[] = []
        const proofRows: any[] = []

        Array.from(desks).sort((a, b) => a - b).forEach(d => {
            const playersOnDesk = ps.filter(p => p.desk_number === d)
            // Sort: Points > TB-Desk > TB-Black
            playersOnDesk.sort((a, b) => {
                if (b.points !== a.points) return b.points - a.points
                if (b.tb_desk !== a.tb_desk) return b.tb_desk - a.tb_desk
                return b.tb_black - a.tb_black
            })

            const win = playersOnDesk[0]
            const run = playersOnDesk[1]

            prizeRows.push([
                d.toString(),
                win ? win.full_name : '—',
                win ? win.team_name : '—',
                win ? win.points.toFixed(1) : '—',
                run ? run.full_name : '—',
                run ? run.team_name : '—',
                run ? run.points.toFixed(1) : '—'
            ])

            if (win) proofRows.push([d, win.full_name, win.team_name, win.points.toFixed(1), win.tb_desk.toFixed(2), win.tb_black.toFixed(2)])
            if (run) proofRows.push([d, run.full_name, run.team_name, run.points.toFixed(1), run.tb_desk.toFixed(2), run.tb_black.toFixed(2)])
        })

        this.drawTable(
            [['Доска', 'Победитель', 'Команда', 'Очки', '2 место', 'Команда', 'Очки']],
            prizeRows,
            [45, 130, 140, 50, 130, 140, 50]
        )

        this.y += 8
        this.setFont('Bold', 10, COLORS.VIOLET)
        this.doc.text("Детализация по призёрам", MARGIN.LEFT, this.y)
        this.y += 10

        this.drawTable(
            [['Доска', 'Игрок', 'Команда', 'Очки', 'TB-Desk', 'TB-Black']],
            proofRows,
            [45, 150, 160, 50, 60, 60]
        )
    }

    private addRoundPages(data: TransformedData) {
        const sortedRounds = [...data.rounds].sort((a, b) => a.roundNumber - b.roundNumber)

        sortedRounds.forEach(round => {
            if (!round.matches || round.matches.length === 0) return

            this.addNewPage('NoHeaderFull')

            this.setFont('Bold', 14, COLORS.VIOLET)
            this.doc.text(`Тур ${round.roundNumber}`, MARGIN.LEFT, this.y)
            this.y += 14 + 4

            const roundPairings = data.pairings.filter(p => p.round_number === round.roundNumber)

            roundPairings.forEach(pairing => {
                const home = this.teamsById.get(pairing.team_a_id!)?.code || this.teamsById.get(pairing.team_a_id!)?.name || '—'
                const away = this.teamsById.get(pairing.team_b_id!)?.code || this.teamsById.get(pairing.team_b_id!)?.name || 'BYE'

                this.y += 10
                this.setFont('Regular', 10, COLORS.BLACK)
                this.doc.text(`${home} vs ${away} — Счёт матча: ${pairing.team_a_points.toFixed(2)} : ${pairing.team_b_points.toFixed(2)}`, MARGIN.LEFT, this.y)
                this.y += 12

                if (pairing.is_bye) {
                    this.doc.text("Нет протокола по доскам.", MARGIN.LEFT, this.y)
                    return
                }

                const boards = data.board_results.filter(b => b.pairing_id === pairing.id)
                boards.sort((a, b) => a.desk_number - b.desk_number)

                // Rows
                const rows = boards.map(b => {
                    const pA = this.playersById.get(b.player_a_id!)?.name || '—'
                    const pB = this.playersById.get(b.player_b_id!)?.name || '—'

                    // Scores relative to A/B
                    let scoreA = 0, scoreB = 0
                    if (b.a_is_black) {
                        scoreA = getBlackPoints(b.result as GameResult)
                        scoreB = getWhitePoints(b.result as GameResult)
                    } else {
                        scoreA = getWhitePoints(b.result as GameResult)
                        scoreB = getBlackPoints(b.result as GameResult)
                    }

                    const col = b.a_is_black ? 'A' : (b.b_is_black ? 'B' : '—')
                    const desk = b.desk_number || 1
                    const maxDesk = Math.max(...data.board_results.map(x => x.desk_number))
                    const w = this.deskWeight(desk, maxDesk, data.settings.alpha)

                    return [
                        desk.toString(),
                        pA,
                        pB,
                        b.result,
                        scoreA.toFixed(2),
                        scoreB.toFixed(2),
                        w.toFixed(3),
                        (scoreA * w).toFixed(3),
                        (scoreB * w).toFixed(3),
                        col
                    ]
                })

                // Add "Total" row (Итого)
                // Col indices: 0:Desk, 1:A, 2:B, 3:Result, 4:PtsA, 5:PtsB ...
                // "Итого" in Result column (3)
                // Sum A, Sum B
                const sumA = pairing.team_a_points
                const sumB = pairing.team_b_points

                const totalRow = [
                    '', '', '',
                    'Итого:',
                    sumA.toFixed(2),
                    sumB.toFixed(2),
                    '', '', '', ''
                ]
                rows.push(totalRow)

                this.drawTable(
                    [['Доска', 'А (игрок)', 'В (игрок)', 'Результат', 'Очки А', 'Очки В', 'W(d)', 'TB-Desk A', 'TB-Desk B', 'Чёрные']],
                    rows,
                    [40, 150, 150, 55, 45, 45, 45, 55, 55, 45]
                )
            })
        })
    }

    private drawTable(head: string[][], body: string[][], colWidths: number[]) {
        const totalW = colWidths.reduce((a, b) => a + b, 0)
        const scale = CONTENT_WIDTH / totalW

        const columnStyles: any = {}
        colWidths.forEach((w, i) => {
            columnStyles[i] = { cellWidth: w * scale }
        })

        autoTable(this.doc, {
            startY: this.y,
            head: head,
            body: body,
            theme: 'grid',
            styles: {
                font: 'DejaVuSerif',
                fontSize: 8.5,
                lineColor: COLORS.BLACK,
                lineWidth: 0.6,
                textColor: COLORS.BLACK,
                valign: 'middle',
                cellPadding: 4,
            },
            headStyles: {
                fillColor: COLORS.VIOLET,
                textColor: COLORS.WHITE,
                fontStyle: 'bold',
                halign: 'center'
            },
            columnStyles: columnStyles,
            didParseCell: (data) => {
                if (data.section === 'body') {
                    // Check if last row (Total)
                    const isLastRow = (data.row.index === body.length - 1)
                    // If last row, maybe custom style?
                    // User image: Total row has white background? Or normal?
                    // Image: White background, bold text?

                    if (isLastRow && (data.row.raw as string[])[3] === 'Итого:') {
                        // It is the total row
                        data.cell.styles.fillColor = COLORS.WHITE
                        // Make font bold?
                        // data.cell.styles.fontStyle = 'bold' (not supported easily in didParseCell unless pre-hook)
                        // But I can set fontStyle here usually
                    } else if (data.row.index % 2 !== 0) {
                        data.cell.styles.fillColor = COLORS.LIGHT_VIOLET
                    }
                }
            },
            margin: { left: MARGIN.LEFT, right: MARGIN.RIGHT }
        })

        this.y = (this.doc as any).lastAutoTable.finalY + 10
    }

    // ------------------------------------------------------------------------
    // DATA HELPERS
    // ------------------------------------------------------------------------
    private deskWeight(d: number, maxD: number, alpha: number) {
        if (maxD <= 1) return 1.0
        return 1.0 + alpha * (maxD - d) / (maxD - 1)
    }

    private transformData(tour: Tournament, teams: Team[], players: Player[], rounds: Round[]): TransformedData {
        const flatPairings: FlatPairing[] = []
        const flatBoards: FlatBoardResult[] = []

        const settings = DEFAULT_TB_SETTINGS

        rounds.forEach(r => {
            r.matches.forEach(m => {
                let pA = 0, pB = 0
                const teamA = m.homeTeamId
                const teamB = m.awayTeamId

                m.games.forEach(g => {
                    const res = g.result
                    if (!res) return

                    const wP = this.playersById.get(g.whitePlayerId)
                    const bP = this.playersById.get(g.blackPlayerId)
                    if (!wP || !bP) return

                    let aPoints = 0, bPoints = 0
                    const wPoints = getWhitePoints(res)
                    const bPointsVal = getBlackPoints(res)

                    let aIsBlack = false

                    if (wP.teamId === teamA) {
                        aPoints = wPoints
                        bPoints = bPointsVal
                        aIsBlack = false
                    } else {
                        aPoints = bPointsVal
                        bPoints = wPoints
                        aIsBlack = true
                    }
                    pA += aPoints
                    pB += bPoints

                    flatBoards.push({
                        id: g.id,
                        pairing_id: m.id,
                        round_id: r.id,
                        desk_number: g.deskNumber,
                        player_a_id: (wP.teamId === teamA) ? wP.id : bP.id,
                        player_b_id: (wP.teamId === teamA) ? bP.id : wP.id,
                        result: res,
                        player_a_color: (wP.teamId === teamA) ? 'white' : 'black',
                        player_b_color: (wP.teamId === teamA) ? 'black' : 'white',
                        white_player_id: g.whitePlayerId,
                        black_player_id: g.blackPlayerId,
                        a_is_black: aIsBlack,
                        b_is_black: !aIsBlack
                    })
                })

                flatPairings.push({
                    id: m.id,
                    round_id: r.id,
                    round_number: r.roundNumber,
                    team_a_id: teamA,
                    team_b_id: teamB,
                    is_bye: teamB === null,
                    team_a_points: pA,
                    team_b_points: pB
                })
            })
        })

        return {
            tournament: tour,
            teams,
            players,
            rounds,
            pairings: flatPairings,
            board_results: flatBoards,
            settings
        }
    }

    private calculateTeamStandings(data: TransformedData): TeamStandingRow[] {
        const stats = new Map<string, TeamStandingRow>()

        data.teams.forEach(t => {
            stats.set(t.id, {
                team_id: t.id,
                name: t.name,
                points: 0,
                wins: 0,
                draws: 0,
                losses: 0,
                tb_desk: 0,
                tb_black: 0
            })
        })

        const maxDesk = Math.max(1, ...data.players.map(p => p.deskNumber))
        const { alpha, beta } = data.settings
        const rankingMode = data.tournament.rankingMode || 'points'

        data.pairings.forEach(p => {
            if (p.is_bye) return
            const sA = stats.get(p.team_a_id!)
            const sB = stats.get(p.team_b_id!)
            if (!sA || !sB) return

            // Calculate Game Points (Wins) specifically for "wins" ranking mode
            const boards = data.board_results.filter(b => b.pairing_id === p.id)
            boards.forEach((b: FlatBoardResult) => {
                const dA = b.player_a_id ? (this.playersById.get(b.player_a_id)?.deskNumber || 1) : 1
                const w = this.deskWeight(dA, maxDesk, alpha)

                let ptsA = 0, ptsB = 0
                if (b.a_is_black) {
                    ptsA = getBlackPoints(b.result as GameResult)
                    ptsB = getWhitePoints(b.result as GameResult)
                } else {
                    ptsA = getWhitePoints(b.result as GameResult)
                    ptsB = getBlackPoints(b.result as GameResult)
                }

                // Board Results Summation (The "sum" requested by user)
                if (ptsA === 1) { sA.wins++; sB.losses++ }
                else if (ptsA === 0.5) { sA.draws++; sB.draws++ }
                else { sA.losses++; sB.wins++ }

                sA.tb_desk += ptsA * w
                sB.tb_desk += ptsB * w

                if (b.a_is_black) {
                    sA.tb_black += ptsA * (1 + beta)
                    sB.tb_black += ptsB
                } else {
                    sA.tb_black += ptsA
                    sB.tb_black += ptsB * (1 + beta)
                }
            })

            if (rankingMode === 'points') {
                // Ranking Mode: Match Points (Win=1, Draw=0.5, Loss=0)
                if (p.team_a_points > p.team_b_points) { sA.points += 1.0 }
                else if (p.team_b_points > p.team_a_points) { sB.points += 1.0 }
                else if (p.team_a_points > 0 || p.team_b_points > 0) { sA.points += 0.5; sB.points += 0.5 }
            } else {
                // Ranking Mode: Game Points (Sums of board points)
                sA.points += p.team_a_points
                sB.points += p.team_b_points
            }
        })

        return Array.from(stats.values()).sort((a, b) => {
            // Priority 1: Main Points (Match Points in 'points' mode, Game Points in 'wins' mode)
            if (b.points !== a.points) return b.points - a.points

            // Priority 2: TB-Desk
            if (b.tb_desk !== a.tb_desk) return b.tb_desk - a.tb_desk

            // Priority 3: TB-Black
            if (b.tb_black !== a.tb_black) return b.tb_black - a.tb_black

            // Priority 4: Secondary points (Wins in 'points' mode, Points(?) in 'wins' mode)
            if (b.wins !== a.wins) return b.wins - a.wins
            return a.name.localeCompare(b.name)
        })
    }

    private calculatePlayerStandings(data: TransformedData): PlayerStandingRow[] {
        const stats = new Map<string, PlayerStandingRow>()

        data.players.forEach(p => {
            const team = this.teamsById.get(p.teamId)
            stats.set(p.id, {
                player_id: p.id,
                full_name: p.name,
                team_id: p.teamId,
                team_name: team?.name || '',
                desk_number: p.deskNumber,
                points: 0, wins: 0, draws: 0, losses: 0,
                tb_desk: 0, tb_black: 0
            })
        })

        const maxDesk = Math.max(1, ...data.players.map(p => p.deskNumber))
        const { alpha, beta } = data.settings

        data.board_results.forEach(b => {
            const handlePlayer = (pid: string | undefined, isBlack: boolean, pts: number) => {
                if (!pid) return
                const s = stats.get(pid)
                if (!s) return

                s.points += pts
                if (pts === 1) s.wins++
                else if (pts === 0.5) s.draws++
                else s.losses++

                const w = this.deskWeight(s.desk_number, maxDesk, alpha)
                s.tb_desk += pts * w

                if (isBlack) s.tb_black += pts * (1 + beta)
                else s.tb_black += pts
            }

            let ptsA = 0, ptsB = 0
            if (b.a_is_black) {
                ptsA = getBlackPoints(b.result as GameResult)
                ptsB = getWhitePoints(b.result as GameResult)
                handlePlayer(b.player_a_id, true, ptsA)
                handlePlayer(b.player_b_id, false, ptsB)
            } else {
                ptsA = getWhitePoints(b.result as GameResult)
                ptsB = getBlackPoints(b.result as GameResult)
                handlePlayer(b.player_a_id, false, ptsA)
                handlePlayer(b.player_b_id, true, ptsB)
            }
        })

        return Array.from(stats.values()).sort((a, b) => {
            if (b.points !== a.points) return b.points - a.points
            if (b.tb_desk !== a.tb_desk) return b.tb_desk - a.tb_desk
            if (b.tb_black !== a.tb_black) return b.tb_black - a.tb_black
            if (b.wins !== a.wins) return b.wins - a.wins
            return a.full_name.localeCompare(b.full_name)
        })
    }
}
