import { resolveBrandingTemplate } from './branding'
import { calculateIndividualTournamentStandings } from './individualStandings'
import { PRESIDENTS_CUP_TIEBREAK_ORDER } from './presets'
import { deriveDeterministicPublicCode, normalizePublicCode } from './publicIds'
import { calculateIndividualStandings, calculateSwissTeamStandings } from './standings'
import { calculateTeamBuchholzDetails } from './swissTiebreaks'
import type {
  BrandingTemplate,
  GameResult,
  GenderCategory,
  IndividualStanding,
  Participant,
  Player,
  PlayerStanding,
  SwissTiebreak,
  Team,
  Tournament,
  TournamentFormat,
} from '../types'

const PUBLIC_BASE_URL_STORAGE_KEY = 'curius-public-base-url'

export interface PublicPlayerRoundHistory {
  roundNumber: number
  boardNumber: number
  color: 'W' | 'B' | 'BYE'
  opponentCode: string | null
  opponentName: string
  opponentRating: number | null
  opponentRankAtRound: number | null
  opponentRankLabelAtRound: string | null
  result: GameResult | null
  pointsEarned: number
  isBye: boolean
  isForfeit: boolean
  isUnplayed: boolean
  isPending: boolean
}

export type PublicRankingCriterionId =
  | 'points'
  | 'buchholz_cut1'
  | 'buchholz'
  | 'wins'
  | 'direct_encounter'
  | 'drawing_of_lots'
  | 'median_buchholz'
  | 'sonneborn_berger'
  | 'cumulative'
  | 'tb_desk'
  | 'tb_black'

export interface PublicCriterionValue {
  criterion: PublicRankingCriterionId
  value: number | null
  available: boolean
  unavailableReason?: 'not_all_met' | 'not_recorded' | 'not_supported'
}

export interface PublicNeighborComparison {
  targetCode: string
  targetName: string
  targetRankLabel: string
  targetPoints: number
  separatedByCriterion: PublicRankingCriterionId | null
  myValue: number | null
  targetValue: number | null
  tiedAllCriteria: boolean
}

export interface PublicPositionExplanation {
  criteriaValues: PublicCriterionValue[]
  above: PublicNeighborComparison | null
  below: PublicNeighborComparison | null
}

export interface PublicRoundProgressPoint {
  roundNumber: number
  roundPoints: number
  cumulativePoints: number
  rank: number
  rankLabel: string
}

export interface PublicBuchholzOpponentEntry {
  roundNumber: number
  opponentCode: string | null
  opponentName: string
  result: string | null
  opponentFinalPoints: number
  buchholzContribution: number
  droppedInCut1: boolean
  isBye: boolean
  isUnplayed: boolean
  isForfeit: boolean
  isVirtualAdjustment: boolean
}

export interface PublicBuchholzEqualPointPeer {
  code: string
  name: string
  rankLabel: string
  points: number
  buchholzCut1: number
  buchholz: number
  finalBuchholzUsed: number
}

export interface PublicBuchholzBreakdown {
  scope: 'individual' | 'team'
  subjectName: string
  subjectRankLabel: string
  subjectPoints: number
  unplayedMode: 'fide_virtual' | 'actual_points'
  primaryBuchholzCriterion: 'buchholz_cut1' | 'buchholz' | 'median_buchholz'
  finalBuchholzUsed: number
  totalBuchholz: number
  buchholzCut1: number
  medianBuchholz?: number
  droppedContribution: number
  droppedOpponentName: string | null
  droppedRoundNumber: number | null
  entries: PublicBuchholzOpponentEntry[]
  equalPointPeers: PublicBuchholzEqualPointPeer[]
}

export interface PublicPlayerProfile {
  playerCode: string
  fullName: string
  gender: GenderCategory
  university: string
  faculty: string
  academicYear: string
  rating: number | null
  startingRank: number | null
  deskNumber?: number
  teamName?: string
  rank: number
  rankLabel: string
  points: number
  played: number
  overTheBoardPlayed: number
  wins: number
  draws: number
  losses: number
  forfeitWins: number
  forfeitLosses: number
  byes: number
  unplayed: number
  winPct: number
  buchholzCut1: number
  buchholz: number
  directEncounterScore: number | null
  directEncounterApplied: boolean
  drawingOfLotsRank: number | null
  tbDesk?: number
  tbBlack?: number
  whiteGames: number
  blackGames: number
  whiteScore: number
  blackScore: number
  whiteScorePct: number
  blackScorePct: number
  performancePct: number
  avgOpponentRating: number | null
  avgOpponentRatingCount: number
  currentStreak: { type: 'W' | 'D' | 'L' | 'none'; count: number }
  colorSequence: ('W' | 'B' | '-')[]
  isProvisional: boolean
  roundsHistory: PublicPlayerRoundHistory[]
  roundProgression: PublicRoundProgressPoint[]
  positionExplanation: PublicPositionExplanation
  buchholzBreakdown?: PublicBuchholzBreakdown
}

export interface PublicSpectatorRosterResult {
  tournamentCode: string
  brandingTemplate: BrandingTemplate
  tournamentName: string
  venue: string
  date: string
  status: Tournament['status']
  format: TournamentFormat
  isIndividual: boolean
  totalRounds: number
  completedRounds: number
  currentRound: number
  categoriesEnabled: boolean
  rankingCriteria: PublicRankingCriterionId[]
  players: PublicPlayerProfile[]
}

export interface PublicRelayInfo {
  ok: boolean
  relay: boolean
  lanAccessible: boolean
  port: number
  lanOrigins: string[]
  preferredOrigin: string | null
}

export interface PublicDbHealthStatus {
  ok: boolean
  relay: boolean
  databaseConfigured: boolean
  provider: string
}

function scoreForResult(res: GameResult | null, side: 'W' | 'B', winPts = 1, drawPts = 0.5, byePts = 1): number {
  if (!res) return 0
  if (res === 'BYE') return side === 'W' ? byePts : 0
  if (res === '1-0' || res === '1-0F') return side === 'W' ? winPts : 0
  if (res === '0-1' || res === '0-1F') return side === 'B' ? winPts : 0
  if (res === '0.5-0.5') return drawPts
  return 0
}

