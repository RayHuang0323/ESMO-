#!/usr/bin/env node
// ============================================================================
//  tools/mfr/check_hero_revive_v29.mjs — heroRevive "v1" unit checks on moba-sim.v29 (MFR contract §3.1). Ported from the TDR v28 checks
//  (tools/tdr/check_hero_revive_v28.mjs @ 57994c3d) with the ruleset moved to balanceTool.v29 (= v20 + heroRevive v1, no v21–v27 tactics),
//  arm D = balanceTool.v20 (production base, layer off), plus the MFR fix:
//   R1 layer on: a hero death writes deathAt = t (in _resolveKill)
//   R2 natural respawn clears deathAt
//   R3 layer off (balanceTool.v20): no hero ever gets a deathAt key; the engine has no _reviveV29 key
//   R4 revive fires inside the window when the caster is in range (shengguang:R, window 6 s)
//   R5 out of range ⇒ no revive (rule.range = 10)
//   R6 outside the window ⇒ no revive (death older than reviveWindow)
//   R7 shiguang:E window edge: 2 s inside fires, beyond 2 s does not
//   R8 several allies dead at once ⇒ the most recent death is revived, ties by id (deterministic)
//   R9 a rule without range ⇒ never cast (configuration error is not "cast anywhere")
//   R10 the revive emits the skill fx (ability hero:<slot>, skillId)
//   R11 (MFR fix) two revive casters on the same side, one dead ally, same tick ⇒ exactly one revive (no second cast on an already-revived ally)
//   R12 (report, unchanged v20 behaviour; contract §3.4 proposal only) the revived hero's cooldowns are reset (heroSkillReadyAt = {})
//   R13 production ruleset unchanged: balanceTool.v20 / career.v20 objects carry no heroRevive layer
// ============================================================================
import { reviveUnitEngine, DT } from "./mfr_measure.mjs";
const TM = { DT };

