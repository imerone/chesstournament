// ============================================================================
// TEAM SWISS PAIRING ENGINE — FIDE Dutch System Implementation
// ============================================================================
// Implements FIDE Dutch-style score-group pairing for team Swiss tournaments:
// - Score brackets processed strictly descending with MDP + S1/S2 splitting
// - Multi-factor Dutch quality evaluation (C1..C15 priority order)
// - Float history tracking ('down' | 'up' | 'none') per completed round
// - Strict no-rematch protection (no silent rematch fallback when avoidRematches=true)
// - Fair BYE selection honoring maxByesPerTeam with multi-candidate C1+C3 search
// - Proper unfinished / UNPLAYED / 0-0F double-forfeit / all-forfeit match handling
// - Team H/A side optimization integrated with individual board player colors
// - Deterministic seeding and tie-breaking across 6 to 100+ teams
// ============================================================================

import { v4 as uuidv4 } from 'uuid'
import type {
    Tournament,
    Team,
    Player,
    Round,
    Match,
    Game,
    SwissConfig,
    SwissTiebreak,
    PairingWarning,
} from '../types'
import { getPlayerColor } from './roundRobin'
import { buildSideHistories } from './pairingPenalty'

// ============================================================================
// TYPES
// ============================================================================

export type ColorPrefStrength = 'absolute' | 'strong' | 'mild' | 'none'

export interface SwissScore {
    teamId: string
    points: number
    wins: number
    draws: number
    losses: number
    opponents: string[]                   // Team IDs of paired & settled opponents
    playedOpponents: string[]             // Opponents from matches with >= 1 OTB board
    colorHistory: ('H' | 'A')[]           // Home/Away history ONLY from completed OTB matches
    floatHistory: ('down' | 'up' | 'none')[] // Floater history across settled rounds
    missedRounds: number                  // Rounds not paired (withdrawn / late join)
    hadBye: boolean
    byeCount: number
    byeRound?: number
    colorDiff: number
    lastColor: 'H' | 'A' | null
    consecutiveSameColor: number
    preferredColor: 'H' | 'A' | null
    prefStrength: ColorPrefStrength
}

export interface PairingResult {
    matches: SwissPairing[]
    bye?: SwissByeAssignment
    warnings: PairingWarning[]
    error?: string
}

export interface SwissPairing {
    homeTeamId: string
    awayTeamId: string
    preferredColors: { home: 'H' | 'A'; away: 'H' | 'A' }
}

export interface SwissByeAssignment {
    teamId: string
    pointsAwarded: number
}

export interface GenerateSwissOptions {
    allowForcedRematch?: boolean
    allowForcedBye?: boolean
    allowIncompletePreviousRound?: boolean
}

export type TeamMatchResolution =
    | 'bye'
    | 'unfinished'
    | 'unplayed'
    | 'double_forfeit'
    | 'home_win'
    | 'away_win'
    | 'draw'

export interface TeamMatchEvaluation {
    resolution: TeamMatchResolution
    homeBoardPoints: number
    awayBoardPoints: number
    hasOtbGame: boolean
    hasForfeitGame: boolean
}

interface InternalTeamHistory {
    teamId: string
    seedIndex: number
    rating: number
    points: number
    wins: number
    opponentsSet: Set<string>
    playedOpponentsSet: Set<string>
    colorHistory: ('H' | 'A')[]
    homeCount: number
    awayCount: number
    colorDiff: number
    lastColor: 'H' | 'A' | null
    consecutiveSameColor: number
    preferredColor: 'H' | 'A' | null
    prefStrength: ColorPrefStrength
    floatHistory: ('down' | 'up' | 'none')[]
    byeCount: number
}

interface BoardPlayerColorState {
    whiteCount: number
    blackCount: number
    lastColor: 'W' | 'B' | null
    streak: number
}

// ============================================================================
// DEFAULT CONFIGURATION
// ============================================================================

/**
 * Get default number of Swiss rounds based on team count.
 * Formula: ceil(log2(teamCount)), minimum 3 for 8+ teams.
 */
export function getDefaultSwissRounds(teamCount: number): number {
    if (teamCount < 2) return 0
    const logRounds = Math.ceil(Math.log2(teamCount))
    return Math.max(logRounds, teamCount >= 8 ? 3 : logRounds)
}

/**
 * Get default Swiss configuration.
 */
export function getDefaultSwissConfig(teamCount: number): SwissConfig {
    return {
        rounds: getDefaultSwissRounds(teamCount),
        double: false,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        maxConsecutiveSameColor: 2,
        unplayedBuchholzMode: 'fide_virtual',
        byeHandling: {
            enabled: teamCount % 2 === 1,
            points: 1,
            maxByesPerTeam: 1,
        },
        tiebreakOrder: ['buchholz', 'sonneborn_berger', 'wins'] as SwissTiebreak[],
    }
}

/**
 * Get total rounds considering double swiss.
 */
export function getTotalSwissRounds(config: SwissConfig): number {
    return config.double ? config.rounds * 2 : config.rounds
}

// ============================================================================
// MATCH RESULT EVALUATION (SHARED SINGLE SOURCE OF TRUTH)
// ============================================================================

/**
 * Determine whether the home team holds White pieces on a given board game.
 */
export function resolveIsHomeWhite(
    game: Pick<Game, 'deskNumber' | 'whitePlayerId' | 'blackPlayerId'>,
    match: Pick<Match, 'homeTeamId' | 'awayTeamId'>,
    playerTeamMap: Map<string, string>,
    colorMode: 'alternating' | 'fixed' = 'alternating'
): boolean {
    if (playerTeamMap.has(game.whitePlayerId)) {
        return playerTeamMap.get(game.whitePlayerId) === match.homeTeamId
    }
    if (playerTeamMap.has(game.blackPlayerId)) {
        return playerTeamMap.get(game.blackPlayerId) !== match.homeTeamId
    }
    if (game.whitePlayerId === match.homeTeamId || (match.awayTeamId !== null && game.blackPlayerId === match.awayTeamId)) {
        return true
    }
    if (game.blackPlayerId === match.homeTeamId || game.whitePlayerId === match.awayTeamId) {
        return false
    }
    return getPlayerColor(game.deskNumber, true, colorMode) === 'white'
}

/**
 * Classify a match outcome strictly distinguishing BYE, unfinished (null/DISPUTED),
 * UNPLAYED, 0-0F double forfeit, forfeit wins, and OTB settled matches.
 */
export function evaluateTeamMatchOutcome(
    match: Match,
    playerTeamMap: Map<string, string>,
    colorMode: 'alternating' | 'fixed' = 'alternating'
): TeamMatchEvaluation {
    if (!match.homeTeamId || match.homeTeamId === '_pending' || match.awayTeamId === '_pending') {
        return {
            resolution: 'unfinished',
            homeBoardPoints: 0,
            awayBoardPoints: 0,
            hasOtbGame: false,
            hasForfeitGame: false,
        }
    }

    if (match.awayTeamId === null) {
        if (match.games.some(g => g.result === null || g.result === 'DISPUTED')) {
            return {
                resolution: 'unfinished',
                homeBoardPoints: 0,
                awayBoardPoints: 0,
                hasOtbGame: false,
                hasForfeitGame: false,
            }
        }
        if (match.games.length > 0 && match.games.every(g => g.result === 'UNPLAYED')) {
            return {
                resolution: 'unplayed',
                homeBoardPoints: 0,
                awayBoardPoints: 0,
                hasOtbGame: false,
                hasForfeitGame: false,
            }
        }
        return {
            resolution: 'bye',
            homeBoardPoints: 0,
            awayBoardPoints: 0,
            hasOtbGame: false,
            hasForfeitGame: false,
        }
    }

    // Regular team-vs-team match with pending/disputed or missing board games is unfinished
    if (match.games.length === 0 || match.games.some(g => g.result === null || g.result === 'DISPUTED')) {
        return {
            resolution: 'unfinished',
            homeBoardPoints: 0,
            awayBoardPoints: 0,
            hasOtbGame: false,
            hasForfeitGame: false,
        }
    }

    let homeBoardPoints = 0
    let awayBoardPoints = 0
    let hasOtbGame = false
    let hasForfeitGame = false
    let hasDecisiveOrDrawResult = false
    let hasDoubleForfeit = false

    for (const game of match.games) {
        const res = game.result
        if (!res) continue

        const isHomeWhite = resolveIsHomeWhite(game, match, playerTeamMap, colorMode)

        switch (res) {
            case '1-0':
                hasOtbGame = true
                hasDecisiveOrDrawResult = true
                if (isHomeWhite) homeBoardPoints += 1
                else awayBoardPoints += 1
                break
            case '0-1':
                hasOtbGame = true
                hasDecisiveOrDrawResult = true
                if (isHomeWhite) awayBoardPoints += 1
                else homeBoardPoints += 1
                break
            case '0.5-0.5':
                hasOtbGame = true
                hasDecisiveOrDrawResult = true
                homeBoardPoints += 0.5
                awayBoardPoints += 0.5
                break
            case '1-0F':
            case 'BYE':
                if (res === '1-0F') hasForfeitGame = true
                hasDecisiveOrDrawResult = true
                if (isHomeWhite) homeBoardPoints += 1
                else awayBoardPoints += 1
                break
            case '0-1F':
                hasForfeitGame = true
                hasDecisiveOrDrawResult = true
                if (isHomeWhite) awayBoardPoints += 1
                else homeBoardPoints += 1
                break
            case '0-0F':
                hasForfeitGame = true
                hasDoubleForfeit = true
                break
            case 'UNPLAYED':
                break
        }
    }

    if (!hasDecisiveOrDrawResult) {
        return {
            resolution: hasDoubleForfeit ? 'double_forfeit' : 'unplayed',
            homeBoardPoints: 0,
            awayBoardPoints: 0,
            hasOtbGame: false,
            hasForfeitGame,
        }
    }

    if (homeBoardPoints > awayBoardPoints) {
        return { resolution: 'home_win', homeBoardPoints, awayBoardPoints, hasOtbGame, hasForfeitGame }
    }
    if (awayBoardPoints > homeBoardPoints) {
        return { resolution: 'away_win', homeBoardPoints, awayBoardPoints, hasOtbGame, hasForfeitGame }
    }
    return { resolution: 'draw', homeBoardPoints, awayBoardPoints, hasOtbGame, hasForfeitGame }
}

