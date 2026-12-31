// ============================================================================
//  mobaReplay.js — MOBA 重播契約 v1（Sprint26）
//
//  身分：MOBA 賽後重播的唯一資料格式。**重播 = 播放已保存的 frame**，
//    不是重跑 LogicEngine（同 CS：EsportsFPS3D 也是先算完再播 frame）。
//
//  frame 只保存重播必要資料（緊湊陣列，不存 React 元件 / Three 物件 / 函式）：
//    { t,                          // 模擬秒
//      p:  [[x,y,hp,dead,k,d,a,gold,lv] ×10],  // 依 playersMeta 固定順序
//      tw: { towerId: hpRatio },   // 塔血（位置在 towersMeta，只存一次）
//      dr: 0|1, br: 0|1,           // Dragon / Baron 存活
//      s:  [bK, rK],               // 比分
//      g:  [bGold, rGold],         // 經濟
//      wp: winProb,                // 勝率條
//      ps: [[stateCode,respawn?,actionCode?] ×10],  // E：狀態/復活倒數/決策（變長列）
//      tb: [[dragonStacks,powerK,guardK,baronRemaining] ×2] }      // E：團隊目標增益
//
//  ⚠ 版本仍是 MobaReplay.v1：Milestone E 只**附加 optional 欄位**，沒有改變或
//    移除任何既有欄位語意 ⇒ 舊 Replay（缺 ps/tb）在播放端一律退回原本的
//    null / 空行為，仍可完整播放。
//
//  容量（H.3 seed42 實測）：小兵 mn + 技能 fx 後平均 frame ≈ 2.1KB；
//    26.3 分鐘 / 791 frames ≈ 1.69MB，40 分鐘上限約 2.6MB。
//    localStorage（5MB，已存 profile/season/heroProgress）放不下完整 frames
//    → **只保存當前 session 的最近一場（記憶體）**，不寫 localStorage。
//    上限 MAX_FRAMES 到頂即停止擷取並標記 truncated（不無限成長）。
// ============================================================================

import { isBattleResultVersion } from "./battleResultVersion.js";
import { mechanicsShapeError } from "../../battle/moba/presentation/mechanics/mechanicShape.js";

export const MOBA_REPLAY_VERSION = "MobaReplay.v1";
/** CombatState.v1 的持續狀態區間表（optional additive，見 battle/moba/replay/combatStateReplay.js）。 */
export const COMBAT_STATE_REPLAY_VERSION = "CombatStateReplay.v1";
export const CS_REASONS = Object.freeze(["expired", "death", "broken", "removed"]);

/**
 * 取樣間隔（模擬秒）。2.5s + 位置線性插值 → 播放平順且容量可控。
 *
 * ── 為什麼從 2s 改成 2.5s（2026-08-07）──────────────────────────────────
 * `check_moba_experience26` §17 要求一場重播 < 2 MB。每格約 2.9 KB，
 * 2s 取樣在一場 22 分鐘的對局會產出約 700 格 ≈ 1.97 MB——**98.5% 的上限**。
 * 也就是說任何讓比賽稍微變長的改動都會踩爆它（越塔判斷收緊之後就踩到了）。
 *
 * ⚠ 這裡順帶暴露一個既有的不一致：`MAX_FRAMES = 1200` × 2.9 KB ≈ 3.5 MB，
 *   與「< 2 MB」的斷言互相矛盾，只是基準剛好落在下面才一直沒被發現。
 *   修法是把**取樣密度**調到與位元組上限相稱，不是放寬那個上限：
 *   2.5s ⇒ 同樣長度的對局約 560 格 ≈ 1.6 MB，留出真正的餘裕。
 *   全場仍然完整覆蓋（只是每 2.5 模擬秒一格），播放靠既有的位置線性插值。
 */
