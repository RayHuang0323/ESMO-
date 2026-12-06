#!/usr/bin/env node
// ============================================================================
//  tools/mfr/check_replay_v29.mjs — heroRevive v1 (moba-sim.v29) as seen by Replay (MFR contract §3.3 K7; ported from tools/tdr/check_replay_v28.mjs).
//   P1 Replay frame (platform/contracts/mobaReplay.js snapshotToFrame): the revived hero's dead flag is 1 before the cast and 0 after (balanceTool.v29)
//   P2 the same scenario on balanceTool.v20 (layer off): the hero stays dead — the 1→0 comes from the revive, not from natural respawn
//   P5 the frame shape is unchanged by v29 (same per-player tuple length as v20)
//   P6 a full balanceTool.v29 match and a full balanceTool.v20 match: BattleResult key set identical (v29 adds no result field)
// ============================================================================
import { reviveUnitEngine, DT } from "./mfr_measure.mjs";
import { snapshotToFrame } from "../../src/platform/contracts/mobaReplay.js";
import { snapshotToBattleResult } from "../../src/battle/battleResult.js";

const results = [];
const ck = (name, ok, info = "") => { results.push(ok); console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : "  " + String(info).slice(0, 500)}`); };
const SEED = 611021;
const P = (e, id) => e.players.find((p) => p.id === id);
const idx = (e, id) => e.players.findIndex((p) => p.id === id);
async function scenario(rs) {
  const e = await reviveUnitEngine(rs, SEED);
  for (let i = 0; i < 4; i++) e.tick(DT);
  const c = P(e, "b5");
  const slot = Object.entries(e.heroSkills.b5).find(([, r]) => r.mechanic === "revive-target")[0];
  for (const s of Object.keys(e.heroSkills.b5)) c.heroSkillReadyAt[s] = s === slot ? 0 : 1e9;
  if (c.heroSkillLevels) c.heroSkillLevels[slot] = Math.max(1, c.heroSkillLevels[slot] ?? 0);
  const v = P(e, "b1");
  c.pos.x = v.pos.x + 2; c.pos.y = v.pos.y;
  e._resolveKill(e.players.find((q) => q.side === "red" && !q.dead), v);
  const before = snapshotToFrame(e.snapshot());
  e.tick(DT);
  const after = snapshotToFrame(e.snapshot());
  return { before, after, i: idx(e, "b1") };
}
const deadOf = (frame, i) => { const row = frame.p?.[i] ?? frame.players?.[i]; return Array.isArray(row) ? row[3] : row?.dead; };
{
  const on = await scenario("balanceTool.v29"), off = await scenario("balanceTool.v20");
  ck("P1 Replay frame: revived hero dead 1 → 0 (balanceTool.v29)", deadOf(on.before, on.i) === 1 && deadOf(on.after, on.i) === 0, JSON.stringify({ before: deadOf(on.before, on.i), after: deadOf(on.after, on.i), keys: Object.keys(on.before) }));
  ck("P2 balanceTool.v20: the hero stays dead in the next frame", deadOf(off.before, off.i) === 1 && deadOf(off.after, off.i) === 1, JSON.stringify({ before: deadOf(off.before, off.i), after: deadOf(off.after, off.i) }));
  const len = (f) => { const row = f.p?.[0] ?? f.players?.[0]; return Array.isArray(row) ? row.length : Object.keys(row ?? {}).length; };
  ck("P5 frame per-player shape identical with and without heroRevive", len(on.before) === len(off.before) && len(on.before) > 0, `${len(on.before)} vs ${len(off.before)}`);
}
{
  const keys = {};
  for (const rs of ["balanceTool.v29", "balanceTool.v20"]) {
    const e = await reviveUnitEngine(rs, SEED + 2);
    let n = 0; while (!e.over && n < 6000) { e.tick(DT); n++; }
    keys[rs] = Object.keys(snapshotToBattleResult(e.snapshot(), [])).sort();
  }
  ck("P6 full match: BattleResult key set identical v29 vs v20 (v29 adds no result field)", JSON.stringify(keys["balanceTool.v29"]) === JSON.stringify(keys["balanceTool.v20"]), JSON.stringify(keys));
}
const pass = results.filter(Boolean).length;
console.log(`\ncheck_replay_v29: ${pass}/${results.length} ${pass === results.length ? "PASS" : "FAIL"}`);
process.exitCode = pass === results.length ? 0 : 1;
