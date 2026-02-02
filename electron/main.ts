import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import path from 'path'
import fs from 'fs'

// Determine if we're in development
const isDev = !app.isPackaged

let mainWindow: BrowserWindow | null = null
let standingsWindow: BrowserWindow | null = null
let roundWindow: BrowserWindow | null = null

// Get the user data path for storing tournament data
const userDataPath = app.getPath('userData')
const tournamentFilePath = path.join(userDataPath, 'tournament.json')

// Get the project root path (where db.json will be saved)
// In development, this is the project directory
// In production, we'll use the same directory as the executable
const getProjectRoot = () => {
  if (isDev) {
    // In development, __dirname is dist-electron, so go up one level to project root
    // But we want to save in the actual project source directory
    // Get the directory where package.json is (project root)
    const currentDir = __dirname // dist-electron
    const projectRoot = path.resolve(currentDir, '..')
    return projectRoot
  } else {
    // In production, use the app directory (where the .exe is)
    return path.dirname(app.getPath('exe'))
  }
}

const dbJsonPath = path.join(getProjectRoot(), 'db.json')

// Log the path for debugging
console.log('=== DB.JSON PATH DEBUG ===')
console.log('isDev:', isDev)
console.log('__dirname:', __dirname)
console.log('Project root:', getProjectRoot())
console.log('db.json will be saved to:', dbJsonPath)
console.log('===========================')

function createMainWindow() {
  const windowIcon =
    process.platform === 'win32'
      ? path.join(__dirname, '../public/icon.ico')
      : path.join(__dirname, '../public/logo.png')

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 700,
    title: 'Narxoz Chess',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: windowIcon,
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
    // Close other windows when main window closes
    if (standingsWindow) standingsWindow.close()
    if (roundWindow) roundWindow.close()
    app.quit()
  })
}

function createStandingsWindow() {
  if (standingsWindow && !standingsWindow.isDestroyed()) {
    standingsWindow.focus()
    return
  }

  standingsWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'Narxoz Chess - Live Standings',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    standingsWindow.loadURL('http://localhost:5173/#/standings-window')
  } else {
    standingsWindow.loadFile(path.join(__dirname, '../dist/index.html'), {
      hash: '/standings-window',
    })
  }

  // Send initial state when window is ready
  standingsWindow.webContents.once('did-finish-load', () => {
    console.log('Standings window loaded, sending initial state')
    // Request current tournament state from main window if needed
    // The window will load from workspace store via initialize()
  })

  standingsWindow.on('closed', () => {
    standingsWindow = null
  })
}

function createRoundWindow() {
  if (roundWindow && !roundWindow.isDestroyed()) {
    roundWindow.focus()
    return
  }

  roundWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 800,
    minHeight: 600,
    title: 'Narxoz Chess - Current Round',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    roundWindow.loadURL('http://localhost:5173/#/round-window')
  } else {
    roundWindow.loadFile(path.join(__dirname, '../dist/index.html'), {
      hash: '/round-window',
    })
  }

  // Send initial state when window is ready
  roundWindow.webContents.once('did-finish-load', () => {
    console.log('Round window loaded, sending initial state')
    // Request current tournament state from main window if needed
    // The window will load from workspace store via initialize()
  })

  roundWindow.on('closed', () => {
    roundWindow = null
  })
}

// Broadcast state to all windows
function broadcastState(state: unknown) {
  const windows = [mainWindow, standingsWindow, roundWindow]
  windows.forEach((win) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('tournament:state-update', state)
    }
  })
}

// IPC Handlers
ipcMain.handle('tournament:save', async (_, data: string) => {
  try {
    fs.writeFileSync(tournamentFilePath, data, 'utf-8')
    broadcastState(JSON.parse(data))
    return { success: true }
  } catch (error) {
    console.error('Failed to save tournament:', error)
    return { success: false, error: String(error) }
  }
})

ipcMain.handle('tournament:load', async () => {
  try {
    if (fs.existsSync(tournamentFilePath)) {
      const data = fs.readFileSync(tournamentFilePath, 'utf-8')
      return { success: true, data: JSON.parse(data) }
    }
    return { success: true, data: null }
  } catch (error) {
    console.error('Failed to load tournament:', error)
    return { success: false, error: String(error) }
  }
})

