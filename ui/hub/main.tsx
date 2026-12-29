import { render } from 'preact';
import { useState, useMemo, useEffect, useRef } from 'preact/hooks';
import {
  Layers,
  Radio,
  History,
  Settings2,
  PanelLeft,
  Pin,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
  Coins,
  Heart,
  Store,
  LockKeyhole,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  X,
  Users,
  User,
  Play,
  Pause,
  Shield,
  ScanLine,
  Check,
  ChevronsUp,
  RefreshCw,
  Monitor,
} from 'lucide-preact';
import { advise, modes, targets, type Options } from '../../src/hub/advice.mjs';
import type { Position, Recording } from '../../src/hub/state';
import './tokens.css';
import './hub.css';

import type { Live, Probe } from '../../src/hub/live';
type Unit = Position['board'][number] | Position['bench'][number] | Position['shop'][number];
declare global {
  interface Window {
    hub: {
      record: (id: number | string) => Promise<Recording | null>;
      recent: () => Promise<{ file: string; time: number }[]>;
      live: () => Promise<Live>;
      probe: () => Promise<Probe>;
      listen: () => Promise<void>;
      stop: () => Promise<void>;
      pin: (v: boolean) => Promise<void>;
      command: (f: (cmd: string) => void) => void;
    };
  }
}
const api = window.hub;
const samples = [
  ['单人 · 规程 17', '完整对局'],
  ['联合 · 终极模拟', '完整对局'],
  ['单人 · 提前结束', '短局'],
  ['联合 · 历史版本', '完整对局'],
  ['联合 · 中途加入', '缺少开局'],
  ['联合 · 提前结束', '短局'],
];
const clock = (t: number) =>
  [Math.floor(t / 60000), Math.floor(t / 1000) % 60].map((x) => String(x).padStart(2, '0')).join(':');
const asset = (dir: string, name: string, ext = 'png') =>
  '../../../assets/' + dir + '/' + encodeURIComponent(name) + '.' + ext;
