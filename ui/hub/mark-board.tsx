import { useState } from 'preact/hooks';
import { ChevronRight, ArrowRight } from 'lucide-preact';
import type { Moment } from '../../src/hub/state';
import { stamp } from '../../src/hub/bookmarks';
import { useRail } from './motion';
import './mark-board.css';

type Unit = Moment['state']['board'][number];
const cell = (u: Unit) => 7 - u.x + ' 行 ' + (u.y - 1) + ' 列 ' + u.d;
function Face({ u }: { u: Unit }) {
  const [failed, fail] = useState(false);
  return (
    <span class="face">
      {!u.av || failed ? (
        u.n.slice(0, 1)
      ) : (
        <img
          alt=""
          src={'../../../assets/operator-avatars/' + encodeURIComponent(u.av) + '.png'}
          onError={() => fail(true)}
        />
      )}
    </span>
  );
}
export function MarkBoard({ from, to }: { from: Moment; to: Moment }) {
  const [side, pick] = useState(1);
  const rail = useRail<HTMLDivElement>(side);
  const [focus, select] = useState<number>();
  const pair = [from, to];
  const state = pair[side].state;
  const [a, b] = pair.map((m) => m.state.board.find((u) => u.id === focus));
  const map = state.mapId?.match(/^act3autochess_(m\d\d)$/)?.[1];
  const regular = (point: Moment) => point.state.round < 14;
  const compare = !!state.mapId && from.state.mapId === to.state.mapId && regular(from) === regular(to);
  if (
    !compare ||
    !pair.every(
      ({ state: v }) =>
        v.board.length &&
        !v.layoutPending &&
        v.board.every((u) => u.x >= 2 && u.x <= 6 && u.y >= 2 && u.y <= 10),
    )
  )
    return null;
  return (
    <details class="mark-board">
      <summary>
        站位对照
        <ChevronRight />
      </summary>
      <div
        class="mark-switch"
        role="group"
        aria-label="选择对照快照"
        ref={rail}
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
          e.preventDefault();
          const btn = e.currentTarget.querySelectorAll('button')[e.key === 'ArrowLeft' ? 0 : 1];
          btn.focus();
          btn.click();
        }}
      >
        {pair.map((p, i) => (
          <button aria-pressed={i === side} onClick={() => pick(i)}>
            {i ? '当前' : '标记'} · {stamp(p.time)}
          </button>
        ))}
      </div>
      <div class="board" role="group" aria-label={side ? '当前站位' : '标记时站位'}>
        {map && state.round < 14 && (
          <div
            class="land"
            style={{ backgroundImage: 'url("../../../assets/maps/tunlab/maps/' + map + '-initial.webp")' }}
          />
        )}
        <div class="grid">
          {state.board.map((u) => {
            const other = pair[1 - side].state.board.find((v) => v.id === u.id);
            const label = [u.n, u.star ? '精锐' : '', cell(u), ...u.eqn].filter(Boolean).join(' · ');
            const changed =
              !other ||
              other.c !== u.c ||
              other.x !== u.x ||
              other.y !== u.y ||
              other.dn !== u.dn ||
              JSON.stringify(u.eqn) !== JSON.stringify(other.eqn);
            return (
              <button
                class={'piece' + (u.star ? ' elite' : '')}
                key={u.id}
                aria-pressed={focus === u.id}
                data-changed={changed}
                title={label}
                aria-label={label}
                style={{ left: ((u.y - 1.5) * 100) / 9 + '%', top: (6.5 - u.x) * 20 + '%' }}
                onClick={() => select(focus === u.id ? undefined : u.id)}
              >
                <Face u={u} />
                {u.dn >= 0 && <i class="dir" style={{ transform: 'rotate(' + u.dn * 90 + 'deg)' }} />}
              </button>
            );
          })}
        </div>
      </div>
      {(a || b) && (
        <div class="mark-route" role="status">
          {[a, b].map((u, i) => (
            <>
              {i === 1 && <ArrowRight />}
              <span>
                {u ? (
                  <>
                    <b>
                      {u.star ? '精锐·' : ''}
                      {u.n}
                    </b>
                    {cell(u)}
                    {u.eqn.length > 0 && <span>{u.eqn.join('、')}</span>}
                  </>
                ) : (
                  '未上场'
                )}
              </span>
            </>
          ))}
        </div>
      )}
    </details>
  );
}
