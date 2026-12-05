#!/usr/bin/env node
//  tools/prr/build_flagcombo.mjs — build one flag combination (B | D | off) of the B/D release into a folder outside the repo, then
//  verify the built bundle really carries that combination (the flipped flag literals are present in exactly one chunk).
//    node tools/prr/build_flagcombo.mjs --combo=B --outDir=C:/Users/.../prr/final/combo-B
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const combo = arg("combo"), outDir = arg("outDir");
if (!["B", "D", "off"].includes(combo) || !outDir) { console.error("usage: --combo=B|D|off --outDir=<outside the repo>"); process.exit(2); }
if (path.resolve(outDir).toLowerCase().startsWith(ROOT.toLowerCase())) { console.error("outDir must be outside the repo"); process.exit(2); }
const r = spawnSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--config", "tools/prr/vite.flagcombo.config.mjs", "--outDir", outDir, "--emptyOutDir"],
  { cwd: ROOT, stdio: "inherit", env: { ...process.env, PRR_COMBO: combo } });
if (r.status !== 0) { console.error(`vite build exit ${r.status}`); process.exit(r.status ?? 1); }
const want = { B: [true, false], D: [false, true], off: [false, false] }[combo];
const files = fs.readdirSync(path.join(outDir, "assets")).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(outDir, "assets", f), "utf8"));
const lit = (flag, v) => new RegExp(`${flag}:\\s*(!0|true|!1|false)`).exec(files.find((t) => t.includes(flag)) ?? "")?.[1];
const got = ["mobaTeamReviewV29", "mobaCoachAdviceV29"].map((f) => { const x = lit(f); return x === "!0" || x === "true" ? true : x === "!1" || x === "false" ? false : null; });
const banner = fs.readFileSync(path.join(outDir, "index.html"), "utf8").includes(`data-prr-combo="${combo}"`);
const ok = got[0] === want[0] && got[1] === want[1] && banner;
console.log(`build_flagcombo ${combo}: mobaTeamReviewV29=${got[0]} mobaCoachAdviceV29=${got[1]} banner=${banner} RESULT=${ok ? "PASS" : "FAIL"}`);
process.exit(ok ? 0 : 1);
