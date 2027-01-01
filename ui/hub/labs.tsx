import { useState, useEffect, useMemo, useRef } from 'preact/hooks';
import { ChevronLeft, RefreshCw, ArrowRight } from 'lucide-preact';
import type { Activity, ControlStatus } from '../../src/hub/control';
import type { BenchState } from '../../src/hub/workbench';
import type { Live, Probe } from '../../src/hub/live';
import type { Position } from '../../src/hub/state';
import type { Market } from '../../src/hub/market-catalog';
import { inventory } from '../../src/hub/market';
import { labs } from './toolbox';
import { type Catalog, type RecordItem } from './atlas';
import { Art } from './workshop-art';
import { Field } from './workshop';
import { resources, validate, snapshot, move, type Sketch, type Resources } from './workshop-model';
import { experiment, trialFrom, promotion, devour, summarize, type Trial, type Match } from './lab-model';
import { localRow } from './library';
import { Tier } from './tier';
import { Picker } from './finder';
import { defaults } from './dps';
import type { Catalog as DPS } from './dps-worker';
import type { traceSkill } from '../../vendor/stronghold-dps/engine/calc';
import './labs.css';

type Props = {
  id: number;
  version: string;
  db?: Catalog;
  error: boolean;
  activity: Activity;
  v: Position | null;
  market: Market | null;
  reserve: number;
  realtime: boolean;
  navigate: (id: number) => void;
  history: () => void;
  review: (file: string) => void;
};
type Desk = Props & { r: Resources };
const fmt = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
const signed = (n: number) => (n > 0 ? '+' + n : String(n));
const pct = (n: number) =>
  n > 0 && n < 0.0001 ? '<0.01%' : n < 1 && n > 0.9999 ? '>99.99%' : fmt(n * 100) + '%';
