#!/usr/bin/env node
// ============================================================================
//  tools/v26r/device/gen_expected.mjs — Node reference ("expected") for the v26 device check page (2026-11-26).
//
//  Writes expected.json, which vite.v26-device.config.mjs embeds into the page:
//   · Test A: math hashes of the v26 kernel (DetHypot.v1 + DetMath.v1) and of Node's native Math (V8) — device_math.js
//   · Test B: K balanceTool.v26 matches (mathKernel det.v2): MatchSetup JSON, ticks, winner, endT, final digest, chain hash, per-tick digests
//   · Test C: the first item again under balanceTool.v24 (native kernel) — informational
//   · Node ms/tick (median of 40-tick chunks) for the speed rating
//  Matches are built exactly like tools/c1/run_c1_crossengine.mjs (toolEnv parity, buildBalanceMatchSetup + mirroredRoster + tactic bindings).
//  Default items: seeds 263301, 263302, 263303, config standard, blue = TACTIC_TEMPLATE_LIST[(3i+1)%21], red = TACTIC_TEMPLATE_LIST[(7i+4)%21].
//  Usage: node tools/v26r/device/gen_expected.mjs [--items=<json: [{id,seed,config?,blue?,red?}] or {items:[…]}>] [--out=<file>] [--check=<existing expected.json>]
//         [--native-known="<label>=<16-hex native math hash>,…"]   (informational labels for Test A's native reference)
//  The "contentHash" it prints covers everything except timings / timestamps / Node version ⇒ two runs must print the same contentHash.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const OUT = path.resolve(arg("out", path.join(HERE, "expected.json")));
const CHECK = arg("check", null);
const V26_FINGERPRINT = "360474218ca774b9";

//  Environment must be set BEFORE the balance runner is imported (it reads env at load).
delete process.env.ESMO_BALANCE_LANEFRAME;
delete process.env.ESMO_BALANCE_RULESET;
const ENVL = await import("../../owner_preview/lib_parity_env_v24.mjs");
ENVL.applyEnv("parity");
const { careerContext } = await import("../../lib/careerLiveInputs.mjs");
const { modules, buildBalanceMatchSetup, mirroredRoster } = await import("../../balance/moba_items_balance_runner.mjs");
const { TACTIC_TEMPLATE_LIST } = await import("../../../src/platform/tactics/tacticTemplates.js");
const { MOBA_SIMULATION_VERSION, SIMULATION_SEMANTICS_FINGERPRINTS } = await import("../../../src/platform/contracts/simulationVersion.js");
const { matchSetupHash } = await import("../../../src/platform/contracts/matchSetup.js");
const { runMathKernel, mathInputs, DEVICE_MATH_VERSION, KERNEL_VERSIONS } = await import("./device_math.js");
const { runMatch, RUNNER_VERSION, DIGEST_VERSION, DT, CAP_SEC } = await import("./device_runner.js");

const fp = SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v26"];
if (fp !== V26_FINGERPRINT) throw new Error(`moba-sim.v26 fingerprint is ${fp}, this page is registered for ${V26_FINGERPRINT}`);
const T = TACTIC_TEMPLATE_LIST.map((t) => t.templateId);
if (T.length !== 21) throw new Error(`TACTIC_TEMPLATE_LIST has ${T.length} templates, the plan rule needs 21`);

function loadItems() {
  const f = arg("items", null);
  const raw = f ? JSON.parse(fs.readFileSync(f, "utf8")) : [263301, 263302, 263303].map((seed) => ({ seed }));
  const list = Array.isArray(raw) ? raw : raw.items;
  if (!Array.isArray(list) || !list.length) throw new Error("--items must be a non-empty array or {items:[…]}");
  return list.map((it, i) => {
    const seed = Number(it.seed);
    if (!Number.isInteger(seed)) throw new Error(`item ${i}: seed must be an integer`);
    const blue = it.blue ?? T[(3 * i + 1) % 21], red = it.red ?? T[(7 * i + 4) % 21];
    if (!T.includes(blue) || !T.includes(red)) throw new Error(`item ${i}: unknown template ${blue}/${red}`);
    return { id: it.id ?? `M${String(i + 1).padStart(2, "0")}`, seed, config: it.config ?? "standard", blue, red };
  });
}
const items = loadItems();

const C = await careerContext(), M = await modules();
const binding = (t) => C.bindTacticPlanToCurrentVersions(C.createTacticPlan({ templateId: t, choices: {} }).plan);
const setupOf = (it, rulesetId) => JSON.stringify(buildBalanceMatchSetup(it.seed, it.config, M, 1, mirroredRoster(it.seed, M),
  { blue: { kind: "binding", binding: binding(it.blue) }, red: { kind: "binding", binding: binding(it.red) } }, rulesetId).setup);

