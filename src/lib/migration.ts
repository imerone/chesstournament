// ============================================================================
// DATA MIGRATION & BACKUP VALIDATION — Curius v3.0
// ============================================================================
// Pure functions for migrating v1/v2 workspace payloads to STORAGE_VERSION = 3,
// validating JSON workspace backups, and sanitizing text fields.
// ============================================================================

import type {
  AuditLogEntry,
  Participant,
  Player,
  Round,
  RoundStatus,
  Team,
  Tournament,
  TournamentPreset,
} from '../types'
import { PRESIDENTS_CUP_TIEBREAK_ORDER } from './presets'
import { ensureWorkspacePublicCodes } from './publicIds'

export const CURRENT_STORAGE_VERSION = 3

export interface PersistedWorkspacePayload {
  _version: number
  globalTeams: Team[]
  globalPlayers: Player[]
  globalParticipants: Participant[]
  savedTemplates: TournamentPreset[]
  auditLog: AuditLogEntry[]
  workspaces: Array<{ tournament: Tournament; isActive: boolean }>
  theme?: 'light' | 'dark'
  language?: 'en' | 'kz' | 'ru'
}

export interface MigrationReport {
  fromVersion: number
  toVersion: number
  migratedTournaments: number
  migratedParticipants: number
  warnings: string[]
}

function deriveRoundStatus(round: Round): RoundStatus {
  if (round.status) return round.status
  if (round.isLocked) return 'completed'
  const hasAnyResult = round.matches.some((m) =>
    m.games.some((g) => g.result !== null)
  )
  return hasAnyResult ? 'in_progress' : 'generated'
}

/**
 * Migrate any v1 or v2 persisted payload to v3 non-destructively.
 */
export function migrateWorkspacePayload(raw: any): {
  payload: PersistedWorkspacePayload
  report: MigrationReport
} {
  const fromVersion = typeof raw?._version === 'number' ? raw._version : 1
  const warnings: string[] = []
  const now = new Date().toISOString()

  const globalTeams: Team[] = Array.isArray(raw?.globalTeams) ? raw.globalTeams : []
  const globalPlayers: Player[] = Array.isArray(raw?.globalPlayers) ? raw.globalPlayers : []
  const existingParticipants: Participant[] = Array.isArray(raw?.globalParticipants)
    ? raw.globalParticipants
    : []

  const participantById = new Map<string, Participant>()
  for (const p of existingParticipants) {
    if (p && p.id) participantById.set(p.id, p)
  }

  let migratedParticipants = 0
  // Project v2 globalPlayers into globalParticipants if not already synced (keeps IDs intact)
  for (const player of globalPlayers) {
    if (!player || !player.id) continue
    if (!participantById.has(player.id)) {
      participantById.set(player.id, {
        id: player.id,
        fullName: player.name,
        gender: player.gender || 'unspecified',
        rating: player.rating,
        teamId: player.teamId,
        deskNumber: player.deskNumber,
        registeredAt: player.createdAt || now,
        registrationSource: 'manual',
        registrationStatus: 'registered',
        eligibilityStatus: 'verified',
        checkedIn: true,
        createdAt: player.createdAt || now,
        updatedAt: now,
      })
      migratedParticipants++
    }
  }

  const rawWorkspaces = Array.isArray(raw?.workspaces) ? raw.workspaces : []
  let migratedTournaments = 0

  const workspaces = rawWorkspaces
    .filter((ws: any) => ws && ws.tournament && typeof ws.tournament.id === 'string')
    .map((ws: any) => {
      const tour = ws.tournament as Tournament
      const inferredBranding =
        tour.brandingTemplate ||
        (tour.regulations?.presetId === 'presidents_cup_2026' ||
        (tour.organization || '').toLowerCase().includes('narxoz')
          ? 'narxoz'
          : 'curius')
      const nextTournament: Tournament = {
        ...tour,
        tournamentType: tour.tournamentType || 'team',
        brandingTemplate: inferredBranding,
        status: tour.status || (tour.rounds?.length > 0 ? 'running' : 'draft'),
        participantIds: Array.isArray(tour.participantIds) ? tour.participantIds : [],
        teamIds: Array.isArray(tour.teamIds) ? tour.teamIds : [],
        rounds: Array.isArray(tour.rounds)
          ? tour.rounds.map((r) => ({
              ...r,
              status: deriveRoundStatus(r),
              matches: Array.isArray(r.matches) ? r.matches : [],
            }))
          : [],
      }

      if (nextTournament.format === 'swiss' && nextTournament.swiss) {
        nextTournament.swiss = {
          ...nextTournament.swiss,
          maxConsecutiveSameColor: nextTournament.swiss.maxConsecutiveSameColor ?? 2,
          unplayedBuchholzMode: nextTournament.swiss.unplayedBuchholzMode ?? 'fide_virtual',
          tiebreakOrder: nextTournament.swiss.tiebreakOrder?.length
            ? nextTournament.swiss.tiebreakOrder
            : [...PRESIDENTS_CUP_TIEBREAK_ORDER],
        }
      }

      if (fromVersion < CURRENT_STORAGE_VERSION) {
        migratedTournaments++
      }

      return {
        tournament: nextTournament,
        isActive: Boolean(ws.isActive ?? true),
      }
    })

  const coded = ensureWorkspacePublicCodes({
    workspaces,
    globalParticipants: Array.from(participantById.values()),
    globalPlayers,
    globalTeams,
  })

  const payload: PersistedWorkspacePayload = {
    _version: CURRENT_STORAGE_VERSION,
    globalTeams: coded.globalTeams,
    globalPlayers: coded.globalPlayers,
    globalParticipants: coded.globalParticipants,
    savedTemplates: Array.isArray(raw?.savedTemplates) ? raw.savedTemplates : [],
    auditLog: Array.isArray(raw?.auditLog) ? raw.auditLog : [],
    workspaces: coded.workspaces,
    theme: raw?.theme === 'light' || raw?.theme === 'dark' ? raw.theme : 'dark',
    language:
      raw?.language === 'en' || raw?.language === 'kz' || raw?.language === 'ru'
        ? raw.language
        : 'en',
  }

  return {
    payload,
    report: {
      fromVersion,
      toVersion: CURRENT_STORAGE_VERSION,
      migratedTournaments,
      migratedParticipants,
      warnings,
    },
  }
}

