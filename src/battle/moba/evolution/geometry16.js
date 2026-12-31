// Private policy. No player references, second damage packet or cooldown mutation.
export function lineContains(a,b,q,width){
  const dx=b.x-a.x,dy=b.y-a.y,n=dx*dx+dy*dy;
  const x=q.x-a.x,y=q.y-a.y,t=x*dx+y*dy;
  return n>.01&&t>=0&&t<=n&&(x*dy-y*dx)**2<=width*width*n;
}
export function behind(a,b,range,walk){
  const r=Math.hypot(b.x-a.x,b.y-a.y);
  if(r<1||r+1.8>range)return null;
  for(const extension of [2.5,1.8]){
    if(r+extension>range)continue;
    const end={x:b.x+(b.x-a.x)*extension/r,y:b.y+(b.y-a.y)*extension/r};
    if(walk(a,end))return end;
  }
  return null;
}
// The copied base only contributes level-scaled direct power. Do not inherit
// on-hit effects, extra hit count, control or a second slot.
export function weaveRule(q,seal){
  const {skillId,echoSource,cooldown,damage,powerRatio,range,damageType}=q;
  if(!['projectile','piercing-line','cone-strike'].includes(q.mechanic)||
    ![damage,powerRatio,range].every(Number.isFinite))return q;
  const base={skillId,echoSource,cooldown,damage,powerRatio,range,damageType,version:1};
  if(seal==='W')return {...base,seal,mechanic:'piercing-line',width:.8,travel:.5,falloff:.78};
  if(seal==='E')return {...base,seal,mechanic:'cone-strike',range:Math.min(range,6),halfAngle:.57};
  return q;
}
