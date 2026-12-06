#!/usr/bin/env node
// ============================================================================
//  tools/rv2/browser_check_revive_events.mjs — TD-85 (Hero Revive v2 Final Release, 2026-12-06).
//  Real revive events of both revive heroes (shengguang R 聖光復活, shiguang E 時光回溯) in Chrome / Firefox / WebKit on the isolated v30
//  preview build (tools/rv2/vite.v30-preview.config.mjs ⇒ window.__esmoRv2). Verifies the EVENTS, not tick-for-tick cross-engine identity
//  (native math diverges by design, TD-TAC-63).
//
//  --mode=batch : career.v30 MatchSetups built in Node with the real career inputs (tools/mfr/mfr_measure.mjs plan rcareer2: the revive hero
//                 in one side's seat 5) are assembled IN THE PAGE with the production deps and run headless with the probe
//                 (tools/rv2/rv2_revive_probe.js). Every revive event: dead → alive, hp ratio, deathAt cleared, natural respawn still
//                 pending, every cooldown kept, every previous-life negative status cleared.
//      B1 page = moba-sim.v30, every setup = career.v30, engine reviveV30
//      B2 each hero has ≥ --min-events revive events in this engine
//      B3 every event passes all probe checks; probe errors 0
//      B4 the clearing path is exercised: ≥ 1 event (all heroes together) arrived with a previous-life negative status
//  --mode=ui    : the real player path (season save → MOBA → Ban/Pick with --hero as the player's first pick → tactic → real match at 4×).
//                 The probe is attached by the preview to the engine the UI drives; it samples the observer HUD text of every seat.
//      U1 the real match is career.v30 / moba-sim.v30 and the player's team has --hero
//      U2 --hero revived an ally during the live match; every revive event of the match passes the probe checks
//      U3 presentation: the revived hero's HUD went from dead (「Ns」 respawn countdown) to alive (level) around the cast
//      U4 settlement: exactly one new transaction; the settlement receipt is tagged rs = career.v30
//      U5 Replay: at (cast − 1 s) the revived hero is shown dead, at (cast + 2 s) alive
//      U6 Replay back does not pay again; reload keeps the ledger; no page errors
//      If --hero does not revive anyone in the live phase, the attempt is recorded and a new match is played (at most --attempts).
//
//   node tools/rv2/browser_check_revive_events.mjs --engine=chrome|firefox|webkit --mode=batch --url=http://127.0.0.1:5653/ESMO-/
//        --out=<new folder outside the repo> --seeds=<first odd seed> [--n=12] [--min-events=3]
//   node tools/rv2/browser_check_revive_events.mjs --engine=… --mode=ui --hero=shengguang|shiguang --url=… --out=… --save=<season save>
//        [--attempts=4] [--live-cap-min=12]
//  Exit 0 = RESULT=PASS; 1 = FAIL; 2 = HARNESS_FAIL / BLOCKED.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { playwrightCore } from "../c1/c1_engines.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d = null) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const ENGINE = arg("engine"), MODE = arg("mode"), URL0 = arg("url"), OUT = arg("out");
const HEROES = ["shengguang", "shiguang"];
if (!["chrome", "firefox", "webkit"].includes(ENGINE) || !["batch", "ui"].includes(MODE) || !URL0 || !OUT) {
  console.error("usage: --engine=chrome|firefox|webkit --mode=batch|ui --url=… --out=… (see header)"); process.exit(2);
}
if (path.resolve(OUT).startsWith(ROOT)) { console.error("--out must be outside the repo"); process.exit(2); }
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length) { console.error(`out folder not empty: ${OUT}`); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const checks = []; const ck = (name, ok, info = null) => { checks.push({ name, ok: !!ok, info }); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + JSON.stringify(info).slice(0, 500) : ""}`); };
const evidence = { engine: ENGINE, mode: MODE, url: URL0, pageErrors: [], consoleErrors: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => { const l = `[${new Date().toISOString()}] ${s}`; console.log(l); fs.appendFileSync(path.join(OUT, "progress.log"), l + "\n"); };

const pw = await playwrightCore();
const browser = ENGINE === "chrome" ? await pw.chromium.launch({ headless: true, channel: "chrome" }) : await pw[ENGINE].launch({ headless: true });
evidence.browserVersion = browser.version(); evidence.playwright = pw.__version;
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await context.newPage();
page.on("pageerror", (e) => evidence.pageErrors.push(String(e?.message ?? e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") evidence.consoleErrors.push(m.text().slice(0, 300)); });
page.on("dialog", (d) => { d.accept().catch(() => {}); });
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) }).catch(() => {});

let harnessError = null;
try {
  if (MODE === "batch") await runBatch(); else await runUi();
} catch (e) {
  harnessError = String(e?.stack ?? e?.message ?? e).slice(0, 800);
  await shot("zz-harness-error");
} finally {
  evidence.consoleErrorCount = evidence.consoleErrors.length;
  await browser.close().catch(() => {});
}
const pass = checks.filter((c) => c.ok).length;
const result = harnessError ? "HARNESS_FAIL" : pass === checks.length && checks.length > 0 ? "PASS" : "FAIL";
fs.writeFileSync(path.join(OUT, "result.json"), JSON.stringify({ result, pass, of: checks.length, checks, harnessError, evidence }, null, 1));
console.log(`browser_check_revive_events ${ENGINE} ${MODE}${MODE === "ui" ? " " + arg("hero") : ""}: ${pass}/${checks.length}${harnessError ? ` harness: ${harnessError.split("\n")[0]}` : ""} RESULT=${result}`);
process.exit(result === "PASS" ? 0 : result === "FAIL" ? 1 : 2);

// ── batch ────────────────────────────────────────────────────────────────────────────────────────────────────
async function runBatch() {
  const first = Number(arg("seeds")), N = Number(arg("n", "12")), MIN = Number(arg("min-events", "3"));
  if (!Number.isInteger(first) || first % 2 !== 1) throw new Error("--seeds must be an odd integer (career template rotation)");
  const M = await import(pathToFileURL(path.join(ROOT, "tools/mfr/mfr_measure.mjs")).href);
  const specs = [];
  for (let i = 0; i < N; i++) {
    const seed = first + 2 * i, hero = HEROES[i % 2], side = Math.floor(i / 2) % 2 ? "red" : "blue";
    const b = await M.buildSpec({ plan: "rcareer2", arm: "B", seed, cell: `${hero}:${side}` });
    specs.push({ seed, hero, side, setupJson: JSON.stringify(b.setup), rulesetId: b.setup.ruleset?.rulesetId });
  }
  await page.goto(URL0, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => !!window.__esmoRv2?.runLiveObserved, null, { timeout: 120000 });
  const sim = await page.evaluate(() => window.__esmoRv2.simVersion);
  const runs = [];
  for (const s of specs) {
    const t0 = Date.now();
    const r = await page.evaluate(([j]) => window.__esmoRv2.runLiveObserved(j, 3000), [s.setupJson]);
    const mine = r.events.filter((e) => e.casterHero === s.hero);
    runs.push({ seed: s.seed, hero: s.hero, side: s.side, rulesetId: r.rulesetId, simVersion: r.simVersion, reviveV30: r.reviveV30, over: r.over, winner: r.winner, endT: r.endT,
      events: r.events, errors: r.errors, ms: Date.now() - t0 });
    log(`${ENGINE} seed=${s.seed} ${s.hero}:${s.side} events=${r.events.length} (hero ${mine.length}) ok=${r.events.filter((e) => e.ok).length} neg=${r.events.filter((e) => e.before?.neg?.length).length} endT=${r.endT} ${Date.now() - t0}ms`);
  }
  const all = runs.flatMap((r) => r.events);
  evidence.runs = runs.map((r) => ({ ...r, events: r.events.map((e) => ({ t: e.t, casterHero: e.casterHero, target: e.target, targetHero: e.targetHero, ok: e.ok, checks: e.checks, negBefore: e.before?.neg, cdBefore: Object.keys(e.before?.readyAt ?? {}).length, hpRatio: e.after?.hpRatio })) }));
  fs.writeFileSync(path.join(OUT, "events.json"), JSON.stringify({ sim, runs }, null, 1));
  const perHero = Object.fromEntries(HEROES.map((h) => [h, all.filter((e) => e.casterHero === h).length]));
  ck("B1 頁面＝moba-sim.v30；每個 setup＝career.v30；引擎走 heroRevive v2", sim === "moba-sim.v30" && runs.every((r) => r.rulesetId === "career.v30" && r.simVersion === "moba-sim.v30" && r.reviveV30 === true), { sim, n: runs.length });
  ck(`B2 兩位英雄在 ${ENGINE} 都有至少 ${MIN} 次實際復活事件`, HEROES.every((h) => perHero[h] >= MIN), perHero);
  const bad = all.filter((e) => !e.ok), errs = runs.flatMap((r) => r.errors);
  ck(`B3 每一次復活都通過：陣亡→存活、血量比例、清除 deathAt、自然重生尚未到、冷卻逐值保留、上一個生命週期負面狀態清空（${all.length} 次）；探針錯誤 0`,
    all.length > 0 && bad.length === 0 && errs.length === 0, { events: all.length, bad: bad.slice(0, 2).map((e) => ({ t: e.t, hero: e.casterHero, checks: e.checks })), errs: errs.slice(0, 3) });
  const withNeg = all.filter((e) => e.before?.neg?.length);
  ck("B4 清除路徑有實際走到：至少 1 次復活前帶有上一個生命週期的負面狀態，且復活後全部清空", withNeg.length > 0 && withNeg.every((e) => e.checks?.negCleared),
    { withNeg: withNeg.length, kinds: [...new Set(withNeg.flatMap((e) => e.before.neg))] });
  const withCd = all.filter((e) => Object.values(e.before?.readyAt ?? {}).some((v) => v > e.t));
  evidence.coverage = { events: all.length, perHero, withNeg: withNeg.length, withRunningCooldown: withCd.length };
  log(`coverage ${JSON.stringify(evidence.coverage)}`);
}

// ── ui ───────────────────────────────────────────────────────────────────────────────────────────────────────
async function runUi() {
  const HERO = arg("hero"), SAVE = arg("save"), ATTEMPTS = Number(arg("attempts", "4")), LIVE_CAP_MS = Number(arg("live-cap-min", "12")) * 60000;
  if (!HEROES.includes(HERO) || !SAVE) throw new Error("--hero=shengguang|shiguang and --save=… are required in ui mode");
  const save = JSON.parse(fs.readFileSync(SAVE, "utf8"));
  const hash = (x) => createHash("sha256").update(JSON.stringify(x ?? null)).digest("hex");
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("esmo.profile.v1")));
  const wait = async (fn, ms, label, a = null) => { try { await page.waitForFunction(fn, a, { timeout: ms, polling: 250 }); } catch { evidence.timeoutBody = await page.evaluate(() => document.body.innerText.slice(-2000)).catch(() => null); throw new Error(`UI precondition timeout: ${label}`); } };
  const click = async (sel) => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await l.click({ timeout: 15000 }); };
  const byText = async (text) => { const l = page.locator("button:not([disabled])", { hasText: text }).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await l.click({ timeout: 15000 }); };
  //  a seat as shown: its "dead" class + the avatar badge (dead ⇒ 「Ns」 respawn countdown or 「陣亡」; alive ⇒ level)
  const hudText = (seat) => page.evaluate((s) => { const n = document.querySelector(`[data-testid="observer-hero"][data-seat="${s}"]`);
    return n ? { dead: n.classList.contains("dead"), badge: (n.querySelector(".observer-avatar b")?.textContent ?? "").trim() } : null; }, seat);
  const deadText = (s) => !!s && s.dead === true && (/^\d+s$/.test(s.badge) || s.badge === "陣亡");
  const aliveText = (s) => !!s && s.dead === false && /^\d+$/.test(s.badge);
  const seekReplay = (t) => page.evaluate((tt) => {
    const el = document.querySelector('input[aria-label="重播時間軸"]'); if (!el) return null;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(tt));
    el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return Number(el.value);
  }, t);

  evidence.attempts = [];
  await page.goto(URL0, { waitUntil: "load", timeout: 120000 });
  await page.evaluate((s) => localStorage.setItem("esmo.profile.v1", s), JSON.stringify(save));
  let done = null;
  for (let attempt = 1; attempt <= ATTEMPTS && !done; attempt++) {
    const A = { attempt }; evidence.attempts.push(A);
    await page.goto(URL0, { waitUntil: "load", timeout: 120000 });
    await wait(() => !!document.querySelector('[data-testid="home-mode-moba"]'), 90000, "home");
    const before = await read();
    await click('[data-testid="home-mode-moba"]');
    await wait(() => !!document.querySelector('[data-testid="prep-primary-action"]'), 30000, "prep");
    for (let n = 0; n < 15; n++) {
      if (await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => !b.disabled && b.innerText.includes("進入 Ban/Pick")))) break;
      const st = await page.evaluate(() => { const b = document.querySelector('[data-testid="prep-primary-action"]'); return b ? { disabled: b.disabled } : null; });
      if (st && !st.disabled) await click('[data-testid="prep-primary-action"]');
      await sleep(1000);
    }
    await byText("進入 Ban/Pick");
    //  Ban/Pick: never ban a revive hero; on the player's first pick turn choose --hero; later picks avoid the other revive hero.
    let picked = false; const draftEnd = Date.now() + 180000;
    while (Date.now() < draftEnd) {
      if (await page.evaluate(() => { const b = document.querySelector('[data-testid="confirm-draft"]'); return !!b && !b.disabled; })) break;
      const st = await page.evaluate(() => ({ pick: document.body.innerText.includes("選擇你的英雄"), ban: document.body.innerText.includes("選擇要禁用的英雄"),
        heroes: [...document.querySelectorAll('[data-testid="hero-choose"]')].filter((b) => !b.disabled && b.getBoundingClientRect().width > 0).map((b) => b.dataset.hero) }));
      let choose = null;
      if (st.pick && !picked && st.heroes.includes(HERO)) { choose = HERO; picked = true; }
      else if (st.pick || st.ban) choose = st.heroes.find((h) => !HEROES.includes(h)) ?? null;
      if (choose) await click(`[data-testid="hero-choose"][data-hero="${choose}"]`);
      await sleep(600);
    }
    A.picked = picked;
    if (!picked) { A.outcome = "hero unavailable in draft"; log(`attempt ${attempt}: ${HERO} not pickable`); continue; }
    await click('[data-testid="confirm-draft"]');
    await wait(() => [...document.querySelectorAll("button")].some((b) => b.innerText.includes("開始載入")), 30000, "tactic screen");
    await byText("開始載入");
    await wait(() => !!document.querySelector('[data-testid="quick-finish-match"]') && !!document.querySelector("canvas") && !!window.__esmoRv2?.live?.probe, 180000, "battle");
    A.live = await page.evaluate(() => ({ rulesetId: window.__esmoRv2.live.rulesetId, simVersion: window.__esmoRv2.live.simVersion, casters: window.__esmoRv2.live.probe.out.casters, reviveV30: window.__esmoRv2.live.probe.out.reviveV30 }));
    A.mine = A.live.casters.find((c) => c.heroId === HERO) ?? null;
    log(`attempt ${attempt}: live ${A.live.rulesetId}/${A.live.simVersion} casters=${JSON.stringify(A.live.casters)}`);
    await shot(`a${attempt}-01-battle`);
    if (await page.locator('[data-testid="match-speed-4"]').count()) await click('[data-testid="match-speed-4"]');
    //  live phase: until --hero's first revive has its full presentation window, the match ends, or the cap
    const liveEnd = Date.now() + LIVE_CAP_MS; let shotTaken = false;
    while (Date.now() < liveEnd) {
      const s = await page.evaluate((cid) => { const L = window.__esmoRv2.live, ev = L.probe.out.events.filter((e) => e.caster === cid);
        return { n: ev.length, domReady: ev.some((e) => Array.isArray(e.dom)), over: !!document.querySelector('[data-testid="battle-result-continue"]'), t: window.__esmoC1?.live?.engine?.t ?? null }; }, A.mine?.id ?? null);
      if (s.n > 0 && !shotTaken) { await shot(`a${attempt}-02-revive`); shotTaken = true; log(`attempt ${attempt}: ${HERO} revive at sim t≈${s.t}`); }
      if (s.domReady || s.over) break;
      await sleep(500);
    }
    A.liveWallMs = LIVE_CAP_MS - Math.max(0, liveEnd - Date.now());
    if (!(await page.locator('[data-testid="battle-result-continue"]').count())) {
      await click('[data-testid="quick-finish-match"]');
      await wait(() => !!document.querySelector('[data-testid="battle-result-continue"]'), 300000, "result");
    }
    const probe = await page.evaluate(() => { window.__esmoRv2.live.probe.stop(); return window.__esmoRv2.live.probe.out; });
    A.events = probe.events.map((e) => ({ t: e.t, caster: e.caster, casterHero: e.casterHero, target: e.target, targetHero: e.targetHero, ok: e.ok, checks: e.checks, negBefore: e.before?.neg, dom: e.dom ?? null }));
    A.errors = probe.errors;
    const after = await read();
    const mineLive = A.events.filter((e) => e.casterHero === HERO && Array.isArray(e.dom) && e.dom.length);
    A.outcome = mineLive.length ? "revive observed live" : A.events.some((e) => e.casterHero === HERO) ? "revive only during quick finish" : "no revive by hero";
    log(`attempt ${attempt}: ${A.outcome}; events ${A.events.length}`);
    if (!mineLive.length) {
      //  settle normally and go home before the next attempt (no extra checks on this attempt)
      await click('[data-testid="battle-result-continue"]').catch(() => {});
      await wait(() => !!document.querySelector('[data-testid="home-mode-moba"]'), 60000, "home after result").catch(() => {});
      continue;
    }
    done = { A, before, after, ev: mineLive[0] };
  }
  if (!done) { ck(`U2 ${HERO} 在 ${ATTEMPTS} 場實際對局的即時觀戰中有復活事件`, false, evidence.attempts.map((a) => a.outcome)); return; }
  const { A, before, after, ev } = done;
  ck("U1 實際對局＝career.v30／moba-sim.v30（引擎走 heroRevive v2），玩家隊伍有選到的復活英雄",
    A.live.rulesetId === "career.v30" && A.live.simVersion === "moba-sim.v30" && A.live.reviveV30 === true && !!A.mine, { live: A.live.rulesetId, sim: A.live.simVersion, mine: A.mine });
  const mine = A.events.filter((e) => e.casterHero === HERO);
  ck(`U2 ${HERO} 在即時觀戰中實際復活隊友；本場全部 ${A.events.length} 次復活都通過探針檢查（${mine.length} 次是 ${HERO}）`,
    mine.length > 0 && A.events.every((e) => e.ok) && A.errors.length === 0, { attempt: A.attempt, events: A.events.map((e) => ({ t: e.t, hero: e.casterHero, target: e.targetHero, ok: e.ok, neg: e.negBefore })), errors: A.errors.slice(0, 3) });
  const preDom = ev.dom.filter((s) => s.t < ev.t), postDom = ev.dom.filter((s) => s.t >= ev.t + 1);
  ck("U3 呈現：被復活者的觀戰 HUD 在施放前顯示陣亡倒數、施放後顯示等級（存活）",
    preDom.some((s) => deadText(s.text)) && postDom.length > 0 && postDom.every((s) => aliveText(s.text)), { target: ev.targetHero, pre: preDom.slice(-3), post: postDom.slice(0, 3) });
  const txB = Object.keys(before?.processedMatchTransactions || {}), txA = Object.keys(after?.processedMatchTransactions || {});
  const sB = before?.matchmaking?.settlements ?? {}, sA = after?.matchmaking?.settlements ?? {};
  const newS = Object.keys(sA).filter((k) => !(k in sB)).map((k) => ({ k, rs: sA[k]?.rs ?? null }));
  ck("U4 結算：恰好新增一筆正式交易；新結算收據標記 rs＝career.v30", txA.length === txB.length + 1 && newS.length === 1 && newS[0].rs === "career.v30", { txBefore: txB.length, txAfter: txA.length, newSettlements: newS });
  await shot("03-result");
  await byText("觀看重播");
  await wait(() => !!document.querySelector('[data-testid="replay-play-toggle"]') && !!document.querySelector('input[aria-label="重播時間軸"]'), 60000, "replay");
  if (await page.evaluate(() => document.querySelector('[data-testid="replay-play-toggle"]')?.innerText.includes("暫停"))) await click('[data-testid="replay-play-toggle"]');
  const r1 = await seekReplay(Math.max(0, ev.t - 1)); await sleep(1200); const textDead = await hudText(ev.target); await shot("04-replay-before");
  const r2 = await seekReplay(ev.t + 2); await sleep(1200); const textAlive = await hudText(ev.target); await shot("05-replay-after");
  ck("U5 Replay：施放前 1 秒顯示被復活者陣亡、施放後 2 秒顯示存活", deadText(textDead) && aliveText(textAlive), { seekBefore: r1, textDead, seekAfter: r2, textAlive, cast: ev.t, target: ev.target });
  await byText("關閉重播");
  await wait(() => !!document.querySelector('[data-testid="battle-result-continue"]'), 30000, "back from replay");
  const backTx = hash((await read())?.processedMatchTransactions);
  await click('[data-testid="battle-result-continue"]');
  await wait(() => !!document.querySelector('[data-testid="home-mode-moba"]'), 60000, "home after result");
  await page.reload();
  await wait(() => !!document.querySelector('[data-testid="home-mode-moba"]'), 60000, "home after reload");
  const reloadTx = hash((await read())?.processedMatchTransactions);
  ck("U6 Replay 返回不重發獎、重新整理後帳本不變；流程中沒有頁面例外", backTx === hash(after?.processedMatchTransactions) && reloadTx === backTx && evidence.pageErrors.length === 0, { pageErrors: evidence.pageErrors.slice(0, 3) });
}
