#!/usr/bin/env node
// ============================================================================
//  tools/v26r/v26r_golden.mjs — moba-sim.v26（mathKernel det.v2）旗標開啟的逐 tick Golden：錄製工具＋共用 harness（v26 Readiness，2026-11-26）
//
//  為什麼：v26 目前只有 4 個整場釘點（tools/fixtures/c2_pins_v26.json），balanceTool.v26 與正式生涯路徑 career.v26（AI 教練、選手能力）
//  都沒有逐 tick Golden。本工具依登記計畫（review/moba-v26-readiness/plans/v26r_golden_plan.json）錄一份「新的」fixture，不碰任何歷史 Golden。
//
//  兩種項目（計畫的 "rule" 欄）：
//   · kind "tool"：與四引擎 runner（tools/c1/run_c1_crossengine.mjs、run_crossengine_checkpoint_v2.mjs）完全同一套組法——
//       buildBalanceMatchSetup(seed, config, M, 1, mirroredRoster(seed), {blue,red} 戰術書 binding, rulesetId) → c1Assemble → tick(0.5) 到結束或 capSec
//       （runDigest，與 runner 相同；工具環境 applyEnv(env) 在 import 平衡工具之前，一個行程只能一種環境）。
//   · kind "live"：tools/lib/careerLiveInputs.mjs careerLiveInputs({seed, rulesetId}) → src/useLocalServer.js prepareLiveMatch → out.engine，
//       tick(0.5) 直到結束或 capSec（與 tools/measure_side_bias_3aB.mjs runCareer 相同的迴圈）。
//  Digest：tools/c1/c1_state_digest.js stateDigest(engine)，建構後（tick 0）與每個 tick 之後各一次，不排除任何欄位。
//
//  CLI（錄製）：
//    node tools/v26r/v26r_golden.mjs --capture --plan=<plan json> --out=<fixture json> [--only=GT1,GL1] [--allow-dirty]
//      · src 有未提交改動 ⇒ 拒絕（exit 2）；--allow-dirty 只給開發用，會記在檔案裡（檢查器把它當開發用 fixture）。
//      · 計畫的 simVersion／fingerprint 與目前程式不符 ⇒ 拒絕（exit 2）。--out 已存在 ⇒ 拒絕（不覆寫）。
//      · 任何一項解析出的 rulesetId／mathKernel／simVersion 與計畫的對應不符 ⇒ FAIL（exit 1，不寫檔）。
//  檢查器：tools/check_v26r_golden.mjs（import 這支的 runItem／compareRun，同一份程式重跑）。
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { stateDigest, runDigest, C1_DIGEST_VERSION } from "../c1/c1_state_digest.js";

export const V26R_SCHEMA = "esmo.v26r-golden.v1";
export const V26R_PLAN_SCHEMA = "esmo.v26r-golden-plan.v1";
export const V26R_SIM_VERSION = "moba-sim.v26";
export const DT = 0.5;
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
//  計畫規則：v26 的兩個規則集走 det.v2；對照組 career.v20（正式）／career.v24 走原生數學。不在表裡的規則集 ⇒ FAIL。
export const EXPECTED = Object.freeze({
  "balanceTool.v26": Object.freeze({ kernel: "det.v2", simVersion: "moba-sim.v26", kind: "tool" }),
  "career.v26": Object.freeze({ kernel: "det.v2", simVersion: "moba-sim.v26", kind: "live" }),
  "career.v20": Object.freeze({ kernel: "native", simVersion: "moba-sim.v20", kind: "live" }),
  "career.v24": Object.freeze({ kernel: "native", simVersion: "moba-sim.v24", kind: "live" }),
});
//  記錄雜湊的 harness 檔（只做出處紀錄；行為的比對靠逐 tick digest 與 setupHash）
export const HARNESS_FILES = Object.freeze(["tools/v26r/v26r_golden.mjs", "tools/c1/c1_state_digest.js", "tools/c1/c1_assemble.js", "tools/lib/careerLiveInputs.mjs",
  "tools/lib/liveGolden.mjs", "tools/balance/moba_items_balance_runner.mjs", "tools/owner_preview/lib_parity_env_v24.mjs", "tools/fixtures/match_golden_v20.json"]);

