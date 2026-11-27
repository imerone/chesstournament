import { useState } from 'react'
import { ArrowUpDown, Calendar, Search, Trash2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation } from '../../i18n'

export function AdminUsers() {
  const { users, currentUser, deleteUser, updateUserRole } = useAuth()
  const { t, tr } = useTranslation()
  const [searchTerm, setSearchTerm] = useState('')
  const [sortAsc, setSortAsc] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const handleDelete = (userId: string) => {
    const res = deleteUser(userId)
    if (res.success) {
      setConfirmDeleteId(null)
      setActionError(null)
    } else {
      setActionError(res.error ? tr(res.error) : tr('errors.unknownError'))
    }
  }

  const filteredUsers = users
    .filter(
      (user) =>
        user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.email.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      const dateA = new Date(a.createdAt).getTime()
      const dateB = new Date(b.createdAt).getTime()
      return sortAsc ? dateA - dateB : dateB - dateA
    })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 4px 0' }}>
          {tr('admin.users')}
        </h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
          {t.v3.admin.manageUsers}
        </p>
      </div>

      {actionError && (
        <div className="card" style={{ borderLeft: '4px solid var(--error)', padding: '12px 16px', color: 'var(--error)' }}>
          {actionError}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '340px' }}>
          <Search
            size={16}
            style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }}
          />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '36px' }}
            placeholder={t.v3.common.search}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <button type="button" onClick={() => setSortAsc(!sortAsc)} className="btn btn-secondary btn-sm">
          <ArrowUpDown size={14} />
          <span>{sortAsc ? '↑' : '↓'} {tr('admin.dateJoined')}</span>
        </button>
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table w-full">
          <thead>
            <tr>
              <th>{tr('auth.name')}</th>
              <th>{tr('auth.email')}</th>
              <th>{tr('admin.role')}</th>
              <th>{tr('admin.dateJoined')}</th>
              <th style={{ textAlign: 'right' }}>{tr('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((user) => (
              <tr key={user.id}>
                <td className="font-semibold">
                  {user.name}
                  {user.id === currentUser?.id && (
                    <span className="badge badge-info" style={{ marginLeft: '8px', fontSize: '10px' }}>
                      You
                    </span>
                  )}
                </td>
                <td className="text-secondary">{user.email}</td>
                <td>
                  {user.id !== currentUser?.id && user.email.toLowerCase() !== 'admin@curius.lol' ? (
                    <select
                      className="form-select"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                      value={user.role}
                      onChange={(e) => {
                        const res = updateUserRole(user.id, e.target.value as 'admin' | 'arbiter' | 'user')
                        if (!res.success && res.error) setActionError(res.error)
                        else setActionError(null)
                      }}
                    >
                      <option value="user">{t.v3.security.roleUser}</option>
                      <option value="arbiter">{t.v3.security.roleArbiter}</option>
                      <option value="admin">{t.v3.security.roleAdmin}</option>
                    </select>
                  ) : (
                    <span className={`badge ${user.role === 'admin' ? 'badge-info' : ''}`} style={{ textTransform: 'uppercase' }}>
                      {user.role}
                    </span>
                  )}
                </td>
                <td className="text-secondary">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Calendar size={13} />
                    {new Date(user.createdAt).toLocaleDateString()}
                  </div>
                </td>
                <td style={{ textAlign: 'right' }}>
                  {user.id !== currentUser?.id && user.email.toLowerCase() !== 'admin@curius.lol' ? (
                    confirmDeleteId === user.id ? (
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDelete(user.id)}>
                          {t.v3.common.confirm}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDeleteId(null)}>
                          {tr('actions.cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost btn-sm text-error"
                        onClick={() => setConfirmDeleteId(user.id)}
                        title={tr('admin.deleteUser')}
                      >
                        <Trash2 size={15} />
                      </button>
                    )
                  ) : (
                    <span className="text-xs text-tertiary">—</span>
                  )}
                </td>
              </tr>
            ))}

            {filteredUsers.length === 0 && (
              <tr>
                <td colSpan={5} style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                  {t.v3.common.noData}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default AdminUsers
