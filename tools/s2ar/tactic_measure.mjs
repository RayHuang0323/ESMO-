#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/tactic_measure.mjs — Sprint 2A Recovery: formal per-match tactic measurement (READ-ONLY; 2026-11-27).
//
//  Contract: review/sprint2a-recovery/02_事前契約.md §5 (event definitions, C2 "missed good opportunity"), §6.1 (layers / arms / PM-1 / DQ-1),
//  §6.1.2 (N/T/A coverage). Ported from the Sprint 2A tool .sprints/moba-v24-sprint2a/tools/owner_preview/diag_te24_s2a.mjs (v24 native core),
//  re-built on the main-line v26 harness (tools/v26r/v26r_golden.mjs loadHarness: same tool / career assembly as the v26r Golden) so that it runs
//  career.v26 / balanceTool.v26 and, later, the v27 research rulesets. One JSON line per match; the judge (tools/lib/tactic_acceptance_v32.mjs) reads it.
//
//  NON-INTERFERENCE: the tool only READS engine state. Everything it attaches to the engine is a NON-ENUMERABLE own property (stateDigest walks
//  Object.keys only), every wrapper calls the original and returns its result unchanged, and no hook draws rng or writes engine fields.
//  tools/s2ar/check_tactic_measure.mjs proves it: the per-tick stateDigest with and without the measurement is identical (career + tool).
//  Exceptions BY DESIGN (they are arms, not measurement): --arm=off / --arm=cand and --layer=mech change the match before the first tick.
//
//  ARMS
//   · base  the ruleset as resolved (career.v26 ⇒ tacticExec adaptive.v1.3; balanceTool.v26 likewise).
//   · cand  --variant=<tacticExec variant>: the SAME engine, variant switched before the first tick (e._tacExecVariant + a fresh
//           createTacticExecState), exactly the Sprint 2A "candidate switched before the first tick" method (diag_te24_s2a.mjs build()).
//           A research ruleset that already resolves to the candidate (e.g. a future career.v27c1) can simply be run with --arm=base.
//   · off   ⚠ RESEARCH-TOOL METHOD, NOT A FORMAL RULESET. The same v26 engine; before the first tick tacticExec is switched off
//           (e._tacExecV24=false, _tacExecVariant=null, tacExec removed) and the opening invade roll that configureMatch skips while
//           tacticExec is on (LogicEngine.js:553 `if (this.rng2() < invadeChance && !this._tacExecV24)`) is applied from the SAME rng2 draw,
//           replayed with the engine's own LCG (LogicEngine.js:515-516; draw order gankNext, roamNext, invade roll per side, :542-553).
//           The replay is verified against the stored gankNext/roamNext of both sides, otherwise the run throws. Result = what the engine does
//           with tacticExec absent (v23 behaviour on v26 math), with the rng2 stream unchanged.
//  LAYERS (contract §6.1)
//   · career  prepareLiveMatch; blue v2.jungle_invasion, red = AI team AI_TEAMS[seed % n], player stats tier low/mid/high = 30/60/90
//             (same construction as tools/owner_preview/pin_v20_v23_stream.mjs build() and the root-cause exploration). PM-1 is judged on BLUE.
//   · tool    balanceTool (buildBalanceMatchSetup → c1Assemble, as v26r_golden runItem kind "tool"), env parity, cfg inv / AB / BA
//             (Sprint 2A round 2 templates, S2A_R2_formal_plan.json: inv = jungle_invasion×2, AB = jungle_invasion vs classic.m7, BA = mirrored).
//   · mech    tool cfg inv, BOTH sides forced to posture "aggressive" and X.tune = { econK: 0 } before the first tick (Sprint 2A mech_inv cells).
//
//  CLI
//    node tools/s2ar/tactic_measure.mjs --layer=career|tool|mech --ruleset=<id> --arm=off|base|cand [--variant=<v>]
//        (--seeds=a,b,c | --from=<odd> --count=<n>)  [--tier=low,mid,high] [--cfg=inv,AB,BA] --out=<jsonl> [--perTick] [--capSec=3000]
//    --out is APPEND-ONLY; rows whose key (seed, layer, tier|cfg, arm, variant) already exist are skipped (resume). An existing row with the same
//    key but another rulesetId is an error (never mixes rulesets silently).
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { stateDigest } from "../c1/c1_state_digest.js";
import { intentClassOf } from "../lib/tactic_acceptance_v31.mjs";
import { hypot, withSimKernel, NATIVE_SIM_KERNEL } from "../../src/battle/moba/sim/simMathContext.js";
import { TACTIC_EXEC_V24 as C, TACTIC_EXEC_V24_1 as C1, TACTIC_EXEC_V24_2 as C2, postureOf, createTacticExecState } from "../../src/battle/moba/tactics/tacticExecV24.js";

