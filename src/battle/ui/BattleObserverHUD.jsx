import React, { useEffect, useRef, useState } from 'react';
import { Crown, Flag, Swords } from 'lucide-react';
import { useGameStore } from '../../useGameStore.js';
import { useCameraStore } from '../cameraStore.js';
import { useBattleStore } from '../battleStore.js';
import { heroById, heroSkillIconUrl } from '../../data/heroDatabase.js';
import HeroPortrait from '../../ui/HeroPortrait.jsx';
import { GC } from '../../ui/theme.js';
import { useIsMobile } from '../../ui/useViewport.js';
import { SUMMONER_SPELLS } from '../moba/mobaHeroLoadout.js';
import BattleHeroSheet from './BattleHeroSheet.jsx';
import BattleSkillDetail from './BattleSkillDetail.jsx';
import { PASSIVE_STATUS, passiveTierOf } from '../moba/skills/heroSkillDetail.js';
import { sortedStatuses, statusMetaOf } from '../moba/presentation/heroStatusMeta.js';
import { liveReviveEvents, activeReviveMarks, REVIVE_MARK_SECONDS } from '../moba/presentation/reviveEvents.js';
import ObjectivePanel from './ObjectivePanel.jsx';
import { battleTalentById } from '../moba/talents/heroBattleTalents.js';
//  Item System M3b：裝備 HUD。只讀 selector（selectHudItems），元件都在 ./items/。
import { selectHudItems } from '../moba/items/itemsUiSelectors.js';
import { GoldChip } from './items/GoldChip.jsx';
import { SeatItemPips, SeatItemsExpanded } from './items/SeatItemsCompact.jsx';
import { MobileItemsSheet } from './items/MobileItemsSheet.jsx';
import { BattlePurchaseToasts } from './items/BattlePurchaseToasts.jsx';
import { ItemInfoCard } from './items/HeroItemDetail.jsx';
import { selectPlayerItemsView } from '../moba/items/itemsViewModel.js';
import { ITEM_TOAST_MOBILE_BOTTOM } from './battleLayout.js';
//  Mobile & Presentation Polish：手機常駐 5v5 戰況列＋可展開的手機記分板（桌機不掛載）。
import { MobileTeamStrip, MobileScoreboardSheet } from './MobileTeamStrip.jsx';
import { useHudMode, hudSafeTop } from './hudStore.js';
import './battleObserver.css';
import './reviveMarks.css';

// Only presentation tokens; all battle values remain owned by snapshot / saved replay.
export const observerTokens = { '--battle-bg': GC.bg, '--battle-card': GC.card,
  '--battle-line': GC.line, '--battle-gold': GC.gold, '--battle-blue': GC.blueL,
  '--battle-red': GC.redL, '--battle-green': GC.green, '--battle-muted': GC.gray };
const pct = v => Math.round(Math.max(0, Math.min(1, v ?? 0)) * 100);
const gold = v => Number.isFinite(v) ? `$${(v / 10000).toFixed(1)}萬` : '—';

//  Battle UX hotfix：手機「點 Gold 看出裝」的一次性提示。只是每位觀看者自己的便利狀態，
//  讀寫失敗（無痕、被封鎖）一律當成「沒看過」，不影響任何戰鬥資料。
const ITEMS_HINT_KEY = 'esmo.ui.itemsChipHintSeen.v1';
const readHintSeen = () => { try { return window.localStorage.getItem(ITEMS_HINT_KEY) === '1'; } catch { return false; } };
const writeHintSeen = () => { try { window.localStorage.setItem(ITEMS_HINT_KEY, '1'); } catch { /* 便利狀態，寫不進去就下次再提示 */ } };

const broadcastLabels = {
  KILL: '擊殺', FIRST_BLOOD: '首殺', MULTI_KILL: '連殺', ACE: '團滅',
  BARON_SLAIN: '拿下巴龍', DRAGON_SLAIN: '拿下巨龍', TOWER_DESTROYED: '摧毀防禦塔',
};
const streakLabels = { 2: '雙殺', 3: '三殺', 4: '四殺', 5: '五殺' };

