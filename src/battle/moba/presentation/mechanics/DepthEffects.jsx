import React from 'react';
import {scaleLen} from '../../map/coordinateMapping.js';
import {Part,Ray,Move,Spot,sides,along} from './kit.jsx';
import Signature from './Signature.jsx';

// Spectator ornaments use a warm magazine, violet marks and mint links.
// All durations come from match time, so scrubbing cannot leave a model airborne.
function Feather({side,index,open}){
  return <Move position={[side*.52,0,-index*.4]} run={(g,u)=>{g.rotation.z=side*(.35+open(u)*(.68+index*.18));}}>
    <Part position={[0,2,0]} scale={[.7,3.4-index*.36,.17]} color="#1a476e" metal={.6} rough={.3}/>
    <Part flat position={[side*.34,2.4,.09]} scale={[.17,2.8-index*.33,.1]} color="#9cedfa"/>
  </Move>;
}
function Sail({side}){
  // The leading edge banks while the inner vanes trail along local -Z.
  return <Move run={(g,u)=>{g.rotation.z=side*(.46-.58*Math.sin(Math.PI*u)+.15*Math.sin(u*6*Math.PI));}}>
    {[0,1,2,3,4].map(i=><group key={i} position={[side*(3.7-.47*i),.25-i*.12,.5-i*.94]} rotation={[0,side*(.25+.15*i),side*.14]}>
      <Part scale={[3.9-i*.38,.38,.98]} color={i%2?'#24628b':'#194462'} rough={.52}/>
      <Part flat position={[side*.4,.24,.14]} scale={[3.7-i*.38,.13,.24]} color={i===0?'#fff2cd':'#94e6fc'}/>
    </group>)}
  </Move>;
}
const Shards=({color,count,radius})=>Array.from({length:count},(_,i)=><group key={i} rotation={[0,i*Math.PI*2/count,0]}>
  <Part flat color={color} position={[1,1,0]} scale={[.35,1.8,.35]} rotation={[0,0,.42]} run={(m,u)=>{m.position.x=radius(u);}}/>
</group>);
/** The same line, but at least `least` long: a hit at arm's length would be a dot inside the figure. `across` = turned by a quarter. */
const reach=(a,b,least,across)=>{
  const d=Math.hypot(b[0]-a[0],b[2]-a[2]);if(d>=least)return [a,b];
  const [p,q]=d>.01?[(b[0]-a[0])/d,(b[2]-a[2])/d]:[.7,.7],[x,z]=across?[-q,p]:[p,q],m=[(a[0]+b[0])/2,(a[2]+b[2])/2];
  return [[m[0]-x*least/2,a[1],m[1]-z*least/2],[m[0]+x*least/2,b[1],m[1]+z*least/2]];
};
const arch=(a,b,h)=>Array.from({length:15},(_,i)=>a.map((v,j)=>v+(b[j]-v)*i/14+(j===1?h*Math.sin(Math.PI*i/14):0)));
/** Keeps a group on the hero the cue belongs to (Cue.jsx writes `cell.at` every frame). */
const follow=(g,u,k,cell)=>g.position.copy(cell.at);

