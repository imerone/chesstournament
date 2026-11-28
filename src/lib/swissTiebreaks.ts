// ============================================================================
// SWISS TIEBREAKERS
// ============================================================================
// Implements standard Swiss tournament tiebreakers:
// - Buchholz (sum of opponents' scores / FIDE Art. 16 virtual adjustments)
// - Buchholz Cut-1 (drop lowest opponent contribution)
// - Median Buchholz (drop highest and lowest contributions)
// - Sonneborn-Berger (weighted by settled match results)
// - Cumulative (running total of round scores)
// - Direct Encounter (head-to-head settled result)
// - Wins (total match wins)
// Plus transparent per-round Buchholz breakdown sharing exact standings logic.
// ============================================================================

import type {
    Tournament,
    Team,
    Player,
    SwissTiebreak,
} from '../types'
import {
    computeSwissScores,
    evaluateTeamMatchOutcome,
    resolveIsHomeWhite,
    type SwissScore,
} from './swiss'

// ============================================================================
// TYPES
// ============================================================================

export interface SwissTiebreakValues {
    teamId: string
    points: number
    buchholz: number
    buchholzCut1: number
    medianBuchholz: number
    sonnebornBerger: number
    cumulative: number
    wins: number
}

export interface DirectEncounterResult {
    played: boolean
    result: 'win' | 'loss' | 'draw' | null
    points: number
}

export interface TeamBuchholzRoundEntry {
    roundNumber: number
    opponentTeamId: string | null
    opponentName: string
    opponentCode: string
    matchScoreText: string
    opponentFinalPoints: number
    buchholzContribution: number
    droppedInCut1: boolean
    isBye: boolean
    isUnplayed: boolean
    isForfeit: boolean
    isVirtualAdjustment: boolean
}

export interface TeamBuchholzBreakdown {
    teamId: string
    teamName: string
    teamCode: string
    points: number
    buchholz: number
    buchholzCut1: number
    medianBuchholz: number
    droppedContribution: number
    droppedOpponentName: string | null
    droppedRoundNumber: number | null
    unplayedMode: 'fide_virtual' | 'actual_points'
    entries: TeamBuchholzRoundEntry[]
}

// ============================================================================
// STANDALONE BUCHHOLZ HELPERS (Map<string, SwissScore> API preserved)
// ============================================================================

/**
 * Calculate raw Buchholz score from precomputed Swiss scores.
 */
export function calculateBuchholz(
    teamId: string,
    scores: Map<string, SwissScore>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore) return 0

    let buchholz = 0
    for (const oppId of teamScore.opponents) {
        const oppScore = scores.get(oppId)
        if (oppScore) {
            buchholz += oppScore.points
        }
    }

    return buchholz
}

/**
 * Calculate Buchholz Cut-1 score from precomputed Swiss scores.
 */
export function calculateBuchholzCut1(
    teamId: string,
    scores: Map<string, SwissScore>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore || teamScore.opponents.length === 0) return 0

    const opponentScores: number[] = []
    for (const oppId of teamScore.opponents) {
        const oppScore = scores.get(oppId)
        if (oppScore) {
            opponentScores.push(oppScore.points)
        }
    }

    if (opponentScores.length <= 1) {
        return opponentScores[0] || 0
    }

    opponentScores.sort((a, b) => a - b)
    opponentScores.shift()

    return opponentScores.reduce((sum, pts) => sum + pts, 0)
}

/**
 * Calculate Median Buchholz score from precomputed Swiss scores.
 */
export function calculateMedianBuchholz(
    teamId: string,
    scores: Map<string, SwissScore>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore || teamScore.opponents.length === 0) return 0

    const opponentScores: number[] = []
    for (const oppId of teamScore.opponents) {
        const oppScore = scores.get(oppId)
        if (oppScore) {
            opponentScores.push(oppScore.points)
        }
    }

    if (opponentScores.length <= 2) {
        return opponentScores.reduce((sum, pts) => sum + pts, 0)
    }

    opponentScores.sort((a, b) => a - b)
    opponentScores.shift()
    opponentScores.pop()

    return opponentScores.reduce((sum, pts) => sum + pts, 0)
}

