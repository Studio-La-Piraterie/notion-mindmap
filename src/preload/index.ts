// Pont sécurisé : expose à l'interface uniquement les fonctions de MindmapApi.
import { contextBridge, ipcRenderer } from 'electron';
import type { MindmapApi } from '@shared/types';
import { CHANNELS } from '@shared/channels';

const api: MindmapApi = {
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  saveSettings: (input) => ipcRenderer.invoke(CHANNELS.saveSettings, input),
  clearToken: () => ipcRenderer.invoke(CHANNELS.clearToken),
  listMindmaps: () => ipcRenderer.invoke(CHANNELS.listMindmaps),
  openExternal: (url) => ipcRenderer.invoke(CHANNELS.openExternal, url),
};

contextBridge.exposeInMainWorld('api', api);
