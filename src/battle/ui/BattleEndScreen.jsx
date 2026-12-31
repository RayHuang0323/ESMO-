import '../../screens/moba/premiumRift.css';
// ============================================================================
//  battle/ui/BattleEndScreen.jsx — 終局畫面 v2（Sprint07【G】【H】）
//  Victory/Defeat Banner 掃光動畫、MVP 動畫卡、六榜（擊殺/傷害/治療/參團/推塔/金）、
//  金錢差曲線圖 + 推塔進度圖（battleStore.series 真快照取樣）、龍巴龍統計、
//  Timeline 摘要、onContinue 進 Result。全部真資料推導。
//  Sprint20【C/D/E】：
//    · 唯一結算來源仍是 battleStore.result（BattleResult v2）——本檔不重新統計、
//      無 genMatch / 無假 KDA / 無假 MVP / 無假經濟（主幹從無此類假資料）。
//    · 英雄身分改讀 BattleResult.players[].heroId（= Ban/Pick 實際選角），
//      名稱與圖片由 heroDatabase 推導 → Draft / Loading / Battle / Result 一致。
//    · BattleResult 缺的欄位（mana / CS / 裝備）維持不顯示，不造假。
// ============================================================================

import React, { useState } from "react";
import { useBattleStore } from "../battleStore.js";
import { useGameStore } from "../../useGameStore.js";
import { fmtT, ROLE_NAME } from "../../gameData.js";
import BattleScoreboard from "./BattleScoreboard.jsx";
import HeroDetailPanel from "./HeroDetailPanel.jsx";
import { useHeroProgressStore } from "../../hero/heroProgressStore.js";
import { heroById } from "../../data/heroDatabase.js";
import HeroPortrait from "../../ui/HeroPortrait.jsx";
import { ReportScore, ReportTabs } from "../../ui/MatchReport.jsx";
import "./mobaReport.css";
import { GC } from "../../ui/theme.js";
import { mobaTacticById } from "../../platform/contracts/MobaTacticConfig.js";
import { teamReviewOf, opponentTacticLabel, COUNTER_LABELS, COUNTER_DEFINITIONS } from "../moba/tactics/teamReviewReport.js";
import { featureEnabled } from "../../featureFlags.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { useSeasonStore } from "../../platform/seasonStore.js";
import { makeTransactionId } from "../../platform/contracts/matchProgressTransaction.js";
import { mobaMatchId } from "../../platform/progress/adapters/mobaProgressAdapter.js";
import { isPracticeSource } from "../../platform/progress/matchSource.js";
import RewardReceiptPanel from "../../ui/RewardReceiptPanel.jsx";
import { isDebugMode } from "../../ui/debugMode.js";
import { getCurrentReplay } from "../moba/replay/replayBuffer.js";
import MobaReplayScreen from "../../screens/moba/MobaReplayScreen.jsx";
//  Mobile & Presentation Polish：普通技能升級不再佔主要戰報，改在這裡彙總（讀 BattleResult 的最終等級）。
import { skillGrowthSummary } from "../skillLevelReport.js";

const REPORT_TABS = [["overview", "總覽"], ["team", "團隊分析"], ["player", "個人表現"], ["coaching", "培養建議"]];

const ICON = { FIRST_BLOOD: "🩸", KILL: "⚔️", MULTI_KILL: "🔥", ACE: "💥", TOWER_DESTROYED: "🗼", DRAGON_SLAIN: "🐉", BARON_SLAIN: "👑", VICTORY: "🏆" };
const sideC = (s) => (s === "blue" ? GC.blueL : GC.redL);
const MONO = "ui-monospace,Menlo,monospace";

