import { Stage, VenueArt, cue } from "./CsField.jsx";
// ============================================================================
//  screens/fps/CsPrepScreen.jsx — CS 賽前準備（Sprint23 → 集中驗收修正包）
//
//  Legacy 規格：EsportsGame.jsx MatchPrep({mode:"fps"})（line 7026-）。
//  與 Legacy 的差異（誠實）：
//    · 「📅 賽程」分頁需要 AI_TEAMS 對手聯賽領域（主幹尚無）→ 未做。
//    · 歷史分頁改讀 profileStore.csHistory（CsMatchResult.v1 真實紀錄）。
//
//  ── 集中驗收修正（項目四）────────────────────────────────────────────────
//  改用與 MOBA **同一個** `MatchPrepFrame` ＋ `SquadSeatRow`。
//
//  修掉的具體問題：舊版把 `starters` 用 `.filter(Boolean)` 濾過再 map，
//  **缺人的席位整列消失**——五席缺三人時畫面只剩兩列，加一個大紅框說
//  「未通過驗證」，玩家看不出是哪一席缺人、也沒有地方可以指派。
//  現在五個席位一定都在，缺員該席標紅並顯示「未指派」，右側有 🔁 可直接指派。
//
//  Architecture：資料全部來自 profileStore.players + playerModel（無第二套資料）。
//  流程沿用既有 validateSquad / MatchEntryRequest / MatchmakingTicket / MatchRoom。
// ============================================================================
import React, { useEffect, useState } from "react";
import CsReplayEntry from "./CsReplayEntry.jsx";
import { useProfileStore } from "../../platform/profileStore.js";
import { CS_SEATS } from "../../platform/contracts/matchSquad.js";
import MatchPrepFrame, { SquadSeatRow } from "../common/MatchPrepFrame.jsx";
import { calcPower, bestPositions, personalityById } from "../../data/playerModel.js";
import { fpsRolePresentation } from "../../battle/fps/fpsRoster.js";
import PlayerFace from "../../ui/PlayerFace.jsx";
import { GC } from "../../ui/theme.js";
import { ARCHIVED_SUMMARY, ARCHIVED_SUMMARY_TEXT } from "../../platform/persistence/saveSlim.js";
import { CS_MAPS } from "../../battle/fps/csPrepData.js";
import { preloadFpsMajorMapImages } from "../../battle/fps/presentation/fpsMajorMapAssets.js";
import { preloadFpsCharacterAssets } from "../../battle/fps/presentation/FpsCharacterRenderer.js";

const ACC = "#fb923c"; // Legacy CS 主色
const COND_C = { "精神飽滿": GC.green, "正常": "#d4d4d8", "疲勞": GC.gold, "低潮": GC.red };
const MONO = "'Courier New',monospace";

//  五個 CS 席位的呈現差異（**只允許到這裡為止**：名稱、圖示、色彩）
const SEAT_STYLE = {
  f1: { code: "1", emoji: "👤", color: ACC },
  f2: { code: "2", emoji: "👤", color: ACC },
  f3: { code: "3", emoji: "👤", color: ACC },
  f4: { code: "4", emoji: "👤", color: ACC },
  f5: { code: "5", emoji: "👤", color: ACC },
};

