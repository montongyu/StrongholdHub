import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { analyze } from '../dist/hub/replay.js';
import { advise } from '../src/hub/advice.mjs';
const dir = 'scripts/fixtures/records/';
const files = readdirSync(dir).filter((f) => f.endsWith('.jsonl'));
assert.equal(files.length, 6);
const times = [];
let planned = 0,
  foreign = 0;
for (const file of files) {
  const { steps, analysis } = analyze(process.cwd(), dir + file);
  if (file.includes('no300')) assert.equal(analysis.groups.length, 0);
  else assert.ok(analysis.groups[0]?.confirmed);
  for (const group of analysis.groups) {
    for (const b of group.bonds) {
      assert.equal(b.banned.length + b.survivors.length, b.total);
      assert.ok(!b.banned.some((x) => b.survivors.some((y) => y.name === x.name)));
    }
  }
  if (file.includes('v3_1_1-single-full')) {
    assert.deepEqual(
      analysis.groups.map((g) => g.label),
      ['本局', '左组', '右组'],
    );
    assert.equal(analysis.waves.length, 15);
    assert.ok(analysis.groups[0].phone.length && analysis.groups[0].pager.length);
    assert.ok(analysis.damage.some((d) => d.operators.length));
  }
  if (file.includes('multi-full')) assert.ok(analysis.assists.length);
  for (const { state: v } of steps) {
    const t = performance.now(),
      result = advise(v);
    times.push(performance.now() - t);
    if (v.viewingSeat && v.viewingSeat !== v.mySeat) {
      foreign++;
      assert.equal(result.plans.length, 0);
    }
    assert.deepEqual(result, advise(v));
    const budget = advise(v, { reserve: 5 });
    for (const p of budget.plans) assert.ok(p.balance >= Math.min(v.gold, 5));
    assert.equal(advise(v, { locks: v.board.map((u) => u.id) }).plans.length, 0);
    for (const plan of result.plans) {
      planned++;
      assert.ok(plan.balance >= 0 && plan.balance === v.gold - plan.cost);
      assert.ok(v.board.some((u) => u.id === plan.out.id));
      assert.ok(!plan.out.eq.length && !plan.out.star);
      if (plan.shop) assert.ok(v.bench.length < 10 && v.shop.includes(plan.unit));
    }
  }
  const v = steps[0].state;
  for (const changed of [
    { mySeat: null },
    { phase: 'battle' },
    { prepReady: true },
    { viewingSeat: 99 },
    { layoutPending: true },
    { gold: null },
    { gameVersion: 'unknown' },
  ]) {
    assert.equal(advise({ ...v, ...changed }).plans.length, 0);
  }
  console.log(file, steps.length, 'moments');
}
assert.ok(planned > 0);
assert.ok(foreign > 0);
const r8 = analyze(process.cwd(), dir + 'fixture-v3_1_1-single-full.jsonl').steps.find(
  (s) => s.state.round === 8,
).state;
const first = advise(r8).plans[0];
const joined = { ...r8, modeId: null, mapId: null };
const partial = advise(joined).plans;
assert.ok(partial.length > 0);
assert.ok(partial.every((p) => p.activated.length && !p.down.length));
assert.equal(advise({ ...joined, viewingSeat: 4 }).plans.length, 0);
assert.equal(advise({ ...joined, layoutPending: true }).plans.length, 0);
assert.equal(advise({ ...joined, gameVersion: null }).plans.length, 0);
assert.equal(first.unit.n, '风丸');
assert.equal(first.balance, 9);
assert.deepEqual(first.activated, ['不屈']);
assert.ok(advise(r8, { locks: [first.out.id] }).plans.every((p) => p.out.id !== first.out.id));
assert.ok(advise(r8, { reserve: 12 }).plans.every((p) => p.cost === 0));
times.sort((a, b) => a - b);
console.log({ planned, foreign, states: times.length, p95ms: times[Math.floor(times.length * 0.95)] });
