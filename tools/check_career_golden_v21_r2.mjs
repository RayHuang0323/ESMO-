#!/usr/bin/env node
// ============================================================================
//  tools/check_career_golden_v21_r2.mjs — Sprint 2A Recovery §3.1（TD-61）：v21 旗標開啟模式的補驗 gate（r2 模式；約 5 分鐘，單行程）
//
//  執行：node tools/check_career_golden_v21_r2.mjs
//  結果：PASS（exit 0）／FAIL（exit 1）／BLOCKED（exit 2：fixture 尚未錄製、或出處釘點仍是 PENDING_CAPTURE；BLOCKED 不是 PASS）
//
//  ⚠ 這支**不取代** tools/check_career_golden_v21.mjs：舊 fixture career_golden_v21.json 的 3/5 FAIL（P2 指紋、R 24 案 setupHash）
//    仍是開放的技術債 TD-61，舊 gate 一字不改、照舊會紅。本 gate 只驗兩份**新增**的 fixture：
//      · tools/fixtures/match_golden_v21a_flagson_v21.json：40 個 binding 案在 career.v21 路徑（careerLiveInputs → prepareLiveMatch）
//      · tools/fixtures/career_golden_v21_r2.json：舊 24 案在目前程式上重錄
//    錄製工具：tools/s2ar/capture_golden_v21_flagson.mjs；案例與跑法：tools/s2ar/goldenV21FlagsOn.mjs（錄與驗同一套函式）。
//
//   B   出處釘點已填（本檔 PINNED_* 不是 PENDING_CAPTURE）；否則整支 BLOCKED，不重跑
//   O   舊 fixture 沒有被改寫：工作目錄內容＝HEAD 已提交的 blob（一律執行）
//   F   兩份 fixture 存在、schema、完整錄製（complete、沒有 limit）、案例清單＝來源（3a-B 的 40 個 id／舊 career 24 案）、輸入欄位相同
//   P   出處：gitHead＝PINNED_R2_GIT_HEAD、v21 指紋＝PINNED_R2_FINGERPRINT＝目前登記的 moba-sim.v21 指紋、錄製時 src／tools/lib 乾淨、
//       內容 sha256＝PINNED_*_SHA256、錄製時記下的舊 fixture blob＝現在的 blob
//   S   每案 career.v21／core.v1／teamRelative／紅方 AI 教練 binding／藍方選擇沒被拿掉（fixture 與重跑兩邊都驗）
//   R   逐案重跑，與 fixture 逐欄相同（match 20 欄含 v21a 四欄 digest／streamHash／resultHash／configure 序列；career 14 欄）
//   VN  負向自檢（合成資料，一律執行）：竄改任一欄、缺／多／順序、PENDING 釘點、錯的出處、部分錄製、舊 fixture 冒充、語意不符
//   I   資訊（不計入）：TD-61 狀態；r2 與舊 career fixture 的逐欄差異統計
//
//  重錄＝刻意行為：必須在 PR 中看得見地修改下面四個 PINNED_*（Owner 可見）。
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

//  ── 出處釘點（錄製完成、複製進 tools/fixtures/ 之後，由主對話看得見地填入）──
const PINNED_R2_GIT_HEAD = "d8fdab6cedbdc34c9c230591fc9e47a3e6adb379";  // 2026-11-27 錄於 d8fdab6c，兩次錄製 IDENTICAL
const PINNED_R2_FINGERPRINT = "620196ccea5a8249";  // 2026-11-27 錄於 d8fdab6c，兩次錄製 IDENTICAL
const PINNED_MATCH_SHA256 = "8d6b19b1cfbeb31d0e290315466dccad06a5e02b64b5d47fe80ae13e6a5939b2";  // 2026-11-27 錄於 d8fdab6c，兩次錄製 IDENTICAL
const PINNED_CAREER_SHA256 = "b9eb22cddfc13f1e7289437c0ebdfcbaa89d0acada68f780f4d8aa7d14790f7f";  // 2026-11-27 錄於 d8fdab6c，兩次錄製 IDENTICAL

const L = await import("./s2ar/goldenV21FlagsOn.mjs");
const TD61 = "ℹ 舊 fixture `career_golden_v21.json` 的 3/5 FAIL 仍開放（TD-61），本 gate 不取代它（舊 gate：node tools/check_career_golden_v21.mjs）";
const PINS = { gitHead: PINNED_R2_GIT_HEAD, fingerprint: PINNED_R2_FINGERPRINT };
const CUR_FP = L.SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v21"];
const PENDING = L.PENDING;

