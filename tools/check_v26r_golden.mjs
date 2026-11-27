#!/usr/bin/env node
// ============================================================================
//  tools/check_v26r_golden.mjs — moba-sim.v26（det.v2）旗標開啟的逐 tick Golden 守門（v26 Readiness，2026-11-26）
//
//  fixture 由 tools/v26r/v26r_golden.mjs --capture 依登記計畫錄製；本 gate 用「同一份」harness（import runItem／compareRun）在本行程重跑
//  fixture 裡的每一項，比對 EVERY tick 的整場引擎 digest（tools/c1/c1_state_digest.js，不排除任何欄位）＋ticks／winner／endT／final／setupHash。
//
//   F1 fixture 存在、schema 正確、內部一致（perTick 長度＝ticks+1、final＝最後一格、perTickSha256 相符）          — 不成立 ⇒ BLOCKED
//   F2 fixture 的 v26 語意指紋＝登記的 v26 值＝在 v26 凍結點（dcb54cd7）由 git 物件重算的值（與目前版本無關；Sprint 2A Recovery 契約 §2.1）
//      — 不成立 ⇒ BLOCKED（v26 semantics changed: re-register）。v26 目前程式是否仍是 v26 的行為，由下面的逐 tick 重跑與 mobaVersionedScope B7 判定。
//   I<id> 每一項：計畫規則（rulesetId／mathKernel／simVersion）在錄製與重跑都成立，且每個 tick 與錄製相同
//   NEG 負向自我檢查：在記憶體裡把一格錄製 digest 改掉（另外改 winner、少一格），比對器必須報 FAIL 且指出那一格 ⇒ gate 不會空轉變綠
//   F3（只在 fixture 位於 tools/fixtures/ 時計入）正式 fixture：src 乾淨、沒用 --allow-dirty、不是 --only 的部分錄製
//  另可 --crosscheck-node-dir=<dir>：與四引擎 runner 的 Node raw（<dir>/<id>.json）比對重疊項目的 final digest（僅資訊，不影響結果）。
//
//  用法：node tools/check_v26r_golden.mjs [--fixture=tools/fixtures/v26r_golden_<sha8>.json] [--json=<out json>] [--crosscheck-node-dir=<dir>]
//  exit：0 PASS｜1 FAIL｜2 BLOCKED（fixture 不存在／壞掉，或語意指紋不符）
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { ROOT, V26R_SCHEMA, V26R_SIM_VERSION, loadHarness, runItem, compareRun, expectationProblems, fixtureIntegrityProblems, frozenV26Fingerprint, harnessHashes } from "./v26r/v26r_golden.mjs";

const args = process.argv.slice(2);
const val = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
const t0 = Date.now();
const rows = [];   // [name, pass, info]
const ck = (name, pass, info = "") => { rows.push([name, !!pass, info]); console.log(`${pass ? "✅" : "❌"} ${name}${info ? "　" + (typeof info === "string" ? info : JSON.stringify(info)) : ""}`); return !!pass; };
const note = (s) => console.log(`ℹ ${s}`);
const result = { ok: false, status: null, fixture: null, items: [], negative: null, crosscheck: null };
function finish(status) {
  const passN = rows.filter((r) => r[1]).length;
  result.status = status; result.ok = status === "PASS";
  result.checks = rows.map(([name, pass, info]) => ({ name, pass, info }));
  //  mobaVersionedScope B6（祖先 Golden）讀的形狀：rows[{id, identical, firstDifferentTick}]。
  result.rows = result.items.map((x) => ({ id: x.id, identical: x.identical, firstDifferentTick: x.firstDifferentTick }));
  const jsonOut = val("json");
  if (jsonOut) fs.writeFileSync(path.resolve(jsonOut), JSON.stringify(result, null, 1));
  console.log(`\nv26r golden：${passN}/${rows.length}　RESULT=${status}（${Math.round((Date.now() - t0) / 1000)} 秒）`);
  //  裸 --json：結果 JSON 印在**最後一行**（mobaVersionedScope 的祖先 Golden 只解析最後一行）。
  if (!jsonOut && args.includes("--json")) console.log(JSON.stringify(result));
  process.exit(status === "PASS" ? 0 : status === "FAIL" ? 1 : 2);
}

