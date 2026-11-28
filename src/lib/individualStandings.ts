// ============================================================================
// INDIVIDUAL TOURNAMENT STANDINGS & TIEBREAK ENGINE — Curius v3.0
// ============================================================================
// Implements exact regulation tiebreak sequence:
//   1. Buchholz Cut-1 (Buchholz excluding lowest opponent score)
//   2. Full Buchholz
//   3. Number of victories (wins)
//   4. Direct Encounter (when applicable to tied group)
//   5. Drawing of Lots (explicit arbiter-recorded decision)
//
// Features:
// - Strict distinction between draw (0.5-0.5), double forfeit (0-0F), unplayed (UNPLAYED), and bye (BYE)
// - Configurable FIDE Art. 16 unplayed/bye/forfeit Buchholz modes ('fide_virtual' vs 'actual_points')
// - Full OpponentTiebreakDetail[] audit trail for every participant
// - Separate Men's & Women's classifications with minimum female threshold enforcement
// ============================================================================

import type {
  CategoryRulesConfig,
  DrawingOfLotsDecision,
  Game,
  GameResult,
  IndividualStanding,
  OpponentTiebreakDetail,
  Participant,
  Round,
  StandingsMode,
  SwissTiebreak,
  Tournament,
} from '../types'
import { PRESIDENTS_CUP_TIEBREAK_ORDER } from './presets'

// ============================================================================
// INTERNAL GAME LEDGER
// ============================================================================

interface PlayerGameEntry {
  roundNumber: number
  opponentId: string | null
  color: 'W' | 'B' | 'BYE'
  result: GameResult | null
  points: number
  isWin: boolean
  isDraw: boolean
  isLoss: boolean
  isOverTheBoard: boolean
  isForfeit: boolean
  isBye: boolean
  isUnplayed: boolean
}

function getRoundSubset(rounds: Round[], mode: StandingsMode): Round[] {
  if (mode === 'all') return rounds
  return rounds.filter((r) => r.isLocked || r.status === 'completed')
}

function extractIndividualGames(
  rounds: Round[],
  participants: Participant[],
  pointsConfig: { win: number; draw: number; loss: number },
  byePoints: number
): Map<string, PlayerGameEntry[]> {
  const ledger = new Map<string, PlayerGameEntry[]>()
  for (const p of participants) {
    ledger.set(p.id, [])
  }

  for (const round of rounds) {
    const appeared = new Set<string>()

    for (const match of round.matches) {
      // BYE match
      if (match.awayTeamId === null) {
        const pid = match.homeTeamId
        const entries = ledger.get(pid)
        if (entries) {
          appeared.add(pid)
          const res = match.games[0]?.result || 'BYE'
          const isUnplayed = res === 'UNPLAYED'
          entries.push({
            roundNumber: round.roundNumber,
            opponentId: null,
            color: 'BYE',
            result: res,
            points: isUnplayed ? 0 : byePoints,
            isWin: false,
            isDraw: false,
            isLoss: false,
            isOverTheBoard: false,
            isForfeit: false,
            isBye: !isUnplayed,
            isUnplayed,
          })
        }
        continue
      }

      const game: Game | undefined = match.games[0]
      if (!game) continue

      const wId = game.whitePlayerId
      const bId = game.blackPlayerId
      const res = game.result

      if (wId && wId !== 'BYE') appeared.add(wId)
      if (bId && bId !== 'BYE') appeared.add(bId)

      if (res === null || res === 'DISPUTED') {
        continue
      }

      const addPairEntries = (
        wPts: number,
        bPts: number,
        wWin: boolean,
        bWin: boolean,
        draw: boolean,
        wLoss: boolean,
        bLoss: boolean,
        otb: boolean,
        forfeit: boolean,
        unplayed: boolean
      ) => {
        ledger.get(wId)?.push({
          roundNumber: round.roundNumber,
          opponentId: bId,
          color: 'W',
          result: res,
          points: wPts,
          isWin: wWin,
          isDraw: draw,
          isLoss: wLoss,
          isOverTheBoard: otb,
          isForfeit: forfeit,
          isBye: false,
          isUnplayed: unplayed,
        })
        if (bId && bId !== 'BYE') {
          ledger.get(bId)?.push({
            roundNumber: round.roundNumber,
            opponentId: wId,
            color: 'B',
            result: res,
            points: bPts,
            isWin: bWin,
            isDraw: draw,
            isLoss: bLoss,
            isOverTheBoard: otb,
            isForfeit: forfeit,
            isBye: false,
            isUnplayed: unplayed,
          })
        }
      }

      switch (res) {
        case '1-0':
          addPairEntries(pointsConfig.win, pointsConfig.loss, true, false, false, false, true, true, false, false)
          break
        case '0-1':
          addPairEntries(pointsConfig.loss, pointsConfig.win, false, true, false, true, false, true, false, false)
          break
        case '0.5-0.5':
          addPairEntries(pointsConfig.draw, pointsConfig.draw, false, false, true, false, false, true, false, false)
          break
        case '1-0F':
          addPairEntries(pointsConfig.win, pointsConfig.loss, true, false, false, false, true, false, true, false)
          break
        case '0-1F':
          addPairEntries(pointsConfig.loss, pointsConfig.win, false, true, false, true, false, false, true, false)
          break
        case '0-0F':
          addPairEntries(0, 0, false, false, false, true, true, false, true, false)
          break
        case 'BYE':
          ledger.get(wId)?.push({
            roundNumber: round.roundNumber,
            opponentId: null,
            color: 'BYE',
            result: 'BYE',
            points: byePoints,
            isWin: false,
            isDraw: false,
            isLoss: false,
            isOverTheBoard: false,
            isForfeit: false,
            isBye: true,
            isUnplayed: false,
          })
          break
        case 'UNPLAYED':
          addPairEntries(0, 0, false, false, false, false, false, false, false, true)
          break
      }
    }

    // Track unplayed/missed rounds for participants who weren't paired (e.g., withdrawn or late entry)
    for (const p of participants) {
      if (!appeared.has(p.id)) {
        ledger.get(p.id)?.push({
          roundNumber: round.roundNumber,
          opponentId: null,
          color: 'BYE',
          result: 'UNPLAYED',
          points: 0,
          isWin: false,
          isDraw: false,
          isLoss: false,
          isOverTheBoard: false,
          isForfeit: false,
          isBye: false,
          isUnplayed: true,
        })
      }
    }
  }

  return ledger
}

