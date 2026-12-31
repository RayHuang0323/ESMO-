export const MATCH_RULESET_VERSION = "MatchRuleset.v1";
export const PRODUCTION_FORBIDDEN_KEYS = Object.freeze(["ruleOverrides", "incomeK", "itemsStrategies", "forcedLayout"]);
//  組裝順序（Phase 3a T3）：非布林層，由 assembleMatch 讀取。v20 有兩種實際順序（golden calls 為證）：
//   · "live"         Layout → Players → Heroes → Skills → Passives → Curve → Archetypes → Spells → Match → Items
//                    （useLocalServer.start、balance runner configure）
//   · "challengeV20" Players → Match → Heroes → Archetypes → Spells（challengeRunner.runChallenge；無 layout／技能／裝備）
//  production 規則集的非布林層被 matchSetup 鎖定 ⇒ challenge.v20 不能改走 live 順序（要統一須開 challenge.v21）。
export const ASSEMBLY_ORDERS = Object.freeze(["live", "challengeV20"]);
export const LAYER_RELEASE_FLAG = Object.freeze({
  heroSkills: "heroSkillsV1",
  heroPassives: "heroSkillsV1",
  heroPowerCurve: "heroSkillsV1",
  battleTalents: "heroBattleTalentsV1",
  items: "itemsV1"
});
//  Phase 3a-C3-1（Owner 2026-10-15 D-7）：第二個模式 "core.v1"＝依比賽時鐘挑選 Resolver 預先建好的每時期方針
//  （src/battle/moba/tactics/tacticalDirector.js）。只出現在 v21 規則集；v20 三份永不加這個鍵。
export const TACTICAL_DIRECTOR_MODES = Object.freeze(["static", "core.v1"]);
export const DEFAULT_TACTICAL_DIRECTOR_MODE = "static";
/** 讀取 ruleset 的 tacticalDirector 層；缺少 ≡ "static"。 */
export const tacticalDirectorModeOf = (r) => r?.layers?.tacticalDirector ?? DEFAULT_TACTICAL_DIRECTOR_MODE;
//  RS-1 擴充（D-15）：正式規則集的 tacticalDirector 只要不是 static，releaseRequirements 必須列對應的正式旗標。
//  與 LAYER_RELEASE_FLAG 分開放：那張表的鍵是「布林層」，既有 gate 依它列舉旗標組合（check_match_setup_3a RS-1.x、
//  check_live_setup_3a）；tacticalDirector 是字串層，混進去會讓那些組合多出一個從未發布的旗標。
export const TACTICAL_DIRECTOR_RELEASE_FLAG = Object.freeze({ "core.v1": "mobaTacticalDirectorV21" });
//  laneFrame 層（TD-3A-23；Owner 2026-10-15 D-1 = A：只在新的 v21 規則集修正，舊規則集維持原行為）：
//   · "legacyMirror"＝現狀：Director 原樣把己方視角的 knobs 交給引擎，紅方的上／下路因此對調（TD-3A-23 §1）。
//   · "teamRelative"＝修正：Director 在建立時把紅方按路分的 knobs 轉成世界路名（tacticalDirector.js 的 LANE_KEYED_KNOBS）。
//  欄位不存在 ≡ "legacyMirror"。v20 三份規則集永不加這個鍵（整份進 setup 雜湊；matchSetup 拒絕登錄值沒有的層鍵）。
//  字串層（不是布林）：正式規則集被 matchSetup 鎖在登錄值，工具規則集可覆寫成 "legacyMirror" 做對照（TD-3A-23 §3.2）。
export const LANE_FRAMES = Object.freeze(["legacyMirror", "teamRelative"]);
export const DEFAULT_LANE_FRAME = "legacyMirror";
/** 讀取 ruleset 的 laneFrame 層；缺少 ≡ "legacyMirror"。 */
export const laneFrameOf = (r) => r?.layers?.laneFrame ?? DEFAULT_LANE_FRAME;
//  Phase 3a-B 第一階段（Owner 2026-10-30 第 2 點；事前登記 tools/fixtures/stage1_release_registration_3aB.json）：可選層 templateBalance
//  ＝模板修正表 id（platform/tactics/tacticTemplates.js 的 TEMPLATE_BALANCE；本檔不 import 它，gate 斷言兩份清單相同）。
//  缺少 ≡ 出貨版模板。只有 career.v21／balanceTool.v21 帶；三份 v20 規則集與 challenge.v21（第二階段）永不帶 ⇒ 它們的 setup 雜湊逐位元不變。
export const TEMPLATE_BALANCES = Object.freeze(["v21.b1", "v21.b2"]);
/** 讀取 ruleset 的 templateBalance 層；缺少 ≡ null（出貨版模板）。 */
export const templateBalanceOf = (r) => r?.layers?.templateBalance ?? null;
/** 正式規則集 releaseRequirements 只能列這些正式旗標（DEV 網址開關、未登錄的名字一律拒絕）。 */
//  jungleCamp 層（moba-sim.v22 候選；Owner 2026-11-11：Buff 營脫戰回滿 Bug 的修正，只在新的 v22 候選規則集）：
//   · "legacy"＝現狀（缺少這個鍵 ≡ legacy）：打野站在營地成員座標上，被營地的 leash 重置反覆打斷。
//   · "v2"＝修正：打野站在成員朝營地中心的內側（LogicEngine._campStandTarget）。
//   · "v3"（moba-sim.v36，TD-122）＝v2＋打到一半的營地先打完：自己的 Buff 營剛重生，不再讓打野丟下殘血的小營地（丟下 ⇒ 回家回滿）；在營地範圍內才打得到野怪（從外側先出手 ⇒ 那一下被補滿）。抓人、會戰、回防、撤退照舊可以中斷。
//  v20／v21 規則集永不加這個鍵（整份進 setup 雜湊 ⇒ 它們的 setup 與比賽結果逐位元不變）。
export const JUNGLE_CAMPS = Object.freeze(["legacy", "v2", "v3"]);
export const DEFAULT_JUNGLE_CAMP = "legacy";
/** 讀取 ruleset 的 jungleCamp 層；缺少 ≡ "legacy"。 */
export const jungleCampOf = (r) => r?.layers?.jungleCamp ?? DEFAULT_JUNGLE_CAMP;
//  RS-1 擴充：正式規則集的 jungleCamp 只要不是 legacy，releaseRequirements 必須列對應的正式旗標（預設 OFF）。
export const JUNGLE_CAMP_RELEASE_FLAG = Object.freeze({ v2: "mobaJungleV22" });
//  invasion 層（moba-sim.v22 候選；Owner 2026-11-11：野區入侵要真的去搶野／交戰，並有失敗條件）：
//   · "legacy"＝現狀（缺少這個鍵 ≡ legacy）：擲中入侵的打野走到敵方 Buff 房間入口、35 秒窗結束就回家，沒有任何針對野怪或英雄的行為。
//   · "v2"＝打野走到敵方野怪營的站位去打、可以搶到；每刻檢查失敗條件（LogicEngine._invadeStepV2）。
//  與 jungleCamp 同一個正式旗標 mobaJungleV22（v22 候選＝兩個層一起；v20／v21 規則集永不加這兩個鍵）。
export const INVASIONS = Object.freeze(["legacy", "v2"]);
export const DEFAULT_INVASION = "legacy";
/** 讀取 ruleset 的 invasion 層；缺少 ≡ "legacy"。 */
export const invasionOf = (r) => r?.layers?.invasion ?? DEFAULT_INVASION;
export const INVASION_RELEASE_FLAG = Object.freeze({ v2: "mobaJungleV22" });
//  safeRoute 層（moba-sim.v23 候選；Owner 2026-11-12：入侵後撤退繞向敵塔送死）：
//   · "legacy"＝現狀（缺少這個鍵 ≡ legacy）：移動只避牆、只算距離；撤退中完全不看敵塔。
//   · "v1"＝移動目標的直線路線穿過敵塔射程時先繞行或徑向退出（LogicEngine._safeWaypointV23）；目的地本身在塔下（有意進塔）不受影響。
//  正式旗標 mobaSafeRouteV23（預設 OFF；只在 mobaJungleV22 也開時有意義：career.v23＝career.v22＋safeRoute）。v20／v21／v22 規則集永不加這個鍵。
//  "v2"（2026-11-12 Owner 核准「塔邊決策」Sprint；同一個 v23 候選）＝v1＋避塔有可走的射程外出口、不被站位層改寫成原地。
//  "v1" 保留（上一版 v23 的證據可以原樣重現）。
//  "v3"（2026-11-13 Owner 核准的塔邊等待小修；同一個 v23 候選）＝v2＋塔邊等待依情境重新決策（受傷／威脅／回血太慢 ⇒ 撤退或退回己方兵線；兵線將到或很快回滿 ⇒ 等）。
//  "v2" 保留（塔邊決策 Sprint 與生涯複驗的證據可以原樣重現）。
//  "v4"（2026-11-13 導航與移動安全；同一個 v23 候選）＝v3＋導航鏡射補上門牙塔、塔內徑向退出不把撤退的人推進死路、撤退被危險圓包住時走射程內最短的路線。
//  "v3" 保留（塔邊等待小修的回歸證據可以原樣重現）。
//  "v5"（2026-11-14；同一個 v23 候選）＝v4＋口袋安靜時留在射程外回城、受威脅才穿塔。"v4" 的獨立驗證量到生涯被塔擊殺 +25.5%（登記判準不通過，照實保留）。
//  "v4" 保留（那次驗證的證據可以原樣重現）；career.v23／balanceTool.v23 改用 "v5"。
export const SAFE_ROUTES = Object.freeze(["legacy", "v1", "v2", "v3", "v4", "v5"]);
export const DEFAULT_SAFE_ROUTE = "legacy";
/** 讀取 ruleset 的 safeRoute 層；缺少 ≡ "legacy"。 */
export const safeRouteOf = (r) => r?.layers?.safeRoute ?? DEFAULT_SAFE_ROUTE;
export const SAFE_ROUTE_RELEASE_FLAG = Object.freeze({ v1: "mobaSafeRouteV23", v2: "mobaSafeRouteV23", v3: "mobaSafeRouteV23", v4: "mobaSafeRouteV23", v5: "mobaSafeRouteV23" });
//  ── moba-sim.v24 候選（Owner 2026-11-15 核准開版；v23 已凍結，之後的語意改動全部在這裡）──────────────────────────────
//  taskArbitration 層：任務仲裁紀錄（TaskArbitration.v1 的觀測帳）搬進引擎。
//   · "none"＝沒有紀錄（缺少這個鍵 ≡ none）。v20～v23 規則集永不加這個鍵。
//   · "v1"  ＝引擎每 tick 替每名存活英雄記一筆「贏的任務、原因碼、被壓下的任務、第二段改寫」（LogicEngine.arbObs／p.arbV24）。
//     **只寫紀錄，不改任何決策**：帶這個層與不帶，整場逐 tick 相同（tools/check_layer_isolation_v24.mjs 釘住）。
export const TASK_ARBITRATIONS = Object.freeze(["none", "v1"]);
export const DEFAULT_TASK_ARBITRATION = "none";
/** 讀取 ruleset 的 taskArbitration 層；缺少 ≡ "none"。 */
export const taskArbitrationOf = (r) => r?.layers?.taskArbitration ?? DEFAULT_TASK_ARBITRATION;
//  taskCommit 層（Owner 2026-11-15 決策 4：獨立候選層、預設關閉）：v19 再任務承諾要不要也承諾「推進」。
//   · "v19"    ＝現狀（缺少這個鍵 ≡ v19）：推進不承諾（rules.taskCommitPush false）。
//   · "v19push"＝推進也承諾（診斷 Sprint：對線 ↔ 推進來回 −48～58%）。**career.v24／balanceTool.v24 登錄值都是 "v19"**；
//     只有工具規則集可以覆寫成 "v19push" 做量測。要啟用必須先獨立完成 regress2、換邊配對勝率與入侵承諾衝突驗證，再由 Owner 決定。
export const TASK_COMMITS = Object.freeze(["v19", "v19push"]);
export const DEFAULT_TASK_COMMIT = "v19";
/** 讀取 ruleset 的 taskCommit 層；缺少 ≡ "v19"。 */
export const taskCommitOf = (r) => r?.layers?.taskCommit ?? DEFAULT_TASK_COMMIT;
//  tacticExec 層（v24 Sprint 1，Owner 2026-11-15 核准）：自適應戰術執行 TacticalExecution.v1。
//   · "off"        ＝沒有（缺少這個鍵 ≡ off）：入侵照舊開局擲一次骰（＝v23）。工具規則集可以覆寫成 off 當 v23 對照。
//   · "adaptive.v1"＝整場每 5 秒評估入侵（go／declined:<原因>）、價值優先的目標選擇、冷卻與任務仲裁、1～2 人編隊、
//                    看得見才觸發的回防、任務鎖定與放棄原因紀錄（battle/moba/tactics/tacticExecV24.js）。需要 invasion "v2"。
//   · "adaptive.v1.1"＝v24 Sprint 1.1（Owner 2026-11-17 核准）：adaptive.v1 全部行為＋人數優勢編隊（預估 1 名敵人優先 2 人、隊友要真的趕得上）、
//                    入侵途中依看得見的資訊動態撤退、出發前比較自家野區機會成本。v24 規則集用這個值；adaptive.v1 保留給工具重現 Sprint 1。
//   · "adaptive.v1.2"＝v24 Sprint 1.2（Owner 2026-11-18 核准）：adaptive.v1.1 全部行為＋機會成本不歸零（我方時間價值）、敵方營存活信念（我方視野＋公開重生）、
//                    積極／全力的 2 人下限只在預估有敵人時、威脅模型依情報新鮮度重新校準。v24 規則集用這個值；v1、v1.1 保留給工具重現。
//   · "adaptive.v1.3"＝v24 Sprint 1.3（Owner 2026-11-19 核准）：adaptive.v1.2 全部行為＋終局護線（雙方都只剩主堡時，要去主堡的英雄改去護送己方兵線）。v24 規則集用這個值；v1、v1.1、v1.2 保留給工具重現。
export const TACTIC_EXECS = Object.freeze(["off", "adaptive.v1", "adaptive.v1.1", "adaptive.v1.2", "adaptive.v1.3"]);
export const DEFAULT_TACTIC_EXEC = "off";
/** 讀取 ruleset 的 tacticExec 層；缺少 ≡ "off"。 */
export const tacticExecOf = (r) => r?.layers?.tacticExec ?? DEFAULT_TACTIC_EXEC;
export const TACTIC_EXEC_RELEASE_FLAG = Object.freeze({ "adaptive.v1": "mobaTacticExecV24", "adaptive.v1.1": "mobaTacticExecV24", "adaptive.v1.2": "mobaTacticExecV24", "adaptive.v1.3": "mobaTacticExecV24" });
//  正式旗標 mobaTacticExecV24（預設 OFF；只在 mobaTacticalDirectorV21＋mobaJungleV22＋mobaSafeRouteV23 也開時有意義：career.v24＝career.v23＋v24 的層）。
export const TASK_ARBITRATION_RELEASE_FLAG = Object.freeze({ v1: "mobaTacticExecV24" });
//  mathKernel 層（moba-sim.v25 候選，C1 決定性數學核心，Owner 2026-11-23 核准開發）：
//   · "native"＝原生 Math（＝層不存在）；"det.v1"＝DetMath.v1（battle/moba/sim/detMath.js，Node 與瀏覽器逐位元相同）。
//   · 只在 career.v25／balanceTool.v25；v20～v24 規則集永不加這個鍵（整份進 setup 雜湊）。
//   · 正式旗標 mobaDetMathV25（預設 OFF；只在 v24 的四個旗標都開時有意義：career.v25＝career.v24＋mathKernel "det.v1"）。
//  moba-sim.v26 候選（C2，Owner 2026-11-23 核准）："det.v2"＝DetMath.v1 三角／次方＋DetHypot.v1（battle/moba/sim/detHypot.js），
//   只在 career.v26／balanceTool.v26；引擎必須在建構時選定（組裝器傳 opts.mathKernel）。正式旗標 mobaDetMathV26（預設 OFF）。
export const MATH_KERNELS = Object.freeze(["native", "det.v1", "det.v2"]);
export const DEFAULT_MATH_KERNEL = "native";
/** 讀取 ruleset 的 mathKernel 層；缺少 ≡ "native"。 */
export const mathKernelOf = (r) => r?.layers?.mathKernel ?? DEFAULT_MATH_KERNEL;
export const MATH_KERNEL_RELEASE_FLAG = Object.freeze({ "det.v1": "mobaDetMathV25", "det.v2": "mobaDetMathV26" });
export const TASK_COMMIT_RELEASE_FLAG = Object.freeze({ v19push: "mobaTacticExecV24" });
//  moba-sim.v27 後繼候選（Sprint 2A Recovery 事前契約 §2.1）：v27 骨架的層與 v26 完全相同，沒有新的層值可以掛旗標 ⇒ 正式旗標綁在模擬版本上。
//   · 正式旗標 mobaTacticExecV27（預設 OFF）：只在 V21～V24＋mobaDetMathV26 都開時有意義（career.v27＝career.v26 的層原樣、simVersion moba-sim.v27）。
//   · RS-1：simVersion 是 v27 的正式規則集必須列這個旗標。v20～v26 沒有這張表的項目 ⇒ 驗證結果逐字不變。
export const SIM_VERSION_RELEASE_FLAG = Object.freeze({ "moba-sim.v27": "mobaTacticExecV27" });
//  moba-sim.v29（MOBA Modular Feature Recovery，2026-12-05；事前契約 review/modular-feature-recovery/01_盤點與事前契約.md §2）：
//  一個程式版本，兩組互相獨立的規則集（各自的旗標、各自的驗收）。版本號 v28 保留給 Tactical Director Recovery 的研究候選（NO-GO，未發布），不重用。
//   · heroRevive 層："off"＝現狀（英雄陣亡不寫 deathAt ⇒ revive-target 技能永遠找不到目標）；"v1"＝陣亡寫 deathAt、自然重生清除、
//     復活檢查施放距離 rule.range、同一 tick 目標已被復活就不再施放。只在 career.v29／balanceTool.v29（＝v20 的層＋heroRevive）。
//     正式旗標 mobaHeroReviveV29（預設 OFF；只在 v21 戰術旗標**關閉**時有意義：建在正式規則集 career.v20 上，不連帶任何 v21～v27 戰術）。
//   · career.v29p／balanceTool.v29p＝v27 的層原樣＋taskCommit "v19push"（推進承諾；沒有 heroRevive）。正式旗標 mobaPushCommitV29
//     （預設 OFF；只在 V21～V24＋mobaDetMathV26＋mobaTacticExecV27 都開時有意義）。v19push 的層旗標照舊是 mobaTacticExecV24（TD-TAC-79：不改拒絕原因）。
//  v20～v27 規則集永不加 heroRevive 鍵；v20～v27 物件一個欄位都沒動（setup 雜湊不變）。
//  moba-sim.v30（Hero Revive v2，2026-12-06，Owner 決策：不重置冷卻、清除上一個生命週期的負面狀態）：heroRevive "v2"＝v1 的選目標／距離／窗口／
//  同 tick 防重原樣，復活當下改成「保留冷卻＋清除仍在生效的負面狀態」。只在 career.v30／balanceTool.v30（＝v20 的層＋heroRevive "v2"）。
//  正式旗標 mobaHeroReviveV30（預設 OFF；與 V29 一樣只在 v21 戰術旗標關閉時有意義；V30 與 V29 同時開時取 v30）。v29 的規則集與 "v1" 一個字都不動。
//  moba-sim.v32（MOBA Core v32 Finalization，2026-12-10，Owner 核准方案 A，TD-91）：heroRevive "v3"＝v2 原樣（不重置冷卻、清除上一個生命週期的負面狀態、
//  選目標／距離／窗口／同 tick 防重）＋施放迴圈在**執行**復活前用與選目標相同的條件重新確認（目標仍陣亡、在時間窗內、施放者到陣亡位置 ≤ 射程、
//  施放者仍可施放）；不成立就取消（不進冷卻、不產生特效或被動事件）。只在 career.v32／v32p、balanceTool.v32／v32p。v1／v2 一個字都不動。
export const HERO_REVIVES = Object.freeze(["off", "v1", "v2", "v3"]);
//  moba-sim.v34（TD-101）：可選層 masteryLoadout——英雄熟練 loadout 以什麼為鍵。缺少 ≡ "static"（靜態 HERO_ASSIGN，v20～v32 的行為）；
//  "drafted"＝各席位實際上場的英雄 × 該方自己的熟練來源（藍方＝玩家的英雄熟練；紅方＝AI 規則，永不讀玩家熟練）。
//  只在 liveMatchSetup 推導 setup 時讀（引擎不認得這一層）；v20～v32 的規則集物件不加此欄位（整份進 setup 雜湊）。
export const MASTERY_LOADOUTS = Object.freeze(["static", "drafted"]);
//  moba-sim.v35（Tactical AI v35 候選，TD-102，review/core-tactical-ai-v35/01）：可選層 combatDecision——戰鬥決策共用接口 CombatDecision.v1
//  （威脅評估、目標選擇、控制銜接、增益時機、團戰集火）。缺少 ≡ "off"（v20～v34 的行為）。"v1"＝雙方；"v1.blue"／"v1.red"＝只有單方，
//  **只給量測用的工具規則集**（kind "tool"），正式規則集不得使用。組裝器交給引擎的 configureCombatDecision。
export const COMBAT_DECISIONS = Object.freeze(["off", "v1", "v1.blue", "v1.red"]);
export const DEFAULT_COMBAT_DECISION = "off";
/** 讀取 ruleset 的 combatDecision 層；缺少 ≡ "off"。 */
export const combatDecisionOf = (r) => r?.layers?.combatDecision ?? DEFAULT_COMBAT_DECISION;
//  moba-sim.v36（Core v36 候選，Owner 2026-12-24，review/core-v36/01）：五個可選層。第一個值＝沒有這個鍵時的行為（v20～v35 永不加這些鍵），第二個＝v36 的修正。
//   · mapSymmetry  ：紅方營地的站位與待機繞圈、尋路的平手判定＝藍方的 180° 旋轉（TD-122）
//   · skillGuard   ：每個減傷各自記期限，取還在期限內最強的一個（TD-120）
//   · nexusTie     ：雙方主堡同一個 tick 倒下 ⇒ 看誰在這個 tick 裡先倒（TD-121；不新增平手）
//   · aiMastery    ：AI 選手自己的英雄池與熟練度 ai.pool.v1（TD-108；battle/moba/aiHeroPool.js）；ai.pool.v2（moba-sim.v38）＝新簽選手帶著自己的既有職涯
//   · masteryCredit：結算只累積自己隊伍實際上場英雄的熟練度（TD-117）
//  第六層是既有的 jungleCamp，v36 用 "v3"（見上）。工具規則集可以逐層覆寫回第一個值，用來量單項影響。
export const V36_LAYERS = Object.freeze({
  mapSymmetry: Object.freeze(["off", "v1"]),
  skillGuard: Object.freeze(["legacy", "v2"]),
  nexusTie: Object.freeze(["legacy", "v1"]),
  aiMastery: Object.freeze(["ai.neutral.v1", "ai.pool.v1", "ai.pool.v2"]),
  masteryCredit: Object.freeze(["all", "own"]),
});
/** 讀取 v36 的一層；缺少 ≡ 第一個值（v35 以前的行為）。 */
export const v36LayerOf = (r, key) => r?.layers?.[key] ?? V36_LAYERS[key][0];
//  moba-sim.v37（Hero Evolution 後繼候選，Owner 2026-12-25，review/core-v37/01）：可選層 heroMechanics。缺少 ≡ "off"；"evo.v1.6"＝100 位英雄裡 19 位的特殊機制，
//  政策版本 hero.evolution.v1.6（battle/moba/evolution）。私人練習的 "evo.v1"（政策寫在 setup 裡）不是登記過的值，只有 practice.evo.* 能用。
export const HERO_MECHANICS = Object.freeze(["off", "evo.v1.6"]);
export const heroMechanicsOf = (r) => r?.layers?.heroMechanics ?? HERO_MECHANICS[0];
//  moba-sim.v38（熟練度改善候選，Owner 2026-12-25，review/core-v38/01）：可選層 masteryCurve。缺少 ≡ "v1"（每級等量放大傷害與耐久）；
//  "v2"＝收益遞減、直接數值的上限大幅降低，另一部分改成技能銜接（hero/heroProgress.js 的 masteryEffect）。
export const MASTERY_CURVE_MODES = Object.freeze(["v1", "v2"]);
export const masteryCurveOf = (r) => r?.layers?.masteryCurve ?? MASTERY_CURVE_MODES[0];
export const DEFAULT_HERO_REVIVE = "off";
/** 讀取 ruleset 的 heroRevive 層；缺少 ≡ "off"。 */
export const heroReviveOf = (r) => r?.layers?.heroRevive ?? DEFAULT_HERO_REVIVE;
export const HERO_REVIVE_RELEASE_FLAG = Object.freeze({ v1: "mobaHeroReviveV29", v2: "mobaHeroReviveV30", v3: "mobaCoreV32" });
//  以規則集 id 綁的正式旗標（同一個模擬版本 v29 有兩組規則集，不能用 SIM_VERSION_RELEASE_FLAG）。RS-1：正式規則集必須列它。
//  moba-sim.v31（MOBA Core Unification，2026-12-08；候選、未發布，事前契約 review/moba-core-unification/01_事前契約.md §1）：一個程式版本、三組彼此獨立的規則集，
//  都從正式 career.v30／balanceTool.v30 逐欄衍生（v30 物件一個欄位都不動）：
//   · career.v31 ＝v30 的層原樣；TD-87：heroRevive 改由獨立的 configureHeroRevive 交給引擎，不再依賴藍方戰術（組裝器只在 simVersion ≥ v31 這樣做）。旗標 mobaCoreV31。
//   · career.v31d＝career.v31＋mathKernel "det.v2"（不帶任何 v21～v27 戰術層）。旗標 mobaCoreV31＋mobaDetMathV31。
//   · career.v31p＝career.v31＋taskCommit "v19push"（不帶任何 v21～v27 戰術層）。旗標 mobaCoreV31＋mobaPushCommitV31。
//  全部預設 OFF；只在 v21 戰術旗標關閉、mobaHeroReviveV30 開著時有意義。
//  moba-sim.v32（MOBA Core v32 Finalization，2026-12-10；v31 Release NO-GO 06f294d9 之後；候選、未發布）：兩組可以**各自獨立發布**的規則集——
//   · career.v32 ＝career.v30 的層＋heroRevive "v3"（TD-91）；TD-87 照 v31（simVersion ≥ v31 ⇒ configureHeroRevive）。旗標 mobaCoreV32（核心修正，單獨可發布）。
//   · career.v32p＝career.v32＋taskCommit "v19push"（推進承諾）。旗標 mobaCoreV32＋mobaPushCommitV32。推進候選不成立時，核心修正不被綁住。
//  只在 v21 戰術旗標關閉、mobaHeroReviveV30 開著時有意義；mobaCoreV32 開著時 v31 的三個旗標不參與解析（v31 從未發布，凍結於 06f294d9）。
export const RULESET_RELEASE_FLAG = Object.freeze({ "career.v29": "mobaHeroReviveV29", "career.v29p": "mobaPushCommitV29", "career.v30": "mobaHeroReviveV30",
  "career.v31": "mobaCoreV31", "career.v31d": "mobaDetMathV31", "career.v31p": "mobaPushCommitV31",
  "career.v32": "mobaCoreV32", "career.v32p": "mobaPushCommitV32",
  "career.v36": "mobaCareerV36", "career.v37": "mobaCareerV37", "career.v38": "mobaCareerV38" });
