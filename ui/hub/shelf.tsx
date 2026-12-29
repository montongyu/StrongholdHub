import { useLayoutEffect, useState, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ChevronLeft, Coins, Check } from 'lucide-preact';
import type { Cell, ProductHistory } from '../../src/hub/shelf';
import type { Moment } from '../../src/hub/state';
import { stamp } from '../../src/hub/bookmarks';
import { Finder, type Choice } from './finder';
import './shelf.css';

type Props = {
  catalog: ProductHistory[];
  steps: Moment[];
  reserve: number;
  initial?: string;
  icon: (cell: Cell) => ComponentChildren;
  close: () => void;
  jump: (at: number, slot: number) => void;
};
export function Shelf({ catalog, steps, reserve, initial, icon, close, jump }: Props) {
  const [key, choose] = useState(initial);
  const [budget, filter] = useState(false);
  const group = catalog.find((g) => g.key === key);
  const header = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    header.current?.parentElement?.querySelector<HTMLInputElement>('.finder-field input')?.focus();
  }, [key]);
  const items: Choice[] = group
    ? group.hits.flatMap((hit) => {
        const at = budget ? hit.funded : hit.start;
        if (at == null) return [];
        const s = steps[at],
          r = s.state.round;
        const label = 'R' + r + ' · ' + stamp(s.time);
        return [
          {
            id: at + '/' + hit.slot,
            label,
            keywords: '第' + r + '回合 ' + (hit.slot + 1) + '格',
            icon: <span class="shelf-slot">{hit.slot + 1} 格</span>,
            hint: (
              <span class="shelf-cost">
                <Coins />
                {hit.price} · 持有 {s.state.gold ?? '—'}
              </span>
            ),
            run: () => jump(at, hit.slot),
          },
        ];
      })
    : catalog.map((g, i) => ({
        id: String(i),
        label: g.cell.n,
        keywords: g.cell.kind === 'char' ? '干员' : '道具 装备',
        icon: icon(g.cell),
        hint: <b>{g.hits.length} 次</b>,
        run: () => choose(g.key),
      }));
  return (
    <>
      <div ref={header} class="shelf-top">
        {group && (
          <button aria-label="返回货架记录" onClick={() => choose(undefined)}>
            <ChevronLeft />
          </button>
        )}
        {group && icon(group.cell)}
        <h2 id="heading">{group ? group.cell.n : '货架记录'}</h2>
        {group && (
          <button
            aria-pressed={budget}
            onClick={() => filter(!budget)}
            title={'扣除保留的 ' + reserve + ' 金后，余额足够支付标价'}
          >
            {budget && <Check />}金币足够
          </button>
        )}
      </div>
      <Finder
        key={key ?? 'list'}
        items={items}
        placeholder={group ? '查找回合、时间或格位' : '查找本局干员或道具'}
        close={close}
        back={group ? () => choose(undefined) : undefined}
      />
      {group && (
        <div class="finder-help">
          {budget
            ? '已预留 ' + reserve + ' 金，仅核对标价和资金'
            : '同回合同格连续出现且标价相同，合并为一次'}
        </div>
      )}
    </>
  );
}
