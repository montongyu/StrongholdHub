import { useLayoutEffect, useState, useRef, useEffect, useMemo } from 'preact/hooks';
import { History, User, Users, Pin, FolderOpen, Search, Play, X } from 'lucide-preact';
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
function localRow({ key, file, time }: LocalEntry): Entry {
  const named = file.match(/^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)/);
  const title = named
    ? named[1] + '/' + named[2] + '/' + named[3] + ' ' + named.slice(4).join(':')
    : file.replace(/\.jsonl$/i, '');
  return { id: file, key, title, date: localDate.format(time), detail: file, section: '本地回放' };
}
export function Library({ rec, busy, open, restore }: Props) {
  const [local, setLocal] = useState<LocalEntry[]>();
  const [query, type] = useState('');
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
      ...(local ?? []).map(localRow),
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
  }, [local, revision, rec]);
  const matches = rows.filter((item) => searchLibrary(item.keywords, query));
  const visible = matches.filter((item, i) => i < limit || item.section === '示例回放');
  function search(q: string) {
    type(q);
    expand(20);
    pane.current?.scrollTo(0, 0);
  }
  function toggle(key: string) {
    try {
      const k = pinKey(key);
      if (read(k) === '1') localStorage.removeItem(k);
      else localStorage.setItem(k, '1');
      refresh((n) => n + 1);
      requestAnimationFrame(() =>
        pane.current
          ?.querySelector<HTMLButtonElement>('[data-key="' + key + '"] .pin')
          ?.scrollIntoView({ block: 'nearest' }),
      );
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
            placeholder="日期、文件名或回合"
            value={query}
            onInput={(e) => search(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.isComposing && query.trim() && matches[0] && !busy && local) {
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
      {error && <div role="alert">{error}</div>}
      <div class="library" data-scroll-pane ref={pane} aria-busy={!local}>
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
                  <Icon />
                  <span>{title}</span>
                </button>
                {saved && (
                  <button
                    class="continue"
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
            没有匹配的回放
          </div>
        )}
      </div>
    </div>
  );
}
