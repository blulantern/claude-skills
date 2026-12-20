#!/usr/bin/env node
// Render a blueprint view with a labelled mm grid, for tracing feature coordinates.
// Usage: node tools/ingest/grid-view.mjs <blueprint.json> <view> <out.svg> [u0 u1 v0 v1] [gridStep]
import fs from 'node:fs';
const [, , bpPath, name, out, ...r] = process.argv;
const v = JSON.parse(fs.readFileSync(bpPath, 'utf8')).views[name];
const [a, b] = v.axes;
let [u0, u1] = v.extent[a], [v0, v1] = v.extent[b];
if (r.length >= 4) [u0, u1, v0, v1] = r.slice(0, 4).map(Number);
const step = Number(r[4] || 100);
const sw = (u1 - u0) / 800;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${u0} ${-v1} ${u1 - u0} ${v1 - v0}" width="2000"><rect x="${u0}" y="${-v1}" width="${u1 - u0}" height="${v1 - v0}" fill="#fff"/>`;
for (let x = Math.ceil(u0 / step) * step; x <= u1; x += step) svg += `<line x1="${x}" x2="${x}" y1="${-v1}" y2="${-v0}" stroke="${x % (step * 5) ? '#cde' : '#79a'}" stroke-width="${sw}"/><text x="${x + sw * 2}" y="${-v0 - sw * 4}" font-size="${sw * 14}" fill="#36c">${x}</text>`;
for (let y = Math.ceil(v0 / step) * step; y <= v1; y += step) svg += `<line y1="${-y}" y2="${-y}" x1="${u0}" x2="${u1}" stroke="${y % (step * 5) ? '#cde' : '#79a'}" stroke-width="${sw}"/><text x="${u0 + sw * 2}" y="${-y - sw * 2}" font-size="${sw * 14}" fill="#c33">${y}</text>`;
svg += `<path d="${v.polylines.map((pl) => 'M' + pl.map((p) => `${p[0]},${-p[1]}`).join('L')).join('')}" stroke="#000" stroke-width="${sw * 1.5}" fill="none"/></svg>`;
fs.writeFileSync(out, svg);
