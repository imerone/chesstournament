// ============================================================================
// WORKSPACE STORE — Tournament Workspaces (Multi-Runtime, Curius v3.0)
// ============================================================================
// Supports both Team and Individual tournaments with isolated workspaces,
// v2 -> v3 non-destructive migration, participant registration registry,
// custom tournament templates, audit logs, and recovery snapshots.
// ============================================================================

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type {
  AuditLogEntry,
  DrawingOfLotsDecision,
  EligibilityStatus,
  GameResult,
  Participant,
  ParticipantInput,
  Player,
  PlayerInput,
  Round,
  RoundStatus,
  Team,
  TeamInput,
  Tournament,
  TournamentInput,
  TournamentPreset,
  TournamentStatus,
} from '../types'
import { generateRounds } from '../lib/roundRobin'
import { generateNextSwissRound, getDefaultSwissConfig } from '../lib/swiss'
import {
  generateIndividualKnockoutRounds,
  generateIndividualRoundRobinRounds,
  generateNextIndividualSwissRound,
} from '../lib/individualSwiss'
import {
  generateDoubleElimBracket,
  generateSingleElimBracket,
  getDefaultKnockoutConfig,
  resolveBracketAdvancement,
} from '../lib/knockout'
import { createCustomRounds } from '../lib/custom'
import { getBlackPoints, getWhitePoints, isResolvedResult } from '../lib/standings'
import {
  CURRENT_STORAGE_VERSION,
  migrateWorkspacePayload,
  sanitizeText,
  validateWorkspaceImport,
} from '../lib/migration'
import { initLanguage, setLanguage as setI18nLanguage, type Language } from '../i18n'
import { ensureWorkspacePublicCodes } from '../lib/publicIds'
import { buildPublicSpectatorRoster, publishPublicTournament } from '../lib/spectatorDisplay'

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================

const STORAGE_KEY = 'curius-workspace-state'
const BACKUP_PRE_V3_KEY = 'curius-backup-v2-pre-migration'
const SNAPSHOTS_KEY = 'curius-recovery-snapshots'
const LEGACY_MIGRATED_FLAG = 'curius-workspace-migrated-v4'
const DIRTY_KEY = 'curius-ws-dirty'
const MAX_RECOVERY_SNAPSHOTS = 10

function scopedKey(base: string, userId: string): string {
  return `${base}:${userId}`
}

export interface RecoverySnapshot {
  id: string
  label: string
  createdAt: string
  payloadJson: string
}

interface TournamentWorkspace {
  tournament: Tournament
  isActive: boolean
}

interface WorkspaceState {
  // Global entities (exist outside tournaments)
  globalTeams: Team[]
  globalPlayers: Player[]
  globalParticipants: Participant[]
  savedTemplates: TournamentPreset[]
  auditLog: AuditLogEntry[]

  // Tournament workspaces (can have multiple active)
  workspaces: TournamentWorkspace[]
  activeWorkspaceId: string | null

  // UI State
  theme: 'light' | 'dark'
  language: Language
  sidebarCollapsed: boolean

  // Owner & Initialization
  ownerUserId: string | null
  ownerName: string | null
  ownerRole: string | null
  isInitialized: boolean

  // Warnings (ephemeral, not persisted)
  warnings: string[]
}

export interface WorkspaceOwnerUser {
  id: string
  username?: string
  name: string
  role: string
}

export interface AuditActor {
  userId: string
  userName: string
  userRole: string
}

interface WorkspaceStore extends WorkspaceState {
  // Initialization & Multi-Tenant Session Isolation
  initialize: () => Promise<void>
  initializeForUser: (user: WorkspaceOwnerUser) => Promise<void>
  reloadFromScopedCache: () => void
  clearUserSessionData: () => Promise<void>

  // Audit & Recovery
  appendAuditLog: (
    entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'userId' | 'userName' | 'userRole'>,
    actor?: AuditActor
  ) => void
  createRecoverySnapshot: (label: string) => void
  getRecoverySnapshots: () => RecoverySnapshot[]
  restoreRecoverySnapshot: (snapshotId: string) => boolean
  exportWorkspaceJson: () => string
  importWorkspaceJson: (jsonText: string, actor?: AuditActor) => { success: boolean; errors: string[] }

  // Global Team Actions (v2 preserved)
  addTeam: (data: TeamInput) => string
  updateTeam: (id: string, data: Partial<TeamInput>) => void
  deleteTeam: (id: string) => void

  // Global Player Actions (v2 preserved)
  addPlayer: (data: PlayerInput) => void
  updatePlayer: (id: string, data: Partial<PlayerInput>) => void
  deletePlayer: (id: string) => void

  // Global Participant Actions (v3 Registration & Database)
  addParticipant: (
    data: ParticipantInput,
    options?: { tournamentId?: string; actor?: AuditActor; reason?: string }
  ) => string
  importParticipants: (
    rows: ParticipantInput[],
    options?: { tournamentId?: string; actor?: AuditActor; sourceLabel?: string }
  ) => { addedIds: string[]; updatedIds: string[] }
  updateParticipant: (
    id: string,
    data: Partial<Participant>,
    options?: { actor?: AuditActor; reason?: string }
  ) => void
  withdrawParticipant: (
    id: string,
    options?: { tournamentId?: string; roundNumber?: number; reason?: string; actor?: AuditActor }
  ) => void
  reinstateParticipant: (id: string, options?: { actor?: AuditActor; reason?: string }) => void
  deleteParticipant: (id: string, options?: { actor?: AuditActor; reason?: string }) => void
  checkInParticipant: (id: string, checkedIn: boolean, actor?: AuditActor) => void
  bulkCheckIn: (ids: string[], checkedIn: boolean, actor?: AuditActor) => void
  verifyParticipantEligibility: (
    id: string,
    status: EligibilityStatus,
    note?: string,
    actor?: AuditActor
  ) => void
  assignParticipantsToTournament: (tournamentId: string, participantIds: string[], actor?: AuditActor) => void
  addParticipantsToTournament: (tournamentId: string, participantIdsToAdd: string[], actor?: AuditActor) => void
  removeParticipantFromTournament: (tournamentId: string, participantId: string, actor?: AuditActor) => void
  assignParticipantToTeam: (participantId: string, teamId: string, deskNumber: number) => void
  addTeamsToTournament: (tournamentId: string, teamIdsToAdd: string[], actor?: AuditActor) => void
  removeTeamFromTournament: (tournamentId: string, teamId: string, actor?: AuditActor) => void

  // Templates
  saveTemplate: (preset: Omit<TournamentPreset, 'id' | 'isBuiltIn'>) => string
  deleteTemplate: (id: string) => void

  // Workspace Management
  createWorkspace: (data: TournamentInput, actor?: AuditActor) => string
  enterWorkspace: (tournamentId: string) => void
  exitWorkspace: () => void
  closeWorkspace: (tournamentId: string, actor?: AuditActor) => void
  updateWorkspaceTournament: (
    tournamentId: string,
    data: Partial<TournamentInput | Tournament>,
    options?: { allowWhenRunning?: boolean; actor?: AuditActor; reason?: string }
  ) => void

  // Tournament Actions (within active workspace)
  generateRounds: () => void
  generateNextSwissRound: () => { success: boolean; warnings?: string[]; error?: string }
  generateNextIndividualRound: (options?: {
    allowIncompletePreviousRound?: boolean
    allowForcedRematch?: boolean
    actor?: AuditActor
  }) => { success: boolean; warnings?: string[]; error?: string }
  generateIndividualNonSwissRounds: (actor?: AuditActor) => { success: boolean; error?: string }
  setRoundStatus: (
    roundId: string,
    status: RoundStatus,
    options?: { actor?: AuditActor; reason?: string }
  ) => void
  publishRound: (roundId: string, actor?: AuditActor) => void
  cancelUnpublishedRound: (roundId: string, actor?: AuditActor) => boolean
  rollbackLastRound: (reason: string, actor?: AuditActor) => boolean
  overridePairing: (
    roundId: string,
    matchIndex: number,
    whiteParticipantId: string,
    blackParticipantId: string | null,
    reason: string,
    actor?: AuditActor
  ) => void
  importRoundPairings: (round: Round, actor?: AuditActor) => void
  recordDrawingOfLots: (
    tournamentId: string,
    decision: Omit<DrawingOfLotsDecision, 'id' | 'recordedAt'>,
    actor?: AuditActor
  ) => void
  clearRounds: (actor?: AuditActor) => void
  setCurrentRound: (index: number) => void
  setLiveRound: (index: number) => void
  nextRound: () => void
  previousRound: () => void
  enterResult: (
    gameId: string,
    result: GameResult | null,
    options?: { actor?: AuditActor; note?: string; reason?: string; verified?: boolean }
  ) => void
  verifyGameResult: (gameId: string, verified: boolean, actor?: AuditActor) => void
  bulkVerifyRoundResults: (roundId: string, actor?: AuditActor) => void
  lockRound: (roundId: string, actor?: AuditActor) => void
  unlockRound: (roundId: string, actor?: AuditActor, reason?: string) => void
  setTournamentStatus: (
    tournamentId: string,
    status: TournamentStatus,
    options?: { actor?: AuditActor; reason?: string }
  ) => boolean