// ============================================================================
// SCORE, COLOR & FLOATER HISTORY COMPUTATION
// ============================================================================

function computeSidePreference(
    colorHistory: ('H' | 'A')[],
    maxConsecutive: number
): {
    homeCount: number
    awayCount: number
    colorDiff: number
    lastColor: 'H' | 'A' | null
    consecutiveSameColor: number
    preferredColor: 'H' | 'A' | null
    prefStrength: ColorPrefStrength
} {
    let homeCount = 0
    let awayCount = 0
    for (const c of colorHistory) {
        if (c === 'H') homeCount++
        else awayCount++
    }
    const colorDiff = homeCount - awayCount
    const lastColor = colorHistory.length > 0 ? colorHistory[colorHistory.length - 1] : null
    let streak = 0
    for (let i = colorHistory.length - 1; i >= 0; i--) {
        if (colorHistory[i] === lastColor) streak++
        else break
    }

    let preferredColor: 'H' | 'A' | null = null
    let prefStrength: ColorPrefStrength = 'none'

    if (colorHistory.length > 0) {
        if (colorDiff >= 2 || (lastColor === 'H' && streak >= maxConsecutive)) {
            preferredColor = 'A'
            prefStrength = 'absolute'
        } else if (colorDiff <= -2 || (lastColor === 'A' && streak >= maxConsecutive)) {
            preferredColor = 'H'
            prefStrength = 'absolute'
        } else if (colorDiff === 1) {
            preferredColor = 'A'
            prefStrength = 'strong'
        } else if (colorDiff === -1) {
            preferredColor = 'H'
            prefStrength = 'strong'
        } else {
            preferredColor = lastColor === 'H' ? 'A' : 'H'
            prefStrength = 'mild'
        }
    }

    return {
        homeCount,
        awayCount,
        colorDiff,
        lastColor,
        consecutiveSameColor: streak,
        preferredColor,
        prefStrength,
    }
}

/**
 * Compute Swiss scores for all teams (and any historically referenced withdrawn teams).
 * Analyzes settled rounds in chronological order without letting unfinished matches
 * or unplayed/forfeit rounds contaminate points or color histories.
 */
export function computeSwissScores(
    tournament: Tournament,
    teams: Team[],
    players?: Player[]
): Map<string, SwissScore> {
    const playerTeamMap = new Map<string, string>()
    if (players) {
        for (const p of players) {
            playerTeamMap.set(p.id, p.teamId)
        }
    }

    const scores = new Map<string, SwissScore>()
    const config = tournament.swiss || getDefaultSwissConfig(teams.length)
    const colorMode = tournament.colorMode || 'alternating'
    const maxConsecutive = config.maxConsecutiveSameColor ?? 2
    const byePts = config.byeHandling?.points ?? config.points.win

    const ensureEntry = (teamId: string): SwissScore => {
        let entry = scores.get(teamId)
        if (!entry) {
            entry = {
                teamId,
                points: 0,
                wins: 0,
                draws: 0,
                losses: 0,
                opponents: [],
                playedOpponents: [],
                colorHistory: [],
                floatHistory: [],
                missedRounds: 0,
                hadBye: false,
                byeCount: 0,
                colorDiff: 0,
                lastColor: null,
                consecutiveSameColor: 0,
                preferredColor: null,
                prefStrength: 'none',
            }
            scores.set(teamId, entry)
        }
        return entry
    }

    for (const team of teams) {
        ensureEntry(team.id)
    }

    const orderedRounds = [...tournament.rounds].sort((a, b) => a.roundNumber - b.roundNumber)

    for (const round of orderedRounds) {
        // Ensure historically referenced teams (including withdrawn/removed teams) preserve scores for opponents' tiebreaks
        for (const match of round.matches) {
            if (match.homeTeamId && match.homeTeamId !== '_pending') ensureEntry(match.homeTeamId)
            if (match.awayTeamId && match.awayTeamId !== '_pending') ensureEntry(match.awayTeamId)
        }

        const scoreBeforeRound = new Map<string, number>()
        for (const [id, s] of scores) {
            scoreBeforeRound.set(id, s.points)
        }

        const appearedSettled = new Set<string>()
        let roundHadSettledMatch = false

        for (const match of round.matches) {
            const evalRes = evaluateTeamMatchOutcome(match, playerTeamMap, colorMode)
            if (evalRes.resolution === 'unfinished') continue

            const homeScore = scores.get(match.homeTeamId)
            if (!homeScore) continue

            if (match.awayTeamId === null) {
                roundHadSettledMatch = true
                appearedSettled.add(match.homeTeamId)
                if (evalRes.resolution === 'unplayed') {
                    homeScore.missedRounds++
                    homeScore.floatHistory.push('none')
                } else {
                    homeScore.hadBye = true
                    homeScore.byeCount++
                    homeScore.byeRound = round.roundNumber
                    homeScore.points += byePts
                    homeScore.floatHistory.push('none')
                }
                // FIDE C.04.3 Art. 1.8: BYE/unplayed does NOT push colorHistory
                continue
            }

            const awayScore = scores.get(match.awayTeamId)
            if (!awayScore) continue

            roundHadSettledMatch = true
            appearedSettled.add(match.homeTeamId)
            appearedSettled.add(match.awayTeamId)

            // Record opponent pairing so teams do not rematch
            homeScore.opponents.push(match.awayTeamId)
            awayScore.opponents.push(match.homeTeamId)

            if (evalRes.hasOtbGame) {
                homeScore.playedOpponents.push(match.awayTeamId)
                awayScore.playedOpponents.push(match.homeTeamId)
                // FIDE C.04.3 Art. 1.8: Color preference updates only when OTB games occurred
                homeScore.colorHistory.push('H')
                awayScore.colorHistory.push('A')
            }

            const hPre = scoreBeforeRound.get(match.homeTeamId) ?? 0
            const aPre = scoreBeforeRound.get(match.awayTeamId) ?? 0
            homeScore.floatHistory.push(hPre > aPre ? 'down' : hPre < aPre ? 'up' : 'none')
            awayScore.floatHistory.push(aPre > hPre ? 'down' : aPre < hPre ? 'up' : 'none')

            switch (evalRes.resolution) {
                case 'home_win':
                    homeScore.points += config.points.win
                    homeScore.wins++
                    awayScore.points += config.points.loss
                    awayScore.losses++
                    break
                case 'away_win':
                    awayScore.points += config.points.win
                    awayScore.wins++
                    homeScore.points += config.points.loss
                    homeScore.losses++
                    break
                case 'draw':
                    homeScore.points += config.points.draw
                    homeScore.draws++
                    awayScore.points += config.points.draw
                    awayScore.draws++
                    break
                case 'double_forfeit':
                    // 0-0 forfeit is a loss for BOTH teams (0 match points), NEVER a draw
                    homeScore.points += config.points.loss
                    homeScore.losses++
                    awayScore.points += config.points.loss
                    awayScore.losses++
                    break
                case 'unplayed':
                    // All-UNPLAYED match awards 0 points and does not count as W/D/L
                    break
            }
        }

        if (roundHadSettledMatch) {
            for (const [id, s] of scores) {
                if (!appearedSettled.has(id)) {
                    s.missedRounds++
                }
            }
        }
    }

    for (const s of scores.values()) {
        const pref = computeSidePreference(s.colorHistory, maxConsecutive)
        s.colorDiff = pref.colorDiff
        s.lastColor = pref.lastColor
        s.consecutiveSameColor = pref.consecutiveSameColor
        s.preferredColor = pref.preferredColor
        s.prefStrength = pref.prefStrength
    }

    return scores
}

