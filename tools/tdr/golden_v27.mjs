#!/usr/bin/env node
// ============================================================================
//  tools/tdr/golden_v27.mjs — Tactical Director Recovery: per-tick Golden of the FROZEN moba-sim.v27 (contract r3 §2: "v27 frozen at 95dc8e64").
//
//  Why: moba-sim.v28 edits src/LogicEngine.js and src/battle/moba/matchAssembler.js. Every v28 change is gated behind its own layer, and this is
//  the direct evidence that career.v27 / balanceTool.v27 still play tick for tick as they did at the Foundation release commit 95dc8e64.
//  Items = the v26r 18-item plan's seeds / configs / templates / caps (same base plan as tools/s2ar/golden_hist.mjs), re-targeted:
//  GT1–8 → balanceTool.v27, GL1–8 → career.v27 (16 items). Comparison = v26r_golden.compareRun (per-tick stateDigest + ticks / winner / endT /
//  final / setupHash / rulesetId / mathKernel); it does not depend on the current simulation version, so it stays checkable under v28.
//
//  usage:
//    node tools/tdr/golden_v27.mjs --capture --root=<clean checkout of 95dc8e64> --out=<json>
//        runs the items with THAT tree's engine (runItem is imported from <root>/tools/v26r/v26r_golden.mjs); refuses unless <root> HEAD is
//        95dc8e64… and its src is clean.
//    node tools/tdr/golden_v27.mjs --check [--fixture=tools/fixtures/tdr_v27_golden_95dc8e64.json] [--json=<out>]
//    node tools/tdr/golden_v27.mjs --json      (same check; last stdout line = JSON summary, for mobaVersionedScope B6)
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const V27_FROZEN_AT = "95dc8e643fa4e7a69e50337353b81c5fcea8042f";
const SCHEMA = "esmo.tdr-v27-golden.v1";
const BASE_PLAN = "review/moba-v26-readiness/plans/v26r_golden_plan.json";
const DEFAULT_FIXTURE = "tools/fixtures/tdr_v27_golden_95dc8e64.json";
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = (k) => process.argv.includes(`--${k}`);
const gitAt = (root) => (...a) => { try { return execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim(); } catch { return null; } };
const EXPECT = { "balanceTool.v27": { kernel: "det.v2", sim: "moba-sim.v27" }, "career.v27": { kernel: "det.v2", sim: "moba-sim.v27" } };

export function v27Items(root = ROOT, sha256) {
  const text = fs.readFileSync(path.join(root, BASE_PLAN));
  const plan = JSON.parse(text);
  const out = [];
  for (const it of plan.items) {
    if (/^GT\d$/.test(it.id)) out.push({ ...it, id: `V27${it.id}`, rulesetId: "balanceTool.v27" });
    if (/^GL\d$/.test(it.id)) out.push({ ...it, id: `V27${it.id}`, rulesetId: "career.v27" });
  }
  return { items: out, basePlanSha256: sha256(text) };
}

