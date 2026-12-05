// ============================================================================
//  battle/moba/tactics/teamReviewReport.js — post-match team review rows + coach notes (pure; teamReview.v1, 2026-12-05).
//
//  Input = BattleResult.teamReview (teamReviewObserver.js: real counts). Output = display rows and coach notes for one side.
//  NOTHING here is simulated or estimated: every number is an observed count and every note is a fixed rule over those counts that
//  quotes the counts. No note claims an effect on winning. No review (flag off, old results) ⇒ null ⇒ the panel is not shown.
//
//  COUNTER NAMES (TD-TAC-78): the 「戰術執行」 panel and this review use ONE label table (COUNTER_LABELS). 「Gank 出發」 in both is the same
//  engine counter (exec.<lane>Ganks), so the review total always equals the execution panel's 上/中/下 sum (gankStartsAgree()).
//  Presentation only: not in SIMULATION_SEMANTICS_FILES; the engine never imports it.
// ============================================================================

export const TEAM_REVIEW_REPORT_VERSION = "teamReviewReport.v1";

export const COUNTER_LABELS = Object.freeze({
  gankStarts: "Gank 出發",
  gankContacts: "抵達並接戰",
  gankJunglerDied: "打野先陣亡",
  gankTimeouts: "逾時未接戰",
  gankKills: "Gank 擊殺",
  ownCampClears: "清自家野區",
  enemyCampClears: "清對方野區",
  invadeAttempts: "入侵",
  groupedFights: "會戰",
});
//  一句話定義（畫面上的 title／說明列；兩個面板共用）
export const COUNTER_DEFINITIONS = Object.freeze({
  gankStarts: "打野開啟一次 Gank 窗（引擎戰術執行計數，上／中／下合計）",
  gankContacts: "Gank 窗內，打野進入該路看得見的敵方線上英雄的接戰距離",
  gankJunglerDied: "接戰前打野先陣亡",
  gankTimeouts: "Gank 窗結束仍未接戰",
  gankKills: "打野在 Gank 窗內拿到的擊殺",
});

const n = (x) => (Number.isFinite(x) ? x : 0);

/** The two panels must agree: review gank starts == execution panel top+mid+bot for the same side. */
export function gankStartsAgree(result, side) {
  const rv = result?.teamReview?.[side], ex = result?.tacticExecution?.[side];
  if (!rv || !ex) return null;
  return n(rv.gankStarts) === n(ex.topGanks) + n(ex.midGanks) + n(ex.botGanks);
}

/** One side's review. review = BattleResult.teamReview; side = "blue" | "red". */
export function teamReviewOf(review, side) {
  const L = review?.[side];
  if (!L) return null;
  const c = {
    starts: n(L.gankStarts), contacts: n(L.gankContacts), died: n(L.gankJunglerDied), timeouts: n(L.gankTimeouts),
    kills: n(L.gankKills), own: n(L.ownCampClears), enemy: n(L.enemyCampClears),
    byLane: { top: n(L.gankByLane?.top), mid: n(L.gankByLane?.mid), bot: n(L.gankByLane?.bot) },
  };
  const rows = [
    { key: "gankStarts", label: COUNTER_LABELS.gankStarts, value: c.starts, detail: `上 ${c.byLane.top}／中 ${c.byLane.mid}／下 ${c.byLane.bot}` },
    { key: "gankContacts", label: COUNTER_LABELS.gankContacts, value: c.contacts },
    { key: "gankJunglerDied", label: COUNTER_LABELS.gankJunglerDied, value: c.died },
    { key: "gankTimeouts", label: COUNTER_LABELS.gankTimeouts, value: c.timeouts },
    { key: "gankKills", label: COUNTER_LABELS.gankKills, value: c.kills },
    { key: "ownCampClears", label: COUNTER_LABELS.ownCampClears, value: c.own },
    { key: "enemyCampClears", label: COUNTER_LABELS.enemyCampClears, value: c.enemy },
  ];
  return { version: TEAM_REVIEW_REPORT_VERSION, mode: review.version ?? null, side, rows, notes: coachNotes(c) };
}

/** Fixed rules over the counts. Each note quotes the numbers it is based on; none claims an effect on the result. */
export function coachNotes(c) {
  const out = [];
  if (c.starts === 0) { out.push({ id: "no_gank", tone: "info", text: "本場打野沒有開啟 Gank 窗，主要在刷野或跟隨團戰。" }); return out; }
  const closed = c.contacts + c.died + c.timeouts;
  if (closed > 0 && c.contacts / closed < 0.4) out.push({ id: "low_contact", tone: "warn", text: `Gank 出發 ${c.starts} 次，只有 ${c.contacts} 次接戰；多數 Gank 沒有碰到目標。` });
  if (closed > 0 && c.contacts / closed >= 0.6) out.push({ id: "good_contact", tone: "good", text: `Gank 出發 ${c.starts} 次，接戰 ${c.contacts} 次，抓人路線大多到位。` });
  if (c.died >= 2) out.push({ id: "died_first", tone: "warn", text: `有 ${c.died} 次打野在接戰前先陣亡。` });
  const lanes = Object.entries(c.byLane).sort((a, b) => b[1] - a[1]);
  if (c.starts >= 4 && lanes[0][1] >= c.starts * 0.6) {
    const name = { top: "上路", mid: "中路", bot: "下路" }[lanes[0][0]];
    out.push({ id: "lane_focus", tone: "info", text: `Gank 集中在${name}（${lanes[0][1]}／${c.starts} 次）。` });
  }
  if (c.enemy > c.own && c.enemy >= 3) out.push({ id: "invader", tone: "info", text: `清對方野區 ${c.enemy} 次，多於自家野區 ${c.own} 次，本場打法偏入侵。` });
  if (!out.length) out.push({ id: "summary", tone: "info", text: `Gank 出發 ${c.starts} 次、接戰 ${c.contacts} 次、逾時 ${c.timeouts} 次。` });
  return out;
}

/** 「對手戰術」顯示：結果裡記了 id 就顯示名稱；舊結果沒有 ⇒ 「未記錄」（不再一律寫「標準（預設）」）。 */
export function opponentTacticLabel(tactic, byId) {
  const id = tactic?.opponentTacticId ?? null;
  if (!id) return "未記錄";
  const t = typeof byId === "function" ? byId(id) : null;
  return t?.name ?? (id === "std" ? "標準運營" : id);
}
