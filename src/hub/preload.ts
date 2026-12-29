import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('hub', {
  theme: (value: string) => ipcRenderer.send('hub:theme', value),
  record: (id: number | string) => ipcRenderer.invoke('hub:replay', id),
  recent: () => ipcRenderer.invoke('hub:recent'),
  listen: () => ipcRenderer.invoke('live:start', { recordVideo: false, continuous: false }),
  stop: () => ipcRenderer.invoke('live:stop'),
  live: () => ipcRenderer.invoke('hub:live'),
  probe: () => ipcRenderer.invoke('hub:probe'),
  command: (callback: (command: string) => void) => ipcRenderer.on('hub:command', (_, cmd) => callback(cmd)),
});
