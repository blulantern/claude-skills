#!/usr/bin/env node
// Build only the master skin and dump its triangles (spec mm, float32 xyz per vertex) for fast silhouette fitting.
// Usage: node tools/inspect/shell-dump.mjs <id> <out.bin> [body_shell-override.json]
//   The override file replaces spec.body_shell (used by models/<id>/gen/fit_shell.py). Interior/cavity zones are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadModel } from '../lib/assemble.mjs';
import { loadBlueprint } from '../lib/blueprint.mjs';
import { buildBodyShell } from '../lib/body-shell.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [, , id, out, ov] = process.argv;
const { spec, dir } = loadModel(root, id);
if (ov) spec.body_shell = JSON.parse(fs.readFileSync(ov, 'utf8'));
const bpx = loadBlueprint(dir, spec.blueprint);
const shell = buildBodyShell(spec.body_shell, bpx, spec.dimensions);
const skip = /door-card|cabin-floor|underbody|wheel-liner|cab-back/;
let n = 0; for (const [z, p] of shell.zones) if (!skip.test(z)) n += p.length;
const buf = new Float32Array(n); let k = 0;
for (const [z, p] of shell.zones) if (!skip.test(z)) { buf.set(p, k); k += p.length; }
fs.writeFileSync(out, Buffer.from(buf.buffer));
console.log('triangles', n / 9);
