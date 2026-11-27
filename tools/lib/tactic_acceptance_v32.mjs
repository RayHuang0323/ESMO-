// ============================================================================
//  tools/lib/tactic_acceptance_v32.mjs — tactic acceptance contract v3.2 judge (tactic-acceptance.v3.2; Sprint 2A Recovery, 2026-11-27).
//
//  Definition (single source of truth): review/sprint2a-recovery/02_事前契約.md (r3, frozen at R0) §5, §6.1, §6.1.1, §6.1.2, §8.
//  Thresholds that the contract inherits "照草案／同 2A 第二輪" come from, and are cited per constant below:
//    [R2D]  .sprints/moba-v24-sprint2a/review/tactic-book-3a/v24_sprint2a/r2/新版戰術驗收契約草案.md (v3 draft)
//    [V31D] review/tactic-book-3a/deterministic-math-c1/新版戰術驗收契約草案.md (v3.1 draft)
//    [R2J]  .sprints/moba-v24-sprint2a/tools/owner_preview/judge_s2a_r2_v24.mjs (2A round-2 judge; line numbers)
//    [S2AJ] .sprints/moba-v24-sprint2a/tools/owner_preview/judge_s2a_v24.mjs (S2A_MECH; line numbers)
//    [S2C2] .sprints/moba-v24-sprint2a/tools/owner_preview/s2_contract_v2.mjs (judgePath / judgeA; line numbers)
//    [CV24] .sprints/moba-v24-sprint2a/tools/owner_preview/closure_verdicts_v24.mjs (wilson / verdictE7; line numbers)
//
//  Pure functions over measurement records; no engine, no I/O, no simulation. Not imported by any src/ file.
//  v3.1 (tools/lib/tactic_acceptance_v31.mjs) is reused AS IS — intentClassOf, classifyRecords, clusterBootstrap, judgeActivity, judgeS5Abs,
//  judgeS5Rel and THRESHOLDS are imported, never copied or rewritten (contract §6.1 "v3.1 原樣保留").
//
//  Rule for every verdict in this file: INCONCLUSIVE is never PASS (contract §6.1.1, §6.1.2, §8 header). Missing input ⇒ INCONCLUSIVE, never PASS.
// ============================================================================
import { intentClassOf, classifyRecords, clusterBootstrap, judgeActivity, judgeS5Abs, judgeS5Rel, THRESHOLDS } from "./tactic_acceptance_v31.mjs";

export { intentClassOf, classifyRecords, clusterBootstrap, judgeActivity, judgeS5Abs, judgeS5Rel, THRESHOLDS };
export const TACTIC_ACCEPTANCE_VERSION = "tactic-acceptance.v3.2";
export const CONTRACT = "review/sprint2a-recovery/02_事前契約.md (r3, R0)";

