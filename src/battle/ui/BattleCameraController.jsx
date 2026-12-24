// ============================================================================
//  battle/ui/BattleCameraController.jsx — 戰鬥鏡頭（R3F，放進 <Canvas>）
//
//  S29B2：視窗感知取景 fitZoomFor（真 ortho zoom，非 CSS scale）+ 焦點死區防抖。
//  S29B3：相機模式（battle/cameraStore）——
//    director（預設）/ objectiveFocus（焦點鎖坑的自動子模式）/
//    heroFocus（點英雄 4s 聚焦後自動回導播）/ free（玩家手動 pan/zoom）。
//
//  ── S29B6：本檔是相機的**唯一控制來源** ─────────────────────────────────
//  舊架構是「drei OrbitControls 持有 pan/zoom + 本控制器每幀覆寫 controls.target」
//  的雙頭馬車，且 OrbitControls 的 `enablePan` 被寫死成 debug（預設 false）
//  ⇒ 地圖不能平移、只能旋轉。29B6 移除 OrbitControls 與 CameraRig：
//    · pan/zoom 的**狀態**在 `battle/cameraStore`（clamp 於 WORLD_BOUNDS）。
//    · 手勢在 `MobaView3D`（單指拖曳 / 雙指捏合 / 滾輪）→ 寫回 cameraStore。
//    · **只有本檔**把 cameraStore 的 pan/zoom 套用到 three 相機。
//  相機為固定俯角的 2.5D 正交戰術視角：可 pan / zoom，**不旋轉**
//  （見 docs/design/MOBA_2.5D視角與資產策略.md）。
//
//  焦點來自 battleFocus.computeSpectatorFocus(snapshot)（純呈現層推導，不動引擎）。
//  任何模式、任何 pan/zoom 都不讀寫引擎 ⇒ **不可能改變模擬結果**。
// ============================================================================

import { useRef } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import { useGameStore } from "../../useGameStore.js";
import { computeSpectatorFocus } from "../battleFocus.js";
import { useBattleStore } from "../battleStore.js";
import { useCameraStore, ZOOM_MIN, ZOOM_MAX } from "../cameraStore.js";
import { WORLD_BOUNDS, WORLD_SCALE, worldX, worldZ } from "../../gameData.js";
import { objectivePitOf } from "../../platform/contracts/objectiveLayout.js";
import { recentUltimateShot } from "./spectatorCastFraming.js";
import { useReducedBattleMotion } from "../moba/render/useReducedBattleMotion.js";

const wx = worldX, wz = worldZ;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * 2.5D 正交戰術視角的**固定**俯角方向（相機相對焦點的位移）。
 * 數值 = 29B5 之前 `<OrthographicCamera position={[55*S,78*S,78*S]}>` 對 target [0,0,0]
 * 的位移 ⇒ 移除 OrbitControls 後畫面角度**逐值不變**，只是改由本檔驅動。
 */
export const CAM_OFFSET = Object.freeze({ x: 55 * WORLD_SCALE, y: 78 * WORLD_SCALE, z: 78 * WORLD_SCALE });

/** 依視窗尺寸推導「看到 span 個世界單位寬」所需的正交 zoom（0.62 = 俯角投影係數）。 */
export function fitZoomFor(width, height, mobile) {
  const renderedSpan = Math.max(WORLD_BOUNDS.width, WORLD_BOUNDS.height) * WORLD_SCALE;
  const span = renderedSpan * (mobile ? 0.78 : 1.38); // 手機聚焦有效戰場、桌機容納全圖
  return clamp(Math.min(width / span, height / (span * 0.62)), 2.0, 9);
}

/** 把 cameraStore 的邏輯 pan + zoom 套到 three 正交相機（固定俯角、零旋轉）。 */
function applyCamera(camera, panX, panY, zoom, perspective = null, pitchOffset = 0) {
  const fx = wx(panX), fz = wz(panY);
  if (perspective) {
    // A steeper line of sight over foreground roofs, without entering any model.
    const close = clamp((zoom-6)/12,0,1);
    const pitch = ((perspective.pitchDeg + pitchOffset + (15-pitchOffset)*close) * Math.PI) / 180;
    const yaw = (perspective.yawDeg * Math.PI) / 180;
    const distance = camera.isOrthographicCamera ? 700 : clamp(perspective.distDefault * (perspective.zoomDefault / zoom),
      perspective.distMin, perspective.distMax);
    const h = Math.sin(pitch) * distance;
    const back = Math.cos(pitch) * distance;
    camera.position.set(fx - Math.sin(yaw) * back, h, fz + Math.cos(yaw) * back);
  } else {
    camera.position.set(fx + CAM_OFFSET.x, CAM_OFFSET.y, fz + CAM_OFFSET.z);
  }
  camera.lookAt(fx, 0, fz);
  if (camera.isOrthographicCamera) {
    camera.zoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
    camera.updateProjectionMatrix();
  }
}

