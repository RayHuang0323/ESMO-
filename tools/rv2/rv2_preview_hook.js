// ============================================================================
//  tools/rv2/rv2_preview_hook.js — TD-85 (Hero Revive v2 Final Release, 2026-12-06). Loaded ONLY by tools/rv2/vite.v30-preview.config.mjs;
//  the production build and deploy.yml never read it.
//
//  Re-exports the FR / C2 / C1 measurement API unchanged (window.__esmoC1, __esmoC2, __esmoFrPrewarm) and adds window.__esmoRv2:
//   · live                   — the career match the UI is playing: { rulesetId, simVersion, probe } where probe is
//                              tools/rv2/rv2_revive_probe.js attached to the engine the UI drives (with the observer-HUD DOM sampler)
//   · runLiveObserved(setupJson, capSec) — assemble a career (live) MatchSetup with the production deps, run it headless with the probe,
//                              return { over, winner, endT, rulesetId, simVersion, reviveV30, casters, events, errors }
//  forceMatch(prepared) still only records the prepared match and returns it unchanged; the probe only observes.
// ============================================================================
import { forceMatch as frForceMatch } from "../fr/fr_preview_hook.js";
import { assembleMatch } from "../../src/battle/moba/matchAssembler.js";
import { sharedMatchAssemblerDeps } from "../../src/battle/moba/matchAssemblerDeps.js";
import { MOBA_SIMULATION_VERSION } from "../../src/platform/contracts/simulationVersion.js";
import { attachReviveProbe, RV2_PROBE_VERSION } from "./rv2_revive_probe.js";

const api = {
  probeVersion: RV2_PROBE_VERSION,
  simVersion: MOBA_SIMULATION_VERSION,
  live: null,
  runLiveObserved(setupJson, capSec = 3000) {
    const setup = JSON.parse(setupJson);
    const r = assembleMatch(setup, sharedMatchAssemblerDeps());
    if (!r.ok) throw new Error(`runLiveObserved: assembleMatch failed: ${r.errors.map((x) => `${x.code}@${x.field}`).join(",")}`);
    const e = r.engine, pr = attachReviveProbe(e, { roster: setup.roster });
    while (!e.over && e.t < capSec) e.tick(0.5);
    pr.stop();
    return { over: !!e.over, winner: e.winner ?? null, endT: e.t, rulesetId: setup.ruleset?.rulesetId ?? null, simVersion: setup.ruleset?.simVersion ?? null, ...pr.out };
  },
};
if (typeof window !== "undefined") window.__esmoRv2 = api;

export function forceMatch(prepared) {
  const out = frForceMatch(prepared);
  if (prepared?.ok && prepared.engine) {
    try {
      api.live?.probe?.stop?.();
      api.live = { rulesetId: prepared.setup?.ruleset?.rulesetId ?? null, simVersion: prepared.setup?.ruleset?.simVersion ?? null,
        probe: attachReviveProbe(prepared.engine, { dom: true, roster: prepared.setup?.roster ?? null }) };
    } catch { /* observation must never affect the match */ }
  }
  return out;
}
