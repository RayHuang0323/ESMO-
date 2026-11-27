// ============================================================================
//  platform/progress/rulesetTag.js — 戰績的玩法版本標記（Sprint 2A Recovery 契約 §2.5）
//
//  結算收據（matchmaking.settlements[settlementId]）帶一個短鍵 `rs`＝本場實際使用的 rulesetId，
//  讓之後混在同一份帳本裡的 v20／v27 比賽分得出來。
//   · 來源只有一個：`session.activeMatch.config.ruleset.rulesetId`（開局時落盤；恢復的比賽是落盤值，
//     不是結算當下的旗標）。沒有就不寫，**不推定**。
//   · 短鍵是為了瘦身後的摘要（saveSlim.js 的 LEDGER_KEEP）仍放得進每筆 220 字元。
//   · 舊紀錄沒有 `rs` ⇒ 顯示 LEGACY_RULESET_LABEL，不猜成 career.v20。
//
//  純函式：不 import store／React／localStorage。
// ============================================================================

/** 舊紀錄（沒有 `rs`）的顯示文字。 */
export const LEGACY_RULESET_LABEL = "舊版紀錄（未標記規則版本）";

/** 本場的 rulesetId；沒有落盤規則集 ⇒ null（呼叫端不得寫入任何推定值）。 */
export function rulesetTagOf(session) {
  const id = session?.activeMatch?.config?.ruleset?.rulesetId;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/** 單筆戰績要顯示的規則版本文字：有 `rs` ⇒ 原值；沒有 ⇒ 舊版紀錄。 */
export function rulesetRecordLabel(entry) {
  const rs = entry?.rs;
  return typeof rs === "string" && rs.length > 0 ? rs : LEGACY_RULESET_LABEL;
}
