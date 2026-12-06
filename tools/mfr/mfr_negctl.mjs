#!/usr/bin/env node
// ============================================================================
//  tools/mfr/mfr_negctl.mjs — MFR line C, G10 negative control (contract §5.2): prove the G10 detector CAN see a real violation.
//
//  A temporary mutant copy of src/LogicEngine.js is written next to the original (so its relative imports resolve) in which the v19
//  task-commit apply branch also accepts the invasion state:  laneDefault = st === "對線" || st === "游走" || st === "入侵".
//  The same career.v29p MatchSetup (built through the official prepareLiveMatch path) is assembled twice with identical adapters —
//  once with the real engine, once with the mutant — and run under commitObserver (mfr_measure.mjs).
//  PASS ⇔ real: overwrite == 0 on every match  AND  mutant: overwrite > 0 in total AND the engine ledger's own `overridden`
//  count agrees with the observer on every match (both arms). The mutant file is ALWAYS deleted (finally) and the tool verifies that
//  `git status -- src` is unchanged afterwards.
//    node tools/mfr/mfr_negctl.mjs [--from=611101] [--count=12] [--tiers=mid,high] [--json=<out>]
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const FROM = Number(arg("from", "611101")), COUNT = Number(arg("count", "12")), TIERS = arg("tiers", "mid,high").split(","), JSON_OUT = arg("json");
const ANCHOR = 'const laneDefault = st === "對線" || st === "游走";';
const MUTANT_REL = "src/__mfr_negctl_LogicEngine.js";
const gitSrc = () => execFileSync("git", ["status", "--porcelain=v1", "--untracked-files=all", "--", "src"], { cwd: ROOT, encoding: "utf8" });

const before = gitSrc();
const orig = fs.readFileSync(path.join(ROOT, "src/LogicEngine.js"), "utf8");
if (orig.split(ANCHOR).length !== 2) { console.error("anchor not found exactly once"); process.exit(2); }
const mutantPath = path.join(ROOT, MUTANT_REL);
let report = null;
try {
  fs.writeFileSync(mutantPath, orig.replace(ANCHOR, 'const laneDefault = st === "對線" || st === "游走" || st === "入侵";   // MFR negative control (temporary)'));
  const [{ LogicEngine: Real }, { LogicEngine: Mutant }, M, { assembleMatch }, { buildMatchAssemblerDeps }] = await Promise.all([
    import(pathToFileURL(path.join(ROOT, "src/LogicEngine.js")).href), import(pathToFileURL(mutantPath).href), import("./mfr_measure.mjs"),
    import("../../src/battle/moba/matchAssembler.js"), import("../../src/battle/moba/matchAssemblerDeps.js")]);
  //  the live path's own deps builder (useLocalServer → sharedMatchAssemblerDeps) with only the engine class swapped
  const DEPS = { real: buildMatchAssemblerDeps({ LogicEngine: Real }), mutant: buildMatchAssemblerDeps({ LogicEngine: Mutant }) };
  const assemble = (setup, which) => {
    const r = assembleMatch(JSON.parse(JSON.stringify(setup)), DEPS[which]);
    if (!r.ok) throw new Error(`assemble ${which}: ${r.errors.map((x) => `${x.code}@${x.field}`).join(",")}`);
    return r.engine;
  };
  const rows = [];
  for (let i = 0; i < COUNT; i++) {
    const seed = FROM + 2 * i;
    for (const tier of TIERS) {
      const { setup } = await M.buildSpec({ plan: "commit", arm: "C", seed, cell: tier });
      const row = { seed, tier };
      for (const name of ["real", "mutant"]) {
        const e = assemble(setup, name);
        const cm = M.commitObserver(e);
        const res = M.runMatch(e, { commit: cm });
        cm.finish();
        row[name] = { endT: res.endT, winner: res.winner, invadeTicks: cm.C.invadeTicks, applied: cm.C.applied, overwrite: cm.C.overwrite, ledgerOverridden: cm.C.ledgerOverridden, oldG10: cm.C.oldG10, cases: cm.C.cases.slice(0, 2) };
      }
      rows.push(row);
      console.log(`${seed} ${tier}  real ow=${row.real.overwrite}/led=${row.real.ledgerOverridden} inv=${row.real.invadeTicks}   mutant ow=${row.mutant.overwrite}/led=${row.mutant.ledgerOverridden} inv=${row.mutant.invadeTicks}`);
    }
  }
  const sum = (k, f) => rows.reduce((a, r) => a + r[k][f], 0);
  report = {
    schema: "esmo.mfr-negctl.v1", from: FROM, count: COUNT, tiers: TIERS, rows,
    realOverwrite: sum("real", "overwrite"), mutantOverwrite: sum("mutant", "overwrite"), realInvadeTicks: sum("real", "invadeTicks"), mutantInvadeTicks: sum("mutant", "invadeTicks"),
    agree: rows.every((r) => r.real.overwrite === r.real.ledgerOverridden && r.mutant.overwrite === r.mutant.ledgerOverridden),
  };
} finally {
  fs.rmSync(mutantPath, { force: true });
}
const after = gitSrc();
report = { ...(report ?? { error: "run failed" }), mutantRemoved: !fs.existsSync(mutantPath), srcStatusUnchanged: before === after };
report.ok = report.realOverwrite === 0 && report.mutantOverwrite > 0 && report.agree === true && report.mutantRemoved && report.srcStatusUnchanged;
console.log(JSON.stringify({ ok: report.ok, realOverwrite: report.realOverwrite, mutantOverwrite: report.mutantOverwrite, realInvadeTicks: report.realInvadeTicks, mutantInvadeTicks: report.mutantInvadeTicks, agree: report.agree, mutantRemoved: report.mutantRemoved, srcStatusUnchanged: report.srcStatusUnchanged }));
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(report, null, 1));
process.exit(report.ok ? 0 : 1);
