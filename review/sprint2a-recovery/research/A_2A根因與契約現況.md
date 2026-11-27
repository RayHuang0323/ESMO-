# Sprint 2A Recovery 開工前：根因與驗收契約現況（唯讀研究報告）

- 日期：2026-11-27；研究範圍：Sprint 2A 兩輪（`feature/moba-v24-sprint2a` HEAD `0c7d5830`，分岔 `053fd582`）＋主線 v26 Readiness worktree（`moba-sprint2a-recovery`）。
- 沒有跑任何模擬、Gate、build；沒有改任何 repo 檔案。數字一律照原文引用；**推論**都有標明。
- 路徑縮寫：
  - `R1/` ＝ `.sprints/moba-v24-sprint2a/review/tactic-book-3a/v24_sprint2a/`
  - `R2/` ＝ `R1/r2/`
  - `MAIN:` ＝ `.sprints/moba-sprint2a-recovery/`
  - `DIFF` ＝ `git diff 053fd582 0c7d5830 -- src tools/lib`（存到 scratchpad 的 `s2ar/v16.diff`，909 行）。分支檔的行號用 diff hunk 的新檔範圍（`@@ +起,行數`）標示。

---

## 0. 一頁結論

**根因排序（證據由強到弱）**

1. **出發時目標其實已經死了，這是集合失敗的主體。** v1.6 的「合法接近」只改了失敗的**標籤**，沒有減少失敗。機制層「出發瞬間營地已死」的比例沒有變（383～439 次）；v1.5 的 `lost_race` 只是換成 v1.6 的 `seen_dead`、帶隊者安全撤退、隊友撤退。
2. **存活信念 D 只是乘進期望收益的一個係數，不是獨立的出發門檻。** 所以：
   - 機制層 econK＝0 時它完全不起作用；
   - 自然對局裡，它擋掉爛出發的同時也砍掉出發量，S2-A 和 S2-C 互相抵銷（S16 消融已經證明這個取捨）。
3. **集合點的幾何設計讓 G1 有結構上限。** 集合點離營地 10，視野半徑 16，帶隊者在集合點附近就會合法看見營地。死營一律在「集合完成」之前結束，所以永遠算進 G1 的分母。
4. **雙人路徑只在高風險情境才觸發。** 只有「預估有敵人，或單人條件不成立」時才會找隊友。雙人出發因此天生是比較危險的那一批。
   - 在集合點等人時，隊友不在 22 以內，動態撤退把帶隊者當成 1 人計算。
   - 不偷看之後暴露時間變長，帶隊者安全撤退從 128 次變成 265 次。
5. **主要產品指標 G1 是執行計數器，而且分母是內生的。** 再加上自然對局的雙人出發每臂只有 36～60 次，即使有真改善也量不出來。開發 Seeds 上看到的進步，是小樣本加上「依單一 Seed 的 trace 挑修正」的結果（TD-TAC-54）。
6. **TD-TAC-56（Node／Chrome 分歧）不是 2A 失敗的原因。** 正式統計全在 Node 上跑、本身是決定性的，判定結論在 Node 內部成立。
   - v26 `04_啟用評估.md` §7 說「det.v2 拿掉了上一輪失敗的根因」，與 2A 自己的證據不符。
   - det.v2 真正的影響是：**所有數字都要在 career.v26 上重新量**。

**v3.1 契約的缺口（摘要）**

判定函式只實作了三樣東西：入侵意圖分類、各類別的 S2-C、S5-abs／S5-rel。以下都沒有實作：

- S2-A、S6、X1、E7／E2／E3、L1；
- 結論 ②③④；
- 「主要產品指標」的定義；
- 依類別分開報 S5、「基準同樣 FAIL」旗標、時長校正陣亡。

另外，分類改用 `invadeChance` 的數值門檻，與草案「不用數值切」的原則不同；`absoluteQuality` 沒有納入 S2-A 和 S6。詳見 §6。

---

## 1. 雙人協作（duo）怎麼運作、指標怎麼定義、各輪數字

### 1.1 機制（分支 `tacticExecV24.js`，`adaptive.v1.5-duo`／`v1.6-duo`）

| 段 | 怎麼運作 | 出處 |
|---|---|---|
| 觸發條件 | 只有在 `!(T === 0 && soloOk) && P.sizeMax >= 2 && X.duo` 時才找隊友：預估威脅 T＞0，或單人條件不成立 | DIFF `@@ +731,14`（diff L413）；主線同條件在 `MAIN:src/battle/moba/tactics/tacticExecV24.js:593` |
| 選隊友 `partnerPick15` | 依序檢查 mid → sup → top：<br>· 不忙；<br>· 血量 ≥ max(memberHpMin, 0.7)；<br>· 自己那一路沒被壓塔（`laneCostOf`）；<br>· 合法的 `lane_emergency`（修正 2）；<br>· 身邊 14 內沒有看得見的敵人（`foe_near`）；<br>· 實際尋路到集合點比帶隊者晚不超過 8 秒（`late`）。<br>合格的人裡選要等最短的 | DIFF `@@ +753,71`（diff L465–L493）；常數在 `@@ +147,87`（diff L158–L166） |
| 集合點 | 沿帶隊者到營地的避塔路徑，取離營地 `stageD`＝10 的點；整條路比 12 短 ⇒ 就在起點 | `stagePoint`，diff L452–L464；`stageD: 10` 在 diff L158 |
| 2 人期望值 | 2 人改用單人成功率表（`X.duo ? C1.successP : C1.successP2`）。這是結構假設，不是校準值。往返時間另加集合等待（`extraSec`） | diff L398–L401、L417；設計見 `R1/S2A_DESIGN.md` §3 |
| 帶隊者集合段 `gatherLead15` | 走到集合點等人。<br>· 兩人距離 ≤ 6 且都在集合點旁 ⇒ `duo_depart`，`gathered++`（**這就是 G1 的分子**）；<br>· 逾時（兩人預估較晚者＋4 秒）⇒ 單人條件成立就 `gather_timeout_solo` 放隊友回去，否則 `gather_timeout` 取消；<br>· 隊友沒了 ⇒ `partner_lost_solo` | DIFF `@@ +1168,42`（diff L717–L744）；`gatherPad: 4`、`syncR: 6` 在 diff L160–L161 |
| 前進段 | 帶隊者照常走 `_invadeStepV2`（v1.6 先經 `legalApproach16`）；隊友跟在帶隊者身後 2.5 | `partnerStep`，diff L777–L786 |
| 被圍門檻 | 隊友在帶隊者 22 以內時，v22 的「身邊 2 名敵人就中止」放寬成 3 名 | `invadeGuard`，diff L679–L684；引擎讀 `I.abortFoes` 在 diff L33 |
| 撤退／掩護 | 帶隊者因威脅、血量、被圍、一般撤退而結束時，隊友 `cover`：跟著離開，最多 6 秒，或帶隊者離營地 22 以上就停 | diff L645–L651、L755–L761；`COVER_REASONS` 在 diff L745 |
| 隊友自己的取消條件（優先權不變） | 依序：`retreat` → 血量 < 0.4 → `objective_call` → `outnumbered`（身邊 14 內敵人數 ≥ 我方＋2）→ `lane_emergency`（duo 臂用合法版） | diff L762–L775；主線 `tacticExecV24.js:830-840` |
| 帶隊者動態撤退 `retreatCheck11` | 依序：<br>· 看得見的在場敵人 F＞我方 M，或 fPow＞mPow×powK ⇒ `retreat_threat`；<br>· 有敵人在場且血量 < contestedAbortHp ⇒ `retreat_hp`；<br>· 每 6 秒沒有往營地靠近 3 以上 ⇒ `stuck`；<br>· 隊友沒了而且單人條件不成立 ⇒ `partner_lost`。<br>**M 只算 22 以內的隊友** | 主線 `tacticExecV24.js:735-769`；v1.5 在集合等待時暫停 stuck 計時（diff L693–L698） |
| v1.6 legal | 看不見目標營地時不讀 `camp.alive`，只朝公開位置走。<br>看見之後：<br>· 活著 ⇒ 交回 `_invadeStepV2`；<br>· 我方清掉的 ⇒ 交回（算 stolen）；<br>· 有 C 臂、12 秒內重生、出口安全 ⇒ 原地等重生；<br>· 其他 ⇒ `seen_dead` 撤退 | `legalApproach16`，DIFF `@@ +838,129`（diff L576–L602） |
| v1.6 path | 集合段只往前走，沿自己算好的避塔路徑，往前看最多 12 個路點 | `pathStep16`，diff L620–L637；常數 diff L193–L198 |

