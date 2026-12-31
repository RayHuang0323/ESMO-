// ============================================================================
//  platform/persistence/matchCommit.js — BP-9 P0-A：比賽提交的日誌與警示（只管儲存）
//
//  ── 為什麼要有這一層 ──────────────────────────────────────────────
//  一場 MOBA 比賽要改三把 localStorage 鍵：profile（帳本、資金、賽程）、
//  heroProgress、season。localStorage 沒有交易，以前是各寫各的，所以配額不足時
//  會留下「熟練與 Season 寫了、帳本沒寫」的狀態，而且重打一次就再算一次（W2 實測）。
//
//  現在的規則：**profile 是唯一權威**。單次 setItem 本身是原子的，那一筆帳本寫進去，
//  這場才算發生。流程在 `progress/commitMatch.js`：
//    ① 寫日誌（這裡的 journal）② 一次寫完 profile ③ 寫熟練與 Season（都有防重）④ 刪日誌
//  任何一步中斷，開機時看 profile 有沒有那筆帳：有就補完 ③，沒有就當作沒發生。
//
//  ⚠ 日誌不含 `timeline`：它佔單場七成以上，而恢復只用得到勝負與數據。
//    放進去會讓日誌本身就寫不進快滿的儲存空間。
//  ⚠ 警示獨立存放，並且在 sessionStorage 留一份：空間滿到連警示都寫不進去時，
//    同一個分頁重新整理仍然要告訴玩家。
//  ⚠ 本檔不 import 任何 store（profileStore 會 import 本檔）。
// ============================================================================
import { create } from "zustand";
import { noteWriteError, quotaHit, resetQuotaHit } from "./storageQuota.js";
import { masteryCreditOf } from "../contracts/matchRuleset.js";

export const COMMIT_JOURNAL_KEY = "esmo.commit.journal.v1";
export const COMMIT_ALERT_KEY = "esmo.commit.alert.v1";
export const COMMIT_AUDIT_KEY = "esmo.commit.audit.v1";
export const COMMIT_JOURNAL_SCHEMA = "MatchCommitJournal.v1";
export const JOURNAL_STATES = Object.freeze({ prepared: "prepared", failed: "failed" });
export const ALERT_KINDS = Object.freeze({ match: "match", derived: "derived", save: "save" });

const MAX_AUDIT_FINDINGS = 12;

const local = () => (typeof localStorage !== "undefined" ? localStorage : null);

/**
 * 存檔是不是已經頂到瀏覽器上限。
 * ⚠ 只用來決定提示怎麼說，不用來決定能不能存：能不能存只看真的寫入結果。
 * ⚠ 先看「寫入時遇過配額錯誤」：各瀏覽器上限不同（Safari、Firefox 可能比 Chrome 緊）。
 *   字元數只是重新整理後、還沒再寫一次之前的補充判斷（Chrome 實測上限 5,242,880）。
 */
export const STORAGE_FULL_HINT = 4_900_000;
export function storageLooksFull() {
  if (quotaHit()) return true;
  //  重新整理後旗標歸零，但當時的提示有落盤：沿用它記下的判斷（Safari 等上限比 Chrome 小的瀏覽器靠這個）。
  if (useCommitAlertStore.getState().alert?.full === true) return true;
  const s = local();
  if (!s) return false;
  let n = 0;
  try {
    for (let i = 0; i < s.length; i++) { const k = s.key(i); n += k.length + (s.getItem(k)?.length ?? 0); }
  } catch {
    return false;
  }
  return n >= STORAGE_FULL_HINT;
}
const session = () => (typeof sessionStorage !== "undefined" ? sessionStorage : null);

