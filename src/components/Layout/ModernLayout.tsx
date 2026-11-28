import { useState, useEffect, Suspense } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Trophy,
  Users,
  UserCircle,
  BarChart3,
  BookOpen,
  FileText,
  Monitor,
  Home,
  Layers,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  X,
  Shield,
  LogOut,
  Users as UsersIcon,
  Calendar,
  MapPin,
  Building2,
  Menu,
  ArrowLeft,
} from 'lucide-react'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { useTranslation, type Language } from '../../i18n'
import { getBrandingConfig, resolveBrandingTemplate } from '../../lib/branding'
import { buildPublicSpectatorRoster, publishPublicTournament } from '../../lib/spectatorDisplay'
import { useAuth } from '../../hooks/useAuth'
import { useIsMobile } from '../../hooks/useMobile'
import CommandPalette from '../Common/CommandPalette'

const FORMAT_COLORS: Record<string, string> = {
  round_robin: '#2563eb', // clean professional blue
  swiss: '#16a34a',      // success green
  knockout: '#3b82f6',
  custom: '#2563eb',
}

const FORMAT_LABELS: Record<string, string> = {
  round_robin: 'RR',
  swiss: 'Swiss',
  knockout: 'KO',
  custom: 'Custom',
}

const STATUS_COLORS: Record<string, string> = {
  draft: '#9CA3AF',
  ready: '#F59E0B',
  running: '#10B981',
  completed: '#2563eb',
}

