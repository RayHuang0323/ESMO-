#!/usr/bin/env node
// ============================================================================
//  tools/fr/browser_check_fr_resume_guard.mjs — MOBA Foundation Recovery: browser acceptance of the Sprint 2A Recovery
//  phase-0 resume guard (src/battle/moba/resumeRulesetGuard.js, AppShell.resumeActiveMatch) on a production build.
//
//    npm run build (or vite build --outDir <dir>), then
//    node tools/fr/browser_check_fr_resume_guard.mjs --dist=<built dir with index.html> --out=<new json> [--viewport=desktop|mobile]
//
//  The saves are built in Node with the REAL profileStore (same recipe as tools/check_s2ar_resume_guard.mjs §2): a new game, the MOBA
//  season, a fixture started from the competition and launched (matchmaking room → session), and the active match parked at phase
//  "banpick" with config.ruleset = the registered career.v20 object. Each case then writes ALL localStorage keys of that save into a
//  fresh isolated Chrome profile (never the Owner's Chrome) and drives the real UI:
//    fault    ruleset.rulesetId = "career.v999" (E1)      ⇒ home → resume ⇒ the notice is visible (the exact resumeRulesetMessage text),
//             no Ban/Pick, the session is voided (abandonMatchSession), settlements / transactions unchanged, the fixture is NOT
//             forfeited; then the competition hub shows "⚔️ 出賽" for the same fixture and pressing it reaches the MOBA lineup
//             (fixture restart), with a new launched session for that fixture.
//    simver   ruleset.simVersion = "moba-sim.v99" (E4)   ⇒ same notice and void.
//    normal   career.v20 as recorded                       ⇒ resume reaches Ban/Pick, no notice, the persisted ruleset stays on the session.
//    legacy   ruleset deleted (old save, E7)               ⇒ resume reaches Ban/Pick, no notice (the guard does not apply).
//  Every case: 0 page errors and 0 console errors. Exit: 0 PASS, 1 PRODUCT_FAIL, 2 HARNESS_FAIL.
//  chrome.evaluate strings contain no backticks.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DIST = arg("dist"), OUT = arg("out"), VIEWPORT = arg("viewport") ?? "desktop";
if (!DIST || !OUT || !fs.existsSync(path.join(DIST, "index.html"))) { console.error("usage: --dist=<built dir> --out=<new json> [--viewport=desktop|mobile]"); process.exit(2); }
if (fs.existsSync(OUT)) { console.error(`output already exists: ${OUT}`); process.exit(2); }
process.chdir(ROOT);
const PROFILE_KEY = "esmo.profile.v1";

// ── Node: build the base save with the real store ─────────────────────────────────────────────────────────────
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const sess = new Map();
globalThis.sessionStorage = { getItem: (k) => (sess.has(k) ? sess.get(k) : null), setItem: (k, v) => { sess.set(k, String(v)); }, removeItem: (k) => { sess.delete(k); }, key: (i) => [...sess.keys()][i] ?? null, get length() { return sess.size; } };
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const { useProfileStore } = await imp("src/platform/profileStore.js");
const { activeCompetitionOf, fixturesOfCompetition } = await imp("src/platform/competition/seasonState.js");
const { rulesetById } = await imp("src/platform/contracts/matchRuleset.js");
const G = await imp("src/battle/moba/resumeRulesetGuard.js");
const st = () => useProfileStore.getState();
const V20 = JSON.parse(JSON.stringify(rulesetById("career.v20")));
const profileBody = (obj) => { if (obj?.matchmaking) return obj; for (const k of ["data", "state", "profile", "payload"]) if (obj?.[k]?.matchmaking) return obj[k]; return null; };