export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
export const perTickSha = (perTick) => sha256(perTick.join("\n"));
//  TD-74（Sprint 2A Recovery）：不經過 shell。原本 execSync 字串走 cmd.exe，`HEAD^{tree}` 的 `^` 被吃掉、錯誤又被吞掉 ⇒ fixture 的 gitTree 是 null。
//  指令都是空白分隔、沒有引號的簡單 git 指令，所以直接拆成參數陣列。
const git = (c) => { const [cmd, ...a] = c.split(" "); try { return execFileSync(cmd, a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return null; } };

/**
 * 目前程式的語意指紋（與 tools/check_simulation_version_gate.mjs 同一算法，透過 tools/lib/mobaVersionedScope.mjs fingerprintOfSources）＋「目前版本」的登記值。
 * Sprint 2A Recovery（2026-11-27）：v27 開版後目前版本不再是 v26，`registered` 改成目前版本的登記值（v26 時與之前相同）；
 * v26 本身的指紋改由 frozenV26Fingerprint() 在凍結點由 git 物件重算（F2 與錄製都用那一個，不拿目前清單算 v26）。
 */
export async function currentFingerprint() {
  const SV = await import("../../src/platform/contracts/simulationVersion.js");
  const { fingerprintOfSources } = await import("../lib/mobaVersionedScope.mjs");
  const computed = await fingerprintOfSources(new Map(SV.SIMULATION_SEMANTICS_FILES.map((f) => [f, fs.readFileSync(path.join(ROOT, f), "utf8")])));
  return { simVersion: SV.MOBA_SIMULATION_VERSION, computed, registered: SV.SIMULATION_SEMANTICS_FINGERPRINTS[SV.MOBA_SIMULATION_VERSION] ?? null };
}
/**
 * v26 的語意指紋，與目前版本無關（契約 §2.1）：在 tools/lib/mobaVersionedScope.mjs 登記的 v26 凍結點（frozenAt＝dcb54cd7）用那個 commit 自己的
 * 清單由 git 物件重算（＝B5），連同目前 simulationVersion.js 與凍結表裡的 v26 登記值一起回傳。ok ⇔ 三者相同且那個 commit 的版本就是 v26。
 */
export async function frozenV26Fingerprint() {
  const SV = await import("../../src/platform/contracts/simulationVersion.js");
  const { commitFingerprint, REGISTERED_SUCCESSORS, FROZEN_HISTORICAL_FINGERPRINTS } = await import("../lib/mobaVersionedScope.mjs");
  const frozenAt = REGISTERED_SUCCESSORS[V26R_SIM_VERSION]?.frozenAt ?? null;
  let h = null, error = null;
  try { if (frozenAt) h = await commitFingerprint(ROOT, frozenAt); } catch (e) { error = String(e.message ?? e).slice(0, 300); }
  const registered = SV.SIMULATION_SEMANTICS_FINGERPRINTS[V26R_SIM_VERSION] ?? null, frozen = FROZEN_HISTORICAL_FINGERPRINTS[V26R_SIM_VERSION] ?? null;
  const ok = !!h && h.version === V26R_SIM_VERSION && h.fingerprint === registered && h.registered === registered && frozen === registered;
  return { simVersion: V26R_SIM_VERSION, frozenAt, recomputed: h?.fingerprint ?? null, recomputedVersion: h?.version ?? null, registered, frozen, ok, error,
    currentSimVersion: SV.MOBA_SIMULATION_VERSION };
}

/** git／環境出處。 */
export function gitProvenance() {
  const srcStatus = git("git status --porcelain -- src");
  const toolsStatus = git("git status --porcelain -- tools");
  const lines = (s) => (s ?? "").split("\n").map((x) => x.trimEnd()).filter(Boolean);
  return { gitHead: git("git rev-parse HEAD"), gitTree: git("git rev-parse HEAD^{tree}"), branch: git("git rev-parse --abbrev-ref HEAD"),
    srcDirty: srcStatus === null ? true : lines(srcStatus).length > 0, srcDirtyFiles: lines(srcStatus), toolsDirtyFiles: lines(toolsStatus) };
}
export const harnessHashes = () => Object.fromEntries(HARNESS_FILES.map((f) => { const p = path.join(ROOT, f); return [f, fs.existsSync(p) ? sha256(fs.readFileSync(p)) : null]; }));

let H = null;
/** 載入 harness（一個行程一次、一種工具環境）。平衡工具在載入時讀環境變數 ⇒ applyEnv 一定要在 import 之前。 */
export async function loadHarness(toolEnv = "parity") {
  if (H) { if (H.toolEnv !== toolEnv) throw new Error(`harness already loaded with env ${H.toolEnv}, wanted ${toolEnv}`); return H; }
  //  其他會改變工具路徑的 ESMO_BALANCE_* 覆寫一律拒絕（Golden 只認計畫裡的規則集）
  const stray = Object.keys(process.env).filter((k) => k.startsWith("ESMO_BALANCE_") && k !== "ESMO_BALANCE_SKILLS" && k !== "ESMO_BALANCE_TALENTS");
  if (stray.length) throw new Error(`v26r: stray tool overrides in the environment: ${stray.join(",")} (unset them)`);
  const ENVL = await import("../owner_preview/lib_parity_env_v24.mjs");
  ENVL.applyEnv(toolEnv);
  const L = await import("../lib/careerLiveInputs.mjs");
  const R = await import("../balance/moba_items_balance_runner.mjs");
  const { c1Assemble } = await import("../c1/c1_assemble.js");
  const U = await import("../../src/useLocalServer.js");
  const { matchSetupHash } = await import("../../src/platform/contracts/matchSetup.js");
  const { mathKernelOf } = await import("../../src/platform/contracts/matchRuleset.js");
  const C = await L.careerContext(), M = await R.modules();
  const binding = (t) => {
    const created = C.createTacticPlan({ templateId: t, choices: {} });
    if (!created.ok) throw new Error(`v26r: tactic template rejected: ${t}`);
    return C.bindTacticPlanToCurrentVersions(created.plan);
  };
  H = { toolEnv, L, R, U, C, M, c1Assemble, matchSetupHash, mathKernelOf, binding };
  return H;
}

/** 建構後與每個 tick 之後的 digest（live：與 measure_side_bias_3aB runCareer 同一個迴圈條件）。 */
function runLiveDigest(e, capSec) {
  const perTick = [stateDigest(e)];
  let ticks = 0;
  for (let i = 1; i * DT <= capSec && !e.over; i++) { e.tick(DT); ticks++; perTick.push(stateDigest(e)); }
  return { ticks, over: !!e.over, winner: e.winner ?? null, endT: e.t, kills: [e.bK, e.rK], gold: [e.bGold, e.rGold], final: perTick[perTick.length - 1], perTick };
}

/** 計畫規則檢查：解析出的 rulesetId／kernel／simVersion／kind 必須是計畫要的。回傳問題清單（空＝通過）。 */
export function expectationProblems(it, rec) {
  const want = EXPECTED[it.rulesetId];
  if (!want) return [`ruleset ${it.rulesetId} is not in the plan rule table`];
  const bad = [];
  if (it.kind !== want.kind) bad.push(`kind ${it.kind} (want ${want.kind})`);
  if (rec.rulesetId !== it.rulesetId) bad.push(`resolved rulesetId ${rec.rulesetId} (want ${it.rulesetId})`);
  if (rec.mathKernel !== want.kernel) bad.push(`engine kernel ${rec.mathKernel} (want ${want.kernel})`);
  if (rec.setupMathKernel !== want.kernel) bad.push(`setup mathKernel ${rec.setupMathKernel} (want ${want.kernel})`);
  if (rec.simVersion !== want.simVersion) bad.push(`simVersion ${rec.simVersion} (want ${want.simVersion})`);
  return bad;
}

/** 跑一個計畫項目（tool／live），回傳完整紀錄（含逐 tick digest）。 */
export async function runItem(it) {
  const h = await loadHarness(it.kind === "tool" ? (it.env ?? "parity") : (H?.toolEnv ?? "parity"));
  const t0 = Date.now();
  let setup, engine, extra = {};
  if (it.kind === "tool") {
    setup = h.R.buildBalanceMatchSetup(it.seed, it.config, h.M, 1, h.R.mirroredRoster(it.seed, h.M),
      { blue: { kind: "binding", binding: h.binding(it.blue) }, red: { kind: "binding", binding: h.binding(it.red) } }, it.rulesetId).setup;
    const setupJson = JSON.stringify(setup);
    setup = JSON.parse(setupJson);
    engine = h.c1Assemble(setupJson).engine;
  } else if (it.kind === "live") {
    const { liveInputs, team } = await h.L.careerLiveInputs({ seed: it.seed, rulesetId: it.rulesetId });
    const out = h.U.prepareLiveMatch(liveInputs);
    if (!out.ok) throw new Error(`prepareLiveMatch ${out.stage}: ${JSON.stringify(out.errors).slice(0, 300)}`);
    setup = out.setup; engine = out.engine;
    extra = { opponent: team.id, opponentStyle: team.style ?? null, redKind: setup.tactic?.red?.kind ?? null, director: engine.director?.mode ?? null };
  } else throw new Error(`v26r: unknown item kind ${it.kind}`);
  const mathKernel = engine._simKernel?.id ?? "native";
  const D = it.kind === "tool" ? runDigest(engine, it.capSec) : runLiveDigest(engine, it.capSec);
  return {
    id: it.id, kind: it.kind, rulesetId: setup.rulesetId, seed: it.seed, engineSeed: setup.seed, simVersion: setup.ruleset?.simVersion ?? null,
    mathKernel, setupMathKernel: h.mathKernelOf(setup.ruleset), detFlag: engine._detMath ?? null, objectiveLayout: setup.objectiveLayout ?? null,
    setupHash: h.matchSetupHash(setup), ...extra,
    ticks: D.ticks, over: D.over, winner: D.winner, endT: D.endT, kills: D.kills, gold: D.gold, final: D.final,
    perTickSha256: perTickSha(D.perTick), ms: Date.now() - t0, item: it, perTick: D.perTick,
  };
}

/** 逐 tick 比對（錄的 vs 現在）。identical＝每個 tick digest＋ticks／winner／endT／final 全相同。 */
export function compareRun(a, b) {
  let first = -1; const n = Math.max(a.perTick.length, b.perTick.length);
  for (let k = 0; k < n; k++) if (a.perTick[k] !== b.perTick[k]) { first = k; break; }
  const fields = ["ticks", "winner", "endT", "final", "setupHash", "rulesetId", "mathKernel"].filter((f) => a[f] !== b[f]);
  return { identical: first === -1 && fields.length === 0, firstDifferentTick: first, differentFields: fields, ticksCompared: n };
}

/** 錄製檔內部一致性（每項：perTick 長度＝ticks+1、final＝最後一格、perTickSha256 相符、id 與 item 一致）。 */
export function fixtureIntegrityProblems(fx) {
  const bad = [];
  if (fx?.schema !== V26R_SCHEMA) bad.push(`schema ${fx?.schema}`);
  const order = fx?.itemOrder ?? [];
  if (!order.length) bad.push("no items");
  for (const id of order) {
    const r = fx.items?.[id];
    if (!r) { bad.push(`${id}: missing`); continue; }
    if (!Array.isArray(r.perTick) || r.perTick.length !== r.ticks + 1) bad.push(`${id}: perTick length ${r.perTick?.length} vs ticks+1 ${r.ticks + 1}`);
    else {
      if (r.final !== r.perTick[r.perTick.length - 1]) bad.push(`${id}: final ≠ last tick`);
      if (r.perTickSha256 !== perTickSha(r.perTick)) bad.push(`${id}: perTickSha256 mismatch`);
      if (!r.perTick.every((d) => /^[0-9a-f]{16}$/.test(d))) bad.push(`${id}: malformed digest`);
    }
    if (r.id !== id || r.item?.id !== id) bad.push(`${id}: id mismatch`);
  }
  return bad;
}

// ── CLI（錄製） ──────────────────────────────────────────────────────────────
const isMain = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2);
  const val = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
  const flag = (k) => args.includes(`--${k}`);
  const die = (code, msg) => { console.log(msg); console.log(`v26r golden capture RESULT=${["OK", "FAIL", "BLOCKED"][code]} exit=${code}`); process.exit(code); };
  if (!flag("capture")) die(2, "用法：node tools/v26r/v26r_golden.mjs --capture --plan=<plan json> --out=<fixture json> [--only=GT1,GL1] [--allow-dirty]");
  const planPath = val("plan"), outPath = val("out");
  if (!planPath || !outPath) die(2, "--plan 與 --out 都要給");
  const out = path.resolve(outPath);
  if (fs.existsSync(out)) die(2, `--out 已存在，不覆寫：${out}`);
  const planText = fs.readFileSync(path.resolve(planPath), "utf8"), plan = JSON.parse(planText);
  if (plan.schema !== V26R_PLAN_SCHEMA) die(2, `計畫 schema ${plan.schema} ≠ ${V26R_PLAN_SCHEMA}`);
  const ids = plan.items.map((x) => x.id);
  if (new Set(ids).size !== ids.length) die(2, "計畫裡有重複的 id");
  const only = val("only") ? val("only").split(",").map((s) => s.trim()).filter(Boolean) : null;
  if (only) { const unknown = only.filter((id) => !ids.includes(id)); if (unknown.length) die(2, `--only 有計畫裡沒有的 id：${unknown.join(",")}`); }
  const items = plan.items.filter((x) => !only || only.includes(x.id));
  const envs = [...new Set(plan.items.filter((x) => x.kind === "tool").map((x) => x.env ?? "parity"))];
  if (envs.length > 1) die(2, `工具項目的環境不只一種（${envs.join(",")}）：一個行程只能一種，計畫要拆開`);
  const toolEnv = envs[0] ?? "parity";

  const prov = gitProvenance(), allowDirty = flag("allow-dirty");
  if (prov.srcDirty && !allowDirty) die(2, `src 有未提交的改動，拒絕錄製（開發用才加 --allow-dirty）：\n  ${prov.srcDirtyFiles.join("\n  ")}`);
  //  Sprint 2A Recovery：v26 的指紋在凍結點由 git 物件重算（不拿目前清單算），與目前版本無關。
  const v26 = await frozenV26Fingerprint();
  const fp = { simVersion: v26.simVersion, computed: v26.recomputed, registered: v26.registered };
  if (plan.simVersion !== V26R_SIM_VERSION) die(2, `版本不符：計畫 ${plan.simVersion}、本工具 ${V26R_SIM_VERSION}`);
  if (!v26.ok || plan.fingerprint !== v26.registered) die(2, `v26 語意指紋不符（${v26.frozenAt} 重算 ${v26.recomputed}／${v26.recomputedVersion}、登記 ${v26.registered}、凍結表 ${v26.frozen}、計畫 ${plan.fingerprint}${v26.error ? "、" + v26.error : ""}）：v26 semantics changed: re-register`);

  console.log(`v26r golden 錄製：計畫 ${plan.planId}（${items.length}/${plan.items.length} 項${only ? "，--only" : ""}）　HEAD ${prov.gitHead?.slice(0, 8)}　src ${prov.srcDirty ? "有改動（--allow-dirty）" : "乾淨"}　指紋 ${fp.computed}　環境 ${toolEnv}`);
  const recs = {}, problems = [], t0 = Date.now();
  await loadHarness(toolEnv);
  for (const it of items) {
    const r = await runItem(it);
    const bad = expectationProblems(it, r);
    if (bad.length) problems.push(`${it.id}: ${bad.join("; ")}`);
    recs[it.id] = r;
    console.log(`  ${bad.length ? "❌" : "✅"} ${it.id} ${it.kind} ${r.rulesetId} seed=${it.seed} kernel=${r.mathKernel} sim=${r.simVersion} ticks=${r.ticks} winner=${r.winner} endT=${r.endT} final=${r.final} ${(r.ms / 1000).toFixed(1)}s${bad.length ? "　" + bad.join("; ") : ""}`);
  }
  if (problems.length) die(1, `計畫規則不符，不寫檔：\n  ${problems.join("\n  ")}`);
  const fixture = {
    schema: V26R_SCHEMA, planId: plan.planId, planSchema: plan.schema, planPath: path.relative(ROOT, path.resolve(planPath)).split(path.sep).join("/"), planSha256: sha256(planText),
    planRegisteredAt: plan.registeredAt ?? null, rule: plan.rule, digest: C1_DIGEST_VERSION, dt: DT, toolEnv, excludedKeys: [],
    allowDirty, partial: !!only, only, simVersion: fp.simVersion, fingerprint: fp.computed, fingerprintRegistered: fp.registered,
    provenance: { ...prov, node: process.version, platform: `${process.platform}-${process.arch}`, recordedAt: new Date().toISOString(), argv: args, harness: harnessHashes(), wallMs: Date.now() - t0 },
    itemOrder: items.map((x) => x.id), items: recs,
  };
  const bad = fixtureIntegrityProblems(fixture);
  if (bad.length) die(1, `錄製結果內部不一致：${bad.join("; ")}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out + ".tmp", JSON.stringify(fixture)); fs.renameSync(out + ".tmp", out);
  const sz = fs.statSync(out).size;
  die(0, `寫入 ${out}（${(sz / 1024).toFixed(0)} KB，檔案 sha256 ${sha256(fs.readFileSync(out)).slice(0, 16)}；${Object.values(recs).reduce((s, r) => s + r.ticks + 1, 0).toLocaleString("en-US")} 個 tick digest，${Math.round((Date.now() - t0) / 1000)} 秒）`);
}
