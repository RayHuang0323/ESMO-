#!/usr/bin/env node
// ============================================================================
//  tools/prr/check_team_review_release.mjs — Phase 1 release check of line B (teamReview.v1) on the release tree (main 95dc8e64 + B/D).
//  Minutes. Adapted from tools/mfr/check_team_review.mjs (MFR a23d00ce): same B1–B8 assertions, but the matches are built only from rulesets
//  that exist in this tree (career.v20 = production, career.v27 = the unreleased v21–v27 chain); v29 is not in the release.
//  New for the release (Owner 2026-12-06 Phase 1 item 4 / CS & observer performance):
//   B10 resume: production resume = a NEW engine from the same setup, the observer attached before tick 1, deterministic catch-up to the
//       saved time, then live ticks (useLocalServer.start). The review after a resume at a random time equals the uninterrupted review
//       (nothing missed, nothing counted twice); attaching twice is a no-op.
//   B11 quick finish: the fastForward() pattern (40-tick chunks, snapshot() every 4 ticks and at every chunk end, plus a forced persist
//       snapshot) gives the same digest stream and the same review as plain ticking.
//   B12 performance: paired timing without per-tick digest; median overhead of the observer ≤ 10 % of match simulation time
//       (pre-registered here, before the first run) and the absolute cost per tick is reported.
//   B9 isolation follows the release contract: the flag is ON in this tree (Owner approval), the attach is still the single gated call.
//    node tools/prr/check_team_review_release.mjs [--from=652001] [--n20=20] [--n27=5] [--nperf=6] [--json=<out>]
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const FROM = Number(arg("from", "652001")), N20 = Number(arg("n20", "20")), N27 = Number(arg("n27", "5")), NPERF = Number(arg("nperf", "6"));
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + String(info).slice(0, 600) : ""}`); };
const J = (o) => JSON.stringify(o);
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const DT = 0.5, CAP_SEC = 3000, OVERHEAD_MAX = 0.10;

const [V, { stateDigest }, { attachTeamReview }, R, { snapshotToBattleResult }, { snapshotToFrame }, { outcomeFromBattleResult }, SV, FF] = await Promise.all([
  imp("tools/v26r/v26r_golden.mjs"), imp("tools/c1/c1_state_digest.js"), imp("src/battle/moba/tactics/teamReviewObserver.js"),
  imp("src/battle/moba/tactics/teamReviewReport.js"), imp("src/battle/battleResult.js"), imp("src/platform/contracts/mobaReplay.js"),
  imp("src/platform/progress/settleMatchBoundary.js"), imp("src/platform/contracts/simulationVersion.js"), imp("src/featureFlags.js")]);
const h = await V.loadHarness("parity");

//  Same construction as tools/mfr/mfr_measure.mjs careerEngine (MFR a23d00ce), without the revive roster fix.
const TEMPLATES = Object.freeze(["std", "classic.m7", "classic.m8", "classic.m4"]);
function careerEngine(rulesetId, seed) {
  const C0 = h.C;
  const flags = h.L.FLAG_SETS(C0.G)[rulesetId];
  const ruleset = C0.resolveLiveRuleset({ flags, dev: null, allowTool: false }).ruleset;
  if (ruleset?.rulesetId !== rulesetId) throw new Error(`flags resolved ${ruleset?.rulesetId}, wanted ${rulesetId}`);
  const team = C0.AI_TEAMS[seed % C0.AI_TEAMS.length];
  const players = C0.G.inputs.players.map((pl) => ({ ...pl, stats: Object.fromEntries(Object.keys(pl.stats).map((k) => [k, 60])) }));
  const tpl = TEMPLATES[((seed - 1) / 2) % TEMPLATES.length];
  const roster = C0.Runner.mirroredRoster(seed, C0.M);
  const opts = { seed, roster: C0.appRoster(roster), buildStrategy: "standard", opponentId: team.id, sessionId: `prr-${seed}`, mode: "moba", tacticPlanBinding: h.binding(tpl) };
  const out = h.U.prepareLiveMatch({ opts, seed, seedSource: "session", ruleset, flags, profile: { players, lineup: C0.G.inputs.lineup }, heroProgress: { loadout: C0.G.inputs.defaultLoadout }, opponentTeam: C0.aiTeamById(team.id) });
  if (!out.ok) throw new Error(`prepareLiveMatch ${out.stage}: ${J(out.errors).slice(0, 300)}`);
  return { e: out.engine, setup: out.setup };
}

const specs = [];
for (let i = 0; i < N20; i++) specs.push({ rs: "career.v20", seed: FROM + 2 * i });
for (let i = 0; i < N27; i++) specs.push({ rs: "career.v27", seed: FROM + 2 * (N20 + i) });

const without = (o, k) => { if (!o || typeof o !== "object") return o; const { [k]: _drop, ...rest } = o; return rest; };
/** mode: "plain" | "observe" | "ff" (fastForward pattern, observed) | { resumeAt } (observed, resumed at that sim time) */
function play(spec, mode) {
  let { e } = careerEngine(spec.rs, spec.seed);
  const observe = mode !== "plain";
  if (observe) attachTeamReview(e);
  const hs = createHash("sha256"); let n = 0;
  if (mode && typeof mode === "object") {
    //  first life: ticks up to resumeAt, then the page "reloads" — the engine and its observer are thrown away.
    while (!e.over && e.t < mode.resumeAt) e.tick(DT);
    const pre = e.__teamReview ? J(e.__teamReview.ledger ?? null) : null;
    ({ e } = careerEngine(spec.rs, spec.seed));
    attachTeamReview(e); attachTeamReview(e);   // second attach must be a no-op
    while (!e.over && e.t < mode.resumeAt && n < 12000) { e.tick(DT); n++; hs.update(stateDigest(e) + "\n"); }   // catch-up
    void pre;
  }
  if (mode === "ff") {
    while (!e.over && n < CAP_SEC / DT) {
      let since = 0;
      for (let i = 0; i < 40 && !e.over; i++) { e.tick(DT); n++; hs.update(stateDigest(e) + "\n"); since += DT; if (since >= 2 && !e.over) { e.snapshot(); since = 0; } }
      e.snapshot(); e.snapshot();
    }
  } else {
    while (!e.over && n < CAP_SEC / DT) { e.tick(DT); n++; hs.update(stateDigest(e) + "\n"); }
  }
  const snap = e.snapshot(), snap2 = e.snapshot();
  return { e, n, winner: e.winner ?? null, stream: hs.digest("hex"), snap, snap2 };
}

const SIDES = ["blue", "red"];
const agg = { eq: 0, agree: 0, closes: 0, size: [], idem: 0, frame: 0, outcome: 0, notesOk: 0, resume: 0, ff: 0, perRuleset: {}, resumeAt: [] };
const bad = { eq: [], agree: [], closes: [], size: [], idem: [], frame: [], outcome: [], notes: [], resume: [], ff: [] };
for (const s of specs) {
  const a = play(s, "plain"), b = play(s, "observe");
  agg.perRuleset[s.rs] = (agg.perRuleset[s.rs] ?? 0) + 1;
  const brA = snapshotToBattleResult(a.snap, []), brB = snapshotToBattleResult(b.snap, []), brB2 = snapshotToBattleResult(b.snap2, []);
  const eq = a.n === b.n && a.winner === b.winner && a.stream === b.stream && J(a.snap) === J(without(b.snap, "teamReview")) && J(brA) === J(without(brB, "teamReview"))
    && !("teamReview" in a.snap) && !("teamReview" in brA) && !!b.snap.teamReview;
  if (eq) agg.eq++; else bad.eq.push(`${s.rs}|${s.seed}`);
  if (SIDES.every((side) => R.gankStartsAgree(brB, side) === true)) agg.agree++; else bad.agree.push({ k: s.seed, rv: SIDES.map((x) => brB.teamReview?.[x]?.gankStarts), ex: SIDES.map((x) => brB.tacticExecution?.[x]) });
  const S = b.e.__teamReview;
  const cl = SIDES.every((side) => { const L = brB.teamReview[side]; const open = S.active[side] ? 1 : 0;
    return L.gankStarts === L.gankContacts + L.gankJunglerDied + L.gankTimeouts + open && L.gankStarts === L.gankByLane.top + L.gankByLane.mid + L.gankByLane.bot && L.recent.length <= 16; });
  if (cl) agg.closes++; else bad.closes.push(s.seed);
  const bytes = Buffer.byteLength(J(brB.teamReview), "utf8"); agg.size.push(bytes); if (bytes > 3072) bad.size.push({ seed: s.seed, bytes });
  if (J(b.snap.teamReview) === J(b.snap2.teamReview) && J(brB) === J(brB2)) agg.idem++; else bad.idem.push(s.seed);
  if (J(outcomeFromBattleResult(brA, `m-${s.seed}`)) === J(outcomeFromBattleResult(brB, `m-${s.seed}`))) agg.outcome++; else bad.outcome.push(s.seed);
  if (J(snapshotToFrame(a.snap)) === J(snapshotToFrame(b.snap))) agg.frame++; else bad.frame.push(s.seed);
  for (const side of SIDES) {
    const rv = R.teamReviewOf(brB.teamReview, side);
    const nums = new Set(rv.rows.flatMap((r) => [String(r.value), ...(String(r.detail ?? "").match(/\d+/g) ?? [])]));
    const okN = rv.rows.length === 7 && rv.notes.length >= 1 && rv.notes.every((n) => (n.text.match(/\d+/g) ?? []).every((x) => nums.has(x)) && !/%|勝率|勝負/.test(n.text));
    if (okN) agg.notesOk++; else bad.notes.push({ seed: s.seed, side, notes: rv.notes.map((n) => n.text) });
  }
  // B10: resume at a deterministic pseudo-random time inside the match (seed-derived, 10 %–90 % of the match length)
  const resumeAt = Math.round(((s.seed * 2654435761) % 1000) / 1000 * 0.8 * b.e.t + 0.1 * b.e.t);
  agg.resumeAt.push(resumeAt);
  const r = play(s, { resumeAt });
  if (r.stream === b.stream && r.n === b.n && J(r.snap.teamReview) === J(b.snap.teamReview)) agg.resume++; else bad.resume.push({ seed: s.seed, resumeAt });
  // B11
  const f = play(s, "ff");
  if (f.stream === b.stream && f.n === b.n && J(f.snap.teamReview) === J(b.snap.teamReview)) agg.ff++; else bad.ff.push(s.seed);
  process.stdout.write(`.${eq ? "" : "!"}`);
}
console.log("");
const N = specs.length;
ck(`B1 OBS_EQ：${N} 場逐 tick 全狀態 digest、tick 數、勝方、最終 snapshot 與 BattleResult（去掉 teamReview）完全相同；未掛觀測器時沒有 teamReview 鍵`,
  agg.eq === N && N === N20 + N27, J({ eq: agg.eq, of: N, perRuleset: agg.perRuleset, bad: bad.eq.slice(0, 5) }));
ck(`B2 回顧的 Gank 出發＝戰術執行 上＋中＋下（兩側、${N} 場）`, agg.agree === N, J(bad.agree.slice(0, 3)));
ck("B3 帳目閉合：出發＝接戰＋打野先陣亡＋逾時（＋結束時仍開著的窗）；分路加總＝出發；recent ≤ 16", agg.closes === N, J(bad.closes.slice(0, 5)));
const maxB = Math.max(...agg.size), avgB = Math.round(agg.size.reduce((x, y) => x + y, 0) / N);
ck(`B4 teamReview ≤ 3 KB（最大 ${maxB} B、平均 ${avgB} B）；結算 outcome 有無 teamReview 逐欄相同`, bad.size.length === 0 && agg.outcome === N, J({ size: bad.size.slice(0, 3), outcome: bad.outcome.slice(0, 3) }));
ck("B5 冪等：結束後 snapshot() 兩次的 teamReview 相同、BattleResult 兩次相同", agg.idem === N, J(bad.idem.slice(0, 5)));
ck("B7 Replay：最終 snapshot 轉成的 frame 有無觀測器逐欄相同（frame 不帶回顧）", agg.frame === N, J(bad.frame.slice(0, 5)));
ck(`B8 回顧報告：每側 7 列＋至少 1 則說明；說明只引用列裡的數字、沒有勝率／%／勝負字樣（${N * 2} 側）`, agg.notesOk === N * 2, J(bad.notes.slice(0, 2)));
ck(`B10 恢復：在比賽中途（${Math.min(...agg.resumeAt)}～${Math.max(...agg.resumeAt)} 秒）重新整理、用新引擎追趕後繼續，回顧與 digest 串流和不中斷的比賽完全相同（不漏算、不重算；重複 attach 無作用）`,
  agg.resume === N, J(bad.resume.slice(0, 3)));
ck("B11 快速完成：fastForward 的分塊＋頻繁 snapshot() 下，digest 串流與回顧和一般播放完全相同", agg.ff === N, J(bad.ff.slice(0, 3)));

// B12 performance (no digest; alternate order to cancel warm-up drift)
const perf = [];
for (let i = 0; i < NPERF; i++) {
  const s = specs[i % N20];
  const run = (obs) => { const { e } = careerEngine(s.rs, s.seed); if (obs) attachTeamReview(e); let n = 0; const t0 = process.hrtime.bigint(); while (!e.over && n < CAP_SEC / DT) { e.tick(DT); n++; } return { ms: Number(process.hrtime.bigint() - t0) / 1e6, n }; };
  const [p, o] = i % 2 ? [run(false), run(true)] : (() => { const oo = run(true); return [run(false), oo]; })();
  perf.push({ seed: s.seed, plainMs: +p.ms.toFixed(1), obsMs: +o.ms.toFixed(1), ticks: p.n, ratio: +(o.ms / p.ms - 1).toFixed(4), usPerTick: +(((o.ms - p.ms) * 1000) / p.n).toFixed(2) });
}
const sorted = perf.map((x) => x.ratio).sort((a, b) => a - b);
const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
ck(`B12 效能：觀測器額外成本中位數 ${(median * 100).toFixed(2)}%（門檻 ≤ ${OVERHEAD_MAX * 100}%，事前登記；${NPERF} 組成對量測）`, median <= OVERHEAD_MAX, J(perf));

{
  const strip = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const files = ["src/battle/moba/tactics/teamReviewObserver.js", "src/battle/moba/tactics/teamReviewReport.js"];
  const notSem = files.every((f) => !SV.SIMULATION_SEMANTICS_FILES.includes(f));
  const engineImports = /teamReview/.test(strip("src/LogicEngine.js"));
  const uls = strip("src/useLocalServer.js");
  const gated = /if \(FEATURE_FLAGS\.mobaTeamReviewV29 === true\) attachTeamReview\(eng\);/.test(uls) && (uls.match(/attachTeamReview\(/g) ?? []).length === 1;
  ck("B9 隔離（發布契約）：兩支檔案不是語意檔、引擎不 import；旗標 mobaTeamReviewV29 依 Owner 核准為 true；正式路徑只在旗標為 true 時掛上（唯一呼叫點）",
    notSem && !engineImports && FF.FEATURE_FLAGS.mobaTeamReviewV29 === true && gated, J({ notSem, engineImports, gated }));
}
const pass = results.filter(Boolean).length;
const summary = { tool: "check_team_review_release", pass, of: results.length, matches: N, perRuleset: agg.perRuleset, maxBytes: maxB, avgBytes: avgB, overheadMedian: median, perf, ok: pass === results.length };
if (arg("json")) fs.writeFileSync(arg("json"), JSON.stringify({ ...summary, sizes: agg.size, resumeAt: agg.resumeAt, bad }, null, 1));
console.log(`check_team_review_release：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
