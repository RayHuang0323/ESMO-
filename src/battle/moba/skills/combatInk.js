import { heroById } from '../../../data/heroDatabase.js';
import { getHeroCombatArchetype } from '../../../data/heroCombatArchetypes.js';
import { inkIndex } from './combatInkAtlas.js';
import { paintChampionTechnique } from './combatInkTechniques.js';

// Individual compositions are selected only by the hero in the real event.
// Position, timing, palette and the shape of the underlying ability stay authored by its skill.
export const signatureCompositions = Object.freeze({
  ironclad: 'judgment', thornwall: 'thicket', cinderfist: 'furnace', sting: 'fang',
  duskblade: 'scissors', voidrift: 'fault', maestro: 'arpeggio', dawnstrike: 'lance',
  shengming: 'canopy', bingshuang: 'caldera', leiting: 'fork', dadi: 'mantle',
  jiansheng: 'drawcut', hanbing: 'fletching', haixiao: 'breaker', shikong: 'rewind',
});
const families = [
  ['ember', /fire|ember|lava|flame|phoenix|magma|molten/],
  ['crystal', /ice|glacier|frost|prism|mirror/],
  ['storm', /thunder|storm|voltage|quantum/],
  ['venom', /venom|toxin/],
  ['thorn', /thorn|bramble|bloom|wildfang/],
  ['rift', /shadow|void|death|night|soul|chaos|ghost|spectral|dream/],
  ['solar', /sun|radiance|halo|sanct|judgment|angel|star|astral|meteor/],
  ['tide', /tide|mist|undertow|wind|gale|cyclone/],
  ['clock', /chron|fate|arcana|rune|hex/],
  ['strata', /stone|earth|granite|mountain|ash/],
  ['score', /sonic|resonance/],
  ['steel', /steel|iron|sword|blade|bulwark|chain/],
];
const cache = new Map();
// Decorative height relative to the author's radius. The existing projected
// range markers and the minimum readable pixels in the match keep their scale.
const crownScale = { caldera: 0.39, fletching: 0.49, breaker: 0.34, rewind: 0.57,
  thicket: 0.77, mantle: 0.82, scissors: 1.29, fault: 1.16, fang: 1.31 };
export function combatArtFor(id) {
  if (cache.has(id)) return cache.get(id);
  const hero = heroById(id);
  if (!hero) return null;
  const v = hero.skills.Q.presentation, family = families.find(([, re]) => re.test(v.element))?.[0] ?? 'edge';
  const weapon = getHeroCombatArchetype(id);
  const art = { family, plate: inkIndex[family], melee: weapon.attackType === 'melee',
    attackStyle: weapon.basicAttackStyle, projectile: weapon.projectileProfile, accent: v.accent,
    composition: signatureCompositions[id], crownScale: crownScale[signatureCompositions[id]] ?? 1 };
  cache.set(id, art);
  return art;
}

