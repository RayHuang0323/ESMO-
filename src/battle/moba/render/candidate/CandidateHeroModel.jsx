import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { dadiCastHeight, specForCandidate, selectCandidatePose } from './candidatePose.mjs';
import { createCandidateRig, disposeCandidateAsset } from './candidateRig.mjs';
import { createCandidateAssetCache } from './candidateAssetCache.mjs';
import { sampleGait } from './candidateGait.mjs';
import { exposeCombatAssetStatus, recordCombatPose } from './localCombatOptions.js';

const assets = createCandidateAssetCache({
  dispose: disposeCandidateAsset,
  async load(url, signal) {
    const response = await fetch(url, { signal, credentials: 'same-origin' });
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('model/gltf-binary')) {
      throw new Error(`Local hero asset unavailable (${response.status})`);
    }
    const glb = await response.arrayBuffer();
    signal.throwIfAborted();
    return new GLTFLoader().parseAsync(glb, new URL('.', response.url).href);
  },
});
exposeCombatAssetStatus(assets.status);

const bladePairs = [
  ['ESMO_BladeTipR', 'ESMO_BladeHeelR'],
  ['ESMO_BladeTipL', 'ESMO_BladeHeelL'],
  ['ESMO_WeaponTipR', 'ESMO_WeaponHeelR'],
  ['ESMO_WeaponTipL', 'ESMO_WeaponHeelL'],
];

