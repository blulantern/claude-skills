#!/usr/bin/env node
// Structure report of any GLB: scene bounds, node tree (name, mesh, triangle count, material), materials with their
// texture slots, textures (size, mime). Usage: node tools/inspect/glb-report.mjs <file.glb> [--json out.json]
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
const [, , file, ...rest] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(file);
const root = doc.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const b = getBounds(scene);
console.log('bounds min', b.min.map((v) => +v.toFixed(3)), 'max', b.max.map((v) => +v.toFixed(3)));
const nodes = [];
const tri = (mesh) => mesh.listPrimitives().reduce((a, p) => a + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);
let total = 0;
scene.traverse((n) => {
  const m = n.getMesh();
  const t = m ? tri(m) : 0; total += t;
  let depth = 0; for (let p = n.getParentNode?.(); p; p = p.getParentNode?.()) depth++;
  const mats = m ? [...new Set(m.listPrimitives().map((p) => p.getMaterial()?.getName()))] : [];
  let bb = null; if (m) { const g = getBounds(n); bb = [g.min.map((v) => +v.toFixed(3)), g.max.map((v) => +v.toFixed(3))]; }
  nodes.push({ name: n.getName(), depth, tris: t, mats, bb });
});
console.log('nodes', nodes.length, 'triangles', total);
for (const n of nodes.filter((n) => n.tris)) console.log(`${'  '.repeat(Math.min(n.depth, 4))}${n.name}  tris ${n.tris}  mats ${n.mats.join('|')}  bb ${JSON.stringify(n.bb)}`);
console.log('\nmaterials', root.listMaterials().length);
for (const m of root.listMaterials()) {
  const tex = { base: m.getBaseColorTexture()?.getName() ?? m.getBaseColorTexture()?.getURI(), normal: m.getNormalTexture()?.getURI(), mr: m.getMetallicRoughnessTexture()?.getURI(), em: m.getEmissiveTexture()?.getURI() };
  console.log(`  ${m.getName()}  base ${m.getBaseColorFactor().map((v) => +v.toFixed(2))} met ${m.getMetallicFactor()} rough ${m.getRoughnessFactor()} alpha ${m.getAlphaMode()} tex ${JSON.stringify(tex)}`);
}
console.log('\ntextures', root.listTextures().length);
for (const t of root.listTextures()) { const s = t.getSize(); console.log(`  ${t.getName() || t.getURI()} ${t.getMimeType()} ${s ? s.join('x') : '?'}`); }
if (rest[0] === '--json') fs.writeFileSync(rest[1], JSON.stringify(nodes, null, 1));
