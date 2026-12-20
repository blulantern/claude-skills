#!/usr/bin/env node
// Camera-matched model renders for photo comparison. Cameras come from OpenCV solvePnP fits of the reference photos
// (see models/<id>/gen/camera_fit.py): JSON [{ name, ref, R, t, fx, fy, cx, cy, size: [W, H] }] in the glTF frame.
// Usage: node tools/inspect/match.mjs <glb> <cameras.json> <out-dir> [--paint #hex] [--hide a,b] [--only n1,n2] [--mode id --ids part-ids.json]
// Writes <out-dir>/<name>-model.png (transparent background); compose with the photo afterwards.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const [, , glb, camsFile, outDir, ...rest] = process.argv;
if (!glb || !camsFile || !outDir) { console.error('usage: match.mjs <glb> <cameras.json> <out-dir> [--paint #hex] [--hide a,b] [--only a,b]'); process.exit(2); }
const opt = (k, d = null) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
let cams = JSON.parse(fs.readFileSync(camsFile, 'utf8'));
if (opt('only')) { const o = opt('only').split(','); cams = cams.filter((c) => o.includes(c.name)); }
const [W, H] = cams[0]?.size ?? [1920, 1080];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const glbAbs = path.resolve(glb);
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = u === '/__model.glb' ? glbAbs : u === '/__match.html' ? path.join(here, 'match.html') : path.join(root, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(root) && f !== glbAbs) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.on('listening', r));
const port = srv.address().port;
const b = await launchBrowser({ gpu: rest.includes('--gpu') });
try {
  // cameras may come from photos of different sizes: one page per size
  const groups = new Map();
  for (const c of cams) { const k = (c.size ?? [W, H]).join('x'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  fs.mkdirSync(outDir, { recursive: true });
  for (const [k, group] of groups) {
    const [gw, gh] = k.split('x').map(Number);
    const p = await b.newPage({ viewport: { width: gw, height: gh } });
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    let extra = `&size=${gw}x${gh}&paint=${encodeURIComponent(opt('paint', '#f2f2ef'))}`;
    if (opt('mode')) extra += `&mode=${opt('mode')}` + (opt('ids') ? `&ids=${encodeURIComponent('/' + path.relative(root, path.resolve(opt('ids'))))}` : '');
    if (opt('hide')) extra += `&hide=${encodeURIComponent(opt('hide'))}`;
    await p.goto(`http://127.0.0.1:${port}/__match.html?f=/__model.glb${extra}`);
    await p.waitForFunction(() => window.__ready, null, { timeout: 1800000 });
    for (const c of group) {
      await p.evaluate((cc) => window.__shot(cc), c);
      const out = path.join(outDir, `${c.name}-${opt('mode') ?? opt('suffix') ?? 'model'}.png`);
      await p.screenshot({ path: out, omitBackground: !opt('mode'), timeout: 600000 });
      console.log(out);
    }
    await p.close();
  }
} finally { await b.close(); srv.close(); }
