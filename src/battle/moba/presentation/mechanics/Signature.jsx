import React from 'react';
import {Part,Ray,Move,Spot,sides,pi,sample,mix,along} from './kit.jsx';

// An observer reads the shape before the color. All keyframes are functions
// of the match clock. "a" and "b" are recorded world points, never hit tests.
const wave=u=>Math.sin(pi*u);
function Plate({position,scale,rotation,color,edge,run}){
  return <Part shape="box" position={position} scale={scale} rotation={rotation} run={run} color={color} glow={edge} metal={.52} rough={.38}/>;
}
const Ribbon=({color,points,width=3,...props})=><Ray points={points} color={color} lineWidth={width} {...props}/>;
export default function Signature({e,a,b}){
  const k=e.kind,yaw=Math.atan2(b[0]-a[0],b[2]-a[2]),length=Math.hypot(a[0]-b[0],a[2]-b[2]);
  if(k==='ridge'||k==='freeze'||k==='fault'){
    const rock=e.hero==='stoneguard',impact=k!=='ridge';
    // A ridge keeps its real length; only its height and width follow the readability scale.
    const frame={position:impact?b:a,rotation:[0,yaw,0],...(impact?{}:{run:(g,u,s)=>g.scale.set(s,s,1)})};
    if(rock)return <Spot {...frame}>
      {sample(6,(f,i)=><group key={i} position={[impact?(f-.5)*8:0,0,impact?0:f*length]}>
        <Plate position={[0,1,0]} rotation={[0,0,(i%2?1:-1)*.11]} scale={[impact?1.2:1.35,2.2+.6*(i%3),impact?1.4:Math.max(.6,length/6.4)]}
          run={impact?(m,u)=>{m.rotation.x=(f-.5)*wave(u);m.scale.y=7*wave(u)+.6*(i%3);}:null} color="#a66936" edge="#492008"/>
        <Plate position={[0,2,0]} scale={[1.56,.25,.86]} run={impact?(m,u)=>{m.position.y=1+2.5*wave(u);}:null} color="#ffd789" edge="#a95410"/>
      </group>)}
    </Spot>;
    return <Spot {...frame}>
      {sample(6,(f,i)=><group key={i} rotation={[0,impact?i*pi/3:0,0]} position={[0,0,impact?0:f*length]}>
        <Part position={[0,1.1,impact?3.2:0]} rotation={[impact?.32:0,0,i%2?.21:-.21]} scale={[.65,1.65,.68]}
          run={impact?(m,u)=>{m.position.y=2*wave(u);m.scale.y=Math.max(.01,4*wave(u));}:null} color="#c0faff" glow="#1774ae" metal={.4}/>
        {impact&&<Ribbon color="#cefbff" points={[[0,.1,0],[0,.2,3.6],[.9,.2,2.8],[0,.2,3.6],[-.9,.2,2.8]]} width={2}/>}
      </group>)}
    </Spot>;
  }
  if(k==='charge')return <Spot rotation={[0,yaw,0]} run={(g,u)=>along(g,a,b,u)}>
    {sides.map(s=><group key={s}>
      <Plate position={[s*1.35,2,1]} rotation={[.32,s*.44,0]} scale={[2.8,3.7,.4]} color="#d78b39" edge="#974816"/>
      <Move position={[s*2,1,0]} run={(g,u,scale)=>{g.scale.z=Math.max(.01,Math.min(9,length*u)/scale);}}><Ribbon color="#ffd58e" points={[[0,0,0],[0,0,-1]]} width={4}/></Move>
    </group>)}
  </Spot>;
  if(k==='arc'){
    const sign=e.step===2?-1:1;
    return <group>
      {sides.map(s=><Ribbon key={s} color={s>0?'#e4ffff':'#38bbff'} width={s>0?3:6} points={sample(9,(f,i)=>{
        const r=mix(a,b,f),offset=Math.sin(f*pi)*(s*1.35+(i%2?1.35:-1.35)*sign);
        return [r[0]+offset*Math.cos(yaw),r[1]+2.4+f,r[2]-offset*Math.sin(yaw)];
      })}/>)}
      {[.22,.58,.88].map(t=><Move key={t} position={mix(a,b,t)} rotation={[0,yaw,0]}
          run={(g,u,scale)=>{g.scale.setScalar(scale*(.45+.9*Math.max(0,1-3*Math.abs(t-u))));g.rotation.z=sign*(.6-u);}}>
        <Ribbon color="#bcfcff" points={[[-2.1,1.6,-1.6],[0,3.6,1.6],[2.1,1.6,-1.6]]} width={4}/>
      </Move>)}
    </group>;
  }
  if(k==='consume'||k==='pursuit')return <Spot position={b} rotation={[-.8,0,0]} run={(g,u)=>{if(k==='pursuit')along(g,a,b,u);g.rotation.z=pi*u;}}>
    {sides.map(s=><Part key={s} shape="torus" args={[4.4,.38,6,22,pi*.86]} flat color="#ffc2ee" rotation={[0,0,s>0?0:pi]} position={[s*1.2,1.8,0]}
      run={(m,u)=>{m.position.x=s*1.2*(1-u);m.scale.setScalar((4.4-1.3*u)/4.4);}}/>)}
  </Spot>;
  if(k==='relay'||k==='interpose')return <>
    {sides.map(s=><Ray key={s} color="#8ff9cc" lineWidth={3} count={19} morph={(u,i,out)=>{
      const f=i/18,turn=f*pi*3+u*pi,side=s*Math.sin(turn);
      out[0]=a[0]+(b[0]-a[0])*f+side*Math.cos(yaw);out[1]=a[1]+(b[1]-a[1])*f+1.6+s*Math.cos(turn);out[2]=a[2]+(b[2]-a[2])*f-side*Math.sin(yaw);
    }}/>)}
    <Spot rotation={[0,yaw,0]} run={(g,u)=>along(g,a,b,u)}>
      {sides.map(s=><Plate key={s} position={[s*.78,1.7,0]} rotation={[0,s*.48,s*.25]} scale={[1.5,2.6,.38]} color="#90fbdc" edge="#14775c"/>)}
    </Spot>
  </>;
  if(k==='formE')return <Spot position={b}>{[-1,0,1].map(s=><Part key={s} flat color="#ffad55" position={[s*1.5,9,0]} rotation={[0,0,s*.3]} scale={[.6,3,.6]}
    run={(m,u)=>{m.position.y=9*(1-u);}}/>)}</Spot>;
  if(k==='formQ')return <Spot rotation={[0,yaw,0]} run={(g,u)=>along(g,a,b,u)}><Part shape="cone" args={[.95,5,5]} flat color="#ffbd5c" rotation={[pi/2,0,0]}/></Spot>;
  if(k==='formR'||k==='formW'){
    const far=k==='formR'?5:2;
    return <Spot position={a}>{sample(k==='formR'?9:4,(f,i)=><group key={i} rotation={[0,f*2*pi*.9,0]}>
      <Plate position={[0,1.5,0]} rotation={[.4,0,.76]} scale={[2.3,2.3,.3]} run={(m,u)=>{m.position.z=far*wave(u);}} color="#a3321c" edge="#ac4809"/>
      <Plate position={[0,2.8,0]} scale={[.38,1.6,.42]} run={(m,u)=>{m.position.z=far*wave(u)+.24;}} color="#ffd371" edge="#974816"/>
    </group>)}</Spot>;
  }
  if(k==='clot')return <Spot position={b}>
    {sides.map(s=><Move key={s} run={(g,u)=>{g.rotation.y=-s*u;}}><Ribbon color="#fd617c" points={sample(30,f=>[2*Math.cos(4*pi*f),f*4,2*Math.sin(4*pi*f)])} width={4}/></Move>)}
  </Spot>;
  // The bullet leaves in front of the body, at chest height, and draws a short glowing trail.
  if(k==='volley'){const muzzle=mix(a,b,Math.min(.35,2.4/Math.max(.01,length)));return <Spot rotation={[0,yaw,0]} run={(g,u)=>along(g,muzzle,b,u)}>
    <Plate position={[0,2.2,0]} scale={[.5,.44,2.2]} color="#fff1bd" edge="#fc7c12"/>
    <Part shape="box" flat position={[0,2.2,-1.9]} scale={[.26,.24,1.7]} color="#fc7c12"/>
  </Spot>;}
  if(k==='chip'||k==='breakClone')return <Spot position={b}>
    {sample(5,(f,i)=><group key={i} rotation={[0,i*1.256,0]}><Plate scale={[.6,1.7,.09]} color="#caeeff" edge="#4162a1"
      run={(m,u)=>{m.position.set(0,1+2*wave(u),(k==='chip'?.6:3)*u);m.rotation.set(u*3,f,.5);}}/></group>)}
  </Spot>;
  return null;
}
