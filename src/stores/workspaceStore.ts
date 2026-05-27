// ============================================================================
// WORKSPACE STORE - Tournament Workspaces (Multi-Runtime)
// ============================================================================
// Each "workspace" is an active tournament session that can run independently

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type {
  Tournament,
  TournamentInput,
  TournamentStatus,
  Team,
  TeamInput,
  Player,
  PlayerInput,
  GameResult,
} from '../types'
import { generateRounds } from '../lib/roundRobin'
import { generateNextSwissRound, getDefaultSwissConfig } from '../lib/swiss'
import { generateSingleElimBracket, generateDoubleElimBracket, getDefaultKnockoutConfig, resolveBracketAdvancement } from '../lib/knockout'
import { createCustomRounds } from '../lib/custom'
import { type Language } from '../i18n'

// ============================================================================
// WORKSPACE TYPES
// ============================================================================

// Storage version — increment when data shape changes
const STORAGE_VERSION = 2

interface TournamentWorkspace {
  tournament: Tournament
  isActive: boolean // Can have multiple active workspaces
}

interface WorkspaceState {
  // Global entities (exist outside tournaments)
  globalTeams: Team[]
  globalPlayers: Player[]

  // Tournament workspaces (can have multiple active)
  workspaces: TournamentWorkspace[]
  activeWorkspaceId: string | null // Currently viewed workspace

  // UI State
  theme: 'light' | 'dark'
  language: Language
  sidebarCollapsed: boolean

  // Initialization
  isInitialized: boolean

  // Warnings (ephemeral, not persisted)
  warnings: string[]
}

interface WorkspaceStore extends WorkspaceState {
  // Initialization
  initialize: () => Promise<void>

  // Global Team Actions
  addTeam: (data: TeamInput) => void
  updateTeam: (id: string, data: Partial<TeamInput>) => void
  deleteTeam: (id: string) => void

  // Global Player Actions
  addPlayer: (data: PlayerInput) => void
  updatePlayer: (id: string, data: Partial<PlayerInput>) => void
  deletePlayer: (id: string) => void

  // Workspace Management
  createWorkspace: (data: TournamentInput) => string
  enterWorkspace: (tournamentId: string) => void
  exitWorkspace: () => void
  closeWorkspace: (tournamentId: string) => void
  updateWorkspaceTournament: (tournamentId: string, data: Partial<TournamentInput>) => void

  // Tournament Actions (within active workspace)
  generateRounds: () => void
  generateNextSwissRound: () => { success: boolean; warnings?: string[]; error?: string }
  clearRounds: () => void
  setCurrentRound: (index: number) => void
  setLiveRound: (index: number) => void
  nextRound: () => void
  previousRound: () => void
  enterResult: (gameId: string, result: GameResult | null) => void
  lockRound: (roundId: string) => void
  unlockRound: (roundId: string) => void
  setTournamentStatus: (tournamentId: string, status: TournamentStatus) => boolean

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
  isInTournamentContext: () => boolean
}

// ============================================================================
// INITIAL STATE
// ============================================================================

const initialState: WorkspaceState = {
  globalTeams: [],
  globalPlayers: [],
  workspaces: [],
  activeWorkspaceId: null,
  theme: 'dark',
  language: 'en',
  sidebarCollapsed: false,
  isInitialized: false,
  warnings: [],
}

