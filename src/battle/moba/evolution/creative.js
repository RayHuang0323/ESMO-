// Practice-only movement decisions. Never read a hidden opponent or synthesize a hit.
import {isWalkable,HERO_RADIUS} from '../nav/mobaNavigation.js';
export {CREATIVE,V14,V15,hasRoutes,hasField,hasCommitWindow} from './policies.js';
export const additions=['mirrorshot','hexweave','xuanfeng','langwang'];
// Player mastery (lv, not match mlv) improves the choice of route, never damage.
export function routeJudgment(stat,level){
  const practice=Math.min(.12,Math.max(0,(level??1)-1)*.012);
  return Math.max(0,Math.min(1,(stat??50)/100+practice));
}
export function createRoutes({e,emit,distance,enemies,allies,alive,stopped,walk,skill,plan,queueMove,rescue}){
  const ground=a=>isWalkable(a.x,a.y,HERO_RADIUS,e._aliveStructs);
  function beacon(p){
    if(stopped(p)||p.hp/p.maxHp<.38||p.recallT>0)return;
    const seen=enemies(p);
    if(seen.some(v=>distance(v.pos,p.pos)<4))return;
    const sense=skill(p,'mapAware');
    if(plan)return plan.choose(p,seen,sense);
    return allies(p).filter(q=>{
      const d=distance(q.pos,p.pos);
      return d>8&&q.hp/q.maxHp<.56+.3*sense&&ground(q.pos)&&
        seen.some(v=>distance(q.pos,v.pos)<9)&&
        seen.filter(v=>distance(q.pos,v.pos)<7).length<=1+Math.floor(2*sense);
    }).sort((a,b)=>score(a)-score(b))[0];
    function score(q){return q.hp/q.maxHp+distance(q.pos,p.pos)/450;}
  }
  function launch(p,s){
    const ally=s.beacon,from={...p.pos},end=plan?plan.endpoint(p,ally):{...ally.pos};
    if(plan)plan.cost(p,ally,from,end);
    const until=e.t+Math.max(1.5,Math.ceil(distance(from,end)/10)*.5);
    s.flight={ally,from,end,t:e.t,until,last:from};
    emit(p,'launch',{target:ally.id,from,end,until,crossing:!walk(from,end)});
  }
  function land(p,s,abort){
    const {ally}=s.flight,end=s.flight.bank?.end??s.flight.end;
    delete s.flight;
    if(!alive(p))return;
    queueMove(p,p,abort?{...p.pos}:end,goal=>{
      e._navTeleport(p,goal);
      const saved=!abort&&alive(ally)&&distance(ally.pos,p.pos)<4;
      if(saved)rescue(ally);
      emit(p,abort?'ground':saved?'rescue':'land',{target:ally.id,end:{...p.pos}});
    },2);
  }
  function fly(p,s){
    const {ally,until,last}=s.flight;
    if(plan&&alive(ally)&&!stopped(p)&&distance(last,p.pos)<=.25)plan.bank(p,s.flight);
    const {from,end,t}=s.flight.bank??s.flight;
    if(stopped(p)||!alive(ally)||distance(last,p.pos)>.25||!ground(end))return land(p,s,true);
    if(e.t>=until)return land(p,s,false);
    const u=(e.t-t)/(until-t);
    // Only the airborne interval can cross a wall. No pathfinding or free follow on landing.
    const to={x:from.x+(end.x-from.x)*u,y:from.y+(end.y-from.y)*u};
    queueMove(p,p,to,goal=>{
      Object.assign(p.pos,goal);
      s.flight.last=goal;
      emit(p,'glide',{target:ally.id,from:last,end:goal,overWall:!ground(goal)});
    },2);
  }
  function eject(p,q,s){
    if(s.cell||s.reload||!s.rounds||s.next>e.t||stopped(p)||!alive(p))return;
    const d=distance(p.pos,q.pos);
    if(d<1)return;
    const dx=(p.pos.x-q.pos.x)/d,dy=(p.pos.y-q.pos.y)/d;
    const sight=enemies(p);
    const options=[1,-1].map(k=>({x:p.pos.x+dx-k*dy*3,y:p.pos.y+dy+k*dx*3}))
      .filter(pt=>walk(p.pos,pt));
    const safety=a=>Math.min(...sight.map(v=>distance(v.pos,a)));
    if(skill(p,'positioning')>=.5)options.sort((a,b)=>safety(b)-safety(a));
    const end=options[0];
    if(!end)return;
    s.rounds--;s.next=e.t+2.5;
    s.cell={end,t:e.t,until:e.t+2};
    if(!s.rounds){s.reload=e.t+2;emit(p,'reload',{until:s.reload});}
    emit(p,'eject',{end,rounds:s.rounds,until:s.cell.until});
  }
  function collect(p,s){
    const c=s.cell;
    if(!c||c.t===e.t)return;
    const threat=enemies(p).find(q=>distance(q.pos,c.end)<2);
    const d=distance(p.pos,c.end);
    if(threat||e.t>=c.until||d>5||s.rounds>=6){
      delete s.cell;emit(p,threat?'contest':'expireCell',{end:c.end,target:threat?.id});return;
    }
    if(stopped(p)||p.hp/p.maxHp<.23||!walk(p.pos,c.end))return;
    const step=Math.min(1,(1.3+skill(p,'decision'))/(d||1));
    const from={...p.pos};
    const to={x:from.x+(c.end.x-from.x)*step,y:from.y+(c.end.y-from.y)*step};
    queueMove(p,p,to,goal=>{
      e._navTeleport(p,goal);
      if(distance(p.pos,c.end)>.35){emit(p,'cut',{from,end:{...p.pos}});return;}
      delete s.cell;
      s.rounds++;s.reload=0;
      const prior=p.heroSkillReadyAt.Q??0;
      if(prior>e.t+.5)p.heroSkillReadyAt.Q=Math.max(e.t+.5,prior-1);
      plan?.afterCatch(p);
      emit(p,'recover',{from,end:{...p.pos},rounds:s.rounds,saved:prior-(p.heroSkillReadyAt.Q??0)});
    });
  }
  return {beacon,launch,fly,land,eject,collect};
}
