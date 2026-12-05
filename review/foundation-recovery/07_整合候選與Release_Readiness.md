# MOBA Foundation：整合候選與 Release Readiness

2026-12-02。Owner 核准基礎工程進入正式整合驗收；效能候選保留為未達標的研究基底（PB-2 FAIL、v27 NO-GO 不變）。
本輪**不調整 PB-2、不開新戰術研究、不開正式旗標、不 push main、不 deploy**，完成後停在 Owner Review。

## 1. 整合候選

| 項目 | 值 |
|---|---|
| 分支／worktree | `feature/moba-foundation-recovery`／`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-foundation-recovery` |
| 遠端 main | `9b3a9ff0747a626518024574b4bfd3ada4504610`（本輪開始 `git fetch` 後確認；Release Gate 執行時再用 `resolve-main` 查一次） |
| 與 main 的關係 | 候選直接接在 `9b3a9ff0` 之後，**可以 fast-forward**，不需要 rebase 或 merge commit |
| 整合候選 SHA | 包含本文件的 commit（Release Gate 的 Target SHA；收據索引在 §5） |
| 模擬版本 | 正式版旗標全關 ⇒ career.v20（不變）；v27 候選 `moba-sim.v27`／`91cef71dfc621472`（只有旗標全開才會用到） |

### 1.1 內容分兩類

| 類別 | 內容 | 正式版（旗標全關）會不會用到 |
|---|---|---|
| **可發布的基礎工程** | 戰績規則集標記 `rs`（`rulesetTag.js`、`settleMatchResult.js`、`saveSlim.js`）；恢復時的規則集守門（`resumeRulesetGuard.js`、`AppShell.jsx`）；`matchRuleset.js`／`simulationVersion.js` 的版本登記；工具 TD-70～75、TD-TAC-71；歷史 Golden 與 TD-61 旗標開啟 fixture | **會**：`rs` 寫進每一筆新結算；恢復前先過守門 |
| **預設關閉的 v27 效能候選** | v27 骨架（`LogicEngine.js` 的版本分支）、`findPathV27` 與 `_navMove` 結構最佳化（`mobaNavigation.js`）、det.v2 幾何預熱（`prewarmDetGeometry.js`、`MatchmakingScreen.jsx`、`useLocalServer.js`）、`matchAssembler.js` 的 `_perfV27` 接線 | **不會**：`mobaTacticExecV27` 等 V21～V27 旗標全部 `false`，規則集解析為 career.v20。預熱只在解析出 det 規則集時啟動；`_perfV27` 只掛在 v27 引擎上 |

- 旗標：`src/featureFlags.js` 的 `mobaTacticalDirectorV21`、`mobaChallengeV21`、`mobaJungleV22`、`mobaSafeRouteV23`、`mobaTacticExecV24`、`mobaDetMathV25`、`mobaDetMathV26`、`mobaTacticExecV27` 全部是 `false`。`release_readiness` 的 `--expect-flag-false` 會逐一檢查。
- 旗標關閉時零影響的證據：`v26r_golden`、`hist_golden`、`match_golden_v21a`、`match_setup_3a`、`live_setup_3a`、`regress`／`regress2`（§5）。

### 1.2 沒有納入的東西

- **C1／C2（已淘汰的戰術）**：`src` 內沒有 `tacticExecV27.js`、沒有 `adaptive.v2.0-c1`／`-c2`、沒有 θ 參數（2026-12-02 用 `grep` 掃過）。`git diff HEAD feature/moba-sprint2a-recovery -- src` 只剩這三個檔的差異（`tacticExecV27.js` 新檔 672 行、`LogicEngine.js`、`simulationVersion.js`），它們只在 `feature/moba-sprint2a-recovery`。
- Codex Product Experience：沒有合併（§4）。

## 2. 版本守門與歷史 Golden