const clock = (time: number) => new Date(time).toLocaleTimeString('zh-CN', { hour12: false });
function Figures({ rows }: { rows: [string, string | number][] }) {
  return (
    <div class="lab-figures">
      {rows.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}
function Num({
  label,
  value,
  set,
  min = 0,
  max = 999,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label class="lab-num">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onInput={(e) => {
          const el = e.currentTarget;
          if (el.value === '') return;
          set(Math.max(min, Math.min(max, Math.floor(el.valueAsNumber))));
        }}
        onBlur={(e) => {
          e.currentTarget.value = String(value);
        }}
      />
    </label>
  );
}
function Plot({
  values,
  index,
  seek,
  unit,
  marks = [],
  display,
}: {
  values: number[];
  index: number;
  seek: (n: number) => void;
  unit: string;
  marks?: number[];
  display: (n: number) => string;
}) {
  const end = values.length - 1,
    peak = Math.max(...values, 1),
    x = (i: number) => (600 * i) / end,
    y = (v: number) => 166 - (154 * v) / peak;
  const line = values.map((v, i) => x(i) + ',' + y(v)).join(' ');
  return (
    <div class="lab-plot">
      <div class="wk-row">
        <strong>
          {index} {unit}
        </strong>
        <b class="wk-figure wk-end">{display(values[index])}</b>
      </div>
      <div class="lab-graph">
        <svg viewBox="0 0 600 170" preserveAspectRatio="none" aria-hidden="true">
          {[12, 50.5, 89, 127.5, 166].map((h) => (
            <path d={'M0 ' + h + 'H600'} stroke="var(--line)" />
          ))}
          <polygon points={'0,166 ' + line + ' 600,166'} fill="currentColor" opacity=".09" />
          {marks.map((t) => (
            <path d={'M' + x(t) + ' 0V166'} stroke="currentColor" stroke-dasharray="4 5" opacity=".6" />
          ))}
          <polyline
            points={line}
            stroke="currentColor"
            strokeWidth="2.7"
            fill="none"
            strokeLinejoin="round"
          />
          <path d={'M' + x(index) + ' 0V166'} stroke="currentColor" />
          <circle
            cx={x(index)}
            cy={y(values[index])}
            r="5"
            fill="currentColor"
            stroke="var(--paper)"
            strokeWidth="2"
          />
        </svg>
        <input
          type="range"
          aria-label={'查看' + unit + '数'}
          aria-valuetext={index + unit + '，' + display(values[index])}
          value={index}
          min={0}
          max={end}
          onInput={(e) => seek(e.currentTarget.valueAsNumber)}
        />
      </div>
      <div class="wk-row">
        {[0, 0.25, 0.5, 0.75, 1].map((n) => (
          <span>
            {Math.round(n * end)}
            {unit}
          </span>
        ))}
      </div>
    </div>
  );
}
function Op({ ops, op, choose }: { ops: RecordItem[]; op: RecordItem; choose: (o: RecordItem) => void }) {
  return (
    <div class="wk-row">
      <Art a={op} />
      <Picker
        label="干员"
        value={op.id}
        items={ops.map((o) => ({
          id: o.id,
          label: o.name,
          icon: <Art a={o} />,
          hint: <Tier value={o.tier} />,
          run: () => choose(o),
        }))}
      />
      <Tier value={op.tier} />
    </div>
  );
}
export function LabPage(p: Props) {
  const r = useMemo(() => p.db && resources(p.db), [p.db]);
  return (
    <section class="workshop change-view lab" data-lab={p.id}>
      <header class="wk-head">
        <button class="wk-action lab-back" onClick={() => p.navigate(15)}>
          <ChevronLeft />
          工具箱
        </button>
        <h1>{labs.find((x) => x.id === p.id)?.label}</h1>
      </header>
      {p.id === 20 ? (
        <Health {...p} />
      ) : p.id === 23 ? (
        <Personal {...p} />
      ) : p.id === 22 ? (
        <Timeline />
      ) : !r ? (
        <p role="status">{p.error ? '离线资料加载失败' : '正在读取离线资料…'}</p>
      ) : p.id === 21 ? (
        <Sea {...p} r={r} />
      ) : p.id === 24 ? (
        <Odds {...p} r={r} />
      ) : (
        <Merge {...p} r={r} />
      )}
    </section>
  );
}
function Odds({ v, market: m, reserve, r, realtime }: Desk) {
  const inv = useMemo(() => (v && m ? inventory(v, m) : null), [v, m]);
  const [op, select] = useState(
    () =>
      r.ops.find((o) => inv?.entries.some((c) => c.av === o.id && c.count > 0 && !c.substitute)) ?? r.ops[0],
  );
  const [trial, set] = useState<Trial>({
    left: 8,
    pool: 200,
    slots: 5,
    rolls: 5,
    gold: 20,
    reserve,
    price: op.price!,
    cost: 1,
  });
  const [origin, source] = useState('手动示例');
  const [span, zoom] = useState(20);
  const possible = v && m ? trialFrom(v, m, op.id, reserve) : null;
  const reason = !inv
    ? '等待完整休整数据'
    : !inv.complete
      ? '队友持牌尚未同步'
      : !possible
        ? '当前商店无法抽取该干员'
        : '';
  const field = (label: string, k: keyof Trial, min = 0, max = 999) => (
    <Num
      label={label}
      min={min}
      max={max}
      value={trial[k]}
      set={(value) => {
        set({ ...trial, [k]: value });
        if (k === 'rolls') zoom(Math.max(20, value));
        if (k !== 'rolls') source('手动试算');
      }}
    />
  );
  const result = experiment(trial);
  const seek = (rolls: number) => set({ ...trial, rolls });
  const horizon = Math.max(span, trial.rolls, Math.min(100, result?.affordable ?? 0));
  return (
    <div class="wk-columns lab-split">
      <section class="wk-paper wk-box">
        <div class="wk-row">
          <h2>抽取条件</h2>
          <span class="wk-end">{origin}</span>
        </div>
        <Op
          ops={r.ops}
          op={op}
          choose={(o) => {
            select(o);
            source('手动试算');
            set({ ...trial, price: o.price! });
          }}
        />
        <button
          class="wk-action"
          disabled={!possible}
          onClick={() => {
            if (possible) {
              set(possible);
              zoom(20);
              source((realtime ? '实时' : '回放') + ' · R' + v?.round + ' 快照');
            }
          }}
        >
          {reason || '导入' + (realtime ? '实时' : '回放') + '牌库 · R' + v?.round}
        </button>
        <div class="lab-grid">
          {field('目标余量', 'left', 0, 9999)}
          {field('可抽总量', 'pool', 1, 99999)}
          {field('干员格数', 'slots', 1, 12)}
          {field('刷新次数', 'rolls', 0, 999)}
          {field('现有金币', 'gold')}
          {field('保留金币', 'reserve')}
          {field('买入单价', 'price')}
          {field('每刷花费', 'cost', 1)}
        </div>
      </section>
      <div class="wk-stack">
        {result ? (
          <>
            <section class="wk-paper wk-box">
              <h2>至少出现一张</h2>
              <Plot
                values={Array.from({ length: horizon + 1 }, (_, i) => result.odds(i))}
                index={trial.rolls}
                seek={seek}
                unit="刷"
                display={pct}
              />
              <Figures
                rows={[
                  ['单刷', pct(result.odds(1))],
                  ['预算可刷', result.affordable + ' 次'],
                  ['预算内出现', pct(result.odds(result.affordable))],
                ]}
              />
              {trial.rolls > result.affordable && <p>当前次数超出预算，已预留一张的买入费用。</p>}
            </section>
            <section class="wk-paper wk-box">
              <h2>达到目标需要几刷</h2>
              <div class="wk-row">
                {[0.5, 0.9, 0.95].map((p) => {
                  const n = result.threshold(p);
                  return (
                    <button
                      class="wk-action"
                      disabled={!n || n > 999}
                      onClick={() => {
                        if (n) {
                          zoom(Math.max(20, n));
                          seek(n);
                        }
                      }}
                    >
                      {pct(p)} · {n == null ? '不可达' : fmt(n) + ' 刷'}
                    </button>
                  );
                })}
              </div>
              <p>按每格独立、余量固定估算。只计算后续刷新，不含当前货架、免费次数和升本。</p>
            </section>
          </>
        ) : (
          <p role="alert" class="wk-paper wk-box">
            目标余量不能超过可抽总量。
          </p>
        )}
      </div>
    </div>
  );
}
function Merge({ r, v, market: m, realtime }: Desk) {
  const [op, select] = useState(() => r.ops.find((o) => o.name === '温蒂') ?? r.ops[0]);
  const [held, hold] = useState(op.merge! - 1),
    [level, upgrade] = useState(4),
    [price, pay] = useState(op.price!),
    [reward, pick] = useState(''),
    [origin, source] = useState('手动试算');
  const change = (o: RecordItem) => {
    select(o);
    hold(o.merge! - 1);
    pay(o.price!);
    source('手动试算');
  };
  const stock =
    v && m
      ? inventory(v, m).entries.filter(
          (c) => c.count > 0 && !c.substitute && c.count < c.merge && r.ops.some((o) => o.number === c.id),
        )
      : [];
  const tier = Math.min(level + 1, 6);
  const choices = r.ops.filter((o) => o.tier === tier);
  const chosen = choices.find((o) => o.id === reward);
  const bonus = chosen?.normal?.sell ?? 0;
  const out = promotion(op, held, level, price, bonus);
  return (
    <div class="wk-columns lab-split">
      <section class="wk-paper wk-box">
        <div class="wk-row">
          <h2>合成条件</h2>
          <span class="wk-end">{origin}</span>
        </div>
        <Op ops={r.ops} op={op} choose={change} />
        <div class="lab-grid">
          <Num
            label="已有普通牌"
            value={held}
            max={op.merge! - 1}
            set={(n) => {
              hold(n);
              source('手动试算');
            }}
          />
          <Num
            label="买入单价"
            value={price}
            set={(n) => {
              pay(n);
              source('手动试算');
            }}
          />
        </div>
        <h3>调度中心</h3>
        <div class="wk-row lab-level">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              class="wk-action"
              aria-pressed={level === n}
              onClick={() => {
                upgrade(n);
                pick('');
                source('手动试算');
              }}
            >
              {n} 本
            </button>
          ))}
        </div>
        {!!stock.length && (
          <>
            <h3>从{realtime ? '实时' : '回放'}持牌导入</h3>
            <div class="wk-row">
              {stock.map((s) => (
                <button
                  class="wk-action"
                  onClick={() => {
                    change(r.ops.find((o) => o.number === s.id)!);
                    hold(s.count);
                    pay(s.price);
                    upgrade(v!.term!);
                    pick('');
                    source('R' + v!.round + ' 快照');
                  }}
                >
                  {s.name} × {s.count}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      <div class="wk-stack">
        <section class="wk-paper wk-box">
          <div class="wk-row">
            <h2>
              {op.name} · {op.merge} 张晋升
            </h2>
            <span class="wk-end">还差 {out.need} 张</span>
          </div>
          <Figures
            rows={[
              ['补齐花费', out.spend + ' 金'],
              ['精锐卖价', out.sell + ' 金'],
              ['奖励卖价', bonus + ' 金'],
            ]}
          />
          <div class="wk-row">
            <Tier value={tier} />
            <Picker
              label="奖励去向"
              value={chosen?.id ?? ''}
              items={[
                { id: '', label: '保留奖励 · 不计卖价', run: () => pick('') },
                ...choices.map((o) => ({
                  id: o.id,
                  label: '卖出' + o.name,
                  icon: <Art a={o} />,
                  hint: o.normal!.sell + ' 金',
                  run: () => pick(o.id),
                })),
              ]}
            />
          </div>
          <p>常规晋升奖励比调度中心高一阶，最高六阶。三选一，同阶不足时可向下补位。此处按同阶自选试算。</p>
        </section>
        <section class="wk-paper wk-box">
          <h2>从现在起的金币变化</h2>
          <div class="wk-row">
            直接卖出现有普通牌<b class="wk-end">{signed(out.now)} 金</b>
          </div>
          <div class="wk-row">
            补齐后卖出精锐{chosen ? '和奖励' : ''}
            <b class="wk-end">{signed(out.net)} 金</b>
          </div>
          <div class="wk-row wk-recipe">
            相比直接卖出<strong class="wk-figure wk-end">{signed(out.diff)} 金</strong>
          </div>
          <p>按基础卖价计算，未计刷新、额外特质收益和连锁合成。已持有的买入成本不重复扣除。</p>
        </section>
      </div>
    </div>
  );
}
function Sea({ v, r, version, navigate, realtime }: Desk) {
  const sample = () => ({
    map: '',
    units: ['幽灵鲨', '安哲拉', '深巡', '温蒂'].map((name, i) => ({
      pos: 20 + i,
      id: r.ops.find((o) => o.name === name)!.id,
      dir: 1,
      elite: false,
      items: [] as string[],
    })),
  });
  const [draft, set] = useState<Sketch>(sample),
    [at, select] = useState(20),
    [tag, say] = useState('示例阵容');
  const [ordinary, mode] = useState(true),
    [base, layers] = useState(0);
  const result = devour(r, draft, ordinary);
  const row = result.rows.find((x) => x.p.pos === at);
  const unit = draft.units.find((x) => x.pos === at);
  const load = (d: Sketch, label: string) => {
    layers(0);
    set(d);
    select(devour(r, d, ordinary).rows[0]?.p.pos ?? d.units[0]?.pos ?? 0);
    say(label);
  };
  const fromDraft = () => {
    try {
      load(validate(r, JSON.parse(localStorage.getItem('hub.draft.1.' + version) ?? 'null')), '阵容草稿副本');
    } catch {
      say('尚无有效草稿，保留当前阵容');
    }
  };
  const fromGame = () => {
    const snap = snapshot(r, v);
    const stacks = v?.covenants.find((c) => c.id === 'egirShip')?.stackCount;
    load(
      snap.draft,
      (realtime ? '实时' : '回放') +
        ' · R' +
        v?.round +
        (snap.skipped ? ' · 跳过 ' + snap.skipped + ' 个未识别单位' : '') +
        (stacks == null ? ' · 层数待填' : ''),
    );
    layers(stacks ?? 0);
    mode(!v?.encounter.current && (v?.round ?? 0) < 14);
  };
  return (
    <div class="wk-columns">
      <div class="wk-stack">
        <section class="wk-paper wk-box">
          <div class="wk-row">
            <button class="wk-action" onClick={() => load(sample(), '示例阵容')}>
              示例
            </button>
            <button class="wk-action" onClick={fromDraft}>
              读取草稿
            </button>
            <button class="wk-action" disabled={!v?.board.length} onClick={fromGame}>
              导入{realtime ? '实时' : '回放'}
            </button>
            <button class="wk-action wk-end" onClick={() => navigate(18)}>
              阵容编辑器
              <ArrowRight />
            </button>
          </div>
          <div class="wk-row">
            <strong>{tag}</strong>
            <span class="wk-end">
              阿戈尔 {result.count} · {result.count >= 6 ? '强化' : result.active ? '已激活' : '未激活'}
            </span>
          </div>
          <Field
            r={r}
            draft={draft}
            selected={at}
            select={select}
            marks={new Set(row?.chain.map((t) => t.pos))}
            drop={(from, to) => {
              set(move(draft, from, to));
              select(to);
            }}
          />
          {unit && (
            <div class="wk-row">
              <Art a={r.db.byId.get(unit.id)} />
              <strong>{r.db.byId.get(unit.id)?.name}</strong>
              {['↑', '→', '↓', '←'].map((s, i) => (
                <button
                  class="wk-action"
                  aria-label={'朝' + ['上', '右', '下', '左'][i]}
                  aria-pressed={unit.dir === i}
                  onClick={() =>
                    set({ ...draft, units: draft.units.map((p) => (p === unit ? { ...p, dir: i } : p)) })
                  }
                >
                  {s}
                </button>
              ))}
              <button
                class="wk-action wk-end"
                aria-pressed={unit.elite}
                onClick={() =>
                  set({
                    ...draft,
                    units: draft.units.map((p) => (p === unit ? { ...p, elite: !unit.elite } : p)),
                  })
                }
              >
                精锐
              </button>
            </div>
          )}
          <p>拖动调位，选中干员调整朝向。金框标记吞噬目标，改动仅在此页有效。</p>
        </section>
      </div>
      <div class="wk-stack">
        <section class="wk-paper wk-box">
          <div class="wk-row">
            <button class="wk-action" aria-pressed={ordinary} onClick={() => mode(true)}>
              常规波次
            </button>
            <button class="wk-action" aria-pressed={!ordinary} onClick={() => mode(false)}>
              联防 / 首领
            </button>
          </div>
          <Num label="已有层数" value={base} set={layers} />
          <Figures
            rows={[
              ['标记目标', result.targets],
              ['预增层数', signed(result.layers)],
              ['叠层后生命', result.active ? '+' + (35 + base + result.layers) + '%' : '—'],
            ]}
          />
          {!result.active ? (
            <p>需要至少 3 名不同阿戈尔上阵。</p>
          ) : (
            <p>同一目标只叠层一次。按基础面板计算，不模拟养成、击倒和复活。</p>
          )}
        </section>
        <section class="wk-paper wk-box">
          <h2>开场吞噬顺序</h2>
          {result.rows.map(({ p, chain, atk, block }) => (
            <button class="lab-chain" aria-pressed={p.pos === at} onClick={() => select(p.pos)}>
              <span class="wk-row">
                <Art a={r.db.byId.get(p.id)} />
                <strong>{r.db.byId.get(p.id)?.name}</strong>
              </span>
              {chain.length ? (
                <>
                  <span class="wk-row">
                    {chain.map((t) => (
                      <span title={r.db.byId.get(t.id)?.name} class="wk-row">
                        <ArrowRight />
                        <Art a={r.db.byId.get(t.id)} />
                      </span>
                    ))}
                  </span>
                  <strong>
                    攻击 +{fmt(atk)}　阻挡 +{block}
                  </strong>
                </>
              ) : (
                <span>{result.active ? '前方无可吞噬目标' : '盟约未激活'}</span>
              )}
            </button>
          ))}
          {!result.rows.length && <p>未找到上阵的阿戈尔干员。</p>}
        </section>
      </div>
    </div>
  );
}

type Trace = ReturnType<typeof traceSkill>;
function Timeline() {
  const worker = useRef<Worker | null>(null);
  const [db, set] = useState<DPS>(),
    [error, fail] = useState(false);
  useEffect(() => {
    const w = new Worker(new URL('./dps-worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e) => set(e.data.catalog);
    w.onerror = () => fail(true);
    return () => w.terminate();
  }, []);
  return error ? (
    <p role="alert">伤害引擎加载失败</p>
  ) : db && worker.current ? (
    <Track db={db} worker={worker.current} />
  ) : (
    <p>载入技能数据…</p>
  );
}
function Track({ db, worker }: { db: DPS; worker: Worker }) {
  const [input, set] = useState(() => ({
    ...defaults(db.operators.find((o) => o.name === '水月') ?? db.operators[0]),
    durationSec: 90,
  }));
  const [time, seek] = useState(30);
  const [reply, save] = useState<{ trace?: Trace; error?: string }>();
  const op = db.operators.find((o) => o.id === input.charId)!;
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    save(undefined);
    worker.onmessage = (e) => {
      if (e.data.seq === n) save(e.data);
    };
    worker.postMessage({ input, timeline: true, seq: n });
    return () => {
      worker.onmessage = null;
    };
  }, [worker, input]);
  const t = reply?.trace;
  const at = Math.min(time, input.durationSec);
  return (
    <div class="wk-columns lab-split">
      <section class="wk-paper wk-box">
        <h2>技能配置</h2>
        <div class="wk-row">
          <Picker
            label="干员"
            value={op.id}
            items={db.operators.map((o) => ({
              id: o.id,
              label: o.name,
              hint: <Tier value={o.tier} />,
              run: () => set({ ...input, charId: o.id, skillId: o.skills[o.defaultSkill].id, equips: [] }),
            }))}
          />
          <button
            class="wk-action"
            aria-pressed={input.tier === 'b'}
            onClick={() => set({ ...input, tier: input.tier === 'a' ? 'b' : 'a', equips: [] })}
          >
            精锐
          </button>
        </div>
        <div class="wk-row">
          {op.skills.map((s) => (
            <button
              class="wk-action"
              aria-pressed={input.skillId === s.id}
              onClick={() => set({ ...input, skillId: s.id })}
            >
              {s.name}
            </button>
          ))}
        </div>
        <h3>首领与规程</h3>
        <Picker
          label="首领"
          value={input.bossId}
          items={db.bosses.map((b) => ({
            id: b.id,
            label: b.name,
            run: () => set({ ...input, bossId: b.id }),
          }))}
        />
        <Picker
          label="规程"
          value={input.modeId}
          items={db.modes.map((m) => ({
            id: m.modeId,
            label: m.name,
            run: () => set({ ...input, modeId: m.modeId }),
          }))}
        />
        <h3>装备</h3>
        <Picker
          label="装备"
          value={input.equips[0] ?? ''}
          items={[
            { id: '', label: '无装备', run: () => set({ ...input, equips: [] }) },
            ...db.items.map((i) => ({
              id: i.id,
              label: i.name,
              run: () => set({ ...input, equips: [i.id] }),
            })),
          ]}
        />
        <div class="wk-row">
          {[30, 60, 90, 180].map((n) => (
            <button
              class="wk-action"
              aria-pressed={input.durationSec === n}
              onClick={() => set({ ...input, durationSec: n })}
            >
              {n} 秒
            </button>
          ))}
        </div>
        <p>V3_1_1 · 默认养成，无盟约，按目标持续在场计算。</p>
      </section>
      <div class="wk-stack">
        {t ? (
          <>
            <section class="wk-paper wk-box">
              <div class="wk-row">
                <h2>累计伤害</h2>
                <span class="wk-end">{t.approx ? '近似模型' : '模型推演'}</span>
              </div>
              <Plot values={t.damage} index={at} seek={seek} unit="秒" marks={t.casts} display={fmt} />
              <Figures
                rows={[
                  [
                    t.estimated ? '预计首开' : '首开',
                    t.first != null && Number.isFinite(t.first) ? fmt(t.first) + ' 秒' : '—',
                  ],
                  ['本秒伤害', fmt(t.damage[at] - (t.damage[at - 1] ?? 0))],
                  ['窗口总伤', fmt(t.damage.at(-1)!)],
                ]}
              />
            </section>
            <section class="wk-paper wk-box">
              <h2>施放时刻{t.complete ? ' · ' + t.casts.length + ' 次' : ''}</h2>
              <div class="wk-row">
                {t.casts.map((n, i) => {
                  const end = t.ends[i] ?? (i === 0 ? t.firstEnd : undefined);
                  return (
                    <button
                      class="wk-action"
                      aria-pressed={at === Math.ceil(n - 1e-8)}
                      onClick={() => seek(Math.ceil(n - 1e-8))}
                    >
                      {fmt(n)}
                      {end != null && Number.isFinite(end) && end > n ? ' – ' + fmt(end) : ''} 秒
                    </button>
                  );
                })}
              </div>
              <p>
                {!t.casts.length
                  ? '窗口内没有可展示的开技事件。'
                  : !t.complete
                    ? '模型仅提供首开信息，后续施放未推算。'
                    : '虚线代表开技。点击时刻可查看该秒结束时的累计伤害。'}
              </p>
              {!!t.notes.length && (
                <details class="wk-result">
                  <summary>模型说明</summary>
                  {t.notes.map((n) => (
                    <p>{n}</p>
                  ))}
                </details>
              )}
            </section>
          </>
        ) : (
          <p class="wk-paper wk-box" role="status">
            {reply?.error ?? '正在计算…'}
          </p>
        )}
      </div>
    </div>
  );
}
function Personal({ history, review }: Props) {
  const [rows, set] = useState<Match[]>(),
    [error, fail] = useState(false),
    [tick, refresh] = useState(0);
  const [days, filter] = useState(0),
    [scope, choose] = useState('全部'),
    [limit, more] = useState(12);
  useEffect(() => {
    let done = false;
    fail(false);
    window.hub
      .recent()
      .then((data) => {
        if (done) return;
        set(
          data.map((item) => {
            const row = localRow(item);
            const date = /^(\d{4}-\d\d-\d\d)_(\d\d-\d\d-\d\d)/.exec(item.file);
            const time = date ? Date.parse(date[1] + 'T' + date[2].replaceAll('-', ':')) : NaN;
            return { ...row, time: Number.isFinite(time) ? time : item.time };
          }),
        );
      })
      .catch(() => {
        if (!done) fail(true);
      });
    return () => {
      done = true;
    };
  }, [tick]);
  const { matches, wins, losses, unknown, rounds, rate } = summarize(rows ?? [], days);
  const list = matches.filter(
    (m) =>
      scope === '全部' ||
      (scope === '未判定' ? !/通关|止步/.test(m.outcome ?? '') : m.outcome?.endsWith(scope)),
  );
  return (
    <div class="wk-stack">
      <div class="wk-row">
        {[0, 7, 30].map((n) => (
          <button
            class="wk-action"
            aria-pressed={days === n}
            onClick={() => {
              filter(n);
              more(12);
            }}
          >
            {n ? '近 ' + n + ' 天' : '全部时间'}
          </button>
        ))}
        <button class="wk-action wk-end" aria-label="刷新记录" onClick={() => refresh(tick + 1)}>
          <RefreshCw />
        </button>
        <button class="wk-action" onClick={history}>
          历史对局
          <ArrowRight />
        </button>
      </div>
      {error ? (
        <p role="alert">无法读取本地回放目录，请重试。</p>
      ) : !rows ? (
        <p>读取本地记录…</p>
      ) : (
        <>
          <section class="wk-paper wk-box">
            <Figures
              rows={[
                ['通关率', rate == null ? '—' : pct(rate)],
                ['通关', wins],
                ['止步', losses],
                ['未判定 / 未开局', unknown],
              ]}
            />
            <div class="lab-bar" aria-hidden="true">
              <i style={{ width: (100 * wins) / (matches.length || 1) + '%' }} />
              <i style={{ width: (100 * losses) / (matches.length || 1) + '%' }} />
            </div>
            <p>
              共 {matches.length} 条本地回放，按记录文件名统计。仅 {wins + losses}{' '}
              条有明确结局的记录计入通关率。
            </p>
          </section>
          <div class="wk-columns">
            <section class="wk-paper wk-box">
              <div class="wk-row">
                {['全部', '通关', '止步', '未判定'].map((x) => (
                  <button
                    class="wk-action"
                    aria-pressed={x === scope}
                    onClick={() => {
                      choose(x);
                      more(12);
                    }}
                  >
                    {x}
                  </button>
                ))}
              </div>
              {list.slice(0, limit).map((row) => (
                <button key={row.key} class="lab-match wk-row" onClick={() => review(row.detail!)}>
                  <strong>{row.title}</strong>
                  <span>{row.date}</span>
                  <b class="wk-end">{row.outcome ?? '未判定'}</b>
                  <ArrowRight />
                </button>
              ))}
              {!list.length && <p>此范围内暂无记录。</p>}
              {list.length > limit && (
                <button class="wk-action" onClick={() => more(limit + 12)}>
                  查看更多
                </button>
              )}
            </section>
            <section class="wk-paper wk-box">
              <h2>止步回合</h2>
              {rounds.map(([n, count]) => (
                <div class="wk-row">
                  <b>R{n}</b>
                  <div class="wk-meter">
                    <div style={{ width: (100 * count) / losses + '%' }} />
                  </div>
                  {count} 局
                </div>
              ))}
              {!rounds.length && <p>暂无明确止步回合。</p>}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
type Reading = { cycle: ControlStatus; ai: BenchState; live: Live; probe?: Probe; time: number };
function Health({ activity, navigate }: Props) {
  const [data, set] = useState<Reading>(),
    [error, fail] = useState(false),
    [tick, refresh] = useState(0),
    [auto, poll] = useState(true);
  const [log, record] = useState<string[]>([]);
  useEffect(() => {
    let done = false,
      timer = 0,
      checked = 0;
    async function read(probe?: Probe) {
      try {
        if (Date.now() - checked > 15000) {
          probe = undefined;
          checked = Date.now();
        }
        const [cycle, ai, live, env] = await Promise.all([
          window.hub.cycle('read'),
          window.hub.workbench('read'),
          window.hub.live(),
          probe ?? window.hub.probe().catch(() => undefined),
        ]);
        if (done) return;
        if (!live || !ai || !cycle) throw Error();
        const time = Date.now();
        set({ cycle, ai, live, probe: env, time });
        fail(false);
        const line = [
          live.message,
          ai.busy ? 'AI 运行中' : ai.phase === 'error' ? 'AI 启动失败' : '',
          cycle.tradeWaiting ? '等待交易确认' : cycle.message,
        ]
          .filter(Boolean)
          .join(' · ');
        record((last) =>
          last[0]?.slice(9) === line ? last : [clock(time) + ' ' + line, ...last].slice(0, 8),
        );
        probe = env;
      } catch {
        if (!done) fail(true);
      }
      if (!done && auto) timer = window.setTimeout(() => read(probe), 2500);
    }
    void read();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [auto, tick]);
  if (error || !data)
    return (
      <div class="wk-row" role="status">
        {error ? '无法读取工作台状态' : '正在检查运行环境…'}
        <button class="wk-action" onClick={() => refresh(tick + 1)}>
          重试
        </button>
      </div>
    );
  const { cycle, ai, live, probe } = data,
    s = ai.session;
  const status = {
    off: '未打开',
    boot: '正在启动',
    install: '正在准备',
    ready: '已就绪',
    closing: '正在退出',
    error: '启动异常',
  }[ai.phase];
  const waiting =
    cycle.tradeWaiting === 'refill'
      ? '等待装备补位'
      : cycle.tradeWaiting
        ? '等待交易确认'
        : cycle.tradeReady
          ? '已同步'
          : '暂无可用交易快照';
  const hint = !live.listening
    ? '如需使用实时数据，请从「实时」开启监听。'
    : live.stale || live.warning
      ? '数据已过期或缺失，请等监听恢复后再操作。'
      : s?.waiting
        ? '交易尚未确认，请勿重复操作。'
        : s?.phase === 'battle' || s?.ready === 'sent' || s?.ready === 'confirmed'
          ? '正在战斗或已就绪，请等下轮休整。'
          : live.midJoin
            ? '中途加入可能缺少开局信息，部分分析需等下一局。'
            : live.message;
  return (
    <div class="wk-stack">
      <div class="wk-row">
        <strong>
          {activity === 'assistant'
            ? '完整工作台已打开'
            : activity
              ? '任务运行中 · F9 急停'
              : '当前无自动任务'}
        </strong>
        <span class="wk-end">{clock(data.time)}</span>
        <button class="wk-action" aria-pressed={auto} onClick={() => poll(!auto)}>
          自动更新
        </button>
        <button class="wk-action" onClick={() => refresh(tick + 1)}>
          <RefreshCw />
          重新检测
        </button>
      </div>
      <section class="wk-paper wk-box">
        <h2>{hint}</h2>
        <Figures
          rows={[
            ['游戏窗口', !probe ? '未知' : probe.game ? '已找到' : '未找到'],
            ['后台监听', live.listening ? '已开启' : '未开启'],
            ['数据帧', fmt(live.frames)],
            ['最近接收', live.age == null ? '—' : live.age + ' 秒前'],
          ]}
        />
        <p>
          {probe
            ? [probe.npcap ? 'Npcap' : '', probe.etw ? 'ETW' : ''].filter(Boolean).join(' / ') ||
              '没有检测到可用的监听方式'
            : '环境检测失败'}{' '}
          · {live.message}
        </p>
      </section>
      <div class="wk-columns lab-pair">
        <section class="wk-paper wk-box">
          <div class="wk-row">
            <h2>AI 代打</h2>
            <button class="wk-action wk-end" onClick={() => navigate(12)}>
              打开作战台
              <ArrowRight />
            </button>
          </div>
          <div class="wk-row">
            原版作战台<b class="wk-end">{ai.busy ? '运行中' : ai.blocked ? '其他任务占用' : status}</b>
          </div>
          <div class="wk-row">
            Ban 位
            <b class="wk-end">
              {s?.bans ? [...s.bans.core, ...s.bans.extra].join('、') || '未禁用' : '尚未同步'}
            </b>
          </div>
          <p>
            {ai.phase === 'error'
              ? '请在作战台检查版本与模型安装状态。'
              : s?.round
                ? '第 ' +
                  s.round +
                  ' 回合 · ' +
                  (s.play === 'coop' ? '联机' : s.play === 'solo' ? '单人' : '模式待同步')
                : '等待实时对局信息'}
          </p>
        </section>
        <section class="wk-paper wk-box">
          <div class="wk-row">
            <h2>自动倒转</h2>
            <button class="wk-action wk-end" onClick={() => navigate(13)}>
              打开倒转
              <ArrowRight />
            </button>
          </div>
          <div class="wk-row">
            执行环境
            <b class="wk-end">
              {activity === 'assistant'
                ? '完整工作台已打开'
                : cycle.busy
                  ? '运行中'
                  : cycle.blocked
                    ? '其他任务占用'
                    : cycle.ready
                      ? '已就绪'
                      : '缺少运行组件'}
            </b>
          </div>
          <div class="wk-row">
            买卖监听<b class="wk-end">{waiting}</b>
          </div>
          <p>{cycle.message || '请用管理员方式启动卫戍终端。'}</p>
        </section>
      </div>
      <section class="wk-paper wk-box">
        <h2>本页状态变化</h2>
        {log.map((line) => (
          <p>{line}</p>
        ))}
      </section>
    </div>
  );
}
