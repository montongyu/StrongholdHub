import type { ChessData } from '../engine/chess';
import type { LiveEngine, SimSnapshot, SimUnitSnapshot } from '../engine/engine';
import type { SimHost, SimResult } from '../main/sim-service';
import { project, type Position } from './state';

export type Swap = { out: number; source: 'shop' | 'bench'; incoming: number };
export type Request = {
  revision: number;
  step: number | 'live';
  swap?: Swap;
  optimize?: number[];
  manual?: import('./manual').Manual;
};
export type Layout = { checked: number; moved: number[]; layersOnly: boolean };
type Forecast = Pick<
  SimResult,
  'meanLeaks' | 'meanLpr' | 'minLeaks' | 'maxLeaks' | 'clearProb' | 'layerGains' | 'assumptions' | 'unitStats'
> & { positions: Record<number, string> };
export type Comparison =
  | { error: string }
  | { before: Forecast; after?: Forecast; reason?: string; seeds: number; layout?: Layout };
export type Inputs = { error: string } | { before: SimSnapshot; after?: SimSnapshot; reason?: string };

export function unavailable(v: Position) {
  if (!v.mySeat || (v.viewingSeat != null && v.viewingSeat !== v.mySeat)) return '请切回本机视角';
  if (!v.mapId || !v.modeId) return '缺少开局地图或模式，无法推演';
  if (!['V3_1_1', 'V3_1'].includes(v.gameVersion ?? '')) return '暂不支持该版本';
  if (v.round >= 14) return '仅支持常规波次，Boss 实战数据见伤害页';
  if (
    v.phase !== 'prep' ||
    v.prepReady ||
    v.choosing ||
    v.selecting ||
    v.layoutPending ||
    !v.board.length ||
    v.gold == null
  )
    return '等待休整期阵容同步';
  return '';
}

export function prepare(engine: LiveEngine, chess: ChessData, swap?: Swap): Inputs {
  const v = engine.current;
  const error = unavailable(project(v));
  if (error) return { error };
  const before = engine.buildSimSnapshot();
  if (!before?.waveActions.length || !before.hasLoadouts || before.seat !== v.mySeat)
    return { error: '缺少站位、配装或波次数据' };
  if (!swap) return { before };
  const skip = (reason: string) => ({ before, reason });
  const data = chess.versions.get(v.gameVersion!)!;
  const out = v.board.find((u) => u.id === swap.out);
  const original = before.board.find((u) => u.uid === swap.out);
  if (
    !data ||
    !original ||
    !out ||
    out.star ||
    out.eq.length ||
    original.items.length ||
    out.standInFor ||
    before.board.length !== v.board.length ||
    before.bench.length !== v.bench.length ||
    !v.board.every((u) =>
      before.board.some((b) => b.uid === u.id && b.x === u.x && b.y === u.y && b.dir === u.dn),
    ) ||
    !v.bench.every((u) => before.bench.some((b) => b.uid === u.id && b.handSlot === u.slot)) ||
    new Set(v.bench.map((u) => u.slot)).size !== v.bench.length ||
    v.bench.some((u) => u.slot < 0 || u.slot >= 10)
  )
    return skip('阵容或格位尚未同步');
  if (
    before.summons.some((s) => s.ownerUid === out.id) ||
    before.cmdUses.some((c) => c.targetEntityId === out.id)
  )
    return skip('换出干员有关联召唤物或指令');
  const after = structuredClone(before);
  const { x, y, dir } = original;
  let slot: number;
  let incoming: SimUnitSnapshot;
  let member: Pick<typeof out, 'id' | 'c' | 'av' | 'n' | 'star'>;
  if (swap.source === 'shop') {
    const cell = v.shop.find((c) => c.i === swap.incoming);
    if (
      !cell?.chess ||
      cell.kind !== 'char' ||
      cell.standInFor ||
      !Number.isInteger(cell.p) ||
      cell.p < 0 ||
      cell.p > before.funds ||
      v.bench.length >= 10 ||
      [...v.board, ...v.bench].some((u) => u.n === cell.n)
    )
      return skip('无法确认购买条件');
    const chessId = data.charIds.get(cell.chess);
    if (!chessId || data.upgradeOf.has(chessId)) return skip('无法确认棋子形态');
    const loadout = engine.getPlayerLoadouts(before.seat).find((l) => l.chessId === chessId);
    if (!loadout || !cell.av || loadout.charId !== cell.av) return skip('缺少换入干员配装');
    const id = 1 + Math.max(...[...before.board, ...before.bench].map((u) => u.uid));
    incoming = {
      uid: id,
      chessId,
      baseChessId: chessId,
      charId: cell.av,
      name: cell.n,
      x,
      y,
      dir,
      items: [],
      loadout: structuredClone(loadout),
    };
    member = { id, c: cell.chess, n: cell.n, av: cell.av, star: '' };
    slot = 0;
    while (v.bench.some((u) => u.slot === slot)) slot++;
    after.funds -= cell.p;
    after.roundStats.buys++;
    after.roundStats.gainedChess++;
    after.roundStats.spent += cell.p;
  } else if (swap.source === 'bench') {
    const unit = v.bench.find((u) => u.id === swap.incoming);
    const at = after.bench.findIndex((u) => u.uid === swap.incoming);
    if (
      !unit ||
      at < 0 ||
      unit.standInFor ||
      v.board.some((u) => u.n === unit.n) ||
      v.bench.filter((u) => u.n === unit.n).length !== 1
    )
      return skip('无法确认备战席干员');
    member = unit;
    slot = unit.slot;
    incoming = after.bench.splice(at, 1)[0];
    delete incoming.slot;
    delete incoming.handSlot;
    Object.assign(incoming, { x, y, dir });
  } else return skip('未知的换人来源');

  after.board[before.board.indexOf(original)] = incoming;
  after.bench.push({ ...structuredClone(original), slot, handSlot: slot, x: 0, y: -slot, dir: 1 });
  const old = engine.estimateLineup(v.board, v.bench);
  const next = engine.estimateLineup(
    v.board.map((u) => (u === out ? member : u)),
    [...v.bench.filter((u) => u.id !== member.id), out],
  );
  // Keep authoritative counts for untouched covenants and all accumulated layers.
  const rows = new Map(after.bonds.map((b) => [b.id, b]));
  for (const id of new Set([...old, ...next].map((b) => b.id))) {
    const a = old.find((b) => b.id === id),
      b = next.find((b) => b.id === id);
    if (a?.count === b?.count && a?.active === b?.active) continue;
    const wire = rows.get(id);
    if ((wire?.count ?? 0) !== (a?.count ?? 0) || !!wire?.active !== !!a?.active)
      return skip('换人涉及的盟约人数与记录不一致');
    rows.set(id, { id, count: b?.count ?? 0, active: !!b?.active, layers: wire?.layers ?? 0 });
  }
  after.bonds = [...rows.values()];
  return { before, after };
}

