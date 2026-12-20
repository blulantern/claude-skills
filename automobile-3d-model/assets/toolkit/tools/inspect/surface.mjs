#!/usr/bin/env node
// Surface-quality renders of the painted skin (reflection lines / gloss clay) for judging smoothness and
// character lines. Usage:
//   node tools/inspect/surface.mjs <glb> <out-prefix> [views] [--mode zebra|clay|paint] [--stripes 18]
//        [--cam x,y,z --t x,y,z] [--fov 30] [--hide a,b] [--size 1600x900]
//   views: front-3q,rear-3q,left,right,front,rear,hood,side-graze,side-graze-rear,nose-low,tail-low,top,high-front,rear-quarter
//   --cam/--t are glTF metres relative to the model's bbox centre (x = vehicle-left, y = up, z = forward)
// Writes <out-prefix>-<mode>-<view>.png. Open the PNGs and look at them.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const [, , glb, outPrefix, viewsArg = 'front-3q,rear-3q,left,hood,side-graze', ...rest] = process.argv;
if (!glb || !outPrefix) { console.error('usage: surface.mjs <glb> <out-prefix> [views] [--mode zebra|clay|paint] [--cam x,y,z --t x,y,z]'); process.exit(2); }
const opt = (k, d = null) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
const modes = (opt('mode', 'zebra')).split(',');
const size = opt('size', '1600x900');
const [W, H] = size.split('x').map(Number);
let extra = `&size=${size}&stripes=${opt('stripes', 18)}&fov=${opt('fov', 30)}`;
if (opt('cam')) extra += `&cam=${opt('cam')}&t=${opt('t', '0,0,0')}`;
if (opt('hide')) extra += `&hide=${encodeURIComponent(opt('hide'))}`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const glbAbs = path.resolve(glb);
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = u === '/__model.glb' ? glbAbs : u === '/__surface.html' ? path.join(here, 'surface.html') : path.join(root, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(root) && f !== glbAbs) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.on('listening', r));
const port = srv.address().port;
const b = await launchBrowser({ gpu: rest.includes('--gpu') });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  const views = opt('cam') ? ['custom'] : viewsArg.split(',');
  for (const mode of modes) for (const v of views) {
    await p.goto(`http://127.0.0.1:${port}/__surface.html?f=/__model.glb&mode=${mode}&v=${v}${extra}`);
    await p.waitForFunction(() => window.__ready, null, { timeout: 1800000 });
    const out = `${outPrefix}-${mode}-${v}.png`;
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    await p.screenshot({ path: out, timeout: 600000 });
    console.log(out);
  }
} finally { await b.close(); srv.close(); }
