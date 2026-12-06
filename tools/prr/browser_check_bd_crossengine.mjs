#!/usr/bin/env node
// ============================================================================
//  tools/prr/browser_check_bd_crossengine.mjs — B/D release UI check on Firefox / WebKit (and Chromium) through Playwright
//  (MOBA Product Release & Hero Lifecycle Recovery, Phase 1 item 5, 2026-12-06).
//
//  The same player path as the Chrome release flows (Foundation moba-ui-desktop / moba-ui-390): load a real season save → MOBA → lineup →
//  Ban/Pick → tactic screen (「AI 教練」) → real match → quick finish → result (「團隊決策回顧」) → Replay → back → reload.
//  It is the CDP flow ported to Playwright so the two release panels are exercised on the two non-Chromium engines; it does not replace
//  the Chrome gates. Playwright = playwright-core from the local Python package (tools/c1/c1_engines.mjs).
//
//    node tools/prr/browser_check_bd_crossengine.mjs --engine=firefox|webkit|chromium --viewport=desktop|390 --url=http://127.0.0.1:5681/ESMO-/
//         --out=<new folder outside the repo> --save=<season save json> [--expect=B+D|B|D|off]
//  Exit 0 = every check passed (prints RESULT=PASS); 1 = a check failed; 2 = harness failure (RESULT=HARNESS_FAIL).
//  Hero Revive v2 Final Release (2026-12-06): optional --expect-rs=<rulesetId> adds one check — the new settlement receipt is tagged
//  rs = <rulesetId> (matchmaking.settlements[*].rs, platform/progress/rulesetTag.js). Without it the tool is unchanged.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { playwrightCore } from "../c1/c1_engines.mjs";

