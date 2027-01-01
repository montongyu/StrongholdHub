import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Search, X, ArrowLeft, ArrowUpRight, BookOpen, Users, Package, Hexagon, Flag, Crown, Skull, Map, Sparkles } from 'lucide-preact';
import { categories, searchAtlas, type Request, type RecordItem, type Catalog, type Category } from './atlas';
import { Tier } from './tier';
import { KeepAction } from './quick-keep';
import { keepKey } from '../../src/hub/cycle';
import { plan } from '../../src/hub/market';
import type { Market } from '../../src/hub/market-catalog';
import type { CycleCatalog } from '../../src/hub/cycle-catalog';
import type { Position } from '../../src/hub/state';
import { browseRow } from './motion';
import './atlas.css';

const icons=[Users,Package,Hexagon,Flag,Crown,Skull,Map,Sparkles];
const asset=(path:string)=>'../../../assets/'+path.split('/').map(encodeURIComponent).join('/');
type Base={db?:Catalog;version:string;error:boolean;market?:Market|null;pool?:Market|null};
function Art({a}:{a:RecordItem}) {
  const Symbol=icons[categories.indexOf(a.type)]??BookOpen;
  return <span class="atlas-art" data-type={a.type}>
    {a.icon?<img src={asset(a.icon)} alt="" loading={a.type==='敌人'?'lazy':'eager'}/>:<Symbol/>}
    <Tier value={a.tier}/>
  </span>;
}
function Loading({error}:{error:boolean}) {
  return <p role="status" class="atlas-empty">{error?'离线资料打开失败，请检查文件是否完整':'正在打开图鉴…'}</p>;
}
export function AtlasPage({db,version,error,pool,open}:Base&{open:(id:string)=>void}) {
  const [category,pick]=useState<Category>('干员');
  const [query,search]=useState(''),[tier,select]=useState(0),[damage,filter]=useState('');
  const [limited,limit]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const grid=useRef<HTMLDivElement>(null);
  const cards=useMemo(()=>pool&&new Set(pool.cards.filter(c=>!c.substitute).map(c=>c.id)),[pool]);
  const allowed=limited&&cards?cards:undefined;
  const visible=useMemo(()=>db?searchAtlas(db,category,query,tier,damage,allowed):[],[db,category,query,tier,damage,allowed]);
  useLayoutEffect(()=>{grid.current?.scrollTo(0,0);},[category,query,tier,damage,allowed,version]);
  const reset=()=>{search('');select(0);filter('');limit(false);};
  const character=category==='干员';
  return <section class="atlas-page change-view">
    <div class="atlas-head">
      <h1>卫戍百科</h1>
      <span>{version==='V3_1'?'V3.1':'V3.1.1'}</span>
      <label>
        <Search/><input ref={input} type="search" value={query} aria-label="搜索当前分类"
          placeholder={character?'名字、盟约、技能或获得的道具':'搜索'+category+'名称或效果'}
          onInput={e=>search(e.currentTarget.value)}
          onKeyDown={e=>{
            if(e.isComposing)return;
            if(e.key==='Enter'&&visible.length)open(visible[0].id);
            if(e.key==='ArrowDown'){e.preventDefault();grid.current?.querySelector('button')?.focus();}
            if(e.key==='Escape'&&query){e.stopPropagation();search('');}
          }}/>
        {query&&<button aria-label="清空搜索" onClick={()=>{search('');input.current?.focus();}}><X/></button>}
      </label>
    </div>
    <div class="atlas-body">
      <nav aria-label="图鉴分类" class="atlas-nav" data-scroll-pane onKeyDown={browseRow}>
        {categories.map((type,i)=>{
          const Icon=icons[i];
          return <button key={type} aria-pressed={type===category} onClick={()=>{if(category!==type){reset();pick(type);}}}>
            <Icon/>{type}<span>{db?.rows.filter(a=>a.type===type).length}</span>
          </button>;
        })}
      </nav>
      <div class="atlas-results">
        <div class="atlas-bar">
          {character||category==='装备'?<div class="atlas-tiers" role="group" aria-label="筛选阶数" onKeyDown={browseRow}>
            {[0,1,2,3,4,5,6].map(n=><button aria-pressed={tier===n} aria-label={n?n+' 阶':'全部阶数'} key={n} onClick={()=>select(n===tier?0:n)}>
              {n?<Tier value={n}/>:'全部'}
            </button>)}
          </div>:<h2>{category}</h2>}
          {character&&<>
            <select aria-label="伤害类型" value={damage} onChange={e=>filter(e.currentTarget.value)}>
              <option value="">全部伤害</option>
              {Array.from(new Set(db?.rows.filter(a=>a.type==='干员'&&a.damage).map(a=>a.damage))).map(t=><option key={t} value={t}>{t}</option>)}
            </select>
            {cards&&<button class="atlas-limit" aria-pressed={!!allowed} onClick={()=>limit(!limited)}>本局牌库</button>}
          </>}
          <span role="status">{visible.length} 项</span>
        </div>
        {!db?<Loading error={error}/>:visible.length?<div class="atlas-grid" data-scroll-pane ref={grid}
          onKeyDown={e=>{
            if(!['ArrowDown','ArrowUp','ArrowRight','ArrowLeft'].includes(e.key))return;
            const children=Array.from(e.currentTarget.children) as HTMLElement[];
            const step=getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length;
            const idx=children.indexOf(e.target as HTMLElement)+({ArrowDown:step,ArrowUp:-step,ArrowLeft:-1,ArrowRight:1}[e.key]??0);
            e.preventDefault();
            if(idx<0&&e.key==='ArrowUp')input.current?.focus();
            else children[idx]?.focus();
          }}>
          {visible.map(a=><button key={a.id} class="atlas-card" data-id={a.id} onClick={()=>open(a.id)}>
            <Art a={a}/>
            <span><strong>{a.name}</strong><span>{a.tag}</span></span>
          </button>)}
        </div>:<div class="atlas-empty">未找到匹配的{category}<button onClick={reset}>清除筛选</button></div>}
      </div>
    </div>
  </section>;
}

