// ============================================================================
//  tools/v26r/device/vite.v26-device.config.mjs — builds the standalone "v26 裝置檢測" page (2026-11-26).
//
//  One static page (tools/v26r/device/index.html + device_check.js + match_worker.js). It does NOT use the game's index.html, vite.config.js,
//  React, or any feature flag: it imports a few src modules read-only (the MOBA engine via tools/c1/c1_assemble.js, DetMath/DetHypot,
//  simulationVersion.js) plus expected.json (written by gen_expected.mjs). The production build (npm run build) and deploy.yml never read this file.
//  base "./" ⇒ the built folder works from any host / port / sub-path. envDir is an empty folder and VITE_SUPABASE_* are forced to "".
//  Build:   node node_modules/vite/bin/vite.js build --config tools/v26r/device/vite.v26-device.config.mjs --outDir <folder outside the repo>
//  Preview: node node_modules/vite/bin/vite.js preview --config tools/v26r/device/vite.v26-device.config.mjs --outDir <same>   (127.0.0.1:5650)
//  Phone:   node tools/v26r/device/serve_phone.mjs --host=<this PC's IP> --device=<same> [--v26=… --prod=…]
// ============================================================================
import { defineConfig } from "vite";
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const OUTSIDE = join(tmpdir(), "esmo-v26-device");
const EMPTY_ENV_DIR = join(OUTSIDE, "empty-env");
mkdirSync(EMPTY_ENV_DIR, { recursive: true });
const PORT = 5650;

const sh = (c) => { try { return execSync(c, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; } };
const expectedFile = join(HERE, "expected.json");
if (!existsSync(expectedFile)) throw new Error("[v26-device] expected.json is missing — run: node tools/v26r/device/gen_expected.mjs");
const expected = JSON.parse(readFileSync(expectedFile, "utf8"));
const BUILD = {
  head: sh("git rev-parse HEAD"),
  srcDirty: (sh("git status --porcelain -- src") ?? "").length > 0,
  builtAt: new Date().toISOString(),
  expectedContentHash: expected.contentHash,
};

const insideRepo = (p) => { const r = relative(ROOT, resolve(p)); return r === "" || (!r.startsWith("..") && !isAbsolute(r)); };
const guard = {
  name: "v26-device-guard",
  configResolved(c) {
    if (c.command === "build" && insideRepo(c.build.outDir)) throw new Error(`[v26-device] --outDir must be outside the repo (got ${c.build.outDir})`);
  },
};

//  Same CSS boundary the game's vite.config.js gives its workers (no CSS injector inside a worker).
const workerCssBoundary = {
  name: "v26-device-worker-css-boundary", enforce: "pre",
  resolveId(id) { return /\.css(?:\?|$)/.test(id) ? "\0v26d-worker-css" : null; },
  load(id) { return id === "\0v26d-worker-css" ? "export {};" : null; },
};

export default defineConfig({
  root: HERE,
  base: "./",
  publicDir: false,
  envDir: EMPTY_ENV_DIR,
  cacheDir: join(OUTSIDE, "vite-cache"),
  plugins: [guard],
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(""),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(""),
    __V26D_BUILD__: JSON.stringify(BUILD),
  },
  worker: { format: "es", plugins: () => [workerCssBoundary] },
  build: { emptyOutDir: true, target: ["es2020", "safari14", "chrome87", "firefox78"], chunkSizeWarningLimit: 4000, rollupOptions: { input: join(HERE, "index.html") } },
  server: { host: "127.0.0.1", port: PORT, strictPort: true, open: false, fs: { allow: [ROOT] } },
  preview: { host: "127.0.0.1", port: PORT, strictPort: true, open: false },
});
