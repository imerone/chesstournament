// ============================================================================
// PAIRING PENALTY OPTIMIZER
// ============================================================================
// Shared color/side optimization used by Round Robin and Swiss engines.
// Assigns home/away to minimize consecutive-side streaks.
//
// HARD constraints (penalty = Infinity if violated when avoidable):
//   - No 3-streak of same side (HHH or AAA) => 10000 per violation
// SOFT constraints (minimize):
//   - 2-streak (HH or AA) => 100 per occurrence
//   - Home/Away imbalance > 1 => 10 per excess
// ============================================================================

import type { TeamPairing, PairingWarning } from '../types'

// ============================================================================
// TYPES
// ============================================================================

export type Side = 'H' | 'A' | 'B'  // Home, Away, Bye

export interface TeamSideHistory {
    teamId: string
    sides: Side[]  // chronological H/A/B per round
}

export interface SideAssignment {
    homeTeamId: string
    awayTeamId: string
    swapped: boolean  // true if we swapped original orientation
}

export interface PenaltyReport {
    totalPenalty: number
    reasons: PenaltyReason[]
    warnings: PairingWarning[]
}

export interface PenaltyReason {
    teamId: string
    type: 'three_streak' | 'two_streak' | 'imbalance'
    penalty: number
    detail: string
}

// ============================================================================
// PENALTY CONSTANTS
// ============================================================================

const PENALTY_THREE_STREAK = 10000
const PENALTY_HARD_IMBALANCE = 5000
const PENALTY_TWO_STREAK = 100
const PENALTY_IMBALANCE = 10

// ============================================================================
// CORE PENALTY CALCULATION
// ============================================================================

/**
 * Calculate penalty for a single team's side history.
 * Only examines non-bye entries.
 */
export function calculateTeamPenalty(sides: Side[]): { penalty: number; reasons: PenaltyReason[] } {
    const real = sides.filter(s => s !== 'B')
    let penalty = 0
    const reasons: PenaltyReason[] = []

    // Count streaks
    for (let i = 0; i < real.length - 2; i++) {
        if (real[i] === real[i + 1] && real[i + 1] === real[i + 2]) {
            penalty += PENALTY_THREE_STREAK
            reasons.push({
                teamId: '',
                type: 'three_streak',
                penalty: PENALTY_THREE_STREAK,
                detail: `3-streak of ${real[i]} at positions ${i}-${i + 2}`,
            })
        }
    }

    for (let i = 0; i < real.length - 1; i++) {
        if (real[i] === real[i + 1]) {
            penalty += PENALTY_TWO_STREAK
            reasons.push({
                teamId: '',
                type: 'two_streak',
                penalty: PENALTY_TWO_STREAK,
                detail: `2-streak of ${real[i]} at positions ${i}-${i + 1}`,
            })
        }
    }

    // Imbalance (|H - A| > 2 violates FIDE color difference limit and must outweigh 2-streaks)
    const hCount = real.filter(s => s === 'H').length
    const aCount = real.filter(s => s === 'A').length
    const diff = Math.abs(hCount - aCount)
    if (diff > 2) {
        const severePenalty = (diff - 2) * PENALTY_HARD_IMBALANCE + (diff - 1) * PENALTY_IMBALANCE
        penalty += severePenalty
        reasons.push({
            teamId: '',
            type: 'imbalance',
            penalty: severePenalty,
            detail: `Hard H/A imbalance (|H-A| > 2): H=${hCount}, A=${aCount}, diff=${diff}`,
        })
    } else if (diff > 1) {
        const excess = diff - 1
        penalty += excess * PENALTY_IMBALANCE
        reasons.push({
            teamId: '',
            type: 'imbalance',
            penalty: excess * PENALTY_IMBALANCE,
            detail: `H/A imbalance: H=${hCount}, A=${aCount}, diff=${diff}`,
        })
    }

    return { penalty, reasons }
}

/**
 * Calculate total penalty for all teams given their full side histories.
 */
