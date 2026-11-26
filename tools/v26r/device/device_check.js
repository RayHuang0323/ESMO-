// ============================================================================
//  tools/v26r/device/device_check.js — the "v26 裝置檢測" page (2026-11-26). Built by vite.v26-device.config.mjs; never part of the game build.
//
//  快速檢查 = device info + Test A (math kernel) + Test B ×1 (v26 match).  完整檢查 = device info + A + B ×K (all expected matches) + Test C ×1.
//  Matches run in a Web Worker (match_worker.js); if the worker cannot start they run on the main thread in 40-tick chunks.
//  Expected values come from expected.json (gen_expected.mjs, Node). Automation hook: window.__v26device.run("quick" | "full") → result JSON.
//  Query params: ?auto=0 (do not start automatically) · ?runner=main (force main thread) · ?v26=<url> · ?prod=<url>
// ============================================================================
import expected from "./expected.json";
import { runMathKernel, mathInputs, MATH_FUNCTIONS } from "./device_math.js";
import { compareRun, runMatch } from "./device_runner.js";
import { SIMULATION_SEMANTICS_FINGERPRINTS } from "../../../src/platform/contracts/simulationVersion.js";

const BUILD = __V26D_BUILD__;
const V26_FINGERPRINT = "360474218ca774b9";
const SRC_FINGERPRINT = SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v26"] ?? null;
const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const now = () => performance.now();
const fmt = (n, d = 0) => (n == null || !Number.isFinite(n) ? "—" : n.toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => { const s = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

// ── device info ─────────────────────────────────────────────────────────────
function engineGuess(ua, touch) {
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  if (iOS) return { engine: "JavaScriptCore", family: "WebKit", note: "iPhone／iPad 上所有瀏覽器都用 Safari 的核心" };
  if (/Firefox\//.test(ua)) return { engine: "SpiderMonkey", family: "Gecko", note: "Firefox 的核心" };
  if (/Chrome\/|Chromium|Edg\/|SamsungBrowser|OPR\//.test(ua)) return { engine: "V8", family: "Blink", note: "和電腦版 Chrome 同一種核心" };
  if (/Safari\//.test(ua)) return { engine: "JavaScriptCore", family: "WebKit", note: "Safari 的核心" };
  return { engine: "unknown", family: "unknown", note: "認不出來" };
}
function osGuess(ua, touch) {
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Linux/.test(ua)) return "Linux";
  return "未知系統";
}
function browserGuess(ua) {
  if (/ Line\//i.test(ua)) return "LINE 內建瀏覽器";
  if (/FBAN|FBAV/.test(ua)) return "Facebook 內建瀏覽器";
  if (/SamsungBrowser/.test(ua)) return "Samsung 網際網路";
  if (/Edg(A|iOS)?\//.test(ua)) return "Edge";
  if (/CriOS/.test(ua)) return "Chrome（iOS）";
  if (/FxiOS/.test(ua)) return "Firefox（iOS）";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/HeadlessChrome/.test(ua)) return "Chrome（無畫面測試）";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "未知瀏覽器";
}
function webglInfo() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
    if (!gl) return { available: false };
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const info = { available: true, version: gl.getParameter(gl.VERSION),
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), unmasked: !!ext };
    try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* informational only */ }
    return info;
  } catch (e) { return { available: false, error: String(e?.message ?? e) }; }
}
function deviceInfo() {
  const ua = navigator.userAgent, touch = navigator.maxTouchPoints || 0;
  const g = engineGuess(ua, touch);
  return {
    userAgent: ua, platform: navigator.userAgentData?.platform ?? navigator.platform ?? null, mobile: navigator.userAgentData?.mobile ?? null,
    os: osGuess(ua, touch), browser: browserGuess(ua), engineGuess: g.engine, engineFamily: g.family, engineNote: g.note,
    screen: `${screen.width}x${screen.height}`, viewport: `${innerWidth}x${innerHeight}`, devicePixelRatio: devicePixelRatio,
    hardwareConcurrency: navigator.hardwareConcurrency ?? null, deviceMemoryGB: navigator.deviceMemory ?? null, maxTouchPoints: touch,
    language: navigator.language ?? null, secureContext: !!window.isSecureContext, workerSupported: typeof Worker !== "undefined",
    webgl: webglInfo(),
  };
}

// ── UI helpers ──────────────────────────────────────────────────────────────
function setVerdict(kind, icon, title, desc) {
  const v = $("verdict"); v.className = `card verdict ${kind}`;
  $("verdict-icon").textContent = icon; $("verdict-title").textContent = title; $("verdict-desc").textContent = desc;
}
function setProgress(frac, step) {
  const p = Math.max(0, Math.min(100, Math.round(frac * 100)));
  $("bar-fill").style.width = `${p}%`; $("bar").setAttribute("aria-valuenow", String(p));
  $("bar-pct").textContent = `${p}%`; if (step != null) $("bar-step").textContent = step;
}
function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200); }
const okIcon = (ok) => (ok === true ? "✅" : ok === false ? "❌" : "⚠️");
function kv(el, obj) {
  el.innerHTML = "";
  for (const [k, v] of Object.entries(obj)) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd"); dd.textContent = v == null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
    el.append(dt, dd);
  }
}

