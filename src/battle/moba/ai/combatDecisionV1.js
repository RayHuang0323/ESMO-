// ============================================================================
//  CombatDecision v1 — shared combat-decision interfaces for the MOBA engine (moba-sim.v35 candidate).
//  Pre-registration: review/core-tactical-ai-v35/01_事前登記_戰鬥決策共用接口v1.md (TD-102).
//
//  Five shared interfaces, hero-agnostic (hero-specific skill AI and special mechanics belong to the Codex lane):
//    threatOf         how dangerous / valuable an enemy hero is right now
//    pickEnemyTarget  which enemy a damage / control skill should go to (replaces "nearest")
//    (control chaining)  inside pickEnemyTarget: a delayed damage skill goes to a target whose control outlasts the travel (control → damage);
//                     a control skill avoids a control-immune target. Dev seeds showed that holding / diverting control away from an already
//                     controlled target lost games, so v1 does not do that.
//    buffWindow       buff / shield timing: is now a moment where this self / team buff does something
//    pickAlly         ally protection / empower: which ally needs it (null ⇒ nobody, hold the skill)
//    teamFocus        teamfight decision: the side's focus target this tick (cached per side per tick)
//    engageBias       teamfight decision: engage-score shift from the local strength ratio (hp × power), not head count alone
//
//  Contract: pure decisions. No rng, no writes to hp / damage / cooldowns / positions; the only write is the per-tick focus cache and
//  diagnostic counters inside the engine's own `_combatDecisionV1` object (exists only when the layer is on). Ties break by id.
//  Distances use the engine's own `dist` (passed in) so the math kernel stays the engine's.
// ============================================================================

export const COMBAT_DECISION_VERSION = "CombatDecision.v1";
export const COMBAT_DECISION_MODES = Object.freeze(["off", "v1", "v1.blue", "v1.red"]);

/** Tunables (one table; a change is a new version). */
export const CD_V1 = Object.freeze({
  threatRadius: 9,           // an ally with an enemy hero this close is "threatened" (if also hurt recently or low)
  hurtRecentSec: 1.5,        // "hurt recently" window (engine's lastDamagedAt)
  lowHp: 0.6,                // below this hp ratio an ally with an enemy nearby counts as threatened even without a recent hit
  engageRadius: 10,          // offensive buff: an enemy hero within this distance of the caster
  stealthRadius: 12,         // stealth: an enemy hero within this distance
  focusEngageRadius: 10,     // teamFocus: an enemy counts as engaged when at least `focusMinAllies` allies are this close
  focusMinAllies: 2,
  w: Object.freeze({ kill: 1.2, lowHp: 0.9, carry: 0.25, threat: 0.35, decision: 0.6, focus: 0.45, immune: -0.6, controlled: 0.3, dist: 0.02,
    //  Delayed skills (travel / delay > 0) resolve at the cast-time position: a fleeing target dodges, a held target cannot (dev seeds 3471001–100:
    //  "target only" lost 48.0% with low-hp-first picking retreating targets). Hit likelihood therefore enters the score for delayed skills.
    flee: -0.9, locked: 0.6, distDelay: 0.04 }),
  engage: 0.35,              // engageBias range: ±engage (the engine's existing engage score already counts heads at 0.42 each)
});

const CARRY = new Set(["adc", "mid"]);
const SELF_SHIELD = new Set(["self-shield", "self-guard"]);
const TEAM_SHIELD = new Set(["team-shield", "team-guard"]);
const OFFENSIVE_BUFF = new Set(["team-buff", "team-haste", "self-buff", "empowered-strike"]);
const PROTECT_ALLY = new Set(["targeted-ally-shield", "targeted-ally-guard"]);
const EMPOWER_ALLY = new Set(["targeted-empower", "targeted-cdr"]);

