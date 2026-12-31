import { app, ipcMain, protocol, type BrowserWindow } from 'electron';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { streamTrade, isTradeMode, type TradeMode, type TradeSource } from './trade';
import type { controls } from './control';
import type { SupportCatalog } from './market-catalog';

const failure = (error: string) => Response.json({ ok: false, error }, { status: 400 });
const csp =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'";

function launch(
  root: string,
  catalog: SupportCatalog,
  offline: boolean,
  mode: TradeMode,
  source: TradeSource,
  release: () => void,
) {
  const cwd = resolve(root, '../Stronghold/Core/stronghold-protocol-assistant');
  const embedded = join(root, 'runtime/python.exe');
  const python = existsSync(embedded) ? embedded : join(cwd, '.venv/Scripts/python.exe');
  const script = join(root, 'scripts/hub-assistant.py');
  const assets = join(cwd, 'web_ui/static');
  if (![python, script, join(assets, 'index.html')].every(existsSync)) return;
  const origin = 'hub-cycle://' + randomUUID();
  const folder = join(app.getPath('userData'), 'assistant');
  const child = spawn(
    python,
    ['-B', '-s', '-u', '-X', 'utf8', script, folder, offline ? 'offline' : 'live', mode],
    {
      cwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: { ...process.env, PYTHONPATH: '', PYTHONHOME: '' },
    },
  );
  let unsubscribe = streamTrade(child.stdin, offline || mode === 'ocr' ? undefined : source);
  const portraits = new Map(catalog.portraits);
  const equipment = new Set(catalog.gear.map((g) => g.name));
  const pending = new Map<number, (value: Response) => void>();
  let serial = 0;
  let closing = false;
  let timer: NodeJS.Timeout | undefined;
  // A crashed subframe can leave the parent window alive. Only state polls from
  // the workspace itself keep the input process alive once it has booted.
  let heartbeat: NodeJS.Timeout | undefined;
  function stop() {
    if (closing) return;
    closing = true;
    unsubscribe();
    child.stdin.end('null\n');
    timer = setTimeout(() => child.kill(), 3500);
  }
  child.stdin.on('error', stop);
  child.once('error', stop);
  child.once('close', () => {
    if (!closing) unsubscribe();
    closing = true;
    clearTimeout(timer);
    clearTimeout(heartbeat);
    pending.forEach((finish) => finish(failure('倒转服务已退出')));
    pending.clear();
    release();
  });
  createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      const [id, status, mime, data] = JSON.parse(line);
      pending.get(id)?.(
        new Response(Buffer.from(data, 'base64'), {
          status,
          headers: { 'Content-Type': mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
        }),
      );
      pending.delete(id);
    } catch {
      stop();
    }
  });
  async function serve(req: Request) {
    const url = new URL(req.url);
    if (closing || url.host !== origin.slice('hub-cycle://'.length)) return failure('会话已失效');
    const path = url.pathname;
    if (path === '/api/state' && req.method === 'GET') {
      clearTimeout(heartbeat);
      heartbeat = setTimeout(stop, 15000);
    }
    if (req.method === 'GET') {
      if (path === '/') {
        const html = (await readFile(join(assets, 'index.html'), 'utf8'))
          .replace(
            /<script>window\.__SESSION_TOKEN__.*?<\/script>/,
            '<link rel="stylesheet" href="/hub.css"><link rel="stylesheet" href="/plan.css">',
          )
          .replace('</body>', '<script src="/palette.js"></script><script type="module" src="/hub.js"></script></body>');
        return new Response(html, {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp },
        });
      }
      if (
        /^\/static\/[a-z]+\.(js|css)$/.test(path) ||
        ['/palette.js', '/hub.js', '/hub.css', '/plan.js', '/plan.css'].includes(path)
      ) {
        const file = path === '/palette.js' ? join(root,'ui/hub/workbench/palette.js') : path.startsWith('/static/')
          ? join(assets, path.slice(8))
          : join(root, 'scripts/assistant', path.slice(1));
        return new Response(await readFile(file), {
          headers: { 'Content-Type': path.endsWith('.js') ? 'text/javascript' : 'text/css' },
        });
      }
      const name = url.searchParams.get('name') || '';
      const avatar = path === '/api/avatar' && portraits.get(name);
      const gear = path === '/api/gear_icon' && equipment.has(name);
      if (avatar || gear) {
        const file = join(
          root,
          'assets',
          avatar ? 'operator-avatars' : 'equipment-icons',
          (avatar || name) + '.png',
        );
        if (existsSync(file))
          return new Response(await readFile(file), { headers: { 'Content-Type': 'image/png' } });
      }
    }
    if (!path.startsWith('/api/') || !['POST', 'GET'].includes(req.method)) return failure('接口不可用');
    const body = req.method === 'POST' ? await req.text() : '';
    if (closing || body.length > 20 * 1024 * 1024 || pending.size > 512) return failure('请求过大或服务繁忙');
    return new Promise<Response>((finish) => {
      const id = ++serial;
      pending.set(id, finish);
      child.stdin.write(JSON.stringify({ id, method: req.method, path: path + url.search, body }) + '\n');
    });
  }
  async function switchMode(next: TradeMode) {
    if (closing || !child.stdin.writable) return false;
    if (next === mode) return true;
    if (!offline && mode === 'ocr') unsubscribe = streamTrade(child.stdin, source);
    const response = await new Promise<Response>((finish) => {
      const id = ++serial;
      pending.set(id, finish);
      child.stdin.write(JSON.stringify({ id, switch: next }) + '\n');
    });
    if (response.ok) mode = next;
    if (mode === 'ocr') {
      unsubscribe();
      unsubscribe = () => {};
    }
    return response.ok;
  }
  return { origin, stop, serve, switchMode, active: () => !closing };
}

export function installAssistant(
  root: string,
  owner: () => BrowserWindow | null,
  catalog: SupportCatalog,
  jobs: ReturnType<typeof controls>,
  offline: boolean,
  source: TradeSource,
) {
  let session: ReturnType<typeof launch>;
  protocol.handle('hub-cycle', async (request) => {
    try {
      return session ? await session.serve(request) : failure('尚未打开完整倒转');
    } catch {
      return failure('读取倒转资源失败');
    }
  });
  ipcMain.handle('hub:assistant', async (event, command, origin) => {
    const win = owner();
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return;
    if (command === 'open' && !session && jobs.available()) {
      const wc = win.webContents;
      const close = () => session?.stop();
      session = launch(root, catalog, offline, isTradeMode(origin) ? origin : 'auto', source, () => {
        session = undefined;
        jobs.release(close);
        win.off('closed', close);
        if (!wc.isDestroyed()) {
          wc.off('render-process-gone', close);
          wc.off('did-start-navigation', navigation);
        }
      });
      function navigation(e: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>) {
        if (e.isMainFrame && !e.isSameDocument) close();
      }
      if (session) {
        jobs.claim(close);
        win.once('closed', close);
        wc.once('render-process-gone', close);
        wc.on('did-start-navigation', navigation);
        return session.origin;
      }
    }
    if (session && command === 'mode' && isTradeMode(origin))
      return (await session.switchMode(origin)) ? origin : '';
    if (session && session.origin === origin) {
      if (command === 'close') session.stop();
      if (command === 'read' && session.active()) return session.origin;
    }
    return '';
  });
}
