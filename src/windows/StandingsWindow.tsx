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

    // Poll for updates from localStorage every 2 seconds
    useEffect(() => {
        const interval = setInterval(() => {
            initialize() // Reload from localStorage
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
                backgroundColor: '#0d0d14',
                color: '#ffffff',
                height: '100vh',
                fontFamily: "'Geist', 'Inter', sans-serif"
            }}>
                <div style={{ textAlign: 'center' }}>
                    <Trophy size={60} style={{ color: '#2563eb', opacity: 0.8, marginBottom: '16px' }} />
                    <h2 style={{ fontSize: '20px', fontWeight: '300', color: '#ffffff' }}>{t.noTournament}</h2>
                    <p style={{ opacity: 0.6, fontSize: '13px' }}>{t.selectTournament}</p>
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
            backgroundColor: '#0d0d14',
            color: '#ffffff',
            height: '100vh',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            padding: '16px',
            fontFamily: "'Geist', 'Inter', sans-serif"
        }}>
            {/* Header with Logo */}
            <div style={{
                textAlign: 'center',
                marginBottom: '16px',
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px'
            }}>
                <img
                    src="./newlogo.png"
                    alt="CURIUS"
                    style={{
                        height: '42px',
                        objectFit: 'contain',
                        marginBottom: '4px'
                    }}
                />
                <h1 style={{
                    fontSize: '20px',
                    fontWeight: '300',
                    marginBottom: '0',
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    color: '#2563eb',
                    textShadow: '0 0 10px rgba(37,99,235,0.3)'
                }}>
                    {activeTournament.name}
                </h1>
                <p style={{
                    fontSize: '10px',
                    opacity: 0.5,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    margin: 0,
                    fontWeight: 400,
                    color: '#3b82f6'
                }}>
                    {t.liveStandings}
                </p>
            </div>

            {/* 50/50 Split */}
            <div style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '16px',
                overflow: 'hidden'
            }}>
                {/* Left: Team Standings */}
                <div style={{
                    borderRadius: '16px',
                    backgroundColor: 'rgba(255, 255, 255, 0.04)',
                    backdropFilter: 'blur(20px)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                }}>
                    <div style={{
                        padding: '10px 14px',
                        background: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
                        color: 'white',
                        flexShrink: 0
                    }}>
                        <h2 style={{ fontSize: '12px', fontWeight: '400', margin: 0, letterSpacing: '0.05em' }}>{t.teamStandings}</h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto' }}>
                        <table style={{
                            width: '100%',
                            borderCollapse: 'collapse',
                            fontSize: '11px',
                            color: '#e2e8f0'
                        }}>
                            <thead style={{ position: 'sticky', top: 0, background: '#0d0d14', zIndex: 1 }}>
                                <tr>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>#</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.team}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.pts}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.wins}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.draws}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.losses}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.tbDesk}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.tbBlack}</th>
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
                                                borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                                                backgroundColor: rank <= 3 ? `rgba(37, 99, 235, ${0.12 - rank * 0.03})` : 'transparent'
                                            }}
                                        >
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '500', fontSize: '13px', color: rank <= 3 ? '#3b82f6' : '#94a3b8' }}>
                                                {rank}
                                            </td>
                                            <td style={{ padding: '10px 8px' }}>
                                                <div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                        <div style={{
                                                            padding: '2px 6px',
                                                            borderRadius: '100px',
                                                            background: rank <= 3 ? '#2563eb' : 'rgba(255,255,255,0.06)',
                                                            color: 'white',
                                                            fontWeight: '400',
                                                            fontSize: '10px'
                                                        }}>
                                                            {team.code}
                                                        </div>
                                                    </div>
                                                    <div style={{ fontSize: '9px', color: '#94a3b8', marginTop: '2px', lineHeight: '1.2' }}>
                                                        {team.name}
                                                    </div>
                                                </div>
                                            </td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '700', fontSize: '13px', color: '#2563eb' }}>{s.points}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '500', fontSize: '11px', color: '#4ade80' }}>{s.matchWins}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '500', fontSize: '11px', color: '#94a3b8' }}>{s.matchDraws}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '500', fontSize: '11px', color: '#f87171' }}>{s.matchLosses}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '500', fontSize: '10px', color: '#94a3b8' }}>{s.tbDesk.toFixed(1)}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '500', fontSize: '10px', color: '#94a3b8' }}>{s.tbBlack.toFixed(1)}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Right: Current Round Matches */}
                <div style={{
                    borderRadius: '16px',
                    backgroundColor: 'rgba(255, 255, 255, 0.04)',
                    backdropFilter: 'blur(20px)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                }}>
                    <div style={{
                        padding: '10px 14px',
                        background: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
                        color: 'white',
                        flexShrink: 0
                    }}>
                        <h2 style={{ fontSize: '12px', fontWeight: '400', margin: 0, letterSpacing: '0.05em' }}>
                            {t.round} {activeRoundIndex + 1}
                        </h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto', padding: '12px' }}>
                        {currentRound && (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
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
                                                    background: '#161622',
                                                    borderRadius: '8px',
                                                    padding: '10px 12px',
                                                    opacity: 0.6,
                                                    fontSize: '11px',
                                                    border: '1px solid #1e1b4b'
                                                }}>
                                                    <strong style={{ color: '#06b6d4' }}>{homeTeam.code}</strong> — {t.bye}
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
                                                background: '#161622',
                                                borderRadius: '8px',
                                                overflow: 'hidden',
                                                border: '1px solid #1e1b4b'
                                            }}>
                                                {/* Match Header */}
                                                <div style={{
                                                    padding: '10px 14px',
                                                    background: '#0f172a',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    borderBottom: '1px solid #1e293b'
                                                }}>
                                                    <div style={{ fontWeight: '700', fontSize: '13px', color: '#60a5fa' }}>{homeTeam.code}</div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '0 10px' }}>
                                                        <span style={{ fontSize: '18px', fontWeight: '700', color: '#ffffff' }}>{homeScore}</span>
                                                        <span style={{ fontSize: '14px', color: '#475569' }}>-</span>
                                                        <span style={{ fontSize: '18px', fontWeight: '700', color: '#ffffff' }}>{awayScore}</span>
                                                    </div>
                                                    <div style={{ fontWeight: '700', fontSize: '13px', color: '#60a5fa' }}>{awayTeam.code}</div>
                                                </div>
                                                {/* Games - Home/Away ordering */}
                                                <div style={{ padding: '6px' }}>
                                                    {match.games.map((game, gameIndex) => {
                                                        const whitePlayer = players.find(p => p.id === game.whitePlayerId)
                                                        const blackPlayer = players.find(p => p.id === game.blackPlayerId)

                                                        // Determine home/away players
                                                        const homeIsWhite = whitePlayer?.teamId === match.homeTeamId
                                                        const homePlayer = homeIsWhite ? whitePlayer : blackPlayer
                                                        const awayPlayer = homeIsWhite ? blackPlayer : whitePlayer
                                                        const homeColor = homeIsWhite ? 'white' : 'black'
                                                        const awayColor = homeIsWhite ? 'black' : 'white'

                                                        // Display result from home perspective
                                                        let displayResult = game.result
                                                        if (game.result && !homeIsWhite) {
                                                            if (game.result === '1-0') displayResult = '0-1'
                                                            else if (game.result === '0-1') displayResult = '1-0'
                                                        }

                                                        return (
                                                            <div key={gameIndex} style={{
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'space-between',
                                                                padding: '6px 8px',
                                                                fontSize: '11px',
                                                                borderBottom: gameIndex < match.games.length - 1 ? '1px solid #1e1b4b' : 'none'
                                                            }}>
                                                                <span style={{ color: '#64748B', fontSize: '12px', width: '20px', fontWeight: '600' }}>{game.deskNumber}</span>
                                                                {/* Home Player (left) */}
                                                                <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                                    <div style={{
                                                                        width: '10px',
                                                                        height: '10px',
                                                                        borderRadius: '50%',
                                                                        background: homeColor === 'white' ? '#FFFFFF' : '#000000',
                                                                        border: homeColor === 'white' ? '2px solid #aaa' : '2px solid #000',
                                                                        flexShrink: 0
                                                                    }} />
                                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                                                                        <span style={{ fontWeight: '500', fontSize: '10px', color: '#e2e8f0', lineHeight: '1.2' }}>{homePlayer?.name || '—'}</span>
                                                                        <span style={{ fontWeight: '500', color: '#06b6d4', fontSize: '7px', lineHeight: '1' }}>{homeTeam.code}</span>
                                                                    </div>
                                                                </div>
                                                                {/* Result */}
                                                                <span style={{
                                                                    padding: '2px 8px',
                                                                    background: game.result ? '#1e293b' : '#0f172a',
                                                                    color: game.result ? '#34d399' : '#64748B',
                                                                    borderRadius: '4px',
                                                                    fontWeight: '600',
                                                                    fontSize: '10px',
                                                                    minWidth: '40px',
                                                                    textAlign: 'center',
                                                                    border: game.result ? '1px solid rgba(52, 211, 153, 0.2)' : '1px solid #1e1b4b'
                                                                }}>
                                                                    {displayResult === '0.5-0.5' ? '½-½' : displayResult || '—'}
                                                                </span>
                                                                {/* Away Player (right) */}
                                                                <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right', color: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', alignItems: 'flex-end' }}>
                                                                        <span style={{ fontWeight: '500', fontSize: '10px', color: '#e2e8f0', lineHeight: '1.2' }}>{awayPlayer?.name || '—'}</span>
                                                                        <span style={{ fontWeight: '500', color: '#06b6d4', fontSize: '7px', lineHeight: '1' }}>{awayTeam.code}</span>
                                                                    </div>
                                                                    <div style={{
                                                                        width: '10px',
                                                                        height: '10px',
                                                                        borderRadius: '50%',
                                                                        background: awayColor === 'white' ? '#FFFFFF' : '#000000',
                                                                        border: awayColor === 'white' ? '2px solid #aaa' : '2px solid #000',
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
                marginTop: '12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                color: '#64748B',
                fontSize: '10px',
                flexShrink: 0,
                borderTop: '1px solid #1e1b4b',
                paddingTop: '8px'
            }}>
                <span style={{ color: '#94a3b8' }}>{activeTournament.venue} • {activeTournament.date}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#60a5fa' }}>
                    <RefreshCw size={10} />
                    {lastUpdated.toLocaleTimeString()}
                </span>
            </div>
        </div>
    )
}
