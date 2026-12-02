// Canaux IPC entre l'interface et le processus principal. Tout renvoie un Result (jamais d'exception).
import { ipcMain, shell } from 'electron';
import type { Cached, MindmapData, MindmapSummary, Result, SaveSettingsInput, SettingsState } from '@shared/types';
import { parsePageId } from '@shared/notion-ids';
import { CHANNELS } from '@shared/channels';
import { settings } from './settings';
import { cache } from './cache';
import { NotionService, toAppError } from './notion/service';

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

async function fetchMindmap(dataSourceId: unknown): Promise<Result<MindmapData>> {
  if (!isId(dataSourceId)) return fail('invalid_input', 'Identifiant de mindmap invalide.');
  const r = await withToken((api) => api.loadMindmap(dataSourceId));
  if (r.ok) cache.setMindmap(r.data);
  return r;
}

export function registerIpc() {
  ipcMain.handle(CHANNELS.getSettings, async (): Promise<Result<SettingsState>> => ({ ok: true, data: await state() }));
  ipcMain.handle(CHANNELS.saveSettings, (_e, input: SaveSettingsInput) => saveSettings(input ?? {}));
  ipcMain.handle(CHANNELS.clearToken, async (): Promise<Result<SettingsState>> => {
    settings.clearToken();
    cache.clear();
    service = null;
    return { ok: true, data: await state() };
  });
  ipcMain.handle(CHANNELS.cachedMindmaps, async (): Promise<Result<Cached<MindmapSummary[]>>> => ({ ok: true, data: cache.getList() }));
  ipcMain.handle(CHANNELS.listMindmaps, () => listMindmaps());
  ipcMain.handle(CHANNELS.cachedMindmap, async (_e, id: unknown): Promise<Result<MindmapData | null>> =>
    isId(id) ? { ok: true, data: cache.getMindmap(id) } : fail('invalid_input', 'Identifiant de mindmap invalide.'),
  );
  ipcMain.handle(CHANNELS.fetchMindmap, (_e, id: unknown) => fetchMindmap(id));
  ipcMain.handle(CHANNELS.openExternal, async (_e, url: string) => {
    // Seuls les liens web sont ouverts dans le navigateur.
    if (typeof url === 'string' && /^https:\/\//i.test(url)) await shell.openExternal(url);
  });
}
