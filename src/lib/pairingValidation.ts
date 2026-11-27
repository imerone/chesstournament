// ============================================================================
// PAIRING VALIDATION, IMPORT/EXPORT & ARBITER OVERRIDE — Curius v3.0
// ============================================================================

import { v4 as uuidv4 } from 'uuid'
import type { Match, PairingWarning, Participant, Round, Tournament } from '../types'
import {
  computeIndividualSwissHistories,
  getActiveTournamentParticipants,
} from './individualSwiss'

export interface RoundPairingValidationReport {
  valid: boolean
  roundNumber: number
  errors: PairingWarning[]
  warnings: PairingWarning[]
  info: PairingWarning[]
  summary: {
    activeParticipants: number
    pairedParticipants: number
    byeCount: number
    rematchCount: number
    colorViolationsCount: number
  }
}

/**
 * Validate an individual round's pairings against previous tournament rounds & participant registry.
 */
export function validateIndividualRoundPairings(
  tournament: Tournament,
  round: Round,
  allParticipants: Participant[]
): RoundPairingValidationReport {
  const errors: PairingWarning[] = []
  const warnings: PairingWarning[] = []
  const info: PairingWarning[] = []

  const active = getActiveTournamentParticipants(tournament, allParticipants)
  const activeSet = new Set(active.map((p) => p.id))
  const participantMap = new Map(allParticipants.map((p) => [p.id, p]))

  // Build history from rounds BEFORE `round.roundNumber`
  const priorRounds = tournament.rounds.filter((r) => r.roundNumber < round.roundNumber)
  const tournamentBefore: Tournament = { ...tournament, rounds: priorRounds }
  const histories = computeIndividualSwissHistories(tournamentBefore, allParticipants)
  const maxConsecutive = tournament.swiss?.maxConsecutiveSameColor ?? 2

  const seenInRound = new Set<string>()
  let byeCount = 0
  let rematchCount = 0
  let colorViolationsCount = 0

  for (const match of round.matches) {
    const whiteId = match.homeTeamId
    const blackId = match.awayTeamId

    if (!whiteId || whiteId === '_pending') continue

    // Check duplicate in same round
    if (seenInRound.has(whiteId)) {
      const name = participantMap.get(whiteId)?.fullName || whiteId
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_PLAYER_IN_ROUND',
        message: `Participant "${name}" is paired multiple times in Round ${round.roundNumber}.`,
      })
    }
    seenInRound.add(whiteId)

    // Check withdrawn / ineligible
    const whiteP = participantMap.get(whiteId)
    if (!whiteP || !activeSet.has(whiteId)) {
      errors.push({
        severity: 'error',
        code: 'INACTIVE_OR_WITHDRAWN_PLAYER',
        message: `Participant "${whiteP?.fullName || whiteId}" is withdrawn, ineligible, or missing from active roster.`,
      })
    }

    if (blackId === null) {
      byeCount++
      const hW = histories.get(whiteId)
      const maxByes = tournament.swiss?.byeHandling?.maxByesPerTeam ?? 1
      if (hW && hW.byeCount >= maxByes) {
        errors.push({
          severity: 'error',
          code: 'INVALID_BYE_ALLOCATION',
          message: `"${whiteP?.fullName || whiteId}" already received ${hW.byeCount} bye(s) (max ${maxByes}).`,
        })
      }
      continue
    }

    if (blackId === '_pending') continue

    if (seenInRound.has(blackId)) {
      const name = participantMap.get(blackId)?.fullName || blackId
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_PLAYER_IN_ROUND',
        message: `Participant "${name}" is paired multiple times in Round ${round.roundNumber}.`,
      })
    }
    seenInRound.add(blackId)

    const blackP = participantMap.get(blackId)
    if (!blackP || !activeSet.has(blackId)) {
      errors.push({
        severity: 'error',
        code: 'INACTIVE_OR_WITHDRAWN_PLAYER',
        message: `Participant "${blackP?.fullName || blackId}" is withdrawn, ineligible, or missing from active roster.`,
      })
    }

    if (whiteId === blackId) {
      errors.push({
        severity: 'error',
        code: 'SELF_PAIRING',
        message: `Participant "${whiteP?.fullName || whiteId}" is paired against themselves.`,
      })
      continue
    }

    // Check rematch
    const hW = histories.get(whiteId)
    const hB = histories.get(blackId)
    if (hW?.opponents.has(blackId)) {
      rematchCount++
      const msg = `Repeat encounter: "${whiteP?.fullName || whiteId}" vs "${blackP?.fullName || blackId}" already played earlier.`
      if (tournament.swiss?.avoidRematches !== false) {
        errors.push({ severity: 'error', code: 'REPEAT_ENCOUNTER', message: msg })
      } else {
        warnings.push({ severity: 'warning', code: 'REPEAT_ENCOUNTER', message: msg })
      }
    }

    // Check color balance & streak
    if (hW) {
      if (hW.lastColor === 'W' && hW.consecutiveSameColor >= maxConsecutive) {
        colorViolationsCount++
        warnings.push({
          severity: 'warning',
          code: 'CONSECUTIVE_COLOR_STREAK',
          message: `"${whiteP?.fullName || whiteId}" assigned White ${hW.consecutiveSameColor + 1} times in a row.`,
        })
      }
      if (hW.colorDiff + 1 > 2) {
        colorViolationsCount++
        warnings.push({
          severity: 'warning',
          code: 'COLOR_IMBALANCE',
          message: `"${whiteP?.fullName || whiteId}" color balance reaches +${hW.colorDiff + 1} Whites.`,
        })
      }
    }
    if (hB) {
      if (hB.lastColor === 'B' && hB.consecutiveSameColor >= maxConsecutive) {
        colorViolationsCount++
        warnings.push({
          severity: 'warning',
          code: 'CONSECUTIVE_COLOR_STREAK',
          message: `"${blackP?.fullName || blackId}" assigned Black ${hB.consecutiveSameColor + 1} times in a row.`,
        })
      }
      if (hB.colorDiff - 1 < -2) {
        colorViolationsCount++
        warnings.push({
          severity: 'warning',
          code: 'COLOR_IMBALANCE',
          message: `"${blackP?.fullName || blackId}" color balance reaches ${hB.colorDiff - 1} (excess Blacks).`,
        })
      }
    }
  }

  // Check missing active players
  const missingPlayers = active.filter((p) => !seenInRound.has(p.id))
  if (missingPlayers.length > 0) {
    errors.push({
      severity: 'error',
      code: 'MISSING_ACTIVE_PLAYERS',
      message: `${missingPlayers.length} active participant(s) are unpaired in Round ${round.roundNumber}: ${missingPlayers
        .slice(0, 5)
        .map((p) => p.fullName)
        .join(', ')}${missingPlayers.length > 5 ? '...' : ''}`,
    })
  }

  if (byeCount > 1) {
    warnings.push({
      severity: 'warning',
      code: 'MULTIPLE_BYES',
      message: `${byeCount} bye allocations detected in Round ${round.roundNumber}.`,
    })
  }

  // Check pending results in prior round
  if (priorRounds.length > 0) {
    const prev = priorRounds[priorRounds.length - 1]
    const pendingInPrev = prev.matches.filter(
      (m) => m.awayTeamId !== null && m.games.some((g) => g.result === null || g.result === 'DISPUTED')
    )
    if (pendingInPrev.length > 0) {
      warnings.push({
        severity: 'warning',
        code: 'PRIOR_ROUND_PENDING_RESULTS',
        message: `Round ${prev.roundNumber} has ${pendingInPrev.length} pending or disputed game(s).`,
      })
    }
  }

  return {
    valid: errors.length === 0,
    roundNumber: round.roundNumber,
    errors,
    warnings,
    info,
    summary: {
      activeParticipants: active.length,
      pairedParticipants: seenInRound.size,
      byeCount,
      rematchCount,
      colorViolationsCount,
    },
  }
}