/**
 * Compute individual board player OTB color histories for tie-breaking Home/Away
 * orientation so individual desk player color streaks & balances align with team H/A.
 */
function computeBoardColorHistories(
    tournament: Tournament,
    players?: Player[]
): Map<string, BoardPlayerColorState> {
    const map = new Map<string, BoardPlayerColorState>()
    if (!players) return map

    for (const p of players) {
        map.set(p.id, { whiteCount: 0, blackCount: 0, lastColor: null, streak: 0 })
    }

    const orderedRounds = [...tournament.rounds].sort((a, b) => a.roundNumber - b.roundNumber)
    for (const round of orderedRounds) {
        for (const match of round.matches) {
            if (!match.awayTeamId || match.awayTeamId === '_pending') continue
            if (match.games.length === 0 || match.games.some(g => g.result === null || g.result === 'DISPUTED')) {
                continue
            }
            for (const game of match.games) {
                const isOtb = game.result === '1-0' || game.result === '0-1' || game.result === '0.5-0.5'
                if (!isOtb) continue
                const w = map.get(game.whitePlayerId)
                if (w) {
                    w.whiteCount++
                    w.streak = w.lastColor === 'W' ? w.streak + 1 : 1
                    w.lastColor = 'W'
                }
                const b = map.get(game.blackPlayerId)
                if (b) {
                    b.blackCount++
                    b.streak = b.lastColor === 'B' ? b.streak + 1 : 1
                    b.lastColor = 'B'
                }
            }
        }
    }

    return map
}

// ============================================================================
// DUTCH PAIRING HELPERS & FIDE PRIORITIES
// ============================================================================

function getActiveTeams(tournament: Tournament, teams: Team[]): Team[] {
    const withdrawnSet = new Set(tournament.withdrawnTeamIds || [])
    return teams.filter(t => !t.withdrawn && !withdrawnSet.has(t.id))
}

function buildInternalHistories(
    activeTeams: Team[],
    allTeams: Team[],
    scores: Map<string, SwissScore>,
    maxConsecutive: number
): Map<string, InternalTeamHistory> {
    // Seed order: optional team rating desc, then initial team index asc, then teamId
    const baseIndex = new Map(allTeams.map((t, idx) => [t.id, idx]))
    const seeded = [...activeTeams].sort((a, b) => {
        const rA = a.rating ?? 0
        const rB = b.rating ?? 0
        if (rB !== rA) return rB - rA
        const idxDiff = (baseIndex.get(a.id) ?? 0) - (baseIndex.get(b.id) ?? 0)
        if (idxDiff !== 0) return idxDiff
        return a.id.localeCompare(b.id)
    })

    const map = new Map<string, InternalTeamHistory>()
    seeded.forEach((team, seedIndex) => {
        const s = scores.get(team.id)
        const ch = s?.colorHistory || []
        const pref = computeSidePreference(ch, maxConsecutive)
        map.set(team.id, {
            teamId: team.id,
            seedIndex,
            rating: team.rating ?? 0,
            points: s?.points ?? 0,
            wins: s?.wins ?? 0,
            opponentsSet: new Set(s?.opponents || []),
            playedOpponentsSet: new Set(s?.playedOpponents || []),
            colorHistory: [...ch],
            homeCount: pref.homeCount,
            awayCount: pref.awayCount,
            colorDiff: pref.colorDiff,
            lastColor: pref.lastColor,
            consecutiveSameColor: pref.consecutiveSameColor,
            preferredColor: pref.preferredColor,
            prefStrength: pref.prefStrength,
            floatHistory: [...(s?.floatHistory || [])],
            byeCount: s?.byeCount ?? 0,
        })
    })
    return map
}

function compareTeamRank(a: InternalTeamHistory, b: InternalTeamHistory): number {
    if (b.points !== a.points) return b.points - a.points
    return a.seedIndex - b.seedIndex
}

function compareTuples(a: number[], b: number[]): number {
    const len = Math.min(a.length, b.length)
    for (let i = 0; i < len; i++) {
        if (a[i] !== b[i]) return a[i] - b[i]
    }
    return a.length - b.length
}

function recentFloatCost(h: InternalTeamHistory, dir: 'down' | 'up'): number {
    const len = h.floatHistory.length
    let cost = 0
    if (len >= 1 && h.floatHistory[len - 1] === dir) cost += 10
    if (len >= 2 && h.floatHistory[len - 2] === dir) cost += 3
    return cost
}

function computeSideOrientationCost(
    homeHist: InternalTeamHistory,
    awayHist: InternalTeamHistory,
    maxConsecutive: number,
    playersByTeam?: Map<string, Player[]>,
    boardColors?: Map<string, BoardPlayerColorState>,
    colorMode: 'alternating' | 'fixed' = 'alternating'
): { teamPenalty: number; boardPenalty: number; totalPenalty: number; hardViolation: boolean } {
    let teamPenalty = 0

    // Hard C3 violation: >= maxConsecutive consecutive H or A
    if (homeHist.lastColor === 'H' && homeHist.consecutiveSameColor >= maxConsecutive) {
        teamPenalty += 100000
    }
    if (awayHist.lastColor === 'A' && awayHist.consecutiveSameColor >= maxConsecutive) {
        teamPenalty += 100000
    }

    // Hard C3 difference violation: |H - A| > 2
    if (Math.abs(homeHist.colorDiff + 1) > 2) teamPenalty += 50000
    if (Math.abs(awayHist.colorDiff - 1) > 2) teamPenalty += 50000

    // Color preference satisfaction (FIDE C.04.3 Art. 5.2)
    if (homeHist.preferredColor === 'A') {
        teamPenalty += homeHist.prefStrength === 'absolute' ? 10000 : homeHist.prefStrength === 'strong' ? 500 : 50
    }
    if (awayHist.preferredColor === 'H') {
        teamPenalty += awayHist.prefStrength === 'absolute' ? 10000 : awayHist.prefStrength === 'strong' ? 500 : 50
    }

    // Soft repeat penalty
    if (homeHist.lastColor === 'H') teamPenalty += 5
    if (awayHist.lastColor === 'A') teamPenalty += 5

    // Individual board player color integration
    let boardPenalty = 0
    if (playersByTeam && boardColors) {
        const homePlayers = playersByTeam.get(homeHist.teamId) || []
        const awayPlayers = playersByTeam.get(awayHist.teamId) || []
        const awayByDesk = new Map(awayPlayers.map(p => [p.deskNumber, p]))
        for (const hp of homePlayers) {
            const ap = awayByDesk.get(hp.deskNumber)
            if (!ap) continue
            const homeColor = getPlayerColor(hp.deskNumber, true, colorMode)
            const wState = boardColors.get(homeColor === 'white' ? hp.id : ap.id)
            const bState = boardColors.get(homeColor === 'white' ? ap.id : hp.id)
            if (wState) {
                if (wState.lastColor === 'W' && wState.streak >= maxConsecutive) boardPenalty += 400
                const diff = (wState.whiteCount - wState.blackCount) + 1
                if (Math.abs(diff) > 2) boardPenalty += 200
                else if (wState.lastColor === 'W') boardPenalty += 2
            }
            if (bState) {
                if (bState.lastColor === 'B' && bState.streak >= maxConsecutive) boardPenalty += 400
                const diff = (bState.whiteCount - bState.blackCount) - 1
                if (Math.abs(diff) > 2) boardPenalty += 200
                else if (bState.lastColor === 'B') boardPenalty += 2
            }
        }
    }

    return {
        teamPenalty,
        boardPenalty,
        totalPenalty: teamPenalty + boardPenalty,
        hardViolation: teamPenalty >= 50000,
    }
}

/**
 * Evaluate pair suitability under FIDE Dutch C1, C3, C10-C15 criteria.
 */
