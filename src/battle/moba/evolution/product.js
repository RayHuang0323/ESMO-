import {V16} from './policies.js';
import {recordArena,checkArena} from './practiceArena.js';
import {createPractice} from './practice.js';
import {hasField,hasCommitWindow,hasRoutes} from './creative.js';
import {CORE,PRODUCT} from './continuum.js';
import {isBattleResult} from '../../../platform/contracts/battleResultVersion.js';
import {draftRoster} from '../draftRoster.js';
import {BattleEventTracker} from '../../battleEvents.js';
import {snapshotToBattleResult} from '../../battleResult.js';
import {heroById} from '../../../data/heroDatabase.js';
import {structureMask,validateTrack} from './track.js';
import {mobaTacticById} from '../../../platform/contracts/MobaTacticConfig.js';

const format='ESMO.practiceReplay.v1';
const seats=['b','r'].flatMap(side=>[1,2,3,4,5].map(i=>side+i));
export const maxBytes=48*1024*1024;
function check(valid){if(!valid)throw Error('戰局資料不完整或版本不符');}

export function deploy(setup,draft,tacticId){
  const config=mobaTacticById(tacticId);
  check(config&&setup.tactic.blue.kind==='legacy');
  const copy=structuredClone(setup);
  const selected=['blue','red'].flatMap(side=>[...draft.bans[side],...draft.picks[side]].map(h=>h.id));
  check(new Set(selected).size===20&&selected.every(id=>heroById(id)));
  const assigned=draftRoster(copy.roster,draft);
  for(const side of ['blue','red']){
    const picked=draft.picks[side].map(h=>h.id);
    check(new Set(picked).size===5&&draft.bans[side].length===5);
    for(const id of seats.filter(s=>s[0]===side[0])){
      const {heroId,spells}=assigned[id];
      check(picked.includes(heroId));
      copy.roster[id]={heroId,spells};
    }
  }
  copy.tactic.blue.config=structuredClone(config);
  return copy;
}

// Preserve only authoritative area geometry. Player effects already travel on
// each seat. Repeating the engine's ended-state log would grow every frame.
export function practiceZones(snap){
  const active=snap.combatStates?.active.filter(z=>z.kind.startsWith('zone-')&&z.shape);
  return active?.length?{combatStates:{version:'CombatState.v1',active:structuredClone(active)}}:{};
}
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const positive=n=>Number.isFinite(n)&&n>0;
function validZone({kind,sourceId,side,startedAt,activeFrom,until,shape}){
  return seats.includes(sourceId)&&side===(sourceId[0]==='b'?'blue':'red')&&
    [startedAt,activeFrom,until].every(Number.isFinite)&&startedAt<=activeFrom&&activeFrom<=until&&
    (kind==='zone-dot'?pair(shape?.c)&&positive(shape.r):
      ['zone-wall','zone-dashwall'].includes(kind)&&pair(shape?.a)&&pair(shape.b)&&positive(shape.w));
}

export function openPractice(setup,version){
  const {engine,run,rulesetId}=createPractice(setup,version);
  const tracker=new BattleEventTracker(),log=[],frames=[];
  const roster=structuredClone(setup.roster);
  const heroAssign=Object.fromEntries(seats.map(id=>[id,roster[id].heroId]));
  const track={version:CORE,policy:version,rulesetId,
    roster,frames,events:run.events,casts:run.casts,ledger:run.ledger,result:null};
  let blockers;
  function capture(){
    const snap=engine.snapshot();
    log.push(...tracker.update(snap));
    const alive=Object.keys(snap.towers).filter(id=>snap.towers[id].hp>0);
    if(!blockers||blockers.size!==alive.length||alive.some(id=>!blockers.has(id))){
      blockers=structureMask(Object.fromEntries(alive.map(id=>[id,1])));
    }
    frames.push({...(hasField(version)?recordArena(track,snap):{}),ts:snap.ts,...practiceZones(snap),fx:structuredClone(snap.fx),evolution:run.snapshot(),reviewBlockers:blockers,
      players:snap.players.map(({id,role,side,pos,hp,mhp,dead,state,mlv,lv,statusEffects})=>
        ({id,role,side,pos:{...pos},hp,mhp,dead,state,mlv,lv,statusEffects:structuredClone(statusEffects)}))});
    if(snap.over)track.result=snapshotToBattleResult(snap,log,{heroAssign});
  }
  capture();
  return {track,advance(){
    if(track.result)return false;
    run.step();
    capture();
    return true;
  }};
}

