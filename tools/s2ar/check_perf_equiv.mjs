#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/check_perf_equiv.mjs — Sprint 2A Recovery phase 2: bit-for-bit equivalence of the v27 performance work (contract §2.4 items 2–4).
//
//  What is proven (every per-tick digest is the whole-engine C1StateDigest.v1, nothing excluded):
//   W  wiring: assembled v27 engines carry _perfV27 = true as a NON-enumerable own property (not in the state digest); v20 / v24 / v26 engines
//      do not have it at all (they run the original _safeWaypointV23 / findPath / _towerMinionsInRange).
//   A  (a) the v26r golden plan (18 matches; balanceTool.v26 / career.v26 → .v27, controls career.v20 / career.v24 as recorded) replayed WITH the
//      optimisation: every tick equals the v26 fixture (= the v27 skeleton result, check_v27_skeleton). The v27 matches must actually run the
//      optimised path (findPathV27 searches > 0); the controls must not touch it (0 searches).
//   B  (b) 40 career matches on career.v27, development seeds 283601–283679 (odd), blue v2.jungle_invasion, red = AI team, tier low/mid/high in
//      turn (tools/s2ar/tactic_measure.mjs careerInputs): the optimised engine and the SAME engine forced onto the original functions
//      (research switch e._perfV27 = false) give identical per-tick digests, ticks, winner, endT, kills and gold. The optimised run must have used
//      findPathV27 and the per-tick minion cache; the forced run neither.
//   C  (c) prewarm equivalence, each in a FRESH process: cold (no prewarm), prewarm (all stages, yielding between stages) and partial (2 stages,
//      then finishDetGeometryPrewarm at "match start"). Per-tick digests of one career.v27 match are identical in all three; the det.v2 geometry
//      caches (nav L/T/F/structures, structure cells, tower placement) are value-for-value identical (digest) between the cold build and the
//      prewarmed build; prewarm really built the caches before the match (nav cache absent before, present after); every stage ran exactly once.
//   NEG the comparator fails on a flipped digest / a truncated run.
//  Usage: node tools/s2ar/check_perf_equiv.mjs [--part=W,A,B,C] [--seeds=N (first N of the 40)]     last line: "check_perf_equiv：N/N PASS"
//  Internal: --child=cold|prewarm|partial --seed=<s> --tier=<t> (prints one JSON line).
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { stateDigest } from "../c1/c1_state_digest.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const args = process.argv.slice(2);
const val = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
const J = (o) => JSON.stringify(o);
const DT = 0.5, CAP_SEC = 3000;
const DEV_SEEDS = Array.from({ length: 40 }, (_, i) => 283601 + 2 * i);
const TIERS = ["low", "mid", "high"];
const C_SEED = 283601, C_TIER = "low";

const NAV = await import("../../src/battle/moba/nav/mobaNavigation.js");
const SMC = await import("../../src/battle/moba/sim/simMathContext.js");

function runDigest(e) {
  const perTick = [stateDigest(e)];
  let ticks = 0;
  for (let i = 1; i * DT <= CAP_SEC && !e.over; i++) { e.tick(DT); ticks++; perTick.push(stateDigest(e)); }
  return { ticks, over: !!e.over, winner: e.winner ?? null, endT: e.t, kills: [e.bK, e.rK], gold: [e.bGold, e.rGold], final: perTick[perTick.length - 1], perTick };
}
function cmp(a, b) {
  let first = -1; const n = Math.max(a.perTick.length, b.perTick.length);
  for (let k = 0; k < n; k++) if (a.perTick[k] !== b.perTick[k]) { first = k; break; }
  const fields = ["ticks", "winner", "endT", "final", "kills", "gold"].filter((f) => J(a[f]) !== J(b[f]));
  return { identical: first === -1 && fields.length === 0, first, fields, n };
}
async function careerEngine(seed, tier, rulesetId = "career.v27") {
  const TM = await import("./tactic_measure.mjs");
  const { h } = await TM.harness();
  const { inputs } = TM.careerInputs(h, rulesetId, seed, tier);
  const out = h.U.prepareLiveMatch(inputs);
  if (!out.ok) throw new Error(`prepareLiveMatch ${out.stage}: ${J(out.errors).slice(0, 300)}`);
  if (out.setup.rulesetId !== rulesetId) throw new Error(`resolved ${out.setup.rulesetId}, wanted ${rulesetId}`);
  return out.engine;
}
const geometryDigest = () => SMC.withSimKernel(SMC.DET_V2_SIM_KERNEL, () => {
  const { nav, cells } = NAV.navGeometryForTest();
  return stateDigest({ nav, cells });
});
const towerDigest = async () => { const TP = await import("../../src/battle/moba/map/mobaTowerPlacement.js"); return SMC.withSimKernel(SMC.DET_V2_SIM_KERNEL, () => stateDigest(TP.buildTowerPlacement())); };