export const MEASURE_SCHEMA = "esmo.s2ar-tactic-measure.v1";
export const DT = 0.5;
export const CAP_SEC = 3000;
export const TIER_VALUE = Object.freeze({ low: 30, mid: 60, high: 90 });
export const TPL = Object.freeze({ inv: Object.freeze(["v2.jungle_invasion", "v2.jungle_invasion"]), AB: Object.freeze(["v2.jungle_invasion", "classic.m7"]), BA: Object.freeze(["classic.m7", "v2.jungle_invasion"]) });
export const CAREER_TEMPLATE = "v2.jungle_invasion";
//  LogicEngine.js:105 INVASION_V2.windowSec (module constant, not exported) — used only by the off-arm opening-invade replay.
export const INVASION_V2_WINDOW_SEC = 90;
//  Sprint 2A judge_s2a_r2_v24.mjs:42 — invasion ends decided by the camp state (L1 asks whether the camp was legally visible at that moment).
export const CAMP_END = Object.freeze(["lost_race", "seen_dead", "respawn_missed", "stolen"]);
export const C2_MERGE_SEC = 10, C2_ETA_SLACK = 10;
const SIDES = ["blue", "red"];
const otherSide = (s) => (s === "blue" ? "red" : "blue");
//  kernel-aware distance (same hypot as the engine: inside a det.v2 tick it is DetHypot, see simMathContext.js)
const dist = (a, b) => hypot(a.x - b.x, a.y - b.y);
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : x ?? null);
const r4 = (x) => (Number.isFinite(x) ? Math.round(x * 10000) / 10000 : x ?? null);
const typeOf = (c) => (c.type === "buff" ? "buff" : "camp");
const inc = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
/** Attach a hook without changing anything stateDigest can see (non-enumerable own property). */
const defineHidden = (obj, key, value) => Object.defineProperty(obj, key, { value, enumerable: false, configurable: true, writable: true });

// ── PM-1 counter (contract §6.1 "PM-1 的收益事件") ─────────────────────────────────────────────────────────────
/**
 * Clears of the attacker's ENEMY camps, one per (camp id, respawn cycle). Feed it the camp states after every tick.
 *  · cycle n = the n-th observed "not alive → alive" transition of that camp (first spawn = cycle 1)
 *  · an event = the tick the camp goes from alive to not alive (all members dead: c.alive is syncCamp's members.some(alive), LogicEngine.js:4812)
 *    AND c.killerTeam === attacker at that tick (last settled member's damage winner, LogicEngine.js:4838-4839; tie ⇒ null ⇒ not counted)
 *  · at most one event per (camp, cycle) whatever happens later in the same cycle
 * @param {"blue"|"red"} attacker
 */
export function createPm1Counter(attacker = "blue") {
  const enemy = otherSide(attacker), prev = new Map(), cycle = new Map(), counted = new Set(), events = [];
  return {
    step(t, camps) {
      for (const c of camps) {
        if (c.side !== enemy) continue;
        const was = prev.get(c.id) ?? false, now = !!c.alive;
        if (!was && now) cycle.set(c.id, (cycle.get(c.id) ?? 0) + 1);
        if (was && !now && c.killerTeam === attacker) {
          const cy = cycle.get(c.id) ?? 0, key = `${c.id}#${cy}`;
          if (!counted.has(key)) { counted.add(key); events.push({ t, campId: c.id, cycle: cy, type: typeOf(c) }); }
        }
        prev.set(c.id, now);
      }
    },
    result() {
      return { count: events.length, weighted: r4(events.reduce((s, ev) => s + C.value[ev.type], 0)), events: events.map((ev) => ({ ...ev })) };
    },
  };
}

/** C2 opportunity merge (contract §5): opportunity evaluations whose gap to the running segment end is ≤ mergeSec join that segment. */
export function mergeSegments(times, mergeSec = C2_MERGE_SEC) {
  const out = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && t - last[1] <= mergeSec) last[1] = t; else out.push([t, t]);
  }
  return out;
}

