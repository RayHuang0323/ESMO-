import {applySkillLevelToRule} from '../skills/heroSkillLevels.js';
// One state slot per owner, serialized by value. Never store a live Player or
// skill reference in the replay. Ordinary cooldowns and ranks stay on the owner.
import {V16} from './policies.js';
import {weaveRule} from './geometry16.js';
import {hasRoutes} from './creative.js';
export const CORE='hero.evolution.v1.2';
export const PRODUCT='hero.evolution.v1.2.product1';
export const newcomers=['mingyun','huanjing','leimingcf','fuwenbianzhi','hunpo'];
const safeEcho=new Set(['projectile','control-target','root-target','target-mark','piercing-line','cone-strike','multi-strike']);
const copyPos=p=>({x:p.pos.x,y:p.pos.y});
export function makeContinuum({e,policy,roles,emit,distance,visible,alive,locked,walk,stopped,root,defer,queueMove,byHeroId}){
  const threads=new Map();
  // Several heroes can fall in one tick. The collector decides once, at the end of it.
  const fallen=[];
  const states=new Map(),ids=new Map(e.players.map(p=>[p.id,p]));
  const threats=(p,pos,r)=>e.players.filter(q=>visible(p,q)&&distance(q.pos,pos)<r);
  const blocked=(p,pos)=>threats(p,pos,2.8).length>0;
  function begin(p,kind,seconds,extra,rule){
    const row={kind,until:e.t+seconds,...extra};
    states.set(p,{row,rule});
    emit(p,kind,row);
  }
  function finish(p,kind,extra={}){
    const {row}=states.get(p);
    states.delete(p);
    emit(p,kind,{target:row.target,end:row.end,...extra});
  }
  function cast({p,foe:q,slot,rule,from,target,objective}){
    const hero=roles.get(p),state=states.get(p);
    if(rule.echoSource){
      if(!state||state.row.kind!=='inscribe')throw Error('Unowned rune');
      let variant={};
      if(rule.seal){
        const ally=ids.get(rule.via),mark=threads.get(p);
        const bolt=rule.seal==='W'&&e.heroSkillPending.findLast(x=>x.p===p&&x.rule===rule);
        if(bolt&&mark?.ally===ally&&alive(ally)&&walk(p.pos,mark.end)&&!threats(p,mark.end,1.4).length&&visible(p,q)&&distance(mark.end,target)<=rule.range&&
          distance(mark.end,target)>.1&&walk(mark.end,target)){
          bolt.from={...mark.end};bolt.end={...target};
        }
        variant={seal:rule.seal,remote:!!bolt&&bolt.from.x===mark?.end.x&&bolt.from.y===mark.end.y,from:bolt?.from??{...from},end:bolt?.end??{...target},via:rule.via};
        threads.delete(p);
      }
      finish(p,'invoke',{skill:rule.echoSource,target:q?.id,end:{...target},...variant});
      return;
    }
    if(objective)return;
    if(policy===V16&&hero==='fuwenbianzhi'&&['W','E'].includes(slot)&&q&&q!==p&&alive(q)&&q.side===p.side){
      const until=e.t+rule.duration;
      // Set the seal on the reachable part of the tether. A blocked
      // endpoint never grants a remote origin behind terrain.
      const end=[1,.75,.5].map(k=>({x:p.pos.x+(q.pos.x-p.pos.x)*k,y:p.pos.y+(q.pos.y-p.pos.y)*k}))
        .find(v=>walk(p.pos,v)&&distance(p.pos,v)>1&&!threats(p,v,1.4).length);
      if(end){
        threads.set(p,{ally:q,slot,until,end});
        emit(p,'thread',{target:q.id,seal:slot,end,until});
      }
    }
    if(state?.row.kind==='mantle'&&slot==='E'){
      if(policy===PRODUCT||hasRoutes(policy)){
        if(rule.mechanic!==(state.row.stance==='bow'?'piercing-line':'dash-blast'))return;
        finish(p,'possess',{stance:state.row.stance,from:{...from},end:copyPos(q),target:q.id});
      }else emit(p,'possess',{stance:state.row.stance,end:copyPos(q),target:q.id});
    }
    if(slot==='Q'&&safeEcho.has(rule.mechanic)&&e.heroSkillBaseRules?.[p.id]?.Q?.mechanic===rule.mechanic&&!e._heroSkillStealthed(p)){
      for(const [a,h] of roles){
        if(h!=='fuwenbianzhi'||!alive(a)||states.has(a)||!visible(a,p)||locked(a,e.t)||
          distance(a.pos,p.pos)>13||rule.skillId==='fuwenbianzhi:Q')continue;
        begin(a,'inscribe',12,{target:p.id,end:copyPos(p),skill:rule.skillId},Object.freeze({...e.heroSkillBaseRules[p.id].Q}));
      }
    }
    if(!alive(p)||state)return;
    if(hero==='mingyun'&&slot==='W'&&alive(q)&&p.side===q.side){
      begin(p,'forecast',2.5,{target:q.id,end:copyPos(q),hp:q.hp});
    }
    if(hero==='huanjing'&&slot==='E'){
      const guest=rule.blinkMode==='pull-to-caster'?q:p;
      const end={...(guest===p?from:target)};
      if(distance(guest.pos,end)>1&&walk(guest.pos,end))
        begin(p,'anchor',4,{target:guest.id,end,hp:guest.hp});
    }
    if(hero==='leimingcf'&&slot==='E'&&visible(p,q)&&distance(from,p.pos)>1){
      begin(p,'rail',3,{target:q.id,from:{...from},end:copyPos(q)});
    }
  }
  function hit(p,q){
    const row=states.get(p)?.row;
    if(row?.kind!=='rail'||row.target!==q.id||!alive(p)||!visible(p,q)||e.t>=row.until||stopped(p))return;
    if(row.first==null){row.first=e.t;emit(p,'contact',{target:q.id,end:copyPos(q)});return;}
    if(e.t<=row.first)return;
    const a=row.from,b=row.end;
    const length=distance(a,b);
    if(length<.1||Math.abs((b.x-a.x)*(q.pos.y-a.y)-(b.y-a.y)*(q.pos.x-a.x))>length*2||
      distance(p.pos,q.pos)>6){finish(p,'veer');return;}
    finish(p,root(q,1)?'pin':'deflect',{end:copyPos(q)});
  }
  function death(killer,q){
    threads.delete(q);
    for(const [a,t] of threads)if(t.ally===q)threads.delete(a);
    states.delete(q);
    for(const [p,{row}] of states){
      if(row.target===q.id&&['rail','anchor','forecast'].includes(row.kind))finish(p,'expire');
    }
    for(const [p,h] of roles){
      if(h!=='hunpo'||!alive(p)||states.has(p)||p.side!==killer.side||q.side===p.side||
        !e._seenV20(p.side,q,e.players)||distance(p.pos,q.pos)>10)continue;
      if(p!==killer&&(q.heroSkillMarkSourceId!==p.id||!(q.heroSkillMarkUntil>e.t)))continue;
      const stance=e._engageRange(q)>6?'bow':'hook';
      fallen.push({p,q,row:{target:q.id,end:copyPos(q),stance}});
    }
  }
  function prepare(p,kit){
    const s=states.get(p);
    if(!s||s.row.until<=e.t||locked(p,e.t))return;
    const {row,rule}=s;
    if(row.kind==='inscribe'&&kit.Q&&threats(p,p.pos,rule.range).length){
      // Never borrow a level, a slot identity, a cooldown refund or a second copy.
      kit.Q={...applySkillLevelToRule(rule,p.heroSkillLevels?.Q||1),skillId:kit.Q.skillId,cooldown:kit.Q.cooldown,echoSource:row.skill};
      const thread=threads.get(p);
      if(thread&&thread.until>e.t&&alive(thread.ally)&&distance(p.pos,thread.end)<=8&&!threats(p,thread.end,1.4).length){
        const ally=thread.ally;
        const near=threats(p,p.pos,Math.min(6,rule.range));
        if(thread.slot==='W'&&walk(p.pos,thread.end)&&distance(p.pos,thread.end)>1&&
           threats(p,thread.end,rule.range).some(q=>distance(q.pos,p.pos)<=rule.range&&walk(thread.end,q.pos))||
           thread.slot==='E'&&near.length>=2&&rule.mechanic!=='cone-strike')
        {
          const shaped=weaveRule(kit.Q,thread.slot);
          if(shaped.seal)kit.Q={...shaped,via:ally.id};
        }
      }
    }
    if(row.kind==='mantle'&&kit.E&&row.stance==='bow')
      kit.E={...kit.E,mechanic:'piercing-line',width:1.15,falloff:.8,travel:.4,range:kit.E.range+3};
    if(row.kind==='mantle'&&kit.E&&row.stance==='hook')
      kit.E={...kit.E,mechanic:'dash-blast',dashStop:1.6,blastRadius:2.8,pathWidth:1,pathSlowFactor:.8,pathSlowDuration:1};
  }
  function update(){
    for(const {p,row} of fallen.splice(0).sort((a,b)=>byHeroId(a.q,b.q)))
      if(alive(p)&&!states.has(p))begin(p,'remnant',3,row);
    for(const [p,t] of threads){
      if(!alive(p)||!alive(t.ally)||t.until<=e.t)threads.delete(p);
      else if(threats(p,t.end,1.4).length){
        threads.delete(p);
        emit(p,'eraseRune',{end:t.end,target:t.ally.id});
      }
    }
    for(const [p,{row}] of states){
      if(!alive(p)){states.delete(p);continue;}
      const q=ids.get(row.target),end=row.end;
      if(row.kind==='forecast'){
        if(!alive(q)||distance(q.pos,end)>5||distance(p.pos,q.pos)>14){finish(p,'expire');continue;}
        if(e.t<row.until)continue;
        const cut=Math.max(e._igniteCut(q),e.items.ps.get(q.id).grievous.until>e.t?e.items.ps.get(q.id).grievous.cut:0);
        const amount=Math.max(0,Math.min(row.hp-q.hp,q.maxHp*.14))*(1-cut);
        if(amount<=0||locked(p,e.t)){finish(p,'expire');continue;}
        defer(p,()=>{
          if(!alive(p)||!alive(q))return;
          const gain=Math.min(q.maxHp-q.hp,amount);
          q.hp+=gain;p.heal+=gain;
          finish(p,'rewind',{amount:gain,end:copyPos(q)});
        });
      }else if(e.t>=row.until)finish(p,'expire');
      else if(row.kind==='anchor'){
        if(!alive(q)||distance(q.pos,end)>12||blocked(p,end)){finish(p,'seal');continue;}
        if(stopped(q)||locked(p,e.t)||distance(q.pos,end)<1.5||!walk(q.pos,end))continue;
        if((q.hp<row.hp||q.hp/q.maxHp<.55+e._riskV19(p))&&
          threats(p,q.pos,7).length>threats(p,end,7).length){
          const from=copyPos(q);
          queueMove(p,q,end,goal=>{
            e._navTeleport(q,goal);
            finish(p,'returnHome',{from,end:copyPos(q)});
          },1);
        }
      }else if(row.kind==='rail'&&(!visible(p,q)||stopped(p)))finish(p,'veer');
      else if(row.kind==='remnant'){
        if(blocked(p,end)){finish(p,'deny');continue;}
        if(distance(p.pos,end)<7&&!locked(p,e.t)){
          const wait=policy===PRODUCT||hasRoutes(policy)?Math.min(14+(e._skillLagV38?.[p.id]??0),Math.max(0,(p.heroSkillReadyAt.E??0)-e.t)):0;   // moba-sim.v38: his own E can need the skill delay on top
          begin(p,'mantle',10+wait,{stance:row.stance,fallen:row.target,end,
            ...(policy===PRODUCT||hasRoutes(policy)?{readyAt:e.t+wait}:{})});
        }
      }
    }
  }
  const snapshot=()=>Object.fromEntries([...states].map(([p,s])=>[p.id,structuredClone(s.row)]));
  return {cast,hit,death,prepare,update,snapshot};
}