// ── child mode (part C) ──
const child = val("child");
if (child) {
  const seed = Number(val("seed")), tier = val("tier");
  const TM = await import("./tactic_measure.mjs");
  await TM.harness();
  const PW = await import("../../src/battle/moba/sim/prewarmDetGeometry.js");
  const navBefore = SMC.withSimKernel(SMC.DET_V2_SIM_KERNEL, () => NAV.navCacheReady());
  let pre = null, status = null;
  if (child === "prewarm" || child === "partial") {
    const yieldFn = () => new Promise((r) => setImmediate(r));
    const done = await PW.startDetGeometryPrewarm({ yieldFn, ...(child === "partial" ? { stopAfter: 2 } : {}) });
    const mid = PW.detGeometryPrewarmStatus();
    const finished = PW.finishDetGeometryPrewarm();     // = what useLocalServer does right before prepareLiveMatch
    status = { asyncDone: done, ranBeforeFinish: mid.ran, finished, after: PW.detGeometryPrewarmStatus() };
    pre = { navReady: SMC.withSimKernel(SMC.DET_V2_SIM_KERNEL, () => NAV.navCacheReady()), geom: geometryDigest(), towers: await towerDigest() };
  }
  const e = await careerEngine(seed, tier);
  const D = runDigest(e);
  const post = { geom: geometryDigest(), towers: await towerDigest() };
  const sha = createHash("sha256").update(D.perTick.join("\n")).digest("hex");
  console.log(J({ mode: child, navBefore, pre, status, post, perTickSha: sha, ticks: D.ticks, winner: D.winner, endT: D.endT, final: D.final, perf: !!e._perfV27 }));
  process.exit(0);
}

// ── main ──
const parts = (val("part") ?? "W,A,B,C").split(",").map((s) => s.trim().toUpperCase());
const nSeeds = val("seeds") ? Number(val("seeds")) : DEV_SEEDS.length;
const t0 = Date.now();
const rows = [];
const ck = (name, pass, info = "") => { rows.push({ name, pass: !!pass }); console.log(`${pass ? "✅" : "❌"} ${name}${info ? "　" + (typeof info === "string" ? info : J(info)) : ""}`); return !!pass; };
const searches = () => NAV.navPerfV27Stats().searches;

if (parts.includes("A")) {
  const { loadHarness, runItem, compareRun } = await import("../v26r/v26r_golden.mjs");
  const PLAN = "review/moba-v26-readiness/plans/v26r_golden_plan.json", FIXTURE = "tools/fixtures/v26r_golden_3fd86223.json";
  const MAP = { "balanceTool.v26": "balanceTool.v27", "career.v26": "career.v27" };
  const planText = fs.readFileSync(path.join(ROOT, PLAN), "utf8"), plan = JSON.parse(planText);
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, FIXTURE), "utf8"));
  ck("A0 計畫檔 sha256＝fixture 的 planSha256（v26 fixture、18 項）", createHash("sha256").update(planText).digest("hex") === fx.planSha256 && fx.itemOrder?.length === 18 && fx.simVersion === "moba-sim.v26");
  await loadHarness(fx.toolEnv ?? "parity");
  for (const p of plan.items) {
    const it = { ...p, rulesetId: MAP[p.rulesetId] ?? p.rulesetId };
    const isV27 = it.rulesetId !== p.rulesetId;
    const s0 = searches();
    const b = await runItem(it);
    const used = searches() - s0;
    const a = fx.items[p.id];
    const c = compareRun(a, b);
    const beh = c.differentFields.filter((f) => !(isV27 && ["setupHash", "rulesetId"].includes(f)));
    const extra = ["kills", "gold"].filter((f) => J(a[f]) !== J(b[f]));
    const pass = c.firstDifferentTick === -1 && beh.length === 0 && extra.length === 0 && (isV27 ? (used > 0 && b.simVersion === "moba-sim.v27") : used === 0);
    ck(`A ${p.id} ${isV27 ? `${p.rulesetId}→${it.rulesetId}（最佳化）` : `${it.rulesetId}（對照）`} seed=${p.seed}：${c.ticksCompared} tick 逐格＝v26 fixture；findPathV27 呼叫 ${used} 次`,
      pass, pass ? `ticks=${b.ticks} ${b.winner} final=${b.final}` : { first: c.firstDifferentTick, fields: [...beh, ...extra], used, sim: b.simVersion });
  }
}

