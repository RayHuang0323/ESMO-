import React from 'react';
import {Part,Ray,Move,Spot,sides} from './kit.jsx';

// The first three heroes: spread scales, the second set of footprints, blood that is lent.
function Fins(){
  return sides.map(side=><Move key={side} run={(g,u,s,cell)=>{g.position.x=side*(cell.girth-1)*1.6;g.rotation.z=-side*(.24+amount(u)*.86);}}>
    <Part position={[side*1.7,1.2,-.65]} rotation={[0,.3,side*.4]} scale={[2.35,1.5,.36]} run={(m,u)=>{m.scale.x=Math.max(.01,2.35*amount(u));}} color="#601f24" metal={.3} rough={.6}/>
    {[0,1,2].map(i=><group key={i} position={[side*(.58+i*.88),0,-i*.68]} rotation={[-.32,0,-side*i*.13]}>
      <Part scale={[.55,2.7-i*.36,.26]} color="#952f28" metal={.55} rough={.32}/>
      <Part flat scale={[.22,2.5-i*.34,.1]} position={[side*.17,.3,.15]} color="#ffbf63"/>
    </group>)}
  </Move>);
}
const amount=u=>Math.min(1,u*9,(1-u)*9);
/** `route` = the three footprints on the ground plus .32; a / b on the ground plus 1.2. */
export default function Signals({e,a,b,route}){
  const k=e.kind;
  if(k==='unfold')return <Spot run={(g,u,s,cell)=>{g.position.copy(cell.at);if(Number.isFinite(cell.facing))g.rotation.y=cell.facing;}}><Fins/></Spot>;
  if(k==='trace'){
    if(!route)return null;
    return <>
      <Ray points={route} color="#292150" lineWidth={7} depthWrite={false}/><Ray points={route} color="#a4f4ff" lineWidth={2} renderOrder={1}/>
      <Spot size={1.7} rotation={[0,0,-.22]} run={(g,u)=>{
          const leg=Math.min(route.length-2,Math.floor(u*2)),p=route[leg],q=route[leg+1],f=u*2-leg;
          g.position.set(p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f+1.3,p[2]+(q[2]-p[2])*f);g.rotation.y=Math.atan2(q[0]-p[0],q[2]-p[2]);}}>
        {sides.map(side=><Move key={side} position={[side*.4,1,0]} run={(g,u)=>{g.rotation.x=side*.73*Math.sin(u*4*Math.PI);}}>
          <Part position={[0,-.62,0]} scale={[.23,.8,.26]} color="#766dc9"/>
          <Part shape="box" flat position={[0,-1.12,.24]} scale={[.21,.18,.46]} color="#cceeff"/>
        </Move>)}
        <Part shape="cone" args={[1,2,5]} both position={[0,2.5,-.4]} rotation={[-1.05,0,0]} scale={[.8,1.7,.2]} color="#47458c"/>
        <Part shape="ico" args={[.56]} flat wire position={[0,3,0]} color="#bcfaff"/>
        <Part flat position={[0,1.75,0]} scale={[.76,1.45,.55]} color="#837ae0" opacity={.78}/>
        {sides.map(s=><Part key={s} flat position={[s*.98,1.6,.68]} rotation={[1,0,-s*.5]} scale={[.15,1.75,.24]} color="#ceffff"/>)}
      </Spot>
    </>;
  }
  if(k==='snare'||k==='shatter'){
    const burst=k==='shatter';
    return <Spot position={b}>
      {[0,1,2,3].map(i=><group key={i} rotation={[0,i*Math.PI/2,0]}>
        <Part flat color={burst?'#b4e8ff':'#c69bff'} position={[1.6,-.08,0]} rotation={[0,0,.38]} scale={[.27,1.9,.45]} fade={u=>1-u}
          run={burst?(m,u)=>{m.position.x=1.6+u*3;m.rotation.z=-u;}:null}/>
      </group>)}
    </Spot>;
  }
  // breath and transfuse: a stream from the hero to the one it reaches
  const heal=k==='transfuse',from=[a[0],a[1]+1.8,a[2]],to=[b[0],b[1]+.8,b[2]],lift=heal?3:.7,at=(j,f)=>from[j]+(to[j]-from[j])*f+(j===1?Math.sin(f*Math.PI)*lift:0);
  const path=Array.from({length:15},(_,i)=>[at(0,i/14),at(1,i/14),at(2,i/14)]);
  // Two stout figures side by side would swallow the stream of blood: it passes over their heads (girth is 1 for the detailed models and for the breath).
  return <Move run={(g,u,s,cell)=>{g.position.y=(cell.girth-1)*5;}}>
    <Ray points={path} color={heal?'#148477':'#d54420'} lineWidth={heal?5:10} fade={u=>1-u} depthWrite={false}/>
    <Ray points={path} color={heal?'#a3ffe3':'#ffdf87'} lineWidth={2} fade={u=>1-u} renderOrder={1}/>
    <Spot run={(g,u)=>g.position.set(at(0,u),at(1,u),at(2,u))}><Part args={[.68]} flat color={heal?'#7effef':'#ffbc4c'}/></Spot>
  </Move>;
}
