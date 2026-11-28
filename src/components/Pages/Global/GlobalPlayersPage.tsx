import { useState, useMemo } from 'react'
import { Plus, Edit2, Trash2, UserCircle, Users, Search, ChevronDown, Hash, Shield, Layers } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { PlayerInput } from '../../../types'
import GlobalParticipantsTab from './GlobalParticipantsTab'

// ============================================================================
// HELPER: consistent team colors
// ============================================================================
const TEAM_COLORS = [
  { bg: 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)', light: '#3B82F610', border: '#3B82F630', accent: '#3B82F6' },
  { bg: 'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)', light: '#8B5CF610', border: '#8B5CF630', accent: '#8B5CF6' },
  { bg: 'linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)', light: '#EF444410', border: '#EF444430', accent: '#EF4444' },
  { bg: 'linear-gradient(135deg, #10B981 0%, #059669 100%)', light: '#10B98110', border: '#10B98130', accent: '#10B981' },
  { bg: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)', light: '#F59E0B10', border: '#F59E0B30', accent: '#F59E0B' },
  { bg: 'linear-gradient(135deg, #EC4899 0%, #BE185D 100%)', light: '#EC489910', border: '#EC489930', accent: '#EC4899' },
  { bg: 'linear-gradient(135deg, #06B6D4 0%, #0891B2 100%)', light: '#06B6D410', border: '#06B6D430', accent: '#06B6D4' },
  { bg: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)', light: '#F9731610', border: '#F9731630', accent: '#F97316' },
]