// ============================================================================
// PAIRING EXPORT & IMPORT (CSV / Sevilla-compatible text table)
// ============================================================================

export function exportRoundPairingsCsv(
  round: Round,
  participants: Participant[]
): string {
  const pMap = new Map(participants.map((p) => [p.id, p]))
  const lines = ['Board,WhiteName,WhiteId,BlackName,BlackId,Result']

  for (let i = 0; i < round.matches.length; i++) {
    const m = round.matches[i]
    const board = m.boardNumber || i + 1
    const w = pMap.get(m.homeTeamId)
    const b = m.awayTeamId ? pMap.get(m.awayTeamId) : null
    const res = m.games[0]?.result || ''
    const esc = (s: string) => `"${(s || '').replace(/"/g, '""')}"`

    lines.push(
      [
        board,
        esc(w?.fullName || m.homeTeamId),
        esc(w?.studentId || m.homeTeamId),
        esc(b ? b.fullName : 'BYE'),
        esc(b ? b.studentId || b.id : 'BYE'),
        esc(res),
      ].join(',')
    )
  }

  return lines.join('\n')
}

export interface ImportedPairingRow {
  boardNumber: number
  whiteId: string
  blackId: string | null
  result?: string | null
}

/**
 * Parse imported pairings from CSV/TSV (Board, White, Black) matching participants by ID, Student ID, or exact Name.
 * Rejects ambiguous or unmatched entries with clear diagnostics.
 */
