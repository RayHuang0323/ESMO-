// ============================================================================
//  tools/lib/mobaVersionedScope.mjs — versioned replacement for "MOBA protected scope must equal the historical baseline" (TD-TAC-60, 2026-11-23).
//
//  Three historical v24 gates (check_cal_parity_v24 C3, check_s15_preflight_v24 P5, check_s2_contract_v24 T13b) protect one fact: the MOBA source
//  their recorded measurements were made on has not silently changed. A registered successor version (moba-sim.v25, C1) legitimately changes that
//  source, so "identical to the baseline" can no longer be the only acceptable state. This module splits the question in two and checks both:
//
//   A  HISTORICAL SOURCE (unchanged truth about the past)
//      A1 the gate's baseline commit and the legacy-golden source commit (053fd582) have the same MOBA protected scope (only the explicit CS
//         integration paths may differ) — git objects only, the working tree is not consulted;
//      A2 the semantic fingerprint of 053fd582, recomputed from git objects with the same algorithm as check_simulation_version_gate, equals the
//         registered moba-sim.v24 value 9727c0b4ae8beb3d.
//   B  CURRENT ENGINE KEEPS THE OLD BEHAVIOUR
//      B1 the current version is a REGISTERED successor (table below) whose computed fingerprint equals both its registration and the version table;
//      B2 src differs from 053fd582 only in that successor's registered change set (plus the explicit CS paths), and src is clean;
//      B3 the version table still holds the frozen historical entries (v24 9727c0b4ae8beb3d, v23 69237cce78edf2be);
//      B4 legacy golden: v20–v24 matches replay tick for tick identical to 053fd582 (tools/check_c1_legacy_golden.mjs, run as a child process).
//  If the source is still identical to the baseline, the original rule applies unchanged (mode "identical").
//  Nothing is waived: an unregistered version, an extra changed file, a dirty tree, a fingerprint mismatch or any golden tick difference ⇒ ok=false.
//
//  C2 (2026-11-23, Owner-approved versioned design): successors form a CHAIN. moba-sim.v26 is registered with parent moba-sim.v25, and
//      B2 is checked twice — cumulative (src vs 053fd582 ⊆ union of the chain's registered files) AND per step (src vs the parent's frozenAt commit
//         ⊆ the current version's OWN registered files) — so a file can't ride on an ancestor's registration;
//      B5 every ancestor's fingerprint, recomputed from git objects at its frozenAt commit, equals its registration and the frozen table
//         (v25 at eb28fbb9 = 15a8c67f3bcea44a);
//      B6 every ancestor's own golden replays tick for tick on the current tree (v25: tools/check_c2_v25_golden.mjs, child process).
//  Sprint 2A's research candidates (v1.5/v1.6) are NOT registered here.
//
//  Sprint 2A Recovery (2026-11-27, pre-registration contract §2.1/§2.3): moba-sim.v27 is registered with parent moba-sim.v26; v26 is frozen at
//  dcb54cd7 (B5 recomputes 360474218ca774b9 there) and its own golden is tools/check_v26r_golden.mjs (version independent, --json) for B6.
//      B7 FROZEN SEMANTIC FILE PINS (TD-TAC-68 option B): the v25/v26 fingerprints never covered the deterministic-math files (they were only in
//         KNOWN_TRANSITIVE_GAPS), so each frozen version pins those files' semantic hash (same esbuild normalisation as the fingerprint, full sha256):
//         every pin must equal the file recomputed from git objects at the version's frozenAt, and — while any ruleset of that version is still in
//         MATCH_RULESETS — the working-tree file must equal the pin. A math change for v27 therefore has to go into a NEW file (copy on write).
// ============================================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { evaluateMobaIntegrationScope, inspectMobaIntegrationScope, CS_INTEGRATION_SOURCE_PATHS } from "./mobaIntegrationScope.mjs";

