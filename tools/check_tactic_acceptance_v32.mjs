#!/usr/bin/env node
// ============================================================================
//  tools/check_tactic_acceptance_v32.mjs — self-test of the tactic acceptance contract v3.2 judge (tools/lib/tactic_acceptance_v32.mjs) on SYNTHETIC
//  data only (Sprint 2A Recovery, 2026-11-27). No measurement data is read, no match is simulated.
//
//  V1  version; v3.1 functions and THRESHOLDS are re-exported by identity (reused, not copied)
//  V2  MMI formula                                   V3  sample-size formula: numeric examples, ρ floor, ×3 rounding, cap, underpowered
//  V4  PM-1 IMPROVED / WORSE / INC; lower > 0 but point < MMI ⇒ not IMPROVED; 97.5% wider than 95%
//  V5  PM-1 data integrity: duplicate (seed, tier) throws; incomplete seed / registered-n mismatch / empty ⇒ INC
//  V6  S5-abs rule (a): every off-arm layer PASS; missing layer or empty pairs ⇒ INC (not PASS)
//  V7  S5-abs rule (b): cand FAIL + base PASS ⇒ FAIL; base also FAIL ⇒ flagged, not blocking; S5-rel WORSE ⇒ FAIL; S5-rel INC ⇒ INC
//  V8  S2-A (T/A; ≥ 60 starts; lower ≥ 0.65 inclusive; N report only)        V9  S6 vs off (lower ≥ −1.0 inclusive) and X1
//  V10 L1 (hidden end = 0; unknown visibility fails)                          V11 stress E7 / E2 / E3 and incompleteness ⇒ INC
//  V12 mechanism G2–G5 thresholds and minimum samples; G1 report only
//  V13 sample insufficient ⇒ INCONCLUSIVE across the board (activity 99, S2-A 59, G 19, expected class absent)
//  V14 absoluteQuality now includes S2-A and S6 (v3.1 judgeContract would have passed); report-only fields do not change verdicts
//  V15 classification consistency vs declared template fields ⇒ stopAskOwner on any mismatch
//  V16 conclusion levels: all met ⇒ GO; perf not met ⇒ ④ false while ③ true; missing items listed
//  V17 determinism        V18 v3.1 files unchanged (sha256 = git HEAD = pinned)        V19 no src/ file imports the v3.2 judge
//  V20 S6 own-camp NI judges own camps only; own + enemy total reported only
//  Owner decisions (TODO_OWNER, 2026-11-27 主對話決定，記於 review/sprint2a-recovery/03_執行紀錄.md) are covered by V3 (cap / underpowered > 2001),
//  V6 (S5-abs minimum 100 pairs, otherwise v3.1 unchanged), V8 (S2-A degenerate ⇒ INC is unchanged), V14 (S6 vs off per layer), V20 (own camps).
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as T from "./lib/tactic_acceptance_v32.mjs";
import * as T31 from "./lib/tactic_acceptance_v31.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = []; const ck = (name, ok, info = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + info : ""}`); };
const J = (o) => JSON.stringify(o);
const throws = (f) => { try { f(); return false; } catch { return true; } };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const t0 = Date.now();

//  synthetic builders ------------------------------------------------------
/** nSeeds seeds × perSeed side-matches of one posture. dep/arr(seedIndex, sideIndex). */
const sides = (posture, nSeeds, perSeed, dep, arr = dep, seed0 = 900000) => {
  const out = [];
  for (let s = 0; s < nSeeds; s++) for (let i = 0; i < perSeed; i++) out.push({ seed: seed0 + s, matchId: `m${s}_${i >> 1}`, side: i % 2 ? "red" : "blue", posture, departures: dep(s, i), arrived: arr(s, i) });
  return out;
};
/** n pairs, 2 per seed. Fields may be constants or f(i). */
const pairs = (n, f, seed0 = 800000) => Array.from({ length: n }, (_, i) => {
  const v = (x) => (typeof x === "function" ? x(i) : x), o = { seed: seed0 + (i >> 1) };
  for (const [k, x] of Object.entries(f)) o[k] = v(x);
  return o;
});
const safePairs = (n = 200, extra = {}) => pairs(n, { deathsDiff: 0.2, towerDeathsDiff: 0.05, campsDiff: 0, ...extra });
/** PM-1 records: nSeeds × 3 tiers; dFn(seedIndex, tierIndex) ⇒ cand − base (base fixed at 1). */
const pm1Recs = (nSeeds, dFn, seed0 = 284001) => {
  const out = [];
  for (let s = 0; s < nSeeds; s++) ["low", "mid", "high"].forEach((tier, t) => out.push({ seed: seed0 + 2 * s, tier, base: 1, cand: 1 + dFn(s, t) }));
  return out;
};
/** A healthy career layer: T blue sides (C1 0.5, C2 0.5, arrival 0.8 of 1 per departing side…), N red sides, safe off pairs. */
const goodCareerLayer = () => ({
  expectedClasses: ["T", "N"],
  sides: [
    ...sides("auto", 120, 2, (s, i) => (i === 0 ? 1 : (s % 2 ? 1 : 0)), (s, i) => (i === 0 ? 1 : (s % 2 ? 1 : 0)), 700000),
    ...sides(null, 120, 2, () => 0, () => 0, 710000),
  ].map((r, i) => ({ ...r, matchId: `c${i}` })),
  offPairs: safePairs(240),
});
const goodToolLayer = () => ({
  expectedClasses: ["T", "A"],
  sides: [...sides("auto", 60, 2, (s, i) => (i === 0 ? 1 : 0), (s, i) => (i === 0 ? 1 : 0), 720000), ...sides("aggressive", 60, 2, () => 1, () => 1, 730000)].map((r, i) => ({ ...r, matchId: `t${i}` })),
  offPairs: safePairs(240),
});

