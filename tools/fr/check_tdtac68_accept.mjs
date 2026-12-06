#!/usr/bin/env node
// ============================================================================
//  tools/fr/check_tdtac68_accept.mjs — MOBA Foundation Recovery: acceptance of TD-TAC-68 option A on the current tree.
//
//  TD-TAC-68: detMath.js / detHypot.js / simMathContext.js used to sit only in KNOWN_TRANSITIVE_GAPS, so a change to the deterministic math
//  kernel did not change the moba-sim fingerprint. Option A (moba-sim.v27) moved them into SIMULATION_SEMANTICS_FILES; option B pinned the
//  v25/v26 copies (B7, covered by check_c2_versioned_scope C9–C11). This script checks option A directly:
//    A1  the three files are in SIMULATION_SEMANTICS_FILES and not in KNOWN_TRANSITIVE_GAPS
//    A2  the working-tree fingerprint (same algorithm as the version gate) equals the registered moba-sim.v27 value
//    A3  for each of the three files, a one-token semantic change in an IN-MEMORY copy changes the fingerprint (the repo file is never written)
//    A4  a comment-only change in an in-memory copy does NOT change it (esbuild normalisation)
//  Exit 0 PASS / 1 FAIL.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SV = await import(pathToFileURL(path.join(ROOT, "src/platform/contracts/simulationVersion.js")).href);
const { fingerprintOfSources } = await import(pathToFileURL(path.join(ROOT, "tools/lib/mobaVersionedScope.mjs")).href);
const results = [];
const ck = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "✅" : "❌"} ${name}${detail ? "　" + detail : ""}`); };

const DET = ["src/battle/moba/sim/detMath.js", "src/battle/moba/sim/detHypot.js", "src/battle/moba/sim/simMathContext.js"];
const gaps = (SV.KNOWN_TRANSITIVE_GAPS ?? []).map((g) => (typeof g === "string" ? g : g.file ?? g.path ?? JSON.stringify(g)));
ck("A1 三支決定性數學檔在語意清單、不在 KNOWN_TRANSITIVE_GAPS",
  DET.every((f) => SV.SIMULATION_SEMANTICS_FILES.includes(f)) && DET.every((f) => !gaps.some((g) => g.includes(f))), JSON.stringify({ gaps: gaps.filter((g) => /det|simMath/.test(g)) }));

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const base = new Map(SV.SIMULATION_SEMANTICS_FILES.map((f) => [f, read(f)]));
const fp0 = await fingerprintOfSources(base);
//  E1（MOBA Modular Feature Recovery 契約 §7-1，2026-12-05）：不寫死目前版本。目前版本必須是 v27 本身，或 tools 登記表裡 parent＝v27 的後繼；
//  v27 的登記值字面釘死（91cef71dfc621472），工作目錄指紋必須等於「目前版本」的登記值（v27 之後的版本同樣涵蓋三支數學檔，A1 照驗）。
const { REGISTERED_SUCCESSORS, successorChain } = await import(pathToFileURL(path.join(ROOT, "tools/lib/mobaVersionedScope.mjs")).href);
const CUR = SV.MOBA_SIMULATION_VERSION;
const curOk = CUR === "moba-sim.v27" || (!!REGISTERED_SUCCESSORS[CUR] && successorChain(CUR).some((c) => c.version === "moba-sim.v27"));   // Hero Revive v2 2026-12-06：v27 的登記後代（可多步）
const reg = SV.SIMULATION_SEMANTICS_FINGERPRINTS[CUR];
ck(`A2 工作目錄指紋＝登記的 ${CUR}（v27 或其登記後繼）；v27 登記值仍是 91cef71dfc621472`, curOk && fp0 === reg && SV.SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v27"] === "91cef71dfc621472", `computed ${fp0} registered ${reg} cur ${CUR}`);

for (const f of DET) {
  const src = base.get(f);
  //  semantic change: the first numeric literal that is not part of an identifier gets +1 (in memory only)
  const m = /(?<![\w.])(\d+)(?![\w.])/.exec(src.replace(/\/\/.*$/gm, (s) => " ".repeat(s.length)).replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, " ")));
  const mut = m ? src.slice(0, m.index) + String(Number(m[1]) + 1) + src.slice(m.index + m[1].length) : src + "\nexport const __tdtac68_probe = 1;\n";
  const fpMut = await fingerprintOfSources(new Map([...base].map(([k, v]) => [k, k === f ? mut : v])));
  const fpCmt = await fingerprintOfSources(new Map([...base].map(([k, v]) => [k, k === f ? `// tdtac68 comment-only probe\n${v}` : v])));
  ck(`A3 ${path.basename(f)} 改一個語意記號 ⇒ v27 指紋改變`, fpMut !== fp0, `${fp0} → ${fpMut}`);
  ck(`A4 ${path.basename(f)} 只加註解 ⇒ 指紋不變`, fpCmt === fp0, fpCmt);
}
const repoSame = DET.every((f) => read(f) === base.get(f));
ck("repo 檔逐位元未動", repoSame);
const pass = results.filter(Boolean).length;
console.log(`\ncheck_tdtac68_accept：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
