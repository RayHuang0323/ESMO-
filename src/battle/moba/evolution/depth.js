import {lineWalkable,isWalkable,HERO_RADIUS} from '../nav/mobaNavigation.js';
import {makeField} from './field.js';
import {V16} from './policies.js';
import {createRoutes,hasField,hasCommitWindow,hasRoutes} from './creative.js';
import {makeContinuum} from './continuum.js';

export const DEPTH='hero.evolution.v1.1';
export const extraHeroes=['yueying','dianguang','mori','tiankong','stoneguard','bingshuang','linghun'];
const init=()=>({rounds:6,reload:0});
// Which side of the line a-b is q on? Right on it is no side yet: a ridge is drawn through its target,
// and rounding noise must not decide where that hero came from.
const sign=(a,b,q)=>{
  const x=b.x-a.x,y=b.y-a.y,cross=x*(q.y-a.y)-y*(q.x-a.x);
  return cross*cross<=1e-12*(x*x+y*y)?0:Math.sign(cross);
};
const unit=(a,b)=>{
  const l=Math.hypot(b.x-a.x,b.y-a.y)||1;
  return {x:(b.x-a.x)/l,y:(b.y-a.y)/l};
};
export function makeDepth({e,skill,policy,core,roles,states,emit,visible,active,alive,locked,engage,distance,segment,blank,defer,move: queueMove,byHeroId}){
  const casts=[],unitHits=[];
  const queueUnitHit=(attacker,apply)=>unitHits.push({attacker,apply});
  function flushUnitHits(){
    for(const hit of unitHits.splice(0).sort((a,b)=>
      e.heroSkills[a.attacker.id].Q.skillId.localeCompare(e.heroSkills[b.attacker.id].Q.skillId))) hit.apply();
  }
  const S=new Map([...roles.keys()].map(p=>[p,init()]));
  const enemies=p=>e.players.filter(q=>visible(p,q)).sort((a,b)=>distance(p.pos,a.pos)-distance(p.pos,b.pos)||a.id.localeCompare(b.id));
  const allies=p=>e.players.filter(q=>q!==p&&q.side===p.side&&alive(q)).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp||a.id.localeCompare(b.id));
  const stopped=p=>locked(p,e.t)||e.t<p.heroSkillRootUntil||!!e._heroTaunter(p);
  const immune=q=>e._heroSkillControlImmune(q);
  const walk=(a,b)=>isWalkable(b.x,b.y,HERO_RADIUS,e._aliveStructs)&&lineWalkable(a,b,HERO_RADIUS,e._aliveStructs);
  const root=(q,duration)=>{
    if(immune(q))return false;
    const until=e.t+duration;
    defer(q,()=>{if(alive(q))q.heroSkillRootUntil=Math.max(q.heroSkillRootUntil??0,until);});
    return true;
  };
  // Before moba-sim.v36 the engine remembers the strongest guard ever given, also after it ran out. A rescue must not bring that one back.
  const rescue=ally=>{
    if(!e._heroGuarded(ally))ally.heroSkillGuardReduction=0;
    e._applyHeroSkillGuard(ally,1.5,.24);
  };
  function move(p,to,kind,meta={}){
    const from={...p.pos};
    if(stopped(p)||!walk(from,to)||distance(from,to)<.25)return false;
    queueMove(p,p,to,goal=>{
      e._navTeleport(p,goal);
      emit(p,kind,{from,end:{...p.pos},...meta});
    });
    return true;
  }
  const plan=core&&hasField(policy)?makeField({retrieval:policy===V16,commitWindow:hasCommitWindow(policy),e,S,roles,emit,skill,distance,enemies,allies,alive,visible,stopped,walk,engage,queueMove}):null;
  const routes=core&&hasRoutes(policy)?createRoutes({e,plan,emit,skill,distance,enemies,allies,alive,stopped,walk,queueMove,rescue}):null;
  const special=core?makeContinuum({e,policy,roles,emit,distance,visible,alive,locked,walk,stopped,root,defer,queueMove,byHeroId}):null;
  function reset(p){
    plan?.remove(p);
    const a=states.get(p);
    if(a.echo)emit(p,'dissolve',{unit:a.echo.id});
    emit(p,'reset');
    S.set(p,init());states.set(p,blank());
    for(const q of e.players)if(q.heroSkillMarkSourceId===p.id&&roles.get(p)==='yueying')clearMark(q);
  }
  function onDeath(a,p){
    special?.death(a,p);
    if(S.has(p))reset(p);
    for(const [owner,s] of S){
      if(s.link?.ally===p){delete s.link;emit(owner,'unlink');}
      if(s.mark?.target===p){delete s.mark;emit(owner,'lost');}
      if(core&&s.pursue===p)delete s.pursue;
      if(s.chain?.target===p){delete s.chain;emit(owner,'cancel');}
      if(routes&&s.flight?.ally===p)routes.land(owner,s,true);
      else if(s.flight?.ally===p){delete s.flight;emit(owner,'ground');}
    }
  }
  function moveGoal(p){
    if(S.get(p)?.flight)return false;
    return plan?.steer(p);
  }
  function onCast(c){
    const {p,rule,slot,foe,from,target,end,objective}=c;
    if(core){
      casts.push({t:e.t,id:p.id,slot,skill:rule.skillId,mechanic:rule.mechanic,
        kind:objective?.lane?'lane':objective?'objective':'hero',
        target:objective?.memberId??objective?.objectiveId??foe?.id??null,
        seq:rule.evolutionCastSeq});
      special.cast(c);
      plan?.cast(c);
    }
    if(S.has(p))committed(p,objective?null:foe,slot,rule,from,target,end);
  }
  function committed(p,q,slot,rule,origin,destination,reach=destination){
    const s=S.get(p),f={skillId:rule.skillId,pos:origin,target:destination};
    if(active(p)&&(slot!=='R'||core))emit(p,'form'+slot,{end:{...f.target},mechanic:rule.mechanic});
    switch(f.skillId){
      case 'mori:Q':case 'mori:E':
        s.rounds-=slot==='Q'?1:rule.hitCount;
        if(s.rounds<0)throw Error('Negative magazine');
        emit(p,'volley',{rounds:s.rounds,slot,end:{...f.target}});
        if(!s.rounds){s.reload=e.t+2;emit(p,'reload',{until:s.reload});}
        break;
      case 'dianguang:Q':
        if(q&&visible(p,q)){
          s.chain={target:q,left:2,t:e.t};
          emit(p,'charge',{from:{...f.pos},end:{...p.pos},target:q.id});
        }break;
      case 'yueying:W':
        if(q&&visible(p,q)&&q.heroSkillMarkSourceId===p.id){
          s.mark={target:q,dir:unit(q.pos,p.pos),t:e.t};
          emit(p,'crescent',{target:q.id,end:{...q.pos},until:q.heroSkillMarkUntil});
        }break;
      case 'tiankong:W':
        if(s.beacon&&alive(s.beacon)&&!stopped(p)){
          if(routes){routes.launch(p,s);break;}
          s.flight={ally:s.beacon,end:{...s.beacon.pos},t:e.t};
          emit(p,'launch',{target:s.beacon.id,end:s.flight.end,until:e.t+1.5});
        }break;
      case 'linghun:E':
        if(q&&q!==p&&q.side===p.side){
          s.link={ally:q,until:e.t+5};emit(p,'link',{target:q.id,end:{...q.pos},until:s.link.until});
        }break;
      case 'stoneguard:E':case 'bingshuang:W':
        // The band is the wall itself. A cast at minions or camps raises no wall, only its aim is known.
        s.zone={a:{...f.pos},b:{...reach},until:e.t+rule.wallDuration,width:rule.wallWidth};
        emit(p,'ridge',{end:s.zone.b,until:s.zone.until});break;
      case 'bingshuang:E':
        if(s.zone&&s.zone.until>=e.t+rule.delay)s.ice={at:e.t+rule.delay,center:{...f.target},radius:rule.radius};
        break;
    }
  }
  function kitView(p,kit){
    const hero=roles.get(p);
    if(!hero||!alive(p))return kit;
    const s=S.get(p),temp={...kit};
    if(active(p)&&!locked(p,e.t)){
      temp.Q={...kit.Q,mechanic:'piercing-line',range:kit.Q.range+3,width:1.15,falloff:.78,travel:.4};
      temp.W={...kit.W,mechanic:'blink-shield',direction:'away',blinkDistance:3,shieldPctMaxHp:.09,shieldDuration:1.5};
      if(core)temp.R={...kit.R,mechanic:'team-guard',radius:7,guardDuration:2,reduction:.22};
      temp.E={...kit.E,mechanic:'delayed-area',delay:.8,radius:3.2};
    }
    if(hero==='mori'){
      if(s.reload&&e.t>=s.reload){s.reload=0;s.rounds=6;emit(p,'loaded',{rounds:6});}
      if(s.reload){delete temp.Q;delete temp.E;}
      else if(s.rounds){
        temp.E={...kit.E,hitCount:Math.min(kit.E.hitCount,s.rounds)};
        if(s.rounds===1||enemies(p).filter(q=>distance(q.pos,p.pos)<8).length>1&&s.rounds<3)delete temp.E;
      }
    }
    special?.prepare(p,temp);
    plan?.prepare(p,temp);
    if(s.chain||s.flight){for(const slot of Object.keys(temp))delete temp[slot];}
    if(hero==='tiankong'&&!s.flight){
      s.beacon=routes?routes.beacon(p):allies(p).find(q=>q.hp/q.maxHp<.8+e._riskV19(p)&&distance(p.pos,q.pos)>5&&distance(p.pos,q.pos)<=22&&
        walk(p.pos,q.pos)&&enemies(p).some(v=>distance(q.pos,v.pos)<10));
      if(!s.beacon||stopped(p))delete temp.W;
    }
    if(hero==='linghun'&&!allies(p).some(q=>distance(p.pos,q.pos)<=kit.E.range&&q.hp/q.maxHp<p.hp/p.maxHp))delete temp.E;
    return temp;
  }
  function hint(p,slot,rule){
    const hero=roles.get(p),s=S.get(p);
    if(hero==='tiankong'&&slot==='W'&&s.beacon&&!stopped(p)){
      return {use:true,targetId:s.beacon.id,reason:'reinforce'};
    }
    if(hero==='mirrorshot'&&slot==='W'){
      const target=enemies(p).find(q=>distance(q.pos,p.pos)>2&&distance(q.pos,p.pos)<=10);
      return {use:!s.mirror&&Boolean(target),targetId:target?.id,reason:'mirror-guard'};
    }
    return plan?.hint?.(p,slot,rule);
  }
  const clearMark=q=>{q.heroSkillMarkSourceId=null;q.heroSkillMarkUntil=0;q.heroSkillMarkAmp=0;};
  function hit(p,q,basic){
    if(routes&&basic&&roles.get(p)==='mori'&&visible(p,q))routes.eject(p,q,S.get(p));
    special?.hit(p,q);
    const s=S.get(p),m=s?.mark;
    if(!m||q!==m.target||e.t<=m.t||!alive(p)||!alive(q)||!visible(p,q)||stopped(p)||
      q.heroSkillMarkSourceId!==p.id||q.heroSkillMarkUntil<=e.t)return;
    const v=unit(q.pos,p.pos);
    if(v.x*m.dir.x+v.y*m.dir.y>.8)return;
    clearMark(q);delete s.mark;
    const applied=root(q,1);
    emit(p,applied?'consume':'resist',{target:q.id,end:{...q.pos}});
    if(applied&&p.hp/p.maxHp>.35+e._riskV19(p)&&(!core||enemies(p).filter(a=>distance(a.pos,q.pos)<5).length<=2))s.pursue=q;
  }
  function spend(p,s){
    if((core&&enemies(p).length>1&&allies(p).some(a=>a.hp/a.maxHp<.8&&distance(p.pos,a.pos)<=10))||s.charge<.055*p.maxHp||allies(p).some(a=>a.hp/a.maxHp<.7&&distance(p.pos,a.pos)<=14))return;
    const q=enemies(p).find(q=>distance(p.pos,q.pos)<6&&!immune(q)&&!(q.heroSkillRootUntil>e.t));
    if(!q||!root(q,1))return;
    const cost=s.charge*.7;s.charge-=cost;s.ready=e.t+3;
    emit(p,'clot',{spent:cost,remaining:s.charge,target:q.id,end:{...q.pos}});
  }
  function travel(p,s){
    if(s.chain&&e.t>s.chain.t){
      const c=s.chain,q=c.target;
      if(!visible(p,q)){delete s.chain;emit(p,'cancel');return;}
      const u=unit(p.pos,q.pos),d=distance(p.pos,q.pos);
      let side=c.left===2?1:-1;
      if(core){
        const danger=sign=>enemies(p).filter(v=>v!==q&&distance(v.pos,{x:p.pos.x-sign*2*u.y,y:p.pos.y+sign*2*u.x})<4).length;
        if(danger(-side)<danger(side))side=-side;
      }
      const advance=Math.min(2,d-2);
      const to={x:p.pos.x+advance*u.x-side*2*u.y,y:p.pos.y+advance*u.y+side*2*u.x};
      if(d>9||p.hp/p.maxHp<.25+e._riskV19(p)||!move(p,to,'arc',{target:q.id,step:3-c.left})){
        emit(p,'cancel');delete s.chain;
      }else if(--c.left===0)delete s.chain;
    }
    if(s.pursue){
      const q=s.pursue;delete s.pursue;
      if(visible(p,q)){
        const u=unit(p.pos,q.pos),d=Math.min(3,distance(p.pos,q.pos)-1.7);
        if(d>0)move(p,{x:p.pos.x+d*u.x,y:p.pos.y+d*u.y},'pursuit',{target:q.id});
      }
    }
    if(s.flight&&e.t>s.flight.t){
      if(routes)return routes.fly(p,s);
      if(core&&distance(s.flight.ally.pos,s.flight.end)>7){
        delete s.flight;emit(p,'ground');return;
      }
      const {ally,end,t}=s.flight;
      const ticks=Math.max(1,4-(e.t-t)*2);
      const to={x:p.pos.x+(end.x-p.pos.x)/ticks,y:p.pos.y+(end.y-p.pos.y)/ticks};
      if(stopped(p)||distance(p.pos,to)>8||!walk(p.pos,to)){
        delete s.flight;emit(p,'ground');return;
      }
      move(p,to,'glide',{target:ally.id});
      if(ticks===1){
        delete s.flight;
        const saved=alive(ally)&&distance(ally.pos,p.pos)<4;
        if(saved)rescue(ally);
        emit(p,saved?'rescue':'land',{target:ally.id,end:{...ally.pos}});
      }
    }
  }
  function region(p,s){
    const z=s.zone;
    if(!z)return;
    if(e.t>z.until){delete s.zone;delete s.ice;return;}
    const ice=roles.get(p)==='bingshuang';
    if(ice&&(!s.ice||s.ice.at>e.t))return;
    for(const q of enemies(p)){
      if(segment(q.pos,z.a,z.b)>z.width)continue;
      if(ice){
        if(distance(s.ice.center,q.pos)>s.ice.radius)continue;
      }else{
        const dir=sign(z.a,z.b,q.pos);
        if(!dir)continue;
        if(!z.dir){z.dir=dir;emit(p,'prime',{direction:dir,end:z.b});}
        if(z.dir===dir)continue;
      }
      const ok=root(q,1);
      emit(p,ok?(ice?'freeze':'fault'):'resist',{target:q.id,end:{...q.pos}});
      delete s.zone;break;
    }
    if(ice)delete s.ice;
  }
  function update(){
    special?.update();
    plan?.update();
    for(const [p,s] of S){
      if(!alive(p)){
        if(s.cell||s.link||s.chain||s.flight||s.zone||s.mark||s.reload||s.rounds!==6)reset(p);
        continue;
      }
      if(s.mark&&(s.mark.target.heroSkillMarkSourceId!==p.id||s.mark.target.heroSkillMarkUntil<=e.t)){
        delete s.mark;emit(p,'lost');
      }
      routes?.collect(p,s);
      travel(p,s);region(p,s);
      if(!s.link)continue;
      const {ally,until}=s.link;
      if(e.t>=until||!alive(ally)||distance(p.pos,ally.pos)>10){delete s.link;emit(p,'unlink');continue;}
      // Spend the link early to peel a critically injured ally. One transfer, no new shield.
      if(core&&!stopped(p)&&ally.hp/ally.maxHp<.32&&distance(p.pos,ally.pos)>5&&
        enemies(p).some(q=>distance(ally.pos,q.pos)<5)){
        const dir=unit(p.pos,ally.pos);
        if(move(p,{x:p.pos.x+dir.x*3,y:p.pos.y+dir.y*3},'interpose',{target:ally.id})){
          delete s.link;emit(p,'unlink');continue;
        }
      }
      if(!locked(p,e.t)&&ally.hp/ally.maxHp<p.hp/p.maxHp&&p.shieldUntil>e.t&&p.shield>0){
        const stock=ally.shieldUntil>e.t?ally.shield:0;
        const amount=Math.min(p.shield*.5,ally.maxHp*.2-stock);
        // Shared shields have a single expiry. Never shorten an existing ally shield.
        if(amount<1||(stock>0&&ally.shieldUntil>p.shieldUntil))continue;
        defer(p,()=>{
          if(!alive(p)||!alive(ally)||p.shieldUntil<=e.t)return;
          const liveStock=ally.shieldUntil>e.t?ally.shield:0;
          if(liveStock>0&&ally.shieldUntil>p.shieldUntil)return;
          const applied=Math.min(amount,p.shield,ally.maxHp*.2-liveStock);
          if(applied<1)return;
          p.shield-=applied;
          ally.shield=liveStock+applied;
          ally.shieldUntil=liveStock?Math.min(ally.shieldUntil,p.shieldUntil):p.shieldUntil;
          emit(p,'relay',{amount:applied,target:ally.id,end:{...ally.pos}});
        });
      }
    }
  }
  function mirror(p,s,risk){
    const prev=s.path.at(-1),t=e.t;
    if(prev&&(distance(prev,p.pos)>6||t-prev.t>2||!walk(prev,p.pos)))s.path=[];
    if(!s.path.length||distance(prev,p.pos)>=.45)s.path.push({...p.pos,t});
    if(s.path.length>3)s.path.shift();
    const a=s.echo;
    if(a){
      a.pos=a.route[++a.index];
      const victim=enemies(p).find(q=>distance(a.pos,q.pos)<=2.6&&(!core||walk(a.pos,q.pos)));
      if(victim){
        const blocked=e._heroGuarded(victim)||immune(victim)||(victim.shield>0&&t<victim.shieldUntil);
        if(!blocked)root(victim,1);
        emit(p,blocked?'shatter':'snare',{unit:a.id,target:victim.id,end:{...victim.pos}});
        s.echo=null;
      }else if(a.index===2){emit(p,'evade',{unit:a.id});s.echo=null;}
      return;
    }
    if(t<s.ready||stopped(p)||s.path.length<3||e._heroSkillStealthed(p)||
      !enemies(p).some(q=>s.path.some(a=>distance(q.pos,a)<5-risk*3)))return;
    const route=s.path.slice(),hp=Math.round(p.maxHp*.055);
    s.echo={route,index:0,id:p.id+'@'+t,owner:p.id,hp,pos:route[0]};
    s.ready=t+9;emit(p,'trace',{route,unit:s.echo.id,hp});
  }
  function occupyAttack(p,damage){
    const s=S.get(p);
    if(s?.flight)return true;
    if(plan?.intercept(p,damage,queueUnitHit))return true;
    if(e.t<s?.reload){
      if(enemies(p).some(q=>distance(p.pos,q.pos)<engage(p)))emit(p,'dry',{until:s.reload});
      return true;
    }
    if(!alive(p)||locked(p,e.t)||e._heroTaunter(p)||e._heroSkillStealthed(p))return false;
    const candidates=[...states].sort(([a,x],[b,y])=>
      (x.echo?distance(x.echo.pos,p.pos):Infinity)-(y.echo?distance(y.echo.pos,p.pos):Infinity)||
        roles.get(a).localeCompare(roles.get(b)));
    for(const [owner,s] of candidates){
      const a=s.echo;
      if(core&&a&&(!walk(a.pos,p.pos)||distance(a.pos,p.pos)>16))continue;
      if(!a||owner.side===p.side||!alive(owner)||distance(a.pos,p.pos)>=engage(p)||!walk(p.pos,a.pos))continue;
      if(enemies(p).some(q=>q.hp/q.maxHp<.25&&distance(p.pos,q.pos)<engage(p)))continue;
      queueUnitHit(p,()=>{
        if(a.hp<=0)return;
        const amount=Math.min(a.hp,damage);
        a.hp-=amount;
        emit(owner,a.hp?'chip':'breakClone',{unit:a.id,target:p.id,from:{...p.pos},end:{...a.pos},amount,hp:a.hp});
        if(!a.hp)s.echo=null;
      });
      return true;
    }
    return false;
  }
  function read(p){
    const s=S.get(p);
    return structuredClone({...(plan?.snapshot(p)??{}),rounds:s.rounds,reload:s.reload,zone:s.zone,ice:s.ice,
      link:s.link&&{id:s.link.ally.id,until:s.link.until},
      mark:s.mark&&{id:s.mark.target.id,dir:s.mark.dir,t:s.mark.t},
      chain:s.chain&&{id:s.chain.target.id,left:s.chain.left,t:s.chain.t},
      ...(s.cell?{cell:s.cell}:{}),
      flight:s.flight&&{...(routes?{until:s.flight.until,from:s.flight.from,...(s.flight.bank?{bank:s.flight.bank}:{})}:{}),id:s.flight.ally.id,end:s.flight.end,t:s.flight.t}});
  }
  const airborne=p=>!!S.get(p)?.flight;
  return {plan,casts,read,special,hit,update,spend,kitView,hint,onCast,onDeath,moveGoal,mirror,occupyAttack,flushUnitHits,airborne};
}