// V1 ------------------------------------------------------------------------
ck("V1 版本 tactic-acceptance.v3.2；v3.1 的 intentClassOf／classifyRecords／clusterBootstrap／judgeActivity／judgeS5Abs／judgeS5Rel／THRESHOLDS 以同一個物件重用（不是複製）",
  T.TACTIC_ACCEPTANCE_VERSION === "tactic-acceptance.v3.2"
    && ["intentClassOf", "classifyRecords", "clusterBootstrap", "judgeActivity", "judgeS5Abs", "judgeS5Rel", "THRESHOLDS"].every((k) => T[k] === T31[k]),
  J({ version: T.TACTIC_ACCEPTANCE_VERSION }));

// V2 MMI --------------------------------------------------------------------
const mm = { a: T.mmiOf(0), b: T.mmiOf(0.10), c: T.mmiOf(0.16), d: T.mmiOf(0.40), e: T.mmiOf(1.0) };
ck("V2 MMI＝max(0.04, 0.25×基準平均)：0⇒0.04、0.10⇒0.04、0.16⇒0.04（交界）、0.40⇒0.10、1.0⇒0.25；負值／非數值丟錯",
  mm.a === 0.04 && mm.b === 0.04 && mm.c === 0.04 && near(mm.d, 0.10) && mm.e === 0.25 && throws(() => T.mmiOf(-0.1)) && throws(() => T.mmiOf(NaN)), J(mm));

// V3 sample size ------------------------------------------------------------
const ss1 = T.sampleSizeFor({ sigma: 0.30, rho: 0, mmi: 0.04 });        // raw 1069.3 ⇒ floor 1200
const ss2 = T.sampleSizeFor({ sigma: 0.30, rho: 0.2, mmi: 0.035 });     // raw 1955.29 ⇒ 1956 (652 seeds)
const ss3 = T.sampleSizeFor({ sigma: 0.40, rho: 0.5, mmi: 0.04 });      // raw 3801.96 ⇒ cap 2001, underpowered
const ssNeg = T.sampleSizeFor({ sigma: 0.30, rho: -0.3, mmi: 0.04 });   // ρ floored at 0 ⇒ same as ss1
const K = (2.241 + 0.842) ** 2 * 2, sigFor = (raw) => Math.sqrt((raw * 0.04 ** 2) / K);
const ss2000 = T.sampleSizeFor({ sigma: sigFor(2000.5), rho: 0, mmi: 0.04 });   // raw ≈ 2000.5 ⇒ n 2001, NOT underpowered (decision: > 2001 only)
const ss2001 = T.sampleSizeFor({ sigma: sigFor(2001.0), rho: 0, mmi: 0.04 });   // raw ≈ 2001.0 ⇒ n 2001, not underpowered (boundary)
const ss2002 = T.sampleSizeFor({ sigma: sigFor(2001.5), rho: 0, mmi: 0.04 });   // raw ≈ 2001.5 ⇒ n 2001, underpowered
const exp1 = (2.241 + 0.842) ** 2 * 2 * 0.09 / 0.0016, exp2 = (2.241 + 0.842) ** 2 * 2 * 0.09 * 1.4 / 0.035 ** 2, exp3 = (2.241 + 0.842) ** 2 * 2 * 0.16 * 2 / 0.0016;
ck("V3 樣本量 n＝(2.241+0.842)²×2σ²(1−0)×(1+2ρ)／MMI²：σ0.30 ρ0 MMI0.04 ⇒ 1069.3→1200；σ0.30 ρ0.2 MMI0.035 ⇒ 1955.3→1956（3 的倍數）；σ0.40 ρ0.5 ⇒ 3802→上限 2001 且「檢定力不足」；計算值 2000.5 ⇒ 2001 且**不是**檢定力不足、2001.5 ⇒ 檢定力不足（決定 4：> 2001 才標）；ρ<0 取 0",
  near(ss1.raw, exp1) && ss1.n === 1200 && !ss1.underpowered && near(ss2.raw, exp2) && ss2.n === 1956 && ss2.seeds === 652 && !ss2.underpowered
    && near(ss3.raw, exp3) && ss3.n === 2001 && ss3.underpowered && ss3.capped && ssNeg.rhoUsed === 0 && ssNeg.n === 1200 && near(ssNeg.raw, ss1.raw)
    && throws(() => T.sampleSizeFor({ sigma: 0.3, rho: 0, mmi: 0 }))
    && ss2000.raw > 2000 && ss2000.raw < 2001 && ss2000.n === 2001 && !ss2000.underpowered
    && Math.abs(ss2001.raw - 2001) < 1e-6 && ss2001.n === 2001 && (ss2001.raw > 2001) === ss2001.underpowered
    && ss2002.raw > 2001 && ss2002.n === 2001 && ss2002.underpowered,
  J({ ss2000: [ss2000.raw.toFixed(3), ss2000.n, ss2000.underpowered], ss2002: [ss2002.raw.toFixed(3), ss2002.n, ss2002.underpowered], ss1: [ss1.raw.toFixed(2), ss1.n], ss2: [ss2.raw.toFixed(2), ss2.n], ss3: [ss3.raw.toFixed(2), ss3.n, ss3.underpowered], ssNeg: ssNeg.n }));

