// ============================================================================
//  battle/moba/liveOpponentDossier.js — 進行中的生涯 → 今天這位對手的名冊（ai.pool.*）
//
//  選角畫面與正式開局都呼叫這一支，而且只有這一支 ⇒ 選角時看到的對手和上場的對手是同一批。
//  純推導：呼叫端給世界日與賽季資料；這裡接上既有的 AI 名單與英雄資料庫。
// ============================================================================
import { aiRosterAt, aiTeamById } from "../../platform/competition/aiTeams.js";
import { careerYearOf } from "../../platform/time/worldClock.js";
import { CHAMPIONS_100 } from "../../data/heroDatabase.js";
import { aiOpponentDossier } from "./aiHeroPool.js";

/**
 * @param {object} a
 * @param {string|null} a.opponentId   對手俱樂部；不是聯賽隊伍 ⇒ 沒有名單（席位身分）
 * @param {number} a.days              世界日（meta.days）
 * @param {object|null} a.seasonState  competitionByMode.moba
 * @param {string} a.rule              本場規則集的 aiMastery 層（ai.pool.*）
 */
export function liveOpponentDossier({ opponentId, days, seasonState, rule }) {
  const team = aiTeamById(opponentId), { year, dayOfYear, daysPerYear } = careerYearOf(days);
  //  英雄池依**加入那年**的能力決定，一輩子不變（能力會隨年齡改變；拿今天的能力排序會讓熟練度跳來跳去）。
  const joinYear = (p) => Number(/:y(\d+)$/.exec(p.id)?.[1] ?? 1);
  const roster = team ? aiRosterAt(team, year).map((p, i) => aiRosterAt(team, joinYear(p))[i]) : null;
  return aiOpponentDossier({ clubId: opponentId ?? "club:unknown", roster, today: (year - 1) * daysPerYear + dayOfYear, seasonState, heroes: CHAMPIONS_100, rule });
}