export const THRESHOLDS_V32 = Object.freeze({
  //  S2-A arrival rate, T/A classes only: starts ≥ 60 AND lower ≥ 0.65 ⇒ PASS; starts ≥ 60 AND upper < 0.65 ⇒ FAIL; else INC.
  //  Source: contract §6.1 v3.2 item 1 and §6.1.2 (min 60); [R2D] §3.2; [S2C2]:9 (A: lowerMin 0.65, minStarts 60), [S2C2]:36-42 (judgeA).
  //  Interval method: contract §6.1 "方法：Seed 叢集 bootstrap 2000 次、95%" (v3.1 clusterBootstrap); [S2C2]:25-34 used 4000 reps — not adopted.
  S2A: Object.freeze({ minStarts: 60, lowerMin: 0.65 }),
  //  S6 vs off (own + enemy camps, paired per side-match): lower ≥ −1.0 ⇒ PASS. Source: contract §6.1 v3.2 item 2; [R2D] §3.4; [R2J]:81 (`vo.camps.lo >= -1.0`).
  //  Crossing interval ⇒ INC per contract §6.1.2 ("區間跨越門檻 ⇒ INCONCLUSIVE"); [R2J]:81 returned FAIL there — both block, neither is PASS.
  S6abs: Object.freeze({ lowerMin: -1.0 }),
  //  S6 own-camp NI vs baseline: lower > −0.5. Source: contract §6.1 守門表 "S6 自家營地 NI（下界 > −0.5）"; reuses v3.1 judgeS5Rel parts.camps (THRESHOLDS.S5rel.camps = −0.5).
  //  OWN camps only (pair field ownCampsDiff); the own + enemy total (campsDiff) is reported only (TODO_OWNER S6REL_CAMPS_DEFINITION, 2026-11-27 主對話決定，記於 review/sprint2a-recovery/03_執行紀錄.md).
  //  S5-abs minimum sample: < 100 paired side-matches in a layer ⇒ INC; otherwise v3.1 judgeS5Abs unchanged (TODO_OWNER S5ABS_CROSSING_AND_MIN_SAMPLE, 2026-11-27 主對話決定，記於 review/sprint2a-recovery/03_執行紀錄.md).
  S5absMinPairs: 100,
  //  X1 safety stop vs baseline: deaths upper > +1.0 OR camps lower < −1.0 ⇒ STOP_SIGNAL. Source: [S2AJ]:46; [R2J]:84; contract §6.1 守門保留.
  X1: Object.freeze({ deathsUpper: 1.0, campsLower: -1.0 }),
  //  L1 legal information: camp-ending starts that the side could not legally see at the end ⇒ must be 0 (and visibility must be known).
  //  Source: contract §6.1 v3.2 item 3 ("看不見卻結束＝0"); [R2J]:42 (CAMP_END set), [R2J]:70-73 (hidden 0 AND unknown 0 ⇒ PASS).
  L1: Object.freeze({ campEndReasons: Object.freeze(["lost_race", "seen_dead", "respawn_missed", "stolen"]), hiddenMax: 0 }),
  //  Stress E7 / E2 / E3 (contract §6.1 守門（公平／穩定）"門檻同 2A 第二輪"):
  //   E7 blue win rate of finished matches, Wilson 95% within [0.42, 0.58] ⇒ PASS; entirely outside ⇒ FAIL; else INC. [CV24]:4 verdictE7; [R2J]:150.
  //   E2 finished / injected, Wilson 95% lower ≥ 0.97 ⇒ PASS; upper < 0.97 ⇒ FAIL; else INC. [R2J]:151.
  //   E3 nexus hits with no wave = 0 ⇒ PASS, else FAIL. [R2J]:152.
  //   Completeness: 75 effective seeds × 8 combos, else not judged (⇒ INC here). [R2J]:33, [R2J]:145; contract §4 (壓力 75 有效), §6.1 壓力列 (×8).
  E7: Object.freeze({ lower: 0.42, upper: 0.58 }),
  E2: Object.freeze({ min: 0.97 }),
  E3: Object.freeze({ noWaveHitsMax: 0 }),
  stress: Object.freeze({ effectiveSeeds: 75, combos: 8 }),
  //  Wilson z. [CV24]:2.
  wilsonZ: 1.96,
  //  Mechanism layer (contract §6.1 守門（機制正確）: G2 ≥ 0.60、G3 ≤ 0.25、G4 ≤ 0.10、G5、L1＝0；G1 只報).
  //  Values and Wilson rules: [S2AJ]:37-41, [S2AJ]:51-52 (atLeast / atMost). Minimum samples: contract §6.1.2 "G1～G4：雙人出發 ≥ 20；G2：≥ 10"
  //  — read literally: G1–G4 need ≥ 20 duo departures, and G2 additionally needs its own denominator (leader arrived) ≥ 10 ([S2AJ]:38 nMin 10).
  G1: Object.freeze({ min: 0.6, duoMin: 20, reportOnly: true }),
  G2: Object.freeze({ min: 0.6, duoMin: 20, nMin: 10 }),
  G3: Object.freeze({ max: 0.25, duoMin: 20 }),
  G4: Object.freeze({ max: 0.10, duoMin: 20 }),
  G5: Object.freeze({ partnerCap: 100, holdCap: 15 }),
  //  PM-1 (contract §6.1 主要): candidate − baseline, paired by (seed, tier); seed-cluster bootstrap 2000, 97.5% two-sided, fixed PRNG seed
  //  (v3.1 THRESHOLDS.bootstrap.seed). IMPROVED = lower > 0 AND point ≥ MMI; WORSE = upper < 0; else INC. Tiers low/mid/high: contract §6.1 層表 (30／60／90).
  PM1: Object.freeze({ reps: 2000, level: 0.975, seed: THRESHOLDS.bootstrap.seed, tiers: Object.freeze(["low", "mid", "high"]) }),
  //  MMI = max(0.04, 0.25 × baseline-phase career.v26 PM-1 mean). Contract §6.1 "最小有意義改善幅度（MMI）".
  MMI: Object.freeze({ floor: 0.04, ratio: 0.25 }),
  //  Sample size (contract §6.1 生涯自然對局的樣本規則): n = (z.9875 + z.80)² × 2σ²(1−r) × (1 + (m−1)ρ) / MMI², z 2.241 / 0.842, r = 0, m = 3, ρ floored at 0;
  //  n = max(1200, ·) rounded up to a multiple of 3, capped at 2001 (667 seeds × 3); computed value > 2001 ⇒ "檢定力不足" (TODO_OWNER SAMPLE_CAP_2000_VS_2001, 2026-11-27 主對話決定，記於 review/sprint2a-recovery/03_執行紀錄.md).
  sampleSize: Object.freeze({ zAlpha: 2.241, zBeta: 0.842, r: 0, m: 3, nMin: 1200, nCap: 2001, underpoweredAbove: 2001 }),
});

/**
 *  Points the contract did not settle, now DECIDED (2026-11-27 主對話決定，記於 review/sprint2a-recovery/03_執行紀錄.md; Owner authorised autonomous execution under the rule "conservative, no threshold relaxed").
 *  Changing any of them after J0 needs a new registered version (contract §7 S-8).
 */
