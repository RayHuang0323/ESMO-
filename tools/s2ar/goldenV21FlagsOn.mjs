// ============================================================================
//  tools/s2ar/goldenV21FlagsOn.mjs — Sprint 2A Recovery §3.1（TD-61）：v21 旗標開啟模式補驗的共用案例與執行函式
//
//  共用者：tools/s2ar/capture_golden_v21_flagson.mjs（錄）與 tools/check_career_golden_v21_r2.mjs（驗）。
//  兩邊吃同一份案例清單與同一套執行函式 ⇒「錄的時候怎麼跑」與「驗的時候怎麼跑」不可能分歧（同 matchGoldenV21a 的做法）。
//
//  兩份新 fixture（不覆寫任何舊檔；Owner 核准：新增 fixture 補驗、不得掩蓋歷史 FAIL、不改 v21 Director 任何行為）：
//   · match_golden_v21a_flagson_v21.json：3a-B 登記的 40 個 binding 案（24 bind-template＋16 bind-choice；id 清單取自
//     review/tactic-book-3a/3a-B_整合_golden_v21a分類.json，params 取自 tools/fixtures/match_golden_v21a.json，兩者都只讀），
//     改走 career.v21 路徑：careerLiveInputs({ seed, rulesetId: "career.v21" }) → 藍方 binding 換成該案的 templateId／choices → prepareLiveMatch。
//     ⚠ 這是 career 骨架（mirroredRoster(seed)、AI 隊伍對手、紅方＝AI 教練），不是 v21a 原 fixture 的 v20 liveRosters 骨架；
//       所以新值與原 fixture 的值不可比，也不取代它。
//     每案記錄 career 欄位（setupHash／phasesHash／finalHash／winner／duration／ruleset／director／laneFrame／redKind／dropped／layout）
//     與 v21a 的四欄（digest／streamHash／resultHash／configure 序列）。
//   · career_golden_v21_r2.json：tools/fixtures/career_golden_v21.json 的 24 案，在目前程式上原樣重錄（跑法與舊 gate 逐行相同）。
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

//  環境：與舊 gate check_career_golden_v21 相同（只開 ESMO_BALANCE_SKILLS）。其他 ESMO_BALANCE_* 一律拒跑（fail closed）。
const stray = Object.keys(process.env).filter((k) => k.startsWith("ESMO_BALANCE_") && !(k === "ESMO_BALANCE_SKILLS" && process.env[k] === "on"));
if (stray.length) { console.error(`unset these env vars first: ${stray.join(", ")}`); process.exit(2); }
process.env.ESMO_BALANCE_SKILLS = "on";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const { careerLiveInputs } = await imp("tools/lib/careerLiveInputs.mjs");
const { prepareLiveMatch } = await imp("src/useLocalServer.js");
const { stableStringify, stableHash } = await imp("src/platform/contracts/squadSnapshot.js");
const { SIMULATION_SEMANTICS_FINGERPRINTS, MOBA_SIMULATION_VERSION } = await imp("src/platform/contracts/simulationVersion.js");
const { LogicEngine } = await imp("src/LogicEngine.js");
const { createTacticPlan } = await imp("src/platform/tactics/tacticPlan.js");
const { bindTacticPlanToCurrentVersions } = await imp("src/battle/moba/tactics/tacticResolver.js");
const { runAndHash } = await imp("tools/lib/matchGolden.mjs");

export { stableStringify, stableHash, SIMULATION_SEMANTICS_FINGERPRINTS, MOBA_SIMULATION_VERSION };
export const PENDING = "PENDING_CAPTURE";
export const RULESET = "career.v21";
export const MATCH_SCHEMA = "esmo.golden-v21a-flagson.v1";
export const CAREER_SCHEMA = "esmo.career-golden.v21.r2";
export const MATCH_FILE = "match_golden_v21a_flagson_v21.json";
export const CAREER_FILE = "career_golden_v21_r2.json";
export const SRC = Object.freeze({
  v21a: "tools/fixtures/match_golden_v21a.json",
  classification: "review/tactic-book-3a/3a-B_整合_golden_v21a分類.json",
  flagsOff: "tools/fixtures/match_golden_v21a_flagsoff_v20.json",
  careerOld: "tools/fixtures/career_golden_v21.json",
});
export const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
export const sha16 = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
export const insideRepo = (p) => { const a = path.resolve(p).toLowerCase(), r = ROOT.toLowerCase(); return a === r || a.startsWith(r + path.sep); };

