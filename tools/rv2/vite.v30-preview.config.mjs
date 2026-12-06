// ============================================================================
//  tools/rv2/vite.v30-preview.config.mjs — local, isolated Owner Preview of the Hero Revive v2 candidate (moba-sim.v30; 2026-12-06; NOT released)
//  （由 tools/mfr/vite.v29-preview.config.mjs 改寫：B 賽後團隊決策回顧、D AI 教練已隨 main fe211c53 正式發布、預設就開；
//    這裡只多翻一個旗標 mobaHeroReviveV30 ⇒ 生涯對局解析成 career.v30。port 5653；獨立 cache／標語 rv2-v30。
//    hook：tools/rv2/rv2_preview_hook.js（fr hook 原樣＋唯讀的復活事件探針；TD-85）。）
//
//  【狀態】未核准發布：正式規則集 career.v20 ＋ 復活 v2（heroRevive "v2"：不重置冷卻、清除上一個生命週期的負面狀態）。
//          只給 Owner 在自己的電腦上看；正式 build 與 deploy.yml 都不會讀它。
//  【做法】不改 src；送出 src/featureFlags.js 時把 mobaHeroReviveV30 換成 true（必須恰好一處，否則拒絕啟動）。
//  【隔離】只綁 127.0.0.1、port 5653（strictPort）⇒ 存檔 origin 與其他預覽、正式站完全分開；envDir 指向空資料夾、VITE_SUPABASE_* 強制空字串；cacheDir 在 repo 外。
//  建置： node node_modules/vite/bin/vite.js build --config tools/rv2/vite.v30-preview.config.mjs --outDir <repo 外>/dist-v30
//  預覽： node node_modules/vite/bin/vite.js preview --config tools/rv2/vite.v30-preview.config.mjs --outDir <同上>
//  網址： http://127.0.0.1:5653/ESMO-/
// ============================================================================
import { mergeConfig } from "vite";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import base from "../../vite.config.js";

const FLAG_FILE = /\/src\/featureFlags\.js(\?.*)?$/;
const LIVE_FILE = /\/src\/useLocalServer\.js(\?.*)?$/;
const MAIN_FILE = /\/src\/main\.jsx(\?.*)?$/;
const LIVE_CALL = "const prepared = prepareLiveMatch(liveInputs);";
//  TD-85（2026-12-06）：hook 改為 tools/rv2/rv2_preview_hook.js（＝fr hook 原樣＋唯讀的復活事件探針 window.__esmoRv2）。
const HOOK = join(dirname(fileURLToPath(import.meta.url)), "rv2_preview_hook.js").replace(/\\/g, "/");
const FLIPS = ["mobaHeroReviveV30"];
const PORT = 5653;
const OUTSIDE = join(tmpdir(), "esmo-rv2-v30-owner-preview");
const EMPTY_ENV_DIR = join(OUTSIDE, "empty-env");
mkdirSync(EMPTY_ENV_DIR, { recursive: true });

const BANNER = `<div data-owner-preview="rv2-v30" style="position:fixed;left:6px;bottom:6px;z-index:2147483647;pointer-events:none;font:700 10px/1.3 system-ui,sans-serif;color:#111;background:#fcd34d;border-radius:4px;padding:2px 6px;opacity:.8">v30 預覽 · 復活 v2（保留冷卻＋清除死前負面狀態）· career.v30（未發布）</div>`;

const preview = {
  name: "esmo-owner-preview-rv2-v30",
  enforce: "pre",
  transform(code, id) {
    const f = id.replace(/\\/g, "/");
    if (MAIN_FILE.test(f)) return { code: `import ${JSON.stringify(HOOK)};\n` + code, map: null };
    if (LIVE_FILE.test(f)) {
      const hits = code.split(LIVE_CALL).length - 1;
      if (hits !== 1) throw new Error(`[owner-preview-rv2-v30] expected exactly one "${LIVE_CALL}" in useLocalServer.js, found ${hits}; preview refuses to start`);
      return { code: `import { forceMatch as __esmoC1Force } from ${JSON.stringify(HOOK)};\n` + code.replace(LIVE_CALL, "const prepared = __esmoC1Force(prepareLiveMatch(liveInputs));"), map: null };
    }
    if (!FLAG_FILE.test(f)) return null;
    let out = code;
    for (const flag of FLIPS) {
      //  Final Release（2026-12-06）：發布 commit 已把旗標改成 true ⇒ 恰好一處 `true,` 時不翻、照原樣用（TD-85 在發布 SHA 上重跑）。
      const off = `${flag}: false,`, on = `${flag}: true,`, hits = out.split(off).length - 1, onHits = out.split(on).length - 1;
      if (hits === 0 && onHits === 1) continue;
      if (hits !== 1 || onHits !== 0) throw new Error(`[owner-preview-rv2-v30] expected exactly one "${off}" (or, on the release tree, exactly one "${on}") in featureFlags.js, found ${hits}/${onHits}; preview refuses to start`);
      out = out.replace(off, on);
    }
    return { code: out, map: null };
  },
  transformIndexHtml(html) { return html.replace("</body>", `${BANNER}</body>`); },
};

export default mergeConfig(base, {
  plugins: [preview],
  envDir: EMPTY_ENV_DIR,
  cacheDir: join(OUTSIDE, "vite-cache-rv2-v30"),
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(""),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(""),
  },
  server: { host: "127.0.0.1", port: PORT, strictPort: true, open: false },
  preview: { host: "127.0.0.1", port: PORT, strictPort: true, open: false },
});
