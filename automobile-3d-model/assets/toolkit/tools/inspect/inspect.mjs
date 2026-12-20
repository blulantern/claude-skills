#!/usr/bin/env node
// Fast close-up inspector for model debugging (no viewer UI, no lights logic).
// Usage: node tools/inspect/inspect.mjs <glb> <out-prefix> <views> [--zoom 3] [--target x,y,z] [--hide a,b,c] [--accessories] [--gpu]
//   views: front|rear|left|right|top (orthographic), front-3q|rear-3q|side-low|interior|bed (perspective)
//   --target is in glTF metres (glTF = spec (Z, Y, X)/1000: x = vehicle-left, z = forward)
//   --hide hides every node whose name contains any of the comma-separated substrings
// Writes <out-prefix>-<view>.png. Open the PNGs and look at them.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const [, , glb, outPrefix, views = 'front-3q,left,front,rear-3q', ...rest] = process.argv;
if (!glb || !outPrefix) { console.error('usage: inspect.mjs <glb> <out-prefix> <views> [--zoom n] [--target x,y,z] [--hide a,b]'); process.exit(2); }
const opt = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : null; };
let extra = '';
if (opt('zoom')) extra += `&zoom=${opt('zoom')}`;
if (opt('target')) extra += `&t=${opt('target')}`;
if (rest.includes('--accessories')) extra += '&acc=1';
if (opt('hide')) extra += `&hide=${encodeURIComponent(opt('hide'))}`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const glbAbs = path.resolve(glb);
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = u === '/__model.glb' ? glbAbs : u === '/__preview.html' ? path.join(here, 'preview.html') : path.join(root, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(root) && f !== glbAbs) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.on('listening', r));
const port = srv.address().port;
const exe = process.env.CHROME_PATH || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
// --gpu: hardware WebGL (much faster on a machine with a GPU); default software (swiftshader) for headless CI
const b = await chromium.launch({ executablePath: exe, args: rest.includes('--gpu') ? ['--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
for (const v of views.split(',')) {
  await p.goto(`http://127.0.0.1:${port}/__preview.html?f=/__model.glb&v=${v}${extra}`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 180000 });
  await p.screenshot({ path: `${outPrefix}-${v}.png`, timeout: 300000 });
  console.log(`${outPrefix}-${v}.png`);
}
await b.close(); srv.close();