// ============================================================================
// AUTHORITATIVE TEAM BUCHHOLZ ENGINE WITH TRANSPARENT BREAKDOWN
// ============================================================================

function buildPlayerTeamMap(players?: Player[]): Map<string, string> {
    const map = new Map<string, string>()
    if (players) {
        for (const p of players) {
            map.set(p.id, p.teamId)
        }
    }
    return map
}

/**
 * Calculate full per-round Team Buchholz details honoring unplayedBuchholzMode
 * ('fide_virtual' FIDE C.07 Art. 16 vs 'actual_points').
 */
export function calculateTeamBuchholzDetails(
    tournament: Tournament,
    teams: Team[],
    players?: Player[]
): Map<string, TeamBuchholzBreakdown> {
    const scores = computeSwissScores(tournament, teams, players)
    const playerTeamMap = buildPlayerTeamMap(players)
    const colorMode = tournament.colorMode || 'alternating'
    const pointsCfg = tournament.swiss?.points || { win: 1, draw: 0.5, loss: 0 }
    const byePts = tournament.swiss?.byeHandling?.points ?? pointsCfg.win
    const unplayedMode: 'fide_virtual' | 'actual_points' =
        tournament.swiss?.unplayedBuchholzMode || 'fide_virtual'

    const teamMap = new Map(teams.map(t => [t.id, t]))
    const orderedRounds = [...tournament.rounds].sort((a, b) => a.roundNumber - b.roundNumber)

    // Build chronological match ledger per team (including historically referenced withdrawn teams)
    interface TeamRoundLedgerEntry {
        roundNumber: number
        opponentTeamId: string | null
        matchScoreText: string
        pointsEarned: number
        isBye: boolean
        isUnplayed: boolean
        isForfeitNoOtb: boolean
        isForfeitAny: boolean
    }

    const ledger = new Map<string, TeamRoundLedgerEntry[]>()
    for (const id of scores.keys()) {
        ledger.set(id, [])
    }

    for (const round of orderedRounds) {
        const appeared = new Set<string>()
        let hasSettled = false

        for (const match of round.matches) {
            const evalRes = evaluateTeamMatchOutcome(match, playerTeamMap, colorMode)
            if (evalRes.resolution === 'unfinished') continue

            hasSettled = true
            if (match.awayTeamId === null) {
                appeared.add(match.homeTeamId)
                const isUnplayed = evalRes.resolution === 'unplayed'
                ledger.get(match.homeTeamId)?.push({
                    roundNumber: round.roundNumber,
                    opponentTeamId: null,
                    matchScoreText: isUnplayed ? 'UNPLAYED' : 'BYE',
                    pointsEarned: isUnplayed ? 0 : byePts,
                    isBye: !isUnplayed,
                    isUnplayed,
                    isForfeitNoOtb: false,
                    isForfeitAny: false,
                })
                continue
            }

            appeared.add(match.homeTeamId)
            appeared.add(match.awayTeamId)

            const isForfeitNoOtb = !evalRes.hasOtbGame && (evalRes.hasForfeitGame || evalRes.resolution === 'double_forfeit')
            const fSuffix = isForfeitNoOtb ? 'F' : ''
            let homePts = 0
            let awayPts = 0
            let isUnplayed = false

            switch (evalRes.resolution) {
                case 'home_win':
                    homePts = pointsCfg.win
                    awayPts = pointsCfg.loss
                    break
                case 'away_win':
                    homePts = pointsCfg.loss
                    awayPts = pointsCfg.win
                    break
                case 'draw':
                    homePts = pointsCfg.draw
                    awayPts = pointsCfg.draw
                    break
                case 'double_forfeit':
                    homePts = pointsCfg.loss
                    awayPts = pointsCfg.loss
                    break
                case 'unplayed':
                    isUnplayed = true
                    break
            }

            ledger.get(match.homeTeamId)?.push({
                roundNumber: round.roundNumber,
                opponentTeamId: match.awayTeamId,
                matchScoreText: isUnplayed ? 'UNPLAYED' : `${evalRes.homeBoardPoints}–${evalRes.awayBoardPoints}${fSuffix}`,
                pointsEarned: homePts,
                isBye: false,
                isUnplayed,
                isForfeitNoOtb,
                isForfeitAny: evalRes.hasForfeitGame,
            })

            ledger.get(match.awayTeamId)?.push({
                roundNumber: round.roundNumber,
                opponentTeamId: match.homeTeamId,
                matchScoreText: isUnplayed ? 'UNPLAYED' : `${evalRes.awayBoardPoints}–${evalRes.homeBoardPoints}${fSuffix}`,
                pointsEarned: awayPts,
                isBye: false,
                isUnplayed,
                isForfeitNoOtb,
                isForfeitAny: evalRes.hasForfeitGame,
            })
        }

        // Track missed rounds (e.g., team withdrew mid-tournament) for FIDE Art. 16.3.2
        if (hasSettled) {
            for (const [id, entries] of ledger) {
                if (!appeared.has(id)) {
                    entries.push({
                        roundNumber: round.roundNumber,
                        opponentTeamId: null,
                        matchScoreText: 'UNPLAYED',
                        pointsEarned: 0,
                        isBye: false,
                        isUnplayed: true,
                        isForfeitNoOtb: false,
                        isForfeitAny: false,
                    })
                }
            }
        }
    }

    // FIDE C.07 Art. 16.3.2 adjusted opponent points (trailing unplayed/withdrawn rounds = draw)
    const rawPoints = new Map<string, number>()
    const adjustedPoints = new Map<string, number>()

    for (const [teamId, entries] of ledger) {
        const sortedEntries = [...entries].sort((a, b) => a.roundNumber - b.roundNumber)
        const raw = scores.get(teamId)?.points ?? 0
        rawPoints.set(teamId, raw)

        let lastActiveIdx = -1
        for (let i = sortedEntries.length - 1; i >= 0; i--) {
            if (!sortedEntries[i].isUnplayed) {
                lastActiveIdx = i
                break
            }
        }

        let adj = 0
        for (let i = 0; i < sortedEntries.length; i++) {
            const e = sortedEntries[i]
            if (e.isUnplayed && i > lastActiveIdx) {
                adj += pointsCfg.draw
            } else {
                adj += e.pointsEarned
            }
        }
        adjustedPoints.set(teamId, adj)
    }

    const result = new Map<string, TeamBuchholzBreakdown>()
    for (const [teamId, s] of scores) {
        const team = teamMap.get(teamId)
        const myRaw = rawPoints.get(teamId) ?? s.points
        const sortedEntries = [...(ledger.get(teamId) || [])].sort((a, b) => a.roundNumber - b.roundNumber)

        // Include entries for rounds where the team actually had a settled match or BYE
        const playedOrPaired = sortedEntries.filter(
            e => e.opponentTeamId !== null || e.isBye || e.matchScoreText === 'UNPLAYED'
        )
        // Determine whether unplayed round happened AFTER team became inactive (withdrawn) vs active BYE/unplayed
        let lastActiveRound = 0
        for (const e of sortedEntries) {
            if (!e.isUnplayed) lastActiveRound = Math.max(lastActiveRound, e.roundNumber)
        }

        const bhEntries: TeamBuchholzRoundEntry[] = []
        for (const e of playedOrPaired) {
            // Trailing missed rounds after withdrawal are not own-paired opponents
            if (e.opponentTeamId === null && e.isUnplayed && e.roundNumber > lastActiveRound) {
                continue
            }

            const oppTeam = e.opponentTeamId ? teamMap.get(e.opponentTeamId) : undefined
            const oppRaw = e.opponentTeamId ? (rawPoints.get(e.opponentTeamId) ?? 0) : 0
            const oppAdj = e.opponentTeamId ? (adjustedPoints.get(e.opponentTeamId) ?? oppRaw) : 0

            let contrib = 0
            let isVirtual = false
            if (unplayedMode === 'fide_virtual') {
                if (e.isBye || e.isUnplayed || e.isForfeitNoOtb || !e.opponentTeamId) {
                    contrib = myRaw
                    isVirtual = true
                } else {
                    contrib = oppAdj
                    isVirtual = Math.abs(oppAdj - oppRaw) > 1e-9
                }
            } else {
                contrib = e.opponentTeamId ? oppRaw : 0
            }

            bhEntries.push({
                roundNumber: e.roundNumber,
                opponentTeamId: e.opponentTeamId,
                opponentName: oppTeam?.name || (e.isBye ? 'BYE' : e.opponentTeamId ? e.opponentTeamId : 'Unplayed'),
                opponentCode: oppTeam?.code || (e.isBye ? 'BYE' : e.opponentTeamId || '—'),
                matchScoreText: e.matchScoreText,
                opponentFinalPoints: oppRaw,
                buchholzContribution: contrib,
                droppedInCut1: false,
                isBye: e.isBye,
                isUnplayed: e.isUnplayed,
                isForfeit: e.isForfeitAny || e.isForfeitNoOtb,
                isVirtualAdjustment: isVirtual,
            })
        }

        const buchholz = bhEntries.reduce((sum, item) => sum + item.buchholzContribution, 0)
        let buchholzCut1 = buchholz
        let droppedContribution = 0
        let droppedOpponentName: string | null = null
        let droppedRoundNumber: number | null = null

        if (bhEntries.length > 1) {
            let minIdx = 0
            for (let i = 1; i < bhEntries.length; i++) {
                if (bhEntries[i].buchholzContribution < bhEntries[minIdx].buchholzContribution) {
                    minIdx = i
                }
            }
            droppedContribution = bhEntries[minIdx].buchholzContribution
            droppedOpponentName = bhEntries[minIdx].opponentName
            droppedRoundNumber = bhEntries[minIdx].roundNumber
            bhEntries[minIdx] = { ...bhEntries[minIdx], droppedInCut1: true }
            buchholzCut1 = buchholz - droppedContribution
        }

        let medianBuchholz = buchholz
        if (bhEntries.length > 2) {
            const vals = bhEntries.map(x => x.buchholzContribution).sort((a, b) => a - b)
            vals.shift()
            vals.pop()
            medianBuchholz = vals.reduce((sum, v) => sum + v, 0)
        }

        result.set(teamId, {
            teamId,
            teamName: team?.name || teamId,
            teamCode: team?.code || teamId,
            points: myRaw,
            buchholz: Number(buchholz.toFixed(4)),
            buchholzCut1: Number(buchholzCut1.toFixed(4)),
            medianBuchholz: Number(medianBuchholz.toFixed(4)),
            droppedContribution: Number(droppedContribution.toFixed(4)),
            droppedOpponentName,
            droppedRoundNumber,
            unplayedMode,
            entries: bhEntries,
        })
    }

    return result
}

