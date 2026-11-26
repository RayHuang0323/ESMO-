#!/usr/bin/env node
// ============================================================================
//  tools/v26r/device/check_device_page.mjs — v26 Readiness item H (review/moba-v26-readiness/01_事前登記.md §1 H)
//
//  Serves an already-built device-check page (tools/v26r/device/vite.v26-device.config.mjs) on 127.0.0.1:5650 with serve_phone.mjs and runs the
//  page's 完整檢查 ('full': test A math + all expected v26 matches + reference C) in each registered scenario, one browser at a time:
//    H1 Chrome headless desktop 1280x900 · H2 Chrome 390x844 mobile (DPR 2, touch) · H3 Chrome 390x844 mobile + CPU 4x throttling
//    H4 Playwright Firefox 390x844 mobile · H5 Playwright WebKit 390x844 mobile
//  PASS = every scenario verdict ALL_IDENTICAL (v26 checks equal the Node expectation; C is reference only) and no page errors in Chrome.
//  usage: node tools/v26r/device/check_device_page.mjs --dist=<device-dist outside repo> --out=<new dir outside repo> [--only=H1,H3]
//  exit 0 PASS · 1 FAIL · 2 BLOCKED (setup problem) · 64 bad args
// ============================================================================
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const args = process.argv.slice(2);
const val = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
for (const a of args) if (!/^--(dist|out|only)=/.test(a)) { console.error(`不認得的參數：${a}`); process.exit(64); }
const DIST = val("dist"), OUT = val("out"), ONLY = val("only")?.split(",") ?? null;
if (!DIST || !OUT) { console.error("需要 --dist 與 --out"); process.exit(64); }
if (!fs.existsSync(path.join(DIST, "index.html"))) { console.error(`找不到 ${DIST}/index.html`); process.exit(2); }
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length) { console.error(`輸出資料夾不是空的：${OUT}`); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const log = (s) => { const l = `[${new Date().toISOString()}] ${s}`; console.log(l); fs.appendFileSync(path.join(OUT, "progress.log"), l + "\n"); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const SCEN = [
  { id: "H1", engine: "chrome", w: 1280, h: 900, mobile: false, cpu: 1 },
  { id: "H2", engine: "chrome", w: 390, h: 844, mobile: true, cpu: 1 },
  { id: "H3", engine: "chrome", w: 390, h: 844, mobile: true, cpu: 4 },
  { id: "H4", engine: "firefox", w: 390, h: 844, mobile: true, cpu: 1 },
  { id: "H5", engine: "webkit", w: 390, h: 844, mobile: true, cpu: 1 },
].filter((s) => !ONLY || ONLY.includes(s.id));

const serve = spawn(process.execPath, [path.join(ROOT, "tools/v26r/device/serve_phone.mjs"), "--host=127.0.0.1", `--device=${DIST}`], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
let sout = ""; serve.stdout.on("data", (d) => { sout += d; }); serve.stderr.on("data", (d) => { sout += d; });
for (let i = 0; i < 100 && !/serving read-only/.test(sout) && serve.exitCode === null; i++) await sleep(100);
if (!/serving read-only/.test(sout)) { log(`serve_phone 沒有啟動：${sout.trim()}`); try { serve.kill(); } catch {} process.exit(2); }
log(`serve_phone pid=${serve.pid} 127.0.0.1:5650 dist=${DIST}`);

const rows = [];
let blocked = null;
try {
  const { launchChrome } = await imp("tools/browser/cdp.mjs");
  const { openEngine } = await imp("tools/c1/c1_engines.mjs");
  for (const s of SCEN) {
    let E = null, chrome = null; const t0 = Date.now();
    try {
      if (s.engine === "chrome") {
        chrome = await launchChrome({ url: "about:blank", port: 9491, headless: true });
        await chrome.send("Emulation.setDeviceMetricsOverride", { width: s.w, height: s.h, deviceScaleFactor: s.mobile ? 2 : 1, mobile: s.mobile });
        await chrome.send("Emulation.setTouchEmulationEnabled", { enabled: s.mobile, maxTouchPoints: s.mobile ? 5 : 1 });
        if (s.cpu > 1) await chrome.send("Emulation.setCPUThrottlingRate", { rate: s.cpu });
        E = { evaluate: (b) => chrome.evaluate(b), goto: (u) => chrome.navigate(u), close: () => chrome.close(), errors: chrome.pageErrors,
          screenshot: async (p) => { const r = await chrome.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true }); fs.writeFileSync(p, Buffer.from(r.data, "base64")); } };
        E.ua = await E.evaluate("return navigator.userAgent;");
      } else {
        E = await openEngine(s.engine);
        await E.setViewport(s.w, s.h, s.mobile);
      }
      await E.goto("http://127.0.0.1:5650/?auto=0");
      for (let i = 0; i < 120; i++) { if (await E.evaluate("return !!window.__v26device;")) break; await sleep(250); }
      const R = await E.evaluate("return await window.__v26device.run('full');");
      fs.writeFileSync(path.join(OUT, `${s.id}_${s.engine}_result.json`), JSON.stringify(R, null, 1));
      await sleep(300);
      try { await E.screenshot(path.join(OUT, `${s.id}_${s.engine}.png`)); } catch {}
      const pageErrors = Array.isArray(E.errors) ? E.errors.slice() : [];
      const b = R.tests?.B_v26Matches?.rows ?? [];
      const ok = R.verdict === "ALL_IDENTICAL" && pageErrors.length === 0;
      rows.push({ ...s, verdict: R.verdict, ok, wallSec: (Date.now() - t0) / 1000, runner: R.runner?.mode, ua: R.device?.userAgent ?? E.ua,
        mathOk: R.tests?.A_math?.ok, matches: b.map((r) => ({ id: r.id, ok: r.ok, ticks: r.actual?.ticks, final: r.actual?.final, firstDiff: r.firstDifferentTick, msPerTick: r.timing?.msPerTickMedian })),
        nativeRef: R.tests?.C_nativeReference?.rows?.map((r) => ({ id: r.id, ok: r.ok, firstDiff: r.firstDifferentTick })) ?? null, speed: R.speed?.rating?.text ?? null, speedRatio: R.speed?.ratio ?? null, pageErrors });
      const x = rows.at(-1);
      log(`${s.id} ${s.engine} ${s.w}x${s.h}${s.mobile ? " mobile" : ""} cpu×${s.cpu}：${x.verdict}${pageErrors.length ? ` pageErrors=${pageErrors.length}` : ""}　數學 ${x.mathOk ? "相同" : "不同"}　對局 ${x.matches.filter((m) => m.ok).length}/${x.matches.length}　${x.wallSec.toFixed(1)}s　速度 ${x.speed}（×${x.speedRatio?.toFixed?.(2)}）`);
    } catch (e) {
      rows.push({ ...s, verdict: "ERROR", ok: false, error: String(e?.stack ?? e).slice(0, 600), wallSec: (Date.now() - t0) / 1000 });
      log(`${s.id} ${s.engine}：執行失敗 ${String(e?.message ?? e).slice(0, 200)}`);
    } finally {
      try { await E?.close(); } catch (e) { log(`${s.id} close error ${e.message}`); }
    }
  }
} catch (e) { blocked = String(e?.stack ?? e); log(`BLOCKED ${blocked.slice(0, 300)}`); }
finally { try { serve.kill("SIGINT"); } catch {} }

const pass = !blocked && rows.length === SCEN.length && rows.every((r) => r.ok);
const result = pass ? "PASS" : blocked || rows.some((r) => r.verdict === "ERROR") ? "BLOCKED" : "FAIL";
const { execFileSync } = await import("node:child_process");
const git = (...a) => { try { return execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim(); } catch { return null; } };
fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ schema: "V26R.deviceCheckSummary.v1", result, dist: DIST, scenarios: rows, blocked,
  gitHead: git("rev-parse", "HEAD"), srcToolsDirty: git("status", "--porcelain", "--", "src", "tools"), finishedAt: new Date().toISOString() }, null, 1));
console.log(`v26r 裝置檢測頁：${rows.filter((r) => r.ok).length}/${SCEN.length}　RESULT=${result}`);
process.exitCode = result === "PASS" ? 0 : result === "FAIL" ? 1 : 2;
