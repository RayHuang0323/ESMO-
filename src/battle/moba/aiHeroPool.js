// ============================================================================
//  battle/moba/aiHeroPool.js — AI 選手的英雄池與英雄熟練度（ai.pool.v1，moba-sim.v36 起）
//
//  規格：review/core-v36/02_AI選手英雄池與選角規格.md（數字在看任何 v36 勝率之前固定）。
//  一句話：AI 選手的經驗只來自「打了幾場」——賽季編號＋自己那支隊伍本季已完成的賽程；
//  換成等級用玩家同一條曲線（heroProgress.grantXp），上限也相同。
//
//  · 全部是推導，**不落盤**：同一個世界日、同一份賽季資料永遠得到同一份名冊。
//  · 只讀賽季的 season／startDay／fixtures／outcomes；玩家的熟練度、戰績、資金一個都不讀。
//  · 英雄資料由呼叫端注入（唯一的英雄資料庫），這裡不另建一份。
//  純函式：不讀 Store、不碰時鐘或亂數。
// ============================================================================
import { emptyHero, grantXp } from "../../hero/heroProgress.js";

export const AI_POOL_VERSION = "ai.pool.v1";
/** moba-sim.v38：個人熟練度只屬於選手本人。新簽選手帶著自己的青訓資歷進隊（從 16 歲起，每季半數場次），不繼承前任、不讀俱樂部。 */
export const AI_POOL_VERSIONS = Object.freeze(["ai.pool.v1", "ai.pool.v2"]);
export const AI_POOL = Object.freeze({
  seasonMatches: 35,       // 每季算 35 場；季後賽的額外場次不算（否則換季時熟練度會倒退）
  yearDays: 84,            // 一個生涯年度（worldClock 的 CAREER_YEAR.daysPerYear；check_opponent_live 核對兩者相同）
  xpPerMatch: 179,         // 196 場真實比賽的勝負平均 ⇒ 強隊不會因為常贏而越滾越強
  sizeMin: 5, sizeMax: 8, seniorAge: 24,
  academyPerSeason: 17.5, academySeasons: 2,   // 替補加入前的青訓：最多兩季、每季半數場次（ai.pool.v1）
  academyFromAge: 16,   // ai.pool.v2：青訓從 16 歲算到加入那年，但不早於這個世界開始的那一年
});
const SEATS = Object.freeze(["r1", "r2", "r3", "r4", "r5"]);
const LANES = Object.freeze(["上路", "打野", "中路", "下路", "輔助"]);
/** 職業看重的三項能力。同一路的兩種職業各含一樣多的「該路加成能力」⇒ 不會整個聯賽都偏好同一種職業。 */
const CLASS_STATS = Object.freeze({
  坦克: ["courage", "resilience", "comms"], 戰士: ["courage", "positioning", "clutch"],
  刺客: ["reflex", "apm", "decision"], 法師: ["accuracy", "positioning", "decision"],
  射手: ["accuracy", "positioning", "focus"], 輔助: ["mapAware", "synergy", "adaptability"],
});

