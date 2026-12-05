# Codex 交接：技能／死亡／復活／狀態／Replay 共用契約（v29 版，MOBA Modular Feature Recovery 線 A）

- 日期：2026-12-05
- 取代：`review/tactical-director-recovery/04_Codex交接_技能死亡復活契約.md`（TDR v28 版，保留為歷史，不再更新）
- 來源 worktree：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-modular-feature-recovery`（分支 `feature/moba-modular-feature-recovery`）
- **單一整合來源**：本分支的修正（`heroRevive "v1"` 層，規則集 `career.v29`／`balanceTool.v29`）。Codex 工作區**不要另外修一次**。
- 本輪對 Codex 工作區只讀：`D:\ESMO-local-qa\hero-combat-integration-v1`（HEAD f5267e86，2026-12-03；有未提交的呈現層改動）沒有被修改。
- 狀態：本機候選，旗標 `mobaHeroReviveV29` 預設關閉。未 push、未部署。

## 1. 根因（與 v28 版相同）

`revive-target`（`shengguang:R` 聖光復活、`shiguang:E` 時光回溯）挑選目標時要求 `q.deathAt != null`，但英雄陣亡時從來不寫 `deathAt` ⇒ 正式版 v20～v27 每一場都不會施放這兩招。

Codex 工作區同樣有這個缺口（2026-12-05 再次唯讀確認）：`src/LogicEngine.js:2165-2167` 用 `deathAt` 挑目標，但英雄陣亡時沒寫；寫 `deathAt` 的只有野怪（:4837）與地圖物件（:5008）。`:2387` 的 `foe.deathAt = null` 是復活分支，同樣到不了。

## 2. v29 的修法（只在 `heroRevive` 層開啟時生效）

| 位置（本分支 `src/LogicEngine.js`） | 有這一層時 | 沒有這一層時（v20～v27） |
|---|---|---|
| `configureMatch`（:561） | 每位英雄 `deathAt = null` | 不建立這個欄位（`stateDigest` 看不到它） |
| `_resolveKill`（:5556） | `foe.deathAt = this.t` | 不寫 |
| 自然重生（:7115） | `deathAt = null` | 不寫 |
| 選目標（:2249-2253） | 另外要求「施放者到陣亡位置 ≤ `rule.range`」；缺 `range` ⇒ 不施放 | 原樣（沒有 `deathAt` ⇒ 永遠不施放） |
| **施放迴圈（:2388，v29 新增）** | 目標在同一個 tick 已被另一位施放者救回 ⇒ 這一次**不施放**：不進冷卻、不重設目標血量與冷卻 | 不適用 |

選目標規則照原碼：最近陣亡的優先，同時陣亡依 id 排序（決定性）。

### 2.1 同 tick 防重（v28 版沒有）

同一 tick 兩位復活者（例如雙方各一的情況不會發生，但同隊有兩位復活英雄時會）選到同一位目標時，v28 會施放兩次：第二次把剛復活的人血量再設一次、冷卻再清一次，而且第二位施放者白白進冷卻。v29 在施放迴圈裡跳過已經不是陣亡狀態的目標。

證據：`node tools/mfr/check_hero_revive_v29.mjs` 的 R11（正式 v29：同 tick 只施放 1 次）與 R11b（工具暫時產生、只拿掉這一行的突變引擎：同 tick 施放 2 次）。突變檔在 finally 刪除。

## 3. 共用契約（百英雄分支接手時請照這份）

1. **陣亡時間只有一個寫入點**：`_resolveKill`。技能、塔、野怪、小兵造成的死亡最後都要經過它。技能程式碼不得自己寫 `deathAt`。
2. **復活窗以秒計**：`reviveWindow`，量 `this.t − deathAt`，邊界包含（`<=`）。
3. **復活距離必填**：`range` 量施放者到陣亡位置；缺 `range` 一律不施放（不能變成全圖復活）。
4. **同 tick 防重**：施放前目標必須仍是陣亡狀態（§2.1）。
5. **復活後的狀態**（目前行為；要改請另開版本，見 §5）：`dead = false`、`respawn = 0`、`hp = max(1, maxHp × reviveHpRatio)`、`deathAt = null`、狀態「回線」、`heroSkillReadyAt = {}`（**被復活者所有技能冷卻歸零**）、**不清除陣亡前的狀態效果**。
6. **新欄位一律掛在新層底下**：`stateDigest` 走過引擎每個可列舉欄位，所以新欄位只能在該層開啟時建立，否則會改到舊版本的 Golden。
7. **Replay**：每格 `[x, y, hp, dead, k, d, a, gold, lv]`；復活＝同一位英雄 `dead` 1→0，不需要新欄位。特效走既有 `pushFx`。
8. **`deathAt` 同名欄位**：野怪與地圖物件也有 `deathAt`（Replay／地圖轉接器 `mobaRuntimeMapAdapter.js` 讀的是那兩種），與英雄的欄位互不影響，搜尋時別混淆。

## 4. 檢查清單（給 Codex）

- [ ] 百英雄分支所有 `mechanic: 'revive-target'` 技能都有 `range` 與 `reviveWindow`。
- [ ] 沒有任何技能自己寫 `deathAt`。
- [ ] 沿用本修法時以 `heroRevive` 層為準，不要在既有規則集直接打開。
- [ ] 若有兩位以上復活英雄可能同隊，確認施放迴圈有 §2.1 的防重。
- [ ] §5 的冷卻重置與狀態殘留，等 Owner／設計決定後才改，且要開新版本。

## 5. 冷卻重置與狀態殘留：契約建議（只提建議，本輪不改）

依正式量測 K3 的數字填寫（見 `02_執行紀錄.md` 線 A 一節與結案報告）。選項：

| 選項 | 內容 | 影響 |
|---|---|---|
| ① 維持現狀 | 復活後冷卻全部歸零、狀態效果不清 | 量測見 K3；不需要改版本 |
| ② 不重置冷卻 | `heroSkillReadyAt` 保留陣亡前的值 | 復活者回場後不能立刻放大招；需開新版本並重測 |
| ③ 只清負面狀態 | 復活時清除控制／沉默／持續傷害等負面效果的到期時間 | 避免「一復活就被殘留控制定住」；需開新版本並重測 |

建議與數據見結案報告；**決定權在 Owner**。

## 6. 未做的事

- 沒有調整任何復活數值（範圍、窗口、血量比例、冷卻）。
- 沒有新增復活的 AI 判斷：照原碼「可施放就施放」。
- 沒有動 VFX、動畫、英雄 GLB 或百英雄資料。

## 7. 證據

正式量測結果（K1～K7）見 `review/modular-feature-recovery/02_執行紀錄.md` 與結案報告；本節在 F1／F2 完成後補上數字。
