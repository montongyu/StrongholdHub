const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const load = (path) => {
  const mod = {};
  const build = buildSync({ entryPoints: [path], bundle: true, platform: 'node', write: false });
  new Function('module', 'require', build.outputFiles[0].text)(mod, require);
  return mod.exports;
};
const { experiment, promotion, devour, summarize, trialFrom } = load('ui/hub/lab-model.ts');
const { resources } = load('ui/hub/workshop-model.ts');
const trial = { left: 1, pool: 10, slots: 1, rolls: 2, gold: 21, reserve: 2, price: 3, cost: 2 };
const odds = experiment(trial);
assert.equal(odds.affordable, 8);
assert.equal(odds.threshold(0.9), 22);
assert.equal(odds.threshold(0.5), 7);
assert.equal(odds.odds(0), 0);
assert.equal(experiment({ ...trial, left: 0 }).threshold(0.5), null);
assert.equal(experiment({ ...trial, left: 11 }), null);
assert.equal(experiment({ ...trial, left: 10 }).threshold(0.95), 1);
assert.equal(experiment({ ...trial, price: 99 }).affordable, 0);
const v = {
  shop: [],
  term: 2,
  gold: 22,
  board: [{ c: 1 }, { c: 2 }],
  bench: [],
  team: [2, 3, 4].map((seat) => ({ seat, complete: true, pieces: [1] })),
};
const market = {
  multi: true,
  seat: 1,
  eliteCopies: 3,
  cards: [
    { id: 1, elite: 2, cap: 10, tier: 2, price: 3, av: 'A' },
    { id: 3, elite: 4, cap: 8, tier: 3, price: 4, av: 'B' },
  ],
  slots: { 2: { chess: 4 } },
  refresh: 1,
};
assert.equal(trialFrom(v, market, 'A', 2).left, 3);
assert.equal(trialFrom(v, market, 'A', 2).pool, 3);
assert.equal(trialFrom(v, market, 'B', 2), undefined);
v.team[0].complete = false;
assert.equal(trialFrom(v, market, 'A', 2), undefined);
const now = new Date(2027, 0, 1, 15);
const records = ['R3未判定', 'R6止步', '通关', '未开局', undefined, 'R7止步'].map((outcome, key) => ({
  key,
  title: '',
  outcome,
  time: +now - key * 86400000,
}));
assert.equal(summarize([], 0, now).rate, null);
assert.equal(summarize([...records, records[2]], 0, now).rate, 1 / 3);
assert.deepEqual(summarize(records, 3, now).rounds, [[6, 1]]);
assert.equal(summarize(records, 3, now).rate, 0.5);
assert.equal(summarize(records, 0, now).unknown, 3);
for (const version of ['V3_1', 'V3_1_1']) {
  const rows = require('../ui/hub/atlas-' + version + '.json'),
    byId = new Map(rows.map((x) => [x.id, x])),
    r = resources({ rows, byId });
  const op = (name) => r.ops.find((x) => x.name === name);
  const w = promotion(op('温蒂'), 2, 6, 3, 1);
  assert.equal(w.spend, 3);
  assert.equal(w.diff, -2);
  assert.equal(w.tier, 6);
  assert.equal(promotion(op('星极'), 1, 1, 3, 0).need, 1);
  const units = ['幽灵鲨', '安哲拉', '深巡', '温蒂'].map((name, i) => ({
    pos: 18 + i,
    id: op(name).id,
    dir: 1,
    elite: false,
    items: [],
  }));
  const test = () => devour(r, { units }, true);
  const a = test();
  assert.deepEqual(
    a.rows.map((x) => x.chain.length),
    [3, 2, 1],
  );
  assert.equal(
    a.layers,
    units.slice(1).reduce((n, p) => n + byId.get(p.id).tier, 0),
  );
  assert.equal(
    a.rows[0].atk,
    units.slice(1).reduce((n, p) => n + byId.get(p.id).normal.stats.find(([k]) => k === '攻击')[1], 0),
  );
  assert.equal(devour(r, { units }, false).layers, 0);
  units[1].dir = 3;
  assert.deepEqual(
    test().rows.map((x) => x.chain.length),
    [1, 0, 1],
  );
  units[0].pos = 17;
  units[1].pos = 18;
  assert.equal(test().rows[0].chain.length, 0);
  assert.equal(test().rows.at(-1).chain.length, 0);
  units[2].pos = 45;
  assert.equal(test().active, false);
  const gear = [...r.pairs].find(([, b]) => b === 'egirShip')[0];
  units[3].items = [r.ball.id, gear];
  assert.ok(test().active);
}
const { traceSkill, calculate } = load('vendor/stronghold-dps/engine/calc.ts');
const operators = require('../vendor/stronghold-dps/data/generated/operators.json');
let count = 0,
  events = 0;
for (const op of operators) {
  for (const skillId of op.skillIds) {
    const input = {
      charId: op.charId,
      skillId,
      tier: 'a',
      equips: [],
      bonds: [],
      potential: 5,
      cultivation: 2060,
      bossId: 'boss_1',
      modeId: 'mode_single_17',
      durationSec: 90,
    };
    const result = calculate(input),
      trace = traceSkill(input);
    assert.equal(trace.damage.length, 91);
    assert.equal(trace.damage[90], result.totalDamage.value, op.name);
    assert.ok(
      trace.casts.every((t, i) => t >= 0 && t <= 90 && (!i || t >= trace.casts[i - 1])),
      op.name,
    );
    if (trace.casts.length > 1) events++;
    count++;
  }
}
assert.ok(events);
console.log(
  'PASS two editions, promotion, inventory, devour, history and ' +
    count +
    ' skill traces (' +
    events +
    ' with multiple events)',
);