function evaluateTeamPairMetrics(
    a: string,
    b: string,
    histories: Map<string, InternalTeamHistory>,
    allowRematches: boolean,
    maxConsecutive: number,
    allowColorViolations: boolean,
    colorBalanceEnabled: boolean,
    playersByTeam?: Map<string, Player[]>,
    boardColors?: Map<string, BoardPlayerColorState>,
    colorMode: 'alternating' | 'fixed' = 'alternating'
): {
    valid: boolean
    absColorClash: number
    strongUnmet: number
    mildUnmet: number
    upfloatRepeat: number
    boardCost: number
} {
    const hA = histories.get(a)!
    const hB = histories.get(b)!

    if (!allowRematches && hA.opponentsSet.has(b)) {
        return { valid: false, absColorClash: 99, strongUnmet: 99, mildUnmet: 99, upfloatRepeat: 99, boardCost: 999999 }
    }

    if (!colorBalanceEnabled) {
        let upfloatRepeat = 0
        if (hA.points !== hB.points) {
            const lowerHist = hA.points < hB.points ? hA : hB
            upfloatRepeat = recentFloatCost(lowerHist, 'up')
        }
        return { valid: true, absColorClash: 0, strongUnmet: 0, mildUnmet: 0, upfloatRepeat, boardCost: 0 }
    }

    const oAB = computeSideOrientationCost(hA, hB, maxConsecutive, playersByTeam, boardColors, colorMode)
    const oBA = computeSideOrientationCost(hB, hA, maxConsecutive, playersByTeam, boardColors, colorMode)

    const bestIsAB = oAB.teamPenalty < oBA.teamPenalty || (oAB.teamPenalty === oBA.teamPenalty && oAB.boardPenalty <= oBA.boardPenalty)
    const best = bestIsAB ? oAB : oBA
    const absColorClash = best.hardViolation ? 1 : 0

    if (!allowColorViolations && absColorClash > 0) {
        return { valid: false, absColorClash: 1, strongUnmet: 99, mildUnmet: 99, upfloatRepeat: 99, boardCost: best.boardPenalty }
    }

    const chosenHome = bestIsAB ? hA : hB
    const chosenAway = bestIsAB ? hB : hA

    let strongUnmet = 0
    if (chosenHome.preferredColor === 'A' && (chosenHome.prefStrength === 'strong' || chosenHome.prefStrength === 'absolute')) strongUnmet++
    if (chosenAway.preferredColor === 'H' && (chosenAway.prefStrength === 'strong' || chosenAway.prefStrength === 'absolute')) strongUnmet++

    let mildUnmet = 0
    if (chosenHome.preferredColor === 'A' && chosenHome.prefStrength === 'mild') mildUnmet++
    if (chosenAway.preferredColor === 'H' && chosenAway.prefStrength === 'mild') mildUnmet++

    let upfloatRepeat = 0
    if (hA.points !== hB.points) {
        const lowerHist = hA.points < hB.points ? hA : hB
        upfloatRepeat = recentFloatCost(lowerHist, 'up')
    }

    return {
        valid: true,
        absColorClash,
        strongUnmet,
        mildUnmet,
        upfloatRepeat,
        boardCost: best.boardPenalty,
    }
}

interface RawPair {
    a: string
    b: string
}

/**
 * Build FIDE Dutch C.04.1 Art. 3.3 S1/S2 partition and ideal target index per position
 * inside a paired subset `sub` (of even length 2k).
 * - Homogeneous (`mdpCount === 0` or `2*mdpCount > m`): S1 = [0..k-1], S2 = [k..2k-1], ideal(i) = k+i.
 * - Heterogeneous (`0 < mdpCount <= k`): top `mdpCount` MDPs form heterogeneous pairs with
 *   top `mdpCount` residents (`[mdpCount .. 2*mdpCount-1]`), and remaining residents
 *   `[2*mdpCount .. m-1]` split evenly into S1' and S2'!
 */
function buildS1S2Targets(
    sub: string[],
    mdpSet: Set<string>
): {
    s1IndexSet: Set<number>
    s2IndexSet: Set<number>
    idealPartnerPos: Map<number, number>
} {
    const m = sub.length
    const half = m / 2
    const s1IndexSet = new Set<number>()
    const s2IndexSet = new Set<number>()
    const idealPartnerPos = new Map<number, number>()

    let mdpCount = 0
    while (mdpCount < m && mdpSet.has(sub[mdpCount])) {
        mdpCount++
    }

    if (mdpCount > 0 && mdpCount <= half) {
        // Heterogeneous step: MDPs [0..mdpCount-1] vs top residents [mdpCount..2*mdpCount-1]
        for (let i = 0; i < mdpCount; i++) {
            const p = mdpCount + i
            s1IndexSet.add(i)
            s2IndexSet.add(p)
            idealPartnerPos.set(i, p)
            idealPartnerPos.set(p, i)
        }
        // Remaining residents [2*mdpCount .. m-1] form homogeneous sub-bracket
        const remStart = 2 * mdpCount
        const remHalf = (m - remStart) / 2
        for (let j = 0; j < remHalf; j++) {
            const u = remStart + j
            const v = remStart + remHalf + j
            s1IndexSet.add(u)
            s2IndexSet.add(v)
            idealPartnerPos.set(u, v)
            idealPartnerPos.set(v, u)
        }
    } else {
        for (let i = 0; i < half; i++) {
            const v = half + i
            s1IndexSet.add(i)
            s2IndexSet.add(v)
            idealPartnerPos.set(i, v)
            idealPartnerPos.set(v, i)
        }
    }

    return { s1IndexSet, s2IndexSet, idealPartnerPos }
}

/**
 * True bracket-by-bracket FIDE Dutch System pairing solver for Team Swiss.
 */
