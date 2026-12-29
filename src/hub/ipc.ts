import { BrowserWindow, dialog, ipcMain, Menu, app, nativeTheme } from 'electron';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Recording } from './state';
import { recentRecords } from './records';

const fixtures = [
  'v3_1_1-single-full',
  'v3_1_1-multi-full',
  'v3_1_1-single-early-stop',
  'v3_1-multi-full',
  'v3_1-multi-no300',
  'v3_1-multi-early-stop',
];

export function installHub(root: string, getWindow: () => BrowserWindow | null, recordsDir: () => string) {
  ipcMain.on('hub:theme', (e, theme) => {
    if (e.sender === getWindow()?.webContents && ['dark', 'light', 'system'].includes(theme))
      nativeTheme.themeSource = theme;
  });
  ipcMain.handle('hub:recent', (e) => {
    if (e.sender !== getWindow()?.webContents) return [];
    return recentRecords(recordsDir());
  });
  let active: Worker | undefined;
  ipcMain.handle('hub:replay', async (event, id: number | string) => {
    const owner = getWindow();
    if (!owner || event.sender !== owner.webContents) throw Error('窗口已关闭');
    let file: string;
    if (typeof id === 'string') {
      const dir = recordsDir();
      if (!(await recentRecords(dir)).some((r) => r.file === id)) throw Error('记录已移除');
      file = join(dir, id);
    } else if (id === -1) {
      const result = await dialog.showOpenDialog(owner, {
        title: '导入 Arknights Live 回放',
        properties: ['openFile'],
        filters: [{ name: '对局回放', extensions: ['jsonl'] }],
      });
      if (result.canceled || !result.filePaths[0]) return null;
      file = result.filePaths[0];
    } else {
      if (!Number.isInteger(id) || !fixtures[id]) throw Error('未知回放');
      file = join(root, 'scripts', 'fixtures', 'records', 'fixture-' + fixtures[id] + '.jsonl');
    }
    void active?.terminate();
    return new Promise<Recording>((resolve, reject) => {
      const worker = (active = new Worker(join(__dirname, 'replay.js'), {
        workerData: { root, file, hubReplay: true },
        resourceLimits: { maxOldGenerationSizeMb: 384 },
      }));
      const timer = setTimeout(() => void worker.terminate(), 20000);
      worker.once('message', resolve);
      worker.once('error', () => reject(Error('回放文件无法解析')));
      worker.once('exit', () => {
        clearTimeout(timer);
        if (active === worker) active = undefined;
        reject(Error('回放读取中断'));
      });
    });
  });
}

export function caption() {
  return {
    color: '#00000000',
    symbolColor: nativeTheme.shouldUseDarkColors ? '#e1e5ed' : '#253047',
    height: 32,
  };
}
export function setupWindow(win: BrowserWindow, root: string, check: boolean) {
  const retint = () => {
    if (!win.isDestroyed()) win.setTitleBarOverlay(caption());
  };
  nativeTheme.on('updated', retint);
  win.once('closed', () => nativeTheme.off('updated', retint));
  const send = (cmd: string) => () => win.webContents.send('hub:command', cmd);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.setMenu(
    Menu.buildFromTemplate([
      {
        label: '对局',
        submenu: [
          { label: '导入回放', accelerator: 'Ctrl+O', click: send('import') },
          { label: '上一回合', accelerator: 'Alt+Left', click: send('prev') },
          { label: '下一回合', accelerator: 'Alt+Right', click: send('next') },
          { label: '策略偏好', accelerator: 'Ctrl+,', click: send('settings') },
          { role: 'quit', label: '退出' },
        ],
      },
      {
        label: '显示',
        submenu: [
          { label: '切换侧栏', accelerator: 'Ctrl+B', click: send('sidebar') },
          { role: 'zoomIn', label: '放大' },
          { role: 'zoomOut', label: '缩小' },
          { role: 'resetZoom', label: '实际大小' },
        ],
      },
    ]),
  );
  if (check)
    win.webContents.once('did-finish-load', () => {
      require(join(root, 'scripts', 'hub-review.cjs'))(win)
        .then(() => app.exit(0))
        .catch((err: unknown) => {
          console.error(err);
          app.exit(1);
        });
    });
}
