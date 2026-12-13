import React, { useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { csPlanView } from "../../battle/fps/EsportsFPS3D.jsx";
import { csOriginalMapIdentity } from "../../battle/fps/csMapIdentity.js";
import { CS_MAPS, FPS_TACTIC_TYPE } from "../../battle/fps/csPrepData.js";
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

function Field({ field, side, role, name }) {
  const points = field.routes?.[role];
  const ink = side === "ct" ? "#89dcff" : "#ffab62";
  return <svg className="cs-pitch" viewBox="-3 -3 106 106" role="img" aria-label={name + " 場地與 A、B 點"}>
    <g fill="#44576c" stroke="#8195a9" strokeWidth=".25">
      {field.walls.map(({x,y,w,h},i) => <rect key={i} x={x} y={y} width={w} height={h}/>)}
    </g>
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
  const field = useMemo(()=>map && csPlanView(map.key,version,phase,side,choice(id),choice(opening)),[map,version,phase,side,id,opening]);
  if (!field) return null;
  const keys = Object.keys(field.routes);
  const current = keys.includes(role) ? role : keys[0];
  const route = field.routes[current];
  return <aside className="cs-board" tabIndex={-1} aria-label="路線預覽" data-side={side} onClick={e=>{if(e.target.closest("button")) cue();}}>
    <div><strong>{name}</strong><small>{version==="major.v1"?"經典系列":"ESMO 原創"}</small></div>
    <div className="cs-plan-label" aria-live="polite">{planLabel} · 基礎路線</div>
    <div>{[["t","T 進攻"],["ct","CT 防守"]].map(([k,v])=><button key={k} aria-pressed={side===k} onClick={()=>setSide(k)}>{v}</button>)}</div>
    <Field key={[side,current,id,phase].join("/")} field={field} side={side} role={current} name={name}/>
    <div>{keys.map(k=><button key={k} aria-pressed={k===current} onClick={()=>setRole(k)}>{roles[k] ?? k}</button>)}</div>
    <p aria-live="polite">{route ? `${roles[current] ?? current} · ${route.length} 個路點 · 實心大圓起步，外圈為終點` : "這個配置沒有完整路點"}</p>
    <small>虛線為預定路線，實戰會依局勢調整。{field.type !== FPS_TACTIC_TYPE[id] ?
      "這一側採用替代配置。" : "部分戰術共用路線。"}</small>
  </aside>;
}
