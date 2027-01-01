// ============================================================================
//  screens/fps/CsMatchScreen.jsx — CS 對戰畫面（Sprint22 建 → Sprint23 接完整流程）
//
//  Presentation：EsportsFPS3D（Legacy 3D CS 引擎）原封使用（embedded），
//    不重畫 FPS UI；HUD / 記分板 / 擊殺列 / 無線電 / 轉播運鏡全部是引擎內建。
//  Sprint23 接線（只加 props，引擎零修改）：
//    · config = 賽前流程輸出 {mapKey,mapName,tacticId,tacticName,tacticType,tacticalLayout,seed}
//      → 引擎 tactic/tacticType props（Legacy fpsRouter 同款吃法，EsportsGame.jsx:7629）。
//    · 戰術顯示於 Match Header（Sprint23 D 節要求）。
//    · 終局：引擎 onComplete 的 MatchResult → toCsMatchResult（CS 專屬契約，
//      非 MOBA BattleResult）→ onFinish 交給 AppShell 導向 CsResultScreen 入史。
//  相容：無 config（不經賽前流程）時退回 Sprint22 行為（seed 掛載隨機、地圖自選），
//    此時結果仍走契約與入史（訓練賽）。
// ============================================================================
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { installFpsSimWorker, lastFpsSimEstimateMs } from "../../battle/fps/fpsSimClient.js";
import EsportsFPS3D from "../../battle/fps/EsportsFPS3D.jsx";
// 樣式只由畫面載入；canonical 模組也被 Worker import，不能依賴 DOM。
import "../../battle/fps/fpsBattleHud.css";
import { useProfileStore } from "../../platform/profileStore.js";
import { toFpsRoster, CS_MAP_KEYS } from "../../battle/fps/fpsRoster.js";
import { csMapByKey } from "../../battle/fps/csPrepData.js";
import { toCsMatchResult } from "../../platform/contracts/CsMatchResult.js";
import { GC, FONT } from "../../ui/theme.js";
import {csFixtureOpponentSnapshot} from '../../battle/fps/csFixtureOpponent.js';
import {careerYearOf} from '../../platform/time/worldClock.js';
import CsLongMatchProgress from "./CsLongMatchProgress.jsx";
import { csLoadMark } from "../../battle/fps/csLoadTiming.js";
import { preloadFpsCharacterAssets } from "../../battle/fps/presentation/FpsCharacterRenderer.js";

//  hotfix/cs-resume-worker：Worker 模擬期間的進度。百分比依「上一次 Worker 實際耗時」估算（最多 95%，
//  超過估計後緩慢逼近 99%，不會假裝完成）；沒有紀錄時用 15 秒估。只讀時鐘，不碰模擬。
function CsSimulationProgress({ resuming, mapName }) {
  const seconds = useRef(null), bar = useRef(null);
  // TD-167：秒數與進度條直接寫進畫面，這裡不得有 React 更新。Worker 算完後，比賽畫面是以可中斷的 retry 繪製；
  // 等待畫面一更新，React 就丟掉還沒畫完的那一輪重來，較慢的裝置會永遠停在這裡。
  useEffect(() => {
    const t0 = performance.now(), est = lastFpsSimEstimateMs() ?? 15000;
    const id = setInterval(() => {
      const elapsed = performance.now() - t0;
      const pct = elapsed <= est ? (elapsed / est) * 95 : 95 + 4 * (1 - Math.exp(-(elapsed - est) / est));
      if (seconds.current) seconds.current.textContent = String(Math.floor(elapsed / 1000));
      if (bar.current) bar.current.style.width = `${Math.round(pct)}%`;
    }, 200);
    return () => clearInterval(id);
  }, []);
  return (
    <div data-testid="cs-resume-progress" role="status" aria-live="polite"
      style={{ margin: "24px auto", maxWidth: 360, padding: "18px 20px", borderRadius: 12, background: "rgba(10,16,28,0.94)", border: "1px solid rgba(147,197,253,0.45)", color: "#fff", boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}>
      <div style={{ fontSize: 15, fontWeight: 900, marginBottom: 4 }}>{resuming ? "正在回到比賽…" : "正在準備比賽…"}</div>
      <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 10 }}>還原 {mapName} 戰況 · 已等待 <span ref={seconds}>0</span> 秒</div>
      <div style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <div ref={bar} style={{ height: "100%", width: "0%", background: "linear-gradient(90deg,#3b82f6,#a78bfa)", transition: "width 200ms linear" }} />
      </div>
    </div>
  );
}

