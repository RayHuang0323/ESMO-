// ============================================================================
//  screens/moba/coachAdvice.js — pre-match coach advice for the 8 classic MOBA tactic cards (coachAdvice.v1, MFR line D, 2026-12-05).
//
//  WHY: the Owner asked for an operable 「AI 教練」 on the official tactic screen (TacticScreenV20), built ONLY from things that are true:
//   · 陣容適性  = fitScore()/fitGrade() (tacticFit.js, the same numbers the cards already show; derived stats incl. talents)
//   · 選手定位  = posFit()/bestPositions() (playerModel.js, Legacy POSITION_PROFILE verbatim)
//   · 對手預期  = opponentIntelOf() (tacticBookOptions.js) — the SAME function + inputs the match start uses for the red side
//   · 戰術說明  = the card's own copy (desc / detail / cons) and its post-match evidence counters (tactic.evidence: what 「戰術執行」 will count)
//  It does NOT: estimate win rates, claim a card counters another card, invent effects, or change any tactic/engine value. Every advice line
//  quotes the numbers it is based on. Fit is advisory only (S24 product semantics: 適性僅供建議，不直接決定勝負).
//  Pure (no React, no store): the screen passes players / opponent team / red-tactic layer in; tools/mfr/check_coach_advice.mjs checks it in Node.
//  Presentation only: not in SIMULATION_SEMANTICS_FILES; the engine never imports it. Shown only when FEATURE_FLAGS.mobaCoachAdviceV29 === true.
// ============================================================================
import { fitScore, fitGrade } from "./tacticFit.js";
import { posFit, bestPositions, MOBA_ROLES, statZh } from "../../data/playerModel.js";
import { opponentIntelOf } from "./tacticBook/tacticBookOptions.js";

export const COACH_ADVICE_VERSION = "coachAdvice.v1";
//  a starter is flagged as "better elsewhere" only when another MOBA position fits by at least this many points (posFit is a 0–100 scale)
export const ROLE_GAP_FLAG = 5;
const POS = (role) => `MOBA${role}`;

/**
 * @param {object} a
 * @param {Array}  a.tactics        MOBA_TACTICS (8 classic cards)
 * @param {Array}  a.starters       players with status 主力 (role, stats, talents)
 * @param {object|null} a.opponentTeam  aiTeamById(launch.opponentId) or null
 * @param {string} [a.redTactic]    live ruleset layers.redTactic ("styleTemplate" | "aiCoachV1")
 * @param {string} [a.tacticalDirector] tacticalDirectorModeOf(liveRuleset)
 * @param {*}      [a.templateBalance]  templateBalanceOf(liveRuleset)
 * @param {string|null} [a.selectedId] currently selected card
 */
export function coachAdvice({ tactics = [], starters = [], opponentTeam = null, redTactic = "styleTemplate", tacticalDirector = "static", templateBalance = null, selectedId = null } = {}) {
  const players = Array.isArray(starters) ? starters : [];
  //  ── 陣容適性：每張卡的分數＝卡面同一個公式 ──
  const fit = tactics.map((t) => {
    const score = fitScore(t, players);
    const pool = players.filter((p) => t.fit.roles.includes(p.role));
    return { tacticId: t.tacticId, name: t.name, emoji: t.emoji ?? "", score, grade: fitGrade(score).g, roles: [...t.fit.roles], stats: [...t.fit.stats], playersCounted: pool.length };
  });
  const ranked = [...fit].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || tactics.findIndex((t) => t.tacticId === a.tacticId) - tactics.findIndex((t) => t.tacticId === b.tacticId));
  const scored = ranked.filter((r) => r.score != null);
  const top = scored[0] ?? null;
  //  ties at the top are reported as ties (no hidden tie-break presented as advice)
  const topTied = top ? scored.filter((r) => r.score === top.score) : [];

  //  ── 選手定位：目前位置的適配 vs 最適合的 MOBA 位置 ──
  const roles = players.filter((p) => MOBA_ROLES.includes(p.role)).map((p) => {
    const here = posFit(p, POS(p.role));
    const best = bestPositions(p).moba;
    const bestRole = best?.pos?.replace(/^MOBA/, "") ?? null;
    const gap = best ? best.fit - here : 0;
    return { playerId: p.id ?? null, name: p.name ?? p.id ?? "?", role: p.role, fitHere: here, bestRole, fitBest: best?.fit ?? null, gap, flag: bestRole !== p.role && gap >= ROLE_GAP_FLAG };
  });
  const missingRoles = MOBA_ROLES.filter((r) => !players.some((p) => p.role === r));

  //  ── 對手預期：與開局同一個函式、同一份輸入 ──
  const intel = opponentIntelOf({ team: opponentTeam, tacticalDirector, redTactic, templateBalance });

  //  ── 建議文字：每一句都引用它依據的數字 ──
  const lines = [];
  if (!players.length) lines.push({ id: "no_starters", tone: "warn", text: "目前沒有主力選手，無法計算陣容適性。請先在陣容頁設定 5 名主力。" });
  if (missingRoles.length) lines.push({ id: "missing_roles", tone: "warn", text: `主力缺少 ${missingRoles.join("、")} 位置；用到這些位置的戰術適性會偏低或顯示「—」。` });
  if (top) {
    const statTxt = top.stats.map(statZh).join("／");
    lines.push(topTied.length > 1
      ? { id: "fit_top_tie", tone: "good", text: `陣容適性最高的是 ${topTied.map((r) => `${r.emoji}${r.name}`).join("、")}（同為 ${top.score}）。` }
      : { id: "fit_top", tone: "good", text: `陣容適性最高：${top.emoji}${top.name} ${top.score}（${top.roles.join("、")} 的 ${statTxt} 平均，計入 ${top.playersCounted} 人）。` });
  }
  const sel = selectedId ? fit.find((r) => r.tacticId === selectedId) : null;
  if (sel && top && sel.tacticId !== top.tacticId && sel.score != null && top.score - sel.score >= 5) {
    lines.push({ id: "fit_selected_low", tone: "info", text: `目前選的 ${sel.emoji}${sel.name} 適性 ${sel.score}，比最高的 ${top.name} 低 ${top.score - sel.score} 分。` });
  }
  for (const r of roles.filter((x) => x.flag)) {
    lines.push({ id: `role_${r.playerId ?? r.name}`, tone: "info", text: `${r.name} 目前打${r.role}（適配 ${r.fitHere}），能力更接近${r.bestRole}（適配 ${r.fitBest}）。` });
  }
  if (intel.hasOpponent) {
    lines.push({ id: "opponent", tone: "info", text: `對手 ${intel.teamName ?? ""}${intel.styleLabel ? `（${intel.styleLabel}）` : ""} 本場預計使用「${intel.planName}」。` });
  }
  lines.push({ id: "disclaimer", tone: "muted", text: "適性與定位只反映選手能力和戰術需求的吻合度，僅供參考，不直接決定勝負。" });

  //  ── 戰術說明（選中的卡）：卡面文案＋賽後會統計的執行項目 ──
  const cur = selectedId ? tactics.find((t) => t.tacticId === selectedId) : null;
  const explain = cur ? {
    tacticId: cur.tacticId, name: cur.name, desc: cur.desc ?? "", detail: cur.detail ?? "", cons: cur.cons ?? "",
    evidence: (cur.evidence ?? []).map((e) => ({ key: e.key, label: e.label, goal: e.goal })),
  } : null;

  return { version: COACH_ADVICE_VERSION, fit, ranked: ranked.map((r) => r.tacticId), topIds: topTied.map((r) => r.tacticId), roles, missingRoles, opponent: intel, lines, explain };
}
