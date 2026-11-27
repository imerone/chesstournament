// ============================================================================
// INTERNATIONALIZATION MODULE (Reactive, Zero-Reload, 100% Parity)
// ============================================================================

import { useSyncExternalStore } from 'react'
import { en } from './en'
import { kz } from './kz'
import { ru } from './ru'

export type Language = 'en' | 'kz' | 'ru'

const translations: Record<Language, typeof en> = {
  en,
  kz: kz as unknown as typeof en,
  ru: ru as unknown as typeof en,
}

let currentLanguage: Language = 'en'
const listeners = new Set<() => void>()

function notifyLanguageListeners() {
  listeners.forEach((cb) => {
    try {
      cb()
    } catch {
      // Ignore subscriber error
    }
  })
}

export function setLanguage(lang: Language): void {
  const normalized: Language = lang === 'en' || lang === 'kz' || lang === 'ru' ? lang : 'en'
  const changed = currentLanguage !== normalized
  currentLanguage = normalized
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('curius-language', normalized)
    } catch {
      // Ignore storage restriction
    }
  }
  if (changed) {
    notifyLanguageListeners()
  }
}

export function getLanguage(): Language {
  return currentLanguage
}

export function initLanguage(): Language {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('curius-language') as Language | null
      if (saved && (saved === 'en' || saved === 'kz' || saved === 'ru')) {
        currentLanguage = saved
        notifyLanguageListeners()
        return saved
      }
    } catch {
      // Ignore
    }
  }
  return currentLanguage
}

export function subscribeLanguage(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function t(key: string, langOverride?: Language): string {
  const lang = langOverride ?? currentLanguage
  const keys = key.split('.')
  let value: any = translations[lang]

  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = value[k]
    } else {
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

export function getTranslationsForLanguage(lang?: Language): typeof en {
  const resolved = lang && (lang === 'en' || lang === 'kz' || lang === 'ru') ? lang : currentLanguage
  return translations[resolved]
}

export function getCurrentTranslations(): typeof en {
  return translations[currentLanguage]
}

/**
 * React hook subscribing synchronously to language changes without page reloads.
 */
export function useTranslation() {
  const lang = useSyncExternalStore(subscribeLanguage, getLanguage, () => 'en' as Language)
  return {
    language: lang,
    t: translations[lang],
    tr: (key: string) => t(key, lang),
    setLanguage,
  }
}

export { ru as ruTranslations }
