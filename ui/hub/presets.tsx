import { useState, useLayoutEffect, useRef } from 'preact/hooks';
import { Plus, Copy, Pencil, Trash2, Check, X } from 'lucide-preact';
import { limit, type Book, type Action } from '../../src/hub/presets';
import './presets.css';

type Mode = 'create' | 'copy' | 'rename' | 'remove';
const labels = { create: '新建', copy: '复制', rename: '重命名', remove: '删除' };
export function Presets({ book, change }: { book: Book; change: (action: Action) => string }) {
  const current = book.entries[book.active];
  const [mode, edit] = useState<Mode>();
  const [name, write] = useState('');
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
    fail('');
    write(next === 'rename' ? current.name : next === 'copy' ? current.name.slice(0, 20) + ' 副本' : '');
    if (!next) requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  if (mode)
    return (
      <form
        class="preset-form"
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          const reason = change(mode === 'remove' ? { kind: mode } : { kind: mode, name });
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
