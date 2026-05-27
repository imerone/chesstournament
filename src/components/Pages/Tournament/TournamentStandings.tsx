import { useState } from 'react'
import { Trophy, Users, User } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import { calculateTeamStandings, calculateIndividualStandings, calculateDeskStandings, calculateSwissTeamStandings, calculateKnockoutStandings } from '../../../lib/standings'

type TabType = 'teams' | 'players' | 'desks'

export default function TournamentStandings() {
    const t = getCurrentTranslations()
    const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)

    const [activeTab, setActiveTab] = useState<TabType>('teams')

    if (!activeTournament) {
        return (
            <div className="empty-state">
                <Trophy size={48} className="text-tertiary mb-md" />
                <h3>No Active Tournament</h3>
                <p>Please select a tournament first.</p>
            </div>
        )
    }

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const rounds = activeTournament.rounds

    // Use format-specific standings calculation
    const teamStandings = (() => {
        if (activeTournament.format === 'swiss') {
            return calculateSwissTeamStandings(activeTournament, teams, players, 'all')
        } else if (activeTournament.format === 'knockout') {
            return calculateKnockoutStandings(activeTournament, teams, players, 'all')
        } else {
            return calculateTeamStandings(teams, players, rounds, activeTournament.rankingMode, 'all')
        }
    })()
    const playerStandings = calculateIndividualStandings(
        teams,
        players,
        rounds,
        // @ts-ignore
        activeTournament.blackHandicapEnabled || false,
        // @ts-ignore
        activeTournament.blackHandicapValue || 0.1,
        'all'
    )
    const deskStandings = calculateDeskStandings(
        teams,
        players,
        rounds,
        // @ts-ignore
        activeTournament.blackHandicapEnabled || false,
        // @ts-ignore
        activeTournament.blackHandicapValue || 0.1,
        'all'
    )



    return (
        <div className="animate-fade-in">
            {/* Header */}
            <div className="mb-lg">
                <h2 className="text-xl font-bold text-primary">{t.nav.standings}</h2>
                <p className="text-sm text-tertiary">{t.common.tournamentRankings}</p>
            </div>

            {/* Tabs */}
            <div className="flex gap-xs mb-lg p-xs" style={{
                background: 'var(--bg-elevated)',
                borderRadius: '10px',
                border: '1px solid var(--border-light)',
                width: 'fit-content'
            }}>
                <button
                    className={`btn ${activeTab === 'teams' ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setActiveTab('teams')}
                    style={{ gap: '6px' }}
                >
                    <Trophy size={16} />
                    {t.common.teamsTab}
                </button>
                <button
                    className={`btn ${activeTab === 'players' ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setActiveTab('players')}
                    style={{ gap: '6px' }}
                >
                    <User size={16} />
                    {t.common.playersTab}
                </button>
                <button
                    className={`btn ${activeTab === 'desks' ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setActiveTab('desks')}
                    style={{ gap: '6px' }}
                >
                    <Users size={16} />
                    {t.common.desksTab}
                </button>
            </div>

            {/* Teams Table */}
            {activeTab === 'teams' && (
                <div className="card" style={{ padding: 0 }}>
                    {teamStandings.length === 0 ? (
                        <div className="p-xl text-center text-tertiary">
                            {t.common.noStandingsData}
                        </div>
                    ) : (
                        <table className="w-full" style={{ fontSize: '14px' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-elevated)' }}>
                                    <th style={{ padding: '12px', textAlign: 'center', width: '50px', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.rank}</th>
                                    <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.team}</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.matchPointsShort}</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.won}</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.drawn}</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.lost}</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.boardPointsShort}</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.sonnebornBergerShort}</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>{t.standings.buchholzShort}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {teamStandings.map((s, idx) => (
                                    <tr key={s.teamId} style={{ borderTop: '1px solid var(--border-light)' }}>
                                        <td style={{ padding: '12px', textAlign: 'center', fontWeight: '700', color: 'var(--text-primary)' }}>{idx + 1}</td>
                                        <td style={{ padding: '12px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <div style={{
                                                    width: '8px',
                                                    height: '8px',
                                                    borderRadius: '50%',
                                                    background: idx === 0 ? 'var(--primary)' : idx === 1 ? 'var(--success)' : idx === 2 ? 'var(--warning)' : 'var(--text-tertiary)'
                                                }} />
                                                <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{s.teamName}</span>
                                            </div>
                                        </td>
                                        <td style={{ padding: '12px', textAlign: 'center', fontWeight: '700', color: 'var(--text-primary)' }}>{s.points}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--success)' }}>{s.matchWins}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-secondary)' }}>{s.matchDraws}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--error)' }}>{s.matchLosses}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>{s.tbDesk.toFixed(2)}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>{s.tbBlack.toFixed(2)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* Players Table */}
            {activeTab === 'players' && (
                <div className="card" style={{ padding: 0 }}>
                    {playerStandings.length === 0 ? (
                        <div className="p-xl text-center text-tertiary">
                            No standings data yet.
                        </div>
                    ) : (
                        <table className="w-full" style={{ fontSize: '14px' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-elevated)' }}>
                                    <th style={{ padding: '12px', textAlign: 'center', width: '50px', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>#</th>
                                    <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>Player</th>
                                    <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>Team</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>Desk</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>Pts</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>W</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>D</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>L</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>TB-Desk</th>
                                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>TB-Black</th>
                                </tr>
                            </thead>
                            <tbody>
                                {playerStandings.map((s, i) => (
                                    <tr
                                        key={s.playerId}
                                        style={{
                                            borderTop: '1px solid var(--border-light)',
                                            background: i < 3 ? `rgba(220, 38, 38, ${0.08 - i * 0.02})` : 'transparent'
                                        }}
                                    >
                                        <td style={{ padding: '12px', textAlign: 'center', fontWeight: '700', color: i < 3 ? 'var(--brand-red)' : 'var(--text-tertiary)' }}>
                                            {s.rank}
                                        </td>
                                        <td style={{ padding: '12px', fontWeight: '500', color: 'var(--text-primary)' }}>{s.playerName}</td>
                                        <td style={{ padding: '12px' }}>
                                            <span className="font-bold text-xs" style={{
                                                background: 'var(--brand-red-subtle)',
                                                color: 'var(--brand-red)',
                                                padding: '2px 6px',
                                                borderRadius: '4px'
                                            }}>
                                                {teams.find(t => t.id === s.teamId)?.code || s.teamName}
                                            </span>
                                        </td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>{s.deskNumber}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', fontWeight: '700', color: 'var(--text-primary)' }}>{s.totalPoints}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--success)' }}>{s.won}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-secondary)' }}>{s.drawn}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--error)' }}>{s.lost}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>{s.tbDesk.toFixed(2)}</td>
                                        <td style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)' }}>{s.tbBlack.toFixed(2)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* Desks Tables */}
            {activeTab === 'desks' && (
                <div className="grid grid-cols-2 gap-md">
                    {deskStandings.length === 0 ? (
                        <div className="card p-xl text-center text-tertiary col-span-2">
                            No standings data yet.
                        </div>
                    ) : (
                        deskStandings.map((desk) => (
                            <div key={desk.deskNumber} className="card" style={{ padding: 0 }}>
                                <div className="p-sm" style={{ background: 'var(--bg-elevated)', borderBottom: '1px solid var(--border-light)' }}>
                                    <h3 className="font-bold text-sm text-primary">Desk {desk.deskNumber}</h3>
                                </div>
                                <table className="w-full" style={{ fontSize: '11px' }}>
                                    <thead>
                                        <tr style={{ background: 'var(--bg-page)' }}>
                                            <th style={{ padding: '6px 8px', textAlign: 'center', width: '30px', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>#</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>Player</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'left', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>Team</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>Pts</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>W</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>D</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>L</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>TB-D</th>
                                            <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '600', fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-tertiary)' }}>TB-B</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {desk.standings.map((s, i) => (
                                            <tr
                                                key={s.playerId}
                                                style={{
                                                    borderTop: '1px solid var(--border-light)',
                                                    background: i < 3 ? `rgba(220, 38, 38, ${0.08 - i * 0.02})` : 'transparent'
                                                }}
                                            >
                                                <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '700', color: i < 3 ? 'var(--brand-red)' : 'var(--text-tertiary)', fontSize: '10px' }}>
                                                    {s.rank}
                                                </td>
                                                <td style={{ padding: '6px 8px', fontWeight: '500', color: 'var(--text-primary)', fontSize: '11px' }}>{s.playerName}</td>
                                                <td style={{ padding: '6px 8px' }}>
                                                    <span className="font-bold" style={{
                                                        background: 'var(--brand-red-subtle)',
                                                        color: 'var(--brand-red)',
                                                        padding: '1px 4px',
                                                        borderRadius: '3px',
                                                        fontSize: '9px'
                                                    }}>
                                                        {teams.find(t => t.id === s.teamId)?.code || s.teamName}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: '700', color: 'var(--text-primary)', fontSize: '11px' }}>{s.totalPoints}</td>
                                                <td style={{ padding: '6px 8px', textAlign: 'center', color: 'var(--success)', fontSize: '10px' }}>{s.won}</td>
                                                <td style={{ padding: '6px 8px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '10px' }}>{s.drawn}</td>
                                                <td style={{ padding: '6px 8px', textAlign: 'center', color: 'var(--error)', fontSize: '10px' }}>{s.lost}</td>
                                                <td style={{ padding: '6px 8px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '10px' }}>{s.tbDesk.toFixed(1)}</td>
                                                <td style={{ padding: '6px 8px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '10px' }}>{s.tbBlack.toFixed(1)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ))
                    )}
                </div>
            )}
        </div>
    )
}