export const TODO_OWNER = Object.freeze([
  Object.freeze({ id: "S6ABS_GRANULARITY", status: "DECIDED", decidedAt: "2026-11-27", question: "S6 對 off 要逐類別判，還是每層合併判？",
    decision: "每層合併判；依類別只報（reportOnly.s6ByClass）。" }),
  Object.freeze({ id: "S6REL_CAMPS_DEFINITION", status: "DECIDED", decidedAt: "2026-11-27", question: "「S6 自家營地 NI（下界 > −0.5）」只算自家營地，還是自家＋敵方？",
    decision: "只算自家營地（配對欄位 ownCampsDiff，判定）；自家＋敵方合計（campsDiff）另外只報、不判定。缺 ownCampsDiff ⇒ 不成立。" }),
  Object.freeze({ id: "S5ABS_CROSSING_AND_MIN_SAMPLE", status: "DECIDED", decidedAt: "2026-11-27", question: "S5-abs 是否套 §6.1.2 的最低樣本與「跨越就 INC」？",
    decision: "加最低樣本：每層配對邊場 < 100 ⇒ INCONCLUSIVE；樣本足夠時照 v3.1 原樣（上界超過門檻 ⇒ FAIL，否則 PASS），不另加「跨越就 INC」。" }),
  Object.freeze({ id: "SAMPLE_CAP_2000_VS_2001", status: "DECIDED", decidedAt: "2026-11-27", question: "上限 2,001 與「超過 2,000 照 2,000 跑」不一致。",
    decision: "上限 2001（667 seeds × 3）；計算值 > 2001 才標「檢定力不足」。" }),
  Object.freeze({ id: "S2A_DEGENERATE_RESAMPLE", status: "DECIDED", decidedAt: "2026-11-27", question: "S2-A 的 bootstrap 有重抽樣本出發數為 0 時怎麼處理？",
    decision: "判 INCONCLUSIVE（不給 PASS／FAIL），並回報退化的重抽次數。" }),
]);

// ---------------------------------------------------------------------------- helpers
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const V = Object.freeze({ PASS: "PASS", FAIL: "FAIL", INC: "INCONCLUSIVE" });
/** Combine verdicts: any FAIL ⇒ FAIL; all PASS (and non-empty) ⇒ PASS; else INC. Unknown strings count as INC. */
export function combine(verdicts) {
  if (!verdicts.length) return V.INC;
  if (verdicts.includes(V.FAIL)) return V.FAIL;
  return verdicts.every((v) => v === V.PASS) ? V.PASS : V.INC;
}
/** Wilson 95% score interval ([CV24]:2, same formula). */
export function wilson(k, n, z = THRESHOLDS_V32.wilsonZ) {
  if (!n) return [NaN, NaN];
  const p = k / n, d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [c - h, c + h];
}
const atLeastW = (k, n, min) => { const ci = wilson(k, n); return { k, n, p: k / n, ci, verdict: ci[0] >= min ? V.PASS : ci[1] < min ? V.FAIL : V.INC }; };
const atMostW = (k, n, max) => { const ci = wilson(k, n); return { k, n, p: k / n, ci, verdict: ci[1] <= max ? V.PASS : ci[0] > max ? V.FAIL : V.INC }; };
const meanCi = (rows, key, opts) => clusterBootstrap(rows, (rs) => mean(rs.map((r) => r[key])), opts);
/** S5-abs of v3.2 = v3.1 judgeS5Abs unchanged, plus the minimum sample (TODO_OWNER S5ABS_CROSSING_AND_MIN_SAMPLE): < 100 pairs ⇒ INC. */
export function judgeS5AbsV32(pairs, opts = {}) {
  const n = pairs?.length ?? 0, min = THRESHOLDS_V32.S5absMinPairs;
  if (n < min) return { n, verdict: V.INC, reason: `pairs < ${min}`, formal: true };
  return { n, ...judgeS5Abs(pairs, opts) };
}
/** S6 own-camp NI (③): judgeS5Rel parts.camps on ownCampsDiff; the own + enemy total is reported only (TODO_OWNER S6REL_CAMPS_DEFINITION). */
export function judgeS6Rel(pairs, opts = {}) {
  const total = pairs?.length ? judgeS5Rel(pairs, opts) : null;
  const totalReportOnly = total ? { camps: total.camps, part: total.parts.camps } : null;
  if (!pairs?.length) return { verdict: V.INC, reason: "no pairs", totalReportOnly };
  if (!pairs.every((p) => isNum(p.ownCampsDiff))) return { verdict: V.INC, reason: "ownCampsDiff missing", totalReportOnly };
  const own = judgeS5Rel(pairs.map((p) => ({ ...p, campsDiff: p.ownCampsDiff })), opts);
  return { verdict: own.parts.camps, ownCamps: own.camps, totalReportOnly };
}

// ---------------------------------------------------------------------------- MMI and sample size (contract §6.1)
/** MMI = max(0.04, 0.25 × basePm1Mean). basePm1Mean = baseline-phase career.v26 PM-1 mean (dev seeds 283001–283399). */
export function mmiOf(basePm1Mean) {
  if (!isNum(basePm1Mean) || basePm1Mean < 0) throw new Error(`mmiOf: basePm1Mean must be a finite number ≥ 0, got ${basePm1Mean}`);
  return Math.max(THRESHOLDS_V32.MMI.floor, THRESHOLDS_V32.MMI.ratio * basePm1Mean);
}

