#!/usr/bin/env node
// ============================================================================
//  tools/check_c2_versioned_scope.mjs — negative self-test of the C2 successor chain in tools/lib/mobaVersionedScope.mjs (C2 §6 V5, 2026-11-23).
//
//  The C1 tests (tools/check_c1_versioned_scope.mjs, S1–S9) keep covering the base rules for the current version. These cover what the chain adds:
//  C1 registered v26 → v25 chain + all goldens ok ⇒ ok, chain = [v26, v25]
//  C2 v25 (ancestor) golden has a different tick ⇒ rejected (B6)
//  C3 the ancestor's registered fingerprint ≠ the one recomputed from git objects at its frozenAt ⇒ rejected (B5)
//  C4 the frozen v25 entry altered ⇒ rejected (B3 and B5)
//  C5 a file changed since v25's freeze that is registered only for v25, not v26 (LogicEngine.js) ⇒ rejected by the per-step check (B2)
//  C6 v26 whose parent is not registered ⇒ rejected (broken chain)
//  C7 an ancestor without frozenAt ⇒ rejected
//  C8 an unregistered successor (v28 claiming parent v26 while v27 is unregistered; was v27 before v27 existed) is NOT accepted just because it chains: the current version must itself be registered
//  R1 REAL semantic regression: the native hypot branch in simMathContext.js is changed by one ulp in the working tree ⇒ the real v25 golden
//     (check_c2_v25_golden) and the real v20–v24 golden (check_c1_legacy_golden) both FAIL and the scope rejects the dirty tree; the file is then
//     restored byte for byte (verified) — run with --real (takes ~3 minutes).
//  Sprint 2A Recovery (2026-11-27, contract §2.1/§2.3): moba-sim.v27 is the current version (parent v26 frozen at dcb54cd7, grandparent v25).
//  C1 now expects the chain [v27, v26, v25]; C5 tests the per-step rule on the v27 → v26 step (matchRuleset.js changed since dcb54cd7 and registered
//  for v26/v25 but dropped from v27's own list ⇒ rejected); C8 uses v28 as the unregistered successor. C2–C4, C6, C7 are unchanged.
//  C9  B7 frozen semantic file pins on the real tree ⇒ every pin = file at frozenAt (git objects) = working tree, for v25 (detMath) and v26 (three files)
//  C10 B7 negative: a TEMPORARY COPY of detHypot.js with one character changed is read instead of the repo file ⇒ rejected, naming v26/detHypot.js;
//      the repo file is verified byte-identical afterwards
//  C11 B7 negative: a pin that does not match the file at the version's frozenAt (made-up pin) ⇒ rejected
//  Usage: node tools/check_c2_versioned_scope.mjs [--real]
// ============================================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { inspectVersionedScope, checkFrozenFilePins, REGISTERED_SUCCESSORS, FROZEN_HISTORICAL_FINGERPRINTS, FROZEN_SEMANTIC_FILE_PINS, successorChain } from "./lib/mobaVersionedScope.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = []; const ck = (name, ok, info = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + info : ""}`); };
const J = (o) => JSON.stringify(o);
const OK = { ok: true, ticksCompared: 1, rows: [] }, BAD = { ok: false, rows: [{ id: "V1", identical: false, firstDifferentTick: 7 }] };
const BASE = "feed38c1";
//  E1（MOBA Modular Feature Recovery 契約 §7-1，2026-12-05）：不再寫死「目前版本是 vNN」。目前版本 CUR 取自 src，但它必須是 tools 登記表裡
//  parent＝v27 的後繼（字面），而歷史鏈 v27→v26→v25 與它們的凍結點、指紋都是下面的字面釘點（不從同一份登記表讀回來自我驗證）。
const { MOBA_SIMULATION_VERSION: CUR } = await import("../src/platform/contracts/simulationVersion.js");
const HIST_CHAIN = ["moba-sim.v27", "moba-sim.v26", "moba-sim.v25"];
const HIST_PINS = { "moba-sim.v27": ["95dc8e64", "91cef71dfc621472"], "moba-sim.v26": ["dcb54cd7", "360474218ca774b9"], "moba-sim.v25": ["eb28fbb9", "15a8c67f3bcea44a"] };
const VC = REGISTERED_SUCCESSORS[CUR], V27 = REGISTERED_SUCCESSORS["moba-sim.v27"], V26 = REGISTERED_SUCCESSORS["moba-sim.v26"], V25 = REGISTERED_SUCCESSORS["moba-sim.v25"];
//  Hero Revive v2（2026-12-06）：版本鏈可以多於一步（v30→v29→v27）。改為「v27 在目前版本的登記鏈上」；v27／v26／v25 的字面釘點不變。
const CHAIN_NOW = successorChain(CUR).map((c) => c.version);
ck(`C0 目前版本 ${CUR} 是 v27 的登記後代（鏈 ${CHAIN_NOW.join("→")}）；v27／v26／v25 的凍結點與指紋＝字面釘點`,
  !!VC && CHAIN_NOW.includes("moba-sim.v27") && CUR !== "moba-sim.v27" && HIST_CHAIN.every((v) => REGISTERED_SUCCESSORS[v]?.frozenAt === HIST_PINS[v][0] && REGISTERED_SUCCESSORS[v]?.fingerprint === HIST_PINS[v][1] && FROZEN_HISTORICAL_FINGERPRINTS[v] === HIST_PINS[v][1]),
  J({ CUR, parent: VC?.parent ?? null }));
