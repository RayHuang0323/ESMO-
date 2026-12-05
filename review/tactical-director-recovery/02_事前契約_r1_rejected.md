# MOBA Tactical Director Recovery：事前契約（r1）

- 日期：2026-12-05。這份契約在任何候選程式寫成之前登記。
- 授權：Owner 2026-12-05 的長任務指令。各階段不必逐一核准，最後停在 Owner Review。
- 不做的事：
  - 不 push、不 deploy，正式旗標全部維持 false。
  - 不開 C3、不開第四輪入侵研究、不開始 Sprint 2B、不擴大 Release Engineering 工具。
  - 不重調任何已淘汰的候選（adaptive.v1.5／v1.6／v2.0-c1／c2、F″）。
  - 不改 v20～v27 任何規則集的物件，不重錄任何歷史 Golden（包含 TD-61）。
  - 不放寬 G-A8，也不重新判定 G-A8。不做紅藍數值補償。
  - 不改 Codex 的工作區、英雄 GLB、動畫、美術、VFX。

## 1. 目標

讓 AI 隊伍的決策**像一支有計畫的隊伍**：
- 任務有優先序，有共同的價值基準（TD-TAC-70）。
- 出發後會承諾，情況變了會取消。
- 不在對線與推進之間無意義地來回。
- 只用合法資訊做決策。
- 玩家選的戰術能產生看得出來的行為差異。

同時修好復活技能的核心缺口，並讓戰術書與 AI 教練真正可以給玩家使用。

## 2. 版本策略

### 2.1 新候選 `moba-sim.v28`

`career.v28`／`balanceTool.v28` 從 `career.v27`／`balanceTool.v27` 逐欄衍生，只多下面三個層值：

| 層 | 值 | 內容 |
|---|---|---|
| `teamDecision`（新） | `"td.v1"` | Phase 2 的團隊決策（§3） |
| `taskCommit`（既有） | `"v19push"` | 推進也承諾（TD-TAC-03） |
| `heroRevive`（新） | `"v1"` | 英雄死亡時記錄 `deathAt`，復活技能檢查施放距離（Phase 4） |

- 正式旗標 `mobaTeamDecisionV28` 預設 **false**。只有在 V21～V24、V26、V27 也全開時才解析到 `career.v28`。任何其他組合的輸出都和今天逐字相同。
- 新的語意檔（`teamDecisionV28.js`）加進 `SIMULATION_SEMANTICS_FILES`，並在 `moba-sim.v28` 登記新指紋。v20～v27 的指紋值都不改。
- 引擎內的新行為一律由 `configureMatch` 收到的層值開啟。缺少層值時，v20～v27 走的路徑**逐位元不變**。這一點由 §6.4 的 Golden 與等價 Gate 證明。

### 2.2 繼承下來的阻擋（照實保留）

v28 建在 v27 之上，所以繼承 v26 的效能 NO-GO（快速完成 ×1.227）與 v27 的 PB-2 FAIL。**這一輪不處理效能。** 因此本輪的 GO／NO-GO 分成兩層：
- **v28 戰術候選資格**：本契約 §6 判定。
- **正式啟用**：本輪一定是 NO-GO，原因是繼承的效能阻擋，加上 G-A8、Challenge 側偏、TD-61 這些另案。

## 3. Phase 2：Team Decision td.v1（最小可行架構，不重寫）

新模組 `src/battle/moba/tactics/teamDecisionV28.js`，只放純函式。引擎只在 `this._tdV28` 為真時呼叫它。

### 3.1 共同價值基準（TD-TAC-70）

每個「離開目前崗位」的任務，都用同一個式子估值，單位是金幣當量：

```
value = gain × P(success | 合法資訊)
        − time cost（離開期間原本崗位的收入：兵線或自家野怪）
        − own-resource loss（離開期間會被搶走或錯過的自家資源）
        − risk（預估陣亡機率 × 陣亡成本）
```

- 收入率、營地價值、陣亡成本**都從引擎既有的經濟常數推導**（兵與營地的金幣、重生時間）。不是自由調參的係數。
- 本輪接上的任務有三個：
  1. 打野的 gank 出發。
  2. 輔助的遊走出發。
  3. 打野「回自家野區 vs 留在外面」的比較。
- **不改入侵的評估**（不開第四輪入侵研究）。入侵仍是 adaptive.v1.3 原樣，但它的出發會記進同一本決策帳，讓賽後分析看得到。

### 3.2 承諾與取消

