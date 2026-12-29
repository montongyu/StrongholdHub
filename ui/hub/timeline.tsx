import { useMemo, useState } from 'preact/hooks';
import type { Moment } from '../../src/hub/state';
import { Heart, Coins, Users, History } from 'lucide-preact';
import { stamp as clock, type Bookmark } from '../../src/hub/bookmarks';
export function Timeline({
  steps,
  index,
  jump,
  marks,
  events,
}: {
  steps: Moment[];
  index: number;
  jump: (at: number) => void;
  marks: Bookmark[];
  events: () => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, steps.length - 1);
  const cuts = useMemo(
    () => steps.flatMap((s, i) => (i && steps[i - 1].state.round !== s.state.round ? [i] : [])),
    [steps],
  );
  const pointer = hover === null ? null : steps[hover];
  const pins = useMemo(() => {
    const offsets = new Map(steps.map((s, i) => [s.frame, i]));
    return marks.map((mark) => ({ ...mark, at: offsets.get(mark.frame)! }));
  }, [steps, marks]);
  const note = pins.find((p) => p.at === hover);
  return (
    <>
      <div class="timeline">
        <input
          type="range"
          aria-label="休整快照"
          aria-valuetext={'第 ' + steps[index].state.round + ' 回合，' + clock(steps[index].time)}
          style={{ '--progress': (100 * index) / max + '%' }}
          max={steps.length - 1}
          value={index}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pos = (e.clientX - rect.left - 7) / Math.max(1, rect.width - 14);
            setHover(Math.max(0, Math.min(steps.length - 1, Math.round(pos * max))));
          }}
          onPointerLeave={() => setHover(null)}
          onPointerCancel={() => setHover(null)}
          onInput={(e) => jump(+e.currentTarget.value)}
        />
        <div class="ticks" aria-hidden="true">
          {cuts.map((at) => (
            <i key={at} style={{ left: (100 * at) / max + '%' }} />
          ))}
          {pins.map(({ frame, at }) => (
            <em class="bookmark-dot" key={frame} style={{ left: (100 * at) / max + '%' }} />
          ))}
          {pointer && (
            <output style={{ left: 'clamp(36px, ' + (100 * hover!) / max + '%, 100% - 36px)' }}>
              <b>
                R{pointer.state.round}　{clock(pointer.time)}
              </b>
              {note && <strong>{note.text || '已标记'}</strong>}
              <span>
                <Heart />
                {pointer.state.hp ?? '—'} <Coins />
                {pointer.state.gold ?? '—'} <Users />
                {pointer.state.board.length}
              </span>
            </output>
          )}
        </div>
      </div>
      <button
        class="event-open"
        aria-label={'回放事件 · ' + clock(steps[index].time)}
        aria-keyshortcuts="Control+G"
        title="回放事件  Ctrl+G"
        onClick={events}
      >
        <History />
        <time>{clock(steps[index].time)}</time>
      </button>
    </>
  );
}
