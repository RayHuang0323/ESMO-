# Sprint 2A Recovery 開發 seeds 淘汰檢查（非正式）（s2ar-formal-judge.v1）

- 判定庫：tactic-acceptance.v3.2；契約：review/sprint2a-recovery/02_事前契約.md (r3, R0)
- 狀態：**JUDGED**

## 資料完整性

| 檢查 | 結果 | 說明 |
|---|---|---|
| registry:C1 | OK | {"variant":"adaptive.v2.0-c1","fingerprint":"8563c4e1114337e3"} |
| registry:C2 | OK | {"variant":"adaptive.v2.0-c2","fingerprint":"8563c4e1114337e3"} |
| rows:career|off | OK | rows 480 / planned 480, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:career|off | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:career|off | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:career|off | OK | rows failing identity 0 (variant null; fpComputed = fpRegistered) |
| classA:career|off | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:career|base | OK | rows 480 / planned 480, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:career|base | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:career|base | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:career|base | OK | rows failing identity 0 (variant adaptive.v1.3; fpComputed = fpRegistered) |
| classA:career|base | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:career|C1 | OK | rows 480 / planned 480, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:career|C1 | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:career|C1 | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:career|C1 | OK | rows failing identity 0 (variant adaptive.v2.0-c1 + fingerprint 8563c4e1114337e3; fpComputed = fpRegistered) |
| classA:career|C1 | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:career|C2 | OK | rows 480 / planned 480, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:career|C2 | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:career|C2 | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:career|C2 | OK | rows failing identity 0 (variant adaptive.v2.0-c2 + fingerprint 8563c4e1114337e3; fpComputed = fpRegistered) |
| classA:career|C2 | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:tool|off | OK | rows 300 / planned 300, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:tool|off | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:tool|off | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:tool|off | OK | rows failing identity 0 (variant null; fpComputed = fpRegistered) |
| classA:tool|off | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:tool|base | OK | rows 300 / planned 300, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:tool|base | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:tool|base | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:tool|base | OK | rows failing identity 0 (variant adaptive.v1.3; fpComputed = fpRegistered) |
| classA:tool|base | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:tool|C1 | OK | rows 300 / planned 300, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:tool|C1 | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:tool|C1 | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:tool|C1 | OK | rows failing identity 0 (variant adaptive.v2.0-c1 + fingerprint 8563c4e1114337e3; fpComputed = fpRegistered) |
| classA:tool|C1 | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:tool|C2 | OK | rows 300 / planned 300, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:tool|C2 | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:tool|C2 | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:tool|C2 | OK | rows failing identity 0 (variant adaptive.v2.0-c2 + fingerprint 8563c4e1114337e3; fpComputed = fpRegistered) |
| classA:tool|C2 | OK | rows with an A-class side 0 (TODO_MAIN A_IN_PRODUCT_LAYERS) |
| rows:mech|base | OK | rows 160 / planned 160, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:mech|base | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:mech|base | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:mech|base | OK | rows failing identity 0 (variant adaptive.v1.3; fpComputed = fpRegistered) |
| rows:mech|C1 | OK | rows 160 / planned 160, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:mech|C1 | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:mech|C1 | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:mech|C1 | OK | rows failing identity 0 (variant adaptive.v2.0-c1 + fingerprint 8563c4e1114337e3; fpComputed = fpRegistered) |
| rows:mech|C2 | OK | rows 160 / planned 160, duplicate keys 0, missing 0, off-spec 0, seed not in plan 0 |
| schema:mech|C2 | OK | rows with schema ≠ esmo.s2ar-tactic-measure.v1: 0 |
| provenance:mech|C2 | OK | rows without gitHead 0, rows with srcDirty ≠ false 0 |
| identity:mech|C2 | OK | rows failing identity 0 (variant adaptive.v2.0-c2 + fingerprint 8563c4e1114337e3; fpComputed = fpRegistered) |
| stress-rows:base | OK | rows 300, seeds walked 75 (contiguous true), effective 75, stop rule ok, duplicates 0, out of range 0 |
| stress-provenance:base | OK | rows without provenance.gitHead 0, srcDirty ≠ false 0 (TODO_MAIN STRESS_PROVENANCE) |
| stress-identity:base | OK | rows failing variant identity 0 |
| stress-rows:C1 | OK | rows 300, seeds walked 75 (contiguous true), effective 75, stop rule ok, duplicates 0, out of range 0 |
| stress-provenance:C1 | OK | rows without provenance.gitHead 0, srcDirty ≠ false 0 (TODO_MAIN STRESS_PROVENANCE) |
| stress-identity:C1 | OK | rows failing variant identity 0 |
| stress-rows:C2 | OK | rows 300, seeds walked 75 (contiguous true), effective 75, stop rule ok, duplicates 0, out of range 0 |
| stress-provenance:C2 | OK | rows without provenance.gitHead 0, srcDirty ≠ false 0 (TODO_MAIN STRESS_PROVENANCE) |
| stress-identity:C2 | OK | rows failing variant identity 0 |
| gitHead-consistent | OK | distinct gitHead values: 3fdfd931 |

