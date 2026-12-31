import { useState, useMemo } from 'preact/hooks';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  History,
  LockKeyhole,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Radio,
  Repeat2,
} from 'lucide-preact';
import { keepKey, opportunities, preview } from '../../src/hub/cycle';
import { lineupSeed, type Action } from '../../src/hub/presets';
import { useBook } from './keep';
import { Presets } from './presets';
import { blocked } from '../../src/hub/market';
import { basket } from '../../src/hub/basket';
import type { Position, Recording } from '../../src/hub/state';
import type { Live } from '../../src/hub/live';
import type { Market } from '../../src/hub/market-catalog';
import type { CycleCatalog } from '../../src/hub/cycle-catalog';
import { Tier } from './tier';
import { Roll } from './motion';
import './cycle.css';

type Source = { live: Live | null } | { rec: Recording | null; index: number; jump: (index: number) => void };
type Props = {
  history: () => void;
  initial?: { state: Position; i: number };
  source: Source;
  back: () => void;
  reserve: number;
  setReserve: (n: number) => void;
  locks: number[];
};
type Product = { name: string; av?: string; tier: number; id: number };
function Face({ op }: { op: Product }) {
  const [broken, fail] = useState('');
  const path =
    '../../../assets/' +
    (op.av ? 'operator-avatars/' : 'equipment-icons/') +
    encodeURIComponent(op.av || op.name) +
    '.png';
  return (
    <span class={'face' + (op.av ? '' : ' gear')}>
      {broken === path ? op.name[0] : <img src={path} alt="" onError={() => fail(path)} />}
      <Tier value={op.tier} />
    </span>
  );
}
export function CyclePage(props: Props) {
  const { source, back } = props;
  const live = 'live' in source ? source.live : null;
  const data = 'rec' in source ? source.rec : live;
  const v = 'rec' in source ? source.rec?.steps[source.index]?.state : live?.state;
  const waiting =
    'rec' in source
      ? ''
      : !live?.listening || live.stale || live.warning || !v
        ? '等待实时货架同步'
        : blocked(v, live.market) || (v.pendingCommand ? '等待选择完成' : '');
  return (
    <section class="tool-page change-view cycle">
      <div class="tool-title">
        <h1>倒转预览</h1>
        <button class="text" onClick={back}>
          <ArrowLeft />
          回棋盘
        </button>
      </div>
      {!waiting && v && data?.market && data.cycle ? (
        <Desk key={data.market.version} {...props} v={v} m={data.market} c={data.cycle} />
      ) : (
        <div class="empty" role="status">
          {waiting || ('live' in source ? '等待本局倒转规则同步' : '请选择包含开局资料的回放。')}
        </div>
      )}
    </section>
  );
}
function Desk({
  initial,
  history,
  source,
  v,
  m,
  c,
  locks,
  reserve,
  setReserve,
}: Props & { v: Position; m: Market; c: CycleCatalog }) {
  const rec = 'rec' in source ? source.rec : null;
  const index = 'rec' in source ? source.index : -1;
  const { book, apply } = useBook(m.version, () => {
    filter(false);
    focus(undefined);
    setOmit(undefined);
    pick(0);
    search('');
  });
  const keep = book?.entries[book.active].keep;
  const [failed, fail] = useState('');
  const [tab, pick] = useState(0);
  const [query, search] = useState('');
  // A refreshed shop can reuse every slot number. Selection belongs to one snapshot only.
  const [selection, focus] = useState<Props['initial']>(initial);
  const policy = useMemo(() => ({ keep: keep ?? [], locks, reserve }), [keep, locks, reserve]);
  const [onlyKeep, filter] = useState(false);
  const [batch, setBatch] = useState(false);
  const [omit, setOmit] = useState<{ state: Position; slots: number[] }>();
  const excluded = useMemo(() => (omit?.state === v ? omit.slots : []), [omit, v]);
  const group = useMemo(
    () => (batch ? basket(v, m, c, policy, excluded) : null),
    [batch, v, m, c, policy, excluded],
  );
  const hits = useMemo(
    () => (rec && keep ? opportunities(rec.steps, m, c, policy, onlyKeep) : []),
    [rec, m, c, policy, onlyKeep],
  );
  const before = hits.filter((h) => h.index < index).at(-1)?.index,
    after = hits.find((h) => h.index > index)?.index;
  const { rows, defaults, reason } = preview(v, m, c, policy);
  const active =
    (selection?.state === v ? rows.find((r) => r.cell.i === selection.i) : undefined) ?? defaults;
  const all = useMemo(
    () => [
      ...m.cards
        .filter((o) => !o.personal && !o.substitute)
        .map((o) => ({ ...o, key: keepKey('char', o.id), item: false })),
      ...c.gear.map((o) => ({ ...o, key: keepKey('item', o.id), item: true, traits: [] as string[] })),
    ],
    [m, c],
  );
  if (!keep || !book)
    return (
      <div role="alert" class="empty">
        保留名单无法读取，已暂停预览并保留原档案。
      </div>
    );
  const saved = all.filter((o) => keep.includes(o.key));
  const visible = all.filter(
    (o) =>
      (tab === 2 ? keep.includes(o.key) : tab === Number(o.item)) &&
      [o.name, ...o.traits].some((n) => n.toLowerCase().includes(query.trim().toLowerCase())),
  );
  function change(action: Action) {
    const next = apply(action);
    if (typeof next === 'string') return next;
    if (!all.some((o) => next.entries[next.active].keep.includes(o.key))) filter(false);
    if (action.kind !== 'toggle' && action.kind !== 'rename') {
      search('');
      focus(undefined);
      setOmit(undefined);
      if (!next.entries[next.active].keep.length && tab === 2) pick(0);
      if (action.kind === 'create' && action.keep?.length) pick(2);
    }
    fail('');
    return '';
  }
  function toggle(key: string) {
    fail(change({ kind: 'toggle', key }));
  }
  function go(i: number | undefined) {
    if (i == null || !('jump' in source)) return;
    focus(undefined);
    source.jump(i);
  }
  const movable = active && all.some((o) => o.key === active.key);
  const protectedNow = !!active && keep.includes(active.key);
  const time = rec ? Math.floor(rec.steps[index].time / 1000) : 0;
  const count = rows.filter((r) => r.kind !== 'pass').length;
  return (
    <>
      <div class="cycle-strip">
        {rec ? (
          <div class="cycle-controls">
            <button aria-label="上一个机会" disabled={before == null} onClick={() => go(before)}>
              <ChevronLeft />
            </button>
            <select
              aria-label="选择回放机会"
              value={index}
              onChange={(e) => go(Number(e.currentTarget.value))}
            >
              {!hits.some((h) => h.index === index) && (
                <option value={index}>
                  第 {v.round} 回合 · {hits.length ? '当前' : '无匹配机会'}
                </option>
              )}
              {hits.map(({ index: i, name }) => {
                const s = rec.steps[i];
                return (
                  <option value={i} key={i}>
                    第 {s.state.round} 回合 · {name} · #{i + 1}
                  </option>
                );
              })}
            </select>
            <button aria-label="下一个机会" disabled={after == null} onClick={() => go(after)}>
              <ChevronRight />
            </button>
          </div>
        ) : (
          <div class="cycle-live">
            <span class="phase">
              <Radio />
              实时
            </span>
            <strong>第 {v.round} 回合</strong>
            <span>{v.mySeat}P</span>
          </div>
        )}
        <div class="cycle-controls">
          <b>
            <Coins />
            {v.gold == null || (v.viewingSeat != null && v.viewingSeat !== v.mySeat) ? (
              '—'
            ) : (
              <Roll value={v.gold} />
            )}
          </b>
          <label for="cycle-reserve">保留</label>
          <div class="cycle-stepper">
            <button aria-label="减少保留" disabled={!reserve} onClick={() => setReserve(reserve - 1)}>
              <Minus />
            </button>
            <input
              id="cycle-reserve"
              type="number"
              min="0"
              max="99"
              required
              value={reserve}
              onChange={(e) => {
                const x = e.currentTarget;
                if (x.validity.valid) setReserve(x.valueAsNumber);
                else x.value = String(reserve);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.value = String(reserve);
                if (['Enter', 'Escape'].includes(e.key)) e.currentTarget.blur();
              }}
            />
            <button aria-label="增加保留" disabled={reserve >= 99} onClick={() => setReserve(reserve + 1)}>
              <Plus />
            </button>
          </div>
        </div>
      </div>
      {failed && <div role="alert">{failed}</div>}
      <div class="cycle-columns">
        <div class="cycle-left">
          <section class="cycle-card">
            <div class="cycle-heading">
              <h2>{rec ? '回放货架' : '实时货架'}</h2>
              {rec ? (
                <span>
                  {Math.floor(time / 60)}:{String(time % 60).padStart(2, '0')} · 快照 {index + 1}
                </span>
              ) : (
                <span role="status">{count ? count + ' 件可选' : '暂无可保留或倒转的商品'}</span>
              )}
              <div class="basket-switch">
                <button aria-pressed={batch} onClick={() => setBatch(!batch)} disabled={!!reason}>
                  <Repeat2 />
                  整店试算
                </button>
                {batch && (
                  <button class="text" disabled={!excluded.length} onClick={() => setOmit(undefined)}>
                    恢复全部
                  </button>
                )}
              </div>
            </div>
            {reason || !active ? (
              <div class="cycle-empty">{reason || '当前没有可预览的商品'}</div>
            ) : (
              <>
                <div class="cycle-offers">
                  {rows.map((r) => {
                    const slot = r.cell.i;
                    const step = group?.plan?.actions.findIndex((a) => a.row.cell.i === slot) ?? -1;
                    const omitted = excluded.includes(slot);
                    return (
                      <button
                        key={r.cell.i}
                        aria-pressed={batch ? !omitted : active === r}
                        class={batch ? (omitted ? 'omitted' : step >= 0 ? 'included' : 'pending') : ''}
                        title={batch ? (omitted ? '恢复' : '排除') + r.cell.n : r.reason}
                        onClick={() =>
                          batch
                            ? setOmit({
                                state: v,
                                slots: omitted ? excluded.filter((s) => s !== slot) : [...excluded, slot],
                              })
                            : focus({ state: v, i: slot })
                        }
                      >
                        {step >= 0 && (
                          <span class="basket-order" aria-label={'第 ' + (step + 1) + ' 步'}>
                            {step + 1}
                          </span>
                        )}
                        <Face
                          op={{
                            name: r.cell.n,
                            tier: r.cell.tier ?? 0,
                            av: r.cell.av,
                            id: r.cell.chess ?? -1,
                          }}
                        />
                        <span>{r.cell.n}</span>
                        <b>
                          {batch ? (
                            step >= 0 ? (
                              <Check class="cycle-ready" />
                            ) : null
                          ) : r.kind === 'cycle' ? (
                            <Repeat2 aria-label="可倒转" class="cycle-ready" />
                          ) : r.kind === 'hold' ? (
                            <ShieldCheck aria-label="可保留" class="cycle-ready" />
                          ) : r.cell.lock ? (
                            <LockKeyhole aria-label="已锁定" />
                          ) : keep.includes(r.key) ? (
                            <ShieldCheck aria-label="已列入保留名单" />
                          ) : null}
                          {r.cell.p} 金
                        </b>
                      </button>
                    );
                  })}
                </div>
                {group ? (
                  <div class="basket">
                    <div class="basket-head">
                      <h2>交易顺序</h2>
                      <span>点商品排除或恢复</span>
                    </div>
                    {group.plan?.actions.length ? (
                      <>
                        <ol>
                          {group.plan.actions.map(({ row, buy, balance }, i) => (
                            <li key={row.cell.i}>
                              <b>{i + 1}</b>
                              <Face
                                op={{
                                  name: row.cell.n,
                                  tier: row.cell.tier ?? 0,
                                  av: row.cell.av,
                                  id: row.cell.chess!,
                                }}
                              />
                              <strong>{row.cell.n}</strong>
                              <span>买入后 {buy} 金</span>
                              <span>{row.kind === 'cycle' ? '卖回 +' + row.sell : '保留'}</span>
                              <b>余 {balance} 金</b>
                            </li>
                          ))}
                        </ol>
                        <div class="basket-total" role="status">
                          <span>
                            保留 {group.plan.kept} · 倒转 {group.plan.actions.length - group.plan.kept}
                          </span>
                          <span>最低 {group.plan.floor} 金</span>
                          <strong>
                            结余 <Roll value={group.plan.balance} /> 金
                          </strong>
                        </div>
                      </>
                    ) : (
                      <div class="cycle-empty" role="status">
                        {group.reason || '没有可组合的交易'}
                      </div>
                    )}
                    {!!group.skipped.length && (
                      <details>
                        <summary>跳过 {group.skipped.length} 件</summary>
                        {group.skipped.map(({ row, reason }) => (
                          <div class="basket-skip" key={row.cell.i}>
                            <b>{row.cell.n}</b>
                            <span>{reason}</span>
                          </div>
                        ))}
                      </details>
                    )}
                  </div>
                ) : (
                  <>
                    <div class="cycle-heading cycle-detail">
                      <h2>{active.cell.n}</h2>
                      {movable && (
                        <button class="text" aria-pressed={protectedNow} onClick={() => toggle(active.key)}>
                          {protectedNow ? <Check /> : <Plus />}
                          {protectedNow ? '已保留' : '加入保留'}
                        </button>
                      )}
                    </div>
                    <div class="cycle-flow" role="status">
                      {active.kind === 'pass' ? (
                        <>
                          <b>{active.reason}</b>
                          {after != null && (
                            <button class="text" onClick={() => go(after)}>
                              下一个机会
                              <ArrowRight />
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <div class="cycle-math">
                            <span>
                              持有<b>{v.gold}</b>
                            </span>
                            <ArrowRight />
                            <span>
                              买入 −{active.cell.p}
                              <b>
                                <Roll value={active.buy!} />
                              </b>
                            </span>
                            <ArrowRight />
                            <span>
                              {active.kind === 'hold' ? '保留' : '卖回 +' + active.sell}
                              <b>
                                <Roll value={active.balance!} />
                              </b>
                            </span>
                          </div>
                          <div class="cycle-effects">
                            {active.kind === 'hold' && (
                              <b>买入后保留{active.cell.kind === 'item' ? '道具' : '干员'}</b>
                            )}
                            {active.effects.map((x) => (
                              <b>{x}</b>
                            ))}
                            {!!active.bonus && <b>远见可能返还 {active.bonus} 金</b>}
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
          <section class="cycle-card">
            {!reason && (
              <>
                <div class="cycle-heading">
                  <h2>
                    <ShieldCheck />
                    原阵保护
                  </h2>
                  <span>
                    备战 {v.bench.length} / {m.benchSize} · 装备 {v.gear.length} / 5
                  </span>
                </div>
                <div class="cycle-owned">
                  {[...v.board, ...v.bench].map((u) => (
                    <span title={u.n + (locks.includes(u.id) ? ' · 已锁定' : '')}>
                      <Face op={{ id: u.c, name: u.n, av: u.av, tier: u.lv }} />
                      {locks.includes(u.id) && <LockKeyhole />}
                    </span>
                  ))}
                  {v.gear.map((g) => (
                    <span title={g.full}>
                      <Face op={{ id: g.c, name: g.full, tier: g.lv }} />
                    </span>
                  ))}
                </div>
              </>
            )}
            <details>
              <summary>试算规则</summary>
              <p>
                卖回仅指刚买的干员。原阵、备战席和已有装备不动。整店试算先尽量满足保留名单，再增加倒转次数，同等条件优先结余更多、过程最低余额更高的顺序。只用当前标价，特殊刷新后停止。
              </p>
              <p>
                基础售价按内置数据计算。获得效果按当前投资人倍率估算，层数只列出直接增量。额外返金、道具兑现和刷新收益不计入余额。不会模拟后续货架或操作游戏。
              </p>
            </details>
          </section>
        </div>
        <section class="cycle-card">
          <div class="cycle-heading">
            <h2>保留名单</h2>
            {rec && saved.length > 0 && (
              <button
                class="text kept-history"
                aria-label="查看保留项的货架记录"
                title="查看保留项的货架记录"
                onClick={history}
              >
                <History />
              </button>
            )}
            {rec ? (
              <button
                class="cycle-only"
                aria-pressed={onlyKeep}
                disabled={!saved.length}
                onClick={() => filter(!onlyKeep)}
              >
                {onlyKeep && <Check />}只看保留 · {saved.length}
              </button>
            ) : (
              <span>本局 {saved.length} 件</span>
            )}
          </div>
          <Presets
            market={m}
            cycle={c}
            book={book}
            change={change}
            snapshot={() => ({ round: v.round, items: lineupSeed(v, m, c) })}
            icon={(op) => <Face op={op} />}
          />
          <div
            class="segments"
            role="group"
            aria-label="保留分类"
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
              e.preventDefault();
              const next =
                e.currentTarget.querySelectorAll('button')[(tab + (e.key === 'ArrowLeft' ? 2 : 1)) % 3];
              next.focus();
              next.click();
            }}
          >
            {['干员', '道具', '已选'].map((label, i) => (
              <button
                aria-pressed={i === tab}
                onClick={() => {
                  pick(i);
                  search('');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <label class="market-search">
            <Search />
            <input
              aria-label="搜索保留名单"
              type="search"
              placeholder={tab === 1 ? '找道具' : '搜索名称或盟约'}
              value={query}
              onInput={(e) => search(e.currentTarget.value)}
            />
          </label>
          <div class="cycle-list" key={tab + query} data-scroll-pane>
            {visible.map((op) => (
              <button key={op.key} aria-pressed={keep.includes(op.key)} onClick={() => toggle(op.key)}>
                <Face op={op} />
                <span>{op.name}</span>
                {keep.includes(op.key) ? <Check /> : <Plus />}
              </button>
            ))}
            {!visible.length && <div class="cycle-empty">{query ? '没有匹配项' : '本局暂无保留项'}</div>}
          </div>
        </section>
      </div>
    </>
  );
}
