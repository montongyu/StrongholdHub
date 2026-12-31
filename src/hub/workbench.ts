import { app, ipcMain, BrowserWindow } from 'electron';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { controls } from './control';

import { aiSession, startConflict } from './ai-session';
import type { Bans } from './bans';
import type { TradeSource } from './trade';

import { standard, validLook, frameColors } from './palette';
export const editions = ['41', '39', '38', '82', '81'] as const;
export type Edition = typeof editions[number];
export type BenchState = {
  edition?: Edition;
  phase: 'off' | 'install' | 'boot' | 'ready' | 'closing' | 'error';
  url?: string;
  busy?: boolean;
  blocked?: boolean;
  detached?: boolean;
  message?: string;
  session?: ReturnType<typeof aiSession>;
};

export function installWorkbench(root: string, getWindow: () => BrowserWindow | null,
                                 jobs: ReturnType<typeof controls>, check: boolean,
                                 trade: TradeSource, bans: () => Bans | undefined) {
  const session = () => aiSession(trade, bans());
  const archive = existsSync(join(root, 'workbench.zip'))
    ? join(root, 'workbench.zip') : join(root, 'release/coop-kit/workbench.zip');
  const model = resolve(root, '../Stronghold/AI/arknights-stronghold-ai/stronghold_maa/models/local_solo2801.onnx');
  const local = join(app.getPath('userData'), 'AI', 'original-2');
  let state: BenchState = { phase: 'off' };
  let child: ChildProcessWithoutNullStreams | undefined;
  let lease = '';
  let panel: BrowserWindow | undefined;
  let panelLoaded = false;
  let look=standard;
  let applied: string | undefined;
  let revision=0;
  async function tintPanel() {
    const target=panel?.webContents;
    if(!target || target.isDestroyed() || !panelLoaded) return;
    const seq=++revision;
    const {light,dark,solid,radius,size}=frameColors(look);
    const key=await target.insertCSS('html:root{--day:'+light+';--night:'+dark+';--button:'+solid+
      ';--curve:'+radius+'px;--font-base:'+size+'px}').catch(()=>null);
    if (!key || target.isDestroyed()) return;
    const old=seq===revision ? applied : key;
    if(seq===revision) applied=key;
    if(old) await target.removeInsertedCSS(old).catch(()=>{});
  }
  ipcMain.on('hub:palette',(event,value)=>{
    const owner=getWindow();
    if(owner && event.sender===owner.webContents && event.senderFrame===owner.webContents.mainFrame && validLook(value)){
      look=value;
      void tintPanel();
    }
  });
  function detach(owner: BrowserWindow) {
    if (!state.url || state.phase !== 'ready') return;
    if (panel) {
      panel.show();
      panel.focus();
      return;
    }
    const url = state.url;
    const window = panel = new BrowserWindow({
      parent: owner, width: 1380, height: 920, minWidth: 600, minHeight: 480,
      show: false, title: '卫戍终端 · 原版作战台',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    panelLoaded = false;
    applied = undefined;
    window.webContents.on('did-finish-load', () => {
      if (panel !== window) return;
      panelLoaded = true;
      void tintPanel();
    });
    window.removeMenu();
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (e) => e.preventDefault());
    window.once('closed', () => { panel = undefined; });
    window.once('ready-to-show', () => { if (!check && !window.isDestroyed()) window.show(); });
    void window.loadURL(url).catch(() => { if (!window.isDestroyed()) window.destroy(); });
  }
  const stop = () => {
    if (child?.stdin.writable && state.phase === 'ready') child.stdin.write('"stop"\n');
  };
  function close() {
    if (!child || state.phase === 'closing') return;
    panel?.destroy();
    state = { edition: state.edition, phase: 'closing' };
    // EOF is also observed when the parent process crashes.
    child.stdin.end();
  }
  function launch(edition: Edition, owner: BrowserWindow) {
    const base = join(local, edition);
    const installed = existsSync(join(base, '.hub-installed'));
    const runtime = join(root, 'runtime/python.exe');
    const exe = installed ? join(base, 'runtime/python/python.exe')
      : existsSync(runtime) ? runtime : 'python';
    if (!installed && !existsSync(archive)) {
      state = { phase: 'error', edition, message: '缺少原版资源包 workbench.zip，请使用完整版。' };
      return;
    }
    state = { edition, phase: installed ? 'boot' : 'install' };
    const args = installed
      ? [join(root, 'scripts/workbench_host.py'), edition, check ? 'check' : 'live']
      : [join(root, 'scripts/workbench_install.py'), archive, local, edition, model];
    const worker = child = spawn(exe, ['-I', '-B', '-u', '-X', 'utf8', ...args], {
      cwd: installed ? base : root, windowsHide: true, stdio: 'pipe',
      env: { ...process.env, PYTHONPATH: '', PYTHONHOME: '', ...(check ? { STRONGHOLD_OFFLINE: '1' } : {}) },
    });
    const wc = owner.webContents;
    const navigation = (e: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>) => {
      if (e.isMainFrame && !e.isSameDocument) close();
    };
    owner.once('closed', close);
    wc.once('render-process-gone', close);
    wc.on('did-start-navigation', navigation);
    let error = '';
    const timer = setTimeout(() => {
      error = '启动超时，请检查磁盘空间和运行环境';
      worker.kill();
    }, installed ? 90000 : 240000);
    worker.stdin.on('error', () => {});
    worker.once('error', (e) => { error = e.message; });
    worker.stderr.on('data', (b) => { error = (error + b.toString()).slice(-600); });
    createInterface({ input: worker.stdout }).on('line', (line) => {
      if (!installed || !line.startsWith('@workbench ') || state.phase === 'closing') return;
      let msg;
      try { msg = JSON.parse(line.slice(11)); } catch { return; }
      if (state.phase === 'boot' && msg.event === 'ready' && Number.isInteger(msg.port) &&
          msg.port > 0 && msg.port <= 65535) {
        clearTimeout(timer);
        state = { phase: 'ready', edition, url: 'http://127.0.0.1:' + msg.port + '/' };
      }
      if (msg.event === 'claim' && /^[a-f0-9]{24}$/.test(msg.token)) {
        const reason = startConflict(session(), msg.mode, msg.play);
        const granted = !reason && !check && state.phase === 'ready' && jobs.available();
        if (granted) {
          jobs.claim(stop, 'workbench');
          lease = msg.token;
        }
        worker.stdin.write(JSON.stringify({ token: msg.token, granted, reason }) + '\n');
      } else if (msg.event === 'release' && lease && msg.token === lease) {
        jobs.release(stop);
        lease = '';
      }
    });
    worker.once('close', (code) => {
      panel?.destroy();
      clearTimeout(timer);
      jobs.release(stop);
      lease = '';
      child = undefined;
      owner.off('closed', close);
      if (!wc.isDestroyed()) {
        wc.off('render-process-gone', close);
        wc.off('did-start-navigation', navigation);
      }
      if (state.phase === 'closing' || owner.isDestroyed()) state = { phase: 'off' };
      else if (!installed && code === 0 && existsSync(join(base, '.hub-installed'))) launch(edition, owner);
      else state = { phase: 'error', edition, message: error.trim().split('\n').pop() || '原版作战台已退出' };
    });
  }
  app.once('before-quit', close);
  ipcMain.handle('hub:workbench', (event, action, edition) => {
    const owner = getWindow();
    if (!owner || owner.webContents !== event.sender || event.senderFrame !== owner.webContents.mainFrame)
      return null;
    if (action === 'open' && !child && editions.includes(edition)) launch(edition, owner);
    if (action === 'detach') detach(owner);
    if (action === 'embed') panel?.destroy();
    if (action === 'close' && !lease) {
      if (state.phase === 'error') state = { phase: 'off' };
      else close();
    }
    if (action === 'stop') stop();
    return { ...state, session: check ? undefined : session(), detached: !!panel, busy: !!lease, blocked: !lease && !jobs.available() };
  });
}
