const localMode = import.meta.env.DEV && import.meta.env.MODE === "hero-combat-local";
export const localCombatEnabled = localMode;
const params = localMode ? new URLSearchParams(location.search) : null;
const knownHeroes = new Set(["leiting", "dianguang", "bingshuang", "stoneguard"]);
const ownerPreview = localMode && !location.search && location.pathname.endsWith('/hero-combat-local.html');

export const combatModels = localMode && params.get("hcModels") !== "0";
export const combatPost = !localMode || (!ownerPreview && params.get("hcPost") !== "0");
export const combatFx = !localMode || params.get("hcFx") !== "0";
export const combatSocket = localMode && params.get("hcSocket") !== "0";
export const combatBatch = !localMode || params.get("hcBatch") !== "0";

export function combatMultisampling(quality) {
  const override = params?.get("hcMsaa");
  return override === "0" || override === "4" ? Number(override) : quality === "high" ? 4 : 0;
}

const assetRoot = `${import.meta.env.BASE_URL}_hero-combat/`;
const legacyAssets = new Map([...knownHeroes].map((id) => [id, {
  url: `${assetRoot}models/${id}.glb`,
  version: 'round-4',
}]));

export async function loadCombatCatalog(signal) {
  const response = await fetch(`${assetRoot}catalog.json`, { signal, credentials: 'same-origin' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Hero catalogue unavailable (${response.status})`);
  return (await response.json()).heroes ?? null;
}

export function combatAssetRecord(heroId, catalog) {
  if (!combatModels || catalog === undefined) return null;
  const record = catalog ? Object.hasOwn(catalog, heroId) && catalog[heroId] : legacyAssets.get(heroId);
  return record?.url?.startsWith(`${assetRoot}models/${heroId}`) ? record : null;
}

export function exposeCombatAssetStatus(status) {
  if (telemetry) telemetry.assets = status;
}
const telemetry = localMode ? { models: Object.create(null), events: [], poses: Object.create(null) } : null;
const recordPoses = params?.get('hcQa') === '1';
const seen = localMode ? new Set() : null;
let lastSnapshot;
if (telemetry) window.__HERO_COMBAT_LOCAL__ = telemetry;

export function setCombatModelStatus(seat, heroId, status, version = null) {
  if (!telemetry) return;
  if (status) telemetry.models[seat] = { heroId, status, version };
  else delete telemetry.models[seat];
}

export function recordCombatSnapshot(snap) {
  if (!telemetry || lastSnapshot === snap || !snap) return;
  if (lastSnapshot && snap.ts < lastSnapshot.ts) {
    seen.clear();
    telemetry.events.length = 0;
    telemetry.socketUses = Object.create(null);
    telemetry.poses = Object.create(null);
  }
  lastSnapshot = snap;
  for (const event of snap.fx ?? []) {
    if (event.id == null || seen.has(event.id)) continue;
    const { id, at, ts, sourceId, targetId, skillId, ability, type, feedback, targetKind } = event;
    seen.add(id);
    telemetry.events.push({ id, ts: at ?? ts ?? snap.ts, observedTs: snap.ts, sourceId, targetId, skillId, ability, type, feedback, targetKind });
  }
  if (telemetry.events.length > 5000) {
    for (const event of telemetry.events.splice(0, 1000)) seen.delete(event.id);
  }
}

export function recordCombatPose(seat, heroId, pose) {
  if (!recordPoses || !pose.effect || !/^[QWER]$/.test(pose.state)) return;
  const key = `${seat}:${pose.state}`;
  if (telemetry.poses[key]) return;
  telemetry.poses[key] = {
    seat, heroId, slot: pose.state, effectId: pose.effect.id, time: pose.time,
    clip: pose.clip ?? null, rootPose: pose.recipe?.rootPose ?? null, authoredCurve: Boolean(pose.recipe?.artCurve),
  };
}

export function observeCombatCanvas(gl, multisampling) {
  if (!telemetry) return;
  const ctx = gl.getContext();
  const counters = { antialias: ctx.getContextAttributes()?.antialias, multisampling, lost: 0, restored: 0, fx: combatFx, batch: combatBatch, composer: combatPost };
  telemetry.context = counters;
  gl.domElement.addEventListener("webglcontextlost", () => { counters.lost++; });
  gl.domElement.addEventListener("webglcontextrestored", () => { counters.restored++; });
}
export function measureCombatRender(gl) {
  if (!telemetry || !gl.info.render.calls) return;
  const { render, memory } = gl.info;
  telemetry.render = {
    drawCalls: render.calls, triangles: render.triangles,
    geometries: memory.geometries, textures: memory.textures,
    jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
    measurement: "frame-total-including-post",
  };
}

export function recordCombatSocketUse(heroId, slot) {
  if (!telemetry) return;
  telemetry.socketUses ??= Object.create(null);
  const key = `${heroId}:${slot ?? "AA"}`;
  telemetry.socketUses[key] = (telemetry.socketUses[key] ?? 0) + 1;
}