// Workspace database operations (db.json in project root)
ipcMain.handle('workspace:save', async (_, data: string) => {
  try {
    const projectRoot = getProjectRoot()
    console.log('Saving db.json - Project root:', projectRoot)
    console.log('Saving db.json - Full path:', dbJsonPath)

    // Ensure directory exists
    if (!fs.existsSync(projectRoot)) {
      fs.mkdirSync(projectRoot, { recursive: true })
      console.log('Created project root directory:', projectRoot)
    }

    // Write the file
    fs.writeFileSync(dbJsonPath, data, 'utf-8')

    // Verify it was written
    if (fs.existsSync(dbJsonPath)) {
      const stats = fs.statSync(dbJsonPath)
      console.log('✓ Successfully saved db.json to:', dbJsonPath)
      console.log('  File size:', stats.size, 'bytes')
    } else {
      console.error('✗ File was not created! Path:', dbJsonPath)
    }
    return { success: true }
  } catch (error) {
    console.error('✗ Failed to save workspace db.json:', error)
    return { success: false, error: String(error) }
  }
})

ipcMain.handle('workspace:load', async () => {
  try {
    if (fs.existsSync(dbJsonPath)) {
      const data = fs.readFileSync(dbJsonPath, 'utf-8')
      return { success: true, data: JSON.parse(data) }
    }
    return { success: true, data: null }
  } catch (error) {
    console.error('Failed to load workspace db.json:', error)
    return { success: false, error: String(error) }
  }
})

// Broadcast without touching disk (for true live windows)
ipcMain.handle('tournament:broadcast', async (_evt, state: unknown) => {
  try {
    broadcastState(state)
    return { success: true }
  } catch (error) {
    console.error('Failed to broadcast state:', error)
    return { success: false, error: String(error) }
  }
})

ipcMain.handle('tournament:export', async (_, data: string) => {
  try {
    const result = await dialog.showSaveDialog({
      title: 'Экспорт турнира',
      defaultPath: 'tournament-backup.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })

    if (!result.canceled && result.filePath) {
      fs.writeFileSync(result.filePath, data, 'utf-8')
      return { success: true, path: result.filePath }
    }
    return { success: false, canceled: true }
  } catch (error) {
    return { success: false, error: String(error) }
  }
})

ipcMain.handle('tournament:import', async () => {
  try {
    const result = await dialog.showOpenDialog({
      title: 'Импорт турнира',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    })

    if (!result.canceled && result.filePaths.length > 0) {
      const data = fs.readFileSync(result.filePaths[0], 'utf-8')
      return { success: true, data: JSON.parse(data) }
    }
    return { success: false, canceled: true }
  } catch (error) {
    return { success: false, error: String(error) }
  }
})

ipcMain.handle('window:open-standings', async () => {
  try {
    console.log('IPC: Opening standings window')
    createStandingsWindow()
    console.log('IPC: Standings window created')
    return { success: true }
  } catch (error) {
    console.error('IPC: Failed to open standings window:', error)
    return { success: false, error: String(error) }
  }
})

ipcMain.handle('window:open-round', async () => {
  try {
    console.log('IPC: Opening round window')
    createRoundWindow()
    console.log('IPC: Round window created')
    return { success: true }
  } catch (error) {
    console.error('IPC: Failed to open round window:', error)
    return { success: false, error: String(error) }
  }
})

ipcMain.handle('pdf:save', async (_, pdfData: Uint8Array, defaultName: string) => {
  try {
    const result = await dialog.showSaveDialog({
      title: 'Сохранить PDF',
      defaultPath: defaultName,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })

    if (!result.canceled && result.filePath) {
      fs.writeFileSync(result.filePath, Buffer.from(pdfData))
      return { success: true, path: result.filePath }
    }
    return { success: false, canceled: true }
  } catch (error) {
    return { success: false, error: String(error) }
  }
})

app.whenReady().then(() => {
  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
