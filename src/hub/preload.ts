import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('hub', {
  record: (id: number) => ipcRenderer.invoke('hub:replay', id),
  listen: () => ipcRenderer.invoke('live:start', { recordVideo: false, continuous: false }),
  stop: () => ipcRenderer.invoke('live:stop'),
  live: () => ipcRenderer.invoke('hub:live'),
  pin: (value: boolean) => ipcRenderer.invoke('hub:pin', value),
  command: (callback: (command: string) => void) => ipcRenderer.on('hub:command', (_, cmd) => callback(cmd)),
});