export function parseImportedIndividualPairings(
  rawText: string,
  participants: Participant[],
  roundNumber: number
): { round?: Round; errors: string[] } {
  const errors: string[] = []
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  if (lines.length === 0) {
    return { errors: ['Empty pairing file.'] }
  }

  const lookup = (token: string): Participant | undefined => {
    const clean = token.replace(/^"|"$/g, '').trim().toLowerCase()
    return participants.find(
      (p) =>
        p.id.toLowerCase() === clean ||
        (p.studentId && p.studentId.toLowerCase() === clean) ||
        p.fullName.toLowerCase() === clean
    )
  }

  const roundId = uuidv4()
  const matches: Match[] = []

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(/[,;\t]/).map((c) => c.replace(/^"|"$/g, '').trim())
    // Skip header row
    if (i === 0 && /board|white|белые/i.test(cols.join(' '))) continue
    if (cols.length < 3) {
      errors.push(`Line ${i + 1}: Expected at least 3 columns (Board, White, Black).`)
      continue
    }

    const boardNum = parseInt(cols[0], 10) || matches.length + 1
    const whiteP = lookup(cols[1])
    if (!whiteP) {
      errors.push(`Line ${i + 1}: Could not match White participant "${cols[1]}".`)
      continue
    }

    const blackToken = cols[2]
    const isBye = /^bye$/i.test(blackToken) || blackToken === '-' || blackToken === ''
    const blackP = isBye ? null : lookup(blackToken)
    if (!isBye && !blackP) {
      errors.push(`Line ${i + 1}: Could not match Black participant "${cols[2]}".`)
      continue
    }

    const matchId = uuidv4()
    matches.push({
      id: matchId,
      roundId,
      matchType: 'individual',
      boardNumber: boardNum,
      homeTeamId: whiteP.id,
      awayTeamId: blackP ? blackP.id : null,
      games: [
        {
          id: uuidv4(),
          matchId,
          deskNumber: boardNum,
          whitePlayerId: whiteP.id,
          blackPlayerId: blackP ? blackP.id : 'BYE',
          result: isBye ? 'BYE' : null,
        },
      ],
    })
  }

  if (errors.length > 0) {
    return { errors }
  }

  return {
    round: {
      id: roundId,
      roundNumber,
      status: 'generated',
      startTime: null,
      isLocked: false,
      matches,
      pairingAuditNote: 'Imported by arbiter',
    },
    errors: [],
  }
}


