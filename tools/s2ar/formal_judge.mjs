#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/formal_judge.mjs — Sprint 2A Recovery FORMAL analysis script (frozen at J0, before any formal data exists; 2026-11-27).
//
//  Contract: review/sprint2a-recovery/02_事前契約.md (r3, R0) §5 (candidate selection, identity), §6.1, §6.1.1, §6.1.2, §8;
//  03_執行紀錄.md「J0 前的判定細節釐清」; 04_基準報告.md §1 (MMI 0.0513, 1,884 career matches per arm), §5 (A class N/A).
//  Every verdict comes from tools/lib/tactic_acceptance_v32.mjs (imported, never modified). This file only (1) checks data completeness,
//  (2) turns tactic_measure / tactic_stress JSONL rows into the judge's input shapes, (3) applies the §5 selection rule, (4) writes the report.
//  Points the contract does not settle are TODO_MAIN constants below — they are NOT judging criteria invented here; the main conversation decides.
//
//  usage:
//    node tools/s2ar/formal_judge.mjs --plan=<s2ar_formal_plan.json> --data=<folder> --stress=<folder|file,...>
//        [--sideBias=<json>] [--perf=<json>] [--technical=<json>] --out=<json> [--md=<markdown>]
//  --data: one JSONL per layer / arm / candidate, file name  <layer>_<label>[_<anything>].jsonl  (layer career|tool|mech; label off|base|C1|C2;
//          shards allowed, e.g. career_C1_s0.jsonl). Any other *.jsonl in the folder ⇒ BLOCKED.
//  --stress: tactic_stress.mjs output rows (stress_*.jsonl under the folder(s), TD-TAC-71; an explicit file path is read as given); arms are told apart by (rulesetId, arm, variantRequested).
//  External json (optional; missing ⇒「未評估」, never established), all keyed by candidate id (TODO_MAIN EXTERNAL_JSON_SHAPE):
//    --sideBias  { "C1": { "verdict": "PASS" | "WARN" | "STOP" | "INCONCLUSIVE" }, ... }
//    --perf      { "C1": { "budget": true|false, "formal": true|false }, ... }          (§8 ⓐ ⓑ)
//    --technical { "C1": { "technicalQuality": true|false }, ... }                       (§8 ①)
//  Exit: 0 judged, 2 BLOCKED (data completeness failed ⇒ no verdict at all is written), 1 usage / crash.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as T from "../lib/tactic_acceptance_v32.mjs";

export const FORMAL_JUDGE_VERSION = "s2ar-formal-judge.v1";
//  tools/s2ar/tactic_measure.mjs MEASURE_SCHEMA (copied, not imported: importing that file loads src/ engine modules).
export const MEASURE_SCHEMA = "esmo.s2ar-tactic-measure.v1";
//  contract §6.1 層表「基準（career.v26／v1.3）」: the base arm must run tacticExec adaptive.v1.3; the off arm has no tacticExec (variant null).
export const BASE_VARIANT = "adaptive.v1.3";
export const LAYERS = Object.freeze(["career", "tool", "mech"]);
//  Sides that enter PM-1 / DQ-1 / S5 / S6 / X1 / L1 pairs: career「只計藍方」(contract §6.1 層表); tool both sides (04 §5: 600 T side-matches per 300 matches; 2A [R2J]:46).
export const PAIR_SIDES = Object.freeze({ career: Object.freeze(["blue"]), tool: Object.freeze(["blue", "red"]) });
//  Expected intent classes per layer (contract §6.1.2 table; 04 §5). A is N/A in the product (plan frozenValues.classA) — never judged, never PASS.
export const EXPECTED_CLASSES = Object.freeze({ career: Object.freeze(["N", "T"]), tool: Object.freeze(["T"]) });
export const CLASS_A_LABEL = "N/A（產品中不存在）";
//  tactic_stress.mjs COMBOS (AB/BA × STANDARD/SWAPPED) — copied for the same reason as MEASURE_SCHEMA.
export const STRESS_COMBOS = Object.freeze(["AB|STANDARD", "AB|SWAPPED", "BA|STANDARD", "BA|SWAPPED"]);
//  contract §5「兩個候選都 IMPROVED 時 … 差距小於 0.01 時選 C1」
export const SELECTION = Object.freeze({ tieGap: 0.01, tiePreferred: "C1" });
export const NOT_EVALUATED = "未評估";

/**
 *  Points the contract / plan / measurement tools leave open. Each has the value this script CURRENTLY uses (conservative); the main conversation
 *  must confirm or change them before J0. None relaxes a threshold.
 */
export const TODO_MAIN = Object.freeze([
  Object.freeze({ id: "CANDIDATE_REGISTRY_IN_PLAN", current: "plan.candidates.<id> = { variant, fingerprint } is REQUIRED; missing ⇒ BLOCKED",
    why: "contract §5: every formal row must carry the candidate id and fingerprint and be checked against the registration; the J0 plan draft has no such registry." }),
  Object.freeze({ id: "CANDIDATE_IDENTITY_FIELDS", current: "J0 2026-12-01: rows carry candidateId + candidateFingerprint (tools/lib/s2arCandidateRegistry.mjs); checked together with row.variant and provenance.fpComputed = fpRegistered = registry fingerprint (the moba-sim.v27 semantic fingerprint, 05 §7.6)",
    why: "tactic_measure rows have no candidateId / candidateFingerprint. provenance.fpComputed is the moba-sim fingerprint of the working tree, NOT the candidate semantic-file fingerprint of §5, so it cannot tell candidates apart." }),
  Object.freeze({ id: "FORMAL_CANDIDATES", current: "plan.formalCandidates if present, else every candidate in the plan; a candidate outside it must have 0 rows (else BLOCKED)",
    why: "an eliminated candidate (§5 淘汰) has no formal data; the plan does not say where the list of formal candidates is recorded." }),
  Object.freeze({ id: "CAREER_ACTIVITY_SIDES", current: "career activity / S2-A use blue (T) AND red (N) side-matches; every other career item is blue only",
    why: "§6.1 層表 says「只計藍方」for the career layer, while §6.1.2 / 04 §5 expect the career layer to cover N through the red AI side." }),
  Object.freeze({ id: "MECH_SIDES", current: "mechanism G1–G5 and L1 aggregate BOTH sides (both are forced aggressive)",
    why: "contract does not say; 2A s2a_analyze_v24.mjs:49-58 used every start of the cell." }),
  Object.freeze({ id: "STRESS_COMBOS_8", current: "judgeStress combos = 4 configurations × number of stress arms (base + candidate) that reached 75 effective seeds; E7/E2/E3 counts from the candidate arm only; E2 denominator = all candidate rows of the 75 effective seeds (2A [R2J]:146 s16.length)",
    why: "v3.2 judgeStress requires combos = 8 (contract §6.1 壓力列「75 × 8」), but tactic_stress.mjs runs 4 configurations per arm." }),
  Object.freeze({ id: "STRESS_PROVENANCE", current: "J0 2026-12-01: tactic_stress rows carry provenance (same object as tactic_measure) and candidate identity; gitHead must match the tactic rows, srcDirty === false",
    why: "completeness rule「每列的 provenance gitHead 一致，而且 srcDirty＝false」applied to every formal row." }),
  Object.freeze({ id: "SIDE_BIAS_CIRCULARITY", current: "③ needs a per-candidate side-bias verdict; missing ⇒ ③「未評估」⇒ selection「未評估」",
    why: "§8 ③ includes「紅藍 PASS」but §6.2 measures side bias on career.v27, i.e. after the selection that needs ③." }),
  Object.freeze({ id: "EXTERNAL_JSON_SHAPE", current: "sideBias / perf / technical json keyed by candidate id (see file header)", why: "no tool produces these files yet." }),
  Object.freeze({ id: "A_IN_PRODUCT_LAYERS", current: "any A-class side-match in the career or tool layer ⇒ BLOCKED",
    why: "plan frozenValues.classA says A is not produced by the product; A data there contradicts the frozen plan and v3.2 would otherwise judge it." }),
]);