let pass = 0, fail = 0, blocked = 0;
const mark = { pass: "✅", fail: "❌", blocked: "⛔" };
const ck3 = (l, state, n = "") => { state === "pass" ? pass++ : state === "fail" ? fail++ : blocked++; console.log(`${mark[state]} ${l}${n ? `　${n}` : ""}`); };
const ck = (l, ok, n = "") => ck3(l, ok ? "pass" : "fail", n);
const progress = (s) => process.stderr.write(`  ${s}\n`);
console.log(TD61);

// ── B：釘點 ─────────────────────────────────────────────────────────────────
const pinsPending = [PINNED_R2_GIT_HEAD, PINNED_R2_FINGERPRINT, PINNED_MATCH_SHA256, PINNED_CAREER_SHA256].some((x) => x === PENDING);
ck3("B0 出處釘點已填（PINNED_R2_GIT_HEAD／PINNED_R2_FINGERPRINT／PINNED_MATCH_SHA256／PINNED_CAREER_SHA256）", pinsPending ? "blocked" : "pass",
  pinsPending ? "仍是 PENDING_CAPTURE：先用 tools/s2ar/capture_golden_v21_flagson.mjs 錄兩次、比對相同，再複製進 tools/fixtures/ 並看得見地改本檔常數" : `${PINNED_R2_GIT_HEAD.slice(0, 8)}／${PINNED_R2_FINGERPRINT}`);

// ── O：舊 fixture 沒有被改寫（一律執行）─────────────────────────────────────────
const git = (...a) => execFileSync("git", a, { cwd: L.ROOT, encoding: "utf8" }).trim();
const oldBlobs = Object.fromEntries(Object.entries(L.SRC).map(([k, rel]) => [k, git("hash-object", rel)]));
const headBlobs = Object.fromEntries(Object.entries(L.SRC).map(([k, rel]) => [k, git("rev-parse", `HEAD:${rel}`)]));
const changedOld = Object.keys(L.SRC).filter((k) => oldBlobs[k] !== headBlobs[k]);
ck("O0 舊 fixture／來源檔未被改寫（career_golden_v21、match_golden_v21a、flagsoff_v20、3a-B 分類表＝HEAD 已提交的 blob）", changedOld.length === 0, changedOld.map((k) => L.SRC[k]).join(" "));

// ── F：fixture 結構 ─────────────────────────────────────────────────────────
const FX_DIR = path.join(L.ROOT, "tools", "fixtures");
const loadFx = (file) => { const p = path.join(FX_DIR, file); if (!fs.existsSync(p)) return { text: null, fx: null }; const text = fs.readFileSync(p, "utf8"); return { text, fx: JSON.parse(text) }; };
const M = loadFx(L.MATCH_FILE), C = loadFx(L.CAREER_FILE);
const matchSpecs = L.matchSpecs(), careerSpecs = L.careerSpecs();
const MATCH_KEYS = ["id", "group", "seed", "params", "v21aBindingHash"], CAREER_KEYS = ["id", "seed", "choices"];
const fState = (fx, probs) => (!fx ? "blocked" : probs.length ? "fail" : "pass");
const mStruct = M.fx ? L.structureProblems(M.fx, L.MATCH_SCHEMA, matchSpecs, MATCH_KEYS) : [];
const cStruct = C.fx ? L.structureProblems(C.fx, L.CAREER_SCHEMA, careerSpecs, CAREER_KEYS) : [];
ck3(`F0 ${L.MATCH_FILE}：存在、schema ${L.MATCH_SCHEMA}、完整錄製、40 案＝3a-B 登記的 id（順序相同）、輸入＝v21a fixture`, fState(M.fx, mStruct),
  !M.fx ? "fixture 尚未錄製" : mStruct.slice(0, 3).join(" | "));
ck3(`F1 ${L.CAREER_FILE}：存在、schema ${L.CAREER_SCHEMA}、完整錄製、24 案＝舊 career_golden_v21.json 的 id／seed／choices`, fState(C.fx, cStruct),
  !C.fx ? "fixture 尚未錄製" : cStruct.slice(0, 3).join(" | "));

