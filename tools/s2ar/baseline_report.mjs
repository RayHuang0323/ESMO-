// ============================================================================
//  tools/s2ar/baseline_report.mjs — Sprint 2A Recovery phase 0.5 baseline report (contract 02_事前契約.md §3 第 0.5 階段).
//  Reads tactic_measure JSONL rows (development seeds 283001–283399 only) and reports, for career.v26 / balanceTool.v26 base and off:
//   · PM-1 (blue enemy-camp clears per match): mean, SD, between-tier intra-cluster correlation ⇒ MMI (mmiOf) and the paired sample size
//     (sampleSizeFor) that the J0 plan must freeze;
//   · DQ-1 (target already dead at departure), departures, S2-A, S2-C, deaths / tower deaths / own camps (base − off pairs), L1;
//   · belief calibration: pAlive at departure vs the true state at departure (bins);
//   · C2 trigger (contract §5): blue opportunity segments per match, Seed-cluster bootstrap 95% lower bound ⇒ trigger yes/no;
//   · N/T/A coverage per layer, projected to the formal sample size.
//  Report only; it never changes a threshold. usage: node tools/s2ar/baseline_report.mjs --in=<jsonl,...> --out=<json> [--md=<markdown>]
// ============================================================================
import fs from "node:fs";
import { clusterBootstrap, mmiOf, sampleSizeFor } from "../lib/tactic_acceptance_v32.mjs";

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const rows = [];
for (const f of (arg("in") ?? "").split(",").filter(Boolean)) for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) if (l.trim()) rows.push(JSON.parse(l));
if (!rows.length) { console.log("no rows"); process.exit(2); }
const bad = rows.filter((r) => !(r.seed >= 283001 && r.seed <= 283399));
if (bad.length) { console.log(`refusing: ${bad.length} rows outside the baseline development seeds 283001–283399`); process.exit(2); }
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const sd = (xs) => { const m = mean(xs); return xs.length > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : NaN; };
const r4 = (x) => (Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : x);
const sel = (layer, arm) => rows.filter((r) => r.layer === layer && r.arm === arm);
const keyOf = (r) => `${r.seed}|${r.tier ?? r.cfg}`;

/** One-way ANOVA intra-class correlation with clusters = seeds (members = tiers). */
function icc(rs, val) {
  const g = new Map(); for (const r of rs) { if (!g.has(r.seed)) g.set(r.seed, []); g.get(r.seed).push(val(r)); }
  const groups = [...g.values()].filter((x) => x.length >= 2); if (groups.length < 3) return null;
  const all = groups.flat(), grand = mean(all), k = mean(groups.map((x) => x.length));
  const msb = groups.reduce((s, x) => s + x.length * (mean(x) - grand) ** 2, 0) / (groups.length - 1);
  const msw = groups.reduce((s, x) => s + x.reduce((t, v) => t + (v - mean(x)) ** 2, 0), 0) / (all.length - groups.length);
  return (msb - msw) / (msb + (k - 1) * msw);
}

const out = { tool: "tools/s2ar/baseline_report.mjs", generatedAt: new Date().toISOString(), rows: rows.length,
  provenance: [...new Set(rows.map((r) => `${r.provenance?.gitHead?.slice(0, 8)}|srcDirty=${r.provenance?.srcDirty}`))], layers: {} };