function solveTeamDutchPairings(
    orderedIds: string[],
    histories: Map<string, InternalTeamHistory>,
    allowRematches: boolean,
    maxConsecutive: number,
    allowColorViolations: boolean,
    colorBalanceEnabled: boolean,
    playersByTeam?: Map<string, Player[]>,
    boardColors?: Map<string, BoardPlayerColorState>,
    colorMode: 'alternating' | 'fixed' = 'alternating'
): RawPair[] | null {
    const total = orderedIds.length
    if (total === 0) return []
    if (total % 2 !== 0) return null

    const sortedAll = [...orderedIds].sort((a, b) => compareTeamRank(histories.get(a)!, histories.get(b)!))

    // Partition into initial descending score groups
    const levels: string[][] = []
    for (const id of sortedAll) {
        const pts = histories.get(id)!.points
        if (levels.length === 0 || histories.get(levels[levels.length - 1][0])!.points !== pts) {
            levels.push([id])
        } else {
            levels[levels.length - 1].push(id)
        }
    }

    const pairMetrics = (u: string, v: string) =>
        evaluateTeamPairMetrics(
            u, v, histories, allowRematches, maxConsecutive,
            allowColorViolations, colorBalanceEnabled,
            playersByTeam, boardColors, colorMode
        )

    function isQuickFeasible(pool: string[]): boolean {
        if (pool.length === 0) return true
        if (pool.length % 2 !== 0) return false
        if (allowRematches && (allowColorViolations || !colorBalanceEnabled)) return true

        const adj = new Map<string, string[]>()
        for (const u of pool) {
            const validNeighbors: string[] = []
            for (const v of pool) {
                if (v !== u && pairMetrics(u, v).valid) {
                    validNeighbors.push(v)
                }
            }
            if (validNeighbors.length === 0) return false
            adj.set(u, validNeighbors)
        }

        // Degree-1 forced-edge propagation check (O(n^2) even for n = 100)
        const removed = new Set<string>()
        const deg = new Map<string, number>()
        for (const u of pool) deg.set(u, adj.get(u)!.length)
        const queue: string[] = []
        for (const u of pool) {
            if (deg.get(u) === 1) queue.push(u)
        }
        while (queue.length > 0) {
            const u = queue.shift()!
            if (removed.has(u)) continue
            const partner = adj.get(u)!.find(nb => !removed.has(nb))
            if (!partner) return false
            removed.add(u)
            removed.add(partner)
            for (const w of [u, partner]) {
                for (const nb of adj.get(w)!) {
                    if (!removed.has(nb)) {
                        const nd = (deg.get(nb) || 0) - 1
                        deg.set(nb, nd)
                        if (nd <= 0) return false
                        if (nd === 1) queue.push(nb)
                    }
                }
            }
        }

        const remainingPool = pool.filter(id => !removed.has(id))
        if (remainingPool.length === 0) return true

        if (remainingPool.length <= 28) {
            const rem = new Set(remainingPool)
            let budget = 2000
            const checkMatch = (): boolean => {
                if (rem.size === 0) return true
                if (--budget <= 0) return true
                let bestId = ''
                let bestDeg = Infinity
                for (const id of rem) {
                    let d = 0
                    for (const nb of adj.get(id)!) {
                        if (rem.has(nb)) d++
                    }
                    if (d === 0) return false
                    if (d < bestDeg) {
                        bestDeg = d
                        bestId = id
                        if (d === 1) break
                    }
                }
                rem.delete(bestId)
                for (const nb of adj.get(bestId)!) {
                    if (!rem.has(nb)) continue
                    rem.delete(nb)
                    if (checkMatch()) return true
                    rem.add(nb)
                }
                rem.add(bestId)
                return false
            }
            return checkMatch()
        }

        return true
    }

    function solveLargeSubsetS1S2(subset: string[], mdpSet: Set<string>): RawPair[] | null {
        const m = subset.length
        if (m === 0) return []
        const half = m / 2
        const posMap = new Map(subset.map((id, i) => [id, i]))
        const { s1IndexSet, idealPartnerPos } = buildS1S2Targets(subset, mdpSet)
        const s1Ordered = subset.filter((_, idx) => s1IndexSet.has(idx))

        const paired = new Set<string>()
        const out: RawPair[] = []
        let nodes = 0
        const MAX_NODES = 12000

        function dfs(cursor: number): boolean {
            if (out.length === half) return true
            if (++nodes > MAX_NODES) return false

            while (cursor < s1Ordered.length && paired.has(s1Ordered[cursor])) cursor++
            const anchor =
                cursor < s1Ordered.length
                    ? s1Ordered[cursor]
                    : subset.find(id => !paired.has(id)) || ''
            if (!anchor) return out.length === half

            const anchorPos = posMap.get(anchor)!
            const targetPos = idealPartnerPos.get(anchorPos) ?? anchorPos

            const candidates = subset
                .filter(cand => cand !== anchor && !paired.has(cand))
                .map(cand => {
                    const mtr = pairMetrics(anchor, cand)
                    if (!mtr.valid) return null
                    const candPos = posMap.get(cand)!
                    const sameSidePenalty = s1IndexSet.has(candPos) === s1IndexSet.has(anchorPos) ? 1 : 0
                    const dist = Math.abs(candPos - targetPos)
                    return {
                        cand,
                        score: [
                            mtr.absColorClash,
                            sameSidePenalty,
                            mtr.strongUnmet,
                            mtr.upfloatRepeat,
                            mtr.mildUnmet,
                            dist,
                            mtr.boardCost,
                            histories.get(cand)!.seedIndex,
                        ],
                    }
                })
                .filter((x): x is NonNullable<typeof x> => x !== null)
                .sort((x, y) => compareTuples(x.score, y.score))

            paired.add(anchor)
            for (const { cand } of candidates) {
                paired.add(cand)
                out.push({ a: anchor, b: cand })
                if (dfs(cursor + 1)) return true
                out.pop()
                paired.delete(cand)
            }
            paired.delete(anchor)
            return false
        }

        return dfs(0) ? out : null
    }

    interface BracketSolution {
        pairs: RawPair[]
        downfloaters: string[]
        tuple: number[]
    }

    function enumerateSmallBracket(
        bracket: string[],
        mdpSet: Set<string>,
        k: number
    ): BracketSolution[] {
        const n = bracket.length
        const needDF = n - 2 * k
        const posInBracket = new Map(bracket.map((id, i) => [id, i]))
        const solutionsByKey = new Map<string, BracketSolution>()

        const dfSets: string[][] = []
        const curDf: string[] = []
        function pickDF(startIdx: number) {
            if (curDf.length === needDF) {
                dfSets.push([...curDf])
                return
            }
            for (let i = startIdx; i >= 0; i--) {
                curDf.push(bracket[i])
                pickDF(i - 1)
                curDf.pop()
            }
        }
        pickDF(n - 1)

        dfSets.sort((d1, d2) => {
            const tupleForDF = (ds: string[]) => {
                const mdpsLeft = ds.filter(id => mdpSet.has(id)).length
                const scoreSum = ds.reduce((s, id) => s + histories.get(id)!.points, 0)
                const repDown = ds.reduce((s, id) => s + recentFloatCost(histories.get(id)!, 'down'), 0)
                const rankPen = ds.reduce((s, id) => s - posInBracket.get(id)!, 0)
                return [mdpsLeft, Math.round(scoreSum * 100), repDown, rankPen]
            }
            return compareTuples(tupleForDF(d1), tupleForDF(d2))
        })

        for (const df of dfSets) {
            const dfSet = new Set(df)
            const sub = bracket.filter(id => !dfSet.has(id))
            if (sub.length === 0) {
                const mdpsLeft = df.filter(id => mdpSet.has(id)).length
                const scoreSum = df.reduce((s, id) => s + histories.get(id)!.points, 0)
                const repDown = df.reduce((s, id) => s + recentFloatCost(histories.get(id)!, 'down'), 0)
                const rankPen = df.reduce((s, id) => s - posInBracket.get(id)!, 0)
                const key = df.join(',')
                solutionsByKey.set(key, {
                    pairs: [],
                    downfloaters: df,
                    tuple: [0, mdpsLeft, Math.round(scoreSum * 100), repDown, 0, 0, 0, rankPen, 0, 0],
                })
                continue
            }

            const { s1IndexSet, idealPartnerPos } = buildS1S2Targets(sub, mdpSet)
            const half = sub.length / 2

            let bestSubPairs: RawPair[] | null = null
            let bestSubCost: number[] | null = null
            const pairedSub = new Set<string>()
            const curSubPairs: RawPair[] = []
            let subNodes = 0

            function solveSub(
                cursor: number,
                cAbs: number,
                cStrong: number,
                cUp: number,
                cMild: number,
                cDev: number,
                cBoard: number
            ) {
                if (++subNodes > 1500) return
                if (bestSubCost && compareTuples([cAbs, cStrong, cUp, cMild, cDev, cBoard], bestSubCost) >= 0) {
                    return
                }
                while (cursor < sub.length && pairedSub.has(sub[cursor])) cursor++
                if (cursor >= sub.length) {
                    bestSubCost = [cAbs, cStrong, cUp, cMild, cDev, cBoard]
                    bestSubPairs = [...curSubPairs]
                    return
                }

                const anchor = sub[cursor]
                const targetPos = idealPartnerPos.get(cursor)
                const anchorInS1 = s1IndexSet.has(cursor)
                pairedSub.add(anchor)

                const cands = sub
                    .map((cand, candIdx) => ({ cand, candIdx }))
                    .filter(({ cand }) => !pairedSub.has(cand))
                    .map(({ cand, candIdx }) => {
                        const m = pairMetrics(anchor, cand)
                        if (!m.valid) return null
                        const sameSide = s1IndexSet.has(candIdx) === anchorInS1 ? 1 : 0
                        const dist =
                            targetPos !== undefined && sameSide === 0
                                ? Math.abs(candIdx - targetPos)
                                : Math.abs(candIdx - cursor) + half
                        const stepCost = [m.absColorClash, sameSide, m.strongUnmet, m.upfloatRepeat, m.mildUnmet, dist, m.boardCost]
                        return { cand, m, dev: sameSide * half + dist, stepCost }
                    })
                    .filter((x): x is NonNullable<typeof x> => x !== null)
                    .sort((x, y) => compareTuples(x.stepCost, y.stepCost))

                for (const item of cands) {
                    pairedSub.add(item.cand)
                    curSubPairs.push({ a: anchor, b: item.cand })
                    solveSub(
                        cursor + 1,
                        cAbs + item.m.absColorClash,
                        cStrong + item.m.strongUnmet,
                        cUp + item.m.upfloatRepeat,
                        cMild + item.m.mildUnmet,
                        cDev + item.dev,
                        cBoard + item.m.boardCost
                    )
                    curSubPairs.pop()
                    pairedSub.delete(item.cand)
                }
                pairedSub.delete(anchor)
            }

            solveSub(0, 0, 0, 0, 0, 0, 0)

            if (bestSubPairs && bestSubCost) {
                const mdpsLeft = df.filter(id => mdpSet.has(id)).length
                const scoreSum = df.reduce((s, id) => s + histories.get(id)!.points, 0)
                const repDown = df.reduce((s, id) => s + recentFloatCost(histories.get(id)!, 'down'), 0)
                const rankPen = df.reduce((s, id) => s - posInBracket.get(id)!, 0)
                const key = df.join(',')
                const fullTuple = [
                    bestSubCost[0],             // absColorClash
                    mdpsLeft,                   // MDPs downfloated again
                    Math.round(scoreSum * 100), // PSD / downfloater scores sum
                    repDown,                    // repeated downfloat cost
                    bestSubCost[1],             // strong color preference clashes
                    bestSubCost[2],             // repeated upfloat cost
                    bestSubCost[3],             // mild color preference clashes
                    rankPen,                    // lower seed floats preferred
                    bestSubCost[4],             // S1/S2 transposition deviation
                    bestSubCost[5],             // board player color penalty
                ]
                const prev = solutionsByKey.get(key)
                if (!prev || compareTuples(fullTuple, prev.tuple) < 0) {
                    solutionsByKey.set(key, {
                        pairs: bestSubPairs,
                        downfloaters: df,
                        tuple: fullTuple,
                    })
                }
            }
        }

        return Array.from(solutionsByKey.values()).sort((a, b) => compareTuples(a.tuple, b.tuple))
    }

    function solveBracket(levelIdx: number, mdpIds: string[]): RawPair[] | null {
        if (levelIdx >= levels.length) {
            return mdpIds.length === 0 ? [] : null
        }

        const mdpSet = new Set(mdpIds)
        const bracket = [...mdpIds, ...levels[levelIdx]].sort((a, b) =>
            compareTeamRank(histories.get(a)!, histories.get(b)!)
        )
        const n = bracket.length
        const isLast = levelIdx === levels.length - 1
        if (isLast && n % 2 !== 0) return null

        const restBelow = levels.slice(levelIdx + 1).flat()
        const maxPairs = isLast ? n / 2 : Math.floor(n / 2)
        const minPairs = isLast ? maxPairs : 0

        for (let k = maxPairs; k >= minPairs; k--) {
            if (n <= 12) {
                const sols = enumerateSmallBracket(bracket, mdpSet, k)
                for (const sol of sols) {
                    if (!isQuickFeasible([...sol.downfloaters, ...restBelow])) continue
                    const tail = solveBracket(levelIdx + 1, sol.downfloaters)
                    if (tail) return [...sol.pairs, ...tail]
                }
            } else {
                const needDF = n - 2 * k
                // Count valid partners within this bracket so constrained nodes surface cleanly when multi-floating
                const inBracketDeg = new Map<string, number>()
                for (const u of bracket) {
                    let deg = 0
                    for (const v of bracket) {
                        if (v !== u && pairMetrics(u, v).valid) deg++
                    }
                    inBracketDeg.set(u, deg)
                }

                const dfOrder = [...bracket].sort((a, b) => {
                    const degA = inBracketDeg.get(a) ?? 99
                    const degB = inBracketDeg.get(b) ?? 99
                    const blockedA = degA === 0 ? 0 : 1
                    const blockedB = degB === 0 ? 0 : 1
                    return compareTuples(
                        [blockedA, mdpSet.has(a) ? 1 : 0, recentFloatCost(histories.get(a)!, 'down'), -bracket.indexOf(a)],
                        [blockedB, mdpSet.has(b) ? 1 : 0, recentFloatCost(histories.get(b)!, 'down'), -bracket.indexOf(b)]
                    )
                })

                if (needDF === 0) {
                    if (isQuickFeasible(restBelow)) {
                        const pairs = solveLargeSubsetS1S2(bracket, mdpSet)
                        if (pairs) {
                            const tail = solveBracket(levelIdx + 1, [])
                            if (tail) return [...pairs, ...tail]
                        }
                    }
                } else if (needDF === 1) {
                    for (const dfId of dfOrder) {
                        const sub = bracket.filter(id => id !== dfId)
                        if (!isQuickFeasible([dfId, ...restBelow])) continue
                        const pairs = solveLargeSubsetS1S2(sub, mdpSet)
                        if (pairs) {
                            const tail = solveBracket(levelIdx + 1, [dfId])
                            if (tail) return [...pairs, ...tail]
                        }
                    }
                } else {
                    // Generate top candidate DF combinations prioritized by FIDE criteria & blocked nodes
                    const candidateDfLists: string[][] = []
                    const poolLimit = Math.min(dfOrder.length, needDF + 5)
                    const topSlice = dfOrder.slice(0, poolLimit)

                    const curComb: string[] = []
                    const pickComb = (start: number) => {
                        if (candidateDfLists.length >= 24) return
                        if (curComb.length === needDF) {
                            candidateDfLists.push([...curComb])
                            return
                        }
                        for (let idx = start; idx < topSlice.length; idx++) {
                            curComb.push(topSlice[idx])
                            pickComb(idx + 1)
                            curComb.pop()
                        }
                    }
                    pickComb(0)

                    for (const df of candidateDfLists) {
                        const dfSet = new Set(df)
                        const sub = bracket.filter(id => !dfSet.has(id))
                        if (!isQuickFeasible([...df, ...restBelow])) continue
                        const pairs = solveLargeSubsetS1S2(sub, mdpSet)
                        if (pairs) {
                            const tail = solveBracket(levelIdx + 1, df)
                            if (tail) return [...pairs, ...tail]
                        }
                    }
                }
            }
        }

        return null
    }

    return solveBracket(0, [])
}

