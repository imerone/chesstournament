import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, Moon, Sun, User } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation, type Language } from '../../i18n'
import { useWorkspaceStore } from '../../stores/workspaceStore'

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'kz', label: 'KZ' },
  { code: 'ru', label: 'RU' },
]

export function LoginPage() {
  const { login, currentUser, isInitialized, initSession, sessionError } = useAuth()
  const navigate = useNavigate()
  const { t, tr, language } = useTranslation()
  const theme = useWorkspaceStore((s) => s.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const setLanguage = useWorkspaceStore((s) => s.setLanguage)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  React.useEffect(() => {
    if (!isInitialized) {
      void initSession()
    }
  }, [isInitialized, initSession])

  React.useEffect(() => {
    if (currentUser && currentUser.isActive !== false) {
      navigate('/')
    }
  }, [currentUser, navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) return

    setError(null)
    setIsLoading(true)

    try {
      const res = await login(username, password)
      if (res.success) {
        navigate('/')
      } else if (res.errorCode === 'disabled') {
        setError(t.v3.auth.accountDisabled)
      } else if (res.errorCode === 'invalid') {
        setError(tr('auth.invalidCredentials'))
      } else {
        setError(res.error || tr('errors.unknownError'))
      }
    } catch {
      setError(tr('errors.unknownError'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="auth-page">
      {/* Top-right pre-auth Theme & Language Switch */}
      <div className="auth-topbar">
        <div className="auth-lang-group" role="group" aria-label="Language selector">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => setLanguage(lang.code)}
              className={`btn btn-sm ${language === lang.code ? 'btn-primary' : 'btn-ghost'}`}
              data-testid={`lang-${lang.code}`}
            >
              {lang.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="btn btn-secondary btn-sm"
          aria-label={t.v3.auth.switchTheme}
          data-testid="auth-theme-toggle"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          <span>{theme === 'light' ? t.v3.auth.darkMode : t.v3.auth.lightMode}</span>
        </button>
      </div>

      {/* Centered Card */}
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo-wrap">
            <img src="/newlogo.png" alt="Curius" className="auth-logo-img" />
          </div>
          <h1 className="auth-title">{tr('auth.loginTitle')}</h1>
          <p className="auth-subtitle">{t.v3.auth.platformSubtitle}</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {(error || sessionError) && (
            <div className="auth-error-banner" role="alert" data-testid="login-error-banner">
              {error || sessionError}
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="login-username" className="form-label">
              {t.v3.auth.username}
            </label>
            <div className="auth-input-wrap">
              <User size={15} className="auth-input-icon" />
              <input
                id="login-username"
                data-testid="login-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                autoFocus
                className="form-input auth-input"
                placeholder={t.v3.auth.usernamePlaceholder}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="login-password" className="form-label">
              {tr('auth.password')}
            </label>
            <div className="auth-input-wrap">
              <Lock size={15} className="auth-input-icon" />
              <input
                id="login-password"
                data-testid="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                className="form-input auth-input auth-input-password"
                placeholder={t.v3.auth.passwordPlaceholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="auth-eye-btn"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={isLoading} className="btn btn-primary w-full auth-submit-btn">
            {isLoading ? tr('messages.processing') : tr('auth.login')}
          </button>
        </form>

        <div className="auth-footer-link" style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          {(() => {
            const email = 'qanatkenesov@gmail.com'
            const parts = t.v3.auth.adminProvisionedNote.split(email)
            if (parts.length !== 2) return t.v3.auth.adminProvisionedNote
            return (
              <>
                {parts[0]}
                <a href={`mailto:${email}`} className="auth-link">
                  {email}
                </a>
                {parts[1]}
              </>
            )
          })()}
        </div>

        <p className="auth-security-note">{t.v3.auth.securityFooter}</p>
      </div>
    </div>
  )
}

export default LoginPage