- 身分檢查：candidate id / fingerprint checked through candidateId, candidateFingerprint, row.variant and provenance.fpComputed (TODO_MAIN CANDIDATE_IDENTITY_FIELDS, J0)

- gitHead 3fdfd931e313ee1e168d44afa1c6be9e69eb445e；MMI（計畫凍結值）0.0513（公式重算 0.0513）；生涯每臂 480 場；正式候選 C1、C2
- A 類：生涯 N/A（產品中不存在）、工具 N/A（產品中不存在）；機制層只報
- 外部輸入：sideBias 未評估、perf 未評估、technical 未評估

## 候選 C1

| 結論層級 | 狀態 |
|---|---|
| ① 技術品質 | 未評估 |
| ② 絕對戰術品質 | 不成立 |
| ③ 研發資格 | 不成立 |
| ⓐ 分層預算 | 未評估 |
| ⓑ 正式效能 | 未評估 |
| ④ ELIGIBLE | 不成立 |

| 項目 | 判定 | 數值 | 區間 | 樣本數 | 門檻 | 判定庫函式 | 備註 |
|---|---|---|---|---|---|---|---|
| PM-1（藍方，同 seed 同層配對，候選 − 基準） | IMPROVED | 0.4792 | [0.3938,0.575] | 480 | 97.5% 區間下界 > 0 且點估計 ≥ MMI 0.0513 ⇒ IMPROVED；上界 < 0 ⇒ WORSE；其他 INCONCLUSIVE | `judgePm1` | 候選平均 0.6688、基準平均 0.1896；seeds 160 |
| PM-1 依 C.value 加權（只報） | REPORT_ONLY | 0.3231 | [0.261,0.3921] | 480 |  | `judgePm1.weighted_reportOnly` |  |
| DQ-1 career（只報） | REPORT_ONLY | 0.2969 | [0.2662,0.3289] | 842 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 250、未知 0 |
| DQ-1 careerBase（只報） | REPORT_ONLY | 0.1296 | [0.0707,0.1875] | 108 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 14、未知 0 |
| DQ-1 tool（只報） | REPORT_ONLY | 0.3176 | [0.2882,0.3518] | 1036 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 329、未知 0 |
| DQ-1 mech（只報） | REPORT_ONLY | 0.3587 | [0.3379,0.3797] | 1790 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 642、未知 0 |
| career 活躍度 N | PASS | {"C1":0,"C2":0} | {"C1":[0,0],"C2":[0,0]} | 480 | C1 上界 ≤ 0.3；每類 ≥ 100 邊場 | `judgeActivity（經 judgeLayerAbsolute）` |  |
| career 活躍度 T | FAIL | {"C1":1.7542,"C2":0.8896} | {"C1":[1.6521,1.8521],"C2":[0.8583,0.9188]} | 480 | C1 ∈ [0.3, 1.5] 且 C2 ≥ 1/3；每類 ≥ 100 邊場 | `judgeActivity（經 judgeLayerAbsolute）` |  |
| career S2-A T | FAIL | 0.3694 | [0.3392,0.4] | 842 | 出發 ≥ 60 且 95% 下界 ≥ 0.65 | `judgeS2A（經 judgeLayerAbsolute）` |  |
| career 活躍度 A | N/A（產品中不存在） | — | — | 0 | 不判定（plan frozenValues.classA） | `—` |  |
| career S5-abs 候選對 off（(a)） | FAIL | {"deaths":1.075,"towerDeaths":0.0083} | {"deaths":[0.2875,1.8479],"towerDeaths":[-0.0896,0.1042]} | 480 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| career S6 候選對 off | INCONCLUSIVE | -0.8792 | [-1.4021,-0.3792] | 480 | 對 off：營地（自家＋敵方）95% 下界 ≥ -1 | `judgeS6Abs` |  |
| career 每 10 分鐘陣亡 候選 − off（只報） | REPORT_ONLY | 0.4599 | [0.1182,0.794] | 480 |  | `clusterBootstrap` |  |
| tool 活躍度 T | FAIL | {"C1":1.7267,"C2":0.8733} | {"C1":[1.63,1.8267],"C2":[0.845,0.9]} | 600 | C1 ∈ [0.3, 1.5] 且 C2 ≥ 1/3；每類 ≥ 100 邊場 | `judgeActivity（經 judgeLayerAbsolute）` |  |
| tool S2-A T | FAIL | 0.3629 | [0.3307,0.3971] | 1036 | 出發 ≥ 60 且 95% 下界 ≥ 0.65 | `judgeS2A（經 judgeLayerAbsolute）` |  |
| tool 活躍度 A | N/A（產品中不存在） | — | — | 0 | 不判定（plan frozenValues.classA） | `—` |  |
| tool S5-abs 候選對 off（(a)） | PASS | {"deaths":-0.465,"towerDeaths":0} | {"deaths":[-1.1767,0.2233],"towerDeaths":[-0.08,0.075]} | 600 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| tool S6 候選對 off | INCONCLUSIVE | -1.36 | [-1.9017,-0.8567] | 600 | 對 off：營地（自家＋敵方）95% 下界 ≥ -1 | `judgeS6Abs` |  |
| tool 每 10 分鐘陣亡 候選 − off（只報） | REPORT_ONLY | -0.1185 | [-0.3874,0.1524] | 600 |  | `clusterBootstrap` |  |
| S5-abs 規則 (a)（每個有 off 臂的層） | FAIL | — | — | — | 生涯、工具兩層都 PASS | `s5AbsRuleA` | S5abs(a).career=FAIL |
| ② 絕對戰術品質 | FAIL | — | — | — | 活躍度（N、T）、S2-A（T）、S5-abs (a)、S6 對 off 全部 PASS | `judgeAbsoluteQuality` | career.activity.T=FAIL；career.S2A.T=FAIL；career.S5abs=FAIL；career.S6abs=INCONCLUSIVE；tool.activity.T=FAIL；tool.S2A.T=FAIL；tool.S6abs=INCONCLUSIVE |
| 機制層 G1（只報） | FAIL | 0.0395 | [0.0299,0.0522] | 1189 | ≥ 0.6（只報；雙人出發 ≥ 20） | `judgeMechanism` |  |
| 機制層 G2 | INCONCLUSIVE | 0.5789 | [0.4498,0.6981] | 57 | Wilson 下界 ≥ 0.6；雙人出發 ≥ 20、帶隊者到達 ≥ 10 | `judgeMechanism` |  |
| 機制層 G3 | PASS | 0.0059 | [0.0029,0.0121] | 1189 | Wilson 上界 ≤ 0.25；雙人出發 ≥ 20 | `judgeMechanism` |  |
| 機制層 G4 | INCONCLUSIVE | 0.1034 | [0.0874,0.1221] | 1189 | Wilson 上界 ≤ 0.1；雙人出發 ≥ 20 | `judgeMechanism` |  |
| 機制層 G5 | PASS | {"partnerMaxSec":30.5,"leaderHoldMaxSec":11} | — | 160 | 隊友任務 ≤ 100 秒、帶隊者停留 ≤ 15 秒 | `judgeMechanism` |  |
| 機制層 L1 | PASS | 0 | — | 438 | 看不見卻結束 ≤ 0 且可見性未知 = 0 | `judgeMechanism → judgeL1` | 可見性未知 0 |
| 機制層 活躍度 A（只報，不判定） | REPORT_ONLY | {"C1":5.5938,"C2":1,"wouldBe":"FAIL"} | {"C1":[5.4281,5.7594],"C2":[1,1]} | 320 | C1 ∈ [0.6, 1.5] 且 C2 ≥ 0.5（只報） | `judgeActivity` |  |
| 壓力 E7 紅藍 | PASS | 0.5033 | [0.4471,0.5595] | 300 | 藍方勝率 Wilson 95% ⊂ [0.42, 0.58]；75 有效 seeds × 8 | `judgeStress` | effectiveSeeds 75、combos 8（TODO_MAIN STRESS_COMBOS_8） |
| 壓力 E2 完賽 | PASS | 1 | [0.9874,1] | 300 | 完賽 Wilson 95% 下界 ≥ 0.97 | `judgeStress` |  |
| 壓力 E3 兵線閘門 | PASS | 0 | — | 300 | 無兵線打主堡 = 0 | `judgeStress` |  |
| career S5-abs 基準對 off（供 (b)） | FAIL | {"deaths":0.6396,"towerDeaths":0.0917} | {"deaths":[-0.0937,1.3167],"towerDeaths":[-0.0125,0.2]} | 480 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| career S5-rel 對基準 | deaths INCONCLUSIVE / towerDeaths NI | {"deaths":0.4354,"towerDeaths":-0.0833} | {"deaths":[-0.25,1.0875],"towerDeaths":[-0.1729,0.0021]} | 480 | 對基準：陣亡上界 < +0.5、被塔擊殺上界 < +0.15（NI） | `judgeS5Rel` |  |
| career S5-abs 規則 (b)＋S5-rel NI | INCONCLUSIVE | — | — | — | 候選 FAIL 且基準 PASS ⇒ FAIL；基準同樣 FAIL 照實標記；S5-rel 兩項 NI | `s5AbsRuleB（經 judgeResearchQualification）` | cand FAIL / base FAIL（基準同樣 FAIL） |
| career S6 自家營地 NI（ownCampsDiff） | WORSE | -1.8833 | [-2.2958,-1.4771] | 480 | 對基準：自家營地 95% 下界 > -0.5（NI） | `judgeS6Rel` |  自家＋敵方合計只報：-1.4042 [-1.8125,-0.9958] |
| career X1 | STOP_SIGNAL | {"deaths":0.4354,"camps":-1.4042} | {"deaths":[-0.25,1.0875],"camps":[-1.8125,-0.9958]} | 480 | 對基準：陣亡上界 > +1 或營地下界 < -1 ⇒ STOP_SIGNAL | `judgeX1` |  |
| career L1 | PASS | 0 | — | 403 | 看不見卻結束 ≤ 0 且可見性未知 = 0 | `judgeL1` | 可見性未知 0 |
| tool S5-abs 基準對 off（供 (b)） | PASS | {"deaths":0.0617,"towerDeaths":0.0217} | {"deaths":[-0.7283,0.8867],"towerDeaths":[-0.0583,0.1]} | 600 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| tool S5-rel 對基準 | deaths NI / towerDeaths NI | {"deaths":-0.5267,"towerDeaths":-0.0217} | {"deaths":[-1.31,0.275],"towerDeaths":[-0.0983,0.0517]} | 600 | 對基準：陣亡上界 < +0.5、被塔擊殺上界 < +0.15（NI） | `judgeS5Rel` |  |
| tool S5-abs 規則 (b)＋S5-rel NI | PASS | — | — | — | 候選 FAIL 且基準 PASS ⇒ FAIL；基準同樣 FAIL 照實標記；S5-rel 兩項 NI | `s5AbsRuleB（經 judgeResearchQualification）` | cand PASS / base PASS |
| tool S6 自家營地 NI（ownCampsDiff） | WORSE | -2.0183 | [-2.4917,-1.5817] | 600 | 對基準：自家營地 95% 下界 > -0.5（NI） | `judgeS6Rel` |  自家＋敵方合計只報：-1.5667 [-2.0467,-1.1233] |
| tool X1 | STOP_SIGNAL | {"deaths":-0.5267,"camps":-1.5667} | {"deaths":[-1.31,0.275],"camps":[-2.0467,-1.1233]} | 600 | 對基準：陣亡上界 > +1 或營地下界 < -1 ⇒ STOP_SIGNAL | `judgeX1` |  |
| tool L1 | PASS | 0 | — | 505 | 看不見卻結束 ≤ 0 且可見性未知 = 0 | `judgeL1` | 可見性未知 0 |
| 紅藍（外部輸入） | 未評估 | — | — | — | PASS 才成立（§6.2） | `judgeResearchQualification.sideBias` |  |
| ③ 研發資格 | 不成立 | — | — | — | §8 ③ 全部項目 | `judgeResearchQualification` | S5abs(b)+S5rel NI=INCONCLUSIVE；S6rel.career=WORSE；X1.career=STOP_SIGNAL；S6rel.tool=WORSE；X1.tool=STOP_SIGNAL；mechanism.G2=INCONCLUSIVE；mechanism.G4=INCONCLUSIVE；sideBias=MISSING；S5rel.deaths.career=INCONCLUSIVE |

