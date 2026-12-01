// ============================================================================
//  tools/lib/s2arCandidateRegistry.mjs — Sprint 2A Recovery research-candidate registry (contract 02 §5; design 05 §4, §7.6).
//
//  A candidate's identity = { id, tacticExec variant, fingerprint }.
//   · fingerprint = the moba-sim.v27 simulation-semantics fingerprint (same esbuild normalisation as SIMULATION_SEMANTICS_FINGERPRINTS)
//     of the tree the candidate runs on. Both candidates live in the same semantic files and differ only by variant, so the pair
//     (variant, fingerprint) identifies a candidate; the fingerprint pins the code, the variant picks the behaviour.
//   · "PENDING" until the candidate is frozen (after the §5 θ selection writes θ into tacticExecV27.js and the fingerprint is re-registered).
//     A PENDING candidate never matches a row (formal_judge / tactic_measure treat it as unregistered).
//  status: PENDING ⇒ FORMAL (reached F′) or ELIMINATED (§5 elimination after round 2); formal_judge reads the formal list from here.
//  Registering = filling a PENDING entry once. A registered entry is never edited; a new value needs a new entry (new id) and a note in
//  review/sprint2a-recovery/03_執行紀錄.md.
// ============================================================================
export const S2AR_CANDIDATE_SRC = Object.freeze(["src/battle/moba/tactics/tacticExecV27.js", "src/LogicEngine.js"]);

export const S2AR_CANDIDATES = Object.freeze({
  //  2026-12-01 §5 ELIMINATED (dev seeds 283681..283999; review/sprint2a-recovery/03_執行紀錄.md): S6 own-camp NI WORSE and X1 STOP_SIGNAL on career and tool.
  C1: Object.freeze({ id: "C1", variant: "adaptive.v2.0-c1", status: "ELIMINATED", fingerprint: "8563c4e1114337e3", commit: "3fdfd931", theta: 0.3,
    design: "review/sprint2a-recovery/05_候選設計.md §2, §7" }),
  //  2026-12-01 §5 ELIMINATED (dev seeds 283681..283999; review/sprint2a-recovery/03_執行紀錄.md): S6 own-camp NI WORSE and X1 STOP_SIGNAL on career and tool.
  C2: Object.freeze({ id: "C2", variant: "adaptive.v2.0-c2", status: "ELIMINATED", fingerprint: "8563c4e1114337e3", commit: "3fdfd931", theta: 0.3,
    design: "review/sprint2a-recovery/05_候選設計.md §3, §7" }),
});

/** The candidate whose variant this is, or null (v1.x variants and off are not candidates). */
export function candidateOfVariant(variant) {
  return Object.values(S2AR_CANDIDATES).find((c) => c.variant === variant) ?? null;
}
/** Row identity fields for a measured match (arm = cand on a v2.0 variant ⇒ candidate; anything else ⇒ nulls). */
export function candidateIdentity(variantRequested, provenance) {
  const c = variantRequested ? candidateOfVariant(variantRequested) : null;
  return { candidateId: c?.id ?? null, candidateFingerprint: c ? provenance?.fpComputed ?? null : null,
    candidateRegistered: c ? c.fingerprint !== "PENDING" && c.fingerprint === provenance?.fpComputed : null };
}