// ============================================================================
// OTHER SWISS TIEBREAKS (SB, CUMULATIVE, DIRECT ENCOUNTER)
// ============================================================================

/**
 * Calculate Sonneborn-Berger score across settled matches.
 * - Win: +1.0 * opponent score
 * - Draw: +0.5 * opponent score
 * - Loss / 0-0F Double Forfeit / Unplayed / Unfinished: 0
 */
export function calculateSonnebornBerger(
    teamId: string,
    tournament: Tournament,
    scores: Map<string, SwissScore>,
    playerTeamMap?: Map<string, string>
): number {
    const teamScore = scores.get(teamId)
    if (!teamScore) return 0

    const pMap = playerTeamMap || new Map<string, string>()
    const colorMode = tournament.colorMode || 'alternating'
    let sb = 0

    for (const round of tournament.rounds) {
        for (const match of round.matches) {
            if (match.awayTeamId === null || match.awayTeamId === '_pending') continue

            const ourTeamIsHome = match.homeTeamId === teamId
            const ourTeamIsAway = match.awayTeamId === teamId
            if (!ourTeamIsHome && !ourTeamIsAway) continue

            const evalRes = evaluateTeamMatchOutcome(match, pMap, colorMode)
            if (evalRes.resolution === 'unfinished' || evalRes.resolution === 'unplayed' || evalRes.resolution === 'double_forfeit') {
                continue
            }

            const opponentId = ourTeamIsHome ? match.awayTeamId : match.homeTeamId
            const opponentScore = scores.get(opponentId)
            if (!opponentScore) continue

            const isWin =
                (ourTeamIsHome && evalRes.resolution === 'home_win') ||
                (ourTeamIsAway && evalRes.resolution === 'away_win')

            if (isWin) {
                sb += opponentScore.points
            } else if (evalRes.resolution === 'draw') {
                sb += opponentScore.points * 0.5
            }
        }
    }

    return sb
}

