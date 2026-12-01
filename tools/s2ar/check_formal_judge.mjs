#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/check_formal_judge.mjs — self-test of tools/s2ar/formal_judge.mjs (Sprint 2A Recovery J0 formal analysis script).
//  SYNTHETIC data only, plus one smoke run on the phase-0.5 baseline JSONL (development seeds; base judged against itself).
//  No match is simulated. The judge library (tools/lib/tactic_acceptance_v32.mjs) is only imported.
//
//  F1  complete synthetic world ⇒ JUDGED; both candidates ③ 成立; PM-1 numbers as constructed
//  F2  completeness ⇒ BLOCKED with no verdict: missing row, extra (duplicate) row, seed not in plan, srcDirty, gitHead mismatch,
//      candidate variant / fingerprint, missing registry, unexpected group, stress row without provenance
//  F3  PM-1 paired by (seed, tier), blue only (red counts ignored; row order irrelevant)
//  F4  ownCampsDiff is built and passed (own camps judged, own + enemy reported only)
//  F5  class A: N/A in career / tool, report only in the mechanism layer; A side in a product layer ⇒ BLOCKED
//  F6  selection (§5): ③ not met ⇒ never selected; gap < 0.01 ⇒ C1; larger PM-1 otherwise; none ⇒ no selection; 未評估 propagates
//  F7  external json missing ⇒「未評估」(① ⓐ ⓑ ④, ③ when only side bias is missing), never 成立
//  F8  markdown carries value / interval / n / threshold / library function name
//  F9  smoke: phase-0.5 baseline JSONL, base as "candidate" vs itself ⇒ PM-1 difference 0, not IMPROVED
//  F10 judge library and v3.1 library unchanged vs git HEAD
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as F from "./formal_judge.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const results = []; const ck = (name, ok, info = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "✅" : "❌"} ${name}${info ? "　" + info : ""}`); };
const J = (o) => JSON.stringify(o);
const t0 = Date.now();
const clone = (x) => JSON.parse(JSON.stringify(x));
/** No verdict at all: a BLOCKED report must not contain any judged field nor the exact string "PASS" / "IMPROVED". */
const noVerdict = (rep) => rep.status === "BLOCKED" && !rep.perCandidate && !rep.selection && !/"(PASS|IMPROVED|成立)"/.test(JSON.stringify(rep));

// ---------------------------------------------------------------------------- synthetic world
const HEAD = "a".repeat(40), FP = "fp0000000000000a";
const PLAN = {
  schema: "esmo.s2ar-formal-plan.v1",
  frozenValues: { basePm1Mean: 0.205, mmi: 0.0513, careerMatchesPerArm: 360, careerSeeds: { from: 1001, to: 1239, count: 120, tiers: ["low", "mid", "high"] } },
  candidates: { C1: { variant: "adaptive.v2.0-c1", fingerprint: FP }, C2: { variant: "adaptive.v2.0-c2", fingerprint: FP } },
  tactic: { layers: {
    career: { seeds: "1001..1239 odd (120)", tiers: ["low", "mid", "high"], arms: [{ arm: "off", ruleset: "career.v26" }, { arm: "base", ruleset: "career.v26" }, { arm: "cand", ruleset: "career.v27", candidate: "C1", variant: "adaptive.v2.0-c1" }, { arm: "cand", ruleset: "career.v27", candidate: "C2", variant: "adaptive.v2.0-c2" }] },
    tool: { seeds: "2001..2199 odd (100)", cfg: ["inv", "AB", "BA"], arms: [{ arm: "off", ruleset: "balanceTool.v26" }, { arm: "base", ruleset: "balanceTool.v26" }, { arm: "cand", ruleset: "balanceTool.v27", candidate: "C1", variant: "adaptive.v2.0-c1" }, { arm: "cand", ruleset: "balanceTool.v27", candidate: "C2", variant: "adaptive.v2.0-c2" }] },
    mech: { seeds: "3001..3059 odd (30)", arms: [{ arm: "base", ruleset: "balanceTool.v26" }, { arm: "cand", ruleset: "balanceTool.v27", candidate: "C1", variant: "adaptive.v2.0-c1" }, { arm: "cand", ruleset: "balanceTool.v27", candidate: "C2", variant: "adaptive.v2.0-c2" }] },
    stress: { seeds: "4001.. odd, stop at 75 effective, max 4239" },
  } },
};
const VARIANT = { off: null, base: F.BASE_VARIANT, C1: "adaptive.v2.0-c1", C2: "adaptive.v2.0-c2" };
const odd = (a, n) => Array.from({ length: n }, (_, i) => a + 2 * i);
const side = (posture, o = {}) => ({ posture, intentClass: null, departures: 0, arrived: 0, deaths: 10, towerDeaths: 0, ownCampKills: 20, enemyCampKills: 1, duoDepartures: 0, ...o });
const start = (S, o = {}) => ({ side: S, t: 100, n: 1, arrived: true, endReason: "done", endVisible: true, tAliveAtStart: true, duo: null, ...o });
/**
 * opts per label: pm1(seed, slot) ⇒ blue count; redPm1; blue / red side overrides; startsFn(row) for extra starts.
 */
