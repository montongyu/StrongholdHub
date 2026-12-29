const assert = require('node:assert/strict');
const { readdirSync } = require('node:fs');
const { analyze } = require('../dist/hub/replay');
const { shelfHistory, productKey } = require('../dist/hub/shelf');
const { own } = require('../dist/hub/bookmarks');
const base = 'scripts/fixtures/records/';
let count = 0,
  seen = 0;
for (const file of readdirSync(base).filter((f) => f.endsWith('.jsonl'))) {
  const { steps } = analyze('.', base + file);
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