  // Warnings
  addWarning: (message: string) => void
  clearWarnings: () => void

  // UI Actions
  setTheme: (theme: 'light' | 'dark') => void
  toggleTheme: () => void
  setLanguage: (language: Language) => void
  toggleSidebar: () => void

  // Helpers
  getActiveWorkspace: () => TournamentWorkspace | null
  getActiveTournament: () => Tournament | null
  getWorkspaceTeams: (tournamentId: string) => Team[]
  getWorkspacePlayers: (tournamentId: string) => Player[]
  getWorkspaceParticipants: (tournamentId: string) => Participant[]
  isInTournamentContext: () => boolean
  syncAllPublicTournaments: (options?: { force?: boolean }) => Promise<{ synced: number; failed: number; errors: string[] }>
}

// ============================================================================
// INITIAL STATE
// ============================================================================

const getInitialTheme = (): 'light' | 'dark' => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('curius-theme')
      if (saved === 'light' || saved === 'dark') return saved
    }
  } catch {
    // Ignore
  }
  return 'dark'
}

const getInitialLang = (): Language => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('curius-language')
      if (saved === 'en' || saved === 'kz' || saved === 'ru') return saved
    }
  } catch {
    // Ignore
  }
  return 'en'
}

const initialState: WorkspaceState = {
  globalTeams: [],
  globalPlayers: [],
  globalParticipants: [],
  savedTemplates: [],
  auditLog: [],
  workspaces: [],
  activeWorkspaceId: null,
  theme: getInitialTheme(),
  language: getInitialLang(),
  sidebarCollapsed: false,
  ownerUserId: null,
  ownerName: null,
  ownerRole: null,
  isInitialized: false,
  warnings: [],
}

function getCurrentSessionActor(): AuditActor {
  const st = useWorkspaceStore?.getState?.()
  if (st?.ownerUserId) {
    return {
      userId: st.ownerUserId,
      userName: st.ownerName || 'User',
      userRole: st.ownerRole || 'user',
    }
  }
  return { userId: 'system', userName: 'System', userRole: 'system' }
}

