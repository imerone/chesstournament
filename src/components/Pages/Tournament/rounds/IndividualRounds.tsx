import { useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  FileDown,
  Loader,
  Plus,
  RotateCcw,
  Shield,
  Upload,
} from 'lucide-react'
import type { jsPDF } from 'jspdf'
import { useAuth } from '../../../../hooks/useAuth'
import { useTranslation } from '../../../../i18n'
import { getBrandingConfig, resolveBrandingTemplate } from '../../../../lib/branding'
import {
  auditIndividualRoundPairings,
  parseImportedIndividualPairings,
} from '../../../../lib/pairingValidation'
import { useWorkspaceStore } from '../../../../stores/workspaceStore'
import type { GameResult, Round } from '../../../../types'
import PdfPreviewModal from '../../../Common/PdfPreviewModal'

export default function IndividualRounds() {
  const { currentUser } = useAuth()
  const { t, language } = useTranslation()
  const activeTournament = useWorkspaceStore((s) => s.getActiveTournament())
  const globalParticipants = useWorkspaceStore((s) => s.globalParticipants)
  const getWorkspaceParticipants = useWorkspaceStore((s) => s.getWorkspaceParticipants)
  const getWorkspaceTeams = useWorkspaceStore((s) => s.getWorkspaceTeams)
  const getWorkspacePlayers = useWorkspaceStore((s) => s.getWorkspacePlayers)
  const generateNextIndividualRound = useWorkspaceStore((s) => s.generateNextIndividualRound)
  const generateIndividualNonSwissRounds = useWorkspaceStore((s) => s.generateIndividualNonSwissRounds)
  const setCurrentRound = useWorkspaceStore((s) => s.setCurrentRound)
  const setLiveRound = useWorkspaceStore((s) => s.setLiveRound)
  const enterResult = useWorkspaceStore((s) => s.enterResult)
  const overridePairing = useWorkspaceStore((s) => s.overridePairing)
  const importRoundPairings = useWorkspaceStore((s) => s.importRoundPairings)
  const rollbackLastRound = useWorkspaceStore((s) => s.rollbackLastRound)

  const [genError, setGenError] = useState<string | null>(null)
  const [showArbiterPanel, setShowArbiterPanel] = useState(false)
  const [allowIncompleteOverride, setAllowIncompleteOverride] = useState(false)
  const [allowRematchOverride, setAllowRematchOverride] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [previewPdf, setPreviewPdf] = useState<{ doc: jsPDF; filename: string; title: string } | null>(null)

  const [overrideTarget, setOverrideTarget] = useState<{
    roundId: string
    matchIndex: number
    whiteId: string
    blackId: string | null
  } | null>(null)
  const [overrideReason, setOverrideReason] = useState('')
  const importFileRef = useRef<HTMLInputElement>(null)

  const participants = useMemo(
    () => (activeTournament ? getWorkspaceParticipants(activeTournament.id) : []),
    [activeTournament, getWorkspaceParticipants, globalParticipants]
  )
  const pMap = useMemo(() => {
    const map = new Map(globalParticipants.map((p) => [p.id, p]))
    for (const p of participants) map.set(p.id, p)
    return map
  }, [participants, globalParticipants])

  if (!activeTournament) return null

  const rounds = activeTournament.rounds
  const activeIdx = Math.min(Math.max(0, activeTournament.currentRoundIndex || 0), Math.max(0, rounds.length - 1))
  const currentRound: Round | undefined = rounds[activeIdx]
  const totalConfiguredRounds = activeTournament.swiss?.rounds || rounds.length
  const actor = currentUser
    ? { userId: currentUser.id, userName: currentUser.name, userRole: currentUser.role }
    : undefined
  const isAuthorized = currentUser?.role === 'admin' || currentUser?.role === 'arbiter'

  const template = resolveBrandingTemplate(activeTournament)
  const brand = getBrandingConfig(template, language)

  const roundProgress = useMemo(() => {
    if (!currentRound) return { total: 0, resolved: 0 }
    let total = 0
    let resolved = 0
    for (const m of currentRound.matches) {
      if (m.awayTeamId === null) {
        total++
        resolved++
        continue
      }
      for (const g of m.games) {
        total++
        if (g.result !== null && g.result !== 'DISPUTED') resolved++
      }
    }
    return { total, resolved }
  }, [currentRound])

  const auditData = useMemo(() => {
    if (!showArbiterPanel || !currentRound) return null
    return auditIndividualRoundPairings(activeTournament, currentRound, participants)
  }, [showArbiterPanel, currentRound, activeTournament, participants])

  const handleGenerate = () => {
    setGenError(null)
    if (activeTournament.format === 'swiss') {
      const res = generateNextIndividualRound({
        allowIncompletePreviousRound: allowIncompleteOverride,
        allowForcedRematch: allowRematchOverride,
        actor,
      })
      if (!res.success && res.error) {
        setGenError(res.error)
      } else {
        setAllowIncompleteOverride(false)
        setAllowRematchOverride(false)
      }
    } else {
      const res = generateIndividualNonSwissRounds(actor)
      if (!res.success && res.error) setGenError(res.error)
    }
  }

  const handleRoundPdf = async (mode: 'download' | 'preview') => {
    if (!currentRound) return
    setPdfBusy(true)
    try {
      const [{ generateV3Report }, { savePDF }] = await Promise.all([
        import('../../../../lib/v3Reports'),
        import('../../../../lib/pdf'),
      ])
      const doc = await generateV3Report(
        'round_pairing_sheet',
        activeTournament,
        participants,
        getWorkspaceTeams(activeTournament.id),
        getWorkspacePlayers(activeTournament.id),
        { language, roundIndex: activeIdx }
      )
      const filename = `${template}-round-${currentRound.roundNumber}.pdf`
      if (mode === 'preview') {
        setPreviewPdf({
          doc,
          filename,
          title: `${t.v3.pdf.pairingSheetTitle} — ${t.v3.liveHall.roundLabel} ${currentRound.roundNumber}`,
        })
      } else {
        await savePDF(doc, filename)
      }
    } finally {
      setPdfBusy(false)
    }
  }

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const parsed = parseImportedIndividualPairings(text, participants, rounds.length + 1)
    if (parsed.errors.length > 0 || !parsed.round) {
      setGenError(parsed.errors.join(' | '))
    } else {
      importRoundPairings(parsed.round, actor)
      setGenError(null)
    }
    e.target.value = ''
  }

  const handleSelectRound = (idx: number) => {
    setCurrentRound(idx)
    setLiveRound(idx)
  }

  const quickSet = (gameId: string, cur: GameResult | null, target: GameResult) => {
    enterResult(gameId, cur === target ? null : target, { actor })
  }

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* TOP SECTION: Tournament Name, Current Round, Progress, Generate Next Round, Download Current Round PDF */}
      <div className="card" style={{ padding: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img
            src={brand.logoPath}
            alt={brand.brandTitle}
            style={{
              width: '36px',
              height: '36px',
              objectFit: 'contain',
              borderRadius: template === 'curius' ? '50%' : '6px',
            }}
          />
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
              {activeTournament.name}
            </h2>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {t.v3.rounds.currentRound}: <strong>{currentRound ? currentRound.roundNumber : 0}</strong> / {totalConfiguredRounds || rounds.length}
              {currentRound && (
                <span> • {t.v3.rounds.progress}: <strong>{roundProgress.resolved}/{roundProgress.total}</strong></span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {currentRound && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={pdfBusy}
                onClick={() => handleRoundPdf('preview')}
                data-testid="round-pdf-preview-btn"
              >
                <Eye size={16} /> {t.v3.rounds.printPreview}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={pdfBusy}
                onClick={() => handleRoundPdf('download')}
                data-testid="download-current-round-pdf-btn"
              >
                {pdfBusy ? <Loader size={16} className="animate-spin" /> : <FileDown size={16} />}
                {t.v3.rounds.downloadRoundPdf}
              </button>
            </>
          )}

          {(activeTournament.format === 'swiss' || rounds.length === 0) && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleGenerate}
              data-testid="generate-next-round-btn"
            >
              <Plus size={16} />
              {activeTournament.format === 'swiss' ? t.v3.rounds.generateNext : t.v3.rounds.generateAll}
            </button>
          )}
        </div>
      </div>

      {/* Round Switcher Strip */}
      {rounds.length > 1 && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {rounds.map((r, idx) => (
            <button
              key={r.id}
              type="button"
              onClick={() => handleSelectRound(idx)}
              className={`btn btn-sm ${idx === activeIdx ? 'btn-primary' : 'btn-secondary'}`}
            >
              {t.round.round} {r.roundNumber}
            </button>
          ))}
        </div>
      )}

      {genError && (
        <div className="card" style={{ padding: '12px 16px', borderLeft: '4px solid var(--error)', color: 'var(--error)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontWeight: 600, fontSize: '13px' }}>{genError}</div>
          {isAuthorized && (
            <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '12px', color: 'var(--text-primary)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={allowIncompleteOverride}
                  onChange={(e) => setAllowIncompleteOverride(e.target.checked)}
                />
                <span>Allow incomplete round</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={allowRematchOverride}
                  onChange={(e) => setAllowRematchOverride(e.target.checked)}
                />
                <span>Allow forced rematch</span>
              </label>
            </div>
          )}
        </div>
      )}

      {/* MAIN CLEAN TABLE: | Board | White | Black | Result | */}
      {!currentRound || currentRound.matches.length === 0 ? (
        <div className="empty-state">
          <Plus size={44} className="empty-state-icon" />
          <h3>{t.v3.rounds.title}</h3>
          <p>{participants.length < 2 ? t.v3.rounds.needMorePlayers : t.v3.rounds.noRoundsYet}</p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table w-full" data-testid="rounds-main-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'center', width: '70px' }}>{t.v3.rounds.board}</th>
                <th>{t.v3.rounds.white}</th>
                <th>{t.v3.rounds.black}</th>
                <th style={{ minWidth: '220px' }}>{t.v3.rounds.result}</th>
              </tr>
            </thead>
            <tbody>
              {currentRound.matches.map((m, idx) => {
                const boardNum = m.boardNumber ?? idx + 1
                const whiteName = pMap.get(m.homeTeamId)?.fullName || m.homeTeamId
                const isBye = m.awayTeamId === null
                const blackName = isBye ? t.v3.rounds.bye : (pMap.get(m.awayTeamId!)?.fullName || m.awayTeamId!)
                const g = m.games[0]
                const res = g?.result ?? null

                return (
                  <tr key={m.id}>
                    <td style={{ textAlign: 'center', fontWeight: 800, color: brand.accentHex, fontSize: '14px' }}>{boardNum}</td>
                    <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          width: '9px',
                          height: '9px',
                          borderRadius: '50%',
                          backgroundColor: '#f8fafc',
                          border: '1.5px solid #64748b',
                          marginRight: '8px',
                          verticalAlign: 'middle',
                        }}
                      />
                      {whiteName}
                    </td>
                    <td style={{ fontWeight: 600, color: isBye ? 'var(--text-tertiary)' : 'var(--text-primary)' }}>
                      {!isBye && (
                        <span
                          style={{
                            display: 'inline-block',
                            width: '9px',
                            height: '9px',
                            borderRadius: '50%',
                            backgroundColor: '#0f172a',
                            border: '1.5px solid #94a3b8',
                            marginRight: '8px',
                            verticalAlign: 'middle',
                          }}
                        />
                      )}
                      {blackName}
                    </td>
                    <td>
                      {isBye ? (
                        <span className="badge badge-info">{t.v3.rounds.byePoint}</span>
                      ) : g ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          {(['1-0', '0.5-0.5', '0-1'] as GameResult[]).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => quickSet(g.id, res, opt)}
                              className={`btn btn-sm ${res === opt ? 'btn-primary' : 'btn-secondary'}`}
                              data-testid={`board-${boardNum}-res-${opt}`}
                              style={{ minWidth: '54px', padding: '5px 10px', fontWeight: res === opt ? 800 : 600 }}
                            >
                              {opt === '0.5-0.5' ? '½–½' : opt}
                            </button>
                          ))}

                          <select
                            className="form-select"
                            aria-label={t.v3.rounds.forfeitMenu}
                            value={res === '1-0F' || res === '0-1F' || res === '0-0F' || res === 'UNPLAYED' || res === 'DISPUTED' ? res : ''}
                            onChange={(e) => {
                              const v = e.target.value as GameResult | ''
                              enterResult(g.id, v === '' ? null : v, { actor })
                            }}
                            style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                          >
                            <option value="">{res ? t.v3.rounds.clearResult : t.v3.rounds.forfeitMenu}</option>
                            <option value="1-0F">{t.v3.rounds.forfeitW}</option>
                            <option value="0-1F">{t.v3.rounds.forfeitB}</option>
                            <option value="0-0F">{t.v3.rounds.doubleForfeit}</option>
                            <option value="UNPLAYED">{t.v3.rounds.unplayed}</option>
                            <option value="DISPUTED">{t.v3.rounds.disputed}</option>
                          </select>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* OPTIONAL COLLAPSIBLE ARBITER DETAILS AREA */}
      <div className="card" style={{ padding: '12px 16px' }}>
        <button
          type="button"
          onClick={() => setShowArbiterPanel(!showArbiterPanel)}
          className="btn btn-ghost btn-sm"
          style={{ width: '100%', justifyContent: 'space-between', padding: '6px 4px' }}
          data-testid="toggle-arbiter-details"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            <Shield size={15} /> {t.v3.rounds.arbiterDetails}
          </span>
          {showArbiterPanel ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>

        {showArbiterPanel && (
          <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <p className="text-xs text-secondary" style={{ margin: 0, lineHeight: 1.5 }}>
              {t.v3.rounds.pairingPrincipleNote}
            </p>

            {/* Arbiter Controls */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input ref={importFileRef} type="file" accept=".csv,.txt,.tsv" style={{ display: 'none' }} onChange={handleImportCsv} />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => importFileRef.current?.click()}>
                <Upload size={14} /> {t.v3.rounds.importPairingsCsv}
              </button>

              {isAuthorized && rounds.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-error"
                  onClick={() => {
                    const reason = window.prompt(t.v3.rounds.rollbackConfirm)
                    if (reason) rollbackLastRound(reason, actor)
                  }}
                >
                  <RotateCcw size={14} /> {t.v3.rounds.rollbackRound}
                </button>
              )}
            </div>

            {/* Per-Round Audit & Explanation Table */}
            {auditData && (
              <div>
                <div className="text-xs font-semibold" style={{ marginBottom: '8px', color: 'var(--text-primary)' }}>
                  {auditData.explanation}
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table className="table w-full" style={{ fontSize: '12px' }}>
                    <thead>
                      <tr>
                        <th>{t.v3.rounds.board}</th>
                        <th>{t.v3.rounds.white} ({t.v3.rounds.prevScore})</th>
                        <th>{t.v3.rounds.black} ({t.v3.rounds.oppPrevScore})</th>
                        <th>{t.v3.rounds.scoreGroup}</th>
                        <th>{t.v3.rounds.colorHistory}</th>
                        <th>{t.v3.rounds.floatStatus}</th>
                        <th>{t.v3.rounds.pairingReason}</th>
                        <th>{t.v3.rounds.validationStatus}</th>
                        {isAuthorized && <th></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {auditData.entries.map((entry, idx) => (
                        <tr key={entry.boardNumber}>
                          <td>{entry.boardNumber}</td>
                          <td>
                            {entry.whiteName} ({entry.whitePrevScore})
                          </td>
                          <td>
                            {entry.blackName} {entry.blackPrevScore !== null ? `(${entry.blackPrevScore})` : ''}
                          </td>
                          <td>{entry.scoreGroupLabel}</td>
                          <td>
                            <div>{entry.whiteColorHistory.join('') || '—'} / {entry.blackColorHistory.join('') || '—'}</div>
                            <div style={{ fontSize: '10px', color: 'var(--text-tertiary)' }}>
                              {entry.whiteColorPreference} / {entry.blackColorPreference}
                            </div>
                          </td>
                          <td>{entry.whiteFloatStatus}</td>
                          <td style={{ fontSize: '11px', color: 'var(--text-secondary)', maxWidth: '220px' }}>
                            {entry.pairingReason}
                          </td>
                          <td>
                            <span className={`badge ${entry.validationPassed ? 'badge-success' : 'badge-error'}`}>
                              {entry.validationPassed ? t.v3.rounds.validOk : entry.issues[0]}
                            </span>
                          </td>
                          {isAuthorized && currentRound && (
                            <td>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t.v3.rounds.manualOverride}
                                onClick={() => {
                                  const m = currentRound.matches[idx]
                                  if (!m) return
                                  setOverrideTarget({
                                    roundId: currentRound.id,
                                    matchIndex: idx,
                                    whiteId: m.homeTeamId,
                                    blackId: m.awayTeamId,
                                  })
                                  setOverrideReason('')
                                }}
                              >
                                <Edit3 size={13} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Manual Override Modal */}
      {overrideTarget && (
        <div className="modal-overlay" onClick={() => setOverrideTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{t.v3.rounds.manualOverride}</h3>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">{t.v3.rounds.white}</label>
                <select
                  className="form-select"
                  value={overrideTarget.whiteId}
                  onChange={(e) => setOverrideTarget({ ...overrideTarget, whiteId: e.target.value })}
                >
                  {participants.map((p) => (
                    <option key={p.id} value={p.id}>{p.fullName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">{t.v3.rounds.black}</label>
                <select
                  className="form-select"
                  value={overrideTarget.blackId || ''}
                  onChange={(e) => setOverrideTarget({ ...overrideTarget, blackId: e.target.value || null })}
                >
                  <option value="">{t.v3.rounds.bye}</option>
                  {participants.map((p) => (
                    <option key={p.id} value={p.id}>{p.fullName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">{t.v3.rounds.rollbackConfirm}</label>
                <input
                  className="form-input"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setOverrideTarget(null)}>
                {t.actions.cancel}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!overrideReason.trim()}
                onClick={() => {
                  overridePairing(
                    overrideTarget.roundId,
                    overrideTarget.matchIndex,
                    overrideTarget.whiteId,
                    overrideTarget.blackId,
                    overrideReason.trim(),
                    actor
                  )
                  setOverrideTarget(null)
                }}
              >
                <Download size={14} /> {t.actions.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Preview Modal */}
      {previewPdf && (
        <PdfPreviewModal
          doc={previewPdf.doc}
          filename={previewPdf.filename}
          title={previewPdf.title}
          onClose={() => setPreviewPdf(null)}
          onDownload={async () => {
            const { savePDF } = await import('../../../../lib/pdf')
            await savePDF(previewPdf.doc, previewPdf.filename)
            setPreviewPdf(null)
          }}
        />
      )}
    </div>
  )
}
