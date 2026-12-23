import './matchBrief.css';
import {gsap} from "gsap";
import {useGSAP} from "@gsap/react";
import '../moba/premiumRift.css';
// ============================================================================
//  screens/moba/LoadingScreen.jsx — Legacy 進場儀式感恢復（Sprint18【C】）
//  Presentation：Legacy MatchmakingModule 風格（隊徽 64px 漸層 / 金色 VS 24px /
//    紫漸層主題）擴展為賽後 draft 陣容展示：雙方 5v5 英雄卡（選手名 + 英雄名 +
//    定位色）+ 中央 VS + Loading Bar + 進場文案。
//  資料來源（不造假）：draft.picks（BanPick 實際結果，經 AppShell 傳遞）優先；
//    未經 BanPick（直接測試進入）則回退 ROSTER 預設英雄。
//  Adapter：TEAMS/ROSTER（data/roster.js）+ heroDatabase（唯一英雄資料）。
// ============================================================================
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { TEAMS, ROSTER } from "../../data/roster.js";
import { useProfileStore } from "../../platform/profileStore.js";
import { selectOpponentName, selectTeamName } from "../../platform/matchTeamNames.js";
import { heroById } from "../../data/heroDatabase.js";
import HeroPortrait from "../../ui/HeroPortrait.jsx";
import { draftRoster } from "../../battle/moba/draftRoster.js";
import { SUMMONER_SPELLS } from "../../battle/moba/mobaHeroLoadout.js";
import { armRiftGate, getRiftAssetSnapshot, preloadRiftAsset, subscribeRiftAsset } from "../../battle/moba/map/riftAsset.js";
import { loadingBarCap } from "../../battle/moba/map/riftMapGate.js";
import { BuildStrategyLockedChip } from "../../battle/ui/items/BuildStrategyCards.jsx";

const ARCH_COLOR = { 坦克: "#60a5fa", 戰士: "#f97316", 刺客: "#ef4444", 法師: "#a855f7", 射手: "#22c55e", 輔助: "#14b8a6" };
const TIPS = ["提示：控制型英雄可反制高機動陣容", "提示：真傷是對付肉盾的最佳解", "提示：射手需要發育時間，前期注意保護", "提示：觀察對手動向，掌握開團時機"];

