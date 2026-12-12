// 僅取最近一個正式大招的施法與落點；舊重播缺少兩端時沿用原導播。
export function recentUltimateShot(snapshot) {
  let latest = null;
  for (const fx of snapshot?.fx ?? []) {
    const age = snapshot.ts - fx.at;
    if (!(age >= 0 && age < 2) || fx.ability !== 'hero:R' || !fx.skillId?.endsWith(':R')) continue;
    if (![fx.pos?.x, fx.pos?.y, fx.target?.x, fx.target?.y].every(Number.isFinite)) continue;
    if (!latest || fx.at > latest.at) latest = fx;
  }
  if (!latest) return null;
  return {
    x: (latest.pos.x + latest.target.x) * 0.5, y: (latest.pos.y + latest.target.y) * 0.5,
    span: Math.hypot(latest.pos.x - latest.target.x, latest.pos.y - latest.target.y),
  };
}
