import "./clubLab.css";
// ============================================================================
// 戰隊發展 v1.5：俱樂部長期路線視圖
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { useProfileStore } from "../../platform/profileStore.js";
import { useSeasonStore } from "../../platform/seasonStore.js";
import { analytics as mobaAnalytics } from "../../platform/seasonData.js";
import { growthLogOf } from "../../platform/progress/growthLog.js";
//  Expansion v1 N1：成長空間只**讀**既有純函式，不新增任何計算。
import { careerStageOf, CAREER_STAGES } from "../../platform/progress/careerStage.js";
import { STAT_DEF } from "../../data/playerModel.js";
import {
  TEAM_DEVELOPMENT_CATEGORIES,
  teamDevelopmentLevelEffect,
  teamDevelopmentNodeById,
  teamDevelopmentNodesByCategory,
  sanitizeTeamDevelopment,
  teamDevelopmentEffects,
  teamDevelopmentEligibility,
} from "../../platform/development/teamDevelopment.js";
import {
  developmentPointsViewOf, CLUB_LEVEL_MILESTONES, POINTS_PER_CAREER_SEASON,
} from "../../platform/development/developmentPoints.js";
import { clubLevelOf } from "../../platform/progression/clubProgression.js";
import { GC, FONT, MONO } from "../../ui/theme.js";
import ManageFrame from "./ManageFrame.jsx";
//  UI Clarity Pass v1.1：沿用上一輪的共用元件，不另造一套 help 互動。
import { InfoHint } from "../../ui/Disclosure.jsx";

import {Activity as Pulse, HeartPulse, ChartNoAxesCombined, Sprout, Swords, ClipboardList, ScanEye, Route, ChartPie, MapPinned, UsersRound, Film, Crosshair, Radar, Network, GraduationCap, ScrollText, Handshake, Diamond} from 'lucide-react';
const routeEmblems={
  general_training_flow:Pulse,general_recovery:HeartPulse,general_data_analysis:ChartNoAxesCombined,general_growth_support:Sprout,
  moba_hero_lab:Swords,moba_draft_intel:ClipboardList,moba_opponent_research:ScanEye,moba_tactical_prep:Route,moba_match_analysis:ChartPie,
  cs_map_lab:MapPinned,cs_team_drill:UsersRound,cs_demo_analysis:Film,cs_tactical_prep:Crosshair,cs_match_intel:Radar,
  management_scout_network:Network,management_academy:GraduationCap,management_contracts:ScrollText,management_sponsorship:Handshake,
};
gsap.registerPlugin(useGSAP);

//  ⚠ `locked` 與 `needsPoints` 是**兩件不同的事**，不可再合併成一個「待解鎖」：
//    前者是「還不能買」（前置沒完成），後者是「買得起就能買，只是錢不夠」。
//    TD-56 Owner Review 抓到合併後的畫面會同時說「待解鎖」與「可生效」。
const STATUS = {
  locked: { label: "待解鎖", color: GC.gray },
  needsPoints: { label: "點數不足", color: GC.gold },
  available: { label: "可投入", color: GC.blueL },
  upgrade: { label: "可升級", color: GC.blueL },
  active: { label: "已生效", color: GC.green },
  activeFuture: { label: "已生效・後續規劃", color: GC.green },
  maxed: { label: "已完成", color: GC.gold },
  future: { label: "規劃中", color: GC.gray },
};

const TIER_LABEL = { base: "基礎", advanced: "進階", specialty: "專精" };
const categoryOf = (id) => TEAM_DEVELOPMENT_CATEGORIES.find((cat) => cat.id === id);
const colorOf = (cat) => GC[cat?.colorKey] ?? GC.gray;
const clamp01 = gsap.utils.clamp(0, 1);

/**
 * 節點的顯示狀態 ＋ 給玩家看的原因。
 *
 * ⚠ **判定完全來自 domain 的 `teamDevelopmentEligibility()`**，這裡只負責把
 *   `kind` 對應到徽章。TD-56 之前這支自己重推了一遍條件，才會把
 *   「前置未完成」與「點數不足」壓成同一個 `locked`。不要再加平行判定。
 */
function nodeStatus(state, node) {
  const rank = state.ranks[node.id] ?? 0;
  const eligibility = teamDevelopmentEligibility(state, node.id);
  if (eligibility.ok) return { key: rank > 0 ? "upgrade" : "available", reason: null };
  switch (eligibility.kind) {
    case "maxed": return { key: "maxed", reason: null };
    //  已經投入過、但下一階段還沒開放 ⇒ 它是「已生效」，不是「鎖住」。
    case "nextPlanned": return { key: "activeFuture", reason: null };
    case "planned": return { key: "future", reason: null };
    case "prerequisite": return { key: "locked", reason: eligibility.reason };
    //  點數不足：投入過的仍然是「已生效」，只是這次升不了；沒投入過才是「點數不足」。
    case "points": return rank > 0
      ? { key: "active", reason: eligibility.reason }
      : { key: "needsPoints", reason: eligibility.reason };
    default: return { key: "locked", reason: eligibility.reason };
  }
}

function categoryProgress(state, categoryId) {
  const nodes = teamDevelopmentNodesByCategory(categoryId);
  const invested = nodes.reduce((sum, node) => sum + (state.ranks[node.id] ?? 0), 0);
  const spendable = nodes.reduce((sum, node) => sum + node.activeLevelCap, 0);
  return { invested, percent: spendable ? clamp01(invested / spendable) : 0 };
}

function primaryDirection(state) {
  const top = TEAM_DEVELOPMENT_CATEGORIES
    .map((cat, index) => ({ cat, index, ...categoryProgress(state, cat.id) }))
    .sort((a, b) => b.invested - a.invested || a.index - b.index)[0];
  return top?.invested ? top.cat.zh : "尚未選定";
}