### 1.2 指標定義（`R1/S2A_REGISTRATION.md` §4.2；第二輪沿用，`R2/S2A_R2_REGISTRATION.md` §4.2、§4.5）

| 指標 | 分子 | 分母 | 門檻 | 最少樣本 |
|---|---|---|---|---|
| G1 | 集合完成（`duo.gathered`） | 雙人出發（`duo.planned`） | Wilson 下界 ≥ 0.60 ⇒ PASS；上界 < 0.60 ⇒ FAIL | 20 |
| G2 | 兩人都到營地 | 帶隊者到營地（有集合的雙人） | 下界 ≥ 0.60 | 10 |
| G3 | 集合逾時取消＋逾時放隊友回去 | 雙人出發 | 上界 ≤ 0.25 | 20 |
| G4 | 以 stuck 結束 | 雙人出發 | 上界 ≤ 0.10 | 20 |
| G5 | 隊友任務最長 ≤ 100 秒，且帶隊者連續等待最長 ≤ 15 秒 | 全部場次 | — | — |
| 第二輪主要指標 | G1（v16duo − v15duo，同 Seeds，Newcombe 95%） | 工具＋生涯合併 | 下界 > 0 ⇒ IMPROVED；下界 > −0.10 ⇒ NOT_WORSE | 兩邊各 ≥ 20（`R2_REGISTRATION` §4.5） |

### 1.3 各輪數字（照原文）

**v1.3 基準（已用過的 Seeds，只供診斷；`R1/S2A_BASELINE.md` §2）**

- 2 人出發：工具 8 次（單人 44）、生涯 3 次（單人 20）。
- 選隊友被擋的原因：工具「忙碌 44、趕不上 27、血量 7」。
- 沒有 G1（v1.3 沒有集合段）。

**v1.5 第一輪正式（Seeds 145xxx；`R1/S2A_RESULTS.md` §1.2）**

| 層 | 臂 | G1 | G2 |
|---|---|---|---|
| 工具 | B | 17／40＝0.43 [0.29, 0.58] **FAIL** | 15／19 |
| 工具 | E | 14／26＝0.54 INC | — |
| 生涯 | B | 23／51＝0.45 [0.32, 0.59] **FAIL** | 19／20 |
| 機制 | B | 117／834＝0.14 **FAIL** | 107／115 |
| 機制 | E | 118／829＝0.14 **FAIL** | — |

- 只報：排除「出發 1 秒內就 `lost_race`」後的 G1，工具 B 0.53、生涯 B 0.52、機制 B 0.31（§1.2 L67）。

**v1.6 第二輪正式（Seeds 146xxx；`R2/S2A_R2_RESULTS.md` §5.1）**

| 範圍 | v1.6-duo | v1.5-duo | 差（Newcombe 95%） | 判定 |
|---|---|---|---|---|
| 工具＋生涯合併 | 41／96＝0.427 | 46／101＝0.455 | [−0.164, +0.109] | **INCONCLUSIVE** |
| 工具 | 28／60＝0.467 | 30／59＝0.508 | — | — |
| 生涯 | 13／36＝0.361 | 16／42＝0.381 | — | — |
| 機制 | 167／846＝0.197 | 145／868＝0.167 | [−0.006, +0.067] | NOT_WORSE |

- v1.6 整合臂：工具 0.545、生涯 0.409、機制 0.228。
- 單臂判定（`R2/S2A_R2_formal_judge.json` `natural.career.arms.v16duo.G1`）：k 13／n 36，ci [0.225, 0.524]，FAIL。
- 集合之後的流程：G2 0.83～0.97 PASS、G3 ≤ 2.4%、G5 PASS。G4 機制層 1.6% → 3.1%（v16duo）／3.7%（v16）（§5.2）。
- Owner 把這組數字定為**研究基準**（`R2/Sprint2A結案決策.md` §2.2）。

---

## 2. 戰術觸發：條件與結果分佈

### 2.1 觸發條件（主線 v1.3，與 2A 候選共用）

1. **傾向**：`postureOf`，invadeChance ≥ 0.7 ⇒ auto；≥ 0.3 ⇒ conservative；其他 ⇒ null（`MAIN:…/tacticExecV24.js:153-158`）。
   - posture 是 null 的那一邊**完全不評估入侵**（`tacticExecTick` 的 `if (!sd.posture …) continue`，`:709`）。
   - 預設模板「速推流」invadeChance 0.15 ⇒ 一般生涯整場沒有入侵（`R2/S2A_R2_RESULTS.md` §8.2 E 段；`Sprint2A結案決策.md` §4）。
