// ============================================================================
//  screens/moba/CoachAdvicePanel.jsx — 「AI 教練」 pre-match advice panel (coachAdvice.v1, MFR line D, 2026-12-05).
//  Renders coachAdvice() output only (no numbers computed here). The recommended-card chips select that card (same as clicking the card).
//  Mounted by TacticScreenV20 only when FEATURE_FLAGS.mobaCoachAdviceV29 === true.
// ============================================================================
import React, { useMemo } from "react";
import { FEATURE_FLAGS, featureEnabled } from "../../featureFlags.js";
import { MOBA_TACTICS } from "../../platform/contracts/MobaTacticConfig.js";
import { resolveRulesetForMode, tacticalDirectorModeOf, templateBalanceOf } from "../../platform/contracts/matchRuleset.js";
import { LIVE_RULESET_MODE } from "../../battle/moba/liveMatchSetup.js";
import { aiTeamById } from "../../platform/competition/aiTeams.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { coachAdvice } from "./coachAdvice.js";
import { GC } from "../../ui/theme.js";

const toneC = (t) => (t === "good" ? GC.green : t === "warn" ? GC.gold : t === "muted" ? "#5a606e" : GC.blueL);

export default function CoachAdvicePanel({ starters, selectedId, onPick }) {
  const opponentId = useProfileStore((s) => s.matchmaking?.launch?.opponentId ?? null);
  const live = useMemo(() => resolveRulesetForMode({ mode: LIVE_RULESET_MODE, flags: FEATURE_FLAGS }), []);
  const advice = useMemo(() => coachAdvice({
    tactics: MOBA_TACTICS, starters, opponentTeam: opponentId ? aiTeamById(opponentId) : null,
    redTactic: live?.layers?.redTactic ?? "styleTemplate", tacticalDirector: tacticalDirectorModeOf(live), templateBalance: templateBalanceOf(live), selectedId,
  }), [starters, opponentId, live, selectedId]);
  if (!featureEnabled("mobaCoachAdviceV29")) return null;
  const top3 = advice.ranked.slice(0, 3).map((id) => advice.fit.find((r) => r.tacticId === id)).filter((r) => r && r.score != null);
  return (
    <section data-testid="coach-advice" aria-label="AI 教練賽前建議" style={{ background: GC.card, border: `1px solid ${GC.green}44`, borderRadius: 12, padding: "11px 14px", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 14, fontWeight: 900, color: GC.green }}>🧑‍🏫 AI 教練</span>
        <span style={{ fontSize: 9.5, color: GC.gray }}>依目前主力的真實能力與對手資料；不預測勝負</span>
      </div>
      {top3.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
          {top3.map((r, i) => (
            <button key={r.tacticId} type="button" data-testid={`coach-advice-pick-${r.tacticId}`} onClick={() => onPick?.(r.tacticId)}
              style={{ minWidth: 0, minHeight: 32, background: selectedId === r.tacticId ? `${GC.green}22` : GC.card2, border: `1px solid ${selectedId === r.tacticId ? GC.green : GC.line}`,
                borderRadius: 8, padding: "4px 10px", color: "#fff", cursor: "pointer", fontSize: 10.5, fontWeight: 800 }}>
              <span style={{ color: GC.gray, marginRight: 4 }}>#{i + 1}</span>{r.emoji} {r.name}<span style={{ color: GC.green, marginLeft: 6 }}>適性 {r.score}</span>
            </button>
          ))}
        </div>
      )}
      <ul data-testid="coach-advice-lines" style={{ margin: "8px 0 0", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
        {advice.lines.map((l) => (
          <li key={l.id} data-testid={`coach-advice-line-${l.id}`} style={{ fontSize: 10.5, lineHeight: 1.6, color: l.tone === "muted" ? "#8b909c" : "rgba(255,255,255,0.82)", overflowWrap: "break-word", paddingLeft: 10, borderLeft: `2px solid ${toneC(l.tone)}` }}>{l.text}</li>
        ))}
      </ul>
      {advice.roles.length > 0 && (
        <div data-testid="coach-advice-roles" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(150px,100%),1fr))", gap: 5, marginTop: 8 }}>
          {advice.roles.map((r) => (
            <div key={r.playerId ?? r.name} style={{ fontSize: 9.5, color: GC.gray, background: GC.card2, border: `1px solid ${r.flag ? GC.gold + "66" : GC.line}`, borderRadius: 7, padding: "4px 8px", minWidth: 0, overflowWrap: "break-word" }}>
              <b style={{ color: "#fff" }}>{r.name}</b> · {r.role} {r.fitHere}
              {r.flag && <span style={{ color: GC.gold }}>（{r.bestRole} {r.fitBest}）</span>}
            </div>
          ))}
        </div>
      )}
      {advice.explain?.evidence?.length > 0 && (
        <div data-testid="coach-advice-evidence" style={{ fontSize: 9.5, color: GC.gray, marginTop: 8, lineHeight: 1.6, overflowWrap: "break-word" }}>
          賽後「戰術執行」會統計：{advice.explain.evidence.map((e) => `${e.label}（目標 ${e.goal}）`).join("、")}
        </div>
      )}
    </section>
  );
}
