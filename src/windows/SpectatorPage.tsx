import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Check,
  ChevronRight,
  Database,
  Download,
  Flame,
  Moon,
  QrCode,
  Radio,
  Search,
  Share2,
  ShieldCheck,
  Sun,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react'
import { useTranslation, type Language } from '../i18n'
import { useWorkspaceStore } from '../stores/workspaceStore'
import { getBrandingConfig } from '../lib/branding'
import { serializeSvgElement, triggerFileDownload } from '../components/Common/QrCodeSvg'
import {
  buildSpectatorRelativePath,
  buildSpectatorUrl,
  fetchPublicRelayInfo,
  fetchPublicTournamentByCode,
  filterSpectatorPlayers,
  parseSpectatorRouteParams,
  resolvePublicSpectatorOrigin,
  type PublicPlayerProfile,
  type PublicRelayInfo,
  type PublicSpectatorRosterResult,
} from '../lib/spectatorDisplay'
import { AnimatedNumber } from '../components/Spectator/AnimatedNumber'
import { PlayerCharts } from '../components/Spectator/PlayerCharts'
import { PlayerCompareView } from '../components/Spectator/PlayerCompareView'
import { PositionExplanationCard } from '../components/Spectator/PositionExplanationCard'
import { RoundTimelineHistory } from '../components/Spectator/RoundTimelineHistory'
import { StandingsLeaderboardView } from '../components/Spectator/StandingsLeaderboardView'
import { formatCriterionValue } from '../components/Spectator/spectatorHelpers'
import '../styles/spectator.css'

type PortalTab = 'search' | 'profile' | 'standings' | 'compare'
type LoadStatus = 'loading' | 'ok' | 'db_unconfigured' | 'backend_error' | 'not_found'

const PODIUM_MEDAL_COLORS = ['#eab308', '#94a3b8', '#b45309'] as const

