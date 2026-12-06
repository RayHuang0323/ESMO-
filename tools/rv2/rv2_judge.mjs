#!/usr/bin/env node
// ============================================================================
//  tools/rv2/rv2_judge.mjs — Hero Revive v2 (moba-sim.v30) verdicts: line A′ K1 / K1-D / K2 / K4 / K5 per hero, plus the v2 design gates.
//  MOBA Product Release & Hero Lifecycle Recovery Phase 2 (2026-12-06). Statistics = tools/mfr/mfr_judge.mjs unchanged (seed-cluster bootstrap,
//  B = 10,000, LCG seed 20261205, percentile 95% CI, paired by seed; requiredN = n × (hw × 3.605 / (1.96 × 0.08))² for the ±8pp band).
//  Rows: tools/mfr/mfr_measure.mjs --plan=revive2 (B = balanceTool.v30, D = balanceTool.v20). They are judged with the MFR line-A gates
//  (plan "revive2" is read as "revive"), and nothing else is mixed in: rows of any other plan are refused.
//
//  v2 design gates (contract 01_事前契約.md §3):
//   V1 zero   negative statuses on the target at the revive (observer reads them at the cast fx, i.e. right after the clear) — must be 0
//   V2 zero   casts where the target's still-running cooldowns were reset (cdBefore > 0 but cdAfter = 0) — must be 0
//   V3 report share of revives whose target carried a previous-life negative status at tick start (how often the clear matters)
//
//  Sample size (Owner 2026-12-06: formal K4 with a pre-registered cap of about 6,000 matches): one seed = 2 heroes × 2 sides × 2 layouts × 2 arms
//  = 16 matches ⇒ cap 375 seeds (6,000 matches). Plan rule (as MFR): formal seeds = min(cap, ⌈1.5 × max dev requiredN over the two K4 gates⌉);
//  a K4 gate whose dev requiredN exceeds the cap is demoted to REPORT-ONLY in the written plan, before any formal match.
//    node tools/rv2/rv2_judge.mjs --dir=<folder of *.jsonl> [--planFile=<plan json>] [--json=<out>] [--md=<out>]
//    node tools/rv2/rv2_judge.mjs --plan --dir=<dev folder> --out=<plan json> --formalFrom=<odd seed>
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRows, judge, md as mfrMd, HEROES } from "../mfr/mfr_judge.mjs";

export const RV2_JUDGE_VERSION = "rv2-judge.v1";
export const CAP_SEEDS = 375, MATCHES_PER_SEED = 16;
const sum = (a) => a.reduce((x, y) => x + y, 0);

export function judgeRv2(rawRows, { B = 10000, reportOnly = [] } = {}) {
  const bad = rawRows.filter((r) => r.plan !== "revive2");
  if (bad.length) throw new Error(`rv2_judge: ${bad.length} rows of another plan (${[...new Set(bad.map((r) => r.plan))].join(",")}) — refused`);
  const wrongRs = rawRows.filter((r) => (r.arm === "B" && r.rulesetId !== "balanceTool.v30") || (r.arm === "D" && r.rulesetId !== "balanceTool.v20"));
  if (wrongRs.length) throw new Error(`rv2_judge: ${wrongRs.length} rows with an unexpected ruleset — refused`);
  const rows = rawRows.map((r) => ({ ...r, plan: "revive" }));
  const res = judge(rows, { B, reportOnly });
  const keep = new Set(["K1-D", "K2", ...HEROES.flatMap((h) => [`K1-${h}`, `K4-${h}`, `K5-${h}-blue`, `K5-${h}-red`])]);
  res.gates = res.gates.filter((g) => keep.has(g.id));
  const castsB = rows.filter((r) => r.arm === "B").flatMap((r) => r.revive?.casts ?? []);
  const v1 = sum(castsB.map((c) => (c.negStatus?.length ?? 0) > 0 ? 1 : 0));
  const v2 = sum(castsB.map((c) => (c.cdReset > 0 && c.cdAfter === 0 ? 1 : 0)));
  const withPrev = castsB.filter((c) => (c.negBefore?.length ?? 0) > 0).length;
  res.gates.push({ id: "V1", plan: "revive", arms: "B", point: v1, n: castsB.length, verdict: v1 === 0 ? "PASS" : "FAIL", gate: { kind: "zero" }, note: "revives that leave a negative status on the target (read at the cast)" });
  res.gates.push({ id: "V2", plan: "revive", arms: "B", point: v2, n: castsB.length, verdict: v2 === 0 ? "PASS" : "FAIL", gate: { kind: "zero" }, note: "revives that reset a running cooldown" });
  res.gates.push({ id: "V3", plan: "revive", arms: "B", point: castsB.length ? withPrev / castsB.length : null, n: castsB.length, verdict: "REPORT", gate: { kind: "report" }, note: "share of revives whose target carried a previous-life negative status at tick start" });
  res.k3v2 = Object.fromEntries(HEROES.map((h) => {
    const cs = rows.filter((r) => r.arm === "B" && (r.meta?.hero ?? String(r.cell).split(":")[0]) === h).flatMap((r) => r.revive?.casts ?? []);
    const n = cs.length, frac = (f) => (n ? Math.round((cs.filter(f).length / n) * 1000) / 1000 : null);
    return [h, { casts: n, cdKept: frac((c) => c.cdAfter > 0), rKeptOnCd: frac((c) => c.cdResetR), negBefore: frac((c) => (c.negBefore?.length ?? 0) > 0), negAfter: frac((c) => (c.negStatus?.length ?? 0) > 0),
      diedWithin10: frac((c) => c.diedWithin10), revivedAgainWithin30: frac((c) => c.revivedAgainWithin30), rWithin10: frac((c) => c.rWithin10) }];
  }));
  res.version = RV2_JUDGE_VERSION;
  return res;
}