// ── P：出處 ─────────────────────────────────────────────────────────────────
const pState = (fx, st) => (!fx || st.blocked ? "blocked" : st.problems.length ? "fail" : "pass");
const mProv = L.provenanceStatus(M.fx, PINS, CUR_FP), cProv = L.provenanceStatus(C.fx, PINS, CUR_FP);
ck3("P1 match：gitHead／v21 指紋＝釘點、指紋＝目前登記的 moba-sim.v21、錄製時 src／tools/lib／tools/balance 乾淨", pState(M.fx, mProv), mProv.problems.slice(0, 3).join(" | "));
ck3("P2 career r2：同上", pState(C.fx, cProv), cProv.problems.slice(0, 3).join(" | "));
const shaState = (doc, pinned) => (!doc.text || pinned === PENDING ? "blocked" : L.sha256(doc.text) === pinned ? "pass" : "fail");
ck3("P3 兩份 fixture 的內容 sha256＝PINNED_MATCH_SHA256／PINNED_CAREER_SHA256（任何改動都要看得見地改常數）",
  [shaState(M, PINNED_MATCH_SHA256), shaState(C, PINNED_CAREER_SHA256)].includes("fail") ? "fail" : [shaState(M, PINNED_MATCH_SHA256), shaState(C, PINNED_CAREER_SHA256)].includes("blocked") ? "blocked" : "pass",
  `${M.text ? L.sha256(M.text) : "-"}／${C.text ? L.sha256(C.text) : "-"}`);
const blobProblems = [M.fx, C.fx].filter(Boolean).flatMap((fx) => Object.keys(L.SRC).filter((k) => fx.provenance?.sourceBlobs?.[k] !== oldBlobs[k]).map((k) => `${fx.schema}:${k}`));
ck3("P4 錄製時記下的舊 fixture／來源 blob＝現在的 blob；兩份 fixture 是同一次錄製（gitHead 相同）",
  !M.fx || !C.fx ? "blocked" : blobProblems.length || M.fx.provenance?.gitHead !== C.fx.provenance?.gitHead ? "fail" : "pass", blobProblems.join(" "));

// ── S：fixture 內存的語意 ───────────────────────────────────────────────────────
const sFx = [...(M.fx?.cases ?? []), ...(C.fx?.cases ?? [])];
const layoutsOk = (cases) => new Set(cases.map((r) => r.layout)).size === 2;
ck3("S0 fixture 每案 career.v21／core.v1／teamRelative／紅方 binding／dropped 空；career 兩種配置都有",
  !M.fx || !C.fx ? "blocked" : L.semanticProblems(sFx).length || !layoutsOk(C.fx.cases) ? "fail" : "pass", L.semanticProblems(sFx).slice(0, 3).join(" | "));

// ── R：逐案重跑（只在沒有 BLOCKED、F 段沒有 FAIL 時執行）────────────────────────────
const canRun = !pinsPending && M.fx && C.fx && !mStruct.length && !cStruct.length;
let gotM = null, gotC = null;
if (canRun) {
  const t0 = Date.now();
  gotM = [];
  for (const [n, s] of matchSpecs.entries()) { gotM.push(await L.recordMatch(s)); progress(`match ${n + 1}/${matchSpecs.length} ${s.id} ${((Date.now() - t0) / 1000).toFixed(0)}s`); }
  gotC = [];
  for (const [n, c] of careerSpecs.entries()) { gotC.push(await L.recordCareer(c)); progress(`career ${n + 1}/${careerSpecs.length} ${c.id} ${((Date.now() - t0) / 1000).toFixed(0)}s`); }
  const rm = L.compareCases(M.fx.cases, gotM, L.MATCH_FIELDS), rc = L.compareCases(C.fx.cases, gotC, L.CAREER_FIELDS);
  ck(`R0 match ${M.fx.cases.length} 案重跑：${L.MATCH_FIELDS.length} 欄逐位元相同（含 digest／streamHash／resultHash／configure 序列）`, rm.problems.length === 0, `${rm.matched}/${M.fx.cases.length}　${rm.problems.slice(0, 4).join(" | ")}`);
  ck(`R1 career r2 ${C.fx.cases.length} 案重跑：${L.CAREER_FIELDS.length} 欄逐位元相同（含 setup／phases／終局雜湊、勝方、時長）`, rc.problems.length === 0, `${rc.matched}/${C.fx.cases.length}　${rc.problems.slice(0, 4).join(" | ")}`);
  ck("S1 重跑每案 career.v21／core.v1／teamRelative／紅方 binding／dropped 空；career 兩種配置都有", L.semanticProblems([...gotM, ...gotC]).length === 0 && layoutsOk(gotC), L.semanticProblems([...gotM, ...gotC]).slice(0, 3).join(" | "));
} else {
  ck3("R0 match 40 案重跑", "blocked", "未執行（BLOCKED 或 F 段不成立）");
  ck3("R1 career r2 24 案重跑", "blocked", "未執行（BLOCKED 或 F 段不成立）");
  ck3("S1 重跑語意", "blocked", "未執行");
}

