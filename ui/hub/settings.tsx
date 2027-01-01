import { useState } from 'preact/hooks';
import {
  Check,
  ChevronRight,
  ArrowUpRight,
  Minus,
  Plus,
  RotateCcw,
  Search,
  X,
  Undo2,
  RefreshCw,
} from 'lucide-preact';
import { modes, targets, type Options } from '../../src/hub/advice.mjs';
import { standard, type Look } from '../../src/hub/palette';
import { preview } from '../../src/hub/version';
import { pages } from './pages';
import { browseRow, useRail } from './motion';
import { PaletteEditor, sameLook } from './palette';

type Strategy = Omit<Options, 'locks'>;
type General = { theme: string; dense: boolean; calm: boolean; autoListen: boolean; strategy: Strategy };
type Props = {
  initial: '通用' | '调色盘';
  general: General;
  apply: (next: Partial<General>) => void;
  defaults: Strategy;
  appearance: { look: Look; change: (l: Look) => void };
  visit: (index: number) => void;
  done: () => void;
  toolKey: (index: number) => string;
  status: string;
  checking: boolean;
  check: () => void;
  releases: () => void;
};
const tabs = ['通用', '调色盘', '操作', '快捷键', '关于'] as const;
const themes = [
  ['system', '跟随系统'],
  ['light', '浅色'],
  ['dark', '深色'],
] as const;
const links = [
  [13, '自动倒转', '倒转策略与装备'],
  [12, 'AI 代打', '模型与窗口校准'],
  [11, '倒转预览', '保留名单'],
  [10, '助战档案', '干员库与助战池'],
] as const;

