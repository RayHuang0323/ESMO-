// Original ESMO roster silhouettes. Identity follows the actor, never the live side.
// name, skin, hair, trim, cool jersey, warm jersey, crown shape, outerwear
export const looks=[
 ['赤嶺',0xbd7652,0x351e18,0xc84a32,0x346583,0xbd673f,'crest','cross'],
 ['霜線',0xe9ac83,0xbac2c3,0xe1d3ac,0x7291a2,0xc3a273,'watch','roll'],
 ['銅日',0x8c5135,0x221d20,0xe5a431,0x245c78,0x9b4a26,'cap','yoke'],
 ['松影',0xd49266,0x301e18,0x819565,0x365d66,0x9b753c,'hood','cape'],
 ['岩灰',0x734333,0x303236,0x91a1ad,0x46516e,0xb68b72,'curls','half'],
 ['深海',0xd8a380,0x302522,0x42b3ba,0x214866,0xbb744b,'pilot','roll'],
 ['琥珀',0x9e6249,0x633021,0xffbb49,0x2e5068,0xc57933,'beret','cross'],
 ['白隼',0xe5ac80,0xd4c7ad,0xe6e7df,0x607fa7,0xbb967c,'sweep','half'],
 ['墨藍',0x995537,0x181923,0x7287ba,0x354f88,0x9e5a43,'visor','cape'],
 ['赤砂',0xca8254,0x5a2f21,0x9e3835,0x3f7386,0xb35732,'band','yoke'],
];

// Live actors carry _gid from toFpsRoster. The actor ID is only a seat.
// Never allocate by roster order or resolve collisions by evicting a teammate.
export function identityKey(player){
 const key=[player.playerId,player._gid].find(x=>
  (typeof x==='string'&&x.trim())||Number.isFinite(x));
 return key==null?null:String(key).trim();
}

function lookIndex(player){
 const key=identityKey(player);
 if(key===null){
  // Historical frames and built-in squads may only supply t1…ct5.
  const seat=/^(ct|t)([1-5])$/.exec(player.id);
  if(seat)return (seat[1]==='t'?5:0)+Number(seat[2])-1;
 }
 let hash=0;
 for(const c of key??String(player.id))hash=(Math.imul(hash,31)+c.codePointAt(0))>>>0;
 return hash%looks.length;
}

export function rosterLooks(roster){
 return new Map(roster.map(player=>[player.id,lookIndex(player)]));
}

