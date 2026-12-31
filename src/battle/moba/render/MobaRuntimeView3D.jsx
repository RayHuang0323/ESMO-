import {neutralSegment} from './neutralAnimationPolicy.js';
// ============================================================================
//  battle/moba/render/MobaRuntimeView3D.jsx — 正式戰鬥的新地圖畫面（Milestone H.1）
//
//  【資料流】只有一個方向，而且只有一個引擎：
//     useLocalServer → LogicEngine.tick() → useGameStore(prev, snapshot, subTRef)
//        → adaptRuntimeMapFrame()（Runtime Adapter）
//           → MobaRuntimeMap（地形）/ MobaRuntimeHeroes（英雄）/ MobaRuntimeStructures（塔）
//   本檔**不** import LogicEngine、不 tick、不寫回 store。
//   legacy 的 MobaView3D 一行未改，兩個 presentation mode 讀的是**同一份** store。
//
//  【與 Debug 頁的差異】本檔不含任何 debug UI（圖層鈕 / 可走性線 / 座標標記 /
//   鏡射檢查面板 / 測試圓圈）。Debug 頁仍在 ?debug=moba-map-blockout。
//
//  【內插】snapshot 每秒只推 2–8 幀，直接跳位會頓。與 legacy 同樣的作法：
//   在 prev → snapshot 之間用 subTRef 做子幀內插，內插只影響**畫面**，
//   不會回寫任何模擬狀態。
// ============================================================================
import SpecialMechanicOverlay from "../../ui/SpecialMechanicOverlay.jsx";
import MechanicEffects from "../presentation/mechanics/MechanicEffects.jsx";
import React, { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import MobaRuntimeMap, { useRuntimeMapData } from "../map/MobaRuntimeMap.jsx";
import ObjectivePitMarkers from "./ObjectivePitMarkers.jsx";
import MobaRuntimeHeroes from "./MobaRuntimeHeroes.jsx";
import { combatFx, combatModels, combatMultisampling, combatPost, combatSocket, measureCombatRender, observeCombatCanvas, recordCombatSnapshot, localCombatEnabled } from "./candidate/localCombatOptions.js";
import MobaRuntimeStructures from "./MobaRuntimeStructures.jsx";
import MobaRuntimeMinions from "./MobaRuntimeMinions.jsx";
import MobaRuntimeEffects from "./MobaRuntimeEffects.jsx";
import HeroVfxRuntime from "../skills/HeroVfxRuntime.jsx";
import SkillCastCallouts from "./SkillCastCallouts.jsx";
import TowerRangeDebug from "../presentation/TowerRangeDebug.jsx";
import MobaRuntimeNeutrals from "./RiggedMobaRuntimeNeutrals.jsx";
import HeroStatusFx from "./HeroStatusFx.jsx";
import CombatFeedbackRuntime from "./CombatFeedbackRuntime.jsx";
import RecallChannelFx from "./RecallChannelFx.jsx";
import CombatZones from "./CombatZones.jsx";
import FogOverlay from "./FogOverlay.jsx";
import { applyFogToFrame } from "../presentation/fogOfWar.js";
import BattleCameraController from "../../ui/BattleCameraController.jsx";
import { useCameraStore } from "../../cameraStore.js";
import { blendRuntimePosition } from "./runtimeMovementPolicy.js";
import RuntimeDeviceDiagnosticsPanel from "./RuntimeDeviceDiagnosticsPanel.jsx";
import CombatDebugPanel from "./CombatDebugPanel.jsx";
import {
  adaptRuntimeMapFrame, extrapolateLiveEffectTime,
} from "../map/mobaRuntimeMapAdapter.js";
//  H.2-close：內插點的可走性檢查（純資料查表，不改模擬；見 RuntimeFrameFeeder 內註解）
import { isWalkable, HERO_RADIUS } from "../nav/mobaNavigation.js";
import {
  MAP_HALF_WORLD, MAP_CENTER_WORLD, WORLD_SCALE,
} from "../map/coordinateMapping.js";
import { useGameStore } from "../../../useGameStore.js";
import { ease, worldX, worldZ, WORLD_BOUNDS } from "../../../gameData.js";
import { diagnosticsEnabled, installRuntimeDiagnostics, removeRuntimeDiagnostics, countMount, countUnmount } from "./runtimeDiagnostics.js";
import MobaRenderPrewarm from "./MobaRenderPrewarm.jsx";

const S = WORLD_SCALE;
const numLerp = (a, b, t) => {
  const av = Number.isFinite(a) ? a : (Number.isFinite(b) ? b : 0);
  const bv = Number.isFinite(b) ? b : av;
  return av + (bv - av) * t;
};

//  MOBA 標準斜俯視：相機在目標的後上方，俯角固定，縮放改變距離。
const CAM = Object.freeze({
  pitchDeg: 52,        // 俯角（0 = 平視、90 = 正俯視）
  yawDeg: 0,           // 朝向（0 = 從 +Z 看向 −Z，與地圖上下一致）
  distMin: 90,
  //  H.1-close：舊上限 420 在 16:10 視窗剛好**看不完整張地圖**（實測全圖需 ~390，
  //  但 pitch 壓縮與 HUD 邊界一吃就爆）⇒ 放寬到 560，讓「拉遠看全場」真的做得到。
  //  只是把可縮放範圍變大，不改預設值 ⇒ 一般對戰手感不變。
  distMax: 560,
  distDefault: 175,
  fov: 45,
  // ── H.2-flicker：深度緩衝精度 ─────────────────────────────────────────────
  //
  //  【為什麼要改】透視深度的解析度是 Δz ≈ z²(far−near) / (far·near·2^bits)。
  //  舊值 near=1 / far=4000 在**桌機的 24-bit 深度**下 Δz≈0.0018 世界單位，
  //  分得開地面鋪層（層距 0.02–0.04）；但 Android 的 WebGL context 很常只給
  //  **16-bit 深度**，同樣設定下 Δz≈0.467 —— 比場景裡**所有**圖層間距都大
  //  ⇒ 地面鋪層、岩塊投影、選取環全部塌進同一個深度桶，逐幀在彼此之間跳
  //  ⇒ 畫面上就是「一閃一閃、瞬間消失再出現」。
  //  這也解釋了為什麼桌機怎麼看都正常、真機卻在閃：**它是精度問題，不是邏輯問題**，
  //  scene graph 的 visible / key / mount 全部正常也照樣會閃。
  //
  //  【新值怎麼來】
  //   near：最近可見幾何的距離。最小縮放 distMin=90、俯角 52°、fov 45°
  //     ⇒ 視錐下緣與地面的交點距離 ≈ 90·sin52° / sin(52°+22.5°) ≈ 73；
  //       再扣掉塔冠那類高物件（世界高度約 20）仍有 ≈55 ⇒ 取 35 留 1.5× 餘裕。
  //   far：最大縮放 distMax=560 + 地圖半對角 ≈264 ⇒ ≈824 ⇒ 取 1000 留餘裕。
  //   ⇒ far/near 從 4000 降到 28.6，**16-bit 下的 Δz 從 0.467 降到 0.013**
  //     （比最小層距 0.02 小 1.5 倍以上），24-bit 下更是 5e-5。
  //
  //  ⚠ 改 distMin / distMax / pitch / fov 時要一起重算這兩個值，
  //    並用 tools/check_moba_runtime_flicker_h2.mjs 複驗（它會檢查像素振盪）。
  near: 35,
  far: 1000,
});
const RUNTIME_CAMERA = Object.freeze({
  pitchDeg: CAM.pitchDeg, yawDeg: CAM.yawDeg,
  distMin: CAM.distMin, distMax: CAM.distMax, distDefault: CAM.distDefault,
  zoomDefault: 3.4, zoomMobile: 3.05,
});

// 正交視錐換算拖曳距離，垂直方向補回固定俯角的地面壓縮。
const PITCH_SIN = Math.sin((CAM.pitchDeg * Math.PI) / 180);

/**
 * 相機控制：拖曳平移、滾輪縮放、手機單指拖曳 / 雙指縮放、邊界限制、
 * 回到中心、鎖定英雄。**不寫回 snapshot**，相機狀態只活在本元件。
 */
function RuntimeCameraInput({ ctrl }) {
  const { gl, camera } = useThree();
  const state = useRef({
    drag: null,
    pinch: null,
  });

  //  對外的指令介面（回到中心 / 設定縮放 / 收全場），由父層的按鈕呼叫
  useEffect(() => {
    ctrl.current = {
      recenter() {
        useCameraStore.getState().resetView();
      },
      zoomBy(k) {
        const cam = useCameraStore.getState();
        cam.userZoomTo(cam.zoom / k);
      },
      /** 拉到剛好看得見整張地圖（驗收全場截圖用；玩家的「回到中心」不走這條）。 */
      fitAll() {
        const width = gl.domElement.clientWidth, height = gl.domElement.clientHeight;
        const zoom = .9 * Math.min(width / (MAP_HALF_WORLD.x * 2),
          height / (MAP_HALF_WORLD.z * 2 * PITCH_SIN));
        useCameraStore.getState().userViewTo(WORLD_BOUNDS.centerX,
          WORLD_BOUNDS.centerY, zoom);
      },
    };
  }, [ctrl, gl]);

  //  驗收探針：讓截圖工具讀得到真實相機距離、也能指定視角（只在 ?diag=1 / ?shot= 時掛）。
  useEffect(() => {
    if (!diagnosticsEnabled()) return undefined;
    window.__ESMO_RUNTIME_CAM = () => {
      const cam = useCameraStore.getState();
      return {
        projection: 'orthographic', zoom: camera.zoom, dist: 700,
        pan: { x: worldX(cam.pan.x), z: worldZ(cam.pan.y) }, mode: cam.mode,
      };
    };
    window.__ESMO_RUNTIME_SETCAM = (o = {}) => {
      if (o.fitAll) ctrl.current?.fitAll();
      const cam = useCameraStore.getState();
      if (Number.isFinite(o.dist)) cam.userZoomTo(
        RUNTIME_CAMERA.zoomDefault * RUNTIME_CAMERA.distDefault / o.dist);
      if (Number.isFinite(o.panX) || Number.isFinite(o.panZ)) {
        cam.userPanTo(
          Number.isFinite(o.panX) ? o.panX / S + WORLD_BOUNDS.centerX : cam.pan.x,
          Number.isFinite(o.panZ) ? o.panZ / S + WORLD_BOUNDS.centerY : cam.pan.y);
      }
      return window.__ESMO_RUNTIME_CAM();
    };
    return () => { delete window.__ESMO_RUNTIME_CAM; delete window.__ESMO_RUNTIME_SETCAM; };
  }, [ctrl, camera]);

  useEffect(() => {
    const el = gl.domElement;
    const st = state.current;
    const pos = (e) => ({ x: e.clientX, y: e.clientY });
    //  ── Milestone G：手機手勢的根因修正 ─────────────────────────────────
    //  canvas 沒有 `touch-action` ⇒ 瀏覽器會先「觀望」這一次觸控是要捲動還是要
    //  給頁面，於是 (a) 拖曳有明顯延遲、跟手很差，(b) **往上滑會觸發下拉重新整理，
    //  整場比賽直接消失**（Ray 實測回報）。宣告 touch-action:none 之後瀏覽器
    //  不再介入，手勢完全由本元件處理。
    el.style.touchAction = "none";
    el.style.overscrollBehavior = "none";
    el.style.webkitUserSelect = "none";
    el.style.userSelect = "none";
    const onMenu = (e) => e.preventDefault();      // 長按不要跳系統選單
    el.addEventListener("contextmenu", onMenu);
    const onDown = (e) => {
      if (e.pointerType === "touch" && e.isPrimary === false) return;
      const cam = useCameraStore.getState();
      st.drag = { ...pos(e), panX: cam.pan.x, panY: cam.pan.y, id: e.pointerId };
      el.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e) => {
      if (!st.drag) return;
      //  id === null ⇒ 「捏合結束後由剩下那根手指接手」的續拖，認領第一個進來的 pointer。
      //  （touch.identifier 與 pointerId 不是同一組編號，不能直接沿用。）
      if (st.drag.id == null) st.drag.id = e.pointerId;
      else if (e.pointerId !== st.drag.id) return;
      //  螢幕像素 → 世界位移：距離愈遠，同樣的拖曳距離要移動愈多世界單位
      const cam = useCameraStore.getState();
      const k = (camera.right - camera.left) / camera.zoom / el.clientWidth / S;
      //  ⚠ 地面被俯角壓縮：同樣的螢幕垂直位移，對應到的世界距離比水平方向大。
      //    舊碼兩軸用同一個係數 ⇒ 直向拖曳明顯比橫向「鈍」，這就是「移動很慢」的一半原因。
      const ky = k / PITCH_SIN;
      cam.userPanTo(st.drag.panX - (e.clientX - st.drag.x) * k,
        st.drag.panY - (e.clientY - st.drag.y) * ky);
    };
    const onUp = (e) => {
      if (st.drag && e.pointerId === st.drag.id) st.drag = null;
      el.releasePointerCapture?.(e.pointerId);
    };
    const onWheel = (e) => {
      if(!e.deltaY)return;
      e.preventDefault();
      const cam = useCameraStore.getState();
      cam.userZoomTo(cam.zoom * Math.exp(-Math.max(-160,Math.min(160,e.deltaY*(e.deltaMode===1?20:e.deltaMode===2?120:1)))*.0018));
    };
    //  手機雙指縮放 + 雙指平移（以兩指中心移動帶動視角）
    const touches = new Map();
    const centroid = () => {
      const list = [...touches.values()];
      return {
        x: list.reduce((s2, t) => s2 + t.x, 0) / list.length,
        y: list.reduce((s2, t) => s2 + t.y, 0) / list.length,
      };
    };
    const beginPinch = () => {
      const [a, b] = [...touches.values()];
      const cam = useCameraStore.getState();
      st.pinch = {
        d: Math.hypot(a.x - b.x, a.y - b.y), zoom: cam.zoom,
        c: centroid(), panX: cam.pan.x, panY: cam.pan.y,
      };
      st.drag = null;
    };
    const onTouchStart = (e) => {
      for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (touches.size === 2) beginPinch();
    };
    const onTouchMove = (e) => {
      for (const t of e.changedTouches) if (touches.has(t.identifier)) touches.set(t.identifier, { x: t.clientX, y: t.clientY });
      if (st.pinch && touches.size === 2) {
        e.preventDefault();
        const [a, b] = [...touches.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const cam = useCameraStore.getState();
        const zoom = st.pinch.zoom * d / Math.max(1, st.pinch.d);
        //  Milestone G：雙指同時也能平移。舊版只縮放 ⇒ 想「縮小再看別的地方」
        //  必須縮放、放開、再單指拖一次，操作被切成兩段。
        const c = centroid();
        const k = (camera.right - camera.left) / camera.zoom / el.clientWidth / S;
        cam.userViewTo(st.pinch.panX - (c.x - st.pinch.c.x) * k,
          st.pinch.panY - (c.y - st.pinch.c.y) * (k / PITCH_SIN), zoom);
      }
    };
    const onTouchEnd = (e) => {
      for (const t of e.changedTouches) touches.delete(t.identifier);
      if (touches.size >= 2) { beginPinch(); return; }
      st.pinch = null;
      //  Milestone G：兩指放開一指時，用**剩下那根手指**接續單指平移。
      //  舊版在進入 pinch 時把 drag 清成 null 又不重建 ⇒ 手勢在中途斷掉，
      //  使用者要放開全部手指再重新拖，這正是「操作容易中斷」的來源。
      if (touches.size === 1) {
        const [only] = [...touches.values()];
        const cam = useCameraStore.getState();
        st.drag = { x: only.x, y: only.y, panX: cam.pan.x, panY: cam.pan.y, id: null };
      }
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("contextmenu", onMenu);
    };
  }, [gl, camera]);

  return null;
}

/**
 * 每幀把 store 的 prev→snapshot 內插結果餵給 Adapter。
 * ⚠ 內插只做位置；hp / alive / 等級一律用最新 snapshot 的值（不內插狀態）。
 */
function RuntimeFrameFeeder({ frameRef, onShapeChange, lockHeroId, lockTarget, source, roster, playbackRateRef, fogRef, review }) {
  //  source 缺省 = 現場對戰的 useGameStore；Replay 傳入 replayPresentationSource，
  //  兩者都只需要 getState() → { prev, snapshot, subTRef } ⇒ **同一條 Adapter 路徑**，
  //  不會出現第二套座標轉換。
  const store = source ?? useGameStore;
  const sigRef = useRef("");
  //  H.2-flicker：每名英雄「上一幀實際畫出來的位置」。內插點落在不可走區時退回它，
  //  才不會在畫面上前後跳（見下方 lerpAt 的說明）。
  const lastRendered = useRef(new Map());
  useEffect(() => {
    if (!localCombatEnabled || source) return undefined;
    recordCombatSnapshot(store.getState().snapshot);
    return store.subscribe(({ snapshot }) => recordCombatSnapshot(snapshot));
  }, [source, store]);
  useFrame(() => {
    window.__ESMO_RUNTIME_TICK?.();
    const s = store.getState();
    const a = ease(Math.min(1, Math.max(0, s.subTRef.current ?? 0)));
    const prev = s.prev, snap = s.snapshot;
    if (!snap) return;
    //  以最新 snapshot 為主體，位置用 prev→snap 內插
    //
    //  ⚠ H.2-close：內插點必須落在**可走區**。引擎的每一個 tick 位置都是合法的
    //  （H.2 的碰撞保證），但 prev→snap 之間拉直線會**切過牆角**——實測真實 Chrome
    //  抓到 20 次內插點的淨距 < 英雄半徑（最壞 0，也就是整個人在牆體裡），
    //  畫面上就是英雄轉彎時身體啃進岩壁。這是**呈現層**的缺陷，不是碰撞算錯：
    //  同一場在 Node 端逐 tick 掃描引擎座標是 0 違規。
    //  修法：內插點不可走時，沿 prev→snap 往回退（0.75/0.5/0.25/0），取第一個可走的。
    //  a=0 就是 prev，本身一定合法 ⇒ 一定收斂，且永遠不會退到 prev 之前（不倒退走）。
    const prevById = new Map((prev?.players ?? []).map((p) => [p.id, p]));
    const candidateSnaps = localCombatEnabled ? new Set() : null;
    const blockers = review ? (s.reviewBlockers ?? null) : null;
    const blended = {
      ...snap,
      ts: numLerp(prev?.ts, snap.ts, a),
      objectives: neutralSegment(prev,snap,a),
      players: (snap.players ?? []).map((p) => {
        const q = prevById.get(p.id);
        if (!q) return p;
        const lerpAt = (t) => ({ x: q.pos.x + (p.pos.x - q.pos.x) * t, y: q.pos.y + (p.pos.y - q.pos.y) * t });
        // Milestone B.3：復活／回城／Flash 是離散轉場，不能被 renderer 當作一般步行
        // 線性掃過整段距離，否則視覺上會出現「某位英雄突然暴衝」的假性移速差。
        const movement = blendRuntimePosition(q, p, a, prev?.ts, snap.ts);
        if (movement.transition.snap) candidateSnaps?.add(String(p.id));
        //  TD-128：帶機制層的對局。飛行中的英雄沿真正的航線（跨牆、不瞬移）；重播兩格之間另有躍遷／飛行的精確位置。沒有紀錄 ⇒ 這兩個值都是空的，走原本的路徑。
        const exact = snap.mechanics?.bodyAt(p.id, numLerp(prev?.ts, snap.ts, a), q, p, prev?.ts, snap.ts) ?? null;
        const flying = !p.dead && !q.dead && (review ? s.air?.[p.id]?.flight : snap.mechanics?.flying(p.id, prev?.ts, snap.ts));
        let pos = exact ?? (flying ? lerpAt(a) : movement.pos);
        if (!exact && !flying && !isWalkable(pos.x, pos.y, HERO_RADIUS, blockers)) {
          let okPos = null;
          //  往回退找一個仍在可走區、且**不超過**目前進度的點。
          if (!movement.transition.snap) {
            for (const k of [0.75, 0.5, 0.25]) {
              const c = lerpAt(a * k);
              if (isWalkable(c.x, c.y, HERO_RADIUS, blockers)) { okPos = c; break; }
            }
          }
          //  ── H.2-flicker：退路是「**維持上一幀畫過的位置**」，不是跳到 snap ──
          //  ⚠ 這裡原本退到最新 snapshot 的位置，也就是這段內插的**終點**。
          //  a 逐幀由 0 增到 1，只要中段有一小截落在不可走區，那幾幀就會被丟到終點、
          //  下一幀又回到中途 ⇒ 位置序列變成「前進 → 跳到終點 → 退回」的來回跳，
          //  肉眼看起來就是英雄在抖／閃。實測（靜止相機逐幀像素比對）殘留的振盪像素
          //  幾乎全部集中在移動中的英雄身上，正是這個。
          //  改成維持上一幀之後位置保持單調；而且上一幀本來就通過過可走判定
          //  ⇒ 仍然不會穿牆。
          const held = blockers ? q.pos : lastRendered.current.get(p.id);
          pos = okPos ?? held ?? { x: p.pos.x, y: p.pos.y };
        }
        lastRendered.current.set(p.id, { x: pos.x, y: pos.y });
        //  ⚠ 驗收用：把**未內插的引擎座標**一併帶著（只有開診斷時才會被讀）。
        //  H.2-close 需要分辨「碰撞算錯」與「內插切到牆角」——兩者在畫面上長得一樣，
        //  但修的地方完全不同。沒有這個欄位就只能猜。
        return { ...p, pos, rawPos: { x: p.pos.x, y: p.pos.y } };
      }),
    };
    const effectTime = source ? blended.ts : extrapolateLiveEffectTime(prev?.ts, snap.ts, a);
    const frame = adaptRuntimeMapFrame(blended, {
      prev, roster: roster ?? s.roster, interpolation: a, receivedAt:snap.ts,
      // Replay 只能在兩個已保存 frame 之間內插；live 則從最新 snapshot.ts
      // 依 subT 往下一 tick 外推。舊碼把 live 固定在 snap.ts，導致 cast 凍結、
      // travel 跨 snapshot 跳格，正式畫面肉眼只看到地環，看不到飛行彈。
      effectTime,
      //  Combat Quality v1：技能呈現壽命的真實時間下限要知道播放倍率（Replay 不傳 ⇒ 1×）。
      playbackRate: playbackRateRef.current,
    });
    //  ⚠ 位置每幀都會變，但**掛載結構**（有哪些英雄／塔、誰死了、幾級）很少變。
    //    位置走 frameRef（不觸發 React），只有結構變了才 setState 重掛
    //    ⇒ 10 名英雄移動不會每幀重建整張地圖。
    //  feature/moba-spectacle-vision：戰爭迷霧是**這一幀的衍生結果**（見 fogOfWar.js），不是另一份 state。
    if (fogRef && fogRef.current !== "off") applyFogToFrame(frame, fogRef.current);
    if (snap.mechanics) {
      frame.mechanics = snap.mechanics;
      //  重播兩格之間的位置是緩動的（最多比時間軸快或慢半秒）；特效用時間軸上的真實時刻，拉到哪一秒就看到那一秒的特效。
      frame.mechanicTime = source && !review ? numLerp(prev?.ts, snap.ts, Math.min(1, Math.max(0, s.subTRef.current ?? 0))) : effectTime;
    }
    if (localCombatEnabled) {
      frame.rawPrevious = prev;
      frame.rawSnapshot = snap;
      frame.candidateTime = effectTime;
      frame.candidateSnaps = candidateSnaps;
      frame.candidateReplay = Boolean(source);
      if (review) frame.motionCues = source?.motionCues;
      //  本機的精細模型在一般對局也照機制動作（與練習場相同）；正式包沒有那些模型。
      else if (snap.mechanics) frame.motionCues = snap.mechanics.active(frame.mechanicTime, frame.ts).map((c) => ({ event: c.event, progress: c.progress(c.body ? frame.ts : frame.mechanicTime) }));
    }
    if (review && s.air) {
      for (const hero of frame.heroes) {
        const actor = s.air[hero.id];
        if (hero.heroId === 'mori' && Number.isFinite(actor?.rounds)) hero.reserve = Math.max(0, Math.min(1, actor.rounds / 6));
        if (hero.heroId === 'xuemai' && Number.isFinite(actor?.charge) && hero.maxHpAbs) {
          hero.reserve = Math.max(0, Math.min(1, actor.charge / (hero.maxHpAbs * 0.1)));
        }
      }
    }
    frame.presentationTime = effectTime;
    frameRef.current = frame;
    const sig = `${frame.heroes.map((h) => {
      const timed = [...(h.buffs ?? []), ...(h.statusEffects ?? [])]
        .map((b) => `${b.id}:${Math.ceil(b.remaining ?? 0)}`).join(",");
      return `${h.id}${h.alive ? 1 : 0}${h.level}[${timed}]`;
    }).join("|")}#`
      + `${frame.structures.map((t) => `${t.id}${t.alive ? 1 : 0}`).join("|")}#`
      + `${frame.objectives.map((o) => `${o.id}${o.alive ? 1 : 0}`).join("|")}#${frame.objectiveLayout ?? ""}`;
    if (sig !== sigRef.current) { sigRef.current = sig; onShapeChange(frame); }
    if (lockHeroId && lockTarget) {
      const h = frame.heroes.find((x) => x.id === lockHeroId);
      lockTarget.current = h ? { x: h.world.x, z: h.world.z } : null;
    } else if (lockTarget) lockTarget.current = null;
  }, -3);
  return null;
}

function LocalCombatDrawDiagnostics() {
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    const previous = gl.info.autoReset;
    gl.info.autoReset = false;
    return () => { gl.info.autoReset = previous; };
  }, [gl]);
  useFrame(() => {
    measureCombatRender(gl);
    gl.info.reset();
  }, -100);
  return null;
}

