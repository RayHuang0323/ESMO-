import React,{useMemo,useState} from 'react';
import { ReportScore, ReportTabs } from '../../ui/MatchReport.jsx';
import {GC,FONT,MONO} from '../../ui/theme.js';
import {csMapByKey} from '../../battle/fps/csPrepData.js';
import {FPS_ROLE_JOBS} from '../../battle/fps/fpsRoleDuty.js';
import RewardReceiptPanel from '../../ui/RewardReceiptPanel.jsx';
import { ARCHIVED_SUMMARY, ARCHIVED_SUMMARY_TEXT } from "../../platform/persistence/saveSlim.js";
import {isPracticeSource} from '../../platform/progress/matchSource.js';
import './csProfessionalReport.css';
import PlayerFace from '../../ui/PlayerFace.jsx';
import { Stage, cue } from './CsField.jsx';
import CsCoachingPanel from './CsCoachingPanel.jsx';

const fmt=(x,d=0)=>Number.isFinite(x)?x.toFixed(d):'—';
const why={elim:'殲滅',bomb:'引爆',defuse:'拆除',time:'時間耗盡'};
const tabs=[['overview','總覽'],['team','團隊分析'],['player','個人表現'],['round','逐局覆盤'],['coaching','培養建議']];
function Metric({label,value,note,kind='number'}){return <div className="cs-report-metric" data-metric-kind={kind}><small>{label}</small><strong>{value}</strong>{note&&<span>{note}</span>}</div>;}
function Panel({title,sub,children}){return <section className="cs-report-panel"><h2>{title}</h2>{sub&&<p>{sub}</p>}{children}</section>;}
function Bars({rows,max,percent=false}){const ceiling=max||Math.max(1,...rows.map(r=>r.value||0));return <div className="cs-report-bars">{rows.map(r=><div className="cs-report-bar" key={r.label}><span>{r.label}</span><div><i style={{width:`${Math.max(0,Math.min(100,(r.value||0)/ceiling*100))}%`,background:r.enemy?'var(--enemy)':'var(--us)'}}/></div><b>{fmt(r.value,r.decimals||0)}{percent?'%':''}</b></div>)}</div>;}
function Trend({rows,a,b,label,names=['我方','對手'],money=false}){
 const keys=b?[a,b]:[a];
 const values=rows.flatMap(r=>keys.map(key=>r[key])).filter(Number.isFinite),top=Math.max(1,...values);
 const x=i=>20+i*560/Math.max(1,rows.length-1),y=v=>155-v/top*125;
 const path=key=>rows.map((r,i)=>Number.isFinite(r[key])?`${i&&Number.isFinite(rows[i-1][key])?'L':'M'}${x(i)},${y(r[key])}`:'').join(' ');
 if(!values.length)return <p>這場未記錄此項資料</p>;
 return <div className="cs-report-trend"><svg viewBox="0 0 600 185" role="img" aria-label={label}><title>{label}</title>{[0,.5,1].map(t=><g key={t}><path d={`M20 ${155-t*125}H580`} stroke="var(--line)"/><text x="20" y={150-t*125}>{money?`$${(top*t/10000).toFixed(1)}萬`:Math.round(top*t)}</text></g>)}<path d={path(a)} fill="none" stroke="var(--us)" strokeWidth="3"/>{b&&<path d={path(b)} fill="none" stroke="var(--enemy)" strokeWidth="2"/>}{rows.map((r,i)=>Number.isFinite(r[a])&&<circle key={i} cx={x(i)} cy={y(r[a])} r="3" fill="var(--us)"><title>R{r.round} · {names[0]} {r[a]}{b?` · ${names[1]} ${r[b]}`:''}</title></circle>)}<text x="20" y="179">R1</text><text x="550" y="179">R{rows.length}</text></svg><div className="cs-report-legend"><span>● {names[0]}</span>{b&&<span>● {names[1]}</span>}</div><details><summary>查看數值</summary><div className="cs-report-data-list">{rows.map(r=><span key={r.round}>R{r.round}：{fmt(r[a])}{b?` / ${fmt(r[b])}`:''}</span>)}</div></details></div>;
}
function Compare({a,b,label,unit=''}){return <div className="cs-report-compare"><div><b>{fmt(a)}{unit}</b><span>{label}</span><b>{fmt(b)}{unit}</b></div><div className="cs-report-split"><i style={{flex:Math.max(.01,a||0)}}/><i style={{flex:Math.max(.01,b||0)}}/></div></div>;}

