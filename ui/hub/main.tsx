import { render } from 'preact';
import { preview as appPreview } from '../../src/hub/version';
import { useState, useMemo, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import {
  Palette,
  Route,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  Radio,
  History,
  Settings2,
  Settings,
  PanelsTopLeft,
  Briefcase,
  PanelLeft,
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
  Play,
  Pause,
  ScanLine,
  ChevronsUp,
  RefreshCw,
  Monitor,
  Eye,
  Undo2,
  Swords,
  Shuffle,
  Search,
  Bookmark as BookmarkIcon,
} from 'lucide-preact';
import { advise, modes, targets, type Options, type Plan } from '../../src/hub/advice.mjs';
import type { Position, Recording } from '../../src/hub/state';
import './tokens.css';
import './hub.css';
import { pages, ToolPage } from './pages';
import { Tier } from './tier';
import './tier.css';
import { Library, samples, useReading } from './library';
import { resumeAt, type LocalEntry, type Progress } from '../../src/hub/reading';
import { Timeline } from './timeline';
import { Events } from './events';
import { Bookmarks, loadMarks } from './bookmarks';
import { Report, type ReportStatus } from './report';
import { stamp, type Bookmark } from '../../src/hub/bookmarks';
import './interaction.css';
import { Forecast } from './forecast';
import { ManualBoard } from './manual';
import { loadLayouts } from './layouts';
import { slotName } from '../../src/hub/layouts';
import { Shelf } from './shelf';
import { currentPreset } from './keep';
import { shelfHistory, productKey } from '../../src/hub/shelf';
import { MarketPage, type Cart } from './market';
import { blocked, budget } from '../../src/hub/market';
import { SupportPage } from './support';
import { CyclePage } from './cycle';
import { QuickKeep } from './quick-keep';
import type { DpsTarget } from './dps';
import { AiPage, AutoCyclePage } from './control';
import type { Activity, Endpoint, CycleOptions } from '../../src/hub/control';
import type { BenchState, Edition } from '../../src/hub/workbench';
import type { SupportCatalog } from '../../src/hub/market-catalog';
import { Roll, browseRow, useRail, useScrollHints } from './motion';
import { unavailable, type Request, type Comparison } from '../../src/hub/simulation';
import roster from '../../vendor/stronghold-lab/db.json';
import { Finder, type Choice } from './finder';
import './studio.css';
import './finder.css';
import './workspace.css';
import { useLook, syncFrame } from './palette';
import { SettingsView } from './settings';
import type { Look } from '../../src/hub/palette';
import './desktop.css';
import './planning.css';
import './tools.css';
import './settings.css';
import './overview.css';
import { LabPage } from './labs';
import { Toolbox, labs, rememberTool } from './toolbox';
import { Workshop } from './workshop';
import { AtlasPage, AtlasDrawer } from './atlas-view';
import { useAtlas, usePortraitDetails, type Request as AtlasRequest } from './atlas';
import { Patrol, BoardPath, type Pin } from './patrol-view';

const groups = [
  { title: '对局总览', icon: PanelsTopLeft, ids: [0, 1, 2] },
  { title: '战术分析', icon: Swords, ids: [3, 4, 5, 6, 7] },
  { title: '商店规划', icon: Store, ids: [9, 11] },
  { title: '自动倒转', icon: RefreshCw, ids: [13] },
  { title: 'AI 代打', icon: pages[12][1], ids: [12] },
  { title: '工具箱', icon: Briefcase, ids: [8, 10, 14, 15, 16, 17, 18] },
];

import type { Live, Probe } from '../../src/hub/live';
type Unit = Position['board'][number] | Position['bench'][number] | Position['shop'][number];
declare global {
  interface Window {
    hub: {
      release: (action: 'check' | 'open') => Promise<number|null>;
      workbench: (command: 'open' | 'read' | 'stop' | 'close' | 'detach' | 'embed', edition?: Edition) => Promise<BenchState>;
      cycle: Endpoint<CycleOptions>;
      assistant: (command: 'open' | 'close' | 'read' | 'mode', origin?: string) => Promise<string>;
      support: () => Promise<SupportCatalog>;
      simulate: (request: Request) => Promise<Comparison>;
      cancel: () => void;
      record: (id: number | string) => Promise<Recording | null>;
      report: (revision: number, frames: number[]) => Promise<ReportStatus>;
      recent: () => Promise<LocalEntry[]>;
      live: () => Promise<Live>;
      probe: () => Promise<Probe>;
      startup: (enabled: boolean) => Promise<boolean>;
      listen: () => Promise<void>;
      stop: () => Promise<void>;
      palette: (look: Look) => void;
      activity: (callback: (value: Activity) => void) => () => void;
      theme: (value: string) => void;
      command: (f: (cmd: string) => void) => void;
    };
  }
}
const api = window.hub;
const asset = (dir: string, name: string, ext = 'png') =>
  '../../../assets/' + dir + '/' + encodeURIComponent(name) + '.' + ext;
const defaults = { mode: '综合', target: '', reserve: 0 };
const toolKey = (i: number) => ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'E', 'J', 'D', 'I', 'U', 'L', 'T', 'Q', 'Y', 'R'][i];
const aliases = [
  '棋盘 站位 换人',
  '禁用 禁选 缺卡',
  '电话 招聘',
  '敌人 路线',
  '羁绊 层数',
  '范围 光环',
  '队友',
  '首领 输出',
  '伤害 计算',
  '找牌 牌库 卡池',
  '好友 支援',
  '刷新 循环',
  '强化学习 模型 自动 单局 接管',
  '自动 刷新 买卖 商店',
  '百科 图鉴 干员 装备 道具 机变 地图 首领 策略 查询',
  '工具箱 收藏 最近', '装备 对比 配装', '转置球 变形同构体 盟约', '棋盘 站位 阵容 分享',
];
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
    <span class={'face' + (gear ? ' gear' : '')} data-elite={'star' in u && !!u.star}>
      {broken === url || (!u.av && !gear) ? (
        u.n.slice(0, 1)
      ) : (
        <img src={url} alt="" draggable={false} onError={() => fail(url)} />
      )}
      <Tier value={'i' in u ? u.tier || u.lv : u.lv} />
    </span>
  );
}
function WaitingBoard() {
  return (
    <svg class="waiting-board" viewBox="0 0 180 100" aria-hidden="true">
      {Array.from({ length: 45 }, (_, i) => (
        <rect key={i} x={i % 9 * 20 + 1} y={Math.floor(i / 9) * 20 + 1} width="18" height="18" rx="4"
          class={[12, 14, 21, 22, 23, 31].includes(i) ? 'occupied' : undefined} />
      ))}
    </svg>
  );
}

