// Spike 1 — le vrai Notion dans un WebContentsView (session persistante).
// Lancer : npm run peek   (option : --url=<url ou id de page>, SPIKE_RAW_UA=1 pour garder l'user-agent Electron)
import { app, BaseWindow, WebContentsView, session, shell, ipcMain, WebContents } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

const PARTITION = 'persist:notion';
const TOOLBAR_W = 360;
const NOTION_HOME = 'https://app.notion.com'; // www.notion.so redirige vers le site vitrine www.notion.com

app.setPath('userData', path.join(app.getPath('appData'), 'notion-mindmap-spike-peek'));

let win: BaseWindow;
let toolbar: WebContentsView;
let notion: WebContentsView;

const logFile = () => path.join(app.getPath('userData'), 'peek-spike.log');
function log(...parts: unknown[]) {
  const line = `[${new Date().toLocaleTimeString()}] ${parts.map(String).join(' ')}`;
  console.log(line);
  try { fs.appendFileSync(logFile(), line + '\n'); } catch { /* ignore */ }
  if (toolbar && !toolbar.webContents.isDestroyed()) toolbar.webContents.send('log', line);
}

function hostOf(url: string): string {
  try { return new URL(url).hostname; } catch { return ''; }
}
const isNotionHost = (h: string) => h === 'notion.so' || h.endsWith('.notion.so') || h === 'notion.com' || h.endsWith('.notion.com');

// Popups qu'on laisse s'ouvrir dans une vraie fenêtre (même session) : connexions Google / Apple / Microsoft / SSO.
function isAuthPopup(url: string): boolean {
  if (url === '' || url === 'about:blank') return true;
  const h = hostOf(url);
  if (/(^|\.)accounts\.google\.com$|(^|\.)appleid\.apple\.com$|login\.microsoftonline\.com$|login\.live\.com$/.test(h)) return true;
  if (isNotionHost(h) && /popup|oauth|login|sso|saml|auth/i.test(new URL(url).pathname)) return true;
  return false;
}

// "https://www.notion.so/Titre-<32hex>" ou un id seul -> URL Notion
function toNotionUrl(input: string): string {
  const s = input.trim();
  if (/^https?:\/\//i.test(s)) return s;
  const hex = s.replace(/-/g, '');
  if (/^[0-9a-f]{32}$/i.test(hex)) return `${NOTION_HOME}/p/${hex}`;
  return `${NOTION_HOME}/${s}`;
}

function cleanUserAgent(ua: string): string {
  return ua.replace(/\s(Electron|notion-mindmap-spikes)\/\S+/g, '');
}

function watchContents(wc: WebContents, label: string) {
  const blockAppScheme = (e: { preventDefault(): void }, url: string, what: string) => {
    if (/^notion:/i.test(url)) {
      e.preventDefault();
      log(`⚠ [${label}] ${what} vers l'app de bureau bloqué : ${url}`);
      return true;
    }
    return false;
  };
  wc.on('will-navigate', (e, url) => { if (!blockAppScheme(e, url, 'will-navigate')) log(`[${label}] will-navigate ${url}`); });
  wc.on('will-redirect', (e, url) => { blockAppScheme(e, url, 'will-redirect'); });
  wc.on('will-frame-navigate', (e) => { if (!e.isMainFrame) blockAppScheme(e, e.url, 'iframe'); });
  wc.on('did-navigate', (_e, url, code) => { log(`[${label}] did-navigate ${code} ${url}`); pushState(); });
  wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) pushState(url); });
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => { if (isMain && code !== -3) log(`✖ [${label}] did-fail-load ${code} ${desc} ${url}`); });
  wc.on('render-process-gone', (_e, d) => log(`✖ [${label}] renderer gone: ${d.reason}`));
  wc.on('console-message', (e) => {
    const m = (e as unknown as { message?: string }).message ?? '';
    if (/open in app|desktop app|notion:\/\//i.test(m)) log(`[${label}] console: ${m.slice(0, 200)}`);
  });
}

function installOpenHandler(wc: WebContents, label: string) {
  wc.setWindowOpenHandler(({ url, disposition }) => {
    if (isAuthPopup(url)) {
      log(`[${label}] window.open AUTORISÉ (popup auth, ${disposition}) : ${url || '(vide)'}`);
      return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true } };
    }
    if (isNotionHost(hostOf(url))) {
      log(`[${label}] window.open Notion -> reste dans le panneau : ${url}`);
      notion.webContents.loadURL(url);
      return { action: 'deny' };
    }
    log(`[${label}] window.open externe -> navigateur : ${url}`);
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (child) => {
    const same = child.webContents.session === session.fromPartition(PARTITION);
    log(`[${label}] popup créée (même session que le panneau : ${same})`);
    watchContents(child.webContents, 'popup');
    installOpenHandler(child.webContents, 'popup');
    child.on('closed', () => { log('[popup] fermée'); pushState(); });
  });
}

