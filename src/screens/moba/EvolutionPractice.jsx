import React,{useEffect,useState,useMemo} from 'react';
import BanPickScreen from './BanPickScreen.jsx';
import CodexScreen from './CodexScreen.jsx';
import LoadingScreen from './LoadingScreen.jsx';
import HeroPortrait from '../../ui/HeroPortrait.jsx';
import {heroById,heroImage} from '../../data/heroDatabase.js';
import {MOBA_TACTICS,mobaTacticById} from '../../platform/contracts/MobaTacticConfig.js';
import {draftRoster} from '../../battle/moba/draftRoster.js';
import {hasField,hasRoutes,additions} from '../../battle/moba/evolution/creative.js';
import {PRODUCT} from '../../battle/moba/evolution/continuum.js';
import {deploy,openPractice,savePractice,readPractice} from '../../battle/moba/evolution/product.js';
import {names as mechanics} from '../../debug/evolution/depthView.js';
import {Player} from '../../debug/evolution/review.jsx';
import {finalNotes,book,FieldGuide,routeNotes,fieldNotes} from '../../debug/evolution/Squad.jsx';
import {PlanReadout,CycleDesk} from './PracticeDesk.jsx';
import {hasCommitWindow,V15,V16} from '../../battle/moba/evolution/policies.js';
import {onCoreV36} from '../../battle/moba/evolution/practice.js';
import './evolutionPractice.css';

