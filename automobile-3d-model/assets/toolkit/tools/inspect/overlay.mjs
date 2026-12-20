#!/usr/bin/env node
// Outline overlay: built GLB silhouette vs the DWG view envelopes (side top/bottom, plan half-width,
// front half-width), with deviation statistics in mm. Writes reports/overlay-<view>.svg/.png and
// reports/overlay.json. Usage: node tools/inspect/overlay.mjs <id> [--bin 10]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { THREE } from '../lib/geom.mjs';
import { loadModel } from '../lib/assemble.mjs';
import { loadBlueprint } from '../lib/blueprint.mjs';
import { loadGLB } from '../lib/validate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [, , id, ...rest] = process.argv;
if (!id) { console.error('usage: overlay.mjs <id> [--bin mm]'); process.exit(2); }
const BIN = Number(rest[rest.indexOf('--bin') + 1]) || 10;
const { spec, dir } = loadModel(root, id);
const bpx = loadBlueprint(dir, spec.blueprint);
const gltf = await loadGLB(path.join(dir, 'build', `${id}.glb`));
const scene = gltf.scene; scene.updateMatrixWorld(true);
const accessory = new Set(spec.parts.filter((p) => p.category === 'accessory').map((p) => p.id));
// skin vs drawing: interior, frame and body-in-white are not part of the drawn outline
const skip = (o) => { for (let q = o; q; q = q.parent) { if (accessory.has(q.name) || q.name === 'wheel-liners' || ['interior', 'frame', 'body_in_white'].includes(q.userData?.assembly)) return true; } return false; };
const pts = []; const isMirror = (o) => { for (let q = o; q; q = q.parent) if (/mirror-(housing|arm)/.test(q.name)) return true; return false; };
const v = new THREE.Vector3();
scene.traverse((o) => {
  if (!o.isMesh || skip(o)) return;
  // sample vertices and points along triangle edges (long triangles would leave envelope bins empty)
  const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
  const P = g.getAttribute('position'), mir = isMirror(o), a = new THREE.Vector3(), b = new THREE.Vector3();
  const push = (q) => pts.push([q.z * 1000, q.y * 1000, q.x * 1000, mir]); // glTF -> spec (X, Y, Z) mm
  for (let t = 0; t < P.count; t += 3) for (let e = 0; e < 3; e++) {
    a.fromBufferAttribute(P, t + e).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, t + ((e + 1) % 3)).applyMatrix4(o.matrixWorld);
    const n = Math.max(1, Math.ceil((a.distanceTo(b) * 1000) / (BIN * 0.8)));
    for (let k = 0; k < n; k++) push(v.copy(a).lerp(b, k / n));
  }
});
// DWG envelopes (drawing coordinates), wheels and mirrors excluded where they would dominate
const dense = (pls, step = 4) => { const o = []; for (const pl of pls) for (let i = 0; i < pl.length - 1; i++) { const a = pl[i], b = pl[i + 1]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k <= n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return o; };
const side = bpx.views.side, W = side.wheels;
const notWheel = (p) => !W || W.centres.every((c) => Math.hypot(p[0] - c[0], p[1] - c[1]) > W.tyreRadius + 4);
const env = (arr, keyIdx, valIdx, fnIdx) => { const m = new Map(); for (const p of arr) { const k = Math.round(p[keyIdx] / BIN); const cur = m.get(k); const val = p[valIdx]; m.set(k, cur === undefined ? val : fnIdx(cur, val)); } return m; };
const views = {};
// side: X -> top / bottom (model, mm) vs drawing (u -> X via anchors)
{
  const dp = dense(side.polylines).filter(notWheel).map(([u, vv]) => [bpx.mapU(u), vv]);
  const mp = pts.filter((p) => !p[3]).map((p) => [p[0], p[1]]);
  const R = (spec.dimensions.tire_outer_diameter?.value ?? 700) / 2;
  const axles = [0, -spec.dimensions.wheelbase.value];
  const mpNoWheel = mp.filter(([x, y]) => axles.every((ax) => Math.hypot(x - ax, y - R) > R + 6));
  views.side = { drawing: { top: env(dp, 0, 1, Math.max), bottom: env(dp.filter((p) => p[1] > 120), 0, 1, Math.min) }, model: { top: env(mp, 0, 1, Math.max), bottom: env(mpNoWheel, 0, 1, Math.min) } };
}
// top: X -> half width (mirrors excluded both sides)
{
  const top = bpx.views.top;
  const ex = spec.body_shell?.plan_half?.exclude_u ?? [];
  const dp = dense(top.polylines).filter(([u]) => !ex.some(([a, b]) => bpx.topU(u) >= a && bpx.topU(u) <= b)).map(([u, w]) => [bpx.mapU(bpx.topU(u)), Math.abs(w)]);
  const mxs = ex.map(([a, b]) => [bpx.mapU(b), bpx.mapU(a)]);
  const mp = pts.filter((p) => !p[3] && !mxs.some(([lo, hi]) => p[0] >= lo && p[0] <= hi)).map((p) => [p[0], Math.abs(p[2])]);
  views.top = { drawing: { half: env(dp, 0, 1, Math.max) }, model: { half: env(mp, 0, 1, Math.max) } };
}
// front: Y -> half width (mirrors excluded)
{
  const fr = bpx.views.front;
  const bodyHalf = (spec.dimensions.overall_width_excl_mirrors?.value ?? 1e9) / 2 + 12;
  const dp = dense(fr.polylines).map(([w, vv]) => [vv, Math.abs(w)]).filter(([, w]) => w <= bodyHalf); // drop mirror lines
  const mp = pts.filter((p) => !p[3]).map((p) => [p[1], Math.abs(p[2])]);
  views.front = { drawing: { half: env(dp, 0, 1, Math.max) }, model: { half: env(mp, 0, 1, Math.max) } };
}
const stats = {};
if (rest.includes('--probe')) { const at = rest[rest.indexOf('--probe') + 1].split(',').map(Number); for (const x of at) { const k = Math.round(x / BIN); console.log('probe', x, 'side top drawing', views.side.drawing.top.get(k), 'model', views.side.model.top.get(k)); } }
const svgs = {};
for (const [name, V] of Object.entries(views)) {
  stats[name] = {};
  let paths = '';
  const all = [];
  for (const k of Object.keys(V.drawing)) {
    const d = V.drawing[k], m = V.model[k];
    const keys = [...d.keys()].filter((q) => m.has(q)).sort((a, b) => a - b);
    const dev = keys.map((q) => m.get(q) - d.get(q));
    const ad = dev.map(Math.abs).sort((a, b) => a - b);
    const worst = keys[dev.map(Math.abs).indexOf(ad.at(-1))];
    stats[name][k] = { samples: keys.length, mean_abs_mm: +(ad.reduce((a, b) => a + b, 0) / ad.length).toFixed(1), p95_mm: +ad[Math.floor(ad.length * 0.95)].toFixed(1), max_mm: +ad.at(-1).toFixed(1), worst_at_mm: worst * BIN };
    const line = (mp, col, w) => { const ks = [...mp.keys()].sort((a, b) => a - b); return `<path d="${ks.map((q, i) => `${i ? 'L' : 'M'}${q * BIN},${-mp.get(q)}`).join('')}" stroke="${col}" stroke-width="${w}" fill="none"/>`; };
    paths += line(d, '#d22', 6) + line(m, '#16c', 3);
    for (const q of keys) all.push([q * BIN, d.get(q)], [q * BIN, m.get(q)]);
  }
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 80, Math.max(...xs) + 80, Math.min(...ys) - 80, Math.max(...ys) + 80];
  svgs[name] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${-y1} ${x1 - x0} ${y1 - y0}" width="1800"><rect x="${x0}" y="${-y1}" width="${x1 - x0}" height="${y1 - y0}" fill="#fff"/>${paths}<text x="${x0 + 20}" y="${-y1 + 60}" font-size="40" fill="#333">${id} ${name}: red = DWG envelope, blue = built GLB; ${{ side: 'x = spec X (front at right), y = height', top: 'x = spec X (front at right), y = half-width', front: 'x = height, y = half-width' }[name]} (${JSON.stringify(stats[name])})</text></svg>`;
}
const out = path.join(dir, 'reports');
fs.mkdirSync(out, { recursive: true });
for (const [name, s] of Object.entries(svgs)) { const f = path.join(out, `overlay-${name}.svg`); fs.writeFileSync(f, s); spawnSync('magick', [f, f.replace('.svg', '.png')]); }
fs.writeFileSync(path.join(out, 'overlay.json'), JSON.stringify({ when: new Date().toISOString(), bin_mm: BIN, note: 'deviation = model - drawing envelope, per bin; spec X for side/top, Y for front', stats }, null, 1));
console.log(JSON.stringify(stats, null, 1));
