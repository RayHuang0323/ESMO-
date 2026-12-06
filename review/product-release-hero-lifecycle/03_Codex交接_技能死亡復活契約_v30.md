# Codex 交接：技能／死亡／復活／狀態／Replay 共用契約（v30 版，Hero Revive v2）

- 日期：2026-12-06
- 取代：`review/modular-feature-recovery/03_Codex交接_技能死亡復活契約_v29.md`。v29 版保留為歷史，不再更新，它描述的 v1 行為仍然有效。
- 來源 worktree：`D:\OneDrive\文件\GitHub\ESMO\.sprints\moba-hero-revive-v2`
- 分支：`feature/moba-hero-revive-v2`
- 程式候選：F0 df0f37fb。
- **單一整合來源**：本分支的 `heroRevive "v2"` 層，規則集 `career.v30`／`balanceTool.v30`。Codex 工作區**不要另外實作一次**。
- 本輪對 Codex 工作區 `D:\ESMO-local-qa\hero-combat-integration-v1` 只讀，沒有修改。GLB、動畫、VFX、技能美術都沒動。
- 狀態：本機候選，旗標 `mobaHeroReviveV30` 預設關閉。未 push、未部署。

## 1. 版本關係

| 層值 | 規則集 | 模擬版本 | 復活當下 |
|---|---|---|---|
| 沒有這一層（`"off"`） | v20～v27、career.v29p | v20～v27 | 不寫 `deathAt`，`revive-target` 永遠不施放 |
| `"v1"` | career.v29／balanceTool.v29 | moba-sim.v29（凍結於 23266eb4） | 冷卻全部歸零（`heroSkillReadyAt = {}`），**不清**死前狀態 |
| **`"v2"`** | **career.v30／balanceTool.v30** | **moba-sim.v30**（指紋 `9f09fddf391df1ff`） | **保留冷卻**；**清除上一個生命週期的負面狀態** |

v1 與 v2 共用以下規則，程式碼是同一段：
- 陣亡寫 `deathAt`；
- 自然重生清除 `deathAt`；
- 選目標：最近陣亡的優先，同時陣亡依 id 排序；
- 施放距離 `rule.range` 必填；
- 復活窗口 `rule.reviveWindow`，邊界包含；
- 同 tick 防重；
- 血量 `max(1, maxHp × reviveHpRatio)`；
- 復活後狀態為「回線」。

## 2. v2 的復活當下（`src/LogicEngine.js` 的 `_clearPreviousLifeV30`）

這個函式只在 `_reviveV30` 為真、revive-target 分支、目標剛被設成活著的那一行呼叫。

**為什麼不會誤清「復活後施加」的效果**：同一個 tick 裡，後面的施放、命中、被動、點燃、塔攻擊都還沒執行，所以此刻目標身上的一切都屬於上一個生命週期。

**清除方式**：把仍在生效的到期時間設成現在，就是立刻結束；連帶欄位歸回中性值。沒在生效的欄位不碰，也不新增欄位。

| 清除 | 欄位（連帶歸位） |
|---|---|
| 控制 | `heroSkillControlUntil`（`heroSkillControlKind` → null） |
| 嘲諷 | `heroSkillTauntUntil`（`heroSkillTauntSourceId` → null） |
| 定身 | `heroSkillRootUntil` |
| 沉默 | `heroSkillSilenceUntil`（`heroSkillSilenceSourceId` → null） |
| 技能緩速 | `heroSkillSlowUntil`（`heroSkillSlowFactor` → 1） |
| 標記增傷 | `heroSkillMarkUntil`（`heroSkillMarkSourceId` → null、`heroSkillMarkAmp` → 0）※ |
| 紅 Buff 緩速 | `redSlowUntil` |
| 點燃（持續傷害＋擊殺歸屬） | `igniteUntil`（`igniteBy` → null） |
| 點燃減療 | `healCutUntil` |
| 裝備重傷／命中緩速 | `items.stateOf(id).grievous` → `{cut:0, until:0}`、`.slow` → `{k:0, until:0}` |
| 被動燃燒／中毒 | `_passiveDots` 中 `target === 他` 的項目 |
| 技能持續傷害 | `heroSkillPending` 中 `kind === 'root-dot' && target === 他` 的項目 |

※ 標記增傷倍率一定要歸零。area-mark 命中時用 `Math.max(舊倍率, 新倍率)` 累加，不看舊標記是否仍在生效，殘留的舊倍率會被帶進復活後的新標記。

