// ============================================================================
//  battle/moba/careerRuleset.js — 新開的生涯對戰用哪一套規則集（career.v35 啟用候選 2026-12-23；career.v36 候選 2026-12-24；career.v37、v38 候選 2026-12-25）
//
//  畫面與 useLocalServer 都只問這一支 ⇒ 畫面顯示的規則＝實際開打的規則。
//  既有的選擇（旗標 → career.v20～v32p、恢復沿用落盤值、DEV 開關）仍由 resolveLiveRuleset 決定，這裡只多一步：
//  啟用旗標開著、而且**新局**本來就會解析成完整的 career.v32p ⇒ 改用登記好的候選規則集原物件（新的優先，見 ACTIVATION）。
//  少任何一個候選規則集需要的旗標 ⇒ 不用它（緊急關閉某一層時不會被這裡蓋過去）。啟用旗標預設都關 ⇒ 照舊。
//
//  為什麼不寫進 matchRuleset.js／liveMatchSetup.js：那兩支屬於模擬語意指紋。選「新局用哪一套」不改變任何一套規則的結果
//  （與 platform/challenge/challengeVersion.js 同一個判準），分開放 ⇒ 各版本的指紋與既有量測證據原樣適用。
// ============================================================================
import { rulesetById } from "../../platform/contracts/matchRuleset.js";
import { resolveLiveRuleset } from "./liveMatchSetup.js";

const FROM = "career.v32p";
const ACTIVATION = Object.freeze([["mobaCareerV38", "career.v38"], ["mobaCareerV37", "career.v37"], ["mobaCareerV36", "career.v36"], ["mobaCareerV35", "career.v35"]]);

/** 參數與回傳同 resolveLiveRuleset：{ flags, persisted, dev, allowTool } → { ruleset, source }。 */
export function resolveCareerRuleset(args = {}) {
  const current = resolveLiveRuleset(args);
  if (current.source !== "flags" || current.ruleset.rulesetId !== FROM) return current;
  const on = (f) => args.flags?.[f] === true;
  for (const [flag, id] of ACTIVATION) {
    const next = rulesetById(id);
    if (on(flag) && next.releaseRequirements.every(on)) return { ruleset: next, source: "flags" };
  }
  return current;
}
