import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Check, Palette, Plus, Pencil, X, Undo2, Moon, Sun } from 'lucide-preact';
import {
  frameColors,
  luminance,
  hexColor,
  standard,
  swatches,
  validLook,
  type Look,
} from '../../src/hub/palette';
import { browseRow } from './motion';
const key = 'hub.look.v1';
const savedKey = key + '.saved';
function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}
type SavedLook = Look & { name?: string };
function savedLooks(): SavedLook[] {
  const list = read(savedKey);
  return Array.isArray(list)
    ? list
        .filter(validLook)
        .slice(0, 8)
        .map((l: SavedLook) => ({
          color: l.color.toLowerCase(),
          radius: l.radius,
          size: l.size,
          opacity: l.opacity,
          name: typeof l.name === 'string' ? l.name.trim().slice(0, 16) : undefined,
        }))
    : [];
}
let active = standard;
export function syncFrame(frame: HTMLIFrameElement) {
  if (!frame.matches('.original-frame,.cycle-workspace')) return;
  const url = new URL(frame.src);
  if (url.protocol !== 'hub-cycle:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) return;
  frame.contentWindow?.postMessage(
    {
      type: 'hub-palette',
      ...frameColors(active),
      compact: document.documentElement.hasAttribute('data-compact'),
      calm: document.documentElement.hasAttribute('data-calm'),
    },
    url.protocol === 'hub-cycle:' ? frame.src : url.origin,
  );
}
export function useLook() {
  const [look, change] = useState<Look>(() => {
    const value = read(key);
    return validLook(value) ? value : standard;
  });
  useLayoutEffect(() => {
    active = look;
    const { light, dark, solid } = frameColors(look);
    const style = document.documentElement.style;
    for (const [name, value] of Object.entries({
      '--tone-day': light,
      '--tone-night': dark,
      '--tone-button': solid,
      '--seed': look.color,
      '--curve': look.radius + 'px',
      '--glass-alpha': look.opacity + '%',
      '--base-size': look.size + 'px',
    }))
      style.setProperty(name, value);
    document.querySelectorAll<HTMLIFrameElement>('iframe').forEach(syncFrame);
    window.hub.palette(look);
    localStorage.setItem(key, JSON.stringify(look));
  }, [look]);
  return { look, change };
}

export function sameLook(a: Look, b: Look) {
  return a.color === b.color && a.radius === b.radius && a.size === b.size && a.opacity === b.opacity;
}

function Preview() {
  return (
    <div class="tone-preview" role="img" aria-label="同一张干员卡片在浅色与深色下的预览">
      {(['light', 'dark'] as const).map((mode) => (
        <div key={mode} class={'sample-' + mode}>
          <span class="tone-mode">
            {mode === 'light' ? <Sun /> : <Moon />}
            {mode === 'light' ? '浅色' : '深色'}
          </span>
          <div class="tone-unit">
            <img src="../../../assets/operator-avatars/char_2015_dusk.png" alt="" />
            <b>夕</b>
            <span>
              <Check />
              已保留
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Rename({
  name,
  save,
  cancel,
}: {
  name: string;
  save: (newName: string) => void;
  cancel: () => void;
}) {
  const [value, set] = useState(name);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    field.current?.select();
  }, []);
  return (
    <form
      class="theme-rename"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) save(value.trim());
      }}
    >
      <input
        aria-label="主题名称"
        ref={field}
        maxLength={16}
        value={value}
        onInput={(e) => set(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.isComposing) {
            e.preventDefault();
            cancel();
          }
        }}
      />
      <button type="submit" aria-label="保存名称" disabled={!value.trim()}>
        <Check />
      </button>
      <button type="button" aria-label="取消重命名" onClick={cancel}>
        <X />
      </button>
    </form>
  );
}

