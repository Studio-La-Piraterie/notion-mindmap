// Canaux IPC entre l'interface et le processus principal. Tout renvoie un Result (jamais d'exception).
import { clipboard, ipcMain } from 'electron';
import type { Cached, MindmapData, MindmapNode, MindmapSummary, NodeCopy, NodeKind, NodePosition, PageHit, PlaceHit, PlaceNode, PresenceState, Result, SaveSettingsInput, SettingsState, ValuesSaved } from '@shared/types';
import { parsePageId } from '@shared/notion-ids';
import { CHANNELS } from '@shared/channels';
import { settings } from './settings';
import { cache } from './cache';
import { NotionService } from './notion/service';
import { toAppError } from './notion/errors';
import { openLink } from './open-link';
import { MAX_LINKS, MAX_NAME } from './notion/writes';
import { changesSince, mergeChanged, RecentlyTrashed } from './notion/incremental';
import { cleanMindmapName } from './notion/new-mindmap';
import { canonicalId, cleanEdgeStyle, cleanEdgeStyleSet, isBoxSize, isColor, isFontSize, isShape, type EdgeStyle, type NodeStylePatch } from '@shared/styles';
import { attachImages, clearImages, scanNow, scheduleImages } from './images';
import { MAX_PROP_NAME, PROP_TYPES, type MindmapSchema, type PropType } from '@shared/props';
import { Presence } from './presence';

let service: { token: string; api: NotionService } | null = null;
function notion(token: string): NotionService {
  if (service?.token !== token) service = { token, api: new NotionService(token) };
  return service.api;
}

async function state(): Promise<SettingsState> {
  return {
    hasToken: (await settings.getToken()) !== null,
    connectionName: settings.getConnectionName(),
    rootPage: settings.getRootPage(),
    encryptionAvailable: await settings.encryptionAvailable(),
    background: settings.getBackground(),
    me: settings.getMe(),
    notionUser: settings.getNotionUser(),
  };
}

const MAX_ME_NAME = 60;

/** Qui est connecté (créé à l'enregistrement des canaux). */
let presence: Presence | null = null;

/** Appelé quand le réglage « démarrage de Windows » change (installé par le processus principal). */
let onBackgroundChange: (on: boolean) => void = () => undefined;

async function guard<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    return { ok: false, error: toAppError(e) };
  }
}

const fail = (code: 'no_token' | 'invalid_input' | 'encryption_unavailable', message: string) =>
  ({ ok: false, error: { code, message } }) as const;

async function saveSettings(input: SaveSettingsInput): Promise<Result<SettingsState>> {
  if (input.background !== undefined) {
    if (typeof input.background !== 'boolean') return fail('invalid_input', 'Réglage invalide.');
    settings.setBackground(input.background);
    onBackgroundChange(input.background);
  }
  if (input.me !== undefined) {
    const name = typeof input.me?.name === 'string' ? input.me.name.trim() : '';
    if (!name || name.length > MAX_ME_NAME || !isColor(input.me.color)) return fail('invalid_input', `Donne un nom (${MAX_ME_NAME} caractères au plus) et une couleur.`);
    settings.setMe({ name, color: input.me.color });
    presence?.meChanged();
  }
  if (input.notionUser !== undefined) {
    const u = input.notionUser;
    if (u !== null && (!u || !isId(u.id) || typeof u.name !== 'string' || u.name.length > 200)) return fail('invalid_input', 'Compte Notion invalide.');
    settings.setNotionUser(u ? { id: u.id, name: u.name.trim() } : null);
  }
  const newToken = input.token?.trim();
  if (newToken !== undefined && newToken !== '') {
    if (!(await settings.encryptionAvailable())) return fail('encryption_unavailable', 'Le chiffrement Windows (safeStorage) est indisponible : impossible d’enregistrer le token en sécurité.');
    const name = await guard(() => notion(newToken).whoAmI());
    if (!name.ok) return name;
    await settings.setToken(newToken, name.data);
    presence?.reset();
    cache.clear();
    clearImages();
  }

  if (input.rootPage !== undefined) {
    if (input.rootPage.trim() === '') {
      settings.setRootPage(null);
    } else {
      const id = parsePageId(input.rootPage);
      if (!id) return fail('invalid_input', 'Lien de page non reconnu. Copie le lien de la page dans Notion (••• → Copier le lien).');
      const token = await settings.getToken();
      if (!token) return fail('no_token', 'Enregistre d’abord le token de connexion Notion.');
      const page = await guard(() => notion(token).getPage(id));
      if (!page.ok) return page;
      settings.setRootPage(page.data);
    }
  }
  return { ok: true, data: await state() };
}