export function calculateTotalPenalty(
    histories: Map<string, Side[]>
): PenaltyReport {
    let totalPenalty = 0
    const allReasons: PenaltyReason[] = []
    const warnings: PairingWarning[] = []

    for (const [teamId, sides] of histories) {
        const { penalty, reasons } = calculateTeamPenalty(sides)
        totalPenalty += penalty
        for (const r of reasons) {
            r.teamId = teamId
            allReasons.push(r)
        }
    }

    // Sort reasons by penalty descending
    allReasons.sort((a, b) => b.penalty - a.penalty)

    // Generate warnings for critical issues
    const threeStreaks = allReasons.filter(r => r.type === 'three_streak')
    if (threeStreaks.length > 0) {
        warnings.push({
            severity: 'warning',
            code: 'THREE_STREAK',
            message: `${threeStreaks.length} three-streak violation(s) in home/away assignment`,
            details: { count: threeStreaks.length },
        })
    }

    return { totalPenalty, reasons: allReasons.slice(0, 10), warnings }
}

// ============================================================================
// SIDE HISTORY BUILDER
// ============================================================================

/**
 * Build side histories from existing rounds.
 * Returns a map of teamId -> Side[] representing their H/A/B history.
 */
export function buildSideHistories(
    teamIds: string[],
    existingPairings: Array<
        Array<{
            homeTeamId: string
            awayTeamId: string | null
            games?: Array<{ result?: string | null }>
        }>
    >
): Map<string, Side[]> {
    const histories = new Map<string, Side[]>()
    for (const id of teamIds) {
        histories.set(id, [])
    }

    for (const roundPairings of existingPairings) {
        for (const p of roundPairings) {
            if (p.awayTeamId === null) {
                // BYE
                histories.get(p.homeTeamId)?.push('B')
                continue
            }

            // When match games are provided, ignore unfinished/disputed/unplayed/forfeit-only matches
            // so incomplete rounds and non-OTB forfeits do not contaminate color balance history.
            if (p.games && p.games.length > 0) {
                const hasUnresolved = p.games.some(
                    g => g.result === null || g.result === undefined || g.result === 'DISPUTED'
                )
                const hasOtbGame = p.games.some(
                    g => g.result === '1-0' || g.result === '0-1' || g.result === '0.5-0.5'
                )
                if (hasUnresolved || !hasOtbGame) {
                    continue
                }
            }

            histories.get(p.homeTeamId)?.push('H')
            histories.get(p.awayTeamId)?.push('A')
        }
    }

    return histories
}

// ============================================================================
// SIDE ASSIGNMENT OPTIMIZER
// ============================================================================

/**
 * Optimize home/away assignment for a single round's pairings,
 * considering existing team side histories.
 *
 * For small number of pairings (<=15), tries all 2^k combinations.
 * For larger, uses greedy + local search.
 *
 * @param pairings - The pairings for this round (teamA vs teamB, ignoring bye matches)
 * @param histories - Current side histories for all teams (will NOT be mutated)
 * @returns Optimized pairings with home/away assigned
 */
