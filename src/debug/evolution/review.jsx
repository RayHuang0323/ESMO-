import {useCameraStore} from '../../battle/cameraStore.js';
import {arenaView} from '../../battle/moba/evolution/practiceArena.js';
import React,{useState,useEffect,useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import Runtime from '../../battle/moba/render/MobaRuntimeView3D.jsx';
import {heroById} from '../../data/heroDatabase.js';
import {VERSION} from './encounter.js';
import Effects from './Effects.jsx';
import '../mobaMechanicsReview.css';
import './review.css';

import * as detailView from './depthView.js';
import {practiceTrack} from '../../battle/moba/presentation/mechanics/mechanicTrack.js';
import {createPractice} from '../../battle/moba/evolution/practice.js';
import {validateTrack,structureMask,linkStructureHistory} from '../../battle/moba/evolution/track.js';
import {CORE,PRODUCT} from '../../battle/moba/evolution/continuum.js';
import {finalNotes,Squad,FieldGuide,Status,book,routeNotes,fieldNotes} from './Squad.jsx';
import {DEPTH} from './depth.js';
const params=new URLSearchParams(location.search);
import {V16} from '../../battle/moba/evolution/policies.js';
import {hasField,hasRoutes} from '../../battle/moba/evolution/creative.js';
const product=(hasRoutes(params.get('practice'))||params.get('practice')===PRODUCT);
const match=product?'307a':params.get('match');
const modern=/^(307|353)[ab]$/.test(match);
const advanced=modern||['197a','197b','241a','241b'].includes(match);
const suffix='?hcMsaa=0&hcPost=0'+(advanced?'&match='+match:'');
const basic=[
 ['b1','龍裔戰士','熔鱗換勢','兩拍承傷蓄鱗，展開後普攻延伸、龍爪變窄。控制可提前打斷。','breath'],
 ['b2','鏡像刺客','第二道足跡','三點行跡分兩拍掃過。離開路徑可避開，護衛或免控可碎鏡。','snare'],
 ['b5','血脈共鳴','凝脈轉注','對英雄造成有效傷害後蓄血，優先轉給十格內低血隊友，重傷會削弱轉注。','transfuse']
];
const labels={...detailView.names,scale:'蓄鱗',unfold:'展鱗',breath:'龍息姿態命中',fold:'收鱗',trace:'留痕',snare:'束足',evade:'未觸及',shatter:'破鏡',transfuse:'轉注',bank:'蓄血',fade:'蓄勢消退',interrupt:'中斷',reset:'陣亡重置'};
const url=import.meta.env.BASE_URL;
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
function variantName(event){
  if(event.kind==='invoke')return heroById(event.skill.split(':')[0])?.Q;
  if(event.kind==='possess')return event.stance==='bow'?'遺響穿線':'遺響突襲';
  return labels[event.kind];
}
function session(raw,live){
  if(!live)return raw;
  const {engine,run}=createPractice(raw,modern?CORE:advanced?DEPTH:VERSION);
  function capture(){
    const s=engine.snapshot();
    if(!modern)return s;
    return {ts:s.ts,fx:structuredClone(s.fx),evolution:run.snapshot(),reviewBlockers:structureMask(Object.fromEntries(Object.entries(s.towers).map(([id,v])=>[id,v.hp]))),
      players:s.players.map(({id,role,side,pos,hp,mhp,dead,state,mlv,lv,statusEffects})=>
        ({id,role,side,pos:{...pos},hp,mhp,dead,state,mlv,lv,statusEffects:structuredClone(statusEffects)}))};
  }
  const frames=[capture()];
  return {frames,roster:raw.roster,events:run.events,casts:run.casts,advance(){
    if(engine.over)return false;
    run.step();
    if(modern)frames.push(capture());else frames[0]=capture();
    return true;
  }};
}
export function Player({data,base,mode,onResult,start}){
  const [history,review]=useState(false);
  const [fast,skip]=useState(false);
  const [broken,fail]=useState(false);
  function advance(){
    try{
      if(data.advance())return true;
      if(data.result)onResult?.(data);
    }catch{fail(true);}
    return false;
  }
  const live=mode==='setup'&&!history;
  const choices=useMemo(()=>advanced?(modern?book:detailView.choices).map((row,i)=>{
    const seat=Object.keys(data.roster).find(key=>data.roster[key].heroId===(modern?row[0]:detailView.ids[i]));
    return [seat,...row.slice(1)];
  }).filter(row=>row[0]):basic,[data]);
  const [n,select]=useState(()=>Math.max(0,choices.findIndex(([seat])=>data.roster[seat].heroId===(start?.hero??params.get('seatHero')))));
  const [id,name,title,detail,kind]=choices[n];
  const jumps=useMemo(()=>data.events.filter(e=>advanced?(detailView.times[e.kind]||['trace','transfuse','shatter','snare','unfold'].includes(e.kind)):['breath','snare','shatter','transfuse','evade'].includes(e.kind)&&(e.kind!=='breath'||e.basic&&e.extended)),[data,history]);
  const requested=params.has('at')?Number(params.get('at')):NaN;
  const [t,setTime]=useState(live||product?(start?.at??0):Number.isFinite(requested)?Math.max(0,Math.min(requested,data.frames.at(-1).ts)):((advanced?(jumps.find(e=>e.id===id&&e.kind===kind)??jumps.find(e=>e.id===id)):jumps[0])?.t??0)+.2);
  const [play,playing]=useState(live||!!start&&!start.paused);
  const [old,original]=useState(false);
  const map=useCameraStore(c=>c.fullMap);
  const names=useCameraStore(c=>c.names);
  const camMode=useCameraStore(c=>c.mode);
  const close=useCameraStore(c=>c.mode==='heroFocus'&&c.focusZoom>10);
  const camera=()=>useCameraStore.getState();
  const trackHero=(seat,near)=>camera().pinHero(seat,near?19:6.2);
  useEffect(()=>{
    trackHero(id,!advanced);
    return ()=>camera().backToDirector();
  },[]);
  const clean=modern&&params.get('clean')==='1';
  const [klassic,legacy]=useState(modern&&!clean);
  const [art,show]=useState(true);
  const [speed,rate]=useState(1);
  const remainder=React.useRef(0);
  const track=old?base:data;
  const max=track.frames.at(-1).ts;
  const source=useMemo(()=>({getState(){return this.state;},getCameraEvents:()=>[]}),[]);
  useEffect(()=>{
    if(!play||broken)return;
    if(fast&&live){
      const id=setInterval(()=>{
        const until=performance.now()+22;
        do{if(!advance()){playing(false);skip(false);return;}}while(performance.now()<until);
        setTime(data.frames.at(-1).ts);
      },32);
      return ()=>clearInterval(id);
    }
    let prev=performance.now(),acc=remainder.current;
    const timer=setInterval(()=>{
      const now=performance.now(),dt=Math.min(.25,(now-prev)/1000)*speed;prev=now;
      if(live){
        acc+=dt;
        while(acc>=.5){if(!advance()){playing(false);break;}acc-=.5;}
        remainder.current=acc;
        // Buffer one observed interval. Neither the renderer nor a seek advances the engine.
        const latest=data.frames.at(-1).ts;
        const display=Math.max(0,latest-.5+acc);
        setTime(v=>Math.min(latest,Math.max(v,display)));
      }else setTime(v=>Math.min(max,v+dt));
    },40);
    return ()=>clearInterval(timer);
  },[data,live,play,speed,fast,broken,live?0:max]);
  useEffect(()=>{if(!live&&t>=max)playing(false);},[t,max,live]);
  const index=Math.min(track.frames.length-1,Math.floor(t*2));
  const f=track.frames[index]??track.frames.at(-1);
  // Interpolate positions toward the next frame without disclosing its hazards early.
  const next=track.frames[index+1]??f;
  const prev=hasField(track.policy)?arenaView(track,detailView.projectCasts(f,track.events)):f;
  const view=hasField(track.policy)?arenaView(track,detailView.projectCasts(next,track.events)):next;
  const snapshot=view.combatStates===f.combatStates?view:{...view,combatStates:f.combatStates};
  const creative=hasRoutes(track.policy);
  const notes=hasField(track.policy)?fieldNotes:routeNotes;
  const note=track.policy===V16&&finalNotes[track.roster[id].heroId]||creative&&notes[track.roster[id].heroId];
  source.state={air:creative?f.evolution?.actors:null,reviewBlockers:f.reviewBlockers,prev,snapshot,subTRef:{current:t*2-index}};
  const special=f.evolution?.special[id];
  const recent=track.events.filter(e=>e.t<=t&&e.id===id);
  const last=recent.at(-1);
  const pulled=last?.kind==='unlink'&&recent.at(-2)?.kind==='interpose'&&recent.at(-2).t===last.t;
  const who=seat=>heroById(track.roster[seat]?.heroId)?.zh??seat;
  const response=track.events.findLast(e=>e.t<=t&&t-e.t<1.5&&
    ((e.kind==='counter'&&e.id===last?.target)||(e.kind==='reserve'&&e.target===id)));
  const status=recent.findLast(e=>!['breath'].includes(e.kind));
  const actor=f.evolution?.actors[id];
  const hp=f.players.find(p=>p.id===id)?.hp;
  const magazine=recent.findLast(e=>['volley','loaded','reset'].includes(e.kind));
  const expanded=actor?actor.until>t:recent.findLast(e=>['unfold','fold','interrupt','reset'].includes(e.kind))?.kind==='unfold';
  const mirror=recent.findLast(e=>['trace','chip','breakClone','snare','shatter','evade','dissolve','reset'].includes(e.kind));
  const meter=actor&&name==='血脈共鳴'?actor.charge/(f.players.find(p=>p.id===id).mhp*.1):status?.kind==='scale'?status.amount/2:status?.kind==='bank'?status.amount/(f.players.find(p=>p.id===id).mhp*.1):
    status?.kind==='unfold'?Math.max(0,(status.until-t)/(status.until-status.t)):null;
  source.getCueTime=()=>t;
  source.originalCues=klassic;
  source.hideReviewLabels=clean;
  const mechanics=practiceTrack(track);
  source.practice={track:mechanics,seat:id,art};
  source.seat=id;
  source.motionCues=reduced.matches?[]:mechanics.active(t).filter(c=>c.event.kind==='launch'||art&&c.event.id===id).map(c=>({event:c.event,progress:c.progress(t)}));
  source.actor=track.roster[id].heroId;
  const go=v=>{playing(false);setTime(Math.min(max,Math.max(0,v)));};
  const options=jumps.filter(e=>e.id===id);
  if(modern&&!options.length&&!live){
    for(const c of data.casts??[])if(c.id===id)options.push({t:c.t,slot:c.slot});
  }
  const cast=modern&&track.casts?.findLast(c=>c.t<=t&&c.id===id);
  const lastSlot=cast&&recent.findLast(r=>r.t===cast.t&&
    (r.kind==='invoke'||r.kind==='possess'||r.kind==='form'+cast.slot));
  const slotName=lastSlot?variantName(lastSlot):cast&&heroById(source.actor)?.[cast.slot];
  // Bind the caption to this exact engine FX id, never to a player's latest stance.
  source.variantLabel=modern&&!old?fx=>{
    const raw=f.fx?.find(x=>x.id===fx.id)??source.state.snapshot.fx?.find(x=>x.id===fx.id);
    if(!raw||raw.at>t)return null;
    const slot=fx.skillId.split(':')[1];
    const event=track.events.findLast(r=>r.t===raw.at&&r.id===fx.sourceId&&
      (r.kind==='form'+slot||(slot==='Q'&&r.kind==='invoke')||(slot==='E'&&r.kind==='possess')));
    return event?slot+' · '+variantName(event):null;
  }:null;
  return <>
    <nav>{choices.map(([key,h,k],i)=><button key={key} aria-pressed={n===i} onClick={()=>{
      select(i);trackHero(key,close);if(!live){
        const rows=jumps.filter(r=>r.id===key);
        const e=(choices[i][1]==='天空騎士'&&rows.find(r=>r.kind==='launch'&&rows.some(x=>x.kind==='glide'&&x.t===r.t+.5)))
          ||rows.find(r=>r.kind===choices[i][4])||rows[0];
        if(e)go(e.t+(e.kind==='launch' ? .7 : .2));
      }
    }}>{h}<small>{creative&&notes[track.roster[key].heroId]?.[0]||k}</small></button>)}</nav>
    <div className="stage">
      <div className="mechanics-map"><Runtime quality="high" source={source} lockHeroId={id} roster={track.roster} heroNameplates={!clean} reviewOverlay={Effects} compactLabels/></div>
      <aside><small>{old?'原規則':live?'即時 AI 對戰':'候選戰局回看'} ／ {t.toFixed(1)} 秒</small>
        <h2>{name}</h2><b>{note?.[0]??title}</b><p>{note?note[1]:(hasRoutes(track.policy)||track.policy===PRODUCT)&&name==='魂魄使者'?'靠近殘魂，等 E 就緒後十秒內借姿出擊一次。死亡清除。':detail}</p>
        <small>生命 {Math.round(hp*100)}% {meter!==null&&' ／ '+(actor&&name==='血脈共鳴'?'儲血':labels[status.kind])}</small>
        {meter!==null&&<meter aria-label={actor&&name==='血脈共鳴'?'儲血':labels[status.kind]} min={0} max={1} value={meter}/>}
        {advanced&&!old&&name==='龍裔戰士'&&<small>{expanded?'龍息｜穿鱗矢 · 退翼盾 · 落焰'+(modern?' · 覆翼群護':''):'鱗甲｜橫掃 · 硬化 · 吐息'}</small>}
        {advanced&&!old&&name==='末日槍神'&&<small>彈匣 {actor?.rounds??magazine?.rounds??6} ／ 6</small>}
        {actor?.field?.wolf?.intent&&<small>獵狼已伏身，離開撲擊落點可避開。</small>}
        {actor?.field?.wolf&&<small>獵狼耐久 {actor.field.wolf.hp} ／ 剩餘 {actor.field.wolf.left} 擊</small>}
        {actor?.field?.wind&&<small>風步 {actor.field.wind.stacks} ／ 2</small>}
        {actor?.field?.net&&<small>{actor.field.net.anchor?'已繫錨':'等待友軍進網'}</small>}
        {actor?.field?.mirror&&<small>{actor.field.mirror.blade?'鏡刃':'折鏡'}剩餘 {(actor.field.mirror.until-t).toFixed(1)} 秒</small>}
        {status?.kind==='invoke'&&status.seal&&t-status.t<2&&<small>{status.remote?'印心穿射':status.seal==='W'?'本體穿射':'近身扇擊'} · {who(status.via)} 留印</small>}
        {actor?.cell&&<small>回收窗口 · {Math.max(0,actor.cell.until-t).toFixed(1)} 秒</small>}
        {actor?.flight?.until&&<small>飛往 {who(actor.flight.id)} · {Math.max(0,actor.flight.until-t).toFixed(1)} 秒</small>}
        {advanced&&name==='鏡像刺客'&&mirror?.hp!=null&&<small>鏡衛耐久 {mirror.hp}</small>}
        {advanced&&!old&&!modern&&name==='靈魂共鳴'&&!live&&!options.some(e=>e.kind==='relay')&&<small>本局未轉盾，請切換 241a。</small>}
        {modern&&<Status player={f.players.find(p=>p.id===id)} who={who} previous={product?track.frames[index-1]?.players.find(p=>p.id===id):null}/>}
        {modern&&special&&<small>{labels[special.kind]} · {Math.max(0,special.until-t).toFixed(1)} 秒
          {special.readyAt>t&&' ／ 冷卻中 '+Math.ceil(special.readyAt-t)+' 秒'}
          {special.skill&&' ／ '+heroById(special.skill.split(':')[0])?.Q}
          {special.stance&& (special.stance==='bow'?' ／ 穿線':' ／ 突襲')}</small>}
        {cast&&<small>近期施法　{cast.t} 秒 ／ {cast.slot} {slotName}</small>}
        <div className="signal">{old?'原規則無此循環':last?last.t+' 秒 · '+(pulled?'牽引護援後斷開':labels[last.kind])+(last.target?' → '+who(last.target):'')+(last.amount?' · '+Math.round(last.amount):''):'等待觸發'}
          {last?.skill&&<small>轉印招式 · {heroById(last.skill.split(':')[0])?.Q}</small>}
          {last?.step&&<small>第 {last.step} 次折躍</small>}
          {last?.kind==='clot'&&<small>消耗 {Math.round(last.spent)} · 剩餘 {Math.round(last.remaining)}</small>}
          {last?.cut>0&&<small>重傷減療 {Math.round(last.cut*100)}%</small>}
          {response&&<small>{who(response.id)} · {response.kind==='reserve'?'保留護盾':'護盾反制'}</small>}
        </div>
        {!live&&<><small>候選關鍵時刻</small><div className="moments">{!options.length&&<p>目前沒有觸發紀錄</p>}{options.map((e,i)=><button key={i} disabled={old} aria-pressed={t>=e.t&&t<e.t+1} onClick={()=>{trackHero(id,close);go(e.t+.2);}}>{e.t}　{e.slot?heroById(source.actor)?.[e.slot]:labels[e.kind]}</button>)}</div></>}
      {modern&&<FieldGuide hero={source.actor}/>}
      </aside>
    </div>
    <div className="mechanics-controls">
      {broken&&<strong role="alert">戰局中斷，沒有產生結算。</strong>}
      {product&&live&&!broken&&<button onClick={()=>{skip(!fast);playing(true);}}>{fast?'恢復正常速度':'快速推進至終局'}</button>}
      <button onClick={()=>{if(!live&&t>=max)setTime(0);playing(!play);}}>{play?'暫停':'播放'}</button>
      <button onClick={()=>rate(speed===1?4:speed===4?16:1)}>{speed}×</button>
      {modern&&mode==='setup'&&<button disabled={max===0} onClick={()=>{
        playing(false);review(!history);setTime(history?max:Math.max(0,max-5));
      }}>{history?'返回現場':'回看本局'}</button>}
      {!live&&<><input aria-label="戰局時間" type="range" min="0" max={max} step=".05" value={t} onChange={e=>go(+e.target.value)}/>
        <button onClick={()=>go(t-2)}>回看 2 秒</button>
        {base&&<button aria-pressed={old} onClick={()=>{original(!old);playing(false);setTime(Math.min(t,(old?data:base).frames.at(-1).ts));}}>{old?'回到候選':'原規則同秒'}</button>}</>}
      {product&&<button aria-pressed={map} onClick={()=>map?trackHero(id,false):camera().overview()}>戰場全圖</button>}
      {product&&<button aria-pressed={camMode==='director'||camMode==='objectiveFocus'} onClick={()=>{camera().setShot('auto');camera().backToDirector();}}>智慧導播</button>}
      <button aria-pressed={close} onClick={()=>trackHero(id,!close)}>近距跟拍</button>
      <button onClick={()=>trackHero(id,false)}>標準視角</button>
      {!clean&&<button aria-pressed={names} onClick={()=>camera().toggleNames()}>{names?'隱藏名稱':'顯示名稱'}</button>}
      {advanced&&<button aria-pressed={klassic} onClick={()=>legacy(!klassic)}>既有技能提示</button>}
      <button disabled={old} aria-pressed={art} onClick={()=>show(!art)}>機制演出</button>
    </div>
    {!product&&<p>同陣容與種子，分歧後的站位和戰果會不同。回看讀取私人逐拍紀錄。此處不寫入生涯或獎勵。</p>}
  </>;
}
function App(){
  const [data,set]=useState(null),[error,fail]=useState('');
  const [setup,draft]=useState(null);
  const pick=modern&&params.get('pick')==='1';
  const live=pick||params.get('live')==='1';
  useEffect(()=>{
    const c=new AbortController();
    Promise.all((live?['setup']:['evolution-track','base-track']).map(async file=>{
      const r=await fetch(url+'__evolution/'+(advanced?match+'/':'')+file+'.json',{signal:c.signal});
      if(!r.ok)throw Error('請使用私人驗收入口開啟');
      const record=await r.json();
      if(!live){
        if(advanced&&file==='evolution-track'&&record.version!==(modern?CORE:DEPTH))throw Error('戰局版本不符');
        // The independent viewer uses the dense private track only. Drop the duplicate native capture.
        if(modern)linkStructureHistory(record);
        delete record.replay;
      }
      return record;
    })).then(([a,b])=>pick?draft(a):set([session(modern&&!live?validateTrack(a,b):a,live),b])).catch(e=>{if(!c.signal.aborted)fail(e.message);});
    return ()=>c.abort();
  },[live]);
  return <main className={'mechanics-review evolution'+(advanced?' depth':'')}>
    <header><div><small>ESMO ／ 英雄演化 01</small><h1>戰局觀測席</h1>
      {advanced&&<select aria-label="配對場次" value={match} onChange={e=>location.assign('evolution.html?hcMsaa=0&hcPost=0&match='+e.target.value)}>
        {(modern?['307a','307b','353a','353b']:['197b','197a','241a','241b']).map(v=><option key={v} value={v}>{modern?(v.startsWith('307')?'新機制':'進階組'):v.startsWith('197')?'十人組':'混合組'} · {v}</option>)}
      </select>}</div>
      {modern&&<a href={'evolution.html'+suffix+'&pick=1'}>練習選角</a>}<a href={url}>完整遊戲</a><a href={'evolution.html'+suffix}>精選回看</a><a href={'evolution.html'+suffix+'&live=1'}>開新 AI 對戰</a></header>
    {setup&&!data&&<Squad setup={setup} onStart={s=>{try{set([session(s,true),null]);}catch{fail('陣容無法載入，請重新選角');}}}/>}
    {data?<Player data={data[0]} base={data[1]} mode={live?'setup':'replay'}/>:(!setup||error)&&<p role="status">{error||'準備戰局與模型…'}</p>}
  </main>;
}
if(!product)createRoot(document.getElementById('root')).render(<App/>);
