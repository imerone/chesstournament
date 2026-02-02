// ============================================================================
// STORAGE MODULE
// ============================================================================
// 
// Handles persistence of tournament data using Electron's file system
// or localStorage as fallback for web development.
// ============================================================================

import type { TournamentState, TournamentExport } from '../types'

const STORAGE_KEY = 'narxoz-chess-tournament'
const EXPORT_VERSION = '1.0'

// Check if we're running in Electron
const isElectron = typeof window !== 'undefined' && window.electronAPI !== undefined

// ============================================================================
// SAVE TOURNAMENT
// ============================================================================

/**
 * Save tournament state to persistent storage
 */
export async function saveTournament(state: TournamentState): Promise<void> {
  const data = JSON.stringify(state, null, 2)
  
  if (isElectron && window.electronAPI) {
    try {
      const result = await window.electronAPI.saveTournament(data)
      if (!result.success) {
        console.error('Failed to save tournament:', result.error)
        // Fallback to localStorage
        localStorage.setItem(STORAGE_KEY, data)
      }
    } catch (error) {
      console.error('Error saving tournament:', error)
      localStorage.setItem(STORAGE_KEY, data)
    }
  } else {
    // Web fallback
    localStorage.setItem(STORAGE_KEY, data)
  }
}

// ============================================================================
// LOAD TOURNAMENT
// ============================================================================

/**
 * Load tournament state from persistent storage
 */
export async function loadTournament(): Promise<TournamentState | null> {
  if (isElectron && window.electronAPI) {
    try {
      const result = await window.electronAPI.loadTournament()
      if (result.success && result.data) {
        return result.data as TournamentState
      }
    } catch (error) {
      console.error('Error loading tournament from file:', error)
    }
  }
  
  // Fallback to localStorage
  try {
    const data = localStorage.getItem(STORAGE_KEY)
    if (data) {
      return JSON.parse(data) as TournamentState
    }
  } catch (error) {
    console.error('Error loading tournament from localStorage:', error)
  }
  
  return null
}

// ============================================================================
// EXPORT / IMPORT
// ============================================================================

/**
 * Export tournament to a file (user selects location)
 */
export async function exportTournament(state: TournamentState): Promise<{ success: boolean; path?: string }> {
  const exportData: TournamentExport = {
    exportVersion: EXPORT_VERSION,
    exportDate: new Date().toISOString(),
    state,
  }
  
  const data = JSON.stringify(exportData, null, 2)
  
  if (isElectron && window.electronAPI) {
    try {
      const result = await window.electronAPI.exportTournament(data)
      return { success: result.success && !result.canceled, path: result.path }
    } catch (error) {
      console.error('Error exporting tournament:', error)
      return { success: false }
    }
  } else {
    // Web fallback - download as file
    try {
      const blob = new Blob([data], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `tournament-backup-${new Date().toISOString().split('T')[0]}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      return { success: true }
    } catch (error) {
      console.error('Error downloading tournament:', error)
      return { success: false }
    }
  }
}

/**
 * Import tournament from a file
 */
export async function importTournament(): Promise<{ success: boolean; state?: TournamentState }> {
  if (isElectron && window.electronAPI) {
    try {
      const result = await window.electronAPI.importTournament()
      if (result.success && result.data) {
        const importData = result.data as TournamentExport
        // Validate version compatibility if needed
        if (importData.exportVersion && importData.state) {
          return { success: true, state: importData.state }
        }
        // Handle legacy format (direct state)
        return { success: true, state: result.data as TournamentState }
      }
      return { success: false }
    } catch (error) {
      console.error('Error importing tournament:', error)
      return { success: false }
    }
  } else {
    // Web fallback - file input
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.json'
      input.onchange = async (e) => {
        const file = (e.target as HTMLInputElement).files?.[0]
        if (!file) {
          resolve({ success: false })
          return
        }
        
        try {
          const text = await file.text()
          const data = JSON.parse(text)
          
          // Check if it's an export format or direct state
          if (data.exportVersion && data.state) {
            resolve({ success: true, state: data.state as TournamentState })
          } else {
            resolve({ success: true, state: data as TournamentState })
          }
        } catch (error) {
          console.error('Error reading file:', error)
          resolve({ success: false })
        }
      }
      input.click()
    })
  }
}

// ============================================================================
// CLEAR DATA
// ============================================================================

/**
 * Clear all tournament data
 */
export async function clearTournament(): Promise<void> {
  localStorage.removeItem(STORAGE_KEY)
  
  // For Electron, save an empty state
  if (isElectron) {
    const emptyState: TournamentState = {
      tournament: null,
      teams: [],
      players: [],
      rounds: [],
      currentRoundIndex: 0,
    }
    await saveTournament(emptyState)
  }
}

// ============================================================================
// AUTO-SAVE DEBOUNCE
// ============================================================================

let saveTimeout: ReturnType<typeof setTimeout> | null = null
const DEBOUNCE_MS = 500

/**
 * Auto-save with debouncing to avoid excessive writes
 */
export function autoSave(state: TournamentState): void {
  // Broadcast immediately for live windows (Electron only).
  if (isElectron && window.electronAPI?.broadcastTournament) {
    window.electronAPI.broadcastTournament(state).catch((error) => {
      console.error('Error broadcasting tournament:', error)
    })
  }

  if (saveTimeout) {
    clearTimeout(saveTimeout)
  }
  
  saveTimeout = setTimeout(() => {
    saveTournament(state)
    saveTimeout = null
  }, DEBOUNCE_MS)
}
