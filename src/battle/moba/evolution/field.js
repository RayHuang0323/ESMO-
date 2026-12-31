// Private 1.4 policy. No engine instances, private Player references or callbacks in snapshots.
import {behind,lineContains} from './geometry16.js';
import {telegraph,resolveContact,evadeGoal} from './commitWindow.js';
import {isWalkable,HERO_RADIUS} from '../nav/mobaNavigation.js';
const copy=p=>({...p.pos});
const toward=(a,b,d)=>{
  const k=Math.min(1,d/(Math.hypot(b.x-a.x,b.y-a.y)||1));
  return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k};
};
function flank(a,b,side,r){
  const d=Math.hypot(a.x-b.x,a.y-b.y)||1;
  return {x:a.x+side*r*(b.y-a.y)/d,y:a.y-side*r*(b.x-a.x)/d};
}
export function makeField({retrieval=false,commitWindow=false,e,S,roles,emit,skill,distance:d,enemies,allies,alive,visible,stopped,walk,engage,queueMove}){
  const dodgeAt=new WeakMap();
  const seenLast=new Map(),history=new Map(),units=new Map(),byId=new Map(e.players.map(p=>[p.id,p]));
  const ground=a=>isWalkable(a.x,a.y,HERO_RADIUS,e._aliveStructs);
  const ready=p=>alive(p)&&!stopped(p)&&!(p.recallT>0)&&!S.get(p)?.flight;
  const risk=(p,a)=>enemies(p).reduce((v,q)=>v+Math.max(0,7-d(q.pos,a)),0);
  const nearby=(p,a,r)=>enemies(p).find(q=>d(q.pos,a)<r);
  const later=(p,k,dt)=>{p.heroSkillReadyAt[k]=Math.max(p.heroSkillReadyAt[k]??0,e.t+dt);};
  function trim(p,k,dt){
    const end=p.heroSkillReadyAt[k]??0;
    if(end<=e.t+.5)return 0;
    p.heroSkillReadyAt[k]=Math.max(e.t+.5,end-dt);
    return end-p.heroSkillReadyAt[k];
  }
  function choose(p,seen,sense){
    return allies(p).filter(q=>{
      const range=d(p.pos,q.pos);
      const pressure=seen.filter(v=>d(q.pos,v.pos)<9).length;
      return range>8&&pressure&&pressure<=1+Math.floor(2*sense)&&!S.get(q)?.flight&&
        !q.recallT&&ground(q.pos)&&q.hp/q.maxHp<.51+.34*sense&&
        q.hp/q.maxHp>.08+range/1100&&(!nearby(p,p.pos,7)||range<38);
    }).sort((a,b)=>score(a)-score(b))[0];
    function score(q){return Math.abs(.4-q.hp/q.maxHp)+d(p.pos,q.pos)/250;}
  }
  function endpoint(p,q){
    const prev=history.get(q),a=q.pos;
    if(!prev||d(prev,a)>4)return {...a};
    const lead=Math.min(3.5,d(p.pos,a)/12)*skill(p,'mapAware');
    const options=[lead,lead*.55,0].map(k=>({x:a.x+(a.x-prev.x)*k,y:a.y+(a.y-prev.y)*k}));
    return options.find(x=>walk(a,x)&&risk(p,x)<=risk(p,a)+1)??{...a};
  }
  function bank(p,f){
    const remaining=f.until-e.t;
    if(f.bank||remaining>1.5||remaining<.5||d(f.ally.pos,f.end)<3)return;
    const end=endpoint(p,f.ally);
    if(d(end,f.end)>10+skill(p,'mapAware')*10||d(p.pos,end)>(remaining+.5)*20||!ground(end))return;
    f.bank={from:copy(p),t:e.t-.5,end};
    later(p,'Q',remaining+1);
    emit(p,'redirect',{target:f.ally.id,from:copy(p),end,until:f.until});
  }
  function cost(p,q,from,end){
    const extra=Math.ceil(d(from,end)/32);
    p.heroSkillReadyAt.W+=extra;
    emit(p,'lead',{target:q.id,from:copy(q),end,extra});
  }
  function afterCatch(p){S.get(p).follow=e.t+2;}
  // Override a normal navigation goal, never grant an extra move to an interceptor.
  function steer(p){
    if(!ready(p))return;
    const self=S.get(p);
    if(self?.cell&&p.hp/p.maxHp>.23&&walk(p.pos,self.cell.end))return false;
    if(self?.windStep&&self.windStep.at===e.t)return false;
    if(commitWindow&&skill(p,'decision')>=.45){
      for(const [owner,{wolf}] of units){
        if(wolf.intent?.target!==p.id||wolf.intent.at!==e.t||wolf.until<=e.t||!visible(p,owner))continue;
        if(wolf.hp<=Math.round(p.power*.65)&&d(p.pos,wolf.pos)<engage(p))continue;
        const goal=evadeGoal(p,wolf.intent,walk,risk);
        if(goal&&!e._mechanicGoalRefused(p,goal)){
          if(dodgeAt.get(p)!==e.t)emit(owner,'sidestep',{unit:wolf.id,target:p.id,from:copy(p),end:goal});
          dodgeAt.set(p,e.t);
          return goal;
        }
      }
    }
    if(p.hp/p.maxHp<.45||skill(p,'decision')<.35)return;
    for(const [owner,s] of S){
      if(!visible(p,owner)||!alive(owner))continue;
      const cell=s.cell,flight=s.flight;
      if(cell&&e.t<cell.until&&d(p.pos,cell.end)<4.5+skill(p,'decision')*3&&walk(p.pos,cell.end)&&
        risk(p,cell.end)<=risk(p,p.pos)+5&&owner.hp/owner.maxHp>.18&&!e._mechanicGoalRefused(p,cell.end)){
        if(!cell.challenger){
          cell.challenger=p.id;
          emit(owner,'press',{from:copy(p),end:cell.end,target:p.id});
        }
        if(cell.challenger===p.id)return cell.end;
      }
      if(flight&&flight.until-e.t<=1.5&&d(p.pos,flight.bank?.end??flight.end)<5){
        const goal=flight.bank?.end??flight.end;
        const away=toward(p.pos,{x:3*p.pos.x-2*goal.x,y:3*p.pos.y-2*goal.y},3);
        if(walk(p.pos,away)&&risk(p,away)<=risk(p,p.pos)&&!e._mechanicGoalRefused(p,away)){
          if(!flight.warned){flight.warned=true;emit(owner,'scatter',{target:p.id,from:copy(p),end:away});}
          return away;
        }
      }
    }
  }
  function prepare(p,temp){
    const s=S.get(p),h=roles.get(p);
    if(h==='mirrorshot'){
      if(!nearby(p,p.pos,11))delete temp.W;
    }
    if(h==='hexweave'){
      const q=allies(p).filter(v=>d(p.pos,v.pos)<(temp.E?.range??0)).sort((a,b)=>d(p.pos,a.pos)-d(p.pos,b.pos)||a.id.localeCompare(b.id))[0];
      s.exit=null;
      if(!q||!ready(q)||!ready(p)||!s.net||s.net.until<=e.t||!s.net.anchor){delete temp.E;return;}
      const exits=[s.net.anchor,copy(p)].filter(x=>d(q.pos,x)>1&&d(q.pos,x)<=temp.E.blinkDistance&&
        walk(q.pos,x)&&risk(q,x)+.4<risk(q,q.pos));
      exits.sort((a,b)=>risk(q,a)-risk(q,b));
      if(!exits.length){delete temp.E;return;}
      s.exit={id:q.id,end:exits[0]};
    }
    if(h==='langwang'&&units.has(p))delete temp.E;
  }
  function hint(p,slot){
    const exit=S.get(p)?.exit;
    if(roles.get(p)==='hexweave'&&slot==='E'&&exit){
      return {targetId:exit.id,to:exit.end,reason:'extract'};
    }
  }
  function cast({p,rule,foe,from,target,objective,mechanicLanding}){
    const s=S.get(p);
    if(!s||objective)return;
    const queued=()=>e.heroSkillPending.findLast(v=>v.p===p&&v.rule===rule);
    switch(rule.skillId){
      case 'mirrorshot:W':s.guard=e.t+rule.guardDuration;break;
      case 'mirrorshot:Q':{
        const bolt=queued(),m=s.mirror;
        if(!bolt||!m||m.until<=e.t||!visible(p,foe)||!walk(m.end,target)||d(m.end,target)>rule.range)return;
        if(retrieval&&m.blade){
          if(nearby(p,m.end,1.4)||!ready(p)||!walk(m.end,p.pos)||d(m.end,p.pos)>rule.range||
             !lineContains(m.end,p.pos,target,rule.width))return;
          bolt.from={...m.end};bolt.end=copy(p);
          bolt.rule={...rule,evolutionMechanic:'reel'};
          emit(p,'reel',{from:bolt.from,end:bolt.end,target:foe.id,until:bolt.at,
            ...(rule.evolutionCastSeq?{castSeq:rule.evolutionCastSeq}:{})});
          delete s.mirror;break;
        }
        const prev=seenLast.get(p)?.get(foe);
        if(prev&&d(prev,target)<4){
          const k=skill(p,'accuracy');
          const next={x:target.x+(target.x-prev.x)*k,y:target.y+(target.y-prev.y)*k};
          if(d(m.end,next)<rule.range&&walk(m.end,next))target=next;
        }
        const r=d(m.end,target);
        if(r<.1)return;
        const end={x:m.end.x+(target.x-m.end.x)*rule.range/r,y:m.end.y+(target.y-m.end.y)*rule.range/r};
        bolt.from=m.end;bolt.end=end;
        emit(p,'bend',{from:m.end,end,target:foe.id,until:e.t+rule.travel+.3});
        delete s.mirror;break;
      }
      case 'hexweave:Q':case 'hexweave:R':{
        s.net={end:{...target},radius:rule.radius,until:e.t+6,anchor:null};
        emit(p,'weave',{end:{...target},until:s.net.until});break;
      }
      case 'hexweave:E':
        if(mechanicLanding&&s.exit?.id===foe.id&&alive(foe)){
          emit(p,'extract',{target:foe.id,from:{...target},end:copy(foe)});
          delete s.net;
        }break;
      case 'xuanfeng:R':case 'xuanfeng:E':{
        if(s.wind?.ultimate&&rule.skillId.endsWith(':E'))break;
        s.wind={end:{...target},r:rule.radius,ultimate:rule.slot==='R'||rule.skillId.endsWith(':R'),
          until:e.t+rule.delay+(rule.dotDuration??2.5),stacks:0};
        emit(p,'vortex',{end:s.wind.end,until:s.wind.until,radius:rule.radius});break;
      }
      case 'langwang:E':{
        const bite=queued();
        if(!bite||bite.kind!=='multi-strike')return;
        if(!visible(p,foe))return;
        e.heroSkillPending.splice(e.heroSkillPending.indexOf(bite),1);
        const pos=[1,-1].map(k=>flank(from,target,k,2)).find(a=>walk(from,a))??{...from};
        const wolf={owner:p.id,id:p.id+'@'+e.t,pos,hp:Math.round(p.maxHp*.075),until:e.t+5,target:foe.id,left:rule.hitCount};
        units.set(p,{wolf,bite});
        emit(p,'pack',{unit:wolf.id,end:pos,until:wolf.until,target:foe.id});break;
      }
      case 'langwang:Q':if(units.has(p)&&visible(p,foe))units.get(p).wolf.target=foe.id;break;
    }
  }
  function impact(p,q,basic,source){
    const s=S.get(p),def=S.get(q);
    if(roles.get(q)==='mirrorshot'&&def.guard>e.t&&!def.mirror&&ready(q)&&visible(q,p)&&
       d(q.pos,p.pos)>2&&(basic||source)){
      const end=[1,-1].map(k=>flank(q.pos,p.pos,k,2.7)).find(x=>walk(q.pos,x)&&walk(x,p.pos));
      if(end&&(!retrieval||!basic)){
        def.mirror={end,until:e.t+7};
        emit(q,'prism',{target:p.id,end,until:def.mirror.until,saved:trim(q,'Q',4)});
      }
    }
    if(!s||!basic||!ready(p)||!visible(p,q))return;
    if(retrieval&&roles.get(p)==='mirrorshot'&&!s.mirror&&s.guard>e.t){
      const end=behind(p.pos,q.pos,e.heroSkills[p.id]?.Q?.range??0,walk);
      if(end&&!nearby(p,end,1.4)){
        s.mirror={end,until:e.t+7,blade:true};
        emit(p,'castBlade',{target:q.id,end,until:s.mirror.until});
      }
    }
    if(s.follow>=e.t){
      emit(p,'returnFire',{target:q.id,end:copy(q)});delete s.follow;
    }
    if(s.wind&&s.wind.until>e.t&&!s.windStep){
      const w=s.wind,center=w.end;
      const sign=w.side??1;
      const exits=[sign,-sign].map(k=>{
        const z=flank(p.pos,center,k,2.7);
        const radius=d(z,center)||1;
        const r=Math.min(radius+1,Math.max(radius-1,w.r+.9));
        return {k,end:{x:center.x+(z.x-center.x)*r/radius,y:center.y+(z.y-center.y)*r/radius}};
      }).filter(a=>walk(p.pos,a.end)&&d(q.pos,a.end)<engage(p)+2);
      if(skill(p,'positioning')>.45)exits.sort((a,b)=>risk(p,a.end)-risk(p,b.end));
      if(exits.length)s.windStep={...exits[0],at:e.t+.5,...(commitWindow?{target:q.id}:{})};
    }
    if(roles.get(p)==='langwang'&&units.has(p))units.get(p).wolf.target=q.id;
    if(s.net&&s.net.until>e.t&&d(s.net.end,q.pos)<=s.net.radius)trim(p,'E',1);
  }
  function remove(p){
    if(commitWindow&&units.has(p))release(p,'lostTrail');
    else units.delete(p);
    history.delete(p);
    for(const [owner,{wolf}] of units)if(wolf.target===p.id)release(owner,'lostTrail');
  }
  function release(owner,kind){
    const {wolf}=units.get(owner);
    emit(owner,kind,{unit:wolf.id,end:{...wolf.pos}});
    units.delete(owner);
  }
  function intercept(p,damage,queue){
    if(!ready(p)||e._heroSkillStealthed(p))return false;
    if(commitWindow&&(dodgeAt.get(p)===e.t||S.get(p)?.reload>e.t))return false;
    if(enemies(p).some(v=>v.hp/v.maxHp<.22&&d(v.pos,p.pos)<engage(p)))return false;
    const target=[...units].filter(([owner,{wolf}])=>alive(owner)&&wolf.until>e.t&&visible(p,owner)&&
      d(p.pos,wolf.pos)<engage(p)&&walk(p.pos,wolf.pos))
      .sort(([a,x],[b,y])=>d(p.pos,x.wolf.pos)-d(p.pos,y.wolf.pos)||roles.get(a).localeCompare(roles.get(b)))[0];
    if(!target)return false;
    const [owner,{wolf}]=target;
    queue(p,()=>{
      if(wolf.hp<=0)return;
      wolf.hp=Math.max(0,wolf.hp-damage);
      emit(owner,'huntWolf',{target:p.id,unit:wolf.id,hp:wolf.hp,from:copy(p),end:{...wolf.pos}});
      if(!wolf.hp)release(owner,'wolfDown');
    });
    return true;
  }
  function hunt(p,{wolf,bite}){
    const q=byId.get(wolf.target);
    if(!alive(p)||wolf.until<=e.t||!visible(p,q)||d(p.pos,wolf.pos)>15)return release(p,'lostTrail');
    if(commitWindow&&wolf.intent){
      const intent=wolf.intent;
      const state=resolveContact(intent,q,e.t,walk,d);
      if(state==='waiting')return;
      delete wolf.intent;
      if(state!=='commit'){
        emit(p,'juke',{unit:wolf.id,from:intent.from,end:intent.end,target:intent.target,reason:state});
        return;
      }
      return strike(p,q,wolf,bite);
    }
    const dest=toward(wolf.pos,q.pos,2.6);
    if(!walk(wolf.pos,dest))return release(p,'lostTrail');
    wolf.pos=dest;
    if(d(q.pos,dest)>1.6||!walk(dest,q.pos))return;
    if(commitWindow){
      if(wolf.until<=e.t+.5)return release(p,'lostTrail');
      wolf.intent=telegraph(wolf,q,e.t);
      emit(p,'stalk',{unit:wolf.id,from:wolf.intent.from,end:wolf.intent.end,target:q.id,until:wolf.intent.at});
      return;
    }
    strike(p,q,wolf,bite);
  }
  function strike(p,q,wolf,bite){
    const dest=wolf.pos;
    // Reuse a single existing damage packet, with its original falloff index. No recursive strike.
    const index=bite.rule.hitCount-wolf.left;
    const rule={...bite.rule,hitCount:index+1,finalMultiplier:wolf.left===1?bite.rule.finalMultiplier:1};
    e.heroSkillPending.push({...bite,rule,at:e.t+.5,foeId:q.id,hitIndex:index,target:copy(q)});
    wolf.left--;
    emit(p,'bite',{unit:wolf.id,target:q.id,from:{...dest},end:copy(q),remaining:wolf.left});
    if(!wolf.left)release(p,commitWindow?'packDone':'lostTrail');
  }
  function update(){
    for(const [p,s] of S){
      if(!alive(p)){remove(p);
        for(const k of ['net','mirror','guard','wind','windStep','follow','exit'])delete s[k];
        continue;
      }
      if(s.mirror&&(s.mirror.until<=e.t||nearby(p,s.mirror.end,1.4))){
        emit(p,'prismGone',{end:s.mirror.end});delete s.mirror;
      }
      if(s.net){
        const n=s.net;
        if(e.t>=n.until)delete s.net;
        else if(!n.anchor){
          const q=allies(p).find(v=>d(v.pos,n.end)<=n.radius&&ready(v));
          if(q){
            const candidates=[copy(p),history.get(q),history.get(p)].filter(z=>z&&walk(q.pos,z)&&d(q.pos,z)<=7);
            candidates.sort((a,b)=>risk(q,a)-risk(q,b));
            if(candidates.length){
              n.anchor=candidates[0];emit(p,'knotted',{target:q.id,end:n.anchor,until:n.until});
            }
          }
        }
      }
      if(s.wind?.until<=e.t){delete s.wind;delete s.windStep;}
      if(s.windStep&&s.windStep.at<=e.t){
        const {end,k,target}=s.windStep,w=s.wind;delete s.windStep;
        if(commitWindow){
          const foe=byId.get(target);
          if(!foe||!visible(p,foe)||d(foe.pos,end)>=engage(p)+2||risk(p,end)>risk(p,p.pos)+2){
            emit(p,'breakArc',{target,end});continue;
          }
        }
        if(ready(p)&&d(p.pos,end)<=4&&walk(p.pos,end)){
          const from=copy(p);
          queueMove(p,p,end,goal=>{
            e._navTeleport(p,goal);w.side=k;w.stacks++;
            emit(p,'carve',{from,end:copy(p),step:w.stacks});
            if(w.stacks>=2){
              const saved=trim(p,'Q',2);
              emit(p,'tailwind',{end:copy(p),saved});w.stacks=0;
            }
          });
        }
      }
    }
    for(const [p,u] of units)hunt(p,u);
    for(const [p,h] of roles)if(h==='mirrorshot')seenLast.set(p,new Map(alive(p)?enemies(p).map(v=>[v,copy(v)]):[]));
    for(const q of e.players)if(alive(q))history.set(q,copy(q));else history.delete(q);
  }
  function snapshot(p){
    const {net,mirror,wind}=S.get(p);
    const wolf=units.get(p)?.wolf;
    return net||mirror||wind||wolf?{field:{net,mirror,wind,wolf}}:{};
  }
  return {choose,bank,endpoint,cost,afterCatch,steer,cast,prepare,hint,impact,remove,intercept,update,snapshot};
}
