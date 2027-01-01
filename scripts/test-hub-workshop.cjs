const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const root = resolve(__dirname, '..');
const mod = {};
const build = require('esbuild').buildSync({
  entryPoints: [resolve(root, 'ui/hub/workshop-model.ts')],
  bundle: true,
  platform: 'node',
  write: false,
});
new Function('module', build.outputFiles[0].text)(mod);
const { resources, snapshot, validate, encode, decode, move, convert, countBond, outfits, unreserved } =
  mod.exports;
const { analyze } = require('../dist/hub/replay');
for (const version of ['V3_1', 'V3_1_1']) {
  const rows = require('../ui/hub/atlas-' + version + '.json');
  const byId = new Map(rows.map((a) => [a.id, a]));
  const r = resources({ rows, byId });
  const ball = r.ball.id;
  assert.equal(r.pairs.size, 24);
  for (const [gear, id] of r.pairs) {
    assert.ok(r.gear.has(gear));
    const bond = byId.get(id);
    const level = bond.thresholds[0];
    const pieces = r.ops
      .filter((a) => !a.bonds.includes(id) && !a.bonds.includes('maniShip'))
      .slice(0, level)
      .map((op, pos) => ({ id: op.id, pos, dir: 1, items: [], elite: false }));
    const draft = { map: '', units: pieces };
    assert.equal(countBond(r, draft, bond), 0);
    const result = convert(r, draft, bond, level, gear, [ball, gear]);
    assert.equal(result.balls, level);
    assert.equal(result.missing.length, (level - 1) * 2);
    assert.equal(result.after, level);
    assert.equal(convert(r, result.next, bond, level, gear, []).steps.length, 0);
    assert.deepEqual(decode(r, version, encode(version, result.next)), result.next);
    assert.deepEqual(unreserved(result.next, { draft, bag: [gear, ball] }), []);
    assert.deepEqual(unreserved(result.next, { draft: result.next, bag: [gear, ball] }), [gear, ball]);
    const duplicate = { ...pieces[0], pos: 1, elite: true };
    const blocked = { ...pieces[1], pos: 2, items: [ball, ball] };
    const edge = { map: '', units: [pieces[0], duplicate, blocked, { ...pieces[1], pos: 45 }] };
    assert.equal(convert(r, edge, bond, level, gear, []).after, 1);
    const withBall = { ...pieces[0], items: [ball] };
    const withGear = { ...pieces[1], items: [gear] };
    const preset = { map: '', units: [withBall, withGear, ...pieces.slice(2)] };
    const plan = convert(r, preset, bond, level, gear, [gear, ball]);
    assert.equal(plan.balls, level - 1);
    assert.deepEqual(
      plan.steps.slice(0, 2).map((x) => x.add),
      [[gear], [ball]],
    );
    const swap = move(preset, 0, 1);
    assert.equal(swap.units[1].pos, 0);
    assert.deepEqual(move(swap, 1, 0), preset);
    assert.throws(() => validate(r, { map: '', units: [pieces[0], pieces[0]] }));
    assert.throws(() => validate(r, { map: '', units: [{ ...pieces[0], items: ['unknown'] }] }));
    assert.throws(() => decode(r, version, encode('invalid', draft)));
  }
  const ally = r.ops.find((o) => o.bonds.includes('maniShip'));
  const bond = r.bonds.find((b) => b.core && !ally.bonds.includes(b.id));
  const partner = [...r.pairs].find(([, id]) => id === bond.id)[0];
  const others = r.ops.filter((o) => !o.bonds.includes(bond.id) && o !== ally);
  const harmony = {
    map: '',
    units: [ally, ...others.slice(0, 2)].map((a, pos) => ({
      pos,
      id: a.id,
      dir: 0,
      elite: false,
      items: [],
    })),
  };
  assert.equal(countBond(r, harmony, bond), 0);
  assert.equal(convert(r, harmony, bond, 3, partner, []).balls, 2);
  const sample = version === 'V3_1' ? 'v3_1-multi-no300' : 'v3_1_1-single-full';
  const replay = analyze(root, 'scripts/fixtures/records/fixture-' + sample + '.jsonl');
  const frame = replay.steps.find(
    (k) => k.state.round === (version === 'V3_1' ? 13 : 8) && k.state.board.length,
  );
  assert.ok(frame);
  const before = JSON.stringify(frame.state);
  const snap = snapshot(r, frame.state);
  assert.ok(snap.draft.units.length);
  assert.deepEqual(validate(r, snap.draft), snap.draft);
  assert.equal(JSON.stringify(frame.state), before);
  console.log(version, 'PASS all pairs, exclusions, harmony, inventory, sharing, replay isolation');
}
assert.equal(outfits([], ['a', 'b', 'c'], 2).length, 7);
assert.deepEqual(outfits(['a'], ['b', 'b', 'c'], 2), [['a'], ['a', 'b'], ['a', 'c']]);
assert.equal(outfits([], ['a', 'a'], 2).length, 3);
assert.equal(outfits(['a', 'b', 'c'], [], 2).length, 0);
console.log('PASS equipment combinations, duplicate counts and locks');
