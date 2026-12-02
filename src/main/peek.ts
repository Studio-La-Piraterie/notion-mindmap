// Panneau « peek » : le vrai éditeur Notion (app.notion.com) dans un WebContentsView posé sur la fenêtre,
// à l'emplacement que l'interface lui réserve. Session Notion persistante, séparée de l'interface.
import { BrowserWindow, ipcMain, session, WebContentsView, type Rectangle, type WebContents } from 'electron';
import { CHANNELS } from '@shared/channels';
import { isNotionPageUrl } from '@shared/notion-ids';
import type { PeekBounds, PeekState } from '@shared/types';
import { openLink } from './open-link';
import { openRequestId } from './local-server';

const PARTITION = 'persist:notion';
const FLUSH_EVERY_MS = 10_000;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};
const isNotionHost = (h: string) => /(^|\.)notion\.(so|com)$/i.test(h);
/** Lien « Ouvrir dans Mindmap » (serveur local de l'app) : ouvert directement dans l'app. */
const isAppLink = (url: string) => /^http:\/\/(localhost|127\.0\.0\.1):47615\//i.test(url);
const appLinkPageId = (url: string) => {
  try {
    return openRequestId(new URL(url).pathname);
  } catch {
    return null;
  }
};

/** Fenêtres de connexion qu'on laisse s'ouvrir (même session) : Google, Apple, Microsoft, SSO. */
function isAuthPopup(url: string): boolean {
  if (url === '' || url === 'about:blank') return true;
  const h = hostOf(url);
  if (/(^|\.)accounts\.google\.com$|(^|\.)appleid\.apple\.com$|login\.microsoftonline\.com$|login\.live\.com$/i.test(h)) return true;
  try {
    return isNotionHost(h) && /popup|oauth|login|sso|saml|auth/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

const isRect = (b: unknown): b is PeekBounds => {
  const r = b as Record<string, unknown> | null;
  return !!r && ['x', 'y', 'width', 'height'].every((k) => typeof r[k] === 'number' && Number.isFinite(r[k] as number));
};

export class NotionPeek {
  private view: WebContentsView | null = null;
  private visible = false;
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly window: BrowserWindow,
    /** Clic sur un lien « Ouvrir dans Mindmap » dans le panneau : ID de la page conteneur. */
    private readonly onAppLink: (pageId: string) => void,
  ) {
    window.on('closed', () => this.dispose());
  }

  /** Ouvre une page Notion dans le panneau (le crée au premier usage). */
  open(url: string, bounds: PeekBounds) {
    const view = this.ensureView();
    this.setBounds(bounds);
    if (!this.visible) {
      view.setVisible(true);
      this.visible = true;
    }
    if (view.webContents.getURL() !== url) void view.webContents.loadURL(url).catch(() => undefined);
    view.webContents.focus();
    this.sendState();
  }

  setBounds(b: PeekBounds) {
    if (!this.view) return;
    const r: Rectangle = { x: Math.round(b.x), y: Math.round(b.y), width: Math.max(0, Math.round(b.width)), height: Math.max(0, Math.round(b.height)) };
    this.view.setBounds(r);
  }

  /** Masque le panneau ; la page reste chargée pour rouvrir vite. */
  close() {
    if (!this.view || !this.visible) return;
    this.view.setVisible(false);
    this.visible = false;
    this.flush();
    this.sendState();
    this.window.webContents.focus();
  }

  back() {
    const h = this.view?.webContents.navigationHistory;
    if (h?.canGoBack()) h.goBack();
  }

  reload() {
    this.view?.webContents.reload();
  }

  /** Ouvre la page affichée dans l'app Notion de bureau. */
  openInNotion() {
    const url = this.view?.webContents.getURL();
    if (url) void openLink(url);
  }

  flush() {
    void session.fromPartition(PARTITION).cookies.flushStore().catch(() => undefined);
  }

  private ensureView(): WebContentsView {
    if (this.view) return this.view;
    const ses = session.fromPartition(PARTITION);
    // User-agent sans « Electron/… » : Notion se comporte comme dans Chrome.
    ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|notion-mindmap|Mindmap)\/\S+/g, ''));
    const view = new WebContentsView({ webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true } });
    view.setBackgroundColor('#ffffff');
    this.window.contentView.addChildView(view);
    this.view = view;
    this.guard(view.webContents, (url) => void view.webContents.loadURL(url));

    const wc = view.webContents;
    const push = () => this.sendState();
    wc.on('did-start-loading', push);
    wc.on('did-stop-loading', push);
    wc.on('page-title-updated', push);
    wc.on('did-navigate', () => {
      this.flush();
      push();
    });
    wc.on('did-navigate-in-page', push);
    // La session Notion doit survivre à un arrêt brutal : écriture régulière des cookies sur disque.
    this.flushTimer = setInterval(() => this.flush(), FLUSH_EVERY_MS);
    return view;
  }

  /** Règles de navigation du panneau et de ses fenêtres de connexion. */
  private guard(wc: WebContents, openInPanel: (url: string) => void) {
    const blockOutside = (e: { preventDefault(): void }, url: string) => {
      // notion:// = Notion qui tente d'ouvrir son app de bureau ; on reste dans le panneau.
      if (/^notion:/i.test(url)) return e.preventDefault();
      if (isAppLink(url)) {
        e.preventDefault();
        return this.openAppLink(url);
      }
      if (/^https?:/i.test(url) && !isNotionHost(hostOf(url)) && !isAuthPopup(url)) {
        e.preventDefault();
        void openLink(url);
      }
    };
    wc.on('will-navigate', (e, url) => blockOutside(e, url));
    wc.on('will-redirect', (e, url) => {
      if (/^notion:/i.test(url)) e.preventDefault();
    });
    wc.setWindowOpenHandler(({ url }) => {
      if (isAuthPopup(url)) {
        return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true, parent: this.window } };
      }
      if (isNotionHost(hostOf(url))) openInPanel(url);
      else if (isAppLink(url)) this.openAppLink(url);
      else void openLink(url);
      return { action: 'deny' };
    });
    wc.on('did-create-window', (child) => this.guard(child.webContents, openInPanel));
  }

  private openAppLink(url: string) {
    const id = appLinkPageId(url);
    if (id) this.onAppLink(id);
  }

  private sendState() {
    if (this.window.isDestroyed()) return;
    const wc = this.view?.webContents;
    const state: PeekState = {
      visible: this.visible,
      url: wc?.getURL() ?? '',
      title: wc?.getTitle() ?? '',
      loading: wc?.isLoading() ?? false,
      canGoBack: wc?.navigationHistory.canGoBack() ?? false,
    };
    this.window.webContents.send(CHANNELS.peekState, state);
  }

  private dispose() {
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.flush();
    this.view = null;
  }
}

/** Canaux IPC du panneau : l'interface ne peut y ouvrir que des pages Notion. */
export function registerPeekIpc(getPeek: () => NotionPeek | null) {
  ipcMain.handle(CHANNELS.peekOpen, (_e, url: unknown, bounds: unknown) => {
    if (typeof url !== 'string' || !isNotionPageUrl(url) || !isRect(bounds)) return false;
    getPeek()?.open(url, bounds);
    return true;
  });
  ipcMain.handle(CHANNELS.peekBounds, (_e, bounds: unknown) => {
    if (isRect(bounds)) getPeek()?.setBounds(bounds);
  });
  ipcMain.handle(CHANNELS.peekClose, () => getPeek()?.close());
  ipcMain.handle(CHANNELS.peekBack, () => getPeek()?.back());
  ipcMain.handle(CHANNELS.peekReload, () => getPeek()?.reload());
  ipcMain.handle(CHANNELS.peekOpenInNotion, () => getPeek()?.openInNotion());
}