/** Paired sample size (matches = seeds × 3 tiers). sigma = baseline per-match PM-1 SD; rho = between-tier intra-cluster correlation (floored at 0). */
export function sampleSizeFor({ sigma, rho, mmi }) {
  if (!isNum(sigma) || sigma < 0) throw new Error("sampleSizeFor: sigma must be finite ≥ 0");
  if (!isNum(rho)) throw new Error("sampleSizeFor: rho must be finite");
  if (!isNum(mmi) || mmi <= 0) throw new Error("sampleSizeFor: mmi must be finite > 0");
  const S = THRESHOLDS_V32.sampleSize, rhoUsed = Math.max(0, rho);
  const sigmaD2 = 2 * sigma * sigma * (1 - S.r), DE = 1 + (S.m - 1) * rhoUsed;
  const raw = ((S.zAlpha + S.zBeta) ** 2 * sigmaD2 * DE) / (mmi * mmi);
  const floored = Math.max(S.nMin, raw), ceil3 = Math.ceil(floored / S.m) * S.m, n = Math.min(S.nCap, ceil3);
  return { raw, sigmaD2, DE, rhoUsed, n, seeds: n / S.m, underpowered: raw > S.underpoweredAbove, capped: ceil3 > S.nCap };
}

// ---------------------------------------------------------------------------- PM-1 (contract §6.1 主要)
/**
 * records: one per (seed, tier) of the formal career sample: { seed, tier, cand, base } (blue enemy-camp clears per match, contract §6.1 收益事件).
 * Optional { candWeighted, baseWeighted } on every record ⇒ the C.value-weighted version is reported only.
 * mmi: from mmiOf(baseline-phase mean), frozen in the J0 plan. plannedN: registered n (records.length must equal it, else INC).
 */
export function judgePm1(records, { mmi, plannedN = null } = {}) {
  if (!isNum(mmi) || mmi <= 0) throw new Error("judgePm1: mmi (from mmiOf) is required");
  const P = THRESHOLDS_V32.PM1, seen = new Set(), bySeed = new Map();
  for (const r of records) {
    if (!P.tiers.includes(r.tier)) throw new Error(`judgePm1: unknown tier ${r.tier}`);
    if (!isNum(r.cand) || !isNum(r.base)) throw new Error(`judgePm1: cand/base must be finite (seed ${r.seed} ${r.tier})`);
    const key = `${r.seed}|${r.tier}`;
    if (seen.has(key)) throw new Error(`judgePm1: (seed, tier) ${key} counted twice`);
    seen.add(key);
    if (!bySeed.has(r.seed)) bySeed.set(r.seed, 0);
    bySeed.set(r.seed, bySeed.get(r.seed) + 1);
  }
  const base = { n: records.length, seeds: bySeed.size, mmi, level: P.level, reps: P.reps };
  if (!records.length) return { ...base, verdict: V.INC, reason: "no records" };
  const incomplete = [...bySeed.entries()].filter(([, k]) => k !== P.tiers.length).map(([s]) => s);
  if (incomplete.length) return { ...base, verdict: V.INC, reason: `seeds without all ${P.tiers.length} tiers: ${incomplete.length}`, incomplete };
  if (plannedN !== null && records.length !== plannedN) return { ...base, verdict: V.INC, reason: `n ${records.length} ≠ registered n ${plannedN}` };
  const rows = records.map((r) => ({ seed: r.seed, d: r.cand - r.base }));
  const ci = meanCi(rows, "d", { reps: P.reps, seed: P.seed, level: P.level });
  const verdict = ci.lower > 0 && ci.point >= mmi ? "IMPROVED" : ci.upper < 0 ? "WORSE" : V.INC;
  const out = { ...base, point: ci.point, lower: ci.lower, upper: ci.upper, candMean: mean(records.map((r) => r.cand)), baseMean: mean(records.map((r) => r.base)), verdict };
  if (records.every((r) => isNum(r.candWeighted) && isNum(r.baseWeighted))) {
    out.weighted_reportOnly = meanCi(records.map((r) => ({ seed: r.seed, d: r.candWeighted - r.baseWeighted })), "d", { reps: P.reps, seed: P.seed, level: P.level });
  }
  return out;
}

// ---------------------------------------------------------------------------- S2-A (T / A only)
/** side-match records { seed, posture, departures, arrived } of ONE class. N ⇒ report only. */
export function judgeS2A(cls, records, opts = {}) {
  if (!["N", "T", "A"].includes(cls)) throw new Error(`judgeS2A: unknown class ${cls}`);
  if (records.some((r) => intentClassOf(r.posture) !== cls)) throw new Error(`judgeS2A: record of another class passed to ${cls}`);
  const starts = records.reduce((s, r) => s + (r.departures ?? 0), 0), arrived = records.reduce((s, r) => s + Math.min(r.arrived ?? 0, r.departures ?? 0), 0);
  const out = { cls, sides: records.length, starts, arrived, value: starts ? arrived / starts : NaN };
  if (cls === "N") return { ...out, verdict: "REPORT_ONLY" };
  if (starts < THRESHOLDS_V32.S2A.minStarts) return { ...out, verdict: V.INC, reason: `starts < ${THRESHOLDS_V32.S2A.minStarts}` };
  let degenerate = 0;
  const stat = (rs) => { let s = 0, a = 0; for (const r of rs) { s += r.departures ?? 0; a += Math.min(r.arrived ?? 0, r.departures ?? 0); } if (!s) { degenerate++; return 0; } return a / s; };
  const ci = clusterBootstrap(records, stat, opts);
  if (degenerate) return { ...out, ci, degenerate, verdict: V.INC, reason: "bootstrap resample with 0 starts (TODO_OWNER S2A_DEGENERATE_RESAMPLE)" };
  const m = THRESHOLDS_V32.S2A.lowerMin;
  return { ...out, ci, verdict: ci.lower >= m ? V.PASS : ci.upper < m ? V.FAIL : V.INC };
}

