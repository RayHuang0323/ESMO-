// Sprint 2A Recovery — root-cause ANALYSIS (not a registered measurement): where does the per-tick time of the v21–v24 layers and det.v2 go?
// One process per ruleset. Warm-up match first (JIT + cold map geometry outside the window), then the V8 sampling profiler records ONLY the
// tick loops of the analysis matches. Self time is aggregated per source file and per function.
// usage: node profile_layers.mjs <worktree> <rulesetId> <out.json> [--seeds=281001,281003,281005]
import fs from "node:fs";
import path from "node:path";
import { Session } from "node:inspector/promises";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const [WT, RS, OUT] = process.argv.slice(2);
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const SEEDS = (arg("seeds") ?? (() => { throw new Error("--seeds=<comma list> required"); })()).split(",").map(Number);
const WARM = Number(arg("warm", "0")); if (!WARM) throw new Error("--warm=<seed> required");
const G = await import(pathToFileURL(path.join(WT, "tools/v26r/v26r_golden.mjs")).href);
const h = await G.loadHarness("parity");
const engineOf = async (seed) => { const { liveInputs } = await h.L.careerLiveInputs({ seed, rulesetId: RS }); const o = h.U.prepareLiveMatch(liveInputs); if (!o.ok) throw new Error(o.stage); return o.engine; };
const play = (e) => { let n = 0; while (!e.over && n < 6000) { e.tick(0.5); n++; } return n; };

play(await engineOf(WARM)); // warm-up: JIT + cold geometry, outside the profile window
const engines = []; for (const s of SEEDS) engines.push(await engineOf(s)); // prepared outside the window
const ses = new Session(); ses.connect();
await ses.post("Profiler.enable"); await ses.post("Profiler.setSamplingInterval", { interval: 200 }); await ses.post("Profiler.start");
const t0 = performance.now(); let ticks = 0; for (const e of engines) ticks += play(e); const wall = performance.now() - t0;
const { profile: p } = await ses.post("Profiler.stop");
const self = new Map(); const dt = p.timeDeltas;
for (let i = 0; i < p.samples.length; i++) self.set(p.samples[i], (self.get(p.samples[i]) || 0) + (dt[i] || 0));
const byFile = new Map(), byFn = new Map(); let total = 0;
for (const n of p.nodes) {
  const t = (self.get(n.id) || 0) / 1000; if (!t) continue; total += t;
  const url = n.callFrame.url || "(native)"; const m = /\/(src|tools)\/(.*)$/.exec(url.replace(/\\/g, "/")); const file = m ? `${m[1]}/${decodeURIComponent(m[2])}` : (url.startsWith("node:") ? "(node)" : n.callFrame.url ? "(other)" : `(${n.callFrame.functionName || "vm"})`);
  byFile.set(file, (byFile.get(file) || 0) + t);
  const fk = `${file}:${n.callFrame.lineNumber + 1} ${n.callFrame.functionName || "(anonymous)"}`; byFn.set(fk, (byFn.get(fk) || 0) + t);
}
// callers of hot targets: inclusive time (node + descendants) of every target node, grouped by the caller chain (up to 3 frames)
const byId = new Map(p.nodes.map((n) => [n.id, n])); const parentOf = new Map(); for (const n of p.nodes) for (const c of n.children || []) parentOf.set(c, n.id);
const incl = new Map(); const inclOf = (id) => { if (incl.has(id)) return incl.get(id); const n = byId.get(id); let t = (self.get(id) || 0) / 1000; for (const c of n.children || []) t += inclOf(c); incl.set(id, t); return t; };
const fkey = (n) => `${(n.callFrame.url.replace(/\\/g, "/").split("/src/")[1] || n.callFrame.url.split("/").pop() || "?")}:${n.callFrame.lineNumber + 1} ${n.callFrame.functionName || "(anon)"}`;
const TARGETS = (arg("targets", "findPathCanonical,_towerMinionsInRange,_safeWaypointV23")).split(",");
const callers = {};
for (const tgt of TARGETS) {
  const m = new Map();
  for (const n of p.nodes) {
    if (n.callFrame.functionName !== tgt) continue;
    let pid = parentOf.get(n.id); if (pid != null && byId.get(pid).callFrame.functionName === tgt) continue; // only outermost frame of a recursion
    const chain = []; let cur = pid; for (let d = 0; d < 3 && cur != null; d++) { chain.push(fkey(byId.get(cur))); cur = parentOf.get(cur); }
    const k = chain.join(" ← "); m.set(k, (m.get(k) || 0) + inclOf(n.id));
  }
  callers[tgt] = [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([chain, ms]) => ({ chain, ms: +ms.toFixed(1), usPerTick: +(1000 * ms / ticks).toFixed(1) }));
}
const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([name, ms]) => ({ name, ms: +ms.toFixed(1), pct: +(100 * ms / total).toFixed(2) }));
const res = { rulesetId: RS, kernel: engines[0]._simKernel?.id ?? "native", seeds: SEEDS, ticks, wallMs: +wall.toFixed(0), msPerTick: +(wall / ticks).toFixed(4), sampledMs: +total.toFixed(0), files: top(byFile, 40), functions: top(byFn, 60), callers, note: "analysis only; seeds 280999 (warm-up) and the listed seeds are consumed by root-cause analysis" };
fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
console.log(`${RS} ${res.kernel} ticks=${ticks} wall=${res.wallMs}ms ${res.msPerTick}ms/tick`);
for (const f of res.files.slice(0, 18)) console.log(`  ${String(f.ms).padStart(8)}ms ${String(f.pct).padStart(6)}%  ${f.name}`);
