// Local records and a virtual desktop only. Never start a capture or bind a window.
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { TradeMonitor, streamTrade } = require('../dist/hub/trade');
const { LiveEngine, detectSeat } = require('../dist/engine/engine');
const { readRecord } = require('../dist/engine/record');
const { loadChessData } = require('../dist/engine/chess');
const data = loadChessData('.');
const status = { phase: 'playing' };
const gearReceipts = [];
let free = 0, paid = 0;
for (const name of ['v3_1_1-multi-full', 'v3_1_1-single-full', 'v3_1-multi-no300']) {
  const { frames } = readRecord('scripts/fixtures/records/fixture-' + name + '.jsonl');
  const engine = new LiveEngine(data, detectSeat(frames) ?? undefined, false);
  const monitor = new TradeMonitor();
  let previous;
  let good = 0,
    buys = 0,
    sells = 0,
    refresh = 0,
    baseline = 0;
  for (const f of frames) {
    engine.push(f);
    monitor.push(f, engine, 1, f.t);
    const r = monitor.read(status, f.t, 1, f.t);
    if (f.dir === 'c2s' && [315, 317, 325].includes(f.msg)) assert.ok(!r || r.waiting);
    if (!r || r.waiting || f !== engine.confirmedShop?.frame) continue;
    assert.equal(r.seat, engine.current.mySeat);
    assert.equal(r.round, engine.current.round);
    assert.ok(r.units.every((u) => u.id > 0 && u.slot >= 0 && u.slot <= 10));
    if (r.items) {
      assert.deepEqual(r.gear, Array.from({ length: 5 }, (_, i) => r.items.find((it) => it.slot === i+1)?.name ?? ''));
    }
    if (r.action?.op === 'gear') {
      assert.equal(f.msg, 306);
      const item = previous.items?.find((it) => it.id === r.action.item);
      assert.ok(item && previous.units.some((u) => u.id === r.action.target));
      if (['盟约之币', '拟态物质', '信标'].includes(item.name) ||
          r.items?.some((it) => it.id === item.id && it.holder === r.action.target))
        gearReceipts.push([previous, r]);
    }
    if (r.action?.op === 'buy' && previous.offers.find((o) => 5 - o.index === r.action.target)?.item)
      gearReceipts.push([previous, r]);
    if (r.action?.op === 'refresh') {
      assert.ok(previous.freeRefreshes !== null);
      if (previous.freeRefreshes > 0) {
        assert.equal(r.gold, previous.gold);
        free++;
      } else {
        assert.equal(r.gold, previous.gold - 1);
        paid++;
      }
    }
    previous = r;
    if (f.msg === 302) baseline++;
    if (r.action?.op === 'buy') {
      assert.equal(f.msg, 354);
      assert.equal(r.action.seq, f.data.readUInt32BE(0));
      buys++;
    }
    if (r.action?.op === 'sell') sells++;
    if (r.action?.op === 'refresh') refresh++;
    if (good++ === 0) {
      const other = new TradeMonitor();
      other.push(f, engine, 1, f.t);
      assert.ok(other.read(status, f.t, 1, f.t));
      assert.equal(other.read(status, f.t, 1, f.t + 5000), null);
      other.push(f, engine, 1, f.t);
      assert.equal(other.read({ ...status, captureWarning: 'lost' }, f.t, 1, f.t), null);
      other.push(f, engine, 1, f.t);
      assert.equal(other.read(status, f.t, 2, f.t), null);
    }
  }
  assert.ok(baseline && buys && sells && refresh);
  console.log('PASS live shop', name, { baseline, buys, sells, refresh });
}
assert.ok(free && paid);
console.log('PASS pre-refresh receipt vs actual cost', { free, paid });
const flow = [];
const stop = streamTrade(
  { writable: true, write: (line) => flow.push(JSON.parse(line).trade) },
  {
    read: () => ({ waiting: true }),
    polling: (active) => flow.push(active),
  },
);
stop();
assert.deepEqual(flow, [true, { waiting: true }, false]);

const cwd = resolve('../Stronghold/Core/stronghold-protocol-assistant');
const python = existsSync('runtime/python.exe')
  ? resolve('runtime/python.exe')
  : resolve(cwd, '.venv/Scripts/python.exe');
const result = spawnSync(python, ['-B', '-s', '-X', 'utf8', resolve('scripts/test-hub-trade.py'), '--receipts'], {
  cwd,
  encoding: 'utf8',
  input: JSON.stringify(gearReceipts),
  timeout: 30000,
  env: { ...process.env, PYTHONHOME: '', PYTHONPATH: '', STRONGHOLD_TEST_NO_DEVICES: '1' },
});
assert.equal(result.status, 0, result.stderr || result.error?.message);
console.log(result.stdout.trim());
