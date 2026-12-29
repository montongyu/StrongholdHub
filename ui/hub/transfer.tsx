import { useLayoutEffect, useState, useRef, useMemo } from 'preact/hooks';
import { Check, Copy, X } from 'lucide-preact';
import { decodePreset, encodePreset, transferCatalog } from '../../src/hub/transfer';
import type { Book, Action } from '../../src/hub/presets';
import { limit } from '../../src/hub/presets';
import type { Market } from '../../src/hub/market-catalog';
import type { CycleCatalog } from '../../src/hub/cycle-catalog';
import './transfer.css';

type Props = {
  book: Book;
  market: Market;
  cycle: CycleCatalog;
  close: () => void;
  change: (a: Action) => string;
};
export function Transfer({ book, market, cycle, close, change }: Props) {
  const current = book.entries[book.active];
  const [incoming, switchTo] = useState(false);
  const [draft, type] = useState('');
  const [rename, write] = useState<string>();
  const [error, warn] = useState('');
  const [copied, done] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const checked = useMemo(() => {
    try {
      const db = transferCatalog(market, cycle);
      const value = incoming ? draft : encodePreset(current, db);
      return { value, preview: value.trim() ? decodePreset(value, db) : undefined, error: '' };
    } catch (e) {
      return { value: incoming ? draft : '', error: e instanceof Error ? e.message : '方案无法读取' };
    }
  }, [market, cycle, current, incoming, draft]);
  const preview = checked.preview;
  const name = rename ?? preview?.name ?? '';
  const full = book.entries.length >= limit;
  const note = error || checked.error || (full && incoming ? '已达 ' + limit + ' 套上限' : '');
  useLayoutEffect(() => {
    field.current?.focus();
    if (!incoming) field.current?.select();
  }, [incoming]);
  async function copy() {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(checked.value);
      done(true);
      warn('');
    } catch {
      done(false);
      field.current?.select();
      warn('请按 Ctrl+C 复制选中的方案');
    }
  }
  function save() {
    if (!preview || !name.trim() || full) return;
    const reason = change({ kind: 'create', name, keep: preview.keep });
    if (reason) warn(reason);
    else close();
  }
  return (
    <div
      class="preset-transfer"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <div class="transfer-top">
        <div class="segments" role="group" aria-label="方案文本">
          {['导出', '导入'].map((label, i) => (
            <button
              aria-pressed={incoming === (i === 1)}
              onClick={() => {
                switchTo(i === 1);
                warn('');
                done(false);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button aria-label="关闭方案文本" onClick={close}>
          <X />
        </button>
      </div>
      <textarea
        ref={field}
        data-scroll-pane
        aria-label={incoming ? '粘贴保留方案' : '保留方案文本'}
        rows={5}
        spellcheck={false}
        readOnly={!incoming}
        placeholder={incoming ? '在这里粘贴方案' : ''}
        value={checked.value}
        onInput={(e) => {
          if (incoming) {
            type(e.currentTarget.value);
            write(undefined);
            warn('');
          }
        }}
      />
      {incoming && preview && (
        <input
          aria-label="导入后的方案名"
          maxLength={24}
          value={name}
          onInput={(e) => {
            write(e.currentTarget.value);
            warn('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              save();
            }
          }}
        />
      )}
      {preview && preview.missing.length > 0 && (
        <details class="transfer-missing">
          <summary>本局未入池 · {preview.missing.length} 名</summary>
          <div>{preview.missing.join('、')}</div>
        </details>
      )}
      {note && <div role="alert">{note}</div>}
      <div class="transfer-actions">
        <span role="status">{preview && '共 ' + preview.keep.length + ' 项'}</span>
        {incoming ? (
          <button class="primary" disabled={!preview || !name.trim() || full} onClick={save}>
            存为新方案
          </button>
        ) : (
          <button class="primary" disabled={!preview} onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? '已复制' : '复制文本'}
          </button>
        )}
      </div>
    </div>
  );
}
