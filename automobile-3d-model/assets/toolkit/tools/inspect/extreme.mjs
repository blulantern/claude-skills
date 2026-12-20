#!/usr/bin/env node
// Extreme vertex of a node along a direction, for photo landmarks (vehicle-photo-measurement step 3).
// Usage: node tools/inspect/extreme.mjs <glb> <node-name> <dx,dy,dz> [more dirs...]
//   Directions are in the SPEC frame (+X forward, +Y up, +Z vehicle-left); output point in spec mm.
//   Example: windshield top-left corner = extreme along 0,1,0.6
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
let draco3d = null; try { draco3d = (await import('draco3dgltf')).default; } catch { /* not installed */ }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
if (draco3d) io.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const [, , glb, name, ...dirs] = process.argv;
const doc = await io.read(glb);
const node = doc.getRoot().listNodes().find((n) => n.getName() === name);
if (!node) { console.error('no node', name); process.exit(1); }
const pts = [];
node.traverse((n) => {
  const m = n.getMesh(); if (!m) return;
  const W = n.getWorldMatrix();
  for (const prim of m.listPrimitives()) {
    const a = prim.getAttribute('POSITION'); const v = [0, 0, 0];
    for (let i = 0; i < a.getCount(); i++) {
      a.getElement(i, v);
      const x = W[0] * v[0] + W[4] * v[1] + W[8] * v[2] + W[12], y = W[1] * v[0] + W[5] * v[1] + W[9] * v[2] + W[13], z = W[2] * v[0] + W[6] * v[1] + W[10] * v[2] + W[14];
      pts.push([z * 1000, y * 1000, x * 1000]); // glTF (x=left, y, z=fwd) m -> spec (X, Y, Z) mm
    }
  }
});
for (const d of dirs) {
  const k = d.split(',').map(Number); let best = null, bv = -Infinity;
  for (const p of pts) { const s = p[0] * k[0] + p[1] * k[1] + p[2] * k[2]; if (s > bv) { bv = s; best = p; } }
  console.log(name, d, '->', best.map((v) => Math.round(v)).join(', '));
}