for (const layer of [...new Set(rows.map((r) => r.layer))]) {
  const L = out.layers[layer] = { arms: {} };
  for (const arm of [...new Set(rows.filter((r) => r.layer === layer).map((r) => r.arm))]) {
    const rs = sel(layer, arm), blue = rs.map((r) => r.sides?.blue ?? {});
    const starts = rs.flatMap((r) => (r.starts ?? []).filter((s) => s.side === "blue" || s.side == null));
    const dq = rs.reduce((a, r) => ({ dep: a.dep + (r.dq1?.blue?.departures ?? 0), dead: a.dead + (r.dq1?.blue?.deadAtStart ?? 0) }), { dep: 0, dead: 0 });
    const pm1 = rs.map((r) => r.pm1?.blue?.count ?? 0);
    const A = L.arms[arm] = {
      n: rs.length, seeds: new Set(rs.map((r) => r.seed)).size, rulesetIds: [...new Set(rs.map((r) => r.rulesetId))], kernels: [...new Set(rs.map((r) => r.kernel))],
      intentClasses: { blue: countBy(blue.map((b) => b.intentClass)), red: countBy(rs.map((r) => r.sides?.red?.intentClass)) },
      pm1: { mean: r4(mean(pm1)), sd: r4(sd(pm1)), icc: r4(icc(rs, (r) => r.pm1?.blue?.count ?? 0)), weightedMean: r4(mean(rs.map((r) => r.pm1?.blue?.weighted ?? 0))) },
      departuresPerMatch: r4(mean(blue.map((b) => b.departures ?? 0))), atLeastOneDeparture: r4(mean(blue.map((b) => ((b.departures ?? 0) >= 1 ? 1 : 0)))),
      arrivedRate: r4(sum(blue.map((b) => b.arrived ?? 0)) / Math.max(1, sum(blue.map((b) => b.departures ?? 0)))),
      dq1: { departures: dq.dep, deadAtStart: dq.dead, rate: dq.dep ? r4(dq.dead / dq.dep) : null },
      deathsPerMatch: r4(mean(blue.map((b) => b.deaths ?? 0))), towerDeathsPerMatch: r4(mean(blue.map((b) => b.towerDeaths ?? 0))), ownCampKillsPerMatch: r4(mean(blue.map((b) => b.ownCampKills ?? 0))),
      L1hiddenEnds: sum(blue.map((b) => b.L1?.hiddenEnds ?? 0)), duoDepartures: sum(blue.map((b) => b.duoDepartures ?? 0)),
      calibration: calib(starts),
    };
    if (rs.some((r) => r.c2?.blue)) {
      const c2 = rs.filter((r) => r.c2?.blue?.judgeable !== false);
      const ci = clusterBootstrap(c2.map((r) => ({ seed: r.seed, v: r.c2.blue.nSegments })), (xs) => mean(xs.map((x) => x.v)), { level: 0.95 });
      A.c2 = { matches: c2.length, segmentsPerMatch: r4(ci.point), lower95: r4(ci.lower), upper95: r4(ci.upper), missedEvals: sum(c2.map((r) => r.c2.blue.missedEvals ?? 0)),
        trigger: ci.point >= 0.25 && ci.lower > 0.10 };
    }
  }
  // base − off pairs (S5 / S6 proxies for planning only; the formal judge uses tactic_acceptance_v32)
  if (L.arms.base && L.arms.off) {
    const off = new Map(sel(layer, "off").map((r) => [keyOf(r), r]));
    const pairs = sel(layer, "base").filter((r) => off.has(keyOf(r))).map((r) => ({ seed: r.seed, b: r.sides.blue, o: off.get(keyOf(r)).sides.blue }));
    const d = (f) => clusterBootstrap(pairs.map((p) => ({ seed: p.seed, v: (p.b[f] ?? 0) - (p.o[f] ?? 0) })), (xs) => mean(xs.map((x) => x.v)), { level: 0.95 });
    L.baseMinusOff = { pairs: pairs.length, deaths: rnd(d("deaths")), towerDeaths: rnd(d("towerDeaths")), ownCampKills: rnd(d("ownCampKills")) };
  }
}
// sample size for the formal career layer (contract §6.1)
const cb = out.layers.career?.arms?.base;
if (cb) {
  const mmi = mmiOf(cb.pm1.mean);
  out.samplePlan = { basePm1Mean: cb.pm1.mean, sigma: cb.pm1.sd, rho: cb.pm1.icc, mmi: r4(mmi), ...sampleSizeFor({ sigma: cb.pm1.sd, rho: cb.pm1.icc ?? 0, mmi }) };
  out.c2Trigger = cb.c2 ?? null;
  // N/T/A coverage projected to the formal size: side-matches per class in the formal career sample (blue + red per match)
  const per = (cls) => ((cb.intentClasses.blue[cls] ?? 0) + (cb.intentClasses.red[cls] ?? 0)) / cb.n;
  out.coverage = { career: Object.fromEntries(["N", "T", "A"].map((c) => [c, r4(per(c) * out.samplePlan.n)])) };
}
const tb = out.layers.tool?.arms?.base;
if (tb) { const per = (cls) => ((tb.intentClasses.blue[cls] ?? 0) + (tb.intentClasses.red[cls] ?? 0)) / tb.n; out.coverage = { ...(out.coverage ?? {}), tool300: Object.fromEntries(["N", "T", "A"].map((c) => [c, r4(per(c) * 300)])) }; }
fs.writeFileSync(arg("out"), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ samplePlan: out.samplePlan, c2Trigger: out.c2Trigger, coverage: out.coverage }, null, 1));

function countBy(xs) { const m = {}; for (const x of xs) m[x ?? "null"] = (m[x ?? "null"] ?? 0) + 1; return m; }
function sum(xs) { return xs.reduce((s, x) => s + x, 0); }
function rnd(ci) { return { point: r4(ci.point), lower: r4(ci.lower), upper: r4(ci.upper) }; }
function calib(starts) {
  const bins = [[0, 0.3], [0.3, 0.5], [0.5, 0.7], [0.7, 1.01]].map(([a, b]) => { const s = starts.filter((x) => Number.isFinite(x.pAlive) && x.pAlive >= a && x.pAlive < b && x.tAliveAtStart != null);
    return { bin: `${a}-${b > 1 ? 1 : b}`, n: s.length, meanBelief: r4(mean(s.map((x) => x.pAlive))), trueAliveRate: s.length ? r4(mean(s.map((x) => (x.tAliveAtStart ? 1 : 0)))) : null }; });
  return { departuresWithBelief: starts.filter((x) => Number.isFinite(x.pAlive)).length, bins };
}
