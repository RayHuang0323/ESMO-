// MobaReplay.v1, optional field `mechanics` (TD-128): the MechanicTrack of one match as short rows. Only matches with the mechanics layer have it.
//   events [t, seat, kind, x, y, extra?]      seat = index in playersMeta, kind = index in `kinds`
//   fields [type, seat, start, stop, data]    wolf / net / mirror / wind; stop null = stood until the end
//   bodies [seat, t, x, y, t, x, y, …]        exact places in flights and at every report
//   lives  [t, seat, dead]
import {MechanicTrack,FieldObject,EVENT_FIELDS} from './mechanicTrack.js';
import {isKnown} from './cueData.js';
import {MECHANIC_REPLAY_VERSION,MECHANIC_FIELD_TYPES as TYPES,mechanicsShapeError} from './mechanicShape.js';

export {MECHANIC_REPLAY_VERSION,mechanicsShapeError};
const r2=v=>Math.round(v*100)/100,flat=p=>[r2(p.x),r2(p.y)],xy=(a,i=0)=>({x:a[i],y:a[i+1]});
const finite=v=>Number.isFinite(v);

/** `from`/`to` = first and last recorded frame: a resumed or cut recording keeps only what can be seen in it. */
export function encodeMechanics(track,ids,from,to){
  if(!track||!(to>=from))return null;
  const seat=id=>ids.indexOf(id),kinds=[],kind=k=>{const i=kinds.indexOf(k);return i<0?kinds.push(k)-1:i;};
  const events=track.rows.filter(e=>e.t<=to&&e.t>=from-track.longest&&seat(e.id)>=0).map(e=>{
    const extra={};
    if(e.end)extra.end=flat(e.end);
    if(e.from)extra.from=flat(e.from);
    if(e.route)extra.route=e.route.flatMap(flat);
    for(const k of EVENT_FIELDS)if(e[k]!=null)extra[k]=e[k];
    return [e.t,seat(e.id),kind(e.kind),...flat(e.pos),...(Object.keys(extra).length?[extra]:[])];
  });
  const fields=track.fields.filter(o=>o.start<=to&&o.stop>=from).map(o=>[TYPES.indexOf(o.type),seat(o.seat),o.start,finite(o.stop)?o.stop:null,
    o.type==='wolf'?{path:o.path.flatMap(flat),targets:o.targets.map(s=>[s.t,seat(s.id)]),intents:o.intents.map(s=>[s.t,finite(s.stop)?s.stop:null,s.at,...flat(s.from),...flat(s.end)])}
      :{end:flat(o.end),...(o.r?{r:r2(o.r)}:{}),...(o.anchor?{anchor:[o.anchor.t,...flat(o.anchor)]}:{}),...(o.sides?.length?{sides:o.sides.map(s=>[s.t,s.side])}:{}),...(o.blade?{blade:1}:{})}]);
  const bodies=Object.entries(track.bodies).map(([id,keys])=>[seat(id),...keys.filter(k=>k.t>=from&&k.t<=to).flatMap(k=>[k.t,...flat(k)])]).filter(row=>row.length>1);
  return {version:MECHANIC_REPLAY_VERSION,kinds,events,fields,bodies,lives:track.lives.filter(l=>l.t<=to).map(l=>[l.t,seat(l.id),l.dead?1:0])};
}

/** The track of a recording, or null when it has none (every match before the mechanics layer) or a damaged one. */
export function decodeMechanics(replay){
  const m=replay?.mechanics,meta=replay?.playersMeta??[];
  if(m===undefined||mechanicsShapeError(m,meta.length))return null;
  const id=i=>meta[i].id,track=new MechanicTrack();
  for(const [t,seat,kind,x,y,extra={}] of m.events){
    if(!isKnown(m.kinds[kind]))continue;                          // a later version may report more
    const {end,from,route,...rest}=extra;
    track.report({t,id:id(seat),hero:meta[seat].heroId??null,kind:m.kinds[kind],pos:{x,y},...rest,...(end?{end:xy(end)}:{}),...(from?{from:xy(from)}:{}),
      ...(route?{route:route.flatMap((_,i)=>i%2?[]:[xy(route,i)])}:{})});
  }
  m.fields.forEach(([type,seat,start,stop,d],n)=>track.fields.push(new FieldObject({n,type:TYPES[type],seat:id(seat),start,stop:stop??Infinity,
    ...(TYPES[type]==='wolf'?{path:d.path.flatMap((_,i)=>i%2?[]:[xy(d.path,i)]),targets:d.targets.map(([t,s])=>({t,id:id(s)})),
      intents:d.intents.map(s=>({t:s[0],stop:s[1]??Infinity,at:s[2],from:xy(s,3),end:xy(s,5)}))}
      :{end:xy(d.end),r:d.r,blade:!!d.blade,anchor:d.anchor?{t:d.anchor[0],...xy(d.anchor,1)}:null,sides:(d.sides??[]).map(([t,side])=>({t,side}))})})));
  for(const o of track.fields)if(o.type==='wolf'&&o.stop<Infinity)track.wolfLeft(o.seat,o.stop);
  for(const [seat,...k] of m.bodies)track.bodies[id(seat)]=k.flatMap((_,i)=>i%3?[]:[{t:k[i],...xy(k,i+1)}]);
  track.lives=m.lives.map(([t,seat,dead])=>({t,id:id(seat),dead:!!dead}));
  const last=replay.frames?.at(-1)?.t;
  if(finite(last))track.finish(last);
  return track;
}
