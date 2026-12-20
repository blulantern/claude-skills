#!/usr/bin/env node
// Static site for Vercel (or any static host): dist/ = the viewer + model manager, the three.js modules they import
// (served from /vendor/three instead of /node_modules) and the committed web copies of the models (site/models, written
// by `node tools/cli.mjs web --all`). No server: the manager runs with its tools off and reads models/registry.json.
// Usage: node tools/site-build.mjs [--out dist]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--out');
const OUT = path.resolve(ROOT, i > 0 ? process.argv[i + 1] : 'dist');
const rel = (p) => path.relative(ROOT, p);

const siteModels = path.join(ROOT, 'site', 'models');
const reg = JSON.parse(fs.readFileSync(path.join(siteModels, 'registry.json'), 'utf8'));
for (const m of reg.models) for (const f of [m.glb_min, m.spec]) {
  if (!fs.existsSync(path.join(siteModels, f))) throw new Error(`site/models/${f} missing - run \`node tools/cli.mjs web ${m.id}\``);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// viewer + manager, with the import map and decoder paths pointed at /vendor/three
fs.cpSync(path.join(ROOT, 'viewer'), path.join(OUT, 'viewer'), { recursive: true, filter: (s) => !s.endsWith('README.md') });
let rewritten = 0;
for (const f of fs.readdirSync(path.join(OUT, 'viewer'), { recursive: true })) {
  const p = path.join(OUT, 'viewer', f);
  if (!/\.(html|js)$/.test(p)) continue;
  const s = fs.readFileSync(p, 'utf8');
  if (s.includes('/node_modules/three/')) { fs.writeFileSync(p, s.replaceAll('/node_modules/three/', '/vendor/three/')); rewritten++; }
}

// app version (package.json is the single source; the dev server answers the same path)
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(OUT, 'viewer', 'version.json'), JSON.stringify({ version: VERSION }) + '\n');

// three.js: the module build and the addons (loaders, controls, decoders)
const three = path.join(ROOT, 'node_modules', 'three');
for (const f of ['three.module.js', 'three.core.js']) fs.cpSync(path.join(three, 'build', f), path.join(OUT, 'vendor/three/build', f));
fs.cpSync(path.join(three, 'examples', 'jsm'), path.join(OUT, 'vendor/three/examples/jsm'), { recursive: true });
fs.cpSync(path.join(three, 'LICENSE'), path.join(OUT, 'vendor/three/LICENSE'));

// models
fs.cpSync(siteModels, path.join(OUT, 'models'), { recursive: true });

let bytes = 0;
for (const f of fs.readdirSync(OUT, { recursive: true })) { const s = fs.statSync(path.join(OUT, f)); if (s.isFile()) bytes += s.size; }
console.log(`${rel(OUT)}: v${VERSION}, ${reg.models.length} models, ${rewritten} viewer files pointed at /vendor/three, ${(bytes / 1e6).toFixed(1)} MB`);
