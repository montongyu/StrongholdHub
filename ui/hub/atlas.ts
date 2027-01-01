import { useEffect, useState } from 'preact/hooks';

export const categories=['干员','装备','盟约','策略','首领','敌人','地图','机变'] as const;
export type Category=typeof categories[number];
type Info={
  stats?: [string,string|number][];
  sections?: [string,string][];
  range?: number[][];
  gifts?:string[];
  fits?:[string,string][];
  sell?: number;
};
export type RecordItem=Info & {
  type:Category; id:string; name:string; icon?:string; tag:string; aliases?:string[];
  number?:number; elite?:number; tier?:number; merge?:number; price?:number; job?:string; damage?:string;
  bonds?:string[]; normal?:Info; advanced?:Info; links?:Record<string,string[]>;
  slots?:number[];upgradeId?:string;thresholds?:number[];core?:boolean;hand?:boolean;
  pairs?:[string,string][]; tiles?:number[][]; hp?:Record<string,number>;
};
export type Request={id:string;gold?:boolean};
export type Catalog=ReturnType<typeof buildIndex>;
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'').replaceAll('攻击速度','攻速').replaceAll('技能点','技力').replaceAll('售出','卖出');
export function buildIndex(rows:RecordItem[]) {
  const byId=new Map(rows.map(a=>[a.id,a]));
  const byIcon=new Map<string,RecordItem>();
  const lookup=new Map<string,string>();
  for(const a of rows){
    if(a.icon&&!byIcon.has(a.icon)) byIcon.set(a.icon,a);
    const search=[a.name,a.tag,a.job,a.damage,...a.aliases??[]];
    for(const form of [a,a.normal,a.advanced]){
      for(const [title,body] of form?.sections??[]) search.push(title,body);
      for(const id of form?.gifts??[]){
        const item=byId.get(id);
        if(item) search.push(item.name,...item.aliases??[]);
      }
    }
    for(const pair of a.pairs??[]) for(const id of pair) search.push(byId.get(id)?.name);
    if(a.type==='装备') for(const id of a.links?.['获取来源']??[]) search.push(byId.get(id)?.name);
    lookup.set(a.id,search.map(s=>s?fold(s):'').join('|'));
  }
  return {rows,byId,byIcon,lookup};
}
export function searchAtlas(db:Catalog,category:Category,text:string,tier:number,damage:string,allowed?:Set<number>){
  const words=text.trim().split(/\s+/).map(fold);
  const found=db.rows.filter(a=>a.type===category && (!tier||tier===a.tier) && (!damage||a.damage===damage) &&
    (!allowed||allowed.has(a.number!)) && words.every(w=>db.lookup.get(a.id)?.includes(w)));
  const rank=(a:RecordItem)=>[a.name,...a.aliases??[]].some(n=>n&&fold(n)===words[0])?0:fold(a.name).includes(words[0])?1:2;
  return text.trim()?found.sort((a,b)=>rank(a)-rank(b)):found;
}
const cache=new Map<string,Catalog>();
export function useAtlas(version:string,needed:boolean) {
  const [,refresh]=useState(0);
  const [failed,error]=useState('');
  useEffect(()=>{
    if(!needed||cache.has(version)) return;
    let active=true;
    const data=version==='V3_1'?import('./atlas-V3_1.json'):import('./atlas-V3_1_1.json');
    data.then(m=>{
      if(!cache.has(version)) cache.set(version,buildIndex(m.default as unknown as RecordItem[]));
      if(active) refresh(n=>n+1);
    }).catch(()=>{if(active) error(version);});
    return ()=>{active=false;};
  },[version,needed]);
  return {db:cache.get(version),error:failed===version};
}

// Resolve only local artwork. Never infer the target from a nearby card's text.
export function usePortraitDetails(open:(icon:string,elite:boolean)=>void) {
  useEffect(()=>{
    function inspect(event:MouseEvent|KeyboardEvent){
      const el=event.target;
      if(!(el instanceof Element)||el.closest('input,textarea,select,[contenteditable],.atlas-drawer,.atlas-page')) return;
      const holder=el.closest('.face,.portrait,.patrol-unit,button,[role="button"],.piece')??el;
      const imgs=holder.querySelectorAll('img');
      const img=holder.querySelector<HTMLImageElement>('img.incoming')??(el instanceof HTMLImageElement?el:imgs.length===1?imgs[0]:undefined);
      const path=img?.getAttribute('src')?.split('assets/')[1];
      if(!path||! /^(operator-avatars|equipment-icons|covenant-icons|enemy-icons|strategy-icons)\//.test(path))return;
      event.preventDefault();
      event.stopPropagation();
      open(decodeURIComponent(path),!!img?.closest('[data-elite="true"]'));
    }
    const key=(e:KeyboardEvent)=>{
      if((e.key==='F10'&&e.shiftKey||e.key==='ContextMenu')&&!e.repeat)inspect(e);
    };
    document.addEventListener('contextmenu',inspect,true);
    document.addEventListener('keydown',key,true);
    return ()=>{
      document.removeEventListener('contextmenu',inspect,true);
      document.removeEventListener('keydown',key,true);
    };
  },[open]);
}
