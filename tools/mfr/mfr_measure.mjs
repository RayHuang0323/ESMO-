#!/usr/bin/env node
// ============================================================================
//  tools/mfr/mfr_measure.mjs — MOBA Modular Feature Recovery: per-match measurement (READ-ONLY; 2026-12-05).
//
//  Contract: review/modular-feature-recovery/01_盤點與事前契約.md. One JSON line per (plan, arm, seed, cell); tools/mfr/mfr_judge.mjs
//  reads them. Built on the v26r harness (tools/v26r/v26r_golden.mjs loadHarness("parity"): balance runner + c1Assemble + Live hook).
//
//  NON-INTERFERENCE: hooks are NON-ENUMERABLE own properties that call the original and return its result unchanged (stateDigest
//  walks enumerable fields only); per-tick reads happen around e.tick(). tools/mfr/check_mfr_measure.mjs proves it per tick.
//
//  PLANS
//   revive  balanceTool.v29 (B, heroRevive v1) / balanceTool.v20 (D, off) std vs std. cell = <hero>:<side>:<layout>:
//           the revive hero sits in <side>'s support seat (seat 5); the other side's support is a fixed non-revive support.
//   rcareer career.v29 (B) / career.v20 (D) real Career inputs (tier mid); cell = <hero>:<side> (blue = player team, red = AI team).
//   commit  career.v27 (A) / career.v29p (C) real Career inputs; cell = tier (low|mid|high). G10 classification + pace / tower deaths.
//   crb     balanceTool.v27 (A) / balanceTool.v29p (C) std vs std, cell = layout (red/blue).
//   revive2 (Hero Revive v2, 2026-12-06) balanceTool.v30 (B, heroRevive v2) / balanceTool.v20 (D, off); same cells and roster rule as revive.
//   rcareer2 (Hero Revive v2) career.v30 (B) / career.v20 (D); same cells as rcareer.
//
//  CLI  node tools/mfr/mfr_measure.mjs --plan=<p> --arms=B,D --from=<odd seed> --count=<n> --cells=a,b --out=<jsonl> [--workers=3]
//  --out is APPEND-ONLY; a row whose key already exists is skipped (resume = not a rerun).
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";

export const MFR_MEASURE_SCHEMA = "esmo.mfr-measure.v1";
export const DT = 0.5, CAP_SEC = 3000;
export const REVIVE_HEROES = Object.freeze(["shengguang", "shiguang"]);
export const TIER_VALUE = Object.freeze({ low: 30, mid: 60, high: 90 });
const SIDES = ["blue", "red"];
const defineHidden = (obj, key, value) => Object.defineProperty(obj, key, { value, enumerable: false, configurable: true, writable: true });
const NEG_STATUS = ["Control", "Root", "Silence", "Slow", "Taunt", "Mark"];

