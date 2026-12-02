// Mise à jour automatique : l'app installée vérifie les versions publiées sur GitHub (au lancement puis toutes les 4 h),
// télécharge la nouvelle en arrière-plan et l'installe à la fermeture ; l'interface propose de redémarrer tout de suite.
import { app, ipcMain, type BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { CHANNELS } from '@shared/channels';

const CHECK_EVERY_MS = 4 * 60 * 60_000;

export function startUpdater(getWindow: () => BrowserWindow | null) {
  let readyVersion: string | null = null;
  ipcMain.handle(CHANNELS.updateReady, () => readyVersion);
  // Installation silencieuse, puis relance de l'app.
  ipcMain.handle(CHANNELS.installUpdate, () => {
    if (readyVersion) autoUpdater.quitAndInstall(true, true);
  });

  // En développement, rien à mettre à jour.
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', (info) => {
    readyVersion = info.version;
    getWindow()?.webContents.send(CHANNELS.updateReadyEvent, info.version);
  });
  // Hors ligne, pas encore de version publiée… : on réessaiera plus tard, sans déranger.
  autoUpdater.on('error', (e) => console.warn('Mise à jour :', e?.message ?? e));

  const check = () => void autoUpdater.checkForUpdates().catch(() => undefined);
  check();
  setInterval(check, CHECK_EVERY_MS);
}
