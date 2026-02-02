// ============================================================================
// TOURNAMENT STORE - Zustand State Management
// ============================================================================

import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import type {
  Tournament,
  TournamentInput,
  Team,
  TeamInput,
  Player,
  PlayerInput,
  Round,
  GameResult,
  TournamentState,
} from '../types'
import { generateRounds } from '../lib/roundRobin'
import { autoSave, loadTournament, saveTournament } from '../lib/storage'
import { ru } from '../i18n/ru'

// ============================================================================
// STORE INTERFACE
// ============================================================================

interface TournamentStore extends TournamentState {
  // Initialization
  initialize: () => Promise<void>
  isInitialized: boolean
  lastError: string | null
  clearError: () => void
  
  // Tournament actions
  createTournament: (data: TournamentInput) => void
  updateTournament: (data: Partial<TournamentInput>) => void
  deleteTournament: () => void
  
  // Team actions
  addTeam: (data: TeamInput) => void
  updateTeam: (id: string, data: Partial<TeamInput>) => void
  deleteTeam: (id: string) => void
  
  // Player actions
  addPlayer: (data: PlayerInput) => void
  updatePlayer: (id: string, data: Partial<PlayerInput>) => void
  deletePlayer: (id: string) => void
  
  // Round actions
  generateAllRounds: () => void
  clearRounds: () => void
  setCurrentRound: (index: number) => void
  nextRound: () => void
  previousRound: () => void
  
  // Game actions
  enterResult: (gameId: string, result: GameResult) => void
  clearResult: (gameId: string) => void
  
  // Round locking
  lockRound: (roundId: string) => void
  unlockRound: (roundId: string) => void
  
  // Data management
  resetAll: () => void
  importState: (state: TournamentState) => void
  getState: () => TournamentState
}

// ============================================================================
// INITIAL STATE
// ============================================================================

const initialState: TournamentState = {
  tournament: null,
  teams: [],
  players: [],
  rounds: [],
  currentRoundIndex: 0,
}

function getTeamDeskNumbers(players: Player[], teamId: string): number[] {
  return [...new Set(players.filter((p) => p.teamId === teamId).map((p) => p.deskNumber))].sort(
    (a, b) => a - b
  )
}

function isSequentialFromOne(nums: number[]): boolean {
  if (nums.length === 0) return false
  for (let i = 0; i < nums.length; i++) {
    if (nums[i] !== i + 1) return false
  }
  return true
}

function validateDeskSetup(teams: Team[], players: Player[]): string | null {
  if (teams.length < 2) return ru.validation.minTeamsRequired
  if (teams.some((t) => getTeamDeskNumbers(players, t.id).length === 0)) return ru.validation.minPlayers

  // All teams must have identical desk sets: 1..N with no gaps
  const first = getTeamDeskNumbers(players, teams[0].id)
  if (!isSequentialFromOne(first)) return ru.validation.invalidDeskSet

  for (const team of teams.slice(1)) {
    const desks = getTeamDeskNumbers(players, team.id)
    if (desks.length !== first.length) return ru.validation.deskSetMismatch
    if (!isSequentialFromOne(desks)) return ru.validation.invalidDeskSet
    for (let i = 0; i < first.length; i++) {
      if (desks[i] !== first[i]) return ru.validation.deskSetMismatch
    }
  }

  return null
}

function findRoundByGameId(rounds: Round[], gameId: string): Round | null {
  for (const round of rounds) {
    for (const match of round.matches) {
      if (match.games.some((g) => g.id === gameId)) return round
    }
  }
  return null
}

// ============================================================================
// STORE IMPLEMENTATION
// ============================================================================

