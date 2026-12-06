// ============================================================================
//  tools/rv2/rv2_revive_probe.js — TD-85 (Hero Revive v2 Final Release, 2026-12-06). Dependency-free: loaded by Node tools AND by the v30
//  preview hook (tools/rv2/rv2_preview_hook.js) inside Chrome / Firefox / WebKit.
//
//  attachReviveProbe(engine, { dom }) observes every revive cast (heroSkills mechanic "revive-target") of the engine it is attached to and
//  records, per event, the target's state at the start of that tick and right after the cast:
//    dead → alive, hp ratio, deathAt cleared, natural respawn still pending, every skill cooldown (heroSkillReadyAt) byte-for-byte kept,
//    every negative status of the previous life cleared (9 timed statuses, item grievous / slow, passive DoT, pending root-dot).
//  With { dom: true } (UI only) it also samples the observer HUD text of every seat every 100 ms (`[data-testid="observer-hero"][data-seat]`)
//  and attaches to each event the samples from 4 s before to 4 s after the cast (simulation time) ⇒ the death / revive presentation.
//
//  Observation never changes a match: tick and pushFx are wrapped as NON-enumerable own properties (state digests walk enumerable keys),
//  every read is a plain property read (items.stateOf is a Map lookup), and every probe error is swallowed.
// ============================================================================

export const RV2_PROBE_VERSION = "rv2-probe.v1";
const NEG_SKILL = ["Control", "Root", "Silence", "Slow", "Taunt", "Mark"];
const NEG_PLAIN = ["redSlowUntil", "igniteUntil", "healCutUntil"];
const hidden = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: false, configurable: true, writable: true });

/** Negative statuses active on `p` at engine time e.t (the previous-life set v30 clears). */
export function negativeStatusesOf(e, p) {
  const t = e.t, out = [];
  for (const k of NEG_SKILL) if ((p[`heroSkill${k}Until`] ?? 0) > t) out.push(k);
  for (const k of NEG_PLAIN) if ((p[k] ?? 0) > t) out.push(k);
  const s = e.itemsOn ? e.items?.stateOf?.(p.id) : null;
  if (s?.grievous && t < s.grievous.until) out.push("itemGrievous");
  if (s?.slow && t < s.slow.until) out.push("itemSlow");
  if (Array.isArray(e._passiveDots) && e._passiveDots.some((d) => d.target === p)) out.push("passiveDot");
  if (Array.isArray(e.heroSkillPending) && e.heroSkillPending.some((x) => x.kind === "root-dot" && x.target === p)) out.push("pendingRootDot");
  return out;
}

const reviveSlotOf = (e, id) => Object.entries(e.heroSkills?.[id] ?? {}).find(([, r]) => r?.mechanic === "revive-target")?.[0] ?? null;
const sameMap = (a, b) => { const ka = Object.keys(a).sort(), kb = Object.keys(b).sort(); return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]); };

