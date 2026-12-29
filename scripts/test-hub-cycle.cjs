const assert = require('node:assert/strict');
const { readdirSync, existsSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
const { basket } = require('../dist/hub/basket');
const { transferCatalog, encodePreset, decodePreset } = require('../dist/hub/transfer');
const { readBook, editBook, presetKey, limit, lineupSeed } = require('../dist/hub/presets');
assert.notEqual(presetKey('V3_1'), presetKey('V3_1_1'));
const legacy = readBook(null, '["char:2","item:4","char:2"]');
assert.deepEqual(legacy.entries[0].keep, ['char:2', 'item:4']);
assert.throws(() => editBook(legacy, { kind: 'remove' }));
const copy = editBook(legacy, { kind: 'copy', name: '  A  ' });
assert.throws(() => editBook(copy, { kind: 'create', name: 'ａ' }));
const edited = editBook(copy, { kind: 'toggle', key: 'item:4' });
assert.deepEqual(edited.entries[0].keep, ['char:2', 'item:4']);
assert.deepEqual(edited.entries[1].keep, ['char:2']);
assert.deepEqual(editBook(edited, { kind: 'remove' }), legacy);
assert.deepEqual(readBook(JSON.stringify(edited), 'bad'), edited);
assert.throws(() => readBook('bad', '[]'));
assert.throws(() => readBook('{"entries":[],"active":0}', '[]'));
assert.throws(() => editBook(copy, { kind: 'switch', index: -1 }));
assert.throws(() => editBook(copy, { kind: 'rename', name: '   ' }));
assert.throws(() => editBook(copy, { kind: 'rename', name: 'x'.repeat(25) }));
let full = legacy;
for (let i = 1; i < limit; i++) full = editBook(full, { kind: 'create', name: String(i) });
assert.throws(() => editBook(full, { kind: 'copy', name: 'full' }));
console.log('PASS keep presets, legacy import, validation and independent selections');
const { opportunities, preview, inspect, readKeep, keepKey } = require('../dist/hub/cycle');
const path = 'scripts/fixtures/records/';
const policy = { reserve: 0, keep: [], locks: [] };
assert.deepEqual(readKeep(null), []);
assert.deepEqual(readKeep('["char:0","item:0","char:0"]'), ['char:0', 'item:0']);
for (const raw of ['null', '{}', '["unknown"]', '["char:-1"]', '[3]', 'bad'])
  assert.throws(() => readKeep(raw));
let moments = 0,
  found = 0,
  checked = 0;
for (const file of readdirSync(path).filter((f) => f.endsWith('.jsonl'))) {
  const { steps, cycle: c, market: m } = analyze('.', path + file);
  moments += steps.length;
  if (file.includes('no300')) {
    assert.equal(c, null);
    continue;
  }
  assert.ok(m && c && m.version === c.version);
  const db = transferCatalog(m, c);
  const allKeys = [...db.byKey.keys()];
  const sample = { name: '整套 · 方案', keep: allKeys };
  const text = encodePreset(sample, db);
  assert.ok(!text.includes(file) && !text.includes('char:'));
  const parsed = decodePreset(text.replaceAll('\n', '\r\n'), db);
  assert.equal(parsed.name, sample.name);
  assert.deepEqual(parsed.keep, allKeys);
  assert.equal(
    parsed.missing.length,
    m.season.length - m.cards.filter((x) => !x.personal && !x.substitute).length,
  );
  assert.ok(parsed.missing.length > 0);
  assert.deepEqual(decodePreset(text + '\n' + text.split('\n').at(-1), db).keep, allKeys);
  assert.throws(() => encodePreset({ name: '测试', keep: ['char:999999'] }, db));
  assert.throws(() => transferCatalog(m, { ...c, version: 'other' }));
  for (const raw of [
    '',
    'bad',
    text + '\n道具 不存在',
    text.replace(m.version, 'BAD'),
    text.replace('整套 · 方案', 'x'.repeat(25)),
    text + ' '.repeat(16000),
  ])
    assert.throws(() => decodePreset(raw, db));
  if (file.includes('v3_1_1-single-full')) {
    const v = steps[156].state;
    const seed = lineupSeed(v, m, c);
    const keys = seed.map((s) => s.key);
    assert.equal(new Set(keys).size, 9);
    assert.equal(seed.find((s) => s.group === '道具').key, 'item:313');
    assert.equal(seed.filter((s) => s.group === '场上').length, 6);
    assert.equal(seed.filter((s) => s.group === '备战').length, 2);
    assert.equal(seed.find((s) => s.name === '烈夏').key, 'char:236');
    assert.deepEqual(lineupSeed({ ...v, viewingSeat: 9 }, m, c), []);
    assert.deepEqual(lineupSeed({ ...v, pendingCommand: true }, m, c), []);
    assert.deepEqual(lineupSeed(v, m, { ...c, version: 'old' }), []);
    const replace = { ...v, board: v.board.map((u) => ({ ...u, standInFor: '其他' })), bench: [], gear: [] };
    assert.deepEqual(lineupSeed(replace, m, c), []);
    const geared = {
      ...v,
      board: [{ ...v.board[0], eqn: ['维式重锤', '维式重锤', '无法识别'] }],
      bench: [],
      gear: [],
    };
    assert.deepEqual(
      lineupSeed(geared, m, c).map((o) => o.key),
      ['char:240', 'item:313'],
    );
    const seeded = editBook(legacy, { kind: 'create', name: '阵容', keep: keys });
    assert.deepEqual(seeded.entries[1].keep, keys);
    assert.deepEqual(seeded.entries[0], legacy.entries[0]);
    assert.throws(() => editBook(legacy, { kind: 'create', name: '无效', keep: ['bad'] }));
    console.log('PASS base cards from board, bench, gear and isolated preset');
  }
  assert.ok(c.gear.every((g) => existsSync('assets/equipment-icons/' + g.name + '.png')));
  const hits = opportunities(steps, m, c, policy);
  assert.deepEqual(hits, opportunities(steps, m, c, policy));
  assert.deepEqual(opportunities(steps, m, c, policy, true), []);
  assert.deepEqual(opportunities(steps, m, c, { ...policy, reserve: 99 }), []);
  found += hits.length;
  for (const { index, name } of hits) {
    const v = steps[index].state;
    const row = preview(v, m, c, policy).defaults;
    assert.equal(row.cell.n, name);
    assert.equal(row.kind, 'cycle');
  }
  const keep = [...m.cards.map((o) => keepKey('char', o.id)), ...c.gear.map((o) => keepKey('item', o.id))];
  for (const { state: v } of steps) {
    const { plan, skipped } = basket(v, m, c, { ...policy, keep });
    if (plan) {
      const ids = [...plan.actions, ...skipped].map(({ row }) => row.cell.i);
      assert.equal(new Set(ids).size, v.shop.length);
      assert.equal(ids.length, v.shop.length);
      assert.ok(plan.actions.every(({ row }) => row.kind === 'hold'));
      assert.equal(plan.balance, v.gold - plan.actions.reduce((n, a) => n + a.row.cell.p, 0));
      if (plan.actions.length) assert.ok(plan.floor >= 0);
      assert.ok(plan.bench.length + v.bench.length <= m.benchSize && plan.gear.length + v.gear.length <= 5);
    }
    const all = preview(v, m, c, { ...policy, keep, locks: v.board.map((u) => u.id) });
    assert.ok(
      all.rows.every(
        (r) => r.kind === 'pass' || (r.kind === 'hold' && r.sell == null && r.balance === v.gold - r.cell.p),
      ),
    );
    const p = preview(v, m, c, policy);
    if (
      v.prepReady ||
      v.selecting ||
      v.choosing ||
      v.pendingCommand ||
      (v.viewingSeat && v.viewingSeat !== v.mySeat)
    )
      assert.equal(p.rows.length, 0);
    for (const row of p.rows.filter((r) => r.kind === 'cycle')) {
      assert.ok(row.buy >= 0 && row.buy === v.gold - row.cell.p && row.balance === row.buy + row.sell);
      assert.equal(row.cell.kind, 'char');
      assert.ok(!row.cell.lock && !row.cell.standInFor);
      assert.ok(![...v.board, ...v.bench].some((u) => u.n === row.cell.n));
      checked++;
    }
  }
  if (!file.includes('single-full')) continue;
  const start = steps.findIndex((s) => s.state.round === 8),
    v = steps[start].state;
  const original = structuredClone(v);
  const first = hits.find((h) => h.index > start);
  const frost = steps[first.index].state;
  const row = preview(frost, m, c, policy).defaults;
  assert.deepEqual([row.cell.n, row.buy, row.sell, row.balance, row.effects], ['霜叶', 5, 1, 6, ['灵巧 +2']]);
  assert.equal(inspect(frost, m, c, { ...policy, reserve: 6 }, row.cell).kind, 'pass');
  assert.equal(inspect(frost, m, c, { ...policy, reserve: 5 }, row.cell).kind, 'cycle');
  assert.equal(inspect(frost, m, c, { ...policy, keep: [row.key] }, row.cell).kind, 'hold');
  const lockedShop = { ...frost, shop: [{ ...row.cell, lock: true }] };
  assert.equal(inspect(lockedShop, m, c, policy, lockedShop.shop[0]).kind, 'pass');
  const same = {
    ...frost,
    board: [...frost.board, { ...frost.board[0], id: 99999, n: row.cell.n, c: row.cell.chess }],
  };
  assert.match(inspect(same, m, c, { ...policy, locks: [99999] }, row.cell).reason, /锁定/);
  assert.equal(inspect(same, m, c, policy, row.cell).kind, 'pass');
  const unknown = {
    ...c,
    rules: { ...c.rules, [row.cell.chess]: { ...c.rules[row.cell.chess], sell: null } },
  };
  assert.equal(inspect(frost, m, unknown, policy, row.cell).kind, 'pass');
  assert.equal(inspect(frost, m, c, policy, { ...row.cell }).kind, 'pass');
  const item = v.shop.find((u) => u.kind === 'item');
  const itemPolicy = { ...policy, keep: [keepKey('item', item.chess)] };
  assert.equal(inspect(v, m, c, itemPolicy, item).balance, 10);
  const gear = Array.from({ length: 5 }, (_, slot) => ({ ...v.gear[0], id: 999 + slot, slot }));
  assert.equal(inspect({ ...v, gear }, m, c, itemPolicy, item).kind, 'pass');
  assert.equal(inspect({ ...v, gear: [{ ...gear[0], full: item.n }] }, m, c, itemPolicy, item).kind, 'pass');
  assert.equal(inspect(v, m, c, { ...itemPolicy, reserve: 11 }, item).kind, 'pass');
  const wind = v.shop[0];
  const both = { ...itemPolicy, keep: [...itemPolicy.keep, keepKey('char', wind.chess)] };
  const pair = basket(v, m, c, both).plan;
  assert.deepEqual([pair.kept, pair.balance, pair.floor], [2, 7, 7]);
  assert.equal(basket(v, m, c, both, [item.i]).plan.balance, 9);
  assert.equal(basket(v, m, c, { ...both, reserve: 8 }).plan.balance, 10);
  const duplicate = { ...v, shop: [item, { ...item, i: 99 }] };
  assert.equal(basket(duplicate, m, c, both).plan.kept, 1);
  const copies = { ...v, shop: [wind, { ...wind, i: 1 }, { ...wind, i: 2 }] };
  assert.equal(basket(copies, m, c, both).plan.kept, 2);
  const funding = { ...v, gold: 2, shop: [wind, { ...row.cell, i: 1, p: 2 }] };
  const profit = { ...c, rules: { ...c.rules, [row.cell.chess]: { sell: 3, layers: [] } } };
  const funded = basket(funding, m, profit, both).plan;
  assert.deepEqual(
    funded.actions.map(({ row }) => row.cell.i),
    [1, 0],
  );
  assert.equal(funded.balance, 0);
  assert.equal(basket(funding, m, profit, { ...both, reserve: 1 }).plan.actions.length, 0);
  assert.equal(basket({ ...v, viewingSeat: 9 }, m, c, both).plan, null);
  assert.equal(basket({ ...v, shop: [wind, wind] }, m, c, both).plan, null);
  const op = v.shop[0],
    charPolicy = { ...policy, keep: [keepKey('char', op.chess)] };
  assert.equal(inspect(v, m, c, charPolicy, op).balance, 9);
  assert.equal(inspect(v, m, c, charPolicy, v.shop[1]).kind, 'pass');
  for (const changes of [
    { pendingCommand: true },
    { viewingSeat: 4 },
    { selecting: true },
    { phase: 'battle' },
    { gear: [gear[0], gear[0]] },
    { confirmedPool: false },
    { gold: null },
    { gameVersion: 'unknown' },
  ]) {
    assert.ok(preview({ ...v, ...changes }, m, c, policy).reason);
  }
  for (const reserve of [-1, 1.5, NaN, Infinity]) assert.ok(preview(v, m, c, { ...policy, reserve }).reason);
  const logos = m.cards.find((o) => o.name === '逻各斯');
  const cell = { i: 0, n: logos.name, p: 2, chess: logos.id, kind: 'char', lock: false };
  const mock = (invest, vision) => ({
    ...v,
    term: 6,
    shop: [cell],
    covenants: [
      { id: 'investShip', active: true, stackCount: invest },
      { id: 'visiShip', name: '远见', active: true, source: 'server', stackCount: vision },
    ],
  });
  const gain = inspect(mock(100, 155), m, c, policy, cell);
  assert.deepEqual(gain.effects, ['远见 +15', '奥术 +30']);
  assert.equal(gain.bonus, 4);
  assert.equal(gain.balance, 11);
  assert.deepEqual(inspect(mock(99, 999), m, c, policy, cell).effects, ['奥术 +20']);
  assert.deepEqual(v, original);
}
assert.ok(found > 0 && checked >= found);
console.log('PASS offline previews, retention, reserved funds, gear, gain and skips', {
  moments,
  found,
  checked,
});