export const useTournamentStore = create<TournamentStore>((set, get) => ({
  ...initialState,
  isInitialized: false,
  lastError: null,
  clearError: () => set({ lastError: null }),
  
  // ===========================================================================
  // INITIALIZATION
  // ===========================================================================
  
  initialize: async () => {
    try {
      const savedState = await loadTournament()
      if (savedState) {
        set({
          ...savedState,
          isInitialized: true,
        })
      } else {
        set({ isInitialized: true })
      }
    } catch (error) {
      console.error('Failed to initialize store:', error)
      set({ isInitialized: true })
    }
  },
  
  // ===========================================================================
  // TOURNAMENT ACTIONS
  // ===========================================================================
  
  createTournament: (data: TournamentInput) => {
    const now = new Date().toISOString()
    const tournament: Tournament = {
      id: uuidv4(),
      ...data,
      rounds: [],
      currentRoundIndex: 0,
      createdAt: now,
      updatedAt: now,
    }
    
    set({ tournament })
    autoSave(get().getState())
  },
  
  updateTournament: (data: Partial<TournamentInput>) => {
    set((state) => {
      if (!state.tournament) return state
      
      return {
        tournament: {
          ...state.tournament,
          ...data,
          updatedAt: new Date().toISOString(),
        },
      }
    })
    autoSave(get().getState())
  },
  
  deleteTournament: () => {
    set(initialState)
    autoSave(get().getState())
  },
  
  // ===========================================================================
  // TEAM ACTIONS
  // ===========================================================================
  
  addTeam: (data: TeamInput) => {
    const team: Team = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
    }
    
    set((state) => ({
      teams: [...state.teams, team],
    }))
    autoSave(get().getState())
  },
  
  updateTeam: (id: string, data: Partial<TeamInput>) => {
    set((state) => ({
      teams: state.teams.map((team) =>
        team.id === id ? { ...team, ...data } : team
      ),
    }))
    autoSave(get().getState())
  },
  
  deleteTeam: (id: string) => {
    set((state) => ({
      teams: state.teams.filter((team) => team.id !== id),
      // Also delete all players from this team
      players: state.players.filter((player) => player.teamId !== id),
      // Clear rounds since they may reference deleted team
      rounds: [],
      currentRoundIndex: 0,
    }))
    autoSave(get().getState())
  },
  
  // ===========================================================================
  // PLAYER ACTIONS
  // ===========================================================================
  
  addPlayer: (data: PlayerInput) => {
    // Desk numbers are immutable and must be explicitly provided by registration.
    // Enforce uniqueness within team.
    const { players } = get()
    if (data.deskNumber < 1 || !Number.isFinite(data.deskNumber)) {
      set({ lastError: ru.validation.invalidDeskSet })
      return
    }
    const exists = players.some((p) => p.teamId === data.teamId && p.deskNumber === data.deskNumber)
    if (exists) {
      set({ lastError: ru.validation.deskNumberTaken })
      return
    }

    const player: Player = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
    }
    
    set((state) => ({
      players: [...state.players, player],
      lastError: null,
    }))
    autoSave(get().getState())
  },
  
  updatePlayer: (id: string, data: Partial<PlayerInput>) => {
    // Desk numbers are IMMUTABLE. Team membership is also treated as immutable.
    const { deskNumber: _deskNumber, teamId: _teamId, ...allowed } = data
    set((state) => ({
      players: state.players.map((player) =>
        player.id === id ? { ...player, ...allowed } : player
      ),
    }))
    autoSave(get().getState())
  },
  
  deletePlayer: (id: string) => {
    set((state) => ({
      players: state.players.filter((player) => player.id !== id),
      // Clear rounds since they may reference deleted player
      rounds: [],
      currentRoundIndex: 0,
    }))
    autoSave(get().getState())
  },
  
  // ===========================================================================
  // ROUND ACTIONS
  // ===========================================================================
  
  generateAllRounds: () => {
    const { teams, players } = get()
    
    if (teams.length < 2) {
      set({ lastError: ru.validation.minTeamsRequired })
      return
    }

    const validationError = validateDeskSetup(teams, players)
    if (validationError) {
      set({ lastError: validationError })
      return
    }
    
    const rounds = generateRounds(teams, players)
    
    set({
      rounds,
      currentRoundIndex: 0,
      lastError: null,
    })
    autoSave(get().getState())
  },
  
  clearRounds: () => {
    set({
      rounds: [],
      currentRoundIndex: 0,
    })
    autoSave(get().getState())
  },
  
  setCurrentRound: (index: number) => {
    const { rounds } = get()
    if (index >= 0 && index < rounds.length) {
      set({ currentRoundIndex: index })
    }
  },
  
  nextRound: () => {
    const { currentRoundIndex, rounds } = get()
    if (currentRoundIndex < rounds.length - 1) {
      set({ currentRoundIndex: currentRoundIndex + 1 })
    }
  },
  
  previousRound: () => {
    const { currentRoundIndex } = get()
    if (currentRoundIndex > 0) {
      set({ currentRoundIndex: currentRoundIndex - 1 })
    }
  },
  
  // ===========================================================================
  // GAME ACTIONS
  // ===========================================================================
  
  enterResult: (gameId: string, result: GameResult) => {
    const currentRounds = get().rounds
    const owningRound = findRoundByGameId(currentRounds, gameId)
    if (owningRound?.isLocked) {
      set({ lastError: ru.validation.cannotModifyLocked })
      return
    }

    set((state) => ({
      rounds: state.rounds.map((round) => ({
        ...round,
        matches: round.matches.map((match) => ({
          ...match,
          games: match.games.map((game) =>
            game.id === gameId ? { ...game, result } : game
          ),
        })),
      })),
      lastError: null,
    }))
    autoSave(get().getState())
  },
  
  clearResult: (gameId: string) => {
    const currentRounds = get().rounds
    const owningRound = findRoundByGameId(currentRounds, gameId)
    if (owningRound?.isLocked) {
      set({ lastError: ru.validation.cannotModifyLocked })
      return
    }

    set((state) => ({
      rounds: state.rounds.map((round) => ({
        ...round,
        matches: round.matches.map((match) => ({
          ...match,
          games: match.games.map((game) =>
            game.id === gameId ? { ...game, result: null } : game
          ),
        })),
      })),
      lastError: null,
    }))
    autoSave(get().getState())
  },
  
  // ===========================================================================
  // ROUND LOCKING
  // ===========================================================================
  
  lockRound: (roundId: string) => {
    set((state) => ({
      rounds: state.rounds.map((round) =>
        round.id === roundId ? { ...round, isLocked: true } : round
      ),
    }))
    autoSave(get().getState())
  },
  
  unlockRound: (roundId: string) => {
    set((state) => ({
      rounds: state.rounds.map((round) =>
        round.id === roundId ? { ...round, isLocked: false } : round
      ),
    }))
    autoSave(get().getState())
  },
  
  // ===========================================================================
  // DATA MANAGEMENT
  // ===========================================================================
  
  resetAll: () => {
    set(initialState)
    autoSave(get().getState())
  },
  
  importState: (state: TournamentState) => {
    set(state)
    saveTournament(state)
  },
  
  getState: (): TournamentState => {
    const { tournament, teams, players, rounds, currentRoundIndex } = get()
    return { tournament, teams, players, rounds, currentRoundIndex }
  },
}))

// ============================================================================
// SELECTORS
// ============================================================================

export const selectCurrentRound = (state: TournamentStore): Round | null => {
  const { rounds, currentRoundIndex } = state
  return rounds[currentRoundIndex] || null
}

export const selectTeamById = (state: TournamentStore, id: string): Team | undefined => {
  return state.teams.find((t) => t.id === id)
}

export const selectPlayerById = (state: TournamentStore, id: string): Player | undefined => {
  return state.players.find((p) => p.id === id)
}

export const selectPlayersByTeam = (state: TournamentStore, teamId: string): Player[] => {
  return state.players
    .filter((p) => p.teamId === teamId)
    .sort((a, b) => a.deskNumber - b.deskNumber)
}

export const selectDeskNumbers = (state: TournamentStore): number[] => {
  return [...new Set(state.players.map((p) => p.deskNumber))].sort((a, b) => a - b)
}
