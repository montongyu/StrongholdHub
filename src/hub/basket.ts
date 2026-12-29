import type { Position } from './state';
import type { Market } from './market-catalog';
import type { CycleCatalog } from './cycle-catalog';
import { inspect, investorTimes, unavailable, type Choice, type Policy } from './cycle';

type Action = { row: Choice; buy: number; balance: number };
type Route = {
  actions: Action[];
  balance: number;
  floor: number;
  kept: number;
  bench: number[];
  gear: string[];
  stop: boolean;
};
function better(a: Route, b: Route) {
  if (a.kept !== b.kept) return a.kept > b.kept;
  if (a.actions.length !== b.actions.length) return a.actions.length > b.actions.length;
  if (a.balance !== b.balance) return a.balance > b.balance;
  return a.floor > b.floor;
}

// Each bit identifies a shelf slot, even when several copies have the same chess ID.
// Under fixed prices and the initial investor multiplier, a subset has the same
// inventory and final cash in every order. Only the intermediate cash floor differs.
export function basket(v: Position, m: Market, c: CycleCatalog, policy: Policy, excluded: number[] = []) {
  const reason = unavailable(v, m, c, policy.reserve);
  if (reason || v.shop.length > 10)
    return { reason: reason || '货架格数超出试算范围', plan: null, skipped: [] };
  const start: Route = {
    actions: [],
    balance: v.gold!,
    floor: v.gold!,
    kept: 0,
    bench: [],
    gear: [],
    stop: false,
  };
  const times = investorTimes(v);
  const rows = v.shop.map((cell) => inspect(v, m, c, policy, cell));
  const skipped: { row: Choice; reason: string }[] = [];
  const candidates = rows.filter((row) => {
    const rule = row.cell.kind === 'char' ? c.rules[row.cell.chess!] : null;
    const skip = excluded.includes(row.cell.i)
      ? '已排除'
      : row.kind === 'pass' && !row.shortFunds
        ? row.reason
        : row.cell.kind === 'char' && (!rule || rule.unknown)
          ? '获得效果不明'
          : rule?.gear && times > 1
            ? '多件赠品可能合成'
            : '';
    if (skip) skipped.push({ row, reason: skip });
    return !skip;
  });
  function append(route: Route, base: Choice): Route | string {
    if (route.stop) return '特殊刷新后需重新确认货架';
    const cell = base.cell;
    const row = base.kind === 'pass' ? inspect({ ...v, gold: route.balance }, m, c, policy, cell) : base;
    if (row.kind === 'pass') return row.reason;
    const buy = route.balance - cell.p;
    if (buy < policy.reserve) return '买入后低于保留金币';
    const item = cell.kind === 'item';
    const rule = item ? undefined : c.rules[cell.chess!];
    const gift = item ? cell.n : rule?.gear;
    if (gift) {
      if (v.gear.length + route.gear.length >= 5) return '装备栏已满';
      if (
        route.gear.includes(gift) ||
        route.gear.includes('随机装备') ||
        (gift === '随机装备' && route.gear.length)
      )
        return '装备可能合成';
    }
    const hold = row.kind === 'hold';
    const add = hold && !item;
    if (!item) {
      if (v.bench.length + route.bench.length >= m.benchSize) return '备战席已满';
      const card = m.cards.find((x) => x.id === cell.chess)!;
      const previous = route.bench.filter((id) => id === card.id).length;
      const owned = [...v.board, ...v.bench].filter((x) => x.c === card.id).length;
      if (owned + previous + 1 >= card.merge) return '将触发合成';
    }
    const balance = buy + (row.sell ?? 0);
    return {
      actions: [...route.actions, { row: { ...row, buy, balance }, buy, balance }],
      balance,
      floor: Math.min(route.floor, buy),
      kept: route.kept + Number(hold),
      bench: add ? [...route.bench, cell.chess!] : route.bench,
      gear: gift ? [...route.gear, gift] : route.gear,
      stop: rule?.refresh === '特殊刷新',
    };
  }
  const states = new Map<number, Route>([[0, start]]);
  let plan = start;
  for (let mask = 0; mask < 1 << candidates.length; mask++) {
    const state = states.get(mask);
    if (!state) continue;
    if (better(state, plan)) plan = state;
    if (state.stop) continue;
    for (const [i, row] of candidates.entries()) {
      const next = mask | (1 << i);
      if (next === mask) continue;
      const route = append(state, row);
      if (typeof route === 'string') continue;
      const old = states.get(next);
      if (!old || better(route, old)) states.set(next, route);
    }
  }
  for (const row of candidates) {
    if (plan.actions.some((a) => a.row.cell.i === row.cell.i)) continue;
    const why = append(plan, row);
    skipped.push({ row, reason: typeof why === 'string' ? why : '不在当前方案中' });
  }
  return { reason: '', plan, skipped: skipped.sort((a, b) => a.row.cell.i - b.row.cell.i) };
}
