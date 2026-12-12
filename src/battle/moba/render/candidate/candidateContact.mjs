import { Vector3 } from 'three';

const axes = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  [0, -1, -1], [0, -1, 1], [0, 1, -1], [0, 1, 1],
  [1, -1, 0], [-1, -1, 0],
];
const soleAxes = axes.slice(6, 8).concat([[0, -1, 0], [1, -1, 0], [-1, -1, 0]]);

function extremalIndices(points, directions) {
  const indices = new Set();
  for (const [x, y, z] of directions) {
    let best = -Infinity;
    let winner;
    for (let i = 0; i < points.length; i += 4) {
      const distance = x * points[i + 1] + y * points[i + 2] + z * points[i + 3];
      if (distance > best) {
        best = distance;
        winner = points[i];
      }
    }
    if (winner !== undefined) indices.add(winner);
  }
  return [...indices];
}

const footBoneName = /^(?:foot|toe(?:base)?)[._ -]?[lr]$/i;

// Bone-weighted samples retain their real skinned positions at runtime.
export function buildContactIndices(model) {
  const points = new Vector3();
  const contacts = new Map();
  model.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const bones = mesh.isSkinnedMesh ? mesh.skeleton.bones : [];
    const footIndices = new Set();
    bones.forEach((bone, i) => { if (footBoneName.test(bone.name)) footIndices.add(i); });
    const groups = new Map();
    const feet = new Map();
    for (let i = 0; i < position.count; i++) {
      const values = [i, ...points.fromBufferAttribute(position, i)];
      let group = -1;
      if (skinIndex && skinWeight && bones.length) {
        let highest = -Infinity;
        for (let j = 0; j < 4; j++) {
          const weight = skinWeight.getComponent(i, j);
          const bone = skinIndex.getComponent(i, j);
          if (weight > highest) {
            highest = weight;
            group = bone;
          }
          if (weight >= 0.35 && footIndices.has(bone)) {
            if (!feet.has(bone)) feet.set(bone, []);
            feet.get(bone).push(...values);
          }
        }
      }
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(...values);
    }
    const body = [...new Set([...groups.values()].flatMap((vertices) => extremalIndices(vertices, axes)))];
    const soles = [...new Set([...feet.values()].flatMap((vertices) => extremalIndices(vertices, soleAxes)))];
    contacts.set(mesh.uuid, { body, soles });
  });
  return contacts;
}

export function createContactSolver(template, model, indices) {
  const list = [];
  let hasSoles = false;
  const walk = (source, clone) => {
    const entry = indices.get(source.uuid);
    if (entry) {
      list.push({ mesh: clone, ...entry });
      hasSoles ||= entry.soles.length > 0;
    }
    source.children.forEach((child, i) => walk(child, clone.children[i]));
  };
  walk(template, model);
  const vertex = new Vector3();
  return (surface, dead) => {
    let correction = -Infinity;
    for (const { mesh, body, soles } of list) {
      for (const index of dead || !hasSoles ? body : soles) {
        mesh.getVertexPosition(index, vertex).applyMatrix4(mesh.matrixWorld);
        correction = Math.max(correction, surface(vertex.x, vertex.z) - vertex.y);
      }
    }
    return Number.isFinite(correction) ? correction : 0;
  };
}
