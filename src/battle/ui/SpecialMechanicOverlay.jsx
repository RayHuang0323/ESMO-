import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { simToWorld } from '../moba/map/coordinateMapping.js';
import { selectSpecialCast, specialCuePhase } from './specialMechanics.js';
import './specialMechanics.css';

const SHAPE = {
  veil: ['◒', '#d5c1ff'], mark: ['◆', '#ff9ebc'], slashes: ['≋', '#f3bbff'],
  break: ['⌁', '#ffd278'], transfer: ['⇥', '#95f5eb'], renew: ['✚', '#fff0b6'],
  time: ['◷', '#a7dcff'], fork: ['⋔', '#f9bc72'], wing: ['⇡', '#ace9ff'],
  wall: ['▥', '#ffe4a0'], cut: ['◢', '#ffb1a5'], pulse: ['✦', '#aeffce'],
};
const pathShapes = new Set(['wall','transfer']);
const ROSTER_LIMIT = 3;
const groundGlyphs = new Set(['veil','mark','renew','time','pulse','wing']);
const STROKES = {
  slashes: [[[-7,3,-5],[6,3,6]],[[-7,6,-4],[6,6,7]],[[-7,9,-3],[6,9,8]]],
  break: [[[-7,5,-4],[-1,5,-4],[-4,5,1],[-8,5,2]],[[3,5,-1],[8,5,-3],[8,5,4],[3,5,5]]],
  fork: [[[0,3,7],[0,3,0],[-7,3,-6]],[[0,3,0],[7,3,-6]]],
  wing: [[[-6,3,-3],[0,10,0],[6,3,-3]],[[-6,6,3],[0,13,6],[6,6,3]]],
  cut: [[[-8,3,-6],[0,4,3],[8,3,-6]]],
  pulse: [[[-8,4,0],[-3,4,0],[-1,4,-5],[2,4,5],[4,4,0],[8,4,0]]],
  renew: [[[-5,3,0],[5,3,0]],[[0,3,-5],[0,3,5]]],
  time: [[[0,3,-5],[0,3,0],[4,3,3]]],
};

function frameCues(frame, state, now) {
  const {snapshot, prev} = state;
  if(!snapshot?.players || !Number.isFinite(now)) return [];
  const upcoming = [...(snapshot?.fx ?? []), ...(prev === snapshot ? [] : prev?.fx ?? [])];
  const cues = [];
  const seen = new Set();
  for (const raw of upcoming) {
    const at = raw.eventAt ?? raw.at;
    if (!Number.isFinite(at) || now < at) continue;
    const duration = Math.max(1.1, Math.min(7, raw.life || 1.1));
    const progress = (now - at) / duration;
    if(progress<0 || progress>=1)continue;
    const cast = selectSpecialCast({...raw, progress}, frame.heroes ?? []);
    if (!cast) continue;
    const {cue, source, target} = cast;
    const phase = specialCuePhase(cast, frame.zones ?? [], prev ?? snapshot);
    if (!phase) continue;
    const key = raw.skillId+':'+source.id+':'+at;
    if (seen.has(key)) continue;
    seen.add(key);
    cues.push({key, raw, cue, phase, anchor:cue.anchor==='source' ? source : target ?? source});
  }
  return cues.sort((a,b)=>(b.raw.eventAt ?? b.raw.at)-(a.raw.eventAt ?? a.raw.at)).slice(0,ROSTER_LIMIT);
}

