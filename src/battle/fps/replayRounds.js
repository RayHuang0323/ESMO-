// One index per mounted replay. Keep numeric bounds, never retain frame objects.
export function indexRounds(frames){
  const rows=new Map();
  for(let i=0;i<frames.length;i++){
    const rnd=frames[i].rnd;
    if(!rows.has(rnd))rows.set(rnd,{rnd,first:i,last:i});
    else rows.get(rnd).last=i;
  }
  return rows;
}
export function seekInRound(frames,index,current,delta){
  const frame=frames[current],bounds=index?.get(frame.rnd);
  const desired=Math.max(0,frame.roundSec+delta);
  let closest=current,distance=Infinity;
  // Keep first-on-tie behaviour even with duplicate timestamps and old nonuniform replays.
  for(let i=bounds?.first??0;i<=(bounds?.last??frames.length-1);i++){
    const item=frames[i];
    if(item.rnd!==frame.rnd)continue;
    const gap=Math.abs(item.roundSec-desired);
    if(gap<distance){closest=i;distance=gap;}
  }
  return closest;
}