// ============================================================================
// STORE IMPLEMENTATION
// ============================================================================

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  ...initialState,

  // ===========================================================================
  // INITIALIZATION
  // ===========================================================================

  initialize: async () => {
    try {
      // Load language from localStorage (sync with i18n module)
      const savedLang = localStorage.getItem('curius-language') as Language | null
      const currentLang: Language = (savedLang && (savedLang === 'en' || savedLang === 'kz' || savedLang === 'ru'))
        ? savedLang
        : 'en'

      // Initialize i18n module
      try {
        const { initLanguage, setLanguage: setI18nLang } = await import('../i18n')
        initLanguage()
        // Ensure i18n module has the correct language
        if (savedLang) {
          setI18nLang(savedLang)
        }
      } catch (e) {
        console.warn('Failed to init i18n:', e)
      }

      // Load from localStorage
      const saved = localStorage.getItem('curius-workspace-state')
      const savedSidebar = localStorage.getItem('curius-sidebar')

      const initialState: Partial<WorkspaceState> = {
        language: currentLang,
      }

      if (saved) {
        const parsed = JSON.parse(saved)
        // Migration: ensure all tournaments have 'status' field
        if (parsed.workspaces) {
          for (const ws of parsed.workspaces) {
            if (ws.tournament && !ws.tournament.status) {
              ws.tournament.status = ws.tournament.rounds?.length > 0 ? 'running' : 'draft'
            }
          }
        }
        Object.assign(initialState, parsed)
        // Override with language from localStorage (source of truth)
        if (savedLang) {
          initialState.language = savedLang
        }
      }

      // Load sidebar state separately if not in main state
      if (savedSidebar && !('sidebarCollapsed' in (initialState as any))) {
        initialState.sidebarCollapsed = savedSidebar === '1'
      }

      // Load activeWorkspaceId from localStorage
      const savedActiveWorkspace = localStorage.getItem('curius-active-workspace')
      if (savedActiveWorkspace) {
        initialState.activeWorkspaceId = savedActiveWorkspace
      }

      set({ ...initialState, isInitialized: true } as WorkspaceState)

      // Apply theme
      document.documentElement.setAttribute('data-theme', get().theme)
    } catch (error) {
      console.error('Init error:', error)
      set({ isInitialized: true })
    }
  },

  // ===========================================================================
  // GLOBAL TEAMS
  // ===========================================================================

  addTeam: (data) => {
    const team: Team = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
    }
    set((state) => ({ globalTeams: [...state.globalTeams, team] }))
    saveState()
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
  // GLOBAL PLAYERS
  // ===========================================================================

  addPlayer: (data) => {
    const player: Player = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
    }
    set((state) => ({ globalPlayers: [...state.globalPlayers, player] }))
    saveState()
  },

  updatePlayer: (id, data) => {
    set((state) => ({
      globalPlayers: state.globalPlayers.map((p) => (p.id === id ? { ...p, ...data } : p)),
    }))
    saveState()
  },

  deletePlayer: (id) => {
    set((state) => ({ globalPlayers: state.globalPlayers.filter((p) => p.id !== id) }))
    saveState()
  },

  // ===========================================================================
  // WORKSPACE MANAGEMENT
  // ===========================================================================

  createWorkspace: (data) => {
    const now = new Date().toISOString()
    const format = data.format || 'round_robin'
    const swiss = format === 'swiss'
      ? (data.swiss || getDefaultSwissConfig(data.teamIds.length))
      : undefined
    const roundRobinConfig = format === 'round_robin'
      ? (data.roundRobinConfig || { cycles: 1 as const })
      : undefined
    const knockoutConfig = format === 'knockout'
      ? (data.knockoutConfig || getDefaultKnockoutConfig())
      : undefined
    const customConfig = format === 'custom'
      ? data.customConfig
      : undefined

    const tournament: Tournament = {
      id: uuidv4(),
      name: data.name,
      description: data.description,
      venue: data.venue,
      arbiter: data.arbiter,
      organization: data.organization,
      date: data.date,
      format,
      status: 'draft' as TournamentStatus,
      rankingMode: data.rankingMode,
      colorMode: data.colorMode,
      teamIds: data.teamIds,
      rounds: [],
      currentRoundIndex: 0,
      liveRoundIndex: 0,
      swiss,
      roundRobinConfig,
      knockoutConfig,
      customConfig,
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
    return tournament.id
  },

  enterWorkspace: (tournamentId) => {
    set({ activeWorkspaceId: tournamentId })
    localStorage.setItem('curius-active-workspace', tournamentId)
  },

  exitWorkspace: () => {
    set({ activeWorkspaceId: null })
    localStorage.removeItem('curius-active-workspace')
  },

  closeWorkspace: (tournamentId) => {
    set((state) => ({
      workspaces: state.workspaces.filter((ws) => ws.tournament.id !== tournamentId),
      activeWorkspaceId:
        state.activeWorkspaceId === tournamentId ? null : state.activeWorkspaceId,
    }))
    saveState()
  },

  updateWorkspaceTournament: (tournamentId, data) => {
    // Guard: block config changes if tournament is running or completed
    const workspace = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (workspace && (workspace.tournament.status === 'running' || workspace.tournament.status === 'completed')) {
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

    // Guard: block if already running or completed
    if (workspace.tournament.status === 'running' && workspace.tournament.rounds.length > 0) {
      console.warn('Cannot regenerate rounds while tournament is running with existing rounds')
      return
    }
    if (workspace.tournament.status === 'completed') {
      console.warn('Cannot generate rounds for a completed tournament')
      return
    }

    const colorMode = workspace.tournament.colorMode || 'alternating'

    // Swiss tournaments generate rounds one at a time
    if (workspace.tournament.format === 'swiss') {
      get().generateNextSwissRound()
      return
    }

    // Knockout: generate full bracket
    if (workspace.tournament.format === 'knockout') {
      const config = workspace.tournament.knockoutConfig || getDefaultKnockoutConfig()
      const generator = config.doubleElim ? generateDoubleElimBracket : generateSingleElimBracket
      const { rounds: knockoutRounds, bracketData } = generator(teams, players, config, colorMode)

      set((state) => ({
        workspaces: state.workspaces.map((ws) =>
          ws.tournament.id === activeWorkspaceId
            ? { ...ws, tournament: { ...ws.tournament, rounds: knockoutRounds, bracketData, currentRoundIndex: 0, status: 'running' as TournamentStatus } }
            : ws
        ),
      }))
      saveState()
      return
    }

    // Custom: validate and create from config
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
            ? { ...ws, tournament: { ...ws.tournament, rounds: customRounds, currentRoundIndex: 0, status: 'running' as TournamentStatus } }
            : ws
        ),
      }))
      saveState()
      return
    }

    // Round Robin: generate all rounds at once
    const cycles = workspace.tournament.roundRobinConfig?.cycles || 1
    const rounds = generateRounds(teams, players, colorMode, cycles)

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? { ...ws, tournament: { ...ws.tournament, rounds, currentRoundIndex: 0, status: 'running' as TournamentStatus } }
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

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? {
            ...ws,
            tournament: {
              ...ws.tournament,
              rounds: [...ws.tournament.rounds, round],
              currentRoundIndex: ws.tournament.rounds.length,
              status: 'running' as TournamentStatus,
            },
          }
          : ws
      ),
    }))
    saveState()

    const warningMessages = (warnings || []).map((w: any) => typeof w === 'string' ? w : w.message)

    return { success: true, warnings: warningMessages.length > 0 ? warningMessages : undefined }
  },

  clearRounds: () => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? { ...ws, tournament: { ...ws.tournament, rounds: [], currentRoundIndex: 0 } }
          : ws
      ),
    }))
    saveState()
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

  enterResult: (gameId, result) => {
    const { activeWorkspaceId } = get()
    if (!activeWorkspaceId) return

    // Guard: only allow result entry when tournament is running
    const workspace = get().getActiveWorkspace()
    if (workspace && workspace.tournament.status !== 'running' && workspace.tournament.status !== 'draft') {
      console.warn('Cannot enter results: tournament is not running')
      return
    }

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
                  games: match.games.map((game) =>
                    game.id === gameId ? { ...game, result } : game
                  ),
                })),
              })),
            },
          }
          : ws
      ),
    }))
    saveState()

    // === KNOCKOUT BRACKET ADVANCEMENT ===
    // After entering a result, check if the match is fully completed in a knockout tournament
    // If so, automatically advance the winner to the next round
    const updatedWorkspace = get().getActiveWorkspace()
    if (updatedWorkspace && updatedWorkspace.tournament.format === 'knockout' && updatedWorkspace.tournament.bracketData) {
      const tournament = updatedWorkspace.tournament
      const allPlayers = get().getWorkspacePlayers(activeWorkspaceId)
      const playerTeamMap = new Map(allPlayers.map(p => [p.id, p.teamId]))

      // Find the match that contains this game
      for (const round of tournament.rounds) {
        for (const match of round.matches) {
          const game = match.games.find(g => g.id === gameId)
          if (game && match.awayTeamId && match.awayTeamId !== '_pending' && match.homeTeamId !== '_pending') {
            // Check if ALL games in this match have results
            const allCompleted = match.games.length > 0 && match.games.every(g => g.result !== null)
            if (allCompleted) {
              // Calculate match result
              let homePoints = 0
              let awayPoints = 0
              for (const g of match.games) {
                if (!g.result) continue
                const whiteTeamId = playerTeamMap.get(g.whitePlayerId)
                const isHomeWhite = whiteTeamId === match.homeTeamId
                if (g.result === '1-0') {
                  if (isHomeWhite) homePoints += 1; else awayPoints += 1
                } else if (g.result === '0-1') {
                  if (isHomeWhite) awayPoints += 1; else homePoints += 1
                } else {
                  homePoints += 0.5; awayPoints += 0.5
                }
              }

              const winnerId = homePoints >= awayPoints ? match.homeTeamId : match.awayTeamId
              const loserId = homePoints >= awayPoints ? match.awayTeamId : match.homeTeamId

              // Resolve bracket advancement
              const advResult = resolveBracketAdvancement(
                tournament.rounds,
                tournament.bracketData!,
                match.id,
                winnerId,
                loserId,
                allPlayers,
                tournament.colorMode || 'alternating'
              )

              // Update store with advanced bracket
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

  lockRound: (roundId) => {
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
                r.id === roundId ? { ...r, isLocked: true } : r
              ),
            },
          }
          : ws
      ),
    }))
    saveState()
  },

  unlockRound: (roundId) => {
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
                r.id === roundId ? { ...r, isLocked: false } : r
              ),
            },
          }
          : ws
      ),
    }))
    saveState()
  },

  // ===========================================================================
  // TOURNAMENT STATUS (STATE MACHINE)
  // ===========================================================================

  setTournamentStatus: (tournamentId, status) => {
    const workspace = get().workspaces.find((ws) => ws.tournament.id === tournamentId)
    if (!workspace) return false

    const current = workspace.tournament.status || 'draft'

    // Valid transitions: draft→ready, ready→running, running→completed, completed→running (reset)
    const validTransitions: Record<string, string[]> = {
      draft: ['ready'],
      ready: ['draft', 'running'],
      running: ['completed'],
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
    return true
  },

  // ===========================================================================
  // WARNINGS (EPHEMERAL)
  // ===========================================================================

  addWarning: (message) => {
    set((state) => ({ warnings: [...state.warnings, message] }))
  },

  clearWarnings: () => {
    set({ warnings: [] })
  },

  // ===========================================================================
  // UI ACTIONS
  // ===========================================================================

  setTheme: (theme) => {
    set({ theme })
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('curius-theme', theme)
  },

  toggleTheme: () => {
    const newTheme = get().theme === 'light' ? 'dark' : 'light'
    get().setTheme(newTheme)
  },

  setLanguage: (language) => {
    set({ language })
    localStorage.setItem('curius-language', language)
    // i18n module will sync on next init/import
    // We use localStorage as source of truth, and i18n module reads from it
  },

  toggleSidebar: () => {
    set((state) => {
      const newValue = !state.sidebarCollapsed
      localStorage.setItem('curius-sidebar', newValue ? '1' : '0')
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

  isInTournamentContext: () => {
    return get().activeWorkspaceId !== null
  },
}))

// ============================================================================
// PERSISTENCE — localStorage only
// ============================================================================

function saveState() {
  const state = useWorkspaceStore.getState()
  const toSave = {
    _version: STORAGE_VERSION,
    globalTeams: state.globalTeams,
    globalPlayers: state.globalPlayers,
    workspaces: state.workspaces,
    theme: state.theme,
    language: state.language,
  }

  try {
    const jsonData = JSON.stringify(toSave, null, 2)
    localStorage.setItem('curius-workspace-state', jsonData)
  } catch (error) {
    console.error('Save error:', error)
  }
}