function Toggle({
  name,
  value,
  flip,
  startup = false,
}: {
  name: string;
  value: boolean;
  flip: () => void;
  startup?: boolean;
}) {
  return (
    <label class="option-row">
      {name}
      <button
        type="button"
        class={'pref-switch' + (startup ? ' listen-switch' : '')}
        role="switch"
        aria-label={name}
        aria-checked={value}
        onClick={flip}
      >
        <span />
      </button>
    </label>
  );
}
function GeneralPage({ general: g, apply }: Pick<Props, 'general' | 'apply'>) {
  const { strategy: s } = g;
  function strategy(value: Partial<Strategy>) {
    apply({ strategy: { ...s, ...value } });
  }
  function money(x: number) {
    strategy({ reserve: Math.min(99, Math.max(0, Math.floor(x) || 0)) });
  }
  return (
    <div class="general-page">
      <div class="theme-modes" role="group" aria-label="外观" onKeyDown={browseRow}>
        {themes.map(([mode, name]) => (
          <button
            key={mode}
            aria-pressed={g.theme === mode}
            data-mode={mode}
            onClick={() => apply({ theme: mode })}
          >
            <span class="mode-art" aria-hidden="true">
              {['light', 'dark'].map((t) => (
                <span class={'mode-' + t}>
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              ))}
            </span>
            <span>
              {name}
              {g.theme === mode && <Check />}
            </span>
          </button>
        ))}
      </div>
      <div class="pref-columns">
        <section class="pref-group">
          <h3>界面与启动</h3>
          <Toggle name="紧凑布局" value={g.dense} flip={() => apply({ dense: !g.dense })} />
          <Toggle name="减少动效" value={g.calm} flip={() => apply({ calm: !g.calm })} />
          <Toggle
            name="启动时自动监听"
            startup
            value={g.autoListen}
            flip={() => apply({ autoListen: !g.autoListen })}
          />
          <p>下次启动生效，回放保存在本机。</p>
        </section>
        <section class="pref-group">
          <h3>阵容与商店</h3>
          <label class="option-row">
            推荐偏好
            <select value={s.mode} onChange={(e) => strategy({ mode: e.currentTarget.value })}>
              {modes.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label class="option-row">
            目标盟约
            <select value={s.target} onChange={(e) => strategy({ target: e.currentTarget.value })}>
              <option value="">不限</option>
              {targets.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <div class="option-row">
            保留金币
            <div class="coin-step">
              <button aria-label="减少保留金币" disabled={!s.reserve} onClick={() => money(s.reserve - 1)}>
                <Minus />
              </button>
              <input
                type="number"
                aria-label="保留金币"
                min="0"
                max="99"
                value={s.reserve}
                onChange={(e) => {
                  const n = Math.min(99, Math.max(0, Math.floor(+e.currentTarget.value) || 0));
                  e.currentTarget.value = String(n);
                  money(n);
                }}
              />
              <button
                aria-label="增加保留金币"
                disabled={s.reserve >= 99}
                onClick={() => money(s.reserve + 1)}
              >
                <Plus />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function ShortcutPage({ toolKey }: { toolKey: Props['toolKey'] }) {
  const [query, type] = useState('');
  const lists = [
    {
      title: '常用操作',
      items: [
        ['停止自动操作', 'F9'],
        ['快捷查找', 'Ctrl K'],
        ['头像详情', 'Shift F10'],
        ['切换导航', 'Ctrl B'],
        ['设置', 'Ctrl ,'],
        ['放大', 'Ctrl +'],
        ['缩小', 'Ctrl -'],
        ['实际大小', 'Ctrl 0'],
      ],
    },
    { title: '切换工具', items: pages.map(([name], i) => [name, 'Ctrl ' + toolKey(i)]) },
  ];
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/^ctrl\+(?=.)/, 'ctrl');
  const groups = lists
    .map((g) => ({
      ...g,
      items: g.items.filter(
        ([n, k]) => normalize(n).includes(normalize(query)) || normalize(k).includes(normalize(query)),
      ),
    }))
    .filter((g) => g.items.length);
  return (
    <div class="shortcut-page">
      <div class="shortcut-search">
        <Search />
        <input
          type="text"
          aria-label="搜索快捷键"
          placeholder="搜索功能或按键"
          value={query}
          onInput={(e) => type(e.currentTarget.value)}
        />
        {query && (
          <button
            aria-label="清空搜索"
            onClick={(e) => {
              type('');
              e.currentTarget.parentElement?.querySelector('input')?.focus();
            }}
          >
            <X />
          </button>
        )}
      </div>
      <div class="shortcut-results" data-scroll-pane>
        {groups.map(({ title, items }) => (
          <section key={title} class="pref-group">
            <h3>{title}</h3>
            <div class="key-list">
              {items.map(([name, shortcut]) => (
                <div key={name}>
                  <span>{name}</span>
                  <span>
                    {shortcut.split(' ').map((part) => (
                      <kbd>{part}</kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
        {!groups.length && <p role="status">没有匹配的快捷键</p>}
      </div>
    </div>
  );
}

export function SettingsView(props: Props) {
  const {
    general,
    apply,
    appearance: { look, change },
  } = props;
  const [tab, choose] = useState<(typeof tabs)[number]>(props.initial);
  const [initialLook] = useState(look);
  const [initialGeneral] = useState(general);
  const rail = useRail<HTMLDivElement>(tabs.indexOf(tab));
  const changed = JSON.stringify(general) !== JSON.stringify(initialGeneral);
  return (
    <>
      <div class="settings-nav" role="group" aria-label="设置分类" ref={rail} onKeyDown={browseRow}>
        {tabs.map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => choose(name)}>
            {name}
          </button>
        ))}
      </div>
      <div key={tab} class="pref-content" data-scroll-pane>
        {tab === '通用' && <GeneralPage general={general} apply={apply} />}
        {tab === '调色盘' && <PaletteEditor look={look} change={change} />}
        {tab === '操作' && (
          <div class="settings-links tool-links">
            {links.map(([id, name, detail]) => {
              const Icon = pages[id][1];
              return (
                <button key={id} onClick={() => props.visit(id)}>
                  <Icon />
                  <span>
                    <b>{name}</b>
                    {detail}
                  </span>
                  <ChevronRight />
                </button>
              );
            })}
            <p>
              进入工具后单独启动。按 <kbd>F9</kbd> 停止当前自动操作。
            </p>
          </div>
        )}
        {tab === '快捷键' && <ShortcutPage toolKey={props.toolKey} />}
        {tab === '关于' && (
          <div class="settings-links about-view">
            <div class="release-info">
              <h3>卫戍终端</h3>
              <span>预览版 {preview} · Windows x64</span>
              <button disabled={props.checking} onClick={props.check}>
                <RefreshCw />
                检查更新
              </button>
              <strong role="status">{props.status}</strong>
            </div>
            <div class="pref-group">
              <h3>组件</h3>
              {['倒转助手', 'AI 作战台', '实时引擎'].map((name, i) => (
                <div class="option-row" key={name}>
                  {name}
                  <span>{['2.1.8', '5 个版本', 'Live 0.4.1'][i]}</span>
                </div>
              ))}
              <button class="release-link" onClick={props.releases}>
                在 GitHub 查看发布记录 <ArrowUpRight />
              </button>
            </div>
          </div>
        )}
      </div>
      <div class="actions">
        {tab === '通用' && (
          <>
            <button
              onClick={() =>
                apply({
                  theme: 'system',
                  dense: false,
                  calm: false,
                  autoListen: true,
                  strategy: props.defaults,
                })
              }
            >
              <RotateCcw />
              恢复默认
            </button>
            <button
              disabled={!changed}
              onClick={() => apply(initialGeneral)}
              title="恢复打开设置时的通用配置"
            >
              <Undo2 />
              撤销修改
            </button>
          </>
        )}
        {tab === '调色盘' && (
          <>
            <button class="palette-reset" onClick={() => change({ ...standard })}>
              <RotateCcw />
              恢复默认
            </button>
            <button
              disabled={sameLook(look, initialLook)}
              onClick={() => change(initialLook)}
              title="恢复打开设置时的配色和样式"
            >
              <Undo2 />
              撤销修改
            </button>
          </>
        )}
        <button class="primary" onClick={props.done}>
          完成
        </button>
      </div>
    </>
  );
}