/** 指派先發（與 MOBA 的 BenchSheet 同一個 store action，不另建流程）。 */
function CsBenchSheet({ seat, players, lineup, onClose }) {
  const setCsSeat = useProfileStore((s) => s.setCsSeat);
  const list = (players ?? []).filter((p) => p && typeof p.id === "string");
  const want = "彈性配置，不限定位";
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 45 }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)" }} />
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, maxHeight: "76%", overflowY: "auto", borderRadius: "24px 24px 0 0", background: "#16131c", border: "1px solid rgba(255,255,255,0.08)", borderBottom: "none", boxShadow: "0 -8px 60px rgba(0,0,0,0.8)", paddingBottom: 22 }}>
        <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 4px" }}><div style={{ width: 36, height: 4, borderRadius: 99, background: "rgba(255,255,255,0.12)" }} /></div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 18px 12px" }}>
          <div>
            <div style={{ color: "white", fontSize: 15, fontWeight: 900 }}>指派先發 · {SEAT_STYLE[seat]?.code}</div>
            <div style={{ color: "#52525b", fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", marginTop: 2 }}>{want} · 出賽選手 {SEAT_STYLE[seat]?.code}</div>
          </div>
          <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: "50%", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer", color: GC.gray, fontSize: 13 }}>✕</button>
        </div>
        <div style={{ padding: "0 14px", display: "flex", flexDirection: "column", gap: 6 }}>
          {list.map((p) => {
            const at = CS_SEATS.find((x) => lineup?.[x] === p.id) ?? null;
            const isHere = at === seat;
            return (
              <button key={p.id} onClick={() => { setCsSeat(seat, p.id); onClose(); }} disabled={isHere}
                style={{
                  display: "flex", alignItems: "center", gap: 9, textAlign: "left", width: "100%",
                  background: isHere ? "rgba(52,211,153,0.10)" : "rgba(255,255,255,0.04)",
                  border: `1px solid ${isHere ? "rgba(52,211,153,0.35)" : "rgba(255,255,255,0.07)"}`,
                  borderRadius: 10, padding: "9px 11px", cursor: isHere ? "default" : "pointer",
                }}>
                <div style={{ width: 30, height: 30, borderRadius: "50%", overflow: "hidden", flexShrink: 0 }}><PlayerFace player={p} size={30} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 900, color: "#e5e7eb", fontFamily: MONO }}>
                    {p.name}
                    <span style={{ marginLeft: 5, fontSize: 9, fontWeight: 800, color: "#93c5fd", background: "rgba(59,130,246,0.14)", borderRadius: 5, padding: "1px 5px", fontFamily: "system-ui" }}>Lv.{p.lv ?? 1}</span>
                  </div>
                  <div style={{ fontSize: 9.5, color: "rgba(255,255,255,0.45)" }}>
                    {(() => { const roleView = fpsRolePresentation(p); return <>最擅長：{roleView.bestLabel} · CS 戰力 {calcPower(p, "fps")}{roleView.taskLabel && <span style={{ color: ACC }}> · 本場定位：{roleView.taskLabel}</span>}</>; })()}
                    {at && at !== seat && <span style={{ color: "#fbbf24" }}> · 目前 {SEAT_STYLE[at]?.code}（點擊將互換）</span>}
                  </div>
                </div>
                <span style={{ fontSize: 10, fontWeight: 800, color: isHere ? GC.green : GC.gray, flexShrink: 0 }}>{isHere ? "先發中" : "指派"}</span>
              </button>
            );
          })}
          {!list.length && <div style={{ color: GC.gray, fontSize: 11, padding: "12px 4px" }}>名單為空。</div>}
        </div>
      </div>
    </div>
  );
}

//  UI-3：CS 賽季的責任（開季／今日賽程出戰／賽事中心導航）已經搬到
//  `CsCompetitionHubScreen`（首頁「賽事」→ CS 分頁）。M2 當初就把這個區塊
//  標成「暫用入口…完整的 CS 賽事頁上線之後應該被它取代，而不是兩個入口並存」，
//  這裡執行的就是那句話。本檔回歸單場 CS 賽前責任：陣容、戰力、歷史。