// ── match runner (worker, else main thread) ─────────────────────────────────
let worker = null, workerState = Q.get("runner") === "main" ? "forced-main" : "unknown", workerError = null, msgSeq = 0;
async function getWorker() {
  if (workerState === "forced-main" || workerState === "failed") return null;
  if (worker) return worker;
  try {
    const w = new Worker(new URL("./match_worker.js", import.meta.url), { type: "module" });
    const ready = await new Promise((res) => {
      const to = setTimeout(() => { cleanup(); res("timeout"); }, 20000);
      const onMsg = (ev) => { if (ev.data?.type === "ready") { cleanup(); res("ready"); } };
      const onErr = (ev) => { cleanup(); res(`error: ${ev?.message ?? "worker failed to load"}`); };
      const cleanup = () => { clearTimeout(to); w.removeEventListener("message", onMsg); w.removeEventListener("error", onErr); };
      w.addEventListener("message", onMsg); w.addEventListener("error", onErr);
    });
    if (ready !== "ready") { try { w.terminate(); } catch { /* already gone */ } workerState = "failed"; workerError = ready; return null; }
    worker = w; workerState = "worker"; return w;
  } catch (e) { workerState = "failed"; workerError = String(e?.message ?? e); return null; }
}
function runInWorker(w, setupJson, onProgress) {
  return new Promise((resolve, reject) => {
    const id = ++msgSeq;
    const onMsg = (ev) => {
      const m = ev.data; if (!m || m.id !== id) return;
      if (m.type === "progress") onProgress?.(m);
      else if (m.type === "done") { cleanup(); resolve(m.result); }
      else if (m.type === "error") { cleanup(); reject(new Error(m.error)); }
    };
    const onErr = (ev) => { cleanup(); reject(new Error(`worker crashed: ${ev?.message ?? "unknown"}`)); };
    const cleanup = () => { w.removeEventListener("message", onMsg); w.removeEventListener("error", onErr); };
    w.addEventListener("message", onMsg); w.addEventListener("error", onErr);
    w.postMessage({ id, setupJson });
  });
}
async function runOneMatch(setupJson, onProgress) {
  const w = await getWorker();
  if (w) return { via: "worker", result: await runInWorker(w, setupJson, onProgress) };
  return { via: "main", result: await runMatch(setupJson, { onProgress, yieldFn: () => sleep(0) }) };
}

// ── the checks ──────────────────────────────────────────────────────────────
let state = "idle", lastResult = null, wakeLock = null;