function Cue({ item, frameRef, groundRef, source }) {
  const group = useRef(null);
  const pathGroup = useRef(null);
  const emblem = useRef(null);
  const reduced = useRef(false);
  useEffect(()=>{
    const setting = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reduced.current = setting.matches; };
    sync();
    setting.addEventListener('change',sync);
    return () => setting.removeEventListener('change',sync);
  }, []);
  const {cue, raw, anchor} = item;
  const [glyph, color] = SHAPE[cue.shape];
  const zone = cue.shape==='wall' && frameRef.current?.zones?.find(z=>z.sourceId===raw.sourceId && z.skillId===raw.skillId && z.armed);
  const pathA = zone?.a ?? (raw.pos && simToWorld(raw.pos, 0));
  const pathB = zone?.b ?? (raw.target && simToWorld(raw.target, 0));
  const drawPath = pathShapes.has(cue.shape) && pathA && pathB && Math.hypot(pathA.x-pathB.x,pathA.z-pathB.z) > .5;
  useFrame(() => {
    const hero = frameRef.current?.heroes?.find(h => h.id === anchor.id);
    if (!group.current) return;
    const heroes=frameRef.current?.heroes ?? [];
    const sourceHero=heroes.find(h=>h.id===raw.sourceId);
    const targetHero=heroes.find(h=>h.id===raw.targetId);
    const visible=Boolean(hero && sourceHero && !hero.fogHidden && !sourceHero.fogHidden && !targetHero?.fogHidden);
    group.current.visible=visible;
    if (pathGroup.current) pathGroup.current.visible=visible;
    if (hero && !hero.fogHidden) {
      const {x,y,z}=hero.world;
      group.current.position.set(x,groundRef?.current?.(x,z) ?? y,z);
    }
    // Face the recorded direction, never home in on a moving or hidden target.
    if (emblem.current) {
      const heading=pathA&&pathB?Math.atan2(pathB.x-pathA.x,pathB.z-pathA.z):0;
      const beat=reduced.current?1:Math.min(1,Math.max(0,(source.getCueTime()-(raw.eventAt??raw.at))/.48));
      emblem.current.rotation.y=heading+(cue.shape==='time'?Math.PI*2*(1-beat):0);
      emblem.current.position.y=['wing','renew'].includes(cue.shape)?5*beat:0;
      const elapsed=Math.max(0,source.getCueTime()-(raw.eventAt ?? raw.at));
      const scale=reduced.current ? 1 : .88+.12*Math.min(elapsed/.3,1);
      emblem.current.scale.setScalar(scale);
    }
  });
  return <>
    {drawPath && <group ref={pathGroup}><Line points={[pathA,pathB].map(p=>[p.x,(groundRef?.current?.(p.x,p.z) ?? 0)+1.3,p.z])}
      color={color} opacity={.86} transparent depthWrite={false} lineWidth={cue.shape==='wall'?4:2}
      dashed dashSize={5} gapSize={2} /></group>}
    <group ref={group} position={[anchor.world.x,anchor.world.y,anchor.world.z]}>
      <group ref={emblem}>
      {cue.shape==='veil' && [-1,1].map(side=><mesh key={side} position={[5*side,5,0]} scale={[1.3,5,1]} rotation={[0,0,side*.35]}>
        <octahedronGeometry args={[1]}/><meshBasicMaterial color={color} transparent opacity={.72} depthWrite={false}/>
      </mesh>)}
      {(STROKES[cue.shape] ?? []).map((points,index)=>
        <Line key={index} points={points} color={color} transparent opacity={.88} depthWrite={false} lineWidth={2.3}/>)}
      {groundGlyphs.has(cue.shape) &&
        <mesh rotation={[-Math.PI/2,0,0]} position={[0,.65,0]}>
          <ringGeometry args={[6.5,7.4,cue.shape==='wing'?3:cue.shape==='mark'?4:cue.shape==='time'?8:20]} />
          <meshBasicMaterial color={color} transparent opacity={.78} depthWrite={false} />
        </mesh>}
      </group>
      {!source.compact && <Html position={[0,18,0]} center zIndexRange={[8,6]} style={{pointerEvents:'none'}}>
        <span className="esmo-mechanic-cue" data-shape={cue.shape} data-skill={raw.skillId} style={{'--cue-color':color}}>
          <i aria-hidden="true">{glyph}</i><span><strong>{cue.title}</strong><small>{item.phase}</small></span>
        </span>
      </Html>}
    </group>
  </>;
}

export default function SpecialMechanicOverlay({ frameRef, source, groundRef }) {
  const [items,setItems] = useState([]);
  const sample = useRef({at:-Infinity,key:''});
  useFrame(() => {
    const now = performance.now();
    const time=source?.getCueTime();
    const seek=Number.isFinite(time)&&Number.isFinite(sample.current.t)&&(time<sample.current.t||time-sample.current.t>1);
    if (!seek && now - sample.current.at < 65) return;
    sample.current.t=time;
    sample.current.at = now;
    if (!frameRef.current || !source) return;
    const state = source.getState();
    const t = time;
    const next = frameCues(frameRef.current,state,t);
    const key = next.map(x=>x.key+':'+x.phase).join('|');
    if (key !== sample.current.key) {
      sample.current.key = key;
      setItems(next);
    }
  });
  return items.map(item=><Cue key={item.key} item={item} frameRef={frameRef} groundRef={groundRef} source={source} />);
}
