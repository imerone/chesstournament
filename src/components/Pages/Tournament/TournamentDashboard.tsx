import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BarChart3, BookOpen, Calendar, CheckCircle2, Edit2, FileText, Layers, MapPin, Trophy, Users } from 'lucide-react'
import { useTranslation } from '../../../i18n'
import { computeTournamentAnalytics } from '../../../lib/analytics'
import { getBrandingConfig, resolveBrandingTemplate } from '../../../lib/branding'
import { useWorkspaceStore } from '../../../stores/workspaceStore'
import { PublicQrSharePanel } from '../../Common/QrCodeSvg'
import TournamentWizard from '../../Wizard/TournamentWizard'

export default function TournamentDashboard() {
  const { t, language } = useTranslation()
  const navigate = useNavigate()
  const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
  const globalTeams = useWorkspaceStore((state) => state.globalTeams)
  const globalPlayers = useWorkspaceStore((state) => state.globalPlayers)
  const globalParticipants = useWorkspaceStore((state) => state.globalParticipants)
  const getWorkspaceTeams = useWorkspaceStore((state) => state.getWorkspaceTeams)
  const getWorkspacePlayers = useWorkspaceStore((state) => state.getWorkspacePlayers)
  const getWorkspaceParticipants = useWorkspaceStore((state) => state.getWorkspaceParticipants)
  const [editOpen, setEditOpen] = useState(false)

  const teams = useMemo(
    () => (activeTournament ? getWorkspaceTeams(activeTournament.id) : []),
    [activeTournament, getWorkspaceTeams, globalTeams]
  )
  const players = useMemo(
    () => (activeTournament ? getWorkspacePlayers(activeTournament.id) : []),
    [activeTournament, getWorkspacePlayers, globalTeams, globalPlayers]
  )
  const participants = useMemo(
    () => (activeTournament ? getWorkspaceParticipants(activeTournament.id) : []),
    [activeTournament, getWorkspaceParticipants, globalParticipants]
  )

  const analytics = useMemo(
    () =>
      activeTournament
        ? computeTournamentAnalytics(activeTournament, participants, teams, players)
        : null,
    [activeTournament, participants, teams, players]
  )

  if (!activeTournament || !analytics) {
    return (
      <div className="empty-state">
        <Trophy size={64} className="empty-state-icon" />
        <h3>{t.tournament.noTournament}</h3>
        <p>{t.tournament.createFirst}</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/tournaments')}>
          {t.v3.nav.tournaments}
        </button>
      </div>
    )
  }

  const isIndividual = activeTournament.tournamentType === 'individual'
  const template = resolveBrandingTemplate(activeTournament)
  const brand = getBrandingConfig(template, language)
  const configuredRounds = activeTournament.swiss?.rounds || activeTournament.rounds.length
  const activeCount = isIndividual
    ? participants.filter((p) => p.registrationStatus !== 'withdrawn' && p.registrationStatus !== 'disqualified').length
    : teams.length

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Tournament Overview Header */}
      <div className="card" style={{ padding: '20px 24px', borderLeft: `4px solid ${brand.accentHex}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <img
            src={brand.logoPath}
            alt={brand.brandTitle}
            style={{
              width: '48px',
              height: '48px',
              objectFit: 'contain',
              borderRadius: template === 'curius' ? '50%' : '8px',
            }}
          />
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: brand.accentHex, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {brand.badgeText}
            </div>
            <h1 style={{ fontSize: '22px', fontWeight: 800, margin: '2px 0 4px', color: 'var(--text-primary)' }}>
              {activeTournament.name}
            </h1>
            <div className="text-xs text-secondary" style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Calendar size={12} /> {activeTournament.date}
              </span>
              {activeTournament.venue && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <MapPin size={12} /> {activeTournament.venue}
                </span>
              )}
              {activeTournament.arbiter && (
                <span>{t.v3.wizard.chiefArbiter}: {activeTournament.arbiter}</span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setEditOpen(true)}
          data-testid="dashboard-edit-tournament-btn"
        >
          <Edit2 size={15} /> {t.v3.wizard.editTitle}
        </button>
      </div>

      {/* Simple Summary KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
        <div className="card" style={{ padding: '16px 18px' }}>
          <div className="text-xs text-tertiary font-semibold">{isIndividual ? t.v3.nav.participants : t.v3.nav.teams}</div>
          <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '6px' }}>{activeCount}</div>
        </div>

        <div className="card" style={{ padding: '16px 18px' }}>
          <div className="text-xs text-tertiary font-semibold">{t.v3.nav.rounds}</div>
          <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '6px' }}>
            {activeTournament.rounds.length} / {configuredRounds || activeTournament.rounds.length}
          </div>
        </div>

        <div className="card" style={{ padding: '16px 18px' }}>
          <div className="text-xs text-tertiary font-semibold">{t.v3.pdf.completedGames}</div>
          <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '6px' }}>
            {analytics.completedGames} / {analytics.totalGames}
          </div>
        </div>
      </div>

      {/* Core Workflow Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
        {[
          { label: t.v3.nav.rules, icon: BookOpen, path: '/tournament/rules' },
          { label: t.v3.nav.participants, icon: Users, path: '/tournament/participants' },
          { label: t.v3.nav.rounds, icon: Layers, path: '/tournament/rounds' },
          { label: t.v3.nav.standings, icon: BarChart3, path: '/tournament/standings' },
          { label: t.v3.nav.reports, icon: FileText, path: '/tournament/reports' },
        ].map((item) => (
          <button
            key={item.path}
            type="button"
            className="card"
            onClick={() => navigate(item.path)}
            style={{
              textAlign: 'left',
              cursor: 'pointer',
              padding: '18px',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <item.icon size={20} style={{ color: brand.accentHex }} />
            <span style={{ fontWeight: 700, fontSize: '15px', color: 'var(--text-primary)' }}>{item.label}</span>
          </button>
        ))}
      </div>

      {/* Public Player Statistics QR & Downloads */}
      <PublicQrSharePanel
        tournament={activeTournament}
        participants={participants}
        teams={teams}
        players={players}
        accentHex={brand.accentHex}
        qrSize={112}
      />

      {/* Live Status Strip */}
      {analytics.totalGames > 0 && analytics.pendingGames === 0 && (
        <div className="card" style={{ padding: '12px 16px', borderLeft: '4px solid var(--success)', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--success)' }}>
          <CheckCircle2 size={16} />
          <span className="text-sm font-medium">{t.reports.allSettled}</span>
        </div>
      )}

      {editOpen && (
        <TournamentWizard
          initialEditingId={activeTournament.id}
          onClose={() => setEditOpen(false)}
          onCreated={() => setEditOpen(false)}
        />
      )}
    </div>
  )
}
