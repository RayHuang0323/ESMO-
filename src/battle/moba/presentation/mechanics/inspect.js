// Read-only view of the mounted hero-mechanic effects for the browser checks (?diag=1). Reads the scene graph, not the data the scene was made from.
import {Box3,Vector3} from 'three';

const box=new Box3(),spot=new Vector3();
const visible=o=>{for(let n=o;n;n=n.parent)if(!n.visible)return false;return true;};
export function inspectMechanics(scene,frame){
  const heroes=new Map(),cues=[],fields=[];
  scene.traverse(o=>{if(o.userData?.heroId&&!heroes.has(o.userData.heroId))heroes.set(o.userData.heroId,o);});
  /** Distance on the ground between the drawn body of a hero and what the effect draws (0 = the effect touches the hero). */
  const gap=(o,seat)=>{
    const h=heroes.get(seat);if(!h)return null;
    box.setFromObject(o);if(box.isEmpty())return null;
    box.min.sub(o.position);box.max.sub(o.position);                   // without the step towards the camera (Cue.jsx)
    h.getWorldPosition(spot);spot.y=Math.min(box.max.y,Math.max(box.min.y,spot.y));
    return Math.round(box.distanceToPoint(spot)*10)/10;
  };
  scene.traverse(o=>{
    const m=o.userData?.mechanic;if(!m)return;
    let meshes=0;o.traverse(x=>{if(x.isMesh)meshes++;});
    const row={...m,shown:visible(o),meshes};
    if(o.name==='mechanic-cue')cues.push({...row,gap:row.shown?gap(o,m.seat):null,targetGap:row.shown&&m.target?gap(o,m.target):null});
    else fields.push(row);
  });
  return {t:frame?.mechanicTime??frame?.presentationTime??null,body:frame?.ts??null,track:!!frame?.mechanics,cues,fields,
    hidden:(frame?.heroes??[]).filter(h=>h.fogHidden).map(h=>h.id),lift:Object.fromEntries([...heroes].map(([id,h])=>[id,h.getObjectByName('hero-action-pivot')?.position.y??0]))};
}