## 候選 C2

| 結論層級 | 狀態 |
|---|---|
| ① 技術品質 | 未評估 |
| ② 絕對戰術品質 | 不成立 |
| ③ 研發資格 | 不成立 |
| ⓐ 分層預算 | 未評估 |
| ⓑ 正式效能 | 未評估 |
| ④ ELIGIBLE | 不成立 |

| 項目 | 判定 | 數值 | 區間 | 樣本數 | 門檻 | 判定庫函式 | 備註 |
|---|---|---|---|---|---|---|---|
| PM-1（藍方，同 seed 同層配對，候選 − 基準） | IMPROVED | 0.4729 | [0.3875,0.5625] | 480 | 97.5% 區間下界 > 0 且點估計 ≥ MMI 0.0513 ⇒ IMPROVED；上界 < 0 ⇒ WORSE；其他 INCONCLUSIVE | `judgePm1` | 候選平均 0.6625、基準平均 0.1896；seeds 160 |
| PM-1 依 C.value 加權（只報） | REPORT_ONLY | 0.321 | [0.2583,0.3865] | 480 |  | `judgePm1.weighted_reportOnly` |  |
| DQ-1 career（只報） | REPORT_ONLY | 0.2941 | [0.2642,0.3249] | 867 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 255、未知 0 |
| DQ-1 careerBase（只報） | REPORT_ONLY | 0.1296 | [0.0707,0.1875] | 108 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 14、未知 0 |
| DQ-1 tool（只報） | REPORT_ONLY | 0.3187 | [0.2921,0.3485] | 1095 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 349、未知 0 |
| DQ-1 mech（只報） | REPORT_ONLY | 0.3608 | [0.341,0.3823] | 1846 | 只報（內生分母，不當門檻） | `clusterBootstrap` | 已死 666、未知 0 |
| career 活躍度 N | PASS | {"C1":0,"C2":0} | {"C1":[0,0],"C2":[0,0]} | 480 | C1 上界 ≤ 0.3；每類 ≥ 100 邊場 | `judgeActivity（經 judgeLayerAbsolute）` |  |
| career 活躍度 T | FAIL | {"C1":1.8063,"C2":0.8979} | {"C1":[1.7042,1.9021],"C2":[0.8688,0.925]} | 480 | C1 ∈ [0.3, 1.5] 且 C2 ≥ 1/3；每類 ≥ 100 邊場 | `judgeActivity（經 judgeLayerAbsolute）` |  |
| career S2-A T | FAIL | 0.3495 | [0.3198,0.3808] | 867 | 出發 ≥ 60 且 95% 下界 ≥ 0.65 | `judgeS2A（經 judgeLayerAbsolute）` |  |
| career 活躍度 A | N/A（產品中不存在） | — | — | 0 | 不判定（plan frozenValues.classA） | `—` |  |
| career S5-abs 候選對 off（(a)） | FAIL | {"deaths":0.9042,"towerDeaths":0.0271} | {"deaths":[0.1292,1.6688],"towerDeaths":[-0.075,0.1229]} | 480 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| career S6 候選對 off | INCONCLUSIVE | -1.0042 | [-1.5125,-0.4937] | 480 | 對 off：營地（自家＋敵方）95% 下界 ≥ -1 | `judgeS6Abs` |  |
| career 每 10 分鐘陣亡 候選 − off（只報） | REPORT_ONLY | 0.4222 | [0.0826,0.7475] | 480 |  | `clusterBootstrap` |  |
| tool 活躍度 T | FAIL | {"C1":1.825,"C2":0.9017} | {"C1":[1.7283,1.9233],"C2":[0.8733,0.9267]} | 600 | C1 ∈ [0.3, 1.5] 且 C2 ≥ 1/3；每類 ≥ 100 邊場 | `judgeActivity（經 judgeLayerAbsolute）` |  |
| tool S2-A T | FAIL | 0.3662 | [0.337,0.3968] | 1095 | 出發 ≥ 60 且 95% 下界 ≥ 0.65 | `judgeS2A（經 judgeLayerAbsolute）` |  |
| tool 活躍度 A | N/A（產品中不存在） | — | — | 0 | 不判定（plan frozenValues.classA） | `—` |  |
| tool S5-abs 候選對 off（(a)） | PASS | {"deaths":-0.5517,"towerDeaths":-0.0083} | {"deaths":[-1.2717,0.1833],"towerDeaths":[-0.0867,0.0717]} | 600 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| tool S6 候選對 off | INCONCLUSIVE | -1.3183 | [-1.8333,-0.81] | 600 | 對 off：營地（自家＋敵方）95% 下界 ≥ -1 | `judgeS6Abs` |  |
| tool 每 10 分鐘陣亡 候選 − off（只報） | REPORT_ONLY | -0.1439 | [-0.4085,0.1294] | 600 |  | `clusterBootstrap` |  |
| S5-abs 規則 (a)（每個有 off 臂的層） | FAIL | — | — | — | 生涯、工具兩層都 PASS | `s5AbsRuleA` | S5abs(a).career=FAIL |
| ② 絕對戰術品質 | FAIL | — | — | — | 活躍度（N、T）、S2-A（T）、S5-abs (a)、S6 對 off 全部 PASS | `judgeAbsoluteQuality` | career.activity.T=FAIL；career.S2A.T=FAIL；career.S5abs=FAIL；career.S6abs=INCONCLUSIVE；tool.activity.T=FAIL；tool.S2A.T=FAIL；tool.S6abs=INCONCLUSIVE |
| 機制層 G1（只報） | FAIL | 0.0368 | [0.0276,0.0489] | 1222 | ≥ 0.6（只報；雙人出發 ≥ 20） | `judgeMechanism` |  |
| 機制層 G2 | INCONCLUSIVE | 0.614 | [0.4843,0.7294] | 57 | Wilson 下界 ≥ 0.6；雙人出發 ≥ 20、帶隊者到達 ≥ 10 | `judgeMechanism` |  |
| 機制層 G3 | PASS | 0.0049 | [0.0023,0.0107] | 1222 | Wilson 上界 ≤ 0.25；雙人出發 ≥ 20 | `judgeMechanism` |  |
| 機制層 G4 | INCONCLUSIVE | 0.1039 | [0.088,0.1223] | 1222 | Wilson 上界 ≤ 0.1；雙人出發 ≥ 20 | `judgeMechanism` |  |
| 機制層 G5 | PASS | {"partnerMaxSec":30.5,"leaderHoldMaxSec":11.5} | — | 160 | 隊友任務 ≤ 100 秒、帶隊者停留 ≤ 15 秒 | `judgeMechanism` |  |
| 機制層 L1 | PASS | 0 | — | 448 | 看不見卻結束 ≤ 0 且可見性未知 = 0 | `judgeMechanism → judgeL1` | 可見性未知 0 |
| 機制層 活躍度 A（只報，不判定） | REPORT_ONLY | {"C1":5.7688,"C2":1,"wouldBe":"FAIL"} | {"C1":[5.5969,5.9313],"C2":[1,1]} | 320 | C1 ∈ [0.6, 1.5] 且 C2 ≥ 0.5（只報） | `judgeActivity` |  |
| 壓力 E7 紅藍 | INCONCLUSIVE | 0.5433 | [0.4868,0.5988] | 300 | 藍方勝率 Wilson 95% ⊂ [0.42, 0.58]；75 有效 seeds × 8 | `judgeStress` | effectiveSeeds 75、combos 8（TODO_MAIN STRESS_COMBOS_8） |
| 壓力 E2 完賽 | PASS | 1 | [0.9874,1] | 300 | 完賽 Wilson 95% 下界 ≥ 0.97 | `judgeStress` |  |
| 壓力 E3 兵線閘門 | PASS | 0 | — | 300 | 無兵線打主堡 = 0 | `judgeStress` |  |
| career S5-abs 基準對 off（供 (b)） | FAIL | {"deaths":0.6396,"towerDeaths":0.0917} | {"deaths":[-0.0937,1.3167],"towerDeaths":[-0.0125,0.2]} | 480 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| career S5-rel 對基準 | deaths INCONCLUSIVE / towerDeaths NI | {"deaths":0.2646,"towerDeaths":-0.0646} | {"deaths":[-0.4104,0.9208],"towerDeaths":[-0.1583,0.025]} | 480 | 對基準：陣亡上界 < +0.5、被塔擊殺上界 < +0.15（NI） | `judgeS5Rel` |  |
| career S5-abs 規則 (b)＋S5-rel NI | INCONCLUSIVE | — | — | — | 候選 FAIL 且基準 PASS ⇒ FAIL；基準同樣 FAIL 照實標記；S5-rel 兩項 NI | `s5AbsRuleB（經 judgeResearchQualification）` | cand FAIL / base FAIL（基準同樣 FAIL） |
| career S6 自家營地 NI（ownCampsDiff） | WORSE | -2.0021 | [-2.4271,-1.5917] | 480 | 對基準：自家營地 95% 下界 > -0.5（NI） | `judgeS6Rel` |  自家＋敵方合計只報：-1.5292 [-1.9375,-1.1271] |
| career X1 | STOP_SIGNAL | {"deaths":0.2646,"camps":-1.5292} | {"deaths":[-0.4104,0.9208],"camps":[-1.9375,-1.1271]} | 480 | 對基準：陣亡上界 > +1 或營地下界 < -1 ⇒ STOP_SIGNAL | `judgeX1` |  |
| career L1 | PASS | 0 | — | 397 | 看不見卻結束 ≤ 0 且可見性未知 = 0 | `judgeL1` | 可見性未知 0 |
| tool S5-abs 基準對 off（供 (b)） | PASS | {"deaths":0.0617,"towerDeaths":0.0217} | {"deaths":[-0.7283,0.8867],"towerDeaths":[-0.0583,0.1]} | 600 | 對 off：被塔擊殺上界 ≤ +0.3、陣亡上界 ≤ +1；配對 ≥ 100 | `judgeS5AbsV32` |  |
| tool S5-rel 對基準 | deaths NI / towerDeaths NI | {"deaths":-0.6133,"towerDeaths":-0.03} | {"deaths":[-1.3783,0.1417],"towerDeaths":[-0.1083,0.0467]} | 600 | 對基準：陣亡上界 < +0.5、被塔擊殺上界 < +0.15（NI） | `judgeS5Rel` |  |
| tool S5-abs 規則 (b)＋S5-rel NI | PASS | — | — | — | 候選 FAIL 且基準 PASS ⇒ FAIL；基準同樣 FAIL 照實標記；S5-rel 兩項 NI | `s5AbsRuleB（經 judgeResearchQualification）` | cand PASS / base PASS |
| tool S6 自家營地 NI（ownCampsDiff） | WORSE | -2.0267 | [-2.4733,-1.5833] | 600 | 對基準：自家營地 95% 下界 > -0.5（NI） | `judgeS6Rel` |  自家＋敵方合計只報：-1.525 [-1.98,-1.0717] |
| tool X1 | STOP_SIGNAL | {"deaths":-0.6133,"camps":-1.525} | {"deaths":[-1.3783,0.1417],"camps":[-1.98,-1.0717]} | 600 | 對基準：陣亡上界 > +1 或營地下界 < -1 ⇒ STOP_SIGNAL | `judgeX1` |  |
| tool L1 | PASS | 0 | — | 525 | 看不見卻結束 ≤ 0 且可見性未知 = 0 | `judgeL1` | 可見性未知 0 |
| 紅藍（外部輸入） | 未評估 | — | — | — | PASS 才成立（§6.2） | `judgeResearchQualification.sideBias` |  |
| ③ 研發資格 | 不成立 | — | — | — | §8 ③ 全部項目 | `judgeResearchQualification` | S5abs(b)+S5rel NI=INCONCLUSIVE；S6rel.career=WORSE；X1.career=STOP_SIGNAL；S6rel.tool=WORSE；X1.tool=STOP_SIGNAL；mechanism.G2=INCONCLUSIVE；mechanism.G4=INCONCLUSIVE；stress.E7=INCONCLUSIVE；sideBias=MISSING；S5rel.deaths.career=INCONCLUSIVE |