async function withToken<T>(fn: (api: NotionService) => Promise<T>): Promise<Result<T>> {
  const token = await settings.getToken();
  if (!token) return fail('no_token', 'Aucun token de connexion Notion enregistré.');
  return guard(() => fn(notion(token)));
}

const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{32,36}$/i.test(v);

/**
 * Mindmaps créées depuis l'app ces dernières minutes : la recherche Notion ne les voit pas tout de suite
 * (index en retard d'une dizaine de secondes), on les ajoute à la liste en attendant.
 */
const created = new Map<string, { summary: MindmapSummary; at: number }>();
const CREATED_GRACE_MS = 5 * 60_000;

async function listMindmaps(): Promise<Result<MindmapSummary[]>> {
  const r = await withToken((api) => api.listMindmaps());
  if (!r.ok) return r;
  const found = new Set(r.data.map((m) => m.dataSourceId));
  for (const [id, c] of created) {
    if (found.has(id) || Date.now() - c.at > CREATED_GRACE_MS) created.delete(id);
    else r.data.unshift(c.summary);
  }
  // Même retard pour une mindmap supprimée : la recherche la renvoie encore quelques secondes.
  for (const [id, at] of deleted) if (Date.now() - at > CREATED_GRACE_MS) deleted.delete(id);
  r.data = r.data.filter((m) => !deleted.has(m.dataSourceId));
  cache.setList(r.data);
  return r;
}

/** Mindmaps mises à la corbeille depuis l'app ces dernières minutes (ID de data source → date). */
const deleted = new Map<string, number>();

async function trashMindmap(input: unknown): Promise<Result<{ wholePage: boolean }>> {
  const m = input as { pageId?: unknown; databaseId?: unknown; dataSourceId?: unknown } | null;
  if (!m || !isId(m.pageId) || !isId(m.databaseId) || !isId(m.dataSourceId)) return fail('invalid_input', 'Mindmap invalide.');
  const r = await withToken((api) => api.trashMindmap({ pageId: m.pageId as string, databaseId: m.databaseId as string }));
  if (!r.ok) return r;
  const id = m.dataSourceId as string;
  deleted.set(id, Date.now());
  created.delete(id);
  placeCache.clear();
  const list = cache.getList()?.data;
  if (list) cache.setList(list.filter((x) => x.dataSourceId !== id));
  return { ok: true, data: { wholePage: r.data } };
}

/** Arbre des endroits (fenêtre « Nouvelle mindmap ») : chaque page dépliée est relue au plus toutes les 5 min. */
const placeCache = new Map<string, { at: number; data: PlaceNode[] }>();
const PLACE_CACHE_MS = 5 * 60_000;

/** Ajoute (ou remplace) une mindmap dans la liste en cache, en tête. */
function cacheSummary(m: MindmapSummary) {
  const list = cache.getList()?.data ?? [];
  cache.setList([m, ...list.filter((x) => x.dataSourceId !== m.dataSourceId)]);
}

async function createMindmap(input: unknown): Promise<Result<MindmapSummary>> {
  const i = input as { name?: unknown; place?: { kind?: unknown; id?: unknown }; inPlace?: unknown } | null;
  const place = i?.place;
  if (!place || (place.kind !== 'page' && place.kind !== 'database') || !isId(place.id)) return fail('invalid_input', 'Choisis la page ou la base où créer la mindmap.');
  const inPlace = i.inPlace === true;
  if (inPlace && place.kind !== 'page') return fail('invalid_input', 'Seule une page peut recevoir la mindmap directement.');
  const n = inPlace ? '' : cleanMindmapName(i.name);
  if (n === null) return fail('invalid_input', 'Donne un nom à la mindmap (200 caractères au plus).');
  const target = { kind: place.kind as 'page' | 'database', id: place.id };
  const r = await withToken((api) => (inPlace ? api.addMindmapToPage(target.id) : api.createMindmap(n, target)));
  if (r.ok) {
    placeCache.clear(); // la nouvelle page doit apparaître dans l'arbre
    created.set(r.data.dataSourceId, { summary: r.data, at: Date.now() });
    cacheSummary(r.data);
  }
  return r;
}

