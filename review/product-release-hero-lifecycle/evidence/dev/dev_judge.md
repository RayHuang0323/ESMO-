# rv2 judge (rv2-judge.v1)

rows 640; commit 0 rows / 0 seeds; crb 0 rows / 0 seeds; revive 640 rows / 40 seeds; rcareer 0 rows / 0 seeds

| gate | arms | n | point | 95% CI | verdict | required n | note |
|---|---|---|---|---|---|---|---|
| K1-D | D | 40 | 0.000 | — | PASS | — | revive casts with the layer off |
| K2 | B | 40 | 0.000 | — | PASS | — | alive target / same tick twice / out of range / out of window / no death time |
| K1-shengguang | B | 40 | 1.431 | [1.219, 1.644] | PASS | 3 | casts per match (4 cells of this hero) |
| K4-shengguang | B→D | 40 | -0.063 | [-0.200, 0.087] | INCONCLUSIVE | 437 | revive effect on the hero's team win rate: blue side − red side |
| K5-shengguang-blue | B→D | 40 | 0.013 | [-0.100, 0.125] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shengguang-red | B→D | 40 | 0.075 | [-0.038, 0.188] | REPORT | — | team win rate B − D on this side (report only) |
| K1-shiguang | B | 40 | 1.113 | [0.938, 1.294] | PASS | 4 | casts per match (4 cells of this hero) |
| K4-shiguang | B→D | 40 | 0.063 | [-0.063, 0.188] | INCONCLUSIVE | 331 | revive effect on the hero's team win rate: blue side − red side |
| K5-shiguang-blue | B→D | 40 | 0.000 | [-0.113, 0.112] | REPORT | — | team win rate B − D on this side (report only) |
| K5-shiguang-red | B→D | 40 | -0.063 | [-0.162, 0.025] | REPORT | — | team win rate B − D on this side (report only) |
| V1 | B | 407 | 0.000 | — | PASS | — | revives that leave a negative status on the target (read at the cast) |
| V2 | B | 407 | 0.000 | — | PASS | — | revives that reset a running cooldown |
| V3 | B | 407 | 0.256 | — | REPORT | — | share of revives whose target carried a previous-life negative status at tick start |

## K3 design input (report)

```json
{
 "shengguang": {
  "casts": 229,
  "cdReset": 0.965,
  "cdResetR": 0.747,
  "rWithin10": 0.092,
  "negStatus": 0,
  "diedWithin10": 0.236,
  "revivedAgainWithin30": 0,
  "meanDeathAge": 1.22,
  "meanHpAfter": 0.3,
  "negKinds": []
 },
 "shiguang": {
  "casts": 178,
  "cdReset": 0.983,
  "cdResetR": 0.697,
  "rWithin10": 0.084,
  "negStatus": 0,
  "diedWithin10": 0.135,
  "revivedAgainWithin30": 0,
  "meanDeathAge": 0.55,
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
  "casts": 229,
  "cdKept": 0.965,
  "rKeptOnCd": 0.747,
  "negBefore": 0.205,
  "negAfter": 0,
  "diedWithin10": 0.236,
  "revivedAgainWithin30": 0,
  "rWithin10": 0.092
 },
 "shiguang": {
  "casts": 178,
  "cdKept": 0.983,
  "rKeptOnCd": 0.697,
  "negBefore": 0.32,
  "negAfter": 0,
  "diedWithin10": 0.135,
  "revivedAgainWithin30": 0,
  "rWithin10": 0.084
 }
}
```
