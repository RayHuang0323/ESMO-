import { artCurve } from './candidateArtMotion.mjs';

/**
 * Candidate presentation only. Each family is an additive bone curve on the
 * asset's authored clip. Unknown rig nodes are skipped by candidateRig.
 * Root transforms and weapon sockets remain owned by the originating asset.
 */
const angles = (pitch = 0, yaw = 0, roll = 0) => [pitch, yaw, roll];

const curves = {
  'roster-lunge': [
    ['Chest', angles(.12, -.08), angles(.31, .07), angles(.06)],
    ['Hips', angles(.04), angles(.15, .03), angles(.06)],
    ['Head', angles(-.03), angles(-.12), angles(-.02)],
  ],
  'roster-blink': [
    ['Chest', angles(.19, -.15), angles(-.15, .26), angles(.08, .08)],
    ['Hips', angles(.11, -.11), angles(.12, .16), angles(.04)],
  ],
  'roster-strike': [
    ['Chest', angles(.05, -.24), angles(.23, .31), angles(.08, .07)],
    ['Hips', angles(.02, -.10), angles(.10, .18), angles(.02)],
  ],
  'roster-thrust': [
    ['Chest', angles(-.09), angles(.21, .09), angles(.06, .03)],
    ['Head', angles(.07), angles(-.05), angles(.03)],
    ['ForearmR', angles(-.14), angles(.18), angles(.07)],
  ],
  'roster-flurry': [
    ['Chest', angles(.06, -.21, -.02), angles(.17, .38, .04), angles(.05, -.14)],
    ['Hips', angles(-.05, -.14), angles(.08, .27), angles(.02, -.06)],
  ],
  'roster-launch': [
    ['Chest', angles(-.11, -.03), angles(.16, .04), angles(.05)],
    ['Head', angles(.04), angles(-.09), angles(-.02)],
  ],
  'roster-channel': [
    ['Chest', angles(-.09, .02), angles(-.17, -.04), angles(-.06)],
    ['Head', angles(.09), angles(-.15), angles(-.07)],
  ],
  'roster-ground': [
    ['Chest', angles(-.18, -.06), angles(.33, .10), angles(.15)],
    ['Hips', angles(.03, -.05), angles(.12, .06), angles(.04)],
    ['Head', angles(-.04), angles(.08), angles(.04)],
  ],
  'roster-ward': [
    ['Chest', angles(.07, .15), angles(.15, -.18), angles(.03, -.05)],
    ['Head', angles(.03), angles(-.11), angles(-.03)],
  ],
  'roster-brace': [
    ['Chest', angles(.08, .09), angles(.22, -.10), angles(.11)],
    ['Hips', angles(.06), angles(.14), angles(.06)],
    ['Head', angles(.05), angles(-.08), angles(-.03)],
  ],
  'roster-support': [
    ['Chest', angles(-.13, .12), angles(.08, -.23), angles(-.04, -.09)],
    ['Head', angles(.06, -.10), angles(-.14, .11), angles(-.04, .07)],
  ],
  'roster-control': [
    ['Chest', angles(-.07, -.06), angles(.20, .13), angles(.07, .06)],
    ['ForearmR', angles(-.12), angles(.20), angles(.10)],
    ['Head', angles(.07), angles(-.06), angles(-.04)],
  ],
  'roster-pull': [
    ['Chest', angles(.15, .07), angles(-.22, -.17), angles(-.09, -.04)],
    ['ForearmR', angles(.17), angles(-.24), angles(-.10)],
    ['Hips', angles(.08), angles(-.07), angles(.02)],
  ],
  'roster-melee': [
    ['Chest', angles(.06, -.11), angles(.22, .16), angles(.08)],
    ['Hips', angles(.03, -.08), angles(.10, .10), angles(.03)],
  ],
  'roster-focus': [
    ['Chest', angles(-.06), angles(.11, .05), angles(.03)],
    ['Head', angles(.07), angles(-.08), angles(.02)],
  ],
};

const emptyCurve = Object.freeze([]);
export const candidateChoreography = (pose) => curves[pose] ?? emptyCurve;

