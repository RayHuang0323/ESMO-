// Signed rotations in local bone space. No writes to actor position or skill timing.
export function applyMotion(nodes,{seat,cues},lag=0){
  const chest=nodes.get('Chest'),head=nodes.get('Head'),hand=nodes.get('HandR');
  const arm=nodes.get('UpperArmR'),fore=nodes.get('ForearmR');
  const left=nodes.get('UpperArmL'),elbow=nodes.get('ForearmL');
  for(const {event:e,progress} of cues){
    if(e.id!==seat)continue;
    const u=Math.max(0,Math.min(1,progress-lag)),p=Math.sin(Math.PI*u),w=Math.sin(2*Math.PI*u);
    const hold=Math.min(1,u*8,(1-u)*8),s=e.step===2?-1:1;
    switch(e.kind){
      case 'prism':case 'bend':chest?.rotateY(-.68*p);fore?.rotateX(-.65*w);hand?.rotateY(.65*p);break;
      case 'knotted':case 'extract':left?.rotateZ(.9*p);arm?.rotateZ(-.9*p);chest?.rotateX(-.48*w);break;
      case 'carve':case 'tailwind':chest?.rotateZ(.48*s*p);left?.rotateX(-.68*w);arm?.rotateX(.51*p);break;
      case 'pack':arm?.rotateX(-1.05*p);chest?.rotateX(.42*p);head?.rotateX(-.24*p);break;
      case 'returnFire':fore?.rotateX(-.64*w);chest?.rotateX(-.27*p);break;
      case 'launch':
        arm?.rotateZ(-.86*hold);left?.rotateZ(.86*hold);
        chest?.rotateX(.49*p);head?.rotateX(-.32*p);break;
      case 'land':case 'ground':chest?.rotateX(.51*p);left?.rotateX(.7*p);break;
      case 'arc':chest?.rotateY(s*.62*p);arm?.rotateX(s*.69*p);left?.rotateX(-s*.66*p);break;
      case 'trace':chest?.rotateY(.46*w);fore?.rotateX(-.65*p);elbow?.rotateY(.46*p);break;
      case 'unfold':chest?.rotateX(-.18*hold);arm?.rotateZ(-.43*hold);left?.rotateZ(.43*hold);break;
      case 'formR':left?.rotateZ(.76*p);arm?.rotateZ(-.76*p);head?.rotateX(-.36*p);break;
      case 'formQ':case 'formE':chest?.rotateX(-.32*w);arm?.rotateX(-.77*w);break;
      case 'link':left?.rotateX(-.53*hold);elbow?.rotateZ(.37*hold);break;
      case 'transfuse':case 'relay':elbow?.rotateY(.75*w);chest?.rotateX(.24*p);break;
      case 'inscribe':elbow?.rotateZ(.45*hold);hand?.rotateY(.4*w);break;
      case 'invoke':arm?.rotateX(-.82*p);fore?.rotateY(.64*w);left?.rotateZ(.64*p);break;
      case 'possess':
        if(e.stance==='bow'){chest?.rotateY(.52*w);arm?.rotateZ(-.68*p);fore?.rotateX(.73*w);left?.rotateX(-.77*p);}
        else{chest?.rotateX(.47*p);arm?.rotateX(-.84*w);fore?.rotateY(-.38*p);}
        break;
      case 'eject':hand?.rotateZ(.46*w);fore?.rotateX(-.4*p);break;
      case 'cut':chest?.rotateZ(-.38*p);left?.rotateZ(.64*p);break;
      case 'recover':chest?.rotateX(.58*p);elbow?.rotateY(-1.1*p);fore?.rotateX(.54*p);break;
      case 'reload':fore?.rotateY(.63*p);elbow?.rotateY(-.73*p);head?.rotateX(.28*p);break;
      case 'volley':arm?.rotateX(-.31*p);chest?.rotateX(-.16*p);break;
      case 'consume':case 'pursuit':hand?.rotateX(.4*w);chest?.rotateY(-.53*p);break;
      case 'pin':case 'charge':chest?.rotateX(.34*p);arm?.rotateX(-.52*w);break;
      case 'rewind':case 'returnHome':chest?.rotateX(-.38*p);elbow?.rotateZ(.64*w);break;
      case 'fault':case 'freeze':case 'clot':arm?.rotateX(.47*w);left?.rotateX(.47*w);break;
    }
  }
}
