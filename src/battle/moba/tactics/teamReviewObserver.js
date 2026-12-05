// ============================================================================
//  battle/moba/tactics/teamReviewObserver.js — post-match team review observer (teamReview.v1; MOBA Modular Feature Recovery, 2026-12-05)
//
//  Contract: review/modular-feature-recovery/01_盤點與事前契約.md §4 (line B).
//
//  WHAT IT IS: a READ-ONLY observer attached to a live LogicEngine from OUTSIDE. It is not a ruleset layer, is not in
//  SIMULATION_SEMANTICS_FILES and the engine never imports it. attachTeamReview() defines two NON-ENUMERABLE own properties on the
//  engine instance (`tick`, `snapshot`) that call the original method and return its result unchanged, plus a non-enumerable
//  `__teamReview` state. stateDigest walks enumerable fields only, so a match with and without the observer has the same per-tick
//  digest (tools/mfr/check_team_review.mjs proves it on v20 and v29 matches).
//
//  WHAT IT RECORDS (only events the running ruleset really produces; nothing estimated):
//   · gank start   = an increase of the engine's own tactic-execution counter exec[side].<lane>Ganks (the SAME counter the
//                    「戰術執行」 panel shows ⇒ the two panels can never disagree; TD-TAC-78).
//   · gank outcome = for the window the engine opened (_tac[side].gankUntil): contact (a visible enemy laner of that lane within the
//                    jungler's engage range + 1), jungler died first, or timeout (window ended, no contact).
//   · gank kill    = an increase of exec[side].gankKills (engine counter: the jungler's kill inside its gank window).
//   · camp clears  = a jungle camp going from alive to cleared, credited to the camp's killerTeam (own / enemy camp).
//  Push commits are NOT recorded: v19push exists only in career.v29p, and the review must not show a row the ruleset cannot produce.
//
//  Visibility for "contact" is the same rule the engine uses (any living teammate within 16, target not stealthed). Distances are
//  compared squared (no sqrt), so the result does not depend on the math kernel.
// ============================================================================

export const TEAM_REVIEW_VERSION = "teamReview.v1";
export const TEAM_REVIEW_LANES = Object.freeze(["top", "mid", "bot"]);
const SIDES = ["blue", "red"];
const SEEN_R = 16;
const RECENT_MAX = 16;

const newLedger = () => ({
  gankStarts: 0, gankByLane: { top: 0, mid: 0, bot: 0 },
  gankContacts: 0, gankJunglerDied: 0, gankTimeouts: 0, gankKills: 0,
  ownCampClears: 0, enemyCampClears: 0,
  recent: [],
});
const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };
const defineHidden = (obj, key, value) => Object.defineProperty(obj, key, { value, enumerable: false, configurable: true, writable: true });

function note(L, t, kind, lane) {
  L.recent.push({ t: Math.round(t * 10) / 10, kind, lane: lane ?? null });
  if (L.recent.length > RECENT_MAX) L.recent.shift();
}
const execOf = (e, side) => e.exec?.[side] ?? null;
const campsOf = (e) => e.neutrals?.camps ?? [];

function seenBy(e, side, q) {
  if (q.dead) return false;
  if (typeof e._heroSkillStealthed === "function" && e._heroSkillStealthed(q)) return false;
  for (const a of e.players) if (a.side === side && !a.dead && d2(a.pos, q.pos) <= SEEN_R * SEEN_R) return true;
  return false;
}
function engageR(e, p) {
  const r = typeof e._engageRange === "function" ? e._engageRange(p) : 8;
  return (Number.isFinite(r) ? r : 8) + 1;
}