// All parts are local to the existing animated head/torso. The kit's ownership,
// batching, mobile shadows and disposal rules apply to these parts too.
export function buildIdentity(head,torso,m,index,{addSphere,addBox,addCylinder,makeMaterial}){
 const [name,skin,hair,accent,cool,warm,shape,coat]=looks[index];
 head.userData.identity=name;
 m.skin.color.setHex(skin);
 const ink=makeMaterial({color:hair,roughness:.89});
 const trim=makeMaterial({color:accent,roughness:.79});
 const ball=(n,x,y,z,w,h,d,mat,roll=0)=>{
  const mesh=addSphere(head,'Identity_'+n,1,[x,y,z],[w,h,d],mat,10);
  mesh.rotation.z=roll;
  return mesh;
 };
 const band=(n,y,w,h,d,mat,roll=0)=>{
  const mesh=addCylinder(head,'Identity_'+n,w*.98,w,h,[0,y,-.045],mat,[0,0,roll],16);
  mesh.scale.z=d/w;mesh.position.z=.008;
 };
 const plate=(n,x,y,z,w,h,d,mat,roll=0)=>addBox(head,'Identity_'+n,[w,h,d],[x,y,z],mat,[0,0,roll]);
 // Keep the tailored skin and brows visible. Different beard outlines and
 // eyewear are separate from team-coloured fabric.
 if([0,1,3,6,9].includes(index)){
  const full=index===1||index===6;
  ball('chin',0,full?-.405:-.435,.515,full?.423:.25,full?.263:.168,.25,ink);
  for(const sign of [-1,1]){
   if(full)ball('jaw',sign*.342,-.234,.405,.18,.315,.23,ink,sign*-.27);
   ball('moustache',sign*.121,-.227,.735,.158,.049,.054,ink,-sign*.20);
  }
 }
 if([2,5,8].includes(index)){
  const lens=makeMaterial({color:index===2?0x4e3122:index===5?0x182b32:0x222139,roughness:.27,metalness:.32});
  for(const sign of [-1,1]){
   ball('frame',sign*.215,.13,.652,.25,index===5?.175:.135,.078,m.polymer,sign*.1);
   ball('lens',sign*.215,.13,.685,.228,index===5?.15:.117,.071,lens,sign*.1);
   plate('temple',sign*.487,.14,.32,.044,.064,.58,m.polymer);
  }
  plate('bridge',0,.15,.72,.136,.045,.05,m.polymer);
 }
 switch(shape){
 case 'crest':
  ball('crop',0,.57,.02,.646,.435,.78,ink);
  ball('ridge',0,.844,.01,.155,.336,.757,trim);
  band('sweat',.465,.68,.106,.814,m.pants);
  break;
 case 'watch':
  ball('knit',0,.579,.01,.715,.567,.83,m.pants);
  band('rib',.49,.733,.245,.858,m.helmet);
  plate('tag',-.24,.495,.824,.19,.124,.041,trim);break;
 case 'cap':
  ball('crown',0,.605,.014,.707,.477,.845,m.helmet);
  ball('bill',0,.395,.613,.642,.065,.504,trim);
  plate('tab',0,.661,.855,.157,.116,.043,trim);break;
 case 'hood':
  ball('hood',0,.358,-.292,.875,.89,.86,m.fabric);
  for(const s of [-1,1])ball('cowl',s*.6,.052,.03,.203,.735,.45,m.fabric,s*.17);
  ball('peak',0,.62,.302,.719,.273,.543,m.helmet);
  ball('veil',0,-.238,.563,.549,.317,.385,m.armor);
  break;
 case 'curls':
  ball('fade',0,.604,.025,.68,.456,.793,ink);
  for(let i=0;i<9;i++)ball('coil',Math.sin(i*2.4)*.486,.744+.079*(i%3),Math.cos(i*2.4)*.51,.236,.242,.234,ink);
  for(const s of [-1,1])ball('phones',s*.624,.072,-.035,.15,.286,.229,trim);
  break;
 case 'pilot':
  ball('shell',0,.57,.022,.785,.537,.861,m.helmet);
  for(const s of [-1,1])ball('ear',s*.63,.091,-.08,.173,.42,.35,m.helmet);
  plate('bar',0,.607,.854,.177,.345,.048,trim);break;
 case 'beret':
  band('edge',.439,.69,.116,.811,m.pants);
  ball('beret',.097,.686,.014,.852,.352,.85,m.helmet,-.217);
  ball('pin',-.334,.651,.718,.117,.117,.046,trim);break;
 case 'sweep':
  ball('hair',0,.56,.012,.669,.51,.802,ink);
  for(let i=0;i<4;i++)ball('fringe',-.421+.238*i,.566+i*.047,.366,.181,.466,.297,ink,-.56);
  ball('tail',0,.242,-.747,.263,.329,.318,ink);break;
 case 'visor':
  ball('dome',0,.62,.022,.714,.515,.851,ink);
  band('brow',.438,.723,.215,.874,trim);
  ball('shade',0,.352,.636,.609,.047,.449,m.pants);
  ball('mask',0,-.238,.525,.541,.356,.39,m.armor);break;
 case 'band':
  ball('hair',0,.53,.027,.687,.497,.81,ink);
  ball('knot',0,.974,-.29,.318,.288,.331,ink);
  band('wrap',.437,.72,.251,.878,trim,.082);
  plate('tail',-.652,.094,-.19,.13,.686,.069,trim,-.32);break;
 }
 if(![2,5,8].includes(index)){
  for(const sign of [-1,1]){
   ball('iris',sign*.224,.162,.646,.048,.058,.021,m.pants);
   ball('glint',sign*.224-.012,.178,.661,.011,.011,.006,m.metal);
  }
 }
 const panel=(n,x,y,z,w,h,d,mat,roll=0)=>addBox(torso,'Identity_'+n,[w,h,d],[x,y,z],mat,[0,0,roll]);
 if(coat==='roll'||coat==='cape'){
  ball('scarf',0,-.58,-.035,.952,.238,.854,coat==='roll'?trim:m.helmet);
  ball('fold',0,-.49,.145,.84,.163,.741,coat==='roll'?m.armor:trim,.113);
 }
 for(const sign of [-1,1]){
  if(coat==='half'&&sign===1)continue;
  const wide=coat==='cape'||coat==='half';
  // Shoulder loops run from the carrier to the shoulder and back.
  const loop=addCylinder(torso,'Identity_yoke',.274,.274,wide?.156:.104,
    [sign*.255,.324,0],m.armor,[0,0,Math.PI/2],12);
  loop.scale.x=1.08;
  const seam=addCylinder(torso,'Identity_seam',.28,.28,wide?.082:.029,
    [sign*.254,.324,0],trim,[0,0,Math.PI/2],12);
  seam.scale.x=1.08;
 }
 if(coat==='cross')panel('sash',0,.025,.343,.056,.77,.029,trim,-.74);
 return {cool,warm};
}
