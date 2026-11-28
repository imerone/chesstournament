import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react'
import { AlertTriangle, Check, Copy, Database, Download, ExternalLink, QrCode, RefreshCw } from 'lucide-react'
import { useTranslation } from '../../i18n'
import {
  buildPublicSpectatorRoster,
  buildSpectatorRelativePath,
  buildSpectatorUrl,
  fetchPublicDbHealth,
  fetchPublicRelayInfo,
  getSavedPublicOrigin,
  publishPublicTournament,
  resolvePublicSpectatorOrigin,
  savePublicOrigin,
  type PublicDbHealthStatus,
  type PublicRelayInfo,
} from '../../lib/spectatorDisplay'
import type { Participant, Player, Team, Tournament } from '../../types'

interface QrCodeSvgProps {
  value: string
  size?: number
  label?: string
  fgColor?: string
  bgColor?: string
  className?: string
  testId?: string
}

/**
 * Production QR Code SVG powered by `qrcode.react` (ISO/IEC 18004 compliant, EC Level M, 4-module quiet zone).
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 148,
  label = 'QR Code',
  fgColor = '#0f172a',
  bgColor = '#ffffff',
  className = '',
  testId = 'qr-code-svg',
}) => {
  if (!value) return null

  return (
    <QRCodeSVG
      value={value}
      size={size}
      level="M"
      marginSize={4}
      fgColor={fgColor}
      bgColor={bgColor}
      title={label}
      data-testid={testId}
      data-qr-value={value}
      className={className}
      style={{
        display: 'block',
        borderRadius: 10,
      }}
    />
  )
}

export function triggerFileDownload(blobOrDataUrl: Blob | string, filename: string) {
  const url = typeof blobOrDataUrl === 'string' ? blobOrDataUrl : URL.createObjectURL(blobOrDataUrl)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  if (typeof blobOrDataUrl !== 'string') {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export function serializeSvgElement(svgEl: SVGSVGElement): string {
  const clone = svgEl.cloneNode(true) as SVGSVGElement
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  }
  const xml = new XMLSerializer().serializeToString(clone)
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`
}

interface PublicQrSharePanelProps {
  tournament: Tournament
  participants: Participant[]
  teams: Team[]
  players: Player[]
  playerCode?: string | null
  accentHex: string
  qrSize?: number
  compact?: boolean
  variant?: 'banner' | 'sidebar'
  minimal?: boolean
}

/**
 * Clean Short-URL Public QR Sharing Panel:
 * - Generates minimal short URLs (`/s/ABC123` or `/s/ABC123/p/XYZ789`) with zero hash bloat
 * - Saves tournament public statistics directly into shared persistent DB (`/api/public/sync`)
 * - Resolves non-localhost LAN/public origin and exposes PNG (512px) & SVG downloads
 */
