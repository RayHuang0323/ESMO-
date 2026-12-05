#!/usr/bin/env node
// ============================================================================
//  tools/mfr/mfr_judge.mjs — MFR verdicts for line A (heroRevive v1, per hero) and line C (v19push, C vs A). Contract 01_盤點與事前契約.md §3.3 / §5.3.
//
//  Statistics are the TDR judge's (tools/tdr/td_judge.mjs @ 57994c3d): seed-cluster bootstrap (B = 10,000, LCG seed 20261205), percentile 95% CI,
//  paired by seed (only seeds that have every needed arm enter). Verdict words: IMPROVED / NI / WORSE / INCONCLUSIVE / PASS / FAIL / REPORT.
//  Power: for every NI gate, requiredN = n × (hw × k / (1.96 × margin))², k = 3.24 one-sided / 3.605 band (false-fail ≤ 10% at a true 0).
//
//  --plan mode (contract §5.3 sample-size rule, the G3_CA lesson): given DEV rows and the planned seeds per plan, check gate by gate that EVERY arm
//  the gate uses has ≥ requiredN seeds; gates whose requiredN exceeds the cap become REPORT-ONLY in the written plan, before any formal match.
//    node tools/mfr/mfr_judge.mjs --dir=<folder of *.jsonl> [--json=<out>] [--md=<out>] [--B=10000]
//    node tools/mfr/mfr_judge.mjs --plan --dir=<dev folder> --commit=<seeds> --crb=<seeds> --revive=<seeds> --out=<plan json>
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const JUDGE_VERSION = "mfr-judge.v1";
export const CAPS = Object.freeze({ commit: 600, crb: 1500, revive: 100 });
const SIDES = ["blue", "red"];
export const HEROES = Object.freeze(["shengguang", "shiguang"]);
function lcg(seed) { let y = seed >>> 0; return () => ((y = (Math.imul(y, 1664525) + 1013904223) >>> 0) / 4294967296); }

