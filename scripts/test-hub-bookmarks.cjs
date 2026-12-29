const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
const { replayEvents } = require('../dist/hub/events');
const { capture, decodeProgress, resumeAt, searchLibrary } = require('../dist/hub/reading');
assert.ok(searchLibrary('2026/12/30 14:03:52 置顶 R8', '置顶 １２３０ r8'));
assert.ok(!searchLibrary('单人 · 规程 17', '联合 17'));
const {
  decodeLayouts,
  layoutOrder,
  layoutKey,
  sameLayout,
  frozen,
  eligible,
} = require('../dist/hub/layouts');
const { changes, markKey, decodeMarks, updateMarks, stamp, names } = require('../dist/hub/bookmarks');
const meteor = { n: '陨星', star: '' };
assert.equal(names([meteor, { ...meteor, star: 'b' }, meteor]), '陨星 ×2、精锐·陨星');
const path = 'scripts/fixtures/records/';
const keys = new Set();
for (const file of readdirSync(path).filter((x) => x.endsWith('.jsonl'))) {
  const rec = analyze('.', path + file);
  const stop = Math.floor(rec.steps.length / 2);
  const savedReading = capture(rec, stop);
  const restored = decodeProgress(JSON.stringify(savedReading));
  assert.equal(resumeAt(rec, restored), stop);
  assert.equal(resumeAt({ ...rec, name: 'renamed' }, restored), stop);
  assert.equal(resumeAt({ ...rec, fingerprint: 'f'.repeat(64) }, restored), -1);
  assert.equal(resumeAt(rec, { ...restored, time: restored.time + 1 }), -1);
  for (const invalid of [
    null,
    '{',
    '{}',
    JSON.stringify({ ...savedReading, frame: -1 }),
    JSON.stringify({ ...savedReading, round: '1' }),
  ])
    assert.equal(decodeProgress(invalid), undefined);
  const events = replayEvents(rec.steps);
  assert.ok(
    events.every(
      (e, i) => e.text.length > 0 && (!i || events[i - 1].at <= e.at) && !rec.steps[e.at].state.layoutPending,
    ),
  );
  assert.ok(
    events.every((e) => {
      const v = rec.steps[e.at].state;
      return v.mySeat && (!v.viewingSeat || v.viewingSeat === v.mySeat);
    }),
  );
  if (file.includes('v3_1_1-single-full')) {
    const s = rec.steps.find((s) => s.state.round === 8);
    const { frame, state } = s;
    const [a, b, c] = state.board.filter((u) => !frozen(u, [])).map((u) => u.id);
    const targets = [
      [a, b],
      [b, c],
      [c, a],
    ];
    const row = { frame, slot: 0, targets };
    const parse = (rows) => decodeLayouts(rec, JSON.stringify(rows));
    assert.equal(layoutKey(rec), layoutKey({ ...rec, name: 'changed' }));
    assert.ok(eligible(state));
    assert.ok(!eligible({ ...state, gameVersion: 'V3_1' }));
    assert.ok(!eligible({ ...state, viewingSeat: 999 }));
    assert.ok(
      frozen(
        state.board.find((u) => u.id === a),
        [a],
      ),
    );
    assert.ok(sameLayout(targets, targets.slice().reverse()));
    assert.ok(
      !sameLayout(
        targets,
        targets.map(([x, y]) => [y, x]),
      ),
    );
    assert.deepEqual(parse([row]), [row]);
    const result = layoutOrder(state.board, targets);
    for (const [from, to] of targets) assert.equal(result[state.board.findIndex((u) => u.id === to)], from);
    for (const bad of [null, {}, [null], [row, row], [{ ...row, slot: 3 }], [{ ...row, frame: -1 }]])
      assert.throws(() => parse(bad));
    for (const pairs of [
      [],
      [[a, b]],
      [
        [a, b],
        [b, c],
      ],
      [
        [a, b],
        [c, b],
      ],
      [
        [a, b],
        [a, c],
      ],
      [
        [a, a],
        [b, b],
      ],
      [
        [a, -1],
        [-1, a],
      ],
      [
        [a, b],
        [b, a, 0],
      ],
    ])
      assert.throws(() => parse([{ ...row, targets: pairs }]));
    console.log('PASS saved layouts, protected pieces, permutation and replay checks');
  }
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
  const reoriented = structuredClone(v);
  reoriented.state.board[0].dn = (v.state.board[0].dn + 1) % 4;
  reoriented.state.board[1].eqn.push('测试装备');
  const check = changes(v, reoriented);
  assert.deepEqual(
    check.turned.map((u) => u.id),
    [v.state.board[0].id],
  );
  assert.deepEqual(
    check.equipment.map((u) => u.id),
    [v.state.board[1].id],
  );
  assert.equal(check.moved.length, 0);
  assert.deepEqual(
    events.filter((e) => e.text.startsWith('升本')).map((e) => e.at),
    [27, 87, 132, 281, 552],
  );
  for (const kind of ['阵容', '盟约', '商店', '回合']) assert.ok(events.some((e) => e.kind === kind));
  assert.deepEqual(
    replayEvents([v, watch, next]).map((e) => e.kind),
    ['回合'],
  );
  assert.deepEqual(
    replayEvents([v, { state: { ...next.state, layoutPending: true } }, v]).map((e) => e.kind),
    ['回合'],
  );
  assert.ok(replayEvents([v, next]).some((e) => e.text.startsWith('换位')));
  console.log('PASS replay events, pending seats and upgrade snapshots', events.length);
}
assert.equal(stamp(610222), '10:10');
assert.equal(keys.size, 6);
console.log('PASS replay identity, bookmark storage and snapshot comparison', keys.size);

// Exercise directory enumeration without opening or editing any actual replays.
async function checkLibrary() {
  const fs = require('node:fs/promises');
  const { join } = require('node:path');
  const { recentRecords, localKey } = require('../dist/hub/records');
  const folder = await fs.mkdtemp(join(require('node:os').tmpdir(), 'hub-library-'));
  const files = [];
  async function create(name, contents) {
    const target = join(folder, name);
    await fs.writeFile(target, contents, { flag: 'wx' });
    files.push(target);
    return target;
  }
  try {
    assert.deepEqual(await recentRecords(join(folder, 'missing')), []);
    for (let i = 0; i < 25; i++) {
      const file = await create('sample-' + i + '.jsonl', '{}');
      await fs.utimes(file, 100000 + i, 100000 + i);
    }
    await create('空.jsonl', '');
    await create('其他文件.txt', '{}');
    await create('大写.JSONL', '{}');
    const recent = await recentRecords(folder);
    const full = await recentRecords(folder, Infinity);
    assert.equal(recent.length, 8);
    assert.equal(full.length, 26);
    assert.equal(full[0].file, '大写.JSONL');
    assert.deepEqual(recent, full.slice(0, 8));
    assert.equal(full.at(-1).file, 'sample-0.jsonl');
    assert.equal(new Set(full.map((r) => r.key)).size, 26);
    for (const r of full) {
      assert.equal(r.key, localKey(r.file));
      assert.match(r.key, /^local\.[a-f0-9]{64}$/);
    }
    console.log('PASS library enumeration, chronological order, distinct keys and older replays');
  } finally {
    for (const file of files) await fs.unlink(file);
    await fs.rmdir(folder);
  }
}
checkLibrary().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
