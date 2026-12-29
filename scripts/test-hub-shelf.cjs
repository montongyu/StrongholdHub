const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
const { shelfHistory, productKey, regularProduct } = require('../dist/hub/shelf');
const { own } = require('../dist/hub/bookmarks');
const { offerWindows } = require('../dist/hub/hunt');
const { budget } = require('../dist/hub/market');
const base = 'scripts/fixtures/records/';
let count = 0,
  seen = 0;
for (const file of readdirSync(base).filter((f) => f.endsWith('.jsonl'))) {
  const { steps, market } = analyze('.', base + file);
  if (market) {
    const catalog = shelfHistory(steps, 0);
    for (const target of market.cards) {
      const windows = offerWindows(catalog, steps, market, target, 0);
      const affordable = windows.filter((w) => w.ok);
      if (file.includes('v3_1_1-single-full') && target.name === '风丸' && windows.length) {
        assert.deepEqual([windows.length, affordable.length], [9, 5]);
        assert.equal(offerWindows(catalog, steps, market, target, 99).filter((w) => w.ok).length, 0);
      }
      for (const w of windows) {
        const possible = [];
        for (let at = w.start; at <= w.end; at++) {
          const v = steps[at].state;
          const item = v.shop.find((c) => c.i === w.slot);
          assert.equal(item.chess, target.id);
          assert.equal(item.n, target.name);
          assert.ok(!item.standInFor);
          if (!v.pendingCommand && budget(v, market, 0, [w.slot]).ok) possible.push(at);
        }
        assert.equal(w.ok, possible.length > 0);
        if (w.ok) {
          assert.equal(w.at, possible[0]);
          assert.equal(w.balance, steps[w.at].state.gold - w.price);
        } else assert.ok(w.reason);
      }
    }
  }
  for (const group of shelfHistory(steps, 4)) {
    for (const hit of group.hits) {
      seen++;
      for (let i = hit.start; i <= hit.end; i++) {
        assert.ok(own(steps[i]));
        const c = steps[i].state.shop.find((c) => c.i === hit.slot);
        assert.equal(productKey(c), group.key);
        assert.equal(c.p, hit.price);
      }
      if (hit.funded !== undefined) {
        assert.ok(hit.funded >= hit.start && hit.funded <= hit.end);
        assert.ok(steps[hit.funded].state.gold >= hit.price + 4);
      }
    }
  }
  count++;
}
const c = { i: 0, chess: 3, kind: 'char', n: '折桠', p: 3 };
const market = {
  modeId: 'm',
  version: 'v',
  cards: [
    { id: 3, name: c.n },
    { id: 7, name: c.n, personal: true },
    { id: 9, name: c.n, substitute: true },
  ],
};
const cycle = { mode: 'm', version: 'v', gear: [{ id: 3, name: '警棍' }] };
assert.equal(regularProduct(c, market, cycle), 'char:3');
assert.equal(regularProduct({ ...c, kind: 'item', n: '警棍' }, market, cycle), 'item:3');
for (const patch of [
  { kind: 'item' },
  { kind: undefined },
  { chess: 9 },
  { chess: 7 },
  { standInFor: 9 },
  { n: '同号不同名' },
])
  assert.equal(regularProduct({ ...c, ...patch }, market, cycle), undefined);
assert.equal(regularProduct(c, market, { ...cycle, version: 'old' }), undefined);
assert.equal(regularProduct(c, market, { ...cycle, mode: 'pvp' }), undefined);
const mk = (gold, shop = [c], more = {}) => ({
  state: { mySeat: 1, phase: 'prep', round: 1, gold, shop, ...more },
});
const list = shelfHistory(
  [
    mk(5),
    mk(9, [{ ...c, lock: true }], { choosing: true }),
    mk(7),
    mk(9, [c, { ...c, i: 1 }]),
    mk(9, [c], { viewingSeat: 2 }),
    mk(5),
    mk(8, [{ ...c, p: 2 }]),
    mk(10, [{ ...c, kind: 'item' }]),
  ],
  4,
);
assert.equal(list.length, 2);
assert.equal(list[0].hits.length, 4);
assert.deepEqual(list[0].hits[0], { slot: 0, price: 3, start: 0, end: 3, funded: 2 });
assert.equal(list[0].hits[2].funded, undefined);
assert.equal(list[0].hits[3].price, 2);
assert.equal(shelfHistory([mk(9, [c], { mySeat: null })], 0).length, 0);
assert.equal(count, 6);
assert.ok(seen > 0);
console.log('PASS replay shop search, grouping, seat and reserve checks', seen);