function rowsFor(layer, label, o = {}) {
  const P = PLAN.tactic.layers[layer], arm = P.arms.find((a) => (a.candidate ?? a.arm) === label);
  const seeds = F.parseSeedSpec(P.seeds), slots = layer === "career" ? P.tiers : layer === "tool" ? P.cfg : ["inv"];
  const active = label !== "off";
  const rows = [];
  for (const seed of seeds) for (const slot of slots) {
    const postures = layer === "career" ? { blue: "auto", red: null } : layer === "tool" ? { blue: "auto", red: "auto" } : { blue: "aggressive", red: "aggressive" };
    const sides = {}, starts = [], dq1 = {};
    for (const S of ["blue", "red"]) {
      const invades = active && postures[S] !== null;
      sides[S] = side(postures[S], { departures: invades ? 1 : 0, arrived: invades ? 1 : 0, duoDepartures: layer === "mech" && invades ? 1 : 0, ...(o.side?.(S, seed, slot) ?? {}) });
      if (invades) starts.push(start(S, layer === "mech" ? { n: 2, duo: { gathered: true, arrive: { both: true, gap: 1 }, end: null } } : {}));
      dq1[S] = { departures: sides[S].departures, deadAtStart: 0, unknown: 0 };
    }
    if (o.starts) starts.push(...o.starts(seed, slot));
    const blue = o.pm1 ? o.pm1(seed, slot) : 0;
    rows.push({ schema: F.MEASURE_SCHEMA, seed, layer, tier: layer === "career" ? slot : null, cfg: layer === "career" ? null : slot, arm: arm.arm, variantRequested: arm.variant ?? null, candidateId: arm.candidate ?? null, candidateFingerprint: arm.candidate ? FP : null, rulesetId: arm.ruleset,
      provenance: { gitHead: HEAD, srcDirty: false, simVersion: "moba-sim.v27", fpComputed: FP, fpRegistered: FP, node: "v24" }, ticks: 2400, over: true, winner: "blue", endT: 1200, kernel: "det.v2",
      variant: VARIANT[label], sides, pm1: { blue: { count: blue, weighted: blue * 0.8, events: [] }, red: { count: o.redPm1 ?? 0, weighted: 0, events: [] } }, dq1,
      duoWaits: active ? { partnerMaxSec: 10, leaderHoldMaxSec: 5, regroupHoldMaxSec: 0 } : null, starts });
  }
  return rows;
}
function stressRows(label, ruleset) {
  const rows = [];
  for (const seed of odd(4001, 75)) F.STRESS_COMBOS.forEach((c, i) => { const [cfg, layout] = c.split("|");
    const cand = label !== "base";
    rows.push({ seed, cfg, layout, arm: cand ? "cand" : "base", variantRequested: cand ? VARIANT[label] : null, variant: VARIANT[label], candidateId: cand ? label : null, candidateFingerprint: cand ? FP : null,
      rulesetId: ruleset, completed: true, injected: true, over: true, winner: i % 2 ? "red" : "blue",
      nexusHits: 3, noWaveHits: 0, provenance: { gitHead: HEAD, srcDirty: false, fpComputed: FP, fpRegistered: FP } }); });
  return rows;
}
const basePm1 = (seed) => (seed % 3 === 0 ? 1 : 0);
/** Good world: C1 = base + 1 on tier low (mean d = 1/3); C2 = C1 + extra (c2Extra(seed, slot)). */
function world({ c1 = {}, c2 = {}, c2Extra = () => 0 } = {}) {
  const groups = {};
  for (const layer of ["career", "tool"]) { groups[`${layer}|off`] = rowsFor(layer, "off", { pm1: basePm1 }); groups[`${layer}|base`] = rowsFor(layer, "base", { pm1: basePm1 }); }
  groups["career|C1"] = rowsFor("career", "C1", { pm1: (s, t) => basePm1(s) + (t === "low" ? 1 : 0), redPm1: 5, ...c1 });
  groups["career|C2"] = rowsFor("career", "C2", { pm1: (s, t) => basePm1(s) + (t === "low" ? 1 : 0) + c2Extra(s, t), redPm1: 7, ...c2 });
  for (const c of ["C1", "C2"]) { groups[`tool|${c}`] = rowsFor("tool", c, { pm1: basePm1 }); groups[`mech|${c}`] = rowsFor("mech", c); }
  groups["mech|base"] = rowsFor("mech", "base");
  const stress = [...stressRows("base", "balanceTool.v26"), ...stressRows("C1", "balanceTool.v27"), ...stressRows("C2", "balanceTool.v27")];
  return { groups, stress };
}
const EXT = { sideBias: { C1: { verdict: "PASS" }, C2: { verdict: "PASS" } }, perf: { C1: { budget: true, formal: true }, C2: { budget: true, formal: false } }, technical: { C1: { technicalQuality: true }, C2: { technicalQuality: true } } };
const run = (w, ext = EXT, plan = PLAN) => F.judgeFormal({ plan, groups: w.groups, stressRows: w.stress, ext });

