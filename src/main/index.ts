import { app, BrowserWindow, protocol, shell } from 'electron'
import { join } from 'node:path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { initDb, coinImagesRepo, researchRepo, researchImagesRepo } from './db'
import { registerIpc } from './ipc'
// Vite bundles this PNG into out/main/ and rewrites the import to a runtime
// path, so the same line works in dev (electron-vite serves it) and in the
// packaged app (file lives next to the main bundle).
import iconAsset from '../../resources/icon.png?asset'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'tessera-image',
    privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: false }
  }
])

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    // Explicit icon for the window title bar + taskbar entry. On Windows
    // BrowserWindows usually inherit the .exe icon, but this also covers dev
    // mode (where the host is electron.exe) and Linux.
    icon: iconAsset,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.nberks.tessera')

  app.on('browser-window-created', (_e, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  initDb()
  registerImageProtocol()
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

function registerImageProtocol(): void {
  protocol.handle('tessera-image', async (req) => {
    // URL forms supported:
    //   tessera-image://{numeric-id}         -> coin_images.id (legacy form)
    //   tessera-image://coin/{id}            -> coin_images.id
    //   tessera-image://research/{id}        -> research.image_data (legacy single-image)
    //   tessera-image://research-image/{id}  -> research_images.id (multi-image)
    const url = new URL(req.url)
    const host = url.hostname
    const path = url.pathname.replace(/^\/+/, '').replace(/\/+$/, '')

    let kind: 'coin' | 'research' | 'research-image'
    let idStr: string
    if (host === 'coin' || host === 'research' || host === 'research-image') {
      kind = host
      idStr = path
    } else {
      kind = 'coin'
      idStr = host
    }

    const id = Number(idStr)
    if (!Number.isFinite(id)) return new Response('Bad id', { status: 400 })

    const row =
      kind === 'research'
        ? researchRepo.getImageData(id)
        : kind === 'research-image'
          ? researchImagesRepo.getData(id)
          : coinImagesRepo.getData(id)
    if (!row) return new Response('Not found', { status: 404 })

    return new Response(new Uint8Array(row.data), {
      headers: {
        'Content-Type': row.mime_type,
        'Cache-Control': 'no-store'
      }
    })
  })
}