gank 出發後，承諾到下面任一條件成立為止，並記下原因：
- `arrived_contact`：和目標接觸。
- `lost_vision`：目標連續 3 秒以上不在我方視野。
- `target_safe`：目標回到自家塔的射程內，而且我方沒有能越塔的條件。
- `outnumbered`：看得見的敵人數 > 我方人數＋1。
- `ally_gone`：同路的隊友陣亡或離線。
- `value_drop`：重新估值低於取消門檻。這個門檻有遲滯：出發門檻 0，取消門檻是 −0.25 × gain。
- `timeout`：沿用原本的 9 秒窗。

取消後，打野回到農野或下一個任務。在 recheck 秒數之內，不會因為同一個原因再出發。

推進承諾開啟 `taskCommit "v19push"`。

### 3.3 能力、角色、風格、情境

- **能力**：P(success) 使用既有的能力修正（`_mod(p)`：gank 視窗、遊走判斷）。
- **角色**：只有打野與輔助有出發型任務。
- **風格**：風險權重 = `_riskV19(p)`（個性），乘上戰術的 riskTolerance。
- **情境**：時期由 Director 的 phase 決定，人數與血量只用看得見的資訊。

### 3.4 合法資訊

- 新程式只能透過 `_seenV20` 讀敵人，再加上 `tdV28.lastSeen`（看見當下才寫入的記憶）。
- 量測時用一個斷言掛勾檢查：新程式讀到的敵方實體，當下必須是看得見的，或者來自記憶。違規次數必須是 0（指標 L1）。
- 既有的 18 處全知讀取不在本輪修，照實列為債務（TD-TAC-06）。

### 3.5 決策帳 `tdLedger`

快照與 BattleResult 多一個欄位，只在 v28 層存在。內容是每一方的：
- 出發、拒絕（附原因）、取消（附原因）、接觸、擊殺次數
- 推進承諾
- 自家營地清除數

賽後分析只用這本帳和既有的事件。

## 4. Phase 3：戰術書與 AI 教練

1. **戰術真的有差**：v28 讓三個維度改由價值模型消費。
   - `jungle.tempo`：調整 gank 的 gain 權重。
   - `risk.tolerance`：調整風險權重。
   - `lanePlan.jungle`（farm 或 gank）：調整自家資源權重。

   每個維度在新 seeds 上做紅藍兩方的重現檢驗（§6.2 D 類）。不通過的選項，在 v28 戰術書上標成「效果未證實」。不能假裝有效，也不放大係數。
2. **AI 教練給玩家建議**：新增純函式 `coachAdviceV28`。
   - 輸入只有合法資訊：
     - 我方選手的能力與定位、我方英雄池；
     - 對手的公開資訊：隊伍風格、教練模板名稱。這些在 v21 的情報面板已經公開。
   - 輸出：推薦的模板或選項，**每一條都附上它依據的數字**。
   - 決定性：同樣的輸入一定得到同樣的建議。
   - 只在 v28 的戰術書顯示（旗標關閉時不出現）。
3. **賽後戰術分析**：BattleEndScreen 新增「戰術執行分析」區塊，只在 v28 有 `tdLedger` 時顯示。每個數字都要能追到帳或事件。
4. **呈現層 bug**：修正 `BattleEndScreen.jsx:286` 寫死的對手戰術，改顯示實際的紅方模板。這是正式版會看到的文字，屬於純呈現修正。

## 5. Phase 4：復活與 Codex 協作

- `heroRevive "v1"` 的內容：
  - 英雄初始化時 `deathAt: null`。
  - `_resolveKill` 寫入 `foe.deathAt = this.t`。
  - 自然重生時清除 `deathAt`。
  - 復活技能檢查 `rule.range`（施放者到屍體位置的距離）。
- 只在 v28 層開啟。不帶這個層的路徑逐位元不變。
- 單元檢驗：
  - 正常死亡會寫入。
  - 2 秒與 6 秒窗的兩端。
  - 多人同時死亡時的排序。
  - 超出距離時不施放。
  - 自然重生後已清除。
  - 不帶這個層時，與 v27 逐 tick 相同。
  - 舊的 Replay 可以讀。
- 交接文件：技能、死亡、復活、狀態、Replay 的共同契約，寫給 Codex。**唯讀**參考 Codex 的工作區。

## 6. 量化門檻（候選凍結前登記，之後不得修改）

### 6.1 量測方法

- 量測工具：新的 `tools/tdr/td_measure.mjs`，只讀不寫。
  - 和 s2ar 量測工具一樣，掛勾都是不可列舉的屬性，而且每一個都原樣呼叫原函式。
  - 自我測試 `check_td_measure` 要證明：掛上量測與不掛量測，逐 tick 的 stateDigest 完全相同。