let HX = null;
export async function harness() {
  if (HX) return HX;
  const V = await import("../v26r/v26r_golden.mjs");
  const h = await V.loadHarness("parity");
  const HD = await import("../../src/data/heroDatabase.js");
  const list = Array.isArray(HD.CHAMPIONS_100) ? HD.CHAMPIONS_100 : Object.values(HD.CHAMPIONS_100 ?? {});
  const allRevive = list.filter(hasRevive).map((x) => x.id).sort();
  if (JSON.stringify(allRevive) !== JSON.stringify([...REVIVE_HEROES].sort())) throw new Error(`revive heroes in heroDatabase = ${allRevive.join(",")}, expected ${REVIVE_HEROES.join(",")}`);
  const supports = list.filter((x) => x.lane === "輔助" && !hasRevive(x)).map((x) => x.id).sort();
  HX = { V, h, HD, supports };
  return HX;
}
//  Skill rules live on hero.skills.<slot>.gameplay (heroDatabase is the single source).
const hasRevive = (hero) => Object.values(hero?.skills ?? {}).some((s) => s?.gameplay?.mechanic === "revive-target");
/** Put `hero` in `side`'s seat 5; make sure no other seat holds a revive hero; the other side's seat 5 = the first neutral support. */
export function reviveRoster(roster, hero, side, supports) {
  const mine = side === "blue" ? "b" : "r", theirs = side === "blue" ? "r" : "b";
  const used = new Set();
  for (const [seat, row] of Object.entries(roster)) if (seat !== `${mine}5`) used.add(row.heroId);
  roster[`${mine}5`].heroId = hero;
  const pick = supports.find((s) => !used.has(s) && s !== hero) ?? supports[0];
  roster[`${theirs}5`].heroId = pick;
  for (const [seat, row] of Object.entries(roster)) {
    if (seat === `${mine}5`) continue;
    if (REVIVE_HEROES.includes(row.heroId)) row.heroId = supports.find((s) => !Object.values(roster).some((r) => r.heroId === s)) ?? pick;
  }
  return roster;
}
function toolEngine(h, rulesetId, seed, layout, rosterFix = null, tplBlue = "std", tplRed = "std") {
  process.env.ESMO_BALANCE_LAYOUT = layout;
  let setup;
  try {
    const roster = h.R.mirroredRoster(seed, h.M);
    if (rosterFix) rosterFix(roster);
    setup = h.R.buildBalanceMatchSetup(seed, "standard", h.M, 1, roster, { blue: { kind: "binding", binding: h.binding(tplBlue) }, red: { kind: "binding", binding: h.binding(tplRed) } }, rulesetId).setup;
  } finally { delete process.env.ESMO_BALANCE_LAYOUT; }
  const a = h.c1Assemble(JSON.stringify(setup));
  if (!a.engine) throw new Error(`assemble ${rulesetId}: ${JSON.stringify(a.errors ?? a).slice(0, 300)}`);
  return { e: a.engine, setup };
}
const CAREER_TEMPLATES = Object.freeze(["std", "classic.m7", "classic.m8", "classic.m4"]);
function careerEngine(h, rulesetId, seed, tier, rosterFix = null) {
  const C0 = h.C;
  const flags = h.L.FLAG_SETS(C0.G)[rulesetId];
  if (!flags) throw new Error(`no flag set for ${rulesetId}`);
  const ruleset = C0.resolveLiveRuleset({ flags, dev: null, allowTool: false }).ruleset;
  if (ruleset?.rulesetId !== rulesetId) throw new Error(`flags resolved ${ruleset?.rulesetId}, wanted ${rulesetId}`);
  const team = C0.AI_TEAMS[seed % C0.AI_TEAMS.length];
  const players = C0.G.inputs.players.map((pl) => ({ ...pl, stats: Object.fromEntries(Object.keys(pl.stats).map((k) => [k, TIER_VALUE[tier]])) }));
  const tpl = CAREER_TEMPLATES[((seed - 1) / 2) % CAREER_TEMPLATES.length];
  const roster = C0.Runner.mirroredRoster(seed, C0.M);
  if (rosterFix) rosterFix(roster);
  const opts = { seed, roster: C0.appRoster(roster), buildStrategy: "standard", opponentId: team.id, sessionId: `mfr-${seed}`, mode: "moba", tacticPlanBinding: h.binding(tpl) };
  const out = h.U.prepareLiveMatch({ opts, seed, seedSource: "session", ruleset, flags, profile: { players, lineup: C0.G.inputs.lineup }, heroProgress: { loadout: C0.G.inputs.defaultLoadout }, opponentTeam: C0.aiTeamById(team.id) });
  if (!out.ok) throw new Error(`prepareLiveMatch ${out.stage}: ${JSON.stringify(out.errors).slice(0, 300)}`);
  return { e: out.engine, setup: out.setup, meta: { opponent: team.id, template: tpl } };
}

/** Unit-test engine (check_hero_revive_v29): balanceTool ruleset `rs`, STANDARD layout, the given seats forced to the given heroes
 *  (default b5 = shengguang, r5 = shiguang — the same placement as the TDR v28 unit checks). */
