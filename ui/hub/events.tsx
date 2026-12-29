import { useMemo, useState, useRef, useLayoutEffect } from 'preact/hooks';
import { ShieldCheck, Store, Users, Flag } from 'lucide-preact';
import type { Moment } from '../../src/hub/state';
import { replayEvents } from '../../src/hub/events';
import { stamp } from '../../src/hub/bookmarks';
import { Finder, type Choice } from './finder';
import { useRail } from './motion';
import './events.css';
const types = ['全部', '阵容', '商店', '盟约'] as const;
const icons = { 阵容: Users, 商店: Store, 盟约: ShieldCheck, 回合: Flag };
type Props = { steps: Moment[]; index: number; close: () => void; jump: (i: number) => void };
export function Events({ steps, index, close, jump }: Props) {
  const [tab, pick] = useState(0);
  const query = useRef('');
  const rail = useRail<HTMLDivElement>(tab);
  const timeline = useMemo(() => replayEvents(steps), [steps]);
  const entries = timeline.filter((row) => !tab || row.kind === types[tab]);
  const active = entries.findIndex((r) => r.at >= index);
  const nearest = active < 0 ? entries.length - 1 : active;
  useLayoutEffect(() => {
    const dialog = rail.current?.parentElement;
    dialog?.querySelector<HTMLInputElement>('.finder-field input')?.focus();
    const id = requestAnimationFrame(() =>
      dialog?.querySelector('.finder-list .current')?.scrollIntoView({ block: 'center' }),
    );
    return () => cancelAnimationFrame(id);
  }, [tab]);
  const items: Choice[] = entries.map((e, i) => {
    const s = steps[e.at],
      r = s.state.round;
    const Icon = icons[e.kind];
    return {
      id: String(i),
      label: e.text,
      keywords: [e.kind, 'R' + r, '第' + r + '回合', stamp(s.time), '#' + (e.at + 1)].join(' '),
      icon: <Icon aria-label={e.kind} />,
      hint: (
        <span class="event-time">
          R{r} · {stamp(s.time)}
        </span>
      ),
      run: () => jump(e.at),
    };
  });
  return (
    <>
      <h2 id="heading" class="sr">
        回放事件
      </h2>
      <div
        class="event-tabs"
        ref={rail}
        role="group"
        aria-label="事件类型"
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
          e.preventDefault();
          pick((tab + (e.key === 'ArrowLeft' ? 3 : 1)) % 4);
        }}
      >
        {types.map((name, i) => (
          <button aria-pressed={tab === i} onClick={() => pick(i)}>
            {name}
          </button>
        ))}
      </div>
      <Finder
        key={tab}
        placeholder="搜索干员、回合或时间"
        items={items}
        close={close}
        initialQuery={query.current}
        onQuery={(s) => {
          query.current = s;
        }}
        initialCursor={!query.current && nearest >= 0 ? String(nearest) : undefined}
      />
    </>
  );
}