// ---------------------------------------------------------------------------- small helpers
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const r4 = (x) => (isNum(x) ? Math.round(x * 1e4) / 1e4 : x ?? null);
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const sum = (xs) => xs.reduce((s, x) => s + x, 0);
const ci3 = (c) => (c ? [r4(c.lower), r4(c.upper)] : null);
export const slotOf = (r) => (r.layer === "career" ? r.tier : r.cfg);
const keyOf = (r) => `${r.seed}|${slotOf(r)}`;

/** "284001..285255 odd (628)" ⇒ [284001, 284003, …]; the count must match. */
export function parseSeedSpec(s) {
  const m = /^(\d+)\.\.(\d+) odd \((\d+)\)$/.exec(String(s ?? "").trim());
  if (!m) throw new Error(`unparseable seed spec "${s}"`);
  const a = +m[1], b = +m[2], n = +m[3];
  if (a % 2 !== 1 || b % 2 !== 1 || b < a) throw new Error(`seed spec "${s}": bounds must be odd and ordered`);
  const out = []; for (let x = a; x <= b; x += 2) out.push(x);
  if (out.length !== n) throw new Error(`seed spec "${s}": ${out.length} seeds ≠ declared ${n}`);
  return out;
}
/** "286001.. odd, stop at 75 effective, max 286239" ⇒ { from, target, max } */
export function parseStressSpec(s) {
  const m = /^(\d+)\.\. odd, stop at (\d+) effective, max (\d+)$/.exec(String(s ?? "").trim());
  if (!m) throw new Error(`unparseable stress seed spec "${s}"`);
  return { from: +m[1], target: +m[2], max: +m[3] };
}

/** Plan ⇒ per-layer seeds, slots and arms. label = candidate id, or "off" / "base". */
export function planSpec(plan) {
  const L = plan?.tactic?.layers;
  if (!L) throw new Error("plan.tactic.layers missing");
  const fv = plan.frozenValues ?? {};
  const layers = {};
  for (const name of LAYERS) {
    const P = L[name];
    if (!P) throw new Error(`plan layer ${name} missing`);
    const seeds = parseSeedSpec(P.seeds);
    const slots = name === "career" ? P.tiers : name === "tool" ? P.cfg : ["inv"];
    if (!Array.isArray(slots) || !slots.length) throw new Error(`plan layer ${name}: tiers / cfg missing`);
    //  J0 (2026-12-01, 05_候選設計.md §7.1): a candidate arm = arm "cand" on the v27 ruleset with its tacticExec variant (no research rulesets).
    const arms = P.arms.map((a) => ({ label: a.candidate ?? a.arm, arm: a.arm, ruleset: a.ruleset, candidate: a.candidate ?? null, variant: a.variant ?? null }));
    for (const a of arms) {
      if (a.candidate && (a.arm !== "cand" || !a.variant)) throw new Error(`plan layer ${name}: candidate arm ${a.candidate} must be arm "cand" with a variant`);
      if (!a.candidate && a.variant) throw new Error(`plan layer ${name}: non-candidate arm ${a.label} must not carry a variant`);
      const R = plan.candidates?.[a.candidate];
      if (a.candidate && R && R.variant !== a.variant) throw new Error(`plan layer ${name}: arm ${a.candidate} variant ${a.variant} ≠ registry ${R.variant}`);
    }
    const labels = arms.map((a) => a.label);
    if (new Set(labels).size !== labels.length) throw new Error(`plan layer ${name}: duplicate arm labels ${labels}`);
    layers[name] = { seeds, slots, arms };
  }
  if (fv.careerSeeds && (layers.career.seeds[0] !== fv.careerSeeds.from || layers.career.seeds.at(-1) !== fv.careerSeeds.to || layers.career.seeds.length !== fv.careerSeeds.count))
    throw new Error("plan: tactic.layers.career.seeds ≠ frozenValues.careerSeeds");
  const n = layers.career.seeds.length * layers.career.slots.length;
  if (isNum(fv.careerMatchesPerArm) && fv.careerMatchesPerArm !== n) throw new Error(`plan: careerMatchesPerArm ${fv.careerMatchesPerArm} ≠ seeds × tiers ${n}`);
  if (!isNum(fv.mmi) || fv.mmi <= 0) throw new Error("plan: frozenValues.mmi missing");
  const candidates = [...new Set(LAYERS.flatMap((l) => layers[l].arms.map((a) => a.candidate).filter(Boolean)))];
  const formal = Array.isArray(plan.formalCandidates) ? plan.formalCandidates : candidates;
  for (const c of formal) if (!candidates.includes(c)) throw new Error(`plan.formalCandidates: ${c} is not a candidate of the plan`);
  const stress = parseStressSpec(L.stress?.seeds);
  const toolRuleset = (label) => layers.tool.arms.find((a) => a.label === label)?.ruleset ?? null;
  //  stress rows are keyed like tactic_stress armKey: rulesetId | arm | variantRequested (the tool layer's arm of the same label)
  const stressKey = (label) => { const a = layers.tool.arms.find((x) => x.label === label); return a ? `${a.ruleset}|${a.arm}|${a.variant ?? "-"}` : null; };
  return { layers, candidates, formal, mmi: fv.mmi, careerN: n, stress, toolRuleset, stressKey, registry: plan.candidates ?? null };
}

// ---------------------------------------------------------------------------- data completeness (BLOCKED on any failure)
/**
 * groups: { "<layer>|<label>": rows[] }. stressRows: rows[]. Returns { ok, checks: [{ id, ok, detail }], gitHead, fallbackIdentity }.
 */
