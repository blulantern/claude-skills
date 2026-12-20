#!/usr/bin/env node
// Chain blueprint polylines into continuous curves (endpoints within `tol` mm) and report the
// curves that wrap around a centre point (wheel arches / flares), or all chains in a u/v window.
// Usage: node tools/ingest/chain-curves.mjs <blueprint.json> <view> arch <cu> <cv> [minSweepDeg]
//        node tools/ingest/chain-curves.mjs <blueprint.json> <view> box <u0> <u1> <v0> <v1>
import fs from 'node:fs';
const [, , bp, view, mode, ...a] = process.argv;
const V = JSON.parse(fs.readFileSync(bp, 'utf8')).views[view];
const tol = 3;
const lines = V.polylines.map((p) => p.slice());
const chains = [];
const used = new Array(lines.length).fill(false);
const close = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol;
for (let i = 0; i < lines.length; i++) {
  if (used[i]) continue;
  used[i] = true;
  let c = lines[i].slice();
  let grown = true;
  while (grown) {
    grown = false;
    for (let j = 0; j < lines.length; j++) {
      if (used[j]) continue;
      const l = lines[j];
      if (close(c.at(-1), l[0])) c = c.concat(l.slice(1));
      else if (close(c.at(-1), l.at(-1))) c = c.concat(l.slice(0, -1).reverse());
      else if (close(c[0], l.at(-1))) c = l.slice(0, -1).concat(c);
      else if (close(c[0], l[0])) c = l.slice(1).reverse().concat(c);
      else continue;
      used[j] = true; grown = true;
    }
  }
  chains.push(c);
}
const out = [];
if (mode === 'arch') {
  const [cu, cv, minSweep = 100] = a.map(Number);
  for (const c of chains) {
    const ang = c.map(([u, v]) => Math.atan2(v - cv, u - cu) * 180 / Math.PI);
    const sweep = Math.max(...ang) - Math.min(...ang);
    const r = c.map(([u, v]) => Math.hypot(u - cu, v - cv));
    const top = Math.max(...c.map((p) => p[1]));
    if (sweep >= minSweep && Math.min(...c.map((p) => p[1])) > cv - 200) out.push({ n: c.length, sweep: Math.round(sweep), rMin: Math.round(Math.min(...r)), rMax: Math.round(Math.max(...r)), top: Math.round(top), uRange: [Math.round(Math.min(...c.map((p) => p[0]))), Math.round(Math.max(...c.map((p) => p[0])))], pts: c });
  }
} else {
  const [u0, u1, v0, v1] = a.map(Number);
  for (const c of chains) if (c.every(([u, v]) => u >= u0 && u <= u1 && v >= v0 && v <= v1)) out.push({ n: c.length, uRange: [Math.round(Math.min(...c.map((p) => p[0]))), Math.round(Math.max(...c.map((p) => p[0])))], vRange: [Math.round(Math.min(...c.map((p) => p[1]))), Math.round(Math.max(...c.map((p) => p[1])))], pts: c });
}
const simplify = (pts, step = 60) => { const r = [pts[0]]; let acc = 0; for (let i = 1; i < pts.length; i++) { acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (acc >= step) { r.push(pts[i]); acc = 0; } } r.push(pts.at(-1)); return r.map(([u, v]) => [Math.round(u), Math.round(v)]); };
for (const o of out.sort((x, y) => (x.rMin ?? 0) - (y.rMin ?? 0))) { const { pts, ...rest } = o; console.log(JSON.stringify(rest), JSON.stringify(simplify(pts))); }