//  v31：層旗標依規則集覆寫（只有這兩組規則集）。det.v2／v19push 的全域層旗標（MATH_KERNEL_RELEASE_FLAG、TASK_COMMIT_RELEASE_FLAG；TD-TAC-79）一字不改，
//  v25～v29p 的驗證結果因此逐字不變。v32：career.v32p 的 taskCommit 綁 mobaPushCommitV32（同樣的做法）。
export const RULESET_LAYER_RELEASE_FLAG = Object.freeze({ "career.v31d": Object.freeze({ mathKernel: "mobaDetMathV31" }), "career.v31p": Object.freeze({ taskCommit: "mobaPushCommitV31" }),
  "career.v32p": Object.freeze({ taskCommit: "mobaPushCommitV32" }),
  //  moba-sim.v34：career.v34 從 career.v32p 衍生，taskCommit 綁同一個旗標（逐欄沿用）。
  "career.v34": Object.freeze({ taskCommit: "mobaPushCommitV32" }),
  //  moba-sim.v35：career.v35 從 career.v34 衍生，同上（逐欄沿用）。
  "career.v35": Object.freeze({ taskCommit: "mobaPushCommitV32" }),
  //  moba-sim.v36：career.v36 從 career.v35 衍生（taskCommit 同上）；jungleCamp "v3" 綁自己的啟用旗標，不是 v22 候選的 mobaJungleV22。
  "career.v36": Object.freeze({ taskCommit: "mobaPushCommitV32", jungleCamp: "mobaCareerV36" }),
  //  moba-sim.v37：career.v37 從 career.v36 衍生，同樣的做法，綁自己的啟用旗標（只需要開一個旗標）。
  "career.v37": Object.freeze({ taskCommit: "mobaPushCommitV32", jungleCamp: "mobaCareerV37" }),
  //  moba-sim.v38：career.v38 從 career.v37 衍生，同樣的做法。
  "career.v38": Object.freeze({ taskCommit: "mobaPushCommitV32", jungleCamp: "mobaCareerV38" }) });
