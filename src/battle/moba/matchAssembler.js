// ============================================================================
//  battle/moba/matchAssembler.js — 唯一的對戰組裝器（Phase 3a Task 3）
//
//  【是什麼】`assembleMatch(setup, deps)` 把一份 MatchSetup.v1 變成「已配置好、尚未 tick」的
//  LogicEngine。Live、Challenge、平衡工具、未來的伺服器全部走這一支——組裝順序與短路條件
//  只有這裡一份。tick 迴圈（dt、時間上限）不在這裡，由呼叫端決定。
//
//  【決定性的兩個來源】
//   ① 呼叫「順序」：由 ruleset.layers.assemblyOrder 決定（見 matchRuleset.js 的 ASSEMBLY_ORDERS）。
//   ② 呼叫「與否」：完全照 setup.effectiveLayers（matchSetup 推導並納入雜湊），組裝器**不自行推論**；
//      只保留 v20 的「adapter 回 null ⇒ 不呼叫」短路（逐條附 v20 原始碼行號）。
//   v20 對照（tools/fixtures/match_golden_v20.json 的 `calls` 逐筆比對，tools/check_match_assembler_3a.mjs）：
//     live          src/useLocalServer.js start()        :165-295
//     runner        tools/balance/moba_items_balance_runner.mjs configure() :116-158
//     challengeV20  src/platform/challenge/challengeRunner.js runChallenge() :136-189
//
//  【setup 欄位語意（組裝器的讀法）】
//   · seed / loadout：原樣進建構子（loadout 是**最終值**——疲勞等推導由 builder 先算好）。
//   · playerSlots.{blue,red}：引擎席位 slot `{ id: "b1".."r5", playerId, stats }`
//     （Live＝buildPlayerStatSlots 的輸出；Challenge＝快照攤平）。直接交給 toEnginePlayerMods。
//   · roster：`{ seat: { heroId, spells? } }`；英雄物件在這裡用 deps.heroLookup 補上
//     （與 v20 Live／Challenge 的 `{ ...row, hero }` 相同；runner 原本沒有 hero 欄位，
//      但所有 adapter 都以 heroId 為準，結果相同——golden 逐筆驗證）。
//   · tactic：legacy ⇒ 該份 MobaTacticConfig；std ⇒ STANDARD_OPP_TACTIC；
//     binding ⇒ deps.engineAdapters.resolveTactic 解析成 MobaTacticConfig（Task 9；resolver 拒絕 ⇒ tactic_binding_rejected），之後同一對投影。
//
//  【production / tool 的差異（只有這三處，都是 v20 runner 的既有行為）】
//   · tool.ruleOverrides：建構後立刻覆寫這一個實例的 rules（runner:119）。
//   · configureArchetypes / configureMatch 的 `meta`：tool ⇒ null（runner:140,144）；
//     production ⇒ 版本與戰術證據欄位（useLocalServer:244-246,276）。
//   · 裝備：production ⇒ matchItemsConfig（我方 buildStrategy、對手固定 standard）；
//     tool ⇒ toEngineItems＋每側策略，之後套 incomeK（runner:146-156）。
//
//  【語彙驗證】未知的 buildStrategy／天賦 id **拒絕**（不默默正規化——正規化是 Task 4 Live builder 的事）。
//
//  【不可變】setup 是深度凍結的；交給 adapter 的每一份資料都先複製（structuredClone），
//   組裝器永不寫 setup。
//
//  【只做編排（Phase 3a T6 fix）】本檔不 import 任何 adapter 模組：引擎類別、英雄側 adapter（deps.heroAdapters）與引擎側 adapter
//   （deps.engineAdapters：PlayerMods／HeroMods／Passives／PowerCurve／Spells／matchItemsConfig／toEngineItems／Tactic／Identity／
//   STANDARD_OPP_TACTIC／MOBA_TACTIC_VERSION／resolveTactic）全部經 deps，預設接線只在 matchAssemblerDepsCore.js 一處。
//   理由：平衡工具 ESMO_BALANCE_ROOT 做跨版本 A/B，必須量到「同一棵樹」，不能引擎與一半 adapter 來自 M、另一半來自 runner 所在的樹。
//   tool 規則集容忍舊樹引擎缺 configureObjectiveLayout／HeroPassives／HeroPowerCurve（略過，同 v20 runner 的 typeof 護欄）；production 不容忍。
//
//  【import 邊界】本檔**不得**（直接或間接）import `data/heroDatabase.js`（~396KB data URI）。
//   需要英雄表的三個 adapter 模組（heroSkillGameplay / heroBattleTalents / heroCombatArchetypes）
//   都靜態 import heroDatabase ⇒ 由呼叫端經 `deps.heroAdapters` 注入；LogicEngine 也由 deps 注入
//   （平衡工具可從另一棵原始碼樹載入引擎）。check_match_assembler_3a A1 會走訪 import 圖。
//
//  純函式（除了建立與配置引擎實例）：不碰 React / zustand / localStorage / 時鐘 / 亂數。
// ============================================================================
import { BUILD_STRATEGIES } from "./items/buildPolicy.js";
import { MATCH_SETUP_VERSION, fnv1a64Hex } from "../../platform/contracts/matchSetup.js";
import { ASSEMBLY_ORDERS, V36_LAYERS, v36LayerOf, heroMechanicsOf, MASTERY_CURVE_MODES, masteryCurveOf, rulesetById, jungleCampOf, TACTICAL_DIRECTOR_MODES, tacticalDirectorModeOf, LANE_FRAMES, DEFAULT_LANE_FRAME, templateBalanceOf, JUNGLE_CAMPS, DEFAULT_JUNGLE_CAMP, INVASIONS, DEFAULT_INVASION, SAFE_ROUTES, DEFAULT_SAFE_ROUTE, TASK_ARBITRATIONS, DEFAULT_TASK_ARBITRATION, TASK_COMMITS, DEFAULT_TASK_COMMIT, TACTIC_EXECS, DEFAULT_TACTIC_EXEC, MATH_KERNELS, DEFAULT_MATH_KERNEL, HERO_REVIVES, DEFAULT_HERO_REVIVE, COMBAT_DECISIONS, DEFAULT_COMBAT_DECISION } from "../../platform/contracts/matchRuleset.js";
import { stableStringify } from "../../platform/contracts/squadSnapshot.js";
import { V16 as HERO_MECHANICS_POLICY } from "./evolution/policies.js";
import { MASTERY_V2 } from "../../hero/heroProgress.js";

export const MATCH_ASSEMBLER_VERSION = "MatchAssembler.v1";

/**
 * deps 的身分描述（Phase 3a T4）→ `applied.depsFingerprint`。
 *  · 共用 builder（battle/moba/matchAssemblerDeps.js）產出的 deps 帶凍結的 `manifest`
 *    （引擎標記＋各 adapter 模組的契約常數，覆寫則標 override）⇒ 直接採用。
 *  · 手拼的 deps（沒有 manifest）仍給指紋，但標成 unmanaged ⇒ 與共用 deps 必不相同。
 *  只描述、不判定：要不要接受某份 deps 由呼叫端與 gate（check_live_setup_3a §S）決定。
 */
