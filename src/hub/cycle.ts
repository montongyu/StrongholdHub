import type { Market } from './market-catalog';
import type { CycleCatalog, Rule } from './cycle-catalog';
import type { Position, Moment } from './state';
import { blocked, budget } from './market';

type Cell = Position['shop'][number];
export type Policy = { keep: string[]; locks: number[]; reserve: number };
export type Choice = {
  cell: Cell;
  key: string;
  kind: 'hold' | 'cycle' | 'pass';
  shortFunds?: boolean;
  reason: string;
  buy?: number;
  balance?: number;
  sell?: number;
  bonus?: number;
  effects: string[];
};
export const keepKey = (kind: 'item' | 'char', id: number) => kind + ':' + id;
export function readKeep(raw: string | null) {
  if (!raw) return [];
  const list = JSON.parse(raw);
  if (
    !Array.isArray(list) ||
    list.length > 500 ||
    list.some((x) => typeof x !== 'string' || !/^(char|item):\d+$/.test(x))
  )
    throw Error('保留名单损坏');
  return [...new Set<string>(list)];
}

export function unavailable(v: Position, m: Market, c: CycleCatalog, reserve: number) {
  const reason = blocked(v, m);
  if (reason) return reason;
  if (v.pendingCommand || v.modeId !== c.mode || v.gameVersion !== c.version) return '等待选择完成或版本同步';
  if (!Number.isInteger(reserve) || reserve < 0 || reserve > 99) return '保留金额无效';
  if (!v.shop.length) return '货架为空';
  if ([...v.board, ...v.bench, ...v.gear].some((u) => !Number.isInteger(u.id) || u.id < 0))
    return '等待持有物同步';
  if (
    new Set(v.gear.map((u) => u.slot)).size !== v.gear.length ||
    new Set(v.gear.map((u) => u.id)).size !== v.gear.length ||
    v.gear.some((u) => !Number.isInteger(u.slot) || u.slot < 0 || u.slot >= 5)
  )
    return '等待装备栏同步';
  return '';
}
export function investorTimes(v: Position) {
  const investor = v.covenants.find((x) => x.id === 'investShip' && x.active);
  return investor ? (investor.stackCount != null && investor.stackCount >= 100 ? 3 : 2) : 1;
}
function gains(v: Position, rule: Rule) {
  const times = investorTimes(v);
  const effects: string[] = [];
  let bonus = 0;
  for (const g of rule.layers) {
    const row = v.covenants.find((x) => x.name === g.name);
    const base = g.count * (g.perLevel ? v.term! : 1) * times;
    const start = row?.stackCount;
    const delta = start == null ? base : Math.max(0, Math.min(base, 999 - start));
    if (!delta) continue;
    effects.push(g.name + ' +' + delta);
    if (row?.id === 'visiShip' && row.active && row.source === 'server' && start != null)
      bonus += 2 * (Math.floor((start + delta) / 10) - Math.floor(start / 10));
  }
  if (rule.gear) effects.push(rule.gear + ' ×' + times);
  if (rule.refresh) effects.push(rule.refresh);
  return { effects, bonus, times };
}

// Each branch begins from the same recorded shop. Only the just-purchased copy can be sold.
export function inspect(v: Position, m: Market, c: CycleCatalog, policy: Policy, cell: Cell): Choice {
  const key = keepKey(cell.kind ?? 'char', cell.chess ?? -1);
  const pass = (reason: string): Choice => ({ cell, key, kind: 'pass', reason, effects: [] });
  const reason = unavailable(v, m, c, policy.reserve);
  if (reason) return pass(reason);
  if (!v.shop.includes(cell) || cell.chess == null || !cell.kind || !Number.isInteger(cell.p) || cell.p < 0)
    return pass('货架信息不全');
  const keep = policy.keep.includes(key);
  const buy = v.gold! - cell.p;
  if (buy < policy.reserve) return { ...pass('超出可用金币'), shortFunds: true };
  const hold = (): Choice => ({
    cell,
    key,
    kind: 'hold',
    reason: '买入保留',
    buy,
    balance: buy,
    effects: [],
  });
  if (cell.kind === 'item') {
    const item = c.gear.find((o) => o.id === cell.chess);
    if (!item || item.name !== cell.n) return pass('未识别的道具');
    if (!keep) return pass('未列入保留名单');
    if (v.gear.length >= 5) return pass('装备栏已满');
    if (
      v.gear.some((u) => u.full === item.name) ||
      [...v.board, ...v.bench].some((u) => u.eqn.includes(item.name))
    )
      return pass('已有同名装备，避免合成');
    return hold();
  }
  const card = m.cards.find((o) => o.id === cell.chess);
  if (!card || card.name !== cell.n || card.personal || card.substitute || cell.standInFor)
    return pass('仅预览普通干员');
  const result = budget(v, m, policy.reserve, [cell.i]);
  if (!result.ok) return pass(result.reason);
  const rule = c.rules[card.id];
  const gift = rule?.gear;
  if (
    gift &&
    (v.gear.length || [...v.board, ...v.bench].some((u) => u.eq.length)) &&
    (gift === '随机装备' ||
      v.gear.some((u) => u.full === gift) ||
      [...v.board, ...v.bench].some((u) => u.eqn.includes(gift)))
  )
    return pass('赠品可能与已有装备合成');
  const { effects, bonus, times } = rule ? gains(v, rule) : { effects: [], bonus: 0, times: 1 };
  if (rule?.gear && v.gear.length + times > 5) return pass('赠品空间不足');
  if (keep) return { ...hold(), effects: rule?.unknown ? [] : effects, bonus };
  if (cell.lock) return pass('货架已锁定');
  const owned = [...v.board, ...v.bench].filter(
    (o) => o.c === card.id || o.c === card.elite || o.n === card.name,
  );
  if (owned.some((o) => policy.locks.includes(o.id))) return pass('主力已锁定');
  if (owned.length) return pass('保留已有同名干员');
  if (!rule || rule.unknown || rule.sell == null || !Number.isInteger(rule.sell) || rule.sell < 0)
    return pass('售价或触发条件不明');
  if (!effects.length && rule.sell <= cell.p) return pass('无可计入的获得效果');
  return {
    cell,
    key,
    kind: 'cycle',
    reason: '买入再售出',
    buy,
    balance: buy + rule.sell,
    sell: rule.sell,
    bonus,
    effects,
  };
}
export function preview(v: Position, m: Market, c: CycleCatalog, policy: Policy) {
  const reason = unavailable(v, m, c, policy.reserve);
  const rows = reason ? [] : v.shop.map((cell) => inspect(v, m, c, policy, cell));
  const defaults =
    rows.find((r) => r.kind === 'hold') ??
    rows.find((r) => r.kind === 'cycle') ??
    rows.find((r) => policy.keep.includes(r.key)) ??
    rows[0];
  return { reason, rows, defaults };
}

// Repeated synchronization packets are not distinct opportunities. Skip the current shop on step navigation.
export function opportunities(steps: Moment[], m: Market, c: CycleCatalog, policy: Policy, onlyKeep = false) {
  const indices: { index: number; name: string }[] = [];
  let previous = '';
  for (const [index, { state: v }] of steps.entries()) {
    const p = preview(v, m, c, policy);
    if (p.reason) continue;
    const hit = p.rows.filter((r) => (onlyKeep ? r.kind === 'hold' : r.kind !== 'pass'));
    const key = JSON.stringify([v.round, hit.map(({ cell: u }) => [u.i, u.chess, u.p])]);
    if (hit.length && key !== previous) indices.push({ index, name: p.defaults!.cell.n });
    previous = key;
  }
  return indices;
}
