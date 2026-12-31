// ============================================================================
//  featureFlags.js — 開發／驗收用的功能開關（Milestone J-close）
//
//  為什麼要有這一檔：像「快速完成戰鬥」這種**只服務開發與驗收**的按鈕，
//  過去只靠 `isDebugMode()` 一道閘門。那道閘門的語意是「現在是不是測試模式」，
//  不是「這個功能還要不要留著」——兩件事混在一起，正式上線前就得去翻每一個
//  使用點才知道要拿掉什麼。
//
//  現在分成兩層，兩層都成立才顯示：
//    1. `isDebugMode()`  —— 現在是不是測試模式（?debug=1 / localStorage / vite dev）
//    2. 本檔的旗標       —— 這個開發工具還在不在
//
//  ⚠ 移除時機：這些都是**暫時的**。正式上線前把對應旗標改成 `false`
//    （單一位置、不必動任何畫面程式碼），確認驗收腳本改用其他方式推進比賽之後，
//    再把功能本體與旗標一起刪掉。用途與移除條件記錄在
//    `docs/handoff/08_目前待辦與風險.md`。
// ============================================================================

export const FEATURE_FLAGS = Object.freeze({
  /**
   * 戰鬥畫面的「⏩ 快速完成比賽」按鈕。
   *
   * 用途：驗收與手動測試時，不必真的等 20–30 分鐘的模擬跑完。
   * 行為：把**同一顆引擎**安全推進到終局（不 new 引擎、不改 dt、不碰 rng）
   *   ⇒ 結果與自然跑完逐位元相同，並且走**既有**的
   *   useBattleFeed 終局 → BattleResult → 發獎（transactionId 冪等）→ Replay 定稿
   *   同一條路。所以它不是「跳頁」，賽後結算、經驗、比賽紀錄、重播都照常產生。
   *
   * 關閉方式：把這一行改成 `false`。
   */
  devFastForward: true,

  /**
   * 訓練中心的「🛠 DEV 快速恢復／快速推進」面板。
   *
   * 用途：**開發測試便利功能，不是正式遊戲設計。** 手測與驗收時不必一天一天
   * 按過去，也不必為了讓某人可出賽而繞一圈指派休息課。
   *
   * 行為：推進 1／3 天走**既有的** `profileStore.advanceDay()`——同一個時鐘、
   *   同一套週結算與賽季日曆規則；推不動時（例如今天有還沒收尾的比賽）
   *   **照實顯示原因，不強推**。「全隊恢復至可出賽」的目標體力由
   *   `platform/condition` 的 `CONDITION.restPerDay` 反覆疊加、以
   *   `isMatchFit()` 判定何時停 ⇒ **沒有硬寫任何體力數字，也沒有第二套恢復公式**。
   *
   * ⚠ 正式玩法**沒有**因此被放寬：condition / fatigue / exhausted / 輪休規則
   *   一律照舊，這個面板只是同一組規則的快轉鍵。
   *
   * 關閉方式：把這一行改成 `false`（單一位置，畫面不必動）。
   * 移除方式：刪掉 `src/debug/DevQuickRecovery.jsx`、`TrainingScreen` 的一個
   *   import 與一行 JSX，再刪這個旗標。**正式商業上線前必須做**
   *   （release checklist 見 `docs/handoff/08_目前待辦與風險.md`）。
   */
  devQuickRecovery: true,

  /**
   * 亞洲巡迴賽（Q7a-3d）：新賽季會多出一條巡迴賽、三站 Event、巡迴積分與晉級資格。
   *
   * **預設開啟（Q7a-3f.2）**。翻面之前先做完四件事，不是直接改一行：
   *   · **賽季基線重新定義**（3f）：不變式是「**官方聯賽** 56 場」，
   *     不是「整季總共 56 場」。全域場次數已經退場。
   *   · **生涯成績相容層**（3f.1）：多 Event 時 `state.final` 是 `SeasonSeal.v1`，
   *     生涯名次改由 `careerEventId` ＋ `careerFinalStandingsOf()` 提供。
   *     少了這一層，賽季結算頁會顯示「第 undefined 名」。
   *   · **效能量測**（3f）：換日 P95 Node 1.75ms／Chrome 2.2ms（基線 0.84／1.3），
   *     整季 130／165ms。離「有感」的 100ms 還有數十倍餘裕。
   *   · **舊存檔政策**：進行中的賽季**永遠不會**被插入巡迴賽；
   *     玩家自然換季之後，下一季才進新制。
   *
   * ⚠ **`?asiaCircuit=0` 是逃生口**：明確關閉，建出完整的舊制新局（56 場、
   *   單一賽事）。回退不需要改程式碼，也不需要重新部署。
   */
  asiaCircuit: true,

  /** 單英雄戰場替身測試；可用 `?heroProxy=0` 暫時關閉比較。 */
  heroProxyChichuan: true,
  /** Hero Proxy A/B 版本；可用 `?heroProxyVariant=desktop-v002` 切換。 */
  heroProxyVariant: "cli-v003",

  /**
   * MOBA 裝備系統 v1（Item System M3a）。
   *
   * **正式 PvE 預設 ON。** Item v1 已完成 Closure，正式站直接走同一套 items runtime。
   * DEV 仍可用 `npm run dev` ＋ `?itemsDev=1`（見 `useLocalServer.start()` 與 `ui/itemsDevFlag.js`）驗證，
   * Competitive／Challenge／Ranked 不由這個旗標開啟，維持獨立 disabled 邊界。
   *
   * ⚠ 改成 `true` 的那一天：Challenge 若也呼叫 `configureItems`，必須開 `moba-sim.v5`
   *   並把裝備模組列入模擬語意清單（`platform/contracts/simulationVersion.js`）。
   */
  itemsV1: true,
  /** Formal 100-hero QWER gameplay + presentation runtime. Release-gated and deterministic. */
  heroSkillsV1: true,
  /** 10-hero Battle Talent pilot; only applied through the formal Hero Skills runtime. */
  heroBattleTalentsV1: true,
  /**
   * MOBA Tactical Director `core.v1`（Phase 3a-C3-1，Owner 2026-10-15 D-7／D-15）。
   *
   * **正式站預設 OFF。** 開啟後 Live 改解析 `career.v21`（`resolveRulesetForMode`）：Director 依比賽時鐘
   * 挑選 Resolver 預先建好的前／中／後期方針。關閉 ⇒ 照舊 `career.v20`，結果逐位元不變。
   * 只有 Owner 能決定打開（RS-1：`career.v21` 的 releaseRequirements 列了這個旗標）。
   */
  mobaTacticalDirectorV21: false,

  /**
   * Challenge v21（Phase 3a-B 第一階段，Owner 2026-10-30 第 5 點：Live 戰術 v21 與 Challenge v21 分開控制）。
   *
   * **正式站預設 OFF。** Challenge 要改用 `challenge.v21`，必須 `mobaTacticalDirectorV21`、`heroSkillsV1` 與這個旗標**三者都開**
   * （`resolveRulesetForMode`）。第一階段只開 `mobaTacticalDirectorV21` ⇒ Challenge 照舊 `challenge.v20`：新挑戰記 `moba-sim.v20`，
   * 正式站既有的挑戰照常可重播。只有 Owner 能決定打開（第二階段）。
   */
  mobaChallengeV21: false,

  /**
   * moba-sim.v22 候選（Owner 2026-11-11）：打野營地站位修正（Buff 營脫戰反覆回滿 Bug）。
   * **正式站預設 OFF，只在 mobaTacticalDirectorV21 也開時生效**（career.v22＝career.v21＋jungleCamp "v2"）；Challenge 不受影響。
   * 只有 Owner 能決定打開。
   */
  mobaJungleV22: false,
  /**
   * moba-sim.v23 候選（Owner 2026-11-12）：路線安全（入侵後撤退繞向敵塔送死）。移動目標的直線穿過敵塔射程時先繞行。
   * **正式站預設 OFF，只在 mobaTacticalDirectorV21 與 mobaJungleV22 都開時生效**（career.v23＝career.v22＋safeRoute "v1"）。
   * 只有 Owner 能決定打開。
   */
  mobaSafeRouteV23: false,
  /**
   * moba-sim.v24 候選（Owner 2026-11-15 核准開版；未核准發布）：任務仲裁紀錄進引擎，以及之後的自適應戰術執行。
   * **正式站預設 OFF，只在 mobaTacticalDirectorV21、mobaJungleV22、mobaSafeRouteV23 都開時生效**（career.v24＝career.v23＋v24 的層）。
   * 只有 Owner 能決定打開。
   */
  mobaTacticExecV24: false,
  /**
   * moba-sim.v25 候選（C1 決定性數學核心，Owner 2026-11-23 核准開發；未核准發布）：模擬的三角函數改用 DetMath.v1，Node 與瀏覽器逐位元相同。
   * **正式站預設 OFF，只在 mobaTacticalDirectorV21、mobaJungleV22、mobaSafeRouteV23、mobaTacticExecV24 都開時生效**（career.v25＝career.v24＋mathKernel "det.v1"）。
   * 只有 Owner 能決定打開。
   */
  mobaDetMathV25: false,
  /**
   * moba-sim.v26 候選（C2 跨引擎決定性，Owner 2026-11-23 核准開發；未核准發布）：DetMath.v1＋DetHypot.v1，目標是 Node／Chrome／Firefox／WebKit 逐 tick 相同。
   * **正式站預設 OFF，只在 mobaTacticalDirectorV21、mobaJungleV22、mobaSafeRouteV23、mobaTacticExecV24 都開時生效**（career.v26＝career.v24＋mathKernel "det.v2"；與 V25 同開時取 v26）。
   * 只有 Owner 能決定打開。
   */
  mobaDetMathV26: false,
  /**
   * moba-sim.v27 後繼候選（Sprint 2A Recovery 事前契約 §2.1，2026-11-27）：**未核准發布，預設關閉。**
   * 骨架階段的行為與 career.v26 逐 tick 相同，只有版本身分不同；之後的效能與戰術候選只能經由 v27 進入。
   * **正式站預設 OFF，只在 mobaTacticalDirectorV21、mobaJungleV22、mobaSafeRouteV23、mobaTacticExecV24、mobaDetMathV26 都開時生效**（career.v27）。
   * 只有 Owner 能決定打開。
   */
  mobaTacticExecV27: false,
  /**
   * moba-sim.v29 A（MOBA Modular Feature Recovery，事前契約 review/modular-feature-recovery/01_盤點與事前契約.md，2026-12-05）：
   * 復活技能核心修正（heroRevive v1：陣亡寫 deathAt、復活檢查施放距離、同 tick 不重複復活），建在正式規則集 career.v20 上（career.v29）。
   * **未核准發布，預設關閉。只在 mobaTacticalDirectorV21 關閉時生效**（v21～v27 戰術鏈不帶復活）。只有 Owner 能決定打開。
   */
  mobaHeroReviveV29: false,
  /**
   * moba-sim.v30 A′（MOBA Product Release & Hero Lifecycle Recovery Phase 2，2026-12-06；Owner 決策：不重置冷卻、清除上一個生命週期的負面狀態）：
   * heroRevive v2，建在正式規則集 career.v20 上（career.v30）。v29 的 heroRevive v1 不動。
   * **Owner 2026-12-06 核准正式發布**（Hero Revive v2 Final Release，方案 B＋A；TD-85／TD-88 見
   * review/product-release-hero-lifecycle/09_修正案_TD85_TD88_事前登記.md）。只在 mobaTacticalDirectorV21 關閉時生效；與 V29 同時開時取 v30。
   * 已落盤的 career.v20 比賽恢復時維持原規則集（不升級）。
   */
  mobaHeroReviveV30: true,
  /**
   * B（MOBA Modular Feature Recovery 線 B，2026-12-05；**Owner 2026-12-06 核准正式發布**，MOBA Product Release & Hero Lifecycle Recovery Phase 1）：
   * 賽後「團隊決策回顧」＝只讀的觀測器（不是規則集層、不進 setup 雜湊、引擎上是不可列舉的欄位 ⇒ stateDigest 不變）。
   * 記錄打野的出發、接戰、逾時與野區事件，結算畫面顯示回顧與教練說明。正式規則集仍是 career.v20（這個旗標不參與規則集解析）。
   */
  mobaTeamReviewV29: true,
  /**
   * C（同一契約）：推進承諾 taskCommit v19push，建在 career.v27 上（career.v29p，沒有復活）。
   * **未核准發布，預設關閉。只在 V21～V24、mobaDetMathV26、mobaTacticExecV27 都開時生效。** 只有 Owner 能決定打開。
   */
  mobaPushCommitV29: false,
  /**
   * D（同一契約；**Owner 2026-12-06 核准正式發布**）：戰術頁的「AI 教練」賽前建議（coachAdvice.v1：陣容適性排名、選手定位、
   * 對手預計戰術、戰術說明）。純畫面，不改任何戰術或引擎值、不進 setup 雜湊，不參與規則集解析。
   */
  mobaCoachAdviceV29: true,
  /**
   * MOBA Core Unification（2026-12-08，moba-sim.v31 候選；**未核准發布，預設關閉**，只有 Owner 能決定打開）。
   * 只在 v21 戰術旗標關閉、mobaHeroReviveV30 開著時有意義：
   *  · mobaCoreV31       ⇒ career.v31＝career.v30 原樣＋TD-87（復活層不再依賴藍方戰術）；
   *  · ＋mobaDetMathV31   ⇒ career.v31d＝career.v31＋決定性數學核心 det.v2（不帶 v21～v27 戰術層）；
   *  · ＋mobaPushCommitV31 ⇒ career.v31p＝career.v31＋推進承諾 v19push（不帶 v21～v27 戰術層）。兩個都開 ⇒ career.v31d。
   */
  mobaCoreV31: false,
  mobaDetMathV31: false,
  mobaPushCommitV31: false,
  /**
   * MOBA Core v32 Finalization（2026-12-10，moba-sim.v32；**Owner 2026-12-10 核准正式發布推進候選 v32p**：K4D／CR／P3R PASS，
   * 推進適用性經 Owner 認可——review/moba-core-v32/03_執行紀錄與判定.md §2～§5）。
   * 只在 v21 戰術旗標關閉、mobaHeroReviveV30 開著時有意義；開著時 v31 的三個旗標不參與解析（v31 從未發布）：
   *  · mobaCoreV32       ⇒ career.v32 ＝career.v30＋TD-87＋復活 v3（TD-91：執行時重新確認射程／時間窗／目標／施放者）。可單獨發布。
   *  · ＋mobaPushCommitV32 ⇒ career.v32p＝career.v32＋推進承諾 v19push。只開 mobaPushCommitV32 沒有任何效果。
   * 已落盤的 career.v20／career.v30 比賽恢復時維持原規則集（不升級；check_v32_release_contract R6）。
   */
  mobaCoreV32: true,
  mobaPushCommitV32: true,
  /**
   * career.v35 正式生涯啟用候選（2026-12-23，moba-sim.v35；**未核准發布**，只有 Owner 能決定上線）。
   * 開著 ⇒ 新開的生涯對戰由 career.v32p 改用 career.v35：雙方都有選手能力（TD-100）、熟練度跟著上場英雄（TD-101）、
   * 戰鬥決策共用接口 CombatDecision.v1（TD-102）。選擇邏輯在 battle/moba/careerRuleset.js。
   * 關掉 ⇒ 新局回到 career.v32p；進行中的比賽一律維持開局時的規則集。
   */
  mobaCareerV35: false,
  /**
   * career.v36（Core v36 候選，2026-12-24，moba-sim.v36；**未核准發布**，只有 Owner 能決定上線）。
   * 開著 ⇒ 新開的生涯對戰改用 career.v36＝career.v35＋野怪營與地圖對稱（TD-122）、減傷期限（TD-120）、主堡同時倒下（TD-121）、
   * 只累積自己英雄的熟練度（TD-117）、AI 選手自己的英雄池與選角（TD-108）。與 mobaCareerV35 同時開 ⇒ 取 v36。
   * 關掉 ⇒ 新局回到原本的規則集；進行中的比賽一律維持開局時的規則集。
   */
  mobaCareerV36: false,
  /**
   * career.v37（Hero Evolution 後繼候選，2026-12-25，moba-sim.v37；**未核准發布**，只有 Owner 能決定上線）。
   * 開著 ⇒ 新開的生涯對戰改用 career.v37＝career.v36＋19 位英雄的特殊機制（hero.evolution.v1.6）。與舊的啟用旗標同時開 ⇒ 取最新的。
   * 關掉 ⇒ 新局回到原本的規則集；進行中的比賽一律維持開局時的規則集。
   */
  mobaCareerV37: false,
  /**
   * career.v38（熟練度改善候選，2026-12-25，moba-sim.v38；**未核准發布**，只有 Owner 能決定上線）。
   * 開著 ⇒ 新開的生涯對戰改用 career.v38＝career.v37＋收益遞減的熟練曲線（masteryCurve "v2"）與 AI 新選手自己的既有職涯（ai.pool.v2）。與舊的啟用旗標同時開 ⇒ 取最新的。
   * 關掉 ⇒ 新局回到原本的規則集；進行中的比賽一律維持開局時的規則集。
   */
  mobaCareerV38: true,
});