export function describeAssemblerDeps(deps) {
  const m = deps?.manifest;
  if (isPlainObject(m) && m.schema === "MatchAssemblerDeps.v1") return m;
  const H = deps?.heroAdapters ?? {};
  return {
    schema: "unmanaged",
    engine: typeof deps?.LogicEngine === "function" ? (deps.LogicEngine.name || "anonymous") : null,
    heroLookup: typeof deps?.heroLookup === "function" ? (deps.heroLookup.name || "anonymous") : null,
    adapters: Object.keys(H).sort().map((k) => (typeof H[k] === "function" ? `${k}:${H[k].name || "anonymous"}` : `${k}=${String(H[k])}`)),
    engineAdapters: Object.keys(deps?.engineAdapters ?? {}).sort().map((k) => { const f = deps.engineAdapters[k]; return typeof f === "function" ? `${k}:${f.name || "anonymous"}` : `${k}=${typeof f}`; }),
  };
}
export const depsFingerprintOf = (deps) => fnv1a64Hex(stableStringify(describeAssemblerDeps(deps)));

/** 每種順序依序執行的步驟。challengeV20 沒有的步驟（layout／skills／items）在驗證階段就被拒絕。 */
export const ASSEMBLY_STEPS = Object.freeze({
  live: Object.freeze(["layout", "players", "heroes", "skills", "archetypes", "spells", "match", "items"]),
  challengeV20: Object.freeze(["players", "match", "heroes", "archetypes", "spells"]),
});

/**
 * 舊樹的引擎可能沒有的方法——**逐字對應 v20 平衡工具 runner 的 typeof 護欄**（configure() 內只有這三個有護欄；
 * 其餘 configure* 缺席時 v20 會丟 TypeError）。新增項目前先確認 v20 runner 真的有對應護欄。
 */
export const TOOL_TOLERATED_ENGINE_METHODS = Object.freeze(["configureObjectiveLayout", "configureHeroPassives", "configureHeroPowerCurve"]);

const SIDES = Object.freeze(["blue", "red"]);
//  正規席位順序。setup 雜湊對鍵排序（stableStringify），所以交給 adapter 的 roster／天賦選擇
//  一律依這個順序重建 ⇒ 「同雜湊 ⇒ 同模擬」由構造保證，不依賴呼叫端的插入順序。
export const CANONICAL_SEATS = Object.freeze(["b1", "b2", "b3", "b4", "b5", "r1", "r2", "r3", "r4", "r5"]);
/** 依 CANONICAL_SEATS 排列一個以席位為鍵的物件（缺席位略過；未知鍵由驗證階段拒絕）。 */
const bySeat = (obj) => Object.fromEntries(CANONICAL_SEATS.filter((seat) => seat in obj).map((seat) => [seat, obj[seat]]));
const SEAT_RX = Object.freeze({ blue: /^b[1-5]$/, red: /^r[1-5]$/ });
const sideOfSeat = (seat) => (String(seat)[0] === "r" ? "red" : "blue");
const clone = (v) => (v === null || v === undefined ? v : structuredClone(v));
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** "moba-sim.v27" ⇒ 27；其他形狀 ⇒ NaN（比較一律為 false）。 */
const simVersionNumberOf = (sv) => { const m = /^moba-sim\.v(\d+)$/.exec(String(sv ?? "")); return m ? Number(m[1]) : NaN; };

/**
 * @param {object} setup  MatchSetup.v1（createMatchSetup 的輸出）
 * @param {object} deps   { LogicEngine, heroLookup, engineAdapters: { toEnginePlayerMods, toEngineHeroMods, toEngineHeroPassives,
 *                          toEngineHeroPowerCurve, toEngineSpells, matchItemsConfig, toEngineItems, toEngineTactic, toEngineTacticIdentity,
 *                          STANDARD_OPP_TACTIC, MOBA_TACTIC_VERSION }, heroAdapters: { toEngineHeroSkills, selectBattleTalents,
 *                          battleTalentOptions, toEngineArchetypes, COMBAT_ARCHETYPE_CONTRACT_VERSION } }
 * @returns {{ ok: boolean, engine: object|null,
 *             applied: { objectiveLayout, talentSelection, buildStrategy, tacticMeta, replayConfig, configured: string[],
 *                        depsFingerprint: string }|null,
 *             errors: Array<{ code, field, message }> }}
 */
