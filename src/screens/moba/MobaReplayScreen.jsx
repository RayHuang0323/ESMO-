// ============================================================================
//  screens/moba/MobaReplayScreen.jsx — MOBA 賽後重播（Sprint26 MVP / 29B6 真實戰場）
//
//  ⚠ 鐵律：本畫面**只播放 MobaReplay.v1 已保存的 frames**。
//    · 不 import LogicEngine、不呼叫 tick() —— 不是重新模擬。
//    · 不碰 profileStore / seasonStore / battleStore / useGameStore —— 重播不可能
//      再次發獎、再次入史、再次加 XP / money / fans。
//    · 資料源 = `createReplaySource(replay)`（唯讀 adapter），**不是 live store**。
//
//  ── S29B6：重播 = 真實比賽戰場 ─────────────────────────────────────────
//  29B5 之前重播只是一張自己的 SVG 俯視圖（等於放大版小地圖），跟現場對戰是
//  **兩套完全不同的呈現**。現在主畫面改用與現場**同一個** `MobaView3D`：
//    replay frame → replayPresentationSource → { prev, snapshot, subTRef }
//    → MobaView3D（原封不動的現場渲染管線）
//  ⇒ 英雄 / 塔 / Dragon / Baron / camps / objective HP / 死亡淡出 / 重生
//    全部與現場逐行同一段程式碼，不可能再各畫各的。
//  SVG 小地圖降級為**輔助 inset**（桌機右下），不再是唯一的重播畫面。
//
//  ── Fallback（不白畫面）─────────────────────────────────────────────────
//  舊 replay 沒有 `mapMeta`（或世界尺度與現行 gameData 不符）⇒ 3D 場景是用目前的
//  220×220 世界建的，硬畫會把所有東西擺錯位置 ⇒ 這種 replay 退回原本的 2D SVG
//  全螢幕版（它有 100×100 legacyBounds 相容），並明講「舊格式」。
//
//  控制（任務單 §7 全數）：播放 / 暫停、±10 秒、上一 / 下一事件、
//    0.5× / 1× / 2× / 4×、timeline slider、當前 / 總時間、返回 Result。
//  frames 每 2 秒取樣 → **由 MobaView3D 自己的 prev→snapshot 插值**補平順，不重算。
//
//  ── Item System M3e：裝備重播 ────────────────────────────────────────────
//  replay 帶 optional `itemMeta`／`purchases` 時：時間軸下方購買軌、「🛒 裝備」面板（選英雄看當下 6 格）、
//  標頭出裝策略籤。背包一律由 `foldPurchasesAt`（實際購買事件）在目前時間 t 還原，不重跑 AI；
//  t 是唯一狀態 ⇒ seek／暫停／繼續後裝備必然一致。舊 Replay 沒有這兩欄 ⇒ 三者都不出現，其餘照舊。
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ObserverPanel, observerTokens } from '../../battle/ui/BattleObserverHUD.jsx';
import { REPLAY_SPEEDS, SIM_PER_REAL, FRAME_INTERVAL_S } from "../../platform/contracts/mobaReplay.js";
import { fmtT, WORLD_BOUNDS, LANES, RIVER, presentationForObjective } from "../../gameData.js";
import { GC, MONO } from "../../ui/theme.js";
import MobaView3D from "../../MobaView3D.jsx";
// H.1-close：重播支援 presentation mode。runtime-v2 時走**與現場對戰同一個**
//   MobaRuntimeView3D + mobaRuntimeMapAdapter；legacy 維持原本的 MobaView3D 不變。
//   資料源仍是 createReplaySource（唯讀），replayBuffer schema 一個欄位都沒動。
import MobaRuntimeView3D from "../../battle/moba/render/MobaRuntimeView3D.jsx";
import { RiftEntryLoading, useRiftEntryGate } from "./RiftEntryGate.jsx";
import { loadMapPresentation, isRuntimeV2 } from "../../battle/moba/mobaMapPresentation.js";
import { createReplaySource, canUse3DPresentation, frameAt } from "../../battle/moba/replay/replayPresentationSource.js";
import { loadQuality, presetFor } from "../../battle/quality.js";
import { SUMMONER_SPELLS } from "../../battle/moba/mobaHeroLoadout.js";
import { useIsMobile } from "../../ui/useViewport.js";
import { useCameraStore } from "../../battle/cameraStore.js";
import BattleViewControls from "../../battle/ui/BattleViewControls.jsx";
import { replayDisplayText, replayPlayerName, replayEventText, replayStartTime } from '../../battle/moba/replay/replayDisplayText.js';
//  Item System M3e：裝備紀錄的解碼與還原（純函式）＋呈現元件（只收 selector 輸出）
import { decodeItemsReplay, selectReplayHeroItemsAt, selectReplayPurchaseMarkers, selectReplayStrategies } from "../../battle/moba/items/itemReplay.js";
import { ReplayItemTrack } from "../../battle/ui/items/ReplayItemTrack.jsx";
import { ReplayItemPanel, ReplayStrategyChips } from "../../battle/ui/items/ReplayItemPanel.jsx";
//  Mobile & Presentation Polish：重播的「最近事件」與上一個／下一個事件跳轉，
//  跟即時戰報用同一套技能升級分級（普通升級不佔事件列；存檔內容不動）。
import { filterMainReport, skillReportText } from "../../battle/skillLevelReport.js";

