// One pass over recorded events. Association requires an actor, window and (for summons) unit id.
// A cast, pursuit or attempted bite is not proof of damage.
const windows=[
 ['pack',5,'stalk sidestep juke huntWolf bite wolfDown lostTrail packDone'],
 ['launch',30,'glide redirect scatter ground rescue land'],
 ['eject',4,'press cut recover contest expireCell returnFire'],
 ['weave',6,'knotted extract'],['castBlade',7,'reel prismGone'],['prism',7,'bend prismGone'],['vortex',10,'carve tailwind breakArc'],
 ['unfold',25,'formQ formW formE formR breath fold interrupt'],['trace',10,'snare chip evade breakClone dissolve shatter'],
 ['charge',8,'arc cancel'],['crescent',12,'pursuit consume lost'],['link',20,'relay unlink'],
 ['ridge',12,'prime fault freeze resist'],['bank',15,'transfuse clot'],['forecast',12,'rewind expire'],
 ['anchor',15,'returnHome seal'],['rail',10,'contact pin veer deflect'],
 ['inscribe',18,'thread eraseRune invoke'],['remnant',22,'deny mantle possess']
];
const first=new Map(windows.map(([k,span,steps])=>[k,{span,steps:new Set(steps.split(' '))}]));
const terminal=new Set('wolfDown lostTrail packDone ground rescue land contest expireCell returnFire extract reel bend prismGone fold interrupt dissolve breakClone shatter cancel consume lost unlink freeze fault transfuse rewind expire returnHome seal pin veer deflect invoke deny possess'.split(' '));
export function cycles(events){
  const active=new Map(),clips=[];
  for(const e of events){
    const prev=active.get(e.id),rule=first.get(e.kind);
    if(e.kind==='reset'){active.delete(e.id);continue;}
    if(rule){
      const clip={hero:e.hero,id:e.id,start:e.t,end:e.t,events:[e]};
      active.set(e.id,{rule,clip,unit:e.unit});
      clips.push(clip);continue;
    }
    if(!prev||!prev.rule.steps.has(e.kind)||e.t-prev.clip.start>prev.rule.span)continue;
    if(prev.unit&&e.unit&&prev.unit!==e.unit)continue;
    prev.clip.events.push(e);
    prev.clip.end=e.t;
    if(terminal.has(e.kind))active.delete(e.id);
  }
  return clips.filter(c=>c.events.length>1);
}