function HeroCard({ hero, player, side, spells = [], lane = null }) {
  const h = hero || {};
  let hh = 0; for (let i = 0; i < (h.id || "?").length; i++) hh = (hh * 31 + (h.id || "?").charCodeAt(i)) & 0xffffff;
  const hue = hh % 360;
  return (
    <div className="rift-starter" data-side={side} style={{ display: "flex", flexDirection: side === "blue" ? "row" : "row-reverse", alignItems: "center", gap: 8, marginBottom: 7 }}>
      {/* Sprint20：draft 選到的英雄 → Legacy HERO_IMG 真圖；缺圖 → 原色塊 */}
      <HeroPortrait heroId={h.id} size={38} radius={10} border={`2px solid ${ARCH_COLOR[h.arch] || "#334155"}`} alt={h.zh || ""}
        fallback={<div style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0, border: `2px solid ${ARCH_COLOR[h.arch] || "#334155"}`, background: `linear-gradient(135deg, hsl(${hue},45%,32%), #0a0a10)`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, color: "rgba(255,255,255,0.9)", fontSize: 15 }}>{(h.zh || "?").slice(0, 1)}</div>} />
      <i aria-hidden="true" className="intro-sweep"/>
      <div style={{ minWidth: 0, textAlign: side === "blue" ? "left" : "right" }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: "#e5e7eb", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{player}</div>
        <div style={{ fontSize: 10, color: ARCH_COLOR[h.arch] || "#71717a" }}>{h.zh || "—"} · {h.arch || "—"}{lane&&" ／ "+lane}</div>
        {/* Milestone I-close：賽前就看得到自己帶什麼召喚師技能（與 Ban/Pick、
            對戰中面板、Replay 同一份 roster.spells，不是這裡另外算的）。 */}
        <div data-testid="loading-spells" data-lane={lane ?? ""} data-spells={spells.join(",")}
          style={{ display: "flex", gap: 3, marginTop: 2, flexDirection: side === "blue" ? "row" : "row-reverse" }}>
          {spells.map((id, i) => {
            const s = SUMMONER_SPELLS[id];
            if (!s) return null;
            return (
              <span key={i} title={`${s.zh}：${s.desc}`}
                style={{ fontSize: 9, lineHeight: 1.4, padding: "0 3px", borderRadius: 4, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", color: "#cbd5e1", whiteSpace: "nowrap" }}>
                {s.zh}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Milestone E：roster 由 AppShell 傳入（buildBattleRoster 的同一份對戰名單），
//   讓 Loading 顯示的選手＝實際上場的人。未傳 ⇒ 退回靜態 ROSTER（行為不變）。
export default function LoadingScreen({ draft, tactic = null, buildStrategy = null, onDone, roster = ROSTER }) {
  const scene=useRef(null);
  useGSAP(()=>{
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const reveal=gsap.timeline({defaults:{ease:'power2.out'}});
    reveal.addLabel('faceoff',0)
    .from('.intro-sigil',{scale:.65,x:i=>i?54:-54,rotation:i=>i?12:-12,opacity:.25,duration:.46,ease:'back.out(1.35)',clearProps:'transform,opacity'},'faceoff')
    .from('.intro-versus',{scale:1.85,opacity:0,duration:.35,ease:'expo.out',clearProps:'transform,opacity'},'faceoff+=.16')
    .from('.intro-rods',{scaleX:0,duration:.4,clearProps:'transform'},'faceoff+=.2')
    .from('.rift-starter',{x:(_,el)=>el.dataset.side==='blue'?-18:18,opacity:.4,
      stagger:i=>(i%5)*.065,duration:.38,clearProps:'transform,opacity'},.09)
    .from('.rift-starter>div:first-child img',{scale:1.23,duration:.6,clearProps:'transform'},.1)
    .fromTo('.intro-sweep',{xPercent:(_,el)=>el.parentElement.dataset.side==='blue'?-150:150,opacity:1},
      {xPercent:(_,el)=>el.parentElement.dataset.side==='blue'?150:-150,duration:.56,ease:'power1.inOut',
       stagger:i=>(i%5)*.08,clearProps:'transform,opacity'},'faceoff+=.26');
  },{scope:scene});
  const [pct, setPct] = useState(0);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  //  Q3.5-fix：進場畫面的隊名同樣來自本場指派單（唯一來源見
  //  `platform/matchTeamNames.js`）。沒有場次（單獨測試進入）才退回 TEAMS 預設。
  const oppName = useProfileStore(selectOpponentName);
  const teamName = useProfileStore(selectTeamName);
  //  Rift 載入修正：Rift 330 地圖（13 MB）從 Ban/Pick 就在背景下載。這裡等它就緒
  //  才讓進度條走到 100 進對戰；仍有下載進度就繼續等（連續 10 秒無進度或滿 60 秒才算逾時，
  //  規則在 riftMapGate.js），逾時或失敗才進場並由
  //  戰場用 MobaMapBlockout 頂替。正常路徑玩家第一幀看到的就是 Rift。
  const rift = useSyncExternalStore(subscribeRiftAsset, getRiftAssetSnapshot, getRiftAssetSnapshot);
  const capRef = useRef(0);
  capRef.current = loadingBarCap(rift.decision, rift.progress);
  useEffect(() => {
    preloadRiftAsset({ source: "loading", retryFailed: true });
    armRiftGate({ force: true, by: "loading" });
    const iv = setInterval(() => setPct((p) => { if (p >= 100) { clearInterval(iv); setTimeout(onDone, 400); return 100; } return Math.max(p, Math.min(capRef.current, p + 3)); }), 50);
    return () => clearInterval(iv);
  }, []);

  //  Milestone I-close：本畫面**不再自己對位**。舊碼是 `draft.picks[side][idx]`
  //    的順序對位，而 Ban/Pick 從 Milestone I 起會算出「哪隻英雄去哪個席位」——
  //    兩者一旦不同（例如選了兩隻中路而分配把其中一隻擺去上路），Loading 顯示的
  //    陣容就和實際上場的不一樣。改用與 GameView 完全相同的 `draftRoster`
  //    ⇒ 進場畫面與戰場**由同一個 adapter 產生**，不可能再分岔。
  const live = useMemo(() => draftRoster(roster, draft), [roster, draft]);
  const lanes = (side) => Object.entries(live).filter(([p]) => p[0] === side[0]);

  return (
    <div ref={scene} className="rift-intro" style={{ display: "flex", flexDirection: "column", height: "100%", background: "#0a0b0f", padding: "24px 20px", fontFamily: "system-ui" }}>
      {/* 頂部隊徽 + VS（Legacy Matchmaking 版式）*/}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <div style={{ textAlign: "center", flex: 1 }}>
          <div className="intro-sigil" data-side="blue" aria-hidden="true">{(teamName??TEAMS.blue.name).slice(0,2)}</div>
          <div style={{ color: "white", fontSize: 13, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{teamName ?? TEAMS.blue.name}</div>
        </div>
        <div style={{ textAlign: "center", padding: "0 12px" }}>
          <div className="intro-versus" style={{ color: "#fbbf24", fontSize: 24, fontWeight: 900 }}><i aria-hidden="true" className="intro-rods"/>VS<i aria-hidden="true" className="intro-rods"/></div>
          <div style={{ color: "#71717a", fontSize: 9, fontWeight: 700, marginTop: 4 }}>MOBA</div>
        </div>
        <div style={{ textAlign: "center", flex: 1 }}>
          <div className="intro-sigil" data-side="red" aria-hidden="true">{(oppName??TEAMS.red.name).slice(0,2)}</div>
          <div style={{ color: "white", fontSize: 13, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{oppName ?? TEAMS.red.name}</div>
        </div>
      </div>

      {/* 5v5 英雄卡（draft 結果）*/}
      <div className="rift-rosters" style={{ display: "flex", justifyContent: "space-between", gap: 16, flex: 1 }}>
        {["blue", "red"].map((side) => (
          <div key={side} style={{ flex: 1, minWidth: 0 }}>
            {lanes(side).map(([pid, r]) => (
              <HeroCard key={pid} hero={heroById(r.heroId)} player={r.player} side={side}
                spells={r.spells ?? []} lane={r.lane ?? null} />
            ))}
          </div>
        ))}
      </div>

      {/* Sprint19【D】本場戰術（TacticScreen 選擇 → 展示；不影響引擎數值）*/}
      {tactic && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "linear-gradient(135deg,rgba(124,58,237,0.18),rgba(167,139,250,0.08))", border: "1px solid rgba(167,139,250,0.3)", borderRadius: 12, padding: "7px 16px" }}>
            <span style={{ fontSize: 16 }}>{tactic.emoji}</span>
            <div>
              <div style={{ fontSize: 10, color: "#c4b5fd", letterSpacing: "0.12em" }}>本場戰術 · TACTIC</div>
              <div style={{ fontSize: 12.5, fontWeight: 900, color: "#c4b5fd" }}>{tactic.name}<span style={{ color: "#d4d4d8", fontWeight: 600, fontSize: 12 }}> · {tactic.desc}</span></div>
            </div>
          </div>
        </div>
      )}

      {/* Item System M3d：本場出裝策略已鎖定（戰術頁選定；itemsV1 OFF 時 AppShell 傳 null ⇒ 不顯示）*/}
      {buildStrategy && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}>
          <BuildStrategyLockedChip strategy={buildStrategy} />
        </div>
      )}

      {/* Loading Bar + 進場文案（Legacy 紫漸層主題）*/}
      <div style={{ marginTop: 16 }} data-testid="moba-loading-progress"
        data-map-gate={rift.decision.mode} data-map-gate-reason={rift.decision.reason ?? ""}>
        <div style={{ height: 8, borderRadius: 99, background: "rgba(255,255,255,0.07)", overflow: "hidden", marginBottom: 8 }}>
          <div style={{ width:"100%", transformOrigin:"left", transform:`scaleX(${pct/100})`, height: "100%", background: "linear-gradient(90deg,#a78bfa,#7c3aed)", borderRadius: 99, transition: "transform .1s linear" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ color: "#71717a", fontSize: 10 }}>{tip}</span>
          <span style={{ color: "#a78bfa", fontSize: 11, fontWeight: 800 }}>{pct < 100 ? `載入中 ${pct}%` : "進入對戰！"}</span>
        </div>
      </div>
    </div>
  );
}
