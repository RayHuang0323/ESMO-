#!/usr/bin/env node
// ============================================================================
//  tools/rv2/judge_td85_amended.mjs — TD-85 overall verdict under amendment 07-A1 (2026-12-06, Owner: plan B + A tool fixes).
//  Reads the 9 result.json of one run folder (batch-<engine>, ui-<engine>-<hero>; written by browser_check_revive_events.mjs).
//    J1 all 9 runs RESULT=PASS (no FAIL, no HARNESS_FAIL)
//    J2 coverage, live HUD: across the 6 UI runs ≥ 1 LONG death verified (dead shown, then alive + mark) and ≥ 1 INSTANT revive verified
//       (mark + toast, no dead frame required)
//    J3 coverage, Replay: the same for the Replay (U5)
//    J4 every UI run used rv2-probe.v2 samples (hts present) — i.e. the amended harness actually ran
//   node tools/rv2/judge_td85_amended.mjs --dir=<run folder outside the repo>
//  Exit 0 = PASS, 1 = FAIL, 2 = missing input.
// ============================================================================
import fs from "node:fs";
import path from "node:path";

const DIR = process.argv.find((x) => x.startsWith("--dir="))?.slice(6);
if (!DIR) { console.error("usage: --dir=<run folder>"); process.exit(2); }
const RUNS = ["batch-chrome", "batch-firefox", "batch-webkit",
  ...["chrome", "firefox", "webkit"].flatMap((e) => ["shengguang", "shiguang"].map((h) => `ui-${e}-${h}`))];
const res = {};
for (const r of RUNS) {
  const f = path.join(DIR, r, "result.json");
  if (!fs.existsSync(f)) { console.error(`missing ${f}`); process.exit(2); }
  res[r] = JSON.parse(fs.readFileSync(f, "utf8"));
}
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + String(info).slice(0, 700) : ""}`); };
ck("J1 9 支全部 RESULT=PASS", RUNS.every((r) => res[r].result === "PASS"), JSON.stringify(Object.fromEntries(RUNS.map((r) => [r, `${res[r].result} ${res[r].pass}/${res[r].of}`]))));
const ui = RUNS.filter((r) => r.startsWith("ui-"));
const u3 = ui.flatMap((r) => (res[r].evidence?.u3 ?? []).map((x) => ({ run: r, ...x })));
const u5 = ui.flatMap((r) => (res[r].evidence?.u5 ?? []).map((x) => ({ run: r, ...x })));
const cov = (list) => ({ long: list.filter((x) => x.kind === "long" && x.ok).length, instant: list.filter((x) => x.kind === "instant" && x.ok).length, total: list.length });
const c3 = cov(u3), c5 = cov(u5);
ck("J2 即時 HUD 涵蓋：6 支合計至少 1 次長陣亡（陣亡→存活＋提示）與 1 次瞬間復活（提示）通過", c3.long >= 1 && c3.instant >= 1, JSON.stringify(c3));
ck("J3 Replay 涵蓋：6 支合計至少 1 次長陣亡（陣亡幀→存活＋提示）與 1 次瞬間復活（提示）通過", c5.long >= 1 && c5.instant >= 1, JSON.stringify(c5));
ck("J4 6 支 UI 都是修正後的工具（rv2-probe.v2 取樣帶 HUD 時刻）", ui.every((r) => (res[r].evidence?.u3 ?? []).length > 0 && res[r].evidence.u3.every((x) => Number.isFinite(x.afterSamples))),
  JSON.stringify(ui.map((r) => [r, (res[r].evidence?.u3 ?? []).length])));
const pass = results.filter(Boolean).length;
console.log(`judge_td85_amended: ${pass}/${results.length} RESULT=${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
