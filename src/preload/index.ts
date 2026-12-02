// Pont sécurisé : expose à l'interface uniquement les fonctions de MindmapApi.
import { contextBridge, ipcRenderer } from 'electron';
import type { MindmapApi } from '@shared/types';
import { CHANNELS } from '@shared/channels';

const api: MindmapApi = {
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  saveSettings: (input) => ipcRenderer.invoke(CHANNELS.saveSettings, input),
  clearToken: () => ipcRenderer.invoke(CHANNELS.clearToken),
  cachedMindmaps: () => ipcRenderer.invoke(CHANNELS.cachedMindmaps),
  listMindmaps: () => ipcRenderer.invoke(CHANNELS.listMindmaps),
  cachedMindmap: (id) => ipcRenderer.invoke(CHANNELS.cachedMindmap, id),
  fetchMindmap: (id) => ipcRenderer.invoke(CHANNELS.fetchMindmap, id),
  openExternal: (url) => ipcRenderer.invoke(CHANNELS.openExternal, url),
};

contextBridge.exposeInMainWorld('api', api);