// ---------------------------------------------------------------------------- S6 vs off, X1, L1
/** S6 vs off: pairs { seed, campsDiff } (candidate − off, own + enemy camps, per side-match). */
export function judgeS6Abs(pairs, opts = {}) {
  if (!pairs?.length) return { verdict: V.INC, reason: "no pairs" };
  const c = meanCi(pairs, "campsDiff", opts), m = THRESHOLDS_V32.S6abs.lowerMin;
  return { n: pairs.length, camps: c, verdict: c.lower >= m ? V.PASS : c.upper < m ? V.FAIL : V.INC };
}
/** X1 vs baseline: pairs { seed, deathsDiff, campsDiff }. */
export function judgeX1(pairs, opts = {}) {
  if (!pairs?.length) return { verdict: V.INC, reason: "no pairs" };
  const d = meanCi(pairs, "deathsDiff", opts), c = meanCi(pairs, "campsDiff", opts), X = THRESHOLDS_V32.X1;
  return { n: pairs.length, deaths: d, camps: c, verdict: d.upper > X.deathsUpper || c.lower < X.campsLower ? "STOP_SIGNAL" : "OK" };
}
/** L1: starts [{ endReason, endVisible }] of the candidate arm in one layer. */
export function judgeL1(starts) {
  if (!Array.isArray(starts)) return { verdict: V.INC, reason: "starts not provided" };
  const ends = starts.filter((s) => THRESHOLDS_V32.L1.campEndReasons.includes(s.endReason));
  const hidden = ends.filter((s) => s.endVisible === false).length, unknown = ends.filter((s) => s.endVisible == null).length;
  return { campEnds: ends.length, hiddenEnds: hidden, unknown, verdict: hidden <= THRESHOLDS_V32.L1.hiddenMax && unknown === 0 ? V.PASS : V.FAIL };
}

// ---------------------------------------------------------------------------- stress E7 / E2 / E3
/** Candidate arm of the stress layer: { effectiveSeeds, combos, finished, blueWins, injected, noWaveHits }. */
export function judgeStress(s) {
  const T = THRESHOLDS_V32, complete = !!s && s.effectiveSeeds === T.stress.effectiveSeeds && s.combos === T.stress.combos
    && [s.finished, s.blueWins, s.injected, s.noWaveHits].every((x) => Number.isInteger(x) && x >= 0) && s.injected > 0;
  if (!complete) {
    const inc = { verdict: V.INC, reason: `incomplete stress layer (need ${T.stress.effectiveSeeds} effective seeds × ${T.stress.combos} combos)` };
    return { complete: false, E7: inc, E2: inc, E3: inc, verdict: V.INC };
  }
  const e7 = wilson(s.blueWins, s.finished), e2 = wilson(s.finished, s.injected);
  const E7 = { ci: e7, rate: s.blueWins / s.finished, verdict: !s.finished ? V.INC : e7[0] >= T.E7.lower && e7[1] <= T.E7.upper ? V.PASS : e7[1] < T.E7.lower || e7[0] > T.E7.upper ? V.FAIL : V.INC };
  const E2 = { ci: e2, verdict: e2[0] >= T.E2.min ? V.PASS : e2[1] < T.E2.min ? V.FAIL : V.INC };
  const E3 = { noWaveHits: s.noWaveHits, verdict: s.noWaveHits <= T.E3.noWaveHitsMax ? V.PASS : V.FAIL };
  return { complete: true, E7, E2, E3, verdict: combine([E7.verdict, E2.verdict, E3.verdict]) };
}

// ---------------------------------------------------------------------------- mechanism layer G1–G5 + L1
/**
 * duo counts of the candidate arm: { planned, gathered, leaderArrived, bothArrived, timeout, released, stuck, partnerMaxSec, leaderHoldMaxSec },
 * starts: [{ endReason, endVisible }] for L1. G1 is reported only.
 */
export function judgeMechanism(duo, starts) {
  const T = THRESHOLDS_V32, D = duo ?? {}, planned = D.planned ?? 0;
  const gate = (duoMin, f) => (planned < duoMin ? { n: planned, verdict: V.INC, reason: `duo departures < ${duoMin}` } : f());
  const G1 = { ...gate(T.G1.duoMin, () => atLeastW(D.gathered ?? 0, planned, T.G1.min)), reportOnly: true };
  const G2 = gate(T.G2.duoMin, () => ((D.leaderArrived ?? 0) < T.G2.nMin ? { n: D.leaderArrived ?? 0, verdict: V.INC, reason: `leader arrived < ${T.G2.nMin}` } : atLeastW(D.bothArrived ?? 0, D.leaderArrived, T.G2.min)));
  const G3 = gate(T.G3.duoMin, () => atMostW((D.timeout ?? 0) + (D.released ?? 0), planned, T.G3.max));
  const G4 = gate(T.G4.duoMin, () => atMostW(D.stuck ?? 0, planned, T.G4.max));
  const have = isNum(D.partnerMaxSec) && isNum(D.leaderHoldMaxSec);
  const G5 = { partnerMaxSec: D.partnerMaxSec ?? null, leaderHoldMaxSec: D.leaderHoldMaxSec ?? null,
    verdict: !have ? V.INC : D.partnerMaxSec <= T.G5.partnerCap && D.leaderHoldMaxSec <= T.G5.holdCap ? V.PASS : V.FAIL };
  const L1 = judgeL1(starts);
  return { G1, G2, G3, G4, G5, L1, verdict: combine([G2.verdict, G3.verdict, G4.verdict, G5.verdict, L1.verdict]) };
}

