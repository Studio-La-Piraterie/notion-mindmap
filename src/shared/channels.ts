// Noms des canaux IPC, partagés par le processus principal et le preload.
export const CHANNELS = {
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  clearToken: 'settings:clear-token',
  listMindmaps: 'mindmaps:list',
  openExternal: 'shell:open-external',
} as const;
