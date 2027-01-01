import { useEffect, useMemo, useState } from 'preact/hooks';
import { Pause, Play, RotateCcw, X, LockKeyhole, ArrowRight, Check } from 'lucide-preact';
import type { Position } from '../../src/hub/state';
import { atTime, detect, evaluate, key, maps, mirror, rounds, solve, versions, type Side, type Track } from './patrol';
import { browseRow } from './motion';
import './patrol.css';

const arrows = ['↑','→','↓','←'];
const sec = (n:number) => n.toFixed(1) + ' 秒';
const direction = (side:Side,dn:number) => side==='right' && dn%2 ? 4-dn : dn;
const placement = (p:{x:number;y:number;dn:number}) => (7-p.x)+' 行 '+(p.y-1)+' 列 '+arrows[p.dn];
const paints = ['#ffad49','#50caff','#d4a1ff'];
type Result = ReturnType<typeof evaluate>[number];
type Point = Track['nodes'][number];

export type Pin = {track:Track; side:Side; name:string; manual:boolean};
export function BoardPath({ pin }:{pin:Pin}) {
  return <svg class="board-path" aria-label={pin.name+' · 路线示意'} role="img"
    viewBox="0 0 900 500" preserveAspectRatio="none">
    <Trace track={pin.track} x={p=>(mirror(pin.side,p.col)-1.5)*100} y={p=>(6.5-p.row)*100}/>
  </svg>;
}
function Trace({track,x,y,skipSpawn=false}:{skipSpawn?:boolean;track:Track;x:(p:Point)=>number;y:(p:Point)=>number}) {
  return <>
    {track.legs.map(({points:[a,b],phase},j)=>{
      const ax=x(a),ay=y(a),bx=x(b),by=y(b);
      const rot=Math.atan2(by-ay,bx-ax)*180/Math.PI;
      const len=Math.hypot(by-ay,bx-ax);
      // Separate outbound and return lines even when both use the same cells.
      return <g key={j} class="patrol-leg" data-leg={phase}
        transform={'translate('+ax+' '+ay+') rotate('+rot+') translate(0 '+(phase?6:0)+')'}>
        <line x2={len} stroke="#071520c9" stroke-width="11" stroke-linecap="round"/>
        <line x2={len} stroke={paints[phase]} stroke-width="7" stroke-linecap="round"
          stroke-dasharray={['7 8','none','12 12'][phase]} />
        <path transform={'translate('+len/2+' 1)'} d="M -10 -8 L 11 0 L -10 8 Z" stroke="#10243a" stroke-width="2" fill={paints[phase]} />
      </g>;
    })}
    {track.nodes.map((p,j)=>j===0 && skipSpawn ? null : <g key={j} class="patrol-node" transform={'translate('+x(p)+' '+y(p)+')'}>
      <circle r="23" fill="#152437" stroke={paints[j?1:0]} stroke-width="5" />
      <text fill="white" text-anchor="middle" y="10" font-size="30" font-weight="700">{j||'出'}</text>
    </g>)}
  </>;
}
function Chart({ map,tracks,side,wide,board,rows,selected,plan,pick,current }:{
  map:string; tracks:Track[]; side:Side; wide:boolean; board:Position['board']; rows:Result[];
  selected?:Result; plan:boolean; pick:(id:number)=>void; current?:Result['now'];
}) {
  const [running,play]=useState(false),[elapsed,seek]=useState(0),[speed,rate]=useState(1);
  const [cropX,cropY,w,h]=maps[map].crop;
  const cols=wide?17:9, left=wide||side==='left'?2:10;
  const x=(p:Point)=>(p.col-left+.5)*100, y=(p:Point)=>(6.5-p.row)*100;
  const visible=wide?tracks:[tracks[side==='right'?1:0]??tracks[0]];
  const duration=Math.max(...visible.map(t=>t.duration));
  useEffect(()=>{seek(s=>Math.min(s,duration));},[duration]);
  useEffect(()=>{
    if(!running) return;
    let last=performance.now(),id=0;
    function tick(t:number) {
      const delta=Math.max(0,t-last)*speed/1000;
      last=t;
      seek(s=>Math.min(duration,s+delta));
      id=requestAnimationFrame(tick);
    }
    id=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(id);
  },[running,speed,duration]);
  useEffect(()=>{if(elapsed>=duration) play(false);},[elapsed,duration]);
  return <>
    <div class="patrol-scroll" data-scroll-pane>
      <div class={'patrol-scene'+(wide?' wide':'')} style={{aspectRatio:cols+'/5'}}>
        <img class="patrol-land" alt="" src={'../../../assets/maps/tunlab/maps/'+map+'-boss.webp'}
          style={{width:w/cols*100+'%',height:h/5*100+'%',left:-(cropX+left-2)/cols*100+'%',top:-cropY/5*100+'%'}} />
        <svg viewBox={'0 0 '+cols*100+' 500'} class="patrol-art" aria-label="首领巡逻路径与干员基础攻击范围" role="img">
          <defs>
            <pattern id="patrol-grid" width="100" height="100" patternUnits="userSpaceOnUse">
              <rect width="100" height="100" stroke="#fff" stroke-opacity=".3" stroke-width="2" fill="none" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#patrol-grid)" />
          {current?.tiles.map(p=><rect key={key(p)} x={x(p)-49} y={y(p)-49} width="98" height="98"
            fill={current.hits.includes(key(p))?'#56ecae66':'#65ddff29'} stroke="#8de9ff99" stroke-width="2" />)}
          {visible.map((track,i)=><g key={i}>
            <Trace track={track} x={x} y={y} skipSpawn={visible.slice(i+1).some(next=>key(next.nodes[0])===key(track.nodes[0]))}/>
            {duration>0 && elapsed>0 && <g class="patrol-dot" transform={'translate('+x(atTime(track,elapsed))+' '+y(atTime(track,elapsed))+')'}>
              <circle r="21" fill="#fff4" stroke="white" stroke-width="3"/><circle r="11" fill="#ffe981" />
            </g>}
          </g>)}
        </svg>
        {board.map(u=>{
          const entry=rows.find(r=>r.u.id===u.id);
          const pos=selected?.u.id===u.id && current ? current : plan && entry ? entry.best : u;
          const col=mirror(side,pos.y);
          const dn=direction(side,pos.dn);
          return <button key={u.id} class="patrol-unit" data-unit={u.id} disabled={!entry}
            aria-label={u.n+' · '+placement(pos)} aria-pressed={selected?.u.id===u.id}
            title={u.n+' · '+placement(pos)} onClick={()=>pick(u.id)}
            style={{left:(col-left+.5)/cols*100+'%',top:(6.5-pos.x)/5*100+'%',width:65/cols+'%'}}>
            <img src={'../../../assets/operator-avatars/'+encodeURIComponent(u.av)+'.png'} alt=""
              onError={e=>{e.currentTarget.hidden=true;}} />
            <b>{arrows[dn]}</b>
          </button>;
        })}
      </div>
    </div>
    {duration>0 ? <div class="patrol-player">
      <button class="primary" aria-label={running?'暂停路线':'播放路线'} onClick={()=>{
        if(elapsed>=duration) seek(0);
        play(!running);
      }}>{running?<Pause/>:<Play/>}</button>
      <input type="range" style={{'--progress':elapsed/duration*100+'%'}} aria-label="路线进度" min={0} max={duration} step="0.01" value={elapsed}
        aria-valuetext={sec(elapsed)} onInput={e=>{play(false);seek(+e.currentTarget.value);}} />
      <time>{elapsed.toFixed(1)} / {sec(duration)}</time>
      <button class="patrol-rate" aria-label="路线倍速" onClick={()=>rate(speed===4?1:speed*2)}>{speed}×</button>
      <button aria-label="重置路线" onClick={()=>{play(false);seek(0);}}><RotateCcw/></button>
    </div> : <p class="patrol-static">关卡只给出了出生点，未配置循环巡逻。</p>}
  </>;
}

