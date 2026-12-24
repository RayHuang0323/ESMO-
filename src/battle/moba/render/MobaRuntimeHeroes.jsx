import { diagnosticsEnabled } from "./runtimeDiagnostics.js";
// ============================================================================
//  battle/moba/render/MobaRuntimeHeroes.jsx — 正式 Runtime 的英雄呈現（H.1）
//
//  【職責】把 Runtime Adapter 輸出的 10 名英雄畫成 3D。**只畫**，不模擬：
//   位置、血量、存活、等級全部來自 LogicEngine snapshot（經 mobaRuntimeMapAdapter）。
//   本檔不 import LogicEngine、不寫任何 store、不決定英雄要往哪走。
//
//  【H.3 Prototype Hero】刻意做「看得懂、跑得動」的低成本角色，不是最終模型：
//    · 共用膠囊本體 + 四種 role 原型配件（守衛/游擊/術士/射手）
//    · 陣營色（藍 / 紅）＋ 腳底選取環
//    · 頭頂血條（依 hpRatio 縮放）＋ 等級數字 ＋ 簡短名稱
//    · 死亡：本體降下、變半透明、血條隱藏
//    · 朝向：由 Adapter 依上一幀位移推出（snapshot 沒有 facing 欄位）
//  正式角色模型留給後續 Hero Asset Pipeline 逐步替換 body geometry。
//
//  【效能】
//    · geometry / material 只建立一次（useMemo），10 名英雄共用
//    · 每幀更新走 ref.position / ref.scale，不觸發 React re-render
//    · 名稱與等級使用 WebGL Plane，與血條共用 renderOrder；不會再由 DOM 疊在血條上
// ============================================================================
import React, { useEffect, useMemo, useRef, useLayoutEffect, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { auraTexture, makeAuraMaterial, makeMoteMaterial } from "./auraSprite.js";
import { WORLD_SCALE } from "../map/coordinateMapping.js";
import { LAYER_Y } from "../map/mapVisualStyle.js";
import { countMount, countUnmount } from "./runtimeDiagnostics.js";
import { archetypeData, HERO_VISUALS } from "../presentation/heroArchetypes.js";
import { heroById } from "../../../data/heroDatabase.js";
import { pixelsPerWorld, isCompactViewport, overheadScaleOf, nameplateScaleOf } from "./overheadScale.js";
import { useReducedBattleMotion } from "./useReducedBattleMotion.js";
import { sampleHeroActionPose } from "./heroActionPose.js";
import { ownsHeroAttack } from "../skills/heroSkillContract.js";

import { combatAssetRecord, combatBatch, combatModels, loadCombatCatalog, setCombatModelStatus } from "./candidate/localCombatOptions.js";

const CandidateHeroModel = import.meta.env.DEV && import.meta.env.MODE === "hero-combat-local"
  ? React.lazy(() => import("./candidate/CandidateHeroModel.jsx"))
  : null;

const S = WORLD_SCALE;
const TEAM_COLOR = { blue: 0x4d95f0, red: 0xf0574d };
const TEAM_DARK = { blue: 0x1d3f6b, red: 0x6b2420 };

/**
 * 【H.1-close 修正 ⑦】陣亡英雄的呈現。
 *
 * 前一版的死亡狀態是「本體沉下去 + 28% 透明 + 藏血條藏環 + 藏名牌」。
 * 資料上是對的（`deadHeroCount` 有值），但**畫面上等於看不見**：在全場視角
 * 屍體只是一團幾乎透明的殘影，和地形混在一起，Codex 視覺驗收因此把
 * 「03 中期截圖看不出陣亡英雄」列為 blocking。
 *
 * 這一版改成「看得出來是屍體，但明顯不是活人」：
 *   · **倒地**：本體從站姿旋轉成橫躺（剪影和站著的英雄一眼就分得開）
 *   · **降飽和**：隊色往灰色拉 60%，仍看得出藍／紅，但明顯褪色
 *   · **適度透明**：0.55（不是 0.28）——夠淡但不會消失
 *   · 血條、選取環、肩塊照樣隱藏
 *   · **沒有地面陣亡標記**（Owner Review 2026-09-25）：死亡後地面上不留任何常駐符號。
 *     陣亡由倒地本體、擊殺事件、HUD／Timeline、復活倒數表達；不要再換成另一種地面符號。
 *   · 名牌不再全隱藏，改為半透明＋去飽和 ⇒ 全圖視角仍認得出是誰陣亡
 */
const TEAM_DEAD = { blue: 0x718fb3, red: 0xaf726e };   // 隊色混 60% 灰

const DEAD = Object.freeze({
  bodyOpacity: 0.55,
  labelOpacity: 0.5,
});

/**
 * 【H.1-close】英雄原本站在 world y = 0，但**地面不在 y = 0**：
 * 路面在 HEIGHT.lane_surface（0.64）、路心亮帶 0.70、塔基 0.94。
 * 結果是每個英雄的腳都陷進路面裡，腳底選取環（原本只抬 0.12×1.7 = 0.20）
 * 更是整圈埋在地形底下、完全看不到。
 *
 * 這裡把英雄整體抬到走道表面，選取環再往上一點點壓過塔基
 * ⇒ 純 transform 修正，不動地形資料、不動任何模擬數值。
 *
 * ⚠ 地面層高度在 **LAYER_Y**（0..1 的地面鋪層排序），不是 HEIGHT（量體厚度）。
 *   兩個表都有 lane_surface 這個 key，取錯會拿到 undefined ⇒ position.y = NaN
 *   ⇒ 整個 matrixWorld 變 NaN ⇒ **10 名英雄全部從畫面上消失**（H.1-close 實測踩過）。
 *   下面的 GROUND_Y 之所以有 Number.isFinite 保險，就是為了讓這種取值錯誤
 *   退化成「英雄站在 y=0」而不是「英雄全部不見」。
 *
 * ⚠ 已知限制（列入 H.1 收尾報告，不在本輪修）：高地平台厚度是
 *   HEIGHT.base_platform = 3.6，站在自家基地平台上的英雄仍會陷入約 3 個世界單位。
 *   要正確處理需要「地形高度查詢」，那會動到地圖資料層 ⇒ 留給 H.2。
 */
const GROUND_Y = Number.isFinite(LAYER_Y.lane_surface) ? LAYER_Y.lane_surface : 0;
const RING_LIFT = 0.35;        // 地面元素（接地陰影）相對英雄根節點的高度（壓過 tower_pad 0.94）

/** 英雄本體尺寸（模擬單位 × WORLD_SCALE）。 */
const HERO = {
  radius: 1.15 * S,
  height: 2.6 * S,
  ringR: 1.9 * S,
  barW: 4.6 * S,
  barH: 0.39 * S,
  barY: 5.0 * S,
};
const NAMEPLATE = Object.freeze({
  width: HERO.barW * 0.84,
  height: 0.68 * S,
  compactWidth: HERO.barW * 0.64,
  compactHeight: 0.58 * S,
  y: HERO.barY + 1.18 * S,
});

/**
 * @param heroes  mobaRuntimeMapAdapter.adaptHeroes() 的輸出（長度應為 10）
 * @param showLabels 是否顯示名稱／等級（手機低階可關）
 */
export default function MobaRuntimeHeroes({
  heroes = [],
  groundRef = null,
  frameRef = null,
  showLabels = true,
  compactLabels = false,
  quality = "high",
  socketRegistry = null,
}) {
  const groupRefs = useRef(new Map());
  const [catalog, setCatalog] = useState();
  useEffect(() => {
    if (!combatModels) return undefined;
    const controller = new AbortController();
    loadCombatCatalog(controller.signal).then((value) => {
      if (!controller.signal.aborted) setCatalog(value);
    }, (error) => {
      if (!controller.signal.aborted) console.warn('[hero-combat]', error);
    });
    return () => controller.abort();
  }, []);
  const reduced = useReducedBattleMotion();

  //  共用資源：本體 / 肩塊 / 選取環 / 血條（10 名英雄共用同一組 geometry）
  const geo = useMemo(() => ({
    body: new THREE.CapsuleGeometry(HERO.radius, HERO.height, 4, 10),
    shoulder: new THREE.BoxGeometry(HERO.radius * 2.1, HERO.radius * 0.7, HERO.radius * 1.1),
    //  Battle Condition UX：腳下的**隊伍選取環**與四個 **Buff 環**已移除。
    //  它們是「介面圖示畫在地上」，在 MOBA 總覽鏡頭下讓每個角色都像站在儀表板上。
    //  取代品都掛在角色本體：
    //    · contactShadow — 中性的接地陰影（不帶隊色，純粹讓角色不浮在地面上）
    //    · aura          — 角色身上的柔光（隊色；有 Buff 時換成 Buff 色）
    //    · mote          — 兩顆繞著角色轉的光點（只有帶 Buff 時出現）
    //  ⚠ 技能範圍／鎖定／危險提示這類**有 gameplay 意義**的地面指示仍由
    //    HeroVfxRuntime 負責（短暫出現、跟著技能走），不在這裡。
    contactShadow: new THREE.CircleGeometry(HERO.ringR * 0.92, 18),
    mote: new THREE.OctahedronGeometry(HERO.radius * 0.22, 0),
    bar: new THREE.PlaneGeometry(1, 1),
    shield: new THREE.CylinderGeometry(HERO.radius * 0.78, HERO.radius * 0.78, HERO.radius * 0.3, 8),
    blade: new THREE.BoxGeometry(HERO.radius * 0.22, HERO.height * 0.92, HERO.radius * 0.18),
    staff: new THREE.CylinderGeometry(HERO.radius * 0.12, HERO.radius * 0.12, HERO.height * 1.25, 6),
    focus: new THREE.OctahedronGeometry(HERO.radius * 0.48, 0),
    launcher: new THREE.BoxGeometry(HERO.radius * 0.42, HERO.radius * 0.42, HERO.height * 0.95),
    crest: new THREE.ConeGeometry(HERO.radius * 0.42, HERO.radius * 0.72, 5),
    badge: new THREE.OctahedronGeometry(HERO.radius * 0.34, 0),
    helmBox: new THREE.BoxGeometry(HERO.radius * 1.05, HERO.radius * 0.88, HERO.radius * 1.0),
    helmRound: new THREE.DodecahedronGeometry(HERO.radius * 0.58, 0),
    gauntlet: new THREE.DodecahedronGeometry(HERO.radius * 0.6, 0),
    chest: new THREE.BoxGeometry(HERO.radius * 1.75, HERO.radius * 0.82, HERO.radius * 1.2),
    wing: new THREE.ConeGeometry(HERO.radius * 0.62, HERO.height * 1.1, 3),
    hammer: new THREE.BoxGeometry(HERO.radius * 1.3, HERO.radius * 0.72, HERO.radius * 0.72),
    teamBand: new THREE.TorusGeometry(HERO.radius * 0.92, HERO.radius * 0.16, 5, 14),
    teamMarker: new THREE.RingGeometry(HERO.radius * 0.34, HERO.radius * 0.62, 4),
    horn: new THREE.ConeGeometry(HERO.radius * 0.25, HERO.radius * 0.82, 5),
    hood: new THREE.ConeGeometry(HERO.radius * 0.78, HERO.radius * 1.08, 7, 1, true),
    halo: new THREE.TorusGeometry(HERO.radius * 0.72, HERO.radius * 0.1, 5, 16),
    //  Gameplay/Presentation audit：升級回饋（腳下金環＋上升光柱）。
    levelRing: new THREE.RingGeometry(HERO.ringR * 0.72, HERO.ringR * 0.98, 28),
    levelBeam: new THREE.CylinderGeometry(HERO.radius * 0.95, HERO.radius * 1.25, HERO.height * 2.4, 12, 1, true),
  }), []);

  const mats = useMemo(() => {
    const mk = (color, opts = {}) => new THREE.MeshStandardMaterial({
      color, roughness: 0.55, metalness: 0.05, flatShading: true, ...opts,
    });
    const accentByHero = Object.fromEntries(Object.entries(HERO_VISUALS).map(([id, spec]) => [
      id, mk(spec.accent, { emissive: spec.accent, emissiveIntensity: 0.36, metalness: 0.2 }),
    ]));
    const bodyByHero = Object.fromEntries(Object.entries(HERO_VISUALS).map(([id, spec]) => [
      id, mk(spec.primary ?? spec.accent, {
        emissive: spec.primary ?? spec.accent, emissiveIntensity: 0.14, metalness: 0.12,
      }),
    ]));
    const secondaryByHero = Object.fromEntries(Object.entries(HERO_VISUALS).map(([id, spec]) => [
      id, mk(spec.secondary ?? spec.trim, {
        emissive: spec.secondary ?? spec.trim, emissiveIntensity: 0.08, metalness: 0.16,
      }),
    ]));
    return {
      blue: mk(TEAM_COLOR.blue), red: mk(TEAM_COLOR.red),
      blueDark: mk(TEAM_DARK.blue), redDark: mk(TEAM_DARK.red),
      accent: mk(0xe8d7a4, { emissive: 0x5b4b25, emissiveIntensity: 0.35, metalness: 0.18 }),
      accentByHero, bodyByHero, secondaryByHero,
      //  陣亡本體：**去飽和的隊色** + 0.55 透明（0.28 太淡，全場視角等於消失）
      blueDead: mk(TEAM_DEAD.blue, { transparent: true, opacity: DEAD.bodyOpacity }),
      //  隱身（snapshot statusEffects `stealth`）：隊色半透明＋自發光閃動，一眼看得出「還在、但隱形」。
      blueStealth: mk(TEAM_COLOR.blue, { transparent: true, opacity: 0.3, depthWrite: false, emissive: TEAM_COLOR.blue, emissiveIntensity: 0.7 }),
      redStealth: mk(TEAM_COLOR.red, { transparent: true, opacity: 0.3, depthWrite: false, emissive: TEAM_COLOR.red, emissiveIntensity: 0.7 }),
      redDead: mk(TEAM_DEAD.red, { transparent: true, opacity: DEAD.bodyOpacity }),
      //  ── H.2-flicker：貼在地面上的環與標記一律加 polygonOffset ────────────────
      //  這些東西和地形**幾乎共面**（選取環只抬 0.35 世界單位、塔環 0.11、目標環 0.09）。
      //  只靠這點高度差要在深度緩衝裡分開，在 16-bit 的手機 context 上是不可能的
      //  （Δz 比高度差還大 ⇒ 逐幀在地形與環之間跳 ⇒ 肉眼看到閃爍）。
      //  polygonOffset 的單位是**深度緩衝的最小可解析差**，不是世界單位
      //  ⇒ 不管 16-bit 還是 24-bit 都會被推到地形前面，這是貼花的標準解法。
      //  ⚠ 刻意**不**關 depthTest：關掉的話環會穿透牆與塔畫在最上層，那是遮蔽錯誤。
      //  接地陰影：不帶隊色、不發光。它的工作只有「讓角色踩在地上」。
      contactShadow: new THREE.MeshBasicMaterial({
        map: auraTexture(), color: 0x05080d, transparent: true, opacity: 0.44, side: THREE.DoubleSide,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      }),
      //  角色柔光：一張徑向漸層貼圖（中心亮、邊緣透明）＋ Additive
      //  ⇒ 看起來是角色身上的光，而不是地上的圖示。隊色／Buff 色共用同一張貼圖。
      auraBlue: makeAuraMaterial(TEAM_COLOR.blue),
      auraRed: makeAuraMaterial(TEAM_COLOR.red),
      auraRedBuff: makeAuraMaterial(0xff5a43),
      auraBlueBuff: makeAuraMaterial(0x48aaff),
      auraDragon: makeAuraMaterial(0xc084fc),
      auraBaron: makeAuraMaterial(0xf4b85a),
      moteRedBuff: makeMoteMaterial(0xff7a5a),
      moteBlueBuff: makeMoteMaterial(0x6dc0ff),
      moteDragon: makeMoteMaterial(0xd8b4fe),
      moteBaron: makeMoteMaterial(0xffd580),
      //  ⚠ side: DoubleSide 是保險——血條群組已經每幀反轉回世界朝向（見 useFrame），
      //    但只要有人日後改動 facing 的套用方式，單面材質會讓血條**整條消失**而不是畫錯。
      //
      //  ⚠⚠ 【H.1-close 修正 ③】三個血條材質**必須全部 transparent**。
      //  three.js 的繪製順序是「先畫完所有不透明物件，再畫透明物件」，renderOrder
      //  只在**同一個佇列內**有效。原本背板 transparent、填色不透明
      //  ⇒ 填色先畫、深色背板後畫**蓋在上面** ⇒ 滿血血條看起來是一條全黑的空槽
      //  （H.1-close 在 05 近景截圖實測到）。全部放進透明佇列，renderOrder 20/21 才生效。
      barBg: new THREE.MeshBasicMaterial({ color: 0x0b1118, transparent: true, opacity: 0.82, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
      barBlue: new THREE.MeshBasicMaterial({ color: 0x54ceff, transparent: true, opacity: 1, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
      barRed: new THREE.MeshBasicMaterial({ color: 0xff6659, transparent: true, opacity: 1, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
      //  護盾段：接在目前血量後面的白色段（量＝snapshot 護盾 amount ÷ 絕對最大血量）。
      barShield: new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
      markerBlue: new THREE.MeshBasicMaterial({ color: TEAM_COLOR.blue, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      markerRed: new THREE.MeshBasicMaterial({ color: TEAM_COLOR.red, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      // D-fix3：實心命中標記不受場景光源／Bloom 洗淡，和血條下降同幀出現。
      hitBurst: new THREE.MeshBasicMaterial({
        color: 0xfff2c4, transparent: true, opacity: 1,
        depthTest: false, depthWrite: false, blending: THREE.NormalBlending, toneMapped: false,
      }),
    };
  }, []);

  useLayoutEffect(() => () => {
    Object.values(geo).forEach((g) => g.dispose());
    Object.values(mats).forEach((m) => (m && typeof m.dispose === "function" ? m.dispose() : Object.values(m ?? {}).forEach((child) => child?.dispose?.())));
  }, [geo, mats]);

  //  H.2-flicker：掛載計數（純觀測；見 MobaRuntimeStructures 內同樣的註解）
  useLayoutEffect(() => {
    countMount("heroes");
    return () => countUnmount("heroes");
  }, []);

  //  每幀把 Adapter 的最新位置寫進 ref（不經過 React state ⇒ 不重繪）
  useFrame(({ clock, camera, size }) => {
    //  Combat Feedback Polish：頭頂血條＋名牌依鏡頭維持可讀的畫面尺寸（總覽鏡頭放大、拉近回到世界尺寸）
    const ppw = pixelsPerWorld(camera, size), compactView = isCompactViewport(size);
    const overheadK = Math.min(overheadScaleOf(HERO.barW, ppw, compactView), (compactView?72:100)/(HERO.barW*ppw));
    const occupied = frameRef.current.overheads??=[];
    const point = new THREE.Vector3();
    const inv = new THREE.Quaternion();
    const offset = new THREE.Vector3();
    //  ⚠ 每幀讀 frameRef（最新位置），props.heroes 只負責決定「掛了哪些英雄」
    const live = frameRef?.current?.heroes ?? heroes;
    const effects = frameRef?.current?.effects ?? [];
    const now = clock.getElapsedTime();
    for (const h of live) {
      const node = groupRefs.current.get(h.id);
      if (!node) continue;
      const {
        root, body, shoulder, accessory, signature, headFeature, classLanguage,
        badge, crest, teamBand, contactShadow, aura, motes,
        bar, hitMarker, label, bodyAliveMaterial, secondaryAliveMaterial,
        proxyReady, candidateReady,
      } = node;
      const hitFx = effects.find((fx) => String(fx.targetId ?? "") === h.id && fx.phase === "impact");
      const actionFx = effects.find((fx) => String(fx.sourceId ?? "") === h.id && ownsHeroAttack(fx));
      const pose = sampleHeroActionPose(node.motion, h, actionFx, hitFx, frameRef?.current?.ts, now, reduced);
      const hit = pose.hit, cast = pose.wind, release = pose.release;
      node.pivot.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ');
      node.pivot.position.set(0, pose.lift * S + HERO.radius * 0.95 * pose.fall, pose.forward * S);
      //  ⚠ 地面不在 y = 0（見檔頭 GROUND_Y 註解）⇒ 英雄整體抬到走道表面。
      root.position.set(
        h.world.x, groundRef?.current?.(h.world.x, h.world.z) ?? GROUND_Y, h.world.z,
      );
      //  feature/moba-spectacle-vision：戰爭迷霧中的敵方英雄整隻隱藏（含血條）；掛載結構不變。
      root.visible = !h.fogHidden;
      //  feature/moba-combat-polish-r2：朝向。
      //   · 移動中 ⇒ 面向移動方向（原本的 h.facing）
      //   · 站定攻擊 ⇒ 面向自己這一擊的目標（打龍／巴龍／塔時不再背對目標）
      //   · 轉身用角度插值（每幀最多補 35%），不再一幀 180° 瞬轉 ⇒ 消除抖動感
      let wantYaw = h.facing;
      if ((wantYaw === null || wantYaw === undefined) && actionFx?.targetWorld) {
        const dx = actionFx.targetWorld.x - h.world.x, dz = actionFx.targetWorld.z - h.world.z;
        if (dx * dx + dz * dz > 0.25) wantYaw = Math.atan2(dx, dz);
      }
      if (wantYaw !== null && wantYaw !== undefined) {
        let diff = wantYaw - root.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        root.rotation.y += Math.abs(diff) < 0.02 ? diff : diff * 0.35;
      }
      // Milestone C：事件驅動的簡單前搖 / 揮擊 / 後座。只動既有低模零件，
      // 不新增動畫狀態機，Live 與 Replay 都直接讀同一份 effects。
      if (signature) {
        signature.rotation.x = -release * 0.68;
        signature.rotation.z = cast * 0.32 - release * 0.24;
      }
      if (accessory) {
        accessory.rotation.x = -release * 0.82;
        accessory.rotation.z = cast * 0.32;
      }
      if (shoulder) shoulder.rotation.z = release * 0.2 - hit * 0.18;
      if (crest) crest.rotation.y = now * 0.35 + cast * 0.9;
      if (classLanguage) {
        // 六職業的武器／施法群組保留不同動作語彙：法師／輔助環繞施法，
        // 刺客／戰士大幅前揮，射手有後座，坦克則以盾面前頂。
        const cls = h.combatClass ?? "fighter";
        classLanguage.rotation.y = (cls === "mage" || cls === "support")
          ? now * (cls === "support" ? 0.8 : 1.25) : release * 0.22;
        classLanguage.rotation.x = cls === "marksman" ? release * 0.28
          : (cls === "assassin" || cls === "fighter") ? -release * 0.48
            : cls === "tank" ? cast * 0.22 : cast * 0.12;
        classLanguage.position.z = cls === "marksman" ? -release * 0.42 * S
          : cls === "tank" ? cast * 0.28 * S : 0;
        classLanguage.scale.setScalar(1 + cast * 0.2 + release * 0.14);
        classLanguage.visible = !candidateReady && (h.alive || pose.fall < 0.76);
      }
      if (hitMarker) {
        hitMarker.visible = diagnosticsEnabled() && h.alive && hit > 0.02;
        if (hitMarker.visible) {
          hitMarker.position.y = HERO.height * 0.92 + Math.sin(now * 45) * 0.08 * S;
          hitMarker.position.z = HERO.radius * 1.18;
          hitMarker.scale.set(0.62 + hit * 1.3, 0.62 + hit * 1.8, 0.62 + hit * 1.3);
          hitMarker.rotation.x = now * 7.2;
          hitMarker.rotation.y = now * 9.4;
        }
      }
      //  ── 陣亡呈現（見檔頭 TEAM_DEAD / DEAD 註解）──────────────────────────
      //  倒地：本體由站姿轉成橫躺，高度降到「躺在地上」而不是「陷進地裡」
      //  ⇒ 剪影與站立的英雄完全不同，遠看也分得出來。
      body.position.y = HERO.height / 2 + HERO.radius;
      body.material = h.alive
        ? bodyAliveMaterial
        : (h.team === "blue" ? mats.blueDead : mats.redDead);
      //  proxy 就緒 ⇒ 隱藏占位幾何，讓 GLB 當主體；找不到模型 ⇒ 占位物照舊出現（fallback）。
      const placeholderVisible = (h.alive || pose.fall < 0.76) && !proxyReady;
      //  ⚠ 死亡時 body 必須留著：上一行才剛把屍體材質（blueDead/redDead）指定上去，
      //  若跟著 placeholderVisible 一起關掉，**所有英雄的屍體都會直接消失**
      //  （proxy 英雄的 GLB 在死亡時本來就會被 DadiHeroProxy 隱藏）。
      body.visible = !candidateReady && (h.alive ? !proxyReady : true);
      if (bodyAliveMaterial) bodyAliveMaterial.emissiveIntensity = 0.14 + hit * 1.65;
      //  肩塊只在活著時出現：屍體是一具橫躺的膠囊，多一塊方塊只會變回「色塊」
      if (shoulder) {
        shoulder.visible = placeholderVisible;
        shoulder.material = secondaryAliveMaterial;
      }
      if (accessory) accessory.visible = placeholderVisible;
      if (signature) signature.visible = placeholderVisible;
      if (headFeature) headFeature.visible = placeholderVisible;
      if (badge) badge.visible = placeholderVisible;
      if (crest) crest.visible = placeholderVisible;
      if (teamBand) teamBand.visible = placeholderVisible;
      //  接地陰影：活著／倒地都在（屍體也該有影子），只是倒地時淡一點。
      if (contactShadow) {
        contactShadow.visible = true;
        contactShadow.material.opacity = h.alive ? 0.44 : 0.22;
      }
      //  Buff 優先序：Baron > 巨龍 > 紅 Buff > 藍 Buff（同時吃到多個時只顯示最強的）
      const buffIds = h.alive ? new Set((h.buffs ?? []).map((buff) => buff.id)) : new Set();
      const topBuff = buffIds.has("baron") ? "baron"
        : buffIds.has("dragon") ? "dragon"
          : buffIds.has("red") ? "red"
            : buffIds.has("blue") ? "blue" : null;
      if (aura) {
        aura.visible = h.alive;
        aura.material = topBuff
          ? { baron: mats.auraBaron, dragon: mats.auraDragon, red: mats.auraRedBuff, blue: mats.auraBlueBuff }[topBuff]
          : (h.team === "blue" ? mats.auraBlue : mats.auraRed);
        //  有 Buff ⇒ 亮一點、呼吸快一點；平時只是很淡的隊色光。
        const base = topBuff ? 0.62 : candidateReady ? 0.21 : 0.34;
        const beat = topBuff ? Math.sin(now * 3.0) * 0.12 : Math.sin(now * 1.4) * 0.05;
        aura.material.opacity = Math.max(0, base + beat + hit * 0.5);
        aura.scale.set(HERO.ringR * 2.5, HERO.height * 1.7, 1);
        aura.parent.rotation.y = -root.rotation.y;   // 面向鏡頭（與血條同一招）
      }
      //  Buff 光點：只有帶 Buff 時出現，繞著角色轉。沒有 Buff ⇒ 整組隱藏。
      if (motes) {
        motes.visible = !!topBuff;
        if (topBuff) {
          const mat = { baron: mats.moteBaron, dragon: mats.moteDragon, red: mats.moteRedBuff, blue: mats.moteBlueBuff }[topBuff];
          motes.rotation.y = now * 1.25;
          for (let i = 0; i < motes.children.length; i++) {
            const m = motes.children[i];
            m.material = mat;
            m.position.y = HERO.height * (0.52 + 0.3 * Math.sin(now * 2.2 + i * 2.1));
          }
        }
      }
      bar.parent.visible = h.alive;
      //  【H.1-close 修正 ①】原本寫 `bar.scale.x = hpRatio`，把 JSX 裡設好的
      //  **世界寬度 HERO.barW 整個蓋掉** ⇒ 滿血血條只有 1 個世界單位寬（背板是 5.8），
      //  畫面上看起來就是「一條全黑的空血條」。寬度必須是 barW × hpRatio。
      bar.scale.x = HERO.barW * Math.max(0.001, h.hpRatio);
      //  血條以左緣為錨點縮放（scale 從中心縮 ⇒ 要補回一半位移）
      bar.position.x = -(HERO.barW / 2) * (1 - h.hpRatio);
      //  【H.1-close 修正 ②】血條是固定朝 +Z 的平面，卻掛在會隨 facing 轉動的 root 底下
      //  ⇒ 英雄背對鏡頭時血條轉成背面，MeshBasicMaterial 預設只畫正面 ⇒ **整條消失**。
      //  相機 yaw 固定為 0，所以把血條群組反轉回世界朝向就等於永遠面對鏡頭。
      // Billboard both rows, including a vertical map view. Reserve screen slots only for visible seats.
      inv.copy(root.quaternion).invert();
      bar.parent.quaternion.copy(inv).multiply(camera.quaternion);
      const w=HERO.barW*overheadK*ppw, height=HERO.barH*overheadK*ppw;
      const platePx=Math.min(compactView?21:25, Math.max(compactView?17:19, w*.28));
      const plateWidth=platePx*4;
      point.copy(root.position).project(camera);
      const x=point.x*size.width/2;
      const baseY=point.y*size.height/2+Math.max(13,HERO.barY*ppw*.78);
      let lift=0, withName=!!label&&h.alive&&ppw>1.25;
      if(root.visible&&h.alive){
        const collides=(y,wide,high)=>occupied.some(r=>Math.abs(x-r.x)<(wide+r.width)/2+2&&y<r.top+2&&y+high>r.bottom-2);
        for(let i=0;i<7;i++){
          if(!collides(baseY+lift,withName?plateWidth:w,height+(withName?platePx:0)+4))break;
          if(withName){withName=false;continue;}
          lift+=height+5;
        }
        occupied.push({x,width:withName?plateWidth:w,bottom:baseY+lift-height,top:baseY+lift+height+(withName?platePx:0)+4});
      }
      const place=(group,y)=>group.position.copy(offset.set(0,y/ppw,0).applyQuaternion(group.quaternion));
      place(bar.parent,baseY-point.y*size.height/2+lift);
      const resource=node.resource;
      if(resource){
        resource.parent.visible=Number.isFinite(h.reserve);
        resource.scale.x=HERO.barW*(h.reserve??0);
        resource.position.x=(resource.scale.x-HERO.barW)/2;
      }
      bar.parent.scale.setScalar(overheadK);
      // D-fix3：名稱／等級已改為 WebGL Plane。它與血條在同一透明佇列，
      // renderOrder 明確低於血條，所以即使多人重疊也不會由 DOM 蓋住血量。
      // 陣亡仍保留低透明名牌，方便全場視角辨認倒地英雄。
      if (label) {
        label.visible=withName;
        label.parent.quaternion.copy(bar.parent.quaternion);
        label.parent.scale.set(plateWidth/(label.scale.x*ppw),platePx/(label.scale.y*ppw),1);
        place(label.parent,baseY-point.y*size.height/2+lift+height*.7+platePx*.55);
      }
      applyHpBarExtras(node, h);
      applyLevelUpFx(node, h, now);
      applyStealth(node, h, now, mats);
    }
  }, -1.8);

  return (
    <group name="moba-runtime-heroes">
      {heroes.map((h) => (
        <HeroUnit
          key={h.id}
          hero={h}
          candidate={combatAssetRecord(h.heroId, catalog)}
          geo={geo}
          mats={mats}
          frameRef={frameRef}
          groundRef={groundRef}
          showLabel={showLabels}
          compactLabel={compactLabels}
          quality={quality}
          socketRegistry={socketRegistry}
          reducedMotion={reduced}
          register={(id, node) => {
            if (node) groupRefs.current.set(id, node);
            else groupRefs.current.delete(id);
          }}
        />
      ))}
    </group>
  );
}

//  ── Gameplay/Presentation audit（2026-09-29）：血條刻度／護盾段／升級／隱身 ─────────────
//  全部只讀 adapter 的英雄資料（snapshot 同一份），不寫任何戰鬥狀態。
//  刻度：細線每 250 HP、粗線每 1000 HP（坦克 ~1900 HP ⇒ 7 細 1 粗；射手 ~970 ⇒ 3 細），
//  血條寬度不變，靠刻度密度讀出「這條血有多厚」。沒有絕對血量（Replay 精簡 frame）⇒ 不畫刻度。
const HP_TICK = Object.freeze({ small: 250, big: 1000 });
const LEVEL_UP_SEC = 1.15;

function makeTickTexture(lineFrac, alpha) {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 4;
  const g = c.getContext("2d");
  g.fillStyle = `rgba(6,10,16,${alpha})`;
  g.fillRect(0, 0, Math.max(2, Math.round(64 * lineFrac)), 4);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

function applyHpBarExtras(node, h) {
  const { ticksSmall, ticksBig, shieldSeg } = node;
  const st = node.root.userData;   // 狀態掛在 root（穩定），node 物件會隨 register 重建
  const maxAbs = h.maxHpAbs;
  const showTicks = !!(h.alive && maxAbs > 0);
  if (ticksSmall && ticksBig) {
    ticksSmall.visible = showTicks && maxAbs > HP_TICK.small;
    ticksBig.visible = showTicks && maxAbs > HP_TICK.big;
    if (showTicks && st.tickMax !== maxAbs) {
      st.tickMax = maxAbs;
      ticksSmall.material.map.repeat.x = maxAbs / HP_TICK.small;
      ticksBig.material.map.repeat.x = maxAbs / HP_TICK.big;
    }
  }
  if (shieldSeg) {
    const sh = h.alive && maxAbs ? (h.statusEffects ?? []).find((e) => e.id === "shield" && e.amount > 0) : null;
    const frac = sh ? Math.min(1, sh.amount / maxAbs) : 0;
    shieldSeg.visible = frac > 0.004;
    if (shieldSeg.visible) {
      //  護盾接在目前血量後面；滿血時從右端往回疊（不超出血條）
      const start = Math.min(h.hpRatio, 1 - frac);
      shieldSeg.scale.x = HERO.barW * frac;
      shieldSeg.position.x = -HERO.barW / 2 + HERO.barW * (start + frac / 2);
    }
  }
}

function applyLevelUpFx(node, h, now) {
  const { levelRing, levelBeam } = node;
  if (!levelRing || !levelBeam) return;
  const st = node.root.userData;
  //  升級偵測：同一英雄 level 變大（live `mlv`／Replay `lv` 同源）。首幀只記錄、不播。
  if (st.prevLevel != null && h.level > st.prevLevel && h.alive) st.levelAt = now;
  st.prevLevel = h.level;
  const k = st.levelAt != null ? (now - st.levelAt) / LEVEL_UP_SEC : 1;
  const on = k >= 0 && k < 1;
  levelRing.visible = on;
  levelBeam.visible = on;
  if (!on) return;
  const ease = 1 - (1 - k) * (1 - k);
  levelRing.scale.setScalar(0.7 + ease * 1.5);
  levelRing.material.opacity = 0.95 * (1 - k);
  levelBeam.scale.set(1, 0.4 + ease * 0.8, 1);
  levelBeam.material.opacity = 0.42 * (1 - k) * (k < 0.15 ? k / 0.15 : 1);
}

const STEALTH_PARTS = ["body", "shoulder", "accessory", "signature", "headFeature", "classLanguage", "badge", "crest", "teamBand"];
function applyStealth(node, h, now, mats) {
  const stealthed = !!(h.alive && (h.statusEffects ?? []).some((e) => e.id === "stealth"));
  const st = node.root.userData;
  if (!stealthed && !st.stealthed) return;
  st.stealthed = stealthed;
  const mat = h.team === "blue" ? mats.blueStealth : mats.redStealth;
  if (stealthed) mat.opacity = 0.24 + 0.1 * Math.sin(now * 5.2);
  for (const key of STEALTH_PARTS) {
    node[key]?.traverse?.((m) => {
      if (!m.isMesh) return;
      if (stealthed) {
        if (m.material !== mat) { m.userData.preStealthMat = m.material; m.material = mat; }
      } else if (m.userData.preStealthMat) {
        m.material = m.userData.preStealthMat;
        delete m.userData.preStealthMat;
      }
    });
  }
}

function HeroUnit({ hero, candidate, geo, mats, frameRef, groundRef, showLabel, compactLabel, quality, socketRegistry, reducedMotion, register }) {
  const rootRef = useRef();
  const bodyRef = useRef();
  const pivotRef = useRef();
  const motionRef = useRef({});
  const shoulderRef = useRef();
  const barRef = useRef();
  const contactShadowRef = useRef();
  const auraRef = useRef();
  const motesRef = useRef();
  const accessoryRef = useRef();
  const signatureRef = useRef();
  const headFeatureRef = useRef();
  const classLanguageRef = useRef();
  const badgeRef = useRef();
  const crestRef = useRef();
  const teamBandRef = useRef();
  const hitMarkerRef = useRef();
  const labelRef = useRef(), resourceRef=useRef();
  const ticksSmallRef = useRef();
  const ticksBigRef = useRef();
  const shieldSegRef = useRef();
  const levelRingRef = useRef();
  const levelBeamRef = useRef();
  //  每名英雄自己的刻度貼圖（repeat 依本人絕對最大血量）與升級特效材質（各自淡出）。
  const extraMats = useMemo(() => ({
    ticksSmall: new THREE.MeshBasicMaterial({ map: makeTickTexture(0.06, 0.62), transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
    ticksBig: new THREE.MeshBasicMaterial({ map: makeTickTexture(0.14, 0.92), transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
    levelRing: new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
    levelBeam: new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
  }), []);
  useLayoutEffect(() => () => {
    Object.values(extraMats).forEach((m) => { m.map?.dispose(); m.dispose(); });
  }, [extraMats]);
  const [candidateReadyUrl, setCandidateReadyUrl] = useState(null);
  const candidateUrl = candidate?.url ?? null;
  const candidateVersion = candidate?.version ?? null;
  const candidateReady = !!candidateUrl && candidateReadyUrl === candidateUrl;
  const onCandidateReady = React.useCallback((ready) => {
    setCandidateReadyUrl(ready ? candidateUrl : null);
    setCombatModelStatus(hero.id, hero.heroId, ready ? "ready" : "fallback", candidateVersion);
  }, [candidateUrl, candidateVersion, hero.id, hero.heroId]);
  useEffect(() => {
    if (!candidateUrl) return undefined;
    setCombatModelStatus(hero.id, hero.heroId, "loading", candidateVersion);
    return () => setCombatModelStatus(hero.id, hero.heroId, null);
  }, [candidateUrl, candidateVersion, hero.id, hero.heroId]);
  const visual = hero.visual ?? HERO_VISUALS[hero.heroId] ?? null;
  const archetype = archetypeData(hero.archetype);
  const bodyMaterial = mats.bodyByHero?.[visual?.id] ?? mats.accent;
  const secondaryMaterial = mats.secondaryByHero?.[visual?.id]
    ?? (hero.team === "blue" ? mats.blueDark : mats.redDark);
  const team = hero.team === "blue" ? "blue" : "red";
  const labelTexture = useMemo(
    () => makeHeroLabelTexture(shortHeroName(hero), hero.level, team, compactLabel),
    [hero.championId, hero.displayName, hero.level, team, compactLabel],
  );
  const labelMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    map: labelTexture,
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    sizeAttenuation: true,
  }), [labelTexture]);
  useLayoutEffect(() => () => {
    labelMaterial.dispose();
    labelTexture.dispose();
  }, [labelMaterial, labelTexture]);

  useLayoutEffect(() => {
    register(hero.id, {
      root: rootRef.current, pivot: pivotRef.current, motion: motionRef.current,
      body: bodyRef.current, shoulder: shoulderRef.current,
      accessory: accessoryRef.current,
      signature: signatureRef.current,
      headFeature: headFeatureRef.current,
      classLanguage: classLanguageRef.current,
      badge: badgeRef.current, crest: crestRef.current,
      teamBand: teamBandRef.current,
      contactShadow: contactShadowRef.current,
      aura: auraRef.current,
      motes: motesRef.current,
      bar: barRef.current,
      ticksSmall: ticksSmallRef.current,
      ticksBig: ticksBigRef.current,
      shieldSeg: shieldSegRef.current,
      levelRing: levelRingRef.current,
      levelBeam: levelBeamRef.current,
      hitMarker: hitMarkerRef.current,
      label: labelRef.current, resource:resourceRef.current,
      bodyAliveMaterial: bodyMaterial,
      secondaryAliveMaterial: secondaryMaterial,
      proxyReady: candidateReady, candidateReady,
    });
    return () => register(hero.id, null);
  }, [hero.id, register, bodyMaterial, secondaryMaterial, candidateReady, showLabel]);

  const resolvedVisual = visual ?? { badge: archetype.accessory, scale: archetype.bodyScale };
  const accentMaterial = mats.accentByHero?.[resolvedVisual.id] ?? mats.accent;
  //  ⚠ 手機版問題標記 #3「畫面偶發閃爍/破圖感」：本檔所有 mesh 每幀都用 ref 直接改
  //  position/scale/visible（見下面 useFrame），但 geometry 的 boundingSphere 是照
  //  「建立當下」的局部座標算的、不會跟著位置更新重算。加上運鏡（RTS 大範圍平移/縮放）
  //  常讓角色貼近畫面邊緣，Three 預設的 frustum culling 在這種「物件常在視錐邊界」的
  //  情境下很容易誤判剔除，一幀不畫就是閃爍。這正是 `docs/09_技術債務清單.md` §附錄
  //  記載過的既有教訓（「玩家 mesh 一律 frustumCulled=false，否則會閃爍/消失」）——
  //  地圖的靜態量體（MobaMapBlockout.jsx）已經照做，H.1 新增的 Runtime 英雄卻漏了。
  //  英雄只有 10 個、幾何很小，全部關掉 culling 的效能代價可忽略。
  return (
    <group ref={rootRef} position={[hero.world.x, groundRef?.current?.(hero.world.x, hero.world.z) ?? GROUND_Y, hero.world.z]}
      userData={{ heroId: hero.id, team }}>
      {/* 接地陰影：中性色，唯一的地面元素（抬到地形表面之上，否則埋在路面下）*/}
      <mesh ref={contactShadowRef} geometry={geo.contactShadow} material={mats.contactShadow}
        position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}
        frustumCulled={false} userData={{ part: "hero-contact-shadow" }} />
      {/* 角色柔光：面向鏡頭的漸層光暈（隊色；帶 Buff 時換 Buff 色）*/}
      <group position={[0, HERO.height * 0.58, 0]}>
        <mesh ref={auraRef} geometry={geo.bar} material={team === "blue" ? mats.auraBlue : mats.auraRed}
          renderOrder={12} frustumCulled={false} userData={{ part: "hero-aura", team }} />
      </group>
      {/* Buff 光點：繞著角色轉，只有帶 Buff 時 visible（見 useFrame）*/}
      <group ref={motesRef} visible={false} userData={{ part: "hero-buff-motes" }}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} geometry={geo.mote} material={mats.moteBaron}
            position={[
              Math.cos((i / 3) * Math.PI * 2) * HERO.ringR * 0.78,
              HERO.height * 0.6,
              Math.sin((i / 3) * Math.PI * 2) * HERO.ringR * 0.78,
            ]}
            renderOrder={13} frustumCulled={false} />
        ))}
      </group>
      {/* 本體（膠囊） */}
      {CandidateHeroModel && candidateUrl && (
        <React.Suspense fallback={null}>
          <CandidateHeroModel key={candidateUrl} hero={hero} frameRef={frameRef} assetUrl={candidateUrl} metadata={candidate}
            quality={quality} batch={combatBatch} reducedMotion={reducedMotion} groundRef={groundRef}
            socketRegistry={socketRegistry} onReady={onCandidateReady} />
        </React.Suspense>
      )}
      <group ref={pivotRef} name="hero-action-pivot">
      <mesh ref={bodyRef} geometry={geo.body} material={bodyMaterial}
        scale={resolvedVisual.scale ?? archetype.bodyScale}
        position={[0, HERO.height / 2 + HERO.radius, 0]} castShadow={false}
        frustumCulled={false} userData={{ part: "hero-body" }} />
      <mesh ref={hitMarkerRef} geometry={geo.focus} material={mats.hitBurst}
        position={[0, HERO.height * 0.92, HERO.radius * 1.18]}
        visible={false} renderOrder={65} frustumCulled={false}
        userData={{ part: "hero-hit-reaction" }} />
      {/* 肩塊：讓剪影不只是膠囊，遠看能分辨正面 */}
      <mesh ref={shoulderRef} geometry={geo.shoulder}
        material={secondaryMaterial}
        scale={archetype.shoulderScale}
        position={[0, HERO.height * 0.86, HERO.radius * 0.45]}
        frustumCulled={false} userData={{ part: "hero-shoulder" }} />
      <HeroAccessory ref={accessoryRef} type={resolvedVisual.badge ?? archetype.accessory} geo={geo}
        material={accentMaterial} teamMaterial={secondaryMaterial} />
      <HeroSignature ref={signatureRef} silhouette={resolvedVisual.silhouette} geo={geo}
        accent={accentMaterial} teamMaterial={secondaryMaterial} />
      <HeroHeadFeature ref={headFeatureRef} type={resolvedVisual.headFeature} geo={geo}
        accent={accentMaterial} secondary={secondaryMaterial} />
      <HeroClassLanguage ref={classLanguageRef} combatClass={hero.combatClass}
        geo={geo} accent={accentMaterial} secondary={secondaryMaterial} />
      <mesh ref={crestRef} geometry={geo.crest} material={accentMaterial}
        position={[0, HERO.height * 1.42, 0]} rotation={[0, 0, Math.PI]}
        scale={[resolvedVisual.silhouette === "obelisk" ? 1.25 : 0.82, 1, 0.82]}
        frustumCulled={false} userData={{ part: "hero-crest", visual: resolvedVisual.silhouette }} />
      <mesh ref={badgeRef} geometry={geo.badge} material={accentMaterial}
        position={[0, HERO.height * 0.72, HERO.radius * 0.96]} scale={0.72}
        frustumCulled={false} userData={{ part: "hero-badge", visual: resolvedVisual.badge }} />
      {/* 英雄本體保留個人主色；腰間粗環、腳底環與血條側標專責藍／紅陣營辨識。 */}
      <mesh ref={teamBandRef} geometry={geo.teamBand}
        material={team === "blue" ? mats.blue : mats.red}
        position={[0, HERO.height * 0.66, 0]} rotation={[Math.PI / 2, 0, 0]}
        scale={[1.12, 1.12, 1.12]} frustumCulled={false}
        userData={{ part: "hero-team-band", team }} />
      </group>
      {/* 頭頂血條（背板 + 前景） */}
      <group position={[0, HERO.barY, 0]}>
        <mesh geometry={geo.bar} material={mats.barBg}
          scale={[HERO.barW * 1.08, HERO.barH * 1.5, 1]} renderOrder={70} frustumCulled={false} />
        <mesh ref={barRef} geometry={geo.bar}
          material={team === "blue" ? mats.barBlue : mats.barRed}
          scale={[HERO.barW, HERO.barH, 1]} position={[0, 0, 0.01]} renderOrder={71}
          frustumCulled={false} userData={{ part: "hero-hpbar" }} />
        <mesh visible={diagnosticsEnabled()} geometry={geo.teamMarker} material={team === "blue" ? mats.markerBlue : mats.markerRed}
          position={[-HERO.barW * 0.66, 0, 0.03]} rotation={[0, 0, Math.PI / 4]}
          renderOrder={72} frustumCulled={false}
          userData={{ part: "hero-team-side-marker", team }} />
        <group visible={false} position={[0,-HERO.barH,0]}>
          <mesh geometry={geo.bar} material={mats.barBg} scale={[HERO.barW,HERO.barH*.48,1]} renderOrder={70}/>
          <mesh ref={resourceRef} geometry={geo.bar} scale={[1,HERO.barH*.32,1]} renderOrder={71}>
            <meshBasicMaterial color="#f2ca76" transparent toneMapped={false} depthTest={false} depthWrite={false}/>
          </mesh>
        </group>
        <mesh ref={shieldSegRef} geometry={geo.bar} material={mats.barShield}
          scale={[0.001, HERO.barH, 1]} position={[0, 0, 0.015]} renderOrder={71.4} visible={false}
          frustumCulled={false} userData={{ part: "hero-hpbar-shield" }} />
        <mesh ref={ticksSmallRef} geometry={geo.bar} material={extraMats.ticksSmall}
          scale={[HERO.barW, HERO.barH, 1]} position={[0, 0, 0.02]} renderOrder={71.6} visible={false}
          frustumCulled={false} userData={{ part: "hero-hpbar-ticks" }} />
        <mesh ref={ticksBigRef} geometry={geo.bar} material={extraMats.ticksBig}
          scale={[HERO.barW, HERO.barH * 1.25, 1]} position={[0, 0, 0.025]} renderOrder={71.7} visible={false}
          frustumCulled={false} userData={{ part: "hero-hpbar-ticks-1000" }} />
      </group>
      {/* 升級回饋：腳下金環外擴＋短暫光柱（1.15 秒，不遮戰場） */}
      <mesh ref={levelRingRef} geometry={geo.levelRing} material={extraMats.levelRing}
        position={[0, RING_LIFT + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}
        renderOrder={14} frustumCulled={false} userData={{ part: "hero-level-up-ring" }} />
      <mesh ref={levelBeamRef} geometry={geo.levelBeam} material={extraMats.levelBeam}
        position={[0, HERO.height * 1.1, 0]} visible={false}
        renderOrder={15} frustumCulled={false} userData={{ part: "hero-level-up-beam" }} />
      {showLabel && (
        <group position={[0, NAMEPLATE.y, 0]}>
          <mesh ref={labelRef} geometry={geo.bar} material={labelMaterial}
            scale={[
              compactLabel ? NAMEPLATE.compactWidth : NAMEPLATE.width,
              compactLabel ? NAMEPLATE.compactHeight : NAMEPLATE.height,
              1,
            ]}
            renderOrder={69} frustumCulled={false}
            userData={{ part: "hero-name-level", compact: compactLabel }} />
        </group>
      )}
      {/* Buff 文字、層數與剩餘時間只留在隊伍面板。英雄本體以紅／藍／龍／Baron
          的低透明環繞光效表示，避免多人重疊時把名稱與完整血條再次遮住。 */}
    </group>
  );
}

/**
 * 名稱／等級改成同一張 WebGL Plane 貼圖：
 * - 名牌與血條共享 Three.js 透明佇列，血條 renderOrder 70–72 永遠最後畫。
 * - Plane 使用世界尺寸，遠景會與英雄一起自然縮小，不再像 DOM Html 固定浮在 HUD 上。
 * - Combat Feedback Polish：版面改成 MOBA 慣例——左側隊伍色**等級徽章**（數字）＋**英雄短名**，
 *   不再放選手全名；隊伍識別靠徽章色＋血條色＋血條側標，沒有「藍方／紅方」文字。
 * - 貼圖長寬比與 Plane 一致（舊版 320×48 貼到 4.2:1 的面上，字被橫向壓扁）。
 */
const LABEL_TEX_H = 64;
/** 英雄短名：英雄資料庫的中文名（唯一的英雄名來源），最多 4 字；沒有英雄身分才退回 displayName。 */
export function shortHeroName(hero) {
  const zh = heroById(hero?.championId)?.zh ?? null;
  const raw = String(zh ?? hero?.displayName ?? "Hero");
  const isCjk = /[㐀-鿿]/.test(raw);
  const max = isCjk ? 4 : 8;
  return raw.length > max ? `${raw.slice(0, max - 1)}…` : raw;
}
function makeHeroLabelTexture(shortName, level, team, compact) {
  const canvas = document.createElement("canvas");
  canvas.height = LABEL_TEX_H;
  canvas.width = LABEL_TEX_H*4;
  const ctx = canvas.getContext("2d");
  const text = String(Math.max(1,Number(level)||1))+"  "+shortName;
  ctx.font = 'bold 43px "Microsoft JhengHei",system-ui,sans-serif';
  ctx.textAlign="center";ctx.textBaseline="middle";ctx.lineJoin="round";
  ctx.strokeStyle="rgba(5,10,18,.96)";ctx.lineWidth=8;
  ctx.strokeText(text,128,33,244);
  ctx.fillStyle=team==="blue"?"#e4f9ff":"#fff1e9";
  ctx.fillText(text,128,33,244);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 六職業固定輪廓／武器語彙。這是 presentation-only 低模配件，不改英雄數值；
 * 所有動作仍由同一份 cast / travel / impact event 驅動。
 */
const HeroClassLanguage = React.forwardRef(function HeroClassLanguage(
  { combatClass = "fighter", geo, accent, secondary }, ref,
) {
  const mesh = (geometry, material, position, scale, rotation = [0, 0, 0], part) => (
    <mesh geometry={geometry} material={material} position={position} scale={scale}
      rotation={rotation} frustumCulled={false}
      userData={{ part: `hero-class-${part}`, combatClass }} />
  );
  return (
    <group ref={ref} userData={{ part: "hero-class-language", combatClass }}>
      {combatClass === "tank" && (
        <>
          {mesh(geo.shield, secondary, [-1.25 * HERO.radius, HERO.height * 0.75, 0.25 * HERO.radius],
            [1.45, 1.25, 1.45], [0, 0, Math.PI / 2], "tank-shield")}
          {mesh(geo.chest, accent, [0, HERO.height * 0.88, 0], [1.06, 0.72, 1.08], [0, 0, 0], "tank-plate")}
        </>
      )}
      {combatClass === "fighter" && (
        <>
          {mesh(geo.gauntlet, accent, [-1.1 * HERO.radius, HERO.height * 0.72, 0.75 * HERO.radius],
            [0.9, 0.9, 1.25], [0, 0, 0], "fighter-left")}
          {mesh(geo.gauntlet, accent, [1.1 * HERO.radius, HERO.height * 0.72, 0.75 * HERO.radius],
            [0.9, 0.9, 1.25], [0, 0, 0], "fighter-right")}
        </>
      )}
      {combatClass === "assassin" && (
        <>
          {mesh(geo.blade, accent, [-0.8 * HERO.radius, HERO.height * 0.72, 0.55 * HERO.radius],
            [0.82, 0.85, 0.82], [0.35, 0, -0.48], "assassin-left")}
          {mesh(geo.blade, accent, [0.8 * HERO.radius, HERO.height * 0.72, 0.55 * HERO.radius],
            [0.82, 0.85, 0.82], [-0.35, 0, 0.48], "assassin-right")}
        </>
      )}
      {combatClass === "mage" && (
        <>
          {mesh(geo.staff, secondary, [-1.15 * HERO.radius, HERO.height * 0.75, 0],
            [1, 1.15, 1], [0, 0, 0.18], "mage-staff")}
          {mesh(geo.focus, accent, [0, HERO.height * 1.55, 0.35 * HERO.radius],
            [1.05, 1.25, 1.05], [0, 0, 0], "mage-focus")}
        </>
      )}
      {combatClass === "marksman" && (
        <>
          {mesh(geo.launcher, secondary, [0.9 * HERO.radius, HERO.height * 0.78, 0.92 * HERO.radius],
            [0.72, 0.72, 1.28], [Math.PI / 2, 0, 0], "marksman-launcher")}
          {mesh(geo.focus, accent, [0.9 * HERO.radius, HERO.height * 0.78, 1.75 * HERO.radius],
            [0.55, 0.55, 0.85], [0, 0, 0], "marksman-muzzle")}
        </>
      )}
      {combatClass === "support" && (
        <>
          {mesh(geo.halo, accent, [0, HERO.height * 1.12, -0.72 * HERO.radius],
            [1.28, 1.28, 1.28], [Math.PI / 2, 0, 0], "support-halo")}
          {mesh(geo.focus, accent, [-1.15 * HERO.radius, HERO.height * 1.02, 0.25 * HERO.radius],
            [0.62, 0.62, 0.62], [0, 0, 0], "support-focus-left")}
          {mesh(geo.focus, accent, [1.15 * HERO.radius, HERO.height * 1.02, 0.25 * HERO.radius],
            [0.62, 0.62, 0.62], [0, 0, 0], "support-focus-right")}
        </>
      )}
    </group>
  );
});

/**
 * 把選角頭像最醒目的頭部語彙轉成 ESMO 自有低模零件。
 * 這不是把 2D 圖貼到角色上；visual schema 只保存 recipe，之後可由正式 GLB
 * 使用同一個 stable hero id 逐隻替換，不會碰 snapshot / Replay。
 */
const HeroHeadFeature = React.forwardRef(function HeroHeadFeature(
  { type, geo, accent, secondary }, ref,
) {
  const mesh = (geometry, material, position, scale = [1, 1, 1], rotation = [0, 0, 0], part = type) => (
    <mesh geometry={geometry} material={material} position={position} scale={scale}
      rotation={rotation} frustumCulled={false}
      userData={{ part: "hero-portrait-head-feature", motif: part }} />
  );
  const hornPair = (material, scale = [1, 1, 1], spread = 0.58, lean = 0.38) => (
    <>
      {mesh(geo.horn, material, [-HERO.radius * spread, HERO.height * 1.57, 0],
        scale, [0, 0, lean], `${type}-left`)}
      {mesh(geo.horn, material, [HERO.radius * spread, HERO.height * 1.57, 0],
        scale, [0, 0, -lean], `${type}-right`)}
    </>
  );

  if (type === "hornedHelm") return (
    <group ref={ref} name="hero-head-horned-helm">
      {hornPair(accent, [0.72, 1.08, 0.72], 0.62, 0.52)}
      {mesh(geo.badge, accent, [0, HERO.height * 1.42, HERO.radius * 0.58], [0.36, 0.2, 0.22],
        [0, 0, Math.PI / 4], "amber-visor")}
    </group>
  );
  if (type === "flameHair") return (
    <group ref={ref} name="hero-head-flame-hair">
      {mesh(geo.crest, accent, [0, HERO.height * 1.62, -HERO.radius * 0.05], [0.82, 1.5, 0.82],
        [0, 0, Math.PI], "flame-center")}
      {mesh(geo.crest, accent, [-HERO.radius * 0.48, HERO.height * 1.52, 0], [0.5, 1.05, 0.5],
        [0, 0, Math.PI + 0.35], "flame-left")}
      {mesh(geo.crest, accent, [HERO.radius * 0.48, HERO.height * 1.52, 0], [0.5, 1.05, 0.5],
        [0, 0, Math.PI - 0.35], "flame-right")}
    </group>
  );
  if (type === "hood") return (
    <group ref={ref} name="hero-head-hood">
      {mesh(geo.hood, secondary, [0, HERO.height * 1.4, -HERO.radius * 0.12], [1.08, 1.18, 1.02],
        [0, 0, Math.PI], "hood")}
      {mesh(geo.badge, accent, [0, HERO.height * 1.34, HERO.radius * 0.64], [0.26, 0.16, 0.18],
        [0, 0, Math.PI / 4], "hood-visor")}
    </group>
  );
  if (type === "infernoHorns") return (
    <group ref={ref} name="hero-head-inferno-horns">
      {hornPair(accent, [0.88, 1.28, 0.88], 0.64, 0.64)}
      {mesh(geo.crest, accent, [0, HERO.height * 1.61, 0], [0.66, 1.15, 0.66],
        [0, 0, Math.PI], "inferno-core")}
    </group>
  );
  if (type === "iceCrown") return (
    <group ref={ref} name="hero-head-ice-crown">
      {mesh(geo.focus, accent, [0, HERO.height * 1.6, 0], [0.52, 1.2, 0.52], [0, 0, 0], "ice-center")}
      {mesh(geo.focus, accent, [-HERO.radius * 0.48, HERO.height * 1.5, 0], [0.38, 0.82, 0.38],
        [0, 0, 0.42], "ice-left")}
      {mesh(geo.focus, accent, [HERO.radius * 0.48, HERO.height * 1.5, 0], [0.38, 0.82, 0.38],
        [0, 0, -0.42], "ice-right")}
    </group>
  );
  if (type === "emberCrown") return (
    <group ref={ref} name="hero-head-ember-crown">
      {hornPair(secondary, [0.7, 1.18, 0.7], 0.58, 0.46)}
      {mesh(geo.crest, accent, [0, HERO.height * 1.63, 0], [0.72, 1.35, 0.72],
        [0, 0, Math.PI], "ember-plume")}
    </group>
  );
  if (type === "lightningHalo") return (
    <group ref={ref} name="hero-head-lightning-halo">
      {mesh(geo.halo, accent, [0, HERO.height * 1.43, -HERO.radius * 0.52], [1, 1.18, 1],
        [Math.PI / 2, 0, 0], "lightning-halo")}
      {hornPair(accent, [0.38, 0.88, 0.38], 0.5, 0.72)}
    </group>
  );
  if (type === "phoenixCrown") return (
    <group ref={ref} name="hero-head-phoenix-crown">
      {mesh(geo.crest, accent, [0, HERO.height * 1.65, 0], [0.74, 1.5, 0.74],
        [0, 0, Math.PI], "phoenix-center")}
      {mesh(geo.wing, accent, [-HERO.radius * 0.58, HERO.height * 1.48, 0], [0.38, 0.62, 0.24],
        [0, 0, 0.75], "phoenix-left")}
      {mesh(geo.wing, accent, [HERO.radius * 0.58, HERO.height * 1.48, 0], [0.38, 0.62, 0.24],
        [0, 0, -0.75], "phoenix-right")}
    </group>
  );
  if (type === "barkAntlers") return (
    <group ref={ref} name="hero-head-bark-antlers">
      {hornPair(secondary, [0.58, 1.3, 0.58], 0.72, 0.72)}
      {mesh(geo.crest, accent, [0, HERO.height * 1.6, 0], [0.72, 1.05, 0.72],
        [0, 0, Math.PI], "leaf-crown")}
    </group>
  );
  if (type === "stoneHorns") return (
    <group ref={ref} name="hero-head-stone-horns">
      {hornPair(accent, [1.02, 1.14, 1.02], 0.72, 0.72)}
      {mesh(geo.helmBox, secondary, [0, HERO.height * 1.38, 0], [0.84, 0.78, 0.86],
        [0, 0, 0], "stone-brow")}
    </group>
  );
  return <group ref={ref} name="hero-head-generated">
    {mesh(geo.badge, accent, [0, HERO.height * 1.56, 0], [0.62, 0.9, 0.62], [0, 0, 0], "generated")}
  </group>;
});

const HeroSignature = React.forwardRef(function HeroSignature(
  { silhouette, geo, accent, teamMaterial }, ref,
) {
  const mesh = (geometry, material, position, scale = [1, 1, 1], rotation = [0, 0, 0], part = "signature") => (
    <mesh geometry={geometry} material={material} position={position} scale={scale}
      rotation={rotation} frustumCulled={false} userData={{ part, silhouette }} />
  );
  if (silhouette === "bulwark") return (
    <group ref={ref} name="hero-signature-bulwark">
      {mesh(geo.helmBox, teamMaterial, [0, HERO.height * 1.28, 0], [1.12, 0.92, 1])}
      {mesh(geo.shield, accent, [-HERO.radius * 1.28, HERO.height * 0.72, HERO.radius * 0.38], [1.28, 1.28, 1.1], [Math.PI / 2, 0, 0])}
    </group>
  );
  if (silhouette === "bruiser" || silhouette === "striker") return (
    <group ref={ref} name={`hero-signature-${silhouette}`}>
      {mesh(geo.helmRound, teamMaterial, [0, HERO.height * 1.3, 0], silhouette === "striker" ? [0.78, 1.15, 0.78] : [1, 0.86, 1])}
      {mesh(geo.gauntlet, accent, [-HERO.radius * 1.15, HERO.height * 0.63, HERO.radius * 0.55], silhouette === "striker" ? [0.72, 1.25, 0.72] : [1.25, 1, 1])}
      {mesh(geo.gauntlet, accent, [HERO.radius * 1.15, HERO.height * 0.63, HERO.radius * 0.55], silhouette === "striker" ? [0.72, 1.25, 0.72] : [1.25, 1, 1])}
    </group>
  );
  if (silhouette === "rogue") return (
    <group ref={ref} name="hero-signature-rogue">
      {mesh(geo.helmRound, teamMaterial, [0, HERO.height * 1.28, 0], [0.7, 1.1, 0.7])}
      {mesh(geo.blade, accent, [-HERO.radius * 0.72, HERO.height * 0.95, -HERO.radius * 0.46], [1.35, 1.28, 1.2], [0.1, 0, -0.72])}
      {mesh(geo.blade, accent, [HERO.radius * 0.72, HERO.height * 0.95, -HERO.radius * 0.46], [1.35, 1.28, 1.2], [-0.1, 0, 0.72])}
    </group>
  );
  if (silhouette === "crystal" || silhouette === "flame") return (
    <group ref={ref} name={`hero-signature-${silhouette}`}>
      {mesh(silhouette === "crystal" ? geo.focus : geo.crest, accent, [0, HERO.height * 1.42, 0],
        silhouette === "crystal" ? [1.15, 1.35, 1.15] : [1.05, 1.55, 1.05], silhouette === "flame" ? [0, 0, Math.PI] : [0, 0, 0])}
      {mesh(geo.staff, teamMaterial, [HERO.radius * 1.25, HERO.height * 0.73, 0], [1.2, 1.18, 1.2], [0, 0, silhouette === "flame" ? -0.18 : 0.12])}
    </group>
  );
  if (silhouette === "ranger") return (
    <group ref={ref} name="hero-signature-ranger">
      {mesh(geo.helmBox, teamMaterial, [0, HERO.height * 1.28, 0], [0.92, 0.62, 1.2])}
      {mesh(geo.launcher, accent, [HERO.radius * 1.15, HERO.height * 0.72, HERO.radius * 0.72], [0.82, 0.82, 1.42], [Math.PI / 2, 0, -0.18])}
    </group>
  );
  if (silhouette === "wing") return (
    <group ref={ref} name="hero-signature-wing">
      {mesh(geo.helmRound, teamMaterial, [0, HERO.height * 1.28, 0], [0.76, 1, 0.76])}
      {mesh(geo.wing, accent, [-HERO.radius * 0.92, HERO.height * 0.92, -HERO.radius * 0.55], [0.72, 1.25, 0.42], [0.18, 0, 0.58])}
      {mesh(geo.wing, accent, [HERO.radius * 0.92, HERO.height * 0.92, -HERO.radius * 0.55], [0.72, 1.25, 0.42], [-0.18, 0, -0.58])}
    </group>
  );
  if (silhouette === "sentinel") return (
    <group ref={ref} name="hero-signature-sentinel">
      {mesh(geo.helmRound, teamMaterial, [0, HERO.height * 1.28, 0], [1.08, 0.82, 1.08])}
      {mesh(geo.shield, accent, [HERO.radius * 1.18, HERO.height * 0.72, HERO.radius * 0.5], [1.05, 1.3, 1], [Math.PI / 2, 0, 0])}
      {mesh(geo.crest, accent, [0, HERO.height * 1.57, 0], [0.62, 0.9, 0.62], [0, 0, Math.PI])}
    </group>
  );
  if (silhouette === "obelisk") return (
    <group ref={ref} name="hero-signature-obelisk">
      {mesh(geo.chest, teamMaterial, [0, HERO.height * 0.92, 0], [1.18, 1.22, 1.05])}
      {mesh(geo.helmBox, accent, [0, HERO.height * 1.38, 0], [0.92, 1.22, 0.92])}
      {mesh(geo.hammer, accent, [HERO.radius * 1.22, HERO.height * 0.9, HERO.radius * 0.45], [1.05, 1.05, 1.05], [0, 0, 0.18])}
    </group>
  );
  return <group ref={ref} name="hero-signature-generated">
    {mesh(geo.helmRound, accent, [0, HERO.height * 1.3, 0], [0.85, 1.05, 0.85])}
  </group>;
});

const HeroAccessory = React.forwardRef(function HeroAccessory(
  { type, geo, material, teamMaterial }, ref,
) {
  if (type === "shield") {
    return (
      <group ref={ref} name="hero-archetype-guardian">
        <mesh geometry={geo.shield} material={teamMaterial}
          position={[HERO.radius * 1.05, HERO.height * 0.68, HERO.radius * 0.64]}
          rotation={[Math.PI / 2, 0, 0]} frustumCulled={false} />
      </group>
    );
  }
  if (type === "focus") {
    return (
      <group ref={ref} name="hero-archetype-arcanist">
        <mesh geometry={geo.staff} material={material}
          position={[HERO.radius * 1.12, HERO.height * 0.64, 0]}
          rotation={[0, 0, -0.08]} frustumCulled={false} />
        <mesh geometry={geo.focus} material={teamMaterial}
          position={[HERO.radius * 1.2, HERO.height * 1.32, 0]}
          frustumCulled={false} />
      </group>
    );
  }
  if (type === "fist") {
    return (
      <group ref={ref} name="hero-archetype-fist">
        <mesh geometry={geo.gauntlet} material={material}
          position={[-HERO.radius * 1.1, HERO.height * 0.58, HERO.radius * 0.5]}
          scale={0.82} frustumCulled={false} />
        <mesh geometry={geo.gauntlet} material={material}
          position={[HERO.radius * 1.1, HERO.height * 0.58, HERO.radius * 0.5]}
          scale={0.82} frustumCulled={false} />
      </group>
    );
  }
  if (type === "flame") {
    return (
      <group ref={ref} name="hero-archetype-flame">
        <mesh geometry={geo.staff} material={teamMaterial}
          position={[HERO.radius * 1.12, HERO.height * 0.68, 0]}
          rotation={[0, 0, -0.12]} frustumCulled={false} />
        <mesh geometry={geo.crest} material={material}
          position={[HERO.radius * 1.15, HERO.height * 1.42, 0]}
          rotation={[0, 0, Math.PI]} frustumCulled={false} />
      </group>
    );
  }
  if (type === "launcher") {
    return (
      <group ref={ref} name="hero-archetype-marksman">
        <mesh geometry={geo.launcher} material={material}
          position={[0, HERO.height * 0.72, HERO.radius * 1.05]}
          rotation={[Math.PI / 2, 0, 0]} frustumCulled={false} />
      </group>
    );
  }
  return (
    <group ref={ref} name="hero-archetype-skirmisher">
      <mesh geometry={geo.blade} material={material}
        position={[-HERO.radius * 0.9, HERO.height * 0.58, HERO.radius * 0.36]}
        rotation={[0.28, 0, -0.38]} frustumCulled={false} />
      <mesh geometry={geo.blade} material={material}
        position={[HERO.radius * 0.9, HERO.height * 0.58, HERO.radius * 0.36]}
        rotation={[-0.28, 0, 0.38]} frustumCulled={false} />
    </group>
  );
});
