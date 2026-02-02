import { Languages } from 'lucide-react'
import { useAppStore } from '../../stores/appStore'
import { type Language } from '../../i18n'

export default function LanguageSelector() {
  const language = useAppStore((state) => state.language)
  const setLanguage = useAppStore((state) => state.setLanguage)

  const languages: { code: Language; label: string }[] = [
    { code: 'en', label: 'English' },
    { code: 'kz', label: 'Қазақша' },
    { code: 'ru', label: 'Русский' },
  ]

  return (
    <div className="language-selector">
      <select
        value={language}
        onChange={(e) => {
          const newLang = e.target.value as Language
          setLanguage(newLang)
          // Force re-render by triggering a state update
          window.location.reload()
        }}
        className="language-select"
      >
        {languages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
      <Languages size={18} />
    </div>
  )
}
