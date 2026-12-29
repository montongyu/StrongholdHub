const assert = require('node:assert/strict');
const path = require('node:path');
const { benchmark, consume } = require('../dist/hub/benchmark');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = path.resolve(__dirname, '..');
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
  last: 4,
  trace: 'a'.repeat(64),
};
for (const bad of [
  { policy: 'rule' },
  { seed: 90001 },
  { steps: -1 },
  { p95: null },
  { trace: '' },
  { invalid: 2 },
  { leaks: -1 },
]) {
  assert.throws(() => input({ ...game, ...bad }));
}
input(game);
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