const mechanicsByPose = {
  'roster-lunge': ['dash-strike', 'dash-control-strike', 'dash-knockup-strike', 'dash-blast', 'dash-wall'],
  'roster-blink': ['blink-strike', 'blink-shield', 'ally-blink', 'stealth'],
  'roster-strike': ['cone-strike', 'execute-strike', 'empowered-strike'],
  'roster-flurry': ['multi-strike'],
  'roster-launch': ['projectile', 'split-projectile'],
  'roster-thrust': ['line', 'piercing-line'],
  'roster-ground': ['delayed-area', 'area-control', 'area-root', 'area-dot', 'area-silence', 'area-mark'],
  'roster-ward': ['shield-burst', 'ally-shield', 'targeted-ally-shield', 'team-shield', 'barrier-line'],
  'roster-brace': ['self-shield', 'self-guard', 'cleanse-guard', 'area-taunt-guard', 'area-taunt'],
  'roster-channel': ['team-haste', 'team-guard', 'team-buff', 'self-buff'],
  'roster-support': ['targeted-ally-haste', 'targeted-ally-guard', 'targeted-empower',
    'targeted-cdr', 'target-heal', 'area-heal', 'revive-target'],
  'roster-control': ['root-target', 'root-dot', 'control-target', 'silence-target', 'target-mark'],
  'roster-pull': ['pull-target'],
};
const poseByMechanic = new Map(Object.entries(mechanicsByPose)
  .flatMap(([pose, mechanics]) => mechanics.map((mechanic) => [mechanic, pose])));
const poseByPrimitive = new Map(Object.entries({
  projectile: 'roster-launch', beam: 'roster-thrust', burst: 'roster-strike',
  shield: 'roster-ward', dash: 'roster-lunge', aura: 'roster-channel', ground: 'roster-ground',
}));

const stylePoses = new Map(Object.entries({
  '持刃橫斬': 'roster-strike', '重裝短擊': 'roster-melee', '直拳': 'roster-thrust',
  '短杖點放': 'roster-focus', '弩槍點射': 'roster-launch', '弓手放箭': 'roster-launch',
  '雙刃短切': 'roster-flurry', '徒手引導': 'roster-focus', '投牌': 'roster-launch',
}));
// Keep the existing impact marker. Style only adjusts the presentation
// on either side of it, while authored hero overrides keep their own curves.
const basicCueByStyle = new Map(Object.entries({
  '持刃橫斬': [.28, .72, .88],
  '重裝短擊': [.34, .72, .92],
  '直拳': [.23, .72, .84],
  '短杖點放': [.29, .72, .83],
  '弩槍點射': [.21, .72, .80],
  '弓手放箭': [.30, .72, .81],
  '雙刃短切': [.20, .72, .79],
  '徒手引導': [.31, .72, .87],
  '投牌': [.18, .72, .82],
}));
const classPoses = new Map(Object.entries({
  '坦克': 'roster-melee', '戰士': 'roster-strike', '刺客': 'roster-flurry',
  '法師': 'roster-focus', '射手': 'roster-launch', '輔助': 'roster-focus',
}));
const heights = new Map(Object.entries({
  '坦克': 5.95, '戰士': 5.72, '刺客': 5.42, '法師': 5.68, '射手': 5.55, '輔助': 5.65,
}));

const airborneMechanics = new Set(['dash-knockup-strike', 'dash-blast']);
const trailStyles = new Set(['持刃橫斬', '雙刃短切', '重裝短擊']);
const attackClipStyles = new Set(['roster-strike', 'roster-flurry', 'roster-launch', 'roster-thrust']);
const dadiRootPoses = { Q: 'dadi-bash', W: 'dadi-guard', E: 'dadi-grasp', R: 'dadi-resonance' };
const caseKey = (name) => name.toLowerCase();
const phaseCue = (visual) => {
  const windup = visual.windup;
  const burstEnd = visual.burstEnd;
  const impact = windup + (burstEnd - windup) * .35;
  return [windup, impact, burstEnd + (1 - burstEnd) * .45];
};

/** Read only actual, named GLB animations. Even a mapped shared clip remains
 * shared evidence, and hidden control/talent/critical effects are not inferred. */
