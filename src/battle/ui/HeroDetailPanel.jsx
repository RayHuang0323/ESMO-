// ============================================================================
//  battle/ui/HeroDetailPanel.jsx — Hero Page（Sprint08【E】）
//  單一英雄完整檔案：等級/XP 進度、四屬性成長、Mastery（場次/勝率/MVP/總傷/總治/推塔）。
//  資料：useHeroProgressStore（唯一模型）+ heroProgress 公式。不碰 Router：以覆蓋面板呈現。
// ============================================================================
import React from "react";
import { useGameStore } from "../../useGameStore.js";
import { useHeroProgressStore } from "../../hero/heroProgressStore.js";
import { masteryEffect, xpNeed, LEVEL_CAP, emptyHero } from "../../hero/heroProgress.js";
import { masteryCurveOf } from "../../platform/contracts/matchRuleset.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { FEATURE_FLAGS } from "../../featureFlags.js";
import { resolveCareerRuleset } from "../moba/careerRuleset.js";
import { matchHeroLevel } from "../moba/matchStartRecord.js";
import { heroById } from "../../data/heroDatabase.js";
import { GC } from "../../ui/theme.js";
import { useIsMobile } from "../../ui/useViewport.js";
import { Z } from "./battleLayout.js";
import HeroSkillIcon from "./HeroSkillIcon.jsx";
import { PASSIVE_STATUS, passiveTierOf } from "../moba/skills/heroSkillDetail.js";

const MONO = "ui-monospace,Menlo,monospace";
const pct = (v) => ((v - 1) * 100).toFixed(1) + "%";