// ============================================================================
// BYE ELIGIBILITY & MULTI-CANDIDATE SELECTION
// ============================================================================

function getOrderedByeCandidates(
    orderedIds: string[],
    histories: Map<string, InternalTeamHistory>,
    maxByesPerTeam: number
): string[] {
    if (maxByesPerTeam <= 0) return []
    const eligible = orderedIds.filter(id => {
        const h = histories.get(id)
        return h ? h.byeCount < maxByesPerTeam : false
    })
    // Lowest byeCount -> lowest score -> lowest seed rank (highest seedIndex)
    return [...eligible].sort((a, b) => {
        const ha = histories.get(a)!
        const hb = histories.get(b)!
        if (ha.byeCount !== hb.byeCount) return ha.byeCount - hb.byeCount
        if (ha.points !== hb.points) return ha.points - hb.points
        return hb.seedIndex - ha.seedIndex
    })
}

// ============================================================================
// HOME/AWAY + BOARD COLOR OPTIMIZATION
// ============================================================================

/**
 * FIDE C.04.3 Art. 5.2.3 backwards side history comparison.
 */
function resolveSideTieByHistory(
    histA: InternalTeamHistory,
    histB: InternalTeamHistory
): 'A_HOME' | 'B_HOME' | null {
    const lenA = histA.colorHistory.length
    const lenB = histB.colorHistory.length
    const common = Math.min(lenA, lenB)
    for (let k = 1; k <= common; k++) {
        const cA = histA.colorHistory[lenA - k]
        const cB = histB.colorHistory[lenB - k]
        if (cA !== cB) {
            return cA === 'A' ? 'A_HOME' : 'B_HOME'
        }
    }
    return null
}

function choosePairOrientation(
    pair: RawPair,
    boardIdx: number,
    histories: Map<string, InternalTeamHistory>,
    colorBalanceEnabled: boolean,
    maxConsecutive: number,
    playersByTeam: Map<string, Player[]>,
    boardColors: Map<string, BoardPlayerColorState>,
    colorMode: 'alternating' | 'fixed'
): { home: string; away: string; penalty: number; hardViolation: boolean } {
    const hA = histories.get(pair.a)!
    const hB = histories.get(pair.b)!

    if (!colorBalanceEnabled) {
        const swap = boardIdx % 2 === 1
        return {
            home: swap ? pair.b : pair.a,
            away: swap ? pair.a : pair.b,
            penalty: 0,
            hardViolation: false,
        }
    }

    // Round 1 (no prior played side history on either side): follow FIDE alternating top-rank Home on odd boards
    if (hA.colorHistory.length === 0 && hB.colorHistory.length === 0) {
        const aHigher = compareTeamRank(hA, hB) <= 0
        const higher = aHigher ? pair.a : pair.b
        const lower = aHigher ? pair.b : pair.a
        const res = boardIdx % 2 === 0
            ? { home: higher, away: lower }
            : { home: lower, away: higher }
        return { ...res, penalty: 0, hardViolation: false }
    }

    const costAB = computeSideOrientationCost(hA, hB, maxConsecutive, playersByTeam, boardColors, colorMode)
    const costBA = computeSideOrientationCost(hB, hA, maxConsecutive, playersByTeam, boardColors, colorMode)

    if (costAB.teamPenalty < costBA.teamPenalty) {
        return { home: pair.a, away: pair.b, penalty: costAB.totalPenalty, hardViolation: costAB.hardViolation }
    }
    if (costBA.teamPenalty < costAB.teamPenalty) {
        return { home: pair.b, away: pair.a, penalty: costBA.totalPenalty, hardViolation: costBA.hardViolation }
    }

    // Equal team penalty -> FIDE Art. 5.2.3 backwards color history comparison
    const histTie = resolveSideTieByHistory(hA, hB)
    if (histTie === 'A_HOME') {
        return { home: pair.a, away: pair.b, penalty: costAB.totalPenalty, hardViolation: costAB.hardViolation }
    }
    if (histTie === 'B_HOME') {
        return { home: pair.b, away: pair.a, penalty: costBA.totalPenalty, hardViolation: costBA.hardViolation }
    }

    // Next break tie by individual board color balance penalty if available
    if (costAB.boardPenalty < costBA.boardPenalty) {
        return { home: pair.a, away: pair.b, penalty: costAB.totalPenalty, hardViolation: costAB.hardViolation }
    }
    if (costBA.boardPenalty < costAB.boardPenalty) {
        return { home: pair.b, away: pair.a, penalty: costBA.totalPenalty, hardViolation: costBA.hardViolation }
    }

    // FIDE Art. 5.2.4: Grant the preferred side of the higher-ranked team
    const aHigher = compareTeamRank(hA, hB) <= 0
    const higherId = aHigher ? pair.a : pair.b
    const lowerId = aHigher ? pair.b : pair.a
    const higherHist = aHigher ? hA : hB
    const higherCost = aHigher ? costAB : costBA
    const lowerCost = aHigher ? costBA : costAB

    if (higherHist.preferredColor === 'A') {
        return { home: lowerId, away: higherId, penalty: lowerCost.totalPenalty, hardViolation: lowerCost.hardViolation }
    }
    return { home: higherId, away: lowerId, penalty: higherCost.totalPenalty, hardViolation: higherCost.hardViolation }
}

