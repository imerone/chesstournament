import { contextBridge, ipcRenderer } from 'electron'

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Tournament data operations
  saveTournament: (data: string) => ipcRenderer.invoke('tournament:save', data),
  loadTournament: () => ipcRenderer.invoke('tournament:load'),
  exportTournament: (data: string) => ipcRenderer.invoke('tournament:export', data),
  importTournament: () => ipcRenderer.invoke('tournament:import'),
  broadcastTournament: (state: unknown) => ipcRenderer.invoke('tournament:broadcast', state),

  // Workspace database operations (db.json)
  saveWorkspace: (data: string) => ipcRenderer.invoke('workspace:save', data),
  loadWorkspace: () => ipcRenderer.invoke('workspace:load'),

  // Window operations
  openStandingsWindow: () => ipcRenderer.invoke('window:open-standings'),
  openRoundWindow: () => ipcRenderer.invoke('window:open-round'),

  // PDF operations
  savePDF: (pdfData: Uint8Array, defaultName: string) =>
    ipcRenderer.invoke('pdf:save', pdfData, defaultName),

  // Listen for state updates from main process
  onStateUpdate: (callback: (state: unknown) => void) => {
    ipcRenderer.on('tournament:state-update', (_, state) => callback(state))
  },

  // Remove listener
  removeStateUpdateListener: () => {
    ipcRenderer.removeAllListeners('tournament:state-update')
  },
})