export function checkIntegrity(spec, groups, stressRows) {
  const checks = [], add = (id, ok, detail = "") => checks.push({ id, ok: !!ok, detail });
  const heads = new Set();
  const expectedGroups = new Set();
  for (const layer of LAYERS) for (const a of spec.layers[layer].arms) if (!a.candidate || spec.formal.includes(a.candidate)) expectedGroups.add(`${layer}|${a.label}`);
  for (const g of Object.keys(groups)) {
    if (!expectedGroups.has(g) && (groups[g]?.length ?? 0) > 0) add(`unexpected-group:${g}`, false, `${groups[g].length} rows for a layer / arm that is not formal in the plan`);
  }
  //  registry (TODO_MAIN CANDIDATE_REGISTRY_IN_PLAN)
  for (const c of spec.formal) {
    const R = spec.registry?.[c];
    add(`registry:${c}`, R && typeof R.variant === "string" && typeof R.fingerprint === "string", R ? JSON.stringify(R) : "plan.candidates missing (TODO_MAIN CANDIDATE_REGISTRY_IN_PLAN)");
  }
  for (const layer of LAYERS) {
    const P = spec.layers[layer], seedSet = new Set(P.seeds), want = new Set(P.seeds.flatMap((s) => P.slots.map((t) => `${s}|${t}`)));
    for (const a of P.arms) {
      const g = `${layer}|${a.label}`;
      if (!expectedGroups.has(g)) continue;
      const rows = groups[g] ?? [], seen = new Map(), bad = { schema: 0, spec: 0, seed: 0, dirty: 0, prov: 0, ident: 0, classA: 0 };
      const R = a.candidate ? spec.registry?.[a.candidate] : null;
      for (const r of rows) {
        if (r?.schema !== MEASURE_SCHEMA) bad.schema++;
        if (r.layer !== layer || r.arm !== a.arm || r.rulesetId !== a.ruleset || (r.variantRequested ?? null) !== a.variant || (r.theta ?? null) !== null || !P.slots.includes(slotOf(r))) bad.spec++;
        if (!seedSet.has(r.seed)) bad.seed++;
        const k = keyOf(r); seen.set(k, (seen.get(k) ?? 0) + 1);
        const pv = r.provenance;
        if (!pv || typeof pv.gitHead !== "string" || !pv.gitHead) bad.prov++; else heads.add(pv.gitHead);
        if (pv?.srcDirty !== false) bad.dirty++;
        //  identity (TODO_MAIN CANDIDATE_IDENTITY_FIELDS fallback: variant + provenance.fpComputed)
        const fpOk = typeof pv?.fpComputed === "string" && pv.fpComputed === pv.fpRegistered;
        if (a.label === "off") { if (r.variant !== null || !fpOk) bad.ident++; }
        else if (a.label === "base") { if (r.variant !== BASE_VARIANT || !fpOk) bad.ident++; }
        else if (!R || r.variant !== R.variant || !fpOk || pv.fpComputed !== R.fingerprint || r.candidateId !== a.candidate || r.candidateFingerprint !== R.fingerprint) bad.ident++;
        if (layer !== "mech" && ["blue", "red"].some((S) => { try { return T.intentClassOf(r.sides?.[S]?.posture) === "A"; } catch { return false; } })) bad.classA++;
      }
      const dup = [...seen.values()].filter((n) => n > 1).length, missing = [...want].filter((k) => !seen.has(k)).length;
      add(`rows:${g}`, rows.length === want.size && !dup && !missing && !bad.spec && !bad.seed, `rows ${rows.length} / planned ${want.size}, duplicate keys ${dup}, missing ${missing}, off-spec ${bad.spec}, seed not in plan ${bad.seed}`);
      add(`schema:${g}`, !bad.schema, `rows with schema ≠ ${MEASURE_SCHEMA}: ${bad.schema}`);
      add(`provenance:${g}`, !bad.prov && !bad.dirty, `rows without gitHead ${bad.prov}, rows with srcDirty ≠ false ${bad.dirty}`);
      add(`identity:${g}`, !bad.ident, `rows failing identity ${bad.ident} (${a.label === "off" ? "variant null" : a.label === "base" ? `variant ${BASE_VARIANT}` : `variant ${R?.variant} + fingerprint ${R?.fingerprint}`}; fpComputed = fpRegistered)`);
      if (layer !== "mech") add(`classA:${g}`, !bad.classA, `rows with an A-class side ${bad.classA} (TODO_MAIN A_IN_PRODUCT_LAYERS)`);
    }
  }
  //  stress (contract §4: from 286001, odd, stop at 75 effective seeds, max 286239)
  const S = spec.stress, armsWanted = new Map([[spec.stressKey("base"), "base"], ...spec.formal.map((c) => [spec.stressKey(c), c])]);
  const stressBy = new Map();
  for (const r of stressRows ?? []) { const k = `${r.rulesetId}|${r.arm}|${r.variantRequested ?? "-"}`; if (!stressBy.has(k)) stressBy.set(k, []); stressBy.get(k).push(r); }
  for (const k of stressBy.keys()) if (!armsWanted.has(k)) add(`stress-unexpected:${k}`, false, `${stressBy.get(k).length} stress rows of an arm that is not formal`);
  const stressEff = {};
  for (const [k, label] of armsWanted) {
    const rows = stressBy.get(k) ?? [], R = label === "base" ? null : spec.registry?.[label];
    const seen = new Map(); let prov = 0, dirty = 0, ident = 0, range = 0;
    for (const r of rows) {
      const ck = `${r.seed}|${r.cfg}|${r.layout}`; seen.set(ck, (seen.get(ck) ?? 0) + 1);
      if (!(r.seed >= S.from && r.seed <= S.max && r.seed % 2 === 1) || !STRESS_COMBOS.includes(`${r.cfg}|${r.layout}`)) range++;
      const pv = r.provenance;
      if (!pv || typeof pv.gitHead !== "string" || !pv.gitHead) prov++; else heads.add(pv.gitHead);
      if (pv?.srcDirty !== false) dirty++;
      if (label === "base" ? r.variant !== BASE_VARIANT : !R || r.variant !== R.variant || r.candidateId !== label || r.candidateFingerprint !== R.fingerprint || pv?.fpComputed !== R.fingerprint) ident++;
    }
    const dup = [...seen.values()].filter((n) => n > 1).length;
    const walked = [...new Set(rows.map((r) => r.seed))].sort((a, b) => a - b);
    const contiguous = walked.every((s, i) => s === S.from + 2 * i);
    const eff = walked.filter((s) => STRESS_COMBOS.every((c) => rows.some((r) => r.seed === s && `${r.cfg}|${r.layout}` === c && r.completed === true)));
    const stopOk = eff.length >= S.target ? walked.at(-1) === eff[S.target - 1] : walked.at(-1) === S.max;
    stressEff[label] = eff.slice(0, S.target);
    add(`stress-rows:${label}`, rows.length > 0 && !dup && !range && contiguous && stopOk,
      `rows ${rows.length}, seeds walked ${walked.length} (contiguous ${contiguous}), effective ${eff.length}, stop rule ${stopOk ? "ok" : "violated"}, duplicates ${dup}, out of range ${range}`);
    add(`stress-provenance:${label}`, rows.length > 0 && !prov && !dirty, `rows without provenance.gitHead ${prov}, srcDirty ≠ false ${dirty} (TODO_MAIN STRESS_PROVENANCE)`);
    add(`stress-identity:${label}`, rows.length > 0 && !ident, `rows failing variant identity ${ident}`);
  }
  add("gitHead-consistent", heads.size === 1, `distinct gitHead values: ${[...heads].map((h) => h.slice(0, 8)).join(", ") || "none"}`);
  return { ok: checks.every((c) => c.ok), checks, gitHead: heads.size === 1 ? [...heads][0] : null, stressEff,
    fallbackIdentity: "candidate id / fingerprint checked through candidateId, candidateFingerprint, row.variant and provenance.fpComputed (TODO_MAIN CANDIDATE_IDENTITY_FIELDS, J0)" };
}

