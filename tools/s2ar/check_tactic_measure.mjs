#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/check_tactic_measure.mjs — self-test of tools/s2ar/tactic_measure.mjs and tactic_stress.mjs (Sprint 2A Recovery, 2026-11-27).
//
//  §A PM-1 counter on synthetic camp-state sequences: one event per (camp, respawn cycle), separate cycles counted separately, tie
//     (killerTeam null) / enemy clear / own camp not counted, killerTeam read at the transition tick only, C.value weighting.
//  §B C2 segment merge (10 s rule).  §C stress "effective seed" = harness completion only (results ignored).
//  §D arm switches on a freshly BUILT engine (no tick is run): off (rng2 replay verified, tacticExec removed), cand (variant switched),
//     mech (both sides aggressive, econK 0), and a zero-tick off row has every field.
//  §E NON-INTERFERENCE: per-tick stateDigest of the measured match == the same match run directly without the measurement
//     (career 283001 tier mid base via prepareLiveMatch; tool 283003 inv base via v26r_golden runItem). Whole match, every tick.
//  §F JSONL: required fields on the measured rows; resume skips existing keys (CLI run, no new rows); a ruleset clash on a key is refused.
//  Dev seeds only (283001, 283003, 283005). Full matches run: 283001 ×2 and 283003 ×2 (measured + direct); 283005 is build-only.
//  usage: node tools/s2ar/check_tactic_measure.mjs [--units-only | --only=career|tool] [--tmp=<dir for test JSONL>]
//         (--units-only = §A–§D, no match ticked; --only = one half of §E/§F, 2 full matches)
// ============================================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as T from "./tactic_measure.mjs";
import { effectiveSeeds, COMBOS } from "./tactic_stress.mjs";
import { stateDigest } from "../c1/c1_state_digest.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const results = [];
const ck = (id, ok, msg) => { results.push({ id, ok: !!ok }); console.log(`${ok ? "✅" : "❌"} ${id} ${msg}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── §A PM-1 synthetic ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const run = (frames, attacker = "blue") => { const P = T.createPm1Counter(attacker); frames.forEach((camps, i) => P.step(i * 0.5, camps)); return P.result(); };
  const cp = (id, alive, killerTeam = null, side = "red", type = "camp") => ({ id, side, type, alive, killerTeam });
  //  A1: one cycle, many dead ticks after the clear, killerTeam flips later in the same dead period ⇒ exactly 1
  const a1 = run([[cp("r1", false)], [cp("r1", true)], [cp("r1", true, "blue")], [cp("r1", false, "blue")], [cp("r1", false, "blue")], [cp("r1", false, "red")], [cp("r1", false, "blue")]]);
  ck("A1", a1.count === 1 && a1.events[0].cycle === 1 && a1.events[0].t === 1.5, `same respawn cycle counted once (count=${a1.count}, cycle=${a1.events[0]?.cycle}, t=${a1.events[0]?.t})`);
  //  A2: the same frame fed twice (re-step) does not double count
  const P2 = T.createPm1Counter("blue"); P2.step(0, [cp("r1", true)]); P2.step(0.5, [cp("r1", false, "blue")]); P2.step(0.5, [cp("r1", false, "blue")]);
  ck("A2", P2.result().count === 1, `re-feeding the clear frame does not double count (count=${P2.result().count})`);
  //  A3: two cycles ⇒ two events, cycles 1 and 2
  const a3 = run([[cp("r1", true)], [cp("r1", false, "blue")], [cp("r1", false, "blue")], [cp("r1", true)], [cp("r1", true, "blue")], [cp("r1", false, "blue")]]);
  ck("A3", a3.count === 2 && eq(a3.events.map((x) => x.cycle), [1, 2]), `separate cycles counted separately (count=${a3.count}, cycles=${a3.events.map((x) => x.cycle)})`);
  //  A4: tie (killerTeam null) and red clearing its own camp ⇒ 0; blue's own camp ⇒ 0 for blue
  const a4 = run([[cp("r1", true), cp("r2", true), cp("b1", true, null, "blue")], [cp("r1", false, null), cp("r2", false, "red"), cp("b1", false, "blue", "blue")]]);
  ck("A4", a4.count === 0, `tie (null), enemy-own clear and own camp are not counted (count=${a4.count})`);
  //  A5: killerTeam is read at the transition tick: blue before the last member, red at the transition ⇒ 0
  const a5 = run([[cp("r1", true)], [cp("r1", true, "blue")], [cp("r1", false, "red")]]);
  ck("A5", a5.count === 0, `killerTeam taken at the transition tick (count=${a5.count})`);
  //  A6: weighting by C.value (buff 1.0, camp 0.67) and the red-side counter
  const a6 = run([[cp("r1", true), cp("rb", true, null, "red", "buff")], [cp("r1", false, "blue"), cp("rb", false, "blue", "red", "buff")]]);
  const a6r = run([[cp("b1", true, null, "blue")], [cp("b1", false, "red", "blue")]], "red");
  ck("A6", a6.count === 2 && a6.weighted === 1.67 && a6r.count === 1 && a6.events.every((x) => ["t", "campId", "cycle", "type"].every((k) => k in x)),
    `C.value-weighted ${a6.weighted} (buff 1 + camp 0.67), red counter ${a6r.count}, event fields t/campId/cycle/type`);
}
// ── §B C2 merge ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = T.mergeSegments([5, 10, 20, 31, 45, 50, 100]);
  ck("B1", eq(s, [[5, 20], [31, 31], [45, 50], [100, 100]]), `10-second merge → ${JSON.stringify(s)}`);
}
// ── §C stress effective seeds ───────────────────────────────────────────────────────────────────────────────────────
{
  const mk = (seed, c, extra = {}) => ({ seed, cfg: c.cfg, layout: c.layout, rulesetId: "balanceTool.v26", arm: "base", variantRequested: null, completed: true, ...extra });
  const rows = [...COMBOS.map((c, i) => mk(1, c, i === 0 ? { injected: false, over: true } : { injected: true })), ...COMBOS.slice(0, 3).map((c) => mk(3, c)), ...COMBOS.map((c) => mk(5, c, { arm: "cand", variantRequested: "x" }))];
  const eff = effectiveSeeds(rows, "balanceTool.v26|base|-");
  ck("C1", eq(eff, [1]), `effective = all 4 configs present for the arm, injected:false still counts, other arms ignored → ${JSON.stringify(eff)}`);
}
// ── §D arm switches on built engines (seed 283005, zero ticks) ─────────────────────────────────────────────────────
{
  const off = await T.buildMatch({ layer: "career", rulesetId: "career.v26", seed: 283005, tier: "low", arm: "off" });
  ck("D1", off.e.t === 0 && off.e._tacExecV24 === false && off.e._tacExecVariant === null && !("tacExec" in off.e) && off.meta.offOpening && ["blue", "red"].every((S) => typeof off.meta.offOpening[S].opened === "boolean"),
    `off: tacticExec removed before the first tick, rng2 replay verified (opening ${JSON.stringify(off.meta.offOpening)})`);
  const cand = await T.buildMatch({ layer: "tool", rulesetId: "balanceTool.v26", seed: 283005, cfg: "inv", arm: "cand", variant: "adaptive.v1.2" });
  ck("D2", cand.e._tacExecVariant === "adaptive.v1.2" && cand.e.tacExec && cand.e.tacExec.v12 && !cand.e.tacExec.v13 && cand.meta.nativeVariant === "adaptive.v1.3",
    `cand: variant switched before the first tick (${cand.meta.nativeVariant} → ${cand.e._tacExecVariant})`);
  const mech = await T.buildMatch({ layer: "mech", rulesetId: "balanceTool.v26", seed: 283005, arm: "base" });
  ck("D3", ["blue", "red"].every((S) => mech.e.tacExec.side[S].posture === "aggressive" && mech.e.tacExec.obs[S].posture === "aggressive") && mech.e.tacExec.tune?.econK === 0,
    "mech: both sides aggressive, econK 0");
  const row0 = await T.runSpec({ layer: "tool", rulesetId: "balanceTool.v26", seed: 283005, cfg: "inv", arm: "off" }, { capSec: 0 });
  ck("D4", row0.ticks === 0 && row0.variant === null && row0.sides.blue.intentClass === "T" && row0.sides.blue.evals === null && row0.c2.blue === null && row0.pm1.blue.count === 0,
    `zero-tick off row: posture from postureOf(knobs) = ${row0.sides.blue.posture}/${row0.sides.red.posture}, tacExec fields null`);
}
//  --units-only: §A–§D only (no match is ticked)
if (process.argv.includes("--units-only")) {
  const pass = results.filter((r) => r.ok).length;
  console.log(`check_tactic_measure（--units-only，§A–§D）：${pass}/${results.length} PASS`);
  process.exit(pass === results.length ? 0 : 1);
}
// ── §E non-interference (full matches) ─────────────────────────────────────────────────────────────────────────────
//  --tmp=<dir>: where the test JSONL files go (default: a new folder under the OS temp dir). Nothing is ever deleted.
const TMP_ARG = (process.argv.find((x) => x.startsWith("--tmp=")) ?? "").slice(6) || null;
if (TMP_ARG) fs.mkdirSync(TMP_ARG, { recursive: true });
const tmp = fs.mkdtempSync(path.join(TMP_ARG ?? os.tmpdir(), "s2ar-check-"));
const OUT = path.join(tmp, "rows.jsonl");
const rows = [];
//  --only=career|tool runs one half of §E (2 full matches instead of 4); the default runs both.
const ONLY = (process.argv.find((x) => x.startsWith("--only=")) ?? "").slice(7) || null;
const RUN_C = ONLY !== "tool", RUN_T = ONLY !== "career";
{
  const { h, V } = await T.harness();
  const firstDiff = (a, b) => { const n = Math.max(a.length, b.length); for (let k = 0; k < n; k++) if (a[k] !== b[k]) return k; return -1; };
  let rowC = null, rowT = null;
  if (RUN_C) {
  //  E1 career 283001 mid base
  const specC = { layer: "career", rulesetId: "career.v26", seed: 283001, tier: "mid", arm: "base" };
  const t0 = Date.now();
  rowC = await T.runSpec(specC, { perTick: true });
  const { inputs } = T.careerInputs(h, "career.v26", 283001, "mid");
  const out = h.U.prepareLiveMatch(inputs);
  if (!out.ok) throw new Error(`direct prepareLiveMatch failed: ${out.stage}`);
  const e = out.engine, direct = [stateDigest(e)];
  while (!e.over && e.t < T.CAP_SEC) { e.tick(T.DT); direct.push(stateDigest(e)); }
  const dC = firstDiff(rowC.perTick, direct);
  ck("E1", dC === -1 && rowC.ticks === direct.length - 1 && rowC.winner === (e.winner ?? null) && rowC.endT === e.t && rowC.kernel === "det.v2",
    `career 283001 mid base: ${direct.length} per-tick digests identical with/without measurement (first diff ${dC}; ticks ${rowC.ticks}, winner ${rowC.winner}, endT ${rowC.endT}, kernel ${rowC.kernel}; ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  if (RUN_T) {
  //  E2 tool 283003 inv base (direct = v26r_golden runItem, kind tool)
  const specT = { layer: "tool", rulesetId: "balanceTool.v26", seed: 283003, cfg: "inv", arm: "base" };
  const t1 = Date.now();
  rowT = await T.runSpec(specT, { perTick: true });
  const it = await V.runItem({ id: "S2AR-NI-T", kind: "tool", seed: 283003, config: "standard", blue: T.TPL.inv[0], red: T.TPL.inv[1], rulesetId: "balanceTool.v26", capSec: T.CAP_SEC, env: "parity" });
  const dT = firstDiff(rowT.perTick, it.perTick);
  ck("E2", dT === -1 && rowT.ticks === it.ticks && rowT.winner === it.winner && rowT.endT === it.endT && rowT.perTickSha256 === it.perTickSha256,
    `tool 283003 inv base: ${it.perTick.length} per-tick digests identical with/without measurement (first diff ${dT}; perTickSha256 ${rowT.perTickSha256.slice(0, 16)} vs runItem ${it.perTickSha256.slice(0, 16)}; ${((Date.now() - t1) / 1000).toFixed(0)} s)`);
  }
  rows.push(...[rowC, rowT].filter(Boolean));
  //  E3 the measurement actually observed something (not a vacuous pass); the hook saw every evaluation; the log never hit its cap
  const tag = (r) => `${r.layer} ${r.seed}`;
  ck("E3", rows.every((r) => r.sides.blue.evals > 0 && r.c2.blue.evals === r.sides.blue.evals && r.c2.blue.missedEvals === 0 && r.logCapped === false),
    rows.map((r) => `${tag(r)}: blue evals ${r.c2.blue.evals}/${r.sides.blue.evals}, departures ${r.sides.blue.departures}, PM-1 ${r.pm1.blue.count} (weighted ${r.pm1.blue.weighted}), C2 segments ${r.c2.blue.nSegments}, busy/too_far ${r.c2.blue.busyOrTooFar}`).join("; "));
  //  E4 PM-1 vs the independent per-side camp counter of the same match (every PM-1 event is an enemy-camp clear transition)
  ck("E4", rows.every((r) => r.pm1.blue.count === r.sides.blue.enemyCampKills && r.pm1.red.count === r.sides.red.enemyCampKills),
    `PM-1 = enemy-camp clear transitions (${rows.map((r) => `${tag(r)} blue ${r.pm1.blue.count}=${r.sides.blue.enemyCampKills}, red ${r.pm1.red.count}=${r.sides.red.enemyCampKills}`).join("; ")})`);
  //  E5 DQ-1: every departure has the truth at the startInvade moment, taken in the hook
  const allStarts = rows.flatMap((r) => r.starts);
  ck("E5", allStarts.every((s) => typeof s.tAliveAtStart === "boolean" && s.dqSource === "hook"),
    `DQ-1 truth at departure recorded for all ${allStarts.length} departures (dead at start: ${allStarts.filter((s) => s.tAliveAtStart === false).length})`);
}
// ── §F JSONL fields and resume ─────────────────────────────────────────────────────────────────────────────────────
{
  for (const r of rows) T.appendRow(OUT, r);
  const REQ_TOP = ["schema", "seed", "layer", "tier", "cfg", "arm", "variant", "variantRequested", "rulesetId", "kernel", "simVersion", "ticks", "winner", "endT",
    "sides", "pm1", "dq1", "c2", "starts", "duoWaits", "hasGatherPhase", "obs", "provenance", "perTickSha256", "perTick"];
  const REQ_SIDE = ["posture", "intentClass", "evals", "departures", "arrived", "captured60", "leaderDied45", "deaths", "towerDeaths", "ownCampKills", "enemyCampKills", "enemyCampLost", "duoDepartures", "partnerCommits", "L1"];
  const REQ_START = ["side", "t", "target", "n", "tAliveAtStart", "arrived", "endReason", "captured", "leaderDied", "partnerDied", "endVisible", "partnerEnd", "duo"];
  const back = T.readRows(OUT), miss = [];
  for (const r of back) {
    for (const k of REQ_TOP) if (!(k in r)) miss.push(`${r.seed}:${k}`);
    for (const S of ["blue", "red"]) for (const k of REQ_SIDE) if (!(k in r.sides[S])) miss.push(`${r.seed}:sides.${S}.${k}`);
    for (const S of ["blue", "red"]) for (const k of ["count", "weighted", "events"]) if (!(k in r.pm1[S])) miss.push(`${r.seed}:pm1.${S}.${k}`);
    for (const k of ["nSegments", "segments", "evals", "busyOrTooFar", "missedEvals"]) if (!(k in r.c2.blue)) miss.push(`${r.seed}:c2.blue.${k}`);
    for (const s of r.starts) for (const k of REQ_START) if (!(k in s)) miss.push(`${r.seed}:start.${k}`);
  }
  ck("F1", back.length === rows.length && miss.length === 0, `JSONL rows round-trip with all required fields (${back.length} rows; missing: ${miss.slice(0, 8).join(",") || "none"})`);
  ck("F2", back.every((r) => r.tier === (r.layer === "career" ? "mid" : null) && r.cfg === (r.layer === "tool" ? "inv" : null) && r.variant === "adaptive.v1.3" && r.simVersion === "moba-sim.v26"),
    "identity: tier/cfg per layer, variant adaptive.v1.3, simVersion moba-sim.v26");
  const cli = (args) => spawnSync(process.execPath, [path.join(HERE, "tactic_measure.mjs"), ...args], { encoding: "utf8" });
  const lines0 = fs.readFileSync(OUT, "utf8").split("\n").filter(Boolean).length;
  const reruns = [];
  if (RUN_C) reruns.push(cli(["--layer=career", "--ruleset=career.v26", "--arm=base", "--seeds=283001", "--tier=mid", `--out=${OUT}`]));
  if (RUN_T) reruns.push(cli(["--layer=tool", "--ruleset=balanceTool.v26", "--arm=base", "--seeds=283003", "--cfg=inv", `--out=${OUT}`]));
  const lines1 = fs.readFileSync(OUT, "utf8").split("\n").filter(Boolean).length;
  ck("F3", reruns.every((r) => r.status === 0 && /寫入 0 列、略過 1 列/.test(r.stdout)) && lines1 === lines0,
    `resume: CLI re-run skips existing keys, no row written (lines ${lines0} → ${lines1}; exit ${reruns.map((r) => r.status).join("/")})`);
  const CLASH = path.join(tmp, "clash.jsonl");
  fs.writeFileSync(CLASH, JSON.stringify({ ...rows[0], perTick: undefined, rulesetId: "career.v24" }) + "\n");
  const r3 = rows[0].layer === "career" ? cli(["--layer=career", "--ruleset=career.v26", "--arm=base", "--seeds=283001", "--tier=mid", `--out=${CLASH}`])
    : cli(["--layer=tool", "--ruleset=balanceTool.v26", "--arm=base", "--seeds=283003", "--cfg=inv", `--out=${CLASH}`]);
  ck("F4", r3.status !== 0 && /exists with rulesetId career\.v24/.test(r3.stderr) && fs.readFileSync(CLASH, "utf8").split("\n").filter(Boolean).length === 1,
    `a key that exists with another rulesetId is refused (exit ${r3.status}), nothing appended`);
  console.log(`   (test files left in ${tmp})`);
}
const pass = results.filter((r) => r.ok).length;
console.log(`check_tactic_measure${ONLY ? `（--only=${ONLY}）` : ""}：${pass}/${results.length} PASS`);
process.exit(pass === results.length ? 0 : 1);
