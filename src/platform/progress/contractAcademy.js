import { STAT_DEF } from "../../data/playerModel.js";

// 沿用 V6 的 FNV 種子與場上數值，舊批次與離線重播仍會生成同一個人。
function draw(seed, index, field) {
  const text = `${seed}|${index}|${field}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return (hash % 10000) / 10000;
}

export function contractAcademyPlayer(careerYear, index, rules) {
  const seed = "c" + careerYear;
  const { statLow, statHigh, ageLow, ageHigh, potentialBonus } = rules.academy;
  const stats = {};
  for (const { key } of STAT_DEF) {
    stats[key] = Math.round(statLow + draw(seed, index, key) * (statHigh - statLow));
  }
  const total = Object.values(stats).reduce((sum, value) => sum + value, 0);
  return {
    id: `academy:contract:${seed}:${index}`, name: `青訓 ${index + 1} 號`, role: "中路",
    age: Math.round(ageLow + draw(seed, index, "age") * (ageHigh - ageLow)),
    potential: Math.min(95, Math.max(50, Math.round(total / STAT_DEF.length) + potentialBonus)),
    lv: 1, xp: 0, energy: 100, morale: 70, stats, contract: rules.renewDays, fromAcademy: true,
  };
}
