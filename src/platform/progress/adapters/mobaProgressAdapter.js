// ============================================================================
//  progress/adapters/mobaProgressAdapter.js — BattleResult.v2 → Transaction（Sprint25）
//
//  只讀 BattleResult.v2 真實提供的欄位（winner / score / players[].rating /
//  participation / mvp / id）。**不修改 BattleResult.v2**。
//
//  ⚠ matchId：BattleResult.v2 **沒有 matchId、也沒有時間戳**（契約凍結，不能加）。
//    → 本 Adapter 以「比賽內容」決定性推導 matchId（內容雜湊）。
//    影響（誠實）：兩場「完全相同」的比賽（同勝方、同時長、同比分、10 人 KDA/
//    金錢/傷害全等）會得到同一個 matchId → 第二場不重複發獎。
//    這在實務上機率極低（duration 是 0.5 秒步進的浮點、dmg 是浮點），
//    而且 **比現況更安全**：seasonStore 現有的 resultKey 只用
//    winner|duration|score 四個值，碰撞面遠大於此。列為技術債（見交付報告）。
// ============================================================================
import { createMatchProgressTransaction } from "../../contracts/matchProgressTransaction.js";
import { seatPlayers } from "../../contracts/matchLineup.js";
import { calculateLevelProgress, PLAYER_LEVEL_FORMULA_VERSION } from "../playerLevel.js";
import {
  teamRewardsFor, mobaPerfFactor, playerXpFor,
  MOBA_REWARD_FORMULA_VERSION, PLAYER_XP_FORMULA_VERSION,
} from "../rewardFormulas.js";
import { fanWeightForOrigin } from "../fanSourceWeight.js";
//  V0C：成長用的來源分類。與 Fan 分桶不同，但讀同一份 MatchOrigin。
import { matchSourceFromOrigin, isPracticeSource } from "../matchSource.js";
import { tacticIntentOf } from "../../mastery/clubMasteryState.js";
import { isBattleResult } from "../../contracts/battleResultVersion.js";

/** 我方固定為藍隊（與 roster.js / draftRoster 一致）。 */
const HOME = "blue";

/** 決定性 matchId：BattleResult 內容 → 穩定字串（同一場永遠同一個 id）。 */
export function mobaMatchId(br) {
  const parts = [
    br.winner,
    round3(br.duration),
    br.score?.blue, br.score?.red,
    round3(br.gold?.blue), round3(br.gold?.red),
    br.towers?.blue, br.towers?.red,
    br.mvpId ?? "-",
    ...(br.players ?? []).map((p) => `${p.id}:${p.k}/${p.d}/${p.a}:${round3(p.gold)}:${round3(p.dmg)}`),
  ];
  return "m" + fnv1a(parts.join("|"));
}

/**
 * BattleResult.v2 → MatchProgressTransaction.v1
 * @param {object} br      BattleResult.v2（唯一資料來源，不重新統計）
 * @param {object} ctx     { players, lineup, streak, fansNow }
 *   players = profileStore.players（用來取 previousXp；只讀，不寫）
 *   lineup  = profileStore.lineup（Milestone E 先發指派；缺 ⇒ identity ⇒ 行為同 S25）
 *   streak  = 我方 MOBA 連勝（由呼叫端從 seasonStore 推導；本檔不讀 Store）
 *   fansNow = 目前粉絲數（updateEconomy 需要）
 */
