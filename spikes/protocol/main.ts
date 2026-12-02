// Spike 2 — protocole mindmap:// sous Windows + plan B http://localhost.
// Lancer : npm run protocol        Désenregistrer : npm run protocol:unregister
import { app, BrowserWindow } from 'electron';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';

const SCHEME = 'mindmap';
const PORT = 47615;

app.setPath('userData', path.join(app.getPath('appData'), 'notion-mindmap-spike-protocol'));

// En dev, electron.exe doit recevoir le chemin du script : on l'enregistre comme argument.
function registerArgs(): [string, string[]] | [] {
  if (process.defaultApp && process.argv.length >= 2) return [process.execPath, [path.resolve(process.argv[1])]];
  return [];
}

if (process.argv.includes('--unregister')) {
  const [exe, args] = registerArgs();
  const ok = exe ? app.removeAsDefaultProtocolClient(SCHEME, exe, args) : app.removeAsDefaultProtocolClient(SCHEME);
  console.log(`Protocole ${SCHEME}:// désenregistré : ${ok}`);
  app.exit(0);
}

let win: BrowserWindow | null = null;
const pending: string[] = [];
const logFile = () => path.join(app.getPath('userData'), 'protocol-spike.log');

function log(line: string) {
  const full = `[${new Date().toLocaleTimeString()}] ${line}`;
  console.log(full);
  try { fs.appendFileSync(logFile(), full + '\n'); } catch { /* ignore */ }
  if (win && !win.webContents.isLoading()) win.webContents.executeJavaScript(`add(${JSON.stringify(full)})`).catch(() => {});
  else pending.push(full);
}

const findUrl = (argv: string[]) => argv.find((a) => a.toLowerCase().startsWith(`${SCHEME}://`));

function bringToFront(reason: string) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  setTimeout(() => {
    if (!win) return;
    if (win.isFocused()) { log(`  ↳ fenêtre au premier plan (${reason}) : OUI`); return; }
    // Contournement classique de l'anti-vol de focus de Windows
    win.setAlwaysOnTop(true); win.focus(); win.setAlwaysOnTop(false);
    setTimeout(() => log(`  ↳ premier plan (${reason}) : NON au 1er essai, après alwaysOnTop : ${win?.isFocused() ? 'OUI' : 'NON (clignote dans la barre des tâches ?)'}`), 200);
  }, 300);
}

function handleDeepLink(url: string, via: string) {
  log(`★ Lien reçu via ${via} : ${url}`);
  try {
    const u = new URL(url);
    log(`  ↳ action = ${u.hostname}, id = ${u.pathname.replace(/^\//, '')}`);
  } catch { log('  ↳ URL illisible'); }
  bringToFront(via);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // Une instance tourne déjà : elle reçoit notre argv via 'second-instance'.
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const url = findUrl(argv);
    if (url) handleDeepLink(url, 'second-instance');
    else { log('second-instance sans URL (argv : ' + argv.join(' ') + ')'); bringToFront('second-instance'); }
  });

  app.whenReady().then(() => {
    const [exe, args] = registerArgs();
    const ok = exe ? app.setAsDefaultProtocolClient(SCHEME, exe, args) : app.setAsDefaultProtocolClient(SCHEME);

    win = new BrowserWindow({ width: 820, height: 620, title: 'Spike 2 — mindmap://', autoHideMenuBar: true });
    win.loadFile(path.join(__dirname, '..', '..', 'protocol', 'window.html'));
    win.webContents.once('did-finish-load', () => {
      for (const l of pending.splice(0)) win!.webContents.executeJavaScript(`add(${JSON.stringify(l)})`).catch(() => {});
      log(`Protocole ${SCHEME}:// enregistré : ${ok} (${exe ? `${exe} ${args!.join(' ')}` : 'exe packagé'})`);
      log(`isDefaultProtocolClient : ${exe ? app.isDefaultProtocolClient(SCHEME, exe, args) : app.isDefaultProtocolClient(SCHEME)}`);
      const coldUrl = findUrl(process.argv);
      if (coldUrl) handleDeepLink(coldUrl, 'argv (démarrage à froid)');
      else log('Démarré sans lien. En attente…');
      startHttp();
    });
  });

  app.on('window-all-closed', () => app.quit());
}

// ---- Plan B : petit serveur local ----
function page(title: string, body: string) {
  return `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:15px system-ui;padding:30px">${body}</body>`;
}

function startHttp() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
    const m = url.pathname.match(/^\/(open|redirect)\/([\w-]+)$/);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (m && m[1] === 'open') {
      handleDeepLink(`${SCHEME}://open/${m[2]}`, `HTTP localhost (plan B, ${req.headers['user-agent']?.match(/Notion|Chrome|Edg|Firefox/)?.[0] ?? '?'})`);
      res.end(page('Mindmap', `<p>✅ Ouvert dans Mindmap (<code>${m[2]}</code>).</p><p>Tu peux fermer cet onglet.</p><script>setTimeout(()=>window.close(),800)</script>`));
    } else if (m && m[1] === 'redirect') {
      // Simule une page de redirection hébergée (ex. GitHub Pages) : http -> mindmap://
      const target = `${SCHEME}://open/${m[2]}`;
      log(`Page de redirection servie -> ${target}`);
      res.end(page('Redirection', `<p>Ouverture de Mindmap…</p><p><a href="${target}">Cliquer ici si rien ne se passe</a></p><script>location.href=${JSON.stringify(target)}</script>`));
    } else if (url.pathname === '/') {
      res.end(page('Spike 2', `<h2>Liens de test</h2><ul>
        <li><a href="${SCHEME}://open/test">${SCHEME}://open/test</a> (protocole direct)</li>
        <li><a href="/open/test-http">http://localhost:${PORT}/open/test-http</a> (plan B)</li>
        <li><a href="/redirect/test-redirect">http://localhost:${PORT}/redirect/test-redirect</a> (page de redirection)</li></ul>`));
    } else { res.statusCode = 404; res.end(page('404', 'Introuvable')); }
  });
  server.on('error', (e) => log(`✖ Serveur HTTP : ${e.message}`));
  server.listen(PORT, '127.0.0.1', () => log(`Plan B : serveur sur http://localhost:${PORT} (pages de test sur /)`));
}
