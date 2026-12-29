import { useRef, useState } from 'preact/hooks';
import { LockKeyhole, Undo2, Redo2, Swords, RotateCcw, ChevronsUp } from 'lucide-preact';
import type { Position, Recording } from '../../src/hub/state';
import { frozen as protectedUnit, layoutOrder, sameLayout } from '../../src/hub/layouts';
import { Layouts } from './layouts';
import type { Request } from '../../src/hub/simulation';
import type { Manual } from '../../src/hub/manual';
import { Forecast } from './forecast';
import { Tier } from './tier';
import './manual.css';

export function ManualBoard({ view, base, rec }: { view: Position; base: Request; rec?: Recording | null }) {
  const board = view.board;
  const locks = base.manual!.locks;
  const original = board.map((u) => u.id);
  const initial = base.manual!.targets;
  const [history, write] = useState(() =>
    initial.length ? [original, layoutOrder(board, initial)] : [original],
  );
  const [cursor, seek] = useState(history.length - 1);
  const [selected, select] = useState<number>();
  const [over, hover] = useState<number>();
  const drag = useRef<number | undefined>(undefined);
  const [request, run] = useState<Request>();
  const [peek, preview] = useState(false);
  const active = history[cursor];
  const fixed = (u: (typeof board)[number]) => protectedUnit(u, locks);
  const targets: Manual['targets'] = active.flatMap((id, i) =>
    id !== original[i] ? [[id, original[i]]] : [],
  );
  const map = view.mapId?.match(/^act3autochess_(m\d\d)$/)?.[1];
  const image = map ? '../../../assets/maps/tunlab/maps/' + map + '-initial.webp' : '';
  function reset(next: number) {
    seek(next);
    select(undefined);
    run(undefined);
    preview(false);
    hover(undefined);
    drag.current = undefined;
  }
  function exchange(a: number, b: number) {
    if (a === b) {
      select(undefined);
      return;
    }
    if (![a, b].every((id) => board.some((u) => u.id === id && !fixed(u)))) return;
    const next = active.map((id) => (id === a ? b : id === b ? a : id));
    append(next);
  }
  function append(next: number[]) {
    const list = [...history.slice(Math.max(0, cursor - 49), cursor + 1), next];
    write(list);
    reset(list.length - 1);
  }
  const picked = board.find((u) => u.id === selected);
  const movable = board.filter((u) => !fixed(u)).length;
  const hint =
    movable < 2
      ? '可移动干员不足两名'
      : peek
        ? '原阵站位'
        : picked
          ? picked.n + ' · 选择交换对象'
          : targets.length
            ? '已调整 ' + targets.length + ' 名干员'
            : '点选两名干员，或拖动交换';
  return (
    <>
      <div class="manual-toolbar">
        <strong role="status">{hint}</strong>
        <button aria-label="撤销换位" title="撤销" disabled={!cursor} onClick={() => reset(cursor - 1)}>
          <Undo2 />
        </button>
        <button
          aria-label="重做换位"
          title="重做"
          disabled={cursor + 1 === history.length}
          onClick={() => reset(cursor + 1)}
        >
          <Redo2 />
        </button>
        <button
          aria-label="重置站位"
          title="重置"
          disabled={!targets.length}
          onClick={() => {
            write([original]);
            reset(0);
          }}
        >
          <RotateCcw />
        </button>
      </div>
      <div class="board manual-board" aria-label={peek ? '原阵站位' : '手动换位'} role="group">
        {image && <div class="land" style={{ backgroundImage: 'url("' + image + '")' }} />}
        <div class="grid">
          {board.map((u) => {
            const dest = peek ? u : board[active.indexOf(u.id)];
            const frozen = fixed(u);
            const label = [
              u.n,
              7 - dest.x + '行' + (dest.y - 1) + '列',
              u.d,
              frozen ? '保护中' : selected === u.id ? '取消选择' : '交换位置',
            ].join(' · ');
            return (
              <button
                key={u.id}
                class={'piece' + (u.star ? ' elite' : '')}
                title={label}
                aria-label={label}
                style={{ left: ((dest.y - 1.5) * 100) / 9 + '%', top: (6.5 - dest.x) * 20 + '%' }}
                aria-pressed={selected === u.id}
                data-adjusted={dest.id !== u.id}
                data-over={over === u.id}
                disabled={frozen || peek}
                draggable={!frozen && !peek}
                onClick={() => (selected == null ? select(u.id) : exchange(selected, u.id))}
                onDragStart={(e) => {
                  if (!e.dataTransfer || frozen || peek) return;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('application/x-hub-piece', String(u.id));
                  drag.current = u.id;
                  select(u.id);
                }}
                onDragEnd={() => {
                  drag.current = undefined;
                  select(undefined);
                  hover(undefined);
                }}
                onDragOver={(e) => {
                  if (drag.current == null || drag.current === u.id || frozen || peek) return;
                  e.preventDefault();
                  hover(u.id);
                }}
                onDragLeave={() => hover(undefined)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag.current != null && !frozen && !peek) exchange(drag.current, u.id);
                }}
              >
                <span class="face">
                  {u.av ? (
                    <img
                      alt=""
                      src={'../../../assets/operator-avatars/' + encodeURIComponent(u.av) + '.png'}
                      draggable={false}
                    />
                  ) : (
                    u.n[0]
                  )}
                  <Tier value={u.lv} />
                </span>
                {u.dn >= 0 && <i class="dir" style={{ transform: 'rotate(' + u.dn * 90 + 'deg)' }} />}
                {frozen && <b>{u.star ? <ChevronsUp /> : <LockKeyhole />}</b>}
              </button>
            );
          })}
        </div>
      </div>
      <div class="manual-actions">
        <button
          class="text"
          aria-pressed={peek}
          disabled={!targets.length}
          onClick={() => {
            preview(!peek);
            select(undefined);
          }}
        >
          {peek ? '看调整' : '看原阵'}
        </button>
        <button
          class="primary"
          disabled={!targets.length || peek}
          onClick={() => {
            select(undefined);
            run(request ? undefined : { ...base, manual: { locks, targets } });
          }}
        >
          <Swords />
          {request ? '收起推演' : '对比推演'}
        </button>
      </div>
      {rec && typeof base.step === 'number' && (
        <Layouts
          rec={rec}
          index={base.step}
          locks={locks}
          targets={targets}
          peek={peek}
          restore={(saved) => {
            if (sameLayout(saved, targets)) {
              preview(false);
              select(undefined);
              return;
            }
            if (saved.some(([id]) => locks.includes(id))) return;
            append(layoutOrder(board, saved));
          }}
        />
      )}
      {request && (
        <Forecast
          request={request}
          multi={!!view.modeId?.startsWith('mode_multi')}
          close={() => run(undefined)}
          board={board}
        />
      )}
    </>
  );
}