export const LEGACY_GOLDEN_SOURCE = "053fd582";
export const FROZEN_HISTORICAL_FINGERPRINTS = Object.freeze({ "moba-sim.v24": "9727c0b4ae8beb3d", "moba-sim.v23": "69237cce78edf2be", "moba-sim.v25": "15a8c67f3bcea44a", "moba-sim.v26": "360474218ca774b9",
  //  2026-12-05：v27 隨 Foundation 發布，凍結於 95dc8e64（由 git 物件重算＝91cef71dfc621472）。
  "moba-sim.v27": "91cef71dfc621472",
  //  2026-12-06：v29 凍結於 23266eb4（B/D 發布 main fe211c53＋MFR 的合併點；由 git 物件重算＝efc881e6d247816f）。未發布，凍結只為讓 v30 有固定的 parent。
  "moba-sim.v29": "efc881e6d247816f" });
/** B7 (TD-TAC-68 option B): semantic hash (esbuild-normalised, sha256 hex) of the math files each frozen version's fingerprint does NOT cover. */
export const FROZEN_SEMANTIC_FILE_PINS = Object.freeze({
  "moba-sim.v25": Object.freeze({
    "src/battle/moba/sim/detMath.js": "366584e5209da8347b6d7673c892ebebaae5bdacc866cd2ace02506d321bf6ca",
  }),
  "moba-sim.v26": Object.freeze({
    "src/battle/moba/sim/detMath.js": "366584e5209da8347b6d7673c892ebebaae5bdacc866cd2ace02506d321bf6ca",
    "src/battle/moba/sim/detHypot.js": "c9e3b5d8f3a653d3cc68567e53cfe4c736e8a5a67cd8f36f5a29a58bb3cb518b",
    "src/battle/moba/sim/simMathContext.js": "9e6b7c92bb0d638fef1ebd111306218c125380a57fae6dc452a61f21e0ba825b",
  }),
  //  v27（凍結於 95dc8e64）：三支數學檔在那個 commit 的語意雜湊與 v26 相同（由 git 物件重算）。
  "moba-sim.v27": Object.freeze({
    "src/battle/moba/sim/detMath.js": "366584e5209da8347b6d7673c892ebebaae5bdacc866cd2ace02506d321bf6ca",
    "src/battle/moba/sim/detHypot.js": "c9e3b5d8f3a653d3cc68567e53cfe4c736e8a5a67cd8f36f5a29a58bb3cb518b",
    "src/battle/moba/sim/simMathContext.js": "9e6b7c92bb0d638fef1ebd111306218c125380a57fae6dc452a61f21e0ba825b",
  }),
});
/** Registered successors of the historical v24 source. Adding a row needs an Owner-approved version (and its own legacy-golden evidence). */
export const REGISTERED_SUCCESSORS = Object.freeze({
  "moba-sim.v25": Object.freeze({
    fingerprint: "15a8c67f3bcea44a", registeredAt: "948fb192", base: LEGACY_GOLDEN_SOURCE, approval: "Owner 2026-11-23（C1 決定性數學核心）",
    changedSrc: Object.freeze(["src/LogicEngine.js", "src/battle/moba/matchAssembler.js", "src/battle/moba/sim/detMath.js", "src/featureFlags.js",
      "src/platform/contracts/matchRuleset.js", "src/platform/contracts/simulationVersion.js"]),
    //  C2：v25 凍結於 C1 HEAD eb28fbb9（指紋在那個 commit 由 git 物件重算）；它的逐 tick Golden 由那份匯出版錄製。
    frozenAt: "eb28fbb9", golden: "tools/check_c2_v25_golden.mjs",
  }),
  "moba-sim.v26": Object.freeze({
    fingerprint: "360474218ca774b9", registeredAt: "c3918f2b", base: LEGACY_GOLDEN_SOURCE, parent: "moba-sim.v25", approval: "Owner 2026-11-23（C2 跨引擎決定性）",
    //  相對 parent 凍結點 eb28fbb9 新增或修改的每一個 src 檔案（步進檢查只認這張表）。
    changedSrc: Object.freeze(["src/LogicEngine.js", "src/battle/moba/matchAssembler.js", "src/battle/moba/sim/detHypot.js", "src/battle/moba/sim/simMathContext.js",
      "src/gameData.js", "src/battle/moba/map/mobaTowerPlacement.js", "src/battle/moba/nav/mobaNavigation.js", "src/battle/moba/tactics/tacticExecV24.js",
      "src/battle/moba/items/itemsEngineRuntime.js", "src/featureFlags.js", "src/platform/contracts/matchRuleset.js", "src/platform/contracts/simulationVersion.js"]),
    //  Sprint 2A Recovery（契約 §2.1）：v26 凍結於 dcb54cd7（指紋在那個 commit 由 git 物件重算＝360474218ca774b9）；它的逐 tick Golden＝v26r 的 18 場
    //  （fixture tools/fixtures/v26r_golden_3fd86223.json；檢查器的 F2 不依目前版本，見 check_v26r_golden.mjs）。
    frozenAt: "dcb54cd7", golden: "tools/check_v26r_golden.mjs",
  }),
  "moba-sim.v27": Object.freeze({
    fingerprint: "91cef71dfc621472", registeredAt: "after 83ae9b02", base: LEGACY_GOLDEN_SOURCE, parent: "moba-sim.v26", approval: "Owner 2026-11-27（Sprint 2A Recovery 事前契約 r3 §2.1，有條件通過）",
    //  相對 parent 凍結點 dcb54cd7 新增或修改的每一個 src 檔案（步進檢查只認這張表）：v27 開版的三支，加上 Sprint 2A Recovery 第 0 階段
    //  （3e8d7ad0：戰績的玩法版本標記、落盤規則集無法沿用時不恢復）的 6 支——那 6 支都不是語意檔（不在 SIMULATION_SEMANTICS_FILES）。
    changedSrc: Object.freeze(["src/featureFlags.js", "src/platform/contracts/matchRuleset.js", "src/platform/contracts/simulationVersion.js",
      "src/AppShell.jsx", "src/battle/moba/resumeRulesetGuard.js", "src/platform/persistence/saveSlim.js", "src/platform/progress/rulesetTag.js",
      "src/platform/progress/settleMatchResult.js", "src/useLocalServer.js",
      //  第 2 階段（效能，逐位元等價；tools/s2ar/check_perf_equiv.mjs）：v27 專屬的安全路線／A*／每 tick 小兵計數（前三支是語意檔），
      //  det.v2 幾何預熱模組與它的觸發點（非語意檔；useLocalServer.js 已在上面）。
      "src/LogicEngine.js", "src/battle/moba/matchAssembler.js", "src/battle/moba/nav/mobaNavigation.js",
      "src/battle/moba/sim/prewarmDetGeometry.js", "src/screens/moba/MatchmakingScreen.jsx",
      //  2026-12-06 MOBA Product Release Phase 1（Owner 核准 B 賽後團隊決策回顧、D AI 教練正式發布；選擇性整合自 MFR a23d00ce）：
      //  7 支呈現層／觀測器檔案（都不在 SIMULATION_SEMANTICS_FILES，引擎不 import；featureFlags.js、useLocalServer.js 已在上面）。
      //  不是新版本：v27 的語意指紋 91cef71dfc621472 不變（tools/prr/check_bd_release_contract.mjs R2／R3／R7 獨立驗證）。
      "src/battle/battleResult.js", "src/battle/ui/BattleEndScreen.jsx", "src/battle/moba/tactics/teamReviewObserver.js",
      "src/battle/moba/tactics/teamReviewReport.js", "src/screens/moba/coachAdvice.js", "src/screens/moba/CoachAdvicePanel.jsx",
      "src/screens/moba/TacticScreenV20.jsx"]),
    //  2026-12-05：v27 隨 Foundation 發布凍結於 95dc8e64；它的逐 tick Golden＝在那個 commit 的乾淨樹上錄的 16 場
    //  （tools/fixtures/tdr_v27_golden_95dc8e64.json；tools/tdr/golden_v27.mjs --json）。
    frozenAt: "95dc8e64", golden: "tools/tdr/golden_v27.mjs",
  }),
  //  版本號 moba-sim.v28 保留給 Tactical Director Recovery 的研究候選（本機 dd09f79b，NO-GO，從未發布）⇒ 不登記、不重用。
  "moba-sim.v29": Object.freeze({
    fingerprint: "efc881e6d247816f", registeredAt: "MFR F0", base: LEGACY_GOLDEN_SOURCE, parent: "moba-sim.v27",
    approval: "Owner 2026-12-05（MOBA Modular Feature Recovery 長任務核准；事前契約 review/modular-feature-recovery/01_盤點與事前契約.md）——本機候選，未發布、旗標關閉",
    //  相對 parent 凍結點 95dc8e64 新增或修改的每一個 src 檔案（git diff 95dc8e64 -- src）。
    changedSrc: Object.freeze(["src/LogicEngine.js", "src/battle/battleResult.js", "src/battle/moba/matchAssembler.js",
      "src/battle/moba/tactics/teamReviewObserver.js", "src/battle/moba/tactics/teamReviewReport.js", "src/battle/ui/BattleEndScreen.jsx",
      "src/featureFlags.js", "src/platform/contracts/matchRuleset.js", "src/platform/contracts/simulationVersion.js", "src/useLocalServer.js",
      "src/screens/moba/coachAdvice.js", "src/screens/moba/CoachAdvicePanel.jsx", "src/screens/moba/TacticScreenV20.jsx"]),
    //  2026-12-06（Hero Revive v2）：v29 凍結於 23266eb4；它的逐 tick Golden＝在那個 commit 的乾淨樹上錄的 16 個計畫項目＋10 場復活規格
    //  （tools/fixtures/rv2_v29_golden_23266eb4.json；tools/rv2/golden_v29.mjs --json）。
    frozenAt: "23266eb4", golden: "tools/rv2/golden_v29.mjs",
  }),
  "moba-sim.v30": Object.freeze({
    fingerprint: "9f09fddf391df1ff", registeredAt: "rv2 F0（未凍結）", base: LEGACY_GOLDEN_SOURCE, parent: "moba-sim.v29",
    approval: "Owner 2026-12-06（MOBA Product Release & Hero Lifecycle Recovery Phase 2：heroRevive 新層版本，不重置冷卻＋清除上一個生命週期的負面狀態）——本機候選，未發布、旗標關閉",
    //  相對 parent 凍結點 23266eb4 新增或修改的每一個 src 檔案（git diff 23266eb4 -- src）。
    changedSrc: Object.freeze(["src/LogicEngine.js", "src/battle/moba/matchAssembler.js", "src/featureFlags.js",
      "src/platform/contracts/matchRuleset.js", "src/platform/contracts/simulationVersion.js",
      //  2026-12-06 Final Release（Owner 核准方案 B＋A）：TD-88 復活事件提示，4 支純呈現層檔案（都不在 SIMULATION_SEMANTICS_FILES，引擎不 import；
      //  指紋 9f09fddf391df1ff 不變；Replay 不新增欄位）。tools/rv2/check_revive_marks.mjs 驗證。
      "src/battle/moba/presentation/reviveEvents.js", "src/battle/moba/replay/replayPresentationSource.js",
      "src/battle/ui/BattleObserverHUD.jsx", "src/battle/ui/reviveMarks.css"]),
  }),
});
/** The registered chain of a version, current first (stops at an unknown parent). */
export function successorChain(version, successors = REGISTERED_SUCCESSORS) {
  const out = []; let v = version;
  while (v && successors[v] && !out.some((x) => x.version === v)) { out.push({ version: v, ...successors[v] }); v = successors[v].parent ?? null; }
  return out;
}

