#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/tactic_stress.mjs — Sprint 2A Recovery: E7 / E2 / E3 end-game stress (measurement tool; does not change the engine; 2026-11-27).
//
//  Port of .sprints/moba-v24-sprint2a/tools/owner_preview/stress_s2a_e7_v24.mjs (Sprint 2A, approved design) onto the main-line v26 harness
//  (tools/s2ar/tactic_measure.mjs buildMatch: balanceTool via buildBalanceMatchSetup → c1Assemble, env parity, assertEnv on every match).
//  Contract review/sprint2a-recovery/02_事前契約.md §6.1 "壓力：AB／BA × STANDARD／SWAPPED", §4 (formal stress seeds), E7／E2／E3 thresholds as 2A round 2.
//
//  One invocation = ONE arm (--arm=base | cand --variant=<v> | off) on ONE ruleset (--ruleset=balanceTool.v26 | …). Per seed 4 matches:
//  cfg AB / BA (same seed, same roster, templates swap sides) × layout STANDARD / SWAPPED (ESMO_BALANCE_LAYOUT forced at setup time).
//  Arms are switched exactly as in tactic_measure (cand / off before the first tick; off = research method, see that file's header).
//  Injection as 2A: at tInject = INJECT[floor((seed−1)/2) % 4] every non-nexus tower hp = 0; cap 3000 s.
//  Measured after the injection: nexus hits, nexus hits without an own wave at the nexus (E3 wave gate, via a non-enumerable wrapper of
//  _minionAtBase that returns the original result), deaths, end time (E2 finish), winner (E7 side balance), v1.3 escort-on time.
//
//  EFFECTIVE SEED (contract §4): only whether the HARNESS completed — all 4 configurations of the arm have an output row. It does NOT depend on
//  the result (a match that ended before the injection is still a completed output row, injected:false).
//
//  Single segment:  node tools/s2ar/tactic_stress.mjs --ruleset=balanceTool.v26 --arm=base --seeds=<a,b> --out=<jsonl>
//  Batch:           node tools/s2ar/tactic_stress.mjs --run --ruleset=… --arm=… [--variant=] --dir=<folder outside repo> --target=<effective seeds>
//                       --from=<odd seed> --cap=<max seeds walked>     (child process per ≤5 seeds; resumable; STOP file stops it)
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
export const INJECT = Object.freeze([600, 640, 680, 720]);
export const CAP = 3000;
export const LAYOUTS = Object.freeze(["STANDARD", "SWAPPED"]);
export const CFGS = Object.freeze(["AB", "BA"]);
export const COMBOS = Object.freeze(CFGS.flatMap((cfg) => LAYOUTS.map((layout) => Object.freeze({ cfg, layout }))));
export const injectAt = (seed) => INJECT[Math.floor((seed - 1) / 2) % INJECT.length];
const comboKey = (r) => `${r.cfg}|${r.layout}`;
const armKey = (r) => `${r.rulesetId}|${r.arm}|${r.variantRequested ?? "-"}`;

/** Seeds whose 4 configurations all have an output row for the same arm (harness completion only; results are not looked at). */
export function effectiveSeeds(rows, arm = null) {
  const by = new Map();
  for (const r of rows) {
    if (arm && armKey(r) !== arm) continue;
    const k = `${armKey(r)}#${r.seed}`;
    if (!by.has(k)) by.set(k, { seed: r.seed, m: new Map() });
    by.get(k).m.set(comboKey(r), r);
  }
  return [...by.values()].filter(({ m }) => COMBOS.every((c) => m.has(comboKey(c)) && m.get(comboKey(c)).completed === true)).map((x) => x.seed).sort((a, b) => a - b);
}

/** Run the 4 configurations of one seed for one arm. */
export async function stressSeed(seed, { rulesetId, arm, variant = null }) {
  const T = await import("./tactic_measure.mjs");
  const tInject = injectAt(seed), rows = [];
  for (const c of COMBOS) {
    const { e, rulesetId: rs, meta, setup } = await T.buildMatch({ layer: "tool", rulesetId, seed, cfg: c.cfg, layout: c.layout, arm, variant });
    if (meta.desc.layout !== c.layout) throw new Error(`layout ${meta.desc.layout}, wanted ${c.layout}`);
    const base = { seed, cfg: c.cfg, layout: c.layout, arm, variantRequested: variant, variant: e._tacExecVariant ?? null, rulesetId: rs, simVersion: setup.ruleset?.simVersion ?? null,
      kernel: e._simKernel?.id ?? "native", tInject, env: meta.desc, offOpening: meta.offOpening ?? null };
    const was = new Map(), deaths = { blue: 0, red: 0 };
    const countDeaths = () => { for (const p of e.players) { if (p.dead && !was.get(p.id)) deaths[p.side]++; was.set(p.id, !!p.dead); } };
    while (!e.over && e.t < tInject) { e.tick(0.5); countDeaths(); }
    if (e.over) { rows.push({ ...base, completed: true, injected: false, over: true, winner: e.winner ?? null, end: e.t, deaths }); continue; }
    const at = { ...deaths };
    for (const t of Object.values(e.towers)) if (t.lane !== "nexus") t.hp = 0;
    const touched = { blue: false, red: false }, firstWaveAt = { blue: null, red: null }, orig = e._minionAtBase;
    Object.defineProperty(e, "_minionAtBase", { enumerable: false, configurable: true, writable: true, value: function (a, tw, l, m) {
      const r = orig.call(this, a, tw, l, m);
      if (r && tw?.lane === "nexus") { touched[a] = true; firstWaveAt[a] ??= e.t; }
      return r;
    } });
    const hp = { blue: e.towers.blue_nexus.hp, red: e.towers.red_nexus.hp };
    let noWaveHits = 0, nexusHits = 0;
    while (!e.over && e.t < CAP) {
      touched.blue = false; touched.red = false; e.tick(0.5); countDeaths();
      for (const [v, a] of [["blue", "red"], ["red", "blue"]]) { const now = e.towers[`${v}_nexus`].hp; if (now < hp[v]) { nexusHits++; if (!touched[a]) noWaveHits++; } hp[v] = now; }
    }
    rows.push({ ...base, completed: true, injected: true, over: !!e.over, winner: e.winner ?? null, end: e.t, afterInject: e.t - tInject, nexusHits, noWaveHits,
      escortOn: { blue: e.tacExec?.eg?.blue?.onAt ?? null, red: e.tacExec?.eg?.red?.onAt ?? null }, deaths, deathsAfter: { blue: deaths.blue - at.blue, red: deaths.red - at.red }, firstWaveAt });
  }
  return rows;
}

