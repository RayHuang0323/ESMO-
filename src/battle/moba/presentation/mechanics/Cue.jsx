// One effect of one hero: mounted when its moment comes, moved by the match clock, taken away when the moment is over.
import React,{memo,useContext,useLayoutEffect,useMemo,useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import {Vector3} from 'three';
import {simToWorld} from '../../map/coordinateMapping.js';
import {worldPerPixel} from '../../skills/skillReadability.js';
import {times} from './cueData.js';
import {Cell} from './kit.jsx';
import DepthEffects from './DepthEffects.jsx';
import Signals from './Signals.jsx';

const follows=new Set(['launch','reload','link','crescent','inscribe','mantle','unfold','tailwind']);
const dashes=new Set(['cut','recover','arc','pursuit','charge','formW','interpose']);
const acts=new Set(['castBlade','reel','invoke','rewind','pin','possess','formR','returnHome']);
/** Half width of the drawing in world units, where it is not about one hero wide. */
const span={formR:6,unfold:5,launch:5.5,anchor:4.5,returnHome:4.5,seal:4.5,forecast:5,rewind:5,trace:4.5,possess:4.5,pin:4,rail:4,charge:4,consume:4.5,pursuit:4.5,freeze:4.5,fault:5};
/** Drawn on the body itself: made for the slim detailed models. The standard figure of the public build is stout, so these go around it. */
const worn=new Set(['reload','link','crescent','inscribe','mantle','unfold','snare','shatter','clot','chip','transfuse','thread','eraseRune','carve','tailwind']),STOUT=1.5;
/** Small things at or between the figures: drawn this many world units nearer to the camera, so that no figure hides them (walls and hills still do).
 *  The battle camera has no perspective, so nothing moves or grows on screen. */
const ahead=new Set(['volley','returnFire','press','bend','breath','formQ','bite','huntWolf','scatter','knotted','extract','eject','contest','thread','eraseRune','ground']),AHEAD=8;
/** Seen from far away a hero is about twenty pixels tall; the drawing then grows until it can be read, as the skill effects do. */
export function readableScale(wpp,kind){
  if(!wpp)return 1;
  return Math.min(3,Math.max(1,30*wpp/(span[kind]??3.5)));
}
const LIFT=8.5;
/** Body of a hero in the scene: the detailed model if this build has one, otherwise the standard figure. */
function bodyOf(scene,seat,hero){
  let root=null;
  scene.traverse(o=>{if(!root&&o.userData?.heroId===seat)root=o;});
  const model=root?.getObjectByName('hero-candidate-'+hero);
  return model?{node:model,own:true}:{node:root?.getObjectByName('hero-action-pivot')??null,own:false};
}
function pose(e,u){
  const k=e.kind,beat=Math.sin(Math.PI*u);
  const x=k==='launch'?(u-.5)*.94:k==='pin'?.52*beat:k==='rewind'?-.36*beat:k==='returnHome'?-.24*beat:acts.has(k)?-.30*Math.sin(Math.PI*2*u):dashes.has(k)?.42*beat:0;
  const z=k==='reload'?.27*beat:k==='arc'?(e.step===2?-.44:.44)*beat:k==='castBlade'?.59*beat:k==='reel'?-.62*beat:k==='invoke'?-.36*beat:k==='pursuit'?.55*beat:k==='interpose'?-.31*beat:0;
  return [k==='launch'?LIFT*beat:0,x,z];
}
export const moves=k=>k==='launch'||k==='reload'||acts.has(k)||dashes.has(k);

export default memo(function Cue({cue,view,poseOnly=false}){
  const {frameRef,groundRef}=view,e=cue.event,k=e.kind,root=useRef();
  const place=useMemo(()=>{
    const y=(x,z)=>groundRef.current?.(x,z)??0,point=(p,h)=>{const w=simToWorld(p,0);return [w.x,y(w.x,w.z)+h,w.z];};
    const a=point(e.from??e.pos,1.2),b=point(e.end??e.pos,1.2),own=point(e.pos,0);
    return {y,a,b,stand:[own[0],b[1],own[2]],route:e.route?.length>1?e.route.map(p=>point(p,.32)):null};
  },[]);
  const cell=useMemo(()=>({girth:1,acts:[],u:view.progress(cue),k:1,at:new Vector3(...place.a),to:new Vector3(...place.b),facing:null,body:null}),[]);
  const release=()=>{const m=cell.body;if(m?.own&&m.node){m.node.position.y=0;m.node.rotation.x=0;m.node.rotation.z=0;}};
  useLayoutEffect(()=>release,[]);
  // After the feeder (-3) and the hero figures (-1.8): the places of this frame are final.
  useFrame(({scene,camera,size})=>{
    const heroes=frameRef.current.heroes,h=heroes?.find(r=>r.id===e.id),q=e.target?heroes?.find(r=>r.id===e.target):null,g=root.current;
    const seen=view.shows(cue)&&!!h&&h.alive&&!h.fogHidden&&!q?.fogHidden&&(k!=='link'||!!q?.alive);
    if(g)g.visible=seen;
    if(!seen){release();return;}
    if(g&&camera.isOrthographicCamera&&ahead.has(k))camera.getWorldDirection(g.position).multiplyScalar(-AHEAD);
    const u=cell.u=view.progress(cue),leads=moves(k)&&view.leads(cue);
    if((leads||worn.has(k))&&!cell.body?.node?.parent)cell.body=bodyOf(scene,e.id,e.hero);
    cell.girth=worn.has(k)&&!cell.body?.own?STOUT:1;cell.k=readableScale(worldPerPixel(camera,size.height),k)*cell.girth;
    const [lift,x,z]=moves(k)?pose(e,u):[0,0,0];
    if(follows.has(k)){
      const p=k==='crescent'&&q?q.world:h.world;cell.at.set(p.x,place.y(p.x,p.z)+lift+(k==='unfold'?3.15:3)*cell.girth,p.z);cell.facing=h.facing;
      if(q)cell.to.set(q.world.x,place.y(q.world.x,q.world.z)+3,q.world.z);
    }
    for(const act of cell.acts)act(u,cell.k,cell);
    if(!leads){release();return;}
    const {node,own}=cell.body;
    if(!node)return;
    // The standard figure is posed anew every frame, so the mechanic adds to it; the detailed model is ours alone.
    if(own){node.position.y=lift;node.rotation.x=x;node.rotation.z=z;}
    else{node.position.y+=lift;node.rotation.x+=x;node.rotation.z+=z;}
  },-1);
  if(poseOnly)return null;
  return <Cell.Provider value={cell}><group ref={root} visible={false} name="mechanic-cue" userData={{mechanic:{n:cue.n,seat:e.id,hero:e.hero,kind:k,t:e.t,target:e.target??null}}}>
    {k in times?<DepthEffects e={e} {...place}/>:<Signals e={e} {...place}/>}
  </group></Cell.Provider>;
},(p,n)=>p.cue===n.cue&&p.view===n.view&&p.poseOnly===n.poseOnly);