// ---------------------------------------------------------------------------- judge input builders (exported for the self-test)
const index = (rows) => new Map(rows.map((r) => [keyOf(r), r]));
const campsTotal = (s) => (s.ownCampKills ?? 0) + (s.enemyCampKills ?? 0);
const per10 = (s, r) => (isNum(r.endT) && r.endT > 0 ? s.deaths / (r.endT / 600) : NaN);

/** PM-1 records (contract §6.1): blue pm1.blue.count only, paired by (seed, tier). */
export function pm1Records(candRows, baseRows) {
  const B = index(baseRows);
  return candRows.map((r) => { const b = B.get(keyOf(r)); return { seed: r.seed, tier: r.tier, cand: r.pm1.blue.count, base: b.pm1.blue.count, candWeighted: r.pm1.blue.weighted, baseWeighted: b.pm1.blue.weighted }; });
}
/** Side-match records for activity / S2-A. */
export function sideRecords(rows, sides) {
  return rows.flatMap((r) => sides.map((S) => ({ seed: r.seed, matchId: slotOf(r), side: S, posture: r.sides[S].posture, departures: r.sides[S].departures, arrived: r.sides[S].arrived })));
}
/** candidate − off pairs per side-match: deaths, tower deaths, own + enemy camps (S6 vs off), deaths per 10 min (report only). */
export function offPairs(candRows, offRows, sides) {
  const O = index(offRows);
  return candRows.flatMap((r) => { const o = O.get(keyOf(r)); return sides.map((S) => {
    const c = r.sides[S], f = o.sides[S];
    return { seed: r.seed, posture: c.posture, deathsDiff: c.deaths - f.deaths, towerDeathsDiff: c.towerDeaths - f.towerDeaths, campsDiff: campsTotal(c) - campsTotal(f), deathsPer10Diff: per10(c, r) - per10(f, o) };
  }); });
}
/** candidate − base pairs: S5-rel, S6 own-camp NI (ownCampsDiff = candidate own camps − base own camps), X1 (campsDiff = own + enemy). */
export function vsBasePairs(candRows, baseRows, sides) {
  const B = index(baseRows);
  return candRows.flatMap((r) => { const b = B.get(keyOf(r)); return sides.map((S) => {
    const c = r.sides[S], x = b.sides[S];
    return { seed: r.seed, deathsDiff: c.deaths - x.deaths, towerDeathsDiff: c.towerDeaths - x.towerDeaths, ownCampsDiff: c.ownCampKills - x.ownCampKills, campsDiff: campsTotal(c) - campsTotal(x) };
  }); });
}
export const startsOf = (rows, sides) => rows.flatMap((r) => (r.starts ?? []).filter((s) => sides.includes(s.side)).map((s) => ({ ...s, seed: r.seed })));
/** Mechanism duo counts (2A s2a_analyze_v24.mjs:58-66 definitions) + G5 waits (2A [R2J]:104: max over rows, every row must carry duoWaits). */
export function duoCounts(rows, sides) {
  const ds = startsOf(rows, sides).filter((s) => s.duo);
  return { planned: ds.length, gathered: ds.filter((s) => s.duo.gathered).length, leaderArrived: ds.filter((s) => s.arrived).length,
    bothArrived: ds.filter((s) => s.duo.arrive?.both).length, timeout: ds.filter((s) => s.endReason === "gather_timeout").length,
    released: ds.filter((s) => s.duo.end === "gather_timeout_solo").length, stuck: ds.filter((s) => s.endReason === "stuck").length,
    partnerMaxSec: rows.length && rows.every((r) => r.duoWaits) ? Math.max(0, ...rows.map((r) => r.duoWaits.partnerMaxSec ?? 0)) : null,
    leaderHoldMaxSec: rows.length && rows.every((r) => r.duoWaits) ? Math.max(0, ...rows.map((r) => r.duoWaits.leaderHoldMaxSec ?? 0)) : null };
}
/** DQ-1 (report only): deadAtStart / departures, seed-cluster bootstrap 95%. */
export function dq1Of(rows, sides) {
  const recs = rows.flatMap((r) => sides.map((S) => ({ seed: r.seed, dep: r.dq1?.[S]?.departures ?? 0, dead: r.dq1?.[S]?.deadAtStart ?? 0, unknown: r.dq1?.[S]?.unknown ?? 0 })));
  const dep = sum(recs.map((x) => x.dep)), dead = sum(recs.map((x) => x.dead)), unknown = sum(recs.map((x) => x.unknown));
  if (!dep) return { departures: 0, deadAtStart: 0, unknown, value: null, ci95: null, reason: "no departures" };
  let degenerate = 0;
  const ci = T.clusterBootstrap(recs, (rs) => { const d = sum(rs.map((x) => x.dep)); if (!d) { degenerate++; return 0; } return sum(rs.map((x) => x.dead)) / d; }, { level: 0.95 });
  return { departures: dep, deadAtStart: dead, unknown, value: r4(dead / dep), ci95: degenerate ? null : ci3(ci), degenerateResamples: degenerate };
}
/** Stress aggregate for judgeStress (TODO_MAIN STRESS_COMBOS_8). */
export function stressInput(rowsByLabel, effByLabel, label, target) {
  const eff = new Set(effByLabel[label] ?? []), rows = (rowsByLabel[label] ?? []).filter((r) => eff.has(r.seed));
  const fin = rows.filter((r) => r.over);
  const armsComplete = ["base", label].filter((l) => (effByLabel[l]?.length ?? 0) === target).length;
  return { effectiveSeeds: eff.size, combos: STRESS_COMBOS.length * armsComplete, finished: fin.length, blueWins: fin.filter((r) => r.winner === "blue").length,
    injected: rows.length, noWaveHits: sum(rows.map((r) => r.noWaveHits ?? 0)) };
}

// ---------------------------------------------------------------------------- §5 selection
/**
 * cands: [{ id, research: "成立" | "不成立" | "未評估", pm1Point }]. Only research "成立" candidates can be selected; largest PM-1 point;
 * top two within 0.01 ⇒ C1; any candidate「未評估」⇒ the selection itself is「未評估」; none ⇒ no selection.
 */
