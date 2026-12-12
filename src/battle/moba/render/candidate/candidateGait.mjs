const MAX_CYCLES_PER_SECOND = 2.8;

// Phase tracks world travel between rendered frames. A scene cut, a saved-frame
// seek, or a position snap establishes a fresh phase instead of adding a step.
export function sampleGait(state, pose, world, stride, snapped) {
  const elapsed = pose.time - state.time;
  const continuous = state.running && !snapped && elapsed >= 0 && elapsed < 0.4;
  if (pose.state === 'run' && continuous && stride > 0) {
    const travel = Math.hypot(world.x - state.x, world.z - state.z);
    state.phase = (state.phase + Math.min(travel / stride, elapsed * MAX_CYCLES_PER_SECOND)) % 1;
  } else {
    state.phase = pose.clipTime;
  }
  state.running = pose.state === 'run';
  state.x = world.x;
  state.z = world.z;
  state.time = pose.time;
  return state.phase;
}

export function measureRunStride(model, nodes, mixer, clip) {
  const feet = ['FootL', 'FootR'].map((name) => nodes.get(name)).filter(Boolean);
  if (!clip || feet.length !== 2) return 0;
  const action = mixer.clipAction(clip).play();
  const bounds = feet.map(() => ({ min: Infinity, max: -Infinity }));
  for (let i = 0; i < 12; i++) {
    action.time = clip.duration * i / 12;
    mixer.update(0);
    model.updateMatrixWorld(true);
    feet.forEach((bone, foot) => {
      const z = bone.matrixWorld.elements[14];
      bounds[foot].min = Math.min(bounds[foot].min, z);
      bounds[foot].max = Math.max(bounds[foot].max, z);
    });
  }
  action.stop();
  return bounds.reduce((stride, { min, max }) => stride + max - min, 0);
}