// ============================================================================
// FIDE ARTICLE 16 BUCHHOLZ ADJUSTMENT
// ============================================================================

/**
 * Compute each participant's raw points and FIDE Art. 16.3 adjusted score for opponents' Buchholz.
 * Under FIDE C.07 Art. 16.2 / 16.3:
 * - Voluntary Unplayed Rounds (withdrawals / trailing unplayed / last-round unplayed) are
 *   evaluated as draws (0.5) when computing opponents' Buchholz.
 * - Pairing-allocated byes and forfeit wins/losses count at face value.
 */
function computeAdjustedOpponentScores(
  participants: Participant[],
  ledger: Map<string, PlayerGameEntry[]>,
  drawPoints: number
): { rawPoints: Map<string, number>; adjustedForOpponents: Map<string, number> } {
  const rawPoints = new Map<string, number>()
  const adjustedForOpponents = new Map<string, number>()

  for (const p of participants) {
    const entries = [...(ledger.get(p.id) || [])].sort((a, b) => a.roundNumber - b.roundNumber)
    const raw = entries.reduce((sum, e) => sum + e.points, 0)
    rawPoints.set(p.id, raw)

    // Find last round where participant actually played or was paired (not voluntary unplayed)
    let lastActiveIdx = -1
    for (let i = entries.length - 1; i >= 0; i--) {
      if (!entries[i].isUnplayed) {
        lastActiveIdx = i
        break
      }
    }

    let adj = 0
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]
      if (e.isUnplayed && i > lastActiveIdx) {
        // Trailing unplayed round (e.g., withdrawal) -> FIDE Art. 16.3.2 counts as 0.5 for opponents' Buchholz
        adj += drawPoints
      } else {
        adj += e.points
      }
    }
    adjustedForOpponents.set(p.id, adj)
  }

  return { rawPoints, adjustedForOpponents }
}

// ============================================================================
// DIRECT ENCOUNTER & DRAWING OF LOTS
// ============================================================================

/**
 * Evaluate Direct Encounter for a specific tied group.
 * Applies when ALL members of the tied group have met each other over the board
 * (excluding unplayed/forfeit-only games per FIDE C.07 Art. 6).
 * Returns map of participantId -> mini-league points if applicable, else null.
 */
