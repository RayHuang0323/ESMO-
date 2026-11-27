// ============================================================================
//  tools/s2ar/golden_hist.mjs — Sprint 2A Recovery: extra per-tick Golden for the HISTORICAL rulesets (contract 02_事前契約.md §2.2).
//
//  Why: before any v27 / shared-code change, v22–v24 were only covered by check_c1_legacy_golden (3 cases) and v20 by match_golden_v20.
//  This records the v26r 18-item plan's seeds/configs re-targeted to career.v20, career.v24 and balanceTool.v24 (24 items) and replays them.
//  The comparison is per-tick state digests + ticks/winner/endT/final/setupHash/rulesetId/mathKernel (v26r_golden.compareRun). It does NOT
//  depend on the CURRENT simulation-version fingerprint, so the same fixture stays checkable after moba-sim.v27 exists.
//
//  usage:
//    node tools/s2ar/golden_hist.mjs --capture --out=<repo-outside json>            (records; refuses if src is dirty unless --allow-dirty)
//    node tools/s2ar/golden_hist.mjs --check [--fixture=tools/fixtures/s2ar_hist_golden_<sha8>.json] [--json=<out>]
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runItem, compareRun, perTickSha, sha256 } from "../v26r/v26r_golden.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SCHEMA = "esmo.s2ar-hist-golden.v1";
const BASE_PLAN = "review/moba-v26-readiness/plans/v26r_golden_plan.json";
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = (k) => process.argv.includes(`--${k}`);
const git = (...a) => { try { return execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim(); } catch { return null; } };

/** The 24 items: GT1–8 → balanceTool.v24; GL1–8 → career.v20 and career.v24. Same seeds / configs / templates / caps as the v26r plan. */
export function histItems() {
  const plan = JSON.parse(fs.readFileSync(path.join(ROOT, BASE_PLAN), "utf8"));
  const out = [];
  for (const it of plan.items) {
    if (/^GT\d$/.test(it.id)) out.push({ ...it, id: `H24${it.id}`, rulesetId: "balanceTool.v24" });
    if (/^GL\d$/.test(it.id)) for (const rs of ["career.v20", "career.v24"]) out.push({ ...it, id: `H${rs.slice(-2)}${it.id}`, rulesetId: rs });
  }
  return { items: out, basePlanSha256: sha256(fs.readFileSync(path.join(ROOT, BASE_PLAN))) };
}
const EXPECT = { "balanceTool.v24": { kernel: "native", sim: "moba-sim.v24" }, "career.v20": { kernel: "native", sim: "moba-sim.v20" }, "career.v24": { kernel: "native", sim: "moba-sim.v24" } };

