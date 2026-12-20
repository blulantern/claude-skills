#!/usr/bin/env node
// Side-view outline of a built model for the loading graphic (viewer + model manager): every mesh is projected onto the
// side plane, filled into a silhouette mask, and the outer contour is traced (marching squares), simplified
// (Douglas-Peucker) and smoothed (Chaikin). Wheels (tyre nodes) are added as circles. Writes models/<id>/outline.json:
//   { view_box: [w, h], path: "M...Z" (outer silhouette, clockwise from the nose), length, wheels: [[cx, cy, r], ...] }
// in a 1000-unit-wide box (y down, ground at the bottom), nose to the right.
// Usage: node tools/inspect/side-outline.mjs <id> | --all
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/registry.json'), 'utf8'));
const arg = process.argv[2];
if (!arg) { console.error('usage: side-outline.mjs <id> | --all'); process.exit(2); }
const ids = arg === '--all' ? reg.models.map((m) => m.id) : [arg];
const RES = 2.5;                 // mm per mask pixel
const W_OUT = 1000;              // output box width

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

// 4x4 column-major helpers
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const worldOf = (n) => { let m = n.getMatrix(); for (let p = n.getParentNode(); p; p = p.getParentNode()) m = mul(p.getMatrix(), m); return m; };
const xf = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];

function fillTri(mask, W, H, a, b, c) {   // scanline fill, pixel centres
  const ys = [a, b, c].sort((p, q) => p[1] - q[1]);
  const y0 = Math.max(0, Math.ceil(ys[0][1] - 0.5)), y1 = Math.min(H - 1, Math.floor(ys[2][1] - 0.5));
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5, xs = [];
    for (const [p, q] of [[a, b], [b, c], [c, a]]) if ((p[1] - yc) * (q[1] - yc) <= 0 && p[1] !== q[1]) xs.push(p[0] + ((yc - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
    if (xs.length < 2) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(...xs) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(...xs) - 0.5));
    for (let x = x0; x <= x1; x++) mask[y * W + x] = 1;
  }
}

// outer contour of the largest blob: Moore-neighbour boundary tracing from the left-most top pixel
function trace(mask, W, H) {
  let start = -1;
  for (let i = 0; i < W * H && start < 0; i++) if (mask[i]) start = i;
  if (start < 0) return [];
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x];
  let x = start % W, y = (start / W) | 0, dir = 7; const out = [[x, y]]; const sx = x, sy = y;
  for (let guard = 0; guard < W * H * 4; guard++) {
    let k = (dir + 6) % 8, found = false;
    for (let t = 0; t < 8; t++, k = (k + 1) % 8) { const nx = x + D[k][0], ny = y + D[k][1]; if (at(nx, ny)) { x = nx; y = ny; dir = k; found = true; break; } }
    if (!found || (x === sx && y === sy)) break;
    out.push([x, y]);
  }
  return out;
}
function morph(m, W, H, r, isDilate) {   // separable square structuring element
  const t = new Uint8Array(W * H), o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = isDilate ? 0 : 1; for (let k = -r; k <= r; k++) { const xx = x + k; const q = xx < 0 || xx >= W ? 0 : m[y * W + xx]; if (isDilate ? q : !q) { v = isDilate ? 1 : 0; break; } } t[y * W + x] = v; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = isDilate ? 0 : 1; for (let k = -r; k <= r; k++) { const yy = y + k; const q = yy < 0 || yy >= H ? 0 : t[yy * W + x]; if (isDilate ? q : !q) { v = isDilate ? 1 : 0; break; } } o[y * W + x] = v; }
  return o;
}
const open = (m, W, H, r) => morph(morph(m, W, H, r, false), W, H, r, true);
const close = (m, W, H, r) => morph(morph(m, W, H, r, true), W, H, r, false);
function dp(pts, eps) {   // Douglas-Peucker on an open polyline
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)]; let iMax = 0, dMax = 0;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L; if (d > dMax) { dMax = d; iMax = i; } }
  return dMax > eps ? [...dp(pts.slice(0, iMax + 1), eps).slice(0, -1), ...dp(pts.slice(iMax), eps)] : [a, b];
}
function chaikin(pts, n) {   // closed
  for (let k = 0; k < n; k++) { const o = []; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; o.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]], [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]); } pts = o; }
  return pts;
}

