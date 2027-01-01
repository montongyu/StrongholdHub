import { useRef, useState } from 'preact/hooks';
import {
  Compass,
  BriefcaseBusiness,
  LibraryBig,
  HeartPulse,
  Waves,
  Timer,
  ChartColumn,
  Dices,
  Layers,
  Star,
  Search,
  Route,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-preact';
import { browseRow } from './motion';
import { pages } from './pages';
import './toolbox.css';

export const labs = [
  { id: 20, label: '运行诊断', icon: HeartPulse, keywords: 'AI 倒转 监听 就绪' },
  { id: 21, label: '阿戈尔吞噬计算器', icon: Waves, keywords: '吞吃 层数 朝向' },
  { id: 22, label: '技能时间轴', icon: Timer, keywords: '开技 DPS 伤害' },
  { id: 23, label: '个人数据中心', icon: ChartColumn, keywords: '通关率 统计 历史 战绩' },
  { id: 24, label: '商店概率实验室', icon: Dices, keywords: '刷牌 抽卡 金币' },
  { id: 25, label: '三连收益计算器', icon: Layers, keywords: '合成 晋升 奖励' },
];
const lab = (id: number) => labs.find((x) => x.id === id);
const sections = [
  { title: '阵容与战术', icon: Compass, ids: [18, 17, 21, 4, 5, 22, 19] },
  { title: '装备与运营', icon: BriefcaseBusiness, ids: [16, 8, 9, 24, 25, 11, 2, 1] },
  { title: '资料与记录', icon: LibraryBig, ids: [14, 10, 3, 7, 6, 23, 20] },
];
const tools = sections.flatMap((s) => s.ids);
const views = ['全部', '我的收藏', '最近使用'] as const;
const title = (id: number) => (id === 19 ? 'Boss 路线' : (lab(id)?.label ?? pages[id][0]));
const key = (suffix: string) => 'hub.tools.' + suffix;
function read(suffix: string, fallback: number[] = []): number[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key(suffix)) ?? 'null');
    if (Array.isArray(value)) return [...new Set(value.filter((n) => tools.includes(n)))];
  } catch {}
  return fallback;
}
function store(suffix: string, ids: number[]) {
  try {
    localStorage.setItem(key(suffix), JSON.stringify(ids));
    return true;
  } catch {
    return false;
  }
}
export function rememberTool(id: number) {
  if (tools.includes(id)) store('recent', [id, ...read('recent').filter((i) => i !== id)].slice(0, 4));
}

