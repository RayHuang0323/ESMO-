#!/usr/bin/env bash
# v26 Readiness item A: the C2 gate suite unchanged (review/tactic-book-3a/deterministic-math-c2/run_gates.sh, 24 gates) plus three extras,
# one at a time. Each gate's full output goes to $OUT/<name>.log; a summary line per gate to $OUT/summary.txt.
# Usage: bash run_gates_v26r.sh <worktree> <out dir outside the repo>
W="$1"; OUT="$2"; mkdir -p "$OUT"; cd "$W" || exit 2
export VITE_SUPABASE_URL="" VITE_SUPABASE_ANON_KEY="" VITE_SUPABASE_REDIRECT_URL=""
echo "[$(date -u +%H:%M:%S)] head=$(git rev-parse HEAD) dirty=$(git status --porcelain -- src tools | wc -l)" >> "$OUT/summary.txt"
bash "$W/review/tactic-book-3a/deterministic-math-c2/run_gates.sh" "$W" "$OUT"
run() { # name, command...
  local name="$1"; shift
  local t0=$(date +%s)
  echo "[$(date -u +%H:%M:%S)] start $name" >> "$OUT/summary.txt"
  "$@" > "$OUT/$name.log" 2>&1
  local rc=$?
  echo "[$(date -u +%H:%M:%S)] done $name exit=$rc $(( $(date +%s) - t0 ))s | $(grep -E 'PASS|FAIL|通過|built in|[0-9]+/[0-9]+' "$OUT/$name.log" | tail -1 | cut -c1-160)" >> "$OUT/summary.txt"
}
run kernel_interleave     node tools/check_c1c2_kernel_interleave.mjs
run match_golden_v21a     node tools/check_match_golden_v21a.mjs
run det_hypot_engines     node tools/check_det_hypot_c2.mjs --engines=chrome,firefox,webkit
echo "v26r-all-done" >> "$OUT/summary.txt"