function outcomeFromPoints(
  result: GameResult | null,
  ptsEarned: number,
  winPts: number,
  drawPts: number
): 'W' | 'D' | 'L' | null {
  if (!result || result === 'DISPUTED' || result === 'UNPLAYED' || result === 'BYE') return null
  if (result === '0-0F') return 'L'
  if (result === '1-0' || result === '1-0F' || result === '0-1' || result === '0-1F') {
    return ptsEarned >= winPts - 1e-9 ? 'W' : 'L'
  }
  if (result === '0.5-0.5' || (drawPts > 0 && Math.abs(ptsEarned - drawPts) < 1e-9)) return 'D'
  return null
}

function computeCurrentStreak(outcomes: Array<'W' | 'D' | 'L' | null>): { type: 'W' | 'D' | 'L' | 'none'; count: number } {
  let streakType: 'W' | 'D' | 'L' | null = null
  let count = 0
  for (let i = outcomes.length - 1; i >= 0; i--) {
    const o = outcomes[i]
    if (!o) {
      if (count === 0) continue
      break
    }
    if (!streakType) {
      streakType = o
      count = 1
    } else if (o === streakType) {
      count++
    } else {
      break
    }
  }
  return { type: streakType || 'none', count }
}

function roundHasResolvedResults(round: Tournament['rounds'][number]): boolean {
  return round.matches.some((m) =>
    m.awayTeamId === null || m.games.some((g) => g.result !== null && g.result !== 'DISPUTED')
  )
}

function getIndividualRankingCriteria(tournament: Tournament): PublicRankingCriterionId[] {
  const configured: SwissTiebreak[] =
    tournament.swiss?.tiebreakOrder && tournament.swiss.tiebreakOrder.length > 0
      ? tournament.swiss.tiebreakOrder
      : tournament.format === 'swiss'
        ? [...PRESIDENTS_CUP_TIEBREAK_ORDER]
        : ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter', 'drawing_of_lots']

  const list: PublicRankingCriterionId[] = ['points']
  for (const tb of configured) {
    if (!list.includes(tb)) list.push(tb)
  }
  return list
}

function buildIndividualCriteriaValues(
  st: IndividualStanding | undefined,
  criteria: PublicRankingCriterionId[]
): PublicCriterionValue[] {
  return criteria.map((criterion): PublicCriterionValue => {
    switch (criterion) {
      case 'points':
        return { criterion, value: st?.points ?? 0, available: true }
      case 'buchholz_cut1':
        return { criterion, value: st ? Number(st.buchholzCut1.toFixed(2)) : 0, available: true }
      case 'buchholz':
        return { criterion, value: st ? Number(st.buchholz.toFixed(2)) : 0, available: true }
      case 'wins':
        return { criterion, value: st?.wins ?? 0, available: true }
      case 'direct_encounter':
        return st?.directEncounterApplied
          ? { criterion, value: st.directEncounterScore ?? 0, available: true }
          : { criterion, value: null, available: false, unavailableReason: 'not_all_met' }
      case 'drawing_of_lots':
        return st?.drawingOfLotsRank !== null && st?.drawingOfLotsRank !== undefined
          ? { criterion, value: st.drawingOfLotsRank, available: true }
          : { criterion, value: null, available: false, unavailableReason: 'not_recorded' }
      case 'median_buchholz':
      case 'sonneborn_berger':
      case 'cumulative':
        return { criterion, value: null, available: false, unavailableReason: 'not_supported' }
      default:
        return { criterion, value: null, available: false, unavailableReason: 'not_supported' }
    }
  })
}

function buildTeamPlayerCriteriaValues(
  st: PlayerStanding | undefined,
  criteria: PublicRankingCriterionId[]
): PublicCriterionValue[] {
  return criteria.map((criterion): PublicCriterionValue => {
    switch (criterion) {
      case 'points':
        return { criterion, value: st?.totalPoints ?? 0, available: true }
      case 'tb_desk':
        return { criterion, value: st ? Number(st.tbDesk.toFixed(2)) : 0, available: true }
      case 'tb_black':
        return { criterion, value: st ? Number(st.tbBlack.toFixed(2)) : 0, available: true }
      case 'wins':
        return { criterion, value: st?.won ?? 0, available: true }
      default:
        return { criterion, value: null, available: false, unavailableReason: 'not_supported' }
    }
  })
}

function compareAdjacentProfiles(
  me: PublicPlayerProfile,
  other: PublicPlayerProfile,
  criteria: PublicRankingCriterionId[]
): PublicNeighborComparison {
  const myCritMap = new Map(me.positionExplanation.criteriaValues.map((c) => [c.criterion, c]))
  const otherCritMap = new Map(other.positionExplanation.criteriaValues.map((c) => [c.criterion, c]))

  for (const criterion of criteria) {
    const myEntry = myCritMap.get(criterion)
    const otherEntry = otherCritMap.get(criterion)
    if (!myEntry?.available || !otherEntry?.available || myEntry.value === null || otherEntry.value === null) {
      continue
    }
    if (Math.abs(myEntry.value - otherEntry.value) > 1e-6) {
      return {
        targetCode: other.playerCode,
        targetName: other.fullName,
        targetRankLabel: other.rankLabel,
        targetPoints: other.points,
        separatedByCriterion: criterion,
        myValue: myEntry.value,
        targetValue: otherEntry.value,
        tiedAllCriteria: false,
      }
    }
  }

  return {
    targetCode: other.playerCode,
    targetName: other.fullName,
    targetRankLabel: other.rankLabel,
    targetPoints: other.points,
    separatedByCriterion: null,
    myValue: me.points,
    targetValue: other.points,
    tiedAllCriteria: true,
  }
}

function attachNeighborComparisons(players: PublicPlayerProfile[], criteria: PublicRankingCriterionId[]): void {
  for (let i = 0; i < players.length; i++) {
    players[i].positionExplanation.above = i > 0 ? compareAdjacentProfiles(players[i], players[i - 1], criteria) : null
    players[i].positionExplanation.below =
      i < players.length - 1 ? compareAdjacentProfiles(players[i], players[i + 1], criteria) : null
  }
}

