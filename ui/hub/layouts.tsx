import { useState } from 'preact/hooks';
import { Bookmark, Trash2, Check, LockKeyhole } from 'lucide-preact';
import type { Recording } from '../../src/hub/state';
import { decodeLayouts, layoutKey, slotName, sameLayout, type Layout } from '../../src/hub/layouts';

export function loadLayouts(rec: Recording) {
  try {
    return decodeLayouts(rec, localStorage.getItem(layoutKey(rec)));
  } catch {
    return null;
  }
}

type Props = {
  rec: Recording;
  index: number;
  locks: number[];
  targets: Layout['targets'];
  restore: (t: Layout['targets']) => void;
  peek: boolean;
};
export function Layouts({ rec, index, locks, targets, restore, peek }: Props) {
  const [list, update] = useState(() => loadLayouts(rec));
  const [confirm, ask] = useState<number>();
  const [error, warn] = useState('');
  if (!list)
    return (
      <div class="layout-error" role="alert">
        无法读取站位，已保留本地存档
      </div>
    );
  const { frame, state } = rec.steps[index];
  const rows = list.filter((x) => x.frame === frame).sort((a, b) => a.slot - b.slot);
  const current = rows.find((x) => sameLayout(x.targets, targets));
  const slot = [0, 1, 2].find((n) => !rows.some((x) => x.slot === n));
  function persist(next: Layout[]) {
    ask(undefined);
    const latest = loadLayouts(rec);
    if (!latest || JSON.stringify(list) !== JSON.stringify(latest)) {
      update(latest);
      warn('存档已变化，请核对后重试');
      return;
    }
    try {
      const raw = JSON.stringify(next);
      const checked = decodeLayouts(rec, raw);
      if (next.length) localStorage.setItem(layoutKey(rec), raw);
      else localStorage.removeItem(layoutKey(rec));
      update(checked);
      warn('');
    } catch {
      warn('未能保存，请检查站位或本机存储空间');
    }
  }
  const pending = rows.find((x) => x.slot === confirm);
  if (!rows.length && !targets.length && !error) return null;
  return (
    <>
      <div class="layout-slots" role="group" aria-label="本快照站位">
        {pending ? (
          <>
            <strong>删除{slotName(pending.slot)}？</strong>
            <button onClick={() => ask(undefined)}>取消</button>
            <button class="layout-remove" onClick={() => persist(list.filter((x) => x !== pending))}>
              确认删除
            </button>
          </>
        ) : (
          <>
            {rows.map((row) => {
              const locked = row.targets.some(([id]) => locks.includes(id));
              const names = row.targets.map(([id]) => state.board.find((u) => u.id === id)?.n).join('、');
              return (
                <div class="layout-pair" key={row.slot}>
                  <button
                    title={locked ? '先解除主力锁定 · ' + names : names}
                    aria-label={'载入' + slotName(row.slot) + ' · ' + names}
                    aria-pressed={!peek && current === row}
                    disabled={locked}
                    onClick={() => restore(row.targets)}
                  >
                    {locked ? <LockKeyhole /> : !peek && current === row ? <Check /> : null}
                    {slotName(row.slot)}
                  </button>
                  <button aria-label={'删除' + slotName(row.slot)} onClick={() => ask(row.slot)}>
                    <Trash2 />
                  </button>
                </div>
              );
            })}
            {!current && slot != null && targets.length > 0 && !peek && (
              <button class="layout-save" onClick={() => persist([...list, { frame, slot, targets }])}>
                <Bookmark />
                保存站位
              </button>
            )}
            {!current && slot == null && targets.length > 0 && !peek && <span>已存满 3 套</span>}
          </>
        )}
      </div>
      {error && (
        <div class="layout-error" role="alert">
          {error}
        </div>
      )}
    </>
  );
}
