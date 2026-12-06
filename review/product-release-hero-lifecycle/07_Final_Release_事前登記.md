# Hero Revive v2 Final Release：事前登記

- 日期：2026-12-06
- 分支：`feature/moba-hero-revive-v2`
- worktree：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-hero-revive-v2`
- 本文件在下列正式量測**開始之前** commit：聖光 K4 補量、Career 施放率、三引擎復活事件。
- 復活 v2 原本的 PARTIAL 判定（`04_Phase2_執行紀錄.md`）保留為歷史，不改寫。

## 1. Owner 核准（2026-12-06）

1. **清除範圍**：
   - 核准目前的完整範圍：控制、沉默、定身、緩速、持續傷害、嘲諷、標記增傷、減療、重傷。
   - 保留不變：飛行中投射物、地面效果、冷卻、自然重生。
   - 不再調整復活的數值或語意。
2. **聖光 K4 補量**：
   - 一次獨立正式補量，使用新 seeds，656 seeds × 4 cell × 2 臂＝5,248 場，門檻 ±8pp。
   - 不合併舊資料，不重測時光或其他戰術，PASS 之前不追加量測。
3. **TD-85**：
   - 兩位英雄在 Chrome、Firefox、WebKit 上的實際復活事件、死亡／復活呈現、冷卻、負面狀態、Replay、結算。
   - Career 真實輸入的施放率。
   - 不要求原生數學跨引擎逐 tick 一致。
4. **TD-86**：區分 B/D 歷史發布契約與現役功能回歸，原驗收標準不變。
5. **整合與發布**：
   - 以上都通過後，以最新 origin/main 建正式整合候選。
   - 保留 B/D，只另外啟用 `mobaHeroReviveV30`。
   - 新對局用 career.v30；舊存檔與進行中比賽依原規則集恢復。
6. **push 與部署**：最終 SHA 的 Release Gate assert 成立後，才 fast-forward push main、Pages Deploy、Production Smoke。任何必要門檻不成立就停止，不繞過。

## 2. 凍結的候選

- **語意凍結點**：F0 `df0f37fb`。
  - `SIMULATION_SEMANTICS_FILES` 全部與 `df0f37fb` 逐位元相同。
  - `moba-sim.v30` 指紋仍是 `9f09fddf391df1ff`。
- 本登記之後，src 唯一允許的改動，是發布 commit 把 `src/featureFlags.js` 的 `mobaHeroReviveV30` 改成 true。這個旗標不在語意檔，也不進 balanceTool 規則集，所以不影響量測。
- 發布契約（`tools/rv2/check_rv2_release_contract.mjs` R3）會在最終 SHA 上驗證這件事。
- 量測工具：`tools/mfr/mfr_measure.mjs`，plan `revive2`／`rcareer2`，從 Phase 2 到現在沒有改過。

## 3. 聖光 K4 獨立補量

| 項目 | 內容 |
|---|---|
| 指令 | `node tools/mfr/mfr_measure.mjs --plan=revive2 --arms=B,D --from=941001 --count=656 --cells=shengguang:blue:STANDARD,shengguang:red:STANDARD,shengguang:blue:SWAPPED,shengguang:red:SWAPPED --out=C:/Users/ifikn/esmo-measure/rv2f/k4sg/k4sg.jsonl --workers=3` |
| seeds | 941001＋2i，i＜656（941001～942311）。在 repo 與 `C:\Users\ifikn\esmo-measure` 的所有 jsonl 裡都沒有出現過 |
| 場數 | 656 × 4 × 2＝**5,248**，上限就是這個數，不延長 |
| 臂 | B＝balanceTool.v30（復活 v2）、D＝balanceTool.v20（關） |
| 判定 | `node tools/rv2/rv2_k4sg_judge.mjs --file=<上面的 jsonl>`。統計與正式 K4 完全相同：seed 叢集 bootstrap B＝10,000，LCG 種子 20261205，95% 百分位 CI，依 seed 配對 |
| **PASS** | 以下全部成立：<ul><li>K4-shengguang（藍方效果 − 紅方效果）的 95% CI 落在 [−0.08, +0.08] 內</li><li>K1-D＝K2＝V1＝V2＝0</li><li>5,248 列完整、配對、0 錯誤</li></ul> |
| **FAIL** | 其他所有情況。FAIL 就停止發布：不重跑、不加 seeds、不重新判定、不與 921xxx 的正式資料合併 |
| 只報告 | K1-shengguang、K5-shengguang 藍／紅、V3 |
| 執行 | 單線（3 workers），期間不跑其他高負載工作 |

## 4. Career 真實輸入的施放率（TD-85）

| 項目 | 內容 |
|---|---|
| 指令 | `node tools/mfr/mfr_measure.mjs --plan=rcareer2 --arms=B,D --from=961001 --count=60 --cells=shengguang:blue,shengguang:red,shiguang:blue,shiguang:red --out=C:/Users/ifikn/esmo-measure/rv2f/career/rcareer2.jsonl --workers=3` |
| 輸入 | Career 正式路徑 `prepareLiveMatch`、真實的 Career 玩家／陣容／預設配置（tier mid），復活英雄放在該邊的 5 號位。藍方＝玩家隊、紅方＝AI 隊 |
| seeds／場數 | 961001～961119（60 個）× 4 cell × 2 臂＝**480** |
| 判定 | `node tools/rv2/rv2_career_judge.mjs --file=<jsonl>` |
| **PASS** | 以下全部成立：<ul><li>K1-shengguang、K1-shiguang 都通過：每場施放點估計 ≥ 0.25，且 95% 下界 > 0.10</li><li>K1-D＝K2＝V1＝V2＝0</li><li>資料完整</li></ul> |
| 只報告 | 各邊施放率、K4／K5（Career 兩邊不對稱）、V3 |

## 5. 三引擎實際復活事件（TD-85）

工具 `tools/rv2/browser_check_revive_events.mjs`：

- 跑在 v30 隔離預覽：`tools/rv2/vite.v30-preview.config.mjs`，hook 為 `tools/rv2/rv2_preview_hook.js`，只讀。
- 探針是 `tools/rv2/rv2_revive_probe.js`。它以不可列舉的方式包住 `tick`／`pushFx`，只讀、不改比賽。
  - Node 驗證：掛與不掛的整場狀態摘要 4/4 相同。
  - 陰性對照：掛在 v29（v1）上時，13 次復活中 13 次判出冷卻被重置、5 次判出殘留狀態。
- 引擎：
  - Chrome（本機安裝的 Google Chrome，經 Playwright channel）；
  - Firefox、WebKit（Playwright 版本）。
  - WebKit 不是 Safari，不得當成 Safari 認證。

**batch 模式**（每個引擎一次）：

- seeds 951001＋2i，i＜16；兩位英雄交替；藍紅每兩個交換一次。
- setup 在 Node 以 rcareer2（career.v30、Career 真實輸入）建立，在頁面內用正式組裝路徑 assemble 後跑完。
- 檢查：
  - B1：版本與規則集；
  - B2：每位英雄在該引擎至少 3 次復活；
  - B3：每一次復活都通過全部檢查——陣亡→存活、血量比例、deathAt 清除、自然重生尚未到、冷卻逐值保留、上一個生命週期負面狀態清空；探針錯誤 0；
  - B4：至少 1 次復活前帶有負面狀態並被清空。

**ui 模式**（每個引擎 × 每位英雄一次，共 6 支）：

- 流程：真實玩家路徑。Ban/Pick 第一手選該英雄，4 倍速即時觀戰，直到該英雄完成第一次復活的呈現窗口，之後按快速完成。
- 檢查：
  - U1：career.v30／moba-sim.v30；
  - U2：該英雄實際復活隊友，本場所有復活都通過探針；
  - U3：被復活者的觀戰 HUD，施放前顯示陣亡倒數、施放後顯示等級；
  - U4：恰好新增 1 筆交易，結算收據 `rs`＝career.v30；
  - U5：Replay 時間軸在施放前 1 秒顯示陣亡、施放後 2 秒顯示存活；
  - U6：Replay 返回不重發獎、重新整理帳本不變、0 頁面例外。
- 如果該英雄在即時觀戰中沒有復活任何人，就記錄並另開一場，最多 4 場。4 場都沒有就判 FAIL。

**全部 9 支都要 PASS**（3 batch＋6 ui）。不要求原生數學跨引擎逐 tick 一致（TD-TAC-63）。

## 6. TD-86（已完成，`fd5b02f4`）

- `tools/prr/check_bd_release_contract.mjs`：判定對象固定為已發布的樹 `fe211c53`，在任何分支上都是 8/8；標準與常數不變。
- `tools/prr/check_bd_feature_active.mjs`：在目前的樹上驗 B/D 的旗標、規則集與 setup 不受 B/D 影響、接線、歷史戰報（5 項）。

## 7. 整合與發布（第 3～5 節全部 PASS 才進行）

1. **整合候選**：
   - 先 `git fetch` 確認最新 origin/main。目前是 `fe211c53`，本分支是它的後代，可以 fast-forward。
   - 若 main 已前進，就把它合併進來並重跑全部 Gate。
   - 發布 commit 只做三件事：
     - `src/featureFlags.js` 的 `mobaHeroReviveV30: true`；
     - 加入發布契約；
     - 更新交接文件。
   - 其他戰術旗標、`mobaHeroReviveV29`、`mobaPushCommitV29` 維持 false。
2. **發布契約** `tools/rv2/check_rv2_release_contract.mjs`（秒級），檢查：
   - 旗標；
   - 版本 v30 與指紋；
   - 語意檔與 `df0f37fb` 相同；
   - src 範圍；
   - 正式規則集＝career.v30，關掉 V30 時回到 career.v20；
   - 已落盤的 career.v20 等規則集在發布旗標下仍可恢復，且維持原規則集；
   - 新開局的 setup 走 heroRevive v2。
3. **Release Gate**（`tools/release_gate.mjs run`，收據綁最終 SHA）：
   - build、正式 build 的旗標；
   - 發布契約、B/D 歷史契約與現役回歸、v30 群組、history、save、runners、knownred（分數與 MFR 相同才算維持）；
   - K4 與 Career 判定重跑（讀已凍結的 jsonl）；
   - 瀏覽器流程、TD-85 的 9 支。
   - 然後跑 `release_readiness` 與 `release_gate assert`（`--expect-remote-main`、`--require-ancestor`）。
4. **推送與部署**：
   - fast-forward push main（不 force），Pages 部署成功；
   - 正式站 bundle 與 CI 等價 build 逐檔比對；
   - Production Smoke 單線，遇到第一個非 PASS 就停。
     - 項目：Phase 1 清單，加上正式站復活流程——Chrome／Firefox／WebKit 的真實玩家路徑，結算收據 `rs`＝career.v30。
   - 部署後再跑 assert。
5. **停止條件**：任何必要門檻不成立，就停在那一步、照實回報，不繞過、不放寬。

## 8. seeds 使用紀錄（本輪）

| 區段 | 用途 |
|---|---|
| 941001～942311 | 聖光 K4 補量（正式） |
| 961001～961119 | Career 施放率（正式） |
| 951001～951031 | 三引擎 batch（證據） |
| 959001～959007 | 工具 dev（只用來除錯，不判讀） |
