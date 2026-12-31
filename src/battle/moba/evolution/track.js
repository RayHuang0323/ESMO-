import {CORE} from './continuum.js';

// Private viewer only. The legacy replay reader must never infer these events
// from FX or re-simulate a game to fill a missing observation.
export function structureMask(hp){
  if(!hp)return null;
  const alive=new Set(Object.keys(hp).filter(id=>hp[id]>0));
  alive.navMirrorV2=true;
  return alive;
}
export function linkStructureHistory(track){
  const history=track.replay.frames;
  let next=0,mask=null;
  for(const frame of track.frames){
    while(next<history.length&&history[next].t<=frame.ts)mask=structureMask(history[next++].tw);
    frame.reviewBlockers=mask;
  }
}
export function validateTrack(track,baseline){
  const {version,frames,events,roster}=track;
  const check=ok=>{if(!ok)throw Error('特殊戰局紀錄不完整或陣容不符');};
  check(version===CORE&&baseline.version==='career.v32p'&&frames.length>0);
  const seats=Object.keys(roster);
  check(seats.length===10&&seats.every(id=>baseline.roster[id]?.heroId===roster[id].heroId));
  let cursor=0;
  for(const [index,frame] of frames.entries()){
    const state=frame.evolution;
    check(frame.ts===index/2&&state?.version===CORE&&state.t===frame.ts);
    while(cursor<events.length&&events[cursor].t<=frame.ts){
      const event=events[cursor++];
      check(event.t===frame.ts&&roster[event.id]?.heroId===event.hero);
    }
    check(state.cursor===cursor);
    for(const [id,slot] of Object.entries(state.special)){
      check(state.actors[id]&&slot.until>frame.ts&&(!slot.target||roster[slot.target]));
    }
    for(const [id,actor] of Object.entries(state.actors)){
      check(roster[id]&&Number.isFinite(actor.charge)&&actor.rounds>=0&&actor.rounds<=6);
      if(actor.echo)check(actor.echo.owner===id&&actor.echo.hp>0);
    }
  }
  check(cursor===events.length);
  return track;
}
