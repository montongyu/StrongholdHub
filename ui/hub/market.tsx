import { useState, useRef, useLayoutEffect } from 'preact/hooks';
import {
  ArrowLeft,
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
import { Roll, useRail } from './motion';

type Props = {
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
const stock = (c: Stock, complete: boolean, left = c.left) =>
  !complete && !c.personal && left ? '0–' + left : left;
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
  reserve,
  changeReserve,
}: Props & { v: Position; market: Market }) {
  const [focus, select] = useState(requested?.id);
  useLayoutEffect(() => select(requested?.id), [requested]);
  const [search, filter] = useState('');
  const [tier, setTier] = useState(0);
  const tierRail = useRail<HTMLDivElement>(tier);
  const [notice, warn] = useState<{ v: Position; text: string }>();
  const [cart, save] = useState<{ v: Position; reserve: number; picks: number[] }>();
  const picks = cart?.v === v && cart.reserve === reserve ? cart.picks : [];
  useLayoutEffect(() => {
    save((prior) => (prior?.v === v && prior.reserve === reserve ? prior : undefined));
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
            <button aria-label="减少保留金币" disabled={!reserve} onClick={() => changeReserve(reserve - 1)}>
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
        <div class="fund balance">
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
      <div class="market-grid">
        <div class="market-left">
          <div class="market-card">
            <div class="line">
              <h2>预选购买</h2>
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
            <div class="market-shop">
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
                      title={active ? '取消预选' : check.ok ? '预选 ' + u.n : check.reason}
                      aria-pressed={active}
                      class={!active && !check.ok ? 'limited-slot' : ''}
                      onClick={() => pick(u.i)}
                    >
                      <Face card={card} />
                      <span>{u.n}</span>
                      <b>
                        {active && <Check />}
                        {u.p} 金
                      </b>
                    </button>
                  );
                })}
            </div>
            {!v.shop.some((u) => u.kind === 'char') && <p>当前货架没有干员</p>}
            {notice?.v === v && <p role="alert">{notice.text}</p>}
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
              {advice}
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
                按上次同步的阵容计算，精锐按 {m.eliteCopies}{' '}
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
          {!complete && <p role="status">队友持牌不完整，仅显示余量范围</p>}
          <label class="market-search">
            <Search />
            <input
              placeholder="找干员或盟约"
              aria-label="找干员或盟约"
              type="search"
              value={search}
              onInput={(e) => filter(e.currentTarget.value)}
            />
          </label>
          <div class="market-tiers" ref={tierRail} role="group" aria-label="费用阶">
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
            <span>估余</span>
          </div>
          <div class="pool-list" key={tier + search} data-scroll-pane>
            {visible.map((c) => (
              <button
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
                {m.multi && <span>{c.personal ? '—' : complete ? c.others : '≥' + c.others}</span>}
                <b>{stock(c, complete)}</b>
              </button>
            ))}
            {!visible.length && <p>没有匹配的干员</p>}
          </div>
        </div>
      </div>
    </>
  );
}
