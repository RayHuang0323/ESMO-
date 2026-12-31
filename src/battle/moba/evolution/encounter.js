// Private experiment only. Install once on a disposable match, never on a career session.
import {hasField,hasCommitWindow,additions} from './creative.js';
import {CORE,newcomers} from './continuum.js';
import {DEPTH,extraHeroes,makeDepth} from './depth.js';
export const VERSION='hero.evolution.v1';
const alive=p=>!p.dead && p.hp>0;
const blank=()=>({charge:0,until:0,ready:0,last:-Infinity,path:[],echo:null});
const locked=(p,t)=>t<Math.max(p.heroSkillControlUntil??0,p.heroSkillSilenceUntil??0,p.heroSkillStunUntil??0);
function segment(q,a,b,distance){
  const x=b.x-a.x,y=b.y-a.y;
  const k=Math.max(0,Math.min(1,((q.x-a.x)*x+(q.y-a.y)*y)/(x*x+y*y||1)));
  return distance(q,{x:a.x+k*x,y:a.y+k*y});
}
export function createEvolution(e,roster,version,policy,slots,distance){
  const core=version===CORE,deeper=version===DEPTH||core;
  if((!deeper&&version!==VERSION) || e.t!==0 || !e.itemsOn || !e.heroSkillsOn) throw Error('Invalid evolution session');
  const roles=new Map(),states=new Map(),events=[];
  // Ties are settled by hero id: unique in a match, and it says nothing about side or seat.
  // Every loop of the layer walks its heroes in this order too.
  const byHeroId=(p,q)=>roster[p.id].heroId.localeCompare(roster[q.id].heroId);
  for(const p of [...e.players].sort(byHeroId)){
    const hero=roster[p.id]?.heroId;
    if(!(core&&hasField(policy)&&additions.includes(hero))&&!(core&&newcomers.includes(hero))&&!['longyi','jingxiang','xuemai'].includes(hero)&&!(deeper&&extraHeroes.includes(hero))) continue;
    if(e.heroSkills[p.id]?.Q?.skillId!==hero+':Q') throw Error('Roster mismatch');
    roles.set(p,hero);
    states.set(p,blank());
  }
  if(!roles.size&&!core) throw Error('Missing evolution heroes');
  const emit=(p,kind,extra={})=>{
    const row={t:e.t,id:p.id,hero:roles.get(p),kind,pos:{...p.pos},...extra};
    // Optional targets (e.g. expired shells) must have the same shape in Live and JSON.
    if(hasCommitWindow(policy)&&row.target===undefined)delete row.target;
    return events.push(row);
  };
  const visible=(p,q)=>alive(q)&&q.side!==p.side&&e._seenV20(p.side,q,e.players);
  const active=p=>roles.get(p)==='longyi'&&alive(p)&&e.t<states.get(p).until;
  // Scope attack reach to champion combat. Tower safety and macro navigation retain baseline reach.
  const engage=p=>e._engageRange(p);
  const attributes=new Map(Object.values(slots??{}).flat().map(s=>[s.id,s.stats]));
  // MatchSetup playerSlots are the fatigue-adjusted PlayerCombatProfile projection.
  const skill=(p,k)=>Math.max(0,Math.min(1,(attributes.get(p.id)?.[k]??70)/100));
  const effects=[];
  const defer=(owner,apply)=>effects.push({owner,apply});
  const moves=[];
  const move=(owner,target,to,apply,priority=0)=>moves.push({owner,target,to,apply,priority});
  const byHero=(a,b)=>byHeroId(a.owner,b.owner);
  function flushEffects(){
    for(const {apply} of effects.splice(0).sort(byHero))apply();
    const relocated=new Set();
    for(const {target,to,apply} of moves.splice(0).sort((a,b)=>b.priority-a.priority||byHero(a,b))){
      if(!alive(target)||relocated.has(target))continue;
      relocated.add(target);
      apply(to);
    }
  }
  const depth=deeper?makeDepth({e,skill,policy,core,roles,states,events,emit,visible,active,alive,locked,engage,distance,segment:(q,a,b)=>segment(q,a,b,distance),blank,defer,move,byHeroId}):null;
  // Everyone chooses a goal on the picture at the start of the tick, before anyone moves.
  // Asking inside the movement loop gave the side that moves second half-updated positions.
  const moveGoals=movers=>new Map([...movers].sort(byHeroId).map(p=>[p,depth?.moveGoal(p)]));
  const holds=new Map();
  const shieldHints=new Map();
  function beforeSkills(){
    shieldHints.clear();
    for(const defender of e.players){
      if(!alive(defender)){holds.delete(defender);continue;}
      const kit=e.heroSkills[defender.id];
      const entry=Object.entries(kit??{}).find(([,r])=>r.mechanic==='self-shield');
      if(!entry)continue;
      const [slot]=entry;
      if((defender.heroSkillLevels?.[slot]??1)<1 || e.t<(defender.heroSkillReadyAt[slot]??0))continue;
      const threats=[...roles.keys()].filter(p=>visible(defender,p)&&distance(p.pos,defender.pos)<=11);
      const hazard=threats.some(p=>active(p)||states.get(p).echo);
      const hold=holds.get(defender);
      const anticipate=threats.find(p=>roles.get(p)==='jingxiang'||roles.get(p)==='longyi');
      if(anticipate && !hazard && !locked(defender,e.t) && defender.hp/defender.maxHp>.6+e._riskV19(defender)
          && (!hold || e.t<hold.until)){
        if(!hold){
          holds.set(defender,{until:e.t+1.5});
          events.push({t:e.t,id:defender.id,hero:roster[defender.id].heroId,kind:'reserve',target:anticipate.id,slot,pos:{...defender.pos}});
        }
        shieldHints.set(defender,{slot,use:false});
      }else if(hold||hazard){
        // A visible attack gets first choice of a legal slot, never a second cast.
        shieldHints.set(defender,{slot,use:hazard?true:undefined,reason:hazard?'counter':'release'});
        if(!locked(defender,e.t)||e.t>=hold?.until)holds.delete(defender);
      }
    }
  }
  function kitView(p,kit){
    if(depth)return depth.kitView(p,kit);
    if(!active(p)||!kit.Q)return kit;
    return {...kit,Q:{...kit.Q,range:kit.Q.range+3,halfAngle:kit.Q.halfAngle*.48}};
  }
  function hint(p,slot,rule){
    const shield=shieldHints.get(p);
    if(shield?.slot===slot)return shield;
    return depth?.hint(p,slot,rule);
  }
  // Casts are judged together, once all of them have been executed. Judged one by one, an
  // earlier seat did not see the dash of a later seat, and the first Q in the list was copied.
  const executed=[];
  const onCast=c=>{executed.push(c);};
  function flushCasts(){
    for(const c of executed.splice(0).sort((a,b)=>byHeroId(a.p,b.p)))settleCast(c);
  }
  function settleCast(c){
    const shield=shieldHints.get(c.p);
    if(shield?.slot===c.slot&&shield.reason)events.push({
      t:e.t,id:c.p.id,hero:roster[c.p.id].heroId,kind:shield.reason,slot:c.slot,pos:{...c.p.pos},
    });
    depth?.onCast(c);
  }
  let castSeq=0;
  const hitIndex=new Map();
  const impacts=[],ledger=[],losses=new WeakMap();
  function onDamage(p,q,hit,rule,loss,absorbed,raw){
    if(!hit||p.side===q.side)return;
    const attribution={loss,skill:rule?.echoSource??rule?.skillId??null};
    losses.set(hit,attribution);
    if(core){
      const seq=rule?.evolutionCastSeq;
      const index=seq==null?null:(hitIndex.get(seq)??0);
      if(seq!=null)hitIndex.set(seq,index+1);
      ledger.push({t:e.t,id:p.id,target:q.id,skill:attribution.skill,
        loss,absorbed,raw,basic:!!hit.physAttackTaken,
        ...(seq!=null?{castSeq:seq,hitIndex:index}:{}),
        ...(rule?.evolutionMechanic?{mechanic:rule.evolutionMechanic}:{}),
      });
    }
  }
  function recordDamage(row){
    ledger.push({...row,skill:null,basic:false});
  }
  function afterDamage(rows){
    for(const [p,q,,hit] of [...rows].sort((a,b)=>byHeroId(a[0],b[0])||byHeroId(a[1],b[1]))){
      const {loss,skill:origin}=losses.get(hit)??{};
      losses.delete(hit);
      if(!loss || p.side===q.side)continue;
      depth?.plan?.impact(p,q,!!hit.physAttackTaken,origin);
      if(core&&roles.has(p)&&alive(p)&&visible(p,q))impacts.push({t:e.t,id:p.id,target:q.id,loss,basic:!!hit.physAttackTaken});
      const t=e.t;
      if(roles.get(q)==='longyi' && alive(q)){
        const s=states.get(q);
        if(t>=s.ready && t>s.last && s.charge<2){
          s.last=t;s.charge++;emit(q,'scale',{amount:s.charge});
        }
      }
      if(roles.get(p)==='xuemai'&&alive(p)){
        const s=states.get(p);
        const next=Math.min(p.maxHp*.10,s.charge+loss*.32);
        if(next>s.charge){s.charge=next;s.last=t;emit(p,'bank',{amount:next,loss});}
      }
      depth?.hit(p,q,!!hit.physAttackTaken);
      if(active(p))emit(p,'breath',{target:q.id,end:{...q.pos},loss,extended:distance(p.pos,q.pos)>engage(p),basic:!!hit.physAttackTaken});
    }
  }
  function decide(){
    const t=e.t;
    depth?.update();
    for(const [p,hero] of roles){
      if(additions.includes(hero)||extraHeroes.includes(hero)||newcomers.includes(hero))continue;
      const s=states.get(p);
      if(!alive(p)){
        if(s.until||s.charge||s.echo||s.path.length)emit(p,'reset');
        states.set(p,blank());continue;
      }
      if(s.charge && t-s.last>8){s.charge=0;emit(p,'fade');}
      const risk=e._riskV19(p);
      if(hero==='xuemai'){
        if(locked(p,t)||t<s.ready||s.charge<p.maxHp*.012)continue;
        const ally=e.players.filter(q=>q!==p&&q.side===p.side&&alive(q)&&distance(p.pos,q.pos)<=10
          &&q.hp/q.maxHp<.62+risk).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp||a.id.localeCompare(b.id))[0];
        if(!ally){depth?.spend(p,s);continue;}
        const grievous=e.items.ps.get(ally.id).grievous;
        const cut=Math.max(t<grievous.until?grievous.cut:0,e._igniteCut(ally));
        const amount=Math.min(ally.maxHp-ally.hp,s.charge*(1-cut));
        if(amount<=0)continue;
        const spent=s.charge;
        defer(p,()=>{
          if(!alive(p)||!alive(ally))return;
          const healed=Math.min(ally.maxHp-ally.hp,amount);
          if(healed<=0)return;
          ally.hp+=healed;p.heal+=healed;
          emit(p,'transfuse',{amount:healed,spent,cut,target:ally.id,end:{...ally.pos}});
          s.charge=0;s.ready=t+5;
        });
      }else if(hero==='longyi'){
        if(s.until && (t>=s.until||locked(p,t))){
          s.until=0;emit(p,locked(p,t)?'interrupt':'fold');
        }
        if(s.charge<2||t<s.ready||locked(p,t)||e._heroGuarded(p)||p.hp/p.maxHp<.22+risk)continue;
        const foes=e.players.filter(q=>visible(p,q)&&distance(p.pos,q.pos)<=10);
        if(!foes.length||foes.filter(q=>distance(p.pos,q.pos)<4).length>=2)continue;
        s.charge=0;s.until=t+(deeper?5:3);s.ready=t+8;
        emit(p,'unfold',{until:s.until,reach:engage(p)+4});
      }else if(deeper){
        depth.mirror(p,s,risk);
      }else{
        const prev=s.path.at(-1);
        if(prev&&(distance(prev,p.pos)>6||t-prev.t>2))s.path=[];
        if(!prev||!s.path.length||distance(prev,p.pos)>=.45)s.path.push({...p.pos,t});
        if(s.path.length>3)s.path.shift();
        if(s.echo){
          const {route,index}=s.echo;
          const victim=e.players.filter(q=>visible(p,q)&&segment(q.pos,route[index],route[index+1],distance)<=2.6)
            .sort((a,b)=>a.id.localeCompare(b.id))[0];
          if(victim){
            const guarded=e._heroGuarded(victim)||e._heroSkillControlImmune(victim)||(victim.shield>0&&t<victim.shieldUntil);
            if(!guarded)victim.heroSkillRootUntil=Math.max(victim.heroSkillRootUntil??0,t+1);
            emit(p,guarded?'shatter':'snare',{target:victim.id,end:{...victim.pos}});
            s.echo=null;
          }else if(++s.echo.index===2){emit(p,'evade');s.echo=null;}
          continue;
        }
        if(t<s.ready||locked(p,t)||s.path.length<3||e._heroSkillStealthed(p))continue;
        if(!e.players.some(q=>visible(p,q)&&s.path.some(a=>distance(q.pos,a)<5-risk*3)))continue;
        s.echo={route:s.path.slice(),index:0};s.ready=t+9;
        emit(p,'trace',{route:s.echo.route});
      }
    }
  }
  function snapshot(){
    const actors={};
    for(const [p,s] of states){
      actors[p.id]={charge:s.charge,until:s.until,ready:s.ready,
        echo:s.echo?structuredClone(s.echo):null,...depth?.read(p)};
    }
    return {version,t:e.t,actors,special:depth?.special?.snapshot(),cursor:events.length};
  }
  return {version,events,casts:depth?.casts,impacts,ledger,decide,snapshot,
    beforeSkills,kitView,hint,onCast,flushCasts,onDamage,recordDamage,afterDamage,flushEffects,nextCastSeq:()=>++castSeq,
    onDeath:depth?.onDeath,moveGoals,
    attackRange(p,base){return active(p)?base+4:base;},
    occupyAttack:depth?.occupyAttack,flushUnitHits:depth?.flushUnitHits,
    airborne:p=>!!depth?.airborne(p),
    step(){e.tick(.5);},
  };
}
