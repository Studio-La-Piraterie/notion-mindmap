// Petit serveur local (127.0.0.1 seulement) qui reçoit les clics sur « Ouvrir dans Mindmap » dans Notion :
// GET http://localhost:47615/open/<id de la page conteneur>. Rien d'autre n'est servi.
import http from 'node:http';

/** ID de page demandé par une URL `/open/<id>` (32 caractères hexadécimaux, tirets permis), sinon null. */
export function openRequestId(path: string | undefined): string | null {
  const m = /^\/open\/([0-9a-f-]{32,36})\/?(?:\?.*)?$/i.exec(path ?? '');
  if (!m) return null;
  const id = m[1].replace(/-/g, '').toLowerCase();
  return id.length === 32 ? id : null;
}

/**
 * En-tête Host attendu : seulement localhost / 127.0.0.1 sur notre port. Empêche une page web
 * de joindre le serveur via un nom de domaine qui pointerait vers 127.0.0.1 (DNS rebinding).
 */
export function isLocalHost(host: string | undefined, port: number): boolean {
  return host === `localhost:${port}` || host === `127.0.0.1:${port}`;
}

const PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Mindmap</title>
<style>body{font:15px system-ui,sans-serif;color:#37352f;display:grid;place-items:center;height:90vh;margin:0}</style></head>
<body><p>🧠 La mindmap s’ouvre dans l’app Mindmap. Tu peux fermer cet onglet.</p>
<script>setTimeout(() => window.close(), 300)</script></body></html>`;

/** Démarre le serveur ; `onOpen` reçoit l'ID de page demandé. Renvoie une fonction d'arrêt. */
export function startLocalServer(port: number, onOpen: (pageId: string) => void): () => void {
  const server = http.createServer((req, res) => {
    const id = req.method === 'GET' && isLocalHost(req.headers.host, port) ? openRequestId(req.url) : null;
    if (!id) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable');
      return;
    }
    onOpen(id);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(PAGE);
  });
  // Port déjà pris (autre programme) : l'app marche, seuls les liens depuis Notion ne l'ouvriront pas.
  server.on('error', (e) => console.warn(`Serveur local indisponible sur le port ${port} :`, (e as Error).message));
  server.listen(port, '127.0.0.1');
  return () => server.close();
}
