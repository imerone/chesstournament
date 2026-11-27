// ============================================================================
// BRANDING TEMPLATES MODULE — Narxoz University vs Curius Application
// ============================================================================
// Controls document & display presentation (logos, titles, palette) without
// altering tournament logic, pairings, scoring, or participant data.
// ============================================================================

import type { BrandingTemplate, Tournament, TournamentInput } from '../types'
import { getTranslationsForLanguage, type Language } from '../i18n'

export interface BrandingConfig {
  id: BrandingTemplate
  logoPath: string
  brandTitle: string
  accentHex: string
  accentRgb: [number, number, number]
  badgeText: string
}

const logoCache = new Map<string, string>()

export function resolveBrandingTemplate(
  tournament?: Pick<Tournament | TournamentInput, 'brandingTemplate' | 'organization' | 'regulations'> | null
): BrandingTemplate {
  if (!tournament) return 'curius'
  if (tournament.brandingTemplate === 'narxoz' || tournament.brandingTemplate === 'curius') {
    return tournament.brandingTemplate
  }
  if (
    tournament.regulations?.presetId === 'presidents_cup_2026' ||
    (tournament.organization || '').toLowerCase().includes('narxoz')
  ) {
    return 'narxoz'
  }
  return 'curius'
}

export function getBrandingConfig(
  template: BrandingTemplate,
  lang: Language = 'en'
): BrandingConfig {
  const dict = getTranslationsForLanguage(lang)
  if (template === 'narxoz') {
    return {
      id: 'narxoz',
      logoPath: '/narxoz.png',
      brandTitle: dict.v3.pdf.universityHeader,
      accentHex: '#991b2e',
      accentRgb: [153, 27, 46],
      badgeText: dict.v3.wizard.narxozName,
    }
  }

  return {
    id: 'curius',
    logoPath: '/newlogo.png',
    brandTitle: 'CURIUS',
    accentHex: '#2563eb',
    accentRgb: [37, 99, 235],
    badgeText: dict.v3.wizard.curiusName,
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

/**
 * Loads `/narxoz.png` or `/newlogo.png` as a PNG Data URL when running in browser.
 * Safely returns null in non-DOM/Node environments unless injected explicitly.
 */
export async function loadBrandingLogoDataUrl(
  logoPath: string,
  overrideDataUrl?: string | null
): Promise<string | null> {
  if (overrideDataUrl) return overrideDataUrl
  if (logoCache.has(logoPath)) return logoCache.get(logoPath) || null
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null

  try {
    const res = await fetch(logoPath)
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    const base64 = `data:image/png;base64,${arrayBufferToBase64(buf)}`
    logoCache.set(logoPath, base64)
    return base64
  } catch {
    return null
  }
}