// ── 金錢差曲線（SVG，series 真資料）─────────────────────────────────────────
function GoldGraph({ series }) {
  if (series.length < 2) return null;
  const W = 216, H = 64, PAD = 3;
  const diffs = series.map((p) => p.bGold - p.rGold);
  const maxAbs = Math.max(1000, ...diffs.map(Math.abs));
  const X = (i) => PAD + (i / (series.length - 1)) * (W - PAD * 2);
  const Y = (d) => H / 2 - (d / maxAbs) * (H / 2 - PAD);
  const path = diffs.map((d, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(d).toFixed(1)}`).join(" ");
  const areaB = `M${X(0)},${H / 2} ` + diffs.map((d, i) => `L${X(i).toFixed(1)},${Y(Math.max(0, d)).toFixed(1)}`).join(" ") + ` L${X(diffs.length - 1)},${H / 2} Z`;
  const areaR = `M${X(0)},${H / 2} ` + diffs.map((d, i) => `L${X(i).toFixed(1)},${Y(Math.min(0, d)).toFixed(1)}`).join(" ") + ` L${X(diffs.length - 1)},${H / 2} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="兩隊經濟差走勢">
      <path d={areaB} fill="rgba(96,165,250,0.22)" /><path d={areaR} fill="rgba(248,113,113,0.22)" />
      <line x1={PAD} y1={H / 2} x2={W - PAD} y2={H / 2} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 3" />
      <path d={path} fill="none" stroke="#fde047" strokeWidth="1.6" />
    </svg>
  );
}
// ── 推塔進度圖（階梯線，series 真資料）──────────────────────────────────────
function TowerGraph({ series }) {
  if (series.length < 2) return null;
  const W = 216, H = 52, PAD = 3, MAXT = 9;
  const X = (i) => PAD + (i / (series.length - 1)) * (W - PAD * 2);
  const Y = (n) => H - PAD - (n / MAXT) * (H - PAD * 2);
  const step = (key) => series.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p[key]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="兩隊推塔進度">
      <path d={step("bTw")} fill="none" stroke="#60a5fa" strokeWidth="1.8" />
      <path d={step("rTw")} fill="none" stroke="#f87171" strokeWidth="1.8" />
    </svg>
  );
}

// Sprint09：只讀 BattleResult.players 既有欄位（挑最大值屬呈現排序，非重新統計）
function bestStats(players) {
  const top = (fn, label, icon, fmt) => {
    const p = [...players].sort((a, b) => fn(b) - fn(a))[0];
    return { icon, label, id: p.id, side: p.side, val: fmt(fn(p)) };
  };
  const k = (v) => Math.round(v), kk = (v) => (v / 1000).toFixed(1) + "k";
  return [
    top((p) => p.k, "最多擊殺", "⚔️", k),
    top((p) => p.dmg, "最高傷害", "💥", kk),
    top((p) => p.heal, "最高治療", "💚", kk),
    top((p) => p.participation, "最高參團", "🤝", (v) => Math.round(v * 100) + "%"),
    top((p) => p.twrDmg, "最佳推塔", "🗼", kk),
    top((p) => p.gold, "最富有", "💰", kk),
  ];
}

