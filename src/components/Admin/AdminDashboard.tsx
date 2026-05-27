import { useAuth } from '../../hooks/useAuth'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { t } from '../../i18n'
import { Users, Trophy, ShieldAlert, UserPlus, Calendar } from 'lucide-react'

export function AdminDashboard() {
  const { users } = useAuth()
  
  // Use workspaceStore for counts
  const globalTeams = useWorkspaceStore((state) => state.globalTeams)
  const globalPlayers = useWorkspaceStore((state) => state.globalPlayers)
  const workspaces = useWorkspaceStore((state) => state.workspaces)

  const stats = [
    {
      label: t('admin.totalUsers'),
      value: users.length,
      icon: Users,
      color: '#2563eb',
      bg: 'rgba(37, 99, 235, 0.1)'
    },
    {
      label: t('admin.totalTournaments'),
      value: workspaces.length,
      icon: Trophy,
      color: '#06b6d4',
      bg: 'rgba(6, 182, 212, 0.1)'
    },
    {
      label: t('admin.totalTeams'),
      value: globalTeams.length,
      icon: UserPlus,
      color: '#10b981',
      bg: 'rgba(16, 185, 129, 0.1)'
    },
    {
      label: t('admin.totalPlayers'),
      value: globalPlayers.length,
      icon: Calendar,
      color: '#f59e0b',
      bg: 'rgba(245, 158, 11, 0.1)'
    }
  ]

  // Get recently joined users
  const recentUsers = [...users]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Title */}
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: '700', color: '#ffffff', margin: '0 0 4px 0' }}>
          {t('admin.dashboard')}
        </h1>
        <p style={{ fontSize: '13px', color: '#94a3b8', margin: 0 }}>
          Overview of your Chess Tournament Platform metrics
        </p>
      </div>

      {/* Grid of Stats Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '16px'
      }}>
        {stats.map((stat, idx) => (
          <div
            key={idx}
            style={{
              backgroundColor: '#12121a',
              border: '1px solid #1e1b4b',
              borderRadius: '12px',
              padding: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)'
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {stat.label}
              </span>
              <span style={{ fontSize: '28px', fontWeight: '700', color: '#ffffff', lineHeight: 1 }}>
                {stat.value}
              </span>
            </div>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '10px',
              backgroundColor: stat.bg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: stat.color
            }}>
              <stat.icon size={22} />
            </div>
          </div>
        ))}
      </div>

      {/* Recent Activity and System info */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: '20px',
        alignItems: 'start'
      }}>
        {/* Recent Registered Users */}
        <div style={{
          backgroundColor: '#12121a',
          border: '1px solid #1e1b4b',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          <h3 style={{ fontSize: '14px', fontWeight: '600', color: '#ffffff', margin: 0 }}>
            {t('admin.registeredUsers')}
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {recentUsers.map((user, idx) => (
              <div
                key={user.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingBottom: '12px',
                  borderBottom: idx === recentUsers.length - 1 ? 'none' : '1px solid #1e1b4b'
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: '#e2e8f0' }}>{user.name}</span>
                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>{user.email}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                  <span style={{
                    fontSize: '9px',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    color: user.role === 'admin' ? '#06b6d4' : '#a78bfa',
                    backgroundColor: user.role === 'admin' ? 'rgba(6,182,212,0.1)' : 'rgba(167,139,250,0.1)',
                    padding: '2px 6px',
                    borderRadius: '4px'
                  }}>
                    {user.role}
                  </span>
                  <span style={{ fontSize: '9px', color: '#64748b' }}>
                    {new Date(user.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* System Settings / Security Alerts */}
        <div style={{
          backgroundColor: '#12121a',
          border: '1px solid #1e1b4b',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          <h3 style={{ fontSize: '14px', fontWeight: '600', color: '#ffffff', margin: 0 }}>
            Security & System Info
          </h3>
          
          <div style={{
            background: 'rgba(6, 182, 212, 0.04)',
            border: '1px solid rgba(6, 182, 212, 0.15)',
            borderRadius: '8px',
            padding: '12px',
            fontSize: '12px',
            lineHeight: '1.5',
            color: '#e2e8f0'
          }}>
            <strong style={{ color: '#06b6d4' }}>Environment Status:</strong><br />
            - Demo Mode: Enabled<br />
            - Storage Layer: <code>localStorage</code> (Client-Side Only)<br />
            - Pairing Engines: Round Robin, Swiss System, Knockout, Custom
          </div>

          <div style={{
            background: 'rgba(245, 158, 11, 0.04)',
            border: '1px solid rgba(245, 158, 11, 0.15)',
            borderRadius: '8px',
            padding: '12px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px'
          }}>
            <ShieldAlert size={16} style={{ color: '#f59e0b', flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', lineHeight: '1.4' }}>
              <strong>Demo Warning:</strong> Password hash logic uses standard client-side SHA-256 in localStorage. Do not utilize production or sensitive user passwords.
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
export default AdminDashboard
