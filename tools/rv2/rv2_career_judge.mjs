#!/usr/bin/env node
// ============================================================================
//  tools/rv2/rv2_career_judge.mjs — Hero Revive v2 Final Release (2026-12-06), TD-85 item: revive cast rate on the REAL Career inputs.
//  Contract: review/product-release-hero-lifecycle/07_Final_Release_事前登記.md §4.
//
//  Rows: tools/mfr/mfr_measure.mjs --plan=rcareer2 (B = career.v30, D = career.v20; real Career inputs at tier mid, the revive hero in
//  <side>'s seat 5; blue = the player team, red = the AI team). Exactly the registered data set: seeds 961001 + 2i (i < 60), cells
//  shengguang:{blue,red}, shiguang:{blue,red}, arms B/D ⇒ 480 rows, complete and paired.
//  Statistics = tools/mfr/mfr_judge.mjs unchanged (rows read as plan "revive"; seed-cluster bootstrap B = 10,000).
//  Verdict (pre-registered): PASS ⇔ K1-shengguang and K1-shiguang PASS (casts per match: point ≥ 0.25 and 95% lower bound > 0.10)
//                                 AND K1-D = K2 = V1 = V2 = 0 AND the data set is complete.
//  Reported only: casts per match per side, K4/K5 (Career sides are not symmetric: blue is always the player), V3 and the K3 fractions.
//    node tools/rv2/rv2_career_judge.mjs --file=<jsonl> [--json=<out>] [--md=<out>]
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { judge, HEROES } from "../mfr/mfr_judge.mjs";

export const RC2 = Object.freeze({ version: "rv2-career-judge.v1", from: 961001, count: 60, arms: ["B", "D"],
  cells: ["shengguang:blue", "shengguang:red", "shiguang:blue", "shiguang:red"], rulesets: { B: "career.v30", D: "career.v20" } });
export const RC2_ROWS = RC2.count * RC2.cells.length * RC2.arms.length;   // 480
const sum = (a) => a.reduce((x, y) => x + y, 0);

export function judgeCareer(rows, { B = 10000 } = {}) {
  const seeds = new Set(Array.from({ length: RC2.count }, (_, i) => RC2.from + 2 * i));
  const refused = rows.filter((r) => r.plan !== "rcareer2" || !seeds.has(r.seed) || !RC2.cells.includes(r.cell) || !RC2.arms.includes(r.arm) || r.rulesetId !== RC2.rulesets[r.arm]);
  if (refused.length) throw new Error(`rv2_career_judge: ${refused.length} rows outside the registered data set — refused (e.g. ${refused[0].key})`);
  const keys = new Set(rows.map((r) => r.key));
  const complete = rows.length === RC2_ROWS && keys.size === RC2_ROWS;
  const as = rows.map((r) => ({ ...r, plan: "revive" }));
  const res = judge(as, { B, reportOnly: HEROES.flatMap((h) => [`K4-${h}`, `K5-${h}-blue`, `K5-${h}-red`]) });
  const g = (id) => res.gates.find((x) => x.id === id) ?? null;
  const castsB = as.filter((r) => r.arm === "B").flatMap((r) => r.revive?.casts ?? []);
  const V1 = sum(castsB.map((c) => ((c.negStatus?.length ?? 0) > 0 ? 1 : 0))), V2 = sum(castsB.map((c) => (c.cdReset > 0 && c.cdAfter === 0 ? 1 : 0)));
  const V3 = castsB.length ? castsB.filter((c) => (c.negBefore?.length ?? 0) > 0).length / castsB.length : null;
  const k1 = HEROES.map((h) => g(`K1-${h}`));
  const verdict = complete && k1.every((x) => x?.verdict === "PASS") && ["K1-D", "K2"].every((id) => g(id)?.point === 0) && V1 === 0 && V2 === 0 ? "PASS" : "FAIL";
  const perSide = {};
  for (const h of HEROES) for (const side of ["blue", "red"]) for (const arm of RC2.arms) {
    const rs = as.filter((r) => r.arm === arm && r.cell === `${h}:${side}`);
    perSide[`${h}:${side}:${arm}`] = { n: rs.length, castsPerMatch: rs.length ? Math.round((sum(rs.map((r) => r.revive?.casts?.length ?? 0)) / rs.length) * 1000) / 1000 : null,
      heroTeamWin: rs.length ? Math.round((rs.filter((r) => r.winner === side).length / rs.length) * 1000) / 1000 : null };
  }
  return { version: RC2.version, verdict, complete, rows: rows.length, expected: RC2_ROWS,
    gates: res.gates.filter((x) => ["K1-D", "K2", ...HEROES.flatMap((h) => [`K1-${h}`, `K4-${h}`, `K5-${h}-blue`, `K5-${h}-red`])].includes(x.id))
      .map((x) => ({ id: x.id, point: x.point, lo: x.lo, hi: x.hi, n: x.n, verdict: x.verdict })),
    V1, V2, V3, casts: castsB.length, perSide, k3: res.k3 };
}

const arg = (k, d = null) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = arg("file"); if (!file) { console.error("usage: --file=<jsonl> [--json=] [--md=]"); process.exit(2); }
  const rows = fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  const r = judgeCareer(rows);
  const f = (x) => (Number.isFinite(x) ? x.toFixed(3) : String(x));
  const lines = [`# Career 真實輸入的復活施放率（${r.version}）`, "", `- 資料：${r.rows}／${r.expected} 列，完整＝${r.complete}；B 臂復活 ${r.casts} 次`,
    ...r.gates.map((x) => `- ${x.id}：${f(x.point)}${x.lo != null ? ` [${f(x.lo)}, ${f(x.hi)}]` : ""}（${x.verdict}）`),
    `- V1 ${r.V1}、V2 ${r.V2}、V3（被清掉狀態的比例，只報告）${f(r.V3)}`, `- 各邊（只報告）：${JSON.stringify(r.perSide)}`, "", `**判定：${r.verdict}**`];
  console.log(lines.join("\n"));
  if (arg("json")) fs.writeFileSync(arg("json"), JSON.stringify(r, null, 1));
  if (arg("md")) fs.writeFileSync(arg("md"), lines.join("\n") + "\n");
  console.log(`RESULT=${r.verdict}`);
  process.exit(r.verdict === "PASS" ? 0 : 1);
}
