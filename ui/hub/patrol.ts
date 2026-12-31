import type { Position } from '../../src/hub/state';
import { frozen } from '../../src/hub/layouts';
import { solveSmoothedWalk, bresenhamClear, type RoutePoint as Point } from '../shared/routes-solver';
import catalog from './patrol-data.json';

export type Boss = {
  id: string; name: string; round: number; hidden: boolean; speed: number;
  routes: Point[][]; def: number; res: number;
};
type Terrain = { initial: Record<string,string>; terrain: Record<string, [number,string]>; crop: number[] };
type Stats = { name: string; grid: number[][]; position: string; atk: number; interval: number; arts: boolean };
type Edition = {
  modes: Record<string,Record<string,string>>;
  levels: Record<string,Boss>;
  units: Record<number,Stats>;
};
export const { maps,versions } = catalog as unknown as {
  maps: Record<string,Terrain>; versions: Record<string,Edition>;
};
export type Unit = Position['board'][number];
export type Side = 'left'|'right';
export const key = (p: Point) => p.row + ',' + p.col;
export const mirror = (side: Side, col: number) => side === 'right' ? 20-col : col;
export const rounds = (edition: Edition, mode: string) =>
  Object.values(edition.modes[mode] ?? {}).map(level => edition.levels[level]);
export function detect(v: Position) {
  const map = /^act3autochess_(m\d\d)$/.exec(v.mapId ?? '')?.[1];
  const seat = v.viewingSeat || v.mySeat;
  const { current,normal,hidden } = v.encounter ?? {};
  const group = seat && current?.groups.find(g=>g.includes(seat));
  const side: Side | undefined = v.modeId?.startsWith('mode_single_') ? 'left'
    : group && group.length<=2 ? group[0] === seat ? 'left' : 'right' : undefined;
  return {map: map && maps[map] ? map : undefined, side,
    boss: current?.id ?? (v.round===15 ? hidden : normal), normal, hidden,
    solo: !!group && group.length===1,
    partner: group ? group.find(n=>n!==seat) : undefined};
}

type Leg = { points: Point[]; start: number; end: number; phase: number };
export type Track = { nodes: Point[]; legs: Leg[]; duration: number; cells: Map<string,number> };
const lerp = (a:Point,b:Point,t:number) => ({row:a.row+(b.row-a.row)*t,col:a.col+(b.col-a.col)*t});

