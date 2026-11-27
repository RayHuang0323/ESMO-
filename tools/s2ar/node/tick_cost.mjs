// v26 Readiness — bottleneck DIAGNOSTIC (not a registered verdict; report-only, runs after the formal phases, single-threaded).
// Question: F1 showed CAND (career.v26) slower than BASE (career.v20) in load-to-battle (+36%) and quick-finish (+23%), while E showed
// v26 per tick 2.5% FASTER than v24. Which layer costs the time: v21 (director / AI coach), v22–v24 (jungle / safe route / tactic exec), or det.v2?
// Method: the same Live entry the game uses (tools/lib/careerLiveInputs.mjs → src/useLocalServer.js prepareLiveMatch → engine.tick(0.5)),
// rulesets career.v20 / v21 / v24 / v26, the same seeds, the order rotated per seed, 2 rounds, plus one warm-up per ruleset.
// Timed separately: prepare (prepareLiveMatch: setup + engine construction) and simulate (all ticks to the end).
// usage: node diag_bottleneck.mjs <worktree> <out.json> [--seeds=271001,271003,...] [--rounds=2]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const [WT, OUT] = process.argv.slice(2);
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
// Sprint 2A Recovery (tools/s2ar/node): seeds, rulesets and warm-up seed are explicit; the v26 Readiness defaults are consumed seeds.
const SEEDS = (arg("seeds") ?? (() => { throw new Error("--seeds=<comma list> required"); })()).split(",").map(Number);
const WARM = Number(arg("warm", "0")); if (!WARM) throw new Error("--warm=<seed> required");
const ROUNDS = Number(arg("rounds", "2"));
const RS = arg("rulesets", "career.v20,career.v21,career.v24,career.v26").split(",");
const imp = (rel) => import(pathToFileURL(path.join(WT, rel)).href);
const G = await imp("tools/v26r/v26r_golden.mjs");
const h = await G.loadHarness("parity");

async function one(seed, rulesetId) {
  const { liveInputs } = await h.L.careerLiveInputs({ seed, rulesetId });
  const t0 = performance.now();
  const out = h.U.prepareLiveMatch(liveInputs);
  const t1 = performance.now();
  if (!out.ok) throw new Error(`prepareLiveMatch ${rulesetId} ${seed}: ${out.stage}`);
  const e = out.engine; let ticks = 0;
  for (let i = 1; i * 0.5 <= 3000 && !e.over; i++) { e.tick(0.5); ticks++; }
  const t2 = performance.now();
  return { seed, rulesetId, kernel: e._simKernel?.id ?? "native", prepareMs: t1 - t0, simMs: t2 - t1, ticks, msPerTick: (t2 - t1) / ticks, winner: e.winner ?? null, endT: e.t };
}

const rows = [];
for (const r of RS) { await one(WARM, r); } // warm-up (JIT), discarded
for (let round = 1; round <= ROUNDS; round++) {
  for (const [i, seed] of SEEDS.entries()) {
    const order = RS.map((_, k) => RS[(k + i + round) % RS.length]);
    for (const r of order) { const x = await one(seed, r); x.round = round; rows.push(x); console.log(`r${round} seed=${seed} ${r} ${x.kernel} prepare=${x.prepareMs.toFixed(1)}ms sim=${x.simMs.toFixed(0)}ms ticks=${x.ticks} ${x.msPerTick.toFixed(3)}ms/tick`); }
  }
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const summary = Object.fromEntries(RS.map((r) => { const x = rows.filter((y) => y.rulesetId === r); return [r, { n: x.length, prepareMsMedian: med(x.map((y) => y.prepareMs)), simMsMedian: med(x.map((y) => y.simMs)), ticksMedian: med(x.map((y) => y.ticks)), msPerTickMedian: med(x.map((y) => y.msPerTick)) }]; }));
const ratio = (a, b, k) => summary[a][k] / summary[b][k];
const steps = {};
//  consecutive pairs in the given order, plus last vs first (e.g. --rulesets=career.v26,career.v27 ⇒ v27/v26)
const PAIRS = RS.slice(1).map((r, i) => [r, RS[i]]); if (RS.length > 2) PAIRS.push([RS[RS.length - 1], RS[0]]);
for (const [a, b] of PAIRS)
  steps[`${a}/${b}`] = { prepare: ratio(a, b, "prepareMsMedian"), sim: ratio(a, b, "simMsMedian"), msPerTick: ratio(a, b, "msPerTickMedian"), ticks: ratio(a, b, "ticksMedian") };
const provenance = { node: process.version, gitHead: G.gitProvenance?.().gitHead ?? null, seeds: SEEDS, rounds: ROUNDS, at: new Date().toISOString(), note: "diagnostic only; not a registered verdict" };
fs.writeFileSync(OUT, JSON.stringify({ provenance, summary, steps, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1)); console.log(JSON.stringify(steps, null, 1));
