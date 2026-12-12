// Presentation amplitudes only. Both live and saved frames supply the same
// action phases, health, status effects and alive state.
const gesture = {
  tank:     { wind: -0.12, drive: 0.24, twist: 0.18, step: 0.51, lift: 0.02 },
  fighter:  { wind: -0.19, drive: 0.28, twist: 0.67, step: 0.56, lift: 0.08 },
  assassin: { wind: 0.26, drive: 0.42, twist: 0.46, step: 0.82, lift: 0.02 },
  marksman: { wind: 0.10, drive: -0.23, twist: 0.20, step: -0.29, lift: 0.03 },
  mage:     { wind: -0.16, drive: 0.21, twist: 0.39, step: 0.15, lift: 0.18 },
  support:  { wind: -0.08, drive: 0.12, twist: 0.33, step: 0.06, lift: 0.13 },
};
const unit = n => Math.max(0, Math.min(1, n));
const smooth = k => k * k * (3 - 2 * k);

export function sampleHeroActionPose(memory, h, fx, impact, ts, now, reduced) {
  const visible = !h.fogHidden;
  const contiguous = visible && memory.visible && Number.isFinite(ts) &&
    ts >= memory.ts && ts - memory.ts < 2.5;
  const shield = h.statusEffects?.find(e => e.id === 'shield')?.amount ?? 0;
  if (!contiguous) {
    memory.hurtAt = memory.fellAt = -Infinity;
    memory.strength = 0;
  } else {
    if (memory.alive && !h.alive) memory.fellAt = now;
    const loss = memory.hp - h.hpRatio;
    // Expiring shield alone is not a hit. A real HP loss or an impact with
    // measurable shield absorption is required for a physical reaction.
    if (h.alive && (loss > 0.0001 || (impact && shield < memory.shield))) {
      memory.hurtAt = now;
      memory.strength = Math.min(1, 0.42 + Math.max(0, loss) * 2.8);
      const dx = (impact?.world?.x ?? h.world.x) - h.world.x;
      const dz = (impact?.world?.z ?? h.world.z) - h.world.z;
      memory.hitSide = Math.sign(dx * Math.cos(h.facing ?? 0) - dz * Math.sin(h.facing ?? 0)) || 1;
    }
  }
  memory.ts = ts;
  memory.visible = visible;
  memory.alive = h.alive;
  memory.hp = h.hpRatio;
  memory.shield = shield;
  const p = unit(fx?.phaseProgress ?? 0);
  const motion = visible && h.alive && !reduced;
  const wind = motion && fx?.phase === 'cast' ? smooth(p) : 0;
  const attack = motion && fx?.phase === 'travel' ? Math.sin(Math.PI * Math.sqrt(p)) : 0;
  const follow = motion && fx?.phase === 'impact' ? (1 - p) * 0.13 : 0;
  const release = attack + follow, g = gesture[h.combatClass] ?? gesture.fighter;
  const hit = h.alive ? (1 - smooth(unit((now - memory.hurtAt) / 0.28))) * memory.strength : 0;
  const fall = h.alive ? 0 : reduced ? 1 : smooth(unit((now - memory.fellAt) / 0.49));
  const impulse = motion ? hit : 0;
  memory.wind = wind;
  memory.release = release;
  memory.hit = hit;
  memory.fall = fall;
  memory.pitch = wind * g.wind + release * g.drive - impulse * 0.28 - fall * Math.PI / 2;
  memory.yaw = (wind * 0.65 - release) * g.twist;
  memory.roll = -(memory.hitSide ?? 1) * impulse * 0.19;
  memory.forward = (release - wind * 0.36) * g.step - impulse * 0.23;
  memory.lift = wind * g.lift;
  return memory;
}