2. **評估頻率**：每 5 秒評估一次（`evalEvery: 5`，`:31`）。
3. **依序擋下的條件**（`evaluateInvade` `:436-481`）：
   1. 進行中 `in_progress`；
   2. 冷卻 `cooldown`（傾向值 180／120／90／120 秒，`:56-59`）；
   3. 沒有打野 `no_leader`；
   4. 打野忙碌 `busy`；
   5. 打野血量 `hp`（jHpMin）；
   6. 目標篩選：信念活著、情報可信、直線到場上限、出口安全；
   7. 尋路可達、實際到場上限；
   8. 經濟 `econ12`（期望收益 ≥ econK 0.9 × 機會成本，否則 `own_farm`）；
   9. 物件仲裁；
   10. 編隊 `evaluateParty11`（`:575-615`）：保守型看得見威脅就不去；單人條件 soloOk；找隊友；2 人期望值 duoOk。
4. **2A 新增**：
   - C 臂把「看過已死、知道重生時間」的營當目標，到場後要等超過 12 秒就不合格（diff L312–L357）；
   - D 臂把 `pAlive12` 換成 `belief15`（diff L396–L397）；
   - B 臂改走 `partnerPick15`。

### 2.2 結果分佈（照原文與判讀 JSON）

**第一輪帶隊者結束原因**（`R1/S2A_RESULTS.md` §1.2 L57–L64）

| 層 × 臂 | 搶到 | 出發時目標已死 `lost_race` | `partner_lost` | 撤退 | 帶隊者陣亡／隊友陣亡 |
|---|---|---|---|---|---|
| 機制 B | 107 | **512** | 78 | 75 | 104／85 |
| 工具 B | 19 | 9 | 2 | 4 | — |
| 生涯 B | 17 | 12 | 3 | 12 | — |

- 開發資料 dev1 的分解：58 次雙人出發 → 集合 27、0.5 秒內 `lost_race` 12、隊友被 `lane_emergency` 叫回 6（這 6 次全是看不見的敵人觸發）、合理撤退 13（`R1/S2A_RESULTS.md` §4.1、§4.2）。

**第二輪失敗分類**（`R2/S2A_R2_RESULTS.md` §5.3，機制層）

| 臂 | 雙人出發 | 營地消失 | 帶隊者安全 | 隊友撤退 | 隊友死亡／血量 | 出發 1 秒內結束 |
|---|---|---|---|---|---|---|
| v15duo | 868 | 490 | 128 | 55 | 36 | 446 |
| v16duo | 846 | 212 | 265 | 101 | 64 | 7 |
| v16 | 861 | 192 | 260 | 109 | 61 | 7 |

**第二輪結束原因明細**（`R2/S2A_R2_formal_judge.json` `natural.<層>.arms.<臂>.reportOnly.duo.ends`；只報，未判定）

- 機制 v15duo：lost_race 489、stolen 120、partner_lost 77、retreat_threat 36、objective_call 41、retreat 27、outnumbered 17、retreat_hp 31、stuck 14、gather_timeout 5。
- 機制 v16duo：seen_dead 212、stolen 137、partner_lost 133、retreat 75、retreat_threat 71、objective_call 69、retreat_hp 51、outnumbered 43、stuck 26、gather_timeout 9。
- 工具 v16duo（60 次）：stolen 26、seen_dead 10、retreat_threat 7、partner_lost 6、objective_call 4、retreat_hp 3、stuck 2。
- 生涯 v16duo（36 次）：stolen 14、partner_lost 6、retreat_threat 6、seen_dead 5、retreat_hp 3。
- 隊友結束原因 `partnerEnds`，生涯 v16duo：leader_ended 24、lane_emergency 5、retreat 3、cover_done 2、leader_stolen 2。
- `captured`（搶到）：機制 v15duo 121 → v16duo 145 → v16 163；工具 26／26／21；生涯 18／14／9。**只報欄位，沒有登記判定。**

**C 重生預判的漏斗**（`R1/S2A_RESULTS.md` §3，dev3）

| 層 | 潛在機會 | 太遠 | 太早 | 經濟不划算 | 沒有出口 | 真正發起 |
|---|---|---|---|---|---|---|
| 工具 | 278 | 290 | 69 | 35 | 12 | 3 |
| 生涯 | 128 | 142 | 21 | 14 | 3 | 0 |

- 正式資料：R1～R3 全部 INC（n＝4～12，第二輪 5～9）。`respawn_abandon` 從未出現（TD-TAC-55）。

