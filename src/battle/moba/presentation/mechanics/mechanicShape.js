// The optional field `mechanics` of MobaReplay.v1: version and shape. No other imports, so the replay contract can read it.
export const MECHANIC_REPLAY_VERSION='MechanicReplay.v1';
export const MECHANIC_FIELD_TYPES=Object.freeze(['wolf','net','mirror','wind']);
const TYPES=MECHANIC_FIELD_TYPES,finite=v=>Number.isFinite(v);

/** First problem of the field, or null. */
export function mechanicsShapeError(m,players){
  if(!m||typeof m!=='object'||m.version!==MECHANIC_REPLAY_VERSION)return 'mechanics.version';
  if(!Array.isArray(m.kinds)||m.kinds.some(k=>typeof k!=='string'))return 'mechanics.kinds';
  const seat=i=>Number.isInteger(i)&&i>=0&&i<players,all=a=>Array.isArray(a)&&a.length>0&&a.every(finite),pairs=a=>all(a)&&a.length%2===0;
  let last=-Infinity;
  if(!Array.isArray(m.events))return 'mechanics.events';
  for(const r of m.events){
    if(!Array.isArray(r)||!finite(r[0])||r[0]<last||!seat(r[1])||!m.kinds[r[2]]||!finite(r[3])||!finite(r[4]))return 'mechanics.events';
    last=r[0];const x=r[5];
    if(x!==undefined&&(!x||typeof x!=='object'||['end','from','route'].some(k=>x[k]!==undefined&&!pairs(x[k]))))return 'mechanics.events';
  }
  const field=r=>{
    if(!Array.isArray(r)||!TYPES[r[0]]||!seat(r[1])||!finite(r[2])||!(r[3]===null||finite(r[3]))||!r[4])return false;
    const d=r[4];
    if(TYPES[r[0]]==='wolf')return pairs(d.path)&&Array.isArray(d.targets)&&d.targets.length>0&&d.targets.every(s=>finite(s?.[0])&&seat(s[1]))
      &&Array.isArray(d.intents)&&d.intents.every(s=>Array.isArray(s)&&s.length===7&&s.every((v,i)=>finite(v)||i===1&&v===null));
    return pairs(d.end)&&(d.anchor===undefined||all(d.anchor)&&d.anchor.length===3)&&(d.sides===undefined||Array.isArray(d.sides)&&d.sides.every(all))&&(TYPES[r[0]]==='mirror'||finite(d.r));
  };
  if(!Array.isArray(m.fields)||!m.fields.every(field))return 'mechanics.fields';
  if(!Array.isArray(m.bodies)||!m.bodies.every(r=>all(r)&&seat(r[0])&&r.length%3===1))return 'mechanics.bodies';
  if(!Array.isArray(m.lives)||!m.lives.every(r=>all(r)&&seat(r[1])))return 'mechanics.lives';
  return null;
}
