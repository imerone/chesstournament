import { Outlet, NavLink } from 'react-router-dom'
import { 
  Home, 
  Trophy, 
  Users, 
  UserCircle,
  Calendar, 
  BarChart3, 
  FileText,
  Monitor,
  Tv,
  ChevronLeft,
  ChevronRight
} from 'lucide-react'
import { getCurrentTranslations } from '../../i18n'
import { useAppStore } from '../../stores/appStore'
import ThemeToggle from '../Common/ThemeToggle'
import LanguageSelector from '../Common/LanguageSelector'
import TournamentSelector from '../Common/TournamentSelector'

export default function Layout() {
  const t = getCurrentTranslations()
  const tournament = useAppStore((state) => state.getSelectedTournament())
  const sidebarCollapsed = useAppStore((state) => state.sidebarCollapsed)
  const toggleSidebar = useAppStore((state) => state.toggleSidebar)

  const navItems = [
    { path: '/', icon: Home, label: t.nav.home },
    { path: '/tournaments', icon: Trophy, label: t.nav.tournaments },
    { path: '/teams', icon: Users, label: t.nav.teams },
    { path: '/players', icon: UserCircle, label: t.nav.players },
    { path: '/rounds', icon: Calendar, label: t.nav.rounds },
    { path: '/standings', icon: BarChart3, label: t.nav.standings },
    { path: '/reports', icon: FileText, label: t.nav.reports },
  ]

  const openStandingsWindow = () => {
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.openStandingsWindow()
    } else {
      window.open('/#/standings-window', '_blank', 'width=1200,height=800')
    }
  }

  const openRoundWindow = () => {
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.openRoundWindow()
    } else {
      window.open('/#/round-window', '_blank', 'width=1000,height=700')
    }
  }

  return (
    <div className="app-layout">
      {/* Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <img src="/logo.png" alt="Logo" style={{ width: 40, height: 40 }} />
            {!sidebarCollapsed && <h1>{t.app.name}</h1>}
          </div>
          <button className="sidebar-toggle" onClick={toggleSidebar}>
            {sidebarCollapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `nav-item ${isActive ? 'active' : ''}`
              }
              end={item.path === '/'}
              title={sidebarCollapsed ? item.label : undefined}
            >
              <item.icon size={20} />
              {!sidebarCollapsed && <span className="nav-text">{item.label}</span>}
            </NavLink>
          ))}

          {/* Divider */}
          {!sidebarCollapsed && (
            <div style={{ 
              margin: '16px 0', 
              borderTop: '1px solid rgba(255, 255, 255, 0.2)' 
            }} />
          )}

          {/* Window launchers */}
          {tournament && (
            <>
              <div 
                className="nav-item"
                onClick={openStandingsWindow}
                role="button"
                tabIndex={0}
                title={sidebarCollapsed ? t.nav.standings : undefined}
              >
                <Monitor size={20} />
                {!sidebarCollapsed && <span className="nav-text">{t.nav.standings} (Live)</span>}
              </div>

              <div 
                className="nav-item"
                onClick={openRoundWindow}
                role="button"
                tabIndex={0}
                title={sidebarCollapsed ? t.nav.rounds : undefined}
              >
                <Tv size={20} />
                {!sidebarCollapsed && <span className="nav-text">{t.nav.rounds} (Live)</span>}
              </div>
            </>
          )}
        </nav>

        {/* Sidebar Footer with Theme & Language */}
        {!sidebarCollapsed && (
          <div className="sidebar-footer">
            <ThemeToggle />
            <LanguageSelector />
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="main-content">
        <header className="header">
          <div className="header-left">
            <TournamentSelector />
          </div>
          <div className="header-right">
            {tournament && (
              <span className="text-muted text-sm">
                {tournament.venue} | {tournament.startDate}
              </span>
            )}
          </div>
        </header>

        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