function Field({
  v,
  route,
  unpin,
  locks,
  toggle,
  swap,
  preview,
  revert,
  highlight,
}: {
  v: Position;
  locks: number[];
  toggle: (id: number) => void;
  swap?: number;
  preview?: Plan;
  revert: () => void;
  highlight?: string[];
  route?: Pin;
  unpin: () => void;
}) {
  const previewSlot = preview?.shop
    ? Array.from({ length: 10 }, (_, i) => i).find((i) => !v.bench.some((u) => u.slot === i))
    : preview && 'slot' in preview.unit
      ? preview.unit.slot
      : undefined;
  const map = v.mapId?.match(/^act3autochess_(m\d\d)$/)?.[1];
  const spectator = !v.mySeat || (v.viewingSeat != null && v.viewingSeat !== v.mySeat);
  const patrol = route && !preview ? route : undefined;
  const image = map ? asset('maps/tunlab/maps', map + (patrol ? '-boss' : '-initial'), 'webp') : '';
  return (
    <>
      <div class={preview ? 'board simulated' : 'board'} aria-label="当前视角站位示意">
        {image && (patrol || v.round < 14) && <div class={patrol ? 'land patrol-crop '+patrol.side : 'land'} style={{ backgroundImage: 'url("' + image + '")' }} />}
        <div class="grid">
          {v.board.map((u) => {
            const replaced = preview?.out.id === u.id;
            const locked = !spectator && locks.includes(u.id),
              auto = !!u.star || !!u.eq.length || !!u.standInFor;
            const info = [
              u.n,
              u.lv ? u.lv + ' 阶' : '',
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
                class={
                  'piece' +
                  (u.star ? ' elite' : '') +
                  (u.id === swap ? ' change' : '') +
                  (highlight?.length ? (highlight.includes(u.n) ? ' related' : ' muted') : '')
                }
                key={u.id}
                data-name={replaced ? preview.unit.n : u.n}
                data-side={u.y === 2 ? 'left' : u.y === 10 ? 'right' : undefined}
                data-edge={u.x === 6 ? 'top' : undefined}
                style={{ gridRow: 7 - u.x, gridColumn: u.y - 1 }}
                title={replaced ? preview.unit.n + ' · 退出预览' : info}
                aria-label={replaced ? preview.unit.n + ' · 退出预览' : info}
                aria-pressed={locked || auto}
                disabled={auto || spectator}
                onClick={() => (replaced ? revert() : toggle(u.id))}
              >
                <Avatar key={replaced ? preview.unit.n : u.n} u={replaced ? preview.unit : u} />
                {u.dn >= 0 && <i class="dir" style={{ transform: 'rotate(' + u.dn * 90 + 'deg)' }} />}
                {(locked || auto) && <b>{u.star ? <ChevronsUp /> : <LockKeyhole />}</b>}
              </button>
            );
          })}
        </div>
        {patrol && <>
          <BoardPath pin={patrol}/>
          <button class="route-dismiss" aria-label="隐藏路线" onClick={unpin}>
            {patrol.manual?'示意 · ':''}{patrol.name}<X/>
          </button>
        </>}
        {preview && (
          <button class="exit-preview" onClick={revert}>
            <Undo2 />
            退出预览
          </button>
        )}
      </div>
      <div class="bench">
        <span>备战席<b>{v.bench.length + (preview?.shop && previewSlot != null ? 1 : 0)} / 10</b></span>
        {Array.from({ length: Math.max(10, ...v.bench.map((u) => Math.min(14, u.slot + 1))) }, (_, slot) => {
          const u = slot === previewSlot ? preview?.out : v.bench.find((b) => b.slot === slot);
          return (
            <div
              key={slot}
              class={slot === previewSlot ? 'bench-in' : ''}
              title={u?.n || '空位'}
              aria-label={u?.n || '空位'}
            >
              {u ? <Avatar u={u} /> : <span aria-hidden="true">·</span>}
            </div>
          );
        })}
      </div>
    </>
  );
}
function App() {
  const appearance=useLook();
  const [activity, setActivity] = useState<Activity>(null);
  useEffect(() => window.hub.activity(setActivity), []);
  const occupied = activity === 'ai' ? 12 : activity ? 13 : -1;
  const activityLabel = activity === 'assistant' ? '完整工作台已打开' : '运行中 · F9 急停';
  const [theme, setTheme] = useState(() => localStorage.getItem('appearance') || 'system');
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme:dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme:dark)');
    const changed = () => setDark(mq.matches);
    mq.addEventListener('change', changed);
    return () => mq.removeEventListener('change', changed);
  }, []);
  useEffect(() => {
    api.theme(theme);
    localStorage.setItem('appearance', theme);
  }, [theme]);
  const themeAction = dark ? '切换到浅色' : '切换到深色';
  const [rec, setRec] = useState<Recording | null>(null),
    [index, seek] = useState(0),
    [id, select] = useState(0);
  const [marks, setMarks] = useState<Bookmark[] | null>([]);
  const [busy, load] = useState(true),
    [error, warn] = useState(''),
    [playing, play] = useState(false);
  const [narrow, resize] = useState(innerWidth < 1000),
    [hidden, hide] = useState(innerWidth < 1000);
  const [panel, show] = useState(''),
    [prefsState, config] = useState<Omit<Options, 'locks'>>(prefs);
  const [autoListen, setAutoListen] = useState(() => localStorage.getItem('hub.autoListen') !== 'off');
  function rememberStartup(enabled: boolean) {
    localStorage.setItem('hub.autoListen', enabled ? 'on' : 'off');
    setAutoListen(enabled);
  }
  const [probe, setProbe] = useState<Probe | null | 'error'>(null);
  useReading(rec, index);
  const [live, setLive] = useState<Live | null>(null),
    [realtime, watch] = useState(false),
    [listening, setListening] = useState(false);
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
  const [trial, setTrial] = useState<Plan>();
  const preview = trial === chosen ? chosen : undefined;
  const [request, simulate] = useState<Request>();
  const revision = realtime ? live?.revision : rec?.revision;
  const step = realtime ? 'live' : index;
  const canRun = v && !unavailable(v) && revision != null;
  const forecastButton = canRun && (
    <button
      class="simulate"
      disabled={busy}
      onClick={() => {
        play(false);
        simulate({
          step,
          revision,
          swap: chosen
            ? {
                source: chosen.shop ? 'shop' : 'bench',
                out: chosen.out.id,
                incoming: 'i' in chosen.unit ? chosen.unit.i : chosen.unit.id,
              }
            : undefined,
        });
        show('forecast');
      }}
    >
      <Swords />
      {chosen ? '战前推演' : '推演原阵'}
    </button>
  );
  const currentRequest = request?.revision === revision && request?.step === step ? request : undefined;
  useEffect(() => {
    if (panel === 'forecast' && !currentRequest) show('');
  }, [panel, currentRequest]);
  const [speed, setSpeed] = useState(1);
  const [focus, setFocus] = useState<{ state: Position; bond?: string; item?: number }>();
  const [glance, glanceAt] = useState<typeof focus>();
  const inspect = (target: NonNullable<typeof focus>) => ({
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') glanceAt(target);
    },
    onPointerLeave: () => glanceAt(undefined),
    onFocus: (e: FocusEvent) => {
      if ((e.target as HTMLElement).matches(':focus-visible')) glanceAt(target);
    },
    onBlur: () => glanceAt(undefined),
  });
  const selection = focus?.state === v ? focus : undefined;
  const inspecting = !playing && !preview && !panel && glance?.state === v ? glance : undefined;
  const item = v?.shop.find((u) => u.i === selection?.item);
  const source = realtime ? live : rec;
  const readyMarket =
    v &&
    source?.market &&
    !blocked(v, source.market) &&
    !v.pendingCommand &&
    (!realtime || (live?.listening && !live.stale && !live.warning))
      ? source.market
      : null;
  const [banTarget, chooseBan] = useState<string>();
  const [dpsTarget, chooseDps] = useState<DpsTarget>();
  const [cycleTarget, chooseCycle] = useState<{ state: Position; i: number }>();
  const [shelfKey, chooseShelf] = useState<string>();
  const [savedFirst, filterShelf] = useState(false);
  const [page, setPage] = useState(0);
  const [lab, setLab] = useState(0);
  const [entry,showDetail] = useState<AtlasRequest>();
  const [routeStart,startRoute] = useState<{boss?:string;map?:string}>();
  const edition=v?.gameVersion==='V3_1'?'V3_1':'V3_1_1';
  const atlas=useAtlas(edition,page===14||page>=16||lab===21||lab===24||lab===25||!!entry);
  const pool=v?.confirmedPool&&source?.market?.version===edition&&source.market.modeId===v.modeId
    &&(!realtime||live?.listening&&!live.stale&&!live.warning)?source.market:null;
  usePortraitDetails((id,gold)=>{play(false);showDetail({id,gold});});
  useEffect(()=>{if(panel!=='patrol') startRoute(undefined);},[panel]);
  useEffect(() => {
    const stacked = matchMedia('(width < 865px)');
    const reset = () => { if (stacked.matches) expand(false); };
    stacked.addEventListener('change', reset);
    return () => stacked.removeEventListener('change', reset);
  }, []);
  const needShelf = !!rec && !realtime && (page === 9 || panel === 'find' || panel === 'shelf');
  const catalog = useMemo(
    () => (needShelf && rec ? shelfHistory(rec.steps, prefsState.reserve) : []),
    [needShelf, rec, prefsState.reserve],
  );
  function openShelf(key?: string, saved = false) {
    if (!rec || realtime) return;
    filterShelf(saved);
    chooseShelf(key);
    show('shelf');
  }
  const highlighted = inspecting ? v?.shop.find((u) => u.i === inspecting.item) : item;
  const traitsOf = (u?: Position['shop'][number]) =>
    u && u.kind === 'char'
      ? ((roster.o as Record<string, unknown[]>)[u.n]?.[1] as string[] | undefined)
      : undefined;
  const traits = traitsOf(highlighted);
  const activeBond = v?.covenants.find((b) => b.id === selection?.bond);
  const members = v?.covenants
    .filter((b) => (inspecting ?? selection)?.bond === b.id || traits?.includes(b.name))
    .flatMap((b) => b.members);
  function compare(plan?: Plan) {
    play(false);
    setTrial(plan);
    setFocus(undefined);
    glanceAt(undefined);
    if (plan && main.current) {
      const board = main.current.querySelector('.board');
      if (board && board.getBoundingClientRect().top < 0)
        main.current.scrollTo({
          top: 0,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        });
    }
  }
  const name = realtime ? '实时对局' : id < 0 ? rec?.name : samples[id][0];
  const group = groups.find((g) => g.ids.includes(page)) || groups[0];
  const [releaseStatus, setReleaseStatus] = useState('');
  const checking = '正在检查…';
  async function checkUpdate() {
    setReleaseStatus(checking);
    const latest = await api.release('check').catch(()=>null);
    setReleaseStatus(!latest ? '检查失败，请稍后重试' :
      latest > appPreview ? '可下载预览版 '+latest : '暂无新版本');
  }
  const [settingTab, settingsTo] = useState<'通用' | '调色盘'>('通用');
  const [expanded, expand] = useState(false);
  const routeContext = [realtime,id,v?.gameVersion,v?.modeId,v?.mapId,v?.round,v?.mySeat,v?.viewingSeat,
    v?.encounter?.current?.id,v?.encounter?.current?.groups.join('/')].join('|');
  const [pinned,pin] = useState<Pin>();
  useLayoutEffect(()=>{pin(undefined);},[routeContext,rec]);
  const [terrain, setTerrain] = useState(() => localStorage.getItem('hub.terrain') !== 'off');
  const hasTerrain = v && (pinned || v.round < 14) && /^act3autochess_m\d\d$/.test(v.mapId ?? '');
  const expandButton = useRef<HTMLButtonElement>(null);
  function resizeBoard(value: boolean) {
    expand(value);
    main.current?.scrollTo(0, 0);
    expandButton.current?.focus({ preventScroll: true });
  }
  const [dense, compact] = useState(() => localStorage.getItem('hub.compact') === 'yes');
  const [calm, reduce] = useState(() => localStorage.getItem('hub.calm') === 'yes');
  useEffect(() => {
    for (const [key,value] of [['compact',dense], ['calm',calm]] as const) {
      document.documentElement.toggleAttribute('data-'+key, value);
      localStorage.setItem('hub.'+key, value ? 'yes' : 'no');
    }
    document.querySelectorAll<HTMLIFrameElement>('iframe').forEach(syncFrame);
  }, [dense,calm]);
  const subRail = useRail<HTMLElement>(page, hidden);
  const pageRail = useRail<HTMLElement>(page, hidden);
  useLayoutEffect(() => {
    const rail = pageRail.current;
    if (!rail) return;
    const pane = rail.parentElement!;
    const fade = () => {
      pane.toggleAttribute('data-above', pane.scrollTop > 1);
      pane.toggleAttribute('data-below', pane.scrollHeight - pane.scrollTop - pane.clientHeight > 1);
    };
    const reveal = () => {
      const active = rail.querySelector<HTMLElement>('.active');
      if (!active) return;
      if (page === 0) pane.scrollTop = 0;
      else active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      fade();
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(pane);
    observer.observe(rail);
    pane.addEventListener('scroll', fade, { passive: true });
    reveal();
    return () => {
      observer.disconnect();
      pane.removeEventListener('scroll', fade);
    };
  }, [page, hidden]);
  const [cart, saveCart] = useState<Cart>();
  const draft = cart && cart.v === v && cart.reserve === prefsState.reserve && readyMarket ? cart : undefined;
  useLayoutEffect(() => {
    if (cart && !draft) saveCart(undefined);
  }, [cart,draft]);
  const picks = draft?.picks ?? [];
  const included = !!item && picks.includes(item.i);
  const nextPicks = !item ? picks : included ? picks.filter(i => i !== item.i) : [...picks, item.i];
  const nextBudget = page === 0 && v && readyMarket && item?.kind === 'char'
    ? budget(v, readyMarket, prefsState.reserve, nextPicks)
    : undefined;
  const budgetCost = draft?.picks.reduce((sum,i) => sum + (draft.v.shop.find(u=>u.i===i)?.p ?? 0),0) ?? 0;
  const banned = source?.analysis?.groups.find(x=>x.confirmed)?.bonds;
  const missingSeats = v?.team.filter(t=>!t.complete&&!t.eliminated).map(t=>t.seat+'P');
  const [marketTarget, chooseTarget] = useState<{ id: number }>();
  const data = realtime ? live?.analysis : rec?.analysis;
  const main = useRef<HTMLElement>(null);
  useScrollHints();
  useLayoutEffect(() => {
    if (!activeBond || !main.current) return;
    const pane = main.current.querySelector<HTMLElement>('.inspector');
    const detail = pane?.querySelector('.bond-readout');
    if (pane && detail && pane.scrollHeight > pane.clientHeight) {
      const delta = detail.getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom;
      if (delta > 0) pane.scrollTop += delta + 12;
    }
  }, [activeBond]);
  useEffect(() => {
    main.current?.scrollTo(0, 0);
    expand(false);
  }, [page, lab, rec, realtime]);
  const navigate = (i: number, requested?: number) => {
    if (i !== 1) chooseBan(undefined);
    if (i !== 8) chooseDps(undefined);
    if (i !== page) chooseCycle(i === 11 && item && v ? { state: v, i: item.i } : undefined);
    if (i === 9 && (page !== 9 || requested != null)) {
      const target =
        requested ??
        (item?.kind === 'char'
          ? item.chess
          : chosen?.shop && 'chess' in chosen.unit
            ? chosen.unit.chess
            : undefined);
      chooseTarget(target != null ? { id: target } : undefined);
    }
    compare();
    if(i!==page) rememberTool(i);
    const sub = labs.some(x=>x.id===i);
    setLab(sub?i:0);
    setPage(sub?15:i);
    dismiss();
  };
  const dismiss = () => {
    if (narrow) hide(true);
  };
  const jump = (at: number) => {
    compare();
    seek(at);
    pick(0);
  };
  const returnToBoard = (at: number) => {
    show('');
    navigate(0);
    jump(at);
    main.current?.scrollTo(0, 0);
  };
  function go(r: number) {
    const good = steps.findIndex(
      (s) =>
        s.state.round === r &&
        !s.state.choosing &&
        !s.state.selecting &&
        !s.state.prepReady &&
        !s.state.layoutPending &&
        s.state.shop.length,
    );
    const i = good >= 0 ? good : steps.findIndex((s) => s.state.round === r);
    if (i >= 0) jump(i);
  }
  async function open(i: number | string, resume?: Progress, returning = false) {
    const fromStats = page === 15 && lab === 23 && !panel && typeof i === 'string' && !returning;
    if (!fromStats && !returning && panel !== 'library' && (realtime || panel)) return;
    const fromLive = !returning && realtime && (panel === 'library' || fromStats);
    show('');
    const ticket = ++generation.current;
    load(true);
    warn('');
    play(false);
    dismiss();
    try {
      const data = await api.record(i);
      if (ticket !== generation.current || !data) return;
      if (fromLive) switchSource(false, true);
      setRec(data);
      chooseDps(undefined);
      chooseTarget(undefined);
      chooseCycle(undefined);
      setMarks(loadMarks(data));
      select(typeof i === 'string' ? -2 : i);
      lock([]);
      const at = resume ? resumeAt(data, resume) : -1;
      if (resume && at < 0) warn('回放已变化，已打开默认位置。');
      if (at >= 0 || fromLive || fromStats) navigate(0);
      jump(
        at >= 0
          ? at
          : i === 0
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
  function switchSource(toLive: boolean, openingRecord = false) {
    show('');
    warn('');
    play(false);
    compare();
    dismiss();
    chooseDps(undefined);
    chooseTarget(undefined);
    chooseCycle(undefined);
    lock([]);
    pick(0);
    setLive(null);
    watch(toLive);
    if (!toLive && !rec && !openingRecord) void open(0, undefined, true);
  }
  async function connect() {
    show('');
    warn('');
    play(false);
    load(true);
    dismiss();
    try {
      await api.listen();
      setListening(true);
      switchSource(true);
    } catch {
      warn('无法启动监听，请检查游戏窗口和系统权限。');
    } finally {
      load(false);
    }
  }
  useEffect(() => {
    if (!listening) return;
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
          setListening(false);
          if (!realtime) return;
          watch(false);
          setLive(null);
          lock([]);
          pick(0);
          if (!rec) void open(0, undefined, true);
          warn(next.error ? '监听中断，请检查 Windows 授权或网络连接，点击「实时」重试。' : '');
          return;
        }
        if (!realtime) return;
        const key = JSON.stringify(next.state);
        const changed = key !== previous;
        if (changed) pick(0);
        previous = key;
        setLive((old) => (changed || !old ? next : { ...next, state: old.state }));
      } catch {
        if (!done && realtime) {
          previous = '';
          setLive(null);
          pick(0);
        }
      } finally {
        waiting = false;
      }
    }
    void update();
    const poll = setInterval(update, realtime ? 350 : 3000);
    return () => {
      done = true;
      clearInterval(poll);
    };
  }, [realtime, listening]);
  useEffect(() => {
    if (!playing) return;
    if (index >= steps.length - 1) {
      play(false);
      return;
    }
    const timer = setTimeout(() => {
      seek(index + 1);
      pick(0);
    }, 1100 / speed);
    return () => clearTimeout(timer);
  }, [index, playing, speed]);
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
  useLayoutEffect(() => {
    if (panel) {
      play(false);
      if (!modal.current?.open) modal.current?.showModal();
      modal.current
        ?.querySelector<HTMLElement>(
          panel === 'notes'
            ? '.mark-edit input'
            : panel === 'report'
              ? '.trend-control'
              : panel === 'library'
                ? '.library-query input'
                : panel === 'settings'
                  ? '.settings-nav button[aria-pressed="true"]'
                  : '.finder-field input, .line button',
        )
        ?.focus();
    } else modal.current?.close();
  }, [panel]);
  useEffect(() => {
    if (narrow && !hidden) document.querySelector<HTMLButtonElement>('.brand button')?.focus();
    if (narrow && hidden && !panel) document.querySelector<HTMLButtonElement>('.reopen')?.focus();
  }, [narrow, hidden]);
  const pos = rounds.indexOf(round);
  function command(c: string) {
    if (panel || busy) return;
    if (c === 'escape') {
      if (expanded && (hidden || !narrow)) resizeBoard(false);
      setTrial(undefined);
      setFocus(undefined);
      glanceAt(undefined);
    }
    if (c.startsWith('tool:')) navigate(Number(c.slice(5)));
    if (c === 'play' && !page && !realtime && steps.length) {
      setTrial(undefined);
      if (index === steps.length - 1) jump(0);
      play(!playing);
    }
    if (c === 'sidebar') hide(!hidden);
    if (c === 'settings' || c === 'palette') {
      settingsTo(c === 'palette' ? '调色盘' : '通用');
      show('settings');
    }
    if (c === 'find') show('find');
    if (realtime) return;
    if (c === 'notes' && rec) show('notes');
    if (c === 'events' && rec) show('events');
    if (c === 'shelf') openShelf(item ? productKey(item) : undefined);
    if (c === 'import') void open(-1);
    if (c === 'prev' || c === 'next') go(rounds[pos + (c === 'prev' ? -1 : 1)]);
  }
  cmd.current = command;
  useEffect(() => {
    api.command((c) => cmd.current(c));
    // Begin listening before parsing any sample records, even if the game opens later.
    void api
      .startup(autoListen)
      .then((listening) => {
        if (!listening) return open(0);
        setListening(true);
        watch(true);
        load(false);
      })
      .catch(() => {
        void open(0);
        warn('自动监听启动失败，点击「实时」重试。');
      });
    const mq = matchMedia('(width < 1000px)');
    const onSize = () => {
      resize(mq.matches);
      hide(mq.matches);
    };
    mq.addEventListener('change', onSize);
    const esc = (e: KeyboardEvent) => {
      if (modal.current?.open || document.querySelector('.atlas-drawer[open]') || e.isComposing || e.defaultPrevented) return;
      const findKeys: Record<string, string> = { KeyK: 'find', KeyM: 'notes', KeyH: 'shelf', KeyG: 'events' };
      if (e.ctrlKey && !e.shiftKey && !e.altKey && findKeys[e.code] && !e.repeat) {
        e.preventDefault();
        document.querySelector<HTMLElement>('.pick-pop:popover-open')?.hidePopover();
        cmd.current(findKeys[e.code]);
        return;
      }
      if (e.key === 'Escape') {
        if (mq.matches) hide(true);
        cmd.current('escape');
      }
      if (e.defaultPrevented || e.altKey || e.metaKey || e.repeat) return;
      if(e.ctrlKey && e.code==='KeyY' && e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]'))return;
      const extra = ['KeyE', 'KeyJ', 'KeyD', 'KeyI', 'KeyU', 'KeyL', 'KeyT', 'KeyQ', 'KeyY', 'KeyR'].indexOf(e.code);
      if (e.ctrlKey && !e.shiftKey && extra >= 0) {
        e.preventDefault();
        cmd.current('tool:' + (extra + 9));
        return;
      }
      if (e.ctrlKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        cmd.current('tool:' + (Number(e.key) - 1));
      }
      if (
        e.code === 'Space' &&
        !e.ctrlKey &&
        e.target instanceof HTMLElement &&
        !e.target.closest('input,select,button,summary,[contenteditable]')
      ) {
        e.preventDefault();
        cmd.current('play');
      }
    };
    window.addEventListener('keydown', esc);
    return () => {
      mq.removeEventListener('change', onSize);
      window.removeEventListener('keydown', esc);
    };
  }, []);
  function commands(): Choice[] {
    const close = () => show('');
    const entries: Choice[] = pages.map(([label, Icon], i) => ({
      id: 'page' + i,
      label,
      icon: <Icon />,
      keywords: aliases[i],
      hint: <kbd>Ctrl {toolKey(i)}</kbd>,
      run: () => {
        close();
        navigate(i);
      },
    }));
    for(const {id,label,keywords,icon:Icon} of labs) entries.push({
      id:'lab'+id,label,keywords,icon:<Icon/>,run:()=>{close();navigate(id);}
    });
    entries.push(
      {
        id: 'settings',
        label: '设置',
        keywords: '策略偏好 保留金币 外观 快捷键 监听',
        icon: <Settings2 />,
        run: () => { settingsTo('通用'); show('settings'); },
      },
      {
        id: 'palette',
        label: '调色盘',
        keywords: '强调色 颜色 主题 字体 圆角 玻璃',
        icon: <Palette />,
        run: () => { settingsTo('调色盘'); show('settings'); },
      },
      {
        id: 'theme',
        label: themeAction,
        keywords: '外观 主题 亮暗',
        icon: dark ? <Sun /> : <Moon />,
        run: () => {
          close();
          setTheme(dark ? 'light' : 'dark');
        },
      },
    );
    entries.push({
      id: 'library',
      label: '历史对局',
      keywords: '导入 回放库 历史',
      icon: <History />,
      run: () => show('library'),
    });
    if (!realtime && rec) {
      entries.push({
        id: 'shelf',
        label: '货架记录',
        keywords: '回放 商店 查找道具 装备',
        icon: <History />,
        hint: <kbd>Ctrl H</kbd>,
        run: () => openShelf(),
      });
      entries.push({
        id: 'events',
        label: '回放事件',
        keywords: '时间轴 快照 换位 升本 激活 装备',
        icon: <History />,
        hint: <kbd>Ctrl G</kbd>,
        run: () => show('events'),
      });
      entries.push({
        id: 'report',
        label: '本局战报',
        keywords: '生命 金币 趋势 战报 导出',
        icon: <History />,
        run: () => show('report'),
      });
      entries.push({
        id: 'notes',
        label: '复盘标记',
        keywords: '书签 备注 对比',
        icon: <BookmarkIcon />,
        hint: <kbd>Ctrl M</kbd>,
        run: () => show('notes'),
      });
      const byFrame = new Map(rec.steps.map((s, i) => [s.frame, i]));
      for (const layout of loadLayouts(rec) ?? []) {
        const at = byFrame.get(layout.frame);
        if (at == null || revision == null) continue;
        const s = rec.steps[at];
        const names = layout.targets.map(([id]) => s.state.board.find((u) => u.id === id)?.n).join('、');
        const locked = layout.targets.some(([id]) => locks.includes(id));
        entries.push({
          id: 'layout' + layout.frame + '/' + layout.slot,
          label: slotName(layout.slot) + ' · ' + names,
          keywords: '手动换位 保存站位 R' + s.state.round + ' 第' + s.state.round + '回合 ' + stamp(s.time),
          icon: locked ? <LockKeyhole /> : <Shuffle />,
          hint: (
            <b>
              R{s.state.round} · {stamp(s.time)}
            </b>
          ),
          searchOnly: true,
          run: () => {
            navigate(0);
            jump(at);
            simulate({ step: at, revision, manual: { locks, targets: locked ? [] : layout.targets } });
            show('forecast');
          },
        });
      }
      for (const mark of marks ?? []) {
        const at = byFrame.get(mark.frame);
        if (at == null) continue;
        const s = rec.steps[at];
        entries.push({
          id: 'mark' + mark.frame,
          label: mark.text || '快照 ' + (at + 1),
          keywords: '书签 标记 备注',
          icon: <BookmarkIcon />,
          hint: (
            <b>
              R{s.state.round} · {stamp(s.time)}
            </b>
          ),
          run: () => {
            close();
            navigate(0);
            jump(at);
            main.current?.scrollTo(0, 0);
          },
        });
      }
    }
    const market = realtime ? live?.market : rec?.market;
    if (v && market && !blocked(v, market)) {
      for (const u of v.shop) {
        if (
          u.kind !== 'char' ||
          !market.cards.some((c) => c.id === u.chess) ||
          entries.some((e) => e.id === 'unit' + u.chess)
        )
          continue;
        entries.push({
          id: 'unit' + u.chess,
          label: u.n,
          keywords: '商店 干员',
          icon: <Avatar u={u} />,
          hint: <b>商店规划</b>,
          run: () => {
            close();
            navigate(9, u.chess);
            main.current?.scrollTo(0, 0);
          },
        });
      }
    }
    for (const [i, group] of catalog.entries()) {
      entries.push({
        id: 'shelf' + i,
        label: group.cell.n,
        keywords: '货架记录',
        searchOnly: true,
        icon: <Avatar u={group.cell} />,
        hint: <b>货架 · {group.hits.length} 次</b>,
        run: () => openShelf(group.key),
      });
    }
    if (!realtime)
      for (const r of rounds)
        entries.push({
          id: 'round' + r,
          label: '第 ' + r + ' 回合',
          keywords: 'R' + r + ' ' + r + '回合',
          icon: <History />,
          hint: <b>回放</b>,
          run: () => {
            close();
            navigate(0);
            go(r);
            main.current?.scrollTo(0, 0);
          },
        });
    return entries;
  }
  return (
    <div class={'shell' + (hidden ? ' closed' : '')} data-source={realtime ? 'live' : 'replay'}>
      <div class="drag-area" aria-hidden="true">
        {hidden && <span>{group.title}</span>}
      </div>
      {!hidden && narrow && <button class="scrim" aria-label="关闭侧栏" onClick={() => hide(true)} />}
      {!hidden && (
        <aside class="sidebar" aria-label="主导航">
          <div class="brand">
            卫戍终端
            <button aria-label="收起侧栏" title="收起导航  Ctrl+B" onClick={() => hide(true)}>
              {narrow ? <X /> : <PanelLeft />}
            </button>
          </div>
          <nav aria-label="数据来源" class="source-nav" onKeyDown={browseRow}>
            <button
              aria-pressed={realtime} aria-label="实时"
              title={listening && !realtime ? '后台监听中，返回实时对局' : '实时'}
              class={listening && !realtime ? 'listening' : ''}
              disabled={busy}
              onClick={() => {
                if (realtime) return dismiss();
                if (listening) return switchSource(true);
                void checkConnection();
                show('live');
              }}
            >
              <Radio />
              <span>实时</span>
            </button>
            <button
              aria-pressed={!realtime} aria-label="回放" title="回放"
              disabled={busy}
              onClick={() => (realtime ? switchSource(false) : show('library'))}
            >
              <History />
              <span>回放</span>
            </button>
          </nav>
          <div class="tools-scroll" data-scroll-pane>
            <button
              class="open-finder" aria-label="快捷查找" title="快捷查找  Ctrl+K"
              aria-keyshortcuts="Control+K"
              disabled={busy}
              onClick={() => command('find')}
            >
              <Search />
              <span>快捷查找</span><kbd>Ctrl K</kbd>
            </button>
            <nav class="page-nav" onKeyDown={browseRow} ref={pageRail} aria-label="分析工具">
              {groups.map((g) => (
                <button key={g.title} data-group={g.ids[0]}
                  data-activity={g.ids[0] === occupied ? activity : undefined}
                  title={g.ids[0] === occupied ? g.title + ' · ' + activityLabel : undefined}
                  aria-label={g.ids[0] === occupied ? g.title + '，' + activityLabel : undefined}
                  class={g === group ? 'active' : undefined}
                  aria-current={g === group ? 'page' : undefined}
                  onClick={() => navigate(g.ids[0]===8?15:g.ids[0])}>
                  <g.icon />{g.title}
                </button>
              ))}
              <button disabled={busy} onClick={() => {
                dismiss();
                show('library');
              }}><History />历史对局</button>
            </nav>
          </div>
          <div class="library-tools">
            <button
              class="open-library"
              aria-label={realtime ? '停止监听' : '回放库'}
              title={realtime ? '停止监听' : name}
              disabled={busy}
              onClick={() => show(realtime ? 'stop' : 'library')}
            >
              {realtime ? <Radio /> : <History />}
              <span>
                {realtime
                  ? '停止监听'
                  : id === -2 && rec
                    ? rec.name.replace(/^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d).*$/, '$2/$3 $4:$5:$6')
                    : name || '回放库'}
              </span>
              <ChevronRight />
            </button>
          </div>
        </aside>
      )}
      <div class="preferences-row" role="group" aria-label="外观与设置" inert={narrow && !hidden}>
        <button class="palette-button" title="调色盘" aria-label="调色盘" onClick={() => command('palette')}>
          <Palette />
        </button>
        <button class="appearance" aria-label={themeAction} title={themeAction}
          onClick={() => setTheme(dark ? 'light' : 'dark')}>
          {dark ? <Sun /> : <Moon />}
        </button>
        <button aria-label="设置" title="设置  Ctrl+," aria-keyshortcuts="Control+," onClick={() => command('settings')}>
          <Settings />
        </button>
      </div>
      {hidden && (
        <button
          class="reopen"
          title="切换侧栏  Ctrl+B"
          aria-label="切换侧栏"
          aria-expanded={false}
          onClick={() => command('sidebar')}
        >
          <PanelLeft />
        </button>
      )}
      <main ref={main} inert={narrow && !hidden} data-scroll-pane>
        {group.ids.length > 1 && page !== 15 && (
          <nav ref={subRail} onKeyDown={browseRow} class="subtools" aria-label={group.title}>
            {(group.ids[0]===8 ? [15,18,16,17,8,14,10] : group.ids).map((id) => <button data-page={id} key={id} aria-pressed={id === page}
              title={'Ctrl+'+toolKey(id)} onClick={() => navigate(id)}>{pages[id][0]}</button>)}
            {page === 0 && !!banned?.length && (
              <div class="ban-glance" role="group" aria-label="本局禁用" onKeyDown={browseRow}>
                <button title={banned.map(b => b.name).join('、')} onClick={() => navigate(1)}>
                  本局禁用<b>{banned.length}</b><ChevronRight />
                </button>
                {banned.map(b => (
                  <button key={b.id} class="ban-icon" aria-label={'查看' + b.name + '禁用详情'}
                    title={b.name + ' · 剩余 ' + b.survivors.length + ' / ' + b.total}
                    onClick={() => { chooseBan(b.id); navigate(1); }}>
                    <img alt="" src={asset('covenant-icons', b.id)}
                      onError={e => { e.currentTarget.hidden = true; }} />
                  </button>
                ))}
              </div>
            )}
          </nav>
        )}
        {error && (
          <div class="notice" role="alert">
            {error}
            <button aria-label="关闭提示" onClick={() => warn('')}>
              <X />
            </button>
          </div>
        )}
        {realtime && page !== 0 && !v?.round && (
          <div class="connection" role="status">
            <Radio />
            <strong>{live?.message ?? '正在连接监听服务'}</strong>
            <button class="text stop-live" onClick={() => show('stop')}>
              停止监听
            </button>
          </div>
        )}
        {!busy && page === 15 && lab ? (
          <LabPage key={lab+'-'+edition} id={lab} {...atlas} version={edition} navigate={navigate}
            v={v && !v.layoutPending && (!realtime || (live?.listening && !live.stale && !live.warning)) ? v : null}
            market={readyMarket} reserve={prefsState.reserve} realtime={realtime} activity={activity}
            history={()=>show('library')} review={file=>void open(file)} />
        ) : !busy && page === 15 ? (
          <Toolbox navigate={navigate} route={()=>{rememberTool(19);show('patrol');}}/>
        ) : !busy && page >= 16 ? (
          <Workshop key={edition} {...atlas} version={edition} page={page} navigate={navigate}
            v={v && !v.layoutPending && (!realtime || (live?.listening && !live.stale && !live.warning)) ? v : null}
            cycle={source?.cycle} open={id=>showDetail({id})}/>
        ) : !busy && page === 14 ? (
          <AtlasPage {...atlas} version={edition} pool={pool} open={id=>showDetail({id})}/>
        ) : !busy && page === 12 ? (
          <AiPage />
        ) : !busy && page === 13 ? (
          <AutoCyclePage reserve={prefsState.reserve} preview={() => navigate(11)} />
        ) : !busy && page === 11 ? (
          <CyclePage
            initial={cycleTarget}
            history={() => openShelf(undefined, true)}
            key={realtime ? 'live' : rec?.revision}
            source={realtime ? { live } : { rec, index, jump }}
            locks={locks}
            reserve={prefsState.reserve}
            setReserve={(reserve) => config({ ...prefsState, reserve })}
            back={() => navigate(0)}
          />
        ) : !busy && page === 10 ? (
          <SupportPage market={v?.confirmedPool ? (realtime ? live?.market : rec?.market) : null} />
        ) : !busy && page === 9 ? (
          <MarketPage
            key={realtime ? 'live' : rec?.revision}
            v={v}
            market={realtime ? live?.market : rec?.market}
            target={marketTarget}
            cart={draft}
            locks={locks}
            bond={prefsState.target || ''}
            rules={source?.cycle}
            save={saveCart}
            browse={realtime ? undefined : { catalog, steps, index, jump }}
            reserve={prefsState.reserve}
            changeReserve={(reserve) => config({ ...prefsState, reserve })}
            rounds={realtime ? [] : rounds}
            go={go}
            back={() => navigate(0)}
          />
        ) : !busy && page !== 0 ? (
          <ToolPage
            banTarget={banTarget}
            dpsTarget={dpsTarget}
            links={{
              market: readyMarket,
              version:
                readyMarket &&
                source?.cycle?.mode === readyMarket.modeId &&
                source.cycle.version === readyMarket.version
                  ? readyMarket.version
                  : undefined,
              plan: (id) => navigate(9, id),
              calculate: (op) => {
                chooseDps(op);
                navigate(8);
              },
            }}
            key={page + '-' + id + '-' + realtime}
            page={page}
            data={data}
            v={v}
            realtime={realtime}
            rounds={rounds}
            go={go}
          />
        ) : busy || !v || !v.round ? (
          <div class="empty waiting" role="status">
            {realtime && !busy ? (
              <>
                <WaitingBoard />
                {live?.listening && !live.warning && !live.stale &&
                  <span class="listening-label"><Radio />正在监听</span>}
                <h1>{live?.message || '正在连接监听服务'}</h1>
                {live?.stale || live?.warning ? <p>数据恢复后自动更新</p> : !data?.groups.length &&
                  <p>进入休整期后，棋盘和阵容会自动同步</p>}
                <div class="waiting-actions">
                  {!!data?.groups.length &&
                    <button class="primary" onClick={() => navigate(1)}>查看赛前 Ban 位</button>}
                  <button onClick={() => switchSource(false)}><History />查看回放</button>
                  <button class="waiting-patrol" onClick={() => show('patrol')}><Route />Boss 路线</button>
                  <button class="stop-live" onClick={() => show('stop')}>停止监听</button>
                </div>
              </>
            ) : (
              <>
                <ScanLine />
                {busy ? '正在读取对局…' : '请导入回放或选择示例'}
              </>
            )}
          </div>
        ) : (
          <div class={'content change-view' + (preview ? ' comparing' : '') + (expanded ? ' expanded' : '')}
            data-terrain={terrain ? 'on' : 'off'}>
            <section class="overview">
              <div class="title">
                <h1 key={v.round} class="change-view">
                  第 {v.round} 回合
                </h1>
                <span class="phase">
                  {v.viewingSeat && v.viewingSeat !== v.mySeat
                    ? '观战 ' + v.viewingSeat + 'P'
                    : v.phase === 'prep'
                      ? '休整期'
                      : v.phase === 'battle'
                        ? '战斗中'
                        : '过渡期'}
                </span>
                {realtime && (
                  <button
                    class="text stop-live"
                    title="停止监听"
                    aria-label="停止监听"
                    onClick={() => show('stop')}
                  >
                    <Radio />
                    {v.mySeat ? v.mySeat + 'P' : '实时'}
                  </button>
                )}
                <div class="stats">
                  <span title="生命值">
                    <Heart />
                    <span class="stat-label">生命</span>
                    {v.hp ?? '—'}
                  </span>
                  <span title="资金">
                    <Coins />
                    <span class="stat-label">{preview ? '换后' : '金币'}</span>
                    {(preview?.balance ?? v.gold) == null ? (
                      '—'
                    ) : (
                      <Roll value={preview?.balance ?? v.gold!} />
                    )}
                  </span>
                  <span title="商店等级">
                    <Store />
                    <span class="stat-label">商店</span>
                    {v.term ?? '—'} 本
                  </span>
                </div>
                <div class="board-tools" role="group" aria-label="棋盘视图">
                  <button class="patrol-open" title="查看 Boss 路线与攻击覆盖" aria-label="Boss 路线"
                    onClick={() => {compare();show('patrol');}}><Route/><span>路线</span></button>
                  {hasTerrain && <button class="terrain-toggle" aria-label="显示地形" aria-pressed={terrain}
                    title={terrain ? '隐藏地形' : '显示地形'} onClick={() => {
                      localStorage.setItem('hub.terrain', terrain ? 'off' : 'on');
                      setTerrain(!terrain);
                    }}><MapIcon /></button>}
                  <button class="board-expand" ref={expandButton} aria-pressed={expanded}
                    aria-label={expanded ? '还原棋盘' : '放大棋盘'} title={expanded ? '还原棋盘  Esc' : '放大棋盘'}
                    onClick={() => resizeBoard(!expanded)}>
                    {expanded ? <Minimize2 /> : <Maximize2 />}
                  </button>
                </div>
              </div>
              <Field
                v={v}
                route={pinned}
                unpin={()=>pin(undefined)}
                locks={locks}
                swap={chosen?.out.id}
                preview={preview}
                revert={() => compare()}
                highlight={members}
                toggle={(uid) => {
                  compare();
                  pick(0);
                  lock(locks.includes(uid) ? locks.filter((i) => i !== uid) : [...locks, uid]);
                }}
              />
              {!realtime && (
                <div class="transport" role="group" aria-label="回放控制">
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
                    onClick={() => command('play')}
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
                  <Timeline
                    steps={steps}
                    index={index}
                    jump={jump}
                    marks={marks ?? []}
                    events={() => command('events')}
                  />
                  <button
                    class="rate"
                    aria-label={'播放速度 ' + speed + ' 倍'}
                    title="切换播放速度"
                    onClick={() => setSpeed(speed === 4 ? 1 : speed * 2)}
                  >
                    {speed}×
                  </button>
                  <select aria-label="跳转回合" value={round} onChange={(e) => go(+e.currentTarget.value)}>
                    {rounds.map((r) => (
                      <option value={r}>R{r}</option>
                    ))}
                  </select>
                  <button
                    class={'marks-open' + (marks?.some((x) => x.frame === moment.frame) ? ' marked' : '')}
                    aria-label="复盘标记"
                    aria-keyshortcuts="Control+M"
                    title="复盘标记  Ctrl+M"
                    onClick={() => command('notes')}
                  >
                    <BookmarkIcon />
                  </button>
                </div>
              )}
            </section>
            <section class="store">
              <div class="line shop-heading">
                <h2>当前商店</h2>
                {!!picks.length && <span class="cart-count" role="status">已选 {picks.length} 名 · {budgetCost} 金</span>}
                {item && !!traitsOf(item)?.length && (
                  <button class="shop-focus" title="取消选中" onClick={() => setFocus(undefined)}>
                    {traitsOf(item)?.join(' / ')}
                    <X />
                  </button>
                )}
                {nextBudget && item && (nextBudget.ok ? (
                    <button type="button" class="budget-pick" aria-pressed={included}
                      aria-label={(included ? '移出预算 · ' : '加入预算 · ') + item.n}
                      title={'仅试算，调整后可用 ' + nextBudget.balance + ' 金'}
                      onClick={() => saveCart({ v, reserve: prefsState.reserve, picks: nextPicks })}>
                      {included ? '移出预算' : '加入预算'}
                    </button>
                  ) : <span class="budget-limit" role="status">{nextBudget.reason}</span>)}
                <div class="shelf-access">
                  {!realtime && (
                    <button
                      class="shelf-open"
                      title="货架记录  Ctrl+H"
                      aria-label="货架记录"
                      aria-keyshortcuts="Control+H"
                      onClick={() => command('shelf')}
                    >
                      <History />
                    </button>
                  )}
                  <button class="text plan-shortcut" title="商店规划  Ctrl+E" onClick={() => navigate(9)}>
                    {readyMarket && item?.kind === 'char' ? '查 '+item.n : '商店规划'}
                    <ChevronRight />
                  </button>
                </div>
              </div>
              <div class="shop" role="group" aria-label="当前商店" onKeyDown={browseRow}>
                {v.shop.map((u) => (
                  <button
                    key={u.i}
                    {...inspect({ state: v, item: u.i })}
                    aria-pressed={item === u}
                    title={u.n + ' · ' + u.p + ' 金 · ' + (item === u ? '取消选中' : '查看关联盟约')}
                    onClick={() => {
                      compare();
                      if (item !== u) setFocus({ state: v, item: u.i });
                    }}
                    class={
                      !item && chosen?.shop && 'i' in chosen.unit && chosen.unit.i === u.i ? 'picked' : ''
                    }
                  >
                    <Avatar u={u} />
                    <strong>{u.n}</strong>
                    <small>
                      <Coins />
                      {u.p}
                      <span class="sr"> 金币</span>
                      {draft?.picks.includes(u.i) ? (
                        <b class="shop-tag budgeted">已选</b>
                      ) : chosen?.shop && 'i' in chosen.unit && chosen.unit.i === u.i ? (
                        <b class="shop-tag">{preview ? '预览' : '建议'}</b>
                      ) : null}
                    </small>
                  </button>
                ))}
              </div>
              {readyMarket?.multi && !!missingSeats?.length &&
                <button class="text missing-seats" onClick={()=>navigate(9)}>等待 {missingSeats.join('、')} 持牌同步</button>}
              {item && readyMarket && source?.cycle && (
                <QuickKeep
                  key={[readyMarket.version, item.kind, item.chess, item.i].join('/')}
                  cell={item}
                  market={readyMarket}
                  cycle={source.cycle}
                  plan={() => navigate(11)}
                />
              )}
              {!v.shop.length && <p>本次快照没有商品。</p>}
            </section>
            <section class="inspector" data-scroll-pane>
              <div class="line">
                <h2>{!v.mapId || !v.modeId ? '基础盟约试算' : '换人建议'}</h2>
                <button class="text" onClick={() => command('settings')}>
                  {prefsState.mode}优先 <Settings2 />
                </button>
              </div>
              {(!v.mapId || !v.modeId) && <p class="limited">缺少开局记录，仅比较基础特质。</p>}
              {result && chosen ? (
                <div class="plan">
                  {result.plans.length > 1 && (
                    <div
                      class="segments"
                      role="group"
                      aria-label="换人方案"
                      onKeyDown={(e) => {
                        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                        e.preventDefault();
                        const next = e.currentTarget.querySelector<HTMLButtonElement>(
                          'button[aria-pressed=false]',
                        );
                        next?.focus();
                        next?.click();
                      }}
                    >
                      {result.plans.map((p, i) => (
                        <button
                          aria-pressed={chosen === p}
                          onClick={() => {
                            pick(i);
                            compare(p);
                          }}
                        >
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
                    <div
                      class="exchange"
                      title={
                        '第 ' +
                        (7 - chosen.out.x) +
                        ' 行第 ' +
                        (chosen.out.y - 1) +
                        ' 列，' +
                        chosen.out.n +
                        ' 移至备战席，' +
                        (chosen.shop ? '购买' : '从备战席换入') +
                        chosen.unit.n
                      }
                    >
                      <div>
                        <Avatar u={chosen.out} />
                        <strong>{chosen.out.n}</strong>
                      </div>
                      <span class="cost">
                        <b>{chosen.shop ? '购入 ' + chosen.cost + ' 金' : '备战席'}</b>
                        <ArrowRight aria-label="换为" />
                        <b>余 {chosen.balance} 金</b>
                      </span>
                      <div>
                        <Avatar u={chosen.unit} />
                        <strong>{chosen.unit.n}</strong>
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
                    {!chosen.up.length && !chosen.down.length && <p>盟约档位不变</p>}

                    <div class="plan-actions">
                      <button
                        class="compare"
                        aria-pressed={!!preview}
                        onClick={() => compare(preview ? undefined : chosen)}
                      >
                        {preview ? (
                          <>
                            <Undo2 />
                            还原阵容
                          </>
                        ) : (
                          <>
                            <Eye />
                            预览换人
                          </>
                        )}
                      </button>
                      {forecastButton}
                    </div>
                  </div>
                </div>
              ) : (
                <div class="reason">
                  {result?.reason}
                  {forecastButton}
                </div>
              )}
              {canRun && v.gameVersion === 'V3_1_1' && v.board.length >= 2 && (
                <div class="position-tools">
                  <button
                    class="optimize"
                    disabled={busy}
                    onClick={() => {
                      compare();
                      simulate({ step, revision, optimize: locks });
                      show('forecast');
                    }}
                  >
                    <Shuffle />
                    优化站位
                  </button>
                  <button
                    class="optimize manual-open"
                    disabled={busy}
                    onClick={() => {
                      compare();
                      simulate({ step, revision, manual: { locks, targets: [] } });
                      show('forecast');
                    }}
                  >
                    <PanelsTopLeft />手动换位
                  </button>
                </div>
              )}
              <div class="bond-group">
                <div class="line bonds">
                  <h2>{preview ? '原阵盟约' : '生效盟约'}</h2>
                  <button class="open-layers" aria-label="查看盟约叠层" onClick={() => navigate(4)}>
                    叠层 <ChevronRight />
                  </button>
                </div>
                <div class="bond-tiles" role="group" aria-label="在场盟约" onKeyDown={browseRow}>
                  {v.bonds.map((b) => (
                    <button
                      class={'bond' + (traits?.includes(b.name) ? ' related' : '')}
                      key={b.id}
                      title={b.name + ' · ' + b.count + ' 人 · 第 ' + b.tier + ' 档'}
                      {...inspect({ state: v, bond: b.id })}
                      aria-pressed={selection?.bond === b.id}
                      onClick={() => {
                        compare();
                        if (selection?.bond !== b.id) setFocus({ state: v, bond: b.id });
                      }}
                    >
                      <img
                        alt=""
                        src={asset('covenant-icons', b.id)}
                        onError={(e) => (e.currentTarget.hidden = true)}
                      />
                      <b class="bond-name">
                        {b.name}
                        <span class="bond-meter" role="img" aria-label={'盟约第 ' + b.tier + ' 档'}>
                          {v.covenants
                            .find((c) => c.id === b.id)
                            ?.tiers.map((n, i) => (
                              <i title={n + ' 人档'} class={i < b.tier ? 'lit' : ''} />
                            ))}
                        </span>
                      </b>
                      <span class="bond-count">{b.count}人</span>
                      {b.stackCount != null && <strong>{b.stackCount}层</strong>}
                    </button>
                  ))}
                </div>
                {!v.bonds.length && <p>当前阵容尚未激活盟约</p>}
                {activeBond && (
                  <div class="bond-readout change-view" role="status">
                    <b>{activeBond.name} · {activeBond.tiers.join(' / ')} 人档</b>
                    <span>{activeBond.members.join('、')}</span>
                  </div>
                )}
              </div>
              {locks.length > 0 && (
                <button class="text" onClick={() => lock([])}>
                  <LockKeyhole />
                  解除手动锁定
                </button>
              )}
            </section>
          </div>
        )}
      </main>
      <dialog
        class={
          panel === 'patrol' ? 'patrol-dialog' :
          panel === 'settings' ? 'settings-panel' :
          panel === 'forecast'
            ? currentRequest?.manual
              ? 'forecast manual'
              : 'forecast'
            : panel === 'events'
              ? 'commands shelf-dialog event-dialog'
              : panel === 'shelf'
                ? 'commands shelf-dialog'
                : panel === 'find'
                  ? 'commands'
                  : panel === 'notes' || panel === 'report'
                    ? 'notes'
                    : ''
        }
        ref={modal}
        data-scroll-pane
        aria-labelledby="heading"
        onCancel={() => show('')}
      >
        {panel === 'patrol' ? (
          <Patrol key={routeContext+JSON.stringify(routeStart)} initial={routeStart} v={v} locks={locks} close={()=>show('')}
            onPin={route=>{pin(route);show('');}} />
        ) : panel === 'events' && rec && !realtime ? (
          <Events steps={steps} index={index} jump={returnToBoard} close={() => show('')} />
        ) : panel === 'shelf' && rec && !realtime ? (
          <Shelf
            market={rec.market}
            cycle={rec.cycle}
            preset={rec.market && rec.cycle ? currentPreset(rec.market.version) : undefined}
            savedFirst={savedFirst}
            catalog={catalog}
            steps={steps}
            reserve={prefsState.reserve}
            initial={shelfKey}
            icon={(cell) => <Avatar u={cell} />}
            close={() => show('')}
            jump={(at, slot) => {
              returnToBoard(at);
              setFocus({ state: steps[at].state, item: slot });
              requestAnimationFrame(() =>
                main.current
                  ?.querySelector('.shop [aria-pressed=true]')
                  ?.scrollIntoView({ block: 'nearest' }),
              );
            }}
          />
        ) : panel === 'find' ? (
          <>
            <h2 id="heading" class="sr">
              快捷查找
            </h2>
            <Finder
              items={commands()}
              placeholder={realtime ? '查找工具或商店干员' : '查找工具、商店干员或回合'}
              close={() => show('')}
            />
            <div class="finder-help">
              <kbd>↑</kbd>
              <kbd>↓</kbd>选择 <kbd>Enter</kbd>打开 <kbd>Esc</kbd>关闭
            </div>
          </>
        ) : (
          <>
            <div class="line">
              <h2 id="heading">
                {panel === 'report'
                  ? '本局战报'
                  : panel === 'notes'
                    ? '复盘标记'
                    : panel === 'forecast'
                      ? (currentRequest?.manual
                          ? '手动换位'
                          : currentRequest?.optimize
                            ? '站位优化'
                            : '战前推演') +
                        ' · 第 ' +
                        round +
                        ' 回合'
                      : panel === 'library'
                        ? '历史对局'
                        : panel === 'settings'
                          ? '设置'
                          : panel === 'live'
                            ? '连接实时对局'
                            : '停止监听？'}
              </h2>
              {(panel === 'notes' || panel === 'report') && (
                <button
                  class="text report-switch"
                  onClick={() => show(panel === 'notes' ? 'report' : 'notes')}
                >
                  {panel === 'notes' ? '本局战报' : '复盘标记'}
                </button>
              )}
              <button aria-label="关闭" onClick={() => show('')}>
                <X />
              </button>
            </div>
            {(panel === 'notes' || panel === 'report') && rec && !realtime ? (
              <>
                <div hidden={panel !== 'notes'}>
                  <Bookmarks rec={rec} index={index} marks={marks} change={setMarks} jump={returnToBoard} />
                </div>
                {panel === 'report' && (
                  <Report rec={rec} index={index} marks={marks ?? []} jump={returnToBoard} />
                )}
              </>
            ) : panel === 'forecast' && currentRequest?.manual && v ? (
              <ManualBoard base={currentRequest} view={v} rec={realtime ? null : rec} />
            ) : panel === 'forecast' ? (
              currentRequest && (
                <>
                  {chosen && !currentRequest.optimize && (
                    <div class="duo">
                      <Avatar u={chosen.out} />
                      {chosen.out.n}
                      <ArrowRight />
                      <Avatar u={chosen.unit} />
                      {chosen.unit.n}
                    </div>
                  )}
                  <Forecast
                    request={currentRequest}
                    refine={
                      currentRequest.optimize
                        ? (a, b) => {
                            simulate({
                              revision: currentRequest.revision,
                              step: currentRequest.step,
                              manual: {
                                locks,
                                targets: [
                                  [a, b],
                                  [b, a],
                                ],
                              },
                            });
                            modal.current?.scrollTo(0, 0);
                          }
                        : undefined
                    }
                    board={v?.board ?? []}
                    multi={!!v?.modeId?.startsWith('mode_multi')}
                    close={() => show('')}
                  />
                </>
              )
            ) : panel === 'library' ? (
              <Library
                rec={rec}
                busy={busy}
                open={open}
                restore={(saved) => {
                  if (!rec) return;
                  if (realtime) switchSource(false, true);
                  const at = saved ? resumeAt(rec, saved) : index;
                  if (at < 0) warn('上次位置已失效。');
                  returnToBoard(at < 0 ? index : at);
                }}
              />
            ) : panel === 'settings' ? (
              <SettingsView
                initial={settingTab}
                general={{ theme, dense, calm, autoListen, strategy: prefsState }}
                apply={(next) => {
                  if (next.theme !== undefined) setTheme(next.theme);
                  if (next.dense !== undefined) compact(next.dense);
                  if (next.calm !== undefined) reduce(next.calm);
                  if (next.autoListen !== undefined) rememberStartup(next.autoListen);
                  if (next.strategy) config(next.strategy);
                }}
                defaults={defaults}
                appearance={appearance}
                toolKey={toolKey}
                status={releaseStatus}
                checking={releaseStatus === checking}
                check={checkUpdate}
                releases={() => void api.release('open').catch(() => setReleaseStatus('无法打开浏览器'))}
                visit={(i) => { show(''); navigate(i); }}
                done={() => show('')}
              />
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
                      <button
                        title="重新检测"
                        aria-label="重新检测"
                        onClick={checkConnection}
                        disabled={!probe}
                      >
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
                    ? '在本机读取游戏对局数据，逐局保存回放，直到手动停止或退出终端。不录像、不操作游戏。可能需要 Windows 授权。'
                    : '已记录的对局会保存在本机。停止后，本次运行不会自动重开监听。'}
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
          </>
        )}
      </dialog>
      {entry&&<AtlasDrawer key={edition+entry.id} request={entry} {...atlas} version={edition} v={v}
        pool={pool} market={readyMarket} cycle={source?.cycle} close={()=>showDetail(undefined)}
        visit={(dest,a)=>{
          showDetail(undefined);
          if(dest===-1){
            startRoute(a.type==='地图'?{map:a.id}:{boss:a.id});
            show('patrol');
            return;
          }
          show('');
          if(dest===8) chooseDps({av:a.id,name:a.name});
          navigate(dest,a.number);
        }}/>}
    </div>
  );
}
render(<App />, document.getElementById('app')!);
