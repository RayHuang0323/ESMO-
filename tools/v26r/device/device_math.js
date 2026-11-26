// ============================================================================
//  tools/v26r/device/device_math.js — v26 device check, Test A "math kernel" (2026-11-26). Shared by Node (gen_expected.mjs) and the page.
//
//  A fixed, deterministic set of inputs (xorshift32, powers of two from IEEE-754 bit patterns, never `2 ** e`) is fed through
//    · the v26 kernel: DetHypot.v1 + DetMath.v1 (src/battle/moba/sim/detHypot.js, detMath.js — imported read-only), and
//    · the native kernel: Math.hypot / sin / cos / atan / atan2 / acos / asin / pow (what moba-sim ≤ v24 uses).
//  Every output's exact bit pattern goes into a 64-bit FNV-style hash (two 32-bit lanes), one hash per function and one overall.
//  About 38k evaluations per kernel ⇒ well under a second on a phone.
// ============================================================================
import { detHypot, DET_HYPOT_VERSION } from "../../../src/battle/moba/sim/detHypot.js";
import { detSin, detCos, detAtan, detAtan2, detAcos, detAsin, detPowInt, DET_MATH_VERSION } from "../../../src/battle/moba/sim/detMath.js";
import { pow2, specials as hypotSpecials } from "../../lib/det_hypot_vectors_c2.mjs";

export const DEVICE_MATH_VERSION = "V26DeviceMath.v1";
export const KERNEL_VERSIONS = Object.freeze({ hypot: DET_HYPOT_VERSION, math: DET_MATH_VERSION });

const F = new Float64Array(1), U = new Uint32Array(F.buffer);
const HI = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1 ? 1 : 0, LO = 1 - HI;
const xorshift = (seed) => { let s = seed >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const PI = 3.141592653589793;

function hasher() {
  let h1 = 0x811c9dc5 | 0, h2 = 0x01000193 | 0, n = 0;
  return {
    feed(v) { F[0] = v; h1 = Math.imul(h1 ^ U[LO], 16777619); h1 = Math.imul(h1 ^ U[HI], 16777619); h2 = Math.imul(h2 ^ U[HI], 2246822519); h2 = Math.imul(h2 ^ U[LO], 3266489917); n++; },
    done() { return { hash: (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0"), n }; },
  };
}

/** The registered inputs, built once per call (pure function of the constants below). */
export function mathInputs() {
  const r = xorshift(26026);
  const sgn = () => (r() < 0.5 ? -1 : 1);
  const hypot = [];
  for (let i = 0; i < 6000; i++) hypot.push([(r() * 2 - 1) * 1024, (r() * 2 - 1) * 1024]);                       // game range
  for (let i = 0; i < 2000; i++) hypot.push([sgn() * (1 + r()) * pow2(Math.floor(r() * 2001) - 1000), sgn() * (1 + r()) * pow2(Math.floor(r() * 2001) - 1000)]); // wide range
  for (const [x, y] of hypotSpecials()) hypot.push([x, y]);                                                         // 36 registered specials
  const angle = [];
  for (let i = 0; i < 6000; i++) angle.push((r() * 2 - 1) * 8 * PI);                                               // game angles
  for (let i = 0; i < 1000; i++) angle.push((r() * 2 - 1) * 1e5);                                                   // large arguments
  angle.push(0, -0, PI / 2, PI, -PI, 2 * PI, 1e-300, -1e-300);
  const atan2 = [];
  for (let i = 0; i < 6000; i++) atan2.push([(r() * 2 - 1) * 1024, (r() * 2 - 1) * 1024]);
  atan2.push([0, 0], [-0, 0], [0, -0], [-0, -0], [1, 0], [-1, 0], [0, 1], [0, -1], [1e-300, 1], [1, 1e-300]);
  const unit = [];
  for (let i = 0; i < 3000; i++) unit.push(r() * 2 - 1);
  unit.push(-1, 1, 0, -0, 0.5, -0.5, 1 - pow2(-53), -1 + pow2(-53));
  const atan = [];
  for (let i = 0; i < 2000; i++) atan.push((r() * 2 - 1) * 100);
  const pow = [];
  for (let i = 0; i < 2000; i++) pow.push([sgn() * r() * 2, Math.floor(r() * 7)]);
  return { hypot, angle, atan2, unit, atan, pow };
}

const KERNELS = Object.freeze({
  det: { hypot: detHypot, sin: detSin, cos: detCos, atan: detAtan, atan2: detAtan2, acos: detAcos, asin: detAsin, pow: detPowInt },
  native: { hypot: Math.hypot, sin: Math.sin, cos: Math.cos, atan: Math.atan, atan2: Math.atan2, acos: Math.acos, asin: Math.asin, pow: Math.pow },
});
export const MATH_FUNCTIONS = Object.freeze(["hypot", "sin", "cos", "atan", "atan2", "acos", "asin", "pow"]);

/** Run one kernel ("det" | "native") over every input; returns per-function hashes, an overall hash and the evaluation count. */
export function runMathKernel(kernel, inputs = mathInputs()) {
  const K = KERNELS[kernel];
  if (!K) throw new Error(`unknown kernel ${kernel}`);
  const all = hasher(), per = {};
  const run = (name, list, call) => { const h = hasher(); for (const v of list) { const y = call(v); h.feed(y); all.feed(y); } per[name] = h.done(); };
  run("hypot", inputs.hypot, ([x, y]) => K.hypot(x, y));
  run("sin", inputs.angle, (x) => K.sin(x));
  run("cos", inputs.angle, (x) => K.cos(x));
  run("atan", inputs.atan, (x) => K.atan(x));
  run("atan2", inputs.atan2, ([y, x]) => K.atan2(y, x));
  run("acos", inputs.unit, (x) => K.acos(x));
  run("asin", inputs.unit, (x) => K.asin(x));
  run("pow", inputs.pow, ([x, n]) => K.pow(x, n));
  const t = all.done();
  return { kernel, version: DEVICE_MATH_VERSION, overall: t.hash, evals: t.n, functions: Object.fromEntries(MATH_FUNCTIONS.map((f) => [f, per[f].hash])), counts: Object.fromEntries(MATH_FUNCTIONS.map((f) => [f, per[f].n])) };
}
