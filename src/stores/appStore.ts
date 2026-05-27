import { create } from 'zustand'

export type Tournament = {
  id: string
  name: string
  venue?: string
  date?: string
}

interface AppStore {
  isInitialized: boolean
  theme: 'light' | 'dark'
  language: string

  sidebarCollapsed: boolean

  tournaments: Tournament[]
  selectedTournamentId: string | null

  initialize: () => Promise<void>
  toggleTheme: () => void
  toggleSidebar: () => void

  setLanguage: (lang: string) => void

  addTournament: (t: Tournament) => void
  selectTournament: (id: string) => void
  getSelectedTournament: () => Tournament | null
}

export const useAppStore = create<AppStore>((set, get) => ({
  isInitialized: true,
  theme: 'light',
  language: 'en',
  sidebarCollapsed: false,

  tournaments: [],
  selectedTournamentId: null,

  initialize: async () => {
    set({ isInitialized: true })
  },

  toggleTheme: () =>
    set((state) => ({
      theme: state.theme === 'light' ? 'dark' : 'light',
    })),

  toggleSidebar: () =>
    set((state) => ({
      sidebarCollapsed: !state.sidebarCollapsed,
    })),

  setLanguage: (lang) => set({ language: lang }),

  addTournament: (tournament) =>
    set((state) => ({
      tournaments: [...state.tournaments, tournament],
    })),

  selectTournament: (id) =>
    set({ selectedTournamentId: id }),

  getSelectedTournament: () => {
    const state = get()
    return (
      state.tournaments.find((t) => t.id === state.selectedTournamentId) ||
      null
    )
  },
}))