export function loadRows(dir) {
  const rows = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".jsonl")).sort())
    for (const l of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) if (l.trim()) rows.push(JSON.parse(l));
  return rows;
}
const clustersOf = (rows, plan, filter = null) => {
  const m = new Map();
  for (const r of rows) if (r.plan === plan && (!filter || filter(r))) { if (!m.has(r.seed)) m.set(r.seed, []); m.get(r.seed).push(r); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
};
const sum = (a) => a.reduce((x, y) => x + y, 0);
const both = (r, k) => r.sides.blue[k] + r.sides.red[k];
export function boot(clusters, stat, B = 10000, seed = 20261205) {
  const point = stat(clusters);
  const rnd = lcg(seed), n = clusters.length, vals = [];
  for (let b = 0; b < B; b++) { const s = new Array(n); for (let i = 0; i < n; i++) s[i] = clusters[Math.floor(rnd() * n)]; const v = stat(s); if (Number.isFinite(v)) vals.push(v); }
  vals.sort((a, b) => a - b);
  return { point, lo: vals[Math.floor(0.025 * vals.length)], hi: vals[Math.ceil(0.975 * vals.length) - 1], n };
}
const armRows = (cl, arm) => cl.flatMap((c) => c.filter((r) => r.arm === arm));
const pairable = (clusters, arms) => clusters.filter((c) => arms.every((a) => c.some((r) => r.arm === a)));
const perMatch = (rows, f) => (rows.length ? sum(rows.map(f)) / rows.length : NaN);
const diffStat = (a, b, f) => (cl) => perMatch(armRows(cl, b), f) - perMatch(armRows(cl, a), f);
const ratioStat = (a, b, num, den) => (cl) => { const rb = armRows(cl, b), ra = armRows(cl, a); return (sum(rb.map(num)) / sum(rb.map(den))) / (sum(ra.map(num)) / sum(ra.map(den))); };

function verdict(ci, g) {
  if (!ci || !Number.isFinite(ci.point)) return "NO_DATA";
  if (g.kind === "report") return "REPORT";
  if (g.kind === "improve") {
    const ok = g.dir > 0 ? ci.lo > g.null && ci.point >= g.mmi : ci.hi < g.null && ci.point <= g.mmi;
    const worse = g.dir > 0 ? ci.hi < g.null : ci.lo > g.null;
    return ok ? "IMPROVED" : worse ? "WORSE" : "INCONCLUSIVE";
  }
  if (g.kind === "min") return ci.point >= g.point && ci.lo > g.lo ? "PASS" : "FAIL";
  if (g.kind === "ni_lo") return ci.lo > g.margin ? "NI" : ci.hi <= g.margin ? "WORSE" : "INCONCLUSIVE";
  if (g.kind === "ni_hi") return ci.hi < g.margin ? "NI" : ci.lo >= g.margin ? "WORSE" : "INCONCLUSIVE";
  if (g.kind === "ni_band") return ci.lo > g.lo && ci.hi < g.hi ? "NI" : (ci.hi <= g.lo || ci.lo >= g.hi) ? "WORSE" : "INCONCLUSIVE";
  if (g.kind === "zero") return ci.point === 0 ? "PASS" : "FAIL";
  return "?";
}
export function requiredN(ci, g) {
  if (!ci || !Number.isFinite(ci.lo) || !Number.isFinite(ci.hi)) return null;
  const hw = (ci.hi - ci.lo) / 2;
  if (!(hw > 0)) return null;
  if (g.kind === "min") {
    //  CI lower bound must clear g.lo when the true rate equals the dev estimate: the margin is (dev point − g.lo), k = 3.24 as for NI.
    //  (dev fix 2026-12-05, before F0: the first version used |g.point − g.lo| — the gap between the two thresholds, independent of the data —
    //   which asked 145 seeds for a rate of 1.1/match whose dev lower bound is already 0.89.) A dev point at or below the bar ⇒ not plannable.
    const m = ci.point - g.lo;
    if (!(m > 0)) return Infinity;
    return Math.ceil(ci.n * Math.pow((hw * 3.24) / (1.96 * m), 2));
  }
  if (g.kind === "improve") {   // CI upper bound must clear the null when the true ratio equals the MMI
    const m = Math.abs(g.null - g.mmi);
    return Math.ceil(ci.n * Math.pow((hw * 3.24) / (1.96 * m), 2));
  }
  if (!g.kind.startsWith("ni")) return null;
  const m = g.kind === "ni_band" ? Math.min(g.hi - (g.center ?? 0), (g.center ?? 0) - g.lo) : Math.abs(g.margin - (g.center ?? 0));
  const k = g.kind === "ni_band" ? 3.605 : 3.24;
  if (!(m > 0)) return null;
  return Math.ceil(ci.n * Math.pow((hw * k) / (1.96 * m), 2));
}

const heroCells = (hero) => (r) => (r.meta?.hero ?? String(r.cell).split(":")[0]) === hero;
const sideOf = (r) => r.meta?.side ?? String(r.cell).split(":")[1];
const castsOf = (r) => r.revive?.casts?.length ?? 0;

export function judge(rows, { B = 10000, reportOnly = [] } = {}) {
  const out = [];
  const add = (id, plan, arms, stat, g, note = "", filter = null) => {
    const cl = pairable(clustersOf(rows, plan, filter), arms);
    if (!cl.length) { out.push({ id, plan, arms: arms.join("→"), verdict: "NO_DATA", gate: g, note }); return; }
    const gg = reportOnly.includes(id) ? { ...g, demoted: g.kind, kind: "report" } : g;
    const ci = g.kind === "zero" ? { point: stat(cl), lo: null, hi: null, n: cl.length } : boot(cl, stat, B);
    out.push({ id, plan, arms: arms.join("→"), ...ci, verdict: verdict(ci, gg), gate: gg, requiredN: requiredN(ci, g), note });
  };
  // ── line C (career commit, C vs A) ──
  add("P1", "commit", ["A", "C"], ratioStat("A", "C", (r) => both(r, "bounces"), (r) => both(r, "aliveSec") / 60), { kind: "improve", dir: -1, null: 1, mmi: 0.75 }, "C/A lane↔push bounces per hero-minute");
  add("G3", "commit", ["A", "C"], diffStat("A", "C", (r) => both(r, "towerDeaths")), { kind: "ni_hi", margin: 0.3 }, "tower deaths per match (C − A)");
  add("G4", "commit", ["A", "C"], diffStat("A", "C", (r) => (r.over ? 1 : 0)), { kind: "ni_lo", margin: -0.02 }, "completion (C − A)");
  add("G5", "commit", ["A", "C"], ratioStat("A", "C", (r) => r.endT, () => 1), { kind: "ni_band", lo: 0.9, hi: 1.1, center: 1 }, "duration C/A");
  add("G6", "commit", ["A", "C"], diffStat("A", "C", (r) => (r.winner === "blue" ? 1 : 0)), { kind: "ni_band", lo: -0.06, hi: 0.06 }, "career blue (player) win rate (C − A)");
  add("G10", "commit", ["C"], (cl) => sum(armRows(cl, "C").map((r) => r.commit?.overwrite ?? 0)), { kind: "zero" }, "true overwrites (applied while the ledger winner is LOCKABLE)");
  add("G10_ledger", "commit", ["C"], (cl) => sum(armRows(cl, "C").map((r) => Math.abs((r.commit?.overwrite ?? 0) - (r.commit?.ledgerOverridden ?? 0)))), { kind: "zero" }, "observer vs engine ledger `overridden` disagreements");
  add("G10_report", "commit", ["C"], (cl) => { const rs = armRows(cl, "C"); return sum(rs.map((r) => r.commit?.createdWhileInvading ?? 0)); }, { kind: "report" }, "commits CREATED while an invasion was active (recorded only; report)");
  add("G10_old", "commit", ["C"], (cl) => sum(armRows(cl, "C").map((r) => r.commit?.oldG10 ?? 0)), { kind: "report" }, "TDR F1 definition (over-broad), for comparison");
  const blueDev = (rs) => Math.abs(sum(rs.map((r) => (r.winner === "blue" ? 1 : 0))) / rs.length - 0.5);
  add("G7", "crb", ["A", "C"], (cl) => blueDev(armRows(cl, "C")) - blueDev(armRows(cl, "A")), { kind: "ni_hi", margin: 0.04 }, "change of |blue − 50%| (balanceTool std vs std, both layouts)");
  add("G7_blue", "crb", ["A", "C"], diffStat("A", "C", (r) => (r.winner === "blue" ? 1 : 0)), { kind: "report" }, "blue win rate change (report)");
  // ── line A (revive, B vs D), per hero ──
  add("K1-D", "revive", ["D"], (cl) => sum(armRows(cl, "D").map(castsOf)), { kind: "zero" }, "revive casts with the layer off");
  add("K2", "revive", ["B"], (cl) => {
    let bad = 0;
    for (const r of armRows(cl, "B")) {
      bad += (r.revive?.aliveTargetCasts ?? 0) + (r.revive?.sameTickSameTarget ?? 0);
      for (const c of r.revive?.casts ?? []) {
        //  range / window: the rule AT THE CAST (ranks rescale it); rows without the per-cast fields fall back to the match-start rule
        const k = (r.revive.casters ?? []).find((x) => x.id === c.caster);
        const range = c.range ?? k?.range, win = c.window ?? k?.window;
        if (Number.isFinite(range) && c.dist != null && c.dist > range + 0.05 + 1e-9) bad++;   // dist is rounded to 0.1 ⇒ ±0.05 tolerance
        if (Number.isFinite(win) && c.deathAge != null && c.deathAge > win + 0.05 + 1e-9) bad++;
        if (c.deathAge == null) bad++;
      }
    }
    return bad;
  }, { kind: "zero" }, "alive target / same tick twice / out of range / out of window / no death time");
  for (const hero of HEROES) {
    const f = heroCells(hero);
    add(`K1-${hero}`, "revive", ["B"], (cl) => perMatch(armRows(cl, "B"), castsOf), { kind: "min", point: 0.25, lo: 0.10 }, "casts per match (4 cells of this hero)", f);
    const eff = (cl, side) => {
      const win = (r) => (r.winner === sideOf(r) ? 1 : 0);
      const b = armRows(cl, "B").filter((r) => sideOf(r) === side), d = armRows(cl, "D").filter((r) => sideOf(r) === side);
      return perMatch(b, win) - perMatch(d, win);
    };
    add(`K4-${hero}`, "revive", ["B", "D"], (cl) => eff(cl, "blue") - eff(cl, "red"), { kind: "ni_band", lo: -0.08, hi: 0.08 }, "revive effect on the hero's team win rate: blue side − red side", f);
    for (const side of SIDES) add(`K5-${hero}-${side}`, "revive", ["B", "D"], (cl) => eff(cl, side), { kind: "report" }, "team win rate B − D on this side (report only)", f);
  }
  // ── K3 design input (report) ──
  const k3 = {};
  for (const hero of HEROES) {
    const casts = rows.filter((r) => r.plan === "revive" && r.arm === "B" && heroCells(hero)(r)).flatMap((r) => r.revive?.casts ?? []);
    const n = casts.length, frac = (f) => (n ? Math.round((casts.filter(f).length / n) * 1000) / 1000 : null);
    k3[hero] = { casts: n, cdReset: frac((c) => c.cdReset > 0), cdResetR: frac((c) => c.cdResetR), rWithin10: frac((c) => c.rWithin10), negStatus: frac((c) => c.negStatus.length > 0),
      diedWithin10: frac((c) => c.diedWithin10), revivedAgainWithin30: frac((c) => c.revivedAgainWithin30),
      meanDeathAge: n ? Math.round((sum(casts.map((c) => c.deathAge ?? 0)) / n) * 100) / 100 : null, meanHpAfter: n ? Math.round((sum(casts.map((c) => c.hpAfter ?? 0)) / n) * 1000) / 1000 : null,
      negKinds: Object.entries(casts.flatMap((c) => c.negStatus).reduce((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {})) };
  }
  // ── rcareer (report only) ──
  const rc = {};
  for (const hero of HEROES) for (const side of SIDES) for (const arm of ["B", "D"]) {
    const rs = rows.filter((r) => r.plan === "rcareer" && r.arm === arm && heroCells(hero)(r) && sideOf(r) === side);
    if (rs.length) rc[`${hero}:${side}:${arm}`] = { n: rs.length, castsPerMatch: Math.round(perMatch(rs, castsOf) * 1000) / 1000, heroTeamWin: Math.round(perMatch(rs, (r) => (r.winner === side ? 1 : 0)) * 1000) / 1000 };
  }
  const counts = Object.fromEntries(["commit", "crb", "revive", "rcareer"].map((p) => [p, { rows: rows.filter((r) => r.plan === p).length, seeds: new Set(rows.filter((r) => r.plan === p).map((r) => r.seed)).size }]));
  return { version: JUDGE_VERSION, rows: rows.length, counts, gates: out, k3, rcareer: rc };
}

export function md(res) {
  const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : "—");
  const L = [`# MFR judge (${res.version})`, "", `rows ${res.rows}; ${Object.entries(res.counts).map(([k, v]) => `${k} ${v.rows} rows / ${v.seeds} seeds`).join("; ")}`, "",
    "| gate | arms | n | point | 95% CI | verdict | required n | note |", "|---|---|---|---|---|---|---|---|"];
  for (const g of res.gates) L.push(`| ${g.id} | ${g.arms ?? ""} | ${g.n ?? ""} | ${f(g.point)} | ${g.lo == null ? "—" : `[${f(g.lo)}, ${f(g.hi)}]`} | ${g.verdict}${g.gate?.demoted ? "（事前降為只報告）" : ""} | ${g.requiredN ?? "—"} | ${g.note ?? ""} |`);
  L.push("", "## K3 design input (report)", "", "```json", JSON.stringify(res.k3, null, 1), "```", "", "## rcareer (report)", "", "```json", JSON.stringify(res.rcareer, null, 1), "```");
  return L.join("\n");
}

//  plan mode: per gate, every arm it uses must have ≥ requiredN seeds (dev estimate); else the gate is demoted to report-only (cap exceeded).
export function planCheck(devRes, planned) {
  const rows = [];
  const demote = [];
  for (const g of devRes.gates) {
    if (["zero", "report"].includes(g.gate?.kind) || g.requiredN == null) { rows.push({ id: g.id, plan: g.plan, kind: g.gate?.kind, requiredN: g.requiredN ?? null, planned: planned[g.plan] ?? null, status: "n/a" }); continue; }
    const need = g.requiredN, have = planned[g.plan] ?? 0, cap = CAPS[g.plan] ?? Infinity;
    const status = have >= need ? "OK" : need > cap ? "REPORT_ONLY (required n exceeds the cap)" : "UNDERPOWERED (raise planned seeds)";
    if (need > cap) demote.push(g.id);
    rows.push({ id: g.id, plan: g.plan, arms: g.arms, kind: g.gate.kind, requiredN: need, planned: have, cap, status });
  }
  const underpowered = rows.filter((r) => r.status.startsWith("UNDERPOWERED"));
  return { ok: underpowered.length === 0, planned, demote, rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const g = (k, d) => { const x = process.argv.find((s) => s.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d; };
  const rows = loadRows(g("dir"));
  if (process.argv.includes("--plan")) {
    const dev = judge(rows, { B: Number(g("B", "4000")) });
    const planned = { commit: Number(g("commit", "0")), crb: Number(g("crb", "0")), revive: Number(g("revive", "0")) };
    const p = planCheck(dev, planned);
    const out = { schema: "esmo.mfr-plan.v1", judge: JUDGE_VERSION, devDir: g("dir"), devCounts: dev.counts, caps: CAPS, ...p, devGates: dev.gates.map((x) => ({ id: x.id, n: x.n, point: x.point, lo: x.lo, hi: x.hi, requiredN: x.requiredN, verdict: x.verdict })) };
    if (g("out")) fs.writeFileSync(g("out"), JSON.stringify(out, null, 1));
    for (const r of p.rows) console.log(`${r.id.padEnd(22)} ${String(r.kind).padEnd(8)} need ${String(r.requiredN ?? "—").padStart(6)}  planned ${String(r.planned ?? "—").padStart(5)}  ${r.status}`);
    console.log(JSON.stringify({ ok: p.ok, demote: p.demote }));
    process.exit(p.ok ? 0 : 1);
  }
  const plan = g("planFile") ? JSON.parse(fs.readFileSync(g("planFile"), "utf8")) : null;
  const res = judge(rows, { B: Number(g("B", "10000")), reportOnly: plan?.demote ?? [] });
  if (g("json")) fs.writeFileSync(g("json"), JSON.stringify(res, null, 1));
  const m = md(res);
  if (g("md")) fs.writeFileSync(g("md"), m);
  console.log(m);
}
