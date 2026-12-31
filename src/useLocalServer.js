// ============================================================================
//  useLocalServer.js  —  驅動水管（Local Server Pattern 的「伺服器」端）
//  - start()：建 MatchSetup → 唯一組裝器組出 LogicEngine，每 TICK_MS tick 一次並把 snapshot 推進 store
//  - 另一條 rAF 依「距上次 tick 的時間」更新 subTRef（0→1）→ 渲染端平滑內插
//  - stop()：停止
//  多人版：把 setInterval 那段換成 socket.on("snapshot", f => pushFrame(f))，
//          其餘（subTRef 內插、view）完全不動。見檔尾。
//
//  Phase 3a T4：引擎的建構與 configure* 全部交給 `assembleMatch`（battle/moba/matchAssembler.js），
//  輸入由純函式 `buildLiveMatchSetup`（battle/moba/liveMatchSetup.js）從 opts＋store 快照建成 MatchSetup。
//  本檔只留：讀快照、決定 seed（時鐘 fallback）、規則集壽命、Replay 擷取、呈現層 debug、節拍／追趕／存檔。
//  開局被拒 ⇒ start() 回 { ok:false, errors }、assemblyError 有值、引擎不啟動（不丟例外、不換規則重試）。
//  v20 golden 的 9 個 live 案經這條路逐位元重現（tools/check_live_setup_3a.mjs）。
// ============================================================================

import { useRef, useState, useCallback, useEffect } from "react";
import { useGameStore } from "./useGameStore.js";
import { useHeroProgressStore } from "./hero/heroProgressStore.js";
import { useProfileStore } from "./platform/profileStore.js";
import { aiTeamById, aiRosterAt } from "./platform/competition/aiTeams.js";
import { careerYearOf } from "./platform/time/worldClock.js";
import { HERO_ASSIGN } from "./data/roster.js";
import { beginReplayCapture } from "./battle/moba/replay/replayBuffer.js";
import { assembleMatch } from "./battle/moba/matchAssembler.js";
import { sharedMatchAssemblerDeps } from "./battle/moba/matchAssemblerDeps.js";
import { buildLiveMatchSetup, persistedLiveConfigOf } from "./battle/moba/liveMatchSetup.js";
import { resolveCareerRuleset } from "./battle/moba/careerRuleset.js";
import { liveOpponentDossier } from "./battle/moba/liveOpponentDossier.js";
//  TD-124：開局設定與上場名單隨本場一起存檔；恢復時照原樣接續，不再用當天的存檔重算。
import { createMatchStart, startPreparedMatch } from "./battle/moba/matchStartRecord.js";
//  Sprint 2A Recovery §2.6：落盤規則集無法沿用時不恢復（不靜默換規則）。
import { resumeRulesetVerdict } from "./battle/moba/resumeRulesetGuard.js";
//  Sprint 2A Recovery §2.4-4：配對頁啟動的 det.v2 幾何預熱若還沒做完，開戰組裝前同步完成剩下的段（沒啟動過 ⇒ 什麼都不做）。
import { finishDetGeometryPrewarm } from "./battle/moba/sim/prewarmDetGeometry.js";
//  Phase 3a-B（Owner 2026-10-25 Review 決策 4）：恢復時沿用的 binding 若含目前不提供的選擇 ⇒ 只提示，不改寫。
import { keptUnofferedChoices } from "./screens/moba/tacticBook/tacticBookOptions.js";
import { rulesetById, tacticalDirectorModeOf, templateBalanceOf, v36LayerOf } from "./platform/contracts/matchRuleset.js";
import { matchSetupHash } from "./platform/contracts/matchSetup.js";
//  旗標只在開局時讀一次（resolveCareerRuleset → resolveLiveRuleset），結果隨本場設定落盤。
import { FEATURE_FLAGS } from "./featureFlags.js";
import { attachTeamReview } from "./battle/moba/tactics/teamReviewObserver.js";
import { recordMechanics, mechanicFrame } from "./battle/moba/presentation/mechanics/mechanicTrack.js";
//  DEV 才讀 ?itemsDev=1（見 start() 內；正式 build 由 import.meta.env.DEV 折疊掉）
import { itemsDevRequested } from "./ui/itemsDevFlag.js";