| 檢查 | 守什麼 | gate 組 |
|---|---|---|
| `check_simulation_version_gate` | 語意檔清單、各版本指紋；v27 重新登記 `91cef71dfc621472` | fi-v27 |
| `check_s2ar_resume_guard` ＋瀏覽器 `browser_check_fr_resume_guard`（桌機／390） | 恢復守門：E1～E3、simVersion 不符 ⇒ 作廢本場、不結算、不棄權 | fi-foundation／fi-browser |
| `golden_hist --check` | 歷史版本 v20～v26 的 Golden（27 項） | fi-v27 |
| `check_v26r_golden`、`check_c2_v25_golden`、`check_c1_legacy_golden` | v26、v25、v1 舊核心 | fi-v27／fi-det |
| `check_match_golden_v21a` | v20 的 39 案＋模板＋binding 共 146 項 | fi-v21a |
| `check_career_golden_v21_r2` | TD-61 旗標開啟模式的新 fixture | fi-v27 |
| `check_career_golden_v21`（舊 fixture） | **已知紅燈**：3/5 FAIL（TD-61，契約保留），單獨放在 fi-knownred，**不列入必要 gate**，結果照實記錄 | fi-knownred |

## 3. 效能等價斷言的稽核（「舊斷言修正」有沒有削弱等價檢查）

Foundation Recovery 改過 `tools/s2ar/check_perf_equiv.mjs` B 段的一條斷言（`a2346e7b`）：

| | 改之前（Sprint 2A Recovery 階段 2） | 改之後 |
|---|---|---|
| 逐 tick 全引擎摘要（`C1StateDigest.v1`）＋ticks／勝方／結束時間／最終摘要／擊殺／金幣 | 必須完全相同 | **不變**，仍然必須完全相同 |
| 優化組確實走 v27 | `findPathV27` 次數 ＞ 0 且 **≤ pathPlans** | 次數 **≥ pathPlans＋navMove 次數**，且 navMove ＞ 0 |
| 兩組做的事一樣多 | — | **新增**：兩組的 pathPlans 相同、navMove 次數相同 |
| 強制組完全沒走 v27 | 0 次、沒有快取 | 不變 |

- 為什麼要改：`_navMove` 和塔邊／撤退的輔助尋路也改走 `findPathV27` 之後，「≤ pathPlans」這個**上限**本來就不會成立。這條是「呼叫形狀」的斷言，不是等價性的斷言。
- 改完之後，等價判定（`cmp().identical`）一個字都沒動；覆蓋面的斷言反而多了兩條。

**突變測試**（臨時 worktree `fi-mut-m1`／`fi-mut-m2`，從 `ca853fb0` 開出，跑 `--part=W,A,B --seeds=6`，跑完即移除）：

| 突變 | 改了什麼 | 預期 | 結果 |
|---|---|---|---|
| M1 | 每 50 次搜尋，把回傳路徑最後一點的 x 加 1e-9 | 等價檢查要抓到 | **抓到**：27 項中 22 項 FAIL。A 段 v27 案逐 tick 第 56～111 tick 開始不同；B 段第 78 tick 起不同；對照組 v20／v24、接線 W、比對器 NEG 照常 PASS。exit 1 |
| M2 | `findPathV27` 照常執行，但不計搜尋次數（模擬「最佳化其實沒接上」） | 覆蓋斷言要抓到 | **抓到**：27 項中 22 項 FAIL。逐 tick 摘要完全相同（`first:-1`），但 A 段 v27 案「呼叫 0 次」、B 段「0 次 ≥ pathPlans＋navMove」不成立；對照組、W、NEG 照常 PASS。exit 1 |

