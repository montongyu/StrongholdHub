import type { Moment, Position } from './state';
import { own } from './bookmarks';

export type Cell = Position['shop'][number];
export type Appearance = { start: number; end: number; funded?: number; slot: number; price: number };
export type ProductHistory = { key: string; cell: Cell; hits: Appearance[] };
export function productKey(c: Cell) {
  return JSON.stringify([c.kind, c.chess, c.n, c.av, c.standInFor]);
}
// A continuous view is one appearance, even if locks, funds or other slots change.
// No assumption is made about whether the player purchased or rerolled it.
export function shelfHistory(steps: Moment[], reserve: number) {
  const seat = steps.find(own)?.state.mySeat;
  const byKey = new Map<string, ProductHistory>();
  let previous = new Map<string, Appearance>();
  for (const [at, s] of steps.entries()) {
    const v = s.state;
    const current = new Map<string, Appearance>();
    if (own(s) && v.mySeat === seat && v.phase === 'prep' && v.round > 0) {
      for (const c of v.shop) {
        if (!c.n || !c.kind || !Number.isInteger(c.i) || c.i < 0 || !Number.isInteger(c.p) || c.p < 0)
          continue;
        const key = productKey(c),
          identity = JSON.stringify([key, c.i, c.p, v.round]);
        if (current.has(identity)) continue;
        let hit = previous.get(identity);
        if (!hit) {
          hit = { start: at, end: at, slot: c.i, price: c.p };
          const group = byKey.get(key) ?? { key, cell: c, hits: [] };
          group.hits.push(hit);
          byKey.set(key, group);
        }
        hit.end = at;
        if (
          hit.funded === undefined &&
          v.gold != null &&
          v.gold - c.p >= reserve &&
          !v.choosing &&
          !v.selecting &&
          !v.prepReady &&
          !v.layoutPending &&
          !v.pendingCommand
        )
          hit.funded = at;
        current.set(identity, hit);
      }
    }
    previous = current;
  }
  return [...byKey.values()].sort((a, b) => b.hits.length - a.hits.length);
}
