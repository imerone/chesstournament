import { useNavigate } from 'react-router-dom'
import { Calendar, Users, Trophy, TrendingUp, Play, FileText } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'

export default function TournamentDashboard() {
    const t = getCurrentTranslations()
    const navigate = useNavigate()
    const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
    const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
    const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)

    if (!activeTournament) {
        return (
            <div className="empty-state">
                <Trophy size={80} className="empty-state-icon" />
                <h3 style={{ fontSize: '24px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '12px' }}>
                    No Active Tournament
                </h3>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
                    Please select or create a tournament to continue.
                </p>
                <button className="btn btn-primary btn-lg" onClick={() => navigate('/tournaments')}>
                    <Trophy size={20} />
                    View Tournaments
                </button>
            </div>
        )
    }

    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const totalRounds = activeTournament.rounds.length
    const completedRounds = activeTournament.rounds.filter(r => r.isLocked).length

    return (
        <div className="animate-in fade-in duration-500 flex flex-col gap-md" style={{ maxHeight: 'calc(100vh - 120px)' }}>
            {/* Compact Header */}
            <div className="card" style={{ padding: '16px 24px', background: 'var(--color-background-secondary)' }}>
                <div className="flex justify-between items-center">
                    <div className="flex items-center gap-md">
                        <div style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '10px',
                            background: 'var(--color-primary-subtle)',
                            color: 'var(--color-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}>
                            <Trophy size={20} />
                        </div>
                        <div>
                            <h1 style={{ fontSize: '20px', fontWeight: '800', color: 'var(--color-text-primary)', margin: 0, letterSpacing: '-0.02em' }}>
                                {activeTournament.name}
                            </h1>
                            <p className="text-xs text-tertiary m-0 flex items-center gap-xs">
                                <Calendar size={12} /> {activeTournament.date} • {activeTournament.venue}
                            </p>
                        </div>
                    </div>
                    <div className="text-right">
                        <p className="text-xs text-tertiary m-0 font-medium uppercase letter-spacing-wider">Chief Arbiter</p>
                        <p className="text-sm font-bold text-primary m-0">{activeTournament.arbiter}</p>
                    </div>
                </div>
            </div>

            {/* Stats Quickbar */}
            <div className="grid grid-cols-4 gap-md">
                {[
                    { label: t.nav.teams, value: teams.length, icon: Users, color: 'var(--color-info)' },
                    { label: t.nav.players, value: players.length, icon: Users, color: 'var(--color-success)' },
                    { label: t.nav.rounds, value: totalRounds, icon: Calendar, color: 'var(--color-primary)' },
                    { label: 'Progress', value: `${totalRounds > 0 ? Math.round((completedRounds / totalRounds) * 100) : 0}%`, icon: TrendingUp, color: 'var(--color-warning)' }
                ].map((stat, i) => (
                    <div key={i} className="card flex items-center gap-md" style={{ padding: '12px 20px' }}>
                        <div style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '8px',
                            backgroundColor: `${stat.color}15`,
                            color: stat.color,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}>
                            <stat.icon size={16} />
                        </div>
                        <div>
                            <p className="text-xs text-tertiary m-0 font-semibold">{stat.label}</p>
                            <p className="text-lg font-bold text-primary m-0">{stat.value}</p>
                        </div>
                    </div>
                ))}
            </div>

            {/* Main Command Center Grid */}
            <div className="grid grid-cols-12 gap-md flex-1 overflow-hidden" style={{ minHeight: 0 }}>
                {/* Actions - Left Col */}
                <div className="col-span-12 lg:col-span-7 flex flex-col gap-md">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-md flex-1">
                        <ActionCard
                            title={t.nav.rounds}
                            description="Manage pairings & results"
                            icon={Calendar}
                            color="#3B82F6"
                            onClick={() => navigate('/tournament/rounds')}
                            subText={`${completedRounds}/${totalRounds} ${t.reports.completed}`}
                        />
                        <ActionCard
                            title={t.nav.standings}
                            description="Current rankings & stats"
                            icon={TrendingUp}
                            color="#10B981"
                            onClick={() => navigate('/tournament/standings')}
                            subText={`${teams.length} ${t.nav.teams}`}
                        />
                        <ActionCard
                            title={t.nav.reports}
                            description="PDF & Data Export"
                            icon={FileText}
                            color="#F59E0B"
                            onClick={() => navigate('/tournament/reports')}
                            subText="Ready for print"
                        />
                        <div className="card flex flex-col justify-center items-center gap-xs border-dashed border-2 opacity-60 hover:opacity-100 transition-opacity cursor-pointer">
                            <Users size={24} className="text-tertiary" />
                            <p className="text-xs font-bold text-tertiary">Quick Settings</p>
                        </div>
                    </div>
                </div>

                {/* Details - Right Col */}
                <div className="col-span-12 lg:col-span-5 flex flex-col gap-md overflow-hidden">
                    <div className="card flex-1 flex flex-col overflow-hidden" style={{ padding: '20px' }}>
                        <h3 className="m-0 text-sm font-bold uppercase letter-spacing-wider text-secondary mb-md flex items-center gap-xs">
                            <Users size={16} /> {t.nav.teams} Overview
                        </h3>
                        <div className="flex-1 overflow-y-auto pr-xs custom-scrollbar">
                            <div className="grid grid-cols-1 gap-xs">
                                {teams.map((team) => (
                                    <div
                                        key={team.id}
                                        className="flex items-center justify-between p-sm rounded-lg hover:bg-tertiary transition-colors"
                                        style={{ backgroundColor: 'var(--color-background-tertiary)' }}
                                    >
                                        <div className="flex items-center gap-sm">
                                            <div style={{
                                                width: '24px',
                                                height: '24px',
                                                borderRadius: '4px',
                                                background: 'var(--color-primary)',
                                                color: 'white',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontSize: '10px',
                                                fontWeight: '800'
                                            }}>
                                                {team.code}
                                            </div>
                                            <span className="text-sm font-bold text-primary">{team.name}</span>
                                        </div>
                                        <span className="text-xs text-muted pr-xs">#{players.filter(p => p.teamId === team.id).length} players</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

function ActionCard({ title, description, icon: Icon, color, onClick, subText }: any) {
    return (
        <div
            className="card cursor-pointer group hover:border-primary transition-all duration-300"
            onClick={onClick}
            style={{ padding: '20px' }}
        >
            <div className="flex items-start justify-between mb-sm">
                <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    background: `${color}10`,
                    color: color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.3s ease'
                }} className="group-hover:scale-110">
                    <Icon size={20} />
                </div>
                <Play size={14} className="text-tertiary group-hover:text-primary transition-colors translate-x-1" />
            </div>
            <h3 className="m-0 text-md font-bold text-primary">{title}</h3>
            <p className="text-xs text-tertiary mt-xs mb-md line-clamp-1">{description}</p>
            <div className="pt-sm border-t border-light flex justify-between items-center">
                <span className="text-xs font-bold text-secondary">{subText}</span>
            </div>
        </div>
    )
}
