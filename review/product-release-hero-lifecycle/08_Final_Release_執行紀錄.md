# Hero Revive v2 Final Release：執行紀錄（停在 TD-85，等 Owner）

- 日期：2026-12-06
- 分支：`feature/moba-hero-revive-v2`
- worktree：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-hero-revive-v2`
- 事前登記：`07_Final_Release_事前登記.md`（`15c58bf3`，所有正式量測開始之前 commit）
- origin/main：`fe211c53`（未變）。本輪**沒有** push、沒有部署、沒有建立發布 commit。

## 1. 結論

| 項目 | 判定 | 說明 |
|---|---|---|
| 聖光 K4 獨立補量（§3） | **PASS** | K4-shengguang +0.002 [−0.034, +0.036]，±0.08 內；5,248/5,248 列、0 錯誤；K1-D＝K2＝V1＝V2＝0 |
| Career 真實輸入施放率（§4） | **PASS** | 聖光每場 1.325 次 [1.108, 1.550]、時光 1.158 次 [0.925, 1.408]；480/480 列；K1-D＝K2＝V1＝V2＝0 |
| 三引擎實際復活事件 batch（§5） | **PASS 3/3** | Chrome、Firefox、WebKit 各 16 場；每次復活全部檢查通過（15／25／25 次） |
| 三引擎真實玩家 UI 流程（§5） | **FAIL：1/6 PASS** | 4 支 U5（另 1 支同時 U3）不成立，1 支 HARNESS_FAIL。見第 3 節 |
| TD-86（§6） | 完成 | `fd5b02f4` |
| **整體** | **不成立 ⇒ 依 Owner 第 6 點停止** | 沒有進入整合、Release Gate、push、部署 |

依事前登記，§5 要求 9 支全部 PASS。實際是 4/9，所以停在這一步。**沒有**修改條文後重跑，也沒有把 FAIL 記成通過。

## 2. PASS 的兩項量測

### 2.1 聖光 K4（`evidence/final/k4sg/`）

- 指令與 seeds 照 §3（941001～942311）。用時 6,302 秒，`done ok=5248 errors=0`。
- 原始資料留在 repo 外：`C:\Users\ifikn\esmo-measure\rv2f\k4sg\k4sg.jsonl`，8.7 MB，sha256 `da66c41df41f23d3bc7da04c7403474c66e9343a60f4af89da5a533d9c3f16f9`。
- 判定：`node tools/rv2/rv2_k4sg_judge.mjs --file=<上面的 jsonl>` ⇒ RESULT=PASS。
- 只報告的數值：
  - K1-shengguang +1.283 [+1.236, +1.329]；
  - K5-shengguang 藍 +0.024 [−0.001, +0.049]、紅 +0.023 [+0.000, +0.046]；
  - V3 0.177。
- Phase 2 的 PARTIAL 判定保留為歷史，不改寫。這次是 Owner 核准的一次獨立補量，沒有與 921xxx 的正式資料合併。

### 2.2 Career 施放率（`evidence/final/career/`）

- seeds 961001～961119，480 場，用時 534 秒。
- 原始資料 `C:\Users\ifikn\esmo-measure\rv2f\career\rcareer2.jsonl`，sha256 `60dea9338f1f4eb110624b659ed8c808587c23bd68e07da0bcb3d2ed1c530165`。
- B 臂共復活 298 次；V3（被清掉狀態的比例）0.238。
- 各邊每場施放：

| 英雄 | 藍方 | 紅方 |
|---|---|---|
| 聖光 | 1.50 | 1.15 |
| 時光 | 1.13 | 1.18 |

- K4／K5（只報告，Career 兩邊不對稱）：聖光 K4 0.067 [−0.100, 0.233]、時光 K4 0.050 [−0.100, 0.217]。

## 3. TD-85 三引擎（`evidence/final/td85/`）

v30 預覽由當時的 HEAD `eb67df3c` 重新 build（`C:\Users\ifikn\esmo-measure\rv2f\td85\dist-v30`），單線執行。

| 支 | 結果 | 不成立的項目 |
|---|---|---|
| batch-chrome | PASS 4/4 | — 聖光 10、時光 5 次；9 次復活前帶負面狀態，種類包含嘲諷、標記、減療、重傷，全部被清除 |
| batch-firefox | PASS 4/4 | — 17／8 次 |
| batch-webkit | PASS 4/4 | — 17／8 次（與 Firefox 相同；Chrome 不同是 TD-TAC-63 的原生數學差異，本輪不要求逐 tick 一致） |
| ui-chrome-shengguang | 5/6 FAIL | U5 |
| ui-chrome-shiguang | 5/6 FAIL | U5 |
| ui-firefox-shengguang | **6/6 PASS** | — |
| ui-firefox-shiguang | 4/6 FAIL | U3、U5 |
| ui-webkit-shengguang | 5/6 FAIL | U5 |
| ui-webkit-shiguang | HARNESS_FAIL | 工具在比賽自然結束後點「快速完成」逾時 |

所有 UI 支（包含紅的）都成立的項目：
- U1：實際對局是 career.v30／moba-sim.v30。
- U2：探針驗過每一次復活。
- U4：恰好一筆交易，結算收據 `rs＝career.v30`。
- U6：Replay 返回不重發獎、重新整理後帳本不變、0 頁面例外。

### 3.1 U5／U3 不成立的原因：陣亡時間比畫面更新間隔短

| 支 | 被復活者 | 即時 HUD 取樣 | 施放 | U5 跳到的時間 |
|---|---|---|---|---|
| chrome 聖光 | sting | 503.0 存活 → 503.5 陣亡（21s） | 504.0 | 503.0（還活著） |
| chrome 時光 | greymantle | 873.0 存活 → 873.5 陣亡（30s） | 874.0 | 873.0（還活著） |
| firefox 時光 | cinderfist | 894.5 仍存活（HUD 從未顯示陣亡） | 895.0 | 894.0（還活著） |
| webkit 聖光 | — | — | 633.5 | 632.5（Replay 顯示存活） |
| **firefox 聖光（PASS）** | embercoil | 781.0 起已陣亡（24s） | 782.5 | 781.5：**Replay 顯示陣亡（25s）**，784.5 顯示存活 |

- AI 經常在隊友陣亡的**同一個瞬間**施放復活。陣亡只持續不到 1 秒（模擬時間）。
- Replay 每 2.5 秒才取一幀（`src/platform/contracts/mobaReplay.js:50` `FRAME_INTERVAL_S = 2.5`）。陣亡若落在兩幀之間，Replay 就不會有任何一幀是「陣亡」。
- 觀戰 HUD 約每 0.5 秒（模擬時間）更新一次。陣亡若更短，即時畫面也看不到（firefox 時光就是這樣，所以 U3 也不成立）。
- U5 的條文是「施放前 1 秒顯示陣亡」，沒有先確認那一刻目標已經陣亡。陣亡比 1 秒短時，這個條文不可能成立。開發時那次 PASS，是因為那次目標陣亡得比較久。
- firefox 聖光那支剛好陣亡夠久，結果 Replay 正確顯示陣亡與復活。由此判斷 Replay 的呈現本身是對的。
- **復活邏輯沒有錯誤**：每一次復活，探針都驗過陣亡→存活、deathAt 清除、自然重生尚未到、冷卻逐值保留、負面狀態清空（batch 65 次、UI 全部）。

### 3.2 HARNESS_FAIL（webkit 時光）

- 第 1 場：時光沒有復活任何人。
- 第 2 場：約 905.5 秒復活隊友，比賽在 15:05（905 秒）左右自然結束。
- 工具接著按 `quick-finish-match`（`tools/rv2/browser_check_revive_events.mjs:192`），但按鈕已隨比賽結束消失，點擊逾時 15 秒。
- 截圖 `ui-webkit-shiguang/zz-harness-error.png`：遊戲正常進到結算頁，顯示「已入帳」。
- 這是工具的缺陷：沒有處理「復活後比賽馬上自然結束」。

## 4. 需要 Owner 決定

**A（建議）：修正檢查條文，產品語意不動**
- U3／U5 改成「用探針記錄的陣亡時間挑時間點」：
  - U5：Replay 跳到施放前最後一個已陣亡的幀，必須顯示陣亡；施放後 2 秒必須顯示存活。
  - U3：即時 HUD 在陣亡到施放之間必須至少出現一次陣亡。
  - 陣亡太短、沒有任何一幀或一次 HUD 更新落在陣亡期間的復活，記為「畫面無法呈現」。接著看同一場的下一次復活，或另開一場（沿用每支最多 4 場的規則）。
- 工具處理比賽自然結束：不按快速完成，直接讀結算。
- 補登記為 07 的修正案。用新的執行目錄重跑全部 9 支，9 支都要 PASS。之後依原計畫：probe 第二輪 → 整合候選 → Release Gate → push → 部署 → 正式站 smoke。

**B：把「瞬間復活看不到」當成產品問題先處理**
- 例如 HUD／Replay 加「復活」事件標記（只改呈現層，不改模擬）。
- 這是新的 UI 工作，要另開範圍與驗收。完成後才能發布。

**C：不發布**
- 維持 PARTIAL＋本輪的兩項 PASS 證據。

不論選哪一個，我建議把「瞬間復活在 HUD／Replay 上看不到」登記為呈現層技術債 **TD-88**。玩家可能以為隊友根本沒死。

## 5. 本輪其他已完成、已 commit 的準備（不涉及 src 語意）

| commit | 內容 |
|---|---|
| `7564f0cc` | 發布契約 `tools/rv2/check_rv2_release_contract.mjs`（R1～R7＋R7b）。候選樹（旗標關）用 `--dev-flags` 跑出 8/8 DEV_ONLY；probe 樹（旗標開）真實跑出 8/8 PASS |
| `1298d438` | B/D 跨引擎流程加可選的 `--expect-rs`（結算收據規則集） |
| `3cbd4bc0` | v30 Gate 依發布狀態判斷：`check_v30_lifecycle` S1 明確給關閉旗標；`check_hero_revive_v2` S7 的「旗標＝false」改由發布契約 R1 斷言；v30 預覽在旗標已開時不拒絕啟動 |
| `f7c8dcb1` | `browser_check_bp9_commit_p0a` 加可選的 `--expect-rs`（預設 career.v20 不變） |
| `7ea30c85` | `check_v27_skeleton`、`check_c1_isolation`、`check_c2_isolation` 的歷史旗標矩陣，基準釘在發布前旗標；原期望值不改 |
| `eb67df3c` | **還原**歷史四引擎 judge 與 `43d2b757` 相同（TD-66：只新增不覆寫；MFR F0 曾直接改它）。擴充版另存 `tools/c2/judge_crossengine_versioned.mjs`。`check_match_ruleset_3a` R2 依發布狀態判斷 |

發現 TD-87（記錄在發布契約 R7b）：
- heroRevive 由 `configureMatch` 交給引擎，而 `configureMatch` 只在 setup 帶藍方戰術時才執行。
- 正式 UI 一定帶戰術（戰術頁預設 m1），所以正式路徑不受影響。但沒有戰術的 setup 不會有復活層。

旗標 probe：
- 位置：`D:\OneDrive\文件\GitHub\ESMO\.sprints\rv2-flagprobe`，HEAD＋`mobaHeroReviveV30: true`，未 commit，只供 probe 用。
- 第一輪 41 支秒級 Gate：找到上述會假紅的斷言並修正。
- 剩下的 Gate policy、docs carry 差異，查明是執行器環境變數與 probe 逾時造成，不是旗標問題。
- 第二輪（重的、會讀旗標的 Gate，約 1 小時）因本輪停止**尚未執行**。

## 6. 狀態

- 本分支 HEAD 見本文件的 commit。所有 commit 都在本機，未 push。
- 沒有改動任何 src 語意檔：R3 仍與 `df0f37fb` 逐位元相同；`mobaHeroReviveV30` 在分支上仍是 false。
- Codex 工作區未碰。
- C 維持 ELIGIBLE，td.v1 維持 NOT_ELIGIBLE。沒有開新戰術研究，沒有開始 Sprint 2B。