// ============================================================================
// STORE IMPLEMENTATION
// ============================================================================

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  ...initialState,

  // ===========================================================================
  // INITIALIZATION & MIGRATION
  // ===========================================================================

  initialize: async () => {
    try {
      const savedLang =
        typeof localStorage !== 'undefined'
          ? (localStorage.getItem('curius-language') as Language | null)
          : null
      const currentLang: Language =
        savedLang && (savedLang === 'en' || savedLang === 'kz' || savedLang === 'ru')
          ? savedLang
          : 'en'

      initLanguage()
      setI18nLanguage(currentLang)

      const savedSidebar =
        typeof localStorage !== 'undefined' ? localStorage.getItem('curius-sidebar') : null
      const savedTheme =
        typeof localStorage !== 'undefined' ? localStorage.getItem('curius-theme') : null

      const nextTheme = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : get().theme || 'dark'
      set({
        language: currentLang,
        theme: nextTheme,
        sidebarCollapsed: savedSidebar === '1',
        isInitialized: true,
      })

      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', get().theme)
      }
    } catch (error) {
      console.error('Init error:', error)
      set({ isInitialized: true })
    }
  },

  initializeForUser: async (user) => {
    const uid = user.id
    const currentLang = get().language
    const currentTheme = get().theme

    // Immediately clear any prior user's workspaces from memory before hydrating
    set({
      globalTeams: [],
      globalPlayers: [],
      globalParticipants: [],
      savedTemplates: [],
      auditLog: [],
      workspaces: [],
      activeWorkspaceId: null,
      ownerUserId: uid,
      ownerName: user.name,
      ownerRole: user.role,
      language: currentLang,
      theme: currentTheme,
    })

    let localLoaded = false
    let localHadMigratedData = false
    let localHasPendingSync = false
    if (typeof localStorage !== 'undefined') {
      const userStorageKey = scopedKey(STORAGE_KEY, uid)
      localHasPendingSync = localStorage.getItem(scopedKey(DIRTY_KEY, uid)) === '1'
      let saved = localStorage.getItem(userStorageKey)

      // One-time non-destructive migration ONLY for an admin upgrading from legacy localStorage
      if (!saved && user.role === 'admin' && !localStorage.getItem(LEGACY_MIGRATED_FLAG)) {
        const legacyRaw = localStorage.getItem(STORAGE_KEY)
        if (legacyRaw) {
          if (!localStorage.getItem(BACKUP_PRE_V3_KEY)) {
            localStorage.setItem(BACKUP_PRE_V3_KEY, legacyRaw)
          }
          saved = legacyRaw
          localStorage.setItem(userStorageKey, legacyRaw)
          localStorage.setItem(scopedKey(DIRTY_KEY, uid), '1')
          localStorage.setItem(LEGACY_MIGRATED_FLAG, '1')
          localHadMigratedData = true
          localHasPendingSync = true
        }
      }

      if (saved) {
        try {
          const parsed = JSON.parse(saved)
          const { payload } = migrateWorkspacePayload(parsed)
          const ownedWorkspaces = payload.workspaces
            .filter((ws) => !ws.tournament.ownerUserId || ws.tournament.ownerUserId === uid)
            .map((ws) => ({
              ...ws,
              tournament: { ...ws.tournament, ownerUserId: uid },
            }))
          const savedActive = localStorage.getItem(scopedKey('curius-active-workspace', uid))
          const validActive =
            savedActive && ownedWorkspaces.some((ws) => ws.tournament.id === savedActive)
              ? savedActive
              : null

          set({
            globalTeams: payload.globalTeams,
            globalPlayers: payload.globalPlayers,
            globalParticipants: payload.globalParticipants,
            savedTemplates: payload.savedTemplates,
            auditLog: payload.auditLog,
            workspaces: ownedWorkspaces,
            activeWorkspaceId: validActive,
            isInitialized: true,
          })
          localLoaded =
            ownedWorkspaces.length > 0 ||
            payload.globalParticipants.length > 0 ||
            payload.globalTeams.length > 0 ||
            payload.globalPlayers.length > 0 ||
            payload.savedTemplates.length > 0
        } catch (err) {
          console.error('Local workspace parse error:', err)
        }
      }
    }

    // Hydrate from backend /api/workspace (Supabase / Postgres / Upstash / local JSON)
    if (typeof fetch === 'function') {
      try {
        const res = await fetch('/api/workspace', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean
            workspace?: Record<string, unknown>
          }
          if (data?.ok && data.workspace && typeof data.workspace === 'object') {
            const { payload } = migrateWorkspacePayload(data.workspace)
            const serverHasData =
              payload.workspaces.length > 0 ||
              payload.globalParticipants.length > 0 ||
              payload.globalTeams.length > 0 ||
              payload.globalPlayers.length > 0 ||
              payload.savedTemplates.length > 0

            // Never clobber un-acked local mutations made right before navigation/reload
            if (localLoaded && (localHasPendingSync || localHadMigratedData)) {
              await pushWorkspaceToServer()
            } else if (serverHasData || !localLoaded) {
              const ownedWorkspaces = payload.workspaces
                .filter((ws) => !ws.tournament.ownerUserId || ws.tournament.ownerUserId === uid)
                .map((ws) => ({
                  ...ws,
                  tournament: { ...ws.tournament, ownerUserId: uid },
                }))
              const savedActive =
                typeof localStorage !== 'undefined'
                  ? localStorage.getItem(scopedKey('curius-active-workspace', uid))
                  : null
              const validActive =
                savedActive && ownedWorkspaces.some((ws) => ws.tournament.id === savedActive)
                  ? savedActive
                  : null

              set({
                globalTeams: payload.globalTeams,
                globalPlayers: payload.globalPlayers,
                globalParticipants: payload.globalParticipants,
                savedTemplates: payload.savedTemplates,
                auditLog: payload.auditLog,
                workspaces: ownedWorkspaces,
                activeWorkspaceId: validActive,
                isInitialized: true,
              })
              persistLocalWorkspaceCacheOnly(true)
            }
          }
        }
      } catch {
        // Offline / unit-test resilience: keep local scoped cache
      }
    }

    set({ isInitialized: true })
  },

  reloadFromScopedCache: () => {
    const uid = get().ownerUserId
    if (!uid || typeof localStorage === 'undefined') return
    try {
      const saved = localStorage.getItem(scopedKey(STORAGE_KEY, uid))
      if (!saved) return
      const parsed = JSON.parse(saved)
      const { payload } = migrateWorkspacePayload(parsed)
      const ownedWorkspaces = payload.workspaces
        .filter((ws) => !ws.tournament.ownerUserId || ws.tournament.ownerUserId === uid)
        .map((ws) => ({
          ...ws,
          tournament: { ...ws.tournament, ownerUserId: uid },
        }))
      const savedActive = localStorage.getItem(scopedKey('curius-active-workspace', uid))
      const validActive =
        savedActive && ownedWorkspaces.some((ws) => ws.tournament.id === savedActive) ? savedActive : null
      set({
        globalTeams: payload.globalTeams,
        globalPlayers: payload.globalPlayers,
        globalParticipants: payload.globalParticipants,
        savedTemplates: payload.savedTemplates,
        auditLog: payload.auditLog,
        workspaces: ownedWorkspaces,
        activeWorkspaceId: validActive,
      })
    } catch {
      // ignore malformed cache
    }
  },

  clearUserSessionData: async () => {
    if (serverSyncTimer) clearTimeout(serverSyncTimer)
    if (publicSyncTimer) clearTimeout(publicSyncTimer)
    lastSyncedRosterJsonByCode.clear()
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('curius-active-workspace')
    }
    set({
      globalTeams: [],
      globalPlayers: [],
      globalParticipants: [],
      savedTemplates: [],
      auditLog: [],
      workspaces: [],
      activeWorkspaceId: null,
      ownerUserId: null,
      ownerName: null,
      ownerRole: null,
      warnings: [],
      isInitialized: true,
    })
  },

  // ===========================================================================
  // AUDIT LOG & RECOVERY SNAPSHOTS
  // ===========================================================================

  appendAuditLog: (entry, actor) => {
    const resolvedActor = actor || getCurrentSessionActor()
    const logEntry: AuditLogEntry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      userId: resolvedActor.userId,
      userName: resolvedActor.userName,
      userRole: resolvedActor.userRole,
      ...entry,
    }
    set((state) => ({
      auditLog: [logEntry, ...state.auditLog].slice(0, 2000),
    }))
    saveState()
  },

  createRecoverySnapshot: (label) => {
    const uid = get().ownerUserId
    if (!uid || typeof localStorage === 'undefined') return
    try {
      const currentRaw = localStorage.getItem(scopedKey(STORAGE_KEY, uid))
      if (!currentRaw) return
      const snapKey = scopedKey(SNAPSHOTS_KEY, uid)
      const existingRaw = localStorage.getItem(snapKey)
      const list: RecoverySnapshot[] = existingRaw ? JSON.parse(existingRaw) : []
      const snapshot: RecoverySnapshot = {
        id: uuidv4(),
        label,
        createdAt: new Date().toISOString(),
        payloadJson: currentRaw,
      }
      const next = [snapshot, ...list].slice(0, MAX_RECOVERY_SNAPSHOTS)
      localStorage.setItem(snapKey, JSON.stringify(next))
    } catch (err) {
      console.warn('Could not store recovery snapshot:', err)
    }
  },

  getRecoverySnapshots: () => {
    const uid = get().ownerUserId
    if (!uid || typeof localStorage === 'undefined') return []
    try {
      const existingRaw = localStorage.getItem(scopedKey(SNAPSHOTS_KEY, uid))
      return existingRaw ? (JSON.parse(existingRaw) as RecoverySnapshot[]) : []
    } catch {
      return []
    }
  },

  restoreRecoverySnapshot: (snapshotId) => {
    const snapshots = get().getRecoverySnapshots()
    const target = snapshots.find((s) => s.id === snapshotId)
    if (!target) return false
    const result = get().importWorkspaceJson(target.payloadJson)
    return result.success
  },

  exportWorkspaceJson: () => {
    const state = get()
    return JSON.stringify(
      {
        exportVersion: '3.0',
        exportDate: new Date().toISOString(),
        data: {
          _version: CURRENT_STORAGE_VERSION,
          globalTeams: state.globalTeams,
          globalPlayers: state.globalPlayers,
          globalParticipants: state.globalParticipants,
          savedTemplates: state.savedTemplates,
          auditLog: state.auditLog,
          workspaces: state.workspaces,
          theme: state.theme,
          language: state.language,
        },
      },
      null,
      2
    )
  },

  importWorkspaceJson: (jsonText, actor) => {
    try {
      const parsed = JSON.parse(jsonText)
      const validation = validateWorkspaceImport(parsed)
      if (!validation.valid || !validation.payload) {
        return { success: false, errors: validation.errors }
      }

      get().createRecoverySnapshot('Auto-backup before JSON import')

      const p = validation.payload
      const uid = get().ownerUserId
      set({
        globalTeams: p.globalTeams,
        globalPlayers: p.globalPlayers,
        globalParticipants: p.globalParticipants,
        savedTemplates: p.savedTemplates,
        auditLog: p.auditLog,
        workspaces: uid
          ? p.workspaces.map((ws) => ({ ...ws, tournament: { ...ws.tournament, ownerUserId: uid } }))
          : p.workspaces,
        activeWorkspaceId: null,
      })
      saveState()
      get().appendAuditLog(
        {
          action: 'workspace_backup_imported',
          entityType: 'import_export',
          newValue: {
            tournamentsCount: p.workspaces.length,
            participantsCount: p.globalParticipants.length,
            teamsCount: p.globalTeams.length,
          },
        },
        actor
      )
      return { success: true, errors: [] }
    } catch (error) {
      return {
        success: false,
        errors: [error instanceof Error ? error.message : 'Invalid JSON file'],
      }
    }
  },

  // ===========================================================================
  // GLOBAL TEAMS (v2 preserved)
  // ===========================================================================

  addTeam: (data) => {
    const team: Team = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
    }
    set((state) => ({ globalTeams: [...state.globalTeams, team] }))
    saveState()
    return team.id
  },

  updateTeam: (id, data) => {
    set((state) => ({
      globalTeams: state.globalTeams.map((t) => (t.id === id ? { ...t, ...data } : t)),
    }))
    saveState()
  },

  deleteTeam: (id) => {
    set((state) => ({
      globalTeams: state.globalTeams.filter((t) => t.id !== id),
      globalPlayers: state.globalPlayers.filter((p) => p.teamId !== id),
      globalParticipants: state.globalParticipants.map((pt) =>
        pt.teamId === id ? { ...pt, teamId: undefined, deskNumber: undefined } : pt
      ),
      workspaces: state.workspaces.map((ws) => ({
        ...ws,
        tournament: {
          ...ws.tournament,
          teamIds: ws.tournament.teamIds.filter((tid) => tid !== id),
          rounds: ws.tournament.teamIds.includes(id) ? [] : ws.tournament.rounds,
        },
      })),
    }))
    saveState()
  },

  // ===========================================================================
  // GLOBAL PLAYERS (v2 preserved)
  // ===========================================================================

  addPlayer: (data) => {
    const id = uuidv4()
    const now = new Date().toISOString()
    const player: Player = {
      id,
      ...data,
      createdAt: now,
    }
    const participant: Participant = {
      id,
      fullName: data.name,
      gender: data.gender || 'unspecified',
      rating: data.rating,
      teamId: data.teamId,
      deskNumber: data.deskNumber,
      registeredAt: now,
      registrationSource: 'manual',
      registrationStatus: 'registered',
      eligibilityStatus: 'verified',
      checkedIn: true,
      createdAt: now,
      updatedAt: now,
    }
    set((state) => ({
      globalPlayers: [...state.globalPlayers, player],
      globalParticipants: [...state.globalParticipants, participant],
    }))
    saveState()
  },

  updatePlayer: (id, data) => {
    const now = new Date().toISOString()
    set((state) => ({
      globalPlayers: state.globalPlayers.map((p) => (p.id === id ? { ...p, ...data } : p)),
      globalParticipants: state.globalParticipants.map((pt) =>
        pt.id === id
          ? {
            ...pt,
            fullName: data.name ?? pt.fullName,
            teamId: data.teamId ?? pt.teamId,
            deskNumber: data.deskNumber ?? pt.deskNumber,
            rating: data.rating ?? pt.rating,
            gender: data.gender ?? pt.gender,
            updatedAt: now,
          }
          : pt
      ),
    }))
    saveState()
  },

  deletePlayer: (id) => {
    set((state) => ({
      globalPlayers: state.globalPlayers.filter((p) => p.id !== id),
      globalParticipants: state.globalParticipants.filter((pt) => pt.id !== id),
      workspaces: state.workspaces.map((ws) => ({
        ...ws,
        tournament: {
          ...ws.tournament,
          participantIds: (ws.tournament.participantIds || []).filter((pid) => pid !== id),
        },
      })),
    }))
    saveState()
  },

  // ===========================================================================
  // GLOBAL PARTICIPANTS (v3 Registration & Database)
  // ===========================================================================

  addParticipant: (data, options) => {
    const id = uuidv4()
    const now = new Date().toISOString()
    const participant: Participant = {
      ...data,
      id,
      fullName: sanitizeText(data.fullName),
      studentId: data.studentId ? sanitizeText(data.studentId) : undefined,
      university: data.university ? sanitizeText(data.university) : undefined,
      faculty: data.faculty ? sanitizeText(data.faculty) : undefined,
      fideId: data.fideId ? sanitizeText(data.fideId) : undefined,
      email: data.email ? sanitizeText(data.email) : undefined,
      phone: data.phone ? sanitizeText(data.phone) : undefined,
      registeredAt: data.registeredAt || now,
      createdAt: now,
      updatedAt: now,
    }

    set((state) => ({
      globalParticipants: [...state.globalParticipants, participant],
      workspaces: options?.tournamentId
        ? state.workspaces.map((ws) =>
          ws.tournament.id === options.tournamentId
            ? {
              ...ws,
              tournament: {
                ...ws.tournament,
                participantIds: Array.from(
                  new Set([...(ws.tournament.participantIds || []), id])
                ),
                updatedAt: now,
              },
            }
            : ws
        )
        : state.workspaces,
    }))
    saveState()

    get().appendAuditLog(
      {
        tournamentId: options?.tournamentId,
        action: data.lateRegistrationOverride
          ? 'participant_late_registration'
          : 'participant_registered',
        entityType: 'participant',
        entityId: id,
        newValue: {
          fullName: participant.fullName,
          gender: participant.gender,
          studentId: participant.studentId,
          academicYear: participant.academicYear,
        },
        reason: options?.reason,
      },
      options?.actor
    )

    return id
  },

  importParticipants: (rows, options) => {
    const now = new Date().toISOString()
    const addedIds: string[] = []
    const updatedIds: string[] = []
    const newParticipants: Participant[] = []

    for (const row of rows) {
      const id = uuidv4()
      addedIds.push(id)
      newParticipants.push({
        ...row,
        id,
        fullName: sanitizeText(row.fullName),
        studentId: row.studentId ? sanitizeText(row.studentId) : undefined,
        university: row.university ? sanitizeText(row.university) : undefined,
        faculty: row.faculty ? sanitizeText(row.faculty) : undefined,
        fideId: row.fideId ? sanitizeText(row.fideId) : undefined,
        email: row.email ? sanitizeText(row.email) : undefined,
        phone: row.phone ? sanitizeText(row.phone) : undefined,
        registeredAt: row.registeredAt || now,
        createdAt: now,
        updatedAt: now,
      })
    }

    set((state) => ({
      globalParticipants: [...state.globalParticipants, ...newParticipants],
      workspaces: options?.tournamentId
        ? state.workspaces.map((ws) =>
          ws.tournament.id === options.tournamentId
            ? {
              ...ws,
              tournament: {
                ...ws.tournament,
                participantIds: Array.from(
                  new Set([...(ws.tournament.participantIds || []), ...addedIds])
                ),
                updatedAt: now,
              },
            }
            : ws
        )
        : state.workspaces,
    }))
    saveState()

    get().appendAuditLog(
      {
        tournamentId: options?.tournamentId,
        action: 'participants_imported',
        entityType: 'import_export',
        newValue: { count: addedIds.length, source: options?.sourceLabel || 'import' },
      },
      options?.actor
    )

    return { addedIds, updatedIds }
  },

  updateParticipant: (id, data, options) => {
    const existing = get().globalParticipants.find((p) => p.id === id)
    if (!existing) return
    const now = new Date().toISOString()
    const updated: Participant = {
      ...existing,
      ...data,
      fullName: data.fullName !== undefined ? sanitizeText(data.fullName) : existing.fullName,
      updatedAt: now,
    }
    set((state) => ({
      globalParticipants: state.globalParticipants.map((p) => (p.id === id ? updated : p)),
      globalPlayers: state.globalPlayers.map((pl) =>
        pl.id === id
          ? {
            ...pl,
            name: updated.fullName,
            rating: updated.rating,
            gender: updated.gender,
            teamId: updated.teamId ?? pl.teamId,
            deskNumber: updated.deskNumber ?? pl.deskNumber,
          }
          : pl
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        action: 'participant_updated',
        entityType: 'participant',
        entityId: id,
        previousValue: { fullName: existing.fullName, gender: existing.gender, rating: existing.rating },
        newValue: { fullName: updated.fullName, gender: updated.gender, rating: updated.rating },
        reason: options?.reason,
      },
      options?.actor
    )
  },

  withdrawParticipant: (id, options) => {
    const existing = get().globalParticipants.find((p) => p.id === id)
    if (!existing) return
    const now = new Date().toISOString()
    set((state) => ({
      globalParticipants: state.globalParticipants.map((p) =>
        p.id === id
          ? {
            ...p,
            registrationStatus: 'withdrawn',
            withdrawnAt: now,
            withdrawnRound: options?.roundNumber,
            withdrawnReason: options?.reason,
            updatedAt: now,
          }
          : p
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: options?.tournamentId,
        action: 'participant_withdrawn',
        entityType: 'participant',
        entityId: id,
        previousValue: existing.registrationStatus,
        newValue: 'withdrawn',
        reason: options?.reason,
      },
      options?.actor
    )
  },

  reinstateParticipant: (id, options) => {
    const existing = get().globalParticipants.find((p) => p.id === id)
    if (!existing) return
    const now = new Date().toISOString()
    set((state) => ({
      globalParticipants: state.globalParticipants.map((p) =>
        p.id === id
          ? {
            ...p,
            registrationStatus: 'registered',
            withdrawnAt: undefined,
            withdrawnRound: undefined,
            withdrawnReason: undefined,
            updatedAt: now,
          }
          : p
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        action: 'participant_reinstated',
        entityType: 'participant',
        entityId: id,
        previousValue: existing.registrationStatus,
        newValue: 'registered',
        reason: options?.reason,
      },
      options?.actor
    )
  },

  deleteParticipant: (id, options) => {
    const existing = get().globalParticipants.find((p) => p.id === id)
    set((state) => ({
      globalParticipants: state.globalParticipants.filter((p) => p.id !== id),
      globalPlayers: state.globalPlayers.filter((p) => p.id !== id),
      workspaces: state.workspaces.map((ws) => ({
        ...ws,
        tournament: {
          ...ws.tournament,
          participantIds: (ws.tournament.participantIds || []).filter((pid) => pid !== id),
        },
      })),
    }))
    saveState()
    if (existing) {
      get().appendAuditLog(
        {
          action: 'participant_deleted',
          entityType: 'participant',
          entityId: id,
          previousValue: { fullName: existing.fullName, studentId: existing.studentId },
          reason: options?.reason,
        },
        options?.actor
      )
    }
  },

  checkInParticipant: (id, checkedIn, actor) => {
    const now = new Date().toISOString()
    set((state) => ({
      globalParticipants: state.globalParticipants.map((p) =>
        p.id === id
          ? {
            ...p,
            checkedIn,
            checkedInAt: checkedIn ? now : undefined,
            updatedAt: now,
          }
          : p
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        action: checkedIn ? 'participant_checked_in' : 'participant_check_in_reverted',
        entityType: 'participant',
        entityId: id,
        newValue: checkedIn,
      },
      actor
    )
  },

  bulkCheckIn: (ids, checkedIn, actor) => {
    const idSet = new Set(ids)
    const now = new Date().toISOString()
    set((state) => ({
      globalParticipants: state.globalParticipants.map((p) =>
        idSet.has(p.id)
          ? {
            ...p,
            checkedIn,
            checkedInAt: checkedIn ? now : undefined,
            updatedAt: now,
          }
          : p
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        action: 'participants_bulk_check_in',
        entityType: 'participant',
        newValue: { count: ids.length, checkedIn },
      },
      actor
    )
  },

  verifyParticipantEligibility: (id, status, note, actor) => {
    const existing = get().globalParticipants.find((p) => p.id === id)
    if (!existing) return
    const now = new Date().toISOString()
    set((state) => ({
      globalParticipants: state.globalParticipants.map((p) =>
        p.id === id
          ? {
            ...p,
            eligibilityStatus: status,
            eligibilityNote: note,
            updatedAt: now,
          }
          : p
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        action: 'participant_eligibility_updated',
        entityType: 'participant',
        entityId: id,
        previousValue: existing.eligibilityStatus,
        newValue: status,
        reason: note,
      },
      actor
    )
  },

  assignParticipantsToTournament: (tournamentId, participantIds, actor) => {
    const now = new Date().toISOString()
    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === tournamentId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              participantIds: Array.from(new Set(participantIds)),
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId,
        action: 'tournament_participants_updated',
        entityType: 'tournament',
        entityId: tournamentId,
        newValue: { count: participantIds.length },
      },
      actor
    )
  },

  addParticipantsToTournament: (tournamentId, participantIdsToAdd, actor) => {
    const wsTarget = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!wsTarget || participantIdsToAdd.length === 0) return
    const merged = Array.from(
      new Set([...(wsTarget.tournament.participantIds || []), ...participantIdsToAdd])
    )
    get().assignParticipantsToTournament(tournamentId, merged, actor)
  },

  removeParticipantFromTournament: (tournamentId, participantId, actor) => {
    const wsTarget = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!wsTarget) return
    const now = new Date().toISOString()
    const remaining = (wsTarget.tournament.participantIds || []).filter((pid) => pid !== participantId)
    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === tournamentId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              participantIds: remaining,
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId,
        action: 'tournament_participant_removed',
        entityType: 'tournament',
        entityId: tournamentId,
        previousValue: { participantId },
        newValue: { remainingCount: remaining.length },
      },
      actor
    )
  },

  assignParticipantToTeam: (participantId, teamId, deskNumber) => {
    const existingPt = get().globalParticipants.find((pt) => pt.id === participantId)
    if (!existingPt) {
      const existingPl = get().globalPlayers.find((pl) => pl.id === participantId)
      if (!existingPl) return
      get().updatePlayer(participantId, { teamId, deskNumber })
      return
    }
    const now = new Date().toISOString()
    set((state) => {
      const hasPlayer = state.globalPlayers.some((pl) => pl.id === participantId)
      const nextPlayers = hasPlayer
        ? state.globalPlayers.map((pl) =>
          pl.id === participantId ? { ...pl, teamId, deskNumber, name: existingPt.fullName } : pl
        )
        : [
          ...state.globalPlayers,
          {
            id: existingPt.id,
            teamId,
            name: existingPt.fullName,
            deskNumber,
            rating: existingPt.rating,
            gender: existingPt.gender,
            createdAt: existingPt.createdAt || now,
          },
        ]
      return {
        globalParticipants: state.globalParticipants.map((pt) =>
          pt.id === participantId ? { ...pt, teamId, deskNumber, updatedAt: now } : pt
        ),
        globalPlayers: nextPlayers,
      }
    })
    saveState()
  },

  addTeamsToTournament: (tournamentId, teamIdsToAdd, actor) => {
    const wsTarget = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!wsTarget || teamIdsToAdd.length === 0) return
    const now = new Date().toISOString()
    const merged = Array.from(new Set([...(wsTarget.tournament.teamIds || []), ...teamIdsToAdd]))
    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === tournamentId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              teamIds: merged,
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId,
        action: 'tournament_teams_updated',
        entityType: 'team',
        entityId: tournamentId,
        newValue: { count: merged.length },
      },
      actor
    )
  },

  removeTeamFromTournament: (tournamentId, teamId, actor) => {
    const wsTarget = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!wsTarget) return
    const now = new Date().toISOString()
    const remaining = (wsTarget.tournament.teamIds || []).filter((tid) => tid !== teamId)
    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === tournamentId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              teamIds: remaining,
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId,
        action: 'tournament_team_removed',
        entityType: 'team',
        entityId: teamId,
        newValue: { remainingCount: remaining.length },
      },
      actor
    )
  },

  // ===========================================================================
  // TEMPLATES
  // ===========================================================================

  saveTemplate: (preset) => {
    const id = uuidv4()
    const nextTemplate: TournamentPreset = {
      ...preset,
      id,
      isBuiltIn: false,
    }
    set((state) => ({
      savedTemplates: [...state.savedTemplates, nextTemplate],
    }))
    saveState()
    return id
  },

  deleteTemplate: (id) => {
    set((state) => ({
      savedTemplates: state.savedTemplates.filter((t) => t.id !== id),
    }))
    saveState()
  },

  // ===========================================================================
  // WORKSPACE MANAGEMENT
  // ===========================================================================

  createWorkspace: (data, actor) => {
    const now = new Date().toISOString()
    const format = data.format || 'round_robin'
    const tournamentType = data.tournamentType || 'team'
    const entityCount =
      tournamentType === 'individual'
        ? (data.participantIds?.length || 0)
        : data.teamIds.length

    const swiss =
      format === 'swiss'
        ? data.swiss || getDefaultSwissConfig(entityCount)
        : undefined
    const roundRobinConfig =
      format === 'round_robin'
        ? data.roundRobinConfig || { cycles: 1 as const }
        : undefined
    const knockoutConfig =
      format === 'knockout'
        ? data.knockoutConfig || getDefaultKnockoutConfig()
        : undefined
    const customConfig = format === 'custom' ? data.customConfig : undefined

    const ownerUserId = get().ownerUserId || undefined
    const tournament: Tournament = {
      id: uuidv4(),
      ownerUserId,
      name: data.name,
      description: data.description,
      venue: data.venue,
      arbiter: data.arbiter,
      organization: data.organization,
      date: data.date,
      tournamentType,
      brandingTemplate:
        data.brandingTemplate ||
        (data.regulations?.presetId === 'presidents_cup_2026' ||
          (data.organization || '').toLowerCase().includes('narxoz')
          ? 'narxoz'
          : 'curius'),
      format,
      status: 'draft',
      rankingMode: data.rankingMode,
      colorMode: data.colorMode,
      language: data.language,
      teamIds: data.teamIds || [],
      participantIds: data.participantIds || [],
      rounds: [],
      currentRoundIndex: 0,
      liveRoundIndex: 0,
      swiss,
      roundRobinConfig,
      knockoutConfig,
      customConfig,
      regulations: data.regulations,
      blackHandicapEnabled: data.blackHandicapEnabled,
      blackHandicapValue: data.blackHandicapValue,
      createdAt: now,
      updatedAt: now,
    }

    const workspace: TournamentWorkspace = {
      tournament,
      isActive: true,
    }

    set((state) => ({
      workspaces: [...state.workspaces, workspace],
      activeWorkspaceId: tournament.id,
    }))
    saveState()
    if (typeof localStorage !== 'undefined' && ownerUserId) {
      localStorage.setItem(scopedKey('curius-active-workspace', ownerUserId), tournament.id)
    }

    get().appendAuditLog(
      {
        tournamentId: tournament.id,
        action: 'tournament_created',
        entityType: 'tournament',
        entityId: tournament.id,
        newValue: { name: tournament.name, format: tournament.format, type: tournament.tournamentType },
      },
      actor
    )

    return tournament.id
  },

  enterWorkspace: (tournamentId) => {
    const uid = get().ownerUserId
    set({ activeWorkspaceId: tournamentId })
    if (typeof localStorage !== 'undefined' && uid) {
      localStorage.setItem(scopedKey('curius-active-workspace', uid), tournamentId)
    }
    schedulePublicDatabaseSync()
  },

  exitWorkspace: () => {
    const uid = get().ownerUserId
    set({ activeWorkspaceId: null })
    if (typeof localStorage !== 'undefined' && uid) {
      localStorage.removeItem(scopedKey('curius-active-workspace', uid))
    }
  },

  closeWorkspace: (tournamentId, actor) => {
    const uid = get().ownerUserId
    const existing = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (existing) {
      get().createRecoverySnapshot(`Before deleting "${existing.tournament.name}"`)
    }
    const wasActive = get().activeWorkspaceId === tournamentId
    set((state) => ({
      workspaces: state.workspaces.filter((ws) => ws.tournament.id !== tournamentId),
      activeWorkspaceId: wasActive ? null : state.activeWorkspaceId,
    }))
    if (wasActive && typeof localStorage !== 'undefined' && uid) {
      localStorage.removeItem(scopedKey('curius-active-workspace', uid))
    }
    saveState()
    if (existing) {
      get().appendAuditLog(
        {
          tournamentId,
          action: 'tournament_deleted',
          entityType: 'tournament',
          entityId: tournamentId,
          previousValue: { name: existing.tournament.name },
        },
        actor
      )
    }
  },

  updateWorkspaceTournament: (tournamentId, data, options) => {
    const workspace = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (
      workspace &&
      !options?.allowWhenRunning &&
      (workspace.tournament.status === 'running' || workspace.tournament.status === 'completed')
    ) {
      console.warn('Cannot modify tournament config while running or completed')
      return
    }

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === tournamentId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              ...data,
              updatedAt: new Date().toISOString(),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId,
        action: 'tournament_updated',
        entityType: 'tournament',
        entityId: tournamentId,
        newValue: data,
        reason: options?.reason,
      },
      options?.actor
    )
  },

  // ===========================================================================
  // TOURNAMENT ACTIONS (WITHIN ACTIVE WORKSPACE)
  // ===========================================================================

  generateRounds: () => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return

    const workspace = get().getActiveWorkspace()
    if (!workspace) return

    const teams = get().getWorkspaceTeams(activeWorkspaceId)
    const players = get().getWorkspacePlayers(activeWorkspaceId)
    if (teams.length < 2) return

    if (workspace.tournament.status === 'running' && workspace.tournament.rounds.length > 0) {
      console.warn('Cannot regenerate rounds while tournament is running with existing rounds')
      return
    }
    if (workspace.tournament.status === 'completed') {
      console.warn('Cannot generate rounds for a completed tournament')
      return
    }

    const colorMode = workspace.tournament.colorMode || 'alternating'

    if (workspace.tournament.format === 'swiss') {
      get().generateNextSwissRound()
      return
    }

    if (workspace.tournament.format === 'knockout') {
      const config = workspace.tournament.knockoutConfig || getDefaultKnockoutConfig()
      const generator = config.doubleElim ? generateDoubleElimBracket : generateSingleElimBracket
      const { rounds: knockoutRounds, bracketData } = generator(teams, players, config, colorMode)

      set((state) => ({
        workspaces: state.workspaces.map((ws) =>
          ws.tournament.id === activeWorkspaceId
            ? {
              ...ws,
              tournament: {
                ...ws.tournament,
                rounds: knockoutRounds,
                bracketData,
                currentRoundIndex: 0,
                status: 'running',
              },
            }
            : ws
        ),
      }))
      saveState()
      return
    }

    if (workspace.tournament.format === 'custom' && workspace.tournament.customConfig) {
      const { rounds: customRounds } = createCustomRounds(
        workspace.tournament.customConfig.roundDefinitions,
        teams,
        players,
        colorMode
      )

      set((state) => ({
        workspaces: state.workspaces.map((ws) =>
          ws.tournament.id === activeWorkspaceId
            ? {
              ...ws,
              tournament: {
                ...ws.tournament,
                rounds: customRounds,
                currentRoundIndex: 0,
                status: 'running',
              },
            }
            : ws
        ),
      }))
      saveState()
      return
    }

    const cycles = workspace.tournament.roundRobinConfig?.cycles || 1
    const rounds = generateRounds(teams, players, colorMode, cycles)

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds,
              currentRoundIndex: 0,
              status: 'running',
            },
          }
          : ws
      ),
    }))
    saveState()
  },

  generateNextSwissRound: () => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return { success: false, error: 'No active workspace' }

    const workspace = get().getActiveWorkspace()
    if (!workspace) return { success: false, error: 'Workspace not found' }

    if (workspace.tournament.format !== 'swiss') {
      return { success: false, error: 'Tournament is not Swiss format' }
    }

    const teams = get().getWorkspaceTeams(activeWorkspaceId)
    const players = get().getWorkspacePlayers(activeWorkspaceId)

    if (teams.length < 2) {
      return { success: false, error: 'Need at least 2 teams' }
    }

    const result = generateNextSwissRound(workspace.tournament, teams, players)

    if ('error' in result) {
      return { success: false, error: result.error }
    }

    const { round, warnings } = result
    round.status = 'generated'

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: [...ws.tournament.rounds, round],
              currentRoundIndex: ws.tournament.rounds.length,
              liveRoundIndex: ws.tournament.rounds.length,
              status: 'running',
            },
          }
          : ws
      ),
    }))
    saveState()

    const warningMessages = (warnings || []).map((w: any) =>
      typeof w === 'string' ? w : w.message
    )

    return {
      success: true,
      warnings: warningMessages.length > 0 ? warningMessages : undefined,
    }
  },

  generateNextIndividualRound: (options) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return { success: false, error: 'No active workspace' }

    const workspace = get().getActiveWorkspace()
    if (!workspace) return { success: false, error: 'Workspace not found' }

    const participants = get().getWorkspaceParticipants(activeWorkspaceId)
    const result = generateNextIndividualSwissRound(workspace.tournament, participants, {
      allowIncompletePreviousRound: options?.allowIncompletePreviousRound,
      allowForcedRematch: options?.allowForcedRematch,
    })

    if ('error' in result) {
      return {
        success: false,
        error: result.error,
        warnings: result.warnings?.map((w) => w.message),
      }
    }

    const { round, warnings } = result
    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: [...ws.tournament.rounds, round],
              currentRoundIndex: ws.tournament.rounds.length,
              liveRoundIndex: ws.tournament.rounds.length,
              status: 'running',
              updatedAt: new Date().toISOString(),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'individual_swiss_round_generated',
        entityType: 'round',
        entityId: round.id,
        newValue: {
          roundNumber: round.roundNumber,
          matchesCount: round.matches.length,
          allowIncompleteOverride: Boolean(options?.allowIncompletePreviousRound),
          allowRematchOverride: Boolean(options?.allowForcedRematch),
        },
      },
      options?.actor
    )

    const warningMessages = (warnings || []).map((w) => w.message)
    return {
      success: true,
      warnings: warningMessages.length > 0 ? warningMessages : undefined,
    }
  },

  generateIndividualNonSwissRounds: (actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return { success: false, error: 'No active workspace' }
    const workspace = get().getActiveWorkspace()
    if (!workspace) return { success: false, error: 'Workspace not found' }

    const participants = get().getWorkspaceParticipants(activeWorkspaceId)
    if (participants.length < 2) {
      return { success: false, error: 'At least 2 eligible participants are required.' }
    }

    let rounds: Round[] = []
    if (workspace.tournament.format === 'round_robin') {
      rounds = generateIndividualRoundRobinRounds(
        participants,
        workspace.tournament.roundRobinConfig?.cycles || 1
      )
    } else if (workspace.tournament.format === 'knockout') {
      rounds = generateIndividualKnockoutRounds(
        participants,
        workspace.tournament.knockoutConfig || getDefaultKnockoutConfig()
      )
    } else {
      return { success: false, error: 'Unsupported individual non-Swiss format.' }
    }

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds,
              currentRoundIndex: 0,
              status: 'running',
              updatedAt: new Date().toISOString(),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'individual_rounds_generated',
        entityType: 'round',
        newValue: { format: workspace.tournament.format, roundsCount: rounds.length },
      },
      actor
    )
    return { success: true }
  },

  setRoundStatus: (roundId, status, options) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return
    const now = new Date().toISOString()

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: ws.tournament.rounds.map((r) => {
                if (r.id !== roundId) return r
                return {
                  ...r,
                  status,
                  publishedAt: status === 'published' ? now : r.publishedAt,
                  startTime: status === 'in_progress' && !r.startTime ? now : r.startTime,
                  completedAt: status === 'completed' ? now : r.completedAt,
                  isLocked: status === 'completed' ? true : status === 'in_progress' ? false : r.isLocked,
                }
              }),
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: `round_status_${status}`,
        entityType: 'round',
        entityId: roundId,
        newValue: status,
        reason: options?.reason,
      },
      options?.actor
    )
  },

  publishRound: (roundId, actor) => {
    get().setRoundStatus(roundId, 'published', { actor })
  },

  cancelUnpublishedRound: (roundId, actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return false
    const ws = get().getActiveWorkspace()
    if (!ws) return false
    const target = ws.tournament.rounds.find((r) => r.id === roundId)
    if (!target) return false
    if (target.status && target.status !== 'draft' && target.status !== 'generated') {
      return false
    }

    set((state) => ({
      workspaces: state.workspaces.map((w) =>
        w.tournament.id === activeWorkspaceId
          ? {
            ...w,
            tournament: {
              ...w.tournament,
              rounds: w.tournament.rounds.filter((r) => r.id !== roundId),
              currentRoundIndex: Math.max(0, w.tournament.rounds.length - 2),
              liveRoundIndex: Math.max(0, w.tournament.rounds.length - 2),
              updatedAt: new Date().toISOString(),
            },
          }
          : w
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'unpublished_round_cancelled',
        entityType: 'round',
        entityId: roundId,
        previousValue: { roundNumber: target.roundNumber },
      },
      actor
    )
    return true
  },

  rollbackLastRound: (reason, actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return false
    const ws = get().getActiveWorkspace()
    if (!ws || ws.tournament.rounds.length === 0) return false
    const lastRound = ws.tournament.rounds[ws.tournament.rounds.length - 1]
    get().createRecoverySnapshot(`Before rolling back Round ${lastRound.roundNumber}`)

    set((state) => ({
      workspaces: state.workspaces.map((w) =>
        w.tournament.id === activeWorkspaceId
          ? {
            ...w,
            tournament: {
              ...w.tournament,
              rounds: w.tournament.rounds.slice(0, -1),
              currentRoundIndex: Math.max(0, w.tournament.rounds.length - 2),
              liveRoundIndex: Math.max(0, w.tournament.rounds.length - 2),
              updatedAt: new Date().toISOString(),
            },
          }
          : w
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'round_rolled_back',
        entityType: 'round',
        entityId: lastRound.id,
        previousValue: { roundNumber: lastRound.roundNumber },
        reason,
      },
      actor
    )
    return true
  },

  overridePairing: (roundId, matchIndex, whiteParticipantId, blackParticipantId, reason, actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return
    const now = new Date().toISOString()
    let prevPairing: { white: string; black: string | null } | null = null

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: ws.tournament.rounds.map((r) => {
                if (r.id !== roundId) return r
                const nextMatches = r.matches.map((m, idx) => {
                  if (idx !== matchIndex) return m
                  prevPairing = { white: m.homeTeamId, black: m.awayTeamId }
                  const isBye = blackParticipantId === null
                  return {
                    ...m,
                    homeTeamId: whiteParticipantId,
                    awayTeamId: blackParticipantId,
                    arbiterNote: reason,
                    games: [
                      {
                        id: m.games[0]?.id || uuidv4(),
                        matchId: m.id,
                        deskNumber: m.boardNumber || idx + 1,
                        whitePlayerId: whiteParticipantId,
                        blackPlayerId: blackParticipantId || 'BYE',
                        result: isBye ? ('BYE' as const) : null,
                        arbiterNote: reason,
                      },
                    ],
                  }
                })
                return {
                  ...r,
                  matches: nextMatches,
                  manualOverridesCount: (r.manualOverridesCount || 0) + 1,
                }
              }),
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'pairing_manual_override',
        entityType: 'pairing',
        entityId: roundId,
        previousValue: prevPairing,
        newValue: { white: whiteParticipantId, black: blackParticipantId, matchIndex },
        reason,
      },
      actor
    )
  },

  importRoundPairings: (round, actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return
    const now = new Date().toISOString()

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: [...ws.tournament.rounds, round],
              currentRoundIndex: ws.tournament.rounds.length,
              liveRoundIndex: ws.tournament.rounds.length,
              status: 'running',
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'round_pairings_imported',
        entityType: 'pairing',
        entityId: round.id,
        newValue: { roundNumber: round.roundNumber, matches: round.matches.length },
      },
      actor
    )
  },

  recordDrawingOfLots: (tournamentId, decision, actor) => {
    const now = new Date().toISOString()
    const resolvedActor = actor || getCurrentSessionActor()
    const entry: DrawingOfLotsDecision = {
      ...decision,
      id: uuidv4(),
      recordedBy: decision.recordedBy || resolvedActor.userName,
      recordedAt: now,
    }

    set((state) => ({
      workspaces: state.workspaces.map((ws) => {
        if (ws.tournament.id !== tournamentId || !ws.tournament.swiss) return ws
        return {
          ...ws,
          tournament: {
            ...ws.tournament,
            swiss: {
              ...ws.tournament.swiss,
              drawingOfLots: [...(ws.tournament.swiss.drawingOfLots || []), entry],
            },
            updatedAt: now,
          },
        }
      }),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId,
        action: 'drawing_of_lots_recorded',
        entityType: 'tiebreak',
        newValue: entry,
        reason: decision.note,
      },
      resolvedActor
    )
  },

  clearRounds: (actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return
    get().createRecoverySnapshot('Before clearing rounds')

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? { ...ws, tournament: { ...ws.tournament, rounds: [], currentRoundIndex: 0, liveRoundIndex: 0 } }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'rounds_cleared',
        entityType: 'round',
      },
      actor
    )
  },

  setCurrentRound: (index) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? { ...ws, tournament: { ...ws.tournament, currentRoundIndex: index } }
          : ws
      ),
    }))
  },

  setLiveRound: (index) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? { ...ws, tournament: { ...ws.tournament, liveRoundIndex: index } }
          : ws
      ),
    }))
    saveState()
  },

  nextRound: () => {
    const tournament = get().getActiveTournament()
    if (!tournament) return
    if (tournament.currentRoundIndex < tournament.rounds.length - 1) {
      get().setCurrentRound(tournament.currentRoundIndex + 1)
    }
  },

  previousRound: () => {
    const tournament = get().getActiveTournament()
    if (!tournament) return
    if (tournament.currentRoundIndex > 0) {
      get().setCurrentRound(tournament.currentRoundIndex - 1)
    }
  },

  enterResult: (gameId, result, options) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return

    const workspace = get().getActiveWorkspace()
    if (
      workspace &&
      workspace.tournament.status !== 'running' &&
      workspace.tournament.status !== 'draft' &&
      workspace.tournament.status !== 'paused'
    ) {
      console.warn('Cannot enter results: tournament is not running')
      return
    }

    const actor = options?.actor || getCurrentSessionActor()
    const now = new Date().toISOString()
    let previousResult: GameResult | null = null

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: ws.tournament.rounds.map((round) => ({
                ...round,
                matches: round.matches.map((match) => ({
                  ...match,
                  games: match.games.map((game) => {
                    if (game.id !== gameId) return game
                    previousResult = game.result
                    const history = [...(game.correctionHistory || [])]
                    if (game.result !== null && game.result !== result) {
                      history.push({
                        id: uuidv4(),
                        previousResult: game.result,
                        newResult: result,
                        changedBy: actor.userName,
                        changedAt: now,
                        reason: options?.reason,
                      })
                    }
                    return {
                      ...game,
                      result,
                      enteredBy: actor.userName,
                      enteredAt: now,
                      verified: options?.verified ?? game.verified ?? false,
                      arbiterNote: options?.note ?? game.arbiterNote,
                      correctionHistory: history,
                    }
                  }),
                })),
              })),
              updatedAt: now,
            },
          }
          : ws
      ),
    }))
    saveState()

    if (previousResult !== result) {
      get().appendAuditLog(
        {
          tournamentId: activeWorkspaceId,
          action: previousResult !== null ? 'result_corrected' : 'result_entered',
          entityType: 'game_result',
          entityId: gameId,
          previousValue: previousResult,
          newValue: result,
          reason: options?.reason || options?.note,
        },
        actor
      )
    }

    // === KNOCKOUT BRACKET ADVANCEMENT ===
    const updatedWorkspace = get().getActiveWorkspace()
    if (
      updatedWorkspace &&
      updatedWorkspace.tournament.format === 'knockout' &&
      updatedWorkspace.tournament.bracketData
    ) {
      const tournament = updatedWorkspace.tournament
      const allPlayers = get().getWorkspacePlayers(activeWorkspaceId)
      const playerTeamMap = new Map(allPlayers.map((p) => [p.id, p.teamId]))

      for (const round of tournament.rounds) {
        for (const match of round.matches) {
          const game = match.games.find((g) => g.id === gameId)
          if (
            game &&
            match.awayTeamId &&
            match.awayTeamId !== '_pending' &&
            match.homeTeamId !== '_pending'
          ) {
            const allCompleted =
              match.games.length > 0 && match.games.every((g) => isResolvedResult(g.result))
            if (allCompleted) {
              let homePoints = 0
              let awayPoints = 0
              for (const g of match.games) {
                if (!g.result) continue
                const whiteTeamId = playerTeamMap.get(g.whitePlayerId)
                const isHomeWhite = whiteTeamId === match.homeTeamId
                const wp = getWhitePoints(g.result)
                const bp = getBlackPoints(g.result)
                if (isHomeWhite) {
                  homePoints += wp
                  awayPoints += bp
                } else {
                  awayPoints += wp
                  homePoints += bp
                }
              }

              const winnerId = homePoints >= awayPoints ? match.homeTeamId : match.awayTeamId
              const loserId = homePoints >= awayPoints ? match.awayTeamId : match.homeTeamId

              const advResult = resolveBracketAdvancement(
                tournament.rounds,
                tournament.bracketData!,
                match.id,
                winnerId,
                loserId,
                allPlayers,
                tournament.colorMode || 'alternating'
              )

              set((state) => ({
                workspaces: state.workspaces.map((ws) =>
                  ws.tournament.id === activeWorkspaceId
                    ? {
                      ...ws,
                      tournament: {
                        ...ws.tournament,
                        rounds: advResult.rounds,
                        bracketData: advResult.bracketData,
                      },
                    }
                    : ws
                ),
              }))
              saveState()
            }
            break
          }
        }
      }
    }
  },

  verifyGameResult: (gameId, verified, actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return
    const resolvedActor = actor || getCurrentSessionActor()
    const now = new Date().toISOString()

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: ws.tournament.rounds.map((r) => ({
                ...r,
                matches: r.matches.map((m) => ({
                  ...m,
                  games: m.games.map((g) =>
                    g.id === gameId
                      ? {
                        ...g,
                        verified,
                        verifiedBy: verified ? resolvedActor.userName : undefined,
                        verifiedAt: verified ? now : undefined,
                      }
                      : g
                  ),
                })),
              })),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: verified ? 'result_verified' : 'result_unverified',
        entityType: 'game_result',
        entityId: gameId,
        newValue: verified,
      },
      resolvedActor
    )
  },

  bulkVerifyRoundResults: (roundId, actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return
    const resolvedActor = actor || getCurrentSessionActor()
    const now = new Date().toISOString()

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: ws.tournament.rounds.map((r) =>
                r.id === roundId
                  ? {
                    ...r,
                    matches: r.matches.map((m) => ({
                      ...m,
                      games: m.games.map((g) =>
                        isResolvedResult(g.result)
                          ? {
                            ...g,
                            verified: true,
                            verifiedBy: resolvedActor.userName,
                            verifiedAt: now,
                          }
                          : g
                      ),
                    })),
                  }
                  : r
              ),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'round_results_bulk_verified',
        entityType: 'round',
        entityId: roundId,
      },
      resolvedActor
    )
  },

  lockRound: (roundId, actor) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return
    const now = new Date().toISOString()

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: ws.tournament.rounds.map((r) =>
                r.id === roundId
                  ? { ...r, isLocked: true, status: 'completed', completedAt: now }
                  : r
              ),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'round_locked',
        entityType: 'round',
        entityId: roundId,
      },
      actor
    )
  },

  unlockRound: (roundId, actor, reason) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: ws.tournament.rounds.map((r) =>
                r.id === roundId
                  ? { ...r, isLocked: false, status: 'in_progress' }
                  : r
              ),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId: activeWorkspaceId,
        action: 'round_unlocked',
        entityType: 'round',
        entityId: roundId,
        reason,
      },
      actor
    )
  },

  // ===========================================================================
  // TOURNAMENT STATUS (STATE MACHINE)
  // ===========================================================================

  setTournamentStatus: (tournamentId, status, options) => {
    const workspace = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!workspace) return false

    const current = workspace.tournament.status || 'draft'

    const validTransitions: Record<string, string[]> = {
      draft: ['ready', 'running'],
      ready: ['draft', 'running'],
      running: ['paused', 'completed'],
      paused: ['running', 'completed'],
      completed: ['running'],
    }

    if (!validTransitions[current]?.includes(status)) {
      console.warn(`Invalid status transition: ${current} → ${status}`)
      return false
    }

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === tournamentId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              status,
              updatedAt: new Date().toISOString(),
            },
          }
          : ws
      ),
    }))
    saveState()
    get().appendAuditLog(
      {
        tournamentId,
        action: 'tournament_status_changed',
        entityType: 'tournament',
        entityId: tournamentId,
        previousValue: current,
        newValue: status,
        reason: options?.reason,
      },
      options?.actor
    )
    return true
  },

  // ===========================================================================
  // WARNINGS & UI ACTIONS
  // ===========================================================================

  addWarning: (message) => {
    set((state) => ({ warnings: [...state.warnings, message] }))
  },

  clearWarnings: () => {
    set({ warnings: [] })
  },

  setTheme: (theme) => {
    set({ theme })
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme)
      document.documentElement.style.backgroundColor = theme === 'light' ? '#f5f0eb' : '#0d0d14'
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('curius-theme', theme)
    }
  },

  toggleTheme: () => {
    const newTheme = get().theme === 'light' ? 'dark' : 'light'
    get().setTheme(newTheme)
  },

  setLanguage: (language) => {
    setI18nLanguage(language)
    set({ language })
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('curius-language', language)
    }
  },

  toggleSidebar: () => {
    set((state) => {
      const newValue = !state.sidebarCollapsed
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('curius-sidebar', newValue ? '1' : '0')
      }
      return { sidebarCollapsed: newValue }
    })
  },

  // ===========================================================================
  // HELPERS
  // ===========================================================================

  getActiveWorkspace: () => {
    const { workspaces, activeWorkspaceId } = get()
    if (!activeWorkspaceId) return null
    return workspaces.find((ws) => ws.tournament.id === activeWorkspaceId) || null
  },

  getActiveTournament: () => {
    const workspace = get().getActiveWorkspace()
    return workspace?.tournament || null
  },

  getWorkspaceTeams: (tournamentId) => {
    const { globalTeams, workspaces } = get()
    const workspace = workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!workspace) return []

    return workspace.tournament.teamIds
      .map((id) => globalTeams.find((t) => t.id === id))
      .filter((t): t is Team => t !== undefined)
  },

  getWorkspacePlayers: (tournamentId) => {
    const teams = get().getWorkspaceTeams(tournamentId)
    const teamIds = new Set(teams.map((t) => t.id))
    return get().globalPlayers.filter((p) => teamIds.has(p.teamId))
  },

  getWorkspaceParticipants: (tournamentId) => {
    const { globalParticipants, workspaces } = get()
    const workspace = workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!workspace) return []
    const ids = new Set(workspace.tournament.participantIds || [])
    return globalParticipants.filter((p) => ids.has(p.id))
  },

  isInTournamentContext: () => {
    return get().activeWorkspaceId !== null
  },

  syncAllPublicTournaments: async (options) => {
    return syncWorkspacesToPublicDb(Boolean(options?.force))
  },
}))

