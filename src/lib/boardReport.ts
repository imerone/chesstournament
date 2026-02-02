
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
    Tournament,
    Team,
    Player,
    Round
} from '../types'
import { fontData } from './fonts'
import { getWhitePoints, getBlackPoints } from './standings'

const PAGE = {
    W: 595.28,
    H: 841.89
}
const MARGIN = {
    LEFT: 30,
    RIGHT: 30,
    TOP: 40,
    BOTTOM: 40
}

const COLORS = {
    BLACK: '#000000',
    WHITE: '#ffffff',
}

function toRoman(num: number): string {
    const map: Record<string, number> = {
        M: 1000, CM: 900, D: 500, CD: 400, C: 100, XC: 90, L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1
    };
    let result = '';
    for (const key of Object.keys(map)) {
        while (num >= map[key]) {
            result += key;
            num -= map[key];
        }
    }
    return result;
}

export class BoardResultsReportGenerator {
    private doc: jsPDF
    private y: number = MARGIN.TOP

    constructor() {
        this.doc = new jsPDF({
            orientation: 'portrait',
            unit: 'pt',
            format: 'a4',
            compress: true
        })
        this.loadFonts()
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

    private setFont(type: 'Regular' | 'Bold', size: number = 10) {
        const fontName = 'DejaVuSerif'
        const style = type === 'Bold' ? 'bold' : 'normal'
        this.doc.setFont(fontName, style)
        this.doc.setFontSize(size)
        this.doc.setTextColor(COLORS.BLACK)
    }

    public async generate(
        tournament: Tournament,
        teams: Team[],
        players: Player[],
        rounds: Round[]
    ): Promise<jsPDF> {
        // 1. Header
        this.y = MARGIN.TOP

        this.setFont('Regular', 11)
        this.doc.text("ТУРНИРНАЯ ТАБЛИЦА", PAGE.W / 2, this.y, { align: 'center' })
        this.y += 13

        // Tournament Name - Bold
        this.setFont('Bold', 11)
        const nameLines = this.doc.splitTextToSize(tournament.name.toUpperCase(), PAGE.W - 100)
        this.doc.text(nameLines, PAGE.W / 2, this.y, { align: 'center' })
        this.y += (nameLines.length * 12)

        if (tournament.description) {
            this.setFont('Regular', 10)
            const descLines = this.doc.splitTextToSize(tournament.description.toUpperCase(), PAGE.W - 100)
            this.doc.text(descLines, PAGE.W / 2, this.y, { align: 'center' })
            this.y += (descLines.length * 11)
        }

        if (tournament.organization) {
            this.setFont('Regular', 10)
            this.doc.text(`в рамках Спартакиады «${tournament.organization.toUpperCase()}»`, PAGE.W / 2, this.y, { align: 'center' })
            this.y += 12
        }

        this.setFont('Regular', 10)
        this.doc.text(tournament.date || "", PAGE.W / 2, this.y, { align: 'center' })
        this.y += 15

        // 2. Data Processing
        const numTeams = teams.length
        const maxBoards = Math.max(1, ...players.map(p => p.deskNumber))

        // Final standings for the MESTO column
        // We calculate them first to show ranks relative to the whole tournament
        const teamResults = teams.map(team => {
            let totalGamePoints = 0
            let matchPoints = 0
            rounds.forEach(r => {
                r.matches.forEach(m => {
                    if (m.homeTeamId === team.id || m.awayTeamId === team.id) {
                        let hPts = 0, aPts = 0
                        m.games.forEach(g => {
                            if (g.result) {
                                hPts += getWhitePoints(g.result)
                                aPts += getBlackPoints(g.result)
                            }
                        })
                        const isHome = m.homeTeamId === team.id
                        const myPts = isHome ? hPts : aPts
                        const oppPts = isHome ? aPts : hPts
                        totalGamePoints += myPts
                        if (myPts > oppPts) matchPoints += 2
                        else if (myPts === oppPts && myPts > 0) matchPoints += 1
                    }
                })
            })
            return { id: team.id, totalGamePoints, matchPoints, name: team.name }
        })

        // Sort to get ranks
        teamResults.sort((a, b) => {
            if (b.totalGamePoints !== a.totalGamePoints) return b.totalGamePoints - a.totalGamePoints
            if (b.matchPoints !== a.matchPoints) return b.matchPoints - a.matchPoints
            return a.name.localeCompare(b.name)
        })

        const rankMap = new Map(teamResults.map((tr, i) => [tr.id, i + 1]))

        // Build the table rows
        const body: any[] = []

        teams.forEach((team, teamIdx) => {
            const teamNum = teamIdx + 1
            const teamPlayers = players.filter(p => p.teamId === team.id).sort((a, b) => a.deskNumber - b.deskNumber)

            // Recalculate team total based on wins only
            let teamTotalWins = 0

            // Create a block of rows for each team
            for (let b = 1; b <= maxBoards + 1; b++) {
                const isSumRow = (b === maxBoards + 1)
                const player = teamPlayers.find(p => p.deskNumber === b)

                const row: any = {
                    teamNum: teamNum,
                    teamName: team.name,
                    boardNum: isSumRow ? '' : b.toString(),
                    results: [],
                    totalPoints: 0,
                    rank: toRoman(rankMap.get(team.id) || 0)
                }

                let pWins = 0
                for (let oppIdx = 0; oppIdx < numTeams; oppIdx++) {
                    const opponent = teams[oppIdx]
                    if (opponent.id === team.id) {
                        row.results.push('')
                        continue
                    }

                    let matchResult = '-'
                    rounds.forEach(r => {
                        r.matches.forEach(m => {
                            if ((m.homeTeamId === team.id && m.awayTeamId === opponent.id) ||
                                (m.awayTeamId === team.id && m.homeTeamId === opponent.id)) {

                                if (isSumRow) {
                                    let matchWins = 0
                                    m.games.forEach(g => {
                                        if (g.result) {
                                            const isHome = m.homeTeamId === team.id
                                            const res = g.result
                                            // Check if the game result is a win or draw for the current team
                                            if (isHome) {
                                                const p = players.find(x => x.id === (g.whitePlayerId || g.blackPlayerId))
                                                if (p && p.teamId === team.id) {
                                                    if (res === '1-0' && g.whitePlayerId === p.id) matchWins++
                                                    else if (res === '0-1' && g.blackPlayerId === p.id) matchWins++
                                                    else if (res === '0.5-0.5') matchWins += 0.5
                                                }
                                            } else {
                                                const p = players.find(x => x.id === (g.whitePlayerId || g.blackPlayerId))
                                                if (p && p.teamId === team.id) {
                                                    if (res === '1-0' && g.whitePlayerId === p.id) matchWins++
                                                    else if (res === '0-1' && g.blackPlayerId === p.id) matchWins++
                                                    else if (res === '0.5-0.5') matchWins += 0.5
                                                }
                                            }
                                        }
                                    })
                                    matchResult = matchWins > 0 ? matchWins.toString() : '-'
                                } else if (player) {
                                    const game = m.games.find(g => g.whitePlayerId === player.id || g.blackPlayerId === player.id)
                                    if (game && game.result) {
                                        const res = game.result
                                        const win = (game.whitePlayerId === player.id && res === '1-0') ||
                                            (game.blackPlayerId === player.id && res === '0-1')
                                        const draw = res === '0.5-0.5'

                                        if (win) {
                                            matchResult = '1'
                                            pWins++
                                        } else if (draw) {
                                            matchResult = '½'
                                            pWins += 0.5
                                        } else {
                                            matchResult = '-'
                                        }
                                    }
                                }
                            }
                        })
                    })
                    row.results.push(matchResult)
                }

                row.totalPoints = isSumRow ? '' : (pWins > 0 ? pWins.toString() : '-')
                if (!isSumRow) teamTotalWins += pWins
                row.teamTotalWins = teamTotalWins // We'll overwrite later or use properly
                body.push(row)
            }

            // Set the correctly calculated team total for all rows in this team's block
            const startIdx = body.length - (maxBoards + 1)
            for (let i = 0; i <= maxBoards; i++) {
                body[startIdx + i].teamTotalWins = teamTotalWins
            }
        })

        // Format for autoTable
        const finalRows = body.map(r => [
            r.teamNum,
            r.teamName,
            r.boardNum,
            ...r.results,
            r.totalPoints,
            r.teamTotalWins, // Changed from r.totalTeamPoints to r.teamTotalWins
            r.rank
        ])

        // 3. Render Table
        // Custom headers to match the photo
        autoTable(this.doc, {
            startY: this.y,
            head: [
                [
                    { content: '№', rowSpan: 2 },
                    { content: 'Наименования команд', rowSpan: 2 },
                    { content: 'Д\nО\nС\nК\nА', rowSpan: 2 },
                    { content: 'ТУРЫ', colSpan: numTeams },
                    { content: 'О\nЧ\nК\nИ', rowSpan: 2 },
                    { content: 'В\nС\nЕ\nГ\nО', rowSpan: 2 },
                    { content: 'М\nЕ\nС\nТ\nО', rowSpan: 2 }
                ],
                [...teams.map((_, i) => (i + 1).toString())]
            ],
            body: finalRows,
            theme: 'grid',
            styles: {
                font: 'DejaVuSerif',
                fontSize: 8,
                cellPadding: 2,
                halign: 'center',
                valign: 'middle',
                textColor: [0, 0, 0],
                lineColor: [0, 0, 0],
                lineWidth: 0.5
            },
            headStyles: {
                fillColor: [255, 255, 255],
                fontStyle: 'bold',
                lineWidth: 0.5,
                fontSize: 8
            },
            columnStyles: {
                0: { cellWidth: 20 }, // №
                1: { halign: 'left', cellWidth: 95 }, // Наименования команд
                2: { cellWidth: 25 }, // ДOСКA
            },
            didParseCell: (data) => {
                const rowIdx = data.row.index
                const numRowsPerTeam = maxBoards + 1
                const innerRow = rowIdx % numRowsPerTeam

                // Merging team info
                if (data.section === 'body') {
                    if (data.column.index === 0 || data.column.index === 1 || data.column.index === numTeams + 4 || data.column.index === numTeams + 5) {
                        if (innerRow === 0) {
                            data.cell.rowSpan = numRowsPerTeam
                        } else {
                            data.cell.text = ['']
                        }
                    }

                    // Match sum row styling
                    if (innerRow === maxBoards) {
                        data.cell.styles.fillColor = [245, 245, 245]
                        if (data.column.index === 2) {
                            data.cell.text = [''] // Empty cell for board num in sum row
                        }
                    }
                }
            },
            margin: { left: MARGIN.LEFT, right: MARGIN.RIGHT }
        })

        this.y = (this.doc as any).lastAutoTable.finalY + 20

        // 4. Footer
        this.setFont('Bold', 9)
        this.doc.text("Судья соревновании: ____________________", MARGIN.LEFT, this.y)
        this.doc.text(tournament.arbiter, PAGE.W - MARGIN.RIGHT, this.y, { align: 'right' })

        return this.doc
    }
}