const seeds = 4;
export async function compare(host: SimHost, inputs: Inputs, signal: AbortSignal): Promise<Comparison> {
  if ('error' in inputs) return inputs;
  function run(snapshot: SimSnapshot) {
    return new Promise<Forecast>((resolve, reject) => {
      signal.throwIfAborted();
      const id = host.nextId();
      const abort = () => {
        host.cancel(id);
        reject(signal.reason);
      };
      signal.addEventListener('abort', abort, { once: true });
      const cleanup = () => signal.removeEventListener('abort', abort);
      host.run({
        id,
        snapshot,
        priority: 'high',
        seeds,
        seedOffset: 0,
        error: () => {
          cleanup();
          reject(Error('推演失败'));
        },
        result: (r, raw) => {
          cleanup();
          if (
            r.errors ||
            r.seeds !== seeds ||
            r.round !== snapshot.round ||
            r.seat !== snapshot.seat ||
            ![r.meanLeaks, r.meanLpr, r.clearProb, r.minLeaks, r.maxLeaks].every(Number.isFinite)
          )
            return reject(Error('推演样本不完整'));
          const { meanLeaks, meanLpr, minLeaks, maxLeaks, clearProb, unitStats, assumptions } = r;
          // The upstream summary hides gains below half a layer. A 1/4 gain still matters in a comparison.
          const layerGains =
            raw?.layerGains.map(({ id, name, total }) => ({ id, name, avgLayers: total / seeds })) ??
            r.layerGains;
          const positions = Object.fromEntries(
            snapshot.board.map((u) => [u.uid, 7 - u.x + '行' + (u.y - 1) + '列']),
          );
          resolve({
            meanLeaks,
            meanLpr,
            minLeaks,
            maxLeaks,
            clearProb,
            layerGains,
            unitStats,
            assumptions,
            positions,
          });
        },
      });
    });
  }
  const before = await run(inputs.before);
  const after = inputs.after ? await run(inputs.after) : undefined;
  return { before, after, seeds, reason: inputs.reason };
}