const run = (opts) => inspectVersionedScope(BASE, ROOT, { goldenResult: OK, ancestorGoldenResult: OK, ...opts });

const c1 = await run({});
ck(`C1 登記的 ${CUR}→…→v27→v26→v25 鏈＋所有 Golden 一致 ⇒ ok`, c1.ok && c1.current.chain[0] === CUR && J(c1.current.chain.slice(-HIST_CHAIN.length)) === J(HIST_CHAIN) && c1.current.B5 && c1.current.B6 && c1.current.B7,
  J({ mode: c1.mode, chain: c1.current.chain, B1: c1.current.B1, B2: c1.current.B2, B5: c1.current.B5, B7: c1.current.B7, outside: c1.current.outsideRegistered, anc: c1.current.ancestors.fingerprints }));
const c2 = await run({ ancestorGoldenResult: BAD });
ck("C2 祖先 v25 的 Golden 有一個 tick 不同 ⇒ 拒絕（B6）", !c2.ok && c2.current.B6 === false, J({ B6: c2.current.B6 }));
const c3 = await run({ successors: { ...REGISTERED_SUCCESSORS, "moba-sim.v25": { ...V25, fingerprint: "0123456789abcdef" } }, frozen: { ...FROZEN_HISTORICAL_FINGERPRINTS, "moba-sim.v25": "0123456789abcdef" } });
ck("C3 祖先登記的指紋與 frozenAt 的 git 物件重算值不符 ⇒ 拒絕（B5）", !c3.ok && c3.current.B5 === false, J({ B5: c3.current.B5 }));
const c4 = await run({ frozen: { ...FROZEN_HISTORICAL_FINGERPRINTS, "moba-sim.v25": "deadbeefdeadbeef" } });
ck("C4 凍結表的 v25 被改 ⇒ 拒絕（B3 與 B5）", !c4.ok && c4.current.B3 === false && c4.current.B5 === false, J({ B3: c4.current.B3, B5: c4.current.B5 }));
//  步進檢查看「目前版本 → v27」這一步：matchRuleset.js 在 v27 凍結點 95dc8e64 之後又改過、祖先 v27 登記過它；只要目前版本自己沒登記就必須被拒。
const C5_FILE = "src/platform/contracts/matchRuleset.js";
const c5 = await run({ successors: { ...REGISTERED_SUCCESSORS, [CUR]: { ...VC, changedSrc: (VC?.changedSrc ?? []).filter((f) => f !== C5_FILE) } } });
ck(`C5 祖先（v27）登記過、${CUR} 沒登記的檔案（matchRuleset.js）在 v27 凍結後又被改 ⇒ 步進檢查拒絕（B2）`,
  !c5.ok && c5.current.B2 === false && c5.current.outsideRegistered.includes(C5_FILE) && V27.changedSrc.includes(C5_FILE), J({ outside: c5.current.outsideRegistered }));
