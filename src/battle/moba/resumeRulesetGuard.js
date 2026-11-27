// ============================================================================
//  battle/moba/resumeRulesetGuard.js — 恢復進行中比賽的規則集守門（Sprint 2A Recovery 契約 §2.6）
//
//  【要擋什麼】場次落盤了 `activeMatch.config.ruleset`，但 `resolveLiveRuleset` 沒有回傳
//  `source: "persisted"`（E1 規則集被移出登記、E2 登記物件被改、E3 允許值被移除）時，
//  舊行為是**靜默**改用目前旗標的規則集——等於偷偷換了一場比賽。現在一律：
//   · 不恢復、給玩家看得到的提示；
//   · 該場作廢：用既有的 `abandonMatchSession()` 把場次收成終局（不結算、不寫帳本、不算勝負；
//     BP-9 的 commitMobaMatch 對終局場次走 given_up，之後送來的結果也不會入帳）；
//   · 賽程比賽的 fixture 不動（仍是「已出賽、未完成」，可由賽事頁重新出賽），**不自動棄權**。
//  執行期另外再檢查一次：落盤的 `simVersion` 必須與登記表上同一個 rulesetId 的 simVersion 相同（E4 的執行期部分）。
//
//  【不擋什麼】沒有落盤 ruleset（E7 舊存檔、E6 debug／沒有場次）⇒ 照舊依目前旗標開局，這是設計行為。
//
//  ⚠ 這支**不是**模擬語意檔：它只決定「能不能恢復」，不改任何 setup／引擎輸入；
//    決定規則集的仍是 liveMatchSetup.resolveLiveRuleset（本檔只讀它的 `source`）。
//  純函式＋一個收尾函式（收尾函式拿呼叫端傳入的 store state，本檔不 import store／window）。
// ============================================================================
import { resolveLiveRuleset } from "./liveMatchSetup.js";
import { rulesetById } from "../../platform/contracts/matchRuleset.js";

/** 作廢場次時寫進 session.reason 的原因。 */
export const RESUME_RULESET_VOID_REASON = "規則版本無法沿用，本場作廢（不計勝負）";

export const RESUME_RULESET_CODES = Object.freeze({
  unusable: "persisted_ruleset_unusable",
  simVersion: "persisted_sim_version_mismatch",
});

const idText = (persisted) => {
  const id = persisted && typeof persisted === "object" ? persisted.rulesetId : persisted;
  return typeof id === "string" && id ? id.slice(0, 40) : "未知";
};

/** 玩家看得到的提示（不含程式碼名詞以外的技術細節）。 */
export function resumeRulesetMessage(persisted) {
  return `這場比賽使用的規則版本（${idText(persisted)}）在目前版本無法沿用。為了不偷換比賽規則，本場不恢復並已作廢：不結算、不計勝負，也不會自動棄權。若是賽程比賽，可以到賽事頁重新出賽。`;
}

/**
 * 能不能用落盤的規則集恢復這一場。
 * @param {object}  a
 * @param {*}       a.persisted   activeMatch.config.ruleset（沒有 ⇒ null／undefined）
 * @param {object}  a.flags       FEATURE_FLAGS
 * @param {boolean} [a.allowTool] 與 useLocalServer 相同：只有 import.meta.env.DEV 為 true
 * @param {object}  [a.resolved]  呼叫端已經算好的 resolveLiveRuleset 結果（省一次計算；決策相同）
 * @returns {{ ok: boolean, applicable: boolean, code: string|null, rulesetId: string|null, message: string|null }}
 */
export function resumeRulesetVerdict({ persisted = null, flags, allowTool = false, resolved = null } = {}) {
  if (persisted === null || persisted === undefined) return { ok: true, applicable: false, code: null, rulesetId: null, message: null };
  const rulesetId = persisted && typeof persisted === "object" && typeof persisted.rulesetId === "string" ? persisted.rulesetId : null;
  const reject = (code) => ({ ok: false, applicable: true, code, rulesetId, message: resumeRulesetMessage(persisted) });
  const r = resolved ?? resolveLiveRuleset({ flags, persisted, dev: null, allowTool });
  if (r?.source !== "persisted") return reject(RESUME_RULESET_CODES.unusable);
  const registered = rulesetById(rulesetId);
  if (!registered || registered.simVersion !== persisted.simVersion) return reject(RESUME_RULESET_CODES.simVersion);
  return { ok: true, applicable: true, code: null, rulesetId, message: null };
}

/**
 * 作廢這一場：走既有的 `abandonMatchSession`（它會自己存檔、清掉這個場次的提交日誌與警示）。
 * 不碰 fixture、不呼叫 forfeitFixture、不結算。
 * @param {object} store profileStore 的 state（useProfileStore.getState()）
 * @param {object} verdict resumeRulesetVerdict 的回傳（ok:false）
 * @returns {{ ok: boolean, message: string, errors: object[] }}
 */
export function voidUnresumableMatch(store, verdict, now = undefined) {
  const message = verdict?.message ?? resumeRulesetMessage(null);
  const r = now === undefined ? store.abandonMatchSession(RESUME_RULESET_VOID_REASON) : store.abandonMatchSession(RESUME_RULESET_VOID_REASON, now);
  if (r?.ok) return { ok: true, message, errors: [] };
  const why = r?.errors?.[0]?.message ?? "未知原因";
  return { ok: false, message: `${message}（場次收尾失敗：${why}）`, errors: r?.errors ?? [] };
}
