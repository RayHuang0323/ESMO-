// ============================================================================
//  tools/v26r/device/device_runner.js — v26 device check, Test B/C "one match" (2026-11-26). Shared by Node (gen_expected.mjs), the page's
//  Web Worker (match_worker.js) and the main-thread fallback, so the device runs exactly the code Node ran.
//
//  Same procedure as tools/c1/c1_state_digest.js runDigest (the C1/C2 cross-engine runs): assemble the MatchSetup JSON with
//  tools/c1/c1_assemble.js, digest the whole engine state, then tick(0.5) until over or t ≥ 3000, digesting after every tick.
//  On top of that every per-tick digest is folded into a chain hash, and tick time / digest time are measured separately.
//  Nothing here writes to the engine or to any module state.
// ============================================================================
import { c1Assemble } from "../../c1/c1_assemble.js";
import { stateDigest, C1_DIGEST_VERSION } from "../../c1/c1_state_digest.js";

export const RUNNER_VERSION = "V26DeviceRunner.v1";
export const DIGEST_VERSION = C1_DIGEST_VERSION;
export const DT = 0.5, CAP_SEC = 3000, CHUNK = 40;
const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

/** Chain step: 64-bit FNV-style (two 32-bit lanes) over the previous chain hex and this tick's digest. */
export function chainStep(prev, digest) {
  let a = 0x811c9dc5 | 0, b = 0x01000193 | 0;
  const s = prev + "|" + digest;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x0100019d); }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Run one MatchSetup to the end.
 * @param setupJson  MatchSetup JSON string (built in Node by gen_expected.mjs)
 * @param opts.onProgress ({ ticks, t }) after every chunk
 * @param opts.yieldFn    async () => void after every chunk (main-thread fallback; omit in Node / worker)
 */
export async function runMatch(setupJson, { onProgress = null, yieldFn = null, capSec = CAP_SEC } = {}) {
  const w0 = now();
  const a0 = now(); const r = c1Assemble(setupJson); const e = r.engine; const assembleMs = now() - a0;
  let rulesetId = null; try { rulesetId = JSON.parse(setupJson)?.ruleset?.rulesetId ?? null; } catch { rulesetId = null; }
  const kernel = e._simKernel?.id ?? "native";
  const perTick = [stateDigest(e)];
  let chain = chainStep("v26d", perTick[0]), ticks = 0, simMs = 0, digestMs = 0;
  const chunkTick = [];
  while (!e.over && e.t < capSec) {
    let n = 0, tickSum = 0;
    for (; n < CHUNK && !e.over && e.t < capSec; n++) {
      const t1 = now(); e.tick(DT); const t2 = now(); const d = stateDigest(e); const t3 = now();
      tickSum += t2 - t1; digestMs += t3 - t2;
      perTick.push(d); chain = chainStep(chain, d); ticks++;
    }
    simMs += tickSum;
    if (n === CHUNK) chunkTick.push(tickSum / n);
    if (onProgress) onProgress({ ticks, t: e.t });
    if (yieldFn) await yieldFn();
  }
  const wallMs = now() - w0;
  return {
    runner: RUNNER_VERSION, digest: DIGEST_VERSION, kernel, rulesetId,
    ticks, over: !!e.over, winner: e.winner ?? null, endT: e.t, kills: [e.bK, e.rK],
    final: perTick[perTick.length - 1], chain, perTick: perTick.join(""),
    timing: { msPerTickMedian: median(chunkTick), simMs, digestMs, assembleMs, wallMs, chunks: chunkTick.length },
  };
}

/** Compare a run with its expected record; returns { ok, fields, firstDifferentTick }. */
export function compareRun(exp, act) {
  const fields = {};
  for (const k of ["ticks", "winner", "endT", "final", "chain", "kernel"]) fields[k] = { expected: exp[k], actual: act[k], ok: exp[k] === act[k] };
  let first = -1;
  const E = exp.perTick ?? "", A = act.perTick ?? "", n = Math.max(E.length, A.length) / 16;
  for (let k = 0; k < n; k++) if (E.substr(k * 16, 16) !== A.substr(k * 16, 16)) { first = k; break; }
  return { ok: Object.values(fields).every((f) => f.ok) && first === -1, fields, firstDifferentTick: first };
}
