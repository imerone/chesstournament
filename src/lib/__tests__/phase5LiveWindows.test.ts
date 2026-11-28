// ============================================================================
// PHASE 5 — LIVE WINDOWS INTEGRATION TESTS (INDIVIDUAL & TEAM)
// ============================================================================

import { describe, it, expect } from 'vitest'
import type { Participant, Player, Team, Tournament } from '../../types'
import type { WorkspaceLike } from '../liveDisplay'
import {
  computeCurrentRoundDisplayData,
  computeLiveBroadcastInsights,
  computeLiveStandingsDisplayData,
  resolveLiveTournament,
} from '../liveDisplay'

const NOW = '2026-11-27T10:00:00.000Z'

function makeIndividualWorkspace(): {
  ws: WorkspaceLike
  participants: Participant[]
} {
  const participants: Participant[] = [
    {
      id: 'ip1',
      fullName: 'Alibek Student',
      studentId: 'SECRET-STU-001',
      email: 'secret@narxoz.kz',
      phone: '+77001234567',
      gender: 'male',
      rating: 1900,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
      registeredAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'ip2',
      fullName: 'Aidana Student',
      studentId: 'SECRET-STU-002',
      email: 'secret2@narxoz.kz',
      gender: 'female',
      rating: 1850,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
      registeredAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ]

  const tournament: Tournament = {
    id: 'ind-1',
    name: 'Individual Championship',
    venue: 'Narxoz Library',
    arbiter: 'IA Test',
    organization: 'Narxoz University',
    date: '2026-11-29',
    tournamentType: 'individual',
    brandingTemplate: 'narxoz',
    format: 'swiss',
    status: 'running',
    rankingMode: 'points',
    colorMode: 'alternating',
    teamIds: [],
    participantIds: ['ip1', 'ip2'],
    regulations: {
      prohibitRepeatEncounters: true,
      schedule: [],
      registration: { mode: 'manual', locked: false, allowManualOverrideAfterDeadline: true },
      categories: {
        separateMenAndWomen: true,
        minFemaleParticipantsForPrizes: 3,
        divisionMode: 'combined_with_category_prizes',
      },
      announcements: [],
    },
    rounds: [
      {
        id: 'ir1',
        roundNumber: 1,
        status: 'in_progress',
        startTime: null,
        isLocked: false,
        matches: [
          {
            id: 'im1',
            roundId: 'ir1',
            matchType: 'individual',
            boardNumber: 1,
            homeTeamId: 'ip1',
            awayTeamId: 'ip2',
            games: [
              {
                id: 'ig1',
                matchId: 'im1',
                deskNumber: 1,
                whitePlayerId: 'ip1',
                blackPlayerId: 'ip2',
                result: null,
              },
            ],
          },
        ],
      },
    ],
    currentRoundIndex: 0,
    liveRoundIndex: 0,
    createdAt: NOW,
    updatedAt: NOW,
  }

  return { ws: { tournament, isActive: true }, participants }
}

function makeTeamWorkspace(): {
  ws: WorkspaceLike
  teams: Team[]
  players: Player[]
} {
  const teams: Team[] = [
    { id: 'tm1', name: 'Team Alpha', code: 'ALP', createdAt: NOW },
    { id: 'tm2', name: 'Team Beta', code: 'BET', createdAt: NOW },
  ]
  const players: Player[] = [
    { id: 'tp1', teamId: 'tm1', name: 'Alpha B1', deskNumber: 1, createdAt: NOW },
    { id: 'tp2', teamId: 'tm1', name: 'Alpha B2', deskNumber: 2, createdAt: NOW },
    { id: 'tp3', teamId: 'tm2', name: 'Beta B1', deskNumber: 1, createdAt: NOW },
    { id: 'tp4', teamId: 'tm2', name: 'Beta B2', deskNumber: 2, createdAt: NOW },
  ]

  const tournament: Tournament = {
    id: 'team-1',
    name: 'Team University Cup',
    venue: 'Main Hall',
    arbiter: 'IA Team',
    organization: 'Curius',
    date: '2026-11-29',
    tournamentType: 'team',
    brandingTemplate: 'curius',
    format: 'round_robin',
    status: 'running',
    rankingMode: 'points',
    colorMode: 'alternating',
    teamIds: ['tm1', 'tm2'],
    rounds: [
      {
        id: 'tr1',
        roundNumber: 1,
        status: 'completed',
        startTime: null,
        isLocked: false,
        matches: [
          {
            id: 'tm-match-1',
            roundId: 'tr1',
            homeTeamId: 'tm1',
            awayTeamId: 'tm2',
            games: [
              { id: 'tg1', matchId: 'tm-match-1', deskNumber: 1, whitePlayerId: 'tp1', blackPlayerId: 'tp3', result: '1-0' },
              { id: 'tg2', matchId: 'tm-match-1', deskNumber: 2, whitePlayerId: 'tp4', blackPlayerId: 'tp2', result: '0.5-0.5' },
            ],
          },
        ],
      },
    ],
    currentRoundIndex: 0,
    liveRoundIndex: 0,
    createdAt: NOW,
    updatedAt: NOW,
  }

  return { ws: { tournament, isActive: true }, teams, players }
}

describe('Phase 5 — Live Standings & Current Round Windows', () => {
  it('resolves exact tournament by URL parameter without leaking stale tournament data', () => {
    const ind = makeIndividualWorkspace()
    const tm = makeTeamWorkspace()
    const allWs = [ind.ws, tm.ws]

    expect(resolveLiveTournament(allWs, 'team-1', 'ind-1')?.id).toBe('ind-1')
    expect(resolveLiveTournament(allWs, 'ind-1', 'team-1')?.id).toBe('team-1')
    // Nonexistent URL ID must return null rather than falling back to stale active tournament
    expect(resolveLiveTournament(allWs, 'ind-1', 'deleted-id')).toBeNull()
    expect(resolveLiveTournament(allWs, 'ind-1', null)?.id).toBe('ind-1')
  })

  it('renders live Individual Standings & Current Round cleanly with zero PII exposure and reactive updates', () => {
    const { ws, participants } = makeIndividualWorkspace()

    // Initial state before game finished
    const beforeRound = computeCurrentRoundDisplayData(ws.tournament, participants, [], [], 'en')
    expect(beforeRound.hasMatches).toBe(true)
    expect(beforeRound.matches[0].status).toBe('playing')
    expect(beforeRound.matches[0].resultText).toBe('— : —')

    // Update result in store -> live display recomputes immediately
    ws.tournament.rounds[0].matches[0].games[0].result = '1-0'
    const afterRound = computeCurrentRoundDisplayData(ws.tournament, participants, [], [], 'en')
    expect(afterRound.matches[0].status).toBe('finished')
    expect(afterRound.matches[0].resultText).toBe('1-0')

    const standings = computeLiveStandingsDisplayData(ws.tournament, participants, [], [], 'en')
    expect(standings.isIndividual).toBe(true)
    expect(standings.overallIndividual[0].fullName).toBe('Alibek Student')
    expect(standings.overallIndividual[0].points).toBe(1)
    expect(standings.femalePrizesAwarded).toBe(false) // 1 < 3 women notice

    // Assert zero studentId / email / phone leaks in live standings output
    const serialized = JSON.stringify(standings) + JSON.stringify(afterRound)
    expect(serialized).not.toContain('SECRET-STU')
    expect(serialized).not.toContain('secret@narxoz.kz')
    expect(serialized).not.toContain('+77001234567')
  })

  it('aggregates multi-board Team match scores accurately on Current Round & Standings live views', () => {
    const { ws, teams, players } = makeTeamWorkspace()

    const roundView = computeCurrentRoundDisplayData(ws.tournament, [], teams, players, 'en')
    expect(roundView.isIndividual).toBe(false)
    expect(roundView.matches).toHaveLength(1)
    expect(roundView.matches[0].whiteLabel).toBe('Team Alpha')
    expect(roundView.matches[0].blackLabel).toBe('Team Beta')
    // Board 1: Alpha 1-0, Board 2: 0.5-0.5 -> 1.5 : 0.5 match score!
    expect(roundView.matches[0].resultText).toBe('1.5 : 0.5')
    expect(roundView.matches[0].status).toBe('finished')

    const standingsView = computeLiveStandingsDisplayData(ws.tournament, [], teams, players, 'en')
    expect(standingsView.isIndividual).toBe(false)
    expect(standingsView.teamRows[0].teamName).toBe('Team Alpha')
    expect(standingsView.teamRows[0].wins).toBe(1)
  })

  it('provides clean empty-round state when tournament has zero generated rounds', () => {
    const { ws, participants } = makeIndividualWorkspace()
    ws.tournament.rounds = []

    const emptyRound = computeCurrentRoundDisplayData(ws.tournament, participants, [], [], 'kz')
    expect(emptyRound.hasMatches).toBe(false)
    expect(emptyRound.roundNumber).toBe(0)
  })

  it('computes accurate Tournament Insights (progress, W/D/B split, Top 3 leaders, recent results) for both individual and team tournaments', () => {
    const { ws, participants } = makeIndividualWorkspace()
    ws.tournament.rounds[0].matches[0].games[0].result = '1-0'

    const standings = computeLiveStandingsDisplayData(ws.tournament, participants, [], [], 'en')
    const roundView = computeCurrentRoundDisplayData(ws.tournament, participants, [], [], 'en')
    const insights = computeLiveBroadcastInsights(ws.tournament, participants, [], [], standings, roundView)

    expect(insights.participantCount).toBe(2)
    expect(insights.whiteWins).toBe(1)
    expect(insights.blackWins).toBe(0)
    expect(insights.draws).toBe(0)
    expect(insights.currentRoundFinishedBoards).toBe(1)
    expect(insights.currentRoundTotalBoards).toBe(1)
    expect(insights.currentRoundProgressPct).toBe(100)
    expect(insights.topThree[0].name).toBe('Alibek Student')
    expect(insights.topThree[0].points).toBe(1)
    expect(insights.recentResults).toHaveLength(1)
    expect(insights.recentResults[0].resultText).toBe('1-0')
    expect(insights.recentResults[0].winnerSide).toBe('white')

    // Also verify Team Tournament insights aggregation
    const teamWs = makeTeamWorkspace()
    const teamStandings = computeLiveStandingsDisplayData(teamWs.ws.tournament, [], teamWs.teams, teamWs.players, 'en')
    const teamRound = computeCurrentRoundDisplayData(teamWs.ws.tournament, [], teamWs.teams, teamWs.players, 'en')
    const teamInsights = computeLiveBroadcastInsights(teamWs.ws.tournament, [], teamWs.teams, teamWs.players, teamStandings, teamRound)
    expect(teamInsights.participantCount).toBe(2)
    expect(teamInsights.topThree[0].name).toBe('Team Alpha')
    expect(teamInsights.recentResults[0].resultText).toBe('1.5:0.5')
  })

  it('does not double-count a locked or completed active round in overallProgressPct across multi-round Swiss', () => {
    const { ws, participants } = makeIndividualWorkspace()
    const multiTour: Tournament = {
      ...ws.tournament,
      swiss: {
        rounds: 7,
        double: false,
        points: { win: 1, draw: 0.5, loss: 0 },
        pairingMethod: 'dutch',
        avoidRematches: true,
        colorBalance: true,
        byeHandling: { enabled: true, points: 1, maxByesPerTeam: 1 },
        tiebreakOrder: ['buchholz_cut1', 'buchholz', 'wins'],
      },
      rounds: [
        {
          ...ws.tournament.rounds[0],
          status: 'completed',
          isLocked: true,
          matches: [
            {
              ...ws.tournament.rounds[0].matches[0],
              games: [{ ...ws.tournament.rounds[0].matches[0].games[0], result: '1-0' }],
            },
          ],
        },
      ],
    }

    const standings = computeLiveStandingsDisplayData(multiTour, participants, [], [], 'en')
    const roundView = computeCurrentRoundDisplayData(multiTour, participants, [], [], 'en')
    const insights = computeLiveBroadcastInsights(multiTour, participants, [], [], standings, roundView)

    expect(insights.currentRoundFinishedBoards).toBe(1)
    expect(insights.currentRoundTotalBoards).toBe(1)
    expect(insights.currentRoundProgressPct).toBe(100)
    // 1 of 7 rounds done = Math.round(1/7 * 100) = 14%, NEVER double-counted to 29%
    expect(insights.overallProgressPct).toBe(14)
    expect(insights.roundsCompleted).toBe(1)
  })
})
