import { applyMotion } from './mechanicPose.mjs';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { candidateBeats, retimeCandidateClip } from './candidatePose.mjs';

import { buildContactIndices, createContactSolver } from './candidateContact.mjs';
import { measureRunStride } from './candidateGait.mjs';
import { candidateChoreography } from './candidateMotionProfiles.mjs';

const xyz = (x = 0, y = 0, z = 0) => [x, y, z];

// [node, anticipation, release, sustain]; signed values are local angles.
// Root translation is intentionally excluded from all skill recipes.
const choreography = {
  shot: [['Chest', xyz(-.15), xyz(.23), xyz(.07)], ['Head', xyz(.14), xyz(-.08), xyz()]],
  pierce: [['Chest', xyz(-.22, -.12), xyz(.35, .03), xyz(.08)], ['Head', xyz(.17), xyz(-.09), xyz()],
    ['ForearmL', xyz(-.20), xyz(.16), xyz(-.04)]],
  coil: [['Chest', xyz(.14, .23), xyz(-.12, -.12), xyz(-.08, .13)],
    ['HandL', xyz(), xyz(.20, 0, .28), xyz(.16, 0, .24)]],
  crossbowDash: [['Chest', xyz(.23), xyz(.44, .16, -.17), xyz(.22, .10)],
    ['Spine', xyz(.11), xyz(.13, -.14), xyz(.08)]],
  skyfall: [['Chest', xyz(-.17), xyz(-.42, 0, .11), xyz(-.31)],
    ['Head', xyz(-.24), xyz(-.28), xyz(-.17)], ['HandL', xyz(-.25), xyz(-.48), xyz(-.34)]],
  slash: [['Chest', xyz(.06, -.27), xyz(.18, .40), xyz(.05, .07)],
    ['Hips', xyz(0, -.19), xyz(0, .22), xyz()]],
  stab: [['Chest', xyz(.18, -.19), xyz(.34, .22), xyz(.10, .12)],
    ['UpperArmR', xyz(.12, 0, -.21), xyz(-.29, 0, .13), xyz(-.15)],
    ['Hips', xyz(0, -.18), xyz(.04, .24), xyz()]],
  retreat: [['Chest', xyz(.28, .09), xyz(-.34, -.22), xyz(.12, -.19)],
    ['UpperArmL', xyz(.10, 0, .24), xyz(-.13, 0, -.33), xyz(.04, 0, -.21)],
    ['Hips', xyz(.12, .16), xyz(-.14, -.27), xyz()]],
  afterimage: [['Chest', xyz(.10, .43), xyz(.21, -.49), xyz(.09, -.16)],
    ['Hips', xyz(0, .24), xyz(0, -.24), xyz(0, -.06)],
    ['UpperArmL', xyz(-.22, .17, .18), xyz(.22, -.21, -.28), xyz(.07)]],
  overcharge: [['Chest', xyz(-.13, -.25), xyz(-.19, .62), xyz(-.13, .18)],
    ['Hips', xyz(.09, -.32), xyz(.06, .47), xyz(.04, .12)],
    ['UpperArmR', xyz(-.19, 0, -.24), xyz(-.45, .12, -.26), xyz(-.25, 0, -.17)],
    ['UpperArmL', xyz(-.23, 0, .25), xyz(-.41, -.12, .22), xyz(-.27, 0, .16)]],
  staffTap: [['Chest', xyz(-.09), xyz(.16, .09), xyz(.05)], ['Head', xyz(.12), xyz(-.11), xyz()]],
  frostLance: [['Chest', xyz(-.09, -.19), xyz(.20, .16), xyz(.09, .04)],
    ['ForearmL', xyz(-.17), xyz(.29, .13), xyz(.12)], ['Head', xyz(.12), xyz(-.17), xyz(.02)],
    ['ClothFront', xyz(.05), xyz(-.22), xyz(-.12)]],
  bulwark: [['Chest', xyz(-.08, .22), xyz(-.15, -.16), xyz(-.10, -.05)],
    ['UpperArmR', xyz(.22, 0, -.21), xyz(-.28, .12, .26), xyz(-.13, .02, .18)],
    ['HandL', xyz(-.12, 0, .14), xyz(-.16, -.13, .36), xyz(-.08, 0, .25)]],
  crystal: [['Chest', xyz(-.23), xyz(.35), xyz(.13)], ['Head', xyz(-.20), xyz(.14), xyz(.10)],
    ['ForearmL', xyz(-.26), xyz(.30), xyz(.14)], ['ClothFront', xyz(.10), xyz(-.21), xyz(-.11)],
    ['HairFallL', xyz(), xyz(.12), xyz(.05)], ['HairFallR', xyz(), xyz(.11), xyz(.06)]],
  zero: [['Chest', xyz(-.20, .10), xyz(-.20, -.14), xyz(-.15)], ['Neck', xyz(-.12), xyz(-.14), xyz(-.10)],
    ['UpperArmL', xyz(-.19, 0, .18), xyz(-.39, -.09, -.21), xyz(-.30, 0, -.13)],
    ['UpperArmR', xyz(-.15, 0, -.16), xyz(-.36, .10, .22), xyz(-.24, 0, .17)],
    ['ClothSideL', xyz(), xyz(.11, 0, -.23), xyz(.04, 0, -.12)],
    ['ClothSideR', xyz(), xyz(.11, 0, .23), xyz(.04, 0, .12)]],
  heavySwing: [['Chest', xyz(.11, -.17), xyz(.17, .28), xyz(.08)],
    ['Hips', xyz(.04, -.11), xyz(.09, .13), xyz(.04)]],
  graniteFist: [['Chest', xyz(.17, -.29), xyz(.32, .22), xyz(.14)],
    ['UpperArmR', xyz(.12, 0, -.19), xyz(-.32, .13, .09), xyz(-.16)],
    ['Hips', xyz(.06, -.12), xyz(.14, .22), xyz(.10)]],
  grapple: [['Chest', xyz(.11, -.22), xyz(.33, .21), xyz(-.19, -.12)],
    ['UpperArmR', xyz(.16, 0, -.19), xyz(-.23, .14, .22), xyz(.24, 0, -.20)],
    ['ForearmR', xyz(.06), xyz(-.17), xyz(.29)]],
  shieldWall: [['Chest', xyz(.12, .11), xyz(.21, -.12), xyz(.15, -.08)],
    ['HandL', xyz(.08, 0, -.13), xyz(.22, 0, -.28), xyz(.18, 0, -.21)],
    ['Hips', xyz(.07), xyz(.12, .06), xyz(.10)]],
  faultSlam: [['Chest', xyz(-.27, -.17), xyz(.43, .13), xyz(.24)],
    ['Hips', xyz(-.08, -.14), xyz(.19, .11), xyz(.16)],
    ['UpperArmR', xyz(-.48), xyz(.34), xyz(.18)], ['Head', xyz(-.14), xyz(.23), xyz(.12)]],
};

