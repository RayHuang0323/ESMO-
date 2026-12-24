import SeasonRail from '../competition/SeasonRail.jsx';
import "./csPremium.css";
import React, { useState } from "react";
import { useProfileStore } from "../../platform/profileStore.js";
import { GC, FONT, MONO } from "../../ui/theme.js";
import { recapStyles, csRecapStyles, recapCssText } from "../manage/seasonRecap/recapStyles.js";
//  UI-4B：Competition 區域共用外框
import CompetitionFrame from "../competition/CompetitionFrame.jsx";
import CsRecapBracket from "../manage/seasonRecap/CsRecapBracket.jsx";
//  UI-4A：與 MOBA 共用的純呈現元件（不算任何數字，見各檔檔頭）
import StageBar from "../competition/StageBar.jsx";
import StandingsTable from "../competition/StandingsTable.jsx";
import { FixtureRow } from "../competition/FixtureList.jsx";

// ============================================================================
//  CsCompetitionHubScreen — CS 賽事中心（CS Season M4-C）
//
//  ── 這一頁要回答的六個問題 ────────────────────────────────────────────────
//  賽季**進行中**玩家看不到自己在哪裡：M4-B 的成績單只在封存後出現。
//  這一頁補的就是那段空白：目前排名、在不在晉級線內、下一場打誰、
//  Major 產生了沒、對戰表打到哪、整季走到哪一段。
//
//  ── UI-3：這裡現在是 CS 賽季的**主入口** ─────────────────────────────────
//  M4-C 時本檔是全唯讀的，開季與出戰住在 CS 賽前頁的 `CsLeagueFixtureEntry`。
//  那個安排讓玩家得先點「CS 練習賽」才找得到「CS 官方聯賽」——點「賽事」永遠
//  看不到 CS 賽季。UI-3 把那兩個責任搬到這裡，CS 賽前頁回歸單場賽前責任。
//
//  本檔現在**只有三個 action**，而且都必須是玩家按下去才發生：
//    · `ensureCompetitionSeason("cs")`  開季（⚠ 只在 onClick，見下）
//    · `startFixtureMatch(fixtureId)`   今日賽程出戰 → 交還既有 CS 賽前流程
//    · `resumeMatchSession()`           返回進行中的那一場
//
//  ⚠ **開季永遠不得自動發生。** 這一支真的會建出一整季 CS 聯賽，所以它
//    只能掛在 onClick 上——本檔沒有、也不得有任何呼叫它的 `useEffect`。
//    單純查看賽事中心必須什麼都不改變。（`check_cs_season_contract` 守著）
//
//  ⚠ **本檔不承擔單場設定。** 選圖、戰術、陣容仍然是 CS 賽前流程的事：
//    出戰只做「簽指派單」然後把玩家交回 `csPrep → csMap → csTactic → battle`，
//    沒有第二條 MatchSession／Battle pipeline。
//
//  ── ⚠ 不建立第二套計算 ───────────────────────────────────────────────────
//  排名／勝敗／積分  ← `view.standings`（`computeStandings` 的輸出）
//  晉級線與名單      ← `view.csMajorLine`（`csMajorQualifiers`，與 Major 真正
//                       產生時同一支）
//  對戰表            ← `view.csMajor` ＋ **重用 M4-B 的 `CsRecapBracket`**
//  階段              ← `view.csStage`（既有判定推導）
//  本檔只做排版與文案。
//
//  ── 版面 ────────────────────────────────────────────────────────────────
//  約七成沿用 Recap 的 token（section / row / label / value / quiet）；
//  CS 特色集中在兩處：**階段條**與**積分榜上的晉級線**——兩者都是
//  賽事轉播才有的資訊裝置，而且各自編碼了真實規則（賽季結構、晉級名額）。
// ============================================================================

const ACC = "#fb923c";

const STAGE_STEPS = [
  { key: "league", label: "聯賽" },
  { key: "major", label: "年度 Major" },
  { key: "sealed", label: "賽季結算" },
];

/** 目前階段對應到進度條的第幾格（唯讀對照，不是第二套判定）。 */
const STEP_INDEX = {
  league: 0, major_pending: 0, major: 1, major_done: 1, sealed: 2,
};

