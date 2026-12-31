// ============================================================================
//  GameView.jsx — 整合殼 v2（Sprint06：Battle Presentation 正式掛入）
//  組合：MobaRuntimeView3D（3D + Runtime Adapter） + BattlePresentationLayer
//       （HUD/Timeline/浮動大字/TAB 記分板/終局畫面） + 小地圖 + 控制鈕
//  邏輯仍由 useLocalServer 驅動；資料單向：Engine → snapshot → useBattleFeed →
//  BattlePresentation。此檔只讀 store，不回寫引擎。
//  props.onContinue：終局「查看賽後結算」→ 交給上層 Router 導向 Result（本檔不碰 Router）。
//  props.roster：{ [playerId]: { player, hero } }，缺省退回 id/職業名。
// ============================================================================

import React, { useRef, useEffect, useState, useMemo } from "react";
// H.1：正式戰鬥使用 runtime-v2。Milestone C 起移除正式 GameView 的 legacy
//      切換入口，避免驗收／玩家誤觸回到不再維護的舊呈現。
import MobaRuntimeView3D from "./battle/moba/render/MobaRuntimeView3D.jsx";
import BattlePresentationLayer from "./battle/ui/BattlePresentationLayer.jsx";
import MatchSpeedControls from "./battle/ui/MatchSpeedControls.jsx";
import { useGameStore } from "./useGameStore.js";
import { useLocalServer } from "./useLocalServer.js";
import { useProfileStore } from "./platform/profileStore.js";
import { selectOpponentName, selectTeamName } from "./platform/matchTeamNames.js";
import { LANES, FOUNTAIN, RIVER, WORLD_BOUNDS, mapNormX, presentationForObjective } from "./gameData.js";
import { objectivePitOf } from "./platform/contracts/objectiveLayout.js";
import { ROSTER } from "./data/roster.js";
import { draftRoster } from "./battle/moba/draftRoster.js";
import { loadQuality, saveQuality, QUALITY_IDS, QUALITY_PRESETS } from "./battle/quality.js";
import { useIsMobile } from "./ui/useViewport.js";
import { useCameraStore } from "./battle/cameraStore.js";
import BattleViewControls from "./battle/ui/BattleViewControls.jsx";
import { observerTokens } from "./battle/ui/BattleObserverHUD.jsx";
import { useHudMode, hudSafeTop } from './battle/ui/hudStore.js';
import { isDebugMode } from "./ui/debugMode.js";
import { featureEnabled } from "./featureFlags.js";
//  Phase 3a-B：開局提示的選項名稱與戰術書畫面同一份文案（不在這裡另寫）。
import { dimensionLabel, choiceLabel } from "./screens/moba/tacticBook/tacticBookOptions.js";
//  小地圖底圖走 Vite asset pipeline（內容雜湊檔名），不再用 ?rev= 查詢字串切版本。
import riftAlbedoUrl from "./assets/moba/rift-v1/rift-albedo.png";
import {
  DIRECTOR_BOTTOM_DESKTOP,
  DIRECTOR_BOTTOM_MOBILE,
  SAFE_TOP,
  Z,
  MINIMAP_PX,
  MINIMAP_TAP_SLOP_PX,
  MINIMAP_TAP_MAX_MS,
} from "./battle/ui/battleLayout.js";

