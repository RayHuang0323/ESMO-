# Sprint 2A Recovery 事前契約素材 B：版本策略與技術債（唯讀研究）

工作目錄：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-sprint2a-recovery`（HEAD `e7adcef7`）
方法：只讀檔、Grep、`git log/show/diff`；沒有跑任何 gate、模擬、build 或瀏覽器。文中寫「推論」的地方都是讀程式得出的結論，沒有實跑驗證。

---

## 0. 一頁摘要

| 題 | 狀態 | 一句話結論 |
|---|---|---|
| 1 v27 步驟 | 已答 | 開版號一定要改的：src 3 支＋tools 8～9 支，再加 v27 自己的 Golden（工具＋fixture）⇒ 約 12～14 支。v20～v26 不會變，靠三件事：①語意 gate 只比「目前版本」那一格；②祖先的指紋用 git 物件、在它自己的凍結 commit 上、用那個 commit 自己的清單重算（B5）；③祖先的逐 tick Golden（B4／B6）。 |
| 2 TD-TAC-68 | 已答 | 不開 v27、直接把三支檔案移進清單 ⇒ v26 的指紋 `360474218ca774b9` 一定會變，要讓它變綠只能覆寫，違反硬性限制。**建議選項 A＋B**：三支檔案跟 v27 開版同一個 commit 移進清單（v26 的值不動）；另外為 v25／v26 加上「凍結檔案雜湊釘點」。 |
| 3 TD-74 | 已答 | 同類 bug 還有一處：`tools/v26r/v26r_golden.mjs:63` 也是 `HEAD^{tree}`，被 try/catch 吞成 null，正式 fixture 的 `gitTree` 因此是 `null`。修法是改用 `execFileSync("git", [...])`。改 runner 會讓它在 checkpoint manifest 裡的工具雜湊變掉，舊 checkpoint 無法 `--resume`；但不影響 Release Gate 的版本（`1.1.0`）。 |
| 4 TD-75 | 已答 | 競態位置：輪詢迴圈先看到按鈕，`clickVisible` 再去找時按鈕已經不見。外部的 P2v2 工具（`perf_browser_p2v2.mjs:42`）寫法相同；repo 內另外三支 perf 工具是在同一次 evaluate 裡找到並 `.click()`，沒有這個競態。 |
| 5 戰績標記 | 已答 | 最適合放標記的地方是結算收據（`settleMatchResult.js:153-162`），規則集的來源是 `session.activeMatch.config.ruleset`。帳本瘦身用的是白名單 `LEDGER_KEEP`（`saveSlim.js:95`），沒列進去的欄位會被丟掉；摘要每筆有 220 字元的上限（`check_bp9_slim_p0b:330`）。 |
| 6 回退原則 | 已答 | 「沿用落盤的規則集」這條規則確實存在。但有 5 類例外會**靜默**改用目前旗標，或在同一個 rulesetId 下跑出不同行為。最大的一個：`useLocalServer` 丟掉了 `source`，恢復失敗沒有任何訊號。 |
| 7 TD-61 | 已答 | 現在的 gate 無論 src 旗標開或關，live 案永遠解析成 `career.v20`。所以 v21 開啟的契約**驗不到**，原 fixture 的 40 案也已經沒有任何現存規則集能重現。另外 `check_career_golden_v21` 的 P2 推論目前就是紅的。 |

---

## 1. 新增後繼版本（moba-sim.v27／career.v27）要碰的檔案

### 1.1 v25→v26 的實際做法（範本）

- 候選版本的 commit 是 `6d0969ee`，src 改了 12 支，tools 新增或修改了 c2 系列（`git show --stat 6d0969ee`）。
- 凍結是 `e3a7c87e`；重新凍結是 `dcb54cd7`（`simulationVersion.js:733-734`，`da35b3af…` → `360474218ca774b9`）。`c3918f2b..e7adcef7` 之間，src 只改了 `simulationVersion.js` 的那一行（`git diff c3918f2b e7adcef7 -- src`）。

### 1.2 v27 開版一定要碰的位置

**src（3 支，不含玩法本身的實作）**

| 檔案:行 | 要改什麼 |
|---|---|
| `src/platform/contracts/simulationVersion.js:69` | `MOBA_SIMULATION_VERSION = "moba-sim.v27"` |
| `simulationVersion.js:73` | `KNOWN_SIMULATION_VERSIONS` 加 v27（舊版本不刪） |
| `simulationVersion.js:113-283` | `SIMULATION_SEMANTICS_FILES`：若採 TD-TAC-68 選項 A，在這裡加入三支數學檔 |
| `simulationVersion.js:299-321` | `KNOWN_TRANSITIVE_GAPS`：同時移除那三支 |
| `simulationVersion.js:734` 之後 | `SIMULATION_SEMANTICS_FINGERPRINTS` 新增 `"moba-sim.v27"`。v26 那一行不動，註解改成「v26 凍結於 dcb54cd7」 |
| `src/platform/contracts/matchRuleset.js:199-212` | 仿 `v26Of` 寫 `v27Of`（從 v26 衍生：`.replace(".v26", ".v27")`），並登記 `career.v27`／`balanceTool.v27`。v20～v26 的物件一個欄位都不能動，因為整份 ruleset 都進 setup 雜湊（`matchRuleset.js:219`，`matchSetup.js:51-58`） |
| `matchRuleset.js:220-238` | `TACTIC_KINDS_BY_RULESET` 加兩個鍵 |
| `matchRuleset.js:111-123` | 若 v27 有新的層或新旗標：加進 `*_RELEASE_FLAG`。`RELEASE_FLAGS` 會自動合併 |
| `matchRuleset.js:257-260` | `resolveRulesetForMode` 的選擇鏈加一層（例如 `on("mobaXxxV27") ? "career.v27" : …`） |
| `matchRuleset.js:286-363` | 若有新的層值：`validateRuleset` 加允許值，並在 RS-1 的分支要求對應的正式旗標 |
| `src/featureFlags.js:129-141` 附近 | 新旗標，預設 `false`（硬性限制） |

**tools：因為「多一個版本」會變紅、或寫死 v26 的 gate／工具（8～9 支）**

| 檔案:行 | 寫死了什麼／為什麼會紅 |
|---|---|
| `tools/lib/mobaVersionedScope.mjs:38` | `FROZEN_HISTORICAL_FINGERPRINTS` 要加 `"moba-sim.v26": "360474218ca774b9"` |
| `mobaVersionedScope.mjs:48-54` | v26 那一列要補 `frozenAt: "dcb54cd7"` 和 `golden: <版本無關、可輸出 --json 的 v26 Golden 檢查>`。否則它當 v27 的 parent 時，會被 B5（`:137-141`）和 C7 規則（`check_c2_versioned_scope.mjs:47-49`）拒絕 |
| `mobaVersionedScope.mjs:40-55` | 新增 `"moba-sim.v27"` 列：`parent: "moba-sim.v26"`，`changedSrc` 列出相對 `dcb54cd7` 改過的每一支 src（步進檢查 `:125-128`）。標頭 `:39` 寫明：加列需要 Owner 核准的版本，以及它自己的 legacy-golden 證據 |
| `tools/check_c2_versioned_scope.mjs:30,34,42-52` | 寫死 `V26`／`V25`、chain `["moba-sim.v26","moba-sim.v25"]`；C8 拿「v27 接在鏈上」當反例，v27 真的存在之後這個反例就不成立，要改用 v28 |
| `tools/check_c1_isolation.mjs:46-47` | K1：帶 `mathKernel` 的規則集清單寫死 4 個（v25×2、v26×2）。v27 從 v26 衍生後也有 `mathKernel`，這條會紅 |
| `tools/check_c2_isolation.mjs:62-64` | I1 同上；I2（`:72`）是旗標組合的預期，要補上 v27 的組合 |
| `tools/check_match_setup_3a.mjs:433-439` | V3 寫死「目前版本是 moba-sim.v26」，並要求 6 個指紋互不相同。要改成 v27，加上 v26＝`360474218ca774b9` 的釘值，集合大小改 7 |
| `tools/check_v26r_golden.mjs:61-64` ＋ `tools/v26r/v26r_golden.mjs:51-56,197-198` | F2 要求 `fp.simVersion`（目前版本）＝fixture 的 `moba-sim.v26`，而且「目前清單算出的指紋」＝v26 的登記值。開 v27 之後會變 **BLOCKED**。要改成「fixture 指紋＝登記的 v26 值；v26 由 git 物件在 `dcb54cd7` 重算」（等同 B5），不能拿目前的清單去算 |
| `tools/release_readiness.mjs:25` | `DEFAULT_FORMAL_FLAGS` 要加 v27 的新旗標（否則「正式旗標被打開 ⇒ NO-GO」對它無效）；`check_release_readiness.mjs:87-89` 的自我測試可以比照 v26 再補一條 |
| `tools/lib/careerLiveInputs.mjs:29-33` | 研究用輸入要加 `"career.v27"` 鍵 |

**視需要（v27 要做四引擎、互鎖、裝置測試時才碰）**：`tools/c2/judge_c2_crossengine.mjs:57`（寫死 `sims === ["moba-sim.v26"]`）、`tools/check_c1c2_kernel_interleave.mjs:27,68`、`tools/v26r/device/*`（`device_check.js:15,340`、`gen_expected.mjs:42`，都寫死 v26），以及 **v27 自己的逐 tick Golden**（新工具＋新 fixture；`mobaVersionedScope.mjs:39` 要求要有）。

**不用改的**：
- `tools/check_simulation_version_gate.mjs`：版號從常數推導（`:227`）。
- `tools/check_c1_versioned_scope.mjs`：用 `CUR`（`:12,28`）。
- `tools/check_layer_isolation_v24.mjs:168-170`：走 `successorChain`。
- `tools/c1/run_crossengine_checkpoint_v2.mjs:52,64`：讀常數。
- `src/platform/tactics/capabilityRegistry.js:355-374`：用 `minSimVersion` 數字比較，v27 自然 ≥ v21。題目寫的 `src/platform/contracts/capabilityRegistry.js` **不存在**，實際路徑是 `platform/tactics/`。
- Challenge：`matchRuleset.js:282` 只對應 v20／v21，`challengeRunner.js:71` 用 `CHALLENGE_SIMULATION_VERSION`，v27 不碰。

**已經是歷史紅燈、v27 不會讓它更糟（但不要誤判成回歸）**：
- `check_moba_objective_stakes_v16.mjs:71`：斷言目前版本是 v21。
- `check_release_markers_3aB.mjs:58`：同上，斷言 v21。
- `check_tactic_truth_3a` T2：過期判定比對 `MOBA_SIMULATION_VERSION` 字串（`tools/lib/tacticMeasureProvenance.mjs:83-85`）。推論自 v22 起就已過期；開 v27 之前請先在事前契約確認它的現況。

### 1.3 保證 v20～v26 不變的機制

1. **語意 gate 只比「目前版本」那一格**：`check_simulation_version_gate.mjs:134-137`。舊版本的值是歷史紀錄，gate 不重算（`simulationVersion.js:355-358`）。
2. **歷史指紋用 git 物件重算**：`mobaVersionedScope.commitFingerprint`（`:77-84`）在指定 commit 上讀**那個 commit 的** `simulationVersion.js` 清單，再算指紋。
   - A2：`053fd582` 上算出 v24 的值（`:110-111`）。
   - B5：每個祖先在自己的 `frozenAt` 上重算（`:137-141`）。
3. **凍結表**：
   - `FROZEN_HISTORICAL_FINGERPRINTS` 由 B3 檢查（`mobaVersionedScope.mjs:38,131`）。
   - `check_match_setup_3a` V2 釘住 v1～v20 整張表的雜湊（`:425-428`），V3 釘住 v21～v25 的字面值（`:433-439`）。
4. **後繼鏈的變更檔清單（B2）**：分兩層檢查，累積（相對 `053fd582`）與步進（相對 parent 的 `frozenAt`）。不在登記清單裡的 src 改動、或工作樹不乾淨，都會失敗（`:117-130`）。
5. **逐 tick Golden**：
   - B4：v20～v24 用 `check_c1_legacy_golden`。
   - B6：祖先各自的 Golden，v25 用 `check_c2_v25_golden.mjs`，fixture 在 `eb28fbb9` 錄製（`:142-143`）。
   - v26 另外有兩份：`check_c2_isolation` I8 的 4 個整場釘點（`tools/fixtures/c2_pins_v26.json`，`:169`），以及 `check_v26r_golden` 的 18 場逐 tick。
6. **規則集物件不可改**：整份 ruleset 進 setup 雜湊。`matchSetup.js:154-171` 的正式規則集鎖定規則：除了布林層可以關，其他都必須等於登記值。

---

## 2. TD-TAC-68（三支數學檔沒有進指紋）

### (a) 指紋怎麼算、存在哪裡

- **檔案**：`SIMULATION_SEMANTICS_FILES`（`simulationVersion.js:113-283`），依清單順序。`KNOWN_TRANSITIVE_GAPS`（`:299-321`）**不進**指紋。
- **雜湊方式**：`check_simulation_version_gate.mjs:62-83`。
  1. 每一支先用 esbuild 正規化：只去空白與註解，不改識別名、不重寫語法（`minifyWhitespace:true, minifyIdentifiers:false, minifySyntax:false, legalComments:"none"`）。
  2. 逐檔把 `路徑 + "\0" + sha256(正規化碼) + "\n"` 餵進外層 sha256，取前 16 個 hex。
  3. `mobaVersionedScope.fingerprintOfSources`（`:66-75`）是同一個演算法的複本；`v26r_golden.mjs:51-56` 也用它。
  4. 指紋隨 esbuild 版本而定（`check_simulation_version_gate.mjs:27-28`）。
- **存放位置**：
  - 權威值在 `SIMULATION_SEMANTICS_FINGERPRINTS`（`simulationVersion.js:338-735`）。
  - 副本：`mobaVersionedScope.mjs:38,42,49`，`check_match_setup_3a.mjs:433-439`。
  - 綁了 `360474218ca774b9` 的 fixture／工具：`tools/fixtures/v26r_golden_3fd86223.json`、`side_bias_registration_v26r.json:8`、`side_bias_result_career_v26r.json:6`、`tools/v26r/device/{device_check.js:15, expected.json:4, gen_expected.mjs:27}`。
  - `check_crossengine_checkpoint.mjs:28` 只是在自我測試裡借用這個字串，不受影響。
- **註解不一致**：
  - `:732` 寫「v26 語意清單加入 detHypot.js、simMathContext.js」，`:730` 寫「v25 語意清單加入 detMath.js」。實際上這三支都在 GAPS（`:316-320`）。
  - 所以 **v25 的 `15a8c67f3bcea44a` 一樣沒有涵蓋 detMath**，TD-TAC-68 也適用於 v25。
  - `review/moba-v26-readiness/02_影響分析.md:85` 也記錄了：「改了 DetHypot 的算法，`360474218ca774b9` 不會變」。

### (b) 若不開 v27、直接把三支移進清單

只有**目前版本**那一格的實算值會變；v20～v25 的值由各自 commit 的清單重算，不受影響。

| 會紅／BLOCKED 的地方 | 位置 | 原因 |
|---|---|---|
| `check_simulation_version_gate` 核心檢查 | `:134-137` | 實算 ≠ `360474218ca774b9`。唯一讓它變綠的方法是覆寫 v26 的值 ⇒ **違反硬性限制** |
| `mobaVersionedScope` B1 | `:115-116` | `fpNow` ≠ v26 登記值 ⇒ 版本化範圍整體 `ok=false` |
| ↳ 連帶會紅 | — | `check_c1_versioned_scope`、`check_c2_versioned_scope` C1、`check_layer_isolation_v24` I6（`:170-177`）、三支歷史 v24 gate（`check_cal_parity_v24` C3、`check_s15_preflight_v24` P5、`check_s2_contract_v24` T13b；見 `mobaVersionedScope.mjs:4`） |
| `check_v26r_golden` F2 | `:61-64` | fixture 的 `360474…` ≠ 實算 ⇒ **BLOCKED**；`v26r_golden --capture` 會拒絕錄製（`v26r_golden.mjs:198`） |
| `tools/v26r/device/device_check.js:340` | — | 出現指紋不符的警告 |
| 不受影響 | — | v20～v25 的凍結值（A2／B5 用歷史 commit 的清單）、`check_match_setup_3a` V2／V3（只讀登記值）、`run_crossengine_checkpoint_v2` 的 `recordEnv.fingerprint`（讀登記值，`:52`） |

如果真的覆寫 v26：上表全部、`side_bias_*_v26r.json`、`v26r_golden_3fd86223.json`、`device/expected.json` 都會變成「錄在舊指紋上」的證據，B／C／D 都得重錄（`review/moba-v26-readiness/04_啟用評估.md:32` 已經估到這一點）。

### (c) 不改 v26 既有指紋、但從 v27 起涵蓋三支檔案的選項

| 選項 | 做法 | v26 指紋 | 要不要重錄 Golden | 防護強度 | 成本 |
|---|---|---|---|---|---|
| **A 清單跟著版號走**（最小） | 三支檔案和 v27 開版**同一個 commit** 移進 `SIMULATION_SEMANTICS_FILES`（GAPS 同時刪掉）。v26 登記 `frozenAt: "dcb54cd7"`。B5 在 `dcb54cd7` 用那個 commit 的清單重算，仍然得到 `360474218ca774b9` | **不變** | 不用 | v27 起三支有指紋保護。但 v26、v25 的規則集還留在程式裡，之後有人改 `detHypot.js`，v26 的指紋看不出來，只剩 v26 的 Golden（I8 的 4 場、v26r 的 18 場）抓得到 | 低：不用多寫工具，只是第 1 題那些檔案 |
| **B 舊版本的凍結檔案雜湊釘點**（建議與 A 一起做） | 新增 `FROZEN_SEMANTIC_FILE_PINS = { "moba-sim.v25": { detMath.js: <語意 sha> }, "moba-sim.v26": { detMath.js, detHypot.js, simMathContext.js } }`。用同一套 esbuild 正規化，在 `check_simulation_version_gate`（或 `mobaVersionedScope` 新增 B7）檢查：只要 v25／v26 的規則集還在 `MATCH_RULESETS`，這幾支就必須等於釘值。這是把 `check_det_hypot_c2` D0（`:33-34`，只管 detMath、比原始位元組）推廣成正式 gate | **不變** | 不用 | 強：任何會改到 v25／v26 行為的數學檔改動都會紅。代價是強迫 v27 用「寫時複製」：要新數學就寫新檔（例如 `detHypotV2.js`），不能改共用檔。這也符合「不開 C3」 | 中：一張常數表、一段檢查、正負向自我測試各一條 |
| **C 每個版本各自的檔案清單＋補充指紋** | 改成 `SIMULATION_SEMANTICS_FILES_BY_VERSION`，另開 `SIMULATION_SEMANTICS_FINGERPRINTS_FULL`（或 `coverage: "v2"`）替 v26 **另外登記**一個涵蓋三支檔案的指紋。原本的 `360474…` 原樣保留，當歷史憑據 | 原值不變，另加一個新值 | 不用重錄。程式沒變，但 v26 的 Golden 要重跑一次確認 18／18、4／4 | 最強：v26、v27 都有完整指紋 | 高：gate、`mobaVersionedScope`（B1／B5）、`v26r_golden.currentFingerprint`、`check_match_setup_3a` V4／V6、`mobaIntegrationScope` 都吃同一個清單，全部要改成「依版本取清單」 |
| ✗ D 覆寫 v26（對照） | 直接移入清單，重新登記 v26 | **變** | 要（B／C／D 全部重來） | — | 違反硬性限制，不考慮 |

**建議 A＋B**：成本最低，不碰任何 v26 證據，而且補上了 A 留下的唯一缺口。如果 Owner 想要「每個版本都有一個完整指紋」，才考慮 C。

### (d) 現有補償機制各自擋得住什麼

| 機制 | 擋得住 | 擋不住 |
|---|---|---|
| `check_det_hypot_c2` **D0**（`:33-34`） | `detMath.js` 和 `eb28fbb9` 之間任何一個位元組的差異，連註解都算 | `detHypot.js`、`simMathContext.js` 完全不管。而且它是精度工具，不在日常 gate 路徑上（verify 沒有這一段，推論） |
| `check_c2_versioned_scope` **R1**（`:54-72`，要加 `--real`） | 證明「原生 hypot 分支差 1 ulp」時，v25 Golden 和 v20～v24 Golden 都會紅，而且工作樹不乾淨會被拒絕 | 只示範了**原生**分支。det.v2 分支（`current.det ? detHypot(...)`）的改動，v20～v25 的 Golden 看不出來，因為它們不走 det.v2。另外它只是一次性的檢定力示範，不是對現行程式的守門 |
| `mobaVersionedScope` **B2**（`:117-130`） | 目前版本是 v26 時，`detMath.js` **不在** v26 的 `changedSrc` 裡（`:51-53`），所以自 `eb28fbb9` 以來改它 ⇒ 步進檢查失敗；工作樹不乾淨也會失敗 | `detHypot.js`、`simMathContext.js` **在** v26 的 `changedSrc` 裡 ⇒ `c3918f2b` 之後再改這兩支，B2 照樣放行。開 v27 之後，只要 v27 的 `changedSrc` 列了它們，B2 也照樣放行 |
| 實際抓得到 det.v2 行為改變的 | `check_c2_isolation` I8（4 場整場雜湊）、`check_v26r_golden`（18 場逐 tick）、`check_det_hypot_c2` H5（36 組特殊值的固定期望） | 這三個都不是指紋，而且沒有一個和「v26 指紋」連動 |

---

## 3. TD-74（`execSync` 字串經過 cmd.exe）

### 3.1 同類風險清單（`tools/` 下 `execSync` 共 50 處、27 支檔案）

| 位置 | 字串 | 風險 |
|---|---|---|
| `tools/c1/run_crossengine_checkpoint_v2.mjs:31` | `"git rev-parse HEAD^{tree}"` | **確定會壞**：`^` 被 cmd 吃掉，exit 1，啟動即失敗（TD-74 本身） |
| **`tools/v26r/v26r_golden.mjs:63`**（新發現） | `git("git rev-parse HEAD^{tree}")`，helper 在 `:48` 是 `execSync(c, …)` 加 try/catch | **確定會壞，而且是靜默的**：回傳 `null`。正式 fixture `v26r_golden_3fd86223.json` 的 `provenance.gitTree` 就是 `null`，可以佐證 |
| `tools/measure_exclusion_v21b1_3aB.mjs:231,364`、`measure_exclusion_v21b2_3aB.mjs:231,364` | `` `git log -1 --format=%H -- …` `` | 低：cmd 的命令列模式裡，沒有配對的 `%H` 會照原樣保留。但它屬於同一類，換到 `.cmd` 或批次環境就會壞 |
| `tools/check_cal_parity_v24.mjs:59` | `` `git apply --check "${patch}"` `` | 低：路徑含 `"` 或 `%` 時會壞 |
| 字串內插、內容來自變數（目前內容安全） | `capture_match_golden_v20.mjs:104`、`capture_match_golden_v21a.mjs:43`、`check_cal_parity_v24.mjs:23`、`check_s15_preflight_v24.mjs:75`、`lib/studyRunner.mjs:35`、`v26r/device/gen_expected.mjs:67`、`v26r/device/vite.v26-device.config.mjs:26`、`verify.mjs:263`，以及 `measure_*_3c.mjs`／`replay_evidence_carryforward_3a.mjs` 的 `${meta.gitHead}`／`${STUDY_PATHS}` | 目前的呼叫字串都不含 `^ % & \| < > "`（逐一 grep 過），但 helper 本身就是 shell 字串介面，日後傳 `HEAD^`、`@{u}` 之類的參數就會中 |
| `check_det_hypot_c2.mjs:33`、`check_tactic_replication_3a.mjs:296` 等其餘固定字串 | 不含特殊字元 | 無 |

### 3.2 最小修法

`run_crossengine_checkpoint_v2.mjs:30-32` 三行改成 `execFileSync("git", ["rev-parse", "HEAD^{tree}"], { cwd: ROOT, encoding: "utf8" })`（其餘兩行同樣改法，`import` 也要一起換）。`v26r_golden.mjs:48,60-63` 的 helper 改成 `git(...args)`，內部走 `execFileSync("git", args, …)`，這樣 `gitTree` 才會有值。

### 3.3 改這支工具的連帶影響

- **checkpoint 的工具雜湊會變**：
  - runner 把自己列進 `tools`（`run_crossengine_checkpoint_v2.mjs:56`，`fileURLToPath(import.meta.url)`）。
  - `checkpoint.mjs:52` 存下 sha256；`:114` 在 `validate()`（續跑時）比對 ⇒ 舊 checkpoint 一律 `BLOCKED tool:run_crossengine_checkpoint_v2.mjs`，無法 `--resume`。
  - 已完成的 checkpoint 要匯出時，`verifyIntegrity`（`:150-164`）不比對工具，但會要求 `candidateSha === head`（`:154`）。修工具一定會產生新 commit ⇒ 舊 SHA 的 checkpoint 只能在舊 SHA 上匯出。
  - 如果曾經用 `ComSpec` → Git Bash 的暫時做法建立過正式 checkpoint，修完要在原 SHA 上收尾，不要在新 SHA 上續跑。
- `crossengineCheckpoint.mjs` 的 `CROSSENGINE_CP_VERSION = "crossengine-checkpoint/2"`（`:22`）不受影響，除非刻意升版。`check_crossengine_checkpoint` 的自我測試用合成的 `toolA`（`:76`），不受影響。
- **Release Gate**：`RELEASE_GATE_VERSION = "1.1.0"`（`tools/lib/releaseGate.mjs:39`）只看 `releaseGate.mjs` 本身，不受影響。但收據綁 target SHA，任何修工具的 commit 都會讓舊 SHA 的收據對新 SHA 無效。這是本來就有的機制，不是這次修法造成的。
- `v26r_golden.mjs` 在 `HARNESS_FILES` 裡（`:43-44`）：修它會讓 `check_v26r_golden` 印出「harness 檔與錄製時不同」。那只是一則 `note`，不算失敗（`check_v26r_golden.mjs:65-66`）。

---

## 4. TD-75（`perf_browser_v26r.mjs` 準備流程的點擊競態）

### 4.1 競態在哪裡（`tools/v26r/perf/perf_browser_v26r.mjs:263-274`）

1. `:268`：先用 evaluate 讀 `prep-primary-action` 的狀態。
2. `:270`：看到 `!state.disabled`，就呼叫 `clickVisible(...)`。
3. `clickVisible`（`:185-191`）做**第二次** evaluate 重新 `querySelectorAll`；找不到就丟 `HarnessError("UI action absent …")`（`:188`）。
4. 找到之後還有第三段：`clickFpsDNative`（`tools/browser/fpsReplayUiProbe.mjs:47-68`）用 CDP `DOM.querySelector` 再找一次，找不到就丟 `原生UI互動找不到已驗前提的selector`（`:50`）。

CPU 6× 降速下，「返回進行中的對戰」在第 1 步和第 3、4 步之間就被換掉了，所以變成 HARNESS_FAIL。

### 4.2 不改量測語意的修法

量測窗口全部在 prep 之後：`homeWallMs` 在 `:246-249`，`loadToBattle` 從「開始載入」的點擊起算（`:290-297`）。prep 只是導航，所以改它不影響任何指標。

- **修法 1（建議，最小）**：在 prep 迴圈裡容忍「按鈕消失」。
  - `clickVisible` 加 `{ optional: true }`：找不到就回 `false`，不丟例外。
  - `native()` 丟出「找不到 selector」時，也在迴圈內視為「畫面已前進」，`ev.stages.push({ vanished: true })` 記一筆。
  - 下一圈本來就會檢查 `hero-picker`／`confirm-draft`（`:267`），15×SLOW 的上限照舊。
  - 其他階段（draft、確認、開始載入）維持嚴格。
- **修法 2**：把「判斷可按＋標記」合成一次 evaluate（現在 `:268` 和 `:186` 是兩次）。
  - 但原生點擊還是要第二次 CDP 往返，**沒辦法完全消除**競態，只能縮小窗口。
  - 因此仍然要搭配修法 1 的「消失＝前進」。
- 兩個修法都不改 seeded `Math.random`、`INSTRUMENT`、降速套用的時點，以及 P2v2 的指標名稱（標頭 `:4-8`）。修法 1 需要在事前登記寫明：prep 的 `ev.stages` 會多一種 `vanished` 紀錄，它不是指標。

### 4.3 其他工具有沒有同樣寫法

- **外部的 P2v2**（`C:/Users/ifikn/esmo-measure/c1c2-release-closure-20261125/p2v2/perf_browser_p2v2.mjs:42`，不在 repo 內）：同一個迴圈，先讀 state，再 `native('[data-testid="prep-primary-action"]')`。**同樣的競態**，只是它沒有在 CPU 6× 下跑過。
- **repo 內的 `tools/browser_measure_moba_battle_perf.mjs:36-39`、`tools/owner_preview/perf_battle_v21.mjs:66-69`、`perf_gl_frames_v21.mjs:99-102`**：在**同一次** evaluate 裡找到就 `.click()`（合成點擊），所以沒有這個競態。代價是那不是 trusted 的原生點擊。
- `tools/lib/` 底下沒有共用的 `clickVisible`。只有 `tools/browser/fpsReplayUiProbe.mjs:47` 的 `clickFpsDNative` 是共用的；它自己的重試只處理「被遮擋」，不處理「元素消失」。

---

## 5. 戰績的玩法版本標記

### 5.1 一場 MOBA 結束後會寫進存檔的紀錄

順序見 `commitMatch.js:8-15,164-198`、`useBattleFeed.js:56-92`。

| 紀錄 | 寫入點 | store／切片 | localStorage 鍵 | SaveBundle 分類 |
|---|---|---|---|---|
| 冪等收據 | `progress/applyMatchProgress.js:235-268`（`receipt.metadata = tx.metadata`） | profile `processedMatchTransactions[txId]` | `esmo.profile.v1` | **CLOUD**（`saveBundle.js:72`） |
| 結算收據（追蹤鏈） | `progress/settleMatchResult.js:136-162,236` | profile `matchmaking.settlements[settlementId]` | `esmo.profile.v1` | **CLOUD**，`matchmaking` 只有這一塊上雲（`saveBundle.js:108`） |
| 最近一場結果、場次 | `settleMatchResult.js:233-234` | `matchmaking.lastResult`／`session`（其中 `session.activeMatch.config.ruleset` 是本場規則集，`useLocalServer.js:284`） | `esmo.profile.v1` | 本機（`matchmaking` 的其他子鍵不上雲，`saveBundle.js:100-107`） |
| 近期賽績 formLog | `applyMatchProgress.js:359` → `economy/formLog.js:34-49`，欄位固定為 `{id,mode,win,week}`，上限 20 | profile `economy.formLog` | `esmo.profile.v1` | **CLOUD**（`economy`） |
| 財務流水 | `applyMatchProgress.js:202-212`，上限 30 | `finance.transactions` | `esmo.profile.v1` | **CLOUD** |
| 選手成長、俱樂部 XP | `applyMatchProgress.js:193,219-232` | `players`、`clubProgression` | `esmo.profile.v1` | **CLOUD** |
| 賽程回寫 | `settleMatchThroughSession`（`commitMatch.js:177`） | `competitionByMode` | `esmo.profile.v1` | **CLOUD** |
| 英雄熟練 | `hero/heroProgressStore.js:79-90`（`lastCommitKey` 寫在出賽英雄身上） | heroProgress `progress` | `esmo.heroProgress.v2`（`:25`） | **進雲端信封**（`saveBundle.js:225-239`） |
| Season 賽史 | `platform/seasonStore.js:85-97`：`{ ...BattleResult, commitKey }`，上限 50 | season `history` | `esmo.season.v1`（`:31`） | **不進雲端信封**（專案 CLAUDE.md：「~854 KB ⇒ 不進雲端信封」） |
| 提交日誌、警示、稽核 | `persistence/matchCommit.js:23-25,77-80`（日誌裡是 `journalResult`，去掉 timeline 的 BattleResult） | — | `esmo.commit.journal.v1`／`.alert.v1`／`.audit.v1` | 本機暫存（不在任何 profile 切片） |

**規則集身分目前不在任何戰績裡**：`BattleResult`（`battle/battleResult.js`、`platform/contracts/BattleResult.js:59-94`）、`MatchProgressTransaction.metadata`（`matchProgressTransaction.js:78-95`）、收據、結算都沒有 `rulesetId`／`simVersion`。唯一的來源是 `session.activeMatch.config.ruleset`，而它在結算後會隨著場次一起收掉。

### 5.2 最適合加標記的地方

1. **結算收據**（`settleMatchResult.js:153-162`，首選）：
   - 這一層手上有 `session`，可以直接讀 `session.activeMatch?.config?.ruleset`，取 `{ rulesetId, simVersion }`。這正是**這一場實際用的**規則集；恢復的比賽也是落盤值，不是結算當下的旗標。
   - 它是 CLOUD，鍵永久保留。
2. **冪等收據**：經 `tx.metadata` 帶進去（`matchProgressTransaction.js:78-95` 加欄位，`applyMatchProgress.js:267` 自動帶上）。
3. **Season 賽史**：在 `seasonStore.recordCommitted`（`:95`）存成 `{ ...result, commitKey, ruleset: {...} }`，或在 `commitMobaMatch` 的 `p` 裡帶上（`commitMatch.js:210-222`）。
   - **不建議**塞進 BattleResult 本體：`battleResultVersion.js` 的前例是「只多一個欄位也要把 schema 從 v2 升到 v3」。
4. **formLog**：不需要標記。它只用來算近期勝率與贊助績效；要加就得改 `appendFormEntry` 的固定形狀。
5. **不要開新的 profile 頂層鍵**：新頂層鍵必須在 `CLOUD_PROFILE_KEYS`／`LOCAL_PROFILE_KEYS`／`TRANSIENT_KEYS` 擇一（`saveBundle.js:44-97`）。放在既有 CLOUD 鍵底下就不用改分類；`check_save_bundle_b1b:178-183` 是逐鍵往返比對，巢狀欄位會自然通過。

**舊紀錄沒有標記時**：顯示「舊版紀錄（未標記規則版本）」。不要自動推定：正式站旗標一直是 false，所以正式場次推定是 `career.v20` 大致成立；但 DEV 的 tool 規則集與研究輸入例外。真的要推定，必須標成「推定」。

### 5.3 加欄位會影響的 Gate 與規則

| 對象 | 影響 |
|---|---|
| **P0-B 瘦身白名單** `saveSlim.js:95` `LEDGER_KEEP` | 帳本和結算超過最近 20 筆的會被 `compactLedgerEntry`（`:96-108`）縮成白名單欄位。**新欄位如果沒加進白名單，舊紀錄一摘要化就丟掉標記**；`metadata` 整塊也會被丟（只留 `winner`）。要保留就加一個短鍵，例如 `rs:"career.v26"`。鍵永遠不刪的規則（`:11`、`:141-158`）不受影響 |
| `check_bp9_slim_p0b:329` | 摘要逐欄比對的是**指定欄位**，多一欄不會紅 |
| `check_bp9_slim_p0b:330` | **每筆摘要（含鍵）≤ 220 字元**。`rulesetId`＋`simVersion` 兩個完整字串大約 +50 字元，可能超標，所以要用短鍵 |
| `check_bp9_slim_p0b:659` | **每季淨增 < 60,000 字元**：每季 136 場 × 帳本與結算兩筆 × 每筆增量。需要實測，本次沒跑 |
| `saveSlim.js:246-283` `slimExpectation`／`verifySlim` | `ledgerBody`／`settleBody` 是用「**當下程式**的 `compactLedgerEntry`」重算。如果玩家整理完、還沒重新整理就遇到部署（`LEDGER_KEEP` 改了），冷啟動比對會失敗 ⇒ `failed` ⇒ 規則停用（`:47-48`）。發版說明要寫進風險 |
| `check_bp9_commit_p0a` | 主要是行為斷言。日誌大小 < 30,000 字元（`:602`），加幾十字元影響很小。「送不同結果被拒絕」是用結果比對；標記取自場次，兩次重送一定相同，所以不會變成衝突（推論） |
| `check_save_bundle_b1b` | 不開新頂層鍵就不影響 |
| 瀏覽器的 limit 類案例（`browser_check_bp9_commit_p0a --case=limit-moba`） | 存檔多幾十字元，配額邊界會稍微前移。斷言是行為式的，推論不會紅，但要實跑確認 |

---

## 6. 回退原則：進行中的比賽沿用原規則集

### 6.1 已經成立的部分

- **開局**：`useLocalServer.js:197-210` 解析一次規則集，寫進 `activeConfig.ruleset`（`:283-286`），並用 `setActiveMatchContext` 落盤（`:292-294`）。
- **恢復**：`persistedLiveConfigOf`（`liveMatchSetup.js:159-163`）只認同一個 `sessionId`；`resolveLiveRuleset`（`:195-196`）在 `usablePersistedRuleset`（`:166-170`）通過時，回傳落盤值並標 `source: "persisted"`，不重讀旗標。
- **旗標後來被關掉**也照樣沿用：`createMatchSetup` 只拿登記物件比對（`matchSetup.js:140-175`），不看現在的旗標。例如落盤 `career.v26`、旗標改成 false，恢復時仍是 v26。
- 恢復是用同一個 seed、同一份設定，從頭決定性重播到 `resumeTimeSec`（`useLocalServer.js:295-340`）。

### 6.2 會讓恢復失敗、或靜默改規則的例外

| # | 情況 | 位置 | 後果 |
|---|---|---|---|
| E1 | 規則集被移出登記（`rulesetById` 找不到） | `liveMatchSetup.js:167` | `usable=false` ⇒ **靜默**改用目前旗標的規則集（`:197-200`） |
| E2 | 登記物件被改過：非布林層的值變了、多或少一個層鍵、`kind`／`simVersion` 不同 | `matchSetup.js:154-171` | 驗證失敗 ⇒ 同 E1，**靜默**換規則。這也是「v20～v26 物件一個欄位都不能動」的另一個理由 |
| E3 | `validateRuleset` 的允許值或正式旗標被移除（例如 `MATH_KERNELS` 拿掉 `det.v2`、`RELEASE_FLAGS` 拿掉 `mobaDetMathV26`） | `matchRuleset.js:307,360-362` | 同上 |
| E4 | **同一個 rulesetId 底下的程式語意變了**（例如 TD-TAC-68：`detHypot.js` 改了，但 v26 沒升版） | 恢復時沒有任何指紋或版本檢查：`canReplay` 只用在 Challenge（`challengeInstance.js:221`），live 路徑完全沒有 | 追趕重播出來的狀態和玩家當時看到的不同，比賽「換了一場」，而且沒有任何提示 |
| E5 | 恢復時**重新推導、沒有落盤**的輸入：紅方 AI 教練（`liveMatchSetup.js:256,261`，「每次開局／恢復都重新推導、不落盤」）、`bindingForRuleset` 依目前 capability 拿掉選擇（`:264-265`）、`aiTeamById`（`useLocalServer.js:221`）、疲勞 loadout（`liveMatchSetup.js:275`） | — | 這些模組或資料變了，即使規則集相同，恢復也會不同。被拿掉的選擇只出現在 `droppedNotice`（`useLocalServer.js:234-242`），不會擋開局 |
| E6 | `sessionId` 不同或沒有場次（debug、舊路徑） | `liveMatchSetup.js:160` | 不沿用（設計如此） |
| E7 | 舊存檔沒有 `ruleset` 欄位 | `useLocalServer.js:200` | 依目前旗標（設計如此） |
| E8 | 組裝失敗（例如落盤的 binding 不合法） | `useLocalServer.js:224-231` | 不開打、顯示錯誤，至少看得到 |

**關鍵缺口**：`useLocalServer.js:208` 只解構 `{ ruleset }`，**把 `source` 丟掉了**。E1～E3 發生時，沒有 log、沒有畫面提示，也沒有存檔標記。建議在契約裡規定兩件事：
- `source !== "persisted"` 但場次有落盤的 ruleset 時，要拒絕恢復或明確提示，不能靜默換規則。
- 恢復時比對落盤的 `ruleset.simVersion` 與「該版本凍結的指紋或釘點」，至少要能偵測 E4。

---

## 7. TD-61

### 7.1 正確定義

`docs/09_技術債務清單.md:49`：「**v21-A Golden 40 案：旗標關閉改用版本化預期；v21 開啟時仍未驗證**」。狀態是🟡部分處理（2026-11-25 Owner 核准選項 2）。仍然開放的部分是：「v21 開啟時的契約仍是原 fixture，沒有在旗標開啟下驗證；v21 重啟時要在 `career.v21` 路徑重錄（要 Owner 核准）」。另見 `review/c1c2-release-closure-20261125/Golden_v21a_版本化處置.md:8,40`，以及 `docs/handoff/08_目前待辦與風險.md:15032,15043`。

### 7.2 `check_match_golden_v21a` 目前驗什麼

- **fixture**：`tools/fixtures/match_golden_v21a.json` 共 109 案（v20 39 案＋模板 42＋選擇 16＋紅方 binding 12）。
- **P 段**：出處釘死在 `0e3c0224`／`29140fe0cb5a4c86`（`:50-58`）。
- **F／N 段**：結構檢查與負向自檢（`:60-112`）。
- **K 段**：12 個 Challenge 案的版本事實修正（`:114-135,284-300`）。
- **V 段**（`:137-283`）：`mobaTacticalDirectorV21 === false` 而且 live 解析出 `career.v20` 時，40 個 binding 案改與 `match_golden_v21a_flagsoff_v20.json` 四欄全比。表是 main `053fd582` 上產生的，三項證據，內容雜湊 `d79fde83…` 釘死。
- **C 段**：逐案重跑。
- `tools/fixtures/career_golden_v21.json` 由**另一支** `tools/check_career_golden_v21.mjs` 檢查：24 案（8 種 v21 專用選擇 × seed 11／23／29），走 `careerLiveInputs({ rulesetId: "career.v21" })` → `prepareLiveMatch`（`:30-58`），比對 setup／phases／終局雜湊、勝方、時長。

### 7.3 旗標開啟模式缺什麼

1. **這支 gate 結構上就驗不到 v21 開啟**：
   - live 案的規則集一律由 **v20 fixture 的 `featureFlags`** 解析（`tools/lib/liveGolden.mjs:51`；`matchGoldenV21a.mjs:162` 傳的是 `v20`）。v21a fixture 的 `featureFlags` 裡根本沒有 `mobaTacticalDirectorV21`（只有 `itemsV1`／`heroSkillsV1` 等 8 個）。
   - 所以 src 的旗標開或關，重跑都是 `career.v20`。`VAPPLY`（`:195`）只決定「拿哪一份預期來比」。
   - 一旦 src 旗標改成 true ⇒ 40 案拿原 fixture 比，但實際跑的還是 v20 ⇒ 必紅（VN1 的反向測試正好證明了這點，`:257-258`）。
2. **原 fixture 那 40 案的值已經沒有任何規則集能重現**：它們是 C1 時代在 `career.v20`＋binding＋static Director 下錄的（`:9-11,138`）。3a-B 之後，`v20＋binding ⇒ 不用 binding`（`liveMatchSetup.js:266-268`），而 `career.v21` 是 `core.v1`＋`teamRelative`＋AI 教練（`check_career_golden_v21.mjs:12`）。所以「v21 開啟的契約」只能**重錄**，不能「補驗」舊值。
3. **`check_career_golden_v21` 推論目前是紅的**：`PINNED_FINGERPRINT = "0578fa882d74b205"`（`:22`），P2 卻要求它等於**目前登記的** v21 指紋（`:75`），而 v21 現在是 `620196ccea5a8249`（`simulationVersion.js:704`；`0578fa882d74b205` 是 `:699-700` 記錄的舊值）。這支也不在 `tools/verify.mjs` 的段落清單裡（grep 只找到 `match_golden_v21a`，`:219`）。

### 7.4 補驗需要的工具與工作量（估計）

- **新增錄製工具**（可以仿 `check_career_golden_v21 --capture` 或 `capture_golden_v21a_flagsoff.mjs`）：在 `career.v21` 路徑（`careerLiveInputs({ rulesetId: "career.v21" })`）重跑 v21a 的 40 個 binding 案（24 個 bind-template＋16 個 bind-choice），錄兩次確認決定性。
  - 輸出 `tools/fixtures/match_golden_v21a_flagson_v21.json`，帶出處：gitHead、v21 指紋 `620196cc…`、Director、laneFrame、紅方種類。
- **gate 改動**：在 `check_match_golden_v21a` 加一段「旗標開啟」V'，或另寫一支 gate，強制用 `career.v21` 規則集重跑 40 案，四欄全比，內容雜湊釘死，反向測試比照 VN1～VN5。
  - 同時修好 `check_career_golden_v21` 的 P2（重錄並看得見地改 `PINNED_*`，或改成釘住「錄製時的指紋」），然後登記進 `verify.mjs`。
- **工作量**：
  - 執行時間：整支 109 案約 7 分鐘（專案 CLAUDE.md），40 案大約 3 分鐘 × 錄兩次。
  - 程式：大約 1 支新工具（約 100 行）＋gate 新增一段（約 80～120 行）＋1 份 fixture。
  - 要先取得 **Owner 核准重錄**（`check_match_golden_v21a.mjs:13-14,144` 規定重錄必須看得見地改常數）。
  - 合計約半天到一天，不含 Owner Review。
- Sprint 2A 如果開 v27 而且動到戰術層，v24／v26／v27 的旗標開啟路徑會有同樣的缺口。可以考慮把這套工具一般化成「以 rulesetId 為參數的 binding Golden」。

---

## 附：本次讀過的主要檔案

`simulationVersion.js`、`matchRuleset.js`、`featureFlags.js`（grep）、`matchSetup.js`、`liveMatchSetup.js`、`useLocalServer.js`、`commitMatch.js`、`applyMatchProgress.js`、`settleMatchResult.js`、`saveSlim.js`、`saveBundle.js`、`seasonStore.js`、`formLog.js`、`useBattleFeed.js`、`BattleResult.js`、`battleResultVersion.js`、`check_simulation_version_gate.mjs`、`mobaVersionedScope.mjs`、`mobaIntegrationScope.mjs`、`check_c2_versioned_scope.mjs`、`check_det_hypot_c2.mjs`、`check_c2_v25_golden.mjs`、`v26r_golden.mjs`、`check_v26r_golden.mjs`（部分）、`check_match_golden_v21a.mjs`、`check_career_golden_v21.mjs`、`check_match_setup_3a.mjs`（部分）、`check_layer_isolation_v24.mjs`（部分）、`run_crossengine_checkpoint_v2.mjs`、`checkpoint.mjs`／`crossengineCheckpoint.mjs`／`releaseGate.mjs`（grep＋片段）、`perf_browser_v26r.mjs:180-310`、`fpsReplayUiProbe.mjs:47-68`、P2v2 外部工具（grep），以及 TD 相關文件（grep）。
