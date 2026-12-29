const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
const { roundSummary, formatReport } = require('../dist/hub/report');
const { settlements } = require('../dist/hub/settlements');
const { audit, auditSummary } = require('../dist/hub/audit');
const base = 'scripts/fixtures/records/';
let n = 0;
for (const file of readdirSync(base).filter((f) => f.endsWith('.jsonl'))) {
  const { steps, outcomes } = analyze('.', base + file);
  const rows = roundSummary(steps, outcomes);
  console.log(file, outcomes.length, outcomes.filter((x) => x.at != null).length);
  for (const b of outcomes)
    if (b.at != null) {
      const v = steps[b.at].state;
      assert.equal(b.round, v.round);
      assert.equal(b.seat, v.mySeat);
      assert.ok(!v.prepReady && !v.layoutPending && v.phase === 'prep' && v.round <= 13);
    }
  for (const row of rows) {
    const a = steps[row.start].state,
      b = steps[row.end].state;
    assert.ok(a.mySeat && (!a.viewingSeat || a.viewingSeat === a.mySeat));
    assert.equal(a.mySeat, b.mySeat);
    assert.deepEqual(
      [row.gold, row.hp, row.balance, row.count, row.term],
      [a.gold, a.hp, b.gold, b.board.length, b.term],
    );
    assert.ok(row.start <= row.end);
  }
  if (file.includes('v3_1_1-single-full')) {
    assert.equal(rows.length, 15);
    assert.deepEqual([rows[7].gold, rows[7].balance], [12, 0]);
    assert.equal(outcomes.length, 12);
    assert.deepEqual([rows[7].kills, rows[7].leaks, rows[7].loss, steps[rows[7].at].frame], [29, 0, 0, 1058]);
    assert.equal(rows[2].leaks, null);
    const snapshot = steps[rows[7].at];
    const start = { kind: 'phase', state: { ...snapshot.state, phase: 'battle' } };
    const end = {
      kind: 'result',
      state: { ...start.state, phase: 'result', battle: { kills: 11, leaks: 3, loss: 2 } },
    };
    const collect = (...events) => {
      const result = settlements([snapshot]);
      events.forEach(result.accept);
      return result.finish();
    };
    for (const events of [
      [end],
      [start],
      [start, start, end],
      [start, end, end],
      [start, { ...end, state: { ...end.state, mySeat: 2 } }],
      [start, { ...end, state: { ...end.state, viewingSeat: 3 } }],
    ]) {
      assert.deepEqual(collect(...events), []);
    }
    assert.equal(collect(start, end)[0].at, 0);
    assert.equal(collect(start, { ...end, state: { ...end.state, hp: null } })[0].loss, null);
    for (const patch of [{ dn: 77 }, { x: 80 }, { eqn: ['另一件装备'] }, { c: 1111111 }]) {
      const board = structuredClone(start.state.board);
      Object.assign(board[0], patch);
      const [outcome] = collect({ ...start, state: { ...start.state, board } }, end);
      assert.equal(outcome.at, null);
      assert.equal(outcome.leaks, 3);
    }
  }
  n++;
}
assert.equal(n, 6);
const fake = (frame, extra) => ({
  frame,
  time: 12000,
  state: { mySeat: 1, round: 2, hp: null, term: 0, gold: 7, board: [{ name: 'PRIVATE' }], ...extra },
});
const test = roundSummary([
  fake(1),
  fake(2, { viewingSeat: 2, gold: 999 }),
  fake(3, { gold: 0 }),
  fake(4, { mySeat: 2, gold: 666 }),
  fake(5, { round: 3, hp: 'PRIVATE', gold: null }),
]);
assert.equal(test.length, 2);
assert.equal(formatReport([], []), null);
assert.equal(formatReport(test, ['PRIVATE']), null);
const result = formatReport(test, [1, 1, 2, 4, 5, 6]);
assert.doesNotMatch(result, /PRIVATE|999|666/);
assert.ok(result.includes('2\t00:12\t—\t7\t0\t0\t1\t1\t—\t—\t—\r\n'));
assert.ok(result.includes('3\t00:12\t—\t—\t—\t0\t1\t1\t—\t—\t—\r\n'));
console.log('PASS report projections, seat isolation and export', n);
async function checkBatch() {
  const rows = [
    { round: 1, at: 0, leaks: 0 },
    { round: 2, at: 5, leaks: 1 },
    { round: 3, at: null, leaks: 3 },
    { round: 4, at: 7, leaks: 6 },
    { round: 5, at: 9, leaks: null },
  ];
  const calls = [],
    completed = [];
  const result = async ({ step, revision }) => {
    assert.equal(revision, 42);
    calls.push(step);
    return { before: { meanLeaks: step }, seeds: 4 };
  };
  const job = new AbortController();
  await audit(rows, 42, completed, job.signal, result, (x) => {
    completed.push(x);
    job.abort();
  });
  assert.deepEqual(calls, [0]);
  await audit(rows, 42, completed, new AbortController().signal, result, (x) => completed.push(x));
  assert.deepEqual(calls, [0, 5, 7]);
  assert.deepEqual(auditSummary(rows, completed), { total: 3, mean: 5 / 3, worst: { round: 2, delta: 4 } });
  assert.equal(auditSummary(rows, []).mean, null);
  const stale = new AbortController();
  await audit(
    rows,
    42,
    [],
    stale.signal,
    async (q) => {
      stale.abort();
      return result(q);
    },
    () => assert.fail('late result'),
  );
  await assert.rejects(
    () =>
      audit(
        rows,
        42,
        [],
        new AbortController().signal,
        async () => ({ error: '数据变更' }),
        () => assert.fail(),
      ),
    /第 1 回合/,
  );
  console.log('PASS batch cancellation, resume, stale results and absolute error');
}
checkBatch().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