/**
 * Computes sanitized, PII-free, UUID-free public tournament & player statistics.
 * Reuses the authoritative tournament standings engines directly without duplicating ranking logic.
 * Strips all internal UUIDs (`id`, `participantId`, `playerId`) and private PII
 * (`studentId`, `email`, `phone`, `fideId`).
 */
export function buildPublicSpectatorRoster(
  tournament: Tournament,
  participants: Participant[],
  teams: Team[],
  players: Player[]
): PublicSpectatorRosterResult {
  const isIndividual = tournament.tournamentType === 'individual'
  const sortedRounds = [...tournament.rounds].sort((a, b) => a.roundNumber - b.roundNumber)
  const completedRounds = sortedRounds.filter((r) => r.status === 'completed' || r.isLocked).length
  const totalRounds = tournament.swiss?.rounds ?? (sortedRounds.length || 7)
  const currentRound = sortedRounds.length > 0 ? sortedRounds[sortedRounds.length - 1].roundNumber : 0
  const rankingCriteria = isIndividual
    ? getIndividualRankingCriteria(tournament)
    : (['points', 'tb_desk', 'tb_black', 'wins'] as PublicRankingCriterionId[])

  const tournamentCode =
    normalizePublicCode(tournament.publicCode) ||
    deriveDeterministicPublicCode(tournament.id, new Set<string>(), 6)

  const baseMeta = {
    tournamentCode,
    brandingTemplate: resolveBrandingTemplate(tournament),
    tournamentName: tournament.name,
    venue: tournament.venue || '',
    date: tournament.date || '',
    status: tournament.status,
    format: tournament.format || 'swiss',
    isIndividual,
    totalRounds,
    completedRounds,
    currentRound,
    categoriesEnabled: Boolean(tournament.regulations?.categories?.separateMenAndWomen),
    rankingCriteria,
  }

  const usedEntityCodes = new Set<string>()
  const codeFor = (entity: { id: string; publicCode?: string }): string => {
    const existing = normalizePublicCode(entity.publicCode)
    if (existing) {
      usedEntityCodes.add(existing)
      return existing
    }
    return deriveDeterministicPublicCode(entity.id, usedEntityCodes, 6)
  }

  const winPts = tournament.swiss?.points?.win ?? 1
  const drawPts = tournament.swiss?.points?.draw ?? 0.5
  const byePts = tournament.swiss?.byeHandling?.points ?? winPts
  const unplayedMode: 'fide_virtual' | 'actual_points' = tournament.swiss?.unplayedBuchholzMode || 'fide_virtual'

  const resolvePrimaryBuchholz = (
    order: SwissTiebreak[] | undefined
  ): 'buchholz_cut1' | 'buchholz' | 'median_buchholz' => {
    for (const tb of order || []) {
      if (tb === 'buchholz_cut1' || tb === 'buchholz' || tb === 'median_buchholz') return tb
    }
    return tournament.tournamentType === 'team' ? 'buchholz' : 'buchholz_cut1'
  }

  if (isIndividual) {
    const pIds = new Set(tournament.participantIds || [])
    const scoped = participants.filter((p) => pIds.has(p.id))
    const pCodeMap = new Map(scoped.map((p) => [p.id, codeFor(p)]))
    const pMap = new Map(scoped.map((p) => [p.id, p]))
    const standings = calculateIndividualTournamentStandings(tournament, scoped, 'all')
    const stMap = new Map(standings.map((s) => [s.participantId, s]))
    const primaryBhCrit = resolvePrimaryBuchholz(tournament.swiss?.tiebreakOrder || [...PRESIDENTS_CUP_TIEBREAK_ORDER])
    const supportsBuchholz =
      tournament.format === 'swiss' ||
      rankingCriteria.includes('buchholz_cut1') ||
      rankingCriteria.includes('buchholz')

    // Compute starting seed among rated participants when ratings exist
    const ratedOrder = [...scoped]
      .filter((p) => p.rating !== undefined && p.rating !== null)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
    const startingSeedMap = new Map<string, number>()
    if (ratedOrder.length >= 2) {
      ratedOrder.forEach((p, idx) => startingSeedMap.set(p.id, idx + 1))
    }

    // Reconstruct authoritative prefix standings across rounds that have resolved results
    const prefixMapsByRoundNumber = new Map<number, Map<string, IndividualStanding>>()
    const resolvedRoundsList: typeof sortedRounds = []
    if (sortedRounds.length <= 24 && scoped.length <= 600) {
      for (let i = 0; i < sortedRounds.length; i++) {
        if (!roundHasResolvedResults(sortedRounds[i])) continue
        resolvedRoundsList.push(sortedRounds[i])
        const prefixRows = calculateIndividualTournamentStandings(
          { ...tournament, rounds: sortedRounds.slice(0, i + 1) },
          scoped,
          'all'
        )
        prefixMapsByRoundNumber.set(
          sortedRounds[i].roundNumber,
          new Map(prefixRows.map((row) => [row.participantId, row]))
        )
      }
    }

    const profiles: PublicPlayerProfile[] = scoped.map((p) => {
      const st = stMap.get(p.id)
      const history: PublicPlayerRoundHistory[] = []
      const colorSeq: ('W' | 'B' | '-')[] = []
      const outcomes: Array<'W' | 'D' | 'L' | null> = []
      const roundPointsByNumber = new Map<number, number>()
      let whiteGames = 0
      let blackGames = 0
      let whiteScore = 0
      let blackScore = 0
      let oppRatingSum = 0
      let oppRatingCount = 0

      for (let rIdx = 0; rIdx < sortedRounds.length; rIdx++) {
        const rnd = sortedRounds[rIdx]
        const prevRoundNumber = rIdx > 0 ? sortedRounds[rIdx - 1].roundNumber : null
        const prevPrefixMap = prevRoundNumber !== null ? prefixMapsByRoundNumber.get(prevRoundNumber) : undefined

        let matched = false
        for (const m of rnd.matches) {
          for (const g of m.games) {
            const isW = g.whitePlayerId === p.id
            const isB = g.blackPlayerId === p.id
            if (!isW && !isB) continue
            matched = true

            const isPending = g.result === null || g.result === 'DISPUTED'
            const isBye = g.result === 'BYE' || m.awayTeamId === null || g.blackPlayerId === 'BYE'
            const isUnplayed = g.result === 'UNPLAYED'
            const isForfeit = g.result === '1-0F' || g.result === '0-1F' || g.result === '0-0F'
            const color: 'W' | 'B' | 'BYE' = isBye ? 'BYE' : isW ? 'W' : 'B'
            const oppId = isBye ? null : isW ? g.blackPlayerId : g.whitePlayerId
            const opp = oppId ? pMap.get(oppId) : undefined
            const oppCode = oppId ? pCodeMap.get(oppId) || null : null
            const pts = isPending ? 0 : scoreForResult(g.result, isW ? 'W' : 'B', winPts, drawPts, byePts)
            if (!isPending) roundPointsByNumber.set(rnd.roundNumber, pts)

            const isOtb = g.result === '1-0' || g.result === '0-1' || g.result === '0.5-0.5'
            if (isOtb && !isBye) {
              if (color === 'W') {
                whiteGames++
                whiteScore += pts
                colorSeq.push('W')
              } else {
                blackGames++
                blackScore += pts
                colorSeq.push('B')
              }
            } else {
              colorSeq.push('-')
            }

            if ((isOtb || isForfeit) && !isBye && opp?.rating !== undefined && opp?.rating !== null) {
              oppRatingSum += opp.rating
              oppRatingCount++
            }
            outcomes.push(outcomeFromPoints(g.result, pts, winPts, drawPts))

            const oppAtRound =
              oppId && prevPrefixMap
                ? prevPrefixMap.get(oppId)
                : oppId
                  ? prefixMapsByRoundNumber.get(rnd.roundNumber)?.get(oppId) || stMap.get(oppId)
                  : undefined

            history.push({
              roundNumber: rnd.roundNumber,
              boardNumber: m.boardNumber ?? 1,
              color,
              opponentCode: oppCode,
              opponentName: isBye ? 'BYE' : opp?.fullName || '—',
              opponentRating: opp?.rating ?? null,
              opponentRankAtRound: oppAtRound?.rank ?? null,
              opponentRankLabelAtRound: oppAtRound?.tiedRankLabel ?? null,
              result: g.result,
              pointsEarned: pts,
              isBye,
              isForfeit,
              isUnplayed,
              isPending,
            })
            break
          }
          if (matched) break
        }
      }

      const roundProgression: PublicRoundProgressPoint[] = []
      for (const rnd of resolvedRoundsList) {
        if (history.some((h) => h.roundNumber === rnd.roundNumber && h.isPending)) continue
        const snap = prefixMapsByRoundNumber.get(rnd.roundNumber)?.get(p.id)
        if (!snap) continue
        roundProgression.push({
          roundNumber: rnd.roundNumber,
          roundPoints: roundPointsByNumber.get(rnd.roundNumber) ?? 0,
          cumulativePoints: snap.points,
          rank: snap.rank,
          rankLabel: snap.tiedRankLabel,
        })
      }

      const playedCount = st?.played ?? 0
      const winsCount = st?.wins ?? 0
      const otbTotal = whiteGames + blackGames
      const totalPts = st?.points ?? 0

      let buchholzBreakdown: PublicBuchholzBreakdown | undefined
      if (supportsBuchholz && st) {
        const finalUsed = primaryBhCrit === 'buchholz' ? st.buchholz : st.buchholzCut1
        const entries: PublicBuchholzOpponentEntry[] = st.tiebreakBreakdown.map((d) => ({
          roundNumber: d.roundNumber,
          opponentCode: d.opponentId ? pCodeMap.get(d.opponentId) || null : null,
          opponentName: d.opponentName,
          result: d.result,
          opponentFinalPoints: d.opponentRawScore,
          buchholzContribution: d.opponentBuchholzScore,
          droppedInCut1: Boolean(d.droppedInCut1),
          isBye: d.color === 'BYE' && d.result !== 'UNPLAYED',
          isUnplayed: d.result === 'UNPLAYED',
          isForfeit: d.isForfeit,
          isVirtualAdjustment:
            unplayedMode === 'fide_virtual' &&
            (d.isUnplayedOrBye || d.isForfeit || Math.abs(d.opponentBuchholzScore - d.opponentRawScore) > 1e-6),
        }))

        const droppedItem = entries.find((e) => e.droppedInCut1)
        const equalPointPeers: PublicBuchholzEqualPointPeer[] = standings
          .filter((other) => Math.abs(other.points - st.points) < 1e-6)
          .map((other) => ({
            code: pCodeMap.get(other.participantId) || '',
            name: other.fullName,
            rankLabel: other.tiedRankLabel,
            points: other.points,
            buchholzCut1: other.buchholzCut1,
            buchholz: other.buchholz,
            finalBuchholzUsed: primaryBhCrit === 'buchholz' ? other.buchholz : other.buchholzCut1,
          }))

        buchholzBreakdown = {
          scope: 'individual',
          subjectName: p.fullName,
          subjectRankLabel: st.tiedRankLabel,
          subjectPoints: st.points,
          unplayedMode,
          primaryBuchholzCriterion: primaryBhCrit,
          finalBuchholzUsed: finalUsed,
          totalBuchholz: st.buchholz,
          buchholzCut1: st.buchholzCut1,
          droppedContribution: droppedItem?.buchholzContribution ?? 0,
          droppedOpponentName: droppedItem?.opponentName ?? null,
          droppedRoundNumber: droppedItem?.roundNumber ?? null,
          entries,
          equalPointPeers,
        }
      }

      return {
        playerCode: pCodeMap.get(p.id)!,
        fullName: p.fullName,
        gender: p.gender,
        university: p.university || '',
        faculty: p.faculty || '',
        academicYear: String(p.academicYear || ''),
        rating: p.rating ?? null,
        startingRank: startingSeedMap.get(p.id) ?? null,
        rank: st?.rank ?? scoped.length,
        rankLabel: st?.tiedRankLabel ?? String(st?.rank ?? '—'),
        points: totalPts,
        played: playedCount,
        overTheBoardPlayed: st?.overTheBoardPlayed ?? otbTotal,
        wins: winsCount,
        draws: st?.draws ?? 0,
        losses: st?.losses ?? 0,
        forfeitWins: st?.forfeitWins ?? 0,
        forfeitLosses: st?.forfeitLosses ?? 0,
        byes: st?.byes ?? 0,
        unplayed: st?.unplayed ?? 0,
        winPct: playedCount > 0 ? Math.round((winsCount / playedCount) * 100) : 0,
        buchholzCut1: st?.buchholzCut1 ?? 0,
        buchholz: st?.buchholz ?? 0,
        directEncounterScore: st?.directEncounterScore ?? null,
        directEncounterApplied: Boolean(st?.directEncounterApplied),
        drawingOfLotsRank: st?.drawingOfLotsRank ?? null,
        whiteGames,
        blackGames,
        whiteScore,
        blackScore,
        whiteScorePct: whiteGames > 0 ? Math.round((whiteScore / whiteGames) * 100) : 0,
        blackScorePct: blackGames > 0 ? Math.round((blackScore / blackGames) * 100) : 0,
        performancePct: playedCount > 0 ? Math.round((totalPts / playedCount) * 100) : 0,
        avgOpponentRating: oppRatingCount > 0 ? Math.round(oppRatingSum / oppRatingCount) : null,
        avgOpponentRatingCount: oppRatingCount,
        currentStreak: computeCurrentStreak(outcomes),
        colorSequence: colorSeq,
        isProvisional: st?.isProvisional ?? true,
        roundsHistory: history,
        roundProgression,
        positionExplanation: {
          criteriaValues: buildIndividualCriteriaValues(st, rankingCriteria),
          above: null,
          below: null,
        },
        buchholzBreakdown,
      }
    })

    profiles.sort((a, b) => a.rank - b.rank || b.points - a.points || a.fullName.localeCompare(b.fullName))
    attachNeighborComparisons(profiles, rankingCriteria)
    return { ...baseMeta, players: profiles }
  }

  // Team tournament player public stats (using authoritative calculateIndividualStandings engine)
  const teamIds = new Set(tournament.teamIds || [])
  const scopedTeams = teams.filter((t) => teamIds.has(t.id))
  const teamMap = new Map(scopedTeams.map((t) => [t.id, t]))
  const scopedPlayers = players.filter((pl) => teamIds.has(pl.teamId))
  const plCodeMap = new Map(scopedPlayers.map((pl) => [pl.id, codeFor(pl)]))
  const plMap = new Map(players.map((pl) => [pl.id, pl]))

  const isTeamSwiss = tournament.format === 'swiss'
  const teamSwissStandings = isTeamSwiss
    ? calculateSwissTeamStandings(tournament, scopedTeams, scopedPlayers, 'all')
    : []
  const teamSwissMap = new Map(teamSwissStandings.map((row) => [row.teamId, row]))
  const teamBuchholzMap = isTeamSwiss
    ? calculateTeamBuchholzDetails(tournament, scopedTeams, scopedPlayers)
    : null
  const primaryTeamBhCrit = resolvePrimaryBuchholz(
    tournament.swiss?.tiebreakOrder || ['buchholz', 'sonneborn_berger', 'wins']
  )
  const getTeamBhUsed = (row: { buchholz?: number; buchholzCut1?: number; medianBuchholz?: number }) => {
    if (primaryTeamBhCrit === 'buchholz_cut1') return row.buchholzCut1 ?? 0
    if (primaryTeamBhCrit === 'median_buchholz') return row.medianBuchholz ?? 0
    return row.buchholz ?? 0
  }

  const teamStandings = calculateIndividualStandings(
    scopedTeams,
    scopedPlayers,
    sortedRounds,
    Boolean(tournament.blackHandicapEnabled),
    tournament.blackHandicapValue ?? 0,
    'all'
  )
  const teamStMap = new Map(teamStandings.map((s) => [s.playerId, s]))

  const prefixTeamMapsByRound = new Map<number, Map<string, PlayerStanding>>()
  const resolvedTeamRounds: typeof sortedRounds = []
  if (sortedRounds.length <= 24 && scopedPlayers.length <= 600) {
    for (let i = 0; i < sortedRounds.length; i++) {
      if (!roundHasResolvedResults(sortedRounds[i])) continue
      resolvedTeamRounds.push(sortedRounds[i])
      const snapRows = calculateIndividualStandings(
        scopedTeams,
        scopedPlayers,
        sortedRounds.slice(0, i + 1),
        Boolean(tournament.blackHandicapEnabled),
        tournament.blackHandicapValue ?? 0,
        'all'
      )
      prefixTeamMapsByRound.set(sortedRounds[i].roundNumber, new Map(snapRows.map((s) => [s.playerId, s])))
    }
  }

  const hasTeamUnfinished = sortedRounds.some((r) =>
    r.matches.some((m) => m.awayTeamId !== null && m.games.some((g) => g.result === null || g.result === 'DISPUTED'))
  )

  const rawProfiles: PublicPlayerProfile[] = scopedPlayers.map((pl) => {
    const st = teamStMap.get(pl.id)
    const team = teamMap.get(pl.teamId)
    const history: PublicPlayerRoundHistory[] = []
    const colorSeq: ('W' | 'B' | '-')[] = []
    const outcomes: Array<'W' | 'D' | 'L' | null> = []
    const roundPointsByNumber = new Map<number, number>()
    let otbPlayed = 0
    let forfeitWins = 0
    let forfeitLosses = 0
    let unplayed = 0
    let whiteGames = 0
    let blackGames = 0
    let whiteScore = 0
    let blackScore = 0
    let oppRatingSum = 0
    let oppRatingCount = 0

    for (let rIdx = 0; rIdx < sortedRounds.length; rIdx++) {
      const rnd = sortedRounds[rIdx]
      const prevRoundNumber = rIdx > 0 ? sortedRounds[rIdx - 1].roundNumber : null
      const prevPrefixMap = prevRoundNumber !== null ? prefixTeamMapsByRound.get(prevRoundNumber) : undefined

      for (const m of rnd.matches) {
        for (const g of m.games) {
          const isW = g.whitePlayerId === pl.id
          const isB = g.blackPlayerId === pl.id
          if (!isW && !isB) continue

          const isPending = g.result === null || g.result === 'DISPUTED'
          const side: 'W' | 'B' = isW ? 'W' : 'B'
          const oppId = isW ? g.blackPlayerId : g.whitePlayerId
          const opp = oppId ? plMap.get(oppId) : undefined
          const oppCode = oppId ? plCodeMap.get(oppId) || null : null
          const pts = isPending ? 0 : scoreForResult(g.result, side, winPts, drawPts, byePts)
          if (!isPending) roundPointsByNumber.set(rnd.roundNumber, pts)

          const isOtb = g.result === '1-0' || g.result === '0-1' || g.result === '0.5-0.5'
          const isForfeit = g.result === '1-0F' || g.result === '0-1F' || g.result === '0-0F'
          const isUnplayed = g.result === 'UNPLAYED'
          const isBye = g.result === 'BYE'

          if (!isPending) {
            if (isOtb) {
              otbPlayed++
              if (side === 'W') {
                whiteGames++
                whiteScore += pts
                colorSeq.push('W')
              } else {
                blackGames++
                blackScore += pts
                colorSeq.push('B')
              }
            } else if (isForfeit) {
              if (pts >= winPts - 1e-9) forfeitWins++
              else forfeitLosses++
              colorSeq.push('-')
            } else if (isUnplayed) {
              unplayed++
              colorSeq.push('-')
            } else {
              colorSeq.push('-')
            }
          } else {
            colorSeq.push('-')
          }

          if ((isOtb || isForfeit) && !isBye && opp?.rating !== undefined && opp?.rating !== null) {
            oppRatingSum += opp.rating
            oppRatingCount++
          }
          outcomes.push(outcomeFromPoints(g.result, pts, winPts, drawPts))

          const oppAtRound =
            oppId && prevPrefixMap
              ? prevPrefixMap.get(oppId)
              : oppId
                ? prefixTeamMapsByRound.get(rnd.roundNumber)?.get(oppId) || teamStMap.get(oppId)
                : undefined

          history.push({
            roundNumber: rnd.roundNumber,
            boardNumber: g.deskNumber || m.boardNumber || pl.deskNumber || 1,
            color: isBye ? 'BYE' : side,
            opponentCode: oppCode,
            opponentName: opp?.name || (isBye ? 'BYE' : '—'),
            opponentRating: opp?.rating ?? null,
            opponentRankAtRound: oppAtRound?.rank ?? null,
            opponentRankLabelAtRound: oppAtRound ? String(oppAtRound.rank) : null,
            result: g.result,
            pointsEarned: pts,
            isBye,
            isForfeit,
            isUnplayed,
            isPending,
          })
        }
      }
    }

    const roundProgression: PublicRoundProgressPoint[] = []
    for (const rnd of resolvedTeamRounds) {
      if (history.some((h) => h.roundNumber === rnd.roundNumber && h.isPending)) continue
      const snap = prefixTeamMapsByRound.get(rnd.roundNumber)?.get(pl.id)
      if (!snap) continue
      roundProgression.push({
        roundNumber: rnd.roundNumber,
        roundPoints: roundPointsByNumber.get(rnd.roundNumber) ?? 0,
        cumulativePoints: snap.totalPoints,
        rank: snap.rank,
        rankLabel: String(snap.rank),
      })
    }

    const totalPts = st?.totalPoints ?? 0
    const playedCount = st?.played ?? 0
    const winsCount = st?.won ?? 0

    const teamSt = teamSwissMap.get(pl.teamId)
    const teamBh = teamBuchholzMap?.get(pl.teamId)
    let teamBuchholzBreakdown: PublicBuchholzBreakdown | undefined
    if (isTeamSwiss && teamSt && teamBh) {
      const equalPointPeers: PublicBuchholzEqualPointPeer[] = teamSwissStandings
        .filter((other) => Math.abs(other.points - teamSt.points) < 1e-6)
        .map((other) => ({
          code: other.teamCode,
          name: other.teamName,
          rankLabel: String(other.rank),
          points: other.points,
          buchholzCut1: other.buchholzCut1 ?? 0,
          buchholz: other.buchholz ?? 0,
          finalBuchholzUsed: getTeamBhUsed(other),
        }))

      teamBuchholzBreakdown = {
        scope: 'team',
        subjectName: team?.name || teamSt.teamName,
        subjectRankLabel: String(teamSt.rank),
        subjectPoints: teamSt.points,
        unplayedMode: teamBh.unplayedMode,
        primaryBuchholzCriterion: primaryTeamBhCrit,
        finalBuchholzUsed: getTeamBhUsed(teamSt),
        totalBuchholz: teamBh.buchholz,
        buchholzCut1: teamBh.buchholzCut1,
        medianBuchholz: teamBh.medianBuchholz,
        droppedContribution: teamBh.droppedContribution,
        droppedOpponentName: teamBh.droppedOpponentName,
        droppedRoundNumber: teamBh.droppedRoundNumber,
        entries: teamBh.entries.map((e) => ({
          roundNumber: e.roundNumber,
          opponentCode: e.opponentCode || null,
          opponentName: e.opponentName,
          result: e.matchScoreText,
          opponentFinalPoints: e.opponentFinalPoints,
          buchholzContribution: e.buchholzContribution,
          droppedInCut1: e.droppedInCut1,
          isBye: e.isBye,
          isUnplayed: e.isUnplayed,
          isForfeit: e.isForfeit,
          isVirtualAdjustment: e.isVirtualAdjustment,
        })),
        equalPointPeers,
      }
    }

    return {
      playerCode: plCodeMap.get(pl.id)!,
      fullName: pl.name,
      gender: pl.gender || 'unspecified',
      university: '',
      faculty: '',
      academicYear: '',
      rating: pl.rating ?? null,
      startingRank: null,
      deskNumber: pl.deskNumber,
      teamName: team?.name || '',
      rank: st?.rank ?? scopedPlayers.length,
      rankLabel: String(st?.rank ?? '—'),
      points: totalPts,
      played: playedCount,
      overTheBoardPlayed: otbPlayed,
      wins: winsCount,
      draws: st?.drawn ?? 0,
      losses: st?.lost ?? 0,
      forfeitWins,
      forfeitLosses,
      byes: 0,
      unplayed,
      winPct: playedCount > 0 ? Math.round((winsCount / playedCount) * 100) : 0,
      buchholzCut1: teamBh?.buchholzCut1 ?? 0,
      buchholz: teamBh?.buchholz ?? 0,
      directEncounterScore: null,
      directEncounterApplied: false,
      drawingOfLotsRank: null,
      tbDesk: st?.tbDesk ?? 0,
      tbBlack: st?.tbBlack ?? 0,
      whiteGames,
      blackGames,
      whiteScore,
      blackScore,
      whiteScorePct: whiteGames > 0 ? Math.round((whiteScore / whiteGames) * 100) : 0,
      blackScorePct: blackGames > 0 ? Math.round((blackScore / blackGames) * 100) : 0,
      performancePct: playedCount > 0 ? Math.round((totalPts / playedCount) * 100) : 0,
      avgOpponentRating: oppRatingCount > 0 ? Math.round(oppRatingSum / oppRatingCount) : null,
      avgOpponentRatingCount: oppRatingCount,
      currentStreak: computeCurrentStreak(outcomes),
      colorSequence: colorSeq,
      isProvisional: tournament.status !== 'completed' || hasTeamUnfinished,
      roundsHistory: history,
      roundProgression,
      positionExplanation: {
        criteriaValues: buildTeamPlayerCriteriaValues(st, rankingCriteria),
        above: null,
        below: null,
      },
      buchholzBreakdown: teamBuchholzBreakdown,
    }
  })

  rawProfiles.sort((a, b) => a.rank - b.rank || a.fullName.localeCompare(b.fullName))
  attachNeighborComparisons(rawProfiles, rankingCriteria)
  return { ...baseMeta, players: rawProfiles }
}

