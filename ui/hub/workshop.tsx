import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import {
  ArrowRight,
  ArrowUp,
  ClipboardCopy,
  Download,
  Redo2,
  RotateCw,
  Trash2,
  Undo2,
  X,
  Plus,
} from 'lucide-preact';
import type { Catalog, RecordItem } from './atlas';
import { Picker } from './finder';
import { Tier } from './tier';
import { KeepAction } from './quick-keep';
import { keepKey } from '../../src/hub/cycle';
import type { CycleCatalog } from '../../src/hub/cycle-catalog';
import type { Position } from '../../src/hub/state';
import {
  blank,
  convert,
  countBond,
  unreserved,
  decode,
  encode,
  move,
  resources,
  snapshot,
  validate,
  type Sketch,
  type Resources,
  type Piece,
} from './workshop-model';
import { Art, asset } from './workshop-art';
import { Equipment } from './equipment';

type Props = {
  db?: Catalog;
  version: string;
  error: boolean;
  page: number;
  v?: Position | null;
  cycle?: CycleCatalog | null;
  navigate: (id: number) => void;
  open: (id: string) => void;
};
export function Workshop(props: Props) {
  const r = useMemo(() => props.db && resources(props.db), [props.db]);
  const snap = useMemo(() => r && snapshot(r, props.v), [r, props.v]);
  if (!r || !snap)
    return (
      <p class="atlas-empty" role="status">
        {props.error ? '无法打开离线资料' : '正在载入…'}
      </p>
    );
  return <Studio {...props} r={r} snap={snap} />;
}
type Data = Props & { r: Resources; snap: ReturnType<typeof snapshot> };
type History = { past: Sketch[]; now: Sketch; future: Sketch[] };
function Studio(props: Data) {
  const { r, snap, version, page, navigate } = props;
  const key = 'hub.draft.1.' + version;
  const [note, say] = useState('');
  const [history, set] = useState<History>(() => {
    let now = blank();
    try {
      const raw = localStorage.getItem(key);
      if (raw) now = validate(r, JSON.parse(raw));
    } catch {}
    return { now, past: [], future: [] };
  });
  const { past, now, future } = history;
  function write(h: History, message = '') {
    set(h);
    try {
      localStorage.setItem(key, JSON.stringify(h.now));
      say(message);
    } catch {
      say('草稿无法写入本机，请复制分享码备份');
    }
  }
  function change(next: Sketch, message = '') {
    if (next !== now) write({ past: [...past.slice(-49), now], now: next, future: [] }, message);
  }
  const [gearTarget, target] = useState<Piece>();
  useLayoutEffect(() => {
    say('');
    if (page !== 16) target(undefined);
  }, [page]);
  const tools = {
    ...props,
    draft: now,
    change,
    say,
    compare: (p: Piece) => {
      target(p);
      navigate(16);
    },
  };
  return (
    <section class="workshop change-view" key={page}>
      <header class="wk-head">
        <h1>{page === 18 ? '阵容编辑器' : page === 17 ? '转职球规划' : '装备实验室'}</h1>
        {page !== 16 && (
          <>
            <button
              class="wk-action"
              aria-label="撤销"
              title="撤销"
              disabled={!past.length}
              onClick={() => write({ past: past.slice(0, -1), now: past.at(-1)!, future: [now, ...future] })}
            >
              <Undo2 />
            </button>
            <button
              class="wk-action"
              aria-label="重做"
              title="重做"
              disabled={!future.length}
              onClick={() => write({ past: [...past, now], now: future[0], future: future.slice(1) })}
            >
              <Redo2 />
            </button>
            <button
              class="wk-action wk-end"
              disabled={!snap.draft.units.length}
              title={snap.draft.units.length ? '复制当前视角到独立草稿' : '当前没有可复制的站位'}
              onClick={() =>
                change(
                  snap.draft,
                  '已复制当前视角' +
                    (snap.skipped ? '，跳过 ' + snap.skipped + ' 个临时或资料不完整的单位' : ''),
                )
              }
            >
              <ClipboardCopy />
              复制当前局面
            </button>
            <button class="wk-action strong" onClick={() => navigate(page === 18 ? 17 : 18)}>
              {page === 18 ? '转职球规划' : '编辑阵容'}
              <ArrowRight />
            </button>
          </>
        )}
      </header>
      {note && (
        <div class="wk-row wk-note" role="status">
          {note}
          <button aria-label="关闭消息" onClick={() => say('')}>
            <X />
          </button>
        </div>
      )}
      {page === 18 ? (
        <Editor {...tools} />
      ) : page === 17 ? (
        <Morph {...tools} />
      ) : (
        <Equipment {...tools} target={gearTarget} />
      )}
    </section>
  );
}
export type Tools = Data & {
  draft: Sketch;
  change: (next: Sketch, message?: string) => void;
  say: (text: string) => void;
  compare: (p: Piece) => void;
};
const label = (pos: number) =>
  pos >= 45 ? '备战席 ' + (pos - 44) : '第 ' + (Math.floor(pos / 9) + 1) + ' 行 ' + ((pos % 9) + 1) + ' 列';
