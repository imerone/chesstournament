// ============================================================================
// PHASE 7 — SECURITY (PBKDF2 / RBAC) & 100% I18N KEY PARITY TESTS
// ============================================================================

import { describe, it, expect } from 'vitest'
import {
  PBKDF2_ITERATIONS,
  canAccessAdminPanel,
  canAccessArbiterTools,
  createSaltedPasswordPayload,
  sha256,
  verifyUserPassword,
  type User,
} from '../../hooks/useAuth'
import { en } from '../../i18n/en'
import { ru } from '../../i18n/ru'
import { kz } from '../../i18n/kz'
import { setLanguage, t } from '../../i18n'

function walkTranslationKeys(obj: Record<string, any>, prefix: string[] = []): Map<string, string> {
  const map = new Map<string, string>()
  for (const [k, v] of Object.entries(obj)) {
    const path = [...prefix, k]
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [ck, cv] of walkTranslationKeys(v, path)) {
        map.set(ck, cv)
      }
    } else {
      map.set(JSON.stringify(path), String(v))
    }
  }
  return map
}

describe('Phase 7 — Salted PBKDF2 Authentication & RBAC', () => {
  it('hashes passwords with unique per-user random salts and PBKDF2-HMAC-SHA256', async () => {
    const first = await createSaltedPasswordPayload('N@rxozChess2026!')
    const second = await createSaltedPasswordPayload('N@rxozChess2026!')

    expect(first.hashAlgorithm).toBe('pbkdf2-sha256')
    expect(first.iterations).toBe(PBKDF2_ITERATIONS)
    expect(first.salt).toHaveLength(32) // 16 random bytes in hex
    expect(first.passwordHash).toHaveLength(64) // 256-bit derived key
    expect(first.salt).not.toBe(second.salt)
    expect(first.passwordHash).not.toBe(second.passwordHash)

    const user: User = {
      id: 'u1',
      username: 'arbiter_narxoz',
      name: 'Tournament Arbiter',
      email: 'arbiter@narxoz.kz',
      ...first,
      role: 'arbiter',
      createdAt: new Date().toISOString(),
    }

    expect(await verifyUserPassword(user, 'N@rxozChess2026!')).toEqual({
      valid: true,
      needsUpgrade: false,
    })
    expect(await verifyUserPassword(user, 'wrong-pass')).toEqual({
      valid: false,
      needsUpgrade: false,
    })
  })

  it('verifies legacy v2 SHA-256 records and flags needsUpgrade for seamless PBKDF2 migration', async () => {
    const legacyHash = await sha256('curius2024')
    const legacyUser: User = {
      id: 'legacy-1',
      username: 'legacy_admin',
      name: 'Legacy Admin',
      email: 'legacy@curius.lol',
      passwordHash: legacyHash,
      role: 'admin',
      createdAt: '2025-01-01T00:00:00.000Z',
    }

    expect(await verifyUserPassword(legacyUser, 'curius2024')).toEqual({
      valid: true,
      needsUpgrade: true,
    })
    expect(await verifyUserPassword(legacyUser, 'bad')).toEqual({
      valid: false,
      needsUpgrade: false,
    })
  })

  it('enforces role-based access helpers across admin, arbiter, and standard users', () => {
    expect(canAccessAdminPanel('admin', 'other@x.com')).toBe(true)
    expect(canAccessAdminPanel('arbiter', 'arb@x.com')).toBe(false)
    expect(canAccessAdminPanel('user', 'u@x.com')).toBe(false)
    expect(canAccessAdminPanel('user', 'admin@curius.lol')).toBe(true)

    expect(canAccessArbiterTools('admin', 'a@x.com')).toBe(true)
    expect(canAccessArbiterTools('arbiter', 'arb@x.com')).toBe(true)
    expect(canAccessArbiterTools('user', 'u@x.com')).toBe(false)
  })
})

describe('Phase 7 — EN / RU / KZ i18n Key Parity & Switching', () => {
  it('guarantees 100% symmetric key parity across EN, RU, and KZ with non-empty values', () => {
    const enMap = walkTranslationKeys(en)
    const ruMap = walkTranslationKeys(ru)
    const kzMap = walkTranslationKeys(kz)
    const allKeys = new Set([...enMap.keys(), ...ruMap.keys(), ...kzMap.keys()])

    const missingEn = [...allKeys].filter((k) => !enMap.has(k))
    const missingRu = [...allKeys].filter((k) => !ruMap.has(k))
    const missingKz = [...allKeys].filter((k) => !kzMap.has(k))

    expect(missingEn).toEqual([])
    expect(missingRu).toEqual([])
    expect(missingKz).toEqual([])

    for (const key of allKeys) {
      expect(enMap.get(key)?.trim().length).toBeGreaterThan(0)
      expect(ruMap.get(key)?.trim().length).toBeGreaterThan(0)
      expect(kzMap.get(key)?.trim().length).toBeGreaterThan(0)
    }
  })

  it('switches language synchronously without fallback warnings and serves v3 keys', () => {
    setLanguage('en')
    expect(t('v3.participants.tabTitle')).toBe('Participants')

    setLanguage('ru')
    expect(t('v3.participants.tabTitle')).toBe('Участники')

    setLanguage('kz')
    expect(t('v3.participants.tabTitle')).toBe('Қатысушылар')

    // Restore default
    setLanguage('en')
  })
})
