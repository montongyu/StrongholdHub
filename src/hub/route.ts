import type { Position } from './state';
import type { Market } from './market-catalog';
import type { CycleCatalog } from './cycle-catalog';
import { blocked } from './market';

export type RouteInput = { reserve: number; locks: number[]; keep: number[]; target: number; bond: string };

// No execution path. Stop the projection at the first merge or unknown effect.
export function routes(v: Position, m: Market, rules: CycleCatalog | null | undefined, input: RouteInput) {
  if (blocked(v,m) || v.pendingCommand || !Number.isInteger(input.reserve) || input.reserve < 0) return [];
  const normal = [...v.board,...v.bench];
  const funds = v.gold! - input.reserve;
  const room = m.benchSize - v.bench.length;
  const offers = v.shop.flatMap(cell => {
    const card = m.cards.find(c=>c.id===cell.chess);
    if (!card || card.substitute || cell.kind!=='char' || cell.standInFor || !Number.isInteger(cell.p) || cell.p<0) return [];
    const owned = normal.filter(u=>u.c===card.id).length;
    const goal = input.target===card.id;
    const ally = !!input.bond && card.traits.includes(input.bond);
    const merge = owned+1 === card.merge;
    if (!goal && !ally && !owned) return [];
    return [{cell,card,owned,goal,ally,merge}];
  });
  const sales = v.bench.flatMap(u=>{
    const card = m.cards.find(c=>c.id===u.c);
    const rule = rules?.rules[u.c];
    if (!card || card.personal || card.substitute || u.standInFor || u.star==='b' || u.eq.length ||
        input.locks.includes(u.id) || input.keep.includes(u.c) || input.target===u.c ||
        card.traits.includes(input.bond) || normal.filter(x=>x.n===u.n).length>1 ||
        !rules || rules.mode!==m.modeId || rules.version!==m.version || !rule || rule.unknown ||
        rule.sell==null || !Number.isInteger(rule.sell) || rule.sell<=0) return [];
    return [{id:u.id,name:u.n,slot:u.slot+1,value:rule.sell}];
  }).sort((a,b)=>a.value-b.value);
  const options = [];
  // All subsets of the visible shelf (at most six cards), budgeted cumulatively.
  if (offers.length>6) return [];
  for (let mask=1; mask < 1<<offers.length; mask++) {
    const list=offers.filter((_,i)=>mask & (1<<i)).sort((a,b)=>Number(a.merge)-Number(b.merge) ||
      Number(b.goal)-Number(a.goal) || a.cell.p-b.cell.p);
    const counts=new Map<number,number>();
    const buys: {i:number;name:string;price:number;reason:string;merge:boolean}[]=[];
    let cost=0, score=0;
    for(const {card,cell,goal,ally,owned} of list) {
      const n=(counts.get(card.id)??owned)+1;
      if(n>card.merge) break;
      counts.set(card.id,n);
      const merge=n===card.merge;
      const reason=merge ? card.merge+' 张合成' : n>1 ? '凑对子' : goal ? '找牌目标' : input.bond;
      buys.push({i:cell.i,name:card.name,price:cell.p,reason,merge});
      cost+=cell.p;
      score+=(goal?10:0)+(ally?4:0)+(merge?8:n>1?3:0);
      if(merge) break;
    }
    if(buys.length!==list.length) continue;
    const need=Math.max(0,cost-funds);
    const sale=need || room<buys.length ? sales.find(s=>s.value>=need && !buys.some(b=>b.name===s.name)) : undefined;
    if ((need && !sale) || room+Number(!!sale)<buys.length) continue;
    const balance=v.gold!+(sale?.value??0)-cost;
    options.push({buys,sale,balance,score,merge:buys.some(b=>b.merge)});
  }
  const ranked=options.sort((a,b)=>b.score-a.score || b.balance-a.balance);
  const safe=ranked.filter(r=>!r.sale && !r.merge);
  const best=safe[0], light=safe.filter(r=>r.buys.length===1)[0];
  return [
    {label:'优先目标',route:best},
    {label:'少花金币',route:light===best?undefined:light},
    {label:'合成前核对',route:ranked.find(r=>r.merge&&!r.sale)},
    {label:'卖出补位试算',route:ranked.find(r=>r.sale)},
  ].flatMap(({label,route})=>route?[{label,...route}]:[]);
}
