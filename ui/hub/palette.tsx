import { useLayoutEffect, useState } from "preact/hooks";
import { Check, Palette, Plus, X } from "lucide-preact";
import {
  frameColors,
  hexColor,
  standard,
  swatches,
  validLook,
  type Look,
} from "../../src/hub/palette";
const key = "hub.look.v1";
const savedKey = key + ".saved";
function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
function savedLooks(): Look[] {
  const list = read(savedKey);
  return Array.isArray(list) ? list.filter(validLook).slice(0, 8) : [];
}
let active = standard;
export function syncFrame(frame: HTMLIFrameElement) {
  if (!frame.matches(".original-frame,.cycle-workspace")) return;
  const url = new URL(frame.src);
  if (
    url.protocol !== "hub-cycle:" &&
    !(url.protocol === "http:" && url.hostname === "127.0.0.1")
  )
    return;
  frame.contentWindow?.postMessage(
    {
      type: "hub-palette", ...frameColors(active),
      compact: document.documentElement.hasAttribute("data-compact"),
      calm: document.documentElement.hasAttribute("data-calm"),
    },
    url.protocol === "hub-cycle:" ? frame.src : url.origin,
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
      "--tone-day": light,
      "--tone-night": dark,
      "--tone-button": solid,
      "--seed": look.color,
      "--curve": look.radius + "px",
      "--glass-alpha": look.opacity + "%",
      "--base-size": look.size + "px",
    }))
      style.setProperty(name, value);
    document.querySelectorAll<HTMLIFrameElement>("iframe").forEach(syncFrame);
    window.hub.palette(look);
    localStorage.setItem(key, JSON.stringify(look));
  }, [look]);
  return { look, change };
}
export function PaletteEditor({
  look,
  change,
}: {
  look: Look;
  change: (l: Look) => void;
}) {
  const [hex, edit] = useState(look.color.toUpperCase());
  const [saved, setSaved] = useState(savedLooks);
  const label = swatches.find(([, v]) => v === look.color)?.[0] || "自定义";
  const select = (l: Look) => {
    change(l);
    edit(l.color.toUpperCase());
  };
  function store(list: Look[]) {
    localStorage.setItem(savedKey, JSON.stringify(list));
    setSaved(list);
  }
  const selected = (l: Look) =>
    l.color === look.color &&
    l.radius === look.radius &&
    l.size === look.size &&
    l.opacity === look.opacity;
  const invalid = !hexColor.test(hex);
  return (
    <section class="color-editor">
      <div class="color-sample">
        <div>
          <b>卫戍终端</b>
          <span>第 8 回合</span>
        </div>
        <strong>预览换人</strong>
      </div>
      <div class="color-heading">
        <b>强调色</b>
        <span>{label}</span>
      </div>
      <div class="colors" role="group" aria-label="强调色">
        {swatches.map(([name, color]) => (
          <button
            key={name}
            aria-label={name}
            title={name}
            aria-pressed={color === look.color}
            style={{ "--chip": color }}
            onClick={() => select({ ...look, color })}
          >
            {color === look.color && <Check />}
          </button>
        ))}
        <div class="custom-color" title="取色器">
          <Palette />
          <input
            type="color"
            aria-label="自定义强调色"
            value={look.color}
            onInput={(e) => select({ ...look, color: e.currentTarget.value })}
          />
        </div>
      </div>
      <div class="hex-row">
        <span>{invalid ? "请输入六位色值" : "HEX 色值"}</span>
        <input
          type="text"
          aria-label="HEX 色值"
          spellcheck={false}
          maxLength={7}
          aria-invalid={invalid}
          value={hex}
          onInput={(e) => {
            const text = e.currentTarget.value.trim();
            const next = text.startsWith("#") ? text : "#" + text;
            edit(next.toUpperCase());
            if (hexColor.test(next))
              change({ ...look, color: next.toLowerCase() });
          }}
          onBlur={() => edit(look.color.toUpperCase())}
        />
      </div>
      {(
        [
          ["radius", "圆角", 4, 24, "px"],
          ["opacity", "玻璃不透明度", 70, 100, "%"],
          ["size", "字体大小", 14, 20, "px"],
        ] as const
      ).map(([id, name, min, max, unit]) => (
        <div class="color-slider" key={id}>
          <span>{name}</span>
          <input
            type="range"
            style={{
              "--progress": ((look[id] - min) * 100) / (max - min) + "%",
            }}
            min={min}
            max={max}
            value={look[id]}
            aria-label={name}
            onInput={(e) =>
              change({ ...look, [id]: e.currentTarget.valueAsNumber })
            }
          />
          <output>
            {look[id]}
            {unit}
          </output>
        </div>
      ))}
      <div class="color-heading">
        <b>我的主题</b>
        <button
          class="text"
          disabled={saved.length >= 8 || saved.some(selected)}
          onClick={() => store([...saved, look])}
        >
          <Plus />
          {saved.some(selected)
            ? "已保存"
            : saved.length === 8
              ? "已保存 8 套"
              : "保存当前"}
        </button>
      </div>
      <div class="my-looks">
        {saved.map((l, i) => (
          <div key={i}>
            <button
              title={l.color}
              aria-pressed={selected(l)}
              onClick={() => select(l)}
            >
              <i style={{ background: l.color }} />
              主题 {i + 1}
            </button>
            <button
              aria-label={"删除主题 " + (i + 1)}
              onClick={() => store(saved.filter((_, j) => j !== i))}
            >
              <X />
            </button>
          </div>
        ))}
      </div>
      <button class="text palette-reset" onClick={() => select(standard)}>
        恢复默认外观
      </button>
    </section>
  );
}