const FOCUS_DEADBAND = WORLD_BOUNDS.width * 0.027; // 約 6 邏輯單位，由 world metadata 派生
const FOCUS_HOLD_SEC = 3.2;
const FOCUS_SCORE_MARGIN = 2;

// ── feature/moba-spectacle-vision：導播節拍（auto shot）──────────────────────
//  zoom 倍率是相對「視窗取景 base」；pitch 是相對既有俯角的偏移（度，負值＝壓低、更有臨場感）。
//  ⚠ 防暈眩：節拍至少停留 BEAT_DWELL **真實**秒才可以換（擊殺特寫 PUNCH_DWELL）——用真實時間而不是模擬時間，
//    否則 4× 播放時 3.2 模擬秒只剩 0.8 真實秒；zoom／pitch 都慢速插值；
//    yaw 永遠不動（2.5D 戰術視角不旋轉）。
export const BEAT_SHOT = Object.freeze({
  punch: { zoom: 1.85, pitch: -9 }, fight: { zoom: 1.45, pitch: -5 }, skirmish: { zoom: 1.22, pitch: -2 },
  objective: { zoom: 1.12, pitch: -3 }, roam: { zoom: 0.92, pitch: 0 },
});
const STATIC_SHOT = Object.freeze({ close: { zoom: 1.8, pitch: -9 }, wide: { zoom: 0.68, pitch: 3 } });
const BEAT_DWELL = 3.2, PUNCH_DWELL = 1.5, PUNCH_WINDOW = 2.5;
const KILL_EVENTS = new Set(["KILL", "FIRST_BLOOD", "MULTI_KILL", "ACE"]);

/** 依目前資料決定節拍（純函式；events 依時間排序）。 */
export function beatFor(snapTs, focus, events, onPit) {
  for (let i = (events?.length ?? 0) - 1; i >= 0; i--) {
    const ev = events[i];
    if (snapTs - ev.t > PUNCH_WINDOW) break;
    if (KILL_EVENTS.has(ev.type)) return "punch";
  }
  if (onPit && focus.intensity > 0.25) return "objective";
  if (focus.intensity >= 0.55) return "fight";
  if (focus.intensity >= 0.2) return "skirmish";
  return "roam";
}