const c6 = await run({ successors: { ...REGISTERED_SUCCESSORS, "moba-sim.v26": { ...V26, parent: "moba-sim.v99" } } });
ck("C6 v26 的 parent 沒有登記（鏈斷掉）⇒ 拒絕", !c6.ok && c6.current.B2 === false, J({ chain: c6.current.chain, B2: c6.current.B2, B5: c6.current.B5 }));
const { frozenAt: _drop, ...V25NoFreeze } = V25;
const c7 = await run({ successors: { ...REGISTERED_SUCCESSORS, "moba-sim.v25": V25NoFreeze } });
ck("C7 祖先沒有 frozenAt ⇒ 拒絕", !c7.ok && c7.current.B5 === false, J({ B5: c7.current.B5, B2: c7.current.B2 }));
const { [CUR]: _cur, ...noCur } = REGISTERED_SUCCESSORS;
const c8 = await run({ successors: { ...noCur, "moba-sim.v99": { ...VC, parent: "moba-sim.v27" } } });
ck(`C8 目前版本（${CUR}）沒有登記、只有別的版本（v99）接在鏈上 ⇒ 拒絕（不自動放行未知版本）`, !c8.ok && c8.current.B1 === false, J({ B1: c8.current.B1, chain: c8.current.chain }));

//  ── B7 凍結檔案語意釘點（TD-TAC-68 選項 B）──
{
  const real = await checkFrozenFilePins(ROOT);
  const want = [["moba-sim.v25", "src/battle/moba/sim/detMath.js"], ["moba-sim.v26", "src/battle/moba/sim/detMath.js"], ["moba-sim.v26", "src/battle/moba/sim/detHypot.js"], ["moba-sim.v26", "src/battle/moba/sim/simMathContext.js"],
    ["moba-sim.v27", "src/battle/moba/sim/detMath.js"], ["moba-sim.v27", "src/battle/moba/sim/detHypot.js"], ["moba-sim.v27", "src/battle/moba/sim/simMathContext.js"]];
  ck("C9 B7 正向：v25 釘 detMath.js、v26／v27 各釘三支；每個釘值＝frozenAt 的 git 物件重算＝目前檔案；v25／v26 規則集都還在登記表（active）",
    real.ok && J(real.rows.map((r) => [r.version, r.file])) === J(want) && real.rows.every((r) => r.active && r.historicalOk && r.currentOk) && c1.current.B7 === true,
    J(real.rows.map((r) => `${r.version}:${r.file.split("/").pop()}:${r.frozenAt}:${r.ok ? "ok" : "BAD"}`)));
  const TARGET = "src/battle/moba/sim/detHypot.js", ANCHOR = 'DET_HYPOT_VERSION = "DetHypot.v1"';
  const repoBefore = fs.readFileSync(path.join(ROOT, TARGET));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "esmo-b7-neg-")), tmpCopy = path.join(tmpDir, "detHypot.js");
  const txt = repoBefore.toString("utf8");
  const anchorOk = txt.split(ANCHOR).length === 2;
  fs.writeFileSync(tmpCopy, txt.replace(ANCHOR, 'DET_HYPOT_VERSION = "DetHypot.v2"'));   // one character changed, in the temporary copy only
  const readFile = (rel) => fs.readFileSync(rel === TARGET ? tmpCopy : path.join(ROOT, rel), "utf8");
  const neg = await checkFrozenFilePins(ROOT, { readFile });
  const negScope = await run({ readFile });
  const repoSame = Buffer.compare(fs.readFileSync(path.join(ROOT, TARGET)), repoBefore) === 0 && execFileSync("git", ["status", "--porcelain", "--", TARGET], { cwd: ROOT, encoding: "utf8" }).trim() === "";
  fs.rmSync(tmpDir, { recursive: true, force: true });
  const bad = neg.rows.filter((r) => !r.ok).map((r) => `${r.version}:${r.file}`);
  ck("C10 B7 負向：暫存複本的 detHypot.js 改一個字元（\"DetHypot.v1\"→\"v2\"）⇒ 拒絕且指出 v26／v27 的 detHypot.js；版本化範圍 B7＝false；repo 檔逐位元未動",
    anchorOk && !neg.ok && J(bad) === J([`moba-sim.v26:${TARGET}`, `moba-sim.v27:${TARGET}`]) && !negScope.ok && negScope.current.B7 === false && repoSame, J({ anchorOk, bad, scopeB7: negScope.current.B7, repoSame }));
  const madeUp = { ...FROZEN_SEMANTIC_FILE_PINS, "moba-sim.v25": { "src/battle/moba/sim/detMath.js": "0".repeat(64) } };
  const neg2 = await checkFrozenFilePins(ROOT, { pins: madeUp });
  const r25 = neg2.rows.find((r) => r.version === "moba-sim.v25");
  ck("C11 B7 負向：釘值與 frozenAt 的檔案不符（捏造的釘值）⇒ 拒絕", !neg2.ok && r25 && r25.historicalOk === false && r25.currentOk === false, J({ historicalOk: r25?.historicalOk, currentOk: r25?.currentOk }));
}