/**
 * 這一場比賽的穩定識別。同一場怎麼重打都是同一個值。
 *
 * ⚠ 不能用 `matchId`：它由賽果內容推導，同一場賽程重打結果不同，id 就不同。
 * ⚠ 賽程優先用 fixtureId：房間逾時重開會換 sessionId，但還是同一場。
 * ⚠ 帶上賽季：賽程 id 是決定性的，不靠它永遠不重複。
 * ⚠ 一般對戰要帶開賽時間：sessionId 由當天、陣容、attempt 推導，取消排隊會把 attempt
 *   歸零，所以同一天的另一場可能拿到相同的 sessionId（Review 重現過：熟練被當成重複略過）。
 *   失敗的那次根本沒走到熟練，重打換識別也不會重複計算。
 * ⚠ BO3 同一個賽程有多張地圖，用「已打完幾張」區分。結算失敗時 series 會還原，
 *   所以同一張地圖重打還是同一個值（不能用 matchId，理由同上）。
 */
export function commitKeyOf(sess, matchId) {
  const fixtureId = sess?.origin?.fixtureId ?? null;
  const seasonTag = /:s(\d+):/.exec(sess?.origin?.competitionId ?? "")?.[1] ?? "";
  const base = fixtureId ? `${fixtureId}:s${seasonTag}` : sess?.sessionId ? `s:${sess.sessionId}:${sess.launchedAt ?? sess.createdAt ?? 0}` : `m:${matchId}`;
  return sess?.series ? `${base}:m${sess.series.maps?.length ?? 0}` : base;
}

/** 日誌裡的賽果：拿掉 timeline，其他照舊（恢復時寫進 Season 的就是這一份）。 */
export function journalResult(result) {
  if (!result || typeof result !== "object") return result;
  return { ...result, timeline: [] };
}

export function readJournal() {
  const s = local();
  if (!s) return null;
  let raw = null;
  try { raw = s.getItem(COMMIT_JOURNAL_KEY); } catch { return null; }
  if (raw === null || raw === "") return null;
  try {
    const j = JSON.parse(raw);
    if (j?.schema === COMMIT_JOURNAL_SCHEMA && j.commitKey) return j;
  } catch { /* noop: 下面當成壞掉回報 */ }
  return { corrupt: true };
}

export function writeJournal(entry) {
  const s = local();
  if (!s) return { ok: false, error: "no_storage" };
  try {
    s.setItem(COMMIT_JOURNAL_KEY, JSON.stringify({ ...entry, schema: COMMIT_JOURNAL_SCHEMA }));
    return { ok: true };
  } catch (e) {
    noteWriteError(e);
    return { ok: false, error: String(e?.name ?? e?.message ?? e) };
  }
}

export function clearJournal() {
  const s = local();
  if (!s) return false;
  try { s.removeItem(COMMIT_JOURNAL_KEY); return true; } catch { return false; }
}

/**
 * 畫面讀這裡。不進 profile，所以不會被存進存檔、也不影響 dirty 判斷。
 * `retry` 只活在記憶體：它握著完整賽果，重新整理之後由日誌重建或讓玩家重打。
 */
export const useCommitAlertStore = create(() => ({ alert: null, retry: null, notCounted: false }));

/** 同時寫 local 與 session：空間滿時至少留一份。回傳實際寫到哪裡。 */
export function setCommitAlert(input, { retry = null } = {}) {
  const alert = { ...input, full: input.full ?? quotaHit() };
  const raw = JSON.stringify(alert);
  let wrote = false;
  try { local()?.setItem(COMMIT_ALERT_KEY, raw); wrote = true; } catch { /* noop: 空間滿：下面還有 session */ }
  let wroteSession = false;
  try { session()?.setItem(COMMIT_ALERT_KEY, raw); wroteSession = true; } catch { /* noop: 還有記憶體那份 */ }
  useCommitAlertStore.setState({ alert, retry });
  return { local: wrote, session: wroteSession };
}

export function clearCommitAlert() {
  try { local()?.removeItem(COMMIT_ALERT_KEY); } catch { /* noop: 下次再清 */ }
  try { session()?.removeItem(COMMIT_ALERT_KEY); } catch { /* noop: 下次再清 */ }
  useCommitAlertStore.setState({ alert: null, retry: null });
}