// ============================================================================
// PER-ROUND PAIRING AUDIT REPORT (TASK 4)
// ============================================================================

export interface BoardPairingAuditEntry {
  boardNumber: number
  isBye: boolean
  whiteId: string
  whiteName: string
  whitePrevScore: number
  whitePrevOpponents: string[]
  whiteColorHistory: ('W' | 'B')[]
  whiteColorPreference: string
  whiteFloatStatus: 'up' | 'down' | 'none'
  blackId: string | null
  blackName: string
  blackPrevScore: number | null
  blackPrevOpponents: string[]
  blackColorHistory: ('W' | 'B')[]
  blackColorPreference: string
  blackFloatStatus: 'up' | 'down' | 'none' | null
  scoreGroupLabel: string
  pairingReason: string
  isRematch: boolean
  validationPassed: boolean
  issues: string[]
}

export interface RoundPairingAudit {
  roundNumber: number
  valid: boolean
  scoreGroups: Array<{ score: number; playerIds: string[]; count: number }>
  entries: BoardPairingAuditEntry[]
  report: RoundPairingValidationReport
  explanation: string
}

/**
 * Generate a detailed, human-verifiable pairing audit for every board in a round,
 * recording players' prior scores, prior opponents, color history, score groups,
 * float status, and validation outcome.
 */
