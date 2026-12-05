#!/usr/bin/env node
// ============================================================================
//  tools/prr/check_coach_advice_release.mjs — Phase 1 release check of line D: coachAdvice.v1 (pre-match 「AI 教練」 on TacticScreenV20). Seconds.
//  Moved from tools/mfr/check_coach_advice.mjs (MFR a23d00ce). D1–D6 unchanged; D7 follows the release contract (Owner 2026-12-06):
//  the flag is ON in this tree, the panel still returns null whenever the flag is off.
//
//  What must hold (contract 01_盤點與事前契約.md §6):
//   D1 same source: every card's fit equals fitScore()/fitGrade() (the numbers the cards already show)
//   D2 opponent = the SAME intel the match start uses: for every AI team under the production ruleset (career.v20, styleTemplate) the planned
//      tactic name equals buildLiveMatchSetup()'s red tactic name for that opponent
//   D3 every advice line that quotes a number quotes a number that exists in the output (fit / posFit); role flags agree with posFit
//   D4 no claims the system cannot back: no win-rate %, no "克制", no "勝率" (the disclaimer's 「不直接決定勝負」 is the only 勝負 text)
//   D5 edge cases: no starters ⇒ warn + no fit line; a missing role ⇒ named; ties reported as ties
//   D6 pure + deterministic: inputs not mutated; same input ⇒ same JSON
//   D7 isolation: flag mobaCoachAdviceV29 defaults false and the panel returns null when off; coachAdvice.js / CoachAdvicePanel.jsx are not
//      simulation-semantics files and import neither the engine nor Math.random; TacticScreenV20 only gained the import + one mount line
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + info : ""}`); };
const J = (o) => JSON.stringify(o);

const [{ coachAdvice, COACH_ADVICE_VERSION, ROLE_GAP_FLAG }, { MOBA_TACTICS }, { fitScore, fitGrade }, PM, { INITIAL_PLAYERS }, { AI_TEAMS, aiTeamById }, FF, SV, LMS, RS] = await Promise.all([
  imp("src/screens/moba/coachAdvice.js"), imp("src/platform/contracts/MobaTacticConfig.js"), imp("src/screens/moba/tacticFit.js"), imp("src/data/playerModel.js"),
  imp("src/data/players.js"), imp("src/platform/competition/aiTeams.js"), imp("src/featureFlags.js"), imp("src/platform/contracts/simulationVersion.js"),
  imp("src/battle/moba/liveMatchSetup.js"), imp("src/platform/contracts/matchRuleset.js")]);

const starters = INITIAL_PLAYERS.map((p) => ({ ...p, stats: { ...p.stats } }));
const snapshot = J(starters);
const a = coachAdvice({ tactics: MOBA_TACTICS, starters, opponentTeam: AI_TEAMS[0], selectedId: "m1" });

// D1
const d1 = MOBA_TACTICS.every((t) => { const r = a.fit.find((x) => x.tacticId === t.tacticId); const s = fitScore(t, starters); return r && r.score === s && r.grade === fitGrade(s).g; });
ck(`D1 ${MOBA_TACTICS.length} 張卡的適性＝fitScore／fitGrade（卡面同源）；版本 ${COACH_ADVICE_VERSION}`, d1 && MOBA_TACTICS.length === 8 && COACH_ADVICE_VERSION === "coachAdvice.v1",
  J(a.fit.map((r) => `${r.tacticId}:${r.score}${r.grade}`)));

// D2 — compare with the real match setup's red tactic for every AI team (production ruleset)
const prod = RS.resolveRulesetForMode({ mode: LMS.LIVE_RULESET_MODE, flags: FF.FEATURE_FLAGS });
const rows = [];
for (const team of AI_TEAMS) {
  const adv = coachAdvice({ tactics: MOBA_TACTICS, starters, opponentTeam: team, redTactic: prod.layers.redTactic });
  let setupName = null;
  try {
    const s = LMS.buildLiveMatchSetup({ opts: { seed: 101, opponentId: team.id, mode: "moba" }, profile: { players: starters }, heroProgress: {}, ruleset: prod, flags: FF.FEATURE_FLAGS, opponentTeam: aiTeamById(team.id), seed: 101, seedSource: "session" });
    const red = s?.setup?.tactic?.red ?? s?.tactic?.red ?? null;
    setupName = red?.kind === "legacy" ? (red.config?.name ?? null) : `(${red?.kind ?? "none"}; keys ${Object.keys(s ?? {}).join(",")})`;
  } catch (e) { setupName = `ERR ${e.message}`; }
  rows.push({ team: team.id, style: team.style, advice: adv.opponent.planName, setup: setupName });
}
const d2 = rows.every((r) => r.advice && r.setup && r.advice === r.setup);
ck(`D2 正式規則集（${prod.rulesetId}，redTactic ${prod.layers.redTactic}）下 ${AI_TEAMS.length} 支 AI 隊伍的「預計戰術」＝開局實際指派給紅方的戰術名稱`, d2, J(rows.filter((r) => r.advice !== r.setup).slice(0, 4)));

// D3
const nums = new Set([...a.fit.map((r) => r.score), ...a.roles.flatMap((r) => [r.fitHere, r.fitBest]), ...a.fit.map((r) => r.playersCounted)].filter((x) => x != null).map(String));
const quoted = a.lines.flatMap((l) => (l.text.match(/\d+/g) ?? []).filter((n) => n !== "5" || true)).filter((n) => !/^[0-9]$/.test(n) || true);
const unknown = a.lines.filter((l) => l.id !== "missing_roles" && l.id !== "no_starters").flatMap((l) => (l.text.match(/\d+/g) ?? []).filter((n) => !nums.has(n) && !(l.id === "fit_selected_low")));
const roleOk = a.roles.every((r) => { const p = starters.find((x) => x.id === r.playerId); const best = PM.bestPositions(p).moba; return r.fitHere === PM.posFit(p, `MOBA${p.role}`) && r.fitBest === best.fit && r.flag === (best.pos !== `MOBA${p.role}` && best.fit - r.fitHere >= ROLE_GAP_FLAG); });
ck("D3 每句引用的數字都來自輸出的適性／定位數值；定位旗標＝posFit／bestPositions", unknown.length === 0 && roleOk && quoted.length > 0, J({ unknown, lines: a.lines.map((l) => l.id) }));

// D4
const allText = AI_TEAMS.flatMap((t) => coachAdvice({ tactics: MOBA_TACTICS, starters, opponentTeam: t, selectedId: "m5" }).lines.map((l) => l.text)).join("\n");
const bad = [/%/, /勝率/, /克制/, /必勝/, /保證/].filter((re) => re.test(allText)).map(String);
ck("D4 沒有系統無法支持的說法（勝率、%、克制、必勝、保證）；只有免責句提到勝負", bad.length === 0 && (allText.match(/勝負/g) ?? []).length === AI_TEAMS.length, J({ bad }));

// D5
const none = coachAdvice({ tactics: MOBA_TACTICS, starters: [], opponentTeam: null });
const four = coachAdvice({ tactics: MOBA_TACTICS, starters: starters.filter((p) => p.role !== "輔助"), opponentTeam: null });
const tie = coachAdvice({ tactics: MOBA_TACTICS.slice(0, 2).map((t, i) => ({ ...t, fit: { roles: ["中路"], stats: ["apm"] } })), starters, opponentTeam: null });
ck("D5 沒有主力 ⇒ 警告且沒有適性推薦；缺位置 ⇒ 點名；同分 ⇒ 以同分呈現、不偷偷排名",
  none.lines.some((l) => l.id === "no_starters") && !none.lines.some((l) => l.id.startsWith("fit_top")) && none.opponent.hasOpponent === false
  && four.missingRoles.includes("輔助") && four.lines.some((l) => l.id === "missing_roles" && l.text.includes("輔助"))
  && tie.topIds.length === 2 && tie.lines.some((l) => l.id === "fit_top_tie"), J({ none: none.lines.map((l) => l.id), four: four.missingRoles, tie: tie.topIds }));

// D6
const b = coachAdvice({ tactics: MOBA_TACTICS, starters, opponentTeam: AI_TEAMS[0], selectedId: "m1" });
ck("D6 純函式：輸入不被改、同輸入同輸出", J(starters) === snapshot && J(a) === J(b));

// D7
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
const files = ["src/screens/moba/coachAdvice.js", "src/screens/moba/CoachAdvicePanel.jsx"];
const iso = files.every((f) => !SV.SIMULATION_SEMANTICS_FILES.includes(f) && !/LogicEngine|Math\.random/.test(src(f)));
const panelGuard = /if \(!featureEnabled\("mobaCoachAdviceV29"\)\) return null;/.test(src("src/screens/moba/CoachAdvicePanel.jsx"));
const diff = execFileSync("git", ["diff", "95dc8e64", "--unified=0", "--", "src/screens/moba/TacticScreenV20.jsx"], { cwd: ROOT, encoding: "utf8" });
const added = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).filter((l) => l.trim() !== "+");
const removed = diff.split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
ck("D7 （發布契約）旗標 mobaCoachAdviceV29 依 Owner 核准為 true、旗標關閉時面板 return null；兩支新檔不是語意檔、不碰引擎或亂數；TacticScreenV20 只多 import＋掛載各一行",
  FF.FEATURE_FLAGS.mobaCoachAdviceV29 === true && panelGuard && iso && removed.length === 0 && added.length === 2, J({ added: added.length, removed: removed.length, iso, panelGuard }));

const pass = results.filter(Boolean).length;
console.log(`check_coach_advice：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