export async function reviveUnitEngine(rs, seed, seats = { b5: "shengguang", r5: "shiguang" }) { return (await reviveUnitBuild(rs, seed, seats)).e; }
export async function reviveUnitBuild(rs, seed, seats = { b5: "shengguang", r5: "shiguang" }) {
  const { h } = await harness();
  return toolEngine(h, rs, seed, "STANDARD", (roster) => {
    const want = new Set(Object.values(seats));
    for (const [seat, row] of Object.entries(roster)) if (!seats[seat] && want.has(row.heroId)) row.heroId = null;
    for (const [seat, hero] of Object.entries(seats)) roster[seat].heroId = hero;
    const used = new Set(Object.values(roster).map((r) => r.heroId).filter(Boolean));
    const spare = HX.supports.filter((x) => !used.has(x));
    for (const row of Object.values(roster)) if (!row.heroId) row.heroId = spare.shift();
  });
}

/** spec = { plan, arm, seed, cell } → { e, setup, meta } at t = 0. */
export async function buildSpec(spec) {
  const { h, supports } = await harness();
  const { plan, arm, seed, cell } = spec;
  if (plan === "revive" || plan === "revive2") {
    const [hero, side, layout] = cell.split(":");
    const rs = arm === "B" ? (plan === "revive2" ? "balanceTool.v30" : "balanceTool.v29") : arm === "D" ? "balanceTool.v20" : null;
    if (!rs || !REVIVE_HEROES.includes(hero)) throw new Error(`revive spec ${arm} ${cell}`);
    const b = toolEngine(h, rs, seed, layout, (r) => reviveRoster(r, hero, side, supports));
    return { ...b, meta: { hero, side, layout, seat: `${side === "blue" ? "b" : "r"}5` } };
  }
  if (plan === "rcareer" || plan === "rcareer2") {
    const [hero, side] = cell.split(":");
    const rs = arm === "B" ? (plan === "rcareer2" ? "career.v30" : "career.v29") : arm === "D" ? "career.v20" : null;
    if (!rs) throw new Error(`rcareer arm ${arm}`);
    const b = careerEngine(h, rs, seed, "mid", (r) => reviveRoster(r, hero, side, supports));
    return { ...b, meta: { ...b.meta, hero, side, seat: `${side === "blue" ? "b" : "r"}5` } };
  }
  if (plan === "commit") {
    const rs = arm === "A" ? "career.v27" : arm === "C" ? "career.v29p" : null;
    if (!rs) throw new Error(`commit arm ${arm}`);
    return careerEngine(h, rs, seed, cell);
  }
  if (plan === "crb") {
    const rs = arm === "A" ? "balanceTool.v27" : arm === "C" ? "balanceTool.v29p" : null;
    if (!rs) throw new Error(`crb arm ${arm}`);
    return { ...toolEngine(h, rs, seed, cell), meta: {} };
  }
  throw new Error(`unknown plan ${plan}`);
}

// ── observation ─────────────────────────────────────────────────────────────────────────────────────────────
const reviveSlotOf = (e, seat) => Object.entries(e.heroSkills?.[seat] ?? {}).find(([, r]) => r?.mechanic === "revive-target")?.[0] ?? null;
function statusesOf(p, t) {
  const neg = [], pos = [];
  for (const k of Object.keys(p)) {
    const m = /^heroSkill([A-Za-z]+)Until$/.exec(k);
    if (!m || !(p[k] > t)) continue;
    (NEG_STATUS.includes(m[1]) ? neg : pos).push(m[1]);
  }
  return { neg: neg.sort(), pos: pos.sort() };
}

