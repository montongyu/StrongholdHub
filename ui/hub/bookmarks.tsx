import { useMemo, useState } from 'preact/hooks';
import {
  BookmarkPlus,
  Check,
  ArrowRight,
  Trash2,
  Undo2,
  GitCompareArrows,
  ChevronRight,
  Coins,
  Heart,
  Store,
} from 'lucide-preact';
import type { Recording, Moment } from '../../src/hub/state';
import {
  changes,
  decodeMarks,
  markKey,
  names,
  stamp,
  updateMarks,
  type Bookmark,
} from '../../src/hub/bookmarks';
import './bookmarks.css';
import { MarkBoard } from './mark-board';

export function loadMarks(rec: Recording) {
  try {
    return decodeMarks(localStorage.getItem(markKey(rec)), rec.steps);
  } catch {
    return null;
  }
}
const label = (s: Moment) => 'R' + s.state.round + ' · ' + stamp(s.time);
const signed = (x: number | null) => (x == null ? '—' : x > 0 ? '+' + x : String(x));

function Diff({ from, to }: { from: Moment; to: Moment }) {
  const d = changes(from, to);
  if (!d) return <div class="mark-blank">只能对比同一座位的本机阵容</div>;
  const rows = [
    ['上场', names(d.incoming)],
    ['离场', names(d.outgoing)],
    ['换位', names(d.moved)],
    ['转向', names(d.turned)],
    ['装备变化', names(d.equipment)],
    ['激活', d.activated.join('、')],
    ['失效', d.lost.join('、')],
  ].filter(([, value]) => value);
  return (
    <section class="mark-diff" aria-live="polite">
      <div class="mark-dates">
        <b>{label(from)}</b>
        <ArrowRight />
        <b>{label(to)}</b>
      </div>
      <div class="mark-stats">
        <span>
          <Heart />
          生命 <b>{signed(d.hp)}</b>
        </span>
        <span>
          <Coins />
          金币 <b>{signed(d.gold)}</b>
        </span>
        <span>
          <Store />
          商店 <b>{signed(d.term)}</b>
        </span>
      </div>
      {rows.length ? (
        rows.map(([name, value]) => (
          <div class="mark-change" key={name}>
            <b>{name}</b>
            <span>{value}</span>
          </div>
        ))
      ) : (
        <div>场上干员、站位和生效盟约未变</div>
      )}
      <MarkBoard key={from.frame} from={from} to={to} />
    </section>
  );
}
type Props = {
  rec: Recording;
  index: number;
  marks: Bookmark[] | null;
  change: (next: Bookmark[]) => void;
  jump: (index: number) => void;
};
export function Bookmarks({ rec, index, marks, change, jump }: Props) {
  const now = rec.steps[index];
  const current = marks?.find((m) => m.frame === now.frame);
  const [text, setText] = useState(current?.text ?? '');
  const [against, setAgainst] = useState<number>();
  const [removed, undo] = useState<Bookmark>();
  const [error, fail] = useState('');
  const lookup = useMemo(() => new Map(rec.steps.map((s, i) => [s.frame, i])), [rec]);
  if (!marks)
    return (
      <div class="mark-blank" role="alert">
        标记无法读取，原数据已保留。
      </div>
    );
  const save = (frame: number, value: string | null) => {
    try {
      const latest = loadMarks(rec);
      if (!latest) {
        fail('标记无法读取，已保留原数据。');
        return;
      }
      if (JSON.stringify(latest) !== JSON.stringify(marks)) {
        change(latest);
        undo(undefined);
        setAgainst(undefined);
        fail('标记已变化，已更新列表，请核对后重试。');
        return;
      }
      const next = updateMarks(marks, frame, value);
      localStorage.setItem(markKey(rec), JSON.stringify(next));
      change(next);
      fail('');
      if (frame === now.frame) setText(value?.trim() ?? '');
      if (value === null && against === frame) setAgainst(undefined);
      undo(value === null ? marks.find((m) => m.frame === frame) : undefined);
    } catch {
      fail('保存失败，未修改标记。');
    }
  };
  const unchanged = !!current && text.trim() === current.text;
  return (
    <div class="mark-body">
      <div class="mark-now">
        <b>第 {now.state.round} 回合</b>
        <time>{stamp(now.time)}</time>
        <span>快照 {index + 1}</span>
      </div>
      <form
        class="mark-edit"
        onSubmit={(e) => {
          e.preventDefault();
          if (!unchanged) save(now.frame, text);
        }}
      >
        <input
          aria-label="标记备注"
          placeholder="记下这一步（可留空）"
          value={text}
          maxLength={120}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.isComposing && e.key === 'Enter') e.stopPropagation();
          }}
        />
        <button class="primary" type="submit" disabled={unchanged}>
          {unchanged ? <Check /> : <BookmarkPlus />}
          {unchanged ? '已标记' : current ? '更新' : '标记'}
        </button>
      </form>
      {error && <div role="alert">{error}</div>}
      <div class="mark-label">
        <b>本局标记 · {marks.length}</b>
        {removed && (
          <button class="text" onClick={() => save(removed.frame, removed.text)}>
            <Undo2 />
            撤销删除
          </button>
        )}
      </div>
      {against !== undefined && <Diff from={rec.steps[lookup.get(against)!]} to={now} />}
      {!marks.length && <div class="mark-blank">标记后可从这里跳回或与当前快照对比</div>}
      <div class="mark-list" data-scroll-pane>
        {marks.map((mark) => {
          const at = lookup.get(mark.frame)!;
          const point = rec.steps[at];
          const here = index === at;
          const id = label(point) + ' · 快照 ' + (at + 1);
          return (
            <div class="mark-row" key={mark.frame} data-here={here}>
              <button
                class="mark-jump"
                title={id}
                onClick={() => jump(at)}
                aria-label={'跳到' + id + (mark.text ? ' ' + mark.text : '')}
              >
                <b>{label(point)}</b>
                <span>{mark.text || '快照 ' + (at + 1)}</span>
                <ChevronRight />
              </button>
              {!here && (
                <button
                  class="mark-vs"
                  title="与当前快照对比"
                  aria-label={'对比' + id + '与当前快照'}
                  aria-pressed={against === mark.frame}
                  onClick={() => setAgainst(against === mark.frame ? undefined : mark.frame)}
                >
                  <GitCompareArrows />
                  对比
                </button>
              )}
              <button
                class="mark-delete"
                title="删除标记"
                aria-label={'删除标记 ' + id}
                onClick={() => save(mark.frame, null)}
              >
                <Trash2 />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
