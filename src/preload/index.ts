// Pont sécurisé : expose à l'interface uniquement les fonctions de MindmapApi.
import { contextBridge, ipcRenderer } from 'electron';
import type { MindmapApi, PeekState, PresenceState } from '@shared/types';
import { CHANNELS } from '@shared/channels';

const api: MindmapApi = {
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  saveSettings: (input) => ipcRenderer.invoke(CHANNELS.saveSettings, input),
  clearToken: () => ipcRenderer.invoke(CHANNELS.clearToken),
  cachedMindmaps: () => ipcRenderer.invoke(CHANNELS.cachedMindmaps),
  listMindmaps: () => ipcRenderer.invoke(CHANNELS.listMindmaps),
  searchPages: (query, exclude) => ipcRenderer.invoke(CHANNELS.searchPages, query, exclude),
  cachedMindmap: (id) => ipcRenderer.invoke(CHANNELS.cachedMindmap, id),
  fetchMindmap: (id, full) => ipcRenderer.invoke(CHANNELS.fetchMindmap, id, full),
  openExternal: (url) => ipcRenderer.invoke(CHANNELS.openExternal, url),
  searchPlaces: (query) => ipcRenderer.invoke(CHANNELS.searchPlaces, query),
  placeChildren: (kind, id) => ipcRenderer.invoke(CHANNELS.placeChildren, kind, id),
  createMindmap: (input) => ipcRenderer.invoke(CHANNELS.createMindmap, input),
  copyNodes: (dataSourceId, items) => ipcRenderer.invoke(CHANNELS.copyNodes, dataSourceId, items),
  clipboardWrite: (text) => ipcRenderer.send(CHANNELS.clipboardWrite, text),
  clipboardRead: () => ipcRenderer.invoke(CHANNELS.clipboardRead),
  trashMindmap: (m) => ipcRenderer.invoke(CHANNELS.trashMindmap, { pageId: m.pageId, databaseId: m.databaseId, dataSourceId: m.dataSourceId }),
  takeOpenRequest: () => ipcRenderer.invoke(CHANNELS.takeOpenRequest),
  onOpenRequest: (listener) => {
    const handler = () => listener();
    ipcRenderer.on(CHANNELS.openRequestEvent, handler);
    return () => ipcRenderer.removeListener(CHANNELS.openRequestEvent, handler);
  },
  createNode: (input) => ipcRenderer.invoke(CHANNELS.createNode, input),
  renameNode: (id, name, base) => ipcRenderer.invoke(CHANNELS.renameNode, id, name, base),
  moveNodes: (positions) => ipcRenderer.invoke(CHANNELS.moveNodes, positions),
  updateLinks: (id, add, remove) => ipcRenderer.invoke(CHANNELS.updateLinks, id, add, remove),
  trashNodes: (ids) => ipcRenderer.invoke(CHANNELS.trashNodes, ids),
  restoreNodes: (ids) => ipcRenderer.invoke(CHANNELS.restoreNodes, ids),
  styleNodes: (dataSourceId, patches) => ipcRenderer.invoke(CHANNELS.styleNodes, dataSourceId, patches),
  patchEdgeStyles: (dsId, id, set) => ipcRenderer.invoke(CHANNELS.patchEdgeStyles, dsId, id, set),
  setNodeValues: (dsId, id, values, base) => ipcRenderer.invoke(CHANNELS.setNodeValues, dsId, id, values, base),
  addProperty: (dsId, name, type) => ipcRenderer.invoke(CHANNELS.addProperty, dsId, name, type),
  updateProperty: (dsId, name, change) => ipcRenderer.invoke(CHANNELS.updateProperty, dsId, name, change),
  deleteProperty: (dsId, name) => ipcRenderer.invoke(CHANNELS.deleteProperty, dsId, name),
  scanNodeImage: (dsId, id) => ipcRenderer.invoke(CHANNELS.scanNodeImage, dsId, id),
  reportPendingWrites: (count) => ipcRenderer.send(CHANNELS.pendingWrites, count),
  setPresence: (where) => ipcRenderer.send(CHANNELS.setPresence, where),
  listComments: (dataSourceId) => ipcRenderer.invoke(CHANNELS.listComments, dataSourceId),
  listPeople: () => ipcRenderer.invoke(CHANNELS.listPeople),
  onPresence: (listener) => {
    const handler = (_e: unknown, state: PresenceState) => listener(state);
    ipcRenderer.on(CHANNELS.presenceEvent, handler);
    return () => ipcRenderer.removeListener(CHANNELS.presenceEvent, handler);
  },
  onImagesUpdated: (listener) => {
    const handler = (_e: unknown, dsId: string) => listener(dsId);
    ipcRenderer.on(CHANNELS.imagesUpdatedEvent, handler);
    return () => ipcRenderer.removeListener(CHANNELS.imagesUpdatedEvent, handler);
  },
  peekOpen: (url, bounds) => ipcRenderer.invoke(CHANNELS.peekOpen, url, bounds),
  peekBounds: (bounds) => ipcRenderer.invoke(CHANNELS.peekBounds, bounds),
  peekClose: () => ipcRenderer.invoke(CHANNELS.peekClose),
  peekBack: () => ipcRenderer.invoke(CHANNELS.peekBack),
  peekReload: () => ipcRenderer.invoke(CHANNELS.peekReload),
  peekOpenInNotion: () => ipcRenderer.invoke(CHANNELS.peekOpenInNotion),
  onPeekState: (listener) => {
    const handler = (_e: unknown, state: PeekState) => listener(state);
    ipcRenderer.on(CHANNELS.peekState, handler);
    return () => ipcRenderer.removeListener(CHANNELS.peekState, handler);
  },
  updateReady: () => ipcRenderer.invoke(CHANNELS.updateReady),
  installUpdate: () => ipcRenderer.invoke(CHANNELS.installUpdate),
  onUpdateReady: (listener) => {
    const handler = (_e: unknown, version: string) => listener(version);
    ipcRenderer.on(CHANNELS.updateReadyEvent, handler);
    return () => ipcRenderer.removeListener(CHANNELS.updateReadyEvent, handler);
  },
};

contextBridge.exposeInMainWorld('api', api);
