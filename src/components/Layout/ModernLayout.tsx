import { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Trophy,
  Users,
  UserCircle,
  BarChart3,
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
} from 'lucide-react'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { getCurrentTranslations, type Language } from '../../i18n'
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
  const t = getCurrentTranslations()
  const navigate = useNavigate()
  const location = useLocation()
  const isMobile = useIsMobile()
  const { currentUser, logout, isAdmin } = useAuth()

  const isInTournament = useWorkspaceStore((state) => state.isInTournamentContext())
  const activeTournament = useWorkspaceStore((state) => state.getActiveTournament())
  const workspaces = useWorkspaceStore((state) => state.workspaces)
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId)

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
    { path: '/', icon: Home, label: t.nav.home },
    { path: '/tournaments', icon: Trophy, label: t.nav.tournaments },
    { path: '/teams', icon: Users, label: t.nav.teams },
    { path: '/players', icon: UserCircle, label: t.nav.players },
  ]

  // Tournament navigation (inside tournament workspace)
  const tournamentNavItems = [
    { path: '/tournament/dashboard', icon: LayoutDashboard, label: t.nav.dashboard },
    { path: '/tournament/rounds', icon: Layers, label: t.nav.rounds },
    { path: '/tournament/standings', icon: BarChart3, label: t.nav.standings },
    { path: '/tournament/reports', icon: FileText, label: t.nav.reports },
  ]

  const languages: { code: Language; label: string }[] = [
    { code: 'en', label: 'EN' },
    { code: 'kz', label: 'KZ' },
    { code: 'ru', label: 'RU' },
  ]

  const liveWindowItems = [
    { label: t.windows.openStandings, icon: Monitor, onClick: () => window.open('/standings-window', '_blank', 'width=1200,height=800') },
    { label: t.windows.openCurrentRound, icon: Monitor, onClick: () => window.open('/round-window', '_blank', 'width=1000,height=700') },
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
      <div className="app-container mobile-mode" style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', color: '#f0f0f0' }}>
        {/* Sticky Mobile Header */}
        <header style={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          height: '52px',
          background: theme === 'light' ? 'rgba(245, 240, 235, 0.85)' : 'rgba(13, 13, 20, 0.7)',
          backdropFilter: 'blur(20px)',
          borderBottom: theme === 'light' ? '1px solid rgba(0, 0, 0, 0.08)' : '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          boxSizing: 'border-box'
        }}>
          {/* Logo and Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {/* Elegant Mercury Gradient Orbital Ring wrapper for mobile custom logo - 36px Height */}
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginRight: '8px'
            }}>
              <div style={{
                position: 'absolute',
                top: -1, left: -1, right: -1, bottom: -1,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                zIndex: 0,
                opacity: 0.8
              }} />
              <div style={{
                position: 'absolute',
                top: 0, left: 0, right: 0, bottom: 0,
                borderRadius: '50%',
                background: theme === 'light' ? '#f5f0eb' : '#0d0d14',
                zIndex: 1
              }} />
              <img 
                src="/newlogo.png" 
                alt="Curius Logo" 
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  objectFit: 'cover',
                  zIndex: 2,
                  position: 'relative'
                }} 
              />
              <svg 
                style={{
                  position: 'absolute',
                  width: '46px',
                  height: '46px',
                  transform: 'rotate(-15deg)',
                  zIndex: 3,
                  pointerEvents: 'none'
                }} 
                viewBox="0 0 46 46" 
                fill="none" 
                xmlns="http://www.w3.org/2000/svg"
              >
                <ellipse cx="23" cy="23" rx="20" ry="4" stroke="rgba(37, 99, 235, 0.6)" strokeWidth="0.8" />
              </svg>
            </div>
            <span style={{ fontSize: '14px', fontWeight: '300', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '160px', color: theme === 'light' ? '#1a1a1a' : '#f0f0f0' }}>
              Curius
            </span>
          </div>
 
          {/* Mobile Header Controls: Theme toggle + Language selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {/* Language Selector */}
            <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
              {languages.map((lang) => {
                const savedLang = localStorage.getItem('curius-language') as Language | null
                const currentLang = savedLang || language
                const isActive = currentLang === lang.code

                return (
                  <button
                    key={lang.code}
                    onClick={async () => {
                      setLanguage(lang.code)
                      const { setLanguage: setI18nLang } = await import('../../i18n')
                      setI18nLang(lang.code)
                      window.location.reload()
                    }}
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
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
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
          background: theme === 'light' ? 'rgba(255, 255, 255, 0.95)' : 'rgba(10, 10, 10, 0.9)',
          backdropFilter: 'blur(20px)',
          borderTop: theme === 'light' ? '1px solid rgba(0, 0, 0, 0.08)' : '1px solid rgba(255, 255, 255, 0.08)',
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
                  color: isActive ? '#2563eb' : (theme === 'light' ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.4)'),
                  fontSize: '9px',
                  fontWeight: 500,
                  width: '60px',
                  height: '100%',
                  transition: 'color 0.2s'
                }}
              >
                <item.icon size={18} style={{
                  color: isActive ? '#2563eb' : (theme === 'light' ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.4)'),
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Elegant Mercury Gradient Orbital Ring wrapper for desktop custom logo - 48px Height */}
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginRight: '8px'
            }}>
              {/* Outer orbital gradient border */}
              <div style={{
                position: 'absolute',
                top: -2, left: -2, right: -2, bottom: -2,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                zIndex: 0,
                opacity: 0.8
              }} />
              {/* Inner gap */}
              <div style={{
                position: 'absolute',
                top: 0, left: 0, right: 0, bottom: 0,
                borderRadius: '50%',
                background: '#0d0d14',
                zIndex: 1
              }} />
              {/* Custom Logo Image at Center */}
              <img 
                src="/newlogo.png" 
                alt="Curius Logo" 
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  objectFit: 'cover',
                  zIndex: 2,
                  position: 'relative'
                }} 
              />
              {/* Sleek thin diagonal orbital ring line */}
              <svg 
                style={{
                  position: 'absolute',
                  width: '60px',
                  height: '60px',
                  transform: 'rotate(-15deg)',
                  zIndex: 3,
                  pointerEvents: 'none'
                }} 
                viewBox="0 0 60 60" 
                fill="none" 
                xmlns="http://www.w3.org/2000/svg"
              >
                <ellipse cx="50" cy="50" rx="44" ry="8" stroke="rgba(37, 99, 235, 0.6)" strokeWidth="1" />
              </svg>
            </div>
            {!sidebarCollapsed && (
              <div className="sidebar-brand-text">
                <div className="sidebar-brand-name">{t.app.name}</div>
                <div className="sidebar-brand-subtitle">
                  {isInTournament ? activeTournament?.name : 'Tournament Manager'}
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
                    <span className="nav-link-text">{t.nav.exit}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </nav>

        {/* Sidebar Footer with user session */}
        <div className="sidebar-footer" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)', padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {!sidebarCollapsed && currentUser && (
            <>
              {/* Admin Panel button if administrator */}
              {isAdmin() && (
                <button
                  onClick={() => navigate('/admin')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    width: '100%',
                    padding: '8px 12px',
                    background: 'rgba(37, 99, 235, 0.08)',
                    border: '1px solid rgba(37, 99, 235, 0.15)',
                    borderRadius: '100px',
                    color: '#2563eb',
                    fontSize: '12px',
                    fontWeight: 400,
                    cursor: 'pointer',
                  }}
                >
                  <Shield size={14} />
                  <span>Admin Panel</span>
                </button>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', overflow: 'hidden' }}>
                  <span style={{ fontSize: '12px', fontWeight: 400, color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentUser.name}
                  </span>
                  <span style={{ fontSize: '9px', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em', opacity: 0.5 }}>
                    {currentUser.role}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#f87171',
                    cursor: 'pointer',
                    padding: '6px',
                    display: 'flex',
                    alignItems: 'center'
                  }}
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

          <div className="header-right" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {activeTournament && (
              <>
                <span className="text-sm text-secondary">
                  {activeTournament.venue} • {activeTournament.date}
                </span>
                {/* Status dot */}
                <span
                  title={`Status: ${activeTournament.status || 'draft'}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: STATUS_COLORS[activeTournament.status || 'draft'],
                    textTransform: 'capitalize',
                  }}
                >
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      backgroundColor: STATUS_COLORS[activeTournament.status || 'draft'],
                      animation: activeTournament.status === 'running' ? 'pulse 2s infinite' : 'none',
                    }}
                  />
                  {activeTournament.status || 'draft'}
                </span>
              </>
            )}

            {/* Language Selector */}
            <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
              {languages.map((lang) => {
                // Check localStorage for current language (source of truth)
                const savedLang = localStorage.getItem('curius-language') as Language | null
                const currentLang = savedLang || language
                const isActive = currentLang === lang.code

                return (
                  <button
                    key={lang.code}
                    onClick={async () => {
                      setLanguage(lang.code)
                      // Sync i18n module and reload
                      const { setLanguage: setI18nLang } = await import('../../i18n')
                      setI18nLang(lang.code)
                      window.location.reload()
                    }}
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
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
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