const sh = (c) => execSync(c, { cwd: ROOT, encoding: "utf8" }).trim();
const head = sh("git rev-parse HEAD"), srcDirty = sh("git status --porcelain -- src").length > 0;

//  ── Test A ──
const inputs = mathInputs();
const a0 = Date.now();
const mathDet = runMathKernel("det", inputs), mathNative = runMathKernel("native", inputs);
const mathMs = Date.now() - a0;
console.log(`A math det=${mathDet.overall} native(V8)=${mathNative.overall} evals=${mathDet.evals}+${mathNative.evals} ${mathMs}ms`);

//  Other engines' native-math hashes measured elsewhere (e.g. desktop Chrome via this page), shown to the device as "same as …" — informational.
//  --native-known="Chrome 158 桌機=efea40f9297d9187,…"; Node's own hash is always the first entry.
const nativeKnown = [{ label: `Node ${process.versions.node.split(".")[0]}（V8 ${process.versions.v8.split("-")[0]}）`, hash: mathNative.overall },
  ...String(arg("native-known", "")).split(",").filter(Boolean).map((x) => { const i = x.lastIndexOf("="); if (i < 1 || !/^[0-9a-f]{16}$/.test(x.slice(i + 1))) throw new Error(`--native-known entry "${x}" must be label=<16 hex>`); return { label: x.slice(0, i), hash: x.slice(i + 1) }; })];

//  ── Test B / C ──
async function one(it, rulesetId, wantKernel) {
  const s = setupOf(it, rulesetId);
  const R = await runMatch(s);
  if (R.kernel !== wantKernel) throw new Error(`${it.id} ${rulesetId}: engine kernel ${R.kernel}, expected ${wantKernel}`);
  console.log(`${rulesetId} ${it.id} seed=${it.seed} ${it.blue} vs ${it.red} kernel=${R.kernel} ticks=${R.ticks} winner=${R.winner} endT=${R.endT} final=${R.final} chain=${R.chain} ms/tick=${R.timing.msPerTickMedian?.toFixed(3)} wall=${(R.timing.wallMs / 1000).toFixed(1)}s`);
  return { ...it, rulesetId, setupHash: matchSetupHash(JSON.parse(s)), setupJson: s,
    kernel: R.kernel, ticks: R.ticks, over: R.over, winner: R.winner, endT: R.endT, final: R.final, chain: R.chain, perTick: R.perTick, timing: R.timing };
}
const B = [];
for (const it of items) B.push(await one(it, "balanceTool.v26", "det.v2"));
const Cn = [await one(items[0], "balanceTool.v24", "native")];

const median = (xs) => { const s = xs.filter((x) => x != null).sort((p, q) => p - q), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const content = {
  schema: "V26DeviceExpected.v1",
  simVersion: "moba-sim.v26", fingerprint: fp, currentSimVersion: MOBA_SIMULATION_VERSION,
  head, srcDirty, runner: RUNNER_VERSION, digest: DIGEST_VERSION, dt: DT, capSec: CAP_SEC, toolEnv: "parity",
  rule: "seed list; config standard; blue = TACTIC_TEMPLATE_LIST[(3i+1)%21], red = TACTIC_TEMPLATE_LIST[(7i+4)%21] unless the item names them",
  math: { version: DEVICE_MATH_VERSION, kernels: KERNEL_VERSIONS, det: mathDet, nativeV8: mathNative, nativeKnown },
  matches: B.map(({ timing, ...r }) => r),
  nativeMatches: Cn.map(({ timing, ...r }) => r),
};
const contentHash = crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 16);
const reference = {
  node: process.version, platform: `${process.platform}/${process.arch}`, generatedAt: new Date().toISOString(), mathMs,
  msPerTickMedian: median(B.map((r) => r.timing.msPerTickMedian)),
  perMatch: Object.fromEntries([...B, ...Cn].map((r) => [`${r.rulesetId}:${r.id}`, { msPerTickMedian: r.timing.msPerTickMedian, wallSec: r.timing.wallMs / 1000, digestMs: r.timing.digestMs, simMs: r.timing.simMs }])),
};
const out = { ...content, contentHash, reference };

if (CHECK) {
  const prev = JSON.parse(fs.readFileSync(CHECK, "utf8"));
  const same = prev.contentHash === contentHash;
  console.log(`check vs ${CHECK}: previous contentHash=${prev.contentHash} now=${contentHash} ⇒ ${same ? "IDENTICAL" : "DIFFERENT"}`);
  if (!same) process.exitCode = 1;
} else {
  fs.writeFileSync(OUT + ".tmp", JSON.stringify(out, null, 1));
  fs.renameSync(OUT + ".tmp", OUT);
  console.log(`wrote ${OUT} (${fs.statSync(OUT).size} bytes)`);
}
console.log(`contentHash=${contentHash} head=${head} srcDirty=${srcDirty} node ms/tick(median)=${reference.msPerTickMedian?.toFixed(3)}`);
