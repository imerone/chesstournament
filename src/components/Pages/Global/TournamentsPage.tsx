import { useEffect, useRef, useState } from 'react'
import { Calendar, Download, Edit2, MapPin, Play, Plus, Trash2, Trophy, Upload } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '../../../i18n'
import { getBrandingConfig, resolveBrandingTemplate } from '../../../lib/branding'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import TournamentWizard from '../../Wizard/TournamentWizard'

export default function TournamentsPage() {
  const { t, language } = useTranslation()
  const navigate = useNavigate()
  const workspaces = useWorkspaceStore((state) => state.workspaces)
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId)
  useWorkspaceStore((state) => state.globalParticipants)
  useWorkspaceStore((state) => state.globalTeams)
  const enterWorkspace = useWorkspaceStore((state) => state.enterWorkspace)
  const closeWorkspace = useWorkspaceStore((state) => state.closeWorkspace)
  const syncAllPublicTournaments = useWorkspaceStore((state) => state.syncAllPublicTournaments)
  const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
  const getWorkspaceParticipants = useWorkspaceStore((state) => state.getWorkspaceParticipants)
  const exportWorkspaceJson = useWorkspaceStore((state) => state.exportWorkspaceJson)
  const importWorkspaceJson = useWorkspaceStore((state) => state.importWorkspaceJson)

  useEffect(() => {
    if (workspaces.length > 0) {
      void syncAllPublicTournaments()
    }
  }, [workspaces.length, syncAllPublicTournaments])

  const [wizardOpen, setWizardOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null)
  const backupInputRef = useRef<HTMLInputElement>(null)

  const handleEnterTournament = (tournamentId: string) => {
    enterWorkspace(tournamentId)
    navigate('/tournament/dashboard')
  }

  const handleExportBackup = () => {
    const json = exportWorkspaceJson()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `curius-backup-${new Date().toISOString().split('T')[0]}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    setBackupFeedback(t.reports.backupCreated)
    setTimeout(() => setBackupFeedback(null), 3000)
  }

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const res = importWorkspaceJson(text)
    if (res.success) {
      setBackupFeedback(t.reports.backupRestored)
    } else {
      setBackupFeedback(`${t.errors.importFailed}: ${res.errors.join(' ')}`)
    }
    e.target.value = ''
    setTimeout(() => setBackupFeedback(null), 4000)
  }

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ fontSize: '28px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '4px' }}>
            {t.v3.nav.tournaments}
          </h2>
          <p className="text-secondary text-sm" style={{ margin: 0 }}>
            {t.v3.auth.platformSubtitle}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input ref={backupInputRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleImportBackup} />
          <button type="button" className="btn btn-secondary" onClick={handleExportBackup}>
            <Download size={16} /> {t.reports.exportData}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => backupInputRef.current?.click()}>
            <Upload size={16} /> {t.reports.importData}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingId(null)
              setWizardOpen(true)
            }}
            data-testid="create-tournament-btn"
          >
            <Plus size={18} />
            {t.v3.wizard.title}
          </button>
        </div>
      </div>

      {backupFeedback && (
        <div className="card mb-md" style={{ padding: '10px 16px', borderLeft: '4px solid var(--brand-violet)', fontSize: '13px' }}>
          {backupFeedback}
        </div>
      )}

      {/* Tournaments Grid */}
      {workspaces.length === 0 ? (
        <div className="empty-state">
          <Trophy size={56} style={{ color: 'var(--brand-violet)', opacity: 0.7, marginBottom: '16px' }} />
          <h3 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
            {t.tournament.noTournaments}
          </h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', maxWidth: '420px' }}>
            {t.tournament.createFirst}
          </p>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => {
              setEditingId(null)
              setWizardOpen(true)
            }}
          >
            <Plus size={18} /> {t.v3.wizard.title}
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '18px' }}>
          {workspaces.map((workspace) => {
            const tournament = workspace.tournament
            const isIndividual = tournament.tournamentType === 'individual'
            const rosterCount = isIndividual
              ? getWorkspaceParticipants(tournament.id).length
              : getWorkspaceTeams(tournament.id).length
            const isActive = tournament.id === activeWorkspaceId
            const tpl = resolveBrandingTemplate(tournament)
            const brand = getBrandingConfig(tpl, language)

            return (
              <div
                key={tournament.id}
                className={`card ${isActive ? 'card-selected' : ''}`}
                style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
                    <img
                      src={brand.logoPath}
                      alt={brand.brandTitle}
                      style={{
                        width: '34px',
                        height: '34px',
                        objectFit: 'contain',
                        borderRadius: tpl === 'curius' ? '50%' : '6px',
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: brand.accentHex }}>
                        {isIndividual ? t.v3.wizard.typeIndividual : t.v3.wizard.typeTeam} • {brand.badgeText}
                      </div>
                      <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {tournament.name}
                      </h3>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost btn-sm"
                      onClick={() => {
                        setEditingId(tournament.id)
                        setWizardOpen(true)
                      }}
                      title={t.actions.edit}
                      data-testid={`edit-tournament-${tournament.id}`}
                    >
                      <Edit2 size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost btn-sm text-error"
                      onClick={() => setDeleteConfirm(tournament.id)}
                      title={t.actions.delete}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="text-xs text-secondary" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Calendar size={13} /> {tournament.date}
                  </span>
                  {tournament.venue && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <MapPin size={13} /> {tournament.venue}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
                  <span className="text-xs text-secondary">
                    {rosterCount} {isIndividual ? t.v3.nav.participants : t.v3.nav.teams} • {tournament.rounds.length} {t.v3.nav.rounds}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleEnterTournament(tournament.id)}
                    data-testid={`enter-tournament-${tournament.id}`}
                  >
                    <Play size={14} /> {t.v3.common.view}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {wizardOpen && (
        <TournamentWizard
          initialEditingId={editingId}
          onClose={() => {
            setWizardOpen(false)
            setEditingId(null)
          }}
          onCreated={(id) => {
            setWizardOpen(false)
            setEditingId(null)
            enterWorkspace(id)
            navigate('/tournament/dashboard')
          }}
        />
      )}

      {deleteConfirm && (
        <div className="modal-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{t.confirm.deleteTournament}</h3>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{t.confirm.deleteTournamentWarning}</p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setDeleteConfirm(null)}>
                {t.actions.cancel}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  closeWorkspace(deleteConfirm)
                  setDeleteConfirm(null)
                }}
              >
                {t.actions.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