if (parts.includes("W")) {
  const e27 = await careerEngine(283601, "low", "career.v27");
  const d = Object.getOwnPropertyDescriptor(e27, "_perfV27");
  const others = [];
  for (const rs of ["career.v20", "career.v24", "career.v26"]) { const e = await careerEngine(283601, "low", rs); others.push({ rs, has: Object.prototype.hasOwnProperty.call(e, "_perfV27"), safeRoute: !!e._safeRouteV23 }); }
  ck("W 接線：career.v27 引擎 _perfV27＝true 且不可列舉（不進 digest）；career.v20／v24／v26 引擎沒有這個屬性（走原本的函式）",
    d && d.value === true && d.enumerable === false && d.writable === true && !Object.keys(e27).includes("_perfV27") && !!e27._safeRouteV23 && others.every((o) => !o.has),
    J({ v27: d ? { value: d.value, enumerable: d.enumerable } : null, others }));
}

if (parts.includes("B")) {
  let i = 0;
  for (const seed of DEV_SEEDS.slice(0, nSeeds)) {
    const tier = TIERS[i++ % 3];
    const eA = await careerEngine(seed, tier);
    const s0 = searches();
    const A = runDigest(eA);
    const usedA = searches() - s0, cacheA = !!eA._tmirV27;
    const eB = await careerEngine(seed, tier);
    eB._perfV27 = false;                                    // research switch: same v27 engine, original functions
    const s1 = searches();
    const B = runDigest(eB);
    const usedB = searches() - s1, cacheB = !!eB._tmirV27;
    const c = cmp(A, B);
    const plans = (eA.routeObs?.blue?.pathPlans ?? 0) + (eA.routeObs?.red?.pathPlans ?? 0);
    //  MOBA Foundation Recovery (2026-12-01): _navMove and the tower-edge / retreat helpers now also call findPathV27 under _perfV27, so the
    //  phase-2 upper bound (usedA <= pathPlans) no longer holds. Replaced by: every safe-route plan AND every _navMove search went through
    //  findPathV27 (usedA >= pathPlans + navStats.pathCalls; helper searches outside pathPlans add the rest), and the forced run made the
    //  same number of plans / nav searches with 0 findPathV27 calls. The per-tick digest identity is unchanged.
    const navA = eA.navStats?.pathCalls ?? 0, navB = eB.navStats?.pathCalls ?? 0, plansB = (eB.routeObs?.blue?.pathPlans ?? 0) + (eB.routeObs?.red?.pathPlans ?? 0);
    const pass = c.identical && eA._perfV27 === true && eB._perfV27 === false && navA > 0 && usedA >= plans + navA && navA === navB && plans === plansB && cacheA && usedB === 0 && !cacheB;
    ck(`B seed=${seed} ${tier}：最佳化＝強制舊函式，${c.n} tick 逐格相同；findPathV27 ${usedA} 次（≥ pathPlans ${plans}＋navMove ${navA}：安全路線、navMove、塔邊／撤退輔助函式都走 v27）；兩組 plans／navMove 次數相同；強制組 0 次`,
      pass, pass ? `ticks=${A.ticks} ${A.winner} final=${A.final}` : { first: c.first, fields: c.fields, usedA, plans, navA, navB, plansB, cacheA, usedB, cacheB });
  }
}