function testA() {
  const inputs = mathInputs();
  const t0 = now(); const det = runMathKernel("det", inputs); const t1 = now(); const nat = runMathKernel("native", inputs); const t2 = now();
  const E = expected.math;
  const detFns = Object.fromEntries(MATH_FUNCTIONS.map((f) => [f, { expected: E.det.functions[f], actual: det.functions[f], ok: E.det.functions[f] === det.functions[f] }]));
  const natFns = Object.fromEntries(MATH_FUNCTIONS.map((f) => [f, { expected: E.nativeV8.functions[f], actual: nat.functions[f], ok: E.nativeV8.functions[f] === nat.functions[f] }]));
  return {
    v26: { ok: det.overall === E.det.overall && det.evals === E.det.evals, expected: E.det.overall, actual: det.overall, evals: det.evals, ms: Math.round(t1 - t0), functions: detFns },
    nativeReference: { sameAsNodeV8: nat.overall === E.nativeV8.overall, expected: E.nativeV8.overall, actual: nat.overall, ms: Math.round(t2 - t1),
      matchesKnown: (E.nativeKnown ?? []).filter((k) => k.hash === nat.overall).map((k) => k.label),
      differentFunctions: MATH_FUNCTIONS.filter((f) => !natFns[f].ok), functions: natFns },
  };
}
function renderA(A) {
  $("st-math").textContent = okIcon(A.v26.ok);
  $("math-summary").textContent = A.v26.ok
    ? `v26 的數學和電腦逐位元相同（${fmt(A.v26.evals)} 次計算全部一致）。`
    : `v26 的數學和電腦不同！這是重要發現，請把結果傳回來。`;
  const n = $("math-native"); n.hidden = false;
  const NR = A.nativeReference;
  n.textContent = NR.sameAsNodeV8
    ? "ℹ️ 參考：這支手機「內建的數學」也和電腦的參考答案相同。"
    : `ℹ️ 參考：這支手機「內建的數學」和電腦的參考答案有 ${NR.differentFunctions.length} 項不同（${NR.differentFunctions.join("、")}）`
      + (NR.matchesKnown.length ? `，但和「${NR.matchesKnown.join("、")}」相同。` : "，也不同於已知的其他瀏覽器。")
      + "不同瀏覽器、不同版本的內建數學本來就可能差在最後一位小數，這就是目前正式版（用內建數學）在不同裝置上可能算出不同比賽結果的原因；v26 改用自己的一套數學，所以不受影響。";
  $("math-detail").textContent = JSON.stringify(A, null, 1);
}

function matchLabel(m, i) { return `第 ${i + 1} 場（seed ${m.seed}，${m.blue} 對 ${m.red}）`; }
function summarizeRun(exp, run, via) {
  const cmp = compareRun(exp, run);
  return { id: exp.id, seed: exp.seed, blue: exp.blue, red: exp.red, rulesetId: exp.rulesetId, setupHash: exp.setupHash, via, ok: cmp.ok, firstDifferentTick: cmp.firstDifferentTick,
    expected: { ticks: exp.ticks, winner: exp.winner, endT: exp.endT, final: exp.final, chain: exp.chain, kernel: exp.kernel },
    actual: { ticks: run.ticks, winner: run.winner, endT: run.endT, final: run.final, chain: run.chain, kernel: run.kernel },
    timing: { msPerTickMedian: run.timing.msPerTickMedian, wallSec: run.timing.wallMs / 1000, simSec: run.timing.simMs / 1000, digestSec: run.timing.digestMs / 1000, assembleMs: run.timing.assembleMs } };
}
const winnerText = (w) => (w === "blue" ? "藍方勝" : w === "red" ? "紅方勝" : String(w));