/** Does this rule apply hard control (stun / knockup / root / silence / taunt)? Read from the rule's own fields only. */
export function appliesControl(rule) {
  return !!rule && (rule.control != null || rule.controlDuration > 0 || rule.rootDuration > 0 || rule.silenceDuration > 0 || rule.tauntDuration > 0);
}
/** Remaining hard control on q at time t (the longest of stun-like control, root, silence, taunt). */
export function controlRemain(q, t) {
  return Math.max(0, (q.heroSkillControlUntil ?? 0) - t, (q.heroSkillRootUntil ?? 0) - t, (q.heroSkillSilenceUntil ?? 0) - t, (q.heroSkillTauntUntil ?? 0) - t);
}
/** Resolution delay of a skill (projectile travel / area delay); 0 ⇒ resolves on cast. */
export function resolveDelay(rule) {
  const d = Number(rule?.travel ?? rule?.delay ?? 0);
  return d > 0 ? d : 0;
}
/** Estimated damage of one cast of `rule` by p (rule fields only; 0 when the rule has none). */
export function estimatedHit(p, rule) {
  const d = (Number(rule?.damage) || 0) + (Number(p?.power) || 0) * (Number(rule?.powerRatio) || 0);
  return d > 0 ? d : 0;
}

/** threatOf: 0..~2 — carries and strong, healthy enemies first; an enemy locked in control cannot fight back right now. */
export function threatOf(q, ctx) {
  const hpR = q.maxHp > 0 ? q.hp / q.maxHp : 0;
  const rel = ctx.refPower > 0 ? Math.min(2, Math.max(0, (Number(q.power) || 0) / ctx.refPower)) : 1;
  return (CARRY.has(q.role) ? 0.5 : 0) + 0.5 * rel * hpR + (controlRemain(q, ctx.t) > 0 ? -0.2 : 0);
}

/**
 * pickEnemyTarget — candidates: [{ q, d }] already filtered by the engine (alive, enemy, not stealthed, within range).
 * Returns { foe, d } (foe null only when there is no candidate). Never holds a cast.
 */
export function pickEnemyTarget(p, rule, candidates, ctx) {
  if (!candidates.length) return { foe: null, d: Infinity };
  const W = CD_V1.w, hit = estimatedHit(p, rule), delay = resolveDelay(rule), X = ctx.ablate ?? null;   // X: DEV-seed ablation only (never set in a match)
  const focusId = X?.focus ? null : ctx.focusId ?? null;
  let best = null, bestS = -Infinity, bestD = Infinity;
  for (const { q, d } of candidates) {
    const hpR = q.maxHp > 0 ? q.hp / q.maxHp : 0;
    let s = X?.value ? -d * W.dist : (hit > 0 && hit >= q.hp ? W.kill : 0) + (1 - hpR) * W.lowHp + (CARRY.has(q.role) ? W.carry : 0)
      + threatOf(q, ctx) * W.threat - d * W.dist;
    if (!X?.focus && p.decisionTargetId != null && q.id === p.decisionTargetId) s += W.decision;
    if (focusId != null && q.id === focusId) s += W.focus;
    if (appliesControl(rule) && ctx.controlImmune(q)) s += W.immune;
    if (delay > 0) {
      const held = controlRemain(q, ctx.t) >= delay;
      if (held) s += W.locked;
      else if (q.retreating) s += W.flee;
      s -= d * W.distDelay;
    }
    if (s > bestS || (s === bestS && (d < bestD || (d === bestD && q.id < best.id)))) { best = q; bestS = s; bestD = d; }
  }
  return { foe: best, d: bestD };
}

/** threatened: an enemy hero is close AND the ally was hit recently or is low. */
export function threatened(q, ctx) {
  if (q.dead) return false;
  const near = ctx.foesNear(q, CD_V1.threatRadius) > 0;
  if (!near) return false;
  const hpR = q.maxHp > 0 ? q.hp / q.maxHp : 0;
  return hpR < CD_V1.lowHp || (q.lastDamagedAt != null && ctx.t - q.lastDamagedAt <= CD_V1.hurtRecentSec);
}

/**
 * buffWindow — timing for self / team buffs and shields (non-R slots; R keeps v19's ultHold).
 * Returns true (cast now), false (hold), or null (this mechanic is not governed by the interface).
 */
