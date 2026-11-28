import { useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  Download,
  Edit2,
  Plus,
  RotateCcw,
  Search,
  Upload,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { useTranslation } from '../../../i18n'
import { getBrandingConfig, resolveBrandingTemplate } from '../../../lib/branding'
import {
  exportParticipantsTable,
  parseCsv,
  parseRegistrationSpreadsheetRows,
  parseXlsx,
  serializeCsv,
  type RegistrationImportPreview,
} from '../../../lib/spreadsheet'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { EligibilityStatus, GenderCategory, Participant, ParticipantInput } from '../../../types'

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export default function TournamentParticipants() {
  const { t, language } = useTranslation()
  const { currentUser } = useAuth()
  const activeTournament = useWorkspaceStore((s) => s.getActiveTournament())
  const globalParticipants = useWorkspaceStore((s) => s.globalParticipants)
  const globalTeams = useWorkspaceStore((s) => s.globalTeams)
  const globalPlayers = useWorkspaceStore((s) => s.globalPlayers)
  const getWorkspaceTeams = useWorkspaceStore((s) => s.getWorkspaceTeams)
  const getWorkspacePlayers = useWorkspaceStore((s) => s.getWorkspacePlayers)
  const addParticipant = useWorkspaceStore((s) => s.addParticipant)
  const importParticipants = useWorkspaceStore((s) => s.importParticipants)
  const updateParticipant = useWorkspaceStore((s) => s.updateParticipant)
  const withdrawParticipant = useWorkspaceStore((s) => s.withdrawParticipant)
  const reinstateParticipant = useWorkspaceStore((s) => s.reinstateParticipant)
  const addParticipantsToTournament = useWorkspaceStore((s) => s.addParticipantsToTournament)
  const removeParticipantFromTournament = useWorkspaceStore((s) => s.removeParticipantFromTournament)
  const addTeamsToTournament = useWorkspaceStore((s) => s.addTeamsToTournament)
  const removeTeamFromTournament = useWorkspaceStore((s) => s.removeTeamFromTournament)

  const [search, setSearch] = useState('')
  const [genderFilter, setGenderFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')

  // Existing Players Picker Modal
  const [showPicker, setShowPicker] = useState(false)
  const [pickerSearch, setPickerSearch] = useState('')
  const [pickerGenderFilter, setPickerGenderFilter] = useState<string>('all')
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set())

  // Team Tournament Picker & Search
  const [teamSearch, setTeamSearch] = useState('')
  const [showTeamPicker, setShowTeamPicker] = useState(false)
  const [teamPickerSearch, setTeamPickerSearch] = useState('')
  const [teamPickerSelected, setTeamPickerSelected] = useState<Set<string>>(new Set())

  // Add New / Edit Modal
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [form, setForm] = useState<ParticipantInput>({
    fullName: '',
    studentId: '',
    university: '',
    faculty: '',
    academicYear: 1,
    gender: 'unspecified',
    fideId: '',
    rating: undefined,
    email: '',
    phone: '',
    registrationStatus: 'registered',
    eligibilityStatus: 'verified',
    checkedIn: true,
  })

  // Import CSV/XLSX Modal
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importPreview, setImportPreview] = useState<RegistrationImportPreview | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  // Withdraw Modal
  const [withdrawTarget, setWithdrawTarget] = useState<Participant | null>(null)
  const [withdrawReason, setWithdrawReason] = useState('')

  const actor = currentUser
    ? { userId: currentUser.id, userName: currentUser.name, userRole: currentUser.role }
    : undefined

  const assignedSet = useMemo(
    () => new Set(activeTournament?.participantIds || []),
    [activeTournament]
  )

  const participants = useMemo(() => {
    if (!activeTournament) return []
    return globalParticipants.filter((p) => assignedSet.has(p.id))
  }, [activeTournament, globalParticipants, assignedSet])

  const summary = useMemo(() => {
    const active = participants.filter(
      (p) => p.registrationStatus !== 'withdrawn' && p.registrationStatus !== 'disqualified'
    )
    return {
      total: participants.length,
      active: active.length,
      withdrawn: participants.length - active.length,
      men: active.filter((p) => p.gender === 'male').length,
      women: active.filter((p) => p.gender === 'female').length,
    }
  }, [participants])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return participants.filter((p) => {
      if (genderFilter !== 'all' && p.gender !== genderFilter) return false
      const isWithdrawn = p.registrationStatus === 'withdrawn' || p.registrationStatus === 'disqualified'
      if (statusFilter === 'active' && isWithdrawn) return false
      if (statusFilter === 'withdrawn' && !isWithdrawn) return false
      if (!q) return true
      return (
        p.fullName.toLowerCase().includes(q) ||
        (p.studentId || '').toLowerCase().includes(q) ||
        (p.faculty || '').toLowerCase().includes(q) ||
        (p.university || '').toLowerCase().includes(q)
      )
    })
  }, [participants, search, genderFilter, statusFilter])

  const availableGlobal = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase()
    return globalParticipants.filter((p) => {
      if (assignedSet.has(p.id)) return false
      if (pickerGenderFilter !== 'all' && p.gender !== pickerGenderFilter) return false
      if (!q) return true
      return (
        p.fullName.toLowerCase().includes(q) ||
        (p.studentId || '').toLowerCase().includes(q) ||
        (p.faculty || '').toLowerCase().includes(q) ||
        (p.university || '').toLowerCase().includes(q)
      )
    })
  }, [globalParticipants, assignedSet, pickerSearch, pickerGenderFilter])

  const assignedTeamSet = useMemo(
    () => new Set(activeTournament?.teamIds || []),
    [activeTournament]
  )

  const availableTeams = useMemo(() => {
    const q = teamPickerSearch.trim().toLowerCase()
    return globalTeams.filter((tm) => {
      if (assignedTeamSet.has(tm.id)) return false
      if (!q) return true
      return tm.name.toLowerCase().includes(q) || tm.code.toLowerCase().includes(q)
    })
  }, [globalTeams, assignedTeamSet, teamPickerSearch])

  if (!activeTournament) {
    return (
      <div className="empty-state">
        <Users size={56} className="empty-state-icon" />
        <h3>{t.tournament.noTournament}</h3>
        <p>{t.tournament.createFirst}</p>
      </div>
    )
  }

  const template = resolveBrandingTemplate(activeTournament)
  const brand = getBrandingConfig(template, language)

  // Team Tournament View (Rosters via Teams & Desks + Add/Remove Teams from Global DB)
  if (activeTournament.tournamentType === 'team') {
    const teams = getWorkspaceTeams(activeTournament.id)
    const players = getWorkspacePlayers(activeTournament.id)
    const tq = teamSearch.trim().toLowerCase()
    const visibleTeams = tq
      ? teams.filter((tm) => {
          const roster = players.filter((pl) => pl.teamId === tm.id)
          return (
            tm.name.toLowerCase().includes(tq) ||
            tm.code.toLowerCase().includes(tq) ||
            roster.some((pl) => pl.name.toLowerCase().includes(tq))
          )
        })
      : teams

    return (
      <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img
              src={brand.logoPath}
              alt={brand.brandTitle}
              style={{ width: '34px', height: '34px', objectFit: 'contain', borderRadius: template === 'curius' ? '50%' : '6px' }}
            />
            <div>
              <h2 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                {t.v3.participants.tabTitle} ({teams.length} {t.v3.nav.teams}, {players.length} {t.common.players})
              </h2>
              <p className="text-sm text-secondary" style={{ margin: '2px 0 0' }}>
                {t.v3.participants.teamRosterNote}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setTeamPickerSearch('')
              setTeamPickerSelected(new Set())
              setShowTeamPicker(true)
            }}
            data-testid="add-existing-teams-btn"
          >
            <UserPlus size={16} /> {t.v3.participants.addExistingTeams}
          </button>
        </div>

        <div style={{ position: 'relative', maxWidth: '340px' }}>
          <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '36px' }}
            placeholder={t.v3.participants.searchTeams}
            value={teamSearch}
            onChange={(e) => setTeamSearch(e.target.value)}
            data-testid="team-participants-search"
          />
        </div>

        {visibleTeams.length === 0 ? (
          <div className="empty-state">
            <Users size={48} className="empty-state-icon" />
            <p>{t.team.noTeams}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setTeamPickerSearch('')
                setTeamPickerSelected(new Set())
                setShowTeamPicker(true)
              }}
            >
              <UserPlus size={14} /> {t.v3.participants.addExistingTeams}
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '14px' }}>
            {visibleTeams.map((tm) => {
              const roster = players.filter((pl) => pl.teamId === tm.id).sort((a, b) => a.deskNumber - b.deskNumber)
              return (
                <div key={tm.id} className="card" style={{ padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px' }}>
                    <strong style={{ fontSize: '15px', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {tm.name}
                    </strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <span className="badge badge-info">{tm.code}</span>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost btn-sm text-error"
                        onClick={() => removeTeamFromTournament(activeTournament.id, tm.id, actor)}
                        title={t.v3.participants.removeTeamFromTournament}
                        data-testid={`remove-team-${tm.id}`}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                  {roster.length === 0 ? (
                    <p className="text-xs text-tertiary" style={{ margin: 0 }}>{t.team.noPlayers}</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {roster.map((pl) => (
                        <div key={pl.id} className="text-xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{pl.name}</span>
                          <span className="text-tertiary">{t.v3.common.desk} {pl.deskNumber}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {showTeamPicker && (
          <div className="modal-overlay" onClick={() => setShowTeamPicker(false)}>
            <div
              className="modal"
              onClick={(e) => e.stopPropagation()}
              style={{ maxWidth: '520px', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}
              data-testid="existing-teams-picker-modal"
            >
              <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="modal-title" style={{ margin: 0 }}>{t.v3.participants.addExistingTeams}</h3>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowTeamPicker(false)}>
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                  <input
                    className="form-input"
                    style={{ paddingLeft: '32px' }}
                    placeholder={t.v3.participants.searchTeams}
                    value={teamPickerSearch}
                    onChange={(e) => setTeamPickerSearch(e.target.value)}
                  />
                </div>
                {globalTeams.length === 0 ? (
                  <p className="text-sm text-secondary">{t.v3.participants.globalTeamsEmpty}</p>
                ) : availableTeams.length === 0 ? (
                  <p className="text-sm text-secondary">{t.v3.participants.noAvailableTeams}</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {availableTeams.map((tm) => {
                      const plCount = globalPlayers.filter((pl) => pl.teamId === tm.id).length
                      return (
                        <label
                          key={tm.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            padding: '8px 12px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-color)',
                            backgroundColor: teamPickerSelected.has(tm.id) ? 'var(--brand-violet-subtle)' : 'var(--bg-surface)',
                            cursor: 'pointer',
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <input
                              type="checkbox"
                              checked={teamPickerSelected.has(tm.id)}
                              onChange={() =>
                                setTeamPickerSelected((prev) => {
                                  const next = new Set(prev)
                                  if (next.has(tm.id)) next.delete(tm.id)
                                  else next.add(tm.id)
                                  return next
                                })
                              }
                            />
                            <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{tm.name}</strong>
                            <span className="badge badge-info">{tm.code}</span>
                          </span>
                          <span className="text-xs text-tertiary">{plCount} {t.common.players}</span>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setShowTeamPicker(false)}>
                  {t.actions.cancel}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={teamPickerSelected.size === 0}
                  onClick={() => {
                    addTeamsToTournament(activeTournament.id, Array.from(teamPickerSelected), actor)
                    setShowTeamPicker(false)
                  }}
                  data-testid="confirm-add-existing-teams-btn"
                >
                  {t.v3.participants.addSelectedToTournament} ({teamPickerSelected.size})
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  const openPicker = () => {
    setPickerSearch('')
    setPickerGenderFilter('all')
    setPickerSelected(new Set())
    setShowPicker(true)
  }

  const togglePickerItem = (id: string) => {
    setPickerSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAllVisible = () => {
    const allSelected = availableGlobal.length > 0 && availableGlobal.every((p) => pickerSelected.has(p.id))
    if (allSelected) {
      setPickerSelected(new Set())
    } else {
      setPickerSelected(new Set(availableGlobal.map((p) => p.id)))
    }
  }

  const confirmAddExisting = () => {
    if (pickerSelected.size === 0) return
    addParticipantsToTournament(activeTournament.id, Array.from(pickerSelected), actor)
    setShowPicker(false)
  }

  const openAddNew = () => {
    setEditingId(null)
    setFormError(null)
    setForm({
      fullName: '',
      studentId: '',
      university: activeTournament.organization || '',
      faculty: '',
      academicYear: 1,
      gender: 'unspecified',
      fideId: '',
      rating: undefined,
      email: '',
      phone: '',
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
    })
    setShowModal(true)
  }

  const openEdit = (p: Participant) => {
    setEditingId(p.id)
    setFormError(null)
    setForm({
      fullName: p.fullName,
      studentId: p.studentId || '',
      university: p.university || '',
      faculty: p.faculty || '',
      academicYear: p.academicYear ?? 1,
      gender: p.gender,
      fideId: p.fideId || '',
      rating: p.rating,
      email: p.email || '',
      phone: p.phone || '',
      registrationStatus: p.registrationStatus,
      eligibilityStatus: p.eligibilityStatus,
      checkedIn: true,
    })
    setShowModal(true)
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.fullName.trim()) {
      setFormError(t.validation.required)
      return
    }
    if (editingId) {
      updateParticipant(editingId, { ...form, checkedIn: true }, { actor, reason: 'Edited participant' })
    } else {
      // Check if player already exists in Global DB -> link instead of duplicating!
      const cleanName = form.fullName.trim().toLowerCase()
      const cleanSid = (form.studentId || '').trim().toLowerCase()
      const existing = globalParticipants.find(
        (gp) =>
          gp.fullName.trim().toLowerCase() === cleanName ||
          (cleanSid && gp.studentId && gp.studentId.trim().toLowerCase() === cleanSid)
      )
      if (existing) {
        if (assignedSet.has(existing.id)) {
          setFormError(`${t.v3.participants.duplicateFound}: ${existing.fullName}`)
          return
        }
        addParticipantsToTournament(activeTournament.id, [existing.id], actor)
      } else {
        addParticipant({ ...form, checkedIn: true }, { tournamentId: activeTournament.id, actor })
      }
    }
    setShowModal(false)
  }

  const handleSpreadsheetFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportError(null)
    try {
      const lower = file.name.toLowerCase()
      let headers: string[] = []
      let rows: string[][] = []
      if (lower.endsWith('.xlsx')) {
        const buf = new Uint8Array(await file.arrayBuffer())
        ;({ headers, rows } = parseXlsx(buf))
      } else {
        const text = await file.text()
        ;({ headers, rows } = parseCsv(text))
      }
      const preview = parseRegistrationSpreadsheetRows(headers, rows, participants, {
        source: lower.endsWith('.xlsx') ? 'xlsx_import' : 'csv_import',
      })
      setImportPreview(preview)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t.errors.importFailed)
    } finally {
      e.target.value = ''
    }
  }

  const confirmImport = () => {
    if (!importPreview) return
    const toLinkIds: string[] = []
    const toCreate: ParticipantInput[] = []

    for (const r of importPreview.validRows) {
      const cleanName = r.participant.fullName.trim().toLowerCase()
      const cleanSid = (r.participant.studentId || '').trim().toLowerCase()
      const match = globalParticipants.find(
        (gp) =>
          gp.fullName.trim().toLowerCase() === cleanName ||
          (cleanSid && gp.studentId && gp.studentId.trim().toLowerCase() === cleanSid)
      )
      if (match) {
        toLinkIds.push(match.id)
      } else {
        toCreate.push({
          ...r.participant,
          checkedIn: true,
          eligibilityStatus: 'verified' as EligibilityStatus,
        })
      }
    }

    if (toLinkIds.length > 0) {
      addParticipantsToTournament(activeTournament.id, toLinkIds, actor)
    }
    if (toCreate.length > 0) {
      importParticipants(toCreate, {
        tournamentId: activeTournament.id,
        actor,
        sourceLabel: 'spreadsheet',
      })
    }
    setImportPreview(null)
  }

  const handleExportCsv = () => {
    const { headers, rows } = exportParticipantsTable(participants, {
      includeSensitiveContactAndStudentId: true,
    })
    const csv = serializeCsv(headers, rows)
    downloadBlob(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `participants-${activeTournament.date}.csv`
    )
  }

  const formatGender = (g: GenderCategory) => {
    if (g === 'male') return t.v3.participants.genderMale
    if (g === 'female') return t.v3.participants.genderFemale
    if (g === 'other') return t.v3.participants.genderOther
    return t.v3.participants.genderUnspecified
  }

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Clean Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img
            src={brand.logoPath}
            alt={brand.brandTitle}
            style={{ width: '34px', height: '34px', objectFit: 'contain', borderRadius: template === 'curius' ? '50%' : '6px' }}
          />
          <div>
            <h2 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
              {t.v3.participants.tabTitle} ({summary.total})
            </h2>
            <p className="text-sm text-secondary" style={{ margin: '2px 0 0' }}>
              {activeTournament.name}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.txt" style={{ display: 'none' }} onChange={handleSpreadsheetFile} />
          <button
            type="button"
            className="btn btn-primary"
            onClick={openPicker}
            data-testid="add-existing-players-btn"
          >
            <UserPlus size={16} /> {t.v3.participants.addExistingPlayers}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={openAddNew}
            data-testid="add-participant-btn"
          >
            <Plus size={16} /> {t.v3.participants.addNewPlayer}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => fileInputRef.current?.click()}
            data-testid="import-participants-btn"
            title={t.v3.participants.importBtn}
          >
            <Upload size={15} /> {t.v3.participants.importBtn}
          </button>
          {participants.length > 0 && (
            <button type="button" className="btn btn-ghost" onClick={handleExportCsv} title={t.v3.participants.exportBtn}>
              <Download size={15} /> {t.v3.participants.exportBtn}
            </button>
          )}
        </div>
      </div>

      {/* Participant Count Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
        {[
          { label: t.v3.participants.totalCount, val: summary.total },
          { label: t.v3.participants.activeCount, val: summary.active },
          { label: t.v3.participants.menCount, val: summary.men },
          { label: t.v3.participants.womenCount, val: summary.women },
          { label: t.v3.participants.withdrawnCount, val: summary.withdrawn },
        ].map((item) => (
          <div key={item.label} className="card" style={{ padding: '12px 16px' }}>
            <div className="text-xs text-tertiary font-semibold">{item.label}</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '4px' }}>{item.val}</div>
          </div>
        ))}
      </div>

      {importError && (
        <div className="auth-error-banner" role="alert">
          {importError}
        </div>
      )}

      {/* Search & Category / Status Filters */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '36px' }}
            placeholder={t.v3.participants.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="tournament-participants-search"
          />
        </div>

        <select className="form-select" style={{ width: 'auto' }} value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)}>
          <option value="all">{t.v3.participants.allCategories}</option>
          <option value="male">{t.v3.participants.genderMale}</option>
          <option value="female">{t.v3.participants.genderFemale}</option>
          <option value="other">{t.v3.participants.genderOther}</option>
          <option value="unspecified">{t.v3.participants.genderUnspecified}</option>
        </select>

        <select className="form-select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">{t.v3.participants.allStatuses}</option>
          <option value="active">{t.v3.participants.statusActive}</option>
          <option value="withdrawn">{t.v3.participants.statusWithdrawn}</option>
        </select>
      </div>

      {/* Assigned Tournament Players Table */}
      {filtered.length === 0 ? (
        <div className="empty-state">
          <Users size={48} className="empty-state-icon" />
          <p>
            {participants.length === 0
              ? t.v3.participants.noParticipants
              : t.v3.participants.noMatchingParticipants}
          </p>
          {participants.length === 0 && globalParticipants.length > 0 && (
            <p className="text-xs text-secondary" style={{ marginTop: '4px' }}>
              {globalParticipants.length} {t.v3.participants.globalAvailableHint}
            </p>
          )}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '10px', flexWrap: 'wrap' }}>
            {participants.length > 0 ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearch('')
                  setGenderFilter('all')
                  setStatusFilter('all')
                }}
              >
                {t.v3.participants.clearFilters}
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-primary btn-sm" onClick={openPicker}>
                  <UserPlus size={14} /> {t.v3.participants.addExistingPlayers}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={openAddNew}>
                  <Plus size={14} /> {t.v3.participants.addNewPlayer}
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table w-full" data-testid="participants-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t.v3.participants.fullName}</th>
                <th>{t.v3.participants.gender}</th>
                <th>{t.v3.participants.rating}</th>
                <th>{t.v3.participants.faculty}</th>
                <th>{t.round.status}</th>
                <th style={{ textAlign: 'right' }}>{t.v3.common.actions}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, idx) => {
                const isWithdrawn = p.registrationStatus === 'withdrawn' || p.registrationStatus === 'disqualified'
                return (
                  <tr key={p.id}>
                    <td>{idx + 1}</td>
                    <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {p.fullName}
                      {p.studentId && <div className="text-xs text-tertiary">{p.studentId}</div>}
                    </td>
                    <td>{formatGender(p.gender)}</td>
                    <td>{p.rating ?? '—'}</td>
                    <td>{[p.faculty, p.university].filter(Boolean).join(' • ') || '—'}</td>
                    <td>
                      <span className={`badge ${isWithdrawn ? 'badge-error' : 'badge-success'}`}>
                        {isWithdrawn ? t.v3.participants.statusWithdrawn : t.v3.participants.statusActive}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '4px' }}>
                        <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => openEdit(p)} title={t.v3.participants.editParticipant}>
                          <Edit2 size={14} />
                        </button>
                        {isWithdrawn ? (
                          <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => reinstateParticipant(p.id, { actor })} title={t.v3.participants.reinstate}>
                            <RotateCcw size={14} />
                          </button>
                        ) : (
                          <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => { setWithdrawTarget(p); setWithdrawReason('') }} title={t.v3.participants.withdraw}>
                            <UserMinus size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-icon btn-ghost btn-sm text-error"
                          onClick={() => removeParticipantFromTournament(activeTournament.id, p.id, actor)}
                          title={t.v3.participants.removeFromTournament}
                          data-testid={`remove-participant-${p.id}`}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Existing Global Players Picker Modal */}
      {showPicker && (
        <div className="modal-overlay" onClick={() => setShowPicker(false)}>
          <div
            className="modal modal-lg"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '640px', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}
            data-testid="existing-players-picker-modal"
          >
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="modal-title" style={{ margin: 0 }}>{t.v3.participants.addExistingPlayers}</h3>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowPicker(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: '1 1 200px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                  <input
                    className="form-input"
                    style={{ paddingLeft: '32px' }}
                    placeholder={t.v3.wizard.searchPlayers}
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    data-testid="existing-players-picker-search"
                  />
                </div>
                <select
                  className="form-select"
                  style={{ width: 'auto', fontSize: '13px' }}
                  value={pickerGenderFilter}
                  onChange={(e) => setPickerGenderFilter(e.target.value)}
                >
                  <option value="all">{t.v3.participants.allCategories}</option>
                  <option value="male">{t.v3.participants.genderMale}</option>
                  <option value="female">{t.v3.participants.genderFemale}</option>
                  <option value="other">{t.v3.participants.genderOther}</option>
                  <option value="unspecified">{t.v3.participants.genderUnspecified}</option>
                </select>
                {availableGlobal.length > 0 && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={toggleSelectAllVisible} data-testid="picker-select-all-btn">
                    <CheckCircle2 size={14} /> {t.v3.participants.selectAllVisible}
                  </button>
                )}
              </div>

              {globalParticipants.length === 0 ? (
                <p className="text-sm text-secondary" style={{ margin: '12px 0' }}>{t.v3.participants.globalPlayersEmpty}</p>
              ) : availableGlobal.length === 0 ? (
                <p className="text-sm text-secondary" style={{ margin: '12px 0' }}>{t.v3.participants.noAvailableGlobalPlayers}</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {availableGlobal.map((gp) => (
                    <label
                      key={gp.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '8px 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-color)',
                        backgroundColor: pickerSelected.has(gp.id) ? 'var(--brand-violet-subtle)' : 'var(--bg-surface)',
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <input
                          type="checkbox"
                          checked={pickerSelected.has(gp.id)}
                          onChange={() => togglePickerItem(gp.id)}
                        />
                        <span>
                          <strong style={{ color: 'var(--text-primary)', fontSize: '13px' }}>{gp.fullName}</strong>
                          <span className="text-xs text-tertiary" style={{ display: 'block' }}>
                            {[gp.faculty, gp.university, gp.studentId].filter(Boolean).join(' • ') || formatGender(gp.gender)}
                          </span>
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-secondary">{gp.rating ?? '—'}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setShowPicker(false)}>
                {t.actions.cancel}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={pickerSelected.size === 0}
                onClick={confirmAddExisting}
                data-testid="confirm-add-existing-btn"
              >
                {t.v3.participants.addSelectedToTournament} ({pickerSelected.size})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add New / Edit Participant Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3 className="modal-title">
                {editingId ? t.v3.participants.editParticipant : t.v3.participants.addNewPlayer}
              </h3>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {formError && <div className="auth-error-banner">{formError}</div>}

                <div>
                  <label className="form-label">{t.v3.participants.fullName} *</label>
                  <input
                    className="form-input"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    required
                  />
                </div>

                <div className="grid-responsive-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label className="form-label">{t.v3.participants.gender}</label>
                    <select
                      className="form-select"
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value as GenderCategory })}
                    >
                      <option value="male">{t.v3.participants.genderMale}</option>
                      <option value="female">{t.v3.participants.genderFemale}</option>
                      <option value="other">{t.v3.participants.genderOther}</option>
                      <option value="unspecified">{t.v3.participants.genderUnspecified}</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">{t.v3.participants.rating}</label>
                    <input
                      type="number"
                      className="form-input"
                      value={form.rating ?? ''}
                      onChange={(e) => setForm({ ...form, rating: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                </div>

                <div className="grid-responsive-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label className="form-label">{t.v3.participants.university}</label>
                    <input
                      className="form-input"
                      value={form.university || ''}
                      onChange={(e) => setForm({ ...form, university: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">{t.v3.participants.faculty}</label>
                    <input
                      className="form-input"
                      value={form.faculty || ''}
                      onChange={(e) => setForm({ ...form, faculty: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid-responsive-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label className="form-label">{t.v3.participants.studentId}</label>
                    <input
                      className="form-input"
                      value={form.studentId || ''}
                      onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">{t.v3.participants.eligibility}</label>
                    <select
                      className="form-select"
                      value={form.eligibilityStatus}
                      onChange={(e) => setForm({ ...form, eligibilityStatus: e.target.value as EligibilityStatus })}
                    >
                      <option value="verified">{t.v3.participants.eligibleVerified}</option>
                      <option value="pending">{t.v3.participants.eligiblePending}</option>
                      <option value="ineligible">{t.v3.participants.eligibleIneligible}</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
                  {t.actions.cancel}
                </button>
                <button type="submit" className="btn btn-primary" data-testid="participant-save-btn">
                  {t.actions.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Preview Modal */}
      {importPreview && (
        <div className="modal-overlay" onClick={() => setImportPreview(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{t.v3.participants.importTitle}</h3>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="text-sm font-medium">
                + {importPreview.validRows.length} {t.v3.participants.addParticipant}
              </div>
              {importPreview.duplicates.length > 0 && (
                <div className="text-xs text-warning">
                  {t.v3.participants.duplicateFound}: {importPreview.duplicates.length}
                </div>
              )}
              {importPreview.errors.length > 0 && (
                <div className="text-xs text-error">
                  {importPreview.errors.map((er) => er.message).join(' | ')}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setImportPreview(null)}>
                {t.actions.cancel}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={confirmImport}
                disabled={importPreview.validRows.length === 0}
              >
                {t.v3.participants.importConfirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Withdraw Confirmation Modal */}
      {withdrawTarget && (
        <div className="modal-overlay" onClick={() => setWithdrawTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{t.v3.participants.withdraw}: {withdrawTarget.fullName}</h3>
            </div>
            <div className="modal-body">
              <label className="form-label">{t.v3.participants.withdrawReason}</label>
              <input
                className="form-input"
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setWithdrawTarget(null)}>
                {t.actions.cancel}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  withdrawParticipant(withdrawTarget.id, {
                    tournamentId: activeTournament.id,
                    roundNumber: activeTournament.rounds.length || 1,
                    reason: withdrawReason || t.v3.participants.statusWithdrawn,
                    actor,
                  })
                  setWithdrawTarget(null)
                }}
              >
                {t.v3.participants.withdraw}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