// ── read-only re-implementations of tacticExecV24.js internals (not exported; src must not be changed) ──────────────
//  campVisible  ↔ tacticExecV24.js:232
function campVisible(E, S, c, alive) { return alive.some((a) => a.side === S && dist(a.pos, c.pos) <= C.seenR); }
//  campHpFrac   ↔ tacticExecV24.js:240-247
function campHpFrac(c) {
  if (Array.isArray(c.members) && c.members.length) {
    let hp = 0, mx = 0;
    for (const m of c.members) { mx += m.maxHp ?? 0; if (m.alive && m.hp > 0) hp += m.hp; }
    return mx > 0 ? hp / mx : 0;
  }
  return c.maxHp > 0 ? c.hp / c.maxHp : 0;
}
//  believedCamp ↔ tacticExecV24.js:234-239 (legal information only: sight, memory + public respawn time, prior)
export function believedCamp(E, X, S, c, alive) {
  if (campVisible(E, S, c, alive)) return { alive: c.alive, intel: "seen", hp: c.alive ? campHpFrac(c) : 0 };
  const m = X.side[S].campMem.get(c.id);
  if (m) return m.alive ? { alive: true, intel: "memory", hp: m.hp } : { alive: E.t >= m.respawnAt, intel: "memory", hp: 1 };
  return { alive: E.t >= (E.rules.campFirstSpawn ?? 30), intel: "prior", hp: 1 };
}
//  bitOf / popcount ↔ tacticExecV24.js:24-27
const ENEMY_BITS = ["top", "jungle", "mid", "adc", "sup"];
const bitOf = (role) => { const i = ENEMY_BITS.indexOf(role); return i < 0 ? 0 : 1 << i; };
const popcount = (m) => { let c = 0; m >>>= 0; while (m) { c += m & 1; m >>>= 1; } return c; };
//  posAgo ↔ tacticExecV24.js:313-317
function posAgo(X, id, t) {
  const want = t - C.approachLookback;
  for (const s of X.hist) if (Math.abs(s.t - want) < 1e-6) return s.pos.get(id) ?? null;
  return null;
}
//  threatOf ↔ tacticExecV24.js:388-426 (seen() = E._seenV20, :231)
function threatOf(E, X, S, target, alive, eta) {
  const foe = otherSide(S);
  let nowOrAppr = 0, reach = 0;
  for (const q of E.players) {
    if (q.side !== foe || q.dead) continue;
    const bit = bitOf(q.role);
    if (E._seenV20(S, q, alive)) {
      const dNow = dist(q.pos, target.pos);
      if (dNow <= C.threatR) { nowOrAppr |= bit; continue; }
      const old = posAgo(X, q.id, E.t);
      if (old && dNow <= dist(old, target.pos) - C.approachMin && eta(q.pos) <= C.approachNearEta) nowOrAppr |= bit;
      else if (eta(q.pos) <= C.approachNearEta) reach |= bit;
    } else {
      const m = X.side[S].foeMem.get(q.id);
      if (m && E.t - m.t <= C.memoryFreshSec && Math.max(0, eta(m.pos) - (E.t - m.t)) <= C.approachNearEta) reach |= bit;
    }
  }
  const JG = bitOf("jungle");
  const ej = E.players.find((q) => q.side === foe && q.role === "jungle");
  let ejBit = 0, ejKind = "none", ejBit12 = 0;
  if (ej && !ej.dead) {
    if (E._seenV20(S, ej, alive)) { ejBit = eta(ej.pos) <= C.ejNearEta ? JG : 0; ejKind = "seen"; ejBit12 = ejBit; }
    else {
      const m = X.side[S].foeMem.get(ej.id);
      const fresh = !!m && E.t - m.t <= C.ejMemFresh;
      ejBit = fresh && eta(m.pos) - (E.t - m.t) > C.ejNearEta ? 0 : JG;
      ejKind = fresh ? "memory" : "prior";
      ejBit12 = fresh ? ejBit : m && E.t - m.t >= C2.ejStaleSec ? JG : 0;
    }
  }
  const s05 = (nowOrAppr & ~JG) | ejBit;
  return { s05: popcount(s05), seenNear: popcount(nowOrAppr), mask: s05, ejKind, s12: popcount((nowOrAppr & ~JG) | ejBit12) };
}
//  pAlive12 ↔ tacticExecV24.js:300-307
function pAlive12(E, X, S, c, eta) {
  const sd = X.side[S], B = sd.bel.get(c.id) ?? { since: E.rules.campFirstSpawn ?? 30, until: null };
  const since = B.since ?? B.until;
  if (since == null) return 0;
  const k = E.t + eta - since < C2.freshSec ? "fresh" : "stale";
  const [a, b] = sd.belObs[k];
  return a / (a + b);
}
//  lambdaTime12 ↔ tacticExecV24.js:309-312
function lambdaTime12(E, X, S) {
  const sd = X.side[S], el = Math.max(0, E.t - (E.rules.campFirstSpawn ?? 30));
  return (sd.ownClears + C2.lambda0 * C2.lambdaT0) / (el + C2.lambdaT0);
}
//  econ12 ↔ tacticExecV24.js:543-565 (the v1.3 economics; ok = ev ≥ econK × cost with the engine's econK, X.tune honoured as in src)
export function econ12(E, X, S, alive, cand, eta) {
  const own = (E.neutrals?.camps ?? []).filter((c) => c.side === S);
  let back = Infinity, availFrom = Infinity;
  for (const c of own) {
    back = Math.min(back, eta(cand.c.pos, c.pos));
    availFrom = Math.min(availFrom, c.alive ? 0 : Number.isFinite(c.respawnAt) ? Math.max(0, c.respawnAt - E.t) : Infinity);
  }
  if (!Number.isFinite(back)) back = 0;
  const trip = cand.etaJ + C.clearSec[cand.type] * Math.max(0.2, cand.hp ?? 1) + back;
  const overlap = Number.isFinite(availFrom) ? Math.max(0, Math.min(trip, trip - availFrom)) : 0;
  const lam = lambdaTime12(E, X, S), lamFarm = Math.max(C1.lossPerSec, lam);
  const ownValue = own.length ? own.reduce((sum, c) => sum + C.value[typeOf(c)], 0) / own.length : 0;
  const cost = ownValue * (lamFarm * overlap + lam * (trip - overlap));
  const th = threatOf(E, X, S, cand.c, alive, (pos) => eta(pos, cand.c.pos));
  const cond0 = th.s05 === 0 && th.seenNear === 0 ? "clear" : th.s05 === 1 && th.mask === bitOf("jungle") && th.ejKind === "prior" && th.seenNear === 0 ? "prior" : "contested";
  const cond = cond0 === "prior" && E.t < C1.earlyPriorSec ? "prior_early" : cond0;
  const pA = pAlive12(E, X, S, cand.c, cand.etaJ);
  const gv = (tbl) => C.value[cand.type] * Math.min(0.95, tbl[cand.type][cond] / C2.aliveRef[cand.type]) * pA * (1 + C1.denyShare);
  const ev = gv(C1.successP);
  const k = X.tune?.econK ?? C2.econK;
  return { ok: ev >= k * cost, ev, cost, k, cond, pAlive: pA, trip };
}

/**
 * C2 "missed good opportunity" test for one evaluation (contract §5), evaluated at the evaluation moment (inside the tick, engine kernel in effect).
 * Conditions on an enemy camp: (1) believedCamp alive (legal info) (2) truth alive (3) straight-line ETA of the jungler (× detour ÷ moveSpeed,
 * the estimate of tacticExecV24.js:442) ≤ etaCap + 10, etaCap = P.etaMax (+ C1.campEtaExtra for a normal camp when v1.1+; :451-452)
 * (4) econ12 ok (v1.3 economics; X.v12 required, else the opportunity cannot be judged ⇒ null).
 * ⚠ (4) uses the straight-line ETA for etaJ: src passes the A* path ETA (routeLength, :464-468), which is not exported and whose path search
 *   has kernel-keyed module caches — the tool does not call it (see the report's "cannot do" list).
 */