// ---------------------------------------------------------------------------- classification consistency (contract §6.1 分類; [R2D] §2, [V31D] §2)
/**
 * Declared class from the template fields: lanePlan.jungle === "invade" OR invadeWithMid === true ⇒ invasion (T; A when the posture is
 * aggressive/allin); otherwise N. Compared with the v3.1 posture class. Any mismatch or unverifiable field ⇒ stopAskOwner (contract §6.1).
 */
export function checkTemplateConsistency({ templateId, posture, declared }) {
  const J = ["gank", "farm", "invade"], jungle = declared?.lanePlanJungle, mid = declared?.invadeWithMid;
  let postureClass;
  try { postureClass = intentClassOf(posture); } catch (e) { return { templateId, posture, postureClass: null, declaredClass: null, consistent: false, stopAskOwner: true, reason: e.message }; }
  if (!J.includes(jungle) || typeof mid !== "boolean") return { templateId, posture, postureClass, declaredClass: null, consistent: false, stopAskOwner: true, reason: "declared lanePlanJungle / invadeWithMid missing or invalid" };
  const invasion = jungle === "invade" || mid === true;
  const declaredClass = invasion ? (postureClass === "A" ? "A" : "T") : "N";
  const consistent = invasion ? postureClass === "T" || postureClass === "A" : postureClass === "N";
  return { templateId, posture, postureClass, declaredClass, consistent, stopAskOwner: !consistent, ...(consistent ? {} : { reason: `posture class ${postureClass} ≠ declared ${invasion ? "T/A" : "N"}` }) };
}
export function checkClassificationTable(entries) {
  const rows = entries.map(checkTemplateConsistency), bad = rows.filter((r) => !r.consistent);
  return { rows, inconsistent: bad, consistent: bad.length === 0, stopAskOwner: bad.length > 0 };
}

// ---------------------------------------------------------------------------- per-layer absolute quality (②)
/**
 * One measurement layer with an off arm (career or tool), candidate arm.
 *   expectedClasses: classes the J0 plan says this layer must cover (contract §6.1.2); an expected class with no sample ⇒ INC.
 *   sides:    side-match records { seed, matchId, side, posture, departures, arrived }
 *   offPairs: { seed, posture?, deathsDiff, towerDeathsDiff, campsDiff, deathsPer10Diff? } candidate − off, per side-match
 *   base?:    { sides, offPairs } of the baseline arm (only for the report-only "基準同樣 FAIL" flags)
 */
export function judgeLayerAbsolute(name, layer, opts = {}) {
  if (!Array.isArray(layer?.expectedClasses)) throw new Error(`judgeLayerAbsolute(${name}): expectedClasses is required (J0 plan, contract §6.1.2)`);
  const items = (L) => {
    const k = classifyRecords(L.sides ?? []);
    const classes = ["N", "T", "A"].filter((c) => layer.expectedClasses.includes(c) || k[c].length);
    const activity = Object.fromEntries(classes.map((c) => [c, judgeActivity(c, k[c], opts)]));
    const s2a = Object.fromEntries(classes.map((c) => [c, judgeS2A(c, k[c], opts)]));
    return { counts: k.counts, classes, activity, s2a, s5abs: judgeS5AbsV32(L.offPairs ?? [], opts), s6abs: judgeS6Abs(L.offPairs ?? [], opts) };
  };
  const I = items(layer);
  const judged = [
    ...I.classes.map((c) => [`${name}.activity.${c}`, I.activity[c].verdict]),
    ...I.classes.filter((c) => c !== "N").map((c) => [`${name}.S2A.${c}`, I.s2a[c].verdict]),
    [`${name}.S5abs`, I.s5abs.verdict], [`${name}.S6abs`, I.s6abs.verdict],
  ];
  const verdict = combine(judged.map(([, v]) => v));
  //  report only — never part of the verdict
  const offPairs = layer.offPairs ?? [];
  const byClass = (f) => Object.fromEntries(["N", "T", "A", "unclassified"].map((c) => [c, offPairs.filter((p) => (p.posture === undefined ? "unclassified" : intentClassOf(p.posture)) === c)])
    .filter(([, ps]) => ps.length).map(([c, ps]) => [c, f(ps)]));
  const reportOnly = {
    s5ByClass: byClass((ps) => judgeS5AbsV32(ps, opts)),
    s6ByClass: byClass((ps) => judgeS6Abs(ps, opts)),
    deathsPer10Diff: offPairs.length && offPairs.every((p) => isNum(p.deathsPer10Diff)) ? meanCi(offPairs, "deathsPer10Diff", opts) : null,
    baseSameFail: null,
  };
  if (layer.base) {
    const B = items({ sides: layer.base.sides, offPairs: layer.base.offPairs });
    const baseV = (key) => { const [, item, c] = key.split("."); return item === "activity" ? B.activity[c]?.verdict : item === "S2A" ? B.s2a[c]?.verdict : item === "S5abs" ? B.s5abs.verdict : B.s6abs.verdict; };
    reportOnly.baseSameFail = Object.fromEntries(judged.map(([key, v]) => [key, { cand: v, base: baseV(key) ?? "MISSING", baseSameFail: v === V.FAIL && baseV(key) === V.FAIL }]));
  }
  return { layer: name, ...I, judged: Object.fromEntries(judged), verdict, missing: judged.filter(([, v]) => v !== V.PASS).map(([k, v]) => `${k}=${v}`), reportOnly };
}