//  UI-4A：階段條與積分榜列改用 `screens/competition/` 的共用純呈現元件。
//  phase → 第幾格的**對照仍留在本檔**（`STEP_INDEX`）——那是 CS 的賽制知識，
//  共用元件不該認得它。


export default function CsCompetitionHubScreen({ onBack, onRecap, onPlay, onResume, onOpenPrep }) {
  //  訂閱 canonical 切片，再取一份一致的唯讀快照（同 Recap 的做法）
  const day=useProfileStore(s=>s.meta.days);
  const byMode = useProfileStore((s) => s.competitionByMode);
  void byMode;
  //  UI-3：有沒有一場賽程對戰進行中。訂閱它 ⇒ 出戰之後這一頁立刻換成「返回」。
  const fixtureCtx = useProfileStore((s) => s.matchmaking?.fixtureAssignment ?? null);
  //  BP-1：先發一變就要重畫（從 CS 賽前頁排好回來時，提示要消失）。
  const csLineup = useProfileStore((s) => s.csLineup);
  const [err, setErr] = useState(null);
  const [rankChoice,inspectRank]=useState(null);
  const view = useProfileStore.getState().competitionView("cs");
  //  BP-1：能不能出戰由**既有的**出賽申請單判定（`startFixtureMatch` 用的是同一張），畫面不另訂規則。
  //  ⚠ 只讀，不存檔。⚠ 不得在這裡幫玩家填人：新局 csLineup 全空是 Milestone O1 的決定，由玩家自己按「自動填入」。
  const csEntryReady = useProfileStore.getState().matchEntry("cs").ok;
  const csSeatsFilled = Object.values(csLineup ?? {}).filter(Boolean).length;

  //  ⚠ 三個 action 全部只掛 onClick。本檔沒有任何 useEffect，也不得有——
  //    開季必須是玩家的明確動作，查看不得改變任何東西。
  const openSeason = () => {
    setErr(null);
    const r = useProfileStore.getState().ensureCompetitionSeason("cs");
    if (!r.ok) setErr(r.errors?.[0]?.message ?? String(r.errors?.[0] ?? "無法開啟 CS 聯賽"));
  };
  const play = (fixtureId) => {
    setErr(null);
    const r = useProfileStore.getState().startFixtureMatch(fixtureId);
    if (!r.ok) { setErr(r.reason ?? r.errors?.[0]?.message ?? "無法出賽"); return; }
    onPlay?.();
  };
  const resume = () => {
    setErr(null);
    const r = useProfileStore.getState().resumeMatchSession();
    if (!r.ok) { setErr(r.errors?.[0]?.message ?? "無法返回比賽"); return; }
    onResume?.();
  };

  const errLine = err
    ? <div role="alert" data-testid="cs-hub-error" style={{ color: "#fca5a5", fontSize: 14, marginTop: 8 }}>{err}</div>
    : null;

  //  UI-4B：外框改用 Competition 區域共用的 `CompetitionFrame`，與 MOBA 分頁同一套。
  //  ⚠ `recapCssText` 仍要注入：Major 對戰表（`CsRecapBracket`）與其餘 recap 樣式
  //    仍靠它，那是 CS 的特色區塊，本輪不動。
  const frame = (children) => (
    <div className="cs-hub-v2">
    <CompetitionFrame
      accent={ACC}
      eyebrow="CS COMPETITION"
      title="CS 賽事中心"
      subtitle={view.hasSeason
        ? `S${view.season} · 第 ${view.seasonDay ?? "—"} / ${view.seasonDays ?? "—"} 天`
        : null}
      subtitleTestId="cs-hub-day"
      onBack={onBack}
    >
      <style>{recapCssText}</style>
      {children}
    </CompetitionFrame>
    </div>
  );

  //  ── 未開季：這一頁就是開季的地方 ────────────────────────────────────────
  //  ⚠ 文案要說清楚按下去會發生什麼（排定一整季賽程），而不是只寫「開始」。
  //    一整季賽程是個大動作，玩家按之前該知道自己在答應什麼。
  if (!view.hasSeason) {
    return frame(
      <div data-testid="cs-hub-no-season">
        <div style={{ ...recapStyles.quiet, marginTop: 14 }}>
          還沒有 CS 賽季。開季會排定一整季的官方聯賽賽程，之後每到比賽日就能出戰。
        </div>
        <section style={{ ...recapStyles.section, ...recapStyles.nextSeasonSection }}>
          <button data-testid="cs-league-open-season" onClick={openSeason} style={recapStyles.cta}>
            開始 CS 賽季
          </button>
        </section>
        {errLine}
      </div>,
    );
  }

  const rows = view.standings?.rows ?? [];
  const myTeamId = view.participants?.find?.((p) => !p.isAi)?.id
    ?? view.honorsView?.myTeamId ?? null;
  const me = rows.find((r) => r.teamId === myTeamId) ?? null;
  const topN = view.csMajorLine?.topN ?? 0;
  const inLine = me != null && topN > 0 && me.rank <= topN;
  const major = view.csMajor ?? { exists: false };
  const path = major.playerPath ?? { inMajor: false, next: null, eliminated: false };

  //  下一場：`next` 是 Fixture。對手是誰／主客場由共用的 `FixtureRow` 從
  //  `sideA/sideB` 與 `myTeamId` 讀出來（那是讀法，不是規則）。
  const nextFixture = view.next ?? null;
  const nameOf = (id) => view.participants?.find?.((p) => p.id === id)?.name ?? id;

  const cutoff=rows.find(r=>r.rank===topN);
  const compared=rows.find(r=>r.teamId===rankChoice)??cutoff;
  const majorStatus=!path.inMajor ? "未取得參賽資格"
    : major.championTeamId===myTeamId && myTeamId!=null ? "年度 Major 冠軍"
    : path.next ? `下一場 · ${path.next.nameA} vs ${path.next.nameB}`
    : path.eliminated ? "已遭淘汰" : "已完賽";
  return frame(
    <div data-testid="cs-competition-hub" data-season={view.season} data-phase={view.csStage?.phase ?? ""}>
      {/*  UI-4B：賽季標頭（S{n} · 第 x / y 天）已經搬到共用的 `CompetitionFrame`
           頁首，與 MOBA 分頁看到的是同一個東西。這裡不再自己排一組。 */}

      {/*  phase → 第幾格的對照留在本檔（`STEP_INDEX`）：那是 CS 的賽制知識。 */}
      <SeasonRail cs view={view} state={byMode?.cs} day={day}/>
      <div className="cs-race">
        <div><small>{major.exists ? "年度 Major" : "晉級形勢"}</small>
          <strong>{major.exists ? majorStatus :
            me && topN>0 ? (inLine ? "目前在晉級線內" : "挑戰前 "+topN+" 名") : "聯賽進度"}</strong>
        </div>
        {major.championTeamId ? <div className="cs-billboard"><strong>{nameOf(major.championTeamId)} 奪冠</strong></div>
          : !major.exists && cutoff && <div className="cs-billboard"><small>晉級線</small><strong>第 {topN} 名 · {cutoff.points} 分</strong></div>}
      </div>
      <StageBar
        steps={STAGE_STEPS}
        activeIndex={STEP_INDEX[view.csStage?.phase] ?? 0}
        label={view.csStage?.label ?? "—"}
        accent={ACC}
        phase={view.csStage?.phase ?? ""}
        testId="cs-hub-stage"
        stepTestId="cs-hub-stage-step"
      />

      {/*  ── 今日賽程（UI-3）─────────────────────────────────────────────
           整頁最重要的一個動作，所以放在階段條正下方、積分榜之前。
           ⚠ 賽季封存後不出現：那時候今天不會再有賽程，主要動作是看成績單。
           ⚠ 出戰只做「簽指派單」，接著由 `onPlay` 把玩家交回既有的 CS 賽前流程
             （選圖／戰術／陣容都在那裡）。本頁不做任何單場設定。
           ⚠ 能不能出戰、能不能返回都由 Store 判，這裡只把失敗原因顯示出來。 */}
      {!view.final && (
        <section data-season-anchor="比賽入口" tabIndex={-1} data-testid="cs-hub-today" data-state={fixtureCtx ? "live" : view.today ? "today" : "none"}
          style={{ ...recapStyles.section, marginTop: 14, paddingLeft: 12, borderLeft: `2px solid ${ACC}` }}>
          {fixtureCtx ? (
            <>
              <div style={{ ...recapStyles.quiet, marginBottom: 8 }}>本場聯賽賽程進行中。</div>
              <button data-testid="cs-league-resume" onClick={resume} style={recapStyles.cta}>
                返回進行中的對戰
              </button>
            </>
          ) : view.today ? (
            <>
              <div data-testid="cs-league-today" style={{ ...recapStyles.value, marginBottom: 8, fontWeight: 900 }}>
                今日有你的聯賽賽程
              </div>
              {csEntryReady ? (
                <button data-testid="cs-league-play" onClick={() => play(view.today.id)} style={recapStyles.cta}>
                  出戰今日聯賽賽程
                </button>
              ) : (
                <div data-testid="cs-hub-lineup-required" data-filled={csSeatsFilled}>
                  <div style={{ ...recapStyles.quiet, marginBottom: 8 }}>
                    CS 先發還沒排好（目前 {csSeatsFilled} / 5 人），所以還不能出戰。
                    請到 CS 賽前頁排好五人，可以按「自動填入」，排好後回到這裡出戰。
                  </div>
                  <button data-testid="cs-hub-open-prep" onClick={() => onOpenPrep?.()} style={{ ...recapStyles.cta, minHeight: 44 }}>
                    前往 CS 賽前頁
                  </button>
                </div>
              )}
            </>
          ) : (
            <div style={recapStyles.quiet}>
              今天沒有你的聯賽賽程{view.next ? `（下一場：生涯第 ${view.nextDay} 天）` : ""}。
            </div>
          )}
          {errLine}
        </section>
      )}

      {/* ── CS 官方聯賽 ─────────────────────────────────────────────── */}
      <section data-testid="cs-hub-league" style={{ ...recapStyles.section, marginTop: 22, paddingLeft: 12, borderLeft: `2px solid ${ACC}` }}>
        <div style={recapStyles.sectionTitle}>CS 官方聯賽</div>

        {me && topN > 0 && rows.length >= topN && <div>
          <div className="cs-line" aria-label="聯賽排名與晉級線">{rows.map(row=>
            <button key={row.teamId} type="button" title={nameOf(row.teamId)}
              aria-pressed={row===compared} aria-label={'第 '+row.rank+' 名 '+nameOf(row.teamId)}
              onClick={()=>inspectRank(row.teamId)}
              className={[(row.rank<=topN?"inside":""),row===me?"mine":""].join(" ")}>{row.rank}</button>)}</div>
          {compared&&<p aria-live="polite" className="cs-rank-detail">
            <b>#{compared.rank}　{nameOf(compared.teamId)}</b>
            <span>{compared.wins} 勝 {compared.losses} 敗　{compared.points} 分</span>
            <span>{compared.rank<=topN?'晉級線內':'晉級線外'}</span>
          </p>}
          <div style={{fontSize:13,color:ACC}}>前 {topN} 名晉級 Major　·　{inLine ? "線內" : "線外"}
            {rows.some(r=>r.rank===topN) && <>　目前第 {topN} 名 {rows.find(r=>r.rank===topN).points} 分</>}
          </div>
        </div>}
        <div data-testid="cs-hub-my-rank"  data-rank={me?.rank ?? ""} data-qualified={inLine ? "true" : "false"} style={recapStyles.row}>
          <span style={recapStyles.label}>我的排名</span>
          <span style={{ ...recapStyles.value, ...recapStyles.monoValue, ...(inLine ? { color: ACC } : {}) }}>
            第 {me?.rank ?? "—"} 名 / {rows.length} 隊{inLine ? " · 晉級線內" : ""}
          </span>
        </div>
        <div data-testid="cs-hub-my-record" style={recapStyles.row}>
          <span style={recapStyles.label}>戰績</span>
          <span style={{ ...recapStyles.value, ...recapStyles.monoValue }}>
            {me ? `${me.wins} 勝 ${me.losses} 敗 · ${me.points} 分` : "—"}
          </span>
        </div>
        {/*  UI-4A：下一場改用共用的 `FixtureRow`（row 版面）。
             ⚠ 天數傳 `view.nextDay`（Store 推導的絕對遊戲日），不讓元件去讀
               `fixture.day`——後者是賽季相對天，兩者不是同一個數字。 */}
        <div data-testid="cs-hub-next" data-fixture-id={nextFixture?.id ?? ""} style={{ ...recapStyles.row, ...recapStyles.rowLast }}>
          <span style={recapStyles.label}>下一場</span>
          <span style={{ ...recapStyles.value, minWidth: 0, flex: 1 }}>
            {nextFixture
              ? (
                <FixtureRow
                  fixture={nextFixture}
                  myTeamId={myTeamId}
                  nameOf={nameOf}
                  dayPrefix="生涯第" day={view.nextDay}
                  accent={ACC}
                  testIdPrefix="cs-hub-next-fixture"
                />
              )
              : "本季已無賽程"}
          </span>
        </div>

        {/*  積分榜。⚠ 晉級線是**規則**（`csMajorLine.topN`），不是畫面寫死的 4；
             共用元件只負責把線插在指定名次之後，前幾名進得去仍由這裡決定。 */}
        <div style={{ marginTop: 10 }}>
          <StandingsTable
            rows={rows}
            myTeamId={myTeamId}
            accent={ACC}
            showMeBadge
            qualify={topN > 0 ? { afterRank: topN, label: `MAJOR 晉級線 · 前 ${topN}` } : null}
            testIdPrefix="cs-hub-standing"
          />
        </div>
      </section>

      {/* ── 年度 Major ─────────────────────────────────────────────── */}
      {major.exists ? (
        <>
          {/*  ⚠ 重用 M4-B 的對戰表元件，不做第二個 bracket。 */}
          <CsRecapBracket csMajor={major} />
          <section data-testid="cs-hub-my-major" style={{ ...recapStyles.section, marginTop: 12 }}>
            <div style={{ ...recapStyles.row, ...recapStyles.rowLast, paddingTop: 0 }}>
              <span style={recapStyles.label}>我在 Major</span>
              <span data-testid="cs-hub-my-major-status"
                data-in-major={path.inMajor ? "true" : "false"}
                data-eliminated={path.eliminated ? "true" : "false"}
                style={recapStyles.value}>
                {majorStatus}
              </span>
            </div>
          </section>
        </>
      ) : (
        <section data-season-anchor="Major" tabIndex={-1} data-testid="cs-hub-major-pending" style={{ ...csRecapStyles.majorSection }}>
          <div style={csRecapStyles.majorTitleRow}>
            <span style={recapStyles.sectionTitle}>年度 Major</span>
            <span style={csRecapStyles.seriesTag}>尚未產生</span>
          </div>
          <div style={{ ...recapStyles.quiet, marginTop: 8 }}>
            聯賽結束後，積分榜前 {topN} 名晉級年度 Major（單淘汰 · BO3）。
          </div>
          {/*  目前的前四預覽：讀 `csMajorLine.qualifiers`，與真正產生時同一支規則。 */}
          <div data-testid="cs-hub-line-preview" style={{ marginTop: 8 }}>
            {(view.csMajorLine?.qualifiers ?? []).map((q) => {
              const row = rows.find((r) => r.teamId === q.teamId);
              return (
                <div key={q.teamId} style={{ ...recapStyles.row, padding: "5px 0" }}>
                  <span style={recapStyles.label}>
                    <span style={{ color: ACC, fontFamily: MONO, fontWeight: 900 }}>{q.seed}</span>
                    {"  "}{row?.name ?? q.teamId}
                    {q.teamId === myTeamId && <span style={{ color: ACC, fontSize: 9, marginLeft: 5 }}>我</span>}
                  </span>
                  <span style={{ ...recapStyles.value, ...recapStyles.monoValue }}>{row ? `${row.wins}-${row.losses}` : "—"}</span>
                </div>
              );
            })}
          </div>
          <div style={{ ...recapStyles.quiet, fontSize: 9 }}>
            目前名次僅供參考，聯賽打完才定案。
          </div>
        </section>
      )}

      {/* ── 賽季結算入口（封存後才出現；成績單本身在 csRecap） ────────── */}
      {view.final && (
        <section data-testid="cs-hub-recap-entry" style={{ ...recapStyles.section, ...recapStyles.nextSeasonSection }}>
          <button data-testid="cs-hub-recap-btn" onClick={() => onRecap?.()} style={recapStyles.cta}>
            查看 CS 第 {view.season} 賽季成績單
          </button>
        </section>
      )}
    </div>,
  );
}
