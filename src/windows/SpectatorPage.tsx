import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react'
import { AlertTriangle, Download, Moon, QrCode, RefreshCw, Search, ShieldCheck, Sun, Trophy, User } from 'lucide-react'
import { useWorkspaceStore } from '../stores/workspaceStore'
import { useTranslation, type Language } from '../i18n'
import { getBrandingConfig } from '../lib/branding'
import {
  buildSpectatorRelativePath,
  buildSpectatorUrl,
  fetchPublicRelayInfo,
  fetchPublicTournamentByCode,
  parseSpectatorRouteParams,
  resolvePublicSpectatorOrigin,
  type PublicSpectatorRosterResult,
} from '../lib/spectatorDisplay'
import { serializeSvgElement, triggerFileDownload } from '../components/Common/QrCodeSvg'

/**
 * Unauthenticated Public Tournament & Player Statistics Page (`/s/:code` and `/s/:code/p/:playerCode`).
 * Fetches strictly read-only, PII-free data from the shared public database API without relying on
 * localStorage, sessionStorage, or admin credentials.
 */
export default function SpectatorPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { t, language, setLanguage } = useTranslation()
  const { theme, toggleTheme } = useWorkspaceStore((s) => ({
    theme: s.theme,
    toggleTheme: s.toggleTheme,
  }))

  const [query, setQuery] = useState('')
  const [lastUpdated, setLastUpdated] = useState(() => new Date())
  const [roster, setRoster] = useState<PublicSpectatorRosterResult | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [dbError, setDbError] = useState<string | null>(null)
  const [dbErrorDetail, setDbErrorDetail] = useState<string | null>(null)
  const [preferredLanOrigin, setPreferredLanOrigin] = useState<string | null>(null)
  const [showPlayerQr, setShowPlayerQr] = useState(false)

  const playerSvgRef = useRef<HTMLDivElement | null>(null)
  const playerCanvasRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const routeIds = useMemo(
    () => parseSpectatorRouteParams(location.pathname, location.search),
    [location.pathname, location.search]
  )

  useEffect(() => {
    let cancelled = false
    void fetchPublicRelayInfo().then((info) => {
      if (!cancelled && info?.lanAccessible) {
        setPreferredLanOrigin(info.preferredOrigin)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Fetch directly from shared persistent public database API on mount & poll every 5s
  useEffect(() => {
    let cancelled = false
    const code = routeIds.tournamentCode

    if (!code) {
      setRoster(null)
      setIsLoading(false)
      setDbError(null)
      return
    }

    let firstFetch = true
    const loadFromDb = async () => {
      if (firstFetch) setIsLoading(true)
      const res = await fetchPublicTournamentByCode(code, routeIds.playerCode)
      if (cancelled) return
      if (res.found && res.tournament) {
        setRoster(res.tournament)
        setDbError(null)
        setDbErrorDetail(null)
      } else {
        if (firstFetch) setRoster(null)
        if (res.databaseConfigured === false) {
          setDbError('db_unconfigured')
          setDbErrorDetail(res.error || null)
        } else if (res.upstreamError) {
          setDbError('backend_error')
          setDbErrorDetail(res.error || null)
        } else {
          setDbError('not_found')
          setDbErrorDetail(null)
        }
      }
      firstFetch = false
      setIsLoading(false)
      setLastUpdated(new Date())
    }

    void loadFromDb()
    const timer = window.setInterval(() => void loadFromDb(), 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [routeIds.tournamentCode, routeIds.playerCode])

  const filteredPlayers = useMemo(() => {
    if (!roster) return []
    const q = query.trim().toLowerCase()
    if (!q) return roster.players
    return roster.players.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.university.toLowerCase().includes(q) ||
        p.faculty.toLowerCase().includes(q) ||
        p.playerCode.toLowerCase().includes(q) ||
        (p.teamName && p.teamName.toLowerCase().includes(q))
    )
  }, [roster, query])

  const selectedPlayer = useMemo(() => {
    if (!roster || roster.players.length === 0) return null
    if (routeIds.playerCode) {
      const target = routeIds.playerCode.toUpperCase()
      const explicit = roster.players.find((p) => p.playerCode.toUpperCase() === target)
      if (explicit) return explicit
    }
    return filteredPlayers[0] || roster.players[0]
  }, [roster, filteredPlayers, routeIds.playerCode])

  const selectPlayer = (playerCode: string) => {
    if (!roster) return
    navigate(buildSpectatorRelativePath(roster.tournamentCode, playerCode), { replace: true })
  }

  const playerQrUrl = useMemo(() => {
    if (!roster || !selectedPlayer) return ''
    const { origin } = resolvePublicSpectatorOrigin(preferredLanOrigin)
    return buildSpectatorUrl({
      tournamentCode: roster.tournamentCode,
      playerCode: selectedPlayer.playerCode,
      origin,
    })
  }, [roster, selectedPlayer, preferredLanOrigin])

  if (isLoading && !roster) {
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
          padding: '24px',
          gap: '12px',
        }}
        data-testid="spectator-loading"
      >
        <div className="spinner" />
        <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{t.v3.liveHall.loadingStats}</div>
      </div>
    )
  }

  if (!roster) {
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
          padding: '24px',
          textAlign: 'center',
        }}
        data-testid="spectator-empty-state"
      >
        {dbError === 'db_unconfigured' || dbError === 'backend_error' ? (
          <AlertTriangle size={42} style={{ color: 'var(--error)', marginBottom: '12px' }} />
        ) : (
          <Trophy size={42} style={{ color: 'var(--text-tertiary)', marginBottom: '12px' }} />
        )}
        <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0 }}>
          {dbError === 'backend_error' ? t.v3.spectator.backendError : t.v3.spectator.noTournament}
        </h1>
        <p style={{ color: 'var(--text-secondary)', marginTop: '8px', maxWidth: '460px', fontSize: '14px' }}>
          {dbError === 'db_unconfigured'
            ? t.v3.liveHall.dbNotConfiguredWarning
            : dbError === 'backend_error'
              ? dbErrorDetail || t.v3.spectator.backendError
              : t.v3.spectator.noTournamentDesc}
        </p>
      </div>
    )
  }

  const template = roster.brandingTemplate || 'curius'
  const brand = getBrandingConfig(template, language)
  const sp = t.v3.spectator

  const handleDownloadPlayerSvg = () => {
    const svgEl = playerSvgRef.current?.querySelector('svg')
    if (!svgEl || !selectedPlayer) return
    const xml = serializeSvgElement(svgEl)
    triggerFileDownload(
      new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }),
      `${selectedPlayer.playerCode}-qr.svg`
    )
  }

  const handleDownloadPlayerPng = () => {
    const canvasEl = playerCanvasRef.current?.querySelector('canvas')
    if (!canvasEl || !selectedPlayer) return
    try {
      const dataUrl = canvasEl.toDataURL('image/png')
      triggerFileDownload(dataUrl, `${selectedPlayer.playerCode}-qr.png`)
    } catch {
      // Ignore synthetic canvas restrictions
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--bg-page)',
        color: 'var(--text-primary)',
        paddingBottom: '36px',
      }}
      data-testid="spectator-page"
    >
      {/* Top Public Mobile-First Header */}
      <header
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderBottom: `2px solid ${brand.accentHex}`,
          padding: '12px 16px',
          position: 'sticky',
          top: 0,
          zIndex: 20,
        }}
      >
        <div
          style={{
            maxWidth: '1120px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <img
              src={brand.logoPath}
              alt={brand.brandTitle}
              style={{
                width: '38px',
                height: '38px',
                objectFit: 'contain',
                borderRadius: template === 'curius' ? '50%' : '8px',
                flexShrink: 0,
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    color: brand.accentHex,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                  }}
                >
                  {sp.pageTitle}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <ShieldCheck size={11} /> {sp.publicReadOnlyBadge} • #{roster.tournamentCode}
                </span>
              </div>
              <h1
                style={{
                  fontSize: '17px',
                  fontWeight: 800,
                  margin: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {roster.tournamentName}
              </h1>
              {(roster.venue || roster.date) && (
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {[roster.venue, roster.date].filter(Boolean).join(' • ')}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <div style={{ display: 'flex', borderRadius: '8px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
              {(['en', 'kz', 'ru'] as Language[]).map((langCode) => (
                <button
                  key={langCode}
                  type="button"
                  onClick={() => setLanguage(langCode)}
                  style={{
                    padding: '5px 8px',
                    fontSize: '11px',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: language === langCode ? brand.accentHex : 'transparent',
                    color: language === langCode ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {langCode.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-secondary btn-icon btn-sm"
              aria-label={t.v3.auth.switchTheme}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
          </div>
        </div>
      </header>

      <main
        style={{
          maxWidth: '1120px',
          margin: '16px auto 0',
          padding: '0 14px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        {/* Player Search & Directory Column */}
        <section className="card" style={{ padding: '14px' }} data-testid="spectator-player-list-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <User size={15} style={{ color: brand.accentHex }} />
              {sp.allPlayers} ({roster.players.length})
            </h2>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '999px',
                backgroundColor: roster.status === 'completed' ? 'var(--success-light)' : 'var(--warning-light)',
                color: roster.status === 'completed' ? 'var(--success)' : '#b45309',
              }}
            >
              {roster.status === 'completed' ? sp.final : sp.provisional}
            </span>
          </div>

          <div style={{ position: 'relative', marginBottom: '12px' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '11px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-tertiary)',
              }}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={sp.searchPlaceholder}
              aria-label={sp.searchPlaceholder}
              data-testid="spectator-search-input"
              className="form-input"
              style={{ paddingLeft: '34px', width: '100%' }}
            />
          </div>

          {filteredPlayers.length === 0 ? (
            <div style={{ padding: '24px 8px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
              {sp.noMatchingPlayers}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '440px', overflowY: 'auto' }}>
              {filteredPlayers.map((pl) => {
                const isSelected = selectedPlayer?.playerCode === pl.playerCode
                return (
                  <button
                    key={pl.playerCode}
                    type="button"
                    onClick={() => selectPlayer(pl.playerCode)}
                    data-testid={`spectator-player-btn-${pl.playerCode}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      border: `1.5px solid ${isSelected ? brand.accentHex : 'var(--border-color)'}`,
                      backgroundColor: isSelected ? 'var(--brand-violet-subtle)' : 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <span
                        style={{
                          minWidth: '30px',
                          height: '28px',
                          borderRadius: '8px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '12px',
                          backgroundColor: isSelected ? brand.accentHex : 'var(--bg-surface-secondary)',
                          color: isSelected ? '#ffffff' : 'var(--text-primary)',
                        }}
                      >
                        #{pl.rankLabel}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {pl.fullName}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {[pl.university, pl.faculty, pl.teamName].filter(Boolean).join(' • ') || (pl.rating ? `${pl.rating}` : pl.playerCode)}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: '16px', color: brand.accentHex }}>{pl.points}</div>
                      <div style={{ fontSize: '10px', color: 'var(--text-tertiary)' }}>
                        {pl.wins}-{pl.draws}-{pl.losses}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        {/* Detailed Selected Player Statistics Card */}
        <section className="card" style={{ padding: '16px' }} data-testid="spectator-player-profile">
          {!selectedPlayer ? (
            <div style={{ padding: '32px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              {sp.selectPlayerPrompt}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: '8px',
                        backgroundColor: brand.accentHex,
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '13px',
                      }}
                    >
                      {sp.rank} #{selectedPlayer.rankLabel}
                    </span>
                    {selectedPlayer.rating !== null && (
                      <span
                        style={{
                          padding: '4px 9px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-surface-secondary)',
                          color: 'var(--text-secondary)',
                          fontWeight: 700,
                          fontSize: '12px',
                        }}
                      >
                        Elo {selectedPlayer.rating}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPlayerQr((v) => !v)}
                      className="btn btn-secondary btn-sm"
                      data-testid="player-qr-toggle-btn"
                      style={{ padding: '3px 9px', fontSize: '11px' }}
                    >
                      <QrCode size={12} /> {t.v3.liveHall.sharePlayerQr}
                    </button>
                  </div>
                  <h2 style={{ fontSize: '21px', fontWeight: 800, margin: '8px 0 2px', color: 'var(--text-primary)' }}>
                    {selectedPlayer.fullName}
                  </h2>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {[selectedPlayer.university, selectedPlayer.faculty, selectedPlayer.academicYear, selectedPlayer.teamName]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-tertiary)', fontWeight: 700 }}>
                    {sp.points}
                  </div>
                  <div style={{ fontSize: '30px', fontWeight: 900, lineHeight: 1.05, color: brand.accentHex }}>
                    {selectedPlayer.points}
                  </div>
                </div>
              </div>

              {showPlayerQr && playerQrUrl && (
                <div
                  data-testid="player-direct-qr-panel"
                  style={{
                    padding: '12px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--bg-surface-secondary)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    ref={playerSvgRef}
                    style={{
                      padding: '5px',
                      backgroundColor: '#ffffff',
                      borderRadius: '8px',
                      border: '1px solid rgba(15, 23, 42, 0.12)',
                    }}
                  >
                    <QRCodeSVG value={playerQrUrl} size={96} level="M" marginSize={4} fgColor="#0f172a" bgColor="#ffffff" />
                  </div>
                  <div
                    ref={playerCanvasRef}
                    style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
                    aria-hidden="true"
                  >
                    <QRCodeCanvas value={playerQrUrl} size={512} level="M" marginSize={4} fgColor="#0f172a" bgColor="#ffffff" />
                  </div>
                  <div style={{ flex: 1, minWidth: '180px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div
                      data-testid="player-qr-short-url"
                      style={{ fontSize: '12px', fontWeight: 700, wordBreak: 'break-all', fontFamily: 'monospace', color: 'var(--text-primary)' }}
                    >
                      {playerQrUrl}
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button type="button" onClick={handleDownloadPlayerPng} className="btn btn-secondary btn-sm">
                        <Download size={12} /> {t.v3.liveHall.downloadPng}
                      </button>
                      <button type="button" onClick={handleDownloadPlayerSvg} className="btn btn-secondary btn-sm">
                        <Download size={12} /> {t.v3.liveHall.downloadSvg}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Metrics KPI Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                  gap: '8px',
                }}
              >
                <div style={{ padding: '10px', borderRadius: '10px', backgroundColor: 'var(--bg-surface-secondary)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', fontWeight: 600 }}>{sp.record}</div>
                  <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '2px' }}>
                    {selectedPlayer.wins} / {selectedPlayer.draws} / {selectedPlayer.losses}
                  </div>
                </div>
                <div style={{ padding: '10px', borderRadius: '10px', backgroundColor: 'var(--bg-surface-secondary)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', fontWeight: 600 }}>{sp.bhCut1}</div>
                  <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '2px' }}>
                    {selectedPlayer.buchholzCut1.toFixed(1)}
                  </div>
                </div>
                <div style={{ padding: '10px', borderRadius: '10px', backgroundColor: 'var(--bg-surface-secondary)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', fontWeight: 600 }}>{sp.buchholz}</div>
                  <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '2px' }}>
                    {selectedPlayer.buchholz.toFixed(1)}
                  </div>
                </div>
                <div style={{ padding: '10px', borderRadius: '10px', backgroundColor: 'var(--bg-surface-secondary)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', fontWeight: 600 }}>{sp.performance}</div>
                  <div style={{ fontSize: '16px', fontWeight: 800, marginTop: '2px' }}>{selectedPlayer.performancePct}%</div>
                </div>
              </div>

              {/* White & Black Performance + Color Sequence */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '10px',
                }}
              >
                <div style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.whiteStats}</div>
                  <div style={{ fontSize: '15px', fontWeight: 800, marginTop: '2px' }}>
                    {selectedPlayer.whiteScore} / {selectedPlayer.whiteGames} ({selectedPlayer.whiteScorePct}%)
                  </div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>{sp.blackStats}</div>
                  <div style={{ fontSize: '15px', fontWeight: 800, marginTop: '2px' }}>
                    {selectedPlayer.blackScore} / {selectedPlayer.blackGames} ({selectedPlayer.blackScorePct}%)
                  </div>
                </div>
              </div>

              {selectedPlayer.colorSequence.length > 0 && (
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                    {sp.colorSequence}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {selectedPlayer.colorSequence.map((c, idx) => (
                      <span
                        key={idx}
                        style={{
                          minWidth: '28px',
                          height: '28px',
                          padding: '0 6px',
                          borderRadius: '7px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: 800,
                          border: '1px solid var(--border-color)',
                          backgroundColor: c === 'W' ? '#ffffff' : c === 'B' ? '#1e293b' : 'var(--bg-surface-secondary)',
                          color: c === 'W' ? '#0f172a' : c === 'B' ? '#f8fafc' : 'var(--text-tertiary)',
                        }}
                      >
                        R{idx + 1}:{c}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Round-by-Round History */}
              <div>
                <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 8px' }}>{sp.roundHistory}</h3>
                {selectedPlayer.roundsHistory.length === 0 ? (
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{t.v3.liveHall.noRoundYet}</div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="table w-full" style={{ fontSize: '13px' }} data-testid="spectator-history-table">
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'center' }}>{sp.round}</th>
                          <th style={{ textAlign: 'center' }}>{sp.board}</th>
                          <th style={{ textAlign: 'center' }}>{sp.color}</th>
                          <th>{sp.opponent}</th>
                          <th style={{ textAlign: 'center' }}>{sp.result}</th>
                          <th style={{ textAlign: 'center' }}>{sp.earned}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedPlayer.roundsHistory.map((h) => (
                          <tr key={`${h.roundNumber}-${h.boardNumber}`}>
                            <td style={{ textAlign: 'center', fontWeight: 700 }}>{h.roundNumber}</td>
                            <td style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>{h.boardNumber}</td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  border: '1px solid var(--border-color)',
                                  backgroundColor:
                                    h.color === 'W'
                                      ? '#ffffff'
                                      : h.color === 'B'
                                        ? '#1e293b'
                                        : 'var(--info-light)',
                                  color: h.color === 'W' ? '#0f172a' : h.color === 'B' ? '#f8fafc' : 'var(--info)',
                                }}
                              >
                                {h.color === 'W' ? sp.whitePiece : h.color === 'B' ? sp.blackPiece : sp.byeLabel}
                              </span>
                            </td>
                            <td style={{ fontWeight: 600 }}>
                              {h.opponentName}
                              {h.opponentRating ? (
                                <span style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginLeft: '6px' }}>
                                  ({h.opponentRating})
                                </span>
                              ) : null}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 700 }}>
                              {h.result === null
                                ? sp.pendingTag
                                : h.isUnplayed
                                  ? sp.unplayedTag
                                  : h.isForfeit
                                    ? `${h.result} (${sp.forfeitTag})`
                                    : h.result}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 800, color: brand.accentHex }}>
                              {h.result === null ? '—' : `+${h.pointsEarned}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <footer
        style={{
          maxWidth: '1120px',
          margin: '20px auto 0',
          padding: '10px 14px 0',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          fontSize: '11px',
          color: 'var(--text-tertiary)',
        }}
      >
        <span>{sp.liveSyncActive}</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <RefreshCw size={11} /> {t.v3.liveHall.updatedAt}: {lastUpdated.toLocaleTimeString()}
        </span>
      </footer>
    </div>
  )
}
