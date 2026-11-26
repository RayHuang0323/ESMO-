// ============================================================================
//  tools/v26r/device/match_worker.js — Web Worker for the v26 device check: runs one MatchSetup with device_runner.js (the same code Node ran)
//  so the page stays responsive. Messages: in { id, setupJson } → out { id, type: "progress", ticks, t } … { id, type: "done", result } | "error".
// ============================================================================
import { runMatch } from "./device_runner.js";

self.onmessage = async (ev) => {
  const { id, setupJson } = ev.data || {};
  try {
    const result = await runMatch(setupJson, { onProgress: (p) => self.postMessage({ id, type: "progress", ...p }) });
    self.postMessage({ id, type: "done", result });
  } catch (e) {
    self.postMessage({ id, type: "error", error: String((e && (e.stack || e.message)) || e) });
  }
};
self.postMessage({ type: "ready" });
