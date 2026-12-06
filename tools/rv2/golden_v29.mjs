#!/usr/bin/env node
// ============================================================================
//  tools/rv2/golden_v29.mjs — Hero Revive v2 (Phase 2, 2026-12-06): per-tick Golden of moba-sim.v29 (MFR, never released) recorded BEFORE
//  any v30 change, so the v30 candidate can prove it did not overwrite v29 (Owner: "不覆寫 v29").
//
//  Recorded at the merge commit 23266eb4 (MFR 2ee83264 merged onto the released main fe211c53; src = MFR's v29 + the released B/D UI),
//  from a clean src tree, with the engine of that same tree.
//    · P-items (16): the v26r 18-item base plan (same as tools/tdr/golden_v27.mjs) re-targeted — GT1–4 → balanceTool.v29, GL1–4 → career.v29,
//      GT5–8 → balanceTool.v29p, GL5–8 → career.v29p. Full per-tick stateDigest arrays (v26r_golden.compareRun).
//    · R-items (10): the MFR K6 specs (tools/mfr/check_v29_determinism.mjs) — revive heroes seated, so heroRevive v1 actually casts. Stored as
//      a sha256 stream over the per-tick digests + ticks / winner (kept small).
//
//  usage:  node tools/rv2/golden_v29.mjs --capture --out=<json>     (refuses unless HEAD is 23266eb4… and src is clean)
//          node tools/rv2/golden_v29.mjs --check [--fixture=tools/fixtures/rv2_v29_golden_23266eb4.json]
//          node tools/rv2/golden_v29.mjs --json      (same check; last stdout line = JSON summary, for mobaVersionedScope B6)
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as G from "../v26r/v26r_golden.mjs";
import * as M from "../mfr/mfr_measure.mjs";
import { stateDigest } from "../c1/c1_state_digest.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const V29_RECORDED_AT = "23266eb4";
const SCHEMA = "esmo.rv2-v29-golden.v1";
const BASE_PLAN = "review/moba-v26-readiness/plans/v26r_golden_plan.json";
const DEFAULT_FIXTURE = "tools/fixtures/rv2_v29_golden_23266eb4.json";
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = (k) => process.argv.includes(`--${k}`);
const git = (...a) => { try { return execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim(); } catch { return null; } };
const RETARGET = { GT1: "balanceTool.v29", GT2: "balanceTool.v29", GT3: "balanceTool.v29", GT4: "balanceTool.v29",
  GL1: "career.v29", GL2: "career.v29", GL3: "career.v29", GL4: "career.v29",
  GT5: "balanceTool.v29p", GT6: "balanceTool.v29p", GT7: "balanceTool.v29p", GT8: "balanceTool.v29p",
  GL5: "career.v29p", GL6: "career.v29p", GL7: "career.v29p", GL8: "career.v29p" };
const KERNEL = (rs) => (/v29p$/.test(rs) ? "det.v2" : "native");
const R_SPECS = [
  { plan: "rcareer", arm: "B", seed: 611201, cell: "shengguang:blue" }, { plan: "rcareer", arm: "B", seed: 611203, cell: "shengguang:red" },
  { plan: "rcareer", arm: "B", seed: 611205, cell: "shiguang:blue" }, { plan: "rcareer", arm: "B", seed: 611207, cell: "shiguang:red" },
  { plan: "revive", arm: "B", seed: 611209, cell: "shengguang:blue:STANDARD" }, { plan: "revive", arm: "B", seed: 611211, cell: "shiguang:red:SWAPPED" },
  { plan: "commit", arm: "C", seed: 611213, cell: "mid" }, { plan: "commit", arm: "C", seed: 611215, cell: "high" },
  { plan: "crb", arm: "C", seed: 611217, cell: "STANDARD" }, { plan: "crb", arm: "C", seed: 611219, cell: "SWAPPED" },
];

function pItems() {
  const text = fs.readFileSync(path.join(ROOT, BASE_PLAN));
  const plan = JSON.parse(text);
  const items = plan.items.filter((it) => RETARGET[it.id]).map((it) => ({ ...it, id: `V29${it.id}`, rulesetId: RETARGET[it.id] }));
  return { items, basePlanSha256: G.sha256(text) };
}
async function runR(spec) {
  const { e, setup } = await M.buildSpec(spec);
  //  revive casts are counted by the MFR observer (hidden pushFx wrapper ⇒ not in stateDigest)
  const obs = M.reviveObserver(e);
  const h = createHash("sha256"); let n = 0;
  while (!e.over && n < M.CAP_SEC / M.DT) { obs.before(); e.tick(M.DT); obs.after(); n++; h.update(stateDigest(e) + "\n"); }
  return { id: `R${spec.seed}`, spec, rulesetId: setup?.ruleset?.rulesetId ?? null, kernel: e._simKernel?.id ?? "native", ticks: n,
    winner: e.winner ?? null, endT: e.t, stream: h.digest("hex"), revive: !!e._reviveV29, reviveCasts: obs.out.casts.length };
}

