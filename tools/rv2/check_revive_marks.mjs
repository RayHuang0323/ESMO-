#!/usr/bin/env node
// ============================================================================
//  tools/rv2/check_revive_marks.mjs — TD-88 復活事件提示（Hero Revive v2 Final Release，2026-12-06）。秒～分鐘級，Node only。
//
//  Real career.v30 matches (tools/mfr/mfr_measure.mjs plan rcareer2, arm B: the revive hero in one side's seat 5) are assembled with the
//  production deps and run tick by tick exactly like the live loop (tick 0.5 → snapshot → captureReplayFrame). The revive probe
//  (tools/rv2/rv2_revive_probe.js) is the ground truth for every revive cast. Then:
//    M1 unit: reviveEventsFromFx recognises only fx whose skill rule mechanic is "revive-target" (other ult / ally-target fx ignored)
//    M2 live HUD: replaying the ObserverPanel logic (liveReviveEvents + seen map + activeReviveMarks) over every per-tick snapshot,
//       every probe event is shown from its cast tick for the whole window, exactly once (unique key), and nothing that is not a probe
//       event is ever shown (no invented revive)
//    M3 quick finish: the same with a snapshot only every 2 sim-seconds (useLocalServer fastForward) — still every event, never extra
//    M4 Replay: createReplaySource builds the index from the saved frames; index == probe events; seek(cast+0.5) shows the mark,
//       seek(cast−0.5) and seek(cast+3.5) do not; the death frame logic is untouched (frame.p dead bit is what the HUD shows)
//    M5 contract: the saved replay carries no new field (no "reviveMarks" in the JSON; replayBuffer.js / mobaReplay.js identical to
//       fe211c53); an old replay without config.heroSkillBaseRules plays with no marks and no error
//    M6 isolation: reviveEvents.js is not a semantics file and no semantics file imports it
//   node tools/rv2/check_revive_marks.mjs [--seeds=971001] [--n=12]
// ============================================================================
import path from "node:path";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d = null) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const FIRST = Number(arg("seeds", "971001")), N = Number(arg("n", "12"));
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const results = []; const ck = (name, ok, info = "") => { results.push(!!ok); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + String(info).slice(0, 600) : ""}`); };
const J = (x) => JSON.stringify(x);

const RE = await imp("src/battle/moba/presentation/reviveEvents.js");
const RB = await imp("src/battle/moba/replay/replayBuffer.js");
const RPS = await imp("src/battle/moba/replay/replayPresentationSource.js");
const { assembleMatch } = await imp("src/battle/moba/matchAssembler.js");
const { sharedMatchAssemblerDeps } = await imp("src/battle/moba/matchAssemblerDeps.js");
const { attachReviveProbe } = await imp("tools/rv2/rv2_revive_probe.js");
const M = await imp("tools/mfr/mfr_measure.mjs");
const SV = await imp("src/platform/contracts/simulationVersion.js");

// M1 ── unit
{
  const mech = { a: { R: "revive-target", Q: "target-heal" }, b: { R: "area-taunt" } };
  const mechanicOf = (id, slot) => mech[id]?.[slot] ?? null;
  const fx = [
    { ability: "hero:R", sourceId: "a", targetId: "c", at: 10 },          // revive
    { ability: "hero:Q", sourceId: "a", targetId: "c", at: 10 },          // ally heal (not revive)
    { ability: "hero:R", sourceId: "b", targetId: "x", at: 10 },          // other ult
    { ability: "hero:R", sourceId: "a", targetId: "", at: 11 },           // no target
    { ability: "attack", sourceId: "a", targetId: "c", at: 12 },          // basic attack
    { ability: "hero:R", sourceId: "a", targetId: "d", at: 99, eventAt: 20 }, // replay row: eventAt wins
  ];
  const ev = RE.reviveEventsFromFx(fx, mechanicOf);
  const m = RE.activeReviveMarks(ev, 12.9), m2 = RE.activeReviveMarks(ev, 13), m0 = RE.activeReviveMarks(ev, 9.99);
  ck("M1 只認 mechanic＝revive-target 的技能特效（治療／其他大招／沒有目標／普攻都不算）；Replay 列用事件真實時間 eventAt；顯示窗＝施放起 3 模擬秒",
    ev.length === 2 && ev[0].targetId === "c" && ev[0].at === 10 && ev[1].at === 20 && m.length === 1 && m2.length === 0 && m0.length === 0 && RE.REVIVE_MARK_SECONDS === 3,
    J({ ev, m: m.length, m2: m2.length }));
}

// real matches
//  ObserverPanel 的即時邏輯（BattleObserverHUD.jsx）：seen map ＋ 顯示窗。串流處理（不保留 snapshot，避免記憶體）。
const hudModel = () => {
  const seen = new Map(), shown = new Map();   // key → [ts…]
  return { shown, feed(s) {
    for (const e of RE.liveReviveEvents(s)) if (!seen.has(e.key)) seen.set(e.key, e);
    for (const [k, e] of seen) if (s.ts >= e.at + RE.REVIVE_MARK_SECONDS || e.at > s.ts + 1e-6) seen.delete(k);
    for (const e of RE.activeReviveMarks([...seen.values()], s.ts)) { if (!shown.has(e.key)) shown.set(e.key, []); shown.get(e.key).push(s.ts); }
  } };
};
const keyOf = (ev) => `${ev.caster}>${ev.target}@${Math.round(ev.t * 100) / 100}`;
const runs = [];
for (let i = 0; i < N; i++) {
  const seed = FIRST + 2 * i, hero = i % 2 ? "shiguang" : "shengguang", side = Math.floor(i / 2) % 2 ? "red" : "blue";
  const b = await M.buildSpec({ plan: "rcareer2", arm: "B", seed, cell: `${hero}:${side}` });
  const r = assembleMatch(JSON.parse(J(b.setup)), sharedMatchAssemblerDeps());
  if (!r.ok) { ck(`assemble seed=${seed}`, false, J(r.errors)); continue; }
  const e = r.engine, pr = attachReviveProbe(e, { roster: b.setup.roster });
  RB.beginReplayCapture({ seed, config: {}, roster: b.setup.roster });
  const live = hudModel(), ff = hudModel(); let since = 0;
  const s0 = e.snapshot(); live.feed(s0); ff.feed(s0); RB.captureReplayFrame(s0);
  while (!e.over && e.t < 3000) {
    e.tick(0.5); since += 0.5;
    const s = e.snapshot(); live.feed(s); RB.captureReplayFrame(s);
    if (since >= 2 || e.over) { ff.feed(s); since = 0; }
  }
  pr.stop();
  const replay = RB.finalizeReplay({ matchId: `rv2-marks-${seed}` });
  runs.push({ seed, hero, side, rs: b.setup.ruleset?.rulesetId, events: pr.out.events, errors: pr.out.errors, live: live.shown, ff: ff.shown, replay, endT: e.t });
  console.log(`  seed=${seed} ${hero}:${side} ${b.setup.ruleset?.rulesetId} endT=${e.t} revives=${pr.out.events.length} frames=${replay?.frames?.length}`);
}
const allEv = runs.flatMap((r) => r.events);
ck(`前提：${runs.length} 場都是 career.v30，探針共記到 ${allEv.length} 次真實復活（每次都通過探針檢查）`,
  runs.length === N && runs.every((r) => r.rs === "career.v30" && r.errors.length === 0) && allEv.length >= 5 && allEv.every((e) => e.ok), J(runs.map((r) => [r.seed, r.events.length])));

// M2 / M3 ── live HUD logic, per-tick and quick-finish cadence
for (const [id, label, pick] of [["M2", "即時（每 tick 一個 snapshot）", (r) => r.live], ["M3", "快速完成（每 2 模擬秒一個 snapshot）", (r) => r.ff]]) {
  const bad = [];
  for (const r of runs) {
    const shown = pick(r), want = new Set(r.events.map(keyOf));
    for (const ev of r.events) {
      const ts = shown.get(keyOf(ev));
      if (!ts?.length) { bad.push({ seed: r.seed, miss: keyOf(ev) }); continue; }
      if (id === "M2" && !(ts[0] === ev.t && ts.at(-1) >= ev.t + RE.REVIVE_MARK_SECONDS - 0.5 - 1e-9)) bad.push({ seed: r.seed, window: keyOf(ev), first: ts[0], last: ts.at(-1) });
      if (id === "M3" && !(ts[0] >= ev.t && ts[0] < ev.t + 2 + 1e-9)) bad.push({ seed: r.seed, late: keyOf(ev), first: ts[0] });
    }
    for (const k of shown.keys()) if (!want.has(k)) bad.push({ seed: r.seed, extra: k });
  }
  ck(`${id} ${label}：${allEv.length} 次復活每次都顯示提示${id === "M2" ? "（從施放那一 tick 起、顯示滿 3 秒）" : "（施放後下一個 snapshot 就顯示）"}；沒有任何不是真實復活的提示`, bad.length === 0, J(bad.slice(0, 4)));
}

// M4 ── Replay
{
  const bad = []; let checked = 0;
  for (const r of runs) {
    const src = RPS.createReplaySource(r.replay), want = r.events.map(keyOf).sort();
    const idx = RE.buildReplayReviveIndex(r.replay, (f) => f.fx ? f.fx.map((row) => ({ ability: row[8], sourceId: row[10], targetId: row[11], at: f.t, eventAt: row[6] })) : []);
    const got = idx.events.map((e) => e.key).sort();
    if (J(got) !== J(want)) bad.push({ seed: r.seed, index: got, probe: want });
    for (const ev of r.events) {
      const has = (t) => { src.seek(t); return (src.getState().prev?.reviveMarks ?? []).some((m) => m.key === keyOf(ev)); };
      checked++;
      if (!has(ev.t + 0.5)) bad.push({ seed: r.seed, notShown: keyOf(ev) });
      if (has(ev.t - 0.5)) bad.push({ seed: r.seed, early: keyOf(ev) });
      if (has(ev.t + RE.REVIVE_MARK_SECONDS + 0.5)) bad.push({ seed: r.seed, stale: keyOf(ev) });
    }
  }
  ck(`M4 Replay：由已存的幀建出的復活索引＝探針事件（${runs.length} 場）；${checked} 次復活在施放後 0.5 秒有提示，施放前 0.5 秒與施放後 3.5 秒沒有`, bad.length === 0 && checked > 0, J(bad.slice(0, 4)));
  //  M4b 陣亡幀沒有被動到：落在 [陣亡, 施放) 的已存幀顯示陣亡、施放後第一幀顯示存活（提示只是附加，不取代也不捏造陣亡幀）
  const bad2 = []; let longN = 0, instN = 0;
  for (const r of runs) {
    const src = RPS.createReplaySource(r.replay), frames = r.replay.frames, ids = r.replay.playersMeta.map((p) => p.id);
    for (const ev of r.events) {
      const deathT = Number.isFinite(ev.before?.deathAt) ? ev.before.deathAt : ev.before?.diedThisTick ? ev.t : null;
      const i = ids.indexOf(ev.target), inDeath = frames.filter((f) => deathT !== null && f.t >= deathT - 1e-6 && f.t < ev.t - 1e-6);
      if (inDeath.length) longN++; else instN++;
      for (const f of inDeath) { src.seek(f.t); if (src.getState().prev.players[i].dead !== true) bad2.push({ seed: r.seed, deadFrame: f.t, ev: keyOf(ev) }); }
      const next = frames.find((f) => f.t > ev.t + 1e-6);
      //  re-killed before that frame (probe nextDeathT, a real event) ⇒ the frame must show dead; otherwise alive
      if (next) { const redead = Number.isFinite(ev.nextDeathT) && ev.nextDeathT <= next.t + 1e-6; src.seek(next.t); if (src.getState().prev.players[i].dead !== redead) bad2.push({ seed: r.seed, firstFrame: next.t, redead, ev: keyOf(ev) }); }
    }
  }
  ck(`M4b Replay 陣亡幀照舊：有存到陣亡幀的復活（${longN} 次）每一幀都顯示陣亡、施放後第一幀存活（被復活後在那一幀之前又陣亡 ⇒ 顯示陣亡）；瞬間復活（${instN} 次）沒有陣亡幀，也沒有被補出陣亡幀`, bad2.length === 0, J(bad2.slice(0, 4)));
}

// M5 ── replay contract / compatibility
{
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" });
  const contractDiff = git("diff", "--name-only", "fe211c53", "--", "src/battle/moba/replay/replayBuffer.js", "src/platform/contracts/mobaReplay.js", "src/battle/useBattleFeed.js").trim();
  const noField = runs.every((r) => !J(r.replay).includes("reviveMarks"));
  let oldOk = true, oldInfo = "";
  try {
    const r = runs.find((x) => x.events.length);
    const old = JSON.parse(J(r.replay)); delete old.config.heroSkillBaseRules;
    const src = RPS.createReplaySource(old); src.seek(r.events[0].t + 0.5);
    oldOk = src.getState().prev && !("reviveMarks" in src.getState().prev);
    const none = RPS.createReplaySource(runs.find((x) => !x.events.length)?.replay ?? old); none.seek(10);
    oldOk = oldOk && !("reviveMarks" in none.getState().prev);
  } catch (err) { oldOk = false; oldInfo = String(err?.message ?? err); }
  const sizes = runs.map((r) => J(r.replay).length);
  ck("M5 Replay 契約：存下來的 Replay 沒有新欄位（JSON 不含 reviveMarks；replayBuffer.js／mobaReplay.js／useBattleFeed.js 與 fe211c53 相同）；沒有規則表的舊 Replay、沒有復活的 Replay 照常播放、不加欄位",
    contractDiff === "" && noField && oldOk, J({ contractDiff, noField, oldOk, oldInfo, maxBytes: Math.max(...sizes) }));
}

// M6 ── isolation
{
  const f = "src/battle/moba/presentation/reviveEvents.js";
  const importers = SV.SIMULATION_SEMANTICS_FILES.filter((s) => /reviveEvents/.test(fs.readFileSync(path.join(ROOT, s), "utf8")));
  ck("M6 隔離：reviveEvents.js 不是語意檔，沒有任何語意檔 import 它（模擬讀不到提示）", !SV.SIMULATION_SEMANTICS_FILES.includes(f) && importers.length === 0, J(importers));
}

const pass = results.filter(Boolean).length;
console.log(`check_revive_marks: ${pass}/${results.length} RESULT=${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
