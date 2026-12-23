import { Stage, Board, cue, skipMotion } from "./CsField.jsx";
// ============================================================================
//  screens/fps/CsTacticScreen.jsx — CS 戰術部署（Sprint23）
//
//  Legacy 規格：EsportsGame.jsx TacticSelect({mode:"fps"})（line 7427-7484）
//    「① 團隊戰術」8 張卡（TACTICS_LIB.fps f1–f8 逐字：emoji/風險/desc/核心/detail）。
//  引擎吃法 = Legacy fpsRouter 逐字（EsportsGame.jsx:7629）：
//    確認時輸出 {id, name, type: FPS_TACTIC_TYPE[id]}，引擎在選定地圖的
//    TACTICS_DB 內挑同 type 戰術執行（引擎原生行為，非 Balance 變更）。
//  C5B：賽前部署輸出四階段 tacticalLayout；每一層會進入 authoritative route planner。
//    · opening / mid-round / late-round / post-plant 都可獨立選擇。
//    · openness 只控制 deterministic weighted route variation，不使用 Math.random。
//  對選手能力的提示：boost 欄位（Legacy 逐字）→ statZh 顯示。
// ============================================================================
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";
import { CS_TEAM_TACTICS, CS_MAPS, csMapByKey, mapFit, FPS_TACTIC_TYPE, TACTIC_TYPE_ZH } from "../../battle/fps/csPrepData.js";
import { statZh } from "../../data/playerModel.js";
import { useCsStartingPlayers } from "./useCsStartingPlayers.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { CS_SEATS } from "../../platform/contracts/matchSquad.js";
import { teamDevelopmentEffects } from "../../platform/development/teamDevelopment.js";
import { GC, FONT } from "../../ui/theme.js";
//  Expansion v1 N4/N5：只讀既有計數與已解鎖資訊（見 ui/DevelopmentInsights.jsx 檔頭）。
//  ⚠ 本檔屬 CS 產品線但**不是** Codex 的 CS battle runtime 禁區；
//    這裡只加賽前資訊面板，不碰 camera／POV／C4／audio／locomotion／route runtime。
import { TacticInsightPanel, MatchOverviewPanel } from "../../ui/DevelopmentInsights.jsx";

gsap.registerPlugin(Flip);
const ACC = "#fb923c";
const RISK_C = { "低": GC.green, "中": GC.gold, "高": GC.red };