export default function ModernLayout() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const isMobile = useIsMobile()
  const { currentUser, logout, isAdmin } = useAuth()

  const isInTournament = useWorkspaceStore((state) => state.isInTournamentContext())
  const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
  const workspaces = useWorkspaceStore((state) => state.workspaces)
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId)
  const globalParticipants = useWorkspaceStore((state) => state.globalParticipants)
  const globalTeams = useWorkspaceStore((state) => state.globalTeams)
  const globalPlayers = useWorkspaceStore((state) => state.globalPlayers)

  // Publish sanitized public snapshot to shared database automatically when inside an active owned tournament
  const lastLayoutSyncKeyRef = useState<{ current: string }>(() => ({ current: '' }))[0]
  useEffect(() => {
    if (!activeTournament || !currentUser) return
    if (activeTournament.ownerUserId && activeTournament.ownerUserId !== currentUser.id) return
    const roster = buildPublicSpectatorRoster(activeTournament, globalParticipants, globalTeams, globalPlayers)
    const key = JSON.stringify(roster)
    if (lastLayoutSyncKeyRef.current === key) return
    const timer = window.setTimeout(() => {
      void publishPublicTournament(roster).then((res) => {
        if (res.ok) lastLayoutSyncKeyRef.current = key
      })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [activeTournament, currentUser, globalParticipants, globalTeams, globalPlayers, lastLayoutSyncKeyRef])

  const sidebarCollapsed = useWorkspaceStore((state) => state.sidebarCollapsed)
  const toggleSidebar = useWorkspaceStore((state) => state.toggleSidebar)
  const theme = useWorkspaceStore((state) => state.theme)
  const toggleTheme = useWorkspaceStore((state) => state.toggleTheme)
  const language = useWorkspaceStore((state) => state.language)
  const setLanguage = useWorkspaceStore((state) => state.setLanguage)

  const enterWorkspace = useWorkspaceStore((state) => state.enterWorkspace)
  const exitWorkspace = useWorkspaceStore((state) => state.exitWorkspace)
  const closeWorkspace = useWorkspaceStore((state) => state.closeWorkspace)

  // Command Palette & Mobile Navigation Drawer state
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  useEffect(() => {
    const savedToast = sessionStorage.getItem('curius_toast')
    if (savedToast) {
      setToastMessage(savedToast)
      sessionStorage.removeItem('curius_toast')
      const timer = setTimeout(() => setToastMessage(null), 3000)
      return () => clearTimeout(timer)
    }
  }, [])

  // Cmd+K / Ctrl+K keyboard shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Global navigation (before entering tournament)
  const globalNavItems = [
    { path: '/', icon: Home, label: t.v3.nav.home },
    { path: '/tournaments', icon: Trophy, label: t.v3.nav.tournaments },
    { path: '/teams', icon: Users, label: t.v3.nav.teams },
    { path: '/players', icon: UserCircle, label: t.nav.players },
    ...(isAdmin() ? [{ path: '/admin', icon: Shield, label: t.v3.nav.admin }] : []),
  ]

  // Tournament navigation (inside tournament workspace)
  const tournamentNavItems = [
    { path: '/tournament/dashboard', icon: LayoutDashboard, label: t.v3.nav.overview },
    { path: '/tournament/rules', icon: BookOpen, label: t.v3.nav.rules },
    { path: '/tournament/participants', icon: UsersIcon, label: t.v3.nav.participants },
    { path: '/tournament/rounds', icon: Layers, label: t.v3.nav.rounds },
    { path: '/tournament/standings', icon: BarChart3, label: t.v3.nav.standings },
    { path: '/tournament/reports', icon: FileText, label: t.v3.nav.reports },
  ]

  const languages: { code: Language; label: string }[] = [
    { code: 'en', label: 'EN' },
    { code: 'kz', label: 'KZ' },
    { code: 'ru', label: 'RU' },
  ]

  const activeBrand = isInTournament
    ? getBrandingConfig(resolveBrandingTemplate(activeTournament), language)
    : getBrandingConfig('curius', language)

  const tidParam = activeTournament ? `?tournamentId=${encodeURIComponent(activeTournament.id)}` : ''
  const liveWindowItems = [
    {
      label: t.v3.nav.liveStandings,
      icon: Monitor,
      onClick: () => window.open(`/standings-window${tidParam}`, '_blank', 'width=1280,height=800'),
    },
    {
      label: t.v3.nav.currentRound,
      icon: Monitor,
      onClick: () => window.open(`/round-window${tidParam}`, '_blank', 'width=1280,height=800'),
    },
  ]

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  // --- Mobile Layout Rendering ---
  if (isMobile) {
    const mobileNavItems = isInTournament
      ? [
          { path: '/tournament/dashboard', icon: LayoutDashboard, label: t.v3.nav.overview },
          { path: '/tournament/participants', icon: UsersIcon, label: t.v3.nav.participants },
          { path: '/tournament/rounds', icon: Layers, label: t.v3.nav.rounds },
          { path: '/tournament/standings', icon: BarChart3, label: t.v3.nav.standings },
        ]
      : [
          { path: '/', icon: Home, label: t.v3.nav.home },
          { path: '/tournaments', icon: Trophy, label: t.v3.nav.tournaments },
          { path: '/teams', icon: Users, label: t.v3.nav.teams },
          { path: '/players', icon: UserCircle, label: t.nav.players },
          ...(isAdmin() ? [{ path: '/admin', icon: Shield, label: t.v3.nav.admin }] : []),
        ]

    return (
      <div className="app-container mobile-mode" style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', color: 'var(--text-primary)' }}>
        {/* Sticky Mobile Header */}
        <header className="mobile-app-header" data-testid="mobile-app-header">
          <div className="mobile-header-top">
            {/* Logo and Brand / Active Tournament Name */}
            <div className="mobile-header-brand">
              <img
                src={activeBrand.logoPath}
                alt={activeBrand.badgeText}
                className="mobile-header-logo"
                style={{ borderRadius: activeBrand.id === 'curius' ? '50%' : '6px' }}
              />
              <span className="mobile-header-title" title={isInTournament && activeTournament ? activeTournament.name : t.app.name}>
                {isInTournament && activeTournament ? activeTournament.name : t.app.name}
              </span>
            </div>

            {/* Mobile Header Controls: EN/KZ/RU + Theme + Logout */}
            <div className="mobile-header-actions">
              <div className="lang-switcher-group">
                {languages.map((lang) => {
                  const isActive = language === lang.code
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setLanguage(lang.code)}
                      className={`lang-switcher-btn ${isActive ? 'active' : ''}`}
                      title={lang.label}
                    >
                      {lang.label}
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                className="btn btn-ghost btn-icon mobile-icon-btn"
                title={theme === 'light' ? t.v3.common.switchToDark : t.v3.common.switchToLight}
                aria-label={theme === 'light' ? t.v3.common.switchToDark : t.v3.common.switchToLight}
              >
                {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-ghost btn-icon text-error mobile-icon-btn"
                title={t.auth.logout}
                aria-label={t.auth.logout}
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>

          {activeTournament && (
            <div className="mobile-header-meta" data-testid="mobile-header-meta">
              {activeTournament.organization && (
                <span className="header-meta-chip">
                  <Building2 size={11} />
                  <span>{activeTournament.organization}</span>
                </span>
              )}
              {activeTournament.venue && (
                <span className="header-meta-chip">
                  <MapPin size={11} />
                  <span>{activeTournament.venue}</span>
                </span>
              )}
              {activeTournament.date && (
                <span className="header-meta-chip">
                  <Calendar size={11} />
                  <span>{activeTournament.date}</span>
                </span>
              )}
              <span
                className="header-status-badge"
                style={{ color: STATUS_COLORS[activeTournament.status || 'draft'] }}
              >
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: STATUS_COLORS[activeTournament.status || 'draft'],
                    animation: activeTournament.status === 'running' ? 'pulse 2s infinite' : 'none',
                  }}
                />
                {activeTournament.status || 'draft'}
              </span>
            </div>
          )}
        </header>

        {/* Scrollable Main Area */}
        <main
          className="page-container"
          data-active-tournament-id={activeTournament?.id || ''}
          style={{ flex: 1, paddingBottom: '78px', boxSizing: 'border-box' }}
        >
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          className="mobile-bottom-nav"
          data-testid="mobile-bottom-nav"
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 100,
            height: '62px',
            background: 'var(--bg-surface)',
            backdropFilter: 'blur(20px)',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-around',
            alignItems: 'center',
            padding: '0 4px',
            paddingBottom: 'env(safe-area-inset-bottom)',
            boxSizing: 'border-box',
          }}
        >
          {mobileNavItems.map((item) => {
            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path))
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
                style={{
                  display: 'flex',
                  flex: '1 1 0%',
                  minWidth: 0,
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '2px',
                  textDecoration: 'none',
                  color: isActive ? activeBrand.accentHex : 'var(--text-secondary)',
                  fontSize: '11px',
                  fontWeight: isActive ? 700 : 500,
                  height: '100%',
                  transition: 'color 0.2s',
                }}
              >
                <item.icon size={18} style={{
                  color: isActive ? activeBrand.accentHex : 'var(--text-secondary)',
                }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%', padding: '0 2px' }}>
                  {item.label}
                </span>
              </NavLink>
            )
          })}

          {isInTournament && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              data-testid="mobile-more-menu-btn"
              style={{
                display: 'flex',
                flex: '1 1 0%',
                minWidth: 0,
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '2px',
                background: 'transparent',
                border: 'none',
                color: mobileMenuOpen ? activeBrand.accentHex : 'var(--text-secondary)',
                fontSize: '11px',
                fontWeight: mobileMenuOpen ? 700 : 500,
                height: '100%',
                cursor: 'pointer',
              }}
            >
              <Menu size={18} />
              <span>{t.common.action}</span>
            </button>
          )}
        </nav>

        {/* Mobile Full Navigation Drawer (Tournament Pages, Live Windows, Global Routes, Exit Tournament) */}
        {mobileMenuOpen && (
          <div
            className="mobile-more-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            data-testid="mobile-more-drawer"
          >
            <div className="mobile-more-sheet" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <strong style={{ fontSize: '15px', color: 'var(--text-primary)' }}>
                  {isInTournament && activeTournament ? activeTournament.name : t.app.name}
                </strong>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="btn btn-ghost btn-icon"
                  aria-label={t.v3.common.close}
                >
                  <X size={18} />
                </button>
              </div>

              {isInTournament && (
                <>
                  <div className="mobile-sheet-section-title">{t.v3.nav.tournaments}</div>
                  <div className="mobile-sheet-grid">
                    {tournamentNavItems.map((item) => (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) => `mobile-sheet-item ${isActive ? 'active' : ''}`}
                      >
                        <item.icon size={16} />
                        <span>{item.label}</span>
                      </NavLink>
                    ))}
                  </div>

                  <div className="mobile-sheet-section-title" style={{ marginTop: '12px' }}>
                    {t.v3.nav.liveStandings}
                  </div>
                  <div className="mobile-sheet-grid">
                    {liveWindowItems.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false)
                          item.onClick()
                        }}
                        className="mobile-sheet-item"
                      >
                        <item.icon size={16} />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div className="mobile-sheet-section-title" style={{ marginTop: '12px' }}>
                {t.nav.home}
              </div>
              <div className="mobile-sheet-grid">
                {globalNavItems.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={() => {
                      setMobileMenuOpen(false)
                      if (isInTournament) exitWorkspace()
                    }}
                    className="mobile-sheet-item"
                  >
                    <item.icon size={16} />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>

              {isInTournament && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false)
                    exitWorkspace()
                    navigate('/tournaments')
                  }}
                  className="btn btn-secondary w-full"
                  style={{ marginTop: '14px', justifyContent: 'center' }}
                  data-testid="mobile-exit-tournament-btn"
                >
                  <ArrowLeft size={16} />
                  <span>{t.v3.nav.exitTournament}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Global Toast Banner Notification */}
        {toastMessage && (
          <div style={{
            position: 'fixed',
            top: '24px',
            right: '24px',
            zIndex: 9999,
            background: toastMessage.toLowerCase().includes('denied') ? 'rgba(239, 68, 68, 0.95)' : 'rgba(37, 99, 235, 0.95)',
            color: '#ffffff',
            padding: '12px 24px',
            borderRadius: '12px',
            backdropFilter: 'blur(20px)',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.5)',
            fontFamily: "'Geist', 'Inter', sans-serif",
            fontSize: '13px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            animation: 'fadeIn 0.3s ease-out'
          }}>
            <Shield size={16} />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Command Palette */}
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      </div>
    )
  }

  // --- Premium Desktop Layout Rendering ---
  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        {/* Brand with Logo, Name, and Collapse Button */}
        <div className="sidebar-brand">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: activeBrand.id === 'curius' ? '50%' : '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              overflow: 'hidden',
              background: 'var(--bg-surface)',
              border: `1.5px solid ${activeBrand.accentHex}`,
              padding: activeBrand.id === 'narxoz' ? '4px' : '0px',
            }}>
              <img
                src={activeBrand.logoPath}
                alt={activeBrand.badgeText}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: activeBrand.id === 'curius' ? 'cover' : 'contain',
                }}
              />
            </div>
            {!sidebarCollapsed && (
              <div className="sidebar-brand-text" style={{ minWidth: 0 }}>
                <div className="sidebar-brand-name">
                  {isInTournament ? activeBrand.badgeText : t.app.name}
                </div>
                <div className="sidebar-brand-subtitle" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isInTournament && activeTournament
                    ? `${FORMAT_LABELS[activeTournament.format || 'round_robin']} • ${activeTournament.status || 'draft'}`
                    : t.v3.auth.platformSubtitle}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={toggleSidebar}
            className="btn btn-ghost btn-icon sidebar-toggle-btn"
            style={{ marginLeft: 'auto' }}
            title={sidebarCollapsed ? 'Expand' : 'Collapse'}
          >
            {sidebarCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {!isInTournament ? (
            /* Global Navigation */
            <div className="nav-section">
              {!sidebarCollapsed && <div className="nav-section-title">{t.nav.global}</div>}
              {globalNavItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                  end={item.path === '/'}
                >
                  <item.icon className="nav-link-icon" size={20} />
                  <span className="nav-link-text">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ) : (
            /* Tournament Navigation */
            <>
              <div className="nav-section">
                {!sidebarCollapsed && <div className="nav-section-title">{t.nav.tournament}</div>}
                {tournamentNavItems.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                  >
                    <item.icon className="nav-link-icon" size={20} />
                    <span className="nav-link-text">{item.label}</span>
                  </NavLink>
                ))}
              </div>

              {/* Live Windows */}
              {isInTournament && (
                <div className="nav-section">
                  {!sidebarCollapsed && <div className="nav-section-title">{t.nav.liveWindows}</div>}
                  {liveWindowItems.map((item, index) => (
                    <button
                      key={index}
                      onClick={item.onClick}
                      className="nav-link"
                      style={{ width: '100%' }}
                      title={item.label}
                    >
                      <item.icon className="nav-link-icon" size={20} />
                      <span className="nav-link-text">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Exit Tournament */}
              {!sidebarCollapsed && (
                <div className="nav-section">
                  <button
                    onClick={exitWorkspace}
                    className="nav-link"
                    style={{ width: '100%' }}
                  >
                    <ChevronLeft className="nav-link-icon" size={20} />
                    <span className="nav-link-text">{t.v3.nav.exitTournament}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </nav>

        {/* Sidebar Footer with user session */}
        <div className="sidebar-footer" style={{ borderTop: '1px solid var(--border-color)', padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {!sidebarCollapsed && currentUser && (
            <>
              {/* Admin Panel button if administrator */}
              {isAdmin() && (
                <button
                  onClick={() => navigate('/admin')}
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <Shield size={14} />
                  <span>{t.v3.nav.admin}</span>
                </button>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', overflow: 'hidden' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentUser.name}
                  </span>
                  <span style={{ fontSize: '10px', color: 'var(--text-tertiary)', letterSpacing: '0.03em' }}>
                    {currentUser.username ? `@${currentUser.username} • ` : ''}{currentUser.role.toUpperCase()}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  className="btn btn-ghost btn-icon btn-sm text-error"
                  title={t.auth.logout}
                >
                  <LogOut size={16} />
                </button>
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-wrapper">
        {/* Unified Responsive Header */}
        <header className="app-header">
          <div className="header-left">
            {workspaces.length > 1 && (
              <div className="workspace-tabs">
                {workspaces.map((ws) => (
                  <div key={ws.tournament.id} className="workspace-tab-item">
                    <button
                      onClick={() => enterWorkspace(ws.tournament.id)}
                      className={`workspace-tab ${activeWorkspaceId === ws.tournament.id ? 'active' : ''}`}
                      title={ws.tournament.name}
                    >
                      <span
                        style={{
                          display: 'inline-block',
                          width: '7px',
                          height: '7px',
                          borderRadius: '50%',
                          backgroundColor: FORMAT_COLORS[ws.tournament.format || 'round_robin'],
                          marginRight: '5px',
                          flexShrink: 0,
                        }}
                      />
                      <span className="workspace-tab-name">{ws.tournament.name}</span>
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          color: FORMAT_COLORS[ws.tournament.format || 'round_robin'],
                          marginLeft: '5px',
                          opacity: 0.85,
                          flexShrink: 0,
                        }}
                      >
                        {FORMAT_LABELS[ws.tournament.format || 'round_robin']}
                      </span>
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        closeWorkspace(ws.tournament.id)
                      }}
                      className="workspace-tab-close"
                      aria-label={`Close ${ws.tournament.name}`}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {activeTournament && (
              <div className="header-tournament-bar" data-testid="header-tournament-bar">
                {workspaces.length <= 1 && (
                  <>
                    <span
                      className="header-format-badge"
                      style={{
                        color: FORMAT_COLORS[activeTournament.format || 'round_robin'],
                        borderColor: `${FORMAT_COLORS[activeTournament.format || 'round_robin']}33`,
                        backgroundColor: `${FORMAT_COLORS[activeTournament.format || 'round_robin']}12`,
                      }}
                    >
                      {FORMAT_LABELS[activeTournament.format || 'round_robin']}
                    </span>
                    <span className="header-tournament-title" title={activeTournament.name}>
                      {activeTournament.name}
                    </span>
                  </>
                )}

                {activeTournament.organization && (
                  <span className="header-meta-chip header-meta-org" title={activeTournament.organization}>
                    <Building2 size={12} />
                    <span>{activeTournament.organization}</span>
                  </span>
                )}

                {activeTournament.venue && (
                  <span className="header-meta-chip header-meta-loc" title={activeTournament.venue}>
                    <MapPin size={12} />
                    <span>{activeTournament.venue}</span>
                  </span>
                )}

                {activeTournament.date && (
                  <span className="header-meta-chip header-meta-date" title={activeTournament.date}>
                    <Calendar size={12} />
                    <span>{activeTournament.date}</span>
                  </span>
                )}

                <span
                  className="header-status-badge"
                  title={`Status: ${activeTournament.status || 'draft'}`}
                  style={{
                    color: STATUS_COLORS[activeTournament.status || 'draft'],
                    backgroundColor: `${STATUS_COLORS[activeTournament.status || 'draft']}16`,
                  }}
                >
                  <span
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      backgroundColor: STATUS_COLORS[activeTournament.status || 'draft'],
                      animation: activeTournament.status === 'running' ? 'pulse 2s infinite' : 'none',
                    }}
                  />
                  {activeTournament.status || 'draft'}
                </span>
              </div>
            )}
          </div>

          <div className="header-right">
            {/* Language Selector */}
            <div className="lang-switcher-group">
              {languages.map((lang) => {
                const isActive = language === lang.code
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setLanguage(lang.code)}
                    className={`lang-switcher-btn ${isActive ? 'active' : ''}`}
                    title={lang.label}
                  >
                    {lang.label}
                  </button>
                )
              })}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-ghost btn-icon"
              title={theme === 'light' ? t.v3.common.switchToDark : t.v3.common.switchToLight}
              style={{ width: '32px', height: '32px', minHeight: '32px', padding: 0 }}
            >
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="page-container" data-active-tournament-id={activeTournament?.id || ''}>
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {/* Global Toast Banner Notification */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '24px',
          right: '24px',
          zIndex: 9999,
          background: toastMessage.toLowerCase().includes('denied') ? 'rgba(239, 68, 68, 0.95)' : 'rgba(37, 99, 235, 0.95)',
          color: '#ffffff',
          padding: '12px 24px',
          borderRadius: '12px',
          backdropFilter: 'blur(20px)',
          boxShadow: '0 10px 25px -5px rgba(0,0,0,0.5)',
          fontFamily: "'Geist', 'Inter', sans-serif",
          fontSize: '13px',
          fontWeight: 500,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          animation: 'fadeIn 0.3s ease-out'
        }}>
          <Shield size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Command Palette */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  )
}