/** 開機讀回警示：local 優先，空間滿寫不進去時才看 session。 */
export function loadCommitAlert() {
  for (const store of [local(), session()]) {
    let raw = null;
    try { raw = store?.getItem(COMMIT_ALERT_KEY) ?? null; } catch { raw = null; }
    if (!raw) continue;
    try {
      const a = JSON.parse(raw);
      if (a?.kind) { useCommitAlertStore.setState({ alert: a, retry: null }); return a; }
    } catch { /* noop: 讀不懂就看下一份 */ }
  }
  return null;
}

/**
 * 帳已入、熟練或 Season 還沒寫完的那一場。
 * ⚠ 日誌只有一格，這一筆沒做完之前不能開始下一場，否則它的 Season 紀錄會永遠消失。
 */
export function hasUnfinishedCommit(ledger) {
  const j = readJournal();
  return !!j?.txId && !!ledger?.[j.txId];
}

/**
 * 把日誌佔的空間讓出來，做一次寫入；沒成功就放回去。
 *
 * ⚠ 日誌大約 5 KB，正好可能就是 Season 精簡版缺的那一點。不讓出來的話，比賽明明入帳了，
 *   日曆卻會被一個不影響生涯數值的鍵卡住，重試也永遠沒用（Review 第二輪重現）。
 * ⚠ 先用同樣內容覆寫一次當探測：配額不足時原地覆寫不會多佔空間，還是成功；
 *   寫失敗代表儲存整個壞了，放回去也會失敗，這時不能冒險拿掉日誌。
 * ⚠ 只給 Season 用。中間當機最多少一筆歷史，帳本與熟練都不受影響。
 */
export function withJournalRoom(attempt) {
  const s = local();
  let raw = null;
  try { raw = s?.getItem(COMMIT_JOURNAL_KEY) ?? null; } catch { raw = null; }
  if (raw === null) return attempt();
  try { s.setItem(COMMIT_JOURNAL_KEY, raw); } catch (e) { noteWriteError(e); return null; }
  s.removeItem(COMMIT_JOURNAL_KEY);
  let r = null;
  try {
    r = attempt();
    return r;
  } finally {
    if (!r?.persisted) {
      try { s.setItem(COMMIT_JOURNAL_KEY, raw); } catch { /* noop: 剛讓出來的空間放得下；真的放不下只差一筆 Season，下次重試或開機時提示會清掉 */ }
    }
  }
}

/**
 * 開新比賽或推進日曆前，把待補的那一筆補完。由 commitMatch 註冊，因為 profileStore 不能 import 它。
 * ⚠ 不能改呼叫提示上掛的重試：提示可能已經被別場換掉，那會跑到不相關的提交（Review 第二輪重現）。
 */
let outstandingSettler = null;
export const registerOutstandingSettler = (fn) => { outstandingSettler = fn; };
export const settleOutstandingCommit = () => (outstandingSettler ? outstandingSettler() : false);

/** 這場賽程已經收尾（棄權），它留下的日誌與警示都不再有意義。⚠ 已入帳的日誌還有事要做，不動。 */
export function dropCommitForFixture(fixtureId, ledger) {
  if (!fixtureId) return;
  if (useCommitAlertStore.getState().alert?.fixtureId === fixtureId) clearCommitAlert();
  const j = readJournal();
  if (j?.fixtureId === fixtureId && !ledger?.[j.txId]) clearJournal();
}

/** 一般對戰被放棄：同上。賽程場次不算，賽程還在 launched，警示要留著。 */
export function dropCommitForSession(sessionId, ledger) {
  if (!sessionId) return;
  const a = useCommitAlertStore.getState().alert;
  if (a?.sessionId === sessionId && !a.fixtureId) clearCommitAlert();
  const j = readJournal();
  if (j?.sessionId === sessionId && !j.fixtureId && !ledger?.[j.txId]) clearJournal();
}

