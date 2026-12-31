import { routes } from '../../src/hub/route';
import type { CycleCatalog } from '../../src/hub/cycle-catalog';
import { currentPreset } from './keep';
import { useState, useRef, useLayoutEffect, useMemo } from 'preact/hooks';
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ListChecks,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  Minus,
  Plus,
  Search,
  Check,
  RotateCcw,
} from 'lucide-preact';
import type { Market, Card } from '../../src/hub/market-catalog';
import type { Position } from '../../src/hub/state';
import { blocked, budget, initialTarget, plan, type Stock } from '../../src/hub/market';
import { Tier } from './tier';
import { Hunt, type Browse } from './hunt';
import './market.css';
import { Roll, browseRow, useRail } from './motion';

export type Cart = { v: Position; reserve: number; picks: number[] };
type Props = {
  locks: number[];
  rules?: CycleCatalog | null;
  bond: string;
  cart?: Cart;
  save: (value: Cart | undefined) => void;
  browse?: Browse;
  v?: Position | null;
  market?: Market | null;
  target?: { id: number };
  reserve: number;
  changeReserve: (n: number) => void;
  rounds: number[];
  go: (n: number) => void;
  back: () => void;
};
const odds = (n: number | null) => (n == null ? '—' : (n * 100).toFixed(1) + '%');
const stock = (c: Stock, complete: boolean, left = c.left) => (!complete && !c.personal ? '—' : left);
const suffix = (c: Card) => (c.personal ? ' · 自选' : c.substitute ? ' · 替补' : '');
function Portrait({ card, index }: { card: Card; index: number }) {
  const last = useRef({ card, index });
  const [slide, move] = useState<{ from: Card; back: boolean }>();
  useLayoutEffect(() => {
    const old = last.current;
    move(
      old.card.id !== card.id && !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? { from: old.card, back: index < old.index }
        : undefined,
    );
    last.current = { card, index };
  }, [card.id, index]);
  return (
    <span class="face">
      <span
        key={card.id}
        class={'target-slide' + (slide ? ' shifting' : '') + (slide?.back ? ' back' : '')}
        onAnimationEnd={(e) => {
          if (e.animationName === 'portrait-in') move(undefined);
        }}
      >
        {slide && (
          <img
            alt=""
            class="outgoing"
            src={'../../../assets/operator-avatars/' + encodeURIComponent(slide.from.av) + '.png'}
          />
        )}
        <img
          alt=""
          class="incoming"
          src={'../../../assets/operator-avatars/' + encodeURIComponent(card.av) + '.png'}
        />
      </span>
      <Tier value={card.tier} />
    </span>
  );
}
function Face({ card }: { card: Card }) {
  const [broken, fail] = useState('');
  return (
    <span class="face">
      {broken === card.av ? (
        card.name[0]
      ) : (
        <img
          src={'../../../assets/operator-avatars/' + encodeURIComponent(card.av) + '.png'}
          alt=""
          onError={() => fail(card.av)}
        />
      )}
      <Tier value={card.tier} />
    </span>
  );
}
export function MarketPage(props: Props) {
  const { v, market: m, rounds, go, back } = props;
  const reason = blocked(v, m);
  return (
    <section class="tool-page change-view market">
      <div class="tool-title">
        <h1>商店规划</h1>
        <div class="market-nav">
          {rounds.length > 0 && v && (
            <select aria-label="查看回合" value={v.round} onChange={(e) => go(+e.currentTarget.value)}>
              {rounds.map((r) => (
                <option value={r}>第 {r} 回合</option>
              ))}
            </select>
          )}
          <button class="text" onClick={back}>
            <ArrowLeft />
            回棋盘
          </button>
        </div>
      </div>
      {reason || !m || !v ? (
        <div class="empty" role="status">
          {reason}
        </div>
      ) : (
        <Planner {...props} market={m} v={v} />
      )}
    </section>
  );
}
function Planner({
  market: m,
  browse,
  v,
  target: requested,
  cart,
  save,
  rules,
  locks,
  bond,
  reserve,
  changeReserve,
}: Props & { v: Position; market: Market }) {
  const [focus, select] = useState(requested?.id);
  useLayoutEffect(() => select(requested?.id), [requested]);
  const [search, filter] = useState('');
  const [order, sort] = useState(0);
  const [tier, setTier] = useState(0);
  const tierRail = useRail<HTMLDivElement>(tier);
  const [notice, warn] = useState<{ v: Position; text: string }>();
  const picks = cart?.v === v && cart.reserve === reserve ? cart.picks : [];
  useLayoutEffect(() => {
    warn(undefined);
  }, [v, reserve]);
  const list = useRef<HTMLDivElement>(null),
    wallet = useRef<HTMLDivElement>(null),
    hero = useRef<HTMLDivElement>(null);
  const selected = m.cards.find((c) => c.id === focus) ?? initialTarget(v, m);
  const result = plan(v, m, reserve, picks, selected.id)!;
  const { current, upgrade, complete, entries, target, advice, picked } = result;
  const visible = entries.filter(
    (c) => (!tier || c.tier === tier) && [c.name, ...c.traits].some((t) => t.includes(search.trim())),
  );
  const direction = complete ? order : 0;
  if (direction) visible.sort((a, b) => direction * (a.left - b.left));
  const offer = target.offers.find((o) => !picks.includes(o.i));
  const jump = (el: HTMLElement | null) =>
    el?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'nearest',
    });
  function pick(i: number) {
    const next = picks.includes(i) ? picks.filter((n) => n !== i) : [...picks, i];
    const check = budget(v, m, reserve, next);
    warn(check.ok ? undefined : { v, text: check.reason });
    if (check.ok) save({ v, reserve, picks: next });
  }
  const money = result.cart,
    amount = v.gold ?? 0;
  const options = useMemo(() => {
    const protectedList = currentPreset(m.version)?.keep;
    const keep = m.cards
      .filter((c) => !protectedList || protectedList.includes('char:' + c.id))
      .map((c) => c.id);
    return routes(v, m, rules, { target: target.id, bond, reserve, locks, keep });
  }, [m, v, rules, target.id, bond, reserve, locks]);
  const [step, setStep] = useState<number>();
  const at = step ?? v.round;
  const noteKey = 'hub.plan.' + m.version + '.' + m.modeId + '.' + at;
  const [notes, remember] = useState<Record<string, string>>({});
  const readNote = (key: string) => notes[key] ?? localStorage.getItem(key) ?? '';
  const ranges = [current, upgrade].filter((r) => r != null);
  const position = visible.findIndex((o) => o.id === target.id);
  const shift = (offset: number) => {
    const next = position < 0 ? (offset > 0 ? 0 : visible.length - 1) : position + offset;
    if (!visible[next]) return;
    select(visible[next].id);
    const pool = list.current?.querySelector<HTMLElement>('.pool-list');
    const row = pool?.children[next];
    if (!pool || !row) return;
    const bounds = pool.getBoundingClientRect(),
      item = row.getBoundingClientRect();
    if (item.bottom > bounds.bottom || item.top < bounds.top) pool.scrollTop += item.top - bounds.top;
  };
  return (
    <>
      <div class="market-grid">
        <div class="market-left">
          <div class="market-card purchase">
            <div class="wallet" ref={wallet}>
              <div class="fund">
                <span>
                  <Coins />
                  持有
                </span>
                <b>
                  <Roll value={amount} />
                </b>
              </div>
              <div class="saving">
                <label for="minimum">保留</label>
                <div>
                  <button
                    aria-label="减少保留金币"
                    disabled={!reserve}
                    onClick={() => changeReserve(reserve - 1)}
                  >
                    <Minus />
                  </button>
                  <input
                    id="minimum"
                    type="number"
                    value={reserve}
                    min="0"
                    max="99"
                    required
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') {
                        e.currentTarget.value = String(reserve);
                        e.currentTarget.blur();
                      }
                    }}
                    onChange={(e) => {
                      const x = e.currentTarget.validity.valid ? e.currentTarget.valueAsNumber : reserve;
                      e.currentTarget.value = String(x);
                      changeReserve(x);
                    }}
                  />
                  <button
                    aria-label="增加保留金币"
                    disabled={reserve === 99}
                    onClick={() => changeReserve(reserve + 1)}
                  >
                    <Plus />
                  </button>
                </div>
              </div>
              <div class="fund">
                <span>已选</span>
                <b>
                  <Roll value={money.spent} />
                </b>
              </div>
              <div class="fund balance" role="status">
                <span>可用</span>
                <b>
                  <Roll value={money.balance} />
                </b>
              </div>
              <div class="money-bar" aria-hidden="true">
                <i style={{ width: Math.min(100, (reserve * 100) / (amount || 1)) + '%' }} />
                <i style={{ width: (money.spent * 100) / (amount || 1) + '%' }} />
                <i style={{ width: (money.balance * 100) / (amount || 1) + '%' }} />
              </div>
            </div>
            <div class="line">
              <h2>预选购买{picks.length > 0 && <span class="figure">{picks.length} 名</span>}</h2>
              <button
                class="text"
                disabled={!picks.length}
                onClick={() => {
                  save(undefined);
                  warn(undefined);
                }}
              >
                <RotateCcw />
                清空
              </button>
            </div>
            <div class="market-shop" role="group" aria-label="预选购买" onKeyDown={browseRow}>
              {v.shop
                .filter((u) => u.kind === 'char')
                .map((u) => {
                  const card = m.cards.find((c) => c.id === u.chess);
                  if (!card) return null;
                  const active = picks.includes(u.i);
                  const check = budget(v, m, reserve, [...picks, u.i]);
                  return (
                    <button
                      key={u.i}
                      title={u.n + ' · ' + (active ? '取消预选' : check.ok ? '预选购买' : check.reason)}
                      aria-pressed={active}
                      class={!active && !check.ok ? 'limited-slot' : ''}
                      onClick={() => pick(u.i)}
                    >
                      <Face card={card} />
                      <span>{u.n}</span>
                      <b>
                        {active ? <Check /> : <Coins />}
                        {u.p} 金
                      </b>
                    </button>
                  );
                })}
            </div>
            {!v.shop.some((u) => u.kind === 'char') && <p>当前货架没有干员</p>}
            {notice?.v === v && <p role="alert">{notice.text}</p>}
            <details class="market-guide">
              <summary>
                <ListChecks />
                本轮方案 · {options.length}{' '}
                <span>
                  R{v.round} ·{' '}
                  {readNote('hub.plan.' + m.version + '.' + m.modeId + '.' + v.round) || '逐回合计划'}
                </span>
                <ChevronRight />
              </summary>
              {!options.length && <p>当前货架没有可负担的目标牌、对子或目标盟约。{advice}</p>}
              {options.map((r) => (
                <div class="route-choice" key={r.label}>
                  <strong>{r.label}</strong>
                  <div>
                    {r.sale && (
                      <span>
                        卖备战席 {r.sale.slot} 号 {r.sale.name} ＋{r.sale.value} 金 →{' '}
                      </span>
                    )}
                    {r.buys.map((b, i) => (
                      <span>
                        {i ? ' → ' : ''}
                        {b.name} −{b.price}（{b.reason}）
                      </span>
                    ))}
                  </div>
                  <b>余 {r.balance} 金</b>
                  {!r.sale && !r.merge && (
                    <button
                      class="text"
                      onClick={() => {
                        const next = r.buys.map((b) => b.i);
                        if (budget(v, m, reserve, next).ok) {
                          save({ v, reserve, picks: next });
                          warn(undefined);
                        }
                      }}
                    >
                      替换预选
                    </button>
                  )}
                </div>
              ))}
              {options.some((r) => r.sale || r.merge) && (
                <p>卖出与合成仅供试算。请核对实际售价，合成后重新盘点。</p>
              )}
              <div class="guide-rounds" onKeyDown={browseRow} role="group" aria-label="逐回合计划">
                {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                  <button aria-pressed={at === n} onClick={() => setStep(n)}>
                    {n}
                  </button>
                ))}
              </div>
              <label class="guide-note">
                R{at}
                <input
                  maxLength={64}
                  value={readNote(noteKey)}
                  placeholder="记录本回合升本、找牌或配装目标"
                  aria-label={'第' + at + '回合计划'}
                  onInput={(e) => {
                    const value = e.currentTarget.value;
                    remember((prev) => ({ ...prev, [noteKey]: value }));
                    if (value) localStorage.setItem(noteKey, value);
                    else localStorage.removeItem(noteKey);
                  }}
                />
              </label>
              <p>同一赛季和模式共用计划。切换数字只编辑计划，买卖试算始终使用当前回合。</p>
            </details>
          </div>
          <div class="market-card hunt" ref={hero}>
            <div class="target-controls">
              <button
                class="target-op"
                onClick={() => {
                  jump(list.current);
                  list.current?.querySelector('input')?.focus({ preventScroll: true });
                }}
              >
                <Portrait card={target} index={entries.indexOf(target)} />
                <span>
                  <b>
                    {target.name}
                    {suffix(target)}
                  </b>
                  {target.price} 金 · {picked ? '预选后余' : '余'} {stock(target, complete, result.left)} /{' '}
                  {target.cap} 张
                </span>
                <ChevronDown />
              </button>
              <button
                aria-label="上一名干员"
                onClick={() => shift(-1)}
                disabled={!visible.length || position === 0}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="下一名干员"
                onClick={() => shift(1)}
                disabled={position === visible.length - 1}
              >
                <ChevronRight />
              </button>
            </div>
            <div class="advice-banner" role="status">
              <span>{advice}</span>
              {!picked && offer && budget(v, m, reserve, [...picks, offer.i]).ok && (
                <button class="primary" onClick={() => pick(offer.i)}>
                  <Plus />
                  加入预选
                </button>
              )}
            </div>
            {picked ? (
              <button
                class="text"
                onClick={() => {
                  jump(list.current);
                  list.current?.querySelector('input')?.focus({ preventScroll: true });
                }}
              >
                查找下一名干员
                <ChevronDown />
              </button>
            ) : (
              <div class="chances" key={target.id}>
                {ranges.map((r) => (
                  <div class="route-row">
                    <div class="line">
                      <strong>{r === current ? '当前 ' + r.level + ' 本' : '升至 ' + r.level + ' 本'}</strong>
                      <span>
                        {r === current
                          ? r.slots + ' 个干员格'
                          : r.cost == null
                            ? '费用未知'
                            : '花费 ' + r.cost + ' 金'}
                      </span>
                    </div>
                    <div class="line">
                      <span>
                        {!r.open
                          ? '尚未解锁'
                          : r.available == null
                            ? '等待同步'
                            : r.available < 0
                              ? '升本还差 ' + -r.available + ' 金'
                              : r.available < target.price
                                ? '购入还差 ' + (target.price - r.available) + ' 金'
                                : r.within == null
                                  ? '暂不估算'
                                  : '最多刷新 ' + r.rolls + ' 次'}
                      </span>
                      <b>{odds(r.within)}</b>
                    </div>
                    <div class="probability">
                      <i style={{ width: (r.within ?? 0) * 100 + '%' }} />
                    </div>
                    <div class="line">
                      <span>单次 {odds(r.one)}</span>
                      <span>五次 {odds(r.five)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {browse && (
              <Hunt
                key={target.id}
                market={m}
                target={target}
                reserve={reserve}
                picks={picks}
                browse={browse}
                visit={(at, slots) => {
                  const next = browse.steps[at].state;
                  if (!budget(next, m, reserve, slots).ok) return;
                  select(target.id);
                  warn(undefined);
                  save({ v: next, reserve, picks: slots });
                  browse.jump(at);
                  requestAnimationFrame(() =>
                    wallet.current?.closest('main')?.scrollTo({
                      top: 0,
                      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                    }),
                  );
                }}
              />
            )}
            <details>
              <summary>估算条件</summary>
              <p>
                按本回合各席最近一次完整持牌计算，精锐按 {m.eliteCopies}{' '}
                张占库，淘汰席回流。货架不占库，自选仅计自己。已预选的卡先扣除。
              </p>
              <p>
                每次普通刷新 {m.refresh}{' '}
                金。扣除保留、预选、升本和目标购买费用后，估算至少出现一张目标的概率。单次与五次为固定次数参考，未计折扣、特殊刷新、队友后续买卖。
              </p>
              <p>
                普通格按可抽余量独立抽取。当前本数可抽 {complete ? current.pool : '未知'}{' '}
                张。保留额度与策略偏好同步，修改后重置预选。预选仅试算，不卖人、不合成。
              </p>
              {browse && (
                <p>
                  本局出现次数按连续同格同价合并。每次单独试算，跳到首次可预选的快照。余款已扣除保留金额和标价。
                </p>
              )}
            </details>
          </div>
        </div>
        <div class={'market-card pool-browser' + (m.multi ? '' : ' solo')} ref={list}>
          <div class="line">
            <h2>本局牌库</h2>
            <b>{visible.length} 名</b>
          </div>
          {!complete && <p role="status">等待本回合队友持牌同步</p>}
          <label class="market-search">
            <Search />
            <input
              placeholder="找干员或盟约"
              aria-label="找干员或盟约"
              type="search"
              value={search}
              onKeyDown={(e) => {
                if (e.isComposing || !visible.length) return;
                const first = list.current?.querySelector<HTMLButtonElement>('.pool-list button');
                if (e.key === 'ArrowDown' || e.key === 'Enter') {
                  e.preventDefault();
                  first?.focus();
                  if (e.key === 'Enter') first?.click();
                }
              }}
              onInput={(e) => filter(e.currentTarget.value)}
            />
          </label>
          <div class="market-tiers" ref={tierRail} onKeyDown={browseRow} role="group" aria-label="费用阶">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => (
              <button
                aria-pressed={tier === n}
                aria-label={n ? n + ' 阶' : '全部'}
                onClick={() => setTier(n)}
              >
                {n ? <Tier value={n} /> : '全部'}
              </button>
            ))}
          </div>
          <div class="pool-row columns">
            <span>干员</span>
            <span>我方</span>
            {m.multi && <span>队友</span>}
            <button
              class="stock-order"
              disabled={!complete}
              title={
                !complete
                  ? '持牌同步后可排序'
                  : direction === 0
                    ? '按余量从多到少排列'
                    : direction < 0
                      ? '按余量从少到多排列'
                      : '恢复默认排序'
              }
              aria-label={'剩余数量，' + (direction === 0 ? '默认顺序' : direction < 0 ? '降序' : '升序')}
              onClick={() => sort(direction === 0 ? -1 : direction < 0 ? 1 : 0)}
            >
              剩余{direction === 0 ? <ArrowUpDown /> : direction < 0 ? <ArrowDown /> : <ArrowUp />}
            </button>
          </div>
          <div
            class="pool-list"
            key={JSON.stringify([tier, search, direction])}
            data-scroll-pane
            onKeyDown={(e) => {
              if (!(e.target instanceof HTMLButtonElement) || e.altKey || e.ctrlKey || e.metaKey) return;
              const row = e.target;
              const next =
                e.key === 'ArrowDown'
                  ? row.nextElementSibling
                  : e.key === 'ArrowUp'
                    ? (row.previousElementSibling ?? list.current?.querySelector('input'))
                    : e.key === 'Home'
                      ? row.parentElement?.firstElementChild
                      : e.key === 'End'
                        ? row.parentElement?.lastElementChild
                        : null;
              if (next instanceof HTMLElement) {
                e.preventDefault();
                next.focus();
              }
            }}
          >
            {visible.map((c) => (
              <button
                key={c.id}
                aria-pressed={target.id === c.id}
                class="pool-row"
                title={c.name + ' · ' + c.traits.join(' / ')}
                onClick={() => {
                  select(c.id);
                  jump(hero.current);
                }}
              >
                <span>
                  <Face card={c} />
                  <span>
                    {c.name}
                    {suffix(c)}
                  </span>
                </span>
                <span>{c.mine}</span>
                {m.multi && <span>{c.personal || !complete ? '—' : c.others}</span>}
                <b>{stock(c, complete)}</b>
              </button>
            ))}
            {!visible.length && (
              <p>
                没有匹配的干员
                <button
                  class="text"
                  onClick={() => {
                    filter('');
                    setTier(0);
                    list.current?.querySelector('input')?.focus();
                  }}
                >
                  清除筛选
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
