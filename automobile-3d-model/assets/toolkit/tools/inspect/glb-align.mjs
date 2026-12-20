#!/usr/bin/env node
// Write an aligned copy of a reference GLB in our glTF frame: p' = (p - origin) * scale, all scene roots wrapped in one node.
// Usage: node tools/inspect/glb-align.mjs <in.glb> <out.glb> --scale s --origin x,y,z
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const [, , inp, out, ...rest] = process.argv;
const opt = (k) => rest[rest.indexOf(`--${k}`) + 1];
const s = +opt('scale'), o = opt('origin').split(',').map(Number);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp);
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
const wrap = doc.createNode('REF_ALIGN').setScale([s, s, s]).setTranslation([-o[0] * s, -o[1] * s, -o[2] * s]);
for (const n of scene.listChildren()) { scene.removeChild(n); wrap.addChild(n); }
scene.addChild(wrap);
await io.write(out, doc);
console.log('wrote', out);
