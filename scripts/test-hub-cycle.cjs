const assert = require('node:assert/strict');
const { readdirSync, existsSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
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