export const PublicQrSharePanel: React.FC<PublicQrSharePanelProps> = ({
  tournament,
  participants,
  teams,
  players,
  playerCode = null,
  accentHex,
  qrSize = 96,
  compact = false,
  variant = 'banner',
  minimal = false,
}) => {
  const { t } = useTranslation()
  const svgWrapRef = useRef<HTMLDivElement | null>(null)
  const canvasWrapRef = useRef<HTMLDivElement | null>(null)

  const [relayInfo, setRelayInfo] = useState<PublicRelayInfo | null>(null)
  const [dbHealth, setDbHealth] = useState<PublicDbHealthStatus | null>(null)
  const [dbSynced, setDbSynced] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [customInput, setCustomInput] = useState<string>(() => getSavedPublicOrigin())
  const [savedOriginTick, setSavedOriginTick] = useState(0)
  const [copied, setCopied] = useState(false)
  const [showOriginEditor, setShowOriginEditor] = useState(false)

  const mountedRef = useRef(true)
  const lastSyncedFingerprintRef = useRef<string>('')
  const latestRosterRef = useRef<ReturnType<typeof buildPublicSpectatorRoster> | null>(null)

  const roster = useMemo(
    () => buildPublicSpectatorRoster(tournament, participants, teams, players),
    [tournament, participants, teams, players]
  )
  latestRosterRef.current = roster

  const rosterFingerprint = useMemo(() => JSON.stringify(roster), [roster])

  useEffect(() => {
    mountedRef.current = true
    void fetchPublicRelayInfo().then((info) => {
      if (mountedRef.current && info) setRelayInfo(info)
    })
    void fetchPublicDbHealth().then((health) => {
      if (mountedRef.current && health) setDbHealth(health)
    })
    return () => {
      mountedRef.current = false
    }
  }, [])

  const performSync = useCallback(async (force = false) => {
    const currentRoster = latestRosterRef.current
    if (!currentRoster?.tournamentCode) return
    const fingerprint = JSON.stringify(currentRoster)
    if (!force && lastSyncedFingerprintRef.current === fingerprint) {
      return
    }
    setSyncing(true)
    const res = await publishPublicTournament(currentRoster)
    if (!mountedRef.current) return
    setSyncing(false)
    if (res.ok) {
      lastSyncedFingerprintRef.current = fingerprint
      setDbSynced(true)
      setSyncError(null)
    } else {
      lastSyncedFingerprintRef.current = ''
      setDbSynced(false)
      setSyncError(res.error || 'Sync failed')
    }
  }, [])

  // Persist sanitized public statistics immediately when serialized roster changes (skips identical 2s polling refreshes)
  useEffect(() => {
    void performSync(false)
  }, [rosterFingerprint, performSync])

  // Auto-retry failed sync every 5s when DB is configured (recovers if SQL migration / network completes while open)
  useEffect(() => {
    if (dbSynced || dbHealth?.databaseConfigured === false) return
    const retryTimer = window.setInterval(() => {
      void performSync(true)
    }, 5000)
    return () => window.clearInterval(retryTimer)
  }, [dbSynced, dbHealth?.databaseConfigured, performSync])

  const preferredLanOrigin = relayInfo?.lanAccessible ? relayInfo.preferredOrigin : null
  const resolved = useMemo(() => {
    void savedOriginTick
    return resolvePublicSpectatorOrigin(preferredLanOrigin)
  }, [preferredLanOrigin, savedOriginTick])

  const qrUrl = useMemo(
    () =>
      buildSpectatorUrl({
        tournamentCode: roster.tournamentCode,
        playerCode,
        origin: resolved.origin,
      }),
    [roster.tournamentCode, playerCode, resolved.origin]
  )

  const relativePath = buildSpectatorRelativePath(roster.tournamentCode, playerCode)
  const slug =
    (tournament.name || 'tournament')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'curius'

  const handleDownloadSvg = () => {
    const svgEl = svgWrapRef.current?.querySelector('svg')
    if (!svgEl) return
    const content = serializeSvgElement(svgEl)
    const blob = new Blob([content], { type: 'image/svg+xml;charset=utf-8' })
    triggerFileDownload(blob, `${slug}-${roster.tournamentCode}-qr.svg`)
  }

  const handleDownloadPng = () => {
    const canvasEl = canvasWrapRef.current?.querySelector('canvas')
    if (!canvasEl) return
    try {
      const dataUrl = canvasEl.toDataURL('image/png')
      triggerFileDownload(dataUrl, `${slug}-${roster.tournamentCode}-qr.png`)
    } catch {
      // Ignore synthetic canvas restrictions
    }
  }

  const handleCopy = async () => {
    if (!dbSynced) void performSync(true)
    try {
      await navigator.clipboard?.writeText(qrUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard API unavailable
    }
  }

  const applyCustomOrigin = (val: string) => {
    savePublicOrigin(val)
    setCustomInput(getSavedPublicOrigin())
    setSavedOriginTick((v) => v + 1)
  }

  const isSidebar = variant === 'sidebar'
  const showDbConfigWarning =
    (dbHealth && !dbHealth.databaseConfigured) ||
    Boolean(syncError && syncError.includes('DATABASE_NOT_CONFIGURED'))
  const showSyncErrorBanner = Boolean(!showDbConfigWarning && syncError)

  return (
    <div
      data-testid="live-qr-card"
      className={`qr-share-card ${isSidebar ? 'qr-share-sidebar' : 'qr-share-banner'}`}
      style={{
        padding: isSidebar ? '12px 14px' : compact ? '10px 12px' : '12px 14px',
        borderRadius: '14px',
        backgroundColor: 'var(--bg-surface)',
        border: `1px solid ${accentHex}44`,
        borderTop: `3px solid ${accentHex}`,
        display: 'flex',
        flexDirection: 'column',
        gap: isSidebar ? '10px' : '10px',
        boxShadow: isSidebar ? '0 4px 14px rgba(15, 23, 42, 0.06)' : '0 2px 8px rgba(15, 23, 42, 0.04)',
      }}
    >
      {/* Offscreen 512px canvas for crisp printable PNG download (when full panel is enabled) */}
      {!minimal && (
        <div
          ref={canvasWrapRef}
          style={{ position: 'fixed', top: 0, left: '-9999px', width: '1px', height: '1px', overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none' }}
          aria-hidden="true"
        >
          <QRCodeCanvas value={qrUrl} size={512} level="M" marginSize={4} fgColor="#0f172a" bgColor="#ffffff" />
        </div>
      )}

      {isSidebar && minimal ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '8px',
          }}
        >
          <div
            data-testid="live-qr-section-title"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: 800,
              color: accentHex,
              letterSpacing: '0.01em',
            }}
          >
            <QrCode size={14} style={{ flexShrink: 0 }} />
            <span>{t.v3.liveHall.qrTitle}</span>
          </div>

          <div
            ref={svgWrapRef}
            style={{
              padding: '7px',
              borderRadius: '11px',
              backgroundColor: '#ffffff',
              border: '1px solid rgba(15, 23, 42, 0.12)',
              boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <QrCodeSvg value={qrUrl} size={qrSize} label={t.v3.liveHall.qrTitle} />
          </div>
        </div>
      ) : isSidebar ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '6px' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12.5px', fontWeight: 800, color: accentHex, minWidth: 0 }}>
                <QrCode size={14} style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.v3.liveHall.qrTitle}</span>
              </div>
              <span
                data-testid="qr-sync-status-badge"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: '999px',
                  backgroundColor: dbSynced ? 'var(--success-light)' : 'var(--warning-light)',
                  color: dbSynced ? 'var(--success)' : '#b45309',
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                <Database size={9} />
                {syncing ? t.v3.liveHall.syncing : dbSynced ? t.v3.liveHall.relayLiveBadge : t.v3.liveHall.portableQrBadge}
              </span>
            </div>

            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.3, width: '100%', textAlign: 'left' }}>
              {t.v3.liveHall.qrSubtitle}
            </div>

            <div
              ref={svgWrapRef}
              style={{
                marginTop: '2px',
                padding: '6px',
                borderRadius: '10px',
                backgroundColor: '#ffffff',
                border: '1px solid rgba(15, 23, 42, 0.12)',
                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <QrCodeSvg value={qrUrl} size={qrSize} label={t.v3.liveHall.qrTitle} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', width: '100%' }}>
              <div
                data-testid="qr-resolved-url"
                title={qrUrl}
                style={{
                  padding: '4px 7px',
                  borderRadius: '7px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-color)',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'left',
                }}
              >
                {qrUrl}
              </div>
              <button
                type="button"
                onClick={() => void performSync(true)}
                disabled={syncing}
                data-testid="qr-retry-sync-btn"
                className="btn btn-secondary btn-sm"
                title={t.v3.liveHall.syncNow}
                style={{ padding: '4px 8px', minHeight: '26px', fontSize: '10.5px', gap: '4px', borderRadius: '7px', flexShrink: 0 }}
              >
                <RefreshCw size={10} /> {t.v3.liveHall.syncNow}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div className="qr-action-grid">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="btn btn-secondary btn-sm qr-action-btn"
                data-testid="qr-download-png-btn"
              >
                <Download size={12} /> <span>{t.v3.liveHall.downloadPng}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="btn btn-secondary btn-sm qr-action-btn"
                data-testid="qr-download-svg-btn"
              >
                <Download size={12} /> <span>{t.v3.liveHall.downloadSvg}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="btn btn-secondary btn-sm qr-action-btn"
                data-testid="qr-copy-url-btn"
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? t.v3.liveHall.copied : t.v3.liveHall.copyLink}</span>
              </button>
            </div>

            <Link
              to={relativePath}
              data-testid="live-qr-spectator-link"
              onClick={() => {
                if (!dbSynced) void performSync(true)
              }}
              className="btn btn-sm btn-primary"
              style={{
                backgroundColor: accentHex,
                borderColor: accentHex,
                textDecoration: 'none',
                justifyContent: 'center',
                width: '100%',
                minHeight: '32px',
                padding: '6px 10px',
                fontSize: '12px',
              }}
            >
              <ExternalLink size={13} /> {t.v3.liveHall.openPublicStats}
            </Link>
          </div>

          {showDbConfigWarning && (
            <div
              data-testid="qr-db-warning"
              style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', color: 'var(--error)', fontWeight: 600, fontSize: '11px', lineHeight: 1.35 }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>{t.v3.liveHall.dbNotConfiguredWarning}</span>
            </div>
          )}

          {showSyncErrorBanner && (
            <div
              data-testid="qr-sync-error-banner"
              style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', color: 'var(--error)', fontWeight: 600, fontSize: '11px', lineHeight: 1.35 }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>{t.v3.liveHall.syncFailedWarning} {syncError}</span>
            </div>
          )}

          {(resolved.isLocalhost || (relayInfo?.lanOrigins && relayInfo.lanOrigins.length > 0)) && (
            <div style={{ paddingTop: '8px', borderTop: '1px solid var(--border-color)', fontSize: '11px' }}>
              {resolved.isLocalhost && (
                <div
                  data-testid="qr-localhost-warning"
                  style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', color: '#b45309', fontWeight: 600, marginBottom: '8px', lineHeight: 1.35 }}
                >
                  <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                  <span>{t.v3.liveHall.localhostWarning}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowOriginEditor((v) => !v)}
                className="btn btn-ghost btn-sm"
                style={{ padding: '2px 6px', fontSize: '11px', color: 'var(--text-secondary)', width: '100%', justifyContent: 'center' }}
              >
                {t.v3.liveHall.publicUrlLabel} ▾
              </button>

              {(showOriginEditor || resolved.isLocalhost) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                  {relayInfo?.lanOrigins && relayInfo.lanOrigins.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', justifyContent: 'center' }}>
                      {relayInfo.lanOrigins.map((orig) => (
                        <button
                          key={orig}
                          type="button"
                          onClick={() => applyCustomOrigin(orig)}
                          className={`btn btn-sm ${resolved.origin === orig ? 'btn-primary' : 'btn-ghost'}`}
                          style={{ padding: '2px 7px', fontSize: '10px' }}
                        >
                          {orig}
                        </button>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <input
                      type="url"
                      value={customInput}
                      onChange={(e) => setCustomInput(e.target.value)}
                      placeholder={t.v3.liveHall.customOriginPlaceholder}
                      aria-label={t.v3.liveHall.publicUrlLabel}
                      data-testid="qr-custom-origin-input"
                      className="form-input"
                      style={{ flex: 1, minWidth: 0, padding: '4px 7px', fontSize: '11px' }}
                    />
                    <button
                      type="button"
                      onClick={() => applyCustomOrigin(customInput)}
                      className="btn btn-secondary btn-sm"
                      data-testid="qr-apply-origin-btn"
                      style={{ padding: '4px 8px', fontSize: '11px' }}
                    >
                      {t.v3.liveHall.applyUrl}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="qr-banner-layout">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 240px' }}>
              <div
                ref={svgWrapRef}
                style={{
                  padding: '5px',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  border: '1px solid rgba(15, 23, 42, 0.12)',
                  flexShrink: 0,
                  display: 'inline-flex',
                }}
              >
                <QrCodeSvg value={qrUrl} size={qrSize} label={t.v3.liveHall.qrTitle} />
              </div>

              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '13px', fontWeight: 800, color: accentHex }}>
                    <QrCode size={15} />
                    {t.v3.liveHall.qrTitle}
                  </span>
                  <span
                    data-testid="qr-sync-status-badge"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      backgroundColor: dbSynced ? 'var(--success-light)' : 'var(--warning-light)',
                      color: dbSynced ? 'var(--success)' : '#b45309',
                    }}
                  >
                    <Database size={10} />
                    {syncing ? t.v3.liveHall.syncing : dbSynced ? t.v3.liveHall.relayLiveBadge : t.v3.liveHall.portableQrBadge}
                  </span>
                  <button
                    type="button"
                    onClick={() => void performSync(true)}
                    disabled={syncing}
                    data-testid="qr-retry-sync-btn"
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '4px 10px', minHeight: '32px', fontSize: '11px', gap: '4px', borderRadius: '999px' }}
                  >
                    <RefreshCw size={10} /> {t.v3.liveHall.syncNow}
                  </button>
                </div>

                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {t.v3.liveHall.qrSubtitle}
                </div>

                <div
                  data-testid="qr-resolved-url"
                  title={qrUrl}
                  style={{
                    marginTop: '5px',
                    padding: '4px 8px',
                    borderRadius: '7px',
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-color)',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: '100%',
                  }}
                >
                  {qrUrl}
                </div>
              </div>
            </div>

            <div className="qr-banner-actions">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="btn btn-secondary btn-sm qr-action-btn"
                data-testid="qr-download-png-btn"
              >
                <Download size={12} /> <span>{t.v3.liveHall.downloadPng}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="btn btn-secondary btn-sm qr-action-btn"
                data-testid="qr-download-svg-btn"
              >
                <Download size={12} /> <span>{t.v3.liveHall.downloadSvg}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="btn btn-secondary btn-sm qr-action-btn"
                data-testid="qr-copy-url-btn"
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? t.v3.liveHall.copied : t.v3.liveHall.copyLink}</span>
              </button>
              <Link
                to={relativePath}
                data-testid="live-qr-spectator-link"
                onClick={() => {
                  if (!dbSynced) void performSync(true)
                }}
                className="btn btn-sm btn-primary qr-action-btn"
                style={{
                  backgroundColor: accentHex,
                  borderColor: accentHex,
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={12} /> <span>{t.v3.liveHall.openPublicStats}</span>
              </Link>
            </div>
          </div>

          {showDbConfigWarning && (
            <div
              data-testid="qr-db-warning"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--error)', fontWeight: 600, fontSize: '12px' }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{t.v3.liveHall.dbNotConfiguredWarning}</span>
            </div>
          )}

          {showSyncErrorBanner && (
            <div
              data-testid="qr-sync-error-banner"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--error)', fontWeight: 600, fontSize: '12px' }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{t.v3.liveHall.syncFailedWarning} {syncError}</span>
            </div>
          )}

          {(resolved.isLocalhost || (relayInfo?.lanOrigins && relayInfo.lanOrigins.length > 0)) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexWrap: 'wrap',
                paddingTop: '8px',
                borderTop: '1px solid var(--border-color)',
                fontSize: '12px',
              }}
            >
              {resolved.isLocalhost ? (
                <div
                  data-testid="qr-localhost-warning"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#b45309', fontWeight: 600 }}
                >
                  <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                  <span>{t.v3.liveHall.localhostWarning}</span>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', color: 'var(--text-secondary)' }}>
                  <span style={{ fontWeight: 600 }}>{t.v3.liveHall.publicUrlLabel}:</span>
                  {relayInfo?.lanOrigins?.map((orig) => (
                    <button
                      key={orig}
                      type="button"
                      onClick={() => applyCustomOrigin(orig)}
                      className={`btn btn-sm ${resolved.origin === orig ? 'btn-primary' : 'btn-ghost'}`}
                      style={{ padding: '2px 8px', fontSize: '11px' }}
                    >
                      {orig}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', width: '100%', maxWidth: '380px' }}>
                <input
                  type="url"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder={t.v3.liveHall.customOriginPlaceholder}
                  aria-label={t.v3.liveHall.publicUrlLabel}
                  data-testid="qr-custom-origin-input"
                  className="form-input"
                  style={{ flex: '1 1 150px', minWidth: 0, maxWidth: '240px', minHeight: '32px', padding: '5px 8px', fontSize: '12px' }}
                />
                <button
                  type="button"
                  onClick={() => applyCustomOrigin(customInput)}
                  className="btn btn-secondary btn-sm"
                  data-testid="qr-apply-origin-btn"
                  style={{ padding: '4px 10px', fontSize: '12px' }}
                >
                  {t.v3.liveHall.applyUrl}
                </button>
                {customInput && (
                  <button
                    type="button"
                    onClick={() => applyCustomOrigin('')}
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '4px 8px', fontSize: '11px' }}
                  >
                    {t.v3.liveHall.resetUrl}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