function routeNodeState(state, node) {
  const rank = state.ranks[node.id] ?? 0;
  const { key: status } = nodeStatus(state, node);
  const info = STATUS[status];
  return { rank, status, color: status === "future" ? GC.gray : info.color, info };
}

const currentEffectOf = (node, rank) => rank > 0 ? teamDevelopmentLevelEffect(node, rank - 1) : null;

/** 生涯階段的玩家用語。⚠ id 來自 `careerStage.js`，這裡只做翻譯，不重新分級。 */
const STAGE_ZH = {
  [CAREER_STAGES.rookie]: "新秀", [CAREER_STAGES.growth]: "成長期",
  [CAREER_STAGES.peak]: "巔峰期", [CAREER_STAGES.mature]: "成熟期",
  [CAREER_STAGES.veteran]: "老將",
};

/**
 * Expansion v1 N1：選手成長空間。
 *
 * ⚠ **只讀，不加速。** 這個節點不改任何成長公式——它解鎖的是「看得到」，
 *   而看得到本身不影響 roster power，所以 Online policy 是 careerOnly／無影響。
 * ⚠ 剩餘空間的定義沿用 `trainingCalculator` 的 `room = potential − 現值`，
 *   逐項加總。**不另立一套潛力模型。**
 */
function growthPlanningOf(players) {
  const rows = (players ?? []).map((p) => {
    const potential = Number(p?.potential);
    const stats = p?.stats ?? {};
    const room = Number.isFinite(potential)
      ? STAT_DEF.reduce((sum, def) => {
          const key = def.key ?? def.id ?? def;
          const now = Number(stats[key]);
          return sum + (Number.isFinite(now) ? Math.max(0, potential - now) : 0);
        }, 0)
      : 0;
    return {
      id: p?.id, name: p?.name ?? p?.id,
      room: Math.round(room),
      stage: careerStageOf(p),
      retiring: Boolean(p?.retirement?.intentYear),
    };
  }).sort((a, b) => b.room - a.room);
  return {
    rows,
    totalRoom: rows.reduce((s, r) => s + r.room, 0),
    peakCount: rows.filter((r) => r.stage === CAREER_STAGES.peak).length,
    retiringCount: rows.filter((r) => r.retiring).length,
  };
}