/**
 * Calculate Cumulative score (sum of running totals across settled rounds).
 */
export function calculateCumulative(
    teamId: string,
    tournament: Tournament,
    config: { win: number; draw: number; loss: number },
    playerTeamMap?: Map<string, string>
): number {
    const pMap = playerTeamMap || new Map<string, string>()
    const colorMode = tournament.colorMode || 'alternating'
    const byePts = tournament.swiss?.byeHandling?.points ?? config.win
    const orderedRounds = [...tournament.rounds].sort((a, b) => a.roundNumber - b.roundNumber)

    let cumulative = 0
    let runningPoints = 0

    for (const round of orderedRounds) {
        for (const match of round.matches) {
            const ourTeamIsHome = match.homeTeamId === teamId
            const ourTeamIsAway = match.awayTeamId === teamId
            if (!ourTeamIsHome && !ourTeamIsAway) continue

            const evalRes = evaluateTeamMatchOutcome(match, pMap, colorMode)
            if (evalRes.resolution === 'unfinished' || evalRes.resolution === 'unplayed') continue

            if (evalRes.resolution === 'bye') {
                runningPoints += byePts
                cumulative += runningPoints
                continue
            }

            if (
                (ourTeamIsHome && evalRes.resolution === 'home_win') ||
                (ourTeamIsAway && evalRes.resolution === 'away_win')
            ) {
                runningPoints += config.win
            } else if (evalRes.resolution === 'draw') {
                runningPoints += config.draw
            } else {
                runningPoints += config.loss
            }

            cumulative += runningPoints
        }
    }

    return cumulative
}

