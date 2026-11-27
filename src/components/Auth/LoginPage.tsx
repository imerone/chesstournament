import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, Mail, Moon, Sun } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation, type Language } from '../../i18n'
import { useWorkspaceStore } from '../../stores/workspaceStore'

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'kz', label: 'KZ' },
  { code: 'ru', label: 'RU' },
]

export function LoginPage() {
  const { login, currentUser } = useAuth()
  const navigate = useNavigate()
  const { t, tr, language } = useTranslation()
  const theme = useWorkspaceStore((s) => s.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const setLanguage = useWorkspaceStore((s) => s.setLanguage)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  React.useEffect(() => {
    if (currentUser) {
      navigate('/')
    }
  }, [currentUser, navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) return

    setError(null)
    setIsLoading(true)

    try {
      const res = await login(email, password)
      if (res.success) {
        navigate('/')
      } else {
        setError(tr('auth.invalidCredentials'))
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
          {error && (
            <div className="auth-error-banner" role="alert">
              {error}
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="login-email" className="form-label">
              {tr('auth.email')}
            </label>
            <div className="auth-input-wrap">
              <Mail size={15} className="auth-input-icon" />
              <input
                id="login-email"
                type="email"
                required
                autoFocus
                className="form-input auth-input"
                placeholder={t.v3.auth.emailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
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
                type={showPassword ? 'text' : 'password'}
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

        <div className="auth-footer-link">
          {tr('auth.noAccount')}{' '}
          <Link to="/register" className="auth-link">
            {tr('auth.register')}
          </Link>
        </div>

        <p className="auth-security-note">{t.v3.auth.securityFooter}</p>
      </div>
    </div>
  )
}

export default LoginPage