// ── F1 fixture ───────────────────────────────────────────────────────────────
let fxPath = val("fixture");
if (!fxPath) {
  const dir = path.join(ROOT, "tools/fixtures");
  const found = fs.readdirSync(dir).filter((f) => /^v26r_golden_[0-9a-f]{8}\.json$/.test(f));
  if (found.length !== 1) { ck(`F1 找到唯一的 v26r Golden fixture（tools/fixtures/v26r_golden_<sha8>.json）`, false, found.length ? `有 ${found.length} 份，請用 --fixture= 指定：${found.join(",")}` : "fixture 不存在"); finish("BLOCKED"); }
  fxPath = path.join(dir, found[0]);
}
fxPath = path.resolve(fxPath); result.fixture = fxPath;
if (!fs.existsSync(fxPath)) { ck("F1 fixture 存在", false, `fixture 不存在：${fxPath}`); finish("BLOCKED"); }
let fx;
try { fx = JSON.parse(fs.readFileSync(fxPath, "utf8")); } catch (e) { ck("F1 fixture 可讀", false, String(e.message ?? e)); finish("BLOCKED"); }
const integ = fixtureIntegrityProblems(fx);
const totalTicks = (fx.itemOrder ?? []).reduce((s, id) => s + (fx.items?.[id]?.perTick?.length ?? 0), 0);
if (!ck(`F1 fixture 結構與內部一致（${V26R_SCHEMA}，${fx.itemOrder?.length ?? 0} 項、${totalTicks.toLocaleString("en-US")} 個 tick digest、不排除欄位）`,
  integ.length === 0 && Array.isArray(fx.excludedKeys) && fx.excludedKeys.length === 0, integ.length ? integ.slice(0, 6).join("; ") : path.basename(fxPath))) finish("BLOCKED");
const isFormalLocation = fxPath.toLowerCase().startsWith(path.join(ROOT, "tools/fixtures").toLowerCase() + path.sep);
note(`fixture：計畫 ${fx.planId}（sha256 ${String(fx.planSha256).slice(0, 16)}）　錄於 ${fx.provenance?.recordedAt}　HEAD ${String(fx.provenance?.gitHead).slice(0, 8)}　src ${fx.provenance?.srcDirty ? "有改動" : "乾淨"}`
  + `${fx.allowDirty ? "　--allow-dirty（開發用）" : ""}${fx.partial ? `　部分錄製 --only=${fx.only.join(",")}` : ""}　Node ${fx.provenance?.node}（現在 ${process.version}）`);

// ── F2 語意指紋 ──────────────────────────────────────────────────────────────
const fp = await frozenV26Fingerprint();
const fpOk = fx.simVersion === V26R_SIM_VERSION && fp.ok && fx.fingerprint === fp.registered;
if (!ck(`F2 fixture 的 v26 語意指紋＝登記的 v26 值＝在 v26 凍結點 ${fp.frozenAt} 由 git 物件重算（與目前版本 ${fp.currentSimVersion} 無關）`, fpOk, fpOk ? `${fp.simVersion} ${fp.recomputed}`
  : `v26 semantics changed: re-register（fixture ${fx.simVersion}/${fx.fingerprint}、${fp.frozenAt} 重算 ${fp.recomputedVersion}/${fp.recomputed}、登記 ${fp.registered}、凍結表 ${fp.frozen}${fp.error ? "、" + fp.error : ""}）`)) finish("BLOCKED");
const hh = harnessHashes(), hDiff = Object.keys(hh).filter((f) => fx.provenance?.harness?.[f] !== hh[f]);
if (hDiff.length) note(`harness 檔與錄製時不同（只做紀錄；行為以逐 tick 比對為準）：${hDiff.join(", ")}`);

// ── I<id> 逐項重跑 ───────────────────────────────────────────────────────────
await loadHarness(fx.toolEnv ?? "parity");
let firstPair = null;
for (const id of fx.itemOrder) {
  const a = fx.items[id];
  const b = await runItem(a.item);
  const cmp = compareRun(a, b);
  const expA = expectationProblems(a.item, a), expB = expectationProblems(a.item, b);
  result.items.push({ id, kind: a.kind, rulesetId: b.rulesetId, seed: a.seed, mathKernel: b.mathKernel, ticks: b.ticks, winner: b.winner, endT: b.endT, final: b.final,
    identical: cmp.identical, firstDifferentTick: cmp.firstDifferentTick, differentFields: cmp.differentFields, expectationProblems: [...expA.map((x) => "fixture: " + x), ...expB.map((x) => "now: " + x)], ms: b.ms });
  const pass = cmp.identical && expA.length === 0 && expB.length === 0;
  ck(`${id} ${a.kind} ${a.rulesetId} seed=${a.seed}：kernel ${b.mathKernel}，${cmp.ticksCompared.toLocaleString("en-US")} 個 tick 逐格＝錄製`, pass,
    pass ? `ticks=${b.ticks} ${b.winner} endT=${b.endT} final=${b.final} ${(b.ms / 1000).toFixed(1)}s`
      : { firstDifferentTick: cmp.firstDifferentTick, differentFields: cmp.differentFields, expectation: [...expA, ...expB], fixture: { ticks: a.ticks, winner: a.winner, final: a.final }, now: { ticks: b.ticks, winner: b.winner, final: b.final } });
  if (!firstPair) firstPair = { a, b };
}

