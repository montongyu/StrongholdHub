const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
const { roundSummary, formatReport } = require('../dist/hub/report');
const base = 'scripts/fixtures/records/';
let n = 0;
for (const file of readdirSync(base).filter((f) => f.endsWith('.jsonl'))) {
  const { steps } = analyze('.', base + file);
  const rows = roundSummary(steps);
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
assert.ok(result.includes('2\t00:12\t—\t7\t0\t0\t1\t1\r\n'));
assert.ok(result.includes('3\t00:12\t—\t—\t—\t0\t1\t1\r\n'));
console.log('PASS report projections, seat isolation and export', n);
