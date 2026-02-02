import { useEffect, useState } from 'react'
import { Trophy, RefreshCw } from 'lucide-react'
import { useWorkspaceStore } from '../stores/workspaceStore'
import { calculateTeamStandings } from '../lib/standings'

// Russian translations for live window
const t = {
    teamStandings: 'ТУРНИРНАЯ ТАБЛИЦА',
    round: 'ТУР',
    team: 'Команда',
    pts: 'Очки',
    wins: 'Победы',
    draws: 'Ничьи',
    losses: 'Поражения',
    tbDesk: 'КОЭФ.ДОС',
    tbBlack: 'КОЭФ.ЧЁР',
    bye: 'СВОБОДЕН',
    noTournament: 'Нет активного турнира',
    selectTournament: 'Выберите турнир в главном окне',
    liveStandings: 'ТАБЛИЦА И ТЕКУЩИЙ ТУР'
}

export default function StandingsWindow() {
    const initialize = useWorkspaceStore((state) => state.initialize)
    const [lastUpdated, setLastUpdated] = useState(new Date())
    const [, forceUpdate] = useState(0)

    // Initialize store
    useEffect(() => {
        initialize()
    }, [initialize])

    // Subscribe to store changes for instant updates
    useEffect(() => {
        const unsubscribe = useWorkspaceStore.subscribe(() => {
            setLastUpdated(new Date())
            forceUpdate(n => n + 1) // Force re-render
        })
        return unsubscribe
    }, [])

    // Poll for updates from db.json every 2 seconds
    useEffect(() => {
        const interval = setInterval(() => {
            initialize() // Reload from db.json
        }, 2000)
        return () => clearInterval(interval)
    }, [initialize])

    // Get fresh data on every render
    const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)

    if (!activeTournament) {
        return (
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#F8FAFC',
                color: '#1E293B',
                height: '100vh'
            }}>
                <div style={{ textAlign: 'center' }}>
                    <Trophy size={60} style={{ opacity: 0.3, marginBottom: '16px' }} />
                    <h2 style={{ fontSize: '24px', fontWeight: '700' }}>{t.noTournament}</h2>
                    <p style={{ opacity: 0.6, fontSize: '14px' }}>{t.selectTournament}</p>
                </div>
            </div>
        )
    }

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const standings = calculateTeamStandings(teams, players, activeTournament.rounds, activeTournament.rankingMode, 'all')

    // Use the liveRoundIndex set by the user
    const activeRoundIndex = activeTournament.liveRoundIndex || 0
    const currentRound = activeTournament.rounds[activeRoundIndex]

    return (
        <div style={{
            backgroundColor: '#F8FAFC',
            color: '#1E293B',
            height: '100vh',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            padding: '12px'
        }}>
            {/* Header */}
            <div style={{
                textAlign: 'center',
                marginBottom: '12px',
                flexShrink: 0
            }}>
                <h1 style={{
                    fontSize: '24px',
                    fontWeight: '900',
                    marginBottom: '4px',
                    letterSpacing: '-0.02em',
                    color: '#DC2626'
                }}>
                    {activeTournament.name}
                </h1>
                <p style={{
                    fontSize: '11px',
                    opacity: 0.6,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase'
                }}>
                    {t.liveStandings}
                </p>
            </div>

            {/* 50/50 Split */}
            <div style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                overflow: 'hidden'
            }}>
                {/* Left: Team Standings */}
                <div style={{
                    borderRadius: '8px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
                }}>
                    <div style={{
                        padding: '8px 12px',
                        background: '#DC2626',
                        color: 'white',
                        flexShrink: 0
                    }}>
                        <h2 style={{ fontSize: '12px', fontWeight: '700', margin: 0, letterSpacing: '0.05em' }}>{t.teamStandings}</h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto' }}>
                        <table style={{
                            width: '100%',
                            borderCollapse: 'collapse',
                            fontSize: '11px'
                        }}>
                            <thead style={{ position: 'sticky', top: 0, background: '#F1F5F9' }}>
                                <tr>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>#</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.team}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.pts}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.wins}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.draws}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.losses}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.tbDesk}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.tbBlack}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {standings.map((s, i) => {
                                    const team = teams.find(t => t.id === s.teamId)
                                    if (!team) return null
                                    const rank = i + 1

                                    return (
                                        <tr
                                            key={s.teamId}
                                            style={{
                                                borderBottom: '1px solid #E2E8F0',
                                                backgroundColor: rank <= 3 ? `rgba(220, 38, 38, ${0.1 - rank * 0.02})` : 'transparent'
                                            }}
                                        >
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '700', fontSize: '14px', color: rank <= 3 ? '#DC2626' : '#64748B' }}>
                                                {rank}
                                            </td>
                                            <td style={{ padding: '8px' }}>
                                                <div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                        <div style={{
                                                            padding: '2px 6px',
                                                            borderRadius: '4px',
                                                            background: rank <= 3 ? '#DC2626' : '#E2E8F0',
                                                            color: rank <= 3 ? 'white' : '#1E293B',
                                                            fontWeight: '800',
                                                            fontSize: '10px'
                                                        }}>
                                                            {team.code}
                                                        </div>
                                                    </div>
                                                    <div style={{ fontSize: '9px', color: '#64748B', marginTop: '2px', lineHeight: '1.2' }}>
                                                        {team.name}
                                                    </div>
                                                </div>
                                            </td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '800', fontSize: '14px', color: '#DC2626' }}>{s.points}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '600', fontSize: '11px', color: '#10B981' }}>{s.totalWins}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '600', fontSize: '11px', color: '#64748B' }}>{s.draws}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '600', fontSize: '11px', color: '#EF4444' }}>{s.losses}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '600', fontSize: '10px', color: '#64748B' }}>{s.tbDesk.toFixed(1)}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '600', fontSize: '10px', color: '#64748B' }}>{s.tbBlack.toFixed(1)}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Right: Current Round Matches */}
                <div style={{
                    borderRadius: '8px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
                }}>
                    <div style={{
                        padding: '8px 12px',
                        background: '#DC2626',
                        color: 'white',
                        flexShrink: 0
                    }}>
                        <h2 style={{ fontSize: '12px', fontWeight: '700', margin: 0, letterSpacing: '0.05em' }}>
                            {t.round} {activeRoundIndex + 1}
                        </h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto', padding: '8px' }}>
                        {currentRound && (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                {[...currentRound.matches]
                                    .sort((a, b) => {
                                        // BYE matches (no awayTeamId) go to the end
                                        if (!a.awayTeamId && b.awayTeamId) return 1;
                                        if (a.awayTeamId && !b.awayTeamId) return -1;
                                        return 0;
                                    })
                                    .map((match, matchIndex) => {
                                        const homeTeam = teams.find(t => t.id === match.homeTeamId)
                                        const awayTeam = match.awayTeamId ? teams.find(t => t.id === match.awayTeamId) : null

                                        if (!homeTeam) return null

                                        // BYE
                                        if (!awayTeam) {
                                            return (
                                                <div key={matchIndex} style={{
                                                    background: '#F8FAFC',
                                                    borderRadius: '6px',
                                                    padding: '8px',
                                                    opacity: 0.6,
                                                    fontSize: '10px',
                                                    border: '1px solid #E2E8F0'
                                                }}>
                                                    <strong>{homeTeam.code}</strong> — {t.bye}
                                                </div>
                                            )
                                        }

                                        // Calculate score
                                        let homeScore = 0
                                        let awayScore = 0
                                        match.games.forEach(game => {
                                            const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                            if (!whitePlayer) return
                                            const isHomeWhite = whitePlayer.teamId === match.homeTeamId

                                            if (game.result === '1-0') {
                                                if (isHomeWhite) homeScore += 1
                                                else awayScore += 1
                                            } else if (game.result === '0-1') {
                                                if (isHomeWhite) awayScore += 1
                                                else homeScore += 1
                                            } else if (game.result === '0.5-0.5') {
                                                homeScore += 0.5
                                                awayScore += 0.5
                                            }
                                        })

                                        return (
                                            <div key={matchIndex} style={{
                                                background: '#F8FAFC',
                                                borderRadius: '6px',
                                                overflow: 'hidden',
                                                border: '1px solid #E2E8F0'
                                            }}>
                                                {/* Match Header */}
                                                <div style={{
                                                    padding: '10px 14px',
                                                    background: '#FEE2E2',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    borderBottom: '1px solid #FECACA'
                                                }}>
                                                    <div style={{ fontWeight: '800', fontSize: '14px', color: '#DC2626' }}>{homeTeam.code}</div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 10px' }}>
                                                        <span style={{ fontSize: '20px', fontWeight: '900', color: '#1E293B' }}>{homeScore}</span>
                                                        <span style={{ fontSize: '14px', color: '#64748B' }}>-</span>
                                                        <span style={{ fontSize: '20px', fontWeight: '900', color: '#1E293B' }}>{awayScore}</span>
                                                    </div>
                                                    <div style={{ fontWeight: '800', fontSize: '14px', color: '#DC2626' }}>{awayTeam.code}</div>
                                                </div>
                                                {/* Games */}
                                                <div style={{ padding: '4px' }}>
                                                    {match.games.map((game, gameIndex) => {
                                                        const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                                        const blackPlayer = players.find(p => p.id === game.blackPlayerId)
                                                        const whiteTeam = whitePlayer ? teams.find(t => t.id === whitePlayer.teamId) : null
                                                        const blackTeam = blackPlayer ? teams.find(t => t.id === blackPlayer.teamId) : null

                                                        return (
                                                            <div key={gameIndex} style={{
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'space-between',
                                                                padding: '6px 5px',
                                                                fontSize: '12px',
                                                                borderBottom: gameIndex < match.games.length - 1 ? '1px solid #E2E8F0' : 'none'
                                                            }}>
                                                                <span style={{ color: '#64748B', fontSize: '13px', width: '20px', fontWeight: '800' }}>{game.deskNumber}</span>
                                                                <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#1E293B', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                                    <div style={{
                                                                        width: '12px',
                                                                        height: '12px',
                                                                        borderRadius: '50%',
                                                                        background: '#FFFFFF',
                                                                        border: '2px solid #333',
                                                                        flexShrink: 0
                                                                    }} />
                                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                                                                        <span style={{ fontWeight: '600', fontSize: '10px', color: '#1E293B', lineHeight: '1.2' }}>{whitePlayer?.name || '—'}</span>
                                                                        <span style={{ fontWeight: '600', color: '#DC2626', fontSize: '7px', lineHeight: '1' }}>{whiteTeam?.code}</span>
                                                                    </div>
                                                                </div>
                                                                <span style={{
                                                                    padding: '3px 9px',
                                                                    background: game.result ? '#DCFCE7' : '#F1F5F9',
                                                                    color: game.result ? '#16A34A' : '#64748B',
                                                                    borderRadius: '4px',
                                                                    fontWeight: '800',
                                                                    fontSize: '11px',
                                                                    minWidth: '42px',
                                                                    textAlign: 'center'
                                                                }}>
                                                                    {game.result === '0.5-0.5' ? '½-½' : game.result || '—'}
                                                                </span>
                                                                <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right', color: '#1E293B', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', alignItems: 'flex-end' }}>
                                                                        <span style={{ fontWeight: '600', fontSize: '10px', color: '#1E293B', lineHeight: '1.2' }}>{blackPlayer?.name || '—'}</span>
                                                                        <span style={{ fontWeight: '600', color: '#DC2626', fontSize: '7px', lineHeight: '1' }}>{blackTeam?.code}</span>
                                                                    </div>
                                                                    <div style={{
                                                                        width: '12px',
                                                                        height: '12px',
                                                                        borderRadius: '50%',
                                                                        background: '#000000',
                                                                        border: '2px solid #000',
                                                                        flexShrink: 0
                                                                    }} />
                                                                </div>
                                                            </div>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        )
                                    })}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Footer */}
            <div style={{
                marginTop: '8px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                color: '#64748B',
                fontSize: '9px',
                flexShrink: 0
            }}>
                <span>{activeTournament.venue} • {activeTournament.date}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <RefreshCw size={10} />
                    {lastUpdated.toLocaleTimeString()}
                </span>
            </div>
        </div>
    )
}