// V4 PM-1 verdicts ----------------------------------------------------------
const MMI = 0.04;
const pmImp = T.judgePm1(pm1Recs(400, (s, t) => (s % 5 === 0 && t === 0 ? 1 : 0)), { mmi: MMI, plannedN: 1200 });      // mean 0.0667
const pmSmall = T.judgePm1(pm1Recs(400, (s, t) => (s % 10 === 0 && t === 0 ? 1 : 0)), { mmi: MMI, plannedN: 1200 });   // mean 0.0333, lower > 0
const pmWorse = T.judgePm1(pm1Recs(400, (s, t) => (s % 5 === 0 && t === 0 ? -1 : 0)), { mmi: MMI });                    // mean −0.0667
const pmInc = T.judgePm1(pm1Recs(400, (s, t) => (t === 0 ? (s % 2 ? 1 : -1) : 0)), { mmi: MMI });                       // mean 0, straddles
const diffs95 = T.clusterBootstrap(pm1Recs(400, (s, t) => (s % 5 === 0 && t === 0 ? 1 : 0)).map((r) => ({ seed: r.seed, d: r.cand - r.base })),
  (rs) => rs.reduce((a, r) => a + r.d, 0) / rs.length, { level: 0.95 });
ck("V4 PM-1：下界>0 且點估計≥MMI ⇒ IMPROVED；上界<0 ⇒ WORSE；跨 0 ⇒ INCONCLUSIVE；**下界>0 但點估計<MMI ⇒ 不是 IMPROVED**（INC）；區間為 97.5%（比同資料 95% 寬）",
  pmImp.verdict === "IMPROVED" && pmImp.lower > 0 && pmImp.point >= MMI
    && pmSmall.lower > 0 && pmSmall.point < MMI && pmSmall.verdict === "INCONCLUSIVE"
    && pmWorse.verdict === "WORSE" && pmWorse.upper < 0 && pmInc.verdict === "INCONCLUSIVE" && pmInc.lower < 0 && pmInc.upper > 0
    && pmImp.level === 0.975 && pmImp.reps === 2000 && pmImp.lower <= diffs95.lower && pmImp.upper >= diffs95.upper && (pmImp.upper - pmImp.lower) > (diffs95.upper - diffs95.lower),
  J({ imp: [pmImp.point.toFixed(4), pmImp.lower.toFixed(4), pmImp.upper.toFixed(4)], small: [pmSmall.point.toFixed(4), pmSmall.lower.toFixed(4), pmSmall.verdict],
    worse: pmWorse.upper.toFixed(4), inc: [pmInc.lower.toFixed(4), pmInc.upper.toFixed(4)], ci95: [diffs95.lower.toFixed(4), diffs95.upper.toFixed(4)] }));

// V5 PM-1 integrity ---------------------------------------------------------
const base5 = pm1Recs(400, (s, t) => (s % 5 === 0 && t === 0 ? 1 : 0));
const pmDup = throws(() => T.judgePm1([...base5, base5[0]], { mmi: MMI }));
const pmIncomplete = T.judgePm1(base5.slice(1), { mmi: MMI });
const pmPlanned = T.judgePm1(base5, { mmi: MMI, plannedN: 1203 });
const pmEmpty = T.judgePm1([], { mmi: MMI });
const pmNoMmi = throws(() => T.judgePm1(base5, {})), pmBadTier = throws(() => T.judgePm1([{ seed: 1, tier: "ultra", cand: 1, base: 1 }], { mmi: MMI }));
const pmW = T.judgePm1(base5.map((r) => ({ ...r, candWeighted: r.cand * 2, baseWeighted: r.base * 2 })), { mmi: MMI });
ck("V5 PM-1 資料完整性：同一 (seed, tier) 重複 ⇒ 丟錯；有 seed 缺層 ⇒ INC；場數≠登記 n ⇒ INC；0 筆 ⇒ INC；沒給 MMI／未知層 ⇒ 丟錯；加權版只報、不影響判定",
  pmDup && pmIncomplete.verdict === "INCONCLUSIVE" && pmPlanned.verdict === "INCONCLUSIVE" && pmEmpty.verdict === "INCONCLUSIVE" && pmNoMmi && pmBadTier
    && pmW.verdict === pmImp.verdict && pmW.point === pmImp.point && pmW.weighted_reportOnly && near(pmW.weighted_reportOnly.point, 2 * pmImp.point),
  J({ incomplete: pmIncomplete.reason, planned: pmPlanned.reason, empty: pmEmpty.reason }));

