const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { loadChessData } = require('../dist/engine/chess');
const { supportCatalog } = require('../dist/hub/market-catalog');
const { editProfile, matchIds, shortages, readProfile } = require('../dist/hub/support');
const { analyze } = require('../dist/hub/replay');
const c = supportCatalog(loadChessData(process.cwd()));
const candidates = c.roster.filter((o) => o.eligible);
const regular = c.roster.find((o) => !o.eligible).av;
const keys = candidates.map((o) => o.av);
assert.deepEqual([c.roster.length, keys.length, c.limit], [142, 75, 30]);
assert.equal(new Set(c.roster.map((o) => o.av)).size, c.roster.length);
for (const o of c.roster) {
  assert.ok(existsSync('assets/operator-avatars/' + o.av + '.png'));
  assert.equal(o.eligible, o.tier >= 3 && o.tier <= 6 && o.rarity === 6);
}
const start = readProfile(null, c);
const draft = editProfile(start, c, 'missing', [keys[0]]);
assert.equal(start.missing.length, 0);
assert.equal(draft.missing.length, 1);
const groups = shortages(c.roster, draft);
assert.equal(groups.length, 25);
assert.deepEqual(
  groups
    .filter((g) => g.unfilled)
    .map((g) => g.name)
    .sort(),
  candidates[0].traits.slice().sort(),
);
const p = editProfile(draft, c, 'fill', keys);
assert.deepEqual(p.borrow, [keys[0]]);
assert.ok(shortages(c.roster, p).every((g) => !g.unfilled));
assert.equal(editProfile(p, c, 'missing', [keys[0]]).borrow.length, 0);
const locked = editProfile(p, c, 'pin', [keys[0]]);
for (const action of ['borrow', 'missing'])
  assert.equal(typeof editProfile(locked, c, action, [keys[0]]), 'string');
assert.deepEqual(editProfile(locked, c, 'clear', []), locked);
assert.deepEqual(editProfile(locked, c, 'pin', [keys[0]]), p);
assert.deepEqual(readProfile(JSON.stringify(locked), c), locked);
const all = { missing: [...keys, regular], borrow: [], pinned: [] };
assert.equal(typeof editProfile(all, c, 'borrow', [regular]), 'string');
assert.equal(typeof editProfile(all, c, 'fill', keys), 'string');
assert.deepEqual(all.borrow, []);
const full = editProfile(all, c, 'fill', [regular, ...keys.slice(0, c.limit), keys[0]]);
assert.equal(full.borrow.length, c.limit);
assert.equal(typeof editProfile(full, c, 'borrow', [keys[c.limit]]), 'string');
assert.equal(editProfile(full, c, 'clear', []).borrow.length, 0);
for (const raw of [
  '{',
  'null',
  ...[
    { ...all, missing: ['bad'] },
    { ...all, borrow: [regular] },
    { ...all, pinned: [keys[2]] },
    { ...start, borrow: [keys[0]] },
    { ...all, borrow: keys },
    { ...all, borrow: [keys[0], keys[0]] },
  ].map((x) => JSON.stringify(x)),
])
  assert.throws(() => readProfile(raw, c));
assert.equal(matchIds(null), null);
assert.deepEqual(matchIds({ cards: [{ av: 'substitute', originalAv: 'preset' }] }), new Set(['preset']));
const sample = analyze(process.cwd(), 'scripts/fixtures/records/fixture-v3_1_1-single-full.jsonl');
const inMatch = matchIds(sample.market);
assert.equal(c.roster.filter((o) => inMatch.has(o.av)).length, 88);
assert.equal(
  matchIds({ cards: [...sample.market.cards, { av: 'custom', personal: true }] }).has('custom'),
  false,
);
console.log('PASS local profile, roster, shortages, pins, batch limit, invalid storage and match filter');
