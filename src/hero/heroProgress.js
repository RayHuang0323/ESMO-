// ============================================================================
//  hero/heroProgress.js — Hero Progress 唯一正式模型（Sprint08，純 JS）
//  閉環：BattleResult → applyMatchResult → { xp/level/mastery } → buildLoadout
//        → LogicEngine(seed, loadout) → 下場沿用。
//  無第二套 State/EXP：本模組是唯一模型；儲存由 heroProgressStore 適配。
//
//  ── Hero Formula ──────────────────────────────────────────────────────────
//  EXP/場：90 + K*8 + A*4 + 參與率*60 + 勝利80 + MVP60（上限 400）
//  升級需求：need(L)=round(120*1.18^(L-1))，等級上限 20
//  屬性成長（每級，L1 為基準 1.0）：HP+2.0%｜ATK+1.6%｜Armor+1.2%｜AttackSpeed+1.0%
//  引擎映射（戰鬥模型為 power/tough 雙通道）：
//    tough 乘數 = hpMult × armorMult（生命與減傷 → 有效生命）
//    power 乘數 = atkMult × asMult （攻擊與攻速 → 每秒輸出）
// ============================================================================

export const LEVEL_CAP = 20;
export const XP_CAP_PER_MATCH = 400;

export const xpNeed = (level) => Math.round(120 * Math.pow(1.18, level - 1));   // L→L+1
export const attrs = (level) => {
  const L = Math.min(LEVEL_CAP, Math.max(1, level)) - 1;
  const hp = 1 + 0.020 * L, atk = 1 + 0.016 * L, armor = 1 + 0.012 * L, atkSpd = 1 + 0.010 * L;
  return { hp, atk, armor, atkSpd, toughMult: hp * armor, powerMult: atk * atkSpd };
};

//  ── 熟練等級在比賽裡的作用（規則集的 masteryCurve 層，moba-sim.v38 起；規格 review/core-v38/01）────────────────
//   "v1"（v37 以前）：就是 attrs(level)，每級等量放大傷害與耐久。
//   "v2"：收益遞減——每升一級，到滿級的剩餘距離縮短 12%；直接數值的上限大幅降低，另一部分改成**技能銜接**：
//         英雄技能的冷卻結束後，還要 skillLag 秒才接得上下一次施放，越熟練越短（滿級 0）。選手的 16 項能力、體力與
//         CombatDecision 都不碰這一項，所以不會重複加成。
export const MASTERY_CURVES = Object.freeze(["v1", "v2"]);
export const MASTERY_V2 = Object.freeze({ keep: 0.88, hp: 0.05, atk: 0.04, armor: 0.03, atkSpd: 0.02, lagSec: 3 });
/** 等級 → 熟練程度 0（1 級）～1（滿級）。用連乘而不是 Math.pow：每個瀏覽器逐位元相同。 */
export function masteryProgress(level) {
  const steps = Math.min(LEVEL_CAP, Math.max(1, Math.floor(Number(level) || 1))) - 1;
  let left = 1, end = 1;
  for (let i = 1; i < LEVEL_CAP; i++) { end *= MASTERY_V2.keep; if (i <= steps) left *= MASTERY_V2.keep; }
  return (1 - left) / (1 - end);
}
/** 一個等級在比賽裡的全部作用；"v1" 與 attrs(level) 相同，不帶 skillLag。 */
export function masteryEffect(level, curve = "v1") {
  if (curve === "v1") return attrs(level);
  if (curve !== "v2") throw new Error(`unknown mastery curve "${curve}"`);
  const g = masteryProgress(level), M = MASTERY_V2;
  const hp = 1 + M.hp * g, atk = 1 + M.atk * g, armor = 1 + M.armor * g, atkSpd = 1 + M.atkSpd * g;
  return { hp, atk, armor, atkSpd, toughMult: hp * armor, powerMult: atk * atkSpd, skillLag: M.lagSec * (1 - g) };
}

export const emptyHero = () => ({
  xp: 0, level: 1,
  mastery: { games: 0, wins: 0, mvps: 0, k: 0, d: 0, a: 0, dmg: 0, heal: 0, twrDmg: 0 },
});
export const createInitialProgress = (heroIds) =>
  Object.fromEntries(heroIds.map((id) => [id, emptyHero()]));

export function xpFromResult(pr) {
  const raw = 90 + pr.k * 8 + pr.a * 4 + Math.round(pr.participation * 60) + (pr.won ? 80 : 0) + (pr.mvp ? 60 : 0);
  return Math.min(XP_CAP_PER_MATCH, raw);
}

/** 加 XP 並處理連續升級；回傳 {xp,level,levelsGained} */
export function grantXp(hero, gain) {
  let { xp, level } = hero;
  xp += gain;
  let levelsGained = 0;
  while (level < LEVEL_CAP && xp >= xpNeed(level)) { xp -= xpNeed(level); level += 1; levelsGained += 1; }
  if (level >= LEVEL_CAP) xp = Math.min(xp, xpNeed(LEVEL_CAP));   // 封頂後不再溢流
  return { xp, level, levelsGained };
}

/**
 * 唯一入口：BattleResult + heroAssign（playerId→heroId）→ 新 progress + 明細
 * 純函數：不改動入參。`curve`＝這場比賽的規則集用的熟練曲線（只影響明細裡顯示的數值，不影響經驗與等級）。
 */
export function applyMatchResult(progress, battleResult, heroAssign, curve = "v1") {
  const next = JSON.parse(JSON.stringify(progress));
  const detail = [];
  //  Milestone I-close：出賽序號。賽前配置要能誠實標示「最近使用」，就得知道
  //    哪些英雄是**最後一場**出賽的。刻意用單調遞增的序號而非 Date.now()——
  //    applyMatchResult 是純函數，塞時鐘進去會讓它不再可重現（驗證腳本會抖）。
  //    舊存檔沒有這個欄位 ⇒ 視為 0 ⇒ 只是還沒有紀錄，不是錯誤。
  const seq = Object.values(next).reduce((m, h) => Math.max(m, h?.lastMatchSeq ?? 0), 0) + 1;
  for (const pr of battleResult.players) {
    const heroId = heroAssign[pr.id];
    if (!heroId) continue;
    if (!next[heroId]) next[heroId] = emptyHero();
    const h = next[heroId];
    const before = { level: h.level, ...masteryEffect(h.level, curve) };
    const gain = xpFromResult(pr);
    const g = grantXp(h, gain);
    h.xp = g.xp; h.level = g.level;
    const m = h.mastery;
    m.games += 1; m.wins += pr.won ? 1 : 0; m.mvps += pr.mvp ? 1 : 0;
    m.k += pr.k; m.d += pr.d; m.a += pr.a; m.dmg += pr.dmg; m.heal += pr.heal; m.twrDmg += pr.twrDmg;
    h.lastMatchSeq = seq;
    detail.push({ playerId: pr.id, heroId, xpGain: gain, levelsGained: g.levelsGained,
      levelBefore: before.level, levelAfter: h.level,
      attrsBefore: before, attrsAfter: masteryEffect(h.level, curve) });
  }
  return { progress: next, detail };
}

/** progress + heroAssign → 引擎 loadout（{playerId:{level,toughMult,powerMult}}） */
export function buildLoadout(progress, heroAssign) {
  const out = {};
  for (const [pid, heroId] of Object.entries(heroAssign)) {
    const level = progress[heroId]?.level ?? 1;
    const a = attrs(level);
    out[pid] = { level, toughMult: a.toughMult, powerMult: a.powerMult };
  }
  return out;
}