// ============================================================================
// PERSISTENCE — User-Isolated localStorage + Server Workspace + Public QR Sync
// ============================================================================

let publicSyncTimer: ReturnType<typeof setTimeout> | null = null
let serverSyncTimer: ReturnType<typeof setTimeout> | null = null
const lastSyncedRosterJsonByCode = new Map<string, string>()

function buildPersistableWorkspacePayload() {
  const state = useWorkspaceStore.getState()
  const uid = state.ownerUserId
  return {
    _version: CURRENT_STORAGE_VERSION,
    globalTeams: state.globalTeams,
    globalPlayers: state.globalPlayers,
    globalParticipants: state.globalParticipants,
    savedTemplates: state.savedTemplates,
    auditLog: state.auditLog,
    workspaces: uid
      ? state.workspaces
        .filter((ws) => !ws.tournament.ownerUserId || ws.tournament.ownerUserId === uid)
        .map((ws) => ({
          ...ws,
          tournament: { ...ws.tournament, ownerUserId: uid },
        }))
      : state.workspaces,
    theme: state.theme,
    language: state.language,
  }
}

function persistLocalWorkspaceCacheOnly(cleanFromServer = false): void {
  if (typeof localStorage === 'undefined') return
  const uid = useWorkspaceStore.getState().ownerUserId
  if (!uid) return
  try {
    const jsonData = JSON.stringify(buildPersistableWorkspacePayload(), null, 2)
    localStorage.setItem(scopedKey(STORAGE_KEY, uid), jsonData)
    if (cleanFromServer) {
      localStorage.removeItem(scopedKey(DIRTY_KEY, uid))
    } else {
      localStorage.setItem(scopedKey(DIRTY_KEY, uid), '1')
    }
  } catch (error) {
    console.error('Save error:', error)
  }
}

