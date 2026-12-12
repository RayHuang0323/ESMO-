// Local visual reviews use the existing weapon rig and skill timing.
const point = (pitch = 0, yaw = 0, roll = 0) => [pitch, yaw, roll];

const artMotion = new Map(Object.entries({
  yingsi: {
    basic: [
      ['Chest', point(.02, -.16), point(.13, .19), point(.02, .06)],
      ['ForearmL', point(-.21, 0, .12), point(.08, .09, -.13), point(.05)],
      ['ForearmR', point(.12, -.13), point(-.19, .20), point(-.07)],
    ],
    Q: [
      ['Chest', point(-.06, -.11), point(.07, .10), point(-.08, -.04)],
      ['ForearmL', point(-.23, .07, -.18), point(.21, .14, -.06), point(-.05, .17)],
    ],
    R: [
      ['Chest', point(-.18, -.14), point(.21, .17), point(.05, .06)],
      ['UpperArmL', point(-.14, -.12, .21), point(-.26, 0, -.20), point(-.04, 0, -.16)],
      ['UpperArmR', point(-.16, .11, -.20), point(-.29, 0, .20), point(-.07, 0, .16)],
      ['ForearmL', point(.04, -.14, .15), point(.10, .26, -.17), point(.03, .13)],
      ['ForearmR', point(.05, .18, -.16), point(.13, -.23, .20), point(.03, -.12)],
    ],
  },
  anye: {
    basic: [
      ['Hips', point(.06, -.12), point(.11, .13), point(.02)],
      ['Chest', point(.16, -.16), point(.19, .25), point(.07, .11)],
      ['UpperArmR', point(.12, -.13, -.12), point(-.27, .10, .10), point(-.05)],
    ],
    Q: [
      ['Chest', point(.04, .20), point(.21, -.23), point(.05, -.06)],
      ['UpperArmL', point(.05, -.12, .17), point(-.16, .18, -.19), point(-.03)],
    ],
    R: [
      ['Hips', point(.15, -.25), point(.10, .24), point(.06, .05)],
      ['Chest', point(.26, -.24, -.10), point(.20, .29, .05), point(.05, .11)],
      ['UpperArmR', point(-.21, 0, -.26), point(-.42, .15, .18), point(-.07, .03, .12)],
      ['ForearmL', point(.12, .13), point(-.10, 0, .24), point(.03, .02, .16)],
      ['Head', point(-.12), point(.06, -.14), point(-.05)],
    ],
  },
  duskblade: {
    basic: [
      ['Hips', point(.09, -.09, .05), point(.09, .14, -.05), point(.02)],
      ['Chest', point(.21, -.18), point(.23, .23), point(.11, .03)],
      ['ForearmL', point(-.13, 0, .16), point(.07, -.07, -.11), point(.03)],
    ],
    Q: [
      ['Chest', point(.15, -.21), point(.20, .27), point(.12, .13)],
      ['ForearmR', point(-.25, -.07, .12), point(.13, .13, -.09), point(-.04)],
    ],
    R: [
      ['Hips', point(.16, .22, -.12), point(.14, -.20, .10), point(.08, -.17)],
      ['Chest', point(.28, .32, -.10), point(.35, -.32, .10), point(.11, -.15)],
      ['UpperArmL', point(-.13, .23, .13), point(-.40, -.09, -.08), point(-.20, -.08)],
      ['ForearmR', point(-.09, -.14, -.20), point(.19, .17, .12), point(.06, .08)],
      ['Head', point(-.15, -.13), point(-.11, .14), point(-.02)],
    ],
  },
  jiansheng: {
    basic: [
      ['Hips', point(.02, -.16), point(.09, .20), point(.02)],
      ['Chest', point(-.06, -.22, -.07), point(.19, .22, .09), point(.04, .11)],
      ['ForearmR', point(-.26, .06), point(.15, -.11, .11), point(.07)],
    ],
    Q: [
      ['Chest', point(-.08, -.19), point(.17, .26), point(.06, .10)],
      ['UpperArmR', point(-.23, -.08, -.12), point(-.22, .16, .18), point(-.08, .12)],
    ],
    R: [
      ['Hips', point(-.06, -.17), point(.12, .18), point(.05)],
      ['Chest', point(-.27, -.18, -.05), point(.37, .12, .02), point(.16, .06)],
      ['UpperArmR', point(-.57, -.10, -.17), point(-.14, .11, .09), point(-.05, .08)],
      ['ForearmR', point(-.21, .11), point(.17, -.12), point(.05)],
      ['Head', point(.08), point(-.12), point(-.06)],
    ],
  },
  jufeng: {
    basic: [
      ['Hips', point(.08, -.13), point(.12, .14), point(.05)],
      ['Chest', point(-.13, -.15), point(.23, .25), point(.09, .08)],
      ['UpperArmR', point(-.11, -.16, -.14), point(-.15, .10, .12), point(-.04)],
    ],
    Q: [
      ['Hips', point(.07, -.17), point(.08, .19), point(.05)],
      ['Chest', point(-.13, -.22), point(.20, .31), point(.09, .14)],
    ],
    R: [
      ['Hips', point(.05, -.31, -.05), point(.17, .34, .04), point(.05, .15)],
      ['Chest', point(-.08, -.39, -.14), point(.28, .37, .14), point(.12, .18)],
      ['UpperArmR', point(-.29, -.11, -.25), point(-.33, .17, .18), point(-.14, .15)],
      ['UpperArmL', point(.14, .07, .20), point(-.20, -.14, -.22), point(-.06, 0, -.12)],
      ['Head', point(.03, .09), point(-.12, -.14), point(-.05)],
    ],
  },
}));

