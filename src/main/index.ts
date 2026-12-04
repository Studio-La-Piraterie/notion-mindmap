// Point d'entrée du processus principal.
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import type { MindmapSummary, Result } from '@shared/types';
import { CHANNELS } from '@shared/channels';
import { registerIpc, resolveMindmap } from './ipc';
import { settings } from './settings';
import { Background, HIDDEN_ARG } from './background';
import { startLocalServer } from './local-server';
import { APP_PORT } from './notion/new-mindmap';
import { openLink } from './open-link';
import { NotionPeek, registerPeekIpc } from './peek';
import { startUpdater } from './updater';
import { handleImageProtocol, onImagesChanged, registerImageScheme } from './images';

// Même dossier de données en dev et une fois installée (réglages, token chiffré) : %APPDATA%/notion-mindmap
// En dev seulement, MINDMAP_USER_DATA permet de lancer une seconde instance de test à côté de l'app installée.
const devUserData = !app.isPackaged ? process.env.MINDMAP_USER_DATA : undefined;
app.setPath('userData', devUserData || path.join(app.getPath('appData'), 'notion-mindmap'));

let mainWindow: BrowserWindow | null = null;
let peek: NotionPeek | null = null;
const background = new Background(() => focusMainWindow());

/** Lancé au démarrage de Windows : la fenêtre reste cachée (icône dans la zone de notification). */
const startHidden = () => process.argv.includes(HIDDEN_ARG) && settings.getBackground();

// --- Liens « Ouvrir dans Mindmap » -------------------------------------------------------

/** Dernière mindmap demandée par un lien, en attente que l'interface la prenne. */
let openRequest: Result<MindmapSummary> | null = null;
let openSeq = 0;

/** Un lien a été cliqué (navigateur ou panneau) : fenêtre au premier plan, puis la mindmap de la page. */
async function openFromLink(pageId: string) {
  focusMainWindow();
  const seq = ++openSeq;
  const r = await resolveMindmap(pageId);
  if (seq !== openSeq) return; // un autre lien a été cliqué entre-temps
  openRequest = r;
  mainWindow?.webContents.send(CHANNELS.openRequestEvent);
}

/** Écritures Notion pas encore faites côté interface (hors ligne, ou en cours) : quitter les perdrait. */
let pendingWrites = 0;
let quitConfirmed = false;

/** Vrai si on peut fermer : rien en attente, ou l'utilisateur accepte de perdre ce qui attend. */
function confirmLoseWrites(): boolean {
  if (pendingWrites === 0 || quitConfirmed) return true;
  const n = pendingWrites;
  const options = {
    type: 'warning' as const,
    title: 'Mindmap',
    buttons: ['Attendre', 'Quitter quand même'],
    defaultId: 0,
    cancelId: 0,
    message: `${n} modification${n > 1 ? 's' : ''} pas encore enregistrée${n > 1 ? 's' : ''} dans Notion.`,
    detail: 'Elles partent dès que Notion répond, tant que l’app reste ouverte. En quittant maintenant, elles sont perdues.',
  };
  const choice = mainWindow ? dialog.showMessageBoxSync(mainWindow, options) : dialog.showMessageBoxSync(options);
  quitConfirmed = choice === 1;
  return quitConfirmed;
}

function takeOpenRequest() {
  const r = openRequest;
  openRequest = null;
  return r;
}

function createWindow(hidden = false) {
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
  mainWindow.once('ready-to-show', () => {
    if (!hidden) mainWindow?.show();
  });
  // Mode arrière-plan : fermer la fenêtre la cache, l'app reste dans la zone de notification.
  mainWindow.on('close', (e) => {
    if (!background.shouldHideOnClose()) {
      if (!confirmLoseWrites()) e.preventDefault();
      return;
    }
    e.preventDefault();
    peek?.flush();
    mainWindow?.hide();
  });
  peek = new NotionPeek(mainWindow, (id) => void openFromLink(id));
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
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// Une seule instance : un second lancement ramène la fenêtre existante au premier plan.
registerImageScheme();
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', focusMainWindow);
  app.whenReady().then(() => {
    handleImageProtocol();
    onImagesChanged((id) => mainWindow?.webContents.send(CHANNELS.imagesUpdatedEvent, id));
    registerIpc({
      onBackgroundChange: (on) => background.apply(on),
      takeOpenRequest,
      sendPresence: (state) => mainWindow?.webContents.send(CHANNELS.presenceEvent, state),
      windowVisible: () => !!mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized(),
    });
    registerPeekIpc(() => peek);
    background.apply(settings.getBackground());
    createWindow(startHidden());
    startUpdater(() => mainWindow);
    // En dev, MINDMAP_PORT permet de tester à côté de l'app installée (qui occupe le port des liens).
    const port = (!app.isPackaged && Number(process.env.MINDMAP_PORT)) || APP_PORT;
    startLocalServer(port, (id) => void openFromLink(id));
  });
  ipcMain.on(CHANNELS.pendingWrites, (_e, n: unknown) => {
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 1e6) pendingWrites = n;
  });
  app.on('before-quit', (e) => {
    if (!confirmLoseWrites()) {
      e.preventDefault();
      background.quitting = false; // arrêt annulé : fermer la fenêtre la cache de nouveau
      return;
    }
    peek?.flush();
  });
  app.on('window-all-closed', () => {
    if (!background.isEnabled) app.quit();
  });
}