export const FRAME_INTERVAL_S = 2.5;
/** frame 數上限（≈ 50 分鐘 @ 2.5s）。到頂停止擷取，replay.truncated = true。 */
export const MAX_FRAMES = 1200;
/** 重播播放速度選項（×）。 */
export const REPLAY_SPEEDS = [0.5, 1, 2, 4];
/** 1× 播放的「模擬秒/真實秒」——與現場對戰節奏一致（0.5 sim-s / 130ms tick）。 */
export const SIM_PER_REAL = 0.5 / 0.13;

const MINION_LANE_GROUPS = Object.freeze([
  ["top", "bm"], ["top", "rm"], ["mid", "bm"],
  ["mid", "rm"], ["bot", "bm"], ["bot", "rm"],
]);

const compactMinionId = (id) => {
  const n = Number.parseInt(String(id).slice(1), 10);
  return Number.isFinite(n) ? n : 0;
};

const FX_KIND = Object.freeze({ line: 0, ult: 1, tower: 2, orb: 3 });

// ── Milestone E：frame.ps 的字典（狀態／決策）─────────────────────────────
//  只是**壓縮**，不是新語意：索引 → 引擎既有字串。清單以外的字串（引擎日後新增）
//  直接原字串存進 frame ⇒ 解碼端 `typeof === "string"` 就原樣還原，永遠不會壞。
export const PS_STATE_CODES = Object.freeze([
  "對線", "團戰!", "撤退", "回城", "回城中", "回防", "圍攻",
  "打野", "拉扯", "支援", "脫戰", "追擊", "避塔", "陣亡",
]);
export const PS_ACTION_CODES = Object.freeze([
  "LANE", "ENGAGE", "KITE", "PURSUE", "RETREAT", "SUPPORT", "FALLBACK",
]);
const encodeFrom = (table) => (value) => {
  if (typeof value !== "string" || !value) return null;
  const i = table.indexOf(value);
  return i >= 0 ? i : value;             // 未知字串 ⇒ 原樣保存（向前相容）
};
const decodeFrom = (table) => (value) => {
  if (typeof value === "number") return table[value] ?? null;
  return typeof value === "string" && value ? value : null;
};
const encodePsState = encodeFrom(PS_STATE_CODES);
const encodePsAction = encodeFrom(PS_ACTION_CODES);
/** frame.ps 單列 → { state, respawn, action }（舊 Replay 無此欄時由呼叫端給 null）。 */
export function decodePsRow(row) {
  if (!Array.isArray(row)) return { state: null, respawn: null, action: null };
  return {
    state: decodeFrom(PS_STATE_CODES)(row[0]),
    respawn: Number.isFinite(row[1]) ? row[1] : 0,
    action: decodeFrom(PS_ACTION_CODES)(row[2]),
  };
}

