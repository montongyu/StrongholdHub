const assert = require('node:assert/strict');
const { project } = require('../dist/hub/state');
const { analyze } = require('../dist/hub/replay');
const { blocked, inventory, plan, budget, chance } = require('../dist/hub/market');
const { buildLiveView } = require('../dist/hub/live');
const { LiveEngine, detectSeat } = require('../dist/engine/engine');
const { loadChessData } = require('../dist/engine/chess');
const { readRecord } = require('../dist/engine/record');
const { advise } = require('../src/hub/advice.mjs');
const { unavailable } = require('../dist/hub/simulation');

const { routes } = require('../dist/hub/route');
let checkedRoutes=0;
const samples=[];
const catalogSizes = {
  'v3_1_1-single-full': 88,
  'v3_1_1-single-early-stop': 83,
  'v3_1_1-multi-full': 89,
  'v3_1-multi-full': 85,
  'v3_1-multi-early-stop': 83,
  'v3_1-multi-no300': 0,
};
const root = process.cwd();
const data = loadChessData(root);
let moments = 0,
  usable = 0,
  partial = 0,
  selecting = 0;
for (const [name, size] of Object.entries(catalogSizes)) {
  const file = 'scripts/fixtures/records/fixture-' + name + '.jsonl';
  const { steps, market: m, analysis, cycle } = analyze(root, file);
  const sample = steps.find((s) => s.state.round === 8 && !blocked(s.state, m)) ?? steps[0];
  const v = sample.state;
  const { frames } = readRecord(file),
    seat = detectSeat(frames);
  const engine = new LiveEngine(data, seat ?? undefined, seat !== null);
  for (const f of frames.slice(0, sample.frame + 1)) engine.push(f);
  const view = (now) => buildLiveView(true, { phase: 'playing' }, engine.current, 100, now, data, engine);
  assert.deepEqual(view(101).market, m);
  assert.deepEqual(view(101).state, v);
  assert.deepEqual(view(101).cycle, cycle);
  assert.equal(view(15100).market, null);
  assert.equal(view(15100).cycle, null);
  for (const patch of [
    { viewingSeat: 9 },
    { phase: 'battle' },
    { prepReady: true },
    { layoutPending: true },
  ]) {
    const guarded = buildLiveView(
      true,
      { phase: 'playing' },
      { ...engine.current, ...patch },
      100,
      101,
      data,
      engine,
    );
    assert.equal(guarded.cycle, null);
  }
  moments += steps.length;
  for (const { state: s } of steps) {
    if (s.selecting) {
      selecting++;
      assert.ok(blocked(s, m));
      assert.ok(unavailable(s));
      assert.deepEqual(advise(s).plans, []);
    }
    if (blocked(s, m)) continue;
    usable++;
    const stock = inventory(s, m);
    assert.ok(stock.entries.every((c) => c.left >= 0 && c.left <= c.cap));
    if (!stock.complete) {
      partial++;
      const target = stock.entries.find((c) => c.tier <= s.term);
      const p = plan(s, m, 0, [], target.id);
      assert.equal(p.current.one, null);
      assert.equal(p.current.within, null);
      assert.equal(p.upgrade?.five ?? null, null);
    }
  }
  if (!size) {
    assert.equal(m, null);
    assert.ok(steps.every(({ state }) => blocked(state, m)));
    continue;
  }
  for (const {state:s} of steps) {
    if (blocked(s,m)) continue;
    const target=s.shop.find(o=>o.kind==='char')?.chess ?? m.cards[0].id;
    const input={target,bond:'炎',reserve:3,locks:[],keep:[]};
    const start = performance.now();
    const choices=routes(s,m,cycle,input);
    samples.push(performance.now()-start);
    for(const r of choices) {
      assert.ok(r.balance>=input.reserve && r.buys.length>0);
      assert.equal(new Set(r.buys.map(b=>b.i)).size,r.buys.length);
      if(!r.sale && !r.merge) assert.ok(budget(s,m,input.reserve,r.buys.map(b=>b.i)).ok);
      if(r.sale) {
        const locked=routes(s,m,cycle,{...input,locks:[r.sale.id]});
        assert.ok(!locked.some(x=>x.sale?.id===r.sale.id));
      }
      checkedRoutes++;
    }
  }
  assert.equal(m.cards.length, size);
  assert.equal(new Set(m.cards.map((c) => c.id)).size, size);
  for (const b of analysis.groups[0].bonds)
    for (const op of b.banned)
      assert.ok(!m.cards.some((c) => c.av === op.av && !c.personal), 'excluded: ' + op.name);
  const snapshot = structuredClone({ v, m });
  const lookup = (n, s = v) => inventory(s, m).entries.find((c) => c.name === n);
  if (name === 'v3_1_1-single-full') {
    const wind = lookup('风丸');
    assert.deepEqual([v.gold, v.term, v.upgrade, wind.cap, wind.left], [12, 4, 11, 18, 18]);
    assert.equal(lookup('烈夏').mine, 3);
    assert.equal(lookup('陨星').mine, 2);
    const result = plan(v, m, 0, [], wind.id);
    const { current, upgrade } = result;
    assert.deepEqual(
      [current.pool, current.slots, current.rolls, upgrade.available, upgrade.within],
      [865, 5, 9, 1, null],
    );
    assert.ok(Math.abs(current.within - (1 - (847 / 865) ** 45)) < 1e-12);
    assert.equal(current.one, chance(18, 865, 5, 1));
    assert.equal(current.five, chance(18, 865, 5, 5));
    assert.equal(chance(0, 0, 5, 1), 0);
    assert.equal(plan({ ...v, upgrade: null }, m, 0, [], wind.id).upgrade.within, null);
    assert.equal(plan({ ...v, term: m.maxLevel }, m, 0, [], wind.id).upgrade, null);
    const fifth = m.cards.find((c) => c.tier === 5);
    const higher = plan({ ...v, gold: 30 }, m, 1, [], fifth.id);
    assert.equal(higher.current.one, null);
    assert.equal(higher.upgrade.rolls, 30 - 1 - 11 - fifth.price);
    assert.match(higher.advice, /先升/);
    const buy = plan(v, m, 2, [0], wind.id);
    assert.deepEqual(
      [buy.cart.balance, buy.cart.free, buy.left, buy.current.pool, buy.current.within],
      [7, 6, 17, 864, null],
    );
    assert.equal(plan(v, m, 1, [2], wind.id).current.rolls, 5);
    assert.equal(budget(v, m, 9, [0]).balance, 0);
    assert.match(budget(v, m, 10, [0]).reason, /金币/);
    assert.match(budget(v, m, 0, [0, 0]).reason, /重复/);
    assert.match(budget(v, m, 0, [1]).reason, /合成/);
    assert.equal(budget(v, m, 0, [5]).ok, false);
    assert.equal(budget(v, m, 0, [99]).ok, false);
    assert.equal(budget({ ...v, shop: [{ ...v.shop[0], standInFor: '替补' }] }, m, 0, [0]).ok, false);
    assert.equal(budget({ ...v, shop: [{ ...v.shop[0], chess: -2 }] }, m, 0, [0]).ok, false);
    const bench = Array.from({ length: m.benchSize }, (_, slot) => ({
      ...v.bench[0],
      id: 10000 + slot,
      slot,
    }));
    assert.match(budget({ ...v, bench }, m, 0, [0]).reason, /已满/);
    for (const overrides of [
      { mySeat: null },
      { viewingSeat: 2 },
      { phase: 'battle' },
      { prepReady: true },
      { selecting: true },
      { choosing: true },
      { confirmedPool: false },
      { layoutPending: true },
      { gold: null },
      { mapId: null },
      { gameVersion: 'unknown' },
      { shop: [v.shop[0], v.shop[0]] },
      { bench: [bench[0], { ...bench[1], slot: 0 }] },
    ]) {
      const changed = { ...v, ...overrides };
      assert.ok(blocked(changed, m));
      assert.equal(plan(changed, m, 0, [], wind.id), null);
    }
  }
  if (name === 'v3_1-multi-full') {
    // Run the rest of the stream including partial lineups and inspected seats.
    let lineups = 0,
      snapshots = 0;
    for (const f of frames.slice(sample.frame + 1)) {
      const before = project(engine.current);
      engine.push(f);
      if (f.dir !== 's2c' || before.phase !== 'prep') continue;
      const after = project(engine.current);
      if (f.msg === 379) {
        lineups++;
        assert.deepEqual(after.team, before.team);
      }
      if (f.msg === 306 && f.data[0] !== seat && f.data[3] === before.round) {
        const other = (p) => p.seat !== f.data[0];
        assert.deepEqual(after.team.filter(other), before.team.filter(other));
        const mate = engine.current.players.find((p) => !other(p));
        const row = after.team.find((p) => !other(p));
        assert.deepEqual(row.pieces.slice().sort(), [...mate.board, ...mate.bench].map((u) => u.c).sort());
        if (JSON.stringify(before.team) !== JSON.stringify(after.team)) snapshots++;
      }
    }
    assert.ok(lineups && snapshots);
    // A missed 302 must not carry a previous round's full roster into the odds.
    const missing = project({ ...engine.current, round: engine.current.round + 1 }).team;
    assert.ok(missing.every((t) => !t.complete && !t.pieces.length));
    const gap = { ...v, team: v.team.map((t, i) => (i ? t : { ...t, complete: false, pieces: [] })) };
    const target = m.cards.find((c) => c.tier <= v.term);
    const pending = plan(gap, m, 0, [], target.id);
    assert.equal(pending.current.one, null);
    assert.equal(pending.current.within, null);
    assert.equal(pending.upgrade?.five ?? null, null);
    const piece = lookup('摆渡人');
    assert.deepEqual([piece.others, piece.left], [8, 16]);
    const out = { ...v, team: v.team.map((t, i) => (i === 0 ? { ...t, eliminated: true } : t)) };
    assert.equal(lookup('摆渡人', out).left, 19);
    assert.equal(inventory({ ...v, team: v.team.slice(1) }, m).complete, false);
    assert.equal(inventory({ ...v, team: [v.team[0], v.team[0], v.team[2]] }, m).complete, false);
  }
  if (name === 'v3_1-multi-early-stop') {
    const diy = lookup('赤刃明霄陈');
    assert.ok(diy.personal);
    const team = v.team.map((t) => ({ ...t, pieces: [diy.id, diy.elite] }));
    assert.equal(lookup(diy.name, { ...v, team }).left, 16);
    const special = lookup('星极');
    assert.equal(special.merge, 2);
    const { mergeCount } = require('../dist/hub/market-catalog');
    assert.equal(mergeCount(v.gameVersion, special.id),2);
    assert.equal(mergeCount('V3_1_1', 230),2); // IDs changed from V3_1 (234)
    assert.equal(mergeCount('V3_1_1', special.id),3);
    const twin = {
      ...v,
      board: [],
      bench: [],
      gold: 20,
      shop: [0, 1].map((i) => ({ kind: 'char', i, chess: special.id, p: special.price })),
    };
    assert.ok(budget(twin, m, 0, [0]).ok);
    assert.match(budget(twin, m, 0, [0, 1]).reason, /合成/);
  }
  assert.deepEqual({ v, m }, snapshot);
}
assert.equal(partial, 0);
assert.ok(checkedRoutes>100);
samples.sort((a,b)=>a-b);
console.log('Shop routes: %d snapshots, p95 %s ms', samples.length,
  samples[Math.floor(samples.length*.95)].toFixed(3));
console.log('PASS budget, protected sales, merge stop',checkedRoutes);
assert.ok(selecting > 0);
console.log('PASS market, shop guards and live/replay parity', { moments, usable, partial, selecting });
