import { combatArtFor } from './combatInk.js';

// Mesh coordinates run along a sectioned tube. Its closed cross section can
// become a prismatic shard, a banked blade, or the curling lip of a breaker.
// All forms instance a single stream already allocated by HeroVfxRuntime.
export const VOLUME = Object.freeze({
  heat: 0, prism: 1, bolt: 2, breaker: 3, blade: 4, plate: 5,
  vine: 6, fang: 7, sound: 8, spear: 9, stone: 10, hourglass: 11,
});
const styles = {
  furnace: 'heat', caldera: 'prism', fletching: 'prism', fork: 'bolt', breaker: 'breaker',
  scissors: 'blade', fault: 'blade', drawcut: 'blade', judgment: 'plate', canopy: 'vine',
  thicket: 'vine', fang: 'fang', arpeggio: 'sound', lance: 'spear', mantle: 'stone', rewind: 'hourglass',
};
export const VOLUME_BUDGET = Object.freeze({ high: 32, mid: 16, medium: 16, low: 0 });
const clamp = x => Math.min(1, Math.max(0, x));

export function emitCombatVolume(e, slot, stamp, quality, reduced) {
  if (reduced || !VOLUME_BUDGET[quality]) return false;
  const art = combatArtFor(e.heroId);
  const style = art && styles[art.composition];
  if (!style) return false;
  const o = e.origin, b = e.target, v = e.visual;
  const dx = b.x - o.x, dz = b.z - o.z, yaw = Math.atan2(dx, dz);
  // Keep a wide spell's decorative volume inside the same silhouette as its ink.
  // The range marker and the camera-dependent footprint still use the authored radius.
  const r = e.radius * (slot === 'R' ? Math.min(1, art.crownScale) : 1);
  const color = v?.accent ?? art.accent, t = e.progress;
  const wind = v?.windup ?? 0.16, end = v?.burstEnd ?? 0.69;
  const attack = !v, ultimate = slot === 'R';
  const self = v?.primitive === 'shield' || v?.primitive === 'aura' ||
    (ultimate && (art.composition === 'fang' || art.composition === 'scissors'));
  // Five deterministic beats. The small contraction immediately before release
  // lives only in the mesh; match time and actor control are never paused.
  const charge = clamp(t / wind);
  const open = clamp((t - wind) / (end - wind));
  const cool = clamp((t - end) / (1 - end));
  const punch = Math.sin(Math.PI * clamp(open / 0.32));
  const hold = 1 - 0.37 * Math.sin(Math.PI * clamp((charge - 0.76) / 0.24));
  const fade = Math.min(1, t * 12) * (1 - cool * cool);
  const phase = t < wind ? charge * 0.18 : 0.18 + open * 0.64 + cool * 0.18;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const anchor = (along, side, front, up, w, h, d, dir, pitch, roll, opacity = 1, offset = 0) => {
    stamp(VOLUME[style], phase + offset, o.x + dx * along + r * (cos * side + sin * front),
      o.y + (b.y - o.y) * along + r * up, o.z + dz * along + r * (cos * front - sin * side),
      r * w, r * h, r * d, opacity * fade, color, yaw + dir, pitch, roll);
  };
  if (attack) {
    const travel = clamp((t - wind) / (end - wind));
    const caster = art.melee ? 0 : travel;
    anchor(caster, 0.16, art.melee ? 0.65 : 0, 1.0, art.melee ? 1.46 : 0.65,
      1.55 + punch * 0.43, 0.85, art.melee ? travel * 1.4 - 0.65 : 0,
      art.melee ? 0.7 : 1.32, 0, 0.9);
    return true;
  }
  if (t < wind) {
    anchor(0, 0.18, 0.25, 0.33, (0.40 + 0.46 * charge) * hold,
      0.47 + 0.67 * charge, 0.56, -0.2, 0.48, -0.20);
    return true;
  }
  const aim = self ? 0 : 1;
  const breadth = 0.67 + 0.29 * open + 0.21 * punch;
  if (!ultimate) {
    const moving = ['beam', 'dash', 'projectile'].includes(v.primitive);
    anchor(moving ? open : aim, 0, 0.13, 0.22 + 0.13 * punch, breadth,
      0.98 + breadth * 0.56, breadth * 0.87, 0.24 * Math.sin(phase * 3.14),
      moving ? 1.18 : 0.26, 0.12, 1 - cool * 0.35);
    return true;
  }
  const push = Math.sin(open * Math.PI / 2);
  const high = quality === 'high';
  switch (style) {
    case 'heat':
      for (let i = 0; i < (high ? 3 : 2); i++) {
        const a = i * 2.28 + phase * 1.25, life = 1 - clamp(cool * (1 + i * 0.22));
        anchor(0, Math.cos(a) * 0.31, 0.22 + Math.sin(a) * 0.26, 0.20,
          0.51 + life * 0.42, 0.87 + life * (1.04 + i * 0.14), 0.94, a, 0.12 * i,
          -0.27 + i * 0.21, life, i * 0.18);
      }
      break;
    case 'prism': {
      const fan = art.composition === 'fletching';
      for (let i = 0; i < (high ? 4 : 3); i++) {
        const a = i * 1.62, rise = clamp(open * 1.79 - i * 0.19);
        const shatter = clamp((open - 0.72) / 0.28) + cool;
        const side = fan ? (i - 1.4) * 0.34 : Math.cos(a) * (0.37 + shatter * 0.35);
        anchor(aim, side, fan ? 0.12 + push * 0.22 : Math.sin(a) * (0.37 + shatter * 0.18),
          0.12 + cool * (1 - cool) * 0.48,
          0.34 + rise * 0.24, (0.24 + rise * (0.98 + i * 0.11)) * (1 - cool * 0.44),
          0.58, fan ? (i - 1.4) * 0.26 : a, fan ? 1.05 : shatter * 0.36,
          fan ? 0.06 : (i % 2 ? 1 : -1) * (0.19 + 0.32 * shatter), 1, i * 0.08);
      }
      break;
    }
    case 'bolt':
      anchor(1, -0.22, -0.14, 0.14, 0.71, 1.18 - cool * 0.48, 0.62, -0.21, 0.2, -0.32, 1 - cool);
      for (const side of [-1, 1]) anchor(1, side * 0.14, 0, 0.18, 0.70,
        (0.48 + 1.32 * push) * (1 - cool * 0.52), 0.76, side * 1.48,
        1.15, 0, clamp(open * 2.6 - 0.36), side * 0.07);
      break;
    case 'breaker':
      for (let i = 0; i < (high ? 3 : 2); i++)
        anchor(1, 0.32 * (i - 1), i * 0.20 - cool * 0.21, 0.05,
          0.98 + i * 0.15, 0.81 + push * 0.21 - i * 0.10, 0.83,
          0.21 * (i - 1), 0.08 + cool * 0.28, -0.04 * i, 1 - i * 0.10, i * 0.15);
      break;
    case 'blade': {
      const single = art.composition === 'drawcut';
      const count = single ? 1 : 2;
      for (let i = 0; i < count; i++) {
        const hand = i ? -1 : 1;
        anchor(aim, (1 - push) * 0.68 * hand, hand * 0.24, 0.58 + i * 0.10,
          1.56 + punch * 0.31, 1.42, 1.34, hand * (1.31 - 1.66 * push),
          0.40 + i * 0.65, hand * 0.29, 1, i * 0.13);
      }
      break;
    }
    case 'plate':
      anchor(1, 0, 0, 1.28 * (1 - clamp(open / 0.59) ** 2) + 0.11,
        1.31 + push * 0.43, 1.08, 0.76, 0.12, push * 0.93, 0, 1 - cool * 0.58);
      break;
    case 'vine': case 'stone':
      for (let i = 0; i < (high ? 3 : 2); i++) {
        const a = i * 2.19 + 0.26;
        const canopy = art.composition === 'canopy';
        anchor(aim, Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.06,
          (0.63 + push * 0.4) * (canopy ? 0.71 : 1),
          (style === 'stone' ? 1.37 : canopy ? 0.57 : 1.05) * (0.37 + push),
          canopy ? 0.38 : 0.72, a, 0.24 + cool * 0.32, (i - 1) * 0.21, 1, i * 0.1);
      }
      break;
    case 'spear': case 'fang':
      for (let i = 0; i < (style === 'fang' ? 2 : 1); i++)
        anchor(aim, (i - 0.5) * 0.34, open * 0.39, 0.38, 0.83,
          1.95 + push * 0.52, 0.82, style === 'fang' ? (i - 0.5) * 0.85 : 0,
          0.65 + 0.48 * push, i * 0.13);
      break;
    case 'sound': case 'hourglass':
      for (let i = 0; i < 2; i++)
        anchor(aim, (i - 0.5) * 0.53, (i - 0.5) * 0.22, 0.18 + i * 0.16,
          1.14, style === 'sound' ? 1.35 : 1.02, 1.05, (i - 0.5) * 1.23 + open * 0.43,
          style === 'sound' ? 1.08 : 0.21, (i - 0.5) * 0.42, 1, i * 0.22);
      break;
  }
  return true;
}
