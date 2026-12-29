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
  const key = regularProduct(cell, market, cycle);
  if (!key) return null;
  return (
    <div class="quick-keep">
      <KeepAction version={market.version} product={key} name={cell.n} plan={plan} />
    </div>
  );
}
export function KeepAction({
  version,
  product,
  name,
  plan,
}: {
  version: string;
  product: string;
  name: string;
  plan?: () => void;
}) {
  const { active, apply } = useBook(version);
  const [error, warn] = useState('');
  if (!active)
    return (
      <div role="alert" class="quick-error">
        保留名单无法读取，原数据已保留。
      </div>
    );
  const saved = active.keep.includes(product);
  return (
    <>
      {plan && (
        <button
          class="quick-plan"
          aria-label={'倒转预览 · ' + name + ' · ' + active.name}
          title={'在倒转预览中查看' + name}
          onClick={plan}
        >
          <b>{name}</b>
          <span>{active.name}</span>
          <ArrowUpRight />
        </button>
      )}
      <button
        class="quick-save"
        aria-pressed={saved}
        title={active.name}
        aria-label={(saved ? '从保留名单移除' : '加入保留名单') + name + ' · ' + active.name}
        onClick={() => {
          const result = apply({ kind: 'toggle', key: product });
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
    </>
  );
}