證據：`C:\Users\ifikn\esmo-measure\foundation-integration\mutation\`（`m1.log`、`m2.log`）。
備註：`progress.txt` 裡的 `exit=0` 是紀錄腳本先執行 `$(date …)` 把 `$?` 蓋掉造成的；檢查本身在 FAIL 時是 `process.exit(1)`（第 192 行）。

## 4. Codex Product Experience：狀態與整合順序

| 項目 | 值 |
|---|---|
| 分支 | `feature/product-experience-v1` @ `d310b8df`（2026-11-29），與上一輪交叉核對時相同，**沒有新 commit** |
| worktree | `C:\Users\ifikn\.codex\worktrees\ESMO\cs-map-v2-beta-release-20261108`，工作目錄乾淨 |
| 基底 | 包含 `9b3a9ff0`（17 個 commit 在 main 之後） |
| 狀態 | 停在 Owner Review，沒有進 main ⇒ 依指示**不合併** |
| 試合併（`git merge-tree`，不落地） | 衝突只有 6 份只追加的交接文件（`09_技術債務清單`、`跨模型交接流程`、`00`、`04`、`05`、`08`）；`src/AppShell.jsx`、`tools/browser_check_cs_c5v_map_veto.mjs` 自動合併；**沒有語意檔衝突** |

**建議順序**：Foundation 先進 main（fast-forward），Codex 再 rebase。
- Foundation 可以 fast-forward，而且已經在 `9b3a9ff0` 上完整驗過；Codex 還沒有 Owner 結論。
- Codex rebase 時，6 份文件兩邊的節都保留；`AppShell.jsx` 是自動合併，仍要重跑 `02_Codex交叉核對.md` §3 的清單（恢復守門瀏覽器、bp9、CS 池）。
- **大型效能矩陣（F″ F1～F4、預熱、立即開戰）本輪不重跑**：Codex 整合後 UI 會變，數字一定作廢。下一次正式量測排在 Codex 整合之後（TD-TAC-73 那一輪）。

## 5. Release Gate（Target＝整合候選 SHA）

執行：`C:\Users\ifikn\esmo-measure\foundation-integration\final\run_fi.sh <SHA>`。每一組都用 `node tools/release_gate.mjs run --repo <worktree> --target-sha <SHA> --gate <名稱>`。依序單線執行，全程防睡眠。

| gate | 內容 |
|---|---|
| `build` | `npm run build`，`--record-bundle dist`（登記的 72 小時 build gate） |
| `fi-production` | `vite build --outDir …\final\build`（瀏覽器 gate 與手機 5654 用這份） |
| `fi-v27-preview-build` | v27 預覽 build（手機 5653 用；不是發布物） |
| `fi-foundation` | 恢復守門 71、存檔 b1b／b1c、Release Gate 工具自我測試（guard、safe-process、readiness、docs-carry、checkpoint、gate-policy、installed-tree、plan、ci-deploy、crossengine-checkpoint） |
| `fi-v27` | 版本守門、v27 骨架、效能等價（完整 40 seeds）、v26r／歷史 Golden、v24 層隔離、TD-61 新 fixture、TD-TAC-68、formal judge、tactic measure |
| `fi-det` | v25／v1 Golden、v1／v2 版本化範圍（`--real`）、C1／C2 隔離、DetMath、v31 戰術驗收、核心交錯 |
| `fi-moba` | verify 14 段：simulation_version、整合界線、v23 凍結、v24 六段、regress、regress2、progress25、presentation29b2、live_setup_3a、tactic_save_3a |
| `fi-platform` | Training、CS 系列／身分／池、**BP-9 原子提交（冪等結算）**、**BP-9 瘦身**、CS Replay |
| `fi-v21a` | Match Golden v21-A 146 項 |
| `fi-active` | verify 現役 7 段（runtime29、tactic24、experience26、talent27、stats28、cs23、match_setup_3a）＋flow09、dash10、grid guard、進度冪等 |
| `fi-knownred` | 舊 Career Golden v21（已知 3/5 FAIL，只記錄，不列入必要 gate） |
| `fi-browser` | MOBA 正常對戰＋Replay＋CS 切換（桌機／390）、**恢復守門（桌機／390）**、**bp9 結算 normal／fault**、**exit flush**、CS 池／veto／重新整理／Replay、CS 教練、縮放、戰術格窄螢幕 |

**本輪不跑**：F″ 效能矩陣與 P1／P2v2（見 §4）、四引擎（`src` 的數學核心沒有變；v27 的四引擎沿用 v26 的 80/80，等價由 `check_perf_equiv` 證明）。

結果：gate 只能在這個 commit 之後跑。跑完後，結果記在下一個純文件 commit 的本文件 §8，以及 repo 外的 Readiness 報告（`C:\Users\ifikn\esmo-measure\foundation-integration\readiness\`）。純文件 commit 依 `docs/ai/Release_Gate_SHA驗證.md` 的 docs-carry 規則處理。

### 5.1 第一個候選 `0e0e8a02` 的兩次執行（作廢，改用新候選）

| 次 | 時間（UTC） | 結果 | 原因 | 處理 |
|---|---|---|---|---|
| 1 | 04:16 | build、fi-production、fi-v27-preview-build 都在 12 秒內 exit 0xC0000005 | 認可記憶體 34.6／35.8 GB（連續開機 8 天，約 10 GB 對不上任何行程）。環境問題，不是產品問題 | 停止批次、只終止自己的行程。Owner 關掉 Chrome 後，可用認可記憶體回到 5.9 GB |
| 2 | 05:27 | 三個 build PASS；fi-foundation 10/13 | 見下 | 停止批次，修正後換新候選 |

第 2 次 fi-foundation 的 3 支紅燈，和 main `9b3a9ff0`（臨時 worktree `fi-main-ref`）對照後的判讀：

| gate | main | 本分支單獨跑 | 判讀 | 處理 |
|---|---|---|---|---|
| `check_crossengine_checkpoint` 28/29 | 29/29 | 28/29 | **真的問題**：TD-66 要求歷史四引擎工具與 `43d2b757` 完全相同，「只新增、不覆寫」；但 `tools/c2/judge_c2_crossengine.mjs` 在 Sprint 2A Recovery 第 1 階段（`a024e8fb`）被加了 `--sim` 參數（預設值不變），而且沒有任何地方用到它 | **還原成 main 的版本**（與 `43d2b757` 相同）。之後 v27 若需要四引擎判定，另寫新檔，不改歷史工具 |
| `check_gate_policy` 82/85 | 85/85 | 85/85；加 `ESMO_VERIFY_FLAT=1` 時 82/85，三項與批次內相同 | 執行器造成：`run.mjs` 替每支子行程設 `ESMO_VERIFY_FLAT=1`，而 gate policy 的設計就是「有 `ESMO_*` 覆寫變數就不給 72 小時」 | Release 工具自我測試的 job 不帶這個變數（`run.mjs` 的 `flat:false`）；gate 本身不改 |
| `check_checkpoint` 38/39 | 39/39 | 39/39（加不加變數都過） | 負載敏感：失敗那一項要求續跑的子案例在 0.1 分鐘逾時內完成，當時可用認可記憶體只剩約 2 GB | 不改；重跑若再紅，照實記錄 |

### 5.2 第二個候選 `82a0855a` 的結果（作廢，改用新候選）

- 十組 PASS（全部用原名直接產生收據）；`fi-browser` FAIL 11/12，原因是 `coaching_browser` 46/47「320px縮放後選中分頁完整可見」。
- 舊收據：25 張的雜湊在重跑前後都相同，舊的 FAIL 都沒有被覆蓋。Readiness：NO-GO，阻擋 1 項（`C:\Users\ifikn\esmo-measure\foundation-integration\readiness_final_20261204\`）。
- 根因：main 本來就有的 CS 分頁顯示漏洞，加上測試縮放太快，見 TD-76、Sprint 紀錄 2026-12-05 節。
- Owner 核准由 Claude 代修 CS，修正併入本分支。新的候選＝包含本節的 commit，所有必要 gate 在新 SHA 上集中跑一次。

## 6. 真機

待 Owner，方式見 `06_真機測試方式.md`。**沒有任何真機項目被標成 PASS。**

## 7. 其他整理

- v26 對照用的臨時 worktree `D:\OneDrive\文件\GitHub\ESMO\.sprints\fr-v26-ref`：
  - 確認 HEAD＝`9b3a9ff0`、沒有追蹤檔修改、沒有未追蹤檔（只有被忽略的 `node_modules` junction）。
  - 它的 build 保存在 `C:\Users\ifikn\esmo-measure\foundation-recovery\dist_v26ref_9b3a9ff0\`。
  - 確認沒有任何行程的指令列引用它。
  - 先只拆掉 junction 連結（共用 node_modules 前後都是 104 項），再 `git worktree remove`（沒有 `--force`），exit 0。
- CS 回放 fixture（git 忽略的證據檔）從 `C:\Users\ifikn\.codex\worktrees\ESMO\cs-foundry-circuit\` 唯讀複製進本 worktree，供 `cs_pool` 使用：
  - `confluence-match` 的 sha256 `5dc3c2e1…` 與 `review/cs-integration-20261107/BETA_RELEASE_R4_REVIEW.md` 的登記值相同。
  - `match-foundry-execute-b-830102-r14` 的 sha256 `931b85da…` 與 `CONTROLLED_QUOTA_ALLOCATION_REVIEW.md` 的登記值相同。
  - `dune-match` 的 `702d9ce8…` 在 repo 內沒有登記值，和上次發布使用的是同一個來源。


## 8. Release Gate 結果（Target `95dc8e643fa4e7a69e50337353b81c5fcea8042f`）

- 這個 Target 包含 CS 320px 分頁修正（TD-76，§5.2）。
- 跑法：`C:\Users\ifikn\esmo-measure\foundation-integration\final\run_c3.sh`，所有必要 gate 都用原名在同一個 SHA 上**集中跑一次**，依序單線，遇到第一個非 PASS 就停。這次沒有任何重跑。
- 時間：2026-12-04 17:57～21:20 UTC，共約 3 小時 23 分。
- 證據：`C:\Users\ifikn\esmo-measure\foundation-integration\final\`（`gates.progress` 是時間軸）。上一個候選的輸出移到了 `attempt12_82a0855a_nogo_20261204\`。
- 收據：`D:\OneDrive\文件\GitHub\ESMO\.git\esmo-release-gate\receipts\`，檔名含 `95dc8e643fa4`，共 11 張，全部直接 PASS。

### 8.1 每組結果

| gate | 結果 | 內容 |
|---|---|---|
| `build` | PASS | `npm run build`，`--record-bundle dist`（72 小時類） |
| `fi-production`／`fi-v27-preview-build` | PASS／PASS | 正式版 build、v27 預覽 build |
| `fi-foundation` | PASS 13/13 | 恢復守門、存檔 b1b／b1c、Release Gate guard 118、docs-carry 59、gate-policy 85、checkpoint 39 等 |
| `fi-platform` | PASS 7/7 | Training、CS 系列／身分／池、**BP-9 原子提交 1464/1464**、瘦身、CS Replay |
| `fi-v21a` | PASS | Match Golden v21-A |
| `fi-active` | PASS 5/5 | verify 現役 7 段＋flow09、dash10、grid guard、進度冪等 |
| `fi-v27` | PASS 10/10 | 版本守門、v27 骨架、**效能等價 66/66（40 seeds）**、v26r／歷史 Golden、v24 層隔離等 |
| `fi-det` | PASS 12/12 | v25／v1 Golden、版本化範圍、C1／C2 隔離、DetMath、v31 戰術驗收、核心交錯 |
| `fi-moba` | PASS | verify 14 段 |
| `fi-browser` | PASS 12/12 | 見 8.2 |
| `fi-knownred` | 沒有跑 | 舊 Career Golden v21 已知 3/5（TD-61），不列入必要 gate |

### 8.2 瀏覽器

| 檢查 | 結果 |
|---|---|
| MOBA 正常對戰＋Replay＋CS 切換（桌機／390） | 9/9、9/9 |
| 恢復守門（桌機／390） | 29/29、33/33 |
| bp9 結算 normal／fault | 12/12、28/28 |
| 離開頁面保底存檔 | 12/12 |
| CS 池／veto／重新整理／回放 | PASS |
| **CS 教練（含 320px 選中分頁）**／戰鬥消費 | **47/47**、PASS |
| CS 歷史報告縮放、戰術格窄螢幕 | 14/14、9/9 |

### 8.3 收據合法性與 Readiness

- 跑之前，228 張既有收據的雜湊和跑之後完全相同（`receipts_sha256_before_c3.txt`）。舊的 FAIL 都沒有被修改或刪除。
- `82a0855a` 的 FAIL 收據仍然存在，但它綁的是舊 SHA，所以不影響本 Target。
- Readiness（`95dc8e64`）：**GO，阻擋 0 項**。報告：`C:\Users\ifikn\esmo-measure\foundation-integration\readiness_c3_95dc8e64\readiness.html`。
- 最早到期：fi-production，2026-12-05 17:58 UTC。
- 本節所在的純文件 commit 依 docs-carry（TD-62）沿用上面的收據。沿用收據與最終 Readiness 寫在 Sprint 紀錄與結案報告。

### 8.4 沒有跑的項目

- F″ 效能矩陣、P1／P2v2：等 Codex 整合後再量（§4）。
- 真機（§6）。