const gitIn = (root) => (...args) => execFileSync("git", ["--no-optional-locks", ...args], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });

/** Same algorithm as tools/check_simulation_version_gate.mjs fingerprintOf (esbuild whitespace/comment normalisation, sha256 per file). */
export async function fingerprintOfSources(sources) {
  const esbuild = await import("esbuild");
  const h = createHash("sha256");
  for (const [f, text] of sources) {
    h.update(f); h.update("\0");
    h.update(createHash("sha256").update(esbuild.transformSync(text, { loader: "js", minifyWhitespace: true, minifyIdentifiers: false, minifySyntax: false, legalComments: "none" }).code).digest("hex"));
    h.update("\n");
  }
  return h.digest("hex").slice(0, 16);
}
/** Semantic file list + fingerprint of a commit, from git objects only. */
export async function commitFingerprint(root, commit) {
  const git = gitIn(root);
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "esmo-vscope-")), "simulationVersion.mjs");
  fs.writeFileSync(tmp, git("show", `${commit}:src/platform/contracts/simulationVersion.js`));
  const SV = await import(pathToFileURL(tmp).href);
  const fp = await fingerprintOfSources(new Map(SV.SIMULATION_SEMANTICS_FILES.map((f) => [f, git("show", `${commit}:${f}`)])));
  return { commit, version: SV.MOBA_SIMULATION_VERSION, fingerprint: fp, registered: SV.SIMULATION_SEMANTICS_FINGERPRINTS[SV.MOBA_SIMULATION_VERSION], files: SV.SIMULATION_SEMANTICS_FILES.length };
}
/** B7: semantic hash of one file — the per-file inner hash of fingerprintOfSources (same esbuild normalisation), full sha256 hex. */
export async function semanticFileHash(text) {
  const esbuild = await import("esbuild");
  return createHash("sha256").update(esbuild.transformSync(text, { loader: "js", minifyWhitespace: true, minifyIdentifiers: false, minifySyntax: false, legalComments: "none" }).code).digest("hex");
}
/**
 * B7 (TD-TAC-68 option B): frozen semantic file pins. For every pinned version:
 *   · historical — the pin equals the file recomputed from git objects at the version's frozenAt (so a pin can't be made up);
 *   · current    — while any ruleset with that simVersion is still in MATCH_RULESETS ("active"), the working-tree file equals the pin.
 * `readFile(rel)` defaults to the working tree; the negative self-test passes a reader that returns a modified temporary copy (the repo file is
 * never touched). `activeVersions` defaults to the simVersions of the root's MATCH_RULESETS.
 */