- 兩臂：A＝`career.v27`（基準），B＝`career.v28`（候選）。兩臂用同一組 seeds、同樣的輸入。
- **Career 層（真實 Career 設定）**：
  - 用 `prepareLiveMatch` 建局，藍方玩家能力分 low／mid／high 三檔。
  - 藍方模板輪替 `std`、`classic.m7`、`classic.m8`、`classic.m4`（以 seed 決定）。
  - 紅方是 AI 隊伍加 AI 教練（aiCoachV1）。
  - 指標兩方都量，判定以**兩方合計**為準。
- **工具層（紅藍）**：`balanceTool.v27`／`v28`，雙方都是 std，逐 seed 換邊（同一個 seed 跑 STANDARD 與 SWAPPED）。
- 信賴區間：以 seed 為單位的配對差，bootstrap 95%（10,000 次，固定 rng 種子 20261205）。

### 6.2 指標與門檻

**P 類：主要指標（全部 IMPROVED 才算候選成立）**

| ID | 定義 | 門檻 |
|---|---|---|
| P1 來回 | 每英雄分鐘的「對線 → 推進 → 對線」或「推進 → 對線 → 推進」，中段 < 6 秒 | B/A 點估計 ≤ 0.70，而且上界 < 0.85 |
| P2 gank 接觸率 | gank 出發後 12 秒內，打野和 gank 路的敵方英雄互有傷害，或出現擊殺／助攻，佔所有 gank 出發的比例 | B − A ≥ +8pp，而且下界 > 0 |
| P3 無效 gank 時間 | 每場 gank 窗內沒有接觸的秒數 | B/A 點估計 ≤ 0.75，而且上界 < 0.90 |

**G 類：守門指標（任一 WORSE 或 INCONCLUSIVE，候選就不成立）**

| ID | 定義 | 門檻 |
|---|---|---|
| G1 自家營地（TD-TAC-70） | 每場每方的自家營地清除數 | B − A 下界 > −0.5 |
| G2 陣亡 | 每場每方陣亡數 | B − A 上界 < +0.5 |
| G3 被塔擊殺 | 每場每方被塔擊殺數 | B − A 上界 < +0.15 |
| G4 比賽完成 | 在 3,000 秒內結束的比例 | B ≥ A − 1pp |
| G5 比賽時長 | 中位數 | B/A 在 [0.90, 1.10] |
| G6 玩家勝率 | 藍方（玩家）對 AI 的勝率，Career 層 | \|B − A\| ≤ 5pp。確保沒有偷偷增強或削弱玩家 |
| L1 合法資訊 | 新程式讀到看不見的敵人的次數 | 必須 = 0 |
| G7 紅藍 | 工具層的兩欄：\|藍方勝率 − 50%\| 的變化、藍方勝率的變化 | 兩欄的 \|B − A\| 都 ≤ 2pp，而且 B 的 \|藍方勝率 − 50%\| 的 95% 上界 ≤ A 的點估計 + 3pp |

**D 類：戰術差異（Phase 3，在 v28 上量）**

| 維度 | 對照 | 目標行為 |
|---|---|---|
| D1 `jungle.tempo` | fast 對 slow | 每場 gank 出發數 |
| D2 `risk.tolerance` | bold 對 cautious | 每場出發被拒絕次數，以及每場陣亡數 |
| D3 `lanePlan.jungle` | gank 對 farm | 每場自家營地清除數，以及 gank 出發數 |

- 判準沿用 Owner 的重現規則：在新 seeds 上，紅方和藍方各做一次，方向一致，z ≥ 3，而且 \|Δ\| ≥ 5%（相對值）。
- 不通過的選項照實標示，不算候選失敗（候選資格只看 P、G 類）。

**K 類：復活（Phase 4）**

- 單元檢驗全過。
- 在帶有 shengguang 或 shiguang 的固定陣容裡，v28 下這兩個技能會施放：40 場裡施放次數 > 0。
- 不帶 `heroRevive` 層時，與 v27 逐 tick 相同。

### 6.3 Seeds（全部是新範圍）

2026-12-05 掃描過 repo 與 `C:\Users\ifikn\esmo-measure` 的 json／jsonl，`52xxxx`～`54xxxx` 的 seed 欄位是 0 筆。

| 用途 | 範圍 | 數量 | 何時可以用 |
|---|---|---|---|
| 開發與探索 | 521001～521999 奇數 | 500 | 開發期，包含修正輪 |
| 正式：P／G 類（Career） | 531001～531599 奇數 | 300 seeds × 3 檔能力 × 2 臂 | 候選凍結之後，只跑一次 |
| 正式：G7 紅藍（工具） | 535001～535799 奇數 | 400 seeds × 換邊 2 × 2 臂 | 候選凍結之後，只跑一次 |
| 正式：D 類 | 537001～537399 奇數 | 200 seeds × 2 方 × 2 選項 | 候選凍結之後，只跑一次 |
| 正式：K 類 | 539001～539079 奇數 | 40 | 候選凍結之後 |

