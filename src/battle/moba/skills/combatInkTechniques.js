import { inkIndex } from './combatInkAtlas.js';

// Keyed by the presentation motifs already authored on Q/W/E. These are
// brush strokes for the cast, never markers asserting a successful hit.
const techniques = {
  'charge-stomp': ['ram', 'armor'], 'bastion-command': ['guard', 'armor'], 'ironclad-valor6': ['prime', 'steel'],
  'thorn-charge': ['wake', 'thorn'], 'thorn-guard4': ['guard', 'thorn'], 'thorn-chain': ['tether', 'thorn'],
  'cinderfist-burst4': ['press', 'ember'], 'magma-plates': ['guard', 'splinter'], 'magma-wake': ['wake', 'ember'],
  'venom-flash': ['blink', 'venom'], 'sting-mist4': ['field', 'venom'], 'phantom-step': ['afterimage', 'rift'],
  'shadow-flurry': ['crosscut', 'edge'], 'shadow-bind': ['tether', 'rift'], 'clone-dive': ['afterimage', 'edge'],
  'rift-cleave': ['shear', 'rift'], 'void-pulse': ['implosion', 'rift'], 'phase-cross': ['blink', 'rift'],
  'maestro-verse6': ['prime', 'score'], 'maestro-recoil': ['recoil', 'score'], 'sonic-mark5': ['sight', 'score'],
  'sun-pierce': ['pierce', 'solar'], 'dawnstrike-recoil4': ['recoil', 'solar'], 'sun-mark5': ['sight', 'solar'],
  'lifeline-tether3': ['tether', 'leaf'], 'lifeline-ward3': ['ward', 'leaf'], 'lifeline-drain3': ['draw', 'current'],
  'frost-lance': ['pierce', 'crystal'], 'bingshuang-bulwark8': ['palisade', 'crystal'], 'crystal-bloom': ['field', 'crystal'],
  'thunder-round': ['pierce', 'fork'], 'leiting-coil8': ['guard', 'current'], 'thunder-dash': ['wake', 'fork'],
  'fault-line': ['fault', 'strata'], 'stone-rampart': ['ward', 'strata'], 'earth-grasp': ['implosion', 'strata'],
  'sword-arc': ['shear', 'edge'], 'parry-screen': ['parry', 'steel'], 'sword-domain': ['field', 'edge'],
  'frost-pierce': ['flechette', 'crystal'], 'hanbing-repulse10': ['repulse', 'crystal'], 'frost-mark5': ['sight', 'crystal'],
  'undertow-field2': ['breaker', 'tide'], 'undertow-guard2': ['guard', 'tide'], 'undertow-surge2': ['fault', 'tide'],
  'time-rift': ['implosion', 'clock'], 'stasis-prism': ['palisade', 'clock'], 'shikong-accel8': ['tether', 'clock'],
};

