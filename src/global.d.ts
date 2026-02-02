// Global type declarations for Electron API

interface ElectronAPI {
  saveTournament: (data: string) => Promise<{ success: boolean; error?: string }>
  loadTournament: () => Promise<{ success: boolean; data?: unknown; error?: string }>
  exportTournament: (data: string) => Promise<{ success: boolean; path?: string; error?: string; canceled?: boolean }>
  importTournament: () => Promise<{ success: boolean; data?: unknown; error?: string; canceled?: boolean }>
  broadcastTournament: (state: unknown) => Promise<{ success: boolean; error?: string }>
  saveWorkspace: (data: string) => Promise<{ success: boolean; error?: string }>
  loadWorkspace: () => Promise<{ success: boolean; data?: unknown; error?: string }>
  openStandingsWindow: () => Promise<void>
  openRoundWindow: () => Promise<void>
  savePDF: (pdfData: Uint8Array, defaultName: string) => Promise<{ success: boolean; path?: string; error?: string; canceled?: boolean }>
  onStateUpdate: (callback: (state: unknown) => void) => void
  removeStateUpdateListener: () => void
  onTournamentUpdate: (callback: (data: any) => void) => () => void
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI
  }
}

export { }
