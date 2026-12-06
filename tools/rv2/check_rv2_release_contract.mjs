#!/usr/bin/env node
// ============================================================================
//  tools/rv2/check_rv2_release_contract.mjs — Hero Revive v2 Final Release contract (2026-12-06). Seconds.
//  Contract: review/product-release-hero-lifecycle/07_Final_Release_事前登記.md §7.
//
//  The release = main (B/D already released at fe211c53) + Hero Revive v2 (moba-sim.v30, career.v30) with ONLY mobaHeroReviveV30 turned on.
//   R1 flags: mobaTeamReviewV29, mobaCoachAdviceV29, mobaHeroReviveV30 true; mobaHeroReviveV29, mobaPushCommitV29 and the 8 formal tactic
//      flags false
//   R2 version: MOBA_SIMULATION_VERSION = moba-sim.v30; the fingerprint recomputed from git objects at HEAD = 9f09fddf391df1ff = registered;
//      every fingerprint registered at fe211c53 is unchanged; v29 = efc881e6d247816f (frozen)
//   R3 frozen semantics: every SIMULATION_SEMANTICS_FILES entry is identical to the frozen candidate df0f37fb (commit and working tree)
//   R4 scope: src/ differs from fe211c53 only in files registered for moba-sim.v29 / v30 (tools/lib/mobaVersionedScope.mjs) and no B/D file
//      differs from fe211c53; no untracked src files
//   R5 ruleset: the live ruleset is career.v30 (heroRevive v2, source flags); with mobaHeroReviveV30 off it falls back to career.v20
//   R6 resume: a persisted match of every registered career.* ruleset (career.v20 = every in-progress production match) resumes under the
//      release flags AS ITSELF (no upgrade to v30)
//   R7 new matches: for every AI team × 2 seeds the live setup is career.v30 and the assembled engine runs heroRevive v2 (_reviveV30);
//      with mobaHeroReviveV30 off the same inputs give career.v20 and no revive layer
//    node tools/rv2/check_rv2_release_contract.mjs
//    node tools/rv2/check_rv2_release_contract.mjs --dev-flags=mobaHeroReviveV30   (in-memory flag override; prints RESULT=DEV_ONLY, exit 3)
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const RELEASED_MAIN = "fe211c53e03efc6e9e10a0602ddd6d7c1cae244f";
export const FROZEN_CANDIDATE = "df0f37fb";
export const V30_FP = "9f09fddf391df1ff", V29_FP = "efc881e6d247816f";
export const RELEASE_FLAGS = Object.freeze(["mobaTeamReviewV29", "mobaCoachAdviceV29", "mobaHeroReviveV30"]);
export const OFF_FLAGS = Object.freeze(["mobaHeroReviveV29", "mobaPushCommitV29", "mobaTacticalDirectorV21", "mobaChallengeV21", "mobaJungleV22", "mobaSafeRouteV23",
  "mobaTacticExecV24", "mobaDetMathV25", "mobaDetMathV26", "mobaTacticExecV27"]);