// No engine, player profile, reward or setup in the portable observer archive.
function validate(track){
  check(track.rulesetId===undefined||['practice.evo.v1','practice.evo.v2'].includes(track.rulesetId));
  check(!track.arena||hasField(track.policy));
  checkArena(track);
  const {result,frames,roster,ledger,casts}=track;
  check(isBattleResult(result)&&frames.length>1&&result.duration===frames.at(-1).ts&&result.players.length===10&&
    ['blue','red'].includes(result.winner)&&seats.includes(result.mvpId));
  const point=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y);
  check(result.players.filter(p=>p.mvp).length===1&&result.players.some(p=>p.mvp&&p.id===result.mvpId));
  check(result.players.every(p=>[p.k,p.d,p.a,p.dmg,p.heal].every(Number.isFinite)));
  check(new Set(seats.map(id=>roster[id].heroId)).size===10);
  let prior=0;
  const blades=new Map(),threads=new Map();
  for(const event of track.events){
    const {id,kind,t}=event;
    if(kind==='reset'){blades.delete(id);threads.delete(id);}
    if(kind==='prismGone')blades.delete(id);
    if(kind==='castBlade'||kind==='reel'){
      check(track.policy===V16&&event.hero==='mirrorshot'&&point(event.end)&&
        seats.includes(event.target)&&event.target[0]!==id[0]);
      if(kind==='castBlade'){
        check(event.until===t+7);
        blades.set(id,event);
      }else{
        const blade=blades.get(id);
        check(blade&&blade.until>t&&point(event.from)&&blade.end.x===event.from.x&&blade.end.y===event.from.y&&
          event.until>t&&event.until<=t+1&&event.end.x===event.pos.x&&event.end.y===event.pos.y);
        blades.delete(id);
      }
    }
    if(kind==='eraseRune'){
      check(track.policy===V16&&event.hero==='fuwenbianzhi'&&threads.get(id)?.target===event.target);
      threads.delete(id);
    }
    if(kind==='thread'||event.seal!=null){
      check(track.policy===V16&&event.hero==='fuwenbianzhi'&&['W','E'].includes(event.seal)&&point(event.end));
      if(kind==='thread'){
        check(event.until>t&&seats.includes(event.target)&&event.target[0]===id[0]&&event.target!==id);
        threads.set(id,event);
      }else{
        const thread=threads.get(id);
        check(kind==='invoke'&&thread?.until>t&&thread.seal===event.seal&&thread.target===event.via&&point(event.from));
        check(typeof event.remote==='boolean'&&(!event.remote||event.seal==='W'&&
          thread.end.x===event.from.x&&thread.end.y===event.from.y));
        threads.delete(id);
      }
    }
    check(Number.isFinite(event.t)&&event.t>=prior&&seats.includes(event.id)&&point(event.pos));
    if(event.kind==='trace')check(event.route?.length===3&&event.route.every(point));
    if(event.end)check(point(event.end));
    if(event.from)check(point(event.from));
    if(['stalk','juke','packDone','sidestep','breakArc'].includes(event.kind)){
      check(hasCommitWindow(track.policy));
      if(event.kind==='breakArc')check(event.hero==='xuanfeng');
      else check(event.hero==='langwang'&&typeof event.unit==='string');
      if(event.kind==='stalk'){
        const w=frames[event.t*2]?.evolution.actors[event.id]?.field?.wolf;
        check(w?.intent&&w.id===event.unit&&w.intent.target===event.target&&w.intent.at===event.until&&
          w.intent.end.x===event.end?.x&&w.intent.end.y===event.end?.y);
      }
    }
    prior=event.t;
  }
  for(const id of seats)check(heroById(roster[id].heroId)?.id===roster[id].heroId&&
    result.players.some(p=>p.id===id&&p.heroId===roster[id].heroId));
  for(const f of frames){
    for(const [id,a] of Object.entries(f.evolution.actors)){
      if(a.field?.mirror?.blade)check(track.policy===V16&&roster[id].heroId==='mirrorshot'&&point(a.field.mirror.end));
      if(a.flight?.until!=null||a.cell)check(hasRoutes(track.policy));
      if(!hasRoutes(track.policy))continue;
      const p=f.players.find(v=>v.id===id),flight=a.flight,cell=a.cell;
      if(flight)check(roster[id].heroId==='tiankong'&&!p.dead&&point(flight.from)&&point(flight.end)&&
        seats.includes(flight.id)&&flight.id!==id&&flight.id[0]===id[0]&&flight.t<=f.ts&&
        f.ts<flight.until&&flight.until-flight.t===Math.max(1.5,Math.ceil(Math.hypot(flight.from.x-flight.end.x,flight.from.y-flight.end.y)/10)*.5));
      if(flight?.bank){
        const b=flight.bank;
        check(hasField(track.policy)&&point(b.from)&&point(b.end)&&b.t>=flight.t&&b.t<f.ts&&
          flight.until-b.t<=2&&Math.hypot(b.end.x-b.from.x,b.end.y-b.from.y)<=(flight.until-b.t)*20);
      }
      if(a.field){
        check(hasField(track.policy)&&!p.dead);
        const {net,mirror,wind,wolf}=a.field;
        for(const [obj,idOf] of [[net,'hexweave'],[mirror,'mirrorshot'],[wind,'xuanfeng']]){
          if(obj)check(roster[id].heroId===idOf&&point(obj.end)&&obj.until>f.ts);
        }
        if(net?.anchor)check(point(net.anchor));
        if(wolf?.intent){
          const {from,end,target,at}=wolf.intent;
          check(hasCommitWindow(track.policy)&&point(from)&&point(end)&&at===f.ts+.5&&at<wolf.until&&
            target===wolf.target&&from.x===wolf.pos.x&&from.y===wolf.pos.y&&Math.hypot(from.x-end.x,from.y-end.y)<=1.60001);
        }
        if(wolf)check(roster[id].heroId==='langwang'&&wolf.owner===id&&point(wolf.pos)&&
          wolf.hp>0&&wolf.until>f.ts&&[1,2,3].includes(wolf.left)&&seats.includes(wolf.target)&&wolf.target[0]!==id[0]);
      }
      if(cell)check(roster[id].heroId==='mori'&&!p.dead&&point(cell.end)&&
        cell.t<=f.ts&&f.ts<cell.until&&cell.until-cell.t===2);
    }
    if(f.combatStates!==undefined)check(f.combatStates?.version==='CombatState.v1'&&
      Array.isArray(f.combatStates.active)&&f.combatStates.active.every(validZone));
    check(f.players.length===10&&new Set(f.players.map(p=>p.id)).size===10&&
      f.players.every(p=>seats.includes(p.id)&&p.side===(p.id[0]==='b'?'blue':'red')&&point(p.pos)&&
        Number.isFinite(p.hp)&&Number.isFinite(p.mhp)&&Array.isArray(p.statusEffects))&&Array.isArray(f.fx));
  }
  const byCast=new Map();
  let lastCastAt=0;
  for(const row of casts){
    check(Number.isFinite(row.t)&&seats.includes(row.id)&&row.t>=lastCastAt&&row.t<=result.duration);
    if(row.seq!==undefined){
      check(Number.isSafeInteger(row.seq)&&row.seq>0&&!byCast.has(row.seq));
      byCast.set(row.seq,row);
    }
    lastCastAt=row.t;
  }
  const towerIds=frames[0]?.reviewBlockers??new Set();
  const externalKinds=new Set(['passive-dot','passive-true','passive','ignite','tower']);
  const nextHitIndex=new Map();
  let lastHitAt=0;
  for(const row of ledger){
    const sourceOk=row.kind==='tower'?towerIds.has(row.id):
      seats.includes(row.id)||(row.kind==='ignite'&&row.id===null);
    check(sourceOk&&Number.isFinite(row.t)&&row.t>=lastHitAt&&row.t<=result.duration&&
      seats.includes(row.target)&&Number.isFinite(row.loss)&&row.loss>=0);
    if(row.kind!==undefined)check(externalKinds.has(row.kind));
    for(const key of ['raw','absorbed'])if(row[key]!==undefined)check(Number.isFinite(row[key])&&row[key]>=0);
    if(row.castSeq!==undefined){
      const cast=byCast.get(row.castSeq);
      const index=nextHitIndex.get(row.castSeq)??0;
      check(cast?.id===row.id&&cast.t<=row.t&&row.hitIndex===index);
      nextHitIndex.set(row.castSeq,index+1);
    }
    lastHitAt=row.t;
  }
  for(const event of track.events){
    if(event.kind==='reel'&&event.castSeq!==undefined){
      const cast=byCast.get(event.castSeq);
      check(cast?.id===event.id&&cast.t===event.t&&cast.skill==='mirrorshot:Q');
    }
  }
  validateTrack(track,{version:'career.v32p',roster});
  return track;
}
async function digest(bytes){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function savePractice(track){
  validate(track);
  const towers=[];
  let prev;
  const frames=track.frames.map(({reviewBlockers,...frame},index)=>{
    if(prev!==reviewBlockers)towers.push([index,[...reviewBlockers]]);
    prev=reviewBlockers;
    return frame;
  });
  const bytes=new TextEncoder().encode(JSON.stringify({...track,frames,towers}));
  check(bytes.length+100<=maxBytes);
  return new Blob([format+' '+await digest(bytes)+'\n',bytes],{type:'application/octet-stream'});
}
export async function readPractice(blob){
  check(blob.size<=maxBytes);
  const bytes=new Uint8Array(await blob.arrayBuffer());
  const i=bytes.indexOf(10);
  check(i>0&&i<100);
  const body=bytes.subarray(i+1);
  check(new TextDecoder().decode(bytes.subarray(0,i))===format+' '+await digest(body));
  const {towers,...track}=JSON.parse(new TextDecoder().decode(body));
  check(track.version===CORE&&(hasRoutes(track.policy)||[PRODUCT,CORE].includes(track.policy??CORE)));
  let mask,next=0;
  for(const [index,f] of track.frames.entries()){
    if(towers[next]?.[0]===index){
      mask=structureMask(Object.fromEntries(towers[next++][1].map(id=>[id,1])));
    }
    check(mask);
    f.reviewBlockers=mask;
  }
  check(next===towers.length);
  check(next>0);
  return validate(track);
}
