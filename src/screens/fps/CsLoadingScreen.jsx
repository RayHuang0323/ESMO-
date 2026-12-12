// ============================================================================
//  screens/fps/CsLoadingScreen.jsx — CS 進場 Loading（Sprint23）
//
//  Legacy FPS 流程沒有獨立 Loading（prep→matching→tactic→battle 直入）；
//  本畫面依 Sprint23 規格新建，版面語彙沿用主幹 MOBA LoadingScreen 的
//  「兩隊對陣 + VS + 進度條」骨架，但內容是 CS 領域：
//    我方 5 人（PlayerFace + FPS 定位 + 關鍵能力）· 對手 Compulsary ·
//    選定地圖 · 選定戰術 · Loading Bar + 進場文案。
//  資料來源：profileStore.players（唯一選手來源）+ 選圖/戰術 config。
//  對手為引擎內建 Compulsary（不複製名單資料 → 誠實顯示「引擎內建陣容」）。
//  無 MOBA Hero 圖、無 heroDatabase（CS/MOBA 分離）。
//  C6C：進場過場不把經過時間當成真實資源下載百分比；完整比賽進度由 Battle
//  畫面的 MatchSession snapshot 摘要提供。
//
//  hotfix/cs-loading-rest-ux：**rigged 角色 readiness gate**。
//  舊版是固定 2.6 秒的過場，不等任何資源；9.2 MB 的角色 GLB 要到 Battle 掛上才開始下載
//  ⇒ 玩家先看到地圖、名字、血條，人物晚一整段下載時間才出現（4 Mbps 實測 72 秒）。
//  現在：掛載就開始 preload（賽前畫面其實更早就開始了），最短過場時間到了之後，
//  資產還沒好就停在這裡、誠實顯示「正在載入選手模型」，好了才進 Battle。
//  ⚠ 上限 RIG_WAIT_CAP_MS：網路再慢也不會把玩家卡死在 Loading；超過就照舊進場
//    （Battle 端既有的可見性契約與 60 秒保底不變）。載入失敗也直接放行。
//  ⚠ 不改 simulation、camera、平衡，也不加任何假人 fallback。
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCsStartingPlayers } from "./useCsStartingPlayers.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { FPS_WEIGHTS, statZh } from "../../data/playerModel.js";
import { fpsRolePresentation } from "../../battle/fps/fpsRoster.js";
import PlayerFace from "../../ui/PlayerFace.jsx";
import { csLoadMark } from "../../battle/fps/csLoadTiming.js";
import { preloadFpsCharacterAssets, fpsCharacterAssetState } from "../../battle/fps/presentation/FpsCharacterRenderer.js";
import { preloadFpsMajorMapImages, fpsMajorMapAssetState } from "../../battle/fps/presentation/fpsMajorMapAssets.js";
import { csFixtureOpponentSnapshot } from "../../battle/fps/csFixtureOpponent.js";
import { careerYearOf } from "../../platform/time/worldClock.js";
import { GC, FONT, MONO } from "../../ui/theme.js";

const ACC = "#fb923c";
const CT_C = "#38bdf8";
const LINES = ["確認出賽名單…", "準備比賽地圖…", "準備戰術部署…"];
const MIN_PRESENT_MS = 2600;
const RIG_WAIT_CAP_MS = 45000;
const RIG_WAIT_LINE = "正在載入選手模型…（第一次進場需要下載，之後會使用快取）";

/** 該選手 FPS 權重下最突出的能力（真實 stats × Legacy FPS_WEIGHTS，純展示） */
function keyStat(p) {
  let bk = null, bv = -1;
  for (const k in FPS_WEIGHTS) {
    const v = (p?.stats?.[k] ?? 0) * FPS_WEIGHTS[k];
    if (v > bv) { bv = v; bk = k; }
  }
  return bk ? { key: bk, zh: statZh(bk), val: p?.stats?.[bk] ?? 0 } : null;
}