export default function CsMatchScreen({ config, onFinish, onBack }) {
  const players = useProfileStore((s) => s.players) ?? [];
  const team = useProfileStore((s) => s.team);
  const launch = useProfileStore((s) => s.matchmaking?.launch ?? null);
  const session = useProfileStore((s) => s.matchmaking?.session ?? null);
  const activeSnapshot = useProfileStore((s) => s.matchmaking?.session?.activeMatch?.simulation?.snapshot ?? null);
  // 判定一次，避免第一次保存 snapshot 之後把新比賽切回 legacy。
  const [sceneVersion] = useState(() => config?.sceneVersion ?? activeSnapshot?.sceneVersion ?? (activeSnapshot ? "legacy" : "major.v1"));
  // seed / 地圖：賽前流程有給就用（決定性重播鍵）；否則沿 Sprint22 掛載時決定一次
  const [seed] = useState(() => launch?.seed ?? config?.seed ?? ((Date.now() & 0xffff) | 1));
  const mapKey = config?.mapKey ?? CS_MAP_KEYS[seed % CS_MAP_KEYS.length];
  const mapName = sceneVersion==='major.v5'?'Foundry Circuit':sceneVersion==='major.v4'?'Dune Terminal':sceneVersion==='major.v3'?'Confluence Station':csMapByKey(mapKey)?.name ?? config?.mapName ?? mapKey;
  const matchLabel = session?.origin?.kind === "fixture"
    ? "CS 正式賽事"
    : session?.origin?.kind === "practice" ? "CS 快速練習" : "CS 一般對戰";
  //  CS Loading v2：量測用，只在第一次 render 記一個時間點。
  const loadMountMarked = useRef(false);
  if (!loadMountMarked.current) {
    loadMountMarked.current = true;
    csLoadMark("ui:cs-match-first-render");
    //  hotfix/cs-loading-rest-ux：「返回比賽」會跳過 CsLoadingScreen ⇒ 在同步模擬開跑前先起跑下載
    //  （同一個 promise；已在賽前／Loading 開始過就什麼都不做）。
    preloadFpsCharacterAssets();
  }
  //  hotfix/cs-resume-worker：註冊 Worker runner（不支援 Worker 的環境回 false ⇒ 維持原本的同步計算）
  const [workerReady] = useState(() => installFpsSimWorker());
  //  Milestone O1：以**出賽陣容**建立引擎名單（誰上場不再看陣列順序）
  const csLineup = useProfileStore((s) => s.csLineup);
  const roster = useMemo(() => toFpsRoster(players, csLineup), [players, csLineup]);
  const [opponentSnapshot] = useState(()=>csFixtureOpponentSnapshot({session,config,existingSimulation:Boolean(activeSnapshot),year:careerYearOf(useProfileStore.getState().meta?.days??1).year}));
  const [result, setResult] = useState(null); // 引擎原生 MatchResult
  const [replayMode, setReplayMode] = useState(false);
  const [replayMetadata, setReplayMetadata] = useState(null);
  const replayModeRef = useRef(false);
  const handleReplayModeChange = useCallback((mode, metadata = null) => {
    replayModeRef.current = Boolean(mode);
    setReplayMode(Boolean(mode)); setReplayMetadata(metadata);
  }, []);
  const progressRef = useRef({ frameIndex: Number(activeSnapshot?.frameIndex) || 0, totalFrames: 0, simulationTimeSec: Number(activeSnapshot?.simulationTimeSec) || 0, snapshot: activeSnapshot });
  // C6C：引擎初次 onProgress 會先回報 frame 0，再套用 persisted resume frame。
  // 只忽略這一筆 mount 初值，避免覆寫 MatchSession 權威游標；之後 seek 回 0 仍有效。
  const initialResumeFrame = useRef(Number(activeSnapshot?.frameIndex) || 0);
  const ignoredInitialResumeFrame = useRef(false);
  const lastProgressSave = useRef(0);
  const saveProgress = useCallback((progress, { paused = false, force = false } = {}) => {
    if (config?.c5cReview || replayModeRef.current) return;
    if (progress) {
      const frameIndex = Number(progress.frameIndex);
      if (initialResumeFrame.current > 0 && !ignoredInitialResumeFrame.current && frameIndex === 0) {
        ignoredInitialResumeFrame.current = true;
        return;
      }
      progressRef.current = progress;
    }
    const now = Date.now();
    if (!force && now - lastProgressSave.current < 1200) return;
    lastProgressSave.current = now;
    const p = progressRef.current;
    const st = useProfileStore.getState();
    st.saveActiveMatchSnapshot({
      mode: "cs",
      snapshot: p.snapshot,
      simulationTimeSec: p.simulationTimeSec,
      phase: "battle",
      config: { csConfig: { ...config, seed, sceneVersion,...(opponentSnapshot?{opponentSnapshot}:{}) } },
      status: paused ? "paused" : "active",
      now,
    });
  }, [config, seed, sceneVersion,opponentSnapshot]);
  const handleProgress = useCallback((progress) => saveProgress(progress), [saveProgress]);
  const handleBack = useCallback(() => {
    saveProgress(progressRef.current, { paused: true, force: true });
    onBack?.();
  }, [onBack, saveProgress]);
  useEffect(() => () => {
    saveProgress(progressRef.current, { paused: true, force: true });
  }, [saveProgress]);

  const csResult = useMemo(() => (result ? toCsMatchResult(result, {
    seed, mapKey, mapName,
    tacticId: config?.tacticId ?? null, tacticName: config?.tacticName ?? null, tacticType: config?.tacticType ?? null,
    roster,
  }) : null), [result, seed, mapKey, mapName, config, roster]);

  return (
    <div style={{ position: "relative", height: "100%", overflow: "auto", background: "#070a10", fontFamily: FONT }}>
      {/* Match Header：返回 + 對戰卡 + 地圖/戰術（不遮引擎自己的比分列） */}
      <div className="fps-cs-match-header" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", flexWrap: "wrap", background: GC.bg }}>
        <button onClick={handleBack} data-testid="leave-active-match" style={{ background: GC.card, border: `1px solid ${GC.line}`, borderRadius: 8, padding: "5px 12px", color: GC.blueL, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{replayMode ? "← 離開重播" : "← 暫停並離開"}</button>
        <span style={{ color: GC.blueL, fontSize: 13, fontWeight: 800, minWidth: 0, overflowWrap: "anywhere" }}>{replayMetadata?.teamName ?? team?.name ?? "德國海豹"} <span style={{ color: GC.gray, fontWeight: 600 }}>vs</span> {replayMetadata?.opponentName ?? opponentSnapshot?.name ?? "Compulsary"}</span>
        <span style={{ background: GC.card, border: `1px solid ${GC.line}`, color: GC.gold, fontSize: 10, fontWeight: 700, borderRadius: 5, padding: "1px 7px" }}>🗺 {replayMetadata ? replayMetadata.sceneVersion === 'major.v5' ? 'Foundry Circuit' : replayMetadata.sceneVersion === 'major.v4' ? 'Dune Terminal' : replayMetadata.sceneVersion === 'major.v3' ? 'Confluence Station' : csMapByKey(replayMetadata.mapKey)?.name ?? replayMetadata.mapKey : mapName}</span>
        {!replayMode && config?.tacticName && <span style={{ background: GC.card, border: `1px solid ${GC.line}`, color: GC.blueL, fontSize: 10, fontWeight: 700, borderRadius: 5, padding: "1px 7px" }}>戰術「{config.tacticName}」</span>}
        <span style={{ marginLeft: "auto", color: GC.gray, fontSize: 10 }}>{replayMode ? "保存重播" : matchLabel}</span>
      </div>
      {!roster && (
        <div style={{ margin: "0 10px 8px", padding: "6px 10px", borderRadius: 8, background: "rgba(251,146,60,0.12)", border: "1px solid rgba(251,146,60,0.4)", color: "#fed7aa", fontSize: 11 }}>
          名單不足 5 人，本場使用引擎內建示範陣容。
        </div>
      )}

      {/* C6C outer progress：只讀 MatchSession snapshot，不進入 C5C engine HUD。 */}
      {!replayMode && <details className="cs-match-detail" open={!!session?.series}>
        <summary>比賽進度與同步狀態</summary>
        <CsLongMatchProgress session={session} snapshot={activeSnapshot} config={{ ...config, mapKey, mapName }} />
      </details>}

      {/* hotfix/cs-resume-worker：模擬在 Web Worker 算的期間，顯示回到比賽的進度（主執行緒不再凍結） */}
      <Suspense fallback={<CsSimulationProgress resuming={Number(activeSnapshot?.frameIndex) > 0} mapName={mapName} />}>
        <EsportsFPS3D embedded asyncSimulation={workerReady} roster={roster ?? undefined} opponent={opponentSnapshot?.actors} oppName={opponentSnapshot?.name} mapKey={mapKey} sceneVersion={sceneVersion} seed={seed} tactic={config?.tacticId ?? undefined} tacticType={config?.tacticType ?? undefined} tacticalLayout={config?.tacticalLayout ?? undefined} teamName={team?.name} onComplete={setResult}
          resumeFrameIndex={Number(activeSnapshot?.frameIndex) || 0} onProgress={handleProgress} onReplayModeChange={handleReplayModeChange} />
      </Suspense>

      {/* 終局：引擎真實 MatchResult → CS 契約 → 賽後戰報（入史在 CsResultScreen） */}
      {!replayMode && csResult && (
        <div style={{ position: "sticky", bottom: 0, zIndex: 50, background: "rgba(7,10,16,0.96)", backdropFilter: "blur(8px)", borderTop: `1px solid ${GC.line}`, padding: "10px 14px" }}>
          <div style={{ maxWidth: 430, margin: "0 auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 16, fontWeight: 900, color: csResult.winner === "us" ? "#34d399" : "#f87171" }}>{csResult.winner === "us" ? "勝利" : "敗北"} {csResult.ourScore}:{csResult.enemyScore}</span>
              {csResult.mvp && <span style={{ color: "#fbbf24", fontSize: 11, fontWeight: 700 }}>隊內 MVP：{csResult.mvp.playerName}（Rating {csResult.mvp.rating}）</span>}
              <span style={{ marginLeft: "auto", color: "#5a606e", fontSize: 9 }}>{mapName}{config?.tacticName ? ` · ${config.tacticName}` : ""}</span>
            </div>
            {onFinish ? (
              <button onClick={() => onFinish(csResult)} style={{ width: "100%", minHeight: ["major.v1", "major.v2", "major.v3", "major.v4", "major.v5"].includes(sceneVersion) ? 44 : undefined, background: "linear-gradient(135deg,#fb923c,#f97316)", border: "1px solid #fdba74", borderRadius: 10, padding: "9px", color: "#1a1205", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>📊 查看賽後戰報 · 領取獎勵</button>
            ) : (
              <button onClick={onBack} style={{ width: "100%", minHeight: ["major.v1", "major.v2", "major.v3", "major.v4", "major.v5"].includes(sceneVersion) ? 44 : undefined, background: "linear-gradient(135deg,#3b82f6,#1d4ed8)", border: "1px solid #93c5fd", borderRadius: 10, padding: "9px", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>回到 Dashboard</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