/** 終局 snapshot → 緊湊 frame（唯一轉換點；欄位齊全、全部可序列化）。 */
export function snapshotToFrame(snap) {
  return {
    t: round2(snap.ts),
    p: snap.players.map((pl) => [
      round2(pl.pos.x), round2(pl.pos.y), round3(pl.hp), pl.dead ? 1 : 0,
      // frame.p[8] 的既有語意是「畫面本場等級」。舊碼誤錄跨場熟練 lv；
      // 欄位位置與 contract 不變，只改回正式 snapshot 的 mlv。
      pl.k, pl.d, pl.a || 0, Math.round(pl.gold || 0), pl.mlv ?? pl.lv ?? 1,
    ]),
    // HeroSkillLevel.v1: sampled authoritative rank/cooldown/unlock state.
    // The base rule is saved once in replay.config; old replays omit this field.
    ...(snap.players.some((pl) => pl.heroSkills && Object.values(pl.heroSkills).some((sk) => sk.level)) ? {
      sl: snap.players.map((pl) => ['Q', 'W', 'E', 'R'].map((slot) => {
        const live = pl.heroSkills?.[slot];
        return live?.level ? [live.level.current, round2(live.cd), live.ready ? 1 : 0,
          live.level.nextAt ?? 0] : [];
      })),
    } : {}),
    // Hero Passive Runtime v2（moba-sim.v17）：被動即時狀態 [觸發次數, 疊層, 上膛, 冷卻, 常駐修正生效次數]。
    // 規則 meta（trigger／icd／tier）只在 replay.config 存一次；舊 replay 沒有此欄 ⇒ 播放端維持「未保存」。
    ...(snap.players.some((pl) => pl.heroPassive) ? {
      pp: snap.players.map((pl) => pl.heroPassive
        ? [pl.heroPassive.procs, pl.heroPassive.stacks ?? 0, pl.heroPassive.armed ?? 0, round2(pl.heroPassive.cd), pl.heroPassive.boosted ?? 0]
        : []),
    } : {}),
    tw: Object.fromEntries(Object.entries(snap.towers).map(([id, t]) => [id, round3(t.hp)])),
    dr: snap.dragon?.alive ? 1 : 0,
    br: snap.baron?.alive ? 1 : 0,
    s: [snap.bK, snap.rK],
    g: [Math.round(snap.bGold), Math.round(snap.rGold)],
    wp: round3(snap.winProb ?? 0.5),
    // S29B1（純附加，舊 replay 沒有此欄 ⇒ 消費端須容忍 undefined）：
    //   中立目標（順序 = objectivesMeta；位置只在 meta 存一次）。
    // S29B2：由「存活位元」升級為 **hp 值**（0–1，0 = 死亡）⇒ Replay 能顯示
    //   與現場一致的逐步掉血（frame 2s 取樣 + 播放端插值），不重新模擬。
    ...(snap.objectives ? { ob: snap.objectives.map((o) => (o.alive ? round3(o.hp) : 0)) } : {}),
    // D-fix3：目標／營地成員的死亡與重生也保存真值。全部為 optional，
    // 舊 MobaReplay.v1 沒有時播放端維持原本 aggregate fallback。
    ...(snap.objectives ? {
      or: snap.objectives.map((o) => round2(o.respawn ?? 0)),
      os: snap.objectives.map((o) => o.spawnedOnce ? 1 : 0),
      om: snap.objectives.map((o) => (o.members ?? []).map((m) => [
        m.alive ? round3(m.hp) : 0,
        round2(m.respawn ?? 0),
        m.spawnedOnce ? 1 : 0,
      ])),
    } : {}),
    // Milestone D：每名英雄的限時 Buff／狀態，依 frame.p 同順序。
    // [red, blue, baron, slow, dragonStacks]；前四格是剩餘模擬秒，
    // 第五格為本場永久團隊層數。純附加 optional 欄，四格舊 Replay 仍相容。
    ...(snap.players?.some((p) => p.buffs?.length || p.statusEffects?.length) ? {
      bf: snap.players.map((p) => {
        const remaining = (id, list = p.buffs) => round2(list?.find((b) => b.id === id)?.remaining ?? 0);
        const dragonStacks = Math.max(0, Math.round(
          p.buffs?.find((b) => b.id === "dragon")?.stacks ?? 0));
        return [
          remaining("red"), remaining("blue"), remaining("baron"),
          remaining("slow", p.statusEffects), dragonStacks,
        ];
      }),
    } : {}),
    // H.3：小兵緊湊 frame。六個固定群組依序 top/mid/bot × blue/red，
    // 每列 [數字id, lane t, hp, kind(0 melee/1 caster), slot, wave]。
    // lane/side 不逐列重複；舊 Replay 沒有 mn 時仍由播放端回退成空兵線。
    ...(snap.lanes ? {
      mn: MINION_LANE_GROUPS.map(([lane, key]) => (snap.lanes?.[lane]?.[key] ?? []).map((m) => [
        compactMinionId(m.id), round4(m.t), round3(m.hp),
        m.kind === "caster" ? 1 : 0, m.slot ?? 0, m.wave ?? 0,
      ])),
    } : {}),
    // H.3 / Milestone B.2：取樣窗內的技能/命中特效事件；每列
    // [kind,x,y,targetX,targetY,color,at,life,ability,feedback,sourceId,targetId]。
    // 最後四欄皆為向後相容的附加字串；舊 Replay 仍可讀，
    // 傷害與命中結果仍只來自已保存的英雄 hp，不在 Replay 重算。
    ...(snap.fx ? {
      fx: snap.fx.map((f) => [
        FX_KIND[f.type] ?? FX_KIND.orb,
        round2(f.pos?.x), round2(f.pos?.y),
        round2(f.target?.x), round2(f.target?.y),
        Number.isFinite(f.color) ? f.color : 0xffffff,
        round2(f.at ?? snap.ts), round3(f.life ?? f.exp ?? 0.35),
        typeof f.ability === "string" ? f.ability : "",
        typeof f.feedback === "string" ? f.feedback : "",
        typeof f.sourceId === "string" ? f.sourceId : "",
        typeof f.targetId === "string" ? f.targetId : "",
      ]),
    } : {}),
    // ── Milestone E【E3】：讓 Replay 與 Live 顯示同一組狀態 ────────────────
    //  在此之前，`state`（撤退/回城/團戰）、`respawn` 倒數與 D-fix2 的 `decision`
    //  完全沒有被擷取，replayPresentationSource 只能一律填 null ⇒ 同一場比賽在
    //  現場看得到狀態徽章與復活倒數，重播卻永遠是空的。
    //
    //  ⚠ 容量紀律：本場實測 frame 已達 ~2.0MB（H.3 的小兵 `mn` 佔 844KB），
    //    所以這兩欄一律走**最省的形狀**，不讓 Milestone E 成為容量惡化的原因：
    //      · 狀態／決策存**字典索引**（未知字串才存原字串 ⇒ 引擎日後新增狀態不會壞）
    //      · 變長列：沒有復活倒數與決策時只存 [stateCode]
    //      · decision 只存 action（score / reasons / targetId 是除錯欄，不進 Replay）
    //      · tb 只在「真的有龍層數或 Baron」時才寫入（多數時間整場沒有這一欄）
    //  · **全 optional**：舊 MobaReplay.v1 沒有此欄 ⇒ 播放端維持既有 null 行為。
    ...(snap.players?.some((p) => p.state || p.respawn || p.decision) ? {
      ps: snap.players.map((p) => {
        const row = [encodePsState(p.state)];
        const respawn = round2(p.respawn ?? 0);
        const action = encodePsAction(p.decision?.action);
        if (action !== null) { row.push(respawn, action); }
        else if (respawn) { row.push(respawn); }
        return row;
      }),
    } : {}),
    // 團隊層目標增益（HUD 的 `龍×N` / `巴 Ns` 唯一資料來源）。逐人 bf 只有個人
    // Buff，團隊層在此之前沒有被保存 ⇒ 重播的 HUD 永遠空白。
    // tb = [blue, red]，每列 [dragonStacks, dragonPowerK, dragonGuardK, baronRemaining]。
    ...(snap.teamBuffs && ["blue", "red"].some((side) => {
      const s = snap.teamBuffs[side] ?? {};
      return (s.dragonStacks ?? 0) > 0 || (s.baronRemaining ?? 0) > 0;
    }) ? {
      tb: ["blue", "red"].map((side) => {
        const s = snap.teamBuffs[side] ?? {};
        return [
          Math.max(0, Math.round(s.dragonStacks ?? 0)),
          round3(s.dragonPowerK ?? 1), round3(s.dragonGuardK ?? 1),
          round2(s.baronRemaining ?? 0),
        ];
      }),
    } : {}),
  };
}

