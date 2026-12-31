// ============================================================================
//  battle/moba/playerCombatProfile.js — PlayerCombatProfile.v1（TD-100／TD-101 共用契約）
//
//  每個席位（b1–b5、r1–r5）都由同一種資料描述，玩家與 AI 選手形狀相同：
//    { seat, side, source, playerRef, stats16, energy, heroId, heroMastery: { level, source } }
//  只有一支作用函式 `toEngineSeatInputs(profile)`：**簽章不收 side**，輸出只以席位為鍵。
//  能力、疲勞、熟練都沿用既有的唯一曲線（getPlayerDerivedStats／applyFatigueToStats／
//  executionFactorOf／heroProgress.masteryEffect），不新增第二條。
//
//  紅線（與 mobaPlayerStats 相同）：能力只進行為層的能力槽；熟練與疲勞只經既有的
//  loadout（powerMult／toughMult）通道。不產生勝率、OVR 或任何隱藏加成。
//  推導、不落盤：輸入是存檔與決定性的 AI 名單，輸出只進本場的 MatchSetup。
//  純函式：不讀 Store、不 import 引擎、不碰時鐘或亂數。
// ============================================================================
import { getPlayerDerivedStats } from "../../platform/talents/playerDerivedStats.js";
import { applyFatigueToStats, executionFactorOf } from "../../platform/condition/playerCondition.js";
import { seatPlayers } from "../../platform/contracts/matchLineup.js";
import { masteryEffect } from "../../hero/heroProgress.js";
import { STAT_DEF } from "../../data/playerModel.js";
import { aiMasteryLevelOf } from "./aiHeroPool.js";

export const PLAYER_COMBAT_PROFILE_VERSION = "PlayerCombatProfile.v1";
/** AI 選手的英雄熟練規則：中性＝每位英雄都是等級 1（v34／v35）；ai.pool.v1＝選手自己的英雄池（v36 起，見 aiHeroPool.js）；
 *  ai.pool.v2＝同上，新簽選手另有自己的既有職涯（v38）。 */
export const AI_MASTERY_RULES = Object.freeze(["ai.neutral.v1", "ai.pool.v1", "ai.pool.v2"]);
export const COMBAT_SEATS = Object.freeze({
  blue: Object.freeze(["b1", "b2", "b3", "b4", "b5"]),
  red: Object.freeze(["r1", "r2", "r3", "r4", "r5"]),
});
/** 沒有名單資料的席位用中性能力（16 項全 70 ⇒ 能力層零偏移），並記一筆 note。 */
const NEUTRAL = 70;
const neutralStats = () => Object.fromEntries(STAT_DEF.map(({ key }) => [key, NEUTRAL]));
const levelOf = (v) => (Number.isFinite(Number(v)) && Number(v) >= 1 ? Math.floor(Number(v)) : 1);

/** 席位上實際上場的英雄：選角名單優先；沒有選角 ⇒ 引擎預設英雄（呼叫端注入，本檔不 import 靜態名單）。 */
export function heroOnField(roster, seat, defaultHeroAssign = null) {
  return roster?.[seat]?.heroId ?? defaultHeroAssign?.[seat] ?? null;
}

function profileOf({ seat, side, source, player, heroId, mastery }) {
  return {
    version: PLAYER_COMBAT_PROFILE_VERSION,
    seat, side, source,
    playerRef: player?.id ?? null,
    stats16: player ? getPlayerDerivedStats(player) : neutralStats(),
    energy: Number.isFinite(Number(player?.energy)) ? Number(player.energy) : 100,
    heroId,
    heroMastery: mastery,
  };
}

/**
 * 十個席位的 PlayerCombatProfile。
 * @param {object} a
 * @param {object|null} a.roster              { seat: { heroId } }（選角）；null ⇒ 每席都是預設英雄
 * @param {object|null} a.defaultHeroAssign   席位 → 預設英雄（HERO_ASSIGN，呼叫端注入）
 * @param {object} a.blue  { players, lineup, heroProgress }：玩家自己的選手與英雄熟練（heroId → { level }）
 * @param {object} a.red   { players, dossier }：對手當年的 AI 名單（index 0–4 ⇒ r1–r5；缺 ⇒ 中性）；dossier＝aiOpponentDossier 的輸出，只有 ai.pool.* 會讀，缺了就拒絕
 * @param {string} [a.aiMasteryRule]
 * @returns {{ ok: boolean, profiles: object|null, notes: string[], errors: string[] }}
 */