if (parts.includes("C")) {
  const run = (mode) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), `--child=${mode}`, `--seed=${C_SEED}`, `--tier=${C_TIER}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 }).trim().split("\n").pop());
  const cold = run("cold"), pw = run("prewarm"), part = run("partial");
  const ALL = ["navShapes", "towers", "navField", "navStructures", "navCells"];
  ck(`C1 預熱前 det.v2 導航快取不存在（三個行程都是冷的）；預熱後開戰前已建好`, !cold.navBefore && !pw.navBefore && !part.navBefore && pw.pre?.navReady === true && part.pre?.navReady === true,
    J({ cold: cold.navBefore, pw: pw.navBefore, part: part.navBefore, pwReady: pw.pre?.navReady, partReady: part.pre?.navReady }));
  ck(`C2 完整預熱：5 段依序各跑一次（${ALL.join(" → ")}），段間讓出；finish 不重跑`,
    pw.status.asyncDone === true && J(pw.status.ranBeforeFinish) === J(ALL) && J(pw.status.after.ran) === J(ALL) && pw.status.after.done, J(pw.status));
  ck(`C3 部分預熱（2 段後「立即開戰」）：finish 同步跑完剩下 3 段，每段恰好一次`,
    part.status.asyncDone === false && J(part.status.ranBeforeFinish) === J(ALL.slice(0, 2)) && J(part.status.after.ran) === J(ALL) && part.status.after.done, J(part.status));
  ck(`C4 快取逐值相同：冷建（開戰時建）＝完整預熱＝部分預熱後 finish（nav L/T/F/structures＋結構格、塔位）`,
    cold.post.geom === pw.pre.geom && pw.pre.geom === pw.post.geom && cold.post.geom === part.pre.geom && cold.post.towers === pw.pre.towers && cold.post.towers === part.pre.towers && pw.post.towers === pw.pre.towers,
    J({ geom: [cold.post.geom, pw.pre.geom, part.pre.geom], towers: [cold.post.towers, pw.pre.towers, part.pre.towers] }));
  ck(`C5 career.v27 seed=${C_SEED} ${C_TIER}：冷／預熱／部分預熱 三個行程逐 tick digest 相同（sha256 of ${cold.ticks + 1} 格）`,
    cold.perf && pw.perf && part.perf && cold.perTickSha === pw.perTickSha && cold.perTickSha === part.perTickSha && cold.final === pw.final && cold.ticks === pw.ticks && cold.winner === part.winner,
    J({ cold: cold.perTickSha.slice(0, 16), pw: pw.perTickSha.slice(0, 16), part: part.perTickSha.slice(0, 16), ticks: [cold.ticks, pw.ticks, part.ticks] }));
}

// ── NEG ──
{
  const a = { perTick: ["a", "b", "c"], ticks: 2, winner: "blue", endT: 1, final: "c", kills: [1, 2], gold: [3, 4] };
  const r1 = cmp(a, { ...a, perTick: ["a", "x", "c"] }), r2 = cmp(a, { ...a, perTick: ["a", "b"] }), r3 = cmp(a, { ...a, gold: [3, 5] }), r0 = cmp(a, { ...a });
  ck("NEG 比對器：未改 ⇒ 相同；改一格 ⇒ FAIL@1；少一格 ⇒ FAIL@2；改 gold ⇒ FAIL", r0.identical && !r1.identical && r1.first === 1 && !r2.identical && r2.first === 2 && !r3.identical && r3.fields.includes("gold"));
}

const passN = rows.filter((r) => r.pass).length, all = passN === rows.length;
const partial = parts.length < 4 || nSeeds < DEV_SEEDS.length;
console.log(`\n（${Math.round((Date.now() - t0) / 1000)} 秒${partial ? `；部分執行 --part=${parts.join(",")} --seeds=${nSeeds}` : ""}）`);
console.log(`check_perf_equiv：${passN}/${rows.length} ${all ? "PASS" : "FAIL"}${partial ? "（部分）" : ""}`);
process.exit(all ? 0 : 1);
