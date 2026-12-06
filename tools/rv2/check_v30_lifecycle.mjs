#!/usr/bin/env node
// ============================================================================
//  tools/rv2/check_v30_lifecycle.mjs — heroRevive v2 (moba-sim.v30) outside the engine: Replay, determinism, save / resume, settlement tag.
//  MOBA Product Release & Hero Lifecycle Recovery Phase 2 (2026-12-06). Ported from tools/mfr/check_replay_v29.mjs + check_v29_determinism.mjs.
//   P1 Replay frame (mobaReplay.snapshotToFrame): the revived hero's dead flag 1 → 0 on balanceTool.v30, per revive hero (shengguang b5 → b1,
//      shiguang r5 → r1); P2 same scenario on balanceTool.v20 stays 1; P5 frame tuple length identical v30 vs v20
//   P6 full balanceTool.v30 and balanceTool.v20 match: BattleResult key set identical (v30 adds no result field)
//   K6 determinism: same seed twice ⇒ per-tick identical stateDigest stream — career.v30 ×4 (each revive hero, each side), balanceTool.v30 ×2;
//      every run reports revive on, v30 sim, native kernel (v30 = v20 layers + heroRevive v2; no math kernel)
//   S1 resume: a persisted career.v30 ruleset resumes as itself (source persisted) with the v30 flag on AND off (no silent switch);
//      the same object relabelled simVersion v29 ⇒ refused (persisted_ruleset_unusable or persisted_sim_version_mismatch)
//   S2 settlement tag: rulesetTagOf(session with career.v30) = "career.v30"; the record label shows it verbatim
// ============================================================================
import { createHash } from "node:crypto";
import { stateDigest } from "../c1/c1_state_digest.js";
import * as M from "../mfr/mfr_measure.mjs";
import { snapshotToFrame } from "../../src/platform/contracts/mobaReplay.js";
import { snapshotToBattleResult } from "../../src/battle/battleResult.js";

