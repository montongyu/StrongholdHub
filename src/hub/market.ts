import type { Market, Card } from './market-catalog';
import type { Position } from './state';

export function blocked(v?: Position | null, m?: Market | null) {
  if (!v) return '等待本机对局数据';
  if (!v.mySeat || (v.viewingSeat != null && v.viewingSeat !== v.mySeat)) return '请切回本机视角';
  if (v.phase !== 'prep' || v.prepReady || v.selecting || v.choosing) return '等待可调整的休整阶段';
  if (
    !m ||
    !v.mapId ||
    !v.confirmedPool ||
    m.version !== v.gameVersion ||
    v.modeId !== m.modeId ||
    v.mySeat !== m.seat
  )
    return '缺少开局牌库或版本信息';
  if (
    v.layoutPending ||
    v.gold == null ||
    !Number.isInteger(v.gold) ||
    v.gold < 0 ||
    !v.term ||
    !m.slots[v.term]?.chess
  )
    return '等待资金与站位同步';
  if (new Set(v.shop.map((u) => u.i)).size !== v.shop.length) return '等待货架同步';
  const owned = [...v.board, ...v.bench];
  if (
    new Set(owned.map((u) => u.id)).size !== owned.length ||
    new Set(v.bench.map((u) => u.slot)).size !== v.bench.length ||
    v.bench.some((u) => u.slot < 0 || u.slot >= m.benchSize)
  )
    return '等待备战席同步';
  return '';
}
export function inventory(v: Position, m: Market) {
  const own = [...v.board, ...v.bench];
  const team = m.multi ? v.team.filter((t) => !t.eliminated) : [];
  const complete =
    !m.multi ||
    (v.team.length === 3 &&
      [1, 2, 3, 4].every((seat) => seat === m.seat || v.team.some((t) => t.seat === seat)) &&
      team.every((t) => t.complete));
  const entries = m.cards.map((card) => {
    const copies = (id: number) => (id === card.elite ? m.eliteCopies : id === card.id ? 1 : 0);
    const mine = own.reduce((n, u) => n + copies(u.c), 0);
    const count = own.filter((u) => u.c === card.id).length;
    const others = card.personal
      ? 0
      : team.reduce((n, p) => n + p.pieces.reduce((a, c) => a + copies(c), 0), 0);
    const left = Math.max(0, card.cap - mine - others);
    const offers = v.shop.filter((u) => u.kind === 'char' && u.chess === card.id).sort((a, b) => a.p - b.p);
    return { ...card, mine, count, others, left, offers };
  });
  return { entries, complete };
}
export type Stock = ReturnType<typeof inventory>['entries'][number];
export function chance(left: number, pool: number, slots: number, rolls: number) {
  if (pool <= 0 || left <= 0 || slots <= 0 || rolls <= 0) return 0;
  return 1 - Math.pow(1 - Math.min(left / pool, 1), slots * rolls);
}

// A plan is a projection of this shop only. No selling, auto-merging or future income.
export function budget(v: Position, m: Market, reserve: number, picks: number[]) {
  const fail = (reason: string) => ({ ok: false as const, reason });
  const unavailable = blocked(v, m);
  if (unavailable) return fail(unavailable);
  const funds = Math.max(0, v.gold! - Math.max(0, Math.ceil(reserve)));
  if (!Number.isFinite(funds)) return fail('保留金币无效');
  if (new Set(picks).size !== picks.length) return fail('货架重复');
  if (v.bench.length + picks.length > m.benchSize) return fail('备战席已满');
  const held = [...v.board, ...v.bench].map((u) => u.c);
  let spent = 0;
  for (const i of picks) {
    const cell = v.shop.find((u) => u.i === i);
    const card = m.cards.find((c) => c.id === cell?.chess);
    if (!cell || !card || cell.kind !== 'char' || cell.standInFor || !Number.isInteger(cell.p) || cell.p < 0)
      return fail('无法确认普通购买');
    if (card.substitute) return fail('替补暂不纳入预算');
    if (held.filter((c) => c === card.id).length + 1 >= card.merge) return fail('将触发合成，暂不纳入预算');
    spent += cell.p;
    if (spent > funds) return fail('超出可用金币');
    held.push(card.id);
  }
  return {
    ok: true as const,
    spent,
    funds,
    balance: funds - spent,
    free: m.benchSize - v.bench.length - picks.length,
  };
}

export function plan(v: Position, m: Market, reserve: number, picks: number[], id: number) {
  const cart = budget(v, m, reserve, picks);
  if (!cart.ok) return null;
  const { entries, complete } = inventory(v, m);
  const target = entries.find((c) => c.id === id);
  if (!target) return null;
  const selected = picks.map((i) => v.shop.find((u) => u.i === i)!.chess);
  const remaining = (c: Stock) => Math.max(0, c.left - selected.filter((k) => k === c.id).length);
  const left = remaining(target);
  const picked = selected.includes(id);
  const canBuy = !target.substitute && !picked && cart.free > 0 && target.count + 1 < target.merge;
  const route = (level: number, cost: number | null) => {
    const slots = m.slots[level]?.chess;
    if (!slots) return null;
    const open = target.tier <= level;
    const pool = entries.filter((c) => c.tier <= level).reduce((sum, c) => sum + remaining(c), 0);
    const available = cost != null && Number.isInteger(cost) && cost >= 0 ? cart.balance - cost : null;
    const rolls = available == null ? null : Math.max(0, Math.floor((available - target.price) / m.refresh));
    const odds = (n: number) => (complete && pool > 0 && open ? chance(left, pool, slots, n) : null);
    return {
      level,
      cost,
      slots,
      pool,
      open,
      available,
      rolls,
      one: odds(1),
      five: odds(5),
      within: rolls == null || !canBuy || available == null || available < target.price ? null : odds(rolls),
    };
  };
  const current = route(v.term!, 0)!;
  const upgrade = v.term! < m.maxLevel ? route(v.term! + 1, v.upgrade) : null;
  const direct = target.offers.find((c) => !picks.includes(c.i));
  const buy = direct ? budget(v, m, reserve, [...picks, direct.i]) : null;
  let advice: string;
  if (picked) advice = '目标已加入预算';
  else if (target.substitute) advice = '替补暂不纳入预算';
  else if (direct && buy) advice = buy.ok ? '货架已有，先留 ' + direct.p + ' 金' : buy.reason;
  else if (!canBuy) advice = cart.free ? '下一张会触发合成，暂不建议刷新' : '备战席已满';
  else if (!complete) advice = '队友信息不全，暂不比较刷新收益';
  else if (!left) advice = '估算余量为零';
  else if (!current.open && !upgrade?.open) advice = '升到 ' + target.tier + ' 本后再找';
  else if ((upgrade?.within ?? 0) > (current.within ?? 0)) advice = '先升到 ' + upgrade!.level + ' 本再刷新';
  else if (current.within) advice = '留在 ' + current.level + ' 本找牌';
  else if (!current.open && upgrade?.cost == null) advice = '等待升本费用同步';
  else advice = '预算不足，暂不刷新';
  return { cart, current, upgrade, complete, entries, target, left, picked, advice };
}
export function initialTarget(v: Position, m: Market): Card {
  const { entries } = inventory(v, m);
  const score = (u: Stock) => +(u.offers.length > 0) * 100 + +(u.count === u.merge - 1) * 20 + u.count;
  return entries.sort((a, b) => score(b) - score(a))[0];
}