/**
 * opts＋store 快照 → MatchSetup → 已配置好、尚未 tick 的引擎。**永不丟例外**。
 *
 * 被拒（輸入不合契約、查不到英雄…）⇒ `{ ok: false, stage, errors }`、`engine: null`：
 * 呼叫端不得開打，也不得改用另一套規則重試——那會是另一場模擬（Phase 3a T4 ruling 3b）。
 * 建 setup／組裝過程中任何例外同樣轉成 `stage: "exception"`，不外洩。
 *
 * @param {object} liveInputs buildLiveMatchSetup 的參數（opts／ruleset／seed／seedSource／profile／heroProgress／opponentTeam）
 * @returns {{ ok: boolean, stage: "MatchSetup"|"assembleMatch"|"exception"|null, errors: object[], setup: object|null,
 *             setupHash: string|null, engine: object|null, applied: object|null, buildStrategy: string|null, notes: string[] }}
 */
export function prepareLiveMatch(liveInputs) {
  const rejected = (stage, errors, notes = [], droppedChoices = []) => ({ ok: false, stage, errors, setup: null, setupHash: null, engine: null, applied: null, buildStrategy: null, notes, droppedChoices });
  try {
    const built = buildLiveMatchSetup(liveInputs);
    if (!built.ok) return rejected("MatchSetup", built.errors, built.notes, built.droppedChoices);
    const assembled = assembleMatch(built.setup, sharedMatchAssemblerDeps());
    if (!assembled.ok) return rejected("assembleMatch", assembled.errors, built.notes, built.droppedChoices);
    return { ok: true, stage: null, errors: [], setup: built.setup, setupHash: matchSetupHash(built.setup),
      engine: assembled.engine, applied: assembled.applied, buildStrategy: built.buildStrategy, notes: built.notes, droppedChoices: built.droppedChoices ?? [], templateSubstitution: built.templateSubstitution ?? null };
  } catch (error) {
    return rejected("exception", [{ code: "assembly_exception", field: "$", message: String(error?.message ?? error) }]);
  }
}

// ============================================================================
//  S29：simTime / presentationTime / playbackRate 明確分離
//
//    simTime          引擎世界時間。**每 tick 固定推進 DT_SIM 模擬秒**，與真實時間、
//                     與瀏覽器 FPS、與 playbackRate 全部無關 ⇒ 同 seed 必得同結果。
//    playbackRate     只改「兩次 tick 之間的真實毫秒數」，不改 dt ⇒ 1×/2×/4×
//                     **不可能**改變模擬結果（S29 §九測試 9、10）。
//    presentationTime 真實牆鐘時間；rAF 只用它算子幀進度 subT（0→1）做內插。
//                     渲染幀率高低只影響「內插得多平滑」，不影響英雄的世界移動速度
//                     （S29 §11 紅線：禁止用 FPS 綁定遊戲速度）。
//
//  tickMs(rate) = DT_SIM × 1000 / rate ⇒ 1× 500ms、2× 250ms、4× 125ms。
//  舊版寫死 TICK_MS=130 + DT_SIM=0.5 ⇒ 固定 3.85 倍速且無法調整。
// ============================================================================
const DT_SIM = 0.5;              // 每個模擬步固定推進 0.5 模擬秒（**永遠不隨倍速改變**）
export const PLAYBACK_RATES = [1, 2, 4];
export const DEFAULT_RATE = 2;   // 22.5 模擬分 ⇒ 約 11 真實分；觀感移速 9 單位/真實秒
export const tickMsFor = (rate) => (DT_SIM * 1000) / rate;
//  恢復追趕每塊最多占用主執行緒的毫秒數（其餘時間讓瀏覽器畫進度條、回應輸入）。只影響追趕的切法，不影響結果。
const CATCH_UP_BUDGET_MS = 60;

