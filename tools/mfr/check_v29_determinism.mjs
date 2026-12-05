#!/usr/bin/env node
// ============================================================================
//  tools/mfr/check_v29_determinism.mjs — MFR K6: same seed twice ⇒ per-tick identical (whole-engine stateDigest stream), 10 full matches:
//  career.v29 ×4 (revive heroes, both sides), balanceTool.v29 ×2, career.v29p ×2 (det.v2), balanceTool.v29p ×2. Dev seeds 611xxx.
// ============================================================================
import { createHash } from "node:crypto";
import { stateDigest } from "../c1/c1_state_digest.js";
import * as M from "./mfr_measure.mjs";

const results = [];
const ck = (name, ok, info = "") => { results.push(ok); console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : "  " + String(info).slice(0, 400)}`); };
const run = async (spec) => {
  const { e, setup } = await M.buildSpec(spec);
  const h = createHash("sha256"); let n = 0;
  while (!e.over && n < M.CAP_SEC / M.DT) { e.tick(M.DT); n++; h.update(stateDigest(e) + "\n"); }
  return { n, winner: e.winner ?? null, stream: h.digest("hex").slice(0, 16), kernel: e._simKernel?.id ?? "native", rs: setup?.ruleset?.rulesetId, revive: !!e._reviveV29, push: !!e._commitPushV24 };
};
const SPECS = [
  { plan: "rcareer", arm: "B", seed: 611201, cell: "shengguang:blue" }, { plan: "rcareer", arm: "B", seed: 611203, cell: "shengguang:red" },
  { plan: "rcareer", arm: "B", seed: 611205, cell: "shiguang:blue" }, { plan: "rcareer", arm: "B", seed: 611207, cell: "shiguang:red" },
  { plan: "revive", arm: "B", seed: 611209, cell: "shengguang:blue:STANDARD" }, { plan: "revive", arm: "B", seed: 611211, cell: "shiguang:red:SWAPPED" },
  { plan: "commit", arm: "C", seed: 611213, cell: "mid" }, { plan: "commit", arm: "C", seed: 611215, cell: "high" },
  { plan: "crb", arm: "C", seed: 611217, cell: "STANDARD" }, { plan: "crb", arm: "C", seed: 611219, cell: "SWAPPED" },
];
for (const s of SPECS) {
  const a = await run(s), b = await run(s);
  const wantKernel = /v29p$/.test(a.rs) ? "det.v2" : "native";
  ck(`${a.rs} ${s.seed} ${s.cell}: two runs per-tick identical (ticks ${a.n}, ${a.winner}, kernel ${a.kernel}, revive ${a.revive}, push ${a.push})`,
    a.n === b.n && a.winner === b.winner && a.stream === b.stream && a.kernel === wantKernel && a.revive === /\.v29$/.test(a.rs) && a.push === /v29p$/.test(a.rs), JSON.stringify({ a, b }));
}
const pass = results.filter(Boolean).length;
console.log(`\ncheck_v29_determinism: ${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exitCode = pass === results.length ? 0 : 1;
