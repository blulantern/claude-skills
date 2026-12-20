#!/usr/bin/env node
// Clearance check: which hidden parts poke through the exterior?
// Usage: node tools/inspect/clearance.mjs <glb> [--margin 3] [--assemblies interior,body_in_white] [--stride 1] [--json out.json]
// For every vertex of the checked assemblies a ray is cast from the vehicle's centre axis (glTF x = 0, y = axis
// height, same z) out through the vertex. If the exterior (exterior_body, closures, glass_and_lighting,
// exterior_trim; wheels/tyres excluded) is hit closer than the vertex minus `margin`, the vertex is outside the
// skin. Reports per part: protruding vertex count, worst protrusion (mm) and where (spec X/Y/Z).
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const args = process.argv.slice(2);
const glb = args[0];
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const margin = +opt('margin', 3) / 1000;
const checked = new Set(opt('assemblies', 'interior,body_in_white').split(','));
const stride = +opt('stride', 1);
const SKIN = new Set(['exterior_body', 'closures', 'glass_and_lighting', 'exterior_trim']);

const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
const doc = await io.read(glb);
const skinPos = [], items = [], skinOwner = [];   // skinOwner: [first triangle index, partId]
let ymin = Infinity, ymax = -Infinity;
// resolve the assembly of a node: own extras, else nearest ancestor with extras.assembly
const parentOf = new Map();
for (const n of doc.getRoot().listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);
const extrasUp = (n) => { for (let q = n; q; q = parentOf.get(q)) { const e = q.getExtras?.() || {}; if (e.assembly) return e; } return {}; };
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const ex = extrasUp(node), asm = ex.assembly, pid = ex.partId ?? node.getName();
  if (!asm) continue;
  const M = new THREE.Matrix4().fromArray(node.getWorldMatrix());
  for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute('POSITION'), ix = prim.getIndices();
    const pts = []; const v = new THREE.Vector3();
    for (let i = 0; i < a.getCount(); i++) { const e = a.getElement(i, []); v.set(e[0], e[1], e[2]).applyMatrix4(M); pts.push(v.x, v.y, v.z); ymin = Math.min(ymin, v.y); ymax = Math.max(ymax, v.y); }
    // outer faces only: panel solids' back/edge/inner faces and seam ribbons lie inside the skin
    if (SKIN.has(asm) && !/wheel|tire|rim/.test(pid) && !/__(back|edge|inner|seams)$|__(bucket|housing|fin|grid|backing)/.test(node.getName())) {
      const tri = ix ? ix.getArray() : [...Array(pts.length / 3).keys()];
      skinOwner.push([skinPos.length / 9, pid]);
      for (const k of tri) skinPos.push(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]);
    } else if (checked.has(asm)) items.push({ pid, asm, pts });
  }
}
const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(skinPos, 3));
g.boundsTree = new MeshBVH(g);
const skin = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
const axisY = (ymin + ymax) / 2;
const rc = new THREE.Raycaster(); rc.firstHitOnly = true;
const res = new Map();
const o = new THREE.Vector3(), d = new THREE.Vector3();
for (const it of items) {
  for (let i = 0; i < it.pts.length; i += 3 * stride) {
    const x = it.pts[i], y = it.pts[i + 1], z = it.pts[i + 2];
    o.set(0, axisY, z); d.set(x, y - axisY, 0); const dist = d.length(); if (dist < 0.05) continue; d.divideScalar(dist);
    rc.set(o, d); rc.far = dist + 0.5;
    const hit = rc.intersectObject(skin)[0];
    const over = hit ? dist - hit.distance : 0; // > 0: vertex is beyond the first skin crossing
    if (hit && over > margin) {
      const r = res.get(it.pid) ?? { part: it.pid, assembly: it.asm, n: 0, worst_mm: 0, at_spec_mm: null, blocked_by: null };
      r.n++; if (over * 1000 > r.worst_mm) { r.worst_mm = Math.round(over * 1000); r.at_spec_mm = [Math.round(z * 1000), Math.round(y * 1000), Math.round(x * 1000)];
        let lo = 0; while (lo + 1 < skinOwner.length && skinOwner[lo + 1][0] <= Math.floor(hit.face.a / 3)) lo++; r.blocked_by = skinOwner[lo]?.[1]; }
      res.set(it.pid, r);
    }
  }
}
const out = [...res.values()].sort((a, b) => b.worst_mm - a.worst_mm);
console.log(`clearance: ${items.length} meshes checked (${[...checked]}), ${out.length} parts protrude beyond the skin (margin ${margin * 1000} mm)`);
for (const r of out) console.log(`  ${r.part.padEnd(32)} ${r.assembly.padEnd(14)} ${String(r.n).padStart(6)} vtx  worst ${String(r.worst_mm).padStart(4)} mm at X/Y/Z ${r.at_spec_mm}  (ray first hits ${r.blocked_by})`);
const j = opt('json', null); if (j) fs.writeFileSync(j, JSON.stringify(out, null, 1));