/**
 * Multi-token, case-insensitive player search supporting partial names,
 * reversed name order ("Surname Name"), public player codes, teams, and affiliations.
 */
export function filterSpectatorPlayers(
  players: PublicPlayerProfile[],
  query: string
): PublicPlayerProfile[] {
  const trimmed = (query || '').trim().toLowerCase()
  if (!trimmed) return players
  const tokens = trimmed.split(/\s+/).filter(Boolean)

  const scored: Array<{ player: PublicPlayerProfile; score: number }> = []
  for (const p of players) {
    const nameLower = (p.fullName || '').toLowerCase()
    const codeLower = (p.playerCode || '').toLowerCase()
    const haystack = [nameLower, codeLower, p.teamName || '', p.university || '', p.faculty || '']
      .join(' ')
      .toLowerCase()

    if (!tokens.every((tok) => haystack.includes(tok))) continue

    let relevance = 0
    if (codeLower === trimmed) relevance += 100
    else if (codeLower.startsWith(trimmed)) relevance += 70
    if (nameLower.startsWith(trimmed)) relevance += 60
    else if (tokens.every((tok) => nameLower.includes(tok))) relevance += 35

    scored.push({ player: p, score: relevance })
  }

  scored.sort((a, b) => b.score - a.score || a.player.rank - b.player.rank || a.player.fullName.localeCompare(b.player.fullName))
  return scored.map((item) => item.player)
}

