// ============================================================================
// APP STORE - Multi-Tournament Architecture
// ============================================================================

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type {
  AppState,
  Tournament,
  TournamentInput,
  Team,
  TeamInput,
  Player,
  PlayerInput,
  GameResult,
} from '../types'
import { generateRounds } from '../lib/roundRobin'
import { initLanguage, setLanguage as setI18nLanguage, type Language } from '../i18n'

// ============================================================================
// STORE INTERFACE
// ============================================================================

interface AppStore extends AppState {
  // Initialization
  initialize: () => Promise<void>
  isInitialized: boolean
  
  // Theme management
  setTheme: (theme: 'light' | 'dark') => void
  toggleTheme: () => void
  
  // Language management
  setLanguage: (language: Language) => void
  
  // Sidebar
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  
  // Team actions (global)
  addTeam: (data: TeamInput) => void
  updateTeam: (id: string, data: Partial<TeamInput>) => void
  deleteTeam: (id: string) => void
  
  // Player actions (global)
  addPlayer: (data: PlayerInput) => void
  updatePlayer: (id: string, data: Partial<PlayerInput>) => void
  deletePlayer: (id: string) => void
  
  // Tournament actions
  createTournament: (data: TournamentInput) => void
  updateTournament: (id: string, data: Partial<TournamentInput>) => void
  deleteTournament: (id: string) => void
  selectTournament: (id: string | null) => void
  
  // Round actions (within selected tournament)
  generateAllRounds: () => void
  clearRounds: () => void
  setCurrentRound: (index: number) => void
  nextRound: () => void
  previousRound: () => void
  
  // Game actions (within selected tournament)
  enterResult: (gameId: string, result: GameResult) => void
  clearResult: (gameId: string) => void
  
  // Round locking (within selected tournament)
  lockRound: (roundId: string) => void
  unlockRound: (roundId: string) => void
  
  // Helpers
  getSelectedTournament: () => Tournament | null
  getSelectedTournamentTeams: () => Team[]
  getSelectedTournamentPlayers: () => Player[]
}

// ============================================================================
// INITIAL STATE
// ============================================================================

const initialState: AppState = {
  teams: [],
  players: [],
  tournaments: [],
  selectedTournamentId: null,
  theme: 'light',
  language: 'en',
  sidebarCollapsed: false,
}

// ============================================================================
// STORE IMPLEMENTATION
// ============================================================================

