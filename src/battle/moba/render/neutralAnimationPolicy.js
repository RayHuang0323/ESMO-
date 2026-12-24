// Presentation only. Timestamps belong to the existing Battle snapshot.
export const NEUTRAL_CLIPS = Object.freeze({ Idle: 4, Move: 32 / 24, Attack: 1, Hit: 10 / 24, Death: 2 });

export function sampleNeutralAnimation(entity, ts, moving = false) {
  const age = (at) => Number.isFinite(at) && Number.isFinite(ts) ? ts - at : Infinity;
  const inClip = (a, name) => a >= 0 && a < NEUTRAL_CLIPS[name];
  if (!entity?.alive) {
    // Old recordings without a death timestamp have no invented death timeline.
    const deathAge = age(Number.isFinite(entity?.deathAt) ? entity.deathAt : entity?.hitAt);
    return { visible: inClip(deathAge, 'Death'), clip: 'Death', time: Math.max(0, Math.min(2, deathAge)), hit: null };
  }
  const attackAge = age(entity.attackAt), hitAge = age(entity.hitAt);
  const clip = inClip(attackAge, 'Attack') ? 'Attack' : moving ? 'Move' : 'Idle';
  const time = clip === 'Attack' ? attackAge : Math.max(0, ts || 0) % NEUTRAL_CLIPS[clip];
  return { visible: true, clip, time, hit: inClip(hitAge, 'Hit') ? hitAge : null };
}

export const NEUTRAL_ASSETS = Object.freeze({
  drake: { file: 'dragon', height: 7.23676 },
  baron: { file: 'baron', height: 12.80472 },
  brambleback: { file: 'red-buff', height: 6.70690 },
  sentinel: { file: 'blue-buff', height: 6.16377 },
  wolves: { file: 'wolf', height: 4.45273 },
  krug: { file: 'stone-beetle', height: 3.33263 },
});

// Blend only observations within one life. Keep events discrete until their tick.
// Derive speed from the recorded segment, never from per-render pixel movement.
export function neutralSegment(prev,next,a){
  if(!prev?.objectives||!next?.objectives||a>=1||!(next.ts>prev.ts)||next.ts-prev.ts>3)return next?.objectives;
  const blend=(q,p)=>{
    if(!q||q.id!==p.id)return p;
    if(!q.alive||!p.alive)return q;
    const dx=p.pos.x-q.pos.x,dy=p.pos.y-q.pos.y;
    const moved=Math.hypot(dx,dy);
    const row={...q,pos:{x:q.pos.x+a*dx,y:q.pos.y+a*dy},
      travel:moved>.018?Math.atan2(dx,dy):null};
    if(p.members)row.members=p.members.map((m,i)=>blend(q.members?.[i],m));
    return row;
  };
  return next.objectives.map((o,i)=>blend(prev.objectives[i],o));
}

export function turnNeutral(yaw,want,dt){
  if(!Number.isFinite(want))return yaw;
  if(dt<0||dt>1)return want;
  const d=Math.atan2(Math.sin(want-yaw),Math.cos(want-yaw));
  const cap=dt*4.2;
  return yaw+Math.min(cap,Math.max(-cap,d*(1-Math.exp(-dt*10))));
}