export function buildCombatProfiles({ roster = null, defaultHeroAssign = null, blue = {}, red = {}, aiMasteryRule = "ai.neutral.v1" } = {}) {
  const notes = [], errors = [];
  if (!AI_MASTERY_RULES.includes(aiMasteryRule)) errors.push(`ai_mastery_rule_unknown:${aiMasteryRule}`);
  const seated = seatPlayers(blue.lineup ?? null, Array.isArray(blue.players) ? blue.players : []);
  const redPlayers = Array.isArray(red.players) ? red.players : [];
  if (!redPlayers.length) notes.push("red: no opponent roster; neutral stats used");
  const pooled = aiMasteryRule !== "ai.neutral.v1";
  if (pooled && red.dossier?.players?.length !== COMBAT_SEATS.red.length) errors.push("ai_mastery_missing");
  else if (aiMasteryRule === "ai.pool.v2" && red.dossier.version !== aiMasteryRule) errors.push("ai_mastery_version");
  const profiles = {};
  for (const seat of COMBAT_SEATS.blue) {
    const heroId = heroOnField(roster, seat, defaultHeroAssign);
    if (!heroId) errors.push(`hero_missing:${seat}`);
    const player = seated[seat] ?? null;
    if (!player) notes.push(`${seat}: no player seated; neutral stats used`);
    profiles[seat] = profileOf({ seat, side: "blue", source: "human", player, heroId,
      mastery: { level: levelOf(blue.heroProgress?.[heroId]?.level), source: "player" } });
  }
  COMBAT_SEATS.red.forEach((seat, i) => {
    const heroId = heroOnField(roster, seat, defaultHeroAssign);
    if (!heroId) errors.push(`hero_missing:${seat}`);
    //  TD-101：AI 選手**永遠不讀**玩家本機的英雄熟練。
    profiles[seat] = profileOf({ seat, side: "red", source: "ai", player: redPlayers[i] ?? null, heroId,
      mastery: { level: pooled ? aiMasteryLevelOf(red.dossier, seat, heroId) : 1, source: aiMasteryRule } });
  });
  return { ok: errors.length === 0, profiles: errors.length ? null : profiles, notes, errors };
}

/**
 * 唯一作用函式：一份 profile → 這個席位的引擎輸入。**不收 side、不看席位前綴**——
 * 同樣的 profile 內容在任何席位都得到同樣的輸出（F2／F4）。
 * `masteryCurve`＝規則集的熟練曲線；"v2" 的輸出多一項 skillLag（技能銜接延遲，秒；體力不影響它）。
 * @returns {{ statSlot: { id, playerId, stats }, loadout: { level, toughMult, powerMult, skillLag? } }}
 */
export function toEngineSeatInputs(profile, masteryCurve = "v1") {
  const condition = { energy: profile.energy };
  const level = levelOf(profile.heroMastery?.level);
  const a = masteryEffect(level, masteryCurve);
  const k = executionFactorOf(condition);
  return {
    statSlot: { id: profile.seat, playerId: profile.playerRef ?? profile.seat, stats: applyFatigueToStats(profile.stats16, condition) },
    loadout: { level, toughMult: k === 1 ? a.toughMult : a.toughMult * k, powerMult: k === 1 ? a.powerMult : a.powerMult * k, ...(a.skillLag === undefined ? {} : { skillLag: a.skillLag }) },
  };
}

/** 十份 profile → MatchSetup 的 playerSlots 與 loadout（依席位順序輸出）。 */
export function combatSetupInputs(profiles, masteryCurve = "v1") {
  const playerSlots = { blue: [], red: [] }, loadout = {};
  for (const side of ["blue", "red"]) {
    for (const seat of COMBAT_SEATS[side]) {
      const out = toEngineSeatInputs(profiles[seat], masteryCurve);
      playerSlots[side].push(out.statSlot);
      loadout[seat] = out.loadout;
    }
  }
  return { playerSlots, loadout };
}
