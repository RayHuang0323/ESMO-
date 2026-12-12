import { posFit } from "../../data/playerModel.js";
import { makeRecruitmentId } from "../contracts/recruitment.js";

// 舊存檔的偵查紀錄只有池內編號。保留預設名單的舊情報，換批後以完整身分查詢。
export function scoutLevelOf(prospect, seed, records) {
  const key = makeRecruitmentId(seed, prospect.id);
  const legacy = seed === 7 ? records[prospect.id] : 0;
  return Math.max(prospect.scoutLv, records[key] ?? 0, legacy ?? 0);
}

export function compareRoleDepth(prospect, players, signedPlayerId) {
  const role = "MOBA" + prospect.role;
  const peers = players.filter((player) => player.role === prospect.role && player.id !== signedPlayerId);
  const score = posFit(prospect, role);
  const best = peers.length ? Math.max(...peers.map((p) => posFit(p, role))) : null;
  const rank = 1 + peers.filter((p) => posFit(p, role) > score).length;
  const recommendation = !peers.length ? "填補位置空缺" : rank === 1 ? "競爭先發席位" : rank === 2 ? "輪替人選" : "培養人選";
  return { score, best, recommendation, development: prospect.archetypeLabel };
}
