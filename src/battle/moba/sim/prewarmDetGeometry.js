// ============================================================================
//  battle/moba/sim/prewarmDetGeometry.js — det.v2 map-geometry prewarm (Sprint 2A Recovery §2.4 item 4, 2026-11-27). NOT simulation semantics.
//
//  The det.v2 copies of the map geometry caches (tower placement, navigation field and structures, structure cells; keyed by simKernelId())
//  are pure functions of constant map data. Without prewarm they are built cold inside the first det.v2 engine constructor (~1 s on desktop).
//  This module builds the SAME caches earlier, in stages, yielding the main thread between stages:
//     navShapes (layout + terrain shapes, incl. jungle masses) → towers (tower placement) → navField (distance field)
//     → navStructures (structure discs + blocking classification, commits the nav cache) → navCells (structure cells for HERO_RADIUS)
//  Every stage calls the same builder functions with the same arguments as the cold path, inside withSimKernel(DET_V2_SIM_KERNEL) ⇒ the cached
//  objects are value-for-value identical to the cold build (tools/s2ar/check_perf_equiv.mjs part c).
//  · Never runs by itself: the caller decides (MatchmakingScreen, only when the current flags resolve a det ruleset; production = career.v20 never).
//  · finishDetGeometryPrewarm() runs whatever is left synchronously (match start); it never repeats a finished stage.
//  · Terrain shapes are not cached on their own in the frozen map modules, so the tower stage (buildTowerPlacement) builds its own copy exactly
//    as the cold path does; the stages only move work earlier, they never add or skip any.
// ============================================================================
import { withSimKernel, DET_V2_SIM_KERNEL } from "./simMathContext.js";
import { buildTowerPlacement } from "../map/mobaTowerPlacement.js";
import { navPrewarmStage } from "../nav/mobaNavigation.js";

export const DET_GEOMETRY_PREWARM_STAGES = Object.freeze(["navShapes", "towers", "navField", "navStructures", "navCells"]);

let state = null;   // { next: index of the next stage, done, promise, log: [stage…] }

function runStage(name) {
  withSimKernel(DET_V2_SIM_KERNEL, () => {
    if (name === "towers") buildTowerPlacement();
    else navPrewarmStage(name);
  });
  state.log.push(name);
}

const defaultYield = () => new Promise((resolve) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => resolve(), { timeout: 200 });
  else setTimeout(resolve, 0);
});

/**
 * Start the staged prewarm (idempotent: a second call returns the same promise). Resolves when every stage is done.
 * @param opts.yieldFn  () => Promise — how to yield between stages (default requestIdleCallback / setTimeout 0)
 * @param opts.stopAfter run at most this many stages, then stop (research tools: simulate "match started mid-prewarm")
 */
export function startDetGeometryPrewarm({ yieldFn = defaultYield, stopAfter = Infinity } = {}) {
  if (state) return state.promise;
  state = { next: 0, done: false, promise: null, log: [] };
  const S = state;
  S.promise = (async () => {
    let ran = 0;
    while (S.next < DET_GEOMETRY_PREWARM_STAGES.length && !S.done) {
      await yieldFn();
      if (S.done || ran >= stopAfter) break;
      const name = DET_GEOMETRY_PREWARM_STAGES[S.next++];
      runStage(name);
      ran++;
    }
    if (S.next >= DET_GEOMETRY_PREWARM_STAGES.length) S.done = true;
    return S.done;
  })();
  return S.promise;
}

/** Match start: if a prewarm was started, finish the remaining stages synchronously now (no stage runs twice). No-op otherwise. */
export function finishDetGeometryPrewarm() {
  if (!state || state.done) return !!state?.done;
  while (state.next < DET_GEOMETRY_PREWARM_STAGES.length) runStage(DET_GEOMETRY_PREWARM_STAGES[state.next++]);
  state.done = true;
  return true;
}

/** Research tools / UI diagnostics: { started, done, ran: [stage…] }. */
export function detGeometryPrewarmStatus() {
  return { started: !!state, done: !!state?.done, ran: state ? [...state.log] : [] };
}

/** Does the ruleset the current flags resolve to use the det.v2 kernel? (the only case in which prewarm is allowed) */
export function rulesetNeedsDetPrewarm(ruleset) {
  return ruleset?.layers?.mathKernel === "det.v2";
}