export function assembleMatch(setup, deps = {}) {
  const errors = [];
  const err = (code, field, message) => errors.push({ code, field, message });
  const fail = () => ({ ok: false, engine: null, applied: null, errors });

  if (!isPlainObject(setup) || setup.schema !== MATCH_SETUP_VERSION || !isPlainObject(setup.ruleset) || !isPlainObject(setup.effectiveLayers)) {
    err("setup_invalid", "$", `assembleMatch needs a ${MATCH_SETUP_VERSION} (createMatchSetup output)`);
    return fail();
  }
  const { ruleset, effectiveLayers: E } = setup;
  const L = ruleset.layers ?? {};
  //  moba-sim.v37：登記過的規則集用 "evo.v1.6"，政策版本由這個值決定，setup 不能改；私人練習用 "evo.v1"，政策寫在 setup 裡。其他組合一律拒絕。
  const heroMechanics = L.heroMechanics === "off" ? undefined : L.heroMechanics;
  const heroRegistered = heroMechanics === "evo.v1.6" && heroMechanicsOf(rulesetById(ruleset.rulesetId)) === "evo.v1.6";
  const heroPractice = heroMechanics === "evo.v1" && ["practice.evo.v1", "practice.evo.v2"].includes(ruleset.rulesetId);
  if (heroMechanics !== undefined && (!(heroRegistered || heroPractice) || typeof deps.LogicEngine?.prototype?.configureHeroMechanics !== "function"
      || (heroRegistered && (setup.heroMechanicsPolicy !== undefined || setup.heroMechanicsVersion !== undefined)))) {
    err("hero_mechanics_unsupported", "ruleset.layers.heroMechanics", "hero mechanics needs a ruleset registered with them (or the private practice ruleset) and a compatible engine");
  }
  //  戰術輸入先安全地讀一份副本（手拼的 setup 可能帶已撤銷的 Proxy、丟例外的 getter）：讀不出來 ⇒ 錯誤結果，不是例外。
  //  之後整個組裝器只看這份副本（tacticIn），不再碰 setup.tactic。
  const tacticIn = { blue: null, red: null }, tacticUnreadable = { blue: false, red: false };
  for (const side of ["blue", "red"]) {
    try { const t = setup.tactic?.[side]; tacticIn[side] = t === undefined || t === null ? null : structuredClone(t); }
    catch (e) { tacticUnreadable[side] = true; err("tactic_unreadable", `tactic.${side}`, `the tactic input could not be read safely (${String(e?.message ?? e).slice(0, 80)})`); }
  }
  const isTool = ruleset.kind === "tool";
  const order = L.assemblyOrder;
  const tool = isTool ? (setup.tool ?? {}) : null;
  const { LogicEngine, heroLookup } = deps ?? {};
  const H = deps?.heroAdapters ?? {};
  const A = deps?.engineAdapters ?? {};
  const hasRoster = setup.roster !== null && setup.roster !== undefined;
  //  Phase 3a-C3-1：Director 模式（ruleset 的 tacticalDirector 層；缺少 ≡ static）。只有 core.v1 會向 Resolver 要每時期方針、
  //  並把它交給 configureMatch（新鍵 `phases`）；static ⇒ 不要求、不傳這個鍵（configureMatch 的引數與 C3-1 之前逐字相同）。
  const directorMode = tacticalDirectorModeOf(ruleset);
  //  Phase 3a-B 第一階段：模板修正表（只有帶 templateBalance 層的規則集；缺少 ⇒ resolveTactic 的引數與之前逐字相同）。
  const templateBalance = templateBalanceOf(ruleset);
  const wantPhases = directorMode === "core.v1";
  //  C3-1 laneFrame（TD-3A-23 §2.4-6）：只有 ruleset 帶 laneFrame 層時才把它放進 configureMatch 的引數；層不存在 ⇒ **整個鍵不出現**
  //  （stableStringify 會把值為 undefined 的鍵寫成 null ⇒ v20 每一案的 configureMatch 引數雜湊都會變）。
  const hasLaneFrame = Object.prototype.hasOwnProperty.call(L, "laneFrame");
  //  jungleCamp 層（moba-sim.v22 候選）：同 laneFrame——只有 ruleset 帶這個層才把鍵放進 configureMatch 的引數；層不存在 ⇒ **整個鍵不出現**（v20／v21 的引數雜湊逐位元不變）。
  const hasJungleCamp = Object.prototype.hasOwnProperty.call(L, "jungleCamp");
  //  invasion 層（moba-sim.v22 候選）：同上，層不存在 ⇒ 整個鍵不出現。
  const hasInvasion = Object.prototype.hasOwnProperty.call(L, "invasion");
  //  safeRoute 層（moba-sim.v23 候選）：同上，層不存在 ⇒ 整個鍵不出現。
  const hasSafeRoute = Object.prototype.hasOwnProperty.call(L, "safeRoute");
  //  moba-sim.v24 候選的層（taskArbitration、taskCommit）：同上，層不存在 ⇒ 整個鍵不出現（v20～v23 的 configureMatch 引數逐字不變）。
  const hasTaskArbitration = Object.prototype.hasOwnProperty.call(L, "taskArbitration");
  const hasTaskCommit = Object.prototype.hasOwnProperty.call(L, "taskCommit");
  const hasTacticExec = Object.prototype.hasOwnProperty.call(L, "tacticExec");
  //  moba-sim.v25 候選（C1）：mathKernel 層。層不存在 ⇒ 不呼叫 configureMathKernel（v20～v24 的組裝呼叫序列逐字不變）。
  const hasMathKernel = Object.prototype.hasOwnProperty.call(L, "mathKernel");
  //  moba-sim.v29 的層（heroRevive）：同上，層不存在 ⇒ 整個鍵不出現（v20～v27 的 configureMatch 引數逐字不變）。
  const hasHeroRevive = Object.prototype.hasOwnProperty.call(L, "heroRevive");
  //  moba-sim.v31（TD-87）：simVersion ≥ v31 ⇒ heroRevive 改用獨立的 configureHeroRevive（不論有沒有戰術），不再放進 configureMatch。
  //  v29／v30 照舊經 configureMatch（組裝呼叫序列逐字不變）。
  const reviveSeparate = hasHeroRevive && simVersionNumberOf(setup.ruleset?.simVersion) >= 31;
  //  moba-sim.v35（Tactical AI v35，TD-102）：combatDecision 層。層不存在或 "off" ⇒ 不呼叫 configureCombatDecision（v20～v34 的組裝呼叫序列逐字不變）。
  const hasCombatDecision = Object.prototype.hasOwnProperty.call(L, "combatDecision");
  const wantCombatDecision = hasCombatDecision && L.combatDecision !== DEFAULT_COMBAT_DECISION;
  //  moba-sim.v36（Core v36）：四個引擎層由 configureCoreV36 一次交給引擎，不論有沒有戰術（沒有戰術 ⇒ 不會呼叫 configureMatch，jungleCamp 以前會在那裡遺失）。
  //  規則集沒有任何 v36 層 ⇒ null ⇒ 不呼叫（v20～v35 的組裝呼叫序列逐字不變）。
  const v36Keys = Object.keys(V36_LAYERS).filter((k) => Object.prototype.hasOwnProperty.call(L, k));
  const coreV36 = v36Keys.length ? { jungleCamp: jungleCampOf(ruleset), mapSymmetry: v36LayerOf(ruleset, "mapSymmetry"), skillGuard: v36LayerOf(ruleset, "skillGuard"), nexusTie: v36LayerOf(ruleset, "nexusTie") } : null;

  // ── 驗證（全部在建構引擎之前；有任何錯誤就不建引擎、零 configure 呼叫）──────────
  if (!TACTICAL_DIRECTOR_MODES.includes(directorMode)) err("tactical_director_unknown", "ruleset.layers.tacticalDirector", `unknown tactical director mode "${directorMode}" (known: ${TACTICAL_DIRECTOR_MODES.join("|")})`);
  if (hasLaneFrame && !LANE_FRAMES.includes(L.laneFrame)) err("lane_frame_unknown", "ruleset.layers.laneFrame", `unknown lane frame "${L.laneFrame}" (known: ${LANE_FRAMES.join("|")})`);
  if (hasJungleCamp && !JUNGLE_CAMPS.includes(L.jungleCamp)) err("jungle_camp_unknown", "ruleset.layers.jungleCamp", `unknown jungle camp mode "${L.jungleCamp}" (known: ${JUNGLE_CAMPS.join("|")})`);
  if (hasInvasion && !INVASIONS.includes(L.invasion)) err("invasion_unknown", "ruleset.layers.invasion", `unknown invasion mode "${L.invasion}" (known: ${INVASIONS.join("|")})`);
  if (hasSafeRoute && !SAFE_ROUTES.includes(L.safeRoute)) err("safe_route_unknown", "ruleset.layers.safeRoute", `unknown safe route mode "${L.safeRoute}" (known: ${SAFE_ROUTES.join("|")})`);
  if (hasTaskArbitration && !TASK_ARBITRATIONS.includes(L.taskArbitration)) err("task_arbitration_unknown", "ruleset.layers.taskArbitration", `unknown task arbitration mode "${L.taskArbitration}" (known: ${TASK_ARBITRATIONS.join("|")})`);
  if (hasTaskCommit && !TASK_COMMITS.includes(L.taskCommit)) err("task_commit_unknown", "ruleset.layers.taskCommit", `unknown task commit mode "${L.taskCommit}" (known: ${TASK_COMMITS.join("|")})`);
  if (hasMathKernel && !MATH_KERNELS.includes(L.mathKernel)) err("math_kernel_unknown", "ruleset.layers.mathKernel", `unknown math kernel "${L.mathKernel}" (known: ${MATH_KERNELS.join("|")})`);
  if (hasHeroRevive && !HERO_REVIVES.includes(L.heroRevive)) err("hero_revive_unknown", "ruleset.layers.heroRevive", `unknown hero revive mode "${L.heroRevive}" (known: ${HERO_REVIVES.join("|")})`);
  if (hasCombatDecision && !COMBAT_DECISIONS.includes(L.combatDecision)) err("combat_decision_unknown", "ruleset.layers.combatDecision", `unknown combat decision mode "${L.combatDecision}" (known: ${COMBAT_DECISIONS.join("|")})`);
  for (const k of v36Keys) if (!V36_LAYERS[k].includes(L[k])) err("core_v36_unknown", `ruleset.layers.${k}`, `unknown ${k} mode "${L[k]}" (known: ${V36_LAYERS[k].join("|")})`);
  //  moba-sim.v38：熟練曲線 "v2" 的輸入多一項技能銜接延遲。十個席位各要有一份、不能超過曲線給得出的最大值，曲線與延遲必須成對，引擎也要懂；否則拒絕開局（不悄悄忽略）。
  const masteryCurve = masteryCurveOf(ruleset), seats = Object.values(setup.loadout ?? {}), lagOk = (seat) => { const lag = setup.loadout[seat]?.skillLag; return Number.isFinite(lag) && lag >= 0 && lag <= MASTERY_V2.lagSec; };
  if (!MASTERY_CURVE_MODES.includes(masteryCurve) || masteryCurve !== masteryCurveOf(rulesetById(ruleset.rulesetId))) err("mastery_curve_unknown", "ruleset.layers.masteryCurve", `mastery curve "${masteryCurve}" is not the one ${ruleset.rulesetId} is registered with`);
  else if (masteryCurve === "v2" ? seats.length !== CANONICAL_SEATS.length || !CANONICAL_SEATS.every(lagOk) : seats.some((x) => x?.skillLag !== undefined)) err("mastery_curve_loadout", "loadout", `mastery curve "${masteryCurve}" and the skill delays of the ten seats do not belong together`);
  if (masteryCurve === "v2" && typeof deps.LogicEngine?.prototype?.configureSkillRhythm !== "function") err("mastery_curve_unsupported", "ruleset.layers.masteryCurve", "this engine does not know the skill delay of mastery curve v2");
  if (hasTacticExec && !TACTIC_EXECS.includes(L.tacticExec)) err("tactic_exec_unknown", "ruleset.layers.tacticExec", `unknown tactic exec mode "${L.tacticExec}" (known: ${TACTIC_EXECS.join("|")})`);
  if (!ASSEMBLY_ORDERS.includes(order)) err("assembly_order_unknown", "ruleset.layers.assemblyOrder", `unknown assembly order "${order}" (known: ${ASSEMBLY_ORDERS.join("|")})`);
  if (order === "challengeV20") {
    const unsupported = [E.layoutConfigured && "layout", E.heroSkills && "heroSkills", E.heroPassives && "heroPassives",
      E.heroPowerCurve && "heroPowerCurve", E.battleTalents && "battleTalents", E.items && "items"].filter(Boolean);
    if (unsupported.length) err("assembly_order_layer_unsupported", "ruleset.layers.assemblyOrder",
      `the challengeV20 order (v20 challengeRunner) has no ${unsupported.join("/")} step`);
  }
  if ((E.heroPassives || E.heroPowerCurve) && !E.heroSkills)
    err("layer_combination_unsupported", "effectiveLayers", "hero passives / power curve are only applied on top of hero skills (v20: useLocalServer:224-228)");

  const need = (ok, field, why) => { if (!ok) err("deps_missing", field, `${field} is required (${why})`); };
  need(typeof LogicEngine === "function", "deps.LogicEngine", "engine class");
  if (hasRoster) need(typeof heroLookup === "function", "deps.heroLookup", "roster present");
  //  moba-sim.v36：引擎必須宣告 configureCoreV36（舊引擎沒有 ⇒ 不得默默跑成沒有修正；沒有戰術的比賽也要檢查，所以不放在 E.match 裡）。
  if (coreV36 && typeof LogicEngine === "function")
    need(LogicEngine.SUPPORTS_CORE_V36 === true, "deps.LogicEngine.SUPPORTS_CORE_V36", `${v36Keys.join("/")}: the engine in use does not declare configureCoreV36`);
  if (E.heroSkills) need(typeof H.toEngineHeroSkills === "function", "deps.heroAdapters.toEngineHeroSkills", "heroSkills layer");
  if (E.battleTalents || setup.talentSelections) {
    need(typeof H.selectBattleTalents === "function", "deps.heroAdapters.selectBattleTalents", "battleTalents layer");
    need(typeof H.battleTalentOptions === "function", "deps.heroAdapters.battleTalentOptions", "talent vocabulary");
  }
  //  引擎側 adapter（Phase 3a T6 fix）：組裝器自己不 import 任何 adapter 模組——ESMO_BALANCE_ROOT 的跨版本 A/B
  //  必須量到「同一棵樹」，所以引擎類別與每一個被呼叫的 adapter 都來自 deps（預設值只在 matchAssemblerDepsCore.js 接一次）。
  const needFn = (name, why) => need(typeof A[name] === "function", `deps.engineAdapters.${name}`, why);
  if (E.players.blue || E.players.red) needFn("toEnginePlayerMods", "player stat layer");
  if (E.heroMods) needFn("toEngineHeroMods", "hero mods layer");
  if (E.heroPassives) needFn("toEngineHeroPassives", "hero passives layer");
  if (E.heroPowerCurve) needFn("toEngineHeroPowerCurve", "hero power curve layer");
  if (E.spells) needFn("toEngineSpells", "spells layer");
  if (E.match) {
    needFn("toEngineTactic", "match layer");
    needFn("resolveTactic", "tactic resolver (legacy／std／binding)");
    if (L.tacticIdentity) needFn("toEngineTacticIdentity", "tacticIdentity layer");
    if (!isTool) need(typeof A.MOBA_TACTIC_VERSION === "string", "deps.engineAdapters.MOBA_TACTIC_VERSION", "tactic meta");
    for (const side of SIDES) if (tacticIn[side]?.kind === "std")
      need(isPlainObject(A.STANDARD_OPP_TACTIC), "deps.engineAdapters.STANDARD_OPP_TACTIC", "std tactic");
    //  C3-1 laneFrame 能力檢查（TD-3A-23 §2.4-9，比照 needFn）：規則集要求非預設的 laneFrame（teamRelative），
    //  而 deps 給的引擎（ESMO_BALANCE_ROOT 跨樹時是被量測那棵樹的）沒有宣告支援 ⇒ 開局前報錯，不得照對調行為默默開打。
    if (hasLaneFrame && L.laneFrame !== DEFAULT_LANE_FRAME && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_LANE_FRAME === true, "deps.LogicEngine.SUPPORTS_LANE_FRAME", `laneFrame ${L.laneFrame}: the engine/Director in use does not declare laneFrame support`);
    //  jungleCamp 能力檢查：規則集要求非預設的 jungleCamp（v2），而 deps 給的引擎沒有宣告支援 ⇒ 開局前報錯，不得照舊站位默默開打。
    if (hasJungleCamp && L.jungleCamp !== DEFAULT_JUNGLE_CAMP && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_JUNGLE_CAMP === true, "deps.LogicEngine.SUPPORTS_JUNGLE_CAMP", `jungleCamp ${L.jungleCamp}: the engine in use does not declare jungleCamp support`);
    if (hasInvasion && L.invasion !== DEFAULT_INVASION && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_INVASION === true, "deps.LogicEngine.SUPPORTS_INVASION", `invasion ${L.invasion}: the engine in use does not declare invasion support`);
    if (hasSafeRoute && L.safeRoute !== DEFAULT_SAFE_ROUTE && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_SAFE_ROUTE === true, "deps.LogicEngine.SUPPORTS_SAFE_ROUTE", `safeRoute ${L.safeRoute}: the engine in use does not declare safeRoute support`);
    if (hasTaskArbitration && L.taskArbitration !== DEFAULT_TASK_ARBITRATION && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_TASK_ARBITRATION === true, "deps.LogicEngine.SUPPORTS_TASK_ARBITRATION", `taskArbitration ${L.taskArbitration}: the engine in use does not declare taskArbitration support`);
    if (hasTaskCommit && L.taskCommit !== DEFAULT_TASK_COMMIT && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_TASK_COMMIT === true, "deps.LogicEngine.SUPPORTS_TASK_COMMIT", `taskCommit ${L.taskCommit}: the engine in use does not declare taskCommit support`);
    if (hasTacticExec && L.tacticExec !== DEFAULT_TACTIC_EXEC && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_TACTIC_EXEC === true, "deps.LogicEngine.SUPPORTS_TACTIC_EXEC", `tacticExec ${L.tacticExec}: the engine in use does not declare tacticExec support`);
    if (hasMathKernel && L.mathKernel !== DEFAULT_MATH_KERNEL && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_MATH_KERNEL === true, "deps.LogicEngine.SUPPORTS_MATH_KERNEL", `mathKernel ${L.mathKernel}: the engine in use does not declare mathKernel support`);
    if (hasHeroRevive && L.heroRevive !== DEFAULT_HERO_REVIVE && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_HERO_REVIVE === true, "deps.LogicEngine.SUPPORTS_HERO_REVIVE", `heroRevive ${L.heroRevive}: the engine in use does not declare heroRevive support`);
    //  moba-sim.v30：heroRevive "v2" 另外要求引擎宣告 v2（只認得 v1 的引擎會把 "v2" 當成關閉 ⇒ 不得默默跑成沒有復活）。v1 的檢查不變。
    if (hasHeroRevive && L.heroRevive === "v2" && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_HERO_REVIVE_V2 === true, "deps.LogicEngine.SUPPORTS_HERO_REVIVE_V2", `heroRevive v2: the engine in use does not declare heroRevive v2 support`);
    //  moba-sim.v32（TD-91）：heroRevive "v3" 要求引擎宣告 v3（只認得 v2 的引擎會在 configureHeroRevive 丟錯；這裡在建引擎前就拒絕）。
    //  v3 建立在 v2 之上（configureHeroRevive("v3") 同時打開 _reviveV29／_reviveV30）⇒ 也要求引擎宣告 v2（E1b）。上面 "v2" 的檢查逐字不變。
    if (hasHeroRevive && L.heroRevive === "v3" && typeof LogicEngine === "function") {
      need(LogicEngine.SUPPORTS_HERO_REVIVE_V2 === true, "deps.LogicEngine.SUPPORTS_HERO_REVIVE_V2", `heroRevive v3: the engine in use does not declare heroRevive v2 support (v3 is built on v2)`);
      need(LogicEngine.SUPPORTS_HERO_REVIVE_V3 === true, "deps.LogicEngine.SUPPORTS_HERO_REVIVE_V3", `heroRevive v3: the engine in use does not declare heroRevive v3 support`);
    }
    //  moba-sim.v31（TD-87）：獨立入口必須存在（舊引擎沒有 ⇒ 不得默默跑成沒有復活）。
    if (reviveSeparate && L.heroRevive !== DEFAULT_HERO_REVIVE && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_HERO_REVIVE_CONFIG === true, "deps.LogicEngine.SUPPORTS_HERO_REVIVE_CONFIG", `heroRevive ${L.heroRevive} on ${setup.ruleset?.simVersion}: the engine in use does not declare configureHeroRevive`);
    //  moba-sim.v35：combatDecision 要求引擎宣告 configureCombatDecision（舊引擎沒有 ⇒ 不得默默跑成沒有接口）。
    if (wantCombatDecision && typeof LogicEngine === "function")
      need(LogicEngine.SUPPORTS_COMBAT_DECISION === true, "deps.LogicEngine.SUPPORTS_COMBAT_DECISION", `combatDecision ${L.combatDecision}: the engine in use does not declare configureCombatDecision`);
  }
  if (E.items) needFn(isTool ? "toEngineItems" : "matchItemsConfig", "items layer");
  if (E.archetypes) {
    need(typeof H.toEngineArchetypes === "function", "deps.heroAdapters.toEngineArchetypes", "archetypes layer");
    if (!isTool) need(typeof H.COMBAT_ARCHETYPE_CONTRACT_VERSION === "string", "deps.heroAdapters.COMBAT_ARCHETYPE_CONTRACT_VERSION", "archetype meta");
  }

  for (const [field, obj] of [["roster", setup.roster], ["talentSelections", setup.talentSelections]]) {
    for (const seat of Object.keys(obj ?? {})) if (!CANONICAL_SEATS.includes(seat))
      err("seat_unknown", `${field}.${seat}`, `unknown seat id "${seat}" (seats are ${CANONICAL_SEATS.join(",")})`);
  }
  if (hasRoster && typeof heroLookup === "function") {
    for (const [seat, row] of Object.entries(bySeat(setup.roster))) if (!heroLookup(row.heroId)) err("hero_unknown", `roster.${seat}.heroId`, `heroLookup has no hero "${row.heroId}"`);
  }

  for (const side of SIDES) {
    (setup.playerSlots?.[side] ?? []).forEach((slot, i) => {
      if (!isPlainObject(slot) || !SEAT_RX[side].test(slot.id) || !isPlainObject(slot.stats))
        err("player_slot_invalid", `playerSlots.${side}[${i}]`, `a player slot is an engine seat slot { id: ${side === "blue" ? "b1-b5" : "r1-r5"}, playerId, stats }`);
    });
  }

  //  戰術輸入（legacy／std／binding 三種）一律經 deps.engineAdapters.resolveTactic（Phase 3a T9 fix 1：規格 §7「兩個投影收進 Resolver」）。
  //  組裝器沒有自己的投影：resolver 收到整份 engineAdapters，用裡面的 toEngineTactic／toEngineTacticIdentity／STANDARD_OPP_TACTIC
  //  （ESMO_BALANCE_ROOT 的跨版本 A/B 因此量到被量測那棵樹的投影）。tacticIdentity 層關閉 ⇒ opts.identity=false（v20 不呼叫它）。
  //  resolver 拒絕（版本不符、被竄改、design 選擇、未知覆蓋層……）或輸入讀不出來（Proxy、丟例外的 getter、循環）＝開局前的錯誤結果，
  //  形狀與其他 setup 錯誤相同：binding ⇒ tactic_binding_rejected；其他種類 ⇒ tactic_rejected；讀不出來 ⇒ tactic_unreadable。
  const resolved = { blue: null, red: null };
  //  每個戰術 adapter 只在「真的用到」時才必要（上面的 need 已逐項回報 deps_missing，這裡不會默默略過）：
  //  resolveTactic／toEngineTactic 在有 match 層時必要；toEngineTacticIdentity 只在 tacticIdentity 層開啟時必要（舊樹的 tool 規則集可以沒有）；
  //  STANDARD_OPP_TACTIC 只在有一方是 std 時必要（兩方都是 legacy／binding 的輸入與 v20 一樣不需要它）。
  const tacticDepsOk = typeof A.resolveTactic === "function" && typeof A.toEngineTactic === "function"
    && (!L.tacticIdentity || typeof A.toEngineTacticIdentity === "function")
    && SIDES.every((side) => tacticIn[side]?.kind !== "std" || isPlainObject(A.STANDARD_OPP_TACTIC));
  if (E.match && !tacticIn.blue && !tacticUnreadable.blue) err("tactic_blue_missing", "tactic.blue", "the match layer is in effect but the setup carries no blue tactic");
  if (E.match && tacticDepsOk) {
    for (const side of SIDES) {
      const t = tacticIn[side];
      if (!t || tacticUnreadable[side]) continue;
      //  resolver 的結果是「外來物件」（可能帶 getter、Proxy）：在護欄內**一次**讀成我們自己的純資料，之後整個組裝器只看這份副本，
      //  不再碰 resolver 回傳的物件（match() 也只讀 resolved[side]）。ok 必須嚴格等於 true；讀不出來 ⇒ tactic_unreadable。
      let snap;
      try {
        //  static ⇒ opts 與 C3-1 之前逐字相同（不帶 phases 鍵）；core.v1 ⇒ 另要求每時期方針。
        //  Phase 3a-C：legacy 輸入的 phaseChoices 只在工具規則集允許（setup 已擋正式規則集；這裡再明確交代一次，不靠預設）。
        //  沒帶 phaseChoices 的輸入 ⇒ opts 與之前逐字相同。
        const extra = { ...(t.phaseChoices !== undefined ? { allowPhaseChoices: isTool } : {}), ...(templateBalance ? { templateBalance } : {}) };
        //  static 沒有每時期方針 ⇒ phaseChoices 會被默默忽略；開局前就拒絕，不讓量測以為量到了每時期行為。
        if (t.phaseChoices !== undefined && !wantPhases) { err("tactic_rejected", `tactic.${side}.phaseChoices`, "[phase_choices_need_director] phaseChoices need the tactical director core.v1"); continue; }
        const r = wantPhases ? A.resolveTactic(t, A, { identity: !!L.tacticIdentity, phases: true, ...extra }) : A.resolveTactic(t, A, { identity: !!L.tacticIdentity, ...extra });
        if (r?.ok === true) {
          const config = structuredClone(r.config), knobs = structuredClone(r.knobs), identity = L.tacticIdentity ? structuredClone(r.identity) : null;
          snap = { ok: true, config, knobs, identity };
          //  修正表下的顯示名稱（resolver meta；有修正文案的模板＝修正後的名稱）。沒有修正表 ⇒ 不帶這個鍵，名稱照舊取 config.name。
          if (templateBalance) snap.tacticName = typeof r.meta?.tacticName === "string" ? r.meta.tacticName : null;
          //  修正表改過的模板：出貨版的 evidence 目標不適用（Owner 2026-11-01 第 4 點）。其他情況不帶這個鍵，tacticMeta 逐字照舊。
          if (templateBalance && r.meta?.rebalanced === true) snap.rebalanced = true;
          //  每時期方針的副本：與整場同一個物件的那幾份，指向**同一份**副本（knobs／identity），不另外複製——
          //  物件參照是承重的（R-4），下面 match() 交給引擎時也以單次 structuredClone 保留這個共用關係。
          if (wantPhases) snap.phases = Array.isArray(r.phases) && r.phases.length === 3
            ? r.phases.map((p) => ({
              knobs: p?.knobs === r.knobs ? knobs : structuredClone(p?.knobs),
              identity: !L.tacticIdentity ? null : p?.identity === r.identity ? identity : structuredClone(p?.identity),
            }))
            : null;
        } else {
          const raw = Array.isArray(r?.errors) ? r.errors : [];
          snap = { ok: false, errors: raw.map((e) => ({ code: String(e?.code ?? "unknown"), field: String(e?.field ?? ""), message: String(e?.message ?? "") })) };
        }
      } catch (e) { err("tactic_unreadable", `tactic.${side}`, `the ${t?.kind ?? "?"} tactic could not be resolved safely (${String(e?.message ?? e).slice(0, 80)})`); continue; }
      if (!snap.ok) {
        const list = snap.errors.length ? snap.errors : [{ code: "unknown", field: "", message: "resolver rejected the tactic" }];
        for (const e of list) {
          const sub = e.field.replace(/^(binding|config)\.?/, "");
          err(t.kind === "binding" ? "tactic_binding_rejected" : "tactic_rejected", sub ? `tactic.${side}.${sub}` : `tactic.${side}`, `[${e.code}] ${e.message}`);
        }
      } else if (!isPlainObject(snap.config) || !isPlainObject(snap.knobs) || (L.tacticIdentity && !isPlainObject(snap.identity))) {
        //  注入的 resolver 說 ok 卻沒給齊 config／knobs（／identity）：開局前就拒絕，不讓 match() 在 8 次 configure 之後才丟 TypeError。
        //  （v20 沒有要求 config.tacticId：缺 tacticId 的手拼 legacy config，tacticMeta.tacticId 是 undefined、replayConfig 略過它——這裡維持原樣，不新增要求。）
        err("tactic_rejected", `tactic.${side}`, `[resolver_bad_shape] the injected resolveTactic returned ok without ${!isPlainObject(snap.config) ? "config" : !isPlainObject(snap.knobs) ? "knobs" : "identity"}`);
      } else if (wantPhases && !(Array.isArray(snap.phases)
        && snap.phases.every((p) => isPlainObject(p.knobs) && (!L.tacticIdentity || isPlainObject(p.identity))))) {
        //  core.v1 需要三份每時期方針（[early, mid, late]，各 { knobs, identity }）；舊 resolver 或手拼的 resolver 沒給 ⇒ 開局前拒絕。
        err("tactic_rejected", `tactic.${side}`, "[resolver_bad_shape] the tactical director core.v1 needs phases [early, mid, late] of { knobs, identity } from resolveTactic");
      } else resolved[side] = snap;
    }
  }
  if (E.match && !tacticIn.red && !tacticUnreadable.red) err("tactic_red_missing", "tactic.red", "a match with a blue tactic needs an explicit red tactic (use { kind: \"std\" } for the neutral default)");

  if (setup.buildStrategy !== null && setup.buildStrategy !== undefined) {
    if (isTool) err("build_strategy_in_tool", "buildStrategy", "tool rulesets choose items through tool.itemsStrategies");
    else if (!BUILD_STRATEGIES.includes(setup.buildStrategy))
      err("build_strategy_unknown", "buildStrategy", `unknown build strategy "${setup.buildStrategy}" (known: ${BUILD_STRATEGIES.join("|")}); normalize in the builder, not here`);
  }
  if (isTool && tool.itemsStrategies) {
    for (const side of SIDES) if (!BUILD_STRATEGIES.includes(tool.itemsStrategies[side]))
      err("build_strategy_unknown", `tool.itemsStrategies.${side}`, `unknown build strategy "${tool.itemsStrategies[side]}" (known: ${BUILD_STRATEGIES.join("|")})`);
  }
  if (isTool && tool.incomeK !== null && tool.incomeK !== undefined && !E.items)
    err("income_k_without_items", "tool.incomeK", "incomeK scales the items economy; the items layer is not in effect");

  if (setup.talentSelections) {
    if (!hasRoster) err("talent_without_roster", "talentSelections", "talent selections need a roster (talents belong to the seat's hero)");
    else if (typeof H.battleTalentOptions === "function") {
      for (const [seat, id] of Object.entries(bySeat(setup.talentSelections))) {
        if (id === null) continue; // null = let the AI choose for this seat
        const heroId = setup.roster[seat]?.heroId ?? null;
        const options = heroId ? H.battleTalentOptions(heroId) : [];
        if (!options.some((o) => o.id === id)) err("talent_unknown", `talentSelections.${seat}`, `"${id}" is not a battle talent of ${heroId ?? "this seat"}`);
      }
    }
  }
  if (errors.length) return fail();

  // ── 組裝 ────────────────────────────────────────────────────────────────
  //  建構子：useLocalServer:167 `new LogicEngine(seed, loadout)`；challengeRunner:137 同；runner:118 無 loadout（＝null）。
  //  moba-sim.v26（C2）：det.v2 必須在建構時選定（塔位與出生點在建構子裡算）；其他規則集維持與之前完全相同的兩個引數呼叫。
  const engine = hasMathKernel && L.mathKernel === "det.v2"
    ? new LogicEngine(setup.seed, clone(setup.loadout ?? null), { mathKernel: "det.v2" })
    : new LogicEngine(setup.seed, clone(setup.loadout ?? null));
  //  moba-sim.v27 效能（Sprint 2A Recovery 第 2 階段）：simVersion ≥ v27 ⇒ 引擎改用逐位元等價的快速實作（_safeWaypointV27）。
  //  不可列舉（不進狀態 digest／snapshot），不是 configure 呼叫（configured 清單不變）；v20～v26 不設 ⇒ 引擎走原本的函式。
  //  研究工具可以把它改成 false，強制同一個 v27 引擎走原本的函式（等價證明：tools/s2ar/check_perf_equiv.mjs）。
  if (simVersionNumberOf(setup.ruleset?.simVersion) >= 27)
    Object.defineProperty(engine, "_perfV27", { value: true, writable: true, configurable: true, enumerable: false });
  if (isTool && tool.ruleOverrides) engine.rules = { ...engine.rules, ...clone(tool.ruleOverrides) }; // runner:119
  const configured = [];
  //  只有 tool 規則集、且只有 TOOL_TOLERATED_ENGINE_METHODS 這三個方法容忍引擎缺席（略過、不記入 configured）；
  //  其餘方法（以及 production 的任何方法）缺席仍是錯誤（照原樣丟 TypeError）——不可默默量一個半套的引擎。
  const call = (method, arg) => {
    if (isTool && TOOL_TOLERATED_ENGINE_METHODS.includes(method) && typeof engine[method] !== "function") return;
    engine[method](arg); configured.push(method);
  };

  //  英雄物件由 deps.heroLookup 補上（useLocalServer 的 opts.roster、challengeRunner:173-174 的 withHero）。
  //  ⚠ 依 CANONICAL_SEATS 重建（不是 setup 的插入順序）：每個 adapter 都以這份物件的走訪順序產出設定。
  const roster = hasRoster ? Object.fromEntries(Object.entries(bySeat(setup.roster)).map(([seat, row]) => [seat, {
    heroId: row.heroId, ...(Array.isArray(row.spells) ? { spells: [...row.spells] } : {}), hero: heroLookup(row.heroId),
  }])) : null;

  //  天賦選擇：useLocalServer:174-176（空集合 ⇒ null）；runner:130 不帶玩家選擇（setup.talentSelections 為 null）。
  let talentSelection = null, talentRaw = null;
  if (E.battleTalents) {
    const selected = H.selectBattleTalents(roster, setup.talentSelections ? clone(bySeat(setup.talentSelections)) : undefined);
    talentRaw = selected ?? null;
    talentSelection = selected && Object.keys(selected.players).length ? selected : null;
  }

  const blueCfg = resolved.blue?.config ?? null;
  //  賽果／重播的戰術名稱：修正表下取 resolver 的名稱（v21 文案），否則與之前相同取 config.name。
  const blueTacticName = templateBalance && typeof resolved.blue?.tacticName === "string" ? resolved.blue.tacticName : blueCfg?.name;
  let tacticMeta = null, itemsApplied = false;

  const STEPS = {
    //  useLocalServer:170-171；runner:122-125。challengeV20 從不呼叫（引擎保留預設 STANDARD）。
    layout() { if (E.layoutConfigured) call("configureObjectiveLayout", setup.objectiveLayout); },
    //  useLocalServer:204-207（紅方 []）；challengeRunner:139-142（雙方）。mods 為 null ⇒ 不呼叫。
    players() {
      if (!E.players.blue && !E.players.red) return;
      const mods = A.toEnginePlayerMods({ blue: clone(setup.playerSlots.blue), red: clone(setup.playerSlots.red) });
      if (mods) call("configurePlayers", mods);
    },
    //  useLocalServer:215-216；challengeRunner:177-178；runner:126-127。全中性 ⇒ null ⇒ 不呼叫。
    heroes() {
      if (!E.heroMods) return;
      const mods = A.toEngineHeroMods(roster, heroLookup);
      if (mods) call("configureHeroes", mods);
    },
    //  useLocalServer:220-229；runner:129-137。passives / curve 只疊在 skills 之上。
    skills() {
      if (!E.heroSkills) return;
      //  production（Live）：空選擇 ⇒ null（useLocalServer:176）。tool：v20 runner 把 selectBattleTalents 的結果原樣交出
      //  （空 players 時技能設定會多一個 `talents: {}`）⇒ 不收斂成 null。
      const skills = H.toEngineHeroSkills(roster, isTool ? talentRaw : talentSelection);
      if (skills) call("configureHeroSkills", skills);
      const passives = skills && E.heroPassives ? A.toEngineHeroPassives(roster) : null;
      if (passives) call("configureHeroPassives", passives);
      const curves = skills && E.heroPowerCurve ? A.toEngineHeroPowerCurve(roster) : null;
      if (curves) call("configureHeroPowerCurve", curves);
    },
    //  useLocalServer:237-247；challengeRunner:180-186；runner:138-140（meta: null）。
    //  ⚠ runner:138-141 對 archetypes／spells 無條件呼叫；這裡的「adapter 回空／null ⇒ 不呼叫」與之等價：
    //    roster 存在時 setup 契約要求 10 席位齊全 ⇒ toEngineArchetypes 必非空、每席 spells 由 builder 給齊
    //    ⇒ 兩者必呼叫（golden 18 個 runner 案逐筆證實）。空 roster 的 runner 路徑本來就會在 configureSpells(null) 拋錯。
    archetypes() {
      if (!E.archetypes) return;
      const archMods = H.toEngineArchetypes(roster);
      if (!archMods || !Object.keys(archMods).length) return;
      const blue = {}, red = {};
      for (const [pid, mod] of Object.entries(archMods)) (sideOfSeat(pid) === "red" ? red : blue)[pid] = mod;
      call("configureArchetypes", { blue, red,
        meta: isTool ? null : { version: H.COMBAT_ARCHETYPE_CONTRACT_VERSION, seats: Object.keys(archMods).length } });
    },
    //  useLocalServer:262-263；challengeRunner:188-189（spells 由 builder 依英雄推導後放進 roster）；runner:141。
    spells() {
      if (!E.spells) return;
      const mods = A.toEngineSpells(roster);
      if (mods) call("configureSpells", mods);
    },
    //  useLocalServer:270-280；challengeRunner:144-163；runner:143-144（std 對 std、meta: null）。
    match() {
      //  v31（TD-87）復活、v35（TD-102）戰鬥決策、v36 核心修正：緊接在 configureMatch 之後、順序固定；沒有戰術也要交。層不存在 ⇒ 不呼叫。
      const lateLayers = () => {
        if (reviveSeparate) call("configureHeroRevive", L.heroRevive);
        if (wantCombatDecision) call("configureCombatDecision", L.combatDecision);
        if (coreV36) call("configureCoreV36", coreV36);
        if (masteryCurve === "v2") call("configureSkillRhythm", Object.fromEntries(Object.entries(setup.loadout).map(([seat, x]) => [seat, x.skillLag])));
      };
      if (!E.match) { lateLayers(); return; }
      const redCfg = resolved.red.config;
      tacticMeta = isTool ? null
        : { tacticId: blueCfg.tacticId, tacticName: blueTacticName, version: A.MOBA_TACTIC_VERSION, opponentTacticId: redCfg.tacticId, ...(resolved.blue?.rebalanced === true ? { evidenceGoals: "unscored" } : {}) };
      if (wantPhases) {
        //  C3-1 core.v1：整場 knobs／identity 與每時期方針**一次** structuredClone ⇒ 副本裡「同一個物件」的關係原樣保留
        //  （三個時期沒有差異時，phases.<side>[i].knobs 就是 blue／red 那一份；Director 依參照反查 identity，R-4）。
        const m = clone({
          blue: resolved.blue.knobs, red: resolved.red.knobs,
          identity: L.tacticIdentity ? { blue: resolved.blue.identity, red: resolved.red.identity } : null,
          phases: { blue: resolved.blue.phases, red: resolved.red.phases },
        });
        call("configureMatch", { blue: m.blue, red: m.red, identity: m.identity, meta: tacticMeta, phases: m.phases, ...(hasLaneFrame ? { laneFrame: L.laneFrame } : {}), ...(hasJungleCamp ? { jungleCamp: L.jungleCamp } : {}), ...(hasInvasion ? { invasion: L.invasion } : {}), ...(hasSafeRoute ? { safeRoute: L.safeRoute } : {}), ...(hasTaskArbitration ? { taskArbitration: L.taskArbitration } : {}), ...(hasTaskCommit ? { taskCommit: L.taskCommit } : {}), ...(hasTacticExec ? { tacticExec: L.tacticExec } : {}), ...(hasHeroRevive && !reviveSeparate ? { heroRevive: L.heroRevive } : {}) });
        lateLayers();
        return;
      }
      call("configureMatch", {
        //  旋鈕由 resolver 投影好（凍結的結果）；交給引擎的是副本，引擎想改也不會碰到 resolver 的輸出。
        blue: clone(resolved.blue.knobs),
        red: clone(resolved.red.knobs),
        //  tacticIdentity 是規則集層（整份 ruleset 已進 setup 雜湊），不依賴 setup 資料 ⇒ 不需要也不放進 effectiveLayers。
        identity: L.tacticIdentity ? { blue: clone(resolved.blue.identity), red: clone(resolved.red.identity) } : null,
        meta: tacticMeta,
        //  C3-1 laneFrame：層不存在 ⇒ 鍵不出現（見上方 hasLaneFrame）。
        ...(hasLaneFrame ? { laneFrame: L.laneFrame } : {}),
        ...(hasJungleCamp ? { jungleCamp: L.jungleCamp } : {}),
        ...(hasInvasion ? { invasion: L.invasion } : {}),
        ...(hasSafeRoute ? { safeRoute: L.safeRoute } : {}),
        ...(hasTaskArbitration ? { taskArbitration: L.taskArbitration } : {}),
        ...(hasTaskCommit ? { taskCommit: L.taskCommit } : {}),
        ...(hasTacticExec ? { tacticExec: L.tacticExec } : {}),
        ...(hasHeroRevive && !reviveSeparate ? { heroRevive: L.heroRevive } : {}),
      });
      lateLayers();
    },
    //  production：useLocalServer:290-295（matchItemsConfig）；tool：runner:146-156（每側策略＋incomeK）。
    items() {
      if (!E.items) return;
      const cfg = isTool
        ? A.toEngineItems({ roster, heroLookup, defaultStrategy: "standard",
          strategies: Object.fromEntries(Object.keys(roster).map((pid) => [pid, tool.itemsStrategies[sideOfSeat(pid)]])) })
        : A.matchItemsConfig({ roster, heroLookup, buildStrategy: setup.buildStrategy });
      if (!cfg) return;
      call("configureItems", cfg);
      itemsApplied = true;
      if (isTool && tool.incomeK !== null && tool.incomeK !== undefined && tool.incomeK !== 1) engine.items.incomeK = tool.incomeK;
    },
  };
  //  C1：數學核心在任何 configure 之前決定（之後每一個步驟與每一個 tick 都用同一個核心）；層不存在 ⇒ 不呼叫。
  if (hasMathKernel) call("configureMathKernel", L.mathKernel);
  for (const step of ASSEMBLY_STEPS[order]) STEPS[step]();
  if (heroMechanics) call("configureHeroMechanics", { mode: "evo.v1", roster, version: setup.heroMechanicsVersion, policy: heroRegistered ? HERO_MECHANICS_POLICY : setup.heroMechanicsPolicy, playerSlots: setup.playerSlots });

  return {
    ok: true, engine, errors: [],
    applied: {
      objectiveLayout: setup.objectiveLayout,
      talentSelection,
      buildStrategy: itemsApplied ? (isTool ? { ...tool.itemsStrategies } : setup.buildStrategy) : null,
      tacticMeta,
      //  與 useLocalServer:188-191 beginReplayCapture 的 `config` 相同形狀。
      replayConfig: {
        ...(blueCfg?.tacticId ? { tacticId: blueCfg.tacticId, tacticName: blueTacticName ?? null } : {}),
        ...(talentSelection ? { battleTalentIds: Object.fromEntries(Object.entries(talentSelection.players).map(([seat, row]) => [seat, row.id])) } : {}),
      },
      configured,
      //  T4：這一場是用哪一份 deps 組的（見 describeAssemblerDeps）。不進 setup 雜湊——deps 不是輸入資料。
      depsFingerprint: depsFingerprintOf(deps),
    },
  };
}
