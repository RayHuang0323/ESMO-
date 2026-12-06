#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/check_v27_skeleton.mjs — moba-sim.v27 skeleton equivalence proof (Sprint 2A Recovery, contract §2.1 / §3 phase 1, 2026-11-27).
//
//  The v27 skeleton must behave EXACTLY like v26 — only its version identity differs. This gate replays the registered v26r golden plan
//  (review/moba-v26-readiness/plans/v26r_golden_plan.json, 18 matches) with balanceTool.v26 → balanceTool.v27 and career.v26 → career.v27
//  (the two controls career.v20 / career.v24 stay as they are) through the SAME harness as the v26 golden (tools/v26r/v26r_golden.mjs runItem),
//  and compares every match against the recorded v26 fixture tools/fixtures/v26r_golden_3fd86223.json:
//   S1 rulesets: career.v27 / balanceTool.v27 = career.v26 / balanceTool.v26 field for field except rulesetId / simVersion / releaseRequirements;
//      layers identical (mathKernel det.v2, tacticExec adaptive.v1.3); career.v27 adds exactly mobaTacticExecV27; both validate; RS-1 rejects
//      career.v27 without mobaTacticExecV27; v20–v26 resolve exactly as before.
//   S2 flags: mobaTacticExecV27 defaults to false; V21–V24 + V26 + V27 ⇒ career.v27 (releaseRequirements list mobaTacticExecV27); V27 alone ⇒ career.v20.
//   S3 inputs: the plan file's sha256 equals the fixture's planSha256; the fixture is the v26 one (moba-sim.v26 / 360474218ca774b9, 18 items).
//   <id> per match (GT*/GL*/GC*): every tick's whole-engine digest (C1StateDigest.v1, nothing excluded) and ticks / winner / endT / final / kills / gold equal the
//      v26 fixture. v27 matches: resolved rulesetId / simVersion are the v27 ones, the engine kernel is det.v2 (engine and setup), the engine's
//      tacticExec variant is adaptive.v1.3. Controls: rulesetId and setupHash also equal the fixture.
//      setupHash / rulesetId of the v27 matches differ from the fixture BY DESIGN (the ruleset is part of the setup); they are listed, not judged.
//   K  summary: all v27 engines det.v2 + adaptive.v1.3; all controls native.
//   NEG negative self-test: one flipped digest, a flipped winner and a truncated run are each reported as different (the comparator can fail).
//  Usage: node tools/s2ar/check_v27_skeleton.mjs [--only=GT1,GL1] [--json=<out>]     last line: "check_v27_skeleton：N/N PASS"
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { ROOT, loadHarness, runItem, compareRun } from "../v26r/v26r_golden.mjs";

const PLAN = "review/moba-v26-readiness/plans/v26r_golden_plan.json";
const FIXTURE = "tools/fixtures/v26r_golden_3fd86223.json";
const MAP = Object.freeze({ "balanceTool.v26": "balanceTool.v27", "career.v26": "career.v27" });
const args = process.argv.slice(2);
const val = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
const only = val("only") ? val("only").split(",").map((s) => s.trim()).filter(Boolean) : null;
const J = (o) => JSON.stringify(o);
const t0 = Date.now();
const rows = [];
const ck = (name, pass, info = "") => { rows.push({ name, pass: !!pass }); console.log(`${pass ? "✅" : "❌"} ${name}${info ? "　" + (typeof info === "string" ? info : J(info)) : ""}`); return !!pass; };
const note = (s) => console.log(`ℹ ${s}`);

const planText = fs.readFileSync(path.join(ROOT, PLAN), "utf8"), plan = JSON.parse(planText);
const fxText = fs.readFileSync(path.join(ROOT, FIXTURE)), fx = JSON.parse(fxText.toString("utf8"));
note(`fixture ${FIXTURE}（sha256 ${createHash("sha256").update(fxText).digest("hex").slice(0, 16)}，HEAD ${String(fx.provenance?.gitHead).slice(0, 8)}）　plan ${plan.planId}`);

const RS = await import("../../src/platform/contracts/matchRuleset.js");
const FF = await import("../../src/featureFlags.js");
const SV = await import("../../src/platform/contracts/simulationVersion.js");
const VS = await import("../lib/mobaVersionedScope.mjs");   // E1：目前版本是否為 v27 的登記後繼（tools 登記表）

