import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardPaste, Trash2, Upload, Users, X } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import {
  parseBulkTeamsText,
  validateBulkTeamRows,
  type BulkTeamDraft,
} from '../../../lib/bulkPaste'
import { useWorkspaceStore } from '../../../stores/workspaceStore'

interface BulkAddTeamsModalProps {
  onClose: () => void
  onImported?: (count: number) => void
}

const SAMPLE_TEAMS = `Narxoz Knights | NK | Arman Serikov, Dias Maratov
Almaty Rooks | AR | Timur Kairatov, Nurlan Sadykov
Astana Bishops`

export default function BulkAddTeamsModal({ onClose, onImported }: BulkAddTeamsModalProps) {
  const { t } = useTranslation()
  const existingTeams = useWorkspaceStore((s) => s.globalTeams)
  const existingPlayers = useWorkspaceStore((s) => s.globalPlayers)
  const existingParticipants = useWorkspaceStore((s) => s.globalParticipants)
  const addTeam = useWorkspaceStore((s) => s.addTeam)
  const addPlayer = useWorkspaceStore((s) => s.addPlayer)
  const assignParticipantToTeam = useWorkspaceStore((s) => s.assignParticipantToTeam)

  const selectableGlobalPlayers = useMemo(() => {
    const byId = new Map<string, { id: string; name: string }>()
    for (const pt of existingParticipants) {
      byId.set(pt.id, { id: pt.id, name: pt.fullName })
    }
    for (const pl of existingPlayers) {
      if (!byId.has(pl.id)) byId.set(pl.id, { id: pl.id, name: pl.name })
    }
    return Array.from(byId.values())
  }, [existingParticipants, existingPlayers])

  const [step, setStep] = useState<'paste' | 'preview'>('paste')
  const [rawText, setRawText] = useState('')
  const [drafts, setDrafts] = useState<BulkTeamDraft[]>([])
  const [assignPickerRow, setAssignPickerRow] = useState<string | null>(null)

  const validation = useMemo(
    () => validateBulkTeamRows(drafts, existingTeams),
    [drafts, existingTeams]
  )

  const handleParse = () => {
    const parsed = parseBulkTeamsText(rawText, existingTeams, existingPlayers, existingParticipants)
    setDrafts(parsed)
    setStep('preview')
  }

  const updateRow = (rowId: string, patch: Partial<BulkTeamDraft>) => {
    setDrafts((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)))
  }

  const removeRow = (rowId: string) => {
    setDrafts((prev) => prev.filter((r) => r.rowId !== rowId))
  }

  const toggleExistingPlayer = (rowId: string, playerId: string) => {
    setDrafts((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r
        const has = r.assignedPlayerIds.includes(playerId)
        return {
          ...r,
          assignedPlayerIds: has
            ? r.assignedPlayerIds.filter((id) => id !== playerId)
            : [...r.assignedPlayerIds, playerId],
        }
      })
    )
  }

  const handleImport = () => {
    const validRows = validation.validated.filter((r) => r.valid)
    if (validRows.length === 0) return

    for (const row of validRows) {
      const teamId = addTeam({ name: row.name.trim(), code: row.code.trim().toUpperCase() })
      let nextDesk = 1

      for (const pid of row.assignedPlayerIds) {
        assignParticipantToTeam(pid, teamId, nextDesk++)
      }
      for (const memberName of row.parsedMembers) {
        addPlayer({
          teamId,
          name: memberName,
          deskNumber: nextDesk++,
        })
      }
    }

    onImported?.(validRows.length)
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal modal-lg"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '980px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        data-testid="bulk-add-teams-modal"
      >
        <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ClipboardPaste size={20} style={{ color: 'var(--brand-violet)' }} />
            <div>
              <h3 className="modal-title" style={{ margin: 0 }}>{t.v3.bulk.bulkAddTeams}</h3>
              <div className="text-xs text-tertiary" style={{ marginTop: '2px' }}>
                {step === 'paste' ? t.v3.bulk.pasteStep : t.v3.bulk.previewStep}
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={t.v3.common.close}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {step === 'paste' ? (
            <>
              <p className="text-sm text-secondary" style={{ margin: 0, lineHeight: 1.55 }}>
                {t.v3.bulk.teamsHint}
              </p>
              <textarea
                className="form-textarea"
                rows={10}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={SAMPLE_TEAMS}
                style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', minHeight: '240px', lineHeight: 1.5 }}
                data-testid="bulk-teams-textarea"
              />
            </>
          ) : (
            <>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="badge badge-success" style={{ gap: '6px', padding: '6px 12px' }} data-testid="bulk-teams-valid-count">
                  <CheckCircle2 size={14} /> {t.v3.bulk.validCount}: {validation.validCount}
                </span>
                <span className={`badge ${validation.invalidCount > 0 ? 'badge-error' : 'badge-info'}`} style={{ gap: '6px', padding: '6px 12px' }}>
                  <AlertTriangle size={14} /> {t.v3.bulk.invalidCount}: {validation.invalidCount}
                </span>
                {validation.duplicateCount > 0 && (
                  <span className="badge badge-warning" style={{ gap: '6px', padding: '6px 12px' }}>
                    {t.v3.bulk.duplicateCount}: {validation.duplicateCount}
                  </span>
                )}
              </div>

              <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: '10px' }}>
                <table className="table w-full" style={{ fontSize: '12px' }} data-testid="bulk-teams-preview-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th style={{ minWidth: '170px' }}>{t.team.name} *</th>
                      <th style={{ width: '95px' }}>{t.v3.bulk.teamCode} *</th>
                      <th style={{ minWidth: '220px' }}>{t.v3.bulk.teamMembers}</th>
                      <th style={{ minWidth: '190px' }}>{t.v3.bulk.assignExistingPlayers}</th>
                      <th style={{ minWidth: '100px' }}>{t.round.status}</th>
                      <th style={{ width: '44px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation.validated.map((row, idx) => (
                      <tr
                        key={row.rowId}
                        style={!row.valid ? { backgroundColor: 'rgba(239, 68, 68, 0.06)' } : undefined}
                      >
                        <td>{idx + 1}</td>
                        <td>
                          <input
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: '12px' }}
                            value={row.name}
                            onChange={(e) => updateRow(row.rowId, { name: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className="form-input uppercase"
                            maxLength={5}
                            style={{ padding: '5px 8px', fontSize: '12px', fontFamily: 'var(--font-mono)' }}
                            value={row.code}
                            onChange={(e) => updateRow(row.rowId, { code: e.target.value.toUpperCase() })}
                          />
                        </td>
                        <td>
                          <input
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: '12px' }}
                            value={row.membersText}
                            onChange={(e) => updateRow(row.rowId, { membersText: e.target.value })}
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-xs"
                              onClick={() => setAssignPickerRow(assignPickerRow === row.rowId ? null : row.rowId)}
                              disabled={selectableGlobalPlayers.length === 0}
                            >
                              <Users size={12} /> {row.assignedPlayerIds.length} selected
                            </button>
                            {assignPickerRow === row.rowId && selectableGlobalPlayers.length > 0 && (
                              <div
                                style={{
                                  maxHeight: '120px',
                                  overflowY: 'auto',
                                  padding: '6px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--border-color)',
                                  backgroundColor: 'var(--bg-elevated)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '4px',
                                }}
                              >
                                {selectableGlobalPlayers.map((pl) => (
                                  <label key={pl.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', cursor: 'pointer' }}>
                                    <input
                                      type="checkbox"
                                      checked={row.assignedPlayerIds.includes(pl.id)}
                                      onChange={() => toggleExistingPlayer(row.rowId, pl.id)}
                                    />
                                    <span>{pl.name}</span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          {row.valid ? (
                            <span className="badge badge-success">{t.v3.bulk.validCount}</span>
                          ) : row.isDuplicate ? (
                            <span className="badge badge-warning">{t.v3.bulk.duplicateLabel}</span>
                          ) : (
                            <span className="badge badge-error">{t.v3.bulk.missingName}</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-icon btn-ghost btn-sm text-error"
                            onClick={() => removeRow(row.rowId)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {step === 'preview' ? (
            <button type="button" className="btn btn-ghost" onClick={() => setStep('paste')}>
              {t.v3.bulk.editPaste}
            </button>
          ) : (
            <span />
          )}

          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t.actions.cancel}
            </button>
            {step === 'paste' ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleParse}
                disabled={!rawText.trim()}
                data-testid="bulk-teams-preview-btn"
              >
                {t.v3.bulk.parsePreview}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleImport}
                disabled={validation.validCount === 0}
                data-testid="bulk-teams-import-btn"
              >
                <Upload size={15} /> {t.v3.bulk.importValidTeams} ({validation.validCount})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
