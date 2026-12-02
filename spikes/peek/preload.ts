import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('spike', {
  open: (input: string) => ipcRenderer.invoke('open', input),
  home: () => ipcRenderer.invoke('home'),
  back: () => ipcRenderer.invoke('back'),
  reload: () => ipcRenderer.invoke('reload'),
  devtools: () => ipcRenderer.invoke('devtools'),
  sessionStatus: () => ipcRenderer.invoke('session-status'),
  clearSession: () => ipcRenderer.invoke('clear-session'),
  restart: () => ipcRenderer.invoke('restart'),
  onLog: (cb: (line: string) => void) => ipcRenderer.on('log', (_e, line) => cb(line)),
  onState: (cb: (s: unknown) => void) => ipcRenderer.on('state', (_e, s) => cb(s)),
});
