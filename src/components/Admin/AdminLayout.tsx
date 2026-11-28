import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Users, LogOut, ArrowLeft, Moon, Sun } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation, type Language } from '../../i18n'
import { useWorkspaceStore } from '../../stores/workspaceStore'

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'kz', label: 'KZ' },
  { code: 'ru', label: 'RU' },
]

export function AdminLayout() {
  const { currentUser, logout } = useAuth()
  const navigate = useNavigate()
  const { t, tr, language } = useTranslation()
  const theme = useWorkspaceStore((s) => s.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const setLanguage = useWorkspaceStore((s) => s.setLanguage)

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const navItems = [
    { path: '/admin', icon: LayoutDashboard, label: tr('admin.dashboard'), end: true },
    { path: '/admin/users', icon: Users, label: tr('admin.users'), end: false },
  ]

  return (
    <div className="app-container">
      {/* Admin Sidebar */}
      <aside className="sidebar" style={{ position: 'sticky', top: 0 }}>
        <div style={{
          padding: '14px',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img
              src="/newlogo.png"
              alt="Curius"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                objectFit: 'cover',
                border: '1px solid var(--border-color)',
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Curius{' '}
              <span style={{ color: 'var(--brand-violet)', fontSize: '11px', fontWeight: 600 }}>
                Admin
              </span>
            </span>
          </div>

          <div style={{
            background: 'var(--brand-violet-subtle)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            padding: '6px 10px',
            textAlign: 'center',
          }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentUser?.name}
            </div>
            {currentUser?.username && (
              <div style={{ fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
                @{currentUser.username}
              </div>
            )}
            <div style={{ fontSize: '10px', color: 'var(--brand-violet)', textTransform: 'uppercase', fontWeight: 700 }}>
              {currentUser?.role}
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <item.icon className="nav-link-icon" size={18} />
                <span className="nav-link-text">{item.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>

        <div style={{
          padding: '14px 12px',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="btn btn-secondary btn-sm w-full"
          >
            <ArrowLeft size={14} />
            <span>{t.v3.admin.backToPlatform}</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="btn btn-ghost btn-sm w-full text-error"
          >
            <LogOut size={14} />
            <span>{tr('auth.logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: '100vh', minWidth: 0 }}>
        <header className="app-header">
          <div className="header-left" style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t.v3.admin.systemAdmin}
            </h2>
          </div>

          <div className="header-right">
            <span className="text-xs text-tertiary header-meta-secondary" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
              {t.v3.admin.platformVersion}
            </span>

            <div className="lang-switcher-group">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  className={`lang-switcher-btn ${language === lang.code ? 'active' : ''}`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-ghost btn-icon btn-sm mobile-icon-btn"
              aria-label={t.v3.auth.switchTheme}
              style={{ width: '34px', height: '34px', minHeight: '34px', padding: 0 }}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Admin Navigation (shown when sidebar collapses <= 768px) */}
        <nav className="admin-mobile-nav" aria-label={t.v3.admin.systemAdmin} data-testid="admin-mobile-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              className={({ isActive }) => `admin-mobile-nav-link ${isActive ? 'active' : ''}`}
            >
              <item.icon size={15} />
              <span>{item.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => navigate('/')}
            className="admin-mobile-nav-link"
          >
            <ArrowLeft size={15} />
            <span>{t.v3.admin.backToPlatform}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="admin-mobile-nav-link text-error"
          >
            <LogOut size={15} />
            <span>{tr('auth.logout')}</span>
          </button>
        </nav>

        <main className="page-container">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default AdminLayout
