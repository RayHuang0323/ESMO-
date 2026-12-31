// ============================================================================
//  battle/moba/presentation/mechanics/MechanicEffects.jsx — the dedicated effects of the hero mechanics (TD-128)
//
//  Mounted once in MobaRuntimeView3D for the live battle and for the replay; the private practice page mounts the same component for
//  the one hero it follows. It reads a MechanicTrack (what happened) and the presentation clock of the frame (now), nothing else.
//  · Pausing, 1×/2×/4× and jumping in the replay need no special case: what is on screen is a function of the match time.
//  · React renders only when the set of active effects changes. Every effect hides itself in the same frame in which its time is over.
//  · A match without the mechanics layer has no track: nothing is mounted.
//  · Fog: an effect is hidden with its hero, and with a hidden target. A thing standing in the field is always shown for the own team, and for
//    the other team only where the own team can see the ground (same rule as for minions).
// ============================================================================
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {simToWorld} from '../../map/coordinateMapping.js';
import {useReducedBattleMotion} from '../../render/useReducedBattleMotion.js';
import {diagnosticsEnabled} from '../../render/runtimeDiagnostics.js';
import {inspectMechanics} from './inspect.js';
import {Stage,Warm,createStage} from './kit.jsx';
import Cue,{moves} from './Cue.jsx';
import FieldObject from './FieldObjects.jsx';

/** Most effects at the same time per quality level. A full team fight of ten special heroes reached eight (measured on whole matches). */
export const CUE_LIMIT=Object.freeze({low:5,medium:8,mid:8,high:12});
const repeated=new Set(['volley','breath','cut','recover']);
/** Over the limit the shots that come again every second go first, then the oldest. */
export function chosen(cues,limit){
  if(cues.length<=limit)return cues;
  const keep=new Set([...cues].sort((a,b)=>repeated.has(a.event.kind)-repeated.has(b.event.kind)||b.start-a.start||b.n-a.n).slice(0,limit));
  return cues.filter(c=>keep.has(c));
}
/** Match time of the effects of this frame. */
const castTime=f=>f.mechanicTime??f.presentationTime;
const NONE=Object.freeze({track:null,cues:[],fields:[]});
const stateOf=(o,t)=>o.type==='net'?(o.anchorAt(t)?'tied':'open'):o.type==='wind'?String(o.sideAt(t)):'';
/** Ornaments must never take the match with them: if something here fails, it is reported and the battle goes on without these effects. */
class Safe extends React.Component{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(error){console.error('[MechanicEffects] switched off for this match:',error);}
  render(){return this.state.failed?null:this.props.children;}
}
const seen=(fog,p)=>{const w=simToWorld(p,0);return fog.sources.some(s=>(w.x-s.x)**2+(w.z-s.z)**2<=s.r*s.r);};

/** `practice` = { track, seat, art } of the private practice page: only this hero, ornaments can be switched off. */
function Effects({frameRef,groundRef,quality='high',rateRef=null,practice=null}){
  const reduced=useReducedBattleMotion(),art=practice?.art!==false,seat=practice?.seat??null;
  const source=useRef(practice);source.current=practice;
  const [shown,show]=useState(NONE),now=useRef(NONE);
  const stage=useMemo(createStage,[]),scene=useThree(s=>s.scene),camera=useThree(s=>s.camera);
  useEffect(()=>()=>stage.dispose(),[stage]);
  //  ?diag=1 only (same switch as the other render diagnostics): what is mounted, and a switch to measure the frame time without it.
  useEffect(()=>{
    if(!diagnosticsEnabled())return undefined;
    const look=window.__ESMO_MECHANICS=()=>({...inspectMechanics(scene,frameRef.current),zoom:camera.zoom});
    return ()=>{if(window.__ESMO_MECHANICS===look)delete window.__ESMO_MECHANICS;};
  },[scene,camera,frameRef]);
  const view=useMemo(()=>{
    const rate=()=>rateRef?.current??0,time=cue=>cue.body?frameRef.current.ts:castTime(frameRef.current);
    return {frameRef,groundRef,reduced,art,
      progress:cue=>reduced ? .5 : Math.min(1,Math.max(0,cue.progress(time(cue),rate()))),
      shows(cue){const t=time(cue);return t>=cue.start&&t<cue.end&&t-cue.base<cue.lasts(rate());},
      /** A hero has one posture: of several running effects the newest one gives it, and a flight comes before everything. */
      leads(cue){
        const mine=now.current.cues.filter(c=>c.event.id===cue.event.id&&moves(c.event.kind)&&this.shows(c));
        return (mine.findLast(c=>c.event.kind==='launch')??mine.at(-1))===cue;
      },
      stands(o){
        const f=frameRef.current,t=o.type==='wolf'?f.ts:castTime(f);
        return t>=o.start&&t<o.stop&&(!f.fog||(o.seat[0]==='b')===(f.fog.side==='blue')||seen(f.fog,o.at(t)));
      },
      bites:(o,t)=>now.current.track?.cues.some(c=>c.event.kind==='bite'&&c.event.id===o.seat&&t>=c.start&&t-c.start<c.life)??false,
      // The thrown blade stands in the ground only after its flight.
      arrived(o){const c=now.current.track?.cues.findLast(c=>c.event.kind==='castBlade'&&c.event.id===o.seat&&c.start===o.start);return !c||castTime(frameRef.current)-c.start>=c.lasts(rate());},
    };
  },[frameRef,groundRef,rateRef,reduced,art]);
  useFrame(()=>{
    const f=frameRef.current,was=now.current;
    const track=source.current?source.current.track:f?.mechanics??null,off=typeof window!=='undefined'&&diagnosticsEnabled()&&window.__ESMO_MECHANICS_OFF; // ?diag=1 only: true = no effects, a number = without the one effect of this number
    if(!track&&!was.track)return;
    let next=track?{...NONE,track}:NONE;                             // switched off: no effects, but the prepared shaders stay
    if(track&&off!==true){
      const cast=castTime(f),only=source.current?.seat??null,all=track.active(cast,f.ts,rateRef?.current??0);
      // The practice page shows one hero, but every flying hero has to be in the air.
      const cues=chosen(only===null?all:all.filter(c=>c.event.id===only||c.event.kind==='launch'),CUE_LIMIT[quality]??CUE_LIMIT.high).filter(c=>c.n!==off);
      next={track,cues,fields:track.fieldsAt(cast,f.ts).map(o=>({o,state:stateOf(o,o.type==='wolf'?f.ts:cast)}))};
    }
    if(next.track===was.track&&next.cues.length===was.cues.length&&next.fields.length===was.fields.length
      &&next.cues.every((c,i)=>c===was.cues[i])&&next.fields.every((x,i)=>x.o===was.fields[i].o&&x.state===was.fields[i].state))return;
    now.current=next;show(next);
  },-2);
  if(!shown.track)return null;
  return <Stage.Provider value={stage}><group name="mechanic-effects" key={(art?'a':'b')+(reduced?'r':'m')+shown.track.uid}>
    <Warm/>
    {shown.fields.map(({o,state})=><FieldObject key={'f'+o.n} o={o} state={state} view={view}/>)}
    {shown.cues.map(c=><Cue key={c.n} cue={c} view={view} poseOnly={!art||seat!==null&&c.event.id!==seat}/>)}
  </group></Stage.Provider>;
}
export default function MechanicEffects(props){return <Safe><Effects {...props}/></Safe>;}
