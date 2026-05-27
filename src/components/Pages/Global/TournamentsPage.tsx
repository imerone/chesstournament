import { useState } from 'react'
import {
    Plus, Edit2, Trash2, Trophy, Play, Calendar, MapPin, Users, Award,
    Swords, Shuffle, GitBranch, PenTool, RotateCcw, Shield
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { TournamentInput, TournamentFormat } from '../../../types'
import { getDefaultSwissConfig } from '../../../lib/swiss'

// ============================================================================
// FORMAT METADATA
// ============================================================================

const FORMAT_CARDS: Array<{
    format: TournamentFormat
    icon: React.ElementType
    gradient: string
    accentColor: string
    badge?: string
}> = [
        {
            format: 'round_robin',
            icon: RotateCcw,
            gradient: 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)',
            accentColor: '#3B82F6',
        },
        {
            format: 'swiss',
            icon: Shuffle,
            gradient: 'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)',
            accentColor: '#8B5CF6',
        },
        {
            format: 'knockout',
            icon: GitBranch,
            gradient: 'linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)',
            accentColor: '#EF4444',
            badge: 'NEW',
        },
        {
            format: 'custom',
            icon: PenTool,
            gradient: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
            accentColor: '#F59E0B',
            badge: 'NEW',
        },
    ]

function getFormatLabel(format: TournamentFormat, t: ReturnType<typeof getCurrentTranslations>): string {
    switch (format) {
        case 'round_robin': return t.tournament.formatRoundRobin
        case 'swiss': return t.tournament.formatSwiss
        case 'knockout': return (t.tournament as any).formatKnockout || 'Knockout'
        case 'custom': return (t.tournament as any).formatCustom || 'Custom'
        default: return format
    }
}