// ── S1 ──
{
  const pair = (a, b) => {
    const A = RS.MATCH_RULESETS[a], B = RS.MATCH_RULESETS[b];
    const topSame = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((k) => !["rulesetId", "simVersion", "releaseRequirements"].includes(k)).every((k) => J(A[k]) === J(B[k]));
    return { id: B?.rulesetId, sim: B?.simVersion, topSame, layersSame: J(A.layers) === J(B.layers), mk: B.layers.mathKernel, te: B.layers.tacticExec,
      reqExtra: B.releaseRequirements.filter((f) => !A.releaseRequirements.includes(f)), reqMissing: A.releaseRequirements.filter((f) => !B.releaseRequirements.includes(f)), valid: RS.validateRuleset(B).ok };
  };
  const c = pair("career.v26", "career.v27"), t = pair("balanceTool.v26", "balanceTool.v27");
  const rs1 = RS.validateRuleset({ ...RS.MATCH_RULESETS["career.v27"], releaseRequirements: RS.MATCH_RULESETS["career.v27"].releaseRequirements.filter((f) => f !== "mobaTacticExecV27") });
  const ok = [c, t].every((p) => p.topSame && p.layersSame && p.mk === "det.v2" && p.te === "adaptive.v1.3" && p.sim === "moba-sim.v27" && p.valid && p.reqMissing.length === 0)
    && c.id === "career.v27" && t.id === "balanceTool.v27" && J(c.reqExtra) === J(["mobaTacticExecV27"]) && J(t.reqExtra) === J([])
    && !rs1.ok && rs1.errors.some((e) => /moba-sim\.v27 requires mobaTacticExecV27/.test(e))
    && RS.TACTIC_KINDS_BY_RULESET["career.v27"] && RS.TACTIC_KINDS_BY_RULESET["balanceTool.v27"] && RS.RELEASE_FLAGS.includes("mobaTacticExecV27")
    //  E1（MFR 2026-12-05）：目前版本可以是 v27 本身或 tools 登記表裡 parent＝v27 的後繼；v27 必須仍在已知清單且登記值是凍結值 91cef71dfc621472。
    && (SV.MOBA_SIMULATION_VERSION === "moba-sim.v27" || (VS.successorChain(SV.MOBA_SIMULATION_VERSION).some((c) => c.version === "moba-sim.v27") /* Hero Revive v2 2026-12-06：v27 的登記後代（可多步） */ && SV.KNOWN_SIMULATION_VERSIONS.includes("moba-sim.v27") && SV.SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v27"] === "91cef71dfc621472"))
    && SV.KNOWN_SIMULATION_VERSIONS.includes("moba-sim.v26") && SV.SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v26"] === "360474218ca774b9";
  ck("S1 career.v27／balanceTool.v27＝v26 逐欄（layers 完全相同：det.v2、adaptive.v1.3），只差 rulesetId／simVersion；career.v27 多列恰好 mobaTacticExecV27；驗證通過；少列 ⇒ RS-1 拒絕；v26 登記值不變",
    ok, J({ career: c, tool: t, rs1: rs1.errors }));
}
// ── S2 ──
{
  //  Hero Revive v2 Final Release（2026-12-06）：這裡驗的是歷史旗標矩陣，基準釘在發布前的旗標（mobaHeroReviveV30: false）。
  //  正式站預設（career.v30）由 tools/rv2/check_rv2_release_contract.mjs R5 斷言；本檢查原有的期望值一個都不改。
  const base = { ...FF.FEATURE_FLAGS, mobaHeroReviveV30: false }, four = { ...base, mobaTacticalDirectorV21: true, mobaJungleV22: true, mobaSafeRouteV23: true, mobaTacticExecV24: true };
  const res = (flags) => RS.resolveRulesetForMode({ mode: "career", flags });
  const full = res({ ...four, mobaDetMathV26: true, mobaTacticExecV27: true }), v26 = res({ ...four, mobaDetMathV26: true });
  const got = { off: res(base).rulesetId, v26: v26.rulesetId, v27: full.rulesetId, v27noV26: res({ ...four, mobaTacticExecV27: true }).rulesetId, onlyV27: res({ ...base, mobaTacticExecV27: true }).rulesetId };
  const sameLayers = J(full.layers) === J(v26.layers), reqDiff = full.releaseRequirements.filter((f) => !v26.releaseRequirements.includes(f));
  ck("S2 mobaTacticExecV27 預設 false；V21～V24＋V26＋V27 ⇒ career.v27（解析出的 layers＝career.v26 的，releaseRequirements 只多 mobaTacticExecV27）；沒有 V26 ⇒ career.v24；只開 V27 ⇒ career.v20",
    FF.FEATURE_FLAGS.mobaTacticExecV27 === false && got.off === "career.v20" && got.v26 === "career.v26" && got.v27 === "career.v27" && got.v27noV26 === "career.v24" && got.onlyV27 === "career.v20"
    && sameLayers && J(reqDiff) === J(["mobaTacticExecV27"]) && RS.validateRuleset(full).ok, J({ ...got, sameLayers, reqDiff }));
}
// ── S3 ──
const planSha = createHash("sha256").update(planText).digest("hex");
ck("S3 計畫檔 sha256＝fixture 記錄的 planSha256；fixture 是 v26 那一份（moba-sim.v26／360474218ca774b9、18 項、不排除欄位）",
  planSha === fx.planSha256 && fx.simVersion === "moba-sim.v26" && fx.fingerprint === "360474218ca774b9" && fx.itemOrder?.length === 18 && J(fx.itemOrder) === J(plan.items.map((x) => x.id))
  && Array.isArray(fx.excludedKeys) && fx.excludedKeys.length === 0, `${planSha.slice(0, 16)} vs ${String(fx.planSha256).slice(0, 16)}`);

// ── G<id> ──
const h = await loadHarness(fx.toolEnv ?? "parity");
/** Assemble the same engine runItem builds (no ticks) to read its kernel and tacticExec variant. */
async function engineOf(it) {
  if (it.kind === "tool") {
    const setup = h.R.buildBalanceMatchSetup(it.seed, it.config, h.M, 1, h.R.mirroredRoster(it.seed, h.M),
      { blue: { kind: "binding", binding: h.binding(it.blue) }, red: { kind: "binding", binding: h.binding(it.red) } }, it.rulesetId).setup;
    const r = h.c1Assemble(JSON.stringify(setup));
    return { setup, engine: r.engine };
  }
  const { liveInputs } = await h.L.careerLiveInputs({ seed: it.seed, rulesetId: it.rulesetId });
  const out = h.U.prepareLiveMatch(liveInputs);
  if (!out.ok) throw new Error(`prepareLiveMatch ${out.stage}`);
  return { setup: out.setup, engine: out.engine };
}
const items = plan.items.filter((x) => !only || only.includes(x.id));
const expectedDiffs = [], kinds = [];
let firstPair = null;
//  Pass 1: replay every match first, in plan order, exactly as the v26 golden process did (no extra engines in between).
const runs = [];
for (const p of items) {
  const it = { ...p, rulesetId: MAP[p.rulesetId] ?? p.rulesetId };
  runs.push({ p, it, b: await runItem(it) });
}
//  Pass 2: inspect a freshly assembled engine per match (kernel, tacticExec variant) and judge.
for (const { p, it, b } of runs) {
  const a = fx.items[p.id];
  const isV27 = it.rulesetId !== p.rulesetId;
  const { setup, engine } = await engineOf(it);
  const variant = engine._tacExecVariant ?? null, kernel = engine._simKernel?.id ?? "native";
  kinds.push({ id: p.id, rs: it.rulesetId, isV27, kernel, setupKernel: h.mathKernelOf(setup.ruleset), variant, det: engine._detMath ?? null });
  const cmp = compareRun(a, b);   // compares perTick + ticks/winner/endT/final/setupHash/rulesetId/mathKernel
  const extra = ["kills", "gold"].filter((f) => J(a[f]) !== J(b[f]));
  const behaviourFields = cmp.differentFields.filter((f) => !["setupHash", "rulesetId"].includes(f));
  const idFields = cmp.differentFields.filter((f) => ["setupHash", "rulesetId"].includes(f));
  let pass, info;
  if (isV27) {
    const wantIds = J(idFields) === J(["setupHash", "rulesetId"]);   // the ruleset is part of the setup ⇒ both must differ (else the v27 ruleset wasn't used)
    pass = cmp.firstDifferentTick === -1 && behaviourFields.length === 0 && extra.length === 0 && wantIds && b.rulesetId === it.rulesetId && b.simVersion === "moba-sim.v27"
      && b.mathKernel === "det.v2" && b.setupMathKernel === "det.v2" && kernel === "det.v2" && variant === "adaptive.v1.3" && setup.ruleset?.layers?.tacticExec === "adaptive.v1.3";
    expectedDiffs.push({ id: p.id, rulesetId: `${a.rulesetId} → ${b.rulesetId}`, setupHash: `${a.setupHash} → ${b.setupHash}` });
  } else {
    pass = cmp.identical && extra.length === 0 && b.rulesetId === a.rulesetId && b.setupHash === a.setupHash;
  }
  info = pass ? `ticks=${b.ticks} ${b.winner} endT=${b.endT} final=${b.final} kernel=${kernel} variant=${variant ?? "-"} ${(b.ms / 1000).toFixed(1)}s`
    : { firstDifferentTick: cmp.firstDifferentTick, differentFields: [...cmp.differentFields, ...extra], fixture: { ticks: a.ticks, winner: a.winner, final: a.final, rulesetId: a.rulesetId }, now: { ticks: b.ticks, winner: b.winner, final: b.final, rulesetId: b.rulesetId, simVersion: b.simVersion, kernel, variant } };
  ck(`${p.id} ${p.kind} ${isV27 ? `${p.rulesetId}→${it.rulesetId}` : `${it.rulesetId}（對照）`} seed=${p.seed}：${cmp.ticksCompared.toLocaleString("en-US")} 個 tick 逐格＝v26 錄製`, pass, info);
  if (!firstPair) firstPair = { a, b };
}

// ── K ──
{
  const v27 = kinds.filter((k) => k.isV27), ctl = kinds.filter((k) => !k.isV27);
  ck(`K v27 引擎（${v27.length} 場）全部 det.v2（引擎與 setup）＋tacticExec adaptive.v1.3、_detMath true；對照組（${ctl.length} 場）全部原生`,
    v27.length > 0 && v27.every((k) => k.kernel === "det.v2" && k.setupKernel === "det.v2" && k.variant === "adaptive.v1.3" && k.det === true) && ctl.every((k) => k.kernel === "native"),
    J(kinds.map((k) => `${k.id}:${k.rs}:${k.kernel}/${k.setupKernel}:${k.variant ?? "-"}`)));
}
// ── NEG ──
{
  const { a, b } = firstPair;
  const base = { ...a, setupHash: b.setupHash, rulesetId: b.rulesetId };      // the v27 identity fields aside, a equals b
  const k = Math.floor(a.perTick.length / 2);
  const flipped = { ...base, perTick: a.perTick.slice() };
  flipped.perTick[k] = a.perTick[k].slice(0, -1) + (a.perTick[k].endsWith("0") ? "1" : "0");
  const r0 = compareRun(base, b), r1 = compareRun(flipped, b), r2 = compareRun({ ...base, winner: a.winner === "blue" ? "red" : "blue" }, b), r3 = compareRun({ ...base, perTick: a.perTick.slice(0, -1) }, b);
  ck(`NEG 負向自我檢查：${a.id} 未改 ⇒ 相同；第 ${k} 格 digest 改掉 ⇒ 報 FAIL@${r1.firstDifferentTick}；改 winner、少一格也都報 FAIL`,
    r0.identical && !r1.identical && r1.firstDifferentTick === k && !r2.identical && r2.differentFields.includes("winner") && !r3.identical && r3.firstDifferentTick === a.perTick.length - 1,
    J({ unchanged: r0.identical, flipped: r1.firstDifferentTick, winner: r2.differentFields, truncated: r3.firstDifferentTick }));
}

console.log("\n── 預期的身分差異（setupHash／rulesetId 隨規則集改變，屬預期，不判定）──");
for (const d of expectedDiffs) console.log(`  ${d.id}　rulesetId ${d.rulesetId}　setupHash ${d.setupHash}`);
const passN = rows.filter((r) => r.pass).length, all = passN === rows.length;
const outJson = val("json");
if (outJson) fs.writeFileSync(path.resolve(outJson), J({ ok: all, partial: !!only, checks: rows, kinds, expectedDiffs, wallSeconds: Math.round((Date.now() - t0) / 1000) }, null, 1));
console.log(`\n（${Math.round((Date.now() - t0) / 1000)} 秒${only ? `；部分執行 --only=${only.join(",")}` : ""}）`);
console.log(`check_v27_skeleton：${passN}/${rows.length} ${all ? "PASS" : "FAIL"}${only ? "（部分）" : ""}`);
process.exit(all ? 0 : 1);
