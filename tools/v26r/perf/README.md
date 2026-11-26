# v26 Readiness browser perf tools

Compares the current production build (all MOBA flags off, live ruleset `career.v20`) with the v26 preview build
(live ruleset `career.v26`) in a real headed Chrome, under desktop and low-end conditions (CPU throttling, mobile viewport,
optional V8 heap cap). Method and metric names come from the registered P2v2 tool
(`review/c1c2-release-closure-20261125/P2v2_事前登記.md`).

| File | Role |
|---|---|
| `perf_browser_v26r.mjs` | One run: fresh Chrome + fresh profile via `tools/browser/harness.mjs` `runGate({externalUrl})` |
| `perf_all_v26r.mjs` | Runs a plan's run list one Chrome at a time, writes `summary.json` |
| `plan_example.json` | Plan schema example (placeholder seeds/thresholds, not a registered plan) |

## Build and serve (run from the worktree root; outDirs outside the repo)

BASE (reproduces the production bundle; empty Supabase vars as in CI):

```
VITE_SUPABASE_URL="" VITE_SUPABASE_ANON_KEY="" VITE_SUPABASE_REDIRECT_URL="" \
  node node_modules/vite/bin/vite.js build --outDir <outside>/dist-base
node node_modules/vite/bin/vite.js preview --outDir <outside>/dist-base --port 5651 --strictPort --host 127.0.0.1
# http://127.0.0.1:5651/ESMO-/
```

CAND (v26 preview: five MOBA flags on, `window.__esmoC1` hook; fixed 127.0.0.1:5648 by its config):

```
node node_modules/vite/bin/vite.js build --config tools/c2/vite.c2-preview.config.mjs --outDir <outside>/dist-c2
node node_modules/vite/bin/vite.js preview --config tools/c2/vite.c2-preview.config.mjs --outDir <outside>/dist-c2
# http://127.0.0.1:5648/ESMO-/
```

## One run

```
node tools/v26r/perf/perf_browser_v26r.mjs --label=CAND --url=http://127.0.0.1:5648/ESMO-/ --out=<new.json> \
  --seed=41001 --expect-ruleset=career.v26 --save=<save.json> --cdp-port=9493 \
  [--cpu=4] [--viewport=desktop|mobile] [--heap-mb=512] [--quality=auto|low|medium|high] [--quick]
```

- Order inside a run: setup load (save written to `localStorage`) → emulation + `Emulation.setCPUThrottlingRate` →
  HTTP cache cleared → measured navigation (time to first visible `home-mode-moba`) → MOBA flow → watch 1x/2x/4x →
  quick finish → Replay cycles. Throttling therefore covers time-to-home, loading and the whole match flow.
- `--heap-mb` adds `--js-flags=--max-old-space-size=N` to Chrome's argv (the script wraps `child_process.spawn` because
  the harness builds the argv itself); the effective cap is checked in-page (`performance.memory.jsHeapSizeLimit`).
- `--quick` (5 s per speed, one 5 s Replay cycle) is for smoke tests only; it is recorded in the output.
- A run is INVALID (exit 3) when the ruleset seen in the persisted session (`activeMatch.config.ruleset.rulesetId`) is not
  `--expect-ruleset`, the preview hook disagrees with it, BASE carries the preview hook/banner, seeded `Math.random` is not
  active, the viewport/touch/heap emulation did not take effect, AC power is offline, or the renderer crashed / lost its
  WebGL context.

## Plan

```
node tools/v26r/perf/perf_all_v26r.mjs --plan=<plan.json> --dir=<outside repo> [--resume] [--stop-after=n]
```

Runs are executed in plan order; `--resume` skips runs whose `<dir>/<id>.json` exists. The plan stops (no retry) on crash /
OOM / context loss, harness failure or an INVALID run. `summary.json` holds medians per (label, condition), CAND/BASE ratios
and every plan threshold as PASS / FAIL / INFO; warm-up runs are excluded from medians.

Constraints: one Chrome at a time; the harness only terminates processes it spawned. Keep outputs outside the repo.
