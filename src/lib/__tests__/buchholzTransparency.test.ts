import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect } from 'vitest'
import type {
  GameResult,
  Participant,
  Player,
  Round,
  Team,
  Tournament,
} from '../../types'
import { buildPublicSpectatorRoster } from '../spectatorDisplay'
import { calculateIndividualTournamentStandings } from '../individualStandings'
import { calculateSwissTeamStandings } from '../standings'
import { calculateTeamBuchholzDetails } from '../swissTiebreaks'
import { BuchholzBreakdownCard } from '../../components/Spectator/BuchholzBreakdownCard'
import { getTranslationsForLanguage } from '../../i18n'
import { sanitizePublicTournamentPayload } from '../../../api/_lib/publicDb'

function makeParticipants(count: number): Participant[] {
  const now = '2026-11-28T10:00:00.000Z'
  return Array.from({ length: count }, (_, i) => ({
    id: `ind-${i + 1}`,
    fullName: `Player ${i + 1}`,
    studentId: `NRX-${100 + i}`,
    university: 'Narxoz University',
    faculty: 'SBIP',
    academicYear: 1,
    gender: i % 2 === 0 ? 'male' : 'female',
    rating: 2100 - i * 40,
    registeredAt: now,
    registrationStatus: 'registered',
    eligibilityStatus: 'verified',
    checkedIn: true,
    createdAt: now,
    updatedAt: now,
  }))
}

function makeIndividualTournament(
  participants: Participant[],
  unplayedMode: 'fide_virtual' | 'actual_points',
): Tournament {
  const now = '2026-11-28T10:00:00.000Z'
  const buildRound = (
    roundNumber: number,
    pairings: Array<{ w: string; b: string | null; res: GameResult }>,
  ): Round => ({
    id: `ind-r-${roundNumber}`,
    roundNumber,
    status: 'completed',
    startTime: null,
    isLocked: true,
    matches: pairings.map((p, idx) => ({
      id: `ind-m-${roundNumber}-${idx + 1}`,
      roundId: `ind-r-${roundNumber}`,
      matchType: 'individual',
      boardNumber: idx + 1,
      homeTeamId: p.w,
      awayTeamId: p.b,
      games: [
        {
          id: `ind-g-${roundNumber}-${idx + 1}`,
          matchId: `ind-m-${roundNumber}-${idx + 1}`,
          deskNumber: idx + 1,
          whitePlayerId: p.w,
          blackPlayerId: p.b ?? 'BYE',
          result: p.res,
        },
      ],
    })),
  })

  return {
    id: 'tour-ind-bh',
    name: 'Individual Buchholz Audit',
    description: 'Audit',
    venue: 'Main Hall',
    arbiter: 'IA Audit',
    organization: 'Narxoz',
    date: '2026-11-28',
    format: 'swiss',
    tournamentType: 'individual',
    status: 'completed',
    rankingMode: 'points',
    colorMode: 'alternating',
    teamIds: [],
    participantIds: participants.map(p => p.id),
    currentRoundIndex: 2,
    liveRoundIndex: 2,
    swiss: {
      rounds: 2,
      points: { win: 1, draw: 0.5, loss: 0 },
      pairingMethod: 'dutch',
      avoidRematches: true,
      colorBalance: true,
      unplayedBuchholzMode: unplayedMode,
      byeHandling: { enabled: true, points: 1, maxByesPerTeam: 1 },
      tiebreakOrder: ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter'],
    },
    rounds: [
      buildRound(1, [
        { w: 'ind-1', b: 'ind-3', res: '1-0' },
        { w: 'ind-2', b: 'ind-4', res: '1-0' },
        { w: 'ind-5', b: null, res: 'BYE' },
      ]),
      buildRound(2, [
        { w: 'ind-1', b: 'ind-5', res: '1-0' },
        { w: 'ind-2', b: 'ind-3', res: '1-0' },
        { w: 'ind-4', b: null, res: 'BYE' },
      ]),
    ],
    createdAt: now,
    updatedAt: now,
  } as Tournament
}