function BroadcastFeed({ events, ts, roster, compact, top, children }) {
  const rows = [];
  for (const event of events) {
    if (!broadcastLabels[event.type] || event.t > ts || ts - event.t >= 12) continue;
    const previous = rows.at(-1);
    if (event.type === 'MULTI_KILL' && previous?.type === 'KILL' && previous.t === event.t
        && previous.data?.killer === event.data?.killer) {
      rows.pop();
      rows.push({ ...event, data: { ...previous.data, ...event.data } });
    } else rows.push(event);
  }
  return <div className="observer-killfeed" aria-live="polite" style={top == null ? undefined : { top }}>
    {rows.slice(compact ? -2 : -3).map(event => {
      const { killer, victim, streak, isNexus } = event.data ?? {};
      const actor = roster?.[killer], target = roster?.[victim];
      const label = streakLabels[streak] ?? (isNexus ? '摧毀主堡' : broadcastLabels[event.type]);
      const side = event.side === 'blue' ? '藍方' : event.side === 'red' ? '紅方' : '';
      const Mark = event.type === 'ACE' || event.type === 'MULTI_KILL' ? Crown : killer ? Swords : Flag;
      return <div key={event.id} className={`observer-kill ${event.side}`} data-broadcast={event.type}>
        {actor?.heroId ? <HeroPortrait heroId={actor.heroId} size={26} radius={3} alt="" /> : <Mark size={19} aria-hidden />}
        <span><small>{actor?.player ? [side, label].filter(Boolean).join(' · ') : side}</small><strong>{actor?.player ?? label}{target?.player ? ` › ${target.player}` : ''}</strong></span>
        {target?.heroId && <HeroPortrait heroId={target.heroId} size={22} radius={3} alt="" />}
      </div>;
    })}
    {children}
  </div>;
}

function SeatHealth({ hero }) {
  const hp = hero.dead ? 0 : pct(hero.hp);
  const shield = hero.dead ? 0 : hero.statusEffects?.find(e => e.id === 'shield' && (e.remaining ?? 1) > 0)?.amount ?? 0;
  const protectedWidth = hero.mhp > 0 ? Math.min(100, shield / hero.mhp * 100) : 0;
  const label = `生命 ${hp}%${shield > 0 ? `，護盾 ${Math.round(shield)}` : ''}`;
  return <span className="observer-hp" role="img" aria-label={label} title={label}>
    <i style={{ width: `${hp}%` }} />
    {protectedWidth > 0 && <s style={{ left: `${Math.min(hp, 100 - protectedWidth)}%`, width: `${protectedWidth}%` }} />}
  </span>;
}

