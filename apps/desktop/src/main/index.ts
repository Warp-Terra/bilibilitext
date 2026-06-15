import { app, BrowserWindow, shell, ipcMain } from 'electron'
import { join } from 'path'
import { spawn, type ChildProcess } from 'child_process'
import { randomBytes } from 'crypto'
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'fs'

let mainWindow: BrowserWindow | null = null
let backendProcess: ChildProcess | null = null
let backendPort: number = 0
let backendToken: string = ''

const IS_DEV = process.env.NODE_ENV === 'development' || !app.isPackaged

function getBackendPort(): number {
  return 48765 + Math.floor(Math.random() * 1000)
}

function generateToken(): string {
  return randomBytes(16).toString('hex')
}

function getAppRoot(): string {
  if (app.isPackaged) {
    return process.resourcesPath
  }
  return join(__dirname, '..', '..')
}

function getDataDir(): string {
  const appRoot = getAppRoot()
  const dataDir = join(appRoot, 'data')
  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true })
  }
  return dataDir
}

function getBinDir(): string {
  const appRoot = getAppRoot()
  return join(appRoot, 'bin')
}

function startBackend(): void {
  backendPort = getBackendPort()
  backendToken = generateToken()

  const dataDir = getDataDir()
  const binDir = getBinDir()
  const appRoot = getAppRoot()

  const backendExe = IS_DEV
    ? join(appRoot, '..', 'backend', '.venv', 'bin', 'python3')
    : join(appRoot, 'backend', 'bili2text-backend.exe')

  const backendArgs = IS_DEV
    ? ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(backendPort)]
    : []

  const env = {
    ...process.env,
    B2T_APP_DIR: appRoot,
    B2T_DATA_DIR: dataDir,
    B2T_BIN_DIR: binDir,
    B2T_MODELS_DIR: join(appRoot, 'models'),
    B2T_API_TOKEN: backendToken
  }

  const cwd = join(appRoot, '..', 'backend')

  if (IS_DEV) {
    backendProcess = spawn(backendExe, backendArgs, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    })
  } else {
    backendProcess = spawn(backendExe, [], {
      env: {
        ...env,
        PORT: String(backendPort)
      },
      stdio: ['ignore', 'pipe', 'pipe']
    })
  }

  if (backendProcess.stdout) {
    backendProcess.stdout.on('data', (data: Buffer) => {
      console.log(`[backend] ${data.toString().trim()}`)
    })
  }
  if (backendProcess.stderr) {
    backendProcess.stderr.on('data', (data: Buffer) => {
      console.error(`[backend] ${data.toString().trim()}`)
    })
  }
  backendProcess.on('error', (err: Error) => {
    console.error('Failed to start backend:', err.message)
  })
  backendProcess.on('exit', (code: number | null) => {
    console.log(`Backend exited with code ${code}`)
    backendProcess = null
  })

  const tmpFile = join(dataDir, '.backend')
  writeFileSync(tmpFile, JSON.stringify({ port: backendPort, token: backendToken }))
}

function stopBackend(): void {
  if (backendProcess) {
    backendProcess.kill()
    backendProcess = null
  }
  const dataDir = getDataDir()
  const tmpFile = join(dataDir, '.backend')
  try {
    unlinkSync(tmpFile)
  } catch {
    // ignore
  }
}

function getBackendInfo(): { port: number; token: string } {
  return { port: backendPort, token: backendToken }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 900,
    minHeight: 640,
    title: 'Bili2Text',
    webPreferences: {
      preload: join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:') || url.startsWith('http:')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (IS_DEV) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(join(__dirname, '..', 'renderer', 'index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(() => {
  startBackend()
  createWindow()

  ipcMain.handle('get-backend-info', () => {
    return getBackendInfo()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  stopBackend()
  app.quit()
})

app.on('before-quit', () => {
  stopBackend()
})
