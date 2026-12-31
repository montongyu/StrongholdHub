const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { loadChessData } = require('../dist/engine/chess');
const { supportCatalog } = require('../dist/hub/market-catalog');
const { controls, validate } = require('../dist/hub/control');
const catalog = supportCatalog(loadChessData(process.cwd()));
const ai = { model: 'v8', playMode: 'solo', mode: 'single', strategy: 'assisted', scale: 1 };
const cycle = { sell: ['远牙'], keep: ['阿米娅'], limit: 1, reserve: 5 };
const validateCycle = (v, held = []) => validate('cycle', { ...cycle, ...v }, catalog, held);
assert.deepEqual(validateCycle({}), cycle);
assert.deepEqual(validateCycle({ tradeMode: 'fast' }), { ...cycle, tradeMode: 'fast' });
assert.equal(validateCycle({ tradeMode: 'invalid' }), undefined);
for (const opt of [
  { limit: -1 },
  { limit: 99 },
  { sell: [] },
  { sell: ['远牙', '阿米娅'] },
  { keep: ['?'] },
  { reserve: 0.1 },
])
  assert.equal(validateCycle(opt), undefined);
assert.equal(validateCycle({}, ['远牙']), undefined);
assert.equal(validate('ai', { ...ai, mode: 'dry' }, catalog, []), undefined);
assert.deepEqual(validate('ai', { ...ai, script: 'ignore' }, catalog, []), ai);
assert.equal(validate('ai', { ...ai, scale: 'auto' }, catalog, []).scale, 'auto');
assert.equal(validate('ai', { ...ai, scale: 1.25 }, catalog, []), undefined);
const repeat = { ...ai, model: 'p2', playMode: 'coop', mode: 'repeat' };
for (const invalid of [
  { ...ai, model: '../x' },
  { ...ai, model: 'toString' },
  { ...ai, mode: 'repeat' },
  { ...ai, playMode: 'guest' },
  { ...ai, playMode: undefined },
])
  assert.equal(validate('ai', invalid, catalog, []), undefined);
