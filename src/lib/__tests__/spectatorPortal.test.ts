import { describe, expect, it } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { sanitizePublicTournamentPayload } from '../../../api/_lib/publicDb'
import { BuchholzBreakdownCard } from '../../components/Spectator/BuchholzBreakdownCard'
import { PlayerCharts } from '../../components/Spectator/PlayerCharts'
import { PlayerCompareView } from '../../components/Spectator/PlayerCompareView'
import { RoundTimelineHistory } from '../../components/Spectator/RoundTimelineHistory'
import { StandingsLeaderboardView } from '../../components/Spectator/StandingsLeaderboardView'
import { getTranslationsForLanguage } from '../../i18n'
import { ensureWorkspacePublicCodes } from '../publicIds'
import { buildPublicSpectatorRoster, filterSpectatorPlayers } from '../spectatorDisplay'
import type { Participant, Player, Team, Tournament } from '../../types'

function buildSwissTestFixtures() {
  const participants: Participant[] = [
    {
      id: 'p-1',
      publicCode: 'MALIKA1',
      fullName: 'Malika Tursyn',
      studentId: 'PRIVATE-01',
      email: 'malika@secret.edu',
      gender: 'female',
      university: 'Narxoz',
      faculty: 'Digital Management',
      academicYear: '2',
      rating: 1920,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      registeredAt: '2026-04-01T00:00:00Z',
      checkedIn: true,
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
    },
    {
      id: 'p-2',
      publicCode: 'ADILET2',
      fullName: 'Adilet Kenzhebay',
      studentId: 'PRIVATE-02',
      gender: 'male',
      university: 'Narxoz',
      faculty: 'Engineering',
      academicYear: '3',
      rating: 1840,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      registeredAt: '2026-04-01T00:00:00Z',
      checkedIn: true,
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
    },
    {
      id: 'p-3',
      publicCode: 'DANA003',
      fullName: 'Dana Alim',
      gender: 'female',
      university: 'KBTU',
      faculty: 'IT',
      academicYear: '1',
      rating: undefined,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      registeredAt: '2026-04-01T00:00:00Z',
      checkedIn: true,
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
    },
    {
      id: 'p-4',
      publicCode: 'NURLAN4',
      fullName: 'Nurlan Serik',
      gender: 'male',
      university: 'Narxoz',
      faculty: 'Finance',
      academicYear: '4',
      rating: 1710,
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      registeredAt: '2026-04-01T00:00:00Z',
      checkedIn: true,
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
    },
  ]

  const tournament: Tournament = {
    id: 'tour-swiss-1',
    publicCode: 'SWISS26',
    name: 'Narxoz Open Analytics Cup',
    date: '2026-04-15',
    venue: 'Hall A',
    tournamentType: 'individual',
    format: 'swiss',
    brandingTemplate: 'narxoz',
    status: 'running',
    desksCount: 2,
    participantIds: ['p-1', 'p-2', 'p-3', 'p-4'],
    teamIds: [],
    swiss: {
      totalRounds: 4,
      tiebreakOrder: ['buchholz_cut1', 'buchholz', 'wins', 'direct_encounter', 'drawing_of_lots'],
      allowByes: true,
      byePoints: 1,
      forbidRepeatPairings: true,
      pairingMethod: 'dutch',
      currentRound: 3,
      seedMethod: 'rating',
      colorRule: 'strict',
    },
    regulations: {
      presetId: 'presidents_cup_2026',
      categories: {
        separateMenAndWomen: true,
      },
    },
    rounds: [
      {
        id: 'r1',
        roundNumber: 1,
        status: 'completed',
        startTime: null,
        isLocked: true,
        matches: [
          {
            id: 'm1-1',
            roundId: 'r1',
            matchType: 'individual',
            boardNumber: 1,
            homeTeamId: 'p-1',
            awayTeamId: 'p-2',
            games: [{ id: 'g1-1', matchId: 'm1-1', deskNumber: 1, whitePlayerId: 'p-1', blackPlayerId: 'p-2', result: '1-0' }],
          },
          {
            id: 'm1-2',
            roundId: 'r1',
            matchType: 'individual',
            boardNumber: 2,
            homeTeamId: 'p-3',
            awayTeamId: 'p-4',
            games: [{ id: 'g1-2', matchId: 'm1-2', deskNumber: 2, whitePlayerId: 'p-3', blackPlayerId: 'p-4', result: '0.5-0.5' }],
          },
        ],
      },
      {
        id: 'r2',
        roundNumber: 2,
        status: 'completed',
        startTime: null,
        isLocked: true,
        matches: [
          {
            id: 'm2-1',
            roundId: 'r2',
            matchType: 'individual',
            boardNumber: 1,
            homeTeamId: 'p-3',
            awayTeamId: 'p-1',
            games: [{ id: 'g2-1', matchId: 'm2-1', deskNumber: 1, whitePlayerId: 'p-3', blackPlayerId: 'p-1', result: '0.5-0.5' }],
          },
          {
            id: 'm2-2',
            roundId: 'r2',
            matchType: 'individual',
            boardNumber: 2,
            homeTeamId: 'p-2',
            awayTeamId: null,
            games: [{ id: 'g2-2', matchId: 'm2-2', deskNumber: 2, whitePlayerId: 'p-2', blackPlayerId: null, result: 'BYE' }],
          },
          {
            id: 'm2-3',
            roundId: 'r2',
            matchType: 'individual',
            boardNumber: 3,
            homeTeamId: 'p-4',
            awayTeamId: null,
            games: [{ id: 'g2-3', matchId: 'm2-3', deskNumber: 3, whitePlayerId: 'p-4', blackPlayerId: null, result: 'UNPLAYED' }],
          },
        ],
      },
      {
        id: 'r3',
        roundNumber: 3,
        status: 'pending',
        startTime: null,
        isLocked: false,
        matches: [
          {
            id: 'm3-1',
            roundId: 'r3',
            matchType: 'individual',
            boardNumber: 1,
            homeTeamId: 'p-1',
            awayTeamId: 'p-4',
            games: [{ id: 'g3-1', matchId: 'm3-1', deskNumber: 1, whitePlayerId: 'p-1', blackPlayerId: 'p-4', result: null }],
          },
          {
            id: 'm3-2',
            roundId: 'r3',
            matchType: 'individual',
            boardNumber: 2,
            homeTeamId: 'p-2',
            awayTeamId: 'p-3',
            games: [{ id: 'g3-2', matchId: 'm3-2', deskNumber: 2, whitePlayerId: 'p-2', blackPlayerId: 'p-3', result: '1-0' }],
          },
        ],
      },
    ],
    createdAt: '2026-04-01T00:00:00Z',
    updatedAt: '2026-04-15T10:00:00Z',
  } as unknown as Tournament

  return { tournament, participants }
}

