// Noms des canaux IPC, partagés par le processus principal et le preload.
export const CHANNELS = {
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  clearToken: 'settings:clear-token',
  cachedMindmaps: 'mindmaps:cached',
  listMindmaps: 'mindmaps:list',
  createMindmap: 'mindmaps:create',
  trashMindmap: 'mindmaps:trash',
  copyNodes: 'node:copy',
  clipboardWrite: 'clipboard:write',
  clipboardRead: 'clipboard:read',
  searchPlaces: 'mindmaps:search-places',
  placeChildren: 'mindmaps:place-children',
  takeOpenRequest: 'mindmaps:take-open-request',
  /** Événement main → interface : un lien « Ouvrir dans Mindmap » a été cliqué. */
  openRequestEvent: 'mindmaps:open-request',
  searchPages: 'pages:search',
  cachedMindmap: 'mindmap:cached',
  fetchMindmap: 'mindmap:fetch',
  openExternal: 'shell:open-external',
  createNode: 'node:create',
  renameNode: 'node:rename',
  moveNodes: 'node:move',
  updateLinks: 'node:update-links',
  trashNodes: 'node:trash',
  restoreNodes: 'node:restore',
  styleNodes: 'node:style',
  patchEdgeStyles: 'node:edge-styles',
  setNodeValues: 'node:values',
  addProperty: 'props:add',
  updateProperty: 'props:update',
  deleteProperty: 'props:delete',
  /** Événement main → interface : images de nœuds lues. */
  imagesUpdatedEvent: 'images:updated',
  scanNodeImage: 'images:scan',
  /** Interface → main : nombre d'écritures Notion en attente (avertir avant de quitter). */
  pendingWrites: 'sync:pending',
  /** Interface → main : mindmap ouverte et nœud sélectionné. */
  setPresence: 'presence:set',
  /** Événement main → interface : qui est connecté. */
  presenceEvent: 'presence:update',
  listComments: 'inbox:comments',
  listPeople: 'inbox:people',
  peekOpen: 'peek:open',
  peekBounds: 'peek:bounds',
  peekClose: 'peek:close',
  peekBack: 'peek:back',
  peekReload: 'peek:reload',
  peekOpenInNotion: 'peek:open-in-notion',
  /** Événement main → interface. */
  peekState: 'peek:state',
  /** Mise à jour automatique. */
  updateReady: 'update:ready',
  installUpdate: 'update:install',
  /** Événement main → interface : une nouvelle version est téléchargée. */
  updateReadyEvent: 'update:ready-event',
} as const;