// ── 出處（execFileSync，不經 shell）─────────────────────────────────────────────
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim();
export function provenance() {
  const lines = (...p) => git("status", "--porcelain", "--", ...p).split("\n").filter(Boolean);
  return {
    gitHead: git("rev-parse", "HEAD"),
    gitTree: git("rev-parse", "HEAD^{tree}"),
    simVersion: MOBA_SIMULATION_VERSION,
    fingerprint: SIMULATION_SEMANTICS_FINGERPRINTS["moba-sim.v21"],
    srcDirty: lines("src"),
    toolsLibDirty: lines("tools/lib", "tools/balance"),
    node: process.version,
    recordedAt: new Date().toISOString(),
    sourceBlobs: Object.fromEntries(Object.entries(SRC).map(([k, rel]) => [k, git("hash-object", rel)])),
  };
}

// ── 案例清單 ────────────────────────────────────────────────────────────────
/** 40 個 binding 案：id 與順序＝3a-B 分類表（＝旗標關閉預期表的順序）；group／seed／params＝v21a 原 fixture（只讀）。 */
export function matchSpecs() {
  const fx = readJson(SRC.v21a), cls = readJson(SRC.classification);
  const byId = new Map(fx.cases.map((c) => [c.id, c]));
  return cls.rows.map((r) => {
    const c = byId.get(r.id);
    if (!c) throw new Error(`flagson: ${r.id} not in ${SRC.v21a}`);
    if (!["binding-template", "binding-choice"].includes(c.group) || c.path !== "live") throw new Error(`flagson: ${r.id} is not a live binding case`);
    return { id: c.id, group: c.group, seed: c.seed, params: c.params, v21aBindingHash: c.bindingHash };
  });
}
//  舊 gate（check_career_golden_v21.mjs:33-42）的 24 案，逐字複製；careerSpecs() 另外要求與舊 fixture 的 id／seed／choices 完全相同。
const CAREER_CASES = Object.freeze([
  ["phase-stance", { phases: { early: { stance: "aggressive" }, mid: { stance: "defensive" }, late: { stance: "scaling" } } }],
  ["phase-grouping", { phases: { early: { grouping: "group" }, late: { grouping: "group" } } }],
  ["phase-objective", { phases: { early: { objectiveOrder: "dragon" }, mid: { objectiveOrder: "baron" } } }],
  ["strong-early-mid", { phases: { early: { focusLane: "top" }, mid: { focusLane: "mid" } } }],
  ["quick-strong-bot", { phases: { early: { focusLane: "bot" }, mid: { focusLane: "bot" } } }],
  ["win-snowball", { winCondition: "earlySnowball" }],
  ["snowball-plus-player", { winCondition: "earlySnowball", phases: { early: { stance: "defensive" } } }],
  ["strong-plus-aggressive", { phases: { early: { stance: "aggressive", focusLane: "bot" }, mid: { stance: "aggressive", focusLane: "bot" } } }],
].flatMap(([id, choices]) => [11, 23, 29].map((seed) => ({ id: `${id}:s${seed}`, seed, choices }))));
export function careerSpecs() {
  const old = readJson(SRC.careerOld);
  const same = old.cases.length === CAREER_CASES.length && old.cases.every((c, i) => c.id === CAREER_CASES[i].id && c.seed === CAREER_CASES[i].seed && stableStringify(c.choices) === stableStringify(CAREER_CASES[i].choices));
  if (!same) throw new Error(`career r2: case list differs from ${SRC.careerOld}`);
  return CAREER_CASES;
}

