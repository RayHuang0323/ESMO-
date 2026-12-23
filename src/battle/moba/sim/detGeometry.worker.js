// ============================================================================
//  battle/moba/sim/detGeometry.worker.js — Web Worker for the det.v2 geometry prewarm (MOBA Core Unification, TD-TAC-73, 2026-12-08).
//  One job: on { type: "compute" } build the det.v2 geometry with the same builder functions as the cold path (detGeometryTransfer.js) and
//  post it back (distance-field buffers transferred). Reads no clock-dependent input, writes no game state; the main thread decides whether
//  to adopt it (prewarmDetGeometry.js). ⚠ Does not import prewarmDetGeometry.js (that module creates this Worker).
// ============================================================================
import { computeDetGeometryPayload, payloadTransferables } from "./detGeometryTransfer.js";

self.onmessage = (event) => {
  if (event.data?.type !== "compute") return;
  try {
    const t0 = performance.now();
    const payload = computeDetGeometryPayload();
    self.postMessage({ ok: true, payload, ms: performance.now() - t0 }, payloadTransferables(payload));
  } catch (error) {
    self.postMessage({ ok: false, error: String(error?.stack ?? error).slice(0, 500) });
  }
};
