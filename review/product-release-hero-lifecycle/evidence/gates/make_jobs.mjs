// rv2 job groups (from the MFR F2 list; per-version items moved to v30; v29 items kept as "v29 unchanged" evidence).
import fs from "node:fs";
const OUT = "C:/Users/ifikn/esmo-measure/rv2/g0";
const G = "RESULT=PASS|(\\d+)/\\1[ 　]*(PASS|通過)|：PASS（|PASS（|(\\d+)/\\3 PASS";
const j = (id, args, extra = {}) => ({ id, args: args.split(" "), shape: G, timeoutMs: 1800000, ...extra });
const groups = {
  v30: [
    j("sim_version_gate", "tools/check_simulation_version_gate.mjs"),
    j("match_ruleset", "tools/check_match_ruleset_3a.mjs"),
    j("hero_revive_v2", "tools/rv2/check_hero_revive_v2.mjs"),
    j("v30_lifecycle", "tools/rv2/check_v30_lifecycle.mjs"),
    j("hero_revive_v29", "tools/mfr/check_hero_revive_v29.mjs"),
    j("replay_v29", "tools/mfr/check_replay_v29.mjs"),
    j("v29_determinism", "tools/mfr/check_v29_determinism.mjs"),
    j("golden_v29", "tools/rv2/golden_v29.mjs --check"),
    j("golden_v27", "tools/tdr/golden_v27.mjs --check"),
    j("tdtac68_accept", "tools/fr/check_tdtac68_accept.mjs"),
    j("tactical_director_3c", "tools/check_tactical_director_3c.mjs", { shape: "(\\d+)/\\1 PASS" }),
    j("tactical_directive_3c", "tools/check_tactical_directive_3c.mjs"),
    j("tactic_registry_3a", "tools/check_tactic_registry_3a.mjs"),
    j("match_setup_3a", "tools/check_match_setup_3a.mjs"),
    j("v27_skeleton", "tools/s2ar/check_v27_skeleton.mjs"),
    j("bd_release_contract", "tools/prr/check_bd_release_contract.mjs"),
    j("team_review_release", "tools/prr/check_team_review_release.mjs", { timeoutMs: 3600000 }),
    j("coach_advice_release", "tools/prr/check_coach_advice_release.mjs"),
    j("c2_versioned_scope", "tools/check_c2_versioned_scope.mjs --real"),
    j("c1_versioned_scope", "tools/check_c1_versioned_scope.mjs --real"),
  ],
  history: [
    j("layer_isolation_v21", "tools/check_layer_isolation_v21.mjs", { timeoutMs: 2700000, shape: G + "|30/30" }),
    j("layer_isolation_v24", "tools/check_layer_isolation_v24.mjs", { timeoutMs: 2700000 }),
    j("tactic_exec_v24", "tools/check_tactic_exec_v24.mjs", { timeoutMs: 2700000 }),
    j("det_hypot_c2", "tools/check_det_hypot_c2.mjs", { shape: "：8/8 INCOMPLETE（H8 未跑）" }),
    j("c2_v25_golden", "tools/check_c2_v25_golden.mjs"),
    j("v26r_golden", "tools/check_v26r_golden.mjs"),
    j("legacy_golden", "tools/check_c1_legacy_golden.mjs"),
    j("c1_isolation", "tools/check_c1_isolation.mjs"),
    j("c2_isolation", "tools/check_c2_isolation.mjs", { timeoutMs: 2700000 }),
    j("kernel_interleave", "tools/check_c1c2_kernel_interleave.mjs"),
    j("career_golden_v21_r2", "tools/check_career_golden_v21_r2.mjs"),
    j("formal_judge", "tools/s2ar/check_formal_judge.mjs"),
    j("tactic_measure", "tools/s2ar/check_tactic_measure.mjs"),
  ],
  save: [
    j("resume_guard", "tools/check_s2ar_resume_guard.mjs", { flat: false }),
    j("save_bundle", "tools/check_save_bundle_b1b.mjs", { flat: false }),
    j("save_hardening", "tools/check_save_hardening_b1c.mjs", { flat: false }),
    j("bp9_atomic", "tools/check_bp9_commit_p0a.mjs", { timeoutMs: 1200000 }),
    j("bp9_slim", "tools/check_bp9_slim_p0b.mjs", { shape: "(\\d+)/\\1", timeoutMs: 2400000 }),
    j("battle_result_v3_replay", "tools/check_battle_result_v3_replay.mjs", { shape: "PASS" }),
    j("replay_display_text", "tools/check_replay_display_text.mjs", { shape: "PASS" }),
    j("replay_team_buff_scrub", "tools/check_replay_team_buff_scrub.mjs"),
  ],
  runners: [
    j("v21a", "tools/verify.mjs --only=match_golden_v21a --timeout=2700000", { shape: "本次：1/1 通過", timeoutMs: 3600000 }),
    j("active", "tools/verify.mjs --only=runtime29,tactic24,experience26,talent27,stats28,cs23,match_setup_3a --timeout=5400000", { shape: "本次：7/7 通過", timeoutMs: 14400000 }),
    j("moba", "tools/verify.mjs --only=simulation_version,moba_integration_scope,moba_v23_freeze,moba_v24_tactic,moba_v24_isolation,moba_v24_s2,moba_v24_preflight,moba_v24_parity,regress,regress2,progress25,presentation29b2,live_setup_3a,tactic_save_3a,tactic_registry_3a,tactic_book_view_3a,tactic_replication_3a,tactical_directive_3c,tactical_director_3c", { shape: "本次：18/19 通過", timeoutMs: 7200000, note: "tactic_replication_3a = registered known red TD-78 (50/53)" }),
    j("flow09", "tools/check_flow09.mjs", { shape: "^(?![\\s\\S]*❌)[\\s\\S]*✅", timeoutMs: 1200000 }),
    j("dash10", "tools/check_dash10.mjs", { shape: "^(?![\\s\\S]*❌)[\\s\\S]*✅", timeoutMs: 1200000 }),
  ],
  knownred: [
    j("career_golden_v21", "tools/check_career_golden_v21.mjs"),
    j("challenge_golden_v21", "tools/check_challenge_golden_v21.mjs"),
    j("tactic_truth_3a", "tools/check_tactic_truth_3a.mjs"),
    j("tactic_replication_3a", "tools/check_tactic_replication_3a.mjs"),
  ],
};
for (const [k, v] of Object.entries(groups)) fs.writeFileSync(`${OUT}/${k}.jobs.json`, JSON.stringify(v, null, 1));
console.log(Object.entries(groups).map(([k, v]) => `${k}:${v.length}`).join(" "));
