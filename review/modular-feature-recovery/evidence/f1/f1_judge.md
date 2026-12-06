# MFR judge (mfr-judge.v1)

rows 10552; commit 3528 rows / 588 seeds; crb 5024 rows / 1256 seeds; revive 1600 rows / 100 seeds; rcareer 400 rows / 50 seeds

| gate | arms | n | point | 95% CI | verdict | required n | note |
|---|---|---|---|---|---|---|---|
| P1 | A→C | 588 | 0.385 | [0.376, 0.394] | IMPROVED | 2 | C/A lane↔push bounces per hero-minute |
| G3 | A→C | 588 | 0.016 | [-0.057, 0.087] | NI | 92 | tower deaths per match (C − A) |
| G4 | A→C | 588 | 0.000 | [0.000, 0.000] | NI | — | completion (C − A) |
| G5 | A→C | 588 | 1.005 | [0.995, 1.015] | NI | 19 | duration C/A |
| G6 | A→C | 588 | 0.024 | [-0.005, 0.054] | NI | 481 | career blue (player) win rate (C − A) |
| G10 | C | 588 | 0.000 | — | PASS | — | true overwrites (applied while the ledger winner is LOCKABLE) |
| G10_ledger | C | 588 | 0.000 | — | PASS | — | observer vs engine ledger `overridden` disagreements |
| G10_report | C | 588 | 0.000 | [0.000, 0.000] | REPORT | — | commits CREATED while an invasion was active (recorded only; report) |
| G10_old | C | 588 | 0.000 | [0.000, 0.000] | REPORT | — | TDR F1 definition (over-broad), for comparison |
| G7 | A→C | 1256 | -0.012 | [-0.037, 0.016] | NI | 1504 | change of |blue − 50%| (balanceTool std vs std, both layouts) |
| G7_blue | A→C | 1256 | -0.012 | [-0.039, 0.016] | REPORT | — | blue win rate change (report) |
| K1-D | D | 100 | 0.000 | — | PASS | — | revive casts with the layer off |
| K2 | B | 100 | 0.000 | — | PASS | — | alive target / same tick twice / out of range / out of window / no death time |
| K1-shengguang | B | 100 | 1.300 | [1.183, 1.420] | PASS | 3 | casts per match (4 cells of this hero) |
| K4-shengguang | B→D | 100 | -0.020 | [-0.120, 0.075] | REPORT（事前降為只報告） | 503 | revive effect on the hero's team win rate: blue side − red side |
| K5-shengguang-blue | B→D | 100 | 0.020 | [-0.045, 0.090] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shengguang-red | B→D | 100 | 0.040 | [-0.025, 0.105] | REPORT | — | team win rate B − D on this side (report only) |
| K1-shiguang | B | 100 | 1.040 | [0.930, 1.150] | PASS | 4 | casts per match (4 cells of this hero) |
| K4-shiguang | B→D | 100 | 0.015 | [-0.060, 0.090] | REPORT（事前降為只報告） | 298 | revive effect on the hero's team win rate: blue side − red side |
| K5-shiguang-blue | B→D | 100 | 0.010 | [-0.050, 0.070] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shiguang-red | B→D | 100 | -0.005 | [-0.060, 0.050] | REPORT | — | team win rate B − D on this side (report only) |

## K3 design input (report)

```json
{
 "shengguang": {
  "casts": 520,
  "cdReset": 0.975,
  "cdResetR": 0.758,
  "rWithin10": 0.358,
  "negStatus": 0.287,
  "diedWithin10": 0.213,
  "revivedAgainWithin30": 0,
  "meanDeathAge": 1.27,
  "meanHpAfter": 0.3,
  "negKinds": [
   [
    "Root",
    74
   ],
   [
    "Slow",
    43
   ],
   [
    "Control",
    31
   ],
   [
    "Silence",
    6
   ],
   [
    "Mark",
    41
   ],
   [
    "Taunt",
    3
   ]
  ]
 },
 "shiguang": {
  "casts": 416,
  "cdReset": 0.971,
  "cdResetR": 0.692,
  "rWithin10": 0.293,
  "negStatus": 0.325,
  "diedWithin10": 0.19,
  "revivedAgainWithin30": 0.014,
  "meanDeathAge": 0.56,
  "meanHpAfter": 0.35,
  "negKinds": [
   [
    "Control",
    40
   ],
   [
    "Mark",
    41
   ],
   [
    "Root",
    47
   ],
   [
    "Slow",
    53
   ],
   [
    "Silence",
    5
   ],
   [
    "Taunt",
    3
   ]
  ]
 }
}
```

## rcareer (report)

```json
{
 "shengguang:blue:B": {
  "n": 50,
  "castsPerMatch": 1.28,
  "heroTeamWin": 0.4
 },
 "shengguang:blue:D": {
  "n": 50,
  "castsPerMatch": 0,
  "heroTeamWin": 0.42
 },
 "shengguang:red:B": {
  "n": 50,
  "castsPerMatch": 1.36,
  "heroTeamWin": 0.56
 },
 "shengguang:red:D": {
  "n": 50,
  "castsPerMatch": 0,
  "heroTeamWin": 0.66
 },
 "shiguang:blue:B": {
  "n": 50,
  "castsPerMatch": 1.2,
  "heroTeamWin": 0.32
 },
 "shiguang:blue:D": {
  "n": 50,
  "castsPerMatch": 0,
  "heroTeamWin": 0.34
 },
 "shiguang:red:B": {
  "n": 50,
  "castsPerMatch": 1.04,
  "heroTeamWin": 0.42
 },
 "shiguang:red:D": {
  "n": 50,
  "castsPerMatch": 0,
  "heroTeamWin": 0.28
 }
}
```