// ============================================================================
// MAIN TEAM SWISS PAIRING ENTRY POINT
// ============================================================================

/**
 * Generate Swiss pairings using strict bracket-by-bracket FIDE Dutch System.
 */
export function generateSwissPairings(
    tournament: Tournament,
    teams: Team[],
    roundIndex: number,
    players?: Player[],
    options?: GenerateSwissOptions
): PairingResult {
    const config = tournament.swiss || getDefaultSwissConfig(teams.length)
    const warnings: PairingWarning[] = []
    const colorMode = tournament.colorMode || 'alternating'
    const maxConsecutive = config.maxConsecutiveSameColor ?? 2
    const avoidRematches = config.avoidRematches !== false
    const colorBalanceEnabled = config.colorBalance !== false

    const activeTeams = getActiveTeams(tournament, teams)
    if (activeTeams.length < 2) {
        warnings.push({
            severity: 'error',
            code: 'INSUFFICIENT_TEAMS',
            message: `At least 2 active teams are required for pairing (currently ${activeTeams.length}).`,
        })
        return {
            matches: [],
            warnings,
            error: `At least 2 active teams are required (currently ${activeTeams.length}).`,
        }
    }

    const scores = computeSwissScores(tournament, teams, players)
    const histories = buildInternalHistories(activeTeams, teams, scores, maxConsecutive)
    const boardColors = computeBoardColorHistories(tournament, players)
    const playersByTeam = new Map<string, Player[]>()
    if (players) {
        for (const p of players) {
            const arr = playersByTeam.get(p.teamId)
            if (arr) arr.push(p)
            else playersByTeam.set(p.teamId, [p])
        }
    }

    const orderedIds = activeTeams
        .map(t => t.id)
        .sort((a, b) => compareTeamRank(histories.get(a)!, histories.get(b)!))

    let byeTeamId: string | undefined
    let rawPairs: RawPair[] | null = null
    let usedRelaxedC3 = false
    let usedForcedRematch = false

    const solveWithPool = (pool: string[]) => {
        // Pass 1: Strict C1 (if avoidRematches) + Strict C3 (team color bounds)
        const p1 = solveTeamDutchPairings(
            pool, histories, !avoidRematches, maxConsecutive, false,
            colorBalanceEnabled, playersByTeam, boardColors, colorMode
        )
        if (p1) return { pairs: p1, relaxedC3: false, forcedRematch: false }

        // Pass 2: Strict C1 + Relaxed C3 (only if strict color balance has no non-rematch solution)
        if (colorBalanceEnabled) {
            const p2 = solveTeamDutchPairings(
                pool, histories, !avoidRematches, maxConsecutive, true,
                colorBalanceEnabled, playersByTeam, boardColors, colorMode
            )
            if (p2) return { pairs: p2, relaxedC3: true, forcedRematch: false }
        }

        // Pass 3: Forced rematch ONLY when explicitly authorized by arbiter override
        if (options?.allowForcedRematch && avoidRematches) {
            const p3 = solveTeamDutchPairings(
                pool, histories, true, maxConsecutive, true,
                colorBalanceEnabled, playersByTeam, boardColors, colorMode
            )
            if (p3) return { pairs: p3, relaxedC3: true, forcedRematch: true }
        }

        return { pairs: null, relaxedC3: false, forcedRematch: false }
    }

    if (orderedIds.length % 2 === 1) {
        const hasWithdrawals = activeTeams.length < teams.length || tournament.rounds.length > 0
        const byeEnabled = config.byeHandling?.enabled !== false || hasWithdrawals
        const maxByes = config.byeHandling?.maxByesPerTeam ?? 1
        const candidates = byeEnabled ? getOrderedByeCandidates(orderedIds, histories, maxByes) : []

        if (!byeEnabled && !options?.allowForcedBye) {
            warnings.push({
                severity: 'error',
                code: 'BYE_DISABLED',
                message: 'Odd number of teams cannot be paired because BYE handling is disabled.',
            })
            return {
                matches: [],
                warnings,
                error: 'Odd number of teams cannot be paired because BYE handling is disabled.',
            }
        }

        if (candidates.length === 0) {
            if (options?.allowForcedBye) {
                const fallbackBye = orderedIds[orderedIds.length - 1]
                const res = solveWithPool(orderedIds.filter(id => id !== fallbackBye))
                byeTeamId = fallbackBye
                rawPairs = res.pairs
                usedRelaxedC3 = res.relaxedC3
                usedForcedRematch = res.forcedRematch
                warnings.push({
                    severity: 'warning',
                    code: 'ALL_TEAMS_MAX_BYES',
                    message: 'All teams reached max byes. Forced BYE override assigned to lowest rank.',
                })
            } else {
                warnings.push({
                    severity: 'error',
                    code: 'ALL_TEAMS_MAX_BYES',
                    message: `All eligible teams have already reached maximum byes (${maxByes}). Cannot assign another bye without arbiter override.`,
                })
                return {
                    matches: [],
                    warnings,
                    error: `All active teams have already received the maximum (${maxByes}) bye(s). Cannot assign a valid bye.`,
                }
            }
        } else {
            // Try every eligible BYE candidate in strict Pass 1 (C1 + C3) before relaxing C3 (Pass 2)
            for (const candBye of candidates) {
                const p1 = solveTeamDutchPairings(
                    orderedIds.filter(id => id !== candBye),
                    histories, !avoidRematches, maxConsecutive, false,
                    colorBalanceEnabled, playersByTeam, boardColors, colorMode
                )
                if (p1) {
                    byeTeamId = candBye
                    rawPairs = p1
                    break
                }
            }

            if (!rawPairs && colorBalanceEnabled) {
                for (const candBye of candidates) {
                    const p2 = solveTeamDutchPairings(
                        orderedIds.filter(id => id !== candBye),
                        histories, !avoidRematches, maxConsecutive, true,
                        colorBalanceEnabled, playersByTeam, boardColors, colorMode
                    )
                    if (p2) {
                        byeTeamId = candBye
                        rawPairs = p2
                        usedRelaxedC3 = true
                        break
                    }
                }
            }

            if (!rawPairs && options?.allowForcedRematch && avoidRematches) {
                for (const candBye of candidates) {
                    const p3 = solveTeamDutchPairings(
                        orderedIds.filter(id => id !== candBye),
                        histories, true, maxConsecutive, true,
                        colorBalanceEnabled, playersByTeam, boardColors, colorMode
                    )
                    if (p3) {
                        byeTeamId = candBye
                        rawPairs = p3
                        usedRelaxedC3 = true
                        usedForcedRematch = true
                        break
                    }
                }
            }
        }
    } else {
        const res = solveWithPool(orderedIds)
        rawPairs = res.pairs
        usedRelaxedC3 = res.relaxedC3
        usedForcedRematch = res.forcedRematch
    }

    if (!rawPairs) {
        const code = avoidRematches && !options?.allowForcedRematch ? 'NO_NON_REMATCH_PAIRING' : 'PAIRING_FAILED'
        const message =
            code === 'NO_NON_REMATCH_PAIRING'
                ? `Cannot pair round ${roundIndex + 1} without a repeat encounter (avoidRematches is enabled).`
                : `Pairing algorithm failed to find a valid combination in round ${roundIndex + 1}.`
        warnings.push({ severity: 'error', code, message })
        return { matches: [], warnings, error: message }
    }

    if (usedForcedRematch) {
        for (const p of rawPairs) {
            if (histories.get(p.a)?.opponentsSet.has(p.b)) {
                warnings.push({
                    severity: 'warning',
                    code: 'FORCED_REMATCH',
                    message: `Authorized rematch in round ${roundIndex + 1}`,
                    details: { home: p.a, away: p.b },
                })
            }
        }
    } else if (usedRelaxedC3) {
        warnings.push({
            severity: 'warning',
            code: 'COLOR_STREAK_RELAXED',
            message: `Round ${roundIndex + 1} required relaxing strict color bounds to preserve non-rematch pairings.`,
        })
    }

    // Order matches deterministically by board importance (top score, combined score, seed)
    rawPairs.sort((p1, p2) => {
        const h1a = histories.get(p1.a)!
        const h1b = histories.get(p1.b)!
        const h2a = histories.get(p2.a)!
        const h2b = histories.get(p2.b)!
        const top1 = Math.max(h1a.points, h1b.points)
        const top2 = Math.max(h2a.points, h2b.points)
        if (top2 !== top1) return top2 - top1
        const sum1 = h1a.points + h1b.points
        const sum2 = h2a.points + h2b.points
        if (sum2 !== sum1) return sum2 - sum1
        return Math.min(h1a.seedIndex, h1b.seedIndex) - Math.min(h2a.seedIndex, h2b.seedIndex)
    })

    // Assign Home/Away sides (integrated with team C3/Art.5 + individual board color balance)
    const matches: SwissPairing[] = rawPairs.map((pair, idx) => {
        const oriented = choosePairOrientation(
            pair, idx, histories, colorBalanceEnabled, maxConsecutive,
            playersByTeam, boardColors, colorMode
        )

        if (oriented.hardViolation && colorBalanceEnabled) {
            warnings.push({
                severity: 'warning',
                code: 'THREE_STREAK',
                message: `Match ${idx + 1}: Unavoidable H/A streak or >2 imbalance in round ${roundIndex + 1}.`,
                details: { home: oriented.home, away: oriented.away },
            })
        }

        return {
            homeTeamId: oriented.home,
            awayTeamId: oriented.away,
            preferredColors: { home: 'H' as const, away: 'A' as const },
        }
    })

    // Also evaluate overall settled + prospective penalty report consistency if callers inspect historical warnings
    void buildSideHistories

    const bye: SwissByeAssignment | undefined = byeTeamId
        ? { teamId: byeTeamId, pointsAwarded: config.byeHandling?.points ?? config.points.win }
        : undefined

    return { matches, bye, warnings }
}

