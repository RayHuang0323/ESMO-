# MOBA Foundation Recovery：與 Codex Product Experience 的唯讀交叉核對

- 日期：2026-12-01。方法：只用 git 物件（`git diff`、`git show`、`git merge-tree --write-tree`），**沒有** checkout、合併、修改 Codex 的分支或工作區，也沒有採用它的成果當基準。
- Codex 分支：`feature/product-experience-v1` @ `d310b8df`（17 個 commit，基底＝origin/main `9b3a9ff0`）。最新停點：`review/product-experience-v2/RESUME_CHECKPOINT.md`、`review/product-experience-v3/`——**停在 Owner Review，沒有進 main**。
- 本候選：`feature/moba-foundation-recovery`（同一個基底 `9b3a9ff0`）。

## 1. 結論

- Codex 未完成整合（停在 Owner Review）⇒ 依 Owner 指示**不阻擋本輪、不合併**。
- **模擬語意**：Codex 改了 60 支 src，**0 支**在 `SIMULATION_SEMANTICS_FILES`（76 支）裡 ⇒ v20～v27 指紋與逐 tick Golden 不受影響。
- **試合併**（`git merge-tree`，只寫物件）：程式碼全部自動合併。衝突只在 6 份「只追加」的交接文件，兩邊都在檔尾加了新節，整合時兩節都保留即可：
  - `docs/09_技術債務清單.md`
  - `docs/ai/跨模型交接流程.md`
  - `docs/handoff/00_目前專案狀態.md`
  - `docs/handoff/04_Roadmap.md`
  - `docs/handoff/05_Sprint紀錄.md`
  - `docs/handoff/08_目前待辦與風險.md`
- **跨模型整合後必須重驗**的項目見 §3。本輪的瀏覽器效能數字是在**沒有 Codex 改動**的 BASE／CAND 上量的，整合後一律作廢重量。

## 2. 逐項核對

| 面向 | Codex 的改動 | 本候選的改動 | 交互影響 |
|---|---|---|---|
| `src/AppShell.jsx` | 圖鑑改成浮層：`codexOpen` 狀態、`DashboardScreen`／`LineupScreen` 多一個 `onCodex`，`screen === "codex"` 改成 `codexOpen &&` | 第 0 階段的恢復守門：`resumeActiveMatch` 內新增 `resumeRulesetVerdict`／`voidUnresumableMatch` 區塊與 import | 不同區塊，自動合併。整合後重跑 `check_s2ar_resume_guard` 與 `tools/fr/browser_check_fr_resume_guard.mjs`（桌機＋390） |
| 5 Ban＋30 秒倒數（`BanPickScreen.jsx`、`proDraft.js`） | 新增分階段職業禁選、倒數 | 無 | perf 工具依賴的 testid（`hero-choose`、`confirm-draft`、`prep-primary-action`、`quick-finish-match`、`match-speed-*`、`resume-active-match`）在 Codex 分支都還在 ⇒ 工具能跑；但選角時間組成會變 ⇒ F 項、立即開戰、預熱期間 long task 都要重量；倒數到期自動選角的陣容要通過 `matchSetup` 驗證 |
| 跳過觀戰（`MatchSpeedControls.jsx`、`BattleEndScreen.jsx` 等） | 新增跳過觀戰 | 無 | 快速完成的時間組成會變 ⇒ F1 快速完成要對整合後的 BASE 重量；跳過模式下結算只算一次，用 BP-9 `browser_check_bp9_commit_p0a --case=normal` 重驗（本輪已在候選上 12/12） |
| VFX／導播鏡頭（`HeroVfxRuntime.jsx`、`combatVolume*.js`、`BattleCameraController.jsx` 等） | 有限實例池、低／中／高 0／16／32 | 無 | GPU 與記憶體成本會變；det.v2 預熱與 VFX 資源載入疊加時的 long task 要量。Codex 自己量的團戰 FPS（59.6／59.6／59.6、heap 202／210／194 MiB）是 career.v20、各畫質 1 次，**不能**和本輪數字合併比較 |
| 存檔（`profileStore.js`、招募／合約／`recruitPool.js`） | 招募、偵查、談判、合約週薪交易都落盤 | 結算收據加 `rs`（第 0 階段） | 兩邊都讓存檔變大 ⇒ 整合後重跑 `check_bp9_slim_p0b`（含 20 季壓力）與 `browser_check_bp9_commit_p0a --case=limit-moba`；`saveSlim.compactLedgerEntry` 的 `rs` 保留規則不受影響 |
| 工具 `browser_check_cs_c5v_map_veto.mjs` | 返回按鈕文案「返回 Dashboard」→「返回戰隊總部」（第 282 行） | TD-72：缺回放檔時立即 exit 2（檔頭附近與第 259 行附近） | 不同行，自動合併 |
| 效能工具 | 無 | `perf_browser_s2ar.mjs`／`perf_all_s2ar.mjs` 擴充 career.v27 與情境 | 整合後要用同一套工具重量 |

## 3. 跨模型整合後必須重驗（清單）

1. 恢復守門：`check_s2ar_resume_guard`（71）＋`tools/fr/browser_check_fr_resume_guard.mjs`（桌機 29、390px 33）。
2. 冪等結算：`browser_check_bp9_commit_p0a --case=normal`（本輪加了 `rs` 檢查，12 項）；跳過觀戰模式下再跑一次。
3. 存檔大小：`check_bp9_slim_p0b`、`browser_check_bp9_commit_p0a --case=limit-moba`。
4. 瀏覽器效能：F1～F4、預熱三項、立即開戰（`review/foundation-recovery/plans/`），BASE 改用整合後的正式 build。
5. 選角流程：倒數到期自動選角的陣容通過 `check_match_setup_3a`；perf 工具的選角迴圈在 5 Ban 下能完成。
6. 後進的一方重跑對方全部 Gate；兩個 agent 不得同時改 `LogicEngine`／Store／contracts。
