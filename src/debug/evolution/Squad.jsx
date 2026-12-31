import React,{useState} from 'react';
import {SPECIAL_CUES} from '../../battle/ui/specialMechanics.js';
import {heroById,CHAMPIONS_100} from '../../data/heroDatabase.js';
import {choices,ids,arrivals} from './depthView.js';
export const finalNotes={
  mirrorshot:['逆線收刃','護罩期間普攻命中，在敵人身後投下鏡刃。讓敵人留在你與刃之間，再用 Q 收回。對手可踩破鏡刃或橫移離線。'],
  fuwenbianzhi:['雙序轉印','用 W 或 E 在隊友方向留印。刻錄直傷法術後，W 可由印記發射穿透線，E 可在近身敵人聚集時改成扇擊。敵人踏入印心可封鎖轉印。']
};
export const fieldNotes={
  tiankong:['折翼改航','依隊友走勢預判 W 落點。長途增加冷卻，末段最多改航一次並延後 Q。敵方能預判散開，落地四格內才護援。'],
  mori:['彈道博弈','普攻拋芯，折返可補一發、縮短 Q 冷卻。敵人可搶占回收點，觀察拾回後兩秒內是否再度命中。'],
  mirrorshot:['斜鏡反弦','W 期間承受遠處有效傷害後側置折鏡。下一發符合角度的 Q 由鏡面射出。對手靠近可破鏡。'],
  hexweave:['穿梭救援','友軍觸及 Q 或 R 網區留下安全錨點。E 在施術者與錨點間選擇較安全出口。普攻網內敵人可縮短 E 冷卻。'],
  xuanfeng:['逆風迴弦','E、R 留下風場，普攻命中後斜踏外緣。連續兩步縮短 Q 冷卻。封住側路、拉開距離或控制可中斷。'],
  langwang:['側翼獵群','E 放出一隻可擊倒的獵狼，承接原三次打擊。普攻與 Q 改變追獵目標。失去視野或隔牆會失去追獵。']
};
export const routeNotes={
  tiankong:['雲脊救援','W 鎖定受壓友軍的當前位置，跨越地形飛行。起飛後無法改向，遭控制即迫降。落地時友軍仍在附近才給予減傷。'],
  mori:['退膛折步','普攻命中後斜後方彈出一枚彈芯。兩秒內折返拾取可補一發並縮短 Q 冷卻最多一秒。敵人踩住彈芯即可阻斷。']
};
const evolved=[...arrivals,...choices.map(([, ...row],i)=>[ids[i],...row])];

const supports=id=>evolved.some(row=>row[0]===id);
export const book=[...evolved,...CHAMPIONS_100.filter(h=>!supports(h.id)).map(h=>{
  const cue=['Q','W','E','R'].map(slot=>SPECIAL_CUES[h.id+':'+slot]).find(Boolean);
  return [h.id,h.zh,cue?.title??h.title,cue?.detail??'維持原技能，觀察狀態來源與剩餘時間。'];
})];
const statusNames={shield:'護盾',haste:'加速','hero-haste':'技能加速',slow:'緩速','hero-slow':'技能緩速',
 'empowered-strike':'強化普攻',mark:'標記',stealth:'潛行','hero-power':'力量強化','hero-cdr':'冷卻縮減',
 'control-immune':'免控',stun:'暈眩',knockup:'擊飛',silence:'沉默',root:'定身',taunt:'嘲諷',
 guard:'減傷',dot:'持續傷害',ignite:'點燃'};
export function Status({player,who,previous}){
  const key=row=>row.id+'@'+(row.sourceId??'');
  const before=new Set(previous?.statusEffects?.map(key));
  const active=new Set(player.statusEffects?.map(key));
  const ended=previous?.statusEffects?.filter(s=>!active.has(key(s)));
  return <div className="effects">
    {player.statusEffects?.map((s,i)=><small key={s.id+i}>
      {previous&&!before.has(key(s))?'生效 · ':''}{statusNames[s.id]??'狀態'} {s.amount??''} · {s.remaining} 秒
      {s.sourceId&&' ／ '+who(s.sourceId)}</small>)}
    {ended?.map((s,i)=><small key={'end'+i}>結束 · {statusNames[s.id]??'狀態'}
      {s.sourceId&&' ／ '+who(s.sourceId)}</small>)}
  </div>;
}

export function FieldGuide({hero}){
  const h=heroById(hero);
  return <details className="guide"><summary>英雄圖鑑 · {h.lane} ／ {h.arch}</summary>
    <strong>{h.title}</strong>
    <p>基礎招式，實戰變化見專屬機制。</p>
    {['P','Q','W','E','R'].map(slot=><p key={slot}><b>{slot}　{h[slot]}</b><br/>{h.skills[slot]?.desc}</p>)}
  </details>;
}

export function Squad({setup,onStart}){
  const [team,set]=useState(setup.roster);
  const [seat,focus]=useState('b1');
  const id=team[seat].heroId;
  const [,,title,desc]=book.find(r=>r[0]===id);
  function pick(heroId){
    const other=Object.keys(team).find(k=>team[k].heroId===heroId);
    const next={...team,[seat]:{...team[seat],heroId}};
    if(other)next[other]={...team[other],heroId:id};
    set(next);
  }
  return <section className="squad">
    <h2>練習選角　<small>先選席位，再選英雄。已出場的英雄會交換位置，選手與召喚師技能保留。</small></h2>
    {['b','r'].map(side=><section key={side}>
      <b>{side==='b'?'藍方':'紅方'}</b>
      <nav>{[1,2,3,4,5].map(i=>{
        const k=side+i;
        return <button key={k} aria-pressed={seat===k} onClick={()=>focus(k)}>{i}　{heroById(team[k].heroId).zh}</button>;
      })}</nav>
    </section>)}
    <label>百英雄選角　<select value={id} onChange={e=>pick(e.target.value)}>
      {book.map(([key,name])=><option key={key} value={key}>{name} · {heroById(key).lane}</option>)}
    </select></label>
    <nav>{evolved.map(([key,name,loop])=><button key={key} aria-pressed={key===id} onClick={()=>pick(key)}>{name}<small>{loop}</small></button>)}</nav>
    <h2>{heroById(id).zh} ／ {title}</h2><p>{desc}</p><FieldGuide hero={id}/>
    {!Object.values(team).some(r=>supports(r.heroId))&&<p role="status">請至少保留一位本期機制英雄。</p>}
    <button disabled={!Object.values(team).some(r=>supports(r.heroId))} onClick={()=>onStart({...setup,roster:team})}>開始 5v5 練習</button>
    <p>私人練習，不進入生涯禁選、結算或排名。可暫停回看已經發生的片段。</p>
  </section>;
}
