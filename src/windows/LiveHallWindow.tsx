// ============================================================================
// LIVE PROJECTOR WINDOWS — Curius v3.1 (Standings & Current Round Only)
// ============================================================================
// High-contrast projector display:
// - Top: Full-width Narxoz / Curius header with tournament info, date, round,
//   EN / KZ / RU language controls, and Light / Dark theme toggle.
// - Main area: Side-by-side 72% left Standings / Round table & 28% right QR panel
//   (stacking QR cleanly beneath the table on smaller screens).
// ============================================================================

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Activity, Award, Calendar, CheckCircle2, Clock, Layers, MapPin, Maximize2, Minimize2, Moon, RefreshCw, Sun, Trophy, Users } from 'lucide-react'
import { PublicQrSharePanel } from '../components/Common/QrCodeSvg'
import { useTranslation, type Language } from '../i18n'
import { getBrandingConfig, resolveBrandingTemplate } from '../lib/branding'
import {
  computeCurrentRoundDisplayData,
  computeLiveBroadcastInsights,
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
  const [changedMatchIds, setChangedMatchIds] = useState<Set<string>>(new Set())
  const [roundTransitionKey, setRoundTransitionKey] = useState(0)
  const prevMatchResultsRef = useRef<Map<string, string>>(new Map())
  const prevRoundNumberRef = useRef<number>(0)

  useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  useEffect(() => {
    reloadFromScopedCache()
    const syncNow = () => {
      reloadFromScopedCache()
      setLastUpdated(new Date())
    }
    const onStorage = (e: StorageEvent) => {
      if (
        (e.key && e.key.startsWith('curius-workspace-state')) ||
        (e.key && e.key.startsWith('curius-active-workspace')) ||
        e.key === 'curius-theme' ||
        e.key === 'curius-language'
      ) {
        syncNow()
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncNow()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', syncNow)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', syncNow)
      document.removeEventListener('visibilitychange', onVisibility)
    }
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

  const roundSnapshot = useMemo(
    () =>
      activeTournament
        ? computeCurrentRoundDisplayData(activeTournament, participants, teams, players, language)
        : null,
    [activeTournament, participants, teams, players, language]
  )

  // Detect live score or round transitions for subtle broadcast highlight animations
  useEffect(() => {
    if (!roundSnapshot) return
    const prevRound = prevRoundNumberRef.current
    if (prevRound !== 0 && prevRound !== roundSnapshot.roundNumber) {
      setRoundTransitionKey((k) => k + 1)
    }
    prevRoundNumberRef.current = roundSnapshot.roundNumber

    const updatedIds: string[] = []
    const nextMap = new Map<string, string>()
    for (const m of roundSnapshot.matches) {
      nextMap.set(m.id, m.resultText)
      const prevVal = prevMatchResultsRef.current.get(m.id)
      if (prevVal !== undefined && prevVal !== m.resultText) {
        updatedIds.push(m.id)
      }
    }
    prevMatchResultsRef.current = nextMap

    if (updatedIds.length > 0) {
      setChangedMatchIds(new Set(updatedIds))
      const timer = window.setTimeout(() => setChangedMatchIds(new Set()), 1500)
      return () => window.clearTimeout(timer)
    }
  }, [roundSnapshot])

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
  const roundData = roundSnapshot || computeCurrentRoundDisplayData(activeTournament, participants, teams, players, language)
  const insights = computeLiveBroadcastInsights(
    activeTournament,
    participants,
    teams,
    players,
    standingsData,
    roundData
  )

  const formatCode =
    activeTournament.format === 'swiss'
      ? 'SWISS'
      : activeTournament.format === 'round_robin'
        ? 'ROUND ROBIN'
        : activeTournament.format === 'knockout'
          ? 'KNOCKOUT'
          : 'TOURNAMENT'

  const statusBadgeStyle = (status: string) => {
    if (status === 'finished') return { background: 'var(--success-light)', color: 'var(--success)' }
    if (status === 'disputed') return { background: 'var(--error-light)', color: 'var(--error)' }
    if (status === 'bye') return { background: 'var(--info-light)', color: 'var(--info)' }
    return { background: 'var(--warning-light)', color: '#b45309' }
  }

  const rankBadgeClass = (rank: number) => {
    if (rank === 1) return 'live-rank-badge live-rank-gold'
    if (rank === 2) return 'live-rank-badge live-rank-silver'
    if (rank === 3) return 'live-rank-badge live-rank-bronze'
    return 'live-rank-badge'
  }

  const whitePct = insights.playedGames > 0 ? Math.round((insights.whiteWins / insights.playedGames) * 100) : 0
  const drawPct = insights.playedGames > 0 ? Math.round((insights.draws / insights.playedGames) * 100) : 0
  const blackPct = insights.playedGames > 0 ? Math.max(0, 100 - whitePct - drawPct) : 0

  return (
    <div
      className="live-hall-shell"
      data-testid={`live-window-${mode}`}
    >
      {/* Broadcast Top Header */}
      <header
        data-testid="live-window-header"
        className="live-hall-header"
        style={{ borderTop: `2.5px solid ${brand.accentHex}` }}
      >
        <div className="live-hall-identity">
          <div
            className="live-hall-logo-box"
            style={{
              borderRadius: template === 'curius' ? '50%' : '10px',
              border: `1.5px solid ${brand.accentHex}38`,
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
              <span className="live-hall-format-tag">{formatCode}</span>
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
                  backgroundColor: `${brand.accentHex}15`,
                  color: brand.accentHex,
                  borderColor: `${brand.accentHex}33`,
                }}
              >
                {t.v3.liveHall.roundLabel} {roundData.roundNumber} {t.v3.liveHall.of} {roundData.totalConfiguredRounds}
              </span>
              {roundData.hasMatches && (
                <span className="live-hall-meta-item" style={{ fontWeight: 600 }}>
                  <CheckCircle2 size={12} style={{ color: 'var(--success)' }} />
                  <span>
                    {insights.currentRoundFinishedBoards}/{insights.currentRoundTotalBoards}
                  </span>
                </span>
              )}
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

      {/* Main Content: Side-by-Side 74% Left Table Area + 26% Right Broadcast Sidebar */}
      <main
        className="live-hall-split-grid"
        style={{
          flex: 1,
          marginTop: '14px',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {/* LEFT COLUMN (74% on desktop): Standings / Current Round Table */}
        <section className="live-hall-main-col" data-testid="live-hall-table-column">
          {mode === 'standings' && (
            <>
              <div className="card live-board-card" style={{ padding: 0, overflow: 'hidden' }} data-testid="live-standings-table-card">
                <div
                  className="live-board-card-header"
                  style={{ backgroundColor: brand.accentHex }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <Trophy size={16} />
                    <span>{t.v3.liveHall.overallLeaderboard}</span>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <span className="live-header-pill">
                      {standingsData.isIndividual
                        ? standingsData.overallIndividual.length
                        : standingsData.teamRows.length}{' '}
                      {standingsData.isIndividual ? t.v3.liveHall.playersCount : t.v3.liveHall.teamsCount}
                    </span>
                  </div>
                </div>

                {standingsData.isIndividual ? (
                  standingsData.overallIndividual.length === 0 ? (
                    <div style={{ padding: '44px 20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '15px' }}>
                      {t.v3.standings.noStandingsYet}
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="table w-full live-broadcast-table" data-testid="live-standings-table">
                        <thead>
                          <tr>
                            <th style={{ textAlign: 'center', width: '68px' }}>{t.v3.standings.rank}</th>
                            <th>{t.v3.standings.player}</th>
                            <th style={{ textAlign: 'center', width: '92px' }}>{t.v3.standings.points}</th>
                            <th style={{ textAlign: 'center', width: '76px' }}>{t.v3.standings.wins}</th>
                            <th style={{ textAlign: 'center', width: '104px' }}>{t.v3.standings.bhCut1}</th>
                            <th style={{ textAlign: 'center', width: '104px' }}>{t.v3.standings.buchholz}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {standingsData.overallIndividual.slice(0, 30).map((s) => (
                            <tr
                              key={s.participantId}
                              className={s.rankNumeric <= 3 ? 'live-podium-row' : undefined}
                            >
                              <td style={{ textAlign: 'center' }}>
                                <span className={rankBadgeClass(s.rankNumeric)} style={s.rankNumeric > 3 ? { color: brand.accentHex } : undefined}>
                                  {s.rankLabel}
                                </span>
                              </td>
                              <td style={{ fontWeight: s.rankNumeric <= 3 ? 700 : 600, color: 'var(--text-primary)' }}>
                                {s.fullName}
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                <span className="live-points-pill">{s.points}</span>
                              </td>
                              <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600 }}>
                                {s.wins}
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: 600, color: 'var(--text-primary)' }}>
                                {s.buchholzCut1.toFixed(1)}
                              </td>
                              <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 500 }}>
                                {s.buchholz.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : standingsData.teamRows.length === 0 ? (
                  <div style={{ padding: '44px 20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '15px' }}>
                    {t.v3.standings.noStandingsYet}
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="table w-full live-broadcast-table" data-testid="live-standings-table">
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'center', width: '68px' }}>{t.v3.standings.rank}</th>
                          <th>{t.v3.standings.team}</th>
                          <th style={{ textAlign: 'center', width: '92px' }}>{t.v3.standings.points}</th>
                          <th style={{ textAlign: 'center', width: '76px' }}>{t.v3.standings.wins}</th>
                          <th style={{ textAlign: 'center', width: '104px' }}>{t.v3.standings.bhCut1}</th>
                          <th style={{ textAlign: 'center', width: '104px' }}>{t.v3.standings.buchholz}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {standingsData.teamRows.map((tm) => (
                          <tr key={tm.teamId} className={tm.rank <= 3 ? 'live-podium-row' : undefined}>
                            <td style={{ textAlign: 'center' }}>
                              <span className={rankBadgeClass(tm.rank)} style={tm.rank > 3 ? { color: brand.accentHex } : undefined}>
                                {tm.rank}
                              </span>
                            </td>
                            <td style={{ fontWeight: tm.rank <= 3 ? 700 : 600, color: 'var(--text-primary)' }}>
                              {tm.teamName}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span className="live-points-pill">{tm.points}</span>
                            </td>
                            <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600 }}>
                              {tm.wins}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 600, color: 'var(--text-primary)' }}>
                              {tm.tiebreakPrimary.toFixed(1)}
                            </td>
                            <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 500 }}>
                              {tm.tiebreakSecondary.toFixed(1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Men & Women Category Leaders below Overall Leaderboard */}
              {standingsData.isIndividual && standingsData.separateMenAndWomen && (
                <div className="live-hall-categories-grid">
                  <div className="card" style={{ padding: '14px 16px' }}>
                    <h3 style={{ margin: '0 0 8px', fontSize: '13.5px', fontWeight: 800, color: brand.accentHex, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Users size={14} /> {t.v3.liveHall.menLeaders}
                    </h3>
                    {standingsData.menLeaders.slice(0, 5).map((s) => (
                      <div key={s.participantId} className="live-cat-leader-row">
                        <span className="live-cat-leader-name">
                          <span className={rankBadgeClass(s.rankNumeric)} style={{ marginRight: '8px', minWidth: '22px', height: '22px', fontSize: '11px' }}>
                            {s.rankLabel}
                          </span>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.fullName}</span>
                        </span>
                        <strong className="live-cat-leader-pts">{s.points}</strong>
                      </div>
                    ))}
                  </div>

                  <div className="card" style={{ padding: '14px 16px' }}>
                    <h3 style={{ margin: '0 0 8px', fontSize: '13.5px', fontWeight: 800, color: brand.accentHex, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Award size={14} /> {t.v3.liveHall.womenLeaders}
                    </h3>
                    {!standingsData.femalePrizesAwarded && standingsData.femalePrizeNotice ? (
                      <div className="text-xs" style={{ color: 'var(--warning)', lineHeight: 1.45 }}>
                        {standingsData.womenLeaders.length === 0 && standingsData.menLeaders.length === 0
                          ? t.v3.standings.femalePrizesUnverified
                          : standingsData.femalePrizeNotice}
                      </div>
                    ) : (
                      standingsData.womenLeaders.slice(0, 5).map((s) => (
                        <div key={s.participantId} className="live-cat-leader-row">
                          <span className="live-cat-leader-name">
                            <span className={rankBadgeClass(s.rankNumeric)} style={{ marginRight: '8px', minWidth: '22px', height: '22px', fontSize: '11px' }}>
                              {s.rankLabel}
                            </span>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.fullName}</span>
                          </span>
                          <strong className="live-cat-leader-pts">{s.points}</strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {mode === 'round' && (
            <div
              key={`round-panel-${roundData.roundNumber}-${roundTransitionKey}`}
              className="card live-board-card live-round-transition"
              style={{ padding: 0, overflow: 'hidden' }}
              data-testid="live-round-table-card"
            >
              <div
                className="live-board-card-header"
                style={{ backgroundColor: brand.accentHex }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <Layers size={16} />
                  <span>
                    {t.v3.liveHall.currentRoundTitle} — {t.v3.liveHall.roundLabel} {roundData.roundNumber || '—'}
                  </span>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  {roundData.hasMatches && (
                    <span className="live-header-pill">
                      {insights.currentRoundFinishedBoards}/{insights.currentRoundTotalBoards} {t.v3.liveHall.completed}
                    </span>
                  )}
                  <span className="live-header-pill" style={{ textTransform: 'uppercase' }}>
                    {roundData.roundStatus}
                  </span>
                </div>
              </div>

              {!roundData.hasMatches ? (
                <div style={{ padding: '52px 20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '15px' }}>
                  {t.v3.liveHall.noRoundYet}
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="table w-full live-broadcast-table" data-testid="live-round-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'center', width: '68px' }}>{t.v3.liveHall.board}</th>
                        <th>{roundData.isIndividual ? t.v3.liveHall.white : t.v3.liveHall.homeTeam}</th>
                        <th style={{ textAlign: 'center', width: '132px' }}>{t.v3.liveHall.result}</th>
                        <th style={{ textAlign: 'right' }}>{roundData.isIndividual ? t.v3.liveHall.black : t.v3.liveHall.awayTeam}</th>
                        <th style={{ textAlign: 'center', width: '116px' }}>{t.v3.liveHall.status}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roundData.matches.map((m) => {
                        const isUpdated = changedMatchIds.has(m.id)
                        const whiteWon = m.resultText.startsWith('1') && !m.resultText.startsWith('½')
                        const blackWon = m.resultText.endsWith('1') && !m.resultText.endsWith('½')
                        return (
                          <tr
                            key={m.id}
                            className={`${m.isComplete ? 'live-board-row-done' : 'live-board-row-active'} ${isUpdated ? 'live-result-updated' : ''}`}
                          >
                            <td style={{ textAlign: 'center' }}>
                              <span className="live-board-num-badge" style={{ color: brand.accentHex }}>
                                {m.boardNumber}
                              </span>
                            </td>
                            <td>
                              <div className="live-player-cell">
                                <span className="chess-piece-dot chess-piece-white" aria-hidden="true" />
                                <span style={{ fontWeight: whiteWon ? 800 : 600, color: 'var(--text-primary)' }}>
                                  {m.whiteLabel}
                                </span>
                              </div>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                className={`live-score-pill ${
                                  m.status === 'disputed'
                                    ? 'is-disputed'
                                    : m.isComplete
                                      ? whiteWon || blackWon
                                        ? 'is-decisive'
                                        : 'is-complete'
                                      : 'is-pending'
                                }`}
                              >
                                {m.resultText}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="live-player-cell live-player-cell-right">
                                <span style={{ fontWeight: blackWon ? 800 : 600, color: m.status === 'bye' ? 'var(--text-tertiary)' : 'var(--text-primary)' }}>
                                  {m.blackLabel}
                                </span>
                                {m.status !== 'bye' && (
                                  <span className="chess-piece-dot chess-piece-black" aria-hidden="true" />
                                )}
                              </div>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                className="live-status-pill"
                                style={statusBadgeStyle(m.status)}
                              >
                                {m.status === 'playing' && <span className="live-status-dot" />}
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
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* RIGHT BROADCAST RAIL (26% on desktop, moves below table on <= 960px screens): Compact QR + Tournament Insights */}
        <aside className="live-hall-qr-aside" data-testid="live-hall-qr-column">
          <PublicQrSharePanel
            tournament={activeTournament}
            participants={participants}
            teams={teams}
            players={players}
            accentHex={brand.accentHex}
            qrSize={124}
            variant="sidebar"
            minimal
          />

          {/* Compact Tournament Insights Panel */}
          <section
            className="card live-insights-card"
            data-testid="live-tournament-insights"
          >
            <div className="live-insights-header">
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 800, color: 'var(--text-primary)' }}>
                <Activity size={14} style={{ color: brand.accentHex }} />
                <span>{t.v3.liveHall.insightsTitle}</span>
              </div>
              <span
                className="live-insights-round-pill"
                style={{ backgroundColor: `${brand.accentHex}16`, color: brand.accentHex }}
              >
                {t.v3.liveHall.roundPrefix}{roundData.roundNumber}/{roundData.totalConfiguredRounds}
              </span>
            </div>

            {/* Progress Bar & Boards Summary */}
            <div className="live-insights-block">
              <div className="live-insights-row">
                <span className="live-insights-label">{t.v3.liveHall.tournamentProgress}</span>
                <strong className="live-insights-value">{insights.overallProgressPct}%</strong>
              </div>
              <div className="live-progress-track">
                <div
                  className="live-progress-fill"
                  style={{ width: `${insights.overallProgressPct}%`, backgroundColor: brand.accentHex }}
                />
              </div>
              <div className="live-insights-submeta">
                <span>
                  {t.v3.liveHall.boardsDone}: <strong>{insights.currentRoundFinishedBoards}/{insights.currentRoundTotalBoards}</strong>
                </span>
                <span>
                  <strong>{insights.participantCount}</strong>{' '}
                  {standingsData.isIndividual ? t.v3.liveHall.playersCount : t.v3.liveHall.teamsCount}
                </span>
              </div>
            </div>

            {/* White / Draw / Black Result Distribution */}
            <div className="live-insights-block">
              <div className="live-insights-stats-grid">
                <div className="live-stat-mini">
                  <span className="live-stat-mini-label">
                    <span className="chess-piece-dot chess-piece-white" style={{ width: '8px', height: '8px' }} />
                    {t.v3.liveHall.whiteWins}
                  </span>
                  <strong className="live-stat-mini-val">{insights.whiteWins}</strong>
                </div>
                <div className="live-stat-mini">
                  <span className="live-stat-mini-label">{t.v3.liveHall.draws}</span>
                  <strong className="live-stat-mini-val">{insights.draws}</strong>
                </div>
                <div className="live-stat-mini">
                  <span className="live-stat-mini-label">
                    <span className="chess-piece-dot chess-piece-black" style={{ width: '8px', height: '8px' }} />
                    {t.v3.liveHall.blackWins}
                  </span>
                  <strong className="live-stat-mini-val">{insights.blackWins}</strong>
                </div>
              </div>
              {insights.playedGames > 0 && (
                <div className="live-wdl-bar" aria-label="White Draw Black split">
                  {whitePct > 0 && <div style={{ width: `${whitePct}%`, backgroundColor: '#e2e8f0' }} />}
                  {drawPct > 0 && <div style={{ width: `${drawPct}%`, backgroundColor: '#94a3b8' }} />}
                  {blackPct > 0 && <div style={{ width: `${blackPct}%`, backgroundColor: '#1e293b' }} />}
                </div>
              )}
            </div>

            {/* Top 3 Leaders */}
            {insights.topThree.length > 0 && (
              <div className="live-insights-block">
                <div className="live-insights-section-title">
                  <Trophy size={12} style={{ color: brand.accentHex }} />
                  <span>{t.v3.liveHall.topStandings}</span>
                </div>
                <div className="live-insights-list">
                  {insights.topThree.map((leader, idx) => (
                    <div key={leader.id} className="live-insights-leader-row">
                      <span className="live-insights-leader-left">
                        <span className={rankBadgeClass(idx + 1)} style={{ minWidth: '20px', height: '20px', fontSize: '10.5px' }}>
                          {leader.rankLabel}
                        </span>
                        <span className="live-insights-name">{leader.name}</span>
                      </span>
                      <span className="live-insights-pts">
                        {leader.points} {t.v3.liveHall.ptsShort}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Completed Results */}
            <div className="live-insights-block">
              <div className="live-insights-section-title">
                <Clock size={12} style={{ color: brand.accentHex }} />
                <span>{t.v3.liveHall.recentResults}</span>
              </div>
              {insights.recentResults.length === 0 ? (
                <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', lineHeight: 1.35 }}>
                  {t.v3.liveHall.noResultsYet}
                </div>
              ) : (
                <div className="live-insights-list">
                  {insights.recentResults.map((res) => (
                    <div key={res.id} className="live-insights-result-row">
                      <span className="live-insights-result-tag">
                        {t.v3.liveHall.roundPrefix}{res.roundNumber}·{res.boardNumber}
                      </span>
                      <span className="live-insights-result-names" title={`${res.whiteLabel} — ${res.blackLabel}`}>
                        <span style={{ fontWeight: res.winnerSide === 'white' ? 700 : 500 }}>{res.whiteLabel}</span>
                        <span style={{ color: 'var(--text-tertiary)', margin: '0 3px' }}>–</span>
                        <span style={{ fontWeight: res.winnerSide === 'black' ? 700 : 500 }}>{res.blackLabel}</span>
                      </span>
                      <span className="live-insights-result-score">{res.resultText}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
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