export function selectCandidate(cands) {
  if (cands.some((c) => c.research === NOT_EVALUATED)) return { status: NOT_EVALUATED, selected: null, reason: `③ 未評估：${cands.filter((c) => c.research === NOT_EVALUATED).map((c) => c.id).join("、")}` };
  const q = cands.filter((c) => c.research === "成立").sort((a, b) => b.pm1Point - a.pm1Point);
  if (!q.length) return { status: "NONE", selected: null, reason: "沒有任何候選的 ③ 研發資格成立 ⇒ 不選（v27 停在骨架＋效能）" };
  if (q.length === 1) return { status: "SELECTED", selected: q[0].id, reason: `只有 ${q[0].id} 的 ③ 成立` };
  const gap = q[0].pm1Point - q[1].pm1Point;
  if (gap < SELECTION.tieGap && [q[0].id, q[1].id].includes(SELECTION.tiePreferred))
    return { status: "SELECTED", selected: SELECTION.tiePreferred, reason: `PM-1 點估計差 ${r4(gap)} < ${SELECTION.tieGap} ⇒ 選 ${SELECTION.tiePreferred}` };
  return { status: "SELECTED", selected: q[0].id, reason: `PM-1 點估計最大（差 ${r4(gap)} ≥ ${SELECTION.tieGap}）` };
}

// ---------------------------------------------------------------------------- report entries
const TH = T.THRESHOLDS, TV = T.THRESHOLDS_V32;
const THR = {
  pm1: (mmi) => `97.5% 區間下界 > 0 且點估計 ≥ MMI ${mmi} ⇒ IMPROVED；上界 < 0 ⇒ WORSE；其他 INCONCLUSIVE`,
  N: `C1 上界 ≤ ${TH.N.c1Max}；每類 ≥ ${TH.minSides} 邊場`,
  T: `C1 ∈ [${TH.T.c1Min}, ${TH.T.c1Max}] 且 C2 ≥ 1/3；每類 ≥ ${TH.minSides} 邊場`,
  A: `C1 ∈ [${TH.A.c1Min}, ${TH.A.c1Max}] 且 C2 ≥ ${TH.A.c2Min}（只報）`,
  s2a: `出發 ≥ ${TV.S2A.minStarts} 且 95% 下界 ≥ ${TV.S2A.lowerMin}`,
  s5abs: `對 off：被塔擊殺上界 ≤ +${TH.S5abs.towerDeathsUpperMax}、陣亡上界 ≤ +${TH.S5abs.deathsUpperMax}；配對 ≥ ${TV.S5absMinPairs}`,
  s6abs: `對 off：營地（自家＋敵方）95% 下界 ≥ ${TV.S6abs.lowerMin}`,
  s5rel: `對基準：陣亡上界 < +${TH.S5rel.deaths}、被塔擊殺上界 < +${TH.S5rel.towerDeaths}（NI）`,
  s6rel: `對基準：自家營地 95% 下界 > ${TH.S5rel.camps}（NI）`,
  x1: `對基準：陣亡上界 > +${TV.X1.deathsUpper} 或營地下界 < ${TV.X1.campsLower} ⇒ STOP_SIGNAL`,
  l1: `看不見卻結束 ≤ ${TV.L1.hiddenMax} 且可見性未知 = 0`,
  G1: `≥ ${TV.G1.min}（只報；雙人出發 ≥ ${TV.G1.duoMin}）`, G2: `Wilson 下界 ≥ ${TV.G2.min}；雙人出發 ≥ ${TV.G2.duoMin}、帶隊者到達 ≥ ${TV.G2.nMin}`,
  G3: `Wilson 上界 ≤ ${TV.G3.max}；雙人出發 ≥ ${TV.G3.duoMin}`, G4: `Wilson 上界 ≤ ${TV.G4.max}；雙人出發 ≥ ${TV.G4.duoMin}`,
  G5: `隊友任務 ≤ ${TV.G5.partnerCap} 秒、帶隊者停留 ≤ ${TV.G5.holdCap} 秒`,
  E7: `藍方勝率 Wilson 95% ⊂ [${TV.E7.lower}, ${TV.E7.upper}]；${TV.stress.effectiveSeeds} 有效 seeds × ${TV.stress.combos}`,
  E2: `完賽 Wilson 95% 下界 ≥ ${TV.E2.min}`, E3: `無兵線打主堡 = ${TV.E3.noWaveHitsMax}`,
};
const E = (id, fn, verdict, { value = null, interval = null, n = null, threshold = "", note = "" } = {}) => ({ id, fn, verdict, value, interval, n, threshold, note });

