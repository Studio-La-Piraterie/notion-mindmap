// Mode « arrière-plan » : lancement au démarrage de Windows (fenêtre cachée) et icône dans la zone de notification.
// Il garde l'app active pour que les liens « Ouvrir dans Mindmap » de Notion marchent même fenêtre fermée.
import { app, Menu, Tray } from 'electron';

/** Argument ajouté au lancement automatique : démarrer sans afficher la fenêtre. */
export const HIDDEN_ARG = '--hidden';

export class Background {
  private tray: Tray | null = null;
  private enabled = false;
  /** Vrai une fois l'arrêt demandé (Quitter, mise à jour) : la fenêtre peut alors se fermer pour de bon. */
  quitting = false;

  constructor(private readonly show: () => void) {
    app.on('before-quit', () => (this.quitting = true));
  }

  get isEnabled() {
    return this.enabled;
  }

  /** Active ou coupe le mode (l'inscription au démarrage de Windows ne se fait que pour l'app installée). */
  apply(on: boolean) {
    this.enabled = on;
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: [HIDDEN_ARG] });
    if (on) void this.ensureTray();
    else {
      this.tray?.destroy();
      this.tray = null;
    }
  }

  /** La fenêtre se ferme : la cacher plutôt que quitter quand le mode est actif. */
  shouldHideOnClose() {
    return this.enabled && !this.quitting;
  }

  private async ensureTray() {
    if (this.tray) return;
    const icon = await app.getFileIcon(process.execPath, { size: 'small' });
    if (!this.enabled || this.tray) return;
    const tray = new Tray(icon);
    tray.setToolTip('Mindmap');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Ouvrir Mindmap', click: () => this.show() },
        { type: 'separator' },
        { label: 'Quitter', click: () => app.quit() },
      ]),
    );
    tray.on('click', () => this.show());
    this.tray = tray;
  }
}
