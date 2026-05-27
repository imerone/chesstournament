// ============================================================================
// STORAGE MODULE — Web-Only (localStorage)
// ============================================================================
//
// Handles persistence of tournament data using localStorage.
// Provides an abstraction layer for future migration to IndexedDB or API.
// ============================================================================

import type { TournamentState, TournamentExport } from '../types'

const STORAGE_KEY = 'curius-tournament'
const EXPORT_VERSION = '1.0'

// ============================================================================
// SAVE TOURNAMENT
// ============================================================================

/**
 * Save tournament state to localStorage
 */
export async function saveTournament(state: TournamentState): Promise<void> {
  try {
    const data = JSON.stringify(state, null, 2)
    localStorage.setItem(STORAGE_KEY, data)
  } catch (error) {
    console.error('Error saving tournament:', error)
  }
}

// ============================================================================
// LOAD TOURNAMENT
// ============================================================================

/**
 * Load tournament state from localStorage
 */
export async function loadTournament(): Promise<TournamentState | null> {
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
 * Export tournament — triggers browser file download
 */
export async function exportTournament(state: TournamentState): Promise<{ success: boolean; path?: string }> {
  const exportData: TournamentExport = {
    exportVersion: EXPORT_VERSION,
    exportDate: new Date().toISOString(),
    state,
  }

  const data = JSON.stringify(exportData, null, 2)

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

/**
 * Import tournament — opens file picker dialog
 */
export async function importTournament(): Promise<{ success: boolean; state?: TournamentState }> {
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

// ============================================================================
// CLEAR DATA
// ============================================================================

/**
 * Clear all tournament data
 */
export async function clearTournament(): Promise<void> {
  localStorage.removeItem(STORAGE_KEY)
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
  if (saveTimeout) {
    clearTimeout(saveTimeout)
  }

  saveTimeout = setTimeout(() => {
    saveTournament(state)
    saveTimeout = null
  }, DEBOUNCE_MS)
}