if (has("capture")) {
  const root = path.resolve(arg("root", ""));
  const OUT = arg("out");
  if (!arg("root") || !OUT) { console.log("--root=<clean 95dc8e64 checkout> --out=<json> required"); process.exit(2); }
  const g = gitAt(root);
  const head = g("rev-parse", "HEAD"), dirty = g("status", "--porcelain", "--", "src");
  if (head !== V27_FROZEN_AT || dirty === null || dirty.length > 0) { console.log(`refusing: root HEAD ${head} (want ${V27_FROZEN_AT}), src dirty=${dirty === null ? "?" : dirty.length > 0}`); process.exit(2); }
  const G = await import(pathToFileURL(path.join(root, "tools/v26r/v26r_golden.mjs")).href);
  const { items, basePlanSha256 } = v27Items(root, G.sha256);
  const recs = {}; const t0 = Date.now();
  for (const it of items) {
    const r = await G.runItem(it);
    const want = EXPECT[it.rulesetId];
    if (r.rulesetId !== it.rulesetId || r.mathKernel !== want.kernel || r.simVersion !== want.sim) { console.log(`❌ ${it.id}: resolved ${r.rulesetId}/${r.mathKernel}/${r.simVersion}`); process.exit(1); }
    recs[it.id] = r; console.log(`✓ ${it.id} ${r.rulesetId} ${r.mathKernel} seed=${r.seed} ticks=${r.ticks} ${r.winner} final=${r.final} ${r.ms}ms`);
  }
  const fx = { schema: SCHEMA, basePlan: BASE_PLAN, basePlanSha256, itemOrder: items.map((x) => x.id), items: recs,
    provenance: { gitHead: head, gitTree: g("rev-parse", "HEAD^{tree}"), srcDirty: false, capturedFrom: "separate clean checkout (--root)", node: process.version, recordedAt: new Date().toISOString(), wallMs: Date.now() - t0 } };
  fs.writeFileSync(OUT, JSON.stringify(fx));
  console.log(`golden_v27 capture: ${items.length} items → ${OUT}`);
} else if (has("check") || has("json")) {   // --json (bare) = the interface tools/lib/mobaVersionedScope.mjs B6 uses: last stdout line is JSON
  const G = await import("../v26r/v26r_golden.mjs");
  const fxPath = path.resolve(ROOT, arg("fixture", DEFAULT_FIXTURE));
  const fx = JSON.parse(fs.readFileSync(fxPath, "utf8"));
  const res = []; const ck = (name, ok, detail = "") => { res.push({ name, ok, detail }); console.log(`${ok ? "✅" : "❌"} ${name}${detail ? "　" + detail : ""}`); };
  const { items, basePlanSha256 } = v27Items(ROOT, G.sha256);
  ck("V0 fixture schema, 16 derived items, base plan unchanged, recorded at 95dc8e64 from a clean tree",
    fx.schema === SCHEMA && JSON.stringify(fx.itemOrder) === JSON.stringify(items.map((x) => x.id)) && items.length === 16 && fx.basePlanSha256 === basePlanSha256
    && fx.provenance?.gitHead === V27_FROZEN_AT && fx.provenance?.srcDirty === false, `${fx.itemOrder?.length} items, provenance ${fx.provenance?.gitHead?.slice(0, 8)}`);
  ck("V1 fixture internal integrity (perTick length = ticks+1, final = last, perTickSha256)", fx.itemOrder.every((id) => { const r = fx.items[id]; return r && r.perTick.length === r.ticks + 1 && r.final === r.perTick[r.perTick.length - 1] && r.perTickSha256 === G.perTickSha(r.perTick); }));
  const a = fx.items[fx.itemOrder[0]]; const k = Math.floor(a.perTick.length / 2);
  const neg = G.compareRun(a, { ...a, perTick: a.perTick.map((d, i) => (i === k ? (d[0] === "0" ? "1" : "0") + d.slice(1) : d)) });
  ck("NEG comparator detects a flipped tick digest", !neg.identical && neg.firstDifferentTick === k, `flip@${k} → ${neg.firstDifferentTick}`);
  let same = 0; const t0 = Date.now();
  for (const it of items) {
    const now = await G.runItem(it); const c = G.compareRun(fx.items[it.id], now);
    if (c.identical) same++;
    ck(`${it.id} ${it.rulesetId} seed=${it.seed}: per-tick identical to 95dc8e64`, c.identical, c.identical ? `ticks=${now.ticks} ${now.winner} final=${now.final}` : `firstDiff=${c.firstDifferentTick} fields=${c.differentFields.join(",")}`);
  }
  const ok = res.every((r) => r.ok);
  if (arg("json")) fs.writeFileSync(arg("json"), JSON.stringify({ ok, fixture: path.basename(fxPath), checks: res, sameItems: same, wallMs: Date.now() - t0 }, null, 1));
  console.log(`\ntdr v27 golden: ${res.filter((r) => r.ok).length}/${res.length}　RESULT=${ok ? "PASS" : "FAIL"}（${Math.round((Date.now() - t0) / 1000)} 秒）`);
  if (has("json")) console.log(JSON.stringify({ ok, fixture: path.basename(fxPath), sameItems: same, total: items.length, rows: items.map((it) => ({ id: it.id, identical: res.find((r) => r.name.startsWith(it.id + " "))?.ok === true })) }));
  process.exitCode = ok ? 0 : 1;
} else { console.log("usage: --capture --root=<dir> --out=<json> | --check [--fixture=] [--json=]"); process.exit(2); }
