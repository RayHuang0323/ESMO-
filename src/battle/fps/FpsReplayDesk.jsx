import React, { forwardRef, memo, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { GC } from '../../ui/theme.js';
import { RadarTerrain } from './FpsTacticalRadar.jsx';
import { clipStart, replayRounds, roundPlayerReview, roundTrace, spectatorClips } from './fpsSpectator.js';
import './fpsReplayDesk.css';

const clock = sec => {
  const tenths = Math.floor(sec*10);
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+(tenths%10 ? '.'+tenths%10 : '');
};
const line = points => points.map(p => p.x+','+p.y).join(' ');
const playerName = player => player.name || player.playerName || player.id;

function RoundMap({ frames, info, map, library, onMoment, follow, pausedAt }) {
  const players=frames[info.fi].players;
  const [layer, setLayer] = useState('both');
  const [id, choose] = useState(null);
  const player = players.find(p => p.id === id) || players[0];
  const trace = useMemo(() => player && roundTrace(frames, info.rnd, player.id, info.fi), [frames, info, player]);
  if (!trace) return <p>這回合沒有可用的位置紀錄。</p>;
  const { points, cells, plan, moments, stages, last } = trace;
  const { recorded, stats, opening }=roundPlayerReview(info,player,library);
  const score=stats||last;
  const showPlan = plan.length && layer !== 'actual';
  const showTrace = !plan.length || layer !== 'plan';
  const peak = Math.max(1,...cells.map(c=>c.count));
  return <div className="cs-film-map">
    {points.length > 0 && <svg role="img" aria-label={playerName(player)+' 本回合移動熱區'} viewBox="0 0 100 100">
      <RadarTerrain map={map}/>
      {showTrace && cells.map(c => <rect key={c.x+','+c.y} x={c.x} y={c.y} width="5" height="5" rx="1"
        fill={GC.blue} opacity={.15+.75*Math.sqrt(c.count/peak)}><title>{c.count} 筆位置</title></rect>)}
      {showTrace && trace.segments.map((segment,i)=><polyline key={i} points={line(segment)} fill="none" stroke={GC.green} strokeWidth="1.1"/>) }
      {Boolean(showPlan) && <polyline points={line(plan)} fill="none" stroke={GC.gold} strokeWidth=".75" strokeDasharray="2 1.5"/>}
      {showTrace && <circle cx={points[0].x} cy={points[0].y} r="1.6" fill={GC.green}/> }
    </svg>}
    <div>
      <select aria-label="分析選手" value={player.id} onChange={e=>choose(players[e.target.selectedIndex].id)}>
        {players.map(p=><option value={p.id} key={p.id}>{p.side?.toUpperCase()} · {playerName(p)}</option>)}
      </select>
      <p className="cs-film-call">當局開局　<b>{opening||'未記錄'}</b></p>
      {score && [score.k,score.d,score.a].every(Number.isFinite) &&
        <div className="cs-film-stats">
          <div><small>{recorded?'本回合':'最後快照'} · 擊殺 / 死亡 / 助攻</small>
            <strong>{score.k} / {score.d} / {score.a}</strong></div>
          {Number.isFinite(stats?.dmg) && <div><small>本回合傷害</small><strong>{stats.dmg}</strong></div>}
        </div>}
      {points.length ? <>
        {plan.length > 0 && <div className="cs-film-row" role="group" aria-label="路線圖層">
          {[['both','對照'],['plan','計畫'],['actual','實際']].map(([key,text])=>
            <button type="button" key={key} aria-pressed={key===layer} onClick={()=>setLayer(key)}>{text}</button>)}
        </div>}
        {showTrace && <div style={{color:GC.green}}>● {info.hasStart?'起點':'首筆位置'} ━ 實際移動</div>}
        {(!plan.length || showPlan) && <div style={{color:GC.gold}}>{plan.length ? '┄ 首筆路線計畫 · '+clock(trace.planTime) : info.hasStart?'未記錄路線計畫':'未保存開局畫面'}</div>}
        {showTrace && <div style={{color:GC.blueL}}>▦ 存活位置 {points.length} 筆 · 越亮越密集</div>}
      </> : <p>沒有存活位置紀錄</p>}
    </div>
    <div className="cs-film-moments">
      <strong>個人關鍵時刻</strong>
      {stages.length>0 && <small>已記錄 {stages.length} 次戰術階段事件，點選時間可回看。</small>}
      {!stages.length && !!moments.length && <small>本回合未記錄此選手的戰術調整，僅列實際事件。</small>}
      {!moments.length && !stages.length && <span>沒有可定位的個人事件</span>}
      {[...stages,...moments].sort((a,b)=>a.fi-b.fi).map((event,i)=>{
        const start=clipStart(frames,event.fi);
        const canFollow=frames[start].players.some(p=>p.id===player.id && !p.dead);
        return <div key={i} className="cs-film-action">
          <button type="button" aria-current={pausedAt===event.fi?'time':undefined} onClick={()=>onMoment(event,false)}>
            <b>{clock(event.sec)}</b>　{event.label}
            {event.reason && <small>{event.reason}</small>}
          </button>
          {canFollow && <button type="button" aria-label={'跟拍 '+playerName(player)+' '+clock(event.sec)}
            onClick={()=>follow(player.id,start)}>跟拍</button>}
        </div>;
      })}
    </div>
  </div>;
}

function FpsReplayDesk({ sim, map, round, library, seek, setPlaying, follow, field, pausedAt }, ref) {
  const [open, setOpen] = useState(false);
  const section=useRef(null);
  useImperativeHandle(ref,()=>({
    open(){
      setOpen(true);
      section.current?.focus({preventScroll:true});
      section.current?.scrollIntoView({block:'start'});
    }
  }),[]);
  const showField=()=>field.current?.scrollIntoView({block:'center'});
  const clips = useMemo(() => spectatorClips(sim.frames,sim.highlights), [sim]);
  const rounds=useMemo(()=>replayRounds(sim.frames,sim.roundHist),[sim]);
  const info=rounds.find(row=>row.rnd===round);
  const current = useMemo(() => clips.filter(c=>c.round===round), [clips,round]);
  const jump = (clip, play) => {
    if (!clip) return;
    seek(play ? clip.start : clip.fi);
    setPlaying(play);
    if(play)showField();
  };
  return <section ref={section} tabIndex={-1} className="cs-film" aria-label="重播分析" style={{
    '--film-panel':GC.card,'--film-tile':GC.card2,'--film-edge':GC.line,'--film-ink':GC.blueL,'--film-gold':GC.gold
  }}>
    <div className="cs-film-row">
      <select className="cs-film-round" aria-label="跳至回合" value={round}
        onChange={event=>jump(rounds[event.target.selectedIndex],false)}>
        {rounds.map(item=><option key={item.rnd} value={item.rnd}>R{item.rnd+1}{item.hasStart?'':' · 片段'}</option>)}
      </select>
      {clips.length > 0 && <select value="" aria-label="全場精彩片段" title="提前最多 3 秒播放" onChange={e=>jump(clips[e.target.selectedIndex-1],true)}>
        <option value="" disabled>精彩片段 · {clips.length}</option>
        {clips.map((c,i)=><option key={i} value={i}>R{c.round+1}　{clock(c.sec)}　{c.label}</option>)}
      </select>}
      {open && <button type="button" onClick={showField}>回到畫面</button>}
      <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'收起分析':'回合分析'}</button>
    </div>
    {open && info && <>
      <div className="cs-film-strip" aria-label="回合精彩標記">
        {current.length ? current.map((c,i)=><button key={i} type="button" aria-current={pausedAt===c.fi?'time':undefined} onClick={()=>jump(c,false)}>
          <b>{clock(c.sec)}</b>　{c.label}
        </button>) : '本回合沒有精彩標記'}
      </div>
      <small>按事件暫停在該幀，跟拍最多提前 3 秒。時間從回合開始起算。</small>
      <RoundMap frames={sim.frames} info={info} map={map} library={library} onMoment={jump} follow={follow} pausedAt={pausedAt}/>
    </>}
  </section>;
}

// 播放時僅換回合、切換播放狀態或換檔時更新，不隨每個快照重畫整排事件。
export default memo(forwardRef(FpsReplayDesk));