// ---------------------------------------------------------------------------- F1
const W = world({ c2Extra: (s, t) => (s === 1001 && t === "mid" ? 1 : 0) });   // C2 − C1 = 1/360 ≈ 0.0028 < 0.01
const good = run(W);
const g1 = good.perCandidate?.C1, g2 = good.perCandidate?.C2;
ck("F1 完整合成資料 ⇒ JUDGED；C1、C2 的 ③ 都成立；② 成立；PM-1 C1 = 1/3、IMPROVED；壓力 combos 8、E7/E2/E3 PASS",
  good.status === "JUDGED" && g1.researchStatus === "成立" && g2.researchStatus === "成立" && g1.levels["② 絕對戰術品質"] === "成立"
    && Math.abs(g1.pm1.point - 1 / 3) < 1e-12 && g1.pm1.verdict === "IMPROVED" && g1.pm1.n === 360 && g1.stressInput.combos === 8 && g1.stress.verdict === "PASS",
  J({ status: good.status, r: [g1?.researchStatus, g2?.researchStatus], missing: g1?.research.missing, pm1: g1?.pm1.point, stress: g1?.stressInput }));
ck("F1b 外部輸入齊全：C1 ④ 成立；C2 ⓑ 不成立 ⇒ ④ 不成立",
  g1.levels["④ ELIGIBLE"] === "成立" && g2.levels["ⓑ 正式效能"] === "不成立" && g2.levels["④ ELIGIBLE"] === "不成立", J({ c1: g1.levels, c2: g2.levels }));

