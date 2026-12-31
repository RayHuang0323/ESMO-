// ============================================================================
//  battle/moba/replay/replayPresentationSource.js — Replay → 呈現資料源（Sprint29B6）
//
//  身分：**唯讀 presentation adapter**。把 `MobaReplay.v1` 的 frame 換算成
//    `MobaView3D` 認得的 `{ prev, snapshot, subTRef }`，讓**重播與現場對戰共用
//    同一套 3D 戰場**（29B6 前重播只有一張自己的 SVG 小地圖，跟現場是兩套東西）。
//
//  ⚠ 鐵律（與 MobaReplayScreen 同）：
//    · 不 import LogicEngine、不 tick ⇒ **不是重新模擬**，只是把存好的 frame 攤開。
//    · 不 import 也不寫任何 Store（useGameStore / battleStore / profileStore）
//      ⇒ 重播**不可能**觸發終局結算、再次發獎、再次入史。
//    · 介面只暴露 `getState()`（MobaView3D 只呼叫這個）與 `seek()`；沒有 setState。
//
//  ── 為什麼是 prev / snapshot / subT ──────────────────────────────────────
//  現場的 MobaView3D 畫的是 `lerp(prev → snapshot, ease(subT))`。把 replay 的
//  「時間 t 落在 frame a、b 之間、插值係數 f」直接對應成 prev=a、snapshot=b、subT=f，
//  重播就會走**與現場逐行相同**的插值、受擊閃光、死亡淡出程式碼路徑
//  ⇒ 兩邊的視覺必然一致（29B6 D 項的 objective 死亡同步同時涵蓋重播）。
//
//  ── 誠實的資料缺口（不用假資料填補）────────────────────────────────────
//    · H.3 起新 frame 可選擇帶緊湊 `mn` 小兵欄位；舊 Replay 沒有 `mn`
//      ⇒ 仍回退成空兵線，不從目前引擎重建。
//    · H.3 起 `fx` 以取樣窗事件保存；舊 Replay 沒有就顯示空特效。
//    · Milestone E 起新 frame 會帶 `ps`（state / respawn / decision）與 `tb`
//      （團隊層 Dragon 層數與 Baron 剩餘秒）⇒ 重播的狀態徽章、復活倒數與
//      HUD 的 `龍×N`／`巴 Ns` 與現場一致。**舊 Replay 沒有這兩欄 ⇒ 維持原本的
//      null / 不輸出**，不從目前引擎回推、不編造。
//    · `contested`、feed / recallEvents 仍未擷取 ⇒ 一律給 null / 空陣列，
//      讓 view 顯示「無」而不是猜。播報（comms）在 finalize 時整份保存，
//      由 MobaReplayScreen 直接讀 `replay.comms`，不進 frame。
//    · 舊 replay（無 `mapMeta` / 無 `objectivesMeta`）由呼叫端判斷是否可用 3D，
//      不可用時退回 2D SVG（見 `canUse3DPresentation`）。
// ============================================================================
import { WORLD_BOUNDS, LANES, CAMPS } from "../../../gameData.js";
import { objectiveLayoutOf, objectivePitOf } from "../../../platform/contracts/objectiveLayout.js";
import { decodePsRow } from "../../../platform/contracts/mobaReplay.js";
import { applySkillLevelToRule, shownCooldown, SKILL_LEVEL_CAPS } from '../skills/heroSkillLevels.js';
import { powerCurveOf, curveMultipliers, curveKAt, phaseIndexOf, peakPhaseOf } from '../heroPowerCurve.js';
import { createCombatStateIndex, objectiveLogAt, teamBuffsFromCombatStates } from "./combatStateReplay.js";
import { buildReplayReviveIndex } from "../presentation/reviveEvents.js";
import { decodeMechanics } from "../presentation/mechanics/mechanicReplay.js";

const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

const EMPTY_LANES = Object.freeze({
  top: { bm: [], rm: [] }, mid: { bm: [], rm: [] }, bot: { bm: [], rm: [] },
});
const MINION_LANE_GROUPS = Object.freeze([
  ["top", "bm"], ["top", "rm"], ["mid", "bm"],
  ["mid", "rm"], ["bot", "bm"], ["bot", "rm"],
]);