export function PaletteEditor({ look, change }: { look: Look; change: (l: Look) => void }) {
  const [hex, edit] = useState(look.color.toUpperCase());
  const [saved, setSaved] = useState(savedLooks);
  const [beforeDelete, remember] = useState<SavedLook[]>();
  const [renaming, rename] = useState<SavedLook>();
  const [error, warn] = useState('');
  const label = swatches.find(([, v]) => v === look.color)?.[0] || '自定义';
  useLayoutEffect(() => edit(look.color.toUpperCase()), [look.color]);
  function store(list: SavedLook[], undo?: SavedLook[]) {
    try {
      localStorage.setItem(savedKey, JSON.stringify(list));
      setSaved(list);
      remember(undo);
      rename(undefined);
      warn('');
    } catch {
      warn('保存失败，请检查可用空间。');
    }
  }
  const selected = (l: Look) => sameLook(look, l);
  const invalid = !hexColor.test(hex);
  const sliderData = [
    ['size', '字体大小', 14, 20, 'px'],
    ['radius', '圆角', 4, 24, 'px'],
    ['opacity', '玻璃不透明度', 70, 100, '%'],
  ] as const;
  return (
    <div class="color-editor">
      <div class="paint-controls">
        <section class="pref-group">
          <div class="chip-header">
            <h3>强调色</h3>
            <span>{label}</span>
          </div>
          <div class="colors" role="group" aria-label="强调色" onKeyDown={browseRow}>
            {swatches.map(([name, color]) => (
              <button
                key={name}
                aria-label={name}
                title={name}
                aria-pressed={color === look.color}
                style={{ '--chip': color, color: luminance(color) > 0.18 ? '#111' : '#fff' }}
                onClick={() => change({ ...look, color })}
              >
                {color === look.color && <Check />}
              </button>
            ))}
          </div>
          <div class="hex-row">
            <span class="custom-color">
              <Palette />
              自定义
              <input
                type="color"
                aria-label="自定义强调色"
                value={look.color}
                onInput={(e) => change({ ...look, color: e.currentTarget.value })}
              />
            </span>
            <span class="hex-field">
              <i style={{ background: look.color }} />
              <input
                type="text"
                aria-label="HEX 色值"
                title="六位 HEX 色值"
                spellcheck={false}
                maxLength={7}
                aria-invalid={invalid}
                value={hex}
                onInput={(e) => {
                  const value = e.currentTarget.value.trim();
                  const next = value.startsWith('#') ? value : '#' + value;
                  edit(next.toUpperCase());
                  if (hexColor.test(next)) change({ ...look, color: next.toLowerCase() });
                }}
                onBlur={() => edit(look.color.toUpperCase())}
              />
            </span>
          </div>
          {invalid && (
            <span class="hex-error" role="status">
              请输入六位色值，如 #007AFF
            </span>
          )}
        </section>
        <section class="pref-group style-controls" aria-label="样式">
          {sliderData.map(([id, name, min, max, unit]) => (
            <div class="color-slider" key={id}>
              <span>{name}</span>
              <output>
                {look[id]} {unit}
              </output>
              <input
                type="range"
                style={{ '--progress': ((look[id] - min) * 100) / (max - min) + '%' }}
                min={min}
                max={max}
                value={look[id]}
                aria-label={name}
                aria-valuetext={look[id] + unit}
                onInput={(e) => change({ ...look, [id]: e.currentTarget.valueAsNumber })}
              />
            </div>
          ))}
        </section>
      </div>
      <div class="paint-preview">
        <Preview />
        <section class="pref-group collection">
          <div class="color-heading">
            <h3>我的主题</h3>
            <button
              disabled={saved.length >= 8 || saved.some(selected)}
              onClick={() => store([...saved, look])}
            >
              {saved.some(selected) ? (
                <>
                  <Check />
                  已保存
                </>
              ) : saved.length === 8 ? (
                '已存满 8 套'
              ) : (
                <>
                  <Plus />
                  保存当前
                </>
              )}
            </button>
          </div>
          {beforeDelete && (
            <button class="undo-theme" onClick={() => store(beforeDelete)}>
              <Undo2 />
              撤销删除
            </button>
          )}
          {error && <p role="alert">{error}</p>}
          {!saved.length && !beforeDelete && <p>保存后可一键切换整套配色和样式。</p>}
          <div class="my-looks" data-scroll-pane>
            {saved.map((l, i) => {
              const name =
                l.name || swatches.find(([, color]) => color === l.color)?.[0] || l.color.toUpperCase();
              if (renaming === l)
                return (
                  <Rename
                    key={i}
                    name={name}
                    save={(next) => store(saved.map((item) => (item === l ? { ...l, name: next } : item)))}
                    cancel={() => rename(undefined)}
                  />
                );
              const title =
                name + ' · ' + l.size + ' px 字号 · ' + l.radius + ' px 圆角 · ' + l.opacity + '% 不透明度';
              return (
                <div key={[l.color, l.size, l.radius, l.opacity].join('/')}>
                  <button
                    title={title}
                    aria-label={'应用主题 ' + (i + 1) + ' ' + title}
                    aria-pressed={selected(l)}
                    onClick={() =>
                      change({ color: l.color, radius: l.radius, size: l.size, opacity: l.opacity })
                    }
                  >
                    <i style={{ background: l.color, borderRadius: l.radius / 2 + 'px' }} />
                    <span class="theme-name">{name}</span>
                    <span>{l.size} px</span>
                    {selected(l) && <Check />}
                  </button>
                  <button aria-label={'重命名主题 ' + (i + 1)} title="重命名" onClick={() => rename(l)}>
                    <Pencil />
                  </button>
                  <button
                    aria-label={'删除主题 ' + (i + 1)}
                    onClick={() =>
                      store(
                        saved.filter((_, j) => i !== j),
                        saved,
                      )
                    }
                  >
                    <X />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
