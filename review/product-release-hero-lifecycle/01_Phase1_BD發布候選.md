# MOBA Product Release & Hero Lifecycle Recovery — Phase 1：B／D 正式發布候選

2026-12-06。Owner 核准「賽後團隊決策回顧」（B）與「AI 教練」（D）進入正式發布流程。

## 1. 候選怎麼組的

| 項目 | 內容 |
|---|---|
| 基準 | 正式 main `95dc8e643fa4e7a69e50337353b81c5fcea8042f`（本輪開始時 `git fetch` 確認，origin/main 沒有移動） |
| 分支 | `release/moba-product-release-bd`，worktree `D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-product-release` |
| 整合方式 | **選擇性整合**：從 MFR 分支（`feature/moba-modular-feature-recovery`，`a23d00ce`）只取 B、D 的 9 支 src 檔案；A（復活）、C（推進承諾）、E（v29 版本登記與 Gate 版本化）的程式**完全不進這個樹** |
| 模擬版本 | 維持 `moba-sim.v27`，指紋 `91cef71dfc621472`，`simulationVersion.js` 與 main 逐位元相同。**沒有新版本** |
| 正式規則集 | `career.v20`（B／D 兩個旗標不參與規則集解析） |
| 旗標 | `mobaTeamReviewV29: true`、`mobaCoachAdviceV29: true`；v21～v27 的 8 個正式戰術旗標維持 `false`；`mobaHeroReviveV29`／`mobaPushCommitV29` 不在這個樹 |
| 文件 | 同時帶入 MFR 起點的文件 commit（`a5fdf11e`：Foundation 文件 `23f37ed6` 與 TDR 紀錄，純文件） |

### 1.1 進入的 src 檔案（`git diff 95dc8e64 -- src`）

- 新檔：`src/battle/moba/tactics/teamReviewObserver.js`、`teamReviewReport.js`、`src/screens/moba/coachAdvice.js`、`CoachAdvicePanel.jsx`
- 修改：`src/battle/battleResult.js`（只多 `teamReview` 附加欄位）、`src/battle/ui/BattleEndScreen.jsx`（回顧面板、計數名稱統一、對手戰術顯示）、`src/useLocalServer.js`（旗標為 true 時掛觀測器，唯一呼叫點）、`src/screens/moba/TacticScreenV20.jsx`（掛教練面板一行）、`src/featureFlags.js`（兩個旗標）
- 9 支都不是語意檔（不在 `SIMULATION_SEMANTICS_FILES`），引擎不 import 任何一支。

### 1.2 本輪在 MFR 版本之外的改動

1. **歷史戰報「未記錄」**（Owner 第 4 點）：旗標開著、但這場結果沒有回顧資料時（回顧開啟前就結束的比賽、補結算的舊結果），結算畫面顯示「本場未記錄」，**不顯示任何數字**。旗標關閉時不顯示任何東西。舊版 `MobaMatchReport`（Legacy 流程）本來就不讀 `teamReview`。
2. **版本化範圍登記**：`tools/lib/mobaVersionedScope.mjs` 的 v27 `changedSrc` 加上 7 支 B／D 檔案（`featureFlags.js`、`useLocalServer.js` 本來就在）。v27 的這張表本來就收非語意的產品檔（AppShell、saveSlim、MatchmakingScreen…），規則是「相對 parent 凍結點的每一個 src 改動都要登記」。語意保護不變：指紋（B1）、逐 tick Golden（B4／B6）照跑；「這 7 支確實不是語意檔、引擎不 import」由下面的發布契約檢查獨立驗證，不靠登記表自證。
3. **檢查工具搬到 `tools/prr/`**：MFR 的 `tools/mfr/check_team_review.mjs`／`check_coach_advice.mjs` 依賴 v29 規則集與 `tools/mfr/mfr_measure.mjs`，不能在這個樹跑。改寫成發布版（見 §2），MFR 原檔保留在 MFR 分支不動。

### 1.3 不受旗標控制的兩處畫面改動（屬 B 的核准範圍）

「戰術執行」面板的計數名稱改用與回顧相同的名稱（`COUNTER_LABELS`），對手戰術顯示對方實際使用的戰術（不再一律寫「標準（預設）」）。這兩處在四種旗標組合下都生效；它們只讀既有的 `result.tactic`／`tacticExecution`，不改任何計數。

## 2. 發布契約與新增檢查（`tools/prr/`）