export function c2OpportunityAt(E, X, S, alive) {
  const sd = X.side[S], P = C.postures[sd?.posture];
  if (!P || !X.v12) return null;
  const jg = E.players.find((p) => p.side === S && p.role === "jungle");
  if (!jg) return null;
  const moveSpeed = Math.max(1e-6, E.rules.moveSpeed ?? 5.6);
  const eta = (from, to) => (dist(from, to) * C.detour) / moveSpeed;
  const hits = [];
  for (const c of E.neutrals?.camps ?? []) {
    if (c.side === S || c.side == null) continue;
    const b = believedCamp(E, X, S, c, alive);
    if (!b.alive || !c.alive) continue;
    const etaJ = eta(jg.pos, c.pos), etaCap = P.etaMax + (X.v11 && c.type !== "buff" ? C1.campEtaExtra : 0);
    if (etaJ > etaCap + C2_ETA_SLACK) continue;
    const ev = econ12(E, X, S, alive, { c, etaJ, type: typeOf(c), hp: b.hp }, eta);
    if (!ev.ok) continue;
    hits.push({ camp: c.id, type: typeOf(c), intel: b.intel, eta: r2(etaJ), etaCap, ev: r4(ev.ev), cost: r4(ev.cost), cond: ev.cond });
  }
  return hits;
}

// ── arm switches (before the first tick) ───────────────────────────────────────────────────────────────────────
/** off arm (research method, see header). Returns the replayed opening-invade rolls. */
export function switchOff(e) {
  if (e.t !== 0 || !e._tacExecV24 || !e.tacExec) throw new Error(`off switch needs a fresh tacticExec engine (t=${e.t}, tacExec=${!!e._tacExecV24})`);
  let y = (e.seed ^ 0x9e3779b9) | 0;                                                     // LogicEngine.js:515
  const rng = () => ((y = (y * 1103515245 + 12345) & 0x7fffffff) >>> 0) / 0x7fffffff;    // LogicEngine.js:516
  const opening = {};
  for (const side of SIDES) {
    const st = e._tac[side], g = 25 + rng() * 15, r = 35 + rng() * 15, roll = rng();    // LogicEngine.js:542-553 draw order
    if (st.gankNext !== g || st.roamNext !== r) throw new Error(`off switch: rng2 replay mismatch on ${side} (gankNext ${st.gankNext} vs ${g}, roamNext ${st.roamNext} vs ${r})`);
    const K = e.director.knobs(side), jm = e._modById(side[0] + "2");
    const ic = jm ? Math.min(1, Math.max(0, K.invadeChance + jm.invadeAdj)) : K.invadeChance;
    const opened = roll < ic;
    if (opened) { st.invadeUntil = e._invasionV2 ? INVASION_V2_WINDOW_SEC : (e.rules.invasionWindow ?? 50); e.exec[side].invadeAttempts++; }
    opening[side] = { invadeChance: r4(ic), roll: r4(roll), opened };
  }
  e._tacExecV24 = false; e._tacExecVariant = null; delete e.tacExec;
  return opening;
}
/** cand arm: same engine, tacticExec variant switched before the first tick (Sprint 2A diag_te24_s2a.mjs build()). */
export function switchVariant(e, variant) {
  if (variant === e._tacExecVariant) return false;
  if (e.t !== 0 || !e._tacExecV24) throw new Error(`variant switch needs a fresh tacticExec engine (t=${e.t})`);
  e._tacExecVariant = variant;
  e.tacExec = withSimKernel(e._simKernel ?? NATIVE_SIM_KERNEL, () => createTacticExecState(e));
  return true;
}
/** mech layer: both sides forced to "aggressive", econK 0 (Sprint 2A mech_inv: --posture=aggressive --tune={"econK":0}). */
export function applyMech(e) {
  const X = e.tacExec;
  if (!X || e.t !== 0) throw new Error("mech layer needs a fresh tacticExec engine");
  for (const S of SIDES) { X.side[S].posture = "aggressive"; X.obs[S].posture = "aggressive"; }
  X.tune = { ...(X.tune ?? {}), econK: 0 };
}

// ── harness (one process = one tool env; parity) ─────────────────────────────────────────────────────────────────
let HX = null;
export async function harness() {
  if (HX) return HX;
  const V = await import("../v26r/v26r_golden.mjs");
  const h = await V.loadHarness("parity");
  const ENVL = await import("../owner_preview/lib_parity_env_v24.mjs");
  HX = { V, h, ENVL };
  return HX;
}
let PROV = null;
export async function provenance() {
  if (PROV) return PROV;
  const { V } = await harness();
  let fp = null;
  try { fp = await V.currentFingerprint(); } catch (err) { fp = { error: String(err?.message ?? err) }; }
  const g = V.gitProvenance();
  PROV = { gitHead: g.gitHead, srcDirty: g.srcDirty, simVersion: fp?.simVersion ?? null, fpComputed: fp?.computed ?? null, fpRegistered: fp?.registered ?? null, node: process.version };
  return PROV;
}

