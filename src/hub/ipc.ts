import { BrowserWindow, dialog, ipcMain, Menu, app, nativeTheme, shell } from 'electron';
import { checkPreview, releasesUrl } from './version';
import { extname, join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { formatReport, roundSummary, type RoundSummary } from './report';
import { Worker } from 'node:worker_threads';
import { statSync } from 'node:fs';
import type { LiveEngine } from '../engine/engine';
import type { ChessData } from '../engine/chess';
import { SimWorkerHostClient } from '../main/sim-service';
import type { Live } from './live';
import { compare, prepare, unavailable, type Request, type Inputs, type Comparison } from './simulation';
import type { Recording } from './state';
import { recentRecords, localKey } from './records';
import { optimize } from './placement';
import { supportCatalog } from './market-catalog';
import { controls } from './control';
import { installWorkbench } from './workbench';
import { installAssistant } from './assistant';
import { arrange } from './manual';

const fixtures = [
  'v3_1_1-single-full',
  'v3_1_1-multi-full',
  'v3_1_1-single-early-stop',
  'v3_1-multi-full',
  'v3_1-multi-no300',
  'v3_1-multi-early-stop',
];

function stamp(file: string) {
  const { size, mtimeMs, ino } = statSync(file);
  return [size, mtimeMs, ino].join('/');
}
type Context = {
  chess: ChessData;
  engine: () => LiveEngine;
  live: () => Live;
  trade: import('./trade').TradeSource;
  bans: () => import('./bans').Bans | undefined;
  hostScript: string;
  spRoot: string;
};
export function installHub(
  root: string,
  getWindow: () => BrowserWindow | null,
  recordsDir: () => string,
  ctx: Context,
) {
  const host = new SimWorkerHostClient({
    hostScript: ctx.hostScript,
    spRoot: ctx.spRoot,
    idleTimeoutMs: 60000,
  });
  const catalog = supportCatalog(ctx.chess);
  ipcMain.handle('hub:release', async (event, action: unknown) => {
    const owner = getWindow();
    if (!owner || event.sender !== owner.webContents || event.senderFrame !== owner.webContents.mainFrame)
      return null;
    if (process.argv.includes('--hub-check')) return null;
    if (action === 'check') return checkPreview();
    if (action === 'open') await shell.openExternal(releasesUrl);
    return null;
  });
  const control = controls(
    root,
    catalog,
    () => {
      const v = ctx.live().state;
      return v ? [...v.board, ...v.bench].map((u) => u.n) : [];
    },
    process.argv.includes('--hub-check'),
    ctx.bans,
    ctx.trade,
    (activity) => {
      const owner = getWindow();
      if (owner && !owner.isDestroyed() && !owner.webContents.isDestroyed())
        owner.webContents.send('hub:activity', activity);
    },
  );
  ipcMain.on('hub:activity', (event) => {
    const owner = getWindow();
    if (owner && event.sender === owner.webContents && event.senderFrame === owner.webContents.mainFrame)
      event.reply('hub:activity', control.activity());
  });
  installAssistant(root, getWindow, catalog, control, process.argv.includes('--hub-check'), ctx.trade);
  installWorkbench(root, getWindow, control, process.argv.includes('--hub-check'), ctx.trade, ctx.bans);
  for (const tool of ['cycle'] as const) {
    ipcMain.handle('hub:' + tool, (event, command, options) => {
      const owner = getWindow();
      if (!owner || event.sender !== owner.webContents || event.senderFrame !== owner.webContents.mainFrame)
        return null;
      const status = control.handle(tool, command, options);
      if (command === 'start' && status.busy && !owner.listeners('closed').includes(control.stop)) {
        owner.on('closed', control.stop);
        owner.webContents.on('render-process-gone', control.stop);
        owner.webContents.on('did-start-navigation', (e) => {
          if (e.isMainFrame && !e.isSameDocument) control.stop();
        });
      }
      return status;
    });
  }
  let version = 0,
    record:
      | { revision: number; frames: number[]; file: string; stamp: string; summary: RoundSummary }
      | undefined;
  let saving = false;
  ipcMain.handle('hub:report', async (event, revision: number, frames: unknown) => {
    const owner = getWindow();
    const source = record;
    if (!owner || event.sender !== owner.webContents || !source || revision !== source.revision || saving)
      return 'stale';
    const report = formatReport(source.summary, frames);
    if (!report) return 'invalid';
    saving = true;
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(owner, {
        title: '导出本局战报',
        defaultPath: '卫戍战报.txt',
        filters: [{ name: '文本文件', extensions: ['txt'] }],
      });
      if (canceled || !filePath) return 'cancel';
      if (source !== record || owner.isDestroyed()) return 'stale';
      if (extname(filePath).toLowerCase() !== '.txt') return 'invalid';
      await writeFile(filePath, '\uFEFF' + report, { encoding: 'utf8', flag: 'wx' });
      return 'saved';
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'EEXIST' ? 'exists' : 'failed';
    } finally {
      saving = false;
    }
  });
  let task: AbortController | undefined;
  let liveKey = '',
    liveRevision = 0;
  function current() {
    const view = ctx.live();
    const key =
      view.state && !unavailable(view.state)
        ? JSON.stringify([view.state, ctx.engine().buildSimSnapshot()])
        : '';
    if (key !== liveKey) {
      liveKey = key;
      liveRevision = ++version;
    }
    return { ...view, revision: liveRevision };
  }
  ipcMain.handle('hub:live', (e) => (e.sender === getWindow()?.webContents ? current() : null));
  ipcMain.handle('hub:support', (e) =>
    e.sender === getWindow()?.webContents ? supportCatalog(ctx.chess) : null,
  );
  ipcMain.on('hub:cancel', (e) => {
    if (e.sender === getWindow()?.webContents) task?.abort();
  });
  app.once('before-quit', () => {
    control.stop();
    task?.abort();
    host.dispose(true);
  });
  ipcMain.handle('hub:simulate', async (e, req: Request): Promise<Comparison> => {
    const owner = getWindow();
    const stale = { error: '对局数据已变化，请重新推演' };
    if (!owner || e.sender !== owner.webContents || !Number.isInteger(req?.revision)) return stale;
    task?.abort();
    const job = (task = new AbortController());
    const stop = () => job.abort();
    owner.once('closed', stop);
    const timer = setTimeout(stop, 30000);
    try {
      let inputs: Inputs;
      if (req.step === 'live') {
        const view = current();
        if (!view.state || view.revision !== req.revision) return stale;
        inputs = prepare(ctx.engine(), ctx.chess, req.swap);
      } else {
        const source = record;
        if (
          !source ||
          source.revision !== req.revision ||
          !Number.isInteger(req.step) ||
          source.frames[req.step] === undefined ||
          stamp(source.file) !== source.stamp
        )
          return stale;
        const frame = source.frames[req.step];
        inputs = await new Promise<Inputs>((resolve, reject) => {
          const worker = new Worker(join(__dirname, 'replay.js'), {
            workerData: { root, file: source.file, hubRestore: true, frame, swap: req.swap },
            resourceLimits: { maxOldGenerationSizeMb: 384 },
          });
          const end = () => void worker.terminate();
          job.signal.addEventListener('abort', end, { once: true });
          worker.once('message', resolve);
          worker.once('error', reject);
          worker.once('exit', () => {
            job.signal.removeEventListener('abort', end);
            reject(Error('回放中断'));
          });
        });
        if (source !== record || stamp(source.file) !== source.stamp) return stale;
      }
      if (req.manual !== undefined) {
        if (req.swap || req.optimize) return { error: '请选择一种推演方式' };
        inputs = arrange(inputs, req.manual);
      }
      const result =
        Array.isArray(req.optimize) && !('error' in inputs)
          ? await optimize(host, inputs.before, req.optimize, job.signal)
          : await compare(host, inputs, job.signal);
      if (req.step === 'live' && current().revision !== req.revision) return stale;
      return result;
    } catch {
      return { error: job.signal.aborted ? '推演已中止，可重试' : '未能完成推演，请检查回放或稍后重试' };
    } finally {
      clearTimeout(timer);
      owner.off('closed', stop);
      if (task === job) task = undefined;
    }
  });
  ipcMain.on('hub:theme', (e, theme) => {
    if (e.sender === getWindow()?.webContents && ['dark', 'light', 'system'].includes(theme))
      nativeTheme.themeSource = theme;
  });
  ipcMain.handle('hub:recent', (e) => {
    if (e.sender !== getWindow()?.webContents) return [];
    return recentRecords(recordsDir(), Infinity);
  });
  let active: Worker | undefined;
  ipcMain.handle('hub:replay', async (event, id: number | string) => {
    const owner = getWindow();
    if (!owner || event.sender !== owner.webContents) throw Error('窗口已关闭');
    let file: string;
    if (typeof id === 'string') {
      const dir = recordsDir();
      if (!(await recentRecords(dir, Infinity)).some((r) => r.file === id)) throw Error('记录已移除');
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
    task?.abort();
    void active?.terminate();
    const fileStamp = stamp(file);
    return new Promise<Recording>((resolve, reject) => {
      const worker = (active = new Worker(join(__dirname, 'replay.js'), {
        workerData: { root, file, hubReplay: true },
        resourceLimits: { maxOldGenerationSizeMb: 384 },
      }));
      const timer = setTimeout(() => void worker.terminate(), 20000);
      worker.once('message', (data: Recording) => {
        try {
          if (active !== worker || stamp(file) !== fileStamp) throw Error('回放已更改');
          data.revision = ++version;
          data.libraryKey =
            typeof id === 'string' ? localKey(id) : id === -1 ? 'import.' + data.fingerprint : 'sample.' + id;
          record = {
            revision: version,
            file,
            stamp: fileStamp,
            frames: data.steps.map((s) => s.frame),
            summary: roundSummary(data.steps, data.outcomes),
          };
          resolve(data);
        } catch {
          reject(Error('回放已更改'));
        }
      });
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
  // Keep text, icons and hit targets at the same scale. Handle the physical
  // equals key and keypad separately from Electron's default menu accelerator.
  const zoom = (delta: number) => {
    const scale = Math.round(win.webContents.getZoomFactor() * 10);
    win.webContents.setZoomFactor(delta ? Math.max(7, Math.min(20, scale + delta)) / 10 : 1);
  };
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta || input.isComposing) return;
    const { code, key } = input;
    const delta =
      key === '+' || key === '=' || code === 'Equal' || code === 'NumpadAdd'
        ? 1
        : key === '-' || code === 'Minus' || code === 'NumpadSubtract'
          ? -1
          : key === '0' || code === 'Digit0' || code === 'Numpad0'
            ? 0
            : null;
    if (delta === null) return;
    event.preventDefault();
    zoom(delta);
  });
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
          { label: '放大', accelerator: 'Ctrl+Plus', click: () => zoom(1) },
          { label: '缩小', accelerator: 'Ctrl+-', click: () => zoom(-1) },
          { label: '实际大小', accelerator: 'Ctrl+0', click: () => zoom(0) },
        ],
      },
    ]),
  );
  if (check)
    win.webContents.once('did-finish-load', () => {
      Promise.resolve()
        .then(() => require(join(root, 'scripts', 'hub-review.cjs'))(win))
        .then(() => app.exit(0))
        .catch((err: unknown) => {
          console.error(err);
          app.exit(1);
        });
    });
}
