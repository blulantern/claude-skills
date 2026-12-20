#!/usr/bin/env node
// Dump a point sample of a GLB's visible exterior (all meshes, world space, glTF metres) for silhouette fitting
// and part masks in Python (models/<id>/gen/silfit.py). Interior/hidden parts can be excluded by name substring.
// Usage: node tools/inspect/point-dump.mjs <glb> <out.bin> [--max 400000] [--skip int-,biw-,battery]
//   out.bin: float32 [x, y, z, partIndex] per point; out.bin.json lists the part names (index order).
//   Part = top-level spec part of the node (mesh name before '__', walking up parents).
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const [, , glb, out, ...rest] = process.argv;
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
const MAX = +opt('max', 400000);
const skip = opt('skip', 'int-,biw-,battery,subframe,drive-unit,halfshaft,lower-arm,upper-arm,air-damper,steering-rack,trunk-floor,cab-back,underbody-panel').split(',').filter(Boolean);
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(glb);
const names = [], idx = new Map(), tris = [];
// part = nearest node (self or ancestor) whose name looks like a spec part id (lower-case, before '__')
const parent = new Map();
for (const n of doc.getRoot().listNodes()) for (const c of n.listChildren()) parent.set(c, n);
const top = (n) => { for (let p = n; p; p = parent.get(p)) { const nm = p.getName().split('__')[0]; if (/^[a-z0-9][a-z0-9-]*$/.test(nm)) return nm; } return n.getName(); };
let area = 0;
for (const n of doc.getRoot().listNodes()) {
  const m = n.getMesh(); if (!m) continue;
  const part = top(n);
  if (skip.some((s) => part.startsWith(s) || part.includes(s))) continue;
  if (!idx.has(part)) { idx.set(part, names.length); names.push(part); }
  const pi = idx.get(part); const W = n.getWorldMatrix();
  const tf = (v) => [W[0] * v[0] + W[4] * v[1] + W[8] * v[2] + W[12], W[1] * v[0] + W[5] * v[1] + W[9] * v[2] + W[13], W[2] * v[0] + W[6] * v[1] + W[10] * v[2] + W[14]];
  for (const prim of m.listPrimitives()) {
    const P = prim.getAttribute('POSITION'), I = prim.getIndices(); if (!P) continue;
    const cnt = I ? I.getCount() : P.getCount(); const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
    for (let t = 0; t + 2 < cnt; t += 3) {
      P.getElement(I ? I.getScalar(t) : t, a); P.getElement(I ? I.getScalar(t + 1) : t + 1, b); P.getElement(I ? I.getScalar(t + 2) : t + 2, c);
      const A = tf(a), B = tf(b), C = tf(c);
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      area += ar; tris.push([A, B, C, ar, pi]);
    }
  }
}
// area-weighted sampling: n_t = ar / area * MAX (stochastic rounding), plus every triangle's centroid
const buf = []; let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
for (const [A, B, C, ar, pi] of tris) {
  let k = ar / area * MAX; k = Math.floor(k) + (rnd() < k % 1 ? 1 : 0); k = Math.max(k, 1);
  for (let j = 0; j < k; j++) {
    let r1 = rnd(), r2 = rnd(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
    buf.push(A[0] + r1 * (B[0] - A[0]) + r2 * (C[0] - A[0]), A[1] + r1 * (B[1] - A[1]) + r2 * (C[1] - A[1]), A[2] + r1 * (B[2] - A[2]) + r2 * (C[2] - A[2]), pi);
  }
}
fs.writeFileSync(out, Buffer.from(new Float32Array(buf).buffer));
fs.writeFileSync(out + '.json', JSON.stringify(names));
console.log(out, buf.length / 4, 'points,', names.length, 'parts');
