#!/usr/bin/env node
// ============================================================================
//  tools/rv2/rv2_k4sg_judge.mjs — Hero Revive v2 Final Release (2026-12-06): the ONE independent formal K4 re-measurement of shengguang
//  (聖光) approved by the Owner. Contract: review/product-release-hero-lifecycle/07_Final_Release_事前登記.md.
//
//  Exactly one data set is accepted: plan revive2, arms B (balanceTool.v30) / D (balanceTool.v20), cells shengguang:{blue,red}:{STANDARD,
//  SWAPPED}, seeds 941001 + 2i for i < 656 ⇒ 656 × 4 × 2 = 5,248 rows, every one present exactly once, paired, 0 errors. Rows from any other
//  seed, cell, plan or ruleset are refused (no pooling with the earlier formal run; no extra sampling).
//  Statistics = tools/rv2/rv2_judge.mjs → tools/mfr/mfr_judge.mjs, unchanged (seed-cluster bootstrap B = 10,000, LCG seed 20261205,
//  percentile 95% CI, paired by seed, ±8pp band).
//
//  Verdict (pre-registered):
//   PASS  ⇔ K4-shengguang = NI (the 95% CI of blue effect − red effect lies inside [−0.08, +0.08])
//           AND the safety invariants on these rows are all 0: K1-D, K2, V1 (residual negative status at the revive), V2 (cooldown reset)
//           AND the data set is complete (5,248 rows, all paired)
//   FAIL  ⇔ anything else. FAIL ⇒ stop the release (no re-run, no extra seeds, no re-judging).
//  Reported, not judged: K1-shengguang, K5-shengguang-blue/red, V3 (clear share).
//    node tools/rv2/rv2_k4sg_judge.mjs --file=<jsonl> [--json=<out>] [--md=<out>]
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { judgeRv2 } from "./rv2_judge.mjs";

export const K4SG = Object.freeze({
  version: "rv2-k4sg-judge.v1", from: 941001, count: 656, arms: ["B", "D"],
  cells: ["shengguang:blue:STANDARD", "shengguang:red:STANDARD", "shengguang:blue:SWAPPED", "shengguang:red:SWAPPED"],
  rulesets: { B: "balanceTool.v30", D: "balanceTool.v20" }, band: 0.08,
});
export const K4SG_ROWS = K4SG.count * K4SG.cells.length * K4SG.arms.length;   // 5,248

export function judgeK4sg(rows, { B = 10000 } = {}) {
  const seeds = new Set(Array.from({ length: K4SG.count }, (_, i) => K4SG.from + 2 * i));
  const refused = rows.filter((r) => r.plan !== "revive2" || !seeds.has(r.seed) || !K4SG.cells.includes(r.cell) || !K4SG.arms.includes(r.arm) || r.rulesetId !== K4SG.rulesets[r.arm]);
  if (refused.length) throw new Error(`rv2_k4sg_judge: ${refused.length} rows outside the registered data set — refused (e.g. ${refused[0].key})`);
  const keys = new Map(); for (const r of rows) keys.set(r.key, (keys.get(r.key) ?? 0) + 1);
  const dup = [...keys.values()].filter((n) => n > 1).length;
  const complete = rows.length === K4SG_ROWS && dup === 0 && keys.size === K4SG_ROWS;
  const res = judgeRv2(rows, { B });
  const g = (id) => res.gates.find((x) => x.id === id) ?? null;
  const k4 = g("K4-shengguang"), inv = ["K1-D", "K2"].map(g), v1 = g("V1"), v2 = g("V2");
  const zero = (x) => x != null && Number(x.point) === 0;
  const k4ni = !!k4 && Number.isFinite(k4.lo) && Number.isFinite(k4.hi) && k4.lo >= -K4SG.band && k4.hi <= K4SG.band;
  const verdict = complete && k4ni && inv.every(zero) && zero(v1) && zero(v2) ? "PASS" : "FAIL";
  return { version: K4SG.version, verdict, complete, rows: rows.length, expected: K4SG_ROWS, duplicates: dup,
    k4: k4 && { id: k4.id, n: k4.n, point: k4.point, lo: k4.lo, hi: k4.hi, judgeVerdict: k4.verdict, ni: k4ni },
    invariants: { "K1-D": inv[0]?.point ?? null, K2: inv[1]?.point ?? null, V1: v1?.point ?? null, V2: v2?.point ?? null },
    report: Object.fromEntries(["K1-shengguang", "K5-shengguang-blue", "K5-shengguang-red", "V3"].map((id) => [id, g(id) && { point: g(id).point, lo: g(id).lo, hi: g(id).hi }])),
    raw: res };
}

const arg = (k, d = null) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = arg("file"); if (!file) { console.error("usage: --file=<jsonl> [--json=] [--md=]"); process.exit(2); }
  const rows = fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  const r = judgeK4sg(rows);
  const f = (x) => (Number.isFinite(x) ? (x >= 0 ? "+" : "") + x.toFixed(3) : String(x));
  const lines = [
    `# 聖光 K4 獨立補量判定（${r.version}）`, "",
    `- 資料：${r.rows}／${r.expected} 列，重複 ${r.duplicates}，完整＝${r.complete}`,
    `- **K4-shengguang**（藍方效果 − 紅方效果）：${f(r.k4?.point)} [${f(r.k4?.lo)}, ${f(r.k4?.hi)}]，n＝${r.k4?.n} seeds，±${K4SG.band} 內＝${r.k4?.ni}（判定工具原始標記 ${r.k4?.judgeVerdict}）`,
    `- 安全不變量：K1-D ${r.invariants["K1-D"]}、K2 ${r.invariants.K2}、V1 ${r.invariants.V1}、V2 ${r.invariants.V2}`,
    `- 只報告：${Object.entries(r.report).map(([k, v]) => `${k} ${f(v?.point)} [${f(v?.lo)}, ${f(v?.hi)}]`).join("；")}`,
    "", `**判定：${r.verdict}**`,
  ];
  console.log(lines.join("\n"));
  if (arg("json")) fs.writeFileSync(arg("json"), JSON.stringify(r, null, 1));
  if (arg("md")) fs.writeFileSync(arg("md"), lines.join("\n") + "\n");
  console.log(`RESULT=${r.verdict}`);
  process.exit(r.verdict === "PASS" ? 0 : 1);
}
