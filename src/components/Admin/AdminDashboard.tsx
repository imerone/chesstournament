import { useEffect, useState } from 'react'
import { Users, Trophy, ShieldAlert, ShieldCheck, KeyRound, ShieldOff } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { useTranslation } from '../../i18n'

export function AdminDashboard() {
  const { users, currentUser, fetchUsers, changeOwnPassword } = useAuth()
  const { t, tr } = useTranslation()
  const workspaces = useWorkspaceStore((state) => state.workspaces)

  const [currPw, setCurrPw] = useState('')
  const [nextPw, setNextPw] = useState('')
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [savingPw, setSavingPw] = useState(false)

  useEffect(() => {
    void fetchUsers()
  }, [])

  const activeCount = users.filter((u) => u.isActive !== false).length
  const disabledCount = users.length - activeCount

  const stats = [
    {
      label: tr('admin.totalUsers'),
      value: users.length,
      icon: Users,
      color: '#2563eb',
      bg: 'var(--brand-violet-subtle)',
    },
    {
      label: t.v3.admin.activeUsers,
      value: activeCount,
      icon: ShieldCheck,
      color: '#16a34a',
      bg: 'var(--accent-cyan-subtle)',
    },
    {
      label: t.v3.admin.disabledUsers,
      value: disabledCount,
      icon: ShieldOff,
      color: '#dc2626',
      bg: 'rgba(220, 38, 38, 0.1)',
    },
    {
      label: tr('admin.totalTournaments'),
      value: workspaces.length,
      icon: Trophy,
      color: '#0284c7',
      bg: 'rgba(2, 132, 199, 0.1)',
    },
  ]

  const recentUsers = [...users]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5)

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwMsg(null)
    setSavingPw(true)
    const res = await changeOwnPassword(currPw, nextPw)
    setSavingPw(false)
    if (res.success) {
      setCurrPw('')
      setNextPw('')
      setPwMsg({ type: 'ok', text: t.v3.admin.passwordUpdated })
    } else {
      setPwMsg({ type: 'err', text: res.error || tr('errors.unknownError') })
    }
  }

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

      {currentUser?.mustChangePassword && (
        <div
          className="card"
          style={{
            borderLeft: '4px solid var(--warning)',
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '13px',
            color: 'var(--text-primary)',
          }}
        >
          <ShieldAlert size={18} style={{ color: 'var(--warning)', flexShrink: 0 }} />
          <span>{t.v3.admin.defaultAdminWarning}</span>
        </div>
      )}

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

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '20px', alignItems: 'start' }}>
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
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {user.name} <span style={{ fontFamily: 'monospace', color: 'var(--text-tertiary)' }}>(@{user.username})</span>
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {user.isActive !== false ? t.v3.admin.statusActive : t.v3.admin.statusDisabled}
                  </span>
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
          <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <KeyRound size={16} />
            {t.v3.admin.changeOwnPassword}
          </h3>

          <form onSubmit={handlePasswordChange} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {pwMsg && (
              <div
                className="card"
                style={{
                  padding: '8px 12px',
                  borderLeft: `4px solid ${pwMsg.type === 'ok' ? 'var(--success)' : 'var(--error)'}`,
                  fontSize: '12px',
                }}
              >
                {pwMsg.text}
              </div>
            )}

            <input
              id="admin-current-password"
              type="password"
              required
              className="form-input"
              placeholder={t.v3.admin.currentPassword}
              value={currPw}
              onChange={(e) => setCurrPw(e.target.value)}
            />
            <input
              id="admin-new-password"
              type="password"
              required
              minLength={8}
              className="form-input"
              placeholder={t.v3.admin.newPassword}
              value={nextPw}
              onChange={(e) => setNextPw(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingPw}>
              {savingPw ? tr('messages.processing') : t.v3.admin.changeOwnPassword}
            </button>
          </form>

          <div style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-color)',
            borderRadius: '10px',
            padding: '10px 12px',
            fontSize: '12px',
            lineHeight: '1.5',
            color: 'var(--text-secondary)',
          }}>
            {t.v3.security.clientOnlyNotice}
          </div>
        </div>
      </div>
    </div>
  )
}

export default AdminDashboard
