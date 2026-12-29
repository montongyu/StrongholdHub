import type { Recording, Moment } from './state';
export type Bookmark = { frame: number; text: string };
export const markKey = (rec: Recording) => 'hub.marks.v1.' + rec.fingerprint;

export function decodeMarks(raw: string | null, steps: Moment[]): Bookmark[] {
  if (raw == null) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || value.length > steps.length) throw Error('标记数量异常');
  const frames = new Set(steps.map((s) => s.frame));
  const marks: Bookmark[] = [];
  for (const item of value) {
    if (!item || !frames.delete(item.frame) || typeof item.text !== 'string' || item.text.length > 120)
      throw Error('标记格式异常');
    marks.push({ frame: item.frame, text: item.text });
  }
  return marks.sort((a, b) => a.frame - b.frame);
}

export function updateMarks(list: Bookmark[], frame: number, text: string | null): Bookmark[] {
  const next = list.filter((row) => row.frame !== frame);
  if (text !== null) next.push({ frame, text: text.trim().slice(0, 120) });
  return next.sort((a, b) => a.frame - b.frame);
}

export function stamp(t: number) {
  return [Math.floor(t / 60000), Math.floor(t / 1000) % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export function own(s: Moment) {
  return !!s.state.mySeat && (s.state.viewingSeat == null || s.state.mySeat === s.state.viewingSeat);
}
export function names(units: Pick<Moment['state']['board'][number], 'n' | 'star'>[]) {
  const counts = new Map<string, number>();
  for (const u of units) {
    const name = (u.star ? '精锐·' : '') + u.n;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Array.from(counts, ([name, n]) => (n > 1 ? name + ' ×' + n : name)).join('、');
}
export function changes(a: Moment, b: Moment) {
  if (!own(a) || !own(b) || a.state.mySeat !== b.state.mySeat) return null;
  const left = a.state,
    right = b.state;
  const diff = (x: number | null | undefined, y: number | null | undefined) =>
    x == null || y == null ? null : y - x;
  const incoming = right.board.filter((u) => !left.board.some((p) => p.id === u.id && p.c === u.c));
  const outgoing = left.board.filter((u) => !right.board.some((p) => p.id === u.id && p.c === u.c));
  const moved = right.board.filter((u) =>
    left.board.some((p) => p.id === u.id && p.c === u.c && (p.x !== u.x || p.y !== u.y)),
  );
  const turned = right.board.filter((u) =>
    left.board.some((p) => p.id === u.id && p.c === u.c && p.dn >= 0 && u.dn >= 0 && p.dn !== u.dn),
  );
  const equipment = right.board.filter((u) =>
    left.board.some((p) => p.id === u.id && p.c === u.c && JSON.stringify(p.eqn) !== JSON.stringify(u.eqn)),
  );
  return {
    gold: diff(left.gold, right.gold),
    hp: diff(left.hp, right.hp),
    term: diff(left.term, right.term),
    incoming,
    outgoing,
    moved,
    turned,
    equipment,
    activated: right.bonds.filter((x) => !left.bonds.some((y) => x.id === y.id)).map((x) => x.name),
    lost: left.bonds.filter((x) => !right.bonds.some((y) => x.id === y.id)).map((x) => x.name),
  };
}