/**
 * Mindmap d'un lien « Ouvrir dans Mindmap » (ID de sa page conteneur) : d'abord la liste en cache,
 * sinon lue dans Notion.
 */
export async function resolveMindmap(pageId: string): Promise<Result<MindmapSummary>> {
  const id = canonicalId(pageId) ?? pageId;
  const known = cache.getList()?.data.find((m) => canonicalId(m.pageId) === id);
  if (known) return { ok: true, data: known };
  const r = await withToken((api) => api.findMindmap(id));
  if (!r.ok) return r;
  if (!r.data) return { ok: false, error: { code: 'not_found', message: 'Cette page Notion ne contient pas de mindmap (base « Nœuds » introuvable).' } };
  cacheSummary(r.data);
  return { ok: true, data: r.data };
}

/** Dernière lecture de chaque mindmap ouverte (base des relectures rapides). */
const live = new Map<string, { data: MindmapData; fullAt: number }>();
/**
 * Nœuds mis à la corbeille depuis l'app : retirés tout de suite de la dernière lecture, et ignorés quelque temps
 * (une relecture rapide ne voit pas les suppressions, et Notion renvoie encore la page quelques secondes).
 */
const trashed = new RecentlyTrashed();
function forgetNodes(ids: string[]) {
  trashed.add(ids);
  for (const entry of live.values()) entry.data = { ...entry.data, nodes: trashed.filter(entry.data.nodes) };
}

/** Relecture complète au moins toutes les 30 s : elle seule voit les nœuds supprimés par les autres. */
const FULL_EVERY_MS = 30_000;

/**
 * Relit une mindmap. Par défaut, seulement les pages modifiées depuis la dernière lecture (une requête),
 * avec une relecture complète régulière ; `full` force la relecture complète.
 */
async function fetchMindmap(dataSourceId: unknown, full: unknown): Promise<Result<MindmapData>> {
  if (!isId(dataSourceId)) return fail('invalid_input', 'Identifiant de mindmap invalide.');
  const prev = live.get(dataSourceId);
  const quick = full !== true && prev && Date.now() - prev.fullAt < FULL_EVERY_MS;
  let source: NotionService | null = null;
  const r = await withToken(async (api): Promise<MindmapData> => {
    source = api;
    if (!quick) return api.loadMindmap(dataSourceId);
    const changed = await api.loadChanges(dataSourceId, changesSince(prev.data.nodes, prev.data.fetchedAt));
    return { dataSourceId, nodes: mergeChanged(prev.data.nodes, changed), schema: prev.data.schema, fetchedAt: new Date().toISOString() };
  });
  if (!r.ok) return r;
  r.data.nodes = trashed.filter(r.data.nodes);
  attachImages(r.data.nodes);
  if (source) scheduleImages(dataSourceId, r.data.nodes, (source as NotionService).imageSource);
  const same = prev && JSON.stringify(prev.data.nodes) === JSON.stringify(r.data.nodes) && JSON.stringify(prev.data.schema) === JSON.stringify(r.data.schema);
  live.set(dataSourceId, { data: r.data, fullAt: quick ? prev.fullAt : Date.now() });
  if (!same) cache.setMindmap(r.data);
  return r;
}

// --- Édition : l'interface n'est pas digne de confiance, chaque entrée est vérifiée. -------

const isIdList = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length <= max && v.every(isId);
const isCoord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;
const isName = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_NAME;
const badInput = (what: string) => fail('invalid_input', `Modification refusée : ${what}.`);

/** Lien http(s) raisonnable (cible d'un raccourci). */
const isLink = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length > 2000) return false;
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
};
const isEmoji = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 16 && !/[\w\s<>]/.test(v);

