// Debug probe: list vertices of nodes (name prefix) whose |vehicle-left| exceeds a half-width (mm). Usage: node tools/inspect/extent-probe.mjs <glb> <prefix> <half_mm>
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
const io = new NodeIO();
const doc = await io.read(process.argv[2]);
const lim = +process.argv[4];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh || !node.getName().startsWith(process.argv[3])) continue;
  const M = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute('POSITION'); let n = 0, ex = [];
    for (let i = 0; i < a.getCount(); i++) { const p = a.getElement(i, []); const x = M[0]*p[0]+M[4]*p[1]+M[8]*p[2]+M[12], y = M[1]*p[0]+M[5]*p[1]+M[9]*p[2]+M[13], z = M[2]*p[0]+M[6]*p[1]+M[10]*p[2]+M[14];
      if (Math.abs(x) * 1000 > lim) { n++; if (ex.length < 4) ex.push([Math.round(z*1000), Math.round(y*1000), Math.round(x*1000)]); } }
    if (n) console.log(node.getName(), n, 'e.g. specXYZ', JSON.stringify(ex));
  }
}
