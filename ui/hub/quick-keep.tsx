import { useState } from 'preact/hooks';
import { Plus, ShieldCheck, ArrowUpRight } from 'lucide-preact';
import type { Position } from '../../src/hub/state';
import type { Market } from '../../src/hub/market-catalog';
import type { CycleCatalog } from '../../src/hub/cycle-catalog';
import { regularProduct } from '../../src/hub/shelf';
import { useBook } from './keep';
import './quick-keep.css';

type Props = { cell: Position['shop'][number]; market: Market; cycle: CycleCatalog; plan: () => void };
export function QuickKeep({ cell, market, cycle, plan }: Props) {
  const { active, apply } = useBook(market.version);
  const [error, warn] = useState('');
  const key = regularProduct(cell, market, cycle);
  if (!key) return null;
  if (!active)
    return (
      <div role="alert" class="quick-error">
        保留名单无法读取，原数据已保留。
      </div>
    );
  const saved = active.keep.includes(key);
  return (
    <div class="quick-keep">
      <button
        class="quick-plan"
        aria-label={'倒转预览 · ' + cell.n + ' · ' + active.name}
        title={'在倒转预览中查看' + cell.n}
        onClick={plan}
      >
        <b>{cell.n}</b>
        <span>{active.name}</span>
        <ArrowUpRight />
      </button>
      <button
        class="quick-save"
        aria-pressed={saved}
        aria-label={(saved ? '从保留名单移除' : '加入保留名单') + cell.n}
        onClick={() => {
          const result = apply({ kind: 'toggle', key });
          warn(typeof result === 'string' ? result : '');
        }}
      >
        {saved ? (
          <>
            <ShieldCheck />
            已保留
          </>
        ) : (
          <>
            <Plus />
            加入保留
          </>
        )}
      </button>
      {error && (
        <div role="alert" class="quick-error">
          {error}
        </div>
      )}
    </div>
  );
}