async function createNode(input: unknown): Promise<Result<MindmapNode>> {
  const i = input as Record<string, unknown> | null;
  if (!i || !isId(i.dataSourceId) || !isName(i.name) || !isCoord(i.x) || !isCoord(i.y)) return badInput('nœud invalide');
  const parent = i.parent as { id?: unknown } | null | undefined;
  if (parent != null && !isId(parent.id)) return badInput('parent invalide');
  if (i.kind !== undefined && !['page', 'text', 'shortcut', 'frame'].includes(i.kind as string)) return badInput('type de nœud invalide');
  if (i.kind === 'shortcut' && !isLink(i.target)) return badInput('lien du raccourci invalide');
  if (i.icon != null && !isEmoji(i.icon)) return badInput('icône invalide');
  return withToken((api) =>
    api.createNode({
      dataSourceId: i.dataSourceId as string,
      name: (i.name as string).trim(),
      x: i.x as number,
      y: i.y as number,
      parent: parent ? { id: parent.id as string } : null,
      kind: i.kind as NodeKind | undefined,
      target: i.kind === 'shortcut' ? (i.target as string) : null,
      icon: (i.icon as string | null | undefined) ?? null,
    }),
  );
}

/** Lot de copies de nœuds (copier-coller, dupliquer) : au plus 200, champs vérifiés un par un. */
const MAX_COPY = 200;
const KINDS = ['page', 'text', 'shortcut', 'frame'];
function cleanCopies(v: unknown): NodeCopy[] | null {
  if (!Array.isArray(v) || !v.length || v.length > MAX_COPY) return null;
  const out: NodeCopy[] = [];
  const keys = new Set<string>();
  for (const raw of v as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object') return null;
    const { key, name, kind, target, icon, x, y, values, links, edgeStyles } = raw;
    if (typeof key !== 'string' || !key || key.length > 64 || keys.has(key)) return null;
    keys.add(key);
    if (!isName(name) || !KINDS.includes(kind as string) || !isCoord(x) || !isCoord(y)) return null;
    if (kind === 'shortcut' ? !isLink(target) : target != null) return null;
    if (icon != null && !isEmoji(icon)) return null;
    const style = { color: raw.color ?? null, shape: raw.shape ?? null, width: raw.width ?? null, height: raw.height ?? null, fontSize: raw.fontSize ?? null };
    if ((style.color !== null && !isColor(style.color)) || (style.shape !== null && !isShape(style.shape))) return null;
    if ((style.width !== null && !isBoxSize(style.width)) || (style.height !== null && !isBoxSize(style.height)) || (style.fontSize !== null && !isFontSize(style.fontSize))) return null;
    if (!values || typeof values !== 'object' || Array.isArray(values) || Object.keys(values).length > 100) return null;
    if (!Array.isArray(links) || links.length > MAX_LINKS || links.some((l) => typeof l !== 'string')) return null;
    if (!edgeStyles || typeof edgeStyles !== 'object' || Array.isArray(edgeStyles)) return null;
    const styles: Record<string, EdgeStyle> = {};
    for (const [k, es] of Object.entries(edgeStyles as Record<string, unknown>)) {
      const c = cleanEdgeStyle(es);
      if (c && links.includes(k)) styles[k] = c;
    }
    out.push({
      key,
      name: (name as string).trim(),
      kind: kind as NodeKind,
      target: kind === 'shortcut' ? (target as string) : null,
      icon: (icon as string | null | undefined) ?? null,
      x: x as number,
      y: y as number,
      ...(style as Pick<NodeCopy, 'color' | 'shape' | 'width' | 'height' | 'fontSize'>),
      values: values as NodeCopy['values'],
      links: links as string[],
      edgeStyles: styles,
    });
  }
  return out;
}

/** Patch de style valide : chaque champ présent a une valeur permise (null = défaut). */
function isStylePatch(v: unknown): v is NodeStylePatch {
  const p = v as Record<string, unknown> | null;
  if (!p || !isId(p.id)) return false;
  const opt = (k: string, ok: (x: unknown) => boolean) => p[k] === undefined || p[k] === null || ok(p[k]);
  if ((p.x === undefined) !== (p.y === undefined) || (p.x !== undefined && (!isCoord(p.x) || !isCoord(p.y)))) return false;
  return opt('color', isColor) && opt('shape', isShape) && opt('width', isBoxSize) && opt('height', isBoxSize) && opt('fontSize', isFontSize);
}

