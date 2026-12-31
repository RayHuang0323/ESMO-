// ============================================================================
//  battle/moba/replay/replayBuffer.js — 重播擷取緩衝（Sprint26）
//
//  性質：純 JS 模組（非 React、非 zustand Store、不寫 localStorage）。
//    只保存「當前 session 的最近一場」MOBA 重播——localStorage 容量不適合
//    完整 frames（估算見 mobaReplay.js 檔頭），刻意不持久化，文件已標明。
//
//  生命週期：
//    begin()    ← useLocalServer.start（拿得到 seed / tactic 的唯一位置）
//    capture()  ← useBattleFeed 每幀（內部依 FRAME_INTERVAL_S 取樣；未 begin 則 no-op）
//    finalize() ← useBattleFeed 終局（events = battleStore.log、matchId 與結算同源）
//
//  保證：本模組**只讀** snapshot，不呼叫 LogicEngine、不碰任何 Store
//    → 擷取與重播都不可能觸發發獎 / 入史 / 統計。
//
//  Item System M3e：snapshot 帶 `items`（itemsV1 開啟）時，每個 snapshot 依 seq 收購買事件、
//    第一格 frame 記 baseline（6 格＋lastSeq＋策略），finalize 附加 optional `itemMeta`／`purchases`
//    （格式見 battle/moba/items/itemReplay.js）。沒有 `items` ⇒ 一個欄位都不加，與 M3e 之前逐欄相同。
// ============================================================================
import {
  createMobaReplay, snapshotToFrame, FRAME_INTERVAL_S, MAX_FRAMES,
} from "../../../platform/contracts/mobaReplay.js";
import { WORLD_BOUNDS, LANES, RIVER } from "../../../gameData.js";
import { encodeItemsReplay, itemsBaselineFromSnapshot } from "../items/itemReplay.js";
import { encodeMechanics } from "../presentation/mechanics/mechanicReplay.js";
import { createCombatStateCapture, ingestCombatStates, encodeCombatStatesReplay, ingestObjectiveEvents, encodeObjectiveEvents } from "./combatStateReplay.js";

let cap = null;        // 進行中的擷取 { seed, config, startedAt, frames, playersMeta, towersMeta, lastT, truncated }
let current = null;    // 最近一場完成的 MobaReplay.v1（session 記憶體，最多 1 場）

/** 開始擷取新一場（覆蓋上一場的進行中擷取；已完成的 current 保留到下一次 finalize）。 */
export function beginReplayCapture({ seed = null, config = {}, roster = null, objectiveLayout = null } = {}) {
  cap = {
    seed, config, roster, objectiveLayout, startedAt: Date.now(), frames: [], playersMeta: [], towersMeta: {}, objectivesMeta: [],
    pendingFx: new Map(), seenFx: new Set(),
    items: null,
    mechanics: null,   // TD-128：英雄機制的呈現紀錄（只有帶機制層的規則集才有；引擎外的唯讀紀錄，這裡只留參考）
    combatStates: createCombatStateCapture(),   // CombatState.v1：持續狀態區間（每個 snapshot 都收）
    lastT: -Infinity, truncated: false,
    mapMeta: {
      bounds: { ...WORLD_BOUNDS },
      lanes: Object.fromEntries(Object.entries(LANES).map(([k, pts]) => [k, pts.map((p) => ({ ...p }))])),
      river: { width: RIVER.width, points: RIVER.points.map((p) => ({ ...p })) },
    },
  };
}

