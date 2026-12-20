#!/usr/bin/env node
// L1 body-shell check: build only the master skin, report per-zone triangle counts and outward winding,
// and export a zone-coloured GLB (one colour per zone) for the inspector.
// Usage: node tools/inspect/shell-zones.mjs <id> [out.glb]
//   then: node tools/inspect/inspect.mjs <out.glb> /tmp/zones front-3q,rear-3q,left,front,rear,top
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THREE, finalizeGeometry } from '../lib/geom.mjs';
import { loadModel } from '../lib/assemble.mjs';
import { loadBlueprint } from '../lib/blueprint.mjs';
import { buildBodyShell } from '../lib/body-shell.mjs';
import { exportGLB } from '../lib/export-glb.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [, , id, outArg] = process.argv;
if (!id) { console.error('usage: shell-zones.mjs <id> [out.glb]'); process.exit(2); }
const { spec, dir } = loadModel(root, id);
const bpx = loadBlueprint(dir, spec.blueprint);
const shell = buildBodyShell(spec.body_shell, bpx, spec.dimensions);

// body centre for the winding check: mid wheelbase, ~0.55 of the height
const cx = -spec.dimensions.wheelbase.value / 2, cy = 0.55 * spec.dimensions.overall_height.value;
const used = new Set(spec.parts.flatMap((p) => [].concat(p.construction?.params?.zone ?? [], p.construction?.params?.zones ?? [])));
const rows = [];
const g = new THREE.Group(); g.name = 'VEHICLE_ROOT';
let k = 0;
for (const [zone, pos] of [...shell.zones].sort((a, b) => a[0].localeCompare(b[0]))) {
  let out = 0, n = 0;
  for (let t = 0; t < pos.length; t += 9) {
    const u = [pos[t + 3] - pos[t], pos[t + 4] - pos[t + 1], pos[t + 5] - pos[t + 2]], v = [pos[t + 6] - pos[t], pos[t + 7] - pos[t + 1], pos[t + 8] - pos[t + 2]];
    const N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const c = [(pos[t] + pos[t + 3] + pos[t + 6]) / 3 - cx, (pos[t + 1] + pos[t + 4] + pos[t + 7]) / 3 - cy, (pos[t + 2] + pos[t + 5] + pos[t + 8]) / 3];
    if (N[0] * c[0] + N[1] * c[1] + N[2] * c[2] > 0) out++; n++;
  }
  rows.push({ zone, tris: n, outward_pct: n ? Math.round((100 * out) / n) : 0, built_by_part: used.has(zone) });
  const geo = finalizeGeometry(pos, { creaseDeg: 34 });
  geo.scale(0.001, 0.001, 0.001);
  const col = new THREE.Color().setHSL((k++ * 0.618) % 1, 0.65, 0.5);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, name: zone }));
  m.name = zone;
  g.add(m);
}
g.scale.set(1, 1, -1); g.rotation.y = -Math.PI / 2;
console.table(rows);
const unusedParts = [...used].filter((z) => !shell.zones.has(z));
if (unusedParts.length) console.log(`zones referenced by parts but EMPTY: ${unusedParts.join(', ')}`);
const notBuilt = rows.filter((r) => !r.built_by_part).map((r) => r.zone);
console.log(`zones not built by any part (openings or leftovers): ${notBuilt.join(', ') || '-'}`);
const out = outArg ?? path.join(dir, 'cache', 'shell-zones.glb');
await exportGLB(g, out);
console.log(`wrote ${path.relative(root, out)}`);