/** The picture of one report. a / b = where it started and where it went, on the ground plus 1.2; stand = where the hero stood. */
export default function DepthEffects({e,a,b,stand}){
  const k=e.kind,heading=Math.atan2(b[0]-a[0],b[2]-a[2]);
  if(k==='castBlade'||k==='reel')return <Spot rotation={[0,heading,.24]} run={(g,u)=>{
      const t=k==='reel'?u*u:1-(1-u)**2;along(g,a,b,t,Math.sin(Math.PI*t)*(k==='reel'?.5:3));g.rotation.y=heading+u*2*Math.PI;}}>
    {sides.map(s=><group key={s} rotation={[0,s*Math.PI/2,0]}>
      <Part shape="cone" args={[.46,2.4,4]} position={[0,0,1]} rotation={[Math.PI/2,0,0]} color="#e1faff" glow="#37536a"/>
      <Ray points={[[0,0,2.1],[.6,0,.42],[0,0,0]]} color="#f6c268" lineWidth={2}/>
    </group>)}
  </Spot>;
  if(k==='thread'||k==='eraseRune')return <Move position={b} rotation={[0,heading,0]} run={(g,u,s)=>g.scale.setScalar(Math.max(.01,s*(k==='thread'?1:1-u)))}>
    {sides.map(s=><Ray key={s} points={e.seal==='W'?[[s*1.6,0,-1],[0,0,.6],[s*1.6,0,2]]:[[0,0,-2],[s*2,0,0],[0,0,2]]} lineWidth={3} color="#f3de97"/>)}
  </Move>;
  // The tail wind starts and ends where the hero stands, so there is no line to draw: three gusts turn once around him and draw in at the end.
  if(k==='tailwind'&&Math.hypot(b[0]-a[0],b[2]-a[2])<.5)return <Spot run={(g,u,s,cell)=>{follow(g,u,s,cell);g.rotation.y=u*2*Math.PI;g.scale.multiplyScalar(Math.max(.01,Math.min(1,4-4*u)));}}>
    {[0,1,2].map(i=><Part key={i} shape="torus" args={[1.7,.11,4,14,1.7]} flat color="#aefbdd" position={[0,i*.8-1.7,0]} rotation={[Math.PI/2,0,i*2.1]}/>)}
  </Spot>;
  // Hits at arm's length (the teeth of the wolf, the knot, the push of the landing): the line lies across the body, not at its feet.
  // The wolf can hit and bite in the same moment: the two lines cross.
  if(['bite','huntWolf','knotted','scatter'].includes(k))return <Ray points={reach(a,b,4.6,k==='bite').map(([x,y,z])=>[x,y+1.8,z])} color={k==='knotted'?'#ffd897':'#aefbdd'} lineWidth={6} fade={u=>1-u*u}/>;
  if(['bend','extract','press','returnFire','carve','tailwind'].includes(k)){
    const gold=['extract','press'].includes(k),c=gold?'#ffd897':k==='bend'?'#98dbff':'#aefbdd';
    return <>
      {/* the short dash of carve ends under the hero: the slim model leaves it visible, the stout figure would hide it */}
      <Ray points={[a,b]} color={c} lineWidth={k==='carve'||k==='tailwind'?2:6} fade={u=>1-u} run={k==='carve'?(line,u,s,cell)=>{const stout=cell.girth>1;line.material.depthTest=!stout;line.material.linewidth=stout?4:2;}:undefined}/>
      {k==='extract'&&[1,-1].map(s=><Ray key={s} points={[a,a.map((x,i)=>(x+b[i])/2+(i===1?s*2:0)),b]} color={c} lineWidth={3}/>)}
    </>;
  }
  if(k==='eject'||k==='contest')return <Move rotation={[0,heading,0]} run={(g,u,s)=>{
      const travel=k==='contest'?1:Math.min(1,u*6);along(g,a,b,travel,3*Math.sin(Math.PI*travel));
      g.rotation.z=k==='contest'?1.5:.45+travel*Math.PI*2;g.scale.setScalar(Math.max(.01,s*(k==='contest'?1-u:1)));}}>
    <Part shape="rod" args={[.54,.55,2.3,8]} color="#edac42" metal={.55}/>
    <Part shape="rod" args={[.37,.37,.4,8]} flat position={[0,1.2,0]} color="#302533"/>
    <Part shape="rod" args={[.68,.68,.25,8]} flat position={[0,-1,0]} color="#ffedaa"/>
  </Move>;
  if(k==='cut'||k==='recover')return <Ray points={[a,b]} lineWidth={2} color="#ffd68b" fade={u=>1-u}/>;
  if(k==='forecast'||k==='rewind'){
    // The forecast circle is the real reach of five units, so it is never enlarged.
    const r=k==='forecast'?scaleLen(5):6,wide=k==='forecast'?()=>1:u=>Math.max(.01,1-u);
    return <Move position={b} run={(g,u)=>{g.rotation.y=-u*Math.PI*2;}}>
      <Part shape="ring" args={[r-.22,r+.05,48]} flat both color="#ffe09a" rotation={[-Math.PI/2,0,0]} run={(m,u)=>{const s=wide(u);m.scale.set(s,s,1);}}/>
      {Array.from({length:12},(_,i)=><group key={i} rotation={[0,i*Math.PI/6,0]}>
        <Part shape="box" flat color="#fff0b5" position={[r,.24,0]} scale={[i%3 ? .45:1.3,.28,.2]} run={(m,u)=>{m.position.x=r*wide(u);}}/></group>)}
      <Part shape="box" flat color="#fffce1" position={[r/2,.36,0]} scale={[r,.21,.16]} run={(m,u)=>{m.position.x=r*wide(u)/2;m.scale.x=r*wide(u);}}/>
      <Spot>{sides.map(i=><Part key={i} shape="cone" args={[2.1,3.2,5]} position={[0,5+i*1.6,0]} rotation={[i>0?Math.PI:0,0,0]} color="#ffce74" glow="#9d5727"/>)}</Spot>
    </Move>;
  }
  if(['anchor','returnHome','seal'].includes(k))return <>
    <Spot position={b} size={1.95}>
      {sides.map(s=><Part key={s} position={[s*1.7,2,0]} scale={[.38,3,.55]} rotation={[0,0,s*.2]} run={k==='seal'?(m,u)=>{m.rotation.z=s*u;}:null} color="#bd97fa" glow="#632fa5"/>)}
      <Part shape="torus" args={[1.7,.18,6,20,Math.PI*1.8]} flat position={[0,2.5,0]} scale={[1,1.4,1]} color="#ebcaff"/>
    </Spot>
    {k==='returnHome'?<Ray points={arch(a,b,5)} color="#eac7ff" lineWidth={4}/>:<Ray points={[a,b]} dashed dashSize={.7} gapSize={.6} color="#cdaaff" lineWidth={2}/>}
  </>;
  if(k==='rail'||k==='pin'){
    const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1;
    return <>
      {sides.map(s=><Move key={s} run={(g,u)=>{const d=s*(k==='pin'?4*(1-u):2.5);g.position.set(d*dz/len,0,-d*dx/len);}}>
        <Ray color="#ffdc5b" lineWidth={3} points={Array.from({length:11},(_,i)=>{const d=i%2?.34:-.34;return [a[0]+dx*i/10+d*dz/len,a[1]+1.5,a[2]+dz*i/10-d*dx/len];})}/>
      </Move>)}
      <Spot position={b}>{sides.map(s=><Ray key={s} points={[[4*s,7,0],[1.4*s,5,.1],[3*s,5,.1],[0,0,0]]} color="#ffde65" lineWidth={3}/>)}</Spot>
    </>;
  }
  if(k==='inscribe'||k==='invoke')return <>
    <Spot position={a} size={1.9} run={(g,u,s,cell)=>{if(k==='inscribe')follow(g,u,s,cell);g.rotation.y=u*3;}}>
      <Ray points={[[2,2,0],[-1,2,1.73],[-1,2,-1.73],[2,2,0]]} color="#9dffef" lineWidth={2}/>
      {[0,1,2].map(i=><group key={i} rotation={[0,i*2.0944,0]}><Part shape="box" position={[2,2,0]} rotation={[0,0,.76]} scale={[.9,.9,.2]} color="#4bc3c5" glow="#137e80"/></group>)}
    </Spot>
    {k==='invoke'&&<><Ray points={[a,b]} lineWidth={8} color="#182233" depthWrite={false}/><Ray points={[a,b]} lineWidth={5} color="#66fff0" renderOrder={1}/></>}
  </>;
  if(k==='possess'){
    if(e.stance==='bow')return <>
      <Spot position={a} rotation={[0,heading,0]}>
        <Ray points={[[-4,2,0],[-2,2,1.6],[0,2,2],[2,2,1.6],[4,2,0]]} color="#d8bfff" lineWidth={4}/>
        <Ray count={3} color="#efdcff" lineWidth={2} morph={(u,i,out)=>{out[0]=(i-1)*4;out[1]=2;out[2]=i===1?-2+Math.min(1,u*2.25)*4:0;}}/>
      </Spot>
      <Spot rotation={[0,heading,0]} run={(g,u)=>along(g,a,b,Math.min(1,u*2.25))}>
        <Part shape="cone" args={[.72,3,5]} position={[0,2,0]} rotation={[Math.PI/2,0,0]} color="#e3cdff" glow="#873098"/>
        <Ray points={[[0,2,0],[0,2,-5]]} lineWidth={4} color="#ab91ff"/>
      </Spot>
    </>;
    return <Spot position={stand} rotation={[0,heading,0]}>
      {sides.map(s=><Move key={s} run={(g,u)=>{g.rotation.y=s*(1-u)*1.35;}}>
        <Ray points={[[s*3,3,-3],[s*4,2,0],[s*2,1,3],[0,1,4]]} color="#e6cdff" lineWidth={5}/>
        <Part position={[s*2,2,2]} rotation={[0,s*.7,0]} scale={[.7,.01,.8]} run={(m,u)=>{m.scale.y=Math.max(.01,3*Math.sin(Math.PI*u));}} color="#9570c7" metal={.5}/>
      </Move>)}
    </Spot>;
  }
  if(k==='mantle'||k==='remnant')return <Spot position={b} size={1.6} run={k==='mantle'?follow:null}>
    {sides.map(s=><Part key={s} position={[s*1.25,1.1,0]} rotation={[0,0,s*(e.stance==='bow'?.85:.18)]} scale={[.65,2.4,.48]} color="#b99eff" glow="#683b9b"/>)}
    <Part shape="ico" args={[.85,0]} flat wire position={[0,2,0]} color="#e9faff"/>
  </Spot>;
  if(k==='launch')return <>
    {e.crossing!=null?<Spot rotation={[0,heading,0]} size={1.45} run={follow}>{sides.map(side=><Sail key={side} side={side}/>)}</Spot>
      :<Spot rotation={[0,heading,0]} size={[2.25,1.8,1.6]} run={(g,u,s,cell)=>{follow(g,u,s,cell);g.rotation.x=.35*Math.cos(Math.PI*u);}}>
        {sides.map(side=><Move key={side} run={(g,u)=>{g.rotation.z=-side*(1.05+.4*Math.sin(u*Math.PI));}}>
          <Part position={[0,2,-.5]} scale={[.68,2.9,.27]} color="#12385f"/>
          <Part flat position={[0,4.3,-.5]} scale={[.16,1.9,.19]} rotation={[.66,0,0]} color="#c3f6ff"/>
        </Move>)}
        {sides.flatMap(side=>[0,1,2,3].map(i=><Feather key={side+':'+i} side={side} index={i} open={u=>.45+Math.sin(Math.PI*u)*.765}/>))}
      </Spot>}
    <Spot position={b}><Shards color="#aef4ff" count={4} radius={u=>3.4-u}/></Spot>
    <Ray points={arch(a,b,8.5)} dashed dashSize={1.4} gapSize={.8} color="#83dffc" lineWidth={2}/>
    <Spot position={b} rotation={[0,heading,0]}>
      {sides.map(side=><Ray key={side} count={3} color="#f4fcff" lineWidth={3} morph={(u,i,out)=>{out[0]=side*(i===1?2-u:4);out[1]=.1;out[2]=(i-1)*3;}}/>)}
    </Spot>
  </>;
  if(k==='reload')return <Spot run={follow}>{[0,1,2,3,4,5].map(i=><Part key={i} shape="rod" args={[.19,.24,1.1,6]} flat color="#534431" position={[i*.6-1.5,2.8,0]} rotation={[0,0,-.3]}
    own run={(m,u)=>m.material.color.set(u*6>i?'#ffcc78':'#534431')}/>)}</Spot>;
  if(k==='link')return <>
    <Move run={(g,u,s,cell)=>{
      const {at,to}=cell;g.position.set((at.x+to.x)/2,(at.y+to.y)/2-.6,(at.z+to.z)/2);g.lookAt(to.x,to.y-.6,to.z);g.scale.set(s,s,Math.max(.01,at.distanceTo(to)));}}>
      {sides.map(s=><Ray key={s} points={Array.from({length:15},(_,j)=>[s*.42*Math.sin(j*Math.PI/7),s*.38*Math.cos(j*Math.PI/7),j/14-.5])} color={s>0?'#79ffc1':'#d2f6ff'} lineWidth={2}/>)}
    </Move>
    <Spot run={follow}><Shards color="#89fcdc" count={3} radius={()=>1.6}/></Spot>
  </>;
  if(k==='crescent')return <Spot run={(g,u,s,cell)=>{follow(g,u,s,cell);g.rotation.z=u*Math.PI;}}>
    <Part shape="torus" args={[1.45,.22,5,16,4.6]} flat position={[0,2,0]} color="#ff91d1"/></Spot>;
  if(['ground','land','rescue'].includes(k))return <Move position={a} run={(g,u,s)=>g.scale.set(s*(1+u),Math.max(.01,s*(1-u)),s*(1+u))}>
    {sides.flatMap(side=>[0,1,2].map(i=><Feather key={side+':'+i} side={side} index={i} open={u=>1-u}/>))}
    {k==='rescue'&&<Part shape="ball" args={[3,12,8,0,Math.PI*2,0,Math.PI/2]} color="#70defd" fade={u=>.42*(1-u)} overlay/>}
  </Move>;
  return <Signature e={e} a={a} b={b}/>;
}
