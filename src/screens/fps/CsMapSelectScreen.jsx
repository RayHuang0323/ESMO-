import { csMapScorecard } from "../../platform/contracts/csMapVeto.js";
import { Stage, Atlas, VenueArt, cue } from "./CsField.jsx";
// ============================================================================
//  screens/fps/CsMapSelectScreen.jsx — CS-C5V Map Selection / Veto
//
//  UI 只呈現／操作 MatchSession.mapSelection；不自行決定 turn、AI 或最終地圖。
//  Legacy 無 mapSelection 的舊場次仍保留原本單圖直選，確保存檔向下相容。
// ============================================================================
import React, { useMemo, useState } from "react";
import { useCsStartingPlayers } from "./useCsStartingPlayers.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { CS_MAPS, mapFit } from "../../battle/fps/csPrepData.js";
import { statZh } from "../../data/playerModel.js";
import {csOriginalMapIdentity,csOriginalCompetitionSnapshot} from '../../battle/fps/csMapIdentity.js';
import { GC, FONT } from "../../ui/theme.js";

const ACC = "#fb923c";
const RISK_C = { 低: GC.green, 中: GC.gold, 高: GC.red };
const KIND_LABEL = { practice: "快速練習", matchmaking: "一般對戰地圖交集", bo1: "BO1 Map Veto", bo3: "BO3 Map Veto" };
const PHASE_LABEL = { ban: "Ban", pick: "Pick", decider: "Decider", complete: "已決定" };