function getFormatDisplayBadge(format: TournamentFormat): string {
    switch (format) {
        case 'round_robin': return 'RR'
        case 'swiss': return 'SW'
        case 'knockout': return 'KO'
        case 'custom': return 'CU'
        default: return '??'
    }
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function TournamentsPage() {
    const t = getCurrentTranslations()
    const navigate = useNavigate()
    const workspaces = useWorkspaceStore((state) => state.workspaces)
    const globalTeams = useWorkspaceStore((state) => state.globalTeams)
    const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId)
    const createWorkspace = useWorkspaceStore((state) => state.createWorkspace)
    const enterWorkspace = useWorkspaceStore((state) => state.enterWorkspace)
    const closeWorkspace = useWorkspaceStore((state) => state.closeWorkspace)
    const updateWorkspaceTournament = useWorkspaceStore((state) => state.updateWorkspaceTournament)
    const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)

    const [showModal, setShowModal] = useState(false)
    const [editingId, setEditingId] = useState<string | null>(null)
    const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

    const [form, setForm] = useState<TournamentInput & {
        format: TournamentFormat  // override optional to required
        rrCycles?: 1 | 2
        koDoubleElim?: boolean
        koBracketReset?: boolean
        koSeeding?: 'order' | 'random'
        swissDouble?: boolean
    }>({
        name: '',
        description: '',
        venue: '',
        arbiter: '',
        organization: '',
        date: new Date().toISOString().split('T')[0],
        format: 'round_robin',
        rankingMode: 'points',
        colorMode: 'alternating',
        teamIds: [],
        rrCycles: 1,
        koDoubleElim: false,
        koBracketReset: false,
        koSeeding: 'order',
        swissDouble: false,
    })

    const openModal = (tournamentId?: string) => {
        if (tournamentId) {
            const workspace = workspaces.find((ws) => ws.tournament.id === tournamentId)
            if (workspace) {
                const tournament = workspace.tournament
                setForm({
                    name: tournament.name,
                    description: tournament.description || '',
                    venue: tournament.venue,
                    arbiter: tournament.arbiter,
                    organization: tournament.organization,
                    date: tournament.date,
                    format: tournament.format || 'round_robin',
                    rankingMode: tournament.rankingMode || 'points',
                    colorMode: tournament.colorMode || 'alternating',
                    teamIds: tournament.teamIds,
                    swiss: tournament.swiss,
                    roundRobinConfig: tournament.roundRobinConfig,
                    knockoutConfig: tournament.knockoutConfig,
                    customConfig: tournament.customConfig,
                    rrCycles: tournament.roundRobinConfig?.cycles || 1,
                    koDoubleElim: tournament.knockoutConfig?.doubleElim || false,
                    koBracketReset: tournament.knockoutConfig?.bracketReset || false,
                    koSeeding: tournament.knockoutConfig?.seeding || 'order',
                    swissDouble: tournament.swiss?.double || false,
                })
                setEditingId(tournamentId)
            }
        } else {
            setForm({
                name: '',
                description: '',
                venue: '',
                arbiter: '',
                organization: '',
                date: new Date().toISOString().split('T')[0],
                format: 'round_robin',
                rankingMode: 'points',
                colorMode: 'alternating',
                teamIds: [],
                rrCycles: 1,
                koDoubleElim: false,
                koBracketReset: false,
                koSeeding: 'order',
                swissDouble: false,
            })
            setEditingId(null)
        }
        setShowModal(true)
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()

        // Build format-specific config
        const submitData: TournamentInput = {
            name: form.name,
            description: form.description,
            venue: form.venue,
            arbiter: form.arbiter,
            organization: form.organization,
            date: form.date,
            format: form.format,
            rankingMode: form.rankingMode,
            colorMode: form.colorMode,
            teamIds: form.teamIds,
        }

        if (form.format === 'round_robin') {
            submitData.roundRobinConfig = { cycles: form.rrCycles || 1 }
        } else if (form.format === 'swiss') {
            const config = getDefaultSwissConfig(form.teamIds.length || 4)
            config.double = form.swissDouble || false
            submitData.swiss = config
        } else if (form.format === 'knockout') {
            submitData.knockoutConfig = {
                doubleElim: form.koDoubleElim || false,
                bracketReset: form.koBracketReset || false,
                seeding: form.koSeeding || 'order',
            }
        }
        // custom has no config needed at creation

        if (editingId) {
            updateWorkspaceTournament(editingId, submitData)
        } else {
            const tournamentId = createWorkspace(submitData)
            enterWorkspace(tournamentId)
            navigate('/tournament/dashboard')
        }
        setShowModal(false)
    }

    const handleDelete = (id: string) => {
        closeWorkspace(id)
        setDeleteConfirm(null)
    }

    const handleEnterTournament = (tournamentId: string) => {
        enterWorkspace(tournamentId)
        navigate('/tournament/dashboard')
    }

    const toggleTeamSelection = (teamId: string) => {
        setForm((prev) => ({
            ...prev,
            teamIds: prev.teamIds.includes(teamId)
                ? prev.teamIds.filter((id) => id !== teamId)
                : [...prev.teamIds, teamId],
        }))
    }

    const handleSelectAllTeams = () => {
        if (form.teamIds.length === globalTeams.length) {
            setForm((prev) => ({ ...prev, teamIds: [] }))
        } else {
            setForm((prev) => ({ ...prev, teamIds: globalTeams.map((team) => team.id) }))
        }
    }

    const canProceedFromInfo = form.name.trim() && form.venue.trim() && form.arbiter.trim()
    const canSubmit = form.teamIds.length >= 2

    // ============================================================================
    // RENDER
    // ============================================================================

    return (
        <div className="animate-fade-in">
            {/* Header */}
            <div className="flex justify-between items-center mb-xl">
                <div>
                    <h2 style={{
                        fontSize: '32px',
                        fontWeight: '800',
                        color: 'var(--text-primary)',
                        marginBottom: '8px',
                        letterSpacing: '-0.02em'
                    }}>
                        {t.tournament.title}
                    </h2>
                    <p className="text-secondary" style={{ fontSize: '15px' }}>
                        {(t.common as any).manageSessions || 'Manage your tournament sessions'}
                    </p>
                </div>
                <button className="btn btn-primary btn-lg shadow-brand" onClick={() => openModal()}>
                    <Plus size={20} />
                    {t.tournament.create}
                </button>
            </div>

            {/* Tournaments Grid */}
            {workspaces.length === 0 ? (
                <div className="empty-state">
                    <div style={{
                        width: '120px',
                        height: '120px',
                        margin: '0 auto 24px',
                        background: 'linear-gradient(135deg, var(--brand-red-subtle) 0%, var(--bg-elevated) 100%)',
                        borderRadius: '32px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}>
                        <Trophy size={56} style={{ color: 'var(--brand-red)', opacity: 0.7 }} />
                    </div>
                    <h3 style={{ fontSize: '24px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '12px' }}>
                        {t.tournament.noTournaments}
                    </h3>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '24px', maxWidth: '400px', lineHeight: '1.6' }}>
                        {t.tournament.createFirst}
                    </p>
                    <button className="btn btn-primary btn-lg" onClick={() => openModal()}>
                        <Plus size={20} />
                        {(t.common as any).createFirstTournament || 'Create Your First Tournament'}
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-3 gap-lg">
                    {workspaces.map((workspace, index) => {
                        const tournament = workspace.tournament
                        const tournamentTeams = getWorkspaceTeams(tournament.id)
                        const isActive = tournament.id === activeWorkspaceId
                        const isToday = tournament.date === new Date().toISOString().split('T')[0]
                        const formatMeta = FORMAT_CARDS.find(f => f.format === tournament.format)

                        return (
                            <div
                                key={tournament.id}
                                className={`card ${isActive ? 'card-selected' : ''} animate-fade-in stagger-${Math.min(index + 1, 4)}`}
                                style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    height: '100%'
                                }}
                            >
                                {/* Top Accent Bar with format color */}
                                <div style={{
                                    height: '4px',
                                    width: '100%',
                                    background: isActive
                                        ? 'linear-gradient(90deg, var(--brand-red), var(--brand-red-hover))'
                                        : formatMeta?.gradient || 'var(--border-light)',
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    borderRadius: '20px 20px 0 0'
                                }} />

                                <div className="flex justify-between items-start mb-md" style={{ marginTop: '8px' }}>
                                    <div className="flex-1 min-w-0">
                                        <h3 className="card-title" style={{
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                            marginBottom: '8px'
                                        }}>
                                            {tournament.name}
                                        </h3>
                                        <div className="flex items-center gap-xs text-sm text-tertiary">
                                            <Calendar size={14} />
                                            <span>{tournament.date}</span>
                                            {isToday && (
                                                <span className="badge badge-success" style={{ marginLeft: '8px' }}>
                                                    {(t.common as any).today || 'Today'}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex gap-xs">
                                        <button
                                            className="btn btn-icon btn-ghost btn-sm"
                                            onClick={() => openModal(tournament.id)}
                                            title="Edit"
                                        >
                                            <Edit2 size={16} />
                                        </button>
                                        <button
                                            className="btn btn-icon btn-ghost btn-sm"
                                            onClick={() => setDeleteConfirm(tournament.id)}
                                            title="Delete"
                                        >
                                            <Trash2 size={16} style={{ color: 'var(--error)' }} />
                                        </button>
                                    </div>
                                </div>

                                {/* Stats Grid */}
                                <div className="grid grid-cols-3 gap-sm mb-md" style={{ flex: '0 0 auto' }}>
                                    <div className="p-sm rounded-md" style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-light)', textAlign: 'center' }}>
                                        <div className="flex items-center justify-center gap-xs text-xs text-tertiary font-semibold mb-xs">
                                            <Users size={11} />
                                            <span>{(t.common as any).teams || 'TEAMS'}</span>
                                        </div>
                                        <div className="font-bold text-lg text-primary">{tournamentTeams.length}</div>
                                    </div>
                                    <div className="p-sm rounded-md" style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-light)', textAlign: 'center' }}>
                                        <div className="flex items-center justify-center gap-xs text-xs text-tertiary font-semibold mb-xs">
                                            <Award size={11} />
                                            <span>{(t.common as any).mode || 'MODE'}</span>
                                        </div>
                                        <div className="font-bold text-sm text-primary" style={{ textTransform: 'capitalize' }}>
                                            {tournament.rankingMode || 'Points'}
                                        </div>
                                    </div>
                                    <div className="p-sm rounded-md" style={{
                                        backgroundColor: `${formatMeta?.accentColor || 'var(--brand-red)'}10`,
                                        border: `1px solid ${formatMeta?.accentColor || 'var(--brand-red)'}30`,
                                        textAlign: 'center'
                                    }}>
                                        <div className="flex items-center justify-center gap-xs text-xs font-semibold mb-xs" style={{ color: formatMeta?.accentColor || 'var(--brand-red)' }}>
                                            <Swords size={11} />
                                            <span>FORMAT</span>
                                        </div>
                                        <div className="font-bold text-sm" style={{ color: formatMeta?.accentColor || 'var(--brand-red)' }}>
                                            {getFormatDisplayBadge(tournament.format)}
                                        </div>
                                    </div>
                                </div>

                                {/* Details */}
                                <div style={{ flex: '1 1 auto', marginBottom: '16px' }}>
                                    {tournament.venue && (
                                        <div className="flex items-center gap-sm text-sm text-secondary mb-xs">
                                            <MapPin size={16} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
                                            <span>{tournament.venue}</span>
                                        </div>
                                    )}
                                    <div className="flex items-center gap-sm text-sm text-secondary">
                                        <Shield size={16} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
                                        <span>{t.tournament.arbiter}: {tournament.arbiter}</span>
                                    </div>
                                </div>

                                {/* Action Button */}
                                <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid var(--border-light)' }}>
                                    <button
                                        className={`btn w-full ${isActive ? 'btn-secondary' : 'btn-primary'}`}
                                        onClick={() => handleEnterTournament(tournament.id)}
                                        style={{
                                            borderColor: isActive ? 'var(--brand-red)' : undefined,
                                            color: isActive ? 'var(--brand-red)' : undefined
                                        }}
                                    >
                                        <Play size={18} />
                                        {isActive ? (t.common as any).continueSession || 'Continue Session' : t.tournament.enterTournament}
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* ================================================================
               TOURNAMENT CREATION / EDIT MODAL — Single Page
               ================================================================ */}
            {showModal && (
                <div className="modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="modal modal-lg" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '720px', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
                        {/* Modal Header */}
                        <div className="modal-header" style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border-light)', flexShrink: 0 }}>
                            <div className="flex items-center gap-sm">
                                <div style={{
                                    width: '36px', height: '36px', borderRadius: '10px',
                                    background: 'linear-gradient(135deg, var(--brand-red) 0%, var(--brand-red-hover) 100%)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}>
                                    <Trophy size={18} color="white" />
                                </div>
                                <div>
                                    <h3 className="modal-title" style={{ marginBottom: '2px', fontSize: '18px' }}>
                                        {editingId ? t.tournament.update : t.tournament.create}
                                    </h3>
                                    <p className="text-xs text-tertiary" style={{ margin: 0 }}>Fill in the details below</p>
                                </div>
                            </div>
                        </div>

                        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                            <div className="modal-body" style={{ overflowY: 'auto', padding: '20px 24px' }}>

                                {/* ─── BASIC INFO ─── */}
                                <div className="grid grid-cols-2 gap-sm" style={{ marginBottom: '24px' }}>
                                    <div className="form-group" style={{ gridColumn: 'span 2' }}>
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600' }}>{t.tournament.name} *</label>
                                        <input
                                            type="text" className="form-input" value={form.name}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            placeholder={t.tournament.namePlaceholder} required autoFocus
                                            style={{ fontSize: '14px' }}
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600' }}>{t.tournament.venue} *</label>
                                        <input
                                            type="text" className="form-input" value={form.venue}
                                            onChange={(e) => setForm({ ...form, venue: e.target.value })}
                                            placeholder={t.tournament.venuePlaceholder} required
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600' }}>{t.tournament.date} *</label>
                                        <input
                                            type="date" className="form-input" value={form.date}
                                            onChange={(e) => setForm({ ...form, date: e.target.value })} required
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600' }}>{t.tournament.arbiter} *</label>
                                        <input
                                            type="text" className="form-input" value={form.arbiter}
                                            onChange={(e) => setForm({ ...form, arbiter: e.target.value })}
                                            placeholder={t.tournament.arbiterPlaceholder} required
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600' }}>{t.tournament.organization}</label>
                                        <input
                                            type="text" className="form-input" value={form.organization}
                                            onChange={(e) => setForm({ ...form, organization: e.target.value })}
                                            placeholder={t.tournament.organizationPlaceholder}
                                        />
                                    </div>
                                </div>

                                {/* ─── DIVIDER ─── */}
                                <div style={{ borderTop: '1px solid var(--border-light)', margin: '0 -24px 20px', padding: '0 24px' }} />

                                {/* ─── FORMAT SELECTION ─── */}
                                <div style={{ marginBottom: '20px' }}>
                                    <label className="form-label" style={{ fontSize: '12px', fontWeight: '600', marginBottom: '10px' }}>
                                        {t.tournament.format}
                                    </label>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                                        {FORMAT_CARDS.map(({ format, icon: Icon, gradient, accentColor }) => {
                                            const isSelected = form.format === format
                                            return (
                                                <div
                                                    key={format}
                                                    onClick={() => {
                                                        const updates: any = { format }
                                                        if (format === 'swiss') {
                                                            updates.swiss = getDefaultSwissConfig(form.teamIds.length || 4)
                                                        }
                                                        setForm({ ...form, ...updates })
                                                    }}
                                                    style={{
                                                        padding: '12px',
                                                        borderRadius: '12px',
                                                        border: isSelected ? `2px solid ${accentColor}` : '2px solid var(--border-color)',
                                                        background: isSelected ? `${accentColor}08` : 'var(--bg-surface)',
                                                        cursor: 'pointer',
                                                        transition: 'all 0.2s ease',
                                                        textAlign: 'center',
                                                    }}
                                                >
                                                    <div style={{
                                                        width: '32px', height: '32px', borderRadius: '8px',
                                                        background: isSelected ? gradient : 'var(--bg-elevated)',
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        margin: '0 auto 6px',
                                                    }}>
                                                        <Icon size={16} color={isSelected ? 'white' : 'var(--text-tertiary)'} />
                                                    </div>
                                                    <div style={{
                                                        fontSize: '12px', fontWeight: '600',
                                                        color: isSelected ? accentColor : 'var(--text-primary)',
                                                    }}>
                                                        {getFormatLabel(format, t)}
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>

                                    {/* Inline format options */}
                                    <div style={{ marginTop: '12px' }}>
                                        {form.format === 'round_robin' && (
                                            <div className="flex gap-sm">
                                                {([1, 2] as const).map(cycle => (
                                                    <div key={cycle}
                                                        className={`selectable-card ${form.rrCycles === cycle ? 'selected' : ''}`}
                                                        onClick={() => setForm({ ...form, rrCycles: cycle })}
                                                        style={{ padding: '10px 16px', flex: 1, textAlign: 'center' }}
                                                    >
                                                        <div className="font-bold text-sm text-primary">
                                                            {cycle === 1 ? (t.tournament as any).singleCycle || 'Single' : (t.tournament as any).doubleCycle || 'Double'}
                                                        </div>
                                                        <div className="text-xs text-tertiary">
                                                            {cycle === 1 ? 'N-1 rounds' : '2×(N-1) rounds'}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {form.format === 'swiss' && (
                                            <div style={{
                                                display: 'flex', alignItems: 'center', gap: '12px',
                                                padding: '10px 14px', borderRadius: '10px',
                                                background: 'var(--bg-elevated)', border: '1px solid var(--border-light)',
                                            }}>
                                                <div style={{ flex: 1 }}>
                                                    <span className="text-xs text-tertiary">
                                                        Auto rounds: <strong>{getDefaultSwissConfig(form.teamIds.length || 4).rounds}</strong>
                                                    </span>
                                                </div>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px' }}>
                                                    <input
                                                        type="checkbox" checked={form.swissDouble || false}
                                                        onChange={(e) => setForm({ ...form, swissDouble: e.target.checked })}
                                                        style={{ accentColor: '#8B5CF6', width: '14px', height: '14px' }}
                                                    />
                                                    <span className="font-medium text-primary">Double Swiss</span>
                                                </label>
                                            </div>
                                        )}

                                        {form.format === 'knockout' && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                <div className="flex gap-sm">
                                                    <div
                                                        className={`selectable-card ${!form.koDoubleElim ? 'selected' : ''}`}
                                                        onClick={() => setForm({ ...form, koDoubleElim: false, koBracketReset: false })}
                                                        style={{ padding: '10px 16px', flex: 1, textAlign: 'center' }}
                                                    >
                                                        <div className="font-bold text-sm text-primary">Single Elim</div>
                                                        <div className="text-xs text-tertiary">One loss = out</div>
                                                    </div>
                                                    <div
                                                        className={`selectable-card ${form.koDoubleElim ? 'selected' : ''}`}
                                                        onClick={() => setForm({ ...form, koDoubleElim: true })}
                                                        style={{ padding: '10px 16px', flex: 1, textAlign: 'center' }}
                                                    >
                                                        <div className="font-bold text-sm text-primary">Double Elim</div>
                                                        <div className="text-xs text-tertiary">Two losses = out</div>
                                                    </div>
                                                </div>
                                                {form.koDoubleElim && (
                                                    <label style={{
                                                        display: 'flex', alignItems: 'center', gap: '8px',
                                                        padding: '8px 14px', borderRadius: '10px',
                                                        background: 'var(--bg-elevated)', border: '1px solid var(--border-light)',
                                                        cursor: 'pointer', fontSize: '13px',
                                                    }}>
                                                        <input type="checkbox" checked={form.koBracketReset || false}
                                                            onChange={(e) => setForm({ ...form, koBracketReset: e.target.checked })}
                                                            style={{ accentColor: '#EF4444', width: '14px', height: '14px' }}
                                                        />
                                                        <span className="font-medium text-primary">Bracket Reset</span>
                                                        <span className="text-xs text-tertiary">Grand Final reset for losers bracket winner</span>
                                                    </label>
                                                )}
                                                <div className="flex gap-sm">
                                                    {(['order', 'random'] as const).map(seed => (
                                                        <div key={seed}
                                                            className={`selectable-card ${form.koSeeding === seed ? 'selected' : ''}`}
                                                            onClick={() => setForm({ ...form, koSeeding: seed })}
                                                            style={{ padding: '8px 14px', flex: 1, textAlign: 'center' }}
                                                        >
                                                            <div className="font-medium text-sm text-primary">
                                                                {seed === 'order' ? 'Seed by Order' : 'Random Seed'}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {form.format === 'custom' && (
                                            <div style={{
                                                padding: '12px 14px', borderRadius: '10px',
                                                background: 'var(--bg-elevated)', border: '1px solid var(--border-light)',
                                                textAlign: 'center',
                                            }}>
                                                <span className="text-xs text-tertiary">Define pairings manually after creation</span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* ─── DIVIDER ─── */}
                                <div style={{ borderTop: '1px solid var(--border-light)', margin: '0 -24px 20px', padding: '0 24px' }} />

                                {/* ─── RANKING & COLOR MODE (compact row) ─── */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                                    <div>
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px' }}>{t.common.rankingMode}</label>
                                        <div className="flex gap-xs">
                                            <div
                                                className={`selectable-card ${form.rankingMode === 'points' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, rankingMode: 'points' })}
                                                style={{ padding: '8px 12px', flex: 1, textAlign: 'center' }}
                                            >
                                                <div className="font-bold text-xs text-primary">{t.common.matchPoints}</div>
                                            </div>
                                            <div
                                                className={`selectable-card ${form.rankingMode === 'wins' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, rankingMode: 'wins' })}
                                                style={{ padding: '8px 12px', flex: 1, textAlign: 'center' }}
                                            >
                                                <div className="font-bold text-xs text-primary">{t.common.gamePoints}</div>
                                            </div>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px' }}>{t.common.pairingColorMode}</label>
                                        <div className="flex gap-xs">
                                            <div
                                                className={`selectable-card ${form.colorMode === 'alternating' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, colorMode: 'alternating' })}
                                                style={{ padding: '8px 12px', flex: 1, textAlign: 'center' }}
                                            >
                                                <div className="font-bold text-xs text-primary">{t.common.alternating}</div>
                                            </div>
                                            <div
                                                className={`selectable-card ${form.colorMode === 'fixed' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, colorMode: 'fixed' })}
                                                style={{ padding: '8px 12px', flex: 1, textAlign: 'center' }}
                                            >
                                                <div className="font-bold text-xs text-primary">{t.common.fixed}</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* ─── DIVIDER ─── */}
                                <div style={{ borderTop: '1px solid var(--border-light)', margin: '0 -24px 20px', padding: '0 24px' }} />

                                {/* ─── TEAMS ─── */}
                                <div>
                                    <div className="flex justify-between items-center" style={{ marginBottom: '10px' }}>
                                        <label className="form-label" style={{ fontSize: '12px', fontWeight: '600', margin: 0 }}>
                                            {t.tournament.selectTeams} *
                                            <span className="text-tertiary font-normal" style={{ marginLeft: '8px' }}>
                                                {form.teamIds.length} selected
                                            </span>
                                        </label>
                                        {globalTeams.length > 0 && (
                                            <button type="button" className="btn btn-sm btn-ghost" onClick={handleSelectAllTeams}
                                                style={{ padding: '4px 10px', fontSize: '11px' }}
                                            >
                                                {form.teamIds.length === globalTeams.length ? t.tournament.deselectAllTeams : t.tournament.selectAllTeams}
                                            </button>
                                        )}
                                    </div>
                                    <div style={{
                                        display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
                                        gap: '6px', maxHeight: '180px', overflowY: 'auto',
                                        padding: '10px', border: '1.5px solid var(--border-color)',
                                        borderRadius: '12px', backgroundColor: 'var(--bg-input)',
                                    }}>
                                        {globalTeams.length === 0 ? (
                                            <p className="text-tertiary text-xs" style={{ gridColumn: 'span 3', textAlign: 'center', padding: '20px' }}>
                                                {t.common.noTeamsAvailableCreate}
                                            </p>
                                        ) : (
                                            globalTeams.map((team) => {
                                                const isChecked = form.teamIds.includes(team.id)
                                                return (
                                                    <label key={team.id}
                                                        className="flex items-center gap-xs rounded-md cursor-pointer"
                                                        style={{
                                                            padding: '8px 10px',
                                                            backgroundColor: isChecked ? 'var(--brand-red-subtle)' : 'transparent',
                                                            border: isChecked ? '1.5px solid var(--brand-red)' : '1.5px solid transparent',
                                                            borderRadius: '8px', transition: 'all 0.15s ease', fontSize: '13px',
                                                        }}
                                                    >
                                                        <input type="checkbox" checked={isChecked}
                                                            onChange={() => toggleTeamSelection(team.id)}
                                                            style={{ accentColor: 'var(--brand-red)', width: '14px', height: '14px' }}
                                                        />
                                                        <span className="font-medium" style={{ lineHeight: '1.2' }}>
                                                            {team.name} <span className="text-xs text-tertiary">({team.code})</span>
                                                        </span>
                                                    </label>
                                                )
                                            })
                                        )}
                                    </div>
                                    {form.teamIds.length < 2 && form.teamIds.length > 0 && (
                                        <div className="text-xs mt-xs" style={{ color: 'var(--warning)', padding: '0 4px' }}>
                                            ⚠ At least 2 teams required
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* FOOTER */}
                            <div className="modal-footer" style={{ padding: '14px 24px', borderTop: '1px solid var(--border-light)', flexShrink: 0 }}>
                                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
                                    {t.actions.cancel}
                                </button>
                                <div style={{ flex: 1 }} />
                                <button type="submit" className="btn btn-primary" disabled={!canSubmit || !canProceedFromInfo}>
                                    {editingId ? t.tournament.update : t.tournament.create}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleteConfirm && (
                <div className="modal-overlay" onClick={() => setDeleteConfirm(null)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h3 className="modal-title">{t.tournament.delete}</h3>
                        </div>
                        <div className="modal-body">
                            <div style={{
                                padding: '16px',
                                backgroundColor: 'var(--error-light)',
                                borderRadius: '12px',
                                marginBottom: '16px',
                                border: '1px solid var(--error)'
                            }}>
                                <strong style={{ color: 'var(--error)' }}>Warning:</strong> This action cannot be undone.
                            </div>
                            <p className="text-secondary">
                                Are you sure you want to delete this tournament? All associated data will be permanently removed.
                            </p>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-ghost" onClick={() => setDeleteConfirm(null)}>
                                {t.actions.cancel}
                            </button>
                            <button className="btn btn-danger" onClick={() => handleDelete(deleteConfirm)}>
                                {t.actions.delete}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
