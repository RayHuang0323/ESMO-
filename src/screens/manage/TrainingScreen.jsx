// ============================================================================
//  screens/manage/TrainingScreen.jsx — 訓練中心（Sprint21）
//  Legacy 來源：EsportsGame.jsx TrainingModule(line4334) Component 化。
//  Presentation 逐項保留：週次徽章 / 推進訓練日大鈕（有人訓練才亮紫漸層）/
//    訓練進行中列（進度條＋剩餘天數＋取消）/ 選手橫向膠囊（體力條＋狀態色）/
//    選定選手詳情（雙戰力徽章＋16 項能力雙欄）/ 課程 2×N 格（體力不足變灰）/
//    訓練日誌（最新在上，上限 12 筆）。
//  Adapter（不造假）：選手＝profileStore.players；課程＝playerModel.TRAINING_COURSES；
//    指派 / 推進 / 取消一律呼叫 Store（成長結算＝playerModel.applyCourse 純函數）。
//  ⚠ 訓練提升的是「經營端能力值」；Battle Balance / LogicEngine 不受影響。
// ============================================================================
import './clubLab.css';
import {Dumbbell, BatteryCharging, CalendarDays, Crosshair, MousePointer2, Footprints, Route, Film, Brain, UsersRound, BookOpen, ShieldCheck} from 'lucide-react';
const courseArt={aim:Crosshair, mechanics:MousePointer2, positioning:Footprints, tactics:Route,
  vod:Film, mental:Brain, teamwork:UsersRound, meta:BookOpen, mentality:ShieldCheck, rest:BatteryCharging};
import React, { useState } from "react";
import { useProfileStore } from "../../platform/profileStore.js";
import {
  STAT_DEF, TRAINING_COURSES, courseById, calculateCourse, calcPower, bestPositions, personalityById, statZh,
} from "../../data/playerModel.js";
import { StatGainList } from "../../ui/GrowthUI.jsx";
import Jersey from './PlayerJersey.jsx';
import { withDerivedStats } from "../../platform/talents/playerDerivedStats.js";
import { GC } from "../../ui/theme.js";
import ManageFrame from "./ManageFrame.jsx";
//  V1：推進世界時間一律走具名入口＋白名單理由（見 platform/time/worldClock.js）。
import { ADVANCE_REASONS } from "../../platform/time/worldClock.js";
//  ⚠ DEV 專用，正式模式不會渲染任何東西。移除時連同下方那一行 JSX 一起刪。
import DevQuickRecovery from "../../debug/DevQuickRecovery/index.jsx";
import CsTrainingReview from '../fps/CsTrainingReview.jsx';
import {csCoachingTrainingBlock} from '../fps/csCoachingNavigation.js';

const condColorOf = (c) => (c === "精神飽滿" ? GC.green : c === "正常" ? "#d4d4d8" : c === "疲勞" ? GC.gold : GC.red);
const gainText = (result) => {
  const parts = Object.entries(result?.gains ?? {})
    .map(([key, value]) => `${statZh(key)} +${Number(value).toFixed(1)}`);
  return parts.length ? parts.join("、") : "本次無能力成長";
};