function makeTeamBuchholzTournament(): { tournament: Tournament; teams: Team[]; players: Player[] } {
  const now = '2026-11-28T10:00:00.000Z'
  const teams: Team[] = Array.from({ length: 4 }, (_, i) => ({
    id: `team-${i + 1}`,
    name: `Club ${String.fromCharCode(65 + i)}`,
    code: `C${i + 1}`,
    rating: 2200 - i * 40,
    createdAt: now,
  }))
  const players: Player[] = []
  for (const team of teams) {
    for (let d = 1; d <= 2; d++) {
      players.push({
        id: `p-${team.id}-${d}`,
        teamId: team.id,
        name: `${team.name} B${d}`,
        deskNumber: d,
        rating: (team.rating ?? 2000) - d * 10,
        createdAt: now,
      })
    }
  }

  const mkMatch = (id: string, roundId: string, h: string, a: string, res: 'home' | 'away' | 'draw') => ({
    id,
    roundId,
    homeTeamId: h,
    awayTeamId: a,
    games: [1, 2].map(d => ({
      id: `${id}-g${d}`,
      matchId: id,
      deskNumber: d,
      whitePlayerId: `p-${h}-${d}`,
      blackPlayerId: `p-${a}-${d}`,
      result: (res === 'draw' ? '0.5-0.5' : res === 'home' ? '1-0' : '0-1') as GameResult,
    })),
  })

  const tournament = {
    id: 'tour-team-bh',
    name: 'Team Buchholz Audit',
    description: 'Team BH audit',
    venue: 'Main Hall',
    arbiter: 'IA Audit',
    organization: 'Narxoz',
    date: '2026-11-28',
    format: 'swiss',
    tournamentType: 'team',
    status: 'completed',
    rankingMode: 'points',
    colorMode: 'alternating',
    teamIds: teams.map(t => t.id),
    participantIds: [],
    currentRoundIndex: 2,
    liveRoundIndex: 2,
    swiss: {
      rounds: 2,
      points: { win: 2, draw: 1, loss: 0 },
      pairingMethod: 'dutch',
      avoidRematches: true,
      colorBalance: true,
      unplayedBuchholzMode: 'fide_virtual',
      byeHandling: { enabled: true, points: 2, maxByesPerTeam: 1 },
      tiebreakOrder: ['buchholz_cut1', 'buchholz', 'sonneborn_berger', 'cumulative'],
    },
    rounds: [
      {
        id: 'tm-r1',
        roundNumber: 1,
        status: 'completed',
        startTime: null,
        isLocked: true,
        matches: [
          mkMatch('tm-m1', 'tm-r1', 'team-1', 'team-4', 'home'),
          mkMatch('tm-m2', 'tm-r1', 'team-2', 'team-3', 'home'),
        ],
      },
      {
        id: 'tm-r2',
        roundNumber: 2,
        status: 'completed',
        startTime: null,
        isLocked: true,
        matches: [
          mkMatch('tm-m3', 'tm-r2', 'team-1', 'team-2', 'draw'),
          mkMatch('tm-m4', 'tm-r2', 'team-3', 'team-4', 'home'),
        ],
      },
    ],
    createdAt: now,
    updatedAt: now,
  } as Tournament

  return { tournament, teams, players }
}