- 正式 seeds 在候選凍結（§7 的 F0）之前，不得以任何形式執行。冒煙測試一律用開發 seeds。
- 開發期選修正方向，**只能看開發 seeds 的結果**。

### 6.4 不得回歸（凍結後一次跑完，單線）

- 歷史與版本：
  - `golden_hist --check`（v20～v26）、`check_match_golden_v21a`、`check_perf_equiv`（v27）
  - `check_v27_skeleton`、`check_simulation_version_gate`、`check_layer_isolation_v21`／`v24`
  - `check_match_setup_3a`、`check_tactical_director_3c`、`check_tactic_exec_v24`
  - `check_det_hypot_c2`、`check_c2_v25_golden`、`check_v26r_golden`
- 存檔與 Replay：
  - `check_save_bundle_b1b`、`check_save_hardening_b1c`、`check_bp9_commit_p0a`、`check_s2ar_resume_guard`
  - 和 Replay 契約相關的現役 Gate
- 現役：
  - `npm run build`、`regress`、`regress2`
  - `verify.mjs` 的現役段
- 決定性：
  - v28 同一個 seed 跑兩次，逐 tick 的 stateDigest 相同（10 seeds）。
  - 新程式只用 `simMathContext` 的數學函式（Gate 掃原始碼：新檔不得出現 `Math.hypot`、`Math.sin`、`Math.cos`、`Math.atan2`、`Math.pow`）。
  - 四引擎比對：如果現有工具能以單一指令對 v28 跑，就跑。不能的話照實標 NOT_RUN，並列為技術債。
- 已知紅（不算回歸）：
  - `check_career_golden_v21` 3/5（TD-61）
  - `check_challenge_golden_v21` 5/6
  - `check_tactic_truth_3a` T2（真實性表過期）
  - `experience26` §17、`runtime29` §29

## 7. 流程、輪數與停止條件

1. **D0**：先實作 v28 的骨架：三個層值都存在，但 `td.v1` 還是空殼。證明這時 v28 與 v27 的差別只來自 v19push 與 heroRevive，而且 v20～v27 全部不變。
2. **D1**：實作 td.v1，在開發 seeds 上量，最多 **2 輪**修正（r1、r2）。
   - 修正只能改 bug、合規問題或明顯違反設計意圖的地方。
   - 不得針對門檻調常數。
   - 每輪修了什麼、為什麼，都寫進執行紀錄。
3. **F0 凍結**：commit 候選，包含所有文件與計畫檔。登記 SHA 與 v28 指紋。之後 `src/` 不得再改。
4. **F1 正式量測**：照 §6.3 各跑一次。
5. **F2 Gate**：照 §6.4 一次跑完。

| ID | 條件 | 動作 |
|---|---|---|
| S-1 | 任何 v20～v27 的 Golden、指紋或等價 Gate 變了 | 立刻撤回造成變化的改動。不得用重錄來「修」 |
| S-2 | D1 的 2 輪之後，開發 seeds 上任一 P 類不是 IMPROVED，或任一 G 類 FAIL | 候選 NOT_ELIGIBLE，不做 F1。保留證據，繼續 Phase 3 的 UI、教練、分析與 Phase 4 |
| S-3 | 決定性失敗（同 seed 兩次結果不同） | 停止候選，查到根因之前不量測 |
| S-4 | F1 不通過 | 候選 NO-GO。照實回報，不再調整、不重跑正式 seeds |
| S-5 | L1 > 0 | 視為設計違規。只能在 D1 內修，修不掉就是 S-2 |

## 8. 交付與結論層級

| 層級 | 條件 |
|---|---|
| ① 技術品質 | §6.4 全部 PASS（已知紅除外） |
| ② 戰術候選資格（ELIGIBLE） | ①＋P 類全 IMPROVED＋G 類全成立＋L1 = 0 |
| ③ 正式啟用 | 本輪一律 NO-GO（§2.2） |

- 交付：
  - HTML 報告。
  - 本機 commit。
  - 旗標全開的隔離預覽 build：用 DEV 覆寫，不改正式旗標。
  - Codex 交接文件。
  - 更新 Roadmap、Sprint 紀錄、技術債、目前狀態、AI 交接。
- 完成後停 Owner Review。

## 9. 獨立審查

這份契約在 D1 開始前，交給一個獨立的子代理做對抗式審查。審查意見與處置附在 §10。