st().startNewGame("standard");
st().ensureCompetitionSeason();
st().advanceDay(30);
const fixture = (() => { const c = st().competition; const a = activeCompetitionOf(c); const ids = new Set(fixturesOfCompetition(c, a?.id ?? null).map((f) => f.id)); return (st().competitionView().todayPending ?? []).find((f) => ids.has(f.id)) ?? null; })();
let launched = false;
if (fixture && st().startFixtureMatch(fixture.id).ok) {
  let now = Date.now();
  for (let i = 0; i < 8; i += 1) { st().pollMatchRoom(now); if (st().matchmakingView(now).state === "ready_check") break; now += 1000; }
  st().confirmMatchReady(now + 1000);
  for (let i = 0; i < 12; i += 1) { now += 1500; st().pollMatchRoom(now); if (st().matchRoomView(now).state === "confirmed") break; }
  launched = st().createMatchSession(now).ok && st().launchMatchSession(now + 1).ok;
}
const ctx = launched ? st().setActiveMatchContext({ phase: "banpick", config: { ruleset: V20 } }) : { ok: false };
const base = Object.fromEntries(store);
const baseBody = profileBody(JSON.parse(base[PROFILE_KEY] ?? "null"));
const report = { schema: "FR.browserResumeGuard.v1", dist: path.resolve(DIST), viewport: VIEWPORT, fixtureId: fixture?.id ?? null, setup: { launched, ctx: ctx.ok, ruleset: baseBody?.matchmaking?.session?.activeMatch?.config?.ruleset?.rulesetId ?? null }, cases: {}, checks: [] };
const save = () => fs.writeFileSync(OUT, JSON.stringify(report, null, 1));
const checks = report.checks;
let hck = null;   //  the harness ck (runGate counts PASS / PRODUCT_FAIL from it); set inside run
const ck = (label, ok, detail = "") => { if (hck) hck(label, !!ok); checks.push({ label, ok: !!ok, detail: String(detail).slice(0, 600) }); console.log(`${ok ? "PASS" : "FAIL"} ${label}${!ok && detail ? "　" + String(detail).slice(0, 400) : ""}`); };
ck("S0 Node 造出已出賽的賽程場次（banpick 階段、落盤 career.v20）", launched && ctx.ok && report.setup.ruleset === "career.v20", JSON.stringify(report.setup));
if (!launched || !ctx.ok) { save(); process.exit(2); }
const withRuleset = (mutate) => { const raw = JSON.parse(base[PROFILE_KEY]); mutate(profileBody(raw).matchmaking.session.activeMatch.config); return { ...base, [PROFILE_KEY]: JSON.stringify(raw) }; };
const CASES = {
  fault: withRuleset((c) => { c.ruleset.rulesetId = "career.v999"; }),
  simver: withRuleset((c) => { c.ruleset.simVersion = "moba-sim.v99"; }),
  normal: base,
  legacy: withRuleset((c) => { delete c.ruleset; }),
};
const MSG = { fault: G.resumeRulesetMessage({ rulesetId: "career.v999" }), simver: G.resumeRulesetMessage(V20) };

// ── preview server (own process) + harness Chrome (isolated profile) ───────────────────────────────────────────
const { runGate, finishGate, killProcessTree } = await imp("tools/browser/harness.mjs");
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.once("error", rej); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); }); });
const port = await freePort();
const preview = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort", "--outDir", path.resolve(DIST)], { stdio: "ignore", windowsHide: true });
const url = `http://127.0.0.1:${port}/ESMO-/`;
let up = false; for (let i = 0; i < 120 && !up; i++) { try { up = (await fetch(url)).ok; } catch { /* not yet */ } if (!up) await new Promise((r) => setTimeout(r, 500)); }
if (!up) { ck("S1 preview 伺服器啟動", false, url); save(); killProcessTree(preview.pid); process.exit(2); }