const results = [];
const ck = (name, ok, info = "") => { results.push(ok); console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : "  " + String(info).slice(0, 500)}`); };
const SEED = 611011;
async function fresh(arm = "B", seats) {
  const e = await reviveUnitEngine(arm === "B" ? "balanceTool.v29" : "balanceTool.v20", SEED, seats);
  for (let i = 0; i < 4; i++) e.tick(TM.DT);   // past t = 0 (spawn bookkeeping)
  return e;
}
const P = (e, id) => e.players.find((p) => p.id === id);
const slotOf = (e, seat, mech = "revive-target") => Object.entries(e.heroSkills?.[seat] ?? {}).find(([, r]) => r.mechanic === mech)?.[0] ?? null;
/** Make the caster's revive slot castable now (unlock + ready) and nothing else castable (other slots on cooldown). */
function arm(e, seat) {
  const c = P(e, seat), slot = slotOf(e, seat);
  for (const s of Object.keys(e.heroSkills[seat])) c.heroSkillReadyAt[s] = s === slot ? 0 : 1e9;
  if (c.heroSkillLevels) c.heroSkillLevels[slot] = Math.max(1, c.heroSkillLevels[slot] ?? 0);
  return { c, slot, rule: e.heroSkills[seat][slot] };
}
const killer = (e, side) => e.players.find((q) => q.side !== side && !q.dead);
function placeNear(c, target, d) { c.pos.x = target.pos.x + d; c.pos.y = target.pos.y; }
function stepUntil(e, cond, maxTicks) { for (let i = 0; i < maxTicks; i++) { e.tick(TM.DT); if (cond()) return true; } return false; }

// R1 / R2
{
  const e = await fresh();
  const v = P(e, "b1");
  e._resolveKill(killer(e, "blue"), v);
  ck("R1 death writes deathAt = t", v.dead && v.deathAt === e.t, JSON.stringify({ dead: v.dead, deathAt: v.deathAt, t: e.t }));
  for (const s of Object.keys(e.heroSkills.b5 ?? {})) P(e, "b5").heroSkillReadyAt[s] = 1e9;   // no revive interference
  for (const s of Object.keys(e.heroSkills.r5 ?? {})) P(e, "r5").heroSkillReadyAt[s] = 1e9;
  const back = stepUntil(e, () => !v.dead, 400);
  ck("R2 natural respawn clears deathAt", back && v.deathAt === null, JSON.stringify({ back, deathAt: v.deathAt }));
}
// R3
{
  for (const armId of ["D"]) {
    const e = await fresh(armId);
    e._resolveKill(killer(e, "blue"), P(e, "b1"));
    for (let i = 0; i < 10; i++) e.tick(TM.DT);
    ck(`R3 heroRevive off (arm ${armId}) ⇒ no hero has a deathAt key`, e.players.every((p) => !Object.prototype.hasOwnProperty.call(p, "deathAt")) && !("_reviveV29" in e));
  }
}
// R4 / R5 / R6 (shengguang:R on b5)
{
  const e = await fresh();
  const { c, slot, rule } = arm(e, "b5");
  ck("R0 setup: b5 has a revive-target slot with range and window", !!slot && Number.isFinite(rule.range) && Number.isFinite(rule.reviveWindow), JSON.stringify({ slot, rule }));
  const v = P(e, "b1");
  placeNear(c, v, rule.range - 2);
  e._resolveKill(killer(e, "blue"), v);
  const fx0 = e.fx.length;
  const revived = stepUntil(e, () => !v.dead, 2);
  ck("R4 in range, inside the window ⇒ revived", revived && v.hp > 0 && v.deathAt === null, JSON.stringify({ revived, hp: v.hp }));
  const fx = e.fx.slice(fx0).concat(e.fx).find((f) => f.ability === `hero:${slot}` && f.targetId === v.id);
  ck("R10 revive emits the skill fx (ability hero:<slot>, skillId, targetId)", !!fx && !!fx.skillId, JSON.stringify(fx ?? null));
}
{
  const e = await fresh();
  const { c, rule } = arm(e, "b5");
  const v = P(e, "b1");
  placeNear(c, v, rule.range + 3);
  e._resolveKill(killer(e, "blue"), v);
  const x = { x: c.pos.x, y: c.pos.y };
  let revived = false;
  for (let i = 0; i < 2; i++) { c.pos.x = x.x; c.pos.y = x.y; e.tick(TM.DT); if (!v.dead) revived = true; }
  ck("R5 out of range ⇒ not revived", !revived);
}
{
  const e = await fresh();
  const { c, rule } = arm(e, "b5");
  const v = P(e, "b1");
  e._resolveKill(killer(e, "blue"), v);
  for (const s of Object.keys(e.heroSkills.b5)) c.heroSkillReadyAt[s] = 1e9;
  for (let i = 0; i < Math.ceil((rule.reviveWindow + 1) / TM.DT); i++) e.tick(TM.DT);
  if (v.dead) { arm(e, "b5"); placeNear(c, v, 2); e.tick(TM.DT); }
  ck("R6 outside the window ⇒ not revived", v.dead || v.respawn <= 0 && v.hp === v.maxHp, JSON.stringify({ dead: v.dead, hp: v.hp }));
}
// R7 shiguang:E (r5) window 2 s
{
  const e = await fresh();
  const { c, slot, rule } = arm(e, "r5");
  for (const s of Object.keys(e.heroSkills.r5)) c.heroSkillReadyAt[s] = 1e9;
  const v = P(e, "r1");
  placeNear(c, v, 2);
  e._resolveKill(killer(e, "red"), v);
  for (let i = 0; i < 3; i++) e.tick(TM.DT);   // 1.5 s after death
  arm(e, "r5"); placeNear(c, v, 2); e.tick(TM.DT);   // cast at 2.0 s ⇒ inside (≤ reviveWindow)
  const inside = !v.dead;
  const e2 = await fresh();
  const a2 = arm(e2, "r5");
  for (const s of Object.keys(e2.heroSkills.r5)) a2.c.heroSkillReadyAt[s] = 1e9;
  const v2 = P(e2, "r1");
  e2._resolveKill(killer(e2, "red"), v2);
  for (let i = 0; i < 5; i++) e2.tick(TM.DT);   // 2.5 s
  arm(e2, "r5"); placeNear(a2.c, v2, 2); e2.tick(TM.DT);   // 3.0 s ⇒ outside
  ck(`R7 ${slot} window ${rule.reviveWindow}s: 2.0 s inside fires, 3.0 s does not`, inside && v2.dead, JSON.stringify({ inside, outsideDead: v2.dead }));
}
// R8 ordering
{
  const e = await fresh();
  const { c } = arm(e, "b5");
  for (const s of Object.keys(e.heroSkills.b5)) c.heroSkillReadyAt[s] = 1e9;
  const a = P(e, "b1"), b = P(e, "b3"), d = P(e, "b4");
  for (const q of [a, b, d]) { q.pos.x = c.pos.x + 1; q.pos.y = c.pos.y + 1; }
  e._resolveKill(killer(e, "blue"), a);
  e.tick(TM.DT);
  e._resolveKill(killer(e, "blue"), d); e._resolveKill(killer(e, "blue"), b);   // b3 and b4 die at the same t (later than b1)
  arm(e, "b5"); e.tick(TM.DT);
  const alive = [a, b, d].filter((q) => !q.dead).map((q) => q.id);
  ck("R8 simultaneous deaths ⇒ most recent first, tie broken by id (b3 before b4)", alive.length === 1 && alive[0] === "b3", JSON.stringify(alive));
}
// R9 missing range
{
  const e = await fresh();
  const { c, slot } = arm(e, "b5");
  const rule = { ...e.heroSkills.b5[slot] }; delete rule.range; e.heroSkills.b5[slot] = rule;
  const v = P(e, "b1"); placeNear(c, v, 1);
  e._resolveKill(killer(e, "blue"), v);
  e.tick(TM.DT); e.tick(TM.DT);
  ck("R9 rule without range ⇒ never cast", v.dead);
}
// R11 same-tick guard (MFR fix): b4 = shiguang (E), b5 = shengguang (R), both ready, one dead ally in range of both
{
  const e = await fresh("B", { b4: "shiguang", b5: "shengguang" });
  const A = arm(e, "b4"), B = arm(e, "b5");
  const v = P(e, "b1");
  placeNear(A.c, v, 1); placeNear(B.c, v, -1);
  e._resolveKill(killer(e, "blue"), v);
  const fx0 = e.fx.length, t0 = e.t;
  e.tick(TM.DT);
  const casts = e.fx.slice(fx0).filter((f) => f.targetId === v.id && (f.ability === `hero:${A.slot}` || f.ability === `hero:${B.slot}`) && (f.sourceId === "b4" || f.sourceId === "b5"));
  ck("R11 two revive casters, one dead ally, same tick ⇒ exactly one revive", !v.dead && casts.length === 1, JSON.stringify({ dead: v.dead, casts: casts.map((f) => f.sourceId + ":" + f.ability), t0 }));
}
// R11b negative control: the same scenario on a temporary mutant engine with ONLY the MFR same-tick guard removed ⇒ 2 casts.
//  (balanceTool.v20 cannot serve as the control: without deathAt the revive never fires at all.) The mutant file is always deleted.
{
  const fs = await import("node:fs"), path = await import("node:path"), url = await import("node:url");
  const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "../..");
  const GUARD = "if (this._reviveV29 && rule.mechanic === 'revive-target' && !foe?.dead) continue;";
  const src = fs.readFileSync(path.join(ROOT, "src/LogicEngine.js"), "utf8");
  const mut = path.join(ROOT, "src/__mfr_negctl_revive_LogicEngine.js");
  let casts = null, guardFound = src.split(GUARD).length === 2;
  try {
    if (guardFound) {
      fs.writeFileSync(mut, src.replace(GUARD, "/* MFR negative control: guard removed */"));
      const { LogicEngine: Mutant } = await import(url.pathToFileURL(mut).href);
      const { assembleMatch } = await import("../../src/battle/moba/matchAssembler.js");
      const { buildMatchAssemblerDeps } = await import("../../src/battle/moba/matchAssemblerDeps.js");
      const { reviveUnitBuild } = await import("./mfr_measure.mjs");
      const { setup } = await reviveUnitBuild("balanceTool.v29", SEED, { b4: "shiguang", b5: "shengguang" });
      const r = assembleMatch(JSON.parse(JSON.stringify(setup)), buildMatchAssemblerDeps({ LogicEngine: Mutant }));
      const e = r.engine;
      for (let i = 0; i < 4; i++) e.tick(TM.DT);
      const A = arm(e, "b4"), B = arm(e, "b5");
      const v = P(e, "b1");
      placeNear(A.c, v, 1); placeNear(B.c, v, -1);
      e._resolveKill(killer(e, "blue"), v);
      const fx0 = e.fx.length;
      e.tick(TM.DT);
      casts = e.fx.slice(fx0).filter((f) => f.targetId === v.id && (f.sourceId === "b4" || f.sourceId === "b5") && (f.ability === `hero:${A.slot}` || f.ability === `hero:${B.slot}`)).length;
    }
  } finally { fs.rmSync(mut, { force: true }); }
  console.log(`   R11b mutant (guard removed): revive casts on the same ally in one tick = ${casts}`);
  ck("R11b negative control: with only the guard removed the same tick produces 2 casts on one ally (mutant deleted afterwards)", guardFound && casts === 2 && !fs.existsSync(mut), JSON.stringify({ guardFound, casts }));
}
// R12 report: cooldown reset of the revived hero (v20 behaviour, not changed by v29)
{
  const e = await fresh();
  const { c } = arm(e, "b5");
  const v = P(e, "b1");
  placeNear(c, v, 2);
  for (const s of Object.keys(v.heroSkillReadyAt ?? {})) v.heroSkillReadyAt[s] = e.t + 500;
  if (!v.heroSkillReadyAt || !Object.keys(v.heroSkillReadyAt).length) v.heroSkillReadyAt = { Q: e.t + 500, R: e.t + 500 };
  e._resolveKill(killer(e, "blue"), v);
  stepUntil(e, () => !v.dead, 2);
  const left = Object.values(v.heroSkillReadyAt ?? {}).filter((x) => x > e.t).length;
  ck("R12 (report) revived hero's cooldowns are reset — unchanged v20 behaviour; a change needs Owner approval (contract §3.4)", !v.dead && left === 0, JSON.stringify({ dead: v.dead, readyAt: v.heroSkillReadyAt }));
}
// R13 production rulesets carry no heroRevive layer
{
  const RS = await import("../../src/platform/contracts/matchRuleset.js");
  const ok = ["career.v20", "balanceTool.v20", "career.v27", "balanceTool.v27", "career.v29p", "balanceTool.v29p"].every((id) => !("heroRevive" in RS.MATCH_RULESETS[id].layers))
    && ["career.v29", "balanceTool.v29"].every((id) => RS.MATCH_RULESETS[id].layers.heroRevive === "v1");
  ck("R13 only career.v29／balanceTool.v29 carry heroRevive v1; v20／v27／v29p do not", ok);
}
const pass = results.filter(Boolean).length;
console.log(`\ncheck_hero_revive_v29: ${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exitCode = pass === results.length ? 0 : 1;