/** 開新局或還原整份存檔時用：舊的日誌與警示不屬於新的那份存檔。 */
export function resetCommitState() {
  resetQuotaHit();
  clearJournal();
  clearCommitAlert();
  try { local()?.removeItem(COMMIT_AUDIT_KEY); } catch { /* noop: 只是診斷資料 */ }
}

/**
 * 偵測歷史異常。**只回報，不修。** W2 證實舊版可能留下這些狀態，而這裡分辨不出
 * 當時玩家的哪一場才是真的，所以 Owner 決定不自動補償。
 *
 * @param {object} p.profile
 * @param {object} p.heroProgress
 * @param {Array}  p.seasonHistory
 * @returns {{ checkedAt:number, findings:Array<object> }}
 */
export function detectCommitAnomalies({ profile = null, heroProgress = null, seasonHistory = [], now = 0 } = {}) {
  const findings = [];
  const mobaTx = Object.keys(profile?.processedMatchTransactions ?? {}).filter((k) => k.startsWith("moba:")).length;
  const heroGames = Object.values(heroProgress ?? {}).reduce((n, h) => n + (h?.mastery?.games ?? 0), 0);
  //  一場 MOBA 兩邊共 10 位英雄；career.v36 起只算自己的 5 位（TD-117，看結算收據記下的規則版本 rs）。
  //  ⚠ 只有「多出來」才算異常：少的可能是舊版本或練習賽的差異。
  const ownOnly = Object.values(profile?.matchmaking?.settlements ?? {}).filter((s) => s?.mode === "moba" && masteryCreditOf(s.rs) === "own").length;
  const heroMatches = (heroGames + 5 * ownOnly) / 10;
  if (heroMatches > mobaTx) findings.push({ code: "hero_ahead_of_ledger", heroMatches, mobaTx, excess: heroMatches - mobaTx });
  const sessionLive = profile?.matchmaking?.session ?? null;
  for (const mode of ["moba", "cs"]) {
    for (const f of profile?.competitionByMode?.[mode]?.fixtures ?? []) {
      if (f.status === "launched" && sessionLive?.origin?.fixtureId !== f.id) findings.push({ code: "launched_without_session", mode, fixtureId: f.id });
    }
  }
  const seen = new Map();
  for (const r of seasonHistory ?? []) {
    if (r?.commitKey) seen.set(r.commitKey, (seen.get(r.commitKey) ?? 0) + 1);
  }
  for (const [commitKey, count] of seen) if (count > 1) findings.push({ code: "season_duplicate_commit", commitKey, count });
  return { checkedAt: now, findings: findings.slice(0, MAX_AUDIT_FINDINGS) };
}

/**
 * 補一筆，不蓋掉這一格裡已經有的紀錄。同一件事只留一筆，最多留 20 筆。
 * ⚠ 下次開機 recordAudit 會整份換成重新推導的結果：問題解決了，這裡也就清掉了。
 */
export function appendAudit(finding) {
  let prev = [];
  try { prev = JSON.parse(local()?.getItem(COMMIT_AUDIT_KEY) ?? "null")?.findings ?? []; } catch { /* noop: 讀不懂就當沒有 */ }
  const same = (f) => f?.code === finding.code && f?.commitKey === finding.commitKey;
  return recordAudit({ checkedAt: Date.now(), findings: [...prev.filter((f) => !same(f)), finding].slice(-20) });
}

export function recordAudit(audit) {
  if (!audit?.findings?.length) { try { local()?.removeItem(COMMIT_AUDIT_KEY); } catch { /* noop: 只是診斷資料 */ } return false; }
  try { local()?.setItem(COMMIT_AUDIT_KEY, JSON.stringify(audit)); return true; } catch { return false; }
}