/** Layers that have an off arm (contract §6.1.1 (a): career natural matches and tool layer, judged separately). */
export const OFF_ARM_LAYERS = Object.freeze(["career", "tool"]);

/** S5-abs rule (a): every layer with an off arm PASS. perLayer: { career: judgeS5AbsV32(...), tool: judgeS5AbsV32(...) }. */
export function s5AbsRuleA(perLayer) {
  const vs = OFF_ARM_LAYERS.map((l) => [l, perLayer?.[l]?.verdict ?? "MISSING"]);
  return { rule: "a", perLayer: Object.fromEntries(vs), verdict: combine(vs.map(([, v]) => (v === "MISSING" ? V.INC : v))), missing: vs.filter(([, v]) => v !== V.PASS).map(([l, v]) => `S5abs(a).${l}=${v}`) };
}

/** absoluteQuality (②): every off-arm layer present and PASS (activity, S2-A for T/A, S5-abs (a), S6 vs off). */
export function judgeAbsoluteQuality({ layers }, opts = {}) {
  const out = {}, missing = [];
  for (const l of OFF_ARM_LAYERS) {
    if (!layers?.[l]) { missing.push(`${l}=MISSING`); continue; }
    out[l] = judgeLayerAbsolute(l, layers[l], opts); missing.push(...out[l].missing);
  }
  const ruleA = s5AbsRuleA(Object.fromEntries(Object.entries(out).map(([l, r]) => [l, r.s5abs])));
  const verdict = combine([...OFF_ARM_LAYERS.map((l) => out[l]?.verdict ?? V.INC), ruleA.verdict]);
  return { version: TACTIC_ACCEPTANCE_VERSION, verdict, s5absRuleA: ruleA, layers: out, missing };
}

// ---------------------------------------------------------------------------- S5-abs rule (b) + S5-rel NI (③)
/**
 * Rule (b) per off-arm layer: candidate PASS ⇒ ok; candidate FAIL and baseline PASS ⇒ FAIL (disqualifying); candidate FAIL and baseline FAIL ⇒ ok,
 * flagged "基準同樣 FAIL"; anything INC (or candidate FAIL with baseline INC) ⇒ INC. In addition S5-rel deaths and tower deaths must both be NI
 * (judgeS5Rel parts; upper < +0.5 / < +0.15) — WORSE ⇒ FAIL, INC ⇒ INC. Contract §6.1.1 研發資格.
 * perLayer: { career: { cand: judgeS5AbsV32, base: judgeS5AbsV32, rel: judgeS5Rel }, tool: {...} }
 */
export function s5AbsRuleB(perLayer) {
  const layers = {}, missing = [];
  for (const l of OFF_ARM_LAYERS) {
    const x = perLayer?.[l];
    if (!x?.cand || !x?.base || !x?.rel) { layers[l] = { verdict: V.INC, reason: "missing cand / base / rel" }; missing.push(`S5abs(b).${l}=MISSING`); continue; }
    const c = x.cand.verdict, b = x.base.verdict;
    const abs = c === V.PASS ? V.PASS : c === V.FAIL && b === V.PASS ? V.FAIL : c === V.FAIL && b === V.FAIL ? V.PASS : V.INC;
    const relPart = (p) => (p === "NI" ? V.PASS : p === "WORSE" ? V.FAIL : V.INC);
    const deaths = relPart(x.rel.parts?.deaths), tower = relPart(x.rel.parts?.towerDeaths);
    const verdict = combine([abs, deaths, tower]);
    layers[l] = { cand: c, base: b, baseSameFail: c === V.FAIL && b === V.FAIL, absPart: abs, relDeaths: x.rel.parts?.deaths ?? "MISSING", relTowerDeaths: x.rel.parts?.towerDeaths ?? "MISSING", verdict };
    if (abs !== V.PASS) missing.push(`S5abs(b).${l}: cand ${c} / base ${b}`);
    if (deaths !== V.PASS) missing.push(`S5rel.deaths.${l}=${x.rel.parts?.deaths ?? "MISSING"}`);
    if (tower !== V.PASS) missing.push(`S5rel.towerDeaths.${l}=${x.rel.parts?.towerDeaths ?? "MISSING"}`);
  }
  return { rule: "b", perLayer: layers, verdict: combine(OFF_ARM_LAYERS.map((l) => layers[l].verdict)), missing };
}

/** Convenience: both S5-abs grades from raw pairs. layers: { career: { candOffPairs, baseOffPairs, candVsBasePairs }, tool: {...} }. */
export function judgeS5AbsGrading({ layers }, opts = {}) {
  const per = Object.fromEntries(OFF_ARM_LAYERS.filter((l) => layers?.[l]).map((l) => [l, {
    cand: judgeS5AbsV32(layers[l].candOffPairs ?? [], opts), base: judgeS5AbsV32(layers[l].baseOffPairs ?? [], opts), rel: judgeS5Rel(layers[l].candVsBasePairs ?? [], opts) }]));
  return { ruleA: s5AbsRuleA(Object.fromEntries(Object.entries(per).map(([l, x]) => [l, x.cand]))), ruleB: s5AbsRuleB(per) };
}

