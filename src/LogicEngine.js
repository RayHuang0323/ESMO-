// ============================================================================
//  LogicEngine.js  —  對戰大腦（純邏輯，無 React / 無 three）
//  - tick(dt) 推進一個模擬步；snapshot() 產生可序列化狀態
//  - 不依賴任何渲染層 → 可直接搬到 Node.js 當作多人伺服器的權威模擬
//  注意：此檔行為與沙盒 App.jsx 內聯引擎逐行一致，數值未更動。
//
//  Sprint24：戰術層（configureMatch）——嚴格附加，不重構：
//  - 不呼叫 configureMatch ⇒ 行為與 rng 序列與舊版完全一致（regress 基準不變）。
//  - 呼叫後啟用行為權重：團戰/龍/巴龍參與率、撤退門檻、推線深度、打野 Gank
//    路線、開局入侵、輔助遊走、帶線分推。knobs 形狀由呼叫端準備
//    （platform/contracts/MobaTacticConfig.toEngineTactic），本檔不 import 契約。
//  - 戰術只改「行為權重 / 傾向 / 時機 / 路線 / 風險」；沒有任何傷害、勝率、
//    金錢係數，勝負仍由陣容 loadout、比分、經濟、地圖事件與 seed 決定。
//  - 戰術層用獨立 rng2 流（同 seed + 同戰術 ⇒ 同結果；不污染主 rng 序列）。
//  - tacticExec 統計 = 引擎真實計數（Gank/入侵/會戰/分推/龍巴龍/推塔波次），
//    只在啟用戰術時出現在 snapshot（舊消費者零影響）。
// ============================================================================

import {
  clamp, dist, posOnLane, laneLength, WALLS, PITS, BASE, FOUNTAIN, TOWER_T,
  ROLES, ROLE_LANE, worldLaneForSide, sideRelativeLane,
  toSideRelativePoint, fromSideRelativePoint,
  TOWER_HP, NEXUS_HP, SIDE, BUSHES, CAMPS, WORLD_BOUNDS, INVASION_POINT, RIVER,
} from "./gameData.js";
//  H.2：英雄碰撞與尋路的**唯一真實來源**。
//  ⚠ 這裡刻意**不再** import gameData.WALLS：那是 28 個手寫圓，和畫面上的真實牆體
//    對不起來（英雄會穿基地牆、穿岩壁、穿塔、穿主堡、穿坑壁）。H.2 起碰撞一律走
//    mobaNavigation（由地圖 wallItems 柵格化的距離場 + 動態結構圓）。
//    `gameData.WALLS` 只剩 legacy 畫面在用，不再是碰撞來源。
import {
  HERO_RADIUS, moveTowards, projectToWalkable, findPath, recenterToCorridor, lineWalkable, structureList, isWalkable,
  findPathV27,
} from "./battle/moba/nav/mobaNavigation.js";
//  H.2：塔位的單一真實來源（由地圖呈現座標推回 lane t），取代 posOnLane(lane, TOWER_T)。
import {
  towerPlacementById, nexusGuardPlacementById,
} from "./battle/moba/map/mobaTowerPlacement.js";
// S29：本場英雄等級/XP 與模擬節奏常數（純資料 + 純函式；引擎不自己定義曲線）
import {
  rulesFor, XP, addMatchXp, powerMultFor, hpMultFor, xpToNext,
} from "./battle/moba/matchProgression.js";
//  Item System v1 M2：裝備層（opt-in；未 configureItems ⇒ 完全不執行 ⇒ legacy 逐位元不變）
import { ItemsEngineRuntime } from "./battle/moba/items/itemsEngineRuntime.js";
import { OBJ_SKILL_MECHANICS, LANE_SKILL_SINGLE, LANE_SKILL_AREA } from './battle/moba/skills/heroSkillTargetCapabilities.js';
import {
  HERO_SKILL_LEVEL_CONTRACT, SKILL_LEVEL_CAPS, skillLevelsAtMatchLevel,
  applySkillLevelToRule, nextSkillUnlock,
  shownCooldown,
} from './battle/moba/skills/heroSkillLevels.js';
import { curveKAt, phaseIndexOf } from './battle/moba/heroPowerCurve.js';
//  moba-sim.v35 候選（Tactical AI v35，TD-102）：戰鬥決策共用接口 CombatDecision.v1（只在 combatDecision 層開啟時使用）。
import { createEvolution } from './battle/moba/evolution/encounter.js';
import { CORE as HERO_EVOLUTION_CORE } from './battle/moba/evolution/continuum.js';
import { COMBAT_DECISION_MODES, sidesOf as cdSidesOfV35, buffWindow as cdBuffWindowV35, pickAlly as cdPickAllyV35, pickEnemyTarget as cdPickEnemyTargetV35, teamFocus as cdTeamFocusV35, engageBias as cdEngageBiasV35 } from './battle/moba/ai/combatDecisionV1.js';
import { OBJECTIVE_LAYOUT, normalizeObjectiveLayout, objectivePitsFor } from './platform/contracts/objectiveLayout.js';
//  Phase 3a-C2：戰術資料（knobs／Tactical Identity／戰術階段）的唯一讀取入口（static 模式＝設定值原樣回傳）。
import { createTacticalDirector } from "./battle/moba/tactics/tacticalDirector.js";
//  moba-sim.v25 候選（C1 決定性數學核心，Owner 2026-11-23 核准）：mathKernel "det.v1" ⇒ 模擬中的 sin／cos／atan2／acos／asin 與整數次方改走 DetMath.v1。
//  沒有這個層的規則集（v20～v24 全部）⇒ 一律呼叫原本的 Math.* 與 ** 運算子，結果逐位元不變。
import { detSin, detCos, detAtan2, detAcos, detAsin, detPowInt } from "./battle/moba/sim/detMath.js";
//  moba-sim.v26（C2 det.v2）：模擬數學情境（原生＝Math.hypot 原式；det.v2＝DetHypot.v1）。
import { hypot as kHypot, withSimKernel, currentSimKernel, simKernelFor } from "./battle/moba/sim/simMathContext.js";
import { createTaskArbitrationLedger, movedTarget as arbMovedV24 } from "./battle/moba/tactics/taskArbitrationLedger.js";
import { createTacticExecState, tacticExecTick, invadeGuard as tacInvadeGuardV24, invadeLead as tacInvadeLeadV24, partnerStep as tacPartnerStepV24, defendStep as tacDefendStepV24, endgameEscortLane as tacEndgameLaneV24, endgameTick13 as tacEndgameTickV24 } from "./battle/moba/tactics/tacticExecV24.js";

const MAP_EDGE_PAD = 3;
//  H.2 導航調參：近場預判距離與重算路徑的冷卻（tick）。
//  ⚠ 冷卻不能太長：20 tick（10 模擬秒）時英雄會抱著過期路徑繼續磨牆；8 tick 實測
//  把「泉水→中線」的行軍時間從 193s 拉回接近舊引擎的 146s，而 A* 只要 1.3ms。
const NAV_LOOKAHEAD = 25;
//  CombatState.v1：持續狀態生命期契約版本與結束紀錄保留筆數（見 _combatStateStep）。
export const COMBAT_STATE_VERSION = "CombatState.v1";
const CS_LOG_MAX = 160;
//  本場永久狀態（龍層、龍魂）的哨兵到期值：遠大於模擬上限，保持 JSON 可序列化、Replay 區間可排序。
export const CS_PERMANENT = 99999;
const NAV_REPATH_CD = 8;
const clampMapX = (x) => clamp(x, WORLD_BOUNDS.minX + MAP_EDGE_PAD, WORLD_BOUNDS.maxX - MAP_EDGE_PAD);
const clampMapY = (y) => clamp(y, WORLD_BOUNDS.minY + MAP_EDGE_PAD, WORLD_BOUNDS.maxY - MAP_EDGE_PAD);
//  Tactical AI Phase 1（v19）：塔邊遲滯狀態用的穩定鍵（塔物件沒有 id；陣營＋座標唯一且可序列化）。
const towerKeyV19 = (tw) => `${tw.side}:${tw.pos.x}:${tw.pos.y}`;
//  Milestone J：召喚師技能的特效顏色。舊碼是「flash 黃、其餘綠」的三元式，
//  第二格能放八種技能之後，畫面上會分不出剛剛放的是治療還是點燃。
const SPELL_FX_COLOR = {
  flash: 0xfde047, smite: 0x22c55e, teleport: 0x38bdf8, heal: 0x4ade80,
  barrier: 0x93c5fd, ignite: 0xf97316, ghost: 0xc4b5fd, cleanse: 0x67e8f9,
};

const NEUTRAL_ROAM = { roamSightAdj: 0, roamInfoAdj: 0, roamGateAdj: 0, roamFollowAdj: 0 };
//  Combat Quality v1：這些狀態代表「推進意圖／回防」，英雄會全力清兵；其餘狀態只補刀。
//  ⚠ 「推進」（對線時往前線建築壓）**不算**清線意圖：它是對線的常態，算進去等於恢復全力清兵，
//    雙人路又會推垮單人路（實測上路第一座塔 38:2）。
const FARM_CLEAR_STATES = new Set(["圍攻", "攻門牙塔", "圍攻主堡"]);

//  feature/moba-spectacle-vision（objSkillV1）：可對中立目標施放的技能機制。
//  只收「有傷害、施法者不位移、不必須作用在英雄身上」的機制；位移／拉人／嘲諷／牆等不收。
//  feature/moba-lane-jungle-balance（laneSkillV1）：技能清兵只允許「純傷害」類型。
//  控制類（定身／暈／沉默／標記）不為了清兵浪費；位移類本來就不在 OBJ_SKILL_MECHANICS；大招（R）另外排除。
const OBJ_SKILL_ULT = new Set([
  "delayed-area", "area-dot", "area-root", "area-control", "area-silence", "area-mark",
  "split-projectile", "silence-target", "execute-strike", "multi-strike",
]);

//  jungleCamp "v2" 的站位內縮距離：要小於打野對營地成員的傷害距離（3.5，campHits 的 dist 條件）。
const CAMP_STAND_INSET = 2.0;
//  invasion "v2" 的參數（moba-sim.v22 候選）。只在規則集帶 invasion 層時使用；全部是常數、沒有擲骰。
//   windowSec     入侵窗：從開局算起（舊式 35 秒只夠走到入口）。野怪第 30 秒才出生，所以要留時間走過去、打、搶。
//   abortHp       入侵者血量低於這個比例就放棄（高於一般撤退門檻：入侵是賭一把，不是拚命）
//   abortFoes     身邊 nearRadius 內的敵方英雄 ≥ 這個數 ⇒ 被圍，放棄
//   waitSpawnSec  沒有可打的敵方營地時，只要有一座在這麼多秒內會出生 ⇒ 往入口走、站著等；否則放棄。
//                 40 秒＝涵蓋開局的走位：野怪第 30 秒才出生，而入侵者第 0 秒就出發（第一版只設 12 秒，開局第一刻就判「沒目標」，15/15 次入侵都立刻結束）。
const INVASION_V2 = Object.freeze({ windowSec: 90, abortHp: 0.55, abortFoes: 2, nearRadius: 14, waitSpawnSec: 40 });
//  safeRoute 層 v1（moba-sim.v23 候選；Owner 2026-11-12：入侵後撤退繞向敵塔送死）的常數：
//   危險半徑＝敵塔射程＋towerSafePad（與 M1.7 塔區退出同一個餘裕）；繞行點放在危險半徑外 detourExtra。
//   「目的地本身就在危險半徑內」＝有意進塔（圍攻／推線／越塔）⇒ 交給既有的塔區規則，不繞。
const SAFE_ROUTE_V1 = Object.freeze({ detourExtra: 1.5 });
//  safeRoute v2（v23 塔邊決策）：避塔後的承諾秒數（同一座塔擋下的任務，承諾期內不再派回去，除非進塔有理由）。
//  4 秒＝涵蓋決策層一次重判（decisionEvalPeriod）加上 v19 塔區承諾上限 3.5 秒。
const TOWER_EDGE_V23 = Object.freeze({ commitSec: 4 });
//  safeRoute v3（v23 塔邊等待小修，Owner 2026-11-13）＝v2 全部行為＋塔邊等待依情境重新決策（_towerEdgeRedecideV23）。
//  v2 的等待只要決策層對那座塔還有退的理由就無限延長（複驗 160 場生涯 31 次 ≥ 20 秒，3/9 段在等待中被消耗到 22–40% 血）。
//   hurtDrop／hurtRecentSec  這段等待中從最高血量掉了 hurtDrop 以上，而且最近 hurtRecentSec 秒內還在受傷 ⇒ 持續受傷
//   threatRadius             這個半徑內敵方英雄多於己方（不含自己）⇒ 敵方威脅
//   recoverEtaSec            安全時，以脫戰回復速率（含脫戰延遲）估計回到進塔血量門檻的秒數；超過就不原地等，改撤退
//   waveSoonDist             己方最前面的小兵離那座塔不到「射程＋這個距離」⇒ 兵線即將抵達，值得等（同 waitWaveRange 28）
//   maxWaitSec               「回血等待」與「等兵線」共同的上限（後備，不是主要出口）；到期依血量撤退或退回己方兵線
//  safeRoute v4（v23 導航與移動安全）：撤退被危險圓包住時挑路線的成本＝路線格數＋exposureK × 落在被放行那座塔射程內的格數。
//  只比射程內格數會選到「少挨 1 格、卻多繞 55 格深入敵方野區」的路線（藍方上路一、二塔之間的口袋實測）；4＝射程內一格當成五格。
const NAV_SAFETY_V23 = Object.freeze({ exposureK: 4, tryDisks: 3 });
const TOWER_EDGE_REDECIDE_V23 = Object.freeze({ hurtDrop: 0.08, hurtRecentSec: 1.5, threatRadius: 10, recoverEtaSec: 8, waveSoonDist: 28, maxWaitSec: 12 });
/** 線段 a→b 是否穿過圓 c（{x, y, r}）。safeRoute v1 用。 */
function segHitsDisk(a, b, c) {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const u = L2 > 0 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / L2)) : 0;
  return kHypot(a.x + dx * u - c.x, a.y + dy * u - c.y) < c.r;
}

export class LogicEngine {
  //  jungleCamp 層（moba-sim.v22 候選）：這個引擎的 configureMatch 認得 `jungleCamp`；組裝器以此做能力檢查。
  static SUPPORTS_JUNGLE_CAMP = true;
  //  invasion 層（moba-sim.v22 候選）：configureMatch 認得 `invasion`；組裝器以此做能力檢查。
  static SUPPORTS_INVASION = true;
  //  safeRoute 層（moba-sim.v23 候選）：configureMatch 認得 `safeRoute`；組裝器以此做能力檢查。
  static SUPPORTS_SAFE_ROUTE = true;
  //  moba-sim.v24 候選：configureMatch 認得 `taskArbitration`（任務仲裁紀錄）與 `taskCommit`（推進是否承諾）；組裝器以此做能力檢查。
  static SUPPORTS_TASK_ARBITRATION = true;
  static SUPPORTS_TASK_COMMIT = true;
  //  v24 Sprint 1：configureMatch 認得 `tacticExec`（自適應戰術執行 TacticalExecution.v1）。
  static SUPPORTS_TACTIC_EXEC = true;
  //  moba-sim.v25 候選（C1）：configureMathKernel 認得 mathKernel "det.v1"；組裝器以此做能力檢查。
  static SUPPORTS_MATH_KERNEL = true;
  //  moba-sim.v29（Modular Feature Recovery）：configureMatch 認得 `heroRevive`（v1）；組裝器以此做能力檢查。
  static SUPPORTS_HERO_REVIVE = true;
  //  moba-sim.v30（Hero Revive v2，2026-12-06）：configureMatch 另外認得 heroRevive "v2"（不重置冷卻＋清除上一個生命週期的負面狀態）。
  static SUPPORTS_HERO_REVIVE_V2 = true;
  //  moba-sim.v31（MOBA Core Unification，TD-87）：有獨立的 configureHeroRevive（復活層不依賴戰術）；組裝器以此做能力檢查。
  static SUPPORTS_HERO_REVIVE_CONFIG = true;
  //  moba-sim.v32（MOBA Core v32 Finalization，TD-91）：configureHeroRevive 另外認得 heroRevive "v3"（v2＋執行時重新確認復活合法性）。
  static SUPPORTS_HERO_REVIVE_V3 = true;
  //  moba-sim.v35 候選（Tactical AI v35，TD-102）：有 configureCombatDecision（CombatDecision.v1）；組裝器以此做能力檢查。
  static SUPPORTS_COMBAT_DECISION = true;
  //  moba-sim.v36 候選（Core v36）：有 configureCoreV36（野怪營、地圖對稱、減傷期限、主堡同時倒下）；組裝器以此做能力檢查。
  static SUPPORTS_CORE_V36 = true;
  //  C3-1 laneFrame（TD-3A-23 §2.4-9）：這個引擎的 configureMatch 認得 `laneFrame` 並原樣交給 Director（轉換在 Director）。
  //  組裝器以此做能力檢查：規則集要求 teamRelative、引擎卻沒有宣告 ⇒ deps_missing（ESMO_BALANCE_ROOT 跨樹 A/B 不得默默照對調跑）。
  static SUPPORTS_LANE_FRAME = true;
  /**
   * @param {number} seed
   * @param {object|null} loadout   Hero Progress（英雄熟練 → power/tough 倍率）
   * @param {object} [opts]
   * @param {"v1"|"v2"} [opts.rules="v2"]  模擬規則集。
   *   v2（預設）= S29 校準後：本場 XP/等級、真實移速、修好的小兵拆塔。
   *   v1        = S28 之前的舊節奏（**壞的**），只保留供 baseline 對照與回歸比較。
   */
  constructor(seed = 1, loadout = null, opts = {}) {
    //  moba-sim.v26（C2）：模擬數學核心在**建構時**決定（塔位、出生點都在建構子裡算）。不可列舉 ⇒ 不進狀態雜湊與 snapshot。
    //  沒有 opts.mathKernel ⇒ 原生核心，與之前同一條路徑（v20～v25 不變）。
    Object.defineProperty(this, "_simKernel", { value: simKernelFor(opts?.mathKernel), enumerable: false });
    if (this._simKernel.det) withSimKernel(this._simKernel, () => this._initEngine(seed, loadout, opts));
    else this._initEngine(seed, loadout, opts);
  }

  /** 原本的建構子內容（逐字未改；預設值已由 constructor 套用）。 */
  _initEngine(seed, loadout, opts) {
    let x = seed | 0; this.rng = () => ((x = (x * 1664525 + 1013904223) & 0xffffffff) >>> 0) / 0xffffffff;
    this.seed = seed | 0;          // S24：保留 seed 供戰術層 rng2 派生
    this._initTacV20();
    //  v16 Objective Layout：預設 STANDARD；_objPits=null ⇒ _pitOf 回傳原本的 PITS（逐位元不變）
    this.objectiveLayout = OBJECTIVE_LAYOUT.STANDARD; this._objPits = null; this._layoutConfigured = false;
    this.tacticOn = false;         // S24：未 configureMatch ⇒ 全部戰術程式碼不生效
    this._detMath = false;         // C1：未 configureMathKernel("det.v1") ⇒ 三角函數與次方一律走原生 Math（舊版本逐位元不變）
    this.director = null;          // Phase 3a-C2：Tactical Director（configureMatch 才建立；null ⇒ 讀取點走原式）
    this.playerStatsOn = false;    // S28：未 configurePlayers ⇒ 全部能力程式碼不生效
    this.heroesOn = false;         // H：未 configureHeroes ⇒ 全部英雄定位程式碼不生效
    this.hmod = {}; this.heroMeta = null;
    this.spellsOn = false;         // J：未 configureSpells ⇒ 全部召喚師技能 v2 程式碼不生效
    this.spellMeta = null;
    this.itemsOn = false;          // Item System M2：未 configureItems ⇒ 全部裝備程式碼不生效
    this.items = null;
    this.heroSkillsOn = false;     // Explicit opt-in; no roster/contract = historical sequence.
    this.heroSkills = null;
    this.rules = rulesFor(opts.rules);   // S29：模擬規則集（v2 預設）
    const R = this.rules;
    this.t = 0; this.over = false; this.winner = null;
    this.bK = 0; this.rK = 0; this.bGold = 500; this.rGold = 500;
    this.mid = 0; this.fx = []; this.waveTimer = R.waveFirst; this.feed = [];
    this.objectiveLog = []; this._objLogSeq = 0;   // 大型物件擊殺事件（只記錄；見中立目標擊殺區塊）
    this.waveNo = 0;             // H.3：兵線波次序號（只供 snapshot / Replay / 呈現）
    this._fxSeq = 0;             // H.3：技能事件序號（Replay 跨取樣窗去重）

    this.players = [];
    ["blue", "red"].forEach((side) => {
      ROLES.forEach((role, i) => {
        const baseTough = [1.6, 1.15, 0.9, 0.8, 1.25][i];
        const basePower = [30, 34, 36, 42, 18][i];
        // Sprint08：Hero Progress loadout（等級屬性；無 loadout 時 = 原基準值）
        const lo = loadout?.[side[0] + (i + 1)] ?? null;
        const tough = lo ? baseTough * lo.toughMult : baseTough;
        const power = lo ? basePower * lo.powerMult : basePower;
        const lv = lo?.level ?? 1;
        const f = FOUNTAIN[side];
        const playerId = side[0] + (i + 1);
        // 同職業鏡像局若所有輸入完全相同，雙方會同時接戰／同時撤退而永遠無法收尾。
        // 用 seed + playerId 的固定 hash 作「平手裁決」；不抽 rng、不依迭代順序、
        // 不改任何數值，跨 seeds 對藍紅自然對稱。
        let decisionHash = 2166136261;
        for (const ch of `${this.seed}:${i + 1}`) {
          decisionHash = Math.imul(decisionHash ^ ch.charCodeAt(0), 16777619) >>> 0;
        }
        const decisionMagnitude = 0.15 + ((decisionHash >>> 1) % 41) / 1000;
        const preferBlue = (decisionHash & 1) === 0;
        const decisionTemper = (preferBlue === (side === "blue") ? 1 : -1) * decisionMagnitude;
        //  ⚠ 生成點必須落在可走區。泉水池只有 ±3 的散佈範圍，但泉水外圈牆
        //  （fountain_rim）就貼在旁邊 ⇒ 直接用亂數散佈時實測 10 人裡會有 2 人
        //  一出生就站在牆裡（淨距 1.00 < 英雄半徑 2.4，H.2-close 真實 Chrome 驗收抓到）。
        //  一旦站進牆裡，`moveTowards` 的起點自救只在「投影找得到落點」時有效，
        //  找不到就整場黏在牆裡不動 ⇒ 必須在生成當下就投影。
        //  ⚠ v1/v2 不走這條（它們是歷史基準，維持原本的亂數座標）。
        const spawnRaw = { x: f.x + (this.rng() - 0.5) * 6, y: f.y + (this.rng() - 0.5) * 6 };
        const spawn = R.navCollision
          ? projectToWalkable(spawnRaw.x, spawnRaw.y, HERO_RADIUS, null)
          : spawnRaw;
        const canonicalLane = ROLE_LANE[role];
        this.players.push({
          id: playerId, side, role,
          // P0-A 只屬於現行 v3；v1/v2 的歷史物件形狀與 world-space lane 不動。
          ...(R.sideRelativeFormationMovement
            ? { canonicalLane, lane: worldLaneForSide(side, canonicalLane) }
            : { lane: canonicalLane }),
          pos: { x: spawn.x, y: spawn.y },
          maxHp: 600 * tough, hp: 600 * tough, power, tough,
          dead: false, respawn: 0, state: "對線", atkCd: 0, gold: 0,
          k: 0, d: 0, // Sprint04：個人擊殺/死亡累計（純附加儀器化，供呈現層讀取）
          a: 0, dmg: 0, heal: 0, hitBy: new Map(), // Sprint06：助攻/傷害/治療儀器化（純附加）
          twrDmg: 0, // Sprint07：個人推塔傷害（純附加）
          lv, // Sprint08：**英雄熟練等級**（跨場，來自 Hero Progress loadout）— 不是本場等級
          // ── S29：本場英雄等級（單場，終局丟棄）──────────────────────────
          //   與上面的 lv 是**兩套資料**，刻意不同名以防混用（見 matchProgression.js 檔頭）。
          mlv: 1, mxp: 0, mxpBank: 0, xpLevelTick: -Infinity,
          basePower: power,        // Lv1 基準（等級成長以此為錨，不會累乘漂移）
          baseMaxHp: 600 * tough,
          // ── S29B1（v3）交戰狀態機 / 召喚師技能欄位 ─────────────────────
          //   純資料欄位：v1/v2 完全不讀取 ⇒ 舊規則位元行為不變（不消耗 rng）。
          fsm: "LANE", fsmUntil: 0,     // 狀態機（LANE/SETUP/ENGAGE/CHASE/DISENGAGE/RETREAT/RECALL/RESPAWN/RETURN/OBJECTIVE/FARM/ROAM）
          reengageAt: 0,                // 重新接戰冷卻（復活鎖 / 團戰解散冷卻）
          joinEvalT: -1, joinGo: false, // 參團決策黏性（每 joinEvalPeriod 秒重評）
          objEvalT: -1, objGo: false,   // 目標參與決策黏性
          chaseId: null, chaseUntil: 0, chaseFrom: null,  // 追擊：對象 / 期限 / 錨點
          deathsT: [],                  // 近期死亡時刻（連死保守化觀測窗）
          contactSince: null,           // 連續接觸起點（killContext.duration 用）
          // Milestone D-fix2：v3 可解釋局部決策。只影響移動意圖；不抽 rng、
          // 不改傷害，snapshot 的 decision 供 verifier／完整戰鬥觀察使用。
          decisionAt: -1, decisionAction: "LANE", decisionTargetId: null,
          decisionScore: 0, decisionReasons: [], decisionTemper,
          sp: {                         // 召喚師技能（F/D 兩格）
            f: { id: "flash", readyAt: 0, lastUsedAt: null, lastReason: null, uses: 0 },
            d: role === "jungle"
              ? { id: "smite", readyAt: 0, lastUsedAt: null, lastReason: null, uses: 0 }
              : { id: null, status: "reserved" },   // 無可靠引擎作用點 ⇒ 明確 reserved，不虛構
          },
          // ── S29B3：回城 channel ─────────────────────────────────────────
          recallT: 0,          // 引導剩餘秒數（>0 = 回城中，原地不動）
          recallHpLast: 0,     // 上一 tick 血量（受擊中斷判定）
          recallCdAt: 0,       // 中斷後的重試冷卻
          //  Retreat Hold：本段撤退是否已惡化到「非回泉水不可」。
          //  黏性旗標（一旦為真就維持到本段撤退結束）⇒ 血量在門檻附近抖動時
          //  不會讓移動目標在「自家塔」與「泉水」之間來回跳。
          retreatDeep: false,
          //  Retreat Hold：這一 tick 是否處於「退守自家塔就地恢復」狀態。
          //  由移動決策階段寫入、由 `_combatStep` 的回復段讀取（兩相 tick 下
          //  移動已全數跑完才進交戰，順序安全）。
          retreatHolding: false,
          //  Retreat Re-evaluate：下一次撤退重評的時點。
          //  ⚠ 觸發分支每 tick 都會把它往後推 ⇒ 血量仍低於門檻時不會重評（正確：
          //     還在危險裡，沒有取消的道理）。只有血量回到門檻之上、觸發分支
          //     不再執行時，這個計時器才會到期 ⇒ 取消檢查自然只在「已脫離」時發生。
          retreatEvalT: 0,
          retreatCancelCdAt: 0,   // Retreat Re-evaluate：取消冷卻到期時點（打斷限制環）
          // Milestone D：有限時戰鬥 Buff／Debuff。until 是模擬秒絕對時間；
          // v1/v2 永遠不讀，snapshot 只輸出剩餘秒數。
          redBuffUntil: 0, blueBuffUntil: 0, redSlowUntil: 0,
          // Milestone J：召喚師技能 v2 的狀態欄。純資料：只有 `spellsOn`
          //   （configureSpells 之後）才會被讀寫 ⇒ 不呼叫就恆為初值，
          //   傷害與 rng 序列逐位元不變。
          shield: 0, shieldUntil: 0,          // 護盾（先扣盾再扣血）
          igniteUntil: 0, igniteBy: null,     // 點燃：持續傷害與擊殺歸屬
          healCutUntil: 0,                    // 治療減益（點燃附帶）
          hasteUntil: 0,                      // 幽魂：移速加成
          cleanseUntil: 0,                    // 淨化：短暫免疫再減速
        });
      });
    });

    this.towers = {};
    for (const lane of ["top", "mid", "bot"]) {
      ["blue", "red"].forEach((side) =>
        TOWER_T[side].forEach((t, tier) => {
          const id = `${side}_${lane}_${tier}`;
          //  H.2：塔位改採**單一真實來源**（地圖呈現座標）。
          //  舊寫法用 posOnLane(lane, TOWER_T) 算出來的位置，和畫面上畫的塔平均差 15.4
          //  單位（最大 25.7），而推塔判定距離只有 9 ⇒ 18 座塔有 12 座推不到。
          //  取不到 placement 時退回舊算法（不靜默變成 undefined）。
          //  ⚠ 只有 `navCollision` 規則集（v3）採用；v1/v2 是**歷史基準**，
          //  runtime29 §12/§23 會拿它們重現舊節奏，換了塔位就不再是同一個基準。
          const pl = R.navCollision ? towerPlacementById(id) : null;
          this.towers[id] = pl
            ? { side, lane, tier, t: pl.t, pos: { x: pl.x, y: pl.y }, hp: TOWER_HP, atkCd: 0, targetId: null, targetKind: null, lockShots: 0 }
            : { side, lane, tier, t, pos: posOnLane(lane, t), hp: TOWER_HP, atkCd: 0, targetId: null, targetKind: null, lockShots: 0 };
        }));
    }
    if (R.nexusGuards) {
      for (const side of ["blue", "red"]) {
        for (const index of [0, 1]) {
          const id = `${side}_nexus_${index}`;
          const pl = nexusGuardPlacementById(id);
          if (!pl) continue;
          this.towers[id] = {
            side, lane: "nexus_guard", tier: index,
            // 小兵路線尚未延伸進基地廣場；t 只作既有端點攻城判定，
            // 英雄、碰撞與 renderer 一律使用正式 pl.pos。
            t: side === "blue" ? 0.02 : 0.98,
            pos: { x: pl.x, y: pl.y },
            hp: R.nexusGuardHp ?? TOWER_HP, maxHp: R.nexusGuardHp ?? TOWER_HP,
            atkCd: 0, targetId: null, targetKind: null, lockShots: 0,
          };
        }
      }
    }
    this.towers["blue_nexus"] = { side: "blue", lane: "nexus", tier: 9, t: 0.02, pos: BASE.blue, hp: NEXUS_HP, atkCd: 0, targetId: null, targetKind: null, lockShots: 0 };
    this.towers["red_nexus"] = { side: "red", lane: "nexus", tier: 9, t: 0.98, pos: BASE.red, hp: NEXUS_HP, atkCd: 0, targetId: null, targetKind: null, lockShots: 0 };

    this.lanes = { top: { bm: [], rm: [] }, mid: { bm: [], rm: [] }, bot: { bm: [], rm: [] } };
    this.dragon = { alive: false, hp: 100, respawn: R.neutralObjectives ? R.dragonSpawn : 90, contested: false };
    this.baron = { alive: false, hp: 100, respawn: R.neutralObjectives ? R.baronSpawn : 300, contested: false };
    this._mid = 1;

    // ── S29B1（v3）：中立目標實體 / 狀態機隊伍層 / 技能與擊殺紀錄 ──────────────
    //   v1/v2：neutrals=null、fsm3=null ⇒ 舊路徑一行都不會執行。
    this.killContexts = [];   // [{ id, t, type, location, participants, startedAt, duration }]
    this.spellLog = [];       // [{ id, t, playerId, side, spell, reason, from, to }]
    this._spellSeq = 1;
    this.recallLog = [];      // S29B3：回城事件 [{ id, t, playerId, side, phase, from? }]
    this._recallSeq = 1;
    if (R.neutralObjectives) {
      const mk = (id, type, side, pos, maxHp, spawnAt, respawn, presentationKey = id) => {
        const isCamp = type === "camp" || type === "buff";
        // Milestone C-fix：營地不再是一條群體 HP。三個成員各自保有生命、
        // 受擊、攻擊 CD 與仇恨；offset 對齊既有 mapMonsterShapes 正式群體輪廓，
        // 不在引擎複製模型資料，也不改營地總 HP。
        const weights = type === "buff" ? [0.6, 0.2, 0.2] : [0.46, 0.29, 0.25];
        const offsets = type === "buff"
          ? [[0, 0], [-3.4, -3.5], [-3.4, 3.5]]
          : [[2.2, 0], [-2.2, -2.7], [-2.2, 2.7]];
        const members = isCamp ? offsets.map(([dx, dy], index) => ({
          id: `${id}:${index}`, index, dx, dy, pos: { x: pos.x + dx, y: pos.y + dy },
          homePos: { x: pos.x + dx, y: pos.y + dy }, hp: 0, maxHp: maxHp * weights[index],
          alive: false, targetId: null, atkCd: 0, hitAt: -Infinity, attackAt: -Infinity,
          spawnAt, respawnAt: spawnAt, deathAt: null, spawnedOnce: false,
          killerTeam: null, participants: new Set(), dmgBy: { blue: 0, red: 0 },
          _settled: false,
        })) : null;
        return {
          id, type, side, presentationKey, pos: { ...pos }, homePos: { ...pos }, alive: false, hp: 0, maxHp,
          spawnAt, respawnAt: spawnAt, respawn, killerTeam: null,
          deathAt: null, spawnedOnce: false,
          participants: new Set(), dmgBy: { blue: 0, red: 0 }, members,
          state: "idle", targetId: null, atkCd: 0, hitAt: -Infinity,
          attackAt: -Infinity,
          idlePhase: String(id).split("").reduce((n, ch) => (n * 33 + ch.charCodeAt(0)) % 628, 0) / 100,
        };
      };
      const list = [
        mk("dragon", "dragon", null, PITS.dragon, R.dragonHp, R.dragonSpawn, R.dragonRespawn ?? R.objRespawn),
        mk("baron", "baron", null, PITS.baron, R.baronHp, R.baronSpawn, R.baronRespawn ?? R.objRespawn),
        ...CAMPS.map((c) => mk(c.id, c.type, c.side, { x: c.x, y: c.y },
          c.type === "buff" ? R.buffCampHp : R.campHp, R.campFirstSpawn, R.campRespawn, c.presentationKey)),
      ];
      this.neutrals = { list, dragon: list[0], baron: list[1], camps: list.slice(2) };
    } else this.neutrals = null;
    const initSide = () => ({
      objEvalT: -1, objGo: false, objUntil: 0, objKey: null,
      gankLane: null, gankUntil: 0, gankNext: 45, dragonStacks: 0, baronBuffUntil: 0,
      // ── Milestone F：團戰勝方的主動權窗 ───────────────────────────────
      //   initKind: "baron" | "dragon" | "siege" | null；siege 時 initTarget 是塔 id。
      initUntil: 0, initKind: null, initTarget: null, initFrom: null,
      defendUntil: 0,          // 敗方：短暫回防窗
    });
    this.fsm3 = R.engagementFsm ? { blue: initSide(), red: initSide() } : null;
    this.hot3 = null;         // 上一 tick 的團戰熱點（解散 ⇒ 參與者 DISENGAGE）
    // Milestone F：進行中的團戰（帶遲滯；接觸暫斷不算結束）。v1/v2 永遠是 null。
    this.fight3 = null;
    this.fightLog = [];       // [{ start, end, dur, deaths, winner, kind, converted }]（觀測用）
    //  Combat Decision B：投入決策的純觀測容器**必須在 constructor 就存在**。
    //  ⚠ `_joinV3` 在**沒有呼叫 `configureMatch`** 時也會執行（regress / regress2
    //     不帶戰術）。初始化只放在 `configureMatch` 會讓那條路徑直接炸
    //     （實測：`Cannot read properties of undefined (reading 'blue')`）。
    //     `configureMatch` 仍會重設一次，讓每次設定戰術都從零開始計數。
    this.tfObs = { blue: this._newTfObs(), red: this._newTfObs() };
    this._tfEp = { blue: null, red: null };
  }

  /** Combat Decision B：投入決策觀測欄位（constructor 與 configureMatch 共用）。 */
  /** Tactical AI Phase 2（v20）觀測計數與呼叫清單（不影響模擬；量測與 gate 用）。 */
  _initTacV20() {
    //  Tactical AI Phase 2（v20）觀測計數（不影響模擬；量測與 gate 用）。
    const TS = () => ({ intent: {}, firstSight: 0, firstSightAllIn: 0, lowHpEngage: 0,
      waveHeld: 0, heldThenAllyDied: 0, roamAfterClear: 0, roamStart: 0, gankStart: 0, gankKill: 0, gankFail: 0, gankStartT: [],
      callIssued: {}, callAnswered: 0, callDeclined: 0, chaseDeclined: 0,
      smiteCamp: 0, smiteDragon: 0, smiteBaron: 0, objOpen: { dragon: 0, baron: 0 } });
    this.tacStatsV20 = { blue: TS(), red: TS() };
    this.callsV20 = { blue: [], red: [] };
    this._callLastV20 = { blue: {}, red: {} };
    this._waveHoldLogV20 = [];
  }
  _newTfObs() {
    return { soloEntry: 0, held: 0, releasedSync: 0, releasedTimeout: 0,
      entries: 0, readyAtEngage: 0, spreadSum: 0, spreadN: 0,
      commit: 0, hold: 0, decline: 0, badCommit: 0 };
  }

  // ── S24 戰術層 ────────────────────────────────────────────────────────────
  /** 中性 knobs = 舊版行為常數（joinFight 0.6 / retreatAt 0.25 / 偏移 0），新行為關閉 */
  _neutralKnobs() {
    return { tacticId: "neutral", joinFight: 0.6, dragonJoin: 0.6, baronJoin: 0.6, retreatAt: 0.25,
      laneOffset: { top: 0, mid: 0, bot: 0 }, splitLane: null, splitPush: 0,
      gankInterval: 45, gankWeights: { top: 1, mid: 1, bot: 1 }, invadeChance: 0, invadeWithMid: false, roamRate: 0 };
  }
  /**
   * 啟用戰術（最小改動入口；不呼叫 = 舊行為位元不變）。
   * @param {object} blue/red  行為權重 knobs（toEngineTactic 輸出形狀）
   * @param {object} meta      { tacticId, tacticName, version, opponentTacticId } → snapshot / BattleResult
   */
  /**
   * moba-sim.v25 候選（C1）：選擇模擬的數學核心。只有規則集帶 mathKernel 層時，組裝器才會在建構後第一個呼叫它。
   * "det.v1" ⇒ DetMath.v1（src/battle/moba/sim/detMath.js：只用規格保證精確的運算，Node 與各瀏覽器逐位元相同）。
   * "native" ⇒ 原生 Math（＝沒有呼叫）。其他值丟錯（組裝器已先擋）。
   */
  configureMathKernel(kernel) {
    if (kernel !== "native" && kernel !== "det.v1" && kernel !== "det.v2") throw new Error(`unknown math kernel "${kernel}"`);
    //  moba-sim.v26（C2）：det.v2 必須在建構時就選定（new LogicEngine(seed, loadout, { mathKernel: "det.v2" })），兩邊不一致直接丟錯。
    if ((kernel === "det.v2") !== !!this._simKernel?.det) throw new Error(`math kernel "${kernel}" does not match the kernel chosen at construction ("${this._simKernel?.id ?? "native"}")`);
    this._detMath = kernel === "det.v1" || kernel === "det.v2";   // det.v2 = DetMath.v1 三角／次方 + DetHypot.v1
  }

  //  C1：模擬裡所有三角函數與整數次方的唯一入口。非 det 時呼叫的就是原本的 Math.* ／ ** ⇒ 舊版本的引數、運算與結果完全相同。
  _sin(x) { return this._detMath ? detSin(x) : Math.sin(x); }
  _cos(x) { return this._detMath ? detCos(x) : Math.cos(x); }
  _atan2(y, x) { return this._detMath ? detAtan2(y, x) : Math.atan2(y, x); }
  _acos(x) { return this._detMath ? detAcos(x) : Math.acos(x); }
  _asin(x) { return this._detMath ? detAsin(x) : Math.asin(x); }
  _powInt(x, n) { return this._detMath ? detPowInt(x, n) : x ** n; }

  configureMatch({ blue = null, red = null, meta = null, identity = null, phases = null, laneFrame = null, jungleCamp = null, invasion = null, safeRoute = null, taskArbitration = null, taskCommit = null, tacticExec = null, heroRevive = null } = {}) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureMatch(...arguments));   // C2 det.v2
    if (!blue && !red) return;
    this.tacticOn = true;
    //  moba-sim.v24 候選：taskArbitration "v1" ⇒ 引擎每 tick 替每名存活英雄記一筆仲裁紀錄（this.arbLedger；只寫，不影響任何決定）。
    //  taskCommit "v19push" ⇒ v19 再任務承諾也承諾「推進」（預設 "v19"＝現狀）。缺少這兩個鍵 ⇒ 舊行為逐位元不變。
    this._arbV24 = taskArbitration === "v1";
    this._commitPushV24 = taskCommit === "v19push";
    if (this._arbV24) this.arbLedger = createTaskArbitrationLedger();
    //  v24 Sprint 1：tacticExec "adaptive.v1" ⇒ 入侵不再開局擲骰決定（亂數照樣抽，序列不變），改成整場評估（battle/moba/tactics/tacticExecV24.js）。
    //  需要 invasion "v2" 的執行生命週期；缺少這個鍵 ⇒ 舊行為逐位元不變。
    //  Sprint 1.1：tacticExec "adaptive.v1.1"＝同一個模組的修正版（編隊、動態撤退、野區機會成本）；"adaptive.v1" 原樣保留（工具重現 Sprint 1）。
    //  Sprint 1.2：再加 "adaptive.v1.2"（經濟、敵方營信念、傾向人數下限、威脅校準；都在 tacticExecV24.js）。
    //  Sprint 1.3：再加 "adaptive.v1.3"（終局護線；模組同上）。
    this._tacExecV24 = (tacticExec === "adaptive.v1" || tacticExec === "adaptive.v1.1" || tacticExec === "adaptive.v1.2" || tacticExec === "adaptive.v1.3") && invasion === "v2";
    this._tacExecVariant = this._tacExecV24 ? tacticExec : null;
    //  safeRoute 層（moba-sim.v23 候選）：缺少 ⇒ 舊行為逐位元不變。"v1" ⇒ 移動目標的直線路線穿過敵塔射程時先繞行（_safeWaypointV23）。
    //  "v2"（塔邊決策，同一個 v23 候選）＝v1 全部行為＋避塔有真正可走的射程外出口、不被站位層改寫成原地（_towerExitV23）。
    //  "v3"（2026-11-13 Owner 核准的塔邊等待小修；同一個 v23 候選）＝v2 全部行為＋塔邊等待依情境重新決策（_towerEdgeRedecideV23）。
    //  "v2" 保留且逐位元不變（新行為全部只看 _edgeRedecideV23）。
    //  "v4"（2026-11-13 導航與移動安全，同一個 v23 候選）＝v3 全部行為＋_navSafetyV23：
    //   ① 導航鏡射補上門牙塔（mobaNavigation.mirrorAlive；紅方半場的投影／尋路不再用錯的門牙塔存亡狀態）
    //   ② 塔內徑向退出不把撤退的人推進「四周都是危險圓」的死路 ③ 撤退被危險圓包住時走射程內最短的路線穿出去（_retreatCrossV23）。
    //  "v1"／"v2"／"v3" 保留且逐位元不變（新行為全部只看 _navSafetyV23）。
    //  "v5"（2026-11-14，同一個 v23 候選）＝v4 全部行為＋_quietPocketV23：v4 的獨立驗證（Seeds 97001–97079）量到生涯被塔擊殺 +25.5%
    //  （登記判準 N3 不通過，照實保留）——v3 把人推進口袋之後，附近沒有敵人時其實會在射程外回城；v4 一律要他穿塔回家，殘血時被塔打死。
    //   v5：口袋安靜（recall 啟動距離內沒有敵方英雄）⇒ 照 v3 退到射程外、原地等回城；只有受威脅時才照 v4 穿出去。
    //  "v4" 保留且逐位元不變（新行為只看 _quietPocketV23）。
    this._safeRouteV23 = safeRoute === "v1" || safeRoute === "v2" || safeRoute === "v3" || safeRoute === "v4" || safeRoute === "v5";
    this._towerEdgeV23 = safeRoute === "v2" || safeRoute === "v3" || safeRoute === "v4" || safeRoute === "v5";
    this._edgeRedecideV23 = safeRoute === "v3" || safeRoute === "v4" || safeRoute === "v5";
    this._navSafetyV23 = safeRoute === "v4" || safeRoute === "v5";
    this._quietPocketV23 = safeRoute === "v5";
    if (this._safeRouteV23) this.routeObs = { blue: { pathPlans: 0, radialExits: 0, blockedFallback: 0 }, red: { pathPlans: 0, radialExits: 0, blockedFallback: 0 } };
    if (this._towerEdgeV23) for (const sd of ["blue", "red"]) Object.assign(this.routeObs[sd], { edgeExits: 0, edgeExitRotated: 0, edgeExitNone: 0, edgeHolds: 0, edgeReleases: 0, blockedRelaxed: 0, blockedHold: 0 });
    if (this._navSafetyV23) for (const sd of ["blue", "red"]) Object.assign(this.routeObs[sd], { radialSkipped: 0, blockedCross: 0 });
    if (this._quietPocketV23) for (const sd of ["blue", "red"]) Object.assign(this.routeObs[sd], { pocketExit: 0, pocketHold: 0 });
    if (this._edgeRedecideV23) for (const sd of ["blue", "red"]) Object.assign(this.routeObs[sd], { edgeWaitRecover: 0, edgeWaitWave: 0, edgeRegroupHurt: 0, edgeRegroupThreat: 0, edgeRegroupNoWave: 0, edgeRegroupCap: 0, edgeRegroupHp: 0, edgeRetreatHurt: 0, edgeRetreatThreat: 0, edgeRetreatSlow: 0 });
    //  invasion 層（moba-sim.v22 候選）：同 jungleCamp——缺少 ⇒ 舊行為逐位元不變。"v2" ⇒ 擲中入侵的打野真的去打敵方野怪（_invadeStepV2），有失敗條件。
    this._invasionV2 = invasion === "v2";
    //  jungleCamp 層（moba-sim.v22 候選）：組裝器只在 ruleset 帶 jungleCamp 層時傳這個鍵；缺少 ⇒ 舊行為逐位元不變。
    //  "v2" ⇒ 打野打營地時站在成員朝營地中心的內側（_campStandTarget），不再被營地的 leash 重置打斷（Buff 營反覆回滿血）。
    this._jungleCampV2 = jungleCamp === "v2";
    this.tacticMeta = meta;
    const kBlue = blue ?? this._neutralKnobs(), kRed = red ?? this._neutralKnobs();
    //  Tactical Identity v1（moba-sim.v17）：同一份戰術契約的決策投影（toEngineTacticIdentity）。
    //  規則集 tacticIdentityV1 關閉或沒有傳 ⇒ null ⇒ 下面每個讀取點都走原式（逐位元不變）。
    const tid = identity && this.rules.tacticIdentityV1 ? { blue: identity.blue ?? null, red: identity.red ?? null } : null;
    //  Phase 3a-C2：引擎內每一個戰術讀取點都經 this.director（static ⇒ 回傳的就是上面這兩份物件，參照相同）。
    //  C3-1：組裝器只在 ruleset 的 tacticalDirector 為 core.v1 時傳 phases（每時期方針）；有才交給 Director，連同讀比賽時間的 clock。
    //  沒傳 ⇒ 引數與 C3-1 之前完全相同（static）。每時期的挑選只在 Director 裡做，引擎不看 phases 的內容。
    const directorArgs = { blue: kBlue, red: kRed, identity: tid };
    if (phases) { directorArgs.phases = phases; directorArgs.clock = () => this.t; }
    //  C3-1 laneFrame（TD-3A-23）：組裝器只在 ruleset 有 laneFrame 層時傳這個鍵；有才原樣交給 Director（轉換只在 Director 做）。
    //  沒傳 ⇒ Director 的預設 legacyMirror（與之前逐參照相同）。
    if (laneFrame !== null) directorArgs.laneFrame = laneFrame;
    this.director = createTacticalDirector(directorArgs);
    //  C3-1 E-1：舊的觀測欄位 this.tk／this.tid 已移除（aa38625 之後沒有任何讀者）；引擎內外都不得再有
    //  （tools/check_tactical_director_3c.mjs 掃原始碼，允許清單 0 筆）。要看設定值請問 this.director。
    if (this.director.hasIdentity()) this.tidObs = { blue: { protectCarry: 0, siegePreferred: 0 }, red: { protectCarry: 0, siegePreferred: 0 } };
    this._initTacV20();
    let y = (this.seed ^ 0x9e3779b9) | 0;
    this.rng2 = () => ((y = (y * 1103515245 + 12345) & 0x7fffffff) >>> 0) / 0x7fffffff;
    const E = () => ({ invadeAttempts: 0, invadeKills: 0, topGanks: 0, midGanks: 0, botGanks: 0, gankKills: 0,
      dragonContests: 0, baronContests: 0, groupedFights: 0, splitPushActions: 0, towerPushes: 0, supportRoams: 0 });
    this.exec = { blue: E(), red: E() };
    //  invasion "v2" 的觀測（只在這個層存在；不放進 exec：那個物件的形狀被 replay 契約與既有驗證器讀取）。
    //   starts 開始入侵的人次；reached 走到敵方野怪旁（≤ 3.5，打得到）；campDmg 對敵方野怪造成的傷害；steals 搶到（目標營被我方清掉）；
    //   contactSecs 入侵期間身邊 nearRadius 內有敵方英雄的秒數；ends 每種結束原因的次數：hp／outnumbered／retreat／no_target／lost_race／stolen／killed／window。
    if (this._invasionV2) { const O = () => ({ starts: 0, reached: 0, campDmg: 0, steals: 0, contactSecs: 0, afterArrivalSecs: 0, ends: {} }); this.invObs = { blue: O(), red: O() }; }
    //  Combat Decision C：遊走決策的**純觀測**計數。
    //  ⚠ 刻意不放進 `exec`：那個物件的形狀被 replay 契約與既有驗證器讀取，
    //    加欄位會擴散到不相干的斷言。這裡是獨立命名空間，只在 playerStatsOn 時遞增。
    const RO = () => ({ declined: 0, aborted: 0, retargeted: 0, lanes: { top: 0, mid: 0, bot: 0 } });
    this.roamObs = { blue: RO(), red: RO() };
    //  Combat Decision B：團戰同步的純觀測（同樣不放進 exec，理由同上）。
    //    soloEntry     進場當下該側在戰場半徑內少於 2 人 ⇒ 單獨送頭
    //    held          因同步閘而在 standoff 待命的 tick 數
    //    releasedSync  因 ETA 對齊而放行的次數
    //    releasedTimeout 因等待窗逾時而放行的次數（越多代表同步越失敗）
    //    entries       進場次數（soloEntry 的分母）
    //    readyAtEngage 進場當下已在戰場半徑內的同側人數累計（÷entries = tfReadyAtEngage）
    //    firstIn/lastIn 每場團戰的首位／末位進場時點（算 arrivalSpread）
    this.tfObs = { blue: this._newTfObs(), red: this._newTfObs() };
    this._tfEp = { blue: null, red: null };
    this._tac = {};
    for (const side of ["blue", "red"]) {
      const K = this.director.knobs(side);
      const st = { gankLane: null, gankUntil: 0, gankNext: 25 + this.rng2() * 15, invadeUntil: 0,
        splitEvalT: -1, splitGo: false, splitTick: -99, pushTick: -99,
        roamUntil: 0, roamNext: 35 + this.rng2() * 15, inFight: false, dragonSeen: false, baronSeen: false,
        //  Combat Decision C：遊走目標與重評時點
        roamLane: null, roamEvalT: -1,
        //  Combat Decision B：團戰集結窗（第一個承諾者開窗；逾時一律放行防卡死）
        rallyAt: -1, rallyPos: null };
      // 開局入侵決策。S28：入侵率吃該側**打野**（席位 b2/r2）的 invadeAdj；
      //   無能力層 ⇒ 原值。無論如何 rng2 都抽一次 ⇒ 序列不變。
      const jg = this._modById(side[0] + "2");
      const invadeChance = jg ? clamp(K.invadeChance + jg.invadeAdj, 0, 1) : K.invadeChance;
      if (this.rng2() < invadeChance && !this._tacExecV24) { st.invadeUntil = this._invasionV2 ? INVASION_V2.windowSec : (this.rules.invasionWindow ?? 50); this.exec[side].invadeAttempts++; }
      this._tac[side] = st;
    }
    if (this._tacExecV24) this.tacExec = createTacticExecState(this);
    //  moba-sim.v29 heroRevive v1：只在組裝器傳了這個鍵時才建立欄位 ⇒ v20～v27 的引擎連鍵都不會多（stateDigest 走所有可列舉欄位）。
    if (heroRevive === "v1") { this._reviveV29 = true; for (const p of this.players) p.deathAt = null; }
    //  moba-sim.v30 heroRevive v2：選目標、距離、窗口、同 tick 防重與 v1 相同（共用 _reviveV29 那幾行）；
    //  只有「復活當下」不同（見 revive-target 分支）。_reviveV30 只在 v2 建立 ⇒ v1／v20～v27 的引擎欄位逐字不變。
    if (heroRevive === "v2") { this._reviveV29 = true; this._reviveV30 = true; for (const p of this.players) p.deathAt = null; }
  }
  /**
   * moba-sim.v31（MOBA Core Unification，TD-87）：heroRevive 層的獨立入口。組裝器只在 simVersion ≥ v31 時呼叫，
   * 不論 setup 有沒有戰術（沒有戰術 ⇒ 不會呼叫 configureMatch）；v31 的組裝器不再把 heroRevive 放進 configureMatch ⇒ 不會設定兩次。
   * 效果與上面 configureMatch 末尾的兩行逐字相同。v20～v30 的組裝呼叫序列不變，這個方法不會被呼叫。
   */
  configureHeroRevive(heroRevive) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureHeroRevive(heroRevive));   // C2 det.v2
    if (heroRevive !== "off" && heroRevive !== "v1" && heroRevive !== "v2" && heroRevive !== "v3") throw new Error(`unknown heroRevive "${heroRevive}"`);
    if (heroRevive === "v1") { this._reviveV29 = true; for (const p of this.players) p.deathAt = null; }
    if (heroRevive === "v2") { this._reviveV29 = true; this._reviveV30 = true; for (const p of this.players) p.deathAt = null; }
    //  moba-sim.v32 heroRevive v3（TD-91，Owner 2026-12-10）：v2 原樣＋施放迴圈在「執行」復活前重新確認合法性（_reviveCastInvalidV32）。
    //  _reviveV32／reviveCancelV32 只在 v3 建立 ⇒ v1／v2／v20～v31 的引擎欄位逐字不變。reviveCancelV32 只計數（依原因），不產生任何事件。
    if (heroRevive === "v3") {
      this._reviveV29 = true; this._reviveV30 = true; this._reviveV32 = true;
      this.reviveCancelV32 = { target: 0, window: 0, range: 0, caster: 0 };
      for (const p of this.players) p.deathAt = null;
    }
  }
  /**
   * moba-sim.v35 候選（Tactical AI v35，TD-102）：combatDecision 層的入口（CombatDecision.v1，src/battle/moba/ai/combatDecisionV1.js）。
   * 只在層存在且不是 "off" 時建立 _combatDecisionV1 ⇒ v20～v34 的引擎欄位逐字不變（stateDigest 走所有可列舉欄位）。
   * 欄位內容：每側開關、每側每 tick 的集火目標快取、只用於診斷的計數（不是 KPI）。
   * `ablate`（{ buff, ally, target, focus, value, engage } 布林）只給開發種子上的逐接口消融工具在組裝後設定；組裝器與規則集永遠不設 ⇒ 正常比賽恆為 undefined。
   */
  configureCombatDecision(mode) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureCombatDecision(mode));   // C2 det.v2
    if (!COMBAT_DECISION_MODES.includes(mode)) throw new Error(`unknown combatDecision "${mode}"`);
    if (mode === "off") return;
    const counters = () => ({ retarget: 0, buffHeld: 0, allyHeld: 0, allyChosen: 0, focusCasts: 0 });
    this._combatDecisionV1 = { mode, sides: cdSidesOfV35(mode), focus: { blue: { t: -1, id: null }, red: { t: -1, id: null } },
      stats: { blue: counters(), red: counters() } };
  }
  /**
   * moba-sim.v36 候選（Core v36，review/core-v36/01）：四個引擎層的入口；組裝器在 configureCombatDecision 之後呼叫一次，不論有沒有戰術。
   * _coreV36 只在這裡建立 ⇒ v20～v35 的引擎欄位逐字不變（stateDigest 走所有可列舉欄位）。
   */
  configureCoreV36({ jungleCamp, mapSymmetry, skillGuard, nexusTie }) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureCoreV36(...arguments));   // C2 det.v2
    if (this.t > 0) throw new Error("configureCoreV36 must run before the first tick");
    if (jungleCamp === "v2" || jungleCamp === "v3") this._jungleCampV2 = true;
    this._coreV36 = { finishCamp: jungleCamp === "v3", mapSymmetry: mapSymmetry === "v1", skillGuard: skillGuard === "v2", nexusTie: nexusTie === "v1" };
    if (this._coreV36.mapSymmetry) this._mirrorCampsV36();
  }
  /**
   * moba-sim.v38 masteryCurve "v2"：每一席的技能銜接延遲（秒；來自該選手對這位英雄的熟練等級，heroProgress.masteryEffect）。
   * 英雄技能放出後，冷卻結束還要再過這段時間才接得上下一次。_skillLagV38 只在這裡建立 ⇒ v20～v37 的引擎欄位逐字不變。
   */
  configureSkillRhythm(lagBySeat) {
    if (this.t > 0) throw new Error("configureSkillRhythm must run before the first tick");
    this._skillLagV38 = Object.fromEntries(this.players.map((p) => [p.id, lagBySeat[p.id]]));
  }
  /**
   * v36 mapSymmetry "v1"（TD-122）：紅方營地＝藍方同一座營地繞地圖中心轉 180°（小怪站位與待機繞圈）。
   * 以前營地中心是旋轉對稱，小怪站位卻是平移、待機相位各自由 id 算出 ⇒ 兩側打野面對的隊形不同。血量、攻擊、重生時間都不動。
   */
  _mirrorCampsV36() {
    const camps = this.neutrals?.camps ?? [];
    for (const red of camps) {
      const blue = red.side === "red" ? camps.find((c) => c.id === red.id.replace("red", "blue")) : null;
      if (!blue) continue;
      red.idlePhase = blue.idlePhase + Math.PI;
      red.members.forEach((m, i) => {
        m.dx = -blue.members[i].dx; m.dy = -blue.members[i].dy;
        m.homePos.x = m.pos.x = red.homePos.x + m.dx;
        m.homePos.y = m.pos.y = red.homePos.y + m.dy;
      });
    }
  }
  /** v35 CombatDecision.v1：診斷計數（不是 KPI）——選了和最近不同的目標、選了集火目標。 */
  _cdNoteTargetV35(CD, p, cands, pick, cdx) {
    const S = CD.stats[p.side];
    if (cands.some((c) => c.d < pick.d)) S.retarget++;
    if (cdx.focusId != null && pick.foe.id === cdx.focusId) S.focusCasts++;
  }
  /** v35 CombatDecision.v1：施放決策用的情境（只讀引擎狀態）。 */
  _cdCtxV35(p) {
    const CD = this._combatDecisionV1;
    const stealthed = (q) => this._heroSkillStealthed(q);
    const foesNear = (q, r) => { let n = 0; for (const o of this.players) if (!o.dead && o.side !== q.side && !stealthed(o) && dist(o.pos, q.pos) <= r) n++; return n; };
    let sum = 0, n = 0;
    for (const o of this.players) if (!o.dead) { sum += Number(o.power) || 0; n++; }
    const ctx = { t: this.t, refPower: n ? sum / n : 0, dist, stealthed, foesNear,
      allies: (q, r) => this.players.filter((o) => !o.dead && o.side === q.side && dist(o.pos, q.pos) <= r),
      controlImmune: (q) => this._heroSkillControlImmune(q), focusId: null, ablate: CD.ablate ?? null };
    const F = CD.focus[p.side];
    if (F.t !== this.t) { F.t = this.t; F.id = cdTeamFocusV35(p.side, this.players, ctx); }
    ctx.focusId = F.id;
    return ctx;
  }
  /**
   * 團戰參與率：依 hot 是否為龍/巴龍坑取對應 knob（原固定 0.6）。
   * S28：M（選手能力 mods）存在時再疊加 joinAdj / objAdj。
   * ⚠ M 為 null ⇒ **原封不動回傳原值**（不 clamp）：確保無論戰術 knob 落在什麼
   *   範圍，S24 baseline 都逐位元不變。
   */
  _joinChance(K, hot, M = null) {
    const pit = hot === this._pitOf("dragon") ? "dragonJoin" : hot === this._pitOf("baron") ? "baronJoin" : null;
    let base = K ? (pit ? K[pit] : K.joinFight) : 0.6;
    //  Tactical Identity：分階段參團偏移（前／中／後期）。未接線 ⇒ 不進這個分支。
    //  以 knobs 物件參照反查該側 identity（Director 內與舊式逐字同序：藍方優先）。
    const I = this.director && K ? this.director.identityOfKnobs(K) : null;
    if (I) base = clamp(base + I.phaseJoin[this._tidPhase()], 0.05, 0.98);
    if (!M) return base;
    return clamp(base + (pit ? M.objAdj : M.joinAdj), 0.05, 0.98);
  }
  _tidOf(side) { return this.director ? this.director.identity(side) : null; }
  /** 戰術階段（界線常數只住在 Director）。只在 identity 非 null 時被呼叫 ⇒ Director 必定存在。 */
  _tidPhase() { return this.director.phase(this.t); }

  // ── S28 選手能力層（configurePlayers）───────────────────────────────────
  /**
   * 啟用選手能力（最小改動入口；不呼叫 = 舊行為位元不變）。
   *
   * 與 S24 戰術層同構：**mods 形狀由呼叫端準備**（battle/moba/mobaPlayerStats
   * .toEnginePlayerMods），本檔不 import 契約、不認得 16 項能力的鍵名，只吃
   * 算好的行為偏移量。能力只改「門檻 / 機率 / 節奏 / 深度」——
   * **沒有任何傷害、勝率、金錢係數**（power / tough 一律不受能力影響）。
   *
   * rng 保證：本層**不新增任何 rng 抽樣**，只把既有抽樣要比對的門檻平移。
   *   ⇒ rng / rng2 序列完全不變，中性能力（mods 全 0 / 倍率 1）⇒ 逐位元 baseline。
   *
   * 呼叫順序：configurePlayers **應在 configureMatch 之前**呼叫——開局野區入侵
   *   在 configureMatch 當下擲骰，需要打野的 invadeAdj。順序反了不會壞，只是
   *   該場入侵率不吃能力（其餘作用點仍生效）。
   *
   * @param {object} blue/red  { [engineId]: mods }（engineId = b1–b5 / r1–r5）
   * @param {object} meta      { version, neutralStat, blueIds, redIds } → snapshot
   */
  configurePlayers({ blue = null, red = null, meta = null } = {}) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configurePlayers(...arguments));   // C2 det.v2
    if (!blue && !red) return;
    this.playerStatsOn = true;
    this.playerStatsMeta = meta;
    this.pmod = { ...(blue ?? {}), ...(red ?? {}) };   // 以 engineId 為鍵（兩側 id 不重疊）
    // 每位選手的真實行為計數（純儀器化；只在啟用能力層時出現在 snapshot）
    this.pexec = {};
    for (const p of this.players) this.pexec[p.id] = { retreats: 0, fights: 0, objTicks: 0 };
    //  P0-3：品質判定用的**獨立亂數流**。
    //  ⚠ 不能借用 rng2：那是戰術層的流，被多抽一次 Gank／遊走時機就整個平移
    //  （＝能力層默默改動戰術層）。也不能借用主 rng（改動特效與擊殺分支）。
    //  同 seed ＋ 同能力 ⇒ 同序列 ⇒ 仍然完全可重現。
    let z = (this.seed ^ 0x85ebca6b) | 0;
    this.rng3 = () => ((z = (z * 1103515245 + 12345) & 0x7fffffff) >>> 0) / 0x7fffffff;
  }
  // ── Milestone H：英雄定位層（configureHeroes）──────────────────────────
  /**
   * 英雄定位 → 行為偏移。與 S28 的能力層同構、同一組限幅風格，
   * 但**只影響行為**（站位距離／目標選擇／進退／參團／技能就緒權重），
   * 絕不乘進傷害（S28 §2 紅線；理由見 mobaHeroProfile.js 檔頭）。
   *
   * 不呼叫 ⇒ `heroesOn` 為 false ⇒ 全部相關程式碼短路 ⇒ 與 Milestone G 逐位元相同。
   * @param {object} blue/red  { [engineId]: mods }
   * @param {object} meta      { version, arch } → snapshot.heroMeta
   */
  configureHeroes({ blue = null, red = null, meta = null } = {}) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureHeroes(...arguments));   // C2 det.v2
    if (!blue && !red) return;
    this.heroesOn = true;
    this.heroMeta = meta;
    this.hmod = { ...(blue ?? {}), ...(red ?? {}) };
  }
  /** 該英雄的定位 mods；未啟用 / 無資料 ⇒ null（＝走原始路徑）。 */
  _heroMod(p) { return this.heroesOn ? (this.hmod[p.id] ?? null) : null; }
  /**
   * Tactical AI Phase 1（moba-sim.v19）：風險傾向（正 ＝ 謹慎、負 ＝ 積極）。
   * 唯一來源＝三個既有作用點相加：英雄定位 retreatAdj（坦克 −0.05 … 射手 +0.06）、
   * 選手素質 retreatAdj（positioning／decision／focus ＋，courage／clutch／resilience −；±0.10）、
   * 戰術身分 retreatFloorShift（riskTolerance）。決定性、不擲骰；未配置 ⇒ 0（＝基準行為）。
   * 同一個情境下，不同英雄／選手因此有不同但可解釋的門檻。
   */
  _riskV19(p) {
    const I = this._tidOf(p.side);
    return (this._heroMod(p)?.retreatAdj ?? 0) + (this._mod(p)?.retreatAdj ?? 0) + (I ? I.retreatFloorShift : 0);
  }

  /** Receives only validated, authored mechanics from heroSkillGameplay adapter. */
  configureHeroSkills(config) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureHeroSkills(...arguments));   // C2 det.v2
    if (!config?.players || !Object.keys(config.players).length) return;
    this.heroSkillBaseRules = config.players;
    this.heroSkills = Object.fromEntries(Object.entries(config.players).map(([seat, rules]) => [seat, { ...rules }]));
    this.heroSkillsOn = true;
    this.heroBattleTalents = config.talents ?? null;
    this.heroSkillLevelSystem = config.skillLevels?.version === HERO_SKILL_LEVEL_CONTRACT;
    this.heroSkillLevelPreferences = config.skillLevels?.preferences ?? {};
    this.heroSkillPending = [];
    this._zoneSeq = 0;                              // CombatState.v1：領域／DoT 的穩定 id（只給生命期追蹤）
    this._objSkillHits = [];
    this._laneSkillHits = [];                       // laneSkillV1：排隊中的清兵傷害
    this.laneSkillStats = { casts: 0, kills: 0 };  // 量測用（不進 snapshot）
    for (const p of this.players) if (this.heroSkills[p.id]) {
      p.heroSkillReadyAt = {};
      if (this.heroSkillLevelSystem) {
        p.heroSkillLevels = skillLevelsAtMatchLevel(p.mlv, this.heroSkillBaseRules[p.id],
          this.heroSkillLevelPreferences[p.id]);
        p.heroSkillLevelHistory = [];
      }
    }
  }

  /**
   * Hero Power Curve v1：`toEngineHeroPowerCurve(roster)` 的輸出（每席位三段倍率）。需要 hero skills 已開、
   * 且規則集 `heroPowerCurveV1` 開啟；否則什麼都不做。唯一掛點是 _applyMatchLevel（power 與最大生命）。
   */
  configureHeroPowerCurve(config) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureHeroPowerCurve(...arguments));   // C2 det.v2
    if (!this.heroSkillsOn || !this.rules.heroPowerCurveV1 || !config?.players) return false;
    const seats = Object.keys(config.players).filter((id) => this.players.some((p) => p.id === id));
    if (!seats.length) return false;
    this.powerCurveOn = true;
    this.powerCurve = Object.fromEntries(seats.map((id) => [id, config.players[id]]));
    for (const p of this.players) if (this.powerCurve[p.id]) this._applyMatchLevel(p);
    return true;
  }
  _powerCurveK(p, kind) {
    const c = this.powerCurve?.[p.id];
    return c ? curveKAt(c[kind], p.mlv) : 1;
  }

  /**
   * Hero Passive P Runtime v2：`toEngineHeroPassives(roster)` 的輸出。需要 hero skills 已開、且規則集
   * `heroPassivesV1` 開啟；否則什麼都不做（snapshot／rng 逐位元不變）。
   * 規則語彙見 heroPassiveGameplay.js 檔頭；引擎這裡**只認語彙、不認 heroId**。
   */
  configureHeroPassives(config) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureHeroPassives(...arguments));   // C2 det.v2
    if (!this.heroSkillsOn || !this.rules.heroPassivesV1 || !config?.players) return false;
    const seats = Object.keys(config.players).filter((id) => this.players.some((p) => p.id === id));
    if (!seats.length) return false;
    this.heroPassivesOn = true;
    this.heroPassives = Object.fromEntries(seats.map((id) => [id, config.players[id]]));
    this._passiveEvents = [];
    this._passiveDots = [];
    this._passiveLastHp = new Map();
    this.passiveStats = {};   // 效果種類 → 套用次數（純觀測，gate 用；不進 snapshot）
    for (const p of this.players) if (this.heroPassives[p.id]) {
      p.passive = { nextAt: 0, lastHp: null, lastHitAt: 0, lastActAt: -Infinity, takedowns: 0, kills: 0,
        procs: 0, lastProcAt: null, accum: 0, count: 0, stacks: 0, stacksUntil: 0, armed: 0,
        lastPos: null, movingSince: null, stillSince: null, latched: false, stillLatched: false,
        movingLatched: false, moving: false, zone: null, chainTarget: null, chain: 0, lastTarget: null, wasDead: false, boosted: 0 };
    }
    return true;
  }

  /** 事件掛點（普攻節拍／技能命中／施放）。未開啟或此席位沒有被動 ⇒ 什麼都不做。 */
  _passiveEvent(kind, owner, target = null, extra = null) {
    if (!this.heroPassivesOn || !owner || !this.heroPassives[owner.id]) return;
    this._passiveEvents.push({ kind, owner, target, ...(extra ?? {}) });
  }

  /** 普攻節拍與技能傷害的單位：一次普攻節拍（0.5 秒）的基礎傷害。 */
  _passiveBeat(p) {
    return p.power * this.rules.dmgK * 0.5 * (this._lateFactorNow ?? 1);
  }

  _passiveZoneOf(p) {
    if (BUSHES.some((b) => dist(p.pos, b) < b.r + 1.5)) return 'bush';
    const pts = RIVER.points;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b.x - a.x, dy = b.y - a.y;
      const u = Math.max(0, Math.min(1, ((p.pos.x - a.x) * dx + (p.pos.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      if (dist(p.pos, { x: a.x + dx * u, y: a.y + dy * u }) <= RIVER.width / 2) return 'river';
    }
    return null;
  }

  /** 最近一個打到自己、仍存活的敵方英雄（同時間 ⇒ 席位順序）。 */
  _passiveAttackerOf(p) {
    let best = null, bestT = -Infinity;
    for (const q of this.players) {
      if (q.side === p.side || q.dead) continue;
      const at = p.hitBy.get(q.id);
      if (at !== undefined && at > bestT && this.t - at <= 3 && dist(q.pos, p.pos) <= 15) { best = q; bestT = at; }
    }
    return best;
  }

  /** 常駐修正的條件 ⇒ 次數（0＝不成立；perStack／selfMissingPer 回倍數）。 */
  _passiveWhen(p, st, w, foe) {
    if (!w) return 1;
    if (w.perStack) return st.stacks;
    if (w.selfMissingPer) return Math.min(w.selfMissingPer.cap, Math.floor((1 - p.hp / p.maxHp) / w.selfMissingPer.per + 1e-9));
    if (w.targetHpBelow !== undefined) return foe && !foe.dead && foe.hp / foe.maxHp < w.targetHpBelow ? 1 : 0;
    if (w.targetHpAboveSelf !== undefined) return foe && !foe.dead && foe.hp > p.hp * w.targetHpAboveSelf ? 1 : 0;
    if (w.selfHpAbove !== undefined) return p.hp / p.maxHp > w.selfHpAbove ? 1 : 0;
    if (w.targetBurning) return foe && (this._passiveDots.some((d) => d.target === foe) || this.t < (foe.igniteUntil ?? 0)) ? 1 : 0;
    if (w.targetSlowed) return foe && (this.t < (foe.heroSkillSlowUntil ?? 0) || this.t < (foe.heroSkillControlUntil ?? 0)) ? 1 : 0;
    if (w.moving) return st.moving ? 1 : 0;
    if (w.zone) return st.zone === w.zone ? 1 : 0;
    if (w.chain) return foe && foe.id === st.chainTarget ? Math.min(w.chain.max, st.chain) : 0;
    return 0;
  }

  _passiveModSum(p, kind, foe) {
    if (!this.heroPassivesOn) return 0;
    const rule = this.heroPassives[p.id];
    const st = p.passive;
    if (!rule?.mods?.length || !st) return 0;
    let sum = 0;
    for (const m of rule.mods) {
      if (m.kind !== kind) continue;
      const n = this._passiveWhen(p, st, m.when, foe);
      if (n) sum += (m.when?.chain ? m.when.chain.per : m.mult) * n;
    }
    if (sum !== 0) st.boosted += 1;   // 常駐修正實際改變了一次傷害／移速（UI／gate 用的觀測值）
    return sum;
  }

  /** 輸出傷害倍率（普攻與技能命中共用）。未開啟 ⇒ 恆為 1（乘上去逐位元不變）。 */
  _heroPassiveDamageK(p, foe) {
    if (!this.heroPassivesOn) return 1;
    return Math.min(1.35, 1 + Math.max(0, this._passiveModSum(p, 'dmg', foe)));
  }
  /** 承受傷害倍率（併入 _heroGuardFactor ⇒ 普攻、技能、裝備路徑一次涵蓋）。 */
  _heroPassiveTakenK(p) {
    if (!this.heroPassivesOn) return 1;
    return Math.max(0.75, 1 + Math.min(0, this._passiveModSum(p, 'taken', null)));
  }
  _heroPassiveSpeedK(p) {
    if (!this.heroPassivesOn || !p.passive) return 1;
    const foe = p.passive.lastTarget ? this.players.find((q) => q.id === p.passive.lastTarget) ?? null : null;
    return Math.min(1.3, 1 + Math.max(0, this._passiveModSum(p, 'speed', foe && dist(foe.pos, p.pos) <= 15 ? foe : null)));
  }

  /**
   * 每 tick 一次、固定玩家順序：① 持續傷害 ② 觀測狀態（受傷／移動／區域／擊殺）③ 事件（含上膛釋放）
   * ④ 輪詢觸發。效果只走既有欄位（護盾／減傷／加速／減速／控制／標記／冷卻）或 _damageHero。
   */
  _heroPassiveStep(dt) {
    if (!this.heroPassivesOn) return;
    //  ① 燃燒／中毒：獨立傷害源，與點燃同一種寫法。
    if (this._passiveDots.length) {
      const keep = [];
      for (const d of this._passiveDots) {
        if (d.target.dead || this.t >= d.until) continue;
        const amt = d.dps * dt;
        const before = d.target.hp;
        const absorbed = this._damageHero(d.target, amt);
        this._recordMechanicDamage("passive-dot", d.src.id, d.target, before, amt, absorbed);
        d.src.dmg += amt; d.target.hitBy.set(d.src.id, this.t);
        if (d.target.hp <= 0 && !d.target.dead) { this._resolveKill(d.src, d.target); continue; }
        keep.push(d);
      }
      this._passiveDots = keep;
    }
    //  ② 觀測狀態：所有英雄都記受傷量（ally-burst 需要看沒有被動的隊友）。
    const taken = new Map();
    for (const p of this.players) {
      const last = this._passiveLastHp.get(p.id);
      taken.set(p.id, p.dead || last === undefined ? 0 : Math.max(0, last - p.hp));
      this._passiveLastHp.set(p.id, p.dead ? undefined : p.hp);
    }
    for (const p of this.players) {
      const st = p.passive;
      const rule = this.heroPassives[p.id];
      if (!st || !rule) continue;
      if (p.dead) {
        if (!st.wasDead) {
          st.wasDead = true;
          const stackFx = rule.effects.find((fx) => fx.kind === 'stack');
          if (st.stacksUntil) { st.stacks = 0; st.stacksUntil = 0; }
          else if (stackFx?.onDeath !== undefined) st.stacks = Math.floor(st.stacks * stackFx.onDeath);
          st.armed = 0; st.accum = 0; st.chain = 0; st.chainTarget = null;
        }
        st.lastHp = null; st.lastPos = null;
        continue;
      }
      st.wasDead = false;
      if (st.stacksUntil && this.t >= st.stacksUntil) { st.stacks = 0; st.stacksUntil = 0; }
      const moved = st.lastPos ? dist(st.lastPos, p.pos) > 0.05 : false;
      st.moving = moved;
      if (moved) { st.stillSince = null; st.stillLatched = false; st.movingSince ??= this.t; }
      else { st.movingSince = null; st.movingLatched = false; st.stillSince ??= this.t; }
      st.lastPos = { x: p.pos.x, y: p.pos.y };
      st.zone = this._passiveZoneOf(p);
      st.taken = st.lastHp === null ? 0 : taken.get(p.id);
      if (st.lastHp === null) { st.lastHitAt = this.t; st.takedowns = p.k + p.a; st.kills = p.k; }
      if (st.taken > 0) { st.lastHitAt = this.t; st.latched = false; st.accum += st.taken; }
      st.gainedTakedown = p.k + p.a > st.takedowns; st.takedowns = p.k + p.a;
      st.gainedKill = p.k > st.kills; st.kills = p.k;
      st.lastHp = p.hp;
    }
    //  ③ 事件：依引擎產生順序；先上膛釋放、再計數觸發。
    const events = this._passiveEvents;
    this._passiveEvents = [];
    for (const ev of events) {
      const p = ev.owner, st = p.passive, rule = this.heroPassives[p.id];
      if (!st || p.dead) continue;
      if (ev.kind === 'attack-beat' || ev.kind === 'skill-hit' || ev.kind === 'skill-cast' || ev.kind === 'ally-cast') st.lastActAt = this.t;
      if (ev.kind === 'attack-beat' && ev.target) {
        if (st.chainTarget === ev.target.id) st.chain += 1; else { st.chainTarget = ev.target.id; st.chain = 1; }
        st.lastTarget = ev.target.id;
      }
      const target = ev.target && !ev.target.dead ? ev.target : null;
      const rel = rule.release;
      if (st.armed > 0 && rel && target && (rel.on === ev.kind
        || (rel.on === 'attack-or-skill' && (ev.kind === 'attack-beat' || ev.kind === 'skill-hit')))) {
        st.armed -= 1;
        this._passiveFire(p, rule, st, rel.effects, { target }, false);
      }
      const tr = rule.trigger;
      if (!tr || tr.kind !== ev.kind) continue;
      if (tr.slot && ev.slot !== tr.slot) continue;
      if (tr.cond?.targetShielded && !(target && target.shield > 0 && this.t < (target.shieldUntil ?? 0))) continue;
      this._passiveTry(p, rule, st, { target });
    }
    //  ④ 輪詢觸發。
    for (const p of this.players) {
      const st = p.passive, rule = this.heroPassives[p.id];
      if (!st || !rule?.trigger || p.dead) continue;
      const tr = rule.trigger;
      const idle = this.t - Math.max(st.lastHitAt, st.lastActAt);
      let ctx = null;
      switch (tr.kind) {
        case 'burst-damage': if (st.taken >= tr.pctMaxHp * p.maxHp) ctx = { taken: st.taken }; break;
        case 'damage-accum': if (st.accum >= tr.pctMaxHp * p.maxHp) { st.accum = 0; ctx = {}; } break;
        case 'damaged': if (st.taken > 0) ctx = { taken: st.taken }; break;
        case 'low-hp': if (p.hp / p.maxHp < tr.below) ctx = {}; break;
        case 'periodic': if (!tr.inCombat || idle < 3) ctx = {}; break;
        case 'out-of-combat': if (!st.latched && idle >= tr.secs) ctx = { latch: 'latched' }; break;
        case 'stationary':
          if (!st.stillLatched && st.stillSince !== null && this.t - st.stillSince >= tr.secs) ctx = { latch: 'stillLatched' };
          break;
        case 'moving':
          if (st.movingSince !== null && (tr.secs === 0 || (!st.movingLatched && this.t - st.movingSince >= tr.secs))) {
            ctx = tr.secs === 0 ? {} : { latch: 'movingLatched' };
          }
          break;
        case 'in-zone': if (st.zone === tr.zone) ctx = {}; break;
        case 'takedown': if (st.gainedTakedown) ctx = {}; break;
        case 'kill': if (st.gainedKill) ctx = {}; break;
        case 'ally-low-hp': case 'ally-burst': {
          const ally = this.players.find((q) => q !== p && !q.dead && q.side === p.side && dist(q.pos, p.pos) <= tr.radius
            && (tr.kind === 'ally-low-hp' ? q.hp / q.maxHp < tr.below : taken.get(q.id) >= tr.pctMaxHp * q.maxHp));
          if (ally) ctx = { target: ally };
          break;
        }
        default: break;
      }
      if (ctx && this._passiveTry(p, rule, st, ctx) && ctx.latch) st[ctx.latch] = true;
    }
  }

  /** 冷卻＋every 計數，成立就套用 rule.effects。 */
  _passiveTry(p, rule, st, ctx) {
    if (this.t < st.nextAt) return false;
    const every = rule.trigger.every ?? 1;
    if (every > 1) {
      st.count += 1;
      if (st.count < every) return false;
      st.count = 0;
    }
    this._passiveFire(p, rule, st, rule.effects, ctx, true);
    return true;
  }

  _passiveFire(p, rule, st, effects, ctx, setIcd) {
    const scale = 1 + (rule.levelScale ?? 0) * Math.max(0, (p.mlv ?? 1) - 1);
    for (const fx of effects) this._applyPassiveEffect(p, fx, scale, ctx, st);
    if (setIcd) st.nextAt = this.t + rule.icd;
    st.procs += 1;
    st.lastProcAt = this.t;
  }

  _passiveStrike(p, q, amt, trueDmg) {
    if (!q || q.dead || q.hp <= 0) return;
    const before = q.hp;
    let absorbed = 0;
    if (trueDmg) q.hp -= amt;
    else { amt *= this._heroSkillDamageFactor(q); absorbed = this._damageHero(q, amt); }
    this._recordMechanicDamage(trueDmg ? "passive-true" : "passive", p.id, q, before, amt, absorbed);
    p.dmg += amt; q.hitBy.set(p.id, this.t);
    if (q.hp <= 0 && !q.dead) this._resolveKill(p, q);
  }

  _applyPassiveEffect(p, fx, scale, ctx = {}, st = p.passive) {
    const alive = (q) => q && !q.dead && q.hp > 0;
    this.passiveStats[fx.kind] = (this.passiveStats[fx.kind] ?? 0) + 1;
    const to = fx.to ?? 'self';
    const primary = to === 'self' ? p : to === 'target' ? ctx.target
      : to === 'attacker' ? (ctx.attacker ?? this._passiveAttackerOf(p))
        : to === 'lowest-ally' ? this.players.filter((q) => q !== p && alive(q) && q.side === p.side && dist(q.pos, p.pos) <= fx.radius)
          .reduce((best, q) => (!best || q.hp / q.maxHp < best.hp / best.maxHp ? q : best), null)
          : null;
    const shieldOn = (q, pct, duration, layers = 1) => {
      const amount = q.maxHp * pct * scale;
      const cur = this.t < (q.shieldUntil ?? 0) ? (q.shield ?? 0) : 0;
      q.shield = layers > 1 ? Math.min(amount * layers, cur + amount) : Math.max(amount, cur);
      q.shieldUntil = Math.max(q.shieldUntil ?? 0, this.t + duration);
    };
    const enemiesNear = (center, radius, exclude) => this.players
      .filter((q) => alive(q) && q.side !== p.side && q !== exclude && dist(q.pos, center) <= radius)
      .sort((a, b) => dist(a.pos, center) - dist(b.pos, center));
    switch (fx.kind) {
      case 'shield': if (alive(primary)) shieldOn(primary, fx.pctMaxHp, fx.duration, fx.layers); break;
      case 'team-shield': case 'team-guard':
        for (const ally of this.players) {
          if (!alive(ally) || ally.side !== p.side || dist(ally.pos, p.pos) > fx.radius) continue;
          if (fx.kind === 'team-shield') shieldOn(ally, fx.pctMaxHp, fx.duration);
          else this._applyHeroSkillGuard(ally, fx.duration, fx.reduction);
        }
        break;
      case 'guard':
        if (!alive(primary)) break;
        this._applyHeroSkillGuard(primary, fx.duration, fx.reduction);
        if (fx.healPctMaxHp) {
          const heal = Math.min(primary.maxHp - primary.hp, primary.maxHp * fx.healPctMaxHp * scale);
          if (heal > 0) { primary.hp += heal; p.heal += heal; }
        }
        break;
      case 'heal': {
        if (!alive(primary)) break;
        const heal = Math.min(primary.maxHp - primary.hp, primary.maxHp * fx.pctMaxHp * scale);
        if (heal > 0) { primary.hp += heal; p.heal += heal; }
        break;
      }
      case 'haste':
        if (!alive(primary)) break;
        primary.heroSkillHasteFactor = Math.max(this.t < (primary.heroSkillHasteUntil ?? 0) ? (primary.heroSkillHasteFactor ?? 1) : 1, fx.factor);
        primary.heroSkillHasteUntil = Math.max(primary.heroSkillHasteUntil ?? 0, this.t + fx.duration);
        primary.heroSkillHasteSourceId = p.id;
        break;
      case 'power':
        if (!alive(primary)) break;
        primary.heroSkillPowerFactor = Math.max(this.t < (primary.heroSkillPowerUntil ?? 0) ? (primary.heroSkillPowerFactor ?? 1) : 1, fx.factor);
        primary.heroSkillPowerUntil = Math.max(primary.heroSkillPowerUntil ?? 0, this.t + fx.duration);
        break;
      case 'stealth':
        if (!alive(primary)) break;
        primary.heroSkillStealthUntil = Math.max(primary.heroSkillStealthUntil ?? 0, this.t + fx.duration);
        break;
      case 'cdr':
        if (!alive(primary) || !primary.heroSkillReadyAt) break;
        for (const slot of ['Q', 'W', 'E', 'R']) {
          const at = primary.heroSkillReadyAt[slot];
          if (at !== undefined && at > this.t) primary.heroSkillReadyAt[slot] = Math.max(this.t, at - fx.secs);
        }
        break;
      case 'strike': {
        const beat = this._passiveBeat(p);
        if (to === 'self-area') {
          for (const q of enemiesNear(p.pos, fx.radius, null).slice(0, fx.max ?? 99)) this._passiveStrike(p, q, beat * fx.beats, fx.true);
          break;
        }
        if (!alive(primary)) break;
        const victims = fx.excludeTarget ? [] : [primary];
        if (fx.radius) victims.push(...enemiesNear(primary.pos, fx.radius, primary).slice(0, (fx.max ?? 1) - victims.length));
        if (fx.chain) victims.push(...enemiesNear(primary.pos, 10, primary).filter((q) => !victims.includes(q)).slice(0, fx.chain));
        for (const q of victims) {
          const amt = beat * fx.beats * (q === primary ? 1 : 0.6) + (fx.missingPct ? (q.maxHp - q.hp) * fx.missingPct : 0);
          this._passiveStrike(p, q, amt, fx.true);
        }
        break;
      }
      case 'burn': {
        if (!alive(primary)) break;
        const dps = this._passiveBeat(p) * fx.beatsPerSec;
        const mine = this._passiveDots.filter((d) => d.src === p && d.target === primary);
        if (mine.length < (fx.stacks ?? 1)) this._passiveDots.push({ src: p, target: primary, dps, until: this.t + fx.duration });
        else { const oldest = mine.reduce((a, b) => (b.until < a.until ? b : a)); oldest.until = this.t + fx.duration; oldest.dps = dps; }
        break;
      }
      case 'slow': {
        const targets = to === 'self-area' ? enemiesNear(p.pos, fx.radius, null) : alive(primary) ? [primary] : [];
        for (const q of targets) {
          const active = this.t < (q.heroSkillSlowUntil ?? 0);
          q.heroSkillSlowFactor = !active ? fx.factor
            : fx.floor ? Math.max(fx.floor, q.heroSkillSlowFactor * fx.factor) : Math.min(q.heroSkillSlowFactor, fx.factor);
          q.heroSkillSlowUntil = Math.max(q.heroSkillSlowUntil ?? 0, this.t + fx.duration);
        }
        break;
      }
      case 'stun': if (alive(primary)) this._applyHeroSkillControl(primary, 'stun', fx.duration); break;
      case 'mark':
        if (!alive(primary)) break;
        primary.heroSkillMarkAmp = Math.max(this.t < (primary.heroSkillMarkUntil ?? 0) ? (primary.heroSkillMarkAmp ?? 0) : 0, Math.min(0.2, fx.amp));
        primary.heroSkillMarkUntil = Math.max(primary.heroSkillMarkUntil ?? 0, this.t + fx.duration);
        primary.heroSkillMarkSourceId = p.id;
        break;
      case 'reflect': {
        const attacker = this._passiveAttackerOf(p);
        if (attacker && ctx.taken) this._passiveStrike(p, attacker, ctx.taken * fx.pct, false);
        break;
      }
      case 'stack':
        st.stacks = Math.min(fx.max, st.stacks + fx.add);
        if (fx.duration) st.stacksUntil = this.t + fx.duration;
        break;
      case 'arm': st.armed = Math.min(fx.charges ?? 1, st.armed + 1); break;
      case 'transfer': {
        if (!alive(primary)) break;
        const give = Math.min(p.hp * fx.pctCurrentHp, primary.maxHp - primary.hp);
        if (give > 0 && p.hp - give > 1) { p.hp -= give; primary.hp += give; p.heal += give; }
        break;
      }
      default: break;
    }
  }

  /**
   * CombatState.v1：英雄持續狀態的**唯一**讀取點（snapshot.statusEffects 與生命期追蹤共用）。
   * 每一格都直接讀 gameplay 自己的欄位（*Until／因子／來源），這裡不存任何新狀態。
   * raw=true ⇒ 每格多帶精確的 `until`（模擬秒），給 _combatStateStep；snapshot 用 raw=false，
   * 輸出形狀與鍵順序與舊碼逐位元相同（dot 為新增的最後一格，只有 hero skills 開啟時才可能出現）。
   */
  _statusEffectsOf(p, raw = false) {
    const out = [];
    const se = (id, until, pre = null, post = null) => {
      const e = { id, ...(pre ?? {}), remaining: Math.round((until - this.t) * 10) / 10, ...(post ?? {}) };
      if (raw) e.until = until;
      out.push(e);
    };
    if (this.t < (p.redSlowUntil ?? 0)) se("slow", p.redSlowUntil);
    //  Milestone J：召喚師技能造成的狀態。未啟用 ⇒ 全為初值 ⇒ 陣列與舊碼相同。
    if (this.spellsOn && this.t < (p.igniteUntil ?? 0)) se("ignite", p.igniteUntil);
    if (this.spellsOn && this.t < (p.hasteUntil ?? 0)) se("haste", p.hasteUntil);
    if ((this.spellsOn || this.itemsOn || this.heroSkillsOn) && p.shield > 0 && this.t < (p.shieldUntil ?? 0)) {
      se("shield", p.shieldUntil, null, { amount: Math.round(p.shield) });
    }
    if (this.heroSkillsOn && this.t < (p.heroSkillSlowUntil ?? 0)) se("hero-slow", p.heroSkillSlowUntil);
    if (this.heroSkillsOn && this.t < (p.heroSkillMarkUntil ?? 0)) {
      se("mark", p.heroSkillMarkUntil, { sourceId: p.heroSkillMarkSourceId }, { damageAmp: p.heroSkillMarkAmp });
    }
    if (this.heroSkillsOn && this.t < (p.heroSkillEmpowerUntil ?? 0)) {
      se("empowered-strike", p.heroSkillEmpowerUntil, { skillId: p.heroSkillEmpowerSkillId });
    }
    if (this.heroSkillsOn && this.t < (p.heroSkillHasteUntil ?? 0)) {
      se("hero-haste", p.heroSkillHasteUntil, { sourceId: p.heroSkillHasteSourceId }, { speedFactor: p.heroSkillHasteFactor });
    }
    if (this.heroSkillsOn && this._heroSkillStealthed(p)) {
      se("stealth", p.heroSkillStealthUntil, { sourceId: p.heroSkillStealthSourceId });
    }
    if (this.heroSkillsOn && this.t < (p.heroSkillPowerUntil ?? 0)) {
      se("hero-power", p.heroSkillPowerUntil, { sourceId: p.heroSkillPowerSourceId }, { powerFactor: p.heroSkillPowerFactor });
    }
    if (this.heroSkillsOn && this.t < (p.heroSkillCooldownUntil ?? 0)) {
      se("hero-cdr", p.heroSkillCooldownUntil, { sourceId: p.heroSkillCooldownSourceId }, { cooldownFactor: p.heroSkillCooldownFactor });
    }
    if (this.heroSkillsOn && this.t < (p.heroSkillControlImmuneUntil ?? 0)) se("control-immune", p.heroSkillControlImmuneUntil);
    if (this.heroSkillsOn && this.t < (p.heroSkillControlUntil ?? 0)) se(p.heroSkillControlKind, p.heroSkillControlUntil);
    if (this.heroSkillsOn && this.t < (p.heroSkillSilenceUntil ?? 0)) {
      se("silence", p.heroSkillSilenceUntil, { sourceId: p.heroSkillSilenceSourceId });
    }
    if (this.heroSkillsOn && this.t < (p.heroSkillRootUntil ?? 0)) se("root", p.heroSkillRootUntil);
    if (this.heroSkillsOn && this._heroTaunter(p)) se("taunt", p.heroSkillTauntUntil, { sourceId: p.heroSkillTauntSourceId });
    const guardV36 = this._activeGuardV36(p);
    if (guardV36) se("guard", guardV36.until, null, { reduction: guardV36.reduction });
    else if (this.heroSkillsOn && this.t < (p.heroSkillGuardUntil ?? 0)) {
      se("guard", p.heroSkillGuardUntil, null, { reduction: p.heroSkillGuardReduction });
    }
    //  CombatState.v1：受害者身上的持續傷害（root-dot 的排程本身就是權威來源；同一目標取最晚到期）。
    if (this.heroSkillsOn && this.heroSkillPending?.length) {
      let dot = null;
      for (const entry of this.heroSkillPending) {
        if (entry.kind === 'root-dot' && entry.target === p && this.t < entry.until + 1e-9
          && (!dot || entry.until > dot.until)) dot = entry;
      }
      if (dot) se("dot", dot.until, { sourceId: dot.p.id, skillId: dot.rule.skillId ?? null });
    }
    return out;
  }

  /**
   * CombatState.v1：每 tick 末端，由 _statusEffectsOf（英雄狀態）與 heroSkillPending（領域／牆）
   * 推導持續狀態的生命期。**不回寫任何 gameplay 欄位、不耗 rng**；gameplay 從不讀 this._cs。
   *   · 開始：第一個觀察到的 tick（領域用施放時刻 castAt，精確）
   *   · 到期：權威欄位的 until（刷新／延長 ⇒ until 變大，同一筆紀錄）
   *   · 結束：從權威來源消失的那個 tick；reason = expired／death／broken（護盾被打破）／removed
   *   · 結束紀錄有序號、保留最近 CS_LOG_MAX 筆 ⇒ snapshot 取樣頻率再低，Replay 也收得齊。
   */
  _combatStateStep() {
    if (!this.heroSkillsOn) return;
    const cs = this._cs ?? (this._cs = { seq: 0, active: new Map(), log: [] });
    const now = new Map();
    const r2 = (v) => Math.round(v * 100) / 100;
    for (const p of this.players) {
      if (p.dead) continue;
      for (const e of this._statusEffectsOf(p, true)) {
        now.set(`${e.id}:${p.id}`, {
          kind: e.id, targetId: p.id, side: p.side, sourceId: e.sourceId ?? null, skillId: e.skillId ?? null,
          until: e.until, value: e.amount ?? e.reduction ?? e.damageAmp ?? e.speedFactor ?? e.powerFactor ?? e.cooldownFactor ?? null,
        });
      }
    }
    for (const entry of this.heroSkillPending ?? []) {
      if (!entry.zoneId || entry.kind === 'root-dot' || !(this.t < entry.until + 1e-9)) continue;
      const circle = entry.kind === 'area-dot';
      now.set(`zone:${entry.zoneId}`, {
        kind: circle ? 'zone-dot' : entry.kind === 'dash-wall' ? 'zone-dashwall' : 'zone-wall',
        targetId: null, side: entry.p.side, sourceId: entry.p.id, skillId: entry.rule.skillId ?? null,
        until: entry.until, value: null, startedAt: entry.castAt, activeFrom: circle ? entry.castAt + (entry.rule.delay ?? 0) : entry.castAt,
        shape: circle
          ? { c: [r2(entry.target.x), r2(entry.target.y)], r: entry.rule.radius }
          : { a: [r2(entry.from.x), r2(entry.from.y)], b: [r2(entry.end.x), r2(entry.end.y)], w: entry.rule.wallWidth },
      });
    }
    //  Objective Stakes（v16）：團隊物件狀態。龍層／龍魂為本場永久（until＝CS_PERMANENT 哨兵值），
    //  巴龍的到期就是 gameplay 權威欄位 baronBuffUntil。value：龍層數／龍魂戰力倍率／巴龍英雄戰力倍率。
    if (this.fsm3) {
      const R = this.rules;
      for (const side of ["blue", "red"]) {
        const team = { targetId: null, side, sourceId: null, skillId: null };
        const stacks = this._dragonStacksV3(side);
        if (stacks > 0) now.set(`team-dragon:${side}`, { ...team, kind: 'team-dragon', until: CS_PERMANENT, value: stacks });
        if (this._objStakesOn() && stacks >= R.dragonMaxStacks) {
          now.set(`team-soul:${side}`, { ...team, kind: 'team-soul', until: CS_PERMANENT, value: R.objStakesSoulPowerK });
        }
        const baronUntil = this.fsm3[side].baronBuffUntil ?? 0;
        if (this.t < baronUntil) {
          now.set(`team-baron:${side}`, { ...team, kind: 'team-baron', until: baronUntil,
            value: this._objStakesOn() ? R.objStakesBaronPowerK : 1 });
        }
      }
    }
    for (const [key, rec] of cs.active) {
      const cur = now.get(key);
      if (cur) continue;                         // 仍在權威來源裡（含刷新、延長、重設）⇒ 同一筆
      const target = rec.targetId ? this.players.find((q) => q.id === rec.targetId) : null;
      const reason = this.t >= rec.until - 1e-6 ? 'expired' : target?.dead ? 'death'
        : rec.kind === 'shield' ? 'broken' : 'removed';
      cs.log.push({ ...rec, endedAt: this.t, reason, seq: ++cs.seq });
      cs.active.delete(key);
    }
    if (cs.log.length > CS_LOG_MAX) cs.log.splice(0, cs.log.length - CS_LOG_MAX);
    for (const [key, cur] of now) {
      const rec = cs.active.get(key);
      if (rec) { rec.until = cur.until; rec.value = cur.value; if (cur.sourceId) rec.sourceId = cur.sourceId; continue; }
      cs.active.set(key, { id: `${key}@${r2(cur.startedAt ?? this.t)}`, ...cur, startedAt: cur.startedAt ?? this.t });
    }
  }

  /** snapshot.combatStates（CombatState.v1）：進行中＋最近結束（依序號）。只在 hero skills 開啟時輸出。 */
  _snapCombatStates() {
    const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : v);
    const row = (rec) => ({
      id: rec.id, kind: rec.kind, targetId: rec.targetId, side: rec.side, sourceId: rec.sourceId,
      skillId: rec.skillId, startedAt: r2(rec.startedAt), until: r2(rec.until),
      ...(rec.activeFrom !== undefined ? { activeFrom: r2(rec.activeFrom) } : {}),
      ...(rec.value !== null && rec.value !== undefined ? { value: r2(rec.value) } : {}),
      ...(rec.shape ? { shape: rec.shape } : {}),
      ...(rec.endedAt !== undefined ? { endedAt: r2(rec.endedAt), reason: rec.reason, seq: rec.seq } : {}),
    });
    const cs = this._cs ?? { seq: 0, active: new Map(), log: [] };
    return { version: COMBAT_STATE_VERSION, t: this.t, seq: cs.seq, active: [...cs.active.values()].map(row), ended: cs.log.map(row) };
  }

  /** Existing match XP is the only upgrade clock; no extra RNG or XP path. */
  _updateHeroSkillLevels(p) {
    if (!this.heroSkillLevelSystem || !this.heroSkillBaseRules?.[p.id]) return;
    const base = this.heroSkillBaseRules[p.id];
    const ranks = skillLevelsAtMatchLevel(p.mlv, base, this.heroSkillLevelPreferences[p.id]);
    for (const slot of ['Q', 'W', 'E', 'R']) {
      const previous = p.heroSkillLevels[slot];
      if (ranks[slot] === previous) continue;
      p.heroSkillLevels[slot] = ranks[slot];
      //  HeroSkillLevel.v2（v19）：rank 0 ＝ 未解鎖 ⇒ 保留基礎規則（施放閘門另外擋），不呼叫 applySkillLevelToRule。
      this.heroSkills[p.id][slot] = ranks[slot] >= 1 ? applySkillLevelToRule(base[slot], ranks[slot]) : base[slot];
      p.heroSkillLevelHistory.push({ t: this.t, slot, level: ranks[slot], matchLevel: p.mlv });
    }
  }

  /**
   * Tactical AI Phase 1（v19）P0-2：這一次 R 要不要「留著」？回傳 true ＝ 先不放。
   * 放的理由（擇一）——全部決定性、不擲骰：
   *   · 增益／護盾類：身邊（ultBuffContact）有敵方英雄，或自己殘血。
   *   · 對隊友：那位隊友 < 50% 血且身邊有敵人（復活一律照放）。
   *   · 對敵：收頭（目標血量 ≤ ultExecuteHp，積極的人門檻高 ⇒ 更早出手）、多目標（目標身邊敵方英雄 ≥ ultMultiTargets）、
   *     團戰（ultTeamfightR 內有團戰熱點、身邊有隊友、對面 ≥ 2 人）、或保命／搏命（自己 < ultSelfHp 且敵人在射程）。
   *   · 野怪、龍、巴龍、小兵：一律不放 R。
   * 個人差異來源：風險傾向（_riskV19）平移收頭與保命門檻。
   */
  _ultHoldV19(c) {
    const R = this.rules;
    const { p, foe, rule } = c;
    const m = rule.mechanic ?? '';
    const risk = this._riskV19(p);
    const hpR = p.hp / p.maxHp;
    const selfLow = hpR < (R.ultSelfHp ?? 0.35) - risk * 0.3;
    const foesNear = (pos, r) => this.players.filter((q) => !q.dead && q.side !== p.side && !this._heroSkillStealthed(q) && dist(q.pos, pos) <= r).length;
    if (m === 'revive-target') return false;
    if (c.objective) return true;
    const SELF = ['team-shield', 'self-shield', 'empowered-strike', 'team-haste', 'team-buff', 'team-guard', 'self-guard', 'self-buff', 'stealth', 'cleanse-guard'];
    if (SELF.includes(m) && (!foe || foe === p || foe.side === p.side && m === 'cleanse-guard')) {
      return !(selfLow || foesNear(p.pos, R.ultBuffContact ?? 10) > 0);
    }
    if (foe && foe.side === p.side) {
      return !(foe.hp / foe.maxHp < 0.5 && foesNear(foe.pos, 12) > 0);
    }
    if (!foe) return true;
    const execHp = (R.ultExecuteHp ?? 0.4) - risk * (R.ultExecuteRiskK ?? 0.6);
    if (foe.hp / foe.maxHp <= execHp) return false;
    const reach = (rule.radius ?? rule.width ?? 4) + 2;
    if (foesNear(foe.pos, reach) >= (R.ultMultiTargets ?? 2)) return false;
    const hot = this.hot3?.pos;
    if (hot && dist(p.pos, hot) <= (R.ultTeamfightR ?? 14)) {
      const allies = this.players.filter((q) => !q.dead && q !== p && q.side === p.side && dist(q.pos, p.pos) <= 12).length;
      if (allies >= 1 && foesNear(p.pos, 12) >= 2) return false;
    }
    if (selfLow) return false;
    return true;
  }
  _heroTaunter(p) {
    if (!this.heroSkillsOn || this.t >= (p.heroSkillTauntUntil ?? 0)) return null;
    const source = this.players.find((q) => q.id === p.heroSkillTauntSourceId);
    return source && !source.dead && source.hp > 0 && source.side !== p.side ? source : null;
  }
  _heroTauntTarget(p, intended) {
    return this._heroTaunter(p)?.pos ?? intended;
  }
  _heroGuardFactor(p) {
    const guard = this._coreV36?.skillGuard ? 1 - (this._activeGuardV36(p)?.reduction ?? 0)
      : this.heroSkillsOn && this.t < (p.heroSkillGuardUntil ?? 0) ? 1 - p.heroSkillGuardReduction : 1;
    //  Passive Runtime v2：常駐承傷修正併在這裡 ⇒ 普攻／技能／裝備三條路徑一次涵蓋。未開啟 ⇒ 不乘。
    return this.heroPassivesOn ? guard * this._heroPassiveTakenK(p) : guard;
  }
  _heroGuardHit(p, hit) {
    const factor = this._heroGuardFactor(p);
    return factor === 1 ? hit : { ...hit, physTaken: hit.physTaken * factor,
      magicTaken: hit.magicTaken * factor, trueTaken: (hit.trueTaken ?? 0) * factor,
      physAttackTaken: hit.physAttackTaken * factor, total: hit.total * factor };
  }

  _heroSkillDamageFactor(target) {
    if (!this.heroSkillsOn || !target || this.t >= (target.heroSkillMarkUntil ?? 0)) return 1;
    return 1 + Math.max(0, Math.min(1, target.heroSkillMarkAmp ?? 0));
  }

  _heroSkillHasteFactor(p) {
    //  Passive Runtime v2：常駐移速修正（草叢／河道／疊層）。未開啟 ⇒ 走原式。
    if (this.heroPassivesOn && p) return this._heroSkillHasteBase(p) * this._heroPassiveSpeedK(p);
    return this._heroSkillHasteBase(p);
  }
  _heroSkillHasteBase(p) {
    if (!this.heroSkillsOn || !p || this.t >= (p.heroSkillHasteUntil ?? 0)) return 1;
    return Math.max(1, Math.min(1.6, p.heroSkillHasteFactor ?? 1));
  }

  _heroSkillPowerFactor(p) {
    if (!this.heroSkillsOn || !p || this.t >= (p.heroSkillPowerUntil ?? 0)) return 1;
    return Math.max(1, Math.min(1.6, p.heroSkillPowerFactor ?? 1));
  }

  _heroSkillCooldownFactor(p) {
    if (!this.heroSkillsOn || !p || this.t >= (p.heroSkillCooldownUntil ?? 0)) return 1;
    return Math.max(0.35, Math.min(1, p.heroSkillCooldownFactor ?? 1));
  }

  _heroSkillControlImmune(p) {
    return this.heroSkillsOn && p && this.t < (p.heroSkillControlImmuneUntil ?? 0);
  }

  _heroSkillStealthed(p) {
    return this.heroSkillsOn && p && this.t < (p.heroSkillStealthUntil ?? 0);
  }

  // Non-hero capabilities are intentionally narrower than hero control. Bosses
  // take skill damage but never lose movement/attacks to player hard CC.
  _nonHeroSkillEffect(target, rule, kind, sourceId) {
    if (!this.heroSkillsOn || !this.rules.nonHeroSkillV1 || !target || !rule) return null;
    const boss = kind === "boss";
    const mechanic = rule.mechanic;
    let effect = null, duration = 0;
    if (mechanic === "projectile" && !boss) {
      effect = "slow"; duration = rule.slowDuration ?? rule.markDuration ?? 0;
      target.heroSkillSlowFactor = Math.min(target.heroSkillSlowFactor ?? 1, rule.slowFactor ?? 0.7);
    } else if (["root-target", "root-dot", "area-root"].includes(mechanic) && !boss) {
      effect = "root"; duration = rule.rootDuration ?? rule.controlDuration ?? 0;
    } else if (["control-target", "area-control", "area-dot", "line"].includes(mechanic) && !boss) {
      effect = "stun"; duration = rule.controlDuration ?? 0;
    } else if (mechanic === "area-mark") {
      effect = "mark"; duration = (rule.markDuration ?? 0) * (boss ? 0.5 : 1);
      target.heroSkillMarkAmp = Math.min(boss ? 0.1 : 0.2, rule.damageAmp ?? 0);
      if (!boss && rule.slowFactor) {
        target.heroSkillSlowFactor = Math.min(target.heroSkillSlowFactor ?? 1, rule.slowFactor);
        target.heroSkillSlowUntil = Math.max(target.heroSkillSlowUntil ?? 0, this.t + duration);
      }
    }
    if (!(duration > 0)) return null;
    const untilKey = { slow: "heroSkillSlowUntil", root: "heroSkillRootUntil",
      stun: "heroSkillStunUntil", mark: "heroSkillMarkUntil" }[effect];
    target[untilKey] = Math.max(target[untilKey] ?? 0, this.t + duration);
    target.heroSkillEffectSourceId = sourceId;
    return effect;
  }

  _nonHeroSkillDamageAmp(target) {
    return this.t < (target.heroSkillMarkUntil ?? 0) ? 1 + (target.heroSkillMarkAmp ?? 0) : 1;
  }

  /** laneSkillV1：到期的清兵傷害。死亡與經濟走既有兵線結算（hp ≤ 0 ⇒ 兵線更新時移除並發錢／經驗；lastHitBy 記補刀）。 */
  _applyLaneSkillHits() {
    const due = this._laneSkillHits.filter((h) => h.at <= this.t + 1e-9);
    this._laneSkillHits = this._laneSkillHits.filter((h) => h.at > this.t + 1e-9);
    for (const h of due) {
      if (h.p.dead) continue;
      const key = h.p.side === "blue" ? "rm" : "bm";
      const list = this.lanes[h.ln][key].filter((m) => m.hp > 0);
      const primary = list.find((m) => m.id === h.memberId);
      if (!primary) continue;
      const ppos = this._minionPos(h.ln, primary);
      const victims = h.area
        ? list.map((m) => ({ m, d: dist(this._minionPos(h.ln, m), ppos) })).filter((x) => x.d <= h.radius)
          .sort((a, b) => a.d - b.d || String(a.m.id).localeCompare(String(b.m.id))).slice(0, h.max).map((x) => x.m)
        : [primary];
      for (const m of victims) {
        const amount = h.amount * this._nonHeroSkillDamageAmp(m);
        if (amount >= m.hp) { m.lastHitBy = h.p.id; this.laneSkillStats.kills++; }
        m.hp -= amount;
        h.p.minionDmg = (h.p.minionDmg ?? 0) + amount;
        const effect = this._nonHeroSkillEffect(m, h.rule, "minion", h.p.id);
        if (effect) this.pushFx({ type: "ult", pos: { ...this._minionPos(h.ln, m) },
          sourceId: h.p.id, targetId: m.id, targetKind: "minion", ability: `hero:${h.slot}`,
          skillId: h.rule.skillId, feedback: "skill", style: effect,
          origin: h.splash ? "nonHeroSplash" : "objectiveCast" });
      }
    }
  }

  /**
   * smiteAiV1：這一下值不值得把懲戒交在野怪營地上（龍／巴龍不經過這裡，維持「能斬殺才放」）。
   *   smiteAiMode "threshold"：目標個體血量 ≤ smiteCampHpFrac 才用。
   *   smiteAiMode "context"：先看值不值得交——
   *     · 目標個體 > smiteContextMaxHpFrac（0.5）⇒ 絕不用（不再是滿血清野鍵）
   *     · Buff 主怪 ⇒ 用（確保 Buff）
   *     · 敵方打野在營地 smiteContestRange 內 ⇒ 用（搶／保）
   *     · 施放的打野自己血量 < smiteLowHpFrac ⇒ 用（省血）
   *     · 其餘：龍或巴龍已在場、或會在懲戒冷卻內重生 ⇒ 保留給物件；否則用
   *   決定性：只讀當下狀態，不擲骰。
   */
  _smiteWorthOnCamp(o, victim, casts) {
    const R = this.rules;
    const ratio = victim.hp / victim.maxHp;
    if ((R.smiteAiMode ?? "threshold") !== "context") return ratio <= (R.smiteCampHpFrac ?? 0.35);
    if (ratio > (R.smiteContextMaxHpFrac ?? 0.5)) return false;
    if (o.type === "buff" && victim.index === 0) return true;
    const sides = new Set(casts.map((p) => p.side));
    const contested = this.players.some((q) => !q.dead && q.role === "jungle" && !sides.has(q.side)
      && dist(q.pos, o.pos) <= (R.smiteContestRange ?? 10));
    if (contested) return true;
    if (casts.some((p) => p.hp / p.maxHp < (R.smiteLowHpFrac ?? 0.45))) return true;
    const N = this.neutrals;
    //  v20 ⑤：「物件還活著」不再等於「整場都留懲戒」——只有物件迫近（打野就在坑邊、本隊物件窗開著、
    //  或即將在 20 秒內重生）才保留；否則懲戒拿去清野，冷卻（75 秒）內回來得及搶下一次物件。
    if (R.smiteCampV20) {
      const nearR = R.smiteObjectiveNearR ?? 35;
      const imminent = ["dragon", "baron"].some((k) => {
        const n = N?.[k];
        if (!n) return false;
        if (n.alive) return casts.some((p) => dist(p.pos, n.pos) <= nearR || (this.fsm3?.[p.side]?.objGo && this.fsm3[p.side].objKey === k));
        return Number.isFinite(n.respawnAt) && n.respawnAt - this.t < 20;
      });
      return !imminent;
    }
    const objectiveSoon = ["dragon", "baron"].some((k) => {
      const n = N?.[k];
      return !!n && (n.alive || (Number.isFinite(n.respawnAt) && n.respawnAt - this.t < (R.smiteCd ?? 75)));
    });
    return !objectiveSoon;
  }

  /**
   * feature/moba-lane-jungle-balance（jungleReachV1，skill-on only）：打野走向**要打的那一隻**，不是營地中心。
   * 營地拆成個體後（Milestone C-fix）成員有座標偏移：Buff 營兩隻跟班離中心約 4.9，超過打野傷害距離 3.5
   * ⇒ 站在中心永遠打不到，只能靠懲戒（射程 6.5）收掉；懲戒一收斂，清野就崩（實測 5 分鐘擊殺 10.2 → 4.0 隻）。
   * 決定性：最近的存活成員，同距離以 id 排序。
   */
  _campStandTarget(p, camp, forceInset = false) {
    let best = null, bestD = Infinity;
    for (const m of camp.members ?? []) {
      if (!m.alive || m.hp <= 0) continue;
      const d = dist(p.pos, m.pos);
      if (d < bestD || (d === bestD && String(m.id) < String(best?.id))) { best = m; bestD = d; }
    }
    if (!best) return null;
    //  jungleCamp "v2"：站在**成員朝營地出生點的內側**，離成員 CAMP_STAND_INSET（< 傷害距離 3.5）。
    //  舊式站在成員座標上，英雄會被推到成員的外側：Buff 營跟班離中心約 4.9，英雄從外側打 ⇒ 離出生點 > campLeashRange（7.5）
    //  ⇒ 營地判定目標離開、回營、**回滿血並清掉傷害歸屬**（最後一隻 8→84 無限循環）。內側站位的離出生點距離恆 < 成員離中心的距離。
    if (this._jungleCampV2 === true || forceInset === true) {
      const hx = camp.homePos.x - best.pos.x, hy = camp.homePos.y - best.pos.y, hd = kHypot(hx, hy);
      const k = hd > 1e-6 ? Math.min(CAMP_STAND_INSET, hd) / hd : 0;
      return { x: best.pos.x + hx * k, y: best.pos.y + hy * k };
    }
    return { x: best.pos.x, y: best.pos.y };
  }

  /**
   * 野區入侵 v2 的每 tick 決策（moba-sim.v22 候選）。回傳 { tgt, st }＝這個英雄這一刻的移動目標；回傳 null ⇒ 入侵結束（呼叫端回到一般行為）。
   * 不擲骰、不讀 rng；失敗條件見 INVASION_V2 的說明。打野以外（中路，invadeWithMid）只到入口支援，並共用同一組失敗條件。
   */
  _invadeStepV2(p, S, alive) {
    const side = p.side, O = this.invObs[side];
    let I = p._invV2;
    if (!I) { I = p._invV2 = { done: false, camp: null, dmg0: 0, dmgMax: 0, arrivedAt: null, contact: 0, lastT: this.t }; O.starts++; }
    if (I.done) return null;
    const dtv = this.t - I.lastT; I.lastT = this.t;
    const foes = alive.filter((q) => q.side !== side && !q.dead && dist(q.pos, p.pos) < INVASION_V2.nearRadius);
    if (foes.length) I.contact += dtv;
    //  v24 Sprint 1：自適應入侵把依傾向的中止門檻帶在 I.abortHp（設計 §3.4）；舊的開局入侵沒有這個欄位 ⇒ 原式。
    if (p.hp < p.maxHp * (I.abortHp ?? INVASION_V2.abortHp)) return this._invadeEndV2(p, "hp");
    if (foes.length >= INVASION_V2.abortFoes) return this._invadeEndV2(p, "outnumbered");
    if (p.role !== "jungle") return { tgt: INVASION_POINT[side], st: "入侵" };
    const foeSide = side === "blue" ? "red" : "blue";
    const camps = (this.neutrals?.camps ?? []).filter((c) => c.side === foeSide);
    let camp = I.camp ? camps.find((c) => c.id === I.camp) ?? null : null;
    if (camp && !camp.alive) return this._invadeEndV2(p, camp.killerTeam === side ? "stolen" : "lost_race");
    if (!camp) {
      const up = camps.filter((c) => c.alive);
      camp = up.find((c) => c.type === "buff") ?? up.slice().sort((a, b) => dist(p.pos, a.pos) - dist(p.pos, b.pos) || String(a.id).localeCompare(String(b.id)))[0] ?? null;
      if (!camp) {
        const soon = camps.some((c) => Number.isFinite(c.respawnAt) && c.respawnAt - this.t <= INVASION_V2.waitSpawnSec);
        return soon ? { tgt: INVASION_POINT[side], st: "入侵" } : this._invadeEndV2(p, "no_target");
      }
      I.camp = camp.id; I.dmg0 = camp.dmgBy[side]; I.dmgMax = I.dmg0;
    }
    I.dmgMax = Math.max(I.dmgMax, camp.dmgBy[side]);
    const near = (camp.members ?? []).filter((m) => m.alive && m.hp > 0).reduce((b, m) => Math.min(b, dist(p.pos, m.pos)), Infinity);
    if (I.arrivedAt === null && near <= 3.5) { I.arrivedAt = this.t; O.reached++; }
    const stand = this._campStandTarget(p, camp, true);
    return stand ? { tgt: stand, st: "入侵" } : { tgt: INVASION_POINT[side], st: "入侵" };
  }
  _invadeEndV2(p, reason) {
    const O = this.invObs?.[p.side], I = p._invV2;
    if (!O || !I || I.done) return null;
    I.done = true; I.reason = reason;
    O.ends[reason] = (O.ends[reason] ?? 0) + 1;
    if (reason === "stolen") O.steals++;
    O.campDmg += Math.max(0, I.dmgMax - I.dmg0);
    O.contactSecs += I.contact;
    if (I.arrivedAt !== null) O.afterArrivalSecs += this.t - I.arrivedAt;
    return null;
  }

  /**
   * safeRoute v1（moba-sim.v23 候選）：把「這一刻的移動目標」換成不穿過敵塔射程的下一個路點。
   *
   * 根因（2026-11-12 逐 tick 追蹤，tool seed 17 紅方打野）：導航（_navMove）只避牆、只算距離，不知道塔；
   * M1.7 的塔區規則只處理「目標點／目前位置在射程內」，而且**撤退中整段跳過**。
   * ⇒ 入侵結束後回自家野區、或撤退回泉水，直線剛好擦過敵塔 ⇒ 吃塔、在射程邊緣來回、最後撤退穿過射程被塔收頭。
   *
   * 規則（決定性、不讀 rng、不改任何傷害／血量／門檻）：
   *  · 危險圓＝敵塔射程＋towerSafePad（與 M1.7 塔區退出同一個餘裕）。
   *  · 目的地在某座敵塔的危險圓內 ⇒ 有意進塔（圍攻、推線、越塔）⇒ 那座塔不處理（交給既有塔區規則）。
   *  · 己方小兵正在扛塔、而我不是塔的威脅目標，且我不在撤退 ⇒ 那座塔不處理（推線的正常路過）。
   *  · 已在某個危險圓內、而且還朝塔心方向走 ⇒ 先沿「塔 → 我」徑向退出（最短離開射程）。
   *  · 在外面、直線穿過危險圓 ⇒ 用既有的 A*（findPath）多傳「危險圓不可走」求一條路，跟著走；
   *    路徑快取到目的地移動 > 6 或 2 秒後重算。求不到路 ⇒ 維持原目標（＝舊行為，記在 routeObs.blockedFallback）。
   *  · 直線不再穿過危險圓 ⇒ 直接回到原目的地。
   *  第一版只在塔旁放一個繞行點：中路塔夾在牆與河岸之間，兩側繞行點都在牆裡 ⇒ 退回舊行為（實測 10 場塔殺沒有下降），所以改成尋路。
   */
  _safeWaypointV23(p, tgt) {
    if (!tgt) return tgt;
    const R = this.rules, pad = R.towerSafePad ?? 2.5, O = this.routeObs?.[p.side];
    const alive = this._aliveStructs;
    const disks = [];
    let inside = null;
    for (const tw of Object.values(this.towers)) {
      if (tw.hp <= 0 || tw.side === p.side) continue;
      const rad = this.towerRange(tw) + pad;
      if (dist(tgt, tw.pos) <= rad) continue;                       // 目的地就在塔下＝有意進塔
      if (!p.retreating && this._towerMinionsInRange(tw) > 0 && !((p.towerThreatUntil ?? 0) > this.t)) continue;
      const dIn = dist(p.pos, tw.pos);
      if (dIn < rad) {
        //  已在圓內：直線本來就在離開（與「塔 → 我」同向）⇒ 不處理；否則記下（取最近的一座）。
        if ((tgt.x - p.pos.x) * (p.pos.x - tw.pos.x) + (tgt.y - p.pos.y) * (p.pos.y - tw.pos.y) < 0 && (!inside || dIn < inside.d)) inside = { tw, rad, d: dIn };
        continue;                                                   // 起點在圓內的那座不放進尋路的禁區（否則起點不可走）
      }
      disks.push({ x: tw.pos.x, y: tw.pos.y, r: rad });
    }
    const crosses = (a, b) => disks.some((c) => segHitsDisk(a, b, c));
    if (inside) {
      const { tw, rad, d } = inside;
      const k = (rad + SAFE_ROUTE_V1.detourExtra) / (d || 1);
      const out = { x: clampMapX(tw.pos.x + (p.pos.x - tw.pos.x) * k), y: clampMapY(tw.pos.y + (p.pos.y - tw.pos.y) * k) };
      //  safeRoute v4：撤退中，徑向出口那一側若回不了家（出了圓就被危險圓包住，例如敵方一、二塔之間）⇒ 不用它，
      //  改走下面的尋路（這座塔不在禁區內 ⇒ 直接穿過它、避開其他塔）。正在照「穿出去」的路線走時也不再往回推。
      let skip = this._navSafetyV23 && p.retreating && (this._crossActiveV23(p, tgt) || !this._exitLeadsHomeV23(p, tw, out, tgt, disks, rad, alive));
      //  safeRoute v5：出口那一側回不了家，但那裡安靜 ⇒ 照 v3 退出去（在射程外回城比殘血穿塔安全）。正在照穿出路線走時不回頭。
      if (skip && this._quietPocketV23 && !this._crossActiveV23(p, tgt) && !this._pocketThreatV23(p, out)) { skip = false; if (O) O.pocketExit++; }
      if (skip) { if (O) O.radialSkipped++; }
      else if (isWalkable(out.x, out.y, HERO_RADIUS, alive) && !disks.some((c) => kHypot(out.x - c.x, out.y - c.y) < c.r)) { if (O) O.radialExits++; return out; }
    }
    if (!disks.length || !crosses(p.pos, tgt)) { p._srPath = null; return tgt; }
    let S = p._srPath;
    //  safeRoute v5：正在口袋裡等（S.hold）時一受威脅就立刻重算（改成穿出去），不等 2 秒的快取到期。
    if (!S || kHypot(S.gx - tgt.x, S.gy - tgt.y) > 6 || this.t >= S.until || (S.hold && this._pocketThreatV23(p, p.pos))) {
      const path = findPath(p.pos, tgt, HERO_RADIUS, alive, disks);
      if (O) O.pathPlans++;
      if ((!path || !path.length) && this._towerEdgeV23) return this._safeRouteBlockedV23(p, tgt, disks, alive);
      if (!path || !path.length) { p._srPath = null; if (O) O.blockedFallback++; return tgt; }
      S = p._srPath = { gx: tgt.x, gy: tgt.y, path, until: this.t + 2 };
    }
    if (S.stop) return this._stopShortV23(p, tgt, disks);
    if (S.hold) return { x: p.pos.x, y: p.pos.y };
    while (S.path.length > 1 && dist(p.pos, S.path[0]) < 1.5) S.path.shift();
    //  往前看：取最遠一個「直線可走、且不穿過危險圓」的路點（格點折線很碎，逐格走會在轉角磨）。
    let w = S.path[0];
    for (let i = Math.min(S.path.length - 1, 12); i > 0; i--) {
      const q = S.path[i];
      if (!crosses(p.pos, q) && lineWalkable(p.pos, q, HERO_RADIUS, alive)) { w = q; break; }
    }
    return w;
  }

  /**
   * moba-sim.v27 效能（Sprint 2A Recovery 第 2 階段）：_safeWaypointV23 的逐位元等價版本，只有 this._perfV27 為真時呼叫。
   * 與 _safeWaypointV23 逐行相同，只換兩個呼叫：
   *  · this._towerMinionsInRange(tw) → this._towerMinionsInRangeTickV27(tw)：同一個 tick 內每座塔只數一次（見該函式的不變量）；
   *  · findPath → findPathV27（mobaNavigation：同一個 A*、同一個結果，見該檔說明）。
   * 塔邊／撤退的輔助函式（_safeRouteBlockedV23、_exitLeadsHomeV23、_retreatCrossV23）與 _navMove：MOBA Foundation Recovery（2026-12-01）起在 _perfV27 下也改呼叫 findPathV27（profile：_navMove 的舊 findPath 約 226 µs／tick）；v20～v26 照舊呼叫 findPath。
   */
  _safeWaypointV27(p, tgt) {
    if (!tgt) return tgt;
    const R = this.rules, pad = R.towerSafePad ?? 2.5, O = this.routeObs?.[p.side];
    const alive = this._aliveStructs;
    const disks = [];
    let inside = null;
    for (const tw of Object.values(this.towers)) {
      if (tw.hp <= 0 || tw.side === p.side) continue;
      const rad = this.towerRange(tw) + pad;
      if (dist(tgt, tw.pos) <= rad) continue;
      if (!p.retreating && this._towerMinionsInRangeTickV27(tw) > 0 && !((p.towerThreatUntil ?? 0) > this.t)) continue;
      const dIn = dist(p.pos, tw.pos);
      if (dIn < rad) {
        if ((tgt.x - p.pos.x) * (p.pos.x - tw.pos.x) + (tgt.y - p.pos.y) * (p.pos.y - tw.pos.y) < 0 && (!inside || dIn < inside.d)) inside = { tw, rad, d: dIn };
        continue;
      }
      disks.push({ x: tw.pos.x, y: tw.pos.y, r: rad });
    }
    const crosses = (a, b) => disks.some((c) => segHitsDisk(a, b, c));
    if (inside) {
      const { tw, rad, d } = inside;
      const k = (rad + SAFE_ROUTE_V1.detourExtra) / (d || 1);
      const out = { x: clampMapX(tw.pos.x + (p.pos.x - tw.pos.x) * k), y: clampMapY(tw.pos.y + (p.pos.y - tw.pos.y) * k) };
      let skip = this._navSafetyV23 && p.retreating && (this._crossActiveV23(p, tgt) || !this._exitLeadsHomeV23(p, tw, out, tgt, disks, rad, alive));
      if (skip && this._quietPocketV23 && !this._crossActiveV23(p, tgt) && !this._pocketThreatV23(p, out)) { skip = false; if (O) O.pocketExit++; }
      if (skip) { if (O) O.radialSkipped++; }
      else if (isWalkable(out.x, out.y, HERO_RADIUS, alive) && !disks.some((c) => kHypot(out.x - c.x, out.y - c.y) < c.r)) { if (O) O.radialExits++; return out; }
    }
    if (!disks.length || !crosses(p.pos, tgt)) { p._srPath = null; return tgt; }
    let S = p._srPath;
    if (!S || kHypot(S.gx - tgt.x, S.gy - tgt.y) > 6 || this.t >= S.until || (S.hold && this._pocketThreatV23(p, p.pos))) {
      const path = findPathV27(p.pos, tgt, HERO_RADIUS, alive, disks);
      if (O) O.pathPlans++;
      if ((!path || !path.length) && this._towerEdgeV23) return this._safeRouteBlockedV23(p, tgt, disks, alive);
      if (!path || !path.length) { p._srPath = null; if (O) O.blockedFallback++; return tgt; }
      S = p._srPath = { gx: tgt.x, gy: tgt.y, path, until: this.t + 2 };
    }
    if (S.stop) return this._stopShortV23(p, tgt, disks);
    if (S.hold) return { x: p.pos.x, y: p.pos.y };
    while (S.path.length > 1 && dist(p.pos, S.path[0]) < 1.5) S.path.shift();
    let w = S.path[0];
    for (let i = Math.min(S.path.length - 1, 12); i > 0; i--) {
      const q = S.path[i];
      if (!crosses(p.pos, q) && lineWalkable(p.pos, q, HERO_RADIUS, alive)) { w = q; break; }
    }
    return w;
  }

  /**
   * moba-sim.v27 效能：_towerMinionsInRange 的每 tick 快取（只給 _safeWaypointV27 用；其他呼叫點照舊現算）。
   * 不變量（讀 tick() 確認）：小兵的成員與位置只在 tick() 的兵線段改變——出兵（push）、m.t 前進、陣亡過濾
   * （this.lanes[ln][key] = ….filter(…)，每個 tick 每路每側都重新指派陣列）——而兵線段整段在英雄迴圈（_safeWaypointV27 的唯一呼叫點）之前。
   * 計數本身不看 hp（陣亡的兵要到下一個 tick 的過濾才離開陣列），所以英雄在迴圈中打兵不改變計數。
   * ⇒ 同一個 tick 的英雄迴圈內，同一座塔的計數恆定。快取鍵＝this.t＋六個兵線陣列的參照與長度，任何一項改變就整張重算。
   * 快取掛在不可列舉的屬性上（不進狀態 digest／snapshot）。
   */
  _towerMinionsInRangeTickV27(tw) {
    const L = this.lanes;
    let C = this._tmirV27;
    const fresh = C && C.t === this.t && C.lanes === L
      && C.a0 === L.top.bm && C.a1 === L.top.rm && C.a2 === L.mid.bm && C.a3 === L.mid.rm && C.a4 === L.bot.bm && C.a5 === L.bot.rm
      && C.n0 === L.top.bm.length && C.n1 === L.top.rm.length && C.n2 === L.mid.bm.length && C.n3 === L.mid.rm.length && C.n4 === L.bot.bm.length && C.n5 === L.bot.rm.length;
    if (!fresh) {
      C = { t: this.t, lanes: L, a0: L.top.bm, a1: L.top.rm, a2: L.mid.bm, a3: L.mid.rm, a4: L.bot.bm, a5: L.bot.rm,
        n0: L.top.bm.length, n1: L.top.rm.length, n2: L.mid.bm.length, n3: L.mid.rm.length, n4: L.bot.bm.length, n5: L.bot.rm.length, counts: new Map() };
      Object.defineProperty(this, "_tmirV27", { value: C, writable: true, configurable: true, enumerable: false });
    }
    let n = C.counts.get(tw);
    if (n === undefined) { n = this._towerMinionsInRange(tw); C.counts.set(tw, n); }
    return n;
  }

  /**
   * safeRoute v2（moba-sim.v23 候選「塔邊決策」）：避塔時的射程外出口。
   * 舊式（M1.7／決策層 FALLBACK）＝沿「塔 → 我」徑向取射程＋餘裕的一點，不檢查走不走得到：
   *  · 那一點常落在牆裡；_navMove 會把目標推回通道中心，推回的點可能又在射程內 ⇒ 站在塔下挨打。
   * 新式（決定性、不讀 rng）：從徑向開始左右各 15° 輪流試到 ±120°，取第一個
   *  「推回通道後仍在危險半徑外、可走、不在別座敵塔的危險半徑內、從目前位置直線走得到」的點。
   * 全部不成立 ⇒ 回 null，呼叫端改回泉水（再由 _safeWaypointV23 尋一條避開敵塔的路）。
   */
  _towerExitV23(p, tw) {
    const R = this.rules, alive = this._aliveStructs, pad = R.towerSafePad ?? 2.5, O = this.routeObs?.[p.side];
    const rad = this.towerRange(tw) + pad;
    const others = [];
    for (const t of Object.values(this.towers)) {
      if (t === tw || t.hp <= 0 || t.side === p.side) continue;
      others.push({ x: t.pos.x, y: t.pos.y, r: this.towerRange(t) + pad });
    }
    const a0 = this._atan2(p.pos.y - tw.pos.y, p.pos.x - tw.pos.x);
    for (let i = 0; i <= 16; i++) {
      const k = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      const a = a0 + k * (Math.PI / 12);
      const c = { x: clampMapX(tw.pos.x + this._cos(a) * rad), y: clampMapY(tw.pos.y + this._sin(a) * rad) };
      const g = recenterToCorridor(c.x, c.y, HERO_RADIUS, alive);
      if (dist(g, tw.pos) < rad - 0.5) continue;
      if (!isWalkable(g.x, g.y, HERO_RADIUS, alive)) continue;
      if (others.some((o) => kHypot(g.x - o.x, g.y - o.y) < o.r)) continue;
      if (!lineWalkable(p.pos, g, HERO_RADIUS, alive)) continue;
      if (O) { O.edgeExits++; if (k !== 0) O.edgeExitRotated++; }
      return g;
    }
    if (O) O.edgeExitNone++;
    return null;
  }
  /**
   * safeRoute v2：帶危險圓求不到路時（v1 ＝退回原目標，直線穿過敵塔）。
   *  ① 禁區縮回純射程（不含 towerSafePad）再求一次：目的地剛好在危險半徑外、被格點／投影推進禁區的情況大多因此有路。
   *  ② 仍然沒有：不在撤退 ⇒ 沿直線走到第一個危險圓外就停（不穿塔；之後由再任務換事做）；
   *     撤退中 ⇒ 照舊走原目標（停在原地多半更危險；次數記在 routeObs.blockedFallback）。
   *  結果快取 2 秒（與成功路徑同一個重算條件），不每 tick 重跑 A*。
   */
  _safeRouteBlockedV23(p, tgt, disks, alive) {
    const O = this.routeObs?.[p.side], pad = this.rules.towerSafePad ?? 2.5;
    const tight = disks.map((c) => ({ x: c.x, y: c.y, r: c.r - pad }));
    const path = (this._perfV27 ? findPathV27 : findPath)(p.pos, tgt, HERO_RADIUS, alive, tight);
    if (O) O.pathPlans++;
    if (path && path.length) {
      if (O) O.blockedRelaxed++;
      p._srPath = { gx: tgt.x, gy: tgt.y, path, until: this.t + 2 };
      while (p._srPath.path.length > 1 && dist(p.pos, p._srPath.path[0]) < 1.5) p._srPath.path.shift();
      return p._srPath.path[0];
    }
    if (p.retreating && this._quietPocketV23 && !this._pocketThreatV23(p, p.pos)) {
      //  safeRoute v5：被危險圓包住，但這裡安靜 ⇒ 留在射程外原地等（既有的回城引導在冷卻結束後會接手）；結果快取 2 秒，受威脅時立刻重算。
      if (O) O.pocketHold++;
      p._srPath = { gx: tgt.x, gy: tgt.y, path: [], hold: true, until: this.t + 2 };
      return { x: p.pos.x, y: p.pos.y };
    }
    if (p.retreating && this._navSafetyV23) {
      //  safeRoute v4：撤退被危險圓包住 ⇒ 不再直線回家（會穿過沿途每一座塔），改走「只穿過一座塔、在它射程內走最短」的路線。
      const cross = this._retreatCrossV23(p, tgt, tight, alive);
      if (cross) {
        if (O) O.blockedCross++;
        p._srPath = { gx: tgt.x, gy: tgt.y, path: cross, cross: true, until: this.t + 2 };
        while (p._srPath.path.length > 1 && dist(p.pos, p._srPath.path[0]) < 1.5) p._srPath.path.shift();
        return p._srPath.path[0];
      }
    }
    if (p.retreating) { p._srPath = null; if (O) O.blockedFallback++; return tgt; }
    if (O) O.blockedHold++;
    p._srPath = { gx: tgt.x, gy: tgt.y, path: [], stop: true, until: this.t + 2 };
    return this._stopShortV23(p, tgt, disks);
  }
  /**
   * safeRoute v5：pos 這一點對 p 來說有沒有敵方英雄威脅。
   * 與既有回城引導的啟動條件同一個距離（recallSafeDist × 1.4）、同一種讀法（存活的敵方英雄）⇒「安靜」＝這裡站得住、回城起得來。
   * 規則集沒有回城引導 ⇒ 一律當成有威脅（＝v4 行為）。
   */
  _pocketThreatV23(p, pos) {
    const R = this.rules;
    if (!R.recallChannel) return true;
    const r = R.recallSafeDist * 1.4;
    for (const q of this.players) if (!q.dead && q.side !== p.side && dist(q.pos, pos) < r) return true;
    return false;
  }
  /** safeRoute v4：這名英雄是否正照著「穿出去」的路線走（同一個目的地、還沒到重算時間）。 */
  _crossActiveV23(p, tgt) {
    const S = p._srPath;
    return !!(S && S.cross && this.t < S.until && kHypot(S.gx - tgt.x, S.gy - tgt.y) <= 6);
  }
  /**
   * safeRoute v4：徑向出口 out（在塔 tw 的危險圓外）之後回得了家嗎？
   * ＝從 out 到目的地，把這座塔與其他敵塔都當禁區（純射程，不含餘裕）仍求得到路。結果依「人＋塔」快取 2 秒。
   */
  _exitLeadsHomeV23(p, tw, out, tgt, disks, rad, alive) {
    const C = p._exitHomeV23;
    if (C && C.tw === tw && this.t < C.until) return C.ok;
    const pad = this.rules.towerSafePad ?? 2.5;
    const all = disks.map((c) => ({ x: c.x, y: c.y, r: c.r - pad }));
    all.push({ x: tw.pos.x, y: tw.pos.y, r: rad - pad });
    const path = (this._perfV27 ? findPathV27 : findPath)(out, tgt, HERO_RADIUS, alive, all);
    const ok = !!(path && path.length);
    p._exitHomeV23 = { tw, ok, until: this.t + 2 };
    return ok;
  }
  /**
   * safeRoute v4：撤退被危險圓包住時的路線。離我最近的 3 個危險圓各試一次「只放行這一座」，
   * 取成本（路線格數＋NAV_SAFETY_V23.exposureK × 落在那座塔射程內的格數）最小的一條（相同 ⇒ 先試到的，也就是較近的那座）。
   * 都求不到 ⇒ null（呼叫端照舊走原目標）。決定性、不讀 rng。
   */
  _retreatCrossV23(p, tgt, tight, alive) {
    const order = tight.map((c, i) => ({ i, d: kHypot(p.pos.x - c.x, p.pos.y - c.y) - c.r })).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, NAV_SAFETY_V23.tryDisks);
    let best = null;
    for (const { i } of order) {
      const c = tight[i];
      const path = (this._perfV27 ? findPathV27 : findPath)(p.pos, tgt, HERO_RADIUS, alive, tight.filter((_, j) => j !== i));
      if (!path || !path.length) continue;
      let exposed = 0;
      for (const q of path) if (kHypot(q.x - c.x, q.y - c.y) < c.r) exposed++;
      const cost = path.length + NAV_SAFETY_V23.exposureK * exposed;
      if (!best || cost < best.cost) best = { path, cost };
    }
    return best ? best.path : null;
  }
  /** safeRoute v2：沿「我 → 目標」直線，走到第一個危險圓之外 0.5 就停（已在邊上 ⇒ 原地）。 */
  _stopShortV23(p, tgt, disks) {
    const L = dist(p.pos, tgt) || 1, ux = (tgt.x - p.pos.x) / L, uy = (tgt.y - p.pos.y) / L;
    let s = 0;
    while (s + 1 <= L) {
      const q = { x: p.pos.x + ux * (s + 1), y: p.pos.y + uy * (s + 1) };
      if (disks.some((c) => kHypot(q.x - c.x, q.y - c.y) < c.r + 0.5)) break;
      s += 1;
    }
    return { x: p.pos.x + ux * s, y: p.pos.y + uy * s };
  }
  /** safeRoute v2：避塔（決策層 FALLBACK 或移動層 M1.7）＝取出口＋記下塔邊承諾（TOWER_EDGE_V23.commitSec 秒）。回傳移動目標。 */
  _towerEdgeAvoidV23(p, tw) {
    const exit = this._towerExitV23(p, tw);
    p._edgeV23 = { tw, exit, until: this.t + TOWER_EDGE_V23.commitSec };
    return exit ?? BASE[p.side];
  }
  /**
   * safeRoute v2：塔邊承諾。剛因這座塔避塔的人，承諾期內新任務的目標若又落在這座塔的危險半徑（射程＋towerSafePad）內，
   * 先用同一個塔區判定（_towerZoneV17：有兵線、拆得動的圍攻、驗證過的強殺）看「現在進塔有沒有理由」：
   *  有 ⇒ 解除承諾、照常進塔（合理推塔／越塔不被一律禁止）；沒有 ⇒ 停在出口等，不把同一個危險任務每 tick 重派回去。
   * 判定點＝目標往塔心方向、射程內 0.5 的那一點（目標若本來就在射程內就用目標本身）。
   * 舊式：任務目標落在「射程外、但決策層塔區風險半徑（射程＋2）內」不會被攔 ⇒ 走到出口 → 原任務拉回 → 決策層又避塔（v23 實測重派 212 次／20 場）。
   */
  _towerEdgeHoldV23(p, st, effLane, tgt, alive) {
    const E = p._edgeV23, tw = E.tw, rng = this.towerRange(tw), O = this.routeObs?.[p.side];
    if (this.t >= E.until || tw.hp <= 0) { p._edgeV23 = null; return tgt; }
    if (!tgt || dist(tgt, tw.pos) >= rng + (this.rules.towerSafePad ?? 2.5)) return tgt;
    const d0 = dist(tgt, tw.pos) || 1, k = Math.min(d0, rng - 0.5) / d0;
    const at = { x: tw.pos.x + (tgt.x - tw.pos.x) * k, y: tw.pos.y + (tgt.y - tw.pos.y) * k };
    const zoneObjective = this._siegeTargetV19(p, st) ?? this.frontStructure(p.side, effLane, p.pos);
    const z = this._towerZoneV17(p, alive, zoneObjective, at);
    //  兩層都同意才解除：移動層（M1.7）允許進塔，而且決策層對同一座塔沒有退的理由（否則一進風險半徑決策層就 FALLBACK，又是一次來回）。
    const fbWhy = p._fbV23?.tw === tw && p._fbV23.why;
    if ((!z.inZone || z.allow) && !fbWhy) { p._edgeV23 = null; if (O) O.edgeReleases++; return tgt; }
    if (!E.exit) return tgt;
    //  理由還在 ⇒ 承諾延長（否則承諾一到期，原任務又把人拉回風險半徑，決策層再避塔：約每 4.5 秒一次的慢速來回）。
    E.until = this.t + TOWER_EDGE_V23.commitSec;
    //  safeRoute v3：理由還在時不再一律原地等，依情境重新決策（見 _towerEdgeRedecideV23）。回傳 null ⇒ 照 v2 在出口等。
    if (this._edgeRedecideV23) { const r = this._towerEdgeRedecideV23(p, E, tw, rng, alive, O); if (r) return r; }
    p.intent = "塔邊等待時機"; if (O) O.edgeHolds++;
    return E.exit;
  }
  /**
   * safeRoute v3（v23 塔邊等待小修）：塔邊等待時，決策層對那座塔仍有退的理由 ⇒ 依情境決定「繼續等」「退回己方兵線」或「撤退」。
   * 進塔的出口（兵線抵達、血量回到門檻、塔倒、任務不再指向塔下）全部沿用 v2 的判定，在呼叫本函式之前已處理。
   *  ① 持續受傷或敵方威脅：血量低於回場門檻 ⇒ 撤退（交給既有撤退／退守／回城生命週期）；否則 ⇒ 退回己方兵線（離開被消耗的位置）。
   *  ② 安全、血量不足：估計脫戰回復到門檻的秒數 ≤ recoverEtaSec ⇒ 原地回血等待；否則 ⇒ 低於回場門檻就撤退，不然退回己方兵線。
   *  ③ 安全、血量足夠（理由是沒有兵線、敵方有人守塔）：己方兵線即將抵達 ⇒ 等；否則 ⇒ 退回己方兵線。
   *  ②③ 的等待共用上限 maxWaitSec（後備）。退回兵線後，承諾照常延長，直到 v2 的放行條件成立（兵線到塔下、理由消失）或撤退。
   * 撤退不在這裡直接改 retreating：記下時間，下一 tick 在既有撤退判定之後套用（這一 tick 的移動速度與目標不受影響）。
   * 回傳 null ⇒ 照 v2 在出口等（呼叫端寫 intent 與 edgeHolds）；否則回傳移動目標。
   */
  _towerEdgeRedecideV23(p, E, tw, rng, alive, O) {
    const K = TOWER_EDGE_REDECIDE_V23, hpF = p.hp / p.maxHp;
    const H = (E.h ??= { t0: this.t, peak: hpF, mode: "wait" });
    if (hpF > H.peak) H.peak = hpF;
    const hpNeed = p._fbV23?.hpNeed ?? 0, retAt = p._retAtV23 ?? 0.6;
    let foes = 0, allies = 0;
    for (const q of alive) {
      if (q === p || q.dead || dist(q.pos, p.pos) > K.threatRadius) continue;
      if (q.side === p.side) allies++; else foes++;
    }
    const hurt = H.peak - hpF >= K.hurtDrop && this.t - (p.lastDamagedAt ?? -Infinity) <= K.hurtRecentSec;
    const threat = foes > 0 && foes > allies;
    const retreat = (why) => { p._edgeV23 = null; p._edgeRetreatV23 = this.t; p.intent = "塔邊受壓，撤退"; if (O) O[why]++; return E.exit; };
    const regroup = (why) => { if (H.mode !== "regroup") { H.mode = "regroup"; if (O) O[why]++; } };
    if (hurt || threat) {
      if (hpF < retAt) return retreat(hurt ? "edgeRetreatHurt" : "edgeRetreatThreat");
      regroup(hurt ? "edgeRegroupHurt" : "edgeRegroupThreat");
    } else if (H.mode === "wait") {
      const waited = this.t - H.t0;
      if (hpF < hpNeed) {
        const RG = this.rules.regen, rate = RG ? RG.outOfCombatPctPerSec : 0.02;
        const delay = RG ? Math.max(0, RG.outOfCombatDelaySec - (this.t - (p.lastDamagedAt ?? -Infinity))) : 0;
        if (waited <= K.maxWaitSec && delay + (hpNeed - hpF) / rate <= K.recoverEtaSec) { if (O) O.edgeWaitRecover++; return null; }
        if (hpF < retAt) return retreat("edgeRetreatSlow");
        regroup("edgeRegroupHp");
      } else if (waited <= K.maxWaitSec && this._ownWaveSoonV23(p, tw, rng + K.waveSoonDist)) { if (O) O.edgeWaitWave++; return null; }
      else regroup(waited > K.maxWaitSec ? "edgeRegroupCap" : "edgeRegroupNoWave");
    }
    if (H.mode !== "regroup") return null;
    p.intent = "退回己方兵線";
    return this._edgeRegroupPosV23(p, tw, rng + (this.rules.towerSafePad ?? 2.5)) ?? E.exit;
  }
  /** safeRoute v3：這座塔那一路的己方最前面小兵；沒有 ⇒ null。 */
  _ownLeadMinionV23(p, tw) {
    const arr = this.lanes[tw.lane]?.[p.side === "blue" ? "bm" : "rm"];
    if (!arr || !arr.length) return null;
    return posOnLane(tw.lane, p.side === "blue" ? Math.max(...arr.map((m) => m.t)) : Math.min(...arr.map((m) => m.t)));
  }
  /** safeRoute v3：己方兵線是否即將抵達這座塔（最前面的小兵離塔 ≤ within）。 */
  _ownWaveSoonV23(p, tw, within) {
    const lead = this._ownLeadMinionV23(p, tw);
    return !!lead && dist(lead, tw.pos) <= within;
  }
  /**
   * safeRoute v3：退回己方兵線的位置＝這一路己方最前面的小兵；它已經在危險半徑內（兵線正在進塔）⇒ null（呼叫端改在出口等）。
   * 這一路沒有己方小兵 ⇒ 己方這一路的前線塔（等下一波）；也沒有 ⇒ null。
   */
  _edgeRegroupPosV23(p, tw, danger) {
    const lead = this._ownLeadMinionV23(p, tw);
    if (lead) return dist(lead, tw.pos) < danger ? null : lead;
    const own = this.lanes[tw.lane] ? this.frontTower(p.side === "blue" ? "red" : "blue", tw.lane) : null;
    return own ? { x: own.pos.x, y: own.pos.y } : null;
  }

  /**
   * moba-sim.v32 heroRevive v3（TD-91，Owner 2026-12-10）：復活在「執行」時是否仍然合法。施放清單是用技能階段開始時的狀態建立的；
   * 同一個施放迴圈裡較早執行的技能可能已經把施放者拉走（pull-target、ally-blink）、控制、沉默或嘲諷他（v31 K4R seed 852905：
   * 魂魄 E 把時光拉開 0.9 並暈眩，復活仍在 8.5 > 射程 8 落地）。這裡用與「選目標」完全相同的條件重驗一次：
   *   target：目標仍陣亡且有陣亡時間；window：陣亡到現在 ≤ reviveWindow；range：施放者到陣亡位置 ≤ rule.range；
   *   caster：施放者沒死、沒被控制／沉默（kit 有 cleanse-guard 的例外與選目標時相同）、沒被嘲諷。
   * 回傳不成立的原因（第一個），成立回傳 null。只在 _reviveV32 的 revive-target 分支呼叫；v1／v2 不會走到這裡。
   */
  _reviveCastInvalidV32({ p, foe, rule }) {
    if (!foe?.dead || foe.deathAt == null) return 'target';
    if (!(this.t - foe.deathAt <= rule.reviveWindow)) return 'window';
    if (!(Number.isFinite(rule.range) && dist(p.pos, foe.pos) <= rule.range)) return 'range';
    if (p.dead || ((this.t < (p.heroSkillControlUntil ?? 0) || this.t < (p.heroSkillSilenceUntil ?? 0))
      && !Object.values(this.heroSkills[p.id] ?? {}).some((r) => r.mechanic === 'cleanse-guard')) || this._heroTaunter(p)) return 'caster';
    return null;
  }

  /**
   * moba-sim.v30 heroRevive v2（Owner 2026-12-06）：復活的那一刻，清除「上一個生命週期」被敵方施加、仍在生效的負面狀態。
   * 只在 _reviveV30 的 revive-target 分支呼叫；v1／v20～v27 不會走到這裡。
   *
   * 為什麼在這一刻清就不會誤清「復活後才施加」的效果：這個函式在施放迴圈裡、目標剛被設成活著的同一行執行；
   * 之後（同一 tick 迴圈後面的施放、命中、被動、點燃、塔）才施加的效果都還沒發生，所以此刻目標身上的一切都屬於上一個生命週期。
   * 效果是以「到期時間」記錄、用 this.t < until 判斷 ⇒ 把仍在生效的到期時間設成現在（this.t）＝立刻結束；沒在生效的欄位一個都不碰
   * （不新增欄位）。施放者自己的增益（加速、護盾、增傷、隱身…）不是負面狀態，不動。冷卻不動（不重置）。
   *
   * 清除範圍：
   *   英雄技能：控制（暈眩／擊飛／拉…，含種類）、嘲諷（含來源）、定身、沉默（含來源）、緩速、標記增傷（含來源）；
   *   紅 Buff 緩速、召喚師技能點燃（持續傷害＋擊殺歸屬 igniteBy）與減療；
   *   裝備執行期的重傷與命中緩速（回到初始形狀 { cut: 0, until: 0 }／{ k: 0, until: 0 }）；
   *   被動持續傷害（_passiveDots 中以他為目標的項目）；
   *   排程中以他為目標、仍在跳傷的 root-dot（上一個生命週期被施加的持續傷害）。
   *   不清：飛行中的投射物／分段打擊（projectile、split-projectile、multi-strike）在命中時才施加效果 ⇒ 若在復活後命中，屬於「復活後施加」；
   *   位置型的區域效果（area-dot、牆、延遲爆炸…）不屬於某個英雄，復活後仍站在裡面就會被打 ⇒ 同樣屬於「復活後」。
   * 回傳清除的項目清單（給量測與檢查用；不寫進引擎狀態）。
   */
  _clearPreviousLifeV30(foe) {
    const t = this.t, cleared = [];
    //  extra：連帶歸位的欄位 [鍵, 中性值]。標記增傷倍率要歸零：之後再被標記時有一處（area-mark 的命中）用 Math.max 累加、不看舊標記是否仍在生效，
    //  殘留的舊倍率會被帶進復活後的新標記。緩速倍率歸 1（與小兵重生時相同）。
    const end = (k, extra = []) => {
      if (foe[k] != null && t < foe[k]) { foe[k] = t; for (const [x, v] of extra) if (foe[x] != null) foe[x] = v; cleared.push(k); }
    };
    end('heroSkillControlUntil', [['heroSkillControlKind', null]]);
    end('heroSkillTauntUntil', [['heroSkillTauntSourceId', null]]);
    end('heroSkillRootUntil');
    end('heroSkillSilenceUntil', [['heroSkillSilenceSourceId', null]]);
    end('heroSkillSlowUntil', [['heroSkillSlowFactor', 1]]);
    end('heroSkillMarkUntil', [['heroSkillMarkSourceId', null], ['heroSkillMarkAmp', 0]]);
    end('redSlowUntil');
    end('igniteUntil', [['igniteBy', null]]);
    end('healCutUntil');
    const s = this.itemsOn ? this.items?.stateOf(foe.id) : null;
    if (s?.grievous && t < s.grievous.until) { s.grievous = { cut: 0, until: 0 }; cleared.push('itemGrievous'); }
    if (s?.slow && t < s.slow.until) { s.slow = { k: 0, until: 0 }; cleared.push('itemSlow'); }
    if (this._passiveDots?.some((d) => d.target === foe)) {
      this._passiveDots = this._passiveDots.filter((d) => d.target !== foe); cleared.push('passiveDot');
    }
    const aimed = (e) => e.kind === 'root-dot' && e.target === foe;
    if (this.heroSkillPending?.some(aimed)) {
      for (const e of this.heroSkillPending) if (aimed(e)) cleared.push(`pending:${e.kind}`);
      this.heroSkillPending = this.heroSkillPending.filter((e) => !aimed(e));
    }
    return cleared;
  }

  _applyHeroSkillControl(target, kind, duration) {
    if (!target || this._heroSkillControlImmune(target)) return false;
    target.heroSkillControlUntil = Math.max(target.heroSkillControlUntil ?? 0, this.t + duration);
    target.heroSkillControlKind = kind;
    return true;
  }

  /**
   * moba-sim.v36 skillGuard "v2"（TD-120）：這一刻還在期限內、最強的那個減傷（同強度取較晚到期的）；沒有 ⇒ null。
   * 每個減傷各自記期限（p.heroSkillGuards）⇒ 過期的不會被之後的減傷重新啟用，弱的也不會蓋掉或延長強的。其他規則集沒有這份清單 ⇒ 恆為 null。
   */
  _activeGuardV36(p) {
    let best = null;
    if (this.heroSkillsOn) for (const g of p.heroSkillGuards ?? []) if (this.t < g.until && (!best || g.reduction > best.reduction || (g.reduction === best.reduction && g.until > best.until))) best = g;
    return best;
  }

  /** Is a damage reduction still running on p? The one question the hero mechanics layer asks, whichever way this ruleset keeps its guards (moba-sim.v36: a list; before: two fields). */
  _heroGuarded(p) {
    return this._coreV36?.skillGuard ? this._activeGuardV36(p) !== null : this.t < p.heroSkillGuardUntil;
  }

  _applyHeroSkillGuard(target, duration, reduction) {
    if (!target) return;
    if (this._coreV36?.skillGuard) {
      target.heroSkillGuards = [...(target.heroSkillGuards ?? []).filter((g) => this.t < g.until), { reduction, until: this.t + duration }];
      return;
    }
    target.heroSkillGuardReduction = Math.max(target.heroSkillGuardReduction ?? 0, reduction);
    target.heroSkillGuardUntil = Math.max(target.heroSkillGuardUntil ?? 0, this.t + duration);
  }

  /** Collect from frozen post-combat positions, then apply each effect once. */
  /**
   * feature/moba-spectacle-vision：英雄正在打的中立目標（野怪成員／龍／巴龍），作為技能的退路目標。
   * 「正在打」沿用既有的傷害條件：營地 ⇒ 打野位、最近存活成員 ≤ 3.5；龍／巴龍 ⇒ 距離 < 9。
   * 並且必須在該技能的施法距離內。塔不在此列（多數技能不打建築，塔只吃普攻）。
   */
  _objectiveSkillTarget(p, rule) {
    const neutral = this._neutralSkillTarget(p, rule);
    if (neutral || !this.rules.laneSkillV1 || !this.heroSkillsOn) return neutral;
    return this._laneSkillTarget(p, rule);
  }
  /**
   * feature/moba-lane-jungle-balance（laneSkillV1，skill-on only）：射程內沒有敵方英雄、也沒有中立目標時，
   * 傷害技能可以清兵。規則（見 docs 05 本節）：
   *   · 只允許 LANE_SKILL_SINGLE／LANE_SKILL_AREA；大招不用在兵上
   *   · 對線期（< laneWaveHoldUntil）可用；之後只在自己推進（FARM_CLEAR_STATES）時用 ⇒ 沿用既有兵線限制
   *   · 單體：只挑「這一下收得掉」的兵（不浪費技能）
   *   · 範圍：目標兵周圍 ≥ 2 隻才放；對兵 laneSkillAreaK（0.5）傷害、最多 laneSkillAreaMax（3）隻
   * 決定性：同距離以 id 排序，不擲骰。
   */
  _laneSkillTarget(p, rule) {
    const R = this.rules;
    const single = LANE_SKILL_SINGLE.has(rule.mechanic), area = LANE_SKILL_AREA.has(rule.mechanic);
    if (!single && !area) return null;
    if (String(rule.skillId ?? "").endsWith(":R")) return null;
    if (!(((rule.damage ?? 0) > 0) || ((rule.powerRatio ?? 0) > 0))) return null;
    if (!(this.t < (R.laneWaveHoldUntil ?? Infinity)) && !FARM_CLEAR_STATES.has(p.state)) return null;
    const range = Number(rule.range) || 0;
    const amount = ((rule.damage ?? 0) + p.power * (rule.powerRatio ?? 0)) * this._heroSkillPowerFactor(p);
    const radius = Number(rule.radius ?? rule.splitRadius ?? rule.width ?? 0) || 2.5;
    const key = p.side === "blue" ? "rm" : "bm";
    let best = null, bestScore = Infinity;
    for (const ln of ["top", "mid", "bot"]) {
      const list = this.lanes[ln][key].filter((m) => m.hp > 0);
      for (const m of list) {
        const pos = this._minionPos(ln, m);
        const d = dist(p.pos, pos);
        if (d > range) continue;
        let score;
        if (single) {
          if (m.hp > amount) continue;                                    // 收不掉 ⇒ 不浪費
          score = d;
        } else {
          const around = list.filter((q) => dist(this._minionPos(ln, q), pos) <= radius).length;
          if (around < 2) continue;                                       // 範圍技能至少 2 隻
          score = -around * 100 + d;
        }
        if (score < bestScore || (score === bestScore && String(m.id) < String(best?.m.id))) { bestScore = score; best = { ln, m, pos }; }
      }
    }
    if (!best) return null;
    return { objectiveId: "lane:" + best.ln, memberId: best.m.id, pos: { ...best.pos },
      lane: { ln: best.ln, area, radius, amount: amount * (area ? (R.laneSkillAreaK ?? 0.5) : 1), max: area ? (R.laneSkillAreaMax ?? 3) : 1 } };
  }
  _neutralSkillTarget(p, rule) {
    const N = this.neutrals;
    if (!N || !OBJ_SKILL_MECHANICS.has(rule.mechanic)) return null;
    if (!(((rule.damage ?? 0) > 0) || ((rule.powerRatio ?? 0) > 0))) return null;
    const range = Number(rule.range) || 0;
    let best = null, bestD = Infinity, bestId = "";
    const consider = (objectiveId, memberId, pos, d) => {
      const id = memberId ?? objectiveId;
      if (d < bestD || (d === bestD && id < bestId)) { best = { objectiveId, memberId, pos: { ...pos } }; bestD = d; bestId = id; }
    };
    for (const key of ["dragon", "baron"]) {
      const o = N[key];
      if (!o?.alive || o.hp <= 0) continue;
      const d = dist(p.pos, o.pos);
      if (d < 9 && d <= range) consider(o.id, null, o.pos, d);
    }
    if (p.role === "jungle") for (const c of N.camps ?? []) {
      if (!c.alive || !c.members) continue;
      for (const m of c.members) {
        if (!m.alive || m.hp <= 0) continue;
        const d = dist(p.pos, m.pos);
        if (d <= 3.5 && d <= Math.max(range, 3.5)) consider(c.id, m.id, m.pos, d);
      }
    }
    return best;
  }

  // Hero-targeted area/path skills use the same authoritative impact geometry
  // for heroes and non-heroes. Jobs reuse existing lane/camp damage paths.
  _queueNonHeroAreaImpact(entry) {
    const R = this.rules;
    if (!this.heroSkillsOn || !R.nonHeroSkillV1 || entry.p.dead) return;
    if (!["delayed-area", "area-dot", "area-root", "area-control", "area-silence", "area-mark",
      "line", "piercing-line", "cone-strike", "split-projectile"].includes(entry.kind)) return;
    const { p, rule } = entry;
    const from = entry.from ?? p.pos;
    const target = entry.target ?? entry.end;
    const path = entry.kind === "line" || entry.kind === "piercing-line";
    const cone = entry.kind === "cone-strike";
    const radius = entry.kind === "split-projectile" ? rule.splitRadius : rule.radius;
    const geometryDistance = (point) => {
      if (path) {
        const dx = target.x - from.x, dy = target.y - from.y;
        const length = kHypot(dx, dy) || 1;
        const along = ((point.x - from.x) * dx + (point.y - from.y) * dy) / length;
        const lateral = Math.abs((point.x - from.x) * dy - (point.y - from.y) * dx) / length;
        return along >= 0 && along <= length && lateral <= (rule.width ?? 0) ? along : Infinity;
      }
      if (cone) {
        const dx = target.x - from.x, dy = target.y - from.y;
        const rx = point.x - from.x, ry = point.y - from.y;
        const length = kHypot(dx, dy) || 1, distance = kHypot(rx, ry);
        const dot = (rx * dx + ry * dy) / (Math.max(distance, 1e-6) * length);
        return distance <= rule.range && dot >= this._cos(rule.halfAngle) ? distance : Infinity;
      }
      const d = dist(point, target);
      return d <= (radius ?? 0) ? d : Infinity;
    };
    const amount = ((rule.damage ?? 0) + p.power * (rule.powerRatio ?? 0))
      * this._heroSkillPowerFactor(p) * (R.laneSkillAreaK ?? 0.5)
      * (entry.kind === "split-projectile" ? 0.72 : 1);
    const key = p.side === "blue" ? "rm" : "bm";
    const minions = ["top", "mid", "bot"].flatMap((ln) => this.lanes[ln][key]
      .filter((m) => m.hp > 0 && Number.isFinite(geometryDistance(this._minionPos(ln, m))))
      .map((m) => ({ ln, m, d: geometryDistance(this._minionPos(ln, m)) })));
    minions.sort((a, b) => a.d - b.d || String(a.m.id).localeCompare(String(b.m.id)));
    for (const { ln, m } of minions.slice(0, R.laneSkillAreaMax ?? 3)) {
      this._laneSkillHits.push({ p, ln, memberId: m.id, area: false, amount,
        rule, splash: true, slot: String(rule.skillId ?? "").split(":").at(-1), at: this.t });
    }
    const neutralAmount = ((rule.damage ?? 0) + p.power * (rule.powerRatio ?? 0))
      * this._heroSkillPowerFactor(p) * (R.objSkillDmgK ?? 1)
      * (entry.kind === "split-projectile" ? 0.72 : 1);
    for (const o of this.neutrals?.list ?? []) {
      if (!o.alive) continue;
      if (o.members) {
        for (const m of o.members) {
          if (!m.alive || m.hp <= 0 || !Number.isFinite(geometryDistance(m.pos))) continue;
          this._objSkillHits.push({ p, objectiveId: o.id, memberId: m.id,
            amount: neutralAmount, rule, slot: String(rule.skillId ?? "").split(":").at(-1), at: this.t });
        }
      } else if (Number.isFinite(geometryDistance(o.pos))) {
        this._objSkillHits.push({ p, objectiveId: o.id, memberId: null,
          amount: neutralAmount, rule, slot: String(rule.skillId ?? "").split(":").at(-1), at: this.t });
      }
    }
  }

  configureHeroMechanics({mode, roster, version = HERO_EVOLUTION_CORE, policy, playerSlots}) {
    if (mode !== 'evo.v1' || this._heroMechanics) throw new Error('Invalid hero mechanics layer');
    this._heroMechanics = createEvolution(this, roster, version, policy, playerSlots, dist);
  }

  /** Hero mechanics never walk a hero deeper into an enemy tower. The layer asks before it announces a goal, `_navMove` before it follows one. */
  _mechanicGoalRefused(p, goal) {
    return Object.values(this.towers).some((tw) => tw.hp > 0 && tw.side !== p.side
      && dist(goal, tw.pos) <= this.towerRange(tw) && dist(goal, tw.pos) <= dist(p.pos, tw.pos));
  }

  _applyItemHit(source, target, hit, rule, raw) {
    const before = target.hp;
    this.items.applyDamage(target, hit, this.t);
    const loss = Math.max(0, Math.max(0, before) - Math.max(0, target.hp));
    const shieldLoss = hit.total - (before - target.hp);
    const absorbed = shieldLoss > 1e-9 ? shieldLoss : 0;
    this._heroMechanics.onDamage(source, target, hit, rule, loss, absorbed, raw);
  }

  _recordMechanicDamage(kind, id, target, before, raw, absorbed = 0) {
    if (!this._heroMechanics) return;
    const loss = Math.max(0, Math.max(0, before) - Math.max(0, target.hp));
    this._heroMechanics.recordDamage({ t: this.t, kind, id, target: target.id, raw, loss, absorbed });
  }

  _heroSkillStep() {
    if (!this.heroSkillsOn) return;
    if (this._laneSkillHits.length) this._applyLaneSkillHits();
    const evo = this._heroMechanics;
    const casts = [];
    const due = this.heroSkillPending.filter((entry) => entry.at <= this.t);
    this.heroSkillPending = this.heroSkillPending.filter((entry) => entry.at > this.t);
    const hits = [];
    const knock = new Map();
    const segmentDistance = (point, a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return dist(point, { x: a.x + dx * t, y: a.y + dy * t });
    };
    const hit = (source, target, damage, rule) => {
      hits.push({ source, target, damage: damage * this._heroSkillPowerFactor(source)
        * this._heroSkillDamageFactor(target) * (this.heroPassivesOn ? this._heroPassiveDamageK(source, target) : 1), rule });
      target.hitBy.set(source.id, this.t);
      if (this.heroPassivesOn) {
        const slot = String(rule.skillId ?? '').split(':')[1] ?? null;
        this._passiveEvent('skill-hit', source, target, { slot });
        this._passiveEvent('hit-by-skill', target, source);
      }
      //  TD-CS1（moba-sim.v16，splitProjectileSlowV16）：split-projectile 的規則同樣宣告 slowFactor／slowDuration，
      //  舊碼只認 projectile ⇒ 宣告的減速從未套用。主目標與濺射目標同一條規則，都會被減速。
      if (rule.mechanic === 'projectile' || (rule.mechanic === 'split-projectile' && this.rules.splitProjectileSlowV16)) {
        target.heroSkillSlowFactor = this.t < (target.heroSkillSlowUntil ?? 0)
          ? Math.min(target.heroSkillSlowFactor, rule.slowFactor) : rule.slowFactor;
        target.heroSkillSlowUntil = Math.max(target.heroSkillSlowUntil ?? 0, this.t + rule.slowDuration);
      }
    };
    for (const entry of due) {
      const { p, rule, target, foeId } = entry;
      this._queueNonHeroAreaImpact(entry);
      if (entry.kind === 'projectile') {
        const foe = this.players.find((q) => q.id === foeId);
        if (foe && !foe.dead && dist(foe.pos, target) <= rule.hitRadius) hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
      } else if (entry.kind === 'split-projectile') {
        const primary = this.players.find((q) => q.id === foeId);
        if (primary && !primary.dead && dist(primary.pos, target) <= rule.hitRadius) {
          hit(p, primary, rule.damage + p.power * rule.powerRatio, rule);
          const satellites = this.players.filter((q) => !q.dead && q.side !== p.side && q !== primary
            && dist(q.pos, primary.pos) <= rule.splitRadius)
            .sort((a, b) => dist(a.pos, primary.pos) - dist(b.pos, primary.pos) || a.id.localeCompare(b.id))
            .slice(0, rule.splitCount);
          satellites.forEach((q, index) => hit(p, q,
            (rule.damage + p.power * rule.powerRatio) * (0.72 - index * 0.08), rule));
        }
      } else if (entry.kind === 'piercing-line') {
        const dx = entry.end.x - entry.from.x, dy = entry.end.y - entry.from.y;
        const length = kHypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
        const occupants = this.players.filter((q) => !q.dead && q.side !== p.side).map((q) => {
          const rx = q.pos.x - entry.from.x, ry = q.pos.y - entry.from.y;
          return { q, along: rx * ux + ry * uy, lateral: Math.abs(rx * uy - ry * ux) };
        }).filter(({ along, lateral }) => along >= 0 && along <= length && lateral <= rule.width)
          .sort((a, b) => a.along - b.along || a.q.id.localeCompare(b.q.id));
        occupants.forEach(({ q }, index) => hit(p, q,
          (rule.damage + p.power * rule.powerRatio) * this._powInt(rule.falloff, index), rule));
      } else if (entry.kind === 'delayed-area') {
        for (const foe of this.players) {
          if (!foe.dead && foe.side !== p.side && dist(foe.pos, target) <= rule.radius) {
            hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
          }
        }
      } else if (entry.kind === 'area-dot') {
        for (const foe of this.players) {
          if (!foe.dead && foe.side !== p.side && dist(foe.pos, target) <= rule.radius) {
            hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
            if (rule.controlDuration > 0) this._applyHeroSkillControl(foe, 'knockup', rule.controlDuration);
          }
        }
        if (entry.at + rule.tickInterval <= entry.until + 1e-9) {
          this.heroSkillPending.push({ ...entry, at: entry.at + rule.tickInterval });
        }
      } else if (entry.kind === 'barrier-line') {
        const end = entry.end;
        for (const foe of this.players) {
          if (!foe.dead && foe.side !== p.side && segmentDistance(foe.pos, entry.from, end) <= rule.wallWidth) {
            hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
            foe.heroSkillSlowFactor = this.t < (foe.heroSkillSlowUntil ?? 0)
              ? Math.min(foe.heroSkillSlowFactor, rule.slowFactor) : rule.slowFactor;
            foe.heroSkillSlowUntil = Math.max(foe.heroSkillSlowUntil ?? 0, this.t + rule.slowDuration);
          }
        }
        if (entry.at + rule.tickInterval <= entry.until + 1e-9) {
          this.heroSkillPending.push({ ...entry, at: entry.at + rule.tickInterval });
        }
        } else if (entry.kind === 'area-root') {
          for (const foe of this.players) {
            if (!foe.dead && foe.side !== p.side && dist(foe.pos, target) <= rule.radius) {
              hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
              if (!this._heroSkillControlImmune(foe)) {
                foe.heroSkillRootUntil = Math.max(foe.heroSkillRootUntil ?? 0, this.t + rule.rootDuration);
              }
            }
          }
        } else if (entry.kind === 'area-control') {
          for (const foe of this.players) {
            if (!foe.dead && foe.side !== p.side && dist(foe.pos, target) <= rule.radius) {
              hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
              this._applyHeroSkillControl(foe, rule.control, rule.controlDuration);
            }
          }
        } else if (entry.kind === 'area-silence') {
          for (const foe of this.players) {
            if (!foe.dead && foe.side !== p.side && dist(foe.pos, target) <= rule.radius) {
              hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
              if (!this._heroSkillControlImmune(foe)) {
                foe.heroSkillSilenceUntil = Math.max(foe.heroSkillSilenceUntil ?? 0, this.t + rule.silenceDuration);
                foe.heroSkillSilenceSourceId = p.id;
              }
            }
          }
        } else if (entry.kind === 'area-mark') {
          for (const foe of this.players) {
            if (!foe.dead && foe.side !== p.side && dist(foe.pos, target) <= rule.radius) {
              foe.heroSkillMarkUntil = Math.max(foe.heroSkillMarkUntil ?? 0, this.t + rule.markDuration);
              foe.heroSkillMarkSourceId = p.id;
              foe.heroSkillMarkAmp = Math.max(foe.heroSkillMarkAmp ?? 0, rule.damageAmp);
              foe.heroSkillSlowFactor = this.t < (foe.heroSkillSlowUntil ?? 0)
                ? Math.min(foe.heroSkillSlowFactor, rule.slowFactor) : rule.slowFactor;
              foe.heroSkillSlowUntil = Math.max(foe.heroSkillSlowUntil ?? 0, this.t + rule.markDuration);
            }
          }
        } else if (entry.kind === 'multi-strike') {
          const foe = this.players.find((q) => q.id === entry.foeId);
          if (foe && !foe.dead && foe.hp > 0) {
            const finalMultiplier = entry.hitIndex + 1 === rule.hitCount ? (rule.finalMultiplier ?? 1) : 1;
            hit(p, foe, (rule.damage + p.power * rule.powerRatio)
              * this._powInt(rule.falloff, entry.hitIndex) * finalMultiplier, rule);
            if (entry.hitIndex + 1 < rule.hitCount) {
              this.heroSkillPending.push({ ...entry, hitIndex: entry.hitIndex + 1,
                at: entry.at + rule.interval });
            }
          }
      } else if (entry.kind === 'root-dot') {
        if (!entry.target.dead && entry.target.hp > 0 && this.t <= entry.until + 1e-9) {
          hit(p, entry.target, rule.damage + p.power * rule.powerRatio, rule);
          if (entry.at + rule.tickInterval <= entry.until + 1e-9) {
            this.heroSkillPending.push({ ...entry, at: entry.at + rule.tickInterval });
          }
        }
      } else if (entry.kind === 'dash-wall') {
        if (this.t <= entry.until + 1e-9) {
          for (const foe of this.players) {
            if (!foe.dead && foe.side !== p.side
              && segmentDistance(foe.pos, entry.from, entry.end) <= rule.wallWidth) {
              hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
            }
          }
          if (entry.at + rule.tickInterval <= entry.until + 1e-9) {
            this.heroSkillPending.push({ ...entry, at: entry.at + rule.tickInterval });
          }
        }
      } else if (entry.kind === 'shield-burst' && !p.dead) {
        for (const foe of this.players) {
          if (!foe.dead && foe.side !== p.side && dist(foe.pos, p.pos) <= rule.burstRadius) {
            hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
          }
        }
        this.pushFx({ type: 'ult', pos: { ...p.pos }, target: { ...p.pos }, sourceId: p.id,
          ability: 'hero:W', skillId: rule.skillId, feedback: 'skill', life: 1.6 });
      }
    }
    evo?.beforeSkills();
    for (const p of this.players) {
      if (p.dead || ((this.t < (p.heroSkillControlUntil ?? 0)
        || this.t < (p.heroSkillSilenceUntil ?? 0)) && !Object.values(this.heroSkills[p.id] ?? {})
          .some((rule) => rule.mechanic === 'cleanse-guard')) || this._heroTaunter(p)) continue;
      //  moba-sim.v35 CombatDecision.v1：只在該側開啟時才有 CD／cdx；關閉 ⇒ 下面每一個分支都走原式（逐字不變）。
      const CD = this._combatDecisionV1?.sides[p.side] ? this._combatDecisionV1 : null;
      let cdx = null;
      const kit = this.heroSkills[p.id] ?? {};
      const view = Object.entries(evo ? evo.kitView(p, kit) : kit);
      const hints = evo ? new Map(view.map(([slot, rule]) => [slot, evo.hint(p, slot, rule)])) : null;
      if (hints) view.sort(([a], [b]) => Number(hints.get(b)?.use === true) - Number(hints.get(a)?.use === true));
      for (const [slot, rule] of view) {
        const hint = hints?.get(slot);
        if (hint?.use === false) continue;
        if (this.t < (p.heroSkillReadyAt[slot] ?? 0)) continue;
        //  HeroSkillLevel.v2（v19）：未解鎖（rank 0）的技能不能放——Lv1 只有一招、R 要 Lv6。
        if (this.heroSkillLevelSystem && (p.heroSkillLevels?.[slot] ?? 1) < 1) continue;
        if (['dash-strike', 'dash-control-strike', 'dash-knockup-strike', 'dash-blast', 'dash-wall', 'blink-strike']
          .includes(rule.mechanic) && this.t < (p.heroSkillRootUntil ?? 0)) continue;
        if (CD) {
          cdx ??= this._cdCtxV35(p);
          //  增益時機（Q／W／E；R 照 v19 ultHold）：false ⇒ 這個 tick 不放（不進冷卻）。
          if (slot !== 'R' && !CD.ablate?.buff && hint?.use !== true && cdBuffWindowV35(p, rule, cdx) === false) { CD.stats[p.side].buffHeld++; continue; }
          //  保護／強化隊友：威脅評估選人；沒有人需要 ⇒ 保留。候選範圍與原式相同（targeted-ally-shield 含自己，其餘不含）。
          const selfOk = rule.mechanic === 'targeted-ally-shield';
          const allyCands = [];
          for (const q of this.players) {
            if (q.dead || q.side !== p.side || (!selfOk && q === p)) continue;
            const d = dist(p.pos, q.pos);
            if (d <= rule.range) allyCands.push({ q, d });
          }
          const pa = CD.ablate?.ally ? undefined : cdPickAllyV35(p, rule, allyCands, cdx);
          if (pa === null) { CD.stats[p.side].allyHeld++; continue; }
          if (pa) {
            CD.stats[p.side].allyChosen++;
            casts.push({ p, foe: pa.ally, rule, slot, from: { ...p.pos }, target: { ...pa.ally.pos }, ux: 0, uy: 0, nearest: pa.d });
            continue;
          }
        }
        if (rule.mechanic === 'team-shield') {
          casts.push({ p, foe: p, rule, slot, from: { ...p.pos }, target: { ...p.pos },
            ux: 0, uy: 0, nearest: 0 });
          continue;
        }
        if (rule.mechanic === 'self-shield') {
          casts.push({ p, foe: p, rule, slot, from: { ...p.pos }, target: { ...p.pos },
            ux: 0, uy: 0, nearest: 0 });
          continue;
        }
        if (rule.mechanic === 'empowered-strike') {
          casts.push({ p, foe: p, rule, slot, from: { ...p.pos }, target: { ...p.pos },
            ux: 0, uy: 0, nearest: 0 });
          continue;
        }
        if (rule.mechanic === 'team-haste') {
          casts.push({ p, foe: p, rule, slot, from: { ...p.pos }, target: { ...p.pos },
            ux: 0, uy: 0, nearest: 0 });
          continue;
        }
        if (rule.mechanic === 'team-buff' || rule.mechanic === 'team-guard' || rule.mechanic === 'self-guard') {
          casts.push({ p, foe: p, rule, slot, from: { ...p.pos }, target: { ...p.pos },
            ux: 0, uy: 0, nearest: 0 });
          continue;
        }
        if (rule.mechanic === 'self-buff' || rule.mechanic === 'stealth') {
          casts.push({ p, foe: p, rule, slot, from: { ...p.pos }, target: { ...p.pos },
            ux: 0, uy: 0, nearest: 0 });
          continue;
        }
        if (rule.mechanic === 'cleanse-guard') {
          let ally = p;
          if (rule.targetMode === 'ally') {
            ally = this.players.filter((q) => !q.dead && q.side === p.side)
              .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.id.localeCompare(b.id))[0] ?? p;
            if (dist(p.pos, ally.pos) > rule.range) ally = null;
          }
          if (ally) casts.push({ p, foe: ally, rule, slot, from: { ...p.pos }, target: { ...ally.pos },
            ux: 0, uy: 0, nearest: dist(p.pos, ally.pos) });
          continue;
        }
        if (rule.mechanic === 'revive-target') {
          let ally = this.players.filter((q) => q.dead && q.side === p.side && q.deathAt != null
            && this.t - q.deathAt <= rule.reviveWindow)
            .sort((a, b) => b.deathAt - a.deathAt || a.id.localeCompare(b.id))[0];
          //  v29 heroRevive v1：施放距離＝rule.range（施放者到陣亡位置）；缺 range ⇒ 設定錯誤，不施放。
          if (ally && this._reviveV29 && !(Number.isFinite(rule.range) && dist(p.pos, ally.pos) <= rule.range)) ally = null;
          if (ally) casts.push({ p, foe: ally, rule, slot, from: { ...p.pos }, target: { ...ally.pos },
            ux: 0, uy: 0, nearest: dist(p.pos, ally.pos) });
          continue;
        }
        if (rule.mechanic === 'targeted-ally-guard' || rule.mechanic === 'targeted-empower'
          || rule.mechanic === 'targeted-cdr') {
          const ally = this.players.filter((q) => !q.dead && q.side === p.side && q !== p
            && dist(p.pos, q.pos) <= rule.range)
            .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.id.localeCompare(b.id))[0];
          if (ally) casts.push({ p, foe: ally, rule, slot, from: { ...p.pos }, target: { ...ally.pos },
            ux: 0, uy: 0, nearest: dist(p.pos, ally.pos) });
          continue;
        }
        if (rule.mechanic === 'target-heal') {
          let ally = null, lowest = 1, nearestAlly = Infinity;
          for (const q of this.players) {
            if (q.dead || q.side !== p.side) continue;
            const d = dist(p.pos, q.pos), hpR = q.hp / q.maxHp;
            if (d > rule.range || hpR >= 1) continue;
            if (hpR < lowest || (hpR === lowest && (d < nearestAlly || (d === nearestAlly && q.id < (ally?.id ?? 'z'))))) {
              ally = q; lowest = hpR; nearestAlly = d;
            }
          }
          if (ally) casts.push({ p, foe: ally, rule, slot, from: { ...p.pos }, target: { ...ally.pos },
            ux: 0, uy: 0, nearest: nearestAlly });
          continue;
        }
        if (rule.mechanic === 'area-heal') {
          const wounded = this.players.some((q) => !q.dead && q.side === p.side
            && q.hp < q.maxHp && dist(p.pos, q.pos) <= rule.radius);
          if (wounded) casts.push({ p, foe: p, rule, slot, from: { ...p.pos }, target: { ...p.pos },
            ux: 0, uy: 0, nearest: 0 });
          continue;
        }
        if (rule.mechanic === 'ally-blink') {
          let ally = null, nearestAlly = rule.range;
          for (const q of this.players) {
            if (q.dead || q.side !== p.side || q === p || (hint?.targetId && q.id !== hint.targetId)) continue;
            const d = dist(p.pos, q.pos);
            if (d < nearestAlly || (d === nearestAlly && q.id < (ally?.id ?? 'z'))) {
              ally = q; nearestAlly = d;
            }
          }
          if (ally) {
            const from = { ...p.pos }, target = { ...ally.pos };
            const dx = target.x - from.x, dy = target.y - from.y;
            const ux = dx / (nearestAlly || 1), uy = dy / (nearestAlly || 1);
            casts.push({ p, foe: ally, rule, slot, from, target, ux, uy, nearest: nearestAlly, ...(hint?.to ? { mechanicLanding: hint.to } : {}) });
          }
          continue;
        }
        if (rule.mechanic === 'targeted-ally-shield') {
          let ally = null, lowest = Infinity, nearestAlly = Infinity;
          for (const q of this.players) {
            if (q.dead || q.side !== p.side) continue;
            const d = dist(p.pos, q.pos), hpR = q.hp / q.maxHp;
            if (d > rule.range || hpR > lowest || (hpR === lowest && d >= nearestAlly)) continue;
            ally = q; lowest = hpR; nearestAlly = d;
          }
          if (ally) casts.push({ p, foe: ally, rule, slot, from: { ...p.pos }, target: { ...ally.pos },
            ux: 0, uy: 0, nearest: nearestAlly });
          continue;
        }
        if (rule.mechanic === 'targeted-ally-haste') {
          let ally = null, lowest = Infinity, nearestAlly = Infinity;
          for (const q of this.players) {
            if (q.dead || q.side !== p.side || q === p) continue;
            const d = dist(p.pos, q.pos), hpR = q.hp / q.maxHp;
            if (d > rule.range || hpR > lowest || (hpR === lowest && (d > nearestAlly
              || (d === nearestAlly && q.id > (ally?.id ?? 'z'))))) continue;
            ally = q; lowest = hpR; nearestAlly = d;
          }
          if (ally) casts.push({ p, foe: ally, rule, slot, from: { ...p.pos }, target: { ...ally.pos },
            ux: 0, uy: 0, nearest: nearestAlly });
          continue;
        }
          if (rule.mechanic === 'ally-shield') {
          let ally = null, lowest = rule.triggerHpRatio, nearestAlly = Infinity;
          for (const q of this.players) {
            if (q.dead || q.side !== p.side) continue;
            const d = dist(p.pos, q.pos), hpR = q.hp / q.maxHp;
            if (d > rule.range || hpR >= rule.triggerHpRatio) continue;
            if (hpR < lowest || (hpR === lowest && (d < nearestAlly || (d === nearestAlly && q.id < (ally?.id ?? 'z'))))) {
              ally = q; lowest = hpR; nearestAlly = d;
            }
          }
          if (ally) {
            const from = { ...p.pos }, target = { ...ally.pos };
            casts.push({ p, foe: ally, rule, slot, from, target, nearest: nearestAlly });
          }
            continue;
          }
          if (rule.mechanic === 'area-taunt') {
            let foe = null, nearest = rule.range;
            if (CD && !CD.ablate?.target) {
              //  v35 目標選擇＋控制銜接（候選集合與原式相同：射程內、不排除隱身）。
              const cands = [];
              for (const q of this.players) { if (q.dead || q.side === p.side) continue; const d = dist(p.pos, q.pos); if (d < rule.range) cands.push({ q, d }); }
              const pick = cdPickEnemyTargetV35(p, rule, cands, cdx);
              if (pick.foe) { foe = pick.foe; nearest = pick.d; this._cdNoteTargetV35(CD, p, cands, pick, cdx); }
            } else
            for (const q of this.players) {
              if (q.dead || q.side === p.side) continue;
              const d = dist(p.pos, q.pos);
              if (d < nearest || (d === nearest && q.id < (foe?.id ?? 'z'))) {
                nearest = d; foe = q;
              }
            }
            if (foe) casts.push({ p, foe, rule, slot, from: { ...p.pos }, target: { ...foe.pos },
              ux: 0, uy: 0, nearest });
            continue;
          }
          let foe = null, nearest = rule.range;
        if (CD && !CD.ablate?.target) {
          //  v35 目標選擇＋控制銜接（候選集合與原式相同：射程內、排除隱身）。永不保留施放。
          const cands = [];
          for (const q of this.players) {
            if (q.dead || q.side === p.side || this._heroSkillStealthed(q)) continue;
            const d = dist(p.pos, q.pos);
            if (d < rule.range) cands.push({ q, d });
          }
          const pick = cdPickEnemyTargetV35(p, rule, cands, cdx);
          if (pick.foe) { foe = pick.foe; nearest = pick.d; this._cdNoteTargetV35(CD, p, cands, pick, cdx); }
        } else
        for (const q of this.players) {
          if (q.dead || q.side === p.side || this._heroSkillStealthed(q)) continue;
          const d = dist(p.pos, q.pos);
          if (d < nearest || (d === nearest && q.id < (foe?.id ?? 'z'))) {
            nearest = d; foe = q;
          }
        }
        if (!foe && this.rules.objSkillV1) {
          //  feature/moba-spectacle-vision：射程內沒有敵方英雄、但正在打野怪／龍／巴龍 ⇒ 對它施放傷害技能。
          const obj = this._objectiveSkillTarget(p, rule);
          if (obj) {
            const from = { ...p.pos }, target = { ...obj.pos };
            casts.push({ p, foe: null, objective: obj, rule, slot, from, target, ux: 0, uy: 0, nearest: dist(from, target) });
          }
          continue;
        }
        if (!foe || (rule.mechanic === 'shield-burst' && p.hp / p.maxHp > rule.triggerHpRatio)) continue;
        const from = { ...p.pos }, target = { ...foe.pos };
        const dx = target.x - from.x, dy = target.y - from.y;
        const ux = dx / (nearest || 1), uy = dy / (nearest || 1);
        casts.push({ p, foe, rule, slot, from, target, ux, uy, nearest });
      }
    }
    const castThisTick = new Set();
    for (let c of casts) {
      let { p, foe, rule, slot, from, target, ux, uy, nearest } = c;
      if (p.dead || castThisTick.has(p.id)) continue;
      //  v29 heroRevive v1：同一 tick 另一位施放者已經把目標救回來 ⇒ 這一次不施放（不進冷卻、不重設目標的血量與冷卻）。
      if (this._reviveV29 && rule.mechanic === 'revive-target' && !foe?.dead) continue;
      //  moba-sim.v32 heroRevive v3（TD-91）：執行前重新確認射程／時間窗／目標／施放者（_reviveCastInvalidV32）。不成立 ⇒ 取消：
      //  與上一行相同的取消方式——不進冷卻、不產生特效、不送被動事件；施放者在這個 tick 仍可放清單裡的其他技能。只計數原因。
      if (this._reviveV32 && rule.mechanic === 'revive-target') {
        const invalid = this._reviveCastInvalidV32(c);
        if (invalid) { this.reviveCancelV32[invalid]++; continue; }
      }
      //  Tactical AI Phase 1（v19）P0-2：大招保留——R 不再「冷卻好就放」。
      if (slot === 'R' && this.rules.ultHoldV19 && this._ultHoldV19(c)) continue;
      castThisTick.add(p.id);
      //  moba-sim.v38：冷卻結束後還要一段技能銜接時間（越熟練越短）。沒有這一層 ⇒ 加 0，浮點結果逐位元不變。
      p.heroSkillReadyAt[slot] = this.t + rule.cooldown * this._heroSkillCooldownFactor(p) + (this._skillLagV38 ? this._skillLagV38[p.id] : 0);
      if (evo) {
        rule = { ...rule, evolutionCastSeq: evo.nextCastSeq() };
        c = { ...c, rule };
      }
      if (this.heroPassivesOn) {
        this._passiveEvent('skill-cast', p, null, { slot });
        if (foe && foe !== p && foe.side === p.side && !c.objective) this._passiveEvent('ally-cast', p, foe, { slot });
      }
      if (c.objective?.lane) {
        //  laneSkillV1：清兵。傷害排進 _laneSkillHits，於下一次 _heroSkillStep 開頭（到期時）結算。
        const delay = Number(rule.travel ?? rule.delay ?? 0) || 0;
        this._laneSkillHits.push({ p, ln: c.objective.lane.ln, memberId: c.objective.memberId, area: c.objective.lane.area,
          radius: c.objective.lane.radius, max: c.objective.lane.max, amount: c.objective.lane.amount,
          rule, slot, at: this.t + delay });
        this.laneSkillStats.casts++;
        evo?.onCast(c);
        this.pushFx({ type: OBJ_SKILL_ULT.has(rule.mechanic) ? 'ult' : 'line', pos: from, target: { ...target },
          sourceId: p.id, targetId: c.objective.memberId, targetKind: 'minion', ability: `hero:${slot}`,
          skillId: rule.skillId, feedback: 'skill', life: Math.max(1.2, delay + 0.9) });
        continue;
      }
      if (c.objective) {
        //  打物件：不走英雄命中路徑（控制／位移對野怪無意義）。傷害排進佇列，於本 tick 的中立目標結算
        //  （_updateNeutralsV3）用既有的 applyMemberHits／歸屬欄位扣血 ⇒ 擊殺、參與、重生都沿用原路徑。
        const delay = Number(rule.travel ?? rule.delay ?? 0) || 0;
        this._objSkillHits.push({ p, objectiveId: c.objective.objectiveId, memberId: c.objective.memberId,
          amount: ((rule.damage ?? 0) + p.power * (rule.powerRatio ?? 0)) * (this.rules.objSkillDmgK ?? 1),
          rule, slot, at: this.t + delay });
        evo?.onCast(c);
        this.pushFx({ type: OBJ_SKILL_ULT.has(rule.mechanic) ? 'ult' : 'line', pos: from, target: { ...target },
          sourceId: p.id, targetId: c.objective.memberId ?? c.objective.objectiveId, ability: `hero:${slot}`,
          skillId: rule.skillId, feedback: 'skill', life: Math.max(1.2, delay + 0.9) });
        continue;
      }
      let fxTarget = target;
      if (rule.mechanic === 'cleanse-guard') {
        const protectedTarget = foe ?? p;
        protectedTarget.heroSkillControlUntil = 0;
        protectedTarget.heroSkillControlKind = null;
        protectedTarget.heroSkillRootUntil = 0;
        protectedTarget.heroSkillSilenceUntil = 0;
        protectedTarget.heroSkillSlowUntil = 0;
        protectedTarget.heroSkillControlImmuneUntil = this.t + rule.guardDuration;
        this._applyHeroSkillGuard(protectedTarget, rule.guardDuration, rule.reduction);
      } else if (rule.mechanic === 'self-guard') {
        this._applyHeroSkillGuard(p, rule.guardDuration, rule.reduction);
      } else if (rule.mechanic === 'team-buff') {
        for (const ally of this.players) {
          if (ally.dead || ally.side !== p.side || dist(ally.pos, p.pos) > rule.radius) continue;
          ally.heroSkillPowerFactor = Math.max(ally.heroSkillPowerFactor ?? 1, rule.powerFactor);
          ally.heroSkillPowerUntil = Math.max(ally.heroSkillPowerUntil ?? 0, this.t + rule.duration);
          ally.heroSkillHasteFactor = Math.max(ally.heroSkillHasteFactor ?? 1, rule.speedFactor);
          ally.heroSkillHasteUntil = Math.max(ally.heroSkillHasteUntil ?? 0, this.t + rule.duration);
          ally.heroSkillPowerSourceId = p.id;
        }
      } else if (rule.mechanic === 'team-guard') {
        for (const ally of this.players) {
          if (!ally.dead && ally.side === p.side && dist(ally.pos, p.pos) <= rule.radius) {
            this._applyHeroSkillGuard(ally, rule.guardDuration, rule.reduction);
          }
        }
      } else if (rule.mechanic === 'targeted-ally-guard') {
        this._applyHeroSkillGuard(foe, rule.guardDuration, rule.reduction);
      } else if (rule.mechanic === 'targeted-empower') {
        foe.heroSkillPowerFactor = Math.max(foe.heroSkillPowerFactor ?? 1, rule.powerFactor);
        foe.heroSkillPowerUntil = Math.max(foe.heroSkillPowerUntil ?? 0, this.t + rule.duration);
        foe.heroSkillPowerSourceId = p.id;
      } else if (rule.mechanic === 'targeted-cdr') {
        foe.heroSkillCooldownFactor = Math.min(foe.heroSkillCooldownFactor ?? 1, rule.cooldownFactor);
        foe.heroSkillCooldownUntil = Math.max(foe.heroSkillCooldownUntil ?? 0, this.t + rule.duration);
        foe.heroSkillCooldownSourceId = p.id;
      } else if (rule.mechanic === 'self-buff') {
        p.heroSkillPowerFactor = Math.max(p.heroSkillPowerFactor ?? 1, rule.powerFactor);
        p.heroSkillPowerUntil = Math.max(p.heroSkillPowerUntil ?? 0, this.t + rule.duration);
        p.heroSkillPowerSourceId = p.id;
        p.heroSkillHasteFactor = Math.max(p.heroSkillHasteFactor ?? 1, rule.speedFactor);
        p.heroSkillHasteUntil = Math.max(p.heroSkillHasteUntil ?? 0, this.t + rule.duration);
        p.heroSkillHasteSourceId = p.id;
      } else if (rule.mechanic === 'stealth') {
        p.heroSkillStealthUntil = Math.max(p.heroSkillStealthUntil ?? 0, this.t + rule.duration);
        p.heroSkillStealthSourceId = p.id;
        p.heroSkillHasteFactor = Math.max(p.heroSkillHasteFactor ?? 1, rule.speedFactor);
        p.heroSkillHasteUntil = Math.max(p.heroSkillHasteUntil ?? 0, this.t + rule.duration);
        p.heroSkillHasteSourceId = p.id;
      } else if (rule.mechanic === 'revive-target') {
        foe.dead = false;
        foe.respawn = 0;
        foe.hp = Math.max(1, foe.maxHp * rule.reviveHpRatio);
        foe.deathAt = null;
        foe.state = '回線';
        foe.fsm = 'RETURN';
        foe.fsmUntil = 0;
        //  v30 heroRevive v2（Owner 2026-12-06）：不重置冷卻（heroSkillReadyAt 原樣保留），改為清除上一個生命週期的負面狀態。
        //  v1（v29）與沒有這個層的版本：照舊把冷卻全部重置、不清狀態（逐字不變）。
        if (this._reviveV30) this._clearPreviousLifeV30(foe);
        else foe.heroSkillReadyAt = {};
        fxTarget = { ...foe.pos };
      } else if (rule.mechanic === 'area-taunt-guard') {
        if (this._coreV36?.skillGuard) this._applyHeroSkillGuard(p, rule.guardDuration, rule.reduction);
        else {
          p.heroSkillGuardReduction = rule.reduction;
          p.heroSkillGuardUntil = Math.max(p.heroSkillGuardUntil ?? 0, this.t + rule.guardDuration);
        }
        for (const q of this.players) {
          if (q.dead || q.side === p.side || dist(from, q.pos) > rule.range) continue;
          q.heroSkillTauntSourceId = p.id;
            q.heroSkillTauntUntil = Math.max(q.heroSkillTauntUntil ?? 0, this.t + rule.tauntDuration);
          }
        } else if (rule.mechanic === 'area-taunt') {
          for (const q of this.players) {
            if (q.dead || q.side === p.side || dist(from, q.pos) > rule.range) continue;
            q.heroSkillTauntSourceId = p.id;
            q.heroSkillTauntUntil = Math.max(q.heroSkillTauntUntil ?? 0, this.t + rule.tauntDuration);
          }
      } else if (rule.mechanic === 'ally-shield') {
        const itemState = this.itemsOn ? this.items.stateOf(p.id) : null;
        const armor = Math.max(0, rule.baseArmor + rule.armorGrowth * Math.max(0, (p.mlv ?? 1) - 1)
          + (itemState?.cs.armor ?? 0) + (itemState?.aura.armor ?? 0));
        const amount = armor * rule.armorMultiplier * (this.itemsOn ? this.items.hspK(p) : 1);
        foe.shield = Math.max(amount, this.t < (foe.shieldUntil ?? 0) ? foe.shield : 0);
        foe.shieldUntil = Math.max(this.t + rule.shieldDuration, foe.shieldUntil ?? 0);
      } else if (rule.mechanic === 'dash-strike') {
        const landing = { x: from.x + ux * Math.max(0, nearest - rule.dashStop),
          y: from.y + uy * Math.max(0, nearest - rule.dashStop) };
        if (dist(from, landing) > 0.01) this._navTeleport(p, landing);
        const vector = knock.get(foe) ?? { x: 0, y: 0 };
        vector.x += ux * rule.knockback; vector.y += uy * rule.knockback;
        knock.set(foe, vector);
        hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
        for (const q of this.players) {
          if (q !== foe && !q.dead && q.side !== p.side && segmentDistance(q.pos, from, target) <= rule.pathWidth) {
            q.heroSkillSlowFactor = this.t < (q.heroSkillSlowUntil ?? 0)
              ? Math.min(q.heroSkillSlowFactor, rule.pathSlowFactor) : rule.pathSlowFactor;
            q.heroSkillSlowUntil = Math.max(q.heroSkillSlowUntil ?? 0, this.t + rule.pathSlowDuration);
          }
        }
      } else if (rule.mechanic === 'dash-control-strike') {
        const landing = { x: from.x + ux * Math.max(0, nearest - rule.dashStop),
          y: from.y + uy * Math.max(0, nearest - rule.dashStop) };
        if (dist(from, landing) > 0.01) this._navTeleport(p, landing);
        if (rule.knockback > 0) {
          const vector = knock.get(foe) ?? { x: 0, y: 0 };
          vector.x += ux * rule.knockback; vector.y += uy * rule.knockback;
          knock.set(foe, vector);
        }
        hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
        this._applyHeroSkillControl(foe, rule.control, rule.controlDuration);
        for (const q of this.players) {
          if (q !== foe && !q.dead && q.side !== p.side && segmentDistance(q.pos, from, target) <= rule.pathWidth) {
            q.heroSkillSlowFactor = this.t < (q.heroSkillSlowUntil ?? 0)
              ? Math.min(q.heroSkillSlowFactor, rule.pathSlowFactor) : rule.pathSlowFactor;
            q.heroSkillSlowUntil = Math.max(q.heroSkillSlowUntil ?? 0, this.t + rule.pathSlowDuration);
          }
        }
      } else if (rule.mechanic === 'dash-knockup-strike') {
        const landing = { x: from.x + ux * Math.max(0, nearest - rule.dashStop),
          y: from.y + uy * Math.max(0, nearest - rule.dashStop) };
        if (dist(from, landing) > 0.01) this._navTeleport(p, landing);
        if (rule.knockback > 0) {
          const vector = knock.get(foe) ?? { x: 0, y: 0 };
          vector.x += ux * rule.knockback; vector.y += uy * rule.knockback;
          knock.set(foe, vector);
        }
        hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
        this._applyHeroSkillControl(foe, rule.control, rule.controlDuration);
        for (const q of this.players) {
          if (q !== foe && !q.dead && q.side !== p.side && segmentDistance(q.pos, from, target) <= rule.pathWidth) {
            q.heroSkillSlowFactor = this.t < (q.heroSkillSlowUntil ?? 0)
              ? Math.min(q.heroSkillSlowFactor, rule.pathSlowFactor) : rule.pathSlowFactor;
            q.heroSkillSlowUntil = Math.max(q.heroSkillSlowUntil ?? 0, this.t + rule.pathSlowDuration);
          }
        }
      } else if (rule.mechanic === 'dash-blast') {
        const landing = { x: from.x + ux * Math.max(0, nearest - rule.dashStop),
          y: from.y + uy * Math.max(0, nearest - rule.dashStop) };
        if (dist(from, landing) > 0.01) this._navTeleport(p, landing);
        fxTarget = { ...p.pos };
        for (const q of this.players) {
          if (!q.dead && q.side !== p.side && dist(q.pos, p.pos) <= rule.blastRadius) {
            hit(p, q, rule.damage + p.power * rule.powerRatio, rule);
          } else if (!q.dead && q.side !== p.side && segmentDistance(q.pos, from, target) <= rule.pathWidth) {
            q.heroSkillSlowFactor = this.t < (q.heroSkillSlowUntil ?? 0)
              ? Math.min(q.heroSkillSlowFactor, rule.pathSlowFactor) : rule.pathSlowFactor;
            q.heroSkillSlowUntil = Math.max(q.heroSkillSlowUntil ?? 0, this.t + rule.pathSlowDuration);
          }
        }
      } else if (rule.mechanic === 'blink-strike') {
        const landing = { x: foe.pos.x - ux * rule.arrivalOffset, y: foe.pos.y - uy * rule.arrivalOffset };
        this._navTeleport(p, landing);
        fxTarget = { ...p.pos };
        hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
      } else if (rule.mechanic === 'cone-strike') {
        const enemies = this.players.filter((q) => !q.dead && q.side !== p.side).map((q) => {
          const vx = q.pos.x - from.x, vy = q.pos.y - from.y;
          const d = kHypot(vx, vy) || 1;
          return { q, d, angle: this._acos(Math.max(-1, Math.min(1, (vx * ux + vy * uy) / d))) };
        }).filter(({ d, angle }) => d <= rule.range && angle <= rule.halfAngle)
          .sort((a, b) => a.d - b.d || a.q.id.localeCompare(b.q.id));
        for (const { q } of enemies) hit(p, q, rule.damage + p.power * rule.powerRatio, rule);
        this._queueNonHeroAreaImpact({ kind: "cone-strike", p, from, target, rule });
      } else if (rule.mechanic === 'dash-wall') {
        const landing = { x: from.x + ux * rule.range, y: from.y + uy * rule.range };
        this._navTeleport(p, landing);
        fxTarget = { ...p.pos };
        this.heroSkillPending.push({ kind: 'dash-wall', p, from, end: fxTarget, rule,
          at: this.t + rule.tickInterval, until: this.t + rule.wallDuration, zoneId: ++this._zoneSeq, castAt: this.t });
      } else if (rule.mechanic === 'barrier-line') {
        fxTarget = { x: from.x + ux * rule.range, y: from.y + uy * rule.range };
        this.heroSkillPending.push({ kind: 'barrier-line', p, from, end: fxTarget, rule,
          at: this.t + rule.tickInterval, until: this.t + rule.wallDuration, zoneId: ++this._zoneSeq, castAt: this.t });
      } else if (rule.mechanic === 'line') {
        const end = { x: from.x + ux * rule.range, y: from.y + uy * rule.range };
        for (const q of this.players) {
          if (!q.dead && q.side !== p.side && segmentDistance(q.pos, from, end) <= rule.width) {
            hit(p, q, rule.damage + p.power * rule.powerRatio, rule);
            this._applyHeroSkillControl(q, rule.control, rule.controlDuration);
          }
        }
        this._queueNonHeroAreaImpact({ kind: "line", p, from, end, rule });
      } else if (rule.mechanic === 'projectile') {
        this.heroSkillPending.push({ kind: 'projectile', p, foeId: foe.id, target, rule, at: this.t + rule.travel });
      } else if (rule.mechanic === 'split-projectile') {
        this.heroSkillPending.push({ kind: 'split-projectile', p, foeId: foe.id, target, rule,
          at: this.t + rule.travel });
      } else if (rule.mechanic === 'piercing-line') {
        fxTarget = { x: from.x + ux * rule.range, y: from.y + uy * rule.range };
        this.heroSkillPending.push({ kind: 'piercing-line', p, from, end: fxTarget, rule,
          at: this.t + rule.travel });
      } else if (rule.mechanic === 'delayed-area') {
        this.heroSkillPending.push({ kind: 'delayed-area', p, target, rule, at: this.t + rule.delay });
      } else if (rule.mechanic === 'area-dot') {
        this.heroSkillPending.push({ kind: 'area-dot', p, target, rule,
          at: this.t + rule.delay, until: this.t + rule.delay + rule.dotDuration, zoneId: ++this._zoneSeq, castAt: this.t });
        } else if (rule.mechanic === 'area-root') {
          this.heroSkillPending.push({ kind: 'area-root', p, target, rule, at: this.t + rule.delay });
      } else if (rule.mechanic === 'area-control') {
          this.heroSkillPending.push({ kind: 'area-control', p, target, rule, at: this.t + rule.delay });
        } else if (rule.mechanic === 'area-silence') {
          this.heroSkillPending.push({ kind: 'area-silence', p, target, rule, at: this.t + rule.delay });
        } else if (rule.mechanic === 'area-mark') {
          this.heroSkillPending.push({ kind: 'area-mark', p, target, rule, at: this.t + rule.delay });
        } else if (rule.mechanic === 'multi-strike') {
          this.heroSkillPending.push({ kind: 'multi-strike', p, foeId: foe.id, target, rule,
            hitIndex: 0, at: this.t });
        } else if (rule.mechanic === 'silence-target') {
          hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
          foe.heroSkillSilenceUntil = Math.max(foe.heroSkillSilenceUntil ?? 0, this.t + rule.silenceDuration);
          foe.heroSkillSilenceSourceId = p.id;
      } else if (rule.mechanic === 'root-dot') {
        if (!this._heroSkillControlImmune(foe)) {
          foe.heroSkillRootUntil = Math.max(foe.heroSkillRootUntil ?? 0, this.t + rule.rootDuration);
        }
        this.heroSkillPending.push({ kind: 'root-dot', p, target: foe, rule,
          at: this.t + rule.tickInterval, until: this.t + rule.dotDuration, zoneId: ++this._zoneSeq, castAt: this.t });
      } else if (rule.mechanic === 'control-target') {
        hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
        this._applyHeroSkillControl(foe, rule.control, rule.controlDuration);
      } else if (rule.mechanic === 'root-target') {
        hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
        if (!this._heroSkillControlImmune(foe)) {
          foe.heroSkillRootUntil = Math.max(foe.heroSkillRootUntil ?? 0, this.t + rule.rootDuration);
        }
      } else if (rule.mechanic === 'pull-target') {
        const distance = Math.min(rule.pullDistance, Math.max(0, nearest - 0.9));
        this._navTeleport(foe, { x: from.x + ux * distance, y: from.y + uy * distance });
        fxTarget = { ...foe.pos };
        hit(p, foe, rule.damage + p.power * rule.powerRatio, rule);
        this._applyHeroSkillControl(foe, 'stun', rule.controlDuration);
      } else if (rule.mechanic === 'execute-strike') {
        const execute = foe.hp / foe.maxHp <= rule.executeThreshold;
        hit(p, foe, execute ? foe.hp + 1 : rule.damage + p.power * rule.powerRatio, rule);
      } else if (rule.mechanic === 'shield-burst') {
        p.shield = Math.max(p.shield ?? 0, p.maxHp * rule.shieldPctMaxHp);
        p.shieldUntil = this.t + rule.shieldDuration;
        this.heroSkillPending.push({ kind: 'shield-burst', p, rule, at: p.shieldUntil });
      } else if (rule.mechanic === 'blink-shield') {
        const direction = rule.direction === 'away' ? -1 : 1;
        const landing = { x: from.x + ux * rule.blinkDistance * direction,
          y: from.y + uy * rule.blinkDistance * direction };
        this._navTeleport(p, landing);
        fxTarget = { ...p.pos };
        p.shield = Math.max(p.shield ?? 0, p.maxHp * rule.shieldPctMaxHp);
        p.shieldUntil = this.t + rule.shieldDuration;
      } else if (rule.mechanic === 'target-mark') {
        foe.heroSkillMarkUntil = Math.max(foe.heroSkillMarkUntil ?? 0, this.t + rule.markDuration);
        foe.heroSkillMarkSourceId = p.id;
        foe.heroSkillMarkAmp = rule.damageAmp;
        if (rule.slowFactor < 1) {
          foe.heroSkillSlowFactor = this.t < (foe.heroSkillSlowUntil ?? 0)
            ? Math.min(foe.heroSkillSlowFactor, rule.slowFactor) : rule.slowFactor;
          foe.heroSkillSlowUntil = Math.max(foe.heroSkillSlowUntil ?? 0, this.t + rule.markDuration);
        }
      } else if (rule.mechanic === 'target-heal') {
        const gain = Math.min(foe.maxHp, foe.hp + rule.healAmount + p.power * rule.healPowerRatio) - foe.hp;
        if (gain > 0) { foe.hp += gain; foe.heal = (foe.heal ?? 0) + gain; }
      } else if (rule.mechanic === 'area-heal') {
        for (const ally of this.players) {
          if (ally.dead || ally.side !== p.side || dist(ally.pos, p.pos) > rule.radius) continue;
          const gain = Math.min(ally.maxHp, ally.hp + rule.healAmount + p.power * rule.healPowerRatio) - ally.hp;
          if (gain > 0) { ally.hp += gain; ally.heal = (ally.heal ?? 0) + gain; }
        }
      } else if (rule.mechanic === 'ally-blink') {
        const distance = Math.min(rule.blinkDistance, Math.max(0, nearest - 0.9));
        if (rule.blinkMode === 'pull-to-caster') {
          const landing = c.mechanicLanding ?? { x: from.x + ux * distance, y: from.y + uy * distance };
          this._navTeleport(foe, landing);
          fxTarget = { ...foe.pos };
        } else {
          const landing = { x: from.x + ux * distance, y: from.y + uy * distance };
          this._navTeleport(p, landing);
          fxTarget = { ...p.pos };
        }
      } else if (rule.mechanic === 'self-shield') {
        p.shield = Math.max(p.shield ?? 0, p.maxHp * rule.shieldPctMaxHp);
        p.shieldUntil = Math.max(p.shieldUntil ?? 0, this.t + rule.shieldDuration);
      } else if (rule.mechanic === 'empowered-strike') {
        p.heroSkillEmpowerDamage = rule.bonusDamage;
        p.heroSkillEmpowerPowerRatio = rule.bonusPowerRatio;
        p.heroSkillEmpowerUntil = this.t + rule.duration;
        p.heroSkillEmpowerSkillId = rule.skillId;
      } else if (rule.mechanic === 'team-haste') {
        for (const ally of this.players) {
          if (ally.dead || ally.side !== p.side || dist(ally.pos, p.pos) > rule.radius) continue;
          ally.heroSkillHasteFactor = Math.max(ally.heroSkillHasteFactor ?? 1, rule.speedFactor);
          ally.heroSkillHasteUntil = Math.max(ally.heroSkillHasteUntil ?? 0, this.t + rule.duration);
          ally.heroSkillHasteSourceId = p.id;
        }
      } else if (rule.mechanic === 'targeted-ally-haste') {
        foe.heroSkillHasteFactor = Math.max(foe.heroSkillHasteFactor ?? 1, rule.speedFactor);
        foe.heroSkillHasteUntil = Math.max(foe.heroSkillHasteUntil ?? 0, this.t + rule.duration);
        foe.heroSkillHasteSourceId = p.id;
      } else if (rule.mechanic === 'targeted-ally-shield') {
        foe.shield = Math.max(foe.shield ?? 0, foe.maxHp * rule.shieldPctMaxHp);
        foe.shieldUntil = Math.max(foe.shieldUntil ?? 0, this.t + rule.shieldDuration);
      } else if (rule.mechanic === 'team-shield') {
        for (const ally of this.players) {
          if (!ally.dead && ally.side === p.side && dist(ally.pos, p.pos) <= rule.radius) {
            ally.shield = Math.max(ally.shield ?? 0, ally.maxHp * rule.shieldPctMaxHp);
            ally.shieldUntil = Math.max(ally.shieldUntil ?? 0, this.t + rule.shieldDuration);
          }
        }
      }
      evo?.onCast({ ...c, end: fxTarget });               // end = where the effect really ends (a wall has its full length, not the distance to the foe)
        this.pushFx({ type: ['shield-burst', 'ally-shield', 'targeted-ally-shield', 'team-shield', 'self-shield', 'area-taunt-guard', 'area-taunt', 'area-control', 'area-silence', 'area-mark', 'blink-shield', 'silence-target', 'target-mark', 'target-heal', 'area-heal', 'ally-blink', 'empowered-strike', 'team-haste', 'targeted-ally-haste', 'barrier-line', 'area-dot', 'team-buff', 'cleanse-guard', 'self-guard', 'self-buff', 'stealth', 'split-projectile', 'revive-target', 'team-guard', 'targeted-ally-guard', 'targeted-empower', 'targeted-cdr', 'execute-strike', 'pull-target'].includes(rule.mechanic) ? 'ult' : 'line', pos: from, target: fxTarget, sourceId: p.id,
        targetId: foe.id, ability: `hero:${slot}`, skillId: rule.skillId,
        feedback: 'skill', life: rule.mechanic === 'projectile' ? rule.travel + 0.22
          : rule.mechanic === 'piercing-line' ? rule.travel + 0.6
          : rule.mechanic === 'area-taunt-guard' ? rule.guardDuration + 0.3
          : rule.mechanic === 'ally-shield' ? rule.shieldDuration
          : rule.mechanic === 'targeted-ally-shield' || rule.mechanic === 'team-shield' ? rule.shieldDuration
          : rule.mechanic === 'root-dot' ? rule.dotDuration + 0.25
          : rule.mechanic === 'area-root' ? rule.delay + 0.9
          : rule.mechanic === 'area-control' || rule.mechanic === 'area-silence' || rule.mechanic === 'area-mark' ? rule.delay + 0.9
          : rule.mechanic === 'area-taunt' ? rule.tauntDuration + 0.3
          : rule.mechanic === 'multi-strike' ? rule.interval * rule.hitCount + 0.2
          : rule.mechanic === 'silence-target' ? rule.silenceDuration + 0.25
          : rule.mechanic === 'self-shield' ? rule.shieldDuration + 0.25
          : rule.mechanic === 'blink-shield' ? rule.shieldDuration + 0.25
          : rule.mechanic === 'target-mark' ? rule.markDuration + 0.25
          : rule.mechanic === 'target-heal' || rule.mechanic === 'area-heal' ? 1.15
          : rule.mechanic === 'ally-blink' ? 0.9
          : rule.mechanic === 'empowered-strike' ? rule.duration + 0.25
          : rule.mechanic === 'team-haste' || rule.mechanic === 'targeted-ally-haste' || rule.mechanic === 'team-buff'
            || rule.mechanic === 'targeted-empower' || rule.mechanic === 'targeted-cdr'
            || rule.mechanic === 'self-buff' || rule.mechanic === 'stealth' ? rule.duration + 0.25
          : rule.mechanic === 'barrier-line' ? rule.wallDuration + 0.25
          : rule.mechanic === 'area-dot' ? rule.delay + rule.dotDuration + 0.25
          : rule.mechanic === 'split-projectile' ? rule.travel + 0.5
          : rule.mechanic === 'cleanse-guard' || rule.mechanic === 'self-guard' || rule.mechanic === 'team-guard'
            || rule.mechanic === 'targeted-ally-guard' ? rule.guardDuration + 0.25
          : rule.mechanic === 'revive-target' ? 2.2
          : rule.mechanic === 'execute-strike' || rule.mechanic === 'pull-target' ? 1.4
          : rule.mechanic === 'dash-wall' ? rule.wallDuration + 0.25 : 1.6 });
    }
    evo?.flushCasts();
    // Apply all hits before death resolution; avoids a first-caster advantage.
    const itemHits = [];
    for (const { source, target, damage, rule } of hits) {
      if (this.itemsOn) {
        const resolved = this._heroGuardHit(target, this.items.resolveAbilityHit(source, target, damage, rule.damageType));
        source.dmg += resolved.total;
        if (evo) this._applyItemHit(source, target, resolved, rule, damage);
        else this.items.applyDamage(target, resolved, this.t);
        itemHits.push([source, target, damage, resolved]);
      } else {
        source.dmg += damage;
        this._damageHero(target, damage);
      }
    }
    if (itemHits.length) {
      this.items.afterDamage(itemHits, this.players, this.t, (q) => this._igniteCut(q));
      evo?.afterDamage(itemHits);
    }
    for (const [foe, vector] of knock) {
      if (!foe.dead && foe.hp > 0) this._navTeleport(foe, {
        x: foe.pos.x + vector.x, y: foe.pos.y + vector.y,
      });
    }
    for (const { source, target } of hits) {
      if (target.hp <= 0 && !target.dead) this._resolveKill(source, target);
    }
  }

  // ── Milestone M：戰鬥原型層（configureArchetypes）──────────────────────
  /**
   * 近戰／遠程、交戰距離、追擊距離與站位線位。
   *
   * 沿用既有的四個 opt-in 行為層慣例（configureMatch / configurePlayers /
   * configureHeroes / configureSpells）：
   *   · **不呼叫 = 逐位元回到舊行為**（交戰距離恆為硬編碼的 8）
   *   · 形狀由呼叫端準備（引擎不 import heroDatabase、不認得 heroId）
   *   · 只改「打得到誰、站哪裡」，**不改任何傷害公式、不新增抽樣**
   *
   * @param blue/red `{ playerId: { attackType, engageRange, preferredDistance,
   *                    chaseDistance, retreatDistance, formationLine, formationSpread } }`
   */
  configureArchetypes({ blue = null, red = null, meta = null } = {}) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureArchetypes(...arguments));   // C2 det.v2
    if (!blue && !red) return;
    this.archOn = true;
    this.archMeta = meta;
    this.arch = { ...(blue ?? {}), ...(red ?? {}) };
    this._towerRangeCache = null;   // M4b.5：塔射程依本場英雄攻擊距離推導，換原型要重算
  }
  /** 該英雄的戰鬥原型；未啟用 / 無資料 ⇒ null（＝走原始路徑）。 */
  _arch(p) { return this.archOn ? (this.arch[p.id] ?? null) : null; }
  /** 交戰距離：有原型就用原型的，否則沿用舊的硬編碼 8。 */
  _engageRange(p) { return this._arch(p)?.engageRange ?? 8; }

  /**
   * Milestone M：職業站位。把「要去哪裡」的目標點依戰鬥原型微調。
   *
   * 刻意做得很便宜——**沒有新的尋路、沒有群體 AI**：只是把既有的 `tgt` 沿著
   * 「我 → 敵人」這條線推到 `preferredDistance`，再加一個**決定性的**側向 slot 偏移。
   * 真正的走路仍然交給既有的 `_navMove`（碰撞、牆體、A* 全部不變）。
   *
   * 六個線位：
   *   front（坦克／戰士）壓到 preferredDistance，站得寬
   *   back （法師／射手）維持 preferredDistance；敵人比 retreatDistance 近就往後挪
   *   flank（刺客）      走側向切入，不站在正面
   *   support（輔助）    貼在最需要保護的隊友旁，同時和敵人保持距離
   *
   * ⚠ 決定性：slot 由 playerId 的字元碼推導，沒有亂數、不看時間。
   * ⚠ 未啟用原型層 ⇒ 直接回傳原本的 tgt，一個位元都不動。
   */
  _archPosition(p, tgt, alive) {
    if (!this.rules.sideRelativeFormationMovement || p.side !== "red") {
      return this._archPositionCanonical(p, tgt, alive);
    }
    const canonicalPlayer = {
      ...p,
      side: "blue",
      lane: sideRelativeLane("red", p.lane),
      pos: toSideRelativePoint("red", p.pos),
    };
    const canonicalAlive = alive.map((q) => ({
      ...q,
      side: q.side === "red" ? "blue" : "red",
      lane: sideRelativeLane("red", q.lane),
      pos: toSideRelativePoint("red", q.pos),
    }));
    const out = this._archPositionCanonical(
      canonicalPlayer,
      tgt ? toSideRelativePoint("red", tgt) : tgt,
      canonicalAlive,
    );
    for (const key of ["_archFoe", "_hold", "dbgHold", "dbgEnter", "dbgExit", "dbgFoeDist", "dbgFoeId"]) {
      if (Object.prototype.hasOwnProperty.call(canonicalPlayer, key)) p[key] = canonicalPlayer[key];
    }
    return out ? fromSideRelativePoint("red", out) : out;
  }

  _archPositionCanonical(p, tgt, alive) {
    const a = this._arch(p);
    if (!a || !tgt) return tgt;
    const R = this.rules;
    //  ── M1.7：撤退／回城的目標**不得**被站位層覆寫 ──────────────────────
    //  站位層在撤退分支之後才套用，只要附近還有敵人（chaseDistance+6）就會把
    //  「回泉水」改寫成「站到敵人旁邊的圍攻位」⇒ 撤退等於沒發生。
    //  實測：撤退中卻站著不動的 tick 有 10,970 個（發呆總量第二名），
    //  且 23.5% 的死亡是「死時根本沒在撤退」。撤退必須贏過站位。
    if (R.decisionV17 && (p.retreating || p.fsm === "RECALL" || p.fsm === "RETREAT")) {
      //  一併清掉站位遲滯狀態：撤退中不可能「站定輸出」，殘值會讓 debug 疊層說謊。
      p._hold = false; p.dbgHold = false; p.dbgFoeId = null; p.dbgFoeDist = null;
      return tgt;
    }
    //  ── M1.6：錨點**黏著**（原本每 tick 重挑最近敵人）────────────────────
    //  每 tick 換錨點 ⇒ 站位目標跳動 ⇒ 英雄在兩個目標之間來回。
    //  規則：目標活著、且沒有明顯脫離（chaseDistance + 6 的 1.25 倍）就不換人。
    let foe = null, fd = Infinity;
    const pick = (q) => { const dd = dist(p.pos, q.pos); if (dd < fd) { fd = dd; foe = q; } };
    if (R.stableFormation && p._archFoe) {
      const held = alive.find((q) => q.id === p._archFoe && q.side !== p.side && !q.dead);
      if (held && dist(p.pos, held.pos) <= (a.chaseDistance + 6) * 1.25) {
        foe = held; fd = dist(p.pos, held.pos);
      }
    }
    if (!foe) for (const q of alive) { if (q.side === p.side || q.dead || this._heroSkillStealthed(q)) continue; pick(q); }
    //  錨點太遠 ⇒ 還在行軍，維持原本的推線／游走目標
    if (!foe || fd > a.chaseDistance + 6) { if (R.stableFormation) { p._archFoe = null; p._hold = false; } return tgt; }
    //  P0-C：targetless LANE 不得被跨線的遠距離敵人當成 formation 錨點。
    //  同線敵人仍可自然形成隊形／接戰；跨線敵人只是最近鄰，不應讓本路推進改道。
    if (R.decisionV17 && p.decisionAction === "LANE" && !p.decisionTargetId
      && foe.lane !== p.lane && fd > this._engageRange(p)) {
      if (R.stableFormation) { p._archFoe = null; p._hold = false; }
      return tgt;
    }
    if (R.stableFormation) p._archFoe = foe.id;

    //  決定性 slot：同一條線上的隊友靠這個散開，不會疊成一點
    const seat = String(p.id);
    const slot = ((seat.charCodeAt(seat.length - 1) || 0) % 5) - 2;   // -2..2
    //  ── M1.6：站位參考框改成**不隨自己移動而轉**的軸 ────────────────────
    //  舊寫法用「我 → 敵人」的當下向量取垂直方向做側向偏移。側移會轉動這個向量，
    //  目標點就跟著轉 ⇒ 英雄追著一個一直轉的點跑 = **數學上必然繞圈**
    //  （實測接上原型層後：1971 次繞圈事件、最長連續 1230 秒、單一視窗最多繞 7.76 圈，
    //   接戰距離內真的有攻擊目標的 tick 只剩 5.0%）。
    //  改用「我方基地 → 敵人」這條軸：它不隨我的側移改變 ⇒ 每個 slot 是固定角度的
    //  圍攻位，多人圍攻自然分開站，收斂而不是繞圈。
    let ux, uy;
    if (R.stableFormation) {
      const b = BASE[p.side];
      const bl = kHypot(foe.pos.x - b.x, foe.pos.y - b.y) || 1;
      ux = (foe.pos.x - b.x) / bl; uy = (foe.pos.y - b.y) / bl;
    } else {
      ux = (foe.pos.x - p.pos.x) / (fd || 1);
      uy = (foe.pos.y - p.pos.y) / (fd || 1);
    }
    const px = -uy, py = ux;                                          // 垂直向量
    const lateral = slot * (a.formationSpread ?? 2) * 0.55;
    //  ── M1.6：進入／離開攻擊距離的緩衝（遲滯）──────────────────────────
    //  進到 holdEnter 就**停下來打**，直到目標離開 holdExit 才重新移動。
    //  沒有這段緩衝時，英雄會在「站位點」與「攻擊距離」的邊界上每 tick 反覆進出。
    //  ⚠ 追擊（CHASE）與撤退不套用：那兩個狀態本來就該持續移動。
    if (R.stableFormation) {
      const range = this._engageRange(p);
      const enter = range * (R.attackHoldEnterK ?? 0.85);
      const exit = range * (R.attackHoldExitK ?? 1.05);
      const chasing = p.fsm === "CHASE" || p.retreating;
      //  M1.7：後排被貼臉時**不站定**。M1.6 的遲滯早於下面的 `retreatDistance` 判定，
      //  會把法師／射手凍結在近身距離（實測 3v3：射程 8.13 的法師被鎖在 1.2–3.6 開打）
      //  ⇒ 後排的拉開完全失效。貼進 retreatDistance 以內就解除站定，交回拉開邏輯。
      const tooClose = R.decisionV17 && a.retreatDistance > 0 && fd < a.retreatDistance;
      if (chasing || tooClose) p._hold = false;
      else if (p._hold) { if (fd > exit) p._hold = false; }
      else if (fd <= enter) p._hold = true;
      p.dbgHold = p._hold === true;
      p.dbgEnter = enter; p.dbgExit = exit; p.dbgFoeDist = fd; p.dbgFoeId = foe.id;
      if (p._hold) return { x: p.pos.x, y: p.pos.y };   // 站定輸出，不再每 tick 微調
    }

    let want = a.preferredDistance;
    if (a.formationLine === "back" || a.formationLine === "support") {
      //  遠程／輔助：敵人比 retreatDistance 更近就往後拉開（有限度，不是無限風箏）
      if (a.retreatDistance > 0 && fd < a.retreatDistance) want = a.retreatDistance + 0.6;
    }
    //  ── M1.6：slot 改成沿**同一個半徑的圓弧**分開，不再線性外加側向偏移 ────
    //  舊寫法 `foe − u*want + perp*lateral` 會讓實際距離變成 √(want² + lateral²)：
    //  坦克 want 3.12、lateral 2.64 ⇒ **4.09**，而近戰 engageRange 只有 4.00
    //  ⇒ 站位點永遠在自己的攻擊距離**之外**，兩個近戰對站著一動不動、誰也打不到誰
    //  （實測 1v1：距離凍結在 4.09、60 秒 0 次攻擊、雙方 HP 完全沒掉）。
    //  改成角度偏移之後，任何 slot 的實際距離都**恰好等於 want**，多人圍攻自然
    //  沿圓弧散開（不疊位），而且每個人都在自己的攻擊距離內。
    let gx, gy;
    if (R.stableFormation) {
      //  想要的弧長間距 → 角度；want 越小角度越大，弧上實際間距才一致。
      const arc = (a.formationSpread ?? 2) * 0.55;
      let theta = slot * this._asin(Math.max(-0.85, Math.min(0.85, arc / Math.max(1, want))));
      //  刺客：把切入角再推開，仍留在同一個半徑上 ⇒ 側面進場但打得到。
      if (a.formationLine === "flank") theta += (slot >= 0 ? 1 : -1) * 0.55;
      const cs = this._cos(theta), sn = this._sin(theta);
      const rx = ux * cs - uy * sn, ry = ux * sn + uy * cs;
      gx = foe.pos.x - rx * want;
      gy = foe.pos.y - ry * want;
    } else {
      //  站到「離敵人 want 距離」的點上，再加側向 slot 偏移
      gx = foe.pos.x - ux * want + px * lateral;
      gy = foe.pos.y - uy * want + py * lateral;
      if (a.formationLine === "flank") {
        //  刺客：從側面切入（側向權重更大），但不繞遠路——只是把接近角度推開
        gx += px * (slot >= 0 ? 2.2 : -2.2);
        gy += py * (slot >= 0 ? 2.2 : -2.2);
      }
    }
    if (a.formationLine === "support") {
      //  輔助：往「最需要保護的隊友」靠（血量比例最低的在場隊友）
      let ally = null, worst = Infinity;
      for (const q of alive) {
        if (q.side !== p.side || q.id === p.id || q.dead) continue;
        const r = q.hp / Math.max(1, q.maxHp);
        if (r < worst) { worst = r; ally = q; }
      }
      if (ally) { gx = (gx + ally.pos.x * 2) / 3; gy = (gy + ally.pos.y * 2) / 3; }
    }
    return { x: clampMapX(gx), y: clampMapY(gy) };
  }

  // ── Milestone J：召喚師技能層（configureSpells）────────────────────────
  /**
   * 賽前配置的兩個召喚師技能 → 引擎真的會使用的技能欄。
   *
   * 在此之前，第二格是引擎自己決定的：打野固定懲戒、其餘一律 `reserved`
   * ⇒ 賽前選了「傳送／治療／點燃…」在對戰中完全不存在，畫面上有圖示、
   * 引擎卻不認得。這是 Ray 明確點名的「不可只顯示圖示卻沒有引擎效果」。
   *
   * 邊界（與前三個行為層同構）：
   *   · 不呼叫 ⇒ `spellsOn` 為 false ⇒ 全部 v2 程式碼短路，第二格維持舊行為，
   *     傷害與 rng 序列逐位元不變 ⇒ regress / runtime29 的歷史基準不受影響。
   *   · 懲戒是**硬性規則**：打野一定有、非打野一定沒有。賽前資料若違反，
   *     以引擎為準改回來——這是最後一道防線，不是信任呼叫端。
   *
   * @param {object} blue/red  { [engineId]: [spellId, spellId] }
   * @param {object} meta      { version } → snapshot.spellMeta
   */
  configureSpells({ blue = null, red = null, meta = null } = {}) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureSpells(...arguments));   // C2 det.v2
    if (!blue && !red) return;
    this.spellsOn = true;
    this.spellMeta = meta;
    const table = { ...(blue ?? {}), ...(red ?? {}) };
    for (const p of this.players) {
      const want = table[p.id];
      if (!Array.isArray(want) || want.length !== 2) continue;
      const known = this.rules.spellCd ?? {};
      const ok = (id) => typeof id === "string" && known[id] != null;
      const isJungle = p.role === "jungle";
      //  懲戒的歸屬由引擎裁決，不看賽前資料怎麼寫。
      const cleaned = want.map((id) => (ok(id) ? id : null))
        .map((id) => (id === "smite" && !isJungle ? null : id));
      if (isJungle && !cleaned.includes("smite")) cleaned[1] = "smite";
      p.sp.f = { id: cleaned[0] ?? "flash", readyAt: 0, lastUsedAt: null, lastReason: null, uses: 0 };
      p.sp.d = cleaned[1]
        ? { id: cleaned[1], readyAt: 0, lastUsedAt: null, lastReason: null, uses: 0 }
        : { id: null, status: "reserved" };
    }
  }

  /**
   * Item System v1 M2：裝備層（第六個 opt-in 配置層）。
   * @param cfg { players: { [playerId]: { arch, healer, strategy, heroId } }, batch?, meta? }
   *   形狀由 battle/moba/items/itemsEngineAdapter.toEngineItems 準備；引擎不認得 heroId。
   * ⚠ 只能在第一個 tick 之前呼叫（出生購買窗 = 開局 tick 0）。
   * ⚠ 不呼叫／傳 null ⇒ itemsOn 恆為 false ⇒ 全部裝備程式碼短路 ⇒ legacy 逐位元不變
   *   （tools/moba_items_legacy_fingerprint.mjs 對 M1 基準逐場比對）。
   * 規則與數值：docs/architecture/MOBA_戰鬥屬性契約_v1.md；snapshot：docs/architecture/MOBA_裝備UI資料契約_v1.md。
   * @returns {boolean} 是否啟用
   */
  configureItems(cfg = null) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureItems(...arguments));   // C2 det.v2
    if (!cfg?.players || this.itemsOn || this.t > 0) return false;
    this.itemsOn = true;
    this.items = new ItemsEngineRuntime({
      players: this.players, config: cfg.players, batch: cfg.batch,
      radii: { minion: XP.MINION_RADIUS, tower: XP.TOWER_RADIUS, camp: XP.CAMP_RADIUS },
      meta: cfg.meta ?? null,
    });
    this.items.spawnAll(this.players, this.t, (q) => this._applyMatchLevel(q));
    this._itemsSyncGold();
    return true;
  }
  /** itemsOn：隊伍金錢 = 五人個人帳本總和；個人 gold 統計 = 帳本累計收入（不含起始金）。 */
  _itemsSyncGold() {
    this.bGold = this.items.teamGold("blue");
    this.rGold = this.items.teamGold("red");
    for (const p of this.players) p.gold = this.items.earnedGold(p.id);
  }
  /** 既有點燃減療比例（裝備吸血與它取較強者）。 */
  _igniteCut(q) {
    return (this.spellsOn && this.t < (q.healCutUntil ?? 0)) ? this.rules.igniteHealCut : 0;
  }

  /** 技能冷卻（單一查表出口；未知技能 ⇒ 用閃現的冷卻，不會變成 undefined）。 */
  _spellCd(spell) {
    const R = this.rules;
    return (R.spellCd && R.spellCd[spell] != null) ? R.spellCd[spell] : R.flashCd;
  }

  /** 這名英雄持有該技能的欄位（沒有 ⇒ null）。 */
  _spellSlot(p, spell) {
    if (p.sp?.f?.id === spell) return p.sp.f;
    if (p.sp?.d?.id === spell) return p.sp.d;
    return null;
  }

  /** 技能是否可用（持有 ＋ 已過冷卻）。 */
  _spellReady(p, spell) {
    const slot = this._spellSlot(p, spell);
    return !!slot && this.t >= slot.readyAt;
  }

  /**
   * Milestone J：英雄受到傷害的唯一出口——先扣護盾再扣血。
   * 未啟用技能層 ⇒ `shield` 恆為 0 ⇒ 與基準逐位元相同（`foe.hp -= amt`）。
   */
  _damageHero(foe, amt) {
    let absorbed = 0;                                     // returned for the damage record: what the shield took (a guard is not a shield)
    amt *= this._heroGuardFactor(foe);
    if ((this.spellsOn || this.itemsOn || this.heroSkillsOn) && foe.shield > 0 && this.t < foe.shieldUntil) {
      absorbed = Math.min(foe.shield, amt);
      foe.shield -= absorbed;
      amt -= absorbed;
      if (foe.shield <= 0) { foe.shield = 0; foe.shieldUntil = 0; }
    }
    foe.hp -= amt;
    return absorbed;
  }

  /** 依 engineId 取 mods；未啟用 / 該席位無資料 ⇒ null（＝走原始路徑）。 */
  _modById(id) { return this.playerStatsOn ? (this.pmod[id] ?? null) : null; }
  /** 該選手的能力 mods；未啟用 / 該席位無資料 ⇒ null（＝走原始路徑）。 */
  _mod(p) { return this._modById(p.id); }

  // ── Milestone P0-3：最小戰鬥品質層 ─────────────────────────────────────
  //  五個掛點：補刀成功率／無效攻擊率／技能有效施放率／集火品質／撤退時機。
  //  前四個是擲骰事件（`_qualRoll`），撤退時機是決定性門檻平移（`_qual`）。
  //  **中性（全 70 能力）＝ 全部係數為 0 ⇒ 不擲骰、不改變任何行為**，
  //  未 configurePlayers 更是完全短路 ⇒ regress 逐值不變。
  //  ⚠ 一律**不碰**傷害式、血量與防禦：這裡只決定「這一次行動有沒有生效」，
  //    沒有任何係數乘進 dmgAmt / maxHp / power（S28 紅線）。
  _qual(p, key) {
    const m = this._modById(p.id);
    const v = m?.[key];
    return Number.isFinite(v) ? v : 0;
  }
  /** 決定性擲骰：只在係數 > 0 時消耗 RNG ⇒ 中性不擾動亂數序列。 */
  _qualRoll(p, key) {
    const r = this._qual(p, key);
    return r > 0 && this.rng3() < r;
  }

  // ── S29 本場英雄 XP／等級 ─────────────────────────────────────────────────
  /** 加本場 XP；升級即重算 power/maxHp（雙方對稱，不是勝率係數）。rules v1 ⇒ 完全短路。 */
  _addXp(p, amt, drain = false) {
    if (!this.rules.matchXp || p.dead) return;
    //  ── Milestone P0-2：執行品質影響**本場經驗獲取速率** ──────────────────
    //  這是「選手能力影響 MOBA 戰鬥品質」的唯一注入點，刻意選在這裡而不是傷害式：
    //  引擎的 `p.power = p.basePower * powerMultFor(p.mlv)` 本來就由等級導出，
    //  所以影響「多快升級」＝影響戰力，但**沒有任何一項係數乘進 dmgAmt**
    //  （S28 紅線）。幅度由 mobaPlayerStats.SCALE_CLAMP.xpRateScale 限在 ±6%。
    //
    //  ⚠ 只縮放**正向獲得**：drain（等級落後補正的扣除）維持原樣，
    //    否則能力高的人連被扣都比較少，那是雙重優勢。
    //  ⚠ 未 configurePlayers ⇒ _mod 回 null ⇒ 係數恆為 1 ⇒ **baseline 逐位元不變**。
    if (amt > 0) {
      const xpK = this._mod(p)?.xpRateScale;
      if (Number.isFinite(xpK)) amt *= xpK;
    }
    if (this.rules.maxXpLevelsPerTick) {
      if (amt > 0) p.mxpBank = (p.mxpBank ?? 0) + amt;
      if (!(p.mxpBank > 0) || (!(amt > 0) && !drain)) return;
      const alreadyLeveled = p.xpLevelTick === this.t;
      // 同一 tick 最多跨一級；多出的真實 XP 留在 bank，後續 tick 繼續結算，
      // 不丟棄、不偽造，也不會因同幀 7 隻兵死亡讓 UI 從 Lv2 瞬跳 Lv4。
      const currentNeed = xpToNext(p.mlv);
      const nextNeed = xpToNext(p.mlv + 1);
      const room = alreadyLeveled
        ? Math.max(0, currentNeed - p.mxp - 1e-6)
        : Math.max(0, currentNeed - p.mxp) +
          (Number.isFinite(nextNeed) ? Math.max(0, nextNeed - 1e-6) : 0);
      amt = Math.min(p.mxpBank, room);
      if (!(amt > 0)) return;
      p.mxpBank -= amt;
    } else if (!(amt > 0)) return;
    const r = addMatchXp(p.mlv, p.mxp, amt);
    p.mxp = r.mxp;
    if (r.levelsGained > 0) {
      p.mlv = r.mlv;
      if (this.rules.maxXpLevelsPerTick) p.xpLevelTick = this.t;
      this._applyMatchLevel(p);
      if (this.heroSkillsOn) this._updateHeroSkillLevels(p);
    }
  }
  /** 等級 → 本場 power / maxHp（以 Lv1 基準錨定；升級補上「新增的那段血」，不是全補）。 */
  _applyMatchLevel(p) {
    //  Hero Power Curve v1：同一個掛點乘上此英雄的階段倍率（未開啟 ⇒ 原式，逐位元不變）。
    p.power = this.powerCurveOn ? p.basePower * powerMultFor(p.mlv) * this._powerCurveK(p, 'power') : p.basePower * powerMultFor(p.mlv);
    let newMax = this.powerCurveOn ? p.baseMaxHp * hpMultFor(p.mlv) * this._powerCurveK(p, 'hp') : p.baseMaxHp * hpMultFor(p.mlv);
    if (this.itemsOn) newMax += this.items.hpBonus(p.id);   // M2：裝備生命（E5）
    const gain = newMax - p.maxHp;
    p.maxHp = newMax;
    p.hp = Math.min(newMax, p.hp + Math.max(0, gain));
  }
  /** 小兵陣亡 XP：引擎無「補刀」概念 ⇒ 以距離歸屬給敵方英雄（輔助同樣分得到）。 */
  _awardMinionXp(side, pos) {
    const near = this.players.filter((q) => q.side === side && !q.dead && dist(q.pos, pos) < XP.MINION_RADIUS);
    if (!near.length) return;                              // 沒人在線 ⇒ XP 流失（合理：無人吃線）
    const base = this.rules.minionXp ?? XP.MINION;
    const share = this.rules.minionXpShare ?? XP.MINION_SHARE;
    const each = near.length === 1 ? base : base * share;
    for (const q of near) {
      //  P0-3 ①：補刀成功率。引擎原本沒有「補刀」概念（見上方註解），
      //  這裡補上最小模型：能力低的人會漏兵，該份 XP 直接流失（不轉給別人）。
      q.csAttempt = (q.csAttempt ?? 0) + 1;
      if (this._qualRoll(q, "lastHitLoss")) { q.csMiss = (q.csMiss ?? 0) + 1; continue; }
      q.csHit = (q.csHit ?? 0) + 1;
      this._addXp(q, each);
    }
  }
  /** 團隊目標 XP：擊殺方**全隊存活者**皆得 ⇒ 輔助/打野不因低擊殺而卡等級（S29 §3）。 */
  _awardObjectiveXp(side, key) {
    const amt = key === "baron" ? XP.BARON : XP.DRAGON;
    for (const q of this.players) if (q.side === side && !q.dead) this._addXp(q, amt);
  }

  // ══ S29B1（v3）：交戰狀態機輔助 ═══════════════════════════════════════════
  //  設計原則：全部只讀真實觀測（位置/血量/比分/塔數），不寫死勝負；
  //  rng 抽樣沿用既有雙流（tacticOn ⇒ rng2、否則 rng），不引入第三流。

  /** 近期（repeatDeathWindow 秒內）死亡次數——連死 ⇒ 行為保守化。 */
  _recentDeathsV3(p) {
    const w = this.rules.repeatDeathWindow;
    while (p.deathsT.length && p.deathsT[0] < this.t - w) p.deathsT.shift();
    return p.deathsT.length;
  }
  /** 劣勢判定（雙方對稱規則；不是勝率係數，只影響「更常防守」的行為傾向）。 */
  _teamBehindV3(side) {
    const R = this.rules;
    const myK = side === "blue" ? this.bK : this.rK, foeK = side === "blue" ? this.rK : this.bK;
    if (foeK - myK >= R.defenseKillDeficit) return true;
    const twDead = (s) => Object.values(this.towers).filter((t) => t.side === s && t.lane !== "nexus" && t.hp <= 0).length;
    return twDead(side) - twDead(side === "blue" ? "red" : "blue") >= R.defenseTowerDeficit;
  }
  /** 參團判定（黏性決策）：距離圈 + 重接戰冷卻 + 人數 + 連死保守 + 機率（吃戰術/能力）。 */
  _joinV3(p, hot, K, M, alive) {
    const R = this.rules;
    if (this.t < p.reengageAt) return false;                    // 復活鎖 / 團戰解散冷卻
    if (dist(p.pos, hot) > R.joinRadius) return false;          // 太遠不吸（原本全圖吸）
    if (this._recentDeathsV3(p) >= 2) return false;             // 連死 ⇒ 不再進場
    const foesAtHot = alive.filter((q) => q.side !== p.side && dist(q.pos, hot) < 20).length;
    const alliesAtHot = alive.filter((q) => q.side === p.side && dist(q.pos, hot) < 20).length;
    if (alliesAtHot < foesAtHot - 1) return false;              // 明顯人數劣勢 ⇒ 不接
    //  v20 ②：對線英雄兵線還沒處理 ⇒ 不為一般小規模接觸離線（救人／夾擊／物件／呼叫例外）。
    if (R.waveFirstV20 && p.role !== "jungle" && dist(p.pos, hot) >= (R.syncEngageR ?? 10) &&
        this._waveBusyV20(p) && !this._highValueV20(p, hot, alive)) {
      if (this.t >= (p._waveHeldT ?? 0)) {
        p._waveHeldT = this.t + 4; this.tacStatsV20[p.side].waveHeld++;
        this._waveHoldLogV20.push({ t: this.t, side: p.side, pos: { x: hot.x, y: hot.y }, hit: false });   // 觀測：之後有沒有隊友在那裡陣亡
        if (this._waveHoldLogV20.length > 40) this._waveHoldLogV20.shift();
      }
      return false;
    }
    if (this.t >= p.joinEvalT) {                                // 黏性：每 joinEvalPeriod 秒重評
      p.joinEvalT = this.t + R.joinEvalPeriod;
      let c = this._joinChance(K, hot, M);                      // 戰術 joinFight + 能力 joinAdj
      //  Milestone H：英雄定位的參團傾向（坦克／輔助更常進團、刺客更常單獨行動）。
      //    ⚠ 只有真的有偏移時才套用夾限——無條件加一層 clamp 會在英雄層關閉時
      //    也改變邊界值的行為，中性就不再是「結構上保證」而是碰運氣。
      const hJoin = this._heroMod(p)?.joinAdj ?? 0;
      if (hJoin) c = clamp(c + hJoin, 0.02, 0.98);
      if (p.role === "jungle" || p.role === "sup") c = clamp(c + R.jgSupJoinBonus, 0.05, 0.98);
      if (this._teamBehindV3(p.side)) c = Math.max(0.05, c - 0.2);   // 劣勢 ⇒ 更常防守
      p.joinGo = (K ? this.rng2() : this.rng()) < c;
    }
    if (!p.joinGo) { p._tfGate = null; return false; }
    //  Combat Decision B：有參戰意圖之後，再判斷「這一場值不值得投入」。
    //  decline ⇒ 這裡回傳 false，讓外層 if-else 自然落到對線／推線分支
    //  （不能只在呼叫端跳過，否則 tgt/st 會維持未設定）。
    if (this.rules.teamfightSyncV1) {
      const G = this._commitGateV1(p, hot, M, alive);
      p._tfGate = G.act;
      const O = this.tfObs[p.side];
      if (G.act === "commit") { if (G.ratio != null) { O.commit++; if (G.ratio < 0) O.badCommit++; } }
      else if (G.act === "hold") O.hold++;
      else { O.decline++; return false; }
    } else p._tfGate = "commit";
    return true;
  }
  /**
   * Combat Decision B：團戰**投入決策**閘（**完全決定性，不消耗任何 rng**）。
   *
   * ⚠ 前身是「抵達同步閘」，已被實測否決（`TEAMFIGHT_COMMITMENT_SPEC.md` §1）：
   *   抵達離散度本來就只有 ~1.08 秒、峰值參戰 3.8/5，閘門幾乎從不啟動
   *   ⇒ synergy 40 vs 90 有 59/60 場逐場完全相同。
   *   真正的機制是「投入更多身體到同一場團戰，卻換不到更好的結果」：
   *   每場團戰死亡 +15%、擊殺僅 +1.4%，交換比 1.054 → 0.931 單調惡化。
   *
   * 本閘判斷「**這一場值不值得投入**」，不改變「傾向不傾向參戰」（那仍是 joinAdj）。
   *
   * ⚠ 防呆：已在戰場半徑內的人**永不攔**（不把人從團戰裡拉出來）；
   *   當地沒有敵人時不視為投入決策。
   *
   * @returns {{act:"commit"|"hold"|"decline", ratio:number|null}}
   */
  _commitGateV1(p, hot, M, alive) {
    const R = this.rules;
    const engageR = R.syncEngageR ?? 10;
    const dMe = dist(p.pos, hot);
    //  已在戰場內 ⇒ 永不攔（不把人從團戰裡拉出來）
    if (dMe < engageR) return { act: "commit", ratio: null };

    const foeSide = p.side === "blue" ? "red" : "blue";
    const localR = R.commitLocalR ?? 20;
    const spd = Math.max(0.1, R.fightSpeed ?? 5);
    const etaMax = R.commitEtaMax ?? 6;

    //  ── 有效戰力：人數 × 平均血量（＝血量份數總和）。
    //  ⚠ 兩側的計入規則必須**對稱**，否則門檻沒有意義：
    //     第一版我方計入「已在當地 ＋ 有意圖且快到的援軍」、敵方只計「已在當地」
    //     ⇒ 實測我方平均 4.26 人 vs 敵方 2.26 人，比值中位數 17.6，閘門從不觸發。
    //     現在雙方都計入「已在當地」與「ETA 內會到」；我方額外要求 `joinGo`
    //     （自己的意圖看得到，敵人的看不到，只能用距離推估）。
    let allyHp = p.hp / p.maxHp, foeHp = 0, nFoe = 0;
    for (const q of alive) {
      const dq = dist(q.pos, hot);
      const inRange = dq < localR || dq / spd <= etaMax;
      if (!inRange) continue;
      if (q.side === p.side) {
        if (q === p) continue;
        if (dq < localR || q.joinGo) allyHp += q.hp / q.maxHp;
      } else { nFoe++; foeHp += q.hp / q.maxHp; }
    }
    //  沒有敵人 ⇒ 這不是「要不要投入」的問題
    if (nFoe === 0) return { act: "commit", ratio: null };

    //  ⚠ 用**有界**的優勢度，不用比值：敵方殘血時比值會爆炸（實測中位數 17.6），
    //     根本無法設門檻。adv ∈ [−1, +1]，0 = 勢均力敵。
    const adv = (allyHp - foeHp) / Math.max(1, allyHp + foeHp);

    //  commitAdj 高 ⇒ 門檻更嚴：明顯不利的團戰不投入。
    //  中性（0）⇒ 基準門檻（略低於 0 ⇒ 只擋掉「明顯打不贏」的情況）。
    const adj = M?.commitAdj ?? 0;
    const I = this._tidOf(p.side);   // Tactical Identity：riskTolerance ⇒ 投入門檻平移
    const need = clamp((R.commitAdv ?? -0.12) + (R.commitAdvGain ?? 0.35) * adj + (I ? I.commitShift : 0), -0.6, 0.6);

    if (adv >= need) return { act: "commit", ratio: adv };
    //  邊際 ⇒ 等隊友（hold，在 standoff 待命）；明顯劣勢 ⇒ 不投入（decline）
    return { act: adv >= need - (R.commitHoldBand ?? 0.15) ? "hold" : "decline", ratio: adv };
  }

  /**
   * Combat Decision C：遊走候選評分（**完全決定性，不消耗任何 rng**）。
   *
   * 為什麼不擲骰：新決策若抽 rng，會平移之後所有戰鬥的隨機序列，
   * 使「這次改動造成的差異」與「seed 序列位移造成的差異」無法分離。
   * 全部用決定性分數 ⇒ 同 seed 可重跑一致（C-9），且出發擲骰的次數與時點不變。
   *
   * 四項素質分工（互不重疊，見 ROAM_SUPPORT_QUALITY_SPEC.md §2-D）：
   *   mapAware  → `roamSightAdj`：看得到多遠的候選
   *   comms     → `roamInfoAdj` ：視野外候選的資訊可信度（隊友回報）
   *   decision  → `roamGateAdj` ：出發門檻（值不值得離線）
   *   leadership→ `roamFollowAdj`：隊友已在往同一目標時的協同價值
   *
   * @returns {{lane:string, v:number}|null} null = 沒有值得去的候選（decline）
   */
  _roamPickV1(p, M, alive) {
    const R = this.rules;
    const foeSide = p.side === "blue" ? "red" : "blue";
    const sightR = (R.roamSightR ?? 60) * (1 + (M.roamSightAdj ?? 0));
    //  加法而非乘法：`roamInfoAdj` 已是可信度的絕對位移（±0.36），
    //  乘法會讓低 comms 的懲罰遠小於高 comms 的獎勵（不對稱）。
    const infoW = clamp((R.roamInfoBase ?? 0.55) + (M.roamInfoAdj ?? 0), 0, 1);
    const follow = M.roamFollowAdj ?? 0;
    const nearR = R.roamNearR ?? 20;

    let best = null;
    for (const lane of ["top", "mid", "bot"]) {
      if (lane === p.lane) continue;                     // 自己這條不算「遊走」
      //  目標點＝該路我方對線者。沒有活著的隊友 ⇒ 這條路沒有可支援對象。
      const mate = alive.find((q) => q.side === p.side && q !== p && q.lane === lane);
      if (!mate) continue;
      const tgt = mate.pos;

      const d = dist(p.pos, tgt);
      const eta = d / Math.max(0.1, R.roamSpeedRef ?? 3);
      //  可見性：視野內＝完整資訊；視野外＝只能靠隊友回報，可信度打折（comms）
      const conf = d <= sightR ? 1 : infoW;

      const alliesN = alive.filter((q) => q.side === p.side && q !== p && dist(q.pos, tgt) < nearR).length;
      const foesN = alive.filter((q) => q.side === foeSide && dist(q.pos, tgt) < nearR).length;
      if (foesN === 0 && mate.hp >= mate.maxHp * 0.9) continue;   // 沒敵人又沒人受傷 ⇒ 去了沒事做

      //  ── 各項價值（皆已正規化到約 [-1, 1]）
      const fightNow = foesN > 0 && alliesN + 1 > 0 ? 1 : 0;
      const numAdv = clamp((alliesN + 1 - foesN) / 3, -1, 1);      // 我到了之後的人數差
      let foeWeak = 0;
      for (const q of alive) {
        if (q.side !== foeSide || dist(q.pos, tgt) >= nearR) continue;
        foeWeak = Math.max(foeWeak, 1 - q.hp / q.maxHp);           // 有殘血可收
      }
      const allyRisk = 1 - mate.hp / mate.maxHp;                    // 隊友快死 ⇒ 值得去救
      const objNear = ["dragon", "baron"].some((k) => {
        const o = this.neutrals?.[k];
        return o?.alive && dist(tgt, o.pos) < (R.roamObjR ?? 40);
      }) ? 1 : 0;
      //  ⚠ ETA 的角色校準過程（四個版本，全部有實測；留著是因為每一版都錯得不一樣）：
      //     · `eta/20`、−0.45 ⇒ 婉拒率 87%、遊走 13.4→2.1，等於把機制關掉
      //     · `eta/45`、−0.25 ⇒ 太寬鬆，約 47% 的遊走選上路；但候選 ETA 中位數 25 秒
      //       ≫ 當時的固定 8 秒窗 ⇒ **根本到不了**，純粹離線走路，
      //       推塔顯著掉 2.50（同權重表下舊模型只有 +0.06）
      //     · `eta/16`、−0.40 ⇒ 遠路被排除，但 comms 的作用面**只有視野外的候選** ⇒
      //       可達候選只剩相鄰那一路，「目標選擇」無選擇可做，comms 失去決策面
      //     · 最終：改成**承諾到抵達為止**（見下方 `dur`），遠路真的到得了
      //       ⇒ ETA 回到「離線成本」（走越久越貴），不再是可達性否決。
      const etaN = clamp(eta / (R.roamEtaRef ?? 30), 0, 1);
      //  已有隊友前往同一路：中性視為重複（扣分），leadership 高 ⇒ 協同（加分）。
      const dup = alive.some((q) => q.side === p.side && q !== p && q !== mate &&
        q.role !== "sup" && q.lane !== lane && q.fsm === "ROAM" &&
        dist(q.pos, tgt) < dist(p.pos, tgt));
      const dupTerm = dup ? (-0.30 + 4 * follow) : 0;

      const vTrue =
        0.35 * fightNow + 0.30 * numAdv + 0.25 * foeWeak +
        0.20 * allyRisk + 0.15 * objNear - 0.40 * etaN + dupTerm;

      //  ⚠ 資訊品質決定「挑得準不準」，**不是**「去不去」。
      //    第一版寫成 `v = conf * vTrue`，等於低 comms 把所有候選一起壓低
      //    ⇒ 直接變成「不出門」（實測出發 3.03 vs 6.44），量與質再次糾纏，
      //    空手數只是跟著出門數走。
      //    改為往先驗收縮：看得見的候選保留真值，看不見的被拉回中位
      //    ⇒ 出門次數大致不變，但低 comms 只能依賴自己看得到的那些，
      //      會系統性地挑到次佳目標。這才是「資訊共享」的語意。
      const prior = R.roamGate ?? 0.15;
      const v = prior + conf * (vTrue - prior);

      //  停留時間＝走得到＋到場後還有事做（規格 §2-B：「不是固定 8 秒」）。
      //  固定 8 秒時遠路必然白走；承諾到抵達為止，遠路才有意義，
      //  途中的 6 秒重評仍可隨時取消 ⇒ 不會變成「無腦離線 30 秒」。
      const dur = clamp(eta + (R.roamDur ?? 8), R.roamDur ?? 8, R.roamDurMax ?? 30);

      if (!best || v > best.v) best = { lane, v, dur };
    }

    //  出發門檻：decision 高 ⇒ 更挑（門檻拉高）⇒ 明顯不值得的不去。
    const gate = clamp((R.roamGate ?? 0.30) * (1 + (M.roamGateAdj ?? 0)), 0.05, 0.90);
    return best && best.v >= gate ? best : null;
  }

  /** 目標（龍/巴龍）參與判定：窗開著才會有人去；打野/輔助必去、其他人吃 knob。 */
  _objJoinV3(p, key, K, M) {
    const R = this.rules;
    if (this.t < p.reengageAt || this._recentDeathsV3(p) >= 2) return false;
    if (p.role === "jungle" || p.role === "sup") return true;   // 打野控目標、輔助佔視野
    if (this.t >= p.objEvalT) {
      p.objEvalT = this.t + R.joinEvalPeriod;
      //  Milestone H：英雄定位的目標集結傾向（同樣只在有偏移時才夾，保持中性）。
      const hObj = this._heroMod(p)?.objAdj ?? 0;
      const base = this._joinChance(K, this._pitOf(key), M);
      const c = hObj ? clamp(base + hObj, 0.02, 0.98) : base;
      p.objGo = (K ? this.rng2() : this.rng()) < c;
    }
    //  v20 ③：回應了物件呼叫 ⇒ 去（兵線還在身邊的對線者例外：先清線）。
    if (!p.objGo && R.teamCallV20 && p.callV20?.type === "objective" && this.t < p.callV20.until &&
        !(R.waveFirstV20 && this._waveBusyV20(p))) return true;
    return p.objGo;
  }
  /** v20 ⑤：本隊對龍／巴龍的評估分數（只用看得見的資訊）。回傳最高者 { key, v } 或 null。 */
  _objectiveEvalV20(side) {
    const K = this.tacticOn ? this.director.knobs(side) : null;
    const mine = this.players.filter((q) => !q.dead && q.side === side);
    const theirs = this.players.filter((q) => !q.dead && q.side !== side);
    const alive = this.players.filter((q) => !q.dead);
    const avgHp = (a) => (a.length ? a.reduce((s, q) => s + q.hp / q.maxHp, 0) / a.length : 0);
    const jg = this.players.find((q) => q.side === side && q.role === "jungle");
    let best = null;
    for (const k of ["dragon", "baron"]) {
      const n = this.neutrals[k];
      if (!n?.alive) continue;
      const ch0 = K ? (k === "baron" ? K.baronJoin : K.dragonJoin) : 0.6;
      let v = ch0 + (this._objStakesOn() ? this._objectiveUrgency(side, k) : 0);
      v += (mine.length - theirs.length) * 0.15 + (avgHp(mine) - avgHp(theirs)) * 0.4;
      const nearMine = mine.filter((q) => dist(q.pos, n.pos) <= 45).length;
      const nearSeen = theirs.filter((q) => dist(q.pos, n.pos) <= 45 && this._seenV20(side, q, alive)).length;
      v += (nearMine - nearSeen) * 0.05;
      if (!jg || jg.dead) v -= 0.2;
      else if (this.spellsOn && jg.sp?.d?.id === "smite" && this.t >= jg.sp.d.readyAt) v += 0.08;
      if (this.heroSkillsOn) v += mine.filter((q) => (q.heroSkillLevels?.R ?? 1) >= 1 && this.t >= (q.heroSkillReadyAt?.R ?? 0)).length * 0.02;
      if (k === "baron" && mine.length < 4 && mine.length <= theirs.length) v -= 0.4;
      if (n.hp < n.maxHp) v += 0.2;   // 已經有人在打：保護／搶
      if (!best || v > best.v) best = { key: k, v };
    }
    return best;
  }
  /**
   * Milestone F：主動權窗的「攻城」分支是否適用於這名英雄。
   * 條件刻意保守：窗要開著、目標塔還在、血量夠、不是剛復活、也不在追擊中。
   * 血量不足的人**不跟進**（走既有回城／撤退路徑）——贏了團戰不該接著送人頭。
   */
  _initiativeSiegeV3(p) {
    const T = this.fsm3?.[p.side];
    if (!T || T.initKind !== "siege" || this.t >= T.initUntil) return false;
    const tw = this.towers[T.initTarget];
    if (!tw || tw.hp <= 0) { T.initKind = null; T.initTarget = null; return false; }
    if (p.dead || p.retreating || p.recallT > 0) return false;
    if (p.fsm === "RETURN" || p.fsm === "RESPAWN") return false;
    //  v19 P0-3：收尾窗裡誰跟進，看各自的風險傾向（謹慎的人血量要更健康才上；積極的人殘一點也上）。
    const hpMin = this.rules.initiativeHpMin +
      (this.rules.winConditionV19 && T.winCond ? this._riskV19(p) * (this.rules.winCondHpRiskK ?? 0.6) : 0);
    if (p.hp / p.maxHp < hpMin) return false;
    return true;
  }
  /**
   * Tactical AI Phase 1（v19）：攻城窗的 canonical siege target——**唯一**來源。
   * 英雄這一 tick 的行動是「圍攻」（主動權攻城窗，含勝利條件收尾窗）且窗目標塔還在 ⇒ 回傳那座塔；否則 null
   * （呼叫端退回自己這一路的前線建築）。塔區進塔判斷（M1.7 ②）與實際建築攻擊（_combatStep）都只讀這裡。
   */
  _siegeTargetV19(p, st) {
    if (!this.rules.winConditionV19 || st !== "圍攻") return null;
    const T = this.fsm3?.[p.side];
    if (!T || T.initKind !== "siege") return null;
    const tw = this.towers[T.initTarget];
    return tw && tw.hp > 0 ? tw : null;
  }
  /**
   * Tactical AI Phase 1（v19）P0-3：勝利條件是否成立。
   * 敵方任一路高地已破（`_laneBreached`，超級兵已在路上）、我方存活 ≥ winCondMinAlive 且不少於對方
   * ⇒ 回傳 { lane, targetKey }（收尾的前線建築）。決定性、不擲骰；路線順序固定 mid → top → bot。
   */
  _winConditionV19(side) {
    const R = this.rules;
    const lanes = ["mid", "top", "bot"].filter((ln) => this._laneBreached(side, ln));
    if (!lanes.length) return null;
    let us = 0, them = 0;
    for (const q of this.players) if (!q.dead) { if (q.side === side) us++; else them++; }
    if (us < (R.winCondMinAlive ?? 3) || us < them) return null;
    //  只有「推得動」才壓過物件：人數優勢 ≥ winCondLeadMin，或目標建築旁已有己方兵線（超級兵到了）。
    //  人數相等又沒兵線 ⇒ 門牙塔有守軍時英雄扣不到血（兵線閘門＋守軍人數規則）⇒ 照常走物件決策
    //  （實測 n=1000：沒有這一條時雙方高地都破的局面會在門牙塔前空耗，最長 39.3 分）。
    const lead = us - them >= (R.winCondLeadMin ?? 1);
    for (const lane of lanes) {
      const tw = this.frontStructure(side, lane);
      if (!tw || tw.hp <= 0) continue;
      if (!lead && !this._hasWaveAtStructure(side, tw)) continue;
      const targetKey = Object.keys(this.towers).find((k) => this.towers[k] === tw);
      if (targetKey) return { lane, targetKey };
    }
    return null;
  }
  /** 追擊維持判定：對象死亡/超時/拉開距離/離錨點太遠/血量回升 ⇒ 放棄。 */
  _chaseAliveV3(p, alive = null) {
    const R = this.rules;
    if (!p.chaseId) return null;
    //  戰鬥可信度：明顯打不贏就放棄追擊（人數劣勢／殘血／沒有退路／可能被夾擊）。
    //  ⚠ 只會放棄，不會產生新的追擊；未啟用 `riskAssess` ⇒ 完全短路，逐值不變。
    if (alive && this._shouldDropChaseV18(p, alive)) {
      p.chaseId = null; p.chaseDropped = (p.chaseDropped ?? 0) + 1; return null;
    }
    const foe = this.players.find((q) => q.id === p.chaseId);
    if (!foe || foe.dead || this.t > p.chaseUntil ||
        dist(p.pos, foe.pos) > R.chaseGiveUpDist ||
        (p.chaseFrom && dist(p.pos, p.chaseFrom) > R.chaseLeash) ||
        foe.hp > foe.maxHp * R.chaseHpMax * 1.3) { p.chaseId = null; return null; }
    return foe;
  }
  /** 追擊取得：貼身、殘血、正在逃的敵人 ⇒ 進入 CHASE（有時間/距離上限）。 */
  _tryChaseV3(p, alive) {
    const R = this.rules;
    if (p.retreating || this.t < p.reengageAt || p.hp < p.maxHp * 0.4) return null;
    let best = null, bd = R.chaseTriggerDist;
    for (const q of alive) {
      if (q.side === p.side || q.dead || this._heroSkillStealthed(q) || !q.retreating) continue;
      if (q.hp > q.maxHp * R.chaseHpMax) continue;
      const dd = dist(p.pos, q.pos);
      if (dd < bd) { bd = dd; best = q; }
    }
    //  v20 ④：看到殘血不一定追——估不出擊殺就放（被呼叫集火同一個目標的人照追）。
    if (best && R.chaseKillableV20 && !(p.callV20?.targetId === best.id && this.t < p.callV20.until) &&
        !this._chaseKillableV20(p, best, alive)) {
      this.tacStatsV20[p.side].chaseDeclined++;
      return null;
    }
    if (best) { p.chaseId = best.id; p.chaseUntil = this.t + R.chaseMaxT; p.chaseFrom = { ...p.pos }; }
    return best;
  }
  /**
   * Milestone D-fix2：v3 局部戰鬥決策。
   *
   * 呼叫端會先替所有存活英雄建立 decisionPlan，再開始移動，因此雙方讀到的是同一份
   * 凍結位置。此函式不抽 rng、不寫傷害，只把可解釋的移動意圖記在英雄自己身上。
   */
  _combatDecisionV3(p, alive) {
    const R = this.rules;
    const awareness = R.decisionAwareness;
    const hpRatio = clamp(p.hp / p.maxHp, 0, 1);
    const I = this._tidOf(p.side);   // Tactical Identity（null ⇒ 原式）
    const enemyAwareness = alive
      .filter((q) => q.side !== p.side && !q.dead && !this._heroSkillStealthed(q) && dist(q.pos, p.pos) <= awareness)
      .map((q) => ({ q, d: dist(q.pos, p.pos) }));
    //  Milestone H：英雄定位影響**目標選擇**——刺客更看殘血、坦克更看誰擋在前面。
    //    只改排序權重，不改可選目標集合、不改傷害。
    const H = this._heroMod(p);
    const lowHpWeight = 5 + (H?.focusLowHp ?? 0) * 10;
    const foes = enemyAwareness
      // 只對已進入實際攻擊／貼身圈的敵人改寫路線；14 單位 awareness 仍用於
      // 人數與支援風險，但不再把遠方敵人當磁鐵，避免過早聚團。
      .filter(({ d }) => d <= R.decisionContact)
      .sort((a, b) => {
        const av = (1 - a.q.hp / a.q.maxHp) * lowHpWeight + (a.q.role === "adc" || a.q.role === "mid" ? 0.25 : 0) - a.d * 0.05;
        const bv = (1 - b.q.hp / b.q.maxHp) * lowHpWeight + (b.q.role === "adc" || b.q.role === "mid" ? 0.25 : 0) - b.d * 0.05;
        return bv - av || a.q.id.localeCompare(b.q.id);
      });
    const allies = alive.filter((q) => q.side === p.side && !q.dead && dist(q.pos, p.pos) <= awareness);
    const target = foes[0]?.q ?? null;
    const targetDist = foes[0]?.d ?? Infinity;
    const targetHp = target ? clamp(target.hp / target.maxHp, 0, 1) : 1;
    // D-fix3：人數比較採同一個「可在短時間加入交戰」半徑。D-fix2 舊版把
    // 14 單位內盟友全算進來，卻只算 9 單位內敵人，會高估支援、產生不合理硬開。
    const combatRadius = R.decisionContact + 2;
    const alliesN = allies.filter((q) => dist(q.pos, p.pos) <= combatRadius).length;
    const foesN = enemyAwareness.filter(({ d }) => d <= combatRadius).length;

    let enemyTower = null, towerDist = Infinity;
    for (const tw of Object.values(this.towers)) {
      if (tw.side === p.side || tw.hp <= 0) continue;
      const dd = dist(p.pos, tw.pos);
      if (dd < towerDist) { towerDist = dd; enemyTower = tw; }
    }
    let hasWave = false;
    if (enemyTower) hasWave = this._hasWaveAtStructure(p.side, enemyTower);
    const inTowerRisk = !!enemyTower &&
      towerDist <= (R.towerSafetyV1 ? this.towerRange(enemyTower) : (R.towerAggroRange ?? 8)) + 2;
    const towerDefenders = enemyTower
      ? alive.filter((q) => q.side !== p.side && dist(q.pos, enemyTower.pos) < 11).length
      : 0;

    //  Milestone H：保護低血隊友原本綁死在 `role === "sup"`（席位），
    //    現在改由**英雄定位**也能取得（輔助定位的英雄不管坐哪一路都會護人）。
    const protective = p.role === "sup" || (H?.protectAdj ?? 0) >= 0.12;
    const lowAlly = protective
      ? allies
        .filter((q) => q !== p && q.hp / q.maxHp < (I ? I.protectHp : 0.55) &&
          enemyAwareness.some(({ q: foe }) => dist(foe.pos, q.pos) < awareness))
        //  Tactical Identity：carryPriority 指定的那一路隊友優先被保護（等效少 15% 血）。
        .sort((a, b) => (I?.protectRole
          ? (a.hp / a.maxHp - (a.role === I.protectRole ? 0.15 : 0)) - (b.hp / b.maxHp - (b.role === I.protectRole ? 0.15 : 0))
          : a.hp / a.maxHp - b.hp / b.maxHp) || a.id.localeCompare(b.id))[0] ?? null
      : null;
    const skillReady = p.atkCd <= 0.08;
    //  Milestone H：接戰意願＝席位基準 ＋ 英雄定位偏移（坦克戰士更願意開、
    //    射手法師更保守）。仍是分數層的加項，不碰傷害。
    const roleBias = (p.role === "top" || p.role === "jungle" ? 0.13 :
      p.role === "mid" ? 0.04 : p.role === "adc" ? -0.08 : -0.12) + (H?.engageAdj ?? 0);
    const nearbyObjective = ["dragon", "baron"]
      .map((key) => this.neutrals?.[key])
      .find((objective) => objective?.alive && dist(p.pos, objective.pos) <= 11) ?? null;
    // 高血量本身不是開戰理由：主要看「相對血量」與人數，才不會健康的 1v1
    // 一見面就固定互毆到死。滿血鏡像局通常拉扯；有血量／人數優勢才接戰。
    let score = (target ? (hpRatio - targetHp) * 0.9 : 0) +
      (hpRatio - 0.5) * 0.5 +
      (alliesN - foesN) * 0.42 +
      (target ? (1 - targetHp) * 0.65 : 0) +
      //  Milestone H：技能就緒的權重吃英雄定位（法師／刺客更依賴時機，
      //    坦克／輔助比較不看）。倍率有限幅，不改 CD 也不改傷害。
      roleBias + (skillReady ? 0.12 : -0.10) * (H?.skillWeight ?? 1) + (p.decisionTemper ?? 0);
    if (target) score -= Math.max(0, targetDist - 8) * 0.025;
    if (this.t < R.decisionEarlyT && target) score -= 0.14;
    if (this._teamBehindV3(p.side)) score -= 0.10;
    if (inTowerRisk && (!hasWave || towerDefenders >= alliesN)) score -= R.decisionTowerRisk;
    //  Tactical Identity：aggression 與分階段計畫 ⇒ 接戰分數偏移（只平移分數，不改傷害）。
    if (I) score += I.engageBias + I.phaseEngage[this._tidPhase()];
    //  moba-sim.v35 CombatDecision.v1 團戰決策：同一組 combatRadius 內的雙方，以血量 × 戰力比平移接戰分數（只平移分數，不改傷害）。
    if (this._combatDecisionV1?.sides[p.side] && !this._combatDecisionV1.ablate?.engage) {
      score += cdEngageBiasV35(allies.filter((q) => dist(q.pos, p.pos) <= combatRadius),
        enemyAwareness.filter(({ d }) => d <= combatRadius).map(({ q }) => q));
    }

    //  Milestone H：撤退門檻吃英雄定位（刺客／射手更早脫離、坦克撐得久一點）。
    //    ⚠ 只平移門檻，不改移速、不改傷害、不改復活時間。
    const retreatShift = H?.retreatAdj ?? 0;
    //  Tactical Identity：riskTolerance 平移保底撤退門檻（原本高風險戰術的 retreatAt 會被 0.28 吃掉）。
    const riskShift = I ? I.retreatFloorShift : 0;
    const emergencyRetreat = hpRatio < 0.28 + retreatShift + riskShift ||
      (hpRatio < 0.44 + retreatShift + riskShift && foesN > alliesN);
    // 無守軍時沿用既有 0.30× 單人拆塔效率，讓比賽仍能收尾；真正危險的
    // 「無兵線闖入有人守的塔」或殘血進塔才撤，不把所有推線都改成來回走。
    //  Tactical AI Phase 1（v19）P0-1：殘血門檻與塔區層同一套遲滯（不再是獨立的 0.45）——
    //  已在塔下且被允許的人用 exit 門檻、其餘用 enter 門檻，兩者都隨風險傾向平移。
    const hystTower = !!R.towerHysteresisV19;
    const fallbackHp = hystTower
      ? (enemyTower && p._towerIn === towerKeyV19(enemyTower) ? R.towerHpExit : R.towerHpEnter) + this._riskV19(p) * (R.towerHpRiskK ?? 0.5)
      : 0.45;
    const towerFallback = inTowerRisk &&
      ((!hasWave && towerDefenders > 0 && alliesN === 1) ||
       (!hasWave && towerDefenders > alliesN) || hpRatio < fallbackHp);
    //  safeRoute v2（v23 塔邊決策）：只記錄「撇開距離，這座塔現在有沒有讓我退的理由」，給塔邊承諾用（_towerEdgeHoldV23）。
    //  不改任何決策；層不存在 ⇒ 不寫。
    if (this._towerEdgeV23) p._fbV23 = enemyTower ? { tw: enemyTower,
      why: (!hasWave && towerDefenders > 0 && alliesN === 1) || (!hasWave && towerDefenders > alliesN) || hpRatio < fallbackHp } : null;
    //  safeRoute v3：另記這座塔的進塔血量門檻，給塔邊等待估計「回血要等多久」（_towerEdgeRedecideV23）。
    if (this._edgeRedecideV23 && p._fbV23) p._fbV23.hpNeed = fallbackHp;
    const cachedTargetAlive = !p.decisionTargetId ||
      alive.some((q) => q.id === p.decisionTargetId && !q.dead);
    const immediateContact = target && (!p.decisionTargetId || p.decisionAction === "LANE");
    //  v19：towerFallback 只在「進入」避塔時跳過決策鎖；已經在避塔（上一個決定就是 FALLBACK）
    //  ⇒ 照一般決策鎖承諾 decisionEvalPeriod，不再每 0.5 秒重判（舊式 LANE→SETUP→LANE 翻轉來源）。
    const fallbackBypass = towerFallback && !(hystTower && p.decisionAction === "FALLBACK");
    if (!emergencyRetreat && !fallbackBypass && !immediateContact &&
        this.t < p.decisionAt && cachedTargetAlive) {
      return {
        action: p.decisionAction, targetId: p.decisionTargetId,
        score: p.decisionScore, reasons: [...p.decisionReasons], fresh: false,
      };
    }

    let action = "LANE", decisionTarget = target;
    if (emergencyRetreat) {
      action = "RETREAT";
    } else if (towerFallback) {
      action = "FALLBACK";
      decisionTarget = enemyTower;
    } else if (target && foesN > alliesN && score <= R.decisionRetreatScore) {
      action = "RETREAT";
    } else if (lowAlly) {
      action = "SUPPORT";
      decisionTarget = lowAlly;
      if (I?.protectRole && lowAlly.role === I.protectRole) this.tidObs[p.side].protectCarry++;
    } else if (target && targetHp <= 0.40 && score >= 0.30 &&
               targetDist <= R.decisionContact &&
               // Milestone F：不追進敵塔射程。追殘血本身合理，但「追到塔下被塔
               //   打殘再被反殺」是白送——除非我方在該塔區有人數優勢。
               (!inTowerRisk || alliesN > towerDefenders + 1) &&
               // 打龍／巴龍時只追真正能立刻收掉的近身殘血，不為追人離開坑區。
               (!nearbyObjective || (targetHp <= 0.25 && targetDist <= 5))) {
      action = "PURSUE";
    } else if (target && score >= R.decisionEngageScore) {
      action = "ENGAGE";
    } else if (target) {
      action = "KITE";
    }
    //  Tactical AI Phase 2（v20）① Combat Intent：同一個決策同時決定走位（movement 分支）與出手（_combatStep）。
    let intent = null;
    if (R.combatIntentV20 && target && (action === "ENGAGE" || action === "KITE" || action === "PURSUE")) {
      intent = this._combatIntentV20(p, target, { score, alliesN, foesN, enemyAwareness, allies, inTowerRisk, hasWave, towerDefenders, enemyTower, action });
    }

    const reasons = [
      `hp:${Math.round(hpRatio * 100)}`,
      `numbers:${alliesN}:${foesN}`,
      `role:${p.role}`,
      skillReady ? "skill:ready" : "skill:cooling",
      `commit:${(p.decisionTemper ?? 0) >= 0 ? "+" : ""}${(p.decisionTemper ?? 0).toFixed(2)}`,
    ];
    if (target && targetHp <= 0.4) reasons.push("target:low");
    if (this.t < R.decisionEarlyT && target) reasons.push("phase:lane");
    if (towerFallback) reasons.push(hasWave ? "tower:defended" : "tower:no-wave");
    if (lowAlly) reasons.push(`ally:low:${lowAlly.id}`);
    if (nearbyObjective) reasons.push(`objective:${nearbyObjective.id}`);
    if (this._teamBehindV3(p.side)) reasons.push("team:behind");

    p.decisionAt = this.t + R.decisionEvalPeriod;
    p.decisionAction = action;
    p.decisionTargetId = decisionTarget?.id ?? null;
    p.decisionScore = Math.round(score * 100) / 100;
    p.decisionReasons = reasons;
    if (R.combatIntentV20) {
      const prev = p.intentV20;
      p.intentV20 = intent;
      if (intent) {
        reasons.push(`intent:${intent}`);
        if (intent !== prev) { p.intentSince = this.t; p.intentTradeT0 = this.t; }
      }
    }
    //  觀測（旗標關閉時以舊動作對應：ENGAGE／PURSUE＝All-in、KITE＝Kite）⇒ v19 對照可用同一支探針。
    const obsI = intent ?? (action === "ENGAGE" || action === "PURSUE" ? "ALLIN" : action === "KITE" ? "KITE" : null);
    const st = obsI ? this.tacStatsV20?.[p.side] : null;
    if (st) {
      st.intent[obsI] = (st.intent[obsI] ?? 0) + 1;
      if (immediateContact) { st.firstSight++; if (obsI === "ALLIN") st.firstSightAllIn++; }
      if (hpRatio < 0.4 && foesN >= alliesN && (obsI === "ALLIN" || obsI === "TRADE")) st.lowHpEngage++;
      const ps = (this.tacPersonaV20 ??= {})[p.id] ??= { n: 0, allin: 0, trade: 0, poke: 0, kite: 0 };
      ps.n++; ps[obsI.toLowerCase()]++;
    }
    return {
      action, targetId: p.decisionTargetId,
      score: p.decisionScore, reasons: [...reasons], fresh: true, intent,
    };
  }
  /**
   * Tactical AI Phase 2（v20）① Combat Intent。回傳 ALLIN／TRADE／POKE／KITE（皆決定性）。
   *   分數＝既有接戰分數 ＋ 等級／經濟差 ＋ R 與閃現是否在手（雙方）＋ 援軍（14 內但不在交戰圈的隊友 − 敵人）
   *        ＋ 退路（身後自家塔近 ⇒ 敢打；人在敵塔下沒兵線 ⇒ 扣）。
   *   門檻吃風險傾向：積極（risk < 0）門檻低 ⇒ 更早 All-in；謹慎的人多用 Trade／Poke。
   */
  _combatIntentV20(p, target, c) {
    const R = this.rules;
    const ready = (q, slot) => (q.heroSkillLevels?.[slot] ?? 1) >= 1 && this.t >= (q.heroSkillReadyAt?.[slot] ?? 0);
    const flashUp = (q) => !!(this.spellsOn && q.sp?.f && this.t >= q.sp.f.readyAt);
    let s = c.score;
    s += clamp((p.mlv ?? p.lv ?? 1) - (target.mlv ?? target.lv ?? 1), -3, 3) * 0.06;
    s += clamp(((p.gold ?? 0) - (target.gold ?? 0)) / 1500, -1, 1) * 0.08;
    if (this.heroSkillsOn) {
      s += (ready(p, "R") ? 0.14 : 0) - (ready(target, "R") ? 0.10 : 0);
      const basics = ["Q", "W", "E"].filter((k) => ready(p, k)).length;
      s += (basics - 1.5) * 0.05;
    }
    s += (flashUp(p) ? 0.05 : 0) - (flashUp(target) ? 0.07 : 0);
    const cr = R.decisionContact + 2;
    const reinf = c.allies.filter((q) => dist(q.pos, p.pos) > cr).length -
      c.enemyAwareness.filter(({ d }) => d > cr).length;
    s += clamp(reinf, -2, 2) * 0.10;
    let ownTower = Infinity;
    for (const tw of Object.values(this.towers)) if (tw.side === p.side && tw.hp > 0) ownTower = Math.min(ownTower, dist(p.pos, tw.pos));
    if (ownTower <= 14) s += 0.08;
    if (c.inTowerRisk && !c.hasWave) s -= 0.15;
    if (R.teamCallV20) {
      const call = p.callV20 && this.t < p.callV20.until ? p.callV20 : null;
      if (call && (call.targetId === target.id || (call.type === "gank" && call.lane === target.lane))) s += 0.2;
      if (this.t < (p.callRetreatUntil ?? 0)) s -= 0.35;
    }
    const risk = this._riskV19(p);
    const shift = risk * (R.intentAggrK ?? 1);
    const tHp = target.hp / target.maxHp;
    const myHp = p.hp / p.maxHp;
    //  殘血、人數不佔優、對方血比我多 ⇒ 不開（最多 Poke／Kite）——低血量不合理開戰的主要來源。
    const badSpot = myHp < 0.4 && c.foesN >= c.alliesN && tHp >= myHp - 0.05;
    if (c.action === "PURSUE" && tHp <= 0.3 && !badSpot) return "ALLIN";
    if (badSpot) s = Math.min(s, R.intentTradeAt + shift - 0.01);
    if (s >= R.intentAllInAt + shift && c.foesN <= c.alliesN + 1) return "ALLIN";
    if (s >= R.intentTradeAt + shift) return "TRADE";
    const ranged = this._engageRange(p) >=(R.intentRangedMin ?? 6);
    if (ranged && s >= R.intentTradeAt + shift - R.intentPokeBand) return "POKE";
    return "KITE";
  }
  /** v20：Trade 的換血節奏——交手 tradeSec 後退開 tradeOutSec，循環。 */
  _tradeOutV20(p) {
    if (p.intentV20 !== "TRADE") return false;
    const R = this.rules, cyc = R.tradeSec + R.tradeOutSec;
    return ((this.t - (p.intentTradeT0 ?? this.t)) % cyc) >= R.tradeSec;
  }
  /** v20 ②：這名對線英雄身邊（攻擊距離 ＋ waveBusyR）還有敵方小兵 ⇒ 兵線還沒處理。打野一律 false。 */
  _waveBusyV20(p) {
    if (p.role === "jungle" || !this.lanes?.[p.lane]) return false;
    const key = p.side === "blue" ? "rm" : "bm";
    const r = this._engageRange(p) + (this.rules.waveBusyR ?? 5);
    return this.lanes[p.lane][key].some((m) => m.hp > 0 && dist(this._minionPos(p.lane, m), p.pos) <= r);
  }
  /** v20：敵方英雄是否被我方看見（任一隊友 16 內）——Team Call／Gank 評估只用看得見的資訊。 */
  _seenV20(side, q, alive) {
    return !this._heroSkillStealthed(q) && alive.some((a) => a.side === side && !a.dead && dist(a.pos, q.pos) <= 16);
  }
  /** v20 ②：可以打斷「先處理兵線」的高價值情境：救人、夾擊、物件、有人呼叫。 */
  _highValueV20(p, hot, alive) {
    const T = this.fsm3?.[p.side];
    if (T?.objGo && this.neutrals?.[T.objKey]?.alive && dist(this.neutrals[T.objKey].pos, hot) < 20) return "objective";
    if (alive.some((q) => q.side === p.side && q !== p && dist(q.pos, hot) < 14 && q.hp / q.maxHp < 0.4)) return "rescue";
    const foes = alive.filter((q) => q.side !== p.side && dist(q.pos, hot) < 14);
    if (foes.length && alive.filter((q) => q.side === p.side && q !== p && dist(q.pos, hot) < 14).length >= 2 &&
        foes.length <= 2) return "pincer";
    if (this.rules.teamCallV20 && this._callForV20(p, alive)) return "call";
    return null;
  }
  /**
   * v20 ③ Team Call：發出。只用看得見的資訊；同隊同類同目標 callDedupSec 內不重發。
   *   focus  ＝ 有人 All-in 某個目標；lowhp ＝ 看得到的敵人 ≤ 30% 血；retreat ＝ 有人在人數劣勢撤退。
   *   gank   ＝ 由打野出發時呼叫（_gankPickV20）。
   */
  _issueCallV20(side, type, from, pos, targetId = null, lane = null) {
    const R = this.rules, L = this.callsV20[side];
    if (L.some((c) => c.type === type && c.targetId === targetId && c.lane === lane && this.t - c.t < R.callDedupSec)) return null;
    //  同隊同類呼叫冷卻（不分目標）：避免每次有人強開就喊一次——人類隊伍不會每幾秒就喊集火。
    const last = this._callLastV20[side];
    if (this.t - (last[type] ?? -Infinity) < (R.callTypeCdSec?.[type] ?? 0)) return null;
    last[type] = this.t;
    const c = { type, from: from.id, pos: { x: pos.x, y: pos.y }, targetId, lane, t: this.t, until: this.t + (R.callDur?.[type] ?? 5), answered: [], declined: [] };
    L.push(c);
    if (L.length > 12) L.shift();
    const st = this.tacStatsV20[side];
    st.callIssued[type] = (st.callIssued[type] ?? 0) + 1;
    return c;
  }
  _teamCallsV20(alive, decisionPlans) {
    for (const side of ["blue", "red"]) {
      const mine = alive.filter((q) => q.side === side);
      for (const p of mine) {
        const d = decisionPlans.get(p.id);
        if (!d) continue;
        if (d.intent === "ALLIN" && d.targetId) {
          const tq = alive.find((q) => q.id === d.targetId);
          if (tq) this._issueCallV20(side, "focus", p, tq.pos, tq.id);
        }
        if (d.action === "RETREAT" && d.fresh) {
          const foes = alive.filter((q) => q.side !== side && dist(q.pos, p.pos) < 14).length;
          if (foes >= 2) this._issueCallV20(side, "retreat", p, p.pos);
        }
      }
      for (const q of alive) {
        if (q.side === side || q.hp > q.maxHp * 0.3 || !this._seenV20(side, q, alive)) continue;
        let caller = null, bd = Infinity;
        for (const a of mine) { const dd = dist(a.pos, q.pos); if (dd < bd) { bd = dd; caller = a; } }
        if (caller) this._issueCallV20(side, "lowhp", caller, q.pos, q.id);
      }
      this.callsV20[side] = this.callsV20[side].filter((c) => this.t < c.until);
      //  回應：每個收得到（callRange 內）的隊友對每個新呼叫只決定一次（決定性）。
      for (const c of this.callsV20[side]) {
        for (const p of mine) {
          if (p.id === c.from || c.answered.includes(p.id) || c.declined.includes(p.id)) continue;
          if (dist(p.pos, c.pos) > (this.rules.callRange?.[c.type] ?? 25)) continue;
          if (c.type === "gank" && p.lane !== c.lane) continue;
          const ok = this._answerCallV20(p, c, alive);
          (ok ? c.answered : c.declined).push(p.id);
          const st = this.tacStatsV20[side];
          if (ok) { st.callAnswered++; if (c.type !== "retreat") p.callV20 = c; else p.callRetreatUntil = c.until; }
          else st.callDeclined++;
        }
      }
    }
  }
  /** 回應分數：距離、定位、兵線、血量 ＋ 溝通（roamInfoAdj）、配合（commitAdj）、叫的人的領導（roamFollowAdj）、
   *  決策（roamGateAdj）、個性（風險傾向）。全部決定性。 */
  _answerCallV20(p, c, alive) {
    const M = this._mod(p), caller = this.players.find((q) => q.id === c.from);
    const Mc = caller ? this._mod(caller) : null;
    const range = this.rules.callRange?.[c.type] ?? 25;
    const hp = p.hp / p.maxHp;
    if (p.retreating || p.dead) return false;
    let s = 0.55 - dist(p.pos, c.pos) / range * 0.35;
    s += (M?.roamInfoAdj ?? 0) * 0.4 + (M?.commitAdj ?? 0) * 0.4 + (Mc?.roamFollowAdj ?? 0) * 0.6;
    const risk = this._riskV19(p);
    if (c.type === "retreat") return s + risk * 1.0 + (hp < 0.6 ? 0.2 : 0) + (M?.roamGateAdj ?? 0) >= 0.4;
    s += (hp - 0.55) * 0.6 - risk * 0.8;
    if (c.type === "lowhp" || c.type === "focus") {
      const tq = alive.find((q) => q.id === c.targetId);
      if (!tq) return false;
      if (p.role === "jungle" || p.role === "sup" || p.role === "top") s += 0.08;
      const foes = alive.filter((q) => q.side !== p.side && dist(q.pos, c.pos) < 14).length;
      const allies = alive.filter((q) => q.side === p.side && dist(q.pos, c.pos) < 14).length + 1;
      s += (allies - foes) * 0.12;
      if (this._waveBusyV20(p) && dist(p.pos, c.pos) > 14) s -= 0.15;
    }
    if (c.type === "gank") s += this._waveBusyV20(p) ? 0.1 : 0.2;   // 被抓的那一路：守住兵線、等打野
    return s >= 0.5;
  }
  /** 這名英雄身上仍有效的呼叫（回應過的）。 */
  _callForV20(p, alive) {
    const c = p.callV20;
    if (!c || this.t >= c.until) return null;
    if (c.targetId && !alive.some((q) => q.id === c.targetId && !q.dead)) return null;
    return c;
  }
  /**
   * v20 ④ Gank 選路：以看得見的資訊評分，分數不夠就不出發（gankRecheckSec 後再看）。
   *   ＋ 敵方對線英雄殘血、壓線（離自家塔遠）、我方對線者在場且健康、Gank 偏好權重；
   *   － 敵方多人／敵方打野在附近、距離遠。積極的打野門檻低。
   *   focus（C5R 強邊，只在 knobs 帶 gankFocusLane 的時期傳入）：那一路再加 gankFocusAdd × 0.2（gankFocusAdd 已是正規化後的增量），其他路不變。
   */
  _gankPickV20(p, alive, w, focus = null) {
    const R = this.rules;
    const wmax = Math.max(w.top, w.mid, w.bot) || 1;
    let best = null;
    for (const lane of ["top", "mid", "bot"]) {
      const laners = alive.filter((q) => q.side !== p.side && q.lane === lane && q.role !== "jungle" && this._seenV20(p.side, q, alive));
      if (!laners.length) continue;
      const mine = alive.filter((q) => q.side === p.side && q.lane === lane && q.role !== "jungle");
      const center = laners[0].pos;
      let s = (w[lane] / wmax) * 0.2;
      if (focus && focus.gankFocusLane === lane) s += focus.gankFocusAdd * 0.2;
      s += Math.max(...laners.map((q) => 1 - q.hp / q.maxHp)) * 0.6;
      const ownTw = this.frontTower(p.side, lane);   // 敵方在這路的前線塔
      if (ownTw && Math.min(...laners.map((q) => dist(q.pos, ownTw.pos))) > 22) s += 0.3;
      const mineNear = mine.filter((q) => dist(q.pos, center) < 18 && q.hp / q.maxHp >= 0.45).length;
      s += mineNear ? 0.25 : -0.3;
      s -= Math.max(0, laners.length - mine.length) * 0.3;
      if (alive.some((q) => q.side !== p.side && q.role === "jungle" && dist(q.pos, center) < 25 && this._seenV20(p.side, q, alive))) s -= 0.3;
      s -= dist(p.pos, center) / 250;
      s += -this._riskV19(p) * 0.6 + (this._mod(p)?.roamGateAdj ?? 0);
      if (!best || s > best.s) best = { lane, s, pos: center };
    }
    return best && best.s >= R.gankMinScore ? best : null;
  }
  /** v20：記錄一次 Gank 出發（觀測），評分出發時對該路發 gank 呼叫。 */
  _gankStartV20(p, lane, pick, alive) {
    const ts = this.tacStatsV20[p.side];
    ts.gankStart++; ts.gankStartT.push(Math.round(this.t));
    p._gankV20 = { lane, until: this.t + 20, done: false };
    if (pick && this.rules.teamCallV20) this._issueCallV20(p.side, "gank", p, pick.pos, null, lane);
  }
  /** v20 ④ 追擊前估擊殺機率：附近隊友 DPS × 對方逃回塔下的時間 ≥ 剩餘血量（對方閃現在手 ⇒ 要多 25%）。 */
  _chaseKillableV20(p, q, alive) {
    let tw = null, td = Infinity;
    for (const t of Object.values(this.towers)) if (t.side === q.side && t.hp > 0) { const d = dist(q.pos, t.pos); if (d < td) { td = d; tw = t; } }
    const escT = tw ? Math.max(0, td - this.towerRange(tw)) / 5 : 8;
    let dps = 0;
    for (const a of alive) if (a.side === p.side && dist(a.pos, q.pos) <= this._engageRange(a) + 6) dps += this._heroDpsEst(a);
    const need = q.hp * (1 + Math.max(0, this._riskV19(p)) * 0.8) * (this.spellsOn && q.sp?.f && this.t >= q.sp.f.readyAt ? 1.25 : 1);
    //  追擊窗內根本逃不回塔下 ⇒ 追（既有的超時／拉開距離／錨點 leash 仍會收手）；只有逃得掉時才比傷害。
    const maxT = this.rules.chaseMaxT ?? 6;
    if (escT >= maxT) return true;
    return dps * (escT + 0.8) >= need;
  }
  /** 打野的下一個農怪目標：自家野區最近的存活營地。 */
  _nextCampV3(p) {
    if (!this.neutrals) return null;
    //  ── M1.7：打野路線有明確優先序，不再「只挑最近的」──────────────────
    //  舊寫法是純粹的最近營地。實測 20 個 seed-side：**第一個吃到的營地是 Buff 的
    //  比例 0%**、只有 4 個曾經吃到 Buff、第一次吃到平均已經 13.9 分鐘。
    //  Buff 是打野的核心收益，開局與重生後都應該先拿。
    //  路線仍**可中斷**：Gank／會戰／回防的分支都排在呼叫這裡之前，
    //  而且這裡每次都重新評估（沒有鎖死的巡邏佇列）。
    if (this.rules.decisionV17) {
      const mine = this.neutrals.camps.filter((c) => c.alive && c.side === p.side);
      if (!mine.length) return null;
      //  v36（jungleCamp "v3"）：打到一半的營地先打完——還有被自己打傷、活著的小怪。剛重生的 Buff 營等一下再拿。
      const begun = this._coreV36?.finishCamp ? mine.filter((c) => c.members.some((m) => m.alive && m.participants.has(p.id))) : [];
      const buff = begun.length ? begun : mine.filter((c) => c.type === "buff");
      //  ① Buff 營優先（多座就取最近的）；v36 有打到一半的 ⇒ 那一座
      if (buff.length) {
        return buff.reduce((b, c) => (dist(p.pos, c.pos) < dist(p.pos, b.pos) ? c : b));
      }
      //  ② Buff 都被吃掉了 ⇒ 一般營地取最近，並以 id 破平手（決定性）
      return mine.slice().sort((a, b) =>
        dist(p.pos, a.pos) - dist(p.pos, b.pos) || String(a.id).localeCompare(String(b.id)))[0];
    }
    let best = null, bd = Infinity;
    for (const c of this.neutrals.camps) {
      if (!c.alive || c.side !== p.side) continue;
      const dd = dist(p.pos, c.pos);
      if (dd < bd) { bd = dd; best = c; }
    }
    return best;
  }
  /**
   * M1.7：這座敵方塔的「危險程度」與是否允許塔下作戰。
   *
   * 判準（全部是引擎當下的真實狀態，不用計時器掩蓋）：
   *   · 己方兵線在塔邊 ⇒ 有兵扛塔傷，可以壓
   *   · 血量足夠（`diveMinHp`）
   *   · 連續吃塔的發數還沒超過 `diveMaxShots`（塔會越打越痛，towerLockRamp）
   *   · 有明確擊殺機會（射程內有殘血敵人）
   * 四項不同時成立就必須退出塔區。實測舊行為：塔下停留 ≥5 秒的 42 段平均掉血
   * **52.9pp**，最長一段 75 秒——不是「有計畫的越塔」，是沒有退出條件。
   */
  /**
   * M1.7：這一次「站著不動」是否**合法**。回傳理由字串；`null` = 不合法，必須再任務。
   * 合法清單由產品定義：等兵線／埋伏／回城／防守／集合／短暫冷卻。
   */
  /**
   * feature/moba-combat-polish-r2（objIdleFixV1）：打龍／巴龍的站位點。
   * 舊行為五個人都走向**同一個**坑中心 ⇒ 擠在一起被避碰推開、再走回中心 ⇒ 來回抖動，
   * 而且英雄站進 boss 模型裡。改成依隊伍順序分布在坑周圍（半徑 3.2，仍在 < 9 的傷害距離內）。
   * 決定性、不擲骰；投影到可走區，投影失敗就退回坑中心（與舊行為相同）。只在 hero skills 開啟時使用。
   */
  /**
   * Objective Layout Variant（moba-sim.v16；契約見 platform/contracts/objectiveLayout.js）。
   * 由 Match config 在**開局、第一個 tick 之前**呼叫一次；開場後呼叫一律無效（整場不換坑）。
   * STANDARD（預設，含從未呼叫）⇒ `_pitOf` 回傳原本的 PITS 物件參照 ⇒ 與舊版逐位元相同。
   * @returns {boolean} 是否生效
   */
  configureObjectiveLayout(layout) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.configureObjectiveLayout(...arguments));   // C2 det.v2
    if (this.t > 0) return false;
    this._layoutConfigured = true;
    this.objectiveLayout = normalizeObjectiveLayout(layout);
    this._objPits = this.objectiveLayout === OBJECTIVE_LAYOUT.STANDARD ? null : objectivePitsFor(this.objectiveLayout);
    if (this.neutrals) {
      for (const key of ["dragon", "baron"]) {
        const o = this.neutrals[key], p = this._pitOf(key);
        o.homePos.x = p.x; o.homePos.y = p.y; o.pos.x = p.x; o.pos.y = p.y;
      }
    }
    return true;
  }

  /** 大型物件在本場的坑位（AI、站位、戰況判斷一律經這裡；不得直接讀 PITS[key]）。 */
  _pitOf(key) {
    return this._objPits ? this._objPits[key] : PITS[key];
  }

  _objectiveStandSpot(p, key) {
    const pit = this._pitOf(key);
    const mates = this.players.filter((q) => q.side === p.side);
    const idx = Math.max(0, mates.indexOf(p));
    const ang = (idx / Math.max(1, mates.length)) * Math.PI * 2 + (p.side === "blue" ? Math.PI * 0.75 : -Math.PI * 0.25);
    const r = this.rules.objStandRadius ?? 3.2;
    const spot = projectToWalkable(pit.x + this._cos(ang) * r, pit.y + this._sin(ang) * r, HERO_RADIUS, null);
    return spot && Number.isFinite(spot.x) ? { x: spot.x, y: spot.y } : pit;
  }
  _idleReasonV17(p, st, effLane, alive) {
    const R = this.rules;
    if (p.recallT > 0 || st === "回城" || st === "回城中") return "回城";
    if (dist(p.pos, FOUNTAIN[p.side]) < 12) return "泉水補給";
    if (st === "回防") return "防守";
    //  feature/moba-combat-polish-r2（objIdleFixV1）：站在坑邊打龍／巴龍是**正在工作**，不是發呆。
    //  舊清單沒有這一項 ⇒ 英雄一抵達坑中心就被改派去線上、下一 tick 又被決策拉回坑 ⇒
    //  每 0.5 秒來回一次、朝向每次反轉 180°（畫面上的「打大型物件時搖晃」）。
    //  條件與龍／巴龍的傷害判定一致（活著、< 9）。只在 hero skills 開啟時生效（同 v10 慣例）⇒ skill-off 串流逐位元不變。
    if (R.objIdleFixV1 && this.heroSkillsOn && p.fsm === "OBJECTIVE" && this.neutrals) {
      const key = this.fsm3?.[p.side]?.objKey;
      const o = key ? this.neutrals[key] : null;
      if (o?.alive && dist(p.pos, o.pos) < 9) return "打目標";
    }
    //  v36（TD-122）：站在自己打到一半的營地裡＝正在清野，不是發呆。以前只有下面的「短暫冷卻」擋著：野怪那一下被補血蓋過，人就被派去推線、殘血小怪補滿。
    //  條件與營地的傷害判定一致（在營地範圍內、還有自己打傷的活著的小怪）。
    if (this._coreV36?.finishCamp && st === "打野" && this.neutrals.camps.some((c) => c.alive && c.side === p.side
      && dist(p.pos, c.homePos) <= R.campLeashRange && dist(p.pos, c.pos) <= R.campAggroRange
      && c.members.some((m) => m.alive && m.participants.has(p.id)))) return "清野";
    //  短暫冷卻：剛被打完，站一下再動（不是計時器掩蓋——有上限且只在剛受傷後成立）
    const since = this.t - (p.lastDamagedAt ?? -Infinity);
    if (since < (R.idleCooldownSec ?? 3)) return "短暫冷卻";
    //  集合：隊友正在往我這裡靠（附近已有隊友且會戰熱點存在）
    const allies = alive.filter((q) => q.side === p.side && q !== p && dist(q.pos, p.pos) < 14).length;
    if (allies >= 2 && this._hotNow) return "集合";
    //  Tactical AI Phase 1（v19）P0-1：對線期站在自家兵線後面等是正常對線，不是發呆。
    //  舊式只准等 8 秒（waitWaveMaxSec）且計時不重置 ⇒ 之後每次抵達站位點就被派「推進」往前、
    //  下一 tick 又被對線站位拉回（實測決策目標乒乓最大宗「推進｜壓向前線建築」）。
    if (R.laneWaitV19 && this.t < (R.laneWaveHoldUntil ?? Infinity) && p.role !== "jungle" && p.role !== "sup"
      && st === "對線" && this.lanes[effLane]) {
      const own = this.lanes[effLane][p.side === "blue" ? "bm" : "rm"];
      if (own.some((m) => m.hp > 0)) return "等兵線";
    }
    //  等兵線：己方兵線還沒推到我這裡，但**正在來**（同一路、還在我後方）
    if (this.lanes[effLane]) {
      const key = p.side === "blue" ? "bm" : "rm";
      const arr = this.lanes[effLane][key];
      if (arr.length) {
        const lead = p.side === "blue" ? Math.max(...arr.map((m) => m.t)) : Math.min(...arr.map((m) => m.t));
        const near = dist(posOnLane(effLane, lead), p.pos);
        //  兵線在 28 單位內且還沒到 ⇒ 等它（超過就不是等兵線，是發呆）
        if (near <= (R.waitWaveRange ?? 28)) {
          p._waitWaveSince ??= this.t;
          if (this.t - p._waitWaveSince <= (R.waitWaveMaxSec ?? 8)) return "等兵線";
        } else p._waitWaveSince = null;
      }
    }
    //  埋伏：站在草叢裡、附近有敵人可以埋
    for (const b of BUSHES) {
      if (dist(p.pos, b) <= b.r &&
        alive.some((q) => q.side !== p.side && !q.dead && dist(q.pos, p.pos) < 18)) return "埋伏";
    }
    return null;
  }
  /**
   * M1.7：發呆時的**下一個有效任務**。順序是固定的、可解釋的，不用亂數。
   * 只回傳「要去哪裡」，走路仍交給既有的 nav 與碰撞。
   */
  _nextTaskV17(p, effLane, alive) {
    //  ① 打野：回去跑野區路線（Buff 優先）
    if (p.role === "jungle") {
      const camp = this._nextCampV3(p);
      //  v36（TD-122）：和主要路線走到同一個點（小怪內側），不是營地中心——兩個點輪流當目標，人就在營地裡來回晃。
      const spot = (camp && this._coreV36?.mapSymmetry && this._campStandTarget(p, camp)) || camp?.pos;
      if (camp && dist(p.pos, spot) > 1.5) {
        return { pos: spot, st: "打野", fsm: "FARM", intent: "續跑野區路線" };
      }
    }
    //  ② 推進：壓向這一路的敵方前線建築。
    //  ⚠ 但如果那座建築被**兵線閘門**擋住（M1.5：門牙塔／主堡沒有己方兵線就零傷害），
    //  站過去只是換個地方發呆——實測 seed 63：雙方路上塔全倒，五個人站在門牙塔前
    //  滿血不動、兵線鎖在中線，對局拖到 50 分鐘還沒結束。這種時候要回去接兵線。
    const ftw = this.frontStructure(p.side, effLane, p.pos);
    const gated = ftw && (ftw.lane === "nexus_guard" || ftw.lane === "nexus") &&
      this.rules.nexusWaveGate && !this._hasWaveAtStructure(p.side, ftw);
    if (ftw && !gated && dist(p.pos, ftw.pos) > 1.5) {
      return { pos: ftw.pos, st: "推進", fsm: "LANE", intent: "壓向前線建築" };
    }
    //  ③ 跟兵線：己方這一路最前面的小兵（沒有建築可推時的推進基準）
    const key = p.side === "blue" ? "bm" : "rm";
    const arr = this.lanes[effLane]?.[key] ?? [];
    if (arr.length) {
      const lead = p.side === "blue" ? Math.max(...arr.map((m) => m.t)) : Math.min(...arr.map((m) => m.t));
      const pos = posOnLane(effLane, lead);
      if (dist(p.pos, pos) > 1.5) return { pos, st: "跟兵線", fsm: "LANE", intent: "跟上己方兵線" };
    }
    //  ④ 集合：往最近的隊友靠（避免單人乾站）
    let ally = null, ad = Infinity;
    for (const q of alive) {
      if (q.side !== p.side || q === p || q.dead) continue;
      const d = dist(p.pos, q.pos);
      if (d < ad) { ad = d; ally = q; }
    }
    if (ally && ad > 3) return { pos: { ...ally.pos }, st: "集合", fsm: "SETUP", intent: "向隊友集合" };
    return null;
  }
  _towerZoneV17(p, alive, objective = null, at = null) {
    const R = this.rules;
    //  M4b.5：`at` ＝ 判定位置（預設目前位置）。移動目標也要判——否則站位層把目標點推回塔下，
    //  英雄在射程邊緣「出去一步、進來一步」每秒吃一發（實測近戰一場 24 發）。
    const here = at ?? p.pos;
    let tw = null, td = Infinity;
    for (const t of Object.values(this.towers)) {
      if (t.hp <= 0 || t.side === p.side) continue;
      const d = dist(here, t.pos);
      if (d <= this.towerRange(t) && d < td) { td = d; tw = t; }
    }
    if (!tw) {
      if (at) return { inZone: false, allow: true, tower: null };
      if (R.towerHysteresisV19) p._towerIn = null;   // v19：離開塔區 ⇒ 不再算「已在塔下」
      //  M4b.5：離開塔區要滿 `towerHitsResetSec` 才歸零連續吃塔計數。
      //  立刻歸零 ⇒ 英雄在射程邊緣出去一步再進來，3 發額度一直重新發。
      if (!R.towerSafetyV1) p.towerHits = 0;
      else {
        p.towerZoneLeftAt ??= this.t;
        if (this.t - p.towerZoneLeftAt >= (R.towerHitsResetSec ?? 0)) p.towerHits = 0;
      }
      return { inZone: false, allow: true, tower: null };
    }
    if (R.towerSafetyV1 && !at) p.towerZoneLeftAt = null;
    const hasWave = this._hasWaveAtStructure(p.side, tw);
    //  Tactical AI Phase 1（v19）P0-1：血量門檻改成遲滯區間。
    //  舊式：進塔要 ≥ 55%（這裡），決策層卻在 < 45% 才叫退 ⇒ 45–55% 之間「不准進、也不叫退」，
    //  加上每 tick 重算，英雄在射程邊緣出去一步、進來一步（實測塔旁 A→B→A 折返占 54.5%）。
    //  新式：還沒在塔下 ⇒ 要 ≥ towerHpEnter 才進；已在塔下且被允許 ⇒ 掉到 < towerHpExit 才被逼出。
    //  兩個門檻都隨風險傾向平移（謹慎的人更早退、更晚進）。
    const hyst = !!R.towerHysteresisV19;
    const hpShift = hyst ? this._riskV19(p) * (R.towerHpRiskK ?? 0.5) : 0;
    const hpOk = hyst
      ? p.hp >= p.maxHp * ((p._towerIn === towerKeyV19(tw) ? R.towerHpExit : R.towerHpEnter) + hpShift)
      : p.hp >= p.maxHp * (R.diveMinHp ?? 0.55);
    const shotsOk = (p.towerHits ?? 0) < (R.diveMaxShots ?? 3);
    let kill = false;
    let killWhy = null;
    for (const q of alive) {
      if (q.side === p.side || q.dead) continue;
      if (dist(p.pos, q.pos) <= this._engageRange(p) && q.hp <= q.maxHp * (R.diveKillHp ?? 0.35)) {
        //  ⚠ 殘血只是**第一道篩**，不是越塔的理由。
        //  舊規則到這裡就 kill = true ⇒「只要對方殘血就越塔」，
        //  不看打不打得死、會不會先被磨死、走不走得掉。
        const a = R.diveAssess ? this._diveAssessV18(p, q, tw, alive) : { ok: true, why: null };
        if (a.ok) { kill = true; killWhy = null; break; }
        killWhy = a.why;
      }
    }
    //  進入敵塔射程要有理由，理由有三種（**擇一**即可，不是全部成立）：
    //    · 這座塔**就是我的推進目標** ⇒ 這是圍攻，本來就得站進去打
    //    · 有己方兵線在扛塔 ⇒ 正常的推線
    //    · 沒有兵線但有明確擊殺機會 ⇒ 有計畫的越塔
    //  外加兩個「不准站到殘血」的硬條件：血量足夠、連續吃塔沒超過上限——
    //  這兩項才是 M1.7 真正要解的「站到死」，退出條件由它們負責，不是禁止靠近。
    //
    //  ⚠ 這裡踩過兩次坑，都是同一個錯誤：把「圍攻」當成「越塔」來管。
    //    第一版 allow = hasWave && hpOk && shotsOk && kill（四項全 AND）
    //      ⇒ 要求圍攻基地時射程內要有殘血敵人，推建築時永遠不成立。
    //    第二版 allow = hpOk && shotsOk && (hasWave || kill)
    //      ⇒ 沒兵線時仍然禁止，而**門牙塔射程 13、英雄攻擊距離只有 4–8**，
    //        英雄在 15.5 單位就被彈開，永遠靠不進攻擊距離。
    //    實測 seed 7：25 分所有路上塔倒光後，4 座門牙塔整場維持滿血 300、
    //    全場沒有任何敵方英雄進入過攻擊距離，對局拖到 45 分未結束。
    //    引擎本來就允許無兵線攻城（`nexusGuardNoWaveK` 0.62 是**乘數不是歸零**），
    //    決策層不該把它擋死。
    const sieging = !!objective && objective === tw;
    //  M4b.5：撤得出去嗎？——用與塔開火同一個單發函式，估「反應時間＋從這裡走出射程會吃多少」。
    //  被己方兵線坦住且不是塔的威脅目標 ⇒ 塔不會打他。
    let escapeOk = true;
    let shotsGate = shotsOk;
    if (R.towerSafetyV1) {
      const tanked = this._towerMinionsInRange(tw) > 0 && !((p.towerThreatUntil ?? 0) > this.t);
      const ex = this._towerExposure(p, tw, R.towerEscapeHoldSec ?? 0, !tanked, here);
      escapeOk = ex.dmg * (R.diveSafetyMargin ?? 1.25) < p.hp;
      //  射程改成碰撞外緣＋攻擊距離之後，圍攻與推線一定站在射程內，舊的「連續 3 發就退」
      //  會把推塔的人一直逼退（實測 8 場只收掉 4–6 場、中位 40.9–45 分）。放寬只給兩種情況：
      //   · 己方小兵在射程內扛塔、而且我不是塔的威脅目標 ⇒ 塔不會打我，計數歸零
      //   · 真的拆得動的圍攻／推線（與可攻塔判定同一個 `_siegeAllowedV3`：沒有守軍或人數優勢）
      //  ⚠ 守方站在塔下、拆不動塔時照舊 3 發就退——否則單人會在塔下吃到半血（實測 7–12 發）。
      //  ⚠ 只放寬「有兵扛塔」（不含無守軍圍攻）⇒ 8 場只收 4 場；只放寬多人 ⇒ 2–5 場。
      if (tanked) p.towerHits = 0;
      if (tanked || ((sieging || hasWave) && this._siegeAllowedV3(p, tw, alive, true))) shotsGate = true;
    }
    //  M4b.5：「圍攻」要真的拆得動才算進塔理由（守軍在塔邊、人數不佔優 ⇒ 英雄傷害為零，
    //  站進去只是吃塔）。有兵線與強殺兩條理由不變。
    const siegeReason = sieging && (!R.towerSafetyV1 || this._siegeAllowedV3(p, tw, alive, true));
    //  M4b.6：**無守軍的圍攻**不套「血量 ≥ diveMinHp」。
    //  根因（seed 11 實測）：塔區半徑變成約 12.3 之後，交戰打贏的一方幾乎都低於 55% 血，
    //  於是連「塔邊沒有敵人的推塔」都被血量門檻擋在射程外 ⇒ 第 18–32 分塔傷為 0、
    //  內側塔滿血 14 分鐘沒人碰，對局 19.9 → 37.2 分。
    //  只在「這座塔就是推進目標、塔邊沒有未撤退的守軍、且撤離估算撐得住」時放寬；
    //  有守軍在場的越塔仍要血量門檻（M1.7 的「不准站到殘血」原意不變）。
    let hpGate = hpOk;
    if (R.towerSafetyV1 && R.towerSiegeLowHp === "undefended" && sieging && escapeOk
      && this._towerDefendersNear(p, tw, alive) === 0) hpGate = true;
    let allow = hpGate && shotsGate && escapeOk && (siegeReason || hasWave || kill);
    //  Tactical AI Phase 1（v19）P0-1：最短承諾。一旦決定退出這座塔，就承諾 towerCommitSec 秒
    //  （依風險傾向 1.5–3.5 秒）才重新評估——兵線剛死光／剛到、撤離估算在邊界時，
    //  allow 會一 tick 一變，這正是「出去一步、進來一步」的另一半成因。
    //  例外：經 `_diveAssessV18` 驗證過的強殺（kill）仍可覆蓋（有計畫的越塔不被承諾綁住）。
    if (hyst) {
      const denied = p._towerDeny === towerKeyV19(tw) && this.t < (p._towerDenyUntil ?? 0);
      if (denied && !kill) allow = false;
      if (!allow && !denied) {
        p._towerDeny = towerKeyV19(tw);
        p._towerDenyUntil = this.t + clamp((R.towerCommitSec ?? 2.5) + this._riskV19(p) * (R.towerCommitRiskK ?? 6),
          R.towerCommitMin ?? 1.5, R.towerCommitMax ?? 3.5);
      }
      if (!at) p._towerIn = allow ? towerKeyV19(tw) : null;
    }
    return { inZone: true, allow, tower: tw, hasWave, hpOk: hpGate, shotsOk, escapeOk, kill, sieging, killWhy };
  }

  /**
   * 越塔強殺把握評估（2026-08-07 戰鬥可信度）。
   *
   * 只回答一件事：**這一次越塔，殺得掉、活得下來、走得掉嗎？**
   * 全部用引擎既有的數值推導，不新增傷害通道、不改任何傷害公式。
   *
   * ⚠ 塔**打不死英雄**（扣血時有 `Math.max(0, best.hp - 1)`），所以真正的死法是
   *   「塔把你磨到殘血、敵人補刀」。下面的存活判斷照這個真實模型算：
   *   塔傷 + 目標反擊 一起估。
   *
   * 判準（四項全部成立才允許）：
   *   ① 殺得掉：預估擊殺時間 ≤ `diveMaxTtk`
   *   ② 不會先死：預估承受傷害 × 餘裕 < 目前血量
   *   ③ 走得掉：把「撤離所需時間」也算進承受傷害
   *   ④ 沒有人數劣勢：塔邊敵方英雄不多於我方
   */
  _diveAssessV18(p, target, tw, alive) {
    const R = this.rules;
    //  ① 殺得掉？——用既有傷害公式的**同一組係數**做唯讀估算
    //  M4b.5：英雄傷害估算補上 lateFactor（實際傷害式有乘，估算沒乘 ⇒ 後期 TTK 高估十幾倍）
    const safe = !!R.towerSafetyV1;
    //  M4b.5：組團越塔要算隊友——目標附近（攻擊距離＋4 內）未撤退的己方英雄一起輸出
    let myDps;
    if (safe) {
      myDps = this._heroDpsEst(p);
      for (const q of alive) {
        if (q === p || q.dead || q.side !== p.side || q.retreating) continue;
        if (dist(q.pos, target.pos) <= this._engageRange(q) + 4) myDps += this._heroDpsEst(q);
      }
      myDps = Math.max(1e-6, myDps);
    } else myDps = Math.max(1e-6, p.power * (R.dmgK ?? 0.92));
    const ttk = target.hp / myDps;
    if (ttk > (R.diveMaxTtk ?? 6)) return { ok: false, why: "predicted_ttk_too_long" };

    const range = this.towerRange(tw);
    let expected;
    if (safe) {
      //  M4b.5：②③ 改用與塔開火同一個單發函式。
      //  暴露＝走到攻擊距離＋輸出 ttk（塔會轉火打我）＋從目標位置走出射程；增幅逐發往上疊。
      const speed = Math.max(1e-6, R.moveSpeed ?? 5.6);
      const approach = Math.max(0, dist(p.pos, target.pos) - this._engageRange(p)) / speed;
      const ex = this._towerExposure(p, tw, ttk + approach, true, target.pos);
      const foeDmg = this._heroDpsEst(target) * (ttk + approach);
      expected = (ex.dmg + foeDmg) * (R.diveSafetyMargin ?? 1.25);
    } else {
      //  ③ 走得掉？——先算撤離時間，再把它算進暴露時間
      const gap = Math.max(0, range - dist(p.pos, tw.pos)) + (R.diveEscapeMargin ?? 2);
      const speed = Math.max(1e-6, R.moveSpeed ?? 5.6);
      const escapeT = gap / speed;
      const exposure = ttk + escapeT;

      //  ② 不會先死？——塔傷（含連續命中增幅）＋ 目標反擊
      const ramp = Math.min(R.towerLockRampMax ?? 1,
        1 + (p.towerHits ?? 0) * (R.towerLockRamp ?? 0));
      const towerDmg = (R.towerAggroDmg ?? 66) * exposure * ramp;
      const foeDmg = target.power * (R.dmgK ?? 0.92) * Math.min(ttk, exposure);
      expected = (towerDmg + foeDmg) * (R.diveSafetyMargin ?? 1.25);
    }
    if (expected >= p.hp) return { ok: false, why: "would_die_before_kill" };

    //  ④ 人數：塔邊的敵方英雄不能多於我方（含自己）
    let foes = 0, mates = 1;
    for (const q of alive) {
      if (q.dead || q === p) continue;
      if (dist(q.pos, tw.pos) > range + 4) continue;
      if (q.side === p.side) mates++; else foes++;
    }
    if (foes > mates) return { ok: false, why: "outnumbered_at_tower" };

    return { ok: true, why: null };
  }

  /**
   * 交戰風險評估（2026-08-07 戰鬥可信度）。
   *
   * 回傳五級之一，全部用引擎既有資料推導，**不新增傷害通道、不改傷害公式**：
   *   engage    繼續交戰
   *   trade     保守換血
   *   fighting  邊打邊退
   *   retreat   立即撤退
   *   dropChase 放棄追擊
   *
   * 讀的資料（全是既有欄位）：
   *   · 自身剩餘生命 `p.hp / p.maxHp`
   *   · 敵方／我方附近英雄數（同一個半徑，避免高估支援）
   *   · 技能與位移是否就緒（`p.sp` 召喚師技能欄位、`p.atkCd`）
   *   · 防禦塔位置（敵塔射程內與否）
   *   · 是否存在安全撤退路線（退到我方半場所需時間 vs 預估承受傷害）
   *   · 夾擊風險（`riskFlankRadius` 內、不在當前交戰圈的敵人）
   *   · 隊友是否正在靠近（`riskSupportRadius` 內的存活隊友）
   *   · 兵線（`_hasWaveAtStructure`，透過呼叫端傳入）
   *
   * ⚠ 素質的影響**沿用 P0-3 既有係數**（`retreatLate`），不新增第二套能力模型、
   *   不新增素質欄位、不改 16 項素質的定義。
   * ⚠ 個性目前**完全沒有接入 MOBA 引擎**（`LogicEngine` 讀取 personality 次數為 0），
   *   本函式因此不讀個性——不假裝已經接線。接線列為待辦。
   */
  _riskAssessV18(p, alive) {
    const R = this.rules;
    const hpR = clamp(p.hp / p.maxHp, 0, 1);
    const radius = (R.decisionContact ?? 9) + 2;

    let foesN = 0, alliesN = 0, incoming = 0, flank = 0;
    for (const q of alive) {
      if (q.dead || q === p) continue;
      const d = dist(q.pos, p.pos);
      if (q.side === p.side) {
        if (d <= radius) alliesN++;
        else if (d <= (R.riskSupportRadius ?? 14)) incoming++;   // 正在靠近支援
      } else {
        if (d <= radius) foesN++;
        else if (d <= (R.riskFlankRadius ?? 20)) flank++;        // 可能夾擊
      }
    }

    //  敵塔威脅：站在敵塔射程內要多算一份持續傷害
    let towerThreat = 0;
    for (const t of Object.values(this.towers)) {
      if (t.hp <= 0 || t.side === p.side) continue;
      if (dist(p.pos, t.pos) <= this.towerRange(t)) {
        //  M4b.5：與塔開火同一個單發函式（含對我的連續命中增幅），換算成每秒傷害
        towerThreat = R.towerSafetyV1
          ? this._towerHeroShot(t.targetKind === "hero" && t.targetId === p.id ? (t.lockShots ?? 0) : 0) / (R.towerAttackInterval || 0.5)
          : (R.towerAggroDmg ?? 66);
        break;
      }
    }

    //  退路：退回我方半場所需時間，以及這段時間預估承受的傷害
    const home = FOUNTAIN[p.side];
    const speed = Math.max(1e-6, R.moveSpeed ?? 5.6);
    const escapeT = Math.min(6, dist(p.pos, home) / speed);
    const foeDps = foesN * 22 + towerThreat;          // 22 ≈ 單一英雄的粗估壓制值
    const escapeCost = foeDps * escapeT * (R.riskEscapeMargin ?? 1.4);
    const hasEscape = escapeCost < p.hp;

    //  逃生手段：閃現／幽魂就緒 ⇒ 退路更可靠
    const escapeReady = this.spellsOn && p.sp?.f && this.t >= p.sp.f.readyAt;

    //  P0-3：決策／應變／視野意識低的人，同樣情況會撤得比較晚（既有係數，不新增）
    const late = this._qual(p, "retreatLate");

    const outnumbered = foesN > alliesN + 1;
    const even = foesN <= alliesN;

    //  ── 分級（由重到輕）──────────────────────────────────────────────
    if (hpR < 0.30 - late || (!hasEscape && hpR < 0.50 - late)) {
      return { level: "retreat", hpR, foesN, alliesN, incoming, flank, hasEscape, escapeReady, towerThreat };
    }
    if (outnumbered && flank > 0 && incoming === 0) {
      return { level: "retreat", hpR, foesN, alliesN, incoming, flank, hasEscape, escapeReady, towerThreat };
    }
    if (outnumbered || (hpR < 0.45 - late && !escapeReady)) {
      return { level: "fighting", hpR, foesN, alliesN, incoming, flank, hasEscape, escapeReady, towerThreat };
    }
    if (!even || flank > 0 || towerThreat > 0) {
      return { level: "trade", hpR, foesN, alliesN, incoming, flank, hasEscape, escapeReady, towerThreat };
    }
    return { level: "engage", hpR, foesN, alliesN, incoming, flank, hasEscape, escapeReady, towerThreat };
  }

  /**
   * 追擊還值不值得（2026-08-07）。
   * 舊版只看「對方在逃且夠殘」；這裡補上「我追過去會不會反而死」。
   * 只會**放棄**追擊，不會製造新的追擊。
   */
  _shouldDropChaseV18(p, alive) {
    if (!this.rules.riskAssess) return false;
    const r = this._riskAssessV18(p, alive);
    //  ⚠ 只在「立即撤退」這一級才放棄追擊。
    //  第一版連 `fighting`（邊打邊退）也放棄 ⇒ 英雄太容易脫戰、對局收不掉，
    //  實測 regress2 掉到 6/8（一場 45.0 分未結束，正是 M1.7 那個失敗模式）。
    //  收尾能力優先於「追擊看起來合不合理」。
    return r.level === "retreat";
  }
  /** S29B3：回城事件（唯一出口；phase = start / done / cancel；done 帶傳送起點）。 */
  _recallEventV3(p, phase, from = null) {
    this.recallLog.push({
      id: "r" + this._recallSeq++, t: Math.round(this.t * 10) / 10,
      playerId: p.id, side: p.side, phase,
      ...(from ? { from: { x: from.x, y: from.y } } : {}),
    });
    if (this.recallLog.length > 200) this.recallLog.shift();
    if (phase === "done") this.pushFx({ type: "ult", pos: FOUNTAIN[p.side], color: 0x60a5fa, exp: 0.5 });
  }

  /** 召喚師技能事件（唯一出口；Replay 由 battleStore.log 原封保存，不重判定）。 */
  _spellEventV3(p, spell, reason, from, to) {
    //  Milestone J：欄位與冷卻都改由技能 id 決定（`_spellSlot` / `_spellCd`）。
    //    舊寫法是「flash 走 f 欄、其餘一律 d 欄」＋兩個寫死的冷卻常數，
    //    第二格能放八種技能之後就不成立了。找不到欄位 ⇒ 退回舊的二選一，
    //    讓未啟用 v2 的路徑逐位元不變。
    const slot = this._spellSlot(p, spell) ?? (spell === "flash" ? p.sp.f : p.sp.d);
    slot.readyAt = this.t + this._spellCd(spell);
    slot.lastUsedAt = this.t; slot.lastReason = reason; slot.uses++;
    this.spellLog.push({
      id: "s" + this._spellSeq++, t: this.t, playerId: p.id, side: p.side,
      spell, reason, from: { x: from.x, y: from.y }, to: to ? { x: to.x, y: to.y } : null,
    });
    if (this.spellLog.length > 400) this.spellLog.shift();
    this.pushFx({ type: "ult", pos: { x: from.x, y: from.y }, color: SPELL_FX_COLOR[spell] ?? 0x22c55e, exp: 0.45 });
  }

  // ── Milestone J：召喚師技能 v2 的施放判定 ───────────────────────────────
  /**
   * 每 tick 一次，在**全員移動與傷害都結算完**的凍結位置上判定（與 `_postCombatV3`
   * 同一個理由：先收集後套用 ⇒ 與迭代順序無關。F 的順序優勢事故就是這樣來的）。
   *
   * 每名英雄每 tick 最多施放一個技能，依「救命 → 續戰 → 收頭 → 機動」排序，
   * 兩個欄位都會被檢查。全部條件都用當下可觀測的狀態，不擲 rng
   * ⇒ 同 seed 同輸入必得同結果。
   */
  _summonerSpellsV2(alive, dt) {
    const R = this.rules;
    if (!this.spellsOn || !R.spellsV2) return;
    const casts = [];
    for (const p of alive) {
      if (p.dead || p.recallT > 0) continue;
      const hpR = p.hp / p.maxHp;
      const foes = alive.filter((q) => q.side !== p.side && !q.dead);
      const nearFoe = foes.reduce((best, q) => {
        const d = dist(p.pos, q.pos);
        return (!best || d < best.d) ? { q, d } : best;
      }, null);

      // 1) 淨化：身上有減速就解掉（最便宜也最直觀的一條）
      if (this.t < (p.redSlowUntil ?? 0) && this._spellReady(p, "cleanse")) {
        casts.push([p, "cleanse", "slow", null]); continue;
      }
      // 2) 護盾：血量低且敵人就在身邊 ⇒ 擋下這一波
      if (hpR < R.barrierHpTrigger && nearFoe && nearFoe.d < R.barrierFoeDist
        && this._spellReady(p, "barrier")) {
        casts.push([p, "barrier", "survive", null]); continue;
      }
      // 3) 治療：自己殘血、或身邊隊友殘血（雙人路的用法）
      if (this._spellReady(p, "heal")) {
        const ally = alive.find((q) => q !== p && q.side === p.side && !q.dead
          && q.hp / q.maxHp < R.healAllyHpTrigger && dist(p.pos, q.pos) < R.healAllyRange);
        const selfLow = hpR < R.healHpTrigger && nearFoe && nearFoe.d < R.healFoeDist;
        if (selfLow || ally) { casts.push([p, "heal", selfLow ? "survive" : "assist", ally ?? null]); continue; }
      }
      // 4) 點燃：射程內有殘血敵人且尚未被點燃 ⇒ 收頭／逼退
      if (this._spellReady(p, "ignite") && nearFoe && nearFoe.d < R.igniteRange
        && nearFoe.q.hp / nearFoe.q.maxHp < R.igniteHpTrigger
        && this.t >= (nearFoe.q.igniteUntil ?? 0)) {
        casts.push([p, "ignite", "execute", nearFoe.q]); continue;
      }
      // 5) 幽魂：追擊或撤退時的機動
      if (this._spellReady(p, "ghost") && nearFoe && nearFoe.d < R.ghostFoeDist
        && (p.retreating ? hpR < R.ghostHpTrigger : p.fsm === "CHASE" && !!p.chaseId)) {
        casts.push([p, "ghost", p.retreating ? "escape" : "chase", null]); continue;
      }
      // 6) 傳送：自己遠離戰場，而我方某座塔正被多人圍攻 ⇒ 支援
      //    ⚠ 條件是「身邊沒有敵人」，不是「場上沒有敵人」——`nearFoe` 取的是最近的
      //    存活敵人，幾乎永遠存在，寫成 `!nearFoe` 會讓傳送一輩子放不出來。
      const disengaged = !nearFoe || nearFoe.d > R.teleportSafeDist;
      if (this._spellReady(p, "teleport") && this.t >= R.teleportMinT && disengaged
        && !(this.heroSkillsOn && this.t < (p.heroSkillRootUntil ?? 0))) {
        let target = null;
        for (const tw of Object.values(this.towers)) {
          if (tw.side !== p.side || tw.hp <= 0) continue;
          if (dist(p.pos, tw.pos) < R.teleportMinDist) continue;
          const sieging = foes.filter((q) => dist(q.pos, tw.pos) < 9).length;
          if (sieging >= R.teleportTowerFoeN) { target = tw; break; }
        }
        if (target) { casts.push([p, "teleport", "defend", target]); continue; }
      }
    }

    // 套用（位置已凍結；施放順序不影響結果，因為效果彼此不搶同一個資源）
    for (const [p, spell, reason, arg] of casts) {
      //  P0-3 ③：技能**有效施放率**。判定失敗 ⇒ 技能交出去了（冷卻照算），
      //  但沒有任何效果，也不寫 spellLog／不放特效——那一下就是放空了。
      //  ⚠ 這裡動的是「放出去的技能有沒有生效」，**不是技能傷害**：
      //    ignite 的 DPS、barrier 的護盾量等全部沒有被能力乘過（S28 紅線）。
      p.castTry = (p.castTry ?? 0) + 1;
      if (this._qualRoll(p, "castMiss")) {
        p.castMiss = (p.castMiss ?? 0) + 1;
        const slot = this._spellSlot(p, spell);
        if (slot) { slot.readyAt = this.t + this._spellCd(spell); slot.lastUsedAt = this.t; }
        continue;
      }
      p.castOk = (p.castOk ?? 0) + 1;
      const from = { x: p.pos.x, y: p.pos.y };
      let to = null;
      switch (spell) {
        case "cleanse":
          p.redSlowUntil = 0;
          p.cleanseUntil = this.t + R.cleanseT;
          break;
        case "barrier":
          p.shield = p.maxHp * R.barrierPct * (this.itemsOn ? this.items.hspK(p) : 1);
          p.shieldUntil = this.t + R.barrierT;
          break;
        case "heal": {
          const gain = Math.min(p.maxHp, p.hp + p.maxHp * R.healPct * (this.itemsOn ? this.items.hspK(p) : 1)) - p.hp;
          p.hp += gain; p.heal += gain;
          if (arg && !arg.dead) {
            const g2 = Math.min(arg.maxHp, arg.hp + arg.maxHp * R.healAllyPct * (this.itemsOn ? this.items.hspK(p) : 1)) - arg.hp;
            arg.hp += g2; p.heal += g2;       // 治療量記在施放者身上（是他救的）
          }
          break;
        }
        case "ignite":
          arg.igniteUntil = this.t + R.igniteT;
          arg.igniteBy = p.id;
          arg.healCutUntil = this.t + R.igniteT;
          to = { x: arg.pos.x, y: arg.pos.y };
          break;
        case "ghost":
          p.hasteUntil = this.t + R.ghostT;
          break;
        case "teleport": {
          const d = dist(p.pos, arg.pos) || 1;
          const land = {
            x: clampMapX(arg.pos.x + ((p.pos.x - arg.pos.x) / d) * R.teleportArrive),
            y: clampMapY(arg.pos.y + ((p.pos.y - arg.pos.y) / d) * R.teleportArrive),
          };
          this._navTeleport(p, land);         // 落點必須是可走區（沿用閃現的同一條保證）
          to = { x: p.pos.x, y: p.pos.y };
          break;
        }
        default: break;
      }
      this._spellEventV3(p, spell, reason, from, to);
    }
  }

  /**
   * 點燃的持續傷害。獨立傷害源，不乘進普攻公式
   * ⇒ 不違反 S28 §2「不得有傷害乘數」的紅線，且雙方同一套參數。
   */
  _igniteTickV2(dt) {
    const R = this.rules;
    if (!this.spellsOn || !R.spellsV2) return;
    for (const p of this.players) {
      if (p.dead || this.t >= (p.igniteUntil ?? 0)) continue;
      const src = this.players.find((q) => q.id === p.igniteBy) ?? null;
      const amt = R.igniteDps * dt;
      const before = p.hp;
      const absorbed = this._damageHero(p, amt);
      this._recordMechanicDamage("ignite", src?.id ?? null, p, before, amt, absorbed);
      if (src) { src.dmg += amt; p.hitBy.set(src.id, this.t); }
      if (p.hp <= 0 && !p.dead && src) this._resolveKill(src, p);
    }
  }
  /** killContext 分類（優先級瀑布；全部來自擊殺當下的真實觀測）。 */
  _killCtxV3(p, foe, assists) {
    const alive = this.players.filter((q) => !q.dead);
    const killersNear = alive.filter((q) => q.side === p.side && dist(q.pos, foe.pos) < 12).length;
    const victimsNear = alive.filter((q) => q.side === foe.side && q !== foe && dist(q.pos, foe.pos) < 12).length;
    const nearPit = (key) => this.neutrals?.[key]?.alive && dist(foe.pos, this._pitOf(key)) < 12;
    const ownTower = Object.values(this.towers).some((tw) => tw.side === foe.side && tw.hp > 0 && dist(foe.pos, tw.pos) < 9);
    const gankWin = (this.tacticOn && p.role === "jungle" && this.t < (this._tac[p.side]?.gankUntil ?? 0)) ||
      (this.fsm3 && p.role === "jungle" && this.t < this.fsm3[p.side].gankUntil);
    const inBush = BUSHES.some((b) => dist(p.pos, b) < b.r + 1.5);
    const type =
      nearPit("dragon") || nearPit("baron") ? "objective" :
      ownTower ? "towerDive" :
      killersNear >= 2 && victimsNear >= 1 ? "teamfight" :
      gankWin ? "gank" :
      inBush ? "ambush" :
      victimsNear === 0 && killersNear >= 2 ? "pick" :
      foe.retreating || p.fsm === "CHASE" ? "chase" : "pick";
    const startedAt = foe.contactSince ?? p.contactSince ?? this.t;
    return {
      type, location: { x: foe.pos.x, y: foe.pos.y },
      participants: [p.id, ...assists, foe.id],
      startedAt: Math.round(startedAt * 10) / 10,
      duration: Math.round((this.t - startedAt) * 10) / 10,
    };
  }
  /**
   * S29B1（v3）：tick 後置階段——追擊取得 + 閃現（逃生/追擊/切入）。
   * 順序公平性：所有判定都在全員移動與傷害結算完成後、以**凍結位置**進行；
   * 閃現先收集全部施放、再一起套用位移 ⇒ 彼此讀到的都是套用前的位置，
   * 與 players 陣列迭代順序無關（同 S29A pendingHits 的兩相手法）。
   */
  /**
   * Milestone F：一場團戰結束 —— 判定勝負，並把勝利**轉化成地圖收益**。
   *
   * 這是 Sprint28 技術債 2 的正解。當時的觀察是「團隊天賦單投 = 負回報」，
   * 因為勝負來自主堡血量（靠兵線與推塔），而打贏團戰之後所有人只是進入
   * DISENGAGE、走回自家塔、再重新對線 ⇒ 打得多不會變成推進。
   * E baseline 量到的數字：**只有 23% 的決勝團戰能在 25 秒內換到任何收益**。
   *
   * 修法刻意「接線」而不是「加係數」：勝方開一個主動權窗，窗內把既有的
   * 目標窗（龍／巴龍）或推塔路徑接上去，敗方進短暫回防窗。
   * 不抽 rng、不改傷害、不加陣營係數 —— 勝負仍由雙方各自的機制產生。
   *
   * @param {{pos:Object,start:number,lastContact:number,deaths:Object,members:Set}} F
   */
  _resolveFightV3(F, alive) {
    const R = this.rules;
    const dur = this.t - F.start;
    const total = F.deaths.blue + F.deaths.red;
    const participants = [...F.members]
      .map((id) => this.players.find((q) => q.id === id))
      .filter(Boolean);

    // 太短且零陣亡 ⇒ 只是擦身而過，不算一場團戰：不送冷卻、不開窗。
    // （這一條就是把 baseline 那 49% 的零碎碰撞排除在「團戰」定義之外的地方。）
    if (dur < R.fightMinDur && total === 0) return;

    // 參與者一律進入 DISENGAGE + 重接戰冷卻（沿用 S29B1 的收手機制）
    for (const p of participants) {
      if (p.dead) continue;
      p.reengageAt = Math.max(p.reengageAt, this.t + R.reengageAfterFight);
      p.joinGo = false;
      if (!p.retreating) { p.fsm = "DISENGAGE"; p.fsmUntil = this.t + 4; }
    }

    // ── 勝負判定：先看陣亡數，平手則看參與者剩餘血量比例總和 ─────────────
    let winner = null;
    if (F.deaths.blue !== F.deaths.red) winner = F.deaths.blue < F.deaths.red ? "blue" : "red";
    else if (total > 0) {
      const hpOf = (side) => participants
        .filter((q) => q.side === side && !q.dead)
        .reduce((s, q) => s + q.hp / q.maxHp, 0);
      const hb = hpOf("blue"), hr = hpOf("red");
      if (Math.abs(hb - hr) > 0.6) winner = hb > hr ? "blue" : "red";
    }
    const record = {
      start: Math.round(F.start * 10) / 10, end: Math.round(this.t * 10) / 10,
      dur: Math.round(dur * 10) / 10, deaths: { ...F.deaths }, winner, kind: null,
    };
    if (!winner) { this.fightLog.push(record); return; }

    // ── 勝方開主動權窗：把戰果導向一個**具體目標** ───────────────────────
    const foeSide = winner === "blue" ? "red" : "blue";
    const winnersAlive = participants.filter((q) => q.side === winner && !q.dead);
    if (winnersAlive.length < R.initiativeMinAlive) { this.fightLog.push(record); return; }

    record.kind = this._openInitiativeV3(winner, F.pos, winnersAlive);
    // 敗方：短暫回防窗（不是懲罰係數，只是行為傾向）
    this.fsm3[foeSide].defendUntil = this.t + R.initiativeWindow * 0.8;
    this.fightLog.push(record);
  }

  /**
   * Milestone F：開一個主動權窗，並選定要把戰果換成什麼。
   * 決定性：完全不抽 rng，只看目標存活、距離與勝方人數。
   * @returns {string|null} 選定的目標種類（沒有可換的東西 ⇒ null，不硬塞）
   */
  _openInitiativeV3(side, pos, winnersAlive) {
    const R = this.rules;
    const T = this.fsm3?.[side];
    if (!T || winnersAlive.length < R.initiativeMinAlive) return null;
    if (this.t < (R.initiativeAfterT ?? 0)) return null;      // 對線期不開窗
    const foeSide = side === "blue" ? "red" : "blue";
    const objReach = (key) => {
      const o = this.neutrals?.[key];
      return o?.alive && dist(pos, o.pos) <= R.initiativeObjRange;
    };
    let kind = null, targetId = null;
    //  Tactical Identity：towerPriority 高（siegeBias ≥ 0.2）且附近就有敵塔 ⇒ 先推塔、不轉去打巨龍。
    const Is = this._tidOf(side);
    const siegeFirst = !!Is && Is.siegeBias >= 0.2 && Object.values(this.towers)
      .some((tw) => tw.side === foeSide && tw.hp > 0 && dist(pos, tw.pos) <= R.initiativeObjRange);
    if (objReach("baron") && winnersAlive.length >= 3) kind = "baron";
    else if (objReach("dragon") && !siegeFirst) kind = "dragon";
    else {
      // 沒有可打的中立目標 ⇒ 推最近的敵方建築（＝把人數優勢換成塔）
      let best = null, bd = Infinity;
      for (const [id, tw] of Object.entries(this.towers)) {
        if (tw.side !== foeSide || tw.hp <= 0) continue;
        const dd = dist(pos, tw.pos);
        if (dd < bd) { bd = dd; best = id; }
      }
      if (best) { kind = "siege"; targetId = best; if (siegeFirst && objReach("dragon")) this.tidObs[side].siegePreferred++; }
    }
    if (!kind) return null;
    T.initUntil = this.t + R.initiativeWindow;
    T.initKind = kind;
    T.initTarget = targetId;
    T.initFrom = { ...pos };
    // 窗內不受「剛打完架」的重接戰冷卻綁住 —— 否則勝方會站在原地發呆，
    // 這正是 baseline 轉化率只有 23% 的直接原因。
    for (const p of winnersAlive) p.reengageAt = Math.min(p.reengageAt, this.t + 2);
    return kind;
  }

  /**
   * Milestone F：擊殺後的主動權判定。
   *
   * 為什麼不只靠團戰窗：seed 1000 實測 **42 個擊殺裡有 31 個發生在引擎沒認定
   * 團戰的時候**——引擎的 `hot` 抓到的多半是「兩邊各兩人對峙但沒人死」，
   * 真正的收益機會是抓單與以多打少。只綁團戰窗 ⇒ 轉化率量不動（實測 0.23 → 0.24）。
   * 所以這裡把「剛剛打贏一波」的定義擴大到擊殺事件本身，
   * 但仍要求**現場真的還有人數優勢**，避免換完命就去送塔。
   */
  _maybeInitiativeV3(killer, victim) {
    const R = this.rules;
    if (!R.engagementFsm || !this.fsm3) return;
    const T = this.fsm3[killer.side];
    if (this.t < T.initUntil) return;                      // 已經有窗，不重開
    const near = (q, d) => dist(q.pos, victim.pos) <= d;
    // 現場必須真的有優勢（否則就只是換命，不該接著去推）
    const localAllies = this.players.filter((q) => q.side === killer.side && !q.dead && near(q, 25));
    const localFoes = this.players.filter((q) => q.side !== killer.side && !q.dead && near(q, 18));
    if (localFoes.length >= localAllies.length) return;
    // 但「誰去換收益」可以是稍遠的隊友——抓單之後由隊伍接手，才是真的把優勢
    // 用出去。實測只認 25 單位內的健康隊友時，一場只開得起 6 次窗（22 次擊殺），
    // 轉化率量不動；放寬響應半徑是讓機制真的接上的關鍵。
    //  Tactical Identity：towerPriority ⇒ 響應主動權窗的血量門檻平移（推塔型較敢帶傷推進）。
    const Ii = this._tidOf(killer.side);
    const responders = this.players.filter((q) =>
      q.side === killer.side && !q.dead && near(q, R.initiativeRespondRange) &&
      q.hp / q.maxHp >= R.initiativeHpMin - (Ii ? Ii.siegeBias * 0.3 : 0));
    if (responders.length < R.initiativeMinAlive) return;
    this._openInitiativeV3(killer.side, victim.pos, responders);
    this.fsm3[victim.side].defendUntil = this.t + R.initiativeWindow * 0.8;
  }

  /**
   * Retreat Re-evaluate v1：撤退中的週期性重評（唯一新增的**取消**條件）。
   *
   * ── 為什麼需要 ────────────────────────────────────────────────────────────
   * 進入撤退的 `retreatAt` 是**動態**的，主要由暫時性事件推動
   * （`burstRetreatBonus +0.16` 只有 4 秒窗、人數劣勢隨位置變動…），
   * 但離開只有「血量回到 `returnAtEff`」一條路，中間**沒有任何重新評估**。
   * 實測（`tools/probe_retreat_trigger.mjs`，1273 段撤退）：
   *   · 78% 的觸發理由是「短期換血吃虧」（4 秒窗）
   *   · 觸發當下 46.3% 身邊根本沒有敵人
   *   · **99.8% 的撤退在途中門檻就已解除**，卻還要再跑 10.0 秒才離開
   *   · ⇒ **僵硬段佔整段撤退的 54.1%**
   *
   * ── 為什麼在這一相位（**公平性紅線**）────────────────────────────────────
   * 取消條件要讀「附近有沒有敵人」。若在決策迴圈裡即時讀，先迭代方讀到敵方
   * **舊位置**、後迭代方讀到**已移動的新位置** ⇒ 兩邊取消時機系統性不對稱。
   * 實測會破壞 `ability_p02` 5b（雙方同能力 → 等級差 1.56）與 `quality_p03`。
   * 這與 `_postCombatV3` 開頭註解描述的是同一個失敗族。
   * ⇒ 一律在**凍結位置**上判定，並「先收集、後套用」。
   *
   * ⚠ 不擲骰、不改傷害、不改回血、不動任何 stat 權重。
   */
  _retreatReevalV3(alive) {
    const R = this.rules;
    if (!R.retreatReevalV1) return;
    const cancels = [];
    for (const p of alive) {
      if (p.dead || !p.retreating) continue;
      //  觸發分支每 tick 都會把 `retreatEvalT` 往後推 ⇒ 血量仍低於門檻時不會到期
      //  （還在危險裡，沒有取消的道理）。冷卻則是限制環的防線：取消過一次之後
      //  短期內再撤就老老實實回家（沿用 `recallCd` 防 retry-thrash 的既有手法）。
      if (this.t < (p.retreatEvalT ?? 0) || this.t < (p.retreatCancelCdAt ?? 0)) continue;
      //  `dbgRetreatAt` = 這一 tick 引擎實際採用的門檻（含所有情境修正）。
      //  decisionV17 未啟用時不存在 ⇒ 不做取消（保守，且歷史規則集逐位元不變）。
      const thr = p.dbgRetreatAt;
      if (!Number.isFinite(thr)) continue;
      p.retreatEvalT = this.t + R.retreatReevalPeriod;   // 標記為「本次已評估」
      //  三個條件缺一不可：
      //   ① 身邊無敵人 —— 真的脫離了，不是還在被追
      //   ② 打得動 —— 高於當下門檻＋餘裕（不會立刻再觸發）**且**高於絕對地板
      //      （只有前者時實測製造反覆撤退 +425% 與死亡 +11.7%）
      //   ③ 還在路上 —— 已走到泉水就不取消（補給有始有終，那段本來就快）
      const clear = !alive.some((q) => !q.dead && q.side !== p.side && dist(q.pos, p.pos) < R.retreatCancelSafeDist);
      const recovered = p.hp >= p.maxHp * Math.max(thr + R.retreatCancelMargin, R.retreatCancelMinHp);
      const enRoute = dist(p.pos, FOUNTAIN[p.side]) > R.retreatCancelHomeDist;
      if (clear && recovered && enRoute) cancels.push(p);
    }
    //  一起套用（與收集階段分開 ⇒ 同一相位內也不受迭代順序影響）
    for (const p of cancels) {
      p.retreating = false;
      p.retreatDeep = false;
      p.retreatHolding = false;
      p.retreatCancelCdAt = this.t + R.retreatCancelCd;
      p.intent = "危險解除，回到崗位";
    }
  }

  _postCombatV3(alive, hot) {
    const R = this.rules;
    //  0) 撤退重評（凍結位置、先收集後套用）——理由見 `_retreatReevalV3` 的說明。
    this._retreatReevalV3(alive);
    // 1) 追擊取得（本 tick 陣亡者不取得；維持判定仍在決策迴圈）
    for (const p of alive) {
      if (p.dead || p.chaseId) continue;
      if (p.retreating || this.t < p.reengageAt) continue;
      this._tryChaseV3(p, alive);
    }
    // 2) Flash（追擊/切入；逃生閃現在 tick 開頭的前置階段）：先收集（凍結位置）
    if (!R.summonerSpells) return;
    const casts = [];
    for (const p of alive) {
      if (p.dead || this.t < p.sp.f.readyAt || (this.heroSkillsOn && this.t < (p.heroSkillRootUntil ?? 0))) continue;
      if (p.fsm === "CHASE" && p.chaseId) {
        // 追擊收頭：目標殘血、卡在攻擊圈外 ⇒ 閃到身邊
        const foe = this.players.find((q) => q.id === p.chaseId);
        if (foe && !foe.dead) {
          const dd = dist(p.pos, foe.pos);
          if (dd > R.contactKeep && dd <= 8 && foe.hp < foe.maxHp * R.flashChaseHp) {
            casts.push([p, "chase", {
              x: clampMapX(foe.pos.x + ((p.pos.x - foe.pos.x) / dd) * 1.5),
              y: clampMapY(foe.pos.y + ((p.pos.y - foe.pos.y) / dd) * 1.5),
            }]);
          }
        }
      } else if (p.state === "團戰!" && hot) {
        // 切入：正要進場、距熱點一步之遙、且我方人數不劣 ⇒ 閃進去
        const dh = dist(p.pos, hot);
        if (dh > 9 && dh <= 13) {
          const foesH = alive.filter((q) => !q.dead && q.side !== p.side && dist(q.pos, hot) < 20).length;
          const alliesH = alive.filter((q) => !q.dead && q.side === p.side && dist(q.pos, hot) < 20).length;
          if (alliesH >= foesH) {
            casts.push([p, "engage", {
              x: clampMapX(p.pos.x + ((hot.x - p.pos.x) / dh) * 6),
              y: clampMapY(p.pos.y + ((hot.y - p.pos.y) / dh) * 6),
            }]);
          }
        }
      }
    }
    // 3) 一起套用
    for (const [p, reason, to] of casts) {
      const from = { x: p.pos.x, y: p.pos.y };
      this._navTeleport(p, to);            // H.2：閃現落點必須是可走區（不得閃進牆裡）
      this._spellEventV3(p, "flash", reason, from, p.pos);
    }
  }

  /**
   * S29B1（v3）：中立目標完整生命週期——
   *   出生 → 集結（團隊目標窗）→ 被攻擊（真實 HP 下降、participants 記錄）→ Smite →
   *   被擊殺（killerTeam = 傷害較多的一方 ⇒「不保證搶到」）→ 金幣/XP → 重生倒數 → 再出生。
   *   結束後同步 legacy 鏡射欄位（this.dragon/this.baron），舊消費者（HUD/regress/
   *   tactic24 objRate/mobaPlayerStats objTicks/battleFocus）零改動。
   */
  _updateNeutralsV3(alive, dt) {
    const R = this.rules, N = this.neutrals;
    // S29B2：攻擊中立目標的可視化 fx（每整數秒最多一輪、零 rng ⇒ 不影響模擬與決定性）
    const fxTick = Math.floor(this.t) !== Math.floor(this.t - dt);
    const resetMember = (o, m) => {
      if (this.heroSkillsOn && R.phaseScalingV1) {
        m.baseMaxHp ??= m.maxHp;
        m.maxHp = m.baseMaxHp * this._phaseScale(R.neutralPhaseHpMax);
        o.maxHp = o.members.reduce((sum, member) => sum + member.maxHp, 0);
      }
      m.alive = true; m.hp = m.maxHp; m.targetId = null; m.atkCd = 0;
      if (this.heroSkillsOn && R.nonHeroSkillV1) {
        m.heroSkillSlowUntil = 0; m.heroSkillRootUntil = 0; m.heroSkillStunUntil = 0;
        m.heroSkillMarkUntil = 0; m.heroSkillSlowFactor = 1; m.heroSkillMarkAmp = 0;
      }
      m.hitAt = -Infinity; m.attackAt = -Infinity;
      m.pos.x = m.homePos.x; m.pos.y = m.homePos.y;
      m.deathAt = null; m.spawnedOnce = true; m.killerTeam = null; m._settled = false;
      m.participants.clear(); m.dmgBy.blue = 0; m.dmgBy.red = 0;
      o.spawnedOnce = true;
    };
    const reset = (o) => {
      if (this.heroSkillsOn && R.phaseScalingV1) {
        o.baseMaxHp ??= o.maxHp;
        o.maxHp = o.baseMaxHp * this._phaseScale(R.neutralPhaseHpMax);
      }
      o.alive = true; o.hp = o.maxHp; o.killerTeam = null;
      o.deathAt = null; o.spawnedOnce = true;
      o.participants.clear(); o.dmgBy.blue = 0; o.dmgBy.red = 0;
      if (o.members) for (const m of o.members) {
        resetMember(o, m);
      }
      if (o.homePos) {
        o.pos.x = o.homePos.x; o.pos.y = o.homePos.y;
        o.state = "idle"; o.targetId = null; o.atkCd = 0;
      }
    };
    const syncCamp = (o) => {
      if (!o.members) return;
      o.hp = o.members.reduce((sum, m) => sum + Math.max(0, m.hp), 0);
      o.alive = o.members.some((m) => m.alive && m.hp > 0);
      o.dmgBy.blue = o.members.reduce((sum, m) => sum + m.dmgBy.blue, 0);
      o.dmgBy.red = o.members.reduce((sum, m) => sum + m.dmgBy.red, 0);
      o.participants.clear();
      for (const m of o.members) for (const id of m.participants) o.participants.add(id);
      if (!o.alive) {
        const next = o.members.filter((m) => Number.isFinite(m.respawnAt))
          .reduce((best, m) => Math.min(best, m.respawnAt), Infinity);
        o.respawnAt = Number.isFinite(next) ? next : this.t + o.respawn;
      }
      for (const m of o.members) {
        m.pos.x = o.pos.x + m.dx; m.pos.y = o.pos.y + m.dy;
      }
    };
    const moveToward = (o, to, speed) => {
      const d = dist(o.pos, to);
      if (d <= 1e-6) return d;
      const step = Math.min(d, speed * dt);
      o.pos.x += ((to.x - o.pos.x) / d) * step;
      o.pos.y += ((to.y - o.pos.y) / d) * step;
      return d - step;
    };
    const settleCampMember = (c, m) => {
      if (!m || m._settled) return;
      m._settled = true; m.alive = false; m.hp = 0; m.targetId = null;
      m.deathAt = this.t; m.respawnAt = this.t + c.respawn;
      const kt = m.dmgBy.blue > m.dmgBy.red ? "blue" : m.dmgBy.red > m.dmgBy.blue ? "red" : null;
      m.killerTeam = kt; c.killerTeam = kt;
      this.pushFx({
        type: "ult", pos: { ...m.pos },
        color: c.type === "buff" ? (c.presentationKey === "redBuff" ? 0xff563d : 0x4ca8ff) : 0xa3e635,
        sourceId: m.id, targetId: m.id, ability: "neutral:defeated", feedback: "skill",
        exp: 0.6,
      });
      if (!kt) return;
      const share = m.maxHp / c.maxHp;
      const campGold = c.type === "buff" ? R.buffCampGold : R.campGold;
      const campXp = c.type === "buff" ? (R.buffCampXp ?? XP.BUFF_CAMP) : (R.campXp ?? XP.CAMP);
      this._dmgGold(kt, campGold * share);
      for (const q of alive) {
        if (q.side !== kt || dist(q.pos, m.pos) > XP.CAMP_RADIUS) continue;
        q.gold += campGold * share;
        if (R.matchXp) this._addXp(q, campXp * share);
      }
      if (this.itemsOn) this.items.earnCamp(kt, m.pos, campGold * share, alive);   // M2：個人帳本
      // Buff 只屬於主怪（index 0），由真正參與該個體擊殺且仍在場的英雄取得。
      if (c.type === "buff" && m.index === 0) {
        const receiver = alive.filter((q) => q.side === kt && m.participants.has(q.id))
          .sort((a, b) => dist(a.pos, m.pos) - dist(b.pos, m.pos) ||
            String(a.id).localeCompare(String(b.id)))[0] ?? null;
        if (receiver) {
          if (c.presentationKey === "redBuff") receiver.redBuffUntil = this.t + R.combatBuffT;
          if (c.presentationKey === "blueBuff") receiver.blueBuffUntil = this.t + R.combatBuffT;
          this.pushFx({
            type: "ult", pos: { ...receiver.pos },
            color: c.presentationKey === "redBuff" ? 0xff563d : 0x4ca8ff,
            sourceId: c.id, targetId: receiver.id,
            ability: `buff:${c.presentationKey}`, feedback: "skill", style: "buffAcquire",
          });
        }
      }
    };
    // D-fix3：同一 tick 先凍結個體目標，再按 side 比例一次結算。
    // 直接依 alive 陣列逐人扣血會讓先迭代者殺掉主怪、後迭代者改打下一隻；
    // 反轉 players 陣列便可能改變 Buff 歸屬。這裡不新增 rng，只消除順序來源。
    const applyMemberHits = (c, victim, hits) => {
      if (!victim || !victim.alive || victim.hp <= 0 || !hits.length) return 0;
      const ordered = [...hits].sort((a, b) => String(a.p.id).localeCompare(String(b.p.id)));
      const rawBlue = ordered.filter((hit) => hit.p.side === "blue")
        .reduce((sum, hit) => sum + hit.amount, 0);
      const rawRed = ordered.filter((hit) => hit.p.side === "red")
        .reduce((sum, hit) => sum + hit.amount, 0);
      const rawTotal = rawBlue + rawRed;
      if (rawTotal <= 0) return 0;
      const applied = Math.min(victim.hp, rawTotal);
      victim.hp = Math.max(0, victim.hp - applied);
      victim.hitAt = this.t;
      victim.dmgBy.blue += applied * rawBlue / rawTotal;
      victim.dmgBy.red += applied * rawRed / rawTotal;
      for (const hit of ordered) victim.participants.add(hit.p.id);
      if (victim.hp <= 0) settleCampMember(c, victim);
      return applied;
    };
    const trySmite = (o) => {
      // 兩側打野同時評估、同時結算 ⇒ 無迭代順序偏差；只在「能斬殺」時施放（secure）
      const casts = alive.filter((p) =>
        p.role === "jungle" && p.sp.d.id === "smite" && this.t >= p.sp.d.readyAt &&
        dist(p.pos, o.pos) <= R.smiteRange && o.hp > 0 && o.hp <= R.smiteDmg)
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));
      if (!casts.length) return;
      const victim = o.members?.find((m) => m.alive && m.hp > 0) ?? o;
      //  feature/moba-lane-jungle-balance（smiteAiV1，skill-on only）：懲戒 550 高於整營總血，舊判斷「營地總血 ≤ 550」
      //  ⇒ 看到滿血小野怪就秒（每場約 24 次）。改成：野怪個體要先打到 smiteCampHpFrac 以下才用；
      //  龍／巴龍維持原本「能斬殺才放」⇒ 搶大型物件的價值不變。
      if (o.members && R.smiteAiV1 && this.heroSkillsOn && !this._smiteWorthOnCamp(o, victim, casts)) return;
      if (o.members) {
        applyMemberHits(o, victim, casts.map((p) => ({ p, amount: R.smiteDmg })));
        syncCamp(o);
      } else {
        const rawBlue = casts.filter((p) => p.side === "blue").length * R.smiteDmg;
        const rawRed = casts.filter((p) => p.side === "red").length * R.smiteDmg;
        const rawTotal = rawBlue + rawRed;
        const applied = Math.min(o.hp, rawTotal);
        o.hp = Math.max(0, o.hp - applied);
        o.dmgBy.blue += applied * rawBlue / rawTotal;
        o.dmgBy.red += applied * rawRed / rawTotal;
        for (const p of casts) o.participants.add(p.id);
        o.hitAt = this.t;
      }
      for (const p of casts) {
        this._spellEventV3(p, "smite", o.id, p.pos, victim.pos ?? o.pos);
        const ts = this.tacStatsV20?.[p.side];
        if (ts) { if (o.members) ts.smiteCamp++; else if (o === this.neutrals?.baron) ts.smiteBaron++; else ts.smiteDragon++; }
      }
    };
    //  feature/moba-spectacle-vision（objSkillV1）：本 tick 到期的「技能打中立目標」傷害。
    //  用與普攻相同的結算路徑（成員 ⇒ applyMemberHits；龍／巴龍 ⇒ hp／dmgBy／participants）。
    if (R.objSkillV1 && this.heroSkillsOn && this._objSkillHits?.length) {
      const due = this._objSkillHits.filter((h) => h.at <= this.t + 1e-9);
      this._objSkillHits = this._objSkillHits.filter((h) => h.at > this.t + 1e-9);
      for (const h of due) {
        const o = N.list.find((x) => x.id === h.objectiveId);
        if (!o || !o.alive || h.p.dead || !(h.amount > 0 || h.rule?.mechanic === "area-mark")) continue;
        if (o.members) {
          const victim = o.members.find((m) => m.id === h.memberId && m.alive && m.hp > 0);
          if (victim) {
            applyMemberHits(o, victim, [{ p: h.p, amount: h.amount * this._nonHeroSkillDamageAmp(victim) }]);
            const effect = victim.alive && this._nonHeroSkillEffect(victim, h.rule, "camp", h.p.id);
            if (effect) this.pushFx({ type: "ult", pos: { ...victim.pos }, sourceId: h.p.id,
              targetId: victim.id, targetKind: "neutral", ability: `hero:${h.slot}`,
              skillId: h.rule.skillId, feedback: "skill", style: effect });
            o.hitAt = this.t; syncCamp(o);
          }
        } else {
          const applied = Math.min(Math.max(0, o.hp), h.amount * this._nonHeroSkillDamageAmp(o));
          o.hp -= applied; o.dmgBy[h.p.side] += applied; o.participants.add(h.p.id); o.hitAt = this.t;
          const effect = o.hp > 0 && this._nonHeroSkillEffect(o, h.rule, "boss", h.p.id);
          if (effect) this.pushFx({ type: "ult", pos: { ...o.pos }, sourceId: h.p.id,
            targetId: o.id, targetKind: "neutral", ability: `hero:${h.slot}`,
            skillId: h.rule.skillId, feedback: "skill", style: effect });
        }
      }
    }
    for (const key of ["dragon", "baron"]) {
      const o = N[key];
      if (!o.alive) { if (this.t >= o.respawnAt) reset(o); }
      else {
        const b = alive.filter((p) => p.side === "blue" && dist(p.pos, o.pos) < 9);
        const r = alive.filter((p) => p.side === "red" && dist(p.pos, o.pos) < 9);
        const side = b.length > r.length ? "blue" : r.length > b.length ? "red" : null;
        if (side) {
          const members = side === "blue" ? b : r;
          const dmg = members.reduce((s, p) => s + p.power, 0) *
            this._dragonPowerK(side) * R.objDmgK * dt;
          o.hp -= dmg; o.dmgBy[side] += dmg; o.hitAt = this.t;
          for (const p of members) o.participants.add(p.id);
          // S29B2：打龍/巴龍的可視化彈道（每秒最多 2 條；純呈現，零 rng）
          if (fxTick) for (const p of (R.objSkillV1 && this.heroSkillsOn ? members : members.slice(0, 2))) {
            this.pushFx({
              type: "line", pos: { x: p.pos.x, y: p.pos.y }, target: { ...o.pos }, color: SIDE[side],
              sourceId: p.id, targetId: o.id, ability: `${p.role}:basic`, feedback: "attack",
            });
          }
        }
        // Boss 會黏著坑內最近的真實英雄反擊；不執行最後一擊，以免破壞
        // Σk == Σd 的既有公平性／結果契約。attackAt/targetId 同步給地圖與 HUD。
        o.atkCd = Math.max(0, (o.atkCd ?? 0) - dt);
        //  L Hotfix 2：只挑**還打得動**的目標。舊碼永遠鎖最近的人，一旦最近的人
        //  被打到 1 HP 下限（Boss 不執行擊殺），`amount` 就恆為 0 ⇒ Boss 既不出手
        //  也不重置冷卻，之後整段站在那裡不動作（實測 249/1500 tick 有人在坑內
        //  卻完全沒反應）。改成跳過打不動的人，坑裡只要還有人就會挨打。
        const bossTargets = [...b, ...r].filter((p) => p.hp > 1.01).sort((a, z) =>
          dist(a.pos, o.pos) - dist(z.pos, o.pos) || String(a.id).localeCompare(String(z.id)));
        const bossTarget = bossTargets[0] ?? null;
        o.targetId = bossTarget?.id ?? null;
        if (bossTarget && o.atkCd <= 0) {
          const interval = key === "baron" ? R.baronAttackInterval : R.dragonAttackInterval;
          const raw = (key === "baron" ? R.baronAttackDamage : R.dragonAttackDamage)
            * this._phaseScale(R.neutralPhaseDmgMax);
          const amount = Math.min(
            raw / this._dragonGuardK(bossTarget.side),
            Math.max(0, bossTarget.hp - 1));
          if (amount > 0) {
            bossTarget.hp -= amount * this._heroGuardFactor(bossTarget);
            o.atkCd = interval; o.attackAt = this.t;
            this.pushFx({
              type: "neutral", pos: { ...o.pos }, target: { ...bossTarget.pos },
              color: key === "dragon" ? 0xb794f6 : 0xfbbf24,
              sourceId: o.id, targetId: bossTarget.id, ability: `boss:${key}`,
              feedback: "attack", style: key === "dragon" ? "wingBolt" : "monsterClaw",
              width: key === "dragon" ? 1.65 : 1.9,
            });
          }
        }
        trySmite(o);
        if (o.hp <= 0) {
          o.alive = false; o.deathAt = this.t; o.respawnAt = this.t + o.respawn;
          const kt = o.dmgBy.blue > o.dmgBy.red ? "blue" : o.dmgBy.red > o.dmgBy.blue ? "red"
            : b.length > r.length ? "blue" : r.length > b.length ? "red" : null;
          o.killerTeam = kt;
          let bountyPaid = 0;
          if (kt) {
            this._dmgGold(kt, key === "baron" ? 400 : 200);
            //  Objective Stakes v1：落後方逆轉賞金（團隊金錢差，決定性、不耗 rng）。
            if (this._objStakesOn()) {
              const gap = (kt === "blue" ? this.rGold - this.bGold : this.bGold - this.rGold);
              if (gap >= R.objStakesBountyGap) {
                const bounty = Math.round(Math.min(R.objStakesBountyMax, gap * R.objStakesBountyRatio));
                this._dmgGold(kt, bounty);
                o.lastBounty = bounty;
                bountyPaid = bounty;
              }
            }
            if (this.itemsOn) this.items.earnObjective(kt, key, this.players);
            if (R.matchXp) this._awardObjectiveXp(kt, key);
            // 巴龍 buff：擊殺方限時兵線強化（收尾機制；不是傷害/勝率係數，是攻城節奏）
            if (key === "baron" && this.fsm3) this.fsm3[kt].baronBuffUntil = this.t + R.baronBuffT;
            // 巨龍脈動：本場永久團隊層數（最多 dragonMaxStacks），死亡不移除。
            if (key === "dragon" && this.fsm3) {
              this.fsm3[kt].dragonStacks = Math.min(
                R.dragonMaxStacks, (this.fsm3[kt].dragonStacks ?? 0) + 1);
            }
            //  Objective Stakes：大型物件擊殺的正式事件紀錄（UI 提示／Replay／量測共用；只記錄，不影響模擬、不耗 rng）。
            const stacks = this._dragonStacksV3(kt);
            this.objectiveLog.push({ seq: ++this._objLogSeq, t: this.t, key, side: kt, bounty: bountyPaid,
              //  龍魂只在 Objective Stakes 開啟時存在（v16 正式規則 OFF）⇒ 關閉時不得標記，否則 UI 會提示一個沒有效果的「取得龍魂」
              dragonStacks: stacks, soul: this._objStakesOn() && key === "dragon" && stacks >= R.dragonMaxStacks && !this._soulLogged?.[kt],
              ...(key === "baron" && this.fsm3 ? { baronUntil: this.fsm3[kt].baronBuffUntil } : {}) });
            if (key === "dragon" && stacks >= R.dragonMaxStacks) (this._soulLogged ??= {})[kt] = true;
            if (this.objectiveLog.length > 40) this.objectiveLog.shift();
          }
          this.pushFx({ type: "ult", pos: { ...o.pos }, color: key === "dragon" ? 0xb794f6 : 0xfbbf24, exp: 0.8 });
        }
      }
    }
    for (const c of N.camps) {
      // D-fix3：營地成員各自依死亡時刻重生；不再把整營一次回滿／一起出現。
      for (const m of c.members ?? []) {
        if (!m.alive && this.t >= m.respawnAt) resetMember(c, m);
      }
      syncCamp(c);
      if (!c.alive) { c.state = "dead"; c.targetId = null; continue; }
      c.atkCd = Math.max(0, (c.atkCd ?? 0) - dt);
      if (c.members) for (const m of c.members) {
        m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
      }

      // Milestone C：營地使用黏著目標；目標死亡、離營或把怪拉出 leash 才回營。
      const eligible = alive.filter((p) =>
        dist(p.pos, c.homePos) <= R.campLeashRange &&
        dist(p.pos, c.pos) <= R.campAggroRange);
      const hadTarget = !!c.targetId;
      let target = c.targetId ? eligible.find((p) => p.id === c.targetId) : null;
      if (!target && c.state !== "return") {
        target = eligible.slice().sort((a, b) =>
          dist(a.pos, c.pos) - dist(b.pos, c.pos) || String(a.id).localeCompare(String(b.id)))[0] ?? null;
        c.targetId = target?.id ?? null;
      }
      if (c.state === "return" || dist(c.pos, c.homePos) > R.campLeashRange ||
          (hadTarget && !target)) {
        c.state = "return"; c.targetId = null;
        if (moveToward(c, c.homePos, R.campReturnSpeed) <= 0.05) {
          // leash reset：回到出生點才回滿，清掉本次傷害歸屬，避免隔牆拖怪取利。
          c.pos.x = c.homePos.x; c.pos.y = c.homePos.y;
          c.hp = c.maxHp; c.participants.clear(); c.dmgBy.blue = 0; c.dmgBy.red = 0;
          if (c.members) for (const m of c.members) {
            if (!m.alive) continue;
            m.hp = m.maxHp; m.targetId = null; m.atkCd = 0;
            if (this.heroSkillsOn && R.nonHeroSkillV1) {
              m.heroSkillSlowUntil = 0; m.heroSkillRootUntil = 0; m.heroSkillStunUntil = 0;
              m.heroSkillMarkUntil = 0; m.heroSkillSlowFactor = 1; m.heroSkillMarkAmp = 0;
            }
            m.hitAt = -Infinity; m.attackAt = -Infinity;
            m.participants.clear(); m.dmgBy.blue = 0; m.dmgBy.red = 0;
          }
          c.state = "idle";
        }
      } else if (target) {
        const gap = dist(c.pos, target.pos);
        c.state = gap <= R.campAttackRange ? "attack" : "chase";
        if (gap > R.campAttackRange) {
          const controlled = this.heroSkillsOn && R.nonHeroSkillV1;
          const living = c.members?.filter((m) => m.alive && m.hp > 0) ?? [];
          // Camp members share a formation center; any rooted member anchors
          // that formation, while each stunned member separately loses attacks.
          const rooted = controlled && living.some((m) => this.t < Math.max(m.heroSkillRootUntil ?? 0, m.heroSkillStunUntil ?? 0));
          const slow = controlled ? living.reduce((v, m) => this.t < (m.heroSkillSlowUntil ?? 0)
            ? Math.min(v, m.heroSkillSlowFactor) : v, 1) : 1;
          if (!rooted) moveToward(c, target.pos, R.campMoveSpeed * slow);
        }
      } else {
        c.state = "idle"; c.targetId = null;
        // 小幅決定性巡遊；半徑遠小於營地 clearR，不會穿進牆或路線。
        const a = this.t * R.campIdleSpeed + c.idlePhase;
        moveToward(c, {
          x: c.homePos.x + this._cos(a) * R.campIdleRadius,
          y: c.homePos.y + this._sin(a) * R.campIdleRadius,
        }, R.campMoveSpeed * 0.45);
      }

      // 群體會一起追擊／回營，但每個存活成員各自選目標、計算距離與攻擊 CD。
      // 因此兩位英雄進營時可各自拉到仇恨；一隻死亡不會讓同營其它成員同步死亡。
      syncCamp(c);
      if (c.state === "return") {
        if (c.members) for (const m of c.members) m.targetId = null;
      } else if (c.members) {
        for (const m of c.members) {
          if (!m.alive || m.hp <= 0) { m.targetId = null; continue; }
          let memberTarget = m.targetId ? eligible.find((p) => p.id === m.targetId) : null;
          if (!memberTarget) {
            memberTarget = eligible.slice().sort((a, b) =>
              dist(a.pos, m.pos) - dist(b.pos, m.pos) ||
              String(a.id).localeCompare(String(b.id)))[0] ?? null;
            m.targetId = memberTarget?.id ?? null;
          }
          if (!memberTarget || dist(m.pos, memberTarget.pos) > R.campAttackRange || m.atkCd > 0
            || this.t < (m.heroSkillStunUntil ?? 0)) continue;
          //  L Hotfix 2：Buff 野怪比小野怪更痛（產品目標：前期不能完全無壓力）
          const campDmgBase = c.type === "buff"
            ? (R.buffCampAttackDamage ?? R.campAttackDamage) : R.campAttackDamage;
          const amount = Math.min(
            campDmgBase * this._phaseScale(R.neutralPhaseDmgMax) / this._dragonGuardK(memberTarget.side),
            Math.max(0, memberTarget.hp - 1));
          if (amount <= 0) continue;
          memberTarget.hp -= amount * this._heroGuardFactor(memberTarget);
          m.atkCd = R.campAttackInterval; m.attackAt = this.t;
          c.atkCd = Math.max(c.atkCd, R.campAttackInterval); c.attackAt = this.t;
          this.pushFx({
            type: "neutral", pos: { ...m.pos }, target: { ...memberTarget.pos },
            color: c.type === "buff" ? 0xfbbf24 : 0xa3e635,
            sourceId: m.id, targetId: memberTarget.id, ability: "neutral:basic",
            feedback: "attack", style: "monsterClaw", width: m.index === 0 ? 1.25 : 0.78,
            exp: 1.1, life: 1.1,
          });
        }
      }

      const livingMembers = (c.members ?? []).filter((m) => m.alive && m.hp > 0)
        .sort((a, b) => a.index - b.index);
      //  v36（jungleCamp "v3"）：在營地裡的人才打得到野怪——與上面「誰能當目標」同一個條件。以前從外側先打到外圍小怪 ⇒ 下一刻判定離營、補滿。
      const campHits = (this._coreV36?.finishCamp ? eligible : alive).filter((p) => p.role === "jungle")
        .map((p) => {
          const victim = livingMembers.slice().sort((a, b) =>
            dist(p.pos, a.pos) - dist(p.pos, b.pos) || a.index - b.index)[0] ?? null;
          if (!victim || dist(p.pos, victim.pos) > 3.5) return null;
          return {
            p, victim,
            amount: p.power * this._dragonPowerK(p.side) * R.campDmgK * dt * (this.itemsOn ? this.items.campDamageK(p) : 1),
          };
        })
        .filter(Boolean)
        .sort((a, b) => String(a.p.id).localeCompare(String(b.p.id)));
      for (const victim of livingMembers) {
        const hits = campHits.filter((hit) => hit.victim === victim);
        if (hits.length) applyMemberHits(c, victim, hits);
      }
      if (campHits.length) {
        c.hitAt = this.t;
        syncCamp(c);
        if (c.state !== "return" && !c.targetId) {
          const target = campHits.slice().sort((a, b) =>
            dist(a.p.pos, c.pos) - dist(b.p.pos, c.pos) ||
            String(a.p.id).localeCompare(String(b.p.id)))[0].p;
          c.targetId = target.id; c.state = "chase";
        }
        // S29B2：打野清怪的可視化彈道（每秒一條；純呈現，零 rng）
        if (fxTick) for (const { p, victim } of campHits) this.pushFx({
          type: "line", pos: { x: p.pos.x, y: p.pos.y },
          target: { ...victim.pos }, color: SIDE[p.side],
          sourceId: p.id, targetId: victim.id, ability: `${p.role}:basic`,
          feedback: "attack",
        });
      }
      trySmite(c);
      syncCamp(c);
      if (c.hp <= 0) {
        c.alive = false; c.state = "dead"; c.targetId = null;
      }
    }
    // legacy 鏡射（alive/respawn/contested/hp%）——舊消費者唯一的讀取面
    for (const key of ["dragon", "baron"]) {
      const o = N[key], m = this[key];
      m.alive = o.alive;
      m.hp = o.alive ? (o.hp / o.maxHp) * 100 : 0;
      m.respawn = o.alive ? 0 : Math.max(0, o.respawnAt - this.t);
      m.contested = o.alive &&
        alive.some((p) => p.side === "blue" && dist(p.pos, o.pos) < 9) &&
        alive.some((p) => p.side === "red" && dist(p.pos, o.pos) < 9);
    }
  }

  /**
   * 交戰步驟（自 tick 內聯區塊抽出，行為逐字保留）：回血 / 選敵 / 造成傷害 / 推塔。
   * v1：在移動迴圈內就地呼叫（舊行為）。
   * v2：全員移動完後才統一呼叫 ⇒ 所有人看到的是彼此的**最終位置**，與迭代順序無關。
   */
  _basicAttackPower(p, dt, lateFactor, bonus, buffed) {
    const R = this.rules;
    return (p.power * dt * R.dmgK + bonus) * lateFactor * (buffed ? R.combatBuffDamageK : 1) *
      this._dragonPowerK(p.side);
  }

  _combatStep(p, effLane, alive, dt, lateFactor, pendingHits) {
    const R = this.rules;
    const K = this.tacticOn ? this.director.knobs(p.side) : null;
    const S = this.tacticOn ? this._tac[p.side] : null;
    // 回血：靠泉水快速回、脫離戰鬥緩慢回
    const nearFountain = dist(p.pos, FOUNTAIN[p.side]) < 10;
    //  M2（Q3）：走路進泉水也開購買窗（進入的那一 tick；復活／回城落地已開過窗不重複）
    if (this.itemsOn) this.items.fountainEdge(p, nearFountain, this.t, (q) => this._applyMatchLevel(q));
    // S29（順序偏差修正 ③）：舊碼 alive.find ⇒ 一律打「陣列索引最小」的敵人
    //   （藍方永遠先集火 r1、紅方永遠先集火 b1）。改為打**最近的**敵人 ⇒ 順序無關。
    const evolution = this._heroMechanics;
    const buffed = R.neutralObjectives && (this.t < (p.redBuffUntil ?? 0) || this.t < (p.blueBuffUntil ?? 0));
    const occupied = evolution ? evolution.occupyAttack(p, this._basicAttackPower(p, dt, lateFactor, 0, buffed) *
      this._heroSkillPowerFactor(p)) : false;
    const baseRange = this._engageRange(p);
    const combatRange = occupied ? 0 : evolution ? evolution.attackRange(p, baseRange) : baseRange;
    let foe = null;
    //  P0-3 ④：集火品質。只有 playerStatsOn 時才收集候選（省掉基準路徑的配置）。
    const cands = this.playerStatsOn ? [] : null;
    const taunter = this._heroTaunter(p);
    if (taunter) {
      foe = dist(p.pos, taunter.pos) < combatRange ? taunter : null;
    } else if (R.nearestTarget) {
      //  Milestone M：交戰距離改由戰鬥原型決定（近戰 ≈4.0–4.3、遠程 ≈7.9–8.4）。
      //  未啟用原型層 ⇒ `_engageRange` 回傳 8 ⇒ 逐位元是舊行為。
      let bd = combatRange;
      for (const q of alive) {
        if (q.side === p.side || q.dead || this._heroSkillStealthed(q)) continue;
        const dd = dist(p.pos, q.pos);
        if (dd >= bd) continue;
        if (R.engagementFsm) {
          // S29B1：撤退中的敵人一旦脫出貼身圈就放手（除非我正在 CHASE 他）——
          //   修掉「99% 受害者死時已在撤退」的死亡行軍（audit 實測數字）。
          if (q.retreating && dd > R.contactKeep && p.chaseId !== q.id) continue;
          // 自己在撤退/脫戰/回線：不主動出手；貼身（≤contactKeep）被纏住仍會還手。
          if ((p.retreating || p.fsm === "DISENGAGE" || p.fsm === "RETURN") && dd > R.contactKeep) continue;
        }
        //  v20 Combat Intent：Trade 的退開段只在貼身時還手（走位分支同時在拉開距離）。
        if (R.combatIntentV20 && dd > R.contactKeep && this._tradeOutV20(p)) continue;
        if (cands) cands.push(q);
        bd = dd; foe = q;
      }
      //  決策／地圖意識／應變高 ⇒ 有機會改打**射程內血量最低**的敵人，
      //  而不是機械式地打最近的。中性 ⇒ 係數 0 ⇒ 不擲骰、行為不變。
      //  ⚠ 這只換目標，不改任何傷害數字。
      if (foe && cands && cands.length > 1 && this._qualRoll(p, "focusRate")) {
        let best = foe;
        for (const q of cands) if (q.hp < best.hp) best = q;
        p.focusPick = (p.focusPick ?? 0) + 1;
        if (best !== foe) { p.focusSwap = (p.focusSwap ?? 0) + 1; foe = best; }
      }
      //  v20 ③：回應了集火／殘血呼叫 ⇒ 呼叫的目標在射程內就打它（走位分支已往它靠）。
      if (foe && R.teamCallV20 && p.callV20 && this.t < p.callV20.until && p.callV20.targetId) {
        const cq = alive.find((q) => q.id === p.callV20.targetId && !q.dead && !this._heroSkillStealthed(q));
        if (cq && dist(p.pos, cq.pos) < combatRange) foe = cq;
      }
    } else {
      const legacyRange = combatRange;
      foe = alive.find((q) => q.side !== p.side && !q.dead && dist(p.pos, q.pos) < legacyRange) ?? null;
    }
    // S29B1：連續接觸起點（killContext.startedAt/duration 的資料來源）
    if (R.engagementFsm) p.contactSince = foe ? (p.contactSince ?? this.t) : null;
    //  Milestone J：點燃期間回復量打折（未啟用技能層 ⇒ healK 恆為 1 ⇒ 逐位元不變）
    let healK = (this.spellsOn && this.t < (p.healCutUntil ?? 0)) ? (1 - R.igniteHealCut) : 1;
    //  M2：裝備重傷與點燃取較強者（不相加）
    if (this.itemsOn) healK = this.items.healK(p, this.t, healK);
    //  Milestone M1.5：三段式回復（交戰中／脫戰延遲後／泉水），數值全部來自 R.regen 單一設定源。
    //  舊規則集（v1/v2）沒有 regen 契約 ⇒ 走下面的 legacy 分支 ⇒ 歷史基準逐位元不變。
    const RG = R.regen;
    if (RG) {
      const inFountain = nearFountain;
      let pctPerSec;
      if (inFountain) pctPerSec = RG.fountainPctPerSec;
      else {
        //  lastDamagedAt 由 tick 尾端的統一比對點寫入（涵蓋英雄／技能／塔／小兵／野怪／Boss）
        const since = this.t - (p.lastDamagedAt ?? -Infinity);
        const settled = since >= RG.outOfCombatDelaySec;
        //  Retreat Hold：退守自家塔時的恢復速率。
        //  ⚠ 這不是「調高回血」——它補的是撤退生命週期裡**缺掉的 recovery 階段**。
        //  舊數值下野外恢復（0.75%/秒）相對泉水（10%/秒）慢 13 倍，
        //  ⇒「回家」在經濟上完全支配「就地恢復」，退守狀態即使存在也沒人用得起
        //  （實測：只加退守目標、不改速率 ⇒ 段落時長 18.2→37.0 秒、
        //   完整往返成本 65.7→72.5 秒，反而更糟）。
        //  作用範圍極窄：**只有**撤退中、未惡化到非回家不可、已退到自家前線塔
        //  且該塔附近無敵人時才套用；仍受既有的「脫戰 7 秒延遲」與
        //  「交戰中不回血」兩道閘門管制 ⇒ 不影響換血、追擊或塔下壓力。
        const outRate = (R.retreatHoldV1 && p.retreatHolding)
          ? R.retreatHoldRegenPctPerSec : RG.outOfCombatPctPerSec;
        pctPerSec = (!foe && settled) ? outRate : RG.inCombatPctPerSec;
      }
      //  M2：裝備每秒回復（E4）疊在三段式之上；未啟用 ⇒ 與舊碼同一個乘數
      const itemRegen = this.itemsOn ? this.items.regenBonus(p) : 0;
      const h = Math.min(p.maxHp, p.hp + p.maxHp * (itemRegen ? pctPerSec + itemRegen : pctPerSec) * dt * healK) - p.hp;
      p.hp += h; p.heal += h;
      p.regenMode = inFountain ? "fountain"
        : pctPerSec === R.retreatHoldRegenPctPerSec ? "retreatHold"
          : pctPerSec === RG.outOfCombatPctPerSec ? "outOfCombat"
            : (foe ? "combat" : "waiting");
    } else {
      if (nearFountain) { const h = Math.min(p.maxHp, p.hp + p.maxHp * 0.20 * dt * healK) - p.hp; p.hp += h; p.heal += h; }
      else if (!foe) { const h = Math.min(p.maxHp, p.hp + p.maxHp * 0.02 * dt * healK) - p.hp; p.hp += h; p.heal += h; }
    }
    //  P0-3 ②：無效攻擊率。空揮的那一 tick 不造成傷害，但**其餘語意不變**
    //  （接戰狀態、仇恨、特效仍照舊）——所以只用旗標跳過傷害段，不動 `foe`。
    //  ⚠ 誠實揭露：期望值上等同少量 DPS 損失。任何「無效攻擊」機制都必然如此；
    //    差別在於這是**離散事件**，沒有把能力乘進傷害式（S28 紅線）。
    const heroControlled = this.heroSkillsOn && this.t < (p.heroSkillControlUntil ?? 0);
    let wasted = false;
    if (foe && !heroControlled) {
      p.atkTicks = (p.atkTicks ?? 0) + 1;
      if (this._qualRoll(p, "attackWaste")) { p.atkWasted = (p.atkWasted ?? 0) + 1; wasted = true; }
    }
    if (foe && !wasted && !heroControlled) {
      // S29：dmgK 由規則集決定（v1 0.92 ⇒ TTK 20–30 秒、前 5 分鐘幾乎零擊殺）
      const hasRedBuff = R.neutralObjectives && this.t < (p.redBuffUntil ?? 0);
      const hasBlueBuff = R.neutralObjectives && this.t < (p.blueBuffUntil ?? 0);
      // 兩座固定 Buff camp 在地圖上分屬不同側；共同傷害收益必須等值，否則會把
      // presentation 類型變成陣營公平性。紅＝命中減速，藍＝移速＋技能循環。
      const empowered = this.heroSkillsOn && this.t < (p.heroSkillEmpowerUntil ?? 0);
      const empowerSkillId = empowered ? p.heroSkillEmpowerSkillId : null;
      const empowerBonus = empowered
        ? (p.heroSkillEmpowerDamage ?? 0) + p.power * (p.heroSkillEmpowerPowerRatio ?? 0)
        : 0;
      const dmgAmt = this._basicAttackPower(p, dt, lateFactor, empowerBonus, hasRedBuff || hasBlueBuff) /
        this._dragonGuardK(foe.side) * this._heroSkillPowerFactor(p)
        * this._heroSkillDamageFactor(foe) * (this.heroPassivesOn ? this._heroPassiveDamageK(p, foe) : 1);
      if (empowered) {
        p.heroSkillEmpowerUntil = 0;
        p.heroSkillEmpowerDamage = 0;
        p.heroSkillEmpowerPowerRatio = 0;
        p.heroSkillEmpowerSkillId = null;
      }
      //  M2：裝備屬性把 D0（dmgAmt，一個係數都不改）拆成物理／魔法並做減傷（E1–E2）
      const itemHit = this.itemsOn ? this._heroGuardHit(foe, this.items.resolveHit(p, foe, dmgAmt, dt, lateFactor)) : null;
      p.dmg += itemHit ? itemHit.total : dmgAmt * this._heroGuardFactor(foe); foe.hitBy.set(p.id, this.t); // Sprint06：傷害/助攻追蹤（附加）
      //  Combat Quality v1：記下「剛攻擊敵方英雄」⇒ 附近敵方小兵反擊（純資料，不改本次傷害）。
      if (R.cqMinionV1) p.heroAggroAt = this.t;
      //  Milestone J：淨化後的短暫免疫期內不再被掛上減速（否則解了等於沒解）。
      const cleansed = this.spellsOn && this.t < (foe.cleanseUntil ?? 0);
      if (hasRedBuff && !cleansed) foe.redSlowUntil = Math.max(foe.redSlowUntil ?? 0, this.t + R.redBuffSlowT);
      if (R.towerAttackInterval) {
        // Milestone C：英雄在敵方塔下攻擊該塔隊友時，短時間成為優先仇恨目標。
        // 只記錄事實，不改英雄傷害；塔端仍會檢查射程與存活。
        //  M4b.5：與塔開火同一個射程——守方在射程內、攻擊者也在射程內 ⇒ 塔轉火
        const threatened = Object.values(this.towers).some((tw) =>
          tw.hp > 0 && tw.side === foe.side &&
          (R.towerSafetyV1
            ? dist(foe.pos, tw.pos) <= this.towerRange(tw) && dist(p.pos, tw.pos) <= this.towerRange(tw)
            : dist(foe.pos, tw.pos) <= R.towerAggroRange + 1 && dist(p.pos, tw.pos) <= R.towerAggroRange));
        if (threatened) p.towerThreatUntil = this.t + R.towerChampionThreatT;
      }
      if (p.atkCd <= 0) {
        // Milestone B.2：沿用既有傷害 tick，只附加呈現語意；不改傷害/CD/rng 次數。
        const power = this.rng() < 0.2;
        this.pushFx({
          type: power ? "ult" : "line",
          pos: { ...p.pos }, target: { ...foe.pos }, color: SIDE[p.side],
          sourceId: p.id, targetId: foe.id,
          ability: empowered ? empowerSkillId : `${p.role}:${power ? "power" : "basic"}`,
          feedback: empowered || power ? "skill" : "attack",
        });
        p.atkCd = 0.5 * (hasBlueBuff ? R.blueBuffCooldownK : 1);
        this._passiveEvent('attack-beat', p, foe);
      }
      if (R.simultaneousCombat) pendingHits.push(itemHit ? [p, foe, dmgAmt, itemHit, empowerSkillId] : [p, foe, dmgAmt]);
      else if (itemHit) {
        if (this._heroMechanics) this._applyItemHit(p, foe, itemHit, empowerSkillId ? { skillId: empowerSkillId } : null, dmgAmt);
        else this.items.applyDamage(foe, itemHit, this.t);
        const hits = [[p, foe, dmgAmt, itemHit]];
        this.items.afterDamage(hits, this.players, this.t, (q) => this._igniteCut(q));
        this._heroMechanics?.afterDamage(hits);
        if (foe.hp <= 0 && !foe.dead) this._resolveKill(p, foe);
      } else { this._damageHero(foe, dmgAmt); if (foe.hp <= 0 && !foe.dead) this._resolveKill(p, foe); }
    }
    //  Combat Quality v1：沒有英雄目標、沒被控制 ⇒ 處理兵線（補刀優先）。
    if (R.cqHeroFarmV1 && !occupied && !foe && !heroControlled) this._heroFarmStep(p, alive, dt, lateFactor);
    //  Tactical AI Phase 1（v19）：攻城窗中（st「圍攻」）實際攻擊的建築＝塔區判斷用的同一座 canonical siege target
    //  （_siegeTargetV19）。舊式只打自己這一路的前線建築 ⇒ 走進窗目標塔射程卻打不到（白挨塔 Audit：約 8% 的塔傷）。
    let tw = this._siegeTargetV19(p, p.state) ?? this.frontStructure(p.side, effLane, p.pos);
    // 可攻塔判定：v1/v2 = 塔邊有任何敵人就完全打不了塔（Legacy 簡化）。
    // S29B1（v3）：塔邊**人數優勢**即可強攻——否則只要守方站一個人在主堡旁，
    //   圍攻永遠零進度，比賽收不掉（實測主堡 7200 HP 要磨 18 分鐘）。
    let canSiege = false;
    if (tw && dist(p.pos, tw.pos) < 6) {
      if (R.engagementFsm) {
        canSiege = this._siegeAllowedV3(p, tw, alive);
      } else canSiege = !alive.some((q) => q.side !== p.side && dist(q.pos, tw.pos) < 9);
    }
    if (canSiege && !occupied && !heroControlled) {
      // S29B1（v3）：沒有己方兵線抵塔 ⇒ 拆塔效率大減（孤軍不融塔；修 6 分鐘推穿主堡）
      let soloK = 1;
      //  ── M1.5：基地建築的兵線硬閘門 ──────────────────────────────────────
      //  在此之前「兵線」對建築只是傷害倍率（`soloK`），而且主堡完全跳過判定
      //  ⇒ 五個人可以在沒有任何小兵的情況下直接拆穿基地，兵線在收尾階段沒有意義。
      //  M1.5 把**門牙塔與主堡**改成硬閘門：沒有己方兵線抵達就完全打不動，
      //  逼收尾回到「先推兵線、再進基地」的真實 MOBA 節奏。
      //  ⚠ 這條之所以現在才能收，是因為本次同步修好了兵線推進（縱隊 + 強化兵）；
      //    在那之前門牙塔前**永遠**不可能有兵線，硬閘門會讓比賽收不掉。
      //  ⚠ 路上的三座塔不套用（維持 Milestone F 的分級懲罰，孤軍推塔只是慢，不是零）。
      //  M4b.6：門牙塔的「沒有兵線 ⇒ 傷害歸零」硬閘門改成既有的 `nexusGuardNoWaveK` 倍率。
      //  ⚠ 兩個理由：
      //    ① **LoL 一致性**（Owner 2026-09-16）：LoL 沒有「沒有小兵就完全拆不動塔」這條規則，
      //       只有效率差別；硬歸零是本專案 M1.5 為了收尾節奏加的。
      //    ② 塔改成單一射程之後，門牙塔在 12.8 就開始清兵 ⇒ 兵線抵達基地前先被清光 ⇒
      //       硬閘門永遠不開。實測 seed 1000：清空一路只花 19.7 分，之後 17.4 分門牙塔都不掉血。
      //  主堡（nexus）維持硬閘門不變。
      const softGuard = R.towerSafetyV1 && R.baseSiegeGate === "guardsSoft" && tw.lane === "nexus_guard";
      const gateHard = R.nexusWaveGate && !softGuard &&
        (tw.lane === "nexus_guard" || tw.lane === "nexus");
      if (R.engagementFsm && (tw.lane !== "nexus" || gateHard)) {
        const hasWave = this._hasWaveAtStructure(p.side, tw);
        if (!hasWave && gateHard) soloK = 0;
        else if (!hasWave) {
          // Milestone F：這個懲罰的原意是「**孤軍**拆不動」，不是「沒有兵線就永遠
          //   拆不動」。實測 baseline 打贏一波後三、四個人站在塔下，仍吃 0.30
          //   ⇒ 22 秒的主動權窗根本推不掉一座塔，轉化率因此卡在 ~0.23。
          //   改為依**同時攻擊同一座建築的人數**分級：單人維持原懲罰，
          //   成群集火給 heroTowerGroupK（仍低於有兵線的 1.0）。
          const groupN = alive.filter((q) =>
            q.side === p.side && !q.dead && dist(q.pos, tw.pos) < 6).length;
          soloK = groupN >= (R.heroTowerGroupMin ?? Infinity)
            ? (R.heroTowerGroupK ?? R.heroTowerSoloK)
            : R.heroTowerSoloK;
          // Milestone F 收尾校準：門牙塔（`nexus_guard`）的「沒有兵線」不是戰術選擇
          //   ——小兵路線根本沒有延伸進基地廣場（見建構子 nexus_guard 的 `t` 註解），
          //   那裡**永遠**不可能有兵線。對它套用「帶兵才拆得動」的懲罰等於要求一件
          //   做不到的事，實測收尾階段門牙塔前平均只有 1.4 人 ⇒ 全程吃 0.30。
          //   只解除「不可能達成的前提」，不動塔血、不動 heroTowerDmg、
          //   也不加速任何一座路上塔。
          //   M1.5：兵線修好後這個放寬已不需要，`nexusWaveGate` 啟用時走不到這裡；
          //   保留分支是為了舊規則集（未開 `nexusWaveGate`）仍逐位元不變。
          if (tw.lane === "nexus_guard") {
            soloK = Math.max(soloK, R.nexusGuardNoWaveK ?? R.heroTowerSoloK);
          }
        }
      }
      const structureFactor = R.structureAccelT ? 1 + Math.max(0, this.t - R.structureAccelT) / R.structureAccelDiv : 1;
      const baronK = this.fsm3 && this.t < (this.fsm3[p.side].baronBuffUntil ?? 0)
        ? (R.baronHeroSiegeK ?? 1) : 1;
      //  ⚠ 旗標關閉時必須保留原本的乘法順序（浮點結果逐位元相同，check_moba_items_m2 G1）。
      const td = this._nexusSiegeCapped(tw)
        ? R.heroTowerDmg * soloK * baronK * dt * Math.min(lateFactor * structureFactor, R.nexusSiegeCapK)
        : R.heroTowerDmg * soloK * baronK * dt * lateFactor * structureFactor;
      if (td <= 0) return;                 // M1.5 硬閘門：沒有兵線 ⇒ 不扣血、也不算推塔波次
      tw.hp -= td; p.twrDmg += td;
      //  feature/moba-spectacle-vision：英雄推塔原本沒有任何攻擊特效（只有塔在開火）⇒ 每秒一條普攻（純呈現、零 rng）。
      //  ⚠ 只在 hero skills 開啟時（skill-off 的 snapshot 串流必須與基準逐位元相同，見 moba-sim.v8 契約）。
      if (R.objSkillV1 && this.heroSkillsOn && Math.floor(this.t) !== Math.floor(this.t - dt)) {
        this.pushFx({ type: "line", pos: { ...p.pos }, target: { ...tw.pos }, color: SIDE[p.side],
          sourceId: p.id, ability: `${p.role}:basic`, feedback: "attack" });
      }
      // S24：推塔波次（同隊 10 秒節流一次的真實計數）
      if (K && this.t - S.pushTick > 10) { S.pushTick = this.t; this.exec[p.side].towerPushes++; }
    }
  }

  /**
   * 擊殺結算（自原本 tick 內聯區塊抽出，行為逐字保留）：
   * 死亡/復活、bK/rK、個人 K/D、助攻（8 秒窗）、擊殺與助攻 XP、賞金、擊殺 feed、
   * 擊殺特效、S24 Gank/入侵歸因。v1 立即呼叫；v2 由 tick 尾端同時結算後呼叫。
   */
  _resolveKill(p, foe) {
    const R = this.rules;
    // S29B1（v3）：死亡計時器隨時間成長（收尾機制——團戰勝利 ⇒ 真實的推進窗）
    foe.dead = true;
    foe.respawn = R.engagementFsm
      ? R.respawnBase + Math.min(this.t / R.respawnScaleT, R.respawnCap)
      : 6 + Math.min(this.t / 30, 20);
    foe.hp = 0;
    this._heroMechanics?.onDeath?.(p, foe);
    if (this._reviveV29) foe.deathAt = this.t;   // v29 heroRevive v1：復活技能（revive-target）需要陣亡時間；v20～v27 不寫
    if (p.side === "blue") this.bK++; else this.rK++;
    p.k += 1; foe.d += 1; // Sprint04：個人統計（附加）
    // Milestone F：這一死算在哪一場團戰頭上（勝負判定的唯一輸入）。
    //   只認距離團戰中心 18 單位內的死亡，避免把另一邊的單殺算進來。
    if (this.fight3 && dist(foe.pos, this.fight3.pos) < 18) {
      this.fight3.deaths[foe.side] += 1;
      this.fight3.members.add(foe.id); this.fight3.members.add(p.id);
    }
    // Milestone F：擊殺 ⇒ 判斷要不要開主動權窗（把人頭換成地圖收益）
    if (R.initiativeWindow) this._maybeInitiativeV3(p, foe);
    const assists = []; // Sprint06：助攻結算（8 秒窗，附加）
    for (const [aid, at] of foe.hitBy) {
      if (aid !== p.id && this.t - at <= 8) {
        const q = this.players.find((x) => x.id === aid && x.side === p.side);
        if (q) { q.a += 1; assists.push(aid); }
      }
    }
    // S29：擊殺/助攻 XP（受害者等級越高，賞金越高）。必須在 hitBy.clear() 之前用 assists。
    if (R.matchXp) {
      const kx = XP.KILL_BASE + XP.KILL_PER_VICTIM_LV * foe.mlv;
      this._addXp(p, kx);
      for (const aid of assists) {
        const q = this.players.find((x) => x.id === aid);
        if (q) this._addXp(q, kx * XP.ASSIST_SHARE);
      }
    }
    foe.hitBy.clear();
    this._dmgGold(p.side, 300); p.gold += 300;
    if (this.itemsOn) this.items.earnKill(p, assists);   // M2：擊殺 300 ＋ 助攻均分 150
    // S29B1：killContext（v3；擊殺當下的真實分類，Timeline/Replay/verifier 消費，
    //   不進 BattleResult.v2——契約不變）
    let ctx = null;
    if (R.killContext) {
      ctx = this._killCtxV3(p, foe, assists);
      this.killContexts.push({ id: this._mid, t: Math.round(this.t * 10) / 10, ...ctx });
      if (this.killContexts.length > 400) this.killContexts.shift();
      foe.deathsT.push(this.t);
      if (foe.deathsT.length > 8) foe.deathsT.shift();
      foe.recallT = 0;   // S29B3：死亡中斷回城引導
      for (const q of this.players) if (q.chaseId === foe.id) q.chaseId = null;   // 目標已死 ⇒ 停止追擊
    }
    this.feed.unshift({ id: this._mid++, killer: p.id, victim: foe.id, side: p.side, assists, vpos: { x: foe.pos.x, y: foe.pos.y }, ...(ctx ? { ctx } : {}) });
    this.feed = this.feed.slice(0, 5);
    this.pushFx({ type: "ult", pos: { ...foe.pos }, color: 0xfbbf24, exp: 0.6 });
    //  v20 觀測：兵線優先擋下參戰後 8 秒內，那場接觸裡有隊友陣亡 ⇒ 可能擋掉了該去的支援。
    for (const h of this._waveHoldLogV20) {
      if (h.hit || h.side !== foe.side || this.t - h.t > 8 || dist(h.pos, foe.pos) > 15) continue;
      h.hit = true; this.tacStatsV20[foe.side].heldThenAllyDied++;
    }
    //  v20 觀測：Gank 成功＝出發後 20 秒內、該路的敵方英雄被打野本人或其助攻擊殺。
    for (const jg of this.players) {
      const g = jg._gankV20;
      if (jg.side !== p.side || jg.role !== "jungle" || !g || g.done || this.t > g.until) continue;
      if (foe.lane === g.lane && (p === jg || assists.includes(jg.id))) { g.done = true; this.tacStatsV20[p.side].gankKill++; }
    }
    // S24：擊殺歸因（真實計數，非編造）——Gank 窗內打野擊殺 / 入侵窗內中野擊殺
    if (this.tacticOn) {
      const S2 = this._tac[p.side];
      if (p.role === "jungle" && this.t < S2.gankUntil) this.exec[p.side].gankKills++;
      if (this.t < (S2.invadeUntil || 0) && (p.role === "jungle" || p.role === "mid")) this.exec[p.side].invadeKills++;
      if (this._invasionV2 && foe._invV2 && !foe._invV2.done) this._invadeEndV2(foe, "killed");   // 入侵者陣亡 ⇒ 失敗原因：killed
    }
  }

  frontTower(attacker, lane) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.frontTower(...arguments));   // C2 det.v2
    const def = attacker === "blue" ? "red" : "blue";
    const arr = [0, 1, 2].map((tier) => this.towers[`${def}_${lane}_${tier}`]).filter(Boolean);
    arr.sort((a, b) => (attacker === "blue" ? a.t - b.t : b.t - a.t));
    return arr.find((tw) => tw.hp > 0) || null;
  }
  laneCleared(side) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.laneCleared(...arguments));   // C2 det.v2
    const def = side === "blue" ? "red" : "blue";
    return ["top", "mid", "bot"].some((ln) => [0, 1, 2].every((tr) => this.towers[`${def}_${ln}_${tr}`].hp <= 0));
  }
  /** 一路清空後先拆兩座門牙塔，最後才能傷害主堡；來源仍是 this.towers。 */
  frontStructure(attacker, lane, from = null) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.frontStructure(...arguments));   // C2 det.v2
    const laneTower = this.frontTower(attacker, lane);
    if (laneTower || !this.laneCleared(attacker)) return laneTower;
    const def = attacker === "blue" ? "red" : "blue";
    const guards = [0, 1].map((i) => this.towers[`${def}_nexus_${i}`])
      .filter((tw) => tw?.hp > 0);
    if (guards.length) {
      const anchor = from ?? posOnLane(lane, attacker === "blue" ? 1 : 0);
      return guards.sort((a, b) =>
        dist(anchor, a.pos) - dist(anchor, b.pos) ||
        a.tier - b.tier)[0];
    }
    return this.towers[`${def}_nexus`] ?? null;
  }
  _dragonStacksV3(side) {
    return this.fsm3 ? Math.max(0, this.fsm3[side]?.dragonStacks ?? 0) : 0;
  }
  _dragonPowerK(side) {
    const R = this.rules;
    if (!this._objStakesOn()) return 1 + this._dragonStacksV3(side) * (R.dragonPowerPerStack ?? 0);
    //  Objective Stakes v1：同一個修正點（英雄對英雄／野怪／巨龍傷害都經過這裡），只換係數。
    const stacks = this._dragonStacksV3(side);
    const soul = stacks >= R.dragonMaxStacks ? R.objStakesSoulPowerK : 1;
    const baron = this.t < (this.fsm3?.[side]?.baronBuffUntil ?? 0) ? R.objStakesBaronPowerK : 1;
    return (1 + stacks * R.objStakesDragonPowerPerStack) * soul * baron;
  }
  _objStakesOn() { return !!(this.rules.objectiveStakesV1 && this.heroSkillsOn && this.fsm3); }
  /** 團隊物件狀態的呈現欄位：龍魂、上限、巴龍總時長、物件帶來的兵線強化（不含自然時間成長）。 */
  _objectiveTeamView(side) {
    const R = this.rules;
    const soul = this._dragonStacksV3(side) >= R.dragonMaxStacks;
    const baron = this.t < (this.fsm3?.[side]?.baronBuffUntil ?? 0);
    return {
      soul, maxStacks: R.dragonMaxStacks, baronDuration: R.baronBuffT,
      minion: {
        fightK: Math.round((soul ? R.objStakesSoulFightK : 1) * (baron ? (R.baronMinionFightK ?? 1) : 1) * 1000) / 1000,
        siegeK: Math.round((baron ? (R.baronMinionK ?? 1) : 1) * 1000) / 1000,
        sources: [...(soul ? ["soul"] : []), ...(baron ? ["baron"] : [])],
      },
    };
  }
  /**
   * Objective Stakes v1：AI 對大型物件的出擊意願修正（加在戰術 knob 的基礎機率上；純讀狀態、決定性、不耗 rng）。
   * 只保留「龍魂攻防」這一條戰略判斷：敵方已達或差一層就龍魂、且我方尚未龍魂 ⇒ 更積極爭奪巨龍
   * （對方龍魂後巨龍仍能讓我方累積層數）；自己差一層 ⇒ 更想拿。
   * ⚠ 2026-09-30 screening 實測：「後期普遍更積極」「人數／血量優勢」「坑邊控制權」「經濟領先打巴龍」「守家」
   *   任何一項讓 AI 普遍更常出擊，都會放大既有地圖／分路不對稱（巨龍靠藍方下路雙人）⇒ 鏡像陣容藍方勝率 55–62%。
   *   這些項目已移除，量測紀錄見 docs/design/MOBA_Objective_Stakes_v1.md；與藍方偏差／地圖對稱一起處理。
   */
  _objectiveUrgency(side, key) {
    const R = this.rules;
    if (key !== "dragon") return 0;
    const foe = side === "blue" ? "red" : "blue";
    const mine = this._dragonStacksV3(side), theirs = this._dragonStacksV3(foe);
    let u = 0;
    if (theirs >= R.dragonMaxStacks - 1 && mine < R.dragonMaxStacks) u += R.objAiSoulDefense;
    if (mine === R.dragonMaxStacks - 1) u += R.objAiSoulSecure;
    return u;
  }
  /** Nexus Siege Cap v1：只對主堡本身生效（其餘建築、以及旗標關閉時，呼叫端走原本的算式）。 */
  _nexusSiegeCapped(tw) {
    return !!(this.rules.nexusSiegeCapV1 && this.heroSkillsOn && tw?.lane === "nexus");
  }
  _dragonGuardK(side) {
    return 1 + this._dragonStacksV3(side) * (this.rules.dragonGuardPerStack ?? 0);
  }
  _phaseScale(max) {
    const R = this.rules;
    if (!this.heroSkillsOn || !R.phaseScalingV1) return 1;
    const phase = clamp((this.t - R.phaseScalingStart) / (R.phaseScalingFull - R.phaseScalingStart), 0, 1);
    return 1 + phase * (max - 1);
  }
  _hasWaveAtStructure(attacker, tw) {
    if (!tw) return false;
    const key = attacker === "blue" ? "bm" : "rm";
    if (this.lanes[tw.lane]) {
      return this.lanes[tw.lane][key].some((m) => Math.abs(m.t - tw.t) < 0.07);
    }
    if (tw.lane === "nexus_guard" || tw.lane === "nexus") {
      return ["top", "mid", "bot"].some((lane) =>
        this.lanes[lane][key].some((m) => this._minionAtBase(attacker, tw, lane, m)));
    }
    return false;
  }
  /**
   * M1.5：「這隻小兵算不算抵達基地建築」的**單一判定**。
   *
   * 門牙塔與主堡不在任何一條 lane 上，它們的 `t`（0.02 / 0.98）只是建構子裡的
   * 佔位值（見該處註解）。在此之前有兩套互相矛盾的標準：
   *   · 兵線存在判定（`_hasWaveAtStructure`）用**世界距離 13**
   *   · 小兵攻城判定用 `|m.t − tw.t| ≤ minionSiegeBand(0.06)`，比的是**佔位 t**
   * 後者在 t≈0.92（離門牙塔 20 單位以上、還在基地外）就成立
   * ⇒ 小兵在「還沒進基地」的位置就把門牙塔拆掉，兩個判定永遠對不起來
   *   （實測：兵線走進 13 單位 6/30 seeds，但那時門牙塔早就沒了 ⇒ 進基地率恆為 0）。
   * 統一成同一個述詞之後，攻城與閘門看的是同一件事。
   */
  /**
   * M1.6：一座建築的接戰半徑（世界單位）——**射程的單一真實來源**。
   * 引擎的目標判定、debug 射程圈、鎖定線長度全部讀這裡，
   * 不會再出現「圈畫 6.0、實際打 30.7」。門牙塔／主堡不在 lane 上，用自己的半徑。
   */
  towerRange(tw) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.towerRange(...arguments));   // C2 det.v2
    const R = this.rules;
    if (R.towerSafetyV1) return this._towerSafeRange(tw);
    return (tw.lane === "nexus_guard" || tw.lane === "nexus")
      ? (R.nexusGuardRange ?? 13) : R.towerAggroRange;
  }
  /**
   * M4b.5 Tower Safety：塔的接戰半徑＝**碰撞外緣＋本場最長的英雄攻擊距離**。
   *
   * 根因（`docs/design/MOBA_塔下越塔Audit_v1.md` §2.1、§5-1）：塔的碰撞圓讓英雄離塔心
   * 至少約 4.5，塔打英雄卻只到 6 ⇒ 真正會挨打的只剩 1.5 寬的環，所有英雄（攻擊距離 4–8.4）
   * 都能站在射程外打抱塔的守方，塔也永遠不轉火。
   * 這裡讓「抱塔守方」一定能被塔保護：攻擊方要打到他，自己必然在射程內。
   *   · 碰撞外緣：導航的結構圓半徑＋英雄半徑＋呈現座標與模擬座標的位移（取最壞方向）
   *   · 攻擊距離：本場十名英雄 `_engageRange` 的最大值（雙方同一個值 ⇒ 陣營對稱；
   *     未配置原型時沿用引擎預設 8）
   * 實際開火、仇恨、AI 塔區、debug 射程圈全部讀這個值。
   */
  _towerSafeRange(tw) {
    if (!this._towerRangeCache) {
      const cover = Math.max(...this.players.map((p) => this._engageRange(p)));
      const structs = new Map(structureList().map((s) => [s.id, s]));
      this._towerRangeCache = new Map();
      for (const [id, t] of Object.entries(this.towers)) {
        const s = structs.get(id);
        const edge = (s ? s.r + dist(s, t.pos) : (this.rules.towerFallbackStructR ?? 2.5)) + HERO_RADIUS;
        this._towerRangeCache.set(t, Math.round((edge + cover) * 100) / 100);
      }
    }
    return this._towerRangeCache.get(tw) ?? (this.rules.nexusGuardRange ?? 13);
  }
  /**
   * M4b.5：塔對英雄的**單發傷害**（塔開火與 AI 估算共用的唯一來源）。
   * 與 lateFactor 脫鉤：自己的時間曲線 × 連續命中增幅。
   */
  _towerHeroShot(lockShots = 0) {
    const R = this.rules;
    const timeK = Math.min(R.towerHeroTimeCap ?? 1, 1 + Math.max(0, this.t - (R.towerHeroTimeT0 ?? 0)) / (R.towerHeroTimeDiv ?? Infinity));
    const ramp = Math.min(R.towerLockRampMax ?? 1, 1 + lockShots * (R.towerLockRamp ?? 0));
    return (R.towerHeroShot ?? 33) * timeK * ramp;
  }
  /**
   * S29B1（v3）的可攻塔判定（抽出成單一來源，行為逐字不變）：
   * 塔邊（9 內）沒有未撤退的守軍，或攻方人數多於守軍。
   * M4b.5 起塔區退出也讀它：「這一次圍攻是真的拆得動」才放寬連續吃塔上限。
   */
  /** M4b.6：塔邊（9 內）未撤退的敵方守軍數（圍攻判定與塔區放寬共用同一個述詞）。 */
  _towerDefendersNear(p, tw, alive) {
    return alive.filter((q) => q.side !== p.side && !q.retreating && dist(q.pos, tw.pos) < 9).length;
  }
  _siegeAllowedV3(p, tw, alive, entry = false) {
    const defN = this._towerDefendersNear(p, tw, alive);
    const atkN = alive.filter((q) => q.side === p.side && dist(q.pos, tw.pos) < 9).length;
    if (defN === 0) return true;
    //  M4b.6：**站進去**（entry）與**扣得到塔血**（canSiege）分開。
    //  扣血仍要嚴格人數優勢（S29B1 的既有規則，不動）；但塔區半徑變成約 12.3 之後，
    //  拿「嚴格優勢」當進塔理由會讓僵持局永遠不推塔——實測 seed 11 第 18–32 分塔傷為 0、
    //  內側塔滿血 14 分鐘沒人碰，對局 19.9 → 37.2 分。⇒ 進塔只要求「人數不劣勢」。
    if (entry && this.rules.towerSiegeEntry === "notOutnumbered") return atkN >= defN;
    //  M4b.6：扣塔血的人數條件。LoL 沒有「塔邊有敵人就完全拆不動」這條——有人守你照樣能拆，
    //  只是要換血，而效率差別本專案已經用 heroTowerSoloK 0.30／heroTowerGroupK 0.62 表達。
    //  塔改單一射程後，兵線到不了內側塔，「嚴格優勢」讓混戰中的內側塔好幾分鐘沒人能扣血
    //  （實測 seed 5555 第 19–26 分塔傷 0、兩邊 tier-0 塔滿血）。⇒ 人數相等即可扣血。
    if (!entry && this.rules.towerSiegeDamage === "parity") return atkN >= defN;
    return atkN > defN;
  }
  /**
   * M4b.6：塔「找小兵」的射程（與塔對英雄的保護射程分開）。
   *
   * 根因（8 seeds 實測，對照 M4b.5 之前）：塔對英雄的保護射程變成約 12.7 之後，塔也跟著
   * 在 12.7 就開始清兵 ⇒ 兵線在抵達建築前就被清光 ⇒ 英雄幾乎永遠拿不到「有兵扛塔」與
   * `hasWave` 這兩個推進條件（實測「有兵扛塔」每分鐘 ≈ 0 tick）：
   *   攻塔 uptime 每分 19.2 → 9.7 tick、兩人以上同時攻塔 63.6 → 12.8 tick、
   *   清空一路 17.6 → 22.0 分。
   * ⇒ 對小兵維持 M4b.5 之前的射程（路塔 `towerAggroRange`、基地建築 `nexusGuardRange`）。
   *   **對英雄的保護射程一個字都沒動**（仍是 `towerRange()`，遠程仍打不到抱塔的守方）。
   */
  _towerMinionRange(tw) {
    const R = this.rules;
    if (R.towerSafetyV1 && R.towerMinionRange === "same") return this.towerRange(tw);
    return (tw.lane === "nexus_guard" || tw.lane === "nexus") ? (R.nexusGuardRange ?? 13) : R.towerAggroRange;
  }
  /** M4b.5：射程內的攻方小兵數（塔會先打兵 ⇒ 英雄被兵線坦住）。 */
  _towerMinionsInRange(tw) {
    const key = tw.side === "blue" ? "rm" : "bm";
    const range = this._towerMinionRange(tw);
    const lanes = this.lanes[tw.lane] ? [tw.lane] : ["top", "mid", "bot"];
    let n = 0;
    for (const ln of lanes) for (const m of this.lanes[ln][key]) if (dist(posOnLane(ln, m.t), tw.pos) <= range) n++;
    return n;
  }
  /**
   * M4b.5：預估這名英雄在這座塔下會吃幾發、多少傷害。
   *   holdSec     在塔下停留（輸出）的秒數
   *   assumeAggro 塔會打他（false ⇒ 被兵線坦住，停留期間不吃塔）
   *   from        撤離起點（預設目前位置；越塔評估用目標位置）
   * 撤離時間＝離射程邊緣的距離 ÷ 移速；每 `towerAttackInterval` 一發，增幅從目前鎖定數往上疊。
   */
  _towerExposure(p, tw, holdSec = 0, assumeAggro = true, from = p.pos) {
    const R = this.rules;
    const range = this.towerRange(tw);
    const speed = Math.max(1e-6, (R.moveSpeed ?? 5.6) * (p.retreating ? (R.retreatSpeedMult ?? 1) : 1));
    const escapeT = Math.max(0, range - dist(from, tw.pos)) / speed;
    if (!assumeAggro) return { range, escapeT, shots: 0, dmg: 0 };
    const interval = R.towerAttackInterval || 0.5;
    const sec = holdSec + escapeT;
    const shots = sec > 0 ? Math.ceil(sec / interval) : 0;
    const lock0 = tw.targetKind === "hero" && tw.targetId === p.id ? (tw.lockShots ?? 0) : 0;
    let dmg = 0;
    for (let i = 0; i < shots; i++) dmg += this._towerHeroShot(lock0 + i);
    return { range, escapeT, shots, dmg };
  }
  /** M4b.5：英雄每秒傷害的唯讀估算（與實際傷害式同一組係數，含 lateFactor）。 */
  _heroDpsEst(p) {
    return p.power * (this.rules.dmgK ?? 0.92) * (this._lateFactorNow ?? 1);
  }
  /**
   * M4b.5：塔補最後一下時的擊殺歸屬（維持 Σk == bK+rK == Σd 的結果契約）。
   * 8 秒助攻窗內**最後**打到他的敵方英雄；沒有 ⇒ 最近的敵方英雄（同距離依席位順序）。
   */
  _towerKillerFor(foe) {
    let best = null, bt = -Infinity;
    for (const [id, at] of foe.hitBy) {
      if (this.t - at > 8) continue;
      const q = this.players.find((x) => x.id === id && x.side !== foe.side);
      if (q && at > bt) { bt = at; best = q; }
    }
    if (best) return best;
    let nd = Infinity;
    for (const q of this.players) {
      if (q.side === foe.side) continue;
      const d = q.dead ? Infinity : dist(q.pos, foe.pos);
      if (!best || d < nd) { nd = d; best = q; }
    }
    return best;
  }
  /**
   * M1.6：開啟戰鬥 Debug 輸出（`?diag=1` 時由呈現層呼叫）。
   *
   * **預設關閉**：不呼叫 ⇒ snapshot 不多任何欄位、形狀與既有契約逐位元相同。
   * 開啟後 snapshot 多一個 `debug` 區塊，內容全部是**引擎當下的真實狀態**
   * （不重算、不推測），供疊層顯示塔射程／鎖定與英雄接戰狀態。
   */
  enableCombatDebug(on = true) { this.debugOn = !!on; }
  /** M1.6：debug 區塊。只有 `enableCombatDebug()` 之後才會被呼叫。 */
  _snapDebug() {
    const towers = {};
    for (const [id, tw] of Object.entries(this.towers)) {
      if (tw.hp <= 0) continue;
      const pos = this._towerTargetPos(tw);
      towers[id] = {
        range: this.towerRange(tw),
        targetId: tw.targetId ?? null,
        targetKind: tw.targetKind ?? null,
        targetDist: pos ? Math.round(dist(pos, tw.pos) * 100) / 100 : null,
        locked: !!tw.targetId && !!pos,
        lockShots: tw.lockShots ?? 0,
      };
    }
    const heroes = {};
    for (const p of this.players) {
      heroes[p.id] = {
        state: p.state ?? null,          // 追擊／接戰／拉扯／撤退／回城…（引擎原字串）
        fsm: p.fsm ?? null,
        dead: !!p.dead,
        retreating: !!p.retreating,
        targetId: p.dbgFoeId ?? p.chaseId ?? null,
        foeDist: p.dbgFoeDist == null ? null : Math.round(p.dbgFoeDist * 100) / 100,
        attackRange: this._engageRange(p),
        holdEnter: p.dbgEnter == null ? null : Math.round(p.dbgEnter * 100) / 100,
        holdExit: p.dbgExit == null ? null : Math.round(p.dbgExit * 100) / 100,
        holding: !!p.dbgHold,            // 已進入攻擊距離、站定輸出
        navDelta: p.dbgNavDelta == null ? null : Math.round(p.dbgNavDelta * 1000) / 1000,
        //  M1.7：決策診斷
        actionState: p.actionState ?? null,   // 機器可讀狀態（RETREAT / IDLE / DISENGAGE_TOWER…）
        intent: p.intent ?? null,             // 這個任務的理由
        idleReason: p.idleReason ?? null,     // 站著不動的**合法**理由；null＝已再任務
        retreatReason: p.retreatReason ?? null,
        retreatAt: p.dbgRetreatAt ?? null,    // 這一 tick 的實際撤退門檻
        burst4s: p.dbgBurst ?? null,          // 最近 4 秒掉血比例
        towerHits: p.towerHits ?? 0,
        towerZone: p.dbgTower ?? null,        // 在敵塔射程內時的四項判準
      };
    }
    return { towers, heroes };
  }
  /** M1.6：塔目前鎖定目標的世界座標（找不到＝目標已離場）。 */
  _towerTargetPos(tw) {
    if (tw.targetKind === "hero") {
      const p = this.players.find((x) => x.id === tw.targetId);
      return p && !p.dead ? p.pos : null;
    }
    if (tw.targetKind === "minion") {
      const key = tw.side === "blue" ? "rm" : "bm";
      for (const lane of ["top", "mid", "bot"]) {
        const m = this.lanes[lane][key].find((x) => x.id === tw.targetId);
        if (m) return posOnLane(lane, m.t);
      }
    }
    return null;
  }
  // ── MOBA Combat Quality v1（moba-sim.v9）─────────────────────────────────
  //  所有函式只在 `R.cqMinionV1` / `R.cqHeroFarmV1` 開啟時被呼叫；舊規則集走原本路徑、逐位元不變。

  /**
   * 小兵的世界位置：lane 中心線 ＋ 權威橫向列位 `latN`（+t 方向的左手為正）。
   * ⚠ 列位以**各自的行進方向**鏡像（藍沿 +t、紅沿 −t）⇒ 雙方隊形鏡像對稱（fairness 需要）。
   * 沒有列位（舊規則集／舊存檔）⇒ 中心線，與舊碼相同。
   */
  _minionPos(ln, m) {
    const c = posOnLane(ln, m.t);
    const lat = m.latN ?? 0;
    if (!lat) return c;
    const a = posOnLane(ln, Math.max(0, m.t - 0.002));
    const b = posOnLane(ln, Math.min(1, m.t + 0.002));
    const L = kHypot(b.x - a.x, b.y - a.y) || 1;
    return { x: c.x - ((b.y - a.y) / L) * lat, y: c.y + ((b.x - a.x) / L) * lat };
  }

  /**
   * 兵營（inhibitor）接口：攻方這一路是否已破。
   * 目前＝敵方該路高地塔（tier 0）已倒。地圖未來有獨立 inhibitor 實體時**只改這一支**。
   */
  _laneBreached(side, ln) {
    const foe = side === "blue" ? "red" : "blue";
    const tw = this.towers[`${foe}_${ln}_0`];
    return !!tw && tw.hp <= 0;
  }

  /**
   * 兵線強化的唯一出口（Wave v1）。回傳 { fightK, siegeK }。
   *  · 巴龍：沿用既有 `baronMinionFightK` / `baronMinionK`（數值不變）。
   *  · 未來大型目標：往 `this.waveBuffs[side]` 推 `{ until, lane?, fightK?, siegeK? }` 即可，
   *    **不要**直接生成大兵——大型目標的語意是「暫時強化兵線／推進力」。
   */
  _waveModifiers(side, ln) {
    const R = this.rules;
    let fightK = 1, siegeK = 1;
    if (R.engagementFsm && this.fsm3 && this.t < (this.fsm3[side].baronBuffUntil ?? 0)) {
      fightK *= R.baronMinionFightK ?? 1;
      siegeK *= R.baronMinionK ?? 1;
    }
    //  superMinionMode "stack"／"none"：破路 ⇒ 沿用 v8 的整波兵對兵傷害倍率。
    if ((R.superMinionMode ?? "replace") !== "replace" && R.laneBreachFightK && this._laneBreached(side, ln)) fightK *= R.laneBreachFightK;
    for (const b of this.waveBuffs?.[side] ?? []) {
      if (this.t >= (b.until ?? -Infinity) || (b.lane && b.lane !== ln)) continue;
      fightK *= b.fightK ?? 1;
      siegeK *= b.siegeK ?? 1;
    }
    //  Objective Stakes v1：龍魂（集滿層數）＝ 該隊兵線永久更強（兵線壓力，不是英雄數值）。
    if (this._objStakesOn() && this._dragonStacksV3(side) >= R.dragonMaxStacks) fightK *= R.objStakesSoulFightK;
    return { fightK, siegeK };
  }

  /** 建立一隻小兵（cqMinionV1）。種類的所有數值都來自 `R.minionKinds`。 */
  _spawnMinion(side, ln, wave, slot, kind) {
    const R = this.rules;
    const K = R.minionKinds[kind];
    const hp = K.hp * this._phaseScale(R.minionPhaseHpMax);
    const dmg = K.dmg * this._phaseScale(R.minionPhaseDmgMax);
    const latTab = R.minionLateral ?? {};
    const lat = kind === "melee"
      ? (latTab.melee?.[slot % (latTab.melee?.length || 1)] ?? 0)
      : (latTab[kind] ?? 0);
    return {
      id: (side === "blue" ? "b" : "r") + this._mid++,
      t: side === "blue" ? 0.06 : 0.94,
      hp, maxHp: hp, atkCd: 0,
      wave, slot, kind, side,
      //  以行進方向鏡像：紅方的「左手」在 +t 座標系是右手。
      latN: side === "blue" ? lat : -lat,
      dmg, interval: K.interval, range: K.rangeWorld,
      rangeP: K.rangeWorld / laneLength(ln), towerK: K.towerK,
      super: kind === "super", targetId: null, targetKind: null,
    };
  }

  /**
   * 小兵交戰（cqMinionV1）。雙方先各自決定目標，再同時結算（沿用 S29 的同時結算原則）。
   *  ① 反擊：剛攻擊我方英雄的敵方英雄（`heroAggroAt` 在 `minionRetaliateSec` 內）且在射程內 ⇒ 優先
   *  ② 敵兵：沿用上一個目標（還活著且在射程內）；否則在射程內挑「2D 距離＋已鎖定數×分散權重」最小者
   *  ③ 沒有敵兵可打 ⇒ 射程內最近的敵方英雄（傷害 × `minionHeroDamageK`）
   * ⚠ 射程判定用**沿兵線的距離**（與移動停止點同一把尺）⇒ 停下來的地方一定打得到，不會新增卡死；
   *   橫向列位只用在評分（優先同列、分散火力）與畫面。
   */
  _cqMinionCombat(ln, dt) {
    const R = this.rules;
    const lane = this.lanes[ln];
    const L = laneLength(ln);
    for (const m of lane.bm) m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
    for (const m of lane.rm) m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
    const heroes = this.players.filter((q) => !q.dead && !this._heroSkillStealthed(q));
    const dmg = new Map();
    const heroDmg = new Map();
    for (const [side, atk, def] of [["blue", lane.bm, lane.rm], ["red", lane.rm, lane.bm]]) {
      const { fightK } = this._waveModifiers(side, ln);
      const load = new Map();
      for (const a of atk) {
        if (a.hp > 0 && a.targetKind === "minion" && a.targetId) load.set(a.targetId, (load.get(a.targetId) ?? 0) + 1);
      }
      for (const a of atk) {
        if (a.hp <= 0 || a.atkCd > 0 || this.t < (a.heroSkillStunUntil ?? 0)) continue;
        const apos = this._minionPos(ln, a);
        const reach = (a.range ?? 2) + 0.8;
        //  ① 反擊
        let hero = null, hd = Infinity;
        for (const q of (R.minionTargetHeroes === false ? [] : heroes)) {
          if (q.side === side) continue;
          if (this.t - (q.heroAggroAt ?? -Infinity) > R.minionRetaliateSec) continue;
          const d = dist(apos, q.pos);
          if (d <= reach && d <= R.minionHeroAggroRangeWorld && d < hd) { hd = d; hero = q; }
        }
        let foe = null;
        if (!hero) {
          //  ② 敵兵（沿用 → 分散）
          if (a.targetKind === "minion" && a.targetId) {
            const f = def.find((b) => b.id === a.targetId);
            if (f && f.hp > 0 && Math.abs(f.t - a.t) * L <= (a.range ?? 2) + 0.6) foe = f;
          }
          if (!foe) {
            let best = Infinity;
            for (const b of def) {
              if (b.hp <= 0 || Math.abs(b.t - a.t) * L > (a.range ?? 2) + 0.6) continue;
              const score = dist(apos, this._minionPos(ln, b)) + (load.get(b.id) ?? 0) * R.minionTargetLoadWorld;
              if (score < best) { best = score; foe = b; }
            }
          }
        }
        if (foe) {
          if (a.targetKind === "minion" && a.targetId && a.targetId !== foe.id) {
            load.set(a.targetId, Math.max(0, (load.get(a.targetId) ?? 1) - 1));
          }
          if (a.targetId !== foe.id || a.targetKind !== "minion") load.set(foe.id, (load.get(foe.id) ?? 0) + 1);
          a.targetId = foe.id; a.targetKind = "minion";
          dmg.set(foe, (dmg.get(foe) ?? 0) + a.dmg * fightK);
          a.atkCd = a.interval;
          continue;
        }
        //  ③ 沒有敵兵 ⇒ 射程內最近的敵方英雄
        if (!hero && R.minionTargetHeroes !== false) {
          for (const q of heroes) {
            if (q.side === side) continue;
            const d = dist(apos, q.pos);
            if (d <= reach && d < hd) { hd = d; hero = q; }
          }
        }
        if (hero) {
          if (a.targetKind === "minion" && a.targetId) load.set(a.targetId, Math.max(0, (load.get(a.targetId) ?? 1) - 1));
          a.targetId = hero.id; a.targetKind = "hero";
          heroDmg.set(hero, (heroDmg.get(hero) ?? 0) + a.dmg * fightK * R.minionHeroDamageK);
          a.atkCd = a.interval;
        } else { a.targetId = null; a.targetKind = null; }   // 射程內沒有任何目標 ⇒ 清掉（不留殘影鎖定，也不佔分散權重）
      }
    }
    for (const [m, v] of dmg) m.hp -= v;
    for (const [q, v] of heroDmg) {
      if (q.dead) continue;
      this._damageHero(q, v);
      q.minionDmgTaken = (q.minionDmgTaken ?? 0) + v;
      //  與塔擊殺同一套歸屬（8 秒內最後出手的敵方英雄）⇒ 維持 Σk == Σd。
      if (q.hp <= 0 && !q.dead) this._resolveKill(this._towerKillerFor(q), q);
    }
  }

  /**
   * 英雄清兵（cqHeroFarmV1）。只在「這個 tick 沒有英雄目標、也沒被控制」時由 `_combatStep` 呼叫。
   *  · 撤退／回城／脫戰／回線中不清兵；打野在野區（FARM）時不清兵線
   *  · 輔助只在身邊沒有己方非輔助英雄時清兵（不搶隊友的兵）
   *  · **補刀為主**：平常只打「補得到刀」的兵（剩餘血量 ≤ `heroLastHitWindowSec` 秒輸出）；
   *    只有**圍攻意圖**（圍攻／攻門牙塔／圍攻主堡）或**回防清線**（敵兵在我方塔射程內、或狀態＝回防）
   *    才全力清兵。
   *    ⚠ 為什麼：P0-A 的陣營相對路線讓每條路都是「單人 vs 雙人」（紅方上路走世界下路）。
   *      英雄若把兵線當一般 DPS 目標，雙人路一定推得動單人路；再疊上小龍／巴龍兩個目標不對稱
   *      ⇒ 實測全關設定 n=200 藍勝 47% → 57.5%。補刀只收「本來就快死」的兵，對兵線淨推進影響極小，
   *      兵線交換仍主要由小兵對小兵決定（對稱）。
   *  · 目標：補得到刀的優先 → 其次低血量；沿用上一個目標
   *  · 傷害與英雄對英雄同一條 DPS 式；不擲骰（不改 rng 序列）
   * @returns {boolean} 這個 tick 是否打了小兵
   */
  /**
   * 對線站位（cqHeroFarmV1）：這一路兵線的交戰點。
   *  · 取「我方兵線前緣後 1.5 單位」與「離最靠近我方的敵兵交戰距離 × 0.85」中比較靠我方的一個
   *    ⇒ 打得到兵、又永遠站在自己的兵線後面（不在敵兵前暴露）
   *  · 都沒有 ⇒ null（呼叫端退回舊的時間站位）
   * 回傳 lane progress。雙方同一條規則（以各自的前進方向鏡像）。
   */
  _laneWaveHoldT(p, ln, stance = 0) {
    const lane = this.lanes[ln];
    if (!lane) return null;
    const L = laneLength(ln);
    const dir = p.side === "blue" ? 1 : -1;
    const foes = (p.side === "blue" ? lane.rm : lane.bm).filter((m) => m.hp > 0);
    const own = (p.side === "blue" ? lane.bm : lane.rm).filter((m) => m.hp > 0);
    //  ⚠ 永遠**站在自己的兵線後面**：取「我方前緣後 1.5」與「離敵方前緣交戰距離 × 0.85」中
    //    比較靠我方的那個。站到自己兵前面 ⇒ 暴露在敵兵前（實測上路第一座塔 37:3 的主因）。
    const behindOwn = own.length
      ? (dir > 0 ? Math.max(...own.map((m) => m.t)) : Math.min(...own.map((m) => m.t))) - dir * (1.5 - stance * 1.2) / L
      : null;
    const atFoe = foes.length
      ? (dir > 0 ? Math.min(...foes.map((m) => m.t)) : Math.max(...foes.map((m) => m.t)))
        - dir * (this._engageRange(p) * (0.85 - stance * (stance > 0 ? 0.35 : 0.10))) / L
      : null;
    if (behindOwn == null && atFoe == null) return null;
    const hold = behindOwn == null ? atFoe : atFoe == null ? behindOwn
      : (dir > 0 ? Math.min(behindOwn, atFoe) : Math.max(behindOwn, atFoe));
    return clamp(hold, 0.02, 0.98);
  }

  /** laneWaveAnchorV15：p 的攻擊距離（r）內是否有敵方小兵（三路都看，只讀）。 */
  _foeMinionWithin(p, r) {
    const key = p.side === "blue" ? "rm" : "bm";
    for (const ln of ["top", "mid", "bot"]) {
      for (const m of this.lanes[ln][key]) if (m.hp > 0 && dist(p.pos, this._minionPos(ln, m)) <= r) return true;
    }
    return false;
  }

  /** 這個位置是否在 `side` 方某座存活塔的射程內（回防清線判定）。 */
  _minionUnderTower(side, pos) {
    for (const tw of Object.values(this.towers)) {
      if (tw.side !== side || tw.hp <= 0) continue;
      if (dist(tw.pos, pos) <= this.towerRange(tw)) return true;
    }
    return false;
  }

  _heroFarmStep(p, alive, dt, lateFactor) {
    const R = this.rules;
    if (p.dead || (p.recallT ?? 0) > 0 || p.retreating) return false;
    if (p.fsm === "DISENGAGE" || p.fsm === "RETURN") return false;
    if (p.role === "jungle" && p.fsm === "FARM") return false;
    if (p.role === "sup" && alive.some((q) => q.side === p.side && q !== p && !q.dead &&
      q.role !== "sup" && dist(q.pos, p.pos) < R.supportFarmAllyRange)) return false;
    const range = this._engageRange(p);
    const dps = p.power * R.dmgK * lateFactor * this._dragonPowerK(p.side) * this._heroSkillPowerFactor(p);
    //  補刀門檻：1.2 秒輸出，但**不超過** `heroLastHitMaxHp`。補刀是「最後一擊」，
    //  門檻若跟著後期 DPS 無上限成長，「只補刀」會變成整波清線（實測後期守方英雄殺掉攻城兵線 2/3）。
    const lastHit = Math.min(dps * R.heroLastHitWindowSec, R.heroLastHitMaxHp ?? Infinity);
    const key = p.side === "blue" ? "rm" : "bm";
    //  回防清線（狀態＝回防，或敵兵在我方塔射程內）只在 `heroTowerClearUntil` 之前：後期守方若能無限清掉
    //  攻方兵線，主堡的兵線閘門永遠打不開（實測 seed 256：兩座門牙塔 16 分鐘前就倒，主堡到 34.8 分才掉血）。
    //  v8 能收尾正是因為英雄不碰小兵。
    const towerClear = this.t < (R.heroTowerClearUntil ?? Infinity);
    const clearIntent = FARM_CLEAR_STATES.has(p.state) || (towerClear && p.state === "回防");
    //  分期：對線期之後只在**自己的推進**（圍攻／攻門牙塔／圍攻主堡）時清兵，不補刀、不回防清線
    //  ⇒ 中後期收尾與 v8 同一套機制（v8 已由 P0-A～P0-D 驗證封閉；在它上面盲調補刀門檻會出現卡死）。
    const lanePhase = this.t < (R.laneWaveHoldUntil ?? Infinity);
    if (!lanePhase && !FARM_CLEAR_STATES.has(p.state)) { p.farmTargetId = null; return false; }
    //  兵線管理（對線期）：敵方兵線前緣已經進到**我方半場** ⇒ 全力清兵（守線）；
    //  還在敵方半場（我方兵線在推進）⇒ 只補刀、不幫忙推。
    //  ⚠ 這是負回饋：被推的一方全力清、推進的一方只補刀 ⇒ 兵線自然回到中線附近。
    //    P0-A 讓每條路都是「單人 vs 雙人」，若雙方都無條件清兵，雙人路一定推爆單人路；
    //    若雙方都只補刀，英雄大部分時間站在兵旁邊不動（實測有兵可打時只有 24% 在打）。
    const dir = p.side === "blue" ? 1 : -1;
    const freeClear = {};
    if (lanePhase) for (const ln of ["top", "mid", "bot"]) {
      const foes = this.lanes[ln][key].filter((m) => m.hp > 0);
      if (!foes.length) continue;
      const front = dir > 0 ? Math.min(...foes.map((m) => m.t)) : Math.max(...foes.map((m) => m.t));
      freeClear[ln] = dir * (front - 0.5) <= (R.laneFreeClearMargin ?? 0);
    }
    let best = null, bestScore = Infinity, bestLn = null, bestPos = null;
    for (const ln of ["top", "mid", "bot"]) {
      for (const m of this.lanes[ln][key]) {
        if (m.hp <= 0) continue;
        const pos = this._minionPos(ln, m);
        const d = dist(p.pos, pos);
        if (d >= range) continue;
        //  沒有清線意圖、兵線不在我方半場、也不是回防清線 ⇒ 只打補得到刀的兵
        if (m.hp > lastHit && !clearIntent && !freeClear[ln] && !(towerClear && this._minionUnderTower(p.side, pos))) continue;
        const score = (m.hp <= lastHit ? 0 : 10000) + m.hp - (p.farmTargetId === m.id ? 60 : 0) + d * 0.01;
        if (score < bestScore) { bestScore = score; best = m; bestLn = ln; bestPos = pos; }
      }
    }
    if (!best) { p.farmTargetId = null; return false; }
    const amt = dps * dt;
    if (amt >= best.hp) best.lastHitBy = p.id;
    best.hp -= amt;
    p.minionDmg = (p.minionDmg ?? 0) + amt;
    p.farmTargetId = best.id;
    if (p.atkCd <= 0) {
      this.pushFx({
        type: "line", pos: { ...p.pos }, target: { x: bestPos.x, y: bestPos.y }, color: SIDE[p.side],
        sourceId: p.id, targetId: best.id, targetKind: "minion", lane: bestLn,
        ability: `${p.role}:basic`, feedback: "attack",
      });
      const hasBlueBuff = R.neutralObjectives && this.t < (p.blueBuffUntil ?? 0);
      p.atkCd = 0.5 * (hasBlueBuff ? R.blueBuffCooldownK : 1);
    }
    return true;
  }

  _minionAtBase(attacker, tw, lane, m) {
    const pos = posOnLane(lane, m.t);
    return dist(pos, tw.pos) <= 13 ||
      (attacker === "blue" ? m.t >= 0.95 : m.t <= 0.05);
  }
  /**
   * H.2：把一個英雄朝 tgt 推進 spd（模擬單位），全程遵守 mobaNavigation 的可走區。
   *
   * 三段式，成本由低到高：
   *   ① 目標處理：tgt 先推回通道中心（`recenterToCorridor`；落在牆裡時等同投影到可走區）
   *   ② 子步進直走：每步 ≤ 0.8 單位，撞牆沿牆**切線**滑動 ⇒ 不會高速穿透、也不會黏死在牆角
   *   ③ 尋路：前方 `NAV_LOOKAHEAD`(25) 單位內有障礙就叫 A*（近場預判），
   *      或雖然看起來通、實際幾乎走不動兩次時叫 A*；每名英雄有 `NAV_REPATH_CD`(8) tick 冷卻。
   *      A* 實測 1.3ms（結構阻擋先蓋章成遮罩 + 加權啟發），一場約 1,000 次。
   *
   * ⚠ 決定性：投影是固定角度的螺旋搜尋、A* 是固定鄰居順序，皆無 Math.random
   *   ⇒ 同 seed 仍得到同一場比賽。
   * ⚠ `p._nav` 是純內部狀態，snapshot() 逐欄挑欄位，不會外洩到重播或存檔。
   */
  _navMove(p, tgt, spd, mechanicGoal) {
    if (mechanicGoal === false) return;
    if (mechanicGoal && !this._mechanicGoalRefused(p, mechanicGoal)) tgt = mechanicGoal;
    const alive = this._aliveStructs;
    const nav = p._nav ?? (p._nav = { path: null, goal: null, stuck: 0, cd: 0 });
    if (nav.cd > 0) nav.cd--;
    //  H.2 診斷：「想走多少 / 真的走了多少」。移速補償係數是否夠，不能憑感覺，要看這個。
    //  純觀測欄位（不進 snapshot、不影響模擬），verifier 與 bench 會讀。
    //  ⚠ requestedIdeal 是「扣掉『快走到目標就只能走剩下那一點』之後」該走的距離。
    //  舊引擎（穿牆直線）也有這一項損耗，所以**只有 moved / requestedIdeal 才是碰撞造成的損失**，
    //  moveSpeed 的補償係數要用它算，用 moved/requested 會過度補償。
    const ns = this.navStats ?? (this.navStats = {
      requested: 0, requestedIdeal: 0, moved: 0, blockedTicks: 0, pathCalls: 0, pathNull: 0, ticks: 0,
    });
    const x0 = p.pos.x, y0 = p.pos.y;
    ns.requested += spd; ns.ticks++;
    ns.requestedIdeal += Math.min(spd, kHypot(tgt.x - p.pos.x, tgt.y - p.pos.y));

    //  目標點先推回通道中心（見 recenterToCorridor）：手繪 lane 折線有兩成落在牆邊，
    //  直接拿來當目標的話英雄會整場貼牆磨，移速被系統性吃掉。
    const goal = recenterToCorridor(tgt.x, tgt.y, HERO_RADIUS, alive);
    //  目標明顯換位置 ⇒ 舊路徑作廢
    if (!nav.goal || kHypot(nav.goal.x - goal.x, nav.goal.y - goal.y) > 6) {
      nav.goal = goal; nav.path = null;
    }

    let remain = spd;
    //  ② 先跟著既有路徑走
    while (remain > 1e-6 && nav.path && nav.path.length) {
      const wp = nav.path[0];
      const r = moveTowards(p.pos, wp, remain, HERO_RADIUS, alive);
      p.pos.x = r.x; p.pos.y = r.y;
      remain -= Math.max(0, r.moved);
      if (kHypot(wp.x - p.pos.x, wp.y - p.pos.y) < 1.2) { nav.path.shift(); continue; }
      if (r.moved < 1e-3) { nav.path = null; }     // 路徑失效（例如中途蓋了塔）
      break;
    }
    if (nav.path && nav.path.length === 0) nav.path = null;

    //  ③ 沒路徑（或路徑走完）就直接朝目標推進
    if (remain > 1e-6) {
      //  ⚠ 先做**近場預判**再走：只在「撞牆兩次」之後才尋路的話，英雄會先沿著牆磨很久
      //  （實測從泉水走到中線要 193 秒，舊引擎穿牆只要 146 秒 ⇒ 前 5 分等級從 4.12 掉到 3.62）。
      //  只檢查前方 NAV_LOOKAHEAD 單位（不是整段）：整段 lineWalkable 每 tick 要取樣近 300 點，
      //  近場 25 單位只要約 35 點，10 名英雄 × 每秒 2 tick 的成本可以接受。
      if (!nav.path && nav.cd === 0) {
        const dx = goal.x - p.pos.x, dy = goal.y - p.pos.y;
        const dd = kHypot(dx, dy) || 1;
        const look = Math.min(NAV_LOOKAHEAD, dd);
        const ahead = { x: p.pos.x + (dx / dd) * look, y: p.pos.y + (dy / dd) * look };
        if (!lineWalkable(p.pos, ahead, HERO_RADIUS, alive)) {
          nav.path = (this._perfV27 ? findPathV27 : findPath)(p.pos, goal, HERO_RADIUS, alive);
          ns.pathCalls++; if (!nav.path) ns.pathNull++;
          nav.cd = NAV_REPATH_CD;
          if (nav.path && nav.path.length) {
            const wp = nav.path[0];
            const r0 = moveTowards(p.pos, wp, remain, HERO_RADIUS, alive);
            p.pos.x = r0.x; p.pos.y = r0.y;
            remain -= Math.max(0, r0.moved);
            if (kHypot(wp.x - p.pos.x, wp.y - p.pos.y) < 1.2) nav.path.shift();
          }
        }
      }
    }
    if (remain > 1e-6) {
      const r = moveTowards(p.pos, goal, remain, HERO_RADIUS, alive);
      p.pos.x = r.x; p.pos.y = r.y;
      if (r.blocked && r.moved < spd * 0.25) {
        ns.blockedTicks++;
        //  仍然走不動（例如近場看起來通、實際被塔或人堵住）⇒ 退回原本的「卡住才尋路」
        if (++nav.stuck >= 2 && nav.cd === 0) {
          nav.path = (this._perfV27 ? findPathV27 : findPath)(p.pos, goal, HERO_RADIUS, alive);
          ns.pathCalls++; if (!nav.path) ns.pathNull++;
          nav.stuck = 0;
          nav.cd = NAV_REPATH_CD;
        }
      } else nav.stuck = 0;
    }
    const movedNow = kHypot(p.pos.x - x0, p.pos.y - y0);
    ns.moved += movedNow;
    //  M1.6 debug：這一 tick「想走多少」與「真的走了多少」的差 ＝ 避碰／尋路的修正量。
    //  純觀測欄位，只有 enableCombatDebug() 之後才會被讀進 snapshot。
    if (this.debugOn) {
      p.dbgNavDelta = Math.max(0, Math.min(spd, kHypot(tgt.x - x0, tgt.y - y0)) - movedNow);
    }
    p.pos.x = clampMapX(p.pos.x); p.pos.y = clampMapY(p.pos.y);
  }

  /**
   * H.2：瞬移（閃現 / 回城 / 重生）也必須落在可走區，
   * 否則英雄會被塞進牆裡，然後每 tick 被推來推去。
   */
  _navTeleport(p, to) {
    if (!this.rules.navCollision) {          // v1/v2：維持舊行為（直接瞬移）
      p.pos.x = to.x; p.pos.y = to.y;
      return;
    }
    const q = projectToWalkable(to.x, to.y, HERO_RADIUS, this._aliveStructs);
    p.pos.x = clampMapX(q.x); p.pos.y = clampMapY(q.y);
    if (p._nav) { p._nav.path = null; p._nav.goal = null; p._nav.stuck = 0; }
  }

  pushFx(f) {
    // D-fix2：`exp` 是事件在 snapshot 裡的保留窗（Replay 每 2 秒取樣仍要拿得到），
    // `life` 才是 renderer 的實際 cast→travel→impact 時長。D 曾把兩者都拉到
    // 3.4/4.2 秒；英雄每 0.5 秒攻擊會同時疊 6–8 顆 additive FX，最後只剩白圈／白塊。
    // 現在保留窗不變，但視覺時長控制在 1× 肉眼可讀且不長期遮場的範圍。
    const minRetention = f.type === "tower" ? 3.4
      : (f.feedback === "skill" || f.type === "ult" ? 4.2
        : (f.feedback === "attack" || f.type === "line" ? 2.8 : 0.9));
    const minVisualLife = f.skillId ? 0.05 : f.type === "tower" ? 1.45
      : (f.feedback === "skill" || f.type === "ult" ? 1.6
        : (f.feedback === "attack" || f.type === "line" ? 1.1 : 0.9));
    const visualLife = Math.max(f.life ?? minVisualLife, minVisualLife);
    //  Gameplay/VFX 對齊（2026-09-29）：具名技能的 life 來自規則持續時間（護盾／領域／DoT／
    //  增益可達 5–10 秒），保留窗必須蓋過它，否則事件在 4.2 秒就從 snapshot 消失、畫面提早收掉。
    //  純呈現：`fx` 從不被模擬讀取（只 push／過期／輸出），不影響對局結果與 rng。
    const retention = Math.max(f.exp ?? minRetention, minRetention, f.skillId ? visualLife + 0.3 : 0);
    this.fx.push({
      ...f, id: f.id ?? `fx${this._fxSeq++}`, at: f.at ?? this.t,
      exp: retention, life: visualLife,
    });
    if (this.fx.length > 60) {
      //  超出上限時先丟「短命」的一般特效；持續型技能（life ≥ 2 秒）留到最後才丟。
      const i = this.fx.findIndex((x) => !(x.skillId && x.life >= 2));
      this.fx.splice(i >= 0 ? i : 0, 1);
    }
  }

  tick(dt) {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.tick(...arguments));   // C2 det.v2
    if (this.over) return;
    const R = this.rules;                       // S29：模擬規則集（移速/傷害/兵線/攻塔）
    //  M1.5：本 tick 開始時的血量快照。tick 尾端比對即可涵蓋**所有**傷害來源
    //  （英雄／技能／塔／小兵／野怪／龍／巴龍），不必在十幾個扣血點各埋一次時間戳。
    const _hpAtTickStart = R.regen ? this.players.map((p) => p.hp) : null;
    const _nexusAtTickStart = this._coreV36?.nexusTie ? { blue: this.towers.blue_nexus.hp, red: this.towers.red_nexus.hp } : null;   // v36 TD-121
    this.t += dt;
    if (R.maxXpLevelsPerTick) {
      for (const p of this.players) this._addXp(p, 0, true);
    }
    if (R.towerAttackInterval) {
      for (const tw of Object.values(this.towers)) tw.atkCd = Math.max(0, (tw.atkCd ?? 0) - dt);
    }
    //  H.2：本 tick 還活著的結構（塔 hp>0 才擋人）。**已摧毀的塔碰撞完全解除**
    //  ⇒ 推掉的塔不再擋路，和畫面上塌成殘骸樁一致。每 tick 只算一次，
    //    傳 Set 進 nav 層（傳陣列的話 nav 每次查詢都要重建 Set，會很慢）。
    this._aliveStructs = new Set();
    for (const [id, tw] of Object.entries(this.towers)) {
      if (tw.hp > 0) this._aliveStructs.add(id);
    }
    //  safeRoute v4：導航鏡射時連門牙塔一起鏡射（見 mobaNavigation.mirrorAlive）。只是集合上的一個標記；層不存在 ⇒ 不寫。
    if (this._navSafetyV23) this._aliveStructs.navMirrorV2 = true;
    //  v36 mapSymmetry（TD-122）：同一個門牙塔標記，再加上對角線平手的標記（見 mobaNavigation.solveRotated）。
    if (this._coreV36?.mapSymmetry) { this._aliveStructs.navMirrorV2 = true; this._aliveStructs.navTieV1 = true; }
    // S29B1（v3）：lateAccelT 之後額外增陡（sudden death，雙方對稱）⇒ 無戰術平局
    //   不再拖出 30 分鐘長尾。v1/v2 無此欄位 ⇒ 第二項恆為 0，行為不變。
    const lateFactor = 1 + Math.max(0, this.t - 360) / 600 +
      (R.lateAccelT ? Math.max(0, this.t - R.lateAccelT) / R.lateAccelDiv : 0);
    this._lateFactorNow = lateFactor;   // M4b.5：AI 傷害估算讀同一個值（唯讀）
    if (this.itemsOn) this.items.beginTick(this.players);   // M2：光環（tick 開頭的凍結位置）

    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      this.waveTimer = R.wavePeriod;
      const wave = this.waveNo++;
      const minionMaxHp = R.minionMaxHp ?? 130;
      const combatMeta = R.minionAttackInterval ? { atkCd: 0 } : {};
      for (const ln of ["top", "mid", "bot"]) {
        //  Combat Quality v1：一波＝3 近戰＋1 遠程；每 siegeWaveEvery 波加 1 攻城兵；
        //  該路已破（敵方高地塔倒）⇒ 加 1 超級兵（v3 預設 superMinionMode "stack"：疊加在 v8 的破路整波倍率上）。雙方同一條規則。
        if (R.cqMinionV1) {
          const siegeWave = R.siegeWaveEvery > 0 && wave % R.siegeWaveEvery === R.siegeWaveEvery - 1;
          const superOn = (R.superMinionMode ?? "replace") !== "none";
          const kindsFor = (side) => ["melee", "melee", "melee", "caster",
            ...(siegeWave ? ["siege"] : []), ...(superOn && this._laneBreached(side, ln) ? ["super"] : [])];
          const bk = kindsFor("blue"), rk = kindsFor("red");
          for (let i = 0; i < Math.max(bk.length, rk.length); i++) {
            if (i < bk.length && this.lanes[ln].bm.length < 16) this.lanes[ln].bm.push(this._spawnMinion("blue", ln, wave, i, bk[i]));
            if (i < rk.length && this.lanes[ln].rm.length < 16) this.lanes[ln].rm.push(this._spawnMinion("red", ln, wave, i, rk[i]));
            //  superMinionMode "stack"／"none"：破路那一側的整波另外套 v8 的生命倍率（兵對兵傷害倍率見 _waveModifiers）
            if ((R.superMinionMode ?? "replace") !== "replace") {
              for (const [side, arr, kinds] of [["blue", this.lanes[ln].bm, bk], ["red", this.lanes[ln].rm, rk]]) {
                const m = arr[arr.length - 1];
                if (i < kinds.length && m && m.wave === wave && m.slot === i && kinds[i] !== "super" && this._laneBreached(side, ln) && R.laneBreachHpK) {
                  m.hp *= R.laneBreachHpK; m.maxHp *= R.laneBreachHpK;
                }
              }
            }
          }
          continue;
        }
        //  M1.5：該路高地塔（tier 0）已倒 ⇒ 攻方出強化兵（真實 MOBA 的超級兵）。
        //  只看建築狀態、雙方同規則；v1/v2 沒有 `laneBreachHpK` ⇒ 恆為 1 ⇒ 歷史基準不變。
        const breachHp = (side) => {
          const foe = side === "blue" ? "red" : "blue";
          return R.laneBreachHpK && this.towers[`${foe}_${ln}_0`].hp <= 0
            ? R.laneBreachHpK : 1;
        };
        const bHp = minionMaxHp * breachHp("blue");
        const rHp = minionMaxHp * breachHp("red");
        for (let i = 0; i < 4; i++) {
          const meta = { wave, slot: i, kind: i === 3 ? "caster" : "melee" };
          if (this.lanes[ln].bm.length < 16) {
            this.lanes[ln].bm.push({ id: "b" + this._mid++, t: 0.06, hp: bHp, maxHp: bHp, ...combatMeta, ...meta, super: bHp > minionMaxHp });
          }
          if (this.lanes[ln].rm.length < 16) {
            this.lanes[ln].rm.push({ id: "r" + this._mid++, t: 0.94, hp: rHp, maxHp: rHp, ...combatMeta, ...meta, super: rHp > minionMaxHp });
          }
        }
      }
    }
    for (const ln of ["top", "mid", "bot"]) {
      // S29B5：v2/v3 以世界單位/秒推進，地圖變長就真實增加 travel time。
      // v1 保留舊 progress/秒作為檢定力對照，不因新世界回寫歷史規則。
      const minionStep = R.minionWorldSpeed
        ? (R.minionWorldSpeed / laneLength(ln)) * dt
        : (R.minionProgressSpeed ?? 0.018) * dt;
      if (R.minionCollision) {
        // H.3：既有小兵原本「每 tick 無條件前進」，即使正在兵對兵交戰或存活塔仍在，
        // t 也照樣穿過去。以下只修 v3：用 tick 開始時的位置同時計算雙方 next，
        // 接敵就停在接觸距離、遇存活塔/主堡就停在攻擊帶外緣；不改傷害、金錢或波次數量。
        const contact = R.minionAttackRangeProgress ?? 0.035;
        //  M1.5：友軍排隊間距。以**世界單位**設定再換算成該路的 progress，
        //  三條長度不同的路才有相同的實際隊形（與 minionWorldSpeed 同一套慣例）。
        const queueGap = R.minionQueueGapWorld
          ? R.minionQueueGapWorld / laneLength(ln) : 0;
        // Keep the center inside the existing 0.05 tower targeting band. A
        // larger offset let minions damage a tower from just outside retaliation.
        const advance = (arr, foes, side) => {
          const dir = side === "blue" ? 1 : -1;
          let blocker = this.frontStructure(
            side, ln, posOnLane(ln, side === "blue" ? 1 : 0));
          // 固定 progress 差在三條不同長度／曲率的路上不是固定世界距離，會讓一條路
          // 貼塔、另一條路離塔很遠。以塔中心的實際距離反解停位，並保留在既有
          // siege / tower targeting band 內；只改 v3 minionCollision 路徑。
          let stopT = null;
          if (blocker) {
            const wanted = R.minionTowerStopRange ?? 4.6;
            let lo = 0, hi = 0.08;
            while (hi < 0.25 &&
              dist(posOnLane(ln, clamp(blocker.t - dir * hi, 0, 1)), blocker.pos) < wanted) hi *= 1.5;
            for (let i = 0; i < 14; i++) {
              const mid = (lo + hi) * 0.5;
              const p = posOnLane(ln, clamp(blocker.t - dir * mid, 0, 1));
              if (dist(p, blocker.pos) < wanted) lo = mid;
              else hi = mid;
            }
            stopT = clamp(blocker.t - dir * hi, 0, 1);
          }
          // P0-D：lane towers 清空後，nexus_guard 與 nexus 都是 base-entry。
          // 若只在 blocker=nexus 時解除敵兵 blocker，攻方 wave 會在門牙塔階段
          // 被另一側仍停在 nexus_guard 前的 wave 反覆消耗，雙方都到不了有效基地兵線。
          // 保留 nexus/nexus_guard stopT；只解除 base-entry 的敵兵互卡。
          const baseAssault = blocker?.lane === "nexus_guard" || blocker?.lane === "nexus";
          const next = arr.map((m) => {
            const controlled = this.heroSkillsOn && R.nonHeroSkillV1;
            const rooted = controlled && this.t < Math.max(m.heroSkillRootUntil ?? 0, m.heroSkillStunUntil ?? 0);
            const slow = controlled && this.t < (m.heroSkillSlowUntil ?? 0) ? m.heroSkillSlowFactor : 1;
            let next = clamp(m.t + dir * (rooted ? 0 : minionStep * slow), 0, 1);
            let nearest = null;
            let nearestGap = Infinity;
            if (!baseAssault) {
              for (const foe of foes) {
                const gap = (foe.t - m.t) * dir;
                if (gap >= -contact * 0.25 && gap < nearestGap) {
                  nearest = foe;
                  nearestGap = gap;
                }
              }
              //  Combat Quality v1：各兵種停在自己的射程（遠程／攻城自然站在近戰後面）；只慢不退。
              const reachP = R.cqMinionV1 ? (m.rangeP ?? contact) : contact;
              if (nearest && nearestGap <= reachP + minionStep * 2) {
                if (R.cqMinionV1) {
                  const hold = nearest.t - dir * reachP * 0.9;
                  next = side === "blue" ? Math.max(m.t, Math.min(next, hold)) : Math.min(m.t, Math.max(next, hold));
                } else {
                  const meet = (m.t + nearest.t) * 0.5;
                  next = side === "blue"
                    ? Math.min(next, meet - contact * 0.25)
                    : Math.max(next, meet + contact * 0.25);
                }
              }
            }
            if (stopT != null) {
              next = side === "blue" ? Math.min(next, stopT) : Math.max(next, stopT);
            }
            return clamp(next, 0, 1);
          });
          //  ── M1.5：友軍排隊（兵線推進的關鍵環節）────────────────────────────
          //  在此之前小兵**只被敵人與建築擋**，友軍之間完全穿透 ⇒ 同一波 4 隻的 t
          //  一路維持完全相同（實測 `B[0.441 ×4 | 0.267 ×4 | 0.092 ×4]`），波與波固定
          //  相隔 wavePeriod × 速度（0.174）。後果：兩波接觸時 `strike()` 的
          //  `|slot 差|` tie-break 把 4v4 配成完美 1:1 對決，雙方同 tick 同歸於盡；
          //  後續波次距離 0.17，8 秒的對決期只推進 0.046 ⇒ **永遠來不及參戰**。
          //  兵線位置因此變成週期 = wavePeriod 的極限環（實測 30/30 seeds：高地全倒、
          //  一路清空，但兵線最深只到 t≈0.72，抵達門牙塔 13 單位 **0 次**）。
          //  推塔換來的兵力優勢（該路塔倒 ⇒ 我方小兵不再被塔清掉 ⇒ 12 隻 vs 8 隻）
          //  完全卡在後方，轉不成推進。
          //  讓後方小兵貼到前方友軍後面 queueGap 排隊，一波才會變成縱隊、整支兵力
          //  進入攻擊距離，人數優勢才能打穿敵波並繼續往基地走。
          //  ⚠ 只慢不退：排隊上限永遠不會把小兵推回它現在的位置之後。
          //  ⚠ 雙方同一條規則、順序以 next 排序 + 陣列索引破平手 ⇒ 決定性不變。
          //  ⚠ v1/v2 沒有 `minionQueueGapWorld` ⇒ queueGap 恆為 0 ⇒ 歷史基準逐位元不變。
          if (queueGap > 0 && arr.length > 1) {
            //  Combat Quality v1：只在**同一列**（相同橫向列位）內排隊 ⇒ 三列縱隊，不再是單一長隊。
            //  舊規則集沒有列位 ⇒ 只有一組、同一個排序 ⇒ 與舊碼逐位元相同。
            const files = new Map();
            arr.forEach((m, i) => {
              const f = R.cqMinionV1 ? Math.round((m.latN ?? 0) * 10) : 0;
              if (!files.has(f)) files.set(f, []);
              files.get(f).push(i);
            });
            for (const idx of files.values()) {
              const order = idx.sort((a, b) => (next[b] - next[a]) * dir || a - b);
              for (let k = 1; k < order.length; k++) {
                const cur = order[k], ahead = order[k - 1];
                const limit = next[ahead] - dir * queueGap;
                const lim = side === "blue"
                  ? Math.max(limit, arr[cur].t) : Math.min(limit, arr[cur].t);
                next[cur] = side === "blue"
                  ? Math.min(next[cur], lim) : Math.max(next[cur], lim);
              }
            }
          }
          return next;
        };
        const bNext = advance(this.lanes[ln].bm, this.lanes[ln].rm, "blue");
        const rNext = advance(this.lanes[ln].rm, this.lanes[ln].bm, "red");
        this.lanes[ln].bm.forEach((m, i) => { m.t = bNext[i]; });
        this.lanes[ln].rm.forEach((m, i) => { m.t = rNext[i]; });
      } else {
        // v1/v2 歷史基準保持逐位元相同行為。
        this.lanes[ln].bm.forEach((m) => (m.t = Math.min(1, m.t + minionStep)));
        this.lanes[ln].rm.forEach((m) => (m.t = Math.max(0, m.t - minionStep)));
      }
      if (R.cqMinionV1) {
        this._cqMinionCombat(ln, dt);
      } else if (R.symmetricMinionCombat) {
        // S29 修正（公平性 bug）：舊碼只迭代**藍方**小兵——多隻藍兵會挑到同一隻紅兵、
        //   把傷害集中在牠身上（死得快），藍兵受到的傷害卻是分散的 ⇒ 紅兵系統性先死。
        //   舊版塔會被瞬間融化，掩蓋了這個偏差；一旦小兵存活與否開始決定推塔，
        //   偏差就放大成「藍方 20/20 全勝」。改成雙方各自出手、傷害同時結算。
        // S29B1（v3）：巴龍 buff 兵線兵對兵也加成——否則強化波永遠被敵方新波次
        //   擋在出兵點，到不了主堡（收尾機制的關鍵環節；雙方對稱規則）。
        //  M1.5：高地塔（tier 0，最內層）被推掉 ⇒ 該路強化兵（真實 MOBA 的水晶/超級兵）。
        //    加上縱隊之後兵線仍卡在**中線**：交戰點落在 t≈0.5，離雙方任何一座塔都很遠，
        //    「推掉塔」根本沒有進到兵線交換裡 ⇒ 兩軍出兵數、傷害、HP 完全對稱 ⇒ 對稱系統
        //    只有對稱平衡點，前線永遠不動（實測縱隊後最深仍只到 t=0.84、進基地 0/30）。
        //    這裡把「拆掉該路最內層塔」變成該路兵線的**明確不對稱**，收尾才有因果鏈。
        //    雙方同一條規則、只看建築狀態，不看 seed。
        const breachK = (side) =>
          R.laneBreachFightK &&
            this.towers[`${side === "blue" ? "red" : "blue"}_${ln}_0`].hp <= 0
            ? R.laneBreachFightK : 1;
        const bkOf = (side) => (R.engagementFsm && this.fsm3 && this.t < (this.fsm3[side].baronBuffUntil ?? 0) ? R.baronMinionFightK : 1) * breachK(side);
        const bkB = bkOf("blue"), bkR = bkOf("red");
        const dmg = new Map();
        if (R.minionAttackInterval) {
          for (const m of [...this.lanes[ln].bm, ...this.lanes[ln].rm]) {
            m.atkCd = Math.max(0, (m.atkCd ?? 0) - dt);
          }
        }
        const strike = (atk, def, k) => {
          // M1.5 target-assignment fix：queue gap 讓首輪前排近 0.00125 progress；舊分數
          // gap×1000 + slotGap×1 因此讓 1.25 點距離差壓過相鄰 slot，四兵重複鎖前排。
          // 距離仍是主排序，只把 slot 權重提高到 2，剛好保住首輪 lane 對位；不建立
          // 唯一配對或持久鎖定，殘兵與多波混戰仍沿用原本的自然轉火。
          // 只改本輪選敵，不改移動、射程、傷害、攻速或同時結算。
          atk.forEach((a) => {
            let foe = null;
            if (R.minionAttackInterval) {
              if (a.atkCd > 0) return;
              let best = Infinity;
              for (const b of def) {
                const gap = Math.abs(b.t - a.t);
                if (gap >= R.minionAttackRangeProgress) continue;
                const slotGap = Math.abs((b.slot ?? 0) - (a.slot ?? 0));
                const score = gap * 1000 + slotGap * 2;
                if (score < best) { best = score; foe = b; }
              }
              if (foe) {
                dmg.set(foe, (dmg.get(foe) ?? 0) + R.minionAttackDamage * k);
                a.atkCd = R.minionAttackInterval;
              }
            } else {
              // v2 歷史基準：維持舊 70 DPS 與陣列第一目標，避免改寫 runtime29 baseline。
              foe = def.find((b) => Math.abs(b.t - a.t) < 0.035);
              if (foe) dmg.set(foe, (dmg.get(foe) ?? 0) + 70 * k * dt);
            }
          });
        };
        strike(this.lanes[ln].bm, this.lanes[ln].rm, bkB);
        strike(this.lanes[ln].rm, this.lanes[ln].bm, bkR);
        for (const [m, v] of dmg) m.hp -= v;
      } else {
        this.lanes[ln].bm.forEach((b) => {
          const foe = this.lanes[ln].rm.find((r) => Math.abs(r.t - b.t) < 0.035);
          if (foe) { b.hp -= 70 * dt; foe.hp -= 70 * dt; }
        });
      }
      [["blue", "bm"], ["red", "rm"]].forEach(([side, key]) => {
        const arr = this.lanes[ln][key]; if (!arr.length) return;
        let tw = this.frontStructure(
          side, ln, posOnLane(ln, side === "blue" ? 1 : 0));
        if (!tw) return;
        if (R.minionSiegeBand === Infinity) {
          // v1（舊）：只看「最前方小兵」是否到位，傷害卻乘上**整路小兵數**（最多 16）
          //   ⇒ 416 dmg/秒、塔 5 秒就倒。這是 S29 問題 5 的根因，保留供 baseline 對照。
          const lead = side === "blue" ? Math.max(...arr.map((m) => m.t)) : Math.min(...arr.map((m) => m.t));
          const reach = side === "blue" ? lead >= tw.t - 0.04 : lead <= tw.t + 0.04;
          if (reach) { tw.hp -= R.minionTowerDmg * arr.length * dt * lateFactor; this._dmgGold(side, 0); }
        } else {
          // v2（S29）：只有**實際貼在塔附近**的小兵能打塔，且同時計入上限 minionSiegeCap
          //   ⇒ 兵線堆疊不再瞬間拆塔；塔必須被持續圍攻才會倒。
          //  M1.5：基地建築（門牙塔／主堡）不在 lane 上，改用與兵線閘門同一個述詞；
          //  路上的三座塔維持既有的 lane band 判定不動。
          const baseStruct = R.nexusWaveGate &&
            (tw.lane === "nexus_guard" || tw.lane === "nexus");
          const inBand = arr.filter((m) => baseStruct
            ? this._minionAtBase(side, tw, ln, m)
            : Math.abs(m.t - tw.t) <= R.minionSiegeBand);
          //  Combat Quality v1：攻城兵／超級兵依 towerK 計入（上限仍是 minionSiegeCap）。
          const n = Math.min(R.cqMinionV1 ? inBand.reduce((sum, m) => sum + (m.towerK ?? 1), 0) : inBand.length, R.minionSiegeCap);
          // S29B1（v3）：巴龍 buff——擊殺方限時兵線攻城強化（收尾機制）
          const bk = R.engagementFsm && this.fsm3 && this.t < (this.fsm3[side].baronBuffUntil ?? 0) ? R.baronMinionK : 1;
          const structureFactor = R.structureAccelT ? 1 + Math.max(0, this.t - R.structureAccelT) / R.structureAccelDiv : 1;
          if (n > 0) {
            tw.hp -= this._nexusSiegeCapped(tw)
              ? R.minionTowerDmg * n * bk * dt * Math.min(lateFactor * structureFactor, R.nexusSiegeCapK)
              : R.minionTowerDmg * n * bk * dt * lateFactor * structureFactor;
            this._dmgGold(side, 0);
          }
        }
      });
      ["blue", "red"].forEach((side) => {
        for (const tr of [0, 1, 2]) {
          const tw = this.towers[`${side}_${ln}_${tr}`]; if (tw.hp <= 0) continue;
          const enemyKey = side === "blue" ? "rm" : "bm";
          //  L Hotfix 2：band 原本寫死 0.05，比 minionSiegeBand(0.06) 還窄
          //  ⇒ 小兵打得到塔、塔打不到它。改讀規則（v3 = 0.10）。
          //  ── M1.6：改用**世界距離**，與英雄判定、debug 射程圈同一個來源 ──────
          //  `towerMinionBand` 是 **lane progress** 半寬，不是距離：0.10 在上/下路
          //  ＝ ±30.9 世界單位、中路 ±22.6，而 `towerAggroRange` 只有 6.0。
          //  實測（5 seeds、31,563 發）塔打小兵的真實距離 平均 14.91 / 中位 17.82 /
          //  p95 25.91 / **最大 30.68**，**66.5% 的發數落在射程圈之外**，特效線因此
          //  一路拉到河道——這是判定與呈現用了兩套模型，不是比例或美術問題。
          //  改成和英雄同一個 `towerAggroRange` 之後，判定＝射程圈＝特效線。
          //  ⚠ 舊規則集沒有 `towerRangeWorld` ⇒ 仍走 band ⇒ 歷史基準逐位元不變。
          const inRange = R.towerRangeWorld
            ? this.lanes[ln][enemyKey].filter((mm) =>
              dist(posOnLane(ln, mm.t), tw.pos) <= this._towerMinionRange(tw))
            : this.lanes[ln][enemyKey].filter((mm) =>
              Math.abs(mm.t - tw.t) < (R.towerMinionBand ?? 0.05));
          if (R.towerAttackInterval) {
            const enemySide = side === "blue" ? "red" : "blue";
            const priorityHero = this.players.some((p) =>
              !p.dead && p.side === enemySide && (p.towerThreatUntil ?? 0) > this.t &&
              (R.towerSafetyV1 ? dist(p.pos, tw.pos) <= this.towerRange(tw) : dist(p.pos, tw.pos) < R.towerAggroRange));
            if (priorityHero) continue; // 塔下攻擊英雄：下一發切到英雄，符合 MOBA 仇恨規則。
            // 固定鎖定仍在射程內的目標；目標離場後才換人，避免血條與鎖定提示抖動。
            let m = tw.targetKind === "minion" ? inRange.find((mm) => mm.id === tw.targetId) : null;
            if (!m) {
              //  M1.6：選目標的「最近」也改用世界距離，和 inRange 同一個度量。
              const key2 = R.towerRangeWorld
                ? (mm) => dist(posOnLane(ln, mm.t), tw.pos)
                : (mm) => Math.abs(mm.t - tw.t);
              m = inRange.slice().sort((a, b) =>
                key2(a) - key2(b) || String(a.id).localeCompare(String(b.id)))[0] ?? null;
              //  M4b.5：射程內沒有小兵時**不清掉英雄鎖定**——否則路塔每一發都是第 1 發，
              //  連續命中增幅永遠不生效（Audit §2.2）。有小兵時照舊改鎖小兵。
              if (m || !R.towerSafetyV1 || tw.targetKind !== "hero") {
                tw.targetId = m?.id ?? null; tw.targetKind = m ? "minion" : null; tw.lockShots = 0;
              }
            }
            // 舊 v3 每個「塔有目標」tick 都為 renderer FX 消耗一次主 rng。
            // 離散射擊不再靠該骰值決定顯示，但仍消耗，避免視覺重構污染後續戰鬥決策序列。
            if (m) this.rng();
            if (m && tw.atkCd <= 0) {
              m.hp -= R.towerMinionDamage;
              tw.atkCd = R.towerAttackInterval; tw.lockShots += 1;
              this.pushFx({
                type: "tower", pos: { ...tw.pos }, target: posOnLane(ln, m.t),
                color: SIDE[side], sourceId: `${side}_${ln}_${tr}`, targetId: m.id,
                ability: "tower:basic", feedback: "attack", width: 1.2, exp: 1.15, life: 1.1, targetKind: "minion",
                lockShots: tw.lockShots,
              });
            }
          } else {
            const m = inRange[0];
            if (m) { m.hp -= 120 * dt; if (this.rng() < dt * 1.5) this.pushFx({ type: "tower", pos: tw.pos, target: posOnLane(ln, m.t), color: SIDE[side] }); }
          }
        }
      });
      ["bm", "rm"].forEach((key) => {
        const deadMs = this.lanes[ln][key].filter((m) => m.hp <= 0);
        if (deadMs.length && R.cqHeroFarmV1) {
          for (const m of deadMs) {
            const q = m.lastHitBy ? this.players.find((x) => x.id === m.lastHitBy) : null;
            if (q) q.lastHits = (q.lastHits ?? 0) + 1;
          }
        }
        if (deadMs.length) {
          const foe = key === "bm" ? "red" : "blue";
          this._dmgGold(foe, deadMs.length * 20);
          // S29：小兵陣亡 → 敵方在場英雄分 XP（真實事件驅動，非時間流逝自動加）
          if (R.matchXp) for (const m of deadMs) this._awardMinionXp(foe, posOnLane(ln, m.t));
          if (this.itemsOn) for (const m of deadMs) this.items.earnMinion(foe, posOnLane(ln, m.t), this.players);
        }
        this.lanes[ln][key] = this.lanes[ln][key].filter((m) => m.hp > 0);
      });
    }

    // ── S29B1（v3）：塔反擊英雄 ─────────────────────────────────────────────
    //  射程內有敵方小兵 ⇒ 塔打兵；英雄攻擊塔下隊友 ⇒ 英雄短暫優先；
    //  其他情況沒有兵才打最近英雄。目標黏著到離開射程，避免每 tick 跳目標。
    //  ⚠ 塔傷**不執行擊殺**（最低打到 1 HP）：確保每個死亡都有英雄擊殺者
    //    （KDA 不變量 Σk == bK+rK == Σd），塔的作用是把越塔者打殘、逼撤退。
    if (R.engagementFsm) {
      for (const k in this.towers) {
        const tw = this.towers[k]; if (tw.hp <= 0) continue;
        const enemySide = tw.side === "blue" ? "red" : "blue";
        //  M4b.5：塔打英雄的射程與 AI 塔區、仇恨、debug 同源（towerRange）
        const heroRange = R.towerSafetyV1 ? this.towerRange(tw) : R.towerAggroRange;
        const candidates = this.players.filter((p) =>
          !p.dead && p.side === enemySide &&
          (R.towerSafetyV1 ? dist(p.pos, tw.pos) <= heroRange : dist(p.pos, tw.pos) < heroRange));
        const threats = R.towerAttackInterval
          ? candidates.filter((p) => (p.towerThreatUntil ?? 0) > this.t) : [];
        if (tw.lane === "nexus_guard" && !threats.length) {
          const enemyKey = tw.side === "blue" ? "rm" : "bm";
          const inRange = [];
          for (const lane of ["top", "mid", "bot"]) {
            for (const m of this.lanes[lane][enemyKey]) {
              const pos = posOnLane(lane, m.t);
              const gap = dist(pos, tw.pos);
              //  M1.6：門牙塔**射擊**只看世界距離。
              //  `_minionAtBase()` 的 `m.t ≥ 0.95` 分支回答的是「兵線到基地了沒」
              //  （M1.5 的攻城／閘門述詞），拿它當射程會讓門牙塔打到 26 單位外的
              //  小兵、特效線橫跨半個基地。兩個問題分開：閘門照舊，射擊用 nexusGuardRange。
              if (gap <= this._towerMinionRange(tw)) inRange.push({ m, lane, pos, gap });
            }
          }
          const locked = tw.targetKind === "minion"
            ? inRange.find((entry) => entry.m.id === tw.targetId) : null;
          const target = locked ?? inRange.sort((a, b) =>
            a.gap - b.gap || String(a.m.id).localeCompare(String(b.m.id)))[0] ?? null;
          if (target) {
            if (tw.targetId !== target.m.id || tw.targetKind !== "minion") {
              tw.targetId = target.m.id; tw.targetKind = "minion"; tw.lockShots = 0;
            }
            if (tw.atkCd <= 0) {
              target.m.hp -= R.towerMinionDamage;
              tw.atkCd = R.towerAttackInterval; tw.lockShots += 1;
              this.pushFx({
                type: "tower", pos: { ...tw.pos }, target: { ...target.pos },
                color: SIDE[tw.side], sourceId: k, targetId: target.m.id,
                ability: "tower:basic", feedback: "attack", width: 1.2, targetKind: "minion",
                exp: 1.15, life: 1.1, lockShots: tw.lockShots,
              });
            }
            continue; // 有兵線時保持標準塔仇恨；下一 tick 先清理死亡小兵。
          }
        }
        if (tw.lane !== "nexus" && this.lanes[tw.lane]) {
          const arr = this.lanes[tw.lane][tw.side === "blue" ? "rm" : "bm"];
          //  M4b.5：「有兵就先打兵」改用與打兵分支同一個世界距離（舊的 lane band 0.05
          //  會在小兵還在射程外時就讓塔不打英雄，射程內英雄 0 發的死區；Audit §2.4）
          const minionInRange = R.towerSafetyV1
            ? arr.some((m) => dist(posOnLane(tw.lane, m.t), tw.pos) <= this._towerMinionRange(tw))
            : arr.some((m) => Math.abs(m.t - tw.t) < 0.05);
          if (minionInRange && !threats.length) continue;
        }
        const nearest = (arr) => arr.slice().sort((a, b) =>
          dist(a.pos, tw.pos) - dist(b.pos, tw.pos) || String(a.id).localeCompare(String(b.id)))[0] ?? null;
        let best = threats.length ? nearest(threats)
          : (tw.targetKind === "hero" ? candidates.find((p) => p.id === tw.targetId) : null);
        if (!best) best = nearest(candidates);
        if (best) {
          if (R.towerAttackInterval) this.rng(); // 保留舊塔 FX 的 rng 消耗序列，見清兵分支註解。
          //  M1.6：鎖定只在**真的開火時**更新。原本每 tick 無條件覆寫成英雄，但同一
          //  tick 若已對小兵開火就打不出來（`atkCd > 0`）⇒ 塔實際在清兵、`targetId`
          //  卻寫著英雄（實測 seed 7：343 個這種 tick，其中 108 個目標早已離開射程）。
          //  debug 疊層與鎖定線因此指向一個沒被打的人。不改傷害與 rng 序列。
          const lockToBest = () => {
            if (tw.targetId !== best.id || tw.targetKind !== "hero") {
              tw.targetId = best.id; tw.targetKind = "hero"; tw.lockShots = 0;
            }
          };
          if (!R.towerRangeWorld) lockToBest();
          if (R.towerAttackInterval) {
            if (tw.atkCd <= 0) {
              if (R.towerRangeWorld) lockToBest();
              //  L Hotfix 2：連續命中同一英雄的威脅增幅。塔仍不執行擊殺，
              //  改用「越站越痛」逼退——這是「不能站在塔下無視塔」的機制。
              //  M4b.5：單發與 lateFactor 脫鉤（_towerHeroShot），而且**可以擊殺**；
              //  死亡歸屬交給 _towerKillerFor（維持 Σk == Σd）。舊規則集照舊（最低 1 HP）。
              const shot = R.towerSafetyV1
                ? this._towerHeroShot(tw.lockShots ?? 0)
                : R.towerAggroDmg * R.towerAttackInterval * lateFactor *
                  Math.min(R.towerLockRampMax ?? 1, 1 + (tw.lockShots ?? 0) * (R.towerLockRamp ?? 0));
              const before = best.hp;
              const damage = (R.towerSafetyV1 ? shot : Math.min(shot, Math.max(0, best.hp - 1))) * this._heroGuardFactor(best);
              best.hp -= damage;
              this._recordMechanicDamage("tower", k, best, before, damage);
              //  M1.7：被塔連續打了幾發。`_towerZoneV17` 用它當「該撤了」的硬訊號；
              //  離開塔區時歸零（見 _towerZoneV17）。塔傷本身一點都沒改。
              best.towerHits = (best.towerHits ?? 0) + 1;
              tw.atkCd = R.towerAttackInterval; tw.lockShots += 1;
              this.pushFx({
                type: "tower", pos: { ...tw.pos }, target: { x: best.pos.x, y: best.pos.y },
                color: SIDE[tw.side], sourceId: k, targetId: best.id,
                ability: "tower:basic", feedback: "attack", width: 1.2, exp: 1.15, life: 1.1, targetKind: "hero",
                lockShots: tw.lockShots,
              });
              if (R.towerSafetyV1 && best.hp <= 0 && !best.dead) this._resolveKill(this._towerKillerFor(best), best);
            }
          } else {
            const before = best.hp;
            const damage = Math.min(R.towerAggroDmg * dt * lateFactor, Math.max(0, best.hp - 1)) * this._heroGuardFactor(best);
            best.hp -= damage;
            this._recordMechanicDamage("tower", k, best, before, damage);
            if (this.rng() < dt * 1.2) this.pushFx({ type: "tower", pos: tw.pos, target: { x: best.pos.x, y: best.pos.y }, color: SIDE[tw.side] });
          }
        } else if (R.towerAttackInterval && tw.targetKind === "hero") {
          tw.targetId = null; tw.targetKind = null; tw.lockShots = 0;
        }
      }
      //  M1.6：清掉**失效的鎖定**。開火前本來就會重新驗證射程，所以這不改傷害；
      //  但 `targetId` 會留在離開射程／已陣亡的目標上（實測 33.1% 的鎖定 tick 是
      //  這種殘影），debug 疊層與鎖定線因此顯示「還鎖著」。這裡讓引擎狀態誠實。
      if (R.towerRangeWorld) {
        for (const tw of Object.values(this.towers)) {
          if (!tw.targetId) continue;
          const pos = this._towerTargetPos(tw);
          if (!pos || dist(pos, tw.pos) > this.towerRange(tw)) {
            tw.targetId = null; tw.targetKind = null; tw.lockShots = 0;
          }
        }
      }
    }

    const alive = this.players.filter((p) => !p.dead);

    // ── S29B1（v3）：逃生閃現前置階段——tick 開頭的**凍結位置**、先收集後套用 ──
    //  「敵人此刻貼身」必須在移動前判定（撤退位移會把敵人甩出觸發圈）；
    //  凍結位置 + 收集後套用 ⇒ 與 players 迭代順序無關（追擊/切入閃現在後置階段）。
    if (R.engagementFsm && R.summonerSpells) {
      const casts = [];
      for (const p of alive) {
        if (this.t < p.sp.f.readyAt || !p.retreating || p.hp >= p.maxHp * R.flashEscapeHp
          || (this.heroSkillsOn && this.t < (p.heroSkillRootUntil ?? 0))) continue;
        let nd = R.flashEscapeFoeDist, nf = null;
        for (const q of alive) { if (q.side === p.side) continue; const dd = dist(p.pos, q.pos); if (dd < nd) { nd = dd; nf = q; } }
        if (nf) {
          const f = FOUNTAIN[p.side], dd = dist(p.pos, f) || 1;
          casts.push([p, {
            x: clampMapX(p.pos.x + ((f.x - p.pos.x) / dd) * R.flashDist),
            y: clampMapY(p.pos.y + ((f.y - p.pos.y) / dd) * R.flashDist),
          }]);
        }
      }
      for (const [p, to] of casts) {
        const from = { x: p.pos.x, y: p.pos.y };
        this._navTeleport(p, to);          // H.2：逃生閃現同樣要落在可走區
        this._spellEventV3(p, "flash", "escape", from, p.pos);
      }
    }

    let hot = null;
    if (R.engagementFsm) {
      // ── S29B1（v3）團戰熱點 ────────────────────────────────────────────────
      //  v2 病灶（audit 實測）：龍/巴龍活著 ⇒ hot 永久掛坑上；任意「3 人 + 1 敵」小群
      //  也成 hot ⇒ 80% 的 tick 都有熱點、88% 擊殺發生在熱點。
      //  v3：熱點只由**實際交戰**構成——每側 ≥hotMinPerSide 人、且存在
      //  <hotContactDist 的實際接觸。目標坑的吸引改由下方「團隊目標窗」處理。
      let bestN = 0, cands = [];
      for (const a of alive) {
        const near = alive.filter((b) => dist(a.pos, b.pos) < 14);
        const bl = near.filter((b) => b.side === "blue").length, rd = near.length - bl;
        if (bl < R.hotMinPerSide || rd < R.hotMinPerSide) continue;
        if (!near.some((b) => b.side !== a.side && dist(a.pos, b.pos) < R.hotContactDist)) continue;
        if (near.length > bestN) { bestN = near.length; cands = [near]; }
        else if (near.length === bestN) cands.push(near);
      }
      if (cands.length) {
        const all = [...new Set(cands.flat())];
        hot = { x: all.reduce((s, p) => s + p.pos.x, 0) / all.length, y: all.reduce((s, p) => s + p.pos.y, 0) / all.length };
      }
      // ── Milestone F：團戰窗遲滯 ──────────────────────────────────────────
      //  E baseline 實測：單場 20.8 個熱點窗、49% 短於 3 秒且零陣亡、中位 2.0 秒。
      //  根因不是「熱點太難成立」，而是**接觸一斷就立刻解散**：每次解散都送出
      //  DISENGAGE + 13 秒重接戰冷卻，於是同一場遭遇被切成好幾段擦撞，
      //  既形不成團戰，也永遠沒有「贏了這一波」可以轉化。
      //  修法：成立條件**完全不放寬**（一樣要每側 2 人 + 實際接觸），
      //  但成立之後給 fightHoldT 秒的遲滯——接觸暫斷仍算同一場。
      const holdOn = R.fightHoldT > 0 && this.t >= (R.fightHoldAfterT ?? 0);
      if (holdOn || this.fight3) {
        if (hot) {
          if (this.fight3 && this.t - this.fight3.start > (R.fightMaxDur ?? Infinity)) {
            // 已經打滿上限仍在接觸 ⇒ 先結算這一場（含轉化），下一 tick 重新開一場
            this._resolveFightV3(this.fight3, alive);
            this.fight3 = null;
          }
          if (!this.fight3) {
            this.fight3 = {
              pos: { ...hot }, start: this.t, lastContact: this.t,
              deaths: { blue: 0, red: 0 }, members: new Set(),
            };
          } else {
            this.fight3.pos = { ...hot };
            this.fight3.lastContact = this.t;
          }
          for (const p of alive) {
            if (dist(p.pos, hot) < 16) this.fight3.members.add(p.id);
          }
        } else if (this.fight3 && holdOn && this.t - this.fight3.lastContact <= R.fightHoldT &&
                   this.t - this.fight3.start <= (R.fightMaxDur ?? Infinity)) {
          hot = { ...this.fight3.pos };          // 遲滯窗內：維持同一場團戰
        } else if (this.fight3) {
          this._resolveFightV3(this.fight3, alive);
          this.fight3 = null;
        }
      } else if (this.hot3 && !hot) {
        // 熱點解散 ⇒ 參與者（雙方）進入 DISENGAGE + 重接戰冷卻：斬斷連環互毆
        for (const p of alive) {
          if (dist(p.pos, this.hot3.pos) < 16) {
            p.reengageAt = Math.max(p.reengageAt, this.t + R.reengageAfterFight);
            p.joinGo = false;
            if (!p.retreating) { p.fsm = "DISENGAGE"; p.fsmUntil = this.t + 4; }
          }
        }
      }
      this.hot3 = hot ? { pos: { ...hot } } : null;
      // ── 團隊目標窗（取代「坑 = 永久熱點」）───────────────────────────────
      //  每 10 秒各隊擲一次「要不要打這個目標」（機率 = dragonJoin/baronJoin knob，
      //  無戰術 = 0.6）；開窗 20 秒 ⇒ 坑邊集結有始有終，不再常駐。
      if (this.neutrals) {
        for (const side of ["blue", "red"]) {
          const T = this.fsm3[side];
          //  ── Tactical AI Phase 1（v19）P0-3：勝利條件優先 ───────────────────────────
          //  敵方高地已打開（_laneBreached）且我方存活人數夠、不少於對方 ⇒ 收尾推進優先於龍／巴龍：
          //  還沒開打的物件窗關掉、不擲新的物件骰，改開（或續開）攻城主動權窗指向該路前線建築。
          //  根因（seed 777 v18 32.5 分）：物件窗在優先序上高於攻城，基地打開後 10 人仍反覆回河道團戰。
          //  已開打（物件 HP 真的在掉）的窗不砍——打到一半放棄比較不合理。
          if (R.winConditionV19) {
            const wc = this._winConditionV19(side);
            T.winCond = wc ? wc.lane : null;
            if (wc) {
              const started = T.objGo && this.neutrals[T.objKey]?.alive && this.neutrals[T.objKey].hp < this.neutrals[T.objKey].maxHp;
              if (!started) {
                if (T.objGo) { T.objGo = false; T.objKey = null; }
                if (!(T.initKind === "siege" && this.t < T.initUntil && (this.towers[T.initTarget]?.hp ?? 0) > 0)) {
                  T.initKind = "siege"; T.initTarget = wc.targetKey; T.initUntil = this.t + (R.winCondWindow ?? 18);
                }
                continue;
              }
            }
          }
          let key = this.neutrals.baron.alive ? "baron" : this.neutrals.dragon.alive ? "dragon" : null;
          if (!key) { T.objGo = false; T.objKey = null; continue; }
          //  v20 ⑤：龍與巴龍都評估（人數、血量、離坑距離、看得見的敵人、懲戒與打野是否在、大招），取較高者；
          //  不擲骰、不再「巴龍活著就只看巴龍」。分數夠才開窗；窗長仍沿用 objChance 的公式。
          let evalV20 = null;
          if (R.objectiveEvalV20 && !(T.initKind && this.t < T.initUntil && (T.initKind === "baron" || T.initKind === "dragon"))) {
            evalV20 = this._objectiveEvalV20(side);
            if (evalV20) key = evalV20.key;
          }
          // Milestone F：主動權窗指向龍／巴龍時，直接把目標窗打開。
          //   這是刻意「接既有路徑」而不是另寫一套集結：目標窗的距離、承諾上限、
          //   打野/輔助必去、knob 單調性（tactic24 C4c）全部沿用，不重複實作。
          if (T.initKind && this.t < T.initUntil && (T.initKind === "baron" || T.initKind === "dragon")
              && this.neutrals[T.initKind]?.alive) {
            if (!T.objGo || T.objKey !== T.initKind) {
              T.objGo = true; T.objKey = T.initKind;
              T.objChance = 0.6; T.objStart = this.t;
            }
            T.objUntil = Math.max(T.objUntil, T.initUntil);
            continue;
          }
          if (R.objectiveEvalV20 && this.t >= T.objEvalT) {
            T.objEvalT = this.t + 4;
            if (!T.objGo && evalV20 && evalV20.v >= R.objEvalOpenAt) {
              const chance = clamp(evalV20.v - 0.25, 0.3, 0.95);
              T.objGo = true; T.objKey = evalV20.key; T.objChance = chance;
              T.objStart = this.t; T.objUntil = this.t + 8 + 14 * chance;
              this.tacStatsV20[side].objOpen[evalV20.key]++;
              const caller = this.players.find((q) => q.side === side && !q.dead && q.role === "jungle") ?? this.players.find((q) => q.side === side && !q.dead);
              if (caller && R.teamCallV20) this._issueCallV20(side, "objective", caller, this.neutrals[evalV20.key].pos, null, null);
            }
          } else if (this.t >= T.objEvalT) {
            T.objEvalT = this.t + 12;
            const K = this.tacticOn ? this.director.knobs(side) : null;
            const chance0 = K ? (key === "baron" ? K.baronJoin : K.dragonJoin) : 0.6;
            //  Objective Stakes v1：後期大型目標值得冒險 ⇒ 出擊機率提高（仍是同一次擲骰）。
            //  Objective Stakes v1：情境判斷（人數／血量／龍魂攻防／經濟／後期／基地壓力），仍是同一次擲骰。
            const chance = this._objStakesOn()
              ? Math.max(0.05, Math.min(0.95, chance0 + this._objectiveUrgency(side, key))) : chance0;
            const roll = K ? this.rng2() : this.rng();
            // 窗長由 knob 決定：高目標投入的戰術蹲得久、低投入的淺嘗即走
            //  ⇒ dragonJoin/baronJoin → 行為的單調性放在機制本身（tactic24 C4c）
            if (!T.objGo && roll < chance) {
              this.tacStatsV20[side].objOpen[key]++;
              T.objGo = true; T.objKey = key; T.objChance = chance;
              T.objStart = this.t; T.objUntil = this.t + 8 + 14 * chance;
            }
          }
          // 已開打（目標 HP 有真實下降）⇒ 延長，但承諾上限同樣吃 knob（不無限蹲坑）
          if (T.objGo && this.neutrals[T.objKey]?.alive && this.neutrals[T.objKey].hp < this.neutrals[T.objKey].maxHp) {
            T.objUntil = Math.min(Math.max(T.objUntil, this.t + 6), T.objStart + 10 + 32 * (T.objChance ?? 0.6));
          }
          if (T.objGo && (this.t > T.objUntil || !this.neutrals[T.objKey]?.alive)) { T.objGo = false; T.objKey = null; }
        }
      }
    } else {
    if (this.dragon.alive) hot = PITS.dragon;
    if (this.baron.alive) hot = PITS.baron;
    if (!hot) {
      if (R.symmetricHot) {
        // S29（決定性公平性 bug 修正）：舊碼取「**陣列順序第一個**符合條件的玩家」的鄰域
        //   當中心。players 是 b1–b5 在前 ⇒ 熱點永遠繞著**藍方**隊形長，紅方只能一個一個
        //   走進藍方陣中被集火。實測把 players 反轉即可讓勝負完全翻轉（藍 20/20 → 0/20）。
        //   改為：取「最密集」的交戰鄰域；並列時合併取 centroid ⇒ 與陣列順序完全無關。
        let bestN = 0, cands = [];
        for (const a of alive) {
          const near = alive.filter((b) => dist(a.pos, b.pos) < 14);
          if (near.filter((b) => b.side !== a.side).length >= 1 && near.length >= 3) {
            if (near.length > bestN) { bestN = near.length; cands = [near]; }
            else if (near.length === bestN) cands.push(near);
          }
        }
        if (cands.length) {
          const all = [...new Set(cands.flat())];
          hot = { x: all.reduce((s, p) => s + p.pos.x, 0) / all.length, y: all.reduce((s, p) => s + p.pos.y, 0) / all.length };
        }
      } else {
        for (const a of alive) {
          const near = alive.filter((b) => dist(a.pos, b.pos) < 14);
          if (near.filter((b) => b.side !== a.side).length >= 1 && near.length >= 3) {
            hot = { x: near.reduce((s, p) => s + p.pos.x, 0) / near.length, y: near.reduce((s, p) => s + p.pos.y, 0) / near.length };
            break;
          }
        }
      }
    }
    }   // ← v1/v2 熱點路徑結束（v3 走上方 engagementFsm 分支）
    //  M1.7：本 tick 是否存在團戰熱點（`_idleReasonV17` 判定「集合」是否合法用）。
    this._hotNow = !!hot;

    const pendingHits = [];       // S29：本 tick 的英雄傷害（同時結算，見下方 flush）
    const effLanes = new Map();   // S29：loop1 決定的 effLane → loop2 的推塔判定沿用
    // P0-A：twoPhaseTick 不只要把 combat 延後，也要先凍結全員 movement intent。
    // 舊流程在同一個 loop 內「算目標→立刻移動」，紅方會讀到藍方的新位置，
    // 即使 combat 是兩相，formation / engage / retreat 仍然帶有 iteration-order bias。
    const movementPlans = R.sideRelativeFormationMovement && R.twoPhaseTick ? [] : null;
    // Milestone D-fix2：在任何英雄移動前，用同一份凍結位置建立全員局部決策。
    // 這維持 S29 的順序公平性；plan 本身不抽 rng，也不改傷害／技能 CD。
    const decisionPlans = new Map();
    if (R.explainableCombatDecisions) {
      for (const p of alive) decisionPlans.set(p.id, this._combatDecisionV3(p, alive));
      //  v20 ③：呼叫在全員決策凍結後才發出與回應（與陣列順序無關）。
      if (R.teamCallV20) this._teamCallsV20(alive, decisionPlans);
    }
    //  moba-sim.v24 taskArbitration "v1"：仲裁紀錄（只寫）。層不存在 ⇒ ARB＝null，下面每一處紀錄都不執行。
    const ARB = this._arbV24 ? this.arbLedger : null;
    if (ARB) ARB.beginTick();
    //  v24 Sprint 1：英雄移動之前，用同一份凍結位置做記憶更新、回防觸發與入侵評估（與陣列順序無關）。
    if (this._tacExecV24 && this.tacticOn) tacticExecTick(this, this.tacExec, alive);
    if (this._tacExecV24 && this.tacExec?.v13) tacEndgameTickV24(this, this.tacExec);   // Sprint 1.3：終局護線的計時（與戰術開關無關）
    for (const p of this.players) {
      if (p.dead) {
        if (R.explainableCombatDecisions) {
          p.decisionAction = "RESPAWN"; p.decisionTargetId = null;
          p.decisionScore = 0; p.decisionReasons = ["state:dead"];
        }
        p.respawn -= dt;
        if (p.respawn <= 0) {
          p.dead = false; p.hp = p.maxHp; p.retreating = false; p.retreatDeep = false; p.hitBy.clear();
          if (this._reviveV29) p.deathAt = null;   // v29 heroRevive v1：自然重生清除死亡時間
          const f = FOUNTAIN[p.side]; this._navTeleport(p, f); p.state = "回防";   // H.2：重生點投影到可走區
          if (this.itemsOn) this.items.shopWindow(p, "respawn", this.t, (q) => this._applyMatchLevel(q));
          // S29B1（v3）：復活鎖——RETURN 期間不得參團/追擊，必須先走回戰線
          if (R.engagementFsm) {
            p.fsm = "RETURN"; p.reengageAt = this.t + R.respawnLock; p.chaseId = null;
            p.joinGo = false; p.objGo = false; p.contactSince = null; p.recallT = 0;
            p.decisionAt = -1; p.decisionAction = "RETURN"; p.decisionTargetId = null;
          }
        } else if (R.engagementFsm) p.fsm = "RESPAWN";
        continue;
      }
      p.atkCd -= dt;
      // S24：K/S 只在啟用戰術時存在；未啟用 ⇒ 下方全部走原始路徑（含原 rng 序列）
      const K = this.tacticOn ? this.director.knobs(p.side) : null;
      const S = this.tacticOn ? this._tac[p.side] : null;
      // S28：M＝該選手能力 mods（未啟用/該席位無資料 ⇒ null ⇒ 下方全部走原始路徑）
      const M = this._mod(p);
      // 撤退遲滯：<25% 進入撤退，回到 60% 才重返戰場（避免在門檻抖動→全隊永久卡撤退）
      // S24：撤退門檻改由 riskTolerance 派生（K.retreatAt ∈ 0.15–0.34；預設 0.25 不變）
      // S28：能力再疊加——走位/決策/專注 → 早撤；勇氣/抗壓/韌性 → 硬撐；韌性/反應 → 更快回場
      const retreatAt0 = K ? K.retreatAt : 0.25;
      let retreatAt = M ? clamp(retreatAt0 + M.retreatAdj, 0.10, 0.45) : retreatAt0;
      const returnAt = M ? clamp(0.60 + M.returnAdj, 0.45, 0.80) : 0.60;
      let returnAtEff = returnAt;
      if (R.engagementFsm) {
        // S29B1：情境化撤退——被包（敵多於友 +1）提早撤、近期連死提早撤、劣勢隊更保守。
        //   全部是「門檻平移」（同 S28 手法），不引入新 rng 抽樣、不碰傷害。
        if (R.explainableCombatDecisions) {
          // 鏡像同職業以固定 commitment 作撤退平手裁決：高 commitment 多承擔一點
          // 風險、低 commitment 早一步拉開。幅度上限約 5.7pp，且不依陣營或迭代順序。
          retreatAt = clamp(retreatAt - (p.decisionTemper ?? 0) * 0.22, 0.10, 0.45);
        }
        const foesN = alive.filter((q) => q.side !== p.side && dist(q.pos, p.pos) < 10).length;
        const alliesN = alive.filter((q) => q.side === p.side && q !== p && dist(q.pos, p.pos) < 10).length;
        retreatAt = Math.min(0.50, retreatAt + R.baseRetreatBonus);   // 基礎餘裕：撤退要撤得活
        if (foesN > alliesN + 1) retreatAt = Math.min(0.50, retreatAt + R.outnumberRetreatBonus);
        if (this._recentDeathsV3(p) >= 2) retreatAt = Math.min(0.55, retreatAt + R.repeatDeathRetreatBonus);
        if (this._teamBehindV3(p.side)) retreatAt = Math.min(0.55, retreatAt + 0.05);
        //  RECALL：已撤到泉水附近 ⇒ 補到 88% 才重新出門（回城/補給有始有終）
        //  ⚠ 實測否決過一個看似合理的變體：讓**退守也**補到 88% 才回場
        //  （理由是「退守應該是回家的替代品，恢復目標要一致」）。
        //  結果更糟：退守以 2.5%/秒 從 30% 補到 88% 要 23 秒站著不動，
        //  regress 結束率 13/15 → 12/15、regress2 6/8 → 5/8。已回退。
        if (p.retreating && dist(p.pos, FOUNTAIN[p.side]) < 12) returnAtEff = Math.max(returnAt, 0.88);
      }
      //  ── M1.7：撤退門檻再疊四項情境（全部是門檻平移，不用計時器、不強制位移）──
      //  舊行為實測：撤退**開始**時平均只剩 26.6% 血（中位 27.4%、p10 8.3%），
      //  而且 23.5% 的死亡是「死時根本沒在撤退」、死前 6 秒的最高血量平均 58.2%
      //  ⇒ 從近六成血被打到死，中間沒有任何拉開的決策。
      if (R.decisionV17) {
        //  ① 短期換血：最近 4 秒掉了多少血（爆發傷害比絕對血量更能預測死亡）
        const W = R.tradeWindowSec ?? 4;
        (p._hpWin ??= []).push({ t: this.t, hp: p.hp });
        while (p._hpWin.length && p._hpWin[0].t < this.t - W) p._hpWin.shift();
        const burst = Math.max(0, (p._hpWin[0]?.hp ?? p.hp) - p.hp) / p.maxHp;
        //  ② 塔區：站在敵塔射程內，塔傷會疊加，門檻提高
        const inTowerZone = Object.values(this.towers).some((t) =>
          t.hp > 0 && t.side !== p.side && dist(p.pos, t.pos) <= this.towerRange(t));
        //  ③ 逃生手段：閃現就緒 ⇒ 有本錢再撐一點
        const escapeReady = this.spellsOn && p.sp?.f && this.t >= p.sp.f.readyAt;
        //  ④ 支援：附近有還健康的隊友 ⇒ 可以再站一下
        const support = alive.some((q) => q.side === p.side && q !== p &&
          dist(q.pos, p.pos) < (R.supportRadius ?? 8) && q.hp > q.maxHp * 0.5);
        let reason = null;
        if (burst >= (R.burstRetreatAt ?? 0.22)) { retreatAt = Math.min(0.62, retreatAt + (R.burstRetreatBonus ?? 0.16)); reason = "短期換血吃虧"; }
        //  ⚠ 這裡曾經再加 `towerZoneRetreatBonus`（+0.12），已移除：塔區的風險
        //  已經由 `_towerZoneV17` 的退出規則負責（血量／連續吃塔／有沒有理由待著），
        //  再疊一次撤退門檻等於同一件事算兩遍——而撤退在 M1.7 又贏過站位層，
        //  結果是「一走進敵塔射程就往家裡跑」。實測移除後：20 seeds 收得掉
        //  19/20 → 20/20、最長 45.0 分 → 26.1 分、撤退鎖死 1 → 0。
        //  `inTowerZone` 保留下來只當**理由字串**，不再平移門檻。
        if (inTowerZone) reason ??= "在敵塔射程內";
        //  M4b.5：塔可以擊殺之後，撤退門檻要把「走出射程會吃的塔傷」算進去。
        //  只在**塔真的會打我**時才加（塔正鎖定我，或沒有己方小兵扛塔）——不是舊的
        //  「一進塔區就 +0.12」（那會一走進射程就往家裡跑，見上方註解）。
        //  實測（regress2 的 20 seeds）：不加時塔擊殺每場 18.2 次、幾乎全是「撤退中沒走出射程」。
        if (R.towerSafetyV1 && R.towerRetreatExposure && inTowerZone) {
          let ztw = null, zd = Infinity;
          for (const t of Object.values(this.towers)) {
            if (t.hp <= 0 || t.side === p.side) continue;
            const d = dist(p.pos, t.pos);
            if (d <= this.towerRange(t) && d < zd) { zd = d; ztw = t; }
          }
          const onMe = ztw.targetKind === "hero" && ztw.targetId === p.id;
          //  模式："onMe" 只在塔正鎖定我時加；"exposed" 另外涵蓋「沒有小兵扛塔」的所有人
          //  （多人圍攻時只有一人被鎖定，其餘人也提早回家 ⇒ 推進被拖慢）。
          const exposed = R.towerRetreatExposure === "exposed" &&
            !(this._towerMinionsInRange(ztw) > 0 && !((p.towerThreatUntil ?? 0) > this.t));
          if (onMe || exposed) {
            const ex = this._towerExposure(p, ztw, R.towerEscapeHoldSec ?? 0, true);
            const need = ex.dmg * (R.diveSafetyMargin ?? 1.25) / p.maxHp;
            if (p.hp < p.maxHp * (retreatAt + need)) reason = "撤離會吃太多塔傷";
            retreatAt = Math.min(0.62, retreatAt + need);
          }
        }
        const nFoe = alive.filter((q) => q.side !== p.side && dist(q.pos, p.pos) < 10).length;
        const nAlly = alive.filter((q) => q.side === p.side && q !== p && dist(q.pos, p.pos) < 10).length;
        if (nFoe > nAlly + 1) reason ??= "人數劣勢";
        if (support) { retreatAt = Math.max(0.10, retreatAt - (R.supportRetreatRelief ?? 0.05)); }
        if (escapeReady) { retreatAt = Math.max(0.10, retreatAt - (R.escapeRetreatRelief ?? 0.03)); }
        p.retreatReason = p.hp < p.maxHp * retreatAt ? (reason ?? "血量低於門檻") : null;
        p.dbgRetreatAt = Math.round(retreatAt * 1000) / 1000;
        p.dbgBurst = Math.round(burst * 1000) / 1000;
      }
      //  P0-3 ④b：撤退時機。決策／應變／地圖意識低 ⇒ 該撤的時候撤得太晚
      //  （門檻下修，最多 6 個百分點）。**決定性平移，不擲骰**；
      //  中性 ⇒ 0 ⇒ 逐位元回到現行行為。高能力不給提早撤退的獎勵——
      //  只修掉低能力的失誤，避免強隊被無限疊加優勢。
      const rLate = this._qual(p, "retreatLate");
      if (rLate > 0) retreatAt = Math.max(0.08, retreatAt - rLate);
      if (p.hp < p.maxHp * retreatAt) {
        if (this.playerStatsOn && !p.retreating) this.pexec[p.id].retreats++;   // 真實計數
        p.retreating = true;
        p.retreatEvalT = this.t + (R.retreatReevalPeriod ?? 0);   // 觸發後隔一個週期才重評
      } else if (p.hp >= p.maxHp * returnAtEff) { p.retreating = false; p.retreatDeep = false; }
      //  ⚠ Retreat Re-evaluate 的**取消判定不在這裡**——它必須在全員移動與傷害
      //     結算完的凍結位置上做，否則先迭代方讀到敵方舊位置、後迭代方讀到新位置，
      //     會累積成系統性的陣列順序優勢（實測破壞 ability_p02 5b 與 quality_p03
      //     兩支公平性驗證器）。見 `_retreatReevalV3()` 與 `_postCombatV3` 的說明。
      if (!p.retreating) p.retreatHolding = false;
      const localDecision = decisionPlans.get(p.id) ?? null;
      // 低血量／人數劣勢的局部評估可比固定 25% 門檻更早觸發撤退；
      // 一旦進入既有 retreating 流程，回城、受擊中斷與回血遲滯仍沿用原機制。
      if (localDecision?.action === "RETREAT") p.retreating = true;
      //  safeRoute v3：塔邊等待在上一 tick 判定撤退（_towerEdgeRedecideV23）⇒ 在既有撤退判定之後進入撤退；回場門檻記下來給下一次判定。
      if (this._edgeRedecideV23) {
        p._retAtV23 = returnAtEff;
        if (p._edgeRetreatV23 != null) {
          if (this.t - p._edgeRetreatV23 <= 1 && !p.retreating) { p.retreating = true; p.retreatEvalT = this.t + (R.retreatReevalPeriod ?? 0); }
          p._edgeRetreatV23 = null;
        }
      }
      let tgt, st, effLane = p.lane, stOv = null;
      const AT = ARB ? ARB.turn(p) : null;
      if (R.decisionV17) { p.intent = null; p.idleReason = null; p.dbgTower = null; }
      // S24：帶線分推 —— 指定分推路的選手在會戰熱點出現時仍留線推進（黏性決策，6 秒重評一次）
      let skipFight = false;
      if (K && hot && K.splitLane === p.lane && p.role !== "jungle" && p.role !== "sup") {
        // S28：分推承諾度 += splitAdj（應變/決策/勇氣/專注）
        if (this.t > S.splitEvalT) { S.splitEvalT = this.t + 6; S.splitGo = this.rng2() < (M ? clamp(K.splitPush + M.splitAdj, 0, 1) : K.splitPush); }
        if (S.splitGo) {
          skipFight = true; stOv = "帶線";
          if (this.t - S.splitTick > 8) { S.splitTick = this.t; this.exec[p.side].splitPushActions++; }
        }
      }
      // S24：開局野區入侵（configureMatch 時擲骰；打野＋跟進中路在前 50 秒壓入敵方野區）
      let tacTgt = null;
      //  v24 Sprint 1：只有評估後真的出發的打野走這條（隊友另外由 partnerStep 帶，不再固定是中路）。
      const invWho = this._tacExecV24 ? (p.role === "jungle" && !!p._invV2 && !p._invV2.done) : (p.role === "jungle" || (K?.invadeWithMid && p.role === "mid"));
      if (K && !p.retreating && this.t < (S.invadeUntil || 0) && invWho) {
        if (this._invasionV2) {
          //  v2：打野去打敵方野怪、中路到入口支援；有失敗條件。回傳 null ⇒ 這個英雄的入侵結束，回到一般行為（農自家野區、Gank）。
          //  v24：本隊物件窗打開 ⇒ 入侵讓位（objective_call）。
          //  v24 Sprint 1.1：中止條件另看看得見的敵人與隊友（adaptive.v1 只看物件窗）；等隊友（invadeLead）只在 adaptive.v1.1 生效。
          const g = this._tacExecV24 ? tacInvadeGuardV24(this, p, this.tacExec, alive) : null;
          let inv = g ? this._invadeEndV2(p, g) : this._invadeStepV2(p, S, alive);
          if (inv && this._tacExecV24) inv = tacInvadeLeadV24(this, this.tacExec, p, inv, alive);
          if (inv) { tacTgt = inv.tgt; stOv = inv.st; }
        } else {
          tacTgt = INVASION_POINT[p.side]; stOv = "入侵";
        }
      } else if (this._invasionV2 && K && p._invV2 && !p._invV2.done && (p.role === "jungle" || p.role === "mid")) {
        //  第一個條件不成立而入侵還沒結束：不是一般撤退接手了（retreat），就是入侵窗到了（window）。
        this._invadeEndV2(p, p.retreating ? "retreat" : "window");
        if (AT && p.retreating) AT.sup.push("invade");
      }
      //  v24 Sprint 1：入侵隊友與回防者（與入侵同一個優先序：撤退、以及本隊物件窗會讓它們結束）。
      let tacExecKind = null;
      if (this._tacExecV24 && K && !tacTgt && (p._tacPartnerV24 || p._defV24)) {
        const isDef = !p._tacPartnerV24;
        const r = isDef ? tacDefendStepV24(this, this.tacExec, p, alive) : tacPartnerStepV24(this, this.tacExec, p, alive);
        if (r) { tacTgt = r.tgt; stOv = r.st; tacExecKind = isDef ? "defend" : "invade"; }
      }
      // S24：打野 Gank 節奏機（依 tempo 週期、依權重挑路；到點後 9 秒壓該路前線）
      if (K && !tacTgt && p.role === "jungle" && !p.retreating) {
        //  v20 ④：Gank 改評分選路——沒有值得抓的路就不出發，gankRecheckSec 後再看（不抽 rng）。
        let gpick = null;
        if (R.gankScoreV20 && this.t >= S.gankNext && !hot) {
          gpick = this._gankPickV20(p, alive, K.gankWeights, K.gankFocusLane ? K : null);
          if (!gpick) S.gankNext = this.t + (R.gankRecheckSec ?? 4);
        }
        if (this.t >= S.gankNext && !hot) {
          const w = K.gankWeights, tot = w.top + w.mid + w.bot;
          if (gpick) S.gankLane = gpick.lane;
          else {
            const r = this.rng2() * tot;
            S.gankLane = r < w.top ? "top" : r < w.top + w.mid ? "mid" : "bot";
          }
          this._gankStartV20(p, S.gankLane, gpick, alive);
          // S28：Gank 節奏吃打野能力——視野/手速/決策 → 週期變短（更常抓）、停留窗變長
          S.gankUntil = this.t + 9 * (M ? M.gankWindowScale : 1);
          //  Tactical Identity：lanePlan.jungle＝farm ⇒ 抓人週期 ×1.35（原本 ×0.4 全路權重正規化後等於沒改）。
          const Ig = this._tidOf(p.side);
          S.gankNext = this.t + K.gankInterval * (M ? M.gankIntervalScale : 1) * (Ig ? Ig.gankIntervalK : 1) + this.rng2() * 12;
          this.exec[p.side][S.gankLane + "Ganks"]++;
        }
        if (this.t < S.gankUntil) { effLane = S.gankLane; stOv = "抓人"; }
      }
      // S24：輔助遊走（無會戰時依 roamRate 週期性走中路製造人數差）
      if (K && !tacTgt && p.role === "sup" && !p.retreating && !hot) {
        // S28：遊走率 += roamAdj（視野/溝通/手速/領導）——輔助的主要作用點
        //  ⚠ rng 消耗必須與舊版**逐次相同**：無論後面是否 decline，這兩次 rng2 都照抽。
        //     decline 只影響「要不要出發」，不影響隨機序列 ⇒ 差異可歸因於決策本身。
        //  v20 ②：兵線還在身邊 ⇒ 先清線，4 秒後再看（不抽 rng，清完才走正常遊走流程）。
        const waveHold = R.waveFirstV20 && this.t >= S.roamNext && this._waveBusyV20(p);
        if (waveHold && this.t >= (p._waveHeldT ?? 0)) { p._waveHeldT = this.t + 4; this.tacStatsV20[p.side].waveHeld++; }
        if (this.t >= S.roamNext && !waveHold) {
          S.roamNext = this.t + 40 + this.rng2() * 15;
          //  Tactical Identity：lanePlan.support＝roam／protect ⇒ 遊走率 ×1.5／×0.5（原本完全沒讀）。
          const Ir = this._tidOf(p.side);
          const go = this.rng2() < (M ? clamp(K.roamRate + M.roamAdj, 0, 1) : K.roamRate) * (Ir ? Ir.roamK : 1);
          if (go) {
            //  Combat Decision C：命中出發傾向之後，再決定「去哪裡／要不要去」。
            //  未注入能力層（M 為 null）⇒ 走原本的「無條件中路 8 秒」，逐位元不變。
            if (R.roamQualityV1) {
              const pick = this._roamPickV1(p, M ?? NEUTRAL_ROAM, alive);
              if (pick) {
                const ts = this.tacStatsV20[p.side];
                ts.roamStart++; if (!this._waveBusyV20(p)) ts.roamAfterClear++;
                S.roamLane = pick.lane;
                S.roamUntil = this.t + pick.dur;
                S.roamEvalT = this.t + (R.roamEvalPeriod ?? 6);
                this.exec[p.side].supportRoams++;
                this.roamObs[p.side].lanes[pick.lane]++;
              } else {
                this.roamObs[p.side].declined++;        // 純觀測：正確地不去
              }
            } else {
              S.roamLane = "mid"; S.roamUntil = this.t + 8;
              this.exec[p.side].supportRoams++;
            }
          }
        }
        //  途中重評：沿用參團黏性的同一個 6 秒節奏，不新增計時系統。
        //  戰況消失 ⇒ 取消（abort）；出現更好的候選 ⇒ 改道（retarget）。
        if (R.roamQualityV1 && this.t < S.roamUntil && this.t >= S.roamEvalT) {
          S.roamEvalT = this.t + (R.roamEvalPeriod ?? 6);
          const re = this._roamPickV1(p, M ?? NEUTRAL_ROAM, alive);
          if (!re) { S.roamUntil = 0; S.roamLane = null; this.roamObs[p.side].aborted++; }
          else if (re.lane !== S.roamLane) { S.roamLane = re.lane; this.roamObs[p.side].retargeted++; }
        }
        if (this.t < S.roamUntil) { effLane = S.roamLane ?? "mid"; stOv = "遊走"; }
      }
      // S29B1（v3）：追擊**維持**判定（取得已移到 _postCombatV3——在全員移動與
      //   傷害結算完的凍結位置上判定，否則先迭代方用敵方舊位置搶先取得追擊，
      //   實測會累積成 ~17pp 的系統性順序優勢）
      let chaseFoe = null;
      if (R.engagementFsm && !p.retreating && !tacTgt && !skipFight && this.t >= p.reengageAt) {
        chaseFoe = this._chaseAliveV3(p, alive);
      } else if (R.engagementFsm && p.chaseId) p.chaseId = null;
      const localTarget = localDecision?.targetId
        ? alive.find((q) => q.id === localDecision.targetId && !q.dead) ?? null
        : null;
      if (p.retreating) {
        //  原因：血量門檻（retreatReason）＞局部決策撤退＞其他（塔邊等待重新決策、或撤退遲滯延續）。
        if (AT) { AT.w = "retreat"; AT.reason = p.retreatReason != null ? "hp_low" : localDecision?.action === "RETREAT" ? "local_retreat" : this._edgeRedecideV23 ? "edge_retreat" : "hp_low"; }
        //  ── Retreat Hold（兩段式撤退）──────────────────────────────────
        //  舊行為只有一個撤退終點＝泉水 ⇒ 每次撤退都是整趟離場：
        //  補到 94% 血、再從離敵塔 172 單位的地方走回來，首次推塔要 47.5 秒，
        //  64.5% 到下次撤退前根本沒再推到塔。缺的是「退到安全位置就地恢復」。
        //  這裡補上：撐得住 ⇒ 退守自家前線塔（`frontTower` 與 DISENGAGE 同一個
        //  位置來源）；血量真的危險（retreatDeep）⇒ 照舊回泉水。
        //  ⚠ `st` 刻意仍是「撤退」：既有驗證器與 UI 會讀這個中文狀態字串
        //     （check_moba_milestone_j / check_moba_nav_chrome_h2close / diag_full），
        //     新增字串會連鎖破壞。差異放在 `p.intent`（自由文字診斷欄）。
        //  ⚠ 不擲骰、不改傷害、不改回血、不動任何 stat 權重。
        if (R.retreatHoldV1 && p.hp < p.maxHp * R.retreatHoldHp) p.retreatDeep = true;
        let holdPos = null;
        if (R.retreatHoldV1 && !p.retreatDeep) {
          const ownTw = this.frontTower(p.side === "blue" ? "red" : "blue", p.lane);
          //  ⚠ 安全檢查必須同時看「敵人離塔多遠」**與**「敵人離這名選手多遠」。
          //  第一版只檢查前者：選手可以站在離塔 10 的位置、敵人離他 6（離塔 16）
          //  ⇒ 通過檢查卻正在被打。實測 30 個 tick 發生這個狀況。
          const clear = (pos) => !alive.some((q) => q.side !== p.side && dist(q.pos, pos) < R.retreatHoldSafeDist);
          if (ownTw && clear(ownTw.pos) && clear(p.pos)) holdPos = ownTw.pos;
        }
        if (holdPos) {
          tgt = holdPos;
          st = "撤退";
          if (R.engagementFsm) p.fsm = "RETREAT";
          p.intent = "退守自家塔";
          //  恢復速率只在**真的退到塔邊**之後才套用——走回去的路上不回血，
          //  否則等同於「一按撤退就開始補血」，會把換血與追擊的意義吃掉。
          p.retreatHolding = dist(p.pos, holdPos) < R.retreatHoldSafeDist;
        } else {
          p.retreatHolding = false;
        tgt = FOUNTAIN[p.side];
        st = R.engagementFsm && dist(p.pos, FOUNTAIN[p.side]) < 10 ? "回城" : "撤退";
        if (R.engagementFsm) p.fsm = st === "回城" ? "RECALL" : "RETREAT";
        // ── S29B3：回城 channel——撤退中、安全且離泉水遠 ⇒ 原地引導 → 傳送。
        //    「走路回泉水回血」與「回城傳送回血」從此是兩件可分辨的事。
        if (R.recallChannel) {
          const fdist = dist(p.pos, FOUNTAIN[p.side]);
          const danger = alive.some((q) => q.side !== p.side && dist(q.pos, p.pos) < R.recallSafeDist);
          if (p.recallT > 0) {
            if (danger || p.hp + 1e-9 < p.recallHpLast) {
              // 受擊或敵人接近 ⇒ 中斷，恢復走路撤退（recallCd 內不重試）
              p.recallT = 0; p.recallCdAt = this.t + R.recallCd;
              this._recallEventV3(p, "cancel");
            } else {
              p.recallT -= dt;
              if (p.recallT <= 0) {
                const from = { x: p.pos.x, y: p.pos.y }, f = FOUNTAIN[p.side];
                this._navTeleport(p, f);     // H.2：回城落點投影到可走區
                p.contactSince = null;
                this._recallEventV3(p, "done", from);
                if (this.itemsOn) this.items.shopWindow(p, "recallArrive", this.t, (q) => this._applyMatchLevel(q));
                st = "回城"; p.fsm = "RECALL";
              } else {
                tgt = { x: p.pos.x, y: p.pos.y };   // 原地引導（不移動）
                st = "回城中"; p.fsm = "RECALL";
              }
            }
          } else if (fdist > R.recallMinDist && this.t >= p.recallCdAt && !this._heroMechanics?.airborne(p) &&   // a recall needs a hero who stands still
                     // 啟動遲滯：開始引導需要更大的淨空（1.4×），中斷判定維持 recallSafeDist
                     !alive.some((q) => q.side !== p.side && dist(q.pos, p.pos) < R.recallSafeDist * 1.4)) {
            p.recallT = R.recallChannelT;
            this._recallEventV3(p, "start");
            tgt = { x: p.pos.x, y: p.pos.y };
            st = "回城中"; p.fsm = "RECALL";
          }
          p.recallHpLast = p.hp;
        }
        }
      }
      else if (tacTgt) { tgt = tacTgt; st = stOv; if (R.engagementFsm) p.fsm = "ROAM"; if (AT) { AT.w = tacExecKind === "defend" ? "defend" : "invade"; AT.reason = tacExecKind === "defend" ? "defend_window" : "invade_window"; } }
      else if (chaseFoe) { tgt = { x: chaseFoe.pos.x, y: chaseFoe.pos.y }; st = "追擊"; p.fsm = "CHASE"; if (AT) { AT.w = "chase"; AT.reason = "chase_hold"; } }
      // S29B1（v3）：脫戰——團戰解散後短暫退到自家前線塔，不立即找下一場架
      else if (R.engagementFsm && p.fsm === "DISENGAGE" && this.t < p.fsmUntil) {
        const ownTw = this.frontTower(p.side === "blue" ? "red" : "blue", p.lane);
        tgt = ownTw ? ownTw.pos : BASE[p.side]; st = "脫戰";
        if (AT) { AT.w = "disengage"; AT.reason = "disengage"; }
      }
      // Milestone D-fix2：沒有兵線或人數不夠時不單人硬闖敵塔。這只改移動目標；
      // 塔傷、塔仇恨、碰撞與正式 tower single source 均不變。
      else if (localDecision?.action === "FALLBACK") {
        let threatTower = null, threatDist = Infinity;
        for (const tw of Object.values(this.towers)) {
          if (tw.side === p.side || tw.hp <= 0) continue;
          const dd = dist(p.pos, tw.pos);
          if (dd < threatDist) { threatDist = dd; threatTower = tw; }
        }
        if (threatTower && this._towerEdgeV23) tgt = this._towerEdgeAvoidV23(p, threatTower);
        else if (threatTower) {
          const safeDist = (R.towerSafetyV1 ? this.towerRange(threatTower) : (R.towerAggroRange ?? 8)) + 2.5;
          const ux = (p.pos.x - threatTower.pos.x) / (threatDist || 1);
          const uy = (p.pos.y - threatTower.pos.y) / (threatDist || 1);
          tgt = { x: threatTower.pos.x + ux * safeDist, y: threatTower.pos.y + uy * safeDist };
        } else tgt = BASE[p.side];
        st = "避塔"; p.fsm = "SETUP";
        if (AT) { AT.w = "tower_fallback"; AT.reason = "tower_fallback"; }
      }
      // S29B1（v3）：團隊目標窗（龍/巴龍）——窗開著才集結；打野/輔助必去、其他人吃 knob
      else if (R.engagementFsm && this.neutrals && !skipFight && this.fsm3[p.side].objGo &&
               this._objJoinV3(p, this.fsm3[p.side].objKey, K, M)) {
        tgt = R.objIdleFixV1 && this.heroSkillsOn ? this._objectiveStandSpot(p, this.fsm3[p.side].objKey) : this._pitOf(this.fsm3[p.side].objKey);
        st = "團戰!"; p.fsm = "OBJECTIVE";
        if (AT) { AT.w = "objective_window"; AT.reason = "objective_window"; }
      }
      // ── Milestone F：主動權窗 · 攻城 ──────────────────────────────────
      //  剛打贏一波、附近沒有可打的龍／巴龍 ⇒ 把人數優勢換成塔，而不是各自走回線上。
      //  殘血的人不跟進（交給既有回城邏輯），避免「贏了團戰卻送掉一波人」。
      else if (R.engagementFsm && !skipFight && this._initiativeSiegeV3(p)) {
        const tw = this.towers[this.fsm3[p.side].initTarget];
        tgt = tw.pos; st = "圍攻"; p.fsm = "OBJECTIVE";
        if (AT) { AT.w = "initiative_siege"; AT.reason = "initiative_siege"; }
      }
      //  v20 ③：回應了隊友的集火／殘血呼叫 ⇒ 前往目標（只追看得見的目標；目標死亡或呼叫過期即結束）。
      else if (R.teamCallV20 && !skipFight && this.t >= p.reengageAt && (() => {
        const c = this._callForV20(p, alive);
        if (!c || (c.type !== "focus" && c.type !== "lowhp")) return false;
        const tq = alive.find((q) => q.id === c.targetId);
        return !!tq && this._seenV20(p.side, tq, alive) && dist(p.pos, tq.pos) <= (R.callRange?.[c.type] ?? 25) + 6;
      })()) {
        const tq = alive.find((q) => q.id === p.callV20.targetId);
        tgt = { x: tq.pos.x, y: tq.pos.y }; st = "支援"; p.fsm = "SETUP";
        p.intent = p.callV20.type === "lowhp" ? "回應殘血呼叫" : "回應集火呼叫";
        if (AT) { AT.w = "team_call"; AT.reason = p.callV20.type === "lowhp" ? "call_lowhp" : "call_focus"; }
      }
      // S28：團戰/目標集結門檻 += joinAdj（勇氣/戰術/配合/溝通/反應＋隊伍領導平均）
      //   或 objAdj（龍/巴龍坑：視野/戰術/專注/溝通＋隊伍領導平均）。
      //   ⚠ 抽樣次數與來源流不變（K ⇒ rng2、無 K ⇒ rng）；只平移門檻。
      //   S29B1（v3）：參團改走 _joinV3（黏性決策 + 距離圈 + 人數 + 冷卻；
      //   打野/輔助從「無條件」改為「+jgSupJoinBonus 加成」——這是 15 分 44 殺的主根因之一）
      else if (!skipFight && hot && (R.engagementFsm
        ? this._joinV3(p, hot, K, M, alive)
        : (p.role === "jungle" || p.role === "sup" || (K ? this.rng2() < this._joinChance(K, hot, M) : this.rng() < this._joinChance(null, hot, M))))) {
        //  Combat Decision B：`_joinV3` 已做完投入決策（decline 不會走到這裡）。
        //    commit = 進場｜hold = 在 standoff 待命等隊友
        if (AT) { AT.w = "fight_join"; AT.reason = "fight_join"; }
        if (p._tfGate === "hold") {
          const dHot = dist(p.pos, hot);
          const standoff = R.syncStandoffR ?? 15;
          tgt = dHot > standoff ? hot : p.pos;   // 還沒到待命圈 ⇒ 繼續靠近；到了 ⇒ 原地
          st = "團戰!";
          if (R.engagementFsm) p.fsm = "SETUP";
          this.tfObs[p.side].held++;
        } else {
          //  進場當下的觀測（純讀取）：同側已在戰場半徑內的人數
          if (p.state !== "團戰!" || p.fsm === "SETUP") {
            const engageR = R.syncEngageR ?? 10;
            let ready = 0;
            for (const q of alive) {
              if (q.side === p.side && q !== p && dist(q.pos, hot) < engageR) ready++;
            }
            const O = this.tfObs[p.side];
            O.entries++; O.readyAtEngage += ready;
            if (ready < 1) O.soloEntry++;
            //  段落內的首位／末位進場時點 ⇒ arrivalSpread
            const ep = this._tfEp[p.side];
            if (!ep || this.t - ep.last > (R.fightHoldT ?? 8)) {
              if (ep && ep.n > 1) { O.spreadSum += ep.last - ep.first; O.spreadN++; }
              this._tfEp[p.side] = { first: this.t, last: this.t, n: 1 };
            } else { ep.last = this.t; ep.n++; }
          }
          tgt = hot; st = "團戰!";
          if (R.engagementFsm) p.fsm = dist(p.pos, hot) < 10 ? "ENGAGE" : "SETUP";
        }
      }
      // 1v1／小規模接觸不一定會形成 hot；依血量、人數、角色距離、CD 與目標價值
      // 選擇支援、接戰、拉扯或追擊，避免「擦身而過仍照原路走」。
      else if (!skipFight && localDecision?.fresh &&
               localDecision?.action === "SUPPORT" && localTarget) {
        tgt = { x: localTarget.pos.x, y: localTarget.pos.y };
        st = "支援"; p.fsm = "SETUP";
        if (AT) { AT.w = "local"; AT.reason = "local_engage"; }
      }
      else if (!skipFight && localTarget &&
               ((localDecision?.action === "ENGAGE" && dist(p.pos, localTarget.pos) <= 6.5) ||
                (localDecision?.action === "PURSUE" &&
                 dist(p.pos, localTarget.pos) <= R.decisionContact) ||
                (localDecision?.fresh && localDecision?.action === "KITE" &&
                 dist(p.pos, localTarget.pos) <= 6.5))) {
        //  Milestone H：**站位**＝席位基準距離 × 英雄定位倍率。
        //    坦克／戰士貼得更近、射手／法師站得更遠；倍率限幅 0.7–1.25，
        //    不改移速、不改攻擊距離判定、不改傷害。
        if (AT) { AT.w = "local"; AT.reason = "local_engage"; }
        const engageDistance = (p.role === "top" ? 2.6 : p.role === "jungle" ? 2.2 :
          p.role === "mid" ? 5.0 : p.role === "adc" ? 5.8 : 5.2)
          * (this._heroMod(p)?.engageDistK ?? 1);
        const desired = engageDistance;
        const dd = dist(p.pos, localTarget.pos) || 1;
        const ux = (p.pos.x - localTarget.pos.x) / dd;
        const uy = (p.pos.y - localTarget.pos.y) / dd;
        //  v20 Combat Intent：走位讀同一個 intent（_combatStep 的出手也讀它）。
        const iv = R.combatIntentV20 && localDecision.action !== "PURSUE" ? p.intentV20 : null;
        const er = this._engageRange(p);
        if (localDecision.action === "PURSUE") {
          tgt = { x: localTarget.pos.x, y: localTarget.pos.y };
          st = "追擊"; p.fsm = "CHASE";
        } else if (iv === "ALLIN") {
          const stick = Math.min(desired, er * 0.6);
          tgt = { x: localTarget.pos.x + ux * stick, y: localTarget.pos.y + uy * stick };
          st = "強開"; p.fsm = "ENGAGE";
        } else if (iv === "TRADE") {
          const out = this._tradeOutV20(p);
          const want = out ? er + 3 : Math.min(desired, er * 0.85);
          tgt = { x: localTarget.pos.x + ux * want, y: localTarget.pos.y + uy * want };
          st = "換血"; p.fsm = out ? "SETUP" : "ENGAGE";
        } else if (iv === "POKE") {
          const want = Math.max(desired, er - 0.4);
          tgt = { x: localTarget.pos.x + ux * want, y: localTarget.pos.y + uy * want };
          st = "消耗"; p.fsm = "SETUP";
        } else if (localDecision.action === "KITE" && dd < desired - 0.5) {
          tgt = { x: p.pos.x + ux * 3.5, y: p.pos.y + uy * 3.5 };
          st = "拉扯"; p.fsm = "SETUP";
        } else if (localDecision.action === "KITE" && dd <= desired + 1 &&
                   !(R.stableFormation && dd <= this._engageRange(p))) {
          // 保持職業射程並側移，不把「拉扯」實作成直接退出 8 單位戰鬥圈。
          // 同席位編號採相同旋向（b3/r3 一致）⇒ 不引入陣營特例。
          //  M1.6：這個分支每 tick 固定轉 0.18 rad（≈10.3°）⇒ 35 tick 就是**一整圈**，
          //  只要 KITE 持續就永遠繞。已進入自己的攻擊距離時不再側移：站定輸出火力，
          //  符合「進入攻擊距離後應穩定停下並攻擊」。拉扯本身（拉開距離）保留。
          const turn = Number(p.id.slice(1)) % 2 ? 1 : -1;
          const angle = 0.18 * turn, cos = this._cos(angle), sin = this._sin(angle);
          tgt = {
            x: localTarget.pos.x + (ux * cos - uy * sin) * dd,
            y: localTarget.pos.y + (ux * sin + uy * cos) * dd,
          };
          st = "拉扯"; p.fsm = "SETUP";
        } else {
          tgt = { x: localTarget.pos.x + ux * desired, y: localTarget.pos.y + uy * desired };
          st = localDecision.action === "ENGAGE" ? "接戰" : "拉扯";
          p.fsm = localDecision.action === "ENGAGE" ? "ENGAGE" : "SETUP";
        }
      }
      else {
        // S29B1（v3）：防守——自己這路（或主堡）有敵方英雄壓塔 ⇒ 回防
        if (R.engagementFsm) {
          let dtw = null, ddw = 55;
          for (const k2 in this.towers) {
            const tw2 = this.towers[k2];
            if (tw2.side !== p.side || tw2.hp <= 0) continue;
            if (tw2.lane !== effLane && tw2.lane !== "nexus" && tw2.lane !== "nexus_guard") continue;
            if (!alive.some((q) => q.side !== p.side && dist(q.pos, tw2.pos) < 8)) continue;
            const dd = dist(p.pos, tw2.pos);
            if (dd < ddw) { ddw = dd; dtw = tw2; }
          }
          if (dtw) { tgt = dtw.pos; st = "回防"; p.fsm = "LANE"; }
        }
        // S29B1（v3）：打野預設行為——無戰術時有節奏地 Gank（有 cooldown），
        //   其餘時間農自家野區營地（不再吃中路兵線——S29A 已知技術債）
        if (R.engagementFsm && !tgt && p.role === "jungle") {
          const T = this.fsm3[p.side];
          if (!K && this.t >= T.gankNext && !hot && R.gankScoreV20) {
            //  v20 ④：評分選路、不抽 rng；不值得抓 ⇒ 繼續刷野，gankRecheckSec 後再看。
            const g = this._gankPickV20(p, alive, { top: 1, mid: 1, bot: 1 });
            if (g) {
              T.gankLane = g.lane;
              T.gankUntil = this.t + R.defaultGankWindow;
              T.gankNext = this.t + R.defaultGankInterval;
              this._gankStartV20(p, g.lane, g, alive);
            } else T.gankNext = this.t + (R.gankRecheckSec ?? 4);
          } else if (!K && this.t >= T.gankNext && !hot) {
            const r3 = this.rng();
            T.gankLane = r3 < 1 / 3 ? "top" : r3 < 2 / 3 ? "mid" : "bot";
            T.gankUntil = this.t + R.defaultGankWindow;
            T.gankNext = this.t + R.defaultGankInterval + this.rng() * 12;   // 窗關即進冷卻
            this._gankStartV20(p, T.gankLane, null, alive);
          }
          if (!K && this.t < T.gankUntil) { effLane = T.gankLane; stOv = "抓人"; p.fsm = "ROAM"; }
          if (stOv !== "抓人") {
            const camp = this._nextCampV3(p);
            if (camp) { tgt = (R.jungleReachV1 && this.heroSkillsOn && this._campStandTarget(p, camp)) || camp.pos; st = "打野"; p.fsm = "FARM"; }
          }
        }
        if (!tgt) {
          const ftw = this.frontStructure(p.side, effLane, p.pos);
          if (!ftw) { tgt = BASE[p.side === "blue" ? "red" : "blue"]; st = "圍攻"; }
          else if (ftw.lane === "nexus_guard" || ftw.lane === "nexus") {
            tgt = ftw.pos;
            st = ftw.lane === "nexus_guard" ? "攻門牙塔" : "圍攻主堡";
          }
          else {
            // 壓向該路敵方前線塔（塔破 frontTower 前移 → 自然逐塔推進）
            // S24：推線深度偏移（lanePlan/aggression/towerPriority 派生，±0.09；未啟用 = 0）
            const laneAdvance = R.laneAdvanceWorldSpeed
              ? (this.t * R.laneAdvanceWorldSpeed) / laneLength(effLane)
              : this.t / 600;
            let base = p.side === "blue" ? 0.30 + laneAdvance : 0.70 - laneAdvance;
            //  Combat Quality v1：對線站位跟著**兵線**走，不再只跟時間走。
            //  v8 之前 base 是純時間函式 ⇒ 實測對線英雄 64% 的時間離最近敵兵 ≥ 30 單位、
            //  敵兵在交戰距離內只有約 5% ⇒「英雄不打兵」的第二層原因。
            //  下面的戰術（laneOffset）與能力（laneAdj）深淺偏移**照舊疊加**，角色／戰術差異保留。
            //  只在**對線期**（`laneWaveHoldUntil` 之前）跟兵線；之後回到原本逐步前壓的站位，
            //  中後期的集結、團戰與收尾節奏維持 v8（實測整場都跟兵線 ⇒ 擊殺 22.2 → 15.7、雙方超級兵在路中對消、收尾拖到 34.8 分）。
            //  戰術（laneOffset）與能力（laneAdj）的推線深度偏移。
            const depth = ((K ? K.laneOffset[effLane] || 0 : 0) + (M ? M.laneAdj : 0));
            let waveT = null;
            if (R.cqHeroFarmV1 && this.t < (R.laneWaveHoldUntil ?? Infinity)) {
              //  Combat Quality v1：跟兵線時，深淺偏移改成**跟兵線的站位深淺**（stance），
              //  不再直接加在 lane progress 上。
              //  ⚠ 為什麼：跟兵線的站位本來就在敵兵攻擊距離的邊緣（0.85 × 攻擊距離），
              //    再往後加 −0.065 的 lane progress（約 6.5 單位）就完全打不到兵 ⇒ 該方整場零收入。
              //    實測 m8「後期決戰」（三路 defensive）vs std 跨 60 seeds 由 38 勝變成 0 勝。
              //    改成 stance 之後，保守站在射程後緣、進攻站進敵兵堆前緣，兩者都還打得到兵。
              const stance = clamp(depth / (R.laneStanceDepthRef ?? 0.06), -1, 1);
              waveT = this._laneWaveHoldT(p, effLane, stance);
              //  Tactical AI Phase 1（v19）P0-1：站位點死區。小兵每死一隻，前緣就跳幾個單位 ⇒ 舊式每 tick
              //  直接跟著跳，英雄在自家塔前前後挪（實測塔旁「對線→對線」反轉為最大宗）。
              //  新式：與上一個站位點相差不到 laneAnchorDeadband（依風險傾向 ±）就沿用舊點；換路即重設。
              if (waveT != null && R.laneAnchorDeadbandV19) {
                const prev = p._laneAnchorV19;
                const band = Math.max(0.5, (R.laneAnchorDeadband ?? 3) + this._riskV19(p) * (R.laneAnchorRiskK ?? 0)) / laneLength(effLane);
                if (prev && prev.lane === effLane && Math.abs(prev.t - waveT) < band) waveT = prev.t;
                else p._laneAnchorV19 = { lane: effLane, t: waveT };
              }
              if (waveT != null) { base = waveT; p._waveAnchorT = this.t; }
            }
            if (waveT == null) base += (p.side === "blue" ? 1 : -1) * depth;
            //  Combat Quality v1：跟兵線回防時可以退到自家塔前（舊下限 0.3／0.7 會讓英雄到不了被推近的兵線）。
            const homeLim = R.cqHeroFarmV1 ? 0.08 : 0.3;
            const adv = p.side === "blue" ? clamp(Math.min(base, ftw.t + 0.02), homeLim, 0.98) : clamp(Math.max(base, ftw.t - 0.02), 0.02, 1 - homeLim);
            tgt = posOnLane(effLane, adv); st = stOv ?? (p.role === "jungle" ? "游走" : "對線");
          }
          if (R.engagementFsm) p.fsm = stOv ? "ROAM" : "LANE";
        }
      }
      // S29：移速校準——舊值 13/16 單位/模擬秒 ＝ 小兵的 7.3×（真實 MOBA ≈ 1.3×）
      //   ⇒「英雄移動看起來過快」。v2 = 2.5/3.0（約小兵 1.4×/1.7×）。
      //   S29B1（v3）：追擊視同交戰移速；撤退者有逃生移速加成（追擊者沒有）⇒
      //   「撤退＝死亡行軍」的結構性問題從機制面解掉，不是調傷害。
      //  Milestone M：職業站位（未啟用原型層 ⇒ 原樣回傳，逐位元不變）
      //  laneWaveAnchorV15（moba-sim.v15）：對線期「沒有交戰目標」的對線英雄留在兵線交戰點。
      //  根因（Mobile & Presentation Polish C 段 audit）：同一路的對手英雄幾乎一直在 chaseDistance+6 內 ⇒
      //  原型站位層把兵線站位點改寫成「相對敵方英雄的站位」⇒ 對線英雄前 10 分鐘只有 5–19% 的時間
      //  站在敵兵攻擊距離內（中位數離敵兵 43 單位），補刀 top 3／mid 7。
      //  只跳過**這一種**覆寫：一旦有交戰目標（被打、gank、團戰、撤退、戰術指令都會設 decisionTargetId
      //  或改變 fsm），站位層照舊接手 ⇒ 不會變成「永遠先打小兵」。打野、輔助不套用（不搶線）。
      //  ⚠ 與 v10–v13 同一個慣例：只在 hero skills 開啟時生效 ⇒ skill-off（含 Challenge）串流與 v14 逐位元相同。
      //  v24 仲裁紀錄：第一段到這裡結束。記下標籤與「前提也成立」的低優先任務（只讀決策當下已有的值）。
      if (AT) {
        AT.label = st; AT.tgt0 = tgt;
        if (R.engagementFsm && this.neutrals && this.fsm3[p.side].objGo) AT.sup.push("objective_window");
        if (hot) AT.sup.push("fight_join");
        const GS = this.tacticOn ? S : this.fsm3[p.side];
        if (p.role === "jungle" && GS && this.t < (GS.gankUntil ?? 0)) AT.sup.push("default:gank");
        if (p.role === "sup" && this.tacticOn && S && this.t < (S.roamUntil ?? 0)) AT.sup.push("default:roam");
      }
      const waveAnchor = R.laneWaveAnchorV15 && this.heroSkillsOn && p._waveAnchorT === this.t && p.fsm === "LANE"
        && !p.decisionTargetId && !p.retreating && p.role !== "jungle" && p.role !== "sup";
      if (waveAnchor) { if (R.stableFormation) { p._archFoe = null; p._hold = false; } }
      //  safeRoute v2（v23 塔邊決策）：決策層的避塔（FALLBACK）不交給站位層。站位層的「站定輸出」會把目標改寫成腳下
      //  ⇒ 避塔的人站在塔下挨打（v23 實測原地挨打 46 次中 34 次是這個）。同撤退／回城的豁免，並清掉站定狀態。
      else if (this._towerEdgeV23 && st === "避塔") { p._hold = false; p.dbgHold = false; }
      else tgt = this._archPosition(p, tgt, alive);
      if (AT && arbMovedV24(AT.tgt0, tgt)) AT.rw.push("rewrite:formation");
      //  ── Tactical AI Phase 1（v19）P0-1：再任務承諾 ─────────────────────────────
      //  M1.7 的發呆再任務（`_nextTaskV17`）只在「抵達」那一 tick 改寫目標；下一 tick 對線分支又把目標
      //  拉回兵線站位點 ⇒ 往前一步、往後一步（實測 v18 決策目標乒乓 3.95 次／英雄分鐘，七成是「推進」）。
      //  新式：派出的任務承諾到抵達、逾時（依風險傾向：積極的人承諾久一點）或情境改變為止；
      //  只覆蓋**最低優先**的對線／游走預設目標，而且在塔區檢查之前套用 ⇒ 塔區安全規則照樣把目標改到射程外。
      if (R.taskCommitV19 && p._taskV19) {
        const T = p._taskV19;
        const laneDefault = st === "對線" || st === "游走";
        const engaged = p.retreating || p.decisionTargetId ||
          this._foeMinionWithin(p, this._engageRange(p) + 1) ||
          alive.some((q) => q.side !== p.side && !q.dead && dist(p.pos, q.pos) <= this._engageRange(p));
        if (!laneDefault || engaged || T.lane !== effLane || this.t >= T.until || dist(p.pos, T.pos) <= 1.5) p._taskV19 = null;
        else { if (AT && arbMovedV24(tgt, T.pos)) AT.rw.push("rewrite:task_commit"); tgt = T.pos; st = T.st; p.fsm = T.fsm; p.intent = T.intent; }
      }
      //  v24 Sprint 1.3（adaptive.v1.3）終局護線：主堡暴露後連續 8 波沒有己方兵線抵達 ⇒ 本來要走去主堡的人改去護送兵線。
      //  狀態字串不變（仍是圍攻意圖 ⇒ 會全力清兵）；主堡的兵線硬閘門、塔區安全規則都照舊。
      let escortV24 = false;
      if (this._tacExecV24 && this.tacExec?.v13 && !p.retreating && (st === "圍攻主堡" || (st === "圍攻" && this._siegeTargetV19(p, st)?.lane === "nexus"))) {
        const egLane = tacEndgameLaneV24(this, this.tacExec, p.side);
        if (egLane) {
          tgt = posOnLane(egLane, this._laneWaveHoldT(p, egLane, 1) ?? (p.side === "blue" ? 0.4 : 0.6));
          escortV24 = true; p.intent = "護送兵線進基地";
        }
      }
      //  ── M1.7 ②：塔區退出。允許有計畫的越塔，禁止「站到殘血為止」──────────
      if (R.decisionV17 && !p.retreating) {
        //  這一路的前線建築＝我的推進目標；它若正好是把我罩住的那座塔，就是圍攻。
        //  Tactical AI Phase 1（v19）P0-3：正在執行攻城／收尾主動權窗（st「圍攻」）時，推進目標＝窗的目標塔，
        //  不是「自己這一路」的前線建築。舊式兩者對不上 ⇒ 圍攻門牙塔／別路塔一律被判「無兵線也無擊殺機會」擋在射程外
        //  （實測 seed 89：收尾窗開了 12 分鐘，藍方在門牙塔外「避塔」到 34 分）。守軍、撤離、連續吃塔等安全規則照舊。
        const zoneObjective = this._siegeTargetV19(p, st) ?? this.frontStructure(p.side, effLane, p.pos);
        let tz = this._towerZoneV17(p, alive, zoneObjective);
        //  M4b.5：移動目標落在「不准停留」的敵塔射程內 ⇒ 同樣改成退到射程外
        //  （站位層會把目標點推向塔下的敵人；只看目前位置會在射程邊緣來回擺動）。
        if (R.towerSafetyV1 && tgt && (!tz.inZone || tz.allow)) {
          const tzAt = this._towerZoneV17(p, alive, zoneObjective, tgt);
          if (tzAt.inZone && !tzAt.allow) tz = tzAt;
        }
        p.dbgTower = tz.inZone
          ? { allow: tz.allow, siege: !!tz.sieging, wave: !!tz.hasWave, hp: !!tz.hpOk, shots: p.towerHits ?? 0, kill: !!tz.kill }
          : null;
        if (tz.inZone && !tz.allow) {
          if (AT) AT.rw.push("rewrite:tower_zone");
          //  退到塔射程外緣＋餘裕的方向（沿「塔 → 我」的射線，不是瞬移、不是強制位移：
          //  只是把移動目標換掉，走路仍然由既有 nav 決定）
          const tw = tz.tower;
          const d = dist(p.pos, tw.pos) || 1;
          const safe = this.towerRange(tw) + (R.towerSafePad ?? 2.5);
          tgt = this._towerEdgeV23 ? this._towerEdgeAvoidV23(p, tw) : {
            x: clampMapX(tw.pos.x + (p.pos.x - tw.pos.x) / d * safe),
            y: clampMapY(tw.pos.y + (p.pos.y - tw.pos.y) / d * safe),
          };
          st = "避塔"; p.fsm = "DISENGAGE";
          p.intent = !tz.hpOk ? "血量不足以越塔" : !tz.shotsOk ? "連續吃塔過多"
            : tz.escapeOk === false ? "撤離會吃太多塔傷" : "無兵線也無擊殺機會";
        }
      }
      //  ── M1.7 ①：發呆再任務 ───────────────────────────────────────────────
      //  實測 37.0% 的存活 tick 是「幾乎沒動、沒有攻擊目標」，其中 **92.7%**
      //  的成因是「已抵達目標點就站著等」——決策層給的是一個**位置**，
      //  站到了就沒有下一個任務。連續發呆平均 19.4 秒、最長 125.5 秒。
      //  合法停留只有下面這幾種；其餘一律取得下一個有效任務。
      //  v24 Sprint 1 任務鎖定（仲裁步驟 B 的第一條）：入侵（打野與隊友）與回防進行中，發呆再任務不得改掉目標
      //  （步驟 A 量到入侵被發呆再任務覆寫 1,107 tick；入侵在入口等野怪出生是合法停留）。
      const lockedV24 = this._tacExecV24 && (st === "入侵" || (st === "回防" && !!p._defV24) || escortV24);
      if (R.decisionV17 && tgt && !p.retreating && !lockedV24) {
        //  「抵達」不能只看 0.9：打建築是**站在攻擊距離上**輸出（4–8 單位），
        //  用 0.9 判定的話，站在建築前面的人永遠不算抵達 ⇒ 永遠不會再任務。
        //  這正是把 M1.5 的兵線閘門變成死局的那一步：門牙塔／主堡沒有己方兵線
        //  時傷害為零，英雄卻站在那裡「攻門牙塔」到天荒地老——實測 seed 7：
        //  20 分後 state 最大宗就是 `攻門牙塔` 8582 tick，主堡整場滿血 7200、
        //  對局拖到 45 分未結束。站著打不會掉血的東西，就是發呆。
        const gateStalled = R.nexusWaveGate && (st === "攻門牙塔" || st === "圍攻主堡") &&
          !this._hasWaveAtStructure(p.side, this.frontStructure(p.side, effLane, p.pos));
        const arrived = dist(p.pos, tgt) <= 0.9 || (gateStalled && dist(p.pos, tgt) <= this._engageRange(p) + 1);
        const hasFoe = alive.some((q) => q.side !== p.side && !q.dead &&
          dist(p.pos, q.pos) <= this._engageRange(p));
        //  laneWaveAnchorV15：到達兵線交戰點時，攻擊距離內有敵兵＝正在吃線，不是「閒置」⇒ 不派下一個任務。
        //  （舊判定只看敵方英雄 ⇒ 英雄一到兵線、身邊沒有對手英雄就被 _nextTaskV17 派走。）
        const hasWaveWork = waveAnchor && this._foeMinionWithin(p, this._engageRange(p) + 1);
        if (arrived && !hasFoe && !hasWaveWork) {
          p.idleReason = this._idleReasonV17(p, st, effLane, alive);
          if (!p.idleReason) {
            const next = this._nextTaskV17(p, effLane, alive);
            if (next) {
              if (AT) AT.rw.push("rewrite:idle_retask");
              tgt = next.pos; st = next.st; p.fsm = next.fsm; p.intent = next.intent;
              //  v19：承諾這個任務（見上方「再任務承諾」）。
              if (R.taskCommitV19 && (next.st !== "推進" || R.taskCommitPush !== false || this._commitPushV24 === true)) p._taskV19 = { pos: { x: next.pos.x, y: next.pos.y }, st: next.st, fsm: next.fsm,
                intent: next.intent, lane: effLane,
                until: this.t + clamp((R.taskCommitSec ?? 4) + this._riskV19(p) * (R.taskCommitRiskK ?? -6),
                  R.taskCommitMin ?? 2, R.taskCommitMax ?? 6) };
            }
          }
        } else p.idleReason = null;
      }
      //  safeRoute v1（moba-sim.v23 候選）：移動前把目標換成不穿過敵塔射程的路點。層不存在 ⇒ 不呼叫（舊行為逐位元不變）。
      //  放在嘲諷之前：被嘲諷時的強制目標不受影響。
      //  safeRoute v2（v23 塔邊決策）：塔邊承諾放在**所有**任務改寫（決策、站位、再任務承諾、M1.7、發呆再任務）之後——
      //  放在 M1.7 區塊裡會被後面的發呆再任務蓋掉（停在出口＝「已抵達」⇒ 立刻派推進／打野回塔下）。
      if (this._towerEdgeV23 && p._edgeV23 && st !== "避塔" && !p.retreating && R.decisionV17) {
        const t0 = tgt; tgt = this._towerEdgeHoldV23(p, st, effLane, tgt, alive);
        if (AT && arbMovedV24(t0, tgt)) AT.rw.push("rewrite:edge_hold");
      }
      //  moba-sim.v27 效能：_perfV27（組裝器只在 simVersion ≥ v27 時設，不可列舉）⇒ 逐位元等價的快速實作；v20～v26 照舊呼叫 _safeWaypointV23。
      if (this._safeRouteV23) { const t0 = tgt; tgt = this._perfV27 ? this._safeWaypointV27(p, tgt) : this._safeWaypointV23(p, tgt); if (AT && arbMovedV24(t0, tgt)) AT.rw.push("rewrite:safe_route"); }
      { const t0 = tgt; tgt = this._heroTauntTarget(p, tgt); if (AT && arbMovedV24(t0, tgt)) AT.rw.push("rewrite:taunt"); }
      if (AT) ARB.close(AT, this.t);
      const d = dist(p.pos, tgt),
        spd = ((st === "團戰!" || st === "追擊" || st === "接戰" || st === "拉扯") ? R.fightSpeed : R.moveSpeed) *
          (R.engagementFsm && p.retreating ? R.retreatSpeedMult : 1) *
          (R.neutralObjectives && this.t < (p.redSlowUntil ?? 0) ? R.redBuffSlowK : 1) *
          (R.neutralObjectives && this.t < (p.blueBuffUntil ?? 0) ? R.blueBuffMoveK : 1) *
          //  Milestone J：幽魂的移速加成。未啟用技能層 ⇒ hasteUntil 恆為 0 ⇒ 係數恆為 1。
          (this.spellsOn && this.t < (p.hasteUntil ?? 0) ? R.ghostSpeedK : 1) *
          //  M2：裝備移速＋光環；裝備緩速與紅 Buff 緩速取較強者（E6）。未啟用 ⇒ 係數恆為 1。
          (this.itemsOn ? this.items.moveK(p, this.t, R.neutralObjectives && this.t < (p.redSlowUntil ?? 0), R.redBuffSlowK) : 1) *
          // Hero Skill V1：team/target haste is a bounded movement presentation of an authored buff.
          (this._heroSkillHasteFactor(p)) *
          (this.heroSkillsOn && this.t < (p.heroSkillSlowUntil ?? 0) ? p.heroSkillSlowFactor : 1) *
          (this.heroSkillsOn && (this.t < (p.heroSkillControlUntil ?? 0) || this.t < (p.heroSkillRootUntil ?? 0)) ? 0 : 1) * dt;
      //  ── H.2：真正的碰撞與導航 ────────────────────────────────────────────
      //  舊版是「直線位移 + 對 28 個手寫圓做推開」，那和畫面上的牆體無關 ⇒ 會穿牆。
      //  現在：目標點先推回通道中心 → 子步進前進（沿牆切線滑動）→ 需要時尋路。
      //  ⚠ 只在 `navCollision`（v3）啟用。v1/v2 保留舊路徑：它們是 runtime29 用來
      //  重現「修改前病灶」的歷史基準，一旦也吃到碰撞就不再可比（實測 §12/§23/§29 會紅）。
      if (movementPlans) {
        if (d > 0.6) movementPlans.push({ p, tgt: { x: tgt.x, y: tgt.y }, spd, nav: R.navCollision });
      } else if (R.navCollision) {
        if (d > 0.6) this._navMove(p, tgt, spd);
      } else {
        if (d > 0.6) { p.pos.x += ((tgt.x - p.pos.x) / d) * Math.min(spd, d); p.pos.y += ((tgt.y - p.pos.y) / d) * Math.min(spd, d); }
        for (const o of WALLS) { const dd = dist(p.pos, o); if (dd < o.r + 1.4) { p.pos.x += ((p.pos.x - o.x) / (dd || 1)) * (o.r + 1.4 - dd); p.pos.y += ((p.pos.y - o.y) / (dd || 1)) * (o.r + 1.4 - dd); } }
        p.pos.x = clampMapX(p.pos.x); p.pos.y = clampMapY(p.pos.y);
      }
      // S28：個人行為計數（真實觀測，非編造）——進入團戰的次數、貼在存活目標坑的 tick 數。
      //   紅方（無能力資料）同樣計數 ⇒ 天然對照組：藍方隨天賦變、紅方不變。
      if (this.playerStatsOn) {
        if (st === "團戰!" && p.state !== "團戰!") this.pexec[p.id].fights++;
        if (this.dragon.alive && dist(p.pos, this._pitOf("dragon")) < 9) this.pexec[p.id].objTicks++;
        if (this.baron.alive && dist(p.pos, this._pitOf("baron")) < 9) this.pexec[p.id].objTicks++;
      }
      p.state = st;
      //  M1.7：可觀測診斷。`state` 是既有的中文顯示字串（不動它），
      //  `actionState` 是穩定的機器可讀值，`intent` 說明「為什麼是這個任務」。
      if (R.decisionV17) {
        p.actionState = p.retreating ? "RETREAT"
          : st === "避塔" ? "DISENGAGE_TOWER"
            : st === "回城" || st === "回城中" ? "RECALL"
              : p.idleReason ? "IDLE"
                : (p.fsm ?? "LANE");
        p.intent ??= st;
      }
      effLanes.set(p, effLane);
      // v1：交戰緊接著移動、在同一迴圈內處理（＝舊行為，含「用敵方舊位置判定接戰」）。
      if (!R.twoPhaseTick) this._combatStep(p, effLane, alive, dt, lateFactor, pendingHits);
    }

    // P0-A：所有 intent 都已在同一份 tick-start geometry 上決定，現在才套用位移。
    if (movementPlans) {
      const goals = this._heroMechanics?.moveGoals(movementPlans.map(({ p }) => p));   // hero mechanics decide here too, before anyone moves
      for (const { p, tgt, spd, nav } of movementPlans) {
        if (nav) this._navMove(p, tgt, spd, goals?.get(p));
        else {
          const d = dist(p.pos, tgt);
          if (d > 0.6) { p.pos.x += ((tgt.x - p.pos.x) / d) * Math.min(spd, d); p.pos.y += ((tgt.y - p.pos.y) / d) * Math.min(spd, d); }
          for (const o of WALLS) { const dd = dist(p.pos, o); if (dd < o.r + 1.4) { p.pos.x += ((p.pos.x - o.x) / (dd || 1)) * (o.r + 1.4 - dd); p.pos.y += ((p.pos.y - o.y) / (dd || 1)) * (o.r + 1.4 - dd); } }
          p.pos.x = clampMapX(p.pos.x); p.pos.y = clampMapY(p.pos.y);
        }
      }
    }

    // S29（順序偏差修正 ②）：兩相 tick —— 先讓**全員**移動完，再讓全員交戰。
    //   舊碼把移動與交戰混在同一迴圈：藍方先移動，且用紅方的**舊位置**判定接戰；
    //   紅方則用藍方的**新位置**。這與 ①（先手扣血）、③（熱點取陣列第一人）疊加後，
    //   造成「先被迭代的一方 100% 獲勝」——實測反轉 players 陣列即可讓勝負完全翻轉。
    //   兩相之後，交戰判定看到的是所有人的最終位置 ⇒ 與迭代順序無關。
    if (R.twoPhaseTick) {
      for (const p of this.players) {
        if (p.dead) continue;
        this._combatStep(p, effLanes.get(p) ?? p.lane, alive, dt, lateFactor, pendingHits);
      }
    }

    // S29（順序偏差修正 ①）：同時結算 —— 本 tick 所有傷害一起套用，再判定死亡。
    //   ⇒ 兩名英雄可在同一 tick 互相擊殺（真實換命），沒有任何一方享有「先手」。
    this._heroMechanics?.flushUnitHits?.();
    if (R.simultaneousCombat && pendingHits.length) {
      if (this.itemsOn) {
        //  M2：先套用全部傷害（法傷護盾 → 護盾 → 血量），再依席位順序結算吸血／重傷／緩速／低血護盾，最後才判死亡。
        for (const [source, foe, amt, hit, empoweredBy] of pendingHits) {
          if (!hit) this._damageHero(foe, amt);
          else if (this._heroMechanics) this._applyItemHit(source, foe, hit, empoweredBy ? { skillId: empoweredBy } : null, amt);
          else this.items.applyDamage(foe, hit, this.t);
        }
        this.items.afterDamage(pendingHits, this.players, this.t, (q) => this._igniteCut(q));
        this._heroMechanics?.afterDamage(pendingHits);
      } else {
        for (const [, foe, amt] of pendingHits) this._damageHero(foe, amt);
      }
      for (const [atk, foe] of pendingHits) {
        if (foe.hp <= 0 && !foe.dead) this._resolveKill(atk, foe);
      }
    }
    //  Milestone J：點燃的持續傷害在同時結算之後、後置階段之前扣。
    //    放這裡才會與普攻共用同一個「本 tick 的死亡判定」語意。
    this._igniteTickV2(dt);

    // S29B1（v3）：後置階段——追擊取得與閃現在**全員移動+傷害結算完**的凍結位置上
    //   判定並「先收集、後套用」⇒ 與迭代順序無關（否則先迭代方用敵方舊位置搶先
    //   取得追擊/閃現，lateAccel 提高致命度後實測放大成 ~17pp 的系統性順序優勢）。
    if (R.engagementFsm) this._postCombatV3(alive, hot);
    //  Milestone J：其餘六個召喚師技能同樣在凍結位置上判定（先收集後套用）。
    this._summonerSpellsV2(alive, dt);
    this._heroSkillStep();
    this._heroPassiveStep(dt);

    // S24：會戰/目標戰觀測（真實狀態計數；only when tacticOn）
    if (this.tacticOn) {
      for (const side of ["blue", "red"]) {
        const S3 = this._tac[side];
        const fighters = this.players.filter((q) => q.side === side && !q.dead && q.state === "團戰!").length;
        if (fighters >= 3 && !S3.inFight) { S3.inFight = true; this.exec[side].groupedFights++; }
        else if (fighters < 2) S3.inFight = false;
        for (const [obj, key] of [[this.dragon, "dragon"], [this.baron, "baron"]]) {
          if (obj.alive) {
            if (!S3[key + "Seen"] && this.players.some((q) => q.side === side && !q.dead && dist(q.pos, this._pitOf(key)) < 9)) {
              S3[key + "Seen"] = true; this.exec[side][key + "Contests"]++;
            }
          } else S3[key + "Seen"] = false;
        }
      }
    }

    for (const k in this.towers) {
      const tw = this.towers[k];
      if (tw.hp <= 0 && !tw._dead) {
        tw._dead = true;
        const atk = tw.side === "blue" ? "red" : "blue";
        this._dmgGold(atk, tw.lane === "nexus" ? 0 : 250);
        if (this.itemsOn && tw.lane !== "nexus") this.items.earnTower(atk, tw.pos, this.players);
        // S29：拆塔 XP（拆塔方在場英雄；主堡不給，因為那就結束了）
        if (R.matchXp && tw.lane !== "nexus") {
          for (const q of this.players) {
            if (q.side === atk && !q.dead && dist(q.pos, tw.pos) < XP.TOWER_RADIUS) this._addXp(q, XP.TOWER);
          }
        }
      }
    }

    if (R.neutralObjectives) {
      // S29B1（v3）：正式中立目標（真實 HP / participants / killerTeam / Smite）
      this._updateNeutralsV3(alive, dt);
    } else {
      const upd = (o, key, gold) => {
        if (!o.alive) { o.respawn -= dt; if (o.respawn <= 0) { o.alive = true; o.hp = 100; } return; }
        const pit = PITS[key]; const b = alive.filter((p) => p.side === "blue" && dist(p.pos, pit) < 9).length;
        const r = alive.filter((p) => p.side === "red" && dist(p.pos, pit) < 9).length;
        o.contested = b > 0 && r > 0;
        // S29：目標擊殺 → 全隊存活者分 XP（輔助/打野不因低擊殺卡等級）
        if (b > r) { o.hp -= 28 * dt; if (o.hp <= 0) { o.alive = false; o.respawn = 150; this._dmgGold("blue", gold); if (this.itemsOn) this.items.earnObjective("blue", key, this.players); if (R.matchXp) this._awardObjectiveXp("blue", key); } }
        else if (r > b) { o.hp -= 28 * dt; if (o.hp <= 0) { o.alive = false; o.respawn = 150; this._dmgGold("red", gold); if (this.itemsOn) this.items.earnObjective("red", key, this.players); if (R.matchXp) this._awardObjectiveXp("red", key); } }
      };
      if (this.t > 90) upd(this.dragon, "dragon", 200);
      if (this.t > 300) upd(this.baron, "baron", 400);
    }

    this.bGold += 14 * dt; this.rGold += 14 * dt;
    if (this.itemsOn) { this.items.earnPassive(this.players, this.t, dt); this._itemsSyncGold(); }   // M2：隊伍金錢 = Σ 個人帳本
    this.fx = this.fx.filter((f) => (f.exp -= dt) > 0);
    //  M1.5：脫戰計時器的**唯一**寫入點（見 tick 開頭的血量快照）。
    if (_hpAtTickStart) {
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.dead) { p.lastDamagedAt = undefined; p.regenMode = "dead"; continue; }
        if (p.hp < _hpAtTickStart[i] - 1e-9) p.lastDamagedAt = this.t;
      }
    }

    //  CombatState.v1：生命期追蹤放在 tick 的最末端（v16 起），同一 tick 內稍晚才發生的狀態
    //  （中立物件擊殺 ⇒ 巴龍／龍層、戰鬥結算 ⇒ 控制）在同一個 tick 就被記錄，不再晚一個 tick。只讀，不影響模擬。
    this._combatStateStep();
    this._heroMechanics?.decide();
    this._heroMechanics?.flushEffects();

    if (this.towers.blue_nexus.hp <= 0) { this.over = true; this.winner = "red"; }
    if (this.towers.red_nexus.hp <= 0 && !this._blueNexusFellFirstV36(_nexusAtTickStart)) { this.over = true; this.winner = "blue"; }
  }
  /**
   * moba-sim.v36 nexusTie "v1"（TD-121）：雙方主堡同一個 tick 倒下 ⇒ 比「這個 tick 的傷害打到第幾成時倒下」（開始血量 ÷ 這個 tick 掉的血），小的先倒、先倒的輸。
   * 完全相同 ⇒ 看種子的第二個位元（正式比賽的種子一律是奇數，用奇偶會永遠同一邊）。只在紅方主堡倒下時問：true ⇒ 維持上一行的紅勝，勝方仍然只在那兩行寫。不新增平手：賽果契約只有藍勝或紅勝（matchResult.js）。
   */
  _blueNexusFellFirstV36(start) {
    if (!start || this.towers.blue_nexus.hp > 0) return false;   // 其他規則集，或藍方主堡還在
    const at = (side) => start[side] / (start[side] - this.towers[`${side}_nexus`].hp), blue = at("blue"), red = at("red");
    return blue === red ? !(this.seed & 2) : blue < red;
  }
  _dmgGold(side, g) { if (side === "blue") this.bGold += g; else this.rGold += g; }

  snapshot() {
    if (this._simKernel?.det && currentSimKernel() !== this._simKernel) return withSimKernel(this._simKernel, () => this.snapshot(...arguments));   // C2 det.v2
    const gd = this.bGold - this.rGold;
    const tw = (s) => Object.values(this.towers).filter((t) => t.side === s && t.lane !== "nexus" && t.hp <= 0).length;
    const winProb = clamp(0.5 + gd / 14000 + (tw("red") - tw("blue")) * 0.05, 0.05, 0.95);
    const R = this.rules;
    // S29B1：F/D 召喚師技能欄（v3 才出現；HUD 的唯一資料來源）
    //  Milestone J：兩格都改成「這一格實際裝了什麼」。舊碼寫死「第一格 flash、
    //    第二格只認 smite」，其餘一律 reserved ⇒ 賽前配置的技能在 HUD 上永遠是空的。
    //    未呼叫 configureSpells ⇒ 欄位內容與舊碼相同 ⇒ 輸出逐鍵不變。
    const slotOf = (slot) => (slot?.id
      ? {
        id: slot.id, ready: this.t >= slot.readyAt,
        cd: Math.max(0, Math.round((slot.readyAt - this.t) * 10) / 10),
        cdMax: this._spellCd(slot.id), reason: slot.lastReason, uses: slot.uses,
      }
      : { id: null, status: "reserved" });
    const spOf = (p) => [slotOf(p.sp.f), slotOf(p.sp.d)];
    const xpNextOf = (p) => {
      const next = xpToNext(p.mlv);
      return Number.isFinite(next) ? next : 0; // Lv18 已滿等，snapshot 不輸出 Infinity。
    };
    return {
      ts: this.t,
      //  v16 Objective Layout：開局經 configureObjectiveLayout 設定過才輸出（正式流程一定有）；
      //  bare／legacy 串流逐位元不變，缺欄位依契約＝STANDARD。
      ...(this._layoutConfigured ? { objectiveLayout: this.objectiveLayout } : {}),
      // S29：mlv/mxp = **本場**英雄等級（1–18，終局丟棄）；lv = 英雄熟練等級（跨場，
      //   來自 Hero Progress loadout）。兩者並存且不同名 ⇒ 消費端不可能混用。
      //  mhp＝絕對最大血量（只給呈現：血條刻度／坦克感）。hp 仍是 0–1 比例；只在 heroSkillsOn 時輸出，
      //   bare／legacy 串流逐位元不變。
      players: this.players.map((p) => ({ id: p.id, side: p.side, role: p.role, pos: { ...p.pos }, hp: clamp(p.hp / p.maxHp, 0, 1), dead: p.dead, respawn: p.respawn, state: p.state, ...(R.explainableCombatDecisions ? {
        decision: {
          action: p.decisionAction, targetId: p.decisionTargetId,
          score: p.decisionScore, reasons: [...p.decisionReasons],
        },
      } : {}), k: p.k, d: p.d, a: p.a, gold: Math.round(p.gold), dmg: Math.round(p.dmg), heal: Math.round(p.heal), twrDmg: Math.round(p.twrDmg), lv: p.lv, mlv: p.mlv, mxp: Math.round(p.mxp), mxpNext: xpNextOf(p), ...(this.heroSkillsOn ? { mhp: Math.round(p.maxHp) } : {}), ...(R.summonerSpells ? { sp: spOf(p) } : {}), ...(R.recallChannel ? { rc: p.recallT > 0 ? Math.round(p.recallT * 10) / 10 : 0 } : {}), ...(R.neutralObjectives ? {
        buffs: [
          ...(this.t < (p.redBuffUntil ?? 0) ? [{ id: "red", remaining: Math.round((p.redBuffUntil - this.t) * 10) / 10 }] : []),
          ...(this.t < (p.blueBuffUntil ?? 0) ? [{ id: "blue", remaining: Math.round((p.blueBuffUntil - this.t) * 10) / 10 }] : []),
          ...(this.fsm3 && this.t < (this.fsm3[p.side].baronBuffUntil ?? 0) ? [{ id: "baron", remaining: Math.round((this.fsm3[p.side].baronBuffUntil - this.t) * 10) / 10 }] : []),
          ...(this._dragonStacksV3(p.side) > 0 ? [{
            id: "dragon", stacks: this._dragonStacksV3(p.side), remaining: null,
          }] : []),
        ],
        statusEffects: this._statusEffectsOf(p),
      } : {}), ...(this.heroSkillsOn && this.heroSkills[p.id] ? {
        heroSkills: Object.fromEntries(Object.entries(this.heroSkills[p.id]).map(([slot, rule]) => [slot, {
          //  v19：未解鎖 ⇒ ready=false、locked=true（HUD 顯示「未解鎖」與解鎖等級 nextAt）。
          ready: this.t >= (p.heroSkillReadyAt[slot] ?? 0) && !(this.heroSkillLevelSystem && (p.heroSkillLevels?.[slot] ?? 1) < 1),
          ...(this.heroSkillLevelSystem && (p.heroSkillLevels?.[slot] ?? 1) < 1 ? { locked: true } : {}),
          cd: Math.max(0, Math.round(((p.heroSkillReadyAt[slot] ?? 0) - this.t) * 10) / 10),
          cdMax: shownCooldown(rule, this._skillLagV38?.[p.id]),   // moba-sim.v38：含這一席的技能銜接延遲
          rule,
          ...(this.heroSkillLevelSystem ? { level: {
            current: p.heroSkillLevels[slot], cap: SKILL_LEVEL_CAPS[slot],
            next: p.heroSkillLevels[slot] < SKILL_LEVEL_CAPS[slot] ? p.heroSkillLevels[slot] + 1 : null,
            nextAt: nextSkillUnlock(p.mlv, this.heroSkillBaseRules[p.id],
              this.heroSkillLevelPreferences[p.id], slot),
            nextRule: p.heroSkillLevels[slot] < SKILL_LEVEL_CAPS[slot]
              ? applySkillLevelToRule(this.heroSkillBaseRules[p.id][slot], p.heroSkillLevels[slot] + 1) : null,
          } } : {}),
        }])),
        ...(this._skillLagV38 ? { skillLag: this._skillLagV38[p.id] } : {}),
        ...(this.heroSkillLevelSystem ? { heroSkillLevelHistory: p.heroSkillLevelHistory.map((event) => ({ ...event })) } : {}),
        ...(this.heroBattleTalents?.[p.id] ? { heroBattleTalent: { ...this.heroBattleTalents[p.id] } } : {}),
        //  Hero Power Curve v1：強勢期（peak）、目前階段（phase 0/1/2）與目前戰力倍率 k。
        ...(this.powerCurveOn && this.powerCurve[p.id] ? { powerCurve: {
          peak: this.powerCurve[p.id].peak, phase: phaseIndexOf(p.mlv),
          k: Math.round(this._powerCurveK(p, 'power') * 1000) / 1000,
        } } : {}),
        //  Hero Passive P Runtime v2：開啟且此英雄有戰鬥被動時才出現（資訊類被動不進引擎 ⇒ 不出現）。
        //  trigger＝null 表示只有常駐修正（always）；stacks／armed 是即時層數與上膛次數。
        ...(this.heroPassivesOn && p.passive ? { heroPassive: {
          trigger: this.heroPassives[p.id].trigger?.kind ?? 'always', icd: this.heroPassives[p.id].icd,
          ready: this.t >= p.passive.nextAt, cd: Math.max(0, Math.round((p.passive.nextAt - this.t) * 10) / 10),
          procs: p.passive.procs, lastProcAt: p.passive.lastProcAt,
          tier: this.heroPassives[p.id].tier, stacks: p.passive.stacks, armed: p.passive.armed, boosted: p.passive.boosted,
        } } : {}),
      } : {}) })),
      towers: Object.fromEntries(Object.entries(this.towers).map(([k, t]) => [k, { side: t.side, lane: t.lane, tier: t.tier, pos: t.pos, hp: clamp(t.hp / (t.maxHp ?? (t.lane === "nexus" ? NEXUS_HP : TOWER_HP)), 0, 1) }])),
      lanes: { top: this._snapLane("top"), mid: this._snapLane("mid"), bot: this._snapLane("bot") },
      //  M1.6：戰鬥 Debug。未呼叫 enableCombatDebug() ⇒ 這個 key 完全不存在。
      ...(this.debugOn ? { debug: this._snapDebug() } : {}),
      dragon: { ...this.dragon }, baron: { ...this.baron },
      fx: this.fx.map((f) => ({ ...f })), feed: this.feed.slice(),
      ...(this.heroSkillsOn ? { combatStates: this._snapCombatStates(), objectiveLog: this.objectiveLog.slice(-10).map((e) => ({ ...e })) } : {}),
      bK: this.bK, rK: this.rK, bGold: this.bGold, rGold: this.rGold, winProb, over: this.over, winner: this.winner,
      // S24：戰術中繼資料與執行統計（只在啟用戰術時出現 → 舊快照形狀不變）
      ...(this.tacticOn ? {
        tacticMeta: this.tacticMeta ? { ...this.tacticMeta } : null,
        tacticExec: { blue: { ...this.exec.blue }, red: { ...this.exec.red } },
      } : {}),
      // S28：能力層中繼資料與個人行為統計（同樣只在啟用時出現 → 舊快照形狀不變；
      //   BattleResult.v2 逐欄挑選、不 spread snapshot ⇒ 契約不受影響）
      ...(this.playerStatsOn ? {
        playerStatsMeta: this.playerStatsMeta ? { ...this.playerStatsMeta } : null,
        //  Milestone P1：把 P0-3 的執行品質計數併進**既有的** playerStatsExec，
        //  不另開第二條管道。純儀器化輸出——只是把已經發生的事讀出來，
        //  沒有任何一個數字回頭影響引擎（P0-3 的演算完全沒被改動）。
        //
        //  ⚠ **只在終局那一格帶**。賽後面板讀的是最後一格快照，中途那 600+ 格
        //  帶了也沒有人看，白白讓每個 runtime snapshot 多 7 欄位 × 10 人。
        //  這純粹是省記憶體，**不是為了修任何驗證**——已用 A/B 實測確認：
        //  拿掉這個閘門，`check_moba_experience26` 一樣 35/35，重播容量也一樣
        //  （1792KB/場）。Replay 根本不收 playerStatsExec（`snapshotToFrame` 沒有這欄）。
        //  仍然只在 playerStatsOn 時出現 ⇒ 未注入能力的舊快照形狀不變。
        playerStatsExec: Object.fromEntries(Object.entries(this.pexec).map(([id, e]) => {
          if (!this.over) return [id, { ...e }];
          const p = this.players.find((q) => q.id === id);
          return [id, {
            ...e,
            csAttempt: p?.csAttempt ?? 0, csHit: p?.csHit ?? 0,
            atkTicks: p?.atkTicks ?? 0, atkWasted: p?.atkWasted ?? 0,
            castTry: p?.castTry ?? 0, castOk: p?.castOk ?? 0,
            focusSwap: p?.focusSwap ?? 0,
          }];
        })),
      } : {}),
      // Milestone H：英雄定位層中繼資料（同樣只在啟用時出現 ⇒ 舊快照形狀不變）
      ...(this.heroesOn ? { heroMeta: this.heroMeta ? { ...this.heroMeta } : null } : {}),
      // S29B1（v3 才出現 → 舊快照形狀不變）：中立目標 / 召喚師技能事件
      ...(R.neutralObjectives ? {
        teamBuffs: Object.fromEntries(["blue", "red"].map((side) => [side, {
          dragonStacks: this._dragonStacksV3(side),
          dragonPowerK: this._dragonPowerK(side),
          dragonGuardK: this._dragonGuardK(side),
          baronRemaining: this.fsm3
            ? Math.max(0, Math.round(((this.fsm3[side].baronBuffUntil ?? 0) - this.t) * 10) / 10)
            : 0,
          //  Objective Stakes v1（呈現用；只在規則開啟時輸出，v15 snapshot 形狀不變）
          ...(this._objStakesOn() ? this._objectiveTeamView(side) : {}),
        }])),
        objectives: this.neutrals.list.map((o) => ({
          id: o.id, type: o.type, side: o.side, presentationKey: o.presentationKey, pos: { ...o.pos },
          ...(o.homePos ? {
            homePos: { ...o.homePos }, state: o.state, targetId: o.targetId,
            hitAt: Number.isFinite(o.hitAt) ? o.hitAt : null,
            attackAt: Number.isFinite(o.attackAt) ? o.attackAt : null,
          } : {}),
          alive: o.alive, hp: o.alive ? clamp(o.hp / o.maxHp, 0, 1) : 0, maxHp: o.maxHp,
          spawnedOnce: !!o.spawnedOnce,
          deathAt: Number.isFinite(o.deathAt) ? o.deathAt : null,
          respawn: o.alive ? 0 : Math.max(0, Math.round((o.respawnAt - this.t) * 10) / 10),
          killerTeam: o.killerTeam, participants: [...o.participants],
          ...(o.members ? { members: o.members.map((m) => ({
            id: m.id, pos: { ...m.pos }, homePos: { ...m.homePos },
            hp: m.alive ? clamp(m.hp / m.maxHp, 0, 1) : 0, maxHp: m.maxHp,
            alive: !!m.alive, targetId: m.targetId ?? null,
            spawnedOnce: !!m.spawnedOnce,
            deathAt: Number.isFinite(m.deathAt) ? m.deathAt : null,
            respawn: m.alive ? 0 : Math.max(0, Math.round((m.respawnAt - this.t) * 10) / 10),
            killerTeam: m.killerTeam ?? null,
            hitAt: Number.isFinite(m.hitAt) ? m.hitAt : null,
            attackAt: Number.isFinite(m.attackAt) ? m.attackAt : null,
          })) } : {}),
        })),
      } : {}),
      ...(R.summonerSpells ? { spellEvents: this.spellLog.slice(-8).map((e) => ({ ...e })) } : {}),
      // S29B3：回城事件（最近 8 筆；view 的傳送/引導特效 + Timeline 事件來源）
      ...(R.recallChannel ? { recallEvents: this.recallLog.slice(-8).map((e) => ({ ...e })) } : {}),
      //  Item System M2：裝備層（MobaItemsSnapshot.v1；M3 Item UI 的唯一資料來源）。未 configureItems ⇒ key 不存在。
      ...(this.itemsOn ? { items: this.items.snapshot(this.players, this.t) } : {}),
    };
  }
  _snapLane(ln) {
    // S29B2：小兵 hp（0–1）進 snapshot——受擊/瀕死可視化的真實資料來源
    //   （引擎一直都有 m.hp，只是沒輸出；純觀測欄位，不影響任何模擬行為）。
    //   小兵死亡事件 = 消費端以「id 從陣列消失」推導（小兵只會因 hp≤0 離場）。
    const maxHp = this.rules.minionMaxHp ?? 130;
    const mm = (m) => ({
      //  M1.5：強化兵的最大生命不是 minionMaxHp，用牠自己的 maxHp 正規化，
      //  否則血條在掉到 240 之前都會顯示滿血。普通兵 maxHp === minionMaxHp ⇒ 數值不變。
      id: m.id, t: m.t, hp: clamp(m.hp / (m.maxHp ?? maxHp), 0, 1),
      // H.3：純附加呈現欄位。舊 consumer 只讀 id/t/hp，不受影響。
      wave: m.wave ?? 0, slot: m.slot ?? 0, kind: m.kind ?? "melee",
      // M1.5：該路高地塔已倒 ⇒ 強化兵，給渲染層區分用（引擎不讀）。
      super: m.super === true,
      //  Combat Quality v1：權威橫向列位（+t 方向左手為正）。舊規則集 ⇒ 0（呈現層沿用舊隊形）。
      latN: m.latN ?? 0,
    });
    return { bm: this.lanes[ln].bm.map(mm), rm: this.lanes[ln].rm.map(mm) };
  }
}