function renderB(rows, planned) {
  const list = $("match-list"); list.innerHTML = "";
  rows.forEach((r, i) => {
    const li = document.createElement("li");
    const s = document.createElement("span"); s.className = "status"; s.textContent = r.error ? "⚠️" : okIcon(r.ok);
    const t = document.createElement("span"); t.className = "grow";
    t.textContent = r.error ? `${matchLabel(r, i)}：沒有跑完（${r.error.slice(0, 80)}）`
      : r.ok ? `${matchLabel(r, i)}：完全相同（${fmt(r.actual.ticks)} 回合，${winnerText(r.actual.winner)}）`
        : `${matchLabel(r, i)}：不同！${r.firstDifferentTick >= 0 ? `從第 ${fmt(r.firstDifferentTick)} 回合開始` : ""}（電腦 ${winnerText(r.expected.winner)}／手機 ${winnerText(r.actual.winner)}）`;
    li.append(s, t); list.append(li);
  });
  const done = rows.filter((r) => !r.error), allOk = done.length === planned && done.every((r) => r.ok);
  const anyBad = done.some((r) => !r.ok);
  $("st-match").textContent = anyBad ? "❌" : allOk ? "✅" : rows.length < planned ? "⏳" : "⚠️";
  $("match-summary").textContent = anyBad ? "有比賽和電腦算出來不一樣，請把結果傳回來。"
    : allOk ? `${planned} 場比賽每一個回合都和電腦一模一樣。` : `已完成 ${done.length}／${planned} 場。`;
  $("match-detail").textContent = JSON.stringify(rows, null, 1);
}
function speedOf(rows) {
  const ms = median(rows.filter((r) => !r.error).map((r) => r.timing.msPerTickMedian));
  const ref = expected.reference.msPerTickMedian;
  if (ms == null || !ref) return null;
  const ratio = ms / ref;
  const rating = ratio <= 1.5 ? { level: 1, icon: "🚀", text: "和電腦差不多快" } : ratio <= 3 ? { level: 2, icon: "✅", text: "很順" }
    : ratio <= 6 ? { level: 3, icon: "🙂", text: "可以接受" } : ratio <= 12 ? { level: 4, icon: "⚠️", text: "偏慢" } : { level: 5, icon: "🐢", text: "很慢" };
  const r0 = rows.find((r) => !r.error);
  return { msPerTick: ms, referenceMsPerTick: ref, ratio, rating, firstMatchWallSec: r0?.timing.wallSec ?? null, firstMatchSimSec: r0?.timing.simSec ?? null, ticks: r0?.actual.ticks ?? null };
}
function renderSpeed(S) {
  if (!S) { $("st-speed").textContent = "⬜"; return; }
  $("st-speed").textContent = S.rating.icon;
  $("speed-summary").innerHTML = "";
  const big = document.createElement("div"); big.className = "speed-num"; big.textContent = S.rating.text;
  const p = document.createElement("div");
  p.textContent = `比電腦慢約 ${fmt(S.ratio, 1)} 倍。一整場比賽（${fmt(S.ticks)} 回合）的純模擬約 ${fmt(S.firstMatchSimSec, 1)} 秒（含逐回合檢查共 ${fmt(S.firstMatchWallSec, 1)} 秒）。`;
  $("speed-summary").append(big, p);
  $("speed-detail").textContent = JSON.stringify(S, null, 1);
}
function renderC(rows) {
  const card = $("card-native"); card.hidden = false;
  const r = rows[0];
  if (!r) return;
  if (r.error) { $("st-native").textContent = "⚠️"; $("native-summary").textContent = `參考項目沒有跑完（${r.error.slice(0, 80)}）。不影響結論。`; }
  else if (r.ok) { $("st-native").textContent = "ℹ️"; $("native-summary").textContent = "參考：用舊算法跑出來也和電腦相同。這支手機上，目前正式版的結果應該和電腦一致。"; }
  else { $("st-native").textContent = "ℹ️"; $("native-summary").textContent = `參考：用舊算法跑出來和電腦不同${r.firstDifferentTick >= 0 ? `（從第 ${fmt(r.firstDifferentTick)} 回合開始）` : ""}。這正是 v26 要解決的問題；上面 v26 的結果才是結論。`; }
  $("native-detail").textContent = JSON.stringify(rows, null, 1);
}

function buildResult(mode, device, A, B, C, startedAt, error) {
  const plannedB = mode === "full" ? expected.matches.length : 1;
  const bDone = B.filter((r) => !r.error);
  const v26Checks = [A?.v26.ok ?? null, ...B.map((r) => (r.error ? null : r.ok))];
  const anyFail = v26Checks.some((x) => x === false);
  const complete = !error && A != null && bDone.length === plannedB && v26Checks.every((x) => x === true);
  const verdict = anyFail ? "DIFFERENT" : complete ? "ALL_IDENTICAL" : "INCOMPLETE";
  const strip = (r) => ({ ...r });
  return {
    schema: "V26DeviceCheckResult.v1", verdict, mode, startedAt, finishedAt: new Date().toISOString(), error: error ?? null,
    build: { head: BUILD.head, srcDirty: BUILD.srcDirty, builtAt: BUILD.builtAt, simVersion: "moba-sim.v26", fingerprint: V26_FINGERPRINT,
      srcFingerprint: SRC_FINGERPRINT, expectedHead: expected.head, expectedContentHash: expected.contentHash, page: location.href.split("?")[0] },
    runner: { mode: workerState, workerError },
    device,
    tests: {
      A_math: A ? { ok: A.v26.ok, expected: A.v26.expected, actual: A.v26.actual, evals: A.v26.evals, ms: A.v26.ms,
        badFunctions: MATH_FUNCTIONS.filter((f) => !A.v26.functions[f].ok),
        nativeReference: { sameAsNodeV8: A.nativeReference.sameAsNodeV8, expected: A.nativeReference.expected, actual: A.nativeReference.actual,
          differentFunctions: A.nativeReference.differentFunctions, matchesKnown: A.nativeReference.matchesKnown } } : null,
      B_v26Matches: { planned: plannedB, rows: B.map(strip) },
      C_nativeReference: mode === "full" ? { informational: true, rows: C.map(strip) } : null,
    },
    speed: speedOf(B),
  };
}