if (has("capture")) {
  const OUT = arg("out"); if (!OUT) { console.log("--out=<json> required"); process.exit(2); }
  const srcDirty = (git("status", "--porcelain", "--", "src") ?? "x").length > 0;
  if (srcDirty && !has("allow-dirty")) { console.log("refusing: src is dirty"); process.exit(2); }
  const { items, basePlanSha256 } = histItems(); const recs = {}; const t0 = Date.now();
  for (const it of items) {
    const r = await runItem(it);
    const want = EXPECT[it.rulesetId];
    if (r.rulesetId !== it.rulesetId || r.mathKernel !== want.kernel || r.simVersion !== want.sim) { console.log(`❌ ${it.id}: resolved ${r.rulesetId}/${r.mathKernel}/${r.simVersion}`); process.exit(1); }
    recs[it.id] = r; console.log(`✓ ${it.id} ${r.rulesetId} ${r.mathKernel} seed=${r.seed} ticks=${r.ticks} ${r.winner} final=${r.final} ${r.ms}ms`);
  }
  const fx = { schema: SCHEMA, basePlan: BASE_PLAN, basePlanSha256, itemOrder: items.map((x) => x.id), items: recs,
    provenance: { gitHead: git("rev-parse", "HEAD"), gitTree: git("rev-parse", "HEAD^{tree}"), srcDirty, node: process.version, recordedAt: new Date().toISOString(), wallMs: Date.now() - t0 } };
  fs.writeFileSync(OUT, JSON.stringify(fx));
  console.log(`golden_hist capture: ${items.length} items → ${OUT}`);
} else if (has("check")) {
  const dir = path.join(ROOT, "tools/fixtures");
  let fxPath = arg("fixture");
  if (!fxPath) { const f = fs.readdirSync(dir).filter((x) => /^s2ar_hist_golden_[0-9a-f]{8}\.json$/.test(x)); if (f.length !== 1) { console.log(`need exactly one s2ar_hist_golden_<sha8>.json, found ${f.length}`); process.exit(2); } fxPath = path.join(dir, f[0]); }
  const fx = JSON.parse(fs.readFileSync(path.resolve(fxPath), "utf8"));
  const res = []; const ck = (name, ok, detail = "") => { res.push({ name, ok, detail }); console.log(`${ok ? "✅" : "❌"} ${name}${detail ? "　" + detail : ""}`); };
  const { items, basePlanSha256 } = histItems();
  ck("H0 fixture schema, item list = 24 derived items, base plan unchanged", fx.schema === SCHEMA && JSON.stringify(fx.itemOrder) === JSON.stringify(items.map((x) => x.id)) && fx.basePlanSha256 === basePlanSha256,
    `${fx.itemOrder?.length} items, provenance ${fx.provenance?.gitHead?.slice(0, 8)} srcDirty=${fx.provenance?.srcDirty}`);
  ck("H1 fixture internal integrity (perTick length = ticks+1, final = last, perTickSha256)", fx.itemOrder.every((id) => { const r = fx.items[id]; return r && r.perTick.length === r.ticks + 1 && r.final === r.perTick[r.perTick.length - 1] && r.perTickSha256 === perTickSha(r.perTick); }));
  // NEG: the comparator must catch a flipped digest, a flipped winner and a missing tick
  const a = fx.items[fx.itemOrder[0]]; const k = Math.floor(a.perTick.length / 2);
  const flipped = { ...a, perTick: a.perTick.map((d, i) => (i === k ? (d[0] === "0" ? "1" : "0") + d.slice(1) : d)) };
  const neg1 = compareRun(a, flipped), neg2 = compareRun(a, { ...a, winner: a.winner === "blue" ? "red" : "blue" }), neg3 = compareRun(a, { ...a, perTick: a.perTick.slice(0, -1), ticks: a.ticks - 1 });
  ck("NEG comparator detects a flipped tick digest / winner / truncation", !neg1.identical && neg1.firstDifferentTick === k && !neg2.identical && !neg3.identical, `flip@${k} → reported ${neg1.firstDifferentTick}`);
  let same = 0; const t0 = Date.now();
  for (const it of items) {
    const now = await runItem(it); const c = compareRun(fx.items[it.id], now);
    if (c.identical) same++;
    ck(`${it.id} ${it.rulesetId} seed=${it.seed}: per-tick identical to the recording`, c.identical, c.identical ? `ticks=${now.ticks} ${now.winner} final=${now.final}` : `firstDiff=${c.firstDifferentTick} fields=${c.differentFields.join(",")}`);
  }
  const ok = res.every((r) => r.ok);
  if (arg("json")) fs.writeFileSync(arg("json"), JSON.stringify({ ok, fixture: path.basename(fxPath), checks: res, sameItems: same, wallMs: Date.now() - t0 }, null, 1));
  console.log(`\ns2ar hist golden: ${res.filter((r) => r.ok).length}/${res.length}　RESULT=${ok ? "PASS" : "FAIL"}（${Math.round((Date.now() - t0) / 1000)} 秒）`);
  process.exitCode = ok ? 0 : 1;
} else { console.log("usage: --capture --out=<json> | --check [--fixture=] [--json=]"); process.exit(2); }