// V6 S5-abs rule (a) --------------------------------------------------------
const s5pass = T.judgeS5AbsV32(safePairs()), s5fail = T.judgeS5AbsV32(safePairs(200, { towerDeathsDiff: 0.4 })), s5empty = T.judgeS5AbsV32([]);
const s5n99 = T.judgeS5AbsV32(safePairs(99)), s5n100 = T.judgeS5AbsV32(safePairs(100)), s5n99fail = T.judgeS5AbsV32(safePairs(99, { towerDeathsDiff: 0.9 }));
//  100 pairs whose death interval straddles +1.0 (seeds alternate +1.6 / +0.4, mean 1.0): v3.1 rule unchanged ⇒ FAIL, not INC
const s5cross = T.judgeS5AbsV32(pairs(100, { deathsDiff: (i) => ((i >> 1) % 2 ? 1.6 : 0.4), towerDeathsDiff: 0, campsDiff: 0 }));
const rA5 = T.s5AbsRuleA({ career: s5pass, tool: s5n99 });
const rA1 = T.s5AbsRuleA({ career: s5pass, tool: s5pass }), rA2 = T.s5AbsRuleA({ career: s5pass, tool: s5fail }), rA3 = T.s5AbsRuleA({ career: s5pass }), rA4 = T.s5AbsRuleA({ career: s5pass, tool: s5empty });
ck("V6 S5-abs (a)：生涯、工具兩層都 PASS ⇒ PASS；任一層 FAIL ⇒ FAIL；缺一層 ⇒ INC；某層 0 筆（INC）⇒ INC（INC 不算 PASS）；決定 3：配對邊場 99 ⇒ INC（即使數值會 PASS 或 FAIL）、100 ⇒ 照 v3.1 判；樣本足夠時區間跨越 +1.0 ⇒ FAIL（不另加跨越就 INC）",
  s5n99.verdict === "INCONCLUSIVE" && s5n99fail.verdict === "INCONCLUSIVE" && s5n100.verdict === "PASS" && s5cross.verdict === "FAIL" && s5cross.deaths.lower < 1.0 && s5cross.deaths.upper > 1.0
    && rA5.verdict === "INCONCLUSIVE" && T.THRESHOLDS_V32.S5absMinPairs === 100 &&
  rA1.verdict === "PASS" && rA2.verdict === "FAIL" && rA3.verdict === "INCONCLUSIVE" && rA4.verdict === "INCONCLUSIVE" && s5empty.verdict === "INCONCLUSIVE" && rA4.missing.length === 1,
  J({ n99: s5n99.reason, n100: s5n100.verdict, cross: [s5cross.verdict, s5cross.deaths.lower.toFixed(3), s5cross.deaths.upper.toFixed(3)], a2: rA2.missing, a5: rA5.missing }));

// V7 S5-abs rule (b) --------------------------------------------------------
const relNI = T.judgeS5Rel(safePairs(200, { deathsDiff: 0.1, towerDeathsDiff: 0.02 })), relWorse = T.judgeS5Rel(safePairs(200, { deathsDiff: 0.8 }));
const relInc = T.judgeS5Rel(pairs(200, { deathsDiff: (i) => ((i >> 1) % 2 ? 1.3 : -0.4), towerDeathsDiff: 0, campsDiff: 0 }));
const L = (cand, base, rel) => ({ cand, base, rel });
const rB = {
  ok: T.s5AbsRuleB({ career: L(s5pass, s5pass, relNI), tool: L(s5pass, s5pass, relNI) }),
  candFailBasePass: T.s5AbsRuleB({ career: L(s5fail, s5pass, relNI), tool: L(s5pass, s5pass, relNI) }),
  bothFail: T.s5AbsRuleB({ career: L(s5fail, s5fail, relNI), tool: L(s5pass, s5pass, relNI) }),
  relWorse: T.s5AbsRuleB({ career: L(s5pass, s5pass, relWorse), tool: L(s5pass, s5pass, relNI) }),
  relInc: T.s5AbsRuleB({ career: L(s5pass, s5pass, relInc), tool: L(s5pass, s5pass, relNI) }),
  candInc: T.s5AbsRuleB({ career: L(s5empty, s5fail, relNI), tool: L(s5pass, s5pass, relNI) }),
  missing: T.s5AbsRuleB({ career: L(s5pass, s5pass, relNI) }),
  baseSmall: T.s5AbsRuleB({ career: L(s5fail, s5n99fail, relNI), tool: L(s5pass, s5pass, relNI) }),
};
ck("V7 S5-abs (b)：候選 FAIL 且基準 PASS ⇒ FAIL；基準同樣 FAIL ⇒ 標「基準同樣 FAIL」、不擋；S5-rel 陣亡 WORSE ⇒ FAIL；S5-rel INC ⇒ INC（不算 NI）；候選 INC ⇒ INC；缺層 ⇒ INC",
  rB.ok.verdict === "PASS" && rB.candFailBasePass.verdict === "FAIL" && rB.bothFail.verdict === "PASS" && rB.bothFail.perLayer.career.baseSameFail === true
    && rB.ok.perLayer.career.baseSameFail === false && rB.relWorse.verdict === "FAIL" && relInc.parts.deaths === "INCONCLUSIVE" && rB.relInc.verdict === "INCONCLUSIVE"
    && rB.candInc.verdict === "INCONCLUSIVE" && rB.missing.verdict === "INCONCLUSIVE" && rB.baseSmall.verdict === "INCONCLUSIVE" && rB.baseSmall.perLayer.career.baseSameFail === false,
  J(Object.fromEntries(Object.entries(rB).map(([k, v]) => [k, v.verdict]))));

// V8 S2-A -------------------------------------------------------------------
const s2aOk = T.judgeS2A("T", sides("auto", 60, 1, () => 1, () => 1));                          // 60 starts, all arrive
const s2a59 = T.judgeS2A("T", sides("auto", 59, 1, () => 1, () => 1));                          // 59 starts ⇒ INC
const s2aEdge = T.judgeS2A("T", sides("auto", 30, 1, () => 20, () => 13));                      // exactly 0.65 everywhere
const s2aLow = T.judgeS2A("A", sides("allin", 40, 2, () => 1, (s, i) => (i === 0 ? 1 : 0)));    // 0.5
const s2aMix = T.judgeS2A("T", sides("auto", 40, 4, () => 1, (s, i) => (s % 2 ? 1 : i === 0 ? 1 : 0))); // 0.625, seeds 1.0 / 0.25 ⇒ straddles 0.65
const s2aN = T.judgeS2A("N", sides(null, 60, 1, () => 1, () => 0));
const s2aCap = T.judgeS2A("T", sides("auto", 60, 1, () => 1, () => 5));                        // arrived capped at departures
ck("V8 S2-A（T／A 類）：出發 60 且下界≥0.65 ⇒ PASS；59 次 ⇒ INC；恰好 0.65 ⇒ PASS（含等號）；0.5 ⇒ FAIL；跨 0.65 ⇒ INC；N 類只報；到達數上限＝出發數",
  s2aOk.verdict === "PASS" && s2a59.verdict === "INCONCLUSIVE" && s2aEdge.verdict === "PASS" && s2aEdge.ci.lower === 0.65 && s2aLow.verdict === "FAIL"
    && s2aMix.verdict === "INCONCLUSIVE" && s2aN.verdict === "REPORT_ONLY" && s2aCap.value === 1 && throws(() => T.judgeS2A("T", sides(null, 5, 1, () => 1))),
  J({ ok: s2aOk.verdict, n59: s2a59.reason, edge: s2aEdge.ci.lower, low: s2aLow.ci.upper, mix: [s2aMix.ci.lower, s2aMix.ci.upper], N: s2aN.verdict }));

