#!/usr/bin/env node
// ============================================================================
//  tools/prr/check_bd_feature_active.mjs — TD-86 (Hero Revive v2 Final Release, 2026-12-06). Seconds.
//
//  The **active** regression of the released B (teamReview.v1) + D (coachAdvice.v1) features on the CURRENT working tree. It keeps the
//  acceptance standard of the historical release contract (tools/prr/check_bd_release_contract.mjs, pinned to fe211c53) for everything that
//  is about B/D itself, and drops only what was about that one release tree (simulation version = v27, src diff = the B/D allow-list),
//  because a later release legitimately changes those:
//
//   A1 flags: mobaTeamReviewV29 and mobaCoachAdviceV29 are true; the B/D files exist                     (R1, B/D part)
//   A2 ruleset: for all four B/D combinations the live ruleset equals the one resolved with the B/D flags removed — whatever version
//      the tree releases (B/D never choose the ruleset)                                                    (R5, version-independent)
//   A3 setup: for every AI team × 2 seeds the setup hash is the same under all four combinations; a persisted match of the current live
//      ruleset resumes under all four combinations                                                         (R6, version-independent)
//   A4 wiring: observer attached at exactly one place behind FEATURE_FLAGS.mobaTeamReviewV29 === true; coach panel returns null unless
//      featureEnabled("mobaCoachAdviceV29"); the engine imports neither; no B/D file is a semantics file   (R7, unchanged)
//   A5 history: a result without teamReview renders 「本場未記錄」 only when the flag is on and it is a MOBA tactic result; teamReviewOf()
//      of a missing / malformed review is null; the legacy MobaMatchReport never reads teamReview          (R8, unchanged)
//  Report only (never a failure): which B/D files differ from the released tree fe211c53 (TD-84 governs registering them).
//    node tools/prr/check_bd_feature_active.mjs
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RELEASED = "fe211c53e03efc6e9e10a0602ddd6d7c1cae244f";
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 });
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + String(info).slice(0, 700) : ""}`); };
const J = (o) => JSON.stringify(o);

export const BD_FLAGS = Object.freeze(["mobaTeamReviewV29", "mobaCoachAdviceV29"]);
export const BD_FILES = Object.freeze([
  "src/battle/battleResult.js", "src/battle/ui/BattleEndScreen.jsx", "src/useLocalServer.js", "src/screens/moba/TacticScreenV20.jsx",
  "src/battle/moba/tactics/teamReviewObserver.js", "src/battle/moba/tactics/teamReviewReport.js", "src/screens/moba/coachAdvice.js", "src/screens/moba/CoachAdvicePanel.jsx",
]);
const COMBOS = Object.freeze({ "B+D": [true, true], "B": [true, false], "D": [false, true], "off": [false, false] });

const [FF, SV, LMS, RS, MS, RG, R, AI] = await Promise.all([
  imp("src/featureFlags.js"), imp("src/platform/contracts/simulationVersion.js"), imp("src/battle/moba/liveMatchSetup.js"),
  imp("src/platform/contracts/matchRuleset.js"), imp("src/platform/contracts/matchSetup.js"), imp("src/battle/moba/resumeRulesetGuard.js"),
  imp("src/battle/moba/tactics/teamReviewReport.js"), imp("src/platform/competition/aiTeams.js")]);
const F = FF.FEATURE_FLAGS;
const flagsOf = (combo) => ({ ...F, mobaTeamReviewV29: COMBOS[combo][0], mobaCoachAdviceV29: COMBOS[combo][1] });

// A1
ck(`A1 旗標：${BD_FLAGS.join("、")} 為 true；B/D 的 ${BD_FILES.length} 支檔案都存在`,
  BD_FLAGS.every((f) => F[f] === true) && BD_FILES.every((f) => fs.existsSync(path.join(ROOT, f))), J({ flags: BD_FLAGS.map((f) => F[f]) }));

// A2
const noBD = Object.fromEntries(Object.entries(F).filter(([k]) => !BD_FLAGS.includes(k)));
const mainRuleset = RS.resolveRulesetForMode({ mode: LMS.LIVE_RULESET_MODE, flags: noBD });
const a2 = Object.keys(COMBOS).map((c) => { const r = LMS.resolveLiveRuleset({ flags: flagsOf(c), dev: null, allowTool: false }); return { c, id: r.ruleset?.rulesetId, src: r.source, same: J(r.ruleset) === J(mainRuleset) }; });
ck(`A2 規則集：四種 B/D 組合的正式規則集都與拿掉 B/D 旗標時逐欄相同（目前＝${mainRuleset?.rulesetId}）`,
  !!mainRuleset?.rulesetId && a2.every((x) => x.id === mainRuleset.rulesetId && x.src === "flags" && x.same), J(a2));

// A3
const { INITIAL_PLAYERS } = await imp("src/data/players.js");
const starters = INITIAL_PLAYERS.map((p) => ({ ...p, stats: { ...p.stats } }));
let a3n = 0; const a3bad = [];
for (const team of AI.AI_TEAMS) for (const seed of [101, 6527]) {
  const hashes = Object.keys(COMBOS).map((c) => {
    const flags = flagsOf(c); const ruleset = LMS.resolveLiveRuleset({ flags }).ruleset;
    const s = LMS.buildLiveMatchSetup({ opts: { seed, opponentId: team.id, mode: "moba" }, profile: { players: starters }, heroProgress: {}, ruleset, flags, opponentTeam: AI.aiTeamById(team.id), seed, seedSource: "session" });
    return s.ok ? MS.matchSetupHash(s.setup) : `ERR ${J(s.errors).slice(0, 120)}`;
  });
  a3n++; if (new Set(hashes).size !== 1 || String(hashes[0]).startsWith("ERR")) a3bad.push({ team: team.id, seed, hashes });
}
const resume = Object.keys(COMBOS).map((c) => ({ c, ...RG.resumeRulesetVerdict({ persisted: JSON.parse(J(mainRuleset)), flags: flagsOf(c) }) }));
ck(`A3 setup：${AI.AI_TEAMS.length} 支 AI 隊伍 × 2 seeds，四種 B/D 組合的 setup 雜湊相同（${a3n} 組）；進行中的 ${mainRuleset?.rulesetId} 比賽在四種組合下都可恢復`,
  a3bad.length === 0 && a3n === AI.AI_TEAMS.length * 2 && resume.every((x) => x.ok && x.rulesetId === mainRuleset.rulesetId), J({ bad: a3bad.slice(0, 3), resume: resume.map((x) => `${x.c}:${x.ok}:${x.code}`) }));

// A4
const strip = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const uls = strip("src/useLocalServer.js");
const attachOk = /if \(FEATURE_FLAGS\.mobaTeamReviewV29 === true\) attachTeamReview\(eng\);/.test(uls) && (uls.match(/attachTeamReview\(/g) ?? []).length === 1;
const otherAttach = git(["grep", "-l", "attachTeamReview(", "--", "src"]).split("\n").filter(Boolean).filter((f) => !["src/useLocalServer.js", "src/battle/moba/tactics/teamReviewObserver.js"].includes(f));
const panelGuard = /if \(!featureEnabled\("mobaCoachAdviceV29"\)\) return null;/.test(strip("src/screens/moba/CoachAdvicePanel.jsx"));
const engine = strip("src/LogicEngine.js");
const newFiles = BD_FILES.slice(4);
ck("A4 接線：觀測器只在 useLocalServer 一處、旗標為 true 時掛上；教練面板旗標關閉時 return null；引擎不 import 兩者；四支 B/D 新檔都不是語意檔",
  attachOk && otherAttach.length === 0 && panelGuard && !/teamReview|coachAdvice/.test(engine) && newFiles.every((f) => !SV.SIMULATION_SEMANTICS_FILES.includes(f)),
  J({ attachOk, otherAttach, panelGuard }));

// A5
const bes = strip("src/battle/ui/BattleEndScreen.jsx");
const unrecorded = /if \(!rv\) \{\s*if \(!featureEnabled\("mobaTeamReviewV29"\) \|\| !result\.tacticExecution\) return null;[\s\S]{0,400}data-testid="team-review-unrecorded"[^>]*>本場未記錄/.test(bes);
const nullish = [undefined, null, {}, { blue: null }, { v: "x" }].map((x) => R.teamReviewOf(x, "blue"));
const legacy = strip("src/platform/ui/MobaFlowScreens.jsx");
ck("A5 歷史戰報：沒有回顧資料時，旗標開且是 MOBA 戰術結果才顯示「本場未記錄」（不帶數字）；teamReviewOf 遇到缺漏回 null；舊版 MobaMatchReport 不讀 teamReview",
  unrecorded && nullish.every((x) => x === null) && !/teamReview/.test(legacy), J({ unrecorded, nullish }));

// report only
const drift = git(["diff", "--name-only", RELEASED, "--", ...BD_FILES]).split("\n").filter(Boolean);
console.log(`ℹ 只報告：B/D 檔案相對已發布樹 ${RELEASED.slice(0, 8)} 的差異 ${drift.length} 支${drift.length ? "：" + drift.join("、") : ""}；目前版本 ${SV.MOBA_SIMULATION_VERSION}`);

const pass = results.filter(Boolean).length;
console.log(`check_bd_feature_active：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