describe('Player Statistics Portal 2.0 (Search, Analytics Integrity, Tiebreak Explanation, Views)', () => {
  it('supports case-insensitive, partial-word, reversed-order, public code, and affiliation search', () => {
    const { tournament, participants } = buildSwissTestFixtures()
    const roster = buildPublicSpectatorRoster(tournament, participants, [], [])

    expect(filterSpectatorPlayers(roster.players, 'tur').map((p) => p.playerCode)).toEqual(['MALIKA1'])
    expect(filterSpectatorPlayers(roster.players, 'tursyn malika').map((p) => p.playerCode)).toEqual(['MALIKA1'])
    expect(filterSpectatorPlayers(roster.players, 'adilet2').map((p) => p.playerCode)).toEqual(['ADILET2'])
    expect(filterSpectatorPlayers(roster.players, 'Engineering').map((p) => p.playerCode)).toEqual(['ADILET2'])
    expect(filterSpectatorPlayers(roster.players, 'nonexistent player')).toEqual([])
    expect(filterSpectatorPlayers(roster.players, '   ').length).toBe(4)
  })

  it('builds authoritative round progression, streak, avg opponent rating, pending round state, and position explanation without inventing stats', () => {
    const { tournament, participants } = buildSwissTestFixtures()
    const roster = buildPublicSpectatorRoster(tournament, participants, [], [])

    expect(roster.tournamentCode).toBe('SWISS26')
    expect(roster.categoriesEnabled).toBe(true)
    expect(roster.rankingCriteria).toEqual([
      'points',
      'buchholz_cut1',
      'buchholz',
      'wins',
      'direct_encounter',
      'drawing_of_lots',
    ])

    const malika = roster.players.find((p) => p.playerCode === 'MALIKA1')!
    const adilet = roster.players.find((p) => p.playerCode === 'ADILET2')!
    const nurlan = roster.players.find((p) => p.playerCode === 'NURLAN4')!

    expect(malika.points).toBe(1.5)
    expect(malika.wins).toBe(1)
    expect(malika.draws).toBe(1)
    expect(malika.losses).toBe(0)
    expect(malika.isProvisional).toBe(true)
    expect(malika.currentStreak).toEqual({ type: 'D', count: 1 })

    // Round 3 vs Nurlan is pending (result: null) — should NOT fabricate points or progression point for R3
    expect(malika.roundsHistory.length).toBe(3)
    const r3 = malika.roundsHistory.find((r) => r.roundNumber === 3)!
    expect(r3.isPending).toBe(true)
    expect(r3.result).toBeNull()
    expect(r3.pointsEarned).toBe(0)
    expect(r3.opponentCode).toBe('NURLAN4')
    expect(r3.opponentRankAtRound).not.toBeNull()

    expect(malika.roundProgression.map((pt) => pt.roundNumber)).toEqual([1, 2])
    expect(malika.roundProgression.map((pt) => pt.cumulativePoints)).toEqual([1, 1.5])

    // Adilet has R2 BYE + R3 Win (vs unrated Dana) -> only rated opponent is Malika (1920)
    expect(adilet.byes).toBe(1)
    expect(adilet.avgOpponentRating).toBe(1920)
    expect(adilet.avgOpponentRatingCount).toBe(1)

    // Nurlan drew unrated Dana in R1, UNPLAYED in R2, pending vs Malika in R3 -> no completed rated opponent games
    expect(nurlan.unplayed).toBe(1)
    expect(nurlan.avgOpponentRating).toBeNull()

    // Position explanation preserves configured criteria & flags unrecorded drawing of lots cleanly
    const dolCrit = malika.positionExplanation.criteriaValues.find((c) => c.criterion === 'drawing_of_lots')!
    expect(dolCrit.available).toBe(false)
    expect(dolCrit.unavailableReason).toBe('not_recorded')

    expect(adilet.positionExplanation.below?.separatedByCriterion).toBe('points')
    expect(adilet.positionExplanation.below?.targetCode).toBe('MALIKA1')

    // Sanitizer retains new analytics fields while zero internal UUIDs/PII leak
    const sanitized = sanitizePublicTournamentPayload(roster)
    const json = JSON.stringify(sanitized)
    expect(json).not.toContain('PRIVATE-01')
    expect(json).not.toContain('malika@secret.edu')
    expect(json).toContain('buchholz_cut1')
    expect(json).toContain('roundProgression')
  })

  it('computes team individual player standings using calculateIndividualStandings and team criteria', () => {
    const teamA = {
      id: 't-1',
      name: 'Narxoz Alpha',
      institution: 'Narxoz',
      captainName: 'Coach',
      isActive: true,
      createdAt: '2026-04-01T00:00:00Z',
    } as unknown as Team
    const teamB = {
      id: 't-2',
      name: 'KBTU Beta',
      institution: 'KBTU',
      captainName: 'Coach',
      isActive: true,
      createdAt: '2026-04-01T00:00:00Z',
    } as unknown as Team
    const players: Player[] = [
      { id: 'pl-a1', teamId: 't-1', name: 'Amina Board One', deskNumber: 1, gender: 'female', rating: 2050, createdAt: '2026-04-01T00:00:00Z' },
      { id: 'pl-b1', teamId: 't-2', name: 'Timur Board One', deskNumber: 1, gender: 'male', rating: 2010, createdAt: '2026-04-01T00:00:00Z' },
    ]
    const teamTournament = {
      id: 'tour-team-1',
      name: 'University Team League',
      date: '2026-04-20',
      venue: 'Campus',
      tournamentType: 'team',
      format: 'round_robin',
      brandingTemplate: 'curius',
      status: 'completed',
      desksCount: 1,
      participantIds: [],
      teamIds: ['t-1', 't-2'],
      blackHandicapEnabled: true,
      blackHandicapValue: 0.25,
      rounds: [
        {
          id: 'tr1',
          roundNumber: 1,
          status: 'completed',
          startTime: null,
          isLocked: true,
          matches: [
            {
              id: 'tm1',
              roundId: 'tr1',
              matchType: 'team',
              boardNumber: 1,
              homeTeamId: 't-1',
              awayTeamId: 't-2',
              games: [{ id: 'tg1', matchId: 'tm1', deskNumber: 1, whitePlayerId: 'pl-a1', blackPlayerId: 'pl-b1', result: '0-1' }],
            },
          ],
        },
      ],
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-20T00:00:00Z',
    } as unknown as Tournament

    const coded = ensureWorkspacePublicCodes({
      workspaces: [{ tournament: teamTournament, isActive: true }],
      globalParticipants: [],
      globalPlayers: players,
      globalTeams: [teamA, teamB],
    })

    const roster = buildPublicSpectatorRoster(coded.workspaces[0].tournament, [], coded.globalTeams, coded.globalPlayers)
    expect(roster.isIndividual).toBe(false)
    expect(roster.rankingCriteria).toEqual(['points', 'tb_desk', 'tb_black', 'wins'])
    expect(roster.players[0].fullName).toBe('Timur Board One')
    expect(roster.players[0].points).toBe(1)
    expect(roster.players[0].tbDesk).toBeGreaterThan(0)
    expect(roster.players[0].teamName).toBe('KBTU Beta')
  })

  it('renders Portal 2.0 Analytics UI components cleanly in EN, RU, and KZ without runtime errors', () => {
    const { tournament, participants } = buildSwissTestFixtures()
    const roster = buildPublicSpectatorRoster(tournament, participants, [], [])
    const malika = roster.players.find((p) => p.playerCode === 'MALIKA1')!

    for (const lang of ['en', 'ru', 'kz'] as const) {
      const sp = getTranslationsForLanguage(lang).v3.spectator
      const noop = () => {}

      const html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            'div',
            null,
            React.createElement(PlayerCharts, {
              player: malika,
              totalPlayers: roster.players.length,
              accentHex: '#991b2e',
              sp,
            }),
            React.createElement(BuchholzBreakdownCard, {
              player: malika,
              accentHex: '#991b2e',
              sp,
              onSelectPlayer: noop,
            }),
            React.createElement(RoundTimelineHistory, {
              player: malika,
              accentHex: '#991b2e',
              noRoundYetText: 'None',
              sp,
              onSelectOpponent: noop,
            }),
            React.createElement(StandingsLeaderboardView, {
              players: roster.players,
              rankingCriteria: roster.rankingCriteria,
              selectedPlayerCode: malika.playerCode,
              categoriesEnabled: true,
              accentHex: '#991b2e',
              sp,
              onSelectPlayer: noop,
            }),
            React.createElement(PlayerCompareView, {
              primaryPlayer: malika,
              allPlayers: roster.players,
              rankingCriteria: roster.rankingCriteria,
              accentHex: '#991b2e',
              sp,
              onSelectPrimary: noop,
            })
          )
        )
      )

      expect(html).not.toContain('why-this-position-card')
      expect(html).toContain('buchholz-breakdown-card')
      expect(html).toContain('spectator-charts-section')
      expect(html).toContain('spectator-history-table')
      expect(html).toContain('spectator-standings-view')
      expect(html).toContain('spectator-compare-view')
      expect(html).toContain('compare-player1-select')
      expect(html).toContain('compare-player2-select')
      expect(html).toContain(sp.selectPlayer1Compare)
      expect(html).toContain(sp.selectPlayer2Compare)
      expect(html).toContain('compare-card-player1')
      expect(html).toContain('compare-card-player2')
      expect(html).toContain('find-my-position-btn')
      expect(html).toContain('compare-head-to-head')
      expect(html).toContain('Adilet Kenzhebay')
    }
  })

  it('renders PlayerCompareView directly without primaryPlayer, lists all participants in both dropdowns, and disables selecting the same player twice', () => {
    const { tournament, participants } = buildSwissTestFixtures()
    const roster = buildPublicSpectatorRoster(tournament, participants, [], [])
    const sp = getTranslationsForLanguage('en').v3.spectator

    const html = renderToStaticMarkup(
      React.createElement(PlayerCompareView, {
        allPlayers: roster.players,
        rankingCriteria: roster.rankingCriteria,
        accentHex: '#991b2e',
        sp,
        onSelectPrimary: () => {},
      })
    )

    expect(html).toContain('compare-player1-select')
    expect(html).toContain('compare-player2-select')

    // Extract options inside each select element separately
    const p1SelectMatch = html.match(/id="compare-player1-select"[^>]*>([\s\S]*?)<\/select>/)
    const p2SelectMatch = html.match(/id="compare-player2-select"[^>]*>([\s\S]*?)<\/select>/)
    expect(p1SelectMatch).toBeTruthy()
    expect(p2SelectMatch).toBeTruthy()

    const p1OptionsHtml = p1SelectMatch![1]
    const p2OptionsHtml = p2SelectMatch![1]

    for (const player of roster.players) {
      expect(p1OptionsHtml).toContain(`value="${player.playerCode}"`)
      expect(p1OptionsHtml).toContain(`#${player.rankLabel} ${player.fullName}`)
      expect(p2OptionsHtml).toContain(`value="${player.playerCode}"`)
      expect(p2OptionsHtml).toContain(`#${player.rankLabel} ${player.fullName}`)
    }

    // Default Player 1 is #1 and default Player 2 is #2; each is disabled in the other dropdown
    const p1Default = roster.players[0]
    const p2Default =
      roster.players.find(
        (p) => p.playerCode === (p1Default.positionExplanation?.above?.targetCode || p1Default.positionExplanation?.below?.targetCode)
      ) || roster.players[1]
    expect(p1Default.playerCode).not.toBe(p2Default.playerCode)

    const p1OppOption = p1OptionsHtml.match(new RegExp(`<option[^>]*value="${p2Default.playerCode}"[^>]*>`))?.[0] || ''
    const p2OwnOption = p2OptionsHtml.match(new RegExp(`<option[^>]*value="${p1Default.playerCode}"[^>]*>`))?.[0] || ''
    expect(p1OppOption).toContain('disabled')
    expect(p2OwnOption).toContain('disabled')
    expect(html).toContain('compare-card-player1')
    expect(html).toContain('compare-card-player2')
  })
})
