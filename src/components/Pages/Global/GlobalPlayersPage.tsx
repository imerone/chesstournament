import { useState } from 'react'
import { Plus, Edit2, Trash2, UserCircle, User, Shield } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { PlayerInput } from '../../../types'

export default function GlobalPlayersPage() {
  const t = getCurrentTranslations()
  const globalTeams = useWorkspaceStore((state) => state.globalTeams)
  const globalPlayers = useWorkspaceStore((state) => state.globalPlayers)
  const addPlayer = useWorkspaceStore((state) => state.addPlayer)
  const updatePlayer = useWorkspaceStore((state) => state.updatePlayer)
  const deletePlayer = useWorkspaceStore((state) => state.deletePlayer)

  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  const [form, setForm] = useState<PlayerInput>({
    teamId: '',
    name: '',
    deskNumber: 1,
  })

  const openModal = (playerId?: string) => {
    if (playerId) {
      const player = globalPlayers.find((p) => p.id === playerId)
      if (player) {
        setForm({
          teamId: player.teamId,
          name: player.name,
          deskNumber: player.deskNumber,
        })
        setEditingId(playerId)
      }
    } else {
      setForm({
        teamId: globalTeams[0]?.id || '',
        name: '',
        deskNumber: 1,
      })
      setEditingId(null)
    }
    setShowModal(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    // Check if desk number is available in the team
    const isDeskTaken = globalPlayers.some(
      (p) =>
        p.teamId === form.teamId &&
        p.deskNumber === form.deskNumber &&
        p.id !== editingId
    )

    if (isDeskTaken) {
      return // Should be handled by UI validation state
    }

    if (editingId) {
      updatePlayer(editingId, form)
    } else {
      addPlayer(form)
    }
    setShowModal(false)
  }

  const handleDelete = (id: string) => {
    deletePlayer(id)
    setDeleteConfirm(null)
  }

  const getNextDeskNumber = (teamId: string): number => {
    const teamPlayers = globalPlayers.filter((p) => p.teamId === teamId)
    if (teamPlayers.length === 0) return 1
    const maxDesk = Math.max(...teamPlayers.map((p) => p.deskNumber))
    // Fill gaps or add to end? Let's just add to end for now
    return maxDesk + 1
  }

  const isDeskAvailable = (deskNumber: number, teamId: string, excludePlayerId?: string) => {
    return !globalPlayers.some(
      (p) =>
        p.teamId === teamId &&
        p.deskNumber === deskNumber &&
        p.id !== excludePlayerId
    )
  }

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="flex justify-between items-center mb-xl">
        <div>
          <h2 className="text-3xl font-bold">{t.player.title}</h2>
          <p className="text-muted">Manage player roster and desk assignments</p>
        </div>
        <button
          className="btn btn-primary btn-lg shadow-primary"
          onClick={() => openModal()}
          disabled={globalTeams.length === 0}
          title={globalTeams.length === 0 ? 'Create teams first' : ''}
        >
          <Plus size={20} />
          {t.player.add}
        </button>
      </div>

      {globalTeams.length === 0 ? (
        <div className="empty-state py-xl">
          <Shield size={48} className="text-muted opacity-20 mb-md" />
          <h3 className="text-lg font-bold text-secondary">No teams available</h3>
          <p className="text-sm text-tertiary">You must create at least one team before adding players.</p>
        </div>
      ) : globalPlayers.length === 0 ? (
        <div className="empty-state py-xl">
          <UserCircle size={48} className="text-muted opacity-20 mb-md" />
          <h3 className="text-lg font-bold text-secondary">{t.player.noPlayers}</h3>
          <p className="text-sm text-tertiary mb-lg">Add players to your teams to start managing rosters.</p>
          <button className="btn btn-primary btn-sm" onClick={() => openModal()}>
            Add First Player
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-xl">
          {globalTeams.map((team, tIdx) => {
            const teamPlayers = globalPlayers
              .filter((p) => p.teamId === team.id)
              .sort((a, b) => a.deskNumber - b.deskNumber)

            return (
              <div
                key={team.id}
                className={`flex flex-col animate-fade-in stagger-${Math.min(tIdx + 1, 5)}`}
              >
                {/* Team Subheader */}
                <div className="flex items-center justify-between mb-sm pb-xs border-b border-border-light">
                  <div className="flex items-center gap-sm">
                    <span className="text-[10px] font-black bg-brand-red text-white px-1.5 py-0.5 rounded leading-none">
                      {team.code}
                    </span>
                    <h3 className="font-bold text-secondary text-sm">{team.name}</h3>
                    <span className="text-[11px] text-tertiary">{teamPlayers.length} Players</span>
                  </div>
                  <button
                    className="btn btn-xs btn-ghost text-brand-red"
                    onClick={() => {
                      setForm(prev => ({ ...prev, teamId: team.id, deskNumber: getNextDeskNumber(team.id) }))
                      setShowModal(true)
                    }}
                  >
                    <Plus size={12} />
                    Add Player
                  </button>
                </div>

                {/* Compact Player List/Table */}
                {teamPlayers.length === 0 ? (
                  <div className="p-md text-center bg-bg-tertiary rounded-md border border-dashed border-border-light">
                    <p className="text-muted text-xs italic">No players recorded</p>
                  </div>
                ) : (
                  <div className="bg-elevated rounded-md border border-border-light overflow-hidden">
                    <table className="table-compact w-full text-sm">
                      <thead>
                        <tr className="bg-bg-tertiary text-tertiary uppercase text-[10px] tracking-wider">
                          <th className="w-12 text-center py-2">Board</th>
                          <th className="text-left py-2">Name</th>
                          <th className="w-20 text-right py-2 px-md">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {teamPlayers.map((player) => (
                          <tr key={player.id} className="hover:bg-bg-tertiary transition-colors border-t border-border-light first:border-0">
                            <td className="text-center font-mono font-bold text-secondary py-2">
                              {player.deskNumber}
                            </td>
                            <td className="py-2">
                              <div className="flex items-center gap-sm">
                                <div className="w-6 h-6 rounded-full bg-brand-red-subtle flex items-center justify-center text-[10px] font-bold text-brand-red">
                                  {player.name.charAt(0)}
                                </div>
                                <span className="font-medium text-primary">{player.name}</span>
                              </div>
                            </td>
                            <td className="py-2 px-md">
                              <div className="flex gap-xs justify-end">
                                <button
                                  className="btn btn-icon btn-ghost btn-xs"
                                  onClick={() => openModal(player.id)}
                                >
                                  <Edit2 size={12} />
                                </button>
                                <button
                                  className="btn btn-icon btn-ghost btn-xs"
                                  onClick={() => setDeleteConfirm(player.id)}
                                >
                                  <Trash2 size={12} className="text-error" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Player Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingId ? t.player.edit : t.player.add}
              </h3>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">{t.player.team} *</label>
                  <select
                    className="form-select"
                    value={form.teamId}
                    onChange={(e) => {
                      const newTeamId = e.target.value
                      setForm({
                        ...form,
                        teamId: newTeamId,
                        deskNumber: getNextDeskNumber(newTeamId),
                      })
                    }}
                    required
                  >
                    {globalTeams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name} ({team.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">{t.player.name} *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={t.player.namePlaceholder}
                    required
                    autoFocus
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t.player.deskNumber} *</label>
                  <div className="flex items-center gap-sm">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setForm(f => ({ ...f, deskNumber: Math.max(1, f.deskNumber - 1) }))}
                    >-</button>
                    <input
                      type="number"
                      className={`form-input text-center font-mono font-bold ${!isDeskAvailable(form.deskNumber, form.teamId, editingId || undefined)
                        ? 'border-error text-error'
                        : ''
                        }`}
                      style={{ width: '80px' }}
                      value={form.deskNumber}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          deskNumber: parseInt(e.target.value) || 1,
                        })
                      }
                      min={1}
                      required
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setForm(f => ({ ...f, deskNumber: f.deskNumber + 1 }))}
                    >+</button>
                  </div>

                  {!isDeskAvailable(form.deskNumber, form.teamId, editingId || undefined) ? (
                    <p className="form-error text-error text-sm mt-xs">
                      {t.player.deskNumberTaken || 'Desk number already taken'}
                    </p>
                  ) : (
                    <p className="text-xs text-muted mt-xs">
                      Assign the board/desk number for this player (1 = Board 1)
                    </p>
                  )}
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
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!isDeskAvailable(form.deskNumber, form.teamId, editingId || undefined)}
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
              <h3 className="modal-title">{t.player.delete}</h3>
            </div>
            <div className="modal-body">
              <p>Are you sure you want to delete this player?</p>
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
