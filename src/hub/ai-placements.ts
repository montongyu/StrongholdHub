import type { Wave } from './benchmark';

// The simulator appends each accepted placement in decision order. Its placement
// summary keeps that order. Never infer identity by looking up a name alone.
export function tileChanges(wave: Wave) {
  const picks = wave.actions.filter((a) => a.code >= 28);
  if (picks.length !== wave.placed.length || picks.some((a, i) => a.name !== wave.placed[i].name))
    return null;
  return picks.map((a, i) => ({
    unit: wave.placed[i],
    requested: a.code - 28,
    moved: a.code - 28 !== wave.placed[i].cell,
  }));
}
export function changedRounds(left: Wave[], right?: Wave[]) {
  const rows: number[] = [];
  for (let at = 0; at < Math.max(left.length, right?.length ?? 0); at++) {
    if ([left[at], right?.[at]].some((w) => w && tileChanges(w)?.some((c) => c.moved))) rows.push(at);
  }
  return rows;
}
