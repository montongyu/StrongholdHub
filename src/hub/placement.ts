import { Worker, parentPort, workerData } from 'node:worker_threads';
import {
  applyMoves,
  floors,
  preservesLayers,
  parseProposals,
  type FormationProposal,
} from '../main/plugins/formation';
import { StrongholdBackend } from '../main/plugins/sim-backend';
import type { SimHost, SimResult } from '../main/sim-service';
import type { SimSnapshot } from '../engine/engine';
import type { Comparison } from './simulation';

// ArkWei's full optimizer also changes facing and uses empty tiles. Instead
// score only occupied-tile permutations using its underlying simulateRound.
export function propose(s: SimSnapshot, locks: number[]) {
  const { GAME_DATA: g } = require('../../vendor/arkwei/data.mjs');
  const { simulateRound } = require('../../vendor/arkwei/engine.mjs');
  if (s.gameVersion !== g.meta.id) return [];
  const fixed = new Set([...locks, ...s.summons.map((u) => u.ownerUid)]);
  const available = s.board.filter(
    (u) => !fixed.has(u.uid) && !u.standInFor && !u.items.length && u.chessId === u.baseChessId,
  );
  const units = [...s.board, ...s.bench].map((u) => ({
    uid: String(u.uid),
    opId: g.operators.find((op: { charId: string }) => op.charId === u.charId)?.id,
    quality: u.chessId === u.baseChessId ? 'initial' : 'elite',
    equipment: u.items,
    zone: s.board.includes(u) ? 'board' : 'bench',
    x: u.y - 2,
    y: 6 - u.x,
    facing: ['up', 'right', 'down', 'left'][u.dir],
  }));
  const state = {
    units,
    round: s.round,
    boardCols: 8,
    boardRows: 5,
    strategyId: s.bandId,
    bondActivationMode: 'manual',
    manualActiveBonds: s.bonds.filter((b) => b.active).map((b) => b.id),
    initialStacks: Object.fromEntries(s.bonds.map((b) => [b.id, b.layers])),
  };
  const canScore = units.every(
    (u) => u.opId && (u.zone === 'bench' || (u.x >= 0 && u.y >= 0 && u.x < 8 && u.y < 5)),
  );
  const choices: { proposal: FormationProposal; score: number; distance: number }[] = [];
  for (const [i, a] of available.entries())
    for (const b of available.slice(i + 1)) {
      if (
        a.chessId === b.chessId &&
        a.dir === b.dir &&
        JSON.stringify(a.loadout) === JSON.stringify(b.loadout)
      )
        continue;
      const proposal = {
        moves: [
          { uid: a.uid, x: b.x, y: b.y },
          { uid: b.uid, x: a.x, y: a.y },
        ],
      };
      let score = 0;
      if (canScore) {
        const sim = simulateRound({
          ...state,
          units: units.map((u) => {
            const dest = proposal.moves.find((m) => String(m.uid) === u.uid);
            return dest ? { ...u, x: dest.y - 2, y: 6 - dest.x } : u;
          }),
        });
        for (const id of Object.keys(sim.summaryByBond)) {
          const bond = sim.summaryByBond[id];
          if (bond.active && sim.bondViews[id]?.stackable) score += bond.totalGain;
        }
      }
      choices.push({ proposal, score, distance: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) });
    }
  return choices
    .sort((a, b) => b.score - a.score || b.distance - a.distance)
    .slice(0, 8)
    .map((c) => c.proposal);
}
if (parentPort && workerData?.hubPlacement)
  parentPort.postMessage(propose(workerData.snapshot, workerData.locks));

function candidates(snapshot: SimSnapshot, locks: number[], signal: AbortSignal) {
  return new Promise<FormationProposal[]>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(__filename, { workerData: { hubPlacement: true, snapshot, locks } });
    const stop = () => void worker.terminate();
    signal.addEventListener('abort', stop, { once: true });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => {
      signal.removeEventListener('abort', stop);
      reject(Error('取消搜索'));
    });
  });
}

function summarize(r: SimResult, s: SimSnapshot) {
  const { meanLeaks, meanLpr, minLeaks, maxLeaks, clearProb, layerGains, unitStats, assumptions } = r;
  const positions = Object.fromEntries(s.board.map((u) => [u.uid, 7 - u.x + '行' + (u.y - 1) + '列']));
  return { meanLeaks, meanLpr, minLeaks, maxLeaks, clearProb, layerGains, unitStats, assumptions, positions };
}
export async function optimize(
  host: SimHost,
  s: SimSnapshot,
  locks: number[],
  signal: AbortSignal,
): Promise<Comparison> {
  if (s.gameVersion !== 'V3_1_1') return { error: '站位搜索仅支持 V3_1_1' };
  const proposals = parseProposals(await candidates(s, locks, signal));
  if (!proposals.length) return { error: '没有可互换的干员，请检查锁定和装备' };
  const backend = new StrongholdBackend(host),
    seeds = 4;
  const evaluate = async (snap: SimSnapshot) => {
    const r = await backend.evaluate(snap, seeds, signal);
    if (
      r.errors ||
      r.seeds !== seeds ||
      r.round !== s.round ||
      r.seat !== s.seat ||
      ![r.meanLpr, r.meanLeaks, r.clearProb].every(Number.isFinite)
    )
      throw Error('样本不完整');
    return r;
  };
  const base = await evaluate(s);
  const minimum = floors(base);
  const layers = (r: SimResult) => r.layerGains.reduce((sum, b) => sum + b.avgLayers, 0);
  let best = base,
    next = s,
    moved: number[] = [],
    checked = 0;
  const multi = s.modeId?.startsWith('mode_multi');
  const quality = (r: SimResult) =>
    multi
      ? [r.meanLeaks, r.meanLpr, -r.clearProb, -layers(r)]
      : [r.meanLpr, r.meanLeaks, -r.clearProb, -layers(r)];
  for (const p of proposals) {
    const snap = applyMoves(s, p);
    if (!snap || p.moves.some((m) => locks.includes(m.uid))) continue;
    const r = await evaluate(snap);
    checked++;
    if (
      r.scheduledCount !== base.scheduledCount ||
      r.meanLeaks > base.meanLeaks ||
      r.meanLpr > base.meanLpr ||
      r.clearProb < base.clearProb ||
      !preservesLayers(minimum, r)
    )
      continue;
    const diff = quality(r)
      .map((x, i) => x - quality(best)[i])
      .find((x) => x !== 0);
    if (diff != null && diff < 0) {
      best = r;
      next = snap;
      moved = p.moves.map((m) => m.uid);
    }
  }
  const layersOnly =
    best !== base &&
    best.meanLeaks === base.meanLeaks &&
    best.meanLpr === base.meanLpr &&
    best.clearProb === base.clearProb;
  return {
    before: summarize(base, s),
    after: best !== base ? summarize(best, next) : undefined,
    seeds,
    layout: { checked, moved, layersOnly },
  };
}