// V9 S6 vs off, X1 ----------------------------------------------------------
const s6edge = T.judgeS6Abs(pairs(200, { campsDiff: -1.0 })), s6fail = T.judgeS6Abs(pairs(200, { campsDiff: -1.2 }));
const s6inc = T.judgeS6Abs(pairs(200, { campsDiff: (i) => ((i >> 1) % 2 ? 0 : -2) })), s6empty = T.judgeS6Abs([]);
const x1ok = T.judgeX1(pairs(200, { deathsDiff: 0.5, campsDiff: -0.5 })), x1d = T.judgeX1(pairs(200, { deathsDiff: 1.1, campsDiff: 0 })), x1c = T.judgeX1(pairs(200, { deathsDiff: 0, campsDiff: -1.1 })), x1e = T.judgeX1([]);
ck("V9 S6 對 off：下界＝−1.0 ⇒ PASS（含等號）；−1.2 ⇒ FAIL；跨 −1.0 ⇒ INC；0 筆 ⇒ INC。X1：陣亡上界>+1.0 或營地下界<−1.0 ⇒ STOP_SIGNAL，否則 OK；0 筆 ⇒ INC",
  s6edge.verdict === "PASS" && s6fail.verdict === "FAIL" && s6inc.verdict === "INCONCLUSIVE" && s6empty.verdict === "INCONCLUSIVE"
    && x1ok.verdict === "OK" && x1d.verdict === "STOP_SIGNAL" && x1c.verdict === "STOP_SIGNAL" && x1e.verdict === "INCONCLUSIVE",
  J({ s6: [s6edge.verdict, s6fail.verdict, s6inc.verdict], x1: [x1ok.verdict, x1d.verdict, x1c.verdict, x1e.verdict] }));

// V10 L1 --------------------------------------------------------------------
const l1ok = T.judgeL1([{ endReason: "captured", endVisible: false }, { endReason: "lost_race", endVisible: true }, { endReason: "stolen", endVisible: true }]);
const l1hid = T.judgeL1([{ endReason: "seen_dead", endVisible: false }]), l1unk = T.judgeL1([{ endReason: "respawn_missed" }]), l1none = T.judgeL1(undefined);
ck("V10 L1：因營地結束的出發全部看得見 ⇒ PASS（非營地結束原因不計）；1 次看不見卻結束 ⇒ FAIL；可見性未知 ⇒ FAIL；沒給資料 ⇒ INC",
  l1ok.verdict === "PASS" && l1ok.campEnds === 2 && l1hid.verdict === "FAIL" && l1hid.hiddenEnds === 1 && l1unk.verdict === "FAIL" && l1none.verdict === "INCONCLUSIVE",
  J({ ok: l1ok, hid: l1hid.verdict, unk: l1unk.verdict }));

// V11 stress ----------------------------------------------------------------
const st = (o) => T.judgeStress({ effectiveSeeds: 75, combos: 8, finished: 600, blueWins: 300, injected: 600, noWaveHits: 0, ...o });
const stOk = st({}), stE7 = st({ blueWins: 400 }), stE7inc = st({ blueWins: 330 }), stE2 = st({ finished: 560, blueWins: 280 }), stE3 = st({ noWaveHits: 1 }), stIncomplete = st({ effectiveSeeds: 74 });
ck("V11 壓力：E7 Wilson 落在 [0.42, 0.58] ⇒ PASS、0.667 ⇒ FAIL、跨邊界 ⇒ INC；E2 完賽下界≥0.97（560/600 ⇒ FAIL）；E3 noWave＝0；有效 seed 不是 75 ⇒ 全部 INC",
  stOk.verdict === "PASS" && stE7.E7.verdict === "FAIL" && stE7inc.E7.verdict === "INCONCLUSIVE" && stE2.E2.verdict === "FAIL" && stE3.E3.verdict === "FAIL" && stE3.verdict === "FAIL"
    && stIncomplete.verdict === "INCONCLUSIVE" && stIncomplete.E7.verdict === "INCONCLUSIVE" && !stIncomplete.complete,
  J({ ok: stOk.E7.ci.map((x) => x.toFixed(3)), e7inc: stE7inc.E7.ci.map((x) => x.toFixed(3)), e2: stE2.E2.ci.map((x) => x.toFixed(3)) }));