/** Revive observer: wraps pushFx (non-enumerable) and records every revive cast with its context. */
export function reviveObserver(e) {
  const casters = e.players.map((p) => ({ p, slot: reviveSlotOf(e, p.id) })).filter((x) => x.slot);
  const ruleOf = (c) => e.heroSkills?.[c.p.id]?.[c.slot] ?? {};
  const out = { casters: casters.map((c) => ({ id: c.p.id, heroId: c.p.heroId ?? null, side: c.p.side, slot: c.slot, range: ruleOf(c).range ?? null, window: ruleOf(c).reviveWindow ?? null })),
    casts: [], aliveTargetCasts: 0, sameTickSameTarget: 0 };
  let pre = new Map();
  const follow = [];
  const origFx = e.pushFx;
  defineHidden(e, "pushFx", function (fx) {
    const r = origFx.apply(this, arguments);
    try {
      const c = casters.find((x) => x.p.id === fx?.sourceId && fx?.ability === `hero:${x.slot}`);
      if (c && fx.targetId) {
        const tgt = e.players.find((q) => q.id === fx.targetId);
        const before = pre.get(fx.targetId) ?? null;
        //  dev fix (K2 diagnosis 2026-12-05): a hero killed EARLIER IN THE SAME TICK is legitimately revivable (deathAt = this tick). The tick-start
        //  snapshot shows it alive, so the death is recognised by its own death counter (`d`, written by _resolveKill) instead of deathAt.
        const diedBefore = !!before?.dead, diedThisTick = !!before && !before.dead && !!tgt && tgt.d > before.d;
        if (!diedBefore && !diedThisTick) out.aliveTargetCasts++;
        if (out.casts.some((k) => k.t === e.t && k.target === fx.targetId)) out.sameTickSameTarget++;
        const cdBefore = before ? Object.entries(before.readyAt).filter(([, v]) => v > e.t) : [];
        const st = tgt ? statusesOf(tgt, e.t) : { neg: [], pos: [] };
        //  dev fix: skill ranks rescale the rule (shengguang R rank 2: range 10 → 10.6, cooldown 100 → 97) ⇒ read range / window AT THE CAST
        const live = ruleOf(c);
        const rec = { t: e.t, caster: c.p.id, casterSide: c.p.side, target: fx.targetId, range: live.range ?? null, window: live.reviveWindow ?? null, diedThisTick,
          deathAge: diedBefore && before.deathAt != null ? Math.round((e.t - before.deathAt) * 10) / 10 : diedThisTick ? 0 : null,
          dist: tgt ? Math.round(Math.hypot(tgt.pos.x - c.p.pos.x, tgt.pos.y - c.p.pos.y) * 10) / 10 : null,
          hpAfter: tgt ? Math.round((tgt.hp / tgt.maxHp) * 1000) / 1000 : null,
          cdReset: cdBefore.length, cdResetR: cdBefore.some(([s]) => s === "R"), negStatus: st.neg, posStatus: st.pos,
          //  rv2 (additive): cooldowns still running right after the revive (v1 resets them ⇒ 0; v2 keeps them), and the target negative statuses at tick start
          cdAfter: tgt ? Object.values(tgt.heroSkillReadyAt ?? {}).filter((v) => v > e.t).length : null, negBefore: before?.neg ?? [],
          rWithin10: false, diedWithin10: false, revivedAgainWithin30: false };
        //  same death revived twice?
        const prevSame = out.casts.filter((k) => k.target === fx.targetId && e.t - k.t <= 30);
        for (const k of prevSame) k.revivedAgainWithin30 = true;
        out.casts.push(rec);
        follow.push({ rec, until: e.t + 10 });
      }
      if (fx?.ability === "hero:R") for (const f of follow) if (f.rec.target === fx.sourceId && e.t <= f.until && e.t > f.rec.t) f.rec.rWithin10 = true;
    } catch { /* observation must never affect the match */ }
    return r;
  });
  return {
    out,
    before() {
      pre = new Map();
      for (const p of e.players) pre.set(p.id, { dead: !!p.dead, d: p.d ?? 0, deathAt: p.deathAt ?? null, readyAt: { ...(p.heroSkillReadyAt ?? {}) }, neg: p.dead ? statusesOf(p, e.t).neg : [] });
    },
    after() {
      for (const f of follow) if (!f.rec.diedWithin10 && e.t <= f.until && e.players.find((q) => q.id === f.rec.target)?.dead && e.t > f.rec.t) f.rec.diedWithin10 = true;
    },
  };
}

/** G10 classification for v19push (contract §5.2), per tick and per hero:
 *   created  = a _taskV19 object appeared this tick while the hero's invasion (_invV2 && !done) was active before or after the tick (recorded only)
 *   applied  = the engine's arbitration ledger (e.arbLedger.lastTick, the engine's own per-tick record) carries "rewrite:task_commit" for the hero
 *   overwrite= applied AND the ledger winner of that turn is LOCKABLE (invade / chase / objective_window / team_call / fight_join)
 *              ⇒ the commit really replaced a locked task. Headline gate: overwrite == 0. Cross-checked against the ledger's own `overridden` count.
 *   oldG10   = the TDR F1 definition (invasion active AND _taskV19 present AND state === _taskV19.st), reported for comparison only. */
