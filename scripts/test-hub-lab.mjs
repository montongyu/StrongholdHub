import assert from 'node:assert/strict';
import { restore } from '../dist/hub/replay.js';
import { arrange } from '../dist/hub/manual.js';
import { compare } from '../dist/hub/simulation.js';
import { propose, optimize } from '../dist/hub/placement.js';
import { applyMoves } from '../dist/main/plugins/formation.js';
import { SimWorkerHostClient } from '../dist/main/sim-service.js';
import { calculate } from '../vendor/stronghold-dps/engine/calc.ts';
import operators from '../vendor/stronghold-dps/data/generated/operators.json' with { type: 'json' };
const fixtures = ['陨星', '风丸', '维伊', '云迹', '烈夏', '乌啾', '幽灵鲨', '艾雅法拉', '魔王', '新约能天使'];
const inputs = fixtures.map((name, i) => {
  const op = operators.find((o) => o.name === name);
  assert.ok(op, name);
  return {
    charId: op.charId,
    skillId: op.skillIds.at(-1),
    tier: i % 2 ? 'b' : 'a',
    equips: i % 3 ? [] : ['chess_item_3_03_e_a'],
    bonds: i % 2 ? [{ bondId: 'yanShip', activeChars: 3, stacks: 30 }] : [],
    potential: 5,
    cultivation: 2060,
    durationSec: [30, 60, 120, 180][i % 4],
    bossId: 'boss_' + ((i % 4) + 1),
    modeId: 'mode_single_17',
  };
});
// Total damage from the unmodified upstream calculator, commit 97361fc.
const expected = [
  1719.168869565218, 25357.038987341773, 64603.77279999999, 87687.97081739131, 696.0351170568563, 0,
  8792.010452898554, 119190.7726516854, 0, 99105.44957844644,
];
inputs.forEach((input, i) => {
  const { value, durationSec } = calculate(input).totalDamage;
  assert.equal(durationSec, input.durationSec);
  assert.ok(Math.abs(value - expected[i]) < 1e-6, fixtures[i]);
});
console.log('PASS 10 DPS outputs match upstream');
let variants = 0;
for (const op of operators) {
  for (const tier of ['a', 'b']) {
    for (const skillId of op.skillIds) {
      const result = calculate({
        charId: op.charId,
        skillId,
        tier,
        modeId: 'mode_single_17',
        bossId: 'boss_1',
        potential: 5,
        cultivation: 2060,
        durationSec: 180,
        equips: [],
        bonds: [],
      });
      assert.ok(Number.isFinite(structuredClone(result).totalDamage.value), op.name);
      variants++;
    }
  }
}
assert.equal(variants, 758);
console.log('PASS DPS worker-compatible results', variants);
const host = new SimWorkerHostClient({
  hostScript: 'scripts/sim-worker-host.mjs',
  spRoot: 'vendor/stronghold-sim',
});
const file = 'scripts/fixtures/records/fixture-v3_1_1-single-full.jsonl';
const signal = AbortSignal.timeout(90000);
try {
  const s = restore('.', file, 869).before;
  const original = structuredClone(s);
  const proposals = propose(s, [30]);
  assert.equal(proposals.length, 8);
  for (const p of proposals) {
    assert.ok(p.moves.every((m) => m.uid !== 30));
    const next = applyMoves(s, p);
    assert.deepEqual(
      s.board.map(({ x, y, ...u }) => u),
      next.board.map(({ x, y, ...u }) => u),
    );
  }
  assert.deepEqual(
    propose(
      s,
      s.board.map((u) => u.uid),
    ),
    [],
  );
  assert.deepEqual(propose({ ...s, gameVersion: 'V3_1' }, []), []);
  const r = await optimize(host, s, [], signal);
  assert.deepEqual(r.layout, { checked: 8, moved: [30, 72], layersOnly: false });
  assert.equal(r.before.meanLeaks, 6);
  assert.equal(r.after.meanLeaks, 4.75);
  const targets = [
    [30, 72],
    [72, 30],
  ];
  const manual = (targets, locks = [], before = s) => arrange({ before }, { targets, locks });
  const facing = s.board.find(u => u.uid === 30).dir;
  const next = (facing + 1) % 4;
  const turn = (facings, locks = [], targets = []) => arrange({before:s}, {targets,locks,facings});
  const turned = turn([[30,next]]);
  assert.equal(turned.after.board.find(u=>u.uid===30).dir,next);
  assert.equal(s.board.find(u=>u.uid===30).dir,facing);
  assert.equal(turn([[30,next]],[],targets).after.board.find(u=>u.uid===30).dir,next);
  for (const bad of [[[30,next],[30,next]],[[30,4]],[[30,-1]],[[30,facing]],[[99999,0]],null])
    assert.ok(turn(bad).error);
  assert.ok(turn([[30,next]],[30]).error);
  assert.ok((await compare(host,turned,signal)).after);
  const moved = manual(targets);
  const verified = await compare(host, moved, signal);
  assert.equal(verified.before.meanLeaks, r.before.meanLeaks);
  assert.equal(verified.after.meanLeaks, r.after.meanLeaks);
  for (const bad of [
    [],
    [[30, 72]],
    [
      [30, 72],
      [30, 72],
    ],
    [
      [30, 72],
      [72, 9999],
    ],
    [
      [30, 30],
      [72, 72],
    ],
    [
      [30, 72],
      [72, 30, 0],
    ],
    [[30, 72], null],
  ])
    assert.ok(manual(bad).error);
  assert.ok(manual(targets, [30]).error);
  assert.ok(manual(targets, [], { ...s, summons: [{ ownerUid: 72 }] }).error);
  assert.ok(manual(targets, [], { ...s, boss: true }).error);
  for (const patch of [{ items: ['x'] }, { standInFor: 'x' }, { chessId: 'elite' }])
    assert.ok(
      manual(targets, [], { ...s, board: s.board.map((u) => (u.uid === 30 ? { ...u, ...patch } : u)) }).error,
    );
  const third = proposals.flatMap((p) => p.moves).find((m) => m.uid !== 30 && m.uid !== 72).uid;
  const loop = manual([
    [30, 72],
    [72, third],
    [third, 30],
  ]);
  assert.equal(loop.after.board.find((u) => u.uid === third).x, s.board.find((u) => u.uid === 30).x);
  console.log('PASS manual swaps, multi-unit cycles, invalid destinations and protected units');
  assert.deepEqual(s, original);
  const layers = await optimize(host, restore('.', file, 568).before, [], signal);
  assert.equal(layers.layout.layersOnly, true);
  assert.equal(layers.after.layerGains.find((b) => b.id === 'skillfulShip').avgLayers, 14);
  const keep = await optimize(host, restore('.', file, 322).before, [], signal);
  assert.equal(keep.after, undefined);
  const task = new AbortController();
  const pending = optimize(host, s, [], task.signal);
  task.abort();
  await assert.rejects(pending);
  console.log('PASS placement locks, same tiles, mitigation, stacking, retain and abort');
} finally {
  host.dispose(true);
}