/** Career inputs (contract §6.1 career layer; identical construction to pin_v20_v23_stream.mjs build()). Exported for the self-test. */
export function careerInputs(h, rulesetId, seed, tier) {
  const C0 = h.C;
  const flags = h.L.FLAG_SETS(C0.G)[rulesetId];
  if (!flags) throw new Error(`career: no research flag set for ${rulesetId} (tools/lib/careerLiveInputs.mjs FLAG_SETS)`);
  const ruleset = C0.resolveLiveRuleset({ flags, dev: null, allowTool: false }).ruleset;
  if (ruleset?.rulesetId !== rulesetId) throw new Error(`career: flags resolved ${ruleset?.rulesetId}, wanted ${rulesetId}`);
  if (!(tier in TIER_VALUE)) throw new Error(`career: unknown tier ${tier}`);
  const team = C0.AI_TEAMS[seed % C0.AI_TEAMS.length];
  const players = C0.G.inputs.players.map((pl) => ({ ...pl, stats: Object.fromEntries(Object.keys(pl.stats).map((k) => [k, TIER_VALUE[tier]])) }));
  const opts = { seed, roster: C0.appRoster(C0.Runner.mirroredRoster(seed, C0.M)), buildStrategy: "standard", opponentId: team.id, sessionId: `s2ar-${seed}`, mode: "moba", tacticPlanBinding: h.binding(CAREER_TEMPLATE) };
  return { inputs: { opts, seed, seedSource: "session", ruleset, flags, profile: { players, lineup: C0.G.inputs.lineup }, heroProgress: { loadout: C0.G.inputs.defaultLoadout }, opponentTeam: C0.aiTeamById(team.id) }, team };
}
/** Tool setup (identical to v26r_golden runItem kind "tool"). Layout override: env var read by buildBalanceMatchSetup at call time. */
export function toolEngine(h, rulesetId, seed, cfg, layout = null) {
  const tpl = TPL[cfg];
  if (!tpl) throw new Error(`tool: unknown cfg ${cfg}`);
  if (layout) process.env.ESMO_BALANCE_LAYOUT = layout;
  let setup;
  try {
    setup = h.R.buildBalanceMatchSetup(seed, "standard", h.M, 1, h.R.mirroredRoster(seed, h.M),
      { blue: { kind: "binding", binding: h.binding(tpl[0]) }, red: { kind: "binding", binding: h.binding(tpl[1]) } }, rulesetId).setup;
  } finally { if (layout) delete process.env.ESMO_BALANCE_LAYOUT; }
  const setupJson = JSON.stringify(setup);
  return { setup: JSON.parse(setupJson), engine: h.c1Assemble(setupJson).engine, templates: { blue: tpl[0], red: tpl[1] } };
}

/**
 * Build one match of a spec and apply its arm. spec = { layer, rulesetId, seed, tier?, cfg?, arm, variant?, layout? }.
 * Returns { e, setup, rulesetId, meta } — the engine is at t = 0, not ticked.
 */
export async function buildMatch(spec) {
  const { h, ENVL } = await harness();
  const { layer, rulesetId, seed, arm } = spec;
  if (!["off", "base", "cand"].includes(arm)) throw new Error(`unknown arm ${arm}`);
  if (arm === "cand" && !spec.variant) throw new Error("--arm=cand needs --variant");
  if (layer === "mech" && arm === "off") throw new Error("mech layer has no off arm (contract §6.1)");
  let e, setup, meta = {};
  if (layer === "career") {
    const { inputs, team } = careerInputs(h, rulesetId, seed, spec.tier);
    const out = h.U.prepareLiveMatch(inputs);
    if (!out.ok) throw new Error(`prepareLiveMatch ${out.stage}: ${JSON.stringify(out.errors).slice(0, 300)}`);
    e = out.engine; setup = out.setup;
    meta = { opponent: team.id, templates: { blue: CAREER_TEMPLATE, red: setup.tactic?.red?.kind ?? null } };
  } else if (layer === "tool" || layer === "mech") {
    const cfg = layer === "mech" ? "inv" : spec.cfg;
    const t = toolEngine(h, rulesetId, seed, cfg, spec.layout ?? null);
    e = t.engine; setup = t.setup; meta = { templates: t.templates };
  } else throw new Error(`unknown layer ${layer}`);
  if (setup.rulesetId !== rulesetId) throw new Error(`resolved rulesetId ${setup.rulesetId}, wanted ${rulesetId}`);
  const nativeVariant = e._tacExecVariant ?? null;
  if (arm === "off") meta.offOpening = switchOff(e);
  if (arm === "cand") switchVariant(e, spec.variant);
  if (layer === "mech") applyMech(e);
  const desc = ENVL.assertEnv(ENVL.describeEngine(e, rulesetId), "parity", layer === "career" ? "career" : "tool", { variant: arm === "off" ? null : e._tacExecVariant });
  return { e, setup, rulesetId: setup.rulesetId, meta: { ...meta, nativeVariant, desc } };
}