describe('Buchholz Transparency in Scan for Player Stats', () => {
  it('computes authoritative Individual Swiss Buchholz breakdown (fide_virtual vs actual_points, Cut-1 drop, equal-point peers)', () => {
    const participants = makeParticipants(5)
    const tVirtual = makeIndividualTournament(participants, 'fide_virtual')
    const tActual = makeIndividualTournament(participants, 'actual_points')

    const standingsV = calculateIndividualTournamentStandings(tVirtual, participants, 'all')
    const standingsA = calculateIndividualTournamentStandings(tActual, participants, 'all')

    const rosterV = buildPublicSpectatorRoster(tVirtual, participants, [], [])
    const rosterA = buildPublicSpectatorRoster(tActual, participants, [], [])

    const ind1V = rosterV.players.find(p => p.fullName === 'Player 1')!
    const ind1A = rosterA.players.find(p => p.fullName === 'Player 1')!
    const std1V = standingsV.find(s => s.participantId === 'ind-1')!
    const std1A = standingsA.find(s => s.participantId === 'ind-1')!

    expect(ind1V.buchholzBreakdown).toBeDefined()
    expect(ind1A.buchholzBreakdown).toBeDefined()

    const bhV = ind1V.buchholzBreakdown!
    const bhA = ind1A.buchholzBreakdown!

    expect(bhV.scope).toBe('individual')
    expect(bhV.unplayedMode).toBe('fide_virtual')
    expect(bhA.unplayedMode).toBe('actual_points')
    expect(bhV.primaryBuchholzCriterion).toBe('buchholz_cut1')

    expect(bhV.totalBuchholz).toBe(std1V.buchholz)
    expect(bhV.buchholzCut1).toBe(std1V.buchholzCut1)
    expect(bhV.finalBuchholzUsed).toBe(std1V.buchholzCut1)

    expect(bhA.totalBuchholz).toBe(std1A.buchholz)
    expect(bhA.buchholzCut1).toBe(std1A.buchholzCut1)
    expect(bhA.finalBuchholzUsed).toBe(std1A.buchholzCut1)

    const sumV = bhV.entries.reduce((acc, e) => acc + e.buchholzContribution, 0)
    expect(sumV).toBeCloseTo(bhV.totalBuchholz, 6)
    expect(bhV.droppedContribution).toBeGreaterThanOrEqual(0)
    expect(bhV.droppedOpponentName).toBeTruthy()
    expect(bhV.droppedRoundNumber).toBe(1)

    expect(bhV.equalPointPeers.some(peer => peer.name === 'Player 1')).toBe(true)
    expect(bhV.equalPointPeers.some(peer => peer.name === 'Player 2')).toBe(true)

    expect(bhV.pairingDecisions).toBeDefined()
    expect(bhV.pairingDecisions!.totalPairedRounds).toBe(2)
    expect(bhV.pairingDecisions!.rematchCount).toBe(0)
    expect(bhV.pairingDecisions!.colorLimitViolations).toBe(0)
    expect(bhV.pairingDecisions!.latestRound?.roundNumber).toBe(2)
    expect(bhV.pairingDecisions!.latestRound?.opponentName).toBe('Player 5')
    expect(bhV.pairingDecisions!.latestRound?.sameScoreGroup).toBe(true)
    expect(bhV.pairingDecisions!.whiteCount).toBe(2)
    expect(bhV.pairingDecisions!.blackCount).toBe(0)
    expect(bhV.pairingDecisions!.maxConsecutiveSameColor).toBe(2)

    // Verify cross-group float tracking on Player 2 (1 pt vs 0 pt in Round 2) and BYE on Player 4
    const ind2V = rosterV.players.find(p => p.fullName === 'Player 2')!
    const ind4V = rosterV.players.find(p => p.fullName === 'Player 4')!
    expect(ind2V.buchholzBreakdown!.pairingDecisions?.floatRounds).toEqual([
      { roundNumber: 2, playerPreScore: 1, opponentPreScore: 0, direction: 'down' },
    ])
    expect(ind4V.buchholzBreakdown!.pairingDecisions?.latestRound?.isBye).toBe(true)
    expect(ind4V.buchholzBreakdown!.pairingDecisions?.byeRound).toBe(2)
  })

  it('computes authoritative Team Swiss Buchholz breakdown (scope=team) matching calculateSwissTeamStandings and equal-point teams', () => {
    const { tournament, teams, players } = makeTeamBuchholzTournament()
    const teamStandings = calculateSwissTeamStandings(tournament, teams, players)
    const teamDetails = calculateTeamBuchholzDetails(tournament, teams, players)
    const roster = buildPublicSpectatorRoster(tournament, [], teams, players)

    const c1Player = roster.players.find(p => p.fullName === 'Club A B1')!
    const c2Player = roster.players.find(p => p.fullName === 'Club B B1')!
    expect(c1Player.buchholzBreakdown).toBeDefined()
    expect(c2Player.buchholzBreakdown).toBeDefined()

    const bh1 = c1Player.buchholzBreakdown!
    const bh2 = c2Player.buchholzBreakdown!
    const std1 = teamStandings.find(s => s.teamId === 'team-1')!
    const std2 = teamStandings.find(s => s.teamId === 'team-2')!
    const det1 = teamDetails.get('team-1')!

    expect(bh1.scope).toBe('team')
    expect(bh1.subjectName).toBe('Club A')
    expect(bh1.totalBuchholz).toBe(std1.buchholz)
    expect(bh1.buchholzCut1).toBe(std1.buchholzCut1)
    expect(bh1.finalBuchholzUsed).toBe(det1.buchholzCut1)
    expect(bh1.entries).toHaveLength(2)

    expect(bh1.equalPointPeers.map(p => p.name)).toContain('Club A')
    expect(bh1.equalPointPeers.map(p => p.name)).toContain('Club B')
    expect(bh2.totalBuchholz).toBe(std2.buchholz)
    expect(bh2.totalBuchholz).toBeGreaterThan(bh1.totalBuchholz)
    expect(bh1.pairingDecisions).toBeDefined()
    expect(bh1.pairingDecisions!.totalPairedRounds).toBe(2)
    expect(bh1.pairingDecisions!.rematchCount).toBe(0)
    expect(bh1.pairingDecisions!.latestRound?.opponentName).toBe('Club B')
  })

  it('retains all buchholzBreakdown fields after sanitizePublicTournamentPayload without leaking PII keys', () => {
    const participants = makeParticipants(5)
    const tour = makeIndividualTournament(participants, 'fide_virtual')
    const roster = buildPublicSpectatorRoster(tour, participants, [], [])

    const sanitized = sanitizePublicTournamentPayload({
      tournamentCode: 'BH2026',
      name: tour.name,
      players: roster.players,
      updatedAt: new Date().toISOString(),
    })!

    const sanitizedPlayers = (sanitized.players ?? []) as Array<Record<string, any>>
    expect(sanitizedPlayers.length).toBe(roster.players.length)
    const p1 = sanitizedPlayers.find(p => p.fullName === 'Player 1')!
    expect(p1.buchholzBreakdown).toBeDefined()
    expect(p1.buchholzBreakdown.totalBuchholz).toBe(roster.players.find(r => r.fullName === 'Player 1')!.buchholzBreakdown!.totalBuchholz)
    expect(p1.buchholzBreakdown.entries).toHaveLength(2)
    expect(p1.buchholzBreakdown.equalPointPeers.length).toBeGreaterThanOrEqual(2)
    expect(p1.buchholzBreakdown.pairingDecisions).toBeDefined()
    expect(p1.buchholzBreakdown.pairingDecisions.latestRound?.opponentName).toBe('Player 5')
    for (const entry of p1.buchholzBreakdown.entries) {
      expect(entry.opponentId).toBeUndefined()
      expect(entry.teamId).toBeUndefined()
      expect(entry.opponentName).toBeTruthy()
      expect(typeof entry.opponentFinalPoints).toBe('number')
      expect(typeof entry.buchholzContribution).toBe('number')
    }
  })

  it('renders BuchholzBreakdownCard cleanly across EN, RU, and KZ without errors', () => {
    const participants = makeParticipants(5)
    const tour = makeIndividualTournament(participants, 'fide_virtual')
    const roster = buildPublicSpectatorRoster(tour, participants, [], [])
    const ind1 = roster.players.find(p => p.fullName === 'Player 1')!

    const htmlByLang: Record<string, string> = {}
    for (const lang of ['en', 'ru', 'kz'] as const) {
      const tr = getTranslationsForLanguage(lang)
      const html = renderToStaticMarkup(
        React.createElement(BuchholzBreakdownCard, {
          player: ind1,
          accentHex: '#991b2e',
          sp: tr.v3.spectator,
          onSelectPlayer: () => {},
        }),
      )

      expect(html).toContain('buchholz-breakdown-card')
      expect(html).toContain('<table class="sp-bh-table"')
      expect(html).toContain('buchholz-opponents-list')
      expect(html).toContain('buchholz-formula-box')
      expect(html).toContain('buchholz-standings-final')
      expect(html).toContain('buchholz-equal-points-peers')
      expect(html).toContain('buchholz-pairing-decisions')
      expect(html).toContain('buchholz-pairing-decisions-list')
      expect(html.replace(/&amp;/g, '&')).toContain(tr.v3.spectator.bhPairingDecisionsTitle)
      if (lang === 'ru') {
        expect(html).toContain('Решения жеребьёвки и причины')
      }
      const listHtml = html.match(/data-testid="buchholz-pairing-decisions-list"[^>]*>([\s\S]*?)<\/ul>/)?.[1] || ''
      const bulletCount = (listHtml.match(/<li/g) || []).length
      expect(bulletCount).toBeGreaterThanOrEqual(2)
      expect(bulletCount).toBeLessThanOrEqual(4)
      expect(html).toContain('Player 3')
      expect(html).toContain('Player 5')
      expect(html).toContain('Player 2')
      expect(html).toContain('1-0')
      expect(html).toContain(tr.v3.spectator.bhDroppedCut1Tag)
      expect(html).toContain(tr.v3.spectator.bhEqualPointsTitle)
      expect(html).not.toContain('text-overflow:ellipsis')
      htmlByLang[lang] = html
    }

    expect(htmlByLang.en).not.toBe(htmlByLang.ru)
    expect(htmlByLang.ru).not.toBe(htmlByLang.kz)
  })
})
