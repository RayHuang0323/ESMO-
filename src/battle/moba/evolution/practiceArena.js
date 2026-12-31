// Optional private-practice channel. No simulation, no career replay schema changes.
// Immutable identity/home data live once; each row carries only observed attributes.
const fixed=({id,type,side,presentationKey,homePos,maxHp,members})=>
  ({id,type,side,presentationKey,homePos,maxHp,members:members?.map(fixed)});
const sample=o=>[o.pos.x,o.pos.y,o.hp,o.alive,o.targetId,o.hitAt,o.attackAt,o.deathAt,
  o.spawnedOnce,o.respawn,o.state,o.members?.map(sample)];
export function recordArena(track,snap){
  if(!snap.objectives)return {};
  track.arena??={version:1,layout:snap.objectiveLayout,towers:structuredClone(snap.towers),
    sites:snap.objectives.map(fixed)};
  return {fieldFrame:[Object.keys(track.arena.towers).map(k=>snap.towers[k].hp),snap.objectives.map(sample)]};
}
const finite=Number.isFinite, ratio=x=>finite(x)&&x>=0&&x<=1;
function requireRow(ok){if(!ok)throw Error('戰局資料不完整或版本不符');}
function validateSite(s,row,child=false){
  requireRow(typeof s.id==='string'&&finite(s.maxHp)&&s.maxHp>0&&(!s.homePos||[s.homePos.x,s.homePos.y].every(finite)));
  requireRow(Array.isArray(row)&&row.length===12&&finite(row[0])&&finite(row[1])&&ratio(row[2])&&
    typeof row[3]==='boolean'&&(row[4]==null||typeof row[4]==='string')&&row.slice(5,8).every(x=>x==null||finite(x))&&
    typeof row[8]==='boolean'&&finite(row[9])&&(row[10]==null||typeof row[10]==='string'));
  if(s.members){
    requireRow(!child&&Array.isArray(s.members)&&s.members.length<=10&&s.members.length===row[11]?.length);
    s.members.forEach((m,i)=>validateSite(m,row[11][i],true));
  }
}
export function checkArena(track){
  if(!track.arena){requireRow(track.frames.every(f=>!f.fieldFrame));return;}
  const {version,towers,sites}=track.arena;
  requireRow(version===1&&Array.isArray(sites)&&sites.length<=20&&towers&&Object.keys(towers).length<=50);
  for(const v of Object.values(towers))requireRow(finite(v.pos?.x)&&finite(v.pos?.y)&&ratio(v.hp));
  for(const f of track.frames){
    const [hp,rows]=f.fieldFrame??[];
    requireRow(Array.isArray(hp)&&hp.length===Object.keys(towers).length&&hp.every(ratio)&&
      Array.isArray(rows)&&rows.length===sites.length);
    sites.forEach((s,i)=>validateSite(s,rows[i]));
  }
}
function unpack(site,[x,y,hp,alive,targetId,hitAt,attackAt,deathAt,spawnedOnce,respawn,state,members]){
  return {...site,pos:{x,y},hp,alive,targetId,hitAt,attackAt,deathAt,spawnedOnce,respawn,state,
    members:site.members?.map((m,i)=>unpack(m,members[i]))};
}
const cache=new WeakMap();
export function arenaView(track,f){
  if(!track.arena||!f.fieldFrame)return f;
  if(!cache.has(f.fieldFrame)){
    const {towers,layout,sites}=track.arena,[hp,rows]=f.fieldFrame;
    cache.set(f.fieldFrame,{objectiveLayout:layout,
      towers:Object.fromEntries(Object.entries(towers).map(([k,v],i)=>[k,{...v,hp:hp[i]}])),
      objectives:sites.map((s,i)=>unpack(s,rows[i]))});
  }
  return {...f,...cache.get(f.fieldFrame)};
}
