import { Outlet, NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Trophy,
  Users,
  UserCircle,
  Calendar,
  BarChart3,
  FileText,
  Settings,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  Languages,
  X,
  Monitor,
  Tv,
} from 'lucide-react'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { getCurrentTranslations, type Language } from '../../i18n'

export default function ModernLayout() {
  const t = getCurrentTranslations()
  const location = useLocation()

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

  // Global navigation (before entering tournament)
  const globalNavItems = [
    { path: '/', icon: LayoutDashboard, label: t.nav.home },
    { path: '/tournaments', icon: Trophy, label: t.nav.tournaments },
    { path: '/teams', icon: Users, label: t.nav.teams },
    { path: '/players', icon: UserCircle, label: t.nav.players },
  ]

  // Tournament navigation (inside tournament workspace)
  const tournamentNavItems = [
    { path: '/tournament/dashboard', icon: LayoutDashboard, label: t.nav.dashboard },
    { path: '/tournament/rounds', icon: Calendar, label: t.nav.rounds },
    { path: '/tournament/standings', icon: BarChart3, label: t.nav.standings },
    { path: '/tournament/reports', icon: FileText, label: t.nav.reports },
  ]

  const languages: { code: Language; label: string }[] = [
    { code: 'en', label: 'EN' },
    { code: 'kz', label: 'KZ' },
    { code: 'ru', label: 'RU' },
  ]

  const openStandingsWindow = () => {
    console.log('Opening Standings Window...')
    if (typeof window !== 'undefined' && window.electronAPI?.openStandingsWindow) {
      console.log('Using Electron API to open window')
      window.electronAPI.openStandingsWindow().then(() => {
        console.log('Standings window opened successfully')
      }).catch((error) => {
        console.error('Failed to open standings window:', error)
        // Fallback to browser
        window.open('/#/standings-window', '_blank', 'width=1200,height=800')
      })
    } else {
      console.log('Falling back to browser window')
      // Browser fallback
      window.open('/#/standings-window', '_blank', 'width=1200,height=800')
    }
  }

  const openRoundWindow = () => {
    console.log('Opening Round Window...')
    if (typeof window !== 'undefined' && window.electronAPI?.openRoundWindow) {
      console.log('Using Electron API to open window')
      window.electronAPI.openRoundWindow().then(() => {
        console.log('Round window opened successfully')
      }).catch((error) => {
        console.error('Failed to open round window:', error)
        // Fallback to browser
        window.open('/#/round-window', '_blank', 'width=1000,height=700')
      })
    } else {
      console.log('Falling back to browser window')
      // Browser fallback
      window.open('/#/round-window', '_blank', 'width=1000,height=700')
    }
  }

  return (
    <div className="app-container">
      {/* Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        {/* Brand with Logo, Name, and Collapse Button */}
        <div className="sidebar-brand">
          <img
            src="/narxoz.png"
            alt="Narxoz Chess"
            className="sidebar-brand-logo-img"
            style={{ width: '40px', height: '40px', objectFit: 'contain' }}
          />
          {!sidebarCollapsed && (
            <div className="sidebar-brand-text">
              <div className="sidebar-brand-name">{t.app.name}</div>
              <div className="sidebar-brand-subtitle">
                {isInTournament ? activeTournament?.name : 'Tournament Manager'}
              </div>
            </div>
          )}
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
                  <button
                    onClick={openStandingsWindow}
                    className="nav-link"
                    style={{ width: '100%' }}
                    title={t.windows.openStandings}
                  >
                    <Monitor className="nav-link-icon" size={20} />
                    <span className="nav-link-text">{t.windows.openStandings}</span>
                  </button>
                  <button
                    onClick={openRoundWindow}
                    className="nav-link"
                    style={{ width: '100%' }}
                    title={t.windows.openCurrentRound}
                  >
                    <Tv className="nav-link-icon" size={20} />
                    <span className="nav-link-text">{t.windows.openCurrentRound}</span>
                  </button>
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

        {/* Footer - Empty now, controls moved to header */}
        <div className="sidebar-footer"></div>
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
                      {ws.tournament.name}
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
              <span className="text-sm text-secondary">
                {activeTournament.venue} • {activeTournament.date}
              </span>
            )}

            {/* Language Selector */}
            <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
              {languages.map((lang) => {
                // Check localStorage for current language (source of truth)
                const savedLang = localStorage.getItem('narxoz-chess-language') as Language | null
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
    </div>
  )
}
