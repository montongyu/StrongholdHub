import assert from 'node:assert/strict';
import { analyze, restore } from '../dist/hub/replay.js';
import { compare, unavailable } from '../dist/hub/simulation.js';
import { SimWorkerHostClient } from '../dist/main/sim-service.js';
import { advise } from '../src/hub/advice.mjs';
import { readRecord } from '../dist/engine/record.js';
import { loadChessData } from '../dist/engine/chess.js';
import { detectSeat, LiveEngine } from '../dist/engine/engine.js';

const file = 'scripts/fixtures/records/fixture-v3_1_1-single-full.jsonl';
const { steps } = analyze('.', file);
const host = new SimWorkerHostClient({
  hostScript: 'scripts/sim-worker-host.mjs',
  spRoot: 'vendor/stronghold-sim',
});
const signal = AbortSignal.timeout(120000);
const cases = [71, 157, 322, 449, 568, 708, 869, 1217, 1505, 1764];
const damage = (r) => r.unitStats.reduce((n, u) => n + u.avgDmg, 0);
const results = [];
try {
  for (const frame of cases) {
    const { state: v } = steps.find((s) => s.frame === frame);
    const p = advise(v).plans[0];
    const swap = {
      out: p.out.id,
      source: p.shop ? 'shop' : 'bench',
      incoming: p.shop ? p.unit.i : p.unit.id,
    };
    const input = restore('.', file, frame, swap);
    const { before: a, after: b } = input;
    assert.ok(b, frame + ' ' + (input.error ?? input.reason));
    assert.deepEqual(a, restore('.', file, frame).before);
    assert.equal(b.funds, p.balance);
    assert.equal(b.roundStats.spent - a.roundStats.spent, p.cost);
    assert.equal(b.roundStats.buys - a.roundStats.buys, +p.shop);
    assert.equal(b.bench.length, a.bench.length + +p.shop);
    assert.ok(b.bench.some((u) => u.uid === swap.out));
    const unit = b.board.find((u) => u.name === p.unit.n);
    assert.deepEqual([unit.x, unit.y, unit.dir], [p.out.x, p.out.y, p.out.dn]);
    for (const bond of a.bonds) assert.equal(b.bonds.find((b) => b.id === bond.id).layers, bond.layers);
    if (frame === 869) {
      assert.ok(b.bonds.find((b) => b.id === 'indomShip').active);
      assert.ok(!a.bonds.find((b) => b.id === 'indomShip').active);
      for (const change of [
        { mapId: null },
        { modeId: null },
        { viewingSeat: 4 },
        { prepReady: true },
        { round: 14 },
        { gameVersion: null },
      ])
        assert.ok(unavailable({ ...v, ...change }));
      assert.ok(restore('.', file, frame, { ...swap, incoming: 9999 }).reason);
      const c = new AbortController();
      const aborted = compare(host, input, c.signal);
      c.abort();
      await assert.rejects(aborted, { name: 'AbortError' });
    }
    const result = await compare(host, input, signal);
    assert.ok(result.after);
    const { before, after } = result;
    if (frame === 869) {
      assert.deepEqual(result, await compare(host, input, signal));
      assert.equal(before.meanLeaks, 6);
      assert.equal(after.meanLeaks, 9.25);
    }
    results.push([
      frame,
      damage(before),
      damage(after),
      before.meanLeaks,
      after.meanLeaks,
      before.meanLpr,
      after.meanLpr,
    ]);
    console.log(v.round, p.out.n, '->', p.unit.n, JSON.stringify(results.at(-1)));
  }
  // Reference numbers are deterministic simulations, not recorded damage.
  assert.deepEqual(results, [
    [71, 22440, 22440, 0, 0, 0, 0],
    [157, 33660, 33660, 0, 0, 0, 0],
    [322, 52950, 64242, 2, 1.5, 2, 1.5],
    [449, 75266, 75265, 0, 0, 0, 0],
    [568, 125307, 122679, 0, 0, 0, 0],
    [708, 304491, 304491, 0, 0, 0, 0],
    [869, 222364, 208035, 6, 9.25, 6, 9.25],
    [1217, 272587, 272589, 0, 0, 0, 0],
    [1505, 261704, 261704, 0, 0, 0, 0],
    [1764, 836042, 836601, 0, 0, 0, 0],
  ]);
  console.log('PASS paired comparisons', results.length);
  // Only compare against actual outcomes at the final adjustable lineup.
  const { frames } = readRecord(file);
  const engine = new LiveEngine(loadChessData('.'), detectSeat(frames), true);
  let settled = 0;
  for (const f of frames) {
    for (const event of engine.push(f)) {
      if (event.kind !== 'result' || event.state.round >= 14) continue;
      const { round, battle } = event.state;
      const last = steps.findLast((s) => s.state.round === round && !unavailable(s.state));
      const { before } = await compare(host, restore('.', file, last.frame), signal);
      assert.deepEqual(
        [before.meanLeaks, before.meanLpr],
        [battle.leaks, battle.loss],
        'last adjustable lineup R' + round,
      );
      settled++;
    }
  }
  assert.equal(settled, 12);
  console.log('PASS single-player zero-leak rounds', settled);
  const multi = [];
  for (const version of ['v3_1_1', 'v3_1']) {
    const path = 'scripts/fixtures/records/fixture-' + version + '-multi-full.jsonl';
    const { steps } = analyze('.', path);
    const { frames } = readRecord(path);
    const game = new LiveEngine(loadChessData('.'), detectSeat(frames), true);
    for (const frame of frames) {
      for (const event of game.push(frame)) {
        if (event.kind !== 'result' || event.state.round >= 14) continue;
        const { round, battle } = event.state;
        if (!battle.leaks && !battle.loss) continue;
        const last = steps.findLast((s) => s.state.round === round && !unavailable(s.state));
        const { before } = await compare(host, restore('.', path, last.frame), signal);
        multi.push([last.frame, before.meanLeaks, battle.leaks, before.meanLpr, battle.loss]);
      }
    }
  }
  // Own-board estimate vs. end-of-round HP after team assistance, different scopes.
  assert.deepEqual(multi, [
    [995, 3, 5, 3, 0],
    [1293, 6.75, 14, 5.75, 0],
    [2374, 21.75, 20, 10, 0],
    [312, 2.75, 2, 2.75, 0],
    [490, 4.5, 4, 4.5, 4],
    [759, 0, 1, 0, 0],
  ]);
  console.table(
    multi.map(([frame, predictedLeaks, leaks, predictedLoss, finalLoss]) => ({
      frame,
      predictedLeaks,
      leaks,
      predictedLoss,
      finalLoss,
    })),
  );
} finally {
  host.dispose(true);
}