const results = [];
const ck = (name, ok, info = "") => { results.push(ok); console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : "  " + String(info).slice(0, 500)}`); };
const J = (o) => JSON.stringify(o);
const SEED = 611041;
const P = (e, id) => e.players.find((p) => p.id === id);
const deadOf = (frame, i) => { const row = frame.p?.[i] ?? frame.players?.[i]; return Array.isArray(row) ? row[3] : row?.dead; };
const len = (f) => { const row = f.p?.[0] ?? f.players?.[0]; return Array.isArray(row) ? row.length : Object.keys(row ?? {}).length; };
async function scenario(rs, caster, target) {
  const e = await M.reviveUnitEngine(rs, SEED);
  for (let i = 0; i < 4; i++) e.tick(M.DT);
  const c = P(e, caster), side = c.side;
  const slot = Object.entries(e.heroSkills[caster]).find(([, r]) => r.mechanic === "revive-target")[0];
  for (const s of Object.keys(e.heroSkills[caster])) c.heroSkillReadyAt[s] = s === slot ? 0 : 1e9;
  if (c.heroSkillLevels) c.heroSkillLevels[slot] = Math.max(1, c.heroSkillLevels[slot] ?? 0);
  const v = P(e, target);
  c.pos.x = v.pos.x + 2; c.pos.y = v.pos.y;
  e._resolveKill(e.players.find((q) => q.side !== side && !q.dead), v);
  const before = snapshotToFrame(e.snapshot());
  e.tick(M.DT);
  const after = snapshotToFrame(e.snapshot());
  return { before, after, i: e.players.findIndex((p) => p.id === target) };
}
for (const [hero, caster, target] of [["shengguang", "b5", "b1"], ["shiguang", "r5", "r1"]]) {
  const on = await scenario("balanceTool.v30", caster, target), off = await scenario("balanceTool.v20", caster, target);
  ck(`${hero} P1 Replay frame: revived ${target} dead 1 → 0 (balanceTool.v30)`, deadOf(on.before, on.i) === 1 && deadOf(on.after, on.i) === 0, J({ b: deadOf(on.before, on.i), a: deadOf(on.after, on.i) }));
  ck(`${hero} P2 balanceTool.v20: ${target} stays dead in the next frame`, deadOf(off.before, off.i) === 1 && deadOf(off.after, off.i) === 1, J({ b: deadOf(off.before, off.i), a: deadOf(off.after, off.i) }));
  ck(`${hero} P5 frame per-player tuple length identical v30 vs v20`, len(on.before) === len(off.before) && len(on.before) > 0, `${len(on.before)} vs ${len(off.before)}`);
}
{
  const keys = {};
  for (const rs of ["balanceTool.v30", "balanceTool.v20"]) {
    const e = await M.reviveUnitEngine(rs, SEED + 2);
    let n = 0; while (!e.over && n < M.CAP_SEC / M.DT) { e.tick(M.DT); n++; }
    keys[rs] = Object.keys(snapshotToBattleResult(e.snapshot(), [])).sort();
  }
  ck("P6 full match: BattleResult key set identical v30 vs v20 (v30 adds no result field)", J(keys["balanceTool.v30"]) === J(keys["balanceTool.v20"]), J(keys));
}
// K6 determinism
const run = async (spec) => {
  const { e, setup } = await M.buildSpec(spec);
  const h = createHash("sha256"); let n = 0;
  while (!e.over && n < M.CAP_SEC / M.DT) {
    e.tick(M.DT); n++; h.update(stateDigest(e) + "\n");
  }
  return { n, winner: e.winner ?? null, stream: h.digest("hex").slice(0, 16), kernel: e._simKernel?.id ?? "native", rs: setup?.ruleset?.rulesetId, sim: setup?.ruleset?.simVersion, v30: e._reviveV30 === true };
};
const SPECS = [
  { plan: "rcareer2", arm: "B", seed: 611301, cell: "shengguang:blue" }, { plan: "rcareer2", arm: "B", seed: 611303, cell: "shengguang:red" },
  { plan: "rcareer2", arm: "B", seed: 611305, cell: "shiguang:blue" }, { plan: "rcareer2", arm: "B", seed: 611307, cell: "shiguang:red" },
  { plan: "revive2", arm: "B", seed: 611309, cell: "shengguang:blue:STANDARD" }, { plan: "revive2", arm: "B", seed: 611311, cell: "shiguang:red:SWAPPED" },
];
for (const s of SPECS) {
  const a = await run(s), b = await run(s);
  ck(`K6 ${a.rs} ${s.seed} ${s.cell}: two runs per-tick identical (ticks ${a.n}, ${a.winner}, ${a.sim}, kernel ${a.kernel}, v2 ${a.v30})`,
    a.n === b.n && a.winner === b.winner && a.stream === b.stream && a.kernel === "native" && a.v30 && a.sim === "moba-sim.v30" && /\.v30$/.test(a.rs), J({ a, b }));
}
// S1 resume
{
  const { resolveRulesetForMode } = await import("../../src/platform/contracts/matchRuleset.js");
  const { resumeRulesetVerdict } = await import("../../src/battle/moba/resumeRulesetGuard.js");
  const { FEATURE_FLAGS } = await import("../../src/featureFlags.js");
  const persisted = JSON.parse(J(resolveRulesetForMode({ mode: "career", flags: { ...FEATURE_FLAGS, mobaHeroReviveV30: true } })));
  const vOn = resumeRulesetVerdict({ persisted, flags: { ...FEATURE_FLAGS, mobaHeroReviveV30: true } });
  //  Final Release（2026-12-06）：「關」明確給 false（發布後 FEATURE_FLAGS 本身是開的，借用它就測不到「關」）。候選樹上結果相同。
  const vOff = resumeRulesetVerdict({ persisted, flags: { ...FEATURE_FLAGS, mobaHeroReviveV30: false } });
  const vBad = resumeRulesetVerdict({ persisted: { ...persisted, simVersion: "moba-sim.v29" }, flags: { ...FEATURE_FLAGS, mobaHeroReviveV30: true } });
  ck("S1 resume: persisted career.v30 resumes as itself with the v30 flag on and off; relabelled to v29 ⇒ refused",
    persisted.rulesetId === "career.v30" && persisted.layers.heroRevive === "v2" && vOn.ok && vOn.applicable && vOff.ok && vOff.rulesetId === "career.v30" && !vBad.ok,
    J({ id: persisted.rulesetId, vOn, vOff, vBad: vBad.code }));
}
// S2 settlement tag
{
  const { rulesetTagOf, rulesetRecordLabel } = await import("../../src/platform/progress/rulesetTag.js");
  const tag = rulesetTagOf({ activeMatch: { config: { ruleset: { rulesetId: "career.v30" } } } });
  ck("S2 settlement tag: career.v30 recorded and shown verbatim (rs = career.v30)", tag === "career.v30" && rulesetRecordLabel({ rs: tag }) === "career.v30", J({ tag }));
}
const pass = results.filter(Boolean).length;
console.log(`\ncheck_v30_lifecycle: ${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exitCode = pass === results.length ? 0 : 1;
