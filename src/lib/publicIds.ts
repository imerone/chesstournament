import type { Participant, Player, Team, Tournament } from '../types'

// Unambiguous Crockford-like 32-char uppercase alphabet (omits 0, O, 1, I, L)
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const BASE = ALPHABET.length

export function normalizePublicCode(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return ''
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16)
}

export function isValidPublicCode(raw: string | null | undefined): boolean {
  const norm = normalizePublicCode(raw)
  return norm.length >= 4 && norm.length <= 16
}

/**
 * Generates a cryptographically strong random short public identifier (e.g., ABC123),
 * guaranteed unique against `existingCodes`.
 */
export function generateUniquePublicCode(existingCodes: Set<string>, length = 6): string {
  const bytes = new Uint8Array(length)
  for (let attempt = 0; attempt < 64; attempt++) {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(bytes)
    } else {
      for (let i = 0; i < length; i++) {
        bytes[i] = Math.floor(Math.random() * 256)
      }
    }
    let code = ''
    for (let i = 0; i < length; i++) {
      code += ALPHABET[bytes[i] % BASE]
    }
    if (!existingCodes.has(code)) {
      existingCodes.add(code)
      return code
    }
  }
  const fallback = `C${Date.now().toString(36).toUpperCase().slice(-5)}`
  existingCodes.add(fallback)
  return fallback
}

/**
 * Deterministically derives a collision-free public short code from an existing UUID
 * so legacy pre-existing records stabilize cleanly across reloads without changing internal UUIDs.
 */
export function deriveDeterministicPublicCode(seedId: string, existingCodes: Set<string>, length = 6): string {
  for (let salt = 0; salt < 64; salt++) {
    const input = salt === 0 ? seedId : `${seedId}#${salt}`
    let h1 = 0x811c9dc5
    let h2 = 0x9e3779b9
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i)
      h1 ^= ch
      h1 = Math.imul(h1, 0x01000193)
      h2 = Math.imul(h2 ^ ch, 0x85ebca6b)
    }
    let val = BigInt(((h1 >>> 0) * 4294967296) + (h2 >>> 0))
    let code = ''
    for (let i = 0; i < length; i++) {
      const idx = Number(val % BigInt(BASE))
      code += ALPHABET[idx]
      val /= BigInt(BASE)
    }
    if (!existingCodes.has(code)) {
      existingCodes.add(code)
      return code
    }
  }
  return generateUniquePublicCode(existingCodes, length)
}

/**
 * Ensures every tournament, participant, player, and team has a unique short `publicCode`
 * while preserving all existing internal UUIDs (`id`) and relationships untouched.
 */
export function ensureWorkspacePublicCodes<
  W extends { tournament: Tournament; isActive: boolean },
>(data: {
  workspaces: W[]
  globalParticipants: Participant[]
  globalPlayers: Player[]
  globalTeams: Team[]
}): {
  workspaces: W[]
  globalParticipants: Participant[]
  globalPlayers: Player[]
  globalTeams: Team[]
  changed: boolean
} {
  let changed = false

  const tourCodes = new Set<string>()
  for (const ws of data.workspaces) {
    if (isValidPublicCode(ws.tournament.publicCode)) {
      tourCodes.add(normalizePublicCode(ws.tournament.publicCode))
    }
  }
  const workspaces = data.workspaces.map((ws) => {
    if (isValidPublicCode(ws.tournament.publicCode)) {
      const norm = normalizePublicCode(ws.tournament.publicCode)
      if (norm === ws.tournament.publicCode) return ws
      changed = true
      return { ...ws, tournament: { ...ws.tournament, publicCode: norm } }
    }
    changed = true
    const publicCode = deriveDeterministicPublicCode(ws.tournament.id, tourCodes, 6)
    return { ...ws, tournament: { ...ws.tournament, publicCode } }
  })

  const entityCodes = new Set<string>()
  for (const p of data.globalParticipants) {
    if (isValidPublicCode(p.publicCode)) entityCodes.add(normalizePublicCode(p.publicCode))
  }
  for (const pl of data.globalPlayers) {
    if (isValidPublicCode(pl.publicCode)) entityCodes.add(normalizePublicCode(pl.publicCode))
  }
  for (const tm of data.globalTeams) {
    if (isValidPublicCode(tm.publicCode)) entityCodes.add(normalizePublicCode(tm.publicCode))
  }

  const globalParticipants = data.globalParticipants.map((p) => {
    if (isValidPublicCode(p.publicCode)) return p
    changed = true
    return { ...p, publicCode: deriveDeterministicPublicCode(p.id, entityCodes, 6) }
  })

  const globalPlayers = data.globalPlayers.map((pl) => {
    if (isValidPublicCode(pl.publicCode)) return pl
    changed = true
    return { ...pl, publicCode: deriveDeterministicPublicCode(pl.id, entityCodes, 6) }
  })

  const globalTeams = data.globalTeams.map((tm) => {
    if (isValidPublicCode(tm.publicCode)) return tm
    changed = true
    return { ...tm, publicCode: deriveDeterministicPublicCode(tm.id, entityCodes, 6) }
  })

  return { workspaces, globalParticipants, globalPlayers, globalTeams, changed }
}
