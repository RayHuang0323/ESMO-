import React,{useMemo,useRef,useLayoutEffect,useState} from 'react';
import {isFixtureTerminal} from '../../platform/contracts/competition.js';
import {GC} from '../../ui/theme.js';
import './seasonRail.css';

// Day in a fixture is season-relative. Only the store resolves absolute dates.
export default function SeasonRail({view,state,day,cs=false}) {
  const root=useRef(null);
  const [links,setLinks]=useState([]);
  useLayoutEffect(()=>{
    const targets=Array.from((root.current.closest('.esmo-comp, .cs-hub-v2')??root.current.parentElement).querySelectorAll('[data-season-anchor]'));
    setLinks(targets);
  },[state,view.activeEventId,day]);
  const [all,expand]=useState(false);
  const mine=state?.playerTeamId;
  const games=useMemo(()=>Object.values(state?.fixtures??{}).filter(f=>mine&&(f.sideA===mine||f.sideB===mine))
    .sort((a,b)=>a.day-b.day||a.id.localeCompare(b.id)),[state?.fixtures,mine]);
  const next=view.today??view.next;
  const rank=view.standings?.rows?.find(r=>r.teamId===mine);
  const club=id=>view.participants?.find(p=>p.id===id);
  const opponent=f=>club(f.sideA===mine?f.sideB:f.sideA);
  const featured=view.eventViews?.find(v=>v.id===view.activeEventId);
  const focus=games.findIndex(f=>f.id===next?.id);
  const start=focus<0?Math.max(0,games.length-5):Math.max(0,Math.min(focus-1,games.length-5));
  const gap=Number.isFinite(view.nextDay)&&Number.isFinite(day)?view.nextDay-day:null;
  const [selected,pick]=useState(null);
  const shown=all?games:games.slice(start,start+5);
  const active=shown.find(f=>f.id===selected)??next;
  const fixtureLabel=f=>isFixtureTerminal(f)?'已結束':f.id===view.live?.id?'進行中':view.todayPending?.some(v=>v.id===f.id)||view.today?.id===f.id?'今日':f.id===next?.id?'下一場':f.status==='scheduled'?'預定':'賽程';
  const crest=p=>{
    const label=p?.tag||p?.name?.slice(0,2)||'—';
    // 固定字徽僅作視覺識別，不表示排名或真實隊色。
    const seed=Array.from(String(p?.id??label)).reduce((n,ch)=>(n*31+ch.codePointAt(0))%360,0);
    return <span className="sr-crest" aria-hidden="true" style={{'--club-hue':seed}}><b>{label}</b></span>;
  };
  return <section ref={root} className={'season-rail'+(cs?' is-cs':'')} aria-label="賽季焦點" style={{'--medal':GC.gold}}>
    <div className="sr-board">
      <div><small>S{view.season}　／　{cs?view.csStage?.label:featured?.stageLabel??view.focusedEventName}</small>
        <h3>{view.final?'賽季結束':view.today?'今日對戰':next?'下一場對戰':'等待賽程'}</h3>
        {next&&<div className="sr-versus">{crest(club(mine))}<strong>{club(mine)?.name}</strong><em>VS</em><strong>{opponent(next)?.name??'待定'}</strong>{crest(opponent(next))}</div>}
        <p>{view.today?'今日開賽':next&&gap>0?gap+' 天後開賽':null}{next&&'　賽季第 '+next.day+' 天'}{!view.today&&view.nextDay!=null&&' · 生涯第 '+view.nextDay+' 天'}</p>
      </div>
      <div className="sr-rank"><small>{cs?'聯賽':view.focusedEventName}　／　目前排名</small>
        <b>{rank?'#'+rank.rank:'—'}</b>{rank&&<span>{rank.wins} 勝　{rank.losses} 敗　{rank.points} 分</span>}
        <small>賽季第 {view.seasonDay} / {view.seasonDays} 天　·　生涯第 {day} 天</small>
        <progress aria-label="本季時間進度" value={view.seasonDay} max={view.seasonDays}/></div>
    </div>
    <nav aria-label="賽事快速前往">{links.map((el,i)=><button key={i} onClick={()=>{
      el.scrollIntoView({block:'start'});el.focus({preventScroll:true});
    }}>{el.dataset.seasonAnchor}</button>)}</nav>
    {!!games.length&&<><div className="sr-meta"><b>戰隊賽程</b><span>{games.length} 場已排定</span>
      {games.length>5&&<button aria-expanded={all} onClick={()=>{expand(!all);pick(null)}}>{all?'回到近期':'展開全部'}</button>}</div>
      <div className="sr-track">{shown.map(f=><button key={f.id} aria-pressed={active?.id===f.id} onClick={()=>pick(f.id)}>
        <small>第 {f.day} 天 <em>{fixtureLabel(f)}</em></small><strong>{crest(opponent(f))}{opponent(f)?.name??'待定'}</strong>
      </button>)}</div>
      {active&&<p key={active.id} className="sr-detail" aria-live="polite">{fixtureLabel(active)}　·　賽季第 {active.day} 天　{club(active.sideA)?.name??'待定'}　vs　{club(active.sideB)?.name??'待定'}
        {active.round>0&&'　／　第 '+active.round+' 輪'}</p>}</>}
  </section>;
}