const J = (raw) => { const s = String(raw); for (const t of [s, s.replace(/^"|"$/g, "")]) { try { return JSON.parse(t); } catch { /* next */ } } return null; };
const result = await runGate({
  name: "FR resume guard (browser)",
  externalUrl: url,
  timeoutMs: 900000,
  async run({ chrome, sleep, ck: harnessCk }) {
    hck = harnessCk;
    const ev = async (body) => J(await chrome.evaluate(body));
    if (VIEWPORT === "mobile") await chrome.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const waitFor = async (expr, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev("return JSON.stringify(!!(" + expr + "));")) return true; await sleep(400); } return false; };
    const tidSel = (id) => "[data-testid=\"" + id + "\"]";
    const VIS = "const vis=(e)=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;};";
    const clickTid = (id) => ev(VIS + "const el=[...document.querySelectorAll('" + tidSel(id) + "')].find(vis);if(el)el.click();return JSON.stringify(!!el);");
    const clickText = (s) => ev(VIS + "const el=[...document.querySelectorAll('button')].filter(vis).find((b)=>(b.innerText||'').includes(" + JSON.stringify(s) + "));if(el)el.click();return JSON.stringify(!!el);");
    const bodyHas = (s) => "(document.body.innerText||'').includes(" + JSON.stringify(s) + ")";
    const disk = () => ev("const p=JSON.parse(localStorage.getItem('" + PROFILE_KEY + "')||'null');const b=p&&(p.matchmaking?p:(p.data||p.state||p.profile||p.payload));const mm=(b&&b.matchmaking)||{};const s=mm.session||null;" +
      "const fx=(b&&b.competitionByMode&&b.competitionByMode.moba&&b.competitionByMode.moba.fixtures)||(b&&b.competition&&b.competition.fixtures)||[];const f=fx.find((x)=>x.id===" + JSON.stringify(fixture.id) + ");" +
      "return JSON.stringify({session:s?{id:s.sessionId,status:s.status,reason:s.reason||null,fixtureId:(s.origin&&s.origin.fixtureId)||null,active:!!s.activeMatch,am:s.activeMatch?{status:s.activeMatch.status,phase:s.activeMatch.phase,rs:(s.activeMatch.config&&s.activeMatch.config.ruleset&&s.activeMatch.config.ruleset.rulesetId)||null}:null}:null," +
      "assignment:mm.fixtureAssignment?{fixtureId:mm.fixtureAssignment.fixtureId||(mm.fixtureAssignment.origin&&mm.fixtureAssignment.origin.fixtureId)||null,mode:mm.fixtureAssignment.mode||null}:null,settlements:Object.keys(mm.settlements||{}).length,tx:Object.keys((b&&b.processedMatchTransactions)||{}).length,fixtureStatus:f?f.status:null,fixtureResult:f?(f.result||null):null});");
    for (const [name, storage] of Object.entries(CASES)) {
      const row = report.cases[name] = { steps: [] };
      const pe0 = chrome.pageErrors.length, ce0 = chrome.consoleLines.filter((l) => l.startsWith("[error]")).length;
      //  inject: clear the origin's storage, write every key of the case save, reload (same isolated profile, one origin)
      await chrome.navigate(url);
      await waitFor("document.readyState==='complete'", 30000);
      await ev("localStorage.clear();sessionStorage.clear();const S=" + JSON.stringify(storage) + ";for(const k of Object.keys(S))localStorage.setItem(k,S[k]);return JSON.stringify(true);");
      await chrome.navigate(url);
      const homeOk = await waitFor("document.querySelector('" + tidSel("resume-active-match") + "')", 60000);
      row.before = await disk();
      row.viewport = await ev("return JSON.stringify({w:window.innerWidth,mq:window.matchMedia('(max-width: 480px)').matches});");
      if (VIEWPORT === "mobile") ck(`[${name}] 390px 版面真的生效（innerWidth 390、窄螢幕 media query 成立）`, row.viewport?.w === 390 && row.viewport?.mq === true, JSON.stringify(row.viewport));
      ck(`[${name}] 首頁出現「返回進行中的對戰」`, homeOk, JSON.stringify(row.before));
      if (!homeOk) continue;
      await clickTid("resume-active-match");
      const expectBlock = name === "fault" || name === "simver";
      if (expectBlock) {
        const shown = await waitFor(bodyHas(MSG[name]), 15000);
        row.after = await disk();
        row.noticeText = await ev("const b=[...document.querySelectorAll('button')].find((x)=>(x.innerText||'').includes('規則版本'));return JSON.stringify(b?b.innerText:null);");
        ck(`[${name}] 提示條出現且文字＝resumeRulesetMessage（不恢復、作廢、不計勝負、不自動棄權、可重新出賽）`, shown && (row.noticeText ?? "").includes(MSG[name]), row.noticeText);
        ck(`[${name}] 沒有進 Ban/Pick（停在首頁）`, !(await ev("return JSON.stringify(!!document.querySelector('" + tidSel("hero-grid") + "'));")) && !!(await ev("return JSON.stringify(!!document.querySelector('" + tidSel("home-world-time") + "'));")));
        ck(`[${name}] 場次已作廢（activeMatch.status＝abandoned）、原因＝守門原因 RESUME_RULESET_VOID_REASON`, row.after?.session?.am?.status === "abandoned" && row.after.session.reason === G.RESUME_RULESET_VOID_REASON, JSON.stringify(row.after?.session));
        ck(`[${name}] 重新整理後首頁不再出現「返回進行中的對戰」`, await (async () => { await chrome.navigate(url); await waitFor("document.querySelector('" + tidSel("home-world-time") + "')", 60000); await sleep(1500); return !(await ev("return JSON.stringify(!!document.querySelector('" + tidSel("resume-active-match") + "'));")); })());
        ck(`[${name}] 沒有結算、沒有交易（settlements／tx 不變）`, row.after?.settlements === row.before?.settlements && row.after?.tx === row.before?.tx, JSON.stringify({ b: [row.before?.settlements, row.before?.tx], a: [row.after?.settlements, row.after?.tx] }));
        ck(`[${name}] fixture 沒有被棄權、沒有結果`, row.after?.fixtureStatus !== "forfeited" && !row.after?.fixtureResult, JSON.stringify({ s: row.after?.fixtureStatus, r: row.after?.fixtureResult }));
        //  the notice is a button that dismisses itself
        await clickText("規則版本");
        ck(`[${name}] 點提示條可以關閉`, await waitFor("!" + bodyHas(MSG[name]), 5000));
        if (name === "fault") {
          //  fixture restart from the competition hub: dashboard tile → hub (MOBA tab) → "⚔️ 出賽" → MOBA lineup
          //  DashboardScreen: id "bracket" ⇒ onSeason ⇒ the competition hub (desktop mode card / utility; mobile sheet item)
          let toHub = null; for (const id of ["home-mode-bracket", "home-utility-bracket", "home-sheet-bracket"]) { if (await clickTid(id)) { toHub = id; break; } }
          let hub = await waitFor("document.querySelector('" + tidSel("competition-hub-tabs") + "')", 15000);
          row.hubVia = toHub;
          if (hub) await clickTid("competition-hub-tab-moba");
          const playVisible = hub && await waitFor("(()=>{" + VIS + "return [...document.querySelectorAll('button')].filter(vis).some((b)=>(b.innerText||'').includes('⚔️ 出賽'));})()", 15000);
          ck("[fault] 賽事中心對同一場顯示「⚔️ 出賽」（可以重新出賽，不是「返回比賽」）", playVisible, JSON.stringify({ hub, toHub }));
          if (playVisible) {
            await clickText("⚔️ 出賽");
            const lineup = await waitFor("document.querySelector('" + tidSel("prep-primary-action") + "')", 15000);
            row.restart = await disk();
            //  startFixtureMatch signs the assignment and opens the room; the MatchSession itself is created later in matchmaking (store flow)
            ck("[fault] 按「出賽」⇒ 進入 MOBA 賽前畫面，指派單指向同一場 fixture，作廢的舊場次不再掛著、沒有棄權", lineup && row.restart?.assignment?.fixtureId === fixture.id && (row.restart?.session == null || row.restart.session.id !== row.before?.session?.id || row.restart.session.am?.status !== "active") && row.restart?.fixtureStatus !== "forfeited",
              JSON.stringify({ lineup, a: row.restart?.assignment, s: row.restart?.session, f: row.restart?.fixtureStatus }));
          }
        }
      } else {
        const bp = await waitFor("document.querySelector('" + tidSel("hero-grid") + "')||document.querySelector('" + tidSel("draft-plan") + "')", 30000);
        row.after = await disk();
        const notice = await ev("return JSON.stringify(" + bodyHas("規則版本") + ");");
        ck(`[${name}] 恢復到 Ban/Pick、沒有守門提示`, bp && !notice, JSON.stringify({ bp, notice }));
        ck(`[${name}] 場次仍進行中、規則集照落盤（${name === "normal" ? "career.v20" : "沒有"}）`, row.after?.session?.active && row.after.session.am?.rs === (name === "normal" ? "career.v20" : null), JSON.stringify(row.after?.session));
      }
      const pe = chrome.pageErrors.slice(pe0), ce = chrome.consoleLines.filter((l) => l.startsWith("[error]")).slice(ce0);
      row.errors = { page: pe.slice(0, 5), console: ce.slice(0, 5) };
      ck(`[${name}] page error 0、console error 0`, pe.length === 0 && ce.length === 0, JSON.stringify(row.errors));
      save();
    }
  },
});
report.result = { verdict: result?.verdict ?? null, pass: result?.pass ?? null, fail: result?.fail ?? null, failurePhase: result?.failurePhase ?? null };
save();
try { killProcessTree(preview.pid); } catch { /* already gone */ }
console.log(`\nbrowser_check_fr_resume_guard（${VIEWPORT}）：${checks.filter((c) => c.ok).length}/${checks.length}　RESULT=${checks.every((c) => c.ok) && result?.verdict === "PASS" ? "PASS" : result?.verdict ?? "FAIL"}`);
await finishGate(result);