/** N1 面板。沿用既有 `dataAnalysis` 面板的形式，細節層預設收合。 */
function GrowthPlanningPanel({ data }) {
  const [open, setOpen] = useState(false);
  const tile = (label, value, note) => (
    <div style={{ background: GC.card2, borderRadius: 8, padding: "7px 8px" }}>
      <div style={{ color: GC.gray, fontSize: 8 }}>{label}</div>
      <div style={{ color: "white", fontSize: 15, fontWeight: 900, fontFamily: MONO }}>{value}</div>
      <div style={{ color: GC.gray, fontSize: 8 }}>{note}</div>
    </div>
  );
  return (
    <section data-testid="team-development-growth-planning"
      style={{ background: GC.card, border: `1px solid ${GC.blueL}44`, borderRadius: 12, padding: "11px 12px", marginBottom: 10 }}>
      <div style={{ color: GC.blueL, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em" }}>選手成長空間</div>
      <div style={{ color: GC.gray, fontSize: 9, lineHeight: 1.5, marginTop: 3 }}>看得到誰還練得動、誰接近生涯尾聲；不會加快任何成長。</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 7, marginTop: 9 }}>
        {tile("全隊剩餘空間", data.totalRoom, "距離潛力上限")}
        {tile("巔峰期", data.peakCount, "人")}
        {tile("接近退役", data.retiringCount, "已表達意向")}
      </div>
      <button type="button" data-testid="growth-planning-detail-toggle" onClick={() => setOpen((v) => !v)}
        style={{ background: "transparent", border: "none", color: GC.blueL, fontSize: 9.5, fontWeight: 900, cursor: "pointer", padding: "6px 0 0", minHeight: 32, fontFamily: FONT }}>
        {open ? "▾ 收起逐位選手" : "▸ 逐位選手"}
      </button>
      {open && (
        <div data-testid="growth-planning-detail" style={{ display: "grid", gap: 4, marginTop: 3 }}>
          {data.rows.map((r) => (
            <div key={r.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: GC.card2, borderRadius: 7, padding: "5px 8px" }}>
              <span style={{ color: "#e5e7eb", fontSize: 9, fontWeight: 800, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                <span style={{ color: r.retiring ? GC.gold : GC.gray, fontSize: 8.5 }}>{r.retiring ? "接近退役" : STAGE_ZH[r.stage] ?? "—"}</span>
                <span style={{ color: r.room > 0 ? GC.green : GC.gray, fontSize: 9, fontWeight: 900, fontFamily: MONO }}>{r.room}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * TD-56：「下一個發展點從哪來」。
 *
 * ⚠ 這一條是**第二層**資訊（見 `docs/design/ESMO_UIUX設計原則.md`）：
 *   一行說明 ＋ 一條進度條，完整規則收在下面的可展開區塊裡。
 * ⚠ 用玩家語言：講「俱樂部等級」與「賽季」，不講 milestone / grant / ledger。
 */
function NextPointHint({ points, clubLevel }) {
  const level = points.next.clubLevel;
  const season = points.next.careerSeason;
  const done = points.lifetimeGranted >= points.treeTotal;
  if (done) {
    return (
      <div style={{ marginTop: 11, background: `${GC.gold}12`, border: `1px solid ${GC.gold}33`, borderRadius: 10, padding: "8px 10px" }}>
        <span style={{ color: GC.gold, fontSize: 10, fontWeight: 900 }}>目前所有發展路線都已開放投入</span>
        <span style={{ color: GC.gray, fontSize: 9, marginLeft: 6 }}>新路線開放時會再發點數</span>
      </div>
    );
  }
  const items = [];
  if (level) {
    items.push({
      key: "level",
      icon: "▲",
      color: GC.blueL,
      title: `俱樂部升到 Lv.${level.level}`,
      sub: `還差 ${level.levelsToGo} 級 · 打正式賽最快`,
      reward: "+1 點",
    });
  }
  items.push({
    key: "season",
    icon: "◷",
    color: GC.purp,
    title: `打完第 ${season.season - 1} 賽季`,
    sub: `還有 ${season.daysToGo} 天`,
    reward: `+${season.points} 點`,
  });
  return (
    <div style={{ marginTop: 11 }}>
      <div style={{ color: GC.gray, fontSize: 8, fontWeight: 900, letterSpacing: "0.16em", marginBottom: 5 }}>下一個發展點</div>
      <div style={{ display: "grid", gap: 6 }}>
        {items.map((item) => (
          <div key={item.key} data-testid={`development-next-${item.key}`}
            style={{ display: "flex", alignItems: "center", gap: 9, background: GC.card2, border: `1px solid ${item.color}2e`, borderRadius: 10, padding: "7px 10px" }}>
            <span style={{ color: item.color, fontSize: 13, fontWeight: 900, lineHeight: 1 }}>{item.icon}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ color: "#e5e7eb", fontSize: 10.5, fontWeight: 900 }}>{item.title}</div>
              <div style={{ color: GC.gray, fontSize: 8.5, marginTop: 1 }}>{item.sub}</div>
            </div>
            <span style={{ color: item.color, fontSize: 10, fontWeight: 900, fontFamily: MONO, whiteSpace: "nowrap" }}>{item.reward}</span>
          </div>
        ))}
      </div>
      <div style={{ color: GC.gray, fontSize: 8, marginTop: 5 }}>俱樂部等級 Lv.{clubLevel} · 快速練習不會給發展點</div>
    </div>
  );
}

/**
 * 第三層：完整規則。**預設收合**——主畫面不該被一段規則說明佔掉。
 */
function PointSourceDetail({ points }) {
  const [open, setOpen] = useState(false);
  const rows = [
    ["生涯起始", `${points.bySource.seed} 點`],
    ["俱樂部等級里程碑", `${points.bySource.clubLevel} / ${CLUB_LEVEL_MILESTONES.length} 點`],
    ["賽季完成獎勵", `${points.bySource.careerSeason} 點（每季 ${POINTS_PER_CAREER_SEASON} 點）`],
  ];
  if (points.bySource.legacy > 0) rows.push(["既有存檔保留", `${points.bySource.legacy} 點`]);
  return (
    <div style={{ marginTop: 9 }}>
      <button type="button" onClick={() => setOpen((v) => !v)} data-testid="development-point-detail-toggle"
        style={{ background: "transparent", border: "none", color: GC.blueL, fontSize: 9.5, fontWeight: 900, cursor: "pointer", padding: "3px 0", minHeight: 32 }}>
        {open ? "▾" : "▸"} 發展點怎麼拿到的？
      </button>
      {open && (
        <div data-testid="development-point-detail" style={{ background: GC.card2, borderRadius: 10, padding: "9px 11px", marginTop: 3 }}>
          <div style={{ color: GC.gray, fontSize: 9, lineHeight: 1.6 }}>
            發展點來自經營生涯本身：打正式比賽推高俱樂部等級，以及打完整個賽季。
            一般對戰也算俱樂部經驗，但等級里程碑只有 {CLUB_LEVEL_MILESTONES.length} 個
            —— 想更快拿滿整棵樹，還是得把賽季打完。
          </div>
          <div style={{ display: "grid", gap: 4, marginTop: 8 }}>
            {rows.map(([label, value]) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <span style={{ color: GC.gray, fontSize: 9 }}>{label}</span>
                <span style={{ color: "#e5e7eb", fontSize: 9, fontWeight: 900, fontFamily: MONO }}>{value}</span>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: `1px solid ${GC.line}`, paddingTop: 4, marginTop: 2 }}>
              <span style={{ color: GC.gray, fontSize: 9 }}>累計獲得</span>
              <span style={{ color: GC.gold, fontSize: 9, fontWeight: 900, fontFamily: MONO }}>{points.lifetimeGranted} / {points.treeTotal} 點</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function nextRouteNode(state, nodes) {
  const keyOf = (node) => nodeStatus(state, node).key;
  const actionable = nodes.find((node) => ["available", "upgrade"].includes(keyOf(node)));
  if (actionable) return { node: actionable, status: "actionable" };
  //  ⚠ 「點數不足」也是下一個該看的節點——它只差點數，比前置沒完成的更接近。
  const needsPoints = nodes.find((node) => keyOf(node) === "needsPoints");
  if (needsPoints) return { node: needsPoints, status: "needsPoints" };
  const locked = nodes.find((node) => keyOf(node) === "locked");
  if (locked) return { node: locked, status: "locked" };
  const planned = nodes.find((node) => keyOf(node) === "future");
  return planned ? { node: planned, status: "future" } : { node: null, status: "complete" };
}

function ProgressCells({ rank, color }) {
  return (
    <div aria-label={`目前等級 ${rank} / 3`} style={{ display: "flex", gap: 4, flex: 1 }}>
      {[0, 1, 2].map((level) => (
        <span key={level} style={{ height: 5, borderRadius: 99, flex: 1, background: level < rank ? color : "rgba(255,255,255,0.08)", transition: "background 180ms ease" }} />
      ))}
    </div>
  );
}

function CategoryMeter({ state, category }) {
  const color = colorOf(category);
  const progress = categoryProgress(state, category.id);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "74px minmax(0,1fr) 30px", alignItems: "center", gap: 7, minWidth: 0 }}>
      <span style={{ color: color, fontSize: 9.5, fontWeight: 900 }}>{category.zh}</span>
      <div style={{ height: 5, borderRadius: 99, background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
        <div style={{ width: `${progress.percent * 100}%`, height: "100%", borderRadius: 99, background: color, transformOrigin: "left center" }} />
      </div>
      <span style={{ color: GC.gray, fontSize: 9, fontFamily: MONO, textAlign: "right" }}>{progress.invested}</span>
    </div>
  );
}

function DevelopmentRoute({state,nodes,color,onInspect,receipt}){
  // Longest prerequisite path gives the horizontal tier. Independent nodes
  // never receive a line just because they happen to be adjacent in the list.
  const depth=n=>Math.max(0,...n.prerequisites.map(r=>1+depth(teamDevelopmentNodeById(r.nodeId))));
  const cells=nodes.map(node=>({node,x:depth(node)}));
  const cols=1+Math.max(...cells.map(c=>c.x));
  const rows=Math.max(...cells.map(c=>cells.filter(v=>v.x===c.x).length));
  for(const cell of cells){
    const peers=cells.filter(c=>c.x===cell.x);
    cell.y=(peers.indexOf(cell)+.5)*rows/peers.length;
  }
  return <div className="dev-scroll" tabIndex={0} aria-label="發展技能樹，可左右捲動">
    <div className="dev-tree" style={{'--path':color,minWidth:cols*158,height:rows*102}}>
      <svg aria-hidden="true" viewBox={`0 0 ${cols*158} ${rows*102}`} preserveAspectRatio="none">
        {cells.flatMap(({node,x,y})=>node.prerequisites.map(r=>{
          const from=cells.find(v=>v.node.id===r.nodeId);
          if(!from)return null;
          const ready=(state.ranks[r.nodeId]??0)>=r.minRank;
          const left=(from.x+.5)*158,right=(x+.5)*158,mid=(left+right)/2;
          return <path key={r.nodeId+node.id+ready} className={ready?'dev-open':''}
            d={`M${left},${from.y*102} H${mid} V${y*102} H${right}`} />;
        }))}
      </svg>
      {cells.map(({node,x,y})=>{
        const r=routeNodeState(state,node);
        const Emblem=routeEmblems[node.id]??Diamond;
        return <button type="button" key={node.id} data-level={r.rank} data-development-route-node={node.id}
          className={receipt?.success&&receipt.nodeId===node.id?'dev-lit':''}
          style={{left:((x+.5)*100/cols)+'%',top:y*100/rows+'%','--node':r.color}}
          onClick={()=>onInspect(node.id)}>
          <i aria-hidden="true"><Emblem size={20}/></i>
          <small>{TIER_LABEL[node.tier]}　{r.rank?'Lv.'+r.rank:'未投入'}</small>
          <strong>{node.name}</strong><span>{r.info.label}</span>
          <b className="dev-pips" aria-hidden="true">{Array.from({length:node.maxRank},(_,i)=><i key={i} data-owned={i<r.rank}/>)}</b>
        </button>;
      })}
    </div>
  </div>;
}

function RouteSummary({ state, nodes, color }) {
  const unlocked = nodes
    .map((node) => ({ node, rank: state.ranks[node.id] ?? 0, effect: currentEffectOf(node, state.ranks[node.id] ?? 0) }))
    .filter((item) => item.rank > 0 && item.effect?.status === "live");
  const next = nextRouteNode(state, nodes);
  const nextRank = next.node ? state.ranks[next.node.id] ?? 0 : 0;
  const nextEffect = next.node ? teamDevelopmentLevelEffect(next.node, nextRank) : null;
  const nextLabel = next.status === "actionable" ? "下一個可發展"
    : next.status === "needsPoints" ? "下一個節點（發展點不足）"
    : next.status === "locked" ? "下一個節點（先完成前置）"
    : next.status === "future" ? "下一個節點（規劃中）" : "目前路線已完成可用階段";
  return (
    <div data-testid="development-route-summary" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(190px,100%),1fr))", gap: 7, marginTop: 10 }}>
      <div style={{ background: GC.card, border: `1px solid ${color}33`, borderRadius: 9, padding: "8px 9px", minWidth: 0 }}>
        <div style={{ color, fontSize: 8.5, fontWeight: 900 }}>已解鎖效果</div>
        {unlocked.length ? unlocked.slice(0, 3).map(({ node, rank, effect }) => (
          <div key={node.id} data-development-current-effect={node.id} style={{ marginTop: 5, minWidth: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, minWidth: 0 }}>
              <span style={{ color: "#e5e7eb", fontSize: 8.5, overflowWrap: "anywhere" }}>{node.name}</span>
              <span style={{ color: GC.green, fontSize: 8, fontFamily: MONO, whiteSpace: "nowrap" }}>Lv.{rank}</span>
            </div>
            <div style={{ color: GC.green, fontSize: 8, lineHeight: 1.4, marginTop: 2 }}>{effect.text}</div>
          </div>
        )) : <div style={{ color: GC.gray, fontSize: 8.5, lineHeight: 1.45, marginTop: 5 }}>完成節點後，這裡會列出目前已啟用的支援。</div>}
      </div>
      <div data-development-next-node style={{ background: GC.card, border: `1px solid ${color}33`, borderRadius: 9, padding: "8px 9px", minWidth: 0 }}>
        <div style={{ color, fontSize: 8.5, fontWeight: 900 }}>{nextLabel}</div>
        {next.node ? <>
          <div style={{ color: "#e5e7eb", fontSize: 10, fontWeight: 900, marginTop: 5, overflowWrap: "anywhere" }}>{next.node.name}</div>
          <div style={{ color: nextEffect?.status === "live" ? GC.green : GC.gray, fontSize: 8.5, lineHeight: 1.45, marginTop: 2 }}>{nextEffect?.text ?? "完成前置條件後查看下一級效果"}</div>
          <div style={{ color: GC.gray, fontSize: 8, marginTop: 3 }}>影響：{next.node.scope}</div>
        </> : <div style={{ color: GC.gray, fontSize: 8.5, marginTop: 5 }}>目前沒有下一個可投入節點。</div>}
      </div>
    </div>
  );
}

export default function TeamDevelopmentScreen({ onBack }) {
  const rawState = useProfileStore((s) => s.teamDevelopment);
  const players = useProfileStore((s) => s.players) ?? [];
  const csHistory = useProfileStore((s) => s.csHistory) ?? [];
  const mobaHistory = useSeasonStore((s) => s.history) ?? [];
  const purchase = useProfileStore((s) => s.purchaseTeamDevelopment);
  //  TD-56：供給只由這兩個既有的單調權威決定。
  //  ⚠ 刻意訂閱**純量**再自己 useMemo——直接 `s.developmentPointsView()` 會
  //    每次 render 回一個新物件，zustand 的 getSnapshot 會判定為變更
  //    （同 TeamScreen 對 `clubProgressionView()` 的處置）。
  const clubXp = useProfileStore((s) => s.clubProgression?.xp ?? 0);
  const careerDays = useProfileStore((s) => s.meta?.days ?? 1);
  const syncPoints = useProfileStore((s) => s.syncDevelopmentPoints);
  const state = useMemo(() => sanitizeTeamDevelopment(rawState), [rawState]);
  const points = useMemo(
    () => developmentPointsViewOf(state, { clubXp, days: careerDays }),
    [state, clubXp, careerDays],
  );
  //  安全網：載入／推進日／賽後結算都會對帳，這裡只處理「萬一漏了一個寫入點」。
  //  冪等 ⇒ 正常情況下這一次呼叫什麼都不會做。
  useEffect(() => { if (typeof syncPoints === "function") syncPoints(); }, [syncPoints]);
  const effects = useMemo(() => teamDevelopmentEffects(state), [state]);
  const dataAnalysis = useMemo(() => {
    const moba = mobaAnalytics(mobaHistory);
    const growthEntries = players.reduce((sum, player) => sum + growthLogOf(player).length, 0);
    const csWins = csHistory.filter((match) => match?.winner === "us").length;
    return { moba, growthEntries, csGames: csHistory.length, csWins };
  }, [csHistory, mobaHistory, players]);
  //  Expansion v1 N1：只在解鎖時才算，未解鎖時不做任何無用工作。
  const growthPlanning = useMemo(() => growthPlanningOf(players), [players]);
  const [tab, setTab] = useState("general");
  const [confirmId, setConfirmId] = useState(null);
  //  Owner Review ④：一次只展開一張卡的細節層。用單一 id 而不是 Set——
  //  同時攤開五張卡就等於沒有做 progressive disclosure。
  const [detailId, setDetailId] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const rootRef = useRef(null);
  const tabContentRef = useRef(null);
  const pointsRef = useRef(null);
  const cat = categoryOf(tab);
  const nodes = teamDevelopmentNodesByCategory(tab);
  const confirmNode = confirmId ? teamDevelopmentNodeById(confirmId) : null;
  const currentColor = colorOf(cat);

  useGSAP(() => {
    const content = tabContentRef.current;
    if (!content) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const cards = gsap.utils.toArray("[data-development-card]", content);
    // Revertable GSAP contexts can be interrupted while React replaces the
    // cards. Establish a visible baseline before the next transition so a
    // cancelled entrance never leaves the active category transparent.
    gsap.set([content, ...cards], { autoAlpha: 1, y: 0 });
    if (reduced) {
      return;
    }
    const timeline = gsap.timeline({ defaults: { ease: "power2.out" } });
    timeline.fromTo(content, { y: 8 }, { y: 0, duration: 0.22, clearProps: "transform" })
      .fromTo(cards, { y: 10 }, { y: 0, duration: 0.26, stagger: 0.035, clearProps: "transform" }, "-=0.1");
    return () => timeline.kill();
  }, { scope: rootRef, dependencies: [tab], revertOnUpdate: true });

  useGSAP(() => {
    if (!pointsRef.current) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    gsap.fromTo(pointsRef.current, { scale: 1.16, color: GC.gold }, { scale: 1, color: GC.gold, duration: 0.3, ease: "back.out(2)", clearProps: "transform" });
  }, { scope: rootRef, dependencies: [state.availablePoints], revertOnUpdate: true });

  useGSAP(() => {
    if (!receipt?.success) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const node = rootRef.current?.querySelector(`[data-development-node-id="${receipt.nodeId}"]`);
    const crest=rootRef.current?.querySelector(`[data-development-route-node="${receipt.nodeId}"]>i`);
    const jewel=rootRef.current?.querySelector(`[data-development-route-node="${receipt.nodeId}"] .dev-pips i:nth-child(${receipt.newRank})`);
    if (!node) return;
    const timeline = gsap.timeline({ defaults: { ease: "power2.out" } });
    timeline.to(node, { boxShadow: `0 0 0 3px ${currentColor}33`, duration: 0.16 })
      .to(node, { boxShadow: "0 0 0 0 transparent", duration: 0.3 });
    if(crest) timeline.from(crest,{rotationY:135,scale:.65,ease:"back.out(1.6)",duration:.55,clearProps:"transform"},0);
    if(jewel) timeline.from(jewel,{scaleY:4,scaleX:.1,duration:.38,clearProps:"transform"},.24);
    timeline.from(".dev-confirmed",{x:-18,opacity:.3,duration:.38,clearProps:"transform,opacity"},.12);
    return () => timeline.kill();
  }, { scope: rootRef, dependencies: [state.spentPoints, receipt?.nodeId], revertOnUpdate: true });

  const confirmPurchase = () => {
    if (!confirmNode || typeof purchase !== "function") return;
    const result = purchase(confirmNode.id);
    setReceipt(result);
    if (result.success) setConfirmId(null);
  };

  return (
    <ManageFrame wide title="戰隊發展" subtitle="CLUB DEVELOPMENT" onBack={onBack}
      right={<span ref={pointsRef} style={{ background: `${GC.gold}18`, color: GC.gold, fontSize: 11, fontWeight: 900, borderRadius: 8, padding: "4px 10px", whiteSpace: "nowrap" }}>{state.availablePoints} 發展點</span>}>
      <div className="club-lab" ref={rootRef} style={{ fontFamily: FONT }}>
        <section style={{ background: `linear-gradient(135deg,${GC.card2},rgba(59,130,246,0.1))`, border: `1px solid ${GC.blueL}33`, borderRadius: 14, padding: "14px", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0, flex: "1 1 190px" }}>
              <div style={{ color: GC.blueL, fontSize: 9, fontWeight: 900, letterSpacing: "0.16em" }}>俱樂部長期方向</div>
              <div style={{ color: "white", fontSize: 20, fontWeight: 950, marginTop: 3 }}>{primaryDirection(state)}</div>
              <div style={{ color: GC.gray, fontSize: 9.5, lineHeight: 1.55, marginTop: 5 }}>把發展點投入路線，逐步解鎖訓練、賽前準備、球探與經營支援。</div>
            </div>
            <div style={{ display: "flex", gap: 14, flexShrink: 0 }}>
              <div><div style={{ color: GC.gray, fontSize: 8 }}>可用發展點</div><div style={{ color: GC.gold, fontSize: 18, fontWeight: 900, fontFamily: MONO }}>{state.availablePoints}</div></div>
              <div><div style={{ color: GC.gray, fontSize: 8 }}>已投入點數</div><div style={{ color: GC.green, fontSize: 18, fontWeight: 900, fontFamily: MONO }}>{state.spentPoints}</div></div>
            </div>
          </div>
          <NextPointHint points={points} clubLevel={clubLevelOf(clubXp)} />
          <PointSourceDetail points={points} />
          <div style={{ display: "grid", gap: 7, marginTop: 13 }}>
            {TEAM_DEVELOPMENT_CATEGORIES.map((category) => <CategoryMeter key={category.id} state={state} category={category} />)}
          </div>
          <div style={{ borderTop: `1px solid ${GC.line}`, marginTop: 13, paddingTop: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: "#e5e7eb", fontSize: 10, fontWeight: 900 }}>發展路線・{cat.zh}</span>
              <span style={{ color: GC.gray, fontSize: 8.5 }}>由基礎走向專精</span>
            </div>
        <div className="dev-tabs" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 3, marginBottom: 10 }}>
          {TEAM_DEVELOPMENT_CATEGORIES.map((item) => {
            const active = tab === item.id;
            const color = colorOf(item);
            return <button key={item.id} aria-pressed={active} data-testid={`development-tab-${item.id}`} onClick={() => { setTab(item.id); setConfirmId(null); setReceipt(null); }}
              style={{ flex: "1 0 78px", border: `1px solid ${active ? color : GC.line}`, borderRadius: 9, padding: "8px", background: active ? `${color}1c` : GC.card, color: active ? color : GC.gray, cursor: "pointer", fontSize: 11, fontWeight: 900, fontFamily: FONT }}>
              {item.zh}
            </button>;
          })}
        </div>

            <DevelopmentRoute state={state} nodes={nodes} color={currentColor} receipt={receipt}
              onInspect={id=>{
                setDetailId(id);
                const card=rootRef.current?.querySelector(`[data-development-node-id="${id}"]`);
                card?.focus({preventScroll:true});
                card?.scrollIntoView({block:'center'});
              }}/>
            <RouteSummary state={state} nodes={nodes} color={currentColor} />
          </div>
        </section>

        {effects.unlocks.growthPlanning && <GrowthPlanningPanel data={growthPlanning} />}

        {effects.unlocks.dataAnalysis && (
          <section data-testid="team-development-data-analysis" style={{ background: GC.card, border: `1px solid ${GC.green}44`, borderRadius: 12, padding: "11px 12px", marginBottom: 10 }}>
            <div style={{ color: GC.green, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em" }}>數據分析摘要</div>
            <div style={{ color: GC.gray, fontSize: 9, lineHeight: 1.5, marginTop: 3 }}>資料直接來自既有戰績與成長紀錄，協助安排下一步培養。</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 7, marginTop: 9 }}>
              <div style={{ background: GC.card2, borderRadius: 8, padding: "7px 8px" }}><div style={{ color: GC.gray, fontSize: 8 }}>MOBA 已記錄場次</div><div style={{ color: "white", fontSize: 15, fontWeight: 900, fontFamily: MONO }}>{dataAnalysis.moba.games}</div><div style={{ color: GC.gray, fontSize: 8 }}>場均擊殺 {dataAnalysis.moba.avgKills.toFixed(1)}</div></div>
              <div style={{ background: GC.card2, borderRadius: 8, padding: "7px 8px" }}><div style={{ color: GC.gray, fontSize: 8 }}>CS 訓練賽</div><div style={{ color: "white", fontSize: 15, fontWeight: 900, fontFamily: MONO }}>{dataAnalysis.csGames}</div><div style={{ color: GC.gray, fontSize: 8 }}>勝場 {dataAnalysis.csWins}</div></div>
              <div style={{ background: GC.card2, borderRadius: 8, padding: "7px 8px", gridColumn: "1 / -1" }}><div style={{ color: GC.gray, fontSize: 8 }}>選手成長紀錄</div><div style={{ color: "white", fontSize: 15, fontWeight: 900, fontFamily: MONO }}>{dataAnalysis.growthEntries}</div><div style={{ color: GC.gray, fontSize: 8 }}>所有選手成長帳簿合計</div></div>
            </div>
          </section>
        )}

        <div ref={tabContentRef}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
            <div style={{ color: currentColor, fontSize: 12, fontWeight: 900 }}>{cat.zh}</div>
            <div style={{ color: GC.gray, fontSize: 9, textAlign: "right" }}>{cat.description}</div>
          </div>

          {receipt && (
            <div role="status" className={receipt.success?"dev-confirmed":undefined} style={{ background: receipt.success ? `${GC.green}12` : `${GC.red}12`, border: `1px solid ${(receipt.success ? GC.green : GC.red)}44`, borderRadius: 9, padding: "8px 10px", color: receipt.success ? GC.green : GC.red, fontSize: 10, fontWeight: 800, marginBottom: 8 }}>
              {receipt.success ? `已完成「${teamDevelopmentNodeById(receipt.nodeId)?.name ?? "發展節點"}」Lv.${receipt.newRank}` : receipt.failureReason}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(260px,100%),1fr))", gap: 9 }}>
            {nodes.map((node) => {
              const rank = state.ranks[node.id] ?? 0;
              const { key: statusKey, reason: blockedWhy } = nodeStatus(state, node);
              const status = STATUS[statusKey];
              const selected = confirmId === node.id;
              const currentEffect = currentEffectOf(node, rank);
              const nextEffect = teamDevelopmentLevelEffect(node, rank);
              const c = currentColor;
              const canPurchase = typeof purchase === "function" && (statusKey === "available" || statusKey === "upgrade");
              const detailOpen = detailId === node.id;
              return (
                <article tabIndex={-1} key={node.id} data-development-card data-development-node-id={node.id} style={{ background: selected ? GC.card2 : GC.card, border: `1px solid ${selected ? c : status.color + "55"}`, borderRadius: 12, padding: "11px 12px", minWidth: 0, boxShadow: "0 0 0 0 transparent" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <div style={{ color: "white", fontSize: 12, fontWeight: 900, overflowWrap: "break-word" }}>{node.name}</div>
                        <span style={{ color: c, fontSize: 7.5, fontWeight: 900, border: `1px solid ${c}55`, borderRadius: 4, padding: "2px 5px" }}>{TIER_LABEL[node.tier]}</span>
                      </div>
                    </div>
                    <span style={{ color: status.color, border: `1px solid ${status.color}55`, borderRadius: 5, padding: "2px 5px", fontSize: 8, fontWeight: 900, flexShrink: 0, whiteSpace: "nowrap" }}>{status.label}</span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 8 }}>
                    <span style={{ color: "#e5e7eb", fontSize: 10, fontFamily: MONO, whiteSpace: "nowrap" }}>Lv.{rank} / {node.maxRank}</span>
                    <div data-development-progress-fill style={{ flex: 1, transformOrigin: "left center" }}><ProgressCells rank={rank} color={c} /></div>
                  </div>

                  {/*  ── 主卡只留「玩家現在需要知道的」（Owner Review ④）──────────────
                       核心效果一行 ＋ 不能投入的原因 ＋ 每級點數 ＋ 主要行動。
                       敘述／已解鎖效果／影響範圍／前置清單／下一級狀態全部移到細節層
                       （`ESMO_UIUX設計原則.md` §1 §3）。
                       ⚠ 資訊沒有被刪掉，只是換了層級——展開就看得到。 */}
                  <div data-development-next-effect={node.id}
                    style={{ color: nextEffect?.status === "live" ? "#e5e7eb" : GC.gray, fontSize: 9.5, lineHeight: 1.45, marginTop: 8 }}>
                    {nextEffect ? nextEffect.text : "已完成全部階段"}
                  </div>

                  {/*  為什麼不能投入。⚠ 這句話直接來自 domain 的資格判定，畫面不自己組——
                       「需先完成「訓練流程優化」」與「需要 1 點發展點」是兩件事，
                       合成一個「待解鎖」正是 Owner Review 發現 ② 的問題。 */}
                  {blockedWhy && <div data-development-blocked-reason={node.id}
                    style={{ color: statusKey === "needsPoints" ? GC.gold : GC.gray, fontSize: 8.5, lineHeight: 1.4, marginTop: 6 }}>{blockedWhy}</div>}
                  <div data-development-cta-row style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                      <span style={{ color: GC.gray, fontSize: 8.5, whiteSpace: "nowrap" }}>每級 {node.costPerRank} 點</span>
                      <button data-development-cta data-testid={`development-detail-toggle-${node.id}`}
                        type="button" aria-expanded={detailOpen}
                        onClick={() => setDetailId(detailOpen ? null : node.id)}
                        style={{ background: "transparent", border: "none", color: GC.gray, fontSize: 8.5, fontWeight: 900, cursor: "pointer", padding: 0, fontFamily: FONT, whiteSpace: "nowrap" }}>
                        {detailOpen ? "▾ 收起細節" : "▸ 細節"}
                      </button>
                    </div>
                    {/*  ⚠ 手機的觸控高度由下面的 <style> 補到 44px（`data-development-cta`），
                         不在這裡寫死尺寸——桌機用滑鼠，不需要把按鈕做大。 */}
                    {canPurchase && <button data-development-cta data-testid={`development-cta-${node.id}`}
                      onClick={() => setConfirmId(selected ? null : node.id)}
                      style={{ background: `${c}1c`, border: `1px solid ${c}66`, borderRadius: 7, color: c, padding: "5px 9px", fontSize: 9, fontWeight: 900, cursor: "pointer", fontFamily: FONT, whiteSpace: "nowrap" }}>{selected ? "收起" : "投入發展點"}</button>}
                  </div>

                  {/*  細節層：主卡搬下來的四件事。**不是新資訊**，是同一份資訊換了層級。 */}
                  {detailOpen && (
                    <div data-testid={`development-detail-${node.id}`}
                      style={{ background: GC.card2, borderRadius: 9, padding: "8px 10px", marginTop: 7, display: "grid", gap: 5 }}>
                      <div style={{ color: GC.gray, fontSize: 9, lineHeight: 1.55 }}>{node.description}</div>
                      {currentEffect?.status === "live" && (
                        <div data-development-current-effect={node.id} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                          <span style={{ color: GC.gray, fontSize: 8.5, whiteSpace: "nowrap" }}>已解鎖效果</span>
                          <span style={{ color: GC.green, fontSize: 8.5, textAlign: "right" }}>{currentEffect.text}</span>
                        </div>
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                        <span style={{ color: GC.gray, fontSize: 8.5, whiteSpace: "nowrap" }}>影響範圍</span>
                        <span style={{ color: c, fontSize: 8.5, fontWeight: 900, textAlign: "right" }}>{node.scope}</span>
                      </div>
                      {node.prerequisites.length > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                          <span style={{ color: GC.gray, fontSize: 8.5, whiteSpace: "nowrap" }}>前置</span>
                          <span style={{ color: "#e5e7eb", fontSize: 8.5, textAlign: "right" }}>{node.prerequisites.map((pre) => teamDevelopmentNodeById(pre.nodeId)?.name+" Lv."+pre.minRank).join("、")}</span>
                        </div>
                      )}
                      {nextEffect && (
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                          <span style={{ color: GC.gray, fontSize: 8.5, whiteSpace: "nowrap" }}>下一級狀態</span>
                          {/*  ⚠ 這個旗標講的是「這一級的效果**已經做出來了**」，不是「你現在買得起」。
                              原本寫「目前可生效」，在同時標示「待解鎖」的卡片上會直接打架
                              （TD-56 Owner Review 發現 ②）。 */}
                          <span style={{ color: nextEffect.status === "live" ? GC.green : GC.gray, fontSize: 8.5, fontWeight: 800, textAlign: "right" }}>{nextEffect.status === "live" ? "投入後生效" : "尚未開放"}</span>
                        </div>
                      )}
                    </div>
                  )}
                  {selected && canPurchase && (
                    <div style={{ marginTop: 8, borderTop: `1px solid ${c}33`, paddingTop: 8 }}>
                      <div style={{ color: "#e5e7eb", fontSize: 10, fontWeight: 800, marginBottom: 6 }}>確認投入 {node.costPerRank} 點，解鎖下一級效果？</div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={confirmPurchase} style={{ background: c, border: "none", borderRadius: 7, color: "#0a0b0f", padding: "6px 11px", fontSize: 9, fontWeight: 900, cursor: "pointer", fontFamily: FONT }}>確認升級</button>
                        <button onClick={() => setConfirmId(null)} style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${GC.line}`, borderRadius: 7, color: GC.gray, padding: "6px 11px", fontSize: 9, fontWeight: 800, cursor: "pointer", fontFamily: FONT }}>取消</button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
        {/* ⚠ 這是規則不是狀態，而且 8.5px 的灰字對比也太低。
            玩家在這裡要做的決定是「投哪一條」，不是先讀完計算方式。 */}
        <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 10 }}>
          <InfoHint title="發展說明" icon="help" text="發展說明" testid="teamdev-rules" tone={GC.blueL}>
            <p><b>發展點只用在俱樂部路線</b><br />
              它跟選手訓練、個人特質是<b>分開</b>的兩件事——把點投在這裡不會消耗訓練資源，
              反過來練選手也不會扣發展點。</p>
            <p><b>投下去就固定了</b><br />
              已經投入的節點會留著，重複點同一個節點不會再扣一次點。</p>
            <p><b>解鎖的是支援，不是數值</b><br />
              路線給的是訓練、賽前準備、球探與經營方面的支援。
              它讓你多一些能做的事，不是直接把選手變強。</p>
          </InfoHint>
        </div>
        {/*  ⚠ 手機 CTA 觸控目標（Owner Review 發現 ⑤）：實測原本只有 61×23px。
             這裡只長**觸控高度**（min-height + 垂直 padding 歸零），視覺上仍是同一顆按鈕；
             多出來的高度用同一段規則把該列的 margin-top 收回去 ⇒ 卡片不會明顯變高，
             文字也不重排。桌機用滑鼠，不套這條。 */}
        <style>{`[data-development-card]{will-change:transform,opacity}[data-development-progress-fill]{will-change:transform}@media(max-width:430px){[data-development-card]{padding:10px!important}[data-development-card] button{padding-left:7px!important;padding-right:7px!important}[data-development-cta]{min-height:44px!important;min-width:44px!important;padding-top:0!important;padding-bottom:0!important}[data-development-cta-row]{margin-top:1px!important;margin-bottom:-6px!important}}@media(prefers-reduced-motion:reduce){[data-development-card],[data-development-progress-fill]{transition:none!important;animation:none!important}}`}</style>
      </div>
    </ManageFrame>
  );
}