// ── the measurement ───────────────────────────────────────────────────────────────────────────────────────────
/** Run one built match to the end with the read-only measurement attached. Returns the JSONL row (without spec identity). */
export function measureMatch(e, { perTick = false, capSec = CAP_SEC } = {}) {
  const K = e._simKernel ?? NATIVE_SIM_KERNEL;
  const X = e.tacExec ?? null;
  const camps = () => e.neutrals?.camps ?? [];
  //  pre-match posture (contract §6.1.2: classification from the engine's own pre-match posture). Read at t = 0, after the arm switch:
  //  tacticExec arms ⇒ X.obs posture (mech ⇒ the forced "aggressive"); off ⇒ postureOf(knobs) — the posture tacticExec would have had.
  const prePosture = Object.fromEntries(SIDES.map((S) => [S, X ? X.obs[S].posture ?? null : postureOf(e.director?.knobs(S) ?? null)]));
  const hookErrors = [];
  const safe = (fn) => { try { fn(); } catch (err) { if (hookErrors.length < 20) hookErrors.push(String(err?.stack ?? err).slice(0, 400)); } };
  //  per-side evaluation accounting (hook) and C2
  const hookEvals = { blue: 0, red: 0 }, tickHookEvals = { blue: 0, red: 0 }, lastReason = { blue: {}, red: {} };
  const c2 = Object.fromEntries(SIDES.map((S) => [S, { evals: 0, busyOrTooFar: 0, oppEvals: [], missedEvals: 0, firstHits: [] }]));
  const pendingGo = { blue: null, red: null };
  if (X) {
    defineHidden(X.log, "push", function (rec) {
      safe(() => {
        if (rec?.kind !== "invade") return;
        const S = rec.side;
        hookEvals[S]++; tickHookEvals[S]++; c2[S].evals++;
        inc(lastReason[S], rec.d ?? "none");
        if (rec.d === "go") {
          const c = camps().find((x) => x.id === rec.target);
          pendingGo[S] = { t: e.t, target: rec.target, type: rec.targetType ?? null, n: rec.n ?? null, members: rec.members ?? null, intel: rec.intel ?? null,
            eta: rec.etaJ ?? null, cond: rec.cond ?? null, threat: rec.threat ?? null, need: rec.need ?? null, soloOk: rec.soloOk ?? null,
            ev: rec.ev ?? null, cost: rec.cost ?? null, pAlive: rec.pAlive ?? null, tAliveAtStart: c ? !!c.alive : null, dqSource: "hook" };
        } else if (rec.d === "declined:busy" || rec.d === "declined:too_far") {
          c2[S].busyOrTooFar++;
          const hits = c2OpportunityAt(e, X, S, e.players.filter((p) => !p.dead));
          if (hits && hits.length) { c2[S].oppEvals.push(e.t); if (c2[S].firstHits.length < 30) c2[S].firstHits.push({ t: e.t, d: rec.d, hits }); }
        }
      });
      return Array.prototype.push.call(this, rec);
    });
  }
  //  L1: legal visibility of the target camp at the moment an invasion ends (wrapper of _invadeEndV2; same definition as tacticExecV24 campVisible)
  const endVis = [];
  if (typeof e._invadeEndV2 === "function") {
    const orig = e._invadeEndV2;
    defineHidden(e, "_invadeEndV2", function (p, reason) {
      safe(() => {
        const I = p?._invV2, camp = I && !I.done && I.camp ? camps().find((c) => c.id === I.camp) : null;
        if (camp) endVis.push({ side: p.side, id: p.id, t: e.t, reason, visible: e.players.some((a) => !a.dead && a.side === p.side && dist(a.pos, camp.pos) <= C.seenR) });
      });
      return orig.call(this, p, reason);
    });
  }
  const towerKilled = new Set();
  { const orig = e._towerKillerFor; defineHidden(e, "_towerKillerFor", function (foe) { towerKilled.add(foe.id); return orig.call(this, foe); }); }

  const st = Object.fromEntries(SIDES.map((S) => [S, { deaths: 0, towerDeaths: 0, ownCampKills: 0, enemyCampKills: 0, enemyCampLost: 0 }]));
  const pm1 = { blue: createPm1Counter("blue"), red: createPm1Counter("red") };
  const was = new Map(), campAlive = new Map(), deathsBy = new Map(), captures = [];
  const waits = { partnerMaxSec: 0, leaderHoldMaxSec: 0, regroupHoldMaxSec: 0 }, holdSince = { blue: null, red: null }, regroupSince = { blue: null, red: null };
  const startsRaw = [], lastStart = { blue: null, red: null };
  const digests = perTick ? [stateDigest(e)] : null;
  let ticks = 0;
  while (!e.over && e.t < capSec) {
    tickHookEvals.blue = 0; tickHookEvals.red = 0; pendingGo.blue = null; pendingGo.red = null;
    const evals0 = X ? { blue: X.obs.blue.evals, red: X.obs.red.evals } : null;
    e.tick(DT); ticks++;
    withSimKernel(K, () => {
      if (X) for (const S of SIDES) {
        //  evaluations the hook did not see (log cap LOG_MAX, tacticExecV24.js:226) ⇒ counted, not judged
        const d = X.obs[S].evals - evals0[S] - tickHookEvals[S];
        if (d > 0) c2[S].missedEvals += d;
        //  departure = the leader's startInvade (sd.active appears with a new startedAt; tacticExecV24.js:618-631)
        const a = X.side[S].active;
        if (a && a.startedAt !== lastStart[S]) {
          lastStart[S] = a.startedAt;
          const g = pendingGo[S] && pendingGo[S].t === a.startedAt && pendingGo[S].target === a.camp ? pendingGo[S] : null;
          const c = camps().find((x) => x.id === a.camp);
          startsRaw.push({ side: S, t: a.startedAt, target: a.camp, leaderId: a.leaderId, partnerId: a.partnerId ?? null, n: a.n0 ?? (a.partnerId ? 2 : 1),
            ...(g ? { type: g.type, members: g.members, intel: g.intel, eta: g.eta, cond: g.cond, threat: g.threat, need: g.need, soloOk: g.soloOk, ev: g.ev, cost: g.cost, pAlive: g.pAlive,
              tAliveAtStart: g.tAliveAtStart, dqSource: "hook" } : { type: c ? typeOf(c) : null, tAliveAtStart: c ? !!c.alive : null, dqSource: "postTick" }) });
        }
        //  G5: partner task length; leader continuous hold at a gather/wait point (2A definition) and v1.1+ regroup hold
        for (const p of e.players) if (p.side === S && p._tacPartnerV24) waits.partnerMaxSec = Math.max(waits.partnerMaxSec, r2(e.t - p._tacPartnerV24.startedAt));
        const L = a ? e.players.find((q) => q.id === a.leaderId) : null, live = !!(a && L && !L.dead && L._invV2 && !L._invV2.done);
        if (live && (a.duo?.holding || L._invV2.waitHolding)) { holdSince[S] ??= e.t; waits.leaderHoldMaxSec = Math.max(waits.leaderHoldMaxSec, r2(e.t - holdSince[S])); } else holdSince[S] = null;
        if (live && a.regroup?.holding) { regroupSince[S] ??= e.t; waits.regroupHoldMaxSec = Math.max(waits.regroupHoldMaxSec, r2(e.t - regroupSince[S])); } else regroupSince[S] = null;
      }
      for (const p of e.players) {
        if (p.dead && !was.get(p.id)) { st[p.side].deaths++; if (towerKilled.has(p.id)) st[p.side].towerDeaths++; if (!deathsBy.has(p.id)) deathsBy.set(p.id, []); deathsBy.get(p.id).push(e.t); }
        if (!p.dead) towerKilled.delete(p.id);
        was.set(p.id, !!p.dead);
      }
      for (const c of camps()) {
        const w = campAlive.get(c.id) ?? false;
        if (w && !c.alive && c.killerTeam) {
          if (c.killerTeam === c.side) st[c.side].ownCampKills++;
          else { st[c.killerTeam].enemyCampKills++; st[c.side].enemyCampLost++; captures.push({ t: e.t, side: c.killerTeam, camp: c.id }); }
        }
        campAlive.set(c.id, !!c.alive);
      }
      pm1.blue.step(e.t, camps()); pm1.red.step(e.t, camps());
    });
    if (digests) digests.push(stateDigest(e));
  }
  if (hookErrors.length) throw new Error(`measurement hook errors (the match itself was not affected): ${hookErrors.join(" | ")}`);
  const log = X ? [...X.log] : [];
  const inWin = (arr, t0, t1) => (arr ?? []).some((t) => t >= t0 && t <= t1);
  const starts = startsRaw.map((g) => {
    const end = log.find((x) => x.kind === "invade_end" && x.side === g.side && x.t >= g.t) ?? null;
    const tEnd = end?.t ?? Infinity;
    const pe = g.partnerId ? log.find((x) => x.kind === "partner_end" && x.id === g.partnerId && x.t >= g.t) ?? null : null;
    const ev = (k) => log.filter((x) => x.kind === k && x.side === g.side && x.t >= g.t && x.t <= tEnd + 10);
    const gat = ev("duo_gather")[0] ?? null, dep = ev("duo_depart")[0] ?? null, arr = ev("duo_arrive")[0] ?? null;
    const v = endVis.find((x) => x.side === g.side && x.id === g.leaderId && x.t >= g.t && x.t <= tEnd) ?? null;
    return { ...g, arrived: end ? !!end.arrived : null, endReason: end?.reason ?? null, endT: end?.t ?? null, dur: end?.dur ?? null, hp1: end?.hp1 ?? null,
      captured: captures.some((c) => c.side === g.side && c.camp === g.target && c.t >= g.t && c.t <= g.t + 60),
      leaderDied: inWin(deathsBy.get(g.leaderId), g.t, g.t + 45), partnerDied: g.partnerId ? inWin(deathsBy.get(g.partnerId), g.t, g.t + 45) : null,
      endVisible: v ? v.visible : null,
      partnerEnd: pe ? { reason: pe.reason, arrived: pe.arrived ?? null, t: pe.t } : null,
      //  G1～G5 gather-phase fields: only variants with a gather phase log duo_* (v1.3 has none ⇒ null)
      duo: gat ? { planned: gat.wait ?? null, gathered: !!dep, waited: dep?.waited ?? null, timeout: !dep && ev("duo_end").some((x) => x.reason === "gather_timeout"),
        arrive: arr ? { gap: arr.gap ?? null, both: arr.both ?? null } : null, end: ev("duo_end")[0]?.reason ?? null } : null };
  });
  const hasGather = starts.some((s) => s.duo);
  const sides = {}, obs = {}, c2out = {}, dq1 = {};
  for (const S of SIDES) {
    const mine = starts.filter((s) => s.side === S);
    const posture = prePosture[S];
    const campEnds = mine.filter((s) => CAMP_END.includes(s.endReason));
    sides[S] = { posture, postureSource: X ? "tacExec" : "postureOf(knobs)", intentClass: intentClassOf(posture), evals: X ? X.obs[S].evals : null,
      departures: mine.length, arrived: mine.filter((s) => s.arrived).length, captured60: mine.filter((s) => s.captured).length, leaderDied45: mine.filter((s) => s.leaderDied).length,
      ...st[S], duoDepartures: mine.filter((s) => s.n === 2).length,
      partnerCommits: X ? (hasGather ? log.filter((x) => x.kind === "duo_depart" && x.side === S).length : mine.filter((s) => s.n === 2).length) : null,
      L1: { campEnds: campEnds.length, hiddenEnds: campEnds.filter((s) => s.endVisible === false).length, unknown: campEnds.filter((s) => s.endVisible == null).length },
      gold: Math.round(e.players.filter((p) => p.side === S).reduce((a, p) => a + (p.gold ?? 0), 0)) };
    obs[S] = X ? { posture: X.obs[S].posture, evals: X.obs[S].evals, go: X.obs[S].go, starts: X.obs[S].starts, declined: { ...X.obs[S].declined }, partySize: { ...X.obs[S].partySize },
      ends: { ...X.obs[S].ends }, partnerEnds: { ...X.obs[S].partnerEnds }, arrived: X.obs[S].arrived, steals: X.obs[S].steals, lastReasons: lastReason[S] } : null;
    const segs = mergeSegments(c2[S].oppEvals);
    c2out[S] = X ? { evals: c2[S].evals, busyOrTooFar: c2[S].busyOrTooFar, oppEvals: c2[S].oppEvals.length, nSegments: segs.length, segments: segs, missedEvals: c2[S].missedEvals,
      judgeable: !!X.v12, firstHits: c2[S].firstHits } : null;
    dq1[S] = { departures: mine.length, deadAtStart: mine.filter((s) => s.tAliveAtStart === false).length, unknown: mine.filter((s) => s.tAliveAtStart == null).length, postTickSource: mine.filter((s) => s.dqSource === "postTick").length };
  }
  const row = {
    ticks, over: !!e.over, winner: e.winner ?? null, endT: e.t, kernel: K.id, variant: e._tacExecVariant ?? null,
    logLen: X ? X.log.length : null, logCapped: X ? X.log.length >= 4000 : null,
    sides, obs, pm1: { blue: pm1.blue.result(), red: pm1.red.result() }, dq1, c2: c2out,
    duoWaits: X ? waits : null, hasGatherPhase: X ? hasGather : null, starts,
  };
  if (digests) { row.perTickSha256 = createHash("sha256").update(digests.join("\n")).digest("hex"); row.perTick = digests; }
  return row;
}

