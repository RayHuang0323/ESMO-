// ============================================================================
//  battle/moba/matchStartRecord.js — what a career match was started with (TD-124)
//
//  A match that is left half-way is not stored tick by tick: it is played again from its start up to the
//  saved second. That only gives the same match when the start is the same, and the start is made from the
//  running career (abilities, energy, hero mastery, the opponent's roster of the year). So a match resumed
//  after a few days became another match. The start is therefore written into the save together with the match:
//   · setup   the exact MatchSetup.v1 (the hash of it is the identity of the match);
//   · people  who sat on the five seats (names on screen, and who is rewarded at the end).
//  Rules: a damaged record is refused, never replaced by a newly built match.
//  A match without its record (started, or gone on with after a rollback, by a version that has none) can still be played; the caller is told when it changed.
//  Pure functions; not a simulation file, nothing here is read by the engine.
// ============================================================================
import { matchSetupHash, MATCH_SETUP_VERSION } from "../../platform/contracts/matchSetup.js";
import { ENGINE_SEATS, seatPlayers } from "../../platform/contracts/matchLineup.js";
import { assembleMatch } from "./matchAssembler.js";
import { sharedMatchAssemblerDeps } from "./matchAssemblerDeps.js";

export const MATCH_START_VERSION = "MatchStart.v1";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** the part of an athlete that the names on screen are made of (buildBattleRoster) */
const personOf = (p) => (p ? { id: p.id, name: p.name ?? null, lv: Number.isFinite(p.lv) ? p.lv : null, personality: p.personality ?? null, heroId: p.heroId ?? null } : null);

export function createMatchStart({ setup, setupHash, players = [], lineup = null }) {
  const seated = seatPlayers(lineup, players);
  return JSON.parse(JSON.stringify({ schema: MATCH_START_VERSION, setupHash, setup, people: Object.fromEntries(ENGINE_SEATS.map((s) => [s, personOf(seated[s])])) }));
}

const wellFormed = (r) => isObject(r) && r.schema === MATCH_START_VERSION && isObject(r.setup) && r.setup.schema === MATCH_SETUP_VERSION && typeof r.setupHash === "string" && isObject(r.people)
  && ENGINE_SEATS.every((s) => r.people[s] === null || (isObject(r.people[s]) && typeof r.people[s].id === "string"));
/** Is it the start of the match this session is playing? Not so after a rollback: a version without records went on with the match, built it again and wrote its own hash. */
const belongs = (r, config) => r.setup.rulesetId === config.ruleset?.rulesetId && r.setupHash === config.matchSetupHash;
/** The full check, once per start of a match. none: no record; stale: an intact record of a start that is no longer the match of this session; broken: damaged. */
export function readMatchStart(config) {
  const r = config?.matchStart, state = r === undefined || r === null ? "none" : !wellFormed(r) || matchSetupHash(r.setup) !== r.setupHash ? "broken" : belongs(r, config) ? "ok" : "stale";
  return { status: state, setup: state === "ok" ? r.setup : null, people: state === "ok" ? r.people : null };
}

const REFUSED = "這場比賽的開局紀錄不完整或已損壞，無法照原本的戰況接續。";
const refused = (stage, errors) => ({ ok: false, stage, errors, setup: null, setupHash: null, engine: null, applied: null, buildStrategy: null, notes: [], droppedChoices: [], source: "record", recalculated: false });

/**
 * The engine of this match, not ticked yet: from its record when the save has one, otherwise from `prepare()` (a new match, or one that an older version started).
 * Same shape as prepareLiveMatch plus `source` ("record"|"built") and `recalculated` (an older match whose career changed meanwhile: it is another match now, say so).
 */
export function startPreparedMatch({ config = null, prepare }) {
  const start = readMatchStart(config);
  if (start.status === "broken") return refused("matchStart", [{ code: "match_start_record_broken", field: "matchStart", message: REFUSED }]);
  if (start.status !== "ok") {
    const built = prepare();
    return { ...built, source: "built", recalculated: built.ok && typeof config?.matchSetupHash === "string" && config.matchSetupHash !== built.setupHash };
  }
  try {
    const a = assembleMatch(start.setup, sharedMatchAssemblerDeps());
    if (!a.ok) return refused("assembleMatch", a.errors);
    return { ok: true, stage: null, errors: [], setup: start.setup, setupHash: matchSetupHash(start.setup), engine: a.engine, applied: a.applied, buildStrategy: start.setup.buildStrategy ?? null,
      notes: [], droppedChoices: [], templateSubstitution: null, source: "record", recalculated: false };
  } catch (error) {
    return refused("exception", [{ code: "assembly_exception", field: "$", message: String(error?.message ?? error) }]);
  }
}

/** without hashing: screens call this often */
const recordOf = (session) => { const c = session?.mode === "moba" ? session.activeMatch?.config : null, r = c?.matchStart; return wellFormed(r) && belongs(r, c) ? r : null; }, peopleOf = (session) => recordOf(session)?.people ?? null;
/** Who is on the seats of this match: the athletes it was started with; without a record the arguments as they are. */
export function matchPeople({ session = null, players, lineup }) {
  const people = peopleOf(session);
  return people ? { players: ENGINE_SEATS.map((s) => people[s]).filter(Boolean), lineup: Object.fromEntries(ENGINE_SEATS.map((s) => [s, people[s]?.id ?? null])) } : { players, lineup };
}
/** seat → athlete id for the rewards of this match */
export const matchLineupOf = ({ session = null, lineup }) => matchPeople({ session, players: null, lineup }).lineup;
export const hasMatchStart = (session) => peopleOf(session) !== null;
/** Mastery level of the hero on a seat, as this match plays it (both sides); null without a record, or when another hero sits there than the one asked for. */
export function matchHeroLevel(session, seat, heroId = null) {
  const setup = recordOf(session)?.setup;
  return heroId === null || setup?.roster?.[seat]?.heroId === heroId ? setup?.loadout?.[seat]?.level ?? null : null;
}
