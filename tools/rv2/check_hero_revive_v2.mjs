#!/usr/bin/env node
// ============================================================================
//  tools/rv2/check_hero_revive_v2.mjs — heroRevive "v2" (moba-sim.v30, balanceTool.v30 / career.v30) unit checks.
//  MOBA Product Release & Hero Lifecycle Recovery, Phase 2 (2026-12-06). Owner decisions:
//    · the revived hero's cooldowns are NOT reset;
//    · negative statuses from the previous life (control, silence, root, slow, DoT …) are cleared at the revive;
//    · effects applied after the revive are NOT cleared;
//    · deathAt, range, window, same-tick dedup, skill values, natural respawn and every other hero: unchanged.
//
//  Per revive hero (shengguang:R on b5 reviving b1; shiguang:E on r5 reviving r1):
//   H1 lifecycle   death writes deathAt; revive ⇒ alive, hp = ratio × maxHp, deathAt null, RETURN state; skill fx (ability, skillId, target)
//   H2 cooldowns   every cooldown the target had running before death still runs after the revive, value unchanged
//   H3 debuffs     all previous-life negative statuses are over at the revive tick; source / kind / amp fields neutral; item debuffs neutral;
//                  passive DoTs and root-dot DoTs aimed at him are gone; CombatState (_statusEffectsOf) lists no negative status
//   H4 no residue  over the next ticks he takes no damage from the previous-life DoTs (all enemies far away) and nobody gets kill credit through
//                  igniteBy / hitBy from before the death
//   H5 after       a debuff applied right after the revive stays on for its whole duration (the clear happens only at the revive)
//   H6 others      an ally of the target who was NOT revived keeps his debuffs; a positional zone (area-dot pending entry) stays scheduled
//   H7 repeat      kill again ⇒ revived again ⇒ cleared again, cooldowns still kept (two lives, two clears)
//  Shared rules:
//   S1 same-tick dedup: two revive casters (b4 shiguang, b5 shengguang), one dead ally ⇒ exactly one revive
//   S2 out of range ⇒ no revive; S3 shiguang:E window 2 s: 2.0 s inside fires, 3.0 s does not
//   S4 natural respawn on v30 is unchanged: clears deathAt, does NOT clear statuses (respawn path untouched)
//   S5 contrast v1 (balanceTool.v29): same scenario ⇒ cooldowns reset ({}), debuffs left in place — v29 behaviour unchanged
//   S6 layer off (balanceTool.v20): no deathAt key, no _reviveV29 / _reviveV30 key; v29 engine has no _reviveV30 key
//   S7 rulesets / flag: only career.v30 / balanceTool.v30 carry heroRevive "v2"; v29 still "v1"; v20/v27/v29p none; mobaHeroReviveV30 is a boolean (release state = release contract R1);
//      resolution: V30 ⇒ career.v30, V29+V30 ⇒ career.v30, V21+V30 ⇒ career.v21; career.v30 lists mobaHeroReviveV30
//   S8 assembler: an engine that declares heroRevive v1 but not v2 ⇒ refused with deps.LogicEngine.SUPPORTS_HERO_REVIVE_V2
// ============================================================================
import { reviveUnitEngine, reviveUnitBuild, DT } from "../mfr/mfr_measure.mjs";

