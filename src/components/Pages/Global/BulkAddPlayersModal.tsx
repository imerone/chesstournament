import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardPaste, Trash2, Upload, X } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import {
  bulkDraftToParticipantInput,
  parseBulkPlayersText,
  validateBulkPlayerRows,
  type BulkPlayerDraft,
} from '../../../lib/bulkPaste'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import type { EligibilityStatus, GenderCategory } from '../../../types'

interface BulkAddPlayersModalProps {
  onClose: () => void
  onImported?: (count: number) => void
}

const SAMPLE_PLACEHOLDER = `Method A (one player per line):
Aigerim Nurlanova
Bekzat Tolegen

Method B (Tab / CSV / multi-space in exact column order):
Kanat Kenisov\t12345\tMen\tNarxoz\tDMD\t4\t1500\tVerified
Daniyar Smagulov\t12346\tMen\tNarxoz\tIT\t1\t1200\tPending`

export default function BulkAddPlayersModal({ onClose, onImported }: BulkAddPlayersModalProps) {
  const { t } = useTranslation()
  const existingParticipants = useWorkspaceStore((s) => s.globalParticipants)
  const importParticipants = useWorkspaceStore((s) => s.importParticipants)

  const [step, setStep] = useState<'paste' | 'preview'>('paste')
  const [rawText, setRawText] = useState('')
  const [drafts, setDrafts] = useState<BulkPlayerDraft[]>([])

  const validation = useMemo(
    () => validateBulkPlayerRows(drafts, existingParticipants),
    [drafts, existingParticipants]
  )

  const handleParse = () => {
    const parsed = parseBulkPlayersText(rawText)
    setDrafts(parsed)
    setStep('preview')
  }

  const updateRow = (rowId: string, patch: Partial<BulkPlayerDraft>) => {
    setDrafts((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)))
  }

  const removeRow = (rowId: string) => {
    setDrafts((prev) => prev.filter((r) => r.rowId !== rowId))
  }

  const handleImport = () => {
    const validRows = validation.validated.filter((r) => r.valid)
    if (validRows.length === 0) return
    importParticipants(validRows.map(bulkDraftToParticipantInput), {
      sourceLabel: 'bulk_paste',
    })
    onImported?.(validRows.length)
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal modal-lg"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '1040px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        data-testid="bulk-add-players-modal"
      >
        <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ClipboardPaste size={20} style={{ color: 'var(--brand-violet)' }} />
            <div>
              <h3 className="modal-title" style={{ margin: 0 }}>{t.v3.bulk.bulkAddPlayers}</h3>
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
                {t.v3.bulk.playersHint}
              </p>
              <textarea
                className="form-textarea"
                rows={12}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={SAMPLE_PLACEHOLDER}
                style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', minHeight: '260px', lineHeight: 1.5 }}
                data-testid="bulk-players-textarea"
              />
            </>
          ) : (
            <>
              {/* Validation Summary Bar */}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="badge badge-success" style={{ gap: '6px', padding: '6px 12px' }} data-testid="bulk-players-valid-count">
                  <CheckCircle2 size={14} /> {t.v3.bulk.validCount}: {validation.validCount}
                </span>
                <span className={`badge ${validation.invalidCount > 0 ? 'badge-error' : 'badge-info'}`} style={{ gap: '6px', padding: '6px 12px' }} data-testid="bulk-players-invalid-count">
                  <AlertTriangle size={14} /> {t.v3.bulk.invalidCount}: {validation.invalidCount}
                </span>
                {validation.duplicateCount > 0 && (
                  <span className="badge badge-warning" style={{ gap: '6px', padding: '6px 12px' }}>
                    {t.v3.bulk.duplicateCount}: {validation.duplicateCount}
                  </span>
                )}
              </div>

              {/* Editable Preview Table */}
              <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: '10px' }}>
                <table className="table w-full" style={{ fontSize: '12px' }} data-testid="bulk-players-preview-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th style={{ minWidth: '170px' }}>{t.v3.participants.fullName} *</th>
                      <th style={{ minWidth: '95px' }}>{t.v3.participants.studentId}</th>
                      <th style={{ minWidth: '110px' }}>{t.v3.participants.gender}</th>
                      <th style={{ minWidth: '120px' }}>{t.v3.participants.university}</th>
                      <th style={{ minWidth: '100px' }}>{t.v3.participants.faculty}</th>
                      <th style={{ width: '70px' }}>{t.v3.participants.academicYear}</th>
                      <th style={{ width: '80px' }}>{t.v3.participants.rating}</th>
                      <th style={{ minWidth: '110px' }}>{t.v3.participants.eligibility}</th>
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
                            value={row.fullName}
                            onChange={(e) => updateRow(row.rowId, { fullName: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: '12px' }}
                            value={row.studentId}
                            onChange={(e) => updateRow(row.rowId, { studentId: e.target.value })}
                          />
                        </td>
                        <td>
                          <select
                            className="form-select"
                            style={{ padding: '5px 6px', fontSize: '12px' }}
                            value={row.gender}
                            onChange={(e) => updateRow(row.rowId, { gender: e.target.value as GenderCategory })}
                          >
                            <option value="male">{t.v3.participants.genderMale}</option>
                            <option value="female">{t.v3.participants.genderFemale}</option>
                            <option value="other">{t.v3.participants.genderOther}</option>
                            <option value="unspecified">{t.v3.participants.genderUnspecified}</option>
                          </select>
                        </td>
                        <td>
                          <input
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: '12px' }}
                            value={row.university}
                            onChange={(e) => updateRow(row.rowId, { university: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: '12px' }}
                            value={row.faculty}
                            onChange={(e) => updateRow(row.rowId, { faculty: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: '12px' }}
                            value={row.academicYear}
                            onChange={(e) => updateRow(row.rowId, { academicYear: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className="form-input"
                            style={{ padding: '5px 8px', fontSize: '12px' }}
                            value={row.rating}
                            onChange={(e) => updateRow(row.rowId, { rating: e.target.value })}
                          />
                        </td>
                        <td>
                          <select
                            className="form-select"
                            style={{ padding: '5px 6px', fontSize: '12px' }}
                            value={row.eligibilityStatus}
                            onChange={(e) => updateRow(row.rowId, { eligibilityStatus: e.target.value as EligibilityStatus })}
                          >
                            <option value="pending">{t.v3.participants.eligiblePending}</option>
                            <option value="verified">{t.v3.participants.eligibleVerified}</option>
                            <option value="ineligible">{t.v3.participants.eligibleIneligible}</option>
                          </select>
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
                            title={t.v3.participants.removeParticipant}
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
                data-testid="bulk-players-preview-btn"
              >
                {t.v3.bulk.parsePreview}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleImport}
                disabled={validation.validCount === 0}
                data-testid="bulk-players-import-btn"
              >
                <Upload size={15} /> {t.v3.bulk.importValidPlayers} ({validation.validCount})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
