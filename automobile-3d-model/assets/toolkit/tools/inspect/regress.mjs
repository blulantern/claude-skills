#!/usr/bin/env node
// Toolkit regression check across every model in the repo: rebuild each model (one at a time - full builds are heavy)
// and diff its GLB against a saved baseline with glb-diff.mjs. Run --save before changing shared code in tools/lib or
// tools/scad, then run again after the change.
// Usage: node tools/inspect/regress.mjs [id ...] [--save] [--no-build] [--tol-mm 1]
//   --save      copy the current models/<id>/build/<id>.glb to .regress/baseline/<id>.glb and stop
//   --no-build  diff the existing builds against the baselines without rebuilding
// Writes .regress/<id>.diff.json and .regress/<id>.build.log; exit 1 if any model fails to build or differs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const save = flag('--save'), noBuild = flag('--no-build');
const ti = args.indexOf('--tol-mm'), tol = ti >= 0 ? args.splice(ti, 2)[1] : '1';
const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/registry.json'), 'utf8'));
const ids = args.length ? args : registry.models.map((m) => m.id);
const REG = path.join(ROOT, '.regress'), BASE = path.join(REG, 'baseline');
fs.mkdirSync(BASE, { recursive: true });
const glbOf = (id) => path.join(ROOT, 'models', id, 'build', `${id}.glb`);

if (save) {
  for (const id of ids) {
    if (!fs.existsSync(glbOf(id))) { console.log(`${id}: no build to save`); continue; }
    fs.copyFileSync(glbOf(id), path.join(BASE, `${id}.glb`));
    console.log(`${id}: baseline saved`);
  }
  process.exit(0);
}

const rows = [];
for (const id of ids) {
  const base = path.join(BASE, `${id}.glb`);
  if (!fs.existsSync(base)) { rows.push({ id, status: 'no baseline (run --save first)' }); continue; }
  if (!noBuild) {
    const t = Date.now();
    const r = spawnSync('node', [path.join(ROOT, 'tools/cli.mjs'), 'build', id], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    fs.writeFileSync(path.join(REG, `${id}.build.log`), (r.stdout ?? '') + (r.stderr ?? ''));
    if (r.status !== 0) { rows.push({ id, status: `BUILD FAILED (see .regress/${id}.build.log)` }); continue; }
    console.log(`${id}: built in ${Math.round((Date.now() - t) / 1000)} s`);
  }
  const json = path.join(REG, `${id}.diff.json`);
  const d = spawnSync('node', [path.join(ROOT, 'tools/inspect/glb-diff.mjs'), base, glbOf(id), '--tol-mm', tol, '--json', json], { cwd: ROOT, encoding: 'utf8' });
  if (d.status === 2 || !fs.existsSync(json)) { rows.push({ id, status: `DIFF ERROR ${d.stderr.trim().split('\n').pop()}` }); continue; }
  const s = JSON.parse(fs.readFileSync(json, 'utf8')).summary;
  rows.push({ id, status: d.status === 0 ? 'identical' : 'DIFFERS', ...s });
}
console.log('\nmodel                status      nodes          triangles               -/+/~');
for (const r of rows) {
  const n = r.nodes ? `${r.nodes[0]}->${r.nodes[1]}`.padEnd(14) : ''.padEnd(14), t = r.tris ? `${r.tris[0]}->${r.tris[1]}`.padEnd(23) : ''.padEnd(23);
  console.log(`${r.id.padEnd(20)} ${r.status.padEnd(11)} ${n} ${t} ${r.nodes ? `${r.removed}/${r.added}/${r.changed}` : ''}`);
}
process.exit(rows.every((r) => r.status === 'identical') ? 0 : 1);
