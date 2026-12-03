// Règles du cache d'images (fonctions pures, testées) : quand relire une page, quoi télécharger.

export type ImageEntry = {
  /** last_edited_time de la page lors de la dernière lecture. */
  edited: string;
  /** Date (ms) de la dernière lecture, réussie ou non. */
  at: number;
  /** Image trouvée (clé stable : lien sans paramètres, précédé de l'ID du bloc), null si aucune. */
  source: string | null;
  /** Fichier dans le cache, null si aucune image (ou illisible). */
  file: string | null;
};

/** Pas plus d'une lecture par page toutes les 15 s (sauf demande explicite : page quittée dans le panneau). */
export const RESCAN_MS = 15_000;

/** Les liens des fichiers Notion changent à chaque lecture (signature) : on ne garde que le chemin. */
export function sourceKey(url: string, blockId: string | null): string {
  const base = url.split(/[?#]/)[0];
  return blockId ? `${blockId}:${base}` : base;
}

/**
 * Faut-il relire la page ? Couverture connue (lue avec les nœuds) : seulement si elle a changé.
 * Sinon : si la page a été modifiée depuis la dernière lecture. Notion arrondit last_edited_time à la minute :
 * une lecture faite pendant la minute de la dernière modification a pu manquer la fin de cette minute.
 */
export function needsScan(entry: ImageEntry | undefined, edited: string, cover: string | null | undefined, now: number): boolean {
  if (!entry) return true;
  if (now - entry.at < RESCAN_MS) return false;
  if (cover) return sourceKey(cover, null) !== entry.source;
  return entry.edited !== edited || entry.at < Date.parse(edited) + 60_000;
}

export const imageFileName = (pageId: string, t: number, ext: 'jpg' | 'png') => `${pageId.replace(/-/g, '').toLowerCase()}-${t}.${ext}`;

/** Lien d'image téléchargeable : http(s), pas une adresse locale ou privée. */
export function isFetchableImageUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.startsWith('[') || h.endsWith('.local')) return false;
  const ip = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return false;
  }
  return true;
}