if (process.argv.includes("--real")) {
  const f = path.join(ROOT, "src/battle/moba/sim/simMathContext.js"), orig = fs.readFileSync(f);
  const NATIVE = "return current.det ? detHypot(x, y) : Math.hypot(x, y);";
  let g25, g24, scope, restored = false;
  try {
    const txt = orig.toString("utf8");
    if (txt.split(NATIVE).length !== 2) throw new Error("R1: native branch not found exactly once");
    fs.writeFileSync(f, txt.replace(NATIVE, "return current.det ? detHypot(x, y) : Math.hypot(x, y) * (1 + Number.EPSILON);"));
    const child = (tool) => { const r = spawnSync(process.execPath, [path.join(ROOT, tool), "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 }); try { return JSON.parse(r.stdout.trim().split("\n").pop()); } catch { return { ok: false, error: `exit ${r.status}` }; } };
    g25 = child("tools/check_c2_v25_golden.mjs");
    g24 = child("tools/check_c1_legacy_golden.mjs");
    scope = await inspectVersionedScope(BASE, ROOT, { goldenResult: OK, ancestorGoldenResult: OK });
  } finally {
    fs.writeFileSync(f, orig);
    restored = Buffer.compare(fs.readFileSync(f), orig) === 0 && execFileSync("git", ["status", "--porcelain", "--", "src/battle/moba/sim/simMathContext.js"], { cwd: ROOT, encoding: "utf8" }).trim() === "";
  }
  ck("R1 真實語意回歸（原生 hypot 分支差 1 ulp）⇒ v25 Golden 與 v20～v24 Golden 都 FAIL、版本化範圍拒絕；檔案已逐位元還原",
    g25.ok === false && g24.ok === false && scope.ok === false && restored,
    J({ v25Golden: g25.ok, v25Rows: g25.rows?.map((r) => `${r.id}:${r.identical ? "same" : "DIFF@" + r.firstDifferentTick}`), legacyGolden: g24.ok, scopeOk: scope.ok, scopeDirty: scope.current.dirty, restored }));
} else console.log("⏭️ R1 真實語意回歸（需 --real，約 3 分鐘）");

const pass = results.filter((r) => r.ok).length;
console.log(`\ncheck_c2_versioned_scope：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}${process.argv.includes("--real") ? "" : "（R1 未跑）"}`);
process.exit(pass === results.length ? 0 : 1);