//  roster = MatchSetup.roster ({ b1: { heroId }, … }); engine players carry no hero id.
export function attachReviveProbe(e, { dom = false, domWindowSec = 4, roster = null } = {}) {
  const heroOf = (id) => roster?.[id]?.heroId ?? null;
  const casters = e.players.map((p) => ({ p, slot: reviveSlotOf(e, p.id) })).filter((x) => x.slot);
  const out = {
    probe: RV2_PROBE_VERSION, reviveV30: !!e._reviveV30, reviveV29: !!e._reviveV29,
    casters: casters.map((c) => ({ id: c.p.id, heroId: heroOf(c.p.id), side: c.p.side, slot: c.slot })),
    events: [], errors: [],
  };
  let pre = new Map();
  const ring = [], pending = [];
  const origTick = e.tick, origFx = e.pushFx;
  hidden(e, "tick", function () {
    try {
      pre = new Map();
      for (const p of e.players) pre.set(p.id, { dead: !!p.dead, d: p.d ?? 0, deathAt: p.deathAt ?? null, respawn: p.respawn ?? null,
        readyAt: { ...(p.heroSkillReadyAt ?? {}) }, neg: negativeStatusesOf(e, p) });
    } catch (err) { out.errors.push(`pre:${String(err?.message ?? err)}`.slice(0, 160)); }
    return origTick.apply(this, arguments);
  });
  hidden(e, "pushFx", function (fx) {
    const r = origFx.apply(this, arguments);
    try {
      const c = casters.find((x) => x.p.id === fx?.sourceId && fx?.ability === `hero:${x.slot}`);
      if (c && fx.targetId) {
        const tgt = e.players.find((q) => q.id === fx.targetId), b = pre.get(fx.targetId) ?? null, rule = e.heroSkills?.[c.p.id]?.[c.slot] ?? {};
        const diedThisTick = !!b && !b.dead && !!tgt && (tgt.d ?? 0) > b.d;
        const after = tgt ? { dead: !!tgt.dead, hpRatio: tgt.maxHp ? tgt.hp / tgt.maxHp : null, deathAt: tgt.deathAt ?? null,
          readyAt: { ...(tgt.heroSkillReadyAt ?? {}) }, neg: negativeStatusesOf(e, tgt), respawn: tgt.respawn ?? null } : null;
        const ratio = rule.reviveHpRatio;
        const ev = {
          t: e.t, caster: c.p.id, casterHero: heroOf(c.p.id), casterSide: c.p.side, slot: c.slot, target: fx.targetId, targetHero: heroOf(fx.targetId),
          reviveHpRatio: ratio ?? null, before: b && { dead: b.dead, diedThisTick, deathAt: b.deathAt, respawn: b.respawn, readyAt: b.readyAt, neg: b.neg }, after,
          checks: after && b ? {
            wasDead: b.dead || diedThisTick,
            aliveAfter: after.dead === false,
            hpRatio: Number.isFinite(ratio) && after.hpRatio >= ratio - 1e-9 && after.hpRatio < ratio + 0.05,
            deathAtCleared: after.deathAt === null,
            naturalRespawnPending: diedThisTick || (Number.isFinite(b.respawn) && b.respawn > 0),
            cooldownsKept: sameMap(b.readyAt, after.readyAt),
            negCleared: after.neg.length === 0,
          } : null,
        };
        if (ev.checks) ev.ok = Object.values(ev.checks).every(Boolean);
        out.events.push(ev);
        if (dom) pending.push(ev);
      }
    } catch (err) { out.errors.push(`fx:${String(err?.message ?? err)}`.slice(0, 160)); }
    return r;
  });

  //  DOM presentation sampler (UI only)
  let timer = null;
  if (dom && typeof document !== "undefined") {
    timer = setInterval(() => {
      try {
        const seats = {};
        //  seat state as shown: the seat's "dead" class + the avatar badge (dead ⇒ respawn countdown 「Ns」 / 「陣亡」, alive ⇒ level)
        for (const n of document.querySelectorAll('[data-testid="observer-hero"][data-seat]')) {
          seats[n.dataset.seat] = { dead: n.classList.contains("dead"), badge: (n.querySelector(".observer-avatar b")?.textContent ?? "").trim() };
        }
        ring.push({ t: e.t, seats });
        while (ring.length && ring[0].t < e.t - 2 * domWindowSec) ring.shift();
        for (let i = pending.length - 1; i >= 0; i--) {
          const ev = pending[i];
          if (e.t >= ev.t + domWindowSec || e.over) {
            ev.dom = ring.filter((s) => s.t >= ev.t - domWindowSec && s.t <= ev.t + domWindowSec).map((s) => ({ t: s.t, text: s.seats[ev.target] ?? null }));
            pending.splice(i, 1);
          }
        }
      } catch (err) { out.errors.push(`dom:${String(err?.message ?? err)}`.slice(0, 160)); }
    }, 100);
  }
  return { out, stop() { if (timer) clearInterval(timer); timer = null; for (const ev of pending.splice(0)) ev.dom = ev.dom ?? null; } };
}
