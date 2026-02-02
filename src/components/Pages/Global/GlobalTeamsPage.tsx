import { useState } from 'react'
import { Plus, Edit2, Trash2, Users, Search, User } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { TeamInput } from '../../../types'

export default function GlobalTeamsPage() {
  const t = getCurrentTranslations()
  const globalTeams = useWorkspaceStore((state) => state.globalTeams)
  const globalPlayers = useWorkspaceStore((state) => state.globalPlayers)
  const addTeam = useWorkspaceStore((state) => state.addTeam)
  const updateTeam = useWorkspaceStore((state) => state.updateTeam)
  const deleteTeam = useWorkspaceStore((state) => state.deleteTeam)

  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const [form, setForm] = useState<TeamInput>({ name: '', code: '' })

  const openModal = (teamId?: string) => {
    if (teamId) {
      const team = globalTeams.find((t) => t.id === teamId)
      if (team) {
        setForm({ name: team.name, code: team.code })
        setEditingId(teamId)
      }
    } else {
      setForm({ name: '', code: '' })
      setEditingId(null)
    }
    setShowModal(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (editingId) {
      updateTeam(editingId, form)
    } else {
      addTeam(form)
    }
    setShowModal(false)
  }

  const handleDelete = (id: string) => {
    deleteTeam(id)
    setDeleteConfirm(null)
  }

  const filteredTeams = globalTeams.filter(team =>
    team.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    team.code.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex justify-between items-center mb-xl">
        <div>
          <h2 className="text-3xl font-bold">{t.team.title}</h2>
          <p className="text-muted">Manage participating teams and their rosters</p>
        </div>
        <button className="btn btn-primary btn-lg shadow-primary" onClick={() => openModal()}>
          <Plus size={20} />
          {t.team.add}
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex items-center mb-lg gap-md">
        <div className="relative flex-1 max-w-md">
          <Search size={18} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted" />
          <input
            type="text"
            className="form-input pl-10"
            placeholder="Search teams..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="text-sm text-muted">
          Showing {filteredTeams.length} of {globalTeams.length} teams
        </div>
      </div>

      {/* Teams List */}
      {filteredTeams.length === 0 ? (
        <div className="empty-state py-xl">
          <Users size={48} className="text-muted opacity-20 mb-md" />
          <h3 className="text-lg font-bold text-secondary">{searchQuery ? 'No matches found' : t.team.noTeams}</h3>
          <p className="text-sm text-tertiary mb-lg">{searchQuery ? 'Check your filters' : t.team.addFirst}</p>
          {!searchQuery && (
            <button className="btn btn-primary btn-sm" onClick={() => openModal()}>
              Add Team
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-sm">
          {filteredTeams.map((team, index) => {
            const teamPlayers = globalPlayers.filter((p) => p.teamId === team.id)

            return (
              <div
                key={team.id}
                className={`flex items-center justify-between p-md bg-elevated rounded-lg border border-transparent hover:border-brand-red-subtle hover:shadow-sm transition-all animate-fade-in stagger-${Math.min(index + 1, 5)}`}
              >
                <div className="flex items-center gap-md">
                  <div className="w-10 h-10 rounded-md bg-brand-red-subtle text-brand-red font-bold flex items-center justify-center text-sm">
                    {team.code}
                  </div>
                  <div>
                    <h3 className="font-bold text-primary">{team.name}</h3>
                    <div className="flex items-center gap-xs text-xs text-tertiary">
                      <Users size={12} />
                      <span>{teamPlayers.length} {t.reports.matches}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-md">
                  {/* Roster Preview (Avatars) */}
                  <div className="hidden sm:flex -space-x-2 mr-md">
                    {teamPlayers.slice(0, 4).map(p => (
                      <div
                        key={p.id}
                        className="w-7 h-7 rounded-full bg-bg-tertiary border-2 border-elevated flex items-center justify-center text-[10px] font-bold text-secondary"
                        title={p.name}
                      >
                        {p.name.charAt(0)}
                      </div>
                    ))}
                    {teamPlayers.length > 4 && (
                      <div className="w-7 h-7 rounded-full bg-bg-tertiary border-2 border-elevated flex items-center justify-center text-[10px] font-bold text-tertiary">
                        +{teamPlayers.length - 4}
                      </div>
                    )}
                  </div>

                  <div className="flex gap-xs border-l border-border-light pl-md">
                    <button
                      className="btn btn-icon btn-ghost btn-xs"
                      onClick={() => openModal(team.id)}
                      title="Edit"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      className="btn btn-icon btn-ghost btn-xs"
                      onClick={() => setDeleteConfirm(team.id)}
                      title="Delete"
                    >
                      <Trash2 size={14} className="text-error" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Team Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingId ? t.team.edit : t.team.add}
              </h3>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">{t.team.name} *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={t.team.namePlaceholder}
                    required
                    autoFocus
                  />
                </div>
                <div className="form-group mb-0">
                  <label className="form-label">{t.team.code} *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={form.code}
                    onChange={(e) =>
                      setForm({ ...form, code: e.target.value.toUpperCase() })
                    }
                    placeholder="e.g. NRX"
                    maxLength={5}
                    required
                  />
                  <p className="form-hint">A short code (2-5 chars) to represent the team on scoreboards.</p>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowModal(false)}
                >
                  {t.actions.cancel}
                </button>
                <button type="submit" className="btn btn-primary">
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
              <h3 className="modal-title">{t.team.delete}</h3>
            </div>
            <div className="modal-body">
              <div className="bg-red-50 text-error p-3 rounded-md mb-2 text-sm">
                <strong>Warning:</strong> This action cannot be undone.
              </div>
              <p>Are you sure you want to delete this team? All associated players will also be removed.</p>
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
