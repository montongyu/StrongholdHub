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
{
  const monitor = new TradeMonitor();
  const current = { modeId: 'mode_multi_abyss', phase: 'prep', round: 1, mySeat: 2 };
  function feed(msg, data) {
    monitor.push({ dir: msg === 307 ? 'c2s' : 's2c', msg, data, t: 100 }, { current }, 7, 100);
    return monitor.readReady(status, 100, 7, 100);
  }
  const hp = (seat, state) => {
    const data = Buffer.alloc(16);
    data[1] = 1;
    data[2] = seat;
    data[8] = state;
    return feed(310, data);
  };
  assert.equal(hp(1, 3).state, 'idle');
  assert.equal(feed(307, Buffer.from([1])).state, 'sent');
  assert.equal(hp(2, 2).state, 'sent');
  assert.equal(hp(1, 3).state, 'sent');
  assert.equal(hp(2, 3).state, 'confirmed');
  assert.equal(feed(307, Buffer.from([0])).state, 'cancelled');
  assert.equal(hp(2, 3).state, 'cancelled');
  current.round++;
  assert.equal(hp(2, 2).state, 'idle');
  current.viewingSeat = 1;
  assert.equal(hp(1, 3).phase, 'blocked');
  assert.equal(monitor.readReady(status, 100, 7, 5000), null);
  assert.equal(monitor.readReady(status, 100, 8, 100), null);
  assert.equal(monitor.readReady({ ...status, captureWarning: 'lost' }, 100, 7, 100), null);
}
// Six items before consumption, including a queued orb. A summon shares
// its owner's ID. No action may use the bar between 306 and 328.
for (const scenario of ['valid', 'moved', 'timeout']) {
  const moved = scenario === 'moved';
  const m = new TradeMonitor();
  const engine = { current: { phase: 'prep', mySeat: 1, round: 14 } };
  const positions = [[249,0,3,3], [249,3,5,3], [1318,1,-1,-5], [1310,1,0,0]];
  const packet = (dir, msg, rows, seat) => {
    const data = Buffer.alloc(3 + rows.length*10 + (msg===328 ? 2 : 0));
    data[0] = seat;
    data[2] = rows.length;
    rows.forEach(([id, kind, x, y], j) => {
      const off = 3 + j*10;
      data.writeUInt32BE(id, off);
      data.writeInt16BE(x, off+4);
      data.writeInt16BE(y, off+6);
      data[off+9] = kind;
    });
    return {dir, msg, data, t: 100};
  };
  const frame = packet('s2c',306,[],1);
  engine.confirmedShop = {frame, positions: positions.map(([e,f,x,y])=>({e,f,x,y,d:0})),
    gold: 43, freeRefreshes: 1, units: [], offers: [], blocked: [],
    gear: ['', '', '', '', '盟约之币'], items: [{id:1318, name:'变形同构体', slot:0, holder:0, queued:true}]};
  m.push(frame, engine, 1, 100);
  assert.equal(m.read(status,100,1,100).reason, 'refill');
  if (scenario === 'timeout') {
    assert.equal(m.read(status,2601,1,2601), null);
    continue;
  }
  const next = positions.map(p=>p.slice());
  next[2][3] = -3;
  m.push(packet('c2s',327,next,8), engine,1,100);
  if (moved) next[0][2]++;
  m.push(packet('s2c',328,next.reverse(),1), engine,1,100);
  const r = m.read(status,100,1,100);
  if (moved) assert.equal(r,null);
  else assert.equal(r.gear[1],'变形同构体');
}
{
  const { aiSession, startConflict } = require('../dist/hub/ai-session');
  const real = {match:8,round:7,seat:1,play:'coop',phase:'prep',state:'idle'};
  const source = {ready:()=>real,read:()=>({...real,gold:17,freeRefreshes:0})};
  const bans = {playMode:'coop',match:8,core:['炎','A','B','C','D'],extra:['远见','F','G','H','I'],strategy:'变形同构'};
  const view = aiSession(source,bans);
  assert.equal(view.gold,17);
  assert.equal(view.suggestion.model,'v8');
  assert.equal(aiSession(source,{...bans,match:7}).bans,undefined);
  assert.ok(startConflict(view,'auto','solo'));
  assert.equal(startConflict(view,'auto','coop'),'');
  assert.equal(startConflict(view,'check','solo'),'');
  assert.ok(startConflict({...view,waiting:'request'},'auto','coop'));
  assert.ok(startConflict({...view,ready:'confirmed'},'single','coop'));
  assert.equal(aiSession({...source,read:()=>({match:7,round:7,seat:1,gold:33})}).gold,undefined);
}
const gearReceipts = [];
let free = 0, paid = 0;
for (const name of ['v3_1_1-multi-full', 'v3_1_1-single-full', 'v3_1-multi-no300']) {
  const { frames } = readRecord('scripts/fixtures/records/fixture-' + name + '.jsonl');
  const engine = new LiveEngine(data, detectSeat(frames) ?? undefined, false);
  const monitor = new TradeMonitor();
  let previous;
  const sent = new Set(), confirmed = new Set(), battleFirst = new Set();
  let good = 0,
    buys = 0,
    sells = 0,
    refresh = 0,
    baseline = 0;
  for (const f of frames) {
    engine.push(f);
    monitor.push(f, engine, 1, f.t);
    const signal = monitor.readReady(status, f.t, 1, f.t);
    if (name.endsWith('-full') && f.msg === 307 && f.dir === 'c2s') {
      assert.equal(signal.play, name.includes('single') ? 'solo' : 'coop');
      assert.equal(signal.state, f.data[0] === 1 ? 'sent' : 'cancelled');
      if (f.data[0] === 1) sent.add(signal.round);
    }
    if (signal?.state === 'confirmed') confirmed.add(signal.round);
    if (signal?.state === 'sent' && signal.phase === 'battle') battleFirst.add(signal.round);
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
  if (name.endsWith('-full')) {
    // The team recording goes straight to combat in round 8 without our 307.
    assert.equal(sent.size, name.includes('single') ? 15 : 14);
    if (name.includes('multi')) assert.ok(!confirmed.has(8));
    assert.deepEqual(confirmed, sent);
    assert.ok(battleFirst.size > 0 && battleFirst.size < sent.size);
    console.log('PASS ready', name, { confirmed: confirmed.size, battleFirst: battleFirst.size });
  }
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