async function pushWorkspaceToServer(): Promise<void> {
  if (typeof fetch !== 'function') return
  const state = useWorkspaceStore.getState()
  const uid = state.ownerUserId
  if (!uid) return
  const wsKey = scopedKey(STORAGE_KEY, uid)
  const dirtyKey = scopedKey(DIRTY_KEY, uid)
  const snapshotBefore = typeof localStorage !== 'undefined' ? localStorage.getItem(wsKey) : null
  try {
    const res = await fetch('/api/workspace', {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace: buildPersistableWorkspacePayload() }),
    })
    if (res.ok && typeof localStorage !== 'undefined') {
      const snapshotAfter = localStorage.getItem(wsKey)
      if (!snapshotBefore || snapshotAfter === snapshotBefore) {
        localStorage.removeItem(dirtyKey)
      }
      return
    }
    if (res.status === 401 || res.status === 403) {
      // Account disabled or session expired — immediately clear private state
      await state.clearUserSessionData()
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.assign('/login')
      }
    }
  } catch {
    // Ignore transient offline error; local scoped cache stays intact with dirty flag set
  }
}

let flushListenerRegistered = false
function ensureUnloadFlushListener() {
  if (flushListenerRegistered || typeof window === 'undefined') return
  flushListenerRegistered = true
  window.addEventListener('pagehide', () => {
    const uid = useWorkspaceStore.getState().ownerUserId
    if (!uid) return
    const isDirty = typeof localStorage !== 'undefined' && localStorage.getItem(scopedKey(DIRTY_KEY, uid)) === '1'
    if (serverSyncTimer || isDirty) {
      if (serverSyncTimer) {
        clearTimeout(serverSyncTimer)
        serverSyncTimer = null
      }
      void pushWorkspaceToServer()
    }
  })
}

