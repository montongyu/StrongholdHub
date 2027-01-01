// Compact, versioned reference data. Keep game IDs for cross-links and live checks.
const fs = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const root = resolve(__dirname, '..');
const clean = s => (s || '').replace(/[（(][^()（）]*\{showtag_[^}]+\}[^()（）]*[）)]/g,'')
  .replace(/\{showtag_[^}]+\}/g,'…').replace(/<([^<>]+)>/g,'【$1】').trim();
const paragraph = (label, text) => [label,clean(text)];
const unique = xs => [...new Set(xs.filter(Boolean))];
const icons = (dir,id,ext='png') => {
  const path = dir+'/'+id+'.'+ext;
  return fs.existsSync(resolve(root,'assets',path)) ? path : undefined;
};
for (const version of ['V3_1','V3_1_1']) {
  const read = name => require(resolve(root,'vendor/stronghold-sim/data/versions/act3autochess-'+version.toLowerCase(),name+'.json'));
  const list = n => Object.values(read(n));
  const gs=read('garrisons'), chess=read('chess'), items=read('items'), bonds=read('bonds'), enemies=read('enemies');
  const all=[];
  const add = (type,id,name,icon,tag,rest={}) => {
    const entry={type,id,name,icon,tag,...rest};
    all.push(entry);
    return entry;
  };
  function stats(s) {
    return Object.entries({'生命':s.maxHp,'攻击':s.atk,'防御':s.def,'法抗':s.res,
      '攻击间隔':s.bat && s.aspd ? +(100*s.bat/s.aspd).toFixed(2)+' 秒':undefined,
      '阻挡':s.blockCnt}).filter(([,v])=>v!=null);
  }
  const gearByName=new Map(list('items').filter(i=>!i.isGolden).map(i=>[i.name,i.id]));
  function form(u) {
    const skill=u.skill;
    const effects=u.garrisonIds.map(id=>gs[id]);
    const sell=effects.find(g=>g.effectKey==='SERVER_SELF_SELL_PRICE_FIXED')?.bb.price??u.sellPrice;
    // Explain a few mechanically compatible options, without ranking the build.
    const fits=[];
    function suggest(name,reason) {
      if(gearByName.has(name)) fits.push([gearByName.get(name),reason]);
    }
    if(skill.spCost>0&&skill.spType==='INCREASE_WITH_TIME')suggest('萨尔贡浓茶','自然回复技力');
    if(skill.spType==='INCREASE_WHEN_ATTACK')suggest('动能加速器','攻击回复技力');
    if(u.dmgType!=='heal'&&u.rangeGrid?.some(([r,c])=>Math.hypot(r,c)>=3))suggest('精准狙击镜','射程可达 3 格');
    if(u.stats.blockCnt>=2)suggest('坚守盾牌','可阻挡多人');
    if(!fits.length)suggest('维式重锤','提升基础攻击');
    return {stats:stats(u.stats),range:u.rangeGrid,sell,fits,
      sections:[...effects.map(g=>paragraph('卫戍特质',g.desc)),
        paragraph(skill.name,skill.desc),
        ...u.talents.map(t=>paragraph(t.name,t.desc)),paragraph('职业特性',u.trait?.desc)].filter(([,s])=>s),
      gifts:unique(effects.filter(g=>g.effectKey==='SERVER_GAIN_EQUIP').map(g=>items[g.bbStr.chess]?.baseId))};
  }
  const chars=list('chess').filter(u=>u.visible&&!u.isGolden).sort((a,b)=>a.tier-b.tier||a.shopSortId-b.shopSortId);
  for (const u of chars) {
    const normal=form(u), gold=chess[u.goldenId];
    const damage={phys:'物理',arts:'法术',heal:'治疗',none:'辅助'}[u.dmgType];
    add('干员',u.charId,u.name,icons('operator-avatars',u.charId),u.bonds.map(id=>bonds[id].name).join(' · '),{
      tier:u.tier,number:u.identifier,elite:gold?.identifier,price:u.price,merge:u.upgradeNum,job:u.subProfessionName,
      slots:[u.equipSlotNum??2,gold?.equipSlotNum??2],damage,bonds:u.bonds,aliases:[u.appellation],normal,advanced:gold&&form(gold)
    });
  }
  for (const u of list('items').filter(i=>!i.isGolden)) {
    const up=items[u.goldenId];
    const tag=u.kind==='consume_on_equip'||u.duration===0?'消耗品':'装备';
    const effect=i=>({sections:[paragraph('效果',i.desc)]});
    add('装备',u.id,u.name,icons('equipment-icons',u.name),tag+' · '+(u.shopExcluded||u.hideInShop?'特殊获取':u.price+' 金'),{
      number:u.identifier,elite:up?.identifier,tier:u.tier,merge:u.mergeable?u.upgradeNum:undefined,
      upgradeId:up?.id,normal:effect(u),advanced:up&&effect(up),aliases:u.name==='变形同构体'?['转置球','转职球']:[],
      bonds:unique([u.giveBondId,u.requiresBondId]).filter(id=>bonds[id]),
      sections:[u.requiresBondId && paragraph('携带要求',bonds[u.requiresBondId]?.name),
        u.giveBondId && paragraph('搭配变形同构体',bonds[u.giveBondId]?.name)].filter(s=>s&&s[1])
    });
  }
  for (const b of list('bonds')) add('盟约',b.bondId,b.name,icons('covenant-icons',b.bondId),
    b.thresholds.length?b.thresholds.join(' / ')+' 人':'特殊条件',{thresholds:b.thresholds,core:b.isCore,hand:b.countMode==='BOARD_AND_DECK',sections:[paragraph('激活效果',b.desc)]});
  for (const b of list('bands')) add('策略',b.bandId,b.name,icons('strategy-icons',b.bandId,'webp'),b.effectName,
    {sections:[paragraph('策略效果',b.desc)]});
  const baseEnemy=(e)=>({stats:stats(e.stats),sections:[paragraph('档案',e.desc),
    ...e.abilities.map(a=>paragraph('能力',a.text))].filter(([,s])=>s)});
  for (const b of list('bosses')) {
    const e=enemies[b.enemyKey];
    add('首领',b.bossId,b.name,icons('enemy-icons',b.handbookId),b.hidden?'隐藏首领':'常规首领',
      {stats:stats(e.stats).filter(([k])=>k!=='生命'&&k!=='阻挡'),hp:b.bloodByMode,
        sections:[paragraph('档案',e.desc),...b.abilities.map(s=>paragraph('机制',s))].filter(([,s])=>s)});
  }
  const waves=list('waves').filter(w=>w.kind!=='training');
  for (const e of list('enemies')) {
    if(list('bosses').some(b=>b.enemyKey===e.key)) continue;
    const tag=e.isFlyEnemy?'飞行':e.applyWay==='MELEE'?'近战':'远程';
    const rounds=unique(waves.filter(w=>w.spawns.some(s=>s.key===e.key)).flatMap(w=>w.usedBy.map(t=>t.round))).sort((a,b)=>a-b);
    const rec=add('敌人',e.key,e.name,icons('enemy-icons',e.key),tag+' · '+(e.handbookIndex||'其他'),baseEnemy(e));
    if(rounds.length) rec.sections.unshift(['可能出现的回合',rounds.map(n=>'R'+n).join(' · ')]);
  }
  for(const m of list('stages').filter(m=>m.active)) {
    const no=m.id.split('_').at(-1), path='maps/tunlab/maps/'+no+'-initial';
    const terrain=require(resolve(root,'assets/'+path+'.json'));
    const cells=terrain.cells.filter(c=>c.row>=2&&c.row<=6&&c.col>=2&&c.col<=10&&c.buildable!=='NONE');
    add('地图',no,m.name,icons('maps/tunlab/maps',no+'-initial','webp'),cells.length+' 个可部署格',
      {tiles:cells.map(c=>[6-c.row,c.col-2])});
  }
  for(const c of read('choices').cards.tactic) add('机变',c.effectId,c.name,undefined,
    c.team?'含队友效果':'战术决策',{sections:[paragraph('效果',c.desc)]});
  for(const a of all) {
    const links={};
    if(a.type==='干员') {
      const bondLinks=all.filter(x=>x.type==='装备'&&x.bonds.some(id=>a.bonds.includes(id)));
      if(bondLinks.length) links['同盟约转职装备']=bondLinks.map(x=>x.id);
    }
    if(a.type==='装备') {
      const combo=/若与“([^”]+)”同时持有则组合为“([^”]+)”/.exec(items[a.id].desc);
      if(combo&&gearByName.has(combo[1])) links['组合为'+combo[2]]=[gearByName.get(combo[1])];
      if(items[a.id].canGiveBond) {
        const pairs=all.filter(x=>x.type==='装备'&&items[x.id].giveBondId&&bonds[items[x.id].giveBondId]);
        a.pairs=pairs.map(x=>[x.id,items[x.id].giveBondId]);
      }
      const src=all.filter(x=>x.normal?.gifts?.includes(a.id)||x.advanced?.gifts?.includes(a.id));
      if(src.length) links['获取来源']=src.map(x=>x.id);
    }
    if(a.type==='盟约') {
      links['关联干员']=all.filter(x=>x.type==='干员'&&x.bonds.includes(a.id)).map(x=>x.id);
      links['可搭配变形同构体的装备']=all.filter(x=>x.type==='装备'&&items[x.id].giveBondId===a.id).map(x=>x.id);
    }
    if(a.bonds?.length) links['关联盟约']=a.bonds;
    if(a.type==='机变'||a.type==='策略') {
      const ids=list('bonds').filter(b=>a.sections.some(([,s])=>s.includes('【'+b.name+'】'))).map(b=>b.bondId);
      if(ids.length) links['关联盟约']=ids;
    }
    if(Object.keys(links).length) a.links=links;
  }
  const ids=new Set(all.map(a=>a.id));
  assert.equal(ids.size,all.length);
  for(const a of all) {
    assert.ok(a.id&&a.name,a.id);
    for (const pair of a.pairs??[]) assert.ok(pair.every(id=>ids.has(id)));
    for (const form of [a.normal,a.advanced]) for(const [id] of form?.fits??[])assert.ok(ids.has(id));
    for(const k of [...Object.values(a.links??{}).flat(),...a.normal?.gifts??[],...a.advanced?.gifts??[]]) assert.ok(ids.has(k),k);
  }
  const file=resolve(root,'ui/hub/atlas-'+version+'.json');
  const out=JSON.stringify(all);
  if(process.argv.includes('--check')) assert.equal(fs.readFileSync(file,'utf8').trim()===out,true,version);
  else fs.writeFileSync(file,out+'\n');
  console.log(version,all.length,'records',Buffer.byteLength(out),'bytes');
}