/**
 * Calculate Direct Encounter result between two teams across settled matches.
 */
export function calculateDirectEncounter(
    teamA: string,
    teamB: string,
    tournament: Tournament,
    playerTeamMap?: Map<string, string>
): DirectEncounterResult {
    const pMap = playerTeamMap || new Map<string, string>()
    const colorMode = tournament.colorMode || 'alternating'

    for (const round of tournament.rounds) {
        for (const match of round.matches) {
            if (match.awayTeamId === null || match.awayTeamId === '_pending') continue

            const isMatchAB =
                (match.homeTeamId === teamA && match.awayTeamId === teamB) ||
                (match.homeTeamId === teamB && match.awayTeamId === teamA)

            if (!isMatchAB) continue

            const evalRes = evaluateTeamMatchOutcome(match, pMap, colorMode)
            if (evalRes.resolution === 'unfinished' || evalRes.resolution === 'unplayed') continue
            // FIDE Art. 6 excludes unplayed / double-forfeit only matches from deciding direct encounter win
            if (evalRes.resolution === 'double_forfeit') {
                return { played: false, result: null, points: 0 }
            }

            const teamAIsHome = match.homeTeamId === teamA
            if (evalRes.resolution === 'draw') {
                return { played: true, result: 'draw', points: 0.5 }
            }
            const aWon =
                (teamAIsHome && evalRes.resolution === 'home_win') ||
                (!teamAIsHome && evalRes.resolution === 'away_win')

            return {
                played: true,
                result: aWon ? 'win' : 'loss',
                points: aWon ? 1 : 0,
            }
        }
    }

    return { played: false, result: null, points: 0 }
}

/**
 * Calculate all tiebreak values for all teams.
 */