function batchSkinParts(scene) {
  const partsByMaterial = new Map();
  const identity = new THREE.Matrix4();
  scene.traverse((part) => {
    if (!part.isSkinnedMesh || Array.isArray(part.material) || !part.geometry.index ||
        part.geometry.groups.length > 1 || part.morphTargetInfluences?.length ||
        !part.matrixWorld.equals(identity)) return;
    const key = part.material.uuid + '|' + Object.keys(part.geometry.attributes).sort().join(',');
    const parts = partsByMaterial.get(key) ?? [];
    parts.push(part);
    partsByMaterial.set(key, parts);
  });
  const ownedGeometries = [];
  for (const parts of partsByMaterial.values()) {
    const first = parts[0];
    if (parts.length < 2 || !parts.every((part) =>
      part.bindMatrix.equals(first.bindMatrix) &&
      part.skeleton.bones.length === first.skeleton.bones.length &&
      part.skeleton.bones.every((bone, i) => bone === first.skeleton.bones[i]))) continue;
    const geometry = mergeGeometries(parts.map((part) => part.geometry), false);
    if (!geometry) continue;
    const joined = new THREE.SkinnedMesh(geometry, first.material);
    joined.name = 'candidate-batched-skin';
    joined.bind(first.skeleton, first.bindMatrix);
    scene.add(joined);
    for (const part of parts) part.removeFromParent();
    ownedGeometries.push(geometry);
  }
  return ownedGeometries;
}

const templates = new WeakMap();
function acquireTemplate(asset, batch, idleClip) {
  let variants = templates.get(asset.scene);
  if (!variants) {
    variants = new Map();
    templates.set(asset.scene, variants);
  }
  let entry = variants.get(batch);
  if (!entry) {
    const template = clone(asset.scene);
    const boundMixer = new THREE.AnimationMixer(template);
    const idle = asset.animations.find((clip) => clip.name === idleClip);
    if (idle) {
      boundMixer.clipAction(idle).play();
      boundMixer.update(0);
    }
    // The skinned bounds need the idle bones and attached bind inverses in sync.
    template.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(template, true);
    boundMixer.stopAllAction();
    boundMixer.uncacheRoot(template);
    template.updateMatrixWorld(true);
    entry = { template, bounds, owned: batch ? batchSkinParts(template) : [] };
    entry.contacts = buildContactIndices(template);
    variants.set(batch, entry);
  }
  return entry;
}

