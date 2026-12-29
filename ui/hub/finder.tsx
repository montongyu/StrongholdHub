import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useState, useRef } from 'preact/hooks';
import { Search, Check, ChevronDown, X } from 'lucide-preact';

export type Choice = {
  id: string;
  label: string;
  keywords?: string;
  icon?: ComponentChildren;
  hint?: ComponentChildren;
  searchOnly?: boolean;
  run: () => void;
};
const clean = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s/g, '');

export function Finder({
  items,
  selected,
  placeholder,
  close,
  back,
  initialQuery = '',
  initialCursor,
  onQuery,
}: {
  items: Choice[];
  selected?: string;
  placeholder: string;
  close: () => void;
  back?: () => void;
  initialQuery?: string;
  initialCursor?: string;
  onQuery?: (s: string) => void;
}) {
  const uid = useId(),
    list = useRef<HTMLDivElement>(null);
  const [query, search] = useState(initialQuery);
  const [cursor, move] = useState(initialCursor ?? selected);
  const term = clean(query);
  const rows = term
    ? items
        .filter((item) => clean(item.label + ' ' + (item.keywords ?? '')).includes(term))
        .sort((a, b) => Number(clean(b.label) === term) - Number(clean(a.label) === term))
    : items.filter((item) => !item.searchOnly);
  const index = Math.max(
    0,
    rows.findIndex((row) => row.id === cursor),
  );
  const active = rows[index];
  useLayoutEffect(() => {
    const box = list.current;
    const el = box?.children[index] as HTMLElement | undefined;
    if (!box || !el) return;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight;
  }, [index, term, active?.id]);
  return (
    <>
      <div class="finder-field">
        <Search />
        <input
          autofocus
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls={uid}
          aria-activedescendant={active ? uid + '-' + index : undefined}
          aria-label={placeholder}
          placeholder={placeholder}
          autocomplete="off"
          value={query}
          onInput={(e) => {
            search(e.currentTarget.value);
            onQuery?.(e.currentTarget.value);
            move(e.currentTarget.value.trim() ? undefined : (initialCursor ?? selected));
          }}
          onKeyDown={(e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Backspace' && !query && back && !e.repeat) {
              e.preventDefault();
              back();
              return;
            }
            const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
            if (!delta && e.key !== 'Enter') return;
            e.preventDefault();
            e.stopPropagation();
            if (!active) return;
            if (delta) move(rows[(index + delta + rows.length) % rows.length].id);
            else if (!e.repeat) active.run();
          }}
        />
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>
      <div id={uid} role="listbox" class="finder-list" aria-label={placeholder} ref={list} data-scroll-pane>
        {rows.map((row, i) => (
          <div
            key={row.id}
            id={uid + '-' + i}
            role="option"
            aria-selected={row.id === (selected ?? active?.id)}
            class={i === index ? 'current' : ''}
            onMouseMove={(e) => {
              if (e.movementX || e.movementY) move(row.id);
            }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => row.run()}
          >
            {row.icon}
            <span class="finder-name">{row.label}</span>
            {row.hint}
            {selected === row.id && <Check />}
          </div>
        ))}
      </div>
      {!active && (
        <div role="status" class="no-match">
          没有匹配结果
        </div>
      )}
    </>
  );
}

// Use the browser top layer so nested scrollers and transformed pages never clip the list.
export function Picker({ label, value, items }: { label: string; value: string; items: Choice[] }) {
  const uid = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  function close() {
    pop.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) return;
    const el = pop.current!,
      button = trigger.current!;
    const place = () => {
      const r = button.getBoundingClientRect();
      const below = innerHeight - r.bottom - 16,
        above = r.top - 16;
      const up = above > below && below < 360;
      const w = Math.min(innerWidth - 24, Math.max(304, r.width));
      const h = Math.min(351, Math.max(140, up ? above : below));
      Object.assign(el.style, {
        width: w + 'px',
        maxHeight: h + 'px',
        left: Math.max(12, Math.min(r.right - w, innerWidth - w - 12)) + 'px',
        top: up ? 'auto' : Math.max(6, Math.min(innerHeight - h - 6, r.bottom + 6)) + 'px',
        bottom: up ? Math.max(6, Math.min(innerHeight - h - 6, innerHeight - r.top + 6)) + 'px' : 'auto',
      });
    };
    place();
    el.showPopover();
    el.querySelector('input')?.focus({ preventScroll: true });
    el.querySelector('.current')?.scrollIntoView({ block: 'center', behavior: 'instant' });
    const onScroll = (e: Event) => {
      if (!el.contains(e.target as Node)) el.hidePopover();
    };
    window.addEventListener('resize', place);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        class="pick-value"
        aria-haspopup="listbox"
        aria-label={label + '，' + items.find((x) => x.id === value)?.label}
        aria-expanded={open}
        aria-controls={uid}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span>{items.find((x) => x.id === value)?.label}</span>
        <ChevronDown />
      </button>
      <div
        id={uid}
        ref={pop}
        popover="auto"
        class="pick-pop"
        onFocusOut={(e) => {
          if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget))
            e.currentTarget.hidePopover();
        }}
        onToggle={(e) => setOpen(e.currentTarget.matches(':popover-open'))}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      >
        {open && (
          <Finder
            placeholder={'搜索' + label}
            close={close}
            selected={value}
            items={items.map((item) => ({
              ...item,
              run: () => {
                close();
                if (item.id !== value) item.run();
              },
            }))}
          />
        )}
      </div>
    </>
  );
}
