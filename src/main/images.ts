// Première image de chaque nœud Page : couverture, sinon premier bloc image en haut de la page.
// Téléchargée et réduite dans cache/images (les liens des fichiers Notion expirent au bout d'une heure),
// servie à l'interface par le protocole mindmap-img: (l'interface ne voit jamais d'URL Notion).
import { app, nativeImage, net, protocol } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { MindmapNode } from '@shared/types';
import { imageFileName, isFetchableImageUrl, needsScan, sourceKey, type ImageEntry } from './image-rules';

export const IMG_SCHEME = 'mindmap-img';
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_WIDTH = 480;

const dir = () => path.join(app.getPath('userData'), 'cache', 'images');

/** À appeler avant app.whenReady. */
export function registerImageScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: IMG_SCHEME, privileges: { standard: true, secure: true } }]);
}

/** Sert les fichiers du cache d'images, et rien d'autre (nom vérifié). */
export function handleImageProtocol() {
  protocol.handle(IMG_SCHEME, (req) => {
    const name = new URL(req.url).pathname.replace(/^\//, '');
    if (!/^[0-9a-f]{32}-\d+\.(jpg|png)$/.test(name)) return new Response('Introuvable', { status: 404 });
    return net.fetch(pathToFileURL(path.join(dir(), name)).toString());
  });
}

let index: Record<string, ImageEntry> | null = null;

function loadIndex(): Record<string, ImageEntry> {
  if (!index) {
    try {
      index = JSON.parse(fs.readFileSync(path.join(dir(), 'index.json'), 'utf8')) as Record<string, ImageEntry>;
    } catch {
      index = {};
    }
  }
  return index;
}

function saveIndex() {
  fs.mkdirSync(dir(), { recursive: true });
  const target = path.join(dir(), 'index.json');
  fs.writeFileSync(target + '.tmp', JSON.stringify(loadIndex()));
  fs.renameSync(target + '.tmp', target);
}

const imageUrl = (file: string | null) => (file ? `${IMG_SCHEME}://img/${file}` : null);

/** Ajoute aux nœuds Page l'image déjà en cache (null si aucune, undefined si pas encore lue). */
export function attachImages(nodes: MindmapNode[]): void {
  const idx = loadIndex();
  for (const n of nodes) {
    const e = n.kind === 'page' ? idx[n.id] : undefined;
    n.image = e ? imageUrl(e.file) : undefined;
  }
}

/** Accès à Notion dont la lecture des images a besoin. */
export type ImageSource = {
  /** Couverture de la page (lien), lue avec les nœuds. */
  cover: (pageId: string) => string | null | undefined;
  /** Premier bloc image en haut de la page. */
  firstImageBlock: (pageId: string) => Promise<{ id: string; url: string } | null>;
  /** Couverture et date de modification relues dans Notion (lecture demandée explicitement). */
  page: (pageId: string) => Promise<{ cover: string | null; edited: string }>;
};

type Job = { id: string; edited: string; dataSourceId: string; source: ImageSource; fresh?: boolean };
const queue = new Map<string, Job>();
let running = false;
const changedMindmaps = new Set<string>();
let notifyTimer: NodeJS.Timeout | null = null;
let listener: (dataSourceId: string) => void = () => undefined;

/** Appelé (au plus toutes les 2 s) pour chaque mindmap dont des images ont changé. */
export function onImagesChanged(fn: (dataSourceId: string) => void) {
  listener = fn;
}

/** Prévient l'interface (regroupé sur une demi-seconde) que des images ont changé. */
function notify(dataSourceId: string) {
  changedMindmaps.add(dataSourceId);
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    for (const id of changedMindmaps) listener(id);
    changedMindmaps.clear();
  }, 500);
}