export function useLocalServer() {
  const engineRef = useRef(null);
  const intervalRef = useRef(null);
  const rafRef = useRef(null);
  const ffRef = useRef(null);          // S29B3：fastForward 的分塊排程
  const catchUpRef = useRef(null);     // 恢復進行中比賽：分塊追上保存時間的排程
  const lastTick = useRef(0);
  const rateRef = useRef(DEFAULT_RATE);
  const activeMatchRef = useRef(null);
  const lastPersistAt = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(DEFAULT_RATE);
  const [fastForwarding, setFastForwarding] = useState(false);
  //  恢復進度（null = 沒有在追趕）{ doneSec, totalSec }。只給畫面顯示，不進引擎、不進存檔。
  const [resumeProgress, setResumeProgress] = useState(null);
  //  開局被拒（null = 沒有錯誤）{ stage, errors }。畫面據此顯示訊息；引擎沒有啟動。
  const [assemblyError, setAssemblyError] = useState(null);
  //  Phase 3a-B（Owner 2026-10-25 決策 4）：本場沒用到的戰術選擇（旗標回滾、DEV 旁路等）⇒ 畫面上要看得到，不只寫進主控台。
  const [droppedNotice, setDroppedNotice] = useState(null);
  //  每次 start()／stop() 遞增：?shot= 模式下開局要等動態 import，回來時若已不是同一次啟動就不得再開節拍。
  const startTokenRef = useRef(0);

  const persistActiveSnapshot = useCallback(({ status = "active", force = false } = {}) => {
    const eng = engineRef.current;
    const info = activeMatchRef.current;
    if (!eng || !info?.sessionId) return;
    const now = Date.now();
    if (!force && now - lastPersistAt.current < 1400) return;
    lastPersistAt.current = now;
    const st = useProfileStore.getState();
    const payload = {
      mode: info.mode,
      snapshot: eng.snapshot(),
      simulationTimeSec: eng.t,
      phase: "battle",
      config: info.config,
      status,
      now,
    };
    if (status === "paused") st.pauseActiveMatch(payload);
    else st.saveActiveMatchSnapshot(payload);
  }, []);

  const stop = useCallback(() => {
    clearInterval(intervalRef.current); cancelAnimationFrame(rafRef.current);
    clearTimeout(ffRef.current); clearTimeout(catchUpRef.current);
    intervalRef.current = null; rafRef.current = null; ffRef.current = null; catchUpRef.current = null;
    startTokenRef.current += 1;
    setPlaying(false); setResumeProgress(null);
  }, []);

  /**
   * S29B3：Debug「快速完成比賽」——把**同一顆引擎**安全推進到終局。
   *  - 分塊（每個 macrotask 20 模擬秒）+ 每 2 模擬秒 push 一幀
   *    ⇒ Replay 取樣（FRAME_INTERVAL_S=2）與 Timeline 事件流完整，不是跳幀作弊。
   *  - 終局幀走既有 useBattleFeed 流程 ⇒ BattleResult / 發獎（transactionId 冪等）/
   *    Replay 定稿與正常對局**同一條路** ⇒ 不可能重複發獎、不像重新開始。
   *  - 不 new 引擎、不改 dt、不碰 rng ⇒ 結果與讓它自然跑完逐位元相同。
   *  僅供單機測試（UI 由 isDebugMode() 閘門控制；本函式自身不做 UI 判斷）。
   */
  const fastForward = useCallback(() => {
    const eng = engineRef.current;
    if (!eng || eng.over || ffRef.current) return;
    setFastForwarding(true);
    clearInterval(intervalRef.current); intervalRef.current = null;   // 停正常節拍
    const step = () => {
      let sincePush = 0;
      for (let i = 0; i < 40 && !eng.over; i++) {          // 40 tick = 20 模擬秒/塊
        eng.tick(DT_SIM);
        sincePush += DT_SIM;
        if (sincePush >= 2 && !eng.over) { useGameStore.getState().pushFrame(mechanicFrame(eng, eng.snapshot())); sincePush = 0; }
      }
      useGameStore.getState().pushFrame(mechanicFrame(eng, eng.snapshot()));
      persistActiveSnapshot({ status: "active", force: true });
      lastTick.current = performance.now();
      if (eng.over || eng.t > 5400) { ffRef.current = null; setFastForwarding(false); stop(); return; }   // 5400s = 安全上限
      ffRef.current = setTimeout(step, 0);
    };
    step();
  }, [persistActiveSnapshot, stop]);

  /** 切換播放倍率：只重排 setInterval 的間隔，**不碰引擎、不碰 dt** ⇒ 結果不變。 */
  const setRate = useCallback((next) => {
    const r = PLAYBACK_RATES.includes(next) ? next : DEFAULT_RATE;
    rateRef.current = r; setRateState(r);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      const eng = engineRef.current;
      intervalRef.current = setInterval(() => {
        eng.tick(DT_SIM);                       // ⚠ dt 恆為 DT_SIM
        useGameStore.getState().pushFrame(mechanicFrame(eng, eng.snapshot()));
        //  與 start() 的節拍相同：換倍率後仍要定期保存進度，否則重新整理後會從換倍率那一刻重來
        persistActiveSnapshot({ status: "active" });
        lastTick.current = performance.now();
        if (eng.over) stop();
      }, tickMsFor(r));
    }
  }, [persistActiveSnapshot, stop]);

  const start = useCallback((opts = {}) => {
    stop();
    setFastForwarding(false);
    const { pushFrame, subTRef } = useGameStore.getState();
    //  ── Milestone O7：權威 seed ─────────────────────────────────────────
    //  seed 一律優先取自 **MatchSession**（gateway 在配對時決定、經一次性令牌
    //  啟動後存進 `matchmaking.launch`）。同一個 session 恢復或重播 ⇒ 同一個
    //  引擎 seed ⇒ 同一份初始戰鬥狀態。
    //  ⚠ 引擎要求奇數 seed（既有慣例），因此做一次**決定性**正規化 `| 1`，
    //    同一個 session seed 永遠映射到同一個引擎 seed。
    //  沒有 session 時（debug harness / 舊路徑）才退回舊行為，並標記來源，
    //  讓驗證器與追蹤鏈看得出這一場不是權威場次。
    //  ⚠ 這裡只決定**來源**並交出原始值：有 session seed 就用它，否則讀時鐘（時鐘只在這裡讀）。
    //    正規化（session：`(seed >>> 0) | 1`；local：`(seed & 0xffff) | 1`）在純函式 builder 的 normalizeLiveSeed，
    //    引擎實際用的 seed 是 setup.seed。
    const authoritative = Number.isFinite(opts.seed);
    const rawSeed = authoritative ? opts.seed : Date.now();

    //  ── Phase 3a T4：規則集壽命 ─────────────────────────────────────────
    //  開局時解析一次（旗標 → resolveRulesetForMode），寫進本場設定（activeMatch.config.ruleset）；
    //  恢復同一個 session 時沿用落盤值、不重讀旗標（正式站中途換 bundle 也不會改變同一場的規則）。
    //  舊存檔沒有 ruleset ⇒ 依目前旗標（＝v20 每次開局讀旗標的行為）。
    //  DEV 網址開關（?heroSkillsDev=1／?itemsDev=1）只在 DEV build 讀，且只會變成 kind:"tool" 規則集；
    //  正式 build 的 import.meta.env.DEV 是常數 false ⇒ 整段與 itemsDevRequested 一起被移除。
    const profileState = useProfileStore.getState();
    const persisted = persistedLiveConfigOf(profileState.matchmaking?.session ?? null, opts.sessionId ?? null);
    const devSwitches = import.meta.env.DEV
      ? { heroSkills: new URLSearchParams(window.location.search).get("heroSkillsDev") === "1", items: itemsDevRequested() }
      : null;
    //  TD-100／TD-101（Owner 2026-12-20）：DEV 專用的 moba-sim.v34 對戰預覽（career.v34）。三個條件同時成立才生效：
    //  ① DEV build（正式 build 的 import.meta.env.DEV 是常數 false ⇒ 整段被移除，tools/core-td100/check_v34_dev_preview.mjs 掃 bundle）；
    //  ② 網址帶 ?v34Dev=1；③ 這一場是「快速練習」（零永久影響：不寫戰績、不給成長、不進賽季帳本）。
    //  恢復進行中場次一律沿用落盤規則集（不在這裡改）。不碰 resolveLiveRuleset、不加旗標 ⇒ 正式規則集與解析器不變。
    const v34DevRequested = import.meta.env.DEV === true && new URLSearchParams(window.location.search).get("v34Dev") === "1";
    const v34DevPreview = v34DevRequested && !persisted?.ruleset && profileState.matchPracticeContext?.().activePractice === true;
    if (v34DevRequested && !v34DevPreview) console.info("[useLocalServer] ?v34Dev=1 ignored: the v34 preview only runs in a quick-practice match that is not being resumed");
    //  Tactical AI v35（Owner 核准 v34／v35 DEV 對照預覽）：同樣三個條件，網址改帶 ?v35Dev=1 ⇒ career.v35（v34 全部行為＋CombatDecision.v1）。
    //  兩個開關同時帶 ⇒ 用 v35。守門：tools/core-v35-release/check_v35_dev_static.mjs（含 bundle 掃描）。
    const v35DevRequested = import.meta.env.DEV === true && new URLSearchParams(window.location.search).get("v35Dev") === "1";
    const v35DevPreview = v35DevRequested && !persisted?.ruleset && profileState.matchPracticeContext?.().activePractice === true;
    if (v35DevRequested && !v35DevPreview) console.info("[useLocalServer] ?v35Dev=1 ignored: the v35 preview only runs in a quick-practice match that is not being resumed");
    const resolvedRuleset = v35DevPreview ? { ruleset: rulesetById("career.v35"), source: "dev" } : v34DevPreview ? { ruleset: rulesetById("career.v34"), source: "dev" } : resolveCareerRuleset({
      flags: FEATURE_FLAGS, persisted: persisted?.ruleset ?? null, dev: devSwitches, allowTool: import.meta.env.DEV === true,
    });
    const { ruleset } = resolvedRuleset;
    //  Sprint 2A Recovery §2.6：有落盤規則集卻無法沿用（E1～E3），或落盤 simVersion 與登記不一致 ⇒ 不開打、不換規則。
    //  正常入口（AppShell.resumeActiveMatch）在進畫面前就已作廢這一場；走到這裡是後備：畫面顯示原因，
    //  玩家可用既有的「放棄本場」收尾。⚠ 必須在 setActiveMatchContext 之前，否則換過的規則集會被寫回存檔。
    const resumeVerdict = resumeRulesetVerdict({ persisted: persisted?.ruleset ?? null, flags: FEATURE_FLAGS, allowTool: import.meta.env.DEV === true, resolved: resolvedRuleset });
    if (!resumeVerdict.ok) {
      const errors = [{ code: resumeVerdict.code, field: "ruleset", message: resumeVerdict.message }];
      console.error(`[useLocalServer] live match not resumed (${resumeVerdict.code}): persisted ruleset ${resumeVerdict.rulesetId ?? "?"} cannot be reused`);
      engineRef.current = null;
      activeMatchRef.current = null;
      setAssemblyError({ stage: "resumeRuleset", errors });
      return { ok: false, errors };
    }

    //  ── MatchSetup（純函式 builder）→ 唯一組裝器 ─────────────────────────
    //  疲勞 loadout（Battle Condition UX）、選手素質 slots（Sprint28／Milestone E）、名單（Milestone H／J／M1）、
    //  天賦（heroBattleTalentsV1）、出裝（Item System M3d；沒選 ⇒ standard）、紅方戰術（TD-HI5：對手隊伍 style）、
    //  Objective Layout（v16：恢復時沿用存檔值）全部在 liveMatchSetup.js 推導；呼叫順序與短路在 matchAssembler.js。
    //  heroDatabase 只經共用 deps 注入，不進組裝器。
    const liveInputs = {
      opts, ruleset, seed: rawSeed, seedSource: authoritative ? "session" : "local",
      profile: { players: profileState.players ?? [], lineup: profileState.lineup ?? null },
      heroProgress: { loadout: useHeroProgressStore.getState().getLoadout(), progress: useHeroProgressStore.getState().progress },
      opponentTeam: opts.opponentId ? aiTeamById(opts.opponentId) : null,
      //  moba-sim.v34（TD-100）：紅方選手＝對手當年的名單（與 seasonState.rostersFor 同一個來源；決定性、不落盤）。
      //  只有 masteryLoadout "drafted" 的規則集會讀這兩項；career.v32p 以前完全不讀。
      opponentRoster: opts.opponentId && aiTeamById(opts.opponentId)
        ? aiRosterAt(aiTeamById(opts.opponentId), careerYearOf(profileState.meta?.days ?? 0).year) : null,
      defaultHeroAssign: HERO_ASSIGN,
      //  moba-sim.v36：對手每位選手自己的英雄熟練（與選角畫面同一支函式）。其他規則集不推導、不讀。
      ...(v36LayerOf(ruleset, "aiMastery") !== "ai.neutral.v1" ? { opponentMastery: liveOpponentDossier({ rule: v36LayerOf(ruleset, "aiMastery"), opponentId: opts.opponentId ?? null, days: profileState.meta?.days, seasonState: profileState.competitionByMode?.moba ?? null }) } : {}),
    };
    finishDetGeometryPrewarm();
    //  TD-124：有開局紀錄（同一場恢復）⇒ 用紀錄組引擎；沒有 ⇒ 照存檔建立（新的一場，或舊版本開的場次）。
    const prepared = startPreparedMatch({ config: persisted, prepare: () => prepareLiveMatch(liveInputs) });
    if (!prepared.ok) {
      //  不開打、不重試、不換規則：把原因交給畫面（GameView 的 battle-assembly-error），錯誤碼記一次。
      console.error(`[useLocalServer] live match not started (${prepared.stage}): ${prepared.errors.map((e) => `${e.code}@${e.field}`).join(", ")}`, prepared.errors);
      engineRef.current = null;
      activeMatchRef.current = null;
      setAssemblyError({ stage: prepared.stage, errors: prepared.errors });
      return { ok: false, errors: prepared.errors };
    }
    setAssemblyError(null);
    for (const note of prepared.notes) console.warn(`[useLocalServer] ${note}`);
    {
      //  本場拿掉的（droppedChoices）＋本場沿用、但戰術書目前不提供的（kept；恢復中的比賽才會出現，戰術一律不改寫）。
      const blueTac = prepared.setup?.tactic?.blue;
      //  Phase 3a-B 第一階段：kept 用本場規則集的修正表算（與戰術書同一份提供清單）；v20＋binding 時另帶「模板被替換」（不無聲換模板）。
      const kept = blueTac?.kind === "binding" ? keptUnofferedChoices(blueTac.binding, tacticalDirectorModeOf(prepared.setup.ruleset), templateBalanceOf(prepared.setup.ruleset)) : [];
      const dropped = prepared.droppedChoices ?? [];
      const substitution = prepared.templateSubstitution ?? null;
      const recalculated = prepared.recalculated === true;
      setDroppedNotice(dropped.length || kept.length || substitution || recalculated ? { dropped, kept, substitution, recalculated } : null);
    }
    const eng = prepared.engine;
    //  teamReview.v1（MOBA Modular Feature Recovery 線 B；旗標 mobaTeamReviewV29，預設關）：只讀觀測器，掛在第一個 tick 之前。
    //  不是規則集層、不進 setup 雜湊；引擎上只多不可列舉的欄位 ⇒ 比賽逐 tick 不變（tools/mfr/check_team_review.mjs）。
    if (FEATURE_FLAGS.mobaTeamReviewV29 === true) attachTeamReview(eng);
    //  TD-128：英雄機制的呈現紀錄（專屬特效與重播用）。只讀、掛在第一個 tick 之前；規則集沒有機制層 ⇒ 什麼都不掛。
    //  只有推給畫面的 snapshot 會帶（mechanicFrame）；存檔用的 eng.snapshot() 不變。
    recordMechanics(eng);
    const { objectiveLayout, talentSelection, replayConfig } = prepared.applied;
    const { setup, setupHash, buildStrategy } = prepared;

    const replayRoster = talentSelection ? Object.fromEntries(Object.entries(opts.roster).map(([seat, row]) => [seat, {
      ...row, ...(talentSelection.players[seat] ? { battleTalentId: talentSelection.players[seat].id } : {}),
    }])) : opts.roster;
    // Sprint26：開始重播擷取（seed / 戰術只有這裡拿得到；frames 由 useBattleFeed 取樣）
    // Milestone I-close：連同**本場生效名單**一起交出去。舊 replay 只有 {id,side,role}，
    //   重播時完全不知道誰用哪隻英雄、帶什麼召喚師技能 ⇒ 同一場比賽「現場」與「重播」
    //   是兩份不同的資訊。roster 只有十筆，容量影響可忽略（frames 才是大宗）。
    //   config（tacticId／tacticName／battleTalentIds）由組裝器回傳，形狀與 v20 相同。
    beginReplayCapture({
      seed: setup.seed,
      //  O7：這一場是不是權威場次（由 MatchSession 指定 seed）
      sessionId: opts.sessionId ?? null,
      seedSource: setup.meta.seedSource,
      objectiveLayout,
      config: replayConfig,
      roster: replayRoster ?? null,
    });

    //  ── Milestone M1.6：戰鬥判定 Debug（呈現層，留在 hook）────────────────
    //  只有 `?diag=1` / `?shot=` 時開啟。不開 ⇒ 引擎不輸出 `debug` 區塊
    //  ⇒ snapshot 形狀與既有契約逐位元相同（Replay / BattleResult 不受影響）。
    //  debugOn 只是觀測旗標（不改模擬）⇒ 在組裝之後才開與 v20 的位置等價。
    const qs = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    if (qs && (qs.get("diag") === "1" || qs.has("shot"))) eng.enableCombatDebug(true);

    const activeConfig = {
      phase: "battle",
      draft: opts.draft ?? null,
      tactic: opts.tactic ?? null,
      //  Phase 3a T12：戰術書開的場次另存 binding（恢復時沿用同一份計畫）；沒有 ⇒ 不寫這個欄位（存檔形狀與 T12 之前相同）
      ...(opts.tacticPlanBinding ? { tacticPlanBinding: opts.tacticPlanBinding } : {}),
      ...(talentSelection && opts.talentSelections ? { talentSelections: opts.talentSelections } : {}),
      //  M3d：裝備系統真的開著才寫進本場設定（OFF 時存檔形狀與 M3d 之前相同）
      ...(buildStrategy ? { buildStrategy } : {}),
      //  v16：本場 Objective Layout（恢復時由 GameView 帶回 opts.objectiveLayout，整場不換）
      objectiveLayout,
      //  Phase 3a T4：本場規則集（恢復時沿用）與 setup 身分雜湊（追蹤／對等用）
      ruleset: setup.ruleset,
      matchSetupHash: setupHash,
      //  TD-124：完整開局設定＋五個席位的選手（約 8 KB；恢復時沿用同一份，換場就跟著場次一起換掉）
      matchStart: prepared.source === "record" ? persisted.matchStart : createMatchStart({ setup, setupHash, players: profileState.players ?? [], lineup: profileState.lineup ?? null }),
    };
    activeMatchRef.current = {
      sessionId: opts.sessionId ?? null,
      mode: opts.mode ?? null,
      config: activeConfig,
    };
    if (opts.sessionId) {
      useProfileStore.getState().setActiveMatchContext({ phase: "battle", config: activeConfig });
    }
    // R63：恢復不是重開新局。以同一 seed／同一正式設定 deterministic replay 到
    // 上次保存的模擬時間，再由同一顆 engine 繼續 tick。
    // 恢復卡頓修正：原本整段在主執行緒一次跑完（20 分鐘的比賽 = 2400 tick，慢機器上數十秒完全無回應）。
    // 改成分塊：每塊最多佔主執行緒 CATCH_UP_BUDGET_MS，塊與塊之間讓出給瀏覽器畫進度條。
    // tick 序列（次數、dt、順序）與原本完全相同 ⇒ 決定性不變、結果逐位元相同。
    // ⚠ 追趕期間 engineRef 保持 null：此時離開畫面的 persistActiveSnapshot 會是 no-op，
    //   不會把「還沒追上」的較早時間寫回存檔、害下次恢復倒退。
    const resumeTimeSec = Math.max(0, Number(opts.resumeTimeSec) || 0);
    const beginLive = () => {
      catchUpRef.current = null;
      setResumeProgress(null);
      engineRef.current = eng;
      const boot = mechanicFrame(eng, eng.snapshot()); pushFrame(boot); pushFrame(boot); // prev == snapshot
      lastTick.current = performance.now();
      intervalRef.current = setInterval(() => {
        eng.tick(DT_SIM);                    // ⚠ dt 恆為 DT_SIM，與 playbackRate 無關
        useGameStore.getState().pushFrame(mechanicFrame(eng, eng.snapshot()));
        persistActiveSnapshot({ status: "active" });
        lastTick.current = performance.now();
        if (eng.over) stop();
      }, tickMsFor(rateRef.current));

      // presentationTime：只用來算子幀進度（0→1）供渲染內插。
      //   渲染 FPS 高低 ⇒ 只影響內插取樣密度，**不影響英雄的世界移動速度**。
      const loop = () => {
        subTRef.current = Math.min(1, (performance.now() - lastTick.current) / tickMsFor(rateRef.current));
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
      setPlaying(true);
    };
    engineRef.current = null;   // 上一場／上一次的引擎不得在追趕期間被存檔或快轉碰到
    let replayGuard = 0;
    const needsCatchUp = () => !eng.over && eng.t < resumeTimeSec && replayGuard < 12000;
    const launch = () => {
      if (!needsCatchUp()) { beginLive(); return; }
      setResumeProgress({ doneSec: 0, totalSec: resumeTimeSec });
      const catchUp = () => {
        const until = performance.now() + CATCH_UP_BUDGET_MS;
        while (needsCatchUp() && performance.now() < until) { eng.tick(DT_SIM); replayGuard += 1; }
        if (!needsCatchUp()) { beginLive(); return; }
        setResumeProgress({ doneSec: eng.t, totalSec: resumeTimeSec });
        catchUpRef.current = setTimeout(catchUp, 0);
      };
      catchUpRef.current = setTimeout(catchUp, 0);
    };
    //  ── Phase 3a T4 瀏覽器對等鉤子（只有 ?shot= 才掛，同 __ESMO_COMBAT_FEEDBACK 模式）──────────
    //  頁面 setup 雜湊、builder 輸入、與 golden 相同的逐 tick 串流雜湊 ⇒ Node 可在同一個 tick 重算比對
    //  （tools/browser_check_live_assembly_parity_3a.mjs）。串流雜湊模組只在這裡動態載入（不進主 bundle）；
    //  它必須在第一個 tick 之前包住 eng.tick ⇒ ?shot= 模式的第一個 tick 等 import 回來才開始
    //  （只延後節拍的起點，tick 序列與 dt 不變；期間 engineRef 為 null，與追趕期間相同）。
    //  startToken：等待期間被 stop()／再次 start() 取代 ⇒ 這一次不得再開節拍。
    if (qs && qs.has("shot")) {
      const token = startTokenRef.current;
      const { draft: _draft, ...setupOpts } = opts;
      import("./battle/moba/debug/engineStreamHash.js").then((m) => {
        if (startTokenRef.current !== token) return;
        //  鉤子只是驗收用的觀測：掛的過程丟任何例外（序列化、雜湊…）都不得讓比賽開不了 ⇒ 記一筆、照常開打。
        try {
          const stream = m.engineStreamHash(eng, 20);
          window.__ESMO_MATCH_SETUP_HASH = setupHash;
          window.__ESMO_MATCH_SETUP = JSON.parse(JSON.stringify(setup));
          window.__ESMO_LIVE_SETUP_INPUTS = JSON.parse(JSON.stringify({ ...liveInputs, opts: setupOpts,
            //  Phase 3a-B：career.v21 的 AI 教練讀對手名單 ⇒ 交出整份隊伍資料（只 id／style 的話 Node 端重建會排不出教練計畫）。
            opponentTeam: liveInputs.opponentTeam ?? null }));
          window.__ESMO_ENGINE_STREAM_HASH = () => ({
            setupHash, ticks: stream.ticks, t: eng.t, streamHash: stream.hex, stateHash: m.engineStateHash(eng),
            depsFingerprint: prepared.applied.depsFingerprint,
          });
        } catch (error) {
          console.warn("[useLocalServer] parity hooks could not be attached; the match starts without them", error);
        }
        launch();
      }, (error) => {
        console.warn("[useLocalServer] parity hooks unavailable (stream hash module failed to load)", error);
        if (startTokenRef.current === token) launch();
      });
    } else {
      launch();
    }
    return { ok: true, errors: [], matchSetupHash: setupHash };
  }, [persistActiveSnapshot, stop]);

  const pause = useCallback(() => {
    persistActiveSnapshot({ status: "paused", force: true });
    stop();
  }, [persistActiveSnapshot, stop]);

  useEffect(() => () => {
    // Battle view 卸載＝玩家離開或 refresh；完成後 session 已是 terminal，
    // 這個寫入會自然 no-op，不會覆蓋 finished result。
    persistActiveSnapshot({ status: "paused", force: true });
    stop();
  }, [persistActiveSnapshot, stop]);
  return { playing, start, stop, pause, fastForward, fastForwarding, engineRef, rate, setRate, rates: PLAYBACK_RATES, resumeProgress, assemblyError, droppedNotice, dismissDroppedNotice: () => setDroppedNotice(null) };
}

// ── 多人版（示意）──────────────────────────────────────────────────────────
// export function useRemoteServer(socket) {
//   useEffect(() => {
//     const { pushFrame, subTRef } = useGameStore.getState();
//     socket.on("snapshot", (frame) => { pushFrame(frame); /* 重置由 pushFrame 處理 */ });
//     let last = performance.now(), raf;
//     const loop = (now) => { subTRef.current = Math.min(1, (now - last) / SERVER_TICK_MS); raf = requestAnimationFrame(loop); };
//     socket.on("snapshot", () => { last = performance.now(); });
//     raf = requestAnimationFrame(loop);
//     return () => { socket.off("snapshot"); cancelAnimationFrame(raf); };
//   }, [socket]);
// }
