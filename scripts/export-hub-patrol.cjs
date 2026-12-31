// Rebuild the compact, offline patrol catalog from the same local game-data exports as the simulator.
const { readFileSync, writeFileSync, readdirSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const root = resolve(__dirname,'..');
const read = file => JSON.parse(readFileSync(resolve(root,file),'utf8'));
const maps = {}, versions = {};
const dir = 'assets/maps/tunlab/maps';
for (const file of readdirSync(resolve(root,dir)).filter(f => /^m\d\d-boss\.json$/.test(f)).sort()) {
  const {no,cells,image} = read(dir+'/'+file);
  const origin = cells.find(c => c.row===6 && c.col===2);
  const {cellPx,cellPy} = image;
  for (const c of cells) {
    assert.equal(c.px,origin.px+(c.col-2)*cellPx);
    assert.equal(c.py,origin.py+(6-c.row)*cellPy);
  }
  const terrain = {};
  for (const c of cells.filter(c => c.row>=1 && c.col>=2 && c.col<=18)) {
    const key = c.row+','+c.col;
    const wet = ['tile_deepsea','tile_deepwater'].includes(c.key);
    terrain[key] = [c.passable==='ALL' ? wet ? 3 : ['ALL','MELEE'].includes(c.buildable) ? 1 : 2 : 0, c.buildable];
  }
  const initial = {};
  for (const c of read(dir+'/'+no+'-initial.json').cells) {
    if (c.row>=2 && c.row<=6 && c.col>=2 && c.col<=10)
      initial[c.row+','+c.col] = c.buildable;
  }
  maps[no] = {terrain, initial, crop:[origin.px/cellPx-.5,origin.py/cellPy-.5,image.w/cellPx,image.h/cellPy]};
}
for (const version of ['V3_1','V3_1_1']) {
  const raw = read(version==='V3_1'?'data/versions/V3_1/routes.json':'data/routes.json');
  const base = 'vendor/stronghold-sim/data/versions/act3autochess-'+version.toLowerCase()+'/';
  const enemies = read(base+'enemies.json'), bosses = read(base+'bosses.json');
  const modes = {}, levels = {}, units = {};
  for (const [mode, rounds] of Object.entries(raw.modes)) {
    if (!/^mode_(multi|single)_/.test(mode)) continue;
    modes[mode] = {};
    for (const [round, entries] of Object.entries(rounds)) for (const {b:id,l} of entries) {
      const level = raw.levels[l];
      if (!id || !level?.boss || !level.bossRoutes?.length) continue;
      const boss = bosses[id], {moveSpeed,def,res} = enemies[boss.enemyKey].stats;
      const routes = level.bossRoutes.map(i=>{
        const r = level.routes[i];
        assert.equal(r.m,'W');
        assert.ok(!r.c?.length ? r.w>=50 && String(r.s)===String(r.e) :
          r.c.length>=2 && r.c.every(p=>p[0]==='P') && moveSpeed>0);
        return [r.s,...(r.c??[]).map(([,x,y])=>[x,y])].map(([x,y])=>({row:x+1,col:y+2}));
      });
      const key = round+'_'+l;
      modes[mode][id]=key;
      levels[key]={id,round:+round,hidden:boss.hidden,name:boss.name,enemy:boss.enemyKey,speed:moveSpeed,def,res,routes};
    }
  }
  for(const u of Object.values(read(base+'chess.json'))) {
    if (!u.identifier || !u.rangeGrid?.length || !u.stats || !['phys','arts'].includes(u.dmgType)) continue;
    const {atk,bat,aspd}=u.stats;
    if (!(bat>0 && aspd>0 && atk>0)) continue;
    units[u.identifier]={name:u.name,grid:u.rangeGrid,atk,interval:bat*100/aspd,arts:u.dmgType==='arts',position:u.position};
  }
  versions[version]={modes,levels,units};
  console.log(version,Object.keys(levels).length,'levels',Object.keys(units).length,'attackers');
}
const path = resolve(root,'ui/hub/patrol-data.json');
const out = JSON.stringify({maps,versions})+'\n';
if(process.argv.includes('--check')) assert.ok(readFileSync(path,'utf8').trim()===out.trim(),'stale patrol catalog');
else writeFileSync(path,out);