// Divide a straight leg at every cell boundary, including diagonal traversals.
function accumulate(cells: Map<string,number>, a: Point, b: Point, time: number) {
  const cuts = new Set([0,1]);
  for (const span of [Math.abs(b.col-a.col),Math.abs(b.row-a.row)]) {
    for(let offset=.5;offset<span;offset++) cuts.add(offset/span);
  }
  const bounds = [...cuts].sort((a,b)=>a-b);
  for(let i=1;i<bounds.length;i++) {
    const from=bounds[i-1],to=bounds[i];
    const p=lerp(a,b,(from+to)/2);
    const k=Math.round(p.row)+','+Math.round(p.col);
    cells.set(k,(cells.get(k)??0)+(to-from)*time);
  }
}
export function solve(map: Terrain, nodes: Point[], speed: number): Track | null {
  const walkable = new Set<string>(), unblocked = new Set<string>(), water = new Set<string>();
  for(const [id,[flag]] of Object.entries(map.terrain)) {
    if(flag) walkable.add(id);
    if(flag>=2) unblocked.add(id);
    if(flag===3) water.add(id);
  }
  if (!nodes.length || !nodes.every(p=>walkable.has(key(p)))) return null;
  const track: Track = {nodes,legs:[],duration:0,cells:new Map()};
  if(nodes.length===1) return track;
  if(!(speed>0)) return null;
  for(let i=0;i<nodes.length;i++) {
    const a=nodes[i], b=nodes[i+1]??nodes[1];
    const path=solveSmoothedWalk(walkable,a,b,unblocked,water);
    if(!path.length || key(path.at(-1)!)!==key(b)) return null;
    for(let j=1;j<path.length;j++) {
      const from=path[j-1],to=path[j];
      if(!bresenhamClear(from,to,(row,col)=>walkable.has(row+','+col))) return null;
      const length=Math.hypot(to.row-from.row,to.col-from.col);
      const start=track.duration;
      track.duration+=length/speed;
      accumulate(track.cells,from,to,length/speed);
      track.legs.push({points:[from,to],start,end:track.duration,phase:i===0?0:i===nodes.length-1?2:1});
    }
  }
  return track;
}
export function atTime(track:Track,time:number) {
  const t=Math.min(track.duration,Math.max(0,time));
  const leg=track.legs.find(l=>l.end>=t);
  return leg ? lerp(leg.points[0],leg.points[1],(t-leg.start)/(leg.end-leg.start)) : track.nodes[0];
}
export function range(stats:Stats,side:Side,x:number,y:number,dn:number) {
  return stats.grid.map(([row,col])=>{
    const [dr,dc]=[[col,-row],[row,col],[-col,row],[-row,-col]][dn];
    return {row:x+dr,col:mirror(side,y+dc)};
  }).filter(p=>p.row>=2 && p.row<=6 && p.col>=2 && p.col<=18);
}
export type Place = {x:number;y:number;dn:number};
function measure(stats:Stats,side:Side,track:Track,boss:Boss,pos:Place) {
  const tiles=range(stats,side,pos.x,pos.y,pos.dn);
  const ids=new Set(tiles.map(key));
  const hits=[...track.cells.keys()].filter(k=>ids.has(k));
  const seconds=hits.reduce((n,k)=>n+track.cells.get(k)!,0);
  const reachable=ids.has(key(track.nodes[0]));
  const dps=Math.max(stats.atk*.05,stats.arts ? stats.atk*(1-boss.res/100) : stats.atk-boss.def)/stats.interval;
  return {...pos,tiles,hits,seconds,reachable,output:track.duration ? seconds*dps : null};
}
export function evaluate(edition:Edition,map:Terrain,boss:Boss,track:Track,side:Side,board:Unit[],locks:number[]) {
  const score=(s:ReturnType<typeof measure>)=>track.duration?s.seconds:Number(s.reachable);
  const entries=board.flatMap(u=>{
    const st=edition.units[u.c];
    if(!st || u.n!==st.name || u.standInFor || ![0,1,2,3].includes(u.dn)) return [];
    const examine=(p:Place)=>measure(st,side,track,boss,p);
    const now=examine(u);
    const turns=[0,1,2,3].map(dn=>examine({x:u.x,y:u.y,dn}));
    return [{u,now,turns,st,examine,fixed:frozen(u,locks),best:now}];
  });
  const occupied=new Set(board.map(u=>u.x+','+u.y));
  const gain=(e:typeof entries[number])=>score(e.best)-score(e.now);
  // Greedy, collision-free placement, reserving all existing and already proposed squares.
  for(const e of [...entries].sort((a,b)=>a.u.id-b.u.id)) {
    if(e.fixed) continue;
    const consider=(p:typeof e.now)=>{
      if(score(p)>score(e.best)+1e-6) e.best=p;
    };
    e.turns.forEach(consider);
    for(let x=2;x<=5;x++) for(let y=2;y<=9;y++) {
      const kind=map.terrain[x+','+mirror(side,y)]?.[1];
      const allowed=(tile:string)=>tile==='ALL' || tile===e.st.position;
      if(occupied.has(x+','+y) || !allowed(kind) || !allowed(map.initial[x+','+y])) continue;
      for(let dn=0;dn<4;dn++) consider(e.examine({x,y,dn}));
    }
    occupied.add(e.best.x+','+e.best.y);
  }
  return entries.sort((a,b)=>gain(b)-gain(a)||score(b.now)-score(a.now));
}