/** Attach to an engine that has not ticked yet. Returns the engine (same object). Calling twice is a no-op. */
export function attachTeamReview(e) {
  if (!e || e.__teamReview) return e;
  const S = {
    version: TEAM_REVIEW_VERSION,
    ledger: { blue: newLedger(), red: newLedger() },
    prev: Object.fromEntries(SIDES.map((s) => [s, { ...Object.fromEntries(TEAM_REVIEW_LANES.map((l) => [l, execOf(e, s)?.[`${l}Ganks`] ?? 0])), kills: execOf(e, s)?.gankKills ?? 0 }])),
    active: { blue: null, red: null },
    campAlive: new Map(campsOf(e).map((c) => [c, c.alive !== false])),
  };
  defineHidden(e, "__teamReview", S);
  const origTick = e.tick, origSnap = e.snapshot;
  defineHidden(e, "tick", function (...args) {
    const r = origTick.apply(this, args);
    observe(this, S);
    return r;
  });
  defineHidden(e, "snapshot", function (...args) {
    const snap = origSnap.apply(this, args);
    //  Only the final snapshot carries the review (BattleResult is built once, at snap.over; per-frame snapshots stay unchanged).
    if (snap && snap.over) return { ...snap, teamReview: teamReviewSnapshot(S) };
    return snap;
  });
  return e;
}

function closeGank(e, S, side, outcome) {
  const G = S.active[side];
  if (!G) return;
  const L = S.ledger[side];
  if (outcome === "contact") L.gankContacts++;
  else if (outcome === "died") L.gankJunglerDied++;
  else L.gankTimeouts++;
  note(L, e.t, `gank_${outcome}`, G.lane);
  S.active[side] = null;
}

function observe(e, S) {
  for (const side of SIDES) {
    const L = S.ledger[side], ex = execOf(e, side), P = S.prev[side];
    if (!ex) continue;
    const st = e._tac?.[side] ?? null;
    //  1) gank starts = increases of the engine's own counters (same source as the 戰術執行 panel)
    for (const lane of TEAM_REVIEW_LANES) {
      const cur = ex[`${lane}Ganks`] ?? 0;
      for (let k = P[lane]; k < cur; k++) {
        if (S.active[side]) closeGank(e, S, side, "timeout");   // superseded by a new window (engine opened a new one)
        L.gankStarts++; L.gankByLane[lane]++;
        note(L, e.t, "gank_start", lane);
        const jg = e.players.find((q) => q.side === side && q.role === "jungle") ?? null;
        S.active[side] = { lane, junglerId: jg?.id ?? null, until: st?.gankUntil ?? e.t };
      }
      P[lane] = cur;
    }
    const kills = ex.gankKills ?? 0;
    if (kills > P.kills) { L.gankKills += kills - P.kills; P.kills = kills; }
    //  2) outcome of the open window
    const G = S.active[side];
    if (G) {
      const jg = e.players.find((q) => q.id === G.junglerId) ?? null;
      if (!jg) closeGank(e, S, side, "timeout");
      else if (jg.dead) closeGank(e, S, side, "died");
      else if (e.players.some((f) => f.side !== side && f.role !== "jungle" && f.lane === G.lane && seenBy(e, side, f) && d2(jg.pos, f.pos) <= engageR(e, jg) ** 2)) closeGank(e, S, side, "contact");
      else if (e.t >= G.until) closeGank(e, S, side, "timeout");
    }
  }
  //  3) camp clears (alive → cleared), credited to the camp's killerTeam
  for (const c of campsOf(e)) {
    const was = S.campAlive.get(c) ?? true, now = c.alive !== false;
    if (was && !now && (c.killerTeam === "blue" || c.killerTeam === "red")) {
      const L = S.ledger[c.killerTeam];
      if (c.side === c.killerTeam) L.ownCampClears++; else L.enemyCampClears++;
    }
    S.campAlive.set(c, now);
  }
}

/** Deep copy for BattleResult (small: counters + at most 16 recent events per side). */
export function teamReviewSnapshot(S) {
  const cp = (L) => ({ ...L, gankByLane: { ...L.gankByLane }, recent: L.recent.map((r) => ({ ...r })) });
  return { version: S.version, blue: cp(S.ledger.blue), red: cp(S.ledger.red) };
}