// V12 mechanism -------------------------------------------------------------
const goodDuo = { planned: 100, gathered: 40, leaderArrived: 80, bothArrived: 70, timeout: 5, released: 5, stuck: 2, partnerMaxSec: 90, leaderHoldMaxSec: 15 };
const okStarts = [{ endReason: "lost_race", endVisible: true }];
const mOk = T.judgeMechanism(goodDuo, okStarts), mG2 = T.judgeMechanism({ ...goodDuo, bothArrived: 30 }, okStarts), mG3 = T.judgeMechanism({ ...goodDuo, timeout: 30, released: 10 }, okStarts);
const mG4 = T.judgeMechanism({ ...goodDuo, stuck: 20 }, okStarts), mG5 = T.judgeMechanism({ ...goodDuo, leaderHoldMaxSec: 16 }, okStarts), mG5na = T.judgeMechanism({ ...goodDuo, partnerMaxSec: undefined }, okStarts);
const mL1 = T.judgeMechanism(goodDuo, [{ endReason: "stolen", endVisible: false }]);
ck("V12 機制層：G2≥0.60、G3≤0.25、G4≤0.10、G5（隊友≤100 秒、帶隊者等待≤15 秒）、L1＝0 全過 ⇒ PASS；各自違反 ⇒ FAIL；G5 沒資料 ⇒ INC；G1 0.40 只報、不擋",
  mOk.verdict === "PASS" && mOk.G1.reportOnly && mOk.G1.verdict === "FAIL" && mG2.G2.verdict === "FAIL" && mG2.verdict === "FAIL" && mG3.G3.verdict === "FAIL"
    && mG4.G4.verdict === "FAIL" && mG5.G5.verdict === "FAIL" && mG5na.G5.verdict === "INCONCLUSIVE" && mG5na.verdict === "INCONCLUSIVE" && mL1.verdict === "FAIL",
  J({ ok: ["G2", "G3", "G4", "G5", "L1"].map((g) => mOk[g].verdict), G1: mOk.G1.verdict }));

// V13 sample insufficient ---------------------------------------------------
const act99 = T.judgeActivity("T", sides("auto", 9, 11, (s, i) => (i < 5 ? 1 : 0)));
const g19 = T.judgeMechanism({ ...goodDuo, planned: 19 }, okStarts), g2n9 = T.judgeMechanism({ ...goodDuo, leaderArrived: 9, bothArrived: 9 }, okStarts);
const toolNoA = { ...goodToolLayer(), sides: goodToolLayer().sides.filter((r) => r.posture !== "aggressive") };   // A expected but absent
const layNoA = T.judgeLayerAbsolute("tool", toolNoA);
ck("V13 樣本不足 ⇒ INCONCLUSIVE：活躍度 99 邊場、S2-A 59 次出發、雙人出發 19（G1～G4 全 INC）、G2 帶隊者到場 9、計畫要求的 A 類完全沒出現 ⇒ 該層不是 PASS",
  act99.verdict === "INCONCLUSIVE" && s2a59.verdict === "INCONCLUSIVE" && ["G1", "G2", "G3", "G4"].every((g) => g19[g].verdict === "INCONCLUSIVE") && g19.verdict === "INCONCLUSIVE"
    && g2n9.G2.verdict === "INCONCLUSIVE" && layNoA.activity.A.verdict === "INCONCLUSIVE" && layNoA.s2a.A.verdict === "INCONCLUSIVE" && layNoA.verdict === "INCONCLUSIVE"
    && throws(() => T.judgeLayerAbsolute("tool", { sides: [], offPairs: [] })),
  J({ g2: g2n9.G2.reason, noA: layNoA.missing }));

// V14 absoluteQuality includes S2-A and S6 ----------------------------------
const goodAbs = T.judgeAbsoluteQuality({ layers: { career: goodCareerLayer(), tool: goodToolLayer() } });
const badArrival = goodCareerLayer(); badArrival.sides = badArrival.sides.map((r) => ({ ...r, arrived: 0 }));
const absS2A = T.judgeAbsoluteQuality({ layers: { career: badArrival, tool: goodToolLayer() } });
const v31View = T31.judgeContract({ records: badArrival.sides, s5AbsPairs: badArrival.offPairs });       // v3.1 had no S2-A ⇒ would pass
const badCamps = goodToolLayer(); badCamps.offPairs = safePairs(240, { campsDiff: -1.5 });
const absS6 = T.judgeAbsoluteQuality({ layers: { career: goodCareerLayer(), tool: badCamps } });
const absMissing = T.judgeAbsoluteQuality({ layers: { career: goodCareerLayer() } });
//  report-only fields: base flags + per-10-min deaths + S5 by class — attaching them must not change the verdict
const withReport = goodCareerLayer();
withReport.offPairs = withReport.offPairs.map((p, i) => ({ ...p, posture: i % 2 ? null : "auto", deathsPer10Diff: 0.1 }));
withReport.base = { sides: badArrival.sides, offPairs: safePairs(240, { towerDeathsDiff: 0.5 }) };
const repLayer = T.judgeLayerAbsolute("career", withReport), plainLayer = T.judgeLayerAbsolute("career", goodCareerLayer());
ck("V14 absoluteQuality 納入 S2-A 與 S6：全部合格 ⇒ PASS；到營地率 0（活躍度與 S5-abs 都過，v3.1 judgeContract 會給 PASS）⇒ FAIL；S6 −1.5 ⇒ FAIL；缺工具層 ⇒ INC；只報欄位（基準同樣 FAIL、每 10 分鐘陣亡差、依類別 S5）不改判定",
  goodAbs.verdict === "PASS" && goodAbs.s5absRuleA.verdict === "PASS" && v31View.absoluteQuality === "PASS" && absS2A.verdict === "FAIL" && absS2A.layers.career.s2a.T.verdict === "FAIL"
    && absS6.verdict === "FAIL" && absS6.layers.tool.s6abs.verdict === "FAIL" && absMissing.verdict === "INCONCLUSIVE" && absMissing.missing.includes("tool=MISSING")
    && repLayer.verdict === plainLayer.verdict && repLayer.verdict === "PASS" && repLayer.reportOnly.baseSameFail["career.S2A.T"].base === "FAIL"
    && repLayer.reportOnly.baseSameFail["career.S2A.T"].baseSameFail === false && repLayer.reportOnly.baseSameFail["career.S5abs"].base === "FAIL"
    && near(repLayer.reportOnly.deathsPer10Diff.point, 0.1) && repLayer.reportOnly.s5ByClass.T && repLayer.reportOnly.s5ByClass.N && plainLayer.reportOnly.deathsPer10Diff === null,
  J({ good: goodAbs.verdict, v31: v31View.absoluteQuality, s2a: absS2A.missing, s6: absS6.missing, missing: absMissing.missing }));