const LOCKABLE_W = Object.freeze(["invade", "chase", "objective_window", "team_call", "fight_join"]);
export function commitObserver(e) {
  const C = { ledger: !!e.arbLedger, invadeTicks: 0, created: 0, createdWhileInvading: 0, applied: 0, appliedWhileInvading: 0, overwrite: 0, oldG10: 0, cases: [], ledgerOverridden: 0 };
  let pre = new Map();
  return {
    C,
    before() {
      pre = new Map();
      for (const p of e.players) pre.set(p.id, { task: p._taskV19 ? { st: p._taskV19.st, until: p._taskV19.until } : null, state: p.state, inv: !!(p._invV2 && !p._invV2.done) });
    },
    after() {
      const recs = e.arbLedger?.lastTick ?? [];
      const byId = new Map(recs.map((r) => [r.id, r]));
      for (const p of e.players) {
        const b = pre.get(p.id);
        const invNow = !!(p._invV2 && !p._invV2.done), inv = invNow || !!b?.inv;
        if (inv && !p.dead) C.invadeTicks++;
        const t = p._taskV19 ?? null;
        if (invNow && t && p.state === t.st) C.oldG10++;
        if (t && (!b?.task || b.task.until !== t.until || b.task.st !== t.st)) { C.created++; if (inv) C.createdWhileInvading++; }
        const rec = byId.get(p.id);
        if (rec && rec.rewrites.includes("rewrite:task_commit")) {
          C.applied++; if (inv) C.appliedWhileInvading++;
          if (LOCKABLE_W.includes(rec.winner)) {
            C.overwrite++;
            if (C.cases.length < 8) C.cases.push({ t: e.t, id: p.id, winner: rec.winner, from: b?.state ?? null, to: p.state });
          }
        }
      }
    },
    finish() {
      const L = e.arbLedger?.summary?.();
      if (L) C.ledgerOverridden = ["blue", "red"].reduce((a, s) => a + Object.entries(L[s].overridden ?? {}).filter(([k]) => k.startsWith("rewrite:task_commit|")).reduce((x, [, v]) => x + v, 0), 0);
    },
  };
}

