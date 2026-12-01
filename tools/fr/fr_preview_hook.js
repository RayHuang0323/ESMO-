// ============================================================================
//  tools/fr/fr_preview_hook.js — MOBA Foundation Recovery v27 owner preview hook (loaded ONLY by tools/fr/vite.v27-preview.config.mjs).
//  Re-exports the C2 measurement API unchanged (window.__esmoC1 / window.__esmoC2; forceMatch records the live match and returns it unchanged)
//  and adds one read-only probe: window.__esmoFrPrewarm() = detGeometryPrewarmStatus() ({ started, done, ran: [stage…] }), so the F″
//  browser measurement can show that the matchmaking screen really started the det.v2 geometry prewarm. Nothing here changes a match.
// ============================================================================
import { detGeometryPrewarmStatus } from "../../src/battle/moba/sim/prewarmDetGeometry.js";
export { forceMatch } from "../c2/c2_preview_hook.js";

if (typeof window !== "undefined") {
  Object.defineProperty(window, "__esmoFrPrewarm", { value: () => detGeometryPrewarmStatus(), configurable: false, enumerable: false, writable: false });
}
