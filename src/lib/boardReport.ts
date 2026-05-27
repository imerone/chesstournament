
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
    Tournament,
    Team,
    Player,
    Round
} from '../types'
import { fontData } from './fonts'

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
        const maxBoards = Math.max(1, ...players.map(p => p.deskNumber))

        // Constants for tiebreaker calculations
        const ALPHA = 0.50  // Board weight coefficient
        const BETA = 0.10   // Black color bonus coefficient

        // Board weight function: W(d) = 1 + α·(Dmax − d)/(Dmax − 1)
        const getBoardWeight = (deskNumber: number): number => {
            if (maxBoards === 1) return 1
            return 1 + ALPHA * (maxBoards - deskNumber) / (maxBoards - 1)
        }

        // Final standings for the MESTO column using fair ranking methodology:
        // 1) Points (Win=1, Draw=0.5, Loss=0)
        // 2) TB-Desk (weighted by board number)
        // 3) TB-Black (bonus for playing as black)
        // 4) Number of wins
        // 5) Alphabetical
        const teamResults = teams.map(team => {
            let totalGamePoints = 0
            let tbDesk = 0      // Weighted desk tiebreaker
            let tbBlack = 0     // Black color bonus tiebreaker
            let totalWins = 0   // Number of wins

            const teamPlayersList = players.filter(p => p.teamId === team.id)

            for (const r of rounds) {
                for (const m of r.matches) {
                    // Skip bye matches
                    if (m.awayTeamId === null) continue

                    if (m.homeTeamId === team.id || m.awayTeamId === team.id) {
                        // Process each game in the match
                        m.games.forEach(g => {
                            if (g.result) {
                                const whitePlayer = teamPlayersList.find(p => p.id === g.whitePlayerId)
                                const blackPlayer = teamPlayersList.find(p => p.id === g.blackPlayerId)

                                let gamePoints = 0
                                let isBlack = false
                                let deskNumber = 1

                                if (whitePlayer) {
                                    // Our team played as white
                                    deskNumber = whitePlayer.deskNumber
                                    if (g.result === '1-0') {
                                        gamePoints = 1
                                        totalWins++
                                    } else if (g.result === '0.5-0.5') {
                                        gamePoints = 0.5
                                    }
                                } else if (blackPlayer) {
                                    // Our team played as black
                                    deskNumber = blackPlayer.deskNumber
                                    isBlack = true
                                    if (g.result === '0-1') {
                                        gamePoints = 1
                                        totalWins++
                                    } else if (g.result === '0.5-0.5') {
                                        gamePoints = 0.5
                                    }
                                }

                                // Add to total points
                                totalGamePoints += gamePoints

                                // Add to TB-Desk (weighted by board)
                                const boardWeight = getBoardWeight(deskNumber)
                                tbDesk += gamePoints * boardWeight

                                // Add to TB-Black (bonus for black)
                                if (isBlack) {
                                    tbBlack += gamePoints * (1 + BETA)
                                }
                            }
                        })
                    }
                }
            }
            return {
                id: team.id,
                totalGamePoints,
                tbDesk,
                tbBlack,
                totalWins,
                name: team.name
            }
        })

        // Sort using fair ranking: Points ↓ → TB-Desk ↓ → TB-Black ↓ → Wins ↓ → Alphabetical
        teamResults.sort((a, b) => {
            // 1. Total points (descending)
            if (b.totalGamePoints !== a.totalGamePoints) return b.totalGamePoints - a.totalGamePoints
            // 2. TB-Desk weighted score (descending)
            if (b.tbDesk !== a.tbDesk) return b.tbDesk - a.tbDesk
            // 3. TB-Black bonus (descending)
            if (b.tbBlack !== a.tbBlack) return b.tbBlack - a.tbBlack
            // 4. Number of wins (descending)
            if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins
            // 5. Alphabetical (ascending)
            return a.name.localeCompare(b.name)
        })

        const rankMap = new Map(teamResults.map((tr, i) => [tr.id, i + 1]))

        const numRounds = rounds.length

        // Build the table rows - iterate by ROUND, not by opponent
        const body: any[] = []

        teams.forEach((team, teamIdx) => {
            const teamNum = teamIdx + 1
            const teamPlayers = players.filter(p => p.teamId === team.id).sort((a, b) => a.deskNumber - b.deskNumber)

            // Calculate team match-level wins
            let teamMatchWins = 0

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

                // Iterate through each ROUND (not opponent)
                for (let roundIdx = 0; roundIdx < numRounds; roundIdx++) {
                    const round = rounds[roundIdx]

                    // Find the match for this team in this round
                    const match = round.matches.find(m =>
                        m.homeTeamId === team.id || m.awayTeamId === team.id
                    )

                    // If no match found or it's a bye (awayTeamId is null and this team is home)
                    if (!match || (match.awayTeamId === null && match.homeTeamId === team.id)) {
                        // This team has a bye in this round
                        row.results.push('-')
                        continue
                    }

                    let matchResult = '-'

                    if (isSumRow) {
                        // Sum row: calculate match outcome (team-level W/D/L)
                        let teamPoints = 0
                        let opponentPoints = 0
                        let hasResult = false
                        match.games.forEach(g => {
                            if (g.result) {
                                hasResult = true
                                const res = g.result
                                const whitePlayer = players.find(x => x.id === g.whitePlayerId)
                                const blackPlayer = players.find(x => x.id === g.blackPlayerId)

                                if (whitePlayer && whitePlayer.teamId === team.id) {
                                    if (res === '1-0') { teamPoints += 1 }
                                    else if (res === '0.5-0.5') { teamPoints += 0.5; opponentPoints += 0.5 }
                                    else if (res === '0-1') { opponentPoints += 1 }
                                } else if (blackPlayer && blackPlayer.teamId === team.id) {
                                    if (res === '0-1') { teamPoints += 1 }
                                    else if (res === '0.5-0.5') { teamPoints += 0.5; opponentPoints += 0.5 }
                                    else if (res === '1-0') { opponentPoints += 1 }
                                }
                            }
                        })
                        if (hasResult) {
                            if (teamPoints > opponentPoints) {
                                matchResult = 'В'  // Win
                                teamMatchWins++
                            } else if (teamPoints === opponentPoints) {
                                matchResult = 'Н'  // Draw
                            } else {
                                matchResult = 'П'  // Loss
                            }
                        }
                    } else if (player) {
                        // Player row: find this player's game in the match
                        const game = match.games.find(g => g.whitePlayerId === player.id || g.blackPlayerId === player.id)
                        if (game && game.result) {
                            const res = game.result
                            const win = (game.whitePlayerId === player.id && res === '1-0') ||
                                (game.blackPlayerId === player.id && res === '0-1')
                            const draw = res === '0.5-0.5'

                            if (win) {
                                matchResult = '1'
                                pWins += 1
                            } else if (draw) {
                                matchResult = '½'
                                pWins += 0.5
                            } else {
                                matchResult = '0'
                            }
                        }
                    }

                    row.results.push(matchResult)
                }

                row.totalPoints = isSumRow ? '' : (pWins > 0 ? (pWins % 1 === 0 ? pWins.toString() : pWins.toFixed(1)) : '-')
                row.teamTotalWins = teamMatchWins
                body.push(row)
            }

            // Set the final match wins count for all rows in this team's block
            const startIdx = body.length - (maxBoards + 1)
            for (let i = 0; i <= maxBoards; i++) {
                body[startIdx + i].teamTotalWins = teamMatchWins.toString()
            }
        })

        // Format for autoTable
        const finalRows = body.map(r => [
            r.teamNum,
            r.teamName,
            r.boardNum,
            ...r.results,
            r.totalPoints,
            r.teamTotalWins,
            r.rank
        ])

        // 3. Render Table
        // Custom headers - columns are now ROUNDS, not opponents
        autoTable(this.doc, {
            startY: this.y,
            head: [
                [
                    { content: '№', rowSpan: 2 },
                    { content: 'Наименования команд', rowSpan: 2 },
                    { content: 'Д\nО\nС\nК\nА', rowSpan: 2 },
                    { content: 'ТУРЫ', colSpan: numRounds },
                    { content: 'О\nЧ\nК\nИ', rowSpan: 2 },
                    { content: 'В\nС\nЕ\nГ\nО', rowSpan: 2 },
                    { content: 'М\nЕ\nС\nТ\nО', rowSpan: 2 }
                ],
                [...rounds.map((_, i) => (i + 1).toString())]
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
                    if (data.column.index === 0 || data.column.index === 1 || data.column.index === numRounds + 4 || data.column.index === numRounds + 5) {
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
