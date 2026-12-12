// ============================================================================
//  battle/ui/BattleFloatingText.jsx — MOBA 式浮動大字（直接讀 Timeline 事件）
//  消費 battleStore.floating 佇列：First Blood / 連殺 / ACE / Tower / Dragon /
//  Baron / Victory。每則播放固定秒數後自動回收（consumeFloating）。無假資料。
// ============================================================================

import React, { useEffect, useState } from "react";
import { useBattleStore } from "../battleStore.js";
import { useIsMobile } from "../../ui/useViewport.js";
import { replayEventText, replayPlayerName } from "../moba/replay/replayDisplayText.js";
import { SAFE_TOP } from "./battleLayout.js";
import "./battleFloatingText.css";

const STYLE = {
  FIRST_BLOOD:     { life: 2600, sub: "首殺" },
  MULTI_KILL:      { life: 2400, sub: "連殺" },
  ACE:             { life: 2800, sub: "團滅" },
  TOWER_DESTROYED: { life: 1800, sub: "推塔" },
  DRAGON_SLAIN:    { life: 2000, sub: "巨龍" },
  BARON_SLAIN:     { life: 2400, sub: "巴龍" },
  VICTORY:         { life: 5000, sub: "勝利" },
};

function FloatingItem({ ev, onDone, playersMeta }) {
  const st = STYLE[ev.type] || STYLE.TOWER_DESTROYED;
  const [phase, setPhase] = useState("in");
  useEffect(() => {
    const t1 = setTimeout(() => setPhase("hold"), 260);
    const t2 = setTimeout(() => setPhase("out"), st.life - 400);
    const t3 = setTimeout(() => onDone(ev.id), st.life);
    return () => [t1, t2, t3].forEach(clearTimeout);
  }, [ev.id]);

  const { killer, victim } = ev.data ?? {};
  const text = ev.type === "FIRST_BLOOD" && killer && victim
    ? replayPlayerName(killer, playersMeta) + " 擊殺 " + replayPlayerName(victim, playersMeta)
    : replayEventText(ev, { playersMeta });
  const sideColor = ev.side === "blue" ? "#93c5fd" : ev.side === "red" ? "#fca5a5" : "#e5e7eb";

  return (
    <div className="battle-floating-item" data-phase={phase} data-event={ev.type}
      data-testid="battle-floating-message" style={{ "--battle-floating-accent": sideColor }}>
      <span className="battle-floating-kind">{st.sub}</span>
      <span className="battle-floating-description">{text}</span>
    </div>
  );
}

export default function BattleFloatingText({ roster }) {
  const floating = useBattleStore((s) => s.floating);
  const consume = useBattleStore((s) => s.consumeFloating);
  const mobile = useIsMobile();
  // 同時最多顯示 3 則（避免洗版），其餘留在佇列排隊
  const visible = floating.slice(0, 3);
  const playersMeta = Object.entries(roster ?? {}).map(([id, player]) => ({ id, playerName: player.player }));

  return (
    <div className="battle-floating-notices" data-mobile={mobile} style={{ "--battle-floating-safe-top": SAFE_TOP + "px" }}>
      {visible.map((ev) => (
        <FloatingItem key={ev.id} ev={ev} onDone={consume} playersMeta={playersMeta} />
      ))}
    </div>
  );
}
