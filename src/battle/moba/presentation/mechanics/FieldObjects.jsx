// Things that stand in the field by themselves: the hunting wolf, the hexagonal net, the mirror or thrown blade, the wind circle.
import React,{memo,useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {simToWorld,scaleLen} from '../../map/coordinateMapping.js';
import {worldPerPixel} from '../../skills/skillReadability.js';
import {Cell,Part,Ray,Move,sides} from './kit.jsx';
import {readableScale} from './Cue.jsx';
import HuntRig from './HuntRig.jsx';

const Facet=({at,scale,turn=[0,0,0],color,...props})=><Part position={at} rotation={turn} scale={scale} rough={.76} color={color} {...props}/>;

/** Simple wolf, drawn until the rigged one is there (or when its file cannot be loaded). */
function PaperWolf({pose,trim}){
  const fur='#485569',silver='#d3e1ee',gait=()=>pose.current.windup?0:Math.sin(pose.current.t*13);
  return <Move run={g=>{const c=pose.current.windup;g.position.y=1.15+.1*Math.abs(gait())-.23*c;g.rotation.x=.17*c;}}>
    <Facet at={[0,0,0]} scale={[.66,.79,1.65]} color={fur}/>
    <Facet at={[0,.32,.74]} scale={[.8,1,1]} color={silver}/>
    <Facet at={[0,.82,1.4]} scale={[.61,.65,.77]} color={fur}/>
    <Facet at={[0,.65,1.96]} scale={[.38,.3,.59]} color={silver}/>
    <Facet at={[0,.63,2.35]} scale={[.2,.18,.2]} color="#131927"/>
    <Facet at={[0,.3,-1.62]} scale={[.34,.43,1.16]} turn={[.5,0,0]} color={silver} run={m=>{m.rotation.y=.2*gait();}}/>
    {sides.map(k=><group key={k}>
      <Facet at={[.38*k,1.27,1.22]} scale={[.23,.56,.29]} turn={[0,0,-.32*k]} color={fur}/>
      <Facet at={[.42*k,.91,1.69]} scale={[.12,.1,.19]} color={trim}/>
      {sides.map(z=><Facet key={z} at={[.38*k,-.63,z*.86]} scale={[.24,.82,.31]} color={fur} run={m=>{m.rotation.x=gait()*k*z*.65;}}/>)}
    </group>)}
  </Move>;
}
function Wolf({o,view,cell,place}){
  const pose=useRef({t:0,windup:0,attacking:false,moving:false}),shift=useRef(),trim=o.seat[0]==='b'?'#42caff':'#ff9273';
  // The announced line of the next leap.
  const line=(u,i,out)=>{const {intent}=cell;const p=intent&&place(i?intent.end:intent.from,.6);out[0]=p?p[0]:0;out[1]=p?p[1]:-50;out[2]=p?p[2]:0;};
  return <>
    <Move run={(g,u,k)=>{
      const f=view.frameRef.current,t=f.ts,at=o.at(t),intent=cell.intent=o.intentAt(t),hero=id=>f.heroes.find(h=>h.id===id)?.position;
      const goal=intent?.end??hero(o.targetAt(t))??at,dx=goal.x-at.x,dy=goal.y-at.y,own=hero(o.seat)??at,near=Math.hypot(dx,dy);
      const windup=intent?Math.min(1,Math.max(.35,1-(intent.at-t)*1.3)):0;
      g.position.set(...place(at));g.rotation.y=near<.1?Math.atan2(at.x-own.x,at.y-own.y):Math.atan2(dx,dy);g.scale.setScalar(1.55*k);
      Object.assign(pose.current,{t,windup,attacking:view.bites(o,t),moving:o.moving(t)});
      if(shift.current)shift.current.position.z=Math.min(0,scaleLen(near)/1.55-2.35)-.48*windup;
    }}>
      <group ref={shift}>
        <HuntRig pose={pose} reduced={view.reduced} trim={trim} fallback={<PaperWolf pose={pose} trim={trim}/>}/>
        <Part shape="box" args={[1.9,.15,.24]} flat position={[0,4,0]} color={trim}/>
      </group>
    </Move>
    {view.art&&<Move run={g=>{g.visible=!!cell.intent;}}><Ray count={2} morph={line} color="#ffca77" lineWidth={2}/></Move>}
  </>;
}
function Mirror({o,view,place}){
  return <Move position={place(o.end,2.2)} rotation={[0,0,.15]} run={(g,u,k)=>{
      const f=view.frameRef.current,own=f.heroes.find(h=>h.id===o.seat)?.position;g.scale.setScalar(k);
      if(own)g.rotation.y=Math.atan2(own.x-o.end.x,own.y-o.end.y);
      g.visible=!o.blade||view.arrived(o);}}>
    {o.blade?sides.map(s=><Facet key={s} at={[s*.48,0,0]} scale={[.48,2.7,.42]} turn={[0,0,-s*.4]} color="#e0f8ff"/>):<>
      <Facet at={[0,0,0]} scale={[1.8,2.8,.6]} color="#dfb361"/>
      <Facet at={[0,0,0]} scale={[1.54,2.54,.82]} color="#8fcfe9"/>
      {view.art&&sides.map(k=><Facet key={k} at={[2*k,0,0]} scale={[.34,1.82,.38]} turn={[0,0,-.25*k]} color="#f9e9bc"/>)}
    </>}
  </Move>;
}
const ringPoint=(place,c,r,u)=>place({x:c.x+r*Math.cos(u),y:c.y+r*Math.sin(u)},.38);
function Net({o,anchor,place}){
  return <>
    <Ray points={Array.from({length:7},(_,i)=>ringPoint(place,o.end,o.r,i*Math.PI/3))} color="#f7c986" lineWidth={2}/>
    {anchor&&<>
      {[0,2,4].map(i=><Ray key={i} points={[ringPoint(place,o.end,o.r,i*Math.PI/3),place(anchor,1.8)]} color="#ffe2ba" lineWidth={1.4}/>)}
      <Move position={place(anchor,1.6)} run={(g,u,k)=>g.scale.setScalar(k)}><Facet at={[0,0,0]} color="#efb954" scale={[1.3,2.4,1.3]}/></Move>
    </>}
  </>;
}
function Wind({o,side,place}){
  return [0,1,2].map(i=><group key={i}>
    <Ray points={Array.from({length:14},(_,j)=>ringPoint(place,o.end,o.r,(i*2.094+j*.1)*side))} color="#baffd6" lineWidth={2}/>
    <Move position={ringPoint(place,o.end,o.r,(i*2.094+1.3)*side)} run={(g,u,k)=>g.scale.setScalar(k)}><Facet at={[0,.5,0]} scale={[.44,.8,scaleLen(.65)]} color="#66ccad"/></Move>
  </group>);
}
/** `state` = what of the object changes its shape (net tied to an anchor, wind turned round); everything else is animated. */
export default memo(function FieldObject({o,state,view}){
  const root=useRef(),cell=useMemo(()=>({acts:[],u:.5,k:1,intent:null}),[]);
  const place=useMemo(()=>(p,h=.13)=>{const {x,z}=simToWorld(p);return [x,(view.groundRef.current?.(x,z)??0)+h,z];},[]);
  useFrame(({camera,size})=>{
    if(!root.current)return;
    root.current.visible=view.stands(o);
    if(!root.current.visible)return;
    cell.k=readableScale(worldPerPixel(camera,size.height),o.type);
    for(const act of cell.acts)act(.5,cell.k,cell);
  },-1);
  const drawn=o.type==='wolf'?<Wolf o={o} view={view} cell={cell} place={place}/>:o.type==='mirror'?<Mirror o={o} view={view} place={place}/>
    :!view.art?null:o.type==='net'?<Net key={state} o={o} anchor={state==='tied'?o.anchor:null} place={place}/>:<Wind key={state} o={o} side={+state} place={place}/>;
  return <Cell.Provider value={cell}><group ref={root} visible={false} name="mechanic-field" userData={{mechanic:{seat:o.seat,type:o.type,t:o.start}}}>{drawn}</group></Cell.Provider>;
},(p,n)=>p.o===n.o&&p.state===n.state&&p.view===n.view);