export default function BattleEndScreen({ roster = null, homeSide = "blue", onContinue = null, blueName = "德國海豹", redName = "赤焰軍團" }) {
  const result = useBattleStore((s) => s.result);        // Sprint09：唯一結算來源
  const series = useBattleStore((s) => s.series);         // 快照取樣曲線（衍生呈現資料）
  // Milestone E【E2】：能力／天賦的行為執行統計。BattleResult.v2 契約已凍結、
  //   不加欄位，所以這裡直接讀**終局 snapshot 既有的** playerStatsExec / Meta。
  //   只讀不算：不重新統計 KDA、不重新結算、不寫任何 Store（結算仍是 useBattleFeed
  //   的唯一計算點）。未注入能力 ⇒ 欄位不存在 ⇒ 整個面板不出現，不編造。
  const statsExec = useGameStore((s) => s.snapshot?.playerStatsExec ?? null);
  const statsMeta = useGameStore((s) => s.snapshot?.playerStatsMeta ?? null);
  const [tab, setTab] = useState("overview");
  const [heroPage, setHeroPage] = useState(null);   // {heroId,heroName,playerName,side}
  const lastDetail = useHeroProgressStore((s) => s.lastDetail);
  const progress = useHeroProgressStore((s) => s.progress);
  // S25：本畫面**不結算**（結算已在 useBattleFeed 的引擎終局做掉），只讀 receipt 顯示。
  //   → 沒有發獎 useEffect；重進 Result / StrictMode 雙掛載都不會重複發放。
  const matchId = result ? mobaMatchId(result) : null;
  const txId = matchId ? makeTransactionId("moba", matchId) : null;
  const latestSeasonMatch = useSeasonStore(s => s.history.at(-1));
  const receipt = useProfileStore((s) => (txId ? (s.processedMatchTransactions ?? {})[txId] : null));
  // S26：重播入口 —— 只認「這一場」（matchId 與結算同源比對），不播錯場
  const [showReplay, setShowReplay] = useState(false);
  const replay = getCurrentReplay();
  const hasMatchGrowth = receipt?.ok === true && receipt.transactionId === txId && receipt.matchId === matchId
    && !isPracticeSource(receipt.metadata?.matchSource) && latestSeasonMatch?.commitKey
    && Array.isArray(latestSeasonMatch.players) && mobaMatchId(latestSeasonMatch) === matchId
    && lastDetail?.length > 0 && lastDetail.every(row => progress[row.heroId]?.lastCommitKey === latestSeasonMatch.commitKey);
  const canReplay = Boolean(result && replay && replay.matchId === mobaMatchId(result) && replay.frames?.length > 0);


  if (!result) return null;                               // 終局 result 由 useBattleFeed 先行寫入
  const win = result.winner;
  const mvp = result.players.find((p) => p.mvp) ?? null;
  const homeWin = win === homeSide;

  const squad = mvp ? result.players.filter(p=>p.side===mvp.side) : [];
  const totalDamage = squad.reduce((n,p)=>n+p.dmg,0);
  const mvpName = mvp ? (roster?.[mvp.id]?.player ?? mvp.id.toUpperCase()) : "—";
  // Sprint20【D/E】英雄身分只讀 BattleResult.players[].heroId（Ban/Pick 實際選角，
  //   由 useBattleFeed 寫入），名稱/圖片再由 heroDatabase 推導 → 與 Loading / Battle 一致。
  const mvpHeroId = mvp?.heroId ?? roster?.[mvp?.id]?.heroId ?? null;
  const mvpHeroName = heroById(mvpHeroId)?.zh ?? roster?.[mvp?.id]?.hero ?? (mvp ? ROLE_NAME[mvp.role] : "—");
  const highlights = result.timeline.filter((e) => ["FIRST_BLOOD", "ACE", "BARON_SLAIN", "MULTI_KILL", "VICTORY"].includes(e.type)).slice(-6);
  const stats = result.players.length ? bestStats(result.players) : [];
  const skillGrowth = (skillGrowthSummary(result) ?? []).filter((g) => g.side === homeSide);
  const Panel = ({ title: tt, children, w }) => (
    <div style={{ background: "rgba(8,14,24,0.9)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 12, padding: "9px 12px", width: w }}>
      <div style={{ fontSize: 9.5, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)", fontWeight: 900, marginBottom: 5 }}>{tt}</div>
      {children}
    </div>
  );

  return (
    <div className="moba-match-report" data-testid="battle-end-screen" style={{ position: "absolute", inset: 0, zIndex: 14, display: "flex", flexDirection: "column", alignItems: "center",
      // Result content is taller than the fixed battle viewport on narrow/short screens.
      // Start the scrollable overlay at the top so flex centering cannot hide both ends.
      justifyContent: "flex-start", gap: 11, background: "rgba(4,8,16,0.8)", backdropFilter: "blur(5px)", overflow: "auto", overflowX: "hidden", padding: 14, boxSizing: "border-box", fontFamily: "system-ui,sans-serif" }}>
      <header className="moba-report-head">
        <small>MOBA 賽後戰報 · {fmtT(result.duration)}</small>
        <h1>{homeWin ? "拿下勝利" : "賽後復盤"}</h1>
        <ReportScore teams={[result.teams.blue.name ?? blueName, result.teams.red.name ?? redName]} scores={[result.score.blue, result.score.red]}
          labels={[win === "blue" ? "藍方 · 勝方" : "藍方", win === "red" ? "紅方 · 勝方" : "紅方"]}
          unit="擊殺比分" accent={GC.blueL} opposing={GC.redL} />
      </header>
      <ReportTabs tabs={REPORT_TABS} selected={tab} onSelect={setTab} prefix="moba-report" />
      <div className="moba-report-body">
          {/* 左欄：MVP + 六榜 */}
          {tab === "overview" && <div className="moba-report-column">
            {mvp && (
              <div className="rift-mvp" style={{ background: "linear-gradient(160deg,rgba(250,204,21,0.18),rgba(8,14,24,0.92))", border: "1px solid rgba(250,204,21,0.55)", borderRadius: 12, padding: "11px 14px", textAlign: "center" }}>
                <div style={{ fontSize: 10, letterSpacing: "0.3em", color: "#fde047", fontWeight: 900 }}>★ MVP</div>
                {/* Sprint20：MVP 英雄圖（Legacy HERO_IMG，經 heroDatabase）；缺圖 → 不顯示圖，版面不破 */}
                <div style={{ display: "flex", justifyContent: "center", margin: "6px 0 4px" }}>
                  <HeroPortrait heroId={mvpHeroId} size={52} radius={12} border="2px solid rgba(250,204,21,0.7)" alt={mvpHeroName} fallback={null} />
                </div>
                <div style={{ fontSize: 19, fontWeight: 900, color: sideC(mvp.side), marginTop: 2 }}>{mvpName}</div>
                <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.55)" }}>{mvpHeroName}</div>
                <div style={{ fontFamily: MONO, fontSize: 16, fontWeight: 900, color: "#fff", marginTop: 3 }}>{mvp.k}/{mvp.d}/{mvp.a}</div>
                <div style={{ fontSize: 10, color: "#fde047", marginTop: 2, fontFamily: MONO }}>評分 {mvp.rating.toFixed(0)} · 傷害 {(mvp.dmg / 1000).toFixed(1)}k</div>
                {totalDamage>0 && <div className="rift-share">
                  <span>隊內傷害占比</span><strong>{Math.round(mvp.dmg/totalDamage*100)}%</strong>
                  <div aria-hidden="true">{squad.map(p=><i key={p.id} style={{flex:p.dmg}} data-mvp={p.id===mvp.id}/>)}</div>
                </div>}
              </div>
            )}
            <Panel title="地圖目標">
              <div className="moba-objectives" aria-label="藍方與紅方目標數">
                <span>藍方</span><span>目標</span><span>紅方</span>
                {[["towers", "防禦塔"], ["dragon", "小龍"], ["baron", "巴龍"]].map(([key, label]) => (
                  <React.Fragment key={key}><b>{result[key]?.blue ?? "—"}</b><span>{label}</span><b>{result[key]?.red ?? "—"}</b></React.Fragment>
                ))}
              </div>
            </Panel>
            <Panel title="最佳數據">
              {stats.map((s2, i) => (
                <div key={`${s2.id}-${s2.label}-${i}`} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "2px 0" }}>
                  <span style={{ color: "rgba(255,255,255,0.7)" }}>{s2.icon} {s2.label}</span>
                  <span style={{ fontFamily: MONO, fontWeight: 800, color: sideC(s2.side) }}>{roster?.[s2.id]?.player ?? s2.id.toUpperCase()} {s2.val}</span>
                </div>
              ))}
            </Panel>
            {skillGrowth.length > 0 && (
              <Panel title="技能成長摘要">
                <div data-testid="skill-growth-summary">
                  {skillGrowth.map((g) => (
                    <div key={`sg-${g.id}`} data-skill-growth={g.id} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, padding: "2px 0" }}>
                      <HeroPortrait heroId={g.heroId ?? roster?.[g.id]?.heroId} size={16} radius={4} alt="" fallback={null} />
                      <span style={{ flex: 1, minWidth: 0, color: "rgba(255,255,255,0.75)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{roster?.[g.id]?.player ?? g.id.toUpperCase()}</span>
                      <span style={{ fontFamily: MONO, display: "flex", gap: 3, flexShrink: 0 }}>
                        {["Q", "W", "E", "R"].map((slot) => (
                          <span key={slot} title={g.maxed.includes(slot) ? `${slot} 已滿級` : `${slot} Lv${g.levels[slot] ?? "—"}`}
                            style={{ color: g.maxed.includes(slot) ? "#fde047" : "rgba(255,255,255,0.6)", fontWeight: g.maxed.includes(slot) ? 900 : 700 }}>
                            {slot}{g.levels[slot] ?? "—"}
                          </span>
                        ))}
                      </span>
                      <span style={{ fontFamily: MONO, fontSize: 9, color: "rgba(255,255,255,0.4)", flexShrink: 0, width: 26, textAlign: "right" }}>⏫{g.upgrades}</span>
                    </div>
                  ))}
                  <div style={{ fontSize: 8.5, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>金色＝已滿級 · ⏫ 本場升級次數（普通升級只在這裡彙總）</div>
                </div>
              </Panel>
            )}
          </div>}

          {/* 中欄：完整記分板 */}
          {tab === "player" && <div className="moba-report-table"><BattleScoreboard roster={roster} blueName={blueName} redName={redName}
            style={{ width: "100%", minWidth: 420, boxSizing: "border-box" }} /></div>}

          {/* 成長欄：本場 EXP / 升級 / 能力提升 / Mastery（Sprint08【F】）*/}
          {tab === "coaching" && <Panel title="下次訓練重點">
            {result.players.filter(p => p.side === homeSide).map(p => (
              <div className="moba-report-player" key={p.id}>
                <HeroPortrait heroId={p.heroId} size={36} alt="" fallback={null} />
                <div><strong>{roster?.[p.id]?.player ?? p.id.toUpperCase()}</strong> · {ROLE_NAME[p.role]}<br />
                  {p.d > 0 ? `本場陣亡 ${p.d} 次，複盤每次倒地前的站位與隊友距離。` : `本場零陣亡，複盤安全站位與進場時機。`}
                </div>
              </div>
            ))}
          </Panel>}
          {tab === "coaching" && hasMatchGrowth && lastDetail && (
            <div className="moba-report-column">
              <Panel title="英雄成長 · 選取查看詳情">
                {lastDetail.filter((d) => d.playerId.startsWith(homeSide === "blue" ? "b" : "r")).map((d, i) => {
                  const r = roster?.[d.playerId];
                  const h = progress[d.heroId];
                  const up = d.levelsGained > 0;
                  const dTough = (d.attrsAfter.toughMult / d.attrsBefore.toughMult - 1) * 100;
                  const dPower = (d.attrsAfter.powerMult / d.attrsBefore.powerMult - 1) * 100;
                  const dLag = d.attrsAfter.skillLag === undefined ? 0 : d.attrsBefore.skillLag - d.attrsAfter.skillLag;   // moba-sim.v38：技能銜接變快多少秒
                  return (
                    <div key={`${d.playerId}-${d.heroId}-${d.levelBefore}-${i}`} onClick={() => setHeroPage({ heroId: d.heroId, heroName: heroById(d.heroId)?.zh ?? r?.hero ?? d.heroId, playerName: r?.player ?? d.playerId.toUpperCase(), side: homeSide, playerId: d.playerId })}
                      style={{ cursor: "pointer", pointerEvents: "auto", padding: "4px 6px", borderRadius: 7, marginBottom: 2, background: up ? "rgba(250,204,21,0.1)" : "rgba(255,255,255,0.03)", border: up ? "1px solid rgba(250,204,21,0.35)" : "1px solid transparent" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, gap: 6 }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, fontWeight: 800, color: "#e5e7eb" }}>
                          {/* Sprint20：成長欄英雄圖（heroId 來自 BattleResult → Ban/Pick 選角）*/}
                          <HeroPortrait heroId={d.heroId} size={22} radius={5} border="1px solid rgba(255,255,255,0.15)" alt="" fallback={null} />
                          {heroById(d.heroId)?.zh ?? r?.hero ?? d.heroId} <span style={{ color: "rgba(255,255,255,0.45)", fontWeight: 600 }}>{r?.player}</span>
                        </span>
                        <span style={{ fontFamily: "ui-monospace,monospace", color: "#fde047", fontWeight: 900, flexShrink: 0 }}>+{d.xpGain} XP</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginTop: 1 }}>
                        <span style={{ color: up ? "#fde047" : "rgba(255,255,255,0.4)", fontWeight: 800 }}>
                          {up ? `⬆ Lv${d.levelBefore}→${d.levelAfter}` : `Lv${d.levelAfter}`}
                          {up && <span style={{ color: "#86efac" }}> 生存+{dTough.toFixed(1)}% 輸出+{dPower.toFixed(1)}%{dLag > 0 ? ` 技能銜接快 ${dLag.toFixed(2)} 秒` : ""}</span>}
                        </span>
                        <span style={{ color: "rgba(255,255,255,0.45)", fontFamily: "ui-monospace,monospace" }}>{h ? `${h.mastery.wins}勝/${h.mastery.games}場` : ""}</span>
                      </div>
                    </div>
                  );
                })}
              </Panel>
            </div>
          )}

          {/* 右欄：賽後結算 / 戰術執行 / 金錢圖 / 推塔圖 / 戰報摘要 */}
          {(tab === "overview" || tab === "team") && <div className="moba-report-column">
            {/* Sprint25：賽後結算收據（= applyMatchProgress 實際入帳值；UI 不重算、不發獎）。
                與 CS Result 共用同一個元件 → 兩款遊戲的結算呈現一致。 */}
            {tab === "overview" && <RewardReceiptPanel receipt={receipt} accent={GC.gold} />}

            {/* Sprint24：戰術執行證據（result.tactic + result.tacticExecution = 引擎真實計數）。
                「執行度」= 觀察指標達標數，與勝負無關（戰術執行成功 ≠ 贏）。 */}
            {result.tactic && result.tacticExecution && (() => {
              const def = mobaTacticById(result.tactic.tacticId);
              const ex = result.tacticExecution[homeSide] ?? {};
              const rows = (def?.evidence ?? []).map((e) => ({ ...e, val: ex[e.key] ?? 0, hit: (ex[e.key] ?? 0) >= e.goal }));
              const hits = rows.filter((r) => r.hit).length;
              //  v21 修正過的模板：這些目標是修正前的設定訂的，不適用（Owner 2026-11-01 第 4 點）⇒ 只列實際計數，不打勾、不算執行度。
              const unscored = result.tactic.evidenceGoals === "unscored";
              if (unscored) return (
                <Panel title={`戰術執行 · ${result.tactic.tacticName}`}>
                  <div data-testid="tactic-exec-unscored">
                    {rows.map((r) => (
                      <div key={`${r.key}-${r.label}`} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "2px 0" }}>
                        <span style={{ color: "rgba(255,255,255,0.7)" }}>{r.label}</span>
                        <span style={{ fontFamily: MONO, fontWeight: 800, color: "rgba(255,255,255,0.55)" }}>{r.val}</span>
                      </div>
                    ))}
                    <div style={{ fontSize: 10, marginTop: 4, paddingTop: 4, borderTop: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.5)" }}>未評分：這套戰術調整後還沒有正式的執行目標，這裡只列本場實際計數</div>
                  </div>
                </Panel>
              );
              return (
                <Panel title={`戰術執行 · ${result.tactic.tacticName}`}>
                  {rows.map((r) => (
                    <div key={`${r.key}-${r.label}`} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "2px 0" }}>
                      <span style={{ color: "rgba(255,255,255,0.7)" }}>{r.hit ? "✅" : "▫️"} {r.label}</span>
                      <span style={{ fontFamily: MONO, fontWeight: 800, color: r.hit ? "#86efac" : "rgba(255,255,255,0.55)" }}>{r.val}<span style={{ color: "rgba(255,255,255,0.3)", fontWeight: 600 }}>/{r.goal}</span></span>
                    </div>
                  ))}
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginTop: 4, paddingTop: 4, borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                    <span style={{ color: "rgba(255,255,255,0.5)" }}>執行度（非勝負）</span>
                    <span style={{ fontFamily: MONO, fontWeight: 900, color: hits >= rows.length ? "#86efac" : hits > 0 ? "#fde047" : "rgba(255,255,255,0.5)" }}>{hits}/{rows.length}</span>
                  </div>
                  <div style={{ fontSize: 8.5, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>
                    <span title={COUNTER_DEFINITIONS.gankStarts}>{COUNTER_LABELS.gankStarts} 上/中/下 {ex.topGanks ?? 0}/{ex.midGanks ?? 0}/{ex.botGanks ?? 0}</span> · {COUNTER_LABELS.invadeAttempts} {ex.invadeAttempts ?? 0} · {COUNTER_LABELS.groupedFights} {ex.groupedFights ?? 0} · <span data-testid="tactic-exec-opponent">對手戰術：{opponentTacticLabel(result.tactic, mobaTacticById)}</span>
                  </div>
                </Panel>
              );
            })()}
            {/* teamReview.v1（旗標 mobaTeamReviewV29）：團隊決策回顧＝觀測器的真實事件計數；教練說明是固定規則、句中引用計數、不宣稱影響勝負。
                「Gank 出發」與上方戰術執行是同一個引擎計數（TD-TAC-78）。旗標關 ⇒ 不顯示。
                旗標開但這場結果沒有回顧資料（回顧開啟前就結束的比賽、補結算的舊結果）⇒ 明寫「本場未記錄」，不顯示任何數字（Owner 2026-12-06）。 */}
            {(() => {
              const rv = teamReviewOf(result.teamReview, homeSide);
              if (!rv) {
                if (!featureEnabled("mobaTeamReviewV29") || !result.tacticExecution) return null;
                return (
                  <Panel title="團隊決策回顧">
                    <div data-testid="team-review-unrecorded" style={{ fontSize: 10.5, color: "rgba(255,255,255,0.55)" }}>本場未記錄：這場比賽在團隊決策回顧開啟前進行，沒有回顧資料。</div>
                  </Panel>
                );
              }
              return (
                <Panel title="團隊決策回顧">
                  <div data-testid="team-review">
                    {rv.rows.map((r) => (
                      <div key={r.key} data-testid={`team-review-row-${r.key}`} title={COUNTER_DEFINITIONS[r.key] ?? ""} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, padding: "2px 0" }}>
                        <span style={{ color: "rgba(255,255,255,0.7)", minWidth: 0 }}>{r.label}{r.detail ? <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 9.5 }}>（{r.detail}）</span> : null}</span>
                        <span style={{ fontFamily: MONO, fontWeight: 800, color: "rgba(255,255,255,0.75)" }}>{r.value}</span>
                      </div>
                    ))}
                    {rv.notes.map((nt) => (
                      <div key={nt.id} data-testid={`team-review-note-${nt.id}`} style={{ fontSize: 10.5, marginTop: 5, padding: "4px 6px", borderRadius: 6, overflowWrap: "anywhere", background: nt.tone === "warn" ? "rgba(250,204,21,0.12)" : nt.tone === "good" ? "rgba(134,239,172,0.12)" : "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.85)" }}>🧑‍🏫 {nt.text}</div>
                    ))}
                  </div>
                </Panel>
              );
            })()}
            {/* Milestone E【E2】：能力／天賦執行證據（引擎 playerStatsExec 真實計數）。
                與戰術面板同一個立場：顯示「行為被改變了多少」，不是「贏了多少」——
                能力只影響撤退門檻／參團／目標集結，不產生傷害或勝率倍率（S28 §2 紅線）。 */}
            {statsExec && statsMeta && (() => {
              const seats = (homeSide === "blue" ? statsMeta.blueIds : statsMeta.redIds) ?? [];
              const rows = seats
                .map((id) => ({ id, ex: statsExec[id], name: roster?.[id]?.player ?? id.toUpperCase() }))
                .filter((r) => r.ex);
              if (!rows.length) return null;
              const sum = (k) => rows.reduce((s2, r) => s2 + (r.ex[k] ?? 0), 0);
              return (
                <Panel title={`能力／天賦執行 · ${rows.length} 名選手`}>
                  {rows.map((r) => (
                    <div key={`stats-${r.id}`} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "2px 0" }}>
                      <span style={{ color: "rgba(255,255,255,0.7)", fontFamily: MONO }}>{r.name}</span>
                      <span style={{ fontFamily: MONO, fontWeight: 800, color: "rgba(255,255,255,0.8)" }}>
                        <span style={{ color: "#93c5fd" }}>撤{r.ex.retreats ?? 0}</span>
                        {" · "}<span style={{ color: "#fda4af" }}>團{r.ex.fights ?? 0}</span>
                        {" · "}<span style={{ color: "#c4b5fd" }}>目標{r.ex.objTicks ?? 0}</span>
                      </span>
                    </div>
                  ))}
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginTop: 4, paddingTop: 4, borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                    <span style={{ color: "rgba(255,255,255,0.5)" }}>全隊合計</span>
                    <span style={{ fontFamily: MONO, fontWeight: 900, color: "rgba(255,255,255,0.75)" }}>撤{sum("retreats")} · 團{sum("fights")} · 目標{sum("objTicks")}</span>
                  </div>
                </Panel>
              );
            })()}
            {/* ── Milestone P1【§5】：P0-3 戰鬥品質摘要（**只在 debug 模式**）──────
                正式玩家畫面刻意不放這些——玩家要看的是「我的選手變強了」，
                不是補刀率與空揮率。這裡只給驗收與後續調平衡用。
                資料來自既有的 `playerStatsExec`（引擎真實計數），不新增第二條管道。 */}
            {isDebugMode() && statsExec && statsMeta && (() => {
              const seats = (homeSide === "blue" ? statsMeta.blueIds : statsMeta.redIds) ?? [];
              const rows = seats.map((id) => ({ id, ex: statsExec[id], name: roster?.[id]?.player ?? id.toUpperCase() }))
                .filter((r) => r.ex && (r.ex.csAttempt || r.ex.atkTicks || r.ex.castTry));
              if (!rows.length) return null;
              const sum = (k) => rows.reduce((a, r) => a + (r.ex[k] ?? 0), 0);
              const rate = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : "—");
              return (
                <Panel title="🛠 戰鬥品質（P0-3 · 僅測試模式）">
                  {rows.map((r) => (
                    <div key={`quality-${r.id}`} style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, padding: "2px 0", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ color: "rgba(255,255,255,0.7)", fontFamily: MONO }}>{r.name}</span>
                      <span style={{ fontFamily: MONO, fontWeight: 800 }}>
                        <span style={{ color: "#86efac" }}>補刀 {rate(r.ex.csHit, r.ex.csAttempt)}</span>
                        {" · "}<span style={{ color: "#fca5a5" }}>空揮 {rate(r.ex.atkWasted, r.ex.atkTicks)}</span>
                        {" · "}<span style={{ color: "#93c5fd" }}>技能 {rate(r.ex.castOk, r.ex.castTry)}</span>
                        {" · "}<span style={{ color: "#c4b5fd" }}>集火 {r.ex.focusSwap ?? 0}</span>
                      </span>
                    </div>
                  ))}
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginTop: 4, paddingTop: 4, borderTop: "1px solid rgba(255,255,255,0.1)" }}>
                    <span style={{ color: "rgba(255,255,255,0.5)" }}>全隊合計</span>
                    <span style={{ fontFamily: MONO, fontWeight: 900, color: "rgba(255,255,255,0.75)" }}>
                      補刀 {rate(sum("csHit"), sum("csAttempt"))} · 空揮 {rate(sum("atkWasted"), sum("atkTicks"))} · 技能 {rate(sum("castOk"), sum("castTry"))}
                    </span>
                  </div>
                  <div style={{ fontSize: 8.5, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>
                    中性能力（全 70）⇒ 補刀 100%、空揮 0%、技能 100%。低能力才會出現損失。
                  </div>
                </Panel>
              );
            })()}
            {tab === "team" && <Panel title="經濟差走勢 · 藍方領先在上">{series.length < 2 ? "本場取樣不足" : <GoldGraph series={series} />}</Panel>}
            {tab === "team" && <Panel title="推塔進度 · 藍方與紅方">{series.length < 2 ? "本場取樣不足" : <TowerGraph series={series} />}</Panel>}
            <Panel title="戰報摘要">
              {highlights.map((ev, i) => (
                <div key={`${ev.id ?? ev.type}-${ev.t ?? "unknown"}-${ev.side ?? "unknown"}-${i}`} style={{ display: "flex", gap: 5, fontSize: 10.5, lineHeight: 1.45 }}>
                  <span>{ICON[ev.type] || "•"}</span>
                  <span style={{ color: "rgba(255,255,255,0.4)", fontFamily: MONO }}>{fmtT(ev.t)}</span>
                  <span style={{ color: sideC(ev.side) }}>{ev.text}</span>
                </div>
              ))}
            </Panel>
          </div>}
        </div>

      {heroPage && <HeroDetailPanel {...heroPage} onClose={() => setHeroPage(null)} />}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", width: "100%", maxWidth: "100%", minWidth: 0, boxSizing: "border-box", flexShrink: 0 }}>
          {/* S26：觀看重播 —— 只有「這一場」的重播存在才可點；不存在 → 明確標示不可用，
              不白畫面、不重新模擬另一場。以 overlay 開啟（不走 AppShell 路由：
              離開 battle 畫面會使 GameView 重掛載 → autoStart 直接開新的一場）。 */}
          {canReplay ? (
            <button onClick={() => setShowReplay(true)} style={{ background: "rgba(167,139,250,0.16)", border: "1px solid rgba(167,139,250,0.5)", borderRadius: 10, padding: "10px 22px", color: "#c4b5fd", fontWeight: 900, fontSize: 14, cursor: "pointer" }}>
              ▶ 觀看重播
            </button>
          ) : (
            <span title="重播僅保留本次遊戲階段的最近一場" style={{ display: "inline-flex", alignItems: "center", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, padding: "10px 22px", color: "rgba(255,255,255,0.3)", fontWeight: 800, fontSize: 13, cursor: "not-allowed" }}>
              無法重播
            </span>
          )}
          {onContinue && (
            <button data-testid="battle-result-continue" onClick={onContinue} style={{ background: "linear-gradient(135deg,#3b82f6,#1d4ed8)", border: "1px solid #93c5fd", borderRadius: 10, padding: "10px 30px", color: "#fff", fontWeight: 900, fontSize: 14, cursor: "pointer" }}>
              返回主畫面 →
            </button>
          )}
        </div>

      {showReplay && <MobaReplayScreen replay={replay} onClose={() => setShowReplay(false)} />}
    </div>
  );
}
