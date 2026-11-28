import { Link } from 'react-router-dom'
import { ArrowLeft, Moon, ShieldAlert, Sun } from 'lucide-react'
import { useTranslation, type Language } from '../../i18n'
import { useWorkspaceStore } from '../../stores/workspaceStore'

const LANGUAGES: Array<{ code: Language; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'kz', label: 'KZ' },
  { code: 'ru', label: 'RU' },
]

export function RegisterPage() {
  const { t, language } = useTranslation()
  const theme = useWorkspaceStore((s) => s.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const setLanguage = useWorkspaceStore((s) => s.setLanguage)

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

      <div className="auth-card" data-testid="registration-disabled-card">
        <div className="auth-brand">
          <div className="auth-logo-wrap">
            <img src="/newlogo.png" alt="Curius" className="auth-logo-img" />
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px', color: 'var(--warning)' }}>
            <ShieldAlert size={28} />
          </div>
          <h1 className="auth-title">{t.v3.auth.registrationDisabledTitle}</h1>
          <p className="auth-subtitle">{t.v3.auth.registrationDisabledDesc}</p>
        </div>

        <Link
          to="/login"
          className="btn btn-primary w-full"
          style={{ justifyContent: 'center', marginTop: '8px' }}
          data-testid="back-to-login-link"
        >
          <ArrowLeft size={16} />
          <span>{t.v3.auth.backToSignIn}</span>
        </Link>

        <p className="auth-security-note">{t.v3.auth.securityFooter}</p>
      </div>
    </div>
  )
}

export default RegisterPage
