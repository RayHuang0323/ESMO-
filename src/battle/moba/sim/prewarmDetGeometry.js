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
//
//  MOBA Core Unification（2026-12-08，TD-TAC-73）：worker 模式（只給 moba-sim.v31 以後的 det 規則集；prewarmOptionsFor）。
//  · 同一份建造工作改在 Web Worker（detGeometry.worker.js → detGeometryTransfer.js）裡跑，主執行緒只收資料、重建距離場的三個函式、放進同一個快取。
//  · worker 建不起來、出錯、資料不合 ⇒ 自動退回上面的分段預熱（行為與之前相同）。開戰時還沒收到 ⇒ finishDetGeometryPrewarm() 照舊同步補完、
//    結束 worker、丟掉之後才到的資料（快取已存在 ⇒ adopt 一律略過）。
//  · 沒有傳 workerFactory（v26／v27 規則集、所有研究工具）⇒ 與之前逐字相同的分段預熱。
//  證明（收下的快取＝冷建逐值相同、對局逐 tick 相同、各種退回路徑）：tools/mcu/check_det_worker_equiv.mjs。
// ============================================================================
import { withSimKernel, DET_V2_SIM_KERNEL } from "./simMathContext.js";
import { buildTowerPlacement } from "../map/mobaTowerPlacement.js";
import { navPrewarmStage } from "../nav/mobaNavigation.js";
import { adoptDetGeometryPayload } from "./detGeometryTransfer.js";

export const DET_GEOMETRY_PREWARM_STAGES = Object.freeze(["navShapes", "towers", "navField", "navStructures", "navCells"]);

let state = null;   // { next, done, promise, log: [stage…], mode: "staged"|"worker", worker, settle, workerMs, adopted, workerError }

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

function endWorker(S) {
  const w = S.worker;
  S.worker = null;
  if (w && typeof w.terminate === "function") w.terminate();
}

/**
 * Start the prewarm (idempotent: a second call returns the same promise). Resolves when every stage is done (true) or stopped (false).
 * @param opts.yieldFn       () => Promise — how to yield between stages (default requestIdleCallback / setTimeout 0)
 * @param opts.stopAfter     run at most this many stages, then stop (research tools: simulate "match started mid-prewarm")
 * @param opts.workerFactory () => Worker-like | null — v31+: build the geometry off the main thread (see the header); null ⇒ staged
 */
export function startDetGeometryPrewarm({ yieldFn = defaultYield, stopAfter = Infinity, workerFactory = null } = {}) {
  if (state) return state.promise;
  state = { next: 0, done: false, promise: null, log: [], mode: "staged", worker: null, settle: null, workerMs: null, adopted: null, workerError: null };
  const S = state;
  const staged = async () => {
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
  };
  let w = null;
  if (typeof workerFactory === "function") {
    try { w = workerFactory(); } catch (err) { S.workerError = String(err?.message ?? err); w = null; }
  }
  if (!w) { S.promise = staged(); return S.promise; }
  S.mode = "worker"; S.worker = w;
  S.promise = new Promise((resolve) => {
    S.settle = resolve;
    const fallback = (why) => {
      S.workerError = why; endWorker(S); S.settle = null;
      if (S.done) return resolve(true);
      S.mode = "staged";
      staged().then(resolve);
    };
    w.onmessage = (event) => {
      const m = event?.data;
      if (S.done) { endWorker(S); S.settle = null; return resolve(true); }   // finish() already built the caches; the late payload is dropped
      if (!m?.ok) return fallback(m?.error ?? "worker failed");
      const adopted = adoptDetGeometryPayload(m.payload);
      S.workerMs = Number.isFinite(m.ms) ? m.ms : null; S.adopted = adopted;
      if (!(adopted.towers && adopted.nav)) return fallback("payload not adopted");   // the staged path builds whatever is still missing
      endWorker(S); S.settle = null;
      S.log.push("worker"); S.next = DET_GEOMETRY_PREWARM_STAGES.length; S.done = true;
      resolve(true);
    };
    w.onerror = (e) => fallback(String(e?.message ?? "worker error"));
    w.postMessage({ type: "compute" });
  });
  return S.promise;
}

/** Match start: if a prewarm was started, finish the remaining stages synchronously now (no stage runs twice). No-op otherwise. */
export function finishDetGeometryPrewarm() {
  if (!state || state.done) return !!state?.done;
  if (state.worker) { endWorker(state); state.mode = "worker-late"; }   // too late for the worker: build exactly like the cold path
  while (state.next < DET_GEOMETRY_PREWARM_STAGES.length) runStage(DET_GEOMETRY_PREWARM_STAGES[state.next++]);
  state.done = true;
  if (state.settle) { const s = state.settle; state.settle = null; s(true); }
  return true;
}

/** Research tools / UI diagnostics: { started, done, ran: [stage…], mode, workerMs, adopted, workerError }. */
export function detGeometryPrewarmStatus() {
  return { started: !!state, done: !!state?.done, ran: state ? [...state.log] : [], mode: state?.mode ?? null,
    workerMs: state?.workerMs ?? null, adopted: state?.adopted ?? null, workerError: state?.workerError ?? null };
}

/** Does the ruleset the current flags resolve to use the det.v2 kernel? (the only case in which prewarm is allowed) */
export function rulesetNeedsDetPrewarm(ruleset) {
  return ruleset?.layers?.mathKernel === "det.v2";
}

/** The Web Worker of the v31 mode (null when the platform has none). The URL literal must stay here: Vite bundles the worker from it. */
export function createDetGeometryWorker() {
  if (typeof Worker !== "function") return null;
  try { return new Worker(new URL("./detGeometry.worker.js", import.meta.url), { type: "module" }); }
  catch (err) { console.warn("[prewarmDetGeometry] worker unavailable, staged prewarm:", err); return null; }
}

/** MOBA Core Unification：moba-sim.v31 以後的 det 規則集用 worker 模式；v26／v27 照舊分段（選項逐字為空）。 */
export function prewarmOptionsFor(ruleset) {
  const m = /^moba-sim\.v(\d+)$/.exec(String(ruleset?.simVersion ?? ""));
  return m && Number(m[1]) >= 31 ? { workerFactory: createDetGeometryWorker } : {};
}