export function Patrol({ v,locks,close,onPin,initial }:{initial?:{boss?:string;map?:string};v?:Position|null;locks:number[];close:()=>void;onPin:(p:Pin)=>void}) {
  const auto=v?detect(v):undefined;
  const known=versions[v?.gameVersion??''];
  const edition=known??versions.V3_1_1;
  const mode=v?.modeId??'';
  const [demo,setDemo]=useState(!!initial?.boss && !edition.modes[mode]?.[initial.boss]);
  const [hideRoster,hide]=useState(false);
  const single=mode.startsWith('mode_single_') || auto?.solo;
  const dual=demo || !single;
  const choices=rounds(edition,demo || !edition.modes[mode]?'mode_multi_abyss':mode);
  const [chosen,choose]=useState(initial?.boss??''),[manualMap,switchMap]=useState(initial?.map??'');
  const [manualSide,setSide]=useState<Side>(),[full,setFull]=useState(false);
  const [uid,select]=useState<number>(),[preview,tryPlan]=useState(false),[angle,turn]=useState<number>();
  const map=manualMap||auto?.map||'';
  const boss=choices.find(b=>b.id===(chosen||auto?.boss));
  const side=dual?(manualSide??auto?.side??'left'):'left';
  const wide=full&&dual;
  const tracks=useMemo(()=>map && boss ? boss.routes.map(nodes=>solve(maps[map],nodes,boss.speed)) : [],
    [map,boss]);
  const valid=tracks.every((t):t is Track=>!!t);
  const track=tracks[side==='right'?1:0]??tracks[0];
  const analyze=!!map && (!auto?.map || map===auto.map);
  const rows=useMemo(()=>known && v && boss && track && analyze && !v.layoutPending
    ? evaluate(known,maps[map],boss,track,side,v.board,locks) : [],[v,known,map,analyze,boss,track,side,locks]);
  const selected=rows.find(e=>e.u.id===uid)??rows[0];
  const improvements=rows.filter(r=>r.best!==r.now);
  const plan=preview && improvements.length>0;
  const focus=(id?:number)=>{select(id);turn(undefined);hide(false);};
  const reset=()=>{focus();tryPlan(false);};
  const match=!!known && !!auto?.map && map===auto.map && !!edition.modes[mode] &&
    !demo && (!manualSide || manualSide===auto.side) && !!boss && [auto.boss,auto.normal,auto.hidden].includes(boss.id);
  const turns=selected && (plan ? [0,1,2,3].map(dn=>selected.examine({...selected.best,dn})) : selected.turns);
  const active=selected && turns[angle??(plan?selected.best:selected.now).dn];
  return <div class="patrol">
    <header class="line"><h2 id="heading">Boss 路线</h2>
      <span class="patrol-source">{match?'本局 · R'+boss?.round:'手动预览'}</span>
      <button aria-label="关闭路线" onClick={close}><X/></button>
    </header>
    <div class="patrol-choices">
      <select aria-label="路线地图" value={map} onChange={e=>{switchMap(e.currentTarget.value);reset();}}>
        <option value="" disabled>选择地图</option>
        {Object.keys(maps).map(id=><option key={id} value={id}>地图 {id.slice(1)}{id===auto?.map?' · 本局':''}</option>)}
      </select>
      <select aria-label="路线首领" value={boss?.id??''} onChange={e=>{choose(e.currentTarget.value);reset();}}>
        <option value="" disabled>选择首领</option>
        {choices.map(b=><option value={b.id} key={b.id}>
          {b.name.replace('假想敌：','')}{b.hidden?' · 隐藏':''}{!demo&&[auto?.normal,auto?.hidden,auto?.boss].includes(b.id)?' · 本局':''}
        </option>)}
      </select>
      {single && <button aria-pressed={demo} onClick={()=>{setDemo(!demo);setFull(!demo);setSide(undefined);reset();}}>双侧演示</button>}
      {dual && <div class="segments" role="group" aria-label="战场视角" onKeyDown={browseRow}>
        {(['left','right'] as const).map((s,i)=><button key={s} aria-pressed={!wide&&side===s}
          onClick={()=>{setSide(s);setFull(false);reset();}}>{i?'右侧':'左侧'}</button>)}
        <button aria-pressed={wide} onClick={()=>setFull(true)}>全场</button>
      </div>}
      {v && (chosen||manualMap||manualSide||demo) && <button class="patrol-reset" onClick={()=>{
        choose('');switchMap('');setSide(undefined);setDemo(false);setFull(false);reset();
      }}>跟随对局</button>}
    </div>
    <div class="patrol-shortcuts">
      {choices.filter(b=>!b.hidden && b.routes[0].length>1).map(b=>
        <button key={b.id} data-boss={b.id} aria-pressed={boss===b} onClick={()=>{choose(b.id);reset();}}>
          {b.name.replace('假想敌：','')}
        </button>)}
      {known && map && map===auto?.map && boss && track && valid && <button class="patrol-pin"
        onClick={()=>onPin({track,side,name:boss.name.replace('假想敌：',''),manual:!match||(!auto?.side&&dual)})}>
        在棋盘显示</button>}
      {analyze && known && !!v?.board.length && !v.layoutPending &&
        <button class="patrol-hide" aria-pressed={hideRoster} onClick={()=>hide(!hideRoster)}>
          {hideRoster?'显示阵容':'只看路线'}
        </button>}
      <span>{!known?'当前版图鉴':v?.gameVersion==='V3_1'?'旧版路线':''}
        {dual && (auto?.side && !demo && (!manualSide||manualSide===auto?.side) ? '  本局'+(auto.side==='left'?'左':'右')+'侧'+(auto.partner?' · 同组 '+auto.partner+'P':'') : '  分侧示意')}</span>
    </div>
    {!map||!boss||!valid||!track ? <p class="patrol-empty" role="status">
      {!map?'请选择战场地图':!boss?'请选择首领':'该地图的巡逻点无法连通'}
    </p> : <div class="patrol-body">
      <section class="patrol-stage">
        <Chart key={[map,boss.id,dual,side].join('/')} map={map} tracks={tracks} side={side} wide={wide}
          board={!hideRoster && known && analyze && !v?.layoutPending ? v?.board??[] : []}
          rows={rows} selected={selected} plan={plan} pick={focus} current={hideRoster?undefined:active}/>
        {track.duration>0 && <div class="patrol-key">
          {['进场','巡逻','返回'].map((s,i)=><span><i style={{borderColor:paints[i]}}/>{s}</span>)}
          <span>{boss.speed} 格/秒</span>
        </div>}
        <p class="patrol-note">{track.duration?'按首领战地形与基础移速推算进场和一圈巡逻，未计阻挡、停留或技能。':'实际移动与技能以对局为准。'}
          {wide && !hideRoster && rows.length>0 && ' 仅显示当前视角的阵容。'}{side==='right' && !hideRoster && rows.length>0 && ' 右侧战场已镜像，朝向按钮按己方棋盘。'}{dual && !auto?.side && !demo && v && ' 尚未确认分侧。'}</p>
      </section>
      <section class="patrol-analysis">
        <div class="line"><h3>攻击覆盖</h3>
          {!!improvements.length && <button class="patrol-apply" aria-pressed={plan} onClick={()=>{tryPlan(!plan);turn(undefined);hide(false);}}>
            {plan?<><Check/>看原阵</>:'试排 '+improvements.length+' 人'}
          </button>}
        </div>
        {selected && active ? <>
          <div class="patrol-roster" data-scroll-pane role="group" aria-label="查看干员" onKeyDown={browseRow}>
            {rows.map(r=><button key={r.u.id} title={r.u.n} aria-label={r.u.n} aria-pressed={r===selected} onClick={()=>focus(r.u.id)}>
              <img alt="" src={'../../../assets/operator-avatars/'+encodeURIComponent(r.u.av)+'.png'}/>
            </button>)}
          </div>
          <div class="patrol-name"><strong>{selected.u.n}</strong>{selected.fixed && <LockKeyhole/>}
            <span>{placement(active)}</span></div>
          <div class="patrol-turn" role="group" aria-label="试选朝向" onKeyDown={browseRow}>
            {turns.map((p,i)=><button key={i} aria-label={'试算朝'+['上','右','下','左'][i]} aria-pressed={active.dn===i}
              onClick={()=>{turn(i);hide(false);}}><b>{arrows[i]}</b>
              {track.duration?p.seconds.toFixed(1)+'s':p.reachable?'可及':'—'}</button>)}
          </div>
          {track.duration>0 ? <div class="patrol-metrics">
            <span>覆盖路线<b>{active.hits.length} 格</b></span>
            <span>在范围内<b>{sec(active.seconds)}</b></span>
            <span>普攻估算<b>{Math.round(active.output??0).toLocaleString()}</b></span>
            {selected.best!==selected.now && <span>试排预计增伤<b>+{Math.round((selected.best.output??0)-(selected.now.output??0)).toLocaleString()}</b></span>}
          </div> : <p>{active.reachable?'出生点在攻击范围内':'出生点在攻击范围外'}</p>}
          {selected.best!==selected.now && <div class="patrol-tip">
            <span>建议 <ArrowRight/> {placement(selected.best)}</span>
            {track.duration>0 && <b>+{sec(selected.best.seconds-selected.now.seconds)}</b>}
          </div>}
          <p class="patrol-note">行列与方向按己方棋盘。只算基础普攻，忽略技能、装备、增益和其他敌人。试排只改预览，保留锁定、精锐及装备干员。</p>
        </> : <p class="patrol-note">{map!==auto?.map?'切回本局地图后可分析站位。':'等待可计算基础攻击范围的在场干员。'}</p>}
      </section>
    </div>}
  </div>;
}