function getTeamColorByIndex(teams: { id: string }[], teamId: string) {
  const idx = teams.findIndex(t => t.id === teamId)
  return TEAM_COLORS[Math.max(0, idx) % TEAM_COLORS.length]
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function GlobalPlayersPage() {
  const { t } = useTranslation()
  const globalTeams = useWorkspaceStore((state) => state.globalTeams)
  const globalPlayers = useWorkspaceStore((state) => state.globalPlayers)
  const addPlayer = useWorkspaceStore((state) => state.addPlayer)
  const updatePlayer = useWorkspaceStore((state) => state.updatePlayer)
  const deletePlayer = useWorkspaceStore((state) => state.deletePlayer)

  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterTeam, setFilterTeam] = useState<string>('all')
  const [viewMode, setViewMode] = useState<'grouped' | 'list'>('grouped')
  const [rosterTab, setRosterTab] = useState<'participants' | 'team_players'>('participants')

  const [form, setForm] = useState<PlayerInput>({
    teamId: '',
    name: '',
    deskNumber: 1,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})

  const isDeskAvailable = (deskNumber: number, teamId: string, excludePlayerId?: string) => {
    return !globalPlayers.some(
      (p) => p.teamId === teamId && p.deskNumber === deskNumber && p.id !== excludePlayerId
    )
  }

  const validate = () => {
    const newErrors: Record<string, string> = {}
    if (!form.name.trim()) newErrors.name = t.player.namePlaceholder
    if (!form.teamId) newErrors.teamId = t.player.selectTeam
    if (!form.deskNumber || form.deskNumber < 1 || form.deskNumber > 20) newErrors.deskNumber = t.player.deskHint

    if (form.teamId && form.deskNumber) {
      if (!isDeskAvailable(form.deskNumber, form.teamId, editingId || undefined)) {
        newErrors.deskNumber = t.player.deskTaken
      }
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const openModal = (playerId?: string) => {
    setErrors({})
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
        teamId: filterTeam !== 'all' ? filterTeam : (globalTeams[0]?.id || ''),
        name: '',
        deskNumber: 1,
      })
      setEditingId(null)
    }
    setShowModal(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!validate()) return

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

  const filteredPlayers = useMemo(() => {
    return globalPlayers
      .filter(player => {
        const matchesSearch = player.name.toLowerCase().includes(searchQuery.toLowerCase())
        const matchesTeam = filterTeam === 'all' || player.teamId === filterTeam
        return matchesSearch && matchesTeam
      })
      .sort((a, b) => {
        if (a.teamId !== b.teamId) {
          const teamA = globalTeams.find(t => t.id === a.teamId)
          const teamB = globalTeams.find(t => t.id === b.teamId)
          return (teamA?.name || '').localeCompare(teamB?.name || '')
        }
        return a.deskNumber - b.deskNumber
      })
  }, [globalPlayers, searchQuery, filterTeam, globalTeams])

  // Group by team for grouped view
  const groupedPlayers = useMemo(() => {
    const groups = new Map<string, typeof filteredPlayers>()
    for (const player of filteredPlayers) {
      const existing = groups.get(player.teamId) || []
      existing.push(player)
      groups.set(player.teamId, existing)
    }
    return groups
  }, [filteredPlayers])

  const uniqueTeamsWithPlayers = globalTeams.filter(t =>
    globalPlayers.some(p => p.teamId === t.id)
  ).length

  // Find next available desk number for selected team
  const getNextDeskNumber = (teamId: string) => {
    const teamPlayers = globalPlayers.filter(p => p.teamId === teamId)
    const usedDesks = new Set(teamPlayers.map(p => p.deskNumber))
    let next = 1
    while (usedDesks.has(next)) next++
    return next
  }

  const headerAndTabs = (
    <>
      <div className="flex justify-between items-center mb-md flex-wrap gap-md">
        <div>
          <h2 style={{
            fontSize: '32px',
            fontWeight: '800',
            color: 'var(--text-primary)',
            marginBottom: '8px',
            letterSpacing: '-0.02em'
          }}>
            {rosterTab === 'participants' ? (t.v3?.participants?.tabTitle || 'Participants Directory') : t.player.title}
          </h2>
          <p className="text-secondary" style={{ fontSize: '15px' }}>{t.player.subtitle}</p>
        </div>
        {rosterTab === 'team_players' && (
          <div className="flex gap-sm flex-wrap">
            <button
              className="btn btn-primary btn-lg shadow-brand"
              onClick={() => openModal()}
              disabled={globalTeams.length === 0}
            >
              <Plus size={20} />
              {t.player.add}
            </button>
          </div>
        )}
      </div>

      <div className="flex gap-sm mb-lg flex-wrap" style={{ borderBottom: '1px solid var(--border-light)', paddingBottom: '12px' }}>
        <button
          type="button"
          className={`btn btn-sm ${rosterTab === 'participants' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setRosterTab('participants')}
          data-testid="tab-global-participants"
        >
          <Users size={14} />
          {t.v3?.participants?.tabTitle || 'Global Players'}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${rosterTab === 'team_players' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setRosterTab('team_players')}
          data-testid="tab-team-players"
        >
          <Shield size={14} />
          {t.v3?.participants?.teamPlayersTab || 'Team Players (Desks)'}
        </button>
      </div>
    </>
  )

  if (rosterTab === 'participants') {
    return (
      <div className="animate-fade-in">
        {headerAndTabs}
        <GlobalParticipantsTab />
      </div>
    )
  }

  return (
    <div className="animate-fade-in">
      {headerAndTabs}

      {/* Stats Bar */}
      <div
        className="grid-responsive-3"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '16px',
          marginBottom: '28px',
        }}
      >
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
            <UserCircle size={22} color="white" />
          </div>
          <div>
            <div style={{ fontSize: '28px', fontWeight: '800', color: 'var(--text-primary)', lineHeight: 1 }}>
              {globalPlayers.length}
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
            background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px #10B98140',
          }}>
            <Layers size={22} color="white" />
          </div>
          <div>
            <div style={{ fontSize: '28px', fontWeight: '800', color: 'var(--text-primary)', lineHeight: 1 }}>
              {uniqueTeamsWithPlayers}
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
        <div style={{ flex: '1 1 260px', position: 'relative' }}>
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
            placeholder={(t.common as any).searchPlayers || 'Search players...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div style={{ position: 'relative' }}>
          <select
            className="form-select"
            value={filterTeam}
            onChange={(e) => setFilterTeam(e.target.value)}
            style={{
              padding: '12px 36px 12px 14px',
              fontSize: '14px',
              borderRadius: '12px',
              appearance: 'none',
              minWidth: '180px',
            }}
          >
            <option value="all">{(t.common as any).allTeams || 'All Teams'}</option>
            {globalTeams.map(team => (
              <option key={team.id} value={team.id}>{team.name}</option>
            ))}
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

        {/* View toggle */}
        <div style={{
          display: 'flex',
          border: '1.5px solid var(--border-color)',
          borderRadius: '10px',
          overflow: 'hidden',
        }}>
          <button
            type="button"
            onClick={() => setViewMode('grouped')}
            style={{
              padding: '8px 14px',
              fontSize: '13px',
              fontWeight: '600',
              border: 'none',
              cursor: 'pointer',
              background: viewMode === 'grouped' ? 'var(--brand-red)' : 'var(--bg-surface)',
              color: viewMode === 'grouped' ? 'white' : 'var(--text-secondary)',
              transition: 'all 0.2s ease',
            }}
          >
            <Users size={14} style={{ display: 'inline', verticalAlign: 'text-top', marginRight: '4px' }} />
            Grouped
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            style={{
              padding: '8px 14px',
              fontSize: '13px',
              fontWeight: '600',
              border: 'none',
              cursor: 'pointer',
              background: viewMode === 'list' ? 'var(--brand-red)' : 'var(--bg-surface)',
              color: viewMode === 'list' ? 'white' : 'var(--text-secondary)',
              transition: 'all 0.2s ease',
            }}
          >
            <Layers size={14} style={{ display: 'inline', verticalAlign: 'text-top', marginRight: '4px' }} />
            List
          </button>
        </div>

        <div className="text-xs text-tertiary font-semibold" style={{ marginLeft: '4px' }}>
          {t.common.showing} {filteredPlayers.length} {t.common.of} {globalPlayers.length}
        </div>
      </div>

      {/* No Teams Warning */}
      {globalTeams.length === 0 ? (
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
            {t.common.noTeamsAvailable}
          </h3>
          <p style={{ color: 'var(--text-tertiary)', maxWidth: '320px', margin: '0 auto' }}>
            {t.common.createTeamsFirst}
          </p>
        </div>
      ) : filteredPlayers.length === 0 ? (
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
            <UserCircle size={48} style={{ color: 'var(--brand-red)', opacity: 0.6 }} />
          </div>
          <h3 style={{ fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '8px' }}>
            {searchQuery ? t.common.noMatchesFound : t.player.noPlayers}
          </h3>
          <p style={{ color: 'var(--text-tertiary)', maxWidth: '320px', margin: '0 auto 20px' }}>
            {searchQuery ? t.common.checkFilters : t.player.addFirst}
          </p>
          {!searchQuery && (
            <button className="btn btn-primary" onClick={() => openModal()}>
              <Plus size={18} />
              {t.player.add}
            </button>
          )}
        </div>
      ) : viewMode === 'grouped' ? (
        /* ==============================
           GROUPED VIEW — Players by Team
           ============================== */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {Array.from(groupedPlayers.entries()).map(([teamId, players]) => {
            const team = globalTeams.find(t => t.id === teamId)
            if (!team) return null
            const color = getTeamColorByIndex(globalTeams, teamId)

            return (
              <div key={teamId} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                {/* Team header */}
                <div style={{
                  padding: '16px 24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  background: `linear-gradient(135deg, ${color.light} 0%, var(--bg-surface) 100%)`,
                  borderBottom: '1px solid var(--border-light)',
                }}>
                  <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    background: color.bg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '13px',
                    fontWeight: '800',
                    color: 'white',
                    flexShrink: 0,
                  }}>
                    {team.code.slice(0, 3)}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '16px', fontWeight: '700', color: 'var(--text-primary)' }}>
                      {team.name}
                    </div>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      color: 'var(--text-tertiary)',
                    }}>
                      <Hash size={10} />
                      <span style={{ fontFamily: 'monospace' }}>{team.code}</span>
                      <span>•</span>
                      <span>{players.length} {t.common.players}</span>
                    </div>
                  </div>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      setForm({
                        teamId: team.id,
                        name: '',
                        deskNumber: getNextDeskNumber(team.id),
                      })
                      setEditingId(null)
                      setErrors({})
                      setShowModal(true)
                    }}
                    style={{ color: color.accent }}
                  >
                    <Plus size={14} />
                    {t.player.add}
                  </button>
                </div>

                {/* Players list */}
                <div style={{ padding: '8px 16px' }}>
                  {players.sort((a, b) => a.deskNumber - b.deskNumber).map((player, pIdx) => (
                    <div
                      key={player.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        transition: 'background 0.15s ease',
                        borderBottom: pIdx < players.length - 1 ? '1px solid var(--border-light)' : 'none',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      {/* Board number */}
                      <span style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        background: color.light,
                        border: `1px solid ${color.border}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '13px',
                        fontWeight: '700',
                        color: color.accent,
                        flexShrink: 0,
                      }}>
                        {player.deskNumber}
                      </span>

                      {/* Name */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: '14px',
                          fontWeight: '600',
                          color: 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}>
                          {player.name}
                        </div>
                        <div style={{
                          fontSize: '11px',
                          color: 'var(--text-tertiary)',
                        }}>
                          {t.game.desk} {player.deskNumber}
                        </div>
                      </div>

                      {/* Actions */}
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          className="btn btn-icon btn-ghost btn-sm"
                          onClick={() => openModal(player.id)}
                          title={t.actions.edit}
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          className="btn btn-icon btn-ghost btn-sm"
                          onClick={() => setDeleteConfirm(player.id)}
                          title={t.actions.delete}
                          style={{ color: 'var(--error)' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* ==============================
           LIST VIEW — Flat table-like
           ============================== */
        <div className="card table-container" style={{ padding: 0, overflowX: 'auto' }}>
          <div style={{ minWidth: '520px' }}>
            {/* Table Header */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '70px 1fr 200px 100px',
              padding: '14px 24px',
              backgroundColor: 'var(--bg-elevated)',
              borderBottom: '1px solid var(--border-light)',
              fontSize: '11px',
              fontWeight: '700',
              color: 'var(--text-tertiary)',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
            }}>
              <span>{t.game.desk}</span>
              <span>{t.player.name}</span>
              <span>{t.player.team}</span>
              <span style={{ textAlign: 'right' }}>{t.common.action}</span>
            </div>

          {/* List items */}
          {filteredPlayers.map((player) => {
            const team = globalTeams.find(t => t.id === player.teamId)
            const color = getTeamColorByIndex(globalTeams, player.teamId)

            return (
              <div
                key={player.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '70px 1fr 200px 100px',
                  padding: '12px 24px',
                  alignItems: 'center',
                  borderBottom: '1px solid var(--border-light)',
                  transition: 'background 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                {/* Board Badge */}
                <span style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '8px',
                  background: color.light,
                  border: `1px solid ${color.border}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: '700',
                  color: color.accent,
                }}>
                  {player.deskNumber}
                </span>

                {/* Name */}
                <span style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-primary)' }}>
                  {player.name}
                </span>

                {/* Team */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    fontSize: '10px',
                    fontWeight: '700',
                    fontFamily: 'monospace',
                    background: color.light,
                    border: `1px solid ${color.border}`,
                    color: color.accent,
                  }}>
                    {team?.code}
                  </span>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {team?.name}
                  </span>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '4px' }}>
                  <button
                    className="btn btn-icon btn-ghost btn-sm"
                    onClick={() => openModal(player.id)}
                    title={t.actions.edit}
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    className="btn btn-icon btn-ghost btn-sm"
                    onClick={() => setDeleteConfirm(player.id)}
                    title={t.actions.delete}
                    style={{ color: 'var(--error)' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            )
          })}
          </div>
        </div>
      )}

      {/* Player Create/Edit Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingId ? t.player.edit : t.player.add}
              </h3>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {/* Team Selector — Visual Cards */}
                <div className="form-group">
                  <label className="form-label">{t.player.team} *</label>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                    gap: '8px',
                    maxHeight: '180px',
                    overflowY: 'auto',
                    padding: '2px',
                  }}>
                    {globalTeams.map((team) => {
                      const isSelected = form.teamId === team.id
                      const color = getTeamColorByIndex(globalTeams, team.id)
                      return (
                        <div
                          key={team.id}
                          onClick={() => {
                            const nextDesk = getNextDeskNumber(team.id)
                            setForm({ ...form, teamId: team.id, deskNumber: editingId ? form.deskNumber : nextDesk })
                          }}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: isSelected ? `2px solid ${color.accent}` : '2px solid var(--border-color)',
                            background: isSelected ? color.light : 'var(--bg-surface)',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <span style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '8px',
                            background: color.bg,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '10px',
                            fontWeight: '800',
                            color: 'white',
                            flexShrink: 0,
                          }}>
                            {team.code.slice(0, 2)}
                          </span>
                          <div style={{
                            fontSize: '12px',
                            fontWeight: isSelected ? '700' : '500',
                            color: isSelected ? color.accent : 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}>
                            {team.name}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {errors.teamId && <p className="form-hint text-error">{errors.teamId}</p>}
                </div>

                {/* Player Name */}
                <div className="form-group">
                  <label className="form-label">{t.player.name} *</label>
                  <input
                    type="text"
                    className={`form-input ${errors.name ? 'border-error' : ''}`}
                    placeholder={t.player.namePlaceholder}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                    autoFocus
                  />
                  {errors.name && <p className="form-hint text-error">{errors.name}</p>}
                </div>

                {/* Board Number — Pill Selector */}
                <div className="form-group mb-0">
                  <label className="form-label">{t.player.deskNumber} *</label>
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '6px',
                    padding: '4px',
                  }}>
                    {Array.from({ length: 20 }, (_, i) => i + 1).map(num => {
                      const available = !form.teamId || isDeskAvailable(num, form.teamId, editingId || undefined)
                      const isActive = form.deskNumber === num

                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={!available && !isActive}
                          onClick={() => setForm({ ...form, deskNumber: num })}
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '10px',
                            border: isActive
                              ? '2px solid var(--brand-red)'
                              : available
                                ? '1.5px solid var(--border-color)'
                                : '1.5px solid var(--border-light)',
                            background: isActive
                              ? 'linear-gradient(135deg, var(--brand-red) 0%, var(--brand-red-hover) 100%)'
                              : available
                                ? 'var(--bg-surface)'
                                : 'var(--bg-elevated)',
                            color: isActive
                              ? 'white'
                              : available
                                ? 'var(--text-primary)'
                                : 'var(--text-tertiary)',
                            fontSize: '13px',
                            fontWeight: '700',
                            cursor: available || isActive ? 'pointer' : 'not-allowed',
                            opacity: !available && !isActive ? 0.4 : 1,
                            transition: 'all 0.15s ease',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {num}
                        </button>
                      )
                    })}
                  </div>
                  {errors.deskNumber && <p className="form-hint text-error">{errors.deskNumber}</p>}
                  <p className="form-hint" style={{ marginTop: '8px' }}>{t.common.assignBoard}</p>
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
              <h3 className="modal-title">{t.player.delete}</h3>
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
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{t.common.deletePlayerConfirm}</p>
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
