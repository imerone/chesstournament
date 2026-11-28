// ============================================================================
// SWISS VALIDATION UTILITIES
// ============================================================================
// Runtime validation functions for Swiss tournament logic
// Can be called from browser console or used in tests
// ============================================================================

import type { Tournament, Team } from '../types'
import { computeSwissScores } from './swiss'

export interface ValidationResult {
    valid: boolean
    errors: string[]
    warnings: string[]
}

/**
 * Validate that no team plays the same opponent twice
 */
export function validateNoDuplicateOpponents(
    tournament: Tournament,
    teams: Team[]
): ValidationResult {
    const errors: string[] = []
    const warnings: string[] = []

    const scores = computeSwissScores(tournament, teams)

    for (const [teamId, score] of scores) {
        const team = teams.find(t => t.id === teamId)
        const teamName = team?.name || teamId

        // Check for duplicate opponents
        const opponentCount = new Map<string, number>()
        for (const oppId of score.opponents) {
            const count = (opponentCount.get(oppId) || 0) + 1
            opponentCount.set(oppId, count)
        }

        for (const [oppId, count] of opponentCount) {
            if (count > 1) {
                const oppTeam = teams.find(t => t.id === oppId)
                const oppName = oppTeam?.name || oppId
                errors.push(`Rematch detected: ${teamName} played ${oppName} ${count} times`)
            }
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings,
    }
}

/**
 * Validate bye distribution (max byes per team)
 */
export function validateByeDistribution(
    tournament: Tournament,
    teams: Team[],
    maxByesPerTeam: number = 1
): ValidationResult {
    const errors: string[] = []
    const warnings: string[] = []

    const byeCount = new Map<string, number>()

    for (const round of tournament.rounds) {
        for (const match of round.matches) {
            if (match.awayTeamId === null) {
                // This is a bye
                const count = (byeCount.get(match.homeTeamId) || 0) + 1
                byeCount.set(match.homeTeamId, count)
            }
        }
    }

    for (const [teamId, count] of byeCount) {
        const team = teams.find(t => t.id === teamId)
        const teamName = team?.name || teamId

        if (count > maxByesPerTeam) {
            errors.push(`Team ${teamName} has ${count} byes, max allowed is ${maxByesPerTeam}`)
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings,
    }
}

/**
 * Validate color balance (no 3+ consecutive same colors)
 */
export function validateColorBalance(
    tournament: Tournament,
    teams: Team[]
): ValidationResult {
    const errors: string[] = []
    const warnings: string[] = []

    const scores = computeSwissScores(tournament, teams)

    for (const [teamId, score] of scores) {
        const team = teams.find(t => t.id === teamId)
        const teamName = team?.name || teamId

        // Check for 3+ consecutive same colors
        let consecutiveHome = 0
        let consecutiveAway = 0
        let maxConsecutiveHome = 0
        let maxConsecutiveAway = 0

        for (const color of score.colorHistory) {
            if (color === 'H') {
                consecutiveHome++
                consecutiveAway = 0
                maxConsecutiveHome = Math.max(maxConsecutiveHome, consecutiveHome)
            } else {
                consecutiveAway++
                consecutiveHome = 0
                maxConsecutiveAway = Math.max(maxConsecutiveAway, consecutiveAway)
            }
        }

        if (maxConsecutiveHome >= 3) {
            warnings.push(`Team ${teamName} had ${maxConsecutiveHome} consecutive home games`)
        }
        if (maxConsecutiveAway >= 3) {
            warnings.push(`Team ${teamName} had ${maxConsecutiveAway} consecutive away games`)
        }
        const hTotal = score.colorHistory.filter(c => c === 'H').length
        const aTotal = score.colorHistory.filter(c => c === 'A').length
        if (Math.abs(hTotal - aTotal) > 2) {
            warnings.push(`Team ${teamName} has color imbalance |H-A|=${Math.abs(hTotal - aTotal)} (${hTotal}H/${aTotal}A)`)
        }
    }

    return {
        valid: true, // Color balance issues are warnings, not errors
        errors,
        warnings,
    }
}

/**
 * Validate pairing consistency
 */
export function validatePairingConsistency(tournament: Tournament): ValidationResult {
    const errors: string[] = []
    const warnings: string[] = []

    for (const round of tournament.rounds) {
        const teamsInRound = new Set<string>()

        for (const match of round.matches) {
            // Check for duplicate team in same round
            if (teamsInRound.has(match.homeTeamId)) {
                errors.push(`Round ${round.roundNumber}: Team ${match.homeTeamId} appears multiple times`)
            }
            teamsInRound.add(match.homeTeamId)

            if (match.awayTeamId !== null) {
                if (teamsInRound.has(match.awayTeamId)) {
                    errors.push(`Round ${round.roundNumber}: Team ${match.awayTeamId} appears multiple times`)
                }
                teamsInRound.add(match.awayTeamId)
            }
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings,
    }
}

/**
 * Run full Swiss validation suite
 */
export function runSwissValidationSuite(
    tournament: Tournament,
    teams: Team[]
): {
    overall: boolean
    results: {
        duplicateOpponents: ValidationResult
        byeDistribution: ValidationResult
        colorBalance: ValidationResult
        pairingConsistency: ValidationResult
    }
} {
    const maxByes = tournament.swiss?.byeHandling?.maxByesPerTeam || 1

    const duplicateOpponents = validateNoDuplicateOpponents(tournament, teams)
    const byeDistribution = validateByeDistribution(tournament, teams, maxByes)
    const colorBalance = validateColorBalance(tournament, teams)
    const pairingConsistency = validatePairingConsistency(tournament)

    const overall =
        duplicateOpponents.valid &&
        byeDistribution.valid &&
        colorBalance.valid &&
        pairingConsistency.valid

    // Log results to console
    console.log('=== Swiss Validation Suite ===')
    console.log('Duplicate Opponents:', duplicateOpponents.valid ? '✅ PASS' : '❌ FAIL')
    if (duplicateOpponents.errors.length > 0) {
        console.log('  Errors:', duplicateOpponents.errors)
    }

    console.log('Bye Distribution:', byeDistribution.valid ? '✅ PASS' : '❌ FAIL')
    if (byeDistribution.errors.length > 0) {
        console.log('  Errors:', byeDistribution.errors)
    }

    console.log('Color Balance:', colorBalance.valid ? '✅ PASS' : '⚠️ WARNINGS')
    if (colorBalance.warnings.length > 0) {
        console.log('  Warnings:', colorBalance.warnings)
    }

    console.log('Pairing Consistency:', pairingConsistency.valid ? '✅ PASS' : '❌ FAIL')
    if (pairingConsistency.errors.length > 0) {
        console.log('  Errors:', pairingConsistency.errors)
    }

    console.log('Overall:', overall ? '✅ ALL PASS' : '❌ SOME FAILURES')

    return {
        overall,
        results: {
            duplicateOpponents,
            byeDistribution,
            colorBalance,
            pairingConsistency,
        },
    }
}

// Export for console usage
export const SwissValidation = {
    validateNoDuplicateOpponents,
    validateByeDistribution,
    validateColorBalance,
    validatePairingConsistency,
    runSwissValidationSuite,
}