// ---------------------------------------------------------------------------- one candidate
function judgeCandidate(cand, spec, groups, stressByLabel, integrity, ext) {
  const g = (layer, label) => groups[`${layer}|${label}`] ?? [];
  const entries = [];
  //  PM-1
  const pm1 = T.judgePm1(pm1Records(g("career", cand), g("career", "base")), { mmi: spec.mmi, plannedN: spec.careerN });
  entries.push(E("PM-1（藍方，同 seed 同層配對，候選 − 基準）", "judgePm1", pm1.verdict, { value: r4(pm1.point), interval: [r4(pm1.lower), r4(pm1.upper)], n: pm1.n, threshold: THR.pm1(spec.mmi),
    note: `候選平均 ${r4(pm1.candMean)}、基準平均 ${r4(pm1.baseMean)}；seeds ${pm1.seeds}${pm1.reason ? "；" + pm1.reason : ""}` }));
  if (pm1.weighted_reportOnly) entries.push(E("PM-1 依 C.value 加權（只報）", "judgePm1.weighted_reportOnly", "REPORT_ONLY", { value: r4(pm1.weighted_reportOnly.point), interval: ci3(pm1.weighted_reportOnly), n: pm1.n }));
  //  DQ-1 (report only)
  const dq1 = { career: dq1Of(g("career", cand), PAIR_SIDES.career), careerBase: dq1Of(g("career", "base"), PAIR_SIDES.career), tool: dq1Of(g("tool", cand), PAIR_SIDES.tool), mech: dq1Of(g("mech", cand), ["blue", "red"]) };
  for (const [k, d] of Object.entries(dq1)) entries.push(E(`DQ-1 ${k}（只報）`, "clusterBootstrap", "REPORT_ONLY", { value: d.value, interval: d.ci95, n: d.departures, threshold: "只報（內生分母，不當門檻）", note: `已死 ${d.deadAtStart}、未知 ${d.unknown}` }));
  //  ② absolute quality (S5-abs (a))
  const absLayers = {}, rqLayers = {};
  for (const layer of ["career", "tool"]) {
    const ps = PAIR_SIDES[layer], actSides = ["blue", "red"]; // TODO_MAIN CAREER_ACTIVITY_SIDES (tool: both sides by construction)
    const candOff = offPairs(g(layer, cand), g(layer, "off"), ps), baseOff = offPairs(g(layer, "base"), g(layer, "off"), ps);
    absLayers[layer] = { expectedClasses: EXPECTED_CLASSES[layer], sides: sideRecords(g(layer, cand), actSides), offPairs: candOff, base: { sides: sideRecords(g(layer, "base"), actSides), offPairs: baseOff } };
    rqLayers[layer] = { candOffPairs: candOff, baseOffPairs: baseOff, candVsBasePairs: vsBasePairs(g(layer, cand), g(layer, "base"), ps), starts: startsOf(g(layer, cand), ps) };
  }
  const absolute = T.judgeAbsoluteQuality({ layers: absLayers });
  for (const layer of ["career", "tool"]) {
    const A = absolute.layers[layer];
    for (const c of A.classes) {
      const a = A.activity[c];
      entries.push(E(`${layer} 活躍度 ${c}`, "judgeActivity（經 judgeLayerAbsolute）", a.verdict, { value: { C1: r4(a.c1?.point), C2: r4(a.c2?.point) }, interval: { C1: ci3(a.c1), C2: ci3(a.c2) }, n: a.n, threshold: THR[c], note: a.reason ?? "" }));
      if (c !== "N") { const s = A.s2a[c]; entries.push(E(`${layer} S2-A ${c}`, "judgeS2A（經 judgeLayerAbsolute）", s.verdict, { value: r4(s.value), interval: ci3(s.ci), n: s.starts, threshold: THR.s2a, note: s.reason ?? "" })); }
    }
    entries.push(E(`${layer} 活躍度 A`, "—", CLASS_A_LABEL, { n: 0, threshold: "不判定（plan frozenValues.classA）" }));
    entries.push(E(`${layer} S5-abs 候選對 off（(a)）`, "judgeS5AbsV32", A.s5abs.verdict, { value: { deaths: r4(A.s5abs.deaths?.point), towerDeaths: r4(A.s5abs.towerDeaths?.point) }, interval: { deaths: ci3(A.s5abs.deaths), towerDeaths: ci3(A.s5abs.towerDeaths) }, n: A.s5abs.n, threshold: THR.s5abs, note: A.s5abs.reason ?? "" }));
    entries.push(E(`${layer} S6 候選對 off`, "judgeS6Abs", A.s6abs.verdict, { value: r4(A.s6abs.camps?.point), interval: ci3(A.s6abs.camps), n: A.s6abs.n ?? 0, threshold: THR.s6abs, note: A.s6abs.reason ?? "" }));
    if (A.reportOnly.deathsPer10Diff) entries.push(E(`${layer} 每 10 分鐘陣亡 候選 − off（只報）`, "clusterBootstrap", "REPORT_ONLY", { value: r4(A.reportOnly.deathsPer10Diff.point), interval: ci3(A.reportOnly.deathsPer10Diff), n: A.s5abs.n }));
  }
  entries.push(E("S5-abs 規則 (a)（每個有 off 臂的層）", "s5AbsRuleA", absolute.s5absRuleA.verdict, { threshold: "生涯、工具兩層都 PASS", note: absolute.s5absRuleA.missing.join("；") }));
  entries.push(E("② 絕對戰術品質", "judgeAbsoluteQuality", absolute.verdict, { threshold: "活躍度（N、T）、S2-A（T）、S5-abs (a)、S6 對 off 全部 PASS", note: absolute.missing.join("；") }));
  //  mechanism, stress, external side bias
  const mrows = g("mech", cand), msides = ["blue", "red"]; // TODO_MAIN MECH_SIDES
  const duo = duoCounts(mrows, msides), mechanism = T.judgeMechanism(duo, startsOf(mrows, msides));
  for (const k of ["G1", "G2", "G3", "G4"]) { const x = mechanism[k]; entries.push(E(`機制層 ${k}${k === "G1" ? "（只報）" : ""}`, "judgeMechanism", x.verdict, { value: r4(x.p), interval: x.ci ? x.ci.map(r4) : null, n: x.n, threshold: THR[k], note: x.reason ?? "" })); }
  entries.push(E("機制層 G5", "judgeMechanism", mechanism.G5.verdict, { value: { partnerMaxSec: mechanism.G5.partnerMaxSec, leaderHoldMaxSec: mechanism.G5.leaderHoldMaxSec }, n: mrows.length, threshold: THR.G5 }));
  entries.push(E("機制層 L1", "judgeMechanism → judgeL1", mechanism.L1.verdict, { value: mechanism.L1.hiddenEnds, n: mechanism.L1.campEnds, threshold: THR.l1, note: `可見性未知 ${mechanism.L1.unknown}` }));
  const mA = T.classifyRecords(sideRecords(mrows, msides)).A;
  const mAct = mA.length ? T.judgeActivity("A", mA) : null;
  entries.push(E("機制層 活躍度 A（只報，不判定）", "judgeActivity", "REPORT_ONLY", { value: mAct ? { C1: r4(mAct.c1?.point), C2: r4(mAct.c2?.point), wouldBe: mAct.verdict } : null, interval: mAct ? { C1: ci3(mAct.c1), C2: ci3(mAct.c2) } : null, n: mA.length, threshold: THR.A }));
  const sIn = stressInput(stressByLabel, integrity.stressEff, cand, spec.stress.target), stress = T.judgeStress(sIn);
  entries.push(E("壓力 E7 紅藍", "judgeStress", stress.E7.verdict, { value: r4(stress.E7.rate), interval: stress.E7.ci ? stress.E7.ci.map(r4) : null, n: sIn.finished, threshold: THR.E7, note: `effectiveSeeds ${sIn.effectiveSeeds}、combos ${sIn.combos}（TODO_MAIN STRESS_COMBOS_8）${stress.E7.reason ? "；" + stress.E7.reason : ""}` }));
  entries.push(E("壓力 E2 完賽", "judgeStress", stress.E2.verdict, { value: sIn.injected ? r4(sIn.finished / sIn.injected) : null, interval: stress.E2.ci ? stress.E2.ci.map(r4) : null, n: sIn.injected, threshold: THR.E2 }));
  entries.push(E("壓力 E3 兵線閘門", "judgeStress", stress.E3.verdict, { value: sIn.noWaveHits, n: sIn.injected, threshold: THR.E3 }));
  const sideBias = ext.sideBias?.[cand]?.verdict ?? undefined;
  //  ③ research qualification
  const research = T.judgeResearchQualification({ pm1, layers: rqLayers, mechanism, stress, sideBias });
  for (const layer of ["career", "tool"]) {
    const B = research.s5Grading.ruleB.perLayer[layer], rel = T.judgeS5Rel(rqLayers[layer].candVsBasePairs), baseAbs = T.judgeS5AbsV32(rqLayers[layer].baseOffPairs);
    entries.push(E(`${layer} S5-abs 基準對 off（供 (b)）`, "judgeS5AbsV32", baseAbs.verdict, { value: { deaths: r4(baseAbs.deaths?.point), towerDeaths: r4(baseAbs.towerDeaths?.point) }, interval: { deaths: ci3(baseAbs.deaths), towerDeaths: ci3(baseAbs.towerDeaths) }, n: baseAbs.n, threshold: THR.s5abs }));
    entries.push(E(`${layer} S5-rel 對基準`, "judgeS5Rel", `deaths ${rel.parts?.deaths ?? rel.verdict} / towerDeaths ${rel.parts?.towerDeaths ?? rel.verdict}`, { value: { deaths: r4(rel.deaths?.point), towerDeaths: r4(rel.towerDeaths?.point) }, interval: { deaths: ci3(rel.deaths), towerDeaths: ci3(rel.towerDeaths) }, n: rqLayers[layer].candVsBasePairs.length, threshold: THR.s5rel }));
    entries.push(E(`${layer} S5-abs 規則 (b)＋S5-rel NI`, "s5AbsRuleB（經 judgeResearchQualification）", B.verdict, { threshold: "候選 FAIL 且基準 PASS ⇒ FAIL；基準同樣 FAIL 照實標記；S5-rel 兩項 NI", note: `cand ${B.cand} / base ${B.base}${B.baseSameFail ? "（基準同樣 FAIL）" : ""}` }));
    const P = research.perLayer[layer], s6 = P.S6relDetail;
    entries.push(E(`${layer} S6 自家營地 NI（ownCampsDiff）`, "judgeS6Rel", P.S6rel, { value: r4(s6?.ownCamps?.point), interval: ci3(s6?.ownCamps), n: rqLayers[layer].candVsBasePairs.length, threshold: THR.s6rel, note: `${s6?.reason ?? ""} 自家＋敵方合計只報：${r4(s6?.totalReportOnly?.camps?.point)} ${JSON.stringify(ci3(s6?.totalReportOnly?.camps))}` }));
    entries.push(E(`${layer} X1`, "judgeX1", P.X1.verdict, { value: { deaths: r4(P.X1.deaths?.point), camps: r4(P.X1.camps?.point) }, interval: { deaths: ci3(P.X1.deaths), camps: ci3(P.X1.camps) }, n: P.X1.n ?? 0, threshold: THR.x1 }));
    entries.push(E(`${layer} L1`, "judgeL1", P.L1.verdict, { value: P.L1.hiddenEnds, n: P.L1.campEnds, threshold: THR.l1, note: `可見性未知 ${P.L1.unknown}` }));
  }
  entries.push(E("紅藍（外部輸入）", "judgeResearchQualification.sideBias", sideBias ?? NOT_EVALUATED, { threshold: "PASS 才成立（§6.2）" }));
  const onlyExternalMissing = !research.qualified && Object.entries(research.items).every(([k, v]) => v.ok || (k === "sideBias" && v.verdict === "MISSING"));
  const researchStatus = research.qualified ? "成立" : onlyExternalMissing ? NOT_EVALUATED : "不成立";
  entries.push(E("③ 研發資格", "judgeResearchQualification", researchStatus, { threshold: "§8 ③ 全部項目", note: research.missing.join("；") }));
  //  conclusions (①, ⓐ, ⓑ external)
  const tq = ext.technical?.[cand]?.technicalQuality, pf = ext.perf?.[cand];
  const conclusions = T.judgeConclusions({ technicalQuality: tq, absolute, research, perf: pf ? { budget: pf.budget, formal: pf.formal } : undefined });
  const disp = (provided, ok) => (provided ? (ok ? "成立" : "不成立") : NOT_EVALUATED);
  const lv = conclusions.levels;
  const levels = {
    "① 技術品質": disp(typeof tq === "boolean", lv.technical.ok),
    "② 絕對戰術品質": lv.absolute.ok ? "成立" : "不成立",
    "③ 研發資格": researchStatus,
    "ⓐ 分層預算": disp(typeof pf?.budget === "boolean", lv.perfBudget.ok),
    "ⓑ 正式效能": disp(typeof pf?.formal === "boolean", lv.perfFormal.ok),
  };
  const anyFail = Object.values(levels).includes("不成立"), anyNE = Object.values(levels).includes(NOT_EVALUATED);
  levels["④ ELIGIBLE"] = lv.eligible.ok ? "成立" : anyFail ? "不成立" : anyNE ? NOT_EVALUATED : "不成立";
  return { candidate: cand, pm1, dq1, absolute, mechanism, duo, stressInput: sIn, stress, research, researchStatus, conclusions, levels, entries };
}

