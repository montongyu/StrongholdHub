import { chance, inventory } from '../../src/hub/market';
import type { Market } from '../../src/hub/market-catalog';
import type { Position } from '../../src/hub/state';
import type { RecordItem } from './atlas';
import { members, countBond, type Resources, type Sketch, type Piece } from './workshop-model';

export type Trial = {
  left: number;
  pool: number;
  slots: number;
  rolls: number;
  gold: number;
  reserve: number;
  price: number;
  cost: number;
};
export function experiment(t: Trial) {
  if (t.left > t.pool || t.pool <= 0 || t.slots < 1 || t.cost < 1) return null;
  const affordable = Math.max(0, Math.floor((t.gold - t.reserve - t.price) / t.cost));
  const odds = (n: number) => chance(t.left, t.pool, t.slots, n);
  const threshold = (p: number) => {
    if (!t.left) return null;
    if (t.left === t.pool) return 1;
    const n = Math.ceil(Math.log1p(-p) / (t.slots * Math.log1p(-t.left / t.pool)));
    return n > 1 && odds(n - 1) >= p ? n - 1 : n;
  };
  return { odds, affordable, threshold };
}
export function trialFrom(v: Position, m: Market, id: string, reserve: number) {
  const { entries, complete } = inventory(v, m);
  const target = entries.find((x) => x.av === id && !x.substitute);
  const level = v.term!;
  if (!complete || !target || target.tier > level || !m.slots[level]?.chess || v.gold == null) return;
  const pool = entries.filter((x) => x.tier <= level).reduce((sum, x) => sum + x.left, 0);
  return {
    left: target.left,
    pool,
    slots: m.slots[level].chess,
    rolls: 5,
    gold: v.gold,
    reserve,
    price: target.price,
    cost: m.refresh,
  };
}
export function promotion(op: RecordItem, held: number, level: number, price: number, reward: number) {
  const need = op.merge! - held,
    spend = price * need,
    sell = op.advanced!.sell!,
    now = op.normal!.sell! * held;
  return {
    need,
    spend,
    sell,
    now,
    tier: Math.min(6, level + 1),
    net: sell + reward - spend,
    diff: sell + reward - spend - now,
  };
}
export function devour(r: Resources, draft: Sketch, ordinary: boolean) {
  const bond = r.db.byId.get('egirShip')!;
  const count = countBond(r, draft, bond);
  const active = count >= bond.thresholds![0];
  const field = draft.units.filter((p) => p.pos < 45);
  const carriers = field
    .filter((p) => members(r, p).has(bond.id))
    .sort((a, b) => Math.floor(b.pos / 9) - Math.floor(a.pos / 9) || a.pos - b.pos);
  const links = new Map<Piece, Piece[]>();
  const victims = new Set<Piece>();
  // Versioned boards are indexed from the top in the editor, from the bottom in the simulator.
  for (const p of carriers) {
    const marked: Piece[] = [];
    links.set(p, marked);
    if (!active) continue;
    let x = p;
    for (;;) {
      const pos = x.pos + [-9, 1, 9, -1][x.dir];
      const t = field.find((u) => u.pos === pos);
      if (
        !t ||
        Math.abs((pos % 9) - (x.pos % 9)) > 1 ||
        t === p ||
        marked.includes(t) ||
        links.get(t)?.includes(p)
      )
        break;
      marked.push(t);
      victims.add(t);
      if (!carriers.includes(t)) break;
      x = t;
    }
  }
  const rows = carriers.map((p) => {
    const chain = links.get(p)!;
    const stat = (name: string) =>
      chain.reduce((n, t) => {
        const op = r.db.byId.get(t.id)!;
        return (
          n + Number((t.elite ? op.advanced : op.normal)?.stats?.find(([key]) => key === name)?.[1] ?? 0)
        );
      }, 0);
    return { p, chain, atk: stat('攻击'), block: stat('阻挡') };
  });
  const layers = ordinary ? [...victims].reduce((n, p) => n + r.db.byId.get(p.id)!.tier!, 0) : 0;
  return { active, count, rows, layers, targets: victims.size };
}

export type Match = {
  detail?: string;
  key: string;
  title: string;
  date?: string;
  outcome?: string;
  time: number;
};
export function summarize(rows: Match[], days: number, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const matches = [...new Map(rows.map((row) => [row.key, row])).values()]
    .filter((row) => !days || (row.time >= +start && row.time <= +now))
    .sort((a, b) => b.time - a.time);
  const wins = matches.filter((m) => m.outcome === '通关').length;
  const losses = matches.filter((m) => m.outcome?.endsWith('止步')).length;
  const unknown = matches.length - wins - losses;
  const rounds = new Map<number, number>();
  for (const m of matches) {
    const hit = /^R(\d+)止步$/.exec(m.outcome ?? '');
    if (hit) rounds.set(+hit[1], (rounds.get(+hit[1]) ?? 0) + 1);
  }
  return {
    matches,
    wins,
    losses,
    unknown,
    rounds: [...rounds].sort((a, b) => a[0] - b[0]),
    rate: wins + losses ? wins / (wins + losses) : null,
  };
}
