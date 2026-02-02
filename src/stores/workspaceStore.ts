// ============================================================================
// WORKSPACE STORE - Tournament Workspaces (Multi-Runtime)
// ============================================================================
// Each "workspace" is an active tournament session that can run independently

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type {
  Tournament,
  TournamentInput,
  Team,
  TeamInput,
  Player,
  PlayerInput,
  GameResult,
} from '../types'
import { generateRounds } from '../lib/roundRobin'
import { type Language } from '../i18n'

// ============================================================================
// WORKSPACE TYPES
// ============================================================================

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
  clearRounds: () => void
  setCurrentRound: (index: number) => void
  setLiveRound: (index: number) => void
  nextRound: () => void
  previousRound: () => void
  enterResult: (gameId: string, result: GameResult) => void
  lockRound: (roundId: string) => void
  unlockRound: (roundId: string) => void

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
  theme: 'light',
  language: 'en',
  sidebarCollapsed: false,
  isInitialized: false,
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
      const savedLang = localStorage.getItem('narxoz-chess-language') as Language | null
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

      // Try to load from db.json file (Electron) first, fallback to localStorage
      let saved: string | null = null

      if (typeof window !== 'undefined' && window.electronAPI?.loadWorkspace) {
        try {
          const result = await window.electronAPI.loadWorkspace()
          if (result.success && result.data) {
            saved = JSON.stringify(result.data)
            console.log('Loaded workspace from db.json file')
          }
        } catch (e) {
          console.warn('Failed to load from db.json, using localStorage:', e)
        }
      }

      // Fallback to localStorage if file load failed or not in Electron
      if (!saved) {
        saved = localStorage.getItem('narxoz-chess-workspace-state')
      }

      const savedSidebar = localStorage.getItem('narxoz-chess-sidebar')

      const initialState: Partial<WorkspaceState> = {
        language: currentLang,
      }

      if (saved) {
        const parsed = JSON.parse(saved)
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

      // Load activeWorkspaceId from localStorage (shared across windows)
      const savedActiveWorkspace = localStorage.getItem('narxoz-chess-active-workspace')
      if (savedActiveWorkspace) {
        initialState.activeWorkspaceId = savedActiveWorkspace
      }

      set({ ...initialState, isInitialized: true } as WorkspaceState)

      // Apply theme
      document.documentElement.setAttribute('data-theme', get().theme)

      // Trigger initial save to create db.json file (migrate from localStorage if needed)
      if (typeof window !== 'undefined' && window.electronAPI?.saveWorkspace) {
        const currentState = get()
        const toSave = {
          globalTeams: currentState.globalTeams,
          globalPlayers: currentState.globalPlayers,
          workspaces: currentState.workspaces,
          theme: currentState.theme,
          language: currentState.language,
        }
        const jsonData = JSON.stringify(toSave, null, 2)
        window.electronAPI.saveWorkspace(jsonData).catch((error) => {
          console.warn('Failed to create initial db.json:', error)
        })
      }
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
    const tournament: Tournament = {
      id: uuidv4(),
      name: data.name,
      description: data.description,
      venue: data.venue,
      arbiter: data.arbiter,
      organization: data.organization,
      date: data.date,  // Single date field
      rankingMode: data.rankingMode,
      colorMode: data.colorMode,
      teamIds: data.teamIds,
      rounds: [],
      currentRoundIndex: 0,
      liveRoundIndex: 0,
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
    localStorage.setItem('narxoz-chess-active-workspace', tournamentId)
  },

  exitWorkspace: () => {
    set({ activeWorkspaceId: null })
    localStorage.removeItem('narxoz-chess-active-workspace')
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
    const { activeWorkspaceId, globalTeams, globalPlayers } = get()
    if (!activeWorkspaceId) return

    const workspace = get().getActiveWorkspace()
    if (!workspace) return

    const teams = get().getWorkspaceTeams(activeWorkspaceId)
    const players = get().getWorkspacePlayers(activeWorkspaceId)

    if (teams.length < 2) return

    const rounds = generateRounds(teams, players, workspace.tournament.colorMode || 'alternating')

    set((state) => ({
      workspaces: state.workspaces.map((ws) =>
        ws.tournament.id === activeWorkspaceId
          ? { ...ws, tournament: { ...ws.tournament, rounds, currentRoundIndex: 0 } }
          : ws
      ),
    }))
    saveState()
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

    // Immediately broadcast to live windows
    if (typeof window !== 'undefined' && window.electronAPI?.broadcastTournament) {
      const state = get()
      const activeWorkspace = state.getActiveWorkspace()
      if (activeWorkspace) {
        window.electronAPI.broadcastTournament({
          tournament: activeWorkspace.tournament,
          teams: state.getWorkspaceTeams(activeWorkspace.tournament.id),
          players: state.getWorkspacePlayers(activeWorkspace.tournament.id),
        })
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

    // Broadcast to live windows
    if (typeof window !== 'undefined' && window.electronAPI?.broadcastTournament) {
      const state = get()
      const activeWorkspace = state.getActiveWorkspace()
      if (activeWorkspace) {
        window.electronAPI.broadcastTournament({
          tournament: activeWorkspace.tournament,
          teams: state.getWorkspaceTeams(activeWorkspace.tournament.id),
          players: state.getWorkspacePlayers(activeWorkspace.tournament.id),
        })
      }
    }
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

    // Broadcast to live windows
    if (typeof window !== 'undefined' && window.electronAPI?.broadcastTournament) {
      const state = get()
      const activeWorkspace = state.getActiveWorkspace()
      if (activeWorkspace) {
        window.electronAPI.broadcastTournament({
          tournament: activeWorkspace.tournament,
          teams: state.getWorkspaceTeams(activeWorkspace.tournament.id),
          players: state.getWorkspacePlayers(activeWorkspace.tournament.id),
        })
      }
    }
  },

  // ===========================================================================
  // UI ACTIONS
  // ===========================================================================

  setTheme: (theme) => {
    set({ theme })
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('narxoz-chess-theme', theme)
  },

  toggleTheme: () => {
    const newTheme = get().theme === 'light' ? 'dark' : 'light'
    get().setTheme(newTheme)
  },

  setLanguage: (language) => {
    set({ language })
    localStorage.setItem('narxoz-chess-language', language)
    // i18n module will sync on next init/import
    // We use localStorage as source of truth, and i18n module reads from it
  },

  toggleSidebar: () => {
    set((state) => {
      const newValue = !state.sidebarCollapsed
      localStorage.setItem('narxoz-chess-sidebar', newValue ? '1' : '0')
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
// PERSISTENCE
// ============================================================================

function saveState() {
  const state = useWorkspaceStore.getState()
  const toSave = {
    globalTeams: state.globalTeams,
    globalPlayers: state.globalPlayers,
    workspaces: state.workspaces,
    theme: state.theme,
    language: state.language,
  }

  const jsonData = JSON.stringify(toSave, null, 2) // Pretty print for readability

  try {
    // Save to db.json file (Electron) if available
    if (typeof window !== 'undefined' && window.electronAPI?.saveWorkspace) {
      window.electronAPI.saveWorkspace(jsonData).then((result) => {
        if (result.success) {
          console.log('Saved workspace to db.json file')
        } else {
          console.warn('Failed to save to db.json, using localStorage:', result.error)
          localStorage.setItem('narxoz-chess-workspace-state', jsonData)
        }
      }).catch((error) => {
        console.warn('Error saving to db.json, using localStorage:', error)
        localStorage.setItem('narxoz-chess-workspace-state', jsonData)
      })
    } else {
      // Fallback to localStorage for web/development
      localStorage.setItem('narxoz-chess-workspace-state', jsonData)
    }

    // Broadcast state to live windows if in Electron
    if (typeof window !== 'undefined' && window.electronAPI?.broadcastTournament) {
      const activeWorkspace = state.getActiveWorkspace()
      if (activeWorkspace) {
        // Broadcast the workspace state for live windows
        window.electronAPI.broadcastTournament({
          tournament: activeWorkspace.tournament,
          teams: state.getWorkspaceTeams(activeWorkspace.tournament.id),
          players: state.getWorkspacePlayers(activeWorkspace.tournament.id),
        })
      }
    }
  } catch (error) {
    console.error('Save error:', error)
  }
}