export function calculateAllTiebreaks(
    tournament: Tournament,
    teams: Team[],
    players?: Player[]
): Map<string, SwissTiebreakValues> {
    const scores = computeSwissScores(tournament, teams, players)
    const buchholzDetails = calculateTeamBuchholzDetails(tournament, teams, players)
    const config = tournament.swiss?.points || { win: 1, draw: 0.5, loss: 0 }
    const tiebreaks = new Map<string, SwissTiebreakValues>()
    const playerTeamMap = buildPlayerTeamMap(players)

    void resolveIsHomeWhite

    for (const team of teams) {
        const teamScore = scores.get(team.id)
        const bh = buchholzDetails.get(team.id)

        tiebreaks.set(team.id, {
            teamId: team.id,
            points: teamScore?.points || 0,
            buchholz: bh?.buchholz ?? calculateBuchholz(team.id, scores),
            buchholzCut1: bh?.buchholzCut1 ?? calculateBuchholzCut1(team.id, scores),
            medianBuchholz: bh?.medianBuchholz ?? calculateMedianBuchholz(team.id, scores),
            sonnebornBerger: calculateSonnebornBerger(team.id, tournament, scores, playerTeamMap),
            cumulative: calculateCumulative(team.id, tournament, config, playerTeamMap),
            wins: teamScore?.wins || 0,
        })
    }

    return tiebreaks
}

/**
 * Compare two teams using the tournament's tiebreak order.
 * Returns negative if A ranks ahead of B, positive if B ahead of A, 0 if tied.
 */
export function compareTiebreaks(
    teamAId: string,
    teamBId: string,
    tiebreaks: Map<string, SwissTiebreakValues>,
    tiebreakOrder: SwissTiebreak[],
    tournament: Tournament,
    players?: Player[]
): number {
    const a = tiebreaks.get(teamAId)
    const b = tiebreaks.get(teamBId)

    if (!a || !b) return 0

    const playerTeamMap = buildPlayerTeamMap(players)

    if (b.points !== a.points) {
        return b.points - a.points
    }

    for (const tiebreak of tiebreakOrder) {
        let diff = 0

        switch (tiebreak) {
            case 'buchholz':
                diff = b.buchholz - a.buchholz
                break
            case 'buchholz_cut1':
                diff = b.buchholzCut1 - a.buchholzCut1
                break
            case 'median_buchholz':
                diff = b.medianBuchholz - a.medianBuchholz
                break
            case 'sonneborn_berger':
                diff = b.sonnebornBerger - a.sonnebornBerger
                break
            case 'cumulative':
                diff = b.cumulative - a.cumulative
                break
            case 'direct_encounter': {
                const de = calculateDirectEncounter(teamAId, teamBId, tournament, playerTeamMap)
                if (de.played) {
                    if (de.result === 'win') diff = -1
                    else if (de.result === 'loss') diff = 1
                }
                break
            }
            case 'wins':
                diff = b.wins - a.wins
                break
            case 'drawing_of_lots': {
                const lots = tournament.swiss?.drawingOfLots || []
                for (const decision of lots) {
                    const idxA = decision.orderedEntityIds.indexOf(teamAId)
                    const idxB = decision.orderedEntityIds.indexOf(teamBId)
                    if (idxA !== -1 && idxB !== -1 && idxA !== idxB) {
                        diff = idxA - idxB
                        break
                    }
                }
                break
            }
        }

        if (Math.abs(diff) > 1e-9) return diff
    }

    return 0
}

/**
 * Sort teams by Swiss standings (points + tiebreakers).
 */
export function sortBySwissStandings(
    teams: Team[],
    tournament: Tournament,
    players?: Player[]
): Team[] {
    const tiebreakOrder = tournament.swiss?.tiebreakOrder ||
        ['buchholz', 'sonneborn_berger', 'wins'] as SwissTiebreak[]
    const tiebreaks = calculateAllTiebreaks(tournament, teams, players)

    return [...teams].sort((a, b) =>
        compareTiebreaks(a.id, b.id, tiebreaks, tiebreakOrder, tournament, players)
    )
}

// ============================================================================
// EXPORTS
// ============================================================================

export const SwissTiebreaks = {
    calculateBuchholz,
    calculateBuchholzCut1,
    calculateMedianBuchholz,
    calculateTeamBuchholzDetails,
    calculateSonnebornBerger,
    calculateCumulative,
    calculateDirectEncounter,
    calculateAllTiebreaks,
    compareTiebreaks,
    sortBySwissStandings,
}
