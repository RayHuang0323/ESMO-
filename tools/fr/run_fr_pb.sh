#!/usr/bin/env bash
# MOBA Foundation Recovery F″ — FORMAL Node layered budget PB-1..PB-4 (review/foundation-recovery/01_F″事前登記.md §3; contract 02 §6.3).
# career.v26 vs career.v27 (v27 = skeleton + perf, no tactic candidate). Formal seeds 293001..293059 odd (30), warm-up 292999, 3 rounds
# rotated. Strictly sequential, one process at a time, on a quiet machine. Refuses an existing output folder.
# usage: bash tools/fr/run_fr_pb.sh <worktree> <new output dir outside the repo>
WT="$1"; OUT="$2"
[ -n "$WT" ] && [ -n "$OUT" ] || { echo "usage: run_fr_pb.sh <worktree> <out>"; exit 64; }
[ -e "$OUT" ] && { echo "refusing: $OUT exists (new folder per batch)"; exit 3; }
mkdir -p "$OUT"; S="$OUT/summary.txt"
SEEDS=$(seq -s, 293001 2 293059)
WARM=292999
log(){ echo "[$(date -u +%H:%M:%S)] $*" >> "$S"; }
log "head=$(git -C "$WT" rev-parse HEAD) dirty=$(git -C "$WT" status --porcelain | wc -l) srcDirty=$(git -C "$WT" status --porcelain -- src | wc -l) seeds=$SEEDS warm=$WARM"
for RS in career.v26 career.v27; do
  log "start profile $RS"
  node "$WT/tools/s2ar/node/profile_layers.mjs" "$WT" $RS "$OUT/profile_$RS.json" --seeds=$SEEDS --warm=$WARM --targets=findPathCanonical,findPathV27,_towerMinionsInRange,_towerMinionsInRangeTickV27,_safeWaypointV23,_safeWaypointV27,_navMove > "$OUT/profile_$RS.log" 2>&1
  log "done profile $RS exit=$?"
done
log "start tick_cost"
node "$WT/tools/s2ar/node/tick_cost.mjs" "$WT" "$OUT/tick_cost.json" --seeds=$SEEDS --warm=$WARM --rulesets=career.v26,career.v27 --rounds=3 > "$OUT/tick_cost.log" 2>&1
log "done tick_cost exit=$?"
log "start cold_prepare (PB-1 report only; fresh child process per seed)"
node "$WT/tools/s2ar/node/cold_prepare.mjs" "$WT" "$OUT/cold_prepare.json" --seeds=$(seq -s, 293001 2 293019) --rulesets=career.v20,career.v26,career.v27 > "$OUT/cold_prepare.log" 2>&1
log "done cold_prepare exit=$?"
log "start judge"
node "$WT/tools/fr/fr_pb_judge.mjs" "$OUT" > "$OUT/judge.log" 2>&1
log "done judge exit=$? | $(tail -1 "$OUT/judge.log")"
log "all-done"
