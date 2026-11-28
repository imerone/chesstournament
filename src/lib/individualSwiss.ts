// ============================================================================
// INDIVIDUAL SWISS, ROUND ROBIN & KNOCKOUT PAIRING ENGINE — Curius v3.0
// ============================================================================
// Deterministic pairing engine for Individual tournaments:
// - FIDE Dutch-style S1/S2 score group pairing with multi-group backtracking
// - Strict rematch prevention (stops with diagnostic if unpairable without rematch)
// - Color history, color balance (|W - B| <= 2), max consecutive streak (<= 2)
// - Float history tracking (avoids consecutive same-direction floats)
// - Odd participant bye allocation (lowest eligible without prior bye)
// - Supports withdrawals, late registrations, and Individual RR/KO generation
// ============================================================================

import { v4 as uuidv4 } from 'uuid'
import type {
  Game,
  KnockoutConfig,
  Match,
  PairingWarning,
  Participant,
  Round,
  SwissConfig,
  Tournament,
} from '../types'
import { PRESIDENTS_CUP_TIEBREAK_ORDER } from './presets'
import { generateCirclePairings } from './roundRobin'

// ============================================================================
// TYPES
// ============================================================================

export type ColorPrefStrength = 'absolute' | 'strong' | 'mild' | 'none'

export interface IndividualSwissHistory {
  participantId: string
  seedIndex: number
  points: number
  wins: number
  opponents: Set<string> // All prior paired opponents (OTB, forfeits, and UNPLAYED)
  playedOpponents: Set<string> // Only actual over-the-board opponents
  colorHistory: ('W' | 'B')[]
  whiteCount: number
  blackCount: number
  colorDiff: number // whiteCount - blackCount
  lastColor: 'W' | 'B' | null
  consecutiveSameColor: number
  preferredColor: 'W' | 'B' | null
  prefStrength: ColorPrefStrength
  byeCount: number
  floatHistory: ('down' | 'up' | 'none')[]
  missedRounds: number
}

export interface IndividualPairingDecision {
  boardNumber: number
  whiteParticipantId: string
  blackParticipantId: string | null // null = BYE
  isBye: boolean
  isRematch: boolean
  colorPenalty: number
}

export interface IndividualPairingResult {
  pairings: IndividualPairingDecision[]
  warnings: PairingWarning[]
  error?: string
}

// ============================================================================
// ELIGIBLE PARTICIPANTS & SEEDING
// ============================================================================

export function getActiveTournamentParticipants(
  tournament: Tournament,
  allParticipants: Participant[]
): Participant[] {
  const ids = new Set(tournament.participantIds || [])
  return allParticipants.filter(
    (p) =>
      ids.has(p.id) &&
      p.registrationStatus !== 'withdrawn' &&
      p.registrationStatus !== 'disqualified' &&
      p.eligibilityStatus !== 'ineligible'
  )
}

export function sortParticipantsBySeed(participants: Participant[]): Participant[] {
  return [...participants].sort((a, b) => {
    const rA = a.rating ?? 0
    const rB = b.rating ?? 0
    if (rB !== rA) return rB - rA
    const nameCmp = a.fullName.localeCompare(b.fullName)
    if (nameCmp !== 0) return nameCmp
    return a.id.localeCompare(b.id)
  })
}

// ============================================================================
// HISTORY COMPUTATION
// ============================================================================

