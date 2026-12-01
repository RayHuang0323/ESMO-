// ============================================================================
//  tools/s2ar/perf/perf_all_s2ar.mjs — Sprint 2A Recovery perf orchestrator (copied from tools/v26r/perf/perf_all_v26r.mjs; that file and its evidence stay unchanged): runs a plan's run list sequentially (one Chrome at a time) with
//  perf_browser_v26r.mjs, then writes summary.json: medians per (label, condition), CAND/BASE ratios, and each plan threshold as
//  PASS / FAIL / INFO. It does not build or serve anything (see README.md) and has no judgment beyond the plan's thresholds.
//
//  Usage: node tools/v26r/perf/perf_all_v26r.mjs --plan=<plan.json> --dir=<output dir outside the repo> [--resume] [--stop-after=<n>]
//    --resume       skip runs whose <dir>/<id>.json already exists (their data is reused in the summary)
//    --stop-after=n execute at most n runs in this invocation, then summarize what exists
//  Stops the whole plan (no retry) on: renderer crash / OOM / WebGL context lost, harness failure, or an INVALID run
//  (unless plan.stopOn says otherwise). Exit: 0 done (no FAIL), 1 some threshold FAIL or product failure, 3 stopped/INVALID, 64 bad args.
//
//  Plan schema (V26R.perfPlan.v1) — see plan_example.json:
//    save, saveSha256?, cdpPort, quick?, quality?, requireSameMatchPerSeed?,
//    builds: { BASE: { url, expectRuleset }, CAND: { url, expectRuleset } },
//    conditions: { <name>: { viewport, cpu, heapMb? } },
//    runs: [ { id, label, condition, seed, warmup? } ],               // executed in this order
//    thresholds: [ { metric, conditions: "*" | [names], kind: "judge"|"info", ratio?, add?, candMax? } ]
//      judge: PASS when median(CAND) <= median(BASE) * ratio + add (and every CAND run <= candMax if given); otherwise FAIL.
//      info : always INFO; the ratio is reported only.
//    stopOn?: { invalid: true, harnessFail: true, crash: true }
// ============================================================================
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);
const ROOT = path.resolve(HERE, "../../..");
const PROBE = path.join(HERE, "perf_browser_s2ar.mjs");

const usage = (m) => { console.error(`perf_all_v26r: ${m}`); process.exit(64); };
const A = {};
for (const raw of process.argv.slice(2)) {
  const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(raw);
  if (!m || !["plan", "dir", "resume", "stop-after"].includes(m[1])) usage(`unknown argument ${raw}`);
  if (m[1] in A) usage(`duplicate argument --${m[1]}`);
  if (m[1] === "resume") { if (m[2] !== undefined) usage("--resume takes no value"); A.resume = true; continue; }
  if (!m[2]) usage(`--${m[1]} needs a value`);
  A[m[1]] = m[2];
}
if (!A.plan || !A.dir) usage("--plan and --dir are required");
const STOP_AFTER = A["stop-after"] === undefined ? Infinity : Number(A["stop-after"]);
if (!(STOP_AFTER === Infinity || (Number.isInteger(STOP_AFTER) && STOP_AFTER > 0))) usage("--stop-after must be a positive integer");
const DIR = path.resolve(A.dir);
const rel = path.relative(ROOT, DIR);
if (!rel.startsWith("..") && !path.isAbsolute(rel)) usage(`--dir must be outside the repo (${ROOT})`);
const planRaw = fs.readFileSync(path.resolve(A.plan), "utf8");
const plan = JSON.parse(planRaw);