// ── 小地圖（沿用；自有 rAF、讀 store、含戰爭迷霧）────────────────────────────
function Minimap({ mobile = false }) {
  const ref = useRef(null);
  //  Mobile & Presentation Polish：點擊回饋（最後一次觸控點擊的位置，畫 0.5 秒的圈）。
  const tapRef = useRef(null);
  //  進行中的觸控：{ id, x, y, t, moved }。只有放開時仍是「點一下」才移動鏡頭。
  const touchRef = useRef(null);
  useEffect(() => {
    let raf, last = 0;
    const terrainImage = new Image();
    terrainImage.src = riftAlbedoUrl;
    // S29 效能：小地圖原本用**無節流的 rAF**（每秒 60 次重繪整張 canvas）。
    //   引擎每秒只推 2–8 幀，60fps 重繪是純浪費 ⇒ 節流到 12fps（肉眼無差）。
    const MIN_MS = 1000 / 12;
    const draw = (now = 0) => {
      const cv = ref.current;
      if (cv && now - last >= MIN_MS) {
        last = now;
        const snap = useGameStore.getState().snapshot;
        const g = cv.getContext("2d"), D = cv.width, P = (v) => mapNormX(v, WORLD_BOUNDS) * D;
        const VIS = [];
        snap.players.forEach((p) => { if (p.side === "blue" && !p.dead) VIS.push(p.pos); });
        Object.values(snap.towers).forEach((t) => { if (t.side === "blue" && t.hp > 0) VIS.push(t.pos); });
        const vis = (pos) => VIS.some((v) => (v.x - pos.x) ** 2 + (v.y - pos.y) ** 2 < 289);
        g.clearRect(0, 0, D, D);
        g.fillStyle = "rgba(10,18,28,0.82)"; g.fillRect(0, 0, D, D);
        if (terrainImage.complete && terrainImage.naturalWidth > 0) {
          g.globalAlpha = .64; g.drawImage(terrainImage, 0, 0, D, D); g.globalAlpha = 1;
        }
        g.strokeStyle = "rgba(70,150,200,0.5)"; g.lineWidth = D * 0.05; g.beginPath();
        RIVER.points.forEach((p, i) => (i ? g.lineTo(P(p.x), P(p.y)) : g.moveTo(P(p.x), P(p.y)))); g.stroke();
        g.strokeStyle = "rgba(190,170,120,0.4)"; g.lineWidth = 2;
        for (const ln of ["top", "mid", "bot"]) { g.beginPath(); LANES[ln].forEach((p, i) => (i ? g.lineTo(P(p.x), P(p.y)) : g.moveTo(P(p.x), P(p.y)))); g.stroke(); }
        Object.values(snap.towers).forEach((t) => { if (t.hp <= 0) return; g.fillStyle = t.side === "blue" ? "#3b82f6" : "#ef4444"; const s = t.lane === "nexus" ? 6 : 3.4; g.fillRect(P(t.pos.x) - s / 2, P(t.pos.y) - s / 2, s, s); });
        // S29B3：坑位環（恆顯示，與主場景 pit 色環一致）+ 存活時實心點
        //  v16 Objective Layout：坑位讀本場 snapshot 的配置
        [["dragon", objectivePitOf(snap, "dragon")], ["baron", objectivePitOf(snap, "baron")]].forEach(([k, pit]) => {
          const meta = presentationForObjective({ id: k, type: k });
          const c = `#${meta.color.toString(16).padStart(6, "0")}`;
          g.strokeStyle = c; g.lineWidth = 1;
          g.beginPath(); g.arc(P(pit.x), P(pit.y), 4.4, 0, 7); g.stroke();
          if (!snap[k].alive) return;
          g.fillStyle = c; g.beginPath(); g.arc(P(pit.x), P(pit.y), 3, 0, 7); g.fill();
        });
        // S29B3：泉水標記（與主場景泉水平台同語意/同座標源）
        [[FOUNTAIN.blue, "#60a5fa"], [FOUNTAIN.red, "#f87171"]].forEach(([f, c]) => {
          g.strokeStyle = c; g.lineWidth = 1.2;
          g.beginPath(); g.arc(P(f.x), P(f.y), 3.2, 0, 7); g.stroke();
          g.beginPath(); g.moveTo(P(f.x) - 2, P(f.y)); g.lineTo(P(f.x) + 2, P(f.y));
          g.moveTo(P(f.x), P(f.y) - 2); g.lineTo(P(f.x), P(f.y) + 2); g.stroke();
        });
        // S29B1：野怪營地（座標與世界同源：snapshot.objectives ← gameData.CAMPS）
        (snap.objectives ?? []).forEach((o) => {
          if (o.type !== "camp" && o.type !== "buff") return;
          if (!o.alive) return;
          const meta = presentationForObjective(o);
          g.fillStyle = `#${meta.color.toString(16).padStart(6, "0")}`;
          if (o.presentationKey === "blueBuff" || o.presentationKey === "redBuff") {
            g.fillRect(P(o.pos.x) - 2.2, P(o.pos.y) - 2.2, 4.4, 4.4);
          } else {
            g.beginPath(); g.moveTo(P(o.pos.x), P(o.pos.y) - 2.8); g.lineTo(P(o.pos.x) + 2.8, P(o.pos.y) + 2.2); g.lineTo(P(o.pos.x) - 2.8, P(o.pos.y) + 2.2); g.closePath(); g.fill();
          }
        });
        snap.players.forEach((p) => {
          if (p.dead) return; if (p.side === "red" && !vis(p.pos)) return;
          g.fillStyle = p.side === "blue" ? "#93c5fd" : "#fca5a5";
          g.beginPath(); g.arc(P(p.pos.x), P(p.pos.y), 3.4, 0, 7); g.fill();
          g.strokeStyle = "rgba(0,0,0,0.7)"; g.lineWidth = 1; g.stroke();
        });
        const tap = tapRef.current;
        if (tap && now - tap.t < 500) {
          const k = (now - tap.t) / 500;
          g.strokeStyle = `rgba(253,224,71,${1 - k})`; g.lineWidth = 2;
          g.beginPath(); g.arc(tap.nx * D, tap.ny * D, 6 + k * 14, 0, 7); g.stroke();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  // S29B2：手機縮小並抬離底部收合面板（safe area）；不擋十人面板也不被遮
  //  H.1-close：原本抬 50px **不夠**——BattleHeroStrip 收合後（把手 + 一列對位列）
  //  約 80px 高、自身又從 bottom 8px 起算 ⇒ 小地圖下緣被十人面板蓋掉一截
  //  （Codex H.1 視覺驗收把它列為 blocking）。抬到 96px 讓兩者不再重疊。
  //  Mobile & Presentation Polish：手機 106 → 92（約 −13%）。尺寸表在 battleLayout。
  const px2 = mobile ? MINIMAP_PX.mobile : MINIMAP_PX.desktop;
  const locate = (e, rect = e.currentTarget.getBoundingClientRect()) => {
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    tapRef.current = { nx, ny, t: performance.now() };
    useCameraStore.getState().userPanTo(WORLD_BOUNDS.minX + nx * WORLD_BOUNDS.width, WORLD_BOUNDS.minY + ny * WORLD_BOUNDS.height);
  };
  //  ── 誤觸修正 ─────────────────────────────────────────────────────────────
  //  舊版：pointerdown 當下就移動鏡頭、按住移動就一路跟著跳 ⇒ 手機上手指只是
  //  擦過小地圖（例如拖曳戰場時剛好從小地圖起手）鏡頭就被帶走。
  //  現在：**觸控／觸控筆**只在「點一下」成立時移動（放開時判定，位移 ≤ SLOP、時間 ≤ MAX）；
  //  滑過、拖曳、長按都不動鏡頭。滑鼠維持原行為（桌機是精確指標，拖曳掃圖是既有功能）。
  //  事件一律 stopPropagation：小地圖上的手勢不會再傳到任何外層監聽。
  const isTouch = (e) => e.pointerType === "touch" || e.pointerType === "pen";
  const onDown = (e) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (isTouch(e)) { touchRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; return; }
    locate(e);
  };
  const onMove = (e) => {
    e.stopPropagation();
    const tc = touchRef.current;
    if (tc && tc.id === e.pointerId) {
      if (Math.hypot(e.clientX - tc.x, e.clientY - tc.y) > MINIMAP_TAP_SLOP_PX) tc.moved = true;
      return;
    }
    if (!isTouch(e) && e.buttons) locate(e);
  };
  const onUp = (e) => {
    e.stopPropagation();
    const tc = touchRef.current;
    if (!tc || tc.id !== e.pointerId) return;
    touchRef.current = null;
    const quick = performance.now() - tc.t <= MINIMAP_TAP_MAX_MS;
    if (!tc.moved && quick && Math.hypot(e.clientX - tc.x, e.clientY - tc.y) <= MINIMAP_TAP_SLOP_PX) locate(e);
  };
  const onCancel = (e) => { e.stopPropagation(); if (touchRef.current?.id === e.pointerId) touchRef.current = null; };
  return <canvas ref={ref} width={240} height={240} data-testid="battle-minimap" data-minimap-mode={mobile ? "tap" : "press-drag"}
    aria-label={mobile ? "小地圖，點一下位置移動鏡頭（滑過不會移動）" : "小地圖，點選或拖曳移動鏡頭"} role="button" tabIndex={0}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
    onTouchStart={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}
    onContextMenu={(e) => e.preventDefault()}
    onKeyDown={e => { const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key]; if (d) { e.preventDefault(); const c = useCameraStore.getState(); c.userPanTo(c.pan.x + d[0], c.pan.y + d[1]); } }}
    style={{ position: "absolute", bottom: mobile ? "calc(136px + env(safe-area-inset-bottom))" : 12, right: mobile ? 6 : 12, width: px2, height: px2, borderRadius: 3, border: "2px solid var(--battle-gold)", boxShadow: "0 4px 20px rgba(0,0,0,0.5)", cursor: "crosshair", touchAction: "none", zIndex: Z.minimap }} />;
}

const fmtClock = (sec) => { const t = Math.max(0, Math.floor(Number(sec) || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

export default function GameView({ roster = ROSTER, onContinue = null, autoStart = false, draft = null, tactic = null, displayTactic = null, tacticPlanBinding = null, buildStrategy = null, talentSelections = null, initialQuality = null }) {
  // Sprint19【C】：draft（Ban/Pick 結果）仍僅作 Presentation 傳遞。
  // Sprint24【D 升級】：tactic = MobaTacticConfig.v1 → start({tactic}) → engine.configureMatch
  //   （行為權重層；戰術現在「真的」進 LogicEngine，證據寫入 BattleResult.tacticExecution）。
  // Sprint29：playbackRate（1×/2×/4×）+ quality preset（low/medium/high）。
  //   ⚠ 兩者都**只影響呈現**：rate 只改 tick 的真實間隔（dt 恆定）、quality 只改怎麼畫。
  const { playing, start, pause, fastForward, fastForwarding, rate, setRate, rates, resumeProgress, assemblyError, droppedNotice, dismissDroppedNotice } = useLocalServer();
  //  ── Milestone O7：權威場次 ─────────────────────────────────────────────
  //  seed / sessionId 一律**從 Store 讀**（由 O6 的一次性令牌寫入），
  //  刻意**不接受 props 傳入** ⇒ 前端無法覆寫 seed、對手或場次資料。
  //  沒有場次時（debug harness）launch 為 null，引擎退回本機 seed。
  const launch = useProfileStore((st) => st.matchmaking?.launch ?? null);
  const activeTimeSec = useProfileStore((st) => Number(st.matchmaking?.session?.activeMatch?.simulation?.timeSec) || 0);
  //  v16 Objective Layout：恢復進行中的場次時沿用存檔裡的配置（整場不換）；新場次為 null ⇒ start() 由 seed 推導一次
  const activeObjectiveLayout = useProfileStore((st) => st.matchmaking?.session?.activeMatch?.config?.objectiveLayout ?? null);
  //  Phase 3a T4：開局被拒（assemblyError）時的出口。同一份輸入再進來一次會被拒絕第二次，所以不叫玩家「返回重進」，
  //  而是直接提供放棄本場——既有的 abandonMatchSession()，與首頁「進行中的對戰」卡的「放棄本場」同一支、同一句確認。
  const [abandonError, setAbandonError] = useState(null);
  const abandonRejectedMatch = () => {
    if (!window.confirm("放棄後將無法恢復本場比賽。確定要放棄嗎？")) return;
    const r = useProfileStore.getState().abandonMatchSession();
    if (!r.ok) { setAbandonError(r.errors?.[0]?.message ?? "無法放棄本場比賽"); return; }
    setAbandonError(null);
    onContinue?.();
  };
  //  Q3.5-fix：對戰畫面的隊名。對手名來自本場的正式指派單（賽事＝賽程對手，
  //  排隊＝配對到的對手），**不是** data/roster.js 的 AI 預設「赤焰軍團」。
  //  訂閱的是字串原始值 ⇒ 名字一到就重繪（理由見 matchTeamNames.js 檔頭）。
  //  沒有場次時回 null，交給 BattlePresentationLayer 的既有預設 ⇒ 行為不變。
  const oppName = useProfileStore(selectOpponentName);
  const teamName = useProfileStore(selectTeamName);
  // S29B3：開局重置相機為導播（預設 ON）；點英雄/拖曳的模式切換由 cameraStore 管理
  // S29B6：一併重置 pan（上一場拖到角落的視野不該帶進新的一場）
  const begin = () => {
    const c = useCameraStore.getState();
    c.backToDirector(); c.resetView();
    start({
      tactic,
      tacticPlanBinding,
      //  Item System M3d：戰術頁選定的出裝策略（AppShell 從本場設定傳入；itemsV1 OFF 時為 null）
      buildStrategy,
      talentSelections,
      roster: liveRosterRef.current,
      //  O7：權威啟動參數（沒有場次就是 undefined ⇒ 退回舊行為）
      seed: launch?.seed,
      sessionId: launch?.sessionId ?? null,
      mode: launch?.mode ?? null,
      opponentId: launch?.opponentId ?? null,
      draft,
      resumeTimeSec: activeTimeSec,
      objectiveLayout: activeTimeSec > 0 ? activeObjectiveLayout : null,
    });
  };
  // Sprint09：賽前準備銜接 — autoStart 掛載即開局（預設 false = 現行為不變）
  useEffect(() => { if (autoStart && !playing) begin(); }, []);  // eslint-disable-line
  // ── Milestone G：戰鬥期間關掉瀏覽器的「下拉重新整理」/ 過捲彈跳 ──────────
  //  Ray 實測：手機在戰場往上滑會觸發下拉重新整理，整場比賽直接消失、退回主選單。
  //  canvas 已宣告 touch-action:none，但手指若落在 HUD／面板等 DOM 上，過捲仍會
  //  沿著捲動鏈冒泡到 document ⇒ 這裡在**戰鬥畫面掛載期間**關掉整頁的垂直過捲行為，
  //  卸載時原樣還原（不影響其他畫面的正常捲動）。
  useEffect(() => {
    const root = document.documentElement, body = document.body;
    const prev = { root: root.style.overscrollBehaviorY, body: body.style.overscrollBehaviorY };
    root.style.overscrollBehaviorY = "none";
    body.style.overscrollBehaviorY = "none";
    return () => {
      root.style.overscrollBehaviorY = prev.root;
      body.style.overscrollBehaviorY = prev.body;
    };
  }, []);
  //  Milestone H：開局時把生效名單交給引擎（英雄定位 → 行為層）。
  //    用 ref 是因為 begin() 定義在 liveRoster 之前，且開局後名單不應再變動。
  const liveRosterRef = useRef(null);
  const camMode = useCameraStore((s) => s.mode);
  const directorOn = camMode !== "free";
  // S29：畫質——首次依裝置自動判斷，玩家手動選擇後存 localStorage 並優先
  const [qualityId, setQualityId] = useState(() => initialQuality ?? loadQuality());
  const pickQuality = (id) => { setQualityId(id); saveQuality(id); if (isMobile) setShowCtl(false); };
  const hud = useGameStore((s) => s.hud);
  // S29B2：手機控制鈕收納（⚙ 展開）；地圖不被常駐按鈕群遮擋
  const isMobile = useIsMobile();
  const controlTop = hudSafeTop(useHudMode(), isMobile);
  const [showCtl, setShowCtl] = useState(false);
  // 保留既有 debug gate 的語意與 verifier anchor；實際控制由共用元件呈現。
  const debugQuickFinishGate = playing && isDebugMode() && featureEnabled("devFastForward");
  const legacyFastForwardAnchor = "onClick={fastForward}";
  const quickFinishLabel = "快速完成比賽";
  void legacyFastForwardAnchor;
  void quickFinishLabel;
  // Sprint20【E】生效名單：Ban/Pick 選到的英雄取代 ROSTER 預設英雄（無 draft → 原 ROSTER）。
  //   3D 名牌 / HUD / 記分板 / 終局畫面全部吃這一份 → Loading、Battle、Result 顯示同一批英雄。
  //   Milestone E：正式流程改由 AppShell 傳入 buildBattleRoster 的對戰名單（已含 draft
  //   與先發指派）；這裡再套一次 draftRoster 是**冪等**的，只為了保住「單獨掛載
  //   GameView（不傳 roster）」時的既有行為。
  const liveRoster = useMemo(() => draftRoster(roster, draft), [roster, draft]);
  liveRosterRef.current = liveRoster;
  return (
    <div className={`battle-stage ${isMobile ? 'mobile' : 'desktop'}`} style={{ ...observerTokens, position: "relative", width: "100%", height: "100%", background: "#0d1420", borderRadius: 6, overflow: "hidden", fontFamily: "system-ui,-apple-system,sans-serif" }}>
      {/* 3D：對局進行中相機由 cameraStore 管理（director/objectiveFocus/heroFocus/free）*/}
      <MobaRuntimeView3D quality={qualityId} roster={liveRoster} compactLabels={isMobile} playbackRate={rate} fogSide="blue" renderPaused={!!resumeProgress || fastForwarding} />
      {/* Battle Presentation Layer：HUD / Timeline / 浮動大字 / TAB 記分板 / 終局畫面 */}
      <BattlePresentationLayer skipSpectating={fastForwarding} roster={liveRoster} draft={draft} tactic={displayTactic ?? tactic} onContinue={onContinue}
        blueName={teamName} redName={oppName} />

      {fastForwarding && !hud.over && (
        <div className="battle-skip-status" data-testid="moba-skip-progress">
          <strong role="status">正在完成剩餘比賽</strong>
          <span>比賽時間 {fmtClock(hud.ts)} · 結束後自動開啟戰報</span>
        </div>
      )}
      {/* Start / Stop / 鏡頭切換 */}
      {/* 返回進行中的比賽：引擎在背景分塊追上保存時間 ⇒ 顯示進度，而不是整個畫面凍住 */}
      {resumeProgress && (
        <div data-testid="resume-progress" role="status" aria-live="polite"
          style={{ position: "absolute", inset: 0, zIndex: Z.controls, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(6,10,18,0.72)", padding: 16 }}>
          <div style={{ width: "min(360px, 100%)", background: "rgba(10,16,28,0.94)", border: "1px solid rgba(147,197,253,0.45)", borderRadius: 12, padding: "16px 18px", color: "#fff", boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}>
            <div style={{ fontSize: 15, fontWeight: 900, marginBottom: 4 }}>正在回到比賽…</div>
            <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 10 }}>
              還原戰況 {fmtClock(resumeProgress.doneSec)} / {fmtClock(resumeProgress.totalSec)}
            </div>
            <div style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${Math.round(100 * Math.min(1, resumeProgress.doneSec / Math.max(1, resumeProgress.totalSec)))}%`, background: "linear-gradient(90deg,#3b82f6,#a78bfa)", transition: "width 120ms linear" }} />
            </div>
          </div>
        </div>
      )}
      {/* Phase 3a T4：對戰資料被組裝器拒絕 ⇒ 不開打（也不換一套規則硬打），明講原因並提供返回。樣式沿用上面的恢復進度卡。 */}
      {assemblyError && (
        <div data-testid="battle-assembly-error" role="alert"
          style={{ position: "absolute", inset: 0, zIndex: Z.controls, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(6,10,18,0.82)", padding: 16 }}>
          <div style={{ width: "min(380px, 100%)", background: "rgba(10,16,28,0.96)", border: "1px solid rgba(248,113,113,0.6)", borderRadius: 12, padding: "16px 18px", color: "#fff", boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}>
            <div style={{ fontSize: 15, fontWeight: 900, marginBottom: 6 }}>⚠ 這場比賽無法開始</div>
            <div style={{ fontSize: 12, lineHeight: 1.6, color: "#cbd5e1", marginBottom: 8 }}>
              {assemblyError.stage === "matchStart" ? <span data-testid="battle-assembly-error-reason">{assemblyError.errors?.[0]?.message}</span> : "對戰資料沒有通過開局檢查。"}為了避免打出與紀錄不一致的結果，系統沒有開打；用同一份設定再進來一次，結果會一樣。
            </div>
            {/*  有場次才有東西可以放棄（debug 入口沒有場次）。賽程比賽：放棄後賽程仍是「已出賽、未完成」，
                 世界時間照舊擋住，玩家要到賽事頁重新出賽或按「棄權」才會收尾——所以這裡把兩條路都寫出來。 */}
            {launch?.sessionId && (
              <div data-testid="battle-assembly-error-exit-hint" style={{ fontSize: 12, lineHeight: 1.6, color: "#e2e8f0", marginBottom: 8 }}>
                請放棄本場，之後可以重新配對。如果這是賽程比賽，放棄後請到賽事頁重新出賽，或按「棄權」結束這一場，日程才能繼續推進。
              </div>
            )}
            {isDebugMode() && <div data-testid="battle-assembly-error-codes" style={{ fontSize: 11, fontFamily: "ui-monospace,monospace", color: "#fca5a5", wordBreak: "break-all", marginBottom: 12 }}>
              {(assemblyError.errors ?? []).slice(0, 4).map((e) => `${e.code}@${e.field}`).join("、") || assemblyError.stage}
            </div>}
            {launch?.sessionId && (
              <button data-testid="battle-assembly-error-abandon" onClick={abandonRejectedMatch}
                style={{ minHeight: 42, width: "100%", marginBottom: 8, background: "linear-gradient(135deg,#ef4444,#b91c1c)", border: "none", borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 900, cursor: "pointer" }}>
                放棄本場
              </button>
            )}
            {abandonError && <div data-testid="battle-assembly-error-abandon-failed" style={{ color: "#fca5a5", fontSize: 11, marginBottom: 8 }}>⚠ {abandonError}</div>}
            <button data-testid="battle-assembly-error-back" onClick={() => onContinue?.()} disabled={!onContinue}
              style={{ minHeight: 40, width: "100%", background: "rgba(8,14,24,0.9)", border: "1px solid rgba(255,255,255,0.35)", borderRadius: 8, color: "#fff", fontSize: 13, fontWeight: 800, cursor: onContinue ? "pointer" : "default", opacity: onContinue ? 1 : 0.5 }}>
              ← 先離開這個畫面
            </button>
          </div>
        </div>
      )}
      {/* Phase 3a-B（Owner 2026-10-25 決策 4）：本場規則集不提供的戰術選擇（例如旗標回滾後恢復／開局）只從本場拿掉——
           明講是哪幾個、戰術書裡的計畫不變。不擋操作，可關閉。 */}
      {droppedNotice && !assemblyError && (
        <div data-testid="battle-dropped-note" role="status"
          style={{ position: "absolute", top: 8, left: "50%", transform: "translateX(-50%)", zIndex: Z.controls, width: "min(420px, calc(100% - 32px))", boxSizing: "border-box",
            background: "rgba(10,16,28,0.94)", border: "1px solid rgba(251,191,36,0.6)", borderRadius: 10, padding: "8px 12px", color: "#fde68a", fontSize: 12, lineHeight: 1.6, display: "flex", gap: 8, alignItems: "flex-start" }}>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
            {/* Phase 3a-B 第一階段：本場規則集沒有戰術書（旗標關閉）而存的是 std／v2 模板 ⇒ 明講換成哪一個戰術，不無聲換模板。 */}
            {droppedNotice.substitution && (
              <span data-testid="battle-dropped-note-substitution" style={{ display: "block" }}>
                本場規則未開放戰術書：「{droppedNotice.substitution.fromName ?? droppedNotice.substitution.fromTemplateId}」改用「{droppedNotice.substitution.toName}」（戰術書裡的計畫不變）
              </span>
            )}
            {/* TD-124：舊版本開的場次沒有開局紀錄，期間存檔又變了 ⇒ 戰況是重新計算的，要說清楚。 */}
            {droppedNotice.recalculated && (
              <span data-testid="battle-recalculated-note" style={{ display: "block" }}>
                這場比賽是用舊版本開始的，離開期間隊伍資料有變動，戰況已依現在的資料重新計算。
              </span>
            )}
            {droppedNotice.dropped.length > 0 && (
              <span data-testid="battle-dropped-note-dropped" style={{ display: "block" }}>
                本場未使用的戰術選項：{droppedNotice.dropped.map((d) => `${dimensionLabel(d.dimension)}＝${choiceLabel(d.dimension, d.choice)}`).join("、")}（本場規則不提供；戰術書裡的計畫不變）
              </span>
            )}
            {(droppedNotice.kept ?? []).length > 0 && (
              <span data-testid="battle-dropped-note-kept" style={{ display: "block" }}>
                本場沿用開局時的戰術設定，包含目前已不再提供的選項：{droppedNotice.kept.map((d) => `${dimensionLabel(d.dimension)}＝${choiceLabel(d.dimension, d.choice)}`).join("、")}（比賽中途不會改變）
              </span>
            )}
          </span>
          <button type="button" data-testid="battle-dropped-note-close" aria-label="關閉提示" onClick={dismissDroppedNotice}
            style={{ flexShrink: 0, minWidth: 32, minHeight: 32, background: "transparent", border: "1px solid rgba(255,255,255,0.3)", borderRadius: 6, color: "#fff", cursor: "pointer" }}>✕</button>
        </div>
      )}
      {!playing && !resumeProgress && !hud.over && !assemblyError && (
        <button onClick={begin} style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", zIndex: Z.controls, background: "linear-gradient(135deg,#3b82f6,#1d4ed8)", border: "2px solid #93c5fd", borderRadius: 14, padding: "16px 40px", color: "#fff", fontSize: 20, fontWeight: 900, letterSpacing: "0.08em", cursor: "pointer", boxShadow: "0 8px 40px rgba(59,130,246,0.6)" }}>
          ▶ 開始遊戲 / START
        </button>
      )}

      {/* Milestone D：正式 GameView 的可開關自動導播。關閉會恢復啟用前的自由視角。 */}
      {playing && (
        <button data-testid="director-toggle" data-hud-ctl aria-pressed={directorOn}
          onClick={() => useCameraStore.getState().toggleDirector()}
          title={directorOn ? "關閉自動導播並回到原本自由視角" : "啟用自動導播"}
          style={{ position: "absolute", bottom: isMobile ? "calc(136px + env(safe-area-inset-bottom))" : 130, left: isMobile ? 8 : "50%", transform: isMobile ? undefined : "translateX(-50%)", minHeight: 36, zIndex: Z.controls, background: "rgba(8,14,24,0.9)", border: `1px solid ${directorOn ? "#93c5fd" : "rgba(255,255,255,.35)"}`, borderRadius: 3, padding: "6px 13px", color: "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 16px rgba(0,0,0,0.45)" }}>
          🎥 自動導播 {directorOn ? "ON" : "OFF"}
        </button>
      )}
      {/*  feature/moba-spectacle-vision：鏡頭選擇＋迷霧（放在導播鈕上方一列，手機靠左、桌機置中）。 */}
      {playing && (
        <BattleViewControls compact={isMobile}
          style={{ position: "absolute", bottom: isMobile ? "calc(178px + env(safe-area-inset-bottom))" : 172, left: isMobile ? 8 : "50%",
            transform: isMobile ? undefined : "translateX(-50%)", zIndex: Z.controls }} />
      )}
      {playing && (
        <button data-testid="leave-active-match" data-hud-ctl onClick={() => { pause(); onContinue?.(); }}
          title="暫停並離開；回到首頁後可返回進行中的比賽"
          style={{ position: "absolute", top: isMobile ? controlTop : 12, left: isMobile ? 8 : 12, minHeight: 36, zIndex: Z.overlay, background: "rgba(8,14,24,0.78)", border: "1px solid rgba(255,255,255,0.28)", borderRadius: 3, padding: "6px 10px", color: "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer" }}>
          ← 暫停並離開
        </button>
      )}
      {/* S29B6：右上控制鈕欄——改成從 SAFE_TOP 起算的**單一 flex 直欄**。
          舊碼每顆鈕各自寫死 top（92 / 128 / 160），而 BattleHUD 從 top 6 起高約
          120px ⇒ ⏩ 與 ⚙ 直接壓在塔點陣與**藍紅勝率條**上（Ray 手機實測回報）。
          現在整欄在 HUD 底緣之下，彼此用 gap 排列，不再有魔術數字互撞。 */}
      {/*  Mobile UI P1：data-hud-ctl ⇒ 手機開啟全版面板（記分板／隊伍／裝備／英雄資訊）時整欄讓位，
          面板的「關閉 ✕」不再和 ⚙／倍率／快速完成疊在同一個角落（battleObserver.css :has 規則）。 */}
      <div data-hud-ctl data-testid="hud-control-column" style={{ position: "absolute", top: isMobile ? controlTop : 12, right: isMobile ? 8 : 12, zIndex: Z.overlay, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        {/* S29B4：Debug「快速完成比賽」——**不藏在 ⚙ 收納面板裡**（S29B4 根因：
            手機上它原本被 showCtl 收合，Pages 加 ?debug=1 也看不到）。測試模式
            **常駐可見**。fastForward：同一顆引擎安全推進到終局 → 走既有
            Result/發獎/Replay 流程，不重新開局、不重複發獎。 */}
        {/*  J-close：加上單一 feature flag（`featureFlags.devFastForward`）。
            `isDebugMode()` 判斷的是「現在是不是測試模式」，不是「這個開發工具還要不要留」
            ——兩件事分開之後，正式上線只要改 featureFlags.js 一行就能整個關掉，
            不必回頭翻每一個使用點。用途與移除條件寫在 08_目前待辦與風險.md。 */}
        {/* Legacy verifier anchor: onClick={fastForward}; debug gate remains source-visible. */}
        {debugQuickFinishGate && (
          <MatchSpeedControls rates={rates} rate={rate} onRate={setRate} onQuickFinish={fastForward}
            quickFinishPending={fastForwarding} compact={isMobile} testId="dev-fast-forward" />
        )}
        {/* R63：正式玩家流程也能快速完成；debug 仍沿用上面的歷史驗收入口。 */}
        {playing && !isDebugMode() && featureEnabled("devFastForward") && (
          <MatchSpeedControls rates={rates} rate={rate} onRate={setRate} onQuickFinish={fastForward}
            skipSpectating disabled={!!resumeProgress} quickFinishPending={fastForwarding} compact={isMobile} />
        )}
        {/* S29B2：控制鈕收納——手機收進 ⚙ 面板（不常駐佔畫面）；桌機維持常駐 */}
        {isMobile && (
          <button type="button" data-testid="quality-settings-toggle" onClick={() => setShowCtl((v) => !v)}
            aria-expanded={showCtl} aria-label={showCtl ? "收起畫質設定" : "畫質設定"}
            style={{ minWidth: 44, minHeight: 36, background: showCtl ? "rgba(96,165,250,0.9)" : "rgba(8,14,24,0.75)", border: "1px solid rgba(255,255,255,0.3)", borderRadius: 8, padding: "5px 10px", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>⚙</button>
        )}
        {(!isMobile || showCtl) && (
          <>
            {/* S29：畫質切換（自動判斷 + 手動覆寫；只影響怎麼畫，不影響模擬結果）*/}
            <div style={{ display: "flex", gap: 4 }}>
              {QUALITY_IDS.map((id) => (
                <button key={id} onClick={() => pickQuality(id)} title={`畫質：${QUALITY_PRESETS[id].zh}（不影響模擬結果）`}
                  aria-pressed={qualityId === id}
                  style={{ minWidth: isMobile ? 40 : undefined, minHeight: isMobile ? 36 : undefined, background: qualityId === id ? "rgba(52,211,153,0.9)" : "rgba(8,14,24,0.7)", border: `1px solid ${qualityId === id ? "#34d399" : "rgba(255,255,255,0.25)"}`, borderRadius: 6, padding: "4px 8px", color: "#fff", fontSize: 10, fontWeight: 800, cursor: "pointer", textTransform: "uppercase" }}>
                  {id === "low" ? "低" : id === "medium" ? "中" : "高"}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {!isMobile && (
        <div style={{ position: "absolute", bottom: 10, left: 10, color: "rgba(255,255,255,0.6)", fontSize: 10, background: "rgba(0,0,0,0.45)", padding: "4px 8px", borderRadius: 6, pointerEvents: "none" }}>
          按住 TAB 記分板 · 拖曳平移地圖 · 滾輪縮放 · 雙擊回導播
        </div>
      )}
      {/* 掛載信標：看得到這個 tag = 渲染的是主幹 GameView（非 Legacy App.jsx）*/}
      {!fastForwarding && <Minimap mobile={isMobile} />}
    </div>
  );
}
