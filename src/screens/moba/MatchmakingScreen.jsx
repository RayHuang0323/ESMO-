// screens/moba/MatchmakingScreen.jsx — MOBA 配對過場（Sprint11）
import React, { useEffect, useState } from "react";
import { TEAMS } from "../../data/roster.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { selectOpponentName, selectTeamName } from "../../platform/matchTeamNames.js";
import { GC } from "../../ui/theme.js";

export default function MatchmakingScreen({ onDone, onBack }) {
  const [found, setFound] = useState(false);
  //  Q3.5-fix：這頁是過場動畫（真正的配對／簽發在 LineupScreen 的 MatchPrepFrame），
  //  但它顯示的隊名一樣得是本場的對手，否則玩家會在賽事頁與對戰畫面之間
  //  看到第三個名字。來源與其他畫面同一支：`platform/matchTeamNames.js`。
  const oppName = useProfileStore(selectOpponentName);
  const teamName = useProfileStore(selectTeamName);
  useEffect(() => { const t = setTimeout(() => setFound(true), 1400); return () => clearTimeout(t); }, []);
  //  Sprint 2A Recovery §2.4-4：det.v2 地圖幾何預熱。只在「依目前旗標，本機開打會解析成 det 規則集」時啟動（正式版旗標全關 ⇒ career.v20 ⇒ 永遠不預熱）；
  //  首頁不做。分段執行、段與段之間讓出主執行緒；離開本頁也會繼續（配對 → Ban/Pick → 戰術）。開戰時 useLocalServer 會同步完成剩下的段。
  //  模組用動態 import，本頁的載入內容不變；預熱只把同一份純函式結果提早算好，不改任何模擬輸出。
  useEffect(() => {
    Promise.all([import("../../featureFlags.js"), import("../../platform/contracts/matchRuleset.js"), import("../../battle/moba/liveMatchSetup.js"), import("../../battle/moba/sim/prewarmDetGeometry.js")])
      .then(([FF, RS, LMS, PW]) => {
        const ruleset = RS.resolveRulesetForMode({ mode: LMS.LIVE_RULESET_MODE, flags: FF.FEATURE_FLAGS });
        //  MOBA Core Unification（TD-TAC-73）：moba-sim.v31 以後的 det 規則集改在 Web Worker 建幾何（prewarmOptionsFor；v26／v27 照舊分段）。
        if (PW.rulesetNeedsDetPrewarm(ruleset)) PW.startDetGeometryPrewarm(PW.prewarmOptionsFor(ruleset));
      })
      .catch((err) => console.warn("[MatchmakingScreen] det geometry prewarm skipped:", err));
  }, []);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 16 }}>
      <div style={{ fontSize: 13, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)" }}>{found ? "對手已確認" : "配對中…"}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
        <Team t={{ ...TEAMS.blue, name: teamName ?? TEAMS.blue.name }} c={GC.blueL} />
        <div style={{ fontSize: 22, fontWeight: 900, color: "#fde047" }}>VS</div>
        <Team t={found ? { ...TEAMS.red, name: oppName ?? TEAMS.red.name } : { emoji: "❓", name: "搜尋中" }} c={GC.redL} dim={!found} />
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
        {onBack && <button onClick={onBack} style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 10, padding: "9px 24px", color: "#fff", fontWeight: 800, cursor: "pointer" }}>← 取消</button>}
        <button data-testid="matchmaking-enter-banpick" onClick={onDone} disabled={!found} style={{ background: found ? "linear-gradient(135deg,#3b82f6,#1d4ed8)" : "rgba(255,255,255,0.06)", border: found ? "2px solid #93c5fd" : "1px solid rgba(255,255,255,0.15)", borderRadius: 10, padding: "9px 30px", color: found ? "#fff" : "rgba(255,255,255,0.3)", fontWeight: 900, cursor: found ? "pointer" : "default" }}>進入 Ban/Pick →</button>
      </div>
    </div>
  );
}
const Team = ({ t, c, dim }) => (
  <div style={{ textAlign: "center", opacity: dim ? 0.4 : 1 }}>
    <div style={{ fontSize: 44 }}>{t.emoji}</div>
    <div style={{ fontWeight: 900, color: c, marginTop: 4 }}>{t.name}</div>
  </div>
);