async function run(mode = "quick") {
  if (state === "running") throw new Error("already running");
  state = "running"; lastResult = null;
  $("btn-quick").disabled = true; $("btn-full").disabled = true; $("btn-copy").disabled = true; $("btn-download").disabled = true;
  $("match-list").innerHTML = ""; $("card-native").hidden = true; $("st-math").textContent = "⏳"; $("st-match").textContent = "⬜"; $("st-speed").textContent = "⬜";
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { wakeLock = null; }
  const startedAt = new Date().toISOString();
  const bItems = mode === "full" ? expected.matches : expected.matches.slice(0, 1);
  const cItems = mode === "full" ? expected.nativeMatches.slice(0, 1) : [];
  const steps = 1 + bItems.length + cItems.length;
  const MATH_W = 150, weights = [MATH_W, ...bItems.map((m) => m.ticks), ...cItems.map((m) => m.ticks)], total = weights.reduce((a, b) => a + b, 0);
  let doneW = 0;
  const device = deviceInfo();
  let A = null; const B = [], C = []; let error = null;
  setVerdict("run", "⏳", mode === "full" ? "完整檢查進行中…" : "快速檢查進行中…", "請保持這個畫面開著，不要切到別的 App。");
  try {
    setProgress(0, `第 1 步／共 ${steps} 步：檢查數學核心`);
    await sleep(50);
    A = testA(); renderA(A); doneW += MATH_W; setProgress(doneW / total);
    let stepNo = 1;
    const runList = async (list, sink, render, label) => {
      for (let i = 0; i < list.length; i++) {
        const m = list[i]; stepNo++;
        const stepText = (ticks) => `第 ${stepNo} 步／共 ${steps} 步：${label}第 ${i + 1} 場（${fmt(ticks)}／${fmt(m.ticks)} 回合）`;
        setProgress(doneW / total, stepText(0));
        try {
          const { via, result } = await runOneMatch(m.setupJson, (p) => setProgress((doneW + Math.min(p.ticks, m.ticks)) / total, stepText(p.ticks)));
          sink.push(summarizeRun(m, result, via));
        } catch (e) {
          sink.push({ id: m.id, seed: m.seed, blue: m.blue, red: m.red, rulesetId: m.rulesetId, error: String(e?.message ?? e).slice(0, 400) });
        }
        doneW += m.ticks; setProgress(doneW / total); render(sink);
      }
    };
    await runList(bItems, B, (rows) => { renderB(rows, bItems.length); renderSpeed(speedOf(rows)); }, "模擬 v26 比賽 ");
    if (cItems.length) await runList(cItems, C, renderC, "參考：舊算法比賽 ");
  } catch (e) { error = String(e?.message ?? e); }
  const R = buildResult(mode, device, A, B, C, startedAt, error);
  lastResult = R;
  if (R.verdict === "ALL_IDENTICAL") setVerdict("ok", "✅", "全部一致", `這支裝置跑 v26，結果和電腦一模一樣。速度：${R.speed?.rating.text ?? "—"}。`);
  else if (R.verdict === "DIFFERENT") setVerdict("bad", "❌", "有差異", "這支裝置算出來的結果和電腦不一樣。請按下面「複製結果」傳回來。");
  else setVerdict("warn", "⚠️", "未完成", error ? `檢查中途出錯：${error.slice(0, 120)}` : "有項目沒有跑完。可以再按一次檢查；仍不行請把結果傳回來。");
  setProgress(1, R.verdict === "INCOMPLETE" ? "已停止" : "完成");
  $("result-text").value = JSON.stringify(R, null, 1);
  $("btn-copy").disabled = false; $("btn-download").disabled = false; $("btn-quick").disabled = false; $("btn-full").disabled = false;
  try { await wakeLock?.release(); } catch { /* ignore */ }
  state = "done";
  return R;
}

