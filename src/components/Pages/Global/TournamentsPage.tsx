import { useState } from 'react'
import { Plus, Edit2, Trash2, Trophy, Play, Calendar, MapPin, Users, Award } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { TournamentInput } from '../../../types'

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

    const [form, setForm] = useState<TournamentInput>({
        name: '',
        description: '',
        venue: '',
        arbiter: '',
        organization: '',
        date: new Date().toISOString().split('T')[0],
        rankingMode: 'points',
        colorMode: 'alternating',
        teamIds: [],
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
                    rankingMode: tournament.rankingMode || 'points',
                    colorMode: tournament.colorMode || 'alternating',
                    teamIds: tournament.teamIds,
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
                rankingMode: 'points',
                colorMode: 'alternating',
                teamIds: [],
            })
            setEditingId(null)
        }
        setShowModal(true)
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (editingId) {
            updateWorkspaceTournament(editingId, form)
        } else {
            const tournamentId = createWorkspace(form)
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

    return (
        <div className="animate-fade-in">
            {/* Header */}
            <div className="flex justify-between items-center mb-xl">
                <div>
                    <h2 style={{ fontSize: '32px', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '8px', letterSpacing: '-0.02em' }}>
                        {t.tournament.title}
                    </h2>
                    <p className="text-secondary">Manage your tournament sessions</p>
                </div>
                <button className="btn btn-primary btn-lg shadow-brand" onClick={() => openModal()}>
                    <Plus size={20} />
                    {t.tournament.create}
                </button>
            </div>

            {/* Tournaments Grid */}
            {workspaces.length === 0 ? (
                <div className="empty-state">
                    <Trophy size={80} className="empty-state-icon" />
                    <h3 style={{ fontSize: '24px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '12px' }}>
                        {t.tournament.noTournaments}
                    </h3>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
                        {t.tournament.createFirst}
                    </p>
                    <button className="btn btn-primary btn-lg" onClick={() => openModal()}>
                        <Plus size={20} />
                        Create Your First Tournament
                    </button>
                </div>
            ) : (
                <div className="grid grid-cols-3 gap-lg">
                    {workspaces.map((workspace, index) => {
                        const tournament = workspace.tournament
                        const tournamentTeams = getWorkspaceTeams(tournament.id)
                        const isActive = tournament.id === activeWorkspaceId
                        const isToday = tournament.date === new Date().toISOString().split('T')[0]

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
                                {/* Top Accent Bar */}
                                <div style={{
                                    height: '4px',
                                    width: '100%',
                                    background: isActive
                                        ? 'linear-gradient(90deg, var(--brand-red), var(--brand-red-hover))'
                                        : 'var(--border-light)',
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
                                                    Today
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
                                <div className="grid grid-cols-2 gap-sm mb-md" style={{ flex: '0 0 auto' }}>
                                    <div className="p-sm rounded-md" style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-light)' }}>
                                        <div className="flex items-center gap-xs text-xs text-tertiary font-semibold mb-xs">
                                            <Users size={12} />
                                            <span>TEAMS</span>
                                        </div>
                                        <div className="font-bold text-lg text-primary">{tournamentTeams.length}</div>
                                    </div>
                                    <div className="p-sm rounded-md" style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-light)' }}>
                                        <div className="flex items-center gap-xs text-xs text-tertiary font-semibold mb-xs">
                                            <Award size={12} />
                                            <span>MODE</span>
                                        </div>
                                        <div className="font-bold text-lg text-primary" style={{ textTransform: 'capitalize' }}>
                                            {tournament.rankingMode || 'Points'}
                                        </div>
                                    </div>
                                </div>

                                {/* Details */}
                                <div style={{ flex: '1 1 auto', marginBottom: '16px' }}>
                                    {tournament.venue && (
                                        <div className="flex items-center gap-sm text-sm text-secondary mb-xs">
                                            <MapPin size={16} style={{ color: 'var(--text-tertiary)' }} />
                                            <span>{tournament.venue}</span>
                                        </div>
                                    )}
                                    <div className="flex items-center gap-sm text-sm text-secondary">
                                        <Users size={16} style={{ color: 'var(--text-tertiary)' }} />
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
                                        {isActive ? 'Continue Session' : t.tournament.enterTournament}
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* Tournament Modal - WITH STICKY FOOTER */}
            {showModal && (
                <div className="modal-overlay" onClick={() => setShowModal(false)}>
                    <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h3 className="modal-title">
                                {editingId ? t.tournament.update : t.tournament.create}
                            </h3>
                        </div>

                        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                            <div className="modal-body">
                                <div className="grid grid-cols-2 gap-md">
                                    <div className="form-group" style={{ gridColumn: 'span 2' }}>
                                        <label className="form-label">{t.tournament.name} *</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={form.name}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            placeholder={t.tournament.namePlaceholder}
                                            required
                                            autoFocus
                                        />
                                    </div>

                                    <div className="form-group" style={{ gridColumn: 'span 2' }}>
                                        <label className="form-label">{t.tournament.description}</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={form.description}
                                            onChange={(e) => setForm({ ...form, description: e.target.value })}
                                            placeholder={t.tournament.descriptionPlaceholder}
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label className="form-label">{t.tournament.venue} *</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={form.venue}
                                            onChange={(e) => setForm({ ...form, venue: e.target.value })}
                                            placeholder={t.tournament.venuePlaceholder}
                                            required
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label className="form-label">{t.tournament.date} *</label>
                                        <input
                                            type="date"
                                            className="form-input"
                                            value={form.date}
                                            onChange={(e) => setForm({ ...form, date: e.target.value })}
                                            required
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label className="form-label">{t.tournament.arbiter} *</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={form.arbiter}
                                            onChange={(e) => setForm({ ...form, arbiter: e.target.value })}
                                            placeholder={t.tournament.arbiterPlaceholder}
                                            required
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label className="form-label">{t.tournament.organization}</label>
                                        <input
                                            type="text"
                                            className="form-input"
                                            value={form.organization}
                                            onChange={(e) => setForm({ ...form, organization: e.target.value })}
                                            placeholder={t.tournament.organizationPlaceholder}
                                        />
                                    </div>

                                    {/* Ranking Mode - Selectable Cards */}
                                    <div className="form-group" style={{ gridColumn: 'span 2' }}>
                                        <label className="form-label">Ranking Mode</label>
                                        <div className="grid grid-cols-2 gap-md">
                                            <div
                                                className={`selectable-card ${form.rankingMode === 'points' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, rankingMode: 'points' })}
                                            >
                                                <div className="font-bold text-primary mb-xs">Match Points</div>
                                                <div className="text-sm text-tertiary">Win=2, Draw=1, Loss=0</div>
                                            </div>
                                            <div
                                                className={`selectable-card ${form.rankingMode === 'wins' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, rankingMode: 'wins' })}
                                            >
                                                <div className="font-bold text-primary mb-xs">Game Points</div>
                                                <div className="text-sm text-tertiary">Sum of all game points</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Color Mode - Selectable Cards */}
                                    <div className="form-group" style={{ gridColumn: 'span 2' }}>
                                        <label className="form-label">Pairing Color Mode</label>
                                        <div className="grid grid-cols-2 gap-md">
                                            <div
                                                className={`selectable-card ${form.colorMode === 'alternating' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, colorMode: 'alternating' })}
                                            >
                                                <div className="font-bold text-primary mb-xs">Alternating</div>
                                                <div className="text-sm text-tertiary">Home: odd desks white, even desks black</div>
                                            </div>
                                            <div
                                                className={`selectable-card ${form.colorMode === 'fixed' ? 'selected' : ''}`}
                                                onClick={() => setForm({ ...form, colorMode: 'fixed' })}
                                            >
                                                <div className="font-bold text-primary mb-xs">Fixed</div>
                                                <div className="text-sm text-tertiary">All home players white, all away players black</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Team Selection */}
                                <div className="form-group" style={{ marginTop: '24px' }}>
                                    <div className="flex justify-between items-center mb-sm">
                                        <label className="form-label" style={{ marginBottom: 0 }}>{t.tournament.selectTeams} *</label>
                                        {globalTeams.length > 0 && (
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-ghost"
                                                onClick={handleSelectAllTeams}
                                            >
                                                {form.teamIds.length === globalTeams.length
                                                    ? t.tournament.deselectAllTeams
                                                    : t.tournament.selectAllTeams}
                                            </button>
                                        )}
                                    </div>

                                    <div style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(2, 1fr)',
                                        gap: '12px',
                                        maxHeight: '200px',
                                        overflowY: 'auto',
                                        padding: '16px',
                                        border: '1.5px solid var(--border-color)',
                                        borderRadius: '12px',
                                        backgroundColor: 'var(--bg-input)'
                                    }}>
                                        {globalTeams.length === 0 ? (
                                            <p className="text-tertiary text-sm" style={{ gridColumn: 'span 2', textAlign: 'center', padding: '20px' }}>
                                                No teams available. Create teams first.
                                            </p>
                                        ) : (
                                            globalTeams.map((team) => (
                                                <label
                                                    key={team.id}
                                                    className="flex items-center gap-sm p-sm rounded-md cursor-pointer"
                                                    style={{
                                                        backgroundColor: form.teamIds.includes(team.id)
                                                            ? 'var(--brand-red-subtle)'
                                                            : 'transparent',
                                                        border: form.teamIds.includes(team.id)
                                                            ? '2px solid var(--brand-red)'
                                                            : '2px solid transparent',
                                                        transition: 'all 0.2s ease'
                                                    }}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={form.teamIds.includes(team.id)}
                                                        onChange={() => toggleTeamSelection(team.id)}
                                                        style={{ accentColor: 'var(--brand-red)' }}
                                                    />
                                                    <span className="text-sm font-medium">
                                                        {team.name} <span className="text-xs text-tertiary">({team.code})</span>
                                                    </span>
                                                </label>
                                            ))
                                        )}
                                    </div>

                                    <div className="flex justify-end text-sm mt-sm text-tertiary">
                                        {t.tournament.selectedTeams}: <span className="font-bold ml-1 text-brand">{form.teamIds.length}</span>
                                    </div>
                                </div>
                            </div>

                            {/* STICKY FOOTER - Always Visible */}
                            <div className="modal-footer">
                                <button
                                    type="button"
                                    className="btn btn-ghost"
                                    onClick={() => setShowModal(false)}
                                >
                                    {t.actions.cancel}
                                </button>
                                <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={form.teamIds.length < 2}
                                >
                                    {t.actions.save}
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