const clamp = n => Math.min(1, Math.max(0, n));
export function paintCombatEvent(e, slot, stamp, tier, reduced) {
  const art = combatArtFor(e.heroId);
  if (!art || reduced) return false;
  const o = e.origin, b = e.target, t = e.progress;
  const r = e.radius * (slot === 'R' ? art.crownScale : 1);
  const dx = b.x - o.x, dz = b.z - o.z, yaw = Math.atan2(dx, dz);
  const color = e.visual?.accent ?? art.accent, v = e.visual, plate = art.plate;
  const brush = (shape, x, y, z, width, length, heading, pitch, fade, age) =>
    stamp(shape, age, x, y, z, width, length, fade, color, heading, pitch);
  if (!v) {
    const u = clamp((t - 0.11) / 0.64), fade = Math.min(1, t * 11, (1 - t) * 6);
    // Stable hand for this individual recorded swing, including replay seeks.
    let hand = 0;
    for (const ch of String(e.id ?? '')) hand ^= ch.charCodeAt(0);
    hand = hand & 1 ? -1 : 1;
    if (art.attackStyle === 'heavyImpact') {
      const contact = Math.min(2.6, Math.hypot(dx, dz) * 0.45);
      brush(art.composition === 'judgment' ? inkIndex.armor : plate, o.x + Math.sin(yaw) * contact, o.y + 2.7 - u * 1.5,
        o.z + Math.cos(yaw) * contact, 2.4 + u, 4 - u, yaw, -0.25 + u * 1.2, fade, u);
    } else if (art.composition === 'fault') {
      const reach = Math.min(2.6, Math.hypot(dx, dz) * 0.45);
      for (const side of [-1, 1]) {
        const split = side * Math.sin(u * Math.PI) * 0.72;
        brush(inkIndex.rift, o.x + Math.sin(yaw) * reach + Math.cos(yaw) * split,
          o.y + 1.7, o.z + Math.cos(yaw) * reach - Math.sin(yaw) * split,
          1.38, 2.85, yaw + side * (0.62 - u), 1.08, fade, u);
      }
    } else if (art.melee) {
      const reach = Math.min(2.8, Math.hypot(dx, dz) * 0.42);
      const jab = art.composition === 'fang' || art.composition === 'furnace';
      const angle = yaw + hand * (u - 0.5) * (jab ? 0.56 : 1.84);
      const extension = jab ? reach * Math.sin(Math.PI * u) : reach;
      brush(jab ? plate : inkIndex.edge, o.x + Math.sin(angle) * extension, o.y + 1.8, o.z + Math.cos(angle) * extension,
        jab ? 1.85 : 2.7 + u * 1.8, jab ? 3.2 : 3.8, angle + (jab ? 0 : hand * 1.3), 1.0, fade, u);
      if (t > 0.32 && t < 0.83) brush(plate, o.x + Math.sin(angle) * reach, o.y + 1.9,
        o.z + Math.cos(angle) * reach, 2.1, 3.6, angle, 0.95, fade, u);
    } else {
      const arc = Math.sin(u * Math.PI) * art.projectile.arc * Math.min(10, Math.hypot(dx, dz));
      brush(plate, o.x + dx * u, o.y + (b.y - o.y) * u + 1.7 + arc, o.z + dz * u,
        1.2 + art.projectile.width * 1.4, 4.6, yaw, 1.25, fade, u);
      if (tier !== 'low' && u > 0.15 && u < 0.95) {
        const echo = Math.max(0, u - 0.12);
        brush(art.composition === 'arpeggio' ? inkIndex.score : plate,
          o.x + dx * echo, o.y + (b.y - o.y) * echo + 1.65 + arc,
          o.z + dz * echo, 1.13, 2.9, yaw, 1.3, fade * 0.32, echo);
      }
    }
    return true;
  }
  const wind = v.windup, burst = v.burstEnd;
  const primeWeapon = slot === 'R' && (art.composition === 'fang' || art.composition === 'scissors');
  const self = e.primitive === 'aura' || e.primitive === 'shield' || primeWeapon;
  const target = self ? o : b;
  const release = clamp((t - wind) / (burst - wind));
  const tail = clamp((t - burst) / (1 - burst));
  const fade = Math.min(1, t * 10, (1 - t) * 5);
  if (t < wind) {
    const p = t / wind;
    brush(plate, o.x, o.y + r * (0.25 + p * 0.25), o.z, r * (0.42 + p * 0.48),
      r * (0.55 + p * 1.15), yaw - 0.3 * (1 - p), 0.9, fade, p);
    return true;
  }
  if (slot !== 'R' || !art.composition) {
    if (slot !== 'R' && art.composition && paintChampionTechnique(e, brush, tier)) return true;
    const travel = ['beam', 'projectile', 'dash'].includes(e.primitive);
    const u = travel ? release : 1;
    brush(plate, o.x + (target.x - o.x) * u, target.y + r * (0.4 + 0.3 * Math.sin(release * Math.PI)),
      o.z + (target.z - o.z) * u, r * (0.85 + release * 0.7), r * (1.65 + release * 1.15),
      yaw + (self ? release * 0.7 : 0), self ? 0.38 : 0.93, fade * (1 - tail * 0.55), release);
    return true;
  }
  const x = target.x, z = target.z, y = target.y, phase = release + tail;
  const stroke = (shape, side, front, up, w, len, angle, pitch, alpha = 1) => {
    brush(inkIndex[shape], x + r * (Math.cos(yaw) * side + Math.sin(yaw) * front), y + r * up,
      z + r * (Math.cos(yaw) * front - Math.sin(yaw) * side), r * w, r * len,
      yaw + angle, pitch, fade * alpha, phase);
  };
  const open = Math.sin(release * Math.PI / 2), crown = tier === 'high' ? 5 : tier === 'low' ? 3 : 4;
  switch (art.composition) {
    case 'furnace':
      for (let j = 0; j < crown; j++) {
        const a = j * 6.283 / crown + phase * 0.47;
        // This ultimate ignites its caster. The two leading tongues lean toward
        // their opponent, without placing an unconfirmed hit at the far end.
        const sheath = clamp(release * 1.48 - j * 0.09) * (1 - clamp(tail * (1.14 + 0.15 * j)));
        stroke('ember', Math.cos(a) * (0.24 + open * 0.27), Math.sin(a) * 0.20 + open * 0.32,
          0.34 + sheath * (0.42 + 0.06 * j), 0.68 + sheath * 0.44,
          0.38 + sheath * (1.4 + 0.21 * j), a + sheath * 0.55, 0.14 + j * 0.12, sheath);
      }
      break;
    case 'fork': {
      // A leader bends down, the return stroke then races *sideways* over
      // the ground. Leave a dark interval before the aftercurrent dissipates.
      const leader = 1 - clamp((release - 0.48) / 0.32);
      const fork = clamp((release - 0.22) / 0.38) * (1 - tail);
      stroke('fork', -0.24, -0.22, 0.97, 1.25, 2.35, -0.43, 0.3, leader);
      for (const s of [-1, 1]) stroke('fork', s * (0.22 + fork * 0.62), 0.23, 0.43,
        1.25 + fork * 0.72, 1.18 + fork * 1.25, s * 1.58, 1.18, fork);
      if (tier !== 'low' && release > 0.45) stroke('current', -0.1, 0.2 + tail * 0.38, 0.12,
        2.35, 0.67, 0.45, 1.55, (1 - tail) * 0.72);
      break;
    }
    case 'judgment': {
      const plunge = clamp(release / 0.60) ** 2.1;
      const split = Math.sqrt(clamp((release - 0.40) / 0.60));
      stroke('armor', 0, 0, 1.38 - 1.10 * plunge, 1.56 + 0.66 * plunge, 1.56,
        -0.22 + 0.22 * plunge, 0.14 + 0.97 * plunge, 1 - tail * 0.62);
      if (split > 0) for (let j = 0; j < crown; j++) {
        const a = 0.45 + j * 6.283 / crown;
        stroke('splinter', Math.cos(a) * split * 0.91, Math.sin(a) * split * 0.78,
          0.1 + Math.sin(split * Math.PI) * 0.28, 0.47 + j % 2 * 0.26,
          0.70 + j % 3 * 0.15, a + 0.25, 0.85 + split * 0.50, 1 - tail * 0.7);
      }
      break;
    }
    case 'canopy':
      for (const s of [-1, 1]) {
        stroke('leaf', s * open * 0.42, -0.14, 0.23 + open * 0.2,
          0.99, 1.3, s * (0.65 + release * 0.57), 0.67);
        if (tier !== 'low') stroke('leaf', s * open * 0.56, 0.24, 0.17, 0.66, 0.84,
          s * (1.08 + release * 0.5), 0.98, 0.90);
      }
      stroke('current', 0, 0, 0.18, 1.15, 0.56, 0, 1.43, 0.76);
      break;
    case 'scissors': case 'drawcut':
      stroke('edge', 0, 0, 0.65, 3.8, 3.0, phase * 1.4 - 0.8, 0.78);
      if (art.composition === 'scissors') {
        stroke('rift', -0.37, 0.1, 0.66, 2.15, 2.28, -0.92 + phase * 0.42, 0.42);
        stroke('rift', 0.4, -0.1, 0.7, 2.02, 2.09, 1.23 - phase * 0.53, 0.82);
      }
      break;
    case 'lance': case 'fault':
      stroke(art.family, 0, -0.8 + 1.2 * open, 0.85, art.composition === 'fault' ? 3.1 : 1.5,
        art.composition === 'fault' ? 2.95 : 4.3, art.composition === 'fault' ? -0.55 : 0, 0.70);
      break;
    case 'breaker': case 'rewind': case 'arpeggio':
      for (let j = 0; j < crown - 1; j++) stroke(art.family, (j - 1) * 0.5, j * 0.35,
        0.6 + Math.sin(open * 2.4 + j * 0.8) * 0.35, 2.2, 2.9,
        art.composition === 'rewind' ? j * 1.57 - phase : (j - 1) * 0.48, 0.36 + j * 0.1);
      break;
    case 'thicket': case 'caldera': case 'mantle': case 'fang': case 'fletching':
      for (let j = 0; j < crown; j++) {
        const a = j * 6.283 / crown;
        const fan = art.composition === 'fletching' || art.composition === 'fang';
        stroke(art.family, fan ? (j - (crown - 1) / 2) * 0.52 : Math.cos(a) * open,
          fan ? open * 0.6 : Math.sin(a) * open, 0.8 + 0.35 * Math.sin(a + phase),
          1.2, 1.75 + open, fan ? (j - (crown - 1) / 2) * 0.28 : a,
          art.composition === 'mantle' ? 1.0 : fan ? 1.2 : 0.22);
      }
      break;
  }
  return true;
}
