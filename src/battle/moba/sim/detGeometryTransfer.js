// ============================================================================
//  battle/moba/sim/detGeometryTransfer.js — det.v2 map geometry computed OFF the main thread (MOBA Core Unification, TD-TAC-73, 2026-12-08).
//  NOT simulation semantics (same status as prewarmDetGeometry.js): it only moves WHERE the det.v2 geometry caches are built.
//
//   computeDetGeometryPayload()  — runs in a Web Worker (detGeometry.worker.js): builds the tower placement, the nav cache and the HERO_RADIUS
//                                  structure cells with the SAME builder functions the cold path uses, inside withSimKernel(DET_V2_SIM_KERNEL),
//                                  and returns plain data (the three distance-field accessor functions removed; typed arrays transferable).
//   adoptDetGeometryPayload(p)   — main thread: hands that data to the adopt functions of the two modules, which rebuild the accessors with
//                                  the same expression and skip any cache that already exists (e.g. the match already started cold).
//  Proof (adopted caches = cold build value for value; matches per-tick identical; late / missing / corrupt worker ⇒ the old path):
//  tools/mcu/check_det_worker_equiv.mjs.
//  ⚠ Must not import prewarmDetGeometry.js (that module creates the Worker ⇒ the worker bundle would recurse).
// ============================================================================
import { withSimKernel, DET_V2_SIM_KERNEL } from "./simMathContext.js";
import { exportTowerPlacementForTransfer, adoptTowerPlacementCache } from "../map/mobaTowerPlacement.js";
import { exportDetNavForTransfer, adoptDetNavCache } from "../nav/mobaNavigation.js";

export const DET_GEOMETRY_PAYLOAD_SCHEMA = "esmo.det-geometry-payload.v1";

/** Worker side: the det.v2 geometry as plain, structured-cloneable data. */
export function computeDetGeometryPayload() {
  return withSimKernel(DET_V2_SIM_KERNEL, () => ({
    schema: DET_GEOMETRY_PAYLOAD_SCHEMA,
    towers: exportTowerPlacementForTransfer(),
    nav: exportDetNavForTransfer(),
  }));
}

/** The ArrayBuffers of the distance field (transferred, not copied; each buffer listed once). */
export function payloadTransferables(p) {
  const F = p?.nav?.F, out = new Set();
  for (const a of [F?.dist, F?.wall, F?.wallId]) if (a && a.buffer instanceof ArrayBuffer) out.add(a.buffer);
  return [...out];
}

/** Main-thread side. Returns { towers, nav }: true = adopted, false = skipped (already built, or the payload does not fit). */
export function adoptDetGeometryPayload(p) {
  if (p?.schema !== DET_GEOMETRY_PAYLOAD_SCHEMA) return { towers: false, nav: false };
  return withSimKernel(DET_V2_SIM_KERNEL, () => ({ towers: adoptTowerPlacementCache(p.towers), nav: adoptDetNavCache(p.nav) }));
}