assert.deepEqual(validate('ai', { ...repeat, auto_next: false }, catalog, []), repeat);
// Exercise ownership and cancellation with in-memory pipes and a nonexistent workspace.
const { mock } = require('node:test');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const children = [];
try {
  mock.method(require('node:fs'), 'existsSync', () => true);
  mock.method(require('node:child_process'), 'spawn', (_, args) => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      tool: args.at(-1),
    });
    children.push(child);
    return child;
  });
  const activity = [];
  const jobs = controls(resolve('shots', 'no-real-hub', 'root'), catalog, () => [], false,
    undefined, undefined, (value) => activity.push(value));
  const close = () => {};
  jobs.claim(close, 'workbench');
  jobs.release(() => {});
  assert.equal(jobs.activity(), 'ai');
  jobs.release(close);
  jobs.claim(close);
  assert.equal(jobs.activity(), 'assistant');
  jobs.release(close);
  for (const [tool, other, opt] of [
    ['ai', 'cycle', ai],
    ['ai', 'cycle', repeat],
    ['cycle', 'ai', cycle],
  ]) {
    assert.equal(jobs.handle(tool, 'start', opt).busy, true);
    const child = children.at(-1);
    assert.equal(child.tool, tool);
    if (tool === 'ai') assert.deepEqual(jobs.handle('ai', 'read').activeAI, opt);
    assert.deepEqual(JSON.parse(child.stdin.read().toString()), opt);
    assert.equal(jobs.handle(other, 'start', other === 'ai' ? ai : cycle).blocked, true);
    assert.equal(jobs.handle(other, 'stop').busy, false);
    assert.equal(child.stdin.writableEnded, false);
    child.stdout.write('ignored\n@hub "working"\n');
    assert.equal(jobs.handle(tool, 'read').message, 'working');
    if (tool === 'cycle') jobs.stop();
    else jobs.handle(tool, 'stop');
    assert.equal(child.stdin.read().toString(), 'STOP\n');
    child.stdout.end();
    child.emit('close', 0);
    assert.equal(jobs.handle(other, 'read').blocked, false);
  }
  assert.equal(children.length, 3);
  assert.deepEqual(activity, ['ai', null, 'assistant', null, 'ai', null, 'ai', null, 'cycle', null]);
  let tick, packet;
  mock.method(global, 'setInterval', (fn) => {
    tick = fn;
  });
  const streaming = controls(
    resolve('shots/no-real-hub/root'),
    catalog,
    () => [],
    false,
    () => packet,
  );
  const live = {
    source: 'battle',
    playMode: 'coop',
    match: 123,
    core: ['萨尔贡', '维多利亚', '谢拉格', '叙拉古', '卡西米尔'],
    extra: ['灵巧', '坚守', '助力', '远见', '聚合'],
  };
  packet = live;
  streaming.handle('ai', 'start', { ...ai, bans: live });
  const solo = children.at(-1);
  assert.deepEqual(JSON.parse(solo.stdin.read().toString()), ai);
  packet = undefined;
  solo.stdout.write('@hub {"event":"ocr","core":["炎"],"extra":[]}\n');
  assert.equal(streaming.handle('ai', 'read').bans.source, 'ocr');
  packet = { ...live, playMode: 'solo' };
  tick();
  assert.deepEqual(JSON.parse(solo.stdin.read().toString()), { bans: packet });
  assert.deepEqual(streaming.handle('ai', 'read').bans, packet);
  tick();
  assert.equal(solo.stdin.read(), null);
  packet = undefined;
  tick();
  assert.deepEqual(JSON.parse(solo.stdin.read().toString()), { bans: null });
  assert.equal(streaming.handle('ai', 'read').bans, undefined);
  solo.emit('close', 0);
  packet = live;
  streaming.handle('ai', 'start', repeat);
  const coop = children.at(-1);
  assert.deepEqual(JSON.parse(coop.stdin.read().toString()), { ...repeat, bans: live });
  streaming.stop();
  assert.equal(coop.stdin.read().toString(), 'STOP\n');
  coop.emit('close', 0);
  const flags = [];
  const shop = { match: 123, round: 1, gold: 0, units: [] };
  let ready = { match: 123, round: 1, seat: 1, play: 'coop', phase: 'prep', state: 'idle' };
  const linked = controls(resolve('shots/no-real-hub/root'), catalog, () => [], false,
    () => live, { polling: (enabled) => flags.push(enabled), read: () => shop, ready: () => ready });
  linked.handle('ai', 'start', { ...repeat, mode: 'auto', scale: 'auto' });
  const local = children.at(-1);
  const [settings, packetLine] = local.stdin.read().toString().trim().split('\n').map(JSON.parse);
  assert.equal(settings.scale, 'auto');
  assert.deepEqual(packetLine.trade, shop);
  assert.deepEqual(packetLine.ready, ready);
  ready = { ...ready, state: 'sent' };
  tick();
  assert.deepEqual(JSON.parse(local.stdin.read().toString()).ready, ready);
  linked.stop();
  local.emit('close', 0);
  assert.deepEqual(flags, [true, false]);
  console.log('PASS separate starts, exclusive ownership and cancellation');
} finally {
  mock.restoreAll();
}
const { handle } = controls(process.cwd(), catalog, () => [], true);
for (const [tool, folder, options] of [
  ['cycle', '../Stronghold/Core/stronghold-protocol-assistant', cycle],
  ['ai', '../Stronghold/AI/arknights-stronghold-ai/stronghold_maa', ai],
]) {
  const cwd = resolve(folder);
  const embedded = resolve('runtime/python.exe');
  const python = existsSync(embedded) ? embedded : resolve(cwd, '.venv/Scripts/python.exe');
  const status = handle(tool, 'start', options);
  assert.equal(status.busy, false);
  if (!existsSync(python)) {
    console.log('skip external environment', tool);
    continue;
  }
  assert.equal(status.message, '界面检查模式，未连接游戏');
  const run = spawnSync(python, ['-B', '-s', '-X', 'utf8', resolve('scripts/test-hub-control.py'), tool], {
    cwd,
    encoding: 'utf8',
    timeout: 90000,
    env: { ...process.env, STRONGHOLD_TEST_NO_DEVICES: '1', PYTHONPATH: '', PYTHONHOME: '' },
  });
  assert.equal(run.status, 0, run.stderr + ' ' + run.stdout);
  console.log(run.stdout.trim());
  if (tool === 'cycle') {
    const full = spawnSync(python, ['-B', '-s', '-X', 'utf8', resolve('scripts/test-hub-assistant.py')], {
      cwd,
      encoding: 'utf8',
      timeout: 45000,
      env: { ...process.env, STRONGHOLD_TEST_NO_DEVICES: '1', PYTHONPATH: '', PYTHONHOME: '' },
    });
    assert.equal(full.status, 0, full.stderr + ' ' + full.stdout);
    console.log(full.stdout.trim());
  }
}