async function sessionStatus() {
  const ses = session.fromPartition(PARTITION);
  const cookies = await ses.cookies.get({});
  const notionCookies = cookies.filter((c) => /notion\.(so|com)$/.test((c.domain ?? '').replace(/^\./, '')));
  const token = notionCookies.find((c) => c.name === 'token_v2');
  return {
    notionCookies: notionCookies.length,
    loggedIn: Boolean(token), // présence seulement : la valeur n'est jamais lue ni affichée
    tokenExpires: token?.expirationDate ? new Date(token.expirationDate * 1000).toLocaleDateString() : null,
    storagePath: ses.getStoragePath(),
  };
}

function pushState(url?: string) {
  if (!notion || toolbar.webContents.isDestroyed()) return;
  toolbar.webContents.send('state', {
    url: url ?? notion.webContents.getURL(),
    title: notion.webContents.getTitle(),
    canGoBack: notion.webContents.navigationHistory.canGoBack(),
  });
}

function layout() {
  const [w, h] = win.getContentSize();
  toolbar.setBounds({ x: 0, y: 0, width: TOOLBAR_W, height: h });
  notion.setBounds({ x: TOOLBAR_W, y: 0, width: Math.max(0, w - TOOLBAR_W), height: h });
}

app.whenReady().then(() => {
  const ses = session.fromPartition(PARTITION);
  const rawUa = ses.getUserAgent();
  const ua = process.env.SPIKE_RAW_UA ? rawUa : cleanUserAgent(rawUa);
  ses.setUserAgent(ua);
  app.userAgentFallback = ua;

  win = new BaseWindow({ width: 1500, height: 950, title: 'Spike 1 — Notion peek' });
  toolbar = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  notion = new WebContentsView({ webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true } });
  win.contentView.addChildView(toolbar);
  win.contentView.addChildView(notion);
  layout();
  win.on('resize', layout);

  watchContents(notion.webContents, 'panneau');
  installOpenHandler(notion.webContents, 'panneau');

  // Diagnostic de persistance : on suit le cookie de session (jamais sa valeur) et on force l'écriture sur disque.
  ses.cookies.on('changed', (_e, c, cause, removed) => {
    if (c.name === 'token_v2') log(`cookie token_v2 ${removed ? 'SUPPRIMÉ' : 'posé'} (cause : ${cause}, domaine ${c.domain}, ${c.session ? 'cookie de session (non persistant !)' : 'persistant'})`);
  });
  const flush = () => ses.cookies.flushStore().catch(() => {});
  notion.webContents.on('did-navigate', flush);
  setInterval(flush, 10_000);
  app.on('before-quit', flush);

  toolbar.webContents.loadFile(path.join(__dirname, '..', '..', 'peek', 'toolbar.html'));
  toolbar.webContents.once('did-finish-load', async () => {
    log(`Démarrage. userData = ${app.getPath('userData')}`);
    log(`User-agent ${process.env.SPIKE_RAW_UA ? 'BRUT (Electron)' : 'nettoyé'} : ${ua}`);
    const st = await sessionStatus();
    log(`Session au démarrage : connecté = ${st.loggedIn}, cookies Notion = ${st.notionCookies}`);
    const arg = process.argv.find((a) => a.startsWith('--url='));
    const start = arg ? toNotionUrl(arg.slice(6)) : NOTION_HOME;
    log(`Chargement : ${start}`);
    notion.webContents.loadURL(start);
  });

  ipcMain.handle('open', (_e, input: string) => { const u = toNotionUrl(input); log(`Ouvrir ${u}`); return notion.webContents.loadURL(u).catch(() => undefined); });
  ipcMain.handle('home', () => notion.webContents.loadURL(NOTION_HOME).catch(() => undefined));
  ipcMain.handle('back', () => notion.webContents.navigationHistory.goBack());
  ipcMain.handle('reload', () => notion.webContents.reload());
  ipcMain.handle('devtools', () => notion.webContents.openDevTools({ mode: 'detach' }));
  ipcMain.handle('session-status', () => sessionStatus());
  ipcMain.handle('clear-session', async () => { await ses.clearStorageData(); log('Session effacée'); notion.webContents.loadURL(NOTION_HOME); });
  ipcMain.handle('restart', () => { log('Redémarrage…'); app.relaunch(); app.exit(0); });
});

app.on('window-all-closed', () => app.quit());
