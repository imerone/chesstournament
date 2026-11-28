import { useMemo, useState } from 'react'
import { CheckCircle2, ClipboardPaste, Edit2, Eye, Plus, Search, Trash2, Trophy, UserCheck, Users, X } from 'lucide-react'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import { useTranslation } from '../../../i18n'
import { detectDuplicateParticipant } from '../../../lib/registration'
import type { EligibilityStatus, GenderCategory, Participant, ParticipantInput } from '../../../types'
import BulkAddPlayersModal from './BulkAddPlayersModal'

const EMPTY_FORM: ParticipantInput = {
  fullName: '',
  studentId: '',
  university: 'Narxoz University',
  faculty: '',
  academicYear: 1,
  gender: 'unspecified',
  rating: undefined,
  fideId: '',
  email: '',
  phone: '',
  registrationSource: 'manual',
  registrationStatus: 'registered',
  eligibilityStatus: 'pending',
  checkedIn: false,
}

export default function GlobalParticipantsTab() {
  const { t } = useTranslation()
  const participants = useWorkspaceStore((s) => s.globalParticipants)
  const workspaces = useWorkspaceStore((s) => s.workspaces)
  const globalTeams = useWorkspaceStore((s) => s.globalTeams)
  const addParticipant = useWorkspaceStore((s) => s.addParticipant)
  const updateParticipant = useWorkspaceStore((s) => s.updateParticipant)
  const deleteParticipant = useWorkspaceStore((s) => s.deleteParticipant)

  const [search, setSearch] = useState('')
  const [genderFilter, setGenderFilter] = useState<'all' | GenderCategory>('all')
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | EligibilityStatus>('all')
  const [showModal, setShowModal] = useState(false)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [detailTarget, setDetailTarget] = useState<Participant | null>(null)
  const [bulkNotice, setBulkNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<Participant | null>(null)
  const [form, setForm] = useState<ParticipantInput>(EMPTY_FORM)
  const [error, setError] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return participants.filter((p) => {
      if (genderFilter !== 'all' && p.gender !== genderFilter) return false
      if (eligibilityFilter !== 'all' && p.eligibilityStatus !== eligibilityFilter) return false
      if (!q) return true
      return (
        p.fullName.toLowerCase().includes(q) ||
        (p.studentId || '').toLowerCase().includes(q) ||
        (p.university || '').toLowerCase().includes(q) ||
        (p.faculty || '').toLowerCase().includes(q)
      )
    })
  }, [participants, search, genderFilter, eligibilityFilter])

  const openAdd = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM })
    setError(null)
    setShowModal(true)
  }

  const openEdit = (p: Participant) => {
    setEditing(p)
    setForm({
      fullName: p.fullName,
      studentId: p.studentId || '',
      university: p.university || '',
      faculty: p.faculty || '',
      academicYear: p.academicYear ?? 1,
      gender: p.gender,
      rating: p.rating,
      fideId: p.fideId || '',
      email: p.email || '',
      phone: p.phone || '',
      registrationSource: p.registrationSource || 'manual',
      registrationStatus: p.registrationStatus,
      eligibilityStatus: p.eligibilityStatus,
      checkedIn: p.checkedIn,
    })
    setError(null)
    setShowModal(true)
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.fullName.trim()) {
      setError(t.v3.common.fullNameRequired)
      return
    }
    const dup = detectDuplicateParticipant(form, participants, editing?.id)
    if (dup) {
      setError(`${t.v3.participants.duplicateFound}: ${dup.participant.fullName}`)
      return
    }
    if (editing) {
      updateParticipant(editing.id, form, { reason: 'Updated in Global Participants Directory' })
    } else {
      addParticipant(form, { reason: 'Added in Global Participants Directory' })
    }
    setShowModal(false)
  }

  return (
    <div>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-md mb-lg">
        <div className="flex flex-wrap items-center gap-sm flex-1">
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
            <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '36px' }}
              placeholder={t.v3.common.searchDirectory}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-select"
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'all' | GenderCategory)}
            style={{ width: 'auto' }}
          >
            <option value="all">{t.v3.participants.allCategories}</option>
            <option value="male">{t.v3.participants.genderMale}</option>
            <option value="female">{t.v3.participants.genderFemale}</option>
            <option value="other">{t.v3.participants.genderOther}</option>
            <option value="unspecified">{t.v3.participants.genderUnspecified}</option>
          </select>
          <select
            className="form-select"
            value={eligibilityFilter}
            onChange={(e) => setEligibilityFilter(e.target.value as 'all' | EligibilityStatus)}
            style={{ width: 'auto' }}
          >
            <option value="all">{t.v3.bulk.allEligibility}</option>
            <option value="verified">{t.v3.participants.eligibleVerified}</option>
            <option value="pending">{t.v3.participants.eligiblePending}</option>
            <option value="ineligible">{t.v3.participants.eligibleIneligible}</option>
          </select>
        </div>

        <div className="flex gap-sm flex-wrap">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowBulkModal(true)}
            data-testid="players-page-bulk-add-btn"
          >
            <ClipboardPaste size={16} />
            {t.v3.bulk.bulkAddPlayers}
          </button>
          <button type="button" className="btn btn-primary" onClick={openAdd} data-testid="add-participant-single-btn">
            <Plus size={16} />
            {t.v3.participants.addParticipant}
          </button>
        </div>
      </div>

      {bulkNotice && (
        <div className="card mb-md" style={{ padding: '12px 16px', borderLeft: '4px solid var(--success)', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--success)' }}>
          <CheckCircle2 size={16} />
          <span className="text-sm font-semibold">{bulkNotice}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '20px' }}>
        <div className="card" style={{ padding: '14px 18px' }}>
          <div className="text-xs text-tertiary font-semibold uppercase">{t.v3.common.totalDirectory}</div>
          <div className="text-2xl font-bold mt-xs">{participants.length}</div>
        </div>
        <div className="card" style={{ padding: '14px 18px' }}>
          <div className="text-xs text-tertiary font-semibold uppercase">{t.v3.common.menWomen}</div>
          <div className="text-2xl font-bold mt-xs">
            {participants.filter((p) => p.gender === 'male').length} / {participants.filter((p) => p.gender === 'female').length}
          </div>
        </div>
        <div className="card" style={{ padding: '14px 18px' }}>
          <div className="text-xs text-tertiary font-semibold uppercase">{t.v3.common.eligibleVerified}</div>
          <div className="text-2xl font-bold mt-xs">{participants.filter((p) => p.eligibilityStatus === 'verified').length}</div>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="card text-center" style={{ padding: '48px 20px' }}>
          <Users size={40} className="mx-auto mb-sm text-tertiary" />
          <p className="m-0 text-secondary">{t.v3?.participants?.noParticipants || 'No participants found.'}</p>
        </div>
      ) : (
        <div className="card table-container" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table w-full">
            <thead>
              <tr>
                <th>{t.v3?.participants?.fullName || 'Full Name'}</th>
                <th>{t.v3?.participants?.studentId || 'Student ID'}</th>
                <th>{t.v3?.participants?.gender || 'Category'}</th>
                <th>{t.v3?.participants?.university || 'University / Faculty'}</th>
                <th>{t.v3?.participants?.academicYear || 'Year'}</th>
                <th>{t.v3?.participants?.rating || 'Rating'}</th>
                <th>{t.v3?.participants?.eligibility || 'Eligibility'}</th>
                <th style={{ textAlign: 'right' }}>{t.actions?.edit || 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td className="font-semibold">
                    <button
                      type="button"
                      onClick={() => setDetailTarget(p)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        font: 'inherit',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        textAlign: 'left',
                      }}
                    >
                      <span>{p.fullName}</span>
                      {p.checkedIn && <UserCheck size={14} className="text-success" />}
                    </button>
                  </td>
                  <td>{p.studentId || '—'}</td>
                  <td>
                    <span className="badge badge-info" style={{ textTransform: 'capitalize' }}>
                      {p.gender}
                    </span>
                  </td>
                  <td>{[p.university, p.faculty].filter(Boolean).join(' / ') || '—'}</td>
                  <td>{p.academicYear ?? '—'}</td>
                  <td>{p.rating ?? '—'}</td>
                  <td>
                    <span
                      className={`badge ${
                        p.eligibilityStatus === 'verified'
                          ? 'badge-success'
                          : p.eligibilityStatus === 'ineligible'
                            ? 'badge-error'
                            : 'badge-warning'
                      }`}
                    >
                      {p.eligibilityStatus}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div className="flex justify-end gap-xs">
                      <button className="btn btn-icon btn-ghost btn-sm" onClick={() => setDetailTarget(p)} title={t.v3.bulk.viewDetails}>
                        <Eye size={14} />
                      </button>
                      <button className="btn btn-icon btn-ghost btn-sm" onClick={() => openEdit(p)} title={t.actions.edit}>
                        <Edit2 size={14} />
                      </button>
                      <button
                        className="btn btn-icon btn-ghost btn-sm text-error"
                        onClick={() => deleteParticipant(p.id, { reason: 'Deleted from Global Directory' })}
                        title={t.actions.delete}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{editing ? t.v3.participants.editParticipant : t.v3.participants.addParticipant}</h3>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body grid gap-sm">
                {error && <div className="text-error text-xs font-semibold">{error}</div>}
                <div>
                  <label className="form-label">{t.v3.participants.fullName} *</label>
                  <input
                    className="form-input"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-sm">
                  <div>
                    <label className="form-label">{t.v3.participants.studentId}</label>
                    <input
                      className="form-input"
                      value={form.studentId || ''}
                      onChange={(e) => setForm({ ...form, studentId: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label">{t.v3.participants.gender} *</label>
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
                </div>
                <div className="grid grid-cols-2 gap-sm">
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
                <div className="grid grid-cols-3 gap-sm">
                  <div>
                    <label className="form-label">{t.v3.participants.academicYear}</label>
                    <input
                      type="number"
                      className="form-input"
                      value={form.academicYear ?? 1}
                      onChange={(e) => setForm({ ...form, academicYear: Number(e.target.value) })}
                    />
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
                  <div>
                    <label className="form-label">{t.v3.common.eligibilityStatus}</label>
                    <select
                      className="form-select"
                      value={form.eligibilityStatus}
                      onChange={(e) => setForm({ ...form, eligibilityStatus: e.target.value as EligibilityStatus })}
                    >
                      <option value="pending">{t.v3.participants.eligiblePending}</option>
                      <option value="verified">{t.v3.participants.eligibleVerified}</option>
                      <option value="ineligible">{t.v3.participants.eligibleIneligible}</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setShowModal(false)}>
                  {t.actions?.cancel || 'Cancel'}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t.actions?.save || 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Player Detail Modal */}
      {detailTarget && (
        <div className="modal-overlay" onClick={() => setDetailTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }} data-testid="player-detail-modal">
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="modal-title" style={{ margin: 0 }}>{t.v3.bulk.playerProfile}</h3>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setDetailTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)' }}>{detailTarget.fullName}</div>
                <div className="text-xs text-tertiary" style={{ marginTop: '2px' }}>
                  {[detailTarget.university, detailTarget.faculty, detailTarget.studentId ? `ID: ${detailTarget.studentId}` : null].filter(Boolean).join(' • ') || '—'}
                </div>
              </div>

              <div className="grid-responsive-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '10px' }}>
                <div className="card" style={{ padding: '10px 12px' }}>
                  <div className="text-xs text-tertiary">{t.v3.participants.gender}</div>
                  <div className="font-bold text-sm" style={{ textTransform: 'capitalize' }}>{detailTarget.gender}</div>
                </div>
                <div className="card" style={{ padding: '10px 12px' }}>
                  <div className="text-xs text-tertiary">{t.v3.participants.rating}</div>
                  <div className="font-bold text-sm">{detailTarget.rating ?? '—'}</div>
                </div>
                <div className="card" style={{ padding: '10px 12px' }}>
                  <div className="text-xs text-tertiary">{t.v3.participants.eligibility}</div>
                  <div className="font-bold text-sm" style={{ textTransform: 'capitalize' }}>{detailTarget.eligibilityStatus}</div>
                </div>
              </div>

              {detailTarget.teamId && (
                <div className="text-sm text-secondary">
                  {t.v3.standings.team}: <strong>{globalTeams.find((tm) => tm.id === detailTarget.teamId)?.name || '—'}</strong>
                  {detailTarget.deskNumber ? ` (${t.v3.common.desk} ${detailTarget.deskNumber})` : ''}
                </div>
              )}

              <div>
                <div className="text-xs text-tertiary font-semibold uppercase mb-xs">{t.v3.bulk.tournamentHistory}</div>
                {(() => {
                  const joined = workspaces.filter((ws) =>
                    (ws.tournament.participantIds || []).includes(detailTarget.id)
                  )
                  if (joined.length === 0) {
                    return <div className="text-xs text-secondary">{t.v3.bulk.noTournamentsYet}</div>
                  }
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {joined.map((ws) => (
                        <div key={ws.tournament.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                          <span className="text-sm font-medium flex items-center gap-xs">
                            <Trophy size={13} style={{ color: 'var(--brand-violet)' }} /> {ws.tournament.name}
                          </span>
                          <span className="text-xs text-tertiary">{ws.tournament.date}</span>
                        </div>
                      ))}
                    </div>
                  )
                })()}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => { const d = detailTarget; setDetailTarget(null); openEdit(d) }}>
                <Edit2 size={14} /> {t.actions.edit}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setDetailTarget(null)}>
                {t.v3.common.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Add Modal */}
      {showBulkModal && (
        <BulkAddPlayersModal
          onClose={() => setShowBulkModal(false)}
          onImported={(count) => {
            setBulkNotice(`${t.v3.bulk.importedBanner}: ${count}`)
            setTimeout(() => setBulkNotice(null), 4000)
          }}
        />
      )}
    </div>
  )
}