**不清**：
- 飛行中的投射物與分段打擊（`projectile`、`split-projectile`、`multi-strike`）：命中時才施加效果，命中若在復活之後，就屬於復活後。
- 位置型區域效果（`area-dot`、牆、延遲爆炸）：屬於地面，不屬於英雄。
- 施放者自己的增益。
- 冷卻：v2 明確保留。

**自然重生不清任何狀態**，與 v20 相同。

## 3. 共用契約（百英雄分支接手時請照這份）

1. **陣亡時間只有一個寫入點**：`_resolveKill`。技能程式碼不得自己寫 `deathAt`。
2. **復活窗以秒計**：`reviveWindow`，量 `this.t − deathAt`，邊界包含（`<=`）。
3. **復活距離必填**：缺 `range` 一律不施放。
4. **同 tick 防重**：施放前目標必須仍是陣亡狀態。
5. **復活不重置冷卻（v2）**：`heroSkillReadyAt` 原樣保留。新的復活類技能不得自己清冷卻。
6. **新的負面狀態欄位必須登記到清除表**：百英雄分支若新增「敵方施加在英雄身上、以到期時間計」的狀態，必須同時加進 `_clearPreviousLifeV30`，並在 `tools/rv2/check_hero_revive_v2.mjs` 的 `loadDebuffs`／`NEG_UNTIL` 補一筆。否則 H3 不會發現漏清。這等於改 v30 的語意，必須開新版本。
7. **復活後施加的效果不得被清**：清除只能發生在復活那一刻；任何「每 tick 清狀態」的寫法都違反契約（H5 會擋）。
8. **新欄位一律掛在新層底下**：`stateDigest` 會走過引擎每個可列舉欄位，所以 `_reviveV30` 只在 v2 建立，v1、v20～v27 的引擎沒有這個鍵。
9. **Replay**：每格 `[x, y, hp, dead, k, d, a, gold, lv]`；復活＝同一位英雄 `dead` 從 1 變 0，不需要新欄位。v30 不改 frame 形狀，也不改 BattleResult 欄位。
10. **`deathAt` 同名欄位**：野怪與地圖物件也有 `deathAt`，與英雄的欄位互不影響。

## 4. 檢查清單（給 Codex）

- [ ] 所有 `mechanic: 'revive-target'` 技能都有 `range` 與 `reviveWindow`。
- [ ] 沒有任何技能自己寫 `deathAt`，也沒有自己清冷卻。
- [ ] 新增的敵方負面狀態都已登記到 `_clearPreviousLifeV30`，並在 H3 補測。
- [ ] 沿用本修法時以 `heroRevive "v2"` 層為準，不在既有規則集直接打開，也不改 v1。
- [ ] 同隊兩位以上復活英雄時，施放迴圈有同 tick 防重。

## 5. 量測結果（正式：921001 起 375 seeds × 8 cell × 2 臂＝6,000 場，0 錯誤）

| | 聖光復活 shengguang:R | 時光回溯 shiguang:E |
|---|---|---|
| K1 施放次數（每場） | **1.347** [1.287, 1.407] PASS | **1.048** [0.986, 1.111] PASS |
| K4 紅藍（B−D 的藍方效果 − 紅方效果，±8pp） | −0.003 [−0.048, 0.044]，**事前降為只報告**（dev 要 437 seeds，超過上限 375） | **−0.027 [−0.069, 0.016] NI** |
| K5 藍方／紅方（B−D 隊伍勝率，只報告） | +0.011 [−0.023, 0.045]／+0.013 [−0.020, 0.045] | +0.011 [−0.020, 0.040]／+0.037 [0.008, 0.065] |
| V1 復活當下仍有負面狀態 | 0／2,020 次 | 0／1,572 次 |
| V2 復活把仍在跑的冷卻歸零 | 0 | 0 |
| 被復活者原本帶著上一個生命週期的負面狀態（v2 清掉的） | 19.5% | 24.0% |
| 有冷卻在跑而被保留 | 97.3%（其中大招 75.5%） | 97.5%（其中大招 72.2%） |
| 復活後 10 秒內放大招 | 8.4% | 6.0% |
| 復活後 10 秒內再陣亡 | 19.1% | 16.2% |

- K1-D（復活層關閉的 D 臂）＝0。
- K2 不變量＝0：沒有復活到活人、沒有同 tick 兩次、沒有超出距離或窗口。

