import { syncFrame } from './palette';
import { useState, useEffect, useRef } from 'preact/hooks';
import { ChevronRight, Search, ShieldCheck, Check, Play, Square, LockKeyhole, X, Maximize2, Minimize2, Power } from 'lucide-preact';
import type { ControlStatus, Endpoint } from '../../src/hub/control';
import type { SupportCatalog } from '../../src/hub/market-catalog';
import type { BenchState, Edition } from '../../src/hub/workbench';
import { currentPreset } from './keep';
import { Tier } from './tier';
import { recommended, originals, ModelFinder, type Choice } from './workbench/models';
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

export function AiPage() {
  const [status, set] = useState<BenchState>();
  const frame = useRef<HTMLIFrameElement>(null);
  const [choice, pick] = useState<Choice>();
  const [notice, announce] = useState('');
  const [loading, setLoading] = useState(true);
  const [restart, setRestart] = useState(0);
  const wanted = useRef<Edition | undefined>(undefined);
  const [edition, select] = useState<Edition>(() =>
    originals.find(([key]) => key === localStorage.getItem('hub.original'))?.[0] ?? '41');
  useEffect(() => {
    let disposed = false;
    let timer = 0;
    async function sync(first = false) {
      try {
        let next = await window.hub.workbench('read');
        if (disposed) return;
        if (next.phase === 'off' && (first || wanted.current)) {
          const key = wanted.current ?? edition;
          wanted.current = undefined;
          next = await window.hub.workbench('open', key);
        }
        if (disposed) return;
        if (next.edition && !wanted.current) {
          select(next.edition);
          localStorage.setItem('hub.original', next.edition);
        }
        if (!next.url) setLoading(true);
        set(next);
        timer = window.setTimeout(sync, next.phase === 'ready' ? 600 : 300);
      } catch {
        if (!disposed) set({ phase: 'error', message: '作战台连接中断' });
      }
    }
    void sync(true);
    return () => { disposed = true; clearTimeout(timer); };
  }, [restart]);
  const changing = !!status && ['boot', 'install', 'closing'].includes(status.phase);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => announce(''), 4800);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!choice) return;
    if (status?.busy || status?.phase === 'error') {
      pick(undefined);
      return;
    }
    if (loading || choice.edition !== status?.edition || !status.url || !frame.current) return;
    const origin = new URL(status.url).origin;
    function finish(ok: boolean) {
      pick(undefined);
      announce(ok ? '已选用 ' + choice!.name : '当前配置不可用，请检查对局模式和模型库');
    }
    const onPick = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && e.origin === origin && e.data?.type === 'hub-picked-model' &&
          e.data.id === choice.id && e.data.edition === choice.edition) finish(e.data.ok === true);
    };
    window.addEventListener('message', onPick);
    frame.current.contentWindow?.postMessage({type: 'hub-pick-model', ...choice}, origin);
    const timer = window.setTimeout(() => finish(false), 10000);
    return () => { window.removeEventListener('message', onPick); clearTimeout(timer); };
  }, [choice, loading, status?.edition, status?.url, status?.busy, status?.phase]);

  const session = status?.session;
  const advice = session?.suggestion;
  const modelLocked = changing || !!choice || !!status?.busy || !!status?.detached || !status;
  function choose(item: Choice) {
    if (modelLocked) return;
    announce('');
    pick(item);
    if (item.edition !== status?.edition || !status.url) void switchTo(item.edition);
  }
  async function switchTo(key: Edition) {
    if (status?.busy || changing) return;
    wanted.current = key;
    select(key);
    setLoading(true);
    const next = await window.hub.workbench('close');
    if (next.busy) wanted.current = undefined;
    set(next);
    setRestart((n) => n + 1);
  }
  return (
    <section class="tool-page cycle-full original-ai change-view">
      <div class="tool-title cycle-title">
        <h1>AI 代打</h1>
        <select aria-label="作战台版本" value={edition} disabled={changing || status?.busy || !!choice}
          onChange={(e) => void switchTo(e.currentTarget.value as Edition)}>
          <button type="button"><selectedcontent /></button>
          {originals.map(([key, name, models]) => (
            <option key={key} value={key}><span>版本 {name}</span><span>{models}</span></option>
          ))}
        </select>
        <ModelFinder current={edition} disabled={modelLocked} choose={choose} />
        {status?.url && <button class="text workbench-view" disabled={!!choice}
          aria-label={status.detached ? '嵌回终端' : '独立窗口'} title={status.detached ? '嵌回终端' : '独立窗口'} onClick={() =>
          void window.hub.workbench(status.detached ? 'embed' : 'detach').then(set)}>
          {status.detached ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}
          <span>{status.detached ? '嵌回终端' : '独立窗口'}</span>
        </button>}
        {status?.busy ? (
          <button class="task-stop" onClick={() => void window.hub.workbench('stop')}>停止代打　F9</button>
        ) : status?.url && (
          <button class="ai-power" disabled={!!choice} title="关闭作战台" aria-label="关闭作战台" onClick={() => void window.hub.workbench('close')}><Power size={17}/></button>
        )}
      </div>
      {status?.blocked && <div role="status">自动倒转运行中，请先停止倒转再启动代打。</div>}
      {session && (session.round || session.bans || session.waiting) && <div class="ai-session">
        <strong>实时 · {session.play==='coop'?'联机':session.play==='solo'?'单人':'同步中'}{session.round ? ' R'+session.round : ''}</strong>
        <span role="status">{session.waiting ? (session.waiting==='refill'?'等待装备补位':'等待交易回执') :
          session.phase==='battle'?'战斗中':session.ready==='sent'?'就绪已发送':session.ready==='confirmed'?'已就绪':
          session.ready==='cancelled'?'已取消就绪':session.gold!=null ?
          session.gold+' 金'+(session.free!=null?' · 免费 '+session.free+' 次':'')+
          (session.last?' · '+({buy:'买入',sell:'卖出',gear:'装备',refresh:'刷新'})[session.last]+'已确认':''):'等待商店同步'}</span>
        {session.bans ? <details><summary>{session.bans.source==='room'?'房间预选':'本局禁用'}</summary>
          <div>{session.bans.core.join(' · ')}<br/>{session.bans.extra.join(' · ')}</div></details> : <span>Ban 待同步</span>}
        {advice && <button class="text" disabled={modelLocked} title={advice.reason}
          onClick={()=>choose(recommended(advice.model))}>选用 {recommended(advice.model).name}</button>}
      </div>}
      <div class="original-body">
        {status?.detached ? <div class="original-state">
          <button class="primary" onClick={() => void window.hub.workbench('detach')}>显示作战台窗口</button>
        </div> : status?.url && <iframe ref={frame} key={status.url} class="original-frame" src={status.url}
          title="AI 作战台" referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-modals"
          allow="clipboard-write" onLoad={e => {syncFrame(e.currentTarget);setLoading(false)}} />}
        {notice && <div class="ai-notice" role="status">{notice}</div>}
        {!status?.detached && (!status?.url || loading) && <div class="original-state" role="status">
          {status?.phase !== 'error' && status?.phase !== 'off' && <div class="ai-spinner" />}
          {status?.phase === 'error' ? status.message
            : status?.phase === 'install' ? '正在准备首次使用的模型…'
            : status?.phase === 'closing' ? '正在关闭作战台…'
            : status?.phase === 'off' ? '作战台已关闭' : '正在载入作战台…'}
          {(status?.phase === 'error' || status?.phase === 'off') &&
            <button class="primary" onClick={() => void switchTo(edition)}>打开作战台</button>}
        </div>}
      </div>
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
          onLoad={e=>syncFrame(e.currentTarget)}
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
  const [filter, setFilter] = useState<number | 'chosen'>(0);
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
  const conflicts = sell.filter(n=>state?.heldNames?.includes(n));
  const reason = invalid ? '请核对保留名单' : !sell.length ? '请点选要倒转的干员' :
    conflicts.length ? '已持有 '+conflicts.join('、')+'，请从名单移除' :
    mode !== 'ocr' && state?.tradeWaiting ? '等待本次交易完成' :
    mode === 'fast' && !state?.tradeReady ? '请先进入本人的休整商店' : '';
  const tiers = [...new Set(roster.map(x => x.tier))];
  const visible = roster.filter(x =>
    (filter === 'chosen' ? sell.includes(x.name) : !filter || x.tier === filter) &&
    [x.name, ...x.traits].some(n => n.toLowerCase().includes(query.trim().toLowerCase())));
  function resetFilters() {
    search('');
    setFilter(0);
  }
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
              : state?.tradeWaiting
                ? state.tradeWaiting === 'refill' ? '等待装备补位' : '等待交易回执'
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
      <p class="cycle-admin-note"><ShieldCheck size={16} aria-hidden="true"/>请用管理员方式启动</p>
      {switchError && <div role="alert">{switchError}</div>}
      {full ? (
        <CycleWorkspace mode={mode} />
      ) : (
        <div class="quick-workspace">
          <section class="quick-catalog" aria-label="挑选干员">
            <div class="task-roster-head">
              <h2>倒转名单 · {sell.length}</h2>
              <label class="roster-search">
                <Search size={18} aria-hidden="true"/>
                <input type="search" aria-label="搜索干员或盟约" placeholder="搜索干员或盟约"
                  value={query} onInput={e => search(e.currentTarget.value)}/>
              </label>
            </div>
            <div class="roster-filters" role="group" aria-label="筛选干员">
              <button aria-pressed={filter===0} onClick={()=>setFilter(0)}>全部</button>
              {tiers.map(t => <button key={t} aria-label={t+' 阶'} aria-pressed={filter===t}
                onClick={()=>setFilter(t)}><Tier value={t}/></button>)}
              <button aria-pressed={filter==='chosen'} onClick={()=>setFilter('chosen')}>已选</button>
            </div>
            <div class="task-grid" data-scroll-pane key={query + ':' + filter}>
              {visible.map(x => {
                const chosen = sell.includes(x.name);
                const protectedName = keep.includes(x.name);
                return <button key={x.id} disabled={busy || protectedName} aria-pressed={chosen}
                  title={[x.name, ...x.traits, ...(protectedName ? ['已保留'] : [])].join(' · ')}
                  onClick={()=>toggle(x.name)}>
                  <span class="portrait operator">
                    <img alt="" src={'../../../assets/operator-avatars/' + encodeURIComponent(x.av) + '.png'}/>
                    <Tier value={x.tier}/>
                  </span>
                  <span>{x.name}</span>
                  {protectedName ? <LockKeyhole aria-label="已保留"/> : chosen && <Check/>}
                </button>;
              })}
              {db && !visible.length && <div class="roster-empty" role="status">
                {filter==='chosen' && !sell.length ? '还没选择干员' : '没有匹配的干员'}
                <button class="text" onClick={resetFilters}>查看全部</button>
              </div>}
            </div>
          </section>
          <section class="task-sheet" aria-label="倒转设置">
            <h2>本次倒转</h2>
            <div class="task-row">
              <label>免费刷新上限
                <select disabled={busy} value={limit}
                  onChange={e => {
                    change(+e.currentTarget.value);
                    sessionStorage.setItem('cycle.limit', e.currentTarget.value);
                  }}>
                  {[0, 1, 5, 10].map(n => <option value={n}>{n ? n + ' 次' : '仅当前商店'}</option>)}
                </select>
              </label>
            </div>
            <div class="task-row">预留金币<strong>{reserve} 金币</strong></div>
            <div class="task-row">遇到即停
              <button class="text" onClick={preview}>
                {invalid ? '请检查保留方案' : preset.name + ' · ' + keep.length + ' 项'}
                <ChevronRight size={16}/>
              </button>
            </div>
            {!!keep.length && <div class="quick-kept" data-scroll-pane>{keep.join('、')}</div>}
            {!!sell.length && <div class="task-tags quick-selection" data-scroll-pane>
              {sell.map(n=><button key={n} aria-label={'移除'+n} class={conflicts.includes(n)?'conflict':''} disabled={busy} onClick={()=>toggle(n)}>{n}<X/></button>)}
              <button disabled={busy} onClick={()=>{ save([]); if (filter==='chosen') setFilter(0); }}>清空</button>
            </div>}
            <div class="quick-run">
              <Status state={state} other="AI 代打" />
              <div class="task-action">
                <span role="status" class={conflicts.length ? 'conflict' : ''}>
                  {busy ? '正在倒转' : reason || (state?.tradeReady && mode!=='ocr'?'按名单买入并卖回 · 合成前停下':'画面识别 · 请先核对同名持牌')}
                </span>
                {busy ? (
                  <button class="task-stop" onClick={() => send('stop')}>
                    <Square />停止倒转
                  </button>
                ) : (
                  <button class="primary start-cycle" disabled={locked || !!reason}
                    onClick={() => send('start', { sell, keep, reserve, limit, tradeMode: mode })}>
                    <Play />启动倒转
                  </button>
                )}
              </div>
              <div class="task-warning">仅在休整商店使用。自动操作可能误触或影响账号。</div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