const SELF = fileURLToPath(import.meta.url);
const isMain = process.argv[1] && SELF.toLowerCase() === path.resolve(process.argv[1]).toLowerCase();
if (isMain) {
  const rulesetId = arg("ruleset"), arm = arg("arm", "base"), variant = arg("variant");
  if (!rulesetId) throw new Error("--ruleset= is required");
  if (arm === "cand" && !variant) throw new Error("--arm=cand needs --variant");
  const AK = `${rulesetId}|${arm}|${variant ?? "-"}`;
  if (process.argv.includes("--run")) {
    const DIR = arg("dir"), TARGET = Number(arg("target")), FROM = Number(arg("from")), MAXN = Number(arg("cap"));
    if (!DIR || !TARGET || !FROM || !MAXN) throw new Error("--run needs --dir --target --from --cap");
    fs.mkdirSync(DIR, { recursive: true });
    const f = path.join(DIR, `stress_${arm}${variant ? "_" + variant : ""}.jsonl`), stamp = () => new Date().toISOString();
    const note = (n, rec) => fs.appendFileSync(path.join(DIR, n), JSON.stringify({ at: stamp(), ...rec }) + "\n");
    const load = () => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
    const seeds = Array.from({ length: MAXN }, (_, i) => FROM + 2 * i), t0 = Date.now();
    let rows = load().filter((r) => armKey(r) === AK);
    if (rows.length) note("interruptions.jsonl", { kind: "resume", rows: rows.length });
    //  only complete seeds stay; a partial seed is removed and re-run from scratch
    const complete = new Set(effectiveSeeds(rows, AK));
    if (rows.some((r) => !complete.has(r.seed))) { rows = rows.filter((r) => complete.has(r.seed)); fs.writeFileSync(f, rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : "")); note("interruptions.jsonl", { kind: "partial_seed_dropped" }); }
    for (;;) {
      if (fs.existsSync(path.join(DIR, "STOP"))) { note("interruptions.jsonl", { kind: "stop_file" }); process.exit(0); }
      const eff = effectiveSeeds(rows, AK).length, walked = new Set(rows.map((r) => r.seed));
      if (eff >= TARGET) break;
      const next = seeds.filter((s) => !walked.has(s)).slice(0, Math.min(5, TARGET - eff));
      if (!next.length) { note("interruptions.jsonl", { kind: "cap_reached", effective: eff }); break; }
      const startedAt = stamp();
      const child = [SELF, `--ruleset=${rulesetId}`, `--arm=${arm}`, ...(variant ? [`--variant=${variant}`] : []), `--seeds=${next.join(",")}`, `--out=${f}`];
      const r = spawnSync(process.execPath, ["--max-old-space-size=1536", ...child], { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
      if (r.stderr) fs.appendFileSync(path.join(DIR, "stderr.log"), r.stderr);
      note("batches.jsonl", { from: next[0], to: next.at(-1), n: next.length, exit: r.status, startedAt });
      if (r.status !== 0) { note("interruptions.jsonl", { kind: "child_failed", exit: r.status, from: next[0], stderr: (r.stderr ?? "").slice(0, 400) }); process.exit(1); }
      rows = load().filter((x) => armKey(x) === AK);
      const e2 = effectiveSeeds(rows, AK).length, el = (Date.now() - t0) / 60000, fill = Math.round((20 * Math.min(e2, TARGET)) / TARGET);
      const line = `[${"█".repeat(fill)}${"░".repeat(20 - fill)}] 有效 ${e2}/${TARGET} 個 Seed（走過 ${new Set(rows.map((x) => x.seed)).size}）已花 ${el.toFixed(1)} 分，預估剩 ${e2 > 0 ? ((el / e2) * (TARGET - e2)).toFixed(0) : "?"} 分`;
      fs.appendFileSync(path.join(DIR, "progress.log"), line + "\n"); console.log(line);
    }
    fs.appendFileSync(path.join(DIR, "progress.log"), "[all-done]\n"); console.log("[all-done]");
    process.exit(0);
  }
  const out = arg("out");
  if (!out) throw new Error("--out= is required");
  for (const seed of (arg("seeds", "")).split(",").filter(Boolean).map(Number)) {
    //  a seed is written only as a whole (4 rows) so an interrupted child never leaves a half seed behind
    const rows = await stressSeed(seed, { rulesetId, arm, variant });
    fs.appendFileSync(out, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  }
}
