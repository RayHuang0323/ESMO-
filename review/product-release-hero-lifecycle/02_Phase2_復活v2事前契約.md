# Phase 2：復活 v2（moba-sim.v30）事前契約

- 日期：2026-12-06
- 分支：`feature/moba-hero-revive-v2`
- worktree：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-hero-revive-v2`
- 起點：23266eb4（＝已發布的 main fe211c53，再合併 MFR 的 A/C/E 與 v29）
- 程式候選（F0）：df0f37fb
- **本文件在任何 dev 量測與正式量測之前提交。之後的判定只照本文件，不事後改門檻、不追加種子。**

## 1. Owner 決策（2026-12-06）

- 復活**不重置冷卻**。
- 清除上一個生命週期的**控制、沉默、定身、緩速、持續傷害**；**不清除復活後才施加的效果**。
- 以下全部維持不變：
  - deathAt、距離、復活窗口、同 tick 防重、技能數值；
  - 不給無敵；
  - 自然重生不變；
  - 其他英雄不變。
- 做成新的 heroRevive 層版本與新指紋，不覆蓋 v29 與歷史 Golden。

## 2. 實作與解讀（F0 df0f37fb）

### 版本

| 項目 | 內容 |
|---|---|
| 模擬版本 | moba-sim.v30，指紋 `9f09fddf391df1ff` |
| 規則集 | `career.v30`／`balanceTool.v30`＝v20 的層＋`heroRevive: "v2"` |
| 正式旗標 | `mobaHeroReviveV30`，預設 **false**，未開 |
| v29 | 凍結於 23266eb4，指紋 `efc881e6d247816f` 不變 |
| v29 Golden | 錄在 `tools/fixtures/rv2_v29_golden_23266eb4.json`（16 個計畫項目，加 10 場復活規格） |

### 引擎行為

- 選目標、距離、窗口、同 tick 防重：與 v1 共用同一段程式。
- 只有「復活當下」不同：
  - 保留 `heroSkillReadyAt`，即保留冷卻；
  - 呼叫 `_clearPreviousLifeV30`，清除上一個生命週期的負面狀態。

### 「負面狀態」的解讀

Owner 列的是「控制、沉默、定身、緩速、持續傷害」。以下是落實時的範圍，請 Owner 確認。

| 清除 | 欄位 |
|---|---|
| 控制（暈眩、擊飛等，含種類） | `heroSkillControlUntil`／`Kind` |
| 嘲諷（強制，屬控制） | `heroSkillTauntUntil`／`SourceId` |
| 定身 | `heroSkillRootUntil` |
| 沉默 | `heroSkillSilenceUntil`／`SourceId` |
| 緩速（技能、紅 Buff、裝備命中緩速） | `heroSkillSlowUntil`／`Factor`、`redSlowUntil`、裝備 `slow` |
| 持續傷害（點燃及其擊殺歸屬、被動燃燒／中毒、root-dot） | `igniteUntil`／`igniteBy`、`_passiveDots`、排程中以他為目標的 `root-dot` |
| 解讀擴充：標記增傷、點燃減療、裝備重傷 | `heroSkillMarkUntil`／`Amp`／`SourceId`、`healCutUntil`、裝備 `grievous` |

**不清**的有三類，理由都是：效果在復活之後才施加。
- 飛行中的投射物或分段打擊：在命中那一刻施加效果，命中若在復活之後，就屬於復活後。
- 位置型區域效果（區域持續傷害、牆、延遲爆炸）：屬於地面，不屬於英雄，復活後仍站在裡面才會被打。
- 復活之後才施加的任何狀態：這是 Owner 明文要求的。

清除只在復活那一刻、只對被復活者執行。清除方式是把仍在生效的到期時間設成現在，不新增欄位。施放者自己的增益不算負面狀態，不動。

## 3. 驗收項目與門檻

### 3.1 秒級與架構

全部必須 PASS，已知紅燈除外。已知紅燈：`tactic_replication_3a` 50/53（TD-78）、`det_hypot_c2` 8/8 INCOMPLETE。

| 檢查 | 內容 |
|---|---|
| `tools/rv2/check_hero_revive_v2.mjs` | 兩位英雄各自：生命週期、冷卻保留、負面狀態清除、復活後效果保留、不誤清隊友與區域、重複復活。另含共用規則（防重、距離、窗口、自然重生不變、v1 對照、層關閉、規則集與旗標、組裝器能力檢查） |
| `tools/rv2/check_v30_lifecycle.mjs` | Replay 死亡旗標 1→0、BattleResult 欄位不變、同 seed 逐 tick 決定性 6 場、恢復與作廢守門、結算標記 |
| `tools/rv2/golden_v29.mjs --check` | v29 在 v30 樹上逐 tick 不變 |
| v27 Golden、版本化範圍 `--real`（v30→v29→v27 鏈）、模擬版本 Gate、規則集、B/D 發布契約等 | 其餘 MFR F2 群組，依 `C:\Users\ifikn\esmo-measure\rv2\g0\make_jobs.mjs` |

### 3.2 量測：臂、格子、種子

- 臂：
  - B＝`balanceTool.v30`
  - D＝`balanceTool.v20`
  - 兩臂同 seed、同陣容，復活英雄坐 5 號位。
- 格子：英雄（聖光 shengguang／時光 shiguang）× 方（藍／紅）× 地圖（STANDARD／SWAPPED），共 8 格。
- 一個 seed＝2 英雄 × 2 方 × 2 地圖 × 2 臂＝16 場。
- 工具：`tools/mfr/mfr_measure.mjs --plan=revive2` 量測，`tools/rv2/rv2_judge.mjs` 判定。統計方法與 MFR 相同：
  - 以 seed 為群的 bootstrap，B＝10,000；
  - 95% 百分位 CI；
  - 配對比較。

| 用途 | 種子 | 規模 |
|---|---|---|
| dev | 911001 起，奇數 40 個（911001～911079） | 640 場 |
| 正式 | 921001 起，奇數 | 由 §3.3 的規則決定 |

dev 與正式種子互不重疊，也不與任何歷史量測重疊：MFR 用過 611xxx 與 621001 起（F1 正式），更早的輪次用過 623001、631001、633001、641001、652001 等區段；本輪改用從未出現在 repo 的 91xxxx～93xxxx。**不在 v29 上追加任何抽樣。**

### 3.3 樣本規則（事前登記）

- 上限：**375 個 seed＝6,000 場**（Owner：約 6,000 場為參考）。
- 正式 seed 數＝min(375, ⌈1.5 × dev 量出的兩個 K4 requiredN 取大者⌉)。
- requiredN＝n ×（CI 半寬 × 3.605 ÷（1.96 × 0.08））²。
- 任一 K4 的 dev requiredN 超過 375 ⇒ 該 K4 在正式量測前，寫進計畫檔降為「只報告」。
- 計畫檔由 `rv2_judge.mjs --plan` 產生，寫入 `review/product-release-hero-lifecycle/evidence/plan/rv2_plan.json`。**正式量測開始前提交。**
- 正式量測跑完就判定，不追加種子。PASS 之前不得事後增加 seeds。

### 3.4 判定門檻

| 項目 | 定義 | 門檻 |
|---|---|---|
| K1-<英雄> | B 臂每場復活施放次數 | 點估計 ≥ 0.25，且 CI 下界 > 0.10 |
| K1-D | D 臂復活施放次數 | ＝0 |
| K2 | 復活到活人、同 tick 同目標兩次、超出距離、超出窗口、沒有死亡時間 | ＝0 |
| V1 | 復活當下目標身上仍有負面狀態 | ＝0 |
| V2 | 復活把仍在跑的冷卻歸零 | ＝0 |
| V3 | 被復活者在該 tick 開始時帶著上一個生命週期負面狀態的比例 | 只報告 |
| **K4-<英雄>** | 復活對該英雄所在隊伍勝率的效果（B−D），藍方減紅方 | **NI：95% CI 完全落在 ±8pp 內** |
| K5-<英雄>-<方> | 該英雄在該方的隊伍勝率差 B−D | 只報告。**明顯異常**（任一格 CI 下界 > +0.10，或 CI 上界 < 0）⇒ NO-GO，不自行調整 |

### 3.5 GO／NO-GO

**GO（可發布候選，仍要 Owner 核准才開旗標）**：以下全部成立。
- §3.1 全綠（已知紅燈除外）。
- K1（兩位）、K1-D、K2、V1、V2 全過。
- K4 兩位都 NI；若 K4 被事前降為只報告，結論最多是 PARTIAL。
- K5 沒有明顯異常。
- 決定性與四引擎符合 §4。

**NO-GO**：以下任一成立，就停下回報，不自行調參數或改設計。
- 任一 zero 門檻不為 0。
- K4 判為 WORSE。
- K5 明顯異常。
- 單元檢查或架構 Gate 失敗。

**PARTIAL**：K4 為 INCONCLUSIVE，或事前降為只報告；其餘全過。

## 4. 決定性與四引擎

- Node：同一個 seed 跑兩次，逐 tick 完全相同。由 `check_v30_lifecycle` 的 K6 驗證，涵蓋 career.v30 × 4、balanceTool.v30 × 2。
- 瀏覽器四引擎：
  - v30 探測與純 v20 對照，同一組種子（931101～931107）分別在 Chromium、Firefox、WebKit 與 Node 上跑。
  - v30 與 v20 都是原生數學（沒有 det 數學核心），預期與 MFR 的 v29 相同：受 TD-TAC-63 影響，Firefox／WebKit 從 tick 0 起就分歧。
  - 純 v20 對照用來證明這個分歧不是 v30 造成的（TD-79）。
  - 結果分開記錄：新的決定性結果、跨引擎結果、未驗證範圍。

## 5. 範圍外（不做）

- 不 push main、不 deploy、不開正式旗標。
- 不開新的入侵、Gank 估值、Sprint 2B 或大型工具研究。
- 不改 Codex 工作區，不改 GLB、動畫、VFX、技能美術。
- 不改 v29、歷史 Golden、C 線（career.v29p）、td.v1。

## 6. 修正紀錄

- 2026-12-06（任何結果判讀之前）：原定的 dev 種子 621001 起與正式種子 631001 起，都和歷史量測重疊。
  - 621001 起是 MFR F1 的 revive 正式種子；631001 起是更早輪次的種子。
  - 第一次 dev 量測只跑出 5 列就中止。這 5 列移到 `C:\Users\ifikn\esmo-measure\rv2\dev_discarded_621xxx\`，**不判讀、不納入任何計算**。
  - 種子改為 dev 911001～911079、正式 921001 起、四引擎 931101～931107。門檻、樣本規則、臂與格子都不變。