export function optimizeRoundSides(
    pairings: Array<{ teamA: string; teamB: string }>,
    histories: Map<string, Side[]>,
    byeTeamId?: string,
): { optimized: TeamPairing[]; report: PenaltyReport } {
    const nonByePairings = pairings.filter(p => p.teamA !== 'BYE' && p.teamB !== 'BYE')
    const k = nonByePairings.length

    if (k === 0) {
        // Only bye match(es)
        const result: TeamPairing[] = []
        if (byeTeamId) {
            result.push({ homeTeamId: byeTeamId, awayTeamId: null })
        }
        return {
            optimized: result,
            report: { totalPenalty: 0, reasons: [], warnings: [] },
        }
    }

    let bestAssignment: boolean[] = new Array(k).fill(false) // false = no swap
    let bestPenalty = Infinity

    const evaluate = (swaps: boolean[]): number => {
        // Build hypothetical histories
        const hypo = new Map<string, Side[]>()
        for (const [id, sides] of histories) {
            hypo.set(id, [...sides])
        }

        for (let i = 0; i < k; i++) {
            const p = nonByePairings[i]
            if (swaps[i]) {
                hypo.get(p.teamB)?.push('H')
                hypo.get(p.teamA)?.push('A')
            } else {
                hypo.get(p.teamA)?.push('H')
                hypo.get(p.teamB)?.push('A')
            }
        }

        // Add bye
        if (byeTeamId) {
            hypo.get(byeTeamId)?.push('B')
        }

        return calculateTotalPenalty(hypo).totalPenalty
    }

    if (k <= 15) {
        // Brute force all 2^k combinations
        const total = 1 << k
        for (let mask = 0; mask < total; mask++) {
            const swaps: boolean[] = []
            for (let i = 0; i < k; i++) {
                swaps.push((mask & (1 << i)) !== 0)
            }
            const pen = evaluate(swaps)
            if (pen < bestPenalty) {
                bestPenalty = pen
                bestAssignment = [...swaps]
            }
            if (bestPenalty === 0) break // Can't do better
        }
    } else {
        // Greedy + local search for large rounds
        // Greedy pass: assign each pairing independently
        const greedy: boolean[] = []
        for (let i = 0; i < k; i++) {
            // Try both orientations, pick the one with lower penalty impact
            const noSwap = [...greedy, false]
            const withSwap = [...greedy, true]

            // Partial evaluate (just look at the last team's history)
            const penNoSwap = evaluatePartial(nonByePairings, histories, noSwap, byeTeamId)
            const penSwap = evaluatePartial(nonByePairings, histories, withSwap, byeTeamId)

            greedy.push(penSwap < penNoSwap)
        }
        bestAssignment = greedy
        bestPenalty = evaluate(greedy)

        // Local search: try flipping each bit
        let improved = true
        let iterations = 0
        while (improved && iterations < 3) {
            improved = false
            iterations++
            for (let i = 0; i < k; i++) {
                const flipped = [...bestAssignment]
                flipped[i] = !flipped[i]
                const pen = evaluate(flipped)
                if (pen < bestPenalty) {
                    bestPenalty = pen
                    bestAssignment = flipped
                    improved = true
                }
            }
        }
    }

    // Build result
    const result: TeamPairing[] = []
    for (let i = 0; i < k; i++) {
        const p = nonByePairings[i]
        if (bestAssignment[i]) {
            result.push({ homeTeamId: p.teamB, awayTeamId: p.teamA })
        } else {
            result.push({ homeTeamId: p.teamA, awayTeamId: p.teamB })
        }
    }

    // Add bye
    if (byeTeamId) {
        result.push({ homeTeamId: byeTeamId, awayTeamId: null })
    }

    // Final report
    const finalHistories = new Map<string, Side[]>()
    for (const [id, sides] of histories) {
        finalHistories.set(id, [...sides])
    }
    for (const p of result) {
        if (p.awayTeamId === null) {
            finalHistories.get(p.homeTeamId)?.push('B')
        } else {
            finalHistories.get(p.homeTeamId)?.push('H')
            finalHistories.get(p.awayTeamId)?.push('A')
        }
    }
    const report = calculateTotalPenalty(finalHistories)

    return { optimized: result, report }
}

/**
 * Partial evaluation for greedy step — evaluates penalty for already-assigned pairings only.
 */
function evaluatePartial(
    pairings: Array<{ teamA: string; teamB: string }>,
    histories: Map<string, Side[]>,
    swaps: boolean[],
    byeTeamId?: string,
): number {
    const hypo = new Map<string, Side[]>()
    for (const [id, sides] of histories) {
        hypo.set(id, [...sides])
    }

    for (let i = 0; i < swaps.length; i++) {
        const p = pairings[i]
        if (swaps[i]) {
            hypo.get(p.teamB)?.push('H')
            hypo.get(p.teamA)?.push('A')
        } else {
            hypo.get(p.teamA)?.push('H')
            hypo.get(p.teamB)?.push('A')
        }
    }

    if (byeTeamId) {
        hypo.get(byeTeamId)?.push('B')
    }

    return calculateTotalPenalty(hypo).totalPenalty
}

// ============================================================================
// VALIDATION REPORT
// ============================================================================

/**
 * Generate a human-readable validation report for a set of rounds.
 * Shows top penalty reasons and overall quality assessment.
 */
export function generateValidationReport(
    teamIds: string[],
    roundPairings: Array<{ homeTeamId: string; awayTeamId: string | null }[]>,
): PenaltyReport {
    const histories = buildSideHistories(teamIds, roundPairings)
    return calculateTotalPenalty(histories)
}

// ============================================================================
// EXPORTS
// ============================================================================

export const PairingPenalty = {
    calculateTeamPenalty,
    calculateTotalPenalty,
    buildSideHistories,
    optimizeRoundSides,
    generateValidationReport,
}
