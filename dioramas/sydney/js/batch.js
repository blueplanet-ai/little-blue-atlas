import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function flipWinding(geo) {
  for (const attr of Object.values(geo.attributes)) {
    const { array, itemSize } = attr;
    for (let v = 0; v < attr.count; v += 3) {
      for (let c = 0; c < itemSize; c++) {
        const b = (v + 1) * itemSize + c;
        const d = (v + 2) * itemSize + c;
        [array[b], array[d]] = [array[d], array[b]];
      }
    }
  }
}

/**
 * Merges the meshes under `root` that share a material into one mesh each, so the
 * hundreds of small parts of a landmark cost a handful of draw calls.
 *
 * Only call it on things whose parts never move relative to `root`. Subtrees in `skip`
 * and subtrees hidden at build time (seasonal props) are left where they are; hidden
 * ones are merged within themselves, so toggling them still works.
 */
export function mergeStatic(root, skip = new Set()) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const nested = [];

  (function collect(obj) {
    for (const child of obj.children) {
      if (skip.has(child)) continue;
      if (!child.visible) {
        nested.push(child);
        continue;
      }
      if (child.isMesh && !child.isInstancedMesh && !Array.isArray(child.material)) {
        const key = [
          child.material.uuid,
          child.castShadow,
          child.receiveShadow,
          child.renderOrder,
          Object.entries(child.geometry.attributes).map(([n, a]) => n + a.itemSize + a.array.constructor.name + a.normalized).sort().join(),
        ].join('|');
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(child);
      }
      collect(child);
    }
  })(root);

  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((mesh) => {
      const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      const matrix = new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
      geo.applyMatrix4(matrix);
      if (matrix.determinant() < 0) flipWinding(geo);
      geo.morphAttributes = {};
      return geo;
    });
    const geometry = mergeGeometries(parts, false);
    if (!geometry) continue;
    const [first] = meshes;
    const merged = new THREE.Mesh(geometry, first.material);
    merged.name = first.name;
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    merged.renderOrder = first.renderOrder;
    merged.frustumCulled = meshes.every((m) => m.frustumCulled);
    for (const mesh of meshes) {
      // Keep any children in place: only the mesh itself has moved into the batch
      const holder = new THREE.Group();
      if (mesh.children.length) {
        holder.position.copy(mesh.position);
        holder.quaternion.copy(mesh.quaternion);
        holder.scale.copy(mesh.scale);
        holder.add(...mesh.children);
        mesh.parent.add(holder);
      }
      mesh.removeFromParent();
    }
    root.add(merged);
  }

  nested.forEach((child) => mergeStatic(child, skip));
}