export default function CsLoadingScreen({ config, onDone }) {
  const starters = useCsStartingPlayers();
  const team = useProfileStore((s) => s.team);
  const session = useProfileStore(s => s.matchmaking?.session);
  const days = useProfileStore(s => s.meta?.days ?? 1);
  const opponent = useMemo(() => csFixtureOpponentSnapshot({
    session, config, existingSimulation: Boolean(session?.activeMatch?.simulation?.snapshot), year: careerYearOf(days).year,
  }), [session, config, days]);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [rigState, setRigState] = useState(() => fpsCharacterAssetState());
  const [waitingRig, setWaitingRig] = useState(false);
  const [waitingMap, setWaitingMap] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const t0 = Date.now();
    csLoadMark("ui:cs-loading-mount", { rig: fpsCharacterAssetState() });
    preloadFpsCharacterAssets();
    preloadFpsMajorMapImages();
    let completed = false;
    let finishTimer = null;
    const finish = (reason) => {
      if (completed) return;
      completed = true;
      clearInterval(iv);
      csLoadMark("ui:cs-loading-rig-" + reason, { waitedMs: Date.now() - t0 });
      finishTimer = setTimeout(() => { csLoadMark("ui:cs-loading-done"); onDoneRef.current?.(); }, 250);
    };
    const iv = setInterval(() => {
      const elapsed = Date.now() - t0;
      const p = Math.min(100, Math.round((elapsed / MIN_PRESENT_MS) * 100));
      setPhaseIndex(Math.min(LINES.length - 1, Math.floor(p / (100 / LINES.length))));
      const rig = fpsCharacterAssetState();
      const mapAssets = fpsMajorMapAssetState();
      setRigState(rig);
      if (p < 100) return;
      if (mapAssets !== "ready" && mapAssets !== "failed") { setWaitingMap(true); return; }
      setWaitingMap(false);
      if (rig === "ready") finish("ready");
      else if (rig === "failed") finish("failed");
      else if (elapsed >= RIG_WAIT_CAP_MS) finish("timeout");
      else setWaitingRig(true);
    }, 60);
    return () => {
      clearInterval(iv);
      if (finishTimer) clearTimeout(finishTimer);
    };
  }, []);

  const line = waitingMap ? "正在載入地圖材質…" : waitingRig ? RIG_WAIT_LINE : LINES[phaseIndex];

  return (
    <div style={{ height: "100%", overflow: "auto", background: "#070a10", fontFamily: FONT, padding: "14px 12px 24px" }}>
      <div style={{ maxWidth: 460, margin: "0 auto" }}>
        {/* 對戰資訊列：地圖 + 戰術 */}
        <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 12 }}>
          <span style={{ background: `${ACC}22`, border: `1px solid ${ACC}66`, color: ACC, fontSize: 10, fontWeight: 800, borderRadius: 7, padding: "3px 10px" }}>🗺 {config?.mapName ?? "—"}</span>
          <span style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${GC.line}`, color: "#c8cdd6", fontSize: 10, fontWeight: 800, borderRadius: 7, padding: "3px 10px" }}>{config?.tacticEmoji ?? "🎯"} 戰術「{config?.tacticName ?? "未部署"}」</span>
        </div>

        {/* 我方 5 人 */}
        <div style={{ background: GC.card, border: `1px solid ${ACC}44`, borderRadius: 13, padding: "10px 12px", marginBottom: 10 }}>
          <div style={{ color: ACC, fontSize: 11, fontWeight: 900, marginBottom: 8 }}>{team?.name ?? "德國海豹"} <span style={{ color: GC.gray, fontWeight: 600, fontSize: 9 }}>（T 方進攻）</span></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {starters.map((p) => {
              const ks = keyStat(p);
              const roleView = fpsRolePresentation(p);
              return (
                <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <PlayerFace player={p} size={28} />
                  <span style={{ color: "white", fontSize: 11, fontWeight: 700, minWidth: 52 }}>{p.name}</span>
                  <span style={{ background: `${ACC}22`, color: ACC, fontSize: 8, fontWeight: 700, borderRadius: 4, padding: "1px 6px" }}>最擅長：{roleView.bestLabel}</span>
                  {roleView.taskLabel && <span style={{ background: "rgba(251,191,36,0.14)", color: GC.gold, fontSize: 8, fontWeight: 700, borderRadius: 4, padding: "1px 6px" }}>本場：{roleView.taskLabel}</span>}
                  {ks && <span style={{ marginLeft: "auto", color: GC.gray, fontSize: 9 }}>{ks.zh} <b style={{ color: "#e8ebf0", fontFamily: MONO }}>{ks.val}</b></span>}
                </div>
              );
            })}
            {starters.length < 5 && <div style={{ color: GC.gold, fontSize: 9 }}>出賽名單不足五人，本場使用預設備戰陣容。</div>}
          </div>
        </div>

        {/* VS */}
        <div style={{ textAlign: "center", color: "#5a606e", fontSize: 18, fontWeight: 900, letterSpacing: "0.3em", margin: "2px 0 10px" }}>VS</div>

        {/* 對手 */}
        <div style={{ background: GC.card, border: `1px solid ${CT_C}44`, borderRadius: 13, padding: "10px 12px", marginBottom: 16 }}>
          <div style={{ color: CT_C, fontSize: 11, fontWeight: 900, marginBottom: 4 }}>{opponent?.name ?? "Compulsary"} <span style={{ color: GC.gray, fontWeight: 600, fontSize: 9 }}>（CT 方防守）</span></div>
          <div style={{ color: GC.gray, fontSize: 9 }}>{opponent ? opponent.actors.map(p => `${p.fpsRole} ${p.name}`).join(" ／ ") : "預設五人陣容"}</div>
        </div>

        {/* C6C：不顯示不具 authority 的百分比；只提示目前正在準備哪個進場階段。 */}
        <div data-testid="cs-loading-state" data-rig-state={rigState} data-waiting-rig={waitingRig ? "1" : "0"} role="status" aria-live="polite" aria-busy="true" style={{ display: "flex", alignItems: "center", gap: 8, color: GC.gray, fontSize: 9, lineHeight: 1.4 }}>
          <span aria-hidden="true" style={{ width: 7, height: 7, flexShrink: 0, borderRadius: "50%", background: ACC, boxShadow: `0 0 0 4px ${ACC}22`, animation: "csLoadingPulse 1.2s ease-in-out infinite" }} />
          <span style={{ color: "#e8ebf0", fontWeight: 800 }}>正在準備比賽…</span>
          <span>{line}</span>
        </div>
        <style>{"@keyframes csLoadingPulse { 0%,100% { opacity: .45; transform: scale(.9); } 50% { opacity: 1; transform: scale(1.08); } }"}</style>
      </div>
    </div>
  );
}