export function buffWindow(p, rule, ctx) {
  const m = rule?.mechanic;
  if (SELF_SHIELD.has(m)) return threatened(p, ctx);
  if (TEAM_SHIELD.has(m)) return ctx.allies(p, Number(rule.radius) || 0).some((q) => threatened(q, ctx));
  if (OFFENSIVE_BUFF.has(m)) return ctx.foesNear(p, CD_V1.engageRadius) > 0;
  if (m === "stealth") return ctx.foesNear(p, CD_V1.stealthRadius) > 0;
  return null;
}

/**
 * pickAlly — protection (shield / guard): the most endangered threatened ally in range; empower / cdr: a carry-first ally in combat.
 * candidates: [{ q, d }] allies within range (the engine's own range rule). Returns { ally, d } or null (nobody needs it ⇒ hold).
 * Returns undefined when the mechanic is not governed by the interface.
 */
export function pickAlly(p, rule, candidates, ctx) {
  const m = rule?.mechanic;
  if (PROTECT_ALLY.has(m)) {
    let best = null, bestS = -Infinity, bestD = Infinity;
    for (const { q, d } of candidates) {
      if (!threatened(q, ctx)) continue;
      const hpR = q.maxHp > 0 ? q.hp / q.maxHp : 0;
      const s = (1 - hpR) + 0.35 * ctx.foesNear(q, CD_V1.threatRadius);
      if (s > bestS || (s === bestS && (d < bestD || (d === bestD && q.id < best.id)))) { best = q; bestS = s; bestD = d; }
    }
    return best ? { ally: best, d: bestD } : null;
  }
  if (EMPOWER_ALLY.has(m)) {
    let best = null, bestS = -Infinity, bestD = Infinity;
    for (const { q, d } of candidates) {
      if (q === p || q.dead || ctx.foesNear(q, CD_V1.engageRadius) === 0) continue;
      const s = (CARRY.has(q.role) ? 1 : 0) + (ctx.refPower > 0 ? (Number(q.power) || 0) / ctx.refPower : 0) * 0.5;
      if (s > bestS || (s === bestS && (d < bestD || (d === bestD && q.id < best.id)))) { best = q; bestS = s; bestD = d; }
    }
    return best ? { ally: best, d: bestD } : null;
  }
  return undefined;
}

/**
 * teamFocus — the side's focus target: among enemies engaged by ≥ focusMinAllies allies, the one that should fall first
 * (low hp, carry, currently controlled). players: the engine's player list. Returns an id or null.
 */
export function teamFocus(side, players, ctx) {
  let best = null, bestS = -Infinity;
  for (const q of players) {
    if (q.dead || q.side === side || ctx.stealthed(q)) continue;
    let allies = 0;
    for (const a of players) if (!a.dead && a.side === side && ctx.dist(a.pos, q.pos) <= CD_V1.focusEngageRadius) allies++;
    if (allies < CD_V1.focusMinAllies) continue;
    const hpR = q.maxHp > 0 ? q.hp / q.maxHp : 0;
    const s = (1 - hpR) + (CARRY.has(q.role) ? CD_V1.w.carry : 0) + (controlRemain(q, ctx.t) > 0 ? CD_V1.w.controlled : 0) + 0.05 * allies;
    if (s > bestS || (s === bestS && q.id < best.id)) { best = q; bestS = s; }
  }
  return best ? best.id : null;
}

/**
 * engageBias — the movement AI's engage score gets ±CD_V1.engage from the local strength ratio of the two groups it already counts
 * (allies / foes within the engine's combat radius). Strength = hp × power (a full-hp carry weighs more than a dying tank).
 * Pure: reads hp / power only. Returns 0 when either group is empty (nothing to compare).
 */
export function engageBias(allies, foes) {
  if (!allies.length || !foes.length) return 0;
  const str = (arr) => arr.reduce((a, q) => a + Math.max(0, Number(q.hp) || 0) * Math.max(0, Number(q.power) || 0), 0);
  const A = str(allies), F = str(foes);
  return A + F > 0 ? CD_V1.engage * (2 * A / (A + F) - 1) : 0;
}

/** The per-side on/off of a mode. */
export function sidesOf(mode) {
  if (mode === "v1") return { blue: true, red: true };
  if (mode === "v1.blue") return { blue: true, red: false };
  if (mode === "v1.red") return { blue: false, red: true };
  return { blue: false, red: false };
}
