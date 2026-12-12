import { Vector3 } from 'three';
import { fountainSim, worldX, worldZ, WORLD_BOUNDS, WORLD_SCALE } from './coordinateMapping.js';
import { pointInPoly } from './mapShapePrimitives.js';
import { HEIGHT, LAYER_Y } from './mapVisualStyle.js';

const riftSamplers = new WeakMap();

export function buildRiftGroundSampler(scene) {
  if (riftSamplers.has(scene)) return riftSamplers.get(scene);

  // Names and fountain cap dimensions come from art/moba-rift/build_rift.py.
  // Lanes, river and jungle are painted on the same mesh in the current GLB.
  const fountains = ['blue', 'red'].map((side) => {
    const point = fountainSim(side);
    return { x: worldX(point.x), z: worldZ(point.y) };
  });
  const radiusSquared = (5.5 * WORLD_SCALE + 0.001) ** 2;
  const withinFountain = (point, f) => (point.x - f.x) ** 2 + (point.z - f.z) ** 2 <= radiusSquared;
  const triangles = [];
  const [a, b, c] = Array.from({ length: 3 }, () => new Vector3());
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    const floor = mesh.name === 'Rift_Ground';
    if (!mesh.isMesh || (!floor && !/^Rift_(stone|blue|red)_/.test(mesh.name))) return;
    const vertices = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    for (let i = 0; i < (index?.count ?? vertices.count); i += 3) {
      a.fromBufferAttribute(vertices, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld).multiplyScalar(WORLD_SCALE);
      b.fromBufferAttribute(vertices, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld).multiplyScalar(WORLD_SCALE);
      c.fromBufferAttribute(vertices, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld).multiplyScalar(WORLD_SCALE);
      const abX = b.x - a.x, abZ = b.z - a.z, acX = c.x - a.x, acZ = c.z - a.z;
      const determinant = acX * abZ - abX * acZ;
      if (Math.abs(determinant) <= 1e-8) continue; // Rift caps use double-sided materials.
      // Fountain caps share material batches with blocking fortress ornament.
      if (!floor && (Math.max(a.y, b.y, c.y) > 0.096 * WORLD_SCALE ||
        !fountains.some((f) => withinFountain(a, f) && withinFountain(b, f) && withinFountain(c, f)))) continue;
      triangles.push({
        x: a.x, y: a.y, z: a.z, abX, abY: b.y - a.y, abZ, acX, acY: c.y - a.y, acZ, determinant,
        minX: Math.min(a.x, b.x, c.x), maxX: Math.max(a.x, b.x, c.x),
        minZ: Math.min(a.z, b.z, c.z), maxZ: Math.max(a.z, b.z, c.z),
      });
    }
  });

  const sample = (x, z) => {
    let height = -Infinity;
    for (const t of triangles) {
      if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
      const dx = x - t.x, dz = z - t.z;
      const u = (t.acX * dz - dx * t.acZ) / t.determinant;
      const v = (dx * t.abZ - t.abX * dz) / t.determinant;
      if (u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7) {
        height = Math.max(height, t.y + u * t.abY + v * t.acY);
      }
    }
    return Number.isFinite(height) ? height : LAYER_Y.bedrock;
  };
  riftSamplers.set(scene, sample);
  return sample;
}

export function buildBlockoutGroundSampler(terrain, { bush, towers }) {
  const layers = terrain.groundLayers.filter((layer) =>
    (bush || layer.kind !== 'bush') && (towers || layer.kind !== 'tower_pad'));
  for (const { poly } of terrain.meta.nexus ?? []) layers.push({ poly, y: HEIGHT.base_platform });
  const surfaces = layers.sort((a, b) => b.y - a.y)
    .map(({ poly, y }) => ({
      poly, y, minX: Math.min(...poly.map((p) => p.x)), maxX: Math.max(...poly.map((p) => p.x)),
      minY: Math.min(...poly.map((p) => p.y)), maxY: Math.max(...poly.map((p) => p.y)),
    }));
  return (worldX, worldZ) => {
    const x = worldX / WORLD_SCALE + WORLD_BOUNDS.centerX;
    const z = worldZ / WORLD_SCALE + WORLD_BOUNDS.centerY;
    for (const surface of surfaces) {
      if (x >= surface.minX && x <= surface.maxX && z >= surface.minY && z <= surface.maxY &&
        pointInPoly(x, z, surface.poly)) return surface.y;
    }
    return LAYER_Y.bedrock;
  };
}