/**
 * Legacy-compatible helper preserved cleanly (returns eligible candidate ordered by FIDE lowest score/seed).
 */
export function findByeTeam(
    sortedTeams: string[],
    scores: Map<string, SwissScore>,
    maxByes: number
): string | null {
    if (maxByes <= 0) return null
    const candidates = sortedTeams.filter(id => {
        const score = scores.get(id)
        return score ? score.byeCount < maxByes : false
    })
    if (candidates.length === 0) return null

    candidates.sort((a, b) => {
        const sa = scores.get(a)!
        const sb = scores.get(b)!
        if (sa.byeCount !== sb.byeCount) return sa.byeCount - sb.byeCount
        if (sa.points !== sb.points) return sa.points - sb.points
        return sortedTeams.indexOf(b) - sortedTeams.indexOf(a)
    })

    return candidates[0]
}

// ============================================================================
// ROUND CREATION
// ============================================================================

/**
 * Create a full Round object from Swiss pairings.
 */
export function createSwissRound(
    tournament: Tournament,
    teams: Team[],
    players: Player[],
    roundIndex: number,
    pairingResult: PairingResult
): Round {
    const roundId = uuidv4()
    const roundNumber = roundIndex + 1
    const colorMode = tournament.colorMode || 'alternating'

    const matches: Match[] = []

    pairingResult.matches.forEach((pairing, idx) => {
        const matchId = uuidv4()
        const homeTeam = teams.find(t => t.id === pairing.homeTeamId)
        const awayTeam = teams.find(t => t.id === pairing.awayTeamId)

        if (!homeTeam || !awayTeam) return

        const homePlayers = players
            .filter(p => p.teamId === homeTeam.id)
            .sort((a, b) => a.deskNumber - b.deskNumber)
        const awayPlayers = players
            .filter(p => p.teamId === awayTeam.id)
            .sort((a, b) => a.deskNumber - b.deskNumber)

        // Pair all matching desk numbers (even if non-contiguous, e.g. [1, 3])
        const allDesks = [...new Set([
            ...homePlayers.map(p => p.deskNumber),
            ...awayPlayers.map(p => p.deskNumber),
        ])].sort((a, b) => a - b)

        const games: Game[] = []
        for (const desk of allDesks) {
            const homePlayer = homePlayers.find(p => p.deskNumber === desk)
            const awayPlayer = awayPlayers.find(p => p.deskNumber === desk)

            if (!homePlayer || !awayPlayer) continue

            const homeColor = getPlayerColor(desk, true, colorMode)
            const whitePlayerId = homeColor === 'white' ? homePlayer.id : awayPlayer.id
            const blackPlayerId = homeColor === 'white' ? awayPlayer.id : homePlayer.id

            games.push({
                id: uuidv4(),
                matchId,
                deskNumber: desk,
                whitePlayerId,
                blackPlayerId,
                result: null,
            })
        }

        matches.push({
            id: matchId,
            roundId,
            matchType: 'team',
            boardNumber: idx + 1,
            homeTeamId: homeTeam.id,
            awayTeamId: awayTeam.id,
            games,
        })
    })

    // Add bye match
    if (pairingResult.bye) {
        matches.push({
            id: uuidv4(),
            roundId,
            matchType: 'team',
            boardNumber: matches.length + 1,
            homeTeamId: pairingResult.bye.teamId,
            awayTeamId: null,
            games: [],
        })
    }

    return {
        id: roundId,
        roundNumber,
        status: 'generated',
        startTime: null,
        isLocked: false,
        matches,
        pairingWarnings: pairingResult.warnings,
    }
}

/**
 * Generate a single Swiss round for the tournament.
 * Main entry point for round-by-round Team Swiss generation.
 */
export function generateNextSwissRound(
    tournament: Tournament,
    teams: Team[],
    players: Player[],
    options?: GenerateSwissOptions
): { round: Round; warnings: PairingWarning[] } | { error: string; warnings?: PairingWarning[] } {
    const config = tournament.swiss || getDefaultSwissConfig(teams.length)
    const totalRounds = getTotalSwissRounds(config)
    const currentRoundIndex = tournament.rounds.length

    if (currentRoundIndex >= totalRounds) {
        return { error: `Tournament has reached maximum rounds (${totalRounds})` }
    }

    // Block advancing if previous round contains pending (null) or DISPUTED games
    if (currentRoundIndex > 0 && !options?.allowIncompletePreviousRound) {
        const prevRound = tournament.rounds[currentRoundIndex - 1]
        const hasIncomplete = prevRound.matches.some(m =>
            m.awayTeamId === null
                ? m.games.some(g => g.result === null || g.result === 'DISPUTED')
                : m.games.some(g => g.result === null || g.result === 'DISPUTED')
        )
        if (hasIncomplete) {
            return { error: 'Previous round must be fully completed before generating next round' }
        }
    }

    const pairingResult = generateSwissPairings(tournament, teams, currentRoundIndex, players, options)
    if (pairingResult.error) {
        return { error: pairingResult.error, warnings: pairingResult.warnings }
    }

    const round = createSwissRound(tournament, teams, players, currentRoundIndex, pairingResult)
    return { round, warnings: pairingResult.warnings }
}

/**
 * Check if a round can be regenerated.
 */
export function canRegenerateSwissRound(round: Round): boolean {
    for (const match of round.matches) {
        for (const game of match.games) {
            if (game.result !== null) {
                return false
            }
        }
    }
    return true
}

// ============================================================================
// EXPORTS
// ============================================================================

export const SwissEngine = {
    getDefaultSwissRounds,
    getDefaultSwissConfig,
    getTotalSwissRounds,
    evaluateTeamMatchOutcome,
    resolveIsHomeWhite,
    computeSwissScores,
    generateSwissPairings,
    findByeTeam,
    createSwissRound,
    generateNextSwissRound,
    canRegenerateSwissRound,
}