/** 工廠：欄位齊全的 MobaReplay.v1。 */
export function createMobaReplay({
  matchId, seed = null, config = {}, startedAt = null, finishedAt = null,
  frames = [], events = [], playersMeta = [], towersMeta = {}, resultSummary = null, truncated = false,
}) {
  return {
    version: MOBA_REPLAY_VERSION,
    replayId: `rp-${matchId}`,
    matchId,
    seed,
    config,                                   // { tacticId, tacticName, opponentTacticId }（無戰術 → {}）
    startedAt, finishedAt,
    duration: frames.length ? frames[frames.length - 1].t : 0,
    frameInterval: FRAME_INTERVAL_S,
    frames,
    events,                                   // battleStore.log 摘要：{ t, type, side, text }
    playersMeta,                              // [{ id, side, role }] — frame.p 的固定順序
    towersMeta,                               // { towerId: { side, lane, pos } } — 位置只存一次
    resultSummary,                            // { resultSchema, winner, score:{blue,red}, duration, mvpId }
    truncated,
  };
}

/** 契約驗證：結構 / 數值有限 / t 遞增 / 上限 / 可序列化。 */
export function validateMobaReplay(r) {
  const errors = [];
  if (!r || typeof r !== "object") return { ok: false, errors: ["replay 不是物件"] };
  if (r.version !== MOBA_REPLAY_VERSION) errors.push(`version 必須為 ${MOBA_REPLAY_VERSION}`);
  if (!r.replayId) errors.push("缺 replayId");
  if (!r.matchId) errors.push("缺 matchId");
  if (!Array.isArray(r.frames) || r.frames.length === 0) errors.push("frames 為空");
  else {
    if (r.frames.length > MAX_FRAMES) errors.push(`frames 超過上限 ${MAX_FRAMES}`);
    let prev = -1;
    for (let i = 0; i < r.frames.length; i++) {
      const f = r.frames[i];
      if (!Number.isFinite(f.t) || f.t < prev) { errors.push(`frame[${i}].t 非遞增或非有限`); break; }
      prev = f.t;
      if (!Array.isArray(f.p) || f.p.some((row) => !Array.isArray(row) || row.some((v) => !Number.isFinite(v)))) {
        errors.push(`frame[${i}].p 含非有限數值`); break;
      }
      if (f.sl !== undefined && (!Array.isArray(f.sl) || f.sl.length !== f.p.length ||
        f.sl.some((player) => !Array.isArray(player) || player.length !== 4 ||
          player.some((skill) => !Array.isArray(skill) || (skill.length !== 0 &&
            (skill.length !== 4 || skill.some((value) => !Number.isFinite(value)))))))) {
        errors.push(`frame[${i}].sl 技能等級形狀錯誤`); break;
      }
      if (f.mn !== undefined && (!Array.isArray(f.mn) || f.mn.length !== 6 ||
        f.mn.some((group) => !Array.isArray(group) ||
          group.some((row) => !Array.isArray(row) || row.length < 3 || row.some((v) => !Number.isFinite(v)))))) {
        errors.push(`frame[${i}].mn 形狀錯誤或含非有限數值`); break;
      }
      if (f.fx !== undefined && (!Array.isArray(f.fx) || f.fx.some((row) =>
        !Array.isArray(row) || row.length < 8 || row.slice(0, 8).some((v) => !Number.isFinite(v)) ||
        row.slice(8, 12).some((v) => v !== undefined && typeof v !== "string")))) {
        errors.push(`frame[${i}].fx 形狀錯誤或含非有限數值`); break;
      }
      if (f.bf !== undefined && (!Array.isArray(f.bf) || f.bf.length !== f.p.length ||
        f.bf.some((row) => !Array.isArray(row) || (row.length !== 4 && row.length !== 5) ||
          row.some((v) => !Number.isFinite(v) || v < 0)))) {
        errors.push(`frame[${i}].bf 形狀錯誤或含非法秒數`); break;
      }
      if (f.om !== undefined && (!Array.isArray(f.om) ||
        f.om.some((members) => !Array.isArray(members) || members.some((row) =>
          !Array.isArray(row) || row.length !== 3 ||
          row.some((v) => !Number.isFinite(v) || v < 0))))) {
        errors.push(`frame[${i}].om 形狀錯誤或含非法成員狀態`); break;
      }
    }
  }
  if (!Array.isArray(r.events)) errors.push("events 必須為陣列");
  if (r.resultSummary !== null && r.resultSummary !== undefined) {
    if (typeof r.resultSummary !== "object" || Array.isArray(r.resultSummary)) errors.push("resultSummary 必須為物件");
    else if (r.resultSummary.resultSchema !== undefined && !isBattleResultVersion(r.resultSummary.resultSchema)) {
      errors.push("resultSummary.resultSchema 不是支援的 BattleResult version");
    }
  }
  if (!Array.isArray(r.playersMeta) || (r.frames?.length && r.playersMeta.length !== (r.frames[0].p?.length ?? 0)))
    errors.push("playersMeta 與 frame.p 長度不一致");
  if (!Number.isFinite(r.duration) || r.duration < 0) errors.push("duration 必須為非負數字");
  // Item System M3e：裝備紀錄（optional additive，版本仍是 MobaReplay.v1）。
  //   舊 Replay 兩欄都沒有 ⇒ 不檢查、照常播放；有其一就必須兩者形狀都正確。
  //   格式由裝備模組的 itemReplay.js 產生與解讀（本檔不 import 裝備模組，只檢查形狀）。
  if (r.itemMeta !== undefined || r.purchases !== undefined) {
    const itemError = itemsReplayShapeError(r);
    if (itemError) errors.push(itemError);
  }
  // CombatState.v1：持續狀態區間表（optional additive）。舊 Replay 沒有 ⇒ 不檢查、照常播放。
  if (r.combatStates !== undefined) {
    const csError = combatStatesReplayShapeError(r.combatStates, Array.isArray(r.playersMeta) ? r.playersMeta.length : 0);
    if (csError) errors.push(csError);
  }
  // v16：大型物件事件（optional additive）。[[seq, t, key 0/1, side 0/1, bounty, stacks, soul 0/1]…]，seq／t 遞增。
  if (r.mechanics !== undefined) {
    const mechanicsError = mechanicsShapeError(r.mechanics, Array.isArray(r.playersMeta) ? r.playersMeta.length : 0);
    if (mechanicsError) errors.push(`${mechanicsError} 形狀錯誤`);
  }
  if (r.objectiveEvents !== undefined) {
    const ev = r.objectiveEvents;
    const bad = !Array.isArray(ev) || ev.some((row, i) => !Array.isArray(row) || row.length !== 7 || !row.every(Number.isFinite)
      || ![0, 1].includes(row[2]) || ![0, 1].includes(row[3]) || ![0, 1].includes(row[6]) || row[4] < 0
      || (i > 0 && (row[0] <= ev[i - 1][0] || row[1] < ev[i - 1][1])));
    if (bad) errors.push("objectiveEvents 形狀錯誤或 seq／t 未遞增");
  }
  // 可序列化（不含函式 / 循環參照 / React・Three 物件）
  try { JSON.stringify(r); } catch { errors.push("replay 無法 JSON 序列化"); }
  return { ok: errors.length === 0, errors };
}