/** 每幀呼叫：依間隔取樣；終局幀一定收。未 begin / 已達上限 → no-op。 */
export function captureReplayFrame(snap) {
  if (!cap || !snap) return;
  if (cap.truncated) return;
  // H.3：Replay 每 2 秒存一個 frame，但技能事件只有 0.35–0.8 秒。每個 runtime
  // snapshot 先收進目前取樣窗，否則絕大多數技能會剛好落在兩幀之間而永久遺失。
  for (const f of snap.fx ?? []) {
    const id = f?.id;
    if (!id || cap.seenFx.has(id)) continue;
    cap.seenFx.add(id);
    cap.pendingFx.set(id, { ...f });
  }
  // M3e：購買事件同樣每個 snapshot 都收（引擎只留最近 40 筆）。第一個 snapshot 必定成為 frame 0
  //   （lastT = -Infinity）⇒ baseline 的時間＝replay 的起點。
  if (snap.items) {
    if (!cap.items && cap.frames.length === 0) {
      const baseline = itemsBaselineFromSnapshot(snap);
      if (baseline) cap.items = { baseline, events: new Map() };
    }
    if (cap.items) {
      for (const e of snap.items.purchases ?? []) {
        if (Number.isInteger(e?.seq) && e.seq > cap.items.baseline.seq && !cap.items.events.has(e.seq)) cap.items.events.set(e.seq, e);
      }
    }
  }
  if (snap.mechanics) cap.mechanics = snap.mechanics;
  //  CombatState.v1：持續狀態不靠 frame 取樣——每個 snapshot 收進行中＋依 seq 收結束紀錄。
  if (snap.combatStates) ingestCombatStates(cap.combatStates, snap.combatStates);
  if (snap.objectiveLog) ingestObjectiveEvents(cap.combatStates, snap.objectiveLog);   // v16：大型物件事件（依 seq）
  const due = snap.ts - cap.lastT >= FRAME_INTERVAL_S || snap.over;
  if (!due || snap.ts === cap.lastT) return;
  if (cap.frames.length >= MAX_FRAMES) { cap.truncated = true; return; }
  if (cap.frames.length === 0) {
    if (snap.players.some((p) => p.heroSkills && Object.values(p.heroSkills).some((skill) => skill.level))) {
      cap.config = { ...cap.config, heroSkillBaseRules: Object.fromEntries(snap.players
        .filter((p) => p.heroSkills)
        .map((p) => [p.id, Object.fromEntries(Object.entries(p.heroSkills)
          .map(([slot, live]) => [slot, live.rule]))])) };
    }
    //  moba-sim.v38：技能銜接延遲每席固定 ⇒ 存一次，重播的技能卡和當場一致（舊規則集沒有這一層 ⇒ 不加欄位）。
    if (snap.players.some((p) => p.skillLag !== undefined)) cap.config = { ...cap.config, skillLag: Object.fromEntries(snap.players.map((p) => [p.id, p.skillLag])) };
    //  Hero Power Curve v1：曲線是英雄的靜態資料 ⇒ 只記「本場有開」，重播由 heroId＋frame 等級還原同一個倍率。
    if (snap.players.some((p) => p.powerCurve)) cap.config = { ...cap.config, heroPowerCurveOn: true };
    //  Hero Passive Runtime v2：規則 meta 存一次（frame.pp 只存即時數值）。
    if (snap.players.some((p) => p.heroPassive)) {
      cap.config = { ...cap.config, heroPassiveMeta: Object.fromEntries(snap.players
        .filter((p) => p.heroPassive)
        .map((p) => [p.id, { trigger: p.heroPassive.trigger, icd: p.heroPassive.icd, tier: p.heroPassive.tier ?? null }])) };
    }
    //  Milestone I-close：playersMeta 追加 optional 欄位（版本仍是 MobaReplay.v1）。
    //    舊 replay 沒有這些欄 ⇒ 消費端讀到 undefined 就退回原本的顯示，照樣播放。
    cap.playersMeta = snap.players.map((p) => {
      const r = cap.roster?.[p.id] ?? null;
      return {
        id: p.id, side: p.side, role: p.role,
        ...(r?.player ? { playerName: r.player } : {}),
        ...(r?.heroId ? { heroId: r.heroId, heroName: r.hero ?? null } : {}),
        ...(r?.lane ? { lane: r.lane } : {}),
        ...(Array.isArray(r?.spells) && r.spells.length ? { spells: [...r.spells] } : {}),
        ...(r?.battleTalentId ? { battleTalentId: r.battleTalentId } : {}),
      };
    });
    cap.towersMeta = Object.fromEntries(Object.entries(snap.towers).map(([id, t]) => [id, {
      side: t.side, lane: t.lane, tier: t.tier, pos: { x: t.pos.x, y: t.pos.y },
    }]));
    // S29B1：中立目標 meta（位置只存一次；frame.ob 依此順序存 alive 位元）
    cap.objectivesMeta = (snap.objectives ?? []).map((o) => ({
      id: o.id, type: o.type, side: o.side,
      presentationKey: o.presentationKey ?? o.id,
      pos: { x: o.pos.x, y: o.pos.y },
      ...(o.members ? { members: o.members.map((m) => ({
        id: m.id, pos: { x: m.pos.x, y: m.pos.y },
        homePos: m.homePos ? { x: m.homePos.x, y: m.homePos.y } : { x: m.pos.x, y: m.pos.y },
      })) } : {}),
    }));
  }
  cap.frames.push(snapshotToFrame({ ...snap, fx: [...cap.pendingFx.values()] }));
  cap.pendingFx.clear();
  cap.lastT = snap.ts;
}

