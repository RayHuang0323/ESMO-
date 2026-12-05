#!/usr/bin/env node
// ============================================================================
//  tools/mfr/check_team_review.mjs — MFR line B: teamReview.v1 observer + report (contract 01_盤點與事前契約.md §4.2). Minutes (35 matches × 2).
//
//   B1 OBS_EQ  every match is run twice from scratch (same MatchSetup): plain, and with attachTeamReview(); the per-tick whole-engine
//              stateDigest stream, tick count, winner, final snapshot (teamReview key removed) and BattleResult (teamReview removed) are
//              identical. 35 matches: career.v20 ×20 (production), career.v29 ×10 (heroRevive candidate), career.v27 ×5 (v21–v27 chain).
//   B2         review gank starts == 「戰術執行」 top+mid+bot for both sides (gankStartsAgree) on every observed match
//   B3         the ledger closes: starts == contacts + junglerDied + timeouts + (a window still open at the end ? 1 : 0); byLane sums to starts
//   B4         BattleResult.teamReview ≤ 3 KB (JSON) on every match; it is not part of MatchResult (outcome / contentHash identical)
//   B5         idempotent: snapshot() at over twice ⇒ same teamReview; snapshotToBattleResult twice ⇒ same; settlement outcome identical with/without
//   B7         Replay: snapshotToFrame(final snapshot) identical with and without the observer (frames never carry the review)
//   B8         report: teamReviewOf() rows/notes; every note quotes only numbers present in its rows; no win-rate / "%" wording
//   B9         isolation: observer/report files not in SIMULATION_SEMANTICS_FILES; the engine does not import them; flag defaults false;
//              useLocalServer attaches only behind FEATURE_FLAGS.mobaTeamReviewV29 === true
//    node tools/mfr/check_team_review.mjs [--from=641001] [--n20=20] [--n29=10] [--n27=5] [--json=<out>]
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const FROM = Number(arg("from", "641001")), N20 = Number(arg("n20", "20")), N29 = Number(arg("n29", "10")), N27 = Number(arg("n27", "5"));
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + String(info).slice(0, 600) : ""}`); };
const J = (o) => JSON.stringify(o);
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const [M, { stateDigest }, { attachTeamReview }, R, { snapshotToBattleResult }, { snapshotToFrame }, { outcomeFromBattleResult }, SV, FF] = await Promise.all([
  imp("tools/mfr/mfr_measure.mjs"), imp("tools/c1/c1_state_digest.js"), imp("src/battle/moba/tactics/teamReviewObserver.js"),
  imp("src/battle/moba/tactics/teamReviewReport.js"), imp("src/battle/battleResult.js"), imp("src/platform/contracts/mobaReplay.js"),
  imp("src/platform/progress/settleMatchBoundary.js"), imp("src/platform/contracts/simulationVersion.js"), imp("src/featureFlags.js")]);

const HEROES = M.REVIVE_HEROES, SIDES = ["blue", "red"];
const specs = [];
for (let i = 0; i < N20; i++) specs.push({ plan: "rcareer", arm: "D", seed: FROM + 2 * i, cell: `${HEROES[i % 2]}:${SIDES[(i >> 1) % 2]}` });
for (let i = 0; i < N29; i++) specs.push({ plan: "rcareer", arm: "B", seed: FROM + 2 * (N20 + i), cell: `${HEROES[i % 2]}:${SIDES[(i >> 1) % 2]}` });
for (let i = 0; i < N27; i++) specs.push({ plan: "commit", arm: "A", seed: FROM + 2 * (N20 + N29 + i), cell: ["low", "mid", "high"][i % 3] });

const without = (o, k) => { if (!o || typeof o !== "object") return o; const { [k]: _drop, ...rest } = o; return rest; };
async function play(spec, observe) {
  const { e, setup } = await M.buildSpec(spec);
  if (observe) attachTeamReview(e);
  const h = createHash("sha256"); let n = 0;
  while (!e.over && n < M.CAP_SEC / M.DT) { e.tick(M.DT); n++; h.update(stateDigest(e) + "\n"); }
  const snap = e.snapshot(), snap2 = e.snapshot();
  return { e, setup, n, winner: e.winner ?? null, stream: h.digest("hex"), snap, snap2, over: !!e.over };
}

const agg = { eq: 0, agree: 0, closes: 0, size: [], idem: 0, frame: 0, outcome: 0, notesOk: 0, rows: 0, perRuleset: {} };
const bad = { eq: [], agree: [], closes: [], size: [], idem: [], frame: [], outcome: [], notes: [] };
for (const s of specs) {
  const a = await play(s, false), b = await play(s, true);
  const rs = a.setup?.ruleset?.rulesetId ?? "?";
  agg.perRuleset[rs] = (agg.perRuleset[rs] ?? 0) + 1;
  const brA = snapshotToBattleResult(a.snap, []), brB = snapshotToBattleResult(b.snap, []), brB2 = snapshotToBattleResult(b.snap2, []);
  // B1
  const eq = a.n === b.n && a.winner === b.winner && a.stream === b.stream && J(a.snap) === J(without(b.snap, "teamReview")) && J(brA) === J(without(brB, "teamReview"))
    && !("teamReview" in a.snap) && !("teamReview" in brA) && !!b.snap.teamReview;
  if (eq) agg.eq++; else bad.eq.push(`${s.plan}|${s.arm}|${s.seed}`);
  // B2
  const ag = SIDES.every((side) => R.gankStartsAgree(brB, side) === true);
  if (ag) agg.agree++; else bad.agree.push({ k: `${s.seed}`, rv: SIDES.map((x) => brB.teamReview?.[x]?.gankStarts), ex: SIDES.map((x) => brB.tacticExecution?.[x]) });
  // B3
  const S = b.e.__teamReview;
  const cl = SIDES.every((side) => { const L = brB.teamReview[side]; const open = S.active[side] ? 1 : 0;
    return L.gankStarts === L.gankContacts + L.gankJunglerDied + L.gankTimeouts + open && L.gankStarts === L.gankByLane.top + L.gankByLane.mid + L.gankByLane.bot && L.recent.length <= 16; });
  if (cl) agg.closes++; else bad.closes.push(`${s.seed}`);
  // B4
  const bytes = Buffer.byteLength(J(brB.teamReview), "utf8");
  agg.size.push(bytes); if (bytes > 3072) bad.size.push({ seed: s.seed, bytes });
  // B5
  const idem = J(b.snap.teamReview) === J(b.snap2.teamReview) && J(brB) === J(brB2);
  if (idem) agg.idem++; else bad.idem.push(`${s.seed}`);
  const oA = outcomeFromBattleResult(brA, `m-${s.seed}`), oB = outcomeFromBattleResult(brB, `m-${s.seed}`);
  if (J(oA) === J(oB)) agg.outcome++; else bad.outcome.push(`${s.seed}`);
  // B7
  if (J(snapshotToFrame(a.snap)) === J(snapshotToFrame(b.snap))) agg.frame++; else bad.frame.push(`${s.seed}`);
  // B8
  for (const side of SIDES) {
    const rv = R.teamReviewOf(brB.teamReview, side);
    agg.rows += rv?.rows?.length ?? 0;
    const nums = new Set(rv.rows.flatMap((r) => [String(r.value), ...(String(r.detail ?? "").match(/\d+/g) ?? [])]));
    const okN = rv.rows.length === 7 && rv.notes.length >= 1 && rv.notes.every((n) => (n.text.match(/\d+/g) ?? []).every((x) => nums.has(x)) && !/%|勝率|勝負/.test(n.text));
    if (okN) agg.notesOk++; else bad.notes.push({ seed: s.seed, side, notes: rv.notes.map((n) => n.text) });
  }
  process.stdout.write(`.${eq ? "" : "!"}`);
}
console.log("");
const N = specs.length;
ck(`B1 OBS_EQ：${N} 場逐 tick 全狀態 digest、tick 數、勝方、最終 snapshot 與 BattleResult（去掉 teamReview）完全相同；未掛觀測器時兩者都沒有 teamReview 鍵`,
  agg.eq === N && N === N20 + N29 + N27, J({ eq: agg.eq, of: N, perRuleset: agg.perRuleset, bad: bad.eq.slice(0, 5) }));
ck(`B2 回顧的 Gank 出發＝戰術執行 上＋中＋下（兩側、${N} 場）`, agg.agree === N, J(bad.agree.slice(0, 3)));
ck("B3 帳目閉合：出發＝接戰＋打野先陣亡＋逾時（＋結束時仍開著的窗）；分路加總＝出發；recent ≤ 16", agg.closes === N, J(bad.closes.slice(0, 5)));
const maxB = Math.max(...agg.size);
ck(`B4 teamReview ≤ 3 KB（最大 ${maxB} B、平均 ${Math.round(agg.size.reduce((x, y) => x + y, 0) / N)} B）；結算 outcome 有無 teamReview 逐欄相同`, bad.size.length === 0 && agg.outcome === N, J({ size: bad.size.slice(0, 3), outcome: bad.outcome.slice(0, 3) }));
ck("B5 冪等：結束後 snapshot() 兩次的 teamReview 相同、BattleResult 兩次相同", agg.idem === N, J(bad.idem.slice(0, 5)));
ck("B7 Replay：最終 snapshot 轉成的 frame 有無觀測器逐欄相同（frame 不帶回顧）", agg.frame === N, J(bad.frame.slice(0, 5)));
ck(`B8 回顧報告：每側 7 列＋至少 1 則說明；說明只引用列裡的數字、沒有勝率／%／勝負字樣（${N * 2} 側）`, agg.notesOk === N * 2, J(bad.notes.slice(0, 2)));
// B9
{
  const strip = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const files = ["src/battle/moba/tactics/teamReviewObserver.js", "src/battle/moba/tactics/teamReviewReport.js"];
  const notSem = files.every((f) => !SV.SIMULATION_SEMANTICS_FILES.includes(f));
  const engineImports = /teamReview/.test(strip("src/LogicEngine.js"));
  const uls = strip("src/useLocalServer.js");
  const gated = /if \(FEATURE_FLAGS\.mobaTeamReviewV29 === true\) attachTeamReview\(eng\);/.test(uls) && (uls.match(/attachTeamReview\(/g) ?? []).length === 1;
  ck("B9 隔離：兩支檔案不是語意檔、引擎不 import；旗標 mobaTeamReviewV29 預設 false；正式路徑只在旗標為 true 時掛上（唯一呼叫點）",
    notSem && !engineImports && FF.FEATURE_FLAGS.mobaTeamReviewV29 === false && gated, J({ notSem, engineImports, gated }));
}
const pass = results.filter(Boolean).length;
const summary = { tool: "check_team_review", pass, of: results.length, matches: N, perRuleset: agg.perRuleset, maxBytes: maxB, ok: pass === results.length };
if (arg("json")) fs.writeFileSync(arg("json"), JSON.stringify({ ...summary, sizes: agg.size, bad }, null, 1));
console.log(`check_team_review：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
