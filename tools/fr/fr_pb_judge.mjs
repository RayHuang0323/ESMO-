#!/usr/bin/env node
// ============================================================================
//  tools/fr/fr_pb_judge.mjs — MOBA Foundation Recovery F″: judge the Node layered budget from tools/fr/run_fr_pb.sh output
//  (review/foundation-recovery/01_F″事前登記.md §3; thresholds are contract 02 §6.3 and are not changed here).
//    PB-2  safe route per tick: inclusive µs/tick of _safeWaypointV27 (v27) ÷ _safeWaypointV23 (v26), from the sampling profiles   ≤ 0.50
//    PB-3  Node ms/tick, median over 30 seeds × 3 rotated rounds (tick_cost.json ratio career.v27/career.v26 msPerTick)            ≤ 0.90
//    PB-4  self time of src/battle/moba/tactics/tacticExecV24.js ÷ total sampled self time in the v27 profile                       ≤ 3 %
//    PB-1  cold prepare (fresh process) reported only; PB-1 is judged by F1 load-to-battle ≤ BASE × 1.10 (browser)
//  Writes <dir>/pb_result.json. Last line: "fr_pb_judge: PB-2 … PB-3 … PB-4 … ⇒ ⓐ(Node part) PASS|FAIL". Exit 0 always when the data is complete
//  (a FAIL is a result, not an error); 2 when data is missing.
// ============================================================================
import fs from "node:fs";
import path from "node:path";

const DIR = process.argv[2];
const rd = (f) => { const p = path.join(DIR, f); if (!fs.existsSync(p)) { console.log(`missing ${p}`); process.exit(2); } return JSON.parse(fs.readFileSync(p, "utf8")); };
const p26 = rd("profile_career.v26.json"), p27 = rd("profile_career.v27.json"), tc = rd("tick_cost.json");
const cold = fs.existsSync(path.join(DIR, "cold_prepare.json")) ? JSON.parse(fs.readFileSync(path.join(DIR, "cold_prepare.json"), "utf8")) : null;
const incl = (p, fn) => +((p.callers?.[fn] ?? []).reduce((a, c) => a + (c.usPerTick ?? 0), 0)).toFixed(1);
const sw26 = incl(p26, "_safeWaypointV23"), sw27 = incl(p27, "_safeWaypointV27");
const pb2 = sw26 > 0 ? +(sw27 / sw26).toFixed(4) : null;
//  tick_cost.json: { provenance, summary: { <ruleset>: { msPerTickMedian, … } }, steps: { "career.v27/career.v26": { msPerTick, … } }, rows }
const r = tc.steps?.["career.v27/career.v26"] ?? null;
const pb3 = r?.msPerTick != null ? +r.msPerTick.toFixed(4) : null;
const tacFile = (p27.files ?? []).find((f) => f.name === "src/battle/moba/tactics/tacticExecV24.js");
const pb4 = tacFile ? +(tacFile.ms / p27.sampledMs).toFixed(5) : null;
const res = {
  schema: "FR.pbResult.v1", dir: path.resolve(DIR).replace(/\\/g, "/"), at: new Date().toISOString(),
  "PB-2": { v26_safeWaypointV23_usPerTick: sw26, v27_safeWaypointV27_usPerTick: sw27, ratio: pb2, threshold: 0.5, status: pb2 == null ? "MISSING" : pb2 <= 0.5 ? "PASS" : "FAIL" },
  "PB-3": { v26_msPerTick: tc.summary?.["career.v26"]?.msPerTickMedian ?? null, v27_msPerTick: tc.summary?.["career.v27"]?.msPerTickMedian ?? null, n: [tc.summary?.["career.v26"]?.n ?? null, tc.summary?.["career.v27"]?.n ?? null], ratio: pb3, threshold: 0.9, status: pb3 == null ? "MISSING" : pb3 <= 0.9 ? "PASS" : "FAIL" },
  "PB-4": { tacticExecSelfMs: tacFile?.ms ?? null, sampledMs: p27.sampledMs ?? null, share: pb4, threshold: 0.03, status: pb4 == null ? "MISSING" : pb4 <= 0.03 ? "PASS" : "FAIL" },
  "PB-1": { note: "judged by F1 loadToBattleMs ≤ BASE × 1.10 (browser); Node cold prepare reported only", coldPrepare: cold?.summary ?? null },
  profiles: { v26: { msPerTick: p26.msPerTick, ticks: p26.ticks, sampledMs: p26.sampledMs }, v27: { msPerTick: p27.msPerTick, ticks: p27.ticks, sampledMs: p27.sampledMs, navMoveUsPerTick: incl(p27, "_navMove"), findPathCanonical: p27.callers?.findPathCanonical ?? null } },
};
const parts = ["PB-2", "PB-3", "PB-4"].map((k) => res[k].status);
res.nodePart = parts.includes("MISSING") ? "MISSING" : parts.every((s) => s === "PASS") ? "PASS" : "FAIL";
fs.writeFileSync(path.join(DIR, "pb_result.json"), JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
console.log(`fr_pb_judge: PB-2 ${pb2} (${res["PB-2"].status}) PB-3 ${pb3} (${res["PB-3"].status}) PB-4 ${pb4} (${res["PB-4"].status}) ⇒ ⓐ(Node part) ${res.nodePart}`);
process.exit(res.nodePart === "MISSING" ? 2 : 0);
