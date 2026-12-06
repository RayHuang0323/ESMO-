# rv2 judge (rv2-judge.v1)

rows 6000; commit 0 rows / 0 seeds; crb 0 rows / 0 seeds; revive 6000 rows / 375 seeds; rcareer 0 rows / 0 seeds

| gate | arms | n | point | 95% CI | verdict | required n | note |
|---|---|---|---|---|---|---|---|
| K1-D | D | 375 | 0.000 | — | PASS | — | revive casts with the layer off |
| K2 | B | 375 | 0.000 | — | PASS | — | alive target / same tick twice / out of range / out of window / no death time |
| K1-shengguang | B | 375 | 1.347 | [1.287, 1.407] | PASS | 3 | casts per match (4 cells of this hero) |
| K4-shengguang | B→D | 375 | -0.003 | [-0.048, 0.044] | REPORT（事前降為只報告） | 420 | revive effect on the hero's team win rate: blue side − red side |
| K5-shengguang-blue | B→D | 375 | 0.011 | [-0.023, 0.045] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shengguang-red | B→D | 375 | 0.013 | [-0.020, 0.045] | REPORT | — | team win rate B − D on this side (report only) |
| K1-shiguang | B | 375 | 1.048 | [0.986, 1.111] | PASS | 5 | casts per match (4 cells of this hero) |
| K4-shiguang | B→D | 375 | -0.027 | [-0.069, 0.016] | NI | 361 | revive effect on the hero's team win rate: blue side − red side |
| K5-shiguang-blue | B→D | 375 | 0.011 | [-0.020, 0.040] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shiguang-red | B→D | 375 | 0.037 | [0.008, 0.065] | REPORT | — | team win rate B − D on this side (report only) |
| V1 | B | 3592 | 0.000 | — | PASS | — | revives that leave a negative status on the target (read at the cast) |
| V2 | B | 3592 | 0.000 | — | PASS | — | revives that reset a running cooldown |
| V3 | B | 3592 | 0.214 | — | REPORT | — | share of revives whose target carried a previous-life negative status at tick start |

## K3 design input (report)

```json
{
 "shengguang": {
  "casts": 2020,
  "cdReset": 0.973,
  "cdResetR": 0.755,
  "rWithin10": 0.084,
  "negStatus": 0,
  "diedWithin10": 0.191,
  "revivedAgainWithin30": 0,
  "meanDeathAge": 1.29,
  "meanHpAfter": 0.3,
  "negKinds": []
 },
 "shiguang": {
  "casts": 1572,
  "cdReset": 0.975,
  "cdResetR": 0.722,
  "rWithin10": 0.06,
  "negStatus": 0,
  "diedWithin10": 0.162,
  "revivedAgainWithin30": 0.001,
  "meanDeathAge": 0.51,
  "meanHpAfter": 0.35,
  "negKinds": []
 }
}
```

## rcareer (report)

```json
{}
```

## v2 design input (report)

```json
{
 "shengguang": {
  "casts": 2020,
  "cdKept": 0.973,
  "rKeptOnCd": 0.755,
  "negBefore": 0.195,
  "negAfter": 0,
  "diedWithin10": 0.191,
  "revivedAgainWithin30": 0,
  "rWithin10": 0.084
 },
 "shiguang": {
  "casts": 1572,
  "cdKept": 0.975,
  "rKeptOnCd": 0.722,
  "negBefore": 0.24,
  "negAfter": 0,
  "diedWithin10": 0.162,
  "revivedAgainWithin30": 0.001,
  "rWithin10": 0.06
 }
}
```