// ---------------------------------------------------------------- plan validation
const fail = (m) => usage(`plan: ${m}`);
if (plan.schema !== "V26R.perfPlan.v1") fail("schema must be V26R.perfPlan.v1");
const PLAN_KEYS = new Set(["schema", "note", "save", "saveSha256", "cdpPort", "quick", "quality", "requireSameMatchPerSeed", "builds", "conditions", "runs", "thresholds", "stopOn"]);
for (const k of Object.keys(plan)) if (!PLAN_KEYS.has(k)) fail(`unknown key ${k}`);
if (!plan.save || !fs.existsSync(plan.save)) fail("save missing or not found");
const saveSha = createHash("sha256").update(fs.readFileSync(plan.save)).digest("hex");
if (plan.saveSha256 && plan.saveSha256 !== saveSha) fail(`save sha256 ${saveSha} != plan.saveSha256 ${plan.saveSha256}`);
if (!Number.isInteger(plan.cdpPort)) fail("cdpPort must be an integer");
for (const L of ["BASE", "CAND"]) {
  const b = plan.builds?.[L];
  if (!b || typeof b.url !== "string" || !["career.v20", "career.v26", "career.v27"].includes(b.expectRuleset)) fail(`builds.${L} needs url and expectRuleset`);
}
if (!plan.conditions || !Object.keys(plan.conditions).length) fail("conditions missing");
for (const [n, c] of Object.entries(plan.conditions)) {
  for (const k of Object.keys(c)) if (!["viewport", "cpu", "heapMb", "scenario"].includes(k)) fail(`condition ${n}: unknown key ${k}`);
  if (c.scenario !== undefined && !["full", "home20", "prewarm-heap", "immediate"].includes(c.scenario)) fail(`condition ${n}: scenario invalid`);
  if (!["desktop", "mobile"].includes(c.viewport) || !(Number(c.cpu) >= 1)) fail(`condition ${n}: viewport/cpu invalid`);
}
if (!Array.isArray(plan.runs) || !plan.runs.length) fail("runs missing");
const ids = new Set();
for (const r of plan.runs) {
  for (const k of Object.keys(r)) if (!["id", "label", "condition", "seed", "warmup"].includes(k)) fail(`run ${r.id}: unknown key ${k}`);
  if (!/^[\w.-]+$/.test(r.id ?? "") || ids.has(r.id)) fail(`run id missing/duplicate/unsafe: ${r.id}`);
  ids.add(r.id);
  if (!["BASE", "CAND"].includes(r.label) || !plan.conditions[r.condition] || !Number.isInteger(r.seed)) fail(`run ${r.id}: label/condition/seed invalid`);
}
for (const t of plan.thresholds ?? []) {
  for (const k of Object.keys(t)) if (!["metric", "conditions", "kind", "ratio", "add", "candMax", "note"].includes(k)) fail(`threshold ${t.metric}: unknown key ${k}`);
  if (!["judge", "info"].includes(t.kind)) fail(`threshold ${t.metric}: kind must be judge or info`);
  if (t.kind === "judge" && !(Number.isFinite(t.ratio) || Number.isFinite(t.candMax))) fail(`threshold ${t.metric}: judge needs ratio and/or candMax`);
}
const stopOn = { invalid: true, harnessFail: true, crash: true, ...(plan.stopOn ?? {}) };

// ---------------------------------------------------------------- progress (zh-TW)
fs.mkdirSync(DIR, { recursive: true });
const log = (s) => { const l = `[${new Date().toISOString()}] ${s}`; console.log(l); fs.appendFileSync(path.join(DIR, "progress.txt"), l + "\n"); };
const bar = (done, total) => { const n = Math.round((done / total) * 20); return `[${"█".repeat(n)}${"░".repeat(20 - n)}] ${Math.round((done / total) * 100)}%  ${done} / ${total} 次`; };
const fmtMin = (ms) => `${(ms / 60000).toFixed(1)} 分`;
const T0 = Date.now();
const durations = [];
const outOf = (r) => path.join(DIR, `${r.id}.json`);
const readRun = (r) => { try { return JSON.parse(fs.readFileSync(outOf(r), "utf8")); } catch { return null; } };
const condArgs = (c) => [`--viewport=${c.viewport}`, `--cpu=${c.cpu}`, ...(c.heapMb ? [`--heap-mb=${c.heapMb}`] : []), ...(c.scenario ? [`--scenario=${c.scenario}`] : [])];   // scenario: MOBA Foundation Recovery F″

function runOne(r) {
  const b = plan.builds[r.label], c = plan.conditions[r.condition];
  const args = [PROBE, `--label=${r.label}`, `--url=${b.url}`, `--out=${outOf(r)}`, `--seed=${r.seed}`, `--expect-ruleset=${b.expectRuleset}`,
    `--save=${plan.save}`, `--cdp-port=${plan.cdpPort}`, ...condArgs(c), ...(plan.quality ? [`--quality=${plan.quality}`] : []), ...(plan.quick ? ["--quick"] : [])];
  // hard cap above the probe's own soft cap (TOTAL_TIMEOUT_MS there = (quick ? 10 : 20) min × cpu)
  const hardMs = Math.round((plan.quick ? 600_000 : 1_200_000) * Math.max(1, c.cpu)) + 600_000;
  return new Promise((resolve) => {
    const logFd = fs.openSync(path.join(DIR, `${r.id}.log`), "a");
    const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", logFd, logFd], windowsHide: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, hardMs);
    child.on("exit", (code, signal) => { clearTimeout(timer); fs.closeSync(logFd); resolve({ code, signal, timedOut, pid: child.pid }); });
  });
}