const ultimates = new Map(Object.entries({
  jingxiang: [
    ['Chest', point(-.14, .11), point(-.06, -.12), point(-.1)],
    ['UpperArmL', point(.07, -.09, .24), point(-.39, -.16, -.38), point(-.13, -.05, -.27)],
    ['UpperArmR', point(.07, .09, -.24), point(-.39, .16, .38), point(-.13, .05, .27)],
  ],
  razorwing: [
    ['Hips', point(.13, -.20), point(.18, .28), point(.09)],
    ['Chest', point(.22, -.14), point(.44, .28, -.05), point(.13)],
    ['UpperArmR', point(-.31, -.12, -.15), point(-.54, .08, .08), point(-.28)],
    ['ForearmR', point(-.37), point(.24), point(.06)],
  ],
  huanying: [
    ['Chest', point(.16, -.22), point(-.16, .28), point(.04, .17)],
    ['UpperArmL', point(-.27, -.17, .16), point(-.38, .18, -.24), point(-.19, .12, -.15)],
    ['UpperArmR', point(-.22, .17, -.14), point(-.37, -.2, .25), point(-.18, -.13, .16)],
  ],
  jueying: [
    ['Chest', point(.16, -.24, .08), point(-.24, .41, -.06), point(-.08, .12)],
    ['UpperArmR', point(.12, -.04, -.35), point(-.30, -.14, .22), point(-.13, .02, .16)],
    ['UpperArmL', point(-.08, -.11, .31), point(-.24, .15, -.29), point(-.18, .06, -.16)],
  ],
  langwang: [
    ['Hips', point(.18, -.04), point(-.13, .12), point(-.03)],
    ['Chest', point(.31, -.13), point(-.33, .14), point(-.22)],
    ['Head', point(.14, -.09), point(-.42, .02), point(-.2)],
    ['UpperArmR', point(-.12, -.19, -.21), point(-.25, .12, .28), point(-.1, 0, .19)],
  ],
  leisuhunter: [
    ['Chest', point(.22, -.23, -.13), point(-.14, .29, .11), point(.03, .18, .09)],
    ['UpperArmR', point(-.37, -.21, -.13), point(-.42, .22, .20), point(-.17, .13, .08)],
    ['ForearmL', point(-.21, .09, .12), point(.11, -.10, -.14), point(.04)],
  ],
  miwu: [
    ['Chest', point(.22, -.06), point(-.16, .10), point(-.08)],
    ['Head', point(.19, -.05), point(-.11, .08), point(-.15)],
    ['ForearmL', point(-.24, -.18, .24), point(.29, .25, -.38), point(.15, .15, -.25)],
    ['ForearmR', point(-.24, .18, -.24), point(.29, -.25, .38), point(.15, -.15, .25)],
  ],
  phantom: [
    ['Chest', point(-.12, .25), point(.38, -.31), point(.12, -.11)],
    ['UpperArmL', point(-.23, .14, .28), point(-.32, -.23, -.33), point(-.13, -.12, -.16)],
    ['ForearmR', point(-.20, -.04, -.23), point(.17, .16, .31), point(.06, .10)],
  ],
  shanying: [
    ['Hips', point(.20, .27), point(.14, -.37), point(.11, -.15)],
    ['Chest', point(.30, .31, -.07), point(.25, -.40, .12), point(.16, -.16)],
    ['UpperArmL', point(-.12, .15, .19), point(-.46, -.12, -.27), point(-.18, -.13, -.13)],
  ],
  siwang: [
    ['Chest', point(-.13, -.15), point(.34, .27, .12), point(.15, .12)],
    ['Head', point(.17, -.14), point(-.18, .14), point(-.1)],
    ['ForearmR', point(-.34, -.09, -.24), point(.36, .20, .21), point(.08)],
  ],
  tixue: [
    ['Hips', point(.15, -.14), point(.10, .09), point(.07)],
    ['Chest', point(.22, -.11), point(-.11, .13), point(-.04)],
    ['ForearmL', point(-.15, .15, .19), point(-.25, -.16, -.37), point(-.22, -.10, -.31)],
    ['UpperArmR', point(-.22, -.17, -.14), point(-.14, .12, .24), point(-.12, .06, .20)],
  ],
  fengbao: [
    ['Hips', point(.13, -.02), point(-.13, .02), point(-.06)],
    ['Chest', point(.28, -.08), point(-.29, .07), point(-.14)],
    ['UpperArmL', point(.10, -.17, .37), point(-.35, -.09, -.35), point(-.20, -.12, -.30)],
    ['UpperArmR', point(.10, .17, -.37), point(-.35, .09, .35), point(-.20, .12, .30)],
  ],
  wuxing: [
    ['Hips', point(.18, -.35, -.10), point(.05, .49, .12), point(.07, .18)],
    ['Chest', point(.18, -.43, -.14), point(.29, .48, .10), point(.08, .19)],
    ['ForearmL', point(-.25, -.12, .04), point(.33, .22, -.12), point(.06)],
    ['ForearmR', point(-.18, .14, -.05), point(.29, -.17, .10), point(.05)],
  ],
  xueyue: [
    ['Hips', point(.13, -.20), point(.24, .25), point(.08, .10)],
    ['Chest', point(-.33, -.26), point(.44, .28, .15), point(.20, .07)],
    ['UpperArmR', point(-.45, -.11, -.19), point(-.19, .18, .19), point(-.14, .10, .11)],
    ['ForearmR', point(-.32, .10), point(.36, -.15), point(.09)],
  ],
  yeiren: [
    ['Hips', point(.16, .22, -.10), point(.21, -.29, .13), point(.07)],
    ['Chest', point(.22, .28, -.13), point(.39, -.35, .16), point(.19, -.14)],
    ['ForearmL', point(-.31, .07, .23), point(.16, -.16, -.19), point(.04)],
  ],
  youming: [
    ['Chest', point(.12, -.14), point(-.13, .23), point(.19, .17)],
    ['UpperArmR', point(-.19, -.16, -.23), point(-.41, .22, .32), point(-.22, .11, .17)],
    ['ForearmL', point(-.28, -.09, .28), point(.19, .15, -.24), point(-.14, .13, -.17)],
  ],
  yueying: [
    ['Chest', point(-.12, .25, -.06), point(-.21, -.17, .11), point(-.14, -.09)],
    ['Head', point(-.19, -.14), point(-.26, .13), point(-.15)],
    ['UpperArmL', point(-.24, .10, .21), point(-.49, -.15, -.17), point(-.32, -.11, -.09)],
    ['ForearmR', point(-.38, -.11, -.19), point(.33, .17, .22), point(.08, .12, .13)],
  ],
}));