const rulesetLayerFlagOf = (r, layer) => (Object.prototype.hasOwnProperty.call(RULESET_LAYER_RELEASE_FLAG, String(r?.rulesetId)) ? RULESET_LAYER_RELEASE_FLAG[r.rulesetId][layer] ?? null : null);
export const RELEASE_FLAGS = Object.freeze([...new Set([...Object.values(LAYER_RELEASE_FLAG), ...Object.values(MATH_KERNEL_RELEASE_FLAG), ...Object.values(TACTICAL_DIRECTOR_RELEASE_FLAG), ...Object.values(JUNGLE_CAMP_RELEASE_FLAG), ...Object.values(SAFE_ROUTE_RELEASE_FLAG), ...Object.values(TASK_ARBITRATION_RELEASE_FLAG), ...Object.values(SIM_VERSION_RELEASE_FLAG), ...Object.values(HERO_REVIVE_RELEASE_FLAG), ...Object.values(RULESET_RELEASE_FLAG)])]);
const R = (o) => Object.freeze({ version: MATCH_RULESET_VERSION, ...o, layers: Object.freeze({ ...o.layers }), releaseRequirements: Object.freeze([...(o.releaseRequirements ?? [])]) });
const BASE_RULESETS = Object.freeze({
  "career.v20": R({ rulesetId: "career.v20", kind: "production", simVersion: "moba-sim.v20",
    layers: { heroSkills: true, heroPassives: true, heroPowerCurve: true, battleTalents: true, items: true, tacticIdentity: true, playerStatSides: "blue", objectiveLayout: "bySeed", redTactic: "styleTemplate", assemblyOrder: "live" },
    releaseRequirements: ["heroSkillsV1", "heroBattleTalentsV1", "itemsV1"] }),
  "challenge.v20": R({ rulesetId: "challenge.v20", kind: "production", simVersion: "moba-sim.v20",
    layers: { heroSkills: false, heroPassives: false, heroPowerCurve: false, battleTalents: false, items: false, tacticIdentity: true, playerStatSides: "both", objectiveLayout: "standard", redTactic: "snapshot", assemblyOrder: "challengeV20" },
    releaseRequirements: [] }),
  "balanceTool.v20": R({ rulesetId: "balanceTool.v20", kind: "tool", simVersion: "moba-sim.v20",
    layers: { heroSkills: true, heroPassives: true, heroPowerCurve: true, battleTalents: true, items: true, tacticIdentity: true, playerStatSides: "none", objectiveLayout: "bySeed", redTactic: "std", assemblyOrder: "live" },
    releaseRequirements: [] }),
  //  Phase 3a-C3-1（D-15）：v21 規則集＝v20 的層原樣＋tacticalDirector "core.v1"（v20 三份不動，見上）。
  //  career.v21 只在旗標 mobaTacticalDirectorV21 開啟時由 resolveRulesetForMode 解析出來（旗標預設關 ⇒ 正式站照舊 career.v20）。
  //  C3-1 laneFrame（TD-3A-23，D-1 = A）：v21 規則集另帶 laneFrame "teamRelative"（紅方按路分的 knobs 改成己方視角；
  //  career.v21／challenge.v21 是正式規則集 ⇒ 被 matchSetup 鎖在 teamRelative；balanceTool.v21 可覆寫成 legacyMirror 做負對照）。
  //  Phase 3a-B T15（Owner 2026-10-25 決策 5；事前登記 tools/fixtures/ai_coach_registration_3aB.json）：career.v21 的紅方戰術＝AI 教練 v1
  //  （redTactic "aiCoachV1"：賽前依 AI 隊伍自己的風格與選手素質、只用戰術書會提供的選項排計畫；platform/tactics/aiCoach.js）。
  "career.v21": R({ rulesetId: "career.v21", kind: "production", simVersion: "moba-sim.v21",
    layers: { heroSkills: true, heroPassives: true, heroPowerCurve: true, battleTalents: true, items: true, tacticIdentity: true, playerStatSides: "blue", objectiveLayout: "bySeed", redTactic: "aiCoachV1", assemblyOrder: "live", tacticalDirector: "core.v1", laneFrame: "teamRelative", templateBalance: "v21.b2" },
    releaseRequirements: ["heroSkillsV1", "heroBattleTalentsV1", "itemsV1", "mobaTacticalDirectorV21"] }),
  "balanceTool.v21": R({ rulesetId: "balanceTool.v21", kind: "tool", simVersion: "moba-sim.v21",
    layers: { heroSkills: true, heroPassives: true, heroPowerCurve: true, battleTalents: true, items: true, tacticIdentity: true, playerStatSides: "none", objectiveLayout: "bySeed", redTactic: "std", assemblyOrder: "live", tacticalDirector: "core.v1", laneFrame: "teamRelative", templateBalance: "v21.b2" },
    releaseRequirements: [] }),
  //  Phase 3a-B T16（正式架構 §3 補充 1 的表；Owner 2026-10-25 決策 6）：技能／被動／曲線 ON、天賦 OFF（Challenge 沒有天賦選擇資料）、
  //  裝備 OFF（featureFlags 的 Competitive／Challenge 邊界）、佈局 bySeed、組裝順序＝Live、Director core.v1、laneFrame teamRelative
  //  （順帶修掉 TD-3A-23 的殘留：Challenge 防守方紅方的路線對調）。雙方仍只用合法的靜態模板（legacy／std；不收 binding ⇒
  //  沒有自訂每時期戰術，那是 3c）。只在旗標 mobaTacticalDirectorV21（＋heroSkillsV1）開啟時由 resolveRulesetForMode 解析出來；
  //  每一場挑戰的規則集由它記下的模擬版本凍結（challengeRulesetForVersion），旗標日後改動不影響既有挑戰的重播。
  "challenge.v21": R({ rulesetId: "challenge.v21", kind: "production", simVersion: "moba-sim.v21",
    layers: { heroSkills: true, heroPassives: true, heroPowerCurve: true, battleTalents: false, items: false, tacticIdentity: true, playerStatSides: "both", objectiveLayout: "bySeed", redTactic: "snapshot", assemblyOrder: "live", tacticalDirector: "core.v1", laneFrame: "teamRelative" },
    releaseRequirements: ["heroSkillsV1", "mobaTacticalDirectorV21"] }),
});
//  moba-sim.v22 候選（Owner 2026-11-11）：v21 規則集原樣＋jungleCamp "v2"。從 v21 的物件衍生，確保除了 id／simVersion／jungleCamp 之外逐欄相同；
//  v20／v21 的物件本身一個欄位都沒動。career.v22 只在旗標 mobaJungleV22（＋mobaTacticalDirectorV21）開啟時由 resolveRulesetForMode 解析出來。
const v22Of = (base, extraRequirements = []) => R({
  ...base, rulesetId: base.rulesetId.replace(".v21", ".v22"), simVersion: "moba-sim.v22",
  layers: { ...base.layers, jungleCamp: "v2", invasion: "v2" },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const V22_RULESETS = Object.freeze({
  "career.v22": v22Of(BASE_RULESETS["career.v21"], [JUNGLE_CAMP_RELEASE_FLAG.v2]),
  "balanceTool.v22": v22Of(BASE_RULESETS["balanceTool.v21"]),
});
//  moba-sim.v23 候選（2026-11-12）：從 v22 逐欄衍生，只多 safeRoute（"v5"＝路線安全＋塔邊決策＋塔邊等待重新決策＋導航與移動安全（含口袋安靜時回城）；之前依序是 "v1"～"v4"）。v22 物件本身一個欄位都沒動。
const v23Of = (base, extraRequirements = []) => R({
  ...base, rulesetId: base.rulesetId.replace(".v22", ".v23"), simVersion: "moba-sim.v23",
  layers: { ...base.layers, safeRoute: "v5" },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const V23_RULESETS = Object.freeze({
  "career.v23": v23Of(V22_RULESETS["career.v22"], [SAFE_ROUTE_RELEASE_FLAG.v5]),
  "balanceTool.v23": v23Of(V22_RULESETS["balanceTool.v22"]),
});
//  moba-sim.v24 候選（2026-11-15）：從 v23 逐欄衍生，只多 v24 的層。v23 物件本身一個欄位都沒動（v23 已凍結）。
//  交付點 A（基礎版本，commit 77780df3）：taskArbitration "v1"（只寫紀錄）＋taskCommit "v19"（＝現狀）⇒ v24 的對局與 v23 逐 tick 相同。
//  交付點 B（Sprint 1）：再加 tacticExec "adaptive.v1"。工具規則集可用 ESMO_BALANCE_TACTICEXEC=off 覆寫回 A 的行為（＝v23）。
//  Sprint 1.1（2026-11-17）：tacticExec 改成 "adaptive.v1.1"。工具規則集可用 ESMO_BALANCE_TACTICEXEC=adaptive.v1 重現 Sprint 1。
//  Sprint 1.2（2026-11-18）：tacticExec 改成 "adaptive.v1.2"；ESMO_BALANCE_TACTICEXEC=adaptive.v1.1 重現 Sprint 1.1。
//  Sprint 1.3（2026-11-19）：tacticExec 改成 "adaptive.v1.3"；ESMO_BALANCE_TACTICEXEC=adaptive.v1.2 重現 Sprint 1.2。
const v24Of = (base, extraRequirements = []) => R({
  ...base, rulesetId: base.rulesetId.replace(".v23", ".v24"), simVersion: "moba-sim.v24",
  layers: { ...base.layers, taskArbitration: "v1", taskCommit: "v19", tacticExec: "adaptive.v1.3" },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const V24_RULESETS = Object.freeze({
  "career.v24": v24Of(V23_RULESETS["career.v23"], [TASK_ARBITRATION_RELEASE_FLAG.v1]),
  "balanceTool.v24": v24Of(V23_RULESETS["balanceTool.v23"]),
});
//  moba-sim.v25 候選（C1，2026-11-23）：從 v24 逐欄衍生，只多 mathKernel "det.v1"。v24 物件一個欄位都沒動（v24 的 setup 雜湊不變）。
const v25Of = (base, extraRequirements = []) => R({
  ...base, rulesetId: base.rulesetId.replace(".v24", ".v25"), simVersion: "moba-sim.v25",
  layers: { ...base.layers, mathKernel: "det.v1" },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
//  moba-sim.v26 候選（C2，2026-11-23）：同樣從 v24 逐欄衍生，只多 mathKernel "det.v2"。v24／v25 物件一個欄位都沒動（setup 雜湊不變）。
const v26Of = (base, extraRequirements = []) => R({
  ...base, rulesetId: base.rulesetId.replace(".v24", ".v26"), simVersion: "moba-sim.v26",
  layers: { ...base.layers, mathKernel: "det.v2" },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const RULESETS_TO_V26 = Object.freeze({
  ...BASE_RULESETS,
  ...V22_RULESETS,
  ...V23_RULESETS,
  ...V24_RULESETS,
  "career.v25": v25Of(V24_RULESETS["career.v24"], [MATH_KERNEL_RELEASE_FLAG["det.v1"]]),
  "balanceTool.v25": v25Of(V24_RULESETS["balanceTool.v24"]),
  "career.v26": v26Of(V24_RULESETS["career.v24"], [MATH_KERNEL_RELEASE_FLAG["det.v2"]]),
  "balanceTool.v26": v26Of(V24_RULESETS["balanceTool.v24"]),
});
//  moba-sim.v27 後繼候選（Sprint 2A Recovery，2026-11-27）：從 v26 逐欄衍生，layers 完全相同（mathKernel "det.v2"、tacticExec "adaptive.v1.3"），
//  只有 rulesetId／simVersion 不同，career.v27 多列 mobaTacticExecV27。v20～v26 物件一個欄位都沒動（setup 雜湊不變）。
//  之後的戰術候選只能以 v27 規則集的新層值進入（例如 tacticExec "adaptive.v2.0"），v20～v26 走不到（契約 §2.4）。
const v27Of = (base, extraRequirements = []) => R({
  ...base, rulesetId: base.rulesetId.replace(".v26", ".v27"), simVersion: "moba-sim.v27",
  layers: { ...base.layers },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const RULESETS_TO_V27 = Object.freeze({
  ...RULESETS_TO_V26,
  "career.v27": v27Of(RULESETS_TO_V26["career.v26"], [SIM_VERSION_RELEASE_FLAG["moba-sim.v27"]]),
  "balanceTool.v27": v27Of(RULESETS_TO_V26["balanceTool.v26"]),
});
//  moba-sim.v29（見上方 HERO_REVIVES 的說明）：兩組規則集都從既有物件逐欄衍生，只多各自的一個層值。
const v29Of = (base, id, layers, extraRequirements = []) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v29",
  layers: { ...base.layers, ...layers },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
//  moba-sim.v30（Hero Revive v2）：同樣從 v20 物件逐欄衍生，只多 heroRevive "v2"。
const v30Of = (base, id, layers, extraRequirements = []) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v30",
  layers: { ...base.layers, ...layers },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
//  moba-sim.v31（見上方 RULESET_RELEASE_FLAG 的說明）：從 v30 物件逐欄衍生，只換 rulesetId／simVersion，加上各自的層值與旗標。
const v31Of = (base, id, layers, extraRequirements = []) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v31",
  layers: { ...base.layers, ...layers },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const RULESETS_TO_V30 = Object.freeze({
  ...RULESETS_TO_V27,
  "career.v29": v29Of(BASE_RULESETS["career.v20"], "career.v29", { heroRevive: "v1" }, [HERO_REVIVE_RELEASE_FLAG.v1]),
  "balanceTool.v29": v29Of(BASE_RULESETS["balanceTool.v20"], "balanceTool.v29", { heroRevive: "v1" }),
  "career.v29p": v29Of(RULESETS_TO_V27["career.v27"], "career.v29p", { taskCommit: "v19push" }, [RULESET_RELEASE_FLAG["career.v29p"]]),
  "balanceTool.v29p": v29Of(RULESETS_TO_V27["balanceTool.v27"], "balanceTool.v29p", { taskCommit: "v19push" }),
  "career.v30": v30Of(BASE_RULESETS["career.v20"], "career.v30", { heroRevive: "v2" }, [HERO_REVIVE_RELEASE_FLAG.v2]),
  "balanceTool.v30": v30Of(BASE_RULESETS["balanceTool.v20"], "balanceTool.v30", { heroRevive: "v2" }),
});
const RULESETS_TO_V31 = Object.freeze({
  ...RULESETS_TO_V30,
  "career.v31": v31Of(RULESETS_TO_V30["career.v30"], "career.v31", {}, [RULESET_RELEASE_FLAG["career.v31"]]),
  "balanceTool.v31": v31Of(RULESETS_TO_V30["balanceTool.v30"], "balanceTool.v31", {}),
  "career.v31d": v31Of(RULESETS_TO_V30["career.v30"], "career.v31d", { mathKernel: "det.v2" }, [RULESET_RELEASE_FLAG["career.v31"], RULESET_RELEASE_FLAG["career.v31d"]]),
  "balanceTool.v31d": v31Of(RULESETS_TO_V30["balanceTool.v30"], "balanceTool.v31d", { mathKernel: "det.v2" }),
  "career.v31p": v31Of(RULESETS_TO_V30["career.v30"], "career.v31p", { taskCommit: "v19push" }, [RULESET_RELEASE_FLAG["career.v31"], RULESET_RELEASE_FLAG["career.v31p"]]),
  "balanceTool.v31p": v31Of(RULESETS_TO_V30["balanceTool.v30"], "balanceTool.v31p", { taskCommit: "v19push" }),
});
//  moba-sim.v32（見上方 RULESET_RELEASE_FLAG 的說明）：career.v32 從正式 v30 物件逐欄衍生（heroRevive "v2" → "v3"），career.v32p 再從 career.v32 衍生
//  （＋taskCommit "v19push"）。v20～v31 的物件一個欄位都不動。
const v32Of = (base, id, layers, extraRequirements = []) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v32",
  layers: { ...base.layers, ...layers },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const V32_CORE = Object.freeze({
  "career.v32": v32Of(RULESETS_TO_V30["career.v30"], "career.v32", { heroRevive: "v3" }, [RULESET_RELEASE_FLAG["career.v32"]]),
  "balanceTool.v32": v32Of(RULESETS_TO_V30["balanceTool.v30"], "balanceTool.v32", { heroRevive: "v3" }),
});
const MATCH_RULESETS_TO_V32 = Object.freeze({
  ...RULESETS_TO_V31,
  ...V32_CORE,
  "career.v32p": v32Of(V32_CORE["career.v32"], "career.v32p", { taskCommit: "v19push" }, [RULESET_RELEASE_FLAG["career.v32p"]]),
  "balanceTool.v32p": v32Of(V32_CORE["balanceTool.v32"], "balanceTool.v32p", { taskCommit: "v19push" }),
});
//  moba-sim.v34（TD-100／TD-101 候選，review/core-td100/01）：雙方共用的選手能力契約（PlayerCombatProfile.v1）。
//  career.v34／balanceTool.v34 從 v32p 逐欄衍生，只加 playerStatSides "both" 與 masteryLoadout "drafted"。
//  不接 resolveRulesetForMode、不加旗標 ⇒ 正式生涯仍是 career.v32p。v20～v32 的物件一個欄位都不動。
const v34Of = (base, id) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v34",
  layers: { ...base.layers, playerStatSides: "both", masteryLoadout: "drafted" },
  releaseRequirements: [...base.releaseRequirements],
});
const V34_RULESETS = Object.freeze({
  "career.v34": v34Of(MATCH_RULESETS_TO_V32["career.v32p"], "career.v34"),
  "balanceTool.v34": v34Of(MATCH_RULESETS_TO_V32["balanceTool.v32p"], "balanceTool.v34"),
});
//  moba-sim.v35（Tactical AI v35 候選，TD-102，review/core-tactical-ai-v35/01）：從 v34 逐欄衍生，只加 combatDecision 一層。
//  career.v35／balanceTool.v35＝雙方 "v1"；balanceTool.v35.cdBlue／cdRed＝只有單方（量測用，工具規則集）。
//  不接 resolveRulesetForMode、不加旗標 ⇒ 正式生涯仍是 career.v32p。v20～v34 的物件一個欄位都不動。
const v35Of = (base, id, combatDecision) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v35",
  layers: { ...base.layers, combatDecision },
  releaseRequirements: [...base.releaseRequirements],
});
const V35_RULESETS = Object.freeze({
  "career.v35": v35Of(V34_RULESETS["career.v34"], "career.v35", "v1"),
  "balanceTool.v35": v35Of(V34_RULESETS["balanceTool.v34"], "balanceTool.v35", "v1"),
  "balanceTool.v35.cdBlue": v35Of(V34_RULESETS["balanceTool.v34"], "balanceTool.v35.cdBlue", "v1.blue"),
  "balanceTool.v35.cdRed": v35Of(V34_RULESETS["balanceTool.v34"], "balanceTool.v35.cdRed", "v1.red"),
});
//  moba-sim.v36（Core v36 候選，review/core-v36/01）：從 v35 逐欄衍生，只加六層（見上方 V36_LAYERS）。旗標 mobaCareerV36（預設 OFF）；
//  不接 resolveRulesetForMode ⇒ 正式生涯仍是 career.v32p，啟用與否只由 battle/moba/careerRuleset.js 決定。v20～v35 的物件一個欄位都不動。
const v36Of = (base, id, extraRequirements = []) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v36",
  layers: { ...base.layers, jungleCamp: "v3", mapSymmetry: "v1", skillGuard: "v2", nexusTie: "v1", aiMastery: "ai.pool.v1", masteryCredit: "own" },
  releaseRequirements: [...base.releaseRequirements, ...extraRequirements],
});
const V36_RULESETS = Object.freeze({
  "career.v36": v36Of(V35_RULESETS["career.v35"], "career.v36", [RULESET_RELEASE_FLAG["career.v36"]]),
  "balanceTool.v36": v36Of(V35_RULESETS["balanceTool.v35"], "balanceTool.v36"),
});
//  moba-sim.v37（Hero Evolution 後繼候選，review/core-v37/01）：v36 的全部層＋heroMechanics，其他一個欄位都不動。啟用旗標換成自己的 mobaCareerV37（預設 OFF）。
const v37Of = (base, id) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v37",
  layers: { ...base.layers, heroMechanics: "evo.v1.6" },
  releaseRequirements: base.releaseRequirements.map((f) => (f === RULESET_RELEASE_FLAG["career.v36"] ? RULESET_RELEASE_FLAG["career.v37"] : f)),
});
const V37_RULESETS = Object.freeze({
  "career.v37": v37Of(V36_RULESETS["career.v36"], "career.v37"),
  "balanceTool.v37": v37Of(V36_RULESETS["balanceTool.v36"], "balanceTool.v37"),
});
//  moba-sim.v38（熟練度改善候選，review/core-v38/01）：v37 的全部層＋masteryCurve "v2"、aiMastery "ai.pool.v2"，其他一個欄位都不動。啟用旗標換成自己的 mobaCareerV38（預設 OFF）。
const v38Of = (base, id) => R({
  ...base, rulesetId: id, simVersion: "moba-sim.v38",
  layers: { ...base.layers, aiMastery: "ai.pool.v2", masteryCurve: "v2" },
  releaseRequirements: base.releaseRequirements.map((f) => (f === RULESET_RELEASE_FLAG["career.v37"] ? RULESET_RELEASE_FLAG["career.v38"] : f)),
});
export const MATCH_RULESETS = Object.freeze({
  ...MATCH_RULESETS_TO_V32,
  ...V34_RULESETS,
  ...V35_RULESETS,
  ...V36_RULESETS,
  ...V37_RULESETS,
  "career.v38": v38Of(V37_RULESETS["career.v37"], "career.v38"),
  "balanceTool.v38": v38Of(V37_RULESETS["balanceTool.v37"], "balanceTool.v38"),
});
export const rulesetById = (id) => MATCH_RULESETS[id] ?? null;
/** 這個規則集的比賽結算時，熟練度算給誰（TD-117）："all"＝場上十位（v35 以前、或沒有記下規則版本的舊比賽）；"own"＝只算自己隊伍的五位。 */
export const masteryCreditOf = (rulesetId) => v36LayerOf(rulesetById(rulesetId), "masteryCredit");
//  戰術輸入的種類（Phase 3a T9）：每個 ruleset 接受哪幾種 `setup.tactic.<side>.kind`。
//   · challenge.v20 重現歷史挑戰：只收 v20 就有的種類（legacy／std）；規格 §4.4 的「Challenge 歷史 → binding」遷移屬 challenge.v21。
//   · career.v20 多收 binding（Live 之後送 plan binding；Task 12 才接線，這裡只是讓組裝器「能」接受）。
//   · balanceTool.v20 是工具（不重現歷史），同樣接受 binding，讓戰術書選項能在 runner 上量測。
//  種類集合不在 ruleset 物件內（ruleset 整份進 setup 雜湊，加欄位會改變每一份 setup 的身分）；由 createMatchSetup 強制。
export const TACTIC_KINDS_BY_RULESET = Object.freeze({
  "career.v20": Object.freeze(["legacy", "std", "binding"]),
  "challenge.v20": Object.freeze(["legacy", "std"]),
  "balanceTool.v20": Object.freeze(["legacy", "std", "binding"]),
  "career.v21": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v21": Object.freeze(["legacy", "std", "binding"]),
  "career.v22": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v22": Object.freeze(["legacy", "std", "binding"]),
  "career.v23": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v23": Object.freeze(["legacy", "std", "binding"]),
  "career.v24": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v24": Object.freeze(["legacy", "std", "binding"]),
  "career.v25": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v25": Object.freeze(["legacy", "std", "binding"]),
  "career.v26": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v26": Object.freeze(["legacy", "std", "binding"]),
  "career.v27": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v27": Object.freeze(["legacy", "std", "binding"]),
  "career.v29": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v29": Object.freeze(["legacy", "std", "binding"]),
  "career.v29p": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v29p": Object.freeze(["legacy", "std", "binding"]),
  "career.v30": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v30": Object.freeze(["legacy", "std", "binding"]),
  "career.v31": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v31": Object.freeze(["legacy", "std", "binding"]),
  "career.v31d": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v31d": Object.freeze(["legacy", "std", "binding"]),
  "career.v31p": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v31p": Object.freeze(["legacy", "std", "binding"]),
  "career.v32": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v32": Object.freeze(["legacy", "std", "binding"]),
  "career.v32p": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v32p": Object.freeze(["legacy", "std", "binding"]),
  "career.v34": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v34": Object.freeze(["legacy", "std", "binding"]),
  "career.v35": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v35": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v35.cdBlue": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v35.cdRed": Object.freeze(["legacy", "std", "binding"]),
  "career.v36": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v36": Object.freeze(["legacy", "std", "binding"]),
  "career.v37": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v37": Object.freeze(["legacy", "std", "binding"]),
  "career.v38": Object.freeze(["legacy", "std", "binding"]),
  "balanceTool.v38": Object.freeze(["legacy", "std", "binding"]),
  //  T16：Challenge 雙方仍是快照裡選定的靜態模板（legacy）；不收 binding（自訂每時期戰術屬 3c）。
  "challenge.v21": Object.freeze(["legacy", "std"]),
});
//  旗標關閉 ⇒ 對應層關閉（永不強制開啟）。
//  C3-1：career 模式只有在 flags.mobaTacticalDirectorV21 === true 時改用 career.v21（其餘層的旗標處理完全相同，
//  releaseRequirements 末尾多列 mobaTacticalDirectorV21）；旗標不是 true ⇒ 與 C3-1 之前逐字相同的 career.v20 輸出。
//  T16：challenge 模式在 mobaTacticalDirectorV21 與 heroSkillsV1 都是 true 時改用 challenge.v21（整份原樣回傳：它的層是固定的，
//  沒有要被旗標關掉的布林層——技能要開就必須兩個旗標都開，否則整場回到 challenge.v20）；否則與 T16 之前相同的 challenge.v20。
//  Phase 3a-B 第一階段（Owner 2026-10-30 第 5 點：Live 戰術 v21 與 Challenge v21 分開控制）：challenge.v21 另外要求 mobaChallengeV21
//  （預設關 ⇒ 只開 mobaTacticalDirectorV21 時 Challenge 仍是 challenge.v20）。只改這個解析分支；challenge.v21 物件逐位元不變
//  （它的 releaseRequirements 因此不列 mobaChallengeV21——改物件會改每一份 challenge.v21 的 setup 雜湊）。
export function resolveRulesetForMode({ mode, flags }) {
  const on = (f) => flags?.[f] === true;
  if (mode === "challenge") return MATCH_RULESETS[on("mobaTacticalDirectorV21") && on("heroSkillsV1") && on("mobaChallengeV21") ? "challenge.v21" : "challenge.v20"];
  const director = on("mobaTacticalDirectorV21");
  //  moba-sim.v22 候選：mobaJungleV22 只在 mobaTacticalDirectorV21 也開時才有意義（career.v22 是 career.v21＋jungleCamp）；
  //  兩個旗標預設都關 ⇒ 與之前逐字相同。Challenge 不受影響（challenge.v22 不存在）。
  //  moba-sim.v23 候選：mobaSafeRouteV23 只在 mobaJungleV22（＋mobaTacticalDirectorV21）也開時才有意義（career.v23＝career.v22＋safeRoute）。
  const jungle = director && on("mobaJungleV22");
  //  moba-sim.v24 候選：mobaTacticExecV24 只在前三個旗標都開時才有意義（career.v24＝career.v23＋v24 的層）。四個旗標預設都關 ⇒ 與之前逐字相同。
  const route = jungle && on("mobaSafeRouteV23");
  //  moba-sim.v25 候選（C1）：mobaDetMathV25 只在 v24 的四個旗標都開時才有意義（career.v25＝career.v24＋mathKernel "det.v1"）。五個旗標預設都關 ⇒ 與之前逐字相同。
  //  moba-sim.v26 候選（C2）：mobaDetMathV26 同樣只在 v24 的四個旗標都開時有意義（career.v26＝career.v24＋mathKernel "det.v2"）；與 V25 同時開時取 v26。
  //  moba-sim.v27 後繼候選：mobaTacticExecV27 只在 V21～V24＋mobaDetMathV26 都開時有意義（career.v27）；其他任何組合與之前逐字相同
  //  （例如只開 V27 ⇒ career.v20；V21～V24＋V25＋V27、沒有 V26 ⇒ career.v25）。
  const tacticExec = route && on("mobaTacticExecV24");
  //  moba-sim.v29（Modular Feature Recovery）：兩個獨立分支，其他任何組合與之前逐字相同。
  //   · mobaHeroReviveV29 只在 v21 旗標**關閉**時有意義（career.v29＝career.v20＋heroRevive）；v21 開著 ⇒ 照舊走 v21～v27 鏈，不帶復活。
  //   · mobaPushCommitV29 只在 V21～V24＋V26＋V27 都開時有意義（career.v29p＝career.v27＋taskCommit v19push）。
  //  moba-sim.v30（Hero Revive v2）：mobaHeroReviveV30 同樣只在 v21 旗標關閉時有意義（career.v30）；與 V29 同時開 ⇒ 取 v30。
  //  moba-sim.v31（MOBA Core Unification）：只在 v21 旗標關閉、mobaHeroReviveV30 開著時，mobaCoreV31 ⇒ career.v31；再加 mobaDetMathV31 ⇒ career.v31d、
  //  加 mobaPushCommitV31 ⇒ career.v31p（兩個都開 ⇒ career.v31d；沒有合併規則集）。其他任何組合與之前逐字相同。
  //  moba-sim.v32（MOBA Core v32 Finalization）：同樣只在 v21 旗標關閉、mobaHeroReviveV30 開著時，mobaCoreV32 ⇒ career.v32；再加 mobaPushCommitV32 ⇒ career.v32p。
  //  mobaCoreV32 開著時 v31 的三個旗標不參與解析；mobaCoreV32 關著（預設）⇒ 與之前逐字相同（只開 mobaPushCommitV32 也不改變任何結果）。
  const full27 = tacticExec && on("mobaDetMathV26") && on("mobaTacticExecV27");
  const base = MATCH_RULESETS[director ? (jungle ? (route ? (tacticExec ? (on("mobaDetMathV26") ? (on("mobaTacticExecV27") ? (full27 && on("mobaPushCommitV29") ? "career.v29p" : "career.v27") : "career.v26") : on("mobaDetMathV25") ? "career.v25" : "career.v24") : "career.v23") : "career.v22") : "career.v21") : (on("mobaHeroReviveV30") ? (on("mobaCoreV32") ? (on("mobaPushCommitV32") ? "career.v32p" : "career.v32") : on("mobaCoreV31") ? (on("mobaDetMathV31") ? "career.v31d" : on("mobaPushCommitV31") ? "career.v31p" : "career.v31") : "career.v30") : on("mobaHeroReviveV29") ? "career.v29" : "career.v20")];
  const skills = on("heroSkillsV1");
  const newLayers = { ...base.layers, heroSkills: skills, heroPassives: skills, heroPowerCurve: skills,
    battleTalents: skills && on("heroBattleTalentsV1"), items: on("itemsV1") };

  // Build releaseRequirements for the new layers
  const newReqs = [];
  if (newLayers.heroSkills) newReqs.push("heroSkillsV1");
  if (newLayers.battleTalents) newReqs.push("heroBattleTalentsV1");
  if (newLayers.items) newReqs.push("itemsV1");
  if (director) newReqs.push(TACTICAL_DIRECTOR_RELEASE_FLAG[newLayers.tacticalDirector]);
  if (director && newLayers.jungleCamp) newReqs.push(JUNGLE_CAMP_RELEASE_FLAG[newLayers.jungleCamp]);
  if (director && newLayers.invasion && !newReqs.includes(INVASION_RELEASE_FLAG[newLayers.invasion])) newReqs.push(INVASION_RELEASE_FLAG[newLayers.invasion]);
  if (director && newLayers.safeRoute) newReqs.push(SAFE_ROUTE_RELEASE_FLAG[newLayers.safeRoute]);
  if (director && newLayers.taskArbitration && TASK_ARBITRATION_RELEASE_FLAG[newLayers.taskArbitration]) newReqs.push(TASK_ARBITRATION_RELEASE_FLAG[newLayers.taskArbitration]);
  if (director && newLayers.mathKernel && MATH_KERNEL_RELEASE_FLAG[newLayers.mathKernel]) newReqs.push(MATH_KERNEL_RELEASE_FLAG[newLayers.mathKernel]);
  //  v27：正式旗標綁在模擬版本上（SIM_VERSION_RELEASE_FLAG）；只有 career.v27 有這一項 ⇒ v20～v26 的輸出逐字不變。
  if (director && SIM_VERSION_RELEASE_FLAG[base.simVersion]) newReqs.push(SIM_VERSION_RELEASE_FLAG[base.simVersion]);
  //  v29：career.v29p 建在 v27 上 ⇒ 列 v27 的旗標＋自己的旗標；career.v29 列復活旗標。v20～v27 不走這兩行（輸出逐字不變）。
  if (director && base.rulesetId === "career.v29p") newReqs.push(SIM_VERSION_RELEASE_FLAG["moba-sim.v27"]);
  //  v32：career.v32／v32p 只在 mobaHeroReviveV30 開著時才會被選到 ⇒ 先列它（與靜態的 career.v32 一致），再列 v3 的層旗標 mobaCoreV32。v20～v31 不走這一行。
  if (base.rulesetId === "career.v32" || base.rulesetId === "career.v32p") newReqs.push(HERO_REVIVE_RELEASE_FLAG.v2);
  if (newLayers.heroRevive && HERO_REVIVE_RELEASE_FLAG[newLayers.heroRevive]) newReqs.push(HERO_REVIVE_RELEASE_FLAG[newLayers.heroRevive]);
  //  v31：career.v31d／v31p 建在 career.v31 上 ⇒ 先列 mobaCoreV31，再列自己的旗標（v20～v30 不走這一行，輸出逐字不變）。
  if (base.rulesetId === "career.v31d" || base.rulesetId === "career.v31p") newReqs.push(RULESET_RELEASE_FLAG["career.v31"]);
  if (RULESET_RELEASE_FLAG[base.rulesetId] && !newReqs.includes(RULESET_RELEASE_FLAG[base.rulesetId])) newReqs.push(RULESET_RELEASE_FLAG[base.rulesetId]);

  return R({ ...base, layers: newLayers, releaseRequirements: newReqs });
}
//  T16：每一場挑戰的規則集由它**記下的模擬版本**決定（ChallengeInstance.simulationVersion；欄位與雜湊都不變）。
//  新挑戰記下的版本＝建立當下旗標解析出的規則集的 simVersion（challengeSimulationVersionFor）⇒ 第一次跑與日後重播用同一份規則集，
//  旗標日後改動不會讓既有挑戰換規則。不認得的版本 ⇒ null（runChallenge 照實拒絕）。
export const CHALLENGE_RULESET_BY_VERSION = Object.freeze({ "moba-sim.v20": "challenge.v20", "moba-sim.v21": "challenge.v21" });
export const challengeRulesetForVersion = (simVersion) => MATCH_RULESETS[CHALLENGE_RULESET_BY_VERSION[simVersion]] ?? null;
/** 這組旗標下，新的挑戰快照／挑戰要記下的模擬版本（＝challenge 模式解析出的規則集的 simVersion）。 */
export const challengeSimulationVersionFor = (flags) => resolveRulesetForMode({ mode: "challenge", flags }).simVersion;
export function validateRuleset(r) {
  const errors = [];
  if (!r || r.version !== MATCH_RULESET_VERSION) errors.push("version");
  if (!["production", "tool"].includes(r?.kind)) errors.push("kind");
  if (!["blue", "both", "none"].includes(r?.layers?.playerStatSides)) errors.push("playerStatSides");
  if (!["bySeed", "standard", "explicit"].includes(r?.layers?.objectiveLayout)) errors.push("objectiveLayout");
  if (!ASSEMBLY_ORDERS.includes(r?.layers?.assemblyOrder)) errors.push("assemblyOrder");
  //  Phase 3a-C1：可選層 tacticalDirector——欄位不存在 ≡ "static"（Director 原樣回傳設定的 knobs＝今天的行為）。
  //  C1／C2 只收 "static"；C3-1 起另收 "core.v1"（TACTICAL_DIRECTOR_MODES）；其他值一律拒絕，避免有人開啟尚未實作的行為（RS-1 精神）。
  //  v20 三份 ruleset 不加此欄位（整份進 setup 雜湊，加欄位會改變每一份 setup 的身分）。
  if (r?.layers && "tacticalDirector" in r.layers && !TACTICAL_DIRECTOR_MODES.includes(r.layers.tacticalDirector)) errors.push("tacticalDirector");
  //  C3-1 laneFrame：可選層——有這個鍵就必須是 LANE_FRAMES 之一（缺少 ≡ "legacyMirror"）。
  if (r?.layers && "laneFrame" in r.layers && !LANE_FRAMES.includes(r.layers.laneFrame)) errors.push("laneFrame");
  //  jungleCamp：可選層——有這個鍵就必須是 JUNGLE_CAMPS 之一（缺少 ≡ "legacy"）。
  if (r?.layers && "jungleCamp" in r.layers && !JUNGLE_CAMPS.includes(r.layers.jungleCamp)) errors.push("jungleCamp");
  if (r?.layers && "invasion" in r.layers && !INVASIONS.includes(r.layers.invasion)) errors.push("invasion");
  if (r?.layers && "safeRoute" in r.layers && !SAFE_ROUTES.includes(r.layers.safeRoute)) errors.push("safeRoute");
  //  moba-sim.v24 候選的層：有這個鍵就必須是登錄的值（缺少 ≡ 預設）。
  if (r?.layers && "taskArbitration" in r.layers && !TASK_ARBITRATIONS.includes(r.layers.taskArbitration)) errors.push("taskArbitration");
  if (r?.layers && "taskCommit" in r.layers && !TASK_COMMITS.includes(r.layers.taskCommit)) errors.push("taskCommit");
  if (r?.layers && "tacticExec" in r.layers && !TACTIC_EXECS.includes(r.layers.tacticExec)) errors.push("tacticExec");
  if (r?.layers && "mathKernel" in r.layers && !MATH_KERNELS.includes(r.layers.mathKernel)) errors.push("mathKernel");
  //  moba-sim.v29：可選層 heroRevive（缺少 ≡ off）。
  if (r?.layers && "heroRevive" in r.layers && !HERO_REVIVES.includes(r.layers.heroRevive)) errors.push("heroRevive");
  //  moba-sim.v34：可選層 masteryLoadout（缺少 ≡ "static"）。
  if (r?.layers && "masteryLoadout" in r.layers && !MASTERY_LOADOUTS.includes(r.layers.masteryLoadout)) errors.push("masteryLoadout");
  //  moba-sim.v35：可選層 combatDecision（缺少 ≡ "off"）；單方的值只准出現在工具規則集。
  if (r?.layers && "combatDecision" in r.layers && !COMBAT_DECISIONS.includes(r.layers.combatDecision)) errors.push("combatDecision");
  if (r?.layers && (r.layers.combatDecision === "v1.blue" || r.layers.combatDecision === "v1.red") && r.kind !== "tool") errors.push("combatDecision one-sided outside tool");
  //  moba-sim.v36：五個可選層（缺少 ≡ 第一個值）。
  for (const [key, values] of Object.entries(V36_LAYERS)) if (r?.layers && key in r.layers && !values.includes(r.layers[key])) errors.push(key);
  //  moba-sim.v37：可選層 heroMechanics（缺少 ≡ "off"）。
  if (r?.layers && "heroMechanics" in r.layers && !HERO_MECHANICS.includes(r.layers.heroMechanics)) errors.push("heroMechanics");
  //  moba-sim.v38：可選層 masteryCurve（缺少 ≡ "v1"）。
  if (r?.layers && "masteryCurve" in r.layers && !MASTERY_CURVE_MODES.includes(r.layers.masteryCurve)) errors.push("masteryCurve");
  //  Phase 3a-B 第一階段：可選層 templateBalance——有這個鍵就必須是已登錄的修正表 id（缺少 ≡ 出貨版模板）。
  if (r?.layers && "templateBalance" in r.layers && !TEMPLATE_BALANCES.includes(r.layers.templateBalance)) errors.push("templateBalance");

  // RS-1: For production rulesets, every enabled layer must have its flag in releaseRequirements
  if (r?.kind === "production") {
    for (const [layer, flag] of Object.entries(LAYER_RELEASE_FLAG)) {
      if (r.layers?.[layer] === true && !r.releaseRequirements?.includes(flag)) {
        errors.push(`layer ${layer} requires ${flag}`);
      }
    }
    //  RS-1 擴充（C3-1，D-15）：非 static 的 Director 模式必須列它的正式旗標；
    //  releaseRequirements 只能是正式旗標（DEV 網址開關不得出現在正式規則集）。
    const mode = tacticalDirectorModeOf(r);
    if (mode !== DEFAULT_TACTICAL_DIRECTOR_MODE && TACTICAL_DIRECTOR_MODES.includes(mode)) {
      const flag = TACTICAL_DIRECTOR_RELEASE_FLAG[mode];
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`tacticalDirector ${mode} requires ${flag ?? "a release flag"}`);
    }
    const jc = jungleCampOf(r);
    if (jc !== DEFAULT_JUNGLE_CAMP && JUNGLE_CAMPS.includes(jc)) {
      const flag = rulesetLayerFlagOf(r, "jungleCamp") ?? JUNGLE_CAMP_RELEASE_FLAG[jc];   // v36：規則集專屬旗標（其他規則集＝原表）
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`jungleCamp ${jc} requires ${flag ?? "a release flag"}`);
    }
    const iv = invasionOf(r);
    if (iv !== DEFAULT_INVASION && INVASIONS.includes(iv)) {
      const flag = INVASION_RELEASE_FLAG[iv];
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`invasion ${iv} requires ${flag ?? "a release flag"}`);
    }
    const sr = safeRouteOf(r);
    if (sr !== DEFAULT_SAFE_ROUTE && SAFE_ROUTES.includes(sr)) {
      const flag = SAFE_ROUTE_RELEASE_FLAG[sr];
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`safeRoute ${sr} requires ${flag ?? "a release flag"}`);
    }
    const ta = taskArbitrationOf(r);
    if (ta !== DEFAULT_TASK_ARBITRATION && TASK_ARBITRATIONS.includes(ta)) {
      const flag = TASK_ARBITRATION_RELEASE_FLAG[ta];
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`taskArbitration ${ta} requires ${flag ?? "a release flag"}`);
    }
    const tc = taskCommitOf(r);
    if (tc !== DEFAULT_TASK_COMMIT && TASK_COMMITS.includes(tc)) {
      const flag = rulesetLayerFlagOf(r, "taskCommit") ?? TASK_COMMIT_RELEASE_FLAG[tc];   // v31p：規則集專屬旗標（其他規則集＝原表）
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`taskCommit ${tc} requires ${flag ?? "a release flag"}`);
    }
    const te = tacticExecOf(r);
    if (te !== DEFAULT_TACTIC_EXEC && TACTIC_EXECS.includes(te)) {
      const flag = TACTIC_EXEC_RELEASE_FLAG[te];
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`tacticExec ${te} requires ${flag ?? "a release flag"}`);
    }
    const mk = mathKernelOf(r);
    if (mk !== DEFAULT_MATH_KERNEL && MATH_KERNELS.includes(mk)) {
      const flag = rulesetLayerFlagOf(r, "mathKernel") ?? MATH_KERNEL_RELEASE_FLAG[mk];   // v31d：規則集專屬旗標（其他規則集＝原表）
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`mathKernel ${mk} requires ${flag ?? "a release flag"}`);
    }
    //  v29：heroRevive 非 off ⇒ 必須列層旗標；規則集 id 綁了旗標 ⇒ 必須列（v20～v27 沒有項目 ⇒ 不影響）。
    const hr = heroReviveOf(r);
    if (hr !== DEFAULT_HERO_REVIVE && HERO_REVIVES.includes(hr)) {
      const flag = HERO_REVIVE_RELEASE_FLAG[hr];
      if (!flag || !r.releaseRequirements?.includes(flag)) errors.push(`heroRevive ${hr} requires ${flag ?? "a release flag"}`);
    }
    const rf = Object.prototype.hasOwnProperty.call(RULESET_RELEASE_FLAG, String(r?.rulesetId)) ? RULESET_RELEASE_FLAG[r.rulesetId] : null;
    if (rf && !r.releaseRequirements?.includes(rf)) errors.push(`ruleset ${r.rulesetId} requires ${rf}`);
    //  v27：simVersion 綁了正式旗標的正式規則集必須列它（v20～v26 沒有項目 ⇒ 不影響）。
    const svf = Object.prototype.hasOwnProperty.call(SIM_VERSION_RELEASE_FLAG, String(r?.simVersion)) ? SIM_VERSION_RELEASE_FLAG[r.simVersion] : null;
    if (svf && !r.releaseRequirements?.includes(svf)) errors.push(`simVersion ${r.simVersion} requires ${svf}`);
    for (const f of Array.isArray(r.releaseRequirements) ? r.releaseRequirements : []) {
      if (!RELEASE_FLAGS.includes(f)) errors.push(`releaseRequirements: ${String(f)} is not a release flag`);
    }
  }

  return { ok: errors.length === 0, errors };
}