const MAX_STYLES_JSON = 50_000;

const isPropName = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_PROP_NAME;
const isPropType = (v: unknown): v is PropType => (PROP_TYPES as readonly unknown[]).includes(v);

/** Schéma changé depuis l'app : la dernière lecture le garde (les relectures rapides ne relisent pas le schéma). */
function rememberSchema(dataSourceId: string, r: Result<MindmapSchema>): Result<MindmapSchema> {
  const entry = live.get(dataSourceId);
  if (r.ok && entry) {
    entry.data = { ...entry.data, schema: r.data };
    cache.setMindmap(entry.data);
  }
  return r;
}

function registerEditing() {
  ipcMain.handle(CHANNELS.styleNodes, async (_e, dsId: unknown, patches: unknown): Promise<Result<void>> => {
    if (!isId(dsId) || !Array.isArray(patches) || patches.length > 500 || !patches.every(isStylePatch)) return badInput('style invalide');
    return withToken((api) => api.styleNodes(dsId, patches));
  });
  ipcMain.handle(CHANNELS.patchEdgeStyles, async (_e, dsId: unknown, id: unknown, set: unknown): Promise<Result<void>> => {
    if (!isId(dsId) || !isId(id)) return badInput('nœud invalide');
    const clean = cleanEdgeStyleSet(set);
    if (JSON.stringify(clean).length > MAX_STYLES_JSON) return badInput('trop de styles de flèches sur ce nœud');
    return withToken((api) => api.patchEdgeStyles(dsId, canonicalId(id) ?? id, clean));
  });
  ipcMain.handle(CHANNELS.setNodeValues, async (_e, dsId: unknown, id: unknown, values: unknown, base: unknown): Promise<Result<ValuesSaved>> => {
    const isValues = (x: unknown): x is Record<string, unknown> => {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
      const keys = Object.keys(x);
      return keys.length > 0 && keys.length <= 50 && keys.every(isPropName);
    };
    if (!isId(dsId) || !isId(id) || !isValues(values) || (base !== undefined && base !== null && !isValues(base))) return badInput('valeurs invalides');
    const r = await withToken((api) => api.setNodeValues(dsId, id, values, (base as Record<string, unknown> | null) ?? undefined));
    if (r.ok) rememberSchema(dsId, { ok: true, data: r.data.schema });
    return r;
  });
  ipcMain.handle(CHANNELS.addProperty, async (_e, dsId: unknown, name: unknown, type: unknown): Promise<Result<MindmapSchema>> => {
    if (!isId(dsId) || !isPropName(name) || !isPropType(type)) return badInput('propriété invalide');
    return rememberSchema(dsId, await withToken((api) => api.addProperty(dsId, name, type)));
  });
  ipcMain.handle(CHANNELS.updateProperty, async (_e, dsId: unknown, name: unknown, change: unknown): Promise<Result<MindmapSchema>> => {
    const c = change as { rename?: unknown; hidden?: unknown } | null;
    if (!isId(dsId) || !isPropName(name) || !c || typeof c !== 'object') return badInput('propriété invalide');
    if ((c.rename !== undefined && !isPropName(c.rename)) || (c.hidden !== undefined && typeof c.hidden !== 'boolean')) return badInput('propriété invalide');
    const clean = { rename: c.rename as string | undefined, hidden: c.hidden as boolean | undefined };
    const r = rememberSchema(dsId, await withToken((api) => api.updateProperty(dsId, name, clean)));
    // Renommée : les valeurs des nœuds sont rangées sous l'ancien nom, la prochaine lecture est complète.
    if (r.ok && clean.rename !== undefined) for (const entry of live.values()) entry.fullAt = 0;
    return r;
  });
  ipcMain.handle(CHANNELS.deleteProperty, async (_e, dsId: unknown, name: unknown): Promise<Result<MindmapSchema>> => {
    if (!isId(dsId) || !isPropName(name)) return badInput('propriété invalide');
    const r = rememberSchema(dsId, await withToken((api) => api.deleteProperty(dsId, name)));
    if (r.ok) for (const entry of live.values()) entry.fullAt = 0;
    return r;
  });
  ipcMain.handle(CHANNELS.scanNodeImage, async (_e, dsId: unknown, id: unknown): Promise<Result<void>> => {
    if (!isId(dsId) || !isId(id)) return badInput('nœud invalide');
    const pageId = canonicalId(id) ?? id;
    // Seulement un nœud Page de la mindmap ouverte.
    const node = live.get(dsId)?.data.nodes.find((n) => n.id === pageId);
    if (!node || node.kind !== 'page') return { ok: true, data: undefined };
    return withToken(async (api) => scanNow(dsId, pageId, api.imageSource));
  });
  // Inbox : commentaires des nœuds de la mindmap ouverte (ceux que l'app a lus, pas les cadres).
  ipcMain.handle(CHANNELS.listComments, (_e, dataSourceId: unknown) => {
    if (!isId(dataSourceId)) return badInput('mindmap invalide');
    const ids = (live.get(dataSourceId)?.data.nodes ?? []).filter((n) => n.kind !== 'frame').map((n) => n.id).slice(0, 500);
    return withToken((api) => api.listComments(ids));
  });
  ipcMain.handle(CHANNELS.listPeople, () => withToken((api) => api.listPeople()));
  ipcMain.handle(CHANNELS.createNode, (_e, input: unknown) => createNode(input));
  ipcMain.handle(CHANNELS.copyNodes, (_e, dataSourceId: unknown, items: unknown) => {
    const clean = cleanCopies(items);
    if (!isId(dataSourceId) || !clean) return badInput('nœuds à copier invalides');
    return withToken((api) => api.copyNodes(dataSourceId, clean));
  });
  // Presse-papiers : texte seulement (le contenu copié depuis l'app est du texte, voir clip.ts).
  ipcMain.on(CHANNELS.clipboardWrite, (_e, text: unknown) => {
    if (typeof text === 'string' && text.length <= 5_000_000) clipboard.writeText(text);
  });
  ipcMain.handle(CHANNELS.clipboardRead, () => clipboard.readText());
  ipcMain.handle(CHANNELS.renameNode, async (_e, id: unknown, name: unknown, base: unknown): Promise<Result<{ conflict: string | null }>> => {
    if (!isId(id) || !isName(name) || (base !== undefined && base !== null && (typeof base !== 'string' || base.length > MAX_NAME))) return badInput('nom invalide');
    return withToken((api) => api.renameNode(id, name.trim(), (base as string | null) ?? undefined));
  });
  ipcMain.handle(CHANNELS.moveNodes, async (_e, positions: unknown): Promise<Result<void>> => {
    const ok =
      Array.isArray(positions) &&
      positions.length <= 500 &&
      positions.every((p: Partial<NodePosition>) => p && isId(p.id) && isCoord(p.x) && isCoord(p.y));
    if (!ok) return badInput('positions invalides');
    return withToken((api) => api.moveNodes(positions as NodePosition[]));
  });
  ipcMain.handle(CHANNELS.updateLinks, async (_e, id: unknown, add: unknown, remove: unknown): Promise<Result<void>> => {
    if (!isId(id) || !isIdList(add, MAX_LINKS) || !isIdList(remove, 1000)) return badInput('flèches invalides');
    return withToken((api) => api.updateLinks(id, add, remove));
  });
  ipcMain.handle(CHANNELS.trashNodes, async (_e, ids: unknown): Promise<Result<void>> => {
    if (!isIdList(ids, 500)) return badInput('nœuds invalides');
    const r = await withToken((api) => api.trashNodes(ids));
    if (r.ok) forgetNodes(ids);
    return r;
  });
  ipcMain.handle(CHANNELS.restoreNodes, async (_e, ids: unknown): Promise<Result<void>> => {
    if (!isIdList(ids, 500)) return badInput('nœuds invalides');
    const r = await withToken((api) => api.restoreNodes(ids));
    // Page sortie de la corbeille : la prochaine lecture est complète, pour la retrouver à coup sûr.
    if (r.ok) {
      trashed.remove(ids);
      for (const entry of live.values()) entry.fullAt = 0;
    }
    return r;
  });
}

