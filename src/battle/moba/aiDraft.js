// ============================================================================
//  battle/moba/aiDraft.js — AI 隊伍的選角（只在規則集的 aiMastery 層是 ai.pool.v1 時使用）
//
//  規格：review/core-v36/02_AI選手英雄池與選角規格.md §4（權重在看任何 v36 勝率之前固定）。
//  每位選手依使用比重「準備」一份順序，選角時再看戰術、陣容缺口與克制；每一手都附理由。
//  · 只看公開資訊：自己的名冊、場上已選與已禁的英雄。
//  · 玩家對英雄的熟練程度、戰績都不是這支的輸入，也沒有任何依局勢放水或加強的規則。
//  · 決定性：同一個比賽種子、同一串手數 ⇒ 同一個答案。
//  純函式：不讀 Store、不碰時鐘或亂數；克制規則由呼叫端注入（BanPickScreen 的 archCounterScore，唯一一份）。
// ============================================================================
import { unitHash } from "./aiHeroPool.js";
import { heroHasTag } from "../../data/heroClassification.js";
import { getHeroCombatArchetype } from "../../data/heroCombatArchetypes.js";
import { MISSION_HERO_FIT, missionsOf } from "../../platform/tactics/tacticIndicators.js";

const WEIGHT = Object.freeze({ prepared: 3, level: 1, tactic: 0.5, need: 0.5, counter: 0.25 });
/** 陣容缺口：還沒有人能站前排／還沒有人帶兩個以上的控制技能（與 analyzeChamp 的「控制」同一條規則）。 */
const NEEDS = Object.freeze([
  (h) => heroHasTag(h, "坦克"),
  (h) => Object.values(h.skills ?? {}).filter((s) => (s.tier ?? "").trim() === "C").length >= 2,
]);

/** 這位選手這一場準備的英雄順序：依使用比重不放回抽樣 ⇒ 排第一的機率＝比重。 */
export function aiPreparedOrder(player, seed) {
  return player.heroes.map((h) => ({ id: h.heroId, key: unitHash(seed, player.playerId, h.heroId) ** (1 / h.share) }))
    .sort((a, b) => b.key - a.key || (a.id < b.id ? -1 : 1)).map((h) => h.id);
}

/** 席位 → 英雄：每位英雄歸那一路的選手（不看選的先後）。 */
export const aiSeatHeroes = (dossier, redPicks) =>
  Object.fromEntries(dossier.players.map((p) => [p.seat, redPicks.find((h) => h.lane === p.lane)?.id]));

const best = (rows) => rows.reduce((a, b) => (b.score > a.score ? b : a));

/**
 * AI 隊伍的下一手。
 * @param {object} a
 * @param {object} a.dossier     aiOpponentDossier 的輸出
 * @param {object} a.tactic      這支隊伍本場的戰術（與開局同一個：mobaTacticForTeamStyle）
 * @param {Function} a.counter   (a, b) → a 克制 b 的分數
 * @param {Array} a.heroes       英雄資料庫
 * @param {number} a.seed        本場比賽的種子
 * @param {"ban"|"pick"} a.act
 * @param {{blue:Array,red:Array}} a.picks  已選（英雄物件）
 * @param {Array} a.available    還能選的英雄
 * @returns {{ act, heroId, seat, ownFirst, reason }}
 */
export function aiDraftChoice({ dossier, tactic, counter, heroes, seed, act, picks, available }) {
  const byId = new Map(heroes.map((h) => [h.id, h])), free = new Set(available.map((h) => h.id)), missions = Object.values(missionsOf(tactic));
  const seats = dossier.players.map((player, i) => ({ player, fit: MISSION_HERO_FIT[missions[i].mission], picked: picks.red.find((h) => h.lane === player.lane) ?? null, order: aiPreparedOrder(player, seed) }));
  const open = seats.filter((s) => !s.picked);
  const firstOf = (s) => s.order.find((id) => free.has(id)) ?? s.player.outside.find((id) => free.has(id));

  if (act === "ban") {
    //  禁掉最克制自己（已選＋打算選）的英雄；對手已經有人的那一路、以及自己打算選的英雄都不禁。
    const own = new Set(open.map(firstOf)), line = seats.map((s) => s.picked ?? byId.get(firstOf(s))), filled = new Set(picks.blue.map((h) => h.lane));
    const rows = available.filter((h) => !own.has(h.id) && !filled.has(h.lane))
      .map((h) => { const threat = line.reduce((sum, mine) => sum + counter(h, mine), 0); return { id: h.id, threat, score: threat + unitHash(seed, "ban", h.id) }; });
    const b = best(rows);
    return { act, heroId: b.id, seat: null, ownFirst: own.has(b.id), reason: { threat: b.threat } };
  }

  const gaps = NEEDS.filter((has) => !picks.red.some(has));
  const p = best(open.flatMap((s) => {
    const known = s.order.filter((id) => free.has(id)), ids = known.length ? known : [firstOf(s)];
    return ids.map((id) => {
      const h = byId.get(id), entry = s.player.heroes.find((x) => x.heroId === id), level = entry?.level ?? 1;
      const reason = {
        prepared: entry ? 1 - s.order.indexOf(id) / s.order.length : 0,
        level, tactic: s.fit[getHeroCombatArchetype(id).movementProfile] ?? 0, need: gaps.filter((has) => has(h)).length,
        counter: picks.blue.reduce((sum, e) => sum + counter(h, e) - counter(e, h), 0), outsidePool: !entry,
      };
      const score = WEIGHT.prepared * reason.prepared + WEIGHT.level * level / 20 + WEIGHT.tactic * reason.tactic + WEIGHT.need * reason.need + WEIGHT.counter * reason.counter / 3;
      return { id, seat: s.player.seat, score, reason };
    });
  }));
  return { act, heroId: p.id, seat: p.seat, ownFirst: false, reason: { ...p.reason, score: p.score } };
}
