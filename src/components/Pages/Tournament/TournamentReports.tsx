import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Download, Eye, FileSpreadsheet, FileText, Loader, Trophy } from 'lucide-react'
import type { jsPDF } from 'jspdf'
import { useTranslation } from '../../../i18n'
import { savePDF } from '../../../lib/pdf'
import { generateV3Report, type V3ReportKind } from '../../../lib/v3Reports'
import { getBrandingConfig, resolveBrandingTemplate } from '../../../lib/branding'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import PdfPreviewModal from '../../Common/PdfPreviewModal'

export default function TournamentReports() {
  const { t, language } = useTranslation()
  const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
  const globalParticipants = useWorkspaceStore((state) => state.globalParticipants)
  useWorkspaceStore((state) => state.globalTeams)
  useWorkspaceStore((state) => state.globalPlayers)
  const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
  const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)
  const getWorkspaceParticipants = useWorkspaceStore((state) => state.getWorkspaceParticipants)

  const [generating, setGenerating] = useState<V3ReportKind | null>(null)
  const [selectedRoundIdx, setSelectedRoundIdx] = useState<number>(0)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [previewDoc, setPreviewDoc] = useState<{ doc: jsPDF; filename: string; title: string } | null>(null)

  const participants = useMemo(
    () => (activeTournament ? getWorkspaceParticipants(activeTournament.id) : []),
    [activeTournament, getWorkspaceParticipants, globalParticipants]
  )

  if (!activeTournament) {
    return (
      <div className="empty-state">
        <FileText size={56} className="empty-state-icon" />
        <h3>{t.tournament.noTournament}</h3>
        <p>{t.tournament.createFirst}</p>
      </div>
    )
  }

  const teams = getWorkspaceTeams(activeTournament.id)
  const players = getWorkspacePlayers(activeTournament.id)
  const rounds = activeTournament.rounds
  const activeRoundIdx = activeTournament.currentRoundIndex ?? Math.max(0, rounds.length - 1)
  const template = resolveBrandingTemplate(activeTournament)
  const branding = getBrandingConfig(template, language)

  const makeFilename = (kind: V3ReportKind, roundIdx?: number) => {
    const clean = activeTournament.name
      .replace(/[^\w\dА-Яа-яӘҒҚҢӨҰҮҺІәғқңөұүһі-]+/g, '-')
      .slice(0, 40)
    const dateStr = new Date().toISOString().split('T')[0]
    if (kind === 'round_pairing_sheet' && rounds[roundIdx ?? activeRoundIdx]) {
      return `${template}-round-${rounds[roundIdx ?? activeRoundIdx].roundNumber}-${clean}-${dateStr}.pdf`
    }
    return `${kind}-${clean}-${dateStr}.pdf`
  }

  const runReport = async (
    kind: V3ReportKind,
    mode: 'download' | 'preview',
    roundIdx: number = activeRoundIdx,
    previewTitle: string = ''
  ) => {
    setGenerating(kind)
    try {
      const doc = await generateV3Report(kind, activeTournament, participants, teams, players, {
        language,
        roundIndex: roundIdx,
      })
      const filename = makeFilename(kind, roundIdx)
      if (mode === 'preview') {
        setPreviewDoc({ doc, filename, title: previewTitle || filename })
      } else {
        const ok = await savePDF(doc, filename)
        setMessage({
          type: ok ? 'success' : 'error',
          text: ok ? t.v3.reports.generatedSuccess : t.reports.saveError,
        })
        setTimeout(() => setMessage(null), 3500)
      }
    } catch (err) {
      console.error('PDF generation failed:', err)
      setMessage({ type: 'error', text: t.reports.genError })
      setTimeout(() => setMessage(null), 3500)
    } finally {
      setGenerating(null)
    }
  }

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header with active branding preview */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
            {t.v3.reports.title}
          </h2>
          <p className="text-secondary text-sm" style={{ margin: '4px 0 0' }}>
            {t.v3.reports.subtitle}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', borderRadius: '10px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)' }}>
          <img src={branding.logoPath} alt={branding.brandTitle} style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
          <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{branding.badgeText}</span>
        </div>
      </div>

      {message && (
        <div
          className="card"
          style={{
            padding: '12px 16px',
            borderLeft: `4px solid ${message.type === 'success' ? 'var(--success)' : 'var(--error)'}`,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            color: message.type === 'success' ? 'var(--success)' : 'var(--error)',
          }}
        >
          {message.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span className="font-medium text-sm">{message.text}</span>
        </div>
      )}

      {/* ONLY THREE CLEAN REPORT OUTPUT OPTIONS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '18px' }}>
        {/* A. NARXOZ UNIVERSITY OFFICIAL REPORT */}
        <div className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px', borderTop: '3px solid #991b2e' }} data-testid="report-card-narxoz">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
              <img src="/narxoz.png" alt="Narxoz University" style={{ width: '30px', height: '30px', objectFit: 'contain' }} />
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {t.v3.reports.narxozTitle}
              </h3>
            </div>
            <p className="text-sm text-secondary" style={{ margin: 0, lineHeight: 1.55 }}>
              {t.v3.reports.narxozDesc}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={generating !== null}
              onClick={() => runReport('narxoz_official', 'preview', activeRoundIdx, t.v3.reports.narxozTitle)}
            >
              <Eye size={15} /> {t.v3.reports.printPreview}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={generating !== null}
              onClick={() => runReport('narxoz_official', 'download')}
              data-testid="download-narxoz-report"
            >
              {generating === 'narxoz_official' ? <Loader size={15} className="animate-spin" /> : <Download size={15} />}
              {t.v3.reports.downloadPdf}
            </button>
          </div>
        </div>

        {/* B. CURIUS APPLICATION REPORT */}
        <div className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px', borderTop: '3px solid var(--brand-violet)' }} data-testid="report-card-curius">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <img src="/newlogo.png" alt="Curius" style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover' }} />
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {t.v3.reports.curiusTitle}
              </h3>
            </div>
            <p className="text-sm text-secondary" style={{ margin: 0, lineHeight: 1.55 }}>
              {t.v3.reports.curiusDesc}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={generating !== null}
              onClick={() => runReport('curius_application', 'preview', activeRoundIdx, t.v3.reports.curiusTitle)}
            >
              <Eye size={15} /> {t.v3.reports.printPreview}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={generating !== null}
              onClick={() => runReport('curius_application', 'download')}
              data-testid="download-curius-report"
            >
              {generating === 'curius_application' ? <Loader size={15} className="animate-spin" /> : <Download size={15} />}
              {t.v3.reports.downloadPdf}
            </button>
          </div>
        </div>

        {/* C. PRINTABLE TABLES AND ROUND SHEETS */}
        <div className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px', borderTop: '3px solid var(--accent-cyan)' }} data-testid="report-card-printable">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <FileSpreadsheet size={24} style={{ color: 'var(--accent-cyan)' }} />
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {t.v3.reports.printableTitle}
              </h3>
            </div>
            <p className="text-sm text-secondary" style={{ margin: 0, lineHeight: 1.5 }}>
              {t.v3.reports.printableDesc}
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {/* Current round sheet */}
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={generating !== null || rounds.length === 0}
                onClick={() => runReport('round_pairing_sheet', 'preview', activeRoundIdx, t.v3.reports.currentRoundSheet)}
                title={t.v3.reports.printPreview}
              >
                <Eye size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'left', lineHeight: 1.25 }}
                disabled={generating !== null || rounds.length === 0}
                onClick={() => runReport('round_pairing_sheet', 'download', activeRoundIdx)}
                data-testid="download-current-round-sheet"
              >
                <Download size={14} style={{ flexShrink: 0 }} /> <span>{t.v3.reports.currentRoundSheet}</span>
              </button>
            </div>

            {/* Selected round sheet */}
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="form-select"
                style={{ flex: '1 1 130px', minWidth: 0, width: 'auto', padding: '6px 10px', fontSize: '12px', minHeight: '34px' }}
                value={selectedRoundIdx}
                onChange={(e) => setSelectedRoundIdx(Number(e.target.value))}
                disabled={rounds.length === 0}
                aria-label={t.v3.reports.selectRound}
              >
                {rounds.length === 0 ? (
                  <option value={0}>{t.v3.reports.missingTitle}</option>
                ) : (
                  rounds.map((r, idx) => (
                    <option key={r.id} value={idx}>
                      {t.v3.reports.selectRound} {r.roundNumber}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={generating !== null || rounds.length === 0}
                onClick={() => runReport('round_pairing_sheet', 'preview', selectedRoundIdx, t.v3.reports.selectedRoundSheet)}
                title={t.v3.reports.printPreview}
              >
                <Eye size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: '1 1 150px', minWidth: 0, justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'left', lineHeight: 1.25 }}
                disabled={generating !== null || rounds.length === 0}
                onClick={() => runReport('round_pairing_sheet', 'download', selectedRoundIdx)}
                data-testid="download-selected-round-sheet"
              >
                <Download size={14} style={{ flexShrink: 0 }} /> <span>{t.v3.reports.selectedRoundSheet}</span>
              </button>
            </div>

            {/* Final standings sheet */}
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={generating !== null}
                onClick={() => runReport('final_standings_sheet', 'preview', activeRoundIdx, t.v3.reports.finalStandingsSheet)}
                title={t.v3.reports.printPreview}
              >
                <Eye size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'left', lineHeight: 1.25 }}
                disabled={generating !== null}
                onClick={() => runReport('final_standings_sheet', 'download')}
                data-testid="download-standings-sheet"
              >
                <Trophy size={14} style={{ flexShrink: 0 }} /> <span>{t.v3.reports.finalStandingsSheet}</span>
              </button>
            </div>
          </div>

          {rounds.length === 0 && (
            <p className="text-xs text-tertiary" style={{ margin: 0 }}>
              {t.v3.reports.noRoundsHint}
            </p>
          )}
        </div>
      </div>

      {/* Print Preview Modal */}
      {previewDoc && (
        <PdfPreviewModal
          doc={previewDoc.doc}
          filename={previewDoc.filename}
          title={previewDoc.title}
          onClose={() => setPreviewDoc(null)}
          onDownload={async () => {
            await savePDF(previewDoc.doc, previewDoc.filename)
            setMessage({ type: 'success', text: t.v3.reports.generatedSuccess })
            setPreviewDoc(null)
          }}
        />
      )}
    </div>
  )
}
