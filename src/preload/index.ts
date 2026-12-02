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
  createNode: (input) => ipcRenderer.invoke(CHANNELS.createNode, input),
  renameNode: (id, name) => ipcRenderer.invoke(CHANNELS.renameNode, id, name),
  moveNodes: (positions) => ipcRenderer.invoke(CHANNELS.moveNodes, positions),
  setLinks: (id, links) => ipcRenderer.invoke(CHANNELS.setLinks, id, links),
  trashNodes: (ids) => ipcRenderer.invoke(CHANNELS.trashNodes, ids),
};

contextBridge.exposeInMainWorld('api', api);