// ── copy / download ─────────────────────────────────────────────────────────
async function copyResult() {
  if (!lastResult) return;
  const text = JSON.stringify(lastResult);
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); toast("已複製 ✅"); return; }
  } catch { /* fall through to the legacy path */ }
  const ta = $("result-text"); ta.value = text; ta.closest("details").open = true; ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand("copy"); } catch { ok = false; }
  toast(ok ? "已複製 ✅" : "請長按下面的文字框，全選後複製");
}
function downloadResult() {
  if (!lastResult) return;
  const d = new Date(), pad = (n) => String(n).padStart(2, "0");
  const name = `v26-device-${(lastResult.device.os || "device").replace(/\W+/g, "")}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(lastResult, null, 1)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ── boot ────────────────────────────────────────────────────────────────────
function boot() {
  const dev = deviceInfo();
  $("device-summary").textContent = `${dev.os} · ${dev.browser} · 核心 ${dev.engineGuess}（${dev.engineNote}）`;
  kv($("device-kv"), {
    "userAgent": dev.userAgent, "platform": dev.platform, "螢幕": `${dev.screen}（視窗 ${dev.viewport}，DPR ${dev.devicePixelRatio}）`,
    "CPU 核心數": dev.hardwareConcurrency, "記憶體（約）": dev.deviceMemoryGB != null ? `${dev.deviceMemoryGB} GB` : "瀏覽器不提供",
    "WebGL 廠商": dev.webgl.vendor ?? (dev.webgl.available ? "—" : "不支援"), "WebGL 顯示晶片": dev.webgl.renderer ?? "—",
    "JS 引擎（推測）": `${dev.engineGuess} / ${dev.engineFamily}`, "Web Worker": dev.workerSupported ? "支援" : "不支援", "安全連線": dev.secureContext ? "是" : "否（http）",
  });
  const host = location.hostname || "127.0.0.1", proto = location.protocol === "https:" ? "https:" : "http:";
  $("link-v26").href = Q.get("v26") || `${proto}//${host}:5653/ESMO-/`;
  $("link-prod").href = Q.get("prod") || `${proto}//${host}:5654/ESMO-/`;
  const warn = [];
  if (SRC_FINGERPRINT !== V26_FINGERPRINT || expected.fingerprint !== V26_FINGERPRINT) warn.push(`⚠ 指紋不符（src ${SRC_FINGERPRINT}／expected ${expected.fingerprint}）`);
  if (BUILD.head && expected.head && BUILD.head !== expected.head) warn.push(`⚠ expected.json 由 ${expected.head.slice(0, 8)} 產生`);
  if (BUILD.srcDirty) warn.push("⚠ 建置時 src 有未提交的變更");
  $("footer").textContent = `build ${String(BUILD.head ?? "?").slice(0, 8)} · moba-sim.v26 ${V26_FINGERPRINT} · expected ${expected.contentHash} · 電腦參考 ${fmt(expected.reference.msPerTickMedian, 2)} ms／回合 ${warn.join(" ")}`;
  $("btn-quick").addEventListener("click", () => { run("quick").catch(() => {}); });
  $("btn-full").addEventListener("click", () => { run("full").catch(() => {}); });
  $("btn-copy").addEventListener("click", copyResult);
  $("btn-download").addEventListener("click", downloadResult);
  window.__v26device = { run, get result() { return lastResult; }, get state() { return state; }, expectedContentHash: expected.contentHash, build: BUILD };
  if (Q.get("auto") !== "0") setTimeout(() => { if (state === "idle") run("quick").catch(() => {}); }, 800);
  else setVerdict("run", "👋", "準備好了", "按「快速檢查」開始。");
}
boot();