export async function checkFrozenFilePins(root = process.cwd(), { pins = FROZEN_SEMANTIC_FILE_PINS, successors = REGISTERED_SUCCESSORS, readFile = null, activeVersions = null } = {}) {
  const git = gitIn(root);
  const read = readFile ?? ((rel) => fs.readFileSync(path.join(root, rel), "utf8"));
  let active = activeVersions;
  if (!active) {
    const RS = await import(pathToFileURL(path.join(root, "src/platform/contracts/matchRuleset.js")).href);
    active = [...new Set(Object.values(RS.MATCH_RULESETS).map((r) => r.simVersion))];
  }
  const rows = [];
  for (const [version, files] of Object.entries(pins)) {
    const frozenAt = successors[version]?.frozenAt ?? null, isActive = active.includes(version);
    for (const [file, pin] of Object.entries(files)) {
      let atFrozen = null, now = null, err = null;
      try { if (frozenAt) atFrozen = await semanticFileHash(git("show", `${frozenAt}:${file}`)); } catch (e) { err = `frozenAt: ${String(e.message ?? e).slice(0, 120)}`; }
      try { now = await semanticFileHash(read(file)); } catch (e) { err = `${err ? err + "; " : ""}now: ${String(e.message ?? e).slice(0, 120)}`; }
      const historicalOk = !!frozenAt && atFrozen === pin, currentOk = !isActive || now === pin;
      rows.push({ version, file, frozenAt, active: isActive, pin, atFrozen, now, historicalOk, currentOk, ok: historicalOk && currentOk, error: err });
    }
  }
  return { ok: rows.length > 0 && rows.every((r) => r.ok), rows, active };
}

