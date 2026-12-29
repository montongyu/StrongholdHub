import type { Recording, Position } from './state';
import type { Manual } from './manual';
import { unavailable } from './simulation';

export type Layout = { frame: number; slot: number; targets: Manual['targets'] };
export const layoutKey = (r: Recording) => 'hub.layouts.v1.' + r.fingerprint;
export const slotName = (n: number) => '站位 ' + ['A', 'B', 'C'][n];
export function frozen(u: Position['board'][number], locks: number[]) {
  return locks.includes(u.id) || !!(u.eq.length || u.star || u.standInFor);
}
export function eligible(v: Position) {
  return v.gameVersion === 'V3_1_1' && v.round >= 1 && v.board.length >= 2 && !unavailable(v);
}
export function decodeLayouts(rec: Recording, raw: string | null): Layout[] {
  if (raw === null) return [];
  const entries = JSON.parse(raw);
  const invalid = Error('无法读取站位，已保留本地存档');
  if (!Array.isArray(entries) || entries.length > 3 * rec.steps.length) throw invalid;
  const frames = new Map(rec.steps.map((s) => [s.frame, s.state]));
  const seen = new Set<string>();
  return entries.map((entry) => {
    const { frame, slot, targets } = entry ?? {};
    const state = frames.get(frame);
    const id = frame + '/' + slot;
    if (
      !state ||
      !eligible(state) ||
      ![0, 1, 2].includes(slot) ||
      seen.has(id) ||
      !Array.isArray(targets) ||
      targets.length < 2 ||
      targets.length > state.board.length
    )
      throw invalid;
    seen.add(id);
    const free = new Set(state.board.filter((u) => !frozen(u, [])).map((u) => u.id));
    const from = new Set<number>(),
      to = new Set<number>();
    for (const pair of targets) {
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)) throw invalid;
      const [a, b] = pair;
      if (a === b || !free.has(a) || !free.has(b) || from.has(a) || to.has(b)) throw invalid;
      from.add(a);
      to.add(b);
    }
    if (![...from].every((x) => to.has(x))) throw invalid;
    return { frame, slot, targets };
  });
}
export function layoutOrder(board: Position['board'], targets: Manual['targets']) {
  const order = new Map(targets.map(([from, to]) => [to, from]));
  return board.map((u) => order.get(u.id) ?? u.id);
}
export function sameLayout(a: Manual['targets'], b: Manual['targets']) {
  return a.length === b.length && a.every(([from, to]) => b.some(([u, v]) => u === from && v === to));
}
