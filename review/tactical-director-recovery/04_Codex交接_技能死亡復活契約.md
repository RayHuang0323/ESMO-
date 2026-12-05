# Codex 交接：技能／死亡／復活／狀態／Replay 共用契約（MOBA Tactical Director Recovery Phase 4）

- 日期：2026-12-05
- 來源 worktree：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-tactical-director-recovery`（分支 `feature/moba-tactical-director-recovery`）
- 本輪對 Codex 工作區**只讀**：沒有修改 Codex 的分支、百英雄資料、英雄 GLB、動畫、美術或 VFX。
- 狀態：本機候選（moba-sim.v28，旗標 `mobaTeamDecisionV28` 預設關閉）。未 push、未部署。

## 1. 根因：復活技能在正式版從來不會施放

`revive-target` 機制（`shengguang:R` 聖光復活、`shiguang:E` 時光回溯）挑選目標的條件是：

```js
this.players.filter((q) => q.dead && q.side === p.side && q.deathAt != null && this.t - q.deathAt <= rule.reviveWindow)
```

但 `_resolveKill` 從來不寫 `deathAt`。結果 `q.deathAt != null` 永遠為假，所以 v20～v27 的每一場都不會施放這兩招。技能說明寫著有，比賽裡卻永遠不會發生。這不是數值問題，是資料流斷了一截。

### 1.1 Codex 工作區有同一個缺口（2026-12-05 唯讀確認）

`D:\ESMO-local-qa\hero-combat-integration-v1\src\LogicEngine.js`：

- 第 2165～2167 行用 `q.deathAt` 挑復活目標，條件與主幹相同。
- 這個檔案寫 `deathAt` 的地方只有野怪（4837 行）與地圖物件（5008 行），英雄陣亡時沒寫。

所以那棵樹的復活技能同樣不會施放。

另外要注意：`deathAt` 這個名字已經用在野怪與地圖物件上，Replay／地圖轉接器（`mobaRuntimeMapAdapter.js:226/243`）讀的是那兩種實體的欄位。英雄的 `deathAt` 是另一個實體上的同名欄位，兩者互不影響，但搜尋時容易混淆。

## 2. 本輪的修法（只在新版本生效）

修法採用新的規則集層 `heroRevive: "v1"`，只有 `career.v28`／`balanceTool.v28` 有這一層。v20～v27 一行行為都沒變，歷史 Golden 逐 tick 相同（證據見 §6）。

| 位置 | 有這一層時 | 沒有這一層時（v20～v27） |
|---|---|---|
| `configureMatch` | 每位英雄 `deathAt = null` | 不建立這個欄位（`stateDigest` 看不到它） |
| `_resolveKill` | `foe.deathAt = this.t` | 不寫 |
| 自然重生 | `deathAt = null` | 不寫 |
| 復活選目標 | 另外要求「施放者到陣亡位置 ≤ `rule.range`」；缺 `range` 視為設定錯誤，不施放 | 原樣（因為沒有 `deathAt`，所以永遠不施放） |

選目標的規則照原碼：最近陣亡的優先，同時陣亡時依 id 排序（決定性）。

## 3. 給 Codex 的共用契約（百英雄分支接手時請照這份）

1. **陣亡時間只有一個寫入點**：`_resolveKill`。技能、塔、野怪、小兵造成的死亡最後都要經過它。不要在技能程式碼裡另外寫 `deathAt`。
2. **復活窗以秒計**：`reviveWindow`，量的是 `this.t - deathAt`，邊界包含（`<=`）。
3. **復活距離是必填**：`range` 量的是施放者到陣亡位置。缺 `range` 的復活技能一律不施放，不能變成「全圖都能復活」。
4. **復活後的狀態**（目前引擎的行為，Codex 若要改請另開版本）：
   - `dead = false`、`respawn = 0`。
   - `hp = max(1, maxHp × reviveHpRatio)`。
   - `deathAt = null`。
   - 狀態設為「回線」。
   - `heroSkillReadyAt = {}`，也就是被復活者的技能冷卻全部重置。**這一點是否合理請 Codex／設計確認**，本輪沒有更動。
5. **新欄位一律掛在新層底下**：`stateDigest` 會走過引擎的每個可列舉欄位，所以新欄位只能在該層開啟時才建立，否則會改到所有舊版本的 Golden。
6. **Replay**：每一格記 `[x, y, hp, dead, k, d, a, gold, lv]`。復活就是同一位英雄的 `dead` 從 1 變 0，不需要新欄位。復活特效走既有的 `pushFx`（`ability: hero:<slot>`、`skillId`、`targetId`）。
7. **狀態效果**：復活目前**不會**清除陣亡前身上的控制、沉默、持續傷害。陣亡期間這些效果本來就不會作用，但到期時間可能還沒過。若百英雄分支有長時間效果，請確認復活後不會殘留（本輪未驗證，列為風險）。

## 4. 給 Codex 的檢查清單

- [ ] 百英雄分支裡所有 `mechanic: 'revive-target'` 的技能都有 `range` 與 `reviveWindow`。
- [ ] 沒有任何技能自己寫 `deathAt`。
- [ ] 若百英雄分支要沿用這個修法，請以 `heroRevive` 層為準，不要直接在 v27 以前的規則集打開。
- [ ] 第 3 點第 4 項的冷卻重置、第 7 項的狀態殘留，請設計決定後再改。

## 5. 未做的事

- 沒有調整任何復活數值（範圍、窗口、血量比例、冷卻）。
- 沒有新增復活的 AI 判斷：照原碼「可施放就施放」。
- 沒有動 VFX 或動畫。

## 6. 證據

| 檢查 | 結果 |
|---|---|
| `node tools/tdr/check_hero_revive_v28.mjs`（陣亡時間、自然重生、層關閉時不建欄位、範圍內外、窗口內外、邊界、排序、缺 range） | 11/11 PASS |
| `node tools/tdr/check_replay_v28.mjs`（Replay `dead` 1→0、層關閉時維持 1、frame 形狀不變、BattleResult 欄位） | 5/5 PASS |
| `node tools/tdr/check_td_measure.mjs` M3（D 臂＝沒有 heroRevive 層的同一份 setup，逐 tick 相同） | PASS |
| `node tools/s2ar/golden_hist.mjs --check`（v20／v24 歷史 Golden） | 27/27 PASS |
| 正式量測的施放次數（每場 ≥ 0.5 次） | 見 `03_執行紀錄.md` 的 K 項 |

## 7. 正式量測結果（2026-12-05，F1／F2）

- F1（80 個正式 seeds，有復活英雄的固定陣容）：
  - 每場施放 B 臂 **1.337**，CI [1.075, 1.613]；C 臂（沒有團隊決策層）相同；D 臂（heroRevive 關閉）**0**。
  - 契約的門檻（≥ 0.5；關閉時 0）都達到。
  - 有無 heroRevive 的藍方勝率差 +0.012，CI [−0.100, 0.125]，依 §11-1 只報告。
- F2：`check_hero_revive_v28` 11/11、`check_replay_v28` 5/5；在 v28 預覽上真的打一場、開 Replay，都正常。
- v28 整體是 NO-GO（推進承諾的 G10，以及 F2 的 G-AC2 C5），**跟復活修正無關**。復活修正本身沒有任何紅燈，但它目前只存在於 v28 規則集裡，所以還沒有發布。
- **對 Codex 的意思**：根因與修法（陣亡時寫 `deathAt`；選擇條件要看復活窗口與距離）已經用正式量測證實有效。你的工作區（`D:\ESMO-local-qa\hero-combat-integration-v1\src\LogicEngine.js:2165`）整合時照第 3、4 節處理即可。要用哪一邊的實作由 Owner 決定，不要兩邊各修一次。
