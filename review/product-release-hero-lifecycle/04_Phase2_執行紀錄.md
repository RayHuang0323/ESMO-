# Phase 2：復活 v2（moba-sim.v30）執行紀錄與結論

- 日期：2026-12-06
- 分支：`feature/moba-hero-revive-v2`
- worktree：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-hero-revive-v2`
- 事前契約：`02_Phase2_復活v2事前契約.md`（da2a860c；種子修正 3e2bca64，修正時尚未判讀任何結果）
- 程式候選 F0：df0f37fb。之後只改 tools、review 與文件，src 未再變動（`git diff df0f37fb HEAD -- src` 為空）。
- 原始輸出全部在 repo 外：`C:\Users\ifikn\esmo-measure\rv2\`

## 結論：**PARTIAL（部分成立）**，停 Owner Review

- 行為面：Owner 要求的四件事全部成立，而且逐項有檢查。
  - 不重置冷卻；
  - 清除上一個生命週期的負面狀態；
  - 不清復活後施加的效果；
  - 其餘不變。
- 零容忍門檻全為 0：K1-D、K2、V1、V2。
- K1 兩位都 PASS。
- 時光 K4 **NI 通過**。
- 聖光 K4 依事前規則**在正式量測前已降為只報告**：dev 估計要 437 seeds，超過上限 375。正式資料的 CI [−0.048, 0.044] 雖然落在 ±8pp 內，但照契約不得事後升格為 PASS。所以整體依 §3.5 判為 PARTIAL。
- K5 沒有任何一格達到事前定義的「明顯異常」。
- 回歸、存檔、瀏覽器流程全綠；已知紅燈與 MFR 逐項相同。

**沒有** push、deploy、開正式旗標（`mobaHeroReviveV30` 仍是 false）。

## 1. 時間軸

| 時間 | 事件 | commit |
|---|---|---|
| 10:0x | 在 23266eb4 的乾淨樹上錄 v29 逐 tick Golden（16 個計畫項目＋10 場復活規格，其中 4 次實際施放）；4 支寫死「parent＝v27」的 Gate 改為接受多步鏈 | 19d8c45f |
| 10:2x | F0：引擎 heroRevive v2、規則集 career.v30／balanceTool.v30、旗標、組裝器能力、版本登記（v29 凍結於 23266eb4；v30 parent v29） | df0f37fb |
| 10:25–10:58 | v30 秒級／架構群組 20 項 | — |
| 10:5x | 事前契約、判定工具、隔離預覽設定 | da2a860c |
| 11:0x | 發現原定種子與歷史重疊，中止 dev（只跑出 5 列，隔離不判讀），改用 91x～93x 區段 | 3e2bca64、e2b72022 |
| 11:06–11:19 | dev 640 場（911001～911079） | — |
| 11:19 | 正式計畫：375 seeds＝6,000 場，K4-shengguang 降為只報告 | e95a8304 |
| 11:19–13:11 | 正式 6,000 場（921001 起），0 錯誤，6,733 秒 | 658da488 |
| 13:12–13:13 | build：正式、CI 等價、v30 隔離預覽 | — |
| 13:13–13:20 | 四引擎：v30 與純 v20 對照 | — |
| 13:20–15:55 | 回歸群組：history、save、runners、knownred | — |
| 15:56–16:02 | 瀏覽器 7 支流程 | — |

## 2. 實作摘要

詳見 `03_Codex交接_技能死亡復活契約_v30.md` §2。

| 檔案 | 改動 |
|---|---|
| `src/LogicEngine.js` | `SUPPORTS_HERO_REVIVE_V2`；`configureMatch` 認得 `"v2"`（另建 `_reviveV30`）；revive-target 分支在 v2 下改為保留冷卻＋呼叫 `_clearPreviousLifeV30`；v1 逐字不變 |
| `src/platform/contracts/matchRuleset.js` | `HERO_REVIVES` 加 `"v2"`；`career.v30`／`balanceTool.v30`；旗標解析：V30 優先於 V29，V21 開著時兩者都不作用 |
| `src/battle/moba/matchAssembler.js` | `"v2"` 另外要求引擎宣告 `SUPPORTS_HERO_REVIVE_V2` |
| `src/featureFlags.js` | `mobaHeroReviveV30: false` |
| `src/platform/contracts/simulationVersion.js` | 目前版本 moba-sim.v30＝`9f09fddf391df1ff`；v29 標記凍結（值不動） |
| `tools/lib/mobaVersionedScope.mjs` | v29 `frozenAt 23266eb4`＋Golden `tools/rv2/golden_v29.mjs`；v30 登記；衍生規則集 career.v30／balanceTool.v30 |

## 3. 驗收結果

### 3.1 v30 秒級與架構群組（20 項）

19 PASS、1 不適用：

| 項目 | 結果 |
|---|---|
| 模擬版本 Gate | 109/109 |
| 規則集 3a | 78/78 |
| **復活 v2 單元**（兩位英雄各 8 項＋共用 8 項） | **24/24** |
| **v30 生命週期**（Replay、決定性 6 場、恢復守門、結算標記） | **15/15** |
| v29 復活單元／v29 Replay／v29 決定性 | 15/15／4/4／10/10 |
| **v29 Golden**（v29 在 v30 樹上逐 tick 不變） | 30/30 |
| v27 Golden | 19/19 |
| TD-TAC-68、戰術 Director 3c、戰術指令 3c、戰術登記 3a、Match Setup 3a、v27 骨架 | 9/9、97/97、61/61、35/35、153/153、23/23 |
| 團隊回顧發布檢查、AI 教練發布檢查 | 11/11、7/7 |
| 版本化範圍 `--real`（鏈 v30→v29→v27→v26→v25） | c2 13/13、c1 9/9 |
| `check_bd_release_contract` | **不適用**（4/8）。它驗「B/D 發布樹相對 main 只改 B/D 的 13 支、版本仍是 v27」，只適用於已發布的 fe211c53（當時 PASS），在任何後續候選樹上都不成立 |

### 3.2 復活 v2 單元檢查重點（`tools/rv2/check_hero_revive_v2.mjs`）

兩位英雄（聖光 R、時光 E）各自都驗了以下各項：

| 項目 | 驗證內容 |
|---|---|
| H1 生命週期 | 陣亡寫 deathAt；窗口內復活；血量比例；deathAt 清除；回線；特效 |
| H2 冷卻 | Q/W/E/R 的就緒時間與陣亡前逐值相同，沒有任何一個被歸零 |
| H3 清除 | 9 種計時負面狀態、來源與種類欄位、裝備重傷與緩速、被動燃燒、root-dot、CombatState 全部清掉 |
| H4 不殘留 | 復活後 4 秒內（敵方已遠離）不受死前持續傷害；hitBy 沒有死前攻擊者；敵方擊殺數不變 |
| H5 復活後效果 | 復活後才施加的緩速與沉默完整保留 |
| H6 不誤清 | 沒被復活的隊友保留全部 9 種狀態；地面的區域效果仍在排程 |
| H7 重複復活 | 兩條命、兩次清除，冷卻都保留 |

共用項目：
- 同 tick 防重；
- 距離與窗口不變；
- 自然重生不清狀態（路徑不變）；
- v1 對照（v29：冷卻歸零、狀態不清，不變）；
- 層關閉時不建欄位；
- 規則集與旗標解析；
- 組裝器拒絕沒有宣告 v2 的引擎。

### 3.3 量測（事前契約 §3）

dev（911001～911079，40 seeds，640 場，0 錯誤）：
- K1：聖光 1.431、時光 1.113；
- K4 需求：聖光 437、時光 331 seeds；
- 正式＝min(375, ⌈1.5×437⌉)＝**375 seeds（6,000 場）**；K4-shengguang 事前降為只報告。

正式（921001 起，375 seeds × 8 cell × 2 臂＝6,000 場，0 錯誤）：

| 門檻 | 聖光 shengguang | 時光 shiguang |
|---|---|---|
| K1 施放／場 | 1.347 [1.287, 1.407] **PASS** | 1.048 [0.986, 1.111] **PASS** |
| K4 藍−紅（±8pp） | −0.003 [−0.048, 0.044] **只報告（事前降級）** | −0.027 [−0.069, 0.016] **NI** |
| K5 藍 | +0.011 [−0.023, 0.045] | +0.011 [−0.020, 0.040] |
| K5 紅 | +0.013 [−0.020, 0.045] | +0.037 [0.008, 0.065] |

- K1-D＝0、K2＝0。
- V1＝0／3,592 次復活：復活當下沒有殘留負面狀態。
- V2＝0：沒有歸零任何仍在跑的冷卻。
- V3＝21.4%：這是 v2 實際清掉狀態的比例。
- K5 異常規則（下界 > +0.10 或上界 < 0）：無一格觸發。
  - 時光紅方 +0.037 的下界 0.008 > 0，是「紅方有復活的隊伍略多贏」，屬於正常的增益方向，未達 0.10。

設計輸入（只報告）：

| | 聖光 | 時光 |
|---|---|---|
| 有冷卻在跑而被保留 | 97.3%（大招 75.5%） | 97.5%（大招 72.2%） |
| 被清掉上一個生命週期的狀態 | 19.5% | 24.0% |
| 復活後 10 秒內放大招 | 8.4% | 6.0% |
| 復活後 10 秒內再陣亡 | 19.1% | 16.2% |

v1（MFR F1）的「10 秒內放大招」是 35.8%／29.3%。種子不同、不做檢定，只並列。

### 3.4 決定性與四引擎

- Node：同 seed 兩次逐 tick 相同。career.v30 × 4、balanceTool.v30 × 2，共 6/6。
- 四引擎（`evidence/e3/`，種子 931101～931107，各 12 個引擎×項目）：

| 引擎 | v30 | 純 v20 對照 |
|---|---|---|
| Chromium | 1/4 相同；N2、N3、N4 分別在 tick 682、917、682 分歧 | **逐項同形**（相同的首個分歧 tick、相同勝方） |
| Firefox | 0/4，tick 0 分歧 | 逐項同形 |
| WebKit | 0/4，tick 0 分歧 | 逐項同形 |

- 結論：瀏覽器分歧來自原生數學（TD-TAC-63），**純 v20 本身就這樣**，不是 v30 造成的。TD-79 的對照已補上。
- **未驗證**：這 4 場在 Node 上 v30 與 v20 的勝方、結束時間相同，可能沒有任何一次復活施放。所以「復活施放在瀏覽器上逐 tick 等價」沒有被這次探測涵蓋。在原生數學下 Firefox／WebKit 從 tick 0 就分歧，這件事目前本來就無法成立；要成立需先讓 v30 走 det 數學核心，屬範圍外。

### 3.5 回歸群組（與 MFR F2 逐項相同）

| 群組 | 結果 |
|---|---|
| history（13 項：層隔離 v21／v24、戰術執行 v24、det_hypot、v25／v26／舊版 Golden、c1／c2 隔離、核心交錯、Career Golden v21 r2、正式判定、戰術量測） | 13/13 |
| save（8 項：恢復守門、存檔包、存檔強化、BP-9 原子提交、BP-9 瘦身、BattleResult v3 Replay、Replay 顯示文字、隊伍 Buff 清理） | 8/8 |
| runners（v21a、active 7 段、moba 19 段、flow09、dash10） | 全過；moba 段 18/19，唯一失敗＝已知紅燈 `tactic_replication_3a` 50/53（TD-78），與 MFR 相同 |
| knownred | 與 MFR 分數完全相同：Career Golden v21 3/5、Challenge Golden v21 5/6、Tactic Truth 36/37、Tactic Replication 50/53 |

### 3.6 build 與瀏覽器

- build：
  - `npm run build`：built in ✓；
  - 正式 build（`dist-prod`）：旗標仍關，沒有預覽標語；
  - v30 隔離預覽（`dist-v30`）：只翻 `mobaHeroReviveV30`，有標語。
- 瀏覽器 7/7：

| 流程 | 結果 |
|---|---|
| v30 桌面 | 15/15（含「實際對局＝career.v30／moba-sim.v30」、AI 教練、團隊決策回顧、Replay、CS 切換） |
| v30 390px | 15/15 |
| 正式 build 桌面 | 15/15（沒有預覽 hook；B/D 仍正常） |
| 恢復守門 桌面／手機、離開存檔、戰術格窄螢幕 | 全部 PASS |

## 4. 未驗證範圍（照實列出）

- **真機**：沒有在手機或平板實機上跑過。390px 只是桌面 Chrome 的視窗寬度。
- **瀏覽器上的復活施放**：瀏覽器流程跑的是一般對局，沒有斷言這一場一定發生復活；四引擎探測的 4 場也可能沒有施放（§3.4）。復活行為的證據來自 Node 的單元檢查與 6,000 場量測。
- **Career 真實輸入的 v30 量測**（rcareer2）：只做了決定性（4 場），沒有做施放率或勝率量測。契約沒有把它列為門檻。
- **「負面狀態」範圍的解讀**：標記增傷、點燃減療、裝備重傷、嘲諷，是我依「負面狀態」的字義加入的。投射物與地面區域效果不清，是依「復活後施加不清」推論的。這需要 Owner 確認（§5-1）。

## 5. 等 Owner 決定

1. **確認清除範圍的解讀**（§4 最後一點；契約 §2 有完整表格）。
2. **聖光 K4**，三個選項：
   - (a) 接受「事前降級、正式資料落在 ±8pp 內」的現況，以 PARTIAL 進入發布評估；
   - (b) 另外事前登記一次只量聖光的 K4，需約 ⌈1.5×437⌉＝656 seeds × 8 場（聖光 4 格 × 2 臂）≈ 5,250 場、約 1 小時 40 分，要用新種子並放寬上限；
   - (c) 維持不開。
3. **是否發布**：發布要另開 Phase。流程同 Phase 1：選擇性整合、旗標只開 `mobaHeroReviveV30`、Release Gate、Pages、正式站 smoke。本輪不 push、不 deploy、不開旗標。

## 6. 隔離預覽（可自行開啟）

在 worktree 內執行：

```
node node_modules/vite/bin/vite.js preview --config tools/rv2/vite.v30-preview.config.mjs --outDir C:\Users\ifikn\esmo-measure\rv2\g0\dist-v30
```

- 網址：`http://127.0.0.1:5653/ESMO-/`（左下角有黃色「v30 預覽」標語）。
- 存檔與正式站、其他預覽完全分開。

## 7. 證據位置

| 內容 | 位置 |
|---|---|
| 正式判定 | `review/product-release-hero-lifecycle/evidence/formal/`（`formal_judge.md`、`raw.sha256`） |
| dev 判定＋原始列 | `review/product-release-hero-lifecycle/evidence/dev/` |
| 事前計畫 | `review/product-release-hero-lifecycle/evidence/plan/rv2_plan.json` |
| Gate 摘要、截圖 | `review/product-release-hero-lifecycle/evidence/gates/` |
| 四引擎 | `review/product-release-hero-lifecycle/evidence/e3/` |
| 原始輸出（repo 外） | `C:\Users\ifikn\esmo-measure\rv2\` |