const BD_FILES = ["src/battle/battleResult.js", "src/battle/ui/BattleEndScreen.jsx", "src/useLocalServer.js", "src/screens/moba/TacticScreenV20.jsx",
  "src/battle/moba/tactics/teamReviewObserver.js", "src/battle/moba/tactics/teamReviewReport.js", "src/screens/moba/coachAdvice.js", "src/screens/moba/CoachAdvicePanel.jsx"];
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 });
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + String(info).slice(0, 700) : ""}`); };
const J = (o) => JSON.stringify(o);
const DEV = (process.argv.find((x) => x.startsWith("--dev-flags=")) ?? "").slice(12).split(",").filter(Boolean);

const [FF, SV, LMS, RS, RG, AI, VS, MA, MAD] = await Promise.all([
  imp("src/featureFlags.js"), imp("src/platform/contracts/simulationVersion.js"), imp("src/battle/moba/liveMatchSetup.js"), imp("src/platform/contracts/matchRuleset.js"),
  imp("src/battle/moba/resumeRulesetGuard.js"), imp("src/platform/competition/aiTeams.js"), imp("tools/lib/mobaVersionedScope.mjs"),
  imp("src/battle/moba/matchAssembler.js"), imp("src/battle/moba/matchAssemblerDeps.js")]);
const F = { ...FF.FEATURE_FLAGS, ...Object.fromEntries(DEV.map((k) => [k, true])) };
const offV30 = { ...F, mobaHeroReviveV30: false };

// R1
ck(`R1 旗標：${RELEASE_FLAGS.join("、")} 為 true；${OFF_FLAGS.length} 個旗標（舊復活 v29、推進承諾、8 個正式戰術）為 false`,
  RELEASE_FLAGS.every((f) => F[f] === true) && OFF_FLAGS.every((f) => F[f] === false), J({ on: RELEASE_FLAGS.map((f) => `${f}:${F[f]}`), offBad: OFF_FLAGS.filter((f) => F[f] !== false) }));

// R2
const head = await VS.commitFingerprint(ROOT, "HEAD");
const fpAt = (text) => Object.fromEntries([...text.matchAll(/"(moba-sim\.v\d+)":\s*"([0-9a-f]{16})"/g)].map((m) => [m[1], m[2]]));
const mainFp = fpAt(git("show", `${RELEASED_MAIN}:src/platform/contracts/simulationVersion.js`)), curFp = SV.SIMULATION_SEMANTICS_FINGERPRINTS;
const changedOld = Object.entries(mainFp).filter(([v, h]) => curFp[v] !== h);
ck(`R2 版本：moba-sim.v30，HEAD 由 git 物件重算的指紋＝${V30_FP}＝登記值；fe211c53 已登記的 ${Object.keys(mainFp).length} 個指紋都沒變；v29＝${V29_FP}`,
  SV.MOBA_SIMULATION_VERSION === "moba-sim.v30" && head?.version === "moba-sim.v30" && head?.fingerprint === V30_FP && curFp["moba-sim.v30"] === V30_FP && changedOld.length === 0 && curFp["moba-sim.v29"] === V29_FP,
  J({ version: SV.MOBA_SIMULATION_VERSION, head: head && { v: head.version, fp: head.fingerprint, reg: head.registered }, changedOld }));

// R3
const semCommit = git("diff", "--name-only", FROZEN_CANDIDATE, "HEAD", "--", ...SV.SIMULATION_SEMANTICS_FILES).trim();
const semWork = git("status", "--porcelain", "--", ...SV.SIMULATION_SEMANTICS_FILES).trim();
ck(`R3 凍結：${SV.SIMULATION_SEMANTICS_FILES.length} 支語意檔與凍結候選 ${FROZEN_CANDIDATE} 逐位元相同（commit 與工作樹）`, semCommit === "" && semWork === "", J({ semCommit, semWork }));

// R4
const allowed = new Set(["moba-sim.v29", "moba-sim.v30"].flatMap((v) => VS.REGISTERED_SUCCESSORS[v]?.changedSrc ?? []));
const changed = git("diff", "--name-only", RELEASED_MAIN, "--", "src").split("\n").filter(Boolean);
const untracked = git("ls-files", "--others", "--exclude-standard", "--", "src").split("\n").filter(Boolean);
const outside = [...changed.filter((f) => !allowed.has(f)), ...untracked];
const bdDrift = git("diff", "--name-only", RELEASED_MAIN, "--", ...BD_FILES).split("\n").filter(Boolean);
ck(`R4 範圍：src 相對 fe211c53 只改 v29／v30 登記的檔案（${changed.length} 支）；B/D 的 ${BD_FILES.length} 支與已發布版本相同；沒有未追蹤的 src`,
  outside.length === 0 && bdDrift.length === 0 && changed.length > 0, J({ changed, outside, bdDrift }));

// R5
const live = LMS.resolveLiveRuleset({ flags: F, dev: null, allowTool: false }), back = LMS.resolveLiveRuleset({ flags: offV30, dev: null, allowTool: false });
ck("R5 規則集：正式解析＝career.v30（heroRevive v2，來源為旗標）；關掉 mobaHeroReviveV30 時退回 career.v20",
  live.ruleset?.rulesetId === "career.v30" && live.source === "flags" && live.ruleset?.layers?.heroRevive === "v2" && J(live.ruleset) === J(RS.MATCH_RULESETS["career.v30"])
    && back.ruleset?.rulesetId === "career.v20" && J(back.ruleset) === J(RS.MATCH_RULESETS["career.v20"]),
  J({ live: [live.ruleset?.rulesetId, live.source, live.ruleset?.layers?.heroRevive], back: back.ruleset?.rulesetId }));

// R6
const careerIds = Object.keys(RS.MATCH_RULESETS).filter((id) => id.startsWith("career."));
const r6 = careerIds.map((id) => ({ id, ...RG.resumeRulesetVerdict({ persisted: JSON.parse(J(RS.MATCH_RULESETS[id])), flags: F }) }));
const asItself = r6.map((x) => ({ id: x.id, ok: x.ok, as: LMS.resolveLiveRuleset({ flags: F, persisted: JSON.parse(J(RS.MATCH_RULESETS[x.id])), dev: null, allowTool: false }).ruleset?.rulesetId }));
ck(`R6 恢復：已落盤的 ${careerIds.length} 個 career 規則集（含 career.v20＝正式站所有進行中比賽）在發布旗標下都可恢復，且維持原規則集、不升級為 v30`,
  careerIds.includes("career.v20") && r6.every((x) => x.ok && x.rulesetId === x.id) && asItself.every((x) => x.as === x.id), J(asItself));

// R7
const { INITIAL_PLAYERS } = await imp("src/data/players.js");
const { MOBA_TACTICS } = await imp("src/platform/contracts/MobaTacticConfig.js");
const starters = INITIAL_PLAYERS.map((p) => ({ ...p, stats: { ...p.stats } }));
//  The production path always carries a blue tactic: TacticScreenV20 starts at "m1" and AppShell passes the applied tactic (or the persisted
//  config.tactic on resume) ⇒ the match layer — which also carries heroRevive into configureMatch — is always on (TD-87 documents the coupling).
const UI_TACTIC = MOBA_TACTICS.find((t) => t.tacticId === "m1");
const build = (flags, team, seed, tactic = UI_TACTIC) => {
  const ruleset = LMS.resolveLiveRuleset({ flags }).ruleset;
  const s = LMS.buildLiveMatchSetup({ opts: { seed, opponentId: team.id, mode: "moba", ...(tactic ? { tactic: JSON.parse(J(tactic)) } : {}) }, profile: { players: starters }, heroProgress: {}, ruleset, flags, opponentTeam: AI.aiTeamById(team.id), seed, seedSource: "session" });
  if (!s.ok) return { err: J(s.errors).slice(0, 120) };
  const a = MA.assembleMatch(s.setup, MAD.sharedMatchAssemblerDeps());
  return { rs: s.setup.ruleset?.rulesetId, sim: s.setup.ruleset?.simVersion, v30: !!a.engine?._reviveV30, v29: !!a.engine?._reviveV29, ok: !!a.ok };
};
const r7 = [];
for (const team of AI.AI_TEAMS) for (const seed of [101, 6527]) r7.push({ team: team.id, seed, on: build(F, team, seed), off: build(offV30, team, seed) });
const r7bad = r7.filter((x) => !(x.on.ok && x.on.rs === "career.v30" && x.on.sim === "moba-sim.v30" && x.on.v30 && x.off.ok && x.off.rs === "career.v20" && !x.off.v30 && !x.off.v29));
ck(`R7 新對局：${AI.AI_TEAMS.length} 支 AI 隊伍 × 2 seeds 的正式 setup 都是 career.v30／moba-sim.v30，組裝後引擎走復活 v2；關掉旗標時是 career.v20、沒有復活層（${r7.length} 組）`,
  !!UI_TACTIC && r7.length === AI.AI_TEAMS.length * 2 && r7bad.length === 0, J({ tactic: UI_TACTIC?.tacticId, bad: r7bad.slice(0, 2) }));
//  R7b: the coupling stated as a fact (TD-87): heroRevive is handed to the engine by configureMatch, which runs only when the setup has a blue
//  tactic. The production UI never starts a match without one (asserted on the source: the tactic screen's default and AppShell's onNext).
const noTactic = build(F, AI.AI_TEAMS[0], 101, null);
const tsrc = fs.readFileSync(path.join(ROOT, "src/screens/moba/TacticScreenV20.jsx"), "utf8"), app = fs.readFileSync(path.join(ROOT, "src/AppShell.jsx"), "utf8");
const uiAlways = /const \[sel, setSel\] = useState\("m1"\);/.test(tsrc) && /onNext=\{\(\) => onNext && onNext\(applied,/.test(tsrc) && /setActiveMatchContext\(\{ phase: "loading", config: \{ tactic: t,/.test(app);
ck("R7b 依附關係（TD-87）：沒有藍方戰術的 setup 不會把 heroRevive 交給引擎；正式 UI 一定帶戰術（戰術頁預設 m1、AppShell 把 applied 戰術落盤並帶進開局）",
  noTactic.ok && noTactic.rs === "career.v30" && noTactic.v30 === false && uiAlways, J({ noTactic, uiAlways }));

const pass = results.filter(Boolean).length;
if (DEV.length) { console.log(`check_rv2_release_contract：${pass}/${results.length}（記憶體覆寫旗標 ${DEV.join(",")}，不是發布判定）RESULT=DEV_ONLY`); process.exit(3); }
console.log(`check_rv2_release_contract：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