**與 v1（MFR F1，不同 seeds，只並列不做檢定）**：
- 10 秒內放大招：35.8%／29.3% 降到 8.4%／6.0%，不再附帶刷新大招。
- 復活當下仍有負面狀態：28.7%／32.5% 降到 0%。
- 10 秒內再陣亡：21.3%／19.0% 對比 19.1%／16.2%。這一項不能宣稱是 v2 造成的改善，因為兩邊種子不同、也沒有做檢定。

## 6. 未做的事

- 沒有調整任何復活數值（距離、窗口、血量比例、技能冷卻）。
- 沒有給無敵；沒有改自然重生；沒有改其他英雄。
- 沒有新增復活的 AI 判斷，照原碼「可施放就施放」。
- 沒有動 VFX、動畫、英雄 GLB 或百英雄資料。

## 7. 證據

| 檢查 | 結果 |
|---|---|
| `node tools/rv2/check_hero_revive_v2.mjs` | 24/24 |
| `node tools/rv2/check_v30_lifecycle.mjs` | 15/15 |
| `node tools/rv2/golden_v29.mjs --check` | v29 在 v30 樹上逐 tick 不變 |
| 版本化範圍 `--real`（鏈 v30→v29→v27→v26→v25） | c2 13/13、c1 9/9 |
| 正式判定 | `review/product-release-hero-lifecycle/evidence/formal/formal_judge.md`（原始資料雜湊在 `raw.sha256`） |

完整數字與 Gate 清單見 `review/product-release-hero-lifecycle/04_Phase2_執行紀錄.md`。


## Final Release 更新（2026-12-06）

- 復活 v2 **還沒有發布**：`mobaHeroReviveV30` 仍是 false，停在 TD-85 的 UI 驗收（`review/product-release-hero-lifecycle/08_Final_Release_執行紀錄.md`）。Claude 仍是復活核心唯一的整合來源，請不要在 Codex 工作區改復活語意。
- 新增可以引用的事實：
  - AI 常在隊友陣亡的同一瞬間施放復活。陣亡不到 1 秒，HUD 與 Replay 可能看不到（TD-88）。做死亡／復活特效時不要假設一定有可見的陣亡期。
  - 復活層只在 setup 帶藍方戰術時才會交給引擎（TD-87）。自建 setup 測復活時要帶戰術。
  - 歷史四引擎 judge `tools/c2/judge_c2_crossengine.mjs` 已還原成與 `43d2b757` 相同；要判其他版本請用 `tools/c2/judge_crossengine_versioned.mjs`。


## 2026-12-07 更新：發布候選與復活提示（TD-88）

- 復活 v2 進入發布：發布 commit 只把 `mobaHeroReviveV30` 打開；Release Gate、push、部署的結果以 `10_修正案_執行紀錄.md` 為準。
- **復活事件的呈現方式**（純呈現層，Claude 負責；Codex 不要修改）：
  - 辨識：技能特效 `ability === "hero:<slot>"`，帶 `sourceId`、`targetId`，而且施放者該槽的規則 `mechanic === "revive-target"`。實作在 `src/battle/moba/presentation/reviveEvents.js`。
  - 即時：`BattleObserverHUD.jsx` 從每個 snapshot 的 fx 讀取，顯示 3 個模擬秒。
  - Replay：`replayPresentationSource.js` 由已存的 `frame.fx` 加上 `replay.config.heroSkillBaseRules`，建出整場的索引。
  - 畫面：頭像「復活」角標（`data-testid="observer-revive-mark"`），擊殺欄提示（`observer-revive-toast`），以及根節點的 `data-snapshot-ts`。樣式在 `src/battle/ui/reviveMarks.css`。
- 整合注意：
  - 引擎的復活 fx 形狀（`type:'ult'`、`ability`、`sourceId`、`targetId`、`skillId`）現在被呈現層讀取。改動這些欄位或 pushFx 的保留規則（技能 fx 4.2 秒、上限 60 條時最後才丟）之前，要先通知 Claude，並跑 `node tools/rv2/check_revive_marks.mjs`。
  - 沒有新增 Replay 欄位。舊 Replay 沒有規則表時，就不顯示提示（相容）。
  - 做死亡／復活特效時：AI 常在隊友陣亡的同一瞬間復活，陣亡不到 1 秒。畫面上不一定看得到陣亡，請以提示為準，不要依賴「看得到陣亡期」。
- TD-87：自建 setup 沒有帶藍方戰術時，`configureMatch` 不會把 heroRevive 交給引擎。用工具測復活時，一定要帶戰術。正式 UI 不受影響。
- TD-89：跑 WebKit 1× 長時間直播的 Gate 之前，先確認機器的認可量。
