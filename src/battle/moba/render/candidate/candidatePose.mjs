import { heroById } from '../../../../data/heroDatabase.js';
import { compileHeroSkill } from '../../skills/heroSkillContract.js';
import { createRosterMotionSpec } from './candidateMotionProfiles.mjs';

/**
 * Visual-only recipes for the four locally reviewed Round 4 GLBs.
 * Each recipe selects an authored base clip and adds a pose curve at a known
 * socket/rig location. None of these values can change a combat event.
 */
const shoot = [0.16, 0.3315, 0.73];
const strike = [0.24, 0.72, 0.86];
const brace = [0.16, 0.3315, 0.87];
const channel = [0.32, 0.425, 0.92];
const lunge = [0.16, 0.3315, 0.69];

export const CANDIDATE_HEROES = Object.freeze({
  leiting: {
    height: 5.75,
    sockets: ['ESMO_Muzzle', 'ESMO_MuzzleBack', 'ESMO_Foregrip', 'ESMO_TriggerGrip'],
    basic: { clip: 'Attack', cue: strike, pose: 'shot', aim: 0.74, grip: 1 },
    skills: {
      Q: { name: '雷霆穿甲', clip: 'Attack2', cue: shoot, pose: 'pierce', aim: 0.90, grip: 1 },
      W: { name: '電磁障壁', clip: 'Skill', cue: brace, pose: 'coil', aim: 0, grip: 0.94 },
      E: { name: '雷霆衝刺', clip: 'Dodge', cue: lunge, pose: 'crossbowDash', aim: 0, grip: 0.86 },
      R: { name: '天雷降世', clip: 'Skill2', cue: channel, pose: 'skyfall', aim: 0.34, grip: 0.96 },
    },
  },
  dianguang: {
    height: 5.42,
    sockets: ['ESMO_BladeTipR', 'ESMO_BladeHeelR', 'ESMO_BladeTipL', 'ESMO_BladeHeelL'],
    basic: { clip: 'Attack', cue: strike, pose: 'slash', trail: [0.23, 0.72] },
    skills: {
      Q: { name: '電光穿刺', clip: 'Attack2', cue: lunge, pose: 'stab', trail: [0.21, 0.63] },
      W: { name: '電弧閃避', clip: 'Dodge', cue: lunge, pose: 'retreat' },
      E: { name: '電光殘像', clip: 'Skill', cue: lunge, pose: 'afterimage', trail: [0.26, 0.74] },
      R: { name: '閃電化身', clip: 'Skill2', cue: channel, pose: 'overcharge', trail: [0.31, 0.78] },
    },
  },
  bingshuang: {
    height: 5.75,
    sockets: ['ESMO_StaffCrystal', 'ESMO_StaffGrip', 'ESMO_ChannelHand'],
    basic: { clip: 'Attack', cue: strike, pose: 'staffTap' },
    skills: {
      Q: { name: '冰刃飛射', clip: 'Attack', cue: shoot, pose: 'frostLance' },
      W: { name: '冰霜護壁', clip: 'Skill', cue: brace, pose: 'bulwark' },
      E: { name: '冰晶爆破', clip: 'Skill', cue: [0.50, 0.5875, 0.82], pose: 'crystal' },
      R: { name: '絕對零度', clip: 'Skill', cue: channel, pose: 'zero' },
    },
  },
  stoneguard: {
    height: 6.15,
    sockets: ['ESMO_ShieldFace', 'ESMO_ShieldGrip', 'ESMO_StrikeFist'],
    basic: { clip: 'Attack', cue: strike, pose: 'heavySwing' },
    skills: {
      Q: { name: '岩石拳', clip: 'Attack', cue: lunge, pose: 'graniteFist' },
      W: { name: '抓取反制', clip: 'Attack', cue: [0.16, 0.3315, 0.88], pose: 'grapple' },
      E: { name: '岩壁屏障', clip: 'Skill', cue: brace, pose: 'shieldWall' },
      R: { name: '地裂衝擊', clip: 'Skill', cue: channel, pose: 'faultSlam' },
    },
  },
});

const one = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => {
  const p = one(value);
  return p * p * (3 - 2 * p);
};
const controls = new Set(['stun', 'root', 'knockup', 'knockback', 'silence', 'suppressed', 'fear', 'taunt']);
const namedAbility = /^hero:([QWER])$/;
const normalAbility = /^(top|jungle|mid|adc|sup):(basic|power)$/;

// Requests may carry a raw pair captured by the existing view feeder. The
// previous snapshot must be the chronological predecessor, even during seek.
function damageReaction(frame, hero, time) {
  const previous = frame.rawPrevious;
  const current = frame.rawSnapshot;
  if (!Number.isFinite(previous?.ts) || !Number.isFinite(current?.ts) ||
      previous.ts >= current.ts || time < current.ts) return 0;
  const before = previous.players?.find((player) => String(player.id) === hero.id);
  const after = current.players?.find((player) => String(player.id) === hero.id);
  if (!before || !after || !(after.hp < before.hp - 1e-6)) return 0;
  return 1 - smooth((time - current.ts) / 0.35);
}