const SpectatorPage: React.FC = () => {
  const { t, language } = useTranslation()
  const sp = t.v3.spectator
  const lh = t.v3.liveHall
  const location = useLocation()
  const navigate = useNavigate()
  const theme = useWorkspaceStore((s) => s.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const setStoreLanguage = useWorkspaceStore((s) => s.setLanguage)

  const routeIds = useMemo(
    () => parseSpectatorRouteParams(location.pathname, location.search),
    [location.pathname, location.search]
  )

  const [loadStatus, setLoadStatus] = useState<LoadStatus>('loading')
  const [errorDetail, setErrorDetail] = useState<string>('')
  const [roster, setRoster] = useState<PublicSpectatorRosterResult | null>(null)
  const [relayInfo, setRelayInfo] = useState<PublicRelayInfo | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState<PortalTab>(() => (routeIds.playerCode ? 'profile' : 'search'))
  const [showQrModal, setShowQrModal] = useState(false)
  const [copiedShare, setCopiedShare] = useState(false)

  const qrSvgWrapRef = useRef<HTMLDivElement | null>(null)
  const qrCanvasWrapRef = useRef<HTMLDivElement | null>(null)
  const prevRoutePlayerCodeRef = useRef<string | null>(routeIds.playerCode)

  // Keep active tab synced cleanly when navigating into or out of /s/:code/p/:playerCode
  useEffect(() => {
    const prev = prevRoutePlayerCodeRef.current
    const curr = routeIds.playerCode
    if (curr && curr !== prev) {
      setActiveTab('profile')
      setShowQrModal(false)
    } else if (!curr && prev) {
      setActiveTab((tab) => (tab === 'profile' ? 'search' : tab))
      setShowQrModal(false)
    }
    prevRoutePlayerCodeRef.current = curr
  }, [routeIds.playerCode])

  const loadTournamentData = useCallback(async () => {
    if (!routeIds.tournamentCode) {
      setRoster(null)
      setLoadStatus('not_found')
      return
    }
    const resp = await fetchPublicTournamentByCode(routeIds.tournamentCode, routeIds.playerCode)
    if (resp.ok && resp.tournament) {
      setRoster(resp.tournament)
      setLoadStatus('ok')
      setErrorDetail('')
    } else if (!resp.databaseConfigured) {
      setRoster(null)
      setLoadStatus('db_unconfigured')
      setErrorDetail(resp.error || '')
    } else if (resp.upstreamError) {
      setRoster(null)
      setLoadStatus('backend_error')
      setErrorDetail(resp.error || '')
    } else {
      setRoster(null)
      setLoadStatus('not_found')
      setErrorDetail(resp.error || '')
    }
  }, [routeIds.tournamentCode, routeIds.playerCode])

  useEffect(() => {
    let active = true
    void fetchPublicRelayInfo().then((info) => {
      if (active && info) setRelayInfo(info)
    })
    void loadTournamentData()
    const timer = window.setInterval(() => {
      if (active) void loadTournamentData()
    }, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [loadTournamentData])

  const brand = useMemo(
    () => getBrandingConfig(roster?.brandingTemplate ?? 'curius', language),
    [roster?.brandingTemplate, language]
  )

  // Resolve the currently selected player from the URL playerCode (no auto-pick on landing /s/:code)
  const selectedPlayer: PublicPlayerProfile | null = useMemo(() => {
    if (!roster || roster.players.length === 0 || !routeIds.playerCode) return null
    const target = routeIds.playerCode.trim().toUpperCase()
    return roster.players.find((p) => p.playerCode.toUpperCase() === target) || null
  }, [roster, routeIds.playerCode])

  const top3Players = useMemo(() => (roster ? roster.players.slice(0, 3) : []), [roster])
  const leader = roster?.players[0] ?? null

  const searchMatches = useMemo(() => {
    if (!roster || !searchQuery.trim()) return []
    return filterSpectatorPlayers(roster.players, searchQuery)
  }, [roster, searchQuery])

  const originResolution = useMemo(
    () => resolvePublicSpectatorOrigin(relayInfo?.preferredOrigin),
    [relayInfo?.preferredOrigin]
  )

  const directPlayerUrl = useMemo(() => {
    if (!roster || !selectedPlayer) return ''
    return buildSpectatorUrl({
      tournamentCode: roster.tournamentCode,
      playerCode: selectedPlayer.playerCode,
      origin: originResolution.origin,
    })
  }, [roster, selectedPlayer, originResolution.origin])

  const handleSelectPlayer = useCallback(
    (playerCode: string) => {
      if (!roster) return
      navigate(buildSpectatorRelativePath(roster.tournamentCode, playerCode))
      setActiveTab('profile')
      setShowQrModal(false)
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        try {
          window.scrollTo({ top: 0, behavior: 'smooth' })
        } catch {
          window.scrollTo(0, 0)
        }
      }
    },
    [navigate, roster]
  )

  const handleBackToSearch = useCallback(() => {
    if (!roster) return
    navigate(buildSpectatorRelativePath(roster.tournamentCode))
    setActiveTab('search')
    setShowQrModal(false)
  }, [navigate, roster])

  const handleShareProfile = async () => {
    if (!directPlayerUrl || !selectedPlayer || !roster) return
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${selectedPlayer.fullName} — ${roster.tournamentName}`,
          url: directPlayerUrl,
        })
        return
      } catch {
        // User cancelled or Web Share unsupported in desktop browser; fall back to copy
      }
    }
    try {
      await navigator.clipboard.writeText(directPlayerUrl)
      setCopiedShare(true)
      window.setTimeout(() => setCopiedShare(false), 2000)
    } catch {
      // Clipboard blocked
    }
  }

  const handleDownloadPlayerPng = () => {
    const canvas = qrCanvasWrapRef.current?.querySelector('canvas')
    if (!canvas || !roster || !selectedPlayer) return
    const dataUrl = canvas.toDataURL('image/png')
    triggerFileDownload(dataUrl, `curius-player-${roster.tournamentCode}-${selectedPlayer.playerCode}.png`)
  }

  const handleDownloadPlayerSvg = () => {
    const svg = qrSvgWrapRef.current?.querySelector('svg')
    if (!svg || !roster || !selectedPlayer) return
    const xml = serializeSvgElement(svg)
    triggerFileDownload(
      new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }),
      `curius-player-${roster.tournamentCode}-${selectedPlayer.playerCode}.svg`
    )
  }

  const handleLanguageChange = (langCode: Language) => {
    setStoreLanguage(langCode)
  }

  const formatStreakText = (p: PublicPlayerProfile): string => {
    if (!p.currentStreak || p.currentStreak.count <= 0 || p.currentStreak.type === 'none') {
      return sp.noStreak
    }
    const label =
      p.currentStreak.type === 'W'
        ? sp.winStreak
        : p.currentStreak.type === 'D'
          ? sp.drawStreak
          : sp.lossStreak
    return `${p.currentStreak.count} ${label}`
  }

  const comparePrimaryPlayer = selectedPlayer || roster?.players[0] || null
  const isCompletedTournament = Boolean(
    roster && (roster.status === 'completed' || (roster.totalRounds > 0 && roster.completedRounds >= roster.totalRounds))
  )

  return (
    <div className="sp-root" data-testid="spectator-page">
      {/* Sticky Mobile-First Top Bar & Navigation */}
      <header className="sp-header">
        <div className="sp-container">
          <div className="sp-header-inner">
            <div className="sp-brand-block">
              <img src={brand.logoPath} alt={brand.brandTitle} className="sp-brand-logo" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <h1 className="sp-title">{sp.pageTitle}</h1>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    marginTop: '2px',
                    overflow: 'hidden',
                  }}
                >
                  {roster ? (
                    <>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontWeight: 600,
                        }}
                      >
                        {roster.tournamentName}
                      </span>
                      <span
                        style={{
                          fontFamily: "'JetBrains Mono', monospace",
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '999px',
                          backgroundColor: `${brand.accentHex}18`,
                          color: brand.accentHex,
                          flexShrink: 0,
                        }}
                      >
                        {roster.tournamentCode}
                      </span>
                    </>
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <ShieldCheck size={12} style={{ color: 'var(--success)' }} />
                      {sp.publicReadOnlyBadge}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="sp-controls">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={t.settings.theme}
                data-testid="spectator-theme-toggle"
                className="btn btn-secondary btn-sm"
                style={{ minHeight: '34px', minWidth: '34px', padding: '0 8px' }}
              >
                {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
              </button>

              {(['en', 'kz', 'ru'] as const).map((langCode) => (
                <button
                  key={langCode}
                  type="button"
                  onClick={() => handleLanguageChange(langCode)}
                  className={`btn btn-sm ${language === langCode ? 'btn-primary' : 'btn-ghost'}`}
                  style={{
                    minHeight: '34px',
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 800,
                    backgroundColor: language === langCode ? brand.accentHex : undefined,
                    borderColor: language === langCode ? brand.accentHex : undefined,
                  }}
                >
                  {langCode.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {roster && (
            <nav className="sp-nav-bar" aria-label={sp.pageTitle}>
              <button
                type="button"
                onClick={() => setActiveTab('search')}
                data-testid="spectator-tab-search"
                className={`sp-nav-tab ${activeTab === 'search' ? 'sp-nav-tab-active' : ''}`}
                style={activeTab === 'search' ? { backgroundColor: brand.accentHex } : undefined}
              >
                <Search size={14} />
                <span>{sp.navSearch}</span>
              </button>

              <button
                type="button"
                disabled={!selectedPlayer}
                onClick={() => selectedPlayer && setActiveTab('profile')}
                data-testid="spectator-tab-profile"
                className={`sp-nav-tab ${activeTab === 'profile' ? 'sp-nav-tab-active' : ''}`}
                style={activeTab === 'profile' ? { backgroundColor: brand.accentHex } : undefined}
              >
                <User size={14} />
                <span>{sp.navProfile}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('standings')}
                data-testid="spectator-tab-standings"
                className={`sp-nav-tab ${activeTab === 'standings' ? 'sp-nav-tab-active' : ''}`}
                style={activeTab === 'standings' ? { backgroundColor: brand.accentHex } : undefined}
              >
                <Trophy size={14} />
                <span>{sp.navStandings}</span>
              </button>

              <button
                type="button"
                disabled={roster.players.length < 2}
                onClick={() => setActiveTab('compare')}
                data-testid="spectator-tab-compare"
                className={`sp-nav-tab ${activeTab === 'compare' ? 'sp-nav-tab-active' : ''}`}
                style={activeTab === 'compare' ? { backgroundColor: brand.accentHex } : undefined}
              >
                <ArrowLeftRight size={14} />
                <span>{sp.navCompare}</span>
              </button>
            </nav>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="sp-container" style={{ paddingTop: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {loadStatus === 'loading' && (
          <div className="sp-card" data-testid="spectator-loading" style={{ textAlign: 'center', padding: '40px 18px' }}>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-secondary)' }}>{lh.loadingStats}</div>
          </div>
        )}

        {loadStatus === 'db_unconfigured' && (
          <div className="sp-card" data-testid="spectator-db-unconfigured" style={{ textAlign: 'center', padding: '32px 18px' }}>
            <Database size={36} style={{ color: 'var(--warning)', margin: '0 auto 10px' }} />
            <div style={{ fontSize: '17px', fontWeight: 800, marginBottom: '6px' }}>{sp.noTournament}</div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '520px', margin: '0 auto' }}>
              {lh.dbNotConfiguredWarning}
            </div>
          </div>
        )}

        {loadStatus === 'backend_error' && (
          <div className="sp-card" data-testid="spectator-backend-error" style={{ textAlign: 'center', padding: '32px 18px' }}>
            <AlertTriangle size={36} style={{ color: 'var(--error)', margin: '0 auto 10px' }} />
            <div style={{ fontSize: '17px', fontWeight: 800, marginBottom: '6px' }}>{sp.backendError}</div>
            {errorDetail && (
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', maxWidth: '520px', margin: '0 auto' }}>
                {errorDetail}
              </div>
            )}
          </div>
        )}

        {loadStatus === 'not_found' && (
          <div className="sp-card" data-testid="spectator-not-found" style={{ textAlign: 'center', padding: '40px 18px' }}>
            <Trophy size={36} style={{ color: 'var(--text-tertiary)', margin: '0 auto 10px' }} />
            <div style={{ fontSize: '18px', fontWeight: 800, marginBottom: '6px' }}>{sp.noTournament}</div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{sp.noTournamentDesc}</div>
          </div>
        )}

        {/* ================================================================
            VIEW 1: LANDING SEARCH EXPERIENCE (/s/:code)
            Focuses on finding a player instead of dumping a huge table.
           ================================================================ */}
        {loadStatus === 'ok' && roster && activeTab === 'search' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} data-testid="spectator-search-view">
            {/* Hero Player Finder Card */}
            <section className="sp-card" data-testid="spectator-landing-hero" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                  <h2 style={{ fontSize: '19px', fontWeight: 800, margin: 0, lineHeight: 1.2 }}>
                    {sp.heroFindYourPlayer}
                  </h2>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                    {sp.heroSubtitle}
                  </p>
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 9px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 700,
                    backgroundColor: isCompletedTournament ? 'var(--success-light)' : 'var(--warning-light)',
                    color: isCompletedTournament ? 'var(--success)' : '#b45309',
                    flexShrink: 0,
                  }}
                >
                  {isCompletedTournament ? sp.final : sp.provisional}
                </span>
              </div>

              <div className="sp-search-wrap">
                <Search
                  size={17}
                  style={{ position: 'absolute', left: '14px', color: brand.accentHex, pointerEvents: 'none' }}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={sp.searchPlaceholder}
                  aria-label={sp.searchPlaceholder}
                  data-testid="spectator-search-input"
                  className="sp-search-input"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={sp.clearSearch}
                    data-testid="spectator-clear-search-btn"
                    style={{
                      position: 'absolute',
                      right: '8px',
                      minWidth: '34px',
                      minHeight: '34px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {/* Dynamic Search Suggestions / Matches */}
              {searchQuery.trim().length > 0 && (
                <div data-testid="spectator-search-results" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    {sp.matchingResults} ({searchMatches.length})
                  </div>

                  {searchMatches.length === 0 ? (
                    <div
                      data-testid="spectator-search-empty"
                      style={{
                        padding: '18px 14px',
                        borderRadius: '12px',
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-light)',
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{sp.noMatchingPlayers}</span>
                      <button type="button" onClick={() => setSearchQuery('')} className="btn btn-secondary btn-sm">
                        {sp.clearSearch}
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                      {searchMatches.map((pl) => (
                        <button
                          key={pl.playerCode}
                          type="button"
                          onClick={() => handleSelectPlayer(pl.playerCode)}
                          data-testid={`spectator-player-btn-${pl.playerCode}`}
                          className="sp-player-result-btn"
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                            <span
                              className="sp-tabular"
                              style={{
                                minWidth: '34px',
                                height: '30px',
                                padding: '0 6px',
                                borderRadius: '8px',
                                backgroundColor: `${brand.accentHex}15`,
                                color: brand.accentHex,
                                fontWeight: 800,
                                fontSize: '12px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              #{pl.rankLabel}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontWeight: 800,
                                  fontSize: '14px',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {pl.fullName}
                              </div>
                              <div
                                style={{
                                  fontSize: '11px',
                                  color: 'var(--text-secondary)',
                                  display: 'flex',
                                  gap: '6px',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{pl.playerCode}</span>
                                {(pl.teamName || pl.university) && (
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    • {pl.teamName || pl.university}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                            <div style={{ textAlign: 'right' }}>
                              <div className="sp-tabular" style={{ fontWeight: 800, fontSize: '14px', color: brand.accentHex }}>
                                {formatCriterionValue(pl.points, 'points')} {sp.points}
                              </div>
                              <div className="sp-tabular" style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>
                                {pl.wins}W-{pl.draws}D-{pl.losses}L • {Math.round(pl.performancePct)}%
                              </div>
                            </div>
                            <ChevronRight size={15} style={{ color: 'var(--text-tertiary)' }} />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Direct route was opened with an unrecognized playerCode notice */}
              {routeIds.playerCode && !selectedPlayer && searchQuery.trim().length === 0 && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-color)',
                    fontSize: '12px',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {sp.noMatchingPlayers} ({routeIds.playerCode})
                </div>
              )}
            </section>

            {/* Compact Tournament Overview Strip */}
            <section className="sp-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)' }}>{roster.tournamentName}</div>
                  {(roster.venue || roster.date) && (
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {[roster.venue, roster.date].filter(Boolean).join(' • ')}
                    </div>
                  )}
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: 'var(--success)',
                  }}
                >
                  <Radio size={12} /> {sp.liveSyncActive}
                </span>
              </div>

              <div className="sp-summary-strip">
                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    {sp.registeredPlayers}
                  </div>
                  <div className="sp-tabular" style={{ fontSize: '18px', fontWeight: 800, marginTop: '2px' }}>
                    {roster.players.length}
                  </div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    {sp.currentRoundLabel}
                  </div>
                  <div className="sp-tabular" style={{ fontSize: '18px', fontWeight: 800, marginTop: '2px' }}>
                    {roster.currentRound}/{roster.totalRounds}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!leader}
                  onClick={() => leader && handleSelectPlayer(leader.playerCode)}
                  className="sp-mini-stat"
                  style={{
                    textAlign: 'left',
                    cursor: leader ? 'pointer' : 'default',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    {sp.tournamentLeader}
                  </div>
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 800,
                      color: brand.accentHex,
                      marginTop: '3px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {leader ? `${leader.fullName} (${formatCriterionValue(leader.points)} )`.replace(' )', ')') : '—'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('standings')}
                  data-testid="browse-standings-btn"
                  className="sp-mini-stat"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: `1px solid ${brand.accentHex}44`,
                    backgroundColor: `${brand.accentHex}10`,
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 700, color: brand.accentHex, textTransform: 'uppercase' }}>
                    {sp.navStandings}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 800, marginTop: '3px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                    <span>{sp.browseStandings}</span>
                    <ChevronRight size={14} style={{ color: brand.accentHex, flexShrink: 0 }} />
                  </div>
                </button>
              </div>
            </section>

            {/* Compact Top 3 Podium */}
            {top3Players.length > 0 && (
              <section className="sp-card" data-testid="spectator-top3-podium" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <h3 className="sp-section-title">
                    <Award size={16} style={{ color: brand.accentHex }} />
                    {sp.top3Podium}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('standings')}
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: '12px', color: brand.accentHex, padding: '4px 8px' }}
                  >
                    {sp.browseStandings} →
                  </button>
                </div>

                <div className="sp-podium-grid">
                  {top3Players.map((pl, idx) => {
                    const medalColor = PODIUM_MEDAL_COLORS[idx] || brand.accentHex
                    return (
                      <button
                        key={pl.playerCode}
                        type="button"
                        onClick={() => handleSelectPlayer(pl.playerCode)}
                        data-testid={`podium-player-btn-${pl.playerCode}`}
                        className="sp-player-result-btn"
                        style={{
                          minHeight: '58px',
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: idx === 0 ? `${medalColor}88` : 'var(--border-color)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
                          <span
                            className="sp-tabular"
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '8px',
                              backgroundColor: `${medalColor}22`,
                              color: medalColor,
                              fontWeight: 900,
                              fontSize: '13px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            #{pl.rankLabel}
                          </span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontWeight: 800,
                                fontSize: '13px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {pl.fullName}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                              {pl.wins}W · {pl.draws}D · {pl.losses}L
                            </div>
                          </div>
                        </div>
                        <span className="sp-tabular" style={{ fontWeight: 900, fontSize: '15px', color: brand.accentHex, flexShrink: 0 }}>
                          {formatCriterionValue(pl.points, 'points')}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ================================================================
            VIEW 2: DEDICATED PLAYER PROFILE & ANALYTICS (/s/:code/p/:playerCode)
           ================================================================ */}
        {loadStatus === 'ok' && roster && activeTab === 'profile' && selectedPlayer && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} data-testid="spectator-player-profile">
            {/* Back + Action Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleBackToSearch}
                data-testid="spectator-back-to-search-btn"
                className="btn btn-secondary btn-sm"
                style={{ minHeight: '38px' }}
              >
                <ArrowLeft size={14} />
                {sp.backToSearch}
              </button>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => void handleShareProfile()}
                  data-testid="share-profile-btn"
                  className="btn btn-secondary btn-sm"
                  style={{ minHeight: '38px' }}
                >
                  {copiedShare ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Share2 size={14} />}
                  {copiedShare ? sp.shareUrlCopied : sp.shareProfile}
                </button>

                <button
                  type="button"
                  onClick={() => setShowQrModal((v) => !v)}
                  data-testid="player-qr-toggle-btn"
                  className="btn btn-secondary btn-sm"
                  style={{ minHeight: '38px' }}
                >
                  <QrCode size={14} style={{ color: brand.accentHex }} />
                  {lh.sharePlayerQr}
                </button>
              </div>
            </div>

            {/* Player Direct QR Drawer */}
            {showQrModal && directPlayerUrl && (
              <div
                data-testid="player-direct-qr-panel"
                className="sp-card"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '14px',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                <div
                  ref={qrSvgWrapRef}
                  style={{ padding: '6px', backgroundColor: '#ffffff', borderRadius: '10px', flexShrink: 0 }}
                >
                  <QRCodeSVG value={directPlayerUrl} size={96} level="M" marginSize={3} />
                </div>
                <div ref={qrCanvasWrapRef} style={{ display: 'none' }} aria-hidden="true">
                  <QRCodeCanvas value={directPlayerUrl} size={512} level="M" marginSize={4} />
                </div>
                <div style={{ flex: '1 1 200px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontWeight: 800, fontSize: '13px' }}>
                    {selectedPlayer.fullName} — {lh.sharePlayerQr}
                  </div>
                  <div
                    data-testid="player-qr-short-url"
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      color: brand.accentHex,
                      wordBreak: 'break-all',
                    }}
                  >
                    {directPlayerUrl}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button type="button" onClick={handleDownloadPlayerPng} className="btn btn-secondary btn-sm">
                      <Download size={13} /> {lh.downloadPng}
                    </button>
                    <button type="button" onClick={handleDownloadPlayerSvg} className="btn btn-secondary btn-sm">
                      <Download size={13} /> {lh.downloadSvg}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Player Identity Header Card */}
            <section className="sp-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0, flex: '1 1 210px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap', marginBottom: '6px' }}>
                    <span
                      className="sp-tabular"
                      style={{
                        padding: '4px 10px',
                        borderRadius: '999px',
                        fontSize: '12px',
                        fontWeight: 900,
                        backgroundColor: `${brand.accentHex}18`,
                        color: brand.accentHex,
                      }}
                    >
                      {sp.rank} #{selectedPlayer.rankLabel}
                    </span>
                    <span
                      style={{
                        padding: '4px 9px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: selectedPlayer.isProvisional ? 'var(--warning-light)' : 'var(--success-light)',
                        color: selectedPlayer.isProvisional ? '#b45309' : 'var(--success)',
                      }}
                    >
                      {selectedPlayer.isProvisional ? sp.provisional : sp.final}
                    </span>
                    <span
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '11px',
                        color: 'var(--text-tertiary)',
                        fontWeight: 700,
                      }}
                    >
                      {selectedPlayer.playerCode}
                    </span>
                  </div>

                  <h2 style={{ fontSize: '21px', fontWeight: 900, margin: 0, lineHeight: 1.2, wordBreak: 'break-word' }}>
                    {selectedPlayer.fullName}
                  </h2>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '6px 10px',
                      marginTop: '6px',
                      fontSize: '12px',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {selectedPlayer.teamName && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                        <Users size={13} style={{ color: brand.accentHex }} />
                        {selectedPlayer.teamName}
                      </span>
                    )}
                    {[selectedPlayer.university, selectedPlayer.faculty, selectedPlayer.academicYear].filter(Boolean).length > 0 && (
                      <span>
                        {[selectedPlayer.university, selectedPlayer.faculty, selectedPlayer.academicYear]
                          .filter(Boolean)
                          .join(' • ')}
                      </span>
                    )}
                    {selectedPlayer.startingRank !== null && (
                      <span className="sp-tabular">
                        {sp.startingSeed}: #{selectedPlayer.startingRank}
                      </span>
                    )}
                    {selectedPlayer.rating !== null && (
                      <span className="sp-tabular">
                        {sp.initialRating}: <strong>{selectedPlayer.rating}</strong>
                      </span>
                    )}
                    {selectedPlayer.deskNumber !== undefined && (
                      <span className="sp-tabular">
                        {sp.boardPrefix} #{selectedPlayer.deskNumber}
                      </span>
                    )}
                  </div>
                </div>

                {/* Big Points Pill */}
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '14px',
                    backgroundColor: `${brand.accentHex}14`,
                    border: `1px solid ${brand.accentHex}40`,
                    textAlign: 'center',
                    minWidth: '90px',
                  }}
                >
                  <div style={{ fontSize: '10px', fontWeight: 800, color: brand.accentHex, textTransform: 'uppercase' }}>
                    {sp.points}
                  </div>
                  <div className="sp-tabular" style={{ fontSize: '24px', fontWeight: 900, color: brand.accentHex, lineHeight: 1.1 }}>
                    <AnimatedNumber value={selectedPlayer.points} decimals={2} />
                  </div>
                </div>
              </div>

              {/* Mobile-First 2x4 / Desktop 4x2 Performance KPI Grid */}
              <div className="sp-kpi-grid" data-testid="spectator-kpi-grid">
                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.winsLabel}</div>
                  <div className="sp-tabular" style={{ fontSize: '19px', fontWeight: 800, color: 'var(--success)', marginTop: '2px' }}>
                    <AnimatedNumber value={selectedPlayer.wins} />
                  </div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.drawsLabel}</div>
                  <div className="sp-tabular" style={{ fontSize: '19px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>
                    <AnimatedNumber value={selectedPlayer.draws} />
                  </div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.lossesLabel}</div>
                  <div className="sp-tabular" style={{ fontSize: '19px', fontWeight: 800, color: 'var(--error)', marginTop: '2px' }}>
                    <AnimatedNumber value={selectedPlayer.losses} />
                  </div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.playedLabel}</div>
                  <div className="sp-tabular" style={{ fontSize: '19px', fontWeight: 800, marginTop: '2px' }}>
                    <AnimatedNumber value={selectedPlayer.played} />
                  </div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.performance}</div>
                  <div className="sp-tabular" style={{ fontSize: '18px', fontWeight: 800, color: brand.accentHex, marginTop: '2px' }}>
                    <AnimatedNumber value={selectedPlayer.performancePct} decimals={1} suffix="%" />
                  </div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.winPctLabel}</div>
                  <div className="sp-tabular" style={{ fontSize: '18px', fontWeight: 800, marginTop: '2px' }}>
                    <AnimatedNumber value={selectedPlayer.winPct} decimals={1} suffix="%" />
                  </div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Flame size={12} style={{ color: brand.accentHex }} /> {sp.streakLabel}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 800, marginTop: '4px' }}>{formatStreakText(selectedPlayer)}</div>
                </div>

                <div className="sp-mini-stat">
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.avgOppRating}</div>
                  <div className="sp-tabular" style={{ fontSize: '14px', fontWeight: 800, marginTop: '3px' }}>
                    {selectedPlayer.avgOpponentRating !== null
                      ? `${Math.round(selectedPlayer.avgOpponentRating)} (${selectedPlayer.avgOpponentRatingCount} ${sp.ratedOppsSuffix})`
                      : sp.noRatedOpps}
                  </div>
                </div>
              </div>

              {/* White vs Black Score Split Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                <div className="sp-mini-stat" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <span
                      style={{
                        width: '14px',
                        height: '14px',
                        borderRadius: '4px',
                        backgroundColor: '#ffffff',
                        border: '1px solid var(--border-color)',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontSize: '12px', fontWeight: 700 }}>{sp.whiteStats}</span>
                  </div>
                  <span className="sp-tabular" style={{ fontSize: '13px', fontWeight: 800 }}>
                    {formatCriterionValue(selectedPlayer.whiteScore)} / {selectedPlayer.whiteGames} ({Math.round(selectedPlayer.whiteScorePct)}%)
                  </span>
                </div>

                <div className="sp-mini-stat" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <span
                      style={{
                        width: '14px',
                        height: '14px',
                        borderRadius: '4px',
                        backgroundColor: '#1e293b',
                        border: '1px solid var(--border-color)',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontSize: '12px', fontWeight: 700 }}>{sp.blackStats}</span>
                  </div>
                  <span className="sp-tabular" style={{ fontSize: '13px', fontWeight: 800 }}>
                    {formatCriterionValue(selectedPlayer.blackScore)} / {selectedPlayer.blackGames} ({Math.round(selectedPlayer.blackScorePct)}%)
                  </span>
                </div>
              </div>
            </section>

            {/* Charts Section */}
            <PlayerCharts
              player={selectedPlayer}
              totalPlayers={roster.players.length}
              accentHex={brand.accentHex}
              sp={sp}
            />

            {/* "Why This Position?" Tournament-Authentic Explanation */}
            <PositionExplanationCard
              player={selectedPlayer}
              allPlayers={roster.players}
              rankingCriteria={roster.rankingCriteria}
              accentHex={brand.accentHex}
              sp={sp}
              onSelectPlayer={handleSelectPlayer}
            />

            {/* Expandable Round-by-Round Timeline Cards */}
            <RoundTimelineHistory
              player={selectedPlayer}
              accentHex={brand.accentHex}
              noRoundYetText={t.rounds.noRoundsTitle}
              sp={sp}
              onSelectOpponent={handleSelectPlayer}
            />
          </div>
        )}

        {loadStatus === 'ok' && roster && activeTab === 'profile' && !selectedPlayer && (
          <div className="sp-card" data-testid="spectator-player-not-found" style={{ textAlign: 'center', padding: '32px 18px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
            <User size={32} style={{ color: 'var(--text-tertiary)' }} />
            <div style={{ fontSize: '15px', fontWeight: 700 }}>{sp.noMatchingPlayers}</div>
            <button type="button" onClick={handleBackToSearch} className="btn btn-primary btn-sm" style={{ backgroundColor: brand.accentHex, borderColor: brand.accentHex }}>
              <ArrowLeft size={14} /> {sp.backToSearch}
            </button>
          </div>
        )}

        {/* ================================================================
            VIEW 3: DEDICATED SEARCHABLE STANDINGS
           ================================================================ */}
        {loadStatus === 'ok' && roster && activeTab === 'standings' && (
          <StandingsLeaderboardView
            players={roster.players}
            rankingCriteria={roster.rankingCriteria}
            selectedPlayerCode={selectedPlayer?.playerCode ?? null}
            categoriesEnabled={roster.categoriesEnabled}
            accentHex={brand.accentHex}
            sp={sp}
            onSelectPlayer={handleSelectPlayer}
          />
        )}

        {/* ================================================================
            VIEW 4: LIGHTWEIGHT PLAYER COMPARE
           ================================================================ */}
        {loadStatus === 'ok' && roster && activeTab === 'compare' && comparePrimaryPlayer && (
          <PlayerCompareView
            primaryPlayer={comparePrimaryPlayer}
            allPlayers={roster.players}
            rankingCriteria={roster.rankingCriteria}
            accentHex={brand.accentHex}
            sp={sp}
            onSelectPrimary={handleSelectPlayer}
          />
        )}
      </main>
    </div>
  )
}

export default SpectatorPage
