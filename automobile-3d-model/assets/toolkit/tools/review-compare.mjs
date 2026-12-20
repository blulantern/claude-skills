#!/usr/bin/env node
// Component realism sweep: render each component the way its reference photo sees it and write a side-by-side
// panel (reference | model) per component.
// Usage: node tools/review-compare.mjs <id> [--only name1,name2] [--glb path]
// Config: models/<id>/reports/compare.json
//   [{ "name": "grille", "ref": "sources/photos/ext-grille/x.jpg", "view": "front", "zoom": 3,
//      "target": [x, y, z] (glTF metres: x = vehicle-left, y = up, z = forward), "hide": ["tire-"], "note": "..." }]
// Output: models/<id>/reports/compare/<name>.png (+ <name>-model.png). Open every panel and log findings in
// reports/visual-review.md.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [id, ...rest] = process.argv.slice(2);
if (!id) { console.error('usage: review-compare.mjs <id> [--only a,b] [--glb path]'); process.exit(2); }
const opt = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : null; };
const dir = path.join(ROOT, 'models', id);
const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'reports', 'compare.json'), 'utf8'));
const only = opt('only')?.split(',');
const glb = opt('glb') ?? path.join(dir, 'build', `${id}.glb`);
const out = path.join(dir, 'reports', 'compare');
fs.mkdirSync(out, { recursive: true });
for (const c of cfg) {
  if (only && !only.includes(c.name)) continue;
  const prefix = path.join(out, `${c.name}-model`);
  const args = [path.join(ROOT, 'tools/inspect/inspect.mjs'), glb, prefix, c.view ?? 'front-3q'];
  if (c.zoom) args.push('--zoom', String(c.zoom));
  if (c.target) args.push('--target', c.target.join(','));
  if (c.hide?.length) args.push('--hide', c.hide.join(','));
  const r = spawnSync('node', args, { encoding: 'utf8' });
  const img = `${prefix}-${c.view ?? 'front-3q'}.png`;
  if (r.status !== 0 || !fs.existsSync(img)) { console.error(`${c.name}: render failed\n${r.stderr?.slice(-500)}`); continue; }
  const panel = path.join(out, `${c.name}.png`);
  const ref = path.join(dir, c.ref);
  const m = spawnSync('magick', [
    '(', ref, '-resize', 'x900', '-gravity', 'north', '-background', '#222', '-splice', '0x40', '-fill', 'white', '-pointsize', '26', '-annotate', '+0+6', `reference: ${path.basename(c.ref)}`, ')',
    '(', img, '-resize', 'x900', '-gravity', 'north', '-background', '#222', '-splice', '0x40', '-fill', 'white', '-pointsize', '26', '-annotate', '+0+6', `model: ${c.name}`, ')',
    '+append', '-resize', '2400x>', panel], { encoding: 'utf8' });
  console.log(m.status === 0 ? `${c.name}: ${path.relative(ROOT, panel)}` : `${c.name}: montage failed ${m.stderr}`);
}
