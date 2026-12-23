import React, { useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { csPlanView } from "../../battle/fps/EsportsFPS3D.jsx";
import { csOriginalMapIdentity } from "../../battle/fps/csMapIdentity.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { toFpsRoster } from "../../battle/fps/fpsRoster.js";
import { CS_TEAM_TACTICS, CS_MAPS, FPS_TACTIC_TYPE } from "../../battle/fps/csPrepData.js";
import { GC } from "../../ui/theme.js";
import "./csPremium.css";

const roles = { trade:"接應",overwatch:"觀察",flank:"側翼",aAnchor:"A 定點",aRotate:"A 輪轉",bAnchor:"B 定點",bRotate:"B 輪轉",info:"情報", entry:"突破", support:"支援", lurker:"側翼", awp:"狙擊", rifler:"步槍", igl:"指揮" };
const choice = id => ({ id, type: FPS_TACTIC_TYPE[id] });
const sounds = { enabled:false };
let animate = true;
let motionMedia, audioContext, silenceTimer;
export const skipMotion = () => !animate || (motionMedia ??= window.matchMedia("(prefers-reduced-motion: reduce)")).matches;
function silence() {
  clearTimeout(silenceTimer);
  if (audioContext && audioContext.state !== "closed") void audioContext.close().catch(()=>{});
  audioContext = null;
}
export function cue(confirm = false) {
  if (!sounds.enabled || !window.AudioContext) return;
  try {
    const ctx = audioContext ??= new AudioContext();
    clearTimeout(silenceTimer);
    silenceTimer = window.setTimeout(silence, 500);
    const tone = ctx.createOscillator(), gain = ctx.createGain();
    tone.frequency.value = confirm === true ? 890 : 610;
    gain.gain.value = .035;
    gain.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .075);
    tone.connect(gain).connect(ctx.destination);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    tone.start();
    tone.stop(ctx.currentTime + .08);
  } catch { /* 音效不可中斷選取 */ }
}