function MapChip({ mapKey, maps = CS_MAPS }) {
  const map = maps.find((item) => item.key === mapKey);
  return <span style={{ padding: "2px 7px", borderRadius: 6, background: "rgba(255,255,255,0.06)", color: "#d1d5db", fontSize: 12, fontWeight: 800 }}>{map?.name ?? mapKey}</span>;
}
export default function CsMapSelectScreen({ onNext, onBack }) {
  const starters = useCsStartingPlayers();
  const history = useProfileStore(s => s.csHistory);
  const past = useMemo(() => ({
    classic: csMapScorecard({history}).evidence,
    original: csMapScorecard({history, identities: csOriginalCompetitionSnapshot()}).evidence,
  }), [history]);
  const session = useProfileStore((s) => s.matchmaking?.session ?? null);
  const selection = session?.mapSelection ?? null;
  const maps = useMemo(()=>selection?.competitionPoolId==='original-v1'
    ? CS_MAPS.map(map=>({...map,...csOriginalMapIdentity(map.key)})) : CS_MAPS,[selection?.competitionPoolId]);
  const series = session?.series ?? null;
  const applyVeto = useProfileStore((s) => s.applyCsMapVeto);
  const selectPracticeMap = useProfileStore((s) => s.selectCsPracticeSessionMap);
  const [legacySelection, setLegacySelection] = useState(null);
  const [error, setError] = useState(null);
  const [prototype, setPrototype] = useState(null);

  const playedMaps = useMemo(
    () => new Set((series?.maps ?? []).map((map) => map.mapKey).filter(Boolean)),
    [series],
  );
  const currentMapKey = series?.nextMapKey
    ?? selection?.finalMapKey
    ?? selection?.mapOrder?.[0]
    ?? legacySelection;
  const currentMap = maps.find((map) => map.key === currentMapKey) ?? null;
  const official = selection?.kind === "bo1" || selection?.kind === "bo3";
  const pending = selection?.status === "pending";
  const playerTurn = pending && selection?.turn === "us";
  const canContinue = !!currentMap && (!selection || selection.status === "resolved");

  const actOnMap = (mapKey) => {
    cue();
    setError(null);
    if (!selection) {
      if (!playedMaps.has(mapKey)) setLegacySelection((value) => (value === mapKey ? null : mapKey));
      return;
    }
    if (selection.kind === "practice") {
      const result = selectPracticeMap(mapKey);
      if (!result.ok) setError(result.errors?.[0]?.message ?? "無法選擇地圖");
      return;
    }
    if (official && playerTurn && selection.remaining?.includes(mapKey)) {
      const result = applyVeto(mapKey);
      if (!result.ok) setError(result.errors?.[0]?.message ?? "無法執行 Veto");
    }
  };

  const activeOriginal = currentMap && (selection?.competitionPoolId === 'original-v1' ||
    ((!selection || selection.kind === 'practice') && prototype === currentMap.key))
    ? csOriginalMapIdentity(currentMap.key) : null;
  const phases = selection?.rules?.flow ?? (selection?.kind === "bo3" ? ["ban","pick","pick","decider"] : ["ban","ban","decider"]);
  const canSwitchPool = official && session?.mode === "cs" && !selection.competitionPoolId &&
    (series?.maps?.length ?? 0) === 0 && ["map","veto"].includes(session?.activeMatch?.phase) &&
    !selection.log?.some(entry=>entry.source === "player");
  const finish = () => {
    if (!currentMap || !canContinue) return;
    if(selection?.competitionPoolId==='original-v1'&&JSON.stringify(selection.competitionPoolSnapshot)!==JSON.stringify(csOriginalCompetitionSnapshot())){setError('測試地圖版本已變更，請保留存檔並回報，不能改用其他場景繼續');return;}
    const usePrototype=selection?.competitionPoolId==='original-v1'||(prototype===currentMap.key&&['mirage','dust2','inferno'].includes(currentMap.key)&&(!selection||selection.kind==='practice'));
    const original=currentMap.key==='inferno'?{name:'Foundry Circuit',sceneVersion:'major.v5'}:currentMap.key==='dust2'?{name:'Dune Terminal',sceneVersion:'major.v4'}:{name:'Confluence Station',sceneVersion:'major.v3'};
    cue(true);
    onNext({ ...currentMap, ...(usePrototype?{...original,...csOriginalMapIdentity(currentMap.key)}:{sceneVersion:'major.v1'}), selectionId: selection?.selectionId ?? null });
  };

  return (
    <div className="cs-desk cs-maps" data-official={official} style={{ height: "100%", overflow: "auto", background: GC.bg, fontFamily: FONT, padding: "12px 12px 30px", boxSizing: "border-box" }}>
      <div className="cs-sheet">
        <Stage step="02" title="選圖" />
        <div className="cs-title">
          <button aria-label="返回" onClick={onBack}>←</button>
          <h2>{official ? "地圖 Veto" : "選擇地圖"}</h2>
          {selection && <strong data-testid="cs-map-selection-kind">{KIND_LABEL[selection.kind] ?? selection.kind}</strong>}
        </div>
        <div className="cs-caption">
          {selection?.kind === "matchmaking" ? "從雙方接受的地圖中決定本場地圖。" :
           official ? "輪流禁用與選擇地圖，離開後可接續進度。" : "選擇本場地圖，再為一隊部署戰術。"}
        </div>
        {official && <div style={{marginBottom:12,color:GC.gold,fontSize:12}}>{selection?.competitionPoolId==='original-v1'?'本系列測試地圖池：Confluence Station／Dune Terminal／Foundry Circuit':canSwitchPool && <button data-testid="cs-original-competition-pool" onClick={()=>{const r=useProfileStore.getState().optInCsOriginalCompetitionPool();if(!r.ok)setError(r.errors[0].message);}}>啟用本系列原創三圖測試池</button>}</div>}
        {series && (
          <div data-testid="cs-series-banner" style={{ marginBottom: 10, padding: "8px 12px", borderRadius: 10, background: `${ACC}14`, border: `1px solid ${ACC}44`, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ color: ACC, fontSize: 11, fontWeight: 900 }}>{String(series.format).toUpperCase()}</span>
            <span style={{ color: "#fff", fontSize: 14, fontWeight: 900 }}>{series.wins.us} : {series.wins.opponent}</span>
            <span style={{ marginLeft: "auto", color: "#aebdd1", fontSize: 12 }}>第 {(series.maps?.length ?? 0) + 1} / {series.maxMaps} 張 · 先拿 {series.mapsToWin} 張者勝</span>
          </div>
        )}

        {selection?.kind === "matchmaking" && (
          <div data-testid="cs-matchmaking-map-intersection" style={{ marginBottom: 10, padding: 10, borderRadius: 10, background: "rgba(59,130,246,0.08)", border: "1px solid rgba(96,165,250,0.3)" }}>
            <div style={{ color: "#bfdbfe", fontSize: 12, fontWeight: 900, marginBottom: 6 }}>雙方地圖池交集</div>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>{(selection.commonPool ?? []).map((key) => <MapChip key={key} mapKey={key} />)}</div>
          </div>
        )}

        {official && (
          <div data-testid="cs-veto-progress" style={{ marginBottom: 10, padding: 10, borderRadius: 11, background: "rgba(255,255,255,0.035)", border: `1px solid ${GC.line}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 7 }}>
              {phases.map((phase,index)=>{
                const skipped = phase==="ban" && selection.kind==="bo3" && selection.mapPool?.length===3;
                const prior = phases.slice(0,index).filter(p=>p===phase).length;
                const completed = selection.log?.filter(e=>e.phase===phase).length ?? 0;
                const active = pending ? !skipped && selection.phase===phase && completed===prior : selection.status==="resolved" && phase==="decider";
                return <React.Fragment key={phase+index}>
                  {index>0 && <span aria-hidden="true">›</span>}
                  <span aria-current={active?"step":undefined} style={{color:active?GC.gold:"#b6c2d0",fontWeight:active?900:600,fontSize:13}}>
                    {PHASE_LABEL[phase]}{skipped?" 略過":completed>prior?" ✓":""}
                  </span>
                </React.Fragment>;
              })}
            </div>
            {selection.notes?.map((note) => <div key={note} style={{ color: GC.gold, fontSize: 12, lineHeight: 1.5 }}>⚠ {note}</div>)}
            <div style={{ marginTop: 7, color: "#e5e7eb", fontSize: 12, fontWeight: 800 }}>
              {selection.status === "resolved"
                ? `Veto 完成 · ${selection.kind === "bo3" ? "地圖順序已鎖定" : "比賽地圖已決定"}`
                : selection.turn === "us"
                  ? `輪到我方 ${PHASE_LABEL[selection.phase]}`
                  : `對手正在 ${PHASE_LABEL[selection.phase]}…`}
            </div>
            {!!selection.log?.length && (
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 7 }}>
                {selection.log.map((entry) => (
                  <span key={`${entry.index}-${entry.mapKey}`} style={{ color: entry.phase === "ban" ? "#fca5a5" : entry.phase === "pick" ? "#86efac" : "#fde68a", fontSize: 12, fontWeight: 800 }}>
                    {entry.side === "us" ? "我方" : entry.side === "opponent" ? "對手" : "系統"} {PHASE_LABEL[entry.phase]} {maps.find((map) => map.key === entry.mapKey)?.name ?? entry.mapKey}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <div role="alert" style={{ marginBottom: 9, color: "#fecaca", background: "rgba(127,29,29,0.5)", border: "1px solid rgba(248,113,113,0.4)", borderRadius: 8, padding: "7px 9px", fontSize: 12 }}>{error}</div>}

        <div className="cs-atlas-grid">
          {maps.map((map) => {
            const played = playedMaps.has(map.key);
            const banned = !!selection?.banned?.some((entry) => entry.mapKey === map.key);
            const picked = selection?.picks?.find((entry) => entry.mapKey === map.key);
            const available = !selection || selection.remaining?.includes(map.key);
            const selected = currentMapKey === map.key && selection?.status === "resolved";
            const legacySelected = !selection && legacySelection === map.key;
            const actionable = !played && (!selection || selection.kind === "practice" || (official && playerTurn && available));
            const original = selection?.competitionPoolId === "original-v1" ? csOriginalMapIdentity(map.key) : currentMapKey === map.key ? activeOriginal : null;
            const record = (original ? past.original : past.classic)[map.key];
            const fit = mapFit(starters, map);
            const fitC = fit.grade === "高" ? GC.green : fit.grade === "中" ? GC.gold : fit.grade === "低" ? GC.red : GC.gray;
            const decider = selection?.status === "resolved" && selection.kind === "bo3" && selection.mapOrder?.[2] === map.key;
            const stateLabel = decider ? "決勝圖" : played ? "已打" : banned ? "已 Ban" : picked ? (picked.side==="us"?"我方選圖":picked.side==="opponent"?"對手選圖":"已 Pick") : selected ? "比賽地圖" : actionable && official ? `可 ${PHASE_LABEL[selection.phase]}` : "";
            return (
              <button key={map.key} data-map-key={map.key} data-veto-state={banned ? "banned" : picked ? "picked" : selected ? "selected" : available ? "available" : "locked"}
                aria-pressed={selected || legacySelected} disabled={!actionable} onClick={() => actOnMap(map.key)}
                className="cs-venue" data-decider={decider} data-entrance="" aria-describedby={"info-"+map.key}>
                <span className="cs-scene">
                  <div className={original?"cs-long-name":""}><span>{original?.name ?? map.name}</span></div>
                  <VenueArt mapKey={map.key} original={original}/>
                  <Atlas map={map} original={original}/>
                  {(selected || legacySelected) && <span className="cs-tick" aria-hidden="true">✓</span>}
                  {stateLabel && <span className="cs-veto-label" data-pick={picked?.side}>{stateLabel}</span>}
                </span>
                <span className="cs-venue-stats">
                  {original ? <span>地圖系列<b>ESMO 原創</b></span> : <span>地圖類型<b>{map.type}</b></span>}
                  <span>我方適性<b style={{color:original ? GC.gray : fitC}}>{original ? "尚無評估" : fit.grade + (fit.score != null ? " "+fit.score : "")}</b></span>
                  <span>歷史勝率<b title={record?.historyGames ? record.historyWins+" 勝" : undefined}>{record?.historyGames
                    ? Math.round(record.historyWins*100/record.historyGames)+"% · "+record.historyGames+" 場" : "尚無紀錄"}</b></span>
                </span>
                <span className="cs-map-info" id={"info-"+map.key}>{original ? "原創場地 · 暫無獨立適性評估" :
                  <>{map.style} · 難度 {map.diff}<br/>{map.desc}<br/>吃重　{map.favors.map(statZh).join("、")}
                    {session?.origin?.kind !== "fixture" && <span style={{color:RISK_C[map.oppRisk] || GC.gray}}>　參考風險 {map.oppRisk}</span>}</>}</span>
              </button>
            );
          })}
        </div>

        <div className="cs-map-brief">
          <div>{currentMap && !activeOriginal && <><b>{currentMap.style}</b>　難度 {currentMap.diff} · 吃重 {currentMap.favors.map(statZh).join("、")}</>}
            {activeOriginal && <b>原創場地 · 暫無獨立適性評估</b>}
            {!currentMap && <b>查看各圖情報後，依序完成禁選。</b>}</div>
        {['mirage','dust2','inferno'].includes(currentMapKey)&&(!selection||selection.kind==='practice')&&<label style={{display:'flex',alignItems:'center',gap:10,minHeight:44,color:GC.blueL,fontSize:12}}><input data-testid="cs-original-map-prototype" type="checkbox" checked={prototype===currentMapKey} onChange={e=>setPrototype(e.target.checked?currentMapKey:null)} style={{width:22,height:22,accentColor:GC.gold}}/>體驗原創 {currentMapKey==='inferno'?'Foundry Circuit':currentMapKey==='dust2'?'Dune Terminal':'Confluence Station'}</label>}
        </div>
        <details className="cs-map-notes">
          <summary>查看地圖情報與適性</summary>
          {maps.map(map=>{
            const original = selection?.competitionPoolId === "original-v1" || (activeOriginal && currentMapKey === map.key);
            return <p key={map.key}><b>{original?csOriginalMapIdentity(map.key)?.name:map.name}</b>　{original ? "原創場地 · 暫無獨立適性評估" :
              <>{map.desc}　{map.style} · 難度 {map.diff} · 吃重 {map.favors.map(statZh).join("、")}{session?.origin?.kind !== "fixture" && " · 參考風險 "+map.oppRisk}</>}</p>;
          })}
        </details>
        {selection?.kind === "bo3" && selection.status === "resolved" && (
          <div data-testid="cs-bo3-map-order" style={{ marginBottom: 12, padding: 10, borderRadius: 10, border: "1px solid rgba(52,211,153,0.28)", background: "rgba(6,78,59,0.18)" }}>
            <div style={{ color: "#a7f3d0", fontSize: 12, fontWeight: 900, marginBottom: 6 }}>BO3 地圖順序</div>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>{selection.mapOrder.map((key, index) => <React.Fragment key={key}><span style={{ color: "#aebdd1", fontSize: 12 }}>M{index + 1}</span><MapChip mapKey={key} maps={maps} /></React.Fragment>)}</div>
          </div>
        )}

        <div className="cs-foot">
         {canContinue && <div role="status" className="cs-reveal" key={activeOriginal?.name ?? currentMap.name} style={{marginBottom:12}}>
          {selection?.kind === "bo3" ? "本局" : "出賽地圖"}　<strong>{activeOriginal?.name ?? currentMap.name}</strong>
          {selection?.kind === "bo3" && selection.mapOrder?.length === 3 && <>　決勝圖　{maps.find(m=>m.key===selection.mapOrder[2])?.name}</>}
        </div>}
          <button data-testid="cs-map-confirm" onClick={finish} disabled={!canContinue} className="cs-primary">
            {canContinue ? `確認地圖「${activeOriginal?.name ?? currentMap.name}」· 部署戰術` : playerTurn ? "請選擇要 "+PHASE_LABEL[selection.phase]+" 的地圖" : "等待 Veto 完成"}
          </button>
        </div>
      </div>
    </div>
  );
}