export default function HeroDetailPanel({ heroId, heroName, playerName, side = "blue", playerId = null, onClose }) {
  const storeHero = useHeroProgressStore((s) => s.progress[heroId]);
  // ── Milestone E【E2】：本場行為（＝天賦真的改變了什麼）──────────────────
  //  資料來源是引擎既有的 `snapshot.playerStatsExec`（S28 就有，只是從來沒有任何
  //  UI 顯示過）。**只讀不算**：這裡不重新統計、不呼叫引擎、不寫任何 Store。
  //  沒有注入能力（未選先發 / 紅方 AI）⇒ 欄位不存在 ⇒ 整段不顯示，不編造 0。
  const exec = useGameStore((s) => (playerId ? s.snapshot?.playerStatsExec?.[playerId] ?? null : null));
  const statsMeta = useGameStore((s) => s.snapshot?.playerStatsMeta ?? null);
  const injected = !!(playerId && statsMeta
    && [...(statsMeta.blueIds ?? []), ...(statsMeta.redIds ?? [])].includes(playerId));
  // S29B2：手機 → 全螢幕 sheet；桌機 → 置中卡片但限高可捲動。
  //   兩者關閉鈕都固定在**頂部**（原本在長內容最下方，手機要捲到底才關得掉）。
  const isMobile = useIsMobile();
  // ── S29B4 根因修：**不再 `if (!hero) return null`** ──────────────────────
  //  舊行為：該英雄在 HeroProgress 無紀錄（對手方英雄、或 heroId 不在已存的
  //  progress 集合中——例如舊 localStorage 建立於英雄擴充前）⇒ 面板回傳 null ⇒
  //  「點了沒反應」。這正是「部分英雄可點、部分不能」的根因。
  //  改為：無紀錄時用 emptyHero() 佔位（Lv1、0 場），面板照常開啟並顯示英雄靜態
  //  資料（heroDatabase）＋「尚無本英雄成長紀錄」註記 ⇒ 10/10 一致可開、可讀、可關。
  //  TD-127：對手的英雄頁顯示「那位對手選手」在本場的熟練等級（開局紀錄＝引擎用的同一個數字），
  //  不是玩家自己同名英雄的紀錄；沒有紀錄就不寫等級。
  const opponent = side !== "blue";
  const theirLevel = useProfileStore((s) => (opponent ? matchHeroLevel(s.matchmaking?.session ?? null, playerId, heroId) : null));
  const noRecord = !opponent && !storeHero;
  const hero = opponent ? { ...emptyHero(), level: theirLevel } : storeHero ?? emptyHero();
  //  顯示的數字＝這場比賽的規則集真正使用的熟練曲線；沒有進行中的比賽 ⇒ 新局會用的那一套。
  const curve = useProfileStore((s) => masteryCurveOf(resolveCareerRuleset({ flags: FEATURE_FLAGS, persisted: s.matchmaking?.session?.activeMatch?.config?.ruleset ?? null }).ruleset));
  const a = hero.level === null ? null : masteryEffect(hero.level, curve);
  const need = hero.level >= LEVEL_CAP ? null : xpNeed(hero.level);
  const m = hero.mastery;
  const wr = m.games ? Math.round((m.wins / m.games) * 100) : 0;
  const kda = m.d ? ((m.k + m.a) / m.d).toFixed(2) : (m.k + m.a).toFixed(2);
  const sideC = side === "blue" ? GC.blueL : GC.redL;
  const db = heroById(heroId) || {};
  const DIFF = ["", "★", "★★", "★★★"];
  // 推薦玩法：衍生自既有 arch/lane 欄位（非造假新資料）
  const PLAYSTYLE = { 坦克: "站前排開團、吸收傷害並保護後排輸出", 戰士: "前期壓制換血，中期帶節奏參團", 刺客: "抓落單、繞後切後排，滾雪球擴大優勢", 法師: "控線消耗，團戰交關鍵技能與範圍傷害", 射手: "跟隨隊伍站位輸出，後期為主要 Carry", 輔助: "做視野、保護 Carry 並尋找開團時機" };
  const RowS = ({ l, v, c = "#e5e7eb" }) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, padding: "2.5px 0" }}>
      <span style={{ color: "rgba(255,255,255,0.6)" }}>{l}</span><span style={{ fontFamily: MONO, fontWeight: 800, color: c }}>{v}</span>
    </div>
  );

  return (
    <div style={{ position: "absolute", inset: 0, zIndex: Z.sheet, pointerEvents: "auto", display: "flex", alignItems: isMobile ? "stretch" : "center", justifyContent: "center", background: "rgba(4,8,16,0.7)", backdropFilter: "blur(4px)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{
        width: isMobile ? "100%" : 340, maxWidth: "100%",
        maxHeight: isMobile ? "100%" : "84%",
        display: "flex", flexDirection: "column",
        background: "rgba(10,16,28,0.97)", border: isMobile ? "none" : `1px solid ${sideC}55`,
        borderRadius: isMobile ? 0 : 14, fontFamily: "system-ui,sans-serif", overflow: "hidden",
      }}>
        {/* S29B2：固定頂部列——標題 + 關閉（不放在長內容最下方） */}
        <div style={{ flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px 8px", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <span style={{ fontSize: 12, fontWeight: 900, color: "rgba(255,255,255,0.75)", letterSpacing: "0.1em" }}>英雄詳情</span>
          <button onClick={onClose} aria-label="關閉" style={{ width: 30, height: 30, borderRadius: 8, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", fontWeight: 900, fontSize: 14, cursor: "pointer", lineHeight: 1 }}>✕</button>
        </div>
        <div style={{ overflowY: "auto", padding: "12px 18px 16px", paddingBottom: isMobile ? "calc(16px + env(safe-area-inset-bottom))" : 16 }}>
        {/* 英雄大圖橫幅（Sprint12：Legacy Hero Detail 感）*/}
        <div style={{ position: "relative", height: 78, borderRadius: 10, background: `linear-gradient(135deg,${db.color || sideC},#0b1220)`, display: "flex", alignItems: "center", padding: "0 14px", marginBottom: 9, overflow: "hidden" }}>
          <div style={{ fontSize: 48, fontWeight: 900, color: "rgba(255,255,255,0.9)" }}>{(db.zh || heroName || "?").slice(0, 1)}</div>
          <div style={{ marginLeft: 12 }}>
            <div style={{ fontSize: 18, fontWeight: 900, color: "#fff" }}>{db.zh || heroName}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.8)" }}>{db.title || ""}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.6)" }}>{playerName}</div>
          </div>
          <div style={{ position: "absolute", top: 8, right: 12, fontSize: 20, fontWeight: 900, color: "#fde047", fontFamily: MONO }}>Lv {hero.level ?? "—"}</div>
        </div>
        {/* 定位 / 難度徽章 */}
        {db.arch && (
          <div style={{ display: "flex", gap: 5, marginBottom: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 9, color: "#c4b5fd", border: "1px solid #a78bfa55", borderRadius: 5, padding: "1px 6px" }}>{db.arch}</span>
            <span style={{ fontSize: 9, color: sideC, border: `1px solid ${sideC}55`, borderRadius: 5, padding: "1px 6px" }}>{db.lane}</span>
            <span style={{ fontSize: 9, color: GC.gold, border: "1px solid #fbbf2455", borderRadius: 5, padding: "1px 6px" }}>難度 {DIFF[db.diff] || "—"}</span>
          </div>
        )}
        {/* XP 進度（只有自己的英雄有） */}
        {opponent ? (
          <div data-testid="hero-page-opponent" style={{ margin: "8px 0 2px", padding: "6px 9px", borderRadius: 8, background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.25)", fontSize: 10.5, color: "rgba(226,232,240,0.9)", lineHeight: 1.6 }}>
            {theirLevel === null ? "沒有這位對手選手的熟練資料。" : "這是對手選手自己的英雄熟練等級，也是本場比賽使用的等級。"}場次、勝率等生涯紀錄只保存你自己的英雄。
          </div>
        ) : (
          <>
            <div style={{ margin: "9px 0 3px", height: 7, borderRadius: 99, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
              <div style={{ width: need ? `${Math.min(100, (hero.xp / need) * 100)}%` : "100%", height: "100%", background: "linear-gradient(90deg,#fbbf24,#fde047)" }} />
            </div>
            <div style={{ fontSize: 9.5, color: "rgba(255,255,255,0.45)", fontFamily: MONO, textAlign: "right" }}>{need ? `${hero.xp} / ${need} XP` : "MAX LEVEL"}</div>
          </>
        )}

        {/* Milestone E【E2】：天賦 → 行為的證據列。只在引擎真的注入了能力時出現。 */}
        {exec && (
          <>
            <div style={{ fontSize: 9.5, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)", fontWeight: 900, margin: "10px 0 3px" }}>本場行為（天賦生效證據）</div>
            <RowS l="🛡 撤退次數" v={exec.retreats ?? 0} c="#93c5fd" />
            <RowS l="⚔️ 參與團戰" v={exec.fights ?? 0} c="#fda4af" />
            <RowS l="🐉 目標周邊駐留" v={`${exec.objTicks ?? 0} tick`} c="#c4b5fd" />
            <div style={{ fontSize: 8.5, color: "rgba(255,255,255,0.35)", marginTop: 2, lineHeight: 1.5 }}>
              {injected
                ? `能力／天賦已注入本場（${statsMeta?.version ?? "MobaPlayerStats"}）：影響撤退門檻、參團與目標集結傾向，不改傷害或勝率。`
                : "本席位未注入選手能力（中性行為基準）。"}
            </div>
          </>
        )}

        {a && <>
        <div style={{ fontSize: 9.5, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)", fontWeight: 900, margin: "10px 0 3px" }}>屬性成長（vs Lv1）</div>
        <RowS l="❤️ HP" v={"+" + pct(a.hp)} c="#86efac" />
        <RowS l="⚔️ ATK" v={"+" + pct(a.atk)} c="#fda4af" />
        <RowS l="🛡️ Armor" v={"+" + pct(a.armor)} c={GC.blueL} />
        <RowS l="⚡ AttackSpeed" v={"+" + pct(a.atkSpd)} c="#fde68a" />
        <RowS l="→ 引擎 tough / power" v={`×${a.toughMult.toFixed(3)} / ×${a.powerMult.toFixed(3)}`} c="#c4b5fd" />
        {a.skillLag !== undefined && <RowS l="⏱ 技能銜接延遲" v={a.skillLag > 0 ? `+${a.skillLag.toFixed(2)} 秒` : "無"} c="#fcd34d" />}
        </>}

        {(() => { const h = heroById(heroId); return h ? (
          <>
            <div style={{ fontSize: 9.5, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)", fontWeight: 900, margin: "10px 0 3px" }}>技能（SKILL · CHAMPIONS_100）</div>
            {[["P", h.P], ["Q", h.Q], ["W", h.W], ["E", h.E], ["R", h.R]].map(([k, v]) => (
              //  技能圖示與 Battle HUD 同源（heroSkillIconUrl）；原本只有字母方塊，手機全版面板看不到圖示。
              <div key={k} data-skill-slot={k} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 11, padding: "2.5px 0" }}>
                <HeroSkillIcon heroId={heroId} slot={k} size={isMobile ? 32 : 26} accent={k === "R" ? "#fde047" : "#cbd5e1"} />
                <b style={{ fontSize: 9, color: k === "R" ? "#fde047" : GC.gold, width: 10 }}>{k}</b>
                <span style={{ color: "#e5e7eb", flex: 1 }}>{v}</span>
                {k === "P" && <small style={{ fontSize: 9, color: "#fbbf24" }}>{passiveTierOf(heroId) === "info" ? PASSIVE_STATUS.info : passiveTierOf(heroId) ? "已實裝" : PASSIVE_STATUS.short}</small>}
              </div>
            ))}
            <div style={{ fontSize: 8.5, color: "rgba(255,255,255,0.35)", marginTop: 2 }}>{h.title} · {h.arch} · {h.lane}</div>
            <div style={{ fontSize: 9.5, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)", fontWeight: 900, margin: "10px 0 3px" }}>推薦玩法</div>
            <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.7)", lineHeight: 1.6 }}>{PLAYSTYLE[h.arch] || "依定位靈活應對戰局。"}</div>
            <div style={{ fontSize: 9.5, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)", fontWeight: 900, margin: "10px 0 3px" }}>推薦 BUILD</div>
            <div style={{ fontSize: 9.5, color: "rgba(255,255,255,0.4)" }}>裝備系統尚未整合，保留位置（不造假）</div>
          </>
        ) : null; })()}

        {noRecord && (
          <div style={{ margin: "8px 0 2px", padding: "6px 9px", borderRadius: 8, background: "rgba(148,163,184,0.1)", border: "1px solid rgba(148,163,184,0.25)", fontSize: 10, color: "rgba(203,213,225,0.85)", lineHeight: 1.5 }}>
            尚無本英雄的成長紀錄（等級／Mastery 顯示為初始值）。仍可查看英雄靜態資料與技能。
          </div>
        )}
        {!opponent && <>
        <div style={{ fontSize: 9.5, letterSpacing: "0.2em", color: "rgba(255,255,255,0.5)", fontWeight: 900, margin: "10px 0 3px" }}>MASTERY</div>
        <RowS l="使用場次" v={m.games} />
        <RowS l="勝率" v={`${wr}%（${m.wins}勝）`} c={wr >= 50 ? "#86efac" : "#fda4af"} />
        <RowS l="MVP" v={m.mvps} c="#fde047" />
        <RowS l="生涯 KDA" v={`${m.k}/${m.d}/${m.a}（${kda}）`} />
        <RowS l="總傷害" v={(m.dmg / 1000).toFixed(1) + "k"} c="#fda4af" />
        <RowS l="總治療" v={(m.heal / 1000).toFixed(1) + "k"} c="#86efac" />
        <RowS l="總推塔" v={(m.twrDmg / 1000).toFixed(1) + "k"} c="#a5b4fc" />
        </>}

        <button onClick={onClose} style={{ marginTop: 12, width: "100%", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, padding: "7px", color: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>關閉</button>
        </div>
      </div>
    </div>
  );
}
