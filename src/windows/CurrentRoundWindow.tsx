import { useEffect, useState } from 'react'
import { useWorkspaceStore } from '../stores/workspaceStore'
import { calculateIndividualStandings } from '../lib/standings'

const t = {
    playerStandings: 'ЛИЧНЫЙ ЗАЧЁТ',
    player: 'Игрок',
    team: 'Команда',
    desk: 'Доска',
    pts: 'О',
    wins: 'В',
    draws: 'Н',
    losses: 'П',
    tbBlack: 'ЧО',
    deskStandings: 'ЗАЧЁТ ПО ДОСКАМ',
    deskLabel: 'Доска',
    loading: 'Загрузка...'
}

export default function CurrentRoundWindow() {
    const initialize = useWorkspaceStore((state) => state.initialize)
    const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)
    const [, forceUpdate] = useState(0)

    // Initialize store
    useEffect(() => {
        initialize()
    }, [initialize])

    // Subscribe to store changes for instant updates
    useEffect(() => {
        const unsubscribe = useWorkspaceStore.subscribe(() => {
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
    const tournament = useWorkspaceStore((state) => state.getActiveTournament())

    if (!tournament) {
        return (
            <div style={{
                width: '100vw',
                height: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#0d0d14',
                color: '#ffffff',
                fontSize: '14px',
                fontFamily: "'Geist', 'Inter', sans-serif"
            }}>
                {t.loading}
            </div>
        )
    }

    const communities = getWorkspaceTeams(tournament.id)
    const players = getWorkspacePlayers(tournament.id)

    // Use shared calculation logic
    const playerStandings = calculateIndividualStandings(
        communities,
        players,
        tournament.rounds,
        // @ts-ignore
        tournament.blackHandicapEnabled || false,
        // @ts-ignore
        tournament.blackHandicapValue || 0.1,
        'all' // Show live results
    )

    // Calculate desk standings
    const deskNumbers = [...new Set(players.map(p => p.deskNumber))].sort((a, b) => a - b)
    const deskStandings = deskNumbers.map(deskNumber => {
        const deskPlayers = playerStandings.filter(p => p.deskNumber === deskNumber)
        return {
            deskNumber,
            standings: deskPlayers.map((s, i) => ({ ...s, deskRank: i + 1 }))
        }
    })

    return (
        <div style={{
            width: '100vw',
            height: '100vh',
            backgroundColor: '#0d0d14',
            color: '#ffffff',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            fontFamily: "'Geist', 'Inter', sans-serif"
        }}>
            {/* Header */}
            <div style={{
                padding: '12px 18px',
                background: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
                color: 'white',
                flexShrink: 0,
                boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                display: 'flex',
                alignItems: 'center',
                gap: '10px'
            }}>
                {/* Elegant Mercury Gradient Orbital Ring wrapper for CurrentRoundWindow custom logo */}
                <div style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <div style={{
                    position: 'absolute',
                    top: -1, left: -1, right: -1, bottom: -1,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
                    zIndex: 0,
                    opacity: 0.8
                  }} />
                  <div style={{
                    position: 'absolute',
                    top: 0, left: 0, right: 0, bottom: 0,
                    borderRadius: '50%',
                    background: '#0d0d14',
                    zIndex: 1
                  }} />
                  <img 
                    src="/newlogo.png" 
                    alt="Curius Logo" 
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      zIndex: 2,
                      position: 'relative'
                    }} 
                  />
                  <svg 
                    style={{
                      position: 'absolute',
                      width: '32px',
                      height: '32px',
                      transform: 'rotate(-15deg)',
                      zIndex: 3,
                      pointerEvents: 'none'
                    }} 
                    viewBox="0 0 32 32" 
                    fill="none" 
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <ellipse cx="16" cy="16" rx="14" ry="2.5" stroke="rgba(59, 130, 246, 0.6)" strokeWidth="0.7" />
                  </svg>
                </div>
                <h1 style={{ fontSize: '15px', fontWeight: '300', margin: 0, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  {tournament.name}
                </h1>
            </div>

            {/* Content: 50/50 split */}
            <div style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '16px',
                padding: '16px',
                overflow: 'hidden'
            }}>
                {/* Left: Player Standings */}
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
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                        flexShrink: 0
                    }}>
                        <h2 style={{ fontSize: '12px', fontWeight: '400', margin: 0, letterSpacing: '0.05em', color: '#3b82f6' }}>
                            {t.playerStandings}
                        </h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto' }}>
                        <table style={{
                            width: '100%',
                            fontSize: '9px',
                            borderCollapse: 'collapse',
                            color: '#e2e8f0'
                        }}>
                            <thead style={{ position: 'sticky', top: 0, background: '#0d0d14', zIndex: 1 }}>
                                <tr>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>#</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.player}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.team}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.desk}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.pts}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.wins}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.draws}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.losses}</th>
                                    <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '400', fontSize: '9px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>{t.tbBlack}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {playerStandings.map((s, i) => {
                                    const team = communities.find(t => t.id === s.teamId)
                                    return (
                                        <tr
                                            key={s.playerId}
                                            style={{
                                                borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                                                background: i < 3 ? `rgba(37, 99, 235, ${0.1 - i * 0.02})` : 'transparent'
                                            }}
                                        >
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '500', fontSize: '11px', color: i < 3 ? '#3b82f6' : '#94a3b8' }}>
                                                {s.rank}
                                            </td>
                                            <td style={{ padding: '10px 8px', fontWeight: '400', fontSize: '10px', color: '#ffffff' }}>{s.playerName}</td>
                                            <td style={{ padding: '10px 8px' }}>
                                                <span style={{
                                                    background: 'rgba(37, 99, 235, 0.08)',
                                                    border: '1px solid rgba(37, 99, 235, 0.15)',
                                                    color: '#2563eb',
                                                    padding: '2px 6px',
                                                    borderRadius: '100px',
                                                    fontWeight: '400',
                                                    fontSize: '8px'
                                                }}>
                                                    {team?.code}
                                                </span>
                                            </td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontSize: '10px', color: '#94a3b8' }}>{s.deskNumber}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontWeight: '700', fontSize: '11px', color: '#06b6d4' }}>{s.totalPoints}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontSize: '10px', color: '#34d399' }}>{s.won}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontSize: '10px', color: '#94a3b8' }}>{s.drawn}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontSize: '10px', color: '#f87171' }}>{s.lost}</td>
                                            <td style={{ padding: '10px 8px', textAlign: 'center', fontSize: '9px', color: '#94a3b8' }}>{s.tbBlack.toFixed(1)}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Right: Desk Standings */}
                <div style={{
                    borderRadius: '12px',
                    backgroundColor: '#12121a',
                    border: '1px solid #1e1b4b',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 4px 20px rgba(0,0,0,0.3)'
                }}>
                    <div style={{
                        padding: '10px 14px',
                        background: '#161622',
                        borderBottom: '1px solid #1e1b4b',
                        flexShrink: 0
                    }}>
                        <h2 style={{ fontSize: '12px', fontWeight: '600', margin: 0, letterSpacing: '0.05em', color: '#60a5fa' }}>
                            {t.deskStandings}
                        </h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto', padding: '12px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            {deskStandings.map((desk, deskIndex) => {
                                // Premium colors for each desk
                                const colors = [
                                    { bg: '#102a43', border: '#2563eb', text: '#60a5fa' }, // Blue
                                    { bg: '#102a43', border: '#06b6d4', text: '#06b6d4' }, // Cyan
                                    { bg: '#063737', border: '#10b981', text: '#34d399' }, // Emerald
                                    { bg: '#2f1537', border: '#d946ef', text: '#f472b6' }, // Fuchsia
                                    { bg: '#2d3748', border: '#a0aec0', text: '#cbd5e0' }, // Slate
                                ]
                                const color = colors[deskIndex % colors.length]

                                return (
                                    <div key={desk.deskNumber} style={{
                                        background: '#161622',
                                        borderRadius: '8px',
                                        overflow: 'hidden',
                                        border: '1px solid #1e1b4b',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        maxHeight: '320px'
                                    }}>
                                        <div style={{ padding: '6px 10px', background: color.bg, borderBottom: `1px solid ${color.border}`, flexShrink: 0 }}>
                                            <h3 style={{ fontWeight: '700', fontSize: '11px', color: color.text, margin: 0 }}>{t.deskLabel} {desk.deskNumber}</h3>
                                        </div>
                                        <div style={{ overflow: 'auto', flex: 1 }}>
                                            <table style={{ width: '100%', fontSize: '9px', color: '#cbd5e0' }}>
                                                <thead style={{ position: 'sticky', top: 0, background: '#1c1b2e' }}>
                                                    <tr>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', width: '24px', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>#</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'left', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>{t.player}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'left', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>{t.team}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>{t.pts}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>{t.wins}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>{t.draws}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>{t.losses}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#94a3b8' }}>{t.tbBlack}</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {desk.standings.map((s, i) => {
                                                        const team = communities.find(t => t.id === s.teamId)
                                                        return (
                                                            <tr
                                                                key={s.playerId}
                                                                style={{
                                                                    borderTop: '1px solid #1e1b4b',
                                                                    background: i === 0 ? `${color.bg}60` : 'transparent'
                                                                }}
                                                            >
                                                                <td style={{ padding: '6px', textAlign: 'center', fontWeight: '700', fontSize: '9px', color: i === 0 ? color.text : '#94a3b8' }}>
                                                                    {s.deskRank}
                                                                </td>
                                                                <td style={{ padding: '6px', fontWeight: '500', fontSize: '9px', color: '#ffffff' }}>{s.playerName}</td>
                                                                <td style={{ padding: '6px' }}>
                                                                    <span style={{
                                                                        background: 'rgba(6, 182, 212, 0.1)',
                                                                        border: '1px solid rgba(6, 182, 212, 0.2)',
                                                                        color: '#06b6d4',
                                                                        padding: '1px 4px',
                                                                        borderRadius: '3px',
                                                                        fontWeight: '700',
                                                                        fontSize: '7px'
                                                                    }}>
                                                                        {team?.code}
                                                                    </span>
                                                                </td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontWeight: '700', fontSize: '9px', color: color.text }}>{s.totalPoints}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#34d399' }}>{s.won}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#94a3b8' }}>{s.drawn}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#f87171' }}>{s.lost}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#94a3b8' }}>{s.tbBlack.toFixed(1)}</td>
                                                            </tr>
                                                        )
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