for (const id of ids) {
  const e = reg.models.find((m) => m.id === id);
  const file = path.join(ROOT, 'models', e?.glb ?? `${id}/build/${id}.glb`);
  if (!fs.existsSync(file)) { console.error(`${id}: ${path.relative(ROOT, file)} missing - build it first`); continue; }
  const doc = await io.read(file);
  const tris = [], wheels = [];
  for (const n of doc.getRoot().listNodes()) {
    const mesh = n.getMesh(); if (!mesh) continue;
    const m = worldOf(n), name = n.getName();
    let zmin = Infinity, zmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const p of mesh.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      const a = p.getAttribute('POSITION'), ix = p.getIndices(), cnt = ix ? ix.getCount() : a.getCount(), v = [];
      const pts = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); const w = xf(m, v); pts.push([w[2] * 1000, w[1] * 1000]); }   // glTF z = forward, y = up (mm)
      for (const q of pts) { zmin = Math.min(zmin, q[0]); zmax = Math.max(zmax, q[0]); ymin = Math.min(ymin, q[1]); ymax = Math.max(ymax, q[1]); }
      for (let t = 0; t < cnt; t += 3) tris.push(pts[ix ? ix.getScalar(t) : t], pts[ix ? ix.getScalar(t + 1) : t + 1], pts[ix ? ix.getScalar(t + 2) : t + 2]);
    }
    // one circle per tyre (the left-hand ones; the right ones project onto the same place)
    if (/^tire-(front|rear)-left$/.test(name) && Number.isFinite(zmin)) wheels.push([(zmin + zmax) / 2, (ymin + ymax) / 2, Math.max(zmax - zmin, ymax - ymin) / 2]);
  }
  let x0 = Infinity, x1 = -Infinity, y0 = 0, y1 = -Infinity;
  for (const [x, y] of tris) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const PAD = 8, W = Math.ceil((x1 - x0) / RES) + 2 * PAD, H = Math.ceil((y1 - y0) / RES) + 2 * PAD;
  const toPx = ([x, y]) => [(x - x0) / RES + PAD, (y1 - y) / RES + PAD];   // image: nose right, y down
  const mask = new Uint8Array(W * H);
  for (let t = 0; t < tris.length; t += 3) fillTri(mask, W, H, toPx(tris[t]), toPx(tris[t + 1]), toPx(tris[t + 2]));
  // morphology: open (drops antennas, wiper tips, tow hooks, step studs), then close (fills panel gaps, sill slits)
  const dil = close(open(mask, W, H, 3), W, H, 5);
  let c = trace(dil, W, H);
  // start at the nose (right-most, mid height) so the light runs nose -> roof -> tail -> underside
  const midY = H * 0.55; let k0 = 0; c.forEach((p, i) => { if (p[0] > c[k0][0] || (p[0] === c[k0][0] && Math.abs(p[1] - midY) < Math.abs(c[k0][1] - midY))) k0 = i; });
  c = [...c.slice(k0), ...c.slice(0, k0)];
  // closed loop: split at the point farthest from the start, simplify both halves
  let iFar = 0; c.forEach((p, i) => { if (Math.hypot(p[0] - c[0][0], p[1] - c[0][1]) > Math.hypot(c[iFar][0] - c[0][0], c[iFar][1] - c[0][1])) iFar = i; });
  let s = [...dp(c.slice(0, iFar + 1), 1.6).slice(0, -1), ...dp([...c.slice(iFar), c[0]], 1.6).slice(0, -1)];
  s = chaikin(s, 3);
  const k = W_OUT / ((x1 - x0) / RES);
  const P = s.map(([x, y]) => [((x - PAD) * k), ((y - PAD) * k)]);
  const vh = ((y1 - y0) / RES) * k;
  let len = 0; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; len += Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); }
  const f = (v) => +v.toFixed(1);
  const out = {
    model: id, generated: new Date().toISOString(), source: path.relative(ROOT, file),
    view_box: [W_OUT, f(vh)], length: f(len),
    path: 'M' + P.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z',
    wheels: wheels.map(([cx, cy, r]) => [f(((cx - x0) / RES) * k), f(((y1 - cy) / RES) * k), f((r / RES) * k)]),
  };
  const dest = path.join(ROOT, 'models', id, 'outline.json');
  fs.writeFileSync(dest, JSON.stringify(out));
  if (e) { e.outline = `${id}/outline.json`; }
  console.log(`${id}: ${P.length} points, ${out.wheels.length} wheels, box ${out.view_box.join('x')} -> ${path.relative(ROOT, dest)}`);
}
fs.writeFileSync(path.join(ROOT, 'models/registry.json'), JSON.stringify(reg, null, 1));