export default function CsProfessionalReport({result:r,receipt,recorded,onDone,coachingPlayers=[],coachingHistory=[],onTrainingRequest,trainingBlockedReason}){
 const [tab,setTab]=useState('overview'),[team,setTeam]=useState('all'),[sort,setSort]=useState('rating'),[selected,setSelected]=useState(null),[round,setRound]=useState(1);
 const focusStat = React.useRef(false);
 const playerSelect = React.useRef(null);
 const roundSelect = React.useRef(null);
 const inspect = (section,id) => {
   cue();
   if (tab===section && (section==='player'?selected===id:round===id)) {
     const el=section==='player'?playerSelect.current:roundSelect.current;
     el?.focus({preventScroll:true});
     el?.scrollIntoView({block:'center'});
     return;
   }
   focusStat.current=true;
   if (section==='player') { setTeam('all'); setSelected(id); } else setRound(id);
   setTab(section);
 };
 React.useLayoutEffect(()=>{
   if (!focusStat.current) return;
   focusStat.current=false;
   const el = tab==='player'?playerSelect.current:roundSelect.current;
   el?.focus({preventScroll:true});
   el?.scrollIntoView({block:'center'});
 });
 const data=r.analytics?.version===1?r.analytics:null;
 const players=useMemo(()=>data?.players||[...(r.players||[]).map((p,index)=>({...p,id:`us-${index}-${p.playerId??p.playerName}`,name:p.playerName,teamId:'us'})),...(r.opponents||[]).map((p,index)=>({...p,id:`enemy-${index}-${p.playerId??p.playerName}`,name:p.playerName,teamId:'enemy'}))],[r,data]);
 const visible=useMemo(()=>players.filter(p=>team==='all'||p.teamId===team).sort((a,b)=>(b[sort]??-1)-(a[sort]??-1)||b.kills-a.kills),[players,team,sort]);
 const chosen=players.find(p=>p.id===selected)||players.find(p=>p.teamId==='us')||players[0];
 const us=data?.teams.find(t=>t.id==='us'),enemy=data?.teams.find(t=>t.id==='enemy'),rows=data?.rounds||[],roundData=r.roundDetails?.find(rd=>rd.round===round),roundMeta=rows.find(rd=>rd.round===round) ?? r.summaryEvents?.find(rd=>rd.round===round);
 const chances = data?.openings?.filter(o=>o.teamId==='us' && typeof o.won==='boolean') ?? [];
 const converted = chances.filter(o=>o.won).length;
 const missed = chances.find(o=>!o.won);
 const names=[r.teamName||'我方',r.oppName||'對手'],win=r.winner==='us',mvp=r.mvp;
 const matches = mvp ? (r.players||[]).filter(p=>mvp.playerId!=null ? p.playerId===mvp.playerId : p.playerName===mvp.playerName) : [];
 const star = matches.length===1 ? matches[0] : null;
 const candidates = star ? players.filter(p=>p.teamId==='us' && (star.playerId!=null && p.playerId!=null ? p.playerId===star.playerId : p.name===star.playerName)) : [];
 const starRow=candidates.length===1 ? candidates[0] : null;
 const historical=!!recorded && !receipt;
 const role=p=>FPS_ROLE_JOBS[p?.role]?.label||p?.role||'未記錄';
 const strip=r.summaryEvents||[],sourceNote=r.archived===ARCHIVED_SUMMARY?ARCHIVED_SUMMARY_TEXT+'：保留比分、地圖、結果與主要選手數據。':!data?'這份歷史戰報未記錄進階資料，仍可查看原始成績。':null;
 return <div className="fps-major-result cs-pro-report" data-testid="cs-professional-report" style={{'--us':GC.gold,'--enemy':GC.blueL,'--bg':GC.bg,'--card':GC.card,'--card2':GC.card2,'--line':GC.line,'--text':GC.blueL,'--muted':GC.gray,'--positive':GC.green,'--negative':GC.red,'--mono':MONO,fontFamily:FONT}}>
  <div className="cs-report-wrap">
   <Stage step="R" title="賽後戰報" />
   <header className="cs-report-header cs-outcome" data-result={win?"win":"loss"}><div><small>CS 賽後戰報 · {r.sceneVersion==='major.v5'?'Foundry Circuit':r.sceneVersion==='major.v4'?'Dune Terminal':r.sceneVersion==='major.v3'?'Confluence Station':csMapByKey(r.mapId)?.name||r.mapName||r.mapId}</small><h1>{win?'拿下勝利':'落敗 · 賽後復盤'}</h1><p>{r.tacticName||'本場部署'} · {r.roundCount} 回合</p></div><button onClick={onDone}>返回戰隊總部</button></header>
   <div className="cs-podium" data-entrance="">
   <ReportScore className="cs-report-score" teams={names} scores={[r.ourScore,r.enemyScore]}
     labels={[win?'勝方':'我方',win?'對手':'勝方']} unit="回合比分" />
   {star && <button className="cs-star" disabled={!starRow} onClick={()=>{
     inspect('player',starRow.id);
   }}>
     <PlayerFace player={{name:star.playerName}} size={62}/>
     <span><em>本隊 MVP</em><b>{star.playerName}</b><small>{role(star)} · {fmt(star.kills)} 擊殺 · ADR {fmt(star.adr,1)}</small></span>
     <strong>{fmt(mvp.rating,2)}<small>ESMO 評分</small></strong>
   </button>}
   </div>
   {strip.length>0 && <div className="cs-outcomes">
     <b>回合走勢</b><span>選擇回合查看紀錄</span>
     <div className="cs-report-round-ribbon" aria-label="逐局勝負">{strip.map(rd=>{
       const won=rd.winner==='us', result=why[rd.how]||'未記錄';
       const label=`第 ${rd.round} 回合 · ${won?names[0]:names[1]}勝 · ${result}`;
       return <button key={rd.round} aria-label={label} aria-pressed={tab==='round' && round===rd.round}
         className={won?'us':'enemy'} onClick={()=>inspect('round',rd.round)} title={label}>
         <span>R{rd.round}</span><b>{won?'勝':'負'} · {rd.how==='time'?'逾時':result}</b>
       </button>;
     })}</div>
   </div>}
   {strip.length>0 && <div className="cs-swing" aria-label="本隊最長連勝">{(() => {
     let length=0,best=0,end;
     for(const rd of strip){
       length=rd.winner==='us'?length+1:0;
       if(length>best){best=length;end=rd.round;}
     }
     return best>=2 ? <button onClick={()=>inspect('round',end)}>本隊最長連勝　<strong>{best} 回合</strong>　查看第 {end} 回合 →</button> : null;
   })()}</div>}
   {!historical && <RewardReceiptPanel receipt={receipt} accent={GC.gold} summaryOnly/>}
   <ReportTabs className="cs-report-tabs" tabs={tabs} selected={tab} onSelect={next=>{cue();setTab(next);}} prefix="cs-report" />
   {sourceNote&&<p role="status">{sourceNote}</p>}
   {tab==='overview'&&<>
    <div className="cs-report-kpis"><Metric kind="name" label={star?"MVP 擊殺 / 死亡 / 助攻":"本隊 MVP"} value={star?[star.kills,star.deaths,star.assists].map(v=>fmt(v)).join(" / "):mvp?.playerName||'—'} note={star ? star.playerName : "沒有個人統計"}/><Metric label="首殺對決" value={data?`${us?.openingKills} : ${enemy?.openingKills}`:'—'} note="每回合第一次擊殺"/><Metric label="道具傷害" value={fmt(us?.utilityDamage)} note="敵方實際扣血"/><Metric label="安包／拆包" value={data?`${us?.plants} / ${us?.defuses}`:'—'} note="本隊完成次數"/></div>
    {!!chances.length && <div className="cs-opening">
      <strong>首殺後拿下 {converted} / {chances.length} 回合</strong>
      {missed && <button onClick={()=>inspect('round',missed.round)}>查看第 {missed.round} 回合 · 先得手後失局 →</button>}
    </div>}
    <div className="cs-report-grid"><Panel title="回合比分走勢" sub="從每個已結束回合的比分建立"><Trend rows={rows} a="scoreUs" b="scoreEnemy" names={names} label="兩隊逐回合累積比分"/></Panel><Panel title="勝回合方式"><Bars rows={['elim','bomb','defuse','time'].map(h=>({label:why[h],value:data?rows.filter(x=>x.winner==='us'&&x.how===h).length:null}))}/><p>本隊勝回合，共 {data?rows.filter(x=>x.winner==='us').length:'\u2014'} 局</p></Panel></div>
    <Panel title="十人排行榜" sub="選取選手可進入個人表現；評分為 ESMO 計算，非官方評級"><div className="cs-report-filters">{[['all','全場'],['us',names[0]],['enemy',names[1]]].map(([id,label])=><button key={id} aria-pressed={team===id} onClick={()=>setTeam(id)}>{label}</button>)}<label>排序 <select value={sort} onChange={e=>setSort(e.target.value)}><option value="rating">ESMO 評分</option><option value="kills">擊殺</option><option value="adr">ADR</option><option value="kast">KAST</option><option value="utilityDamage">道具傷害</option></select></label></div>
    <div className="cs-report-table-scroll"><table data-testid="cs-ten-player-table"><thead><tr><th>選手／分工</th><th>K / D / A</th><th>ADR</th><th>KAST</th><th>HS</th><th>UD</th><th>評分</th></tr></thead><tbody>{visible.map(p=><tr data-cs-analysis-id={p.id} key={p.id} className={p.teamId==='enemy'?'enemy':'us'}><td><button onClick={()=>inspect('player',p.id)}>{p.name}<small>{p.teamId==='us'?names[0]:names[1]} · {role(p)}</small></button></td><td>{p.kills}/{p.deaths}/{p.assists}</td><td>{fmt(p.adr)}</td><td>{fmt(p.kast)}%</td><td>{fmt(p.hsPct)}%</td><td>{fmt(p.utilityDamage)}</td><td><b>{fmt(p.rating,2)}</b></td></tr>)}</tbody></table></div></Panel>
   </>}
   {tab==='team'&&<>
    <Panel title="首殺後的回合掌握" sub="只計有明確首殺事件的回合；結果關聯不代表因果">{Array.isArray(data?.openings)?['us','enemy'].map(id=>{const observed=data.openings.filter(o=>o.teamId===id),won=observed.filter(o=>o.won).length;return <div key={id}><h3>{id==='us'?names[0]:names[1]}</h3><Bars max={100} percent rows={[{label:`取得首殺後勝局 ${won}/${observed.length}`,value:observed.length?Math.round(won/observed.length*100):null,enemy:id==='enemy'}]}/></div>}):<p>這份戰報未記錄首殺轉換資料</p>}</Panel>
    <div className="cs-report-grid"><Panel title="交戰效率" sub={`${names[0]} ／ ${names[1]}`}>{[['擊殺','kills'],['槍械傷害','damage'],['道具傷害','utilityDamage'],['首殺','openingKills'],['新增敵方致盲秒數','flashSecondsAdded'],['安包完成','plants'],['拆包完成','defuses']].map(([label,key])=><Compare key={key} label={label} a={us?.[key]} b={enemy?.[key]}/>)}</Panel><Panel title="攻守表現">{[us,enemy].filter(Boolean).map(t=><div key={t.id}><h3>{t.id==='us'?names[0]:names[1]}</h3><Bars max={100} percent rows={['attack','defense'].map(side=>({label:`${side==='attack'?'T 進攻':'CT 防守'} ${t[side].won}/${t[side].played}`,value:t[side].played?Math.round(t[side].won/t[side].played*100):null,enemy:t.id==='enemy'}))}/></div>)}</Panel></div>
    <div className="cs-report-grid"><Panel title="逐局傷害"><Trend rows={rows} a="damageUs" b="damageEnemy" names={names} label="逐回合兩隊實際傷害"/></Panel><Panel title="開局經濟"><Trend rows={rows} a="moneyUs" b="moneyEnemy" names={names} money label="逐回合開局人均資金"/></Panel></div>
    <Panel title="煙閃實戰影響"><div className="cs-report-kpis"><Metric label="煙霧遮蔽交戰線" value={data?.coverage.smokeLines?fmt(data.utility.smokePairSeconds,1):'—'} note="敵對交戰線 × 秒"/><Metric label="實際致盲時間" value={data?.coverage.flashEvents?fmt(data.utility.blindPlayerSeconds,1):'—'} note="全場存活選手 · 人秒"/><Metric label="敵方致盲增量" value={fmt(us?.flashSecondsAdded,1)} note="本隊閃光造成 · 秒"/></div><details><summary>如何解讀道具效益</summary><p>煙霧數值是已在射程、通視且至少一方朝向成立的敵對交戰線被煙霧阻擋的累積秒數。多條交戰線可同時累加，不代表阻止了多少次擊殺。閃光只計實際新增致盲時間；隊友致盲另外列於個人頁。</p></details></Panel>
   </>}
   {tab==='player'&&chosen&&<>
    <div className="cs-report-filters"><label>選手 <select ref={playerSelect} data-testid="cs-report-player-select" value={chosen.id} onChange={e=>setSelected(e.target.value)}>{players.map(p=><option key={p.id} value={p.id}>{p.name} · {p.teamId==='us'?names[0]:names[1]}</option>)}</select></label></div>
    <Panel title={`${chosen.name} · ${role(chosen)}`} sub={FPS_ROLE_JOBS[chosen.role]?.job}><div className="cs-report-kpis"><Metric kind="kda" label="K / D / A" value={`${chosen.kills} / ${chosen.deaths} / ${chosen.assists}`}/><Metric label="ADR" value={fmt(chosen.adr)}/><Metric label="KAST" value={`${fmt(chosen.kast)}%`}/><Metric label="ESMO 評分" value={fmt(chosen.rating,2)}/></div></Panel>
    <div className="cs-report-grid"><Panel title="槍法與首殺"><Bars rows={[{label:'首殺',value:chosen.openingKills},{label:'首死',value:chosen.openingDeaths,enemy:true},{label:'存活回合',value:chosen.survived},{label:'死亡後被補槍',value:chosen.tradedDeaths},{label:'殘局勝利',value:chosen.clutches}]}/><div className="cs-report-kpis"><Metric label="子彈命中率" value={`${fmt(chosen.hitPct)}%`} note={`${fmt(chosen.hits)} 命中 / ${fmt(chosen.shots)} 發`}/><Metric label="槍械傷害占比" value={`${fmt(chosen.damageShare)}%`} note="占本隊槍械傷害"/></div></Panel><Panel title="多殺分布"><Bars rows={[0,1,2,3,4,5].map(k=>({label:`${k} K`,value:chosen.multiKills?.[k]}))}/></Panel></div>
    <div className="cs-report-grid"><Panel title="個人逐局傷害"><Trend rows={chosen.rounds||[]} a="damage" label={`${chosen.name} 逐回合傷害`} names={[chosen.name]}/></Panel><Panel title="道具與目標"><Bars rows={[{label:'道具傷害',value:chosen.utilityDamage},{label:'敵方新增致盲秒',value:chosen.flashSecondsAdded,decimals:1},{label:'隊友新增致盲秒',value:chosen.friendlyFlashSeconds,decimals:1,enemy:true},{label:'安包',value:chosen.plants},{label:'拆包',value:chosen.defuses}]}/></Panel></div>
    <div className="cs-report-grid"><Panel title="本場任務時間" sub="累計各選手在回合中存活並執行任務的時間"><Bars rows={Object.entries(chosen.dutySamples||{}).map(([key,value])=>({label:({entry:'首波突破',trade:'跟進補槍',carrier:'目標執行',overwatch:'狙擊架線',flank:'側線牽制',anchor:'守點',rotator:'機動回防',information:'資訊架線'})[key]||key,value}))}/></Panel><Panel title="擊殺位置" sub="地圖座標分布 · 擊殺發生位置"><svg className="cs-report-map" viewBox="0 0 100 100" role="img" aria-label={`${chosen.name} 真實擊殺座標`}><rect x="0" y="0" width="100" height="100" fill="var(--card2)"/>{[20,40,60,80].map(x=><path key={x} d={`M${x} 0V100M0 ${x}H100`} stroke="var(--line)"/>)}{(data?.engagements||[]).filter(e=>e.killerId===chosen.id).map((e,i)=><circle key={i} cx={e.x} cy={e.y} r="1.7" fill="var(--us)"><title>R{e.round} {e.gun} {e.hs?'爆頭':''} · {e.x.toFixed(1)},{e.y.toFixed(1)}</title></circle>)}</svg><p>黃點為該選手擊殺，不是完整場景縮圖。</p></Panel></div>
   </>}
   {tab==='round'&&<><Panel title="逐局覆盤"><div className="cs-report-filters"><label>回合 <select ref={roundSelect} data-testid="cs-report-round-select" value={round} onChange={e=>setRound(Number(e.target.value))}>{strip.map(rd=><option value={rd.round} key={rd.round}>R{rd.round} · {why[rd.how]||rd.how}</option>)}</select></label><span>{roundMeta?`${roundMeta.winner==='us'?names[0]:names[1]} · ${why[roundMeta.how]||roundMeta.how}`:''}</span></div>{!roundData?.players?.length ? <p role="status">{roundMeta?'本局僅保留回合勝方與結束方式。':'未保存本局明細。'}</p> : <div className="cs-report-table-scroll"><table><thead><tr><th>選手</th><th>K / D / A</th><th>傷害</th><th>道具傷害</th><th>回合結果</th></tr></thead><tbody>{(roundData?.players||[]).map(p=><tr key={p.id}><td>{p.name}</td><td>{p.k}/{p.d}/{p.a}</td><td>{p.dmg}</td><td>{fmt(p.utilDmg)}</td><td>{p.clutch?'殘局勝利':p.survived?'存活':p.traded?'已補槍':'陣亡'}</td></tr>)}</tbody></table></div>}</Panel>{!!data?.engagements?.some(e=>e.round===round) && <Panel title="本局交戰紀錄"><ol className="cs-report-events">{(data?.engagements||[]).filter(e=>e.round===round).map((e,i)=><li key={i}><time>{e.sec.toFixed(1)}s</time><strong>{players.find(p=>p.id===e.killerId)?.name||'未記錄'}</strong><span>{e.gun}{e.hs?' · 爆頭':''} →</span><b>{players.find(p=>p.id===e.victimId)?.name||'未記錄'}</b></li>)}</ol></Panel>}</>}
   {tab==='coaching'&&<CsCoachingPanel result={r} players={coachingPlayers} history={coachingHistory} onTrainingRequest={onTrainingRequest} trainingBlockedReason={trainingBlockedReason}/>}
   <details className="cs-report-panel"><summary>指標定義與資料範圍</summary><p>ADR：每回合平均實際傷害。KAST：有擊殺、助攻、存活或死亡後被補槍的回合比例。HS：爆頭擊殺占比。UD：道具造成的實際傷害。評分使用 ESMO 評分公式，非 HLTV／Valve 官方評級。</p><p>射擊、交戰、致盲、目標與逐回合資料均取本場模擬紀錄。未記錄的欄位顯示「—」；本頁不估算未被記錄的勝率、影響力或經濟效益。</p></details>
   <details className="cs-report-panel" data-testid="cs-report-rewards"><summary>選手成長與入帳明細</summary>{historical?<p>這份歷史戰報未保留入帳明細。</p>:<RewardReceiptPanel receipt={receipt} accent={GC.gold}/>}<p>{isPracticeSource(receipt?.metadata?.matchSource)?'快速練習不列入對戰紀錄':recorded?'已儲存 CS 對戰紀錄':receipt?.ok===false?'結算未完成，尚未寫入對戰紀錄':'正在寫入對戰紀錄'}</p></details>
  </div>
 </div>;
}
