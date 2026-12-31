// Hero-mechanic effects: which report of the mechanics layer (`_heroMechanics.events`) has a picture, and for how long.
// Pure data and pure functions. The career battle view, the match replay and the private practice page all read this file,
// so there is one set of timings. Nothing here is read by the simulation.

/** Seconds a picture lasts when the report itself does not say `until`. */
export const times={castBlade:.42,reel:.28,thread:5,eraseRune:.36,press:.65,returnFire:.45,redirect:.5,scatter:.6,prism:.55,bend:.55,weave:.5,knotted:.6,extract:.65,vortex:.65,carve:.48,tailwind:.45,pack:.7,bite:.5,huntWolf:.4,wolfDown:.5,eject:2,cut:.5,recover:.45,contest:.4,forecast:2.5,rewind:1,anchor:4,returnHome:.8,seal:.6,rail:3,pin:.9,inscribe:12,invoke:.8,remnant:3,mantle:10,possess:.9,formR:1,interpose:.55,formQ:.65,formW:.65,formE:.8,breakClone:.5,chip:.4,clot:.8,crescent:5,consume:.75,pursuit:.55,charge:.45,arc:.46,launch:1.5,land:.6,rescue:.65,ground:.4,reload:2,volley:.4,link:5,relay:.7,ridge:3.5,fault:.85,freeze:.8};
export const duration=Object.freeze({...times,unfold:3,breath:.5,trace:1,snare:1,shatter:.75,transfuse:1});
/** A later report of the same hero that ends an earlier picture. */
export const until={thread:['thread','eraseRune'],eject:['recover','contest','expireCell'],reload:['recover','loaded'],forecast:['rewind','expire'],anchor:['returnHome','seal','expire'],rail:['pin','veer','deflect','expire'],inscribe:['invoke','expire'],remnant:['deny','mantle','expire'],mantle:['expire','possess'],launch:['land','ground','rescue'],trace:['breakClone','shatter','snare','evade','dissolve'],link:['unlink'],crescent:['lost','consume','resist'],unfold:['interrupt','fold'],ridge:['fault','freeze','resist']};
/** Timed, but without a picture of their own: the wolf, net, mirror and wind they announce stand in the field (see fieldTrack.js). */
export const bare=new Set(['redirect','prism','vortex','weave','pack','wolfDown']);

const closing=new Set(['reset',...Object.values(until).flat()]);
export const isKnown=kind=>kind in duration||closing.has(kind);
/** Does report `e` end the picture of the earlier report `cue`? */
export const closes=(e,cue)=>!!until[cue.kind]?.includes(e.kind)||cue.kind==='thread'&&e.kind==='invoke'&&!!e.seal;
export const lifeOf=(e,table=duration)=>e.kind==='castBlade'?table.castBlade:e.until!=null?e.until-e.t:table[e.kind];

// The generic skill effect of these casts is re-aimed to what the mechanic really did, so the two never show different shots.
const routes={'mirrorshot:Q':'bend','hexweave:E':'extract','langwang:E':'pack'};
/** Keep the original frame intact. Match cast identity, never a later target position. */
export function projectCasts(frame,events){
  let fx;
  frame.fx?.forEach((x,i)=>{
    const kind=x.skillId==='fuwenbianzhi:Q'?'invoke':routes[x.skillId];
    if(!kind)return;
    const e=events.findLast(v=>v.t===x.at&&v.id===x.sourceId&&(v.kind===kind||kind==='bend'&&v.kind==='reel'));
    if(!e?.end||kind==='invoke'&&!e.seal)return;
    fx??=frame.fx.slice();
    fx[i]={...x,pos:e.from??e.pos,target:e.end,targetId:kind==='pack'?null:e.target};
  });
  return fx?{...frame,fx}:frame;
}
/** The pictures of ONE hero at time t, read from the start (practice page; the recorder in mechanicTrack.js keeps the same rule as a list of spans). */
export function readCues(rows,t,table,reduced){
  const cues=[];
  for(const e of rows){
    if(e.t>t)break;
    if(e.kind==='reset'){cues.length=0;continue;}
    for(let i=cues.length-1;i>=0;i--)if(closes(e,cues[i].event))cues.splice(i,1);
    if(e.kind==='breath'&&!e.basic)continue;
    const life=lifeOf(e,table);
    if(table[e.kind]&&t-e.t<life)cues.push({event:e,progress:reduced ? .5 : (t-e.t)/life});
  }
  return cues;
}
