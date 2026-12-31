// Offline regression using only bundled map exports and public fixtures.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const root = resolve(__dirname, '..');
const bundle = require('esbuild').buildSync({
  entryPoints: [resolve(root,'ui/hub/patrol.ts')], bundle:true, write:false, platform:'node',
});
const mod = {};
new Function('module', bundle.outputFiles[0].text)(mod);
const { maps, versions, solve, key, rounds, detect, atTime, range, evaluate } = mod.exports;
const { analyze } = require('../dist/hub/replay');
const read = name => {
  const r = analyze(root,'scripts/fixtures/records/fixture-'+name+'.jsonl');
  return n => r.steps.find(k=>k.state.round===n).state;
};
const one = read('v3_1_1-single-full'), team = read('v3_1_1-multi-full'), partial = read('v3_1-multi-no300');
assert.equal(detect(one(8)).boss,'boss_11');
assert.equal(detect(one(15)).boss,'boss_10');
assert.equal(detect(one(14)).solo,true);
assert.equal(detect(team(8)).side,undefined);
assert.equal(detect(team(14)).side,'right');
assert.equal(detect(team(14)).partner,2);
assert.equal(detect({...team(14),viewingSeat:2}).side,'left');
assert.equal(detect(partial(14)).map,undefined);
assert.equal(detect(partial(14)).boss,'boss_2');
assert.equal(detect(partial(15)).side,'right');
assert.equal(detect(partial(15)).partner,2);
const edition = versions.V3_1_1;
const shooter = (ed,mode) => rounds(ed,mode).find(b=>b.id==='boss_2');
const boss = shooter(edition,'mode_multi_abyss');
assert.equal(boss.round,14);
assert.equal(shooter(edition,'mode_single_funny').round,9);
assert.equal(shooter(versions.V3_1,'mode_single_17').routes[0].length,4);
assert.equal(boss.routes[0].length,3);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
approx(solve(maps.m02,boss.routes[0],boss.speed).duration,(20+Math.SQRT2)/.4);
assert.equal(solve(maps.m02,[{row:0,col:0}],1),null);
assert.equal(solve(maps.m02,boss.routes[0],0),null);
assert.equal(Object.keys(maps).length,10);
let moving=0, stationary=0;
for (const ed of Object.values(versions)) for (const b of Object.values(ed.levels)) {
  for (const nodes of b.routes) for(const map of Object.values(maps)) {
    const t=solve(map,nodes,b.speed);
    assert.ok(t);
    assert.deepEqual(atTime(t,0),nodes[0]);
    approx([...t.cells.values()].reduce((s,v)=>s+v,0),t.duration);
    if(nodes.length===1) {
      assert.equal(t.duration,0);
      stationary++;
    } else {
      assert.ok(t.duration>0);
      assert.equal(key(atTime(t,t.duration)),key(nodes[1]));
      for(const leg of t.legs) assert.ok(leg.end>leg.start);
      moving++;
    }
  }
}
for (const side of ['left','right']) {
  const trackIdx=side==='left'?0:1;
  for (const [dn,[r,c]] of [[5,6],[4,7],[3,6],[4,5]].entries())
    assert.deepEqual(range({grid:[[0,1]]},side,4,6,dn),[{row:r,col:trackIdx?20-c:c}]);
  const board = one(8).board;
  const original = structuredClone(board);
  for(const map of Object.values(maps)) {
    const t=solve(map,boss.routes[trackIdx],boss.speed);
    const rows=evaluate(edition,map,boss,t,side,board,[]);
    assert.ok(rows.length);
    const locked=evaluate(edition,map,boss,t,side,board,board.map(u=>u.id));
    assert.ok(locked.every(e=>e.now===e.best && e.fixed));
    const cells=new Set();
    for(const u of board) {
      const row=rows.find(e=>e.u.id===u.id);
      const dest=row?.best??u;
      cells.add(dest.x+','+dest.y);
      if(!row) continue;
      assert.ok(dest.seconds>=row.now.seconds && dest.seconds<=t.duration+1e-6);
      assert.ok(Number.isFinite(dest.output));
      if(u.star||u.eq.length) assert.equal(row.best,row.now);
      if(u.x!==dest.x || u.y!==dest.y) {
        assert.notEqual(map.initial[dest.x+','+dest.y],'NONE');
        assert.notEqual(map.terrain[dest.x+','+(trackIdx?20-dest.y:dest.y)][1],'NONE');
      }
    }
    assert.equal(cells.size,board.length);
  }
  assert.deepEqual(board,original);
}
console.log('PASS',moving,'moving and',stationary,'spawn-only paths, 3 replays, mirrored attack coverage and protected placements');
