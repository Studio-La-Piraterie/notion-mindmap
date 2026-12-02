// Noms des canaux IPC, partagés par le processus principal et le preload.
export const CHANNELS = {
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  clearToken: 'settings:clear-token',
  cachedMindmaps: 'mindmaps:cached',
  listMindmaps: 'mindmaps:list',
  cachedMindmap: 'mindmap:cached',
  fetchMindmap: 'mindmap:fetch',
  openExternal: 'shell:open-external',
  createNode: 'node:create',
  renameNode: 'node:rename',
  moveNodes: 'node:move',
  setLinks: 'node:set-links',
  trashNodes: 'node:trash',
  peekOpen: 'peek:open',
  peekBounds: 'peek:bounds',
  peekClose: 'peek:close',
  peekBack: 'peek:back',
  peekReload: 'peek:reload',
  peekOpenInNotion: 'peek:open-in-notion',
  /** Événement main → interface. */
  peekState: 'peek:state',
} as const;
