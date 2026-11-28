import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, ClipboardPaste, Plus, Search, UserPlus, Users, X } from 'lucide-react'
import { useTranslation } from '../../i18n'
import {
  parseBulkPlayersText,
  validateBulkPlayerRows,
  type BulkPlayerDraft,
} from '../../lib/bulkPaste'
import type { GenderCategory, Participant, Player, Team } from '../../types'

interface WizardParticipantsSectionProps {
  tournamentType: 'individual' | 'team'
  globalParticipants: Participant[]
  selectedParticipantIds: string[]
  stagedCheckedIds?: string[]
  pendingDrafts: BulkPlayerDraft[]
  onChangeParticipantIds: (ids: string[]) => void
  onChangeStagedCheckedIds?: (ids: string[]) => void
  onChangePendingDrafts: (drafts: BulkPlayerDraft[]) => void
  globalTeams: Team[]
  globalPlayers: Player[]
  selectedTeamIds: string[]
  onToggleTeam: (teamId: string) => void
}

export default function WizardParticipantsSection({
  tournamentType,
  globalParticipants,
  selectedParticipantIds,
  stagedCheckedIds,
  pendingDrafts,
  onChangeParticipantIds,
  onChangeStagedCheckedIds,
  onChangePendingDrafts,
  globalTeams,
  globalPlayers,
  selectedTeamIds,
  onToggleTeam,
}: WizardParticipantsSectionProps) {
  const { t, tr } = useTranslation()
  const [expanded, setExpanded] = useState(tournamentType === 'team')
  useEffect(() => {
    if (tournamentType === 'team') setExpanded(true)
  }, [tournamentType])
  const [search, setSearch] = useState('')
  const [localCheckedIds, setLocalCheckedIds] = useState<string[]>([])
  const checkedList = stagedCheckedIds ?? localCheckedIds
  const checkedIds = useMemo(() => new Set(checkedList), [checkedList])
  const setCheckedList = (nextIds: string[]) => {
    if (onChangeStagedCheckedIds) onChangeStagedCheckedIds(nextIds)
    else setLocalCheckedIds(nextIds)
  }
  const [showBulk, setShowBulk] = useState(false)
  const [bulkText, setBulkText] = useState('')

  // Quick Add single player fields
  const [quickName, setQuickName] = useState('')
  const [quickGender, setQuickGender] = useState<GenderCategory>('unspecified')
  const [quickRating, setQuickRating] = useState('')
  const [quickError, setQuickError] = useState<string | null>(null)

  const selectedSet = useMemo(() => new Set(selectedParticipantIds), [selectedParticipantIds])

  const totalCount =
    tournamentType === 'individual'
      ? selectedParticipantIds.length + pendingDrafts.length
      : selectedTeamIds.length

  const teamRosterTotal = useMemo(() => {
    const selTeams = new Set(selectedTeamIds)
    return globalPlayers.filter((p) => selTeams.has(p.teamId)).length
  }, [globalPlayers, selectedTeamIds])

  const availableGlobal = useMemo(() => {
    const q = search.trim().toLowerCase()
    return globalParticipants.filter((p) => {
      if (selectedSet.has(p.id)) return false
      if (!q) return true
      return (
        p.fullName.toLowerCase().includes(q) ||
        (p.studentId || '').toLowerCase().includes(q) ||
        (p.faculty || '').toLowerCase().includes(q)
      )
    })
  }, [globalParticipants, selectedSet, search])

  const selectedExisting = useMemo(
    () =>
      selectedParticipantIds
        .map((id) => globalParticipants.find((p) => p.id === id))
        .filter((p): p is Participant => Boolean(p)),
    [selectedParticipantIds, globalParticipants]
  )

  const toggleChecked = (id: string) => {
    const next = new Set(checkedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setCheckedList(Array.from(next))
  }

  const handleAddChecked = () => {
    if (checkedList.length === 0) return
    const merged = Array.from(new Set([...selectedParticipantIds, ...checkedList]))
    onChangeParticipantIds(merged)
    setCheckedList([])
  }

  const handleQuickAdd = () => {
    const clean = quickName.trim()
    if (!clean) {
      setQuickError(t.v3.bulk.missingName)
      return
    }
    const lower = clean.toLowerCase()
    const dupGlobal = globalParticipants.find((p) => p.fullName.trim().toLowerCase() === lower)
    if (dupGlobal) {
      // Reference existing global participant instead of duplicating
      if (!selectedSet.has(dupGlobal.id)) {
        onChangeParticipantIds([...selectedParticipantIds, dupGlobal.id])
      }
      setQuickName('')
      setQuickRating('')
      setQuickError(null)
      return
    }
    const dupPending = pendingDrafts.some((d) => d.fullName.trim().toLowerCase() === lower)
    if (dupPending) {
      setQuickError(t.v3.bulk.duplicateLabel)
      return
    }
    onChangePendingDrafts([
      ...pendingDrafts,
      {
        rowId: `wiz-q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fullName: clean,
        studentId: '',
        gender: quickGender,
        university: '',
        faculty: '',
        academicYear: '',
        rating: quickRating.trim(),
        eligibilityStatus: 'verified',
      },
    ])
    setQuickName('')
    setQuickRating('')
    setQuickError(null)
  }

  const bulkAnalysis = useMemo(() => {
    if (!bulkText.trim()) return null
    const parsed = parseBulkPlayersText(bulkText)

    const matchedIds: string[] = []
    const unmatchedRows: BulkPlayerDraft[] = []
    const seenMatched = new Set<string>()
    let alreadySelectedCount = 0

    for (const row of parsed) {
      const cleanName = row.fullName.trim().toLowerCase()
      const cleanSid = row.studentId.trim().toLowerCase()
      const existingGlobal = globalParticipants.find(
        (gp) =>
          (cleanName && gp.fullName.trim().toLowerCase() === cleanName) ||
          (cleanSid && gp.studentId && gp.studentId.trim().toLowerCase() === cleanSid)
      )
      if (existingGlobal) {
        if (selectedSet.has(existingGlobal.id) || seenMatched.has(existingGlobal.id)) {
          alreadySelectedCount++
        } else {
          seenMatched.add(existingGlobal.id)
          matchedIds.push(existingGlobal.id)
        }
      } else {
        unmatchedRows.push(row)
      }
    }

    // Validate new rows against already-selected & pending drafts
    const pseudoExisting: Participant[] = [
      ...selectedExisting,
      ...pendingDrafts.map((d) => ({
        id: d.rowId,
        fullName: d.fullName,
        studentId: d.studentId || undefined,
        gender: d.gender,
        registeredAt: '',
        registrationStatus: 'registered' as const,
        eligibilityStatus: d.eligibilityStatus,
        checkedIn: true,
        createdAt: '',
        updatedAt: '',
      })),
    ]
    const validation = validateBulkPlayerRows(unmatchedRows, pseudoExisting)
    return {
      matchedIds,
      newDrafts: validation.validated.filter((r) => r.valid),
      invalidCount: validation.invalidCount + alreadySelectedCount,
      totalAddable: matchedIds.length + validation.validCount,
    }
  }, [bulkText, globalParticipants, selectedSet, selectedExisting, pendingDrafts])

  const handleAddBulkValid = () => {
    if (!bulkAnalysis || bulkAnalysis.totalAddable === 0) return
    if (bulkAnalysis.matchedIds.length > 0) {
      onChangeParticipantIds(Array.from(new Set([...selectedParticipantIds, ...bulkAnalysis.matchedIds])))
    }
    if (bulkAnalysis.newDrafts.length > 0) {
      onChangePendingDrafts([...pendingDrafts, ...bulkAnalysis.newDrafts])
    }
    setBulkText('')
    setShowBulk(false)
  }

  return (
    <div
      style={{
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        backgroundColor: 'var(--bg-elevated)',
        overflow: 'hidden',
      }}
      data-testid="wizard-participants-section"
    >
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        data-testid="wizard-participants-toggle"
        style={{
          width: '100%',
          padding: '12px 14px',
          background: 'transparent',
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          color: 'var(--text-primary)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '13px' }}>
          <Users size={16} style={{ color: 'var(--brand-violet)' }} />
          <span>
            {t.v3.wizard.participantsSection} ({totalCount}
            {tournamentType === 'team' ? ` ${t.v3.nav.teams}, ${teamRosterTotal} ${t.common.players}` : ''})
          </span>
        </div>
        {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>

      {expanded && (
        <div style={{ padding: '14px', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '12px', backgroundColor: 'var(--bg-surface)' }}>
          {tournamentType === 'team' ? (
            <div>
              <label className="form-label">{tr('team.title')} ({selectedTeamIds.length})</label>
              {globalTeams.length === 0 ? (
                <p className="text-xs text-secondary">{tr('common.createTeamsFirst')}</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px', maxHeight: '160px', overflowY: 'auto' }}>
                  {globalTeams.map((tm) => {
                    const count = globalPlayers.filter((p) => p.teamId === tm.id).length
                    return (
                      <label
                        key={tm.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '8px 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          cursor: 'pointer',
                          fontSize: '13px',
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <input
                            type="checkbox"
                            checked={selectedTeamIds.includes(tm.id)}
                            onChange={() => onToggleTeam(tm.id)}
                          />
                          <span>{tm.name}</span>
                        </span>
                        <span className="text-xs text-tertiary">{count}</span>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Select Existing Players */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px', flexWrap: 'wrap' }}>
                  <label className="form-label" style={{ marginBottom: 0 }}>
                    {t.v3.wizard.selectExistingPlayers} ({availableGlobal.length})
                  </label>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {availableGlobal.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => {
                          const allSelected = availableGlobal.every((p) => checkedIds.has(p.id))
                          if (allSelected) {
                            setCheckedList([])
                          } else {
                            setCheckedList(availableGlobal.map((p) => p.id))
                          }
                        }}
                        data-testid="wizard-select-all-btn"
                      >
                        {t.v3.participants.selectAllVisible}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={checkedIds.size === 0}
                      onClick={handleAddChecked}
                      data-testid="wizard-add-selected-btn"
                    >
                      <Plus size={12} /> {t.v3.wizard.addSelected} ({checkedIds.size})
                    </button>
                  </div>
                </div>

                <div style={{ position: 'relative', marginBottom: '8px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: '32px', paddingTop: '7px', paddingBottom: '7px', fontSize: '12px' }}
                    placeholder={t.v3.wizard.searchPlayers}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    data-testid="wizard-player-search"
                  />
                </div>

                {availableGlobal.length > 0 && (
                  <div style={{ maxHeight: '130px', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '6px' }}>
                    {availableGlobal.map((p) => (
                      <label
                        key={p.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '6px 8px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          cursor: 'pointer',
                          fontSize: '12px',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checkedIds.has(p.id)}
                          onChange={() => toggleChecked(p.id)}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                          {p.fullName}
                        </span>
                        {p.rating && <span className="text-xs text-tertiary">{p.rating}</span>}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick Add Single Player + Bulk Paste Toggle */}
              <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <span className="form-label" style={{ marginBottom: 0 }}>{t.v3.wizard.quickAddPlayer}</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => setShowBulk((b) => !b)}
                    data-testid="wizard-bulk-paste-toggle"
                  >
                    <ClipboardPaste size={12} /> {t.v3.wizard.bulkPasteInline}
                  </button>
                </div>

                {quickError && <div className="text-xs text-error mb-xs">{quickError}</div>}

                <div className="wizard-participants-quick-grid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 90px auto', gap: '6px', alignItems: 'center' }}>
                  <input
                    type="text"
                    className="form-input"
                    style={{ padding: '6px 10px', fontSize: '12px' }}
                    placeholder={t.v3.participants.fullName}
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    data-testid="wizard-quick-name"
                  />
                  <select
                    className="form-select"
                    style={{ padding: '6px 8px', fontSize: '12px' }}
                    value={quickGender}
                    onChange={(e) => setQuickGender(e.target.value as GenderCategory)}
                  >
                    <option value="male">{t.v3.participants.genderMale}</option>
                    <option value="female">{t.v3.participants.genderFemale}</option>
                    <option value="other">{t.v3.participants.genderOther}</option>
                    <option value="unspecified">{t.v3.participants.genderUnspecified}</option>
                  </select>
                  <input
                    type="number"
                    className="form-input"
                    style={{ padding: '6px 8px', fontSize: '12px' }}
                    placeholder={t.v3.participants.rating}
                    value={quickRating}
                    onChange={(e) => setQuickRating(e.target.value)}
                  />
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleQuickAdd} data-testid="wizard-quick-add-btn">
                    <UserPlus size={14} />
                  </button>
                </div>

                {showBulk && (
                  <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <textarea
                      className="form-textarea"
                      rows={4}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={t.v3.bulk.playersHint}
                      style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}
                      data-testid="wizard-bulk-textarea"
                    />
                    {bulkAnalysis && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="text-secondary">
                          {bulkAnalysis.matchedIds.length > 0 && (
                            <>{t.v3.bulk.matchedExistingCount}: <strong>{bulkAnalysis.matchedIds.length}</strong> • </>
                          )}
                          {t.v3.bulk.validCount}: <strong>{bulkAnalysis.newDrafts.length}</strong> • {t.v3.bulk.invalidCount}: <strong>{bulkAnalysis.invalidCount}</strong>
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          disabled={bulkAnalysis.totalAddable === 0}
                          onClick={handleAddBulkValid}
                          data-testid="wizard-bulk-add-btn"
                        >
                          <Plus size={12} /> {t.v3.wizard.addValidPlayers} ({bulkAnalysis.totalAddable})
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Selected Participants Preview */}
              <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '10px' }}>
                <div className="form-label" style={{ marginBottom: '6px' }}>
                  {t.v3.wizard.selectedParticipants} ({totalCount})
                </div>
                {totalCount === 0 ? (
                  <p className="text-xs text-tertiary" style={{ margin: 0 }}>{t.v3.wizard.noPlayersSelected}</p>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '110px', overflowY: 'auto' }} data-testid="wizard-selected-list">
                    {selectedExisting.map((p) => (
                      <span
                        key={p.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 8px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-color)',
                          fontSize: '12px',
                        }}
                      >
                        <span>{p.fullName}</span>
                        <button
                          type="button"
                          onClick={() => onChangeParticipantIds(selectedParticipantIds.filter((id) => id !== p.id))}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)', display: 'flex', padding: 0 }}
                          aria-label={`Remove ${p.fullName}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                    {pendingDrafts.map((d) => (
                      <span
                        key={d.rowId}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 8px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--brand-violet-subtle)',
                          border: '1px solid var(--brand-violet)',
                          fontSize: '12px',
                        }}
                      >
                        <span>{d.fullName}</span>
                        <span className="badge badge-info" style={{ fontSize: '9px', padding: '1px 5px' }}>{t.v3.wizard.newBadge}</span>
                        <button
                          type="button"
                          onClick={() => onChangePendingDrafts(pendingDrafts.filter((x) => x.rowId !== d.rowId))}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)', display: 'flex', padding: 0 }}
                          aria-label={`Remove ${d.fullName}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