export function mobaResultToTransaction(br, ctx = {}) {
  if (!isBattleResult(br)) return null;

  const roster = ctx.players ?? [];
  // ⚠ Milestone E：`BattleResult.players[].id` 是**引擎席位**（b1–b5），不是選手 id。
  //   先發指派上線後，坐在 b3 的可能是新秀（id = "r"+timestamp）——若仍用席位 id 查
  //   profileStore，XP 會發給板凳上的原 b3，而不是實際上場的人。這裡用 lineup 把
  //   席位換回真正的選手；沒有 lineup（舊存檔 / 既有測試 fixture）⇒ identity ⇒ 與 S25 相同。
  //   BattleResult.v2 契約完全沒有改動。
  const seatOwner = seatPlayers(ctx.lineup ?? null, roster);
  const byId = new Map(roster.map((p) => [p.id, p]));
  //  TD-124：席位來自開局紀錄 ⇒ 查不到人就是那位選手已離隊，不得退回「id 剛好等於席位名」的另一個人。
  const playerForSeat = (seatId) => seatOwner[seatId] ?? (ctx.seatsAreRecorded === true ? null : byId.get(seatId)) ?? null;
  const win = br.winner === HOME;

  // ── 團隊獎勵（Legacy updateEconomy 逐字；marginF 用 Legacy 非 CS 分支的語意）──
  //    Legacy deriveMatchContext：非 CS ⇒ margin = win ? 3 : 0 → marginF = 3/8 或 0。
  const marginF = win ? 3 / 8 : 0;
  //  V0C/V0D：這場的成長來源。**只讀 origin**，不看畫面、不看路由。
  const matchSource = matchSourceFromOrigin(ctx.origin ?? null);
  const practice = isPracticeSource(matchSource);
  //  F1：來源權重（練習 < 聯賽 < Major）。origin 由呼叫端從**現役場次**取得；
  //  拿不到就是練習賽權重（保守方向，見 fanSourceWeight.js）。契約欄位一個都沒加。
  //  ⚠ V0D：快速練習的歸零**不在這裡判**——交給 `teamRewardsFor` 唯一那一處。
  const team = teamRewardsFor({
    win, marginF, streak: ctx.streak ?? 0, fansNow: ctx.fansNow ?? 0,
    fanSourceWeight: fanWeightForOrigin(ctx.origin ?? null),
    matchSource,
  });

  // ── 選手 XP（只給「我方且在名單裡」的選手；引擎的紅隊/示範選手不入帳）──
  const ours = (br.players ?? []).filter((p) => p.side === HOME);
  const meanRating = ours.length
    ? ours.reduce((s, p) => s + (Number.isFinite(p.rating) ? p.rating : 0), 0) / ours.length
    : 0;

  //  ── V0D：快速練習送**空的**選手名單 ────────────────────────────────────
  //  這不只是「XP 給 0」。`playerProgress` 為空 ⇒ `applyMatchProgress` 的選手
  //  迴圈根本不會跑 ⇒ 不發 XP、不升級、不發天賦點、不寫成長帳簿，
  //  而且**不會呼叫 `applyMatchWear`** ⇒ 不扣體力、不動連續出賽計數。
  //  「練習不消耗正式體力」因此是結構上的結果，不需要在結算裡加任何分支。
  const playerProgress = [];
  for (const p of practice ? [] : ours) {
    const me = playerForSeat(p.id);
    if (!me) continue;                       // 不在經營名單（引擎預設陣容）→ 不發 XP，不虛構選手
    const perf = mobaPerfFactor(p, meanRating);
    const isMvp = br.mvpId === p.id;
    const xpGained = playerXpFor({ win, perf, isMvp, matchSource });
    const prog = calculateLevelProgress(me.xp ?? 0, xpGained);
    playerProgress.push({
      playerId: me.id,                       // Milestone E：真正上場的選手（非席位 id）
      ...prog,
      reasons: [
        win ? "勝利" : "落敗",
        `表現 ×${perf.toFixed(2)}`,
        `參與度 ${Math.round((p.participation ?? 0) * 100)}%`,
        ...(isMvp ? ["MVP"] : []),
      ],
    });
  }

  return createMatchProgressTransaction({
    matchId: mobaMatchId(br),
    mode: "moba",
    sourceResultVersion: br.schema,
    teamRewards: { money: team.money, fans: team.fans, reputation: 0 },  // reputation：F0 起 deprecated，欄位保留、恆 0（TD-22）
    playerProgress,
    unlocks: [],
    metadata: {
      //  V0C：這場的來源（unknown / practice / competitive / official），交給 PCGM 用。
      matchSource,
      winner: win ? "us" : "enemy",
      score: { us: br.score?.blue ?? 0, enemy: br.score?.red ?? 0 },
      rewardFormulaVersion: MOBA_REWARD_FORMULA_VERSION,
      playerXpFormulaVersion: PLAYER_XP_FORMULA_VERSION,
      playerLevelFormulaVersion: PLAYER_LEVEL_FORMULA_VERSION,
      //  Meta Progression v1：這場的戰術，以及有沒有「打出它該有的樣子」。
      //  兩個來源都是既有的權威資料：`br.tactic`（引擎 configureMatch 的 meta）
      //  與 `br.tacticExecution`（引擎真實執行統計）。這裡只轉述，
      //  判定門檻與 fail-closed 規則住在 `mastery/clubMasteryState.js`。
      tacticId: br.tactic?.tacticId ?? null,
      //  v21 修正過的模板：出貨版的目標不適用，不寫進專精的 intent（使用次數照記；Owner 2026-11-01 第 4 點）。
      tacticIntent: br.tactic?.evidenceGoals === "unscored" ? false : tacticIntentOf("moba", br.tactic?.tacticId, br.tacticExecution?.blue).intent,
    },
  });
}

const round3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);

/** FNV-1a 32-bit：決定性、無相依、跨 Node/瀏覽器一致。 */
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(36);
}
