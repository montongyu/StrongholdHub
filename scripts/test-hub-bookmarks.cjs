const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
const { changes, markKey, decodeMarks, updateMarks, stamp, names } = require('../dist/hub/bookmarks');
const meteor = { n: '陨星', star: '' };
assert.equal(names([meteor, { ...meteor, star: 'b' }, meteor]), '陨星 ×2、精锐·陨星');
const path = 'scripts/fixtures/records/';
const keys = new Set();
for (const file of readdirSync(path).filter((x) => x.endsWith('.jsonl'))) {
  const rec = analyze('.', path + file);
  const key = markKey(rec);
  assert.match(key, /^hub\.marks\.v1\.[a-f0-9]{64}$/);
  assert.ok(!keys.has(key));
  keys.add(key);
  const [a, b] = rec.steps;
  const saved = updateMarks(updateMarks([], b.frame, ' '), a.frame, '  测试  ');
  assert.deepEqual(decodeMarks(JSON.stringify(saved), rec.steps), [
    { frame: a.frame, text: '测试' },
    { frame: b.frame, text: '' },
  ]);
  assert.equal(updateMarks(saved, a.frame, null).length, 1);
  assert.equal(updateMarks(saved, a.frame, '修改')[0].text, '修改');
  for (const raw of [
    'null',
    '[{}]',
    'bad',
    JSON.stringify([...saved, ...saved]),
    JSON.stringify([{ frame: -1, text: '' }]),
    JSON.stringify([{ frame: a.frame, text: 'x'.repeat(121) }]),
  ])
    assert.throws(() => decodeMarks(raw, rec.steps));
  const watch = { ...a, state: { ...a.state, viewingSeat: 9 } };
  assert.equal(changes(a, watch), null);
  const unknown = { ...a, state: { ...a.state, mySeat: 0, viewingSeat: null } };
  assert.equal(changes(unknown, unknown), null);
  if (!file.includes('v3_1_1-single-full')) continue;
  assert.equal(markKey(analyze('.', path + file)), key);
  const v = rec.steps.find((s) => s.state.round === 8);
  const next = structuredClone(v);
  next.state.gold -= 3;
  next.state.hp = null;
  next.state.board[0].x += 1;
  next.state.board.pop();
  next.state.bonds.pop();
  const delta = changes(v, next);
  assert.deepEqual(
    [
      delta.gold,
      delta.hp,
      delta.moved.length,
      delta.outgoing.length,
      delta.incoming.length,
      delta.lost.length,
    ],
    [-3, null, 1, 1, 0, 1],
  );
  assert.equal(changes(next, v).gold, 3);
}
assert.equal(stamp(610222), '10:10');
assert.equal(keys.size, 6);
console.log('PASS replay identity, bookmark storage and snapshot comparison', keys.size);