| 檢查 | 內容 | 本機預跑 |
|---|---|---|
| `check_bd_release_contract.mjs`（秒級） | R1 旗標；R2 版本與指紋＝main；R3 76 支語意檔與 main 相同；R4 src 只差 B／D 允許清單；R5 四種旗標組合（B+D／只 B／只 D／全關）都解析成 `career.v20` 且逐欄相同；R6 7 支 AI 隊伍 × 2 seeds 在四種組合下 setup 雜湊相同、進行中的 v20 比賽可恢復；R7 接線；R8 歷史戰報「未記錄」 | 8/8；陰性對照：開一個戰術旗標 ⇒ R1 紅；改語意檔 ⇒ R3 紅；改清單外 src ⇒ R4 紅 |
| `check_team_review_release.mjs`（數分鐘） | MFR 的 B1–B8（career.v20 ×20、career.v27 ×5，新 seeds 652001 起）＋ **B10 恢復**（比賽中途重新整理、新引擎追趕後繼續 ⇒ 回顧與 digest 串流和不中斷相同；重複掛上無作用）＋ **B11 快速完成**（fastForward 的分塊與頻繁 snapshot）＋ **B12 觀測器效能**（事前登記門檻：額外成本中位數 ≤ 10%） | 11/11；最大 1,571 B、平均 1,010 B；恢復點 107～1,168 秒；效能 +1.52% |
| `check_coach_advice_release.mjs`（秒級） | MFR 的 D1–D6；D7 改為發布契約（旗標 true、旗標關閉時面板 return null） | 7/7 |
| `build_flagcombo.mjs`＋`vite.flagcombo.config.mjs` | 只開 B、只開 D、全關三種 build（送出 `featureFlags.js` 時替換旗標值，不改 src、不加預覽 hook、CI 相同的空 `VITE_SUPABASE_*`；build 後檢查 bundle 裡的旗標值） | — |
| `browser_check_bd_crossengine.mjs` | 用 Playwright 在 **Firefox／WebKit** 走同一條玩家路徑：真實存檔 → MOBA → Ban/Pick → 戰術頁（AI 教練）→ 對戰 → 快速完成 → 結算（回顧）→ Replay → 返回 → 重新整理 | 見 §3 |
| 瀏覽器預跑（候選 commit 之前，同一份 src） | Chrome：B+D 桌機 17/17、B+D 390 17/17、只開 B 15/15、只開 D 16/16、全關 14/14；Firefox 155 桌機／390 各 11/11、WebKit 26.6 桌機／390 各 11/11；console 錯誤 0。正式結果以 §3 的 `prr-browser` 為準 | 9/9 |

## 3. Release Gate（Target＝包含本文件的 commit）

所有必要 gate 用 `node tools/release_gate.mjs run --target-sha <SHA>` 在同一個 SHA 上集中跑一次，依序單線，遇到第一個非 PASS 就停。分組沿用 Foundation 發布（`review/foundation-recovery/07_整合候選與Release_Readiness.md` §5），只把 MOBA 瀏覽器流程換成 B／D 版，另加三組：

| gate | 內容 |
|---|---|
| `build` | `npm run build`，`--record-bundle dist` |
| `prr-production` | 正式 build 到 repo 外（瀏覽器 gate 用） |
| `prr-combo-builds` | 只開 B／只開 D／全關三種 build（不是發布物） |
| `prr-bd` | 上面三支新檢查 |
| `prr-foundation`／`prr-platform`／`prr-v21a`／`prr-active`／`prr-v27`／`prr-det`／`prr-moba` | 與 Foundation 的 `fi-*` 同一份清單（恢復守門、存檔、Release Gate 自我測試、BP-9 冪等結算、CS、v21-A Golden、verify 現役與 MOBA 段、版本守門、v26r／歷史 Golden、決定性） |
| `prr-browser` | Chrome：B+D 桌機／390（AI 教練、回顧、快速完成、結算只入帳一次、Replay、重新整理、切到 CS）、只開 B／只開 D／全關（各自只出現該出現的面板）、恢復守門桌機／390、bp9 normal／fault、exit flush、CS 池、CS 教練、縮放、戰術格窄螢幕；Firefox／WebKit 各桌機＋390 |

發布後：fast-forward push（不 force）→ GitHub Pages → 以 CI 等價 build 逐檔比對正式站 → Production Smoke（MOBA 3aB 舊存檔、B／D 正式站流程、CS、bp9、恢復守門、gate-policy）→ 發布後 assert。任何一步失敗就停止回報，不重試、不回退以外的動作。

## 4. 沒有驗證、也不會在這輪驗證的

- **真機**：沒有任何真機項目。手機尺寸只有 Chrome 390px 模擬與 WebKit／Firefox 390px 視窗。Foundation 的真機測試方式見 `review/foundation-recovery/06_真機測試方式.md`。這不是既有的強制發布門檻（Foundation 與之前的發布都在真機未驗的狀態下發布），照實保留。
- 四引擎決定性：src 的語意檔沒有變（R3），v27 四引擎沿用既有結果；本輪不重跑。
- 只開 B 或只開 D 的組合只在 Chrome 桌機跑；Firefox／WebKit 只跑正式的 B+D。