let goldenCache = null;
const ancestorGoldenCache = new Map();
function runAncestorGolden(root, tool) {
  if (ancestorGoldenCache.has(tool)) return ancestorGoldenCache.get(tool);
  const r = spawnSync(process.execPath, [path.join(root, tool), "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
  let res; try { res = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { res = { ok: false, error: `exit ${r.status}: ${String(r.stderr).slice(-400)}` }; }
  ancestorGoldenCache.set(tool, res); return res;
}
function runLegacyGolden(root) {
  if (goldenCache) return goldenCache;
  const r = spawnSync(process.execPath, [path.join(root, "tools/check_c1_legacy_golden.mjs"), "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 });
  try { goldenCache = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { goldenCache = { ok: false, error: `exit ${r.status}: ${String(r.stderr).slice(-400)}` }; }
  return goldenCache;
}

//  Options exist only for the negative self-test (tools/check_c1_versioned_scope.mjs): a stubbed golden result and replacement registries. The defaults
//  are the real registries and the real golden run; the three historical gates never pass options.
export async function inspectVersionedScope(baseline, root = process.cwd(), { runGolden = true, goldenResult = null, ancestorGoldenResult = null, successors = REGISTERED_SUCCESSORS, frozen = FROZEN_HISTORICAL_FINGERPRINTS, filePins = FROZEN_SEMANTIC_FILE_PINS, readFile = null } = {}) {
  const direct = inspectMobaIntegrationScope(baseline, root);
  if (direct.ok) return { ok: true, mode: "identical", baseline, direct };
  const git = gitIn(root);
  // ── A ──
  const histChanged = git("diff", "--name-only", "-z", baseline, LEGACY_GOLDEN_SOURCE, "--", "src").split("\0").filter(Boolean);
  const A1 = evaluateMobaIntegrationScope({ changedPaths: histChanged });
  const hist = await commitFingerprint(root, LEGACY_GOLDEN_SOURCE);
  const A2 = hist.version === "moba-sim.v24" && hist.fingerprint === frozen["moba-sim.v24"] && hist.registered === hist.fingerprint;
  // ── B ──
  const SV = await import(pathToFileURL(path.join(root, "src/platform/contracts/simulationVersion.js")).href);
  const succ = successors[SV.MOBA_SIMULATION_VERSION] ?? null;
  const fpNow = await fingerprintOfSources(new Map(SV.SIMULATION_SEMANTICS_FILES.map((f) => [f, fs.readFileSync(path.join(root, f), "utf8")])));
  const B1 = !!succ && succ.base === LEGACY_GOLDEN_SOURCE && fpNow === succ.fingerprint && SV.SIMULATION_SEMANTICS_FINGERPRINTS[SV.MOBA_SIMULATION_VERSION] === succ.fingerprint;
  const curChanged = git("diff", "--name-only", "-z", LEGACY_GOLDEN_SOURCE, "--", "src").split("\0").filter(Boolean);
  const dirty = git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "src").split("\0").filter(Boolean);
  const chain = succ ? successorChain(SV.MOBA_SIMULATION_VERSION, successors) : [];
  const chainBroken = chain.length > 0 && chain[chain.length - 1].parent != null;         // a parent that is not registered
  const allowed = new Set(chain.flatMap((c) => c.changedSrc ?? []));
  const outsideCumulative = curChanged.filter((p) => !allowed.has(p) && !CS_INTEGRATION_SOURCE_PATHS.includes(p));
  const parent = chain[1] ?? null;
  let stepChanged = [], outsideStep = [];
  if (succ?.parent) {
    stepChanged = parent?.frozenAt ? git("diff", "--name-only", "-z", parent.frozenAt, "--", "src").split("\0").filter(Boolean) : ["(parent has no frozenAt)"];
    outsideStep = stepChanged.filter((p) => !(succ.changedSrc ?? []).includes(p) && !CS_INTEGRATION_SOURCE_PATHS.includes(p));
  }
  const outside = [...new Set([...outsideCumulative, ...outsideStep])];
  const B2 = !!succ && !chainBroken && outside.length === 0 && dirty.length === 0;
  const B3 = Object.entries(frozen).every(([v, fp]) => SV.SIMULATION_SEMANTICS_FINGERPRINTS[v] === fp);
  const golden = goldenResult ?? (runGolden ? runLegacyGolden(root) : { ok: false, skipped: true });
  const B4 = golden.ok === true;
  //  ── B5 / B6: ancestors (C2) ──
  const ancestors = chain.slice(1);
  const ancestorFp = [];
  for (const a of ancestors) {
    const h = a.frozenAt ? await commitFingerprint(root, a.frozenAt) : null;
    ancestorFp.push({ version: a.version, frozenAt: a.frozenAt ?? null, fingerprint: h?.fingerprint ?? null, ok: !!h && h.version === a.version && h.fingerprint === a.fingerprint && h.registered === a.fingerprint && frozen[a.version] === a.fingerprint });
  }
  const B5 = !chainBroken && ancestorFp.every((x) => x.ok);
  const ancestorGolden = ancestors.map((a) => ({ version: a.version, tool: a.golden ?? null, ...(a.golden ? (ancestorGoldenResult ?? (runGolden ? runAncestorGolden(root, a.golden) : { ok: false, skipped: true })) : { ok: false, error: "no golden registered" }) }));
  const B6 = ancestorGolden.every((g) => g.ok === true);
  //  ── B7: frozen semantic file pins (TD-TAC-68 option B) ──
  const pins = await checkFrozenFilePins(root, { pins: filePins, successors, readFile });
  const B7 = pins.ok;
  const ok = A1.ok && A2 && B1 && B2 && B3 && B4 && B5 && B6 && B7;
  return { ok, mode: ok ? "registeredSuccessor" : "fail", baseline,
    historical: { A1: A1.ok, baselineVsGoldenSource: { semanticChanges: A1.semanticChanges, unexpected: A1.unexpected }, A2, goldenSource: hist },
    current: { version: SV.MOBA_SIMULATION_VERSION, fingerprint: fpNow, B1, B2, chain: chain.map((c) => c.version), changedSinceGoldenSource: curChanged, changedSinceParent: stepChanged, outsideRegistered: outside, dirty, B3, B4, B5, B6, B7,
      filePins: pins.rows.map((r) => ({ version: r.version, file: r.file, active: r.active, ok: r.ok, historicalOk: r.historicalOk, currentOk: r.currentOk, error: r.error })),
      ancestors: { fingerprints: ancestorFp, golden: ancestorGolden.map((g) => ({ version: g.version, ok: g.ok, rows: g.rows?.map((r) => `${r.id}:${r.identical ? "same" : "DIFF@" + r.firstDifferentTick}`), error: g.error })) },
      golden: { ok: golden.ok, ticksCompared: golden.ticksCompared, rows: golden.rows?.map((r) => `${r.id}:${r.identical ? "same" : "DIFF@" + r.firstDifferentTick}`), error: golden.error } },
    direct: { ok: direct.ok, semanticChanges: direct.semanticChanges } };
}

/** Does a patch still apply to the tree of `commit` (git objects only, temporary index; the working tree and real index are untouched)? */
export function patchAppliesAt(root, patchPath, commit) {
  const idx = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "esmo-vscope-idx-")), "index");
  const env = { ...process.env, GIT_INDEX_FILE: idx };
  try {
    execFileSync("git", ["read-tree", commit], { cwd: root, env, stdio: "ignore" });
    execFileSync("git", ["apply", "--cached", "--check", patchPath], { cwd: root, env, stdio: "ignore" });
    return true;
  } catch { return false; }
}

//  E1（MOBA Modular Feature Recovery 契約 §7-1，2026-12-05）：v27 之後的規則集一律登記成「某個既有規則集＋恰好這些新層值」。
//  寫死規則集清單的歷史 Gate（layer_isolation_v24 I5、c1_isolation K1、c2_isolation I1）保留原本的字面清單，另外只接受這張表裡、
//  而且**逐欄驗證確實是這樣衍生**的規則集（derivedRulesets 不信任登記：from 的層＋addedLayers 必須逐鍵等於實際物件）。
export const REGISTERED_DERIVED_RULESETS = Object.freeze({
  "career.v29": Object.freeze({ from: "career.v20", simVersion: "moba-sim.v29", addedLayers: Object.freeze({ heroRevive: "v1" }) }),
  "balanceTool.v29": Object.freeze({ from: "balanceTool.v20", simVersion: "moba-sim.v29", addedLayers: Object.freeze({ heroRevive: "v1" }) }),
  "career.v29p": Object.freeze({ from: "career.v27", simVersion: "moba-sim.v29", addedLayers: Object.freeze({ taskCommit: "v19push" }) }),
  "balanceTool.v29p": Object.freeze({ from: "balanceTool.v27", simVersion: "moba-sim.v29", addedLayers: Object.freeze({ taskCommit: "v19push" }) }),
  "career.v30": Object.freeze({ from: "career.v20", simVersion: "moba-sim.v30", addedLayers: Object.freeze({ heroRevive: "v2" }) }),
  "balanceTool.v30": Object.freeze({ from: "balanceTool.v20", simVersion: "moba-sim.v30", addedLayers: Object.freeze({ heroRevive: "v2" }) }),
});
/** Verify every registered derived ruleset against the real MATCH_RULESETS. Returns { ok, ids (verified), problems }. */
export function derivedRulesets(MATCH_RULESETS, registry = REGISTERED_DERIVED_RULESETS) {
  const ids = [], problems = [];
  const J = (o) => JSON.stringify(o);
  for (const [id, d] of Object.entries(registry)) {
    const A = MATCH_RULESETS[d.from], B = MATCH_RULESETS[id];
    if (!A || !B) { problems.push(`${id}: missing ${!A ? d.from : id}`); continue; }
    const want = { ...A.layers, ...d.addedLayers };
    const keysOk = J(Object.keys(B.layers).sort()) === J(Object.keys(want).sort()) && Object.keys(want).every((k) => B.layers[k] === want[k]);
    const added = Object.keys(d.addedLayers).every((k) => !(k in A.layers) || A.layers[k] !== d.addedLayers[k]);
    const top = Object.keys(A).filter((k) => !["layers", "rulesetId", "simVersion", "releaseRequirements"].includes(k)).every((k) => J(A[k]) === J(B[k]));
    const reqOk = A.releaseRequirements.every((f) => B.releaseRequirements.includes(f));
    if (keysOk && added && top && reqOk && B.simVersion === d.simVersion && B.rulesetId === id) ids.push(id);
    else problems.push(`${id}: ${J({ keysOk, added, top, reqOk, sim: B.simVersion })}`);
  }
  //  any ruleset that is neither historical (≤ v27 / challenge) nor registered here is a problem for the callers to report
  return { ok: problems.length === 0, ids, problems };
}
