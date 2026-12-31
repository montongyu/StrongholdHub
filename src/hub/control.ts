import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { streamTrade, isTradeMode, type TradeMode, type TradeSource } from './trade';
import type { Bans } from './bans';
import type { SupportCatalog } from './market-catalog';

export type Tool = 'ai' | 'cycle';
export type Activity = Tool | 'assistant' | null;
const modelFiles = {
  v8: 'local_solo2801.onnx',
  p2: 'alphaark_bloodwolf',
  pojun: 'hub-pojun/alphaark_bloodwolf',
  damaztic: 'alphaark_damaztic',
};
export type AiModel = keyof typeof modelFiles;
export type AiOptions = {
  model: AiModel;
  playMode: 'solo' | 'coop';
  mode: 'single' | 'auto' | 'repeat';
  strategy: 'model' | 'assisted';
  scale: 'auto' | 1 | 0.9;
};
export type CycleOptions = {
  tradeMode?: TradeMode;
  sell: string[];
  keep: string[];
  limit: number;
  reserve: number;
};
export type ControlStatus = {
  ready: boolean;
  busy: boolean;
  blocked: boolean;
  message: string;
  models?: AiModel[];
  activeAI?: AiOptions;
  bans?: Bans;
  heldNames?: string[];
  tradeReady?: boolean;
  tradeWaiting?: 'refill' | 'request';
};
export type Endpoint<T> = (command: 'read' | 'start' | 'stop', options?: T) => Promise<ControlStatus>;

export function validate(
  tool: Tool,
  value: unknown,
  catalog: SupportCatalog,
  held: string[],
): AiOptions | CycleOptions | undefined {
  if (!value || typeof value !== 'object') return;
  if (tool === 'ai') {
    const { model, playMode, mode, strategy, scale } = value as AiOptions;
    if (
      typeof model === 'string' &&
      Object.prototype.hasOwnProperty.call(modelFiles, model) &&
      (playMode === 'solo' || playMode === 'coop') &&
      (mode === 'single' || mode === 'auto' || (playMode === 'coop' && mode === 'repeat')) &&
      (strategy === 'model' || strategy === 'assisted') &&
      (scale === 'auto' || scale === 1 || scale === 0.9)
    )
      return { model, playMode, mode, strategy, scale };
    return;
  }
  const { sell, keep, limit, reserve, tradeMode } = value as CycleOptions;
  if (
    (tradeMode !== undefined && !isTradeMode(tradeMode)) ||
    ![0, 1, 5, 10].includes(limit) ||
    !Number.isInteger(reserve) ||
    reserve < 0 ||
    reserve > 100 ||
    !Array.isArray(sell) ||
    !Array.isArray(keep) ||
    !sell.length ||
    sell.length > catalog.roster.length ||
    keep.length > catalog.roster.length + catalog.gear.length
  )
    return;
  const roster = new Set(catalog.roster.map((x) => x.name));
  const all = new Set([...roster, ...catalog.gear.map((x) => x.name)]);
  if (
    !keep.every((n) => all.has(n)) ||
    !sell.every((n) => roster.has(n) && !held.includes(n) && !keep.includes(n))
  )
    return;
  return {
    sell: [...new Set(sell)],
    keep: [...new Set(keep)],
    limit,
    reserve,
    ...(tradeMode ? { tradeMode } : {}),
  };
}

