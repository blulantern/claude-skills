import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const want = process.argv.slice(3);
for (const n of doc.getRoot().listNodes()) {
  const nm = n.getName();
  if (!want.some((w) => nm === w)) continue;
  const b = getBounds(n); const c = b.min.map((v, i) => +((v + b.max[i]) / 2).toFixed(4));
  console.log(nm, 'centre', c, 'min', b.min.map((v) => +v.toFixed(4)), 'max', b.max.map((v) => +v.toFixed(4)));
}