/**
 * Strip HTML control sequences / script tags from imported strings to prevent XSS.
 */
export function sanitizeText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
}

/**
 * Validate an external workspace JSON backup before restoring it into store state.
 */
export function validateWorkspaceImport(raw: unknown): {
  valid: boolean
  errors: string[]
  payload?: PersistedWorkspacePayload
} {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Backup payload must be a JSON object.'] }
  }

  const obj = raw as Record<string, unknown>

  // Support both direct workspace dump and wrapped { exportVersion, data } envelope
  const candidate =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : obj

  const hasKnownArrays =
    Array.isArray(candidate.workspaces) ||
    Array.isArray(candidate.globalTeams) ||
    Array.isArray(candidate.globalParticipants) ||
    Array.isArray(candidate.globalPlayers)

  if (!hasKnownArrays) {
    return {
      valid: false,
      errors: [
        'Unrecognized backup structure: missing workspaces, globalTeams, or globalParticipants arrays.',
      ],
    }
  }

  if (Array.isArray(candidate.workspaces)) {
    for (let i = 0; i < candidate.workspaces.length; i++) {
      const ws = candidate.workspaces[i] as any
      if (!ws?.tournament?.id || !ws?.tournament?.name) {
        errors.push(`Workspace entry at index ${i} is missing tournament id or name.`)
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors }
  }

  const { payload } = migrateWorkspacePayload(candidate)

  // Sanitize participant strings
  payload.globalParticipants = payload.globalParticipants.map((p) => ({
    ...p,
    fullName: sanitizeText(p.fullName),
    studentId: p.studentId ? sanitizeText(p.studentId) : undefined,
    university: p.university ? sanitizeText(p.university) : undefined,
    faculty: p.faculty ? sanitizeText(p.faculty) : undefined,
    fideId: p.fideId ? sanitizeText(p.fideId) : undefined,
    email: p.email ? sanitizeText(p.email) : undefined,
    phone: p.phone ? sanitizeText(p.phone) : undefined,
  }))

  return { valid: true, errors: [], payload }
}
