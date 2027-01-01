import { useEffect, useMemo, useState } from 'preact/hooks';
import { Lock, Unlock, X } from 'lucide-preact';
import { Picker } from './finder';
import { defaults } from './dps';
import type { Catalog } from './dps-worker';
import type { CalcResult } from '../../vendor/stronghold-dps/engine/types';
import { outfits, unreserved, type Piece } from './workshop-model';
import type { Tools } from './workshop';
import { Art } from './workshop-art';

type Props = Tools & { target?: Piece };
type Row = {
  equips: string[];
  dps: number;
  atk: number;
  attackSpeed: number;
  cycle: CalcResult['cycle'];
  skill?: number;
  approx: boolean;
  notes: string[];
};
const num = (x?: number) =>
  x != null && Number.isFinite(x) ? x.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) : '—';

export function Equipment(props: Props) {
  const [ready, set] = useState<{ worker: Worker; data: Catalog }>();
  const [error, fail] = useState(false);
  useEffect(() => {
    const w = new Worker(new URL('./dps-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => set({ worker: w, data: e.data.catalog });
    w.onerror = () => fail(true);
    return () => w.terminate();
  }, []);
  if (error) return <p role="alert">配装引擎加载失败，请重新打开。</p>;
  if (!ready) return <p role="status">载入装备数据…</p>;
  return <Lab {...props} {...ready} />;
}
function Lab({
  r,
  data,
  worker,
  snap,
  draft,
  change,
  target,
  navigate,
  v,
  say,
  open,
  version,
}: Props & { data: Catalog; worker: Worker }) {
  const { operators, items, bosses, modes } = data;
  const available = useMemo(() => items.filter((i) => r.gear.has(i.id)), [items, r]);
  const supported = (id: string) => available.some((i) => i.id === id);
  const init =
    operators.find((o) => o.id === (target?.id ?? v?.board[0]?.av)) ??
    operators.find((o) => o.name === '陨星') ??
    operators[0];
  const [input, set] = useState(() => ({
    ...defaults(init),
    tier: target?.elite ? ('b' as const) : ('a' as const),
  }));
  const [pool, choose] = useState<string[]>(() =>
    target?.items.some(supported)
      ? target.items.filter(supported)
      : ['维式重锤', '精准狙击镜', '炎国短刀', '叙拉古正装'].flatMap(
          (name) => available.find((i) => i.name.startsWith(name))?.id ?? [],
        ),
  );
  const [locked, lock] = useState<number[]>([]);
  const [stock, mark] = useState(false);
  const [expanded, expand] = useState(false);
  const op = operators.find((o) => o.id === input.charId)!;
  const slots = op.slots[input.tier];
  const builds = useMemo(() => {
    const result = outfits(
      pool.filter((_, i) => locked.includes(i)),
      pool.filter((_, i) => !locked.includes(i)),
      slots,
    );
    if (locked.length) result.unshift([]);
    return result;
  }, [pool, locked, slots]);
  const job = useMemo(() => ({ input, builds }), [input, builds]);
  const [result, show] = useState<{ job: typeof job; rows: Row[] }>();
  useEffect(() => {
    const seq = ++sequence;
    worker.onmessage = (e) => {
      if (e.data.seq === seq) show({ job, rows: e.data.rows ?? [] });
    };
    const timer = setTimeout(() => worker.postMessage({ ...job, seq }), 90);
    expand(false);
    return () => clearTimeout(timer);
  }, [job]);
  const rows = result?.job === job ? result.rows : undefined;
  const baseline = rows?.find((x) => x.equips.length === 0);
  const ranked = rows
    ?.filter((x) => x.equips.length > 0)
    .sort((a, b) => b.dps - a.dps || a.equips.length - b.equips.length);
  function replace(list: string[], inventory = false) {
    choose(list.slice(0, 10));
    lock([]);
    mark(inventory);
    say(list.length > 10 ? '仅加入前 10 件，可移除后手动补选' : '');
  }
  const held = (target ? unreserved(draft, snap) : snap.bag).filter(supported);
  const onBoard = snap.draft.units.find((p) => p.id === op.id && p.pos < 45);
  const selected =
    target &&
    draft.units.find((p) => p.pos === target.pos && p.id === op.id && p.elite === (input.tier === 'b'));
  const describe = (id: string) => items.find((i) => i.id === id)!.coverage;
  return (
    <div class="wk-columns wk-compare">
      <div class="wk-stack">
        <div class="wk-box wk-paper">
          <div class="wk-row">
            <Art a={r.db.byId.get(op.id)} />
            <Picker
              label="干员"
              value={op.id}
              items={operators.map((o) => ({
                id: o.id,
                label: o.name,
                icon: <Art a={r.db.byId.get(o.id)} />,
                run: () => {
                  set({ ...input, charId: o.id, skillId: o.skills[o.defaultSkill].id });
                  lock([]);
                },
              }))}
            />
            <button
              class="wk-action"
              aria-pressed={input.tier === 'b'}
              onClick={() => {
                set({ ...input, tier: input.tier === 'a' ? 'b' : 'a' });
                lock([]);
              }}
            >
              精锐
            </button>
          </div>
          <div class="wk-row">
            {op.skills.map((s) => (
              <button
                class="wk-action"
                aria-pressed={s.id === input.skillId}
                onClick={() => set({ ...input, skillId: s.id })}
              >
                {s.name}
              </button>
            ))}
          </div>
          <div class="wk-row">
            <select
              aria-label="首领"
              value={input.bossId}
              onChange={(e) => set({ ...input, bossId: e.currentTarget.value })}
            >
              {bosses.map((b) => (
                <option value={b.id}>{b.name}</option>
              ))}
            </select>
            <select
              aria-label="模式"
              value={input.modeId}
              onChange={(e) => set({ ...input, modeId: e.currentTarget.value })}
            >
              {modes.map((m) => (
                <option value={m.modeId}>{m.name}</option>
              ))}
            </select>
            <select
              aria-label="时长"
              value={input.durationSec}
              onChange={(e) => set({ ...input, durationSec: Number(e.currentTarget.value) })}
            >
              {[30, 60, 120, 180].map((n) => (
                <option value={n}>{n} 秒</option>
              ))}
            </select>
          </div>
          {target && (!selected || target.items.some((i) => !supported(i))) && (
            <p role="status">草稿干员、形态或部分装备与当前计算条件不一致，仅比较已收录装备。</p>
          )}
        </div>
        <div class="wk-box wk-paper">
          <div class="wk-row">
            <h2>
              {stock ? '闲置装备快照' : '候选装备'} · {pool.length}/10
            </h2>
            <button class="wk-action wk-end" disabled={!pool.length} onClick={() => replace([])}>
              清空
            </button>
          </div>
          <div class="wk-row">
            <button class="wk-action" disabled={!held.length} onClick={() => replace(held, true)}>
              导入闲置 {held.length}
            </button>
            <button
              class="wk-action"
              disabled={!onBoard?.items.some(supported)}
              onClick={() => replace(onBoard!.items.filter(supported))}
            >
              导入身上装备
            </button>
          </div>
          {pool.map((id, i) => {
            const a = r.gear.get(id)!;
            const pinned = locked.includes(i),
              status = describe(id);
            const other = a.id === id ? a.upgradeId : a.id;
            return (
              <div class="wk-row wk-item">
                <button aria-label={a.name + '详情'} onClick={() => open(a.id)}>
                  <Art a={a} />
                </button>
                <span title={status.reason}>
                  {a.name}
                  <small>{status.status}</small>
                </span>
                <button
                  class="wk-action wk-end"
                  disabled={!other || !supported(other)}
                  aria-pressed={id !== a.id}
                  onClick={() => {
                    choose(pool.map((x, j) => (i === j ? other! : x)));
                    mark(false);
                  }}
                >
                  进阶
                </button>
                <button
                  class="wk-action"
                  aria-label={(pinned ? '解锁' : '锁定') + a.name}
                  aria-pressed={pinned}
                  disabled={!pinned && locked.length >= slots}
                  onClick={() => lock(pinned ? locked.filter((j) => j !== i) : [...locked, i])}
                >
                  {pinned ? <Lock /> : <Unlock />}
                </button>
                <button
                  class="wk-action"
                  aria-label={'移除' + a.name}
                  onClick={() => {
                    choose(pool.filter((_, j) => j !== i));
                    lock(locked.filter((j) => j !== i).map((j) => (j > i ? j - 1 : j)));
                  }}
                >
                  <X />
                </button>
              </div>
            );
          })}
          {pool.length < 10 && (
            <Picker
              label="候选装备"
              value=""
              items={[
                { id: '', label: '添加候选装备', run: () => {} },
                ...available.map((i) => ({
                  id: i.id,
                  label: r.title(i.id),
                  hint: i.coverage.status,
                  icon: <Art a={r.gear.get(i.id)} />,
                  run: () => {
                    choose([...pool, i.id]);
                    mark(false);
                  },
                })),
              ]}
            />
          )}
          <p>
            装备槽 {slots} 个，已锁 {locked.length} 件。每次添加代表一件，锁定后所有方案都会携带。
          </p>
        </div>
      </div>
      <div class="wk-stack" aria-live="polite">
        <div class="wk-paper wk-box">
          <div class="wk-row">
            <h2>配装对比</h2>
            {baseline && <strong class="wk-end">空装 {num(baseline.dps)} DPS</strong>}
          </div>
          <p>
            V3.1.1 单体模型 · 满潜 · 精二 60 级 · 无额外盟约{version === 'V3_1' ? ' · 与本局版本不同' : ''}
          </p>
          {!rows ? (
            <p>正在试算 {builds.length} 组…</p>
          ) : (
            <>
              {rows.length < builds.length && (
                <p role="status">{builds.length - rows.length} 组无法计算，已排除。</p>
              )}
              {!ranked?.length && <p>添加候选装备以比较输出。</p>}
              {ranked?.slice(0, expanded ? undefined : 6).map((row, i) => {
                const { equips, dps, cycle } = row;
                const statuses = equips.map(describe);
                const delta = baseline?.dps ? 100 * (dps / baseline.dps - 1) : undefined;
                return (
                  <details class="wk-result" key={equips.join(',')} open={i === 0}>
                    <summary>
                      <span>
                        {equips.map((id) => (
                          <Art a={r.gear.get(id)} />
                        ))}
                      </span>
                      <span>
                        {equips.map(r.title).join(' + ')}
                        <small>
                          {row.approx || statuses.some((s) => s.status === '部分' || s.status === '未建模')
                            ? '近似 · '
                            : ''}
                          {delta != null ? (delta >= 0 ? '+' : '') + num(delta) + '%' : '无基准'}
                        </small>
                      </span>
                      <strong>
                        {num(dps)} <small>DPS</small>
                      </strong>
                    </summary>
                    <div class="wk-meter">
                      <div style={{ width: (100 * dps) / Math.max(1, ranked[0].dps) + '%' }} />
                    </div>
                    <div class="wk-row">
                      攻击 {num(row.atk)} · 攻速 {num(row.attackSpeed)} · 技能 DPS {num(row.skill)}
                    </div>
                    {cycle && (
                      <p>
                        回转 {num(cycle.spRecoverSec)} 秒 · 持续 {num(cycle.skillDurationSec)} 秒
                      </p>
                    )}
                    <details>
                      <summary>效果与假设</summary>
                      {statuses.map((s, j) => (
                        <p>
                          {r.title(equips[j])} · {s.status} · {s.reason}
                        </p>
                      ))}
                      {row.notes.map((n) => (
                        <p>{n}</p>
                      ))}
                    </details>
                    {selected && equips.length <= r.slots(selected) && (
                      <button
                        class="wk-action wk-apply"
                        onClick={() => {
                          change({
                            ...draft,
                            units: draft.units.map((p) => (p === selected ? { ...p, items: equips } : p)),
                          });
                          navigate(18);
                        }}
                      >
                        替换草稿中{op.name}的装备
                      </button>
                    )}
                  </details>
                );
              })}
              {!!ranked && ranked.length > 6 && (
                <button class="wk-action" onClick={() => expand(!expanded)}>
                  {expanded ? '收起' : '展开全部 ' + ranked.length + ' 组'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
let sequence = 0;
