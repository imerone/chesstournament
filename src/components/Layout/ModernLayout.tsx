import { useState, useEffect } from 'react'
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

  // Publish sanitized public snapshot to shared database automatically when inside an active tournament
  const lastLayoutSyncKeyRef = useState<{ current: string }>(() => ({ current: '' }))[0]
  useEffect(() => {
    if (!activeTournament) return
    const roster = buildPublicSpectatorRoster(activeTournament, globalParticipants, globalTeams, globalPlayers)
    const key = JSON.stringify(roster)
    if (lastLayoutSyncKeyRef.current === key) return
    const timer = window.setTimeout(() => {
      void publishPublicTournament(roster).then((res) => {
        if (res.ok) lastLayoutSyncKeyRef.current = key
      })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [activeTournament, globalParticipants, globalTeams, globalPlayers, lastLayoutSyncKeyRef])

  const sidebarCollapsed = useWorkspaceStore((state) => state.sidebarCollapsed)
  const toggleSidebar = useWorkspaceStore((state) => state.toggleSidebar)
  const theme = useWorkspaceStore((state) => state.theme)
  const toggleTheme = useWorkspaceStore((state) => state.toggleTheme)
  const language = useWorkspaceStore((state) => state.language)
  const setLanguage = useWorkspaceStore((state) => state.setLanguage)

  const enterWorkspace = useWorkspaceStore((state) => state.enterWorkspace)
  const exitWorkspace = useWorkspaceStore((state) => state.exitWorkspace)
  const closeWorkspace = useWorkspaceStore((state) => state.closeWorkspace)

  // Command Palette state
  const [paletteOpen, setPaletteOpen] = useState(false)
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

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  // --- Mobile Layout Rendering ---
  if (isMobile) {
    const mobileNavItems = [
      { path: '/', icon: Home, label: t.nav.home || 'Home' },
      { path: '/tournaments', icon: Trophy, label: t.nav.tournaments || 'Tournaments' },
      { path: '/teams', icon: Users, label: t.nav.teams || 'Teams' },
      { path: '/players', icon: UserCircle, label: t.nav.players || 'Players' }
    ]

    return (
      <div className="app-container mobile-mode" style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', color: 'var(--text-primary)' }}>
        {/* Sticky Mobile Header */}
        <header style={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          height: '52px',
          background: 'var(--bg-surface)',
          backdropFilter: 'blur(20px)',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          boxSizing: 'border-box'
        }}>
          {/* Logo and Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <img
              src={activeBrand.logoPath}
              alt={activeBrand.badgeText}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: activeBrand.id === 'curius' ? '50%' : '6px',
                objectFit: 'contain',
                background: 'var(--bg-surface)',
              }}
            />
            <span style={{ fontSize: '14px', fontWeight: '700', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '160px', color: 'var(--text-primary)' }}>
              {isInTournament && activeTournament ? activeTournament.name : t.app.name}
            </span>
          </div>
 
          {/* Mobile Header Controls: Theme toggle + Language selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {/* Language Selector */}
            <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
              {languages.map((lang) => {
                const isActive = language === lang.code

                return (
                  <button
                    key={lang.code}
                    onClick={() => setLanguage(lang.code)}
                    className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ minWidth: '32px', height: '28px', padding: '0 8px', fontSize: '10px' }}
                    title={lang.label}
                  >
                    {lang.label}
                  </button>
                )
              })}
            </div>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="btn btn-ghost btn-icon"
              title={theme === 'light' ? t.v3.common.switchToDark : t.v3.common.switchToLight}
              style={{ width: '28px', height: '28px', padding: 0 }}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </header>
 
        {/* Scrollable Main Area - 16px Padding on Mobile */}
        <main className="page-container" style={{ flex: 1, padding: '16px', paddingBottom: '76px', boxSizing: 'border-box' }}>
          <Outlet />
        </main>
 
        {/* Mobile Bottom Tab Bar - 60px Height */}
        <nav style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          height: '60px',
          background: 'var(--bg-surface)',
          backdropFilter: 'blur(20px)',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          justifyContent: 'space-around',
          alignItems: 'center',
          paddingBottom: 'env(safe-area-inset-bottom)',
          boxSizing: 'border-box'
        }}>
          {mobileNavItems.map((item) => {
            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path))
            return (
              <NavLink
                key={item.path}
                to={item.path}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '2px',
                  textDecoration: 'none',
                  color: isActive ? activeBrand.accentHex : 'var(--text-secondary)',
                  fontSize: '9px',
                  fontWeight: 500,
                  width: '60px',
                  height: '100%',
                  transition: 'color 0.2s'
                }}
              >
                <item.icon size={18} style={{
                  color: isActive ? activeBrand.accentHex : 'var(--text-secondary)',
                }} />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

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
                  {isInTournament ? activeTournament?.name : t.v3.auth.platformSubtitle}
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
                  <span style={{ fontSize: '10px', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    {currentUser.role}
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
        {/* Header with Workspace Tabs */}
        <header className="app-header">
          <div className="header-left">
            {workspaces.length > 0 && (
              <div className="workspace-tabs">
                {workspaces.map((ws) => (
                  <div key={ws.tournament.id} style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <button
                      onClick={() => enterWorkspace(ws.tournament.id)}
                      className={`workspace-tab ${activeWorkspaceId === ws.tournament.id ? 'active' : ''}`}
                    >
                      <span
                        style={{
                          display: 'inline-block',
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: FORMAT_COLORS[ws.tournament.format || 'round_robin'],
                          marginRight: '6px',
                          flexShrink: 0,
                        }}
                      />
                      {ws.tournament.name}
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          color: FORMAT_COLORS[ws.tournament.format || 'round_robin'],
                          marginLeft: '6px',
                          opacity: 0.8,
                        }}
                      >
                        {FORMAT_LABELS[ws.tournament.format || 'round_robin']}
                      </span>
                    </button>
                    {workspaces.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          closeWorkspace(ws.tournament.id)
                        }}
                        style={{
                          marginLeft: '4px',
                          padding: '4px',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: 'var(--text-tertiary)',
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="header-right" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'nowrap', minWidth: 0 }}>
            {activeTournament && (
              <div
                className="header-meta-pill"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '4px 10px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-surface-secondary)',
                  border: '1px solid var(--border-color)',
                  fontSize: '12px',
                  minWidth: 0,
                  maxWidth: '52vw',
                  overflow: 'hidden',
                }}
              >
                <span
                  style={{
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: '180px',
                  }}
                  title={activeTournament.name}
                >
                  {activeTournament.name}
                </span>
                {activeTournament.organization && (
                  <span className="header-meta-secondary text-secondary" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '130px' }}>
                    | {activeTournament.organization}
                  </span>
                )}
                {(activeTournament.venue || activeTournament.date) && (
                  <span className="header-meta-secondary text-secondary" style={{ whiteSpace: 'nowrap' }}>
                    | {[activeTournament.venue, activeTournament.date].filter(Boolean).join(' • ')}
                  </span>
                )}
                <span
                  title={`Status: ${activeTournament.status || 'draft'}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: STATUS_COLORS[activeTournament.status || 'draft'],
                    textTransform: 'capitalize',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      width: '7px',
                      height: '7px',
                      borderRadius: '50%',
                      backgroundColor: STATUS_COLORS[activeTournament.status || 'draft'],
                      animation: activeTournament.status === 'running' ? 'pulse 2s infinite' : 'none',
                    }}
                  />
                  {activeTournament.status || 'draft'}
                </span>
              </div>
            )}

            {/* Language Selector */}
            <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
              {languages.map((lang) => {
                const isActive = language === lang.code

                return (
                  <button
                    key={lang.code}
                    onClick={() => setLanguage(lang.code)}
                    className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-ghost'}`}
                    style={{ minWidth: '44px', padding: '6px 12px' }}
                    title={lang.label}
                  >
                    {lang.label}
                  </button>
                )
              })}
            </div>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="btn btn-ghost btn-icon"
              title={theme === 'light' ? t.v3.common.switchToDark : t.v3.common.switchToLight}
              style={{ padding: '8px' }}
            >
              {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="page-container">
          <Outlet />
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
