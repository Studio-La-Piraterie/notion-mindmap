// Canaux IPC entre l'interface et le processus principal. Tout renvoie un Result (jamais d'exception).
import { ipcMain } from 'electron';
import type { Cached, MindmapData, MindmapNode, MindmapSummary, NodePosition, Result, SaveSettingsInput, SettingsState } from '@shared/types';
import { parsePageId } from '@shared/notion-ids';
import { CHANNELS } from '@shared/channels';
import { settings } from './settings';
import { cache } from './cache';
import { NotionService, toAppError } from './notion/service';
import { openLink } from './open-link';
import { MAX_LINKS, MAX_NAME } from './notion/writes';
import { changesSince, mergeChanged } from './notion/incremental';
import { canonicalId, cleanEdgeStyleSet, isBoxSize, isColor, isFontSize, isShape, type NodeStylePatch } from '@shared/styles';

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
  };
}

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
  const newToken = input.token?.trim();
  if (newToken !== undefined && newToken !== '') {
    if (!(await settings.encryptionAvailable())) return fail('encryption_unavailable', 'Le chiffrement Windows (safeStorage) est indisponible : impossible d’enregistrer le token en sécurité.');
    const name = await guard(() => notion(newToken).whoAmI());
    if (!name.ok) return name;
    await settings.setToken(newToken, name.data);
    cache.clear();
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

async function listMindmaps(): Promise<Result<MindmapSummary[]>> {
  const r = await withToken((api) => api.listMindmaps());
  if (r.ok) cache.setList(r.data);
  return r;
}

/** Dernière lecture de chaque mindmap ouverte (base des relectures rapides). */
const live = new Map<string, { data: MindmapData; fullAt: number }>();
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
  const r = await withToken(async (api): Promise<MindmapData> => {
    if (!quick) return api.loadMindmap(dataSourceId);
    const changed = await api.loadChanges(dataSourceId, changesSince(prev.data.nodes, prev.data.fetchedAt));
    return { dataSourceId, nodes: mergeChanged(prev.data.nodes, changed), fetchedAt: new Date().toISOString() };
  });
  if (!r.ok) return r;
  const same = prev && JSON.stringify(prev.data.nodes) === JSON.stringify(r.data.nodes);
  live.set(dataSourceId, { data: r.data, fullAt: quick ? prev.fullAt : Date.now() });
  if (!same) cache.setMindmap(r.data);
  return r;
}

// --- Édition : l'interface n'est pas digne de confiance, chaque entrée est vérifiée. -------

const isIdList = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length <= max && v.every(isId);
const isCoord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;
const isName = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_NAME;
const badInput = (what: string) => fail('invalid_input', `Modification refusée : ${what}.`);

async function createNode(input: unknown): Promise<Result<MindmapNode>> {
  const i = input as Record<string, unknown> | null;
  if (!i || !isId(i.dataSourceId) || !isName(i.name) || !isCoord(i.x) || !isCoord(i.y)) return badInput('nœud invalide');
  const parent = i.parent as { id?: unknown } | null | undefined;
  if (parent != null && !isId(parent.id)) return badInput('parent invalide');
  if (i.kind !== undefined && i.kind !== 'page' && i.kind !== 'text') return badInput('type de nœud invalide');
  return withToken((api) =>
    api.createNode({
      dataSourceId: i.dataSourceId as string,
      name: (i.name as string).trim(),
      x: i.x as number,
      y: i.y as number,
      parent: parent ? { id: parent.id as string } : null,
      kind: i.kind as 'page' | 'text' | undefined,
    }),
  );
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
  ipcMain.handle(CHANNELS.createNode, (_e, input: unknown) => createNode(input));
  ipcMain.handle(CHANNELS.renameNode, async (_e, id: unknown, name: unknown): Promise<Result<void>> => {
    if (!isId(id) || !isName(name)) return badInput('nom invalide');
    return withToken((api) => api.renameNode(id, name.trim()));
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
    return withToken((api) => api.trashNodes(ids));
  });
  ipcMain.handle(CHANNELS.restoreNodes, async (_e, ids: unknown): Promise<Result<void>> => {
    if (!isIdList(ids, 500)) return badInput('nœuds invalides');
    return withToken((api) => api.restoreNodes(ids));
  });
}

export function registerIpc() {
  registerEditing();
  ipcMain.handle(CHANNELS.getSettings, async (): Promise<Result<SettingsState>> => ({ ok: true, data: await state() }));
  ipcMain.handle(CHANNELS.saveSettings, (_e, input: SaveSettingsInput) => saveSettings(input ?? {}));
  ipcMain.handle(CHANNELS.clearToken, async (): Promise<Result<SettingsState>> => {
    settings.clearToken();
    cache.clear();
    live.clear();
    service = null;
    return { ok: true, data: await state() };
  });
  ipcMain.handle(CHANNELS.cachedMindmaps, async (): Promise<Result<Cached<MindmapSummary[]>>> => ({ ok: true, data: cache.getList() }));
  ipcMain.handle(CHANNELS.listMindmaps, () => listMindmaps());
  ipcMain.handle(CHANNELS.cachedMindmap, async (_e, id: unknown): Promise<Result<MindmapData | null>> =>
    isId(id) ? { ok: true, data: cache.getMindmap(id) } : fail('invalid_input', 'Identifiant de mindmap invalide.'),
  );
  ipcMain.handle(CHANNELS.fetchMindmap, (_e, id: unknown, full: unknown) => fetchMindmap(id, full));
  ipcMain.handle(CHANNELS.openExternal, (_e, url: unknown) => openLink(url));
}