## 候選選定（§5）

- 狀態：**NONE**；選定：**無**
- 理由：沒有任何候選的 ③ 研發資格成立 ⇒ 不選（v27 停在骨架＋效能）

## TODO_MAIN（契約未寫清楚、待主對話決定）

- `CANDIDATE_REGISTRY_IN_PLAN`：目前 = plan.candidates.<id> = { variant, fingerprint } is REQUIRED; missing ⇒ BLOCKED。原因：contract §5: every formal row must carry the candidate id and fingerprint and be checked against the registration; the J0 plan draft has no such registry.
- `CANDIDATE_IDENTITY_FIELDS`：目前 = J0 2026-12-01: rows carry candidateId + candidateFingerprint (tools/lib/s2arCandidateRegistry.mjs); checked together with row.variant and provenance.fpComputed = fpRegistered = registry fingerprint (the moba-sim.v27 semantic fingerprint, 05 §7.6)。原因：tactic_measure rows have no candidateId / candidateFingerprint. provenance.fpComputed is the moba-sim fingerprint of the working tree, NOT the candidate semantic-file fingerprint of §5, so it cannot tell candidates apart.
- `FORMAL_CANDIDATES`：目前 = plan.formalCandidates if present, else every candidate in the plan; a candidate outside it must have 0 rows (else BLOCKED)。原因：an eliminated candidate (§5 淘汰) has no formal data; the plan does not say where the list of formal candidates is recorded.
- `CAREER_ACTIVITY_SIDES`：目前 = career activity / S2-A use blue (T) AND red (N) side-matches; every other career item is blue only。原因：§6.1 層表 says「只計藍方」for the career layer, while §6.1.2 / 04 §5 expect the career layer to cover N through the red AI side.
- `MECH_SIDES`：目前 = mechanism G1–G5 and L1 aggregate BOTH sides (both are forced aggressive)。原因：contract does not say; 2A s2a_analyze_v24.mjs:49-58 used every start of the cell.
- `STRESS_COMBOS_8`：目前 = judgeStress combos = 4 configurations × number of stress arms (base + candidate) that reached 75 effective seeds; E7/E2/E3 counts from the candidate arm only; E2 denominator = all candidate rows of the 75 effective seeds (2A [R2J]:146 s16.length)。原因：v3.2 judgeStress requires combos = 8 (contract §6.1 壓力列「75 × 8」), but tactic_stress.mjs runs 4 configurations per arm.
- `STRESS_PROVENANCE`：目前 = J0 2026-12-01: tactic_stress rows carry provenance (same object as tactic_measure) and candidate identity; gitHead must match the tactic rows, srcDirty === false。原因：completeness rule「每列的 provenance gitHead 一致，而且 srcDirty＝false」applied to every formal row.
- `SIDE_BIAS_CIRCULARITY`：目前 = ③ needs a per-candidate side-bias verdict; missing ⇒ ③「未評估」⇒ selection「未評估」。原因：§8 ③ includes「紅藍 PASS」but §6.2 measures side bias on career.v27, i.e. after the selection that needs ③.
- `EXTERNAL_JSON_SHAPE`：目前 = sideBias / perf / technical json keyed by candidate id (see file header)。原因：no tool produces these files yet.
- `A_IN_PRODUCT_LAYERS`：目前 = any A-class side-match in the career or tool layer ⇒ BLOCKED。原因：plan frozenValues.classA says A is not produced by the product; A data there contradicts the frozen plan and v3.2 would otherwise judge it.
