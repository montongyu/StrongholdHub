import { useState, useLayoutEffect, useRef } from 'preact/hooks';
import { Plus, Copy, Pencil, Trash2, Check, X, ArrowLeftRight } from 'lucide-preact';
import { Transfer } from './transfer';
import type { Market } from '../../src/hub/market-catalog';
import type { CycleCatalog } from '../../src/hub/cycle-catalog';
import { limit, type Book, type Action, type SeedItem } from '../../src/hub/presets';
import type { ComponentChildren } from 'preact';
import './presets.css';

type Mode = 'create' | 'copy' | 'rename' | 'remove' | 'transfer';
const labels = { create: '新建', copy: '复制', rename: '重命名', remove: '删除' };
type Seed = { round: number; items: SeedItem[] };
export function Presets({
  book,
  change,
  snapshot,
  icon,
  market,
  cycle,
}: {
  market: Market;
  cycle: CycleCatalog;
  book: Book;
  change: (action: Action) => string;
  snapshot: () => Seed;
  icon: (item: SeedItem) => ComponentChildren;
}) {
  const current = book.entries[book.active];
  const [mode, edit] = useState<Mode>();
  const [name, write] = useState('');
  const [seed, freeze] = useState<Seed>();
  const [keys, choose] = useState<string[]>([]);
  function toggle(group: string[]) {
    choose((old) =>
      group.every((k) => old.includes(k))
        ? old.filter((k) => !group.includes(k))
        : [...new Set([...old, ...group])],
    );
  }
  const [error, fail] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLSelectElement>(null);
  const busy = book.entries.length >= limit;
  useLayoutEffect(() => {
    if (!mode) return;
    const input = form.current?.querySelector('input');
    if (input) {
      input.focus();
      input.select();
    } else form.current?.querySelector<HTMLButtonElement>('button[type=button]')?.focus();
  }, [mode]);
  function start(next?: Mode) {
    edit(next);
    freeze(next === 'create' ? snapshot() : undefined);
    choose([]);
    fail('');
    write(next === 'rename' ? current.name : next === 'copy' ? current.name.slice(0, 20) + ' 副本' : '');
    if (!next) requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  if (mode === 'transfer')
    return <Transfer book={book} market={market} cycle={cycle} close={() => start()} change={change} />;
  if (mode)
    return (
      <form
        class="preset-form"
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          const reason = change(
            mode === 'remove'
              ? { kind: mode }
              : mode === 'create'
                ? { kind: mode, name, keep: keys }
                : { kind: mode, name },
          );
          if (reason) fail(reason);
          else start();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            start();
          }
        }}
      >
        {mode === 'remove' ? (
          <span>
            删除「{current.name}」和其中的 {current.keep.length} 项？
          </span>
        ) : (
          <input
            maxLength={24}
            aria-label={labels[mode] + '方案名称'}
            value={name}
            placeholder={labels[mode] + '方案名称'}
            onInput={(e) => {
              write(e.currentTarget.value);
              fail('');
            }}
          />
        )}
        <button type="button" aria-label="取消编辑" onClick={() => start()}>
          <X />
        </button>
        <button
          type="submit"
          class={mode === 'remove' ? 'danger' : 'primary'}
          disabled={mode !== 'remove' && !name.trim()}
          aria-label={'确认' + labels[mode]}
        >
          {mode === 'remove' ? '删除' : <Check />}
        </button>
        {error && <div role="alert">{error}</div>}
        {seed && seed.items.length > 0 && (
          <details class="preset-seed">
            <summary>
              取自第 {seed.round} 回合 {keys.length > 0 && <b>已选 {keys.length}</b>}
            </summary>
            <div class="seed-groups">
              {(['场上', '备战', '道具'] as const).map((group) => {
                const list = seed.items.filter((o) => o.group === group).map((o) => o.key);
                if (!list.length) return null;
                const checked = list.every((k) => keys.includes(k));
                return (
                  <button type="button" aria-pressed={checked} onClick={() => toggle(list)}>
                    {checked && <Check />}
                    {group} {list.length}
                  </button>
                );
              })}
            </div>
            <div class="seed-items" data-scroll-pane>
              {seed.items.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  aria-label={o.group + ' ' + o.name}
                  title={o.group + ' · ' + o.name}
                  aria-pressed={keys.includes(o.key)}
                  onClick={() => toggle([o.key])}
                >
                  {icon(o)}
                  <span>{o.name}</span>
                  {keys.includes(o.key) && <Check />}
                </button>
              ))}
            </div>
          </details>
        )}
      </form>
    );
  return (
    <div class="preset-tools">
      <select
        aria-label="保留方案"
        ref={trigger}
        value={book.active}
        title={current.name}
        onChange={(e) => {
          const reason = change({ kind: 'switch', index: +e.currentTarget.value });
          if (reason) e.currentTarget.value = String(book.active);
          fail(reason);
        }}
      >
        {book.entries.map((entry, i) => (
          <option key={entry.name} value={i}>
            {entry.name}
          </option>
        ))}
      </select>
      <button
        class="preset-exchange"
        type="button"
        aria-label="导入或导出保留方案"
        title="导入或导出保留方案"
        onClick={() => start('transfer')}
      >
        <ArrowLeftRight />
      </button>
      {(
        [
          ['create', Plus],
          ['copy', Copy],
          ['rename', Pencil],
          ['remove', Trash2],
        ] as const
      ).map(([action, Icon]) => (
        <button
          key={action}
          type="button"
          aria-label={labels[action] + '保留方案'}
          title={labels[action] + '保留方案'}
          disabled={action === 'remove' ? book.entries.length === 1 : action === 'rename' ? false : busy}
          onClick={() => start(action)}
        >
          <Icon />
        </button>
      ))}
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