export function controls(
  root: string,
  catalog: SupportCatalog,
  held: () => string[],
  check: boolean,
  readBans?: () => Bans | undefined,
  trade?: TradeSource,
  notify?: (activity: Activity) => void,
) {
  const script = join(root, 'scripts', 'hub-control.py');
  const dirs = {
    ai: resolve(root, '../Stronghold/AI/arknights-stronghold-ai/stronghold_maa'),
    cycle: resolve(root, '../Stronghold/Core/stronghold-protocol-assistant'),
  };
  const messages = { ai: '', cycle: '' };
  let detected: Bans | undefined;
  let running: { tool: Tool | 'assistant'; stop: () => void; activeAI?: AiOptions; workbench?: boolean } | undefined;
  const activity = (): Activity => running?.workbench ? 'ai' : running?.tool ?? null;
  function setRunning(next?: typeof running) {
    running = next;
    notify?.(activity());
  }
  function handle(tool: Tool, command: unknown, opts?: unknown): ControlStatus {
    const cwd = dirs[tool];
    const embedded = join(root, 'runtime/python.exe');
    const python = existsSync(embedded) ? embedded : join(cwd, '.venv/Scripts/python.exe');
    const models =
      tool === 'ai'
        ? (Object.keys(modelFiles) as AiModel[]).filter((key) => {
            const path = join(cwd, 'models', modelFiles[key]);
            return key === 'v8'
              ? existsSync(path)
              : existsSync(join(cwd, 'bin/stronghold_engine_cpu.exe')) &&
                  [
                    'manifest.json',
                    'econ-v0.3.0',
                    'placement-v0.1.0.genrs',
                    'placement-scorer-v0.1.0.bin',
                  ].every((file) => existsSync(join(path, file)));
          })
        : undefined;
    const files =
      tool === 'ai'
        ? [
            'run_live.py',
            'agent/coop_support.py',
            'resource/base/pipeline/stronghold.json',
            'resource/base/model/ocr',
          ]
        : ['app/controller.py', 'vision/__init__.py'];
    const ready =
      (tool !== 'ai' ||
        (!!models?.length &&
          existsSync(join(root, 'scripts', 'hub_bans.py')) &&
          existsSync(join(root, 'scripts', 'hub_rounds.py')) &&
          existsSync(join(root, 'scripts', 'hub_ready.py')) &&
          existsSync(join(root, 'scripts', 'hub_coop.py')) &&
          existsSync(join(root, 'scripts', 'hub_models.py')))) &&
      existsSync(script) &&
      existsSync(python) &&
      files.every((f) => existsSync(join(cwd, f)));
    if (command === 'stop' && running?.tool === tool) running.stop();
    if (command === 'start' && !running && ready) {
      const options = validate(tool, opts, catalog, tool === 'cycle' ? held() : []);
      if (!options)
        messages[tool] = tool === 'ai' ? '请核对对局模式与接管范围' : '请核对设置、保留名单与已持有干员';
      else if ('model' in options && !models?.includes(options.model))
        messages[tool] = '所选模型未安装，请更换模型';
      else if (check) messages[tool] = '界面检查模式，未连接游戏';
      else {
        const child = spawn(python, ['-B', '-s', '-u', '-X', 'utf8', script, tool], {
          windowsHide: true,
          cwd,
          stdio: ['pipe', 'pipe', 'ignore'],
          env: {
            ...process.env,
            PYTHONPATH: '',
            PYTHONHOME: '',
            STRONGHOLD_TEST_RUNTIME: '',
            STRONGHOLD_MATCH_LOOP: '',
          },
        });
        let stopping = false,
          kill: NodeJS.Timeout | undefined;
        const packet = () => {
          const data = readBans?.();
          return 'playMode' in options && data?.playMode === options.playMode ? data : undefined;
        };
        const initial = tool === 'ai' ? packet() : undefined;
        let last = JSON.stringify(initial);
        detected = undefined;
        // Keep feeding the child even when the UI is showing a replay.
        const feed =
          tool === 'ai' && readBans
            ? setInterval(() => {
                if (stopping || !child.stdin.writable) return;
                const bans = packet();
                const key = JSON.stringify(bans);
                if (key === last) return;
                last = key;
                if (bans) detected = undefined;
                child.stdin.write(JSON.stringify({ bans: bans ?? null }) + '\n');
              }, 500)
            : undefined;
        let unsubscribe: (() => void) | undefined;
        const stop = () => {
          if (stopping) return;
          stopping = true;
          unsubscribe?.();
          clearInterval(feed);
          messages[tool] = '正在停止';
          child.stdin.end('STOP\n');
          kill = setTimeout(() => child.kill(), 1000);
        };
        setRunning({ tool, stop, activeAI: 'playMode' in options ? options : undefined });
        messages[tool] = '正在启动';
        const timeout = setTimeout(stop, tool === 'ai' ? 60 * 60 * 1000 : 180000);
        const lines = createInterface({ input: child.stdout });
        let reported = false;
        lines.on('line', (line) => {
          if (stopping || !line.startsWith('@hub ') || line.length > 600) return;
          try {
            const message = JSON.parse(line.slice(5));
            if (tool === 'ai' && 'playMode' in options && message?.event === 'ocr') {
              const valid = (names: unknown): names is string[] =>
                Array.isArray(names) &&
                names.length <= 5 &&
                names.every((n) => typeof n === 'string' && n.length <= 16);
              const { core, extra } = message;
              detected =
                valid(core) && valid(extra) && (core.length || extra.length)
                  ? { source: 'ocr', match: 0, playMode: options.playMode, core, extra }
                  : undefined;
            } else if (typeof message === 'string') {
              messages[tool] = message.slice(0, 120);
              reported = true;
            }
          } catch {}
        });
        child.stdin.on('error', () => {});
        child.on('error', () => {
          messages[tool] = '启动失败，请检查本地 Python 环境';
        });
        child.once('close', (code) => {
          if (!stopping) unsubscribe?.();
          clearInterval(feed);
          detected = undefined;
          clearTimeout(timeout);
          clearTimeout(kill);
          if (stopping) messages[tool] = '已停止';
          else if (!reported || (code !== 0 && code !== 2)) messages[tool] = '进程异常退出，请检查本地环境';
          if (running?.stop === stop) setRunning();
        });
        child.stdin.write(JSON.stringify(initial ? { ...options, bans: initial } : options) + '\n');
        if ('playMode' in options || options.tradeMode !== 'ocr')
          unsubscribe = streamTrade(child.stdin, trade, 'playMode' in options);
      }
    }
    const shop = tool === 'cycle' ? trade?.read() : null;
    return {
      ready,
      busy: running?.tool === tool,
      ...(tool === 'cycle' ? { heldNames: held(), tradeReady: !!shop && !('waiting' in shop),
        tradeWaiting: shop && 'waiting' in shop ? shop.reason : undefined } : {}),
      blocked: !!running && running.tool !== tool,
      message: messages[tool],
      ...(models ? { models, bans: readBans?.() ?? detected } : {}),
      ...(tool === 'ai' && running?.activeAI ? { activeAI: running.activeAI } : {}),
    };
  }
  return {
    handle,
    activity,
    stop: () => running?.stop(),
    available: () => !running,
    claim(stop: () => void, source: 'assistant' | 'workbench' = 'assistant') {
      if (running) throw Error('已有任务运行中');
      setRunning({ tool: 'assistant', stop, workbench: source === 'workbench' });
    },
    release(stop: () => void) {
      if (running?.stop === stop) setRunning();
    },
  };
}