function newBladeTrail(samples, tone) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(samples * 6), 3)
    .setUsage(THREE.DynamicDrawUsage));
  const uv = [];
  const index = [];
  for (let i = 0; i < samples; i++) {
    const p = i * 2;
    uv.push(i / (samples - 1), 0, i / (samples - 1), 1);
    if (i < samples - 1) index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tone: { value: new THREE.Color(tone) },
      alpha: { value: 0 },
    },
    vertexShader: `
      varying vec2 trailUV;
      void main() {
        trailUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 tone;
      uniform float alpha;
      varying vec2 trailUV;
      void main() {
        float fade = pow(max(0.0, 1.0 - trailUV.x), 1.5) * sin(3.14159 * trailUV.y);
        gl_FragColor = vec4(tone, alpha * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

function updateBladeTrails(trails, samples, rig, pose, root, scratch, motion) {
  const range = pose.recipe?.trail;
  const show = Boolean(range && pose.progress > range[0] && pose.progress < range[1]);
  trails.forEach(({ mesh }) => { mesh.visible = show; });
  if (!show || trails.length === 0) return;
  const { origin, back, inverse } = scratch;
  root.updateWorldMatrix(true, false);
  inverse.copy(root.matrixWorld).invert();
  for (let i = 0; i < samples; i++) {
    const t = Math.max(0, pose.progress - i * (0.16 / (samples - 1)));
    rig.sample(pose, t, false, motion);
    trails.forEach(({ mesh, tip, heel }) => {
      tip.getWorldPosition(origin).applyMatrix4(inverse);
      heel.getWorldPosition(back).applyMatrix4(inverse).lerp(origin, .48 + .33 * i / (samples - 1));
      const attribute = mesh.geometry.attributes.position;
      attribute.setXYZ(i * 2, back.x, back.y, back.z);
      attribute.setXYZ(i * 2 + 1, origin.x, origin.y, origin.z);
    });
  }
  rig.sample(pose, pose.progress, false, motion);
  for (const { mesh: trail } of trails) {
    trail.geometry.attributes.position.needsUpdate = true;
    const edge = Math.min(1, (pose.progress - range[0]) * 12, (range[1] - pose.progress) * 12);
    trail.material.uniforms.alpha.value = edge * .65;
  }
}

/**
 * Mount under the existing Runtime Hero root, as a sibling of its animated
 * placeholder pivot. Parent remains authoritative for world position, yaw,
 * fog, health, shields and labels.
 */
function CandidateHeroActor({
  hero, frameRef, asset, metadata, quality = 'mid', batch = true, trailsEnabled = true,
  reducedMotion = false, groundRef, onReady, socketRegistry = null, onPose = null,
}) {
  const heroId = hero.heroId;
  const spec = useMemo(() => specForCandidate(heroId, metadata), [heroId, metadata]);
  const rig = useMemo(() => {
    if (!spec) throw new Error(`Missing animation profile for ${heroId}`);
    return createCandidateRig(asset, spec, batch);
  }, [asset, batch, heroId, spec]);
  const mount = useRef(null);
  const actor = useRef(null);
  const gait = useRef({});
  const sampleCount = quality === 'high' ? 6 : 4;
  const trails = useMemo(() => {
    if (quality === 'low' || !trailsEnabled || reducedMotion || (!spec.weaponTrail && heroId !== 'dianguang')) return [];
    return bladePairs.flatMap(([tipName, heelName], side) => {
      const tip = rig.nodes.get(tipName), heel = rig.nodes.get(heelName);
      if (!tip || !heel) return [];
      const tone = spec.weaponTrail ?? (side === 0 ? '#8acaff' : '#c6eaff');
      return [{ tip, heel, mesh: newBladeTrail(sampleCount, tone) }];
    });
  }, [heroId, quality, reducedMotion, rig, sampleCount, spec.weaponTrail, trailsEnabled]);
  const scratch = useMemo(() => ({
    origin: new THREE.Vector3(),
    back: new THREE.Vector3(),
    inverse: new THREE.Matrix4(),
    socket: { heroId, eventId: null, slot: null, origin: new THREE.Vector3(), axis: new THREE.Vector3() },
  }), [heroId]);

  useEffect(() => {
    onReady?.(true);
  }, [onReady]);
  useLayoutEffect(() => () => rig.dispose(), [rig]);
  useEffect(() => () => {
    for (const { mesh: trail } of trails) {
      trail.geometry.dispose();
      trail.material.dispose();
    }
  }, [trails]);
  useEffect(() => () => socketRegistry?.delete(hero.id), [hero.id, socketRegistry]);

  useFrame(() => {
    const frame = frameRef?.current;
    const current = frame?.heroes?.find((item) => item.id === hero.id) ?? hero;
    const pose = selectCandidatePose(frame, current, reducedMotion, spec);
    if (!mount.current || !actor.current || !pose) return;
    mount.current.visible = !current.fogHidden;
    if (!mount.current.visible) {
      socketRegistry?.delete(hero.id);
      return;
    }
    if (frame?.candidateSnaps && !frame.candidateReplay) {
      const snapped = frame.candidateSnaps.has(hero.id);
      pose.clipTime = sampleGait(gait.current, pose, current.world, rig.runStride, snapped);
    }
    const rigid = spec.rigMode === 'object' && heroId === 'dadi';
    const bash = rigid && !reducedMotion && pose.recipe?.rootPose === 'dadi-bash'
      ? Math.sin(Math.PI * pose.progress) * -0.16 : 0;
    const bob = rigid && pose.state === 'run' && !reducedMotion
      ? Math.abs(Math.sin(pose.time * 8)) * 0.045 : 0;
    actor.current.rotation.x = pose.state === 'dead' ? -1.43 * pose.fall : bash;
    actor.current.position.y = pose.state === 'dead' ? 0.58 * pose.fall : bob;
    if (rigid) actor.current.scale.y = dadiCastHeight(pose, reducedMotion);
    const motion=!reducedMotion && pose.state!=='dead' && frame?.motionCues?.length
      ? {cues:frame.motionCues,seat:hero.id}:null;
    rig.sample(pose, pose.progress, reducedMotion, motion);
    const surface = groundRef?.current;
    if (surface) {
      const correction = rig.groundCorrection(surface, pose.state === 'dead');
      const airborne = pose.recipe?.airborne && pose.progress >= pose.recipe.cue[0] && pose.progress <= pose.recipe.cue[1];
      actor.current.position.y += airborne ? Math.max(0, correction) : correction;
      rig.syncMatrices();
    }
    updateBladeTrails(trails, sampleCount, rig, pose, mount.current, scratch, motion);
    recordCombatPose(hero.id, heroId, pose);

    if (socketRegistry) {
      const tip = rig.nodes.get(spec.sockets[0]);
      const heel = rig.nodes.get(spec.sockets[1]);
      if (pose.effect && tip && heel) {
        const socket = scratch.socket;
        tip.getWorldPosition(socket.origin);
        heel.getWorldPosition(scratch.back);
        socket.axis.subVectors(socket.origin, scratch.back).normalize();
        socket.eventId = pose.effect.id;
        socket.slot = pose.state === 'attack' ? null : pose.state;
        socketRegistry.set(hero.id, socket);
      } else {
        socketRegistry.delete(hero.id);
      }
    }
    onPose?.(hero.id, pose, rig.nodes);
  }, -1);

  return (
    <group ref={mount} name={`hero-candidate-${heroId}`}>
      <group ref={actor} rotation-y={heroId === 'dadi' ? Math.PI : 0}>
        <primitive object={rig.model} dispose={null} />
      </group>
      {trails.map(({ mesh }) => <primitive key={mesh.uuid} object={mesh} />)}
    </group>
  );
}

class CandidateAssetBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    this.props.onReady?.(false);
    this.props.onAssetError?.(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function LeasedHeroModel(props) {
  const { assetUrl, onReady, onAssetError } = props;
  const [asset, setAsset] = useState(null);

  useEffect(() => {
    const lease = assets.acquire(assetUrl);
    let active = true;
    lease.promise.then((value) => {
      if (active) setAsset(value);
    }, (error) => {
      if (!active) return;
      onReady?.(false);
      onAssetError?.(error);
    });
    return () => {
      active = false;
      lease.release();
    };
  }, [assetUrl, onReady, onAssetError]);

  if (!asset) return null;
  return <CandidateHeroActor {...props} asset={asset} />;
}

export default function CandidateHeroModel(props) {
  if (!props.assetUrl) return null;
  return (
    <CandidateAssetBoundary key={props.assetUrl} onReady={props.onReady} onAssetError={props.onAssetError}>
      <LeasedHeroModel {...props} />
    </CandidateAssetBoundary>
  );
}