// ── 探針（prototype 上的 pass-through 包裝：只記錄，原方法原樣回傳）────────────────
const PROBE = { ctx: null };
for (const name of Object.getOwnPropertyNames(LogicEngine.prototype)) {
  if (!/^configure|^enable/.test(name) || typeof LogicEngine.prototype[name] !== "function") continue;
  const orig = LogicEngine.prototype[name];
  LogicEngine.prototype[name] = function probed(...args) {
    const ctx = PROBE.ctx;
    if (ctx) {
      ctx.calls.push({ m: name, h: stableHash(stableStringify(args.length <= 1 ? args[0] : args)) });
      if (name === "configureMatch") ctx.phasesHash = sha16(stableStringify(args[0]?.phases ?? null));   // 同舊 gate 的 phasesHash
    }
    return orig.apply(this, args);
  };
}
function prepareObserved(liveInputs, id) {
  const ctx = { calls: [], phasesHash: null };
  PROBE.ctx = ctx;
  let out;
  try { out = prepareLiveMatch(liveInputs); } finally { PROBE.ctx = null; }
  if (!out?.ok) throw new Error(`${id}: ${out?.stage} ${JSON.stringify(out?.errors).slice(0, 200)}`);
  return { out, ctx };
}
const careerFields = (out, e, extra) => ({ ruleset: out.setup.rulesetId, director: e.director?.mode ?? null, laneFrame: e.director?.laneFrame ?? null,
  redKind: out.setup.tactic?.red?.kind ?? null, dropped: out.droppedChoices ?? [], layout: out.setup.objectiveLayout, ...extra });

function bindingOf(templateId, choices) {
  const created = createTacticPlan({ templateId, choices });
  if (!created.ok) throw new Error(`flagson: plan rejected ${templateId} ${JSON.stringify(choices)}`);
  const b = bindTacticPlanToCurrentVersions(created.plan);
  if (!b) throw new Error(`flagson: bind failed ${templateId}`);
  return b;
}

// ── 執行一案 ────────────────────────────────────────────────────────────────
/** binding 案在 career.v21 路徑上跑一場 ⇒ fixture 紀錄。 */
export async function recordMatch(spec) {
  const { templateId, choices } = spec.params;
  const { liveInputs, team } = await careerLiveInputs({ seed: spec.seed, rulesetId: RULESET, choices: templateId === "std" ? choices : {} });
  const binding = bindingOf(templateId, choices);
  if (templateId === "std" && stableStringify(binding) !== stableStringify(liveInputs.opts.tacticPlanBinding)) throw new Error(`${spec.id}: std binding differs from careerLiveInputs'`);
  liveInputs.opts = { ...liveInputs.opts, tacticPlanBinding: binding };
  const { out, ctx } = prepareObserved(liveInputs, spec.id);
  const e = out.engine;
  const { digest, streamHash } = runAndHash(e, { dt: 0.5, maxT: 3600, every: 20 });
  const snap = stableStringify(e.snapshot());
  return careerFields(out, e, {
    id: spec.id, group: spec.group, seed: spec.seed, params: spec.params, opponent: team.id,
    bindingHash: stableHash(stableStringify(binding)), v21aBindingHash: spec.v21aBindingHash,
    setupHash: out.setupHash, phasesHash: ctx.phasesHash, finalHash: sha16(snap), winner: e.winner ?? null, duration: e.t,
    digest, streamHash, resultHash: stableHash(snap), calls: ctx.calls,
  });
}
/** career 24 案之一：跑法與舊 gate record()（check_career_golden_v21.mjs:44-56）逐行相同；紀錄形狀也相同。 */
export async function recordCareer(c) {
  const { liveInputs, team } = await careerLiveInputs({ seed: c.seed, rulesetId: RULESET, choices: c.choices });
  const { out, ctx } = prepareObserved(liveInputs, c.id);
  const e = out.engine;
  for (let i = 1; i * 0.5 <= 3600 && !e.over; i++) e.tick(0.5);
  return { id: c.id, seed: c.seed, choices: c.choices, opponent: team.id, setupHash: out.setupHash, phasesHash: ctx.phasesHash, finalHash: sha16(stableStringify(e.snapshot())), winner: e.winner ?? null, duration: e.t,
    ...careerFields(out, e, {}) };
}

// ── 比對（純函式；負向自檢直接餵合成資料）──────────────────────────────────────
export const MATCH_FIELDS = Object.freeze(["group", "seed", "params", "opponent", "bindingHash", "setupHash", "phasesHash", "finalHash", "winner", "duration",
  "digest", "streamHash", "resultHash", "calls", "ruleset", "director", "laneFrame", "redKind", "dropped", "layout"]);