export function computeIndividualSwissHistories(
  tournament: Tournament,
  participants: Participant[]
): Map<string, IndividualSwissHistory> {
  const seeded = sortParticipantsBySeed(participants)
  const seedMap = new Map(seeded.map((p, idx) => [p.id, idx]))
  const config = tournament.swiss || getDefaultIndividualSwissConfig(participants.length)
  const maxStreak = config.maxConsecutiveSameColor ?? 2

  const histories = new Map<string, IndividualSwissHistory>()
  for (const p of seeded) {
    histories.set(p.id, {
      participantId: p.id,
      seedIndex: seedMap.get(p.id) ?? 0,
      points: 0,
      wins: 0,
      opponents: new Set<string>(),
      playedOpponents: new Set<string>(),
      colorHistory: [],
      whiteCount: 0,
      blackCount: 0,
      colorDiff: 0,
      lastColor: null,
      consecutiveSameColor: 0,
      preferredColor: null,
      prefStrength: 'none',
      byeCount: 0,
      floatHistory: [],
      missedRounds: 0,
    })
  }

  for (const round of tournament.rounds) {
    const appearedInRound = new Set<string>()
    const scoreBeforeRound = new Map<string, number>()
    for (const [id, h] of histories) {
      scoreBeforeRound.set(id, h.points)
    }

    for (const match of round.matches) {
      if (match.awayTeamId === null) {
        const h = histories.get(match.homeTeamId)
        if (h) {
          appearedInRound.add(match.homeTeamId)
          const byeResult = match.games[0]?.result
          if (byeResult === 'UNPLAYED') {
            h.missedRounds++
          } else {
            h.byeCount++
            h.points += config.byeHandling?.points ?? config.points.win
          }
          h.floatHistory.push('none')
        }
        continue
      }

      for (const game of match.games) {
        const wId = game.whitePlayerId
        const bId = game.blackPlayerId
        const hW = histories.get(wId)
        const hB = histories.get(bId)

        if (hW) appearedInRound.add(wId)
        if (hB) appearedInRound.add(bId)

        const isPlayedOnBoard =
          game.result === '1-0' ||
          game.result === '0-1' ||
          game.result === '0.5-0.5'

        // Record ALL paired opponents (including forfeits and UNPLAYED) to enforce strict no-repeat pairing rules
        if (bId && bId !== 'BYE' && wId && wId !== 'BYE') {
          if (hW) hW.opponents.add(bId)
          if (hB) hB.opponents.add(wId)
          if (isPlayedOnBoard) {
            if (hW) hW.playedOpponents.add(bId)
            if (hB) hB.playedOpponents.add(wId)
          }
        }

        // Color history updates ONLY for actual over-the-board games (FIDE C.04.3 Art. 1.8)
        if (isPlayedOnBoard) {
          if (hW) {
            hW.colorHistory.push('W')
            hW.whiteCount++
          }
          if (hB) {
            hB.colorHistory.push('B')
            hB.blackCount++
          }
        }

        // Float history
        const wPts = scoreBeforeRound.get(wId) ?? 0
        const bPts = scoreBeforeRound.get(bId) ?? 0
        if (hW) {
          hW.floatHistory.push(wPts > bPts ? 'down' : wPts < bPts ? 'up' : 'none')
        }
        if (hB) {
          hB.floatHistory.push(bPts > wPts ? 'down' : bPts < wPts ? 'up' : 'none')
        }

        // Points & wins
        switch (game.result) {
          case '1-0':
            if (hW) {
              hW.points += config.points.win
              hW.wins++
            }
            if (hB) hB.points += config.points.loss
            break
          case '1-0F':
            if (hW) {
              hW.points += config.points.win
              hW.wins++
            }
            if (hB) hB.points += config.points.loss
            break
          case '0-1':
            if (hB) {
              hB.points += config.points.win
              hB.wins++
            }
            if (hW) hW.points += config.points.loss
            break
          case '0-1F':
            if (hB) {
              hB.points += config.points.win
              hB.wins++
            }
            if (hW) hW.points += config.points.loss
            break
          case '0.5-0.5':
            if (hW) hW.points += config.points.draw
            if (hB) hB.points += config.points.draw
            break
          case 'BYE':
            if (hW) hW.points += config.byeHandling?.points ?? config.points.win
            break
          case '0-0F':
          case 'UNPLAYED':
          case 'DISPUTED':
          case null:
            break
        }
      }
    }

    // Track late entrants who missed this round
    for (const [id, h] of histories) {
      if (!appearedInRound.has(id)) {
        h.missedRounds++
      }
    }
  }

  // Finalize color preference metadata
  for (const h of histories.values()) {
    h.colorDiff = h.whiteCount - h.blackCount
    h.lastColor = h.colorHistory.length > 0 ? h.colorHistory[h.colorHistory.length - 1] : null
    let streak = 0
    for (let i = h.colorHistory.length - 1; i >= 0; i--) {
      if (h.colorHistory[i] === h.lastColor) streak++
      else break
    }
    h.consecutiveSameColor = streak

    if (h.colorHistory.length === 0) {
      h.preferredColor = null
      h.prefStrength = 'none'
    } else if (h.colorDiff >= 2 || (h.lastColor === 'W' && streak >= maxStreak)) {
      h.preferredColor = 'B'
      h.prefStrength = 'absolute'
    } else if (h.colorDiff <= -2 || (h.lastColor === 'B' && streak >= maxStreak)) {
      h.preferredColor = 'W'
      h.prefStrength = 'absolute'
    } else if (h.colorDiff === 1) {
      h.preferredColor = 'B'
      h.prefStrength = 'strong'
    } else if (h.colorDiff === -1) {
      h.preferredColor = 'W'
      h.prefStrength = 'strong'
    } else {
      h.preferredColor = h.lastColor === 'W' ? 'B' : 'W'
      h.prefStrength = 'mild'
    }
  }

  return histories
}

// ============================================================================
// COLOR ASSIGNMENT & PENALTY SCORING
// ============================================================================

function computeOrientationPenalty(
  whiteHist: IndividualSwissHistory,
  blackHist: IndividualSwissHistory,
  maxConsecutive: number
): number {
  let penalty = 0

  // Hard C3 violation: assigning W to someone with >= maxConsecutive W, or B to someone with >= maxConsecutive B
  if (whiteHist.lastColor === 'W' && whiteHist.consecutiveSameColor >= maxConsecutive) {
    penalty += 100000
  }
  if (blackHist.lastColor === 'B' && blackHist.consecutiveSameColor >= maxConsecutive) {
    penalty += 100000
  }

  // Hard color difference > 2 violation
  const newWhiteDiff = whiteHist.colorDiff + 1
  const newBlackDiff = blackHist.colorDiff - 1
  if (Math.abs(newWhiteDiff) > 2) penalty += 50000
  if (Math.abs(newBlackDiff) > 2) penalty += 50000

  // Color preference satisfaction (FIDE C.04.3 Art. 5.2.1 / 5.2.2)
  if (whiteHist.preferredColor === 'B') {
    penalty += whiteHist.prefStrength === 'absolute' ? 10000 : whiteHist.prefStrength === 'strong' ? 500 : 50
  }
  if (blackHist.preferredColor === 'W') {
    penalty += blackHist.prefStrength === 'absolute' ? 10000 : blackHist.prefStrength === 'strong' ? 500 : 50
  }

  // Soft consecutive repeat penalty
  if (whiteHist.lastColor === 'W') penalty += 5
  if (blackHist.lastColor === 'B') penalty += 5

  return penalty
}

/**
 * FIDE C.04.3 Art. 5.2.3:
 * Scan backwards through played color histories to find the most recent round where
 * one player had White and the other had Black, and reverse those colors.
 */
function resolveColorTieByHistory(
  histA: IndividualSwissHistory,
  histB: IndividualSwissHistory
): 'A_WHITE' | 'B_WHITE' | null {
  const lenA = histA.colorHistory.length
  const lenB = histB.colorHistory.length
  const common = Math.min(lenA, lenB)
  for (let k = 1; k <= common; k++) {
    const cA = histA.colorHistory[lenA - k]
    const cB = histB.colorHistory[lenB - k]
    if (cA !== cB) {
      // Reverse the differing round's colors: whoever had Black gets White
      return cA === 'B' ? 'A_WHITE' : 'B_WHITE'
    }
  }
  return null
}