/**
 * M3e：itemMeta／purchases 形狀檢查（回傳第一個錯誤或 null）。
 *   itemMeta  = { version, catalogVersion, itemIds[], strategyByPlayer[n], baseline: { t, seq, slots[n][6] }, gaps }
 *   purchases = [[seq, t, seatIdx, actionCode(0 buy/1 combine/2 dropStarter), itemIdx, cost, unspentAfter], …]
 */
function itemsReplayShapeError(r) {
  const m = r.itemMeta;
  const n = Array.isArray(r.playersMeta) ? r.playersMeta.length : 0;
  if (!m || typeof m !== "object" || typeof m.version !== "string") return "itemMeta 缺少或缺 version";
  if (!Array.isArray(m.itemIds) || m.itemIds.some((id) => typeof id !== "string")) return "itemMeta.itemIds 必須為字串陣列";
  const k = m.itemIds.length;
  if (!Array.isArray(m.strategyByPlayer) || m.strategyByPlayer.length !== n
    || m.strategyByPlayer.some((s) => s !== null && typeof s !== "string")) return "itemMeta.strategyByPlayer 與 playersMeta 長度不一致";
  const b = m.baseline;
  if (!b || !Number.isFinite(b.t) || !Number.isInteger(b.seq) || !Array.isArray(b.slots) || b.slots.length !== n
    || b.slots.some((row) => !Array.isArray(row) || row.length !== 6 || row.some((v) => !Number.isInteger(v) || v < -1 || v >= k))) {
    return "itemMeta.baseline 形狀錯誤";
  }
  if (!Array.isArray(r.purchases)) return "purchases 必須為陣列";
  let prevSeq = b.seq, prevT = b.t;
  for (let i = 0; i < r.purchases.length; i++) {
    const row = r.purchases[i];
    if (!Array.isArray(row) || row.length !== 7 || row.some((v) => !Number.isFinite(v))) return `purchases[${i}] 形狀錯誤或含非有限數值`;
    if (!Number.isInteger(row[0]) || row[0] <= prevSeq || row[1] < prevT) return `purchases[${i}] seq／t 必須遞增`;
    if (!Number.isInteger(row[2]) || row[2] < 0 || row[2] >= n || !Number.isInteger(row[3]) || row[3] < 0 || row[3] > 2
      || !Number.isInteger(row[4]) || row[4] < 0 || row[4] >= k) return `purchases[${i}] 席位／動作／物品索引超出範圍`;
    prevSeq = row[0]; prevT = row[1];
  }
  return null;
}