//  Per-side match metrics: the TDR td_measure.mjs measureMatch definitions verbatim (bounces / idle / tower deaths / camps / gank windows),
//  so P1, G3–G7 are measured exactly the way the Tactical Director Recovery verdicts were (contract §5.3).
export const GANK_WIN = 12, NEAR_R = 14, BOUNCE_SEC = 6;
const LANE_STATES = new Set(["對線", "推進"]);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function runMatch(e, { capSec = CAP_SEC, revive = null, commit = null } = {}) {
  const towerKilled = new Set();
  if (typeof e._towerKillerFor === "function") { const o = e._towerKillerFor; defineHidden(e, "_towerKillerFor", function (foe) { towerKilled.add(foe.id); return o.call(this, foe); }); }
  const st = Object.fromEntries(SIDES.map((S) => [S, { deaths: 0, towerDeaths: 0, ownCamps: 0, enemyCamps: 0, ganks: 0, gankContacts: 0, o1Kills: 0, o1Deaths: 0,
    bounces: 0, aliveSec: 0, idleTicks: 0, aliveTicks: 0, revives: 0, jgDeaths: 0 }]));
  const jg = Object.fromEntries(SIDES.map((S) => [S, e.players.find((p) => p.side === S && p.role === "jungle") ?? null]));
  const prevUntil = { blue: e._tac?.blue?.gankUntil ?? 0, red: e._tac?.red?.gankUntil ?? 0 };
  const open = { blue: [], red: [] };
  const was = new Map(), prevPos = new Map(), prevAtk = new Map(), prevResp = new Map(), seg = new Map(), campAlive = new Map();
  for (const p of e.players) { was.set(p.id, !!p.dead); prevPos.set(p.id, { x: p.pos.x, y: p.pos.y }); prevAtk.set(p.id, p.atkCd ?? 0); prevResp.set(p.id, p.respawn ?? 0); }
  let ticks = 0;
  const cap = capSec / DT;
  while (!e.over && ticks < cap) {
    revive?.before(); commit?.before();
    e.tick(DT); ticks++;
    revive?.after(); commit?.after();
    const t = e.t;
    const deathsNow = [];
    for (const p of e.players) {
      const w = was.get(p.id);
      if (p.dead && !w) { st[p.side].deaths++; if (p.role === "jungle") st[p.side].jgDeaths++; if (towerKilled.has(p.id)) st[p.side].towerDeaths++; deathsNow.push({ side: p.side, pos: { x: p.pos.x, y: p.pos.y } }); }
      if (!p.dead && w && prevResp.get(p.id) > DT + 1e-9) st[p.side].revives++;
      if (!p.dead) towerKilled.delete(p.id);
      was.set(p.id, !!p.dead); prevResp.set(p.id, p.respawn ?? 0);
    }
    for (const c of e.neutrals?.camps ?? []) {
      const w = campAlive.get(c.id) ?? false;
      if (w && !c.alive && c.killerTeam) { if (c.killerTeam === c.side) st[c.killerTeam].ownCamps++; else st[c.killerTeam].enemyCamps++; }
      campAlive.set(c.id, !!c.alive);
    }
    for (const S of SIDES) {
      const T = e._tac?.[S], J = jg[S];
      if (!T || !J) continue;
      if (T.gankUntil > prevUntil[S] + 1e-9 && T.gankUntil > t - 1e-9) { st[S].ganks++; open[S].push({ t0: t, lane: T.gankLane, contact: false }); }
      prevUntil[S] = T.gankUntil;
      for (const g of open[S]) {
        if (!J.dead && !g.contact && e.players.some((q) => q.side !== S && !q.dead && q.role !== "jungle" && q.lane === g.lane && dist(J.pos, q.pos) <= e._engageRange(J) + 1)) g.contact = true;
        for (const d of deathsNow) {
          if (dist(d.pos, J.pos) > NEAR_R) continue;
          if (d.side === S) st[S].o1Deaths++; else { st[S].o1Kills++; g.contact = true; }
        }
      }
      const keep = [];
      for (const g of open[S]) { if (t - g.t0 >= GANK_WIN) { if (g.contact) st[S].gankContacts++; } else keep.push(g); }
      open[S] = keep;
    }
    for (const p of e.players) {
      const S = st[p.side];
      if (p.dead) { prevPos.set(p.id, { x: p.pos.x, y: p.pos.y }); prevAtk.set(p.id, p.atkCd ?? 0); continue; }
      S.aliveTicks++; S.aliveSec += DT;
      const pp = prevPos.get(p.id), moved = dist(pp, p.pos), attacked = (p.atkCd ?? 0) > (prevAtk.get(p.id) ?? 0) + 1e-9;
      if (moved < 0.1 && !attacked) S.idleTicks++;
      prevPos.set(p.id, { x: p.pos.x, y: p.pos.y }); prevAtk.set(p.id, p.atkCd ?? 0);
      const cur = seg.get(p.id);
      if (!cur) seg.set(p.id, { st: p.state, t0: t, prev: null });
      else if (cur.st !== p.state) {
        if (cur.prev && LANE_STATES.has(cur.st) && LANE_STATES.has(p.state) && cur.prev.st === p.state && t - cur.t0 < BOUNCE_SEC) S.bounces++;
        seg.set(p.id, { st: p.state, t0: t, prev: { st: cur.st } });
      }
    }
  }
  for (const S of SIDES) for (const g of open[S]) if (g.contact) st[S].gankContacts++;
  const sides = {};
  for (const S of SIDES) { const r = st[S]; sides[S] = { ...r, aliveSec: Math.round(r.aliveSec), teamGold: Math.round(S === "blue" ? e.bGold : e.rGold), kills: S === "blue" ? e.bK : e.rK }; }
  return { ticks, over: !!e.over, winner: e.winner ?? null, endT: e.t, kernel: e._simKernel?.id ?? "native", revive: !!e._reviveV29, commitPush: !!e._commitPushV24, sides };
}