export const useAppStore = create<AppStore>((set, get) => ({
  ...initialState,
  isInitialized: false,
  
  // ===========================================================================
  // INITIALIZATION
  // ===========================================================================
  
  initialize: async () => {
    try {
      // Load language preference
      const lang = initLanguage()
      
      // Load theme preference
      const savedTheme = localStorage.getItem('narxoz-chess-theme') as 'light' | 'dark' | null
      const theme = savedTheme || 'light'
      
      // Load sidebar preference
      const savedSidebar = localStorage.getItem('narxoz-chess-sidebar')
      const sidebarCollapsed = savedSidebar === 'collapsed'
      
      // Load app state from localStorage
      const savedState = localStorage.getItem('narxoz-chess-app-state')
      if (savedState) {
        const parsed = JSON.parse(savedState) as Partial<AppState>
        set({
          ...parsed,
          theme,
          language: lang,
          sidebarCollapsed,
          isInitialized: true,
        })
      } else {
        set({
          theme,
          language: lang,
          sidebarCollapsed,
          isInitialized: true,
        })
      }
      
      // Apply theme to document
      document.documentElement.setAttribute('data-theme', theme)
    } catch (error) {
      console.error('Failed to initialize store:', error)
      set({ isInitialized: true })
    }
  },
  
  // ===========================================================================
  // THEME MANAGEMENT
  // ===========================================================================
  
  setTheme: (theme) => {
    set({ theme })
    localStorage.setItem('narxoz-chess-theme', theme)
    document.documentElement.setAttribute('data-theme', theme)
  },
  
  toggleTheme: () => {
    const currentTheme = get().theme
    const newTheme = currentTheme === 'light' ? 'dark' : 'light'
    get().setTheme(newTheme)
  },
  
  // ===========================================================================
  // LANGUAGE MANAGEMENT
  // ===========================================================================
  
  setLanguage: (language) => {
    set({ language })
    setI18nLanguage(language)
  },
  
  // ===========================================================================
  // SIDEBAR
  // ===========================================================================
  
  toggleSidebar: () => {
    const collapsed = !get().sidebarCollapsed
    set({ sidebarCollapsed: collapsed })
    localStorage.setItem('narxoz-chess-sidebar', collapsed ? 'collapsed' : 'expanded')
  },
  
  setSidebarCollapsed: (collapsed) => {
    set({ sidebarCollapsed: collapsed })
    localStorage.setItem('narxoz-chess-sidebar', collapsed ? 'collapsed' : 'expanded')
  },
  
  // ===========================================================================
  // TEAM ACTIONS (GLOBAL)
  // ===========================================================================
  
  addTeam: (data) => {
    const team: Team = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
    }
    
    set((state) => ({
      teams: [...state.teams, team],
    }))
    saveState(get())
  },
  
  updateTeam: (id, data) => {
    set((state) => ({
      teams: state.teams.map((team) =>
        team.id === id ? { ...team, ...data } : team
      ),
    }))
    saveState(get())
  },
  
  deleteTeam: (id) => {
    set((state) => ({
      teams: state.teams.filter((team) => team.id !== id),
      // Also delete all players from this team
      players: state.players.filter((player) => player.teamId !== id),
      // Remove team from all tournaments
      tournaments: state.tournaments.map((tournament) => ({
        ...tournament,
        teamIds: tournament.teamIds.filter((teamId) => teamId !== id),
        // Clear rounds if this team was participating
        rounds: tournament.teamIds.includes(id) ? [] : tournament.rounds,
        currentRoundIndex: tournament.teamIds.includes(id) ? 0 : tournament.currentRoundIndex,
      })),
    }))
    saveState(get())
  },
  
  // ===========================================================================
  // PLAYER ACTIONS (GLOBAL)
  // ===========================================================================
  
  addPlayer: (data) => {
    const player: Player = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
    }
    
    set((state) => ({
      players: [...state.players, player],
    }))
    saveState(get())
  },
  
  updatePlayer: (id, data) => {
    set((state) => ({
      players: state.players.map((player) =>
        player.id === id ? { ...player, ...data } : player
      ),
    }))
    saveState(get())
  },
  
  deletePlayer: (id) => {
    const player = get().players.find((p) => p.id === id)
    if (!player) return
    
    set((state) => ({
      players: state.players.filter((p) => p.id !== id),
      // Clear rounds in tournaments that include this player's team
      tournaments: state.tournaments.map((tournament) =>
        tournament.teamIds.includes(player.teamId)
          ? { ...tournament, rounds: [], currentRoundIndex: 0 }
          : tournament
      ),
    }))
    saveState(get())
  },
  
  // ===========================================================================
  // TOURNAMENT ACTIONS
  // ===========================================================================
  
  createTournament: (data) => {
    const now = new Date().toISOString()
    const tournament: Tournament = {
      id: uuidv4(),
      ...data,
      rounds: [],
      currentRoundIndex: 0,
      createdAt: now,
      updatedAt: now,
    }
    
    set((state) => ({
      tournaments: [...state.tournaments, tournament],
      selectedTournamentId: tournament.id, // Auto-select new tournament
    }))
    saveState(get())
  },
  
  updateTournament: (id, data) => {
    set((state) => ({
      tournaments: state.tournaments.map((tournament) =>
        tournament.id === id
          ? { ...tournament, ...data, updatedAt: new Date().toISOString() }
          : tournament
      ),
    }))
    saveState(get())
  },
  
  deleteTournament: (id) => {
    set((state) => ({
      tournaments: state.tournaments.filter((t) => t.id !== id),
      selectedTournamentId:
        state.selectedTournamentId === id ? null : state.selectedTournamentId,
    }))
    saveState(get())
  },
  
  selectTournament: (id) => {
    set({ selectedTournamentId: id })
    localStorage.setItem('narxoz-chess-selected-tournament', id || '')
  },
  
  // ===========================================================================
  // ROUND ACTIONS
  // ===========================================================================
  
  generateAllRounds: () => {
    const { selectedTournamentId, tournaments } = get()
    if (!selectedTournamentId) return
    
    const tournament = tournaments.find((t) => t.id === selectedTournamentId)
    if (!tournament) return
    
    const teams = get().getSelectedTournamentTeams()
    const players = get().getSelectedTournamentPlayers()
    
    if (teams.length < 2) {
      console.warn('Need at least 2 teams to generate rounds')
      return
    }
    
    const rounds = generateRounds(teams, players)
    
    set((state) => ({
      tournaments: state.tournaments.map((t) =>
        t.id === selectedTournamentId
          ? { ...t, rounds, currentRoundIndex: 0 }
          : t
      ),
    }))
    saveState(get())
  },
  
  clearRounds: () => {
    const { selectedTournamentId } = get()
    if (!selectedTournamentId) return
    
    set((state) => ({
      tournaments: state.tournaments.map((t) =>
        t.id === selectedTournamentId
          ? { ...t, rounds: [], currentRoundIndex: 0 }
          : t
      ),
    }))
    saveState(get())
  },
  
  setCurrentRound: (index) => {
    const { selectedTournamentId, tournaments } = get()
    if (!selectedTournamentId) return
    
    const tournament = tournaments.find((t) => t.id === selectedTournamentId)
    if (!tournament || index < 0 || index >= tournament.rounds.length) return
    
    set((state) => ({
      tournaments: state.tournaments.map((t) =>
        t.id === selectedTournamentId ? { ...t, currentRoundIndex: index } : t
      ),
    }))
  },
  
  nextRound: () => {
    const tournament = get().getSelectedTournament()
    if (!tournament) return
    
    if (tournament.currentRoundIndex < tournament.rounds.length - 1) {
      get().setCurrentRound(tournament.currentRoundIndex + 1)
    }
  },
  
  previousRound: () => {
    const tournament = get().getSelectedTournament()
    if (!tournament) return
    
    if (tournament.currentRoundIndex > 0) {
      get().setCurrentRound(tournament.currentRoundIndex - 1)
    }
  },
  
  // ===========================================================================
  // GAME ACTIONS
  // ===========================================================================
  
  enterResult: (gameId, result) => {
    const { selectedTournamentId } = get()
    if (!selectedTournamentId) return
    
    set((state) => ({
      tournaments: state.tournaments.map((tournament) =>
        tournament.id === selectedTournamentId
          ? {
              ...tournament,
              rounds: tournament.rounds.map((round) => ({
                ...round,
                matches: round.matches.map((match) => ({
                  ...match,
                  games: match.games.map((game) =>
                    game.id === gameId ? { ...game, result } : game
                  ),
                })),
              })),
            }
          : tournament
      ),
    }))
    saveState(get())
  },
  
  clearResult: (gameId) => {
    const { selectedTournamentId } = get()
    if (!selectedTournamentId) return
    
    set((state) => ({
      tournaments: state.tournaments.map((tournament) =>
        tournament.id === selectedTournamentId
          ? {
              ...tournament,
              rounds: tournament.rounds.map((round) => ({
                ...round,
                matches: round.matches.map((match) => ({
                  ...match,
                  games: match.games.map((game) =>
                    game.id === gameId ? { ...game, result: null } : game
                  ),
                })),
              })),
            }
          : tournament
      ),
    }))
    saveState(get())
  },
  
  // ===========================================================================
  // ROUND LOCKING
  // ===========================================================================
  
  lockRound: (roundId) => {
    const { selectedTournamentId } = get()
    if (!selectedTournamentId) return
    
    set((state) => ({
      tournaments: state.tournaments.map((tournament) =>
        tournament.id === selectedTournamentId
          ? {
              ...tournament,
              rounds: tournament.rounds.map((round) =>
                round.id === roundId ? { ...round, isLocked: true } : round
              ),
            }
          : tournament
      ),
    }))
    saveState(get())
  },
  
  unlockRound: (roundId) => {
    const { selectedTournamentId } = get()
    if (!selectedTournamentId) return
    
    set((state) => ({
      tournaments: state.tournaments.map((tournament) =>
        tournament.id === selectedTournamentId
          ? {
              ...tournament,
              rounds: tournament.rounds.map((round) =>
                round.id === roundId ? { ...round, isLocked: false } : round
              ),
            }
          : tournament
      ),
    }))
    saveState(get())
  },
  
  // ===========================================================================
  // HELPERS
  // ===========================================================================
  
  getSelectedTournament: () => {
    const { selectedTournamentId, tournaments } = get()
    if (!selectedTournamentId) return null
    return tournaments.find((t) => t.id === selectedTournamentId) || null
  },
  
  getSelectedTournamentTeams: () => {
    const tournament = get().getSelectedTournament()
    if (!tournament) return []
    
    const { teams } = get()
    return tournament.teamIds
      .map((teamId) => teams.find((t) => t.id === teamId))
      .filter((t): t is Team => t !== undefined)
  },
  
  getSelectedTournamentPlayers: () => {
    const tournamentTeams = get().getSelectedTournamentTeams()
    const teamIds = new Set(tournamentTeams.map((t) => t.id))
    
    const { players } = get()
    return players.filter((p) => teamIds.has(p.teamId))
  },
}))

// ============================================================================
// PERSISTENCE HELPER
// ============================================================================

function saveState(state: AppStore): void {
  const { teams, players, tournaments, selectedTournamentId } = state
  
  const appState: AppState = {
    teams,
    players,
    tournaments,
    selectedTournamentId,
    theme: state.theme,
    language: state.language,
    sidebarCollapsed: state.sidebarCollapsed,
  }
  
  try {
    localStorage.setItem('narxoz-chess-app-state', JSON.stringify(appState, null, 2))
  } catch (error) {
    console.error('Failed to save app state:', error)
  }
}
