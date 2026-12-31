import React,{useState,useMemo} from 'react';
import {heroById} from '../../data/heroDatabase.js';
import HeroPortrait from '../../ui/HeroPortrait.jsx';
import {toEngineTactic} from '../../platform/contracts/MobaTacticConfig.js';
import {names} from '../../debug/evolution/depthView.js';
import {cycles} from '../../battle/moba/evolution/cycles.js';

const labels={...names,trace:'布下鏡衛',unfold:'展鱗',breath:'吐息',fold:'收翼',fade:'消退',snare:'束足',shatter:'鏡碎',evade:'未觸及',bank:'儲血',interrupt:'中斷',transfuse:'輸血'};
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+(t%1?'.5':'');
export function CycleDesk({track,replay,selection,select}){
  const all=useMemo(()=>cycles(track.events),[track]);
  const ids=useMemo(()=>Array.from(new Set(all.map(x=>x.hero))),[all]);
  const hero=ids.includes(selection.hero)?selection.hero:ids[0];
  const list=all.filter(x=>x.hero===hero);
  const i=Math.min(selection.i,list.length-1),clip=list[i];
  if(!clip)return null;
  const steps=clip.events.reduce((out,e)=>{
    if(out.at(-1)?.kind===e.kind&&out.at(-1)?.seal===e.seal)out.at(-1).count++;
    else out.push({...e,count:1});
    return out;
  },[]);
  return <section className="ep-desk" aria-label="戰鬥循環">
    <h2>連招回看</h2>
    <nav aria-label="有連續紀錄的英雄">{ids.map(h=><button key={h} aria-pressed={hero===h}
      onClick={()=>select({hero:h,i:0})}>{heroById(h).zh}</button>)}</nav>
    <div className="ep-focus"><HeroPortrait key={hero} heroId={hero} size={56}/>
      <div className="ep-summary" aria-live="polite"><b>{heroById(hero).zh}　{clock(clip.start)} – {clock(clip.end)}</b>
        <p>{clip.id[0]==='b'?'藍方':'紅方'}　片段 {i+1} / {list.length}</p></div>
      <div className="ep-turn"><button disabled={!i} onClick={()=>select({hero,i:i-1})}>上段</button>
      <button disabled={i+1>=list.length} onClick={()=>select({hero,i:i+1})}>下段</button></div>
    </div>
    <ol>{steps.map((x,n)=><li key={n}><button onClick={()=>replay(hero,Math.max(0,x.t-.5))}>
      <small>{clock(x.t)}</small>{labels[x.kind]}{x.seal&&(' · '+x.seal)}{x.remote&&' 遠端'}{x.count>1?' ×'+x.count:''}</button></li>)}</ol>
    <button className="ep-play" onClick={()=>replay(hero,Math.max(0,clip.start-2))}>定位至出手前兩秒</button>
    <p>依本局事件排序。點選動作後按播放。出手不代表命中。</p>
  </section>;
}
const planNames={aggressive:'壓線',standard:'均衡',defensive:'守線',split:'分推',gank:'支援',invade:'入侵',farm:'發育',roam:'遊走',protect:'保排'};
export function PlanReadout({config}){
  const knobs=toEngineTactic(config);
  return <section className="ep-desk" aria-live="polite">
    <h2>{config.name}　<small>{config.focus} · {config.risk}風險</small></h2>
    <p>{config.detail}</p>
    <div className="ep-lanes">{Object.entries({top:'上路',jungle:'打野',mid:'中路',adc:'下路',support:'輔助'}).map(([slot,text])=>
      <span key={slot}>{text}<b>{planNames[config.lanePlan[slot]]}</b></span>)}</div>
    <div className="ep-weight">{[['團戰',knobs.joinFight],['巨龍',knobs.dragonJoin],['巴龍',knobs.baronJoin]].map(([key,value])=>
      <label key={key}>{key}<meter min={0} max={1} value={value}/>{Math.round(100*value)}%</label>)}</div>
    <small>參戰傾向為戰術設定，實際行動依戰況決定。</small>
    <p>留意　{config.cons}</p>
  </section>;
}
