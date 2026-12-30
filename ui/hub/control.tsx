import { useState, useEffect, useRef } from 'preact/hooks';
import { Check, Play, Square, LockKeyhole, X } from 'lucide-preact';
import type { AiModel, AiOptions, ControlStatus, Endpoint } from '../../src/hub/control';
import type { SupportCatalog } from '../../src/hub/market-catalog';
import { suggestModel } from '../../src/hub/bans';
import { currentPreset } from './keep';
import { Tier } from './tier';
import './control.css';

function useTask<T>(endpoint: Endpoint<T>) {
  const [state, set] = useState<ControlStatus>();
  const pending = useRef(0);
  const serial = useRef(0);
  async function send(command: 'start' | 'stop' | 'read', options?: T) {
    if (pending.current && command === 'read') return;
    const token = ++serial.current;
    pending.current = token;
    try {
      const result = await endpoint(command, options);
      if (token === pending.current) set(result);
    } catch {
      if (token === pending.current)
        set({ ready: false, blocked: false, busy: false, message: '连接中断，请按 F9 停止' });
    } finally {
      if (token === pending.current) pending.current = 0;
    }
  }
  useEffect(() => {
    void send('read');
    const timer = setInterval(() => void send('read'), 650);
    return () => clearInterval(timer);
  }, [endpoint]);
  return { state, locked: !state?.ready || state.blocked, busy: !!state?.busy, send };
}
function Status({ state, other }: { state?: ControlStatus; other: string }) {
  return (
    <div class="task-status" role="status">
      <span>
        {!state
          ? '正在检查环境'
          : state.blocked
            ? other + '正在运行'
            : !state.ready
              ? state.message || '本地运行环境不完整'
              : state.message || '启动后，15 秒内切回 PC 游戏'}
      </span>
      <span>
        <kbd>F9</kbd> 急停　失焦停止
      </span>
    </div>
  );
}