const journey = ["出戰","選圖","部署","對陣"];
export function Stage({ step, title }) {
  const [audio,setAudio] = useState(sounds.enabled);
  const [motion,setMotion] = useState(animate);
  const ref = useRef(null);
  React.useEffect(()=>silence, []);
  useGSAP(() => {
    const host = ref.current.closest(".cs-desk,.cs-prep,.cs-pro-report,.cs-hub-v2") ?? ref.current.parentElement;
    host.classList.toggle("cs-still", !motion);
    if (!motion) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const timeline = gsap.timeline({defaults:{ease:"power2.out",clearProps:"transform,opacity"}});
      const groups = [[".cs-title,.cs-versus,.cs-outcome", -15],["[data-entrance]", 0],[".cs-foot", 0]];
      for (const [selector,x] of groups) {
        const items = Array.from(host.querySelectorAll(selector)).slice(0,10);
        if (items.length) timeline.from(items, { x, y:x ? 0 : 12, opacity:.32, duration:.31, stagger:{amount:.23} }, .04);
      }
    });
    return () => media.revert();
  }, { scope:ref,dependencies:[motion],revertOnUpdate:true });
  return <header ref={ref} className="cs-stage">
    <b>ESMO <i>/</i> CS</b>
    {journey[Number(step)-1] ? <ol aria-label="賽前流程">{journey.map((text,i)=>
      <li key={text} aria-current={Number(step)===i+1?"step":undefined}><span><em>0{i+1}</em>{text}</span></li>)}</ol>
      : <strong>{title}</strong>}
    <div>
      <button title={audio?"關閉提示音":"開啟提示音"} aria-label="提示音" aria-pressed={audio} onClick={() => { sounds.enabled = !audio; setAudio(!audio); if(audio) silence(); else cue(); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l6-5v16l-6-5H3Z"/><path d={audio?"M16 8Q20 12 16 16M19 5Q26 12 19 19":"M17 10l5 5m0-5-5 5"}/></svg>
      </button>
      <button title={motion?"關閉介面動態":"開啟介面動態"} aria-label="介面動態" aria-pressed={motion} onClick={() => { animate = !motion; setMotion(animate); cue(); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={motion?"M3 6l7 6-7 6m10-12 7 6-7 6":"M7 5v14M17 5v14"}/></svg>
      </button>
    </div>
  </header>;
}

export function VenueArt({ mapKey, original }) {
  return <span className="cs-art" aria-hidden="true" data-venue={mapKey} data-original={original ? "yes" : "no"}/>;
}

function Field({ field, side, role, name, reference }) {
  const points = field.routes?.[role];
  const ink = side === "ct" ? "#89dcff" : "#ffab62";
  return <svg className="cs-pitch" viewBox="-3 -3 106 106" role="img" aria-label={name + " 場地與 A、B 點"}>
    <g fill="#44576c" stroke="#8195a9" strokeWidth=".25">
      {field.walls.map(({x,y,w,h},i) => <rect key={i} x={x} y={y} width={w} height={h}/>)}
    </g>
    {reference && <polyline points={reference.join(" ")} fill="none" stroke="#c4d8f3" opacity=".8" strokeWidth="1" strokeDasharray=".8 1.7"/>}
    {points && <g fill={ink}>
      <polyline points={points.join(" ")} fill="none" stroke={ink} strokeWidth="1.1" strokeDasharray="2 1"/>
      {<polyline className="cs-trace" pathLength="1" points={points.join(" ")} fill="none" stroke="white" strokeWidth="1.55" />}
      {points.length>1 && <circle cx={points.at(-1)[0]} cy={points.at(-1)[1]} r="3.1" fill="none" stroke={ink} strokeWidth=".85"/>}
      {points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i===0?2.5:1.25} stroke="#101722" strokeWidth=".45"/>)}
    </g>}
    {Object.entries(field.sites).map(([key,p])=><g key={key} transform={`translate(${p.x} ${p.y})`}>
      <circle r="5.2" fill="#111720" stroke={GC.gold} strokeWidth=".65"/>
      <text y="2.3" textAnchor="middle" fill={GC.gold} fontSize="6.5" fontWeight="900">{key.toUpperCase()}</text>
    </g>)}
  </svg>;
}

export const Atlas = React.memo(function Atlas({ map, original }) {
  const field = useMemo(()=>csPlanView(map.key, original?.sceneVersion ?? "major.v1"),[map.key,original]);
  return <span className="cs-atlas">
    <Field field={field} name={original?.name ?? map.name}/>
    <b>{original ? "ESMO 原創" : "經典系列"}</b>
  </span>;
});

export function Board({ planLabel, name, phase, id, opening }) {
  const [side, setSide] = useState("t");
  const [role, setRole] = useState("entry");
  const map = CS_MAPS.find(m=>m.name===name || m.key===name || csOriginalMapIdentity(m.key)?.name===name);
  const original = map && csOriginalMapIdentity(map.key);
  const version = original?.name===name ? original.sceneVersion : "major.v1";
  const players = useProfileStore(s=>s.players);
  const lineup = useProfileStore(s=>s.csLineup);
  const actors = useMemo(()=>toFpsRoster(players,lineup),[players,lineup]);
  const [compare,setCompare] = useState(null);
  React.useEffect(()=>setCompare(null),[map,phase,id,opening]);
  const plans = useMemo(()=>{
    if (!map) return null;
    const read = (key,template)=>csPlanView(map.key,version,phase,side,choice(key),
      choice(phase==="opening"?key:opening),{template,actors});
    const primary = read(id);
    // Deduplicate after scene projection. Some original layouts share CT routes.
    const unique = new Map();
    for (const template of primary.templates) {
      const plan = read(id,template);
      if (!plan || !Object.keys(plan.routes).length) continue;
      const signature = JSON.stringify(plan.routes);
      if (!unique.has(signature) || template===primary.id) unique.set(signature,plan);
    }
    const options = [...unique.values()].filter(p=>p.id!==primary.id);
    const choices = CS_TEAM_TACTICS.map(t=>({id:t.id, routes:read(t.id).routes}));
    return {primary,options,choices};
  },[map,version,phase,side,id,opening,actors]);
  if (!plans) return null;
  const {primary,options,choices} = plans;
  const other = options.find(p=>p.id===compare);
  const field = other ?? primary;
  const keys = Object.keys(field.routes);
  const current = keys.includes(role) ? role : keys[0];
  const route = field.routes[current];
  const same = (a,b)=>a && b && JSON.stringify(a)===JSON.stringify(b);
  const shared = choices.filter(t=>same(t.routes[current],route)).map(t=>t.id.toUpperCase());
  const common = same(primary.routes[current],route);
  const target = p=>({a:"A 點",b:"B 點",mid:"中路"}[p.site] ?? "全區");
  const alternate = options.find(p=>p.site!==primary.site) ?? options[0];
  return <aside className="cs-board" tabIndex={-1} aria-label="路線預覽" data-side={side} onClick={e=>{if(e.target.closest("button")) cue();}}>
    <div><strong>{name}</strong><small>{version==="major.v1"?"經典系列":"ESMO 原創"}</small></div>
    <div className="cs-plan-label" aria-live="polite">{planLabel} · {other?"研究對照":"正式配置預覽"}</div>
    <div className="cs-sides">{[["t","T 進攻"],["ct","CT 防守"]].map(([k,v])=><button key={k} aria-pressed={side===k} onClick={()=>{setSide(k);setCompare(null)}}>{v}</button>)}</div>
    <div className="cs-study">
      <button aria-pressed={!other} onClick={()=>setCompare(null)}>計畫 1 · {target(primary)}</button>
      <button aria-pressed={!!other} disabled={!alternate} onClick={()=>setCompare(alternate?.id)}>計畫 2 · {alternate?"唯讀":"無異案"}</button>
      {other && <select aria-label="研究目標" value={other.id} onChange={e=>setCompare(e.target.value)}>
        {options.map((p,i)=><option value={p.id} key={p.id}>{target(p)} · {i+1}</option>)}
      </select>}
    </div>
    {other && <small className="cs-study-note">只供比較，不帶入對戰。{common?"此職位路線相同。":"灰線為計畫 1。"}</small>}
    <details className="cs-five"><summary>五人分工　{other?"研究配置":"出戰名單"}　·　{field.assignments.length} 人</summary>
      {field.assignments.length===0 && <small>名單未齊，僅顯示職位路線。</small>}
      {field.assignments.map((a,i)=><button key={i} disabled={!a.route} onClick={()=>setRole(a.route)}>
        <b>{a.name}</b><span>{roles[a.role]} → {roles[a.route] ?? "無路線"}</span>
        <span>{a.route ? field.routes[a.route].length+" 路點":"—"}</span></button>)}
      <small>依開局職責配線，指揮協同或職位缺線時可能改走其他路線。</small>
    </details>
    <Field key={[side,current,id,phase,field.id].join("/")} field={field} side={side} role={current} name={name}
      reference={other && !common ? primary.routes[current] : null}/>
    <div>{keys.map(k=><button key={k} aria-pressed={k===current} onClick={()=>setRole(k)}>{roles[k] ?? k}</button>)}</div>
    <p aria-live="polite">{roles[current]} · {route?.length ?? 0} 個路點　{shared.length>1 ? shared.join("、")+" 共線" : shared.length ? shared[0]+" 路線" : "地圖戰術庫"}</p>
    <small>大圓起步，外圈終點。{phase==="post-plant"?"安包後依實際位置及剩餘時間調整。":"此為職位預覽，實際行動以回放為準。"}</small>
  </aside>;
}
