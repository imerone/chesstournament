import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Users, LogOut, ArrowLeft } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { t } from '../../i18n'

export function AdminLayout() {
  const { currentUser, logout } = useAuth()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const navItems = [
    { path: '/admin', icon: LayoutDashboard, label: t('admin.dashboard'), end: true },
    { path: '/admin/users', icon: Users, label: t('admin.users'), end: false },
  ]

  return (
    <div style={{
      display: 'flex',
      minHeight: '100vh',
      backgroundColor: '#0d0d14',
      color: '#f0f0f0',
      fontFamily: "'Geist', 'Inter', sans-serif"
    }}>
      {/* Admin Sidebar */}
      <aside style={{
        width: '200px', /* narrowed to 200px matching main layout */
        backgroundColor: 'transparent', /* transparent background */
        borderRight: '1px solid rgba(255, 255, 255, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0
      }}>
        {/* Header */}
        <div style={{
          padding: '12px 14px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {/* Elegant Mercury Gradient Orbital Ring wrapper for admin custom logo - 48px Height */}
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
              <div style={{
                position: 'absolute',
                top: -2, left: -2, right: -2, bottom: -2,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                zIndex: 0,
                opacity: 0.8
              }} />
              <div style={{
                position: 'absolute',
                top: 0, left: 0, right: 0, bottom: 0,
                borderRadius: '50%',
                background: '#0d0d14',
                zIndex: 1
              }} />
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
            <span style={{ fontSize: '15px', fontWeight: '300', letterSpacing: '0.05em', color: '#ffffff' }}>
              Curius <span style={{ color: '#2563eb', fontSize: '10px', fontWeight: '400', opacity: 0.8 }}>Admin</span>
            </span>
          </div>

          {/* User Badge */}
          <div style={{
            background: 'rgba(37, 99, 235, 0.08)',
            border: '1px solid rgba(37, 99, 235, 0.15)',
            borderRadius: '100px', /* pill shape */
            padding: '6px 12px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1px'
          }}>
            <div style={{ fontSize: '11px', fontWeight: 400, color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%', textAlign: 'center' }}>
              {currentUser?.name}
            </div>
            <div style={{ fontSize: '8px', color: '#3b82f6', textTransform: 'uppercase', fontWeight: 500, letterSpacing: '0.08em', opacity: 0.8 }}>
              {currentUser?.role}
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav style={{
          flex: 1,
          padding: '16px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px'
        }}>
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              style={({ isActive }) => ({
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '8px 16px',
                borderRadius: '100px', /* Pill shape navigation links */
                fontSize: '13px',
                fontWeight: 400,
                color: isActive ? '#ffffff' : 'rgba(255,255,255,0.5)',
                backgroundColor: isActive ? 'rgba(37, 99, 235, 0.08)' : 'transparent',
                border: isActive ? '1px solid rgba(37, 99, 235, 0.15)' : '1px solid transparent',
                textDecoration: 'none',
                transition: 'all 0.2s'
              })}
            >
              <item.icon size={16} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Footer actions */}
        <div style={{
          padding: '16px 12px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}>
          {/* Back to App */}
          <button
            onClick={() => navigate('/')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              width: '100%',
              padding: '8px 16px',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '100px', /* Pill shape */
              color: 'rgba(255,255,255,0.7)',
              fontSize: '12px',
              fontWeight: 400,
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            <ArrowLeft size={14} />
            <span>Main Platform</span>
          </button>

          {/* Logout */}
          <button
            onClick={handleLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              width: '100%',
              padding: '8px 16px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '100px',
              color: '#f87171',
              fontSize: '12px',
              fontWeight: 400,
              cursor: 'pointer',
            }}
          >
            <LogOut size={14} />
            <span>{t('auth.logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <header style={{
          height: '52px', /* compact 52px height matching main layout */
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: 'rgba(13, 13, 20, 0.7)',
          backdropFilter: 'blur(20px)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 24px',
          justifyContent: 'space-between',
          flexShrink: 0
        }}>
          <h2 style={{ fontSize: '15px', fontWeight: '300', color: '#ffffff', margin: 0 }}>
            System Administration
          </h2>
          <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', fontWeight: '300' }}>
            Curius Chess Platform v2.0
          </span>
        </header>

        {/* Content Outlet */}
        <main style={{
          flex: 1,
          overflow: 'auto',
          padding: '24px',
          boxSizing: 'border-box'
        }}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
export default AdminLayout
