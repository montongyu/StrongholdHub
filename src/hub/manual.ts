import { applyMoves } from '../main/plugins/formation';
import type { Inputs } from './simulation';

// The renderer references existing occupants. Coordinates and loadouts come only from the host snapshot.
export type Manual = { locks: number[]; targets: [number, number][]; facings?: [number,number][] };
export function arrange(inputs: Inputs, manual: Manual): Inputs {
  if ('error' in inputs) return inputs;
  const { before } = inputs;
  const invalid = { error: '位置已变化，请重新选择干员' };
  if (
    before.gameVersion !== 'V3_1_1' ||
    before.boss ||
    before.round < 1 ||
    before.round > 13 ||
    inputs.after ||
    inputs.reason ||
    !Array.isArray(manual?.targets) ||
    manual.targets.length === 1 ||
    (manual.facings !== undefined && !Array.isArray(manual.facings)) ||
    (manual.facings?.length ?? 0) > before.board.length ||
    (!manual.targets.length && !manual.facings?.length) ||
    manual.targets.length > before.board.length ||
    !Array.isArray(manual.locks) ||
    !manual.locks.every(Number.isSafeInteger)
  )
    return invalid;
  const ids = new Map(before.board.map((u) => [u.uid, u]));
  if (ids.size !== before.board.length) return invalid;
  const fixed = new Set([...manual.locks, ...before.summons.map((s) => s.ownerUid)]);
  const moves = [];
  for (const pair of manual.targets) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)) return invalid;
    const [uid, to] = pair;
    const u = ids.get(uid),
      dest = ids.get(to);
    if (!u || !dest || uid === to) return invalid;
    if (fixed.has(uid) || u.items.length || u.chessId !== u.baseChessId || u.standInFor)
      return { error: u.name + ' 受保护，请选择其他干员' };
    moves.push({ uid, x: dest.x, y: dest.y });
  }
  const turns = new Map<number, number>();
  for (const pair of manual.facings ?? []) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isSafeInteger)) return invalid;
    const [uid, dir] = pair;
    const u = ids.get(uid);
    if (!u || turns.has(uid) || dir < 0 || dir > 3 || u.dir === dir || u.dir < 0 || u.dir > 3) return invalid;
    if (fixed.has(uid) || u.items.length || u.chessId !== u.baseChessId || u.standInFor)
      return { error: u.name + ' 受保护，请选择其他干员' };
    turns.set(uid,dir);
  }
  const moved = moves.length ? applyMoves(before, { moves }) : before;
  if (!moved) return invalid;
  const board = moved.board.map(u => turns.has(u.uid) ? { ...u, dir: turns.get(u.uid)! } : u);
  return { before, after: { ...moved, board } };
}
