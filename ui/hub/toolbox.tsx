import { useState } from 'preact/hooks';
import {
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
  { title: '阵容与战术', ids: [18, 17, 21, 22, 19, 4, 5, 3] },
  { title: '装备与运营', ids: [16, 8, 9, 24, 25, 11, 2, 1] },
  { title: '资料与记录', ids: [14, 23, 20, 10, 6, 7] },
];
const tools = sections.flatMap((s) => s.ids);
const colors = ['#3878c2', '#008472', '#b56822', '#8661bb', '#3678a4', '#bc536a'];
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
  const q = query.trim().toLowerCase();
  const matches = tools.filter((i) =>
    (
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
              : '')
    )
      .toLowerCase()
      .includes(q),
  );
  function tile(id: number, featured = false) {
    const Icon = id === 19 ? Route : (lab(id)?.icon ?? pages[id][1]);
    const saved = stars.includes(id),
      idx = stars.indexOf(id);
    return (
      <div
        key={id}
        class="tool-tile"
        style={{
          '--tool-tint': colors[(tools.indexOf(id) + Math.floor(tools.indexOf(id) / 6) * 2) % colors.length],
        }}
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
  return (
    <section class="workshop change-view tool-home">
      <header class="wk-head">
        <h1>工具箱</h1>
        <label class="wk-search">
          <Search />
          <input
            type="search"
            value={query}
            aria-label="搜索工具"
            placeholder="搜索工具"
            onInput={(e) => search(e.currentTarget.value)}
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
            <button aria-label="清空搜索" onClick={() => search('')}>
              <X />
            </button>
          )}
        </label>
      </header>
      {failed && <p role="alert">收藏仅在本次打开时有效，无法写入本地存储。</p>}
      {q ? (
        <div class="tool-grid">{matches.length ? matches.map((i) => tile(i)) : <p>没有找到相关工具</p>}</div>
      ) : (
        <>
          {!!stars.length && (
            <section class="tool-favs">
              <div class="wk-row">
                <h2>我的收藏</h2>
                {stars.length > 1 && (
                  <button class="wk-action" onClick={() => edit(!editing)}>
                    {editing ? '完成' : '排序'}
                  </button>
                )}
              </div>
              <div class="tool-grid">{stars.map((i) => tile(i, true))}</div>
            </section>
          )}
          {!!recent.length && (
            <div class="wk-row tool-recent">
              <strong>最近使用</strong>
              {recent.map((i) => (
                <button key={i} onClick={() => go(i)}>
                  {title(i)}
                </button>
              ))}
            </div>
          )}
          <div class="tool-sections">
            {sections.map((s) => (
              <section key={s.title}>
                <h2>{s.title}</h2>
                <div class="wk-paper">{s.ids.map((i) => tile(i))}</div>
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