/** Build + arm + measure: the full row for one spec. */
export async function runSpec(spec, { perTick = false, capSec = CAP_SEC } = {}) {
  const t0 = Date.now();
  const { e, setup, rulesetId, meta } = await buildMatch(spec);
  const prov = await provenance();
  const m = measureMatch(e, { perTick, capSec });
  return {
    schema: MEASURE_SCHEMA, seed: spec.seed, layer: spec.layer, tier: spec.layer === "career" ? spec.tier : null, cfg: spec.layer === "career" ? null : spec.layer === "mech" ? "inv" : spec.cfg,
    arm: spec.arm, variantRequested: spec.variant ?? null, rulesetId, simVersion: setup.ruleset?.simVersion ?? null, engineSeed: setup.seed ?? null,
    mech: spec.layer === "mech" ? { posture: "aggressive", tune: { econK: 0 } } : null, capSec, nativeVariant: meta.nativeVariant, offOpening: meta.offOpening ?? null,
    opponent: meta.opponent ?? null, templates: meta.templates, env: meta.desc, provenance: prov, ...m, ms: Date.now() - t0,
  };
}

// ── JSONL helpers (append-only, resumable) ────────────────────────────────────────────────────────────────────
export const rowKey = (r) => `${r.seed}|${r.layer}|${r.layer === "career" ? r.tier : r.cfg}|${r.arm}|${r.variantRequested ?? "-"}`;
export const specKey = (s) => `${s.seed}|${s.layer}|${s.layer === "career" ? s.tier : s.layer === "mech" ? "inv" : s.cfg}|${s.arm}|${s.variant ?? "-"}`;
export function readRows(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`${file}: line ${i + 1} is not JSON (truncated write?) — fix the file before resuming`); } });
}
export function appendRow(file, row) { fs.appendFileSync(file, JSON.stringify(row) + "\n"); }

