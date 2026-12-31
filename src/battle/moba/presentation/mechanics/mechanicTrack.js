// ============================================================================
//  battle/moba/presentation/mechanics/mechanicTrack.js — what the hero mechanics did, kept for the picture (TD-128)
//
//  The mechanics layer of career.v37+ (`engine._heroMechanics`) is simulation. This file only READS it: after every tick it copies the
//  new reports and the things standing in the field into a MechanicTrack. The live view and the replay ask the same track what is on
//  screen at time t, so both show the same effect at the same moment; the replay rebuilds the track from its own field (mechanicReplay.js).
//
//  Attached like teamReviewObserver: one non-enumerable own `tick` on the engine that calls the original and returns its result.
//  A match without the layer gets nothing at all: no wrapper, and `mechanicFrame` hands back the very same snapshot object.
//  `engine.snapshot()` stays untouched, so the saved unfinished match does not grow.
// ============================================================================
import {duration,bare,isKnown,closes,lifeOf,projectCasts} from './cueData.js';
import {runtimePositionTransition} from '../../render/runtimeMovementPolicy.js';

export const TICK=.5;
/** Fields of a report that the effects read. Everything else (amounts, reasons, cooldowns) stays in the engine. */
export const EVENT_FIELDS=Object.freeze(['until','target','step','seal','stance','basic','crossing']);
const point=p=>p?{x:p.x,y:p.y}:undefined;
const mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k});
/** Pictures that stick to a moving body run on the clock of the drawn positions; the rest starts with the report, like every other skill effect. */
const onBody=new Set(['launch','land','ground','rescue','bite','huntWolf','carve']);
const onWolf=new Set(['bite','huntWolf']);

/** A flash of 0.4 simulated seconds is one blink at 4× speed. It starts on time, but stays for at least this many real seconds (capped in simulated ones).
 *  Shots that repeat all the time are left alone, and so is everything whose end the match itself decides (`until`). */
const HOLD=Object.freeze({real:.4,cap:2.5}),rapid=new Set(['volley','breath']);

/** One thing standing in the field: hunting wolf, hexagonal net, mirror or thrown blade, wind circle. */
export class FieldObject{
  constructor(data){Object.assign(this,{stop:Infinity,anchor:null,...data});}
  at(t){
    if(this.type!=='wolf')return this.end;
    const k=Math.min(this.path.length-1,Math.max(0,(t-this.start)/TICK)),i=Math.floor(k);
    return i+1<this.path.length?mix(this.path[i],this.path[i+1],k-i):this.path[i];
  }
  moving(t){const i=Math.floor((t-this.start)/TICK),a=this.path[i],b=this.path[i+1];return !!a&&!!b&&Math.hypot(a.x-b.x,a.y-b.y)>.05;}
  anchorAt(t){return this.anchor&&t>=this.anchor.t?this.anchor:null;}
  sideAt(t){return this.sides.findLast(s=>s.t<=t)?.side??1;}
  targetAt(t){return (this.targets.findLast(s=>s.t<=t)??this.targets[0]).id;}
  intentAt(t){return this.intents.findLast(s=>s.t<=t&&t<s.stop)??null;}
}

let made=0;
export class MechanicTrack{
  constructor(){this.uid=++made;this.rows=[];this.cues=[];this.fields=[];this.bodies={};this.flights={};this.lives=[];this.longest=0;this.t=-1;this.open=new Map();this.standing=new Map();}

  /** One report. Keeps the reading rule of cueData.readCues as a list of spans. */
  report(e){
    this.rows.push(e);
    const close=c=>{c.end=e.t;c.stop=Math.min(c.stop,e.t);},open=(this.open.get(e.id)??[]).filter(c=>c.end===Infinity&&e.t<c.base+Math.max(c.life,HOLD.cap));
    this.open.set(e.id,open);
    if(e.kind==='reset'){open.forEach(close);return;}
    for(const c of open)if(closes(e,c.event))close(c);
    if(e.kind==='redirect'){                                      // the flight goes on along the new way, with the same progress
      const c=open.find(c=>c.event.kind==='launch'&&c.stop>e.t);   // the span up to now ends, a new one begins
      if(c&&e.end){this.span({...c.event,from:e.from??e.pos,end:e.end},e.t,c.base,c.life,open);close(c);}
      return;
    }
    if(!duration[e.kind]||bare.has(e.kind)||e.kind==='breath'&&!e.basic)return;
    const life=lifeOf(e);
    if(life>0)this.span(e,e.t,e.t,life,open);
  }
  span(event,start,base,life,open){
    const flash=event.until==null&&!rapid.has(event.kind),lasts=rate=>flash?Math.max(life,Math.min(HOLD.cap,HOLD.real*rate)):life;
    const cue={n:this.cues.length,event,start,base,life,stop:base+life,end:Infinity,body:onBody.has(event.kind),lasts,progress(t,rate=0){return (t-base)/lasts(rate);}};
    this.longest=Math.max(this.longest,life);this.cues.push(cue);open.push(cue);
    if(event.kind==='launch')(this.flights[event.id]??=[]).push(cue);
  }
  /** Pictures on screen. `cast` = time of the skill effects, `body` = time of the drawn hero positions (live: half a second behind; replay: eased between two frames, so up to half a second before or behind).
   *  `rate` = simulated seconds per real second, only for how long a flash is held; 0 = exactly the approved durations. */
  active(cast,body=cast,rate=0){
    const out=[],last=Math.max(cast,body),first=Math.min(cast,body)-Math.max(this.longest,HOLD.cap);
    let lo=0,hi=this.cues.length;
    while(lo<hi){const m=(lo+hi)>>1;if(this.cues[m].start<=last)lo=m+1;else hi=m;}
    for(let i=lo-1;i>=0&&this.cues[i].start>=first;i--){const c=this.cues[i],t=c.body?body:cast;if(t>=c.start&&t<c.end&&t-c.base<c.lasts(rate))out.push(c);}
    return out.reverse();
  }

