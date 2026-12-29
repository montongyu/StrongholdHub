const assert = require('node:assert/strict');
const path = require('node:path');
const { benchmark, consume } = require('../dist/hub/benchmark');
const { tileChanges, changedRounds } = require('../dist/hub/ai-placements');
const { pairedLeaks } = require('../dist/hub/ai-leaks');
const losses = (...values) => values.map((lost) => ({ lost }));
const sample = pairedLeaks(losses(0, 2, 4, 17), losses(1, 4, 2));
assert.deepEqual(
  [sample.ai, sample.rule, sample.common, sample.peak, sample.gap, sample.max],
  [6, 7, 3, 1, 2, 17],
);
assert.deepEqual(sample.rows[3], { a: 17, b: null });
assert.equal(pairedLeaks(losses(1), losses(1, 2)).peak, -1);
assert.equal(pairedLeaks([], losses(1)).common, 0);
assert.equal(pairedLeaks(losses(0), losses(0)).max, 1);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = path.resolve(__dirname, '..');
const chess = require('../dist/engine/chess').loadChessData(root);
const { roster, portraits } = require('../dist/hub/market-catalog').supportCatalog(chess);
assert.equal(roster.length, 142);
const faces = new Map(portraits);
for (const name of ['Pith（优等生）', '预备干员-医疗', 'Touch', '烈夏']) {
  assert.ok(
    require('node:fs').existsSync(path.join(root, 'assets/operator-avatars', faces.get(name) + '.png')),
  );
}
const missing = benchmark(path.join(root, 'nonexistent', 'fixture'));
assert.equal(missing('start', 1).status, 'missing');
const state = { games: [], count: 1 };
const input = (x) => consume(state, JSON.stringify(x));
assert.throws(() => input({ runtime: 4 }));
input({ model: 'a'.repeat(64), simulator: 'b'.repeat(64), runtime: '1.32.0', unwanted: 'test' });
assert.ok(!('unwanted' in state.profile));
const game = {
  seed: 90000,
  policy: 'ai',
  invalid: 0,
  steps: 3,
  p95: 1.5,
  cleared: false,
  leaks: 1,
  last: 1,
  trace: require('node:crypto')
    .createHash('sha256')
    .update(Buffer.from([1, 22, 38]))
    .digest('hex'),
};
const placement = { name: '陨星', tier: 3, cell: 10, elite: true, facing: 'up' };
const buy = { code: 1, gold: 4, level: 1, name: '陨星' };
const wave = {
  seed: 90000,
  policy: 'ai',
  wave: 1,
  hp: 20,
  lost: 1,
  placed: [placement],
  actions: [buy, { code: 22, gold: 1, level: 1, name: '' }, { ...buy, code: 38, gold: 1 }],
};
for (const bad of [
  { wave: 0 },
  ...[
    [],
    null,
    [{ ...buy, code: 56 }],
    [{ ...buy, name: '' }],
    [{ ...buy, gold: -1 }],
    [{ ...buy, level: 7 }],
  ].map((actions) => ({ actions })),
  { wave: 2 },
  { lost: -1 },
  { placed: [placement, placement] },
  { placed: [{ ...placement, cell: 28 }] },
  { placed: [{ ...placement, facing: 'south' }] },
])
  assert.throws(() => input({ ...wave, ...bad }));
assert.throws(() => input(game));
input(wave);
const swapped = {
  ...wave,
  placed: [placement, { ...placement, cell: 11 }],
  actions: [
    { ...buy, code: 39 },
    { ...buy, code: 38 },
  ],
};
assert.deepEqual(
  tileChanges(swapped).map((c) => [c.unit.cell, c.requested, c.moved]),
  [
    [10, 11, true],
    [11, 10, true],
  ],
);
assert.equal(tileChanges({ ...swapped, placed: [placement] }), null);
assert.equal(tileChanges({ ...wave, placed: [{ ...placement, name: '同格不同人' }] }), null);
assert.deepEqual(changedRounds([wave, swapped], [swapped]), [0, 1]);
assert.deepEqual(changedRounds([wave]), []);
for (const bad of [
  { policy: 'rule' },
  { seed: 90001 },
  { steps: -1 },
  { p95: null },
  { trace: '' },
  { trace: 'b'.repeat(64) },
  { steps: 4 },
  { invalid: 2 },
  { leaks: -1 },
  { leaks: 5 },
]) {
  assert.throws(() => input({ ...game, ...bad }));
}
input(game);
assert.equal(state.games[0].waves.length, 1);
assert.equal(state.pending, undefined);
input({ ...game, policy: 'rule', invalid: 1 });
assert.ok(!('leaks' in state.games[1]));
assert.throws(() => input(game));
console.log('PASS benchmark protocol, ordering and unavailable model');
const run = benchmark(root);
async function test() {
  if (run().status === 'missing') {
    console.log('SKIP local model unavailable');
    return;
  }
  assert.equal(run('start', 999).status, 'idle');
  assert.equal(run('start', 10).status, 'running');
  assert.equal(run('start', 1).count, 10);
  for (let n = 0; n < 150 && !run().profile && run().status === 'running'; n++) await sleep(100);
  assert.ok(run().profile, 'failed to load model');
  assert.equal(run('cancel').status, 'cancelled');
  for (let n = 0; n < 120 && run('start', 1).status === 'cancelled'; n++) await sleep(100);
  assert.equal(run().status, 'running');
  const samples = [];
  for (let i = 0; i < 2; i++) {
    if (i) assert.equal(run('start', 1).status, 'running');
    for (let n = 0; n < 900 && run().status === 'running'; n++) await sleep(100);
    const result = run();
    assert.equal(result.status, 'complete');
    assert.equal(result.games.length, 2);
    assert.ok(result.games.every((g) => !g.invalid));
    for (const g of result.games) for (const w of g.waves) assert.ok(tileChanges(w));
    assert.ok(changedRounds(...result.games.map((g) => g.waves)).length);
    const comparison = pairedLeaks(...result.games.map((g) => g.waves));
    assert.deepEqual(
      [comparison.ai, comparison.rule, comparison.common, comparison.peak, comparison.gap],
      [10, 12, 14, 12, 9],
    );
    samples.push(result.games.map(({ p95, ...rest }) => rest));
    console.log(result.games.map((g) => [g.policy, g.steps, g.leaks, g.p95.toFixed(2)]));
  }
  assert.deepEqual(samples[0], samples[1]);
  console.log('PASS cancellation, restart and deterministic paired seed');
}
test().catch((error) => {
  run('cancel');
  console.error(error);
  process.exitCode = 1;
});
