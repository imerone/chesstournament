import { useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { t } from '../../i18n'
import { Search, Trash2, Calendar, ArrowUpDown } from 'lucide-react'

export function AdminUsers() {
  const { users, currentUser, deleteUser } = useAuth()
  const [searchTerm, setSearchTerm] = useState('')
  const [sortAsc, setSortAsc] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value)
  }

  const toggleSort = () => {
    setSortAsc(!sortAsc)
  }

  const handleDelete = (userId: string) => {
    if (userId === currentUser?.id) {
      alert(t('admin.cannotDeleteSelf'))
      return
    }
    
    const res = deleteUser(userId)
    if (res.success) {
      setConfirmDeleteId(null)
    } else {
      alert(res.error ? t(res.error) : 'Failed to delete user')
    }
  }

  // Filter and Sort Users
  const filteredUsers = users
    .filter((user) => 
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
      {/* Title */}
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: '700', color: '#ffffff', margin: '0 0 4px 0' }}>
          {t('admin.users')}
        </h1>
        <p style={{ fontSize: '13px', color: '#94a3b8', margin: 0 }}>
          Manage all registered platform accounts
        </p>
      </div>

      {/* Toolbar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
        flexWrap: 'wrap'
      }}>
        {/* Search */}
        <div style={{
          position: 'relative',
          flex: '1',
          maxWidth: '320px'
        }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.4)' }} />
          <input
            type="text"
            placeholder="Search users..."
            value={searchTerm}
            onChange={handleSearch}
            style={{
              width: '100%',
              backgroundColor: '#12121a',
              border: '1px solid #1e1b4b',
              borderRadius: '8px',
              padding: '10px 12px 10px 36px',
              boxSizing: 'border-box',
              fontSize: '13px',
              color: '#ffffff',
              outline: 'none',
            }}
          />
        </div>

        {/* Sort */}
        <button
          onClick={toggleSort}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 16px',
            backgroundColor: '#12121a',
            border: '1px solid #1e1b4b',
            borderRadius: '8px',
            color: '#94a3b8',
            fontSize: '12px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <ArrowUpDown size={14} />
          <span>Sort: {sortAsc ? 'Oldest first' : 'Newest first'}</span>
        </button>
      </div>

      {/* Users Table */}
      <div style={{
        backgroundColor: '#12121a',
        border: '1px solid #1e1b4b',
        borderRadius: '12px',
        overflow: 'hidden',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)'
      }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '13px',
            color: '#e2e8f0',
            textAlign: 'left'
          }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #1e1b4b', backgroundColor: '#161622' }}>
                <th style={{ padding: '12px 16px', color: '#94a3b8', fontWeight: 600 }}>{t('auth.name')}</th>
                <th style={{ padding: '12px 16px', color: '#94a3b8', fontWeight: 600 }}>{t('auth.email')}</th>
                <th style={{ padding: '12px 16px', color: '#94a3b8', fontWeight: 600 }}>{t('admin.role')}</th>
                <th style={{ padding: '12px 16px', color: '#94a3b8', fontWeight: 600 }}>{t('admin.dateJoined')}</th>
                <th style={{ padding: '12px 16px', color: '#94a3b8', fontWeight: 600, textAlign: 'right' }}>{t('admin.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user.id} style={{
                  borderBottom: '1px solid #1e1b4b',
                  backgroundColor: user.id === currentUser?.id ? 'rgba(37,99,235,0.04)' : 'transparent'
                }}>
                  {/* Name */}
                  <td style={{ padding: '14px 16px', fontWeight: 500 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {user.name}
                      {user.id === currentUser?.id && (
                        <span style={{
                          fontSize: '8px',
                          color: '#06b6d4',
                          border: '1px solid rgba(6,182,212,0.3)',
                          padding: '1px 4px',
                          borderRadius: '4px',
                          textTransform: 'uppercase',
                          fontWeight: 600
                        }}>
                          You
                        </span>
                      )}
                    </div>
                  </td>
                  {/* Email */}
                  <td style={{ padding: '14px 16px', color: '#94a3b8' }}>{user.email}</td>
                  {/* Role */}
                  <td style={{ padding: '14px 16px' }}>
                    <span style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      color: user.role === 'admin' ? '#06b6d4' : '#a78bfa',
                      backgroundColor: user.role === 'admin' ? 'rgba(6,182,212,0.1)' : 'rgba(167,139,250,0.1)',
                      padding: '2px 8px',
                      borderRadius: '4px'
                    }}>
                      {user.role}
                    </span>
                  </td>
                  {/* Date Joined */}
                  <td style={{ padding: '14px 16px', color: '#94a3b8' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Calendar size={13} />
                      {new Date(user.createdAt).toLocaleDateString()}
                    </div>
                  </td>
                  {/* Actions */}
                  <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                    {user.id !== currentUser?.id ? (
                      confirmDeleteId === user.id ? (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                          <button
                            onClick={() => handleDelete(user.id)}
                            style={{
                              backgroundColor: '#ef4444',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '4px',
                              padding: '4px 8px',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            style={{
                              backgroundColor: '#161622',
                              border: '1px solid #1e1b4b',
                              color: '#94a3b8',
                              borderRadius: '4px',
                              padding: '4px 8px',
                              fontSize: '11px',
                              cursor: 'pointer'
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(user.id)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#f87171',
                            cursor: 'pointer',
                            padding: '4px',
                            borderRadius: '4px',
                            display: 'inline-flex',
                            alignItems: 'center'
                          }}
                          title="Delete User"
                        >
                          <Trash2 size={15} />
                        </button>
                      )
                    ) : (
                      <span style={{ fontSize: '11px', color: '#64748b' }}>None</span>
                    )}
                  </td>
                </tr>
              ))}

              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ padding: '32px 16px', textAlign: 'center', color: '#94a3b8' }}>
                    No users registered yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
export default AdminUsers
