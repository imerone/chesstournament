import { useState, useMemo } from 'react'
import { Plus, Edit2, Trash2, Users, Search, Shield, UserPlus, ChevronDown, Hash } from 'lucide-react'
import { getCurrentTranslations } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { TeamInput } from '../../../types'

// ============================================================================
// HELPER: Team color based on name hash
// ============================================================================
const TEAM_COLORS = [
  { bg: 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)', light: '#3B82F610', border: '#3B82F630' },
  { bg: 'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)', light: '#8B5CF610', border: '#8B5CF630' },
  { bg: 'linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)', light: '#EF444410', border: '#EF444430' },
  { bg: 'linear-gradient(135deg, #10B981 0%, #059669 100%)', light: '#10B98110', border: '#10B98130' },
  { bg: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)', light: '#F59E0B10', border: '#F59E0B30' },
  { bg: 'linear-gradient(135deg, #EC4899 0%, #BE185D 100%)', light: '#EC489910', border: '#EC489930' },
  { bg: 'linear-gradient(135deg, #06B6D4 0%, #0891B2 100%)', light: '#06B6D410', border: '#06B6D430' },
  { bg: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)', light: '#F9731610', border: '#F9731630' },
]

function getTeamColor(index: number) {
  return TEAM_COLORS[index % TEAM_COLORS.length]
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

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
  const [sortBy, setSortBy] = useState<'name' | 'code' | 'players'>('name')
  const [filterRoster, setFilterRoster] = useState<'all' | 'has-players' | 'empty'>('all')

  const [form, setForm] = useState<TeamInput>({ name: '', code: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})

  const validate = () => {
    const newErrors: Record<string, string> = {}
    if (!form.name.trim()) newErrors.name = t.team.namePlaceholder
    if (!form.code.trim()) newErrors.code = t.team.codePlaceholder

    const isDuplicateName = globalTeams.some(team =>
      team.name.toLowerCase() === form.name.toLowerCase() && team.id !== editingId
    )
    const isDuplicateCode = globalTeams.some(team =>
      team.code.toUpperCase() === form.code.toUpperCase() && team.id !== editingId
    )

    if (isDuplicateName) newErrors.name = t.team.duplicateName
    if (isDuplicateCode) newErrors.code = t.team.duplicateCode

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const openModal = (teamId?: string) => {
    setErrors({})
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
    if (!validate()) return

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

  const filteredTeams = useMemo(() => {
    return globalTeams
      .filter(team => {
        const matchesSearch = team.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          team.code.toLowerCase().includes(searchQuery.toLowerCase())

        const teamPlayers = globalPlayers.filter(p => p.teamId === team.id)
        const matchesFilter = filterRoster === 'all' ||
          (filterRoster === 'has-players' && teamPlayers.length > 0) ||
          (filterRoster === 'empty' && teamPlayers.length === 0)

        return matchesSearch && matchesFilter
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name)
        if (sortBy === 'code') return a.code.localeCompare(b.code)
        if (sortBy === 'players') {
          const aCount = globalPlayers.filter(p => p.teamId === a.id).length
          const bCount = globalPlayers.filter(p => p.teamId === b.id).length
          return bCount - aCount
        }
        return 0
      })
  }, [globalTeams, searchQuery, sortBy, filterRoster, globalPlayers])

  const totalPlayers = globalPlayers.length
  const teamsWithRoster = globalTeams.filter(t => globalPlayers.some(p => p.teamId === t.id)).length

  return (
    <div className="animate-fade-in">
      {/* Page Header */}
      <div className="flex justify-between items-center mb-xl">
        <div>
          <h2 style={{
            fontSize: '32px',
            fontWeight: '800',
            color: 'var(--text-primary)',
            marginBottom: '8px',
            letterSpacing: '-0.02em'
          }}>
            {t.team.title}
          </h2>
          <p className="text-secondary" style={{ fontSize: '15px' }}>{t.team.subtitle}</p>
        </div>
        <button className="btn btn-primary btn-lg shadow-brand" onClick={() => openModal()}>
          <Plus size={20} />
          {t.team.add}
        </button>
      </div>

      {/* Stats Bar */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: '16px',
        marginBottom: '28px',
      }}>
        <div style={{
          padding: '20px 24px',
          borderRadius: '16px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-light)',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px #3B82F640',
          }}>
            <Shield size={22} color="white" />
          </div>
          <div>
            <div style={{ fontSize: '28px', fontWeight: '800', color: 'var(--text-primary)', lineHeight: 1 }}>
              {globalTeams.length}
            </div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t.team.title.split(' ')[0] || 'Teams'}
            </div>
          </div>
        </div>

        <div style={{
          padding: '20px 24px',
          borderRadius: '16px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-light)',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px #8B5CF640',
          }}>
            <Users size={22} color="white" />
          </div>
          <div>
            <div style={{ fontSize: '28px', fontWeight: '800', color: 'var(--text-primary)', lineHeight: 1 }}>
              {totalPlayers}
            </div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t.common.players}
            </div>
          </div>
        </div>

        <div style={{
          padding: '20px 24px',
          borderRadius: '16px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-light)',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px #10B98140',
          }}>
            <UserPlus size={22} color="white" />
          </div>
          <div>
            <div style={{ fontSize: '28px', fontWeight: '800', color: 'var(--text-primary)', lineHeight: 1 }}>
              {teamsWithRoster}
            </div>
            <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t.team.withPlayers}
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        marginBottom: '24px',
        flexWrap: 'wrap',
      }}>
        <div style={{
          flex: '1 1 260px',
          position: 'relative',
        }}>
          <Search size={16} style={{
            position: 'absolute',
            left: '14px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-tertiary)',
          }} />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '40px' }}
            placeholder={t.common.searchTeams}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div style={{ position: 'relative' }}>
          <select
            className="form-select"
            value={filterRoster}
            onChange={(e) => setFilterRoster(e.target.value as any)}
            style={{
              padding: '12px 36px 12px 14px',
              fontSize: '14px',
              borderRadius: '12px',
              appearance: 'none',
              minWidth: '150px',
            }}
          >
            <option value="all">{t.team.allRosters}</option>
            <option value="has-players">{t.team.withPlayers}</option>
            <option value="empty">{t.team.emptyRoster}</option>
          </select>
          <ChevronDown size={14} style={{
            position: 'absolute',
            right: '12px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-tertiary)',
            pointerEvents: 'none',
          }} />
        </div>
        <div style={{ position: 'relative' }}>
          <select
            className="form-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            style={{
              padding: '12px 36px 12px 14px',
              fontSize: '14px',
              borderRadius: '12px',
              appearance: 'none',
              minWidth: '150px',
            }}
          >
            <option value="name">{t.team.sortByName}</option>
            <option value="code">{t.team.sortByCode}</option>
            <option value="players">{t.team.sortByPlayers}</option>
          </select>
          <ChevronDown size={14} style={{
            position: 'absolute',
            right: '12px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-tertiary)',
            pointerEvents: 'none',
          }} />
        </div>
        <div className="text-xs text-tertiary font-semibold" style={{ marginLeft: '4px' }}>
          {t.common.showing} {filteredTeams.length} {t.common.of} {globalTeams.length}
        </div>
      </div>

      {/* Teams Grid */}
      {filteredTeams.length === 0 ? (
        <div style={{
          padding: '80px 20px',
          textAlign: 'center',
          background: 'var(--bg-surface)',
          borderRadius: '20px',
          border: '1px solid var(--border-light)',
        }}>
          <div style={{
            width: '100px',
            height: '100px',
            margin: '0 auto 20px',
            background: 'linear-gradient(135deg, var(--brand-red-subtle) 0%, var(--bg-elevated) 100%)',
            borderRadius: '28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Shield size={48} style={{ color: 'var(--brand-red)', opacity: 0.6 }} />
          </div>
          <h3 style={{ fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '8px' }}>
            {searchQuery ? t.common.noMatchesFound : t.team.noTeams}
          </h3>
          <p style={{ color: 'var(--text-tertiary)', marginBottom: '20px', maxWidth: '320px', margin: '0 auto 20px' }}>
            {searchQuery ? t.common.checkFilters : t.team.addFirst}
          </p>
          {!searchQuery && (
            <button className="btn btn-primary" onClick={() => openModal()}>
              <Plus size={18} />
              {t.team.add}
            </button>
          )}
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: '16px',
        }}>
          {filteredTeams.map((team, index) => {
            const teamPlayers = globalPlayers.filter(p => p.teamId === team.id)
            const color = getTeamColor(index)

            return (
              <div
                key={team.id}
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
              >
                {/* Team Header */}
                <div style={{
                  padding: '20px 24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  borderBottom: '1px solid var(--border-light)',
                }}>
                  {/* Avatar */}
                  <div style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '14px',
                    background: color.bg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '16px',
                    fontWeight: '800',
                    color: 'white',
                    letterSpacing: '0.04em',
                    flexShrink: 0,
                    boxShadow: `0 4px 12px ${color.border}`,
                  }}>
                    {team.code.slice(0, 3)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: '16px',
                      fontWeight: '700',
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginBottom: '2px',
                    }}>
                      {team.name}
                    </div>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: '700',
                        fontFamily: 'monospace',
                        background: color.light,
                        border: `1px solid ${color.border}`,
                        color: 'var(--text-secondary)',
                      }}>
                        <Hash size={10} />
                        {team.code}
                      </span>
                    </div>
                  </div>
                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      className="btn btn-icon btn-ghost btn-sm"
                      onClick={() => openModal(team.id)}
                      title={t.actions.edit}
                    >
                      <Edit2 size={15} />
                    </button>
                    <button
                      className="btn btn-icon btn-ghost btn-sm"
                      onClick={() => setDeleteConfirm(team.id)}
                      title={t.actions.delete}
                      style={{ color: 'var(--error)' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Roster Section */}
                <div style={{ padding: '16px 24px' }}>
                  {teamPlayers.length === 0 ? (
                    <div style={{
                      padding: '16px',
                      textAlign: 'center',
                      color: 'var(--text-tertiary)',
                      fontSize: '13px',
                      fontStyle: 'italic',
                    }}>
                      {t.team.noPlayers}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {teamPlayers
                        .sort((a, b) => a.deskNumber - b.deskNumber)
                        .slice(0, 6)
                        .map((player) => (
                          <div key={player.id} style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '6px 10px',
                            borderRadius: '8px',
                            backgroundColor: 'var(--bg-elevated)',
                          }}>
                            <span style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: '6px',
                              background: color.light,
                              border: `1px solid ${color.border}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '11px',
                              fontWeight: '700',
                              color: 'var(--text-secondary)',
                            }}>
                              {player.deskNumber}
                            </span>
                            <span style={{
                              fontSize: '13px',
                              fontWeight: '500',
                              color: 'var(--text-primary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}>
                              {player.name}
                            </span>
                          </div>
                        ))}
                      {teamPlayers.length > 6 && (
                        <div style={{
                          fontSize: '12px',
                          color: 'var(--text-tertiary)',
                          textAlign: 'center',
                          padding: '4px',
                        }}>
                          +{teamPlayers.length - 6} more
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Stats */}
                <div style={{
                  padding: '12px 24px',
                  borderTop: '1px solid var(--border-light)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: 'var(--bg-elevated)',
                }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px',
                    color: 'var(--text-secondary)',
                  }}>
                    <Users size={14} />
                    <span style={{ fontWeight: '600' }}>{teamPlayers.length}</span>
                    <span>{t.common.players}</span>
                  </div>
                  {teamPlayers.length > 0 && (
                    <div style={{
                      padding: '3px 10px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: '600',
                      background: 'var(--success-light)',
                      color: 'var(--success)',
                    }}>
                      {t.team.withPlayers}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Team Create/Edit Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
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
                    className={`form-input ${errors.name ? 'border-error' : ''}`}
                    placeholder={t.team.namePlaceholder}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                    autoFocus
                  />
                  {errors.name && <p className="form-hint text-error">{errors.name}</p>}
                </div>
                <div className="form-group mb-0">
                  <label className="form-label">{t.team.code} *</label>
                  <input
                    type="text"
                    className={`form-input uppercase ${errors.code ? 'border-error' : ''}`}
                    placeholder={t.team.codePlaceholder}
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    maxLength={5}
                    required
                  />
                  {errors.code && <p className="form-hint text-error">{errors.code}</p>}
                  <p className="form-hint">{t.common.shortCode}</p>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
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

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="modal-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">{t.team.delete}</h3>
            </div>
            <div className="modal-body">
              <div style={{
                padding: '16px',
                backgroundColor: 'var(--error-light)',
                borderRadius: '12px',
                marginBottom: '16px',
                border: '1px solid var(--error)',
              }}>
                <strong style={{ color: 'var(--error)' }}>{t.common.warning}</strong>
                <p style={{ margin: '4px 0 0', fontSize: '14px', color: 'var(--text-secondary)' }}>{t.common.cannotUndo}</p>
              </div>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{t.common.deleteTeamConfirm}</p>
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