export const CAREER_FIELDS = Object.freeze(["seed", "choices", "opponent", "setupHash", "phasesHash", "finalHash", "winner", "duration", "ruleset", "director", "laneFrame", "redKind", "dropped", "layout"]);
/** @returns {{ problems: string[], matched: number }} 缺案／多案／順序／逐欄差異 */
export function compareCases(want, got, fields) {
  const problems = [], w = new Map(want.map((c) => [c.id, c])), g = new Map(got.map((c) => [c.id, c]));
  for (const id of w.keys()) if (!g.has(id)) problems.push(`missing case: ${id}`);
  for (const id of g.keys()) if (!w.has(id)) problems.push(`extra case: ${id}`);
  let matched = 0;
  for (const [id, a] of w) {
    const b = g.get(id);
    if (!b) continue;
    const d = fields.filter((k) => stableStringify(a[k] ?? null) !== stableStringify(b[k] ?? null));
    if (d.length) problems.push(`${id}: ${d.join(",")}`); else matched++;
  }
  if (!problems.length && want.map((c) => c.id).join("|") !== got.map((c) => c.id).join("|")) problems.push("case order differs");
  return { problems, matched };
}
/** 出處：釘點還是 PENDING ⇒ blocked；否則逐項比對。 */
export function provenanceStatus(fx, pins, currentFingerprint) {
  if (!pins || pins.gitHead === PENDING || pins.fingerprint === PENDING) return { blocked: true, problems: [] };
  const p = fx?.provenance ?? {}, problems = [];
  if (p.gitHead !== pins.gitHead) problems.push(`gitHead ${p.gitHead} != pinned ${pins.gitHead}`);
  if (p.fingerprint !== pins.fingerprint) problems.push(`fingerprint ${p.fingerprint} != pinned ${pins.fingerprint}`);
  if (p.fingerprint !== currentFingerprint) problems.push(`fingerprint ${p.fingerprint} != registered moba-sim.v21 ${currentFingerprint}`);
  if (!Array.isArray(p.srcDirty) || p.srcDirty.length) problems.push(`srcDirty ${JSON.stringify(p.srcDirty)}`);
  if (!Array.isArray(p.toolsLibDirty) || p.toolsLibDirty.length) problems.push(`toolsLibDirty ${JSON.stringify(p.toolsLibDirty)}`);
  if (!/^[0-9a-f]{40}$/.test(p.gitTree ?? "")) problems.push("gitTree missing");
  return { blocked: false, problems };
}
/** fixture 結構：schema、完整錄製、案例清單＝來源。 */
export function structureProblems(fx, schema, specs, keyFields) {
  const out = [];
  if (!fx) return ["fixture missing"];
  if (fx.schema !== schema) out.push(`schema ${fx.schema}`);
  if (fx.complete !== true || fx.limit != null) out.push(`partial capture (complete=${fx.complete}, limit=${fx.limit})`);
  if (fx.rulesetId !== RULESET) out.push(`rulesetId ${fx.rulesetId}`);
  const cases = fx.cases ?? [];
  if (cases.length !== specs.length) out.push(`case count ${cases.length} != ${specs.length}`);
  if (cases.map((c) => c.id).join("|") !== specs.map((c) => c.id).join("|")) out.push("case ids/order != source list");
  for (const [i, s] of specs.entries()) { const c = cases[i]; if (c && keyFields.some((k) => stableStringify(c[k] ?? null) !== stableStringify(s[k] ?? null))) out.push(`${s.id}: inputs differ from source`); }
  return out;
}
/** 語意：每案都是 career.v21／core.v1／teamRelative／紅方 AI 教練 binding／藍方選擇沒被拿掉。 */
export const semanticProblems = (recs) => recs.filter((r) => !(r.ruleset === RULESET && r.director === "core.v1" && r.laneFrame === "teamRelative" && r.redKind === "binding" && Array.isArray(r.dropped) && r.dropped.length === 0))
  .map((r) => `${r.id}: ${r.ruleset}/${r.director}/${r.laneFrame}/${r.redKind}/dropped=${JSON.stringify(r.dropped)}`);
/** 寫檔／比對用的正規文字（內容雜湊就算這個）。 */
export const fixtureText = (fx) => JSON.stringify(fx, null, 1) + "\n";