// ── VN：負向自檢（合成資料；一律執行）───────────────────────────────────────────
{
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const synM = (i) => ({ id: `syn:${i}`, group: "binding-template", seed: 3 + 4 * i, params: { templateId: "std", choices: {} }, opponent: "team:x", bindingHash: "b0", setupHash: "s0", phasesHash: "p0", finalHash: "f0",
    winner: "blue", duration: 900 + i, digest: `${900 + i}.0:blue:1:2:3:4`, streamHash: "00000001", resultHash: "0000000a", calls: [{ m: "configureMatch", h: "11111111" }, { m: "configureHeroes", h: "22222222" }],
    ruleset: "career.v21", director: "core.v1", laneFrame: "teamRelative", redKind: "binding", dropped: [], layout: i % 2 ? "SWAPPED" : "STANDARD" });
  const baseM = M.fx?.cases?.length >= 3 ? clone(M.fx.cases.slice(0, 3)) : [0, 1, 2].map(synM);
  const baseC = C.fx?.cases?.length >= 3 ? clone(C.fx.cases.slice(0, 3)) : [0, 1, 2].map((i) => { const { group, params, bindingHash, digest, streamHash, resultHash, calls, ...r } = synM(i); return { ...r, choices: { winCondition: "earlySnowball" } }; });
  const bump = (v) => (typeof v === "number" ? v + 0.5 : Array.isArray(v) ? [...v, { m: "x", h: "ffffffff" }] : v && typeof v === "object" ? { ...v, tampered: 1 } : `${v}-tampered`);
  const tamperMissed = (base, fields) => fields.filter((k) => { const t = clone(base); t[1][k] = bump(t[1][k]); return !L.compareCases(base, t, fields).problems.some((p) => p.startsWith(`${t[1].id}:`) && p.includes(k)); });
  const callsTamper = clone(baseM); callsTamper[0].calls[0].h = "deadbeef";
  const missM = tamperMissed(baseM, L.MATCH_FIELDS), missC = tamperMissed(baseC, L.CAREER_FIELDS);
  ck("VN1 反向：竄改任一欄（match 20 欄含四欄、career 14 欄；configure 序列只改一個引數雜湊）⇒ 全部抓到",
    missM.length === 0 && missC.length === 0 && L.compareCases(baseM, callsTamper, L.MATCH_FIELDS).problems.length > 0, [...missM, ...missC].join(","));
  const dropped = baseM.slice(0, 2), extra = [...baseM, { ...baseM[0], id: "syn:extra" }], swapped = [baseM[1], baseM[0], baseM[2]];
  ck("VN2 反向：少一案／多一案／順序改變 ⇒ 抓到；完全相同 ⇒ 0 問題",
    L.compareCases(baseM, dropped, L.MATCH_FIELDS).problems.some((p) => p.startsWith("missing case")) && L.compareCases(baseM, extra, L.MATCH_FIELDS).problems.some((p) => p.startsWith("extra case"))
    && L.compareCases(baseM, swapped, L.MATCH_FIELDS).problems.includes("case order differs") && L.compareCases(baseM, clone(baseM), L.MATCH_FIELDS).problems.length === 0);
  const goodProv = { gitHead: "a".repeat(40), gitTree: "b".repeat(40), fingerprint: CUR_FP, srcDirty: [], toolsLibDirty: [] };
  const goodPins = { gitHead: goodProv.gitHead, fingerprint: CUR_FP };
  const pv = (prov, pins = goodPins, cur = CUR_FP) => L.provenanceStatus({ provenance: prov }, pins, cur);
  ck("VN3 反向：釘點 PENDING ⇒ BLOCKED（不是 PASS）；gitHead／指紋與釘點不符、指紋≠目前登記值、錄製時 src 或 tools/lib 有變更 ⇒ 抓到；正確出處 ⇒ 0 問題",
    pv(goodProv, { gitHead: PENDING, fingerprint: CUR_FP }).blocked && pv(goodProv, { gitHead: goodProv.gitHead, fingerprint: PENDING }).blocked
    && pv({ ...goodProv, gitHead: "c".repeat(40) }).problems.length > 0 && pv({ ...goodProv, fingerprint: "0578fa882d74b205" }, { ...goodPins, fingerprint: "0578fa882d74b205" }).problems.some((p) => p.includes("registered"))
    && pv(goodProv, { ...goodPins, fingerprint: "0578fa882d74b205" }).problems.length > 0
    && pv({ ...goodProv, srcDirty: [" M src/LogicEngine.js"] }).problems.length > 0 && pv({ ...goodProv, toolsLibDirty: [" M tools/lib/careerLiveInputs.mjs"] }).problems.length > 0
    && !pv(goodProv).blocked && pv(goodProv).problems.length === 0);
  const fullC = { schema: L.CAREER_SCHEMA, rulesetId: L.RULESET, complete: true, limit: null, cases: careerSpecs.map((c) => ({ ...c })) };
  const partial = { ...clone(fullC), complete: false, limit: 2, cases: clone(fullC.cases.slice(0, 2)) };
  const short = { ...clone(fullC), cases: clone(fullC.cases.slice(0, 23)) };
  const otherInput = clone(fullC); otherInput.cases[5].choices = { winCondition: "earlySnowball", tampered: 1 };
  const textA = L.fixtureText(fullC), textB = L.fixtureText({ ...fullC, cases: fullC.cases.map((c, i) => (i ? c : { ...c, seed: c.seed + 2 })) });
  ck("VN4 反向：部分錄製（complete:false／limit）、少一案、輸入被改 ⇒ F 不成立；完整的合成檔 ⇒ 0 問題；改一個值 ⇒ 內容 sha256 不同",
    L.structureProblems(partial, L.CAREER_SCHEMA, careerSpecs, CAREER_KEYS).some((p) => p.startsWith("partial")) && L.structureProblems(short, L.CAREER_SCHEMA, careerSpecs, CAREER_KEYS).length > 0
    && L.structureProblems(otherInput, L.CAREER_SCHEMA, careerSpecs, CAREER_KEYS).some((p) => p.includes("inputs differ")) && L.structureProblems(fullC, L.CAREER_SCHEMA, careerSpecs, CAREER_KEYS).length === 0
    && L.sha256(textA) !== L.sha256(textB));
  const oldCareer = L.readJson(L.SRC.careerOld), oldV21a = L.readJson(L.SRC.v21a);
  const flagsOffRec = { ...baseM[0], ruleset: "career.v20" }, staticRec = { ...baseM[0], director: "static" }, tmplRec = { ...baseM[0], redKind: "template" }, dropRec = { ...baseM[0], dropped: ["phases.early.stance"] };
  ck("VN5 反向：舊 fixture 不能冒充 r2（career_golden_v21.json／match_golden_v21a.json 餵進 F ⇒ 不成立）；career.v20（旗標關閉）、static Director、紅方模板、藍方選擇被拿掉 ⇒ S 抓到",
    L.structureProblems(oldCareer, L.CAREER_SCHEMA, careerSpecs, CAREER_KEYS).length > 0 && L.structureProblems(oldV21a, L.MATCH_SCHEMA, matchSpecs, MATCH_KEYS).length > 0
    && [flagsOffRec, staticRec, tmplRec, dropRec].every((r) => L.semanticProblems([r]).length === 1) && L.semanticProblems(baseM).length === 0);
}

// ── I：資訊 ─────────────────────────────────────────────────────────────────
if (C.fx) {
  const old = L.readJson(L.SRC.careerOld), diffCount = {};
  for (const w of old.cases) { const g = C.fx.cases.find((x) => x.id === w.id); for (const k of ["setupHash", "phasesHash", "finalHash", "winner", "duration"]) if (JSON.stringify(g?.[k]) !== JSON.stringify(w[k])) diffCount[k] = (diffCount[k] ?? 0) + 1; }
  console.log(`ℹ r2 與舊 career_golden_v21.json 的逐欄差異（資訊，不計入）：${Object.entries(diffCount).map(([k, n]) => `${k} ${n}/${old.cases.length}`).join("、") || "無"}；舊 fixture 指紋 ${old.fingerprint}、r2 指紋 ${C.fx.provenance?.fingerprint}`);
}
console.log(TD61);
const total = pass + fail + blocked;
const status = fail ? "FAIL" : blocked ? "BLOCKED" : "PASS";
console.log(`\ncheck_career_golden_v21_r2：${pass}/${total} ${status}`);
process.exit(fail ? 1 : blocked ? 2 : 0);