/** 單一查詢出口（呼叫端不直接讀物件，日後要改成遠端旗標也只動這裡）。 */
export const featureEnabled = (name) => FEATURE_FLAGS[name] === true;

/**
 * 亞洲巡迴賽開關。網址參數優先（`?asiaCircuit=1` / `=0`），否則看旗標。
 *
 * ⚠ 只在**建立新賽季那一刻**被讀到。中途打開不會把巡迴賽補進已經開始的賽季——
 *   那等於在賽季中途插入 84 場比賽，玩家的行程會整個變形。
 */
export const asiaCircuitEnabled = () => {
  if (typeof window !== "undefined") {
    const value = new URLSearchParams(window.location.search).get("asiaCircuit");
    if (value === "0") return false;
    if (value === "1") return true;
  }
  return featureEnabled("asiaCircuit");
};

export const heroProxyEnabled = () => {
  if (typeof window !== "undefined") {
    const value = new URLSearchParams(window.location.search).get("heroProxy");
    if (value === "0") return false;
    if (value === "1") return true;
  }
  return featureEnabled("heroProxyChichuan");
};

export const heroProxyVariant = () => {
  if (typeof window !== "undefined") {
    const value = new URLSearchParams(window.location.search).get("heroProxyVariant");
    if (value === "desktop-v002" || value === "cli-v003") return value;
  }
  return FEATURE_FLAGS.heroProxyVariant;
};
