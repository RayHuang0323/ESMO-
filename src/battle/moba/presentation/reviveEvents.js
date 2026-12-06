// ============================================================================
//  reviveEvents.js — 復活事件提示（TD-88，Hero Revive v2 Final Release，2026-12-06）。純呈現層。
//
//  問題：AI 常在隊友陣亡的同一個 tick 就施放復活，陣亡不到 0.5 模擬秒。
//    即時 HUD 每 tick（0.5 秒）更新一次、Replay 每 2.5 秒一幀 ⇒ 這段陣亡常常沒有任何一格畫面，
//    玩家看不出「隊友死過又被救回來」。
//
//  做法：只讀**已經存在的真實事件**，不新增模擬或 Replay 欄位、不捏造陣亡畫面、不延後復活、不提高取樣頻率。
//    · 引擎施放復活時本來就 push 一筆技能特效（LogicEngine pushFx：ability `hero:<slot>`、sourceId＝施放者、
//      targetId＝被復活者、at＝施放時刻）。即時 snapshot.fx 帶著它（技能特效保留 4.2 秒，超過上限時最後才丟）。
//    · Replay 的 replayBuffer 每個 snapshot 都把特效收進取樣窗，frame.fx 已保存
//      [kind,x,y,tx,ty,color,at,life,ability,feedback,sourceId,targetId]（mobaReplay.js）。
//    · 「這個技能是不是復活」由規則的 mechanic === "revive-target" 判斷：
//      即時讀 snapshot.players[].heroSkills[slot].rule；Replay 讀 replay.config.heroSkillBaseRules（第一幀存一次）。
//      舊 Replay 沒有規則表 ⇒ 認不出復活 ⇒ 不顯示提示（行為與以前相同）。
//  模擬不 import 這支檔案（不在 SIMULATION_SEMANTICS_FILES）。
// ============================================================================

/** 提示顯示多久（模擬秒，從施放時刻起算）。 */
export const REVIVE_MARK_SECONDS = 3;

const slotOf = (ability) => (typeof ability === "string" && ability.startsWith("hero:") ? ability.slice(5) : null);
const keyOf = (sourceId, targetId, at) => `${sourceId}>${targetId}@${Math.round(at * 100) / 100}`;

/**
 * 從一組特效中找出復活事件。
 * @param {Array} fx            即時 snapshot.fx（物件）或 Replay effectsFromFrame 的輸出（物件，含 eventAt）
 * @param {(sourceId:string, slot:string) => string|null} mechanicOf  回傳該技能的 mechanic
 * @returns {Array<{key:string, at:number, sourceId:string, targetId:string}>}
 */
export function reviveEventsFromFx(fx, mechanicOf) {
  const out = [];
  for (const f of Array.isArray(fx) ? fx : []) {
    const slot = slotOf(f?.ability);
    if (!slot || typeof f?.sourceId !== "string" || !f.sourceId || typeof f?.targetId !== "string" || !f.targetId) continue;
    if (mechanicOf(f.sourceId, slot) !== "revive-target") continue;
    const at = Number.isFinite(f.eventAt) ? f.eventAt : Number(f.at);
    if (!Number.isFinite(at)) continue;
    out.push({ key: keyOf(f.sourceId, f.targetId, at), at, sourceId: f.sourceId, targetId: f.targetId });
  }
  return out;
}

/** 即時 snapshot：規則來自 snapshot.players[].heroSkills[slot].rule。 */
export function liveReviveEvents(snapshot) {
  const players = snapshot?.players ?? [];
  const mechanicOf = (id, slot) => players.find((p) => p.id === id)?.heroSkills?.[slot]?.rule?.mechanic ?? null;
  return reviveEventsFromFx(snapshot?.fx, mechanicOf);
}

/** 在時刻 t 仍在顯示窗內的事件（at ≤ t < at + REVIVE_MARK_SECONDS），依時間排序。 */
export function activeReviveMarks(events, t) {
  if (!Number.isFinite(t)) return [];
  return events.filter((e) => e.at <= t + 1e-6 && t < e.at + REVIVE_MARK_SECONDS).sort((a, b) => a.at - b.at);
}

/**
 * Replay：整場只建一次索引（不依取樣幀播放時間，而是依事件真實時間 eventAt）。
 * frames[i].fx 已由 effectsFromFrame 解成物件時傳 decoded；否則傳原始 frame 與解碼函式。
 */
export function buildReplayReviveIndex(replay, decodeFrameFx) {
  const rules = replay?.config?.heroSkillBaseRules ?? null;
  if (!rules) return { events: [], at: () => [] };
  const mechanicOf = (id, slot) => rules?.[id]?.[slot]?.mechanic ?? null;
  const seen = new Map();
  for (const f of replay?.frames ?? []) {
    for (const e of reviveEventsFromFx(decodeFrameFx(f), mechanicOf)) if (!seen.has(e.key)) seen.set(e.key, e);
  }
  const events = [...seen.values()].sort((a, b) => a.at - b.at);
  return { events, at: (t) => activeReviveMarks(events, t) };
}