export default function TrainingScreen({ onBack, recommendation = null }) {
  const players = useProfileStore((s) => s.players) ?? [];
  const meta = useProfileStore((s) => s.meta);
  const assignTraining = useProfileStore((s) => s.assignTraining);
  const cancelTraining = useProfileStore((s) => s.cancelTraining);
  const advanceWorldDays = useProfileStore((s) => s.advanceWorldDays);
  const activeSession = useProfileStore(s=>s.matchmaking?.session);
  const [selId, setSelId] = useState(recommendation?.playerId ?? null);
  const [coachingCourse, setCoachingCourse] = useState(recommendation?.courseId ?? null);
  const [log, setLog] = useState([]);

  //  日誌一筆 = { t: 文字, entry: 成長紀錄或 null }。有 entry 就一併畫出能力增幅膠囊。
  const push = (t, entry = null) => setLog((l) => [{ t, entry }, ...l].slice(0, 12));
  const training = players.filter((p) => p.training);
  const idle = players.filter((p) => !p.training);
  const sel = idle.find((p) => p.id === selId) || (!selId&&!recommendation?idle[0]:null);
  const reduction=useProfileStore(s=>s.clubCapabilities().total.trainingDaysReduction);

  const assign = (p, courseId) => {
    const c = courseById(courseId);
    if (!c) return;
    if (c.id !== "rest" && (p.energy ?? 100) < c.energyCost) { push(`${p.name} 體力不足(需${c.energyCost})`); return; }
    if (assignTraining(p.id, courseId)) {
      const scheduled=useProfileStore.getState().players.find(x=>x.id===p.id)?.training;
      push(`${p.name} 開始「${c.name}」${scheduled?'，需 '+scheduled.totalDays+' 天':''}`);
      if(!recommendation)setSelId(null);
    }else push("選手狀態已變動，請重新選擇課程。");
  };

  const advance = () => {
    //  ── Season vNext V1：這裡**不再**因為「沒有人在訓練」就拒絕推進 ──────
    //  舊版第一行是 `if (training.length === 0) { push("無選手在訓練中"); return; }`，
    //  而這顆按鈕是正式 UI **唯一**推得動 `meta.days` 的地方
    //  ⇒ 玩家不指派訓練，世界就完全停住（TD-34，實測比記載的更嚴重）。
    //  推進世界時間是俱樂部層級的事，不是訓練功能的副作用。
    //  ⚠ 改走具名入口 `advanceWorldDays`（理由 `training`）——同一個時鐘、
    //    同一套週結算與賽季日曆，只是「誰推的」現在留得下來。
    //
    //  Milestone P1：日誌讀**實際結算結果**。
    //  ⚠ 舊版是照課程定義猜「→ 專注、抗壓 提升」——那是猜的：課程說要練兩項，
    //    但選手若已頂到潛力上限，實際可能一項都沒漲，畫面卻還是照喊「提升」。
    const res = advanceWorldDays(1, { reason: ADVANCE_REASONS.training });
    if (!res.ok) { push(res.reason ?? "今天推不動（可能有比賽尚未收尾）"); return; }
    const trained = res.receipts?.trained ?? [];
    if (trained.length === 0) {
      push(training.length > 0 ? `訓練日推進 · ${training.length} 人訓練中` : "推進一天 · 目前沒有人在訓練");
      return;
    }
    for (const t of trained) {
      const c = courseById(t.entry.courseId);
      if (c?.id === "rest") { push(`✓ ${t.name} 完成「${c.name}」，體力恢復`, null); continue; }
      push(
        t.entry.total > 0
          ? `✓ ${t.name} 完成「${t.entry.label}」`
          : `✓ ${t.name} 完成「${t.entry.label}」→ 已達潛力上限，本次無能力成長`,
        t.entry.total > 0 ? t.entry : null,
      );
    }
  };

  return (
    <ManageFrame wide
      title="訓練中心" subtitle="TRAINING" onBack={onBack}
      right={<span style={{ background: "rgba(167,139,250,0.15)", color: GC.purp, fontSize: 11, fontWeight: 800, borderRadius: 8, padding: "4px 10px", whiteSpace: "nowrap" }}>第 {meta.week ?? 1} 週</span>}
    >
      <div className="training-base">
      <DevQuickRecovery />
      <div className="camp-banner">
        <div><small>PLAYER DEVELOPMENT　／　生涯第 {meta.days} 天</small>
        <h2>訓練基地</h2><span>{idle.length} 人待命　·　{training.length} 人訓練中</span></div>
        <div><CalendarDays aria-hidden size={24}/><b>{training.length?'最快 '+Math.min(...training.map(p=>p.training.daysLeft))+' 天後完成':'尚無排程'}</b>
          {reduction>0&&<small>俱樂部訓練減免 {reduction} 天 · 最少 1 天</small>}</div>
      </div>
      <div role="status" className="camp-receipt">{log[0]&&<div key={log[0].t} className="camp-feedback">
        <strong>{log[0].t}</strong>
        {log[0].entry&&<StatGainList gains={log[0].entry.gains} entry={log[0].entry}/>}
      </div>}</div>
      {recommendation&&<CsTrainingReview player={players.find(p=>p.id===selId)} courseId={coachingCourse} blockedReason={csCoachingTrainingBlock(activeSession)} onConfirm={()=>{const state=useProfileStore.getState(),p=state.players.find(p=>p.id===selId);if(p&&!p.training&&!csCoachingTrainingBlock(state.matchmaking?.session))assign(p,coachingCourse);}}/>}
      <div style={{ color: GC.gray, fontSize: 10, marginBottom: 12 }}>指派訓練後需推進天數才完成，訓練期間選手無法操作</div>

      <button data-testid="training-advance-day" onClick={advance}
        style={{ width: "100%", background: training.length > 0 ? `linear-gradient(135deg,${GC.purp},#7c3aed)` : GC.card, border: training.length > 0 ? "none" : "1px solid rgba(255,255,255,0.08)", borderRadius: 12, padding: 13, cursor: "pointer", color: training.length > 0 ? "#fff" : GC.gray, fontSize: 14, fontWeight: 800, marginBottom: 14 }}>
        {training.length > 0 ? `推進訓練日（${training.length} 人訓練中）` : "推進一天"}
      </button>

      {/* 訓練進行中 */}
      {training.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ color: GC.gray, fontSize: 10, fontWeight: 700, marginBottom: 6 }}>訓練進行中</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {training.map((p) => {
              const c = courseById(p.training.courseId);
              const prog = (p.training.totalDays - p.training.daysLeft) / p.training.totalDays * 100;
              return (
                <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, background: GC.card, borderRadius: 11, padding: "10px 12px", border: `1px solid ${GC.purp}44` }}>
                  <Jersey player={p} size={36} ring={GC.purp} />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      <span style={{ color: "white", fontSize: 12, fontWeight: 700 }}>{p.name}</span>
                      <span style={{ color: GC.purp, fontSize: 9 }}>{c?.name}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                      <div style={{ flex: 1, height: 5, background: "rgba(255,255,255,0.08)", borderRadius: 99, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${prog}%`, background: GC.purp }} />
                      </div>
                      <span style={{ color: GC.gray, fontSize: 8 }}>剩 {p.training.daysLeft} 天</span>
                    </div>
                  </div>
                  <button onClick={() => { cancelTraining(p.id); push(`${p.name} 取消訓練`); }}
                    style={{ background: "rgba(239,68,68,0.15)", border: "none", borderRadius: 6, padding: "4px 8px", cursor: "pointer", color: GC.red, fontSize: 9, fontWeight: 700 }}>取消</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 指派訓練：選手橫向膠囊 */}
      <div style={{ color: GC.gray, fontSize: 10, fontWeight: 700, marginBottom: 6 }}>指派訓練</div>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4, marginBottom: 12 }}>
        {idle.map((p) => {
          const isActive = sel?.id === p.id;
          const cond = p.condition || "正常";
          const cc = condColorOf(cond);
          const e = p.energy ?? 100;
          return (
            <button className="camp-player" aria-pressed={isActive} key={p.id} onClick={() => setSelId(p.id)}
              style={{ flexShrink: 0, width: 72, background: isActive ? GC.card2 : GC.card, border: `1.5px solid ${isActive ? GC.purp : "rgba(255,255,255,0.06)"}`, borderRadius: 11, padding: "8px 4px", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
              <small className="camp-role">{p.role}</small>
              <Jersey player={p} size={52} ring={cc}/>
              <span style={{ color: "white", fontSize: 9, fontWeight: 700 }}>{p.name}</span>
              <span style={{ color: cc, fontSize: 7.5 }}>{cond}</span>
              <div style={{ width: "100%", height: 3, background: "rgba(255,255,255,0.08)", borderRadius: 99, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${e}%`, background: e > 60 ? GC.green : e > 30 ? GC.gold : GC.red }} />
              </div>
              <span style={{ color: GC.gray, fontSize: 7 }}>體力 {e}</span>
            </button>
          );
        })}
      </div>

      {sel && (() => {
        const pers = personalityById(sel.personality);
        const dsel = withDerivedStats(sel); const bp = bestPositions(dsel);
        return (
          <div className="camp-grid" key={sel.id}>
            <div className="camp-sheet" style={{ background: GC.card, borderRadius: 12, padding: "12px 14px", marginBottom: 12, border: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ marginBottom: 8 }}>
                <span style={{ color: "white", fontSize: 14, fontWeight: 800 }}>{sel.name}</span>
                <span style={{ color: GC.gray, fontSize: 10, marginLeft: 6 }}>{sel.role}</span>
                {pers && <span style={{ marginLeft: 6, fontSize: 10 }}>{pers.zh}</span>}
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                <span style={{ background: "rgba(167,139,250,0.15)", color: GC.purp, fontSize: 9, fontWeight: 700, borderRadius: 6, padding: "2px 6px" }}>MOBA {calcPower(dsel, "moba")} · 適{bp.moba.pos.replace("MOBA", "")}</span>
                <span style={{ background: "rgba(251,146,60,0.15)", color: "#fb923c", fontSize: 9, fontWeight: 700, borderRadius: 6, padding: "2px 6px" }}>CS {calcPower(dsel, "fps")} · 適{bp.fps.pos.replace("FPS", "")}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 12px" }}>
                {STAT_DEF.map((s) => {
                  const v = sel.stats?.[s.key] ?? 50;
                  const b = pers?.boost?.includes(s.key), n = pers?.nerf?.includes(s.key);
                  return (
                    <div key={s.key} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span style={{ color: b ? GC.gold : n ? GC.red : "#a1a1aa", fontSize: 8, width: 42, flexShrink: 0 }}>{s.zh}{b ? "↑" : n ? "↓" : ""}</span>
                      <div style={{ flex: 1, height: 3, background: "rgba(255,255,255,0.06)", borderRadius: 99, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${v}%`, background: v >= 80 ? GC.gold : v >= 65 ? GC.green : "#60a5fa" }} />
                      </div>
                      <span style={{ color: "white", fontSize: 8, fontFamily: "monospace", width: 18, textAlign: "right" }}>{v}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <section><h3>選擇課程指派</h3><p>{recommendation?'選課後請回到教練建議確認。':'選擇課程即指派給 '+sel.name+'。'}</p>
            <div className="camp-courses">
              {TRAINING_COURSES.map((c) => {
                const isRest = c.id === "rest";
                const canDo = isRest || (sel.energy ?? 100) >= c.energyCost;
                // 預估與完成時 applyCourse 使用同一個純 calculator，不在 UI 重算。
                const preview = calculateCourse(sel, c.id);
                const CourseIcon=courseArt[c.id]??Dumbbell;
                return (
                  <button disabled={!canDo} key={c.id} data-course-id={c.id} onClick={() => { if (canDo) { if(recommendation)setCoachingCourse(c.id);else assign(sel, c.id); } }}
                    style={{ background: canDo ? GC.card : "rgba(255,255,255,0.02)", border: `1px solid ${canDo ? (isRest ? GC.green : GC.purp) + "33" : "rgba(255,255,255,0.04)"}`, borderRadius: 10, padding: 10, cursor: canDo ? "pointer" : "not-allowed", opacity: canDo ? 1 : 0.5, textAlign: "left" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 4 }}>
                      <CourseIcon size={21} aria-hidden="true"/>
                      <span style={{ color: "white", fontSize: 11, fontWeight: 700 }}>{c.name}</span>
                    </div>
                    {!isRest && <>
                      <div style={{ color: GC.green, fontSize: 8, marginBottom: 2 }}>預估成長：{gainText(preview)}</div>
                      <div style={{ color: GC.gray, fontSize: 7.5, marginBottom: 2 }}>
                        效率 {Math.round((preview.efficiency ?? 0) * 100)}% · {(preview.reasons ?? []).join("／")}
                      </div>
                    </>}
                    <div style={{ color: isRest ? GC.green : GC.gray, fontSize: 8 }}>{isRest ? `休息 ${c.hours}天 · 體力+30` : `基礎 ${c.hours} 天 · 耗體力 ${c.energyCost}${canDo?'':' · 體力不足'}`}</div>
                  </button>
                );
              })}
            </div></section>
          </div>
        );
      })()}

      {!sel && training.length === 0 && <div style={{ textAlign: "center", color: GC.gray, fontSize: 12, padding: "20px 0" }}>← 選擇選手指派訓練</div>}

      {log.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ color: GC.gray, fontSize: 10, fontWeight: 700, marginBottom: 4 }}>訓練日誌</div>
          {log.map((l, i) => (
            <div key={i} style={{ padding: "5px 0", borderBottom: "1px solid rgba(255,255,255,0.04)", minWidth: 0 }}>
              <div style={{ color: i === 0 ? "white" : GC.gray, fontSize: 10 }}>{l.t}</div>
              {/* 實際套用的能力差值（含成長前 → 成長後）；沒有就不畫，不編造 */}
              {l.entry && <div style={{ marginTop: 4 }}><StatGainList gains={l.entry.gains} entry={l.entry} /></div>}
            </div>
          ))}
        </div>
      )}
      </div>
    </ManageFrame>
  );
}