// ---------------------------------------------------------------------------- research qualification (③, contract §8)
/**
 * input:
 *   pm1:       judgePm1(...) output
 *   layers:    { career: { candOffPairs, baseOffPairs, candVsBasePairs, starts }, tool: {...} }  (candVsBasePairs: { seed, deathsDiff, towerDeathsDiff, ownCampsDiff, campsDiff }; campsDiff = own + enemy, used by X1 and reported only for S6)
 *   mechanism: judgeMechanism(...) output (G2–G5 + L1 of the mechanism layer)
 *   stress:    judgeStress(...) output
 *   sideBias:  verdict string of the §6.2 side-bias registration (only "PASS" qualifies)
 */
export function judgeResearchQualification({ pm1, layers, mechanism, stress, sideBias }, opts = {}) {
  const items = [];
  items.push(["PM-1", pm1?.verdict ?? "MISSING", pm1?.verdict === "IMPROVED"]);
  const grading = judgeS5AbsGrading({ layers }, opts);
  items.push(["S5abs(b)+S5rel NI", grading.ruleB.verdict, grading.ruleB.verdict === V.PASS]);
  const per = {};
  for (const l of OFF_ARM_LAYERS) {
    const L = layers?.[l];
    const s6 = L ? judgeS6Rel(L.candVsBasePairs ?? [], opts) : null;
    per[l] = { S6rel: s6?.verdict ?? "MISSING", S6relDetail: s6, X1: L ? judgeX1(L.candVsBasePairs ?? [], opts) : { verdict: "MISSING" }, L1: L ? judgeL1(L.starts) : { verdict: "MISSING" } };
    items.push([`S6rel.${l}`, per[l].S6rel, per[l].S6rel === "NI"]);
    items.push([`X1.${l}`, per[l].X1.verdict, per[l].X1.verdict === "OK"]);
    items.push([`L1.${l}`, per[l].L1.verdict, per[l].L1.verdict === V.PASS]);
  }
  for (const g of ["G2", "G3", "G4", "G5", "L1"]) items.push([`mechanism.${g}`, mechanism?.[g]?.verdict ?? "MISSING", mechanism?.[g]?.verdict === V.PASS]);
  for (const e of ["E7", "E2", "E3"]) items.push([`stress.${e}`, stress?.[e]?.verdict ?? "MISSING", stress?.[e]?.verdict === V.PASS]);
  items.push(["sideBias", sideBias ?? "MISSING", sideBias === V.PASS]);
  const missing = [...items.filter(([, , ok]) => !ok).map(([k, v]) => `${k}=${v}`), ...grading.ruleB.missing];
  return { qualified: items.every(([, , ok]) => ok), items: Object.fromEntries(items.map(([k, v, ok]) => [k, { verdict: v, ok }])), s5Grading: grading, perLayer: per, missing };
}

// ---------------------------------------------------------------------------- conclusion levels (contract §8)
/**
 * technicalQuality (①) and perf.budget (ⓐ) / perf.formal (ⓑ) are booleans decided by other gates (§6.3, §6.4); anything but `true` is "not established".
 * absolute = judgeAbsoluteQuality output (②, includes S5-abs (a)); research = judgeResearchQualification output (③).
 * ④ ELIGIBLE = ① + ② + ③ + ⓐ + ⓑ and S5-abs (a) PASS on every off-arm layer. GO iff ④. ⑤ is out of scope for this sprint.
 */
export function judgeConclusions({ technicalQuality, absolute, research, perf } = {}) {
  const lvl = (ok, missing) => ({ ok: !!ok, missing: ok ? [] : missing });
  const technical = lvl(technicalQuality === true, [technicalQuality === undefined ? "① technicalQuality not provided" : `① technicalQuality=${technicalQuality}`]);
  const abs = lvl(absolute?.verdict === V.PASS, absolute ? [`② absoluteQuality=${absolute.verdict}`, ...absolute.missing] : ["② absoluteQuality not provided"]);
  const res = lvl(research?.qualified === true, research ? ["③ research qualification not met", ...research.missing] : ["③ research qualification not provided"]);
  const perfBudget = lvl(perf?.budget === true, [`ⓐ perf budget (PB-1..PB-4)=${perf?.budget ?? "not provided"}`]);
  const perfFormal = lvl(perf?.formal === true, [`ⓑ formal perf (F1, F2–F4 stable, F4 measured)=${perf?.formal ?? "not provided"}`]);
  const ruleAok = absolute?.s5absRuleA?.verdict === V.PASS;
  const eligibleMissing = [...technical.missing, ...abs.missing, ...res.missing, ...perfBudget.missing, ...perfFormal.missing, ...(ruleAok ? [] : ["④ S5-abs (a) not PASS on every off-arm layer"])];
  const eligibleOk = technical.ok && abs.ok && res.ok && perfBudget.ok && perfFormal.ok && ruleAok;
  return {
    version: TACTIC_ACCEPTANCE_VERSION,
    levels: { technical, absolute: abs, research: res, perfBudget, perfFormal, eligible: lvl(eligibleOk, eligibleMissing), release: { ok: false, missing: ["⑤ not in scope for this sprint (contract §8)"] } },
    goNoGo: eligibleOk ? "GO" : "NO-GO",
    missing: eligibleOk ? [] : eligibleMissing,
  };
}
