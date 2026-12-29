import { useLayoutEffect, useState, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ChevronLeft, Coins, Check, ShieldCheck } from 'lucide-preact';
import { regularProduct } from '../../src/hub/shelf';
import type { Preset } from '../../src/hub/presets';
import type { Recording } from '../../src/hub/state';
import type { Cell, ProductHistory } from '../../src/hub/shelf';
import type { Moment } from '../../src/hub/state';
import { stamp } from '../../src/hub/bookmarks';
import { Finder, type Choice } from './finder';
import './shelf.css';

type Props = {
  market: Recording['market'];
  cycle: Recording['cycle'];
  preset?: Preset;
  savedFirst: boolean;
  catalog: ProductHistory[];
  steps: Moment[];
  reserve: number;
  initial?: string;
  icon: (cell: Cell) => ComponentChildren;
  close: () => void;
  jump: (at: number, slot: number) => void;
};
export function Shelf({
  catalog,
  steps,
  reserve,
  initial,
  icon,
  close,
  jump,
  market,
  cycle,
  preset,
  savedFirst,
}: Props) {
  const [key, choose] = useState(initial);
  const [query, remember] = useState('');
  const [kept, toggle] = useState(savedFirst && !!preset?.keep.length);
  const saved = new Set(
    catalog.filter((g) => {
      const id = market && cycle && regularProduct(g.cell, market, cycle);
      return id && preset?.keep.includes(id);
    }),
  );
  const [budget, filter] = useState(false);
  const group = catalog.find((g) => g.key === key);
  const header = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    header.current?.parentElement?.querySelector<HTMLInputElement>('.finder-field input')?.focus();
  }, [key, kept, budget]);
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
    : catalog
        .filter((g) => !kept || saved.has(g))
        .map((g) => ({
          id: encodeURIComponent(g.key),
          label: g.cell.n,
          keywords: g.cell.kind === 'char' ? '干员' : '道具 装备',
          icon: icon(g.cell),
          hint: (
            <b class="shelf-count">
              {saved.has(g) && <ShieldCheck aria-label="已保留" />}
              {g.hits.length} 次
            </b>
          ),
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
        {!group && !!preset?.keep.length && (
          <button class="shelf-kept" title={preset.name} aria-pressed={kept} onClick={() => toggle(!kept)}>
            {kept && <Check />}只看保留 · {saved.size}
          </button>
        )}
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
        initialQuery={group ? '' : query}
        onQuery={group ? undefined : remember}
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
