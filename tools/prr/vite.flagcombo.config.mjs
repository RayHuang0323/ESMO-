// ============================================================================
//  tools/prr/vite.flagcombo.config.mjs — flag-combination builds for the B/D release (MOBA Product Release & Hero Lifecycle Recovery,
//  Phase 1, 2026-12-06). NOT a release artifact: the release is the plain `npm run build` (both flags true).
//
//  PRR_COMBO selects the combination (required; no default):
//    B    = mobaTeamReviewV29 true,  mobaCoachAdviceV29 false
//    D    = mobaTeamReviewV29 false, mobaCoachAdviceV29 true
//    off  = both false
//  The flags are flipped while src/featureFlags.js is served (each flag must appear exactly once as `<flag>: true,`, otherwise the build
//  refuses). Nothing else changes: no preview hook, same MODE (production), VITE_SUPABASE_* forced to "" exactly as CI does, envDir points
//  to an empty folder, cacheDir outside the repo. A small banner marks the page so a screenshot can never be mistaken for production.
//  Build:  node tools/prr/build_flagcombo.mjs --combo=B --outDir=<outside the repo>
// ============================================================================
import { mergeConfig } from "vite";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import base from "../../vite.config.js";

export const PRR_COMBOS = Object.freeze({ B: { mobaTeamReviewV29: true, mobaCoachAdviceV29: false }, D: { mobaTeamReviewV29: false, mobaCoachAdviceV29: true }, off: { mobaTeamReviewV29: false, mobaCoachAdviceV29: false } });
const combo = process.env.PRR_COMBO;
if (!PRR_COMBOS[combo]) throw new Error(`[prr-flagcombo] PRR_COMBO must be one of ${Object.keys(PRR_COMBOS).join("|")} (got ${combo})`);
const FLAG_FILE = /\/src\/featureFlags\.js(\?.*)?$/;
const OUTSIDE = join(tmpdir(), "esmo-prr-flagcombo");
const EMPTY_ENV_DIR = join(OUTSIDE, "empty-env");
mkdirSync(EMPTY_ENV_DIR, { recursive: true });
const BANNER = `<div data-prr-combo="${combo}" style="position:fixed;left:6px;bottom:6px;z-index:2147483647;pointer-events:none;font:700 10px/1.3 system-ui,sans-serif;color:#111;background:#93c5fd;border-radius:4px;padding:2px 6px;opacity:.8">旗標組合驗證 build：${combo}（不是正式版）</div>`;

const flip = {
  name: "esmo-prr-flagcombo",
  enforce: "pre",
  transform(code, id) {
    if (!FLAG_FILE.test(id.replace(/\\/g, "/"))) return null;
    let out = code;
    for (const [flag, want] of Object.entries(PRR_COMBOS[combo])) {
      const on = `${flag}: true,`, hits = out.split(on).length - 1;
      if (hits !== 1) throw new Error(`[prr-flagcombo] expected exactly one "${on}" in featureFlags.js, found ${hits}`);
      if (!want) out = out.replace(on, `${flag}: false,`);
    }
    return { code: out, map: null };
  },
  transformIndexHtml(html) { return html.replace("</body>", `${BANNER}</body>`); },
};

export default mergeConfig(base, {
  plugins: [flip],
  envDir: EMPTY_ENV_DIR,
  cacheDir: join(OUTSIDE, `vite-cache-${combo}`),
  define: { "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(""), "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify("") },
});