function chooseAttack(effects, hero) {
  let chosen = null;
  let slot = null;
  let named = false;
  for (const effect of effects ?? []) {
    if (String(effect.sourceId ?? '') !== hero.id || !Number.isFinite(effect.progress) ||
        effect.progress < 0 || effect.progress >= 1) continue;
    const nextSlot = namedAbility.exec(effect.ability ?? '')?.[1];
    const isAttackPacket = effect.type === 'line' || effect.type === 'ult';
    // Status follow-up packets can reuse the original ability token. They
    // lack the complete target pair sent by the four heroes' cast packets.
    const isNamed = Boolean(nextSlot && effect.skillId === `${hero.heroId}:${nextSlot}` &&
      isAttackPacket && effect.targetId != null && effect.targetWorld);
    const isBasic = !effect.skillId && normalAbility.test(effect.ability ?? '') && isAttackPacket;
    if (!isNamed && !isBasic) continue;
    if (!chosen || (isNamed && !named) ||
      (isNamed === named && (effect.progress < chosen.progress ||
        (effect.progress === chosen.progress && String(effect.id) > String(chosen.id))))) {
      chosen = effect;
      slot = isNamed ? nextSlot : null;
      named = isNamed;
    }
  }
  return { effect: chosen, slot };
}

// The adapter's progress is indexed by absolute simulation time. Pose
// keyframes are retimed to the current skill's existing VFX release marker.
export function retimeCandidateClip(progress, cue) {
  const [release, impact, settle] = cue;
  const keys = [[0, 0], [release, 0.42], [impact, 0.64], [settle, 0.87], [1, 1]];
  const bounded = one(progress);
  for (let index = 1; index < keys.length; index++) {
    const [to, poseTo] = keys[index];
    if (bounded > to) continue;
    const [from, poseFrom] = keys[index - 1];
    return poseFrom + (poseTo - poseFrom) * ((bounded - from) / (to - from));
  }
  return 1;
}

export function candidateBeats(progress, cue) {
  const [release, impact, settle] = cue;
  return {
    load: smooth(progress / release) * (1 - smooth((progress - release) / (impact - release))),
    fire: smooth((progress - release * 0.78) / (release * 0.22)) *
      (1 - smooth((progress - release) / (impact - release))),
    hold: smooth(progress / release) * (1 - smooth((progress - impact) / (settle - impact))),
    finish: 1 - smooth((progress - settle) / (1 - settle)),
  };
}

/** Dadi's Meshy source has no bones. Scale from its grounded pivot on the cast cues. */
export function dadiCastHeight(pose, reducedMotion = false) {
  if (reducedMotion || !pose.recipe?.rootPose) return 1;
  const { load, fire, hold } = candidateBeats(pose.progress, pose.recipe.cue);
  switch (pose.recipe.rootPose) {
    case 'dadi-guard': return 1 - 0.065 * hold;
    case 'dadi-grasp': return 1 - 0.035 * load + 0.09 * fire;
    case 'dadi-resonance': return 1 - 0.105 * load + 0.08 * fire;
    default: return 1;
  }
}

/** Compile presentation mappings once when the authenticated GLB is mounted. */
export function specForCandidate(heroId, metadata) {
  if (Object.hasOwn(CANDIDATE_HEROES, heroId)) return CANDIDATE_HEROES[heroId];
  return createRosterMotionSpec(heroById(heroId), metadata, compileHeroSkill);
}

/** Pure selector. Identical adapted frame + chronological snapshot pair give identical pose. */
export function selectCandidatePose(frame, hero, reducedMotion = false, spec = CANDIDATE_HEROES[hero.heroId]) {
  if (!spec) return null;
  const idle = spec.idle ?? 'Idle';
  const time = Number.isFinite(frame?.candidateTime) ? frame.candidateTime :
    (Number.isFinite(frame?.ts) ? frame.ts : 0);
  if (!hero.alive) {
    const previous = frame?.rawPrevious;
    const current = frame?.rawSnapshot;
    const deathObserved = previous?.ts < current?.ts && previous.players?.some((player) =>
      String(player.id) === hero.id && !player.dead);
    const fall = deathObserved && !reducedMotion ? smooth((time - current.ts) / 0.36) : 1;
    return {
      state: 'dead', clip: spec.death ?? idle, clipTime: spec.death ? fall : 0,
      progress: 1, recipe: null, hit: 0, fall: spec.death ? 0 : fall, time,
    };
  }
  const { effect, slot } = chooseAttack(frame?.effects, hero);
  const hit = damageReaction(frame ?? {}, hero, time);
  const control = hero.statusEffects?.some((status) => status.remaining > 0 && controls.has(status.id)) ?? false;
  const recipe = slot ? spec.skills[slot] : spec.basic;
  if (effect && recipe) {
    return {
      state: slot ?? 'attack', clip: recipe.clip, progress: effect.progress,
      clipTime: retimeCandidateClip(effect.progress, recipe.cue), recipe, effect, hit, control, time,
    };
  }
  const phase = hero.id.charCodeAt(hero.id.length - 1) * 0.037;
  if (control) {
    return { state: 'control', clip: spec.control ?? idle, clipTime: 0.23, progress: 0, hit, control, time };
  }
  if (spec.hit && hit > 0 && !reducedMotion) {
    const clipTime = one((time - frame.rawSnapshot.ts) / 0.35);
    return { state: 'hit', clip: spec.hit, clipTime, progress: clipTime, hit: 0, control, time };
  }
  const moving = Number.isFinite(hero.facing) && !frame?.candidateSnaps?.has(hero.id);
  return {
    state: moving ? 'run' : 'idle', clip: moving ? spec.move ?? 'Run' : idle, progress: 0,
    clipTime: reducedMotion && !moving ? 0 : (time * (moving ? 1.45 : 0.32) + phase) % 1,
    recipe: null, hit, control, time,
  };
}
