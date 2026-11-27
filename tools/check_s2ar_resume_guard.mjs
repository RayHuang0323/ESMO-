#!/usr/bin/env node
// ============================================================================
//  tools/check_s2ar_resume_guard.mjs — Sprint 2A Recovery §2.5／§2.6 的本地 Gate
//
//    node tools/check_s2ar_resume_guard.mjs
//
//  ── 驗什麼 ──────────────────────────────────────────────────────────
//  §2.6 回退守門（故障注入：把落盤的 rulesetId 改成未登記值）
//    · 不恢復、有提示、場次作廢（abandoned），帳本（冪等收據／結算／formLog／財務／賽程賽果）沒有任何新增
//    · 之後送來的結果經 commitMobaMatch 也不入帳（given_up）；fixture 仍是「已出賽、未完成」，可以重新出賽；不棄權
//    · 落盤 simVersion 與登記不一致 ⇒ 同樣不恢復
//    · 正常落盤 career.v20 ⇒ 照常恢復、照常結算
//  §2.5 戰績標記
//    · 結算收據寫入 `rs`＝本場落盤的 rulesetId；沒有落盤規則集（舊存檔）⇒ 不寫、不推定，顯示「舊版紀錄」
//    · 摘要化（saveSlim.compactLedgerEntry）後 `rs` 仍在；每筆摘要（含鍵）不超過 check_bp9_slim_p0b 的既有門檻
//      （冪等收據 220、結算 300——結算摘要加 rs 之前就超過 220，見 §6 的註解）
//
//  ── 做法 ────────────────────────────────────────────────────────────
//  裸 Node 沒有 localStorage ⇒ 用記憶體版（同 check_bp9_commit_p0a）。
//  每個情境開一個**新行程**從磁碟冷啟動（store 是 import 時讀磁碟的，同一個行程驗不到重新整理）。
//  AppShell／useLocalServer 是 React，Node 跑不到：store 層的收尾在這裡實跑，兩支畫面檔只做去註解後的原始碼掃描；
//  畫面上的提示要由瀏覽器實測（回報列為未實測）。
// ============================================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), "..");
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const PROFILE_KEY = "esmo.profile.v1";
const NAME = "check_s2ar_resume_guard";

function installStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const sess = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
  globalThis.sessionStorage = {
    getItem: (k) => (sess.has(k) ? sess.get(k) : null),
    setItem: (k, v) => { sess.set(k, String(v)); },
    removeItem: (k) => { sess.delete(k); },
    key: (i) => [...sess.keys()][i] ?? null,
    get length() { return sess.size; },
  };
  return map;
}

/** 測試用 BattleResult（與 check_r63_competition_integration 同形狀）。 */
function battleResult(players) {
  const ps = (players ?? []).slice(0, 5).map((p, i) => ({
    id: p.id, side: "blue", role: p.role ?? "MID", heroId: null, lv: 12, k: 5, d: 2, a: 4, gold: 12000, dmg: 20000, heal: 0,
    twrDmg: 3000, participation: 0.7, rating: 7.5, won: true, mvp: i === 0,
  }));
  return {
    schema: "BattleResult.v2", mode: "moba", teams: { blue: { name: "player" }, red: { name: "opponent" } }, winner: "blue",
    duration: 1832, score: { blue: 24, red: 17 }, gold: { blue: 60000, red: 52000 }, towers: { blue: 7, red: 3 }, dragon: 2, baron: 1,
    tactic: null, tacticExecution: null, timeline: [], mvpId: ps[0]?.id ?? null, players: ps,
  };
}

/** 落盤 profile 裡的 matchmaking 所在物件（容許外層信封）。 */
function profileBody(obj) {
  if (obj?.matchmaking) return obj;
  for (const k of ["data", "state", "profile", "payload"]) if (obj?.[k]?.matchmaking) return obj[k];
  return null;
}

