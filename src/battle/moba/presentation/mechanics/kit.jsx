// Building blocks of the hero-mechanic effects. A cue mounts once; after that only transforms, opacities and line buffers change,
// inside one useFrame of the cue (Cue.jsx). No React render and no allocation per frame.
//   run(object, u, k, cell)  u = progress 0…1 of the cue on the match clock, k = readability scale, cell = shared values of the cue
import React,{createContext,useContext,useLayoutEffect,useMemo,useRef} from 'react';
import {Line} from '@react-three/drei';
import {BoxGeometry,ConeGeometry,CylinderGeometry,IcosahedronGeometry,MeshBasicMaterial,MeshStandardMaterial,OctahedronGeometry,RingGeometry,SphereGeometry,TorusGeometry} from 'three';

export const Stage=createContext(null);      // the shared geometries and materials of one battle view
export const Cell=createContext(null);       // { acts, u, k, at, … } of one cue

const MAKE={octa:OctahedronGeometry,box:BoxGeometry,cone:ConeGeometry,rod:CylinderGeometry,ico:IcosahedronGeometry,ring:RingGeometry,ball:SphereGeometry,torus:TorusGeometry};
/** One geometry per shape and size and one material per look for as long as the view is mounted; the view disposes all of them.
 *  A new material costs a setup of its shader when it is first drawn: 27 of them for one take-off were a noticeable hitch. */
export function createStage(){
  const made=new Map(),once=(key,make)=>{let v=made.get(key);if(!v)made.set(key,v=make());return v;};
  return {
    get:(shape,args=[])=>once(shape+args.join(),()=>new MAKE[shape](...args)),
    material:(flat,look)=>once((flat?'flat':'lit')+JSON.stringify(look),()=>flat?new MeshBasicMaterial(look):new MeshStandardMaterial(look)),
    dispose(){for(const g of made.values())g.dispose();made.clear();},
  };
}
/** Register a per-frame change and apply it at once, so the first drawn frame is already right. */
function useAct(act){
  const cell=useContext(Cell);
  useLayoutEffect(()=>{
    if(!act)return undefined;
    cell.acts.push(act);act(cell.u,cell.k,cell);
    return ()=>{const i=cell.acts.indexOf(act);if(i>=0)cell.acts.splice(i,1);};
  },[]);
}
export function Move({run,children,...props}){
  const ref=useRef();
  useAct((u,k,cell)=>run(ref.current,u,k,cell));
  return <group ref={ref} {...props}>{children}</group>;
}
/** A group at a place on the map whose drawing keeps a readable size on screen. */
export function Spot({size=1,run,children,...props}){
  const [x,y,z]=Array.isArray(size)?size:[size,size,size];
  return <Move {...props} run={(g,u,k,cell)=>{g.scale.set(x*k,y*k,z*k);run?.(g,u,k,cell);}}>{children}</Move>;
}
/** One mesh. `flat` = unlit colour; `fade` = opacity over the life of the cue; `own` = `run` changes the material, so it may not be shared. */
export function Part({shape='octa',args,color,flat,glow,metal,rough,wire,both,opacity=1,fade,overlay,own,run,...mesh}){
  const stage=useContext(Stage),ref=useRef(),material=useRef();
  useAct(run||fade?(u,k,cell)=>{run?.(ref.current,u,k,cell);if(fade)material.current.opacity=fade(u);}:null);
  const look={color,transparent:!!fade||opacity<1,opacity,side:both?2:0,depthWrite:!overlay,...(flat?{wireframe:!!wire}:{emissive:glow??'#000000',metalness:metal??0,roughness:rough??1})};
  if(!fade&&!own)return <mesh ref={ref} geometry={stage.get(shape,args)} material={stage.material(flat,look)} {...mesh}/>;
  return <mesh ref={ref} geometry={stage.get(shape,args)} {...mesh}>{flat?<meshBasicMaterial ref={material} {...look}/>:<meshStandardMaterial ref={material} {...look}/>}</mesh>;
}
const spot=[0,0,0];
/** A line of constant width on screen. `points` never change; `morph(u, i, out)` writes point i of `count` in place. */
export function Ray({points,morph,count,fade,run,...props}){
  const ref=useRef(),cell=useContext(Cell);
  const first=useMemo(()=>points??Array.from({length:count},(_,i)=>{const out=[0,0,0];morph(cell.u,i,out);return out;}),[]);
  useAct(morph||fade||run?(u,k,c)=>{
    const line=ref.current;
    if(fade)line.material.opacity=fade(u);
    run?.(line,u,k,c);
    if(!morph)return;
    const {data}=line.geometry.attributes.instanceStart,a=data.array;      // [x y z of the start, x y z of the end] per segment
    for(let i=0;i<count;i++){
      morph(u,i,spot);
      if(i<count-1){a[i*6]=spot[0];a[i*6+1]=spot[1];a[i*6+2]=spot[2];}
      if(i>0){a[i*6-3]=spot[0];a[i*6-2]=spot[1];a[i*6-1]=spot[2];}
    }
    data.needsUpdate=true;
  }:null);
  return <Line ref={ref} points={first} transparent={!!fade} frustumCulled={!morph} {...props}/>;
}
/** Hidden one-of-each, so MobaRenderPrewarm builds the shader programs before the first effect of the match is due. */
const idle={acts:[],u:0,k:1};
export function Warm(){
  return <Cell.Provider value={idle}><group visible={false} name="mechanic-warm">
    <Part flat color="#ffffff"/><Part flat color="#ffffff" fade={()=>.5}/><Part flat both color="#ffffff"/>
    <Part color="#ffffff"/><Part color="#ffffff" both/><Part color="#ffffff" fade={()=>.5} overlay/>
    <Ray points={[[0,0,0],[1,0,0]]} color="#ffffff"/><Ray points={[[0,0,0],[1,0,0]]} color="#ffffff" fade={()=>.5}/><Ray points={[[0,0,0],[1,0,0]]} color="#ffffff" dashed/>
  </group></Cell.Provider>;
}
export const sides=[-1,1],pi=Math.PI;
export const sample=(n,f)=>Array.from({length:n},(_,i)=>f(i/(n-1),i));
export const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
/** Put an object on the way from a to b without building an array. */
export const along=(g,a,b,t,lift=0)=>g.position.set(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+lift,a[2]+(b[2]-a[2])*t);