/** 任意識別字 → (0, 1) 之間的固定數值（FNV-1a＋尾端打散）。 */
export function unitHash(...parts) {
  const s = parts.join("|");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (((h ^ (h >>> 16)) >>> 0) + 0.5) / 4294967296;
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
/** 這位選手對這位英雄的偏好：能力適不適合該職業＋個人口味。一輩子不變（呼叫端給的是加入那年的能力）。 */
function preference(playerId, stats, hero) {
  const fit = stats ? (mean(CLASS_STATS[hero.arch].map((k) => stats[k])) - mean(Object.values(stats))) / 10 : 0;
  return fit + unitHash(playerId, hero.id);
}

/** 這支隊伍到今天早上為止打過幾場：過去每季 35 場＋本季已完成的（今天的明天才算；棄權不算）。 */
function clubMatches(clubId, today, state) {
  if (!state) return 0;
  //  早期賽季存檔沒有這幾欄：讀法與 seasonState.js 一致（從第 1 天起算、沒有結果）。
  const start = Number(state.startDay) || 1, dayOf = new Map((state.fixtures ?? []).map((f) => [f.id, start + f.day - 1]));
  const played = (state.outcomes ?? []).filter((o) => (o.sideA === clubId || o.sideB === clubId) && o.resultSource !== "forfeited" && dayOf.get(o.fixtureId) < today).length;
  return AI_POOL.seasonMatches * (state.season - 1) + Math.min(AI_POOL.seasonMatches, played);
}

/** 場數 → 池子大小與每位英雄的場數。每 35 場多練一位；順序不變、只增不減 ⇒ 熟練度不會倒退。 */
function spread(matches, senior) {
  const size = (block) => Math.min(AI_POOL.sizeMax, AI_POOL.sizeMin + (senior ? 1 : 0) + block);
  const block = Math.floor(matches / AI_POOL.seasonMatches), per = new Array(size(block)).fill(0);
  const share = (i, n) => (i < n ? (n - i) / ((n * (n + 1)) / 2) : 0);
  for (let b = 0; b <= block; b++) {
    const played = Math.min(AI_POOL.seasonMatches, matches - b * AI_POOL.seasonMatches);
    for (let i = 0; i < per.length; i++) per[i] += played * share(i, size(b));
  }
  return per.map((m, i) => ({ matches: m, share: share(i, per.length) }));
}

/**
 * 一支俱樂部今天的五位選手：各自的英雄池、每位英雄的場數與等級（`outside`＝同一路其餘英雄，依偏好排序，等級都是 1）。
 * @param {object} a
 * @param {string} a.clubId
 * @param {Array|null} a.roster   五位選手（上路到輔助），能力與年齡是**加入那年**的；沒有名單的俱樂部 ⇒ null（席位身分、中性偏好）
 * @param {number} a.today        世界日
 * @param {object|null} a.seasonState  { season, startDay, fixtures, outcomes }
 * @param {Array} a.heroes        英雄資料庫
 * @param {string} [a.rule]       規則集的 aiMastery 層：ai.pool.v1（v36、v37）或 ai.pool.v2（v38）
 */
export function aiOpponentDossier({ clubId, roster, today, seasonState, heroes, rule = AI_POOL_VERSION }) {
  if (!AI_POOL_VERSIONS.includes(rule)) throw new Error(`unknown AI hero pool rule "${rule}"`);
  const worldMatches = clubMatches(clubId, today, seasonState);
  const players = SEATS.map((seat, i) => {
    const p = roster?.[i] ?? null, lane = p?.role ?? LANES[i], playerId = p?.id ?? `${clubId}:p${i + 1}`;
    const joinYear = Number(/:y(\d+)$/.exec(playerId)?.[1] ?? 1), joinDay = (joinYear - 1) * AI_POOL.yearDays;
    const career = rule === "ai.pool.v2" ? Math.max(0, (p?.age ?? 0) - AI_POOL.academyFromAge) : AI_POOL.academySeasons;
    const academy = AI_POOL.academyPerSeason * Math.min(career, joinYear - 1);
    const matches = academy + worldMatches * Math.max(0, 1 - joinDay / today);
    const order = heroes.filter((h) => h.lane === lane).map((h) => ({ id: h.id, key: preference(playerId, p?.stats ?? null, h) }))
      .sort((a, b) => b.key - a.key || (a.id < b.id ? -1 : 1));
    const pool = spread(matches, (p?.age ?? 0) >= AI_POOL.seniorAge).map((x, rank) => {
      const xp = Math.round(x.matches * AI_POOL.xpPerMatch);
      return { heroId: order[rank].id, rank, share: x.share, matches: x.matches, xp, level: grantXp(emptyHero(), xp).level };
    });
    return { seat, playerId, name: p?.name ?? null, lane, joinDay, matches, poolSize: pool.length, heroes: pool, outside: order.slice(pool.length).map((h) => h.id) };
  });
  return { version: rule, teamId: clubId, day: today, worldMatches, players };
}

/** 這個席位的選手對這位英雄的等級；不在他的池子裡 ⇒ 1。 */
export const aiMasteryLevelOf = (dossier, seat, heroId) =>
  dossier?.players.find((p) => p.seat === seat)?.heroes.find((h) => h.heroId === heroId)?.level ?? 1;
