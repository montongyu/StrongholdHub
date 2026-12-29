import type { Step } from '../engine/engine';
import type { Moment, Position } from './state';
import { unavailable } from './simulation';
import { own } from './bookmarks';

export type Settlement = {
  round: number;
  seat: number;
  kills: number;
  leaks: number;
  loss: number | null;
  at: number | null;
};
type Lineup = Pick<Position, 'board' | 'gameVersion' | 'mapId' | 'modeId' | 'mySeat' | 'round'>;
function signature(s: Lineup) {
  return JSON.stringify([
    s.mySeat,
    s.round,
    s.gameVersion,
    s.mapId,
    s.modeId,
    s.board
      .map((u) => [u.id, u.c, u.star, u.x, u.y, u.dn, u.eq, u.eqn, u.standInFor])
      .sort((a, b) => Number(a[0]) - Number(b[0])),
  ]);
}
// Only pair a settlement with an observed start of battle. Do not infer zero
// losses from a subsequent prep snapshot, or pair the result with a draft.
export function settlements(steps: Moment[]) {
  const starts = new Map<number, { seat: number; hp: number | null; at: number | null }>();
  const rows: Settlement[] = [];
  const ambiguous = new Set<number>();
  const valid = (x: unknown) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
  function accept({ state: v, kind }: Step) {
    if (kind !== 'result' && !(kind === 'phase' && v.phase === 'battle')) return;
    const { round, mySeat } = v;
    if (!valid(round) || !round || !mySeat || (v.viewingSeat != null && v.viewingSeat !== mySeat)) return;
    if (kind === 'phase') {
      if (starts.has(round)) {
        ambiguous.add(round);
        return;
      }
      let at = steps.length - 1;
      for (; at >= 0; at--) {
        const s = steps[at];
        if (s.state.round === round && own(s) && s.state.mySeat === mySeat && !unavailable(s.state)) break;
      }
      const same = at >= 0 && signature(steps[at].state) === signature(v);
      starts.set(round, { seat: mySeat, hp: v.hp, at: same ? at : null });
      return;
    }
    const start = starts.get(round);
    const b = v.battle;
    if (!start || start.seat !== mySeat || !b || !valid(b.kills) || !valid(b.leaks)) return;
    if (rows.some((r) => r.round === round)) {
      ambiguous.add(round);
      return;
    }
    rows.push({
      round,
      seat: mySeat,
      kills: b.kills,
      leaks: b.leaks,
      loss: valid(start.hp) && valid(v.hp) && valid(b.loss) ? b.loss : null,
      at: start.at,
    });
  }
  return {
    accept,
    finish: () =>
      rows.filter((row) => !ambiguous.has(row.round) && row.seat === steps.find(own)?.state.mySeat),
  };
}