export function planRv2(devRes, { formalFrom }) {
  const k4 = devRes.gates.filter((g) => g.id.startsWith("K4-"));
  const need = Math.max(...k4.map((g) => g.requiredN ?? Infinity));
  const demote = k4.filter((g) => !(g.requiredN <= CAP_SEEDS)).map((g) => g.id);
  const seeds = Math.min(CAP_SEEDS, Math.ceil(1.5 * need));
  return { schema: "esmo.rv2-plan.v1", judge: RV2_JUDGE_VERSION, cap: { seeds: CAP_SEEDS, matches: CAP_SEEDS * MATCHES_PER_SEED }, rule: "formal seeds = min(cap, ceil(1.5 × max K4 dev requiredN)); K4 gates with dev requiredN > cap ⇒ report-only",
    devCounts: devRes.counts, devK4: k4.map((g) => ({ id: g.id, n: g.n, point: g.point, lo: g.lo, hi: g.hi, requiredN: g.requiredN })), formal: { from: formalFrom, seeds, matches: seeds * MATCHES_PER_SEED,
      cells: HEROES.flatMap((h) => ["blue", "red"].flatMap((s) => ["STANDARD", "SWAPPED"].map((l) => `${h}:${s}:${l}`))), arms: ["B", "D"] }, demote };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const g = (k, d) => { const x = process.argv.find((s) => s.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d; };
  const rows = loadRows(g("dir"));
  if (process.argv.includes("--plan")) {
    const from = Number(g("formalFrom"));
    if (!Number.isFinite(from) || from % 2 !== 1) { console.error("--formalFrom=<odd seed> required"); process.exit(2); }
    const dev = judgeRv2(rows, { B: Number(g("B", "10000")) });
    const p = planRv2(dev, { formalFrom: from });
    if (g("out")) { if (fs.existsSync(g("out"))) { console.error(`refusing to overwrite ${g("out")}`); process.exit(3); } fs.writeFileSync(g("out"), JSON.stringify(p, null, 1)); }
    console.log(JSON.stringify(p, null, 1));
    process.exit(0);
  }
  const plan = g("planFile") ? JSON.parse(fs.readFileSync(g("planFile"), "utf8")) : null;
  const res = judgeRv2(rows, { B: Number(g("B", "10000")), reportOnly: plan?.demote ?? [] });
  if (g("json")) fs.writeFileSync(g("json"), JSON.stringify(res, null, 1));
  const m = mfrMd(res).replace(/^# MFR judge \([^)]*\)/, `# rv2 judge (${RV2_JUDGE_VERSION})`) + "\n\n## v2 design input (report)\n\n```json\n" + JSON.stringify(res.k3v2, null, 1) + "\n```\n";
  if (g("md")) fs.writeFileSync(g("md"), m);
  console.log(m);
}
