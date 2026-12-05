# MFR judge (mfr-judge.v1)

rows 1080; commit 360 rows / 60 seeds; crb 400 rows / 100 seeds; revive 320 rows / 20 seeds; rcareer 0 rows / 0 seeds

| gate | arms | n | point | 95% CI | verdict | required n | note |
|---|---|---|---|---|---|---|---|
| P1 | A→C | 60 | 0.369 | [0.339, 0.399] | IMPROVED | 3 | C/A lane↔push bounces per hero-minute |
| G3 | A→C | 60 | -0.050 | [-0.256, 0.150] | NI | 75 | tower deaths per match (C − A) |
| G4 | A→C | 60 | 0.000 | [0.000, 0.000] | NI | — | completion (C − A) |
| G5 | A→C | 60 | 1.003 | [0.967, 1.039] | NI | 27 | duration C/A |
| G6 | A→C | 60 | 0.028 | [-0.056, 0.111] | INCONCLUSIVE | 392 | career blue (player) win rate (C − A) |
| G10 | C | 60 | 0.000 | — | PASS | — | true overwrites (applied while the ledger winner is LOCKABLE) |
| G10_ledger | C | 60 | 0.000 | — | PASS | — | observer vs engine ledger `overridden` disagreements |
| G10_report | C | 60 | 0.000 | [0.000, 0.000] | REPORT | — | commits CREATED while an invasion was active (recorded only; report) |
| G10_old | C | 60 | 0.000 | [0.000, 0.000] | REPORT | — | TDR F1 definition (over-broad), for comparison |
| G7 | A→C | 100 | -0.015 | [-0.080, 0.060] | INCONCLUSIVE | 837 | change of |blue − 50%| (balanceTool std vs std, both layouts) |
| G7_blue | A→C | 100 | -0.015 | [-0.120, 0.085] | REPORT | — | blue win rate change (report) |
| K1-D | D | 20 | 0.000 | — | PASS | — | revive casts with the layer off |
| K2 | B | 20 | 0.000 | — | PASS | — | alive target / same tick twice / out of range / out of window / no death time |
| K1-shengguang | B | 20 | 1.125 | [0.887, 1.375] | PASS | 4 | casts per match (4 cells of this hero) |
| K4-shengguang | B→D | 20 | -0.075 | [-0.250, 0.100] | INCONCLUSIVE | 324 | revive effect on the hero's team win rate: blue side − red side |
| K5-shengguang-blue | B→D | 20 | -0.100 | [-0.225, 0.000] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shengguang-red | B→D | 20 | -0.025 | [-0.175, 0.125] | REPORT | — | team win rate B − D on this side (report only) |
| K1-shiguang | B | 20 | 0.975 | [0.775, 1.188] | PASS | 4 | casts per match (4 cells of this hero) |
| K4-shiguang | B→D | 20 | -0.025 | [-0.175, 0.125] | INCONCLUSIVE | 238 | revive effect on the hero's team win rate: blue side − red side |
| K5-shiguang-blue | B→D | 20 | 0.000 | [-0.150, 0.150] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shiguang-red | B→D | 20 | 0.025 | [-0.050, 0.100] | REPORT | — | team win rate B − D on this side (report only) |

## K3 design input (report)

```json
{
 "shengguang": {
  "casts": 90,
  "cdReset": 0.989,
  "cdResetR": 0.733,
  "rWithin10": 0.411,
  "negStatus": 0.222,
  "diedWithin10": 0.189,
  "revivedAgainWithin30": 0,
  "meanDeathAge": 1.48,
  "meanHpAfter": 0.3,
  "negKinds": [
   [
    "Root",
    11
   ],
   [
    "Control",
    3
   ],
   [
    "Slow",
    4
   ],
   [
    "Mark",
    5
   ]
  ]
 },
 "shiguang": {
  "casts": 78,
  "cdReset": 0.962,
  "cdResetR": 0.628,
  "rWithin10": 0.231,
  "negStatus": 0.308,
  "diedWithin10": 0.256,
  "revivedAgainWithin30": 0,
  "meanDeathAge": 0.66,
  "meanHpAfter": 0.35,
  "negKinds": [
   [
    "Root",
    10
   ],
   [
    "Mark",
    6
   ],
   [
    "Slow",
    9
   ],
   [
    "Control",
    8
   ],
   [
    "Silence",
    1
   ]
  ]
 }
}
```

## rcareer (report)

```json
{}
```