// ============================================================================
//  battle/moba/careerRuleset.js — 新開的生涯對戰用哪一套規則集（career.v35 正式啟用候選，2026-12-23）
//
//  畫面與 useLocalServer 都只問這一支 ⇒ 畫面顯示的規則＝實際開打的規則。
//  既有的選擇（旗標 → career.v20～v32p、恢復沿用落盤值、DEV 開關）仍由 resolveLiveRuleset 決定，這裡只多一步：
//  旗標 mobaCareerV35 開著、而且**新局**本來就會解析成完整的 career.v32p ⇒ 改用登記好的 career.v35 原物件。
//  少任何一個 career.v35 需要的旗標 ⇒ 照舊（緊急關閉某一層時不會被這裡蓋過去）。
//
//  為什麼不寫進 matchRuleset.js／liveMatchSetup.js：那兩支屬於模擬語意指紋。選「新局用哪一套」不改變任何一套規則的結果
//  （與 platform/challenge/challengeVersion.js 同一個判準），分開放 ⇒ moba-sim.v35 的指紋與既有量測證據原樣適用。
// ============================================================================
import { rulesetById } from "../../platform/contracts/matchRuleset.js";
import { resolveLiveRuleset } from "./liveMatchSetup.js";

const FROM = "career.v32p";
const TO = "career.v35";

/** 參數與回傳同 resolveLiveRuleset：{ flags, persisted, dev, allowTool } → { ruleset, source }。 */
export function resolveCareerRuleset(args = {}) {
  const current = resolveLiveRuleset(args);
  if (current.source !== "flags" || args.flags?.mobaCareerV35 !== true || current.ruleset.rulesetId !== FROM) return current;
  const next = rulesetById(TO);
  return next.releaseRequirements.every((f) => args.flags[f] === true) ? { ruleset: next, source: "flags" } : current;
}
