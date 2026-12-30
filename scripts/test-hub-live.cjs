const { strict: assert } = require('node:assert');
const { buildLiveView } = require('../dist/hub/live');
const { analyze } = require('../dist/hub/replay');
const { advise } = require('../src/hub/advice.mjs');
const { recentRecords } = require('../dist/hub/records');
const path = require('node:path');
const { LiveEngine, detectSeat } = require('../dist/engine/engine');
const { loadChessData } = require('../dist/engine/chess');
const { readRecord } = require('../dist/engine/record');
const root = process.cwd();

function verify(file) {
  const { frames } = readRecord(file);
  const chess = loadChessData(root);
  const engine = new LiveEngine(chess, detectSeat(frames) ?? undefined, false);
  let sawPreview = false;
  const status = { phase: 'playing', frames: 0, match: { midJoin: true } };
  const { steps } = analyze(root, file);
  let last,
    updates = 0;
  for (const frame of frames) {
    engine.push(frame);
    if (engine.current.phase === 'prematch' && engine.current.banPool?.source === 'prematch') {
      const preview = buildLiveView(true, { phase: 'waiting' }, engine.current, 0, frame.t, chess);
      assert.equal(preview.state, null);
      assert.ok(preview.analysis?.groups.length);
      assert.ok(preview.analysis.groups.every((g) => !g.confirmed));
      assert.equal(buildLiveView(false, null, engine.current, 0, frame.t, chess).analysis, null);
      sawPreview = true;
    }
    if (engine.current.phase === 'prematch' && engine.current.banPool?.source === 'battle') {
      const confirmed = buildLiveView(true, { phase: 'playing' }, engine.current, 100, 101, chess);
      assert.ok(confirmed.analysis?.groups[0].confirmed);
      assert.equal(confirmed.state, null);
    }
    if (frame.dir === 's2c') last = frame.t;
    status.frames++;
    if (!last) continue;
    const live = buildLiveView(true, status, engine.current, last, frame.t);
    if (!live.state) continue;
    assert.equal(live.age, Math.floor((frame.t - last) / 1000));
    if (live.state.phase !== 'prep') assert.equal(advise(live.state).plans.length, 0);
    if (live.state.phase === 'prep' && live.state.shop.length) updates++;
  }
  assert.ok(updates > 0);
  if (file.includes('fixture-v3_1_1-single-full')) assert.ok(sawPreview);
  for (const [active, phase, warning, delay] of [
    [false, 'playing', false, 0],
    [true, 'waiting', false, 0],
    [true, 'playing', true, 200],
    [true, 'playing', false, 15000],
    [true, 'finishing', false, 0],
    [true, 'saved', false, 0],
  ]) {
    const state = buildLiveView(
      active,
      { ...status, phase, captureWarning: warning ? 'warning' : undefined },
      engine.current,
      last,
      last + delay,
      chess,
    );
    assert.equal(state.state, null);
    assert.equal(state.analysis, null);
  }
  const recovered = buildLiveView(true, status, engine.current, last + 16000, last + 16010);
  assert.ok(recovered.state && recovered.age === 0);
  console.log('PASS live stream and fallback', {
    frames: frames.length,
    updates,
    steps: steps.length,
    rounds: [...new Set(steps.map((x) => x.state.round))],
  });
}
const { startupListener } = require('../dist/hub/startup');
assert.match(
  buildLiveView(true, { phase: 'starting', message: '等待管理员授权' }, {}, 0, 0).message,
  /Windows/,
);
const forbidden = () => {
  throw Error('unexpected capture');
};
assert.equal(startupListener(true, () => false, forbidden)(true), false);
assert.equal(startupListener(false, () => false, forbidden)(false), false);
const failed = startupListener(false, () => false, forbidden);
assert.throws(() => failed(true), /unexpected capture/);
assert.equal(failed(true), false);
console.log('PASS automated checks and failed startup cannot trigger capture retries');

(async () => {
  verify('scripts/fixtures/records/fixture-v3_1_1-single-full.jsonl');
  verify('scripts/fixtures/records/fixture-v3_1-multi-no300.jsonl');
  if (process.argv.includes('--latest') || process.argv.includes('--recent')) {
    const dir = path.join(root, 'records');
    const list = await recentRecords(dir);
    assert.ok(list.length);
    for (const entry of process.argv.includes('--recent') ? list : list.slice(0, 1))
      verify(path.join(dir, entry.file));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
