import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, Mail, Moon, Sun, User } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTranslation, type Language } from '../../i18n'
import { useWorkspaceStore } from '../../stores/workspaceStore'

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'kz', label: 'KZ' },
  { code: 'ru', label: 'RU' },
]

export function RegisterPage() {
  const { register, currentUser } = useAuth()
  const navigate = useNavigate()
  const { t, tr, language } = useTranslation()
  const theme = useWorkspaceStore((s) => s.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const setLanguage = useWorkspaceStore((s) => s.setLanguage)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const [nameError, setNameError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null)

  React.useEffect(() => {
    if (currentUser) {
      navigate('/')
    }
  }, [currentUser, navigate])

  const validateForm = () => {
    let valid = true

    if (!name.trim() || name.trim().length < 2) {
      setNameError(tr('validation.required'))
      valid = false
    } else {
      setNameError(null)
    }

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError(tr('validation.invalidFormat'))
      valid = false
    } else {
      setEmailError(null)
    }

    if (!password || password.length < 6) {
      setPasswordError(tr('validation.required'))
      valid = false
    } else {
      setPasswordError(null)
    }

    if (password !== confirmPassword) {
      setConfirmPasswordError(tr('auth.passwordsDoNotMatch'))
      valid = false
    } else {
      setConfirmPasswordError(null)
    }

    return valid
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!validateForm()) return

    setIsLoading(true)
    try {
      const res = await register(name, email, password)
      if (res.success) {
        sessionStorage.setItem('curius_toast', tr('auth.registerSuccess'))
        navigate('/')
      } else {
        setError(res.error ? tr(res.error) : tr('errors.unknownError'))
      }
    } catch {
      setError(tr('errors.unknownError'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-topbar">
        <div className="auth-lang-group" role="group" aria-label="Language selector">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => setLanguage(lang.code)}
              className={`btn btn-sm ${language === lang.code ? 'btn-primary' : 'btn-ghost'}`}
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
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          <span>{theme === 'light' ? t.v3.auth.darkMode : t.v3.auth.lightMode}</span>
        </button>
      </div>

      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo-wrap">
            <img src="/newlogo.png" alt="Curius" className="auth-logo-img" />
          </div>
          <h1 className="auth-title">{tr('auth.registerTitle')}</h1>
          <p className="auth-subtitle">{t.v3.auth.registerSubtitle}</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {error && (
            <div className="auth-error-banner" role="alert">
              {error}
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="reg-name" className="form-label">
              {tr('auth.name')}
            </label>
            <div className="auth-input-wrap">
              <User size={15} className="auth-input-icon" />
              <input
                id="reg-name"
                type="text"
                required
                className="form-input auth-input"
                placeholder={t.v3.auth.namePlaceholder}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            {nameError && <span className="auth-field-error">{nameError}</span>}
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="reg-email" className="form-label">
              {tr('auth.email')}
            </label>
            <div className="auth-input-wrap">
              <Mail size={15} className="auth-input-icon" />
              <input
                id="reg-email"
                type="email"
                required
                className="form-input auth-input"
                placeholder={t.v3.auth.emailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {emailError && <span className="auth-field-error">{emailError}</span>}
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="reg-password" className="form-label">
              {tr('auth.password')}
            </label>
            <div className="auth-input-wrap">
              <Lock size={15} className="auth-input-icon" />
              <input
                id="reg-password"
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
            {passwordError && <span className="auth-field-error">{passwordError}</span>}
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor="reg-confirm" className="form-label">
              {tr('auth.confirmPassword')}
            </label>
            <div className="auth-input-wrap">
              <Lock size={15} className="auth-input-icon" />
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                className="form-input auth-input"
                placeholder={t.v3.auth.passwordPlaceholder}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            {confirmPasswordError && <span className="auth-field-error">{confirmPasswordError}</span>}
          </div>

          <button type="submit" disabled={isLoading} className="btn btn-primary w-full auth-submit-btn">
            {isLoading ? tr('messages.processing') : tr('auth.register')}
          </button>
        </form>

        <div className="auth-footer-link">
          {tr('auth.haveAccount')}{' '}
          <Link to="/login" className="auth-link">
            {tr('auth.login')}
          </Link>
        </div>

        <p className="auth-security-note">{t.v3.auth.securityFooter}</p>
      </div>
    </div>
  )
}

export default RegisterPage