const clamp = n => Math.min(1, Math.max(0, n));
export function paintChampionTechnique(e, brush, tier) {
  const recipe = techniques[e.visual.motif];
  if (!recipe) return false;
  const [gesture, shape] = recipe;
  const { origin: o, target: b, radius: r, progress: t, visual: v } = e;
  const dx = b.x - o.x, dz = b.z - o.z, yaw = Math.atan2(dx, dz);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const beat = clamp((t - v.windup) / (v.burstEnd - v.windup));
  const tail = clamp((t - v.burstEnd) / (1 - v.burstEnd));
  const swell = Math.sin(beat * Math.PI);
  const opacity = Math.min(1, t * 12, (1 - t) * 4.5);
  const count = tier === 'high' ? 4 : tier === 'low' ? 2 : 3;
  // u follows the real origin/aim vector. Offsets are local to that axis and
  // purely visual, including for self-buffs whose emission anchor is u=0.
  const mark = (u, side, front, up, width, length, angle, tilt, alpha = 1) => {
    brush(inkIndex[shape], o.x + dx * u + r * (cos * side + sin * front),
      o.y + (b.y - o.y) * u + r * up, o.z + dz * u + r * (cos * front - sin * side),
      r * width, r * length, yaw + angle, tilt, opacity * alpha, beat + tail);
  };
  switch (gesture) {
    case 'ram':
      mark(beat ** 1.6, 0, 0.25, 0.67 - beat * 0.32, 1.65, 1.52, 0, 0.20 + beat * 0.67);
      break;
    case 'prime':
      mark(0, 0.26, 0.25, 0.68, 0.55 + swell * 0.65, 0.92 + beat * 0.55, -0.48 + beat, 0.42);
      break;
    case 'press': {
      const thrust = clamp((beat - 0.28) / 0.42);
      mark(thrust, 0.10, 0.2, 0.63, 1.28 + thrust * 0.62, 0.75 + thrust * 1.64, -0.14, 0.92);
      break;
    }
    case 'guard': case 'ward': {
      const anchor = gesture === 'ward' ? 1 : 0;
      for (let j = 0; j < count; j++) {
        const a = j * Math.PI * 2 / count + beat * 0.69;
        const reach = 0.55 + (1 - beat) * 0.28;
        mark(anchor, Math.cos(a) * reach, Math.sin(a) * reach, 0.52,
          0.85, 1.44, a + 1.57, 0.18 + tail * 0.32, 1 - tail * 0.30);
      }
      break;
    }
    case 'parry':
      for (const side of [-1, 1]) mark(0, side * (0.55 - beat * 0.31), 0.44, 0.68,
        0.52, 1.83, side * (1.2 - beat * 0.42), 0.53);
      break;
    case 'recoil':
      mark(0, 0, 0.59 - beat * 0.97, 0.48, 1.6 + beat * 0.6, 1.0 - tail * 0.43, Math.PI, 0.8);
      break;
    case 'blink': case 'afterimage':
      for (const side of [-1, 1]) {
        const u = gesture === 'blink' ? (side === -1 ? 0 : 1) : clamp(beat - (side + 1) * 0.08);
        const weight = gesture === 'blink' ? (side === -1 ? 1 - beat : beat) : 1;
        mark(u, side * (0.08 + swell * 0.52), 0, 0.53, 1.05, 1.87,
          side * (0.3 + beat * 0.52), 0.77, weight);
      }
      break;
    case 'pierce': case 'flechette':
      mark(beat, 0, 0, 0.55, gesture === 'pierce' ? 0.93 : 0.53, 2.2, 0, 1.22);
      if (gesture === 'flechette' && tier !== 'low') for (const s of [-1, 1])
        mark(clamp(beat - 0.12), s * 0.19, -0.1, 0.52, 0.33, 1.02, s * 0.18, 1.14, 0.7);
      break;
    case 'wake': case 'fault': case 'breaker':
      for (let j = 0; j < count; j++) {
        const u = clamp(beat - j * (gesture === 'fault' ? 0.21 : 0.15));
        const breadth = gesture === 'breaker' ? 1.86 : gesture === 'wake' ? 0.85 : 1.28;
        mark(u, 0, 0, 0.15 + 0.18 * Math.sin(u * Math.PI), breadth * (1 - j * 0.1),
          0.72 + (1 - j / count) * 0.9, gesture === 'breaker' ? 1.25 : (j % 2 - 0.5) * 0.38,
          gesture === 'wake' ? 0.35 : 1.18, 1 - j / (count + 1));
      }
      break;
    case 'crosscut': case 'shear':
      mark(0.65 + beat * 0.33, 0, 0, 0.61, 2.55, 1.63, -1.4 + 1.98 * beat, 0.86);
      if (gesture === 'crosscut' && beat > 0.4)
        mark(1, 0, 0, 0.66, 1.82, 1.48, 1.6 - beat * 1.67, 0.99);
      break;
    case 'tether': case 'draw': {
      for (let j = 0; j < count; j++) {
        const step = (j + 0.5) / count;
        const u = gesture === 'draw' ? 1 - step * beat : step * beat;
        mark(u, Math.sin(step * 3.14) * (gesture === 'draw' ? 0.42 : 0.19), 0,
          0.42 + Math.sin(step * 3.14) * 0.20, 0.66, 1.28,
          gesture === 'draw' ? Math.PI - 0.5 : -0.21, 1.17, 1 - tail * 0.3);
      }
      break;
    }
    case 'palisade':
      for (let j = 0; j < count; j++) {
        const side = j - (count - 1) / 2;
        mark(1, side * 0.5, 0, 0.43 * beat, 0.69, 0.8 + beat * (1.17 - Math.abs(side) * 0.22),
          side * 0.18, 0.21);
      }
      break;
    case 'sight':
      for (const s of [-1, 1]) mark(1, s * (1.08 - beat * 0.76), 0, 0.67, 0.6,
        0.98 + beat * 0.27, s * 0.9, 0.72);
      break;
    case 'field': case 'implosion': case 'repulse':
      for (let j = 0; j < count; j++) {
        const a = j * Math.PI * 2 / count + (gesture === 'implosion' ? -beat : beat) * 0.48;
        const spread = gesture === 'implosion' ? 1.1 - beat * 0.8 : 0.27 + beat * 0.78;
        mark(gesture === 'repulse' ? 0 : 1, Math.cos(a) * spread, Math.sin(a) * spread,
          gesture === 'field' ? 0.31 + swell * 0.30 : 0.26, 0.87, 1.37,
          a + (gesture === 'implosion' ? 3.14 : 0), gesture === 'field' ? 0.44 : 1.18);
      }
      break;
  }
  return true;
}