/** Lit en arrière-plan, une page à la fois, les images des nœuds Page modifiés depuis la dernière lecture. */
export function scheduleImages(dataSourceId: string, nodes: MindmapNode[], source: ImageSource): void {
  const idx = loadIndex();
  const now = Date.now();
  for (const node of nodes) {
    if (node.kind !== 'page') continue;
    if (needsScan(idx[node.id], node.lastEditedTime, source.cover(node.id), now) && !queue.get(node.id)?.fresh)
      queue.set(node.id, { id: node.id, edited: node.lastEditedTime, dataSourceId, source });
  }
  void run();
}

/** Lit tout de suite (en tête de file) l'image d'une page qu'on vient sans doute de modifier dans le panneau. */
export function scanNow(dataSourceId: string, pageId: string, source: ImageSource): void {
  const rest = [...queue].filter(([id]) => id !== pageId);
  queue.clear();
  queue.set(pageId, { id: pageId, edited: '', dataSourceId, source, fresh: true });
  for (const [id, job] of rest) queue.set(id, job);
  void run();
}

async function run() {
  if (running) return;
  running = true;
  try {
    while (queue.size) {
      const [id, job] = queue.entries().next().value as [string, Job];
      queue.delete(id);
      try {
        if (await scan(job)) notify(job.dataSourceId);
      } catch {
        // Réseau, page supprimée… : on réessaiera après le délai minimal.
        const idx = loadIndex();
        idx[id] = idx[id] ? { ...idx[id], at: Date.now() } : { edited: '', at: Date.now(), source: null, file: null };
        saveIndex();
      }
      // Basse priorité : laisse passer les écritures de l'utilisateur dans le limiteur de débit.
      await new Promise((r) => setTimeout(r, 500));
    }
  } finally {
    running = false;
  }
}

/** Lit l'image d'une page ; true si elle a changé. */
async function scan(job: Job): Promise<boolean> {
  const { id, source } = job;
  const idx = loadIndex();
  const prev = idx[id];
  const page = job.fresh ? await source.page(id) : { cover: source.cover(id) ?? null, edited: job.edited };
  const cover = page.cover;
  const found = cover ? { key: sourceKey(cover, null), url: cover } : await source.firstImageBlock(id).then((b) => (b ? { key: sourceKey(b.url, b.id), url: b.url } : null));
  const entry: ImageEntry = { edited: page.edited, at: Date.now(), source: found?.key ?? null, file: prev?.file ?? null };
  if (prev && prev.source === entry.source) {
    idx[id] = entry;
    saveIndex();
    return false;
  }
  entry.file = found ? await download(id, found.url) : null;
  if (prev?.file && prev.file !== entry.file) fs.rmSync(path.join(dir(), prev.file), { force: true });
  idx[id] = entry;
  saveIndex();
  return (prev?.file ?? null) !== entry.file;
}

/** Télécharge, réduit (largeur ≤ 480) et enregistre ; null si ce n'est pas une image lisible. */
async function download(pageId: string, url: string): Promise<string | null> {
  if (!isFetchableImageUrl(url)) return null;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'follow', headers: { 'user-agent': `NotionMindmap/${app.getVersion()} (application Windows)` } });
  // Refus définitif (lien mort, interdit) : pas d'image jusqu'au prochain changement ; sinon on réessaiera.
  if (res.status >= 400 && res.status < 500) return null;
  if (!res.ok) throw new Error(`Image : HTTP ${res.status}`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) return null;
  let img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) return null; // format non lu par Windows (SVG, WebP…)
  if (img.getSize().width > MAX_WIDTH) img = img.resize({ width: MAX_WIDTH, quality: 'good' });
  const png = (res.headers.get('content-type') ?? '').includes('png');
  const file = imageFileName(pageId, Date.now(), png ? 'png' : 'jpg');
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(path.join(dir(), file), png ? img.toPNG() : img.toJPEG(82));
  return file;
}

/** Au changement de compte (le dossier est vidé avec le cache). */
export function clearImages() {
  index = null;
  queue.clear();
}