const results = [];
const ck = (name, ok, info = "") => { results.push(ok); console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : "  " + String(info).slice(0, 600)}`); };
const J = (o) => JSON.stringify(o);
const SEED = 611031;
const P = (e, id) => e.players.find((p) => p.id === id);
const slotOf = (e, seat) => Object.entries(e.heroSkills?.[seat] ?? {}).find(([, r]) => r.mechanic === "revive-target")?.[0] ?? null;
async function fresh(rs = "balanceTool.v30", seats) {
  const e = await reviveUnitEngine(rs, SEED, seats);
  for (let i = 0; i < 4; i++) e.tick(DT);
  return e;
}
/** Caster's revive slot castable now, everything else of his on cooldown. */
function arm(e, seat) {
  const c = P(e, seat), slot = slotOf(e, seat);
  for (const s of Object.keys(e.heroSkills[seat])) c.heroSkillReadyAt[s] = s === slot ? 0 : 1e9;
  if (c.heroSkillLevels) c.heroSkillLevels[slot] = Math.max(1, c.heroSkillLevels[slot] ?? 0);
  return { c, slot, rule: e.heroSkills[seat][slot] };
}
const enemies = (e, side) => e.players.filter((q) => q.side !== side);
const killer = (e, side) => enemies(e, side).find((q) => !q.dead);
/** Put every enemy far away and freeze them (no new effects from them during the observation). */
function sendEnemiesAway(e, side) {
  for (const q of enemies(e, side)) { q.pos.x = side === "blue" ? 9999 : -9999; q.pos.y = 9999; for (const s of Object.keys(e.heroSkills[q.id] ?? {})) q.heroSkillReadyAt[s] = 1e9; }
}
const NEG_UNTIL = ["heroSkillControlUntil", "heroSkillTauntUntil", "heroSkillRootUntil", "heroSkillSilenceUntil", "heroSkillSlowUntil", "heroSkillMarkUntil", "redSlowUntil", "igniteUntil", "healCutUntil"];
const NEG_SE = new Set(["slow", "ignite", "hero-slow", "mark", "stun", "knockup", "pull", "airborne", "silence", "root", "taunt", "dot", "suppress", "fear", "charm", "sleep"]);
/** Load the previous-life negative statuses onto v (source = enemy `src`), at time t, lasting `d` seconds. */
function loadDebuffs(e, v, src, d = 60) {
  const t = e.t;
  Object.assign(v, {
    heroSkillControlUntil: t + d, heroSkillControlKind: "stun",
    heroSkillTauntUntil: t + d, heroSkillTauntSourceId: src.id,
    heroSkillRootUntil: t + d,
    heroSkillSilenceUntil: t + d, heroSkillSilenceSourceId: src.id,
    heroSkillSlowUntil: t + d, heroSkillSlowFactor: 0.4,
    heroSkillMarkUntil: t + d, heroSkillMarkAmp: 0.2, heroSkillMarkSourceId: src.id,
    redSlowUntil: t + d, igniteUntil: t + d, igniteBy: src, healCutUntil: t + d,
  });
  const s = e.itemsOn ? e.items?.stateOf(v.id) : null;
  if (s) { s.grievous = { cut: 0.4, until: t + d }; s.slow = { k: 0.3, until: t + d }; }
  e._passiveDots.push({ src, target: v, dps: 50, until: t + d });
  const rule = Object.values(e.heroSkills[src.id] ?? {})[0] ?? { damage: 10, powerRatio: 0, tickInterval: 1 };
  e.heroSkillPending.push({ kind: "root-dot", p: src, target: v, rule: { ...rule, damage: 40, powerRatio: 0, tickInterval: 1 }, at: t + 1, until: t + d, castAt: t });
  return { itemState: !!s };
}
function negState(e, v) {
  const t = e.t, s = e.itemsOn ? e.items?.stateOf(v.id) : null;
  return {
    active: NEG_UNTIL.filter((k) => t < (v[k] ?? 0)),
    fields: { kind: v.heroSkillControlKind ?? null, taunt: v.heroSkillTauntSourceId ?? null, silence: v.heroSkillSilenceSourceId ?? null, markSrc: v.heroSkillMarkSourceId ?? null,
      markAmp: v.heroSkillMarkAmp ?? 0, slowFactor: v.heroSkillSlowFactor ?? 1, igniteBy: v.igniteBy?.id ?? v.igniteBy ?? null },
    item: s ? { g: t < s.grievous.until, s: t < s.slow.until } : null,
    passiveDots: e._passiveDots.filter((d) => d.target === v).length,
    rootDots: e.heroSkillPending.filter((x) => x.kind === "root-dot" && x.target === v).length,
    se: e._statusEffectsOf(v).map((x) => x.id).filter((id) => NEG_SE.has(id)),
  };
}
const isClean = (n) => n.active.length === 0 && n.fields.kind === null && n.fields.taunt === null && n.fields.silence === null && n.fields.markSrc === null
  && n.fields.markAmp === 0 && n.fields.slowFactor === 1 && n.fields.igniteBy === null && (!n.item || (!n.item.g && !n.item.s)) && n.passiveDots === 0 && n.rootDots === 0 && n.se.length === 0;
const tickUntil = (e, cond, max) => { for (let i = 0; i < max; i++) { e.tick(DT); if (cond()) return true; } return false; };

const HEROES = [
  { hero: "shengguang", caster: "b5", target: "b1", side: "blue", other: "b2" },
  { hero: "shiguang", caster: "r5", target: "r1", side: "red", other: "r2" },
];

for (const H of HEROES) {
  // ── H1–H6 one revive ──
  const e = await fresh();
  const { c, slot, rule } = arm(e, H.caster);
  const v = P(e, H.target), o = P(e, H.other), src = killer(e, H.side);
  ck(`${H.hero} H0 setup: ${H.caster} holds ${H.hero} ${slot} (revive-target, range ${rule.range}, window ${rule.reviveWindow}, hp ${rule.reviveHpRatio}); items ${e.itemsOn ? "on" : "off"}`,
    !!slot && Number.isFinite(rule.range) && Number.isFinite(rule.reviveWindow), J({ slot, rule }));
  c.pos.x = v.pos.x + 1; c.pos.y = v.pos.y;
  const readyBefore = { Q: e.t + 300, W: e.t + 200, E: e.t + 150, R: e.t + 400 };
  v.heroSkillReadyAt = { ...readyBefore };
  loadDebuffs(e, v, src);
  loadDebuffs(e, o, src);   // H6: an ally that will NOT be revived
  const zoneRule = { ...(Object.values(e.heroSkills[src.id] ?? {})[0] ?? {}), damage: 1, powerRatio: 0, tickInterval: 1, radius: 3 };
  e.heroSkillPending.push({ kind: "area-dot", p: src, target: { x: v.pos.x, y: v.pos.y }, rule: zoneRule, at: e.t + 50, until: e.t + 60, castAt: e.t, zoneId: "rv2-zone" });
  e._resolveKill(src, v);
  const deathAt = v.deathAt, tDeath = e.t;
  const preNeg = negState(e, v);
  sendEnemiesAway(e, H.side);
  const fx0 = e.fx.length;
  const revived = tickUntil(e, () => !v.dead, 2);
  const fx = e.fx.slice(fx0).find((f) => f.ability === `hero:${slot}` && f.targetId === v.id && f.sourceId === c.id);
  ck(`${H.hero} H1 lifecycle: deathAt = t at death; revived inside the window; hp ≥ ${rule.reviveHpRatio} × maxHp (same-tick regen may add a little; identical on v29); deathAt null; RETURN; skill fx with skillId`,
    deathAt === tDeath && revived && v.hp >= Math.max(1, v.maxHp * rule.reviveHpRatio) - 1e-6 && v.hp < v.maxHp * (rule.reviveHpRatio + 0.05) && v.deathAt === null && v.fsm === "RETURN" && !!fx?.skillId,
    J({ deathAt, tDeath, revived, hp: v.hp, maxHp: v.maxHp, fsm: v.fsm, fx }));
  const tRev = e.t;
  ck(`${H.hero} H2 cooldowns kept: Q/W/E/R ready-at values identical to before death (none reset)`, J(v.heroSkillReadyAt) === J(readyBefore), J({ before: readyBefore, after: v.heroSkillReadyAt }));
  const post = negState(e, v);
  ck(`${H.hero} H3 previous-life debuffs cleared at the revive (9 timed statuses, source/kind/amp fields, item grievous+slow, passive DoT, root-dot DoT, CombatState)`,
    preNeg.active.length === 9 && preNeg.passiveDots === 1 && preNeg.rootDots === 1 && isClean(post), J({ pre: preNeg, post }));
  const hp0 = v.hp, credits0 = { k: enemies(e, H.side).map((q) => q.k ?? 0) };
  let minHp = v.hp;
  for (let i = 0; i < 8; i++) { e.tick(DT); minHp = Math.min(minHp, v.hp); }
  ck(`${H.hero} H4 no residue: 4 s after the revive (enemies away) no damage taken (hp never below ${hp0.toFixed(1)}), hitBy holds no pre-death attacker, no enemy kill credit`,
    minHp >= hp0 - 1e-9 && !v.dead && ![...(v.hitBy?.entries?.() ?? [])].some(([, t]) => t <= tDeath) && J(enemies(e, H.side).map((q) => q.k ?? 0)) === J(credits0.k),
    J({ hp0, minHp, hitBy: [...(v.hitBy?.entries?.() ?? [])] }));
  // H5: a debuff applied after the revive survives
  const tApply = e.t;
  v.heroSkillSlowUntil = tApply + 3; v.heroSkillSlowFactor = 0.6; v.heroSkillSilenceUntil = tApply + 3; v.heroSkillSilenceSourceId = src.id;
  e.tick(DT); e.tick(DT);
  ck(`${H.hero} H5 effects applied after the revive are kept (slow + silence applied at +${(tApply - tRev).toFixed(1)} s still on 1 s later)`,
    e.t < v.heroSkillSlowUntil && v.heroSkillSlowUntil === tApply + 3 && e.t < v.heroSkillSilenceUntil && v.heroSkillSilenceSourceId === src.id, J({ t: e.t, slow: v.heroSkillSlowUntil, sil: v.heroSkillSilenceUntil }));
  const on = negState(e, o);
  ck(`${H.hero} H6 not revived ⇒ untouched: ally ${H.other} keeps all 9 timed debuffs; the positional area-dot zone is still scheduled`,
    on.active.length === 9 && e.heroSkillPending.some((x) => x.zoneId === "rv2-zone"), J({ other: on.active, zone: e.heroSkillPending.some((x) => x.zoneId === "rv2-zone") }));

  // ── H7 repeat revive (second life) ──
  {
    const e2 = await fresh();
    const A = arm(e2, H.caster), v2 = P(e2, H.target), s2 = killer(e2, H.side);
    A.c.pos.x = v2.pos.x + 1; A.c.pos.y = v2.pos.y;
    v2.heroSkillReadyAt = { Q: e2.t + 500, R: e2.t + 600 };
    loadDebuffs(e2, v2, s2); e2._resolveKill(s2, v2); sendEnemiesAway(e2, H.side);
    const r1 = tickUntil(e2, () => !v2.dead, 2); const clean1 = isClean(negState(e2, v2));
    for (let i = 0; i < 4; i++) e2.tick(DT);
    arm(e2, H.caster); A.c.pos.x = v2.pos.x + 1; A.c.pos.y = v2.pos.y;
    const s3 = enemies(e2, H.side)[1];
    loadDebuffs(e2, v2, s3); e2._resolveKill(s3, v2);
    const r2 = tickUntil(e2, () => !v2.dead, 2); const clean2 = isClean(negState(e2, v2));
    ck(`${H.hero} H7 repeat: revived twice, cleared both times, cooldowns kept both times`,
      r1 && r2 && clean1 && clean2 && v2.heroSkillReadyAt.Q > e2.t && v2.heroSkillReadyAt.R > e2.t, J({ r1, r2, clean1, clean2, ready: v2.heroSkillReadyAt, t: e2.t }));
  }
}

// S1 same-tick dedup
{
  const e = await fresh("balanceTool.v30", { b4: "shiguang", b5: "shengguang" });
  const A = arm(e, "b4"), B = arm(e, "b5"), v = P(e, "b1");
  A.c.pos.x = v.pos.x + 1; A.c.pos.y = v.pos.y; B.c.pos.x = v.pos.x - 1; B.c.pos.y = v.pos.y;
  e._resolveKill(killer(e, "blue"), v);
  const fx0 = e.fx.length; e.tick(DT);
  const casts = e.fx.slice(fx0).filter((f) => f.targetId === v.id && (f.ability === `hero:${A.slot}` || f.ability === `hero:${B.slot}`) && (f.sourceId === "b4" || f.sourceId === "b5"));
  ck("S1 same-tick dedup: two revive casters, one dead ally ⇒ exactly one revive", !v.dead && casts.length === 1, J({ dead: v.dead, casts: casts.map((f) => f.sourceId) }));
}
// S2 range
{
  const e = await fresh(); const { c, rule } = arm(e, "b5"); const v = P(e, "b1");
  c.pos.x = v.pos.x + rule.range + 15; c.pos.y = v.pos.y; e._resolveKill(killer(e, "blue"), v);   // +15: the caster walks toward the ally within the tick before the skill step
  const x = { ...c.pos }; let revived = false;
  for (let i = 0; i < 2; i++) { c.pos.x = x.x; c.pos.y = x.y; e.tick(DT); if (!v.dead) revived = true; }
  ck("S2 out of range ⇒ not revived (range unchanged)", !revived);
}
// S3 window shiguang:E
{
  const e = await fresh(); const a = arm(e, "r5"); for (const s of Object.keys(e.heroSkills.r5)) a.c.heroSkillReadyAt[s] = 1e9;
  const v = P(e, "r1"); a.c.pos.x = v.pos.x + 2; a.c.pos.y = v.pos.y; e._resolveKill(killer(e, "red"), v);
  for (let i = 0; i < 3; i++) e.tick(DT); arm(e, "r5"); a.c.pos.x = v.pos.x + 2; a.c.pos.y = v.pos.y; e.tick(DT);
  const inside = !v.dead;
  const e2 = await fresh(); const a2 = arm(e2, "r5"); for (const s of Object.keys(e2.heroSkills.r5)) a2.c.heroSkillReadyAt[s] = 1e9;
  const v2 = P(e2, "r1"); e2._resolveKill(killer(e2, "red"), v2);
  for (let i = 0; i < 5; i++) e2.tick(DT); arm(e2, "r5"); a2.c.pos.x = v2.pos.x + 2; a2.c.pos.y = v2.pos.y; e2.tick(DT);
  ck(`S3 shiguang:E window ${a.rule.reviveWindow} s: 2.0 s inside fires, 3.0 s does not (window unchanged)`, inside && v2.dead, J({ inside, outsideDead: v2.dead }));
}
// S4 natural respawn unchanged
{
  const e = await fresh(); const v = P(e, "b1"), src = killer(e, "blue");
  for (const id of ["b5", "r5"]) for (const s of Object.keys(e.heroSkills[id] ?? {})) P(e, id).heroSkillReadyAt[s] = 1e9;
  loadDebuffs(e, v, src, 2000); e._resolveKill(src, v);
  const back = tickUntil(e, () => !v.dead, 400);
  ck("S4 natural respawn (no reviver) on v30: deathAt cleared, statuses NOT cleared (respawn path unchanged)", back && v.deathAt === null && negState(e, v).active.length === 9,
    J({ back, deathAt: v.deathAt, active: negState(e, v).active }));
}
// S5 v1 contrast
{
  const e = await fresh("balanceTool.v29"); const { c } = arm(e, "b5"); const v = P(e, "b1"), src = killer(e, "blue");
  c.pos.x = v.pos.x + 1; c.pos.y = v.pos.y; v.heroSkillReadyAt = { Q: e.t + 300, R: e.t + 400 };
  loadDebuffs(e, v, src); e._resolveKill(src, v); sendEnemiesAway(e, "blue");
  const r = tickUntil(e, () => !v.dead, 2);
  ck("S5 v1 contrast (balanceTool.v29, same scenario): cooldowns reset to {}, debuffs left in place — v29 unchanged, no _reviveV30",
    r && J(v.heroSkillReadyAt) === "{}" && negState(e, v).active.length === 9 && !("_reviveV30" in e) && e._reviveV29 === true, J({ r, ready: v.heroSkillReadyAt, active: negState(e, v).active }));
}
// S6 layer off
{
  const e = await fresh("balanceTool.v20"); e._resolveKill(killer(e, "blue"), P(e, "b1")); for (let i = 0; i < 6; i++) e.tick(DT);
  ck("S6 layer off (balanceTool.v20): no deathAt key, no _reviveV29 / _reviveV30", e.players.every((p) => !Object.prototype.hasOwnProperty.call(p, "deathAt")) && !("_reviveV29" in e) && !("_reviveV30" in e));
}
// S7 rulesets / flag / resolution
{
  const RS = await import("../../src/platform/contracts/matchRuleset.js");
  const FF = await import("../../src/featureFlags.js");
  const flags = FF.FEATURE_FLAGS ?? FF.default ?? {};
  const M = RS.MATCH_RULESETS;
  const none = ["career.v20", "balanceTool.v20", "career.v27", "balanceTool.v27", "career.v29p", "balanceTool.v29p"].every((id) => !("heroRevive" in M[id].layers));
  const v1 = ["career.v29", "balanceTool.v29"].every((id) => M[id].layers.heroRevive === "v1" && M[id].simVersion === "moba-sim.v29");
  const v2 = ["career.v30", "balanceTool.v30"].every((id) => M[id].layers.heroRevive === "v2" && M[id].simVersion === "moba-sim.v30");
  const res = (f) => RS.resolveRulesetForMode({ mode: "career", flags: f });
  const r30 = res({ mobaHeroReviveV30: true }), r2930 = res({ mobaHeroReviveV29: true, mobaHeroReviveV30: true }), r21 = res({ mobaTacticalDirectorV21: true, mobaHeroReviveV30: true }), r0 = res({});
  //  Final Release（2026-12-06，Owner 核准發布）：候選期的「mobaHeroReviveV30 = false（未發布）」斷言改由發布契約
  //  tools/rv2/check_rv2_release_contract.mjs R1 依發布狀態斷言（發布樹上必須是 true）；這裡只要求它是布林值，規則集解析一律用明確旗標。
  const flagOk = typeof flags.mobaHeroReviveV30 === "boolean";
  const ok = none && v1 && v2 && flagOk && r30.rulesetId === "career.v30" && r30.releaseRequirements.includes("mobaHeroReviveV30")
    && r2930.rulesetId === "career.v30" && r21.rulesetId === "career.v21" && r0.rulesetId === "career.v20" && M["career.v30"].releaseRequirements.includes("mobaHeroReviveV30");
  ck("S7 only career.v30／balanceTool.v30 carry heroRevive v2 (sim v30); v29 still v1; v20／v27／v29p none; mobaHeroReviveV30 is a boolean (release state: check_rv2_release_contract R1); V30 ⇒ career.v30, V29+V30 ⇒ v30, V21+V30 ⇒ v21, none ⇒ v20",
    ok, J({ none, v1, v2, flag: flags.mobaHeroReviveV30, r30: r30.rulesetId, req: r30.releaseRequirements, r2930: r2930.rulesetId, r21: r21.rulesetId, r0: r0.rulesetId }));
}
// S8 assembler capability
{
  const { LogicEngine } = await import("../../src/LogicEngine.js");
  const { assembleMatch } = await import("../../src/battle/moba/matchAssembler.js");
  const { buildMatchAssemblerDeps } = await import("../../src/battle/moba/matchAssemblerDeps.js");
  class OldEngine extends LogicEngine { static SUPPORTS_HERO_REVIVE_V2 = false; }
  const { setup } = await reviveUnitBuild("balanceTool.v30", SEED);
  const bad = assembleMatch(JSON.parse(JSON.stringify(setup)), buildMatchAssemblerDeps({ LogicEngine: OldEngine }));
  const good = assembleMatch(JSON.parse(JSON.stringify(setup)), buildMatchAssemblerDeps({ LogicEngine }));
  const errs = J(bad.errors ?? bad);
  ck("S8 assembler: engine without SUPPORTS_HERO_REVIVE_V2 ⇒ refused (deps.LogicEngine.SUPPORTS_HERO_REVIVE_V2); the real engine assembles with _reviveV30",
    !bad.engine && /SUPPORTS_HERO_REVIVE_V2/.test(errs) && !!good.engine && good.engine._reviveV30 === true, errs.slice(0, 400));
}

const pass = results.filter(Boolean).length;
console.log(`\ncheck_hero_revive_v2: ${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exitCode = pass === results.length ? 0 : 1;