export default function CsTacticScreen({ mapName, onNext, onBack }) {
  const phaseDefs = [
    { key: "opening", label: "開局", sub: "Opening · 開局分工" },
    { key: "mid-round", label: "中局", sub: "Mid-round · 中局調度" },
    { key: "late-round", label: "後段", sub: "Late-round · 後段抉擇" },
    { key: "post-plant", label: "安包後", sub: "Post-plant · 安包後布局" },
  ];
  const [activePhase, setActivePhase] = useState("opening");
  const plan = useRef(null);
  const jumpTo = selector => {
    const target = plan.current?.querySelector(selector);
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:"start"});
  };
  const phaseBar = useRef(null);
  const previousBar = useRef(null);
  const changePhase = (key) => {
    if (key === activePhase) return;
    cue();
    previousBar.current = !skipMotion() && phaseBar.current ? Flip.getState(phaseBar.current) : null;
    setActivePhase(key);
  };
  useLayoutEffect(() => {
    const previous = previousBar.current;
    previousBar.current = null;
    if (!previous || !phaseBar.current || skipMotion()) return;
    const tween = Flip.from(previous, { targets:phaseBar.current, duration:.26, ease:"power2.out", scale:true });
    return () => tween.kill();
  }, [activePhase]);
  const [selectedByPhase, setSelectedByPhase] = useState(() => Object.fromEntries(phaseDefs.map((phase) => [phase.key, "f1"])));
  const [openness, setOpenness] = useState("open");
  const [postPlantMode, setPostPlantMode] = useState("crossfire");
  const development = useProfileStore((s) => s.teamDevelopment);
  const developmentEffects = teamDevelopmentEffects(development);
  const starters = useCsStartingPlayers();
  //  ── Expansion v1 N4：地圖戰術表現 ────────────────────────────────────
  //  ⚠ 讀 Club Mastery 已在累積的計數，不新增事件流、不解鎖任何戰術。
  const clubMastery = useProfileStore((s) => s.clubMastery);
  const csTacticRows = useMemo(() => CS_TEAM_TACTICS.map((t) => ({
    id: t.id,
    name: t.name,
    games: clubMastery?.tacticUsage?.cs?.[t.id] ?? 0,
    intent: clubMastery?.tacticIntent?.cs?.[t.id] ?? 0,
  })), [clubMastery]);
  const fixture = useProfileStore(s => s.matchmaking?.session?.origin?.kind === "fixture");
  const map = useMemo(() => CS_MAPS.find((item) => item.name === mapName) ?? csMapByKey(mapName), [mapName]);
  const mapFitResult = useMemo(() => mapFit(starters, map), [map, starters]);
  const selectedId = selectedByPhase[activePhase];
  const selT = CS_TEAM_TACTICS.find((t) => t.id === selectedId) || CS_TEAM_TACTICS[0];
  const selectTactic = (id) => { cue(); setSelectedByPhase((current) => ({ ...current, [activePhase]: id })); };
  const layoutSummary = phaseDefs.map((phase) => ({
    ...phase,
    tactic: CS_TEAM_TACTICS.find((t) => t.id === selectedByPhase[phase.key]) || CS_TEAM_TACTICS[0],
  }));
  const submit = () => {
    const opening = layoutSummary.find((phase) => phase.key === "opening")?.tactic || CS_TEAM_TACTICS[0];
    onNext({
      id: opening.id, name: opening.name, emoji: opening.emoji, risk: opening.risk,
      type: FPS_TACTIC_TYPE[opening.id] || "default",
      tacticalLayout: {
        version: 1,
        openness,
        postPlantMode,
        phases: Object.fromEntries(layoutSummary.map((phase) => [phase.key, {
          id: phase.tactic.id, name: phase.tactic.name, emoji: phase.tactic.emoji,
          risk: phase.tactic.risk, type: FPS_TACTIC_TYPE[phase.tactic.id] || "default",
        }])),
      },
    });
  };

  return (
    <div className="cs-desk cs-command" style={{ height: "100%", overflow: "auto", background: GC.bg, fontFamily: FONT, padding: "12px 12px 30px" }}>
      <div className="cs-sheet">
        <Stage step="03" title="部署" />
        <div className="cs-title">
          <button aria-label="返回" onClick={onBack}>←</button>
          <h2>戰術部署</h2>
          {mapName && <strong>{mapName}</strong>}
        </div>
        {developmentEffects.unlocks.csTacticInsight && (
          <TacticInsightPanel rows={csTacticRows} color={ACC} testId="cs-tactic-insight"
            scopeLabel={map?.name ?? null} />
        )}

        {developmentEffects.unlocks.csMatchOverview && (
          <MatchOverviewPanel testId="cs-match-overview" color={ACC}
            note="本場地圖、出賽陣容與部署。"
            rows={[
              { label: "地圖", value: map ? `${map.name} · ${map.type}` : mapName ?? "尚未選定" },
              { label: "地圖風格", value: map?.style ?? "—" },
              { label: "先發適配", value: mapFitResult.score != null ? `${mapFitResult.score}（${mapFitResult.grade}）` : "尚未評估",
                tone: mapFitResult.score != null && mapFitResult.score >= 60 ? "good" : "warn" },
              { label: "先發人數", value: `${starters.length} / ${CS_SEATS.length}`,
                tone: starters.length === CS_SEATS.length ? "good" : "warn" },
              { label: "目前戰術", value: selT?.name ?? "—" },
            ]} />
        )}

        {developmentEffects.unlocks.csDemoAnalysis && (
          <div data-testid="cs-demo-analysis" style={{ color: "#fed7aa", background: ACC + "12", border: "1px solid " + ACC + "55", borderRadius: 9, padding: "9px 10px", fontSize: 12, lineHeight: 1.55, marginBottom: 10 }}>
            <div style={{ color: ACC, fontSize: 12, fontWeight: 900 }}>地圖與對手情報</div>
            {map ? (
              <>
                <div style={{ marginTop: 3 }}>{map.name} · {map.type} · 難度 {map.diff}</div>
                <div style={{ color: GC.gray }}>地圖風格：{map.style}</div>
                {!fixture && <div style={{ color: GC.gray }}>對手筆記：{map.oppNote}</div>}
                <div style={{ color: GC.gray }}>地圖提示：{map.desc}</div>
                {mapFitResult.score != null && <div style={{ color: "#fff", marginTop: 3 }}>目前先發適配：{mapFitResult.score}（{mapFitResult.grade}）</div>}
              </>
            ) : (
              <div style={{ color: "#aebdd1", marginTop: 3 }}>{mapName ? "這張地圖尚無賽前情報。" : "選定地圖後可查看出賽陣容適配。"}</div>
            )}
          </div>
        )}

        <div className="cs-phases" style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 4, marginBottom: 10 }}>
          {phaseDefs.map((phase) => {
            const active = activePhase === phase.key;
            const chosen = CS_TEAM_TACTICS.find((t) => t.id === selectedByPhase[phase.key]) || CS_TEAM_TACTICS[0];
            return (
              <button aria-pressed={active} key={phase.key} data-testid={`cs-tactic-phase-${phase.key}`} onClick={() => changePhase(phase.key)}>
                {active && <i ref={phaseBar} data-flip-id="cs-phase-mark" aria-hidden="true"/>}
                <b>{phase.label}</b><span>{chosen.name}</span>
              </button>
            );
          })}
        </div>
        <div className="cs-plan" ref={plan}><div>
          <div className="cs-phase-note">
            {phaseDefs.find(phase=>phase.key===activePhase)?.sub}
            {mapName && <button className="cs-jump" onClick={()=>jumpTo(".cs-board")}>查看路線 ↓</button>}
          </div>
          <div className="cs-playbook">
          {CS_TEAM_TACTICS.map((t) => {
            const isSel = selectedId === t.id;
            return (
              <button aria-pressed={isSel} key={t.id} onClick={() => selectTactic(t.id)} data-entrance="">
                <em aria-hidden="true">{t.id.toUpperCase()}</em>
                <span><b>{t.name}</b><small>核心 {t.focus} · {TACTIC_TYPE_ZH[FPS_TACTIC_TYPE[t.id]]}</small></span>
                <small style={{color:RISK_C[t.risk]}}>{t.risk}風險</small>
              </button>
            );
          })}
        </div>

        {selT && <div className="cs-intent cs-reveal" key={selT.id} aria-live="polite">
          <b>{selT.desc}</b>　{selT.detail}
          <div>能力吃重　{selT.boost.map(statZh).join("、")}</div>
        </div>}

        <details className="cs-adjust"><summary>路線彈性與安包後布局　<b>{{structured:"固定",adaptive:"自適應",open:"開放"}[openness]} ／ {{"hold-angle":"守角",crossfire:"交叉火力","deny-defuse":"封拆彈"}[postPlantMode]}</b></summary>
        <div style={{ background: "rgba(255,255,255,0.025)", border: `1px solid ${GC.line}`, borderRadius: 11, padding: "10px 12px", marginBottom: 14 }}>
          <div style={{ color: ACC, fontSize: 12, fontWeight: 800, marginBottom: 7 }}>開放式路線規則</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 5 }}>
            {[{ key: "structured", label: "固定", desc: "主路線優先" }, { key: "adaptive", label: "自適應", desc: "依局勢應變" }, { key: "open", label: "開放", desc: "多路線轉點" }].map((option) => (
              <button key={option.key} aria-pressed={openness === option.key} onClick={() => setOpenness(option.key)} style={{ minWidth: 0, padding: "7px 4px", borderRadius: 8, border: `1px solid ${openness === option.key ? ACC : GC.line}`, background: openness === option.key ? `${ACC}22` : GC.card, color: openness === option.key ? "#fff" : GC.gray, cursor: "pointer" }}>
                <div style={{ fontSize: 12, fontWeight: 900 }}>{option.label}</div><div style={{ fontSize: 12, marginTop: 2 }}>{option.desc}</div>
              </button>
            ))}
          </div>
          <div style={{ color: "#aebdd1", fontSize: 12, lineHeight: 1.5, marginTop: 7 }}>依比分、經濟、存活、Bomb、武器、控圖與攻守方，調整路線優先順序。</div>
        </div>

        <div style={{ background: "rgba(255,255,255,0.025)", border: `1px solid ${GC.line}`, borderRadius: 11, padding: "10px 12px", marginBottom: 14 }}>
          <div style={{ color: ACC, fontSize: 12, fontWeight: 800, marginBottom: 7 }}>安包後布局</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 5 }}>
            {[{ key: "hold-angle", label: "守角" }, { key: "crossfire", label: "交叉火力" }, { key: "deny-defuse", label: "封拆彈" }].map((option) => (
              <button key={option.key} aria-pressed={postPlantMode === option.key} onClick={() => setPostPlantMode(option.key)} style={{ minWidth: 0, padding: "7px 4px", borderRadius: 8, border: `1px solid ${postPlantMode === option.key ? ACC : GC.line}`, background: postPlantMode === option.key ? `${ACC}22` : GC.card, color: postPlantMode === option.key ? "#fff" : GC.gray, cursor: "pointer", fontSize: 12, fontWeight: 800 }}>{option.label}</button>
            ))}
          </div>
        </div>

        </details>
        </div><Board planLabel={phaseDefs.find(p=>p.key===activePhase)?.label+" · "+selT?.name} name={mapName} phase={activePhase} id={selectedId} opening={selectedByPhase.opening} />
          {mapName && <button className="cs-jump" onClick={()=>jumpTo(".cs-playbook [aria-pressed=true]")}>↑ 返回已選戰術</button>}
        </div>
        <div className="cs-foot">
          <div className="cs-reveal">目前四層配置　{openness === "open" ? "開放式" : openness === "adaptive" ? "自適應" : "固定式"}路線</div>
          <button className="cs-primary" data-testid="cs-tactic-confirm" onClick={()=>{cue(true);submit();}}>確認四層戰術 · 開始對戰</button>
        </div>
      </div>
    </div>
  );
}
