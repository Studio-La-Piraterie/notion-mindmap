// Point d'entrée du processus principal.
import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { registerIpc } from './ipc';
import { openLink } from './open-link';
import { NotionPeek, registerPeekIpc } from './peek';
import { startUpdater } from './updater';

// Même dossier de données en dev et une fois installée (réglages, token chiffré) : %APPDATA%/notion-mindmap
// En dev seulement, MINDMAP_USER_DATA permet de lancer une seconde instance de test à côté de l'app installée.
const devUserData = !app.isPackaged ? process.env.MINDMAP_USER_DATA : undefined;
app.setPath('userData', devUserData || path.join(app.getPath('appData'), 'notion-mindmap'));

let mainWindow: BrowserWindow | null = null;
let peek: NotionPeek | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    title: 'Mindmap',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  peek = new NotionPeek(mainWindow);
  mainWindow.on('closed', () => {
    mainWindow = null;
    peek = null;
  });

  // L'interface ne navigue jamais ailleurs ; les liens partent dans Notion ou le navigateur.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void openLink(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (url !== mainWindow?.webContents.getURL()) e.preventDefault();
  });

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

function focusMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// Une seule instance : un second lancement ramène la fenêtre existante au premier plan.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', focusMainWindow);
  app.whenReady().then(() => {
    registerIpc();
    registerPeekIpc(() => peek);
    createWindow();
    startUpdater(() => mainWindow);
  });
  app.on('before-quit', () => peek?.flush());
  app.on('window-all-closed', () => app.quit());
}