// ---------------------------------------------------------------------------- F2 completeness
const blocked = (name, mutate) => { const w = clone(W); mutate(w); const rep = run(w); const bad = rep.integrity.checks.filter((c) => !c.ok).map((c) => c.id); return { name, rep, bad, ok: noVerdict(rep) && bad.length > 0 }; };
const cases = [
  blocked("缺列", (w) => w.groups["career|C1"].pop()),
  blocked("多列（重複）", (w) => w.groups["tool|base"].push(clone(w.groups["tool|base"][0]))),
  blocked("seed 不符", (w) => { w.groups["career|base"][0].seed = 9999; }),
  blocked("srcDirty", (w) => { w.groups["mech|C2"][3].provenance.srcDirty = true; }),
  blocked("gitHead 不一致", (w) => { w.groups["tool|off"][5].provenance.gitHead = "b".repeat(40); }),
  blocked("候選 variant 不符", (w) => { w.groups["career|C2"][0].variant = "adaptive.v1.6"; }),
  blocked("候選指紋不符", (w) => { for (const r of w.groups["tool|C1"]) { r.provenance.fpComputed = "ffff"; r.provenance.fpRegistered = "ffff"; } }),
  blocked("層不符（工具列放進生涯檔）", (w) => { w.groups["career|C1"][0].layer = "tool"; }),
  blocked("計畫外的臂", (w) => { w.groups["career|C3"] = clone(w.groups["career|C1"]); }),
  blocked("壓力列缺 provenance", (w) => { delete w.stress[0].provenance; }),
  blocked("候選列缺 candidateId", (w) => { w.groups["mech|C1"][2].candidateId = null; }),
  blocked("候選列 candidateFingerprint 不符", (w) => { w.groups["tool|C2"][1].candidateFingerprint = "fp000000000000ff"; }),
  blocked("候選壓力列指紋不符", (w) => { const r = w.stress.find((x) => x.candidateId === "C2"); r.candidateFingerprint = "fp000000000000ff"; }),
  blocked("θ 選擇的列混進正式資料", (w) => { w.groups["career|C1"][7].theta = 0.4; }),
  blocked("壓力有效 seed 不足且未走到上限", (w) => { w.stress = w.stress.filter((r) => !(r.variantRequested === "adaptive.v2.0-c1" && r.seed > 4100)); }),
];
const noReg = clone(PLAN); delete noReg.candidates; const repNoReg = run(W, EXT, noReg);
const badArm = clone(PLAN); badArm.tactic.layers.tool.arms[2].arm = "base"; const repBadArm = run(W, EXT, badArm);
const badVar = clone(PLAN); badVar.tactic.layers.mech.arms[1].variant = "adaptive.v2.0-c2"; const repBadVar = run(W, EXT, badVar);
ck("F2 計畫的候選臂不是 cand＋variant、或 variant 與登記不符 ⇒ BLOCKED（J0：沒有研究規則集）",
  noVerdict(repBadArm) && repBadArm.integrity.checks[0].id === "plan" && noVerdict(repBadVar) && repBadVar.integrity.checks[0].id === "plan",
  J([repBadArm.integrity.checks[0].detail, repBadVar.integrity.checks[0].detail]));
for (const c of cases) ck(`F2 完整性擋下：${c.name} ⇒ BLOCKED，無任何判定`, c.ok, J(c.bad));
ck("F2 計畫沒有候選登記（TODO_MAIN CANDIDATE_REGISTRY_IN_PLAN）⇒ BLOCKED", noVerdict(repNoReg) && repNoReg.integrity.checks.some((c) => c.id === "registry:C1" && !c.ok));
const gitBad = cases[4].bad, dirtyBad = cases[3].bad;
ck("F2 失敗項目指名正確（gitHead-consistent、provenance:mech|C2、rows:career|C1）",
  gitBad.includes("gitHead-consistent") && dirtyBad.includes("provenance:mech|C2") && cases[0].bad.includes("rows:career|C1"), J({ gitBad, dirtyBad, miss: cases[0].bad }));

// ---------------------------------------------------------------------------- F3 PM-1 pairing, blue only
const cR = W.groups["career|C1"], bR = W.groups["career|base"];
const recs = F.pm1Records(cR, [...bR].reverse());
const pairedOk = recs.every((r) => { const b = bR.find((x) => x.seed === r.seed && x.tier === r.tier); return r.base === b.pm1.blue.count && r.cand - r.base === (r.tier === "low" ? 1 : 0); });
const shuffled = clone(W); shuffled.groups["career|base"].reverse(); shuffled.groups["career|C1"].sort((a, b) => b.seed - a.seed);
const sh = run(shuffled);
ck("F3 PM-1 依 (seed, tier) 配對、只計 pm1.blue.count（候選紅方 5 場場都有，不影響）；列順序打亂結果相同",
  pairedOk && recs.length === 360 && g1.pm1.candMean - g1.pm1.baseMean === g1.pm1.point && sh.perCandidate.C1.pm1.point === g1.pm1.point && sh.perCandidate.C1.pm1.lower === g1.pm1.lower,
  J({ point: g1.pm1.point, candMean: g1.pm1.candMean, baseMean: g1.pm1.baseMean }));

// ---------------------------------------------------------------------------- F4 ownCampsDiff
const wOwn = world({ c1: { side: (S) => (S === "blue" ? { ownCampKills: 19, enemyCampKills: 3 } : {}) } });   // own −1, own+enemy +1
const own = run(wOwn).perCandidate.C1, vp = F.vsBasePairs(wOwn.groups["career|C1"], wOwn.groups["career|base"], F.PAIR_SIDES.career);
const s6 = own.research.perLayer.career.S6relDetail;
ck("F4 S6 自家營地 NI 有傳 ownCampsDiff（−1 ⇒ WORSE，③ 不成立），自家＋敵方合計（+1）只報",
  vp.every((p) => p.ownCampsDiff === -1 && p.campsDiff === 1) && own.research.perLayer.career.S6rel === "WORSE" && s6.ownCamps.point === -1 && s6.totalReportOnly.camps.point === 1
    && own.research.missing.includes("S6rel.career=WORSE") && own.researchStatus === "不成立",
  J({ s6: own.research.perLayer.career.S6rel, own: s6.ownCamps.point, total: s6.totalReportOnly.camps.point }));