export function ObserverPanel({ snapshot, roster = {}, replay = false, events = [] }) {
  const mobile = useIsMobile();
  const focusId = useCameraStore(s => s.heroId);
  const [selected, setSelected] = useState(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const [detail, setDetail] = useState(false);
  const [skill, setSkill] = useState(null);
  const [hoverSkill, setHoverSkill] = useState(null);
  //  M3b：桌機十人列「裝備視圖」與手機裝備 sheet（純呈現狀態）
  const [itemsView, setItemsView] = useState(false);
  const [itemsSheet, setItemsSheet] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  //  升級回饋：十名英雄各自記錄 mlv；觀戰英雄 2.5 遊戲秒內升過級 ⇒ 頭像等級閃金光＋「升級」角標。
  //  逐人記錄（不是只記觀戰者）：自動導播會頻繁換人，只記一人會讓升級幾乎永遠被重置掉。
  const levelSeen = useRef(new Map());
  //  TD-88 復活提示（即時）：看過的復活事件記到顯示窗結束，不因 snapshot.fx 的保留窗或上限而提早消失、也不重播。
  const reviveSeen = useRef(new Map());
  const hudMode = useHudMode();
  //  Battle UX hotfix：桌面十人列 hover 的裝備資訊卡、手機裝備入口的一次性提示
  const [hoverItem, setHoverItem] = useState(null);
  const [chipHint, setChipHint] = useState(() => !readHintSeen());
  useEffect(() => {
    if (!chipHint) return undefined;
    const t = setTimeout(() => { setChipHint(false); writeHintSeen(); }, 8000);
    return () => clearTimeout(t);
  }, [chipHint]);
  const players = snapshot?.players ?? [];
  //  M3b：只有「現場對戰、且本場有裝備系統」才讀。重播或 itemsV1 OFF ⇒ null ⇒
  //  下面所有裝備 JSX 都不渲染，既有 HUD（含「裝備 · 未提供」佔位）逐字維持原樣。
  const hudItems = replay ? null : selectHudItems(snapshot);
  const p = players.find(x => x.id === (selected ?? focusId)) ?? players[0];
  if (!p) return null;
  const r = roster?.[p.id] ?? {};
  const hero = heroById(r.heroId) ?? {};
  const battleTalent = battleTalentById(p.heroBattleTalent?.id ?? r.battleTalentId);
  const mine = hudItems?.[p.id] ?? null;
  const showItemsView = !!hudItems && itemsView && !mobile;
  const itemsPlayerView = itemsSheet && mine ? selectPlayerItemsView(snapshot, p.id) : null;
  const onRailHover = (itemId, rect) => setHoverItem(itemId && rect ? { itemId, x: rect.right + 8, y: rect.top } : null);
  const toggleItemsSheet = () => { setItemsSheet(v => !v); if (chipHint) { setChipHint(false); writeHintSeen(); } };
  const pick = id => { setSelected(id); setSkill(null); setHoverSkill(null); setTeamOpen(false); setBoardOpen(false); useCameraStore.getState().pinHero(id); };
  const stripOn = mobile && !replay;
  for (const x of players) {
    if (!Number.isFinite(x.mlv)) continue;
    const seen = levelSeen.current.get(x.id);
    //  沒記錄／等級變小（Replay 倒轉）⇒ 只記錄不播；變大 ⇒ 記下升級時刻。
    if (!seen || x.mlv < seen.mlv) levelSeen.current.set(x.id, { mlv: x.mlv, at: -1 });
    else if (x.mlv > seen.mlv) levelSeen.current.set(x.id, { mlv: x.mlv, at: snapshot?.ts ?? 0 });
  }
  //  TD-88：復活事件提示。只讀既有真實事件（即時：snapshot.fx＋技能規則；重播：replayPresentationSource 依事件時間算好的 reviveMarks），
  //  不畫假的陣亡格、不改復活時間。顯示窗 REVIVE_MARK_SECONDS（模擬秒，從施放時刻起算）。
  const nowTs = snapshot?.ts ?? 0;
  let reviveMarks = [];
  if (replay) reviveMarks = Array.isArray(snapshot?.reviveMarks) ? snapshot.reviveMarks : [];
  else {
    const seen = reviveSeen.current;
    for (const e of liveReviveEvents(snapshot)) if (!seen.has(e.key)) seen.set(e.key, e);
    //  過了顯示窗、或時間倒退（新的一場）⇒ 丟掉
    for (const [k, e] of seen) if (nowTs >= e.at + REVIVE_MARK_SECONDS || e.at > nowTs + 1e-6) seen.delete(k);
    reviveMarks = activeReviveMarks([...seen.values()], nowTs);
  }
  const reviveOf = id => { let m = null; for (const e of reviveMarks) if (e.targetId === id) m = e; return m; };
  const seenP = levelSeen.current.get(p.id);
  const levelFlash = !!seenP && seenP.at >= 0 && (snapshot?.ts ?? 0) - seenP.at < 2.5;
  //  血條刻度與護盾段：snapshot `mhp`（絕對最大血量）＋ statusEffects 的護盾 amount；沒有就不畫。
  const mhp = Number.isFinite(p.mhp) && p.mhp > 0 ? p.mhp : null;
  const shieldAmt = (p.statusEffects ?? []).find(e => e.id === 'shield')?.amount ?? 0;
  const shieldPct = mhp && !p.dead ? Math.min(100, (shieldAmt / mhp) * 100) : 0;
  const hpPctNum = p.dead ? 0 : Number(pct(p.hp));
  const statuses = p.dead ? [] : sortedStatuses(p.statusEffects ?? []).slice(0, 4);
  const portrait = (x, size) => <HeroPortrait heroId={roster?.[x.id]?.heroId} size={size} radius={3}
    alt={roster?.[x.id]?.hero ?? x.id} fallback={<span className="observer-fallback" style={{ width: size, height: size }}>
      <span>{(roster?.[x.id]?.hero || x.id).slice(0, 1)}</span>
    </span>} />;
  const rail = side => <div className={`observer-rail ${side}`} aria-label={side === 'blue' ? '藍方英雄' : '紅方英雄'}>
    {players.filter(x => x.side === side).map(x => {
      const hi = hudItems?.[x.id] ?? null;
      const name = roster?.[x.id]?.player ?? x.id;
      const rv = reviveOf(x.id);
      return <button key={x.id} data-seat={x.id} data-testid="observer-hero"
        data-items-gold={hi ? hi.unspent : undefined} data-items-slots={hi ? hi.slots.map(s => s.itemId ?? '').join(',') : undefined}
        className={`observer-seat ${x.dead ? 'dead' : ''} ${rv && !x.dead ? 'revived' : ''}`} aria-pressed={p.id === x.id} onClick={() => pick(x.id)}>
        <span className="observer-avatar">{portrait(x, mobile ? 28 : 38)}<b>{x.dead ? Number.isFinite(x.respawn) ? `${Math.ceil(x.respawn)}s` : '陣亡' : x.mlv ?? '—'}</b>
          {rv && <i className="observer-revive-mark" data-testid="observer-revive-mark" data-revive-at={rv.at} data-revive-source={rv.sourceId}
            title={`被 ${roster?.[rv.sourceId]?.player ?? rv.sourceId} 復活`}>復活</i>}</span>
        {!hi ? <span className="observer-seat-info"><strong>{name}</strong>
          <SeatHealth hero={x} />
          <span>{x.k ?? '—'} / {x.d ?? '—'} / {x.a ?? '—'} <em>{x.dead ? '陣亡' : x.state}</em></span>
          {!!x.buffs?.length && <span className="observer-buffs">{x.buffs.map(b => <em key={b.id}>{({red:'紅',blue:'藍',dragon:'龍',baron:'巴龍'})[b.id] ?? '增益'}{b.id === 'dragon' ? `×${b.stacks}` : `${Math.ceil(b.remaining ?? 0)}s`}</em>)}</span>}
        </span>
        : showItemsView ? <span className="observer-seat-info items-view">
          <span className="observer-seat-head"><strong>{name}</strong><GoldChip amount={hi.unspent} size="xs" /></span>
          <SeatItemsExpanded hud={hi} onHover={onRailHover} />
        </span>
        : <span className="observer-seat-info">
          <span className="observer-seat-head"><strong>{name}</strong><SeatItemPips hud={hi} /></span>
          <SeatHealth hero={x} />
          <span className="observer-seat-line"><span>{x.k ?? '—'} / {x.d ?? '—'} / {x.a ?? '—'}</span><em>{x.dead ? '陣亡' : x.state}</em><GoldChip amount={hi.unspent} size="xs" /></span>
          {!!x.buffs?.length && <span className="observer-buffs">{x.buffs.map(b => <em key={b.id}>{({red:'紅',blue:'藍',dragon:'龍',baron:'巴龍'})[b.id] ?? '增益'}{b.id === 'dragon' ? `×${b.stacks}` : `${Math.ceil(b.remaining ?? 0)}s`}</em>)}</span>}
        </span>}
      </button>;
    })}
  </div>;
  const rootClass = `observer-ui ${mobile ? 'mobile' : 'desktop'} ${replay ? 'replay' : ''} ${teamOpen || detail || (itemsSheet && mine) || (stripOn && boardOpen) ? 'sheet-open' : ''} ${hudItems ? 'items-on' : ''} ${showItemsView ? 'items-view' : ''}`;
  return <div className={rootClass} style={observerTokens} data-items-ts={hudItems ? snapshot.ts : undefined} data-snapshot-ts={nowTs}>
    {/* v16 Objective Stakes：大型物件面板（龍層／龍魂／巴龍／刷新倒數／擊殺提示）；現場與重播同一份 snapshot */}
    <ObjectivePanel snapshot={snapshot} />
    {stripOn && <MobileTeamStrip snapshot={snapshot} roster={roster} activeId={p.id} onPick={pick}
      boardOpen={boardOpen} onOpenBoard={() => { setBoardOpen(v => !v); setTeamOpen(false); setItemsSheet(false); }} />}
    {stripOn && boardOpen && <MobileScoreboardSheet snapshot={snapshot} roster={roster} hudItems={hudItems} renderItems={hi => <SeatItemPips hud={hi} />} activeId={p.id}
      onPick={pick} onClose={() => setBoardOpen(false)} />}
    {(!mobile || teamOpen) && <div className={teamOpen ? 'observer-team-sheet' : 'observer-teams'}>
      {teamOpen && <><header><strong>雙方隊伍</strong><button onClick={() => setTeamOpen(false)}>關閉 ✕</button></header><p>{hudItems ? '選擇英雄以跟隨視角。本場尚未提供魔力資訊。' : '選擇英雄以跟隨視角。本場尚未提供裝備與魔力資訊。'}</p></>}
      {rail('blue')}{rail('red')}
    </div>}
    <section className="observer-dock" aria-label="觀戰英雄" data-testid="observer-dock">
      {!!statuses.length && <div className="observer-status-row" data-testid="observer-status-row" aria-label="英雄狀態">
        {statuses.map(e => { const m = statusMetaOf(e.id);
          return <span key={e.id} data-status={e.id} data-category={m.cat} className={`observer-status ${m.cat}`} style={{ '--st': m.color }}
            title={`${m.zh}${e.amount != null ? ` ${e.amount}` : ''}，剩 ${Math.ceil(e.remaining)} 秒`}>
            <b aria-hidden="true">{m.glyph}</b><i>{m.zh}{e.amount != null ? ` ${e.amount}` : ''}</i><small>{Math.ceil(e.remaining)}s</small></span>; })}
      </div>}
      <button className="observer-identity" onClick={() => setDetail(v => !v)} aria-label="查看英雄戰鬥資訊">
        <span className={`observer-avatar ${levelFlash ? 'level-up' : ''}`}>{portrait(p, mobile ? 40 : 60)}<b data-testid="observer-level">{p.mlv ?? '—'}</b>
          {levelFlash && <em className="observer-level-up" data-testid="observer-level-up" role="status">升級</em>}</span>
        <span><small>觀戰英雄</small><strong>{hero.zh ?? r.hero ?? p.id}</strong><small>{r.player ?? p.id}</small></span>
      </button>
      <div className="observer-vitals">
        <div className="observer-mobile-name"><strong>{hero.zh ?? r.hero ?? p.id}</strong><span>{r.player ?? p.id} · Lv.{p.mlv ?? '—'}</span>
          {mine && <button className="observer-items-chip" data-touch data-items-chip={p.id} data-items-gold={mine.unspent}
            onClick={toggleItemsSheet} aria-expanded={itemsSheet} aria-label={`${hero.zh ?? p.id}的裝備與金錢：點開看目前出裝`}>
            <span className="observer-items-chip-face"><span className="observer-items-chip-label" aria-hidden="true">🛒 裝備</span><SeatItemPips hud={mine} /><GoldChip amount={mine.unspent} size="xs" /><span className="observer-items-chip-caret" aria-hidden="true">›</span></span>
            {chipHint && mobile && !replay && <span className="observer-items-chip-hint" data-testid="items-chip-hint" role="note">點這裡看目前出裝</span>}
          </button>}
        </div>
        <div className={`observer-health ${mhp ? 'ticked' : ''}`} data-max-hp={mhp ?? undefined}
          style={mhp ? { '--hp-tick': `${(250 / mhp) * 100}%`, '--hp-tick-big': `${(1000 / mhp) * 100}%` } : undefined}><i style={{ width: `${hpPctNum}%` }} />
          {shieldPct > 0 && <s className="observer-shield" data-testid="observer-shield" style={{ left: `${Math.min(hpPctNum, 100 - shieldPct)}%`, width: `${shieldPct}%` }} />}<b>{p.dead ? Number.isFinite(p.respawn) ? `陣亡 · ${Math.ceil(p.respawn)}秒復活` : '陣亡 · 未保存復活時間' : `生命 ${pct(p.hp)}%`}</b></div>
        <div className="observer-xp" title={Number.isFinite(p.mxp) ? `經驗 ${p.mxp} / ${p.mxpNext || '滿等'}` : '此段未保存經驗'}><i style={{ width: `${Number.isFinite(p.mxp) ? p.mxpNext > 0 ? pct(p.mxp / p.mxpNext) : 100 : 0}%` }} /></div>
        <div className="observer-stats"><span>{p.k ?? '—'} / {p.d ?? '—'} / {p.a ?? '—'}</span><span>{hudItems ? `總收入 ${gold(p.gold)}` : gold(p.gold)}</span><span>{p.rc > 0 ? `回城 ${Math.ceil(p.rc)}s` : p.state}</span>
          {battleTalent && <button type="button" className="observer-talent-chip" onClick={() => setSkill(skill === 'talent' ? null : 'talent')}
            aria-label={`英雄戰鬥天賦 ${battleTalent.name}，點開詳情`}>天賦 · {battleTalent.name}</button>}
        </div>
      </div>
      <div className="observer-abilities" aria-label="英雄技能說明">
        {/*  Mobile UI P1：每格只放「一個」狀態文字，優先序 未生效(P) > 冷卻 > 可用；
             技能等級改成右上角數字角標，不再和狀態文字搶同一條底線。
             冷卻秒數放在圖示正中央（手機最容易一眼讀到），可用＝底部綠條「可用」。 */}
        {['P', 'Q', 'W', 'E', 'R'].map((key, i) => {
          const live = key === 'P' ? p.heroPassive : p.heroSkills?.[key];
          //  moba-sim.v19 HeroSkillLevel.v2：未解鎖（Lv1 只有一招、R 要 Lv6）⇒ locked，顯示解鎖等級。
          const status = key === 'P' ? (live?.trigger ? 'passive live' : 'passive') : !live ? 'unavailable' : live.locked ? 'locked' : live.ready ? 'ready' : 'cooldown';
          const passiveInfo = key === 'P' && !live?.trigger && passiveTierOf(r.heroId) === 'info';
          const statusText = key === 'P' ? (live?.trigger ? PASSIVE_STATUS.live : passiveInfo ? PASSIVE_STATUS.info : PASSIVE_STATUS.short) : !live ? '—' : live.locked ? (live.level?.nextAt ? `Lv${live.level.nextAt}` : '未解鎖') : live.ready ? '可用' : null;
          return <button key={key} type="button" className={`observer-ability ability-${i} ${status}`}
            data-skill-slot={key} data-skill-state={status} data-skill-level={live?.level?.current ?? 'unranked'}
            aria-pressed={skill === key} onMouseEnter={() => { if (!mobile) setHoverSkill(key); }}
            onMouseLeave={() => { if (!mobile) setHoverSkill(null); }}
            onClick={() => { setSkill(skill === key ? null : key); setHoverSkill(null); }}
            aria-label={`${key} ${hero[key] ?? '尚無技能資料'}，${key === 'P' ? (live?.trigger ? `被動生效中，${live.trigger === 'always' ? `已加成 ${live.boosted ?? 0} 次` : `已觸發 ${live.procs ?? 0} 次`}` : passiveInfo ? PASSIVE_STATUS.infoAria : PASSIVE_STATUS.aria) : !live ? '即時狀態未提供' : live.locked ? `未解鎖${live.level?.nextAt ? `（Lv${live.level.nextAt} 解鎖）` : ''}` : live.ready ? '可用' : `冷卻 ${Math.ceil(live.cd)} 秒`}${key === 'P' ? '' : `，${live?.level ? `技能 Lv${live.level.current}` : '技能等級未保存'}`}`}>
            <img src={heroSkillIconUrl(r.heroId, key) ?? undefined} alt="" loading="lazy" />
            <b>{key}</b>
            {live?.level && <span className="observer-ability-level" title={`技能 Lv${live.level.current}/${live.level.cap}`}>{live.level.current}</span>}
            {status === 'cooldown' ? <em className="observer-ability-cd">{Math.ceil(live.cd)}</em> : <small>{statusText}</small>}
          </button>;
        })}
      </div>
      <div className="observer-spells" aria-label="召喚師技能冷卻">
        {[0, 1].map(i => { const s = p.sp?.[i]; const meta = SUMMONER_SPELLS[s?.id ?? (replay ? r.spells?.[i] : null)];
          return <button key={i} className={`observer-spell ${s?.ready ? 'ready' : ''}`} onClick={() => setSkill(`spell${i}`)}
            aria-label={`${meta?.zh ?? (replay ? '技能' : '未配置')} ${s?.ready ? '可用' : s?.id ? `${Math.ceil(s.cd)}秒` : replay ? '冷卻未保存' : ''}`}>
            <span>{meta?.icon ?? '—'}</span><b>{s?.id ? s.ready ? '可用' : `${Math.ceil(s.cd)}s` : replay ? '未保存' : '—'}</b>
          </button>; })}
      </div>
      {mine
        ? <button className="observer-equipment items" data-items-dock={p.id} data-items-gold={mine.unspent}
            onClick={toggleItemsSheet} aria-expanded={itemsSheet} aria-label={`${hero.zh ?? p.id}的裝備：看目前出裝、下一件與金錢`}>
            <SeatItemPips hud={mine} /><GoldChip amount={mine.unspent} size="xs" /><small>{itemsSheet ? '收起裝備' : '裝備詳情 ›'}</small>
          </button>
        : <button className="observer-equipment" onClick={() => setSkill(skill === 'items' ? null : 'items')}><span>◇ ◇ ◇</span><small>裝備 · 未提供</small></button>}
      <button className="observer-team-toggle" onClick={() => setTeamOpen(v => !v)} aria-expanded={teamOpen} aria-label="雙方隊伍">
        <span aria-hidden="true">👥</span><small>隊伍</small></button>
      {skill && !['P', 'Q', 'W', 'E', 'R'].includes(skill) && <div className="observer-tooltip" role="status"><button onClick={() => setSkill(null)} aria-label="關閉技能說明">✕</button>
        {skill === 'items' ? '本場尚未提供裝備與魔力資訊。' : skill === 'talent'
          ? battleTalent ? `${battleTalent.name} · ${battleTalent.description}（本場英雄戰鬥天賦）` : '此英雄目前沒有戰鬥天賦。' : skill.startsWith('spell')
          ? (() => { const i = Number(skill.slice(-1)); const s = p.sp?.[i]; const m = SUMMONER_SPELLS[s?.id ?? (replay ? r.spells?.[i] : null)]; return replay && !s ? `${m?.zh ?? '技能'} · 此份重播未保存冷卻資訊。` : m ? `${m.zh} · ${m.desc ?? ''}` : '此席位未配置技能。'; })() : ''}
      </div>}
    </section>
    {['P', 'Q', 'W', 'E', 'R'].includes(skill ?? hoverSkill) && <BattleSkillDetail
      heroId={r.heroId} slot={skill ?? hoverSkill} live={(skill ?? hoverSkill) === 'P' ? p.heroPassive : p.heroSkills?.[skill ?? hoverSkill]}
      selectedTalentId={p.heroBattleTalent?.id ?? r.battleTalentId}
      replay={replay} mobile={mobile} onClose={() => { setSkill(null); setHoverSkill(null); }}
      //  Mobile UI P1：面板頂端不得高過右上控制欄（倍率／快速完成／⚙ ≈ 安全區 + 104px），
      //  否則標題列與「✕」會被控制鈕蓋住；同時保住上半部戰場。內容超出就在面板內捲動。
      style={mobile ? { maxHeight: `max(180px, calc(100% - ${hudSafeTop(hudMode, stripOn) + 104 + 128}px))` } : undefined} />}
    {itemsSheet && mine && <MobileItemsSheet hud={hudItems} focusId={p.id} roster={roster}
      onPick={pick} onClose={() => setItemsSheet(false)} bottom={mobile ? ITEM_TOAST_MOBILE_BOTTOM : 150}
      layout={mobile ? 'mobile' : 'desktop'}
      nextItem={itemsPlayerView?.nextItem ?? null} buildComplete={!!itemsPlayerView?.buildComplete}
      teamView={mobile ? null : itemsView} onToggleTeamView={mobile ? null : () => setItemsView(v => !v)}
      onOpenDetail={() => { setItemsSheet(false); setSkill(null); setDetail('items'); }} />}
    {!mobile && showItemsView && hoverItem && <div className="observer-item-tip" data-testid="item-hover-card"
      style={{ left: hoverItem.x, top: hoverItem.y }}><ItemInfoCard itemId={hoverItem.itemId} compact /></div>}
    {hudItems && <BattlePurchaseToasts snapshot={snapshot} roster={roster} />}
    {/*  手機：擊殺提示放在右側控制鈕欄（倍率／快速完成／⚙，約 100px 高）下方，跟著安全區走，
         不再寫死 top:180（5v5 戰況列加入後會壓到 ⚙）。 */}
    <BroadcastFeed events={events} ts={snapshot.ts} roster={roster} compact={mobile}
      top={mobile && !replay ? hudSafeTop(hudMode, true) + 104 : undefined}>
      {/* TD-88：復活事件提示（真實事件；瞬間復活沒有陣亡畫面時，玩家仍看得到隊友被救回） */}
      {reviveMarks.slice(-2).map(m => { const side = players.find(x => x.id === m.targetId)?.side ?? '';
        return <div key={m.key} className={`observer-kill observer-revive ${side}`} data-testid="observer-revive-toast"
          data-revive-target={m.targetId} data-revive-source={m.sourceId} data-revive-at={m.at} role="status">
          <HeroPortrait heroId={roster?.[m.sourceId]?.heroId} size={28} radius={2} alt="" />
          <span>復活<strong>{roster?.[m.sourceId]?.player ?? m.sourceId} → {roster?.[m.targetId]?.player ?? m.targetId}</strong></span>
          <HeroPortrait heroId={roster?.[m.targetId]?.heroId} size={28} radius={2} alt={roster?.[m.targetId]?.player ?? m.targetId} />
        </div>; })}
    </BroadcastFeed>
    {detail && !replay && <BattleHeroSheet key={`${p.id}-${detail === 'items' ? 'items' : 'battle'}`} heroId={r.heroId} heroName={hero.zh ?? r.hero} playerName={r.player}
      playerId={p.id} side={p.side} spells={r.spells} lane={r.lane} onClose={() => setDetail(false)}
      initialTab={detail === 'items' && hudItems ? 'items' : 'battle'} />}
    {detail && replay && <div className="observer-replay-detail"><button onClick={() => setDetail(false)}>關閉 ✕</button>
      <strong>{hero.zh ?? r.hero} · 重播紀錄</strong><p>生命 {pct(p.hp)}% · 等級 {p.mlv ?? '—'}</p><p>{p.state ?? '本段未保存狀態'}</p>
    </div>}
  </div>;
}

export default function BattleObserverHUD(props) {
  const snapshot = useGameStore(s => s.snapshot);
  const events = useBattleStore(s => s.events);
  return <ObserverPanel {...props} snapshot={snapshot} events={events} />;
}
