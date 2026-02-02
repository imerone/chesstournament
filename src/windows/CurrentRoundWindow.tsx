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

    // Poll for updates from db.json every 2 seconds
    useEffect(() => {
        const interval = setInterval(() => {
            initialize() // Reload from db.json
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
                background: '#F8FAFC',
                color: '#64748B',
                fontSize: '14px'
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
            background: '#F8FAFC',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
        }}>
            {/* Header */}
            <div style={{
                padding: '10px 16px',
                background: '#DC2626',
                color: 'white',
                flexShrink: 0,
                boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
            }}>
                <h1 style={{ fontSize: '16px', fontWeight: '700', margin: 0, letterSpacing: '0.05em' }}>
                    {tournament.name}
                </h1>
            </div>

            {/* Content: 50/50 split */}
            <div style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                padding: '12px',
                overflow: 'hidden'
            }}>
                {/* Left: Player Standings */}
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
                            {t.playerStandings}
                        </h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto' }}>
                        <table style={{
                            width: '100%',
                            fontSize: '9px',
                            borderCollapse: 'collapse'
                        }}>
                            <thead style={{ position: 'sticky', top: 0, background: '#F1F5F9' }}>
                                <tr>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>#</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.player}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.team}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.desk}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.pts}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.wins}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.draws}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.losses}</th>
                                    <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: '#64748B' }}>{t.tbBlack}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {playerStandings.map((s, i) => {
                                    const team = communities.find(t => t.id === s.teamId)
                                    return (
                                        <tr
                                            key={s.playerId}
                                            style={{
                                                borderTop: '1px solid #E2E8F0',
                                                background: i < 3 ? `rgba(220, 38, 38, ${0.08 - i * 0.02})` : 'transparent'
                                            }}
                                        >
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '700', fontSize: '11px', color: i < 3 ? '#DC2626' : '#64748B' }}>
                                                {s.rank}
                                            </td>
                                            <td style={{ padding: '8px', fontWeight: '500', fontSize: '10px', color: '#1E293B' }}>{s.playerName}</td>
                                            <td style={{ padding: '8px' }}>
                                                <span style={{
                                                    background: '#FEE2E2',
                                                    color: '#DC2626',
                                                    padding: '2px 6px',
                                                    borderRadius: '4px',
                                                    fontWeight: '700',
                                                    fontSize: '8px'
                                                }}>
                                                    {team?.code}
                                                </span>
                                            </td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontSize: '10px', color: '#64748B' }}>{s.deskNumber}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontWeight: '700', fontSize: '11px', color: '#DC2626' }}>{s.totalPoints}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontSize: '10px', color: '#16A34A' }}>{s.won}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontSize: '10px', color: '#64748B' }}>{s.drawn}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontSize: '10px', color: '#EF4444' }}>{s.lost}</td>
                                            <td style={{ padding: '8px', textAlign: 'center', fontSize: '9px', color: '#64748B' }}>{s.tbBlack.toFixed(1)}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Right: Desk Standings */}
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
                            {t.deskStandings}
                        </h2>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto', padding: '8px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            {deskStandings.map((desk, deskIndex) => {
                                // Different colors for each desk
                                const colors = [
                                    { bg: '#FEE2E2', border: '#FECACA', text: '#DC2626' }, // Red
                                    { bg: '#DBEAFE', border: '#BFDBFE', text: '#2563EB' }, // Blue
                                    { bg: '#D1FAE5', border: '#A7F3D0', text: '#059669' }, // Green
                                    { bg: '#FEF3C7', border: '#FDE68A', text: '#D97706' }, // Yellow
                                    { bg: '#E9D5FF', border: '#D8B4FE', text: '#9333EA' }, // Purple
                                    { bg: '#FBCFE8', border: '#F9A8D4', text: '#DB2777' }, // Pink
                                    { bg: '#FFEDD5', border: '#FED7AA', text: '#EA580C' }, // Orange
                                    { bg: '#E0E7FF', border: '#C7D2FE', text: '#4F46E5' }, // Indigo
                                ]
                                const color = colors[deskIndex % colors.length]

                                return (
                                    <div key={desk.deskNumber} style={{
                                        background: '#F8FAFC',
                                        borderRadius: '6px',
                                        overflow: 'hidden',
                                        border: '1px solid #E2E8F0',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        maxHeight: '320px'
                                    }}>
                                        <div style={{ padding: '6px 8px', background: color.bg, borderBottom: `1px solid ${color.border}`, flexShrink: 0 }}>
                                            <h3 style={{ fontWeight: '700', fontSize: '11px', color: color.text, margin: 0 }}>{t.deskLabel} {desk.deskNumber}</h3>
                                        </div>
                                        <div style={{ overflow: 'auto', flex: 1 }}>
                                            <table style={{ width: '100%', fontSize: '9px' }}>
                                                <thead style={{ position: 'sticky', top: 0, background: '#F1F5F9' }}>
                                                    <tr>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', width: '24px', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>#</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'left', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>{t.player}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'left', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>{t.team}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>{t.pts}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>{t.wins}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>{t.draws}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>{t.losses}</th>
                                                        <th style={{ padding: '4px 6px', textAlign: 'center', fontWeight: '600', fontSize: '8px', textTransform: 'uppercase', color: '#64748B' }}>{t.tbBlack}</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {desk.standings.map((s, i) => {
                                                        const team = communities.find(t => t.id === s.teamId)
                                                        return (
                                                            <tr
                                                                key={s.playerId}
                                                                style={{
                                                                    borderTop: '1px solid #E2E8F0',
                                                                    background: i === 0 ? `${color.bg}40` : 'transparent'
                                                                }}
                                                            >
                                                                <td style={{ padding: '6px', textAlign: 'center', fontWeight: '700', fontSize: '9px', color: i === 0 ? color.text : '#64748B' }}>
                                                                    {s.deskRank}
                                                                </td>
                                                                <td style={{ padding: '6px', fontWeight: '500', fontSize: '9px', color: '#1E293B' }}>{s.playerName}</td>
                                                                <td style={{ padding: '6px' }}>
                                                                    <span style={{
                                                                        background: color.bg,
                                                                        color: color.text,
                                                                        padding: '1px 4px',
                                                                        borderRadius: '3px',
                                                                        fontWeight: '700',
                                                                        fontSize: '7px'
                                                                    }}>
                                                                        {team?.code}
                                                                    </span>
                                                                </td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontWeight: '700', fontSize: '9px', color: color.text }}>{s.totalPoints}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#16A34A' }}>{s.won}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#64748B' }}>{s.drawn}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#EF4444' }}>{s.lost}</td>
                                                                <td style={{ padding: '6px', textAlign: 'center', fontSize: '8px', color: '#64748B' }}>{s.tbBlack.toFixed(1)}</td>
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