if (has("capture")) {
  const OUT = arg("out");
  if (!OUT) { console.log("--out=<json> required"); process.exit(2); }
  const head = git("rev-parse", "HEAD"), dirty = git("status", "--porcelain", "--", "src");
  if (!head?.startsWith(V29_RECORDED_AT) || dirty === null || dirty.length > 0) { console.log(`refusing: HEAD ${head} (want ${V29_RECORDED_AT}…), src dirty=${dirty}`); process.exit(2); }
  const { items, basePlanSha256 } = pItems();
  const recs = {}; const t0 = Date.now();
  for (const it of items) {
    const r = await G.runItem(it);
    if (r.rulesetId !== it.rulesetId || r.mathKernel !== KERNEL(it.rulesetId) || r.simVersion !== "moba-sim.v29") { console.log(`❌ ${it.id}: resolved ${r.rulesetId}/${r.mathKernel}/${r.simVersion}`); process.exit(1); }
    recs[it.id] = r; console.log(`✓ ${it.id} ${r.rulesetId} ${r.mathKernel} seed=${r.seed} ticks=${r.ticks} ${r.winner} ${r.ms}ms`);
  }
  const rrecs = [];
  for (const s of R_SPECS) { const r = await runR(s); rrecs.push(r); console.log(`✓ ${r.id} ${r.rulesetId} ${r.kernel} ticks=${r.ticks} ${r.winner} revive=${r.revive} reviveCasts=${r.reviveCasts}`); }
  const fx = { schema: SCHEMA, basePlan: BASE_PLAN, basePlanSha256, itemOrder: items.map((x) => x.id), items: recs, rItems: rrecs,
    provenance: { gitHead: head, gitTree: git("rev-parse", "HEAD^{tree}"), srcDirty: false, simVersion: "moba-sim.v29", node: process.version, recordedAt: new Date().toISOString(), wallMs: Date.now() - t0 } };
  fs.writeFileSync(OUT, JSON.stringify(fx));
  console.log(`golden_v29 capture: ${items.length} P-items + ${rrecs.length} R-items → ${OUT}`);
} else if (has("check") || has("json")) {   // --json (bare) = the interface mobaVersionedScope B6 uses: last stdout line is JSON
  const fxPath = path.resolve(ROOT, arg("fixture", DEFAULT_FIXTURE));
  const fx = JSON.parse(fs.readFileSync(fxPath, "utf8"));
  const res = [], rows = []; const ck = (name, ok, detail = "", id = null) => { res.push(ok); if (id) rows.push({ id, identical: ok }); console.log(`${ok ? "✅" : "❌"} ${name}${detail ? "　" + detail : ""}`); };
  const { items, basePlanSha256 } = pItems();
  ck("V0 fixture schema, 16 P-items + 10 R-items, base plan unchanged, recorded at 23266eb4 from a clean src tree",
    fx.schema === SCHEMA && JSON.stringify(fx.itemOrder) === JSON.stringify(items.map((x) => x.id)) && items.length === 16 && fx.rItems?.length === 10
    && fx.basePlanSha256 === basePlanSha256 && fx.provenance?.gitHead?.startsWith(V29_RECORDED_AT) && fx.provenance?.srcDirty === false);
  ck("V1 fixture integrity (perTick length = ticks+1, final = last, perTickSha256)", fx.itemOrder.every((id) => { const r = fx.items[id]; return r && r.perTick.length === r.ticks + 1 && r.final === r.perTick[r.perTick.length - 1] && r.perTickSha256 === G.perTickSha(r.perTick); }));
  ck("V2 R-items actually exercise heroRevive v1 (revive layer on in the 6 career.v29/balanceTool.v29 items, ≥1 revive among them)",
    fx.rItems.filter((r) => /\.v29$/.test(r.rulesetId)).every((r) => r.revive) && fx.rItems.filter((r) => /\.v29$/.test(r.rulesetId)).length === 6
    && fx.rItems.some((r) => r.reviveCasts > 0));
  const a = fx.items[fx.itemOrder[0]]; const k = Math.floor(a.perTick.length / 2);
  const neg = G.compareRun(a, { ...a, perTick: a.perTick.map((d, i) => (i === k ? (d[0] === "0" ? "1" : "0") + d.slice(1) : d)) });
  ck("NEG comparator detects a flipped tick digest", !neg.identical && neg.firstDifferentTick === k);
  const t0 = Date.now();
  for (const it of items) {
    const now = await G.runItem(it); const c = G.compareRun(fx.items[it.id], now);
    ck(`${it.id} ${it.rulesetId} seed=${it.seed}: per-tick identical to 23266eb4`, c.identical, c.identical ? `ticks=${now.ticks} ${now.winner}` : `firstDiff=${c.firstDifferentTick} fields=${c.differentFields.join(",")}`, it.id);
  }
  for (const want of fx.rItems) {
    const now = await runR(want.spec);
    ck(`${want.id} ${want.rulesetId} ${want.spec.cell}: per-tick stream identical to 23266eb4`, now.stream === want.stream && now.ticks === want.ticks && now.winner === want.winner && now.rulesetId === want.rulesetId,
      `ticks ${now.ticks}/${want.ticks} ${now.winner}/${want.winner} stream ${now.stream.slice(0, 12)}/${want.stream.slice(0, 12)}`, want.id);
  }
  const pass = res.filter(Boolean).length;
  console.log(`\nrv2 v29 golden: ${pass}/${res.length}　RESULT=${pass === res.length ? "PASS" : "FAIL"}（${Math.round((Date.now() - t0) / 1000)} 秒）`);
  if (has("json")) console.log(JSON.stringify({ ok: pass === res.length, fixture: path.basename(fxPath), sameItems: rows.filter((r) => r.identical).length, total: rows.length, rows }));
  process.exitCode = pass === res.length ? 0 : 1;
} else { console.log("usage: --capture --out=<json> | --check [--fixture=]"); process.exit(2); }