const home=import.meta.env.BASE_URL;
const name=id=>heroById(id)?.zh;
function RouteBar({hero,title,count,parts,extra}){
  const remaining=count-parts.reduce((sum,[,n])=>sum+n,0);
  const rows=remaining>0?[...parts,['未記錄結果',remaining]]:parts;
  return <div className="ep-route-line">
    <HeroPortrait heroId={hero} size={46}/>
    <div><b>{name(hero)}　{title} {count} 次</b> {extra&&<span>{extra}</span>}
      <div className="ep-route-band" aria-hidden="true">{rows.map(([label,n])=><i key={label} style={{flex:n}}/>)}</div>
      <div className="ep-route-key">{rows.map(([label,n])=><span key={label}>{label} {n}</span>)}</div>
    </div>
  </div>;
}
function RouteRecap({events,replay}){
  const by=k=>events.filter(e=>e.kind===k);
  const flights=by('launch'),cells=by('eject');
  if(!flights.length&&!cells.length)return null;
  const longest=flights.filter(e=>e.end&&events.some(r=>r.id===e.id&&r.t===e.until&&['rescue','land'].includes(r.kind)))
    .map(e=>({...e,span:Math.hypot(e.pos.x-e.end.x,e.pos.y-e.end.y)})).sort((a,b)=>b.span-a.span)[0];
  let pending=null,deaths=0;
  for(const event of events){
    if(event.kind==='eject')pending=event.id;
    else if(event.id===pending&&['reset','expireCell','contest','recover'].includes(event.kind)){
      if(event.kind==='reset')deaths++;
      pending=null;
    }
  }
  const plays=[[longest,'最長完整航程'],[by('rescue')[0],'抵達護援'],[by('ground')[0],'途中迫降'],
    [by('recover')[0],'拾回彈芯'],[by('contest')[0],'回收受阻']];
  return <section className="ep-routes"><h2>進場與反制</h2>
    {flights.length>0&&<RouteBar hero="tiankong" title="起飛" count={flights.length}
      parts={[['落地護援',by('rescue').length],['落地未護援',by('land').length],['迫降',by('ground').length]]}/>}
    {cells.length>0&&<RouteBar hero="mori" title="拋芯" count={cells.length}
      parts={[['拾回',by('recover').length],['放棄',by('expireCell').length],['被壓',by('contest').length],...(deaths?[['陣亡中斷',deaths]]:[])]}
      extra={'Q 累計縮短 '+by('recover').reduce((s,e)=>s+e.saved,0).toFixed(1)+' 秒'}/>}
    <nav>{plays.map(([e,label])=>e&&<button key={label} onClick={()=>replay(e.hero,Math.max(0,e.t-(e.kind==='launch'?1:3)))}>
      {label} · {e.span?Math.round(e.span)+' 格':e.t+' 秒'}</button>)}</nav>
  </section>;
}
function FieldRecap({events,replay}){
  const rows=[['redirect','改航'],['scatter','避開落點'],['returnFire','回收後命中'],['press','搶占彈芯'],['bend','折射出手'],['extract','牽引脫險'],['tailwind','連續繞風'],['bite','獵狼出擊'],['wolfDown','擊倒獵狼']];
  const seen=rows.map(([kind,label])=>[events.filter(e=>e.kind===kind),label]).filter(([list])=>list.length);
  if(!seen.length)return null;
  return <section className="ep-routes"><h2>戰場決策</h2><p>點選回看首次發生前的四秒。出手次數不代表命中。</p>
    <nav className="ep-clips">{seen.map(([[first,...others],label])=><button key={label} onClick={()=>replay(first.hero,Math.max(0,first.t-4))}>
      {label} · {others.length+1} 次<small>{name(first.hero)}　{first.t} 秒</small></button>)}</nav>
  </section>;
}
function Report({track,replay,again,selection,selectClip}){
  const [message,tell]=useState('');
  const r=track.result,m=r.players.find(p=>p.id===r.mvpId);
  const stats=useMemo(()=>{
    const rows=new Map(r.players.map(p=>[p.id,{casts:[],loss:0}]));
    for(const c of track.casts)rows.get(c.id).casts.push(c);
    for(const h of track.ledger)if(h.skill)rows.get(h.id).loss+=h.loss;
    return rows;
  },[track,r]);
  const keyPlays=track.events.filter(e=>['reel','eraseRune','possess','invoke','unfold','snare','transfuse','reload','rescue','arc','consume','interpose','fault','freeze','rewind','returnHome','pin'].includes(e.kind));
  const firstByHero=Array.from(new Set(keyPlays.map(e=>e.hero)),h=>keyPlays.find(e=>e.hero===h));
  async function save(){
    try{
      const file=await savePractice(track);
      const a=document.createElement('a');
      a.download='ESMO-'+r.duration+'.esmo';
      a.href=URL.createObjectURL(file);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1500);
      tell('已產生回放檔，可從練習首頁匯入。');
    }catch{tell('無法匯出，請確認戰局完整且檔案不超過 48 MiB。');}
  }
  return <section className="ep-report">
    <small>終局戰報　／　{r.tactic?.tacticName}　·　{Math.floor(r.duration/60)} 分 {Math.floor(r.duration%60)} 秒</small>
    <h1>{r.winner==='blue'?'藍方':'紅方'}獲勝</h1>
    {track.policy===V16&&<section className="ep-routes"><h2>戰場物件</h2>
      <nav className="ep-clips">{[['castBlade','拋刃'],['reel','收刃'],['thread','落印'],['eraseRune','封鎖'],['invoke','組合轉印']].map(([kind,label])=>{
        const rows=track.events.filter(e=>e.kind===kind&&(kind!=='invoke'||e.seal));
        const x=rows[0];
        return <button key={kind} disabled={!x} onClick={()=>replay(x.hero,Math.max(0,x.t-2),true)}>{label}　{rows.length}<small>{x?'回看首次':'未觸發'}</small></button>;
      })}</nav><p>出手與封鎖依戰局事件統計。技能扣血見下方英雄戰績。</p>
    </section>}
    <p>英雄擊殺　藍方 {r.score.blue} ／ 紅方 {r.score.red}　·　拆塔 {r.towers.blue} ／ {r.towers.red}</p>
    <header><HeroPortrait heroId={m.heroId} size={86}/><div><b>MVP　{name(m.heroId)}</b>
      <p>擊殺 {m.k}　陣亡 {m.d}　助攻 {m.a}　傷害 {Math.round(m.dmg)}</p></div></header>
    <nav><button onClick={()=>replay()}>完整回放</button><button onClick={save}>下載本局</button><button onClick={again}>回到練習首頁</button></nav>
    <p role="status">{message}</p>
    <CycleDesk track={track} replay={(hero,at)=>replay(hero,at,true)} selection={selection} select={selectClip}/>
    {hasRoutes(track.policy)&&<RouteRecap events={track.events} replay={replay}/>}
    {hasField(track.policy)&&<FieldRecap events={track.events} replay={replay}/>}
    {!!firstByHero.length&&<><h2>招式焦點</h2><nav className="ep-clips">{firstByHero.map(e=>
      <button key={e.hero} onClick={()=>replay(e.hero,Math.max(0,e.t-1.5))}>{name(e.hero)}　{mechanics[e.kind]??({unfold:'展鱗',snare:'鏡衛束足',transfuse:'輸血'})[e.kind]}
        <small>{Math.floor(e.t/60)}:{String(Math.floor(e.t%60)).padStart(2,'0')}</small></button>)}</nav></>}
    <div className="ep-teams">{['blue','red'].map(side=><section key={side}>
      <h2>{side==='blue'?'藍方':'紅方'} · 點選英雄回看首次施法</h2>
      {r.players.filter(p=>p.side===side).map(p=>{
        const {casts,loss}=stats.get(p.id);
        return <button key={p.id} disabled={!casts.length} onClick={()=>replay(p.heroId,Math.max(0,casts[0].t-1))}>
          <HeroPortrait heroId={p.heroId} size={46}/><div>{name(p.heroId)}　{p.k} / {p.d} / {p.a}
          <small>施法 {casts.length}　技能扣血 {Math.round(loss)}　治療 {Math.round(p.heal)}</small></div></button>;
      })}
    </section>)}</div>
    {track.events.some(e=>e.kind==='possess')&&<><h2>借姿紀錄</h2><nav>
      {track.events.filter(e=>e.kind==='possess').map(e=>{
        const hitAt=e.t+(e.stance==='bow'?.5:0);
        const hits=track.ledger.filter(h=>h.id===e.id&&h.skill==='hunpo:E'&&h.t===hitAt&&h.loss>0);
        return <button key={e.t} onClick={()=>replay(e.hero,e.t-1)}>{e.t} 秒 · {e.stance==='bow'?'穿線':'突襲'}
          <small>{hits.length?'有效扣血 '+Math.round(hits.reduce((sum,h)=>sum+h.loss,0)):'未記錄有效扣血'}</small>
        </button>;
      })}
    </nav></>}
    <p>技能扣血只統計能追溯至技能的英雄命中，扣除護盾與溢傷。練習不計入生涯。</p>
  </section>;
}
const policy=new URLSearchParams(location.search).get('practice');
const creative=hasRoutes(policy),field=hasField(policy);
export default function EvolutionPractice(){
  const [selection,selectClip]=useState({i:0});
  const [stage,set]=useState('home'),[codex,show]=useState(false),[detail,select]=useState(policy===V16?'mirrorshot':creative?'tiankong':'hunpo');
  const [setup,ready]=useState(null),[draft,pick]=useState(null),[tactic,plan]=useState('m7');
  const [track,watch]=useState(null),[issue,warn]=useState(''),[start,jump]=useState({});
  useEffect(()=>{
    const c=new AbortController();
    fetch(home+'__evolution/307a/setup.json',{signal:c.signal}).then(r=>r.json()).then(ready)
      .catch(()=>{if(!c.signal.aborted)warn('練習名單未載入，請從私人遊戲首頁重試。');});
    return ()=>c.abort();
  },[]);
  function back(){selectClip({i:0});watch(null);pick(null);set('home');warn('');}
  function begin(){
    try{
      const session=openPractice(policy===V16?onCoreV36(deploy(setup,draft,tactic)):deploy(setup,draft,tactic),creative?policy:PRODUCT); // moba-sim.v37: the newest practice runs on the accepted v36 core
      watch({...session.track,advance(){
        const more=session.advance();
        this.result=session.track.result;
        return more;
      }});
      set('battle');
    }catch{warn('組局失敗，請重新確認陣容與部署。');set('deploy');}
  }
  async function restore(file){
    if(!file)return;
    selectClip({i:0});
    set('reading');
    try{watch(await readPractice(file));set('report');warn('');}
    catch{set('home');warn('無法讀取這份練習回放。請檢查版本、檔案完整性與大小。');}
  }
  const dialog=codex&&<CodexScreen onBack={()=>show(false)}/>;
  if(stage==='draft')return <><BanPickScreen onBack={back} onCodex={()=>show(true)} codexOpen={codex}
    onComplete={d=>{pick(d);select(draftRoster(setup.roster,d).b1.heroId);set('deploy');}}/>{dialog}</>;
  const lineup=draft?draftRoster(setup.roster,draft):null;
  if(stage==='loading')return <LoadingScreen draft={draft} roster={Object.fromEntries(Object.entries(lineup).map(([id,r])=>[id,{...r,player:setup.playerSlots[id[0]==='b'?'blue':'red'].find(p=>p.id===id)?.playerId}]))} tactic={mobaTacticById(tactic)} onDone={begin}/>;
  const route=policy===V16&&finalNotes[detail]|| (field?fieldNotes[detail]:creative&&routeNotes[detail]);
  const entry=book.find(([id])=>id===detail);
  return <main className="mechanics-review evolution depth ep">
    <header><a href={home}>ESMO　／　首頁</a><b>英雄演化　·　私人練習</b>
      {stage==='replay'&&<button onClick={()=>set('report')}>返回戰報</button>}
      {stage==='battle'&&<button onClick={()=>{if(confirm('離開將放棄本局，確定離開？'))back();}}>離開練習</button>}
    </header>
    {issue&&<p role="alert">{issue}</p>}
    {stage==='reading'&&<p role="status">正在核對戰局與回放…</p>}
    {stage==='home'&&<>
      <section className="ep-intro">
        {heroImage(detail)&&<img className="ep-hero" alt="" src={heroImage(detail)}/>}
        <small>MOBA　／　5 對 5　·　{hasCommitWindow(policy)?'伏擊與反制':'英雄練習'}</small><h1>{policy===V16?'收刃與轉印':field?'左右戰局的六種走位':creative?'跨障救援與退膛折步':'掌握英雄的第二種打法'}</h1>
        <p>20 手禁選　·　雙方 AI 操作　·　不修改生涯與戰績</p>
        {policy!==V16&&field&&<a href={home+'?practice='+V16+'&hcMsaa=0&hcPost=0'}>試玩收刃與轉印 →</a>}
        {policy===V16?<p>鏡反射手與符文編織需要不同的出手位置。選擇英雄查看連招與破解方式。</p>:hasCommitWindow(policy)?<p>獵狼伏身後半秒撲擊。把握空檔離開落點，或趁牠伏身時集火。旋風射手會在失去視野或落點過險時中止風步。</p>:field&&<a href={home+'?practice='+V15+'&hcMsaa=0&hcPost=0'}>試玩伏擊與反制 →</a>}
        <nav><button disabled={!setup} onClick={()=>set('draft')}>開始禁選</button>
        <button onClick={()=>show(true)}>百英雄圖鑑</button>
        <label className="ep-import">匯入練習回放<input type="file" accept=".esmo" onChange={e=>restore(e.target.files[0])}/></label></nav>
      </section>
      <div className="ep-teams"><section><h2>特殊機制</h2><nav className="ep-pool">
        {(field?[...Object.keys(fieldNotes).map(id=>book.find(a=>a[0]===id)),...book.slice(0,15).filter(([id])=>!fieldNotes[id])]:book.slice(0,15)).map(([id,zh])=><button key={id} aria-pressed={detail===id} onClick={()=>select(id)}>
          <HeroPortrait heroId={id} size={42}/>{zh}</button>)}
      </nav></section><section><small>英雄專精　／　{heroById(detail).lane} · {heroById(detail).arch}</small><h2>{entry[1]}　／　{route?.[0]??entry[2]}</h2>
        <p>{route?route[1]:detail==='hunpo'?'擊殺或標記助殺後靠近殘魂。等待 E 冷卻後有十秒可借姿出擊一次，遭擊殺即消散。':entry[3]}</p>
        <FieldGuide key={detail} hero={detail}/>
        {!additions.includes(detail)&&<a href={home+'evolution.html?match='+(['mingyun','hunpo','huanjing','leimingcf','fuwenbianzhi'].includes(detail)?'307a':'353a')+'&hcMsaa=0&hcPost=0&seatHero='+detail}>查看 1.2 原始實戰片段 ↗</a>}
      </section></div>{dialog}
    </>}
    {stage==='deploy'&&<><h1>陣容與戰術</h1>
      <div className="ep-teams">{['b','r'].map(prefix=><section key={prefix}>
        <h2>{prefix==='b'?'藍方':'紅方'}</h2><nav>{Object.entries(lineup).filter(([id])=>id.startsWith(prefix)).map(([id,h])=>
          <button key={id} onClick={()=>select(h.heroId)}><HeroPortrait heroId={h.heroId} size={50}/>{name(h.heroId)}</button>)}</nav>
      </section>)}</div>
      {route&&<p><b>{route[0]}　</b>{route[1]}</p>}
      <FieldGuide hero={detail} key={detail}/>
      <h2>藍方部署</h2><nav>{MOBA_TACTICS.map(t=><button key={t.tacticId} aria-pressed={tactic===t.tacticId} onClick={()=>plan(t.tacticId)}>{t.name}</button>)}</nav>
      <PlanReadout config={mobaTacticById(tactic)}/><button onClick={()=>set('loading')}>確認部署並登場</button></>}
    {stage==='battle'&&<Player data={track} mode="setup" onResult={()=>set('report')}/>}
    {stage==='report'&&<Report track={track} selection={selection} selectClip={selectClip} replay={(hero,at=0,paused=false)=>{jump({hero,at,paused});set('replay');}} again={back}/>}
    {stage==='replay'&&<Player data={track} mode="replay" start={start}/>}
  </main>;
}