// V15 classification consistency --------------------------------------------
const C = (templateId, posture, lanePlanJungle, invadeWithMid) => ({ templateId, posture, declared: { lanePlanJungle, invadeWithMid } });
const tbl = [C("m1", null, "gank", false), C("m4", null, "farm", false), C("m6", "conservative", "gank", true), C("m7", "auto", "invade", false), C("A-test", "aggressive", "invade", false)];
const tOk = T.checkClassificationTable(tbl);
const cMidLow = T.checkTemplateConsistency(C("mid-follow-low", null, "gank", true));       // 中路跟進＋低 invadeChance ⇒ posture N, declared T
const cFarmAuto = T.checkTemplateConsistency(C("farm-auto", "auto", "farm", false));
const cAggrN = T.checkTemplateConsistency(C("aggr-N", "allin", "gank", false));
const cMissing = T.checkTemplateConsistency({ templateId: "x", posture: null, declared: { lanePlanJungle: "gank" } });
const cUnknown = T.checkTemplateConsistency(C("y", "yolo", "gank", false));
const tBad = T.checkClassificationTable([...tbl, C("mid-follow-low", null, "gank", true)]);
ck("V15 分類一致性：m1/m4（N）、m6 中路跟進/m7 入侵（T）、入侵＋aggressive（A）一致；中路跟進但 posture null、farm 卻 auto、allin 卻沒宣告入侵、宣告欄位缺漏、未知 posture ⇒ 不一致且 stopAskOwner；表中任一不一致 ⇒ 整表停下來問 Owner",
  tOk.consistent && !tOk.stopAskOwner && tOk.rows.map((r) => r.declaredClass).join("") === "NNTTA"
    && [cMidLow, cFarmAuto, cAggrN, cMissing, cUnknown].every((r) => !r.consistent && r.stopAskOwner) && tBad.stopAskOwner && tBad.inconsistent.length === 1,
  J({ midLow: cMidLow.reason, farmAuto: cFarmAuto.reason, missing: cMissing.reason }));

// V16 conclusion levels -----------------------------------------------------
const goodLayerRQ = () => ({ candOffPairs: safePairs(), baseOffPairs: safePairs(), candVsBasePairs: safePairs(200, { deathsDiff: 0.1, towerDeathsDiff: 0.02, ownCampsDiff: 0 }), starts: okStarts });
const rqInput = (o = {}) => ({ pm1: pmImp, layers: { career: goodLayerRQ(), tool: goodLayerRQ() }, mechanism: mOk, stress: stOk, sideBias: "PASS", ...o });
const rqOk = T.judgeResearchQualification(rqInput());
const rqPmSmall = T.judgeResearchQualification(rqInput({ pm1: pmSmall })), rqWarn = T.judgeResearchQualification(rqInput({ sideBias: "WARN" }));
const rqBaseFail = T.judgeResearchQualification(rqInput({ layers: { career: { ...goodLayerRQ(), candOffPairs: safePairs(200, { deathsDiff: 1.2 }), baseOffPairs: safePairs(200, { deathsDiff: 1.3 }) }, tool: goodLayerRQ() } }));
const allGood = { technicalQuality: true, absolute: goodAbs, research: rqOk, perf: { budget: true, formal: true } };
const cGo = T.judgeConclusions(allGood);
const cPerf = T.judgeConclusions({ ...allGood, perf: { budget: false, formal: true } });
const cPerfB = T.judgeConclusions({ ...allGood, perf: { budget: true } });
const cTech = T.judgeConclusions({ ...allGood, technicalQuality: "yes" });
const cAbs = T.judgeConclusions({ ...allGood, absolute: absS2A, research: rqBaseFail });
ck("V16 結論層級：全部成立 ⇒ ④ ELIGIBLE、GO；效能 ⓐ 沒過 ⇒ ④ 不成立但 ③ 仍成立；ⓑ 沒給 ⇒ ④ 不成立；① 不是 true ⇒ 不成立；② FAIL＋③ 基準同樣 FAIL（(b) 不擋）⇒ ③ 成立、②④ 不成立；PM-1 下界>0 但<MMI 或紅藍 WARN ⇒ ③ 不成立；缺項逐條列出",
  rqOk.qualified && cGo.goNoGo === "GO" && cGo.levels.eligible.ok && cGo.missing.length === 0
    && !cPerf.levels.eligible.ok && cPerf.levels.research.ok && cPerf.goNoGo === "NO-GO" && cPerf.missing.some((m) => m.startsWith("ⓐ"))
    && !cPerfB.levels.eligible.ok && cPerfB.missing.some((m) => m.startsWith("ⓑ")) && !cTech.levels.technical.ok && cTech.goNoGo === "NO-GO"
    && rqBaseFail.qualified && rqBaseFail.s5Grading.ruleB.perLayer.career.baseSameFail && cAbs.levels.research.ok && !cAbs.levels.absolute.ok && cAbs.goNoGo === "NO-GO"
    && !rqPmSmall.qualified && rqPmSmall.missing.includes("PM-1=INCONCLUSIVE") && !rqWarn.qualified && rqWarn.missing.includes("sideBias=WARN")
    && cGo.levels.release.ok === false,
  J({ go: cGo.goNoGo, perf: cPerf.missing, abs: cAbs.missing.slice(0, 3) }));