// ---------------------------------------------------------------- execution
const total = plan.runs.length;
let executed = 0, stopped = null;
log(`計畫 ${path.basename(A.plan)}：共 ${total} 次，輸出 ${DIR}${A.resume ? "（--resume）" : ""}${plan.quick ? "　⚠ quick 模式（只供冒煙測試）" : ""}`);
for (let i = 0; i < total; i++) {
  const r = plan.runs[i];
  if (fs.existsSync(outOf(r))) {
    if (!A.resume) { stopped = `輸出已存在 ${outOf(r)}（要續跑請加 --resume）`; break; }
    log(`${bar(i + 1, total)}　略過 ${r.id}（已有結果）`);
    continue;
  }
  if (executed >= STOP_AFTER) { stopped = `已達 --stop-after=${STOP_AFTER}`; break; }
  const c = plan.conditions[r.condition];
  log(`${bar(i, total)}　開始 ${r.id}：${r.label}／${r.condition}（${c.viewport}、CPU ×${c.cpu}${c.heapMb ? `、heap ${c.heapMb} MB` : ""}）seed ${r.seed}${r.warmup ? "（暖機，不計入）" : ""}`);
  const t = Date.now();
  const x = await runOne(r);
  const d = Date.now() - t; durations.push(d); executed++;
  const ev = readRun(r);
  const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
  const left = plan.runs.slice(i + 1).filter((q) => !fs.existsSync(outOf(q))).length;
  const remainCap = Math.min(left, STOP_AFTER - executed);
  log(`${bar(i + 1, total)}　完成 ${r.id}：exit=${x.code}${x.timedOut ? "（逾時被終止）" : ""}　verdict=${ev?.result?.verdict ?? "無輸出"}　有效=${ev?.validity?.valid ?? "?"}　規則集=${ev?.rulesetSeen?.fromSave?.rulesetId ?? "?"}　本次 ${fmtMin(d)}`);
  log(`　　已花 ${fmtMin(Date.now() - T0)}，平均 ${fmtMin(avg)}／次，預估剩 ${fmtMin(avg * remainCap)}（${remainCap} 次）`);
  if (ev && !ev.validity?.valid) log(`　　⚠ 無效原因：${(ev.validity?.reasons ?? []).join("；")}`);
  const crash = ev?.crash || ev?.glContextLost || (ev?.gpuMemorySignals?.length ?? 0) > 0;
  if (!ev) { stopped = `${r.id} 沒有產生輸出（exit=${x.code}）`; break; }
  if (stopOn.crash && crash) { stopped = `${r.id} 發生 renderer crash／OOM／WebGL context lost，停止且不重跑`; break; }
  if (stopOn.harnessFail && ev.result?.verdict === "HARNESS_FAIL") { stopped = `${r.id} HARNESS_FAIL：${ev.result.failurePhase}`; break; }
  if (stopOn.invalid && !ev.validity?.valid) { stopped = `${r.id} INVALID`; break; }
}
if (stopped) log(`停止：${stopped}`);

