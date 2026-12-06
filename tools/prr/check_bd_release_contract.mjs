#!/usr/bin/env node
// ============================================================================
//  tools/prr/check_bd_release_contract.mjs — MOBA Product Release & Hero Lifecycle Recovery, Phase 1 (2026-12-06). Seconds.
//
//  The release contract for B (teamReview.v1) + D (coachAdvice.v1), selectively integrated from feature/moba-modular-feature-recovery
//  (a23d00ce) onto main 95dc8e64. Owner approval: only mobaTeamReviewV29 and mobaCoachAdviceV29 go on; revive (A), push commit (C) and
//  every tactic flag stay off; Career stays career.v20.
//
//   R1 flags: the two release flags are true; the 8 formal tactic flags are false; the A / C flags do not exist in this tree
//   R2 version: MOBA_SIMULATION_VERSION is still moba-sim.v27 and every registered fingerprint equals main 95dc8e64 (no new version)
//   R3 semantics: no SIMULATION_SEMANTICS_FILES entry differs from 95dc8e64 (git diff is empty), and the list itself is unchanged
//   R4 scope: src/ differs from 95dc8e64 only in the B/D allow-list (A/C/E code is not in this tree)
//   R5 ruleset: for all four flag combinations (B+D, B only, D only, all off) the live ruleset is career.v20 and deep-equals the main one
//   R6 setup: for every AI team × 2 seeds, buildLiveMatchSetup() gives the same setup hash under all four combinations (flags never
//      enter the setup); a persisted career.v20 match resumes under all four combinations
//   R7 wiring: the observer is attached at exactly one place, behind FEATURE_FLAGS.mobaTeamReviewV29 === true; the coach panel returns
//      null unless featureEnabled("mobaCoachAdviceV29"); the engine imports neither; neither file is a semantics file
//   R8 history: a result without teamReview renders 「本場未記錄」 (no numbers) only when the flag is on and the result is a MOBA tactic
//      result; teamReviewOf() of a missing / malformed review is null; the legacy MobaMatchReport never reads teamReview
//    node tools/prr/check_bd_release_contract.mjs
//
//  TD-86（Hero Revive v2 Final Release, 2026-12-06）：這是 **B/D 的歷史發布契約**，判定對象固定為已發布的樹 fe211c53（RELEASE），
//  不再讀目前的工作樹 ⇒ 之後任何分支跑它都會得到與發布當時相同的 8/8（標準、斷言、常數一字不改）。
//  做法：把 fe211c53 的 src/ 以 git archive 解到 repo 外的暫存資料夾（node_modules 用 junction），從那裡 import／讀檔；
//  git 比對改成 BASE..RELEASE 兩個 commit 之間（已發布的樹不可能有未提交的變更 ⇒ R3 的工作樹檢查改為「RELEASE 是 commit」恆成立）。
//  現役的 B/D 功能回歸（目前樹上的旗標、規則集不受 B/D 影響、接線、歷史戰報）另見 tools/prr/check_bd_feature_active.mjs。
// ============================================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = "95dc8e643fa4e7a69e50337353b81c5fcea8042f";
export const RELEASE = "fe211c53e03efc6e9e10a0602ddd6d7c1cae244f";
const git = (args) => execFileSync("git", args, { cwd: REPO, encoding: "utf8", maxBuffer: 64 << 20 });
//  Materialise the released tree once (marker = full SHA); never touches the repo.
const ROOT = path.join(os.tmpdir(), `esmo-bd-release-tree-${RELEASE.slice(0, 12)}`);
if (!fs.existsSync(path.join(ROOT, ".release-sha")) || fs.readFileSync(path.join(ROOT, ".release-sha"), "utf8") !== RELEASE) {
  fs.rmSync(ROOT, { recursive: true, force: true });   // our own temp folder only (outside the repo)
  fs.mkdirSync(ROOT, { recursive: true });
  const tar = path.join(ROOT, "..", `esmo-bd-release-tree-${RELEASE.slice(0, 12)}.tar`);
  execFileSync("git", ["archive", "--format=tar", "-o", tar, RELEASE, "src", "package.json"], { cwd: REPO });
  //  Windows: the bundled bsdtar (GNU tar from Git Bash reads "C:" as a remote host)
  const sysTar = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
  execFileSync(process.platform === "win32" && fs.existsSync(sysTar) ? sysTar : "tar", ["-xf", tar, "-C", ROOT]);
  fs.rmSync(tar, { force: true });
  fs.symlinkSync(fs.realpathSync(path.join(REPO, "node_modules")), path.join(ROOT, "node_modules"), "junction");
  fs.writeFileSync(path.join(ROOT, ".release-sha"), RELEASE);
}
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + String(info).slice(0, 700) : ""}`); };
const J = (o) => JSON.stringify(o);

export const RELEASE_FLAGS = Object.freeze(["mobaTeamReviewV29", "mobaCoachAdviceV29"]);
export const FORMAL_TACTIC_FLAGS = Object.freeze(["mobaTacticalDirectorV21", "mobaChallengeV21", "mobaJungleV22", "mobaSafeRouteV23", "mobaTacticExecV24", "mobaDetMathV25", "mobaDetMathV26", "mobaTacticExecV27"]);
export const NOT_IN_RELEASE = Object.freeze(["mobaHeroReviveV29", "mobaPushCommitV29"]);
export const SRC_ALLOW = Object.freeze([
  "src/featureFlags.js", "src/battle/battleResult.js", "src/battle/ui/BattleEndScreen.jsx", "src/useLocalServer.js", "src/screens/moba/TacticScreenV20.jsx",
  "src/battle/moba/tactics/teamReviewObserver.js", "src/battle/moba/tactics/teamReviewReport.js", "src/screens/moba/coachAdvice.js", "src/screens/moba/CoachAdvicePanel.jsx",
]);
export const COMBOS = Object.freeze({ "B+D": [true, true], "B": [true, false], "D": [false, true], "off": [false, false] });

const [FF, SV, LMS, RS, MS, RG, R, AI] = await Promise.all([
  imp("src/featureFlags.js"), imp("src/platform/contracts/simulationVersion.js"), imp("src/battle/moba/liveMatchSetup.js"),
  imp("src/platform/contracts/matchRuleset.js"), imp("src/platform/contracts/matchSetup.js"), imp("src/battle/moba/resumeRulesetGuard.js"),
  imp("src/battle/moba/tactics/teamReviewReport.js"), imp("src/platform/competition/aiTeams.js")]);
const F = FF.FEATURE_FLAGS;
const flagsOf = (combo) => ({ ...F, mobaTeamReviewV29: COMBOS[combo][0], mobaCoachAdviceV29: COMBOS[combo][1] });

// R1
ck(`R1 旗標：${RELEASE_FLAGS.join("、")} 為 true；8 個正式戰術旗標為 false；${NOT_IN_RELEASE.join("、")} 不在本樹`,
  RELEASE_FLAGS.every((f) => F[f] === true) && FORMAL_TACTIC_FLAGS.every((f) => F[f] === false) && NOT_IN_RELEASE.every((f) => !(f in F)),
  J({ release: RELEASE_FLAGS.map((f) => F[f]), tactic: FORMAL_TACTIC_FLAGS.map((f) => F[f]), absent: NOT_IN_RELEASE.map((f) => !(f in F)) }));

// R2
const baseSV = git(["show", `${BASE}:src/platform/contracts/simulationVersion.js`]);
const curSV = fs.readFileSync(path.join(ROOT, "src/platform/contracts/simulationVersion.js"), "utf8");
ck("R2 版本：MOBA_SIMULATION_VERSION 仍是 moba-sim.v27；simulationVersion.js 與 main 逐位元相同（沒有新版本、沒有改指紋）",
  SV.MOBA_SIMULATION_VERSION === "moba-sim.v27" && baseSV === curSV && SV.SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v27"] === "91cef71dfc621472",
  J({ version: SV.MOBA_SIMULATION_VERSION, sameFile: baseSV === curSV }));

// R3
const semDiff = git(["diff", "--name-only", BASE, RELEASE, "--", ...SV.SIMULATION_SEMANTICS_FILES]).trim();
const semWork = git(["cat-file", "-t", RELEASE]).trim() === "commit" ? "" : "RELEASE is not a commit";
ck(`R3 語意檔：${SV.SIMULATION_SEMANTICS_FILES.length} 支與 main 相同（commit 與工作樹都沒有差異）`, semDiff === "" && semWork === "", J({ semDiff, semWork }));

// R4
const changed = git(["diff", "--name-only", BASE, RELEASE, "--", "src"]).split("\n").filter(Boolean);
const untracked = [];
const outside = [...changed, ...untracked].filter((f) => !SRC_ALLOW.includes(f));
ck(`R4 範圍：src/ 與 main 的差異只在 B／D 允許清單（${changed.length} 支）`, outside.length === 0 && changed.length > 0, J({ changed, outside }));

// R5
const mainRuleset = RS.resolveRulesetForMode({ mode: LMS.LIVE_RULESET_MODE, flags: Object.fromEntries(Object.entries(F).filter(([k]) => !RELEASE_FLAGS.includes(k))) });
const r5 = Object.keys(COMBOS).map((c) => { const r = LMS.resolveLiveRuleset({ flags: flagsOf(c), dev: null, allowTool: false }); return { c, id: r.ruleset?.rulesetId, src: r.source, same: J(r.ruleset) === J(mainRuleset) }; });
ck("R5 規則集：四種旗標組合（B+D／只 B／只 D／全關）的正式規則集都是 career.v20，且與不帶這兩個旗標時逐欄相同",
  mainRuleset.rulesetId === "career.v20" && r5.every((x) => x.id === "career.v20" && x.src === "flags" && x.same), J(r5));

// R6
const { INITIAL_PLAYERS } = await imp("src/data/players.js");
const starters = INITIAL_PLAYERS.map((p) => ({ ...p, stats: { ...p.stats } }));
let r6n = 0; const r6bad = [];
for (const team of AI.AI_TEAMS) for (const seed of [101, 6527]) {
  const hashes = Object.keys(COMBOS).map((c) => {
    const flags = flagsOf(c); const ruleset = LMS.resolveLiveRuleset({ flags }).ruleset;
    const s = LMS.buildLiveMatchSetup({ opts: { seed, opponentId: team.id, mode: "moba" }, profile: { players: starters }, heroProgress: {}, ruleset, flags, opponentTeam: AI.aiTeamById(team.id), seed, seedSource: "session" });
    return s.ok ? MS.matchSetupHash(s.setup) : `ERR ${J(s.errors).slice(0, 120)}`;
  });
  r6n++; if (new Set(hashes).size !== 1 || String(hashes[0]).startsWith("ERR")) r6bad.push({ team: team.id, seed, hashes });
}
const resume = Object.keys(COMBOS).map((c) => ({ c, ...RG.resumeRulesetVerdict({ persisted: JSON.parse(J(mainRuleset)), flags: flagsOf(c) }) }));
ck(`R6 setup：${AI.AI_TEAMS.length} 支 AI 隊伍 × 2 seeds，四種組合的 setup 雜湊相同（${r6n} 組）；進行中的 career.v20 比賽在四種組合下都可恢復`,
  r6bad.length === 0 && r6n === AI.AI_TEAMS.length * 2 && resume.every((x) => x.ok && x.rulesetId === "career.v20"), J({ bad: r6bad.slice(0, 3), resume: resume.map((x) => `${x.c}:${x.ok}:${x.code}`) }));

// R7
const strip = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const uls = strip("src/useLocalServer.js");
const attachOk = /if \(FEATURE_FLAGS\.mobaTeamReviewV29 === true\) attachTeamReview\(eng\);/.test(uls) && (uls.match(/attachTeamReview\(/g) ?? []).length === 1;
const otherAttach = git(["grep", "-l", "attachTeamReview(", RELEASE, "--", "src"]).split("\n").filter(Boolean).map((f) => f.replace(`${RELEASE}:`, "")).filter((f) => !["src/useLocalServer.js", "src/battle/moba/tactics/teamReviewObserver.js"].includes(f));
const panelGuard = /if \(!featureEnabled\("mobaCoachAdviceV29"\)\) return null;/.test(strip("src/screens/moba/CoachAdvicePanel.jsx"));
const engine = strip("src/LogicEngine.js");
const newFiles = SRC_ALLOW.slice(5);
ck("R7 接線：觀測器只在 useLocalServer 一處、旗標為 true 時掛上；教練面板旗標關閉時 return null；引擎不 import 兩者；四支新檔都不是語意檔",
  attachOk && otherAttach.length === 0 && panelGuard && !/teamReview|coachAdvice/.test(engine) && newFiles.every((f) => !SV.SIMULATION_SEMANTICS_FILES.includes(f)),
  J({ attachOk, otherAttach, panelGuard }));

// R8
const bes = strip("src/battle/ui/BattleEndScreen.jsx");
const unrecorded = /if \(!rv\) \{\s*if \(!featureEnabled\("mobaTeamReviewV29"\) \|\| !result\.tacticExecution\) return null;[\s\S]{0,400}data-testid="team-review-unrecorded"[^>]*>本場未記錄/.test(bes);
const nullish = [undefined, null, {}, { blue: null }, { v: "x" }].map((x) => R.teamReviewOf(x, "blue"));
const legacy = strip("src/platform/ui/MobaFlowScreens.jsx");
ck("R8 歷史戰報：沒有回顧資料時，旗標開且是 MOBA 戰術結果才顯示「本場未記錄」（不帶數字）；teamReviewOf 遇到缺漏回 null；舊版 MobaMatchReport 不讀 teamReview",
  unrecorded && nullish.every((x) => x === null) && !/teamReview/.test(legacy), J({ unrecorded, nullish }));

const pass = results.filter(Boolean).length;
console.log(`check_bd_release_contract（歷史發布樹 ${RELEASE.slice(0, 8)}）：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
