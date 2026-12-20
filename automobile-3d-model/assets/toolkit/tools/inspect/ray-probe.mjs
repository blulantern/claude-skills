// Debug probe: first part hit along rays from an eye point (spec mm) to target points (spec mm).
// Usage: node tools/inspect/ray-probe.mjs <glb> "ex,ey,ez" "tx,ty,tz;tx,ty,tz;..."
import { NodeIO } from '@gltf-transform/core';
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
THREE.Mesh.prototype.raycast = acceleratedRaycast;
const [glb, eyeS, tgtS] = process.argv.slice(2);
const toG = (s) => { const [x, y, z] = s.split(',').map(Number); return new THREE.Vector3(z / 1000, y / 1000, x / 1000); }; // spec -> glTF
const doc = await new NodeIO().registerExtensions(KHRONOS_EXTENSIONS).read(glb);
const meshes = [];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const M = new THREE.Matrix4().fromArray(node.getWorldMatrix());
  for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute('POSITION'), ix = prim.getIndices(); const pos = [];
    const v = new THREE.Vector3(); const pts = [];
    for (let i = 0; i < a.getCount(); i++) { const e = a.getElement(i, []); v.set(...e).applyMatrix4(M); pts.push(v.x, v.y, v.z); }
    const tri = ix ? ix.getArray() : [...Array(pts.length / 3).keys()];
    for (const k of tri) pos.push(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.boundsTree = new MeshBVH(g);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.name = node.getName(); meshes.push(m);
  }
}
const eye = toG(eyeS); const rc = new THREE.Raycaster(); rc.firstHitOnly = false;
for (const t of tgtS.split(';')) {
  const d = toG(t).sub(eye).normalize(); rc.set(eye, d);
  const hits = rc.intersectObjects(meshes, false).slice(0, 3).map((h) => `${h.object.name}@${Math.round(h.distance * 1000)}mm`);
  console.log(t.padEnd(18), hits.join('  '));
}
