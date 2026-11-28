import { useEffect, useState } from 'react'
import {
  ArrowUpDown,
  Calendar,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation } from '../../i18n'
import type { UserRole } from '../../types'

function generateSecurePassword(length = 14): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*'
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

export function AdminUsers() {
  const {
    users,
    currentUser,
    fetchUsers,
    createUser,
    updateUser,
    deleteUser,
    updateUserRole,
  } = useAuth()
  const { t, tr } = useTranslation()

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all')
  const [sortAsc, setSortAsc] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  // Create User modal state
  const [createOpen, setCreateOpen] = useState(false)
  const [newUsername, setNewUsername] = useState('')
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState<UserRole>('user')
  const [newPassword, setNewPassword] = useState('')
  const [showCreatePw, setShowCreatePw] = useState(true)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  // Issued credentials confirmation banner
  const [issuedCreds, setIssuedCreds] = useState<{ username: string; password: string } | null>(null)
  const [copiedCreds, setCopiedCreds] = useState(false)

  // Reset Password modal state
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string } | null>(null)
  const [resetPasswordVal, setResetPasswordVal] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)

  useEffect(() => {
    void fetchUsers()
  }, [])

  const openCreateModal = () => {
    setNewUsername('')
    setNewName('')
    setNewRole('user')
    setNewPassword(generateSecurePassword())
    setCreateError(null)
    setCreateOpen(true)
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateError(null)
    setCreating(true)
    try {
      const res = await createUser({
        username: newUsername.trim(),
        name: newName.trim() || newUsername.trim(),
        password: newPassword,
        role: newRole,
      })
      if (!res.success || !res.user) {
        setCreateError(res.error || tr('errors.unknownError'))
        return
      }
      setIssuedCreds({ username: res.user.username, password: newPassword })
      setCopiedCreds(false)
      setCreateOpen(false)
    } finally {
      setCreating(false)
    }
  }

  const handleToggleActive = async (userId: string, currentlyActive: boolean) => {
    setBusyId(userId)
    setActionError(null)
    const res = await updateUser({ id: userId, isActive: !currentlyActive })
    setBusyId(null)
    if (!res.success) {
      setActionError(res.error || tr('errors.unknownError'))
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetTarget) return
    setResetError(null)
    setResetting(true)
    try {
      const res = await updateUser({ id: resetTarget.id, password: resetPasswordVal })
      if (!res.success) {
        setResetError(res.error || tr('errors.unknownError'))
        return
      }
      setIssuedCreds({ username: resetTarget.username, password: resetPasswordVal })
      setCopiedCreds(false)
      setResetTarget(null)
    } finally {
      setResetting(false)
    }
  }

  const handleDelete = async (userId: string) => {
    setBusyId(userId)
    const res = await deleteUser(userId)
    setBusyId(null)
    if (res.success) {
      setConfirmDeleteId(null)
      setActionError(null)
    } else {
      setActionError(res.error ? tr(res.error) : tr('errors.unknownError'))
    }
  }

  const handleCopyCreds = async () => {
    if (!issuedCreds) return
    const text = `Username: ${issuedCreds.username}\nPassword: ${issuedCreds.password}`
    try {
      await navigator.clipboard?.writeText(text)
      setCopiedCreds(true)
      setTimeout(() => setCopiedCreds(false), 2500)
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  }

  const filteredUsers = users
    .filter((user) => {
      const active = user.isActive !== false
      if (statusFilter === 'active' && !active) return false
      if (statusFilter === 'disabled' && active) return false
      const q = searchTerm.toLowerCase()
      return (
        user.name.toLowerCase().includes(q) ||
        user.username.toLowerCase().includes(q) ||
        (user.email || '').toLowerCase().includes(q)
      )
    })
    .sort((a, b) => {
      const dateA = new Date(a.createdAt).getTime()
      const dateB = new Date(b.createdAt).getTime()
      return sortAsc ? dateA - dateB : dateB - dateA
    })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 4px 0' }}>
            {tr('admin.users')}
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
            {t.v3.admin.manageUsers}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={openCreateModal}
          data-testid="open-create-user-btn"
        >
          <UserPlus size={16} />
          <span>{t.v3.admin.createUser}</span>
        </button>
      </div>

      {issuedCreds && (
        <div
          className="card"
          style={{
            borderLeft: '4px solid var(--success)',
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
          data-testid="created-credentials-banner"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
              {t.v3.admin.credentialsReady}
            </strong>
            <div style={{ fontSize: '13px', fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
              {t.v3.auth.username}: <strong>{issuedCreds.username}</strong> &nbsp;|&nbsp; {tr('auth.password')}:{' '}
              <strong>{issuedCreds.password}</strong>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopyCreds}
              data-testid="copy-credentials-btn"
            >
              {copiedCreds ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedCreds ? tr('messages.copied') || 'Copied' : t.v3.admin.copyCredentials}</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-sm"
              onClick={() => setIssuedCreds(null)}
              aria-label={t.v3.common.close}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className="card" style={{ borderLeft: '4px solid var(--error)', padding: '12px 16px', color: 'var(--error)' }}>
          {actionError}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', flex: 1 }}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '320px' }}>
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

          <select
            className="form-select"
            style={{ width: 'auto', minWidth: '140px' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'disabled')}
          >
            <option value="all">{t.v3.spectator.categoryAll}</option>
            <option value="active">{t.v3.admin.statusActive}</option>
            <option value="disabled">{t.v3.admin.statusDisabled}</option>
          </select>
        </div>

        <button type="button" onClick={() => setSortAsc(!sortAsc)} className="btn btn-secondary btn-sm">
          <ArrowUpDown size={14} />
          <span>{sortAsc ? '↑' : '↓'} {tr('admin.dateJoined')}</span>
        </button>
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table w-full" data-testid="admin-users-table">
          <thead>
            <tr>
              <th>{t.v3.auth.username}</th>
              <th>{tr('auth.name')}</th>
              <th>{tr('admin.role')}</th>
              <th>{t.v3.admin.statusCol}</th>
              <th>{t.v3.admin.lastLogin}</th>
              <th style={{ textAlign: 'right' }}>{tr('admin.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((user) => {
              const active = user.isActive !== false
              const isSelf = user.id === currentUser?.id
              const isBusy = busyId === user.id
              return (
                <tr key={user.id} data-testid={`user-row-${user.username}`}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--text-primary)' }}>
                    @{user.username}
                    {isSelf && (
                      <span className="badge badge-info" style={{ marginLeft: '8px', fontSize: '10px' }}>
                        You
                      </span>
                    )}
                  </td>
                  <td className="font-semibold">{user.name}</td>
                  <td>
                    {!isSelf ? (
                      <select
                        className="form-select"
                        style={{ width: 'auto', minHeight: '34px', padding: '6px 10px', fontSize: '12px' }}
                        value={user.role}
                        disabled={isBusy}
                        data-testid={`role-select-${user.username}`}
                        onChange={async (e) => {
                          setBusyId(user.id)
                          const res = await updateUserRole(user.id, e.target.value as UserRole)
                          setBusyId(null)
                          if (!res.success && res.error) setActionError(res.error)
                          else setActionError(null)
                        }}
                      >
                        <option value="user">{t.v3.security.roleUser}</option>
                        <option value="arbiter">{t.v3.security.roleArbiter}</option>
                        <option value="admin">{t.v3.security.roleAdmin}</option>
                      </select>
                    ) : (
                      <span className="badge badge-info" style={{ textTransform: 'uppercase' }}>
                        {user.role}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${active ? 'badge-success' : 'badge-error'}`}>
                      {active ? t.v3.admin.statusActive : t.v3.admin.statusDisabled}
                    </span>
                  </td>
                  <td className="text-secondary">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                      <Calendar size={13} />
                      {user.lastLoginAt
                        ? new Date(user.lastLoginAt).toLocaleString()
                        : new Date(user.createdAt).toLocaleDateString()}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setResetTarget({ id: user.id, username: user.username })
                          setResetPasswordVal(generateSecurePassword())
                          setResetError(null)
                        }}
                        title={t.v3.admin.resetPassword}
                        data-testid={`reset-password-btn-${user.username}`}
                      >
                        <KeyRound size={14} />
                      </button>

                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            className={`btn btn-sm ${active ? 'btn-secondary' : 'btn-primary'}`}
                            disabled={isBusy}
                            onClick={() => handleToggleActive(user.id, active)}
                            data-testid={`toggle-active-${user.username}`}
                          >
                            {active ? <ShieldOff size={13} /> : <ShieldCheck size={13} />}
                            <span>{active ? t.v3.admin.disableAccount : t.v3.admin.enableAccount}</span>
                          </button>

                          {confirmDeleteId === user.id ? (
                            <div style={{ display: 'inline-flex', gap: '4px' }}>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={isBusy}
                                onClick={() => handleDelete(user.id)}
                                data-testid={`confirm-delete-${user.username}`}
                              >
                                {t.v3.common.confirm}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                {tr('actions.cancel')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-icon btn-ghost btn-sm text-error"
                              onClick={() => setConfirmDeleteId(user.id)}
                              title={tr('admin.deleteUser')}
                              data-testid={`delete-user-btn-${user.username}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}

            {filteredUsers.length === 0 && (
              <tr>
                <td colSpan={6} style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                  {t.v3.common.noData}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create User Modal */}
      {createOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" data-testid="create-user-modal">
          <div className="modal" style={{ maxWidth: '480px', width: '100%' }}>
            <div className="modal-header">
              <div className="modal-title-row">
                <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Plus size={18} />
                  {t.v3.admin.createUser}
                </h2>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  onClick={() => setCreateOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <form onSubmit={handleCreateUser}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {createError && (
                  <div className="auth-error-banner" role="alert">
                    {createError}
                  </div>
                )}

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="create-user-username" className="form-label">
                    {t.v3.auth.username}
                  </label>
                  <input
                    id="create-user-username"
                    type="text"
                    required
                    autoFocus
                    className="form-input"
                    placeholder="organizer_narxoz"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="create-user-name" className="form-label">
                    {tr('auth.name')}
                  </label>
                  <input
                    id="create-user-name"
                    type="text"
                    required
                    className="form-input"
                    placeholder={t.v3.auth.namePlaceholder}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="create-user-role" className="form-label">
                    {tr('admin.role')}
                  </label>
                  <select
                    id="create-user-role"
                    className="form-select"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                  >
                    <option value="user">{t.v3.security.roleUser}</option>
                    <option value="arbiter">{t.v3.security.roleArbiter}</option>
                    <option value="admin">{t.v3.security.roleAdmin}</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="create-user-password" className="form-label">
                    {tr('auth.password')}
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <input
                        id="create-user-password"
                        type={showCreatePw ? 'text' : 'password'}
                        required
                        minLength={8}
                        className="form-input"
                        style={{ paddingRight: '38px' }}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePw(!showCreatePw)}
                        className="auth-eye-btn"
                        aria-label="Toggle password visibility"
                      >
                        {showCreatePw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setNewPassword(generateSecurePassword())}
                      data-testid="generate-password-btn"
                    >
                      <RefreshCw size={14} />
                      <span>{t.v3.admin.generatePassword}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
                  {tr('actions.cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={creating}
                  data-testid="create-user-submit-btn"
                >
                  {creating ? tr('messages.processing') : t.v3.admin.createUser}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="modal-overlay" role="dialog" aria-modal="true" data-testid="reset-password-modal">
          <div className="modal" style={{ maxWidth: '420px', width: '100%' }}>
            <div className="modal-header">
              <div className="modal-title-row">
                <h2 className="modal-title">
                  {t.v3.admin.resetPassword}: @{resetTarget.username}
                </h2>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  onClick={() => setResetTarget(null)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <form onSubmit={handleResetPassword}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {resetError && (
                  <div className="auth-error-banner" role="alert">
                    {resetError}
                  </div>
                )}

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="reset-user-password" className="form-label">
                    {t.v3.admin.newPassword}
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      id="reset-user-password"
                      type="text"
                      required
                      minLength={8}
                      className="form-input"
                      value={resetPasswordVal}
                      onChange={(e) => setResetPasswordVal(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setResetPasswordVal(generateSecurePassword())}
                    >
                      <RefreshCw size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setResetTarget(null)}>
                  {tr('actions.cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={resetting}
                  data-testid="reset-password-submit-btn"
                >
                  {resetting ? tr('messages.processing') : t.v3.admin.resetPassword}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminUsers
