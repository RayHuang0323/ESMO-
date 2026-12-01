// ============================================================================
//  tools/s2ar/perf/perf_browser_s2ar.mjs — Sprint 2A Recovery browser perf/stability probe (copied from tools/v26r/perf/perf_browser_v26r.mjs; adds the TD-75 prep fix; the v26r file and its evidence stay unchanged): ONE run = one fresh headed Chrome + fresh profile.
//
//  Derived from the registered P2v2 tool (review/c1c2-release-closure-20261125/P2v2_事前登記.md; perf_browser_p2v2.mjs sha fb991969…).
//  Kept unchanged from P2v2: seeded mulberry32 Math.random installed with Page.addScriptToEvaluateOnNewDocument before the page's scripts;
//  the save is put in localStorage esmo.profile.v1 and the page re-navigated; flow = home → MOBA → matchmaking → Ban/Pick → load → battle →
//  watch 1x/2x/4x → quick finish → Replay cycles (open, play, GC while open, close, GC); the rAF sampler, Performance.getMetrics heap numbers,
//  jank = frames > 50 ms, and the metric names of P2v2 (segments.watchNx, replayCycles[], runPeakHeapMB, beforeReplay, quickFinishMs).
//  Added for v26 Readiness: CPU throttling, desktop/mobile emulation, optional V8 heap cap, time to first home screen, load-to-battle cost,
//  long tasks per phase, crash / OOM / WebGL-context-lost detection, the live ruleset actually played, and an explicit validity verdict.
//
//  Usage:
//    node tools/v26r/perf/perf_browser_v26r.mjs --label=BASE|CAND --url=<preview url> --out=<new json> --seed=<matchSeed>
//         --expect-ruleset=career.v20|career.v26 --save=<save json> --cdp-port=<port>
//         [--cpu=<rate, 1 = none>] [--viewport=desktop|mobile] [--heap-mb=<N>] [--quality=auto|low|medium|high] [--quick]
//  --quick = smoke only (5 s per watch speed, 1 Replay cycle of 5 s). It is recorded in the output and is never the default.
//  Exit: 0 PASS and valid, 1 PRODUCT_FAIL, 2 HARNESS_FAIL (incl. crash), 3 INVALID (harness PASS but a validity rule failed), 64 bad args.
//
//  Ordering inside a run (recorded in output.order):
//    1) Chrome opens the URL (harness), CDP domains enabled, seeded Math.random + instrumentation registered for every new document;
//    2) setup navigation: the app loads once, the save is written to localStorage (and esmo.quality.v1 if --quality is pinned);
//    3) emulation applied: device metrics (+ touch for mobile) and Emulation.setCPUThrottlingRate — i.e. after the page has loaded and
//       BEFORE the measured navigation and the match flow, so time-to-home and every later phase run under the same throttle;
//    4) HTTP cache cleared (Network.clearBrowserCache), measured navigation → time to first home screen; then the match flow.
//  The V8 heap cap needs a Chrome command-line flag. harness.mjs builds Chrome's argv itself, so this script wraps child_process.spawn
//  (module.syncBuiltinESMExports) to insert --js-flags=--max-old-space-size=N into the chrome.exe argv only; harness ownership/cleanup is
//  untouched (the proc is still a direct child of this Node process). The effective cap is verified in-page via performance.memory.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire, syncBuiltinESMExports } from "node:module";

const SCHEMA = "V26R.perfRun.v1";
const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);
const ROOT = path.resolve(HERE, "../../..");

// ---------------------------------------------------------------- args (unknown => refuse)
const usage = (msg) => { console.error(`perf_browser_s2ar: ${msg}`); process.exit(64); };
const KNOWN = new Set(["label", "url", "out", "seed", "cpu", "viewport", "heap-mb", "expect-ruleset", "save", "cdp-port", "quality", "quick", "scenario"]);
const A = {};
for (const raw of process.argv.slice(2)) {
  const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(raw);
  if (!m || !KNOWN.has(m[1])) usage(`unknown argument ${raw}`);
  if (m[1] in A) usage(`duplicate argument --${m[1]}`);
  if (m[1] === "quick") { if (m[2] !== undefined) usage("--quick takes no value"); A.quick = true; continue; }
  if (m[2] === undefined || m[2] === "") usage(`--${m[1]} needs a value`);
  A[m[1]] = m[2];
}
for (const k of ["label", "url", "out", "seed", "expect-ruleset", "save", "cdp-port"]) if (!(k in A)) usage(`--${k} is required`);
const LABEL = A.label;
if (!["BASE", "CAND"].includes(LABEL)) usage("--label must be BASE or CAND");
const APP = A.url;
if (!/^https?:\/\/[^\s]+\/$/.test(APP)) usage("--url must be an http(s) URL ending with / (e.g. http://127.0.0.1:5651/ESMO-/)");
const OUT = path.resolve(A.out);
if (fs.existsSync(OUT)) usage(`output already exists: ${OUT}`);
const MATCH_SEED = Number(A.seed);
if (!Number.isInteger(MATCH_SEED) || MATCH_SEED <= 0) usage("--seed must be a positive integer");
const CPU = A.cpu === undefined ? 1 : Number(A.cpu);
if (!Number.isFinite(CPU) || CPU < 1 || CPU > 20) usage("--cpu must be a number in [1, 20]");
const VIEWPORT = A.viewport ?? "desktop";
if (!["desktop", "mobile"].includes(VIEWPORT)) usage("--viewport must be desktop or mobile");
const HEAP_MB = A["heap-mb"] === undefined ? null : Number(A["heap-mb"]);
if (HEAP_MB !== null && (!Number.isInteger(HEAP_MB) || HEAP_MB < 128 || HEAP_MB > 16384)) usage("--heap-mb must be an integer in [128, 16384]");
const EXPECT = A["expect-ruleset"];
if (!["career.v20", "career.v26", "career.v27"].includes(EXPECT)) usage("--expect-ruleset must be career.v20, career.v26 or career.v27");
//  MOBA Foundation Recovery (2026-12-01, F″): the build identity each ruleset must come from — production (no banner) for career.v20,
//  the C2 owner preview for career.v26, the FR v27 preview (tools/fr/vite.v27-preview.config.mjs) for career.v27.
const EXPECT_BANNER = { "career.v20": null, "career.v26": "c2", "career.v27": "fr-v27" }[EXPECT];
//  --scenario (F″ prewarm items, contract 02 §2.4 item 4 / §6.3):
//    full          the standard flow (default; unchanged)
//    home20        measured navigation, then 20 s on the home screen (frames + long tasks); no match is started
//    prewarm-heap  standard flow up to "開始載入": wait for the det.v2 prewarm (CAND hook) or the same fixed time, GC, heap; then start the
//                  match only to read the ruleset actually played, and stop
//    immediate     the fastest automated path (no fixed pauses in prep / draft) to the battle; load-to-battle measured; then stop
const SCENARIO = A.scenario ?? "full";
if (!["full", "home20", "prewarm-heap", "immediate"].includes(SCENARIO)) usage("--scenario must be full, home20, prewarm-heap or immediate");
const SAVE_PATH = path.resolve(A.save);
if (!fs.existsSync(SAVE_PATH)) usage(`save not found: ${SAVE_PATH}`);
const CDP_PORT = Number(A["cdp-port"]);
if (!Number.isInteger(CDP_PORT) || CDP_PORT < 1024 || CDP_PORT > 65535) usage("--cdp-port must be an integer port");
const QUALITY = A.quality ?? "auto";
if (!["auto", "low", "medium", "high"].includes(QUALITY)) usage("--quality must be auto, low, medium or high");
const QUICK = A.quick === true;

const VIEWPORTS = {
  desktop: { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false, touch: false },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, touch: true },
};
const VP = VIEWPORTS[VIEWPORT];
const PARAMS = QUICK ? { watchSec: 5, replayCycles: 1, replaySec: 5 } : { watchSec: 20, replayCycles: 3, replaySec: 20 };
const SLOW = Math.max(1, CPU); // UI waits scale with the throttle; they are preconditions, not metrics
const TOTAL_TIMEOUT_MS = Math.round((QUICK ? 600_000 : 1_200_000) * SLOW);

// ---------------------------------------------------------------- spawn wrapper (only chrome.exe argv; records the argv either way)
const EXTRA_CHROME_ARGS = HEAP_MB ? [`--js-flags=--max-old-space-size=${HEAP_MB}`] : [];
let chromeLaunch = null;
{
  const require = createRequire(import.meta.url);
  const cp = require("node:child_process");
  const original = cp.spawn;
  cp.spawn = function spawnV26r(cmd, args, opts) {
    if (typeof cmd === "string" && /chrome\.exe$/i.test(cmd) && Array.isArray(args) && chromeLaunch === null) {
      const a = [...args];
      if (EXTRA_CHROME_ARGS.length) a.splice(a.length - 1, 0, ...EXTRA_CHROME_ARGS); // keep the URL last, as harness does
      chromeLaunch = { exe: cmd, args: a, injected: EXTRA_CHROME_ARGS };
      return original.call(this, cmd, a, opts);
    }
    return original.apply(this, arguments);
  };
  syncBuiltinESMExports();
}
const { runGate, HarnessError } = await import(pathToFileURL(path.join(ROOT, "tools/browser/harness.mjs")).href);
const { clickFpsDNative } = await import(pathToFileURL(path.join(ROOT, "tools/browser/fpsReplayUiProbe.mjs")).href);

// ---------------------------------------------------------------- helpers
const sha = (s) => createHash("sha256").update(s).digest("hex");
const VOLATILE = /(At|Ms|Time|time|ts|expires|stamp|nonce)$/;
const stable = (v) => JSON.stringify(v, (k, x) => (k && VOLATILE.test(k) ? undefined : x));
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))].toFixed(2); };
const git = (...a) => { const r = spawnSync("git", ["-C", ROOT, ...a], { encoding: "utf8", timeout: 30_000 }); return r.status === 0 ? r.stdout.trim() : null; };
const acOnline = () => { const r = spawnSync("powershell", ["-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus"], { encoding: "utf8", timeout: 30_000 }); return r.stdout ? r.stdout.trim() : null; };

const saveRaw = fs.readFileSync(SAVE_PATH, "utf8");
const save = JSON.parse(saveRaw);
const SEEDED_RANDOM = `(()=>{let a=${MATCH_SEED}>>>0;Math.random=function(){a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};})();`;
// Instrumentation for every new document: long tasks (buffered), WebGL context loss, trusted clicks, first visible home tile,
// first battle frame (battle DOM ready → two rAFs). The 50 ms checker stops once the battle frame is recorded.
const INSTRUMENT = `(()=>{if(window.__v26r)return;const R=window.__v26r={marks:{},lt:{count:0,total:0,max:0,list:[]},ltSupported:false,clicks:[],glContexts:0,glLost:0,glLostForced:0,glRestored:0,armBattle:false};
try{new PerformanceObserver(l=>{for(const e of l.getEntries()){R.lt.count++;R.lt.total+=e.duration;if(e.duration>R.lt.max)R.lt.max=e.duration;if(R.lt.list.length<50000)R.lt.list.push([e.startTime,e.duration]);}}).observe({type:'longtask',buffered:true});R.ltSupported=true;}catch(e){}
const gc0=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){const cv=this,c=gc0.call(cv,t,...a);
if(c&&/webgl/i.test(String(t))&&!cv.__v26rGl){cv.__v26rGl=1;R.glContexts++;
try{const ge=c.getExtension.bind(c);c.getExtension=function(n){const x=ge(n);if(x&&n==='WEBGL_lose_context'&&!x.__v26r){x.__v26r=1;const lc=x.loseContext.bind(x);x.loseContext=function(){cv.__v26rForced=true;return lc();};}return x;};}catch(e){}
cv.addEventListener('webglcontextlost',()=>{if(cv.__v26rForced)R.glLostForced++;else R.glLost++;});cv.addEventListener('webglcontextrestored',()=>{R.glRestored++;});}
return c;};
addEventListener('click',ev=>{const b=ev.target&&ev.target.closest?ev.target.closest('button,[data-testid]'):null;R.clicks.push({t:performance.now(),trusted:ev.isTrusted,testid:b&&b.dataset?b.dataset.testid||null:null,text:b?(b.innerText||'').slice(0,40):''});if(R.clicks.length>300)R.clicks.shift();},true);
const vis=s=>[...document.querySelectorAll(s)].some(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0;});
const iv=setInterval(()=>{if(R.marks.home==null&&vis('[data-testid="home-mode-moba"]'))R.marks.home=performance.now();
if(R.armBattle&&R.marks.battleDom==null&&document.querySelector('[data-testid="quick-finish-match"]')&&document.querySelector('canvas')&&document.querySelector('[data-testid="match-speed-1"]')){R.marks.battleDom=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>{R.marks.battleFrame=performance.now();clearInterval(iv);}));}},50);})();`;

const ev = {
  schema: SCHEMA, label: LABEL, app: APP, matchSeed: MATCH_SEED, quick: QUICK, params: PARAMS,
  condition: { viewport: VIEWPORT, viewportSpec: VP, cpuThrottleRate: CPU, heapMb: HEAP_MB, quality: QUALITY },
  expectRuleset: EXPECT, expectBanner: EXPECT_BANNER, scenario: SCENARIO, startedAt: new Date().toISOString(),
  tool: { file: path.relative(ROOT, SELF).replace(/\\/g, "/"), sha256: sha(fs.readFileSync(SELF)), node: process.version },
  repo: { root: ROOT.replace(/\\/g, "/"), head: git("rev-parse", "HEAD"), dirty: (git("status", "--porcelain") ?? "").split("\n").filter(Boolean), srcDirty: (git("status", "--porcelain", "--", "src") ?? "").split("\n").filter(Boolean) },
  save: { path: SAVE_PATH.replace(/\\/g, "/"), sha256: sha(saveRaw) },
  power: acOnline(), cdpPort: CDP_PORT,
  order: [], phase: "init", segments: {}, stages: [], picks: [], replayCycles: [], longTasks: {}, crash: null,
};
ev.timeouts = { totalMs: TOTAL_TIMEOUT_MS, uiScale: SLOW };
const stamp = (what) => ev.order.push({ what, at: new Date().toISOString() });
let chromeRef = null; // the harness CDP client (its consoleLines / pageErrors survive a renderer crash)

// Build id: entry script + index.html hash as served
try {
  const html = await (await fetch(APP)).text();
  ev.build = { indexHtmlSha256: sha(html), entryScripts: [...new Set(html.match(/\/assets\/[\w.-]+\.js/g) || [])], ownerPreviewBanner: /data-owner-preview="([^"]+)"/.exec(html)?.[1] ?? null };
} catch (e) { ev.build = { error: String(e?.message ?? e) }; }

const result = await runGate({
  name: `v26r perf ${LABEL} ${VIEWPORT} cpu${CPU}${HEAP_MB ? ` heap${HEAP_MB}` : ""} seed${MATCH_SEED}${QUICK ? " QUICK" : ""}`,
  externalUrl: APP, workspaceOnly: false, headless: false, cdpPort: CDP_PORT, timeoutMs: TOTAL_TIMEOUT_MS,
  async run({ chrome: rawChrome, ck, sleep }) {
    // ---- crash guard: any CDP call races against the renderer crash event (a crashed page never answers Runtime.evaluate)
    let crashReject;
    const crashP = new Promise((_, rej) => { crashReject = rej; });
    crashP.catch(() => {});
    chromeRef = rawChrome;
    rawChrome.on("Inspector.targetCrashed", () => {
      ev.crash = { crashed: true, phase: ev.phase, at: new Date().toISOString() };
      crashReject(new HarnessError(`renderer crashed (Inspector.targetCrashed) during ${ev.phase}`));
    });
    rawChrome.on("Inspector.detached", (p) => { ev.inspectorDetached = { reason: p?.reason ?? null, phase: ev.phase }; });
    const chrome = {
      ...rawChrome,
      send: (m, p, t) => Promise.race([rawChrome.send(m, p, t), crashP]),
      evaluate: (x) => Promise.race([rawChrome.evaluate(x), crashP]),
      navigate: (u) => Promise.race([rawChrome.navigate(u), crashP]),
    };
    const phase = (p) => { ev.phase = p; stamp(p); };

    const readGl = async () => { try { const g = await chrome.evaluate("const R=window.__v26r;return R?{contexts:R.glContexts,lost:R.glLost,lostForced:R.glLostForced,restored:R.glRestored}:null;"); if (g) ev.webgl = g; } catch { /* page may be gone */ } };
    const wait = async (qq, ms = 30_000) => {
      const end = Date.now() + ms * SLOW;
      while (Date.now() < end) { if (await chrome.evaluate(`return Boolean(${qq});`)) return; await sleep(250); }
      ev.timeoutBody = await chrome.evaluate("return document.body.innerText.slice(-3000);");
      await readGl();
      throw new HarnessError("UI precondition timeout " + qq);
    };
    const native = (selector) => clickFpsDNative({ chrome, sleep, selector });
    // Click the first VISIBLE enabled match (the home tiles exist twice: desktop grid + mobile rail; only one is laid out).
    const clickVisible = async (selector, { textIncludes = null } = {}) => {
      const found = await chrome.evaluate(`const list=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(b=>!b.disabled&&(${JSON.stringify(textIncludes)}===null||b.innerText.includes(${JSON.stringify(textIncludes)})));
        const b=list.find(b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0;})||list[0];if(!b)return false;b.dataset.v26rClick='1';return true;`);
      if (!found) throw new HarnessError(`UI action absent ${selector}${textIncludes ? " " + textIncludes : ""}`);
      try { await native('[data-v26r-click="1"]'); }
      finally { await chrome.evaluate(`document.querySelectorAll('[data-v26r-click]').forEach(e=>e.removeAttribute('data-v26r-click'));return true;`); }
    };
    const byText = (text) => clickVisible("button", { textIncludes: text });
    const read = () => chrome.evaluate("return JSON.parse(localStorage.getItem('esmo.profile.v1'));");
    const metrics = async () => {
      const m = await chrome.send("Performance.getMetrics");
      const g = (n) => m.metrics.find((x) => x.name === n)?.value ?? null;
      return { heapMB: +(g("JSHeapUsedSize") / 1048576).toFixed(1), totalMB: +(g("JSHeapTotalSize") / 1048576).toFixed(1), task: g("TaskDuration"), script: g("ScriptDuration"), nodes: g("Nodes") };
    };
    const gc = async () => { await chrome.send("HeapProfiler.collectGarbage"); await sleep(1500); return (await metrics()).heapMB; };
    // P2v2 sampler (unchanged)
    const sampler = `if(!window.__p2){window.__p2={f:[],lt:0,last:performance.now()};const loop=t=>{window.__p2.f.push(t-window.__p2.last);window.__p2.last=t;requestAnimationFrame(loop)};requestAnimationFrame(loop);try{new PerformanceObserver(l=>{for(const e of l.getEntries())window.__p2.lt+=e.duration}).observe({entryTypes:['longtask']})}catch(e){}}window.__p2.f=[];window.__p2.lt=0;return true;`;
    const take = async () => chrome.evaluate("const p=window.__p2;const r={f:p.f.slice(1),lt:p.lt};p.f=[];p.lt=0;return r;");
    const nowIn = () => chrome.evaluate("return performance.now();");
    const ltBetween = (a, b) => chrome.evaluate(`const L=window.__v26r.lt.list.filter(([s])=>s>=${a}&&s<=${b});return {count:L.length,totalMs:+L.reduce((x,[,d])=>x+d,0).toFixed(1),maxMs:+Math.max(0,...L.map(([,d])=>d)).toFixed(1)};`);
    const replayProbe = async () => {
      await chrome.evaluate(sampler);
      const m0 = await metrics(); const t0 = Date.now(); let peak = m0.heapMB;
      while (Date.now() - t0 < PARAMS.replaySec * 1000) { await sleep(500); peak = Math.max(peak, (await metrics()).heapMB); }
      const m1 = await metrics(); const wall = (Date.now() - t0) / 1000; const s = await take();
      return { frames: s.f.length, p50: q(s.f, 0.5), p95: q(s.f, 0.95), p99: q(s.f, 0.99), jank50: s.f.filter((x) => x > 50).length, longTaskMs: +s.lt.toFixed(1),
        peakHeapMB: Math.max(peak, m1.heapMB), heapAtEndMB: m1.heapMB, playSec: PARAMS.replaySec,
        cpuBusyPct: +(((m1.task - m0.task) / wall) * 100).toFixed(1), scriptPct: +(((m1.script - m0.script) / wall) * 100).toFixed(1) };
    };

    rawChrome.on("Page.javascriptDialogOpening", (d) => { ev.dialog = d.message; void rawChrome.send("Page.handleJavaScriptDialog", { accept: true }); });
    phase("cdp-setup");
    await chrome.send("Performance.enable"); await chrome.send("HeapProfiler.enable"); await chrome.send("Inspector.enable").catch(() => {});
    ev.browserLog = [];
    rawChrome.on("Log.entryAdded", (p) => { const e = p?.entry; if (e && (e.level === "error" || e.level === "warning") && ev.browserLog.length < 200) ev.browserLog.push({ level: e.level, source: e.source, text: String(e.text).slice(0, 300), phase: ev.phase }); });
    await chrome.send("Log.enable").catch(() => {});
    ev.browser = await chrome.send("Browser.getVersion").catch(() => null);
    ev.chromeLaunch = chromeLaunch;
    let runPeak = 0; const peakTick = async () => { const h = (await metrics()).heapMB; runPeak = Math.max(runPeak, h); return h; };
    await chrome.send("Page.enable");
    await chrome.send("Page.addScriptToEvaluateOnNewDocument", { source: SEEDED_RANDOM });
    await chrome.send("Page.addScriptToEvaluateOnNewDocument", { source: INSTRUMENT });
    ev.nativeEnv = await chrome.evaluate("return {innerWidth,innerHeight,dpr:devicePixelRatio,cores:navigator.hardwareConcurrency,deviceMemory:navigator.deviceMemory??null};");

    phase("setup-navigation");
    await chrome.navigate(APP);
    await chrome.evaluate(`localStorage.setItem('esmo.profile.v1',${JSON.stringify(JSON.stringify(save))});${QUALITY === "auto" ? "" : `localStorage.setItem('esmo.quality.v1',${JSON.stringify(QUALITY)});`}return true;`);

    phase("emulation");
    ev.emulation = {};
    await chrome.send("Emulation.setDeviceMetricsOverride", { width: VP.width, height: VP.height, deviceScaleFactor: VP.deviceScaleFactor, mobile: VP.mobile,
      screenOrientation: VP.mobile ? { type: "portraitPrimary", angle: 0 } : { type: "landscapePrimary", angle: 0 } });
    ev.emulation.deviceMetrics = true;
    await chrome.send("Emulation.setTouchEmulationEnabled", VP.touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    ev.emulation.touch = VP.touch;
    await chrome.send("Emulation.setCPUThrottlingRate", { rate: CPU });
    ev.emulation.cpuThrottleRate = CPU; ev.emulation.cpuThrottleAppliedAt = "after setup navigation, before measured navigation and match flow";
    try { await chrome.send("Network.clearBrowserCache"); ev.emulation.httpCacheCleared = true; } catch (e) { ev.emulation.httpCacheCleared = false; ev.emulation.cacheError = String(e?.message ?? e); }

    phase("measured-navigation");
    await chrome.evaluate("window.__v26rOldDocument=true;return true;");
    const navT0 = Date.now();
    await chrome.navigate(APP);
    await wait(`!window.__v26rOldDocument&&window.__v26r&&window.__v26r.marks.home!=null`, 60_000);
    ev.homeWallMs = Date.now() - navT0;
    await sleep(1000);
    ev.homeStable = await chrome.evaluate(`return [...document.querySelectorAll('[data-testid="home-mode-moba"]')].some(e=>e.getBoundingClientRect().width>0);`);
    ev.home = await chrome.evaluate(`const n=performance.getEntriesByType('navigation')[0]||{};return {homeMs:+window.__v26r.marks.home.toFixed(1),domContentLoadedMs:n.domContentLoadedEventEnd?+n.domContentLoadedEventEnd.toFixed(1):null,loadEventMs:n.loadEventEnd?+n.loadEventEnd.toFixed(1):null,transferKB:n.transferSize!=null?+(n.transferSize/1024).toFixed(1):null};`);
    ev.longTasks.home = await ltBetween(0, ev.home.homeMs);
    ev.env = await chrome.evaluate(`const pm=performance.memory||{};return {innerWidth,innerHeight,dpr:devicePixelRatio,coarse:matchMedia('(pointer: coarse)').matches,hoverNone:matchMedia('(hover: none)').matches,maxTouchPoints:navigator.maxTouchPoints,
      cores:navigator.hardwareConcurrency,deviceMemory:navigator.deviceMemory??null,jsHeapSizeLimitMB:pm.jsHeapSizeLimit?+(pm.jsHeapSizeLimit/1048576).toFixed(1):null,qualityPinned:localStorage.getItem('esmo.quality.v1'),
      longTaskSupported:window.__v26r.ltSupported,ownerPreview:document.querySelector('[data-owner-preview]')?.dataset.ownerPreview??null,hookC1:typeof window.__esmoC1==='object'&&window.__esmoC1!==null,hookC2:typeof window.__esmoC2==='object'&&window.__esmoC2!==null};`);
    // what detectQuality() would choose with these inputs (src/battle/quality.js); the game reads it when not pinned
    { const e = ev.env, c = e.cores ?? 4, m = e.deviceMemory ?? 4, w = e.innerWidth ?? 1280;
      ev.env.qualityAutoExpected = e.coarse && (w < 500 || c <= 4 || m <= 4) ? "low" : (e.coarse || w < 900 || c <= 4 || m <= 4) ? "medium" : "high"; }
    ev.seededRandomActive = await chrome.evaluate("return String(Math.random).includes('0x6D2B79F5')||String(Math.random).includes('1831565813');");
    ck("固定種子 Math.random 已在頁面腳本前安裝", ev.seededRandomActive === true);

    //  ---- F″ helpers (MOBA Foundation Recovery)
    const prewarmStatus = () => chrome.evaluate("try{const f=window.__esmoFrPrewarm;return typeof f==='function'?f():null;}catch(e){return {error:String(e)};}");
    const endEarly = async (why) => {
      phase("collect");
      await readGl();
      const R0 = await chrome.evaluate("const R=window.__v26r;return {count:R.lt.count,totalMs:+R.lt.total.toFixed(1),maxMs:+R.lt.max.toFixed(1)};");
      ev.longTasks.document = { count: R0.count, totalMs: R0.totalMs, maxMs: R0.maxMs };
      ev.pageErrors = rawChrome.pageErrors.length; ev.pageErrorSamples = rawChrome.pageErrors.slice(0, 5);
      ev.consoleErrors = rawChrome.consoleLines.filter((l) => l.startsWith("[error]")).slice(0, 10);
      ck("零產品例外", !rawChrome.pageErrors.length && !ev.consoleErrors.length);
      ev.scenarioEnd = why; phase("done");
    };
    if (SCENARIO === "home20") {
      phase("home20");
      await chrome.evaluate(sampler);
      const h0 = await nowIn(); await sleep(20_000); const h1 = await nowIn();
      const s0 = await take();
      ev.home20 = { sec: 20, frames: s0.f.length, p50: q(s0.f, 0.5), p95: q(s0.f, 0.95), jank50: s0.f.filter((x) => x > 50).length, samplerLongTaskMs: +s0.lt.toFixed(1), longTasks: await ltBetween(h0, h1), prewarm: await prewarmStatus() };
      ck("首頁 20 秒取樣完成", s0.f.length > 0);
      await endEarly("home20");
      return;
    }
    const FAST = SCENARIO === "immediate";   // no fixed pauses (UI preconditions still waited for)

    phase("prep");
    ev.prepAt = { mobaClickAt: await nowIn() };
    await clickVisible('[data-testid="home-mode-moba"]');
    await wait(`document.querySelector('[data-testid="prep-primary-action"]')`);
    //  TD-75（Sprint 2A Recovery）：輪詢讀到「可按」之後，clickVisible 再找時按鈕可能已經被畫面換掉（CPU 6× 下兩次重現）。
    //  按鈕消失時**不得**直接當成功：必須在逾時內確認畫面確實前進（進入選角、出現「進入 Ban/Pick」，或準備按鈕換成另一個狀態），否則仍是 HARNESS_FAIL。
    const PREP_STATE = `const b=document.querySelector('[data-testid="prep-primary-action"]');return b?{action:b.dataset.action,disabled:b.disabled,text:b.innerText}:null;`;
    const ADVANCED = (prev) => `const b=document.querySelector('[data-testid="prep-primary-action"]');
      if(document.querySelector('[data-testid="hero-picker"]')||document.querySelector('[data-testid="confirm-draft"]'))return 'draft';
      if([...document.querySelectorAll('button')].some(x=>!x.disabled&&x.innerText.includes('進入 Ban/Pick')))return 'enter-banpick';
      if(b&&(b.dataset.action!==${JSON.stringify(prev?.action ?? null)}||b.innerText!==${JSON.stringify(prev?.text ?? null)}))return 'prep-state:'+b.dataset.action;
      return null;`;
    const fastEnd = Date.now() + 15_000 * SLOW;   //  immediate: the same 15 s × SLOW budget as the standard 15 rounds of 1 s, without the fixed pause
    for (let n = 0; FAST ? Date.now() < fastEnd : n < 15 * SLOW; n++) {
      if (await chrome.evaluate(`return !!document.querySelector('[data-testid="hero-picker"]')||!!document.querySelector('[data-testid="confirm-draft"]');`)) break;
      const state = await chrome.evaluate(PREP_STATE);
      ev.stages.push(state);
      if (state && !state.disabled) {
        try { await clickVisible('[data-testid="prep-primary-action"]'); }
        catch (e) {
          if (!(e instanceof HarnessError) || !/UI action absent/.test(e.message)) throw e;
          let adv = null; const until = Date.now() + 10_000 * SLOW;
          while (Date.now() < until && !(adv = await chrome.evaluate(ADVANCED(state)))) await sleep(250);
          ev.stages.push({ clickRace: true, previous: state, advancedTo: adv });
          if (!adv) throw new HarnessError(`UI action absent [data-testid="prep-primary-action"] and the screen did not advance within ${10 * SLOW}s (previous ${state.action})`);
        }
      }
      await sleep(FAST ? 150 : 1000);
    }
    await wait(`[...document.querySelectorAll('button')].some(b=>!b.disabled&&b.innerText.includes('進入 Ban/Pick'))`);
    await byText("進入 Ban/Pick");

    phase("draft");
    const draftEnd = Date.now() + 120_000 * SLOW;
    while (Date.now() < draftEnd) {
      if (await chrome.evaluate(`const b=document.querySelector('[data-testid="confirm-draft"]');return b&&!b.disabled;`)) break;
      const hero = await chrome.evaluate(`const b=[...document.querySelectorAll('[data-testid="hero-choose"]')].find(b=>!b.disabled&&b.getBoundingClientRect().width>0);return b?.dataset.hero||null;`);
      if (hero) { ev.picks.push(hero); await clickVisible(`[data-testid="hero-choose"][data-hero="${hero}"]`); }
      await sleep(FAST ? 150 : 700);
    }
    ev.draftScreenSha = sha(await chrome.evaluate("return document.body.innerText.replace(/\\d{1,2}:\\d{2}/g,'');"));
    await wait(`document.querySelector('[data-testid="confirm-draft"]')&&!document.querySelector('[data-testid="confirm-draft"]').disabled`);
    await clickVisible('[data-testid="confirm-draft"]');
    await wait(`[...document.querySelectorAll('button')].some(b=>b.innerText.includes('開始載入'))`);

    //  matchmaking / draft period (where the det.v2 prewarm runs): long tasks from the MOBA tile click to here (info), prewarm status
    ev.prepAt.loadReadyAt = await nowIn();
    ev.longTasks.prep = await ltBetween(ev.prepAt.mobaClickAt, ev.prepAt.loadReadyAt);
    ev.prewarmAtLoad = await prewarmStatus();
    if (SCENARIO === "prewarm-heap") {
      phase("prewarm-heap");
      //  CAND: wait until the staged prewarm reports done (hook); BASE / no hook: the same fixed 8 s, so both sides idle the same way
      const until = Date.now() + 30_000 * SLOW; let st = ev.prewarmAtLoad;
      if (st && !st.error) { while (Date.now() < until && !(st = await prewarmStatus())?.done) await sleep(250); }
      else await sleep(8_000);
      ev.preBattle = { prewarm: st ?? null, rawMB: (await metrics()).heapMB, gcMB: await gc() };
    }
    phase("load-to-battle");
    await chrome.evaluate("window.__v26r.armBattle=true;return true;");
    const loadT0 = Date.now();
    await byText("開始載入");
    await wait(`document.querySelector('[data-testid="quick-finish-match"]')&&document.querySelector('canvas')&&document.querySelector('[data-testid="match-speed-1"]')`, 120_000);
    ev.loadToBattleWallMs = Date.now() - loadT0;
    await wait("window.__v26r.marks.battleFrame!=null", 30_000);
    ev.loadToBattle = await chrome.evaluate(`const R=window.__v26r;const c=[...R.clicks].reverse().find(c=>c.text.includes('開始載入'));return {clickAt:c?+c.t.toFixed(1):null,trustedClick:c?c.trusted:null,battleDomAt:+R.marks.battleDom.toFixed(1),battleFrameAt:+R.marks.battleFrame.toFixed(1),loadToBattleMs:c?+(R.marks.battleFrame-c.t).toFixed(1):null};`);
    if (ev.loadToBattle.clickAt != null) ev.longTasks.loadToBattle = await ltBetween(ev.loadToBattle.clickAt, ev.loadToBattle.battleFrameAt);

    const launched = await read(); const sess = launched.matchmaking?.session ?? null;
    ev.session = { sessionId: sess?.sessionId ?? null, seed: sess?.seed ?? sess?.setup?.seed ?? null };
    const cfg = sess?.activeMatch?.config ?? null;
    ev.matchConfigStableSha = sha(stable(cfg ?? sess?.activeMatch ?? sess));
    ev.matchSetupHash = cfg?.matchSetupHash ?? null;
    ev.ruleset = cfg?.ruleset ?? null;
    ev.rulesetSeen = { fromSave: { rulesetId: cfg?.ruleset?.rulesetId ?? null, simVersion: cfg?.ruleset?.simVersion ?? null, kind: cfg?.ruleset?.kind ?? null } };
    ev.rulesetSeen.fromHook = await chrome.evaluate(`try{const a=window.__esmoC1;if(!a)return null;const s=a.liveState?a.liveState():null;return s?{rulesetId:s.rulesetId,simVersion:s.simVersion,mathKernel:s.mathKernel??null,setupHash:s.setupHash??null}:{rulesetId:a.live?.rulesetId??null,simVersion:a.live?.simVersion??null};}catch(e){return {error:String(e&&e.message||e)};}`);
    ev.qualityAtBattle = await chrome.evaluate("return localStorage.getItem('esmo.quality.v1');");
    ck("正常配對與選角進入實際 MOBA 戰鬥", Boolean(ev.session.sessionId));
    ev.prewarmAtBattle = await prewarmStatus();
    if (SCENARIO === "prewarm-heap" || SCENARIO === "immediate") { await endEarly(SCENARIO); return; }
    await sleep(3000);

    phase("watch");
    const watchT0 = await nowIn();
    for (const r of [1, 2, 4]) {
      await clickVisible(`[data-testid="match-speed-${r}"]`);
      await chrome.evaluate(sampler);
      for (let i = 0; i < PARAMS.watchSec / 2; i++) { await sleep(2000); await peakTick(); }
      const s = await take();
      ev.segments["watch" + r + "x"] = { frames: s.f.length, p50: q(s.f, 0.5), p95: q(s.f, 0.95), jank50: s.f.filter((x) => x > 50).length, longTaskMs: +s.lt.toFixed(1), watchSec: PARAMS.watchSec };
    }
    ev.longTasks.watch = await ltBetween(watchT0, await nowIn());

    phase("quick-finish");
    const qfIn0 = await nowIn();
    const t0 = Date.now();
    await clickVisible('[data-testid="quick-finish-match"]');
    await wait(`document.querySelector('[data-testid="battle-result-continue"]')`, 300_000);
    ev.quickFinishMs = Date.now() - t0;
    ev.longTasks.quickFinish = await ltBetween(qfIn0, await nowIn());
    const after = await read();
    ck("結算新增唯一正式交易", Object.keys(after.processedMatchTransactions || {}).length === Object.keys(save.processedMatchTransactions || {}).length + 1);
    const newTx = Object.keys(after.processedMatchTransactions || {}).find((k) => !(k in (save.processedMatchTransactions || {})));
    ev.resultTx = newTx ? after.processedMatchTransactions[newTx] : null;
    ev.resultScreenSha = sha(await chrome.evaluate("return document.body.innerText;"));

    phase("replay");
    ev.beforeReplay = { rawMB: await peakTick(), gcMB: await gc() };
    for (let cycle = 1; cycle <= PARAMS.replayCycles; cycle++) {
      await byText("觀看重播"); await wait(`document.querySelector('[data-testid="replay-play-toggle"]')`);
      if (cycle === 1) ev.replayDurationText = await chrome.evaluate("const m=(document.body.innerText.match(/\\b\\d{1,2}:\\d{2}\\b/g)||[]);return m;");
      const probe = await replayProbe();
      const gcOpenMB = await gc();
      await byText("關閉重播"); await wait(`document.querySelector('[data-testid="battle-result-continue"]')`);
      const closedRawMB = (await metrics()).heapMB;
      const closedGcMB = await gc();
      ev.replayCycles.push({ cycle, ...probe, gcOpenMB, closedRawMB, closedGcMB });
    }
    phase("collect");
    ev.runPeakHeapMB = Math.max(runPeak, ...ev.replayCycles.map((c) => c.peakHeapMB));
    const R = await chrome.evaluate("const R=window.__v26r;return {count:R.lt.count,totalMs:+R.lt.total.toFixed(1),maxMs:+R.lt.max.toFixed(1)};");
    await readGl();
    ev.longTasks.document = { count: R.count, totalMs: R.totalMs, maxMs: R.maxMs };
    ev.pageErrors = rawChrome.pageErrors.length; ev.pageErrorSamples = rawChrome.pageErrors.slice(0, 5);
    ev.consoleErrors = rawChrome.consoleLines.filter((l) => l.startsWith("[error]")).slice(0, 10);
    ck("零產品例外", !rawChrome.pageErrors.length && !ev.consoleErrors.length);
    phase("done");
  },
});
ev.finishedAt = new Date().toISOString();
ev.elapsedMs = Date.parse(ev.finishedAt) - Date.parse(ev.startedAt);
ev.result = { verdict: result?.verdict ?? null, pass: result?.pass ?? null, fail: result?.fail ?? null, failurePhase: result?.failurePhase ?? null, cleanup: result?.evidence?.cleanup ?? null, pids: result?.evidence?.pids ?? null };

// ---------------------------------------------------------------- GPU / memory signals in the console (recorded even when the page died)
{
  const lines = chromeRef?.consoleLines ?? [];
  if (ev.pageErrors === undefined && chromeRef) { ev.pageErrors = chromeRef.pageErrors.length; ev.pageErrorSamples = chromeRef.pageErrors.slice(0, 5); }
  if (ev.consoleErrors === undefined && chromeRef) ev.consoleErrors = lines.filter((l) => l.startsWith("[error]")).slice(0, 10);
  ev.consoleLineCount = lines.length;
  // Context loss is judged by the per-canvas counter (involuntary = not preceded by WEBGL_lose_context.loseContext(), which three.js calls on dispose).
  // three.js also logs "THREE.WebGLRenderer: Context Lost." on every dispose, so that line is recorded as info only.
  ev.glContextLost = ev.webgl?.lost ?? null;
  ev.threeContextLostLogs = lines.filter((l) => /THREE.WebGLRenderer: Context Lost/.test(l)).length;
  const oom = /GL_OUT_OF_MEMORY|out of memory|Aw, Snap/i;
  ev.gpuMemorySignals = [...lines.filter((l) => oom.test(l)), ...(ev.browserLog ?? []).filter((e) => oom.test(e.text)).map((e) => `[${e.level}/${e.source}] ${e.text}`)].slice(0, 10);
}

// ---------------------------------------------------------------- flat metrics (the orchestrator reads only these)
{
  const c1 = ev.replayCycles[0], cl = ev.replayCycles[ev.replayCycles.length - 1], s = ev.segments;
  const jank = s.watch1x && s.watch2x && s.watch4x && c1 ? s.watch1x.jank50 + s.watch2x.jank50 + s.watch4x.jank50 + c1.jank50 : null;
  ev.metrics = {
    homeMs: ev.home?.homeMs ?? null, homeWallMs: ev.homeWallMs ?? null,
    loadToBattleMs: ev.loadToBattle?.loadToBattleMs ?? null, loadToBattleWallMs: ev.loadToBattleWallMs ?? null,
    quickFinishMs: ev.quickFinishMs ?? null,
    "watch1x.p95": s.watch1x?.p95 ?? null, "watch2x.p95": s.watch2x?.p95 ?? null, "watch4x.p95": s.watch4x?.p95 ?? null,
    "watch1x.p50": s.watch1x?.p50 ?? null, "watch2x.p50": s.watch2x?.p50 ?? null, "watch4x.p50": s.watch4x?.p50 ?? null,
    "replay1.p95": c1?.p95 ?? null, "replay1.p99": c1?.p99 ?? null, "replay1.peakHeapMB": c1?.peakHeapMB ?? null,
    "replay1.heapAtEndMB(preGC)": c1?.heapAtEndMB ?? null, "replay1.gcOpenMB(postGC)": c1?.gcOpenMB ?? null, "replay1.closedGcMB": c1?.closedGcMB ?? null,
    replayGrowthLastMinus1MB: ev.replayCycles.length >= 3 ? +(cl.closedGcMB - c1.closedGcMB).toFixed(1) : null,
    "jankTotal(>50ms)": jank, runPeakHeapMB: Number.isFinite(ev.runPeakHeapMB) ? ev.runPeakHeapMB : null,
    beforeReplayGcMB: ev.beforeReplay?.gcMB ?? null,
    "longTask.homeMs": ev.longTasks.home?.totalMs ?? null, "longTask.loadToBattleMs": ev.longTasks.loadToBattle?.totalMs ?? null,
    "longTask.watchMs": ev.longTasks.watch?.totalMs ?? null, "longTask.quickFinishMs": ev.longTasks.quickFinish?.totalMs ?? null,
    "longTask.maxMs": ev.longTasks.document?.maxMs ?? null,
    "home20.p95": ev.home20?.p95 ?? null, "home20.p50": ev.home20?.p50 ?? null, "home20.longTaskMs": ev.home20?.longTasks?.totalMs ?? null, "home20.longTaskMaxMs": ev.home20?.longTasks?.maxMs ?? null,
    "prep.longTaskMs": ev.longTasks.prep?.totalMs ?? null, "prep.longTaskMaxMs": ev.longTasks.prep?.maxMs ?? null,
    "preBattle.gcHeapMB": ev.preBattle?.gcMB ?? null, "prewarm.doneAtLoad": ev.prewarmAtLoad && !ev.prewarmAtLoad.error ? (ev.prewarmAtLoad.done ? 1 : 0) : null,
    pageErrors: ev.pageErrors ?? null, consoleErrors: Array.isArray(ev.consoleErrors) ? ev.consoleErrors.length : null,
  };
}

// ---------------------------------------------------------------- validity (INVALID ≠ product failure: the run cannot be used for comparison)
{
  const reasons = [];
  const seen = ev.rulesetSeen?.fromSave?.rulesetId ?? null;
  if (ev.result.verdict === "HARNESS_FAIL") reasons.push(`harness failure: ${ev.result.failurePhase}`);
  if (ev.crash) reasons.push(`renderer crashed during ${ev.crash.phase}`);
  if (ev.glContextLost) reasons.push(`WebGL context lost x${ev.glContextLost}`);
  if (ev.gpuMemorySignals.length) reasons.push("GPU/memory error lines in console");
  if (ev.seededRandomActive !== true) reasons.push("seeded Math.random not active");
  if (SCENARIO !== "home20" && seen !== EXPECT) reasons.push(`ruleset seen ${seen} != expected ${EXPECT}`);
  if ((ev.build?.ownerPreviewBanner ?? null) !== EXPECT_BANNER) reasons.push(`build banner ${ev.build?.ownerPreviewBanner ?? null} != expected ${EXPECT_BANNER} for ${EXPECT}`);
  if (SCENARIO === "home20" && !(ev.home20?.frames > 0)) reasons.push("home20 sample empty");
  const hook = ev.rulesetSeen?.fromHook;
  if (hook && !hook.error && hook.rulesetId !== seen) reasons.push(`preview hook ruleset ${hook.rulesetId} != save ruleset ${seen}`);
  if (LABEL === "BASE" && EXPECT === "career.v20" && (ev.env?.hookC1 || ev.env?.ownerPreview || ev.build?.ownerPreviewBanner)) reasons.push("BASE carries a preview hook/banner (not a production bundle)");
  if (ev.env && (ev.env.innerWidth !== VP.width || ev.env.innerHeight !== VP.height || Math.abs(ev.env.dpr - VP.deviceScaleFactor) > 0.01)) reasons.push(`viewport ${ev.env.innerWidth}x${ev.env.innerHeight}@${ev.env.dpr} != ${VP.width}x${VP.height}@${VP.deviceScaleFactor}`);
  if (ev.env && VP.touch && !ev.env.coarse) reasons.push("touch emulation did not make (pointer: coarse) match");
  if (ev.emulation?.cpuThrottleRate !== CPU) reasons.push("CPU throttling not applied");
  if (HEAP_MB && !(ev.env?.jsHeapSizeLimitMB != null && ev.env.jsHeapSizeLimitMB <= HEAP_MB + 256)) reasons.push(`heap cap not effective (jsHeapSizeLimit ${ev.env?.jsHeapSizeLimitMB} MB for --heap-mb=${HEAP_MB})`);
  if (!/Online/.test(ev.power ?? "")) reasons.push(`AC power not online (${ev.power})`);
  ev.validity = { valid: reasons.length === 0, reasons };
}
ev.identity = { sessionId: ev.session?.sessionId ?? null, seed: ev.session?.seed ?? null, config: ev.matchConfigStableSha ?? null, picks: ev.picks, length: ev.replayDurationText?.[0] ?? null };

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(ev, null, 2), { flag: "wx" });
console.log(`V26R_RUN label=${LABEL} viewport=${VIEWPORT} cpu=${CPU} heap=${HEAP_MB ?? "-"} quick=${QUICK} verdict=${ev.result.verdict} valid=${ev.validity.valid} ruleset=${ev.rulesetSeen?.fromSave?.rulesetId ?? null} home=${ev.metrics.homeMs} load=${ev.metrics.loadToBattleMs} qf=${ev.metrics.quickFinishMs} elapsed=${ev.elapsedMs}`);
if (!ev.validity.valid) console.log(`V26R_INVALID ${JSON.stringify(ev.validity.reasons)}`);
const code = ev.result.verdict === "HARNESS_FAIL" ? 2 : ev.result.verdict === "PRODUCT_FAIL" ? 1 : ev.validity.valid ? 0 : 3;
await new Promise((res) => { if (process.stdout.writableLength === 0) return res(); process.stdout.write("", res); });
process.exit(code);