function scheduleServerWorkspaceSave() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return
  if (!useWorkspaceStore.getState().ownerUserId) return
  ensureUnloadFlushListener()
  if (serverSyncTimer) clearTimeout(serverSyncTimer)
  serverSyncTimer = setTimeout(() => {
    serverSyncTimer = null
    void pushWorkspaceToServer()
  }, 80)
}

async function syncWorkspacesToPublicDb(force = false): Promise<{
  synced: number
  failed: number
  errors: string[]
}> {
  if (typeof fetch !== 'function') {
    return { synced: 0, failed: 0, errors: [] }
  }
  const st = useWorkspaceStore.getState()
  let synced = 0
  let failed = 0
  const errors: string[] = []

  // Prioritize active workspace first, then sync every existing workspace non-destructively
  const ordered = [...st.workspaces].sort((a, b) => {
    const aActive = a.tournament.id === st.activeWorkspaceId ? 0 : 1
    const bActive = b.tournament.id === st.activeWorkspaceId ? 0 : 1
    return aActive - bActive
  })

  await Promise.all(
    ordered.map(async (ws) => {
      const ids = new Set(ws.tournament.participantIds || [])
      const tIds = new Set(ws.tournament.teamIds || [])
      const roster = buildPublicSpectatorRoster(
        ws.tournament,
        st.globalParticipants.filter((p) => ids.has(p.id)),
        st.globalTeams.filter((tm) => tIds.has(tm.id)),
        st.globalPlayers.filter((pl) => tIds.has(pl.teamId))
      )
      const fingerprint = JSON.stringify(roster)
      if (!force && lastSyncedRosterJsonByCode.get(roster.tournamentCode) === fingerprint) {
        return
      }
      const res = await publishPublicTournament(roster)
      if (res.ok) {
        lastSyncedRosterJsonByCode.set(roster.tournamentCode, fingerprint)
        synced++
      } else {
        lastSyncedRosterJsonByCode.delete(roster.tournamentCode)
        failed++
        if (res.error) errors.push(`${roster.tournamentCode}: ${res.error}`)
      }
    })
  )

  return { synced, failed, errors }
}

