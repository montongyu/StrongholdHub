import { useEffect, useRef, useState } from 'preact/hooks';
import { Pin, RotateCcw, X, ChevronDown } from 'lucide-preact';
import { browseRow } from './motion';
import { Picker } from './finder';
import type { Catalog } from './dps-worker';
import type { CalcInput, CalcResult } from '../../vendor/stronghold-dps/engine/types';
import type { Position } from '../../src/hub/state';
import { Tier } from './tier';
import './dps.css';

type Operator = Catalog['operators'][number];
type Reply = {
  seq: number;
  ranking?: { id: string; name: string; dps: number; approx: boolean }[];
  result?: CalcResult;
  error?: string;
};
const format = (value: number) =>
  Number.isFinite(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) : '—';
const portrait = (id: string) => '../../../assets/operator-avatars/' + encodeURIComponent(id) + '.png';
export const defaults = (op: Operator): CalcInput => ({
  charId: op.id,
  tier: 'a',
  skillId: op.skills[op.defaultSkill].id,
  bossId: 'boss_1',
  modeId: 'mode_single_17',
  equips: [],
  bonds: [],
  potential: 5,
  cultivation: 2060,
  durationSec: 180,
});
function Face({ op, tier }: { op: Operator; tier?: number }) {
  const [broken, fail] = useState('');
  return (
    <span class="face">
      {broken === op.id ? (
        op.name.slice(0, 1)
      ) : (
        <img src={portrait(op.id)} alt="" onError={() => fail(op.id)} />
      )}
      <Tier value={tier ?? op.tier} />
    </span>
  );
}
export type DpsTarget = { av: string; name: string };
export function Dps({ v, target }: { v?: Position | null; target?: DpsTarget }) {
  const [catalog, set] = useState<Catalog>();
  const [failed, fail] = useState(false);
  const [skip, skipTarget] = useState(false);
  const worker = useRef<Worker | null>(null);
  useEffect(() => {
    const w = new Worker(new URL('./dps-worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e) => set(e.data.catalog);
    w.onerror = () => fail(true);
    return () => w.terminate();
  }, []);
  return (
    <section class="tool-page change-view dps">
      {failed ? (
        <p role="alert">计算器载入失败，请重新打开本页。</p>
      ) : catalog && worker.current ? (
        target && !skip && !catalog.operators.some((o) => o.id === target.av && o.name === target.name) ? (
          <p role="alert">
            当前 DPS 数据未收录{target.name}。
            <button class="text" onClick={() => skipTarget(true)}>
              打开默认计算器
            </button>
          </p>
        ) : (
          <Lab v={v} data={catalog} worker={worker.current} requested={target} />
        )
      ) : (
        <p role="status">正在载入计算器…</p>
      )}
    </section>
  );
}
function Lab({
  data,
  worker,
  v,
  requested,
}: {
  data: Catalog;
  worker: Worker;
  v?: Position | null;
  requested?: DpsTarget;
}) {
  const { operators, bosses, modes, items, bonds } = data;
  const initial =
    operators.find((o) => o.id === requested?.av && o.name === requested?.name) ??
    operators.find((o) => o.id === v?.board[0]?.av) ??
    operators.find((o) => o.name === '陨星')!;
  const [input, set] = useState<CalcInput>(() => defaults(initial));
  const [pin, save] = useState<{ dps: number; name: string; target: string; config: CalcInput }>();
  const [reply, receive] = useState<Reply>();
  const seq = useRef(0);
  const report = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = ++seq.current;
    worker.onmessage = ({ data }: { data: Reply }) => {
      if (data.seq === id) receive(data);
    };
    const timer = setTimeout(() => worker.postMessage({ input, seq: id }), 75);
    return () => clearTimeout(timer);
  }, [input]);
  const op = operators.find((o) => o.id === input.charId)!;
  const boss = bosses.find((b) => b.id === input.bossId)!;
  const target = [boss.id, input.modeId, input.durationSec].join('/');
  const result = reply?.result;
  const ranking = reply?.ranking ?? [];
  const dps = result ? result.totalDamage.value / result.totalDamage.durationSec : 0;
  function update(p: Partial<CalcInput>) {
    if (p.bossId || p.modeId || p.durationSec || p.bossMechanics) save(undefined);
    if (p.bossId) p.bossMechanics = undefined;
    receive(undefined);
    set({ ...input, ...p });
  }
  const select = (o: Operator) =>
    update({
      charId: o.id,
      skillId: o.skills[o.defaultSkill].id,
      uniEquipId: null,
      diyShopLevel: 6,
      equips: input.equips.slice(0, o.slots[input.tier]),
    });
  const field = operators.filter((o) => v?.board.some((u) => u.av === o.id));
  const names = operators.slice().sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  const issues = result
    ? [...new Set([...(result.assumptions ?? []), ...result.notes, ...result.caveats])]
    : [];
  const showPin = pin && pin.target === target;
  const delta = pin ? dps - pin.dps : 0;
  const skill = op.skills.find((s) => s.id === input.skillId)!;
  const setTier = (tier: 'a' | 'b') => update({ tier, equips: input.equips.slice(0, op.slots[tier]) });
  const patchBond = (id: string, p: Partial<CalcInput['bonds'][number]>) =>
    update({ bonds: input.bonds.map((b) => (b.bondId === id ? { ...b, ...p } : b)) });
  return (
    <>
      <div class="tool-title">
        <h1>DPS 计算器</h1>
        <button
          class="text"
          onClick={() => {
            save(undefined);
            receive(undefined);
            set(defaults(op));
          }}
        >
          <RotateCcw />
          重置参数
        </button>
      </div>
      <button
        class="quick-result"
        onClick={() =>
          report.current?.scrollIntoView({
            block: 'nearest',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          })
        }
      >
        理论 DPS <strong>{result ? format(dps) : '—'}</strong>
        <ChevronDown />
      </button>
      <div class="lab-grid">
        <div class="lab-input">
          {field.length > 0 && (
            <div class="dps-picker">
              <b>场上干员</b>
              <div
                class="shortcuts"
                role="group"
                aria-label="场上干员"
                onKeyDown={browseRow}
                data-scroll-pane
              >
                {field.map((o) => (
                  <button
                    key={o.id}
                    aria-pressed={op === o}
                    title={o.name}
                    aria-label={o.name}
                    onClick={() => {
                      if (o !== op) select(o);
                    }}
                  >
                    <Face op={o} />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div class="build-row">
            <div class="op-choice">
              <Face op={op} tier={op.diy ? input.diyShopLevel : op.tier} />
              <Picker
                label="干员"
                value={op.id}
                items={names.map((o) => ({
                  id: o.id,
                  label: o.name,
                  keywords: o.id,
                  icon: <Face op={o} />,
                  hint: field.includes(o) ? <b>场上</b> : null,
                  run: () => select(o),
                }))}
              />
            </div>
            <div class="segments" role="group" aria-label="干员状态" onKeyDown={browseRow}>
              {(['a', 'b'] as const).map((t) => (
                <button aria-pressed={input.tier === t} onClick={() => setTier(t)}>
                  {t === 'a' ? '普通' : '精锐'}
                </button>
              ))}
            </div>
          </div>
          <label>
            技能
            <select value={input.skillId} onChange={(e) => update({ skillId: e.currentTarget.value })}>
              {op.skills.map((s) => (
                <option value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          {op.diy && (
            <label>
              自选费用阶
              <select
                value={input.diyShopLevel ?? 6}
                onChange={(e) => update({ diyShopLevel: +e.currentTarget.value })}
              >
                <option value="5">V</option>
                <option value="6">VI</option>
              </select>
            </label>
          )}
          {input.tier === 'b' && op.modules.length > 0 && (
            <label>
              模组
              <select
                value={input.uniEquipId ?? op.defaultModule ?? ''}
                onChange={(e) => update({ uniEquipId: e.currentTarget.value })}
              >
                {!op.defaultModule && <option value="">默认</option>}
                {op.modules.map((m) => (
                  <option value={m.uniEquipId}>{m.name}</option>
                ))}
              </select>
            </label>
          )}
          <div class="cultivation-row">
            <label>
              练度
              <select
                value={input.cultivation}
                onChange={(e) => update({ cultivation: +e.currentTarget.value })}
              >
                {['未精英化', '精一', '精二', '精二 60 级'].map((n, i) => (
                  <option value={[1, 1001, 2001, 2060][i]}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              潜能
              <select value={input.potential} onChange={(e) => update({ potential: +e.currentTarget.value })}>
                {Array.from({ length: 6 }, (_, i) => (
                  <option value={i}>{i + 1} 潜</option>
                ))}
              </select>
            </label>
          </div>
          <h2>装备与盟约</h2>
          {Array.from({ length: op.slots[input.tier] }, (_, i) => (
            <div class="gear-choice" key={i}>
              装备 {i + 1}
              <Picker
                label={'装备 ' + (i + 1)}
                value={input.equips[i] ?? ''}
                items={[{ id: '', name: '无' }, ...items].map((it) => ({
                  id: it.id,
                  label: it.name,
                  run: () => {
                    const equips = [...input.equips];
                    equips[i] = it.id;
                    update({ equips: equips.filter(Boolean) });
                  },
                }))}
              />
            </div>
          ))}
          <label>
            盟约
            <select
              aria-label="添加盟约"
              value=""
              onChange={(e) => {
                const b = bonds.find((b) => b.id === e.currentTarget.value);
                if (b) update({ bonds: [...input.bonds, { bondId: b.id, activeChars: b.count, stacks: 0 }] });
                e.currentTarget.value = '';
              }}
            >
              <option value="">添加盟约</option>
              {bonds
                .filter((b) => !input.bonds.some((row) => row.bondId === b.id))
                .map((b) => (
                  <option value={b.id}>{b.name}</option>
                ))}
            </select>
          </label>
          {v?.gameVersion === 'V3_1_1' &&
            v.mySeat &&
            (!v.viewingSeat || v.viewingSeat === v.mySeat) &&
            v.bonds.length > 0 && (
              <button
                class="text"
                onClick={() =>
                  update({
                    bonds: v.bonds
                      .filter((b) => bonds.some((o) => o.id === b.id))
                      .map((b) => ({ bondId: b.id, activeChars: b.count, stacks: b.stackCount ?? 0 })),
                  })
                }
              >
                载入第 {v.round} 回合盟约
              </button>
            )}
          {input.bonds.map((b) => {
            const def = bonds.find((d) => d.id === b.bondId)!;
            return (
              <div class="lab-bond" key={b.bondId}>
                <strong>{def.name}</strong>
                <select
                  aria-label={def.name + '人数'}
                  value={b.activeChars}
                  onChange={(e) => patchBond(b.bondId, { activeChars: +e.currentTarget.value })}
                >
                  {Array.from({ length: Math.max(10, b.activeChars) }, (_, i) => (
                    <option value={i + 1}>{i + 1} 人</option>
                  ))}
                </select>
                <label>
                  <input
                    aria-label={def.name + '层数'}
                    type="number"
                    min="0"
                    max="999"
                    value={b.stacks}
                    onInput={(e) => {
                      const n = Math.min(999, Math.max(0, Math.floor(+e.currentTarget.value)));
                      e.currentTarget.value = String(n);
                      patchBond(b.bondId, { stacks: n });
                    }}
                  />{' '}
                  层
                </label>
                <button
                  aria-label={'移除' + def.name}
                  onClick={() => update({ bonds: input.bonds.filter((row) => row !== b) })}
                >
                  <X />
                </button>
              </div>
            );
          })}
        </div>
        <div class="lab-output">
          <div class="lab-target">
            <div class="enemy-controls">
              <label>
                目标
                <select value={input.bossId} onChange={(e) => update({ bossId: e.currentTarget.value })}>
                  {bosses.map((b) => (
                    <option value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
              <label>
                规程
                <select value={input.modeId} onChange={(e) => update({ modeId: e.currentTarget.value })}>
                  {modes.map((m) => (
                    <option value={m.modeId}>{m.name}</option>
                  ))}
                </select>
              </label>
            </div>
            {boss.mechanics.length > 0 && (
              <div class="mechanics">
                {boss.mechanics.map((m) => (
                  <button
                    title={m.desc}
                    aria-pressed={input.bossMechanics?.[m.id] ?? m.defaultOn}
                    onClick={() =>
                      update({
                        bossMechanics: {
                          ...input.bossMechanics,
                          [m.id]: !(input.bossMechanics?.[m.id] ?? m.defaultOn),
                        },
                      })
                    }
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            )}
            <div class="resist">
              <span>生命 {format(boss.hp[input.modeId])}</span>
              <span>基础防御 {boss.def}</span>
              <span>法抗 {boss.res}</span>
            </div>
          </div>
          <div class="lab-report" ref={report}>
            <div class="segments" role="group" aria-label="时长" onKeyDown={browseRow}>
              {[30, 60, 120, 180].map((sec) => (
                <button aria-pressed={input.durationSec === sec} onClick={() => update({ durationSec: sec })}>
                  {sec} 秒
                </button>
              ))}
            </div>
            <div class="line">
              <div>
                理论 DPS
                <strong class="dps-num" role="status">
                  {result ? format(dps) : '—'}
                </strong>
              </div>
              <button
                class="text"
                disabled={!result}
                onClick={() =>
                  save(
                    pin
                      ? undefined
                      : {
                          dps,
                          name: op.name + ' · ' + skill.name + (input.tier === 'b' ? ' · 精锐' : ' · 普通'),
                          target,
                          config: input,
                        },
                  )
                }
              >
                <Pin />
                {pin ? '取消对比' : '固定对比'}
              </button>
            </div>
            {showPin && (
              <div class="pinned">
                <span>
                  {pin.name}
                  <b>{format(pin.dps)}</b>
                </span>
                {result && (
                  <strong class={delta < 0 ? 'lower' : delta > 0 ? 'higher' : ''}>
                    {delta > 0 ? '+' : ''}
                    {format(delta)}
                    {pin.dps > 0 && (
                      <span>
                        （{delta > 0 ? '+' : ''}
                        {format((delta * 100) / pin.dps)}%）
                      </span>
                    )}
                  </strong>
                )}
                <button
                  disabled={pin.config === input}
                  onClick={() => {
                    receive(undefined);
                    set(pin.config);
                  }}
                >
                  <RotateCcw />
                  恢复参数
                </button>
              </div>
            )}
            {reply?.error && <p role="alert">{reply.error}</p>}
            {result && (
              <>
                <div class="lab-totals">
                  <span>
                    总伤害<b>{format(result.totalDamage.value)}</b>
                  </span>
                  <span>
                    击杀用时
                    <b>
                      {result.killTimeSec <= result.totalDamage.durationSec
                        ? format(result.killTimeSec) + ' 秒'
                        : '未在时限内击杀'}
                    </b>
                  </span>
                </div>
                {[result.normal, result.skill].map(
                  (phase, i) =>
                    phase && (
                      <div class="phase-row">
                        {i ? '技能期' : '常态'}
                        <span>
                          <i
                            style={{
                              width:
                                Math.min(
                                  100,
                                  (100 * phase.dps) / Math.max(result.normal.dps, result.skill?.dps ?? 0, 1),
                                ) + '%',
                            }}
                          />
                        </span>
                        {format(phase.dps)}
                      </div>
                    ),
                )}
                {ranking.length > 1 && (
                  <section class="skill-compare" aria-label="同配置技能对比">
                    <h2>
                      技能对比<span>理论 DPS</span>
                    </h2>
                    {ranking.map((s) => (
                      <button
                        key={s.id}
                        aria-pressed={input.skillId === s.id}
                        onClick={() => {
                          if (s.id !== input.skillId) update({ skillId: s.id });
                        }}
                      >
                        <span>{s.name}</span>
                        <span class="bar">
                          <i
                            style={{
                              width: Math.max(0, (100 * s.dps) / Math.max(1, ranking[0].dps)) + '%',
                            }}
                          />
                        </span>
                        <b>
                          {s.approx ? '≈ ' : ''}
                          {format(s.dps)}
                        </b>
                      </button>
                    ))}
                  </section>
                )}
                <details>
                  <summary>{result.accuracy === 'approx' ? '近似计算' : '计算条件'} · V3_1_1</summary>
                  <p>
                    单干员理论伤害，按所选参数计算。选择阵容头像只切换角色和默认技能。击杀用时仅展示所选时长内的结果。
                  </p>
                  {boss.mechanics.map((m) => (
                    <p>
                      {m.name} · {m.desc}
                    </p>
                  ))}
                  {issues.map((note) => (
                    <p>{note}</p>
                  ))}
                </details>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