function lanesFromFrame(f) {
  if (!Array.isArray(f?.mn) || f.mn.length !== 6) return EMPTY_LANES;
  const lanes = {
    top: { bm: [], rm: [] }, mid: { bm: [], rm: [] }, bot: { bm: [], rm: [] },
  };
  MINION_LANE_GROUPS.forEach(([lane, key], groupIndex) => {
    const prefix = key === "bm" ? "b" : "r";
    lanes[lane][key] = (f.mn[groupIndex] ?? []).map((row) => ({
      id: `${prefix}${row?.[0] ?? 0}`,
      t: Number.isFinite(row?.[1]) ? row[1] : 0,
      hp: clamp01(row?.[2]),
      kind: row?.[3] === 1 ? "caster" : "melee",
      slot: Number.isFinite(row?.[4]) ? row[4] : 0,
      wave: Number.isFinite(row?.[5]) ? row[5] : 0,
    }));
  });
  return lanes;
}

const FX_TYPES = Object.freeze(["line", "ult", "tower", "orb"]);
function effectsFromFrame(f, savedRules) {
  if (!Array.isArray(f?.fx)) return [];
  return f.fx.map((row, i) => {
    const ability = typeof row?.[8] === "string" && row[8] ? row[8] : null;
    const sourceId = typeof row?.[10] === "string" && row[10] ? row[10] : null;
    const slot = /^hero:[QWER]$/.test(ability ?? "") ? ability.slice(-1) : null;
    const skillId = slot && sourceId ? savedRules?.[sourceId]?.[slot]?.skillId : null;
    return {
      id: `rfx:${f.t ?? 0}:${i}`,
      type: FX_TYPES[row?.[0]] ?? "orb",
      pos: { x: row?.[1] ?? 0, y: row?.[2] ?? 0 },
      target: { x: row?.[3] ?? 0, y: row?.[4] ?? 0 },
      color: row?.[5] ?? 0xffffff,
      // 事件可能在 2 秒取樣窗前段發生。Replay 不能拿已過期的原始 at 立刻丟掉，
      // 因此從保存它的 frame 時刻播放完整 visual life；eventAt 仍保留原始證據。
      at: f.t ?? row?.[6] ?? 0,
      eventAt: row?.[6] ?? f.t ?? 0,
      life: row?.[7] ?? 0.35,
      exp: row?.[7] ?? 0.35,
      ability,
      feedback: typeof row?.[9] === "string" && row[9] ? row[9] : null,
      sourceId,
      targetId: typeof row?.[11] === "string" && row[11] ? row[11] : null,
      ...(typeof skillId === "string" && skillId ? { skillId } : {}),
    };
  });
}

/**
 * 這份 replay 能不能用 3D 戰場重播？
 *  條件：保存的世界邊界、路線與營地位置皆與目前場景一致。
 *  舊 replay 的座標與布局可能不同，而 3D 場景由目前 gameData 建立。
 *  ⇒ 硬畫會把所有東西擺錯位置。這種情況退回 2D SVG（它有 legacyBounds 相容）
 *  ⇒ **不白畫面、也不顯示錯誤的地圖**。
 */
export function canUse3DPresentation(replay) {
  const b = replay?.mapMeta?.bounds;
  if (!b || !replay?.frames?.length) return false;
  return b.width === WORLD_BOUNDS.width && b.height === WORLD_BOUNDS.height
    && b.minX === WORLD_BOUNDS.minX && b.minY === WORLD_BOUNDS.minY
    // Equal world extents do not imply equal routes. Read frozen metadata only.
    && Object.entries(LANES).every(([key, points]) => {
      const saved = replay.mapMeta.lanes?.[key];
      return Array.isArray(saved) && saved.length === points.length
        && points.every((p, i) => saved[i]?.x === p.x && saved[i]?.y === p.y);
    })
    && CAMPS.every(camp => {
      const saved = replay.objectivesMeta?.find(o => o.id === camp.id);
      return saved?.pos?.x === camp.x && saved?.pos?.y === camp.y;
    });
}

/** 目前時間 t → 前後 frame + 插值係數（frames.t 遞增；二分搜尋）。 */
export function frameAt(frames, t) {
  if (!frames.length) return { a: null, b: null, f: 0 };
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid - 1; }
  const a = frames[lo], b = frames[Math.min(lo + 1, frames.length - 1)];
  const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
  return { a, b, f };
}