export default function BattleCameraController({
  subjects = null,
  follow = true,
  mobile = false,
  posLerp = 0.05,      // target 跟隨柔順度（越小越穩）
  zoomLerp = 0.04,
  source = null,       // S29B6：呈現資料源（預設 live useGameStore；Replay 傳唯讀 adapter）
  perspective = null,  // Milestone D：runtime-v2 保留既有 perspective 構圖，由同一控制器驅動
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const lockRef = useRef(null);             // 目前鎖定的焦點（目標停留與 deadband）
  const lastCast = useRef({ snapshot: null, shot: null });
  const reducedMotion = useReducedBattleMotion();
  const beatRef = useRef({ beat: "roam", since: -Infinity, pitch: 0 });   // auto 節拍＋目前俯角偏移
  const viewRef = useRef(null);             // 相機當下實際看到的位置（平滑用）

  useFrame((_,dt) => {
    const cam = useCameraStore.getState();
    const isMobile = mobile || size.width <= 640;
    const base = perspective ? (isMobile ? perspective.zoomMobile : perspective.zoomDefault)
      : fitZoomFor(size.width, size.height, isMobile);
    if (!viewRef.current) viewRef.current = { x: cam.pan.x, y: cam.pan.y, zoom: base };
    const V = viewRef.current;
    const damp=k=>reducedMotion?1:1-Math.exp(-k*Math.min(.12,dt));
    if(cam.mode==='free'&&cam.fullMap&&perspective){
      V.x=WORLD_BOUNDS.centerX; V.y=WORLD_BOUNDS.centerY;
      V.zoom=.96*Math.min(size.width/WORLD_BOUNDS.width,size.height/WORLD_BOUNDS.height)/WORLD_SCALE;
      cam.setAutoTarget({x:V.x,y:V.y,zoom:V.zoom});
      applyCamera(camera,V.x,V.y,V.zoom,perspective,89.99-perspective.pitchDeg);
      return;
    }

    // ── free：玩家手動 pan/zoom ⇒ 1:1 直接套用（不平滑，避免與手勢互相追尾）──
    if (cam.mode === "free") {
      V.x = cam.pan.x; V.y = cam.pan.y; V.zoom = lerp(V.zoom,cam.zoom,damp(18));
      applyCamera(camera, V.x, V.y, V.zoom, perspective, beatRef.current.pitch);
      return;
    }

    // 自動模式：先平滑，再把**螢幕上實際看到的**視野寫回 store。
    //   store.pan/zoom 因此永遠等於當下畫面 ⇒ 玩家一伸手指切進 free 時，
    //   free 直接接續同一個視野（不會跳回導播的目標點），且 free/自動共用同一份狀態。
    const B = beatRef.current;
    const glide = (tx, tz, wantZoom, pl = posLerp, wantPitch = 0) => {
      V.x = lerp(V.x, tx, pl);
      V.y = lerp(V.y, tz, pl);
      V.zoom = lerp(V.zoom, wantZoom, zoomLerp);
      B.pitch = lerp(B.pitch, wantPitch, 0.03);
      cam.setAutoTarget({ x: V.x, y: V.y, zoom: V.zoom });
      applyCamera(camera, V.x, V.y, V.zoom, perspective, B.pitch);
    };

    // ── 非跟隨（賽前待機）：世界中心 + 視窗取景（原 CameraRig 的職責）───────
    const src = source ?? useGameStore;
    const snap = src.getState().snapshot;
    if (!follow || !snap?.players?.length) {
      glide(WORLD_BOUNDS.centerX, WORLD_BOUNDS.centerY, base);
      return;
    }

    // ── heroFocus：點擊英雄 ⇒ 拉近聚焦；到期自動回導播 ─────────────────────
    if (cam.mode === "heroFocus") {
      if (performance.now() > cam.focusUntil) { cam.backToDirector(); return; }
      if(cam.focusUntil===Infinity&&subjects){
        const h=subjects.current.heroes.find(v=>v.id===cam.heroId);
        if(!h||h.fogHidden)return; // don't reveal a hidden opponent's destination
        const {x,y}=h.position;
        const jump=Math.hypot(x-V.x,y-V.y)>35||V.lastSeat!==cam.heroId;
        V.lastSeat=cam.heroId;
        const k=jump?1:damp(13);
        V.x=lerp(V.x,x,k); V.y=lerp(V.y,y,k);
        V.zoom=lerp(V.zoom,Math.min(cam.focusZoom,size.width/23,size.height/14),damp(10));
        B.pitch=lerp(B.pitch,0,damp(10));
        cam.setAutoTarget({x:V.x,y:V.y,zoom:V.zoom});
        applyCamera(camera,V.x,V.y,V.zoom,perspective,B.pitch);
        return;
      }
      const hero = snap.players.find((p) => p.id === cam.heroId);
      if (!hero) { cam.backToDirector(); return; }
      glide(hero.pos.x, hero.pos.y, base * (isMobile ? 1.45 : 1.32), 0.09);
      return;
    }

    // ── director / objectiveFocus ──────────────────────────────────────────
    // Sprint07 導播：VICTORY鎖主堡 > ACE/連殺 > 推塔/龍/巴龍事件 > 交戰聚類 > 重心
    // S29B6：注入 source（Replay）時**不讀 live battleStore**——重播的焦點必須完全由
    //   replay frame 推導（`computeFocus(snap)` 的交戰聚類/重心），否則會被上一場現場
    //   對戰殘留的 events 影響。replay.events 也沒有 `pos` 欄位，餵進去等於沒有作用。
    const cameraEvents = source
      ? (source.getCameraEvents?.() ?? snap.cameraEvents ?? [])
      : useBattleStore.getState().events;
    const f = computeSpectatorFocus(snap, cameraEvents);
    const nowSec = performance.now() / 1000;
    const lock = lockRef.current;
    const sameTarget = lock?.key === f.key;
    const focusHeld = nowSec - (lock?.since ?? -Infinity);
    const urgent = f.kind === "event" && (f.score ?? 0) > (lock?.score ?? 0);
    const lockedPair = lock?.kind === "fight" ? String(lock.key).split(":")
      .map((id) => snap.players.find((p) => p.id === id && !p.dead)) : [];
    const staleFight = lock?.kind === "fight" && (lockedPair.some((p) => !p)
      || Math.hypot(lockedPair[0].pos.x - lockedPair[1].pos.x,
        lockedPair[0].pos.y - lockedPair[1].pos.y) > 8);
    const staleEvent = lock?.kind === "event" && f.kind !== "event"
      && focusHeld >= PUNCH_DWELL && !snap.players.some((p) => !p.dead
        && Math.hypot(p.pos.x - lock.x, p.pos.y - lock.y) < 8);
    // A live melee can displace a lower-value shot after a short hold. Ordinary
    // candidate changes need the full dwell, so a second proximity cluster
    // cannot send the lens across the map every snapshot.
    const canCut = !lock || sameTarget || staleFight || staleEvent || urgent && focusHeld >= PUNCH_DWELL
      || focusHeld >= FOCUS_HOLD_SEC && ((f.score ?? 0) >= (lock.score ?? 0) - FOCUS_SCORE_MARGIN
        || f.kind === "roam" || lock.kind === "event");
    if (canCut) {
      const since = sameTarget ? lock.since : nowSec;
      if (!sameTarget || Math.hypot(f.x - lock.x, f.y - lock.y) > FOCUS_DEADBAND)
        lockRef.current = { ...f, since };
      else Object.assign(lockRef.current, { intensity: f.intensity, score: f.score });
    }
    const L = lockRef.current;
    // objectiveFocus = 導播的自動子模式：焦點鎖在坑上（龍/巴龍爭奪）
    const onPit = ["dragon", "baron"].some((k) => {
      const pit = objectivePitOf(snap, k);
      return Math.hypot(L.x - pit.x, L.y - pit.y) < 1;
    });
    const want = onPit ? "objectiveFocus" : "director";
    if (cam.mode !== want) cam.setMode(want);   // setMode 內建同值免重繪

    const shot = cam.shot ?? "auto";
    if (shot === "tactical") {
      const fight = base * (isMobile ? 1.34 : 1.24);
      glide(L.x, L.y, lerp(base, fight, L.intensity));
      return;
    }
    if (shot === "close" || shot === "wide") {
      const s = STATIC_SHOT[shot];
      glide(L.x, L.y, base * s.zoom, posLerp, s.pitch);
      return;
    }
    //  auto：節拍＋停留時間（hysteresis）。擊殺特寫可以較快插入，其餘至少停 BEAT_DWELL 秒。
    const want2 = beatFor(snap.ts ?? 0, L, cameraEvents, onPit);
    const held = nowSec - B.since;
    if (want2 !== B.beat && (held >= BEAT_DWELL || (want2 === "punch" && held >= PUNCH_DWELL) || !Number.isFinite(B.since))) {
      B.beat = want2; B.since = nowSec;
      cam.setBeat(want2);
    }
    const s = BEAT_SHOT[B.beat] ?? BEAT_SHOT.roam;
    // 交戰人數多且陣形分散時，讓兩側後排仍留在導播畫面內。
    let zoom = s.zoom;
    if (B.beat === "fight" || B.beat === "objective") {
      let count = 0, extent = 0, blue = false, red = false;
      for (const hero of snap.players) {
        if (hero.dead || !hero.pos) continue;
        const distance = Math.hypot(hero.pos.x - L.x, hero.pos.y - L.y);
        if (distance > 12) continue;
        count++;
        extent = Math.max(extent, distance);
        blue ||= hero.side === "blue";
        red ||= hero.side === "red";
      }
      if (count >= 4 && blue && red) zoom /= 1 + clamp((extent - 4) / 24, 0, 0.32);
    }
    if (reducedMotion) {
      glide(L.x, L.y, base, posLerp, 0);
      return;
    }
    if (lastCast.current.snapshot !== snap) {
      lastCast.current = { snapshot: snap, shot: recentUltimateShot(snap) };
    }
    const cast = lastCast.current.shot;
    // 只微調同一場交戰的構圖，保留擊殺特寫與玩家剛選定的視角。
    if (cast && L.kind === "fight" && B.beat !== "punch" && Math.hypot(cast.x - L.x, cast.y - L.y) <= 8) {
      glide(lerp(L.x, cast.x, 0.35), lerp(L.y, cast.y, 0.35), base * zoom / (1 + Math.min(0.18, cast.span / 60)), posLerp, s.pitch);
      return;
    }
    glide(L.x, L.y, base * zoom, posLerp, s.pitch);
  }, -2.5);

  return null;
}
