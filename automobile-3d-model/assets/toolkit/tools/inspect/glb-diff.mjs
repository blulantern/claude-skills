#!/usr/bin/env node
// Regression diff of two GLBs (e.g. a model rebuilt with a changed toolkit vs its previous build): per mesh node
// triangle count, world bounds and a quantized position checksum; materials by name.
// Usage: node tools/inspect/glb-diff.mjs <old.glb> <new.glb> [--tol-mm 1] [--json out.json]
// Exit 0 when identical within tolerance, 1 when they differ.
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const tol = Number(opt('--tol-mm', 1)) / 1000, jsonOut = opt('--json', null);
const [fa, fb] = args;
if (!fa || !fb) { console.error('usage: glb-diff.mjs <old.glb> <new.glb> [--tol-mm 1] [--json out.json]'); process.exit(2); }

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

async function summarize(file) {
  const doc = await io.read(file), root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const nodes = new Map(), dup = new Map();
  scene.traverse((n) => {
    const m = n.getMesh(); if (!m) return;
    let tris = 0, sum = 0; const verts = [];
    for (const p of m.listPrimitives()) {
      const pos = p.getAttribute('POSITION'), idx = p.getIndices();
      tris += (idx ? idx.getCount() : pos.getCount()) / 3;
      const a = pos.getArray(); // local-space checksum, quantized to 0.1 mm so float noise does not count
      verts.push(a);
      for (let i = 0; i < a.length; i++) sum += Math.round(a[i] * 1e4) * ((i % 3) + 1);
    }
    const b = getBounds(n);
    let key = n.getName(); const k = (dup.get(key) ?? 0) + 1; dup.set(key, k); if (k > 1) key += `#${k}`;
    nodes.set(key, { tris, bb: [...b.min, ...b.max], sum, verts, mats: [...new Set(m.listPrimitives().map((p) => p.getMaterial()?.getName()))].sort().join('|') });
  });
  return { nodes, mats: new Set(root.listMaterials().map((m) => m.getName())) };
}

const [A, B] = await Promise.all([summarize(fa), summarize(fb)]);
const out = { removed: [], added: [], changed: [], mats_removed: [], mats_added: [] };
for (const [k, a] of A.nodes) {
  const b = B.nodes.get(k);
  if (!b) { out.removed.push(k); continue; }
  const dbb = Math.max(...a.bb.map((v, i) => Math.abs(v - b.bb[i])));
  const why = [];
  if (a.tris !== b.tris) why.push(`tris ${a.tris}->${b.tris}`);
  if (dbb > tol) why.push(`bounds moved ${(dbb * 1000).toFixed(1)} mm`);
  let dv = null; // max per-vertex displacement (mm) when both meshes have the same vertex layout
  if (a.sum !== b.sum && a.verts.length === b.verts.length && a.verts.every((v, i) => v.length === b.verts[i].length)) {
    dv = 0;
    for (let k = 0; k < a.verts.length; k++) { const u = a.verts[k], w = b.verts[k]; for (let i = 0; i < u.length; i += 3) dv = Math.max(dv, Math.hypot(u[i] - w[i], u[i + 1] - w[i + 1], u[i + 2] - w[i + 2])); }
    dv *= 1000;
  }
  if (dbb <= tol && a.sum !== b.sum) why.push(dv === null ? 'vertices moved (within bounds)' : `vertices moved up to ${dv.toFixed(1)} mm`);
  if (a.mats !== b.mats) why.push(`mats ${a.mats} -> ${b.mats}`);
  if (why.length) out.changed.push({ node: k, why: why.join('; '), max_bb_mm: +(dbb * 1000).toFixed(2), max_vertex_mm: dv === null ? null : +dv.toFixed(2) });
}
for (const k of B.nodes.keys()) if (!A.nodes.has(k)) out.added.push(k);
for (const m of A.mats) if (!B.mats.has(m)) out.mats_removed.push(m);
for (const m of B.mats) if (!A.mats.has(m)) out.mats_added.push(m);

const triOf = (S) => [...S.nodes.values()].reduce((s, n) => s + n.tris, 0);
out.summary = { nodes: [A.nodes.size, B.nodes.size], tris: [triOf(A), triOf(B)], removed: out.removed.length, added: out.added.length, changed: out.changed.length };
console.log(`nodes ${A.nodes.size} -> ${B.nodes.size}, tris ${out.summary.tris[0]} -> ${out.summary.tris[1]}`);
console.log(`removed ${out.removed.length}, added ${out.added.length}, changed ${out.changed.length}, materials -${out.mats_removed.length} +${out.mats_added.length}`);
for (const k of out.removed.slice(0, 40)) console.log(`  - ${k}`);
for (const k of out.added.slice(0, 40)) console.log(`  + ${k}`);
for (const c of out.changed.slice(0, 80)) console.log(`  ~ ${c.node}: ${c.why}`);
if (out.mats_removed.length || out.mats_added.length) console.log(`  materials -[${out.mats_removed}] +[${out.mats_added}]`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1));
process.exit(out.removed.length || out.added.length || out.changed.length || out.mats_removed.length || out.mats_added.length ? 1 : 0);