/** CombatStateReplay.v1 形狀檢查（回傳第一個錯誤或 null）。 */
function combatStatesReplayShapeError(cs, playerCount) {
  if (cs.version !== COMBAT_STATE_REPLAY_VERSION) return "combatStates.version 錯誤";
  if (!Array.isArray(cs.kinds) || cs.kinds.some((k) => typeof k !== "string")) return "combatStates.kinds 必須為字串陣列";
  if (!Array.isArray(cs.skills) || cs.skills.some((k) => typeof k !== "string")) return "combatStates.skills 必須為字串陣列";
  if (!Array.isArray(cs.rows)) return "combatStates.rows 必須為陣列";
  for (let i = 0; i < cs.rows.length; i++) {
    const r = cs.rows[i];
    const keyframesBad = (k) => k !== null && (!Array.isArray(k) || k.some((f) => !Array.isArray(f) || f.length !== 2 || !f.every(Number.isFinite)));
    const bad = !Array.isArray(r) || r.length < 11 || r.length > 13
      || !Number.isInteger(r[0]) || r[0] < 0 || r[0] >= cs.kinds.length
      || [r[1], r[2]].some((v) => !Number.isInteger(v) || v < -1 || v >= playerCount)
      || !Number.isInteger(r[3]) || r[3] < -1 || r[3] >= cs.skills.length
      || ![r[4], r[5], r[6]].every(Number.isFinite) || r[5] < r[4] - 1e-6 || (r[6] !== -1 && r[6] < r[4] - 1e-6)
      || !Number.isInteger(r[7]) || r[7] < -1 || r[7] >= CS_REASONS.length
      || (r[8] !== null && !Number.isFinite(r[8])) || (r[9] !== null && !Number.isFinite(r[9]))
      || (r[10] !== null && (!Array.isArray(r[10]) || ![3, 5].includes(r[10].length) || !r[10].every(Number.isFinite)))
      || (r.length >= 12 && keyframesBad(r[11])) || (r.length === 13 && (r[12] === null || keyframesBad(r[12])));
    if (bad) return `combatStates.rows[${i}] 形狀錯誤`;
  }
  if (cs.sides !== undefined && (typeof cs.sides !== "string" || cs.sides.length !== cs.rows.length || /[^br-]/.test(cs.sides))) {
    return "combatStates.sides 必須是與 rows 等長、只含 b／r／- 的字串";
  }
  return null;
}

/** 容量估算（bytes）。 */
export function estimateReplaySize(r) {
  try { return JSON.stringify(r).length; } catch { return -1; }
}

const round2 = (v) => Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
const round3 = (v) => Math.round((Number.isFinite(v) ? v : 0) * 1000) / 1000;
const round4 = (v) => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;