function evaluateDirectEncounterForGroup(
  groupIds: string[],
  ledger: Map<string, PlayerGameEntry[]>
): Map<string, number> | null {
  if (groupIds.length < 2) return null
  const groupSet = new Set(groupIds)
  const miniPoints = new Map<string, number>(groupIds.map((id) => [id, 0]))
  const metPairs = new Set<string>()

  for (const id of groupIds) {
    const entries = ledger.get(id) || []
    for (const e of entries) {
      if (e.opponentId && groupSet.has(e.opponentId) && e.isOverTheBoard) {
        miniPoints.set(id, (miniPoints.get(id) || 0) + e.points)
        const key = [id, e.opponentId].sort().join(':')
        metPairs.add(key)
      }
    }
  }

  const requiredPairs = (groupIds.length * (groupIds.length - 1)) / 2
  if (metPairs.size < requiredPairs) {
    // Not all tied players played each other — FIDE Direct Encounter does not apply unless complete
    return null
  }

  return miniPoints
}

function getDrawingOfLotsIndex(
  participantId: string,
  decisions: DrawingOfLotsDecision[]
): number | null {
  for (const dec of decisions) {
    const idx = dec.orderedEntityIds.indexOf(participantId)
    if (idx !== -1) return idx
  }
  return null
}

// ============================================================================
// MAIN INDIVIDUAL STANDINGS CALCULATION
// ============================================================================