// ---------------------------------------------------------------------------- whole judgement
/**
 * Pure: plan + grouped rows ⇒ report object. BLOCKED ⇒ only the completeness checks are returned (no verdict of any kind).
 * ext: { sideBias, perf, technical } (parsed json or null).
 */
export function judgeFormal({ plan, groups, stressRows, ext = {}, inputs = {} }) {
  const head = { tool: "tools/s2ar/formal_judge.mjs", version: FORMAL_JUDGE_VERSION, judge: T.TACTIC_ACCEPTANCE_VERSION, contract: T.CONTRACT, inputs, todoMain: TODO_MAIN };
  let spec;
  try { spec = planSpec(plan); } catch (err) { return { ...head, status: "BLOCKED", integrity: { ok: false, checks: [{ id: "plan", ok: false, detail: String(err.message) }] } }; }
  const integrity = checkIntegrity(spec, groups, stressRows);
  if (!integrity.ok) return { ...head, status: "BLOCKED", integrity: { ok: false, checks: integrity.checks, fallbackIdentity: integrity.fallbackIdentity } };
  const stressByLabel = {};
  for (const r of stressRows) { const k = `${r.rulesetId}|${r.arm}|${r.variantRequested ?? "-"}`; const label = k === spec.stressKey("base") ? "base" : spec.formal.find((c) => spec.stressKey(c) === k); (stressByLabel[label] ??= []).push(r); }
  const perCandidate = {};
  for (const c of spec.formal) perCandidate[c] = judgeCandidate(c, spec, groups, stressByLabel, integrity, ext);
  const selection = selectCandidate(spec.formal.map((c) => ({ id: c, research: perCandidate[c].researchStatus, pm1Point: perCandidate[c].pm1.point })));
  const external = Object.fromEntries(["sideBias", "perf", "technical"].map((k) => [k, ext[k] ? "provided" : NOT_EVALUATED]));
  return { ...head, status: "JUDGED", gitHead: integrity.gitHead, mmi: spec.mmi, mmiFromFormula: isNum(plan.frozenValues?.basePm1Mean) ? T.mmiOf(plan.frozenValues.basePm1Mean) : null, careerMatchesPerArm: spec.careerN,
    formalCandidates: spec.formal, external, integrity: { ok: true, checks: integrity.checks, fallbackIdentity: integrity.fallbackIdentity },
    classA: { career: CLASS_A_LABEL, tool: CLASS_A_LABEL, mech: "只報" }, perCandidate, selection };
}