const aiModels = [
  ['v8', 'V8 通才', '通用策略'],
  ['p2', '血狼 P2 超叠', '速杀 · 999 层'],
  ['pojun', '血狼破军', '14 种非复奏策略'],
  ['damaztic', '变形者集群', '锁定变形同构'],
] as const;
const scopes = [
  ['single', '当前回合'],
  ['auto', '整局'],
  ['repeat', '连打'],
] as const;
function gameScale(value: string | null): AiOptions['scale'] {
  return value === '0.9' ? 0.9 : value === '1' ? 1 : 'auto';
}
export function AiPage() {
  const { state, locked, busy, send } = useTask(window.hub.ai);
  const [saved, set] = useState<AiOptions>(() => ({
    model: aiModels.find(([id]) => id === sessionStorage.getItem('ai.model'))?.[0] ?? 'v8',
    playMode: sessionStorage.getItem('ai.playMode') === 'coop' ? 'coop' : 'solo',
    scale: gameScale(sessionStorage.getItem('ai.scale')),
    strategy: sessionStorage.getItem('ai.strategy') === 'model' ? 'model' : 'assisted',
    mode: sessionStorage.getItem('ai.mode') === 'auto' ? 'auto' : 'single',
  }));
  const opts = state?.activeAI ?? saved;
  const coop = opts.playMode === 'coop';
  const repeat = opts.mode === 'repeat';
  const bans = state?.bans;
  const pick = bans && suggestModel(bans, state?.models ?? []);
  const sameMode = bans?.playMode === opts.playMode;
  const available = (id: AiModel) => !state?.models || state.models.includes(id);
  function update(next: Partial<AiOptions>) {
    for (const [k, v] of Object.entries(next))
      sessionStorage.setItem('ai.' + k, v === 'repeat' ? 'auto' : String(v));
    set({ ...opts, ...next });
  }
  return (
    <section class="tool-page task-page ai-page change-view">
      <div class="tool-title">
        <h1>AI 代打</h1>
        <div class="segments ai-mode" role="group" aria-label="对局模式">
          <button
            disabled={busy || !coop}
            aria-pressed={!coop}
            onClick={() => update({ playMode: 'solo', mode: repeat ? 'auto' : opts.mode })}
          >
            单人
          </button>
          <button
            disabled={busy || coop}
            aria-pressed={coop}
            onClick={() => update({ playMode: 'coop' })}
          >
            联机
          </button>
        </div>
      </div>
      <div class="task-sheet">
        <div class="ai-bans">
          <div class="ban-heading" role="status">
            <b>本局禁用</b>
            <span>
              {bans
                ? (bans.source === 'ocr'
                    ? bans.core.length === 5 && bans.extra.length === 5
                      ? '画面识别'
                      : '画面识别 · 部分'
                    : bans.source === 'room'
                      ? '赛前监听'
                      : '对局监听') + (sameMode ? '' : bans.playMode === 'coop' ? ' · 联机局' : ' · 单人局')
                : busy
                  ? '等待监听或开局画面'
                  : '等待本局数据'}
            </span>
          </div>
          {bans && (
            <>
              <div class="ban-core" aria-label="禁用阵营">
                {bans.core.map((n) => (
                  <span key={n}>{n}</span>
                ))}
              </div>
              {bans.extra.length > 0 && (
                <details>
                  <summary>附加盟约</summary>
                  <p>{bans.extra.join('　')}</p>
                </details>
              )}
              {pick && (
                <div class="ban-suggestion">
                  <span>
                    推荐 <strong>{aiModels.find(([id]) => id === pick.model)?.[1]}</strong> · {pick.reason}
                  </span>
                  {!busy && sameMode && pick.model !== opts.model && (
                    <button class="text" onClick={() => update({ model: pick.model })}>
                      选用
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        <fieldset disabled={busy}>
          <div class="ai-models" role="group" aria-label="策略模型">
            {aiModels.map(([key, name, detail]) => (
              <button
                key={key}
                disabled={!available(key)}
                aria-pressed={opts.model === key}
                onClick={() => update({ model: key })}
              >
                <b>{name}</b>
                <span>{available(key) ? detail : '未安装'}</span>
                {opts.model === key && <Check aria-hidden="true" />}
              </button>
            ))}
          </div>
          <div class="task-row">
            <b>接管范围</b>
            <div class="segments ai-scopes" role="group" aria-label="接管范围">
              {scopes.map(
                ([key, name]) =>
                  (key !== 'repeat' || coop) && (
                    <button key={key} aria-pressed={opts.mode === key} onClick={() => update({ mode: key })}>
                      {name}
                    </button>
                  ),
              )}
            </div>
          </div>
          {opts.model === 'v8' && (
            <label class="task-row">
              <b>决策方式</b>
              <select
                value={opts.strategy}
                onChange={(e) => update({ strategy: e.currentTarget.value as AiOptions['strategy'] })}
              >
                <option value="assisted">模型 + 规则辅助</option>
                <option value="model">仅模型</option>
              </select>
            </label>
          )}
          <label class="task-row">
            <b>游戏界面缩放</b>
            <select
              value={opts.scale}
              onChange={(e) => update({ scale: gameScale(e.currentTarget.value) })}
            >
              <option value="auto">自动识别窗口</option>
              <option value="1">100%</option>
              <option value="0.9">90%</option>
            </select>
          </label>
        </fieldset>
        <div class="task-action">
          <span aria-live="polite">
            {coop
              ? opts.mode === 'single'
                ? '在联机休整期启动，只操作自己的席位，手动确认就绪。'
                : repeat
                  ? '沿用游戏内难度和搜寻方式。结算后自动匹配下一局，最多运行 60 分钟。'
                  : '接管联机对局并自动就绪。大厅启动可能发起匹配，结算后停止。'
              : opts.mode === 'single'
                ? '在休整期接管键鼠，就绪由你确认。'
                : '接管键鼠并自动就绪。开局页会开始一局，结算后停止。'}
          </span>
          {busy ? (
            <button class="task-stop" onClick={() => send('stop')}>
              <Square />
              停止代打
            </button>
          ) : (
            <button
              class="primary start-ai"
              disabled={locked || !available(opts.model)}
              onClick={() => send('start', opts)}
            >
              <Play />
              {!available(opts.model)
                ? '模型未安装'
                : coop
                  ? repeat
                    ? '开始联机连打'
                    : '启动联机代打'
                  : '启动 AI 代打'}
            </button>
          )}
        </div>
        <Status state={state} other="自动倒转" />
        {coop && (
          <div class="ai-route" aria-label="联机流程">
            <b>联机 · 测试版</b>
            <span>
              {opts.mode === 'single'
                ? '休整操作 → 手动就绪'
                : repeat
                  ? '搜寻队友 → 轮选与运营 → 结算再匹配'
                  : '轮选与运营 → 自动就绪 → 结算停止'}
            </span>
          </div>
        )}
      </div>
      <div class="task-warning">自动操作可能误触或影响账号，请按游戏规则使用。</div>
    </section>
  );
}

function savedTargets(): string[] {
  try {
    const names = JSON.parse(localStorage.getItem('hub.sell.v3_1_1') || '[]');
    if (Array.isArray(names)) return names.filter((x) => typeof x === 'string');
  } catch {}
  return [];
}
const tradeModes = {
  auto: '自动',
  fast: '高速',
  ocr: '兼容',
} as const;
type TradeMode = keyof typeof tradeModes;

function CycleWorkspace({ mode }: { mode: TradeMode }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState('');
  const [retry, restart] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let disposed = false;
    let session = '';
    let timer: ReturnType<typeof setInterval>;
    let timeout: ReturnType<typeof setTimeout>;
    const fail = () => {
      if (!disposed) setError('无法打开完整倒转，请检查小助手和 Python 环境，或稍后重试。');
      clearInterval(timer);
      clearTimeout(timeout);
      if (session) void window.hub.assistant('close', session);
    };
    function onMessage(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow || e.origin !== session) return;
      if (e.data === 'ready') {
        clearTimeout(timeout);
        setReady(true);
      } else if (typeof e.data === 'string' && /^(Key[EJDIUK]|Digit[1-9])$/.test(e.data)) {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { ctrlKey: true, code: e.data, key: e.data.slice(-1) }),
        );
      }
    }
    window.addEventListener('message', onMessage);
    void window.hub
      .assistant('open', mode)
      .then((url) => {
        session = url;
        if (disposed || !url) return fail();
        setOrigin(url);
        timeout = setTimeout(fail, 25000);
        timer = setInterval(() => {
          void window.hub
            .assistant('read', url)
            .then((ok) => {
              if (!ok) fail();
            })
            .catch(fail);
        }, 1200);
      })
      .catch(fail);
    return () => {
      disposed = true;
      window.removeEventListener('message', onMessage);
      fail();
    };
  }, [retry]);
  if (error)
    return (
      <div class="task-action" role="alert">
        <span>{error}</span>
        <button
          onClick={() => {
            setError('');
            setOrigin('');
            setReady(false);
            restart(retry + 1);
          }}
        >
          重试
        </button>
      </div>
    );
  return (
    <>
      {!ready && (
        <div class="task-action" role="status">
          正在载入干员与策略…
        </div>
      )}
      {origin && (
        <iframe
          ref={frame}
          title="完整倒转工作台"
          class="cycle-workspace"
          hidden={!ready}
          allow="clipboard-write"
          sandbox="allow-scripts allow-same-origin"
          src={origin + '/'}
        />
      )}
    </>
  );
}

export function AutoCyclePage({ reserve, preview }: { reserve: number; preview: () => void }) {
  const { state, busy, locked, send } = useTask(window.hub.cycle);
  const [full, setFull] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState('');
  async function chooseMode(key: TradeMode) {
    if (switching || busy || key === mode) return;
    setSwitchError('');
    setSwitching(true);
    try {
      if (full && (await window.hub.assistant('mode', key)) !== key) {
        setSwitchError('请等工作台就绪或按 F9 停止任务后再切换。');
        return;
      }
      setMode(key);
      localStorage.setItem('hub.tradeMode', key);
    } catch {
      setSwitchError('切换失败，请检查工作台状态。');
    } finally {
      setSwitching(false);
    }
  }
  const [mode, setMode] = useState<TradeMode>(() => {
    const saved = localStorage.getItem('hub.tradeMode');
    return saved === 'fast' || saved === 'ocr' ? saved : 'auto';
  });
  const [db, setDB] = useState<SupportCatalog>();
  const [query, search] = useState('');
  const [selected, pick] = useState(savedTargets);
  const [limit, change] = useState(() => Number(sessionStorage.getItem('cycle.limit') || 0));
  useEffect(() => {
    void window.hub.support().then(setDB);
  }, []);
  const preset = currentPreset('V3_1_1');
  const roster = db?.roster ?? [];
  const keep = [
    ...roster.filter((x) => preset?.keep.includes('char:' + x.id)),
    ...(db?.gear ?? []).filter((x) => preset?.keep.includes('item:' + x.id)),
  ].map((x) => x.name);
  const invalid = !preset || keep.length !== preset.keep.length;
  const sell = roster.filter((x) => selected.includes(x.name) && !keep.includes(x.name)).map((x) => x.name);
  const visible = roster.filter((x) => [x.name, ...x.traits].some((n) => n.includes(query.trim())));
  function save(next: string[]) {
    pick(next);
    localStorage.setItem('hub.sell.v3_1_1', JSON.stringify(next));
  }
  function toggle(name: string) {
    save(sell.includes(name) ? sell.filter((n) => n !== name) : [...sell, name]);
  }
  return (
    <section class={'tool-page task-page change-view' + (full ? ' cycle-full' : '')}>
      <div class="tool-title cycle-title">
        <h1>自动倒转</h1>
        <div class="segments" role="group" aria-label="倒转模式">
          <button aria-pressed={!full} onClick={() => setFull(false)}>
            快捷
          </button>
          <button
            class="open-workspace"
            aria-pressed={full}
            disabled={!full && (busy || !!state?.blocked)}
            onClick={() => setFull(true)}
          >
            完整功能
          </button>
        </div>
        <div class="trade-mode" title="自动优先使用监听，高速要求监听，兼容仅用画面识别">
          <span class={'trade-signal' + (mode !== 'ocr' && state?.tradeReady ? ' synced' : '')} role="status">
            {mode === 'ocr'
              ? '画面识别'
              : state?.tradeReady
                ? '商店已同步'
                : mode === 'fast'
                  ? '等待商店同步'
                  : '画面备用'}
          </span>
          <div class="segments" role="group" aria-label="商店识别方式">
            {(Object.keys(tradeModes) as TradeMode[]).map((key) => (
              <button
                aria-pressed={mode === key}
                disabled={switching || busy}
                title={
                  key === 'auto'
                    ? '启动时优先监听，未同步则使用画面识别'
                    : key === 'fast'
                      ? '按刷新回执调整间隔，命中目标时等待卡片停稳'
                      : '仅使用原版画面识别'
                }
                onClick={() => void chooseMode(key)}
              >
                {tradeModes[key]}
              </button>
            ))}
          </div>
        </div>
        {full ? (
          <button class="task-stop" title="停止当前任务并返回快捷倒转" onClick={() => setFull(false)}>
            退出工作台
          </button>
        ) : (
          <button class="text" onClick={preview}>
            倒转预览
          </button>
        )}
      </div>
      <p class="cycle-admin-note">请用管理员方式启动</p>
      {switchError && <div role="alert">{switchError}</div>}
      {full ? (
        <CycleWorkspace mode={mode} />
      ) : (
        <>
          <div class="task-sheet">
            <div class="task-row">
              <label>
                免费刷新上限　
                <select
                  disabled={busy}
                  value={limit}
                  onChange={(e) => {
                    change(+e.currentTarget.value);
                    sessionStorage.setItem('cycle.limit', e.currentTarget.value);
                  }}
                >
                  {[0, 1, 5, 10].map((n) => (
                    <option value={n}>{n ? n + ' 次' : '仅当前商店'}</option>
                  ))}
                </select>
              </label>
              <span>预留 {reserve} 金币</span>
            </div>
            <div class="task-row">
              <b>遇到即停</b>
              <button class="text" onClick={preview}>
                {invalid ? '请检查保留方案' : preset.name + ' · ' + keep.length + ' 项'}
              </button>
            </div>
            {!!keep.length && <div class="task-tags">{keep.join('、')}</div>}
            <div class="task-action">
              <span>买入并卖出选中的干员。已有同名干员可能触发合成。</span>
              {busy ? (
                <button class="task-stop" onClick={() => send('stop')}>
                  <Square />
                  停止倒转
                </button>
              ) : (
                <button
                  class="primary start-cycle"
                  disabled={locked || !sell.length || invalid}
                  onClick={() => send('start', { sell, keep, reserve, limit, tradeMode: mode })}
                >
                  <Play />
                  启动倒转
                </button>
              )}
            </div>
            <Status state={state} other="AI 代打" />
          </div>
          <div class="task-roster-head">
            <h2>倒转名单 · {sell.length}</h2>
            <input
              type="search"
              aria-label="搜索干员或盟约"
              placeholder="搜索干员或盟约"
              value={query}
              onInput={(e) => search(e.currentTarget.value)}
            />
          </div>
          {!!sell.length && (
            <div class="task-tags">
              {sell.map((n) => (
                <button key={n} disabled={busy} onClick={() => toggle(n)}>
                  {n}
                  <X />
                </button>
              ))}
              <button disabled={busy} onClick={() => save([])}>
                清空
              </button>
            </div>
          )}
          <div class="task-grid" data-scroll-pane key={query}>
            {visible.map((x) => (
              <button
                key={x.id}
                disabled={busy || keep.includes(x.name)}
                aria-pressed={sell.includes(x.name)}
                onClick={() => toggle(x.name)}
              >
                <span class="portrait operator">
                  <img alt="" src={'../../../assets/operator-avatars/' + encodeURIComponent(x.av) + '.png'} />
                  <Tier value={x.tier} />
                </span>
                {x.name}
                {keep.includes(x.name) ? (
                  <LockKeyhole aria-label="已保留" />
                ) : (
                  sell.includes(x.name) && <Check />
                )}
              </button>
            ))}
            {db && !visible.length && <span>没有匹配的干员</span>}
          </div>
          <div class="task-warning">仅在休整商店使用。自动操作可能误触或影响账号。</div>
        </>
      )}
    </section>
  );
}