// V17 determinism -----------------------------------------------------------
const d1 = T.judgePm1(pm1Recs(400, (s, t) => ((s * 7 + t) % 4 === 0 ? 1 : 0)), { mmi: MMI }), d2 = T.judgePm1(pm1Recs(400, (s, t) => ((s * 7 + t) % 4 === 0 ? 1 : 0)), { mmi: MMI });
const a1 = T.judgeAbsoluteQuality({ layers: { career: goodCareerLayer(), tool: goodToolLayer() } });
ck("V17 決定性：同一份輸入兩次判定逐值相同（PM-1、absoluteQuality）", J(d1) === J(d2) && J(a1) === J(goodAbs), J({ pm1: [d1.lower, d1.upper] }));

// V18 v3.1 unchanged --------------------------------------------------------
//  Pinned at R0 HEAD 929b6354 (sha256 of the committed blobs). Also compared with the blob at the current git HEAD.
const PINNED_V31 = {
  "tools/lib/tactic_acceptance_v31.mjs": "bcacad7561d49ec22e4093b4c625a1e79ef717574bdcb3c73454a9ad83a5a015",
  "tools/check_tactic_acceptance_v31.mjs": "c1934dbf0a5f3e45f0ee729ba7b56f5e664851275b5169a448a1e5ffab847620",
};
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const v31 = Object.entries(PINNED_V31).map(([f, pin]) => {
  const disk = sha(fs.readFileSync(path.join(ROOT, f))), head = sha(execFileSync("git", ["show", `HEAD:${f}`], { cwd: ROOT, maxBuffer: 1 << 24 }));
  return { f, disk, head, pin, ok: disk === head && head === pin };
});
ck("V18 v3.1 兩支檔沒有被修改：工作目錄 sha256＝git HEAD blob＝釘值", v31.every((x) => x.ok), J(v31.map((x) => [x.f, x.disk.slice(0, 12), x.head.slice(0, 12), x.ok])));

// V19 no src importer -------------------------------------------------------
//  git grep exits 1 when nothing matches ⇒ that is the expected "no importer" case. --untracked also scans new, not-yet-added files.
let importers = [];
try { importers = execFileSync("git", ["grep", "--untracked", "-l", "tactic_acceptance_v32", "--", "src"], { cwd: ROOT, encoding: "utf8" }).trim().split("\n").filter(Boolean); }
catch (e) { if (e.status !== 1) throw e; }
ck("V19 src/ 沒有任何檔案引用 v3.2 判定庫（含未追蹤檔）", importers.length === 0, J({ importers }));

// V20 S6 own-camp NI ------------------------------------------------------
const rel6 = (o) => T.judgeS6Rel(safePairs(200, { deathsDiff: 0.1, towerDeathsDiff: 0.02, ...o }));
const s6own = rel6({ ownCampsDiff: 0, campsDiff: -2 }), s6ownBad = rel6({ ownCampsDiff: -1, campsDiff: 0 }), s6noOwn = rel6({ campsDiff: 0 });
const rqOwnBad = T.judgeResearchQualification(rqInput({ layers: { career: { ...goodLayerRQ(), candVsBasePairs: safePairs(200, { deathsDiff: 0.1, towerDeathsDiff: 0.02, ownCampsDiff: -1, campsDiff: 0 }) }, tool: goodLayerRQ() } }));
const rqTotalBad = T.judgeResearchQualification(rqInput({ layers: { career: { ...goodLayerRQ(), candVsBasePairs: safePairs(200, { deathsDiff: 0.1, towerDeathsDiff: 0.02, ownCampsDiff: 0, campsDiff: -0.8 }) }, tool: goodLayerRQ() } }));
const rqNoOwn = T.judgeResearchQualification(rqInput({ layers: { career: { ...goodLayerRQ(), candVsBasePairs: safePairs(200, { deathsDiff: 0.1, towerDeathsDiff: 0.02 }) }, tool: goodLayerRQ() } }));
ck("V20 決定 2：S6 自家營地 NI 只看 ownCampsDiff：自家 0、合計 −2 ⇒ NI（合計版只報 WORSE）；自家 −1 ⇒ WORSE、③ 不成立；合計 −0.8 但自家 0 ⇒ ③ 仍成立；缺 ownCampsDiff ⇒ INC、③ 不成立",
  s6own.verdict === "NI" && s6own.totalReportOnly.part === "WORSE" && s6ownBad.verdict === "WORSE" && s6noOwn.verdict === "INCONCLUSIVE"
    && !rqOwnBad.qualified && rqOwnBad.missing.includes("S6rel.career=WORSE") && rqTotalBad.qualified && !rqNoOwn.qualified && rqNoOwn.missing.includes("S6rel.career=INCONCLUSIVE"),
  J({ own: [s6own.verdict, s6own.totalReportOnly.part], ownBad: s6ownBad.verdict, noOwn: s6noOwn.reason }));

console.log(`\nTODO_OWNER（已決定）：${T.TODO_OWNER.map((x) => `${x.id}=${x.status}`).join("、")}（${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
const pass = results.filter((r) => r.ok).length;
console.log(`check_tactic_acceptance_v32：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
