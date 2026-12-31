import { contextBridge, ipcRenderer } from 'electron';
import type { Request } from './simulation';
import type { Activity } from './control';
contextBridge.exposeInMainWorld('hub', {
  release: (action: 'check' | 'open') => ipcRenderer.invoke('hub:release', action),
  assistant: (command: string, origin?: string) => ipcRenderer.invoke('hub:assistant', command, origin),
  workbench: (action: string, edition?: string) => ipcRenderer.invoke('hub:workbench', action, edition),
  cycle: (command: string, options?: unknown) => ipcRenderer.invoke('hub:cycle', command, options),
  simulate: (req: Request) => ipcRenderer.invoke('hub:simulate', req),
  cancel: () => ipcRenderer.send('hub:cancel'),
  palette: (look: unknown) => ipcRenderer.send('hub:palette',look),
  activity: (callback: (value: Activity) => void) => {
    const listener = (_: Electron.IpcRendererEvent, value: Activity) => callback(value);
    ipcRenderer.on('hub:activity', listener);
    ipcRenderer.send('hub:activity');
    return () => { ipcRenderer.off('hub:activity', listener); };
  },
  theme: (value: string) => ipcRenderer.send('hub:theme', value),
  record: (id: number | string) => ipcRenderer.invoke('hub:replay', id),
  report: (revision: number, frames: number[]) => ipcRenderer.invoke('hub:report', revision, frames),
  recent: () => ipcRenderer.invoke('hub:recent'),
  support: () => ipcRenderer.invoke('hub:support'),
  startup: (enabled: boolean) => ipcRenderer.invoke('hub:startup', enabled),
  listen: () => ipcRenderer.invoke('live:start', { recordVideo: false, continuous: true }),
  stop: () => ipcRenderer.invoke('live:stop'),
  live: () => ipcRenderer.invoke('hub:live'),
  probe: () => ipcRenderer.invoke('hub:probe'),
  command: (callback: (command: string) => void) => ipcRenderer.on('hub:command', (_, cmd) => callback(cmd)),
});
