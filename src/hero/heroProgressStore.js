// ============================================================================
//  hero/heroProgressStore.js — Hero Progress 唯一儲存（Sprint08）
//  模型邏輯全在 heroProgress.js（純）；本檔只做 zustand 包裝 + 持久化適配。
//  持久化：瀏覽器 localStorage；無 localStorage（Node/SSR）自動退化為記憶體。
//  觸發：useBattleFeed 偵測終局 → recordBattleResult(finalSnap)（單向，一場一次）。
//
//  ── B1B：版本化 ＋ 向下相容（B1A 風險 R6）────────────────────────────────
//  舊格式是**裸的** `{ heroId: {xp, level, mastery} }`，沒有版本欄位。
//  新格式包一層 `{ schema: "HeroProgress.v3", progress: {...} }`。
//  ⚠ **鍵名刻意不變**：換鍵會讓所有既有玩家的熟練歸零，而熟練是勝負的
//    主要決定者（271b31d）。改用**形狀偵測**相容，形狀規則只有一份，
//    住在 `platform/persistence/localSaveProvider.js`。
//
//  ⚠ 熟練屬 Cloud Save 的 A 類：它與生涯**必須是同一個時點**，
//    所以真正的存檔出口是 `saveGateway`（見 `installProgress`）。
//    本檔自己的 `persist.save` 只是「賽後立刻落地」的即時保險。
// ============================================================================
import { create } from "zustand";
import { applyMatchResult, buildLoadout, createInitialProgress } from "./heroProgress.js";
import { HERO_ASSIGN, ALL_HERO_IDS } from "../data/roster.js";
import { readHeroProgressPayload, heroProgressPayload, quarantine } from "../platform/persistence/localSaveProvider.js";
import { isBattleResult } from "../platform/contracts/battleResultVersion.js";
import { noteWriteError } from "../platform/persistence/storageQuota.js";

const KEY = "esmo.heroProgress.v2";   // Sprint09：heroId 對接 CHAMPIONS_100，鍵空間更換
const canLS = typeof localStorage !== "undefined";
const persist = {
  /**
   * ⚠ B1C：讀不懂**要先隔離**，不能靜默退回初始熟練。
   *   熟練歸零＋下一次存檔覆寫 = 玩家練了幾十場的東西無聲消失。
   *   「鍵不存在」（第一次玩）與「讀不懂」是兩件事，這裡分得開。
   */
  load() {
    if (!canLS) return null;
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { return null; }
    if (raw === null || raw === "") return null;          // 第一次玩，正常
    const r = readHeroProgressPayload(raw);
    if (r.progress === null) quarantine(KEY, raw, "parse_failed");
    return r.progress;
  },
  save(p) {
    if (!canLS) return { ok: false, error: "no_storage" };
    //  ⚠ 這裡的 catch **回報**而不是靜默吞掉（B1A 風險 R3）。
    //    呼叫端目前只在賽後用它，真正會顯示給玩家的錯誤走 `saveGateway`。
    try { localStorage.setItem(KEY, JSON.stringify(heroProgressPayload(p))); return { ok: true }; }
    catch (e) { noteWriteError(e); return { ok: false, error: String(e?.message ?? e) }; }
  },
};

export const useHeroProgressStore = create((set, get) => ({
  progress: persist.load() ?? createInitialProgress(ALL_HERO_IDS),
  lastDetail: null,          // 本場 EXP/升級明細（BattleEndScreen 用）
  lastRecordedKey: null,     // 防同場重複入帳

  /** Sprint09：只消費 BattleResult（唯一來源），不再自行從 snapshot 演算 */
  recordBattleResult(br) {
    if (!isBattleResult(br)) return null;
    const key = `${br.winner}|${br.duration}|${br.score.blue}:${br.score.red}`;
    if (get().lastRecordedKey === key) return null;
    const assign = Object.fromEntries(br.players.map((p) => [p.id, p.heroId]));  // 由 result 推導
    const { progress, detail } = applyMatchResult(get().progress, br, assign);
    persist.save(progress);
    set({ progress, lastDetail: detail, lastRecordedKey: key });
    return detail;
  },

  /**
   * BP-9 P0-A：帳本已經寫進 profile 之後才呼叫。同一個 commitKey 只算一次。
   *
   * ⚠ 已入帳的識別放在**這場出賽的英雄身上**（`lastCommitKey`），跟成長是同一次
   *   setItem，兩者不可能分開，也會跟著熟練一起進雲端信封。
   * ⚠ 不要改成 progress 頂層的清單：progress 的每個鍵都被當成英雄掃
   *   （`mobaHeroSource`、熟練統計），多一個鍵就多一隻假英雄。
   * ⚠ 只留最新一場就夠。會回到這裡的只有還在日誌裡的那一場，
   *   更早的比賽已經被帳本與賽程收尾擋住，所以其他英雄的標記會清掉，不佔存檔。
   * ⚠ 寫不進去時記憶體還是要更新（帳已經入了），由呼叫端留著日誌重試。
   *
   * `credit`（TD-117，由這場比賽的規則集決定，見 matchRuleset.masteryCreditOf）："all"＝場上十位都算（v35 以前）；
   * "own"＝只算自己隊伍實際上場的五位（自己固定是藍方）。既有的熟練度不回算、不扣除。
   */
  applyCommitted(commitKey, br, credit = "all", curve = "v1") {
    if (!isBattleResult(br)) return { applied: false, persisted: true, detail: null };
    const cur = get().progress;
    const assign = Object.fromEntries(br.players.filter((p) => credit !== "own" || p.side === "blue").map((p) => [p.id, p.heroId]));
    const heroIds = Object.values(assign).filter(Boolean);
    if (heroIds.some((id) => cur[id]?.lastCommitKey === commitKey)) {
      const again = persist.save(cur);
      return { applied: false, persisted: again.ok, detail: null };
    }
    const { progress, detail } = applyMatchResult(cur, br, assign, curve);
    for (const h of Object.values(progress)) if (h?.lastCommitKey) delete h.lastCommitKey;
    for (const id of heroIds) if (progress[id]) progress[id].lastCommitKey = commitKey;
    const w = persist.save(progress);
    set({ progress, lastDetail: detail });
    return { applied: true, persisted: w.ok, detail };
  },

  /** 下場沿用：目前 progress → 引擎 loadout */
  getLoadout() { return buildLoadout(get().progress, HERO_ASSIGN); },

  /**
   * B1B：把一份 progress 整個裝回去（**還原用**，不是累加）。
   *
   * ⚠ 只有 `saveGateway.applyBundle()` 該呼叫它——那是唯一能保證
   *   「生涯與熟練是同一個時點」的地方（B1A 風險 R1）。
   * ⚠ 也會清掉 `lastRecordedKey`：換了一份存檔之後，上一份的防重複鍵
   *   會讓還原後的第一場比賽被誤判成「已經記過了」。
   */
  installProgress(progress) {
    if (!progress || typeof progress !== "object") return false;
    persist.save(progress);
    set({ progress, lastDetail: null, lastRecordedKey: null });
    return true;
  },

  resetProgress() {
    const p = createInitialProgress(ALL_HERO_IDS);
    persist.save(p);
    set({ progress: p, lastDetail: null, lastRecordedKey: null });
  },
}));