function Range({cells}:{cells:number[][]}) {
  const row=Math.max(1,...cells.map(p=>Math.abs(p[0])));
  const min=Math.min(-1,...cells.map(p=>p[1])),max=Math.max(2,...cells.map(p=>p[1]));
  const width=max-min+1;
  return <div class="atlas-range" role="img" aria-label="基础攻击范围，面向右方" title="基础攻击范围 · 面向右方"
    style={{gridTemplateColumns:'repeat('+width+',1fr)'}}>
    {Array.from({length:width*(row*2+1)},(_,i)=>{
      const x=row-Math.floor(i/width),y=i%width+min;
      return <i key={i} class={x===0&&y===0?'origin':cells.some(([r,c])=>r===x&&c===y)?'hit':''}>{x===0&&y===0?'›':''}</i>;
    })}
  </div>;
}

type Details=Base&{
  request:Request;v?:Position|null;cycle?:CycleCatalog|null;close:()=>void;
  visit:(page:number,a:RecordItem)=>void;
};
export function AtlasDrawer({request,db,error,version,v,pool,market,cycle,close,visit}:Details) {
  const [stack,setStack]=useState<Request[]>([request]);
  const current=stack.at(-1)!;
  const a=db?.byId.get(current.id)??db?.byIcon.get(current.id);
  const dialog=useRef<HTMLDialogElement>(null);
  const pane=useRef<HTMLDivElement>(null);
  const back=()=>stack.length>1?setStack(stack.slice(0,-1)):close();
  const push=(id:string)=>setStack([...stack,{id}]);
  useLayoutEffect(()=>{
    const d=dialog.current!;
    d.showModal();
    return ()=>d.close();
  },[]);
  useLayoutEffect(()=>{pane.current?.scrollTo(0,0);},[current.id]);
  const advanced=!!(current.gold&&a?.advanced);
  const form=advanced?a?.advanced:a?.normal;
  const related=(title:string,ids:string[])=>ids.length>0&&<section class="atlas-links" key={title}>
    <h3>{title}</h3>
    <div>{ids.map(id=>{
      const other=db?.byId.get(id);
      return other&&<button key={id} data-id={id} onClick={()=>push(id)}><Art a={other}/>{other.name}</button>;
    })}</div>
  </section>;
  const op=a?.type==='干员', gear=a?.type==='装备';
  const card=op?pool?.cards.find(c=>c.id===a.number&&c.av===a.id&&c.name===a.name&&!c.substitute):undefined;
  const offer=card&&market&&v?plan(v,market,0,[],card.id):undefined;
  const canKeep=market&&cycle?.version===market.version&&cycle.mode===market.modeId;
  const product=canKeep&&(card&&!card.personal?keepKey('char',card.id)
    :gear&&cycle.gear.some(g=>g.id===a.number&&g.name===a.name)?keepKey('item',a.number!):undefined);
  const stats=[...form?.stats??a?.stats??[]];
  const hp=a?.hp?.[v?.modeId??''];
  if(hp)stats.unshift(['本局生命',hp]);
  else if(a?.hp) for(const [mode,label] of [['normal','普通'],['hard','困难'],['abyss','终极']]){
    const n=a.hp['mode_multi_'+mode];
    if(n)stats.push([label+'生命',n]);
  }
  const route=a?.type==='首领'||a?.type==='地图';
  const gearCount=gear&&v&&market?v.gear.filter(x=>x.c===a.number||x.c===a.elite).length:undefined;
  const wearers=gear&&v&&market?[...v.board,...v.bench].filter(u=>u.eqn.includes(a.name)):[];
  return <dialog class="atlas-drawer" ref={dialog} aria-labelledby="atlas-title"
    onCancel={e=>{e.preventDefault();back();}}
    onClick={e=>{if(e.target===dialog.current && e.clientX<dialog.current!.getBoundingClientRect().left)close();}}
    onKeyDown={e=>{if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();e.stopPropagation();back();}}}>
    <header>
      {stack.length>1&&<button aria-label="返回上一条" onClick={back}><ArrowLeft/></button>}
      <strong id="atlas-title">{a?.type??'卫戍百科'}详情</strong>
      <span>{version==='V3_1'?'V3.1':'V3.1.1'}</span>
      <button aria-label="关闭详情" onClick={close}><X/></button>
    </header>
    <div ref={pane} data-scroll-pane class="atlas-scroll">
      {!db?<Loading error={error}/>:!a?<p class="atlas-empty">该版本暂未收录此条目</p>:<>
        <div class="atlas-hero">
          <Art a={a}/><div><h2>{a.name}</h2><span>{[a.job,a.damage,...a.tag.split(' · ')].filter(Boolean).map(t=><b key={t}>{t}</b>)}</span></div>
        </div>
        {a.advanced&&<div class="atlas-switch" role="group" aria-label="形态" onKeyDown={browseRow}>
          {['普通',op?'精锐':'进阶'].map((label,i)=><button aria-pressed={advanced===!!i} key={label}
            onClick={()=>setStack([...stack.slice(0,-1),{...current,gold:!!i}])}>{label}</button>)}
        </div>}
        {a.tiles&&<div class="atlas-map" aria-label="高亮可部署格">
          <img src={asset(a.icon!)} alt=""/>
          {a.tiles.map(([row,col])=><i style={{gridRow:row+1,gridColumn:col+1}}/>)}
        </div>}
        {!!stats.length&&<section class="atlas-attributes">
          <dl>{stats.map(([k,n])=><div key={k}><dt>{k}</dt><dd>{typeof n==='number'?n.toLocaleString():n}</dd></div>)}</dl>
          {!!form?.range?.length&&<Range cells={form.range}/>}
        </section>}
        {(a.merge||form?.sell!=null)&&<div class="atlas-economy">
          {a.price!=null&&<span>买入 {a.price} 金</span>}
          {form?.sell!=null&&<span>卖出 {form.sell} 金</span>}
          {!!a.merge&&<span>{a.merge} {op?'张':'件'}合成</span>}
        </div>}
        {(offer||gearCount!=null||op&&pool)&&<section class="atlas-live">
          <h3>本局 · R{v?.round}</h3>
          {offer?<><div class="atlas-stock">
            <span>自己持有<b>{offer.target.mine}</b></span>
            {!offer.target.personal&&market?.multi&&<span>队友持有<b>{offer.complete?offer.target.others:'待同步'}</b></span>}
            <span>估计余量<b>{offer.complete?offer.left:'待同步'}</b></span>
            <span>单刷估计<b>{!offer.current.open?'未解锁':offer.current.one==null?'—':(offer.current.one*100).toFixed(2)+'%'}</b></span>
          </div></>:gearCount!=null?<p>装备栏 {gearCount} 件{wearers.length?' · 已携带 '+wearers.map(u=>u.n).join('、'):''}</p>:
            <p>{card?'待本机休整数据同步':'不在本局普通牌库'}</p>}
        </section>}
        {form?.gifts&&related('可获得',form.gifts)}
        {form?.fits&&<section class="atlas-links atlas-suggestions">
          <h3>配装参考</h3>
          <div>{form.fits.map(([id,why])=>{
            const item=db.byId.get(id)!;
            return <button key={id} data-id={id} onClick={()=>push(id)}><Art a={item}/>
              <span>{item.name}<span>{why}</span></span>
            </button>;
          })}</div>
        </section>}
        {[...form?.sections??[],...a.sections??[]].map(([title,body],i)=><section key={i} class="atlas-prose">
          <h3>{title}</h3><p>{body}</p>
        </section>)}
        {Object.entries(a.links??{}).map(([title,ids])=>related(title,ids))}
        {a.pairs&&<section class="atlas-pairs">
          <h3>搭配装备与额外盟约</h3>
          {a.pairs.map(([gearId,bondId])=><div key={gearId}>
            {[gearId,bondId].map(id=>{
              const item=db.byId.get(id)!;
              return <button data-id={id} onClick={()=>push(id)} key={id}><Art a={item}/>{item.name}</button>;
            })}
          </div>)}
        </section>}
      </>}
    </div>
    {a&&(op||product||route)&&<footer>
      {product&&<KeepAction key={version+product} version={version} product={product} name={a.name}/>}
      {op&&<button onClick={()=>visit(8,a)}>伤害计算</button>}
      {card&&market&&<button class="primary" onClick={()=>visit(9,a)}>商店规划<ArrowUpRight/></button>}
      {route&&<button class="primary" onClick={()=>visit(-1,a)}>查看 Boss 路线<ArrowUpRight/></button>}
    </footer>}
  </dialog>;
}