// ---------------------------------------------------------------------------- F5 class A
const aE = g1.entries.filter((e) => /活躍度 A/.test(e.id));
const wA = clone(W); wA.groups["career|C1"][0].sides.blue.posture = "aggressive"; const repA = run(wA);
ck("F5 A 類：生涯／工具標 N/A（不判定）、機制層只報（n = 60、REPORT_ONLY）；② 只判 N、T；生涯出現 A 邊場 ⇒ BLOCKED",
  aE.find((e) => e.id === "career 活躍度 A")?.verdict === F.CLASS_A_LABEL && aE.find((e) => e.id === "tool 活躍度 A")?.verdict === F.CLASS_A_LABEL
    && aE.find((e) => /機制層/.test(e.id))?.verdict === "REPORT_ONLY" && aE.find((e) => /機制層/.test(e.id))?.n === 60
    && J(g1.absolute.layers.career.classes) === J(["N", "T"]) && J(g1.absolute.layers.tool.classes) === J(["T"])
    && noVerdict(repA) && repA.integrity.checks.some((c) => c.id === "classA:career|C1" && !c.ok),
  J(aE.map((e) => [e.id, e.verdict, e.n])));

// ---------------------------------------------------------------------------- F6 selection
ck("F6 兩個都成立、PM-1 差 0.0028 < 0.01 ⇒ 選 C1（C2 點估計較大）", good.selection.selected === "C1" && g2.pm1.point > g1.pm1.point, J(good.selection));
const wBig = world({ c2Extra: (s, t) => (t === "mid" ? 1 : 0) }), big = run(wBig);
ck("F6 C2 大 1/3 ≥ 0.01 ⇒ 選 C2", big.selection.selected === "C2", J(big.selection));
const hidden = { starts: () => [start("blue", { endReason: "stolen", endVisible: false })] };
const wL1 = world({ c2Extra: (s, t) => (t === "mid" ? 1 : 0), c2: hidden }), l1 = run(wL1);
ck("F6 C2 的 PM-1 較大但 L1 不成立（③ 不成立）⇒ 不能被選，選 C1",
  l1.perCandidate.C2.researchStatus === "不成立" && l1.perCandidate.C2.pm1.point > l1.perCandidate.C1.pm1.point && l1.selection.selected === "C1"
    && l1.perCandidate.C2.research.missing.includes("L1.career=FAIL"), J({ sel: l1.selection, miss: l1.perCandidate.C2.research.missing }));
const wNone = world({ c1: hidden, c2: hidden }), none = run(wNone);
ck("F6 兩個 ③ 都不成立 ⇒ 不選", none.selection.status === "NONE" && none.selection.selected === null, J(none.selection));
const S = F.selectCandidate;
const u = [S([{ id: "C1", research: "不成立", pm1Point: 0.5 }, { id: "C2", research: "成立", pm1Point: 0.1 }]), S([{ id: "C1", research: "成立", pm1Point: 0.1 }, { id: "C2", research: "成立", pm1Point: 0.1099 }]),
  S([{ id: "C1", research: "成立", pm1Point: 0.1 }, { id: "C2", research: "成立", pm1Point: 0.111 }]), S([{ id: "C1", research: "成立", pm1Point: 0.2 }, { id: "C2", research: F.NOT_EVALUATED, pm1Point: 0.3 }])];
ck("F6 selectCandidate：③ 不成立的 0.5 不選、差 0.0099 ⇒ C1、差 0.011 ⇒ C2、任一 ③ 未評估 ⇒ 選定未評估",
  u[0].selected === "C2" && u[1].selected === "C1" && u[2].selected === "C2" && u[3].status === F.NOT_EVALUATED && u[3].selected === null, J(u.map((x) => x.selected ?? x.status)));