function schedulePublicDatabaseSync() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return
  if (!useWorkspaceStore.getState().ownerUserId) return
  if (publicSyncTimer) clearTimeout(publicSyncTimer)
  publicSyncTimer = setTimeout(() => {
    void syncWorkspacesToPublicDb(false)
  }, 150)
}

export function saveState() {
  const current = useWorkspaceStore.getState()
  const coded = ensureWorkspacePublicCodes({
    workspaces: current.workspaces,
    globalParticipants: current.globalParticipants,
    globalPlayers: current.globalPlayers,
    globalTeams: current.globalTeams,
  })

  const uid = current.ownerUserId
  const stampedWorkspaces = uid
    ? coded.workspaces.map((ws) => ({
      ...ws,
      tournament: { ...ws.tournament, ownerUserId: uid },
    }))
    : coded.workspaces

  const needsOwnerStamp = Boolean(
    uid && coded.workspaces.some((ws) => ws.tournament.ownerUserId !== uid)
  )

  if (coded.changed || needsOwnerStamp) {
    useWorkspaceStore.setState({
      workspaces: stampedWorkspaces,
      globalParticipants: coded.globalParticipants,
      globalPlayers: coded.globalPlayers,
      globalTeams: coded.globalTeams,
    })
  }

  persistLocalWorkspaceCacheOnly()
  scheduleServerWorkspaceSave()
  schedulePublicDatabaseSync()
}
