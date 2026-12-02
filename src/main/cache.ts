// Cache local (JSON dans %APPDATA%/notion-mindmap/cache) : affichage instantané avant la synchro Notion.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { Cached, MindmapData, MindmapSummary } from '@shared/types';

const dir = () => path.join(app.getPath('userData'), 'cache');
const safeName = (id: string) => id.replace(/[^0-9a-z]/gi, '');

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir(), file), 'utf8')) as T;
  } catch {
    return null;
  }
}

function writeJson(file: string, value: unknown) {
  fs.mkdirSync(dir(), { recursive: true });
  const target = path.join(dir(), file);
  fs.writeFileSync(target + '.tmp', JSON.stringify(value));
  fs.renameSync(target + '.tmp', target);
}

export const cache = {
  getList: () => readJson<NonNullable<Cached<MindmapSummary[]>>>('mindmaps.json'),
  setList: (data: MindmapSummary[]) => writeJson('mindmaps.json', { data, fetchedAt: new Date().toISOString() }),
  getMindmap: (dataSourceId: string) => readJson<MindmapData>(`mindmap-${safeName(dataSourceId)}.json`),
  setMindmap: (data: MindmapData) => writeJson(`mindmap-${safeName(data.dataSourceId)}.json`, data),
  /** Au changement de token, le cache d'un autre compte n'a plus de sens. */
  clear: () => fs.rmSync(dir(), { recursive: true, force: true }),
};