export function createReplaySource(replay) {
  //  CombatState.v1：持續狀態區間表（有才用；舊 Replay 沒有 ⇒ 維持 bf 的減速一格）
  const csIndex = createCombatStateIndex(replay?.combatStates, (replay?.playersMeta ?? []).map((p) => p.id));
  const frames = replay?.frames ?? [];
  const playersMeta = replay?.playersMeta ?? [];
  const savedSkillRules = replay?.config?.heroSkillBaseRules;
  const towersMeta = replay?.towersMeta ?? {};
  const objectivesMeta = replay?.objectivesMeta ?? [];
  const subTRef = { current: 0 };
  //  TD-88（2026-12-06）：復活事件提示。整場只建一次索引，依事件真實時間（frame.fx 的 at 欄）而不是取樣幀時間；
  //  資料全部來自既有的 frame.fx ＋ config.heroSkillBaseRules（沒有新欄位；舊 Replay 沒有規則表 ⇒ 空索引）。
  const reviveIndex = buildReplayReviveIndex(replay, effectsFromFrame);

  // 舊 replay 沒有 objectivesMeta ⇒ 由 frame.dr / frame.br 合成最小的龍/巴龍條目
  //   （沿用目前 gameData 的坑位座標；此路徑只在 canUse3DPresentation 為 true，
  //     也就是世界尺度相符時才會被用到）。營地無來源 ⇒ 不編造。
  const fallbackObjMeta = objectivesMeta.length ? null : [
    { id: "dragon", type: "dragon", side: null, presentationKey: "dragon", pos: { ...objectivePitOf(replay, "dragon") } },
    { id: "baron", type: "baron", side: null, presentationKey: "baron", pos: { ...objectivePitOf(replay, "baron") } },
  ];
  const objMeta = objectivesMeta.length ? objectivesMeta : fallbackObjMeta;

  /** frame → 引擎 snapshot 形狀（只填真的有擷取到的欄位；其餘 null / 空）。 */
  const toSnapshot = (f) => {
    if (!f) return null;
    const obOf = (i, id) => {
      if (Array.isArray(f.ob)) return clamp01(f.ob[i]);          // S29B2+：hp 值（0=死）
      if (id === "dragon") return f.dr === 1 ? 1 : 0;            // 舊 replay：只有存活位元
      if (id === "baron") return f.br === 1 ? 1 : 0;
      return 0;
    };
    const objectives = (objMeta ?? []).map((om, i) => {
      const hp = obOf(i, om.id);
      const memberMeta = Array.isArray(om.members) ? om.members : [];
      const memberRows = f.om?.[i] ?? [];
      return {
        id: om.id, type: om.type, side: om.side ?? null,
        presentationKey: om.presentationKey ?? om.id, pos: { ...om.pos },
        alive: hp > 0, hp, maxHp: 1,
        spawnedOnce: f.os?.[i] === 1,
        respawn: Number.isFinite(f.or?.[i]) ? f.or[i] : null,
        killerTeam: null, participants: [],
        ...(memberMeta.length ? { members: memberMeta.map((mm, mi) => {
          const row = memberRows[mi] ?? [];
          const memberHp = clamp01(row[0] ?? 0);
          return {
            id: mm.id, pos: { ...mm.pos }, homePos: { ...(mm.homePos ?? mm.pos) },
            alive: memberHp > 0, hp: memberHp, maxHp: 1,
            spawnedOnce: row[2] === 1,
            respawn: Number.isFinite(row[1]) ? row[1] : null,
            targetId: null, hitAt: null, attackAt: null, killerTeam: null,
          };
        }) } : {}),
      };
    });
    const byId = (id) => objectives.find((o) => o.id === id);
    const legacyMirror = (id, bit) => {
      const o = byId(id);
      const alive = o ? o.alive : bit === 1;
      return { alive, hp: o ? o.hp * 100 : (alive ? 100 : 0), respawn: 0, contested: false };
    };
    const curveOf = (heroId, mlv) => {
      const entry = replay?.config?.heroPowerCurveOn ? powerCurveOf(heroId) : null;
      if (!entry) return null;
      return { peak: peakPhaseOf(entry.curve), phase: phaseIndexOf(mlv),
        k: Math.round(curveKAt(curveMultipliers(entry.curve).power, mlv) * 1000) / 1000 };
    };
    const passiveOf = (frame, i, id) => {
      const meta = replay?.config?.heroPassiveMeta?.[id];
      const row = frame.pp?.[i];
      if (!meta || !Array.isArray(row) || row.length < 4) return null;
      return { trigger: meta.trigger, icd: meta.icd, tier: meta.tier, procs: row[0], stacks: row[1], armed: row[2],
        cd: row[3], ready: !(row[3] > 0), boosted: row[4] ?? 0, lastProcAt: null };
    };
    return {
      ts: f.t ?? 0,
      //  v16 Objective Layout：replay 的權威欄位 ⇒ 重播的小地圖／導播／戰報／坑位標記讀 snapshot 就正確（舊 replay ⇒ STANDARD）
      objectiveLayout: objectiveLayoutOf(replay),
      players: playersMeta.map((pm, i) => {
        const row = f.p?.[i];
        const buffRow = f.bf?.[i] ?? [];
        // Milestone E：狀態／復活倒數／決策（新 frame 的 `ps`；舊 Replay 無此欄 ⇒ null）
        const ps = f.ps?.[i] ? decodePsRow(f.ps[i]) : null;
        const timed = (id, value) => Number.isFinite(value) && value > 0 ? { id, remaining: value } : null;
        const dragon = Number.isFinite(buffRow[4]) && buffRow[4] > 0
          ? { id: "dragon", stacks: buffRow[4], remaining: null } : null;
        const levelRows = f.sl?.[i];
        const savedRules = replay?.config?.heroSkillBaseRules?.[pm.id];
        const savedSkills = levelRows && savedRules ? Object.fromEntries(['Q', 'W', 'E', 'R']
          .map((slot, slotIndex) => {
            const row = levelRows[slotIndex];
            const base = savedRules[slot];
            if (!base || !Array.isArray(row) || row.length !== 4) return null;
            const rank = row[0];
            //  HeroSkillLevel.v2（moba-sim.v19）：rank 0 ＝ 未解鎖 ⇒ 顯示基礎規則並標 locked（v18 以前的 replay rank 恆 ≥ 1）。
            const rule = rank >= 1 ? applySkillLevelToRule(base, rank) : base;
            return [slot, { ready: row[2] === 1 && rank >= 1, ...(rank < 1 ? { locked: true } : {}), cd: row[1], cdMax: shownCooldown(rule, replay?.config?.skillLag?.[pm.id]), rule,
              level: { current: rank, cap: SKILL_LEVEL_CAPS[slot],
                next: rank < SKILL_LEVEL_CAPS[slot] ? rank + 1 : null,
                nextAt: row[3] || null,
                nextRule: rank < SKILL_LEVEL_CAPS[slot] ? applySkillLevelToRule(base, rank + 1) : null } }];
          }).filter(Boolean)) : null;
        return {
          id: pm.id, side: pm.side, role: pm.role,
          pos: { x: row?.[0] ?? 0, y: row?.[1] ?? 0 },
          hp: clamp01(row?.[2] ?? 0),
          dead: row?.[3] === 1,
          k: row?.[4] ?? 0, d: row?.[5] ?? 0, a: row?.[6] ?? 0,
          gold: row?.[7] ?? 0,
          // 新 frame.p[8] 是本場等級；同時填 mlv/lv 讓正式 adapter、舊 consumer
          // 都讀同一份已保存 player state，不在 Replay 另算。
          mlv: row?.[8] ?? 1, lv: row?.[8] ?? 1,
          ...(savedSkills ? { heroSkills: savedSkills } : {}),
          //  Hero Passive Runtime v2：已保存 ⇒ 與現場同一組值；舊 replay 沒有 pp ⇒ 不出現（UI 顯示未保存）。
          ...(passiveOf(f, i, pm.id) ? { heroPassive: passiveOf(f, i, pm.id) } : {}),
          ...(curveOf(pm.heroId, row?.[8] ?? 1) ? { powerCurve: curveOf(pm.heroId, row?.[8] ?? 1) } : {}),
          // Milestone E：已擷取 ⇒ 與現場同一組值；舊 Replay 缺 `ps` ⇒ 仍是 null
          //   （view 顯示「陣亡」而不是假的 0s 倒數、不顯示徽章），行為不變。
          respawn: ps ? ps.respawn : null,
          state: ps?.state ?? null,
          // targetId / score / reasons 不進 Replay（除錯欄位，見 mobaReplay.js 檔頭）
          ...(ps?.action ? { decision: { action: ps.action, targetId: null, score: null, reasons: [] } } : {}),
          sp: null,
          buffs: [
            timed("red", buffRow[0]), timed("blue", buffRow[1]),
            timed("baron", buffRow[2]), dragon,
          ].filter(Boolean),
          statusEffects: [timed("slow", buffRow[3])].filter(Boolean),
        };
      }),
      towers: Object.fromEntries(Object.entries(towersMeta).map(([id, tw]) => [id, {
        side: tw.side, lane: tw.lane, tier: tw.tier ?? 0,
        pos: { ...tw.pos }, hp: clamp01(f.tw?.[id] ?? 0),
      }])),
      lanes: lanesFromFrame(f),   // H.3 新 frame 真值；舊 replay = EMPTY_LANES
      dragon: legacyMirror("dragon", f.dr),
      baron: legacyMirror("baron", f.br),
      objectives,
      // Milestone E：團隊層目標增益（HUD 的 龍×N / 巴 Ns）。舊 Replay 無 `tb`
      //   ⇒ 不輸出此欄（consumer 已能容忍 undefined），不編造 0 層。
      ...(Array.isArray(f.tb) ? {
        teamBuffs: Object.fromEntries(["blue", "red"].map((side, si) => {
          const r = f.tb[si] ?? [];
          return [side, {
            dragonStacks: Math.max(0, Math.round(r[0] ?? 0)),
            dragonPowerK: Number.isFinite(r[1]) ? r[1] : 1,
            dragonGuardK: Number.isFinite(r[2]) ? r[2] : 1,
            baronRemaining: Math.max(0, r[3] ?? 0),
          }];
        })),
      } : {}),
      feed: [], fx: effectsFromFrame(f, savedSkillRules), recallEvents: [],
      bK: f.s?.[0] ?? 0, rK: f.s?.[1] ?? 0,
      bGold: f.g?.[0] ?? 0, rGold: f.g?.[1] ?? 0,
      winProb: Number.isFinite(f.wp) ? f.wp : 0.5,
      over: false, winner: null,
    };
  };

  /** 播放時刻 t 的持續狀態（與現場 snapshot 同形狀）：覆蓋 statusEffects、加上 combatStates.active。 */
  const hasTeamStates = (replay?.combatStates?.kinds ?? []).some((k) => String(k).startsWith("team-"));
  const withCombatStates = (snap, t) => {
    if (!snap || !csIndex) return snap;
    const { byPlayer, active } = csIndex.at(t);
    //  不看 frame 的 dead 位元（那是最近一格、最多差 2.5 秒）：引擎在死亡當下就結束狀態（reason=death），區間表本身就是權威。
    //  v16：團隊物件狀態（龍層／龍魂／巴龍剩餘）與物件事件也從權威紀錄還原，不用 2.5 秒一格的 tb 近似。
    const teamBuffs = teamBuffsFromCombatStates(active, t, snap.teamBuffs, hasTeamStates);
    const objectiveLog = objectiveLogAt(replay?.objectiveEvents, t);
    return { ...snap, players: snap.players.map((p, i) => ({ ...p, statusEffects: byPlayer[i] })),
      combatStates: { version: "CombatState.v1", replay: true, active },
      //  這場 Replay 有團隊狀態紀錄 ⇒ 一律用區間表（包含「此刻 0 層」），不退回 2.5 秒一格、可能是下一格的 tb。
      ...(teamBuffs && hasTeamStates ? { teamBuffs } : {}),
      ...(objectiveLog ? { objectiveLog } : {}) };
  };
  //  TD-88：播放時刻 t 仍在顯示窗內的復活事件（本場沒有任何復活 ⇒ 不加這個欄位，snapshot 形狀與以前相同）。
  const withRevive = (snap, t) => (snap && reviveIndex.events.length ? { ...snap, reviveMarks: reviveIndex.at(t) } : snap);
  //  TD-128：英雄機制的專屬特效。只有帶機制層的對局才有這份紀錄；沒有（或損壞）⇒ 原樣回傳，snapshot 形狀與以前相同。
  //  frame 每 2.5 秒一格：後一格已陣亡、但此刻還活著的英雄，仍以前一格的血量顯示為存活，最後一次出手的特效才看得到。
  const mechanics = decodeMechanics(replay);
  const withMechanics = (pair, t) => {
    if (!mechanics || !pair.snapshot) return pair;
    const players = pair.snapshot.players.map((p, i) => (p.dead && !pair.prev.players[i].dead && mechanics.aliveAt(p.id, t)
      ? { ...p, dead: false, hp: pair.prev.players[i].hp, respawn: null, state: pair.prev.players[i].state } : p));
    return { prev: { ...pair.prev, mechanics }, snapshot: { ...pair.snapshot, players, mechanics } };
  };
  const first = withRevive(withCombatStates(toSnapshot(frames[0]), frames[0]?.t ?? 0), frames[0]?.t ?? 0);
  let state = { ...withMechanics({ prev: first, snapshot: first }, frames[0]?.t ?? 0), subTRef };

  return {
    /** MobaView3D / BattleCameraController 唯一會呼叫的介面（**只讀**）。 */
    getState: () => state,
    getCameraEvents: () => replay?.events ?? [],
    /** 播放器把時間軸推到 t：換算前後 frame 與插值係數（不模擬、不寫 Store）。 */
    seek(t) {
      const { a, b, f } = frameAt(frames, t);
      if (!a) return;
      state = { ...withMechanics({ prev: withRevive(withCombatStates(toSnapshot(a), t), t), snapshot: withRevive(withCombatStates(toSnapshot(b) ?? toSnapshot(a), t), t) }, t), subTRef };
      subTRef.current = f;
    },
    hasFrames: frames.length > 0,
  };
}