const defaults = { mode: '综合', target: '', reserve: 0 };
function prefs() {
  try {
    const p = JSON.parse(localStorage.getItem('strategy') || 'null');
    if (
      p &&
      modes.includes(p.mode) &&
      (!p.target || targets.includes(p.target)) &&
      Number.isInteger(p.reserve) &&
      p.reserve >= 0 &&
      p.reserve <= 99
    )
      return p;
  } catch {}
  return defaults;
}
function Avatar({ u }: { u: Unit }) {
  const gear = 'kind' in u && u.kind === 'item';
  const url = asset(gear ? 'equipment-icons' : 'operator-avatars', gear ? u.n : u.av || '');
  const [broken, fail] = useState('');
  return (
    <span class={'face' + (gear ? ' gear' : '')}>
      {broken === url || (!u.av && !gear) ? (
        u.n.slice(0, 1)
      ) : (
        <img src={url} alt="" draggable={false} onError={() => fail(url)} />
      )}
    </span>
  );
}
function Field({
  v,
  locks,
  toggle,
  swap,
}: {
  v: Position;
  locks: number[];
  toggle: (id: number) => void;
  swap?: number;
}) {
  const map = v.mapId?.match(/^act3autochess_(m\d\d)$/)?.[1];
  const spectator = !v.mySeat || (v.viewingSeat != null && v.viewingSeat !== v.mySeat);
  const image = map ? asset('maps/tunlab/maps', map + '-initial', 'webp') : '';
  return (
    <>
      <div class="board" aria-label="当前视角站位示意">
        {image && v.round < 14 && <div class="land" style={{ backgroundImage: 'url("' + image + '")' }} />}
        <div class="grid">
          {v.board.map((u) => {
            const locked = !spectator && locks.includes(u.id),
              auto = !!u.star || !!u.eq.length || !!u.standInFor;
            const info = [
              u.n,
              u.star ? '精锐' : '',
              u.eqn.join('、'),
              u.d,
              '第' + (7 - u.x) + '行第' + (u.y - 1) + '列',
              spectator ? '观战中' : auto ? '自动保护' : locked ? '取消锁定' : '锁定在场',
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <button
                class={'piece' + (u.star ? ' elite' : '') + (u.id === swap ? ' change' : '')}
                key={u.id}
                style={{ gridRow: 7 - u.x, gridColumn: u.y - 1 }}
                title={info}
                aria-label={info}
                aria-pressed={locked || auto}
                disabled={auto || spectator}
                onClick={() => toggle(u.id)}
              >
                <Avatar u={u} />
                {u.dn >= 0 && <i class="dir" style={{ transform: 'rotate(' + u.dn * 90 + 'deg)' }} />}
                {(locked || auto) && <b>{u.star ? <ChevronsUp /> : <LockKeyhole />}</b>}
              </button>
            );
          })}
        </div>
      </div>
      <div class="bench">
        <span>备战席</span>
        {Array.from({ length: Math.max(10, ...v.bench.map((u) => Math.min(14, u.slot + 1))) }, (_, slot) => {
          const u = v.bench.find((b) => b.slot === slot);
          return (
            <div key={slot} title={u?.n || '空位'} aria-label={u?.n || '空位'}>
              {u ? <Avatar u={u} /> : <span aria-hidden="true">·</span>}
            </div>
          );
        })}
      </div>
    </>
  );
}
function App() {
  const [rec, setRec] = useState<Recording | null>(null),
    [index, seek] = useState(0),
    [id, select] = useState(0);
  const [busy, load] = useState(true),
    [error, warn] = useState(''),
    [playing, play] = useState(false);
  const [narrow, resize] = useState(innerWidth < 1000),
    [hidden, hide] = useState(innerWidth < 1000);
  const [pin, pinned] = useState(false),
    [panel, show] = useState(''),
    [prefsState, config] = useState<Omit<Options, 'locks'>>(prefs);
  const [probe, setProbe] = useState<Probe | null | 'error'>(null);
  const [recent, setRecent] = useState<{ file: string; time: number }[]>([]);
  const [live, setLive] = useState<Live | null>(null),
    [realtime, watch] = useState(false);
  useEffect(() => {
    if (!realtime)
      void api
        .recent()
        .then(setRecent)
        .catch(() => setRecent([]));
  }, [realtime, hidden]);
  const [locks, lock] = useState<number[]>([]),
    [variant, pick] = useState(0);
  const modal = useRef<HTMLDialogElement>(null),
    generation = useRef(0);
  const cmd = useRef<(c: string) => void>(() => {});
  const steps = rec?.steps ?? [],
    moment = steps[index],
    v = realtime ? live?.state : moment?.state;
  const rounds = useMemo(() => [...new Set(steps.map((s) => s.state.round))], [rec]);
  const round = v?.round ?? 0;
  const result = useMemo(() => (v ? advise(v, { ...prefsState, locks }) : null), [v, prefsState, locks]);
  const chosen = result?.plans[variant] ?? result?.plans[0];
  const name = realtime ? '实时对局' : id < 0 ? rec?.name : samples[id][0];
  const dismiss = () => {
    if (narrow) hide(true);
  };
  const jump = (at: number) => {
    play(false);
    seek(at);
    pick(0);
  };
  function go(r: number) {
    const good = steps.findIndex(
      (s) => s.state.round === r && !s.state.choosing && !s.state.layoutPending && s.state.shop.length,
    );
    const i = good >= 0 ? good : steps.findIndex((s) => s.state.round === r);
    if (i >= 0) jump(i);
  }
  async function open(i: number | string) {
    if (realtime || modal.current?.open) return;
    const ticket = ++generation.current;
    load(true);
    warn('');
    play(false);
    dismiss();
    try {
      const data = await api.record(i);
      if (ticket !== generation.current || !data) return;
      setRec(data);
      select(typeof i === 'string' ? -2 : i);
      lock([]);
      jump(
        i === 0
          ? Math.max(
              0,
              data.steps.findIndex((s) => s.state.round === 8),
            )
          : typeof i === 'string'
            ? data.steps.length - 1
            : 0,
      );
    } catch {
      if (ticket === generation.current)
        warn('无法读取回放。请选择 32 MB 以内的 Arknights Live JSONL 对局记录。');
    } finally {
      if (ticket === generation.current) load(false);
    }
  }
  async function connect() {
    show('');
    warn('');
    play(false);
    load(true);
    dismiss();
    try {
      await api.listen();
      setLive(null);
      lock([]);
      pick(0);
      watch(true);
    } catch {
      warn('无法启动监听，请检查游戏窗口和系统权限。');
    } finally {
      load(false);
    }
  }
  useEffect(() => {
    if (!realtime) return;
    let done = false,
      waiting = false;
    let previous = '';
    async function update() {
      if (waiting) return;
      waiting = true;
      try {
        const next = await api.live();
        if (done) return;
        if (!next.listening) {
          watch(false);
          setLive(null);
          lock([]);
          pick(0);
          warn(next.error ? '监听失败，已返回回放。请检查游戏窗口和系统权限。' : '监听结束，已返回回放。');
          return;
        }
        const key = JSON.stringify(next.state);
        const changed = key !== previous;
        if (changed) pick(0);
        previous = key;
        setLive((old) => (changed || !old ? next : { ...next, state: old.state }));
      } catch {
        if (!done) {
          previous = '';
          setLive(null);
          pick(0);
        }
      } finally {
        waiting = false;
      }
    }
    void update();
    const poll = setInterval(update, 350);
    return () => {
      done = true;
      clearInterval(poll);
    };
  }, [realtime]);
  useEffect(() => {
    if (!playing) return;
    if (index >= steps.length - 1) {
      play(false);
      return;
    }
    const timer = setTimeout(() => {
      seek(index + 1);
      pick(0);
    }, 1100);
    return () => clearTimeout(timer);
  }, [index, playing]);
  useEffect(() => {
    localStorage.setItem('strategy', JSON.stringify(prefsState));
    pick(0);
  }, [prefsState]);
  const checkId = useRef(0);
  async function checkConnection() {
    const id = ++checkId.current;
    setProbe(null);
    try {
      const result = await api.probe();
      if (id === checkId.current) setProbe(result);
    } catch {
      if (id === checkId.current) setProbe('error');
    }
  }
  useEffect(() => {
    if (panel === 'live') void checkConnection();
    if (panel) {
      play(false);
      modal.current?.showModal();
    } else modal.current?.close();
  }, [panel]);
  useEffect(() => {
    if (narrow && !hidden) document.querySelector<HTMLButtonElement>('.brand button')?.focus();
    if (narrow && hidden && !panel) document.querySelector<HTMLButtonElement>('header button')?.focus();
  }, [narrow, hidden]);
  const pos = rounds.indexOf(round);
  function command(c: string) {
    if (panel || busy) return;
    if (c === 'sidebar') hide(!hidden);
    if (c === 'pin') {
      pinned(!pin);
      void api.pin(!pin);
    }
    if (c === 'settings') show('settings');
    if (realtime) return;
    if (c === 'import') void open(-1);
    if (c === 'prev' || c === 'next') go(rounds[pos + (c === 'prev' ? -1 : 1)]);
  }
  cmd.current = command;
  useEffect(() => {
    api.command((c) => cmd.current(c));
    void open(0);
    const mq = matchMedia('(width < 1000px)');
    const onSize = () => {
      resize(mq.matches);
      hide(mq.matches);
    };
    mq.addEventListener('change', onSize);
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mq.matches) hide(true);
    };
    window.addEventListener('keydown', esc);
    return () => {
      mq.removeEventListener('change', onSize);
      window.removeEventListener('keydown', esc);
    };
  }, []);
  return (
    <div class={'shell' + (hidden ? ' closed' : '')}>
      {!hidden && narrow && <button class="scrim" aria-label="关闭侧栏" onClick={() => hide(true)} />}
      {!hidden && (
        <aside class="sidebar">
          <div class="brand">
            <span>
              <Layers />
            </span>
            卫戍终端
            {narrow && (
              <button aria-label="收起侧栏" onClick={dismiss}>
                <X />
              </button>
            )}
          </div>
          <nav>
            <button
              class={realtime ? 'active' : ''}
              disabled={busy}
              onClick={() => (realtime ? dismiss() : show('live'))}
            >
              <Radio />
              实时对局
            </button>
            <button class={!realtime ? 'active' : ''} onClick={() => (realtime ? show('stop') : dismiss())}>
              <History />
              战术回放
            </button>
            <button
              onClick={() => {
                dismiss();
                show('settings');
              }}
            >
              <Settings2 />
              策略偏好
            </button>
          </nav>
          {recent.length > 0 && (
            <>
              <h3>本地回放</h3>
              {recent.map((item) => (
                <button
                  class="sample"
                  key={item.file}
                  title={item.file}
                  aria-current={!realtime && id === -2 && rec?.name === item.file ? 'true' : undefined}
                  disabled={busy || realtime}
                  onClick={() => open(item.file)}
                >
                  <History />
                  <span>
                    {new Date(item.time).toLocaleString('zh-CN', {
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    <small>本机记录</small>
                  </span>
                  {id === -2 && rec?.name === item.file && !realtime && <Check />}
                </button>
              ))}
            </>
          )}
          <h3>示例回放</h3>
          {samples.map(([title, detail], i) => (
            <button
              key={i}
              class="sample"
              disabled={busy || realtime}
              aria-current={!realtime && i === id ? 'true' : undefined}
              onClick={() => open(i)}
            >
              {i === 0 || i === 2 ? <User /> : <Users />}
              <span>
                {title}
                <small>
                  {detail} · {i < 3 ? 'V3.1.1' : 'V3.1'}
                </small>
              </span>
              {i === id && !realtime && <Check />}
            </button>
          ))}
          <div class="foot">
            <Shield />
            只读模式
          </div>
        </aside>
      )}
      <main inert={narrow && !hidden}>
        <header>
          <button
            title="切换侧栏  Ctrl+B"
            aria-label="切换侧栏"
            aria-expanded={!hidden}
            onClick={() => command('sidebar')}
          >
            <PanelLeft />
          </button>
          <strong>{name}</strong>
          <div class="tools">
            <button title="窗口置顶" aria-label="窗口置顶" aria-pressed={pin} onClick={() => command('pin')}>
              <Pin />
            </button>
            <button title="策略偏好" aria-label="策略偏好" onClick={() => command('settings')}>
              <SlidersHorizontal />
            </button>
            {realtime ? (
              <button class="soft" onClick={() => show('stop')}>
                停止监听
              </button>
            ) : (
              <button class="soft" disabled={busy} onClick={() => open(-1)} aria-label="导入回放">
                <FolderOpen />
                <span>导入回放</span>
              </button>
            )}
          </div>
        </header>
        {error && (
          <div class="notice" role="alert">
            {error}
            <button aria-label="关闭提示" onClick={() => warn('')}>
              <X />
            </button>
          </div>
        )}
        {realtime && (
          <div class="connection" role="status">
            <Radio />
            <strong>{live?.message ?? '同步暂时中断'}</strong>
            {live && (
              <small>
                {live.midJoin ? '中途加入 · ' : ''}
                {live.frames} 帧{live.age != null ? ' · ' + live.age + ' 秒前更新' : ''}
              </small>
            )}
          </div>
        )}
        {busy || !v || !v.round ? (
          <div class="empty" role="status">
            <ScanLine />
            {busy
              ? '正在读取对局…'
              : realtime
                ? live?.stale || live?.warning
                  ? '数据恢复后将自动更新'
                  : '进入休整期后，这里会显示棋盘和换人建议'
                : '请导入回放或选择示例'}
          </div>
        ) : (
          <div class="content">
            <section class="overview">
              <div class="title">
                <h1>第 {v.round} 回合</h1>
                <span class="phase">
                  {v.viewingSeat && v.viewingSeat !== v.mySeat
                    ? '观战 ' + v.viewingSeat + 'P'
                    : v.phase === 'prep'
                      ? '休整期'
                      : v.phase === 'battle'
                        ? '战斗中'
                        : '过渡期'}
                </span>
                <div class="stats">
                  <span title="生命值">
                    <Heart />
                    <span class="sr">生命值</span>
                    {v.hp ?? '—'}
                  </span>
                  <span title="资金">
                    <Coins />
                    <span class="sr">资金</span>
                    {v.gold ?? '—'}
                  </span>
                  <span title="商店等级">
                    <Store />
                    <span class="sr">商店等级</span>
                    {v.term ?? '—'} 本
                  </span>
                </div>
              </div>
              <Field
                v={v}
                locks={locks}
                swap={chosen?.out.id}
                toggle={(uid) => {
                  play(false);
                  pick(0);
                  lock(locks.includes(uid) ? locks.filter((i) => i !== uid) : [...locks, uid]);
                }}
              />
              {!realtime && (
                <div class="transport">
                  <button
                    title="上一回合 Alt+←"
                    aria-label="上一回合"
                    disabled={pos < 1}
                    onClick={() => command('prev')}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    class="play"
                    aria-label={playing ? '暂停' : '播放休整快照'}
                    title="每次前进一个休整快照"
                    onClick={() => {
                      if (index === steps.length - 1) seek(0);
                      play(!playing);
                    }}
                  >
                    {playing ? <Pause /> : <Play />}
                  </button>
                  <button
                    title="下一回合 Alt+→"
                    aria-label="下一回合"
                    disabled={pos === rounds.length - 1}
                    onClick={() => command('next')}
                  >
                    <ChevronRight />
                  </button>
                  <input
                    type="range"
                    aria-label="休整快照"
                    max={steps.length - 1}
                    value={index}
                    onInput={(e) => jump(+e.currentTarget.value)}
                  />
                  <time>{clock(moment.time)}</time>
                  <select aria-label="跳转回合" value={round} onChange={(e) => go(+e.currentTarget.value)}>
                    {rounds.map((r) => (
                      <option value={r}>R{r}</option>
                    ))}
                  </select>
                </div>
              )}
            </section>
            <section class="store">
              <div class="line">
                <h2>当前商店</h2>
                <span>{v.shop.length} 件商品</span>
              </div>
              <div class="shop">
                {v.shop.map((u) => (
                  <div
                    key={u.i}
                    class={chosen?.shop && 'i' in chosen.unit && chosen.unit.i === u.i ? 'picked' : ''}
                  >
                    <Avatar u={u} />
                    <strong>{u.n}</strong>
                    <small>
                      <Coins />
                      {u.p}
                      <span class="sr"> 金币</span>
                    </small>
                  </div>
                ))}
              </div>
              {!v.shop.length && <p>本次快照没有商品。</p>}
            </section>
            <section class="inspector">
              <div class="line">
                <h2>{!v.mapId || !v.modeId ? '基础盟约试算' : '换人建议'}</h2>
                <button class="text" onClick={() => command('settings')}>
                  {prefsState.mode}优先 <Settings2 />
                </button>
              </div>
              {(!v.mapId || !v.modeId) && (
                <p class="limited">缺少开局数据，仅对比基础特质。未核对地图、可部署位置和模式加成。</p>
              )}
              {result && chosen ? (
                <div class="plan">
                  {result.plans.length > 1 && (
                    <div class="segments">
                      {result.plans.map((p, i) => (
                        <button aria-pressed={chosen === p} onClick={() => pick(i)}>
                          {i ? '备选方案' : '推荐方案'}
                        </button>
                      ))}
                    </div>
                  )}
                  <div
                    key={chosen.unit.n + chosen.out.id}
                    class="details"
                    aria-live={playing ? 'off' : 'polite'}
                  >
                    <div class="exchange">
                      <div>
                        <Avatar u={chosen.out} />
                        <strong>{chosen.out.n}</strong>
                        <small>移至备战席</small>
                      </div>
                      <ArrowRight />
                      <div>
                        <Avatar u={chosen.unit} />
                        <strong>{chosen.unit.n}</strong>
                        <small>{chosen.shop ? '购买并上场' : '备战席上场'}</small>
                      </div>
                    </div>
                    {chosen.up.map((n) => (
                      <div class="rise">
                        <ArrowUpRight />
                        {n} · {chosen.activated.includes(n) ? '新激活' : '升档'}
                      </div>
                    ))}
                    {chosen.down.map((n) => (
                      <div class="drop">
                        <ArrowDownRight />
                        {n} · {chosen.lost.includes(n) ? '失效' : '降档'}
                      </div>
                    ))}
                    {!chosen.up.length && !chosen.down.length && <p>盟约档位不变，按干员阶数与偏好评分。</p>}
                    <p class="hint">
                      替换第 {7 - chosen.out.x} 行、第 {chosen.out.y - 1} 列的{chosen.out.n}
                    </p>
                    <div class="cost">
                      <span>预计花费</span>
                      <b>{chosen.cost} 金</b>
                      <span>剩余</span>
                      <b>{chosen.balance} 金</b>
                    </div>
                  </div>
                </div>
              ) : (
                <p class="reason">{result?.reason}</p>
              )}
              <div class="line bonds">
                <h2>生效盟约</h2>
                <span>{v.bonds.length} 项</span>
              </div>
              {v.bonds.map((b) => (
                <div class="bond" key={b.id}>
                  <img
                    alt=""
                    src={asset('covenant-icons', b.id)}
                    onError={(e) => (e.currentTarget.hidden = true)}
                  />
                  <b>{b.name}</b>
                  <span>{b.count} 人</span>
                  <strong>{b.stackCount != null ? b.stackCount + ' 层' : '已激活'}</strong>
                </div>
              ))}
              <div class="explain">
                <LockKeyhole />
                <span>
                  点击地图上的干员锁定主力。精锐和带装备的干员自动保护。
                  {locks.length > 0 && (
                    <button class="text" onClick={() => lock([])}>
                      解除手动锁定
                    </button>
                  )}
                </span>
              </div>
            </section>
          </div>
        )}
      </main>
      <dialog ref={modal} aria-labelledby="heading" onCancel={() => show('')}>
        <div class="line">
          <h2 id="heading">
            {panel === 'settings' ? '策略偏好' : panel === 'live' ? '连接实时对局' : '停止监听？'}
          </h2>
          <button aria-label="关闭" onClick={() => show('')}>
            <X />
          </button>
        </div>
        {panel === 'settings' ? (
          <>
            <label>
              推荐偏好
              <select
                value={prefsState.mode}
                onChange={(e) => config({ ...prefsState, mode: e.currentTarget.value })}
              >
                {modes.map((x) => (
                  <option>{x}</option>
                ))}
              </select>
            </label>
            <label>
              目标盟约
              <select
                value={prefsState.target}
                onChange={(e) => config({ ...prefsState, target: e.currentTarget.value })}
              >
                <option value="">不限</option>
                {targets.map((x) => (
                  <option>{x}</option>
                ))}
              </select>
            </label>
            <label>
              保留金币
              <input
                type="number"
                min="0"
                max="99"
                value={prefsState.reserve}
                onChange={(e) => {
                  const x = Math.max(0, Math.min(99, Math.floor(+e.currentTarget.value)));
                  e.currentTarget.value = String(x);
                  config({ ...prefsState, reserve: x });
                }}
              />
            </label>
            <p>
              每次比较一次换人，不出售干员，不预估三连。建议按基础盟约与干员特质评分，未计入转职和实际战斗伤害。
            </p>
            <div class="actions">
              <button onClick={() => config(defaults)}>恢复默认</button>
              <button class="primary" onClick={() => show('')}>
                完成
              </button>
            </div>
          </>
        ) : (
          <>
            {panel === 'live' && (
              <div class="probe" role="status">
                <div>
                  <Monitor />
                  {probe === 'error'
                    ? '窗口检测失败'
                    : probe
                      ? (probe.game ?? '未找到游戏，请先启动客户端')
                      : '正在检查游戏窗口…'}
                  <button title="重新检测" aria-label="重新检测" onClick={checkConnection} disabled={!probe}>
                    <RefreshCw />
                  </button>
                </div>
                {probe && probe !== 'error' && (
                  <div>
                    <Radio />
                    {[probe.npcap ? 'Npcap' : '', probe.etw ? 'ETW' : ''].filter(Boolean).join(' / ') ||
                      (probe.helper ? '未找到可用的监听方式' : '请重新构建原生工具')}
                  </div>
                )}
              </div>
            )}
            <p>
              {panel === 'live'
                ? '通过 Arknights Live 在本机读取游戏网络流量，保存本局回放。可能需要管理员权限。不会录像或操作游戏。'
                : '本局监听将结束，已记录的内容保存在本机。'}
            </p>
            <div class="actions">
              <button onClick={() => show('')}>取消</button>
              <button
                class="primary"
                disabled={
                  panel === 'live' &&
                  (!probe || probe === 'error' || !probe.game || !(probe.npcap || probe.etw))
                }
                onClick={
                  panel === 'live'
                    ? connect
                    : async () => {
                        show('');
                        try {
                          await api.stop();
                        } catch {
                          warn('停止失败，请重试。');
                        }
                      }
                }
              >
                {panel === 'live' ? '开始监听' : '停止监听'}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
render(<App />, document.getElementById('app')!);
