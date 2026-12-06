## 2026-11-08 CS 受控清理 R2：基線移除，四個 Profile 保留

桌機 Beta 已結案 CONDITIONAL GO，正式 7cf1cebc 不變，本輪無產品修改／main Push／部署。只正常移除已完整核驗、遠端封存的 cs-beta-baseline-20261108（無 --force）：C 配置釋放 436.78 MiB；D 僅 Git 私有管理檔 0.43 MiB，兩個大型 D 工作區未刪／未搬。四個 Temp Profile 因存檔或未核驗 session 資料全部 SKIP，不能再沿用舊報告直接當作安全快取。剩餘 109 Worktree（CS 51），原 34 WIP／recovery、1009 份證據、三圖 Replay、R4 Profile 及共用依賴保護核驗完整。

D 兩根去重配置 42.773 GiB；共用 host 3.584 GiB 必留。備份、SHA 與恢復核驗及另行核准後，非共用退役理論上限 39.188 GiB（含尚未證明可重建的 21.576 GiB Build 候選），現在可直接安全回收 0。ai 有 6 個相對 origin tracking 獨有 Commit；fps 有 35 個未追蹤工具及現役共用依賴，不能整根移除。只提獨立外接／私人可靠雲端封存方案，未搬大型資料。

Android／低 RAM／熱降頻 NOT_RUN、CPU4× FAIL、Replay 2118 MiB 風險及自然容量 3/4 缺口維持，不宣稱全面 Gate PASS。最新 [清理報告](../../review/cs-integration-20261107/CONTROLLED_CLEANUP_R2_20261108.md)、[D 封存提案](../../review/cs-integration-20261107/D_WORKSPACE_ARCHIVE_PLAN_20261108.md)、[Checkpoint](../../review/cs-integration-20261107/CONTROLLED_CLEANUP_R2_CHECKPOINT.md)。精確最終 SHA／遠端回讀與容量：C:\Users\ifikn\esmo-measure\cs-beta-controlled-cleanup-r2-20261108\final-checkpoint.json。完成停 Owner Review，不再開發 CS 功能。

# 04 Roadmap

## 2026-09-20 Hero Skills / VFX Phase 1（獨立候選）

共用 Contract / compile / presentation runtime、七英雄十七演出及正式英雄 VFX replacement；目前只有 10/400 項 QWER 權威 Gameplay 切片，絕非 100 英雄完成。持續線形區域由炎拳 E、穿透遞減由曙光 Q、範圍嘲諷與減傷由鋼鐵 W 建立；後續仍須 audit heal/status、刺客方向性與其他 persistent zone，按 mechanic 分批，截斷描述不能自行補全。細節及限制見 [Phase 1](../design/MOBA_HeroSkills_Phase1.md)與[Gameplay 追蹤](../design/MOBA_HeroSkills_Gameplay_Implementation.md)。候選未發布。

## 🚀 Retention Economy Calibration v1 = RELEASED（2026-09-04）