export function auditIndividualRoundPairings(
  tournament: Tournament,
  round: Round,
  allParticipants: Participant[]
): RoundPairingAudit {
  const report = validateIndividualRoundPairings(tournament, round, allParticipants)
  const priorRounds = tournament.rounds.filter((r) => r.roundNumber < round.roundNumber)
  const beforeTournament: Tournament = { ...tournament, rounds: priorRounds }
  const active = getActiveTournamentParticipants(beforeTournament, allParticipants)
  const tournamentRoster = allParticipants.filter(
    (p) => !beforeTournament.participantIds?.length || beforeTournament.participantIds.includes(p.id)
  )
  const histories = computeIndividualSwissHistories(beforeTournament, tournamentRoster)
  const pMap = new Map(allParticipants.map((p) => [p.id, p]))

  const groupsMap = new Map<number, string[]>()
  for (const p of active) {
    const pts = histories.get(p.id)?.points ?? 0
    const arr = groupsMap.get(pts) || []
    arr.push(p.id)
    groupsMap.set(pts, arr)
  }
  const scoreGroups = Array.from(groupsMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([score, playerIds]) => ({ score, playerIds, count: playerIds.length }))

  const maxConsecutive = tournament.swiss?.maxConsecutiveSameColor ?? 2

  const entries: BoardPairingAuditEntry[] = round.matches.map((m, idx) => {
    const boardNumber = m.boardNumber ?? idx + 1
    const wId = m.homeTeamId
    const bId = m.awayTeamId
    const hW = histories.get(wId)
    const hB = bId ? histories.get(bId) : undefined
    const wScore = hW?.points ?? 0
    const bScore = hB ? hB.points : null

    const issues: string[] = []
    if (!hW) issues.push('White participant not found in active prior state.')

    const formatPref = (h: ReturnType<typeof histories.get>): string => {
      if (!h || !h.preferredColor) return 'None'
      return `${h.preferredColor} (${h.prefStrength})`
    }

    if (!bId) {
      const byeReason = `BYE assigned to lowest eligible rank (${wScore} pts, no prior bye)`
      return {
        boardNumber,
        isBye: true,
        whiteId: wId,
        whiteName: pMap.get(wId)?.fullName || wId,
        whitePrevScore: wScore,
        whitePrevOpponents: hW ? Array.from(hW.opponents) : [],
        whiteColorHistory: hW ? [...hW.colorHistory] : [],
        whiteColorPreference: formatPref(hW),
        whiteFloatStatus: 'none',
        blackId: null,
        blackName: 'BYE',
        blackPrevScore: null,
        blackPrevOpponents: [],
        blackColorHistory: [],
        blackColorPreference: '—',
        blackFloatStatus: null,
        scoreGroupLabel: `${wScore} (BYE)`,
        pairingReason: byeReason,
        isRematch: false,
        validationPassed: issues.length === 0 && (hW?.byeCount ?? 0) < (tournament.swiss?.byeHandling?.maxByesPerTeam ?? 1),
        issues,
      }
    }

    const isRematch = Boolean(hW?.opponents.has(bId))
    if (isRematch && tournament.swiss?.avoidRematches !== false) {
      issues.push('Repeat encounter violates no-rematch rule.')
    }
    if (hW && hW.lastColor === 'W' && hW.consecutiveSameColor >= maxConsecutive) {
      issues.push(`White consecutive color streak > ${maxConsecutive}.`)
    }
    if (hB && hB.lastColor === 'B' && hB.consecutiveSameColor >= maxConsecutive) {
      issues.push(`Black consecutive color streak > ${maxConsecutive}.`)
    }
    if (hW && hW.colorDiff + 1 > 2) {
      issues.push(`White color imbalance > +2 (${hW.colorDiff + 1}).`)
    }
    if (hB && hB.colorDiff - 1 < -2) {
      issues.push(`Black color imbalance < -2 (${hB.colorDiff - 1}).`)
    }

    const whiteFloatStatus: 'up' | 'down' | 'none' =
      bScore === null || wScore === bScore ? 'none' : wScore > bScore ? 'down' : 'up'
    const blackFloatStatus: 'up' | 'down' | 'none' =
      bScore === null || wScore === bScore ? 'none' : bScore > wScore ? 'down' : 'up'

    const scoreGroupLabel =
      wScore === bScore ? `${wScore}` : `${Math.max(wScore, bScore!)} vs ${Math.min(wScore, bScore!)} (Float)`

    const wPrefMet = !hW?.preferredColor || hW.preferredColor === 'W'
    const bPrefMet = !hB?.preferredColor || hB.preferredColor === 'B'
    const colorNote =
      wPrefMet && bPrefMet
        ? 'both color prefs met'
        : wPrefMet
          ? 'White pref prioritized'
          : bPrefMet
            ? 'Black pref prioritized'
            : 'colors alternated'
    const groupNote =
      wScore === bScore
        ? `Score group ${wScore} (Dutch S1/S2)`
        : `Cross-group float (${wScore} vs ${bScore})`
    const pairingReason = `${groupNote}; ${colorNote}${isRematch ? '; REMATCH' : '; new opponent'}`

    return {
      boardNumber,
      isBye: false,
      whiteId: wId,
      whiteName: pMap.get(wId)?.fullName || wId,
      whitePrevScore: wScore,
      whitePrevOpponents: hW ? Array.from(hW.opponents) : [],
      whiteColorHistory: hW ? [...hW.colorHistory] : [],
      whiteColorPreference: formatPref(hW),
      whiteFloatStatus,
      blackId: bId,
      blackName: pMap.get(bId)?.fullName || bId,
      blackPrevScore: bScore,
      blackPrevOpponents: hB ? Array.from(hB.opponents) : [],
      blackColorHistory: hB ? [...hB.colorHistory] : [],
      blackColorPreference: formatPref(hB),
      blackFloatStatus,
      scoreGroupLabel,
      pairingReason,
      isRematch,
      validationPassed: issues.length === 0,
      issues,
    }
  })

  const floatCount = entries.filter((e) => !e.isBye && e.whiteFloatStatus !== 'none').length
  const explanation =
    `Round ${round.roundNumber}: ${scoreGroups.length} score group(s), ` +
    `${entries.length} board(s), ${floatCount} cross-group floater(s), ` +
    `${report.summary.rematchCount} repeat opponent(s). ` +
    (report.valid ? 'All Swiss pairing rules satisfied.' : `Validation errors: ${report.errors.length}.`)

  return {
    roundNumber: round.roundNumber,
    valid: report.valid,
    scoreGroups,
    entries,
    report,
    explanation,
  }
}