function rigNodes(model) {
  const result = new Map();
  model.traverse((node) => {
    result.set(node.name, node);
    result.set(node.name.replaceAll('.', ''), node);
  });
  return result;
}

export function createCandidateRig(asset, spec, batch) {
  const { template, bounds, contacts } = acquireTemplate(asset, batch, spec.idle ?? 'Idle');
  const model = clone(template);
  model.traverse((node) => {
    if (node.isSkinnedMesh) node.frustumCulled = false;
  });
  const height = bounds.max.y - bounds.min.y;
  const scale = Number.isFinite(height) && height > 1e-6 ? spec.height / height : 1;
  model.scale.setScalar(scale);
  model.position.y = Number.isFinite(bounds.min.y) ? -bounds.min.y * scale : 0;

  const nodes = rigNodes(model);
  const mixer = new THREE.AnimationMixer(model);
  const clips = new Map(asset.animations.map((clip) => [clip.name, clip]));
  const skeletons = new Set();
  model.traverse((node) => { if (node.isSkinnedMesh) skeletons.add(node.skeleton); });
  const editedBones = new Set(Object.values(choreography).flat().map(([name]) => name));
  for (const name of ['Head', 'Chest', 'HandL', 'UpperArmR', 'ForearmR', 'UpperArmL', 'ForearmL', 'HandR']) editedBones.add(name);
  for (const recipe of [spec.basic, ...Object.values(spec.skills ?? {})]) {
    for (const [name] of recipe?.artCurve ?? []) editedBones.add(name);
  }
  const restored = [...editedBones].flatMap((name) => {
    const node = nodes.get(name);
    return node ? [[node, node.quaternion.clone()]] : [];
  });

  const vec = Array.from({ length: 10 }, () => new THREE.Vector3());
  const delta = new THREE.Quaternion();
  const parentQ = new THREE.Quaternion();
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ');
  let activeAction = null;
  function aimBone(bone, from, to) {
    if (!bone || from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
    delta.setFromUnitVectors(from.normalize(), to.normalize());
    bone.parent.getWorldQuaternion(parentQ);
    delta.premultiply(parentQ.invert()).multiply(parentQ.invert());
    bone.quaternion.premultiply(delta);
    bone.updateWorldMatrix(false, true);
  }
  function solveForegrip(weight) {
    const hand = nodes.get('HandR'), elbow = nodes.get('ForearmR');
    const shoulder = nodes.get('UpperArmR'), target = nodes.get('ESMO_Foregrip');
    if (!hand || !elbow || !shoulder || !target || weight <= 0) return;
    const [a, b, c, grip, direction, pole, next, from, to] = vec;
    shoulder.getWorldPosition(a);
    elbow.getWorldPosition(b);
    hand.getWorldPosition(c);
    target.getWorldPosition(grip).lerp(c, 1 - weight);
    const upper = a.distanceTo(b), lower = b.distanceTo(c);
    direction.subVectors(grip, a);
    if (upper < 0.01 || lower < 0.01 || direction.lengthSq() < 1e-8) return;
    const length = THREE.MathUtils.clamp(direction.length(), Math.abs(upper - lower) + 0.005, upper + lower - 0.005);
    direction.normalize();
    pole.subVectors(b, a).addScaledVector(direction, -pole.dot(direction));
    if (pole.lengthSq() < 1e-6) pole.set(-1, -1, 0).addScaledVector(direction, direction.x + direction.y);
    if (pole.lengthSq() < 1e-6) return;
    const along = (upper * upper - lower * lower + length * length) / (2 * length);
    next.copy(a).addScaledVector(direction, along)
      .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, upper * upper - along * along)));
    aimBone(shoulder, from.subVectors(b, a), to.subVectors(next, a));
    hand.getWorldPosition(c);
    elbow.getWorldPosition(b);
    next.copy(a).addScaledVector(direction, length);
    aimBone(elbow, from.subVectors(c, b), to.subVectors(next, b));
  }
  function aimWeapon(target, weight) {
    const muzzle = nodes.get('ESMO_Muzzle'), heel = nodes.get('ESMO_MuzzleBack');
    if (!target || !muzzle || !heel || weight <= 0) return;
    const [start, back, aim, axis, mixed] = vec;
    muzzle.getWorldPosition(start);
    heel.getWorldPosition(back);
    axis.subVectors(start, back).normalize();
    // Ground-level adapter coordinates target the centre of the figure.
    aim.set(target.x, target.y + spec.height * 0.45, target.z).sub(start).normalize();
    if (axis.dot(aim) > -.45) aimBone(nodes.get('HandL'), axis, mixed.copy(axis).lerp(aim, weight));
  }

  function sample(pose, progress = pose.progress, reducedMotion = false, motion = null) {
    for (const [node, baseline] of restored) node.quaternion.copy(baseline);
    const clip = clips.get(pose.clip) ?? clips.get('Idle');
    const action = clip ? mixer.clipAction(clip).setLoop(THREE.LoopOnce, 0) : null;
    if (action && activeAction !== action) {
      activeAction?.stop();
      action.reset().play();
      activeAction = action;
    }
    if (action) {
      const t = pose.recipe ? retimeCandidateClip(progress, pose.recipe.cue) : pose.clipTime;
      action.time = Math.min(action.getClip().duration - 1e-7, Math.max(0, t * action.getClip().duration));
      mixer.update(0);
    }
    for (const [node, baseline] of restored) baseline.copy(node.quaternion);
    if (pose.recipe) {
      const { load, fire, hold, finish } = candidateBeats(progress, pose.recipe.cue);
      const amplitude = reducedMotion ? 0.55 : 1;
      for (const [name, anticipation, release, sustain] of (pose.recipe.artCurve ?? choreography[pose.recipe.pose] ?? candidateChoreography(pose.recipe.pose))) {
        const node = nodes.get(name);
        if (!node) continue;
        rotation.set(
          (anticipation[0] * load + release[0] * fire + sustain[0] * hold * finish) * amplitude,
          (anticipation[1] * load + release[1] * fire + sustain[1] * hold * finish) * amplitude,
          (anticipation[2] * load + release[2] * fire + sustain[2] * hold * finish) * amplitude,
        );
        node.quaternion.multiply(delta.setFromEuler(rotation));
      }
    }
    // Replay the upper body before solving the weapon grip, including trail sub-samples.
    if (motion && !reducedMotion && pose.state!=='dead') applyMotion(nodes, motion, Math.max(0,pose.progress-progress));
    if (pose.recipe) {
      const {hold}=candidateBeats(progress,pose.recipe.cue);
      if (pose.recipe.aim) aimWeapon(pose.effect.targetWorld, pose.recipe.aim * hold);
      if (pose.recipe.grip) solveForegrip(pose.recipe.grip * (0.5 + 0.5 * hold));
    }
    if (pose.hit && !reducedMotion) {
      nodes.get('Chest')?.rotateX(-0.18 * pose.hit);
      nodes.get('Head')?.rotateY(0.11 * pose.hit);
    }
    if (pose.control && !pose.recipe) {
      nodes.get('Chest')?.rotateX(0.18);
      nodes.get('Head')?.rotateX(-0.14);
    }
    syncMatrices();
  }

  function syncMatrices() {
    model.updateWorldMatrix(true, false);
    // SkinnedMesh refreshes attached bind inverses in updateMatrixWorld.
    model.updateMatrixWorld(true);
  }

  return {
    model, nodes, sample, syncMatrices,
    runStride: measureRunStride(model, nodes, mixer, clips.get(spec.move ?? 'Run')),
    groundCorrection: createContactSolver(template, model, contacts),
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      for (const skeleton of skeletons) skeleton.dispose();
      activeAction = null;
    },
  };
}

export function disposeCandidateAsset(asset) {
  const variants = templates.get(asset.scene);
  templates.delete(asset.scene);
  for (const { owned } of variants?.values() ?? []) {
    for (const geometry of owned) geometry.dispose();
  }
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const imageBitmaps = new Set();
  const skeletons = new Set();
  for (const scene of asset.scenes ?? [asset.scene]) {
    scene.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.skeleton) skeletons.add(object.skeleton);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material) continue;
        materials.add(material);
        for (const value of Object.values(material)) {
          if (value?.isTexture) {
            textures.add(value);
            if (typeof value.source?.data?.close === 'function') imageBitmaps.add(value.source.data);
          }
        }
      }
    });
  }
  for (const resource of [...skeletons, ...geometries, ...materials, ...textures]) resource.dispose();
  for (const bitmap of imageBitmaps) bitmap.close();
}