export function createRosterMotionSpec(hero, metadata, readSkill) {
  if (!hero || !Array.isArray(metadata?.clips)) return null;
  const available = new Map(metadata.clips.filter((clip) => typeof clip === 'string')
    .map((clip) => [caseKey(clip), clip]));
  const choose = (...candidates) => candidates.map((clip) => available.get(caseKey(clip))).find(Boolean) ?? null;
  const earth = hero.id === 'dadi';
  const objectOnly = metadata.jointCount === 0;
  const idle = earth ? choose('Dadi_Idle_Sway', 'Idle') : choose('Idle');
  const move = (earth ? choose('Dadi_Move_Bob', 'Run', 'Walk') : choose('Run', 'Walk', 'Jog')) ?? idle;
  const attack = (earth ? choose('Dadi_Shield_Bash', 'Attack') : choose('Attack', 'BasicAttack', 'AutoAttack'));
  const skill = choose('Skill', 'Cast');
  const control = choose('Stun', 'Control');
  const hit = choose('Hit', 'HitReact', 'Hurt', 'Damage');
  const death = choose('Death', 'Die', 'KO');
  if (!idle && !(earth && objectOnly && metadata.ownerVersionConfirmed === true)) return null;

  const style = stylePoses.get(metadata.style) ?? classPoses.get(hero.arch) ?? 'roster-focus';
  const sockets = Array.isArray(metadata.namedSockets) ? metadata.namedSockets : [];
  const art = metadata.visualRevision === 'v2.2' ? (slot) => artCurve(hero.id, slot, metadata.style, sockets) : () => undefined;
  // Weapon origin needs a recognized pair. A hand joint alone is not a muzzle.
  const socketPair = [
    ['ESMO_Muzzle', 'ESMO_MuzzleBack'],
    ['ESMO_StaffCrystal', 'ESMO_StaffGrip'],
    ['ESMO_BladeTipR', 'ESMO_BladeHeelR'],
    ['ESMO_BladeTipL', 'ESMO_BladeHeelL'],
    ['ESMO_WeaponTipR', 'ESMO_WeaponHeelR'],
    ['ESMO_WeaponTipL', 'ESMO_WeaponHeelL'],
    ['ESMO_ShieldFace', 'ESMO_ShieldGrip'],
  ].find(([tip, root]) => sockets.includes(tip) && sockets.includes(root)) ?? [];
  const skills = {};
  for (const slot of ['Q', 'W', 'E', 'R']) {
    const presentation = readSkill(hero.id, slot);
    if (!presentation) continue;
    const visual = presentation.presentation;
    if (!(visual.windup > 0 && visual.windup < visual.burstEnd && visual.burstEnd < 1)) continue;
    const mechanic = hero.skills[slot]?.gameplay?.mechanic;
    let pose = poseByMechanic.get(mechanic) ?? poseByPrimitive.get(visual.primitive);
    if (mechanic === 'empowered-strike') pose = 'roster-brace'; // The next actual strike is a separate event.
    if (mechanic === 'cone-strike' && attackClipStyles.has(style)) pose = style;
    if (mechanic === 'projectile' && style === 'roster-focus') pose = 'roster-focus';
    const labelled = choose(`Skill_${slot}`, `Skill${slot}`, `Ability_${slot}`, `Ability${slot}`);
    const impactSkill = earth && slot === 'Q' ? attack : null;
    const shared = pose && attackClipStyles.has(pose) ? attack ?? skill : skill;
    const clip = labelled ?? impactSkill ?? (!earth ? shared : null) ?? idle;
    const cue = phaseCue(visual);
    const artCurve = art(slot);
    skills[slot] = {
      name: presentation.name, skillId: presentation.id, clip, cue,
      pose: objectOnly ? null : pose ?? null,
      artCurve,
      trail: artCurve && (slot === 'Q' || slot === 'R') ? [cue[0] * 0.91, cue[1] + (cue[2] - cue[1]) * .48] : null,
      rootPose: earth && objectOnly && clip === null ? dadiRootPoses[slot] : null,
      mechanic: mechanic ?? null, airborne: airborneMechanics.has(mechanic), motif: visual.motif ?? null,
      clipKind: labelled ? 'slot-named-unverified' : impactSkill ? 'object-shield-bash-adapted'
        : clip === null ? 'static-source' : clip === idle ? 'idle-fallback' : 'shared-action',
      observed: false,
    };
  }
  return {
    heroId: hero.id, height: heights.get(hero.arch) ?? 5.6,
    rigMode: objectOnly ? 'object' : Number.isFinite(metadata.jointCount) ? 'skinned' : 'unknown',
    sockets: socketPair, idle, move, control, hit, death, skills,
    weaponTrail: metadata.visualRevision === 'v2.2' && trailStyles.has(metadata.style) &&
      /^#[0-9a-f]{6}$/i.test(metadata.artWeaponTone ?? '')
      ? metadata.artWeaponTone : null,
    basic: {
      clip: attack ?? idle,
      cue: (!earth && basicCueByStyle.get(metadata.style)) || [.24, .72, .86],
      pose: objectOnly ? null : style,
      artCurve: art('basic'),
      trail: art('basic') ? [.24, .78] : null,
      clipKind: attack ? 'asset-basic' : idle ? 'idle-fallback' : 'static-source',
      rootPose: earth && !attack ? 'dadi-bash' : null,
    },
  };
}