// ---------------------------------------------------------------------------- F7 external json missing
const noExt = run(W, {}), ne = noExt.perCandidate.C1.levels;
ck("F7 外部 json 全缺：① ⓐ ⓑ ④「未評估」；③ 只缺紅藍 ⇒「未評估」；選定「未評估」；沒有任何一項當成成立",
  ne["① 技術品質"] === F.NOT_EVALUATED && ne["ⓐ 分層預算"] === F.NOT_EVALUATED && ne["ⓑ 正式效能"] === F.NOT_EVALUATED && ne["④ ELIGIBLE"] === F.NOT_EVALUATED
    && ne["③ 研發資格"] === F.NOT_EVALUATED && ne["② 絕對戰術品質"] === "成立" && noExt.selection.status === F.NOT_EVALUATED && !noExt.perCandidate.C1.conclusions.levels.eligible.ok
    && Object.values(noExt.external).every((v) => v === F.NOT_EVALUATED),
  J({ levels: ne, sel: noExt.selection.status }));
const partExt = run(W, { sideBias: EXT.sideBias }), pe = partExt.perCandidate.C1.levels;
ck("F7 只給紅藍：③ 成立、選定 C1；① ⓐ ⓑ ④ 仍「未評估」", pe["③ 研發資格"] === "成立" && partExt.selection.selected === "C1" && pe["④ ELIGIBLE"] === F.NOT_EVALUATED && pe["① 技術品質"] === F.NOT_EVALUATED, J(pe));

// ---------------------------------------------------------------------------- F8 markdown
const md = F.toMarkdown(good), mdB = F.toMarkdown(cases[0].rep);
const pmLine = md.split("\n").find((l) => l.startsWith("| PM-1（藍方"));
ck("F8 Markdown：每列有判定／數值／區間／樣本數／門檻／函式名；BLOCKED 版不含判定、列出 TODO_MAIN",
  !!pmLine && pmLine.includes("`judgePm1`") && pmLine.includes("IMPROVED") && pmLine.includes("0.0513") && pmLine.includes("| 360 |") && md.includes("`judgeS6Rel`") && md.includes("`judgeMechanism`")
    && md.includes("`judgeStress`") && md.includes("選定：**C1**") && mdB.includes("BLOCKED") && !/IMPROVED|\| PASS \|/.test(mdB) && F.TODO_MAIN.every((t) => md.includes(t.id)),
  pmLine?.slice(0, 160));