  /** A bite or a hit on the wolf keeps its approved length, but it is not held any longer when the wolf is gone. */
  wolfLeft(seat,t){for(const c of this.cues)if(c.start<=t&&c.event.id===seat&&onWolf.has(c.event.kind))c.end=Math.min(c.end,Math.max(t,c.base+c.life));}

  /** The field state of one hero in this tick (null = nothing of this kind stands). */
  stand(t,seat,type,v){
    const key=seat+type;let o=this.standing.get(key);
    const end=v&&(type==='wolf'?v.pos:v.end);
    if(o&&(!v||(type==='wolf'?o.id!==v.id:o.end.x!==end.x||o.end.y!==end.y||type==='mirror'&&!!v.blade!==o.blade))){o.stop=t;this.standing.delete(key);if(type==='wolf')this.wolfLeft(seat,t);o=null;}
    if(!v)return;
    if(!o){
      o=new FieldObject({n:this.fields.length,type,seat,start:t,end:point(end),
        ...(type==='wolf'?{id:v.id,path:[],targets:[],intents:[]}:type==='net'?{r:v.radius}:type==='wind'?{r:v.r,sides:[]}:{blade:!!v.blade})});
      this.fields.push(o);this.standing.set(key,o);
    }
    if(type==='net'&&v.anchor&&!o.anchor)o.anchor={t,...point(v.anchor)};
    if(type==='wind'&&(v.side??1)!==(o.sides.at(-1)?.side??1))o.sides.push({t,side:v.side});
    if(type!=='wolf')return;
    o.path.push(point(v.pos));
    if(o.targets.at(-1)?.id!==v.target)o.targets.push({t,id:v.target});
    const was=o.intents.at(-1),same=was&&was.stop===Infinity&&v.intent&&was.at===v.intent.at;
    if(was&&was.stop===Infinity&&!same)was.stop=t;
    if(v.intent&&!same)o.intents.push({t,at:v.intent.at,from:point(v.intent.from),end:point(v.intent.end),stop:Infinity});
  }
  /** The wolf runs on the clock of the drawn positions, what stands still on the clock of the effects. */
  fieldsAt(cast,body=cast){return this.fields.filter(o=>{const t=o.type==='wolf'?body:cast;return o.start<=t&&t<o.stop;});}

  /** Exact places of a hero in a flight and whenever a report names it (caster or target). The replay has a frame every 2.5 to 4 s only;
   *  on a straight line between two frames the hero would stand 1.5 units from its own effect on average, and tens of units off around a jump. */
  key(seat,t,p){const list=this.bodies[seat]??=[];if(!list.length||list.at(-1).t<t)list.push({t,...point(p)});}
  flying(seat,a,b){const list=this.flights[seat];return !!list&&list.some(c=>c.start<=a&&b<=c.stop);}
  bodyAt(seat,t,q,p,from,to){
    const keys=this.bodies[seat];                                  // asked for every hero in every drawn frame: no copy of the list
    if(!keys)return null;
    let lo=0,hi=keys.length;
    while(lo<hi){const m=(lo+hi)>>1;if(keys[m].t<=from)lo=m+1;else hi=m;}
    let n=lo;while(n<keys.length&&keys[n].t<to)n++;
    if(n===lo)return null;
    const inner=keys.slice(lo,n);
    const nodes=[{t:from,x:q.pos.x,y:q.pos.y,dead:q.dead},...inner,{t:to,x:p.pos.x,y:p.pos.y,dead:p.dead}];
    const i=Math.min(nodes.length-2,nodes.findLastIndex(k=>k.t<=t)),a=nodes[i],b=nodes[i+1];
    if(a.dead||b.dead)return a.dead?point(b):point(a);
    if(!this.flying(seat,a.t,b.t)&&runtimePositionTransition({pos:a},{pos:b},a.t,b.t).snap)return point(t<b.t?a:b);
    return mix(a,b,Math.min(1,Math.max(0,(t-a.t)/(b.t-a.t))));
  }
  /** The match is over at t: its last picture stays on the screen, so everything ends here. */
  finish(t){
    for(const c of this.cues){c.end=Math.min(c.end,t);c.stop=Math.min(c.stop,t);}
    for(const o of this.fields)o.stop=Math.min(o.stop,t);
  }
  /** Alive at t? null = this track does not know (old recording of the field). */
  aliveAt(seat,t){const row=this.lives.findLast(l=>l.id===seat&&l.t<=t);return row?!row.dead:null;}
}