export function calculateIndividualTournamentStandings(
  tournament: Tournament,
  participants: Participant[],
  mode: StandingsMode = 'all'
): IndividualStanding[] {
  const participantIds = new Set(tournament.participantIds || [])
  const scopedParticipants = participants.filter((p) => participantIds.has(p.id))
  if (scopedParticipants.length === 0) return []

  const participantMap = new Map(scopedParticipants.map((p) => [p.id, p]))
  const relevantRounds = getRoundSubset(tournament.rounds, mode)
  const swissConfig = tournament.swiss
  const pointsConfig = swissConfig?.points || { win: 1, draw: 0.5, loss: 0 }
  const byePoints = swissConfig?.byeHandling?.points ?? pointsConfig.win
  const unplayedMode = swissConfig?.unplayedBuchholzMode || 'fide_virtual'
  const tiebreakOrder: SwissTiebreak[] = swissConfig?.tiebreakOrder?.length
    ? swissConfig.tiebreakOrder
    : [...PRESIDENTS_CUP_TIEBREAK_ORDER]
  const lotsDecisions = swissConfig?.drawingOfLots || []

  const ledger = extractIndividualGames(relevantRounds, scopedParticipants, pointsConfig, byePoints)
  const { rawPoints, adjustedForOpponents } = computeAdjustedOpponentScores(
    scopedParticipants,
    ledger,
    pointsConfig.draw
  )

  const hasUnfinishedGames = tournament.rounds.some((r) =>
    r.matches.some((m) => m.awayTeamId !== null && m.games.some((g) => g.result === null || g.result === 'DISPUTED'))
  )
  const isProvisional = tournament.status !== 'completed' || hasUnfinishedGames

  // Step 1: Compute base stats + Buchholz + Buchholz Cut-1
  const rows: IndividualStanding[] = scopedParticipants.map((p) => {
    const entries = (ledger.get(p.id) || []).sort((a, b) => a.roundNumber - b.roundNumber)
    const myRaw = rawPoints.get(p.id) ?? 0

    let wins = 0
    let draws = 0
    let losses = 0
    let forfeitWins = 0
    let forfeitLosses = 0
    let doubleForfeits = 0
    let byes = 0
    let unplayed = 0
    let otbPlayed = 0
    let playedCount = 0

    const breakdown: OpponentTiebreakDetail[] = []

    for (const e of entries) {
      if (e.isOverTheBoard) {
        otbPlayed++
        playedCount++
      } else if (e.isForfeit) {
        playedCount++
      }

      if (e.isWin) {
        wins++
        if (e.isForfeit) forfeitWins++
      } else if (e.isDraw) {
        draws++
      } else if (e.isLoss) {
        losses++
        if (e.isForfeit) {
          if (e.result === '0-0F') doubleForfeits++
          else forfeitLosses++
        }
      } else if (e.isBye) {
        byes++
      } else if (e.isUnplayed) {
        unplayed++
      }

      const opp = e.opponentId ? participantMap.get(e.opponentId) : undefined
      const oppRaw = e.opponentId ? (rawPoints.get(e.opponentId) ?? 0) : 0
      const oppAdj = e.opponentId ? (adjustedForOpponents.get(e.opponentId) ?? oppRaw) : 0

      // Determine opponent Buchholz contribution for this round
      let oppBuchholzVal = 0
      if (unplayedMode === 'fide_virtual') {
        if (e.isBye || e.isUnplayed || e.isForfeit || !e.opponentId) {
          // FIDE C.07 Art. 16.4 dummy opponent equals player's own raw score
          oppBuchholzVal = myRaw
        } else {
          oppBuchholzVal = oppAdj
        }
      } else {
        // 'actual_points': real opponents contribute raw points; BYEs/unplayed contribute 0
        oppBuchholzVal = e.opponentId ? oppRaw : 0
      }

      breakdown.push({
        roundNumber: e.roundNumber,
        opponentId: e.opponentId,
        opponentName: opp ? opp.fullName : e.isBye ? 'BYE' : 'Unplayed',
        color: e.color,
        result: e.result,
        playerPointsEarned: e.points,
        opponentRawScore: oppRaw,
        opponentBuchholzScore: oppBuchholzVal,
        isUnplayedOrBye: e.isBye || e.isUnplayed,
        isForfeit: e.isForfeit,
      })
    }

    const buchholz = breakdown.reduce((s, d) => s + d.opponentBuchholzScore, 0)
    let buchholzCut1 = buchholz
    if (breakdown.length > 0) {
      let minVal = Infinity
      let minIdx = -1
      for (let i = 0; i < breakdown.length; i++) {
        if (breakdown[i].opponentBuchholzScore < minVal) {
          minVal = breakdown[i].opponentBuchholzScore
          minIdx = i
        }
      }
      if (minIdx !== -1) {
        buchholzCut1 = buchholz - minVal
        breakdown[minIdx] = { ...breakdown[minIdx], droppedInCut1: true }
      }
    }

    const lotIdx = getDrawingOfLotsIndex(p.id, lotsDecisions)

    return {
      participantId: p.id,
      fullName: p.fullName,
      gender: p.gender,
      rating: p.rating,
      university: p.university,
      faculty: p.faculty,
      academicYear: p.academicYear,
      registrationStatus: p.registrationStatus,
      rank: 0,
      tiedRankLabel: '',
      points: myRaw,
      played: playedCount,
      overTheBoardPlayed: otbPlayed,
      wins,
      draws,
      losses,
      forfeitWins,
      forfeitLosses,
      doubleForfeits,
      byes,
      unplayed,
      buchholzCut1: Number(buchholzCut1.toFixed(4)),
      buchholz: Number(buchholz.toFixed(4)),
      directEncounterScore: null,
      directEncounterApplied: false,
      drawingOfLotsRank: lotIdx !== null ? lotIdx + 1 : null,
      isProvisional,
      tiebreakBreakdown: breakdown,
    }
  })

  // Step 2: Sort sequentially using exact tiebreakOrder (supporting group-based Direct Encounter)
  const getSimpleTiebreakKey = (row: IndividualStanding, tb: SwissTiebreak): number => {
    switch (tb) {
      case 'buchholz_cut1':
        return row.buchholzCut1
      case 'buchholz':
        return row.buchholz
      case 'wins':
        return row.wins
      case 'drawing_of_lots':
        // Lower index in lots = higher rank -> negate for descending comparison
        return row.drawingOfLotsRank !== null && row.drawingOfLotsRank !== undefined
          ? -row.drawingOfLotsRank
          : -999999
      default:
        return 0
    }
  }

  // Group-aware sort: sort by points first, then iterate tiebreakOrder on tied groups
  let orderedRows = [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    return a.fullName.localeCompare(b.fullName)
  })

  // Helper to get key up to tiebreak step `k`
  const buildGroupKey = (r: IndividualStanding, prefixOrder: SwissTiebreak[]): string => {
    const parts = [String(r.points)]
    for (const tb of prefixOrder) {
      if (tb === 'direct_encounter') {
        parts.push(String(r.directEncounterScore ?? 'none'))
      } else {
        parts.push(String(getSimpleTiebreakKey(r, tb)))
      }
    }
    return parts.join('|')
  }

  for (let tIdx = 0; tIdx < tiebreakOrder.length; tIdx++) {
    const tb = tiebreakOrder[tIdx]
    const prefix = tiebreakOrder.slice(0, tIdx)

    // Partition orderedRows into contiguous groups sharing identical prefix values
    const nextOrdered: IndividualStanding[] = []
    let start = 0
    while (start < orderedRows.length) {
      const groupKey = buildGroupKey(orderedRows[start], prefix)
      let end = start + 1
      while (end < orderedRows.length && buildGroupKey(orderedRows[end], prefix) === groupKey) {
        end++
      }
      const subgroup = orderedRows.slice(start, end)

      if (subgroup.length > 1) {
        if (tb === 'direct_encounter') {
          const deMap = evaluateDirectEncounterForGroup(
            subgroup.map((s) => s.participantId),
            ledger
          )
          if (deMap) {
            subgroup.forEach((s) => {
              s.directEncounterScore = deMap.get(s.participantId) ?? 0
              s.directEncounterApplied = true
            })
            subgroup.sort((a, b) => (b.directEncounterScore ?? 0) - (a.directEncounterScore ?? 0))
          }
        } else {
          subgroup.sort((a, b) => getSimpleTiebreakKey(b, tb) - getSimpleTiebreakKey(a, tb))
        }
      }
      nextOrdered.push(...subgroup)
      start = end
    }
    orderedRows = nextOrdered
  }

  // Step 3: Assign ranks and tiedRankLabel (never invent separation if still tied)
  let i = 0
  while (i < orderedRows.length) {
    const fullKey = buildGroupKey(orderedRows[i], tiebreakOrder)
    let j = i + 1
    while (j < orderedRows.length && buildGroupKey(orderedRows[j], tiebreakOrder) === fullKey) {
      j++
    }
    const tiedCount = j - i
    const rankLabel = tiedCount > 1 ? `${i + 1}-${j}` : `${i + 1}`
    for (let k = i; k < j; k++) {
      orderedRows[k].rank = i + 1
      orderedRows[k].tiedRankLabel = rankLabel
    }
    i = j
  }

  return orderedRows
}

