import { Link } from 'react-router-dom'
import { Trophy, Users, UserCircle, Plus, TrendingUp, Calendar } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'

export default function GlobalHomePage() {
    const t = getCurrentTranslations()
    const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
    const workspaces = useWorkspaceStore((state) => state.workspaces)
    const globalTeams = useWorkspaceStore((state) => state.globalTeams)
    const globalPlayers = useWorkspaceStore((state) => state.globalPlayers)

    if (activeTournament) {
        return (
            <div className="empty-state animate-fade-in">
                <Trophy size={80} className="empty-state-icon" />
                <h3 style={{ fontSize: '24px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '12px' }}>
                    Active Tournament Session
                </h3>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
                    You're currently managing: {activeTournament.name}
                </p>
                <Link to="/tournament/dashboard" className="btn btn-primary btn-lg">
                    <TrendingUp size={20} />
                    Go to Dashboard
                </Link>
            </div>
        )
    }

    return (
        <div className="animate-fade-in">
            {/* Hero Section - Bento Style */}
            <div
                className="card mb-xl"
                style={{
                    background: 'linear-gradient(135deg, var(--bg-surface) 0%, var(--bg-elevated) 100%)',
                    padding: '60px 48px',
                    textAlign: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                    borderRadius: '24px'
                }}
            >
                {/* Background Trophy Watermark */}
                <div style={{
                    position: 'absolute',
                    top: '-80px',
                    right: '-80px',
                    opacity: 0.03,
                    transform: 'rotate(15deg)',
                    pointerEvents: 'none'
                }}>
                    <Trophy size={400} />
                </div>

                <div style={{ position: 'relative', zIndex: 1 }}>
                    <div
                        className="stat-card-icon"
                        style={{
                            width: '80px',
                            height: '80px',
                            margin: '0 auto 24px',
                            borderRadius: '24px'
                        }}
                    >
                        <Trophy size={40} />
                    </div>

                    <h1 style={{
                        fontSize: '40px',
                        fontWeight: '900',
                        color: 'var(--text-primary)',
                        marginBottom: '12px',
                        letterSpacing: '-0.03em'
                    }}>
                        {t.app.name}
                    </h1>

                    <p style={{
                        fontSize: '18px',
                        color: 'var(--text-secondary)',
                        marginBottom: '40px',
                        maxWidth: '600px',
                        margin: '0 auto 40px'
                    }}>
                        Professional Team Round-Robin Tournament Manager
                    </p>

                    <div className="flex justify-center gap-md">
                        <Link to="/tournaments" className="btn btn-primary btn-lg">
                            <Plus size={20} />
                            {workspaces.length === 0 ? t.tournament.create : 'View Tournaments'}
                        </Link>
                        {workspaces.length === 0 && (
                            <Link to="/teams" className="btn btn-secondary btn-lg">
                                <Users size={20} />
                                Setup Teams First
                            </Link>
                        )}
                    </div>
                </div>
            </div>

            {/* Stats Grid - Bento Layout */}
            <div className="grid grid-cols-3 gap-lg mb-xl">
                {/* Tournaments Card */}
                <div className="stat-card stagger-1 animate-fade-in">
                    <div className="stat-card-icon">
                        <Trophy size={32} />
                    </div>
                    <div className="stat-card-value">{workspaces.length}</div>
                    <div className="stat-card-label">{t.nav.tournaments}</div>
                    <Link
                        to="/tournaments"
                        className="btn btn-sm btn-ghost mt-md"
                        style={{ marginTop: '20px' }}
                    >
                        Manage
                    </Link>
                </div>

                {/* Teams Card */}
                <div className="stat-card stagger-2 animate-fade-in">
                    <div
                        className="stat-card-icon"
                        style={{
                            background: 'linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)',
                            boxShadow: '0 4px 20px rgba(59, 130, 246, 0.3)'
                        }}
                    >
                        <Users size={32} />
                    </div>
                    <div className="stat-card-value">{globalTeams.length}</div>
                    <div className="stat-card-label">{t.nav.teams}</div>
                    <Link
                        to="/teams"
                        className="btn btn-sm btn-ghost mt-md"
                        style={{ marginTop: '20px' }}
                    >
                        View Teams
                    </Link>
                </div>

                {/* Players Card */}
                <div className="stat-card stagger-3 animate-fade-in">
                    <div
                        className="stat-card-icon"
                        style={{
                            background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                            boxShadow: '0 4px 20px rgba(16, 185, 129, 0.3)'
                        }}
                    >
                        <UserCircle size={32} />
                    </div>
                    <div className="stat-card-value">{globalPlayers.length}</div>
                    <div className="stat-card-label">{t.nav.players}</div>
                    <Link
                        to="/players"
                        className="btn btn-sm btn-ghost mt-md"
                        style={{ marginTop: '20px' }}
                    >
                        View Roster
                    </Link>
                </div>
            </div>

            {/* Quick Start Guide - Bento Card */}
            <div className="grid grid-cols-2 gap-lg">
                <div className="card" style={{ background: 'linear-gradient(to right, var(--bg-surface), var(--bg-elevated))' }}>
                    <div className="flex items-center gap-sm mb-md">
                        <div style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '12px',
                            background: 'var(--brand-red-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--brand-red)'
                        }}>
                            <Calendar size={20} />
                        </div>
                        <h4 className="font-bold text-lg text-primary">Quick Start Guide</h4>
                    </div>
                    <ul style={{
                        paddingLeft: '20px',
                        lineHeight: '2',
                        color: 'var(--text-secondary)',
                        fontSize: '15px'
                    }}>
                        <li>Create <strong style={{ color: 'var(--text-primary)' }}>Teams</strong> and add <strong style={{ color: 'var(--text-primary)' }}>Players</strong> first</li>
                        <li>Create a new <strong style={{ color: 'var(--text-primary)' }}>Tournament</strong> and select participating teams</li>
                        <li>Enter the tournament to generate pairings and manage rounds</li>
                    </ul>
                </div>

                {/* Recent Activity Placeholder */}
                <div className="card">
                    <h4 className="font-bold text-lg text-primary mb-md">Recent Activity</h4>
                    {workspaces.length === 0 ? (
                        <p className="text-secondary text-sm" style={{ fontStyle: 'italic' }}>
                            No recent tournaments. Create your first tournament to get started!
                        </p>
                    ) : (
                        <div className="space-y-sm">
                            {workspaces.slice(0, 3).map((ws) => (
                                <div
                                    key={ws.tournament.id}
                                    className="flex items-center justify-between p-sm rounded-md"
                                    style={{ backgroundColor: 'var(--bg-elevated)' }}
                                >
                                    <div>
                                        <div className="font-semibold text-sm text-primary">{ws.tournament.name}</div>
                                        <div className="text-xs text-tertiary">{ws.tournament.date}</div>
                                    </div>
                                    <Link
                                        to="/tournaments"
                                        className="btn btn-sm btn-ghost"
                                    >
                                        View
                                    </Link>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
