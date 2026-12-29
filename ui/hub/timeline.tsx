import { useMemo, useState } from 'preact/hooks';
import type { Moment } from '../../src/hub/state';
import { Heart, Coins, Users } from 'lucide-preact';
const clock = (t: number) =>
  [Math.floor(t / 60000), Math.floor(t / 1000) % 60].map((x) => String(x).padStart(2, '0')).join(':');
export function Timeline({
  steps,
  index,
  jump,
}: {
  steps: Moment[];
  index: number;
  jump: (at: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, steps.length - 1);
  const cuts = useMemo(
    () => steps.flatMap((s, i) => (i && steps[i - 1].state.round !== s.state.round ? [i] : [])),
    [steps],
  );
  const pointer = hover === null ? null : steps[hover];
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
          {pointer && (
            <output style={{ left: 'clamp(36px, ' + (100 * hover!) / max + '%, 100% - 36px)' }}>
              <b>
                R{pointer.state.round}　{clock(pointer.time)}
              </b>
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
      <time>{clock(steps[index].time)}</time>
    </>
  );
}