const weaponMovement = new Map([
  ['雙刃短切', [
    ['Chest', point(.13, -.22), point(.19, .25), point(.07, .11)],
    ['ForearmR', point(-.22, -.08, -.11), point(.20, .16, .13), point(.06)],
    ['ForearmL', point(-.13, .18, .16), point(.13, -.03, -.13), point(.05)],
  ]],
  ['持刃橫斬', [
    ['Hips', point(.11, -.18), point(.14, .20), point(.06)],
    ['Chest', point(-.11, -.29), point(.25, .37), point(.11, .13)],
    ['ForearmR', point(-.21, -.03, -.16), point(.18, .12, .16), point(.05)],
  ]],
  ['重裝短擊', [
    ['Hips', point(.15, -.14), point(.18, .21), point(.07)],
    ['Chest', point(-.12, -.13), point(.32, .29), point(.15, .10)],
    ['UpperArmR', point(-.24, -.11, -.20), point(-.11, .14, .14), point(-.07)],
  ]],
  ['弩槍點射', [
    ['Chest', point(.13, -.11), point(-.15, .08), point(-.06)],
    ['UpperArmR', point(-.18, -.11, -.12), point(-.27, .11, .14), point(-.19)],
    ['ForearmL', point(-.17, .07), point(.10, -.09), point(.04)],
  ]],
  ['弓手放箭', [
    ['Chest', point(-.08, .22), point(-.15, -.12), point(-.07, -.07)],
    ['UpperArmL', point(-.24, .07, .16), point(-.28, -.02, -.13), point(-.24)],
    ['ForearmR', point(-.32, -.17, -.13), point(.24, .18, .10), point(.07)],
  ]],
  ['直拳', [
    ['Hips', point(.11, -.21), point(.18, .22), point(.05)],
    ['Chest', point(.13, -.24), point(.23, .31), point(.10)],
    ['UpperArmR', point(-.12, -.08, -.17), point(-.43, .13, .14), point(-.16)],
  ]],
  ['徒手引導', [
    ['Chest', point(.09, -.12), point(-.11, .10), point(-.05)],
    ['ForearmL', point(-.20, .05, .16), point(.11, 0, -.24), point(.06)],
    ['ForearmR', point(-.19, -.05, -.12), point(.14, 0, .22), point(.07)],
  ]],
]);

export function artCurve(heroId, slot, style, sockets) {
  const curve = artMotion.get(heroId)?.[slot] ?? (slot === 'R' ? ultimates.get(heroId) :
    slot === 'basic' ? weaponMovement.get(style) : undefined);
  // The sword is weighted to the left hand in this source rig.
  if (!curve || !sockets.includes('ESMO_BladeTipL') || sockets.includes('ESMO_BladeTipR')) return curve;
  return curve.map(([bone, ...angles]) => [bone.replace(/R$/, 'L'),
    ...angles.map(([pitch, yaw, roll]) => [pitch, -yaw, -roll])]);
}

export function hasArtUltimate(heroId) {
  return Boolean(artMotion.get(heroId)?.R) || ultimates.has(heroId);
}
