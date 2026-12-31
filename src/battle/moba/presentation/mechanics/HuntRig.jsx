import React,{useMemo,useEffect,useRef,Suspense} from 'react';
import {useFrame} from '@react-three/fiber';
import {useGLTF} from '@react-three/drei';
import {AnimationMixer,LoopOnce} from 'three';
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {NEUTRAL_ASSETS} from '../../render/neutralAnimationPolicy.js';
import {Part} from './kit.jsx';

const wolf=NEUTRAL_ASSETS.wolves;
const url=import.meta.env.BASE_URL+'assets/moba/neutrals-v1/'+wolf.file+'.glb?rev=rig-v3';     // the same file the wolf camp already loaded
class Fallback extends React.Component{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?this.props.fallback:this.props.children;}
}
// Sample the recorded wind-up, not elapsed wall time. The animation never emits hits.
function Body({pose,reduced,trim}){
  const gltf=useGLTF(url),last=useRef('');
  const rig=useMemo(()=>{
    const root=clone(gltf.scene),mixer=new AnimationMixer(root);
    root.traverse(o=>{if(o.isSkinnedMesh)o.frustumCulled=false;});
    const actions=gltf.animations.map(c=>mixer.clipAction(c).setLoop(LoopOnce,1).play());
    return {root,mixer,actions};
  },[gltf]);
  useEffect(()=>()=>{rig.mixer.stopAllAction();rig.mixer.uncacheRoot(rig.root);
    rig.root.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose();});
  },[rig]);
  useFrame(()=>{
    const {t,windup,attacking,moving}=pose.current,key=[t,windup,attacking,moving].join();
    if(key===last.current)return;
    last.current=key;
    const clip=windup||attacking?'Attack':moving?'Move':'Idle';
    for(const action of rig.actions){
      const c=action.getClip();
      action.enabled=c.name===clip;
      if(!action.enabled)continue;
      action.time=windup?(reduced ? .18 : .28*windup):attacking?(reduced ? .33 : .28+(t%0.5)*1.35):reduced?0:t%c.duration;
    }
    rig.mixer.update(0);
  },-.9);
  return <group name="owned-hunt-wolf" scale={3.65/wolf.height}>
    <primitive object={rig.root} dispose={null}/>
    {[-1,1].map(s=><Part key={s} args={[1,0]} position={[s*.88,2.9,1]} rotation={[.4,0,s*.28]} color={trim}/>)}
  </group>;
}
export default function HuntRig({fallback,...props}){
  return <Fallback fallback={fallback}><Suspense fallback={fallback}><Body {...props}/></Suspense></Fallback>;
}
