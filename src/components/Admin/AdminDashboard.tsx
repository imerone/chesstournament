import { Users, Trophy, ShieldAlert, UserPlus, Calendar } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { useTranslation } from '../../i18n'

export function AdminDashboard() {
  const { users } = useAuth()
  const { t, tr } = useTranslation()

  const globalTeams = useWorkspaceStore((state) => state.globalTeams)
  const globalParticipants = useWorkspaceStore((state) => state.globalParticipants)
  const workspaces = useWorkspaceStore((state) => state.workspaces)

  const stats = [
    {
      label: tr('admin.totalUsers'),
      value: users.length,
      icon: Users,
      color: '#2563eb',
      bg: 'var(--brand-violet-subtle)',
    },
    {
      label: tr('admin.totalTournaments'),
      value: workspaces.length,
      icon: Trophy,
      color: '#0284c7',
      bg: 'rgba(2, 132, 199, 0.1)',
    },
    {
      label: tr('admin.totalTeams'),
      value: globalTeams.length,
      icon: UserPlus,
      color: '#16a34a',
      bg: 'var(--accent-cyan-subtle)',
    },
    {
      label: tr('admin.totalPlayers'),
      value: globalParticipants.length,
      icon: Calendar,
      color: '#d97706',
      bg: 'rgba(217, 119, 6, 0.1)',
    },
  ]

  const recentUsers = [...users]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 4px 0' }}>
          {tr('admin.dashboard')}
        </h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
          {tr('admin.systemStats')}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
        {stats.map((stat, idx) => (
          <div
            key={idx}
            className="card"
            style={{
              padding: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {stat.label}
              </span>
              <span style={{ fontSize: '28px', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>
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
              color: stat.color,
            }}>
              <stat.icon size={22} />
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', alignItems: 'start' }}>
        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            {tr('admin.registeredUsers')}
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {recentUsers.map((user, idx) => (
              <div
                key={user.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingBottom: idx === recentUsers.length - 1 ? 0 : '12px',
                  borderBottom: idx === recentUsers.length - 1 ? 'none' : '1px solid var(--border-color)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{user.name}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{user.email}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                  <span className={`badge ${user.role === 'admin' ? 'badge-info' : ''}`} style={{ fontSize: '10px', textTransform: 'uppercase' }}>
                    {user.role}
                  </span>
                  <span style={{ fontSize: '10px', color: 'var(--text-tertiary)' }}>
                    {new Date(user.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            {t.v3.admin.platformVersion}
          </h3>

          <div style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            padding: '12px 14px',
            fontSize: '12px',
            lineHeight: '1.6',
            color: 'var(--text-secondary)',
          }}>
            <strong style={{ color: 'var(--text-primary)' }}>localStorage</strong> • PBKDF2-HMAC-SHA256 (100,000 iterations, 12h TTL)
          </div>

          <div style={{
            background: 'var(--warning-light)',
            border: '1px solid rgba(217, 119, 6, 0.25)',
            borderRadius: '10px',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
          }}>
            <ShieldAlert size={16} style={{ color: '#b45309', flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '12px', color: 'var(--text-primary)', lineHeight: '1.45' }}>
              {t.v3.security.clientOnlyNotice}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default AdminDashboard