function RuntimeDiagnosticsBridge({ frameRef }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (!diagnosticsEnabled()) return undefined;
    // Canvas.onCreated 只保證建立時呼叫一次；React StrictMode 會額外跑一次
    // effect cleanup。把 install/remove 放在同一個 effect，第二次掛載才會重裝，
    // 避免面板還在但 __ESMO_RUNTIME_DIAG 已被第一次 cleanup 刪除。
    installRuntimeDiagnostics({ gl, scene, camera, frameRef });
    return () => removeRuntimeDiagnostics();
  }, [gl, scene, camera, frameRef]);
  return null;
}

/**
 * 正式 Runtime 3D 畫面。
 * @param quality "high" | "mid" | "low"
 * @param lockHeroId 鎖定的英雄 id（null = 自由相機）
 */
export default function MobaRuntimeView3D({
  quality = "high",
  lockHeroId = null,
  onRecenterRef,
  source = null,
  roster = null,
  compactLabels = false,
  //  Combat Quality v1：播放倍率（1×/2×/4×）。只影響技能呈現的真實時間下限；Replay 不傳 ⇒ 1。
  playbackRate = 1,
  //  TD-128：每真實秒走幾個模擬秒，只用來決定機制特效的一閃至少停留多久。不傳 ⇒ 用 playbackRate（現場 1× ＝ 1）；Replay 的 1× 是 3.85，要另外傳。
  effectRate = null,
  //  Battle Condition UX：英雄頭上的**常駐名牌**（名稱＋等級）。
  //  ⚠ Combat Feedback Polish（2026-10-05，Owner 指定）起**預設開**：名牌改成小型的
  //    「等級徽章＋英雄短名」（不再是選手全名那條長字），手機也顯示（compactLabels）。
  //    舊版關掉的理由是長字遮血條；新版寬度 ≤ 血條 84%、只佔血條上方一行。
  heroNameplates = true,
  //  polish-r2：返回進行中比賽的追趕期間，畫面被進度層蓋住且 frame 不會前進 ⇒ 暫停繪製，把主執行緒讓給追趕。
  renderPaused = false,
  //  feature/moba-spectacle-vision：戰爭迷霧的**視角方**（"off" ＝ 此畫面不支援迷霧，例如 debug harness）。
  //  實際開關讀 cameraStore.fogOn（Battle／Replay 的「迷霧」按鈕）。只影響畫面，引擎與勝負完全不知道有迷霧。
  fogSide = "off",
  reviewOverlay: ReviewOverlay = null,
}) {
  const names = useCameraStore(s=>s.names);
  const fogOn = useCameraStore((s) => s.fogOn);
  const multisampling = combatMultisampling(quality);
  const socketRegistry = useMemo(() => combatSocket ? new Map() : null, []);
  const fog = fogSide !== "off" && fogOn ? fogSide : "off";
  const { towerAnchors } = useRuntimeMapData();
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const effectRateRef = useRef(1);
  effectRateRef.current = effectRate ?? playbackRate;
  const groundRef = useRef(null);
  const cueSource = useMemo(() => ({
    compact:true,
    getState:()=> (source ?? useGameStore).getState(),
    getCueTime:()=>frameRef.current?.presentationTime,
  }),[source]);
  const fogRef = useRef(fog);
  fogRef.current = fog;
  //  frameRef = 每幀更新的最新資料（不觸發 React）；frame = 掛載用的結構快照
  const frameRef = useRef({ heroes: [], structures: [], objectives: [], warnings: [] });
  const [frame, setFrame] = useState(() => frameRef.current);
  const ctrl = useRef(null);
  const lockTarget = useRef(null);
  const onShapeChange = useCallback((f) => setFrame({ ...f }), []);

  useEffect(() => { if (onRecenterRef) onRecenterRef.current = () => ctrl.current?.recenter(); }, [onRecenterRef]);
  //  H.2-flicker：整個 Runtime 畫面的掛載計數（純觀測）
  useEffect(() => { countMount("view3d"); return () => countUnmount("view3d"); }, []);
  //  ⚠ battle/quality.js 的等級 id 是 low | medium | high（不是 "mid"）。
  //    原本只比對 "mid" ⇒ medium 會掉進 high 分支，手機中階畫質等於沒生效。
  const dpr = quality === "low" ? [1, 1] : (quality === "mid" || quality === "medium") ? [1, 1.5] : [1, 2];
  return (
    <>
    <Canvas
      orthographic
      frameloop={renderPaused ? "never" : "always"}
      dpr={dpr}
      gl={{ antialias: quality !== "low", powerPreference: "high-performance" }}
      camera={{ position: [0, 550, 430], zoom: 3.4, near: 35, far: 1400 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.1;
        observeCombatCanvas(gl, combatPost ? multisampling : 0);
      }}
    >
      <color attach="background" args={[0x0e141c]} />
      <hemisphereLight args={[0xb6cbe2, 0x33391f, 0.85]} />
      <ambientLight intensity={0.22} color={0xfff1dd} />
      <directionalLight position={[-180, 330, 220]} intensity={2.2} color={0xfff0cc} />
      <directionalLight position={[210, 180, -160]} intensity={0.5} color={0x9fc4e8} />

      <MobaRuntimeMap quality={quality} objectiveLayout={frame.objectiveLayout ?? null} groundRef={groundRef} />
      {/* v16 Objective Layout：本場巨龍／巴龍坑位標記（美術坑色是烘焙的，SWAPPED 時靠它標示） */}
      <ObjectivePitMarkers objectiveLayout={frame.objectiveLayout ?? null} />
      <MobaRuntimeStructures
        structures={frame.structures}
        objectives={frame.objectives}
        towerAnchors={towerAnchors}
        frameRef={frameRef}
      />
      <MobaRuntimeMinions frameRef={frameRef} />
      <MobaRuntimeNeutrals objectives={frame.objectives} frameRef={frameRef} />
      <MobaRuntimeEffects frameRef={frameRef} towerAnchors={towerAnchors} />
      {/* CombatState.v1：持續領域／牆（只讀引擎權威狀態；Replay 由區間表還原） */}
      <CombatZones frameRef={frameRef} />
      <SpecialMechanicOverlay source={cueSource} frameRef={frameRef} groundRef={groundRef}/>
      {/* Exclusive hero attack presentation; old role/identity overlays are no longer mounted. */}
        {combatFx && <HeroVfxRuntime frameRef={frameRef} quality={quality} socketRegistry={socketRegistry} />}
        {/* Battle UX hotfix: who just cast what, readable at the overview zoom. */}
        {!(ReviewOverlay && source?.hideReviewLabels) && <SkillCastCallouts frameRef={frameRef} reviewSource={ReviewOverlay ? source : null} />}
        {/* Final Fusion post FX: one bounded composer, quality-scaled for mobile. */}
        {combatPost && <EffectComposer multisampling={multisampling}>
          <Bloom
            mipmapBlur
            luminanceThreshold={quality === "low" ? 0.82 : 0.72}
            luminanceSmoothing={0.34}
            intensity={quality === "low" ? 0.62 : quality === "medium" || quality === "mid" ? 0.82 : 0.96}
          />
          {quality !== "low" && <Vignette eskil={false} offset={0.24} darkness={0.16} />}
        </EffectComposer>}
      {/*  L Hotfix 1 §1：塔射程圈與鎖定線。**只在 debug 模式**（?diag=1 / ?shot=）掛，
           正式對戰玩家看不到。鎖定線來自引擎真實的 tower fx，不是自己重算。 */}
      {diagnosticsEnabled() && <TowerRangeDebug frameRef={frameRef} />}
      <MobaRuntimeHeroes
        heroes={frame.heroes}
        frameRef={frameRef}
        showLabels={heroNameplates&&names}
        groundRef={groundRef}
        compactLabels={compactLabels}
        quality={quality}
        socketRegistry={socketRegistry}
      />
      <FogOverlay frameRef={frameRef} />
      {/*  feature/moba-spectacle-vision：護盾／增益／減益／控制的角色附著效果（造型依類別不同）。 */}
      <HeroStatusFx groundRef={groundRef} frameRef={frameRef} quality={quality} />
      {/*  Combat Feedback Polish：回城引導（rc／recallEvents）與浮動數字／+Gold（snapshot 相鄰差）。
           兩者都只讀引擎既有輸出；Replay（source 非 null）frame 缺欄位 ⇒ 不掛、不造假。 */}
      <RecallChannelFx frameRef={frameRef} source={source} />
      <CombatFeedbackRuntime frameRef={frameRef} source={source} candidateSpacing={combatModels} />

      {/*  TD-128：19 位特殊機制英雄的專屬特效。現場與 Replay 同一個元件；沒有機制層的對局不掛任何東西。練習場用自己的 ReviewOverlay（同一套造型）。 */}
      {!ReviewOverlay && <MechanicEffects frameRef={frameRef} groundRef={groundRef} quality={quality} rateRef={effectRateRef} />}
      {ReviewOverlay && source && <ReviewOverlay frameRef={frameRef} source={source} groundRef={groundRef} />}
      <RuntimeFrameFeeder review={Boolean(ReviewOverlay)} frameRef={frameRef} onShapeChange={onShapeChange} lockHeroId={lockHeroId} lockTarget={lockTarget} source={source} roster={roster} playbackRateRef={playbackRateRef} fogRef={fogRef} />
      <BattleCameraController subjects={frameRef} source={source} perspective={RUNTIME_CAMERA} />
      <RuntimeCameraInput ctrl={ctrl} />
      {/*  Lag P0：平面半透明材質單次繪製＋著色器預熱（不新增物件、不改畫面；見該檔檔頭）。 */}
      <MobaRenderPrewarm />
      {localCombatEnabled && <LocalCombatDrawDiagnostics />}
      <RuntimeDiagnosticsBridge frameRef={frameRef} />
    </Canvas>
    <RuntimeDeviceDiagnosticsPanel />
    {/*  M1.6：戰鬥判定 Debug（塔射程/鎖定、英雄狀態/目標/停止距離/避碰修正）。
         同樣只在 ?diag=1 / ?shot= 掛，正式對戰不顯示。 */}
    <CombatDebugPanel />
    </>
  );
}