const tracks=new WeakMap();
const pick=(e,fx)=>{
  const row={t:e.t,id:e.id,hero:e.hero,kind:e.kind,pos:point(e.pos)};
  if(e.end)row.end=point(e.end);
  if(e.from)row.from=point(e.from);
  if(e.route)row.route=e.route.map(point);
  for(const k of EVENT_FIELDS)if(e[k]!=null)row[k]=e[k];
  // The spirit arrow flies along the line that was really shot, not to the later place of a moving target.
  if(e.kind==='possess'&&e.stance==='bow'){const line=fx?.find(x=>x.at===e.t&&x.sourceId===e.id&&x.skillId==='hunpo:E');if(line?.target)row.end=point(line.target);}
  return row;
};

/** One tick: `tick` = { t, events, fx, actors, players, over }. */
function read(tick,track,state){
  const {t,events,fx,actors,players,over}=tick;
  if(t===track.t)return;                                          // the engine's tick() may call itself once through the math kernel
  track.t=t;
  const touched=new Set();
  for(;state.cursor<events.length&&events[state.cursor].t<=t;state.cursor++){
    const ev=events[state.cursor];
    touched.add(ev.id);if(ev.target)touched.add(ev.target);
    if(isKnown(ev.kind))track.report(pick(ev,fx));
  }
  for(const seat of Object.keys(actors))for(const type of ['wolf','net','mirror','wind'])track.stand(t,seat,type,actors[seat].field?.[type]??null);
  for(const p of players){
    const was=state.last[p.id],now={t,pos:point(p.pos),dead:!!p.dead},air=!!actors[p.id]?.flight;
    if(!was||was.dead!==now.dead)track.lives.push({t,id:p.id,dead:now.dead});
    if(was&&!was.dead&&!now.dead&&(air||state.air[p.id]||touched.has(p.id))){track.key(p.id,was.t,was.pos);track.key(p.id,t,now.pos);}
    state.last[p.id]=now;state.air[p.id]=air;
  }
  if(over)track.finish(t);
}
const start=()=>({cursor:0,last:{},air:{}});

/** Watch an engine that has not ticked yet. Returns the track, or null for a match without the mechanics layer. */
export function recordMechanics(engine){
  if(!engine?._heroMechanics)return null;
  if(tracks.has(engine))return tracks.get(engine);
  const track=new MechanicTrack();
  const state=start(),tick=engine.tick;
  const observe=e=>{const {t,events,actors}={...e._heroMechanics.snapshot(),events:e._heroMechanics.events};read({t,events,fx:e.fx,actors,players:e.players,over:e.over},track,state);};
  observe(engine);
  Object.defineProperty(engine,'tick',{enumerable:false,configurable:true,writable:true,value(...args){const r=tick.apply(this,args);observe(this);return r;}});
  tracks.set(engine,track);
  return track;
}
/** The snapshot for the battle view: the same object without the layer, otherwise a copy that also carries the track. */
export function mechanicFrame(engine,snap){
  const track=engine&&tracks.get(engine);
  return track?{...projectCasts(snap,track.rows),mechanics:track}:snap;
}

const sessions=new WeakMap();
/** The same track for the private practice page, whose session keeps every tick itself ({ frames, events }). */
export function practiceTrack(session){
  let s=sessions.get(session);
  if(!s)sessions.set(session,s={track:new MechanicTrack(),state:start(),n:0});
  const {frames,events}=session;
  for(let i=frames.length===1?0:s.n;i<frames.length;i++)read({t:frames[i].ts,events,fx:frames[i].fx,actors:frames[i].evolution?.actors??{},players:frames[i].players},s.track,s.state);
  s.n=frames.length;
  return s.track;
}