const arg = (k, d = null) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const ENGINE = arg("engine"), VIEW = arg("viewport", "desktop"), URL = arg("url"), OUT = arg("out"), SAVE = arg("save"), EXPECT = arg("expect", "B+D"), EXPECT_RS = arg("expect-rs");
if (!["firefox", "webkit", "chromium"].includes(ENGINE) || !["desktop", "390"].includes(VIEW) || !URL || !OUT || !SAVE || !["B+D", "B", "D", "off"].includes(EXPECT)) {
  console.error("usage: --engine=firefox|webkit|chromium --viewport=desktop|390 --url=... --out=... --save=... [--expect=B+D|B|D|off]"); process.exit(2);
}
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length) { console.error(`out folder not empty: ${OUT}`); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const wantReview = EXPECT === "B+D" || EXPECT === "B", wantCoach = EXPECT === "B+D" || EXPECT === "D";
const save = JSON.parse(fs.readFileSync(SAVE, "utf8"));
const hash = (x) => createHash("sha256").update(JSON.stringify(x ?? null)).digest("hex");
const checks = []; const ck = (name, ok, info = null) => { checks.push({ name, ok: !!ok, info }); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + JSON.stringify(info).slice(0, 400) : ""}`); };
const evidence = { engine: ENGINE, viewport: VIEW, expect: EXPECT, stages: [], pageErrors: [], consoleErrors: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pw = await playwrightCore();
const browser = await pw[ENGINE].launch({ headless: true });
evidence.browserVersion = browser.version();
const ctxOpts = VIEW === "390" ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...(ENGINE === "firefox" ? {} : { isMobile: true, hasTouch: true }) } : { viewport: { width: 1366, height: 768 } };
const context = await browser.newContext(ctxOpts);
const page = await context.newPage();
page.on("pageerror", (e) => evidence.pageErrors.push(String(e?.message ?? e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") evidence.consoleErrors.push(m.text().slice(0, 300)); });
page.on("dialog", (d) => { evidence.dialog = d.message(); d.accept().catch(() => {}); });
const shot = async (name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("esmo.profile.v1")));
const wait = async (fn, ms = 30000, label = "") => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await page.evaluate(fn).catch(() => false)) return; await sleep(250); }
  evidence.timeoutBody = await page.evaluate(() => document.body.innerText.slice(-3000)).catch(() => null);
  throw new Error(`UI precondition timeout ${label || fn.toString().slice(0, 120)}`);
};
const click = async (sel) => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await l.click({ timeout: 15000 }); };
const byText = async (text) => { const l = page.locator("button:not([disabled])", { hasText: text }).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await l.click({ timeout: 15000 }); };
const hasText = (text) => page.evaluate((t) => [...document.querySelectorAll("button")].some((b) => !b.disabled && b.innerText.includes(t)), text);

let harnessError = null;
try {
  await page.goto(URL);
  await page.evaluate((s) => localStorage.setItem("esmo.profile.v1", s), JSON.stringify(save));
  await page.goto(URL);
  await wait(() => !!document.querySelector('[data-testid="home-mode-moba"]'), 60000, "home");
  await shot("01-home");
  await click('[data-testid="home-mode-moba"]');
  await wait(() => !!document.querySelector('[data-testid="prep-primary-action"]'), 30000, "prep");
  for (let n = 0; n < 15; n++) {
    if (await page.evaluate(() => !!document.querySelector('[data-testid="hero-picker"]') || !!document.querySelector('[data-testid="confirm-draft"]'))) break;
    const st = await page.evaluate(() => { const b = document.querySelector('[data-testid="prep-primary-action"]'); return b ? { action: b.dataset.action, disabled: b.disabled } : null; });
    evidence.stages.push(st);
    if (await hasText("進入 Ban/Pick")) break;
    if (st && !st.disabled) await click('[data-testid="prep-primary-action"]');
    await sleep(1000);
  }
  await wait(() => [...document.querySelectorAll("button")].some((b) => !b.disabled && b.innerText.includes("進入 Ban/Pick")), 30000, "ban/pick button");
  await byText("進入 Ban/Pick");
  const draftEnd = Date.now() + 120000;
  while (Date.now() < draftEnd) {
    if (await page.evaluate(() => { const b = document.querySelector('[data-testid="confirm-draft"]'); return !!b && !b.disabled; })) break;
    const hero = await page.evaluate(() => [...document.querySelectorAll('[data-testid="hero-choose"]')].find((b) => !b.disabled && b.getBoundingClientRect().width > 0)?.dataset.hero ?? null);
    if (hero) await click(`[data-testid="hero-choose"][data-hero="${hero}"]`);
    await sleep(700);
  }
  await click('[data-testid="confirm-draft"]');
  await wait(() => [...document.querySelectorAll("button")].some((b) => b.innerText.includes("開始載入")), 30000, "tactic screen");

  // ── tactic screen: 「AI 教練」 ──
  evidence.coach = await page.evaluate(() => {
    const p = document.querySelector('[data-testid="coach-advice"]'); if (!p) return null;
    p.scrollIntoView({ block: "center" }); const r = p.getBoundingClientRect();
    return { text: p.innerText.slice(0, 1500), lines: [...p.querySelectorAll('[data-testid^="coach-advice-line-"]')].map((n) => n.dataset.testid),
      picks: [...p.querySelectorAll('[data-testid^="coach-advice-pick-"]')].map((n) => n.dataset.testid), w: r.width, left: r.left, overflow: p.scrollWidth > p.clientWidth + 1, vw: innerWidth };
  });
  if (wantCoach) {
    ck("戰術頁「AI 教練」出現：至少 1 個推薦戰術、含免責句、沒有勝率字樣", !!evidence.coach && evidence.coach.picks.length > 0 && evidence.coach.lines.includes("coach-advice-line-disclaimer") && !/勝率|%/.test(evidence.coach.text), evidence.coach && { picks: evidence.coach.picks, lines: evidence.coach.lines });
    ck("AI 教練面板在畫面寬度內、沒有水平溢出", !!evidence.coach && !evidence.coach.overflow && evidence.coach.left >= -1 && evidence.coach.left + evidence.coach.w <= evidence.coach.vw + 1, evidence.coach && { w: evidence.coach.w, left: evidence.coach.left, vw: evidence.coach.vw });
    await shot("02-coach-advice");
    if (evidence.coach?.picks?.length) {
      const pick = evidence.coach.picks[evidence.coach.picks.length - 1], id = pick.replace("coach-advice-pick-", "");
      await click(`[data-testid="${pick}"]`); await sleep(400);
      evidence.coachPick = await page.evaluate((i) => { const c = document.querySelector(`[data-tactic-card="${i}"]`); return c ? getComputedStyle(c).borderColor : null; }, id);
      ck("點教練推薦會選到那張戰術卡", evidence.coachPick !== null, { pick, border: evidence.coachPick });
    }
  } else {
    ck("旗標關閉：戰術頁沒有 AI 教練面板", evidence.coach === null);
  }
  await byText("開始載入");
  await wait(() => !!document.querySelector('[data-testid="quick-finish-match"]') && !!document.querySelector("canvas"), 180000, "battle");
  const launched = await read();
  evidence.session = launched?.matchmaking?.session?.sessionId ?? null;
  ck("正常配對與選角進入實際 MOBA 戰鬥", !!evidence.session && !String(launched?.matchmaking?.session?.source || "").includes("practice"), { session: evidence.session });
  await shot("03-battle");
  await click('[data-testid="quick-finish-match"]');
  await wait(() => !!document.querySelector('[data-testid="battle-result-continue"]'), 300000, "result");
  const after = await read();
  const txBefore = Object.keys(save.processedMatchTransactions || {}).length, txAfter = Object.keys(after?.processedMatchTransactions || {}).length;
  ck("真實 MOBA 結算新增唯一正式交易", txAfter === txBefore + 1, { txBefore, txAfter });
  if (EXPECT_RS) {
    const sB = save.matchmaking?.settlements ?? {}, sA = after?.matchmaking?.settlements ?? {};
    evidence.newSettlements = Object.keys(sA).filter((k) => !(k in sB)).map((k) => ({ k, rs: sA[k]?.rs ?? null }));
    ck(`新結算收據標記 rs＝${EXPECT_RS}（本場實際使用的規則集）`, evidence.newSettlements.length === 1 && evidence.newSettlements[0].rs === EXPECT_RS, evidence.newSettlements);
  }

  // ── result: 「團隊決策回顧」 ──
  evidence.review = await page.evaluate(() => {
    const p = document.querySelector('[data-testid="team-review"]'), u = document.querySelector('[data-testid="team-review-unrecorded"]');
    if (!p) return { panel: null, unrecorded: !!u };
    p.scrollIntoView({ block: "center" }); const r = p.getBoundingClientRect();
    return { panel: { text: p.innerText.slice(0, 2000), rows: [...p.querySelectorAll('[data-testid^="team-review-row-"]')].map((n) => n.dataset.testid),
      notes: [...p.querySelectorAll('[data-testid^="team-review-note-"]')].map((n) => n.dataset.testid), w: r.width, left: r.left, overflow: p.scrollWidth > p.clientWidth + 1, vw: innerWidth }, unrecorded: !!u };
  });
  if (wantReview) {
    const P = evidence.review.panel;
    ck("賽後「團隊決策回顧」出現：7 列＋至少 1 則教練說明、沒有勝率字樣；這場有記錄（不是「本場未記錄」）", !!P && P.rows.length === 7 && P.notes.length > 0 && !/勝率|%/.test(P.text) && !evidence.review.unrecorded, P && { rows: P.rows.length, notes: P.notes });
    ck("回顧面板沒有水平溢出", !!P && !P.overflow, P && { w: P.w, left: P.left, vw: P.vw });
    await shot("04-team-review");
  } else {
    ck("旗標關閉：沒有團隊決策回顧，也沒有「本場未記錄」", evidence.review.panel === null && !evidence.review.unrecorded);
    await shot("04-result");
  }
  await byText("觀看重播");
  await wait(() => !!document.querySelector('[data-testid="replay-play-toggle"]'), 60000, "replay");
  ck("MOBA Replay 實際可開啟", true);
  await byText("關閉重播");
  await wait(() => !!document.querySelector('[data-testid="battle-result-continue"]'), 30000, "back from replay");
  ck("Replay 返回不重發獎", hash((await read())?.processedMatchTransactions) === hash(after?.processedMatchTransactions));
  await click('[data-testid="battle-result-continue"]');
  await wait(() => !!document.querySelector('[data-testid="home-mode-moba"]'), 60000, "home after result");
  await page.reload();
  await wait(() => !!document.querySelector('[data-testid="home-mode-moba"]'), 60000, "home after reload");
  ck("返回首頁及重新整理後正式交易不變（冪等）", hash((await read())?.processedMatchTransactions) === hash(after?.processedMatchTransactions));
  ck("流程中沒有頁面例外", evidence.pageErrors.length === 0, evidence.pageErrors.slice(0, 3));
} catch (e) {
  harnessError = String(e?.message ?? e);
  await shot("zz-harness-error").catch(() => {});
} finally {
  evidence.consoleErrorCount = evidence.consoleErrors.length;
  await browser.close().catch(() => {});
}
const pass = checks.filter((c) => c.ok).length;
const result = harnessError ? "HARNESS_FAIL" : pass === checks.length ? "PASS" : "FAIL";
fs.writeFileSync(path.join(OUT, "result.json"), JSON.stringify({ result, pass, of: checks.length, checks, harnessError, evidence }, null, 1));
console.log(`browser_check_bd_crossengine ${ENGINE} ${VIEW} expect=${EXPECT}: ${pass}/${checks.length}${harnessError ? ` harness: ${harnessError}` : ""} RESULT=${result}`);
process.exit(result === "PASS" ? 0 : result === "FAIL" ? 1 : 2);
