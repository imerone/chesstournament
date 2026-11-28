// ============================================================================
// LIVE PROJECTOR WINDOWS — Curius v3.1 (Standings & Current Round Only)
// ============================================================================
// High-contrast projector display:
// - Top: Full-width Narxoz / Curius header with tournament info, date, round,
//   EN / KZ / RU language controls, and Light / Dark theme toggle.
// - Main area: Side-by-side 72% left Standings / Round table & 28% right QR panel
//   (stacking QR cleanly beneath the table on smaller screens).
// ============================================================================

import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Calendar, Layers, MapPin, Maximize2, Minimize2, Moon, RefreshCw, Sun, Trophy } from 'lucide-react'
import { PublicQrSharePanel } from '../components/Common/QrCodeSvg'
import { useTranslation, type Language } from '../i18n'
import { getBrandingConfig, resolveBrandingTemplate } from '../lib/branding'
import {
  computeCurrentRoundDisplayData,
  computeLiveStandingsDisplayData,
  resolveLiveTournament,
} from '../lib/liveDisplay'
import { useWorkspaceStore } from '../stores/workspaceStore'

export type LiveWindowMode = 'standings' | 'round'

export default function LiveHallWindow({ initialMode = 'standings' }: { initialMode?: LiveWindowMode }) {
  const { t, language, setLanguage } = useTranslation()
  const [searchParams] = useSearchParams()
  const urlTournamentId = searchParams.get('tournamentId')

  const reloadFromScopedCache = useWorkspaceStore((s) => s.reloadFromScopedCache)
  const workspaces = useWorkspaceStore((s) => s.workspaces)
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId)
  const globalParticipants = useWorkspaceStore((s) => s.globalParticipants)
  const globalTeams = useWorkspaceStore((s) => s.globalTeams)
  const globalPlayers = useWorkspaceStore((s) => s.globalPlayers)
  const theme = useWorkspaceStore((s) => s.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const getWorkspaceTeams = useWorkspaceStore((s) => s.getWorkspaceTeams)
  const getWorkspacePlayers = useWorkspaceStore((s) => s.getWorkspacePlayers)
  const getWorkspaceParticipants = useWorkspaceStore((s) => s.getWorkspaceParticipants)

  const [mode, setMode] = useState<LiveWindowMode>(initialMode)
  const [refreshSec, setRefreshSec] = useState<number>(2)
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  useEffect(() => {
    reloadFromScopedCache()
    const onStorage = (e: StorageEvent) => {
      if (
        (e.key && e.key.startsWith('curius-workspace-state')) ||
        (e.key && e.key.startsWith('curius-active-workspace')) ||
        e.key === 'curius-theme' ||
        e.key === 'curius-language'
      ) {
        reloadFromScopedCache()
        setLastUpdated(new Date())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [reloadFromScopedCache])

  useEffect(() => {
    if (refreshSec <= 0) return
    const timer = setInterval(() => {
      reloadFromScopedCache()
      setLastUpdated(new Date())
    }, refreshSec * 1000)
    return () => clearInterval(timer)
  }, [reloadFromScopedCache, refreshSec])

  const activeTournament = useMemo(
    () => resolveLiveTournament(workspaces, activeWorkspaceId, urlTournamentId),
    [workspaces, activeWorkspaceId, urlTournamentId]
  )

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.()
      setIsFullscreen(true)
    } else {
      await document.exitFullscreen?.()
      setIsFullscreen(false)
    }
  }

  const participants = useMemo(
    () => (activeTournament ? getWorkspaceParticipants(activeTournament.id) : []),
    [activeTournament, getWorkspaceParticipants, workspaces, globalParticipants]
  )
  const teams = useMemo(
    () => (activeTournament ? getWorkspaceTeams(activeTournament.id) : []),
    [activeTournament, getWorkspaceTeams, workspaces, globalTeams]
  )
  const players = useMemo(
    () => (activeTournament ? getWorkspacePlayers(activeTournament.id) : []),
    [activeTournament, getWorkspacePlayers, workspaces, globalTeams, globalPlayers]
  )

  if (!activeTournament) {
    return (
      <div
        style={{
          minHeight: '100vh',
          backgroundColor: 'var(--bg-page)',
          color: 'var(--text-primary)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '32px',
          textAlign: 'center',
        }}
        data-testid="live-window-empty"
      >
        <Trophy size={56} style={{ color: 'var(--brand-violet)', marginBottom: '16px' }} />
        <h2 style={{ fontSize: '26px', fontWeight: 700, margin: 0 }}>{t.v3.liveHall.noActiveTournament}</h2>
        <p style={{ color: 'var(--text-secondary)', marginTop: '8px', maxWidth: '460px' }}>
          {t.v3.liveHall.noActiveDesc}
        </p>
      </div>
    )
  }

  const template = resolveBrandingTemplate(activeTournament)
  const brand = getBrandingConfig(template, language)
  const standingsData = computeLiveStandingsDisplayData(activeTournament, participants, teams, players, language)
  const roundData = computeCurrentRoundDisplayData(activeTournament, participants, teams, players, language)

  const statusBadgeStyle = (status: string) => {
    if (status === 'finished') return { background: 'var(--success-light)', color: 'var(--success)' }
    if (status === 'disputed') return { background: 'var(--error-light)', color: 'var(--error)' }
    if (status === 'bye') return { background: 'var(--info-light)', color: 'var(--info)' }
    return { background: 'var(--warning-light)', color: '#b45309' }
  }

  return (
    <div
      className="live-hall-shell"
      data-testid={`live-window-${mode}`}
    >
      {/* Full-Width Responsive Live Hall Header */}
      <header
        data-testid="live-window-header"
        className="live-hall-header"
        style={{ borderTop: `3px solid ${brand.accentHex}` }}
      >
        <div className="live-hall-identity">
          <div
            className="live-hall-logo-box"
            style={{
              borderRadius: template === 'curius' ? '50%' : '10px',
              border: `1.5px solid ${brand.accentHex}44`,
            }}
          >
            <img
              src={brand.logoPath}
              alt={brand.brandTitle}
              style={{
                width: '100%',
                height: '100%',
                objectFit: template === 'curius' ? 'cover' : 'contain',
              }}
            />
          </div>
          <div className="live-hall-title-block">
            <div className="live-hall-eyebrow-row">
              <span className="live-hall-eyebrow" style={{ color: brand.accentHex }}>
                {brand.brandTitle}
              </span>
              <span
                className="live-hall-live-badge"
                style={{
                  backgroundColor: `${brand.accentHex}16`,
                  color: brand.accentHex,
                }}
              >
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: brand.accentHex,
                    animation: activeTournament.status === 'running' ? 'pulse 2s infinite' : 'none',
                  }}
                />
                LIVE
              </span>
            </div>
            <h1 className="live-hall-title" title={activeTournament.name}>
              {activeTournament.name}
            </h1>
            <div className="live-hall-meta-strip">
              <span
                className="live-hall-round-chip"
                style={{
                  backgroundColor: `${brand.accentHex}14`,
                  color: brand.accentHex,
                  borderColor: `${brand.accentHex}33`,
                }}
              >
                {t.v3.liveHall.roundLabel} {roundData.roundNumber} {t.v3.liveHall.of} {roundData.totalConfiguredRounds}
              </span>
              {activeTournament.date && (
                <span className="live-hall-meta-item">
                  <Calendar size={12} />
                  <span>{activeTournament.date}</span>
                </span>
              )}
              {activeTournament.venue && (
                <span className="live-hall-meta-item live-hall-meta-venue" title={activeTournament.venue}>
                  <MapPin size={12} />
                  <span>{activeTournament.venue}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Mode Tabs (Standings & Current Round) + EN/KZ/RU + Auto-Sync + Theme + Fullscreen */}
        <div className="live-hall-controls">
          <div className="live-hall-nav-tabs" role="tablist" aria-label="Live Hall Views">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'standings'}
              onClick={() => setMode('standings')}
              className={`live-hall-nav-btn ${mode === 'standings' ? 'active' : ''}`}
              style={mode === 'standings' ? { backgroundColor: brand.accentHex, color: '#ffffff' } : undefined}
            >
              <Trophy size={13} />
              <span>{t.v3.liveHall.standingsTitle}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'round'}
              onClick={() => setMode('round')}
              className={`live-hall-nav-btn ${mode === 'round' ? 'active' : ''}`}
              style={mode === 'round' ? { backgroundColor: brand.accentHex, color: '#ffffff' } : undefined}
            >
              <Layers size={13} />
              <span>{t.v3.liveHall.currentRoundTitle}</span>
            </button>
          </div>

          <div className="live-hall-utils">
            <div className="lang-switcher-group">
              {(['en', 'kz', 'ru'] as Language[]).map((langCode) => (
                <button
                  key={langCode}
                  type="button"
                  onClick={() => setLanguage(langCode)}
                  data-testid={`live-lang-${langCode}`}
                  className={`lang-switcher-btn ${language === langCode ? 'active' : ''}`}
                  style={language === langCode ? { backgroundColor: brand.accentHex, color: '#ffffff' } : undefined}
                >
                  {langCode.toUpperCase()}
                </button>
              ))}
            </div>

            <select
              className="form-select live-hall-refresh-select"
              value={refreshSec}
              onChange={(e) => setRefreshSec(Number(e.target.value))}
              aria-label={t.v3.liveHall.syncEvery}
            >
              <option value={2}>2s</option>
              <option value={5}>5s</option>
              <option value={10}>10s</option>
              <option value={0}>{t.v3.liveHall.manual}</option>
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-secondary btn-icon live-hall-icon-btn"
              aria-label={t.v3.auth.switchTheme}
              data-testid="live-theme-toggle"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="btn btn-secondary btn-icon live-hall-icon-btn"
              aria-label={isFullscreen ? t.v3.liveHall.exitFullscreen : t.v3.liveHall.fullscreen}
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content: Side-by-Side 74% Left Table Area + 26% Right Compact QR Panel */}
      <main
        className="live-hall-split-grid"
        style={{
          flex: 1,
          marginTop: '14px',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {/* LEFT COLUMN (72% on desktop): Large Standings / Current Round Table */}
        <section className="live-hall-main-col" data-testid="live-hall-table-column">
          {mode === 'standings' && (
            <>
              <div className="card" style={{ padding: 0, overflow: 'hidden' }} data-testid="live-standings-table-card">
                <div
                  style={{
                    padding: '14px 20px',
                    backgroundColor: brand.accentHex,
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '17px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>{t.v3.liveHall.overallLeaderboard}</span>
                  <span style={{ fontSize: '14px', opacity: 0.92 }}>
                    {standingsData.isIndividual
                      ? standingsData.overallIndividual.length
                      : standingsData.teamRows.length}
                  </span>
                </div>

                {standingsData.isIndividual ? (
                  standingsData.overallIndividual.length === 0 ? (
                    <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '16px' }}>
                      {t.v3.standings.noStandingsYet}
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="table w-full" style={{ fontSize: 'clamp(15px, 1.1vw, 18px)' }} data-testid="live-standings-table">
                        <thead>
                          <tr>
                            <th style={{ textAlign: 'center', width: '72px' }}>{t.v3.standings.rank}</th>
                            <th>{t.v3.standings.player}</th>
                            <th style={{ textAlign: 'center', width: '100px' }}>{t.v3.standings.points}</th>
                            <th style={{ textAlign: 'center', width: '84px' }}>{t.v3.standings.wins}</th>
                            <th style={{ textAlign: 'center', width: '112px' }}>{t.v3.standings.bhCut1}</th>
                            <th style={{ textAlign: 'center', width: '112px' }}>{t.v3.standings.buchholz}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {standingsData.overallIndividual.slice(0, 30).map((s) => (
                            <tr
                              key={s.participantId}
                              style={s.rankNumeric <= 3 ? { backgroundColor: 'var(--brand-violet-subtle)' } : undefined}
                            >
                              <td style={{ textAlign: 'center', fontWeight: 800, color: brand.accentHex, padding: '13px 14px' }}>
                                {s.rankLabel}
                              </td>
                              <td style={{ fontWeight: 700, color: 'var(--text-primary)', padding: '13px 14px' }}>
                                {s.fullName}
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: 900, fontSize: 'clamp(17px, 1.2vw, 20px)', color: 'var(--text-primary)', padding: '13px 14px' }}>
                                {s.points}
                              </td>
                              <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600, padding: '13px 14px' }}>
                                {s.wins}
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-primary)', padding: '13px 14px' }}>
                                {s.buchholzCut1.toFixed(1)}
                              </td>
                              <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600, padding: '13px 14px' }}>
                                {s.buchholz.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : standingsData.teamRows.length === 0 ? (
                  <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '16px' }}>
                    {t.v3.standings.noStandingsYet}
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="table w-full" style={{ fontSize: 'clamp(15px, 1.1vw, 18px)' }} data-testid="live-standings-table">
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'center', width: '72px' }}>{t.v3.standings.rank}</th>
                          <th>{t.v3.standings.team}</th>
                          <th style={{ textAlign: 'center', width: '100px' }}>{t.v3.standings.points}</th>
                          <th style={{ textAlign: 'center', width: '84px' }}>{t.v3.standings.wins}</th>
                          <th style={{ textAlign: 'center', width: '112px' }}>{t.v3.standings.bhCut1}</th>
                          <th style={{ textAlign: 'center', width: '112px' }}>{t.v3.standings.buchholz}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {standingsData.teamRows.map((tm) => (
                          <tr key={tm.teamId} style={tm.rank <= 3 ? { backgroundColor: 'var(--brand-violet-subtle)' } : undefined}>
                            <td style={{ textAlign: 'center', fontWeight: 800, color: brand.accentHex, padding: '13px 14px' }}>
                              {tm.rank}
                            </td>
                            <td style={{ fontWeight: 700, color: 'var(--text-primary)', padding: '13px 14px' }}>
                              {tm.teamName}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 900, fontSize: 'clamp(17px, 1.2vw, 20px)', color: 'var(--text-primary)', padding: '13px 14px' }}>
                              {tm.points}
                            </td>
                            <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600, padding: '13px 14px' }}>
                              {tm.wins}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--text-primary)', padding: '13px 14px' }}>
                              {tm.tiebreakPrimary.toFixed(1)}
                            </td>
                            <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600, padding: '13px 14px' }}>
                              {tm.tiebreakSecondary.toFixed(1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Men & Women Category Leaders below Overall Leaderboard inside left 72% area */}
              {standingsData.isIndividual && standingsData.separateMenAndWomen && (
                <div className="live-hall-categories-grid">
                  <div className="card" style={{ padding: '16px' }}>
                    <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800, color: brand.accentHex }}>
                      {t.v3.liveHall.menLeaders}
                    </h3>
                    {standingsData.menLeaders.slice(0, 6).map((s) => (
                      <div
                        key={s.participantId}
                        style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--border-color)', fontSize: '15px' }}
                      >
                        <span>
                          <strong>{s.rankLabel}.</strong> {s.fullName}
                        </span>
                        <strong style={{ color: 'var(--text-primary)' }}>{s.points}</strong>
                      </div>
                    ))}
                  </div>

                  <div className="card" style={{ padding: '16px' }}>
                    <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800, color: brand.accentHex }}>
                      {t.v3.liveHall.womenLeaders}
                    </h3>
                    {!standingsData.femalePrizesAwarded && standingsData.femalePrizeNotice ? (
                      <div className="text-sm" style={{ color: 'var(--warning)' }}>
                        {standingsData.womenLeaders.length === 0 && standingsData.menLeaders.length === 0
                          ? t.v3.standings.femalePrizesUnverified
                          : standingsData.femalePrizeNotice}
                      </div>
                    ) : (
                      standingsData.womenLeaders.slice(0, 6).map((s) => (
                        <div
                          key={s.participantId}
                          style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--border-color)', fontSize: '15px' }}
                        >
                          <span>
                            <strong>{s.rankLabel}.</strong> {s.fullName}
                          </span>
                          <strong style={{ color: 'var(--text-primary)' }}>{s.points}</strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {mode === 'round' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }} data-testid="live-round-table-card">
              <div
                style={{
                  padding: '14px 20px',
                  backgroundColor: brand.accentHex,
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '17px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>
                  {t.v3.liveHall.currentRoundTitle} — {t.v3.liveHall.roundLabel} {roundData.roundNumber || '—'}
                </span>
                <span style={{ textTransform: 'uppercase', fontSize: '13px', opacity: 0.92 }}>{roundData.roundStatus}</span>
              </div>

              {!roundData.hasMatches ? (
                <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '18px' }}>
                  {t.v3.liveHall.noRoundYet}
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="table w-full" style={{ fontSize: 'clamp(15px, 1.1vw, 18px)' }} data-testid="live-round-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'center', width: '76px' }}>{t.v3.liveHall.board}</th>
                        <th>{roundData.isIndividual ? t.v3.liveHall.white : t.v3.liveHall.homeTeam}</th>
                        <th style={{ textAlign: 'center', width: '150px' }}>{t.v3.liveHall.result}</th>
                        <th style={{ textAlign: 'right' }}>{roundData.isIndividual ? t.v3.liveHall.black : t.v3.liveHall.awayTeam}</th>
                        <th style={{ textAlign: 'center', width: '130px' }}>{t.v3.liveHall.status}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roundData.matches.map((m) => (
                        <tr key={m.id}>
                          <td style={{ textAlign: 'center', fontWeight: 800, color: brand.accentHex, padding: '13px 14px' }}>
                            {m.boardNumber}
                          </td>
                          <td style={{ fontWeight: 700, color: 'var(--text-primary)', padding: '13px 14px' }}>
                            <span
                              style={{
                                display: 'inline-block',
                                width: '10px',
                                height: '10px',
                                borderRadius: '50%',
                                backgroundColor: '#f8fafc',
                                border: '1.5px solid #64748b',
                                marginRight: '8px',
                                verticalAlign: 'middle',
                              }}
                            />
                            {m.whiteLabel}
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 900, fontSize: 'clamp(17px, 1.25vw, 20px)', color: m.isComplete ? 'var(--success)' : 'var(--text-secondary)', padding: '13px 14px' }}>
                            {m.resultText}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-primary)', padding: '13px 14px' }}>
                            {m.blackLabel}
                            {m.status !== 'bye' && (
                              <span
                                style={{
                                  display: 'inline-block',
                                  width: '10px',
                                  height: '10px',
                                  borderRadius: '50%',
                                  backgroundColor: '#0f172a',
                                  border: '1.5px solid #94a3b8',
                                  marginLeft: '8px',
                                  verticalAlign: 'middle',
                                }}
                              />
                            )}
                          </td>
                          <td style={{ textAlign: 'center', padding: '13px 14px' }}>
                            <span
                              style={{
                                padding: '4px 10px',
                                borderRadius: '8px',
                                fontSize: '12px',
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                ...statusBadgeStyle(m.status),
                              }}
                            >
                              {m.status === 'finished'
                                ? t.v3.liveHall.finished
                                : m.status === 'disputed'
                                  ? t.v3.liveHall.disputed
                                  : m.status === 'bye'
                                    ? t.v3.liveHall.bye
                                    : t.v3.liveHall.playing}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (26% on desktop, moves below table on <= 960px screens): Compact QR Panel */}
        <aside className="live-hall-qr-aside" data-testid="live-hall-qr-column">
          <PublicQrSharePanel
            tournament={activeTournament}
            participants={participants}
            teams={teams}
            players={players}
            accentHex={brand.accentHex}
            qrSize={128}
            variant="sidebar"
          />
        </aside>
      </main>

      <footer
        style={{
          marginTop: '18px',
          paddingTop: '10px',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '12px',
          color: 'var(--text-tertiary)',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <span>{t.v3.liveHall.publicScreenFooter}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <RefreshCw size={12} /> {t.v3.liveHall.updatedAt}: {lastUpdated.toLocaleTimeString()}
        </span>
      </footer>
    </div>
  )
}