export async function measureSpec(spec) {
  const b = await buildSpec(spec);
  const e = b.e;
  const rv = ["revive", "revive2", "rcareer", "rcareer2"].includes(spec.plan) ? reviveObserver(e) : null;
  const cm = spec.plan === "commit" || spec.plan === "crb" ? commitObserver(e) : null;
  const res = runMatch(e, { revive: rv, commit: cm });
  cm?.finish();
  //  caster hero ids come from the setup roster (engine players carry no heroId)
  if (rv) for (const c of rv.out.casters) c.heroId = b.setup?.roster?.[c.id]?.heroId ?? c.heroId ?? null;
  const row = { schema: MFR_MEASURE_SCHEMA, key: `${spec.plan}|${spec.arm}|${spec.seed}|${spec.cell}`, ...spec, rulesetId: b.setup?.ruleset?.rulesetId ?? null,
    simVersion: b.setup?.ruleset?.simVersion ?? null, meta: b.meta ?? {}, ...res };
  if (rv) {
    row.revive = rv.out;
    row.reviveBySide = Object.fromEntries(SIDES.map((s) => [s, rv.out.casts.filter((c) => c.casterSide === s).length]));
  }
  if (cm) row.commit = cm.C;
  if (e.exec) row.exec = { blue: { ...e.exec.blue }, red: { ...e.exec.red } };
  return row;
}

// ── CLI / workers ──────────────────────────────────────────────────────────────────────────────────────────
const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
async function workerMain() {
  process.on("message", async (m) => {
    if (m?.type !== "spec") return;
    try { process.send({ type: "row", row: await measureSpec(m.spec) }); }
    catch (err) { process.send({ type: "err", spec: m.spec, error: String(err?.stack ?? err).slice(0, 800) }); }
  });
  process.send({ type: "ready" });
}
async function main() {
  const plan = arg("plan"), arms = (arg("arms") ?? "").split(",").filter(Boolean), from = Number(arg("from")), count = Number(arg("count", "1"));
  const cells = (arg("cells") ?? "").split(",").filter(Boolean), out = arg("out"), workers = Math.max(1, Number(arg("workers", "3")));
  if (!plan || !arms.length || !Number.isFinite(from) || from % 2 !== 1 || !cells.length || !out) {
    console.error("usage: --plan= --arms= --from=<odd> --count= --cells= --out= [--workers=3]"); process.exit(2);
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const done = new Set();
  if (fs.existsSync(out)) for (const ln of fs.readFileSync(out, "utf8").split("\n")) { if (!ln.trim()) continue; try { done.add(JSON.parse(ln).key); } catch { /* partial line */ } }
  const specs = [];
  for (let i = 0; i < count; i++) for (const cell of cells) for (const a of arms) {
    const spec = { plan, arm: a, seed: from + 2 * i, cell };
    if (!done.has(`${plan}|${a}|${spec.seed}|${cell}`)) specs.push(spec);
  }
  console.log(`[mfr_measure] ${plan}: ${specs.length} to run (${done.size} already in ${out}), workers=${workers}`);
  let next = 0, ok = 0, errs = 0;
  const t0 = Date.now();
  await new Promise((resolve) => {
    let live = 0;
    const spawn = () => {
      const w = fork(fileURLToPath(import.meta.url), ["--worker-mfr"], { stdio: ["ignore", "inherit", "inherit", "ipc"] });
      live++;
      const feed = () => { if (next < specs.length) w.send({ type: "spec", spec: specs[next++] }); else { w.kill(); } };
      w.on("message", (m) => {
        if (m.type === "ready") return feed();
        if (m.type === "row") { fs.appendFileSync(out, JSON.stringify(m.row) + "\n"); ok++; }
        else if (m.type === "err") { errs++; console.error(`[mfr_measure] ERROR ${JSON.stringify(m.spec)}: ${m.error}`); }
        if ((ok + errs) % 50 === 0) console.log(`[mfr_measure] ${ok + errs}/${specs.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
        feed();
      });
      w.on("exit", () => { live--; if (live === 0) resolve(); });
    };
    for (let i = 0; i < Math.min(workers, Math.max(1, specs.length)); i++) spawn();
  });
  console.log(`[mfr_measure] done ok=${ok} errors=${errs} in ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(errs ? 1 : 0);
}
if (process.argv.includes("--worker-mfr")) workerMain();
else if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