export function Toolbox({ navigate, route }: { navigate: (id: number) => void; route: () => void }) {
  const [stars, setStars] = useState(() => read('favorites', [18, 16, 17, 14]));
  const [view, switchView] = useState<(typeof views)[number]>('全部');
  const input = useRef<HTMLInputElement>(null);
  const [query, search] = useState('');
  const [editing, edit] = useState(false);
  const [failed, warn] = useState(false);
  const recent = read('recent');
  const save = (ids: number[]) => {
    setStars(ids);
    warn(!store('favorites', ids));
  };
  const go = (id: number) => (id === 19 ? route() : navigate(id));
  const move = (from: number, to: number) => {
    if (!stars.includes(from) || !stars.includes(to) || from === to) return;
    const copy = stars.filter((i) => i !== from);
    copy.splice(stars.indexOf(to), 0, from);
    save(copy);
  };
  const fold = (s: string) => s.toLowerCase().replace(/\s+/g, '');
  const q = fold(query);
  const matches = tools.filter((i) =>
    fold(
      title(i) +
        (lab(i)?.keywords ?? '') +
        (i === 17
          ? '变形同构体转置球'
          : i === 19
            ? '首领走位'
            : i === 16
              ? '配装比较'
              : i === 18
                ? '站位棋盘'
                : ''),
    ).includes(q),
  );
  function tile(id: number, featured = false) {
    const Icon = id === 19 ? Route : (lab(id)?.icon ?? pages[id][1]);
    const saved = stars.includes(id),
      idx = stars.indexOf(id);
    return (
      <div
        key={id}
        class="tool-tile"
        draggable={featured}
        onDragStart={(e) => e.dataTransfer?.setData('application/x-hub-tool', String(id))}
        onDragOver={(e) => {
          if (featured) e.preventDefault();
        }}
        onDrop={(e) => {
          if (featured) {
            e.preventDefault();
            move(Number(e.dataTransfer?.getData('application/x-hub-tool')), id);
          }
        }}
      >
        <button class="tool-link" data-launch={id} onClick={() => go(id)}>
          <span>
            <Icon />
          </span>
          {title(id)}
        </button>
        {featured && editing ? (
          <div class="tool-order">
            <button
              aria-label={'前移' + title(id)}
              disabled={idx === 0}
              onClick={() => move(id, stars[idx - 1])}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label={'后移' + title(id)}
              disabled={idx === stars.length - 1}
              onClick={() => move(id, stars[idx + 1])}
            >
              <ChevronRight />
            </button>
          </div>
        ) : (
          <button
            class="tool-star"
            title={saved ? '取消收藏' : '收藏'}
            aria-label={(saved ? '取消收藏' : '收藏') + title(id)}
            aria-pressed={saved}
            onClick={() => save(saved ? stars.filter((i) => i !== id) : [...stars, id])}
          >
            <Star />
          </button>
        )}
      </div>
    );
  }
  const filtered = q ? matches : view === '我的收藏' ? stars : view === '最近使用' ? recent : null;
  const favorites = !q && view === '我的收藏';
  return (
    <section class="workshop change-view tool-home">
      <header class="wk-head">
        <h1>工具箱</h1>
        <div class="tool-views" role="group" aria-label="工具视图" onKeyDown={browseRow}>
          {views.map((name) => (
            <button
              key={name}
              aria-pressed={!q && view === name}
              onClick={() => {
                switchView(name);
                search('');
                edit(false);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div class="wk-search">
          <Search />
          <input
            ref={input}
            type="search"
            value={query}
            aria-label="搜索工具"
            placeholder="搜索工具"
            onInput={(e) => {
              search(e.currentTarget.value);
              edit(false);
            }}
            onKeyDown={(e) => {
              if (e.isComposing) return;
              if (e.key === 'Enter' && q && matches.length) go(matches[0]);
              if (e.key === 'Escape' && query) {
                e.preventDefault();
                search('');
              }
            }}
          />
          {query && (
            <button
              aria-label="清空搜索"
              onClick={() => {
                search('');
                input.current?.focus();
              }}
            >
              <X />
            </button>
          )}
        </div>
      </header>
      {failed && <p role="alert">收藏仅在本次打开时有效，无法写入本地存储。</p>}
      {filtered ? (
        <section class={favorites ? 'tool-favs' : 'tool-results'}>
          {favorites && stars.length > 1 && (
            <div class="wk-row">
              <button class="wk-action" aria-pressed={editing} onClick={() => edit(!editing)}>
                {editing ? '完成' : '排序'}
              </button>
            </div>
          )}
          {filtered.length ? (
            <div class="tool-grid">{filtered.map((id) => tile(id, favorites))}</div>
          ) : (
            <div class="wk-paper tool-empty" role="status">
              <h2>{q ? '没有找到相关工具' : favorites ? '还没有收藏' : '还没有使用记录'}</h2>
              {favorites && <p>将鼠标移到工具上，点右侧星标即可收藏。</p>}
              <button
                class="wk-action"
                onClick={() => {
                  switchView('全部');
                  search('');
                }}
              >
                查看全部工具
              </button>
            </div>
          )}
        </section>
      ) : (
        <div class="tool-sections">
          {sections.map(({ title, icon: Icon, ids }) => (
            <section class="wk-paper" key={title} aria-label={title}>
              <h2>
                <span>
                  <Icon />
                </span>
                {title}
              </h2>
              <div class="tool-rows">{ids.map((id) => tile(id))}</div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
