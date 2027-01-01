import { useLayoutEffect, useState, useRef, useEffect, useMemo } from 'preact/hooks';
import { History, User, Users, Pin, FolderOpen, Search, Play, X } from 'lucide-preact';
import { browseRow, useRail } from './motion';
import { stamp } from '../../src/hub/bookmarks';
import {
  capture,
  decodeProgress,
  progressKey,
  pinKey,
  searchLibrary,
  type Progress,
  type LocalEntry,
} from '../../src/hub/reading';
import type { Recording } from '../../src/hub/state';
import './library.css';

export const samples = [
  ['单人 · 规程 17', '完整对局'],
  ['联合 · 终极模拟', '完整对局'],
  ['单人 · 提前结束', '短局'],
  ['联合 · 历史版本', '完整对局'],
  ['联合 · 中途加入', '缺少开局'],
  ['联合 · 提前结束', '短局'],
];

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
// Loading the default sample on launch must not replace a previous stopping point.
export function useReading(rec: Recording | null, index: number) {
  const last = useRef<Recording | null>(null);
  useLayoutEffect(() => {
    if (rec !== last.current) {
      last.current = rec;
      return;
    }
    if (!rec?.libraryKey || !rec.steps[index]) return;
    try {
      localStorage.setItem(progressKey(rec.libraryKey), JSON.stringify(capture(rec, index)));
    } catch {
      // Storage is optional. Timeline navigation must remain available.
    }
  }, [rec, index]);
}
type Entry = {
  id: number | string;
  key: string;
  title: string;
  detail: string;
  section: string;
  date?: string;
  outcome?: string;
};
type Props = {
  rec: Recording | null;
  busy: boolean;
  open: (id: string | number, resume?: Progress) => void;
  restore: (p?: Progress) => void;
};
const localDate = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
export function localRow({ key, file, time }: LocalEntry): Entry {
  // The recorder already writes the strategy and outcome in the filename.
  // Preserve all other names without opening or guessing the contents of a replay.
  const base = file.replace(/\.jsonl$/i, '');
  const named = /^(\d{4}-\d\d-\d\d)_(\d\d-\d\d-\d\d)(?:_(.+))?$/.exec(base);
  const date = named
    ? named[1].replaceAll('-', '/') + ' ' + named[2].replaceAll('-', ':')
    : localDate.format(time);
  const parts = named?.[3]?.split('_') ?? [];
  const last = parts.at(-1);
  if (last && /^\d+$/.test(last) && parts.length > 1) parts.pop();
  const outcome = /^(通关|未开局|R\d+(止步|未判定))$/.test(parts.at(-1) ?? '') ? parts.pop() : undefined;
  const title =
    named && outcome
      ? (parts.join(' · ') || '对局记录') + (last !== outcome ? ' #' + last : '')
      : named?.[3] || (named ? '对局记录' : base);
  return { id: file, key, title, date, outcome, detail: file, section: '本地回放' };
}
const scopes = ['全部', '本地', '置顶', '可续看', '示例'] as const;
type Scope = (typeof scopes)[number];
export function Library({ rec, busy, open, restore }: Props) {
  const [local, setLocal] = useState<LocalEntry[]>();
  const [query, type] = useState('');
  const [scope, filter] = useState<Scope>('全部');
  const rail = useRail<HTMLDivElement>(scopes.indexOf(scope));
  const [outcome, resultFilter] = useState('');
  const [oldest, reverse] = useState(false);
  const [limit, expand] = useState(20);
  const [revision, refresh] = useState(0);
  const [error, warn] = useState('');
  const pane = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    window.hub
      .recent()
      .then((rows) => {
        if (active) setLocal(rows);
      })
      .catch(() => {
        if (active) {
          setLocal([]);
          warn('无法读取本地目录，仍可导入回放。');
        }
      });
    return () => {
      active = false;
    };
  }, []);
  const rows = useMemo(() => {
    const data: Entry[] = [
      ...(local ?? [])
        .map(localRow)
        .sort((a, b) => (oldest ? 1 : -1) * (a.date ?? '').localeCompare(b.date ?? '')),
      ...samples.map(([title, detail], i) => ({
        id: i,
        key: 'sample.' + i,
        title,
        detail,
        section: '示例回放',
      })),
    ];
    if (rec?.libraryKey?.startsWith('import.'))
      data.unshift({ id: -1, key: rec.libraryKey, title: rec.name, detail: rec.name, section: '当前导入' });
    return data
      .map((item) => {
        const pinned = read(pinKey(item.key)) === '1';
        const saved = decodeProgress(read(progressKey(item.key)));
        const section = pinned ? '置顶' : item.section;
        const keywords = [
          item.title,
          item.detail,
          section,
          item.section,
          item.date,
          saved ? '继续 R' + saved.round + ' ' + stamp(saved.time) : '',
        ].join(' ');
        return { ...item, pinned, saved, section, keywords };
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [local, revision, rec, oldest]);
  const filters: Record<Scope, (item: (typeof rows)[number]) => boolean> = {
    全部: () => true,
    本地: (item) => typeof item.id === 'string',
    置顶: (item) => item.pinned,
    可续看: (item) => !!item.saved,
    示例: (item) => typeof item.id === 'number' && item.id >= 0,
  };
  const matches = rows.filter(
    (item) =>
      filters[scope](item) &&
      (!outcome || item.outcome?.endsWith(outcome)) &&
      searchLibrary(item.keywords, query),
  );
  const visible = matches.filter((item, i) => i < limit || item.section === '示例回放');
  function search(q: string) {
    type(q);
    expand(20);
    pane.current?.scrollTo(0, 0);
  }
  function chooseScope(value: Scope) {
    filter(value);
    resultFilter('');
    search(query);
  }
  function toggle(key: string) {
    try {
      const k = pinKey(key);
      if (read(k) === '1') localStorage.removeItem(k);
      else localStorage.setItem(k, '1');
      refresh((n) => n + 1);
      requestAnimationFrame(() => {
        const next = pane.current?.querySelector<HTMLButtonElement>('[data-key="' + key + '"] .pin');
        if (next) next.focus();
        else input.current?.focus();
      });
    } catch {
      warn('置顶保存失败');
    }
  }
  function start(item: (typeof rows)[number], saved?: Progress) {
    if (item.id === -1) {
      restore(saved);
      return;
    }
    open(item.id, saved);
  }
  return (
    <div class="library-shell">
      <div class="library-query">
        <div class="finder-field">
          <Search />
          <input
            ref={input}
            aria-label="搜索回放"
            placeholder="日期、阵容或结果"
            value={query}
            onInput={(e) => search(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.isComposing || busy || !local) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                pane.current?.querySelector<HTMLButtonElement>('.sample')?.focus();
              }
              if (e.key === 'Enter' && query.trim() && matches[0]) {
                e.preventDefault();
                start(matches[0]);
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
        <button class="soft" disabled={busy} onClick={() => open(-1)} aria-label="导入回放">
          <FolderOpen />
          导入
        </button>
      </div>
      <div class="history-filters">
        <div ref={rail} class="segments" role="group" aria-label="筛选回放" onKeyDown={browseRow}>
          {scopes.map((name) => (
            <button key={name} aria-pressed={scope === name} onClick={() => chooseScope(name)}>
              {name}
            </button>
          ))}
        </div>
        <span role="status">{local ? matches.length + ' 份' : '读取中'}</span>
        {scope !== '示例' && (
          <>
            <select
              class="history-outcome"
              aria-label="按对局结果筛选"
              value={outcome}
              onChange={(e) => {
                resultFilter(e.currentTarget.value);
                search(query);
              }}
            >
              <option value="">全部结果</option>
              {['通关', '止步', '未判定', '未开局'].map((result) => (
                <option key={result} value={result}>
                  {result}
                </option>
              ))}
            </select>
            <select
              aria-label="本地回放排序"
              value={oldest ? 'old' : 'new'}
              onChange={(e) => {
                reverse(e.currentTarget.value === 'old');
                search(query);
              }}
            >
              <option value="new">最新在前</option>
              <option value="old">最早在前</option>
            </select>
          </>
        )}
      </div>
      {error && <div role="alert">{error}</div>}
      <div
        class="library"
        data-scroll-pane
        ref={pane}
        aria-busy={!local}
        onKeyDown={(e) => {
          if (!(e.target instanceof HTMLButtonElement) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
            return;
          const row = e.target.closest('.library-row');
          if (!row) return;
          const controls = Array.from(row.querySelectorAll<HTMLButtonElement>('button:enabled'));
          const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.sample:enabled'));
          const at = buttons.indexOf(controls[0]);
          const target =
            e.key === 'ArrowDown'
              ? buttons[at + 1]
              : e.key === 'ArrowUp'
                ? (buttons[at - 1] ?? input.current)
                : e.key === 'Home'
                  ? buttons[0]
                  : e.key === 'End'
                    ? buttons.at(-1)
                    : e.key === 'ArrowRight'
                      ? controls[controls.indexOf(e.target) + 1]
                      : e.key === 'ArrowLeft'
                        ? controls[controls.indexOf(e.target) - 1]
                        : undefined;
          if (target) {
            e.preventDefault();
            target.focus();
          }
        }}
      >
        {!local && (
          <div class="mark-blank" role="status">
            正在读取回放目录…
          </div>
        )}
        {visible.map((item, i) => {
          const { key, id, title, detail, section, pinned, saved } = item;
          const Icon = typeof id === 'string' || id === -1 ? History : id === 0 || id === 2 ? User : Users;
          const current = rec?.libraryKey === key;
          return (
            <div key={key} data-key={key}>
              {section !== visible[i - 1]?.section && <h3>{section}</h3>}
              <div class="library-row">
                <button
                  class="sample"
                  title={detail}
                  disabled={busy}
                  aria-current={current ? 'true' : undefined}
                  onClick={() => start(item)}
                >
                  <span class="history-icon">
                    <Icon />
                  </span>
                  <span class="history-name">
                    <b>{title}</b>
                    {item.date && <time>{item.date}</time>}
                  </span>
                  {current && <span class="history-current">当前</span>}
                  {(item.outcome || (typeof id === 'number' && id >= 0)) && (
                    <span class="history-result" data-win={item.outcome === '通关'}>
                      {item.outcome || detail}
                    </span>
                  )}
                </button>
                {saved && (
                  <button
                    class="continue"
                    data-time={stamp(saved.time)}
                    aria-label={'继续 ' + title + ' 第 ' + saved.round + ' 回合 ' + stamp(saved.time)}
                    title={'继续 · ' + stamp(saved.time)}
                    disabled={busy}
                    onClick={() => start(item, saved)}
                  >
                    <Play />R{saved.round}
                  </button>
                )}
                {id !== -1 && (
                  <button
                    class="pin"
                    aria-label={(pinned ? '取消置顶 ' : '置顶 ') + title}
                    title={pinned ? '取消置顶' : '置顶'}
                    aria-pressed={pinned}
                    onClick={() => toggle(key)}
                  >
                    <Pin />
                  </button>
                )}
              </div>
              {i === limit - 1 && matches.length > visible.length && (
                <button class="text library-more" onClick={() => expand((n) => n + 20)}>
                  显示更多 · 另有 {matches.length - visible.length} 份
                </button>
              )}
            </div>
          );
        })}
        {local && !matches.length && (
          <div class="mark-blank" role="status">
            {query || outcome
              ? '没有匹配的回放'
              : scope === '置顶'
                ? '点图钉，常用对局就会显示在这里'
                : scope === '可续看'
                  ? '还没有保存的回放进度'
                  : '暂无回放'}
            <button
              class="text"
              onClick={() => {
                filter('全部');
                resultFilter('');
                search('');
                input.current?.focus();
              }}
            >
              查看全部
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
