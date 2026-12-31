// A telegraph is not a hit. Lock the point, not a tracking projectile.
export function telegraph(source,target,t){
  return {target:target.id,from:{...source.pos},end:{...target.pos},at:t+.5};
}
export function resolveContact(intent,target,t,walk,d){
  if(t<intent.at)return 'waiting';
  if(!target||target.id!==intent.target||t!==intent.at)return 'cancel';
  if(d(intent.end,target.pos)>1.85||d(intent.from,target.pos)>2.4||!walk(intent.from,target.pos))return 'evade';
  return 'commit';
}
export function evadeGoal(actor,intent,walk,risk){
  const {x,y}=actor.pos;
  const dx=x-intent.from.x,dy=y-intent.from.y,n=Math.hypot(dx,dy);
  const ux=n>.01?dx/n:actor.side==='blue'?-1:1,uy=n>.01?dy/n:0;
  const base=risk(actor,actor.pos);
  return [[ux,uy],[-uy,ux],[uy,-ux]].map(([a,b])=>({x:x+3*a,y:y+3*b}))
    .filter(z=>walk(actor.pos,z)&&risk(actor,z)<=base&&Math.hypot(z.x-intent.end.x,z.y-intent.end.y)>1.85)
    .sort((a,b)=>risk(actor,a)-risk(actor,b))[0];
}