export default function CsPrepScreen({ onNext, onBack, onReturnToHub = null, onReport = null }) {
  //  hotfix/cs-loading-rest-ux：一進 CS 賽前就開始下載 rigged 角色（9.2 MB），
  //  和選陣容／選圖／戰術並行；Loading 畫面再等它就緒才進 Battle。重複呼叫不會重複下載。
  useEffect(() => { preloadFpsCharacterAssets(); preloadFpsMajorMapImages(); }, []);
  const players = useProfileStore((s) => s.players) ?? [];
  const csHistory = useProfileStore((s) => s.csHistory) ?? [];
  const csLineup = useProfileStore((s) => s.csLineup);
  const autoFillLineup = useProfileStore((s) => s.autoFillLineup);
  const mapPreferences = useProfileStore((s) => s.csMapPreferences);
  const fixtureId = useProfileStore((s) => s.matchmaking?.fixtureAssignment?.origin?.fixtureId ?? null);
  const setCsAcceptedMapPool = useProfileStore((s) => s.setCsAcceptedMapPool);
  const setCsPracticeMap = useProfileStore((s) => s.setCsPracticeMap);
  const [tab, setTab] = useState("prep");
  const [bench, setBench] = useState(null);

  const byId = new Map(players.map((p) => [p.id, p]));
  const seated = CS_SEATS.map((seat) => byId.get(csLineup?.[seat])).filter(Boolean);
  const myPow = seated.length ? Math.round(seated.reduce((t, p) => t + calcPower(p, "fps"), 0) / seated.length) : 0;
  const acceptedPool = mapPreferences?.acceptedPool ?? CS_MAPS.map((map) => map.key);
  const practiceMapKey = mapPreferences?.practiceMapKey ?? "mirage";

  const toggleAcceptedMap = (mapKey) => {
    const next = acceptedPool.includes(mapKey)
      ? acceptedPool.filter((key) => key !== mapKey)
      : [...acceptedPool, mapKey];
    if (next.length) setCsAcceptedMapPool(next);
  };

  //  ⚠ 五個席位一定都算進來（**不 filter**）——缺員要看得見是哪一席。
  const seats = CS_SEATS.map((seat) => {
    const st = SEAT_STYLE[seat];
    const p = byId.get(csLineup?.[seat]) ?? null;
    const pow = p ? calcPower(p, "fps") : null;
    const cond = p?.condition || "正常";
    const cc = COND_C[cond] || "#d4d4d8";
    const pers = p ? personalityById(p.personality) : null;
    return (
      <SquadSeatRow
        key={seat}
        code={st.code} label={`出賽選手 ${st.code}`} emoji={st.emoji} color={st.color}
        seated={!!p} playerName={p?.name} playerLv={p?.lv}
        onSwap={() => setBench(seat)}
        avatar={p ? (
          <div style={{ width: 34, height: 34, borderRadius: "50%", overflow: "hidden", border: `2px solid ${cc}`, flexShrink: 0 }}><PlayerFace player={p} size={30} /></div>
        ) : null}
        subLine={p ? (
          <div style={{ display: "flex", gap: 5, marginTop: 2, flexWrap: "wrap", minWidth: 0 }}>
            {(() => { const roleView = fpsRolePresentation(p); return <>
              <span style={{ background: `${ACC}22`, color: ACC, fontSize: 8, fontWeight: 700, borderRadius: 4, padding: "1px 5px", whiteSpace: "nowrap" }}>最擅長：{roleView.bestLabel}</span>
              <span style={{ color: GC.gray, fontSize: 8, whiteSpace: "nowrap" }}>適配 {roleView.bestFit}</span>
              {roleView.secondaryLabel && <span data-testid="cs-secondary-role-fit" style={{ color: GC.gray, fontSize: 8 }}>次要：{roleView.secondaryLabel} {roleView.secondaryFit}</span>}
              {roleView.taskLabel && <span style={{ background: "rgba(251,191,36,0.14)", color: GC.gold, fontSize: 8, fontWeight: 700, borderRadius: 4, padding: "1px 5px", whiteSpace: "nowrap" }}>本場定位：{roleView.taskLabel}</span>}
            </>; })()}
            <span style={{ color: cc, fontSize: 8, whiteSpace: "nowrap" }}>{cond}</span>
            {pers && <span style={{ fontSize: 8 }}>{pers.emoji}</span>}
          </div>
        ) : null}
        right={(
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div style={{ color: ACC, fontSize: 16, fontWeight: 900 }}>{pow ?? "—"}</div>
            <div style={{ color: GC.gray, fontSize: 7 }}>戰力</div>
          </div>
        )}
      />
    );
  });

  if (tab === "history") {
    return (
      <div className="cs-desk cs-archive" style={{height:"100%",overflow:"auto"}}>
        <div className="cs-sheet">
          <Stage step="H" title="戰隊歷史" />
          <CsTabs tab={tab} setTab={setTab} onBack={onBack} />
          {csHistory.length === 0 ? (
            <div style={{ textAlign: "center", color: GC.gray, fontSize: 12, padding: "40px 0" }}>尚無 CS 對戰紀錄<br /><span style={{ fontSize: 10 }}>一般對戰或正式賽結束後，可在此開啟戰報。快速練習不列入紀錄。</span></div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {csHistory.map((h) => {
                const win = h.winner === "us";
                return (
                  <div key={h.matchId} className="cs-entry" data-entrance="" style={{ display: "flex", alignItems: "center", gap: 10, background: GC.card, borderRadius: 11, padding: "11px 13px", borderLeft: `3px solid ${win ? GC.green : GC.red}`, minWidth: 0 }}>
                    {CS_MAPS.some(m=>m.key===h.mapId) && <span className="cs-history-image">
                      <VenueArt mapKey={h.mapId} original={!!h.mapIdentity || ["major.v3","major.v4","major.v5"].includes(h.sceneVersion)}/>
                    </span>}
                    <span style={{ color: win ? GC.green : GC.red, fontSize: 14, fontWeight: 900 }}>{win ? "勝" : "負"}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: "white", fontSize: 12, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.mapName ?? h.mapId} <span style={{ color: GC.gray, fontWeight: 600, fontFamily: "monospace" }}>{h.ourScore}:{h.enemyScore}</span></div>
                      <div style={{ color: GC.gray, fontSize: 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.tacticName ?? "—"}{h.mvp ? ` · MVP ${h.mvp.playerName}` : ""}</div>
                      {/* BP-9 P0-B：最近 5 場以外只留摘要（比分、地圖、結果、主要選手數據）。 */}
                      {h.archived === ARCHIVED_SUMMARY && <div data-testid="cs-history-archived" style={{ color: "#93a4c3", fontSize: 8 }}>{ARCHIVED_SUMMARY_TEXT}</div>}
                    </div>
                    <span style={{ color: GC.gold, fontSize: 10, whiteSpace: "nowrap" }}>{Number.isFinite(h.rewards?.money) ? `$${(h.rewards.money/10000).toFixed(1)}萬` : "—"}</span>
                    {onReport && <button data-testid="cs-history-open-report" data-match-id={h.matchId} onClick={()=>onReport(h)} style={{minHeight:44,flexShrink:0,border:`1px solid ${GC.line}`,borderRadius:8,background:GC.card2,color:GC.gold,padding:'6px 10px',cursor:'pointer'}}>戰報</button>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="cs-prep" style={{ position: "relative", height: "100%", overflow: "hidden" }}>
      <MatchPrepFrame
        mode="cs" title="CS 賽前準備" subtitle="五人陣容 · 地圖偏好"
        icon={<b style={{color:ACC,fontStyle:"italic"}}>CS</b>} accent={ACC}
        onBack={onBack} onEnterBattle={onNext}
        onAutoFill={() => autoFillLineup("cs")}
        aboveSeats={(
          <>
            <Stage step="01" title="出戰" />
            {/*  BP-1：從賽事中心來排先發的玩家，要看得到怎麼回去。這一頁的主按鈕是一般對戰，不是今天的賽程。 */}
            {onReturnToHub && (
              <div data-testid="cs-prep-from-hub" style={{ marginBottom: 12, padding: "9px 10px", borderRadius: 10, background: `${ACC}14`, border: `1px solid ${ACC}55` }}>
                <div style={{ color: GC.gray, fontSize: 10.5, lineHeight: 1.6, marginBottom: 8 }}>
                  排好五人先發後，回賽事中心出戰今日聯賽賽程。下面的配對按鈕是一般對戰，不是今天的賽程。
                </div>
                <button data-testid="cs-prep-return-hub" onClick={onReturnToHub} style={{ width: "100%", minHeight: 44, borderRadius: 9, border: `1px solid ${ACC}`, background: "transparent", color: ACC, fontSize: 12, fontWeight: 900, cursor: "pointer" }}>
                  返回賽事中心
                </button>
              </div>
            )}
            <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
              {[{ k: "prep", l: "⚙️ 出戰" }, { k: "history", l: "📜 歷史" }].map((t) => (
                <button className="cs-prep-tab" aria-pressed={tab===t.k} key={t.k} onClick={() => {cue();setTab(t.k);}} style={{ flex: 1, padding: "8px", borderRadius: 9, border: "none", cursor: "pointer", background: tab === t.k ? ACC : GC.card, color: tab === t.k ? "#fff" : GC.gray, fontSize: 11, fontWeight: 700 }}>{t.l}</button>
              ))}
              <CsReplayEntry />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 6, minWidth: 0 }}>
              <span style={{ color: GC.gray, fontSize: 11, fontWeight: 700 }}>出戰陣容（5 人）</span>
              <span style={{ color: ACC, fontSize: 13, fontWeight: 900, whiteSpace: "nowrap" }}>隊伍戰力 {myPow}</span>
            </div>
            <div data-testid="cs-flexible-lineup" style={{ color: GC.gray, fontSize: 10, lineHeight: 1.6, marginBottom: 8 }}>自由搭配五人，職業不需各一人。主要／次要定位適性供戰術配置參考。</div>
            {fixtureId ? (
              <div data-testid="cs-official-veto-notice" style={{ marginBottom: 10, padding: "9px 10px", borderRadius: 10, background: `${ACC}12`, border: `1px solid ${ACC}44`, color: "#fed7aa", fontSize: 9.5, lineHeight: 1.6 }}>
                <strong style={{ color: ACC }}>正式賽事 Map Veto</strong><br />
                雙方確認後，依本場 BO1／BO3 賽制輪流禁選地圖。
              </div>
            ) : (
              <div data-testid="cs-map-preferences" style={{ marginBottom: 10, padding: 10, borderRadius: 11, background: "rgba(255,255,255,0.035)", border: `1px solid ${GC.line}` }}>
                <div style={{ color: "#e5e7eb", fontSize: 10, fontWeight: 900, marginBottom: 6 }}>一般對戰 · 經典地圖池</div>
                <div style={{ color: GC.gray, fontSize: 8.5, marginBottom: 7 }}>配對從雙方交集決定 · 已選 {acceptedPool.length} 張（至少一張）</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 6, marginBottom: 10 }}>
                  {CS_MAPS.map((map) => {
                    const active = acceptedPool.includes(map.key);
                    return (
                      <button key={`pool-${map.key}`} type="button" data-testid={`cs-map-pool-${map.key}`} aria-pressed={active} disabled={active && acceptedPool.length === 1} onClick={() => {cue(); toggleAcceptedMap(map.key);}}
                        style={{ minWidth: 0, padding: "7px 4px", borderRadius: 8, border: `1px solid ${active ? ACC : GC.line}`, background: active ? `${ACC}20` : "rgba(255,255,255,0.025)", color: active ? "#fed7aa" : GC.gray, fontSize: 9, fontWeight: 800, cursor: "pointer" }}>
                        <VenueArt mapKey={map.key}/>{active ? "✓ " : ""}{map.name}
                      </button>
                    );
                  })}
                </div>
                <div style={{ color: "#e5e7eb", fontSize: 10, fontWeight: 900, marginBottom: 6 }}>快速練習 · 確認時可改用原創場地</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 6 }}>
                  {CS_MAPS.map((map) => {
                    const active = practiceMapKey === map.key;
                    return (
                      <button key={`practice-${map.key}`} type="button" data-testid={`cs-practice-map-${map.key}`} aria-pressed={active} onClick={() => {cue(); setCsPracticeMap(map.key);}}
                        style={{ minWidth: 0, padding: "7px 4px", borderRadius: 8, border: `1px solid ${active ? GC.green : GC.line}`, background: active ? "rgba(52,211,153,0.12)" : "rgba(255,255,255,0.025)", color: active ? "#a7f3d0" : GC.gray, fontSize: 9, fontWeight: 800, cursor: "pointer" }}>
                        {active ? "● " : "○ "}{map.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
        seats={seats}
        belowSeats={(
          <div style={{ color: GC.gray, fontSize: 9, marginTop: 4, marginBottom: 8, lineHeight: 1.7 }}>
            右側數字為 CS 戰力。點選 🔁 更換先發，陣容會自動儲存。
          </div>
        )}
      />
      {bench && <CsBenchSheet seat={bench} players={players} lineup={csLineup} onClose={() => setBench(null)} />}
    </div>
  );
}

/** 歷史分頁的頁首（與出戰分頁同一組分頁鈕）。 */
function CsTabs({ tab, setTab, onBack }) {
  return (
    <>
      <div className="cs-title">
        <button aria-label="返回" onClick={onBack}>←</button>
        <h2>對戰歷史</h2>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {[{ k: "prep", l: "⚙️ 出戰" }, { k: "history", l: "📜 歷史" }].map((t) => (
          <button className="cs-prep-tab" aria-pressed={tab===t.k} key={t.k} onClick={() => {cue();setTab(t.k);}} style={{ flex: 1, padding: "8px", borderRadius: 9, border: "none", cursor: "pointer", background: tab === t.k ? ACC : GC.card, color: tab === t.k ? "#fff" : GC.gray, fontSize: 11, fontWeight: 700 }}>{t.l}</button>
        ))}
        <CsReplayEntry />
      </div>
    </>
  );
}