// ============================================================================
// URL ORIGIN RESOLUTION & SHORT CLEAN ROUTES (/s/:code & /s/:code/p/:playerCode)
// ============================================================================

export function isLocalhostOrigin(urlOrHost: string): boolean {
  const raw = (urlOrHost || '').trim()
  if (!raw) return true
  try {
    const host = new URL(raw.includes('://') ? raw : `http://${raw}`).hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1' || host === '[::1]'
  } catch {
    return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(raw)
  }
}

export function normalizeBaseOrigin(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`)
    return url.origin
  } catch {
    return ''
  }
}

export function getSavedPublicOrigin(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(PUBLIC_BASE_URL_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function savePublicOrigin(rawOrigin: string): void {
  if (typeof window === 'undefined') return
  try {
    const normalized = normalizeBaseOrigin(rawOrigin)
    if (normalized) {
      window.localStorage.setItem(PUBLIC_BASE_URL_STORAGE_KEY, normalized)
    } else {
      window.localStorage.removeItem(PUBLIC_BASE_URL_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function resolvePublicSpectatorOrigin(detectedLanOrigin?: string | null): {
  origin: string
  isLocalhost: boolean
} {
  const saved = normalizeBaseOrigin(getSavedPublicOrigin())
  if (saved) {
    return { origin: saved, isLocalhost: isLocalhostOrigin(saved) }
  }

  const envUrl = normalizeBaseOrigin(
    (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string> }).env?.VITE_PUBLIC_URL) || ''
  )
  if (envUrl) {
    return { origin: envUrl, isLocalhost: isLocalhostOrigin(envUrl) }
  }

  const browserOrigin =
    typeof window !== 'undefined' && window.location?.origin ? normalizeBaseOrigin(window.location.origin) : ''

  if (browserOrigin && !isLocalhostOrigin(browserOrigin)) {
    return { origin: browserOrigin, isLocalhost: false }
  }

  const lan = detectedLanOrigin ? normalizeBaseOrigin(detectedLanOrigin) : ''
  if (lan && !isLocalhostOrigin(lan)) {
    return { origin: lan, isLocalhost: false }
  }

  const fallback = browserOrigin || 'https://curius.lol'
  return { origin: fallback, isLocalhost: isLocalhostOrigin(fallback) }
}

export interface BuildSpectatorUrlOptions {
  tournamentCode: string
  playerCode?: string | null
  origin?: string
}

/**
 * Builds crisp short public URLs WITHOUT hash data bloat:
 * - https://curius.lol/s/ABC123
 * - https://curius.lol/s/ABC123/p/XYZ789
 */
export function buildSpectatorRelativePath(tournamentCode: string, playerCode?: string | null): string {
  const tCode = normalizePublicCode(tournamentCode) || encodeURIComponent(tournamentCode)
  const pCode = playerCode ? normalizePublicCode(playerCode) || encodeURIComponent(playerCode) : ''
  return pCode ? `/s/${tCode}/p/${pCode}` : `/s/${tCode}`
}

export function buildSpectatorUrl(
  tournamentCodeOrOpts: string | BuildSpectatorUrlOptions,
  originArg?: string
): string {
  const opts: BuildSpectatorUrlOptions =
    typeof tournamentCodeOrOpts === 'string'
      ? { tournamentCode: tournamentCodeOrOpts, origin: originArg }
      : tournamentCodeOrOpts

  const base =
    (opts.origin && normalizeBaseOrigin(opts.origin)) || resolvePublicSpectatorOrigin().origin
  return `${base.replace(/\/$/, '')}${buildSpectatorRelativePath(opts.tournamentCode, opts.playerCode)}`
}

export function parseSpectatorRouteParams(
  pathname: string,
  search = ''
): { tournamentCode: string | null; playerCode: string | null } {
  const sp = new URLSearchParams(search)
  const segs = pathname
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .split('/')
    .filter(Boolean)

  // Primary clean short URLs: /s/:tournamentCode and /s/:tournamentCode/p/:playerCode
  if (segs[0] === 's' && segs[1]) {
    const tournamentCode = normalizePublicCode(decodeURIComponent(segs[1])) || decodeURIComponent(segs[1])
    let playerCode: string | null = null
    if (segs[2] === 'p' && segs[3]) {
      playerCode = normalizePublicCode(decodeURIComponent(segs[3])) || decodeURIComponent(segs[3])
    } else if (segs[2] && segs[2] !== 'p') {
      playerCode = normalizePublicCode(decodeURIComponent(segs[2])) || decodeURIComponent(segs[2])
    }
    return { tournamentCode, playerCode }
  }

  // Legacy /spectator/:code/:playerCode compatibility
  if (segs[0] === 'spectator') {
    const pathT = segs[1] ? decodeURIComponent(segs[1]) : null
    const pathP = segs[2] === 'p' && segs[3] ? decodeURIComponent(segs[3]) : segs[2] ? decodeURIComponent(segs[2]) : null
    return {
      tournamentCode: sp.get('c') || sp.get('tournamentCode') || sp.get('tournamentId') || sp.get('t') || pathT,
      playerCode: sp.get('p') || sp.get('playerCode') || sp.get('playerId') || pathP,
    }
  }

  return {
    tournamentCode: sp.get('c') || sp.get('tournamentCode') || sp.get('t') || null,
    playerCode: sp.get('p') || sp.get('playerCode') || null,
  }
}

// ============================================================================
// PUBLIC DATABASE API CLIENT (/api/public/health, /sync, /t/:code)
// ============================================================================

export async function fetchPublicRelayInfo(): Promise<PublicRelayInfo | null> {
  if (typeof fetch === 'undefined') return null
  try {
    const res = await fetch('/api/public-info', { cache: 'no-store' })
    const ct = res.headers.get('content-type') || ''
    if (!res.ok || !ct.includes('application/json')) return null
    const data = (await res.json()) as PublicRelayInfo
    return data?.relay ? data : null
  } catch {
    return null
  }
}

export async function fetchPublicDbHealth(probe = false): Promise<(PublicDbHealthStatus & { reachable?: boolean; error?: string }) | null> {
  if (typeof fetch === 'undefined') return null
  try {
    const res = await fetch(probe ? '/api/public/health?probe=1' : '/api/public/health', { cache: 'no-store' })
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return null
    return (await res.json()) as PublicDbHealthStatus & { reachable?: boolean; error?: string }
  } catch {
    return null
  }
}

export async function publishPublicTournament(
  roster: PublicSpectatorRosterResult
): Promise<{ ok: boolean; provider?: string; updatedAt?: string; upstreamError?: boolean; error?: string }> {
  if (typeof fetch === 'undefined' || !roster?.tournamentCode) {
    return { ok: false, error: 'Unavailable' }
  }
  try {
    const res = await fetch('/api/public/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tournamentCode: roster.tournamentCode,
        tournament: roster,
      }),
    })
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) {
      const text = await res.text().catch(() => '')
      const preview = text ? `: ${text.replace(/\s+/g, ' ').slice(0, 120)}` : ''
      return { ok: false, upstreamError: res.status >= 500, error: `HTTP ${res.status}${preview}` }
    }
    const data = (await res.json()) as {
      ok?: boolean
      provider?: string
      updatedAt?: string
      error?: string
    }
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        provider: data?.provider,
        upstreamError: res.status >= 500 && res.status !== 503,
        error: data?.error || `HTTP ${res.status}`,
      }
    }
    return { ok: true, provider: data.provider, updatedAt: data.updatedAt }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' }
  }
}

export async function fetchPublicTournamentByCode(
  tournamentCode: string,
  playerCode?: string | null
): Promise<{
  ok: boolean
  found: boolean
  databaseConfigured: boolean
  upstreamError?: boolean
  updatedAt?: string
  tournament?: PublicSpectatorRosterResult
  error?: string
}> {
  if (typeof fetch === 'undefined' || !tournamentCode) {
    return { ok: false, found: false, databaseConfigured: false, error: 'Missing code' }
  }
  try {
    const normCode = normalizePublicCode(tournamentCode) || tournamentCode.trim().toUpperCase()
    const normPlayer = playerCode ? normalizePublicCode(playerCode) || playerCode.trim().toUpperCase() : ''
    const url = normPlayer
      ? `/api/public/t/${encodeURIComponent(normCode)}/p/${encodeURIComponent(normPlayer)}`
      : `/api/public/t/${encodeURIComponent(normCode)}`

    const res = await fetch(url, { cache: 'no-store' })
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) {
      return { ok: false, found: false, databaseConfigured: false, error: `Unexpected HTTP ${res.status}` }
    }
    const data = (await res.json()) as {
      ok?: boolean
      databaseConfigured?: boolean
      updatedAt?: string
      tournament?: PublicSpectatorRosterResult
      error?: string
    }
    if (res.status === 503) {
      return { ok: false, found: false, databaseConfigured: false, error: data?.error || 'DB unconfigured' }
    }
    if (res.status >= 500) {
      return {
        ok: false,
        found: false,
        databaseConfigured: true,
        upstreamError: true,
        error: data?.error || `HTTP ${res.status}`,
      }
    }
    if (res.status === 404 || !data?.ok || !data?.tournament) {
      return { ok: false, found: false, databaseConfigured: true, error: data?.error || 'Tournament not found' }
    }
    return {
      ok: true,
      found: true,
      databaseConfigured: true,
      updatedAt: data.updatedAt,
      tournament: data.tournament,
    }
  } catch (err) {
    return {
      ok: false,
      found: false,
      databaseConfigured: true,
      upstreamError: true,
      error: err instanceof Error ? err.message : 'Network error',
    }
  }
}