// ── NEG 負向自我檢查 ─────────────────────────────────────────────────────────
{
  const { a, b } = firstPair;
  const k = Math.floor(a.perTick.length / 2);
  const flipped = { ...a, perTick: a.perTick.slice() };
  const d = flipped.perTick[k];
  flipped.perTick[k] = d.slice(0, -1) + (d.endsWith("0") ? "1" : "0");
  const r1 = compareRun(flipped, b);
  const r2 = compareRun({ ...a, winner: a.winner === "blue" ? "red" : "blue" }, b);
  const r3 = compareRun({ ...a, perTick: a.perTick.slice(0, -1) }, b);
  const negOk = !r1.identical && r1.firstDifferentTick === k && !r2.identical && r2.differentFields.includes("winner") && !r3.identical && r3.firstDifferentTick === a.perTick.length - 1;
  result.negative = { item: a.id, flippedTick: k, reportedTick: r1.firstDifferentTick, winnerFlipDetected: r2.differentFields.includes("winner"), truncationReportedTick: r3.firstDifferentTick };
  ck(`NEG 負向自我檢查：把 ${a.id} 第 ${k} 格 digest 改掉 ⇒ 比對器報 FAIL@${r1.firstDifferentTick}；改 winner、少一格也都報 FAIL`, negOk, result.negative);
}

// ── F3 正式 fixture（只在 tools/fixtures/ 內計入） ─────────────────────────
const formalBad = [fx.provenance?.srcDirty ? "src 有改動" : null, fx.allowDirty ? "--allow-dirty" : null, fx.partial ? `部分錄製（--only=${fx.only?.join(",")}）` : null].filter(Boolean);
if (isFormalLocation) ck("F3 正式 fixture：src 乾淨、沒用 --allow-dirty、完整錄製整份計畫", formalBad.length === 0, formalBad.join("、"));
else if (formalBad.length) note(`開發用 fixture（不在 tools/fixtures/，F3 不計入）：${formalBad.join("、")}`);

// ── 交叉比對（僅資訊） ───────────────────────────────────────────────────────
const xdir = val("crosscheck-node-dir");
if (xdir) {
  const dirs = [path.resolve(xdir)]; if (fs.existsSync(path.join(xdir, "node"))) dirs.push(path.resolve(xdir, "node"));
  const raws = [];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).filter((x) => x.endsWith(".json"))) {
      try { const r = JSON.parse(fs.readFileSync(path.join(d, f), "utf8")); if (r && (r.final || r.result?.final)) raws.push({ file: path.join(d, f), r }); } catch { /* 不是 raw，略過 */ }
    }
  }
  const same = (x, it) => x && it && x.seed === it.seed && x.config === it.config && x.blue === it.blue && x.red === it.red;
  const hits = [];
  for (const id of fx.itemOrder) {
    const a = fx.items[id]; if (a.kind !== "tool") continue;
    for (const { file, r } of raws) {
      const byHash = r.setupHash && r.setupHash === a.setupHash;
      const byItem = same(r.item, a.item) && (r.env?.ruleset ?? r.item?.rulesetId) === a.rulesetId;
      if (!byHash && !byItem) continue;
      const fin = r.final ?? r.result?.final, tk = r.ticks ?? r.result?.ticks, w = r.winner ?? r.result?.winner;
      hits.push({ id, file, engine: r.engine ?? "node", matchedBy: byHash ? "setupHash" : "seed+config+blue+red", same: fin === a.final && tk === a.ticks && w === a.winner, final: fin, fixtureFinal: a.final });
    }
  }
  result.crosscheck = { dir: path.resolve(xdir), rawFiles: raws.length, overlap: hits };
  if (!raws.length) note(`交叉比對：${xdir} 沒有可讀的 raw 檔`);
  else if (!hits.length) note(`交叉比對：${raws.length} 個 raw 檔，與本 fixture 的工具項目沒有重疊（不影響結果）`);
  else for (const h of hits) note(`交叉比對 ${h.id} ⇔ ${path.basename(h.file)}（${h.engine}，以 ${h.matchedBy} 對上）：final ${h.same ? "相同" : `不同 ${h.final} vs ${h.fixtureFinal}`}（僅資訊）`);
}

finish(rows.every((r) => r[1]) ? "PASS" : "FAIL");