// ---------------------------------------------------------------------------- markdown
const fmt = (v) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
export function toMarkdown(rep) {
  const L = [`# Sprint 2A Recovery 正式判定（${rep.version}）`, "", `- 判定庫：${rep.judge}；契約：${rep.contract}`, `- 狀態：**${rep.status}**`];
  L.push("", "## 資料完整性", "", "| 檢查 | 結果 | 說明 |", "|---|---|---|", ...rep.integrity.checks.map((c) => `| ${c.id} | ${c.ok ? "OK" : "**不符**"} | ${c.detail} |`));
  if (rep.integrity.fallbackIdentity) L.push("", `- 身分檢查：${rep.integrity.fallbackIdentity}`);
  if (rep.status !== "JUDGED") { L.push("", "**資料完整性不符 ⇒ 整份判定 BLOCKED，不輸出任何判定。**"); }
  else {
    L.push("", `- gitHead ${rep.gitHead}；MMI（計畫凍結值）${rep.mmi}（公式重算 ${r4(rep.mmiFromFormula)}）；生涯每臂 ${rep.careerMatchesPerArm} 場；正式候選 ${rep.formalCandidates.join("、")}`,
      `- A 類：生涯 ${rep.classA.career}、工具 ${rep.classA.tool}；機制層只報`, `- 外部輸入：${Object.entries(rep.external).map(([k, v]) => `${k} ${v}`).join("、")}`);
    for (const [c, R] of Object.entries(rep.perCandidate)) {
      L.push("", `## 候選 ${c}`, "", "| 結論層級 | 狀態 |", "|---|---|", ...Object.entries(R.levels).map(([k, v]) => `| ${k} | ${v} |`));
      L.push("", "| 項目 | 判定 | 數值 | 區間 | 樣本數 | 門檻 | 判定庫函式 | 備註 |", "|---|---|---|---|---|---|---|---|",
        ...R.entries.map((e) => `| ${e.id} | ${fmt(e.verdict)} | ${fmt(e.value)} | ${fmt(e.interval)} | ${fmt(e.n)} | ${e.threshold} | \`${e.fn}\` | ${e.note ?? ""} |`));
    }
    L.push("", "## 候選選定（§5）", "", `- 狀態：**${rep.selection.status}**；選定：**${rep.selection.selected ?? "無"}**`, `- 理由：${rep.selection.reason}`);
  }
  L.push("", "## TODO_MAIN（契約未寫清楚、待主對話決定）", "", ...rep.todoMain.map((t) => `- \`${t.id}\`：目前 = ${t.current}。原因：${t.why}`));
  return L.join("\n") + "\n";
}

// ---------------------------------------------------------------------------- CLI
const FILE_RE = /^(career|tool|mech)_(off|base|C\d+)(?:_[^.]*)?\.jsonl$/;
function readJsonl(file, errors) {
  const out = [];
  fs.readFileSync(file, "utf8").split(/\r?\n/).forEach((l, i) => { if (!l.trim()) return; try { out.push(JSON.parse(l)); } catch { errors.push(`${file}: line ${i + 1} is not JSON`); } });
  return out;
}
//  TD-TAC-71 (2026-12-01): inside a folder only tactic_stress data files (stress_<arm>[_<variant>].jsonl) are stress rows. tactic_stress --run
//  writes its own batches.jsonl / interruptions.jsonl next to them; reading those made the judge BLOCKED. A file given explicitly is still read.
export const STRESS_FILE_RE = /^stress_[^/\\]+\.jsonl$/;
export function stressFilesOf(p) {
  if (!fs.existsSync(p)) return [];
  if (fs.statSync(p).isFile()) return [p];
  return fs.readdirSync(p, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? stressFilesOf(path.join(p, d.name)) : STRESS_FILE_RE.test(d.name) ? [path.join(p, d.name)] : []));
}
export function loadData(dataDir) {
  const groups = {}, errors = [];
  if (!dataDir || !fs.existsSync(dataDir)) return { groups, errors: [`--data folder not found: ${dataDir}`] };
  for (const f of fs.readdirSync(dataDir).filter((x) => x.endsWith(".jsonl")).sort()) {
    const m = FILE_RE.exec(f);
    if (!m) { errors.push(`unexpected data file ${f} (expected <layer>_<off|base|Cn>[_shard].jsonl)`); continue; }
    (groups[`${m[1]}|${m[2]}`] ??= []).push(...readJsonl(path.join(dataDir, f), errors));
  }
  return { groups, errors };
}

const SELF = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === SELF.toLowerCase()) {
  const arg = (k) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
  const out = arg("out");
  if (!arg("plan") || !arg("data") || !out) { console.log("usage: --plan=<json> --data=<folder> --stress=<folder|file,...> [--sideBias=] [--perf=] [--technical=] --out=<json> [--md=<md>]"); process.exit(1); }
  const plan = JSON.parse(fs.readFileSync(arg("plan"), "utf8"));
  //  J0: the frozen plan names the candidate registry instead of copying fingerprints that only exist after F′ (registry entries are filled
  //  once, never edited). A PENDING entry is passed through as "PENDING" ⇒ no row can match it ⇒ BLOCKED, never judged.
  if (!plan.candidates && plan.candidatesFrom) {
    const reg = await import(pathToFileURL(path.resolve(path.dirname(SELF), "../..", plan.candidatesFrom)).href);
    plan.candidates = Object.fromEntries(Object.values(reg.S2AR_CANDIDATES).map((c) => [c.id, { variant: c.variant, fingerprint: c.fingerprint, commit: c.commit, theta: c.theta }]));
    //  §5 elimination is recorded once in the registry (status FORMAL / ELIMINATED); while any entry is still PENDING the list is not decided ⇒ BLOCKED
    const st = Object.values(reg.S2AR_CANDIDATES);
    if (!plan.formalCandidates) plan.formalCandidates = st.some((c) => c.status === "PENDING") ? ["__formal_list_pending__"] : st.filter((c) => c.status === "FORMAL").map((c) => c.id);
  }
  const { groups, errors } = loadData(arg("data"));
  const stressRows = [];
  for (const p of (arg("stress") ?? "").split(",").filter(Boolean)) for (const f of stressFilesOf(p)) stressRows.push(...readJsonl(f, errors));
  const readExt = (k) => (arg(k) ? JSON.parse(fs.readFileSync(arg(k), "utf8")) : null);
  const ext = { sideBias: readExt("sideBias"), perf: readExt("perf"), technical: readExt("technical") };
  const inputs = { plan: arg("plan"), data: arg("data"), stress: arg("stress"), sideBias: arg("sideBias"), perf: arg("perf"), technical: arg("technical") };
  let rep = judgeFormal({ plan, groups, stressRows, ext, inputs });
  if (errors.length) rep = { tool: rep.tool, version: rep.version, judge: rep.judge, contract: rep.contract, inputs, todoMain: TODO_MAIN, status: "BLOCKED",
    integrity: { ok: false, checks: [...errors.map((e) => ({ id: "file", ok: false, detail: e })), ...(rep.integrity?.checks ?? [])] } };
  fs.writeFileSync(out, JSON.stringify(rep, null, 1));
  if (arg("md")) fs.writeFileSync(arg("md"), toMarkdown(rep));
  console.log(`formal_judge：${rep.status}${rep.selection ? `；選定 ${rep.selection.selected ?? "無"}（${rep.selection.status}）` : ""}`);
  process.exit(rep.status === "JUDGED" ? 0 : 2);
}
