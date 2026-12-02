// Identifiants et URL de pages Notion.

const APP_ORIGIN = 'https://app.notion.com';

/**
 * Extrait l'ID (32 caractères hexadécimaux, sans tirets) d'un lien ou d'un ID de page Notion.
 * Accepte : ID nu (avec ou sans tirets), notion.so/<Titre>-<id>, app.notion.com/p/<espace>/<Titre>-<id>?…
 * Renvoie null si aucun ID n'est trouvé.
 */
export function parsePageId(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  let candidate = s;
  if (/^https?:\/\//i.test(s)) {
    try {
      const url = new URL(s);
      // L'ID de la page est à la fin du chemin ; le paramètre ?p= désigne une page ouverte en aperçu.
      candidate = url.searchParams.get('p') ?? url.pathname;
    } catch {
      return null;
    }
  }
  const compact = candidate.replace(/-/g, '');
  const match = compact.match(/([0-9a-f]{32})(?![0-9a-f])[^0-9a-f]*$/i);
  return match ? match[1].toLowerCase() : null;
}

/** Forme canonique avec tirets (8-4-4-4-12), comme renvoyée par l'API. */
export function toDashedId(id: string): string {
  const c = id.replace(/-/g, '').toLowerCase();
  return `${c.slice(0, 8)}-${c.slice(8, 12)}-${c.slice(12, 16)}-${c.slice(16, 20)}-${c.slice(20)}`;
}

/** URL d'une page dans l'app web Notion (www.notion.so sans chemin mène au site vitrine). */
export function pageAppUrl(id: string): string {
  return `${APP_ORIGIN}/p/${id.replace(/-/g, '').toLowerCase()}`;
}

const NOTION_HOSTS = /(^|\.)notion\.(so|com)$/i;

/**
 * Lien équivalent pour l'app de bureau Notion (protocole notion://), ou null si le lien
 * ne désigne pas une page Notion.
 */
export function notionDesktopUrl(url: string): string | null {
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    host = parsed.hostname;
  } catch {
    return null;
  }
  if (!NOTION_HOSTS.test(host)) return null;
  const id = parsePageId(url);
  return id ? `notion://www.notion.so/${id}` : null;
}

/**
 * URL à charger dans le panneau pour un lien de page Notion (forme canonique app.notion.com/p/<id>),
 * ou null si le lien ne désigne pas une page Notion.
 */
export function panelUrl(url: string): string | null {
  return notionDesktopUrl(url) ? pageAppUrl(parsePageId(url)!) : null;
}

export const isNotionPageUrl = (url: string) => panelUrl(url) !== null;