// ---------------------------------------------------------------------------- F9 smoke on the real baseline JSONL
const DATA = "C:/Users/ifikn/esmo-measure/sprint2a-recovery/phase05/data";
if (!fs.existsSync(DATA)) ck("F9 冒煙：基準 JSONL 存在", false, DATA);
else {
  const { groups: raw, errors } = F.loadData(path.join(ROOT, "__no_such_dir__"));   // exercise the missing-folder path
  const real = {}, errs = [];
  for (const f of fs.readdirSync(DATA).filter((x) => /^(career|tool|mech)_(off|base)_s\d\.jsonl$/.test(x))) {
    const [layer, label] = f.split("_");
    (real[`${layer}|${label}`] ??= []).push(...fs.readFileSync(path.join(DATA, f), "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l)));
  }
  //  base rows relabelled as a candidate arm (arm "cand" + variant + identity fields), the J0 shape of a candidate row
  const asCand = (rows) => rows.map((r) => ({ ...r, arm: "cand", variantRequested: F.BASE_VARIANT, candidateId: "C1", candidateFingerprint: r.provenance.fpComputed }));
  const groups = { ...real, "career|C1": asCand(real["career|base"]), "tool|C1": asCand(real["tool|base"]), "mech|C1": asCand(real["mech|base"]) };
  const r0 = real["career|base"][0].provenance;
  const plan = { frozenValues: { basePm1Mean: 0.205, mmi: 0.0513, careerMatchesPerArm: 600 }, candidates: { C1: { variant: F.BASE_VARIANT, fingerprint: r0.fpComputed } },
    tactic: { layers: {
      career: { seeds: "283001..283399 odd (200)", tiers: ["low", "mid", "high"], arms: [{ arm: "off", ruleset: "career.v26" }, { arm: "base", ruleset: "career.v26" }, { arm: "cand", ruleset: "career.v26", candidate: "C1", variant: F.BASE_VARIANT }] },
      tool: { seeds: "283001..283199 odd (100)", cfg: ["inv", "AB", "BA"], arms: [{ arm: "off", ruleset: "balanceTool.v26" }, { arm: "base", ruleset: "balanceTool.v26" }, { arm: "cand", ruleset: "balanceTool.v26", candidate: "C1", variant: F.BASE_VARIANT }] },
      mech: { seeds: "283001..283199 odd (100)", arms: [{ arm: "base", ruleset: "balanceTool.v26" }, { arm: "cand", ruleset: "balanceTool.v26", candidate: "C1", variant: F.BASE_VARIANT }] },
      stress: { seeds: "4001.. odd, stop at 75 effective, max 4239" } } } };
  //  stress: no real stress data exists for the dev seeds ⇒ synthetic rows (same gitHead) so that completeness does not block; stress is not what this smoke checks
  const st0 = stressRows("base", "balanceTool.v26").map((r) => ({ ...r, provenance: { gitHead: r0.gitHead, srcDirty: false, fpComputed: r0.fpComputed, fpRegistered: r0.fpComputed } }));
  const st = [...st0, ...st0.map((r) => ({ ...r, arm: "cand", variantRequested: F.BASE_VARIANT, candidateId: "C1", candidateFingerprint: r0.fpComputed }))];
  const rep = F.judgeFormal({ plan, groups, stressRows: st, ext: {} });
  const p = rep.perCandidate?.C1?.pm1;
  ck("F9 冒煙（phase05 真實 JSONL，base 當候選比自己）：JUDGED、600 對、PM-1 差 = 0（區間 [0, 0]）、不是 IMPROVED；③ 不成立、不選",
    rep.status === "JUDGED" && p.n === 600 && p.point === 0 && p.lower === 0 && p.upper === 0 && p.verdict !== "IMPROVED" && rep.perCandidate.C1.researchStatus === "不成立" && rep.selection.status === "NONE"
      && errors.length === 1 && Object.keys(raw).length === 0,
    J({ status: rep.status, bad: rep.integrity.checks.filter((c) => !c.ok).map((c) => c.id), pm1: p && { n: p.n, point: p.point, lower: p.lower, upper: p.upper, verdict: p.verdict, base: p.baseMean },
      L1: rep.perCandidate?.C1?.research.perLayer.career.L1.hiddenEnds, s5abs: rep.perCandidate?.C1?.absolute.layers.career.s5abs.verdict }));
  globalThis.SMOKE = rep;
}

// ---------------------------------------------------------------------------- F10 libraries untouched
let diff = "ERR";
try { diff = execFileSync("git", ["-C", ROOT, "status", "--porcelain", "--", "tools/lib/tactic_acceptance_v32.mjs", "tools/lib/tactic_acceptance_v31.mjs", "tools/s2ar/tactic_measure.mjs", "tools/s2ar/tactic_stress.mjs"], { encoding: "utf8" }); } catch (e) { diff = String(e.message); }
ck("F10 判定庫 v3.2／v3.1、量測工具 tactic_measure／tactic_stress 與 git HEAD 相同（未修改）", diff.trim() === "", diff.trim());

// ---------------------------------------------------------------------------- F11 TD-TAC-71: --stress folder reads only stress_*.jsonl
{
  const os = await import("node:os");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "s2ar-tdtac71-")), sub = path.join(d, "arm2"); fs.mkdirSync(sub);
  for (const f of [path.join(d, "stress_base.jsonl"), path.join(sub, "stress_cand_x.jsonl"), path.join(d, "batches.jsonl"), path.join(d, "interruptions.jsonl"), path.join(sub, "batches.jsonl")]) fs.writeFileSync(f, "{}\n");
  const got = F.stressFilesOf(d).map((f) => path.relative(d, f).replace(/\\/g, "/")).sort();
  const explicit = F.stressFilesOf(path.join(d, "batches.jsonl"));
  ck("F11 TD-TAC-71：--stress 資料夾只讀 stress_*.jsonl（batches／interruptions 不讀）；明確給的檔案照讀",
    J(got) === J(["arm2/stress_cand_x.jsonl", "stress_base.jsonl"]) && explicit.length === 1, J({ got, explicit }));
  fs.rmSync(d, { recursive: true, force: true });
}

console.log(`\nTODO_MAIN：${F.TODO_MAIN.map((t) => t.id).join("、")}（${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
const pass = results.filter((r) => r.ok).length;
console.log(`check_formal_judge：${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exit(pass === results.length ? 0 : 1);
