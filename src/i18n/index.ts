// ============================================================================
// INTERNATIONALIZATION MODULE
// ============================================================================

import { en } from './en'
import { kz } from './kz'
import { ru } from './ru'

export type Language = 'en' | 'kz' | 'ru'

const translations: Record<Language, any> = {
  en,
  kz,
  ru,
}

let currentLanguage: Language = 'en'

export function setLanguage(lang: Language): void {
  currentLanguage = lang
  // Save to localStorage
  if (typeof window !== 'undefined') {
    localStorage.setItem('narxoz-chess-language', lang)
  }
}

export function getLanguage(): Language {
  return currentLanguage
}

export function initLanguage(): Language {
  // Load from localStorage or default to English
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('narxoz-chess-language') as Language | null
    if (saved && (saved === 'en' || saved === 'kz' || saved === 'ru')) {
      currentLanguage = saved
      return saved
    }
  }
  return 'en'
}

export function t(key: string): string {
  const keys = key.split('.')
  let value: any = translations[currentLanguage]
  
  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = value[k]
    } else {
      console.warn(`Translation not found: ${key} for language ${currentLanguage}`)
      // Fallback to English
      value = translations.en
      for (const fallbackKey of keys) {
        if (value && typeof value === 'object' && fallbackKey in value) {
          value = value[fallbackKey]
        } else {
          return key
        }
      }
      return typeof value === 'string' ? value : key
    }
  }
  
  return typeof value === 'string' ? value : key
}

export function getCurrentTranslations(): any {
  return translations[currentLanguage]
}

// Export language-specific modules for PDF generation (always Russian)
export { ru as ruTranslations }