// ---------------------------------------------------------------- summary
const med = (a) => { const s = a.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const all = plan.runs.map((r) => ({ r, ev: readRun(r) })).filter((x) => x.ev);
const measured = all.filter((x) => !x.r.warmup);
const metricNames = [...new Set(measured.flatMap((x) => Object.keys(x.ev.metrics ?? {})))];
const groups = {};
for (const cond of Object.keys(plan.conditions)) {
  groups[cond] = {};
  for (const L of ["BASE", "CAND"]) {
    const rs = measured.filter((x) => x.r.condition === cond && x.r.label === L);
    groups[cond][L] = { n: rs.length, validN: rs.filter((x) => x.ev.validity?.valid).length, medians: Object.fromEntries(metricNames.map((m) => [m, med(rs.map((x) => x.ev.metrics?.[m]))])), runs: rs.map((x) => x.r.id) };
  }
  groups[cond].ratioCandOverBase = Object.fromEntries(metricNames.map((m) => { const b = groups[cond].BASE.medians[m], c = groups[cond].CAND.medians[m]; return [m, b != null && c != null && b !== 0 ? +(c / b).toFixed(3) : null]; }));
}
const thresholds = [];
for (const t of plan.thresholds ?? []) {
  const conds = t.conditions === "*" || t.conditions == null ? Object.keys(plan.conditions) : t.conditions;
  for (const cond of conds) {
    const g = groups[cond]; if (!g) { thresholds.push({ metric: t.metric, condition: cond, status: "FAIL", why: "unknown condition" }); continue; }
    const b = g.BASE.medians[t.metric] ?? null, c = g.CAND.medians[t.metric] ?? null;
    const candRuns = measured.filter((x) => x.r.condition === cond && x.r.label === "CAND").map((x) => x.ev.metrics?.[t.metric] ?? null);
    const baseRuns = measured.filter((x) => x.r.condition === cond && x.r.label === "BASE").map((x) => x.ev.metrics?.[t.metric] ?? null);
    const ratio = b != null && c != null && b !== 0 ? +(c / b).toFixed(3) : null;
    let status = "INFO", why = null;
    if (t.kind === "judge") {
      const okRatio = !Number.isFinite(t.ratio) || (b != null && c != null && c <= b * t.ratio + (t.add ?? 0));
      const okCap = !Number.isFinite(t.candMax) || (candRuns.length > 0 && candRuns.every((v) => v != null && v <= t.candMax));
      status = b == null && Number.isFinite(t.ratio) || c == null ? "FAIL" : okRatio && okCap ? "PASS" : "FAIL";
      if (b == null || c == null) why = "missing data";
      else if (!okRatio) why = `CAND ${c} > BASE ${b} × ${t.ratio} + ${t.add ?? 0}`;
      else if (!okCap) why = `some CAND run > ${t.candMax}`;
    }
    thresholds.push({ metric: t.metric, condition: cond, kind: t.kind, status, base: b, cand: c, ratio, rule: { ratio: t.ratio ?? null, add: t.add ?? 0, candMax: t.candMax ?? null }, why, baseRuns, candRuns });
  }
}
// validity
const invalidRuns = all.filter((x) => !x.ev.validity?.valid).map((x) => ({ id: x.r.id, reasons: x.ev.validity?.reasons ?? ["no validity"] }));
const browsers = [...new Set(all.map((x) => x.ev.browser?.product ?? null))];
const heads = [...new Set(all.map((x) => x.ev.repo?.head ?? null))];
const identity = {};
for (const x of measured) { const k = `${x.r.label}|${x.r.seed}|${x.r.condition}`; (identity[k] ??= new Set()).add(JSON.stringify(x.ev.identity ?? null)); }
const sameMatch = Object.fromEntries(Object.entries(identity).map(([k, s]) => [k, s.size === 1]));
const validityProblems = [];
if (invalidRuns.length) validityProblems.push(`${invalidRuns.length} invalid run(s)`);
if (browsers.length > 1) validityProblems.push(`browser versions differ: ${browsers.join(", ")}`);
if (plan.requireSameMatchPerSeed && Object.values(sameMatch).some((v) => !v)) validityProblems.push("same (label, seed, condition) did not replay the same match");
const productProblems = measured.filter((x) => x.ev.result?.verdict === "PRODUCT_FAIL" || (x.ev.metrics?.pageErrors ?? 0) > 0 || (x.ev.metrics?.consoleErrors ?? 0) > 0).map((x) => x.r.id);
const summary = {
  schema: "V26R.perfSummary.v1", generatedAt: new Date().toISOString(), plan: path.resolve(A.plan).replace(/\\/g, "/"), planSha256: createHash("sha256").update(planRaw).digest("hex"),
  orchestratorSha256: createHash("sha256").update(fs.readFileSync(SELF)).digest("hex"), quick: !!plan.quick, saveSha256: saveSha,
  complete: all.length === total, runsWithOutput: all.length, total, stopped, browsers, repoHeads: heads,
  validity: { valid: validityProblems.length === 0, problems: validityProblems, invalidRuns, sameMatch },
  productProblems, groups, thresholds,
  thresholdTally: { PASS: thresholds.filter((t) => t.status === "PASS").length, FAIL: thresholds.filter((t) => t.status === "FAIL").length, INFO: thresholds.filter((t) => t.status === "INFO").length },
  runs: all.map((x) => ({ id: x.r.id, label: x.r.label, condition: x.r.condition, seed: x.r.seed, warmup: !!x.r.warmup, verdict: x.ev.result?.verdict, valid: x.ev.validity?.valid, rulesetSeen: x.ev.rulesetSeen?.fromSave?.rulesetId ?? null, elapsedMs: x.ev.elapsedMs, metrics: x.ev.metrics })),
};
fs.writeFileSync(path.join(DIR, "summary.json"), JSON.stringify(summary, null, 1));
for (const t of thresholds) log(`${t.status.padEnd(4)} ${t.metric} @${t.condition}：BASE ${t.base ?? "—"}　CAND ${t.cand ?? "—"}　比值 ${t.ratio ?? "—"}${t.why ? `　（${t.why}）` : ""}`);
log(`摘要：有輸出 ${all.length}/${total}　有效=${summary.validity.valid}${validityProblems.length ? `（${validityProblems.join("；")}）` : ""}　門檻 PASS ${summary.thresholdTally.PASS}／FAIL ${summary.thresholdTally.FAIL}／INFO ${summary.thresholdTally.INFO}　總耗時 ${fmtMin(Date.now() - T0)}`);
process.exitCode = stopped || !summary.validity.valid ? 3 : summary.thresholdTally.FAIL || productProblems.length ? 1 : 0;