const ledgerCounts = (s) => ({
  tx: Object.keys(s.processedMatchTransactions ?? {}).length,
  settle: Object.keys(s.matchmaking?.settlements ?? {}).length,
  formLog: (s.economy?.formLog ?? []).length,
  finance: (s.finance?.transactions ?? []).length,
  funds: s.finance?.funds ?? null,
  outcomes: (s.competitionByMode?.moba?.outcomes ?? s.competition?.outcomes ?? []).length,
});
const fixtureOf = (s, id) => (s.competitionByMode?.moba?.fixtures ?? s.competition?.fixtures ?? []).find((f) => f.id === id) ?? null;

// ════════════════════════════════════════════════════════════════════════
//  子行程：一個情境（從磁碟冷啟動）
// ════════════════════════════════════════════════════════════════════════
if (arg("case")) {
  process.chdir(ROOT);
  const job = JSON.parse(fs.readFileSync(arg("job"), "utf8"));
  const map = installStorage(job.storage);
  const out = { checks: [], data: {} };
  const ck = (label, ok, detail = "") => out.checks.push({ label: `[${arg("case")}] ${label}`, ok: !!ok, detail: String(detail) });
  try {
    const { useProfileStore } = await import("../src/platform/profileStore.js");
    const G = await import("../src/battle/moba/resumeRulesetGuard.js");
    const T = await import("../src/platform/progress/rulesetTag.js");
    const { FEATURE_FLAGS } = await import("../src/featureFlags.js");
    const { outcomeFromBattleResult } = await import("../src/platform/progress/settleMatchBoundary.js");
    const { mobaResultToTransaction } = await import("../src/platform/progress/adapters/mobaProgressAdapter.js");
    const st = () => useProfileStore.getState();
    const view = st().activeMatchView();
    ck("冷啟動後有一場可恢復的 MOBA 比賽", view?.restoreable === true && view.mode === "moba", JSON.stringify({ kind: view?.kind, mode: view?.mode }));
    const persisted = view?.config?.ruleset ?? null;
    const verdict = G.resumeRulesetVerdict({ persisted, flags: FEATURE_FLAGS, allowTool: false });
    out.data.verdict = verdict;
    const before = ledgerCounts(st());
    const fixtureId = job.fixtureId;
    const fixBefore = fixtureOf(st(), fixtureId)?.status ?? null;
    const matchId = view?.matchId;
    const tx = () => mobaResultToTransaction(battleResult(st().players), { players: st().players, lineup: st().lineup, streak: 0, fansNow: st().meta?.fans ?? 0, origin: st().matchmaking?.session?.origin ?? null });
    const outcome = () => outcomeFromBattleResult(battleResult(st().players), matchId);

    if (arg("case") === "fault" || arg("case") === "simver") {
      ck("落盤規則集無法沿用 ⇒ 判定不恢復", verdict.ok === false && verdict.applicable === true, JSON.stringify(verdict.code));
      ck("代碼是守門代碼之一（未登記 ⇒ persisted_ruleset_unusable）", Object.values(G.RESUME_RULESET_CODES).includes(verdict.code) && (arg("case") !== "fault" || verdict.code === G.RESUME_RULESET_CODES.unusable), verdict.code);
      ck("提示文字看得到：寫明不恢復、作廢、不計勝負、不自動棄權、可重新出賽",
        typeof verdict.message === "string" && ["不恢復", "作廢", "不計勝負", "不會自動棄權", "重新出賽"].every((w) => verdict.message.includes(w)), verdict.message);
      const voided = G.voidUnresumableMatch(st(), verdict);
      ck("作廢走既有 abandonMatchSession 且成功", voided.ok === true && voided.message === verdict.message, JSON.stringify(voided.errors));
      const s = st().matchmaking?.session;
      ck("場次收成終局 abandoned，原因是規則版本無法沿用", s?.state === "abandoned" && s?.reason === G.RESUME_RULESET_VOID_REASON, `${s?.state} / ${s?.reason}`);
      ck("首頁不再提供恢復（activeMatchView 不可恢復）", !st().activeMatchView()?.restoreable);
      const disk = profileBody(JSON.parse(map.get(PROFILE_KEY) ?? "null"));
      ck("作廢已寫進磁碟（公開動作自己存檔）", disk?.matchmaking?.session?.state === "abandoned");
      ck("resumeMatchSession 也拒絕恢復", st().resumeMatchSession().ok === false);
      //  之後才送到的賽果（例如另一個分頁）：走 useBattleFeed 唯一的提交邊界 ⇒ given_up，不入帳
      const { commitMobaMatch } = await import("../src/platform/progress/commitMatch.js");
      const late = commitMobaMatch({ result: battleResult(st().players), transaction: tx(), matchId });
      ck("作廢後送來的結果經 commitMobaMatch 不入帳（given_up）", late.ok === false && late.stage === "given_up", late.stage);
      const after = ledgerCounts(st());
      ck("帳本沒有任何新增：冪等收據／結算／formLog／財務流水／資金／賽程賽果", JSON.stringify(after) === JSON.stringify(before), `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
      const fixAfter = fixtureOf(st(), fixtureId)?.status ?? null;
      ck("fixture 狀態不變（仍是已出賽、未完成；沒有被棄權或完成）", fixBefore === "launched" && fixAfter === fixBefore, `${fixBefore} → ${fixAfter}`);
      const re = st().startFixtureMatch(fixtureId);
      ck("同一場賽程可以重新出賽", re.ok === true, JSON.stringify(re.errors ?? re.reason ?? null));
      ck("重新出賽沒有完成或棄權該場", !["completed", "forfeited", "forfeit"].includes(fixtureOf(st(), fixtureId)?.status));
    }

    if (arg("case") === "normal" || arg("case") === "legacy") {
      ck(arg("case") === "normal" ? "正常落盤 career.v20 ⇒ 判定可以恢復（source persisted）" : "沒有落盤規則集（舊存檔）⇒ 守門不適用，照舊恢復",
        verdict.ok === true && verdict.applicable === (arg("case") === "normal"), JSON.stringify(verdict));
      const resumed = st().resumeMatchSession();
      ck("resumeMatchSession 成功、同一場", resumed.ok === true && st().activeMatchView()?.matchId === matchId);
      ck("恢復沒有改動落盤規則集", JSON.stringify(st().matchmaking?.session?.activeMatch?.config?.ruleset ?? null) === JSON.stringify(persisted));
      const r = st().reportMatchResult(outcome(), tx());
      ck("正式結算成功", r.ok === true && r.receipt?.ok === true, JSON.stringify(r.errors ?? []));
      const settle = st().matchmaking?.settlements?.[r.receipt?.settlementId];
      const disk = profileBody(JSON.parse(map.get(PROFILE_KEY) ?? "null"));
      const diskSettle = disk?.matchmaking?.settlements?.[r.receipt?.settlementId];
      if (arg("case") === "normal") {
        ck("結算收據 rs＝本場落盤的 rulesetId（career.v20）", settle?.rs === "career.v20" && r.receipt?.rs === "career.v20", settle?.rs);
        ck("磁碟上的結算收據也有 rs", diskSettle?.rs === "career.v20", diskSettle?.rs);
        ck("顯示文字＝rs 原值", T.rulesetRecordLabel(settle) === "career.v20");
      } else {
        ck("沒有落盤規則集 ⇒ 結算收據不寫 rs（不推定）", !!settle && !("rs" in settle) && !("rs" in (diskSettle ?? {})), JSON.stringify(Object.keys(settle ?? {})));
        ck("舊紀錄顯示「舊版紀錄（未標記規則版本）」", T.rulesetRecordLabel(settle) === T.LEGACY_RULESET_LABEL && T.LEGACY_RULESET_LABEL === "舊版紀錄（未標記規則版本）");
      }
      ck("賽程照常完成", fixtureOf(st(), fixtureId)?.status === "completed");
      out.data.settlementKey = r.receipt?.settlementId ?? null;
      out.data.settlement = settle ?? null;
      out.data.receiptKey = Object.keys(st().processedMatchTransactions ?? {}).at(-1) ?? null;
      out.data.receipt = out.data.receiptKey ? st().processedMatchTransactions[out.data.receiptKey] : null;
    }
  } catch (e) {
    ck("情境沒有丟例外", false, e?.stack ?? e);
  }
  fs.writeFileSync(arg("out"), JSON.stringify(out));
  process.exit(0);
}

// ════════════════════════════════════════════════════════════════════════
//  主行程
// ════════════════════════════════════════════════════════════════════════
process.chdir(ROOT);
const checks = [];
const ck = (label, ok, detail = "") => checks.push({ label, ok: !!ok, detail: String(detail) });
const map = installStorage();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "s2ar-guard-"));

const { useProfileStore } = await import("../src/platform/profileStore.js");
const { activeCompetitionOf, fixturesOfCompetition } = await import("../src/platform/competition/seasonState.js");
const { rulesetById } = await import("../src/platform/contracts/matchRuleset.js");
const { FEATURE_FLAGS } = await import("../src/featureFlags.js");
const G = await import("../src/battle/moba/resumeRulesetGuard.js");
const T = await import("../src/platform/progress/rulesetTag.js");
const SLIM = await import("../src/platform/persistence/saveSlim.js");
const SV = await import("../src/platform/contracts/simulationVersion.js");
const st = () => useProfileStore.getState();
const clone = (x) => JSON.parse(JSON.stringify(x));
const V20 = clone(rulesetById("career.v20"));

// ── §1 守門判定（純函式）────────────────────────────────────────────────
{
  const v = (persisted, extra = {}) => G.resumeRulesetVerdict({ persisted, flags: FEATURE_FLAGS, ...extra });
  ck("V1 沒有落盤規則集（E7／E6）⇒ 不適用、照舊", v(null).ok && !v(null).applicable && v(undefined).ok);
  ck("V2 落盤 career.v20 ⇒ 可以沿用", v(V20).ok && v(V20).applicable && v(V20).code === null);
  ck("V3 E1：rulesetId 未登記 ⇒ 不恢復（persisted_ruleset_unusable）", !v({ ...V20, rulesetId: "career.v999" }).ok && v({ ...V20, rulesetId: "career.v999" }).code === G.RESUME_RULESET_CODES.unusable);
  ck("V4 E2：登記物件被改（多一個層鍵）⇒ 不恢復", !v({ ...V20, layers: { ...V20.layers, s2arForged: true } }).ok);
  ck("V5 simVersion 與登記不一致 ⇒ 不恢復", !v({ ...V20, simVersion: "moba-sim.v99" }).ok);
  ck("V6 執行期 simVersion 再檢查：解析器即使回 persisted，simVersion 不符仍擋（persisted_sim_version_mismatch）",
    (() => { const p = { ...V20, simVersion: "moba-sim.v99" }; const r = G.resumeRulesetVerdict({ persisted: p, flags: FEATURE_FLAGS, resolved: { ruleset: p, source: "persisted" } }); return !r.ok && r.code === G.RESUME_RULESET_CODES.simVersion; })());
  const tool = clone(rulesetById("balanceTool.v20"));
  ck("V7 正式 build 落盤 tool 規則集 ⇒ 不恢復；DEV（allowTool）⇒ 可沿用（與 useLocalServer 同一個 allowTool）", !v(tool).ok && v(tool, { allowTool: true }).ok);
  ck("V8 非物件的落盤值（壞資料）⇒ 不恢復，不丟例外", [42, "career.v20", { rulesetId: "career.v20" }].every((x) => v(x).ok === false));
  ck("V9 rulesetTagOf：只讀落盤值，沒有就 null", T.rulesetTagOf({ activeMatch: { config: { ruleset: V20 } } }) === "career.v20" && T.rulesetTagOf(null) === null && T.rulesetTagOf({ activeMatch: { config: {} } }) === null);
}

// ── §2 準備：一場已出賽、戰鬥中暫停的賽程比賽 ─────────────────────────────
const competitionFixtureToday = () => {
  const competition = st().competition;
  const active = activeCompetitionOf(competition);
  const ids = new Set(fixturesOfCompetition(competition, active?.id ?? null).map((f) => f.id));
  return (st().competitionView().todayPending ?? []).find((f) => ids.has(f.id)) ?? null;
};
st().startNewGame("standard");
st().ensureCompetitionSeason();
st().advanceDay(30);
const fixture = competitionFixtureToday();
let launched = false;
if (fixture && st().startFixtureMatch(fixture.id, 1000).ok) {
  let now = 2000;
  for (let i = 0; i < 8; i += 1) { st().pollMatchRoom(now); if (st().matchmakingView(now).state === "ready_check") break; now += 1000; }
  st().confirmMatchReady(now + 1000);
  for (let i = 0; i < 12; i += 1) { now += 1500; st().pollMatchRoom(now); if (st().matchRoomView(now).state === "confirmed") break; }
  launched = st().createMatchSession(now).ok && st().launchMatchSession(now + 1).ok;
}
ck("P1 賽程比賽已出賽（launched）", launched && fixture, fixture?.id ?? "none");
const ctx = st().setActiveMatchContext({ phase: "battle", config: { ruleset: V20, matchSetupHash: "s2ar-gate" } });
const paused = st().pauseActiveMatch({ mode: "moba", snapshot: { schema: "MobaSnapshot.v1", frame: 12 }, simulationTimeSec: 74, phase: "battle", now: 5000 });
ck("P2 落盤 career.v20 並暫停在戰鬥中", ctx.ok && paused.ok && st().matchmaking?.session?.activeMatch?.config?.ruleset?.rulesetId === "career.v20");
const baseStorage = Object.fromEntries(map);
const baseBody = profileBody(JSON.parse(baseStorage[PROFILE_KEY] ?? "null"));
ck("P3 磁碟 profile 讀得到 activeMatch.config.ruleset", baseBody?.matchmaking?.session?.activeMatch?.config?.ruleset?.rulesetId === "career.v20");

const withRuleset = (mutate) => {
  const raw = JSON.parse(baseStorage[PROFILE_KEY]);
  const body = profileBody(raw);
  const cfg = body.matchmaking.session.activeMatch.config;
  mutate(cfg);
  return { ...baseStorage, [PROFILE_KEY]: JSON.stringify(raw) };
};
const runCase = (name, storage) => {
  const job = path.join(tmp, `${name}-job.json`), out = path.join(tmp, `${name}-out.json`);
  fs.writeFileSync(job, JSON.stringify({ storage, fixtureId: fixture?.id ?? null }));
  const r = spawnSync(process.execPath, [SELF, `--case=${name}`, `--job=${job}`, `--out=${out}`], { cwd: ROOT, encoding: "utf8", timeout: 240000, maxBuffer: 1 << 24, windowsHide: true });
  if (r.status !== 0 || !fs.existsSync(out)) { ck(`[${name}] 子行程正常結束`, false, `exit=${r.status} ${String(r.stderr).slice(-400)}`); return null; }
  const res = JSON.parse(fs.readFileSync(out, "utf8"));
  for (const c of res.checks) checks.push(c);
  return res.data;
};

let normal = null, legacy = null;
if (launched && baseBody) {
  // ── §3 故障注入 ────────────────────────────────────────────────────────
  runCase("fault", withRuleset((cfg) => { cfg.ruleset.rulesetId = "career.v999"; }));
  runCase("simver", withRuleset((cfg) => { cfg.ruleset.simVersion = "moba-sim.v99"; }));
  // ── §4 正常恢復 ────────────────────────────────────────────────────────
  normal = runCase("normal", baseStorage);
  // ── §5 舊存檔（沒有 ruleset 欄位）────────────────────────────────────────
  legacy = runCase("legacy", withRuleset((cfg) => { delete cfg.ruleset; }));
}

// ── §6 摘要化：rs 保留、每筆 ≤ 220 字元 ─────────────────────────────────
if (normal?.settlement && legacy?.settlement) {
  const s = normal.settlement, sk = normal.settlementKey;
  const c = SLIM.compactLedgerEntry(s);
  ck("S1 摘要化後 rs 仍在（LEDGER_KEEP 含 rs）", c.rs === "career.v20" && c.archived === "summary", JSON.stringify(c));
  const cl = SLIM.compactLedgerEntry(legacy.settlement);
  ck("S2 舊紀錄（沒有 rs）摘要化不出錯、不長出 rs、顯示舊版紀錄", !("rs" in cl) && cl.archived === "summary" && T.rulesetRecordLabel(cl) === T.LEGACY_RULESET_LABEL);
  //  帳本較舊的那段會被摘要：做 25 筆（鍵長度與正式格式相同），前 5 筆摘要化
  const ledger = {};
  for (let i = 0; i < 25; i += 1) ledger[`settle:${(0x10000000 + i).toString(16)}`] = i % 2 ? clone(s) : clone(legacy.settlement);
  const slim = SLIM.slimLedger(ledger);
  const old = Object.keys(slim).slice(0, -20);
  const sizes = old.map((k) => k.length + JSON.stringify(slim[k]).length);
  ck("S3 slimLedger：較舊的摘要化，帶 rs 的保留 rs，鍵一個不少", old.length === 5 && Object.keys(slim).length === 25 && old.every((k) => slim[k].archived === "summary" && (ledger[k].rs ? slim[k].rs === "career.v20" : !("rs" in slim[k]))));
  //  ⚠ 門檻沿用 check_bp9_slim_p0b 的兩條既有規則：冪等收據摘要 ≤ 220（:330）、結算摘要 ≤ 300（:334）。
  //    結算摘要在加 rs 之前就已超過 220（trace 帶三個識別碼），所以契約 §2.5 的「≤ 220」只對得上冪等收據；
  //    這裡兩個數字都印出來，由主對話／Owner 決定是否要改契約文字或縮 trace。
  const noRs = sk.length + JSON.stringify(SLIM.compactLedgerEntry({ ...s, rs: undefined })).length;
  ck("S4 結算摘要（含鍵、帶 rs）≤ 300 字元（check_bp9_slim_p0b:334 的既有門檻）", Math.max(...sizes) <= 300 && sk.length + JSON.stringify(c).length <= 300, `max=${Math.max(...sizes)} real=${sk.length + JSON.stringify(c).length}（加 rs 之前 ${noRs}）`);
  const rk = normal.receiptKey, rc = normal.receipt ? SLIM.compactLedgerEntry(normal.receipt) : null;
  ck("S4b 冪等收據摘要（含鍵）≤ 220 字元（check_bp9_slim_p0b:330；不帶 rs，不受影響）", !!rc && rk.length + JSON.stringify(rc).length <= 220, rc ? rk.length + JSON.stringify(rc).length : "none");
  const extra = JSON.stringify(c).length - JSON.stringify(SLIM.compactLedgerEntry({ ...s, rs: undefined })).length;
  ck("S5 rs 每筆摘要只多十幾字元（每季 136 場 ≈ 增量遠小於 60,000 字元上限；正式每季量測由 check_bp9_slim_p0b 判定）", extra > 0 && extra <= 24 && extra * 136 < 60000, `+${extra} 字元／筆，136 場 ≈ +${extra * 136}`);
  ck("S6 冪等收據（processedMatchTransactions）不受影響：沒有 rs", normal.receipt && !("rs" in normal.receipt));
} else {
  ck("S0 有正常與舊存檔兩份結算收據可以量", false, "前面的情境沒有產出結算收據");
}

// ── §7 原始碼掃描（去註解後）與語意檔邊界 ───────────────────────────────
{
  const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
  const strip = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  const uls = strip(read("src/useLocalServer.js"));
  const at = (s, re) => { const m = re.exec(s); return m ? m.index : -1; };
  const iV = at(uls, /resumeRulesetVerdict\s*\(/), iP = at(uls, /const prepared = prepareLiveMatch\s*\(/), iC = at(uls, /setActiveMatchContext\s*\(/);
  ck("C1 useLocalServer.start：守門在 prepareLiveMatch 與 setActiveMatchContext 之前（換過的規則集不會被寫回存檔）", iV > 0 && iP > iV && iC > iV, `${iV}/${iP}/${iC}`);
  ck("C2 useLocalServer：被擋時不開打（setAssemblyError＋return ok:false），沒有 throw",
    /if\s*\(\s*!resumeVerdict\.ok\s*\)\s*\{[\s\S]*?setAssemblyError\([\s\S]*?return\s*\{\s*ok:\s*false/.test(uls) && !/\bthrow\b/.test(uls));
  const shell = strip(read("src/AppShell.jsx"));
  const body = shell.slice(at(shell, /const resumeActiveMatch\s*=/), at(shell, /const enterMobaAfterPrep\s*=/));
  const jV = at(body, /resumeRulesetVerdict\s*\(/), jX = at(body, /voidUnresumableMatch\s*\(/), jR = at(body, /setRestoring\(true\)/), jS = at(body, /resumeMatchSession\s*\(/);
  ck("C3 AppShell.resumeActiveMatch：先判定、不能沿用就作廢並 setRestoreError，再才進恢復流程", jV > 0 && jX > jV && jR > jX && jS > jX && /setRestoreError\(\s*voided\.message\s*\)/.test(body), `${jV}/${jX}/${jR}/${jS}`);
  const guard = strip(read("src/battle/moba/resumeRulesetGuard.js"));
  ck("C4 守門模組不棄權、不結算、不碰賽程：沒有 forfeitFixture／completeFixtureMatch／reportMatchResult／applyMatchProgress",
    !/forfeitFixture|completeFixtureMatch|reportMatchResult|applyMatchProgress|settleMatch/.test(guard) && /abandonMatchSession\(/.test(guard));
  ck("C5 守門模組不 import store／featureFlags／window（旗標由呼叫端傳入）", !/profileStore|featureFlags|\bwindow\b|localStorage/.test(guard));
  const touched = ["src/useLocalServer.js", "src/AppShell.jsx", "src/battle/moba/resumeRulesetGuard.js", "src/platform/progress/settleMatchResult.js", "src/platform/progress/rulesetTag.js", "src/platform/persistence/saveSlim.js"];
  const inList = touched.filter((f) => SV.SIMULATION_SEMANTICS_FILES.includes(f));
  ck("C6 本次改動的 src 檔都不在 SIMULATION_SEMANTICS_FILES", inList.length === 0, inList.join(",") || `${touched.length} 支皆不在清單`);
  ck("C7 結算收據的 rs 只取自 session（rulesetTagOf），settleMatchResult 沒有讀旗標",
    /const rs = rulesetTagOf\(session\)/.test(strip(read("src/platform/progress/settleMatchResult.js"))) && !/FEATURE_FLAGS|featureFlags/.test(read("src/platform/progress/settleMatchResult.js")));
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { console.warn(`temp cleanup skipped: ${e?.message ?? e}`); }
for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"} ${c.label}${c.detail ? ` :: ${c.detail}` : ""}`);
const pass = checks.filter((c) => c.ok).length;
console.log(`${NAME}：${pass}/${checks.length} ${pass === checks.length ? "PASS" : "FAIL"}`);
process.exit(pass === checks.length ? 0 : 1);