export function registerIpc(opts: {
  onBackgroundChange: (on: boolean) => void;
  takeOpenRequest: () => Result<MindmapSummary> | null;
  sendPresence: (state: PresenceState) => void;
  windowVisible: () => boolean;
}) {
  onBackgroundChange = opts.onBackgroundChange;
  presence = new Presence(
    async () => {
      const token = await settings.getToken();
      return token ? notion(token) : null;
    },
    opts.sendPresence,
    opts.windowVisible,
  );
  ipcMain.on(CHANNELS.setPresence, (_e, where: unknown) => {
    const w = where as { dataSourceId?: unknown; nodeId?: unknown } | null;
    if (w === null) return presence?.set(null);
    if (!w || !isId(w.dataSourceId) || (w.nodeId !== null && !isId(w.nodeId))) return;
    presence?.set({ dataSourceId: w.dataSourceId, nodeId: (w.nodeId as string | null) ?? null });
  });
  registerEditing();
  ipcMain.handle(CHANNELS.createMindmap, (_e, input: unknown) => createMindmap(input));
  ipcMain.handle(CHANNELS.searchPlaces, async (_e, query: unknown): Promise<Result<PlaceHit[]>> => {
    if (typeof query !== 'string' || query.length > 2000) return fail('invalid_input', 'Recherche invalide.');
    return withToken((api) => api.searchPlaces(query));
  });
  ipcMain.handle(CHANNELS.placeChildren, async (_e, kind: unknown, id: unknown): Promise<Result<PlaceNode[]>> => {
    if ((kind !== 'page' && kind !== 'database') || !isId(id)) return fail('invalid_input', 'Endroit invalide.');
    const key = `${kind}:${canonicalId(id) ?? id}`;
    const hit = placeCache.get(key);
    if (hit && Date.now() - hit.at < PLACE_CACHE_MS) return { ok: true, data: hit.data };
    // Bases « Nœuds » des mindmaps connues : pas proposées (y ajouter une ligne créerait un nœud).
    const known = new Set((cache.getList()?.data ?? []).map((m) => canonicalId(m.dataSourceId) ?? m.dataSourceId));
    const r = await withToken((api) => (kind === 'page' ? api.placeChildren(id, known) : api.databaseRows(id)));
    if (r.ok) placeCache.set(key, { at: Date.now(), data: r.data });
    return r;
  });
  ipcMain.handle(CHANNELS.takeOpenRequest, () => opts.takeOpenRequest());
  ipcMain.handle(CHANNELS.getSettings, async (): Promise<Result<SettingsState>> => ({ ok: true, data: await state() }));
  ipcMain.handle(CHANNELS.saveSettings, (_e, input: SaveSettingsInput) => saveSettings(input ?? {}));
  ipcMain.handle(CHANNELS.clearToken, async (): Promise<Result<SettingsState>> => {
    settings.clearToken();
    presence?.set(null);
    presence?.reset();
    cache.clear();
    clearImages();
    live.clear();
    created.clear();
    deleted.clear();
    placeCache.clear();
    service = null;
    return { ok: true, data: await state() };
  });
  ipcMain.handle(CHANNELS.cachedMindmaps, async (): Promise<Result<Cached<MindmapSummary[]>>> => ({ ok: true, data: cache.getList() }));
  ipcMain.handle(CHANNELS.listMindmaps, () => listMindmaps());
  ipcMain.handle(CHANNELS.trashMindmap, (_e, input: unknown) => trashMindmap(input));
  ipcMain.handle(CHANNELS.searchPages, async (_e, query: unknown, exclude: unknown): Promise<Result<PageHit[]>> => {
    if (typeof query !== 'string' || query.length > 2000 || (exclude !== undefined && exclude !== null && !isId(exclude))) return fail('invalid_input', 'Recherche invalide.');
    return withToken((api) => api.searchPages(query, (exclude as string | null | undefined) ?? undefined));
  });
  ipcMain.handle(CHANNELS.cachedMindmap, async (_e, id: unknown): Promise<Result<MindmapData | null>> =>
    isId(id) ? { ok: true, data: cache.getMindmap(id) } : fail('invalid_input', 'Identifiant de mindmap invalide.'),
  );
  ipcMain.handle(CHANNELS.fetchMindmap, (_e, id: unknown, full: unknown) => fetchMindmap(id, full));
  ipcMain.handle(CHANNELS.openExternal, (_e, url: unknown) => openLink(url));
}