export function parseCli(argv) {
  const arg = (k, d = null) => { const a = argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
  const layer = arg("layer"), rulesetId = arg("ruleset"), arm = arg("arm", "base"), variant = arg("variant"), out = arg("out");
  if (!layer || !rulesetId || !out) throw new Error("usage: --layer=career|tool|mech --ruleset=<id> --arm=off|base|cand [--variant=] (--seeds=|--from= --count=) [--tier=] [--cfg=] --out=<jsonl> [--perTick] [--capSec=]");
  let seeds = arg("seeds") ? arg("seeds").split(",").filter(Boolean).map(Number) : [];
  if (!seeds.length && arg("from")) seeds = Array.from({ length: Number(arg("count", "1")) }, (_, k) => Number(arg("from")) + 2 * k);
  if (!seeds.length || seeds.some((s) => !Number.isInteger(s))) throw new Error("no valid seeds (--seeds= or --from= --count=)");
  const tiers = (arg("tier", "low,mid,high")).split(",").filter(Boolean), cfgs = (arg("cfg", "inv,AB,BA")).split(",").filter(Boolean);
  const specs = [];
  for (const seed of seeds) {
    if (layer === "career") for (const tier of tiers) specs.push({ layer, rulesetId, seed, tier, arm, variant });
    else if (layer === "tool") for (const cfg of cfgs) specs.push({ layer, rulesetId, seed, cfg, arm, variant });
    else specs.push({ layer, rulesetId, seed, cfg: "inv", arm, variant });
  }
  return { specs, out: path.resolve(out), perTick: argv.includes("--perTick"), capSec: Number(arg("capSec", String(CAP_SEC))) };
}

export async function main(argv) {
  const { specs, out, perTick, capSec } = parseCli(argv);
  const have = new Map(readRows(out).map((r) => [rowKey(r), r]));
  let done = 0, skipped = 0;
  const t0 = Date.now();
  for (const s of specs) {
    const k = specKey(s), old = have.get(k);
    if (old) {
      if (old.rulesetId !== s.rulesetId) throw new Error(`${out}: row ${k} exists with rulesetId ${old.rulesetId}, this run is ${s.rulesetId} — use another --out`);
      skipped++; continue;
    }
    const row = await runSpec(s, { perTick, capSec });
    appendRow(out, row); have.set(k, row); done++;
    const n = done + skipped, fill = Math.round((20 * n) / specs.length), el = (Date.now() - t0) / 60000;
    console.log(`[${"█".repeat(fill)}${"░".repeat(20 - fill)}] ${n}/${specs.length}　${k}　ticks=${row.ticks} winner=${row.winner} PM-1(藍)=${row.pm1.blue.count}　已花 ${el.toFixed(1)} 分，預估剩 ${done ? ((el / done) * (specs.length - n)).toFixed(1) : "?"} 分`);
  }
  console.log(`tactic_measure：寫入 ${done} 列、略過 ${skipped} 列（已存在）→ ${out}`);
  return { done, skipped };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();
if (isMain) await main(process.argv.slice(2));