export function Field({
  marks,
  r,
  draft,
  selected,
  select,
  drop,
}: {
  r: Resources;
  draft: Sketch;
  selected?: number;
  select: (n: number) => void;
  marks?: Set<number>;
  drop?: (from: number, to: number) => void;
}) {
  const map = r.maps.find((m) => m.id === draft.map);
  function cell(pos: number) {
    const p = draft.units.find((p) => p.pos === pos),
      a = p && r.db.byId.get(p.id);
    const blocked = map && pos < 45 && !map.tiles?.some(([x, y]) => x * 9 + y === pos);
    const name =
      label(pos) +
      (blocked ? ' · 地图不可部署' : '') +
      (p ? ' · ' + a?.name + (p.elite ? ' 精锐' : '') + ' ' + p.items.map(r.title).join('、') : '');
    return (
      <button
        key={pos}
        class="wk-cell"
        data-pos={pos}
        data-mark={marks?.has(pos)}
        data-elite={!!p?.elite}
        data-blocked={!!blocked}
        aria-label={name}
        title={name}
        aria-pressed={selected === pos}
        disabled={!drop && !p}
        draggable={!!drop && !!p}
        onDragStart={(e) => e.dataTransfer?.setData('application/x-hub-cell', String(pos))}
        onDragOver={(e) => {
          if (drop) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          const raw = e.dataTransfer?.getData('application/x-hub-cell');
          if (raw) drop?.(Number(raw), pos);
        }}
        onClick={() => select(pos)}
      >
        {p ? (
          <>
            <Art a={a} />
            {pos < 45 && <ArrowUp style={{ transform: 'rotate(' + 90 * p.dir + 'deg)' }} />}
            {!!p.items.length && <b>{p.items.length}</b>}
          </>
        ) : (
          drop && <Plus />
        )}
      </button>
    );
  }
  return (
    <>
      <div class="wk-field">
        {map && <div class="land" style={{ backgroundImage: 'url("' + asset(map) + '")' }} />}
        {Array.from({ length: 45 }, (_, i) => cell(i))}
      </div>
      {drop && (
        <>
          <h3>备战席</h3>
          <div class="wk-bench">{Array.from({ length: 10 }, (_, i) => cell(i + 45))}</div>
        </>
      )}
    </>
  );
}
function Plans({ version, draft, change, r, say }: Tools) {
  const key = 'hub.schemes.1.' + version;
  type Saved = { name: string; data: Sketch };
  function load(): Saved[] {
    const records = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(records)) throw Error();
    return records.map((x) => {
      if (typeof x.name !== 'string') throw Error();
      return { name: x.name, data: validate(r, x.data) };
    });
  }
  const [plans, setPlans] = useState(() => {
    try {
      return load();
    } catch {
      return null;
    }
  });
  const [name, rename] = useState(''),
    [code, share] = useState(''),
    [pending, ask] = useState(-1);
  function store(next: Saved[]) {
    try {
      if (JSON.stringify(load()) !== JSON.stringify(plans)) {
        say('本地方案已变化，请重新打开编辑器');
        return;
      }
      localStorage.setItem(key, JSON.stringify(next));
      setPlans(next);
      rename('');
      ask(-1);
    } catch {
      say('无法保存，原有方案已保留');
    }
  }
  async function copy() {
    const value = encode(version, draft);
    share(value);
    try {
      await navigator.clipboard.writeText(value);
      say('分享码已复制');
    } catch {
      say('请在下方选中分享码手动复制');
    }
  }
  return (
    <div class="wk-paper wk-box">
      <div class="wk-row">
        <h2>本地方案</h2>
        <button class="wk-action wk-end" onClick={copy}>
          复制分享码
        </button>
        <button
          class="wk-action"
          onClick={() => exportBoard(r, draft).catch(() => say('无法导出图片，请检查地图与头像资源'))}
        >
          <Download />
          导出图片
        </button>
      </div>
      <div class="wk-row">
        <input
          aria-label="方案名称"
          maxLength={28}
          placeholder="给阵容取个名字"
          value={name}
          onInput={(e) => rename(e.currentTarget.value)}
        />
        <button
          class="wk-action"
          disabled={!plans || !name.trim() || plans.some((x) => x.name === name.trim())}
          onClick={() => store([...plans!, { name: name.trim(), data: draft }])}
        >
          保存新方案
        </button>
      </div>
      {!plans && <p role="alert">本地方案无法读取，原数据已保留。</p>}
      {plans?.map((x, i) => (
        <div class="wk-row wk-saved" key={x.name}>
          <button onClick={() => change(x.data, '已载入 ' + x.name)}>
            {x.name} · {x.data.units.length} 人
          </button>
          {pending === i ? (
            <>
              <button class="wk-action" onClick={() => store(plans.filter((y) => y !== x))}>
                确认删除
              </button>
              <button class="wk-action" onClick={() => ask(-1)}>
                取消
              </button>
            </>
          ) : (
            <button class="wk-action wk-end" aria-label={'删除' + x.name} onClick={() => ask(i)}>
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      <div class="wk-row">
        <input
          aria-label="分享码"
          placeholder="粘贴同版本分享码"
          value={code}
          maxLength={32000}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => share(e.currentTarget.value)}
        />
        <button
          class="wk-action"
          disabled={!code.trim()}
          onClick={() => {
            try {
              change(decode(r, version, code.trim()), '已导入阵容');
              share('');
            } catch {
              say('分享码有误或与当前版本不兼容，草稿未修改');
            }
          }}
        >
          导入草稿
        </button>
      </div>
    </div>
  );
}
async function exportBoard(r: Resources, draft: Sketch) {
  const canvas = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 1010;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#172636';
  c.fillRect(0, 0, 1440, 1010);
  const load = async (a?: RecordItem) => {
    const img = new Image();
    img.src = asset(a);
    await img.decode();
    return img;
  };
  const map = r.maps.find((m) => m.id === draft.map);
  if (map?.icon) {
    // Match the normalized 9 × 5 crop used by .land even for resized WebP assets.
    const img = await load(map);
    const sx = img.naturalWidth / 2268, sy = img.naturalHeight / 1428;
    c.drawImage(img, 462*sx, 126*sy, 1512*sx, 840*sy, 0, 0, 1440, 800);
    c.fillStyle = '#0f1f3577';
    c.fillRect(0, 0, 1440, 800);
  }
  c.strokeStyle = '#ffffff55';
  for (let i = 0; i < 45; i++) c.strokeRect((i % 9) * 160, Math.floor(i / 9) * 160, 160, 160);
  for (let i=0; i<10; i++) c.strokeRect(i*144+3, 846, 138, 158);
  c.fillStyle = 'white';
  c.font = '24px sans-serif';
  c.fillText('备战席', 16, 834);
  for (const p of draft.units) {
    const x = p.pos < 45 ? (p.pos % 9) * 160 + 8 : (p.pos - 45) * 144,
      y = p.pos < 45 ? Math.floor(p.pos / 9) * 160 : 844;
    const a = r.db.byId.get(p.id)!;
    c.fillStyle = '#142434eb';
    c.beginPath();
    c.roundRect(x+6,y+7,132,146,14);
    c.fill();
    if (a.icon) c.drawImage(await load(a), x + 18, y + 9, 108, 108);
    c.textAlign = 'center';
    c.fillStyle = p.elite ? '#ffdb77' : 'white';
    c.font = '22px sans-serif';
    c.fillText(a.name + (p.pos < 45 ? '↑→↓←'[p.dir] : ''), x + 72, y + 142, 124);
    for (const [i, id] of p.items.entries()) {
      const gear = r.gear.get(id);
      if (gear?.icon) {
        const left=x+105-36*Math.floor(i/3), top=y+8+36*(i%3);
        c.fillStyle=gear.upgradeId===id?'#c89342':'#3a5169';
        c.fillRect(left,top,34,34);
        c.drawImage(await load(gear),left,top,34,34);
      }
    }
  }
  const link = document.createElement('a');
  link.download = '卫戍阵容.png';
  link.href = canvas.toDataURL();
  link.click();
}
function Editor(props: Tools) {
  const { r, draft, change, open, compare } = props;
  const [pos, pick] = useState(() => draft.units.find((p) => p.pos < 45)?.pos ?? 0),
    [moving, arm] = useState(false);
  const p = draft.units.find((x) => x.pos === pos);
  const op = p && r.db.byId.get(p.id);
  const map = r.maps.find((m) => m.id === draft.map);
  const invalid = draft.units.filter(
    (u) => map && u.pos < 45 && !map.tiles?.some(([x, y]) => x * 9 + y === u.pos),
  );
  const rest = draft.units.filter((x) => x.pos !== pos);
  function update(unit?: Piece) {
    change({ ...draft, units: unit ? [...rest, unit] : rest });
    arm(false);
  }
  function drop(from: number, to: number) {
    change(move(draft, from, to));
    pick(to);
    arm(false);
  }
  return (
    <div class="wk-columns wk-editor">
      <div class="wk-stack">
        <div class="wk-paper wk-box">
          <div class="wk-row">
            <h2>上阵 {draft.units.filter((x) => x.pos < 45).length} 人</h2>
            <select
              class="wk-end"
              aria-label="战场"
              value={draft.map}
              onChange={(e) => change({ ...draft, map: e.currentTarget.value })}
            >
              <option value="">自由棋盘</option>
              {r.maps.map((m) => (
                <option value={m.id}>{m.name}</option>
              ))}
            </select>
            <button
              class="wk-action"
              disabled={!draft.units.length}
              onClick={() => {
                change(blank());
                arm(false);
              }}
            >
              清空
            </button>
          </div>
          {invalid.length > 0 && <p role="status">有 {invalid.length} 人位于不可部署格，仅作站位草图。</p>}
          <Field
            r={r}
            draft={draft}
            selected={pos}
            select={(n) => (moving && p ? drop(pos, n) : pick(n))}
            drop={drop}
          />
          {moving && p && <p>选择目标格移动，已有干员会交换位置。</p>}
        </div>
        <Plans {...props} />
      </div>
      <div class="wk-stack">
        <div class="wk-paper wk-box">
          <div class="wk-row">
            <h2>{label(pos)}</h2>
            {p && (
              <button class="wk-action wk-end" aria-label="移除干员" onClick={() => update()}>
                <Trash2 />
              </button>
            )}
          </div>
          <div class="wk-row">
            {op && (
              <button onClick={() => open(op.id)}>
                <Art a={op} />
              </button>
            )}
            <Picker
              label="干员"
              value={p?.id ?? ''}
              items={[
                { id: '', label: '选择干员', run: () => update() },
                ...r.ops.map((a) => ({
                  id: a.id,
                  label: a.name,
                  keywords: a.tag,
                  icon: <Art a={a} />,
                  hint: <Tier value={a.tier} />,
                  run: () => update({ id: a.id, pos, dir: 1, elite: false, items: [] }),
                })),
              ]}
            />
          </div>
          {p && op && (
            <>
              <div class="wk-row">
                <button
                  class="wk-action"
                  aria-pressed={p.elite}
                  disabled={!op.advanced || p.items.length > r.slots({ ...p, elite: !p.elite })}
                  onClick={() => update({ ...p, elite: !p.elite })}
                >
                  精锐
                </button>
                {pos < 45 && (
                  <button class="wk-action" onClick={() => update({ ...p, dir: (p.dir + 1) % 4 })}>
                    <RotateCw />朝{'上右下左'[p.dir]}
                  </button>
                )}
                <button class="wk-action" aria-pressed={moving} onClick={() => arm(!moving)}>
                  {moving ? '取消' : '移动'}
                </button>
              </div>
              <h3>
                装备 · {p.items.length} / {r.slots(p)}
              </h3>
              {p.items.map((id, i) => (
                <div class="wk-row">
                  <Art a={r.gear.get(id)} />
                  {r.title(id)}
                  <button
                    class="wk-action wk-end"
                    aria-label="取下装备"
                    onClick={() => update({ ...p, items: p.items.filter((_, j) => j !== i) })}
                  >
                    <X />
                  </button>
                </div>
              ))}
              {p.items.length < r.slots(p) && (
                <Picker
                  label="装备"
                  value=""
                  items={[
                    { id: '', label: '添加装备', run: () => {} },
                    ...[...r.gear].map(([id, a]) => ({
                      id,
                      label: r.title(id),
                      icon: <Art a={a} />,
                      keywords: a.aliases?.join(' '),
                      run: () => update({ ...p, items: [...p.items, id] }),
                    })),
                  ]}
                />
              )}
              <button class="wk-action wk-evaluate" onClick={() => compare(p)}>
                比较配装
                <ArrowRight />
              </button>
            </>
          )}
        </div>
        <div class="wk-paper wk-box">
          <h2>阵容盟约</h2>
          {!draft.units.length && <p>点选棋盘格添加干员，或复制当前局面。</p>}
          {r.bonds.map((b) => {
            const n = countBond(r, draft, b);
            return (
              n > 0 && (
                <button class="wk-bond" onClick={() => open(b.id)}>
                  <Art a={b} />
                  {b.name}
                  <b>{n} 人</b>
                </button>
              )
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Morph({ r, draft, change, snap, open, cycle, version, v, navigate }: Tools) {
  const [selected, pick] = useState('yanShip'),
    [tier, level] = useState(0),
    [pair, prefer] = useState('');
  const choices = r.bonds.filter((b) => [...r.pairs.values()].includes(b.id));
  const b = choices.find((x) => x.id === selected) ?? choices[0];
  const items = [...r.pairs].filter(([, bond]) => bond === b.id).map(([id]) => r.gear.get(id)!);
  const item = items.find((a) => a.id === pair) ?? items[0];
  const thresholds = b.thresholds!;
  const target = thresholds[tier] ?? thresholds[0];
  const plan = convert(r, draft, b, target, item.id, unreserved(draft, snap));
  const complete = plan.after >= target;
  const enough = plan.missing.length === 0;
  const present = !!draft.units.length;
  const canSave = cycle?.version === version && cycle.mode === v?.modeId;
  return (
    <div class="wk-columns wk-morph">
      <div class="wk-stack">
        <div class="wk-paper wk-box">
          <div class="wk-row">
            <h2>目标盟约</h2>
            <div class="wk-row wk-end">
              {thresholds.map((n, i) => (
                <button class="wk-action" aria-pressed={n === target} onClick={() => level(i)}>
                  {n} 人
                </button>
              ))}
            </div>
          </div>
          <select
            class="wk-bond-picker"
            value={b.id}
            aria-label="选择目标盟约"
            onChange={(e) => {
              pick(e.currentTarget.value);
              level(0);
              prefer('');
            }}
          >
            {choices.map((a) => (
              <option value={a.id}>
                {a.name} · {countBond(r, draft, a)} 人
              </option>
            ))}
          </select>
          <div class="wk-bonds">
            {choices.map((a) => (
              <button
                class="wk-bond"
                aria-pressed={b === a}
                onClick={() => {
                  pick(a.id);
                  level(0);
                  prefer('');
                }}
              >
                <Art a={a} />
                {a.name}
                <b>{countBond(r, draft, a)}</b>
              </button>
            ))}
          </div>
          <h3>搭配装备</h3>
          <div class="wk-row">
            <button class="wk-action" onClick={() => open(r.ball.id)}>
              <Art a={r.ball} />
              {r.ball.name}
            </button>
            <Plus />
            {items.map((a) => (
              <button class="wk-action" aria-pressed={item === a} onClick={() => prefer(a.id)}>
                <Art a={a} />
                {a.name}
              </button>
            ))}
          </div>
          <button class="wk-fact" onClick={() => open(item.id)}>
            {item.normal?.sections?.[0][1]}
          </button>
        </div>
        {!!present && (
          <div class="wk-paper wk-box">
            <h2>规划后站位</h2>
            <Field
              r={r}
              draft={plan.next}
              select={(pos) => open(plan.next.units.find((p) => p.pos === pos)!.id)}
            />
          </div>
        )}
      </div>
      <div class="wk-stack">
        <div class="wk-paper wk-box">
          <div class="wk-row">
            <Art a={b} />
            <h2>{b.name} · 草稿</h2>
          </div>
          <div class="wk-figure">
            {plan.have} <ArrowRight /> {plan.after} / {target} 人
          </div>
          {!present ? (
            <>
              <p>复制当前局面或在编辑器中排好阵容，即可分配转职球。</p>
              <button class="wk-action" onClick={() => navigate(18)}>
                去排阵
                <ArrowRight />
              </button>
            </>
          ) : plan.have >= target ? (
            <p>已达到目标，无需额外转职。</p>
          ) : (
            <>
              <strong>
                {complete
                  ? '最少新增 ' + plan.balls + ' 颗球'
                  : '可用人选不足，还差 ' + (target - plan.after) + ' 人'}
              </strong>
              {plan.steps.map(({ p, add }) => (
                <div class="wk-recipe">
                  <button class="wk-row" onClick={() => open(p.id)}>
                    <Art a={r.db.byId.get(p.id)} />
                    <strong>{r.db.byId.get(p.id)?.name}</strong>
                    {label(p.pos)}
                  </button>
                  <div>{add.map(r.title).join(' + ')}</div>
                </div>
              ))}
              {complete && (
                <button
                  class="wk-action strong"
                  onClick={() => change(plan.next, '已写入模拟草稿，未操作游戏')}
                >
                  应用到草稿
                </button>
              )}
            </>
          )}
          <p>按常规盟约规则，保留已穿装备。同名干员只计一次，调和计入核心盟约。未计特殊模式与额外策略。</p>
        </div>
        {!!plan.steps.length && (
          <div class="wk-paper wk-box">
            <h2>{v ? '对照当前闲置装备' : '需要准备'}</h2>
            {enough ? (
              <p>当前闲置装备足够。</p>
            ) : (
              [...new Set(plan.missing)].map((id) => {
                const a = r.gear.get(id)!;
                const source = a === r.ball ? r.db.byId.get(a.links?.['获取来源']?.[0] ?? '') : undefined;
                const product =
                  canSave &&
                  (source && cycle.rules[source.number!]
                    ? keepKey('char', source.number!)
                    : cycle.gear.some((g) => g.id === a.number && g.name === a.name)
                      ? keepKey('item', a.number!)
                      : undefined);
                return (
                  <div class="wk-row">
                    <button class="wk-row" onClick={() => open(id)}>
                      <Art a={a} />
                      {a.name} × {plan.missing.filter((x) => x === id).length}
                    </button>
                    {source && <span>来源 · {source.name}</span>}
                    {product && (
                      <KeepAction version={version} product={product} name={source?.name ?? a.name} />
                    )}
                  </div>
                );
              })
            )}
            <p>仅对照所选搭配，已扣除草稿额外占用的闲置装备。</p>
          </div>
        )}
      </div>
    </div>
  );
}