export function assignColorsForPair(
  playerA: string,
  playerB: string,
  histories: Map<string, IndividualSwissHistory>,
  boardIndex: number,
  colorBalanceEnabled: boolean,
  maxConsecutive: number
): { white: string; black: string; penalty: number } {
  const histA = histories.get(playerA)!
  const histB = histories.get(playerB)!

  if (!colorBalanceEnabled) {
    return boardIndex % 2 === 0
      ? { white: playerA, black: playerB, penalty: 0 }
      : { white: playerB, black: playerA, penalty: 0 }
  }

  // FIDE C.04.3 Art. 5.1 / 5.2.5 (both have no played color history yet)
  if (histA.colorHistory.length === 0 && histB.colorHistory.length === 0) {
    const aIsHigher = comparePlayerRank(histA, histB) <= 0
    const higher = aIsHigher ? playerA : playerB
    const lower = aIsHigher ? playerB : playerA
    return boardIndex % 2 === 0
      ? { white: higher, black: lower, penalty: 0 }
      : { white: lower, black: higher, penalty: 0 }
  }

  const penAWhite = computeOrientationPenalty(histA, histB, maxConsecutive)
  const penBWhite = computeOrientationPenalty(histB, histA, maxConsecutive)

  if (penAWhite < penBWhite) {
    return { white: playerA, black: playerB, penalty: penAWhite }
  }
  if (penBWhite < penAWhite) {
    return { white: playerB, black: playerA, penalty: penBWhite }
  }

  // Tied on preference strength & safety (5.2.3): compare played color histories backwards
  const histDecision = resolveColorTieByHistory(histA, histB)
  if (histDecision === 'A_WHITE') {
    return { white: playerA, black: playerB, penalty: penAWhite }
  }
  if (histDecision === 'B_WHITE') {
    return { white: playerB, black: playerA, penalty: penBWhite }
  }

  // FIDE C.04.3 Art. 5.2.4: Grant the color preference of the higher-ranked player
  const aIsHigher = comparePlayerRank(histA, histB) <= 0
  const higherHist = aIsHigher ? histA : histB
  const higherId = aIsHigher ? playerA : playerB
  const lowerId = aIsHigher ? playerB : playerA

  if (higherHist.preferredColor === 'B') {
    return { white: lowerId, black: higherId, penalty: penBWhite }
  }
  return { white: higherId, black: lowerId, penalty: penAWhite }
}

function comparePlayerRank(a: IndividualSwissHistory, b: IndividualSwissHistory): number {
  if (b.points !== a.points) return b.points - a.points
  return a.seedIndex - b.seedIndex
}

// ============================================================================
// DUTCH S1 / S2 SCORE GROUP PAIRING WITH BACKTRACKING
// ============================================================================

export function getDefaultIndividualSwissConfig(participantCount: number): SwissConfig {
  const defaultRounds =
    participantCount < 2 ? 1 : Math.max(Math.ceil(Math.log2(participantCount)), 3)
  return {
    rounds: defaultRounds,
    double: false,
    points: { win: 1, draw: 0.5, loss: 0 },
    pairingMethod: 'dutch',
    avoidRematches: true,
    colorBalance: true,
    maxConsecutiveSameColor: 2,
    unplayedBuchholzMode: 'fide_virtual',
    byeHandling: {
      enabled: true,
      points: 1,
      maxByesPerTeam: 1,
    },
    tiebreakOrder: [...PRESIDENTS_CUP_TIEBREAK_ORDER],
    drawingOfLots: [],
  }
}

function getOrderedByeCandidates(
  orderedIds: string[],
  histories: Map<string, IndividualSwissHistory>,
  maxByes: number
): string[] {
  const eligible = orderedIds.filter((id) => {
    const h = histories.get(id)
    return h ? h.byeCount < maxByes : false
  })
  // Sort ascending by points, then descending by seedIndex (lowest score & lowest initial seed first)
  return [...eligible].sort((a, b) => {
    const ha = histories.get(a)!
    const hb = histories.get(b)!
    if (ha.points !== hb.points) return ha.points - hb.points
    return hb.seedIndex - ha.seedIndex
  })
}

interface RawPair {
  a: string
  b: string
}

/**
 * Compute FIDE C.04.3 float repeat cost for a player floating in direction `dir`
 * based on their last two rounds (r-1 heavier than r-2 per C12–C15).
 */
function recentFloatCost(h: IndividualSwissHistory, dir: 'down' | 'up'): number {
  const len = h.floatHistory.length
  let cost = 0
  if (len >= 1 && h.floatHistory[len - 1] === dir) cost += 10
  if (len >= 2 && h.floatHistory[len - 2] === dir) cost += 3
  return cost
}

/**
 * Evaluate single pair quality for FIDE Dutch C.04.3 criteria:
 * returns penalty components ordered cleanly.
 */
function evaluatePairMetrics(
  a: string,
  b: string,
  histories: Map<string, IndividualSwissHistory>,
  allowRematches: boolean,
  maxConsecutive: number,
  allowColorViolations: boolean
): {
  valid: boolean
  absColorClash: number
  strongUnmet: number
  mildUnmet: number
  upfloatRepeat: number
  colorPen: number
} {
  const hA = histories.get(a)!
  const hB = histories.get(b)!

  if (!allowRematches && hA.opponents.has(b)) {
    return { valid: false, absColorClash: 99, strongUnmet: 99, mildUnmet: 99, upfloatRepeat: 99, colorPen: 999999 }
  }

  const pAB = computeOrientationPenalty(hA, hB, maxConsecutive)
  const pBA = computeOrientationPenalty(hB, hA, maxConsecutive)
  const bestPen = Math.min(pAB, pBA)

  // Hard C3 check (>= 50000 means streak >= maxConsecutive or |colorDiff| > 2 for BOTH orientations!)
  const absColorClash = bestPen >= 50000 ? 1 : 0
  if (!allowColorViolations && absColorClash > 0) {
    return { valid: false, absColorClash: 1, strongUnmet: 99, mildUnmet: 99, upfloatRepeat: 99, colorPen: bestPen }
  }

  const chosenWhite = pAB <= pBA ? hA : hB
  const chosenBlack = pAB <= pBA ? hB : hA

  let strongUnmet = 0
  if (chosenWhite.preferredColor === 'B' && (chosenWhite.prefStrength === 'strong' || chosenWhite.prefStrength === 'absolute')) strongUnmet++
  if (chosenBlack.preferredColor === 'W' && (chosenBlack.prefStrength === 'strong' || chosenBlack.prefStrength === 'absolute')) strongUnmet++

  let mildUnmet = 0
  if (chosenWhite.preferredColor === 'B' && chosenWhite.prefStrength === 'mild') mildUnmet++
  if (chosenBlack.preferredColor === 'W' && chosenBlack.prefStrength === 'mild') mildUnmet++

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
    colorPen: bestPen,
  }
}