production main **`e572862d39b4bc1420dbc47afcd636b70e62392a`**，
Pages workflow [`33802726698`](https://github.com/RayHuang0323/ESMO-/actions/runs/33802726698) **success**，
正式站 smoke **52/52 PASS**（`browser_check_prod_retention_economy_release`，桌機＋390px）。

`src/` 只動了**一個檔案**：`src/platform/retention/retentionObjectives.js`。

### 為什麼要校準

舊的週目標門檻是用**容量上限**推的（「每日 3 場 × 7 天 = 21 場 ⇒ 5 場只是兩天的量」），
前提是玩家會自己去打滿容量。Natural Career Player 不會——他打賽程排到的比賽。
用真的賽季建構器（`createSeasonState` ＋ `applyAsiaCircuit`）量出來的**真實供給**：

| 項目 | 值 |
|---|---|
| 一季 | 84 天 ／ 12 週 |
| 玩家一季的正式賽 | **35 場**（聯賽雙循環 14 ＋ 亞洲巡迴 3 站 × 7） |
| 每週分布 | `[2,3,3,3,2,4,3,3,2,3,3,4]`，平均 **2.92 場** |

**自然供給是每週 2–4 場，不是 21 場。** 這是本輪所有門檻的唯一基準。

### 校準結果

| | CP/季 | 週完成率 | 完整型錄 |
|---|---|---|---|
| **Natural** | 1,530 → **2,376** | 43.9% → **80.8%** | 7.0 → **4.5 季** |
| **Engaged** | 3,235 → **3,589** | 93.6% → **97.8%** | 3.3 → **3.0 季** |
| **High Activity** | 4,045 → **4,054** | 98.3% → **99.2%** | 2.7 → **2.6 季** |
| **High / Natural** | **2.64x → 1.71x** | | |
| **Quick Practice 永久 CP** | **1,010/季 → 0** | | |

第一個有感資產：**生涯第 3 週**。型錄價格**一項未動**（14 項 / 10,900 點）。

### Objective Contract（RELEASED，不再調整）

| 尺度 | 目標 | before → after |
|---|---|---|
| 日 | `play` | 1 場（含快速練習）→ 1 場（**排除**快速練習） |
| 日 | `tryout` | **移除** |
| 日 | 獎勵 | 10 → **8** 點 |
| 週 | `volume` | **5 → 3** 場（排除練習） |
| 週 | `fixtures` | **新增：2 場正式賽程** |
| 週 | `streak` | **3 → 2** 勝 |
| 週 | `rotate` | **7 → 6** 名 |
| 週 | `variety` / `youth` | 2 / 2（維持） |
| 季 | `circuit` | **100 → 60** 點 |
| 季 | `finance` | **800 萬 → 600 萬** |
| 季 | `rank` | 前 4（**維持為較難 objective**） |

`play` / `volume` 改讀 `nonPracticeMatches`（`match − practiceMatch`），
從**既有計數器推導** ⇒ 不新增 writer、不動存檔結構、**不需要 migration**。

### 順帶修掉一個舊 bug：`pickObjectives` 抽不滿

舊實作走等差數列 `idx = (start + i*step) % len`，只有 `step` 與 `len` **互質**時才走得遍。
三個池本來都是 5 個（質數）⇒ 永遠互質 ⇒ 從沒露出來。週池加到 6 之後
`step ∈ {2,3,4}` 只走得到 3／2／3 個索引 ⇒ **9.7% 的抽選會少給目標**。

改成決定性 Fisher–Yates：22,000 次抽選 0 次少給、0 次重複，且仍完全決定性。
⚠ 這個 bug 原本在**壓低所有人**的產出；修好後三個原型都上升約 6%，
Engaged 與 High 因此超出上緣，日獎勵 10→8 就是為了修正這一點。
**兩支既有 browser gate 都自己回到 30/30，沒有放寬任何 assertion。**

### Club XP Curve = **CALIBRATED BASELINE / UNCHANGED**

用真實供給（**35 場/季**）重新驗證，**不改**：

| 原型 | XP/季 | 1 季 | 3 季 | 10 季 |
|---|---|---|---|---|
| Natural | 6,563 | **Lv.12** | **Lv.17** | **Lv.29** |
| Engaged | 9,448 | Lv.13 | Lv.20 | Lv.36 |
| High Activity | 13,377 | Lv.15 | Lv.23 | Lv.46 |

⚠ **舊的「一季 Lv.8／三季 Lv.12／十季 Lv.19」已過時**——那是用每季 14 場算的
（`scheduleGenerator.js:15` 的註解只涵蓋聯賽常規賽）。文件一律改用 35 場的真實供給。
本輪**沒有**加入任何 Club Level gameplay power。

### 登記：Retention v1.1 candidate（本輪不解）

**沒有 fixture 的 Career Day 缺少第三條自然 Objective route。**
這是 High/Natural 仍為 **1.71x**（優先 1.3–1.6、上限 1.8）的主要剩餘原因：
Natural 只有 42% 的日子有正式賽程，日目標完成率 30.4%，**沒有賽程的日子只有 17.1%**。
目前的自然路線只有訓練與球探兩條，日目標卻要抽 3 格。
補第三條需要新的自然計數器（例如「完成一堂訓練課程」／「簽下・續約一名選手」）＝新 writer，
超出「校準門檻」的範圍。**Owner Review 已接受 1.71x，並將此列為 Retention v1.1 / Career Day loop 設計問題。**

### 其他狀態

- **Club Level Milestones：DESIGN ONLY**（7 條提案，全是展示與資格，無任何戰力）
- **TD-56：OPEN**
- **Club Facilities：NOT STARTED**
- Monetization boundary 不變：禁止真錢 → Club Points；Club XP 永不販售或加速

### 驗證

`npm run build` ✓／`check_retention_economy_v1` 38/38／`check_retention_v7b` 58/58／
`check_progress25` 34/34／`check_club_progression_v1`・`club_assets`・`club_mastery`・
`club_identity`・`cs23` PASS／`browser_check_retention_economy_v1` 30/30／
`browser_check_general_match_and_objectives` 30/30／正式站 smoke 52/52。
全部 Browser Harness v1，無 `HARNESS_FAIL`。

細節見 `docs/design/RetentionEconomy_Calibration_v1.md`。


## 🚀 Club Progression v1 = RELEASED（2026-09-04）

production main **`f5b666aaaa0bdb3fffc9573488003a86b6be99a6`**，
Pages workflow [`33795102564`](https://github.com/RayHuang0323/ESMO-/actions/runs/33795102564) **success**，
正式站 smoke **76/76 PASS**（`browser_check_prod_club_progression_release`，桌機＋390px）。

### 六條進度軸，各有唯一權威

| 軸 | 權威 | 玩家看到 |
|---|---|---|
| **Match → Club XP → Club Level** | `clubProgression.xp`（`platform/progression/clubProgression.js`）；Level 由 `clubLevelOf(xp)` **推導、不落盤** | 首頁 CLUB LEVEL／CLUB XP／隊徽角標 |
| **Objectives → Club Points → Club Assets** | `retention.clubPoints`（可花餘額） | 俱樂部目標、俱樂部資產 |
| **Competition achievement → Honors / Earned Titles** | `competition/honors.js` 的 `honors[]` | 榮譽稱號、對手俱樂部卡 |
| **Career economy → Funds** | `finance.funds` | 營運資金 |
| **Player development → Player XP** | `players[]`（生涯）／`heroProgressStore`（戰鬥） | 選手頁、英雄頁 |
| **Club Mastery → 俱樂部聲望 / Doctrine progression** | 聲望＝`clubTierOf(clubPointsLifetime)`；流派＝`clubMastery` | 俱樂部專精頁 |

**Club XP 的唯一授予點是 `applyProgressToState()`**（全專案唯一結算入口，天生帶 `transactionId` 冪等保護）。
快速練習與來源不明皆 0；一般競技 60／勝 90；正式賽季 150／勝 225。MOBA 與 CS 共用同一份權威，
Result 畫面只讀 `receipt.club`，兩邊都不重算。

### Legacy 狀態

- **`team.lv` / `team.xp` / `team.xpMax`：deprecated presentation data，全庫已無 reader。**
  欄位保留在 save schema（不刪、不遷移）。首頁與戰隊詳情都改讀 canonical。
- **`meta.achievement`（BADGE #48）：不再作 Home presentation。** 隊徽角標改標真實 Club Level，
  第三格改成 earned title → 年度冠軍次數 → 誠實空狀態「尚無」。
- 公開俱樂部卡欄位 `clubLevel` → **`prestige`**（`publicClubIdentity.js`）。

### Migration

`floor(clubPointsLifetime × 0.5)`，**一次性 bootstrap**。之後 Club XP 與 clubPointsLifetime **完全分離**——
再賺多少點數都不會灌進 Club XP。正式站實測：累計 4,000 → 2,000 XP → Lv.7，落盤後
`{xp: 2000, schema: "ClubProgression.v1", migratedFromLifetime: 2000}`，reload 不再跳。
沒有採用 `team.lv/xp`（假常數，搬進來等於把假資料洗成規格），也沒有歸零（會懲罰老玩家）。
Club Points 餘額／累計與 Club Assets 永久所有權完全不受影響。

### 曲線與量級（本輪不再調）

前 20 級累計門檻 `120 / 300 / 540 / 860 / 1260 / 1760 / 2380 / 3140 / 4060 / 5160 /
6460 / 8000 / 9800 / 11880 / 14260 / 16960 / 20000 / 23400 / 27180 / 31180`，之後每級固定 4,000。
勝率 50%、一季常規賽 14 場正式賽：**一季 Lv.8、三季 Lv.12、十季 Lv.19**。
曲線集中在 `LEVEL_STEPS` 一張表，UI 不寫門檻。**Club Level 目前不解鎖任何東西**（純進度展示）。

### 驗證

`npm run build` ✓／`check_club_progression_v1` 36/36／`check_progress25` 34/34／
`check_club_identity_v1` 83/83／`check_club_mastery_v1`・`check_club_assets_v1`・`check_cs23` PASS／
`browser_check_club_progression_home` 55/55／`browser_check_club_mastery_ui` 68/68／
`browser_check_club_identity_ui` 129/129／正式站 smoke 76/76。全部 Browser Harness v1，無 `HARNESS_FAIL`。

**Retention Economy Calibration = NEXT / NOT IMPLEMENTED**（見 `docs/design/ClubProgression_現況與Contract_v1.md` 第六節）。


## 🚀 CS Season Product MVP 正式上線（2026-08-22）

**狀態：✅ 已部署、已在正式站 smoke 通過、正式 CLOSED。**

| 項目 | 值 |
|---|---|
| production SHA | **`6e07439`**（main，fast-forward 自 `integration/cs-cross-ai` `f91509c`） |
| Actions run | `32576935125` — build ✅／deploy ✅ |
| 正式站 | <https://rayhuang0323.github.io/ESMO-/>（HTTP 200） |
| 部署日 | 2026-08-22 |

| Milestone | 內容 | verifier |
|---|---|---|
| M0 | schema v11 `competitionByMode.{moba,cs}`（`competition` 降為唯讀 alias） | `cs_season_contract` 71/71 |
| M1–M2 | CS 聯賽 lifecycle（賽程／standings／封存） | `cs_season_lifecycle` 53/53 |
| M3-1 | CS 年度 Major：Top 4 晉級 ＋ 4 隊單淘汰 | `cs_major` 74/74 |
| M3-2 | **BO3 series 語義**（先拿 2 張地圖；1 Fixture = 1 FixtureOutcome） | `cs_series` 46/46 |
| M3-3 | CS 年度冠軍 honors ＋ CS 名次獎金政策（`cs_major` prize table） | `cs_major_honors_award` 45/45 |
| M4-A | **可實際遊玩的 BO3**（每張地圖走既有 CS MatchSession；series 掛 fixture-scoped ledger） | `cs_playable_series` 99/99 ＋ 瀏覽器 7/7 |
| M4-B | CS Season Recap ＋ rollover ＋ real-save lifecycle | `cs_season_recap_lifecycle` 64/64 |
| M4-C | CS 賽事中心（Competition Hub，唯讀；手機版可讀） | `cs_competition_hub` 31/31 |

**Release gate：** `check_competition_release_gate` **11/11**、`check_cs_match_completion` **36/36**、
`check_home_team_contract` **40/40**、`check_roster_unlisted_lineup` **25/25**、build exit 0。

**跨模型邊界：** CS 單場 round／half／overtime／scoreboard／`simulateFps`（MR12）屬 Codex ownership，
本產品線完全未修改；Season 層只認 series outcome（地圖勝場數），不解讀單張地圖的 round score。

### 下一階段（尚未開始）

- CS／MOBA 雙賽制的賽季曆整合（同一年度內兩條賽事線的排程與衝突規則）。
- CS Major 之外的次級賽事（Minor／資格賽）——目前 roadmap 上尚未排期。

### C3 正式收尾後的下一個候選階段（尚未開始）

- C3 Mirage vertical slice 已正式 `C3_CLOSED / OWNER_ACCEPTED`；release head `cfd7d68` 的 Pages workflow `33006989567` success，production smoke PASS。

- **C4 — Mirage 全圖環境擴展與多地圖環境品質**：把目前已驗收的 A Site／Mid／Connector environment kit，以逐區 vertical slice 方式延伸到 Mirage 其餘區域，再評估其他地圖；補齊地標、建築立面、材質層次與路線可讀性。
- C4 必須沿用 Player identity、Camera recovery、StableCanvasRegion、RAF_FIDX_COHERENCE、C2C character／animation 與現有 gameplay authority；每個區域都要先跑 renderer／camera／RAF／geometry／C2C gates、Battle smoke、build 與長跑，再進 Owner acceptance。
- **本輪只記錄 roadmap 候選，不實作 C4。**

## MOBA Combat AI 封版（2026-08-10）

**狀態：✅ 已封版。** Release Gate 8/8 全綠（首次），combat credibility 45/45。

| 封版識別 | 值 |
|---|---|
| Branch | `release/moba-combat-closure` |
| Commits | `6efac04`（closure）／`22daf6b`（紀錄） |
| **Tag** | **`moba-combat-closure`** |
| Merge to main | ⏳ 待人工執行（安全機制阻擋，未繞過） |

**四項已知未完成（撤退僵硬／comms／synergy／TD-19）均不阻擋封版**，
明細見 `08_目前待辦與風險.md` 的封版紀錄節。
報告：`review/moba-combat/STAT_IMPACT_FINAL_R10.md`（16 項素質最終分類，含 §7 R11 更正）、
`RETREAT_REEVAL.md`（撤退根因與四組實驗）、`RETREAT_CHAIN_FIX.md`（失敗實驗記錄）、
`METHOD_CAVEAT.md`（兩條工程規則）。

### 本輪解決

| 項目 | 結果 |
|---|---|
| 16 項素質影響盤點 | 完成。分類：A 0／B 5／C 6／D 2／E 1／**F 2**（comms、synergy） |
| `towerPushes` 指標誤讀 | 更正。推進強度改用 `p.twrDmg` ＋推掉的塔＋主堡傷害 |
| **TD-21**（`runtime29` §29 順序公平性） | ✅ **解決**——根因是**檢定力不足不是引擎偏差**。`ORDER_SEEDS` 40→160，**門檻未動**。`runtime29` 首次 35/35 |
| 長 verifier 跑法 | 一律走 `tools/verify.mjs`（直跑 runtime29 會 fan-out 63 子行程） |

### 後續（低優先）

1. **撤退僵硬體驗** — `retreatReevalV1` 已實作但**未出貨**（撞破 `quality_p03` 能力放大護欄）。
   下一輪把取消改成**引擎預設行為（雙方等值）**。詳見 `08_目前待辦與風險.md`。
2. **F 類兩項** — `comms` 的 `roamInfoAdj`（全表最大權重之一卻不通電）、
   `synergy` 的分布飽和（40 分與 70 分逐位元相同）。
3. **TD-19** — `experience26` §17 replay 容量，目前 PASS 但貼近上限（670 frames／1974KB）。
4. 另外 8 項素質尚未用真實 KPI 在 standard 條件重測（判定不依賴已失效指標，補測僅為一致性）。

### 下一階段交接

**CS Measurement／16 項素質盤點**（Codex，2026-08-10 更新）。

`CS Measurement Pilot R1` 已完成：`cs23` 28/28、`cs_measure_r1`、build 均 PASS；
`CsGameplayDigest.v1` 已用固定 16 seeds 鎖定。R1 未修改正式 `EsportsFPS3D.jsx`，
也未進入 calibration。完整證據見
`review/cs-gameplay/CS_MEASUREMENT_PILOT_R1.md`。

`CS Combat Instrumentation R2` 也已完成：test-only memory hooks 量到
opportunity→trigger→conversion，off／on 完整 sim 逐 seed 相同，21 個 `rand()`
call sites 不變；正式 FPS source 未修改。報告：
`review/cs-gameplay/CS_INSTRUMENTATION_R2_REPORT.md`。

`CS 16 Stat Wiring R3` 已完成：固定 16 seeds、16 個單一 treatment、每 arm 重跑兩次，
共 544 simulations；13/16 項觀察到 output-only gameplay 差異。`resilience` 是
lastAlive 情境未觀察到，player-side `synergy` 不可達，`learning` 無 gameplay read。
完整矩陣：`review/cs-gameplay/CS_16_STAT_AUDIT_R3.md`。

`CS True Clutch R4` 亦已完成：158 lastAlive player opportunities（140 次 1v2+）已可連到
combat 與 round conversion；legacy 27 次只是真實 32 次勝利的 kill-involved subset。
報告：`review/cs-gameplay/CS_TRUE_CLUTCH_R4_REPORT.md`。

`CS Retreat R5` 已完成：1,492 player-tick opportunities 可連到 895 threshold triggers／
actual displacements、261 round-player episodes、94 recontacts、74 fire re-engages 與 round result。
固定 roster 沒有 0.82–0.87 近門檻 exposure，不能由 trigger count推論效果或直接 calibration。
報告：`review/cs-gameplay/CS_RETREAT_R5_REPORT.md`。

`CS Defuse R6` 已完成：20 planted rounds／140 bomb ticks 可連到 27 proximity、16 progress
ticks 與 4 completes。量到 1 次 stale dead T 阻擋 live CT 的 gate bug；`how:bomb` 也過載
CT 全滅／round timeout／timer zero。報告：`review/cs-gameplay/CS_DEFUSE_R6_REPORT.md`。

`CS Utility Damage R7` 唯讀 audit 已完成：HE/molly 無 damage branch，player smoke 無 LOS
gameplay，flash 有 Pt effect 但與 gun hit 共用 `p.flash` 且無 attribution。`utilDmg:0` 是
gameplay/design placeholder，不是少收既有 damage。報告：
`review/cs-gameplay/CS_UTILITY_DAMAGE_R7_AUDIT.md`。

**下一步（依序）**：

1. 持續遵守 `review/moba-combat/METHOD_CAVEAT.md` 開頭兩條工程規則——尤其
   **「summary counter ≠ gameplay outcome」**。CS 盤點若拿 `exec.*` 計數器當效果指標，
   會重蹈 `towerPushes` 的覆轍（那讓整輪結論作廢）。
2. R3 已沿用 `STAT_IMPACT_FINAL_R10.md` §7 的六種病因完成 16 項矩陣；不得用
   13/16 observed 或 changed-seed count 比較素質強弱。
3. R4 已解除 true clutch/lastAlive baseline coverage；`resilience` 對 t2 只有 1 次 state／
   2 次 combat opportunities，仍不足以 calibration。
4. R5 retreat measurement 已完成；沒有修改 `0.82` threshold、公式或 gameplay branch。
5. R6 defuse baseline measurement 已完成；stale-array 與 `how:bomb` 真 bug 只留證據，
   未修改 gameplay/result/UI。
6. R7 utility read-chain 已完成；禁止為固定 0 新增假 collector 或 UI 數字。
7. 目前安全 measurement Sprint 已收斂。下一步優先建議另案審查 ADR overkill/result semantics；
   它會改 result/rating 與 digest，沒有新授權不得實作。
8. **動手量測前**仍先讀作用點遞增條件（層級／節流／上限），
   確認 KPI 量得到它宣稱要量的東西。本輪最貴的教訓就是這個順序搞反了。
9. learning／synergy 接線、權重、公式、新 branch、角色定位只做證據與建議；
   不直接修改。Calibration 維持 No-Go，直到 measurement coverage 足以辨識病因。

---


## 目前階段

ESMO 目前處於：

**Legacy Recovery + 主幹整合階段**

不是新功能擴張階段。

## 現況（2026-08-04 更新）

⚠ 下方「近期 Roadmap」的 Sprint 19–27 段落停在 2026-07-14，僅供歷史參考。
S28–S29 與 Milestone A–N 之後的實際進度以本節與
`05_Sprint紀錄.md`、`08_目前待辦與風險.md` 為準。

### 對戰（MOBA）

- **Milestone M1.7 RC1**（tag `milestone-m1.7-rc1`，已在 main）——
  英雄決策與撤退。狀態：**程式與自動驗證完成，待瀏覽器實機驗收**。
- 驗證入口是 `node tools/verify.mjs`（flat runner），不是直接跑 runtime29。
- 既有紅燈：runtime29 §29（TD-21）、milestone_j §26/§31（HEAD 即紅）。

### 經營（非對戰）

- **Milestone N1**（分支 `milestone-n-finance`，commit `8c3c8e2`，未 merge）——
  經營時間軸與財務閉環。統一時鐘、週結算、合約倒數、交易帳本。
  驗證 `tools/check_finance_n.mjs` 32/32。
- **Milestone N2**（同分支，未 merge）——經濟平衡。費率集中到
  `economy/economyConfig.js`、薪資由能力推導、贊助拆固定＋績效、
  三種隊伍情境、四週現金預測與資金警告。
  驗證 `tools/check_finance_n2.mjs` 35/35。
  平衡結果：薪資 42 → 12.2 萬/週；一般情境 −24.7 → **+3.5 萬/週**。
  ⚠ 仍待決策：薪資與贊助數值是**第一版平衡基準**，待轉會與合約系統完成後再校正。
- **Milestone N3**（同分支，未 merge）——補完 N2 的兩個缺口。
  ① **開新局入口**：`startNewGame(scenarioId)` ＋ `NewGameScreen`，
     三種情境的起始資金（60／120／300 萬）真的會套用。
  ② **統一賽績**：`economy/formLog.js` 掛在 S25 唯一發獎點，
     MOBA 與 CS 一視同仁地影響贊助績效獎金。
  驗證 `tools/check_finance_n3.mjs` 40/40。
  ⚠ 新發現的平衡決策：新局尚未簽贊助時三種情境都是負現金流
  （−11.7／−7.7／−0.7 萬/週），新手約 5 週見底。是否為預期的開局壓力待定。

- **Milestone O**（同分支，未 merge）——選手招募與隊伍養成基礎閉環。
  `RecruitmentTransaction.v1` 契約（冪等鍵可決定性推導、自帶選手快照）、
  招募純 reducer（名額／餘額／重複三道保護）、招募帳本、圖形化招募狀態列。
  修掉三個實際缺口：沒有 `save()`、沒有重複保護、用亂數與時鐘。
  驗證 `tools/check_recruit_o.mjs` 40/40。
  ⚠ 已知特性：低潛力新秀練到頂週薪仍在下限，養成沒有經濟回饋（Balance 決策）。

### 產品方向（2026-08-04 確認）

**ESMO 未來以線上連線對戰為核心**；新開局與單機財務不再深入擴充。
Milestone O 起的資料契約都以「日後由伺服器接管」為前提設計
（決定性冪等鍵、交易單自帶快照、純 reducer 可重播）。

### 賽季與賽事系統（Q1–Q6 **全部已部署**）

> **2026-08-12 更新。** 下面那一段（「Q1／Q2a／Q2b 已部署；Q3 已完成未部署」起）
> 停在 2026-08-11 的狀態，僅供歷史參考；**現況以本節為準**。

| Milestone | 內容 | 狀態 | verifier |
|---|---|---|---|
| Q1 | `team.id` ＋ `meta.seasonSeed` ＋ `MatchOrigin.v1` | ✅ 已部署 | `q1` 93/93 |
| Q2a | 7 支 AI 隊伍 ＋ Competition/Stage/Fixture 契約 ＋ 賽程產生器 | ✅ 已部署 | `q2a` 112/112 |
| Q2b | `FixtureOutcome` ＋ `teamStrength` ＋ 決定性模擬 ＋ Standings | ✅ 已部署 | `q2b` 92/92 |
| Q3 | 接 `advanceDay` ＋ `competitionGateway` ＋ 出賽 ＋ resume／forfeit | ✅ 已部署 | `q3` 90/90 |
| Q3.5 | 最小賽事 UI ＋ 賽果回寫 | ✅ 已部署 | `q35` 65/65 |
| Q3.6 | 流程安全 hotfix（逾時不換對手、賽事頁返回比賽） | ✅ 已部署 | 併入 q35／o4 |
| **Q4** | `FinalStandings` ＋ `settleCompetitionAward` ＋ 賽季封存 | ✅ **已部署**（main `28e5005`） | `q4` 68/68 |
| **Q5** | **跨賽季換季**（S1 → S2 → S3…） | ✅ **已部署**（main `e34d8a9`） | `q5` 66/66 |
| **Q6** | **季後賽**（Top 4 晉級 ＋ 4 隊單淘汰含季軍戰） | ✅ **已部署**（main `c3a5ba4`） | `q6` 57/57 ＋ 瀏覽器 20/20 ＋ 正式站 14/14 |

**MVP（五個 Milestone）已全部完成並部署。** Q5 是 MVP 之後的第一個延伸，
把「一個賽季」變成「可以一直打下去的賽季序列」。
Q5 部署驗證：Actions run `31566276535`（build ✅／deploy ✅）、正式站 HTTP 200、
線上 bundle `assets/index-CBU6FsAl.js` 與本機 build **逐位元相同**、
正式站實跑 S1 封存 → 開 S2 → 七項驗收全過（細節見 `05_Sprint紀錄.md`）。

Q6 部署驗證：Actions run `31603291866`（build ✅／deploy ✅）、正式站 HTTP 200、
線上 bundle `assets/index-D8fgZrD9.js` 與本機 build **逐位元相同**、
正式站自動 smoke test **14/14**（Top 4 晉級、季後賽 4 場、前四由季後賽決定、
`regularRank` 保留、換季後歷史保留季後賽結果）。

**自 Q6 起瀏覽器驗收全自動**：`tools/browser_check_q6.mjs`（dev）與
`tools/browser_check_q6_prod.mjs`（正式站）各自起一個**獨立 Chrome**
（獨立 user-data-dir／CDP port／headless、關閉背景節流），用 CDP 驅動。
⇒ 不碰日常 Chrome、**不碰正式站存檔**（獨立 profile 下那個 origin 是全新的）、
不需要人工把視窗點到前景。只用 Node 內建 `fetch`／`WebSocket`，未新增相依。

**Q5 的兩個邊界**（與 Ray 確認）：
① 賽事賽季是全案唯一顯示的「賽季」，`meta.season` 降級為經濟層內部週期；
② **只換容器**——不做選手老化、不做贊助換約。

---

#### 🔒 保留項目：正式 Season Boundary / Off-season / 選手世代更替

**後續獨立規劃，明確不在 Q5 擴 scope。**

Q5 只做「賽季容器」的換季。以下整包是**另一個題目**，需要自己的設計文件與 Milestone：

- **Season Boundary**：賽季之間的正式邊界事件（結算儀式、獎項、聲望、升降級）。
- **Off-season（休賽期）**：轉會窗、續約談判、訓練營、選手要求加薪／離隊。
- **選手世代更替**：年齡曲線、巔峰與衰退、退休、新秀梯隊補進。
  ⚠ 主幹**沒有** `agePlayerOneSeason`（只有 `aiTeams.js` 一句「Legacy 有可參考」的註解），
  等於要新建一個養成系統。
- **AI 隊伍隨賽季演進**：七支 AI 目前每季 roster 完全相同，強度不會變。

⚠ **為什麼特別標記**：這四項彼此高度耦合（老化 → 續約 → 轉會 → AI 強度 → 平衡），
任何一項單獨做都會留下半套狀態。要做就整包規劃，**不要在別的 Milestone 裡順手做一半**。

---

**下一個題目（尚未開始，依建議優先序）**：

1. **上面那個保留項目**（Season Boundary／Off-season／世代更替）——
   沒有它，賽季序列在「經營」意義上還是靜態的。
1b. Q6 之後的賽事延伸（依需求再開）：季後賽 BO3、名額／賽制參數化（6／8 隊）、
   `double_elim`、季後賽獨立獎金表。**都不是必要的，缺了也能玩完整賽季。**
2. 既有技術債：舊賽果重送可能寫進別的 fixture（一行修法候選已記錄於 08）。
3. 第二階段（設計文件 §10）：正式「模擬出賽」、模擬器與 LogicEngine 勝率校準、
   Stage Graph 完整（季後賽）、CS 賽事、MMR／牌位、Shop。

### （歷史）賽季與賽事系統（Q1／Q2a／Q2b 已部署；Q3 已完成未部署）

長期架構規格：**`docs/design/賽季與賽事系統架構.md`**（Competition / Ranking / Shop）。
規格於 2026-08-10 定案，Q1／Q2a／Q2b 於 2026-08-11 收尾並 fast-forward 併入
main（`f21d18a`），已部署到正式站。**Q3**（出賽閘道／日曆停止／棄權）同日完成，
`check_competition_q3` 90/90，已 fast-forward 併入 main（**`98a439f`**）並部署。

**Q3.5**（最小賽事 UI ＋ `MatchResult.v1 → FixtureOutcome` 回寫）同日完成，
在分支 `milestone-q35-competition-ui`，`check_competition_q35` 65/65，
**瀏覽器端到端全項通過**（進賽事 → 出賽 → 打完 → 回寫 → Standings → 棄權，0 JS 錯誤），
**未 merge、未部署**。

⚠ 已知缺口：對戰畫面的對手名字仍是寫死的「赤焰軍團」（賽果資料正確，只有顯示名稱錯）。
**Q4 尚未開始**——等 Q3.5 部署與驗收後再開。

已定案的 18 項決策摘要：

- **Competition 採 Stage Graph 抽象**——賽事＝Stage 有向圖，邊是晉級資格。
  MOBA 聯賽與 CS Major 是兩張圖，不是兩套系統。項目差異收在 `formats/*.js`。
- **賽事系統是既有七層比賽契約的「上游排程器」與「下游記分器」**，不是第二條比賽路徑。
  接法是 `MatchOrigin.v1`：assignment 的來源抽象成 ticket / fixture 兩種，
  **不造假 ticket、不建第二條進場流程**。
- **錢的入口從兩個變三個**：新增 `settleCompetitionAward`（賽事名次獎金），
  `cat: "award"` 與單場 `cat: "prize"` 分開，`forecast` 不外推一次性 award。
- **兩條 ladder 分開計分**：`career`（AI 聯賽）／`competitive`（線上），互不換算。
  `RankingKey = (subjectType, subjectId, gameMode, ladderId)`，
  `subjectType` 是日後 PlayerRanking 的擴充點。
- **Shop 設計凍結、第二階段實作**：Product / Shop / Purchase / Entitlement /
  Inventory / Effect 五層分離；雙貨幣 `funds` / `tokens`，`tokens → funds` 永久禁止；
  P2W 防線是有版本的 `CompetitivePolicy`（可驗證、可演進），不是硬編白名單。
- **AI 選手共用 `playerModel.js` 但不進 `profileStore.players[]`**——
  `players[]` 的定義是「會被經營系統寫入的人」。

**MVP 定義**：玩家能完成一個 MOBA 常規賽賽季（玩家 + 7 AI = 8 隊，雙循環 56 場）
→ AI 背景賽快速模擬 → 玩家比賽日走既有 Battle Pipeline 親自出賽
→ Standings → 最終名次 → 名次獎金。

**MVP 切成五個 Milestone**（Q1 / Q2a / Q2b / Q3 / Q4，各附一支 verifier）：

| | 內容 |
|---|---|
| Q1 | `team.id` + `meta.seasonSeed` + `MatchOrigin.v1` |
| Q2a | 7 支 AI 隊伍 + Competition/Stage/Fixture 契約 + `round_robin` + 賽程產生器 |
| Q2b | `FixtureOutcome` + `teamStrength` + 決定性模擬 + Standings 推導 |
| Q3 | 接 `advanceDay` + `competitionGateway` + 玩家出賽 + resume / forfeit |
| Q4 | `FinalStandings` + `settleCompetitionAward` + 賽季封存 |

**Q1 驗收基線已實跑（2026-08-10）**：六支 match verifier **238/238、exit 全 0**
（`match_entry_o3` 35、`matchmaking_o4` 47、`match_room_o5` 45、`match_session_o6` 36、
`authoritative_o7` 48、`result_flow_o71` 27）。都與 TD-19／TD-21 無關。

⚠ **明確不進 MVP**：MMR／牌位、Circuit Points、Qualification 邊、季後賽、
Shop 實作、雙貨幣實作、CS 賽事、`lineups[gameMode]`、`SEATS_BY_MODE`、第三款遊戲抽象。

⚠ **三個要先知道的風險**：
① TD-21（順序公平性 20pp）會被聯賽場數放大，建議在第二階段前解決；
② `advanceDay` 遇玩家賽事日要停止推進，這是全案唯一會修改既有 verifier 斷言的地方（Q3 單獨處理）；
③ MVP 模擬勝率與 LogicEngine 不保證一致，這是刻意取捨，校準列第二階段。

### 建議的下一步（依優先序）

1. **N1–N3 的瀏覽器實機驗收**——三者都還沒在畫面上看過。
2. **開局現金流的平衡決策**——新局未簽贊助時三種情境都是負的（見上）。
   確認是否為預期壓力，或調整 `economyConfig.js`。
3. **商店（equip）與經營儀表板（dash）**——Dashboard 僅剩的兩個誠實佔位。
   有了週期性支出與現金預測，商店的取捨才有意義。
4. **轉會市場／合約談判**（Legacy NegotiationModule）——完成後要回頭重新校正
   N2 的薪資與贊助費率（身價／簽約金／違約金會進同一個經濟迴圈）。
5. **AI 對手隊伍 + 賽程聯賽化**——紅方目前全隊中性能力，
   Prep 的「賽程」分頁因此未恢復。這是讓賽季有結構的前提。
   ⇒ **已於 2026-08-10 完成規劃**，見上節與 `docs/design/賽季與賽事系統架構.md`；
   對應 Milestone Q1 → Q2a → Q2b → Q3 → Q4。
6. 技術債清理：`src/platform/DashboardScreen.jsx` 死碼、`team.lv/xp` 刻度、
   `meta.reputation` 靜態值、重播持久化（IndexedDB）、bundle 瘦身（2.4 MB）。

## 近期 Roadmap（歷史，停在 2026-07-14）

### Sprint 19：MOBA 主流程修復 + Draft Presentation 串接

目標：

Dashboard  
→ 5 人賽前配置  
→ 配對  
→ Ban/Pick  
→ 戰術  
→ Loading  
→ Battle  
→ Result

重點：

- 修正首頁 MOBA 入口錯接單一選手詳細頁。
- 5 人配置頁恢復。
- Ban/Pick 選誰，Loading 顯示誰。
- Loading 顯示誰，Battle Hero Strip 顯示誰。
- 戰術選擇顯示到 Loading / Battle HUD。
- HeroCodexDetail 與 HeroDetailPanel 分工。
- 英雄圖片 Audit。

### Sprint 20：Hero Images + PostMatch Result Recovery（已完成）

目標：
- 抽取 Legacy HERO_IMG。
- 接到 Codex / HeroDetail / BanPick / Loading / BattleHeroStrip。
- Result / PostMatch 改讀 BattleResult。
- 隔離 genMatch 假資料。

結果：
- HERO_IMG 100 張全數抽出（heroImages.js 資源表 + heroDatabase.heroImage() 唯一入口）。
- 上述 5 個 UI 加上 BattleEndScreen（MVP 卡 / 成長欄）皆已接圖，缺圖有 fallback。
- genMatch / PostMatchDashboard 主幹本來就沒有；BattleEndScreen 早已只讀 BattleResult。
- 補上真正缺口：draftRoster Adapter → BattleResult.players[].heroId = Ban/Pick 選角，
  Draft / Loading / Battle / Result 英雄一致。引擎與 Balance 未動。

### Sprint 21：Management Modules Recovery（已完成）

目標恢復：Recruit / Finance / Inbox / Sponsor / Training / Player Detail / Team / Roster。

原則：先 Component 化 Legacy UI → 再接 Adapter → 不重畫 UI。

結果：

- 八個模組全數 Component 化，接進 `src/screens/manage/`，Dashboard 不再開假 Modal。
- 補上主幹缺的「選手領域模型」（本 Sprint 的真正缺口）：
  `data/playerModel.js`（16 項能力 × 個性 × 士氣 × 位置適配 × 訓練課程 × 贊助商，
  Legacy 逐字）+ `data/players.js`（身分仍讀 ROSTER）+ `data/recruitPool.js`（決定性新秀池）。
- `profileStore` 擴充（非第二套 Store）：players / activeSponsor / scouted /
  finance 四張表 / 收件匣正規化 + 11 個經營行為，全部向下相容 localStorage。
- 引擎、Balance、BattleResult、HeroProgress、SeasonStore、roster、heroDatabase
  git diff 零改變；20 seed 回歸不變。

仍不一致（見 05_Sprint紀錄 Legacy Diff Checklist）：
轉會市場/我的報價（Negotiation 領域）、逐項潛力（需 Contract 擴充）、
CS 分部名單（Sprint22）、賽後獎金回寫財務。

### Sprint 22：CS / FPS Recovery Audit + Minimal Integration（已完成）

目標：確認 `EsportsFPS3D.jsx` 是否仍被主幹使用，並完成可安全完成的最小接線。

結果：

- Audit：孤立 Legacy Presentation（只被 Legacy EsportsGame.jsx import，主幹不可達）；
  BattleResult / SeasonStore / Player Stats / 16 項能力全部未接。
- 接線：Dashboard CS 磚 → CsMatchScreen；名單接 profileStore 真實選手
  （fpsRoster Adapter，Legacy STAT_L2S 逐字）；引擎 Presentation 原封。
- 刻意未接：CS 結果入史（無 CS BattleResult 契約，不偽造 → Sprint 23 提案）。
- 詳見 05_Sprint紀錄 Sprint 22 節。

### Sprint 23：CS Full Match Loop Recovery（已完成）

目標：CS 從「可進入的訓練賽」推進成完整流程
Dashboard → Prep → 選圖 → 戰術 → Loading → 3D FPS → CS Result → 回寫 → Dashboard。

結果：

- CS 賽前流程六段畫面接進 AppShell（Prep / MapSelect / Tactic / Loading / Match / Result）。
- 新契約 `platform/contracts/CsMatchResult.js`（CsMatchResult.v1）：CS 專屬結果格式，
  與 MOBA BattleResult.v2 平行、互不相通；缺值（duration）誠實為 null。
- 回寫：`profileStore.recordCsMatch`（冪等唯一入史口）→ csHistory / finance.funds /
  transactions / meta.fans / 收件匣；公式重用 matchRecorder.updateEconomy（Legacy 逐字）。
- XP 只記錄不回寫 team.lv/xp（刻度不符）；SeasonStore 不接（MOBA 專用，避免污染戰績）。
- 引擎 EsportsFPS3D 零修改（只傳既有 tactic/tacticType props）；MOBA 全域零改變。

### Sprint 24：MOBA 戰術系統（已完成）

目標：把 Sprint19 以來一直是 Presentation 級的 MOBA 戰術，真正接進 LogicEngine。

結果：

- 新增正式契約 `MobaTacticConfig.v1`（八卡 m1–m8，Legacy 文案逐字 + 數值欄位）。
- `LogicEngine.configureMatch()` 嚴格附加；不呼叫 ⇒ 與 S23 逐位元相同
  （獨立 rng2 不污染主 rng）。20 seeds 逐 tick 指紋實測一致 → **Balance 凍結**。
- 戰術只改行為權重，不加傷害/勝率/金錢係數、不寫死勝負
  （m3/m8 跨 16 seeds 勝負皆有出現）。
- 引擎真實計數 → `BattleResult.tacticExecution` → 賽後「戰術執行」面板。
- TacticScreen 修好固定寬度跑版根因、資料改讀契約、適性改用真實 16 項能力。
- `tools/check_moba_tactic24.mjs` 27/27；映射表見 `docs/design/MOBA戰術系統.md`。

未映射（引擎無對應系統，誠實保留不假裝）：heraldPriority / carryPriority /
jungleResourceShare / vision.*。對手戰術無來源 → 固定中性 standard。

### Sprint 25：Unified Match Rewards & Player Progress（已完成）

目標：統一 MOBA / CS 的賽後獎勵、選手 XP、等級與天賦點回寫。

結果：

- 新增回寫交易層 `MatchProgressTransaction.v1` + 單一 Progress Service
  `applyMatchProgress`（唯一發獎點）+ Receipt。
- **不合併** BattleResult.v2 / CsMatchResult.v1，**不合併** MOBA history / csHistory。
- 冪等（transactionId + 帳本）→ StrictMode / 重整 / 返回再進 Result 都不重複發獎。
- 結算移到比賽完成邊界 → 跳過 Result Screen 也不會漏發獎。
- 選手 XP / 等級 / 天賦點閉環成立；persistence migration 安全升級舊存檔。
- 驗證 34/34 + 既有腳本全綠（全部檢查 exit code）。

資料流與公式：`docs/design/賽後結算與選手成長系統.md`

### Sprint 26：MOBA Match Experience Recovery（已完成）

修復四個線上實際發現的問題（既有流程修復，非新功能）：

1. Progress 單一真實來源——所有畫面選手 Lv/XP 讀 profileStore；
   英雄熟練等級分軸標示（根因：LineupScreen 把英雄等級標成「Lv」+ 靜態 ROSTER 名字）。
2. 手機戰術頁——共用 Frame 寬度防護 + sticky footer（確認鈕永遠可點）+
   Lineup/Codex 拔除固定 380px + grid min() 護欄。
3. Player/Hero 語意分離——PlayerAvatar 靜態英雄徽章移除；
   英雄只在 MOBA 情境顯示。
4. MOBA Replay MVP——MobaReplay.v1 + session 擷取緩衝 + 2D 播放器
   （播放/暫停/±10s/事件/0.5–4×/slider）；播已存 frames，零引擎、零 Store。

驗證 35/35；同 seed 擷取前後 BattleResult 位元一致。
設計文件：docs/design/MOBA重播系統.md

### Sprint 27 候選（依優先序建議）

1. **天賦系統（TalentModule）**：天賦點目前**只進不出**——S25 已把點數發到選手身上，
   但花費介面還是 Legacy 佔位。這是最直接的缺口。
2. **CS 賽制與聯賽化**：BO3、對手多樣化（目前只有引擎內建 Compulsary）、
   CS 賽程／AI_TEAMS 領域（Prep 的「賽程」分頁因此未恢復）。
2. **XP / 等級刻度統一**：team.lv/xp（萬 XP 展示刻度）與 Legacy xpGain（50/20）對齊後，
   讓 CS/MOBA 賽後 XP 真正回寫等級（含升級給天賦點）。
3. **MOBA 賽後回寫對齊 CS**：MOBA Result 目前只入 seasonStore，
   獎金/粉絲仍未回寫 finance（matchRecorder 已有公式，缺接線）。
4. Battle Data Extension Proposal 其餘項目（mana / 召喚師技能 / 技能 CD / buff / item /
   chat / caster event）——需 Ray 核准後才能改 Contract。
5. 轉會市場 / 合約談判（NegotiationModule）、天賦 / 商店 / 經營儀表板。
6. bundle 瘦身：動態 import 切分 CS 路徑 + 英雄圖改 public/ 靜態檔（已 1.9MB）。

---

## ESMO UI Migration 狀態（2026-08-22）

### 已正式上線

- 首頁／Mobile Home
- 戰隊名單（Roster）
- 選手完整資料（Player Profile）
- UI release main SHA：`fb0c70fe480d633657c7b77154197c4f190b0d38`
- 正式站：<https://rayhuang0323.github.io/ESMO-/>

### Codex UI Migration 暫停

Codex UI Migration 目前暫停開新 Sprint。Claude Code 另一工作線正在處理：

- Command Deck
- Competition Hub
- CS Season 賽事入口／IA 重整

待上述工作正式進入 `main` 並穩定後，再重新 audit 最新 `main`，確認 UI ownership
與下一個 UI Migration Sprint。

本階段不修改 `AppShell`、`GameRouter`、`Store`、`contracts`、CS、Season、Competition，
也不碰 Claude Code 正在處理的 Command Deck／Competition Hub 工作線。

---

## Fan System v1（2026-08-23 產品核准，尚未開工）

**規格：`docs/design/粉絲系統架構.md`（裁決 1–14 已 freeze）。基準 `origin/main @ 9109fe4`。**

定位是**「接通既有設計」**，不是新增第二套系統。repo 裡已經有粉絲數
（`profileStore.js → DEFAULT.meta.fans`，種子 128,000）、公式（`matchRecorder.js → fanGain`）、
門檻（`playerModel.js → SPONSORS[].reqFans`）、共用發放點
（`rewardFormulas.js → teamRewardsFor()` → `applyMatchProgress`）與冪等帳本——
**缺的只有把門檻校準到正確的數量級、來源權重、一條賽季來源**。

目前 `reqFans` 是 0/500/800/1500/2000/3000 而種子是 128,000 ⇒ **粉絲門檻從開局第一秒就全部達標**，
這條玩法是死的。修法不是把 fans 改小（會逼出大規模存檔 migration），而是把 `reqFans` 改大到同一尺度。

### Milestone

| | 內容 | 產出 |
|---|---|---|
| **F0** | `meta.fans` sanitize ＋ `reputation` **deprecated**（非物理刪除） | 前置，不含玩法 |
| **F1** | **Sponsor eligibility** ＋ **fan source weighting** | ✅ **已實作**。`reqFans` 0/100k/150k/170k/185k/200k；權重 練習 1.0 ／ 聯賽 5.0 ／ Major 8.5。`check_fan_system` 21/21、browser smoke 17/17 |
| **F2** | **Season / Major / Champion fan awards** | ✅ **已實作**（branch `feature/fan-f2-season-awards`）。聯賽奪冠 12,000／Major 奪冠 20,000；`check_fan_system` 48/48。⚠ **兩個待決策**：頂階變快（2.4 季）、CS 聯賽拿不到賽季粉絲（見 08） |
| **F2.1** | **Competition Fan Award Policy** | ✅ **已上線**（`main @ e155b27`，2026-08-23 部署成功）。新增 `fanPolicy` 與 `prizePolicy` 平行 ⇒ CS 聯賽、MOBA 巡迴站／年度總決賽都拿得到賽季粉絲且不發現金；policy-less Event 仍 fail-closed。**TD-28 CLOSED**。`check_fan_system` 66/66 |
| **F3** | ⏸ **DEFERRED — Sponsor pricing**（粉絲級距 × `weekly`） | 不在 v1 範圍。**延後理由**：F4 的「還差 N」已把階梯變成持續可見的進度條，粉絲不再只是一次性閘門；且可達性④⑤已貼邊（頂階良好 3.0 對下限 3、一般 7.8 對上限 8），加價碼倍率會直接改變現金流。**等玩家實玩驗證 F1–F4 的存在感之後再決定。** |
| **F4** | 既有 UI 整合 ＋ 移除假 `audience` ＋ 移除 perk 文案 | ✅ **CLOSED**（`main @ 4b01bd4`，已部署）。Home 本季成長／Sponsor 差多少／賽季總結支持者成長／賽季粉絲獎勵；假 audience 與 perk 文案已清除。`check_fan_ui_f4` **35/35**、browser **29/29**。**零 balance 改動**。未建 Fan Center |
| **F5** | `check_fan_system.mjs` | **基礎 contract verifier（含第 8 條）從 F1 同步開始** |

**執行順序：`F0 → F1 → F5 基礎 → F2 → F4 → playtest → 再決定 F3`**

`playtest` 是真的關卡：F3 要不要做，取決於玩家在 F1–F4 之後有沒有真的感覺到粉絲的存在。

### Fan Contract Addendum（2026-08-23 凍結）

長期 Sponsor 關係分三層，**只有 A 層在 Fan v1 落地**：

| 層 | 決定什麼 | 時間性 | 狀態 |
|---|---|---|---|
| **A** Fans | Sponsor 基本品牌資格 / eligibility | 永久累積 | ✅ F1 實作 |
| **B** Season Performance | 續約、特殊 Sponsor 條件、賽季型合作 | 每季重新評估 | ⏸ 記錄方向，不實作 |
| **C** Form / Hype | 短期熱度推導值 | 會消退 | ⏸ 記錄方向，不實作 |

> **「Fans 決定品牌有多大；當季成績決定現在有多值得合作。」**

Fans 是**永久品牌資產**：不歸零、不每日衰退、跨賽季累積。
但**永久 Fans ≠ 永久享有所有 Sponsor 商業利益**——品牌讓你有資格上談判桌，
談到什麼要看當季。

🔒 **F1 不得偷塞 B / C 層**（會讓 playtest 無法歸因）。
🔒 **不得新增永久 reputation 欄位**（`meta.reputation` 已於 F0 deprecated）。
🔒 **比賽獎金仍由競技成績決定**，不得變成「粉絲越多獎金越高」。

完整契約：`docs/design/粉絲系統架構.md` §〇之三。

### F1 的驗收目標（裁決 B）

`0 / 100k / 180k / 300k / 500k / 800k` **只是 calibration baseline，不是最終 balance**。
F1 驗收看的是可達性：

1. 開局 8 週內必須存在**可維持基本財務的正式 Sponsor 路徑**
2. 第一個真正 Fan-gated 的升級，應在**第一季**看得到明顯進度
3. **中階 ≈ 1–2 個成功賽季**
4. **頂階 ≈ 3–5 個表現良好的賽季**
5. **明確不接受**：正常玩法需要 8–15 季才碰到頂階

🔒 **Hard constraint（verifier 守）**：第二個可用 Sponsor 的粉絲要求
**不得高於新局起始 `fans`**，除非另有經驗證的財務生存路徑。

### Sponsor perk（裁決 A）

`SPONSORS[].perk`（「訓練效果 +15%」等）是**無實作的純文案**。

- **F4 移除文案，Fan v1 不補實作。**
- **不允許形成 `fans → sponsor → training / player power` 的間接戰力路徑。**
- 未來若要重做 Sponsor perk，**另開設計題**。

⚠ Training v1.1（`data/trainingCalculator.js`）已進 main，技術上讓「訓練效果 +15%」變得容易接上——
**這正是必須先把裁決寫死的原因**。

### 範圍邊界（本案不動）

Competition Hub、**Training v1.1（`trainingCalculator`）**、Player progression、
MatchSession / ActiveMatch、`reqWins` 閘門、`STARTER_SPONSORS`、`economyConfig` 既有費率。
**不新增第四個金錢入口**（維持 `applyMatchProgress` / `weeklySettlement` / `settleCompetitionAward` 三個）。

若 F1 發現要達成可達性目標必須改動 `economyConfig`，**停下來回報，不要順手改**（風險 R9）。

### 為什麼價碼倍率被切到 v1.1

`economyConfig` 自帶「待轉會與合約系統完成後再校正」註記。把粉絲與現金流平衡同時綁死，
會變成兩個都調不準。**v1 先讓粉絲擋門，看玩家有沒有感覺；有感覺再談價碼。**


---

# 選手健康與生命週期（2026-08-25 產品裁決）

## 已定案並已上線：ESMO 不採用選手隨機受傷／傷停機制

> ✅ **2026-08-25 上線**：`b80e13c` fast-forward 進 main（Actions run #162 success）。
> 正式站 bundle 由 `index-B20kZ-y6.js` 換成 `index-Dmu1wOFE.js`，其中「傷停」出現 **0 次**
> （剩下的 4 個「受傷」是英雄技能描述的戰鬥掉血，不在範圍內）。
> 正式站 smoke **52/52**（Desktop 1366 ＋ Mobile 390）。
> **Player Injury Removal = CLOSED。**

Milestone O2 曾實作一整套受傷（賽後決定性抽籤 → `injuryDays` → 每日 −1 →
傷停中不可出賽 → 名單／首頁／選手頁顯示）。**2026-08-25 裁決取消**，
整套 gameplay 已移除（branch `feature/remove-player-injury`）。

不得再由任何來源產生 `injured` / `injuryDays` / 傷停：
比賽、體力低、連續出賽、隨機 roll、訓練，一律不行。
injury 也不得再成為出賽資格條件。

守門：`tools/check_no_player_injury.mjs`（含 4 個 mutation sentinel）。
舊存檔的欄位相容處置見 `docs/09_技術債務清單.md` TD-29。

## 明確保留（不在移除範圍內）

| 保留 | 為什麼 |
|---|---|
| **年齡 `age`** | Training v1.1 的年齡係數在用；也是 Season vNext 的地基 |
| **體力 / condition** | 輪換策略的唯一來源 |
| **疲勞 / `exhausted`** | 仍是合法的不可出賽原因（體力 < `CONDITION.unfitBelow`） |
| **連續出賽 `matchStreak`** | 仍加重體力消耗 ⇒ 輪換仍有意義 |
| **輪換需求** | 由體力與連續出賽共同構成 |
| **訓練 / Training v1.1** | 成長公式**零語意變更**（含年齡係數） |

⚠ **連續出賽 → 受傷機率** 這條連結已永久移除；
**連續出賽 → 疲勞 → 體力下降 → 需要輪換** 這條保留。

## Season vNext — 設計已裁決（2026-08-25），**READY FOR IMPLEMENTATION**

> 完整設計：`docs/design/Season_vNext_長期生涯與競賽框架.md`
> 量測腳本：`tools/season_vnext_calibration.mjs`
>
> **已裁決（FINAL）**
> · **Q2 Multi-Title Club = Opt-in / Later**——玩家不被迫同時經營 MOBA + CS；
>   第二分部**必須同時帶成本與收益**，不得成為「不開就吃虧」的 mandatory bonus
> · **Q3 Online = Contract only**——不做 server / real matchmaking，
>   **也不做本地 fake Ranked**；但 Career / Growth contract 必須允許未來 AI 與真人 Match 共用
> · **Career Year = 12 週 / 84 天 = MVP baseline**（**不是永久 balance freeze**）
> · **Live Event 不因玩家參與而額外懲罰 Career Time**（Career Calendar 預留 Event Window）
>
> **仍未鎖定**：所有 balance 常數，由 V0A + V0B 的共同 calibration 決定。
> 設計文件只鎖**產品驗收目標**，不鎖公式數值。
>
> 📌 **2026-08-25 更新**：Foundation Calibration 已執行，balance 常數現在**有取值了**
> （gamma 0.6、`sourceBase.official` 3.0、年齡與 learning 曲線）。
> 但它們仍是**校準參數，不是 FINAL freeze**——改任何一個都要連同
> `node tools/foundation_calibration.mjs` 的輸出一起看，並由
> `tools/check_foundation_calibration.mjs` 的產品驗收線（§Y／§X）判定。

### 設計階段翻出來的三件事（會改變優先序）

用主幹真正在跑的函式實跑量測（非估算）發現，**「加上年齡與世代交替」在現行成長模型下會失敗**：

1. **新秀沒有成長空間**——`genProspects` 的中位成長空間只有 **8.4 點**
   （入行時主能力已達潛力的 87.6%）⇒ 「成長期→巔峰期」只是換標籤
2. **成長是漸近線**——12 個 Career Year 後典型新人只關閉 **64.6%** 潛力空間，
   高潛天才更只有 50.3% ⇒ 玩家會看到「潛力 92，一輩子停在 70」
3. **正式賽事只貢獻 10.6% 的成長**（訓練 89.4%）⇒
   「League/Tournament = 正式生涯成果」在數字上是假的

⇒ **Season vNext v1 的第一優先不是 aging，是 Growth Model 重建。**

### Career Year 提案：12 週

不是因為模擬分數最高，而是**對齊既有常數**（`WEEKS_PER_SEASON = 12`、`SEASON_DAYS = 84`）
⇒ 可直接吃現成的賽程間距與週結算冪等鍵。
10 週會讓 3 天的訓練課程塞不進 5 天的場間；14 週讓 17 年生涯多按 80 次推進。

### 已知的結構性缺口（現在就存在）

- **凍齡**：`advanceDay` 只有訓練中心一個入口，且**打比賽完全不推進日曆**
  ⇒ 玩家可以無限打自由對戰刷成長，世界時間一天都不走
- **生涯操作量**：12 週 × 17 年 = 476 次「推進 3 天」⇒ 世代交替體感上到不了

---

### Implementation Roadmap（已裁決）

**Foundation（兩者都完成並共同 calibration 通過才能往下）**

- **V0A** Player Career Growth Model — ✅ **已完成 2026-08-25**
  （`progress/careerGrowth.js` 為 PCGM 單一入口；比賽成長現在認年齡與 learning；
   `trainingCalculator.js` 零 diff；`check_pcgm_v0a` 24/24）
- **V0B** Prospect Growth Space — ✅ **已完成 2026-08-25**
  （原型化生成：養成型／一般／即戰力／超新星；成長空間中位 8.4 → 15.8 點；
   釘住率 41.5% → 0.4%；招募等級只提升資訊品質不讓新人變強；`check_prospect_growth_space_v0b` 31/31）
- **V0C** Match Origin / Growth Source Attribution — ✅ **已完成 2026-08-25**
  （`progress/matchSource.js` 三層來源；`metadata.matchSource` 附加欄位；
   MOBA/CS 共用同一支分類；`check_match_source_v0c` 21/21；TD-35 已解）
- **Foundation Calibration Gate** — ✅ **已完成 2026-08-25**
  （`progress/potentialSpace.js` 共用冪次曲線 gamma = 0.6 ⇒ TD-33 解；
   `sourceBase.official` 3.0、`competitive` 1.0；年齡曲線陡峭化、learning 加寬；
   新增「心志鍛鍊」課程補上三項練不到的能力；`check_foundation_calibration` 57/57）

> ✅ **FOUNDATION_COMPLETE = YES**（2026-08-25）。
> Foundation 路徑：V0A ✅ → V0B ✅ → V0C ✅ → **Foundation Calibration Gate ✅**。
- 🔒 **Foundation Gate**：四者**不得各自宣告完成**。
  成長速度是「公式 × 成長空間 × 來源」的乘積——只修一邊，另一邊會讓結果看起來更糟，
  分開驗收都會得到錯誤結論。這也是實際發生的事：V0A/V0B/V0C 各自綠燈之後，
  一般新人 Year 4 仍只有 42.4%，要到四者一起校準才進到 76.5%。

**成長產品驗收目標**（19–21 歲、正常高潛力新人，正常玩法）

| Career Year | 目標 | 實測（一般新人 / 即戰力 / 養成型） |
|---|---|---|
| Year 1 | 明顯進步，可以進輪換 | ✅ 46.0% / 56.2% / 36.9% |
| Year 2 左右 | 有機會成為穩定主力 | ✅ 59.7% / 69.9% / 50.8% |
| Year 3–4 | 好選手接近成熟／巔峰 | ✅ 76.5% / 83.7% / 69.2% |

（改動前分別是 20.4% / 29.6% / 42.4%。量測：`node tools/foundation_calibration.mjs`）

**年度來源比例**：實測 Training **78.1%** / 正式季賽 **21.9%** / 競技 ≈ 0% / 快速練習 0%。

> ⚠ 原訂 target「Training 40 / Formal 35 / Ranked 15 / Practice 10」**沒有達成，且刻意不追**。
> 那組數字是 Season vNext 設計初稿的早期參考值，前提是四層比賽都已存在。
> 現況：快速練習**刻意 0%**（V0D 已上入口，但它是純測試場，設計上就不給成長），
> Ranked **不做**（Q3 FINAL：契約 only），
> 而競技比賽因為體力經濟幾乎排不進場（**TD-38**）。
> ⇒ 在快速練習與體力經濟落地之前，強行湊比例只能靠把 `competitive` 倍率調高，
> 而實測那會直接做出「刷比賽＝最佳養成法」（base 1.5 時純刷 81% > 認真訓練 75%）。
> **比例是結果，不是目標**；要改比例得先改結構。

**Foundation 之後**

- **V0D** 快速練習模式 ＋ TD-36 — ✅ **已完成 2026-08-26**
  （第三種 `MatchOrigin`：`practice`；第三個生產者 `matchmaking/practiceGateway.js`，
   與另外兩個閘道共用同一條管線；`MATCH_SOURCE.unknown` 把「查不到來源」
   與「明確是練習」分開 ⇒ TD-36 已解、`sourceBase.practice` 可以歸零；
   入口是 MOBA / CS 共用 `MatchPrepFrame` 的一顆次要按鈕；
   `check_practice_match_v0d` 67/67）
  > 快速練習＝**純測試場**：不給成長、不給錢、不給粉絲、不計戰績、不扣體力、
  > 不推進日曆、不碰賽季。它的產品價值是「試新人／試陣容／試位置／試戰術」，
  > **刻意沒有任何可累積的收益**——所以不存在「刷練習比較划算」這種問題。

- **V1** 世界時間基礎 — ✅ **已完成 2026-08-27**
  （`platform/time/worldClock.js` 世界時間契約：推進理由白名單、活動→時間成本表、
   生涯年度邊界；`advanceWorldDays(n,{reason})` 具名入口 ＋ `worldTimeView()` 單一讀取點；
   訓練中心解除「沒人訓練就不能推進」；首頁新增世界時間卡；
   `check_world_time_v1` 46/46）
  > **原本的樣子**：正式 UI 唯一推得動 `meta.days` 的是訓練中心那顆按鈕，
  > 而它第一行就 `if (training.length === 0) return` ⇒ **不指派訓練，世界完全停住**。
  > TD-34 記的是「只靠訓練推進」，實測比記載更嚴重。
  >
  > **生涯年度 = 84 天（7 × 12）已可靠建立**，由 `careerYearOf` 命名、
  > 與 `deriveTime` 同源、且**不受賽事容器影響**（賽季狀態機完全不寫 `meta`）。
  > 這是未來年齡系統可以直接用的邊界——**本輪不動選手年齡**。

- **V2** 時間區塊與年度邊界 — ✅ **已完成 2026-08-26**
  （一般競技改用**每日容量** `COMPETITIVE_BLOCK.matchesPerDay = 3`，
   `WORLD_TIME_COST.competitive` 由 V1 的 `null` 定案為 **0**——不加天；
   `careerYearRollover.js` 建立年度跨越事件，**age +1 已接上**；
   `check_time_block_v2` 47/47）
  > **為什麼不是「打一場 +1 天」**：實跑四種做法（`tools/timeblock_calibration.mjs`），
  > 每場加天與每 N 場加天都讓愛打競技的人一年多老 33–100 天，而且**都要在比賽結算裡
  > 寫時鐘 ⇒ 第二個時間推進者**。每日容量一天都不加，且結構上不可能寫到時鐘。
  > ⇒ 刷 XP 必然要付出世界時間，但競技玩家**不會老得比較快**。
  >
  > **TD-34 兩半皆已解**：世界不會被凍住（V1）＋ 凍齡刷素質的洞補上（V2）。

V3 大顆時間操作 → V4 Lifecycle →
V5 Off-season → V6 AI turnover → V7 Online Event contract

> **NEXT = V4 Lifecycle（年齡與生涯階段）。**
> 年齡現在**真的會動**了（跨 84 天 +1），但目前只影響成長效率
> （`ageEfficiency`）——沒有衰退、沒有巔峰期、沒有退休。
> 「老將可以被長期磨到上限」（Foundation Calibration 未解項）要到那一輪才真正解決。
>
> ⚠ **V3「大顆時間操作」可以往後排。** 它是操作便利性（一次推一週／推到下一場），
> 不是缺口——`advanceWorldDays(n)` 本來就吃任意天數，V3 只是給它更好的入口。
> 而 V4 擋著一個**已知會失效的產品前提**，優先序較高。

---

## Season vNext 實作邊界（一律不做）

下列全部**留待 Season vNext 另行設計**，不得因為「受傷被移除了」而誤以為
選手生命週期也被取消：

- 每年 / 每季的年齡推進
- 成長期 / 巔峰期 / 衰退期曲線
- 退休
- 新人生成
- AI roster turnover（AI 戰隊換血）
- Off-season

這些要站在**現在保留下來的** `age` / `potential` / `learning` / `growthLog` 上，
所以那些欄位與公式在本輪一條都沒有動，並由 `check_no_player_injury` 反向釘住。

---

## Season vNext — 生涯 × 線上競技公平架構（2026-08-26，Design Sprint 已裁決）

完整設計：`docs/design/Season_vNext_生涯與線上競技公平架構.md`（14 節）
本節只放 Roadmap 影響。**docs-only，`src/` 零改動。**

### 這一輪回答的題目

> 生涯可以快轉、選手又會永久成長，怎麼避免玩得快的人在線上天然碾壓其他玩家？

結論一句話：**生涯時間買的是「人才深度與組隊選擇」，不是「線上戰力上限」。**

### 四種玩法的最終責任（取代舊設計 §9）

| | 時鐘 | 永久成長 | 金錢 / 粉絲 | 產出 | 狀態 |
|---|---|---|---|---|---|
| 快速練習 | 都不屬於 | 0 | 0 | 手感、陣容資訊 | ✅ 已實作（V0D） |
| 生涯季賽 | CareerTime | 正式賽最高 | ✅ | 冠軍、獎金、生涯紀錄 | ✅ 已實作 |
| 真人競技 | ServerTime | **0** | **0** | 評分、牌位、排行榜 | 📄 只定契約 |
| 真人定時賽事 | ServerTime | **0** | **0** | 名次、積分、榮譽 | 📄 只定契約 |

⚠ 線上兩層的成長改為 **0**（舊設計是「中 / 中高」）。理由：任何非零值都會讓
「線上能力 = f(玩家有多少現實時間)」，分級與預算擋不住，因為成長會讓人跨級。

### 推薦的公平模型：**CBR 三層**

`Cap（陣容上限）→ Bracket（分級）→ Rating（評分）`
定價**委派既有** `competition/teamStrength.v1`，不新建第二套戰力公式。
**陣容上限只存在於線上，生涯比賽永不套用**（否則養成失去意義）。

### V3 判定：**可以照原計畫繼續（YES）**

V3（大顆時間操作）不碰本輪任何一條不變式，且快轉的代價已經存在
（`ageEfficiency`：34 歲 = 20 歲的 29% 成長效率）。

**但 V3 必須新增兩個 gate**（原計畫沒有）：

| 新增 gate | 內容 |
|---|---|
| `check_time_block_v3` §I7 | **競技容量不得跨日累積**——推 7 天不得拿到 21 場。現況碰巧正確，但沒有測試釘住（TD-42） |
| 多週結算冪等 | 週結算冪等鍵在**一次跳多週**時仍須成立。`check_time_block_v2` §F1 只驗過單週 |

### 後續順序（與原計畫相同，只補註記）

| # | Sprint | 狀態 | 本輪新增的註記 |
|---|---|---|---|
| V0A–V0D / V1 / V2 | Foundation → 世界時間 → 時間區塊 | ✅ 已完成 | — |
| **V3** | 大顆時間操作 | ⏭ **下一個** | 補 I7 sentinel 與多週冪等 gate |
| V4 | Lifecycle（衰退） | 排定 | 關閉 TD-40 的時效缺口——時間才真的有代價 |
| V5 | Off-season（退休 / soft-lock） | 排定 | 同上 |
| V6 | AI turnover | 排定 | — |
| **V7** | **線上契約** | 可與 V3–V6 並行 | **範圍擴大**：由單一 `EventTimeBlock` 擴為七個契約；須先解 TD-39 |

### 明確不做（本輪與可預見的下幾輪）

真人連線 / 伺服器 / 真實 matchmaking / 反作弊、本地 fake Ranked、
定時賽事本體、任何 `online` / `event` 的**生產者**（只定契約形狀）。

### Season vNext V3 — 時間快速推進：**已完成（2026-08-26）**

交付 `src/platform/time/fastForward.js`（規劃器，31 行實碼）、
`profileStore.nextStopView()` / `advanceToNextStop()`、首頁世界時間卡三顆入口。
守門 `tools/check_time_block_v3.mjs` **67/67**（含 4 個 mutation sentinel）。

**核心形狀**：規劃器**提案**（只回答「該推幾天」），V1 的 `advanceWorldDays` **裁決**
（真正推進）。沒有新增第二個時鐘，`meta.days` 的寫入點仍然只有一處。

**Design Sprint 指定的兩個缺口已補**：
- ✅ §I7 競技容量不得跨日累積（**TD-42 已解**）——掃 1–90 天恆等於上限
- ✅ §W 多週結算冪等——一次跳 3 週 = 恰好 3 次，與逐日推進四項逐值相同

**上限 28 天**：一次快轉必須 ≤ 一個生涯年度（84 天），否則可能一次跨兩個年度邊界，
而 age +1 的通知只會出現一次。

⚠ **未經瀏覽器實測**：世界時間卡的三顆按鈕與「下一站」顯示（見 `05_Sprint紀錄.md`）。

### 下一個：V4 Lifecycle

前置條件已齊備：V0A/V0B 的 `closedRatio`、V1 的世界時間、V2 的 age +1、V3 的快轉。
V4 之後 **TD-40 的時效缺口才會關閉**——在那之前，快轉的代價只有「成長變慢」
（`ageEfficiency`），沒有能力下降與選手離隊。

### V3 Closure（2026-08-26）：**V3 = CLOSED**

瀏覽器實測補完，新增 `tools/browser_check_time_controls.mjs`（**21/21**，
桌面 1280 ＋ 真 390px media query ＋ 比賽日必須擋住）。抓到並修掉兩個真缺陷：

1. **手機完全沒有推進世界時間的入口** —— 手機版不渲染 `ClubStatus`，
   TD-34 在手機上一直還活著。修法：`WorldTimeStatus` 放進 `MobileHome` 主要動作之後。
2. **站在比賽日上時「下一站」指向 36 天後的年度邊界** —— 但玩家一步都走不了。
   修法：`nextStopOf` 改為含今天，`daysAway` 0 顯示「就是今天」。

`check_time_block_v3` 由 67 → **69**（新增 §B10／§B11）。
CLAUDE.md 已新增「Season vNext 時間線」現役 verifier 段落。

### V4 Audit / Plan（2026-08-26）：**READY_TO_IMPLEMENT，未實作**

設計：`docs/design/Season_vNext_V4_選手生涯階段與年齡效果.md`

**Audit 的關鍵發現**：年齡在主幹上的足跡**只有一個函式** `ageEfficiency(age)`
（訓練與 PCGM 共用同一支）。它**不影響**比賽表現（`LogicEngine` 讀 `.age` **0 次**）、
不影響週薪、不影響身價；`careerStageOf` 是一個**已接好兩個畫面、但永遠沒有值**的 placeholder。

⇒ 「老將維持高能力」的精確形狀是：35 歲綜合 85 與 22 歲綜合 85 在遊戲**觀察得到的每個面向**
上完全相同，只差在進步比較慢——而那對已經練滿的人等於零影響。**換血沒有驅動力。**

**V4 裁決：改變價值，不改變能力。** 老將 = 貴、練不動、賣不掉，但現在就是強。

| # | 交付 |
|---|---|
| V4-1 | `careerStage` 變成真的（**推導不落盤**，主軸 age，`closedRatio` 只分 rookie/growth） |
| V4-2 | 週薪加入年齡項（持有成本，費率進既有 `economyConfig.SALARY`） |
| V4-3 | 身價（`players[].salary`）加入年齡折舊 |

**明確不做**：能力衰退、退休、Off-season（→ V5）、AI 老化（→ V6）。

⚠ Audit 的反向結論：退休／Off-season／AI 老化**不是 V4 的前置**，
它們是**「做衰退」的前置**——所以 V4 不做衰退就一個都不必碰。
衰退若硬塞進 V4，會連帶把 V5＋V6 一起拉進來，且與剛校準完的 V0A/V0B 成長曲線打架。

### Season vNext V4 — 生涯階段與年齡效果：**已完成（2026-08-26）**

交付 `progress/careerStage.js`（52 行）、`economy/marketValue.js`（24 行）、
UI 接線、`tools/careerstage_calibration.mjs`（量測，不進 CI）。
守門 `tools/check_player_lifecycle_v4.mjs` **44/44**（含 3 個 sentinel）。

**年齡現在有兩個出口，都不碰能力**：既有的 `ageEfficiency`（成長效率）
＋ 新的 `careerStage`（看得見）與 `marketValue`（有代價）。

**核准範圍內的兩點調整都已照做**：
- ❌ **不做**老將週薪溢價——`weeklySalaryOf` 逐值不變（Audit 已證明不需同步調整：
  `weeklySettlement` 自 N2 起不讀 `players[].salary`，兩條路徑不相交）
- ❌ **退役不由 age 推導**——`CAREER_STAGES` 只有五個，不含 `retired`

**仍然不做**：能力衰退、退休、Off-season、AI 老化、選手離隊。

### 下一步：V5 之前，建議先做「退役／離隊」的設計裁決

V4 讓年齡**看得見**也**有代價**，但老將目前仍然：能力不會下降、不會離隊。
⇒ 換血的驅動力只有「市場價值下降 + 練不動」，還缺「他總有一天會走」。

⚠ 順序上的 audit 結論仍然成立：**能力衰退需要 Off-season（不能在週三突然掉）
與 AI 老化（否則只有玩家的世界會老）** ⇒ V5 應該把
「退役事件 + Off-season 階段 + AI turnover」當成**一包**設計，不要拆開做。

## Season vNext V5 Design Sprint（2026-08-26）：**GO**，未實作

設計：`docs/design/Season_vNext_V5_休賽期與世代交替.md`（12 節）

### 三件事是同一個系統

Off-season、老化／退休、AI 世代交替**在同一個時刻發生：生涯年度邊界**。
那個邊界已經存在（V2），目前只做一件事（age +1）。V5 把那一行變成一段**九步序列**。

### Audit 的三個關鍵發現

1. **能力四分類已經在主幹上**：`STAT_DEF[].cat` = 操作／戰術／心理／團隊各 4 項
   ⇒ 衰退方向不必另寫清單。**操作先衰、戰術與團隊緩升** ⇒ 老將換一種強法，不是變廢。
2. **玩家開局剛好 5 人**（`INITIAL_PLAYERS`）⇒ **第一次退休就會 soft-lock**，不是遠期風險。
3. **`AI_TEAMS` 是模組層級凍結常數**（固定 seed、載入時算一次）
   ⇒ 必須改成 **career year 的決定性函式**，不得落盤（否則破壞規格 D9 的邊界）。

### 幾個裁決

- **衰退時鐘用 V4 的 `effectiveAge`**，不用原始 age ⇒ 早熟／晚熟自動有不同衰退時機，**零新欄位**
- **衰退起點錨在巔峰期結束（29 歲）**，不照抄 Legacy 的 26（那會讓人在巔峰期中間變弱）
- **`learning` 排除在漂移之外** —— 它是成長速率輸入，漂移會與 `ageEfficiency` 重複計算
- **退休兩段式**：意向 → 下一個年度才真的走 ⇒ 「玩家有時間找接班人」是**結構保證**
- **soft-lock 用「免費但很弱的青訓補位」守**，不用「人數不足就延後退休」
  （後者可被反向利用：永遠不補人 ⇒ 永遠沒人退休）
- **Off-season 必須有一個會影響下一年的不可逆決策**，做不到就只做背景結算、不做畫面

### Sprint 拆分（V5-2 不得拆開）

| # | 交付 |
|---|---|
| **V5-1** | Off-season 骨架：年度邊界變成序列、年度封存、生涯評估（尚無衰退、無退休） |
| **V5-2** | **能力漂移（對稱）**：`applyAgeDrift` 純函式，玩家與 MOBA AI **同時**套用；AI roster 改為 career year 的決定性函式 |
| **V5-3** | 退休意向 → 退休／延役；青訓補位；每年上限；**實跑 soft-lock 證明** |

⚠ **V5-2 的兩半必須同一個 Sprint 出**——只有玩家會老而 AI 永遠 19–27 歲，
等於單方面懲罰玩家。這正是 V4 audit 把 AI turnover 判為「衰退的前置」的理由。

### 兩個收尾條件（不是選配）

- **重跑 Foundation Calibration**：漂移在年度邊界、成長在日常，疊加後 Year 1–4 的
  產品目標可能失效
- **soft-lock 必須用真的 Store 實跑 15 年證明**，不接受推論

### V6（明確不在 V5）

CS AI 老化（前置：CS AI 目前**沒有年齡欄位**）、合約／續約／慰留談判
（`players[].contract` 目前根本沒在倒數）、轉會市場、老將的機制價值（導師／Coach）。

### V5-1 Off-season / 生涯年度邊界：**已完成（2026-08-27）**

交付 `time/offSeason.js`（64 行）、Store 接線、首頁一行狀態。
守門 `tools/check_offseason_v5.mjs` **44/44**（含 2 個 sentinel）。

年度邊界現在**有紀錄、可冪等、只由 `advanceDay` 觸發**，冪等鍵是**年度編號**
（照抄週結算已驗證的形狀）。封存與 age rollover 折進**同一個 `set()`**。

⚠ **邊界刻意不擋快轉**——V5-1 沒有決策，而設計文件自己的規則是
「多一個沒有決策的畫面比沒有畫面更糟」。V5-3 才會變成真的停下來的地方。

### ⚠ V5-2 開工前必讀：設計文件 §13 的三條前置約束

**第一條推翻了 V5 設計文件 §3.2**：衰退時鐘**不得**用 V4 的 `effectiveAge`。
實測：33 歲選手掉 10 點能力會讓 `effectiveAge` **倒退 2.25 年**（33.09 → 30.84）
⇒ 負回饋迴圈，衰退會自我熄火。V5-2 必須另立以 **raw age** 為基底的 aging clock。

另外兩條：`RetirementIntent` 的出賽比例只能小幅修正（不得免疫）；
`AiGeneration` 必須保證跨年度的 **identity continuity**（不得每年整隊重生成）。

### V5-2 年度能力漂移 × MOBA AI 世代交替：**已完成（2026-08-27）**

交付 `progress/ageDrift.js`（63 行，玩家與 AI **共用**）、`aiTeams.aiRosterAt`、
`seasonState.rostersFor` 接線。守門 `check_age_drift_v5` **46/46**（3 sentinel）。

**老化時鐘 = raw age + 決定性個體 profile**（由 `player.id` 雜湊，±3 年，**不讀能力**）
⇒ 「能力下降不能讓時鐘倒退」是結構保證。**不使用** V4 的 `effectiveAge`。

15 年長跑：玩家操作 −21%、戰術／團隊反升、綜合只掉 1.4，`learning` 逐值不變；
AI 平均年齡 24→30 後開始換血並循環，戰力 −2.2%，identity 每年保 4–5 人。

**開工前自檢修掉 V5-1 一個 bug**：年度封存跑在 age +1 之後，
導致第 1 年度記成 23.0 歲（該年度結束時其實是 22.0）。已改為封存在 rollover 之前。

### ⚠ V5-3 開工前的第一個 calibration 項目

`careerSim` **沒有經過漂移路徑**（引用數 0）⇒ Foundation Calibration 的 58/58
**不能**當成「成長+漂移一起仍達標」的證據。直接量測的結果：

`Y1 38.2→41.9%｜Y2 59.6→66.7%｜Y3 67.9→76.2%｜Y4 73.1→81.4%`

判定為**合理的 lifecycle 變化**（19–21 歲落在緩升區段，目標變容易不是變難）⇒ 未 rebaseline。
但這是真實的平衡位移（Y4 +8.3pp），且**青年期緩升可能與訓練成長重複計算**
（與 `learning` 被排除是同一類問題）⇒ V5-3 開工前先處理。

### V5-3 退休意向 × 退休 × 青訓補位：**已完成（2026-08-27）**，Lifecycle 閉環

含開工前的 Age Drift calibration：青年期正向 drift 確實與訓練**重複計算**
（純 aging 5 年主能力 +2.6～3.2，其中操作 +2～+5，等於訓練成長的 11%）。
**最小調整**：操作正向歸零、其餘三類縮到 0.25／0.15／0.2。
只動 AgeDrift 曲線，**沒碰 Training / PCGM，沒有 rebaseline**。
調整後純 aging 5 年 **+0.69**，Y4 偏移由 +8.3pp 收斂到 **+1.2pp**。

交付 `progress/retirement.js`（101 行）、Store 年度邊界接線、收件匣三則通知、
首頁決策提示。守門 `check_retirement_v5` **39/39**（3 sentinel）。

**兩段式退休**：第 N 年宣布意向 → 第 N+1 年真的走或延役（28%）。
沒宣布過的人永遠不會退休（結構保證）；出賽率只做平移，全勤擋不住年齡。
名單地板由**免費但明顯較弱**（綜合 45.4、18 歲）的青訓補位守，退休不因人數不足取消。

**15 年實跑**：意向 5｜退休 4｜青訓補位 4｜**最低人數 5，從未卡死**；
平均年齡在 24→30→25 循環，世代交替真的在跑。

### Lifecycle 閉環狀態

`V0A/V0B 成長 → V1 世界時間 → V2 年度邊界 → V3 快轉 → V4 生涯階段/市場價值
→ V5-1 年度封存 → V5-2 老化漂移 + AI 世代交替 → V5-3 退休 + 補位` **已閉環**。

### 仍在 V6

CS AI 老化（`csAiTeams` 沒有年齡欄位）、合約／續約／慰留談判、轉會市場、
老將的機制價值（導師／Coach）、Off-season 專屬畫面（等決策夠多再做）。

### V6-1 CS AI Lifecycle parity：**已完成（2026-08-27）**

⚠ 先更正一個 audit 誤判：V5 文件說「CS AI 完全沒有年齡欄位」是**錯的**
（grep 被 `courage`/`damage` 淹沒）。實測 40 名 CS AI **全部都有 age**（18–28，平均 23.1）
⇒ V6-1 只需要接線，不需要建資料。錯註解已同步修掉。

交付 `csAiRosterAt` / `csAiLineupAt`、`seasonState` 接線、`check_cs_ai_lifecycle_v6` **32/32**。

**共用核心**：CS 與 MOBA 共用 `applyAgeDrift` 與 `AI_DEPARTURE`；
gate §C4 反向釘住「CS 檔內不得出現任何漂移曲線常數」⇒ 結構上不可能有第二套引擎。

15 年長跑：兩邊年齡都在 22–29 循環、都有換血（CS 3–5 人）、
**CS lineup 失效 0 年**、全 8 隊戰力最大偏移 **1.8%**（MOBA 最多約 5%）。

### V6-2 合約生命週期：**已完成（2026-08-27）**

`players[].contract` 從 Legacy 就存在、UI 也早就在顯示，但**沒有任何地方讓它倒數**。
V6-2 接上那條線：每天倒數、到期**只在年度邊界結算**（不讓選手在星期三突然消失）。

**優先順序明確**：退休先於合約到期；宣布過退役意向的人不得續約。
續約金 = V4 市場價值 × 0.5（與既有估值接軌，無談判 AI）。
名單地板沿用 V5-3 的免費補位：15 年到期離隊 15 人、補位 15 人、**從未低於 5 人**。

守門 `check_contract_v6` **38/38**（2 sentinel）。

### 下一步：V6-3 轉會市場 + Off-season 正式畫面

到 V6-2 為止，Off-season 已經累積出**三個**真實決策：
① 有人宣布退役 → 要不要現在簽接班人
② 有人合約即將到期 → 續約還是放走
③ 續約要花錢 → 和補強搶預算

⇒ **決策夠多了，V6-3 可以開始做正式的 Off-season 畫面**（不再是空殼頁）。

### V6-3 正式 Off-season 經營流程：**已完成（2026-08-27）** — **V6 結案**

交付 `time/offSeasonSession.js`、`OffSeasonScreen.jsx`（六區塊）、
`releasePlayer` / `completeOffSeason`、快轉停止理由 `offSeason`。
守門 `check_offseason_session_v6` **39/39** ＋ `browser_check_offseason` **18/18**
（桌面 + 真 390px，完整走過「年度結束 → 休賽期 → 續約/放走/補人 → 下一年度」）。

**休賽期是本專案第一個會擋住世界時間的狀態**，所以它有一個永遠成功、永遠免費的
出口（「完成休賽期」），加上共用的 `ensureRosterFloor` ⇒ 破產或全部放走都不會卡死。

**只在真的有決策時才開**（V5 設計 §6 的判準），沒事的年度不會多卡一道空殼畫面。

### Season vNext 全線狀態

```
V0A/V0B 成長 → V1 世界時間 → V2 年度邊界 → V3 快轉 → V4 生涯階段/市場價值
→ V5-1 年度封存 → V5-2 老化漂移 + MOBA AI 世代 → V5-3 退休 + 補位
→ V6-1 CS AI 世代 → V6-2 合約 → V6-3 休賽期經營流程
```

**選手會成長、變老、能力分四類變化、市場價值折舊、宣布退役、合約到期、真的離開；
兩個項目的 AI 都會老化換血；而玩家每年在休賽期用同一份預算做真實取捨。**

### V7 之後仍未做

真人競技 / 定時賽事（V4 已定契約，仍是 Not Now）、Coach / Mentor / 導師加成、
完整 AI 轉會市場與談判、Club DNA / Personality。
## CS-C4B｜兩張地圖環境完成（2026-08-27）

- 狀態：`C4B_TWO_MAPS_READY_FOR_OWNER_ACCEPTANCE`。
- 已把 Mirage C3/C4A 的 environment production framework 延伸到 Dust II 與 Inferno；三張地圖共享 presentation framework，但保留 map-specific visual identity，避免未來把所有地圖做成同一張換色。
- Owner review：`http://127.0.0.1:5412/ESMO-/artifacts/cs-c4b/two-maps/owner-review.html`。
- 下一階段：C5（僅列 roadmap，不在本輪實作）；開始前應先完成 C4B Owner acceptance，並另行定義 C5 範圍。

## CS-C4B / C4 正式關閉

- `C4B_TWO_MAPS = OWNER_ACCEPTED / CLOSED`
- Mirage、Dust II、Inferno 三張地圖已完成共用 environment production framework 的正式整合與部署驗證，同時保留各自 visual identity。
- 下一階段建議：C5（另行定義範圍後開始）；本次不實作 C5。

---

# 🚀 Season vNext = RELEASED（2026-08-27）

**V0A～V6 = CLOSED。** 選手生涯循環全線上線。

⚠ 本檔前面那個「## Season vNext 實作邊界（一律不做）」章節已由本次 release **取代**——
那是受傷移除那一輪留下的邊界宣告，當時 Season vNext 尚未規劃。現在它全部做完了。

### Release Gate 結果

| 群組 | 結果 |
|---|---|
| Season vNext V0A–V6（15 支） | ✅ **663 項全綠** |
| Competition Q1–Q6 + shared UI | ✅ 93／112／92／91／68／69／57 |
| Competition Release Gate | ✅ **11/11** |
| CS / Training / Progress / Finance | ✅ `cs23` 28／`talent27`／`progress25`／`finance_n`~`n31` 32/35/40/31／`recruit_o` 41／`condition_o2` 29／`no_player_injury` 29 |
| regress / regress2 | ✅ 結束率 15/15／節奏門檻 8/8 |
| Browser smoke | ✅ `time_controls` 21/21・`offseason` 18/18・`home_ia` 23/23 |
| production build | ✅ |

⚠ **兩次假紅燈已查明並排除**：
- `check_competition_release_gate` 一度 10/11（`career_final` undici 錯誤）——單獨重跑 **12/12**，
  乾淨重跑整體 **11/11**。成因是背景 verifier 併行搶 CDP port。
- `check_progress25` 一度 33/34（第 16 項「tactic24 仍全綠」）——直接跑 `tactic24` 是 **29/29 exit 0**，
  重跑 `progress25` 也是 exit 0。成因是巢狀子行程逾時。

### 已知 waiver / 技術債（不在本次 release 擴大處理）

| 項目 | 狀態 |
|---|---|
| **TD-37** `check_cs_team_identity_consumers_r48` | 既有永久紅燈。SHA 鎖雜湊 **FPS 引擎**；Season vNext 對 `src/battle/fps/` 改動為 **0**，動它的是 main 的 CS-C2C/C3/C4B 線。依既有技術債規則處理。 |
| **TD-39** 定價／模擬可能吃不同能力 | V7 線上契約之前必須處理 |
| **TD-40** V3–V5 之間快轉代價不足 | V5 落地後已大幅緩解（漂移＋退休），保留追蹤 |
| **TD-41** 快轉＋訓練是通往天花板的主要途徑 | 生涯側平衡，留待 balance 輪次 |
| `check_team_development_recovery` | 既有紅燈（首頁入口磚／talentPick 路由），與 Season vNext 無關 |

### V7 之後（本次不做）

真人競技／定時賽事（V4 已定契約，仍是 Not Now）、Coach / Mentor / 導師加成、
完整 AI 轉會市場與談判、Club DNA / Personality。

---

## V7A / V7B（2026-08-28 上線；2026-08-30 **Release Closure 完成**）

> ## ✅ GENERAL_MATCH = RELEASED　RETENTION_V1 = RELEASED
>
> **正式收尾於 2026-08-30**，production SHA **`bc4f797`**、
> deploy run **`33273352390` success**、正式站 smoke **44/44**、
> Release Gate **70 支實跑 / 62 PASS**（8 支非綠全為 main 既有狀態，
> 已登記 TD-45～TD-48）。逐項證據見 `05_Sprint紀錄.md` 最後一節。
>
> 這次 release 的**產品位元組差異為 0**：合併後 HEAD 對 `origin/main` 的
> `src/`／`public/` 差異為空集合，V7A／V7B 的產品碼早在 `b1830b3` 就已上線。
> **READY_FOR_NEXT_PHASE = YES**（下一階段未開始）。

> **V7A = RELEASED　V7B Retention v1 = RELEASED**（2026-08-28）
> production `5f92343`｜Actions run `33090060630` build ✅／deploy ✅｜<https://rayhuang0323.github.io/ESMO-/>
> 本機 gate 全綠（`v7a` 55、`v7b` 58、`v0c` 21、`v0d` 70、`v0a` 24、regress2 8/8、build ✅）；
> dev 瀏覽器驗收 **30/30**；正式站 smoke `browser_check_prod_v7_release` **41/41**。
> ✅ **TD-44 = CLOSED**（2026-08-28，`b1830b3`）：打完練習之後賽前頁回得到一般對戰了。
> 終局判定抽成 `contracts/matchFlowIdle.js` 共用；`inPractice`／`activePractice` 拆開。
> gate `check_td44_practice_exit` 46/46、`browser_check_td44_practice_exit` 33/33（MOBA ＋ CS）、
> 正式站 smoke **44/44**。

### V7A 一般對戰收口 — **RELEASED（GENERAL_MATCH_CLOSED = YES）**

一般對戰的正式定位 ＝ **日常低壓力實戰**。

| | 保留 | 禁止影響 |
|---|---|---|
| | 少量實戰成長（1.0，官方賽 3.0）| 正式聯賽排名 |
| | 一般生涯收益（錢／粉絲）| 巡迴積分、晉級、Championship |
| | 每日容量 3 場 | 正式賽季獎金、冠軍與正式榮譽 |

Audit 結論：**邏輯側本來就符合**，只補了兩個真缺陷與一組 UI 名稱。
gate：`check_general_match_v7a`（47）＋ `browser_check_general_match_and_objectives`。

- 快速練習曾經**有永久金錢影響**（`formLog` → 贊助績效獎金），已修
- 打完一場之後「快速練習」按鈕會消失，已修
- 一般對戰在 UI 裡本來**沒有名字**，已補層級橫幅與今日容量

### V7B Retention Foundation v1 — **RELEASED（RETENTION_V1_COMPLETE = YES）**

設計：`docs/design/Retention_v1_設計.md`。gate：`check_retention_v7b`（58）。

日／週／季三個尺度，綁**世界時間**（永久排除 ServerTime）。獎勵只有俱樂部點數，
出口是純展示的聲望等級。日常目標**不得**直接給永久戰力。

### 下一步的候選（尚未排序，未開工）

| 候選 | 為什麼 |
|---|---|
| **Retention v2：點數兌換出口**（TD-42）| v1 的點數目前只換得到聲望等級 |
| **不同戰術週目標**（TD-43）| 要動被凍結的 `MatchProgressTransaction` metadata 白名單 |
| **Foundation Calibration** | PCGM 數值仍標記 provisional |
| **TD-39 定價／模擬能力來源不一致** | V7 線上契約之前必須處理 |

## CS-C5A.2 Combat Audit（2026-08-27）

- 狀態：`C5A2_COMBAT_BEHAVIOUR_READY_FOR_OWNER_ACCEPTANCE`，尚未 Owner Accepted；未 merge、未 push、未 deploy，未開始 C5B。
- 本輪收斂 reaction latency、weapon cadence authority、最小 target-lock tactical layer、route/collision audit，以及五類合法 CC0 實錄槍聲接入；未修改 damage、fire-rate stats、economy、MatchSession、Competition、Training 或 Season。
- 三圖 Battle、P0 regression、production build/preview、390×844 viewport smoke 與 180 秒 long-run 已自我驗證；中文 Owner Review：`http://127.0.0.1:5470/ESMO-/artifacts/cs-c5a2/owner-review/owner-review.html`。
- Roadmap decision：先等待 C5A.2 Owner acceptance；下一階段候選仍為 C5B，但本輪不開始 grenade、smoke 或完整 audio system。

## CS-C5A 正式收尾（2026-08-28）

- 狀態：`C5A_DESKTOP_OWNER_ACCEPTED`／`C5A_CLOSED`。
- 以最新 `origin/main` `e30f1d6` 整合 C5A；整合後 C5A、C5A.1、C5A.2 與既有 CS regression gates 全部 PASS。
- Production release 前已完成 production build、三圖 Battle、390×844 smoke 與 180 秒 long-run；尚未開始 C5B。
- Android real-device validation：`PENDING_AFTER_PRODUCTION_DEPLOY`。

## CS-C5B Utility FX — **CLOSED（2026-08-30）**

- 狀態：`C5B_OWNER_ACCEPTED`／`C5B_CLOSED`；以最新 `origin/main` `a0850179c43722c04c7f79783b3d544aad9745e4` 為基線整合後完成 release closeout。
- 完成 grenade／smoke／flash／HE／molly 的 bounded presentation：authoritative trajectory 插值、smoke grow／hold／dissipate、多層 volume／marker、HE flash/dust/debris/impact、flashbang local fade/recovery；未新增功能，未改 combat timing、tactic／route／weapon／bomb logic。
- C5B gates、全 CS regression、C5A gates、三圖 Battle、390px smoke、180 秒 long-run 與 production build 全部通過；既有 large-chunk warning 維持為非阻擋風險。
- 正式站：<https://rayhuang0323.github.io/ESMO-/>。下一階段 C5C 未開始；Android 真機視覺、FPS、觸控、AudioContext 與熱節流仍由 Owner 驗收。

### C5B release closeout verification（2026-08-31）

- Owner 已接受 C5B；本輪以 `origin/main` `a0850179c43722c04c7f79783b3d544aad9745e4` 為基線，整合 commit `25a2a4a46968921dd353741ff6e30d840413e111`。未新增功能、未改 combat timing、tactic、route、weapon 或 bomb logic，未開始 C5C。
- C5B `55/55`、tactical `26/26`、route-interrupt runtime、C5A.1 `17/17`、C5A gunplay `11/11`、C5A.2 `23/23`／`39/39`、CS series `46/46`、Major `74/74`、honors `45/45`、recap `64/64` PASS；production build、三圖 Battle smoke、390px smoke 與 P0 180 秒 long-run PASS。
- Utility gate 的 HE 判定已修正為「每個 viewport 的三圖 Battle run 至少有 HE coverage」，逐圖仍驗證 flash/recovery 與其餘 runtime 契約；修正的是 verifier coverage，不是放寬或修改 gameplay authority。下一步只剩本輪授權的 merge/push/Pages deploy 與 production smoke。

### C5B production release result（2026-08-31）

- `origin/main` final SHA：`0212e3a146d55bca51e6911c44bee2d0ff98b8b6`；Pages workflow `33324847169`：`success`。
- Production：<https://rayhuang0323.github.io/ESMO-/>，HTTP `200`；production smoke `44/44 PASS`。
- local／production bundle `assets/index-Di2GbNPy.js` byte length `3,234,181`、SHA-256 `52bb805ff2ed55357f49e8a506f3df750f99d43ac737ae8e49c6b978952dccb7` 完全一致。
- 狀態正式標記為 `C5B_OWNER_ACCEPTED`／`C5B_CLOSED`；C5C 未開始。

## CS-C5V Map Selection / Veto — **OWNER ACCEPTED / CLOSED（2026-08-31）**

- Practice：Mirage／Dust II／Inferno 直選後才進 Battle。
- 一般配對：玩家勾選 map pool，系統只從雙方交集做 deterministic weighted 決定；無交集 fail-closed。
- 正式賽事：BO1 雙方輪流 Ban；BO3 契約為可擴充 `Ban → Pick → Pick → Decider`。現役三圖恰為 BO3 所需三圖，Ban 階段明確略過；未來 map pool 擴充後自動先 Ban 至三圖。
- Authority：Competition 宣告 format，MatchSession／ActiveMatch 擁有 Veto 實例，MatchSeries 消費 resolved map order，Battle 消費單一 mapKey；localStorage 向下相容。
- C5V deterministic `35/35`、Browser `24/24`、Competition／Session 與 C5A/C5B/P0 regression、production build 全 PASS。Preview：`http://127.0.0.1:5187/ESMO-/`。
- Owner 驗收後四項修正已納入；release code commit `9646786971304036773c465dfed6b199dab6ddb9` 以 fast-forward、零衝突整合並推送 `main`。Pages workflow `33332608619` success，production C5V `24/24` 與 targeted hotfix `8/8` PASS。
- 正式標記：`C5V_OWNER_ACCEPTED`／`C5V_CLOSED`。Production：`https://rayhuang0323.github.io/ESMO-/`。C5C 未開始。
---

## V7-2.8 / V7-2.9　Online CBR v2（2026-09-01）— **BLOCKED，等 AWP triage**

> ⚠ **本段描述的檔案不在這條 release 線上。** V7-2.8 / V7-2.9 的四份契約與
> `check_online_valuation_v29.mjs` 住在 `v7/fast-calibration`：它們相依
> `squadSnapshot.js` → `onlineCbr.js`，整合進來等於把整條 Online CBR 鏈一起帶進來。
> AWP / CBR / Rating 是**另一條 owner 線**，與 Meta Progression release 分開推進。


### 現況一句話

CS 側的 CBR 已用真實引擎大樣本量過，結論是**現行參數不成立、而且問題不在參數**。
架構護欄已就位，等 Codex 的 AWP slot triage 回來才知道往哪走。

### 已完成

- **V7-2.8 / TD-52**：CS 大樣本 CBR calibration（Mirage bounded calibration cell，
  n=400/項、4400 場）＋ cross-map sanity ＋ root-cause 診斷。詳見 `05_Sprint紀錄.md`。
- **V7-2.9**：四份契約（`onlineValuation` / `cbrDecisionGate` / `calibrationEvidence` /
  `matchmakingPolicy`）＋ verifier `check_online_valuation_v29.mjs`（62/62）。
  **未改任何 production 數值或行為。**

### 三個已定案的結論

1. **`MATCH_BAND = 4` 在 CS 不成立**：成本差 4 ⇒ 76.5–90.8%（三圖皆顯著）。
   現行註解宣稱的 67% 來自 `simulateFixture`，與真實引擎不符。
2. **`starExcess = 0.05` 無法判定**：等成本的 one-star 效應跨戰術從 +42.75pp 到
   −49.50pp。**這是 MODEL_SHAPE_PROBLEM，不是參數問題。**
3. **主因是 SLOT_ROLE（role × tactic 交互）**：同圖同戰術同成本，星星換席位
   勝率 0%↔90%；哪個席位好由 tactic 決定。**不是 map 層級敏感度。**

### 下一步（由 AWP triage 決定，不由本檔決定）

```
AWP_TRIAGE = BUG        → 等 CS owner 修正 → limited recalibration → 再評 valuation
AWP_TRIAGE = DESIGN     → role-aware valuation experiment
AWP_TRIAGE = UNRESOLVED → CBR BLOCKED，不進 Rating   ← 目前在這裡
```

### 一個尚未有答案的設計問題

**tactic 在配對之後才決定。** 玩家在 `CsTacticScreen` 每場選戰術，而 tactic 正是
決定 role 價值的維度。⇒ Valuation 在配對當下拿不到它最需要的 context。
要嘛對 tactic 分布做邊際化、要嘛承認 power 是區間而非點值。
這會直接決定 `confidence` 那一格的語意，需要 owner 決策。

### 不做的事（本輪明文）

不調 `starExcess`／`MATCH_BAND`、不實作 role-aware 權重、不實作 tactic/map pricing、
不改 CS runtime、不開始 Rating、不 push／deploy。

## CS RESIDUAL_TACTIC_SYNC_P1（2026-09-03）

- Status: runtime root cause fixed in an independent P1 worktree. `currentSideByTeam` is now the sole actual-side authority; stable tactic ownership is deterministically projected onto the legal T／CT tactic and route library after side changes.
- Evidence: Mirage、Dust II、Inferno same-seed natural completion and post-swap authority guard `4/4 PASS`; C5V／C5C／C6C／Series／MatchSession／Competition regression evidence recorded in `docs/handoff/CS_RESIDUAL_TACTIC_SYNC_P1.md`.
- Release boundary: no AWP／CBR／rating calibration change and no Meta Progression／Club Assets or C5C／C6C worktree change. Existing C5B timing debt、Node 24 gate-wrapper exit issue、large-chunk warning and Android real-device validation remain explicitly tracked.
## CS RESIDUAL_TACTIC_SYNC_P1 release closeout — 2026-09-03
- P1 runtime fix 已整合並部署：stable team tactic owner 維持穩定，actual T/CT side 透過 deterministic projection 取得合法 tactic / route / formation；不涉及 AWP balance、CBR、Rating 或 Meta branch。
- 狀態：`RESIDUAL_TACTIC_SYNC_P1 = CLOSED`。剩餘 C5B timing verification、Node 24 gate-wrapper、Vite large-chunk 與 Android 真機驗收列為既有 debt / pending，不再阻塞此 P1。

## Club Identity v2 + Social Identity v1 + Dashboard Scroll P0 release closeout — 2026-09-03

- Owner Review 判定 v1 `REVISE_BEFORE_RELEASE`；本輪回應退回意見重做視覺與社交層，
  Owner Review 結果 `ACCEPTED`，正式合併 `origin/main`（含已 CLOSED 的 P1）並發布。
- 狀態：**`CLUB_IDENTITY_VISUAL_V2 = RELEASED`**、**`SOCIAL_IDENTITY_V1 = RELEASED`**、
  **`DASHBOARD_SCROLL_P0 = CLOSED`**、**`CLUB_PROGRESSION_CONTRACT_V1 = DESIGN READY／
  NOT IMPLEMENTED`**。
- Production main：`cbf5edf5f40c685973554b8683a68224896ae206`。Release gates 與正式站
  smoke（55/55，含桌機完整 CS 對戰掛載）明細見 `08_目前待辦與風險.md` 同名 closeout 節
  與 `00_目前專案狀態.md`。
- Release boundary：未改 CS runtime／CBR／Rating；`RESIDUAL_TACTIC_SYNC_P1` 屬 CS owner
  線，本次合併採用其原樣（`EsportsFPS3D.jsx` 與 origin/main 逐位元組一致），未在此線修改。
- **Browser Harness Reliability 從「已提案」升級為 next engineering priority**：本輪釋出
  過程中實際撞見既有債的兩種模式（gate cleanup 卡住不退出、資源緊繃造成的一次性逾時假紅），
  兩者都用乾淨重跑或終止卡住行程排除，不影響本次 release 的判定，但代表這項 debt 該排進
  下一輪工程優先序，而不是繼續停在提案階段。
- Club Progression Contract v1 只完成設計與現況稽核（`docs/design/ClubProgression_現況與
  Contract_v1.md`），**未實作任何 progression 行為變更**——首頁 LEVEL/XP/BADGE 是否要接
  真實權威、週目標門檻是否要對齊實際賽程供給量，留給下一輪決定。

## Browser Harness Reliability v1 — IMPLEMENTED／VERIFIED（2026-09-04）

- 狀態：**`BROWSER_HARNESS_V1 = IMPLEMENTED／VERIFIED`**。純工程 Sprint，
  **未改任何遊戲產品行為**；本地 commit，未 push、未 deploy。
- 新檔案：`tools/browser/harness.mjs`（可重用 harness：unique port、process
  ownership、startup／total timeout、finally cleanup、結果分類、精簡 evidence）
  與 `tools/browser/run-gate.mjs`（外層 supervisor，提供「即使 cleanup 卡死也
  一定結束」的硬保證——這需要獨立 process 才做得到，因為卡在同步呼叫的
  event loop 連自己的 `setTimeout` 都不會觸發）。
- **三種結果語意**：`PASS`(0)／`PRODUCT_FAIL`(1)／`HARNESS_FAIL`(2)。
  `HARNESS_FAIL` 不會被算進產品 pass/fail。配套的 AI workflow 規則
  （未確認 `PRODUCT_FAIL` 前不得改產品程式）寫在 `AGENTS.md` §7。
- 已 migrate 4 支作為 v1 proof，產品斷言數與遷移前完全相同。其餘 48 支
  legacy gate 未動（Sprint 明文不要一次重寫全部），清單與建議順序見
  `08_目前待辦與風險.md` 同名章節。
- 驗證 A–F 全部實跑通過，含人工製造的 product fail／port 佔用／事件迴圈鎖死。

## Club Facilities Checkpoint — DESIGN FIRST（2026-09-04，TD-56 release 後）

> ⚠ **本節已被後續裁示取代（2026-09-05）**，保留為決策脈絡。
> · `FACILITIES_NEXT` 由 `DESIGN_FIRST` 改為 **`DEFER`**。
> · 本節末尾建議的「直接啟用那 8 個 `future` 節點」**已被細化**：
>   8 是**候選數**，實際 `ADOPTED_NODES = 6`、`REJECTED = 2`
>   （`general_scout_support`、`management_finance`），且每個只開 1 階。
>   **不得為了湊回 8 個而補新節點。**
> · 最新結論見下方「Team Development Expansion & Online Boundary v1」與
>   `docs/design/TeamDevelopment_Expansion_v1.md` §10。

短版 Roadmap／Product Architecture Checkpoint。**只做 audit 與建議，未實作任何功能。**

### 現況：七個系統的責任與資源

| 系統 | 產出 | 消耗 | 權威 |
|---|---|---|---|
| Team Development | 4 類 20 節點（12 個活的／8 個 `future`），能力＋解鎖旗標 | **Development Points**（18 點） | `development/` |
| Club Assets / Coach | 一位裝備中的總教練提供能力；識別是純外觀 | **Club Points**（700／1100／1700） | `assets/clubAssetsState.js` |
| Club Mastery | 流派認同、戰術變體解鎖 | 比賽行為（非點數） | `mastery/` |
| Club Progression | Club Level（由 Club XP 推導，不落盤） | — 只進不出 | `progression/` |
| Training | 4 門課程改 16 項能力 | 選手體力＋世界日 | `data/playerModel.js` |
| Scouting | 新秀池與偵查等級 | 世界日（`SCOUT_DAYS`）＋ Funds（簽約） | `data/recruitPool.js` |
| Retention Economy | 日／週／季目標 → Club Points ＋ lifetime | — | `retention/` |

### ⚠ 最關鍵的發現：能力欄位已經飽和

`clubCapabilities.CAPABILITY_POLICY` **只有四個 kind**，而且都已經有兩個來源在餵：

| kind | 上限 | Team Development 最大 | Coach 最大 | 合計 vs 上限 |
|---|---|---|---|---|
| `trainingDaysReduction` | **2** | 3 | 1 | 4 ⇒ **已超供** |
| `dailyRecoveryBonus` | **8** | 12 | 4 | 16 ⇒ **已超供** |
| `scoutDaysReduction` | **2** | 3 | 1 | 4 ⇒ **已超供** |
| `unlocks` | 無上限（聯集） | 6 個旗標 | 2 個旗標 | 冪等 |

⇒ **第三個來源餵同樣的欄位，玩家一點感覺都不會有**——上限早就被前兩個吃滿。
Facilities 要有意義，只有三條路：① 提高既有上限（＝重新平衡 TD 與 Coach）、
② 新增 capability kind（＝要有**新的消費端**，那才是真正的工作量）、
③ 不給數值，只給解鎖／容量。

### 1. Club Facilities 應該負責什麼

**應該**：俱樂部的**容量與規模**——「你能同時做多少事」，而不是「你做得多快」。
既有系統已經佔滿「多快」（Training 天數、Scout 天數、恢復速度）。
候選責任（都需要新的消費端，見 §5）：

- 同時可訓練人數上限（目前無此概念）
- 名單容量 `ROSTER_CAP` / 青訓席位
- 每日競技場次容量 `COMPETITIVE_BLOCK.matchesPerDay`（目前寫死 3）
- 週營運成本結構（把 Funds 接進俱樂部經營）

**不應該**：再發一次訓練加速、恢復加成、球探加速——那三個是 Team Development
與 Coach 的既有責任，而且上限已滿。

### 2. 放進 Facilities 會與誰重複

| 若 Facilities 提供 | 與誰重複 | 嚴重度 |
|---|---|---|
| 訓練加速 | TD `general_training_flow`（3 階）＋ `coach_conditioning` | 🔴 直接撞號，且已超供 |
| 體力恢復 | TD `general_recovery`（3 階）＋ `coach_conditioning` | 🔴 同上 |
| 球探加速 | TD `management_scout_network`（3 階）＋ `coach_scouting` | 🔴 同上 |
| 賽前情報解鎖 | TD 的 6 個 unlock 旗標 ＋ `coach_tactical` | 🟠 旗標可聯集，但責任模糊 |
| 青訓／球探基礎建設 | **TD 已保留 `general_scout_support`、`management_academy`** | 🟠 概念被佔走 |
| 贊助／財務 | **TD 已保留 `management_sponsorship`、`management_finance`** | 🟠 同上 |

⚠ Team Development 的 **8 個 `future` 節點**（可購買點數 0）當中，至少四個
（成長支援、球探支援、贊助拓展、財務規劃）正是 Facilities 最直覺會claim 的題目。
**先決定它們歸誰**，否則兩邊會長出同名的東西。

### 3. Facilities 應該是什麼形式

**建議：unlock / capacity system，不是第四棵技能樹，也不是純 passive modifier。**

- ❌ **建築升級樹**（Lv1→2→3 ＋ 前置）＝ 與 Team Development **同形狀**：
  節點、階級、前置、點數。那會是第三棵樹（見 §5）。
- ❌ **passive career modifier**＝ 直接落進已飽和的四個 capability 欄位。
- ✅ **沿用既有的資產購買權威**：`assetCatalog.js` 檔頭自己就寫著
  「識別上線只是第一次，之後還有**設施**」。Facilities 作為**第三份型錄**
  接進 `clubAssetsState.js`，一次購買、永久擁有、`competitivePolicy` 既有欄位，
  **不新增購買狀態機**。差別是設施給的是**容量／解鎖**，不是速度數值。

### 4. 用什麼資源購買

**建議：Funds（資金），而不是 Club Points。**

| 資源 | 現況 | 判斷 |
|---|---|---|
| **Funds** | 收入來自週結算＋獎金；**目前唯一的出口是續約與簽新秀** | ✅ 有嚴重的 sink 缺口。設施是「俱樂部基礎建設」，用錢買最符合玩家直覺 |
| Club Points | 已是 Coach＋識別的貨幣，`clubPointsLifetime` 是購買資格 | ⚠ 再加一個大 sink 會與教練競爭同一份預算，稀釋既有選擇 |
| Development Points | 18 點、S6–S7 用完 | ❌ 供給太小，且它的語意是「路線選擇」不是「蓋東西」 |

Funds 還有一個結構優勢：設施可以帶**週營運成本**，讓「蓋了就要養」成真，
這是目前經濟層完全缺席的一條負回饋。

### 5. 會不會產生第三／第四套技能樹

**會，如果照建築升級樹做。** 目前已經有兩套進度結構：

- Team Development：節點／階級／前置／點數（**樹**）
- Club Mastery：doctrine track／需求種類／領取（**軌道**）

再加一棵有前置與階級的設施樹 ⇒ 玩家要同時理解三套不同規則的進度系統，
違反 `ESMO_UIUX設計原則.md` §4「一畫面一重點、不要同時要求玩家理解太多系統」。

**避免方式**：設施做成**扁平的一次性購買清單**（像教練型錄），
沒有階級、沒有前置圖，資格條件沿用既有的 `prerequisite` 形狀。

### 6. 是否影響 Online competitive fairness

**是同一個既有問題，不是新問題。** 現有骨架已經處理了一半：

- `coachCatalog` 的 validator 有硬規則：**「有 capability 就必須是 `careerOnly`」**。
- 識別（純外觀）一律 `cosmeticNeutral`。

所以設施只要有能力欄位，就會被同一條規則強制標成 `careerOnly`。

但 TD-56 留下的 `ONLINE_FAIRNESS_REVIEW_REQUIRED = YES` **仍未解**：
`scoutDaysReduction` 一稿兩用（同時改新秀分布）、`trainingDaysReduction` 加速成長，
兩者都流進名單強度。**設施若碰容量（同時訓練人數、名單上限），會讓這條路徑更粗。**

⇒ 建議：**在 Facilities 開工前先結掉 online fairness 的裁示**，
否則會在一個未定案的地基上再疊一層。

### 7. 建議

**`DESIGN FIRST`** —— 不是 GO，也不是 DEFER。

理由：題目本身成立（Funds 沒有 sink、S6–S7 之後沒有新東西可買、
架構已預留設施型錄），但**四個前置決策沒做完之前開工，會直接撞上既有系統**：

1. Team Development 那 8 個 `future` 節點歸誰？（成長支援／球探支援／贊助／財務）
2. 四個 capability kind 已飽和 —— 設施要提高上限、還是新增 kind＋新消費端？
3. Funds 作為設施貨幣，週營運成本要不要一起做？
4. online fairness 裁示（TD-56 遺留）。

**Design sprint 的產出**應該是一份 `docs/design/ClubFacilities_v1.md`，
把上面四題答完，外加一張「哪一條能力歸哪個系統」的責任表。預估遠小於實作。

**更便宜的替代方案（可與 design 並行評估）**：直接**啟用 Team Development 那 8 個
`future` 節點**。供給上限由節點表推導，所以上限會自動變大，S6–S7 的內容真空
立刻被填掉，且不新增任何系統、不動經濟層。這是目前 CP 值最高的一步。

## Team Development Expansion & Online Boundary v1 — DESIGN COMPLETE（2026-09-04）

設計文件：`docs/design/TeamDevelopment_Expansion_v1.md`。
**Audit ＋ Design ＋ Architecture decision，未實作任何產品功能。**

### 結論

| 項目 | 結論 |
|---|---|
| 8 個 future node **候選** | **ADOPTED = 6**（unlock／information）、**REJECTED = 2**。8 是候選數，不是實作數 |
| REJECT 的兩個 | `general_scout_support`（球探線已飽和，且會滑向改人才池）、`management_finance`（現金預測已是免費且無條件顯示，改成付費解鎖是功能倒退） |
| 新增 capability kind | **不需要**。六個倖存者全部走既有的 `unlocks`（聯集、無上限） |
| 提高既有 cap | **不做**。前三個 kind 已被 TD＋Coach 超供 200%，提高上限只是把兩個既有系統一起放大 |
| 啟用階數 | 每個節點 **1 階**（`activeLevelCap: 1`），與既有 live 資訊節點同形 |
| 可購買總點數 | 18 → **24** |
| 全樹 ETA | S6–S7 → **S9**（實跑投影；滿階方案 S14／S18 已否決） |
| 早期曲線 | **S1／S3／S5 完全不變**——上限由節點表推導，只在後段才咬得到 |
| Club Facilities | **DEFER**（條件見設計文件 §6） |

### Online Fairness Contract（本輪定義，未實作）

`CAREER_OWNS_ROSTER, ONLINE_OWNS_MATCH`：生涯決定你**擁有**什麼（roster、
能力、club progression、已解鎖資訊）；career-only passive modifier
（training／recovery／scouting／未來的設施容量）**不得**作為 Online Match modifier；
線上戰力只由出賽名單快照 ＋ online fairness rules 決定，伺服器以 playerId 自行查證。

**這條原則結構上已經成立且已被強制**：`MatchEntryRequest.v1` 明文「只送身分，
不送數值」，`FORBIDDEN_VALUE_KEYS` 遞迴擋下數值欄位，`rosterVersionOf()` 的雜湊
只含身分與編制；四個邊界檔案對 capability 的引用數實測為 **0**。

三個 architecture gap（**已列出，未自行修改**）：

- **GAP-1**：`SquadSnapshot` 不是實作出來的契約，全庫只有一處註解提到。
  實際存在的是 `MatchSquad.v1` 與 `MatchEntryRequest.v1`。名字沒有統一。
- **GAP-2**：能力不跨邊界，但**能力的後果已經烘進 roster**
  （訓練加速 → 成長更快；球探等級 → 更好的新秀池）。
  「生涯養成的名單在線上算不算公平」這個產品問題還沒有答案，需要 Owner 裁示。
- **GAP-3**：沒有 verifier 守這條線。今天 0 引用，明天有人加一行就破了且不會紅燈。

### 下一個建議實作 Sprint

**`Team Development Expansion v1` 實作** —— 6 個節點改 `activeLevelCap: 1` ＋
`effect.kind = "unlock"`、移除 2 個 REJECT、六個資訊面板（沿用既有面板形式與
progressive disclosure）、一併處理 Owner Review ④（節點卡密度，因為六個新面板
會放大它），並附帶小 verifier `check_online_fairness_boundary.mjs` 關閉 GAP-3。

節點表與供給上限**零風險**（上限自動推導、早期曲線實測不變），
工作量集中在六個面板的 UI 與資料聚合。

### Owner Review 裁示（2026-09-05）—— GO

```
FUTURE_NODE_CANDIDATES = 8      ← 候選數（歷史事實，非實作數）
ADOPTED_NODES          = 6
REJECTED_NODES         = 2      general_scout_support / management_finance
TEAM_DEVELOPMENT_FULL_TREE_POINTS = 24
FULL_TREE_ETA          = 約 Season 9

ONLINE_FAIRNESS_PRODUCT_POLICY              = DECIDED
ONLINE_FAIRNESS_ARCHITECTURE_IMPLEMENTATION = PENDING
FACILITIES_NEXT                             = DEFER
```

- **不得為了維持 8 個而補新的節點。** 發展樹縮成 18 個節點是刻意結果。
- **Online 產品原則已裁示**：`CAREER_OWNS_ROSTER` ／ `ONLINE_OWNS_MATCH`。
  Career-only passive modifier（Team Development／Coach／Facilities／
  training・recovery・scouting）**不得直接作為 Online Match modifier**。
  **GAP-2 已被 Owner 確認並接受**：Career progression 會改變 player accumulated
  stats，因此未來 Online Competitive **必須自行建立 effective competitive power**，
  不可無條件把 Career accumulated power 當成最終 Online power。
  交由未來 Online architecture（MatchSquad／snapshot／Cap／Bracket／Rating／
  normalization）處理。**本輪未修改 CBR／Rating／MatchBand。**
- **UI 範圍**：③ Available Points hierarchy 維持 **DEFERRED**；
  ④ Node card density 改為 **IN SCOPE**（節點卡已 11–13 行，再加 6 個會放大問題）。
  只做 progressive disclosure／detail hierarchy，**不重新設計整頁**。

### Phase 0 — Consumer Feasibility Gate（已完成）

Expansion Sprint 的進入條件。六個 adopted node 逐一評估結果：

```
READY_TO_IMPLEMENT    = 0
CLAUDE_SAFE           = 6      N1 成長支援 / N2 MOBA 戰術傾向 / N3 MOBA 賽前總覽
                               N4 CS 戰術傾向 / N5 CS 賽前總覽 / N6 贊助拓展
CODEX_DEPENDENCY      = 0
ARCHITECTURE_REQUIRED = 0
```

- 六個都**不需要**新增 state／authority／migration —— 全部是 `unlock` 旗標
  ＋ 讀既有純函式。發展點帳本、供給表、契約一律不動。
- 六個都**不需要**修改 Codex-owned CS runtime。N4／N5 的讀取點是
  `CsTacticScreen.jsx`，它不在禁區清單內，而且本來就已經是 TD 消費端。
  協調檢查（只讀 commit metadata）：Codex 的 `cs/android-owner-review-v2`
  最後碰該檔的 commit 與 main 相同 ⇒ 未改過。**開工當下仍須重跑此檢查。**
- 六個都可 deterministic verify。

逐節點明細見 `docs/design/TeamDevelopment_Expansion_v1.md` §11。

## Team Development Expansion v1 — IMPLEMENTED（2026-09-05）

```
ADOPTED_NODES_IMPLEMENTED = 6
CODEX_DEPENDENCY_NODES    = 0
TREE_TOTAL_POINTS         = 24
FULL_TREE_ETA             ≈ Season 9
DEVELOPMENT_POINT_SUPPLY_CHANGED = NO
NEW_STATE_ADDED           = 無
NEW_CAPABILITY_KIND_ADDED = 無
MIGRATION_REQUIRED        = NO
ONLINE_BOUNDARY_CHANGED   = 無
NODE_CARD_DENSITY: 11–13 行 → 7–8 行
```

- 節點表 20 → 18（2 個 REJECT 直接移除，未補替代節點）；`future` 節點 0 個。
- 六個節點全部走既有 `unlock` 旗標；capability policy 與三個 cap 一律未動。
- 供給表零改動；早期曲線（S1／S3／S5）逐值不變，只把 S6–S9 的內容真空填掉。
- Owner Review ④ 已完成（progressive disclosure）；③ 依裁示未動。
- ⚠ general／management 兩條線目前沒有 specialty 節點（被 REJECT 的剛好是那兩個），
  路線 stepper 的「由基礎走向專精」對這兩條線略微不精確 —— 低優先 UI 待辦。
- ⚠ N2／N3／N4／N5 **未經畫面實測**（面板在需要完整賽事流程的賽前畫面上）。

詳見 `docs/design/TeamDevelopment_Expansion_v1.md` §12。

### 下一步候選（未開始）

1. N2–N5 的畫面實測（需要走完整賽事流程的 browser gate）。
2. Online Fairness architecture：GAP-1（`SquadSnapshot` 正名）與 GAP-2
   （effective competitive power）—— 產品原則已 DECIDED，架構仍 PENDING。
3. Club Facilities：維持 **DEFER**，條件見設計文件 §6。

## Online Competitive Power Contract v1 — DESIGN COMPLETE（2026-09-05）

設計文件：`docs/design/Online_Competitive_Power_Contract_v1.md`。
**Audit ＋ 契約 ＋ 架構邊界，未實作 CBR／Rating／battle runtime。**
驗證器：`tools/check_online_power_contract_v1.mjs` **44/44 PASS**。

### 最重要的 audit 發現

**CBR / Cap / Bracket / Rating / SquadSnapshot 在 `main` 上全部不存在。**
`starExcess`、`MATCH_BAND`、`onlineCbr`、`squadSnapshot.js`、`onlineValuation.js`、
`matchmakingPolicy.js`、`cbrDecisionGate.js` —— `src/` 全庫 0 命中／檔案不存在。
它們在 `v7/fast-calibration` 那條線上。

⚠ `src/` 裡的 `rating` 是 **BattleResult 的單場表現評分**，與配對 Rating
是完全不同的東西。配對用的評分建議另取名 `LadderRating`，否則兩者永久互相污染。

### 契約現況

| | |
|---|---|
| canonical | **`MatchEntryRequest.v1`**（委派 `MatchSquad.v1` 驗合法性） |
| client 送什麼 | 只有身分與編制。實測陣容條目 **0 個數值型別**，整張申請單唯一的數字是時間座標 |
| server 該自己取什麼 | 能力、體力、士氣、等級、戰力、任何 career modifier 的結果 |
| GAP-2 的位置 | **伺服器由 playerId 回查那一步**，而那一步**今天不存在** ⇒ 不是漏洞，是尚未建造的一層 |

### 決定

- **`MatchSquad` 與 `SquadSnapshot` 是兩個不同概念，兩個都保留，不 rename。**
  前者是 client→server 的**申請**（不可信），後者是 server 內部的**裁決依據**（權威）。
  合併會直接毀掉目前唯一真正成立的 identity-only 保護。
- ⚠ **初稿推薦 Model A，已於同一輪被 Owner Review 推翻**（見設計文件 §11）。
- **推薦模型 = C（保守版）**：raw stats 當**輸入**、server 權威定價、
  加一個預設關閉的 **effective-power guardrail** ＋ **mode-specific hook**。
  預設 `policy: "none"` ⇒ **今天行為與 A 完全相同**，但不把
  「raw stats 永遠是最終 online power」寫成不可逆的 FINAL。
- **B（完全抹平）仍然否決**：抹平養成成果等於把經營遊戲與線上切開。Owner 也沒有要求它。
- **推翻 A 的理由是實測，不是偏好**：定價路徑
  （`simulateFixture` → `teamStrength(players[])`）看不到天賦加成，
  而引擎路徑（`mobaRosterAdapter` → `.map(withDerivedStats)`）看得到
  ⇒ 實測 **69 vs 73（5.8% 免費戰力）**，且天賦只是七個未定價向度之一
  （英雄熟練、英雄定位、召喚師技能、posFit、戰術變體、CS mapFit）。
  ⇒ Season vNext 的 I12／I13 在目前架構下**尚不可滿足**。

### 本輪明確不做

未建立 `squadSnapshot.js` prototype —— 沒有伺服器與定價層，它會是一個
**沒有消費端的契約**，正是 TD-56 花一整輪修掉的反模式。等真的接伺服器時一次做對。

### 下一個候選（未開始）

1. `SquadSnapshot.v1` ＋ `SquadBudget.v1`（需要先有伺服器或至少一個權威定價路徑）。
2. `check_club_assets_v1` 裡三條「SquadSnapshot」代理註解正名為 `MatchSquad.v1`（低風險待辦）。
3. Club Facilities：維持 **DEFER**。

## Team Strength Pricing Calibration Assessment v1 — COMPLETE（2026-09-07）

文件：`docs/design/Team_Strength_Pricing_Calibration_Assessment_v1.md`
工具：`tools/measure_teamstrength_pricing_v1.mjs`（deterministic，真實 LogicEngine，換邊對打）
**Assessment only —— 未調任何平衡，`src/` 零 diff。**

### 結論

```
TEAMSTRENGTH_READY_FOR_ONLINE_PRICING    = NO
FREE_POWER_GAP_EXISTS                    = YES
EFFECTIVE_POWER_GUARDRAIL_STILL_REQUIRED = YES
CALIBRATION_REQUIRED_BEFORE_SQUADSNAPSHOT = NO
CALIBRATION_REQUIRED_BEFORE_CAP_BRACKET   = YES
```

### 最能說明問題的一組數字

| | Δ定價 | 勝率變化 |
|---|---|---|
| **有定價**的最大擺動（能力 55→85） | **+15**（+21%） | **0.0pp** |
| **未定價**的英雄熟練（power ×1.25） | **0.00** | **+44.4pp** |

⇒ 定價漲 21% 買不到勝率；定價看不見的維度可以把勝率推到 94.4%。

### 三個結構性根因

1. **`calcPower` 自己就宣告過不是戰力來源** ——
   檔頭逐字「純展示用（經營端）。**不進 LogicEngine、不影響 Battle Balance**」。
   把它升格成 Online 定價權威，與它自己的契約直接衝突。
2. **定價量行為，引擎決勝於 power/tough** ——
   `configurePlayers` 檔頭：能力只改「門檻／機率／節奏／深度」，
   **power/tough 一律不受能力影響**；而 power/tough 來自**英雄熟練 loadout**，完全未定價。
3. **定價吃引擎完全不讀的輸入** —— `morale`／`condition`／`energy` 在
   `LogicEngine.js` 出現 **0 次**，但 `calcPower` 直接乘上它們。
   實測可操縱區間 **28.7%**，模擬側零反應 ⇒ **現成的沙包管道**。
   （這證明 Season vNext 的 **I13 是承重結構，不是可選保險**。）

### 其他量測

- 定價偏重**操作**（positioning／apm／reflex 各高估 ~4pp），
  引擎偏重**戰術與資訊**（mapAware 低估 **16.6pp**、decision 6.5pp、comms 4.9pp）。
- 相近定價（Δ ≤ 1）的隊伍勝率跨度約 **28pp**（最極端：Δ定價 = 0 ⇒ 27.8% vs 72.2%）
  ⇒ 若用現在的定價分級，**同級內落差會比級與級之間還大**。
- **CS 無法量測**（`EsportsFPS3D` 無法 headless；`simulateFixture` 用的就是 teamStrength
  ⇒ 循環論證）⇒ `CS_PRICING_QUALITY = UNKNOWN`。

### 建議下一輪：`Online Pricing Authority Design v1`（不是調權重）

**這不是 calibration 問題，是 pricing authority 問題。** 重調 `MOBA_WEIGHTS`
無法讓定價看見英雄熟練 —— 它根本不在 `calcPower` 的輸入裡。三條路擇一：

| | |
|---|---|
| **P1 擴大定價輸入** | 定價改吃引擎實際使用的那組輸入（power/tough 含熟練＋行為 mods＋位置＋英雄） |
| **P2 以模擬定價** | headless LogicEngine 跑 N 場推導價位（定義上與模擬同源，但 4.7s／場） |
| **P3 縮小線上輸入** | 線上只接受被定價的維度（犧牲養成表達，與 CAREER_OWNS_ROSTER 精神衝突） |

⚠ **在選定之前不要動 `COMBINE` / `MOBA_WEIGHTS` / `STAT_MAP`** ——
那會把一把「量錯東西」的尺，變成「量錯東西但看起來準」的尺。

### 可以先做 / 不能先做

- ✅ **`SquadSnapshot.v1` 可以先做**：它是資料契約（取值／正規化／凍結／雜湊），
  不依賴定價正確性，而且正好是修上面那條沙包管道的位置。
- ❌ **Cap / Bracket 不可以**：兩者的度量衡就是定價。
- ⚠ LadderRating 技術上可做但沒意義（沒有可信分級，級內評分排的是錯的池子）。

---

## 🧭 Core Loop & Mode Differentiation v1（2026-09-07，產品重新定位）

完整文件：`docs/design/ESMO_Core_Loop_Mode_Differentiation_v1.md`。
本輪 **`src/` 零變更**，只做定位，不實作 PvP / monetization。

### 核心裁定

**「一般對戰」沒有身分，不是獎勵給太少，是它同時在做兩份不相干的工作。**

現況的差異只有一個純量：成長倍率 3.0（季賽）vs 1.0（一般對戰）。
對手同樣是 AI、賽前決策相同、觀戰相同、結算相同
⇒ **一個模式若只是另一個模式的較弱版本，它就不是模式，是節流閥。**

判準（本份文件的脊椎）：**拿掉獎勵之後，玩家還會不會打這一場？**
一般對戰的答案是「不會」——拿掉獎勵它就退化成快速練習。

### 拆分式演化（`GENERAL_MATCH_LONG_TERM_DECISION = A`）

| 它現在做的事 | 新家 | 給付 |
|---|---|---|
| 沒有賽程的日子也能練兵 | **練習賽**（Career 內部，對手 AI） | 成長 1.0、錢、粉絲、吃每日容量（逐值不變） |
| 票券配對管線（ticket → 閘道 → 房間 → 場次） | **玩家挑戰**（Unranked PvP） | **0 Career 成長**，只給 meta 獎勵 |

⚠ **整塊平移會違反「Online 不寫 Career」** ⇒ 保留管線、更換給付。
⚠ 否決 B（刪除重做）：票券狀態機／閘道／房間／`MatchOrigin`／每日容量／層級橫幅
全部是 Player Challenge 需要的東西，重做只會得到逐項相同的結果加一輪新 bug。
⚠ `GENERAL_MATCH_CODE_CHANGE_REQUIRED_NOW = NO`（含改名——
`MATCH_TIER_LABELS` 是名稱與分類同源處，分類定案前不改名）。

### 四個模式的軸是「風險與資訊」，不是獎勵大小

| | 回答什麼問題 | 風險 | 產出 |
|---|---|---|---|
| 快速練習 | 我這樣配跑起來會怎樣 | 無 | 只有資訊 |
| 練習賽 | 這批人今天狀態如何 | 體力狀態 | Career 成長 1.0 |
| 玩家挑戰 | 我的隊伍比得過**別人養的**嗎 | 無永久損失，會被回挑 | Meta ＋ 情報 |
| Ranked | 我在所有人之中排第幾 | **會掉分** | 名次與榮譽 |
| Career Season | 我能不能把一支隊伍帶成冠軍 | 一季只有一次 | 成長 3.0 ＋ 冠軍 |

⇒ 上層給的是**種類不同**的東西，不是更多的同一種。
用獎勵大小區分，永遠是獎勵最大的那個吃掉其他模式——**那就是一般對戰的死因**。

### `ASYNC_PVP_RECOMMENDED = YES`（結構性，非偏好）

決定性的一條：**兩個玩家的世界時間無法同步**（甲在第 1 年第 12 天、乙在第 3 年第 70 天）。
同步 PvP 必須回答「這一場算誰的哪一天」，任何答案都會讓線上推進生涯時鐘。
非同步 ＋ 凍結快照讓這個問題不存在。
其餘：比賽期間**沒有任何玩家輸入**（`seed + roster + 戰術` 的決定性模擬）
⇒ 同步對玩法零差別；`MobaReplay.v1` 已在 ⇒ 非同步呈現不是待解問題。

### 對排程的影響 ⚠

> **定價權威是 Ranked 的前置，不是 Player Challenge 的前置。**

Unranked 挑戰不需要 Bracket 也不需要 Rating ⇒ **不依賴 `teamStrength` 定價品質**。
它只需要 `SquadSnapshot.v1`（凍結＋雜湊）與一個**非戰力軸**的對手索引
（俱樂部等級／生涯年份／活躍度／隨機）。

⇒ `Online Pricing Authority Design v1` 應在 **Ranked 之前**恢復，而不是立刻恢復。
中間插入 Player Challenge 架構，定價設計才有真實 consumer 可對照
（否則又會做出沒有 consumer 的契約）。

### 建議下一輪：`Player Challenge (Async PvP) Architecture v1`

需要處理：第五個 `MATCH_SOURCE` 層級（⚠ **不得**用
「competitive ＋ 布林旗標」代替，那是 TD-36 的形狀）、`SquadSnapshot.v1`
凍結與雜湊、對手索引軸、挑戰收件匣、回挑語意、
以及「不得在 UI 假裝對手即時反應」的誠實邊界。

### 未決（等 Owner 裁示）

1. 練習賽每日容量維持 3？（實測 3 場 × 1× 觀戰 ≈ 18 分鐘 = 整個 session）
2. 每日目標是否與出賽脫鉤？（4 抽 3、非出賽候選只有 2 個 ⇒ 每天必有出賽目標）
3. Ranked 稀少性用什麼機制（賽季配額 / 每週配額 / 綁生涯年）
4. 付費重置生涯 / 洗選手（建議預設不做）
5. 玩家挑戰的對手索引軸

---

## 🎯 Player Challenge (Async PvP) Architecture v1（2026-09-07，架構）

完整文件：`docs/design/Player_Challenge_Async_PvP_Architecture_v1.md`。
本輪 **`src/` 零變更**，只做架構。承接 28859a2 的全部結論 ＋ 本輪 Owner Decisions 1–5。

### 支點：引擎是決定性的

一場對戰是 `模擬(seed, 我方快照＋戰術, 對方快照＋預存方案)` 的純函式。
由這一句直接推出整套語意，不必為每件事各發明一條規則：

```
challengeId = hash(兩份快照雜湊 | 兩邊戰術)     ← 刻意不含嘗試次數 / 時間戳 / 亂數
seed        = challengeId
```

| 問題 | 由上式直接得到的答案 |
|---|---|
| 去重 | 同一組輸入 ⇒ 同一個 id ⇒ 天然去重（與 `matchEntry` 的 `transactionId` 同手法） |
| 重整 / 連點 / 回上一頁 | 重算出同一個 id ⇒ 命中既有紀錄 |
| 洗結果 | **不可能**。不改輸入重打，結果逐值相同 |
| 回放 | **不存**。有 id 就有 seed，重算得出（省下每場最多 2.5MB） |

### `SquadSnapshot.v1` 與 `MatchEntryRequest.v1` **方向相反，兩者都對**

| | `MatchEntryRequest.v1` | `SquadSnapshot.v1` |
|---|---|---|
| 描述 | **我**的出賽申請 | **對手**的凍結狀態 |
| 數值 | **絕對不帶**（遞迴掃描擋下） | **必須帶** |
| 為什麼 | 伺服器有我的資料，客戶端說什麼都不算 | **對手離線，沒有人可以去查** |
| 誰能產生 | 我的客戶端（伺服器重驗） | **只有擁有那條生涯的一方** |

⚠ 「只送身分不送值」的前提（有線上權威可查）在非同步下**不成立**
⇒ 快照靠雜湊 ＋ 簽發者建立可信度。
⚠ **挑戰者的客戶端永遠不得構造對手的快照**——這是本架構的信任邊界。

`SQUADSNAPSHOT_FIRST_REAL_CONSUMER = Player Challenge`（第一個「非有它不可」的消費端）。
⚠ **但本輪不建它**——現在建，到下一輪之前仍是 dead module ⇒ 與 Challenge 同輪落地。

### 快照必須含英雄熟練（271b31d 直接決定）

I12「雜湊涵蓋所有影響模擬的欄位」有了具體清單，其中最關鍵的一項是
**英雄熟練 loadout（power/tough 乘數）**——271b31d 實測它是勝負主要決定者
（×1.25 ⇒ 勝率 94.4%）。漏掉它，重播會對不上。
`condition`/`morale`/`energy` 一律寫**基準值**（I13），堵住那條 28.7% 的沙包管道。

### ⚠ 有一條可以自我證明的不變式

因為引擎決定性：**用儲存的輸入重跑，重播不出當初的結果 ⇒ 快照少了欄位。**
⇒ I12 不必靠人工清點欄位。一支 `check_challenge_replay` 會在漏欄位的當下就變紅。
**這支驗證器要在快照落地後立刻做**，否則等發現漏欄位時已有一批對不上的歷史紀錄。

### 對手探索：看板，不是自動配對

`CHALLENGE_BOARD_RECOMMENDED = YES`。理由不只是 Owner 指定——
自動配對必須由系統宣告「這兩隊實力相近」，而 271b31d 已證明系統**沒有能力做這個宣告**。
看板把宣告換成描述，選擇權交回玩家 ⇒ 系統不必說出它證明不了的話。

五個候選位全部由**觀測值**定義：可以先試手／勢均力敵／硬仗（三者用
**這份快照的被攻破率＋樣本數**）／特殊陣容（用組成差異，**不宣告強弱**）／近期突出。

⚠ 每個標籤都是「有樣本數的觀測事實」：寫「12 戰 3 守」，不寫「較弱」。
⚠ 樣本不足就寫「尚無挑戰紀錄」，**不推估、不補值**。
⚠ 不得把 `calcPower` 換名當戰力／評分／星等（Owner Decision 5）。
⚠ 未用 Career Year 當公平軸，未宣稱 Club Level 等於戰力（Owner Decision 5）。

`CURRENT_PRICING_REQUIRED = NO`（Unranked 不需 Cap / Bracket / Rating）。
`FAIR_MATCH_GUARANTEED = **NO**`——沒有可信定價就不可能保證，本設計不假裝。
它做的是避免極差首局：玩家自己選、冷啟偏向已被攻破的快照（樣本不足者不入首局看板）、
依最近結果調整**看板組成**（不是動態難度、不碰模擬參數）、零永久損失。

### 真人感的主力資料來源已經在了

`ClubMastery.v1` ＋ `Doctrine.v1`：三條流派（強攻／控圖／應變）**生涯累積、永不過期**，
而且每條 `claim` 都寫得出取捨（強攻「容錯低、被拖久會失勢」…）
⇒ 揭露流派本身就是可針對的資訊，且不涉及任何強弱宣告。
再加上 `Honor.v1` 履歷、快照的先發不平均（例：先發插一個 18 歲）、
「三天內換過先發」＝ 舊情報失效。

### General Match 沿用約八成，一段誠實收掉

沿用：`MatchSquad` / `MatchEntryRequest` / 票券（狀態流變短，**不經 `queued`**）/
指派單（對手欄改帶快照雜湊）/ `MatchSession`（本來就綁**雙方**隊伍版本＋seed＋
一次性 token，幾乎為 async 而寫）/ 回放播放器。新增 `origin.kind = challenge`。

⚠ **`MatchRoom.v1` 的 ready check 不能原樣沿用**：防守方不在線上，沒有人可以確認。
房間走 `waiting → confirmed`，標 `opponentConfirmedBy: "snapshot"`
（發布快照就是他的事前同意）。
⚠ **不得為了臨場感假裝跑一段倒數**——那是 V0D `repractice` 事故的同一類錯誤。
畫面要寫「對手已預先提交防守陣容（9 月 3 日）」，不是「等待對手確認…」。

### 獎懲邊界

需要**第五個** `MATCH_SOURCE`：`challenge`，成長倍率 **0.0**。
⚠ 不得用「`competitive` ＋ 布林旗標」代替（TD-36 的形狀）。

`CAREER_WRITEBACK = NONE`：0 成長 / 0 體力 / 0 世界時間 / 0 賽季名次 /
0 LadderRating / **不吃練習賽每日容量**（容量是為節流生涯成長，Challenge 沒有可節流的）
/ 輸掉不掉任何東西。

**兩層防護**：① Challenge 結算**根本不呼叫** `applyMatchProgress`；
② 就算接錯線，`challenge` 倍率 0.0、獎勵公式早退。
⚠ ① 是設計、② 是防呆，**驗證器要同時釘住兩層**，否則 ① 被繞過時沒人會發現。

### Owner Decisions 的落點

1. 練習賽容量 3 是 **ceiling**，UI 不得呈現成「今日 0/3」；Challenge 不吃這個容量。
2. Daily Objectives 每天最多 **1 個**強制出賽，且必須存在
   「巡場 → 經營決策 → 推進世界日」這條完全不比賽也能完成的完整路徑。
   ⚠ Challenge **不得**進入每日出賽類目標，成為新的出賽壓力。
3. Ranked：Rated quota 掛 **ServerTime**（⚠ 不得接 `worldClock`，那會讓線上推生涯時鐘），
   產品基準 3 場／伺服器日，用完仍可玩 Challenge / Practice / Career，**永不可付費增加**。
   本輪只留介面位置。
4. 不賣 Career reset / 額外成長場次 / 額外 Rated quota；額外 Save Slot 未來可評估。
5. 已遵守：未用 Career Year 當公平軸、未宣稱 Club Level 等於戰力、未重包 `calcPower`。

### 落地順序（下一輪）

① `SquadSnapshot.v1` ＋ 發布節流 ＋ I13 正規化 → ② `check_challenge_replay`（**緊接著做**）
→ ③ `MATCH_SOURCE.challenge` ＋ 兩層防護驗證器 → ④ challenge 路徑（沿用為主，
ready check 收掉）→ ⑤ Challenge Board ＋ 觀測值標籤 ＋ 冷啟 → ⑥ 賽後對照。

⚠ **v1 建議先只做 MOBA Challenge**：CS 沒有 headless 解算器（271b31d），
「決定性重算 = 驗證快照完整」在 CS 上目前不成立，須與 CS owner 協調。

### 建議下一輪：`Player Challenge v1 實作（MOBA）`

按上面 ①–⑥ 的順序。Online Pricing Authority 維持暫停，在 **Ranked 之前**恢復。

---

### 🔧 Reconciliation（2026-09-07，Owner Review d461170 之後）

主方向接受，兩處契約修正。**未重做整份設計，未改 `src/`。**
變更清單見 `Player_Challenge_Async_PvP_Architecture_v1.md` §10。

#### R1 `matchSeed` 不再由內容雜湊推導

初版 `seed = challengeId = hash(兩份快照 ＋ 兩邊戰術)` **作廢**。
它把「可重播」誤當成「同一組陣容永遠只有一種結果」，
而後者會讓 Player Challenge 變成**可窮舉的決定性謎題**——
一組 matchup 被解過一次就永遠解完。

**`matchSeed` 是單一 challenge instance 的不可變屬性**：
權威層在建立 challenge 時一次性取得，立即凍結，此後永不重算。

```
IDEMPOTENT_SAME_CHALLENGE     = YES   reload / 連點 / resume / replay / 伺服器重驗
REPLAY_DETERMINISTIC          = YES   一律讀同一個凍結的 matchSeed
SAME_LINEUP_ALWAYS_SAME_RESULT = NO   新 challenge 允許拿到新 matchSeed
```

⚠ `challengeId` 與 `matchSeed` **不強制等同**，兩者都由權威層簽發並一起凍結。
⚠ 本輪**不決定** RNG / crypto 實作，只定契約形狀。

**兩條由 R1 衍生的實作紅線**：

- **去重的鍵是 `challengeId`，不是輸入內容的雜湊。**
  內容雜湊在本版會把兩場合法的不同 challenge 誤判成同一場。
- **防重骰不再由 seed 結構承擔**，整個移到獎勵閘門（§4.4、§7.3）。
  初版「重骰結構上不可能」在本版**不成立**——開新 challenge 就是新 seed。

**佐證**：`MatchSession.v1` 本來就把 seed 當成**場次的屬性**（由簽發者給、
綁一次性 launchToken），不是由內容推導。R1 等於回到這份契約原本的形狀。

#### R2 SquadSnapshot 的值一律由權威層產生

```
SNAPSHOT_PUBLISH_REQUEST_OWNER = PLAYER
SNAPSHOT_VALUE_AUTHORITY       = SERVER / AUTHORITATIVE_LAYER
CLIENT_CAN_SUBMIT_FINAL_STATS  = NO
```

責任鏈：玩家請求發布 → 權威層讀**正式 Career state** → 依 playerId / roster /
tactic **自己查值** → 套 Online policy 與正規化（I13）→ 建立 → hash → sign → store。

客戶端不得提交：final player stats、mastery final values、normalized values、
combat modifiers、Online effective power。
⚠ 客戶端能說的只有「**用我這五個人、這套戰術**」，不能說「**他們的數值是這些**」。

⚠ 文案修正：初版把差別寫成「非同步時沒有線上權威可查，所以快照要帶值」。
**那個說法不對。** 兩份契約的差別**不是誰能決定數值**（永遠是權威層），
只是**權威層什麼時候查值**：申請單「比賽當下查」，快照「發布時先查好、凍結、簽章」。
⇒ **不因為 async 就放寬 client trust boundary。**

#### R3 新增風險條款：重複挑戰不得無限 farm

見 `08_目前待辦與風險.md`。獎勵接上之前必須先有三條條款，本輪不設數值。

#### 未重開（Owner 指定保留）

Async PvP、Challenge Board、0 Career growth / stamina / world time、
0 LadderRating、SquadSnapshot 是第一個 real consumer、General Match reuse plan、
no fake ready-check、MOBA first / CS later、Pricing Authority 在 Ranked 前再恢復。

#### 落地順序小幅調整

① 快照 ＋ 發布責任鏈 → ② challenge instance（`challengeId` ＋ 凍結 `matchSeed`）
→ ③ `check_challenge_replay`（讀**那一場自己的** seed）→ ④ `MATCH_SOURCE.challenge`
＋ 兩層防護 → ⑤ challenge 路徑 → ⑥ Board → ⑦ 賽後對照。
⚠ 獎勵不在這七步裡，要先有 §7.3 的三條條款。

**下一輪**：`Player Challenge v1 Implementation — MOBA Slice 1`。

---

## 🧱 Player Challenge v1 — MOBA Slice 1 已落地（2026-09-07，實作）

驗證器 `tools/check_player_challenge_slice1.mjs` **107/107 PASS**（含真跑 MOBA E2E）；
`check_moba_runtime29` **44/44**（umbrella，含 regress／regress2／build）。
本地 commit，未 push、未 deploy。

### 落地了什麼

| 契約 | 檔案 | 一句話 |
|---|---|---|
| `SimulationVersion.v1` | `contracts/simulationVersion.js` | `moba-sim.v1`；跨版本一律拒絕重播，**不做 migration framework** |
| `SquadSnapshot.v1` | `contracts/squadSnapshot.js` | 權威層簽發的凍結裁決資料；雜湊用排除法涵蓋全部欄位 |
| `ChallengeInstance.v1` | `contracts/challengeInstance.js` | `challengeId`（身分）／**凍結的 `matchSeed`**（怎麼跑）／結算冪等 |
| 權威層 | `challenge/snapshotAuthority.js` | 擋數值 → 節流 → 自行查值 → 正規化 → 簽發 |
| 組裝點 | `challenge/challengeRunner.js` | **唯一**的引擎組裝點；第一次跑與重播共用同一支 |
| 來源 | `MATCH_SOURCE.challenge` | 獨立一格 ＋ 兩層生涯防護 |

### 三個最重要的實作決定

1. **快照欄位以「實際的 LogicEngine 消費端」為準，不照定價欄位猜。**
   清單來自 `useLocalServer.start()`，其中**英雄熟練 loadout 不在 `calcPower` 的輸入裡**
   —— 而 271b31d 實測它才是勝負主要決定者（×1.25 ⇒ 94.4%）。
   ⇒ 照定價欄位列表**一定會漏掉它**，漏掉就是重播對不上。
2. **快照自己宣告涵蓋範圍**（`capturedInputs`），runner 只用被宣告過的輸入。
   Slice 1 未涵蓋英雄選角／原型／召喚師技能 ⇒ **刻意不呼叫**那三支 `configure`。
   驗證器實測拿掉 `heroLoadout` 宣告之後結果真的改變（1490s → 1283s），
   證明它是真輸入不是裝飾欄位。
3. **正規化用白名單，不是把狀態寫成基準值。** 狀態三欄若進快照會進雜湊
   ⇒「狀態變了 ⇒ 看起來像換了一支隊伍」。基準值改宣告在隊伍層級一份。

### 誠實邊界

- **沒有任何 UI**（`src/**/*.jsx` 零 import）。Slice 1 的 consumer 是 verifier 的 E2E。
- **沒有真伺服器**：`SNAPSHOT_AUTHORITY.trusted === false`、`kind: "mock-authority"`。
  雜湊是變更偵測不是簽章 ⇒ **不得宣稱已有防作弊能力**。
- 未做：Challenge Board、五候選探索、Club Points、Ranked、Cap／Bracket、
  LadderRating、Pricing Authority、monetization、CS Challenge。
- 未動：`src/battle/`、`LogicEngine.js`、`teamStrength.js`、`src/screens/fps/`、
  matchmaking／matchRoom／matchSession、General Match。

### 三支既有驗證器同步了期望值（不是放寬）

`check_time_block_v3` P4/P5、`check_competition_q1` 3/3b、
`check_online_power_contract_v1` §1。最後一條原本**刻意斷言 `squadSnapshot.js` 不存在**，
註解寫明「有人加進來卻沒更新文件時會紅，逼出一次同步」——
它在 Slice 1 落地當下確實變紅，這次更新就是它要逼出來的那次同步。

### 建議下一輪：`Player Challenge v1 — MOBA Slice 2`

1. **英雄選角 / 戰鬥原型 / 召喚師技能進快照**（同時 bump `capturedInputs` 與
   `MOBA_SIMULATION_VERSION`，三件事缺一，歷史挑戰的重播會靜默失真）。
2. **挑戰紀錄的儲存與冪等**（目前 `ChallengeInstance` 是純契約，沒有落盤）。
3. **最小 UI**：發布防守陣容 ＋ 對單一 fixture 對手發起挑戰 ＋ 看結果。
4. ⚠ **獎勵仍然不接**。要接 Club Points 之前必須先有架構文件 §7.3 的三條
   重複挑戰條款，否則接上的那天就會被 farm。

---

## 🎮 Player Challenge v1 — MOBA Slice 2 已落地（2026-09-07，實作）

**玩家第一次可以從 UI 走完一整條線上流程**：
首頁 →「玩家挑戰」→ 發布防守陣容 → 對練習對手發起挑戰 → 真的跑 MOBA 模擬 →
看結果 → 重播驗證 → **重整之後那一場還在，重播得出同一個結果**。
桌機 1366 與手機 390 都實測走完（browser smoke 66/66）。

### 落地了什麼

| | |
|---|---|
| 落盤 | `challenge` 切片掛在既有的 `profileStore`（`save()` 本來就序列化整份 state）⇒ **沒有第二套 storage**；容量上限 20 場並連帶清無人引用的快照 |
| UI | `screens/challenge/PlayerChallengeScreen.jsx`；桌機 Utility 與手機「更多」**兩處**都有入口 |
| 對手 | 三個**決定性** fixture，走的是玩家發布用的**同一支權威函式**（不是手寫快照物件，避免第二條繞過規則的路徑） |
| 版本閘門 | `check_simulation_version_gate.mjs`：對五支「決定模擬語意」的檔案取指紋，改了就紅 |

### simulationVersion Gate ⚠

Owner 要求「禁止 simulationVersion 只存欄位、引擎改版卻永遠不更新」。
做法是內容指紋 ＋ 一個必須回答的問題：

> 這次改動會讓同一份輸入跑出不同的結果嗎？
> 　會 ⇒ bump 版本並更新指紋　／　不會 ⇒ 只更新指紋

⚠ 指紋**刻意不做正規化**——分得出「只改註解」就代表有程式在替我們判斷
「這不影響語意」，而那正是閘門存在的原因。
⚠ 反向測試過：加一行註解 ⇒ 16/17 FAIL，移除 ⇒ 17/17 PASS。

### 🔴 browser smoke 抓到一個真 bug

模擬跑完、資料也對，但**結果卡永遠不更新**，要重整才看得到。
根因是訂閱簽章只看挑戰筆數，而結算不會改變筆數。
**當時 Node verifier 是全綠的。**
⇒ 「玩家會看到結果」的功能，資料驗證器綠不代表做完了。已加迴歸斷言。

### 🟡 fixture 難度未校準（已量測，本輪不調）

新存檔英雄熟練全 Lv.1、fixture 是 4～12 ⇒ 挑戰方 **0/18 勝**，
`drill_balanced` 有 1/6 打到 30 分鐘上限。熟練調到 3–6 就變 5/18 勝、18/18 打得完。
⇒ 這是 271b31d 結論的具體展現（熟練是勝負主要決定者），不是 bug。
Slice 3 要改善首場體驗，該調的是 **fixture 的熟練值**，不是引擎。

### Ban/Pick 沿用評估（Owner 指定評估項）

**可行，但建議 Slice 3 再做。** 三個引擎轉換點都吃「席位 →
`{heroId, hero, spells}`」，英雄查表本來就是注入式 ⇒ 不需要第二套 Ban-Pick model。
但加它必須**同時**做三件事（進快照、進 `capturedInputs`、bump 模擬版本），
而本輪同時是第一次接 UI 與落盤——兩者一起改，出現「重播對不上」時
就分不出是落盤問題還是新輸入問題。

### ⚠ 本輪 runtime29 不具正式效力

`check_moba_runtime29` 於 20:51 啟動，而結果卡 bug 與迴歸斷言都是**之後**才做的
⇒ **NOT_AUTHORITATIVE_FOR_FINAL_HEAD**。
`FINAL_RUNTIME29_REQUIRED = YES`：下一輪針對**固定 commit SHA**
在乾淨環境重跑一次當正式 closure gate。

### 建議下一輪：`Player Challenge v1 — MOBA Slice 3`

0. **先補跑 clean runtime29**（對固定 SHA）當 Slice 2 的正式 closure gate。
1. 英雄選角 / 戰鬥原型 / 召喚師技能進快照（三件事同時做）。
2. fixture 熟練值調到讓首場體驗合理。
3. ⚠ **獎勵仍不接**：要接 Club Points 前必須先有架構文件 §7.3 的三條
   重複挑戰條款，否則接上的那天就會被 farm。

---

## 🎯 Player Challenge v1 — MOBA Slice 3 已落地（2026-09-08）

**玩家現在可以自己選對手。** 看板列 5 個候選 → 讀懂對手 → 選戰術 → 挑戰 →
看「賽前宣告 vs 實際發生」→ 再試一次。桌機 1366 與手機 390 都實測走完（85/85）。

### 看板的設計原則：只說證明得出來的話

`challengeBoard.js` / `fixtureOpponents.js` / 畫面**都不 import**
`teamStrength` / `calcPower`，不產生任何 strength / rating / tier 欄位。
不用 Career Year 當公平軸、不宣稱 Club Level 等於戰力。

候選位由**觀測紀錄**決定（`你挑戰過 12 次，攻破 3 次、被守下 9 次`）；
樣本 < 3 一律「尚無足夠挑戰紀錄」，**不推估**。
⚠ 紀錄是**這個存檔自己的**（沒有伺服器），畫面明說「不是全服資料」。
⚠ 只計正式挑戰，`retry` 不計入——否則攻破率可以被刷，而看板正是靠它分類。

### 首局體驗：加一個對手，不是把所有對手調弱

`drill_mirror` 的熟練**取自玩家當下的熟練**，卡片直接寫出這個事實。

| 對手 | 平均熟練 | 新玩家勝率 |
|---|---|---|
| `drill_mirror` | = 玩家 | **9/16（56%）** |
| `drill_balanced` | 4.8 | 0/5 |
| `drill_topheavy` | 4.8 | 1/5 |
| `drill_veteran` | 12.8 | 0/5 |
| `drill_rotation` | 6.8 | 2/5 |

⇒ Slice 2 的 **0/18 結構性必敗解除**，梯度仍在，**沒有保證勝率**。

⚠ 兩個實測發現值得記：**熟練 +1/+2 的位移就足以翻盤**（第一版 mirror 熟練 1.8
vs 玩家 1.0，新玩家仍只有 1/8）；**引擎對挑戰方有側偏**（完全相同的兩隊，
挑戰方只贏 33%）。設計「勢均力敵」時兩者都要算進去。

### 賽前決策真的有意義了

出賽用的是**當下**的隊伍（`intent: entry`，建立 challenge 當下凍結，不節流）；
防守快照仍是已發布的那份（每日一份）。⇒ 換先發、練熟練，下一場就生效。
賽前另可選這一場的戰術。

### 賽後：宣告 vs 實際

左邊是戰術自己宣告的 `evidence.goal`，右邊是引擎 `tacticExec` 的真實計數，雙方各一張表。
⚠ 引擎沒統計到的顯示「—」不填 0；**不做**勝因分析與教練建議。

### 驗證

```
check_player_challenge_slice3          100/100 PASS
browser_check_player_challenge_slice3   85/85  PASS（桌機＋手機，一次過）
check_player_challenge_slice2           70/70  PASS
check_player_challenge_slice1          107/107 PASS
check_simulation_version_gate           26/26  PASS
regress 15/15 ｜ regress2 8/8 ｜ npm run build ✓
```

⚠ **未跑 umbrella**：引擎語意檔案本輪一個都沒動（只動 `challengeRunner.js`，
無 Challenge 以外的消費端），regress / regress2 已單獨全綠 ⇒ 判定非必要。

### 建議下一輪：`Player Challenge v1 — MOBA Slice 4`

1. **Ban/Pick 進快照**（同時做三件事：進快照、進 `capturedInputs`、
   bump `MOBA_SIMULATION_VERSION`；缺一則歷史挑戰重播靜默失真）。
   ⚠ 這會動到引擎輸入 ⇒ umbrella 變成必要，且要對固定 SHA 跑。
2. **對手快照的真人化前置**：目前是 fixture；接真人之前要先定
   snapshot 發布與索引的伺服器側形狀。
3. ⚠ **獎勵仍不接**：接 Club Points 前必須先有架構文件 §7.3 的三條
   重複挑戰條款（每份快照對每位挑戰者最多結算一次、正式再戰要有冷卻、
   `retry` 恆不給獎勵）。目前 `retry` 已恆不給獎勵，另兩條尚未實作。

---

## Backend Phase B1A — Cloud Save Persistence Audit（2026-09-10．已完成）

**盤點，不是實作。**沒有安裝 Supabase、沒有改任何產品程式（`src/` 零變更）。

完整結果在 **`docs/architecture/Cloud_Save_Boundary_Audit_B1A.md`**。下面只留路標。

### 一句話結論

真正的存檔路徑**只有一條**（`profileStore.save()` → `esmo.profile.v1`），
但旁邊還有**兩個各自獨立寫入的 store**（`esmo.heroProgress.v2`、`esmo.season.v1`），
三者之間**沒有交易、沒有版本、沒有協調的重置**。
⇒ Cloud Save 的第一號問題是**這個**，不是 Supabase 選型。

### 三個實測數字（決定了 B1B 的形狀）

| | |
|---|---|
| 新局存檔 | **7,049 B** |
| 挑戰紀錄灌到上限後 | **119,963 B**，其中 `challenge` 佔 **113,050 B（94%）** |
| 英雄熟練 | **1,160 B**（有界，但**必須**上雲——它直接決定戰力與快照） |

⇒ 生涯本體其實只有 7 KB，是**重播證據**把它撐到 17 倍。

### B1B 建議（沿用 Slice 8 剛驗證過的 provider 邊界，不大重構）

1. `SaveBundle.v1` 純函式信封（A/B/C 分類的唯一事實來源）
2. `SaveProvider` 邊界 ＋ `LocalSaveProvider`（行為與今天完全一樣）
3. `saveGateway` 單一入口 —— `profileStore.save()` 的**名字與 84 個呼叫點都不動**
4. `challenge` 拆 `core`（上雲）／`evidence`（延後）⇒ 上雲量回到 7 KB 等級
5. 衝突**只偵測不自動合併**

### 動手前必須先做的三件量測 / 小修

1. 量 `esmo.season.v1` 在 50 場上限時的真實大小（B1A **未實測**，不猜）
2. 修 `assignTraining` 的存檔順序（`set({retention})` 落在 `save()` 之後）
3. 給 `heroProgress` / `season` 補 `schemaVersion`

### 明確不做

不安裝 Supabase、不選型、不寫 SQL、不做 login、不做多裝置即時同步、
不動 combat / Draft / `simulationVersion`、不碰 Ranked。

---

## Backend Phase B1B — Cloud-ready Save Foundation（2026-09-11．已完成）

**沒有安裝 Supabase、沒有 Auth、沒有遠端呼叫。**細節在
`docs/handoff/05_Sprint紀錄.md`，這裡只留路標。

### 落地了什麼

```
src/platform/persistence/
  saveBundle.js        SaveBundle.v1（純函式；A/B/C 分類的唯一事實來源）
  saveProvider.js      load / save / describe ＋ idle/saving/synced/error
  localSaveProvider.js 目前唯一實作（磁碟格式與之前一模一樣）
  saveGateway.js       唯一出入口（profileStore.save() 的 84 個呼叫端不動）
```

接雲＝啟動時 `setSaveProvider(cloudProvider)` 一行，store 與畫面不用改。

### 實測（不估算）

```
OLD_PROFILE_SIZE     = 119,919 B
FULL_LOCAL_DATA_SIZE = 120,271 B（season 空）／974,921 B（season 滿載）
CLOUD_BUNDLE_SIZE    =  19,830 B
```

### 建議下一輪：`B1C — Save Hardening`（**仍不接 Supabase**）

1. `beforeunload` 保底存檔（B1A R2 只修掉 `assignTraining` 那一格）
2. 逐行查證 `requeueMatch` / `signSponsor` 的存檔時機
3. 降低 `BattleResult.timeline` 的保存量 —— 本機資料已達配額 1/5，
   而 timeline 只給展示用
4. 配額接近時的提醒（目前爆掉才會看到「進度沒有存起來」）

⚠ **`revision` / device conflict 仍然明令不做**，要做的話先定
「只偵測不自動合併」（B1A §6.5），不要做自動合併。

---

## Backend Phase B1C — Save Hardening（2026-09-11．已完成）

沒有接 Supabase / Auth / revision。細節在 `docs/handoff/05_Sprint紀錄.md`。

### 落地了什麼

1. **隔離區** —— 讀不懂的存檔搬進 `<key>.corrupt`，不再被下一次 `save()` 靜默覆寫
2. **`exitFlush.js`** —— `visibilitychange(hidden)` ＋ `pagehide` 保底存檔
3. **dirty 控制** —— 掛在唯一的 `set` 轉接點，乾淨時一個 byte 都不寫
4. **半套寫入回滾** —— profile 寫成功但熟練失敗會把 profile 放回去
5. **三個漏存修掉** —— `signSponsor`、**`recordCsMatch`**、`requeueMatch` 失敗路徑

### 建議下一輪（**仍不接 Supabase**）

1. **載入失敗的 UI** —— 目前隔離區運作了但玩家不知道；
   `SaveStatusNotice` 只處理存檔失敗，不處理載入失敗
2. **降低 `BattleResult.timeline` 的保存量** —— 本機資料已達配額 1/5，
   而 timeline 只給展示用（B1C 明令不做自動 prune）
3. 配額接近時的提醒

⚠ `revision` / device conflict 仍然明令不做。

---

## Backend Phase B1D — Supabase Foundation + Auth + Cloud Save（2026-09-11．程式完成）

⚠ **`IMPLEMENTATION_COMPLETE` ＋ `REMOTE_E2E_NOT_RUN`** ——
這台機器沒有 Supabase 憑證。細節在 `docs/handoff/05_Sprint紀錄.md`。

接雲就是 B1B 承諾的那一行：`setSaveProvider(cloudBackedSaveProvider)`。
`saveGateway` / `SaveProvider` / `SaveBundle.v1` 一個字都沒改。

### 建議下一輪：`B1E — Cloud Conflict & Remote E2E`

1. **先做遠端 E2E**（見 `08_目前待辦與風險.md` 的五步驟），把
   `REMOTE_E2E_NOT_RUN` 換掉 —— 尤其是**實測 RLS 擋得住別人**
2. `revision` 樂觀鎖（欄位已預留）取代目前的「比 `updated_at`」
   —— 時鐘偏移會讓現在這條規則判反
3. 離開頁面時的雲端 flush（`sendBeacon` 之類）
4. 匿名帳號升級成 Google 帳號的路徑

⚠ Ranked / Server Authority / 真玩家 Challenge backend 仍然不在這條線上。

---

## MOBA Item System v1 — Final Closure（2026-09-18）

Item v1 已完成 M0～M4d 的 final closure，沿用 `moba-sim.v6`、income `1.9` candidate，沒有進入 v1.1，也沒有 production deploy。

```text
ITEM_V1_CLOSED = YES
FORMAL_PVE_ENABLE_READY = YES
COMPETITIVE_ENABLE_READY = NO
```

Final Gate：M1 `69/69`、M2 `53/53`、M3 `66/66`、simulation version `51/51`、`regress` 15/15、`regress2` 8/8、Tower／Siege relevant audit、Counter behavior、正式 Item Replay closure `24/24`、Vite build `2908 modules` 全部通過。M4 paired 200-seed evidence 的 OFF Blue baseline 為 `24.5%`，income 1.9 的 T3 timing 與 economy／inventory／determinism evidence 保留於 closure 文件。

唯一競技阻擋是獨立 P0 `MOBA Simulator Fairness`：Side Bias 在 Item v1 前即存在；未採用 findPath fix 後 `24.5% → 28.5%` 的 paired 結果 McNemar `p≈0.43` 不顯著，`rK/bK=1.71` 且 P90／max 變差。findPath mirror invariant defect 另列 navigation debt；不再把 Side Bias 追蹤混入 Item v1 roadmap。詳見 `docs/design/MOBA_裝備系統_v1_Final_Closure.md`。

## MOBA Item System v1 — Production Release（2026-09-18）

Item v1 已完成安全整合與發布準備：Formal PvE 啟用，Competitive 維持 disabled。
Release gate、build 與 local browser closure 已通過；GitHub Pages workflow
`35312451020`（對應程式 release commit `c05bfad`）成功，正式站
`https://rayhuang0323.github.io/ESMO-/` 的 Item v1 production smoke `7/7 PASS`。
Smoke 同時確認無 `itemsDev` query、Formal PvE `items-on`、10 個席位與
console/page errors `0`。

```text
ITEM_V1_RELEASED = YES
FORMAL_PVE_ENABLED = YES
COMPETITIVE_ENABLED = NO
```

### 下一階段（只建立，不開始實作）：P0 MOBA Simulator Fairness Sprint

```text
FAIRNESS_SPRINT_READY = YES
```

## MOBA Simulator Fairness Release Candidate (2026-09-19)

P0-A through P0-D are closed and ready for safe main integration. This release keeps Formal PvE ready, keeps Competitive disabled, and does not start Competitive Enablement or another fairness sprint.

The release candidate uses `moba-sim.v7` for the P0-A/P0-B/P0-C/P0-D semantic changes while retaining `moba-sim.v6` as a historical known version. All scoped MOBA, Item v1, deterministic, build, and local browser gates passed; push, Pages deployment, and production smoke remain pending.

```text
MOBA_FAIRNESS = RELEASE_CANDIDATE
P0_A_TO_D = CLOSED
COMPETITIVE_ENABLE_READY = YES
COMPETITIVE_ENABLED = NO
NEXT_SPRINT = NOT_STARTED
```

## MOBA Simulator Fairness Production Release (2026-09-19)

P0-A through P0-D are released on `main` at code release SHA `032b3d672a9e0af6073168068ea8a033c3b89cc4`. Pages workflow `35449079864` completed successfully. The production URL is `https://rayhuang0323.github.io/ESMO-/`.

Production broad smoke passed `44/44`; the production Item v1 DOM smoke passed `15/15`, including no `itemsDev` query, five strategy cards, Loading lock, `.items-on` with 10 item seats, result, page errors `0`, and console errors `0`.

```text
MOBA_FAIRNESS = RELEASED
P0_A_TO_D = CLOSED
FORMAL_PVE_ENABLED = YES
COMPETITIVE_ENABLE_READY = YES
COMPETITIVE_ENABLED = NO
PRODUCTION_SMOKE = PASS
NEXT_SPRINT = NOT_STARTED
```

範圍只記錄既有 engine debt：side imbalance、`rK/bK`、P90／max tail、
`findPath` mirror invariant。這不是 Item v1.1，也不在本輪修改任何 balance、navigation
或 simulator version。
## Latest Hero Skills slice — 2026-09-20

- Progress is **13/400 authoritative QWER skills**, **9 heroes**, **20 visual motifs**.
- Completed this slice: Thornwall Q `dash-control-strike`, Thornwall E `root-dot`, Gambler W `blink-shield`.
- Continue in small, evidence-backed batches from complete source descriptions; do not infer truncated hero prose.
- Keep `heroSkillsV1` OFF until all 100 heroes, balance, replay, protected regression, version, and mobile-performance gates are complete.
## Latest Hero Skills roadmap checkpoint (2026-09-20)

- Progress is **27/400 authoritative QWER**, **15 heroes**, **34 visual motifs**; next work continues by shared mechanic families, not 100 bespoke engines.
- Current completed slice: `dash-knockup-strike`, `dash-blast`, `blink-strike` plus Ravager, Sting, Greymantle, Embercoil, Auralith, and Razorwing authored slots.
- Validation is green for the scoped skill and protected MOBA gates; formal enablement is still blocked by the existing pacing29b1 baseline 24/25 and simulation-version 50/51, plus missing full skill-ON balance evidence.
- Keep Competitive disabled, do not change Item v1/Fairness contracts, and do not bump the simulation version until the complete 100-hero closure is audited.
## 2026-09-20 Hero Skills third implementation slice (current)

- Scope: shared runtime expansion plus six more representative heroes; no Item/Fairness redesign and no formal enablement.
- Progress: **43/400 QWER**, **21 heroes**, **50 visual motifs**. New primitives: `cone-strike`, `area-root`, `control-target`, `targeted-ally-shield`, `team-shield`.
- Authored slots: Phantom Q/E; Mirrorshot Q/E; Mantra Q/W/E/R; Luminary Q/E/R; Stoneguard Q/R; Hexweave Q/W/R.
- Verification: gameplay 43/43; Phase 1 10/10; Round 2 pure 60/60; Workshop browser 197/197; formal cast browser 6/6; runtime29/regress/regress2 3/3; presentation/controls/P0-A to P0-D 6/6; build PASS.
- `heroSkillsV1=false`; no commit/push/deploy. Next development step is to continue from the remaining canonical descriptions, one contract slice at a time, with the five-skill visual/performance workflow. Do not claim the 100-hero set is complete.

## 2026-09-20 Hero Skills fourth implementation slice (latest)

- Progress: **62/400 QWER**, **27 heroes**, **69 visual motifs**.
- New shared mechanics: `area-taunt` and delayed `area-control`, validated before engine entry. New authored set: Suishan, Tixue, Rongyan, Kuangfeng, Yueying, Dianguang.
- Verification: gameplay 45/45; Phase 1 10/10; Round 2 pure 79/79; Workshop browser 257/257; formal cast browser 6/6; runtime29/regress/regress2 3/3; presentation/controls/P0-A to P0-D 6/6; build PASS.
- Still opt-in only (`heroSkillsV1=false`), no commit/push/deploy. Continue in small contract slices; remaining 38 heroes and 338 QWER slots are not authored yet.

## 2026-09-20 Hero Skills fifth implementation slice (latest)

- Progress: **84/400 authored QWER slots**, **32 heroes**, **89 authored visual motifs**. Continue the 100-hero rollout by explicit mechanic families; do not infer missing stateful or terrain semantics from legacy prose.
- New shared contracts: `multi-strike` and `silence-target`; existing `area-taunt` / delayed `area-control` remain reusable. New authored set: Duskblade, Voidrift, Anye, Jiansheng, Xingchen, and Leiting.
- Verification: gameplay 47/47; Phase 1 10/10; Round2 pure 99/99; Workshop browser 321/321; formal cast browser 6/6; runtime/regress/regress2 3/3; presentation/controls/P0-A/B/C/D 6/6; build PASS.
- Pacing29b1 remains the official baseline 24/25, simulation fingerprint remains 50/51, and full skill-ON balance / real-device performance remain open. Keep `heroSkillsV1` OFF, preserve Item/Fairness/Replay contracts, and do not bump the simulation version.

## 2026-09-20 Hero Skills sixth implementation slice (latest)

- Progress: **100/400 authored QWER slots**, **37 gameplay-authored heroes**, **105 visual motifs across 38 Golden visual heroes**. Remaining work is **300 slots / 63 gameplay heroes**; continue from canonical descriptions in small shared-contract batches.
- New shared mechanics: `self-shield`, retreat-aware `blink-shield`, and bounded `multi-strike.finalMultiplier`. New authored set: Maestro, Fengbao, Shikong, Liuxing, Longji, and Binghe.
- Verification: gameplay 50/50; Phase 1 10/10; Round2 pure 115/115; Workshop browser 373/373; formal cast browser 6/6; runtime/regress/regress2 3/3; presentation/controls/P0-A to P0-D 6/6; build PASS; diff check PASS.
- `heroSkillsV1=false`; no commit/push/deploy. The 360s browser harness budget is evidence-execution scaling only; assertion and draw-call gates were unchanged. Pacing29b1 remains baseline 24/25 and simulation fingerprint 50/51. Do not bump the simulation version or enable the formal flag before all 100 heroes, balance, replay, and real-device performance closure.

## 2026-09-20 Hero Skills seventh implementation slice (latest)

- Progress: **116/400 authored QWER slots**, **45 gameplay-authored heroes**, **121 motifs across 46 Golden visual heroes**. Remaining work is **284 slots / 55 gameplay heroes**.
- New authored set: Huanying, Shengguang, Tianshi, Fuwenbianzhi, Xueyue, Tiemu, Dushe, and Yingsi. The slice reuses validated projectile, multi-strike, cone, root, shield, dash-blast, blink-strike, and area-root contracts.
- Scoped verification is green: gameplay 51/51; Phase 1 10/10; Round2 pure 131/131; Workshop browser 422/422; formal cast browser 6/6; runtime/regress/regress2 3/3; presentation/controls/P0-A to P0-D 6/6; build PASS; diff check PASS.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers.

## 2026-09-20 Hero Skills 第十七批 roadmap checkpoint（未發布）

- Progress: **271/400 authoritative QWER slots**, **99 gameplay-authored heroes**, **273 Golden motifs across 99 visual heroes**; remaining scope is **129 slots**, with `guihuo` still zero-authority.
- Shared contracts added: `target-mark`, `target-heal`, `area-heal`, and `ally-blink` with explicit `pull-to-caster` / `self-to-ally` modes. The engine owns status, damage amplification, hp/heal accounting, movement, snapshot and Replay identity; presentation remains passive.
- Verification: Gameplay 64/64; Phase 1 10/10; Round2 pure 283/283; Workshop browser 898/898; formal Battle 5/5; protected runtime/regress/regress2/presentation/controls/Fairness 9/9; build PASS; diff check PASS.
- Keep Item/Fairness/Replay contracts, simulation version and `heroSkillsV1=false` unchanged. No commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers; full skill-ON balance, Replay compatibility closure, legacy VFX replacement audit and real-device performance remain open.

## 2026-09-20 Hero Skills 第十八批 roadmap checkpoint（未發布）

- Progress: **281/400 authoritative QWER slots**, **99 gameplay-authored heroes**, **283 Golden motifs across 99 visual heroes**; remaining gameplay scope is **119 slots**, with `guihuo` still zero-authority.
- Shared `empowered-strike` now gives ten authored slots an expiring one-shot basic-attack empowerment. The engine consumes it in the authoritative combat path and exposes snapshot status; VFX remains passive and named-event driven.
- The visual batch adds steel wedges, rage spikes, shadow needle, execution cross, sonic staff, fate diamond/constellation, lightning forks, bastion panels, and judgment spear. All remain on pooled line/part/crack/shard paths with the no-fullscreen post-processing budget.
- Verification: Gameplay 66/66; Phase 1 10/10; Round2 pure 293/293; Workshop browser 936/936; formal Battle 5/5; protected runtime/regress/regress2/presentation/controls/Fairness 9/9; build PASS; diff check PASS.
- Keep Item/Fairness/Replay contracts, simulation version and `heroSkillsV1=false` unchanged. No commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers; full skill-ON balance, Replay compatibility closure, legacy VFX replacement audit and real-device performance remain open.

## 2026-09-20 Hero Skills 第十六批 roadmap checkpoint（未發布）

- Coverage：**260/400 authoritative QWER slots**、**99 gameplay-authored heroes**、**262 Golden visual motifs / 99 visual heroes**；尚餘 **140 slots**。`guihuo` 仍保留為零 authority，直到 stealth／random movement／persistent link／maze 等語意有 deterministic contract。
- 本批維持共用 Gameplay primitives、pooled VFX／shader path、reduced-motion 與 mobile draw/overlap caps；沒有新增 balance、simulation version、Item、Fairness、Replay 或 BattleResult contract。
- Gate：Gameplay 60/60、Phase1 10/10、Round2 272/272、Workshop 863/863、formal Battle 5/5、protected 9/9、build 與 diff check 全綠。既有 pacing29b1 24/25、simulation fingerprint 50/51 waiver 不變。
- 仍不可宣告 Hero Skills 全量完成或正式開啟：技能 ON balance、Replay compatibility closure、legacy VFX replacement audit、真機 FPS/touch/thermal 仍待完成。`heroSkillsV1=false`；未 commit／push／deploy。

## 2026-09-20 Hero Skills fourteenth–fifteenth implementation slices (latest)

- Progress: **244/400 authored QWER slots**, **99 gameplay-authored heroes**, **248 motifs across 99 Golden visual heroes**. Remaining scope is **156 slots**; `guihuo` remains intentionally un-authored until stealth/random-movement/link/maze contracts are designed and tested.
- New authored set: Youming, Shanying, Dadi2, Mingyun2, Haixiao, Jueying, Tianfa, Shengyan, Liangzicz, Mori, Shengming, Tieshixin, Mingyunyindao, and Linghun. The batches use only existing validated gameplay primitives and add no balance or simulation-version change.
- Scoped verification is green: gameplay 59/59; Phase 1 10/10; Round2 pure 258/258; Workshop browser 816/816; formal battle 5/5; protected runtime/regress/presentation/controls/P0 9/9; build PASS. `git diff --check` runs after this documentation update.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers. Next implementation remains the remaining explicit contract slices; do not enable the formal flag yet.

## 2026-09-20 Hero Skills thirteenth implementation slice (latest)

- Progress: **212/400 authored QWER slots**, **85 gameplay-authored heroes**, **216 motifs across 85 Golden visual heroes**. Remaining work is **188 slots / 15 gameplay heroes**.
- New authored set: Tiankong, Ronggang, Bingshouweis, Jufeng, and Leimingcf. The slice reuses validated dash, control, delayed-area, shield, cone, area-control, taunt-guard, multi-strike, and dash-blast contracts.
- New visual vocabulary: aerial dive/judgment, molten armor/cyclone, ice bulwark/permafrost, wind fan/assault, and storm fist/run. No fullscreen post pass, per-frame material allocation, or unbounded emitter was introduced.
- Scoped verification is green: gameplay 57/57; Phase 1 10/10; Round2 pure 226/226; Workshop browser 719/719; formal battle 5/5; protected runtime/regress/presentation/controls/P0 9/9; build PASS; diff check PASS.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers.

## 2026-09-20 Hero Skills twelfth implementation slice (latest)

- Progress: **196/400 authored QWER slots**, **80 gameplay-authored heroes**, **200 motifs across 80 Golden visual heroes**. Remaining work is **204 slots / 20 gameplay heroes**.
- New authored set: Tielian, Yeiren, Wuxing, Hundun, Shensheng, Shiguang, Huanjing, and Xuemai. The slice reuses validated root, shield, multi-strike, control, blink, delayed-area, projectile, ally-shield, and root-dot contracts.
- New visual vocabulary: chainsteel, nightblade, phasevoid, chaos, sanctilight, chronos, dream, and bloodline. No fullscreen post pass, per-frame material allocation, or unbounded emitter was introduced.
- Unsupported invisibility, global time stop, random swap, ally rewind, shared-health, and clone semantics remain explicit future contract work.
- Scoped verification is green: gameplay 56/56; Phase 1 10/10; Round2 pure 210/210; Workshop browser 666/666; formal battle 5/5; protected runtime/regress/presentation/controls/P0 9/9; build PASS; diff check PASS.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers.

## 2026-09-20 Hero Skills eleventh implementation slice (latest)

- Progress: **180/400 authored QWER slots**, **72 gameplay-authored heroes**, **184 motifs across 72 Golden visual heroes**. Remaining work is **220 slots / 28 gameplay heroes**.
- New authored set: Shengdun, Guangsu, Siwang, Xuanfeng, and Tiebi. The slice reuses validated dash, shield, taunt, team shield, multi-strike, blink, piercing, projectile, cone, delayed-area, ally-shield, and root contracts.
- New visual vocabulary: sanctum geometry, prism rails, deathmark slashes, cyclone fans, and iron bulwarks. No fullscreen post pass, per-frame material allocation, or unbounded emitter was introduced.
- Unsupported invisibility, random swap, global targeting, and true-invulnerability semantics remain explicit future contract work.
- Scoped verification is green: gameplay 55/55; Phase 1 10/10; Round2 pure 194/194; Workshop browser 617/617; formal battle 5/5; protected runtime/regress/presentation/controls/P0 9/9; build PASS; diff check PASS.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers.

## 2026-09-20 Hero Skills tenth implementation slice (latest)

- Progress: **164/400 authored QWER slots**, **67 gameplay-authored heroes**, **168 motifs across 67 Golden visual heroes**. Remaining work is **236 slots / 33 gameplay heroes**.
- New authored set: Leisuhunter, Jingci, AnliuyouXia, Xingjie, and Lieyan. The slice reuses projectile, blink, root-dot, area-root, self-shield, shield-burst, delayed-area, area-control, dash-wall, and existing dash contracts.
- New visual vocabulary: lightning slash/blink, bramble root/forest, undertow charge/vortex, gravity well/astral step, and prophet-fire flare/firewall/doomsday rain. No fullscreen post pass or unbounded emitter was introduced.
- Scoped verification is green: gameplay 54/54; Phase 1 10/10; Round2 pure 178/178; Workshop browser 568/568; formal battle 5/5; protected runtime/regress/presentation/controls/P0 9/9; build PASS; diff check PASS.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers.

## 2026-09-20 Hero Skills eighth implementation slice (latest)

- Progress: **132/400 authored QWER slots**, **55 gameplay-authored heroes**, **136 motifs across 55 Golden visual heroes**. Remaining work is **268 slots / 45 gameplay heroes**.
- New authored set: Langwang, Chichuan, Hunpo, Leiming, Ronghuo, Miwu, Jingxiang, Yanfeng, Hanbing, and Dujian. The slice reuses validated dash, cone, projectile, delayed-area, multi-strike, shield, blink-strike, and piercing-line contracts.
- Scoped verification is green: gameplay 52/52; Phase 1 10/10; Round2 pure 146/146; Workshop browser 467/467; formal cast 6/6; protected runtime/regress/presentation/controls/P0 9/9; build PASS; diff check PASS.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers.

## 2026-09-20 Hero Skills ninth implementation slice (latest)

- Progress: **148/400 authored QWER slots**, **62 gameplay-authored heroes**, **152 motifs across 62 Golden visual heroes**. Remaining work is **252 slots / 38 gameplay heroes**.
- New authored set: Liangzi, Zhanchang, Shiqiang, Fengshen, Mingyun, Xukong, and Longyi. The slice reuses validated piercing, blink, ally shield, control, dash-knockup, area-control, delayed-area, team shield, shield-burst, and cone contracts.
- Scoped verification is green: gameplay 53/53; Phase 1 10/10; Round2 pure 162/162; Workshop browser 518/518; formal battle 5/5; protected runtime/regress/presentation/controls/P0 9/9; build PASS; diff check PASS.
- Keep `heroSkillsV1=false`, Item/Fairness/Replay contracts unchanged, simulation version unchanged, and no commit/push/deploy. Existing pacing29b1 24/25 and simulation fingerprint 50/51 remain baseline waivers.
## 2026-09-21 Hero Skills full-roster checkpoint

- The 100-hero Q/W/E/R authoring target is complete: **400/400 gameplay contracts and 400/400 authored visual motifs**. The branch remains a local candidate with `heroSkillsV1=false`; do not treat this as formal Production enablement.
- The next work is not another hero batch. First run the separate skill-ON balance / Replay compatibility / legacy VFX replacement audit, then perform device performance validation before any formal flag decision.
- All five requested Three.js skills were applied across gameplay ownership, pooled VFX, analytic shaders, bounded post-processing, and authored AAA-style technical art. No Item v1/Fairness/BattleResult/Replay authority contract was changed.
## 2026-09-21 Hero Skills 100-hero formal candidate status
- The local Hero Skills candidate covers all 100 heroes with 400 gameplay QWER slots and 400 authored presentation motifs. The formal flag is enabled only in this uncommitted feature worktree; Production `main` remains unchanged.
- Release gate is green for 100 skill-on runs plus 20 skill-off controls: all finished, Blue/Red `55%/45%`, kill ratio `1.001384`, median `24.57m`, P90 `28.84m`, max `35.50m`, deterministic same-seed PASS.
- The seed-777 base-assault regression is green after a minimal structural legal-core-assault correction. No Item v1, fairness baseline, simulation version, or combat balance change.
- Remaining closure work is release review, replay/legacy VFX compatibility audit, and real-device performance validation. Do not treat this local candidate as Production until an explicit release/commit/push request is made.

## 2026-09-21 Hero Skills closure verifier alignment

- The local release gate now follows the current Fairness contract: the obsolete `max duration <= 40m` assertion was removed, with no replacement fixed duration threshold. Structural pathological, deadlock, unfinished, and cap-hit semantics remain enforced.
- Clean `dc520f1` and candidate skill-off are apples-to-apples identical for `1000/1000` seeds; skill-on remains `49.8%/50.2%` with pathological `0`. No baseline or threshold rebaselining was performed.
- Product scope is explicit: `100/100` heroes and `400/400` QWER active gameplay/presentation. Passive P is `100/100` data/description and `0/100` gameplay, deferred to the next phase.

## 2026-09-28 MOBA Skill Icons + Battle Talents + Skill Level v14（Owner approved）

- Owner 已批准正式 Release。候選分支 `feature/moba-skill-icons-talents-v1`、checkpoint `b8cfad7`、整合基線 `origin/main=5c9b414`、candidate simulation `moba-sim.v14`。
- Release scope：500/500 Skill Icons、100 heroes／200 Battle Talents、400/400 QWER Skill Levels、BattleResult.v3／v2 backward compatibility、Replay 接線。
- Owner 視覺接受；A 類 23/23、exact duplicate 0、same-hero similarity 0。v13→v14 n=1000 `54.3/45.7` → `53.2/46.8`、0 failures；pacing 無新增 regression。
- Android 真機 FPS／touch／thermal：`DEFERRED_BY_OWNER`，不列 PASS，也不阻擋本次 Release。

## 2026-09-28 MOBA Skill Icons + Battle Talents + Skill Level v14 正式 Release

- checkpoint: b8cfad7；release code commit: 6d93a97；branch: feature/moba-skill-icons-talents-v1；整合前 origin/main=5c9b414，無衝突並以 fast-forward 推至 main。
- simulation: moba-sim.v14。500/500 skill icons、A 類 23/23、exact duplicate=0、same-hero similarity=0；100 heroes／200 Battle Talents；400/400 QWER Skill Levels；BattleResult.v3 與 v2 backward-compatible read；Replay／build／diff check 通過。
- 已沿用既有 n=1000 結果：v13 54.3/45.7 → v14 53.2/46.8，0 failures；本輪未重跑 n=1000。pacing 23/25 與乾淨基線相同，無新增 regression。
- release gates：regress、regress2、runtime29、Hero Skills、Items ON、side／mirror、icon／talent／skill-level／contract verifiers、build 均通過。browser report 的 desktop/mobile page console errors=0、shader errors=0；320／360／390／430px 均無水平溢出。
- Production deploy：Deploy Vite site to GitHub Pages #268／36401807251 success；production URL HTTP 200。live smoke 已看到 MOBA battle 持續播放、P/Q/W/E/R HUD、Q skill detail 與 Lv2 數值、Battle Talent 詳情及戰鬥 VFX event。BattleResult.v3／v2 Replay targeted verifier 通過；production quick-finish 的同步模擬在 automation 中未能讀取結果頁，未把該 automation 狀態誤報為 PASS。
- Android real-device FPS／touch／thermal：DEFERRED_BY_OWNER；不是本次 release blocker，也不宣稱 PASS。
- v14 = RELEASED YES。未修改 Finance WIP、Blue bias、flicker、Tower、Smite、Competitive、Online Backend、legacy path、Passive P gameplay。


## 2026-09-29 MOBA 下一階段正式 P0（Owner 指定；本輪不實作）

來源：`docs/design/MOBA_Gameplay_Presentation_Audit_2026-09-29.md`。本輪只 Release 不改模擬結果的 UI／Presentation；
`objectiveStakesV1`、`nexusSiegeCapV1`、`heroPassivesV1` 程式碼已在 main 但**預設關閉**，未經 Owner 決定不得開啟。

1. **Persistent Combat State / Replay**：DoT、Area（領域／牆）、Shield、CC、Buff/Debuff 的 authoritative lifetime ＋ snapshot ＋ Replay。
   - 現況：DoT／領域只存在引擎內部 `heroSkillPending`，snapshot 沒有條目；Replay frame 只存 red/blue/baron/slow/dragonStacks，不存 shield／guard／stealth／CC／mhp。
   - 完成條件：同一份 authoritative 狀態驅動 live HUD、3D 與 Replay；Replay 容量受 TD-19 限制，需一併評估。
2. **Objective Stakes v1**：先做正式 **n=1000** A/B（正式設定，`tools/balance/moba_objective_ab.mjs`），再由 Owner 決定是否啟用（啟用＝moba-sim.v16）。
   - 已知 n=80：後期目標→勝利轉換 54.1% → 67.0%，時長 −0.34 分，擊殺不變，逆轉局 16 → 14。
3. **Passive P Runtime**：先建立可重用的 trigger primitives（onSkillHit 事件、攻擊節拍 onHit、永久疊層、mark 增傷），再擴到 100 heroes。
   - 現有 framework＋4 pilot（`heroPassiveGameplay.js`）；擴充順序與覆蓋估算見 `docs/design/Passive_P_Framework_v1.md`。
4. **Tactical Identity**：英雄前／中／後期曲線與賽前戰術真正接入正式 simulation（TeamTacticProfile → 既有決策點；紅方 AI 戰術來源；Live 與 Challenge 同一 builder）。

**主堡**：cap=6 **不啟用**；後續比較 cap 6／8／10（同一 A/B 工具，`nexusSiegeCapK`）再決定。


## 2026-09-30 更新：MOBA 正式 P0 進度

1. ~~Persistent Combat State / Replay~~ — **v1 RELEASED**（main `35fa134`）；剩 TD-CS1（split-projectile 減速）併入下一個 simulation release。
2. Objective Stakes v1 — 待辦：正式 n=1000 A/B → Owner 決定（啟用＝v16）。
3. Passive P Runtime — 待辦：可重用 trigger primitives → 100 heroes。
4. Tactical Identity — 待辦：英雄曲線＋賽前戰術接入正式 simulation。
- 下一個 simulation release（v16）候選內容：TD-CS1 修正；是否同時開 Objective Stakes／Nexus cap（6／8／10 比較）由 Owner 決定。


## 2026-09-30 更新：moba-sim.v16 Release Candidate

- ~~TD-CS1~~ 與 **Objective Stakes v1** 已做成 v16 候選（分支 `feature/moba-objective-stakes-v16`，未 push／未 deploy），等 Owner Review。
- Owner 待決：① 是否接受藍方 +2.4pp（不顯著、與地圖不對稱同源）② 是否先處理 Blue side bias／地圖對稱再發布 v16。
- 後續 P0（未開始）：Passive P Runtime（trigger primitives → 100 英雄）、Tactical Identity、主堡 cap 6／8／10 比較。
- 物件相關設計債：AI 後期物件優先（人數／血量／時間）待藍方偏差處理後再評估。

## 2026-09-30 更新：moba-sim.v16 正式 Release

- 範圍：TD-CS1 ＋ 對稱 Objective Pit（gameplay／美術）＋ objectiveLayoutVariant；Objective Stakes v1／Nexus cap／heroPassivesV1 維持 OFF。
- 下一個獨立 Sprint：**Jungle Topology v1**（gate：`tools/audit_jungle_topology.mjs`；需同時給遠端隊伍接近路線，不能只收窄入口）。
- 仍未開始：Passive P Runtime、Tactical Identity、主堡 cap 比較；Objective Stakes 若要重開需 v17 與依 layout 拆解的 A/B。

- 2026-10-01：moba-sim.v16 **RELEASED**（main `ab58107`，Pages run `36740009260` success，正式站 smoke 108/108）。下一個 Sprint：Jungle Topology v1（未開始）。

- 2026-10-01：**moba-sim.v17 Hero Identity & Combat Depth v1 → Owner Review**（未發布）：被動 P 100/100 有規則（完整 72／近似 24／資訊類 4）、Power Curve 100/100、Tactical Identity 7 類欄位接線；n=1000 藍 49.5%、巨龍側 +5.4pp。
- 建議順序：v17 review → **Jungle Topology v1（獨立 Sprint）** → **Objective Stakes v2 ＋ Nexus／Base Defense**（同 Sprint、分開 A/B）＋ **MOBA UI/UX Polish v2**（純呈現層，可並行）。規劃細節見 `docs/design/Hero_Identity_Combat_Depth_v1.md` §7。

## 2026-10-01 moba-sim.v17 RELEASED（Hero Identity & Combat Depth v1 ＋ Mobile Objective HUD polish）
- main `11916a7`（fast-forward，無 force）；Pages run `36828989140` success。
- 內容：Passive P Runtime（100/100 有規則：完整 72／近似 24／資訊類 4）、Hero Power Curve、Tactical Identity v1（含 TD-HI5 AI 聯賽隊伍戰術）、手機物件列移到記分板下方、巨龍／巴龍 SVG、Boss 血條重疊修正。
- 維持：Objective Stakes OFF、Nexus cap OFF、Jungle Topology 未開始、Android 真機 DEFERRED_BY_OWNER。
- 正式站 smoke：browser_check_prod_hero_identity_v17 15/15、browser_check_prod_objective_layout_v16 13/13（含 Replay SWAPPED）、browser_check_moba_gameplay_presentation --prod 11/11；page／console／shader error 0。
- 已知非 blocker：mock／快速練習對手仍 STANDARD；24 位被動為近似；戰報 timeline／Result 仍有 🐉／👑 emoji；camera_replay29b6 舊 pacing chain timeout；TacticScreen 正式站只驗 bundle 契約＋文案（TD-31），元件本身在本地以正式元件驗過。
- 下一個 Sprint 尚未開始（建議 Jungle Topology v1）。

## 2026-10-06 moba-sim.v18 RELEASED（MOBA Map Topology Final）— Map Topology FROZEN

- main `c243264`（從 `30e898c` fast-forward，無 force）；Pages run `37457695924` success（2026-10-06 11:39:09Z）。之後本節的紀錄 commit 另行 normal push。
- 內容：走道優先的權威野區拓樸（藍方生成＋180° 鏡射）、外環封邊、河道貫通、營地 LoL 深度、30 叢草叢、v16 坑位腳印＋中性坑、坑周平台 24.5、findPath 起點格心；Rift GLB 14,504,340 bytes。
- **Map Topology＝RELEASED＋FROZEN（Owner）**：三路、野區骨架、河道主方向、坑位結構不再修改；地形層的 pit-entrances 剩餘目標不再處理。
- **已知 long-tail（Owner 接受）**：regress2 7/8——seed 777 打 32.5 分（> 32）；200-seed 分布 >32 分 v17 2 場／v18 3 場、P95 28.4 → 27.4，無整體長局惡化。不改地圖、門檻或 Battle Balance；基地開門後過度爭奪龍／巴龍列入下一輪 Tactical AI。
- **Desktop FPS**：乾淨環境 6 輪 A/B 58.0 → 57.2（−1.4%，p95 16.9 → 17.0 ms），Owner 判定無實質回歸。
- **Android 真機 FPS／觸控／發熱：DEFERRED_BY_OWNER（延續）**。
- 正式站 smoke（production bundle）：
  - `browser_check_prod_objective_layout_v16 --prod`：bundle＝moba-sim.v18、Rift GLB 200／14,504,340 bytes（非 fallback）、STANDARD 與 SWAPPED 坑位標記／boss／小地圖、Replay SWAPPED、TD-CS1、390 手機、page／console／shader error 0 全綠；**D 導播**：第 1 輪 objectiveFocus 6 次、朝錯坑 0 ✅，第 2、3 輪 480 s 前未發生搶龍（前置條件未出現、朝錯坑 0）⇒ 單輪最佳 12/13，13 項在同一部署皆有通過證據。
  - `browser_check_prod_hero_identity_v17 --prod` 15/15、`browser_check_moba_gameplay_presentation --prod` 11/11（含 390 mobile）、`browser_check_prod_moba_combat_feedback` 16/16、`browser_check_prod_moba_result_replay_release`（Battle → Result → Replay）25/25；皆 page／console／shader error 0。
  - `check_moba_nav_chrome_h2close`（正式站整場 678 筆）13/15：不穿牆（引擎／畫面座標）、不穿坑壁／塔、不卡死、不抖動、10 人出基地、10/10 到三路中段、10 人進野區；紅兩項「GameView 標記」「閃爍」與 v17 main 相同（既有）。
- Smoke gate 期待值更新（只改版本／幾何期待值，不放寬判準）：objective_layout 版本 v17 → v18、GLB bytes、坑位世界／小地圖座標改由 `gameData.PITS` 推導（同一換算式在 v17 原始碼上逐位重現舊寫死值）；hero_identity 與 gameplay_presentation 的目前版本改為 `moba-sim.v18`（原 `includes('moba-sim.v17'／'v15')` 在 v18 bundle 仍為真，等於沒驗版本）。
- 維持不變：Competitive disabled（`COMPETITIVE_ENABLED=false` 未動）；CS／FPS、Online／DB／migration 完全未碰；Objective Stakes OFF、Nexus cap OFF。
- 下一個 Sprint 尚未開始（建議 Tactical AI；Owner 指示本輪不開始）。

## 2026-10-08 moba-sim.v19 RELEASED（MOBA Tactical AI Phase 1）

- main `d146e02`（從 `cd91256` fast-forward，無 force）；Pages run `37648955259` success。本節紀錄 commit 另行 normal push。
- 內容：塔邊決策遲滯（塔旁 A→B→A 3.95 → 1.45／英雄分鐘）、HeroSkillLevel.v2（Lv1／2／3 逐一解鎖、R Lv6／11／16）、AI 大招保留、勝利條件優先、攻城窗 canonical siege target（`_siegeTargetV19`）。
- **Owner 接受**：前期清野變慢（Phase 2 用 Smite／Jungle decision 再校準）；20～40 分為長期主要 pacing 目標、非每場 hard gate（v19 中位 18.4、20～40 分占 39%，先記錄）；巨龍側 +4.8pp 無新增重大 side bias；剩餘塔傷行為 Phase 2 持續觀察。
- 正式站 smoke（production bundle `moba-sim.v19`）：
  - `browser_check_prod_hero_identity_v17` 15/15、`browser_check_moba_gameplay_presentation --prod` 11/11（含 390 mobile）、`browser_check_prod_moba_combat_feedback` 16/16、`browser_check_prod_moba_result_replay_release`（Battle → Result → Replay）25/25；page／console／shader error 0。
  - `browser_check_prod_objective_layout_v16 --prod` 12/13：bundle＝v19、Rift GLB 14,504,340 bytes（地圖未變、Topology FROZEN）、STANDARD／SWAPPED、Replay SWAPPED、390 手機全綠；D 導播 objectiveFocus 0 次／朝錯坑 0 次（480 s 前未發生搶龍＝前置條件未出現，與 v18 發布時相同）。
  - 技能等級探針（正式站 HUD，整場 129 取樣，console error 0）：Lv1 僅 Q 可用、W／E／R 鎖定；R 在 Lv6（約 557 s）解鎖、之前 0 次非鎖定；該場 13.3 分結束，未達 Lv11／16（由引擎 gate `check_moba_skill_levels_v1` 逐級驗到 Lv18）。
  - `check_moba_nav_chrome_h2close`（正式站整場 725 筆）13/15：不穿牆／坑壁／塔、不卡死、10/10 到三路、進野區；紅兩項 GameView 標記／閃爍為既有。
- 正式站 smoke gate 版本期待值 v18 → v19（只改版本事實）。
- 維持不變：Map Topology FROZEN；CS／FPS、Online／DB 未碰；Competitive disabled。
- Phase 2 尚未開始（Owner 指示）。

## 2026-10-08 MOBA Tactical AI Phase 2（moba-sim.v20）— local commit，待 Owner Review（未 push／deploy）

- 分支 `feature/moba-tactical-ai-p2`（基於 main `fde17c7`）。設計 `docs/design/MOBA_Tactical_AI_Phase2.md`；數據 `05_Sprint紀錄.md` 同名節。
- 內容：Combat Intent（ALLIN／TRADE／POKE／KITE，走位與出手同源）、兵線優先、引擎 Team Call、Gank 評分＋追擊擊殺估算、物件雙評估＋懲戒清野。決定性、無新亂數；七旗標全關＝v19 逐位元。
- 狀態：**NOT READY**——n=1000 純藍方 +3.3pp（≈ 2.1σ）且順序反轉測試邊緣顯著（z 1.99），機制未定位；另 combat_feedback F11 新紅待 Owner 判斷。詳見 08。

## 2026-10-09 moba-sim.v20 RELEASED（MOBA Tactical AI Phase 2）

- main `92245f4`（從 `fde17c7` fast-forward，無 force；push 前 `ls-remote` 確認遠端未變）；Pages run `37915626577` build／deploy success。本節紀錄 commit 另行 normal push。
- 內容：Combat Intent（ALLIN／TRADE／POKE／KITE）、兵線優先、引擎 Team Call（含同隊同類冷卻 `callTypeCdSec`）、Gank 評分選路、追擊估殺、龍／巴龍雙評估、懲戒清野；Combat Feedback 顯示預算（延後合併、不丟、不改傷害）；Replay 團隊增益 seek 修正（拿龍前一刻提早顯示龍層，v16 起既有）。
- Simulation history：`KNOWN_SIMULATION_VERSIONS` v1～v20 完整、v1～v19 指紋與 `fde17c7` 逐字相同；正式版本 `moba-sim.v20`（指紋 `050b3f66620f0f57`）。
- **Owner 接受**：Challenge 巨龍側優勢 +1.6 → +4.4pp（新 seeds n=1000，挑戰方勝率 50.0 → 51.7%、z 0.74，不構成阻擋）；`challengeRunner` 固定 STANDARD 為既有技術債；20～40 分仍為長期 pacing 目標（v20 中位約 18.5）。
- 正式站 smoke（production bundle `index-B_UJb7Df.js`＝`moba-sim.v20`）：
  - `browser_check_prod_hero_identity_v17` 15/15、`browser_check_moba_gameplay_presentation --prod` 11/11（含 390 mobile）、`browser_check_prod_moba_combat_feedback` 16/16（浮字峰值桌機 21／390 24 ≤ 28）、`browser_check_prod_moba_result_replay_release`（Battle → Result → Replay，390＋1366）25/25；page／console／shader error 0。
  - `browser_check_prod_objective_layout_v16 --prod` 12/13：bundle＝v20、Rift GLB 14,504,340 bytes（地圖未變、Topology FROZEN）、STANDARD／SWAPPED、Replay SWAPPED、390 全綠；D 導播 objectiveFocus 0 次／朝錯坑 0 次（前置條件未出現，與 v18／v19 發布時相同）。
  - **Replay 實際拖曳**（正式站 `input[aria-label="重播時間軸"]`，桌機 1366＋390）：桌機一場 7 次拿龍、678 次拖曳；390 一場 5 次拿龍、485 次拖曳；每次拿龍前後 ±3 秒、0.25 秒步距往前／往後 ⇒ **龍層數 0 次提前**（15/15）。截圖：390 拿龍前 4:42 無龍層、4:46 顯示 龍×1。
  - v20 行為（正式站 DOM，桌機一場 1400 取樣）：bundle 含七個 v20 規則鍵＋`callTypeCdSec`；觀戰狀態 強開 311／換血 216／消耗 4／拉扯 56 次（Combat Intent 三種都出現）；戰報懲戒 11 次（含「使用懲戒（巨龍）」）；隊伍溝通台詞出現（4/4）。
    探測自身的兩項紅：溝通台詞選擇器漏抓（CommsRow 無 testid，改讀 timeline-body 後 PASS）；「4× 自然結束」在軟體繪圖（Basic Render Driver ~8 fps）下 17 分鐘只到 9:26——測試環境限制，戰鬥→結算由 Result/Replay gate 驗證。
  - Wave／Gank／Team Call 是引擎內部決策、不進 snapshot，正式站只能驗 bundle 規則鍵；行為計數由本地 `check_moba_tactical_ai_p2` 33/33 驗證（TD-31）。
  - Competitive 維持 disabled：`check_competitive_enablement_v1` 130/130（A2 `COMPETITIVE_ENABLED = false`）；正式站首頁無可按的排位入口。
- 正式站 smoke gate 版本期待值 v19 → v20（只改版本事實，commit `92245f4`）。
- 維持不變：Map Topology FROZEN；CS／FPS、Online／DB 未碰；既有紅燈與技術債照舊。
- Phase 3 尚未開始（Owner 指示）。

## 2026-10-09 MOBA Tactical AI Phase 3：教練戰術系統（架構已核准，3a 待開工）

- 正式架構：`docs/design/MOBA_Tactical_AI_Phase3_正式架構.md`（Owner 核准 Q1～Q12 與三點補充）；決策過程：`docs/design/MOBA_Tactical_AI_Phase3_教練戰術系統提案.md`。
- 3a 實作計畫：`docs/superpowers/plans/2026-10-09-moba-phase3a-foundation.md`（17 個任務；預估約 15 個工作階段＋23～28 小時驗證計算，±30%）。
- 目標：專業、可長期擴充的電競經理人戰術系統——單機賽季、快速模擬、觀戰、同步／非同步線上共用同一套輸入（`MatchSetup.v1`）、同一支組裝器、同一套戰術規則；戰術計畫只含選擇（`TacticPlan.v2`），數值只在版本化的模板／覆蓋層／Resolver。

| 階段 | 內容 | 模擬版本 |
|---|---|---|
| **3a-A 地基（對等）** | 明確 ruleset、MatchSetup、唯一組裝器（Live／Challenge／balance runner）、TacticPlan.v2、經典＋v2 模板、Resolver（與 v20 投影等價）、Capability Registry＋真實性 gate、戰術書 UI（快速／標準）、指標、存檔 | v21 未發布候選（Live 與 v20 逐位元對等；不獨立發布，v20 指紋不動） |
| **3a-B 新行為** | AI 教練 v1、`challenge.v21`（技能 ON、佈局依 seed、裝備維持 OFF） | v21（2026-10-25：P0＋P1 完成於本機 `feature/moba-phase3a`；旗標未啟用；P2 發布量測待 Owner 核准，順序見 08 同日一節。2026-10-27：P2 可獨立執行項目完成，**兩項 STOP 阻擋發布**——G-A8 主導戰術（v20 同 seeds 同樣存在，其中兩個 v2 模板為反事實；修正方案待 Owner）、Challenge 側偏（雙向配對研究已登記，開跑待 Owner 確認）；見 `review/tactic-book-3a/3a-B_P2_執行紀錄.md`。2026-10-28：雙向研究 SIDE_CONFIRMED、G-A8 旋鈕診斷 DIAGNOSED，兩項 STOP 仍在；修正偏向方案 C（模板，仍屬語意變更），待 Owner。2026-10-29：修正規劃完成（`review/tactic-book-3a/3a-B_修正規劃.md`）——G-A8 篩選只選出 m3（m7 仍 STOP，需第二輪）、Challenge 階梯 ATTRIBUTED／陣容翻轉來自 skills 與 growth；版本化修正只在 v21 規則集；兩項 STOP 仍在，9 項待 Owner。2026-10-29／30：修正規劃第二輪（`review/tactic-book-3a/3a-B_修正規劃_第二輪.md`）——m3／m7／m8 都有 v21 候選（M3_C、M7_M、M8_C），C2 顯示真鏡像中技能層藍方優勢 +6.9pp（校準消不掉），C1 基線完成；未凍結，D1–D8 待 Owner。2026-10-30：修正規劃第三輪（`review/tactic-book-3a/3a-B_修正規劃_第三輪.md`）——D5 結算順序診斷 INCONCLUSIVE（`players` 順序成分 +0.9，不支持引擎順序修正）、D8 three_lane_pressure／m1 只有重新設計層級的候選；兩項 STOP 仍在；未凍結，D1–D4、D9–D12 待 Owner。2026-10-30 第四輪（`review/tactic-book-3a/3a-B_修正規劃_第四輪_發布拆分.md`）——mid_jungle_sync 原版未重現、停止篩選；分階段發布（戰術書／AI 教練 v21 先、Challenge 留 v20）技術上可行，但需新 Challenge 旗標、總開關與獨立驗收規格（約 15–18 小時），確認性 G-A8 仍有約四成到接近六成的 STOP 風險；未凍結，待 Owner。2026-11-03 語意已凍結，正式 G-A8 判定 STOP（hard_engage_stack、three_lane_pressure、m6），第一階段不能發布；一輪有界平衡研究後，Owner 裁定採 v21.b2 並凍結；正式 G-A8 判 STOP（`classic.m5`），v21 不能發布，等 Owner 決定產品階段（`review/tactic-book-3a/3a-B_第一階段r2_凍結準備.md` §14）；旗標全關。2026-11-01 第一階段最小實作完成於本機分支 feature/moba-phase3a-stage1（`review/tactic-book-3a/3a-B_第一階段_最小實作.md`）：修正表 v21.b1、Challenge 專用旗標、總開關、v21 文案；快速回歸與瀏覽器通過；未凍結、旗標未開，凍結前提待 Owner） |
| **3b 深度** | Tactical Director、席位任務、主 Call、團戰指揮、包夾、資源交換、兵線、條件應變、配合度負擔、紅方素質注入、單機教練介入＋CommandLog、賽後計畫執行報告、專業模式 | v22 |
| **3c 跨模式** | 非同步預約介入、Challenge 自訂計畫、同步線上協議規格（固定延遲＋公平操作時窗）、**賽季 AI 對 AI 戰術校準（必要交付）**、多路帶線 | v23＋SIMULATOR_VERSION 升版 |

- 依賴：3a-A → 3a-B → 3b → 3c；Phase 3 完成條件含 3c 的 T2 校準 gate（G-C3），不得延後結案。
- 保護：v1～v20 指紋、舊 Replay、Challenge（v20 以前由 `canReplay` 明確拒絕）、存檔鍵名與 B1 系列 gate、CS／FPS、正式站行為（3a-A 發布後逐位元不變）；Map Topology FROZEN；Online／DB 不實作。
- 狀態：**等待 Owner 核准開工**；本節只記錄規劃，尚未修改任何遊戲程式。

## 2026-11-04 Phase 3a-B 暫停後的方向（等 Owner 裁定）

- **3a-B：** v21 發布暫停，旗標關閉，正式站維持 v20。第三次 G-A8 STOP 不改判。測試性整合沒有找到新回歸（`review/tactic-book-3a/3a-B_整合驗證報告.md`），**尚未合併 main**。
- **合併 main：** 建議，但要先滿足報告 §9 的條件。
- **下一個里程碑（建議）：全賽季玩家閉環。** MOBA v20、CS Major、Training、Competition Hub、休賽期連起來打完一整季，桌機與手機。順序：恢復 verify 訊號 → 整季連續遊玩 Gate → 手機真機 → 雲端真 E2E → 技術債收斂。
- **方案 B（前瞻驗收）：** 只有規劃，`review/tactic-book-3a/3a-B_下一階段B_前瞻驗收規劃.md`。四個面向：玩家戰術差異、真實 v20 基準、模板相剋、公平性。排在里程碑之後或平行。
- **Phase 3b：** 仍被 3a-B 擋住，不開始。

## 2026-11-04 Owner 決定：下一個里程碑「全賽季玩家閉環」

- **正式採用**，方案 B（MOBA 平衡重設）暫緩，Phase 3a-B 維持暫停，Phase 3b 不開始。
- **MVP（範圍等 Owner 核准）：** `docs/design/全賽季玩家閉環_MVP提案.md`。招募、訓練、MOBA／CS 賽事、排名、賽季結算、休賽期、存檔續玩接成同一份存檔的一次遊玩。W0 盤點 → W1 Node 整季驅動 → W2 瀏覽器連續遊玩 → W3 只修阻斷 → W4 Owner 試玩。**不做大型重構。**
- **起點：** Owner 放行整合、main 更新之後。整合驗證結果：`review/tactic-book-3a/3a-B_整合驗證報告.md` §11。

## 2026-11-04 Phase 3a-B 旗標關閉已發布；下一階段 Season End-to-End Audit v1

- **已發布：** main `bd063ac7`，Deploy Run 41809170806。玩家仍是 v20；v21 程式在 Bundle 裡，旗標關閉。
- **暫停：** MOBA v21、方案 B、第七輪平衡研究、Phase 3b。
- **Season End-to-End Audit v1：** 同一份生涯能玩 MOBA 與 CS，各自完成賽季進入下一季，不強迫同步。
  - **W0 盤點：已完成**，`review/season-e2e/W0_現況盤點.md`，等 Owner。
  - W1 Node 真模擬整季（要跑到第 253 天以上才會遇到休賽期）。
  - W2 瀏覽器連續遊玩關鍵節點，桌機與 390，標示非 UI 區段。
  - W3 只修阻斷，不重構、不新增賽事。
  - W4 Owner 一季試玩清單與手機真機檢查項目。

## 2026-11-05 Season End-to-End Audit v1 進度

- **W0 盤點：** 完成。
- **BP-1：** 本機修好，等 Owner 決定何時上線。
- **W1 真模擬：** 完成，252 場，流程阻斷 0。新發現 BP-8、**BP-9 存檔容量（高優先）**。
- **W2 瀏覽器（建議範圍，等 Owner）：** 賽季封存提示與快轉 → 連打賽程到真超限 → 休賽期真 UI → CS Major BO3 真 UI → 關鍵節點串接。可從 W1 的 checkpoint 開始。
- **W3：** BP-2、BP-3、BP-4（看 W2）、BP-8（建議）、BP-9（等決定）。
- **W4：** Owner 一季試玩清單與手機真機檢查項目。休賽期要到第 253 天才會出現，清單要照實寫。
- **持續暫停：** MOBA v21、第七輪、方案 B。

## 2026-11-05 Season End-to-End Audit v1：W2 中止，W3 優先序

- **BP-1：** 已上線（main `435f8c6d`）。
- **W2：** 第 1、2 項完成；第 3–5 項依停止條件沒跑，BP-9 修好後再跑。報告 `review/season-e2e/W2_瀏覽器驗收.md`。
- **W3 順序（建議，等 Owner）：** P0 BP-9 防重與寫入順序（建議修好就上線）→ P0 BP-9 瘦身與舊存檔恢復 → P1 BP-4、BP-8 賽季尾端引導 → P2 BP-3、BP-2 → 補跑 W2 第 3–5 項 → W4。
- **持續暫停：** MOBA v21、第七輪、方案 B。

## 2026-11-06 BP-9 P0 緊急修復

- **P0-A 資料一致性：** 完成，Owner F5 核准有條件單獨上線。只阻止新增的不一致，不解決容量。紀錄：`review/season-e2e/W3_BP9修復紀錄.md`。
- **P0-B 存檔瘦身與舊存檔恢復（下一步，P0-A 部署後立即開始）：** CS 最近 5 場完整戰報、Season 最近 10 場完整 timeline；`processedMatchTransactions` 與 `matchmaking.settlements` 的識別永久保留；版本相容、可重複執行；轉換前可匯出備份；寫入並冷啟動讀回才算完成；真 Chrome 讓第 300 天超限存檔恢復並連打 30 場以上。完成後交 Owner Release Review，**不自行部署**。
- **暫停：** W2 第 3–5 項，等 P0-B 安全發布後恢復。BP-2、BP-3、BP-4、BP-8 不動。
- **P0-A：** 2026-11-06 正式上線（main `e53a0806`），Owner 接受。
- **P0-B：** 2026-11-06 完成，分支 `fix/bp9-p0b-save-slim` 本機 commit，**等 Owner Release Review，不自行部署**。部署後要跑正式站 Smoke（`browser_check_bp9_slim_p0b --url=` 可打正式站，Chrome 是全新 Profile）。
- **之後：** P0-B 上線後恢復 W2 第 3–5 項；BP-2、BP-3、BP-4、BP-8 照原排序。


## 2026-11-08 CS Map v2 有限桌機公開測試版

- 已完成：RC67f46145 遠端獨立分支／tag 備份；原34WIP與三份 Claude 文件祖先保護；本機隔離候選 db97d102；Build、Shader14/14、RAF7/7。
- 目前：WAITING_RELEASE_GATE_HANDOFF；Claude 正式 SHA／命令／結果尚未交付，不重做 CS、不新增工作樹、不再自行重跑基線。
- 下一步：於既有發布工作區核對 Claude 修復與最新 main，再於最終 SHA 跑完整所需 Gate；通過後才可正常 Push main／Pages 與正式站實測。失敗／衝突即停。
- 公開範圍：桌機、快速練習 opt-in；手機／低RAM未認證，CPU4×與2118MiB具名保留，不改寫全面 PASS；正式競賽地圖池不擴大。
- 部署後才做磁碟只讀盤點與清理提案，本輪不刪除現役資料。細節：review/cs-integration-20261107/BETA_RELEASE_PREPARATION.md。


## 2026-11-08 CS Beta R2 發布工程停點

- 已完成：Claude9afe58b2的SHA工具／必要規範安全整合；候選7cf1cebc的19個run Gate，包括三圖正式快速練習、BP-9、MOBA與Replay必要回歸。
- 目前：HOLD／BLOCKED；補充正式包Replay Smoke缺少原生展開面板前置，返回未完成，最後assert exit2。沒有Push main／Deploy，不再等待Claude。
- 最小接續：保持產品不改，修Smoke前置並保留原生hit-test、另開證據目錄重驗；再核對main與正確來源SHA、收據有效性及完整assert。依Owner停止條件，本輪保存後停下。
- 未執行：正式Push／Pages／部署後Smoke、只讀磁碟盤點。仍限桌機快速練習opt-in，未認證Android／低RAM，不擴大正式競賽池、不關閉CPU4×／2118MiB等風險。
- 詳細：review/cs-integration-20261107/BETA_RELEASE_R2_REVIEW.md。

## 2026-11-08 CS Beta R3：已部署，正式站驗收 HOLD

正式站／遠端main為 **7cf1cebc10915f096a256885388ecd8a7052e5f3**，Pages run42413502348 SUCCESS；桌機快速練習opt-in範圍不變，聯賽／BO1／BO3池不擴大。部署前正確SHA的21組assert PASS，本機正式包Replay返回／卸載25/25；正式站三圖各48/48、MOBA90/90、B1B43/43、B1C38/38、B1D27/27。

**新阻擋TD-GATE-CS-02：正式站補充原生Replay播放PRODUCT_FAIL（Confluence5/6、index12未推進、黑canvas），29組最後assert FAIL exit1。** 冷載入前置與產品根因未區分，不能豁免；該正式站腳本的返回／卸載及後續NOT_RUN。本機PASS不能冒充正式站。依Owner條件已停止修改、重測、Push、部署及回退；目前公開站仍為7cf1cebc，狀態DEPLOYED_SMOKE_FAIL_HOLD，等待Owner Review。

TD-GATE-CS-01的details前置已以原生UI補齊，本機三圖25/25證實，舊R2 HARNESS_FAIL完整保留。Android／低RAM／熱降頻NOT_RUN、CPU4×FAIL、2118MiB風險保持。舊main3e615157已備份至遠端backup/main-before-cs-map-v2-beta-20261108；Beta tag指向7cf1cebc，原34WIP、RC67f46145、Claude9afe58b2與三份文件祖先均保留。

完整報告：review/cs-integration-20261107/BETA_RELEASE_R3_REVIEW.md；R3驗收清單與Checkpoint同目錄；原始收據：C:\Users\ifikn\esmo-measure\cs-beta-release-20261108\release-r3。只讀盤點已完成，未刪資料；後續文件Checkpoint只存本機，不能充作新的產品PASS。

最小待辦：Owner決定後，先查正式UI是否載入就緒，再釐清播放未推進；保留原FAIL與同一斷言，補正式站三圖返回／卸載及最後assert。不得在本輪自行展開新功能或再次發布。

## 2026-11-08 CS Beta R4：Replay阻擋關閉，桌機Beta正式站驗收通過

正式站／origin/main維持 **7cf1cebc10915f096a256885388ecd8a7052e5f3**。TD-GATE-CS-02已釐清為補充Smoke漏等地圖首幀就緒：原生播放已開始，但Canvas仍hidden／畫面顯示準備中，播放時鐘依法等待presentationReady；同一正式站分頁資源就緒後由12推進14。未確認產品BUG，未改產品。原R3 PRODUCT_FAIL及本輪重現FAIL保留，不改收據。

只修Git外Smoke的真實UI就緒前置，保留原1.2秒推進及原生匯入／seek／返回／卸載要求；本機三圖合計 **38/38 PASS**、正式站三圖合計 **38/38 PASS**，三圖播放、暫停、返回原場、不重啟模擬、WebGL釋放／場景清空與Console／Network完成。正確SHA的最後 **29組assert PASS／exit0**；其他有效回歸收據由SHA Guard確認同版本、同環境、24小時內，未重跑大型矩陣或跨SHA沿用。

結論 **CONDITIONAL GO：僅Owner核准的桌機快速練習opt-in公開測試版**。不需Hotfix／回退，沒有新Push或部署；既有Actions42413502348 SUCCESS與正式首頁／11JS相符。Android／低RAM／實際熱降頻NOT_RUN，CPU4×FAIL、2118MiB峰值與自然容量3/4缺口仍保留，不宣稱全面Release Gate PASS。

最新報告：review/cs-integration-20261107/BETA_RELEASE_R4_REVIEW.md；R4驗收清單／Checkpoint及只讀清理提案同目錄。原34WIP與備份逐檔一致，RC／Claude工作區及三個文件祖先保留；沒有新增Worktree。證據與4個新測試Profile均保留，檔案在C:\Users\ifikn\esmo-measure\cs-beta-release-20261108\release-r4。本輪文件Checkpoint只存本機，與已部署／已驗證7cf1cebc分開。

桌機Beta正式站補證已完成；不需新產品Sprint。手機／低RAM／CPU4×與其他技術債留Owner另行安排，安全清理只提案、不執行。

## 2026-11-08 CS桌機Beta結案：獨立封存與安全清理

Owner確認CS Map v2桌機Beta已正式完成，**CONDITIONAL GO／桌機範圍結案**；正式部署仍為7cf1cebc10915f096a256885388ecd8a7052e5f3，限快速練習opt-in，不擴大聯賽／BO1／BO3地圖池。本輪不再開發CS功能，不改CS／MOBA／BP-9產品，不Push main／Deploy。

R4文件eb209b96已安全備份至獨立GitHub分支archive/cs-map-v2-beta-r4-20261108與checkpoint/cs-beta-release-20261108-r4-desktop-verified標籤，未上傳大型Profile／Replay／Heap或診斷原件。主幹保持7cf1cebc。原34WIP與備份、1009份R2／R3／R4必要證據、3個Replay Fixture及R4的4個Profile清理前後完整。

僅刪一個已驗證、未被使用、可重新下載的Node20 ZIP快取；C槽釋放28.88 MiB配置，D槽0。Node20解壓runtime與官方SHA／下載紀錄保留。110個註冊Worktree（CS相關52）全部保留；歷史工作樹、原始證據／Profile、共用node_modules、Claude／MOBA／BP-9工作區不動。

Android／低RAM／熱降頻仍NOT_RUN／未認證，CPU4×FAIL與2118MiB歷史峰值等風險不關閉；本次封存不代表全面Release Gate PASS。清理報告：review/cs-integration-20261107/ARCHIVE_CLEANUP_REVIEW_20261108.md，精確停點／遠端回讀見同目錄ARCHIVE_CLEANUP_CHECKPOINT.md及C:\Users\ifikn\esmo-measure\cs-beta-archive-cleanup-20261108\final-checkpoint.json。剩餘資料只提案，停Owner Review。

下一步僅Owner審核剩餘清理清單；Android、低RAM或新CS功能須另開明確授權任務，不自動接續。


## 2026-11-16 CS Competition Map Pool v1：Audit／介面提案，Owner Review

正式 main 即時回讀仍 7cf1cebc；起點 d2540e56。既有 BO1／BO3／Major／MatchSession 不重建。原創三圖沿用 legacy mapKey、靠 sceneVersion 區分，正式 session 的 Store／history／恢復與 AI fixture 投影需協調真實地圖身分；依 Owner 禁止跨權威修改的邊界，本輪只有設計，沒有產品候選或新圖正式流程 PASS。TD-CS-COMP-01：正式池 map identity 與 session snapshot 尚未定義；TD-CS-COMP-02：CS 賽事規格開頭尚未實作標記落後於現況。詳 docs/design/CS_Competition_Map_Pool_v1.md。Claude 現役 MOBA HEAD 77780df3 的未推送提交與 6 修改／2 未追蹤檔保護。BO1／BO3新圖、獎勵、Replay、恢復及公平性 NOT_RUN；未啟動舊流程冒充候選預覽。等待架構 owner 核定介面，維持正式池與舊存檔。未Push／Deploy／清理／新增Worktree。


## 2026-11-16 CS Professional Expansion：本機候選／新池驗收BLOCKED

分支 feature/cs-professional-expansion-20261116；產品候選110ee3a5，Phase1 4b04b1a5／Phase2 63834f1a／Phase3 e3f83c4a。新增武器任務鎖消耗端防護、真事件首殺轉換戰報、合法訓練案例、original-v1正式CS測試池及身分／layout快照。預設池不變、舊結果不migration；未修改MOBA／BP-9權威。新池Browser SHA Gate實際BLOCKED exit2（300秒supervisor），只確認選圖／恢復／場景參數，未完成真戰報，禁止整合發布。Node邊界、既有Veto／series、build、Progress／MOBA回歸與save bundle通過；BP-9容量壓力中止，不算PASS。TD-CS-PRO-01：原創池仍沿用legacy選圖評分與history分群，需競賽身分隔離／校準；TD-CS-PRO-02：新池真實BO1／BO3／獎勵／Replay／恢復／公平性未認證。真Android／低RAM／熱降頻NOT_RUN、CPU4×FAIL／2118MiB風險保留。完整狀態、16能力消費鏈、Before/After與續跑優先序：review/cs-professional-expansion-20261116/RESUME_CHECKPOINT.md。預覽 http://127.0.0.1:5189/ESMO-/；無公開tunnel。沒有push／deploy／新增worktree／清理歷史。停止受阻的新池放行工作，保留Owner Review候選；五階段並未全部完成。


## 2026-11-16 Original Competition Pool closure（本機候選）

延續4577c858。定位dev Worker被React Refresh注入window錯誤及工具未處理原生confirm；改用production preview5190並修工具，不跳過就緒。Replay真PRODUCT_FAIL（Three async compile讀已dispose材質）以可變整場景同步compile修正，原59/60保留、修後60/60。另補正式對手actors／隊名與凍結快照、原創vslegacy歷史分群，舊場次不migration。8隊Adapter／6項history分群通過；新正式對手Browser71/71：三圖BO1、BO3打滿三圖1:2真敗場、Replay及入史恢復。BP-9完整20季112/112；舊INTERRUPTED保留。Shader子測14/14但runner期待12/12造成shape FAIL，僅同步為14/14，未刪或放寬斷言。最後SHA Gate與戰鬥中reload／唯一fixture／交易斷言以本輪新收據為準；未推main／Deploy、不變正式預設池。細節review/cs-professional-expansion-20261116/POOL_CLOSURE.md。TD-CS-PRO-02場景阻擋已有明確根因及修正；最終驗收須以新Gate判定。TD-CS-PRO-01歷史分群已隔離，mapFit／style校準仍未認證。Android／低RAM／CPU4×及2118MiB風險保留。

### 2026-11-16 原創池最後畫面覆核補正

506357f7 已取得 Browser 82/82、BP-9 20季112/112、核心回歸與三項 Release Gate assert PASS；原BLOCKED／INTERRUPTED／FAIL全部保留。實際截圖另發現BO3順序籤仍查Legacy名稱，已改為查本場同一份maps，不改地圖選擇或賽果；新增三個原創名稱與排除Legacy名稱的Browser斷言。這項顯示修正建立新Checkpoint並重新驗SHA，舊506357f7收據不得沿用。最終SHA／原始輸出／結果見本輪final-label-*及final-label-assert證據，根目錄C:\Users\ifikn\esmo-measure\cs-professional-pool-closure-20261116。Owner入口5190；正式預設池、Android／低RAM、CPU4×及2118MiB風險邊界不變。

## 2026-11-16 CS Owner驗收支援與競技品質候選

接續e86ef026：原始5190預覽保持，新候選5191。原始名單14場真實聯賽10勝4敗、第1自然晉級Major；Browser準決賽0:2、新正式Replay25/25，後續季軍戰0:2、Major四場完成、CS第88天正常封季，MOBA不變。沒有棄權、補席位或注入勝負。

新實測發現Dune本場原生Replay解壓354,427,827 bytes超256MiB，原生PRODUCT_FAIL保留；只新增CS原創v3/v4無損tactical pool wire tag，完整7,061幀與Result／metadata一致，新wire200,635,538 bytes，可用原容量限制匯入。舊三圖逐幀往返及canonical Replay UI51/51／Input15/15通過；新tag需候選decoder，舊檔不改寫、不放寬上限。72場三圖／2seed／能力／隊伍／起始槽位基準完成：精準度命中與反應延遲有實際差異；Dune同能力T:CT回合28:72列警訊，不直接調勝率；角色與大樣本公平性尚未認證。

戰報→Training唯讀方案與可執行原型已備妥，使用既有analytics／calculateCourse，產生2份建議但未接玩家UI、不寫能力或Progress。詳review/cs-competitive-quality-20261116/RESUME_CHECKPOINT.md及docs/design/CS_戰報訓練實戰追蹤方案_v1.md。最後Checkpoint SHA與有效Gate以本輪final-*收據為準；原始證據C:\Users\ifikn\esmo-measure\cs-competitive-quality-20261116。沒有改共享Store／MOBA、正式預設池或舊歷史；不Push／Deploy／新增Worktree／清理WIP。Android／低RAM／CPU4×FAIL／2118MiB風險保留，停止Owner Review。

## 2026-11-16 CS Tactical Fairness & Coaching Loop v1（本機候選）

接續 aec4cb1。36場真實同actor初始攻守交換實驗：Dune CT回合70.21%，統一P250仍70.00%，另一既有攻點59.52%；只有2至4個配對seed，不是公平性認證。稀疏C4 trace顯示超時前折返／晚拾取，未鎖定路線、幾何或交接根因，因此不修改引擎、命中或勝率。

既有專業戰報新增「培養建議」，同地圖版本／layout／角色且playerId安全對應，使用同一analytics與calculateCourse。1至3項真數據建議→既有Training預選→玩家確認→世界日完成→既有growthLog→下一場真Worker消費能力；進行中場次／系列賽阻擋新訓練入口。沒有Store／Progress／SaveSlim／MOBA schema改動。Seelöwe走位78→79.1、地圖意識82.25→83.2，體力62→50；固定seed前後都落敗，不宣稱保證改善勝率。

提交前Browser30/30、邊界17/17、Training×Competition13/13與核心runner5/5；最終SHA Gate、正式三圖BO1／BO3及Replay以本輪final-*新收據為準，不跨SHA沿用。完整BP-9／SaveSlim壓力本輪NOT_RUN。Dune根因、真Android／低RAM／熱降頻、CPU4×FAIL與2118MiB風險保留。正式預設池不變，原WIP／Claude6修改2未追蹤保護，無Push／Deploy／新增Worktree。

詳細狀態、限制、原始HARNESS_FAIL與Owner步驟：review/cs-tactical-coaching-20261116/RESUME_CHECKPOINT.md。production preview5192；5190／5191保留。原始證據在C:\Users\ifikn\esmo-measure\cs-tactical-coaching-20261116。此輪完成後停止Owner Review。

## 2026-11-20 CS Tactical Fairness v2／Owner Review

產品7bc1ce1504df：修正拾回C4後進點路線被phase-transition覆寫，保留同目標合法路線游標；不改傷害、命中、情報、碰撞、Replay格式與正式預設池。補首頁CS歷史→真戰報→培養建議→既有Training入口。32場有限配對顯示Dune延誤下降，但剩餘CT優勢與Confluence修後方向未認證。Browser正式池81/81、培養31/31、歷史7/7、BP-9 Slim112/112／原子結算1464/1464、核心5/5與三圖Replay無損往返PASS；產品四項SHA Gate及assert PASS。原始PRODUCT_FAIL與工具FAIL保留，不跨SHA套用舊收據。

詳 review/cs-tactical-coaching-20261116/RESUME_CHECKPOINT.md 本日追加章，含Before/After、精確樣本、子行程收據與Owner步驟。TD-CS-QUAL-02仍OPEN；TD-CS-QUAL-04正常玩家入口已補齊，持久三場追蹤未實作。共享Store／Progress／MOBA、原34WIP與歷史證據不動。Claude現役HEAD觀察910792ac，main仍7cf1cebc；未Push／Deploy／新增Worktree。production preview5192保持；無HTTPS tunnel、真Android／低RAM／CPU4×及2118MiB風險保留。完成文件Checkpoint後停止Owner Review。


## 2026-11-20 CS RC UX／Integration Readiness（Owner Review）

新產品7a8a25fadac1：手機五分頁改為單列橫向滑動，useViewport判斷、44px觸控、唯一選取與尺寸變動自動揭露；桌機設計保留。檢查320／390／430px獎勵、長姓名與培養卡片。正常首頁→CS歷史→戰報→培養→Training→合法成長→下一場真Worker47/47，完整存檔重複確認逐值一致；正式池81/81、核心runner4/4與新SHA三項Gate／assert PASS。並行負載下曾46/47 PRODUCT_FAIL（320px縮放裁切），同SHA隔離47/47及獨立連續縮放14/14；原始FAIL保留，負載／渲染時序尚未完全歸因，Owner須覆核轉向，不能宣稱所有負載已認證。

相對c6cf4bb8，引擎／共享Store／Training公式／契約不變；Dune CT62～65%、Confluence小樣本CT39%風險維持，不重調勝率。本輪完整BP-9壓力NOT_RUN，前輪收據不冒充本輪；受影響Progress／Training／SaveBundle／Replay畫面新跑。main仍7cf1cebc，Claude現役910792ac及新未追蹤校準工具保護。唯一共同修改檔tools/verify.mjs，外部三方文字試合併無衝突，仍未驗真正整合SHA。

完整差異、失敗、截圖、受控整合／部署步驟：review/cs-rc-ux-20261120/RELEASE_READINESS.md。production preview http://127.0.0.1:5193/ESMO-/（舊5192保持），無HTTPS tunnel。正式預設池／原34WIP／Replay／Owner存檔不動；不Push main、不Deploy、不新增Worktree。真Android／低RAM／CPU4×FAIL與2118MiB風險保留。保存乾淨文件Checkpoint後停止Owner Review。


## 2026-11-20 CS × MOBA整合：來源未提交，停止於BLOCKED

本輪重核CS c70bfeca（產品7a8a25fa）、Claude910792ac、遠端main／共同祖先7cf1cebc；110個Worktree皆存在，23個有tracked差異，全部僅唯讀。Claude現役仍有6個Calibration Sprint未追蹤工具，包含新增cal_fit_belief_v24／cal_fit_success_v24。依Owner「有未完成或未提交開發先停止」規則，沒有建立Integration分支或真merge，不碰Claude成果。精確檔案／SHA／mtime、來源及影響清單見 review/cs-moba-integration-20261120/INTEGRATION_BLOCKED.md。

CS24個與MOBA17個src差異沒有共同路徑；唯一共同追蹤檔tools/verify.mjs的外部三方文字提案exit0，保留CS14/14與MOBAprovenance，但沒有套入工作區，不能當整合成功。整合MOBA／CS BO1／BO3／培養／Replay／存檔／BP-9／SaveSlim、320px並行及整合Release Gate全部NOT_RUN；舊PASS僅歷史。320px原PRODUCT_FAIL仍OPEN，隔離PASS不排除風險。

既有CS5193唯讀HTTP200，明確不是整合預覽。本輪沒有新產品、測試、服務或資料清理；WIP／Replay／正式存檔／預設池不變，不新增Worktree、不Push／Deploy。新池opt-in、競技公平性、Android／低RAM／CPU4×FAIL與2118MiB風險維持；不具備此次整合發布條件。等待Claude已提交且明確的來源交接後再重核。保存文件Checkpoint後停止Owner Review。


收尾補記（2026-11-20 12:49:32 UTC）：Claude HEAD仍910792ac，現役未提交工具由6增至7，新增pin_v13_baseline_v24.mjs；完整最新收據claude-final-status.json。整合仍BLOCKED，沒有合併或產品Gate，不把初查6檔當成最終數量。


## 2026-11-21 CS × MOBA正式本機整合候選（Owner Review）

Claude交接0b577dab（成果47914b16）與CS e0bd5614來源乾淨，11支工具已提交，前輪來源未提交BLOCKED已解決但原紀錄保留。既有Codex工作區分支integration/cs-moba-20261121正常合併為7b5199cb，兩邊完整parent保留、0衝突；產品00ab310906ae5c89c262c4f451b00d18c1b45b00。verify同時保留MOBA provenance／resume／dry-run／trust-legacy-state與CS14/14；未改MOBA或CS戰鬥平衡／旗標。

S2 T13b／Preflight P5／Career-Parity C3原始54/55、4/5、5/6 FAIL均保存；只將全src相等假設改為73支MOBA語意與所有非明確24個CS路徑的保護，仍用原基準，12項正反例PASS，不改門檻／指紋。適配後55/55、5/5、6/6，v23 69237cce78edf2be／v24 9727c0b4ae8beb3d不變。整合MOBA runner14/14、正常MOBA Browser9/9、CS正式三圖BO1／BO3 81/81、培養閉環與MOBA並行47/47、額外有界並行縮放14/14、BP-9原子1464/1464、SaveSlim20季112/112、舊三圖Replay與production build及七項新SHA Gate／assert全部PASS。

完整來源／處置／收據／截圖與限制：review/cs-moba-integration-20261121/INTEGRATION_RESULT.md；原始資料 C:\Users\ifikn\esmo-measure\cs-moba-integration-20261121。整合production preview http://127.0.0.1:5194/ESMO-/ 。四個正式MOBA旗標false、Sprint2／A～D未實作、CS池opt-in／正式預設不變。320px並行補證PASS但原偶發FAIL不抹除；Android／低RAM／CPU4×FAIL／2118MiB及既有公平性風險維持。桌機技術候選可Owner Review，正式發布仍須Owner核准與新main／正式站驗收；不Push／Deploy／force／新增Worktree／清理原WIP。保存文件Checkpoint後停止。

## 2026-11-25　C1＋C2 Release Blocker Closure（進行中）

- 從 `9f4902a3` 開 `release/c1c2-closure-20261125`。main 既有的兩條 Gate 紅燈（TD-59、TD-60）已處理（只改測試定位＋行為回歸，`017470e7`）。
- 剩下：P2v2 正式重新驗證（事前登記已提交）、`match_golden_v21a` 40 案待 Owner 決定、最終候選 SHA 的完整 Release Readiness。v26 仍未啟用；不開始 Sprint 2B。

## 2026-11-25　C1＋C2 Release Blocker Closure　結果

- 最終候選 `a76e9d08e21c28ce940ffba9b14a27167b3ecc22`（`release/c1c2-closure-20261125`）。`src/` 相對 `9f4902a3` 零變更；v25／v26 旗標仍 `false`。未 Push、未 Deploy、未 Merge。
- 綁定最終 SHA 的 Release Gate：moba、det、platform、production、active（含 experience26 29/29、stats28 21/21、兩支 closure 回歸）、P1（v24 +3.20%、v20 +3.04%）、**P2v2 PASS 11/11**、四引擎（三引擎各 80/80、H8 9/9）、瀏覽器（MOBA 桌機／390、CS 81/81、教練、縮放、Tactic grid 窄寬度）全部 **PASS**。
- 舊 P2 FAIL（`9f4902a3`）永久保留；TD-59、TD-60 已處理（只改測試定位＋行為回歸，含反向測試）。
- **仍是 FAIL**：`check_match_golden_v21a` 97/137（與 3a-B 已登記的 40 案逐案相同）。待 Owner 決定處置；在此之前**不是 Release GO**，只能條件式整合。
- 結果與證據：`review/c1c2-release-closure-20261125/Closure_結果.md`。

## 2026-11-25　C1＋C2 Closure：match_golden_v21a 版本化處置（Owner 核准選項 2）

- 分支 `release/c1c2-closure-20261125`。只改測試與文件，`src/` 零變更，v20～v26 指紋不變，正式旗標不動。
- `check_match_golden_v21a` 新增 V 段：旗標關閉時 3a-B 登記的 40 案改與 main `053fd582` 基準的版本化預期四欄全比（三項獨立證據、內容雜湊釘死、5 組反向測試）⇒ 146/146 PASS。原 fixture、指紋、K 段、所有歷史收據保留。
- 新工具 `tools/capture_golden_v21a_flagsoff.mjs`；新 fixture `tools/fixtures/match_golden_v21a_flagsoff_v20.json`；說明 `review/c1c2-release-closure-20261125/Golden_v21a_版本化處置.md`。
- 仍開放：TD-61（v21 開啟時的 Golden 未驗證，v21 重啟時在 `career.v21` 重錄）。v26 仍未啟用；TD-TAC-65 監看。
- 最終 Release Gate 綁定包含本節的 commit；結果與收據清單放在 repo 外 `C:\Users\ifikn\esmo-measure\c1c2-golden-v21a-flagsoff-20261125\`（不再追加文件 commit，避免產生沒有收據的新 SHA）。


## 2026-11-25　C1＋C2 最終技術驗收：Owner 接受，等待正式發布核准

- 已驗證候選 `93655403`：全部 Release Gate PASS（v21a 146/146、四引擎三引擎各 80/80、P1、MOBA／CS 瀏覽器）。P2v2 只綁 `a76e9d08`，沿用需 Owner 裁定。報告：`review/c1c2-release-closure-20261125/Release_Readiness_93655403.md`。
- 版本路線：v25（det.v1）保留為歷史版本；v26（det.v2）是後續主要候選；正式旗標全部維持 `false`，啟用需另行核准。
- 下一步（需 Owner）：決定發布 SHA 與 P2v2 處置 → 正式發布核准 → Push／Deploy → 新 main 與正式站驗收。之後才排 TD-61（v21 Golden）、TD-TAC-65、真實裝置與低階裝置驗證。不自動開始新 Sprint。

## 2026-11-26　C1＋C2 已發布：下一階段建議（待 Owner 決定，不自動開始）

C1＋C2 已發布為正式 main `93655403`，並結案。決定性數學 v26 已經在正式 bundle 裡，但旗標關閉。建議順序：

1. **真實裝置與低階裝置驗證**（短，不改產品）。目前只有桌機 Chrome 模擬的 390；Android、iOS Safari、低 RAM、CPU 4× 都沒有實測。這是之後任何「啟用」決策的前提。
2. **v26 啟用評估 Sprint**（產品決策）。v26 會改變比賽結果，是新版規則集。要先處理：
   - 新舊規則集並存與存檔版本（career 版本鍵）
   - Golden 重錄
   - 平衡統計：用新 seeds 紅藍複驗
   - 四引擎在真實裝置上的抽驗
   - 灰度或旗標策略
   
   產出啟用與否的建議，不直接開旗標。
3. **TD-62 工具 Sprint**（發布流程）：`docs-carry` 收據、部署 `paths-ignore`、CI 改用 `npm ci`。可以和 1 並行，因為它不碰 `src/`。
4. **玩法線**：v26 決定之後，再在 Sprint 2B（3～4 人編隊、護送、救援）和 v21 Tactical Director 重啟（需同時處理 TD-61）之間選一條。兩者都會疊在 v26 的決定性核心上，所以排在 2 之後。

不建議現在直接開 Sprint 2B。原因：v26 是否啟用會改變所有玩法 Golden，先做玩法會讓 Golden 和平衡要重做兩次。

## 2026-11-26　Release Engineering S1 之後的下一步（待 Owner）

1. **整合 Release Engineering S1**（工具與 CI）。在最終 SHA 上直接跑：自我測試、6 支新套件、1 支 browser gate、production build（加 `--record-bundle`）。push 後第一次 CI 要確認：decide、`npm ci`、整棵樹檢查、`DIST_HASH`，以及正式站 581/581 不變。
2. **MOBA 產品線**（順序不變）：
   - 先在真實裝置和低階裝置上驗證。
   - 再做 v26 啟用評估 Sprint：存檔版本、Golden 重錄、新 seeds 紅藍複驗、真機抽驗、旗標策略。
   - 最後在 Sprint 2B 和 v21 重啟之間二選一。
   
   有了 checkpoint，v26 評估裡的長批次可以安全續跑；之後的發布文件 commit 也可以用 docs-carry。
3. 收據效期分級（`review/release-engineering-s1/06_收據效期分類方案.md`）由 Owner 決定，採用的話需要另開一輪工具 Sprint。

## 2026-11-26　Release Engineering S1.1 之後的順序

1. Owner 核准後推送 `ci-dryrun/s1.1`（只跑 `ci-dryrun.yml`，不部署），確認 decide、`npm ci`、整棵依賴樹（Linux）、`DIST_HASH`、部署前比對 581 相同。
2. 通過後才整合到 main：重新 `resolve-main`，在最終 SHA 直接跑 Gate（這次改的是驗收工具本身，不能用 docs-carry）。
3. 整合後第一次部署：在 Actions 頁面確認三個 job 與比對步驟；部署後正式站仍是同一份 581 檔。
4. MOBA 開發建議不變：真實裝置與低階裝置驗證 → v26 啟用評估 → 在 Sprint 2B 與 v21 重啟之間選一個。v26 評估的長批次可以用新的 checkpoint 續跑；四引擎用 `tools/c1/run_crossengine_checkpoint_v2.mjs`。

## 2026-11-26　Release Engineering 結案後的順序

Release Engineering（S1＋S1.1＋Final Integration）已正式發布並結案：main `4d981b65`，deployment 8086652492，bundle 581 檔不變。

1. **MOBA v26 Readiness**（順序不變）：
   - 真實裝置與低階裝置驗證
   - v26 啟用評估 Sprint：存檔版本、Golden 重錄、新 seeds 紅藍複驗、四引擎（`tools/c1/run_crossengine_checkpoint_v2.mjs` 可續跑）、P2v2、真機抽驗、旗標策略
   - 在 Sprint 2B 與 v21 重啟之間二選一
2. **下一輪工具 Sprint（不急）**：TD-69～73。都是 fail-safe，排在產品線之後即可。
3. 之後每次發布：smoke 一律在新部署上直接重跑；純文件 commit 走 docs-carry。

## 2026-11-27　MOBA v26 Readiness 之後的順序

MOBA v26 Readiness 已在本機完成：分支 `feature/moba-v26-readiness`，沒有 push。結論是**技術尚未就緒、正式啟用 NO-GO**。

- 已證明：
  - 決定性：四引擎 80/80、整場流程 9/9、裝置頁 5/5、Golden 逐 tick 重現；
  - 紅藍沒有惡化。
- 還沒有：
  - 效能：F1 快速完成 ×1.23；
  - v21～v24 產品驗收；
  - 真機；
  - TD-TAC-68；
  - 回退演練。

1. **Sprint 2A Recovery**（建議第一，需 Owner 新決定）：
   - 在 career.v26 上重做 v24 自適應戰術執行的產品驗收；
   - 契約內含每 tick 效能預算（v22～v24 層 ×1.28 是 F1 FAIL 的主因）、新 seeds 紅藍複驗、det.v2 幾何預熱。
2. **v21 重啟**（第二）：TD-61 Golden 重錄、AI 教練難度曲線的產品判斷。若 Owner 要大幅改 Director 行為，改排第一。
3. **Sprint 2B**（第三）：疊在 v24 戰術執行上，等該層通過驗收再做。
4. **v26 啟用前的技術項**：可以併入 1 或另開工具 Sprint。
   - TD-TAC-68（指紋會變，要重新登記）
   - det.v2 幾何預熱或固定幾何
   - TD-74、TD-75
   - 回退演練
   - Release Gate 預期更新
5. **真機**：Owner 照 `review/moba-v26-readiness/05_手機測試方式.md` 測，任何時候都可以，不阻擋上面各項。

## 2026-12-01　Sprint 2A Recovery 結案之後的順序

Sprint 2A Recovery 以 NOT_ELIGIBLE 結案（`review/sprint2a-recovery/07_結案報告.md`）：入侵候選的收益被自家營地的損失抵掉，v27 NO-GO。

1. **Owner 決定是否整合第 0 階段的回退守門**（先做提示條瀏覽器實測）。這是本 Sprint 唯一對產品有作用的改動。
2. **效能**：要正式結論就另外核准「只做效能的 F″」（v27＝骨架＋效能）。
3. **戰術**：新研究輪需新契約，設計先處理 TD-TAC-70。在那之前，Sprint 2B 繼續暫緩。
4. **v21 重啟**：不受本次結果影響，可以排在 2、3 之前。
5. **Codex Product Experience 整合**：依 `review/sprint2a-recovery/06_跨模型整合風險.md` 的清單；後進的一方重跑對方全部 Gate。
6. 真機：任何時候都可以。

## 2026-12-02　MOBA Foundation Recovery 之後的順序

1. **Owner Review 本機整合候選**。基礎工程可以先整合；整合前用 Release Gate 釘 Target SHA，重跑候選 gate 批次。
2. **Codex Product Experience 整合**：依 `review/foundation-recovery/02_Codex交叉核對.md` §3 重驗。後進的一方重跑對方全部 Gate，瀏覽器效能整合後重量。
3. **效能**：v27＝骨架＋效能，效能驗收未達標（PB-2）。要不要另開新的效能輪由 Owner 決定。若要開，優先處理選角期間預熱的 long task，PB-2 第二。
4. **戰術**：新研究輪需要新契約，設計前先處理 TD-TAC-70。Sprint 2B 與 C3 繼續暫緩。
5. **v21 重啟**：不受影響。
6. 真機：任何時候都可以。

## 2026-12-02　Foundation 整合後的順序（建議，待 Owner 核准）

1. Owner 審 Foundation Release Readiness → 核准後 push（fast-forward 到 main，不需要 merge commit）。
2. Codex Product Experience 在新的 main 上 rebase：6 份交接文件兩邊的節都保留，然後依 `02_Codex交叉核對.md` §3 重驗。
3. Codex 整合後，才開下一個效能輪：先 TD-TAC-73（去掉重複的地形建造 → Web Worker），並重新量 F″ 的瀏覽器矩陣。
4. 戰術研究、Sprint 2B、C3 繼續暫緩。

## 2026-12-05　Tactical Director Recovery 之後的順序（建議，待 Owner 核准）

v28 戰術候選 NO-GO（G10 FAIL＋F2 的 G-AC2 C5）。正式啟用仍受 v26 效能、v27 PB-2 等繼承阻擋。建議順序：

1. **Owner 決定 G10 與 C5**（`review/tactical-director-recovery/06_結案報告.html` §6）。若核准：
   - 先修 C5（一行、新指紋）；
   - 把 G10 重新定義為「只算真的套用」並重新登記；
   - 在新的正式 seeds 上只重量 G 類與 K 類；
   - 再跑一次 F2。
2. 要不要把**復活修正**與**賽後團隊決策回顧**拆成獨立候選、不含 v19push。這兩項在 F1／F2 都沒有問題，只是綁在 v28 上。
3. 工具債（不動 src）：
   - 寫死版本的 Gate 改成通用寫法（TD-77）；
   - 登記 `tactic_replication_3a` 為已知紅（TD-78）；
   - 四引擎工具可指定版本（TD-79）。
   - 依本輪規則不擴大 Release Engineering 工具，要等 Owner 排。
4. td.v1：擱置。要重做的話，另寫契約，重新設計估值模型（離開野區的成本與 gank 收益的比例）。
5. 不變：不開 C3、不開第四輪入侵研究、不開 Sprint 2B，等 Owner 指示。

## 2026-12-06　Modular Feature Recovery 之後的順序（建議，待 Owner 核准）

拆開之後，B、D 是可以單獨發布的候選，A 修正成立但紅藍未判定，C 只有研究價值。建議順序：

1. **B 回顧＋D 教練**：Owner 看過預覽後決定要不要發布。這兩項都不改比賽，也不依賴 v21～v27。發布前補一次「只開 B／D 旗標、不開 A」的瀏覽器流程（本輪是三個一起開）。
2. **A 復活**：先由 Owner 決定冷卻重置（②）與狀態殘留（③）（`03_Codex交接_技能死亡復活契約_v29.md` §5）。
   - 只採 ③ 或兩者都採 ⇒ 開新版本、新 seeds 重量 K1／K2／K3，並把 K4 加到約 372 seeds／cell；
   - 都不改 ⇒ 只補 K4 加量（約 6,000 場，約 2.5 小時）再判定。
3. **C 推進承諾**：維持研究狀態。要正式化，前提是 v21～v27 鏈本身能發布（v26 效能、v27 PB-2 等繼承阻擋）。
4. 工具債：TD-79 正式四引擎（80 項）、TD-83 runner 格式正則。不動 src。
5. 不變：不開 C3、不開新入侵研究、不開 Sprint 2B；td.v1 擱置。
## 2026-12-06　Roadmap：MOBA Product Release & Hero Lifecycle Recovery

1. **Phase 1（進行中）**：B／D 正式發布（Release Gate → push → Pages → Production Smoke）。
2. **Phase 2（Phase 1 成功後）**：復活技能正式候選——新 heroRevive 層版本：不重置冷卻、清除上一個生命週期的負面狀態；K4 紅藍公平正式量測（±8pp）、K5 逐英雄逐方；純 v20 四引擎對照。不 push、不 deploy、不開正式旗標。
3. **Phase 3**：C 推進承諾維持 ELIGIBLE（career.v29p 與證據保留，不重跑、不啟用 v27 鏈）；td.v1 維持 NOT_ELIGIBLE。
- 不開：新的入侵研究、Gank 估值、Sprint 2B、大型工具研究、C3。
## 2026-12-06　Roadmap：Product Release & Hero Lifecycle Recovery 結束之後

1. **Phase 1 完成**：B／D 已發布（main `fe211c53`）。
2. **Phase 2 完成（PARTIAL）**：復活 v2（`moba-sim.v30`）。下一步由 Owner 擇一：
   - 接受現況，另開「復活 v2 發布 Phase」：選擇性整合、只開 `mobaHeroReviveV30`、Release Gate、Pages、Production Smoke；
   - 先事前登記一次只量聖光的 K4（約 656 seeds、5,250 場、約 1 小時 40 分，需放寬 6,000 場上限，用新種子）；
   - 維持不開。
3. **Phase 3 完成**：C 維持 ELIGIBLE、td.v1 維持 NOT_ELIGIBLE，都不動。
4. 不變：不開新的入侵研究、Gank 估值、Sprint 2B、大型工具研究、C3。


### Hero Revive v2 Final Release（2026-12-06 更新）

1. 已完成：聖光 K4 獨立補量 PASS、Career 施放率 PASS、TD-85 三引擎 batch PASS、TD-86。
2. 卡住：TD-85 真實玩家 UI 流程（U3／U5 條文與瞬間復活衝突）。等 Owner 選 A／B／C（`review/product-release-hero-lifecycle/08_Final_Release_執行紀錄.md` 第 4 節）。
3. A 核准後的順序：補登記修正案 → 重跑 9 支 → 旗標 probe 第二輪 → 發布 commit → Release Gate → push → Pages → Production Smoke。
4. 不變：C ELIGIBLE、td.v1 NOT_ELIGIBLE、不開 Sprint 2B。


### Hero Revive v2 Final Release（2026-12-07 更新）

1. 已完成：
   - TD-88：HUD／Replay 復活提示。
   - TD-85：修正案 07-A1～07-A3，judge 4/4 PASS。
   - 旗標 probe 三輪。
   - TD-87：評估後不阻擋發布。
2. 進行中：發布 commit → Release Gate（約 6～7 小時）→ assert → fast-forward push main → Pages → Production Smoke → 停在 Owner Review。
3. 之後的技術債：
   - TD-89：WebKit 記憶體成長，要另外追查是不是 3D 直播本身的問題；
   - TD-87：讓沒有戰術的 setup 也帶復活層，屬於共享契約的變更，要另外排。
4. 不變：C 維持 ELIGIBLE、td.v1 維持 NOT_ELIGIBLE；不開 Sprint 2B，不開新戰術研究。