const SIDE_C = { blue: "#3b82f6", red: "#ef4444" };
const lerp = (a, b, t) => a + (b - a) * t;

/** 2D 俯視圖（S29B6 起：桌機 = 輔助 inset；舊格式 replay = 全螢幕 fallback）。 */
function ReplayMap2D({ replay, a, b, f, inset = false }) {
  const towersMeta = replay?.towersMeta ?? {};
  const playersMeta = replay?.playersMeta ?? [];
  const twA = a?.tw ?? {};
  // S29B5：新 replay 帶當局 mapMeta；舊 replay 無欄位時保留 0–100 相容。
  const legacyBounds = { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 };
  const mapBounds = replay?.mapMeta?.bounds ?? legacyBounds;
  const mapLanes = replay?.mapMeta?.lanes ?? (mapBounds.width === WORLD_BOUNDS.width ? LANES : null);
  const mapRiver = replay?.mapMeta?.river ?? (mapBounds.width === WORLD_BOUNDS.width ? RIVER : null);
  const viewBox = `${mapBounds.minX} ${mapBounds.minY} ${mapBounds.width} ${mapBounds.height}`;
  const pathD = (pts = []) => pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
  const K = mapBounds.width / 100;   // 舊圖以 100 單位為基準設計 ⇒ 依實際 bounds 等比放大
  const st = inset
    ? { width: "100%", height: "100%", display: "block", background: "rgba(8,14,24,0.82)", borderRadius: 10 }
    : { height: "100%", maxWidth: "100%", aspectRatio: "1", background: "linear-gradient(135deg,#0e1a14,#0b1220)", borderRadius: 12, border: "1px solid rgba(255,255,255,0.1)" };

  return (
    <svg viewBox={viewBox} style={st}>
      {/* 河道對角線 + 三路示意 */}
      {mapRiver ? <path d={pathD(mapRiver.points)} fill="none" stroke="rgba(56,189,248,0.18)" strokeWidth={mapRiver.width} strokeLinecap="round" />
        : <line x1="100" y1="0" x2="0" y2="100" stroke="rgba(56,189,248,0.14)" strokeWidth="6" />}
      {mapLanes ? Object.entries(mapLanes).map(([lane, pts]) => <path key={lane} d={pathD(pts)} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={5 * K} strokeLinejoin="round" />) : <>
        <path d="M8,92 L8,8 L92,8" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
        <path d="M8,92 L92,8" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
        <path d="M8,92 L92,92 L92,8" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
      </>}
      {/* 塔（位置只存於 towersMeta；血量逐 frame） */}
      {Object.entries(towersMeta).map(([id, tw]) => {
        const hp = twA[id] ?? 0, s = 3.2 * K;
        return (
          <g key={id}>
            <rect x={tw.pos.x - s / 2} y={tw.pos.y - s / 2} width={s} height={s} rx={0.7 * K}
              fill={hp > 0 ? SIDE_C[tw.side] : "#1f2430"} opacity={hp > 0 ? 0.9 : 0.45} />
          </g>
        );
      })}
      {/* 中立目標（位置存於 objectivesMeta；frame.ob = hp 0–1，0=死亡）。
          舊 replay 無此欄 ⇒ 不渲染，不炸畫面。 */}
      {(replay?.objectivesMeta ?? []).map((om, i) => {
        const hpA = a?.ob?.[i] ?? 0, hpB = b?.ob?.[i] ?? hpA;
        const hp = hpA > 0 ? lerp(hpA, hpB > 0 ? hpB : hpA, f) : 0;
        if (!(hp > 0)) return null;
        const isCamp = om.type === "camp" || om.type === "buff";
        const meta = presentationForObjective(om);
        const c = `#${meta.color.toString(16).padStart(6, "0")}`;
        const r = (isCamp ? 2.4 : om.type === "dragon" ? 5.2 : 4.6) * K;
        return <circle key={om.id} cx={om.pos.x} cy={om.pos.y} r={r * 0.7} fill={c} opacity="0.9" />;
      })}
      {/* 選手（位置插值；死亡 → 灰空心）。frame.p 缺該列 ⇒ 跳過不崩 */}
      {playersMeta.map((pm, i) => {
        const pa = a?.p?.[i], pb = b?.p?.[i] ?? pa;
        if (!pa) return null;
        const dead = pa[3] === 1;
        const x = dead ? pa[0] : lerp(pa[0], pb[0], f);
        const y = dead ? pa[1] : lerp(pa[1], pb[1], f);
        return (
          <g key={pm.id} opacity={dead ? 0.4 : 1}>
            <circle cx={x} cy={y} r={1.9 * K} fill={dead ? "none" : SIDE_C[pm.side]} stroke={SIDE_C[pm.side]} strokeWidth={0.5 * K} />
            {!inset && !dead && <rect x={x - 1.9 * K} y={y - 3.1 * K} width={3.8 * K * Math.max(0, pa[2])} height={0.7 * K} rx={0.3 * K} fill="#34d399" />}
            {!inset && <text x={x} y={y + 4.6 * K} fontSize={2.4 * K} textAnchor="middle" fill="rgba(255,255,255,0.75)" fontFamily="monospace">{replayPlayerName(pm.id, playersMeta)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Milestone I-close：重播的出戰名單。
 *
 * 舊 replay 的 `playersMeta` 只有 `{id, side, role}` ⇒ 重播完全不知道誰用哪隻英雄、
 * 帶什麼召喚師技能，同一場比賽的「現場」與「重播」是兩份不同的資訊。現在擷取時
 * 會把當場生效名單寫進 playersMeta 的 optional 欄（版本仍是 MobaReplay.v1）。
 * 沒有這些欄的舊 replay ⇒ 回 null ⇒ 一切照舊播放，不白畫面。
 */
function replayRosterOf(replay) {
  const out = {};
  for (const pm of replay?.playersMeta ?? []) {
    if (!pm?.id || !pm.heroId) continue;
    out[pm.id] = {
      player: replayPlayerName(pm.id, replay.playersMeta),
      heroId: pm.heroId, hero: pm.heroName ?? pm.heroId,
      lane: pm.lane ?? null, spells: Array.isArray(pm.spells) ? pm.spells : [],
      ...(pm.battleTalentId ? { battleTalentId: pm.battleTalentId } : {}),
    };
  }
  return Object.keys(out).length ? out : null;
}

/** 重播的出戰配置面板（席位 → 選手 → 英雄 → 兩個召喚師技能）。 */
function ReplayLineup({ roster }) {
  const side = (s) => Object.entries(roster).filter(([pid]) => pid[0] === s);
  return (
    <div data-testid="replay-lineup" style={{ width: "100%", maxWidth: 560, display: "flex", gap: 8, flexShrink: 0 }}>
      {["b", "r"].map((s) => (
        <div key={s} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
          {side(s).map(([pid, r]) => (
            <div key={pid} data-testid="replay-lineup-row" data-seat={pid} data-hero={r.heroId} data-spells={r.spells.join(",")}
              style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 9, color: "rgba(255,255,255,0.72)", minWidth: 0 }}>
              <span style={{ width: 26, flexShrink: 0, color: GC.gray, fontSize: 8 }}>{r.lane ?? pid}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: SIDE_C[s === "b" ? "blue" : "red"] }}>{r.player}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.hero}</span>
              <span style={{ flexShrink: 0 }} title={r.spells.map((id) => SUMMONER_SPELLS[id]?.zh ?? id).join(" · ")}>
                {r.spells.map((id) => SUMMONER_SPELLS[id]?.icon ?? "?").join("")}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function MobaReplayScreen({ replay, onClose }) {
  const frames = replay?.frames ?? [];
  const duration = replay?.duration ?? 0;
  const startTime = replayStartTime(replay);
  const [t, setT] = useState(startTime);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const tRef = useRef(startTime);
  const isMobile = useIsMobile();
  const replayCamMode = useCameraStore((s) => s.mode);
  const replayDirectorOn = replayCamMode !== "free";
  //  qualityId 是字串等級（runtime-v2 吃這個）；quality 是既有的 preset 物件（legacy 吃這個）
  const qualityId = useMemo(() => loadQuality(), []);
  const quality = useMemo(() => presetFor(qualityId), [qualityId]);
  //  呈現模式與現場對戰共用同一個開關（URL / localStorage / build flag）
  const mapMode = useMemo(() => loadMapPresentation(), []);

  // 唯讀資料源：replay frames → { prev, snapshot, subTRef }（不模擬、不碰 Store）
  const use3D = useMemo(() => canUse3DPresentation(replay), [replay]);
  //  Milestone I-close：重播的名牌／陣容改用當場保存的名單（舊 replay ⇒ null ⇒ 行為不變）
  const replayRoster = useMemo(() => replayRosterOf(replay), [replay]);
  const [showLineup, setShowLineup] = useState(false);

  //  ── Item System M3e：裝備重播（舊 Replay ⇒ itemsReplay 為 null ⇒ 下列 UI 都不出現）──────
  const itemsReplay = useMemo(() => decodeItemsReplay(replay), [replay]);
  const itemStrategies = useMemo(() => selectReplayStrategies(itemsReplay), [itemsReplay]);
  const [showItemsPref, setShowItemsPref] = useState(null);   // null ⇒ 桌機預設開、手機預設收
  const showItems = showItemsPref ?? !isMobile;
  const [itemSeat, setItemSeat] = useState(null);
  //  沒選英雄 ⇒ 軌上只放全場 T3／升級鞋；選了英雄 ⇒ 該英雄全部購買（手機不擁擠）
  const trackMarkers = useMemo(() => (!itemsReplay ? [] : selectReplayPurchaseMarkers(itemsReplay, itemSeat
    ? { seat: itemSeat, from: startTime }
    : { kinds: ["major", "boots"], from: startTime })), [itemsReplay, itemSeat, startTime]);
  const keyPurchases = useMemo(() => (itemsReplay && itemSeat
    ? selectReplayPurchaseMarkers(itemsReplay, { seat: itemSeat, kinds: ["major", "boots"], from: startTime }) : []), [itemsReplay, itemSeat, startTime]);
  const heroItems = useMemo(() => (itemsReplay && itemSeat ? selectReplayHeroItemsAt(itemsReplay, t, itemSeat) : null), [itemsReplay, itemSeat, t]);

  //  ── Milestone H：重播固定使用 runtime-v2 ────────────────────────────────
  //   舊碼跟著 `loadMapPresentation()`（預設 legacy），但正式 GameView 自 H.1 起
  //   固定 runtime-v2 ⇒ 同一場比賽的「現場」與「重播」是兩套不同外觀的戰場
  //   （Milestone E 驗收時就記錄過這個落差）。現在只要這份 replay 支援 3D
  //   （`canUse3DPresentation`：帶 mapMeta 且世界尺度相符），就一律用 runtime-v2；
  //   舊 replay 仍走既有的 legacy 退路，不會白畫面。
  const runtimeMap = use3D ? true : isRuntimeV2(mapMode);
  const source = useMemo(() => (use3D ? createReplaySource(replay) : null), [use3D, replay]);
  //  Rift 載入修正：第一次開 Replay 不經過 Loading ⇒ Rift 未就緒時先顯示載入畫面，
  //  戰場不掛載、時間軸不走；就緒（或失敗／逾時由戰場改畫 blockout）才揭露並開始播放。
  const riftGate = useRiftEntryGate("replay", { enabled: use3D && runtimeMap });
  const mapReady = riftGate.open;

  // 重播開場相機回導播（cameraStore 是全域單例；上一場對戰可能停在 free）
  useEffect(() => { if (use3D) { const c = useCameraStore.getState(); c.backToDirector(); c.resetView(); } }, [use3D]);

  // 播放時鐘：**只推進時間軸**，不做任何模擬。
  //   S29B6 改用 rAF（原本是 100ms setInterval ⇒ 3D 插值只會有 10fps 的階梯感）：
  //   每個顯示幀都 seek 一次 ⇒ MobaView3D 的 prev→snapshot 插值拿到連續的 subT。
  useEffect(() => {
    source?.seek(tRef.current);
    if (!playing || !mapReady) return;
    let raf, last = performance.now(), uiLast = 0;
    const loop = (now) => {
      const dt = Math.min(0.25, (now - last) / 1000); last = now;
      const next = tRef.current + dt * speed * SIM_PER_REAL;
      if (next >= duration) {
        tRef.current = duration; source?.seek(duration); setT(duration); setPlaying(false); return;
      }
      tRef.current = next;
      source?.seek(next);
      if (now - uiLast > 100) { uiLast = now; setT(next); }   // React 只需 ~10fps 更新標籤
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, mapReady, speed, duration, source]);

  const events = useMemo(() => {
    const meta = replay?.playersMeta ?? [];
    const talents = { players: meta.map((pm) => ({ id: pm.id, heroBattleTalent: pm.battleTalentId ? { id: pm.battleTalentId } : null })) };
    return filterMainReport(replay?.events ?? [], talents)
      .map((e) => (e.reportKind ? { ...e, text: skillReportText(e, replayPlayerName(e.data?.playerId, meta)) } : e));
  }, [replay]);
  const { a, b, f } = useMemo(() => frameAt(frames, t), [frames, t]);
  const recentEvents = useMemo(() => events.filter((e) => e.t <= t).slice(-3), [events, t]);
  // Milestone E【E3】：播報。finalizeReplay 早就把**本場實際產生的**訊息整份存進
  //   `replay.comms`（S29 §八：重播不重新生成對話），但重播畫面從來沒有顯示過它。
  //   這裡只是把已保存的訊息按時間放出來，不重新生成、不重跑規則。
  const comms = replay?.comms ?? [];
  const recentComms = useMemo(() => comms.filter((c) => c.t <= t).slice(-2), [comms, t]);
  // 團隊目標增益：新 frame 的 `tb`（舊 Replay 無此欄 ⇒ 不顯示，不編造 0 層）
  const tb = a?.tb ?? null;
  // 小兵：H.3 起 frame 會帶 `mn`；舊 Replay 才是真的沒有兵線
  const hasMinions = Array.isArray(frames[0]?.mn) && frames[0].mn.length === 6;

  // 標頭數值（沿用 frame 真值；無 frame ⇒ 中性預設，不白畫面）
  const sA = a?.s ?? [0, 0], gA = a?.g ?? [0, 0], gB = b?.g ?? gA;
  const wpA = a?.wp ?? 0.5, wpB = b?.wp ?? wpA;

  if (!replay || frames.length === 0) {
    return (
      <div style={wrap}>
        <div style={{ color: GC.gray, fontSize: 13 }}>此場無重播資料（重播僅保留本次遊戲階段的最近一場）</div>
        <button onClick={onClose} style={btn(true)}>返回 Result</button>
      </div>
    );
  }

  const seek = (nt) => {
    const v = Math.min(duration, Math.max(startTime, nt));
    tRef.current = v; source?.seek(v); setT(v);
  };
  const prevEvent = () => { const e = [...events].reverse().find((x) => x.t < t - 0.25); seek(e ? e.t : startTime); };
  const nextEvent = () => { const e = events.find((x) => x.t > t + 0.25); seek(e ? e.t : duration); };
  //  M3e：暫停時把畫面標籤的 t 對齊實際時鐘（播放中只以 ~10fps 更新）⇒ 暫停後裝備與戰場同一個時間點
  const togglePlay = () => {
    if (!playing && tRef.current >= duration) seek(startTime);
    if (playing) setT(tRef.current);
    setPlaying((p) => !p);
  };
  const itemsNotice = itemsReplay && (itemsReplay.gaps > 0 || !itemsReplay.catalogMatches)
    ? "⚠ 本場裝備紀錄與目前版本不完全一致，顯示可能有落差" : null;

  return createPortal(
    <div className="battle-replay" style={{...wrap, ...observerTokens}} role="dialog" aria-label="比賽重播" aria-modal="true">
      <div style={{ width: "100%", display: "flex", justifyContent: "flex-end", flexShrink: 0 }}>
        <button onClick={onClose} style={btn(false)}>關閉重播</button>
      </div>
      {/* 標頭：比分 / 經濟 / 勝率 */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "center", flexShrink: 0 }}>
        <span style={{ fontSize: 10, letterSpacing: "0.2em", color: GC.gray, fontWeight: 900 }}>REPLAY</span>
        {startTime > FRAME_INTERVAL_S && <span style={{ fontSize: 10, color: GC.gold }}>錄影自 {fmtT(startTime)} 開始，前段未保存</span>}
        <span style={{ fontFamily: MONO, fontWeight: 900, fontSize: 17 }}>
          <span style={{ color: SIDE_C.blue }}>{sA[0]}</span>
          <span style={{ color: GC.gray }}> : </span>
          <span style={{ color: SIDE_C.red }}>{sA[1]}</span>
        </span>
        <span style={{ fontFamily: MONO, fontSize: 10, color: GC.gray }}>💰 {Math.round(lerp(gA[0], gB[0], f)).toLocaleString()} / {Math.round(lerp(gA[1], gB[1], f)).toLocaleString()}</span>
        <div style={{ width: 110, height: 5, borderRadius: 99, background: SIDE_C.red, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${lerp(wpA, wpB, f) * 100}%`, background: SIDE_C.blue }} />
        </div>
        {replay.config?.tacticName && <span style={{ fontSize: 9, color: GC.purp }}>戰術 {replay.config.tacticName}</span>}
        {/* M3e：本場出裝策略（保存的引擎原值；舊 Replay 無裝備紀錄 ⇒ 不出現） */}
        {itemStrategies && <ReplayStrategyChips strategies={itemStrategies} />}
        {/* Milestone E：團隊目標增益，與現場 BattleHUD 的 `龍×N` / `巴 Ns` 同一組數字 */}
        {tb && ["blue", "red"].map((side, si) => {
          const row = tb[si] ?? [];
          const stacks = Math.max(0, Math.round(row[0] ?? 0));
          const baron = Math.max(0, row[3] ?? 0);
          if (!stacks && !baron) return null;
          return (
            <span key={side} data-testid={`replay-team-buffs-${side}`}
              style={{ display: "flex", gap: 4, fontFamily: MONO, fontSize: 9, fontWeight: 800, color: SIDE_C[side] }}>
              {!!stacks && <span style={{ color: "#caa2ff" }}>龍×{stacks}</span>}
              {!!baron && <span style={{ color: "#f4c16f" }}>巴 {Math.ceil(baron)}s</span>}
            </span>
          );
        })}
      </div>

      {/* 戰場 */}
      <div data-replay-stage={use3D ? "3d" : "2d"} style={{ flex: 1, minHeight: 0, width: "100%", position: "relative", display: "flex", justifyContent: "center", borderRadius: 12, overflow: "hidden" }}>
        {use3D ? (
          <>
            {/* 與現場對戰**同一個** MobaView3D；資料源是 replay frame，不是 live store。
                battleFollow ⇒ 導播鏡頭同樣可用；拖曳/捏合仍可自由觀看（cameraStore）。
                ⚠ 外層是 flex 容器，而 R3F `<Canvas>` 是靠父層尺寸決定畫布大小
                （flex item 的 auto 寬度可能塌成 0）⇒ 用 inset:0 的絕對定位層明確給尺寸。 */}
            <div style={{ position: "absolute", inset: 0 }} data-replay-presentation={runtimeMap ? "runtime-v2" : "legacy"}>
              {runtimeMap
                ? (mapReady
                  ? <MobaRuntimeView3D quality={qualityId} source={source} roster={replayRoster} compactLabels={isMobile} fogSide="blue" effectRate={speed * SIM_PER_REAL} />
                  : <RiftEntryLoading rift={riftGate.rift} />)
                : <MobaView3D battleFollow autoRotate={false} quality={quality} source={source} roster={replayRoster} />}
            </div>
            <ObserverPanel snapshot={source?.getState().prev} roster={replayRoster ?? {}} replay />
            {/* 輔助 inset 小地圖（桌機才放；手機空間留給戰場，避免遮擋） */}
            {!isMobile && (
              <div style={{ position: "absolute", right: 8, bottom: 8, width: 132, height: 132, borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", overflow: "hidden", pointerEvents: "none", zIndex: 9 }}>
                <ReplayMap2D replay={replay} a={a} b={b} f={f} inset />
              </div>
            )}
          </>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", width: "100%", justifyContent: "center" }}>
            <ReplayMap2D replay={replay} a={a} b={b} f={f} />
            <span style={{ fontSize: 9, color: GC.gold }}>此重播的地圖資料與目前版本不同或不完整，使用 2D 俯視圖播放。</span>
          </div>
        )}
      </div>

      {/* Milestone I-close：本場出戰配置（與 Ban/Pick／Loading／對戰中同一份名單）。
          手機預設收合，把畫面留給戰場。舊 replay 沒有名單資訊 ⇒ 整塊不出現。 */}
      {replayRoster && showLineup && <ReplayLineup roster={replayRoster} />}

      {/* M3e：裝備面板（選英雄 → 目前時間的 6 格；完成裝／升級鞋購買籤可跳時間）。手機預設收合 */}
      {itemsReplay && showItems && (
        <ReplayItemPanel seats={itemsReplay.seats} focusSeat={itemSeat} onFocus={setItemSeat} hero={heroItems}
          keyPurchases={keyPurchases} t={t} onSeek={(m) => seek(m.t)} formatTime={fmtT} notice={itemsNotice} compact={isMobile} />
      )}

      {/* 事件 ticker（M3e：手機開著裝備面板時先收起，把高度留給戰場；關掉面板就回來） */}
      {!(isMobile && itemsReplay && showItems) && (
        <div style={{ minHeight: 34, width: "100%", maxWidth: 560, display: "flex", flexDirection: "column", gap: 2, flexShrink: 0 }}>
          {recentEvents.map((e, i) => (
            <div key={`${e.t}-${i}`} style={{ fontSize: 9.5, color: i === recentEvents.length - 1 ? "#e5e7eb" : GC.gray, fontFamily: MONO, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              <span style={{ color: GC.gold }}>[{fmtT(e.t)}]</span> <span data-testid="replay-event-text" style={{ color: SIDE_C[e.side] ?? GC.gray }}>{replayEventText(e, replay)}</span>
            </div>
          ))}
          {/* Milestone E：本場播報（已保存於 replay.comms，重播不重新生成對話） */}
          {recentComms.map((c, i) => (
            <div key={c.id ?? `c-${c.t}-${i}`} data-testid="replay-comms"
              style={{ fontSize: 9.5, color: "rgba(255,255,255,0.72)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              <span style={{ color: GC.gray, fontFamily: MONO }}>[{fmtT(c.t)}]</span>{" "}
              <span style={{ color: SIDE_C[c.side] ?? GC.gray, fontWeight: 800 }}>{replayDisplayText(c.speaker ?? replayPlayerName(c.speakerId, replay.playersMeta), replay)}</span>
              <span style={{ color: GC.gray }}>：</span>{replayDisplayText(c.text, replay)}
            </div>
          ))}
        </div>
      )}

      {/* Timeline（M3e：有裝備紀錄時，滑桿下方加購買軌；舊 Replay 維持原本一列） */}
      {itemsReplay ? (
        <div style={{ width: "100%", maxWidth: 560, display: "flex", alignItems: "flex-start", gap: 10, flexShrink: 0 }}>
          <span style={{ fontFamily: MONO, fontSize: 11, color: "#e5e7eb", flexShrink: 0, lineHeight: "22px" }}>{fmtT(t)}</span>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
            <input aria-label="重播時間軸" type="range" min={startTime} max={duration} step={0.5} value={t}
              onChange={(e) => seek(Number(e.target.value))}
              style={{ width: "100%", minWidth: 0, margin: "4px 0", accentColor: "#3b82f6" }} />
            <ReplayItemTrack markers={trackMarkers} start={startTime} end={duration} t={t} onSeek={(m) => seek(m.t)}
              tall={isMobile} focusSeat={itemSeat} label={itemSeat ? "該英雄的購買時間軸" : "全場完成裝與升級鞋時間軸"} />
          </div>
          <span style={{ fontFamily: MONO, fontSize: 11, color: GC.gray, flexShrink: 0, lineHeight: "22px" }}>{fmtT(duration)}</span>
        </div>
      ) : (
        <div style={{ width: "100%", maxWidth: 560, display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <span style={{ fontFamily: MONO, fontSize: 11, color: "#e5e7eb", flexShrink: 0 }}>{fmtT(t)}</span>
          <input aria-label="重播時間軸" type="range" min={startTime} max={duration} step={0.5} value={t}
            onChange={(e) => seek(Number(e.target.value))}
            style={{ flex: 1, minWidth: 0, accentColor: "#3b82f6" }} />
          <span style={{ fontFamily: MONO, fontSize: 11, color: GC.gray, flexShrink: 0 }}>{fmtT(duration)}</span>
        </div>
      )}

      {/* 控制列 */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, justifyContent: "center", alignItems: "center", flexShrink: 0 }}>
        <button onClick={prevEvent} style={btn(false)} title="上一個事件">⏮ 事件</button>
        <button onClick={() => seek(t - 10)} style={btn(false)}>−10s</button>
        <button data-testid="replay-play-toggle" onClick={togglePlay} style={btn(true)}>{playing ? "⏸ 暫停" : "▶ 播放"}</button>
        <button onClick={() => seek(t + 10)} style={btn(false)}>+10s</button>
        <button onClick={nextEvent} style={btn(false)} title="下一個事件">事件 ⏭</button>
        {replayRoster && (
          <button data-testid="replay-lineup-toggle" aria-pressed={showLineup} onClick={() => setShowLineup((v) => !v)}
            style={btn(false)} title="本場出戰配置（選手／英雄／召喚師技能）">🧾 陣容</button>
        )}
        {itemsReplay && (
          <button data-testid="replay-items-toggle" aria-pressed={showItems} onClick={() => setShowItemsPref(!showItems)}
            style={{ ...btn(false), ...(isMobile ? { minHeight: 44 } : {}) }} title="各英雄在目前時間的裝備">🛒 裝備</button>
        )}
        <span style={{ width: 8 }} />
        {REPLAY_SPEEDS.map((s) => (
          <button key={s} onClick={() => setSpeed(s)}
            style={{ ...btn(false), padding: "7px 10px", ...(speed === s ? { border: "1px solid #93c5fd", color: "#93c5fd", background: "rgba(59,130,246,0.15)" } : {}) }}>{s}×</button>
        ))}
        {use3D && (
          <button data-testid="replay-director-toggle" aria-pressed={replayDirectorOn}
            onClick={() => useCameraStore.getState().toggleDirector()}
            style={{ ...btn(false), borderColor: replayDirectorOn ? "#93c5fd" : "rgba(255,255,255,.2)",
              color: replayDirectorOn ? "#93c5fd" : "#d4d4d8" }}>
            🎥 導播 {replayDirectorOn ? "ON" : "OFF"}
          </button>
        )}
        {use3D && runtimeMap && <BattleViewControls compact={isMobile} buttonStyle={{ minHeight: 32, fontSize: 11 }} />}
        <span style={{ width: 8 }} />
        <button onClick={onClose} style={btn(false)}>返回 Result</button>
      </div>
      {/* Milestone E：這行原本寫死「未擷取小兵」，但 H.3 起 frame 已保存 `mn`
          ⇒ 只有**舊 Replay** 才真的沒有兵線。誠實顯示實際狀態，不誤導驗收。 */}
      {use3D && !hasMinions && <div style={{ fontSize: 8.5, color: GC.gray, textAlign: "center" }}>此場重播未擷取小兵（舊版 Replay）⇒ 戰場只顯示英雄 / 塔 / 中立目標</div>}
      {replay.truncated && <div style={{ fontSize: 9, color: GC.gold }}>⚠ 本場超過重播長度上限，尾段未收錄</div>}
    </div>, document.body
  );
}

const wrap = {
  // Above Drei Html's default zIndexRange (16,777,271) in the underlying Result canvas.
  position: "fixed", inset: 0, zIndex: 20000000,
  background: "rgba(7,11,20,0.985)",
  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
  gap: 8, padding: "12px 10px calc(12px + env(safe-area-inset-bottom))", boxSizing: "border-box",
  fontFamily: "system-ui,sans-serif", overflowX: "hidden",
};
const btn = (primary) => ({
  background: primary ? "linear-gradient(135deg,#3b82f6,#1d4ed8)" : "rgba(255,255,255,0.07)",
  border: primary ? "1px solid #93c5fd" : "1px solid rgba(255,255,255,0.18)",
  borderRadius: 9, padding: "7px 13px", color: "#fff", fontSize: 11.5, fontWeight: 800, cursor: "pointer",
});