/** 終局：組裝正式 MobaReplay.v1 並成為「當前可重播的一場」。回傳 replay 或 null。 */
export function finalizeReplay({ matchId, events = [], comms = [], resultSummary = null, tacticMeta = null }) {
  if (!cap || cap.frames.length === 0 || !matchId) { cap = null; return null; }
  const replay = createMobaReplay({
    matchId,
    seed: cap.seed,
    config: {
      ...cap.config,
      ...(tacticMeta ? { tacticId: tacticMeta.tacticId ?? null, tacticName: tacticMeta.tacticName ?? null, opponentTacticId: tacticMeta.opponentTacticId ?? null } : {}),
    },
    startedAt: cap.startedAt,
    finishedAt: Date.now(),
    frames: cap.frames,
    // S29B1：data 純附加保存（killContext / 技能 / 目標歸屬）——Replay 只讀不重判定
    events: events.map((e) => ({
      t: e.t, type: e.type, side: e.side ?? null, text: e.text ?? "",
      // Milestone D：呈現用事件座標讓 Replay 自動導播能重現推塔／擊殺／Boss 焦點。
      // optional additive 欄；不改 frame、不重跑引擎、舊 Replay 沒有也可正常播放。
      ...(e.pos && Number.isFinite(e.pos.x) && Number.isFinite(e.pos.y)
        ? { pos: { x: e.pos.x, y: e.pos.y } } : {}),
      ...(e.data ? { data: e.data } : {}),
    })),
    playersMeta: cap.playersMeta,
    towersMeta: cap.towersMeta,
    resultSummary,
    truncated: cap.truncated,
  });
  replay.objectivesMeta = cap.objectivesMeta ?? [];   // S29B1：位置只存一次（同座標來源）
  replay.mapMeta = cap.mapMeta;                       // S29B5：新世界邊界/路線/河道；舊 replay 可無此欄
  //  v16 Objective Layout（optional additive）：本場巨龍／巴龍在哪個坑。舊 replay 無此欄 ⇒ 依契約＝STANDARD。
  if (cap.objectiveLayout) replay.objectiveLayout = cap.objectiveLayout;
  // S29：播報＝**本場實際產生的原始訊息**，原封存入 Replay。
  //   Replay 播放時只讀這份，**不重新生成對話**（S29 §八紅線）。
  replay.comms = comms.map((c) => ({
    id: c.id, t: c.t, ruleId: c.ruleId, side: c.side,
    speakerId: c.speakerId, speaker: c.speaker, text: c.text, evidence: c.evidence ?? null,
  }));
  // M3e：裝備（optional additive；itemsV1 關閉的對局 cap.items 為 null ⇒ 不加欄位）
  if (cap.items) {
    Object.assign(replay, encodeItemsReplay({
      baseline: cap.items.baseline,
      events: [...cap.items.events.values()],
      playerIds: cap.playersMeta.map((p) => p.id),
    }));
  }
  //  CombatState.v1（optional additive；hero skills 關閉的對局沒有 snapshot.combatStates ⇒ 不加欄位）
  const combatStates = encodeCombatStatesReplay(cap.combatStates, cap.playersMeta.map((p) => p.id));
  if (combatStates) replay.combatStates = combatStates;
  const objectiveEvents = encodeObjectiveEvents(cap.combatStates);
  if (objectiveEvents) replay.objectiveEvents = objectiveEvents;
  //  TD-128（optional additive）：英雄機制的專屬特效。沒有機制層的對局（career.v32p 以前）不加欄位。
  const mechanics = encodeMechanics(cap.mechanics, cap.playersMeta.map((p) => p.id), cap.frames[0].t, cap.frames.at(-1).t);
  if (mechanics) replay.mechanics = mechanics;
  current = replay;   // 只留最近一場（session 記憶體上限）
  cap = null;
  return replay;
}

/** Result 畫面查詢：最近一場重播（無 → null，呼叫端顯示「無法重播」，不白畫面）。 */
export function getCurrentReplay() { return current; }

export function clearReplay() { current = null; cap = null; }
