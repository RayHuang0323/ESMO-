// v26 Readiness — DIAGNOSTIC (report-only): is the browser load-to-battle gap (+1.2 s desktop, +5.3 s at CPU 4×, all long task) a lazy
// one-time cost that lands on the first engine ticks? Same Live entry as diag_bottleneck.mjs. Each (ruleset, seed) runs in a FRESH child
// process so module-level caches (nav / tower placement / route graphs) start cold, exactly like a freshly loaded page.
// Timed: module import+context (cold), prepareLiveMatch, tick #1, ticks #2–#20 (mean), ticks #21–#200 (mean).
// usage: node diag_firsttick.mjs <worktree> <out.json>            (parent)   |   node diag_firsttick.mjs --child <worktree> <seed> <ruleset>
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

if (process.argv[2] === "--child") {
  const [, , , WT, seedS, rulesetId] = process.argv;
  const t0 = performance.now();
  const G = await import(pathToFileURL(path.join(WT, "tools/v26r/v26r_golden.mjs")).href);
  const h = await G.loadHarness("parity");
  const { liveInputs } = await h.L.careerLiveInputs({ seed: Number(seedS), rulesetId });
  const t1 = performance.now();
  const out = h.U.prepareLiveMatch(liveInputs);
  const t2 = performance.now();
  const e = out.engine;
  const tk = []; for (let i = 0; i < 200 && !e.over; i++) { const a = performance.now(); e.tick(0.5); tk.push(performance.now() - a); }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(JSON.stringify({ seed: Number(seedS), rulesetId, kernel: e._simKernel?.id ?? "native", importMs: t1 - t0, prepareMs: t2 - t1, tick1Ms: tk[0], tick2to20Ms: mean(tk.slice(1, 20)), tick21to200Ms: mean(tk.slice(20)) }));
  process.exit(0);
}
const [WT, OUT] = process.argv.slice(2);
const SELF = fileURLToPath(import.meta.url);
const argv = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
// Sprint 2A Recovery (tools/s2ar/node): rulesets and seeds are explicit arguments; the v26 Readiness defaults (271001..) are consumed seeds.
const RS = argv("rulesets", "career.v20,career.v21,career.v24,career.v26").split(","), SEEDS = (argv("seeds") ?? (() => { throw new Error("--seeds=<comma list> required"); })()).split(",").map(Number);
const rows = [];
for (const [i, seed] of SEEDS.entries()) for (let k = 0; k < RS.length; k++) {
  const r = RS[(k + i) % RS.length];
  const p = spawnSync(process.execPath, [SELF, "--child", WT, String(seed), r], { encoding: "utf8", timeout: 300000 });
  const line = (p.stdout || "").trim().split(/\r?\n/).pop();
  try { const x = JSON.parse(line); rows.push(x); console.log(`seed=${seed} ${r} ${x.kernel} import=${x.importMs.toFixed(0)}ms prepare=${x.prepareMs.toFixed(1)}ms tick1=${x.tick1Ms.toFixed(1)}ms tick2-20=${x.tick2to20Ms.toFixed(2)}ms tick21-200=${x.tick21to200Ms.toFixed(2)}ms`); }
  catch { console.log(`seed=${seed} ${r} FAILED exit=${p.status} ${String(p.stderr).slice(0, 300)}`); }
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const summary = Object.fromEntries(RS.map((r) => { const x = rows.filter((y) => y.rulesetId === r); return [r, Object.fromEntries(["importMs", "prepareMs", "tick1Ms", "tick2to20Ms", "tick21to200Ms"].map((k) => [k, med(x.map((y) => y[k]))]))]; }));
fs.writeFileSync(OUT, JSON.stringify({ note: "diagnostic only; not a registered verdict", node: process.version, summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