**找不到**：正式資料裡整體入侵的 `declined:<原因>` 分佈（出發前被哪一關擋下）。兩輪 RESULTS 都沒有列；`R2/S2A_R2_formal_judge.json` 的 `reportOnly` 只有 `duo`、`respawn`、`byN`。查過 `R1/S2A_RESULTS.md`、`R2/S2A_R2_RESULTS.md`、r2 判讀 JSON 的結構。原始 `obs.declined` 應該在 repo 外的 `esmo-measure\v24-s2a-r2-formal\`（未讀，超出範圍）。

---

## 3. 集合成功率與決策品質：指標分類

> 專案的教訓：`towerPushes` 是責任週期不是推進強度，曾害整輪結論作廢（memory「exec counter 不是 outcome KPI」）。下表用同樣的標準分類。

| 指標 | 量的是什麼 | 類別 | 說明 |
|---|---|---|---|
| S2-C C1／C2（每邊每場出發、至少一次的比例） | 出發次數 | **執行計數器（活躍度）** | 出發多不代表有價值。S16 證明它和 S2-A 是反向取捨（`MAIN:review/tactic-book-3a/v24_自適應戰術執行_設計.md:493`） |
| S2-A（到營地 ÷ 出發） | 過程轉換率 | **執行計數器（中間過程）** | 到場≠搶到≠有收益。分母受出發門檻影響（D 擋掉出發 ⇒ 比率上升） |
| G1（集合 ÷ 雙人出發） | 過程轉換率 | **執行計數器（第二輪被當成主要產品指標）** | 分母是內生的：出發條件一改，分母的組成就變。E 的 G1 比 B 高，主因是 D 擋掉了「以為活著」的出發（`R1/S2A_RESULTS.md` §4.3 L216），**是選樣效果，不是集合流程變好** |
| G2／G3／G4／G5 | 集合後的流程健康度 | 執行計數器（機制正確性） | 適合當守門的不變量（不卡死、不永久等待），不是產品價值 |
| R1／R2／R3 | 重生預判流程 | R1、R3＝執行計數器；R2（60 秒內搶到）偏結果 | n 太小，從未判定 |
| L1（看不見卻結束＝0） | 資訊公平 | **合規不變量** | 是或否的守門，不是 KPI |
| B1（到場時目標真的活著，臂 − v1.3） | 出發決策的正確率 | **決策品質（最接近「出發對不對」）** | 兩輪都 INC（點估計 +7～+15pp，區間含 0） |
| `duoAssumption`（活著的前提下 2 人與單人的搶到率差） | 2 人是否真的比較會搶 | 結果（條件化） | 工具 B 0.57 對 0.56；機制 B 0.27 對 0.11（`R1/S2A_RESULTS.md` §1.2 L70；只報） |
| 共同搶到、`captured`、安全結束（45 秒內沒陣亡） | 搶到營地、人活著 | **結果** | 兩輪都只報，沒有判定 |
| S6（自家＋敵方營地，對 off）、X1 營地差、相對 v1.3 營地 NI | 野區經濟 | **結果 KPI** | 唯一有判定的經濟結果 |
| S5（陣亡、被塔擊殺，對 off）、S5-rel | 安全成本 | **結果 KPI（成本面）** | 陣亡跟比賽時長相關 0.80（TD-TAC-29），換一批 Seeds 就翻轉 |
| E7／E2／E3 | 紅藍公平、完賽、兵線閘門 | 結果與不變量 | 不衡量戰術品質 |

**重點**：兩輪的「主要產品指標」（第一輪 G1 絕對門檻、第二輪 G1 差值）都是**執行計數器**。真正的結果面只有兩類：

- 有判定的：S5、S6、X1、相對 v1.3 營地，而且只拿來當「不退步」守門；
- 只報的：搶到、共同搶到、B1。

⇒ 即使 G1 達到 0.60，也不能證明玩家得到更好的入侵。**推論**：Recovery 的事前契約應該把「每次出發的淨營地收益」或「B1／搶到率」這類結果指標放在主要位置，G 系列降為守門不變量。

---

## 4. 失敗根因（機制層面，依證據強弱）

### 根因 1（最強）：出發決策對「目標還活著」的判斷錯得多；legal 只改了失敗發生的時間點和標籤

- **證據**：
  - 第一輪機制 B 834 次雙人出發，`lost_race` 512 次，其中 458 次在 1 秒內（`R1/S2A_RESULTS.md` §1.2 L63、L67）。
  - 登記前試跑：41 次裡 29 次在 0.5 秒內 `lost_race`（`R1/S2A_REGISTRATION.md` §3 L49）。
  - 基準 v1.3：出發的目標到場時已死，工具 14／52、生涯 3／23（`R1/S2A_BASELINE.md` §3 L38）。
  - S15 前置研究：相信活著的敵方營有一半已死，v1.2 信念仍給 0.68（`MAIN:…/v24_自適應戰術執行_設計.md:474`）。
  - 引擎：`_invadeStepV2` 每 tick 讀 `camp.alive`，不看我方有沒有視野（`MAIN:src/LogicEngine.js:1467`）。
- **影響的指標**：G1 分母裡最大的一塊；S2-A。
- **v1.6 為什麼沒改善**：
  - 「出發時目標其實已死」的次數沒變（機制層 383～439 次，`R2/S2A_R2_RESULTS.md` §5.3 L117）。
  - 1 秒內結束從 446 次降到 7 次，但「營地消失」490 → 212（變成走到看得見才 `seen_dead`），帶隊者安全撤退 128 → 265，隊友撤退 55 → 101。
  - 也就是說，**原本「立刻取消」的失敗，變成了「走一段路後的看見已死撤退」或「途中的領隊安全撤退」**。
  - 設計時就預告了這個結果（`R2/S2A_R2_DESIGN.md` §4 L37：「legal 不一定提高集合率」）。
  - 結束原因明細也一致：機制 partner_lost 77 → 133、outnumbered 17 → 43、retreat 27 → 75、objective_call 41 → 69。暴露時間拉長，各種一般撤退都有機會先觸發。

### 根因 2（強）：存活信念 D 只是期望收益裡的一個乘數，不是出發門檻；品質和活躍度被同一個旋鈕綁住

- **證據**：
  - 信念 pA 直接乘進 `gv()` 的期望值（`MAIN:…/tacticExecV24.js:560-562`；D 臂在 diff L396–L397 換成 `belief15`），沒有「信念低於 X 就不出發」的獨立條件。
  - TD-TAC-46：機制層 econK＝0 時信念完全不起作用（`MOBA_技術債務與Roadmap.md:621`；`R1/S2A_RESULTS.md` §1.2 L68）。
  - 自然對局：D 讓 S2-C 下降（`R1/S2A_RESULTS.md` §1.1 L39），出發數掉到 60 以下 ⇒ S2-A INC（L38）。B1 兩輪都 INC（第二輪工具 0.821 對 v1.3 0.769，`R2/S2A_R2_RESULTS.md` §7）。
  - S16 消融：時間價值和拒絕收益讓出發增加到每邊每場約 0.8，但到營地只剩 0.14～0.38；存活信念和成功率讓到營地升到 0.59～0.69，但出發只剩 0.07～0.22，整合後互相抵銷（`MAIN:…/v24_自適應戰術執行_設計.md:493`）。
- **影響的指標**：S2-A 與 S2-C 互斥；G1 的選樣；B1 的樣本數。
- **v1.6 為什麼沒改善**：v1.6 沒有碰出發決策。第二輪交接也承認，要提高集合率「只能讓 AI 少在目標很可能已死時出發」（`R2/S2A_R2_HANDOFF.md:34`）。
- **推論**：只要「品質」和「出發量」走同一條 EV 通道，任何調參都是在同一條取捨曲線上移動。Recovery 要的是結構改變：例如把信念當獨立門檻，同時用別的機制補出發量（重生預判、換目標）。這屬於語意變更，需要 Owner 核准。

### 根因 3（中強）：集合點的幾何讓 G1 有結構上限

- **證據**：
  - `stageD: 10`（diff L158）而視野 `seenR: 16`（`MAIN:…/tacticExecV24.js:34`）⇒ 帶隊者走到集合點附近就會合法看見營地（`R2/S2A_R2_DESIGN.md` §4 L37 事前寫明）。
  - 死營在集合完成前就以 `seen_dead` 結束。`gathered++` 只在兩人會合時才加（diff L723），所以這些出發永遠是 G1 的失敗。
- **影響的指標**：G1 的上限 ≈ 1 −（出發時目標已死的比例）−（其他撤退）。**推論**：在機制層，光是死營這一項就佔 v15duo 的 490／868。
- **v1.6 為什麼沒改善**：v1.6 只是把結束時刻挪到「看見時」，集合點仍在視野範圍內。

### 根因 4（中）：雙人路徑只在高風險時觸發；集合等待時帶隊者被當成 1 人；不偷看後暴露時間變長

- **證據**：
  - duo 只在 `!(T === 0 && soloOk)` 時才找隊友（diff L413；主線 `:593`）⇒ 雙人出發都發生在「預估有敵人，或單人不安全」的情境。
  - `retreatCheck11` 的 M 只算 22 以內的隊友（`MAIN:…/tacticExecV24.js:756-757`）；被圍門檻 3 也只在隊友 22 以內才啟用（diff L680–L683）。
  - 機制層帶隊者安全撤退 128 → 265、隊友撤退 55 → 101；安全結束率 82.6% → 80.4%（TD-TAC-51，`R2/S2A_R2_RISKS.md` §2）。
  - 145403 的 v1.6-duo：隊友在集合點前遇到看得見的 r1，職業站位層讓輔助拉開距離 ⇒ 集合逾時（`R2/S2A_R2_DESIGN.md` §3 L31）。
- **影響的指標**：G1、安全結束、陣亡（自然對局對 v1.3 仍然 NI）。
- **v1.6 為什麼沒改善**：path 只修了「隊友卡在塔圈邊緣」這一類（第一輪集合逾時只有 1～4%，`R2/S2A_R2_DESIGN.md` §4 L38），沒有處理「在集合點被當成單人評估」和「隊友從線上被叫回」。
- **推論**（未驗證）：集合段把 M 只算 22 以內，是 retreat_threat 在集合期間偏高的可能原因；兩輪都沒有拆分「集合段的 retreat_threat」。

### 根因 5（中）：量測設計——主要指標是內生分母的執行計數器，自然對局樣本量不足以偵測改善；開發 Seeds 的改善沒有重現（TD-TAC-54）

- **證據**：
  - 主要判定的差值區間 [−0.164, +0.109]（n＝96 對 101，`R2/S2A_R2_RESULTS.md` §5.1）；生涯單層 n＝36 對 42。
  - TD-TAC-54：dev5 生涯 G1 0.52 對 0.43 → 正式 0.36 對 0.38（`MOBA_技術債務與Roadmap.md:667`；`R2/S2A_R2_RISKS.md` §4）。
  - 第一輪 dev4 的生涯 B 只有 21 次雙人出發（`R1/S2A_RESULTS.md` §4.3）。
  - 第二輪的 path 修正是依單一 Seed 145403 的逐 tick trace 設計的（`R2/S2A_R2_DESIGN.md` §1.2），它鎖定的失敗類別在正式資料裡本來就很少（§4 L38）。
- **推論（為什麼沒重現）**：
  1. 開發樣本每格只有 10～40 次雙人出發，點估計的雜訊遠大於修正鎖定的效果；
  2. 修正是看過那批 Seeds 的 trace 才挑的，在同一批 Seeds 上當然會改善，換了 Seeds 就回歸平均；
  3. G1 的分母受出發條件影響，dev 和正式的出發組成不同。
- **影響的指標**：兩輪的 G1 結論都只能是 FAIL 或 INC，沒辦法證明 IMPROVED。

### 根因 6（中，判準層面）：絕對門檻連基準都通不過，候選的「絕對品質」結構上不可能 PASS

- **證據**：
  - S2-C 所有臂都 FAIL，連 v1.3 也是（TD-TAC-53；`R2/S2A_R2_RESULTS.md` §3）。原因是 N 類模板本來就不入侵。
  - 工具層 S5 v1.3 陣亡上界 +1.409（門檻 ≤ +1.0）；生涯 S5 第一輪 FAIL、第二輪 PASS（TD-TAC-29／47）。
- **影響的指標**：結論 ①「絕對品質」和 ④「正式發布」。
- **注意**：Owner 規定 S5-abs 不得放寬（`R2/Sprint2A結案決策.md` §1 決策 3）⇒ 這條根因只能靠「依意圖分類」與「主要產品指標改用結果面」處理，不能靠放寬門檻。

---

## 5. Node／Chrome 分歧（TD-TAC-56）對 2A 結論的影響

- **根因**：sin／cos／atan2／acos 在 Node 24 與 Chrome 157 上差 1 ulp。反事實驗證 3／3 逐 tick 相同（`R2/模擬一致性診斷_Node與Chrome.md` §0、§2.4）。
- **影響範圍**：
  - 正式統計全在 Node 上跑，Node 本身是決定性的（`R2/S2A_R2_RESULTS.md` §8.3 L178）。
  - 分歧對紅藍對稱，放不放大取決於 Seed、不取決於變體，連 v1.3 都會翻轉（L176–L177；142227 v1.3 勝方翻轉）。
  - ⇒ **2A 的統計判定（G1、S2-A、NI、L1）在 Node 版的比賽裡是成立的**。受影響的是「這些數字代表瀏覽器裡的比賽」這個延伸解讀，以及瀏覽器開發情境（A、B 結局不同，改用 146045／146065）。
- **det.v2 現況**：
  - C1 在 det 核心下，Sprint 2A 的 4 個舊分歧案例全部逐 tick 相同（`MAIN:review/tactic-book-3a/deterministic-math-c1/C1_結果.md:116-123`）。
  - v26：Chrome／Firefox／WebKit 各 80／80 與 Node 逐 tick相同（`MAIN:review/moba-v26-readiness/03_驗收結果.md` §3）。
  - v20～v24 規則集照舊會分歧，這是刻意保留的（`C1_結果.md:164`）。

**需要在 det.v2（career.v26）上重驗的**

1. **所有數字**：G1 研究基準 0.427／0.455、S2-A、S2-C、S5、S6、結束原因分佈。det 核心讓結果「從最後一位開始改變，所以要新版號與新統計」（`R2/模擬一致性診斷_Node與Chrome.md` §4 L127）。v26 對照組同 seed 的整場長度與勝方都不同（`03_驗收結果.md` §2 L66：career.v24 1,852 tick 藍勝 → career.v26 2,306 tick 紅勝）。
2. **belief15 表（S16，AUC 0.741）與 successP／econK**：都是在 v24 原生核心上校準的。**推論**：在 v26 上要重新檢查校準度，否則根因 2 的分析基礎會偏掉。
3. **瀏覽器情境證據**：之前只能用「結局恰好相同」的 Seed。v26 上可以改用任何 Seed，Node＝瀏覽器。

**在 det.v2 下大概仍然成立的（機制層面；推論，需要重驗確認）**

- 真值 `lost_race` 是程式結構（`LogicEngine.js:1467`），和數學核心無關。
- 「legal 讓失敗換標籤、不減少失敗」是設計上必然的結果。
- 「集合後流程可靠」、「集合點在視野內」都是常數與幾何層面的事。
- D 透過 EV 起作用的耦合（`tacticExecV24.js:560-562`）也是。

**對 v26 文件的更正提醒**

`MAIN:review/moba-v26-readiness/04_啟用評估.md:130`、`:136` 說「上一輪 2A 的調參在瀏覽器重現不了（TD-TAC-56）」、「det.v2 已經把上一輪失敗的根因（Node／瀏覽器分歧）拿掉了」。依 2A 自己的證據，**兩輪失敗都是 Node 正式統計本身沒有改善**（`R2/S2A_R2_RESULTS.md` §0、§5），TD-TAC-56 只影響瀏覽器的重現。det.v2 移除的是「驗證上的阻擋」，不是「2A 的失敗根因」。主對話寫事前契約時不宜沿用那句話。

---

## 6. v3.1 戰術驗收契約：實作內容與缺口

### 6.1 `MAIN:tools/lib/tactic_acceptance_v31.mjs` 實際檢查什麼

| 規則 | 實作 | 門檻／參數 | 出處 |
|---|---|---|---|
| 版本與狀態 | `tactic-acceptance.v3.1-draft`、`tacticIntentTable.v1`（只是字串常數）、`ENABLED = false` | — | `:27-29` |
| 計數單位 | 一場比賽的一邊（side-match），每個只分類一次；重複就丟錯 | — | `:7`、`:50-58` |
| 分類 `intentClassOf(posture)` | null／undefined ⇒ N；auto／conservative ⇒ T；aggressive／allin ⇒ A；未知傾向丟錯 | **依引擎的 `postureOf`（invadeChance ≥ 0.7 auto、≥ 0.3 conservative）** | `:8-13`、`:39-47` |
| 區間方法 | Seed 叢集 bootstrap（同一個 Seed 的 side-match 一起重抽），2000 次，PRNG seed 20261123，95% | — | `:35`、`:61-71` |
| 樣本下限 | 該類別 side-match < 100 ⇒ INCONCLUSIVE | `minSides: 100` | `:34`、`:84` |
| N 類活躍度 | C1 上界 ≤ 0.30 ⇒ PASS；下界 > 0.30 ⇒ FAIL；其他 INC；沒有下限 | `N.c1Max 0.30` | `:31`、`:86-89` |
| T 類活躍度 | C1 區間完全在 [0.30, 1.5] 內，**而且** C2 下界 ≥ 1/3（兩條都要 PASS，任一 FAIL 就 FAIL） | `T: c1Min 0.30, c1Max 1.5, c2Min 1/3` | `:32`、`:90-91` |
| A 類活躍度 | C1 在 [0.6, 1.5]、C2 ≥ 0.5 | `A: 0.6, 1.5, 0.5` | `:33` |
| S5-abs（正式） | 對 off 配對差：被塔擊殺上界 ≤ +0.3 **且** 陣亡上界 ≤ +1.0 ⇒ PASS，否則 FAIL。沒有 INC，也沒有樣本下限 | `S5abs` | `:36`、`:95-100` |
| S5-rel（只供研發審查） | 對 v1.3：陣亡上界 < +0.5 為 NI、下界 > +0.5 為 WORSE；被塔擊殺邊界 +0.15；營地下界 > −0.5 為 NI。標記 `researchOnly: true`、`formalRelease: false` | `S5rel` | `:37`、`:103-112` |
| 總結 `judgeContract` | 出現的類別的活躍度判定＋S5-abs ⇒ `absoluteQuality`（任一 FAIL 就 FAIL，全部 PASS 才 PASS） | — | `:115-123` |

自我測試 `MAIN:tools/check_tactic_acceptance_v31.mjs` V1～V10 只用合成資料（`:6-11`）。V10 檢查 src 沒有任何檔案引用判定工具（`:83-86`）。v26 A 項實跑結果 10／10（`03_驗收結果.md` §1 L43）。

### 6.2 與 r2 草案（`R2/新版戰術驗收契約草案.md`，v3）的差異

| 面向 | r2 草案 v3 | v3.1 文件（`MAIN:review/tactic-book-3a/deterministic-math-c1/新版戰術驗收契約草案.md`） | v3.1 實作 |
|---|---|---|---|
| 分類依據 | 模板宣告欄位 `lanePlan.jungle`、`invadeWithMid`；**明文「不用數值門檻切」**（§2 L27） | 同 v3（§2） | **改用 invadeChance 數值門檻的 posture**（`:8`）。**推論**：目前模板的分類結果一致（m6 0.35、m7 0.80 ⇒ T；N 類都 < 0.3），但未來模板若是「中路跟進＋低 invadeChance」，會被分成 N，與草案不同 |
| T-C2 | 只報（§3.1） | 改成判準 ≥ 1/3（§3） | 有實作 |
| 分類表 | 要帶版本並跟 `MOBA_TACTIC_VERSION` 一起登記 | 另外要附 v2 模板的完整清單 | 只有版本字串，沒有表、沒有模板清單 |
| 檔名 | `tactic_acceptance_v3.mjs`（§6） | 同左（§6 第 2 點） | `tactic_acceptance_v31.mjs` |

### 6.3 草案有、v3.1 沒有實作的條款

1. **S2-A 到營地率**（T／A 類用 `judgePath`：出發 ≥ 60、下界 ≥ 0.65）：r2 §3.2、v3.1 §5 ①。
2. **S6 對 off**（營地下界 ≥ −1.0）、**X1**、**E7／E2／E3**：r2 §3.4。
3. **`absoluteQuality` 只算活躍度＋S5-abs**，草案的 ① 還要求 S2-A 和 S6（v3.1 §5 ①）⇒ 現在的實作會把應該 FAIL 或 INC 的情況判得過寬。
4. **L1 合法資訊**：v3.1 §5 ③ 的條件。
5. **結論 ②③④**：研發審查的整體判定、Owner 產品審查資格（「S5-abs 沒有候選 FAIL 而基準 PASS」＋「登記的主要產品指標 IMPROVED」）、正式發布（＋跨環境一致性 Gate）。`judgeS5Rel` 只是單項函式。
6. **只報的診斷欄位**：「基準同樣 FAIL」旗標、每 10 分鐘陣亡的配對差（TD-TAC-29）、依類別分開報 S5（N 類退步是比較嚴重的訊號）。實作的 `s5AbsPairs` 不分類別（r2 §3.3、v3.1 §4）。
7. **「主要產品指標」完全沒有定義**：草案只說「登記時寫明」。⇒ **Recovery 的事前契約必須自己補上，而且應該是結果指標**（§3）。
8. **一般生涯驗收與開發情境的分界**：r2 §5，不是程式能做的事，要寫進登記。

**推論（實作行為的注意點）**：

- S5-abs 沒有樣本下限，樣本小時區間寬就直接判 FAIL。
- N 類的 side-match 在 adaptive 執行下根本不評估入侵（`tacticExecV24.js:709`），所以 N-C1 幾乎一定 PASS，**N 類活躍度只能抓到其他入侵路徑**（例如 v22 的開局入侵、中路跟進）。

### 6.4 Owner 結案決策裡「之後不准再做」的限制（`R2/Sprint2A結案決策.md`）

1. 任何 v1.5*／v1.6* 值都不得成為 v24 正式 `tacticExec`；v1.6 不核准併入正式版本；不得破壞 v1.3 與 v20～v23 的可重現性（§1 決策 1、§3 不採用）。
2. **停止第三輪雙人集合調參**（存活信念、出發條件、等待時間等）（§1 決策 2、§3）。
   - v26 `04_啟用評估.md:138` 也寫明：要開 Recovery，需要新的 Owner 決定與新的事前契約。
3. 不得用強迫入侵、延後撤退、強制隊友留下來提高 G1（§3；另見 `R2/S2A_R2_DESIGN.md` §3 L31「不得強制隊友留下」）。
4. 不得用新契約對既有資料重算，也不得「試算」（§3；r2 草案開頭；v3.1 §0）。
5. 不得把 G1 0.36～0.47 寫成「產品品質達標」（§4）。
6. 不得拿瀏覽器的開發情境當一般生涯驗收（§4）。
7. 不得在 TD-TAC-56 處理前，用「瀏覽器重現了 Node 的結局」當正確性證據（§4）。v26 已經處理，但只限 det 規則集。
8. S5-abs 原絕對門檻不得放寬；歷史 FAIL 不得改判（§1 決策 3）。
9. Sprint 2B 暫緩（§1 決策 4）。
10. 第一輪的授權限制（仍建議沿用）：
    - 放寬 C 的距離上限＝強迫出發，禁止（`R1/S2A_RESULTS.md` §3 L182）；
    - 第一輪不重新校準入侵經濟（econK、時間價值、拒絕收益、成功率表）（`R1/S2A_DESIGN.md` §1）；
    - 每輪最多兩輪局部修正（`R2/S2A_R2_RESULTS.md` §6）。

---

## 7. v1.6 的程式變更與可重用性

### 7.1 變更清單（DIFF `--stat`：7 檔，+573／−36）

| 檔案 | hunk（新檔行號） | 行為變更 |
|---|---|---|
| `src/LogicEngine.js`（+18／−2） | `@@ +50`（import `respawnStep`）、`@@ +427,11`（`_tacExecV24` 認得 6 個新值）、`@@ +1420,8`（被圍門檻改讀 `I.abortFoes ?? 2`）、`@@ +7131,10`（帶 `respawnAt` 或 `legal16` 時先問 `respawnStep`）、`@@ +7957,8`（快照加 `tacticEvents` 最後 16 筆） | 只有 2A 候選值才走得到 |
| `src/battle/moba/tactics/tacticExecV24.js`（+471） | `@@ +147,87`：`TACTIC_EXEC_V24_5`（B／C／D 常數、belief 表）、`_PARTS`、`_V24_6`、`belief15`、`tacEvent` | 候選常數與事件紀錄 |
| 同上 | `@@ +245,20` | `createTacticExecState` 依旗標開 `duo`／`respawn`／`bel15`／`legal16`／`path16` 與觀測器 |
| 同上 | `@@ +453,20` | `laneEmergencyOf`：合法版叫回（塔正在打英雄，或看得見塔旁的敵人） |
| 同上 | `@@ +538,19`、`@@ +563,61` | `evaluateInvade`：C 的重生目標、等待上限、依「可開打時間」排序、只記錄的漏斗 |
| 同上 | `@@ +688,9`、`@@ +698,11` | `econ12`：`extraSec` 算進往返時間；D 臂改用 `belief15`；B 臂 2 人用單人成功率 |
| 同上 | `@@ +731,14`、`@@ +753,71` | `evaluateParty11` 的 duo 分支、`routePath`、`stagePoint`、`partnerPick15` |
| 同上 | `@@ +825,12`、`@@ +838,129` | `startInvade`（入侵窗延長、legal 旗標、事件）、`respawnStep`、`legalApproach16`、`towerDisks16`／`segHitsDisk16`／`pathStep16` |
| 同上 | `@@ +1029,31` | 帶隊者結束時隊友 `cover`；`duo_arrive` 事件 |
| 同上 | `@@ +1067,12`、`@@ +1112,9` | `invadeGuard` 的 `abortFoes = 3`；集合或等重生期間暫停 stuck 計時 |
| 同上 | `@@ +1142,7`、`@@ +1168,42` | `invadeLead` → `gatherLead15`（集合、逾時、放隊友回去；v1.6 另記 `held`） |
| 同上 | `@@ +1222,14`、`@@ +1237,23` | `partnerStep`：掩護、duo 臂用合法 `lane_emergency`、集合段與前進段的移動目標 |
| `src/battle/battleEvents.js`（+42） | `@@ +18,41`、`@@ +159,16` | `TACTIC_REASON_ZH`、`tacticEventText`；`TACTIC` 時間軸事件（只在快照有 `tacticEvents` 時） |
| `src/battle/ui/BattleTimeline.jsx`（1 行） | `@@ +23` | 加 `TACTIC: "🧭"` 圖示 |
| `src/platform/contracts/matchRuleset.js` | `@@ +101,16` | `TACTIC_EXECS` 與 `TACTIC_EXEC_RELEASE_FLAG` 加 6 個值 |
| `src/platform/contracts/simulationVersion.js` | `@@ +714,12` | **`"moba-sim.v24"` 改成 `d62fe0f198a222da`** |
| `tools/lib/mobaCandidateRegistry.mjs`（新） | `@@ +1,60` | v24 候選的版本化登記（給快照 Gate 用的 baseline／candidate／unregistered 三種模式） |

### 7.2 在新主線（含 v26）上的可重用性

**可以重用的（以邏輯或設計移植，不是直接套 diff）**

- `legalApproach16`：資訊公平修正，L1 已有正式證據。Owner 決策 1 要求「未來要用必須以新的語意版本重新登記」（`R2/Sprint2A結案決策.md` §2.2 L39）。
- `tacticEvents` → `battleEvents.tacticEventText` → `BattleTimeline` 的 🧭 事件。純呈現，不涉及數學核心；瀏覽器實測 A～H 正常（`R2/S2A_R2_RESULTS.md` §8.2）。
- `partnerPick15`／`stagePoint`／`gatherLead15`／`cover`：集合後流程有證據可靠（G2／G3／G5 PASS），可以當骨架。但 `stageD` 的幾何是根因 3，要重新設計。
- 合法的 `laneEmergencyOf`：移除了隱藏資訊依賴。
- `mobaCandidateRegistry.mjs` 的版本化登記做法：C1 已記成 TD-TAC-60，「Sprint 2A 分支有這個做法但沒整合到 main」（`C1_結果.md:168`）。
- 診斷工具 `diag_duo_gather_v24.mjs`、`trace_duo_v24.mjs`（在 `tools/owner_preview/`，不在本次 diff 範圍內，結案文件列為保留，§3）。

**和 C1／C2 決定性核心衝突、必須改寫的**

1. **數學呼叫**：
   - 分支的 `dist` 是 `Math.hypot`（diff L143 的上下文）；主線已改成 `simMathContext.hypot`（`MAIN:…/tacticExecV24.js:19-22`）。
   - v1.6 新增的原生 `Math.hypot`：`startInvade` 的等待位置（diff L519）、`legalApproach16`（L595）、`segHitsDisk16`（L618）、`partnerStep` 前進段（L783）。
   - 這些會直接讓 `MAIN:tools/check_c2_isolation.mjs` I6 紅：它的靜態掃描規定 `Math.hypot` 只能出現在 simMathContext 和 gameData（`:17`、`:134-137`）。I7 的動態檢查也規定 v26 對局 tick 期間原生 hypot 呼叫數為 0（`:19`、`:153`）。
   - ⇒ 都要改用核心的 `hypot`。
2. **語意版本與指紋**：
   - v1.6 把 `moba-sim.v24` 指紋改成候選值；主線的 v24 是凍結的 `9727c0b4ae8beb3d`，另外有 v25 `15a8c67f…`、v26 `360474218ca774b9`（`MAIN:src/platform/contracts/simulationVersion.js:729-734`）。
   - C1／C2 驗收要求 v20～v24 的指紋登記值不動（`C1_結果.md:14`）。
   - ⇒ 候選不能再掛在 v24 名下，要在 career.v26（＝career.v24＋det.v2，tacticExec 仍是 `adaptive.v1.3`，`MAIN:src/platform/contracts/matchRuleset.js:185`、`:198-211`）之上開**新的版本與規則集**。
3. **`TACTIC_EXECS` 清單**：主線仍只有 5 個值（`matchRuleset.js:104`）。直接把 v1.5／v1.6 加進去等於改 v24 的語意檔，同樣要走新版本。
4. **`LogicEngine.js` 的 hunk**：
   - 行號已經位移（主線 `_tacExecV24` 在 `:468`、`tacInvadeLeadV24` 呼叫在 `:7182`、`_invadeStepV2` 在 `:1452-1482`），要手動 rebase。
   - **推論**：LogicEngine 是語意檔，改動會讓 v24／v25／v26 的指紋 Gate 全部紅，要依 TD-TAC-60 決定的做法重新登記。
5. **`pathStep16` 用的 `lineWalkable`、`findPath`**：主線有這兩個函式（`MAIN:src/battle/moba/nav/mobaNavigation.js:506`、`:804`）。它們在 det.v2 下是否依核心計算，本次沒有讀到函式內容 ⇒ **未驗證**。
6. **校準資料**：belief15 表和 successP 是在 v24 原生核心上量的（S16），det.v2 下的校準度**未驗證**（推論，§5）。

---

## 8. 七題核對

| 題 | 狀態 | 主要出處 |
|---|---|---|
| 1 雙人機制、指標定義、各輪數字 | 已答 | §1；DIFF hunk；`S2A_REGISTRATION.md` §4.2；兩輪 RESULTS §1.2／§5.1 |
| 2 觸發條件、結果分佈 | 已答（**部分找不到**：正式資料的整體 `declined` 分佈） | §2；主線 `tacticExecV24.js:153-158, 429-615, 709`；r2 判讀 JSON |
| 3 指標分類（結果 vs 執行計數器） | 已答 | §3 |
| 4 根因 3～6 條 | 已答（6 條） | §4 |
| 5 Node／Chrome 的影響 | 已答 | §5；`模擬一致性診斷_Node與Chrome.md`；`C1_結果.md`；`03_驗收結果.md` |
| 6 v3.1 實作 vs 草案、Owner 限制 | 已答 | §6；`tactic_acceptance_v31.mjs:27-123`；兩份草案；`Sprint2A結案決策.md` |
| 7 v1.6 程式變更與可重用性 | 已答（`lineWalkable` 的核心相依**未驗證**） | §7；DIFF；`check_c2_isolation.mjs:17,134-153` |

讀過的檔（26 個）：

- R1：BASELINE、DESIGN、REGISTRATION、RESULTS、RISKS
- R2：DESIGN、REGISTRATION、RESULTS、RISKS、HANDOFF、結案決策、契約草案、模擬一致性診斷；`S2A_R2_formal_judge.json`（用 node 抽欄位）
- `MOBA_技術債務與Roadmap.md`（L612–L673）
- DIFF
- 主線：`tacticExecV24.js`、`LogicEngine.js`（L1440–L1489）、`tactic_acceptance_v31.mjs`、`check_tactic_acceptance_v31.mjs`、v3.1 契約草案、`C1_結果.md`（grep）、`v24_自適應戰術執行_設計.md`（L452–L505）、v26 `03`、v26 `04`（L120–L153）、`check_c2_isolation.mjs`（grep）

沒讀的：`S2A_HANDOFF.md`（只 grep）、`S2A_TOOLING.md`、`S2B_DRAFT_3to4.md`、第一輪 `S2A_formal_judge.json`、`下一階段開發規格_模擬一致性.md`。