// ============================================================================
// CATEGORY CLASSIFICATIONS (MEN / WOMEN SEPARATION)
// ============================================================================

export interface CategoryStandingsBundle {
  overall: IndividualStanding[]
  men: IndividualStanding[]
  women: IndividualStanding[]
  womenCount: number
  menCount: number
  unspecifiedCount: number
  otherCount: number
  categoriesVerified: boolean
  minFemaleParticipants: number
  femalePrizesAwarded: boolean
  femalePrizesStatus: 'awarded' | 'not_awarded' | 'unverified'
  femalePrizeNotice: string | null
}

function reindexStandings(rows: IndividualStanding[]): IndividualStanding[] {
  const cloned = rows.map((r) => ({ ...r }))
  // Re-rank within category preserving relative order and shared ties
  let i = 0
  while (i < cloned.length) {
    const key = [
      cloned[i].points,
      cloned[i].buchholzCut1,
      cloned[i].buchholz,
      cloned[i].wins,
      cloned[i].directEncounterScore ?? 'none',
      cloned[i].drawingOfLotsRank ?? 'none',
    ].join('|')

    let j = i + 1
    while (j < cloned.length) {
      const k2 = [
        cloned[j].points,
        cloned[j].buchholzCut1,
        cloned[j].buchholz,
        cloned[j].wins,
        cloned[j].directEncounterScore ?? 'none',
        cloned[j].drawingOfLotsRank ?? 'none',
      ].join('|')
      if (k2 !== key) break
      j++
    }

    const label = j - i > 1 ? `${i + 1}-${j}` : `${i + 1}`
    for (let k = i; k < j; k++) {
      cloned[k].rank = i + 1
      cloned[k].tiedRankLabel = label
    }
    i = j
  }
  return cloned
}

export function splitCategoryStandings(
  overall: IndividualStanding[],
  categories?: CategoryRulesConfig
): CategoryStandingsBundle {
  const minFemale = categories?.minFemaleParticipantsForPrizes ?? 3
  const men = reindexStandings(overall.filter((s) => s.gender === 'male'))
  const women = reindexStandings(overall.filter((s) => s.gender === 'female'))
  const unspecifiedCount = overall.filter((s) => s.gender === 'unspecified').length
  const otherCount = overall.filter((s) => s.gender === 'other').length
  const categoriesVerified = overall.length > 0 && unspecifiedCount === 0
  const femalePrizesAwarded = women.length >= minFemale
  const femalePrizesStatus: CategoryStandingsBundle['femalePrizesStatus'] = femalePrizesAwarded
    ? 'awarded'
    : unspecifiedCount > 0
      ? 'unverified'
      : 'not_awarded'

  let femalePrizeNotice: string | null = null
  if (femalePrizesStatus === 'not_awarded') {
    femalePrizeNotice = `Female prize places are NOT awarded under tournament regulations (${women.length} female participant(s); minimum ${minFemale} required).`
  } else if (femalePrizesStatus === 'unverified') {
    femalePrizeNotice = `Category verification pending: gender is unspecified for ${unspecifiedCount} of ${overall.length} participant(s). Female prize eligibility cannot be determined without verified participant records.`
  }

  return {
    overall,
    men,
    women,
    womenCount: women.length,
    menCount: men.length,
    unspecifiedCount,
    otherCount,
    categoriesVerified,
    minFemaleParticipants: minFemale,
    femalePrizesAwarded,
    femalePrizesStatus,
    femalePrizeNotice,
  }
}