function compareTuples(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return a.length - b.length
}

/**
 * True bracket-by-bracket FIDE Dutch System pairing solver:
 * - Processes score brackets strictly from highest score to lowest score.
 * - Within each bracket B = MDP ∪ Residents:
 *   1. Forms S1 (top half, including all MDPs) and S2 (bottom half).
 *   2. Maximizes pairs inside B (minimizing downfloaters / PSD).
 *   3. Protects C1 (no repeat encounters) & C3 (color bounds / no 3-in-a-row).
 *   4. Minimizes consecutive same-direction floats (C12–C15), maximizes color satisfaction (C10–C11),
 *      and resolves ties strictly in Dutch S1[i] vs S2[i] transposition order.
 *   5. Verifies lower-bracket remainder feasibility with backtracking.
 */
function solveDutchPairings(
  orderedIds: string[],
  histories: Map<string, IndividualSwissHistory>,
  allowRematches: boolean,
  maxConsecutive: number,
  allowColorViolations: boolean
): RawPair[] | null {
  const total = orderedIds.length
  if (total === 0) return []
  if (total % 2 !== 0) return null

  const sortedAll = [...orderedIds].sort((a, b) => comparePlayerRank(histories.get(a)!, histories.get(b)!))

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

  function isQuickFeasible(pool: string[]): boolean {
    if (pool.length === 0) return true
    if (pool.length % 2 !== 0) return false
    if (allowRematches && allowColorViolations) return true

    // Every player must have >= 1 legal partner inside `pool`
    const adj = new Map<string, string[]>()
    for (const u of pool) {
      const validNeighbors: string[] = []
      for (const v of pool) {
        if (v !== u && evaluatePairMetrics(u, v, histories, allowRematches, maxConsecutive, allowColorViolations).valid) {
          validNeighbors.push(v)
        }
      }
      if (validNeighbors.length === 0) return false
      adj.set(u, validNeighbors)
    }

    // For smaller remainders, verify an exact matching exists using MRV + budget
    if (pool.length <= 24) {
      const rem = new Set(pool)
      let budget = 1500
      const checkMatch = (): boolean => {
        if (rem.size === 0) return true
        if (--budget <= 0) return true // fallback assume feasible if budget hit
        let bestId = ''
        let bestDeg = Infinity
        for (const id of rem) {
          let deg = 0
          for (const nb of adj.get(id)!) {
            if (rem.has(nb)) deg++
          }
          if (deg === 0) return false
          if (deg < bestDeg) {
            bestDeg = deg
            bestId = id
            if (deg === 1) break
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

  // Fast bounded Dutch S1/S2 solver inside one bracket for a specific remaining list (size 2k)
  function solveLargeSubsetS1S2(subset: string[]): RawPair[] | null {
    const m = subset.length
    if (m === 0) return []
    const half = m / 2
    const s1List = subset.slice(0, half)
    const s2List = subset.slice(half)
    const s2IdxMap = new Map(s2List.map((id, i) => [id, i]))
    const paired = new Set<string>()
    const out: RawPair[] = []
    let nodes = 0
    const MAX_NODES = 6000

    function dfs(s1Cursor: number): boolean {
      if (out.length === half) return true
      if (++nodes > MAX_NODES) return false

      // Find next unpaired highest-ranked player across full subset
      let anchor = ''
      let idealS2Idx = 0
      while (s1Cursor < s1List.length && paired.has(s1List[s1Cursor])) s1Cursor++
      if (s1Cursor < s1List.length) {
        anchor = s1List[s1Cursor]
        idealS2Idx = s1Cursor
      } else {
        anchor = subset.find((id) => !paired.has(id)) || ''
        idealS2Idx = 0
      }
      if (!anchor) return out.length === half

      const candidates = subset
        .filter((cand) => cand !== anchor && !paired.has(cand))
        .map((cand) => {
          const metrics = evaluatePairMetrics(anchor, cand, histories, allowRematches, maxConsecutive, allowColorViolations)
          if (!metrics.valid) return null
          const inS2 = s2IdxMap.has(cand) ? 0 : 1
          const s2Pos = s2IdxMap.get(cand) ?? m
          const dist = inS2 === 0 ? Math.abs(s2Pos - idealS2Idx) : m + subset.indexOf(cand)
          return {
            cand,
            score: [
              metrics.absColorClash,
              inS2, // Strictly prefer S1 vs S2
              metrics.strongUnmet,
              metrics.upfloatRepeat,
              metrics.mildUnmet,
              dist,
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
        if (dfs(s1Cursor + 1)) return true
        out.pop()
        paired.delete(cand)
      }
      paired.delete(anchor)
      return false
    }

    return dfs(0) ? out : null
  }

  // Exact branch-and-bound enumerator for small/medium brackets (N <= 12) producing sorted candidate splits
  interface BracketSolution {
    pairs: RawPair[]
    downfloaters: string[]
    tuple: number[]
    floaterKey: string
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

    // Enumerate choosing `needDF` downfloaters, then solving optimal S1/S2 pairing of the remaining 2k players
    const dfSets: string[][] = []
    const curDf: string[] = []
    function pickDF(startIdx: number) {
      if (curDf.length === needDF) {
        dfSets.push([...curDf])
        return
      }
      // Build in reverse so lower-ranked players are tried first
      for (let i = startIdx; i >= 0; i--) {
        curDf.push(bracket[i])
        pickDF(i - 1)
        curDf.pop()
      }
    }
    pickDF(n - 1)

    // Pre-sort DF sets by FIDE C6/C12-C15 criteria so best floaters appear first
    dfSets.sort((d1, d2) => {
      const tupleForDF = (ds: string[]) => {
        const mdpsLeft = ds.filter((id) => mdpSet.has(id)).length
        const scoreSum = ds.reduce((s, id) => s + histories.get(id)!.points, 0)
        const repDown = ds.reduce((s, id) => s + recentFloatCost(histories.get(id)!, 'down'), 0)
        const rankPen = ds.reduce((s, id) => s - posInBracket.get(id)!, 0)
        return [mdpsLeft, Math.round(scoreSum * 100), repDown, rankPen]
      }
      return compareTuples(tupleForDF(d1), tupleForDF(d2))
    })

    for (const df of dfSets) {
      const dfSet = new Set(df)
      const sub = bracket.filter((id) => !dfSet.has(id))
      if (sub.length === 0) {
        const mdpsLeft = df.filter((id) => mdpSet.has(id)).length
        const scoreSum = df.reduce((s, id) => s + histories.get(id)!.points, 0)
        const repDown = df.reduce((s, id) => s + recentFloatCost(histories.get(id)!, 'down'), 0)
        const rankPen = df.reduce((s, id) => s - posInBracket.get(id)!, 0)
        const key = df.join(',')
        solutionsByKey.set(key, {
          pairs: [],
          downfloaters: df,
          tuple: [0, mdpsLeft, Math.round(scoreSum * 100), repDown, 0, 0, 0, rankPen, 0],
          floaterKey: key,
        })
        continue
      }

      const half = sub.length / 2
      const s2 = sub.slice(half)
      const s2Map = new Map(s2.map((id, idx) => [id, idx]))

      // Find optimal pairing of `sub`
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
        cDev: number
      ) {
        if (++subNodes > 1500) return
        if (bestSubCost && compareTuples([cAbs, cStrong, cUp, cMild, cDev], bestSubCost) >= 0) {
          return
        }
        while (cursor < sub.length && pairedSub.has(sub[cursor])) cursor++
        if (cursor >= sub.length) {
          bestSubCost = [cAbs, cStrong, cUp, cMild, cDev]
          bestSubPairs = [...curSubPairs]
          return
        }

        const anchor = sub[cursor]
        const anchorIdeal = cursor < half ? cursor : -1
        pairedSub.add(anchor)

        const cands = sub
          .filter((id) => !pairedSub.has(id))
          .map((cand) => {
            const m = evaluatePairMetrics(anchor, cand, histories, allowRematches, maxConsecutive, allowColorViolations)
            if (!m.valid) return null
            const inSameHalf = s2Map.has(cand) === s2Map.has(anchor) ? 1 : 0
            const dev =
              anchorIdeal >= 0 && s2Map.has(cand)
                ? Math.abs(s2Map.get(cand)! - anchorIdeal)
                : Math.abs(sub.indexOf(cand) - cursor) + half
            const stepCost = [m.absColorClash, inSameHalf, m.strongUnmet, m.upfloatRepeat, m.mildUnmet, dev]
            return { cand, m, dev: inSameHalf * half + dev, stepCost }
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
            cDev + item.dev
          )
          curSubPairs.pop()
          pairedSub.delete(item.cand)
        }
        pairedSub.delete(anchor)
      }

      solveSub(0, 0, 0, 0, 0, 0)

      if (bestSubPairs && bestSubCost) {
        const mdpsLeft = df.filter((id) => mdpSet.has(id)).length
        const scoreSum = df.reduce((s, id) => s + histories.get(id)!.points, 0)
        const repDown = df.reduce((s, id) => s + recentFloatCost(histories.get(id)!, 'down'), 0)
        const rankPen = df.reduce((s, id) => s - posInBracket.get(id)!, 0)
        const key = df.join(',')
        const fullTuple = [
          bestSubCost[0], // absColorClash
          mdpsLeft, // MDPs forced down again
          Math.round(scoreSum * 100), // PSD / downfloater scores
          repDown, // consecutive downfloat penalty
          bestSubCost[1], // strong color preference clashes
          bestSubCost[2], // repeated upfloats
          bestSubCost[3], // mild color clashes
          rankPen, // lower seed floats preferred
          bestSubCost[4], // S1/S2 transposition deviation
        ]
        const prev = solutionsByKey.get(key)
        if (!prev || compareTuples(fullTuple, prev.tuple) < 0) {
          solutionsByKey.set(key, {
            pairs: bestSubPairs,
            downfloaters: df,
            tuple: fullTuple,
            floaterKey: key,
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
      comparePlayerRank(histories.get(a)!, histories.get(b)!)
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
        // Large bracket (n > 12): pair directly using S1/S2 ordered solver
        const needDF = n - 2 * k
        if (needDF === 0) {
          if (isQuickFeasible(restBelow)) {
            const pairs = solveLargeSubsetS1S2(bracket)
            if (pairs) {
              const tail = solveBracket(levelIdx + 1, [])
              if (tail) return [...pairs, ...tail]
            }
          }
        } else if (needDF === 1) {
          // Order candidate single downfloaters: residents before MDPs, no recent downfloat, lowest rank first
          const dfOrder = [...bracket].sort((a, b) => {
            const tA = [
              mdpSet.has(a) ? 1 : 0,
              recentFloatCost(histories.get(a)!, 'down'),
              -bracket.indexOf(a),
            ]
            const tB = [
              mdpSet.has(b) ? 1 : 0,
              recentFloatCost(histories.get(b)!, 'down'),
              -bracket.indexOf(b),
            ]
            return compareTuples(tA, tB)
          })
          for (const dfId of dfOrder) {
            const sub = bracket.filter((id) => id !== dfId)
            if (!isQuickFeasible([dfId, ...restBelow])) continue
            const pairs = solveLargeSubsetS1S2(sub)
            if (pairs) {
              const tail = solveBracket(levelIdx + 1, [dfId])
              if (tail) return [...pairs, ...tail]
            }
          }
        } else {
          // Multi-downfloater fallback for huge constrained bracket: take lowest-priority `needDF` players
          const dfOrder = [...bracket].sort((a, b) => {
            const tA = [mdpSet.has(a) ? 1 : 0, recentFloatCost(histories.get(a)!, 'down'), -bracket.indexOf(a)]
            const tB = [mdpSet.has(b) ? 1 : 0, recentFloatCost(histories.get(b)!, 'down'), -bracket.indexOf(b)]
            return compareTuples(tA, tB)
          })
          const df = dfOrder.slice(0, needDF)
          const dfSet = new Set(df)
          const sub = bracket.filter((id) => !dfSet.has(id))
          if (isQuickFeasible([...df, ...restBelow])) {
            const pairs = solveLargeSubsetS1S2(sub)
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
// MAIN INDIVIDUAL SWISS PAIRING ENTRY POINT
// ============================================================================

export function generateIndividualSwissPairings(
  tournament: Tournament,
  allParticipants: Participant[],
  roundIndex: number,
  options?: { allowForcedRematch?: boolean }
): IndividualPairingResult {
  const tournamentRoster = allParticipants.filter((p) =>
    !tournament.participantIds?.length || tournament.participantIds.includes(p.id)
  )
  const active = getActiveTournamentParticipants(tournament, allParticipants)
  const config = tournament.swiss || getDefaultIndividualSwissConfig(active.length)
  const warnings: PairingWarning[] = []

  if (active.length < 2) {
    return {
      pairings: [],
      warnings,
      error: `At least 2 active eligible participants are required (currently ${active.length}).`,
    }
  }

  // Compute histories over the FULL tournament roster so withdrawn/earlier opponents preserve exact prior scores
  const histories = computeIndividualSwissHistories(tournament, tournamentRoster)

  // Deterministic ranking: points desc, seedIndex asc
  const orderedIds = active
    .map((p) => p.id)
    .sort((a, b) => comparePlayerRank(histories.get(a)!, histories.get(b)!))

  const maxConsecutive = config.maxConsecutiveSameColor ?? 2
  const avoidRematches = config.avoidRematches !== false

  let byeId: string | null = null
  let rawPairs: RawPair[] | null = null

  const attemptWithPool = (pool: string[]): { pairs: RawPair[] | null; relaxedC3: boolean; forcedRematch: boolean } => {
    // Pass 1: Strict C1 (no rematches) + Strict C3 (color balance & streak)
    const p1 = solveDutchPairings(pool, histories, !avoidRematches, maxConsecutive, false)
    if (p1) return { pairs: p1, relaxedC3: false, forcedRematch: false }

    // Pass 2: Strict C1 + Relaxed C3 (only if strict color balance has no valid matching, per FIDE Art. 3.1.2)
    const p2 = solveDutchPairings(pool, histories, !avoidRematches, maxConsecutive, true)
    if (p2) return { pairs: p2, relaxedC3: true, forcedRematch: false }

    // Pass 3: Arbiter forced rematch fallback ONLY when explicitly authorized
    if (options?.allowForcedRematch && avoidRematches) {
      const p3 = solveDutchPairings(pool, histories, true, maxConsecutive, true)
      if (p3) return { pairs: p3, relaxedC3: true, forcedRematch: true }
    }

    return { pairs: null, relaxedC3: false, forcedRematch: false }
  }

  let usedRelaxedC3 = false
  let usedForcedRematch = false

  if (orderedIds.length % 2 === 1) {
    const maxByes = config.byeHandling?.maxByesPerTeam ?? 1
    const byeCandidates = getOrderedByeCandidates(orderedIds, histories, maxByes)

    if (byeCandidates.length === 0) {
      if (options?.allowForcedRematch) {
        const fbBye = orderedIds[orderedIds.length - 1]
        const res = attemptWithPool(orderedIds.filter((id) => id !== fbBye))
        byeId = fbBye
        rawPairs = res.pairs
        usedRelaxedC3 = res.relaxedC3
        usedForcedRematch = res.forcedRematch
      } else {
        return {
          pairings: [],
          warnings,
          error: `All active participants have already received the maximum (${maxByes}) bye(s). Cannot assign a fair bye.`,
        }
      }
    } else {
      // Enforce FIDE C.04.3 criteria precedence ([C1] > [C3] > [C4] > [C5]):
      // Search strict Pass 1 (C1 + C3) across BYE candidates (ordered lowest score first)
      // before relaxing C3 (Pass 2) or allowing forced rematches (Pass 3).
      for (const candBye of byeCandidates) {
        const p1 = solveDutchPairings(
          orderedIds.filter((id) => id !== candBye),
          histories,
          !avoidRematches,
          maxConsecutive,
          false
        )
        if (p1) {
          byeId = candBye
          rawPairs = p1
          break
        }
      }

      if (!rawPairs) {
        for (const candBye of byeCandidates) {
          const p2 = solveDutchPairings(
            orderedIds.filter((id) => id !== candBye),
            histories,
            !avoidRematches,
            maxConsecutive,
            true
          )
          if (p2) {
            byeId = candBye
            rawPairs = p2
            usedRelaxedC3 = true
            break
          }
        }
      }

      if (!rawPairs && options?.allowForcedRematch && avoidRematches) {
        for (const candBye of byeCandidates) {
          const p3 = solveDutchPairings(
            orderedIds.filter((id) => id !== candBye),
            histories,
            true,
            maxConsecutive,
            true
          )
          if (p3) {
            byeId = candBye
            rawPairs = p3
            usedRelaxedC3 = true
            usedForcedRematch = true
            break
          }
        }
      }
    }
  } else {
    const res = attemptWithPool(orderedIds)
    rawPairs = res.pairs
    usedRelaxedC3 = res.relaxedC3
    usedForcedRematch = res.forcedRematch
  }

  if (!rawPairs) {
    if (avoidRematches && !options?.allowForcedRematch) {
      warnings.push({
        severity: 'error',
        code: 'NO_NON_REMATCH_PAIRING',
        message: `No valid pairing exists in Round ${roundIndex + 1} without repeating an earlier encounter. Arbiter override or manual pairing is required.`,
      })
      return {
        pairings: [],
        warnings,
        error: `Cannot pair Round ${roundIndex + 1} without violating the no-rematch rule.`,
      }
    }
    return {
      pairings: [],
      warnings,
      error: 'Swiss pairing solver could not find a valid pairing.',
    }
  }

  if (usedForcedRematch) {
    warnings.push({
      severity: 'warning',
      code: 'FORCED_REMATCH_AUTHORIZED',
      message: `Round ${roundIndex + 1} includes forced rematch(es) under arbiter authorization.`,
    })
  } else if (usedRelaxedC3) {
    warnings.push({
      severity: 'warning',
      code: 'COLOR_STREAK_RELAXED',
      message: `Round ${roundIndex + 1} required relaxing strict color bounds to preserve non-rematch pairings.`,
    })
  }

  // Sort pairings by board importance (highest score first, then seed)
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
    const bestSeed1 = Math.min(h1a.seedIndex, h1b.seedIndex)
    const bestSeed2 = Math.min(h2a.seedIndex, h2b.seedIndex)
    return bestSeed1 - bestSeed2
  })

  // Assign colors deterministically
  const pairings: IndividualPairingDecision[] = rawPairs.map((pair, idx) => {
    const { white, black, penalty } = assignColorsForPair(
      pair.a,
      pair.b,
      histories,
      idx,
      config.colorBalance !== false,
      maxConsecutive
    )
    const isRematch = histories.get(pair.a)!.opponents.has(pair.b)

    if (penalty >= 50000) {
      warnings.push({
        severity: 'warning',
        code: 'COLOR_STREAK_VIOLATION',
        message: `Board ${idx + 1}: Unavoidable ${maxConsecutive + 1}+ consecutive same-color or >2 imbalance assignment.`,
        details: { white, black, boardNumber: idx + 1 },
      })
    }
    if (isRematch) {
      warnings.push({
        severity: 'warning',
        code: 'REMATCH_WARNING',
        message: `Board ${idx + 1}: Repeat encounter between paired participants.`,
        details: { white, black, boardNumber: idx + 1 },
      })
    }

    return {
      boardNumber: idx + 1,
      whiteParticipantId: white,
      blackParticipantId: black,
      isBye: false,
      isRematch,
      colorPenalty: penalty,
    }
  })

  if (byeId) {
    pairings.push({
      boardNumber: pairings.length + 1,
      whiteParticipantId: byeId,
      blackParticipantId: null,
      isBye: true,
      isRematch: false,
      colorPenalty: 0,
    })
  }

  return { pairings, warnings }
}

// ============================================================================
// CREATE ROUND & NEXT ROUND ENTRY POINTS
// ============================================================================

export function createIndividualSwissRound(
  roundNumber: number,
  pairingResult: IndividualPairingResult
): Round {
  const roundId = uuidv4()
  const matches: Match[] = pairingResult.pairings.map((p) => {
    const matchId = uuidv4()
    if (p.isBye || !p.blackParticipantId) {
      const byeGame: Game = {
        id: uuidv4(),
        matchId,
        deskNumber: p.boardNumber,
        whitePlayerId: p.whiteParticipantId,
        blackPlayerId: 'BYE',
        result: 'BYE',
      }
      return {
        id: matchId,
        roundId,
        matchType: 'individual',
        boardNumber: p.boardNumber,
        homeTeamId: p.whiteParticipantId,
        awayTeamId: null,
        games: [byeGame],
      }
    }

    const game: Game = {
      id: uuidv4(),
      matchId,
      deskNumber: p.boardNumber,
      whitePlayerId: p.whiteParticipantId,
      blackPlayerId: p.blackParticipantId,
      result: null,
    }
    return {
      id: matchId,
      roundId,
      matchType: 'individual',
      boardNumber: p.boardNumber,
      homeTeamId: p.whiteParticipantId,
      awayTeamId: p.blackParticipantId,
      games: [game],
    }
  })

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

export function generateNextIndividualSwissRound(
  tournament: Tournament,
  participants: Participant[],
  options?: { allowIncompletePreviousRound?: boolean; allowForcedRematch?: boolean }
): { round: Round; warnings: PairingWarning[] } | { error: string; warnings?: PairingWarning[] } {
  const active = getActiveTournamentParticipants(tournament, participants)
  const config = tournament.swiss || getDefaultIndividualSwissConfig(active.length)
  const totalRounds = config.double ? config.rounds * 2 : config.rounds
  const nextRoundIndex = tournament.rounds.length

  if (nextRoundIndex >= totalRounds) {
    return { error: `Tournament has reached maximum configured rounds (${totalRounds}).` }
  }

  if (nextRoundIndex > 0 && !options?.allowIncompletePreviousRound) {
    const prevRound = tournament.rounds[nextRoundIndex - 1]
    const unresolved = prevRound.matches.filter(
      (m) =>
        m.awayTeamId !== null &&
        m.games.some((g) => g.result === null || g.result === 'DISPUTED')
    )
    if (unresolved.length > 0) {
      return {
        error: `Round ${prevRound.roundNumber} still has ${unresolved.length} unresolved or disputed game(s). Complete or resolve them first (or authorize an arbiter exception).`,
      }
    }
  }

  const pairingResult = generateIndividualSwissPairings(
    tournament,
    participants,
    nextRoundIndex,
    { allowForcedRematch: options?.allowForcedRematch }
  )

  if (pairingResult.error) {
    return { error: pairingResult.error, warnings: pairingResult.warnings }
  }

  const round = createIndividualSwissRound(nextRoundIndex + 1, pairingResult)
  return { round, warnings: pairingResult.warnings }
}

// ============================================================================
// INDIVIDUAL ROUND ROBIN & KNOCKOUT GENERATORS
// ============================================================================

export function generateIndividualRoundRobinRounds(
  participants: Participant[],
  cycles: 1 | 2 = 1
): Round[] {
  const active = sortParticipantsBySeed(
    participants.filter(
      (p) =>
        p.registrationStatus !== 'withdrawn' &&
        p.registrationStatus !== 'disqualified' &&
        p.eligibilityStatus !== 'ineligible'
    )
  )
  if (active.length < 2) return []

  const ids = active.map((p) => p.id)
  const circleRounds = generateCirclePairings(ids)
  const allCycleRounds =
    cycles === 2
      ? [
          ...circleRounds,
          ...circleRounds.map((cr) => ({
            pairings: cr.pairings.map((p) => ({ teamA: p.teamB, teamB: p.teamA })),
            byeTeamId: cr.byeTeamId,
          })),
        ]
      : circleRounds

  return allCycleRounds.map((cr, idx) => {
    const roundId = uuidv4()
    const matches: Match[] = cr.pairings.map((p, bIdx) => {
      const matchId = uuidv4()
      const boardNum = bIdx + 1
      const whiteId = idx % 2 === 0 ? p.teamA : p.teamB
      const blackId = idx % 2 === 0 ? p.teamB : p.teamA
      return {
        id: matchId,
        roundId,
        matchType: 'individual',
        boardNumber: boardNum,
        homeTeamId: whiteId,
        awayTeamId: blackId,
        games: [
          {
            id: uuidv4(),
            matchId,
            deskNumber: boardNum,
            whitePlayerId: whiteId,
            blackPlayerId: blackId,
            result: null,
          },
        ],
      }
    })

    if (cr.byeTeamId) {
      const byeMatchId = uuidv4()
      const boardNum = matches.length + 1
      matches.push({
        id: byeMatchId,
        roundId,
        matchType: 'individual',
        boardNumber: boardNum,
        homeTeamId: cr.byeTeamId,
        awayTeamId: null,
        games: [
          {
            id: uuidv4(),
            matchId: byeMatchId,
            deskNumber: boardNum,
            whitePlayerId: cr.byeTeamId,
            blackPlayerId: 'BYE',
            result: 'BYE',
          },
        ],
      })
    }

    return {
      id: roundId,
      roundNumber: idx + 1,
      status: 'generated',
      startTime: null,
      isLocked: false,
      matches,
    }
  })
}

export function generateIndividualKnockoutRounds(
  participants: Participant[],
  config: KnockoutConfig
): Round[] {
  const active = sortParticipantsBySeed(
    participants.filter(
      (p) =>
        p.registrationStatus !== 'withdrawn' &&
        p.registrationStatus !== 'disqualified' &&
        p.eligibilityStatus !== 'ineligible'
    )
  )
  if (active.length < 2) return []

  const ordered =
    config.seeding === 'random'
      ? [...active].sort((a, b) => a.id.localeCompare(b.id))
      : active

  let bracketSize = 1
  while (bracketSize < ordered.length) bracketSize *= 2

  const numRounds = Math.log2(bracketSize)
  const rounds: Round[] = []

  // Round 1 pairings (1 vs N, 2 vs N-1, etc.)
  const firstRoundId = uuidv4()
  const firstMatches: Match[] = []
  for (let i = 0; i < bracketSize / 2; i++) {
    const pA = ordered[i]
    const pB = ordered[bracketSize - 1 - i]
    const matchId = uuidv4()
    const boardNumber = i + 1

    if (!pA && !pB) continue
    if (!pB) {
      firstMatches.push({
        id: matchId,
        roundId: firstRoundId,
        matchType: 'individual',
        boardNumber,
        homeTeamId: pA.id,
        awayTeamId: null,
        games: [
          {
            id: uuidv4(),
            matchId,
            deskNumber: boardNumber,
            whitePlayerId: pA.id,
            blackPlayerId: 'BYE',
            result: 'BYE',
          },
        ],
        bracketStage: 'winners',
        bracketPosition: i,
      })
    } else {
      firstMatches.push({
        id: matchId,
        roundId: firstRoundId,
        matchType: 'individual',
        boardNumber,
        homeTeamId: pA.id,
        awayTeamId: pB.id,
        games: [
          {
            id: uuidv4(),
            matchId,
            deskNumber: boardNumber,
            whitePlayerId: pA.id,
            blackPlayerId: pB.id,
            result: null,
          },
        ],
        bracketStage: 'winners',
        bracketPosition: i,
      })
    }
  }

  rounds.push({
    id: firstRoundId,
    roundNumber: 1,
    status: 'generated',
    startTime: null,
    isLocked: false,
    matches: firstMatches,
    bracketStage: 'winners',
  })

  for (let r = 2; r <= numRounds; r++) {
    const roundId = uuidv4()
    const matchCount = Math.pow(2, numRounds - r)
    const roundMatches: Match[] = []
    for (let m = 0; m < matchCount; m++) {
      roundMatches.push({
        id: uuidv4(),
        roundId,
        matchType: 'individual',
        boardNumber: m + 1,
        homeTeamId: '_pending',
        awayTeamId: '_pending',
        games: [],
        bracketStage: 'winners',
        bracketPosition: m,
      })
    }
    rounds.push({
      id: roundId,
      roundNumber: r,
      status: 'draft',
      startTime: null,
      isLocked: false,
      matches: roundMatches,
      bracketStage: 'winners',
    })
  }

  return rounds
}
