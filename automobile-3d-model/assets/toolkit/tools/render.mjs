#!/usr/bin/env node
// Headless screenshots of a model through the viewer's capture mode.
//
//   node tools/render.mjs <id> [--views front,left,...] [--paint color:finish|finish|preset-id] [--paint2 color:finish|preset-id|none]
//                              [--out dir] [--paint-matrix [--paint-view front-3q] [--paint-color #hex]]
//                              [--size 1600x1000] [--registry /models/registry.json] [--gpu]
//                              [--lights on|off] [--scene day|night] [--bloom] [--materials slot:id,slot:id]
//                              [--brake] [--reverse] [--fog] [--glow] [--signal left|right|hazard] [--variants slot:choice,...]
//                              [--assembly 0..1] [--open id,id,...]  (closures fully open)
//
// Default output: models/<id>/reports/screenshots/<view>.png
// --paint takes a paints.json preset id too, single or two-tone (e.g. two-tone-black-sapphire-over-aventurine-red);
// --paint2 sets the two-tone lower body (split zone) after --paint. --lights on also lights the grille glow; --glow lights
// only the grille glow (with --lights off or alone).
// --paint-matrix renders one view in all 7 finishes -> <out>/paint-<finish>.png
// --assembly 0.4 renders the assembly simulation at 40 % of the build (spec.assembly_sequence; no highlight pulse).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startServer, ID_RE } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ALL_VIEWS = ['front', 'rear', 'left', 'right', 'top', 'front-3q', 'rear-3q', 'interior-driver'];
export const FINISHES = ['matte', 'satin', 'gloss', 'metallic', 'pearlescent', 'candy', 'iridescent'];

/** Launches Chromium with WebGL. Falls back to system Chrome when Playwright's bundled browser is missing. */
export async function launchBrowser({ gpu = false } = {}) {
  const { chromium } = await import('playwright');
  const args = gpu ? ['--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const attempts = [];
  if (process.env.CHROME_PATH) attempts.push({ executablePath: process.env.CHROME_PATH });
  attempts.push({}, { executablePath: '/usr/bin/google-chrome' }, { channel: 'chrome' });
  let lastErr;
  for (const a of attempts) {
    if (a.executablePath && !fs.existsSync(a.executablePath)) continue;
    try { return await chromium.launch({ headless: true, args, ...a }); } catch (e) { lastErr = e; }
  }
  throw new Error(`Could not launch Chromium: ${lastErr?.message.split('\n')[0]}`);
}

function parseArgs(argv) {
  const o = { views: null, paint: null, paint2: null, glow: false, out: null, matrix: false, size: '1600x1000', registry: '/models/registry.json', gpu: false, paintView: 'front-3q', paintColor: null, lights: null, scene: null, bloom: false, materials: null, brake: false, reverse: false, fog: false, signal: null, variants: null, assembly: null, open: null };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v; };
    if (a === '--views') o.views = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--paint') o.paint = val();
    else if (a === '--paint2') o.paint2 = val();
    else if (a === '--glow') o.glow = true;
    else if (a === '--out') o.out = val();
    else if (a === '--paint-matrix') o.matrix = true;
    else if (a === '--paint-view') o.paintView = val();
    else if (a === '--paint-color') o.paintColor = val();
    else if (a === '--size') o.size = val();
    else if (a === '--registry') o.registry = val();
    else if (a === '--gpu') o.gpu = true;
    else if (a === '--lights') o.lights = val();
    else if (a === '--scene') o.scene = val();
    else if (a === '--bloom') o.bloom = true;
    else if (a === '--materials') o.materials = val();
    else if (a === '--brake') o.brake = true;
    else if (a === '--reverse') o.reverse = true;
    else if (a === '--fog') o.fog = true;
    else if (a === '--signal') o.signal = val();
    else if (a === '--variants') o.variants = val();
    else if (a === '--assembly') o.assembly = val();
    else if (a === '--open') o.open = val();
    else if (a === '-h' || a === '--help') o.help = true;
    else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
    else rest.push(a);
  }
  o.id = rest[0];
  return o;
}

/**
 * render({ id, views, paint, paint2, out, matrix, size, registry, gpu, lights: 'on'|'off', scene: 'day'|'night', bloom, brake,
 *          reverse, fog, glow, signal: 'left'|'right'|'hazard', variants: 'slot:choice,...', materials: 'slot:id,...',
 *          assembly: 0..1 }) -> [{ view, file }].
 *          paint: 'color:finish', a finish or a preset id (single or two-tone); paint2: the two-tone lower zone
 *          ('color:finish', a single preset id or 'none'). A signal is captured lit (steady).
 */
export async function render(opts) {
  const { id } = opts;
  if (!id || !ID_RE.test(id)) throw new Error(`render: invalid model id ${JSON.stringify(id)}`);
  const views = opts.views || ALL_VIEWS;
  for (const v of views) if (!ALL_VIEWS.includes(v) && v !== 'interior-rear') throw new Error(`Unknown view "${v}". Views: ${ALL_VIEWS.join(', ')}`);
  const [w, h] = String(opts.size || '1600x1000').split('x').map(Number);
  if (!(w > 0 && h > 0)) throw new Error('--size must look like 1600x1000');
  if (opts.lights != null && !['on', 'off'].includes(opts.lights)) throw new Error(`--lights must be on or off, got ${JSON.stringify(opts.lights)}`);
  if (opts.scene != null && !['day', 'night'].includes(opts.scene)) throw new Error(`--scene must be day or night, got ${JSON.stringify(opts.scene)}`);
  if (opts.signal != null && !['left', 'right', 'hazard'].includes(opts.signal)) throw new Error(`--signal must be left, right or hazard, got ${JSON.stringify(opts.signal)}`);
  if (opts.assembly != null && !(Number(opts.assembly) >= 0 && Number(opts.assembly) <= 1)) throw new Error(`--assembly must be a number in [0, 1], got ${JSON.stringify(opts.assembly)}`);
  const out = path.resolve(opts.out || path.join(ROOT, 'models', id, 'reports', 'screenshots'));
  fs.mkdirSync(out, { recursive: true });

  const srv = await startServer({ port: 0 });
  const browser = await launchBrowser({ gpu: opts.gpu });
  const results = [];
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    const q = new URLSearchParams({ model: id, capture: '1', registry: opts.registry || '/models/registry.json', view: views[0] || opts.paintView || 'front-3q' });
    if (opts.paint) q.set('paint', opts.paint);
    if (opts.paint2) q.set('paint2', opts.paint2);
    if (opts.glow) q.set('glow', '1');
    if (opts.lights) q.set('lights', opts.lights);
    if (opts.scene) q.set('scene', opts.scene);
    if (opts.bloom) q.set('bloom', '1');
    if (opts.materials) q.set('materials', opts.materials);
    for (const k of ['brake', 'reverse', 'fog']) if (opts[k]) q.set(k, '1');
    if (opts.signal) q.set('signal', opts.signal);
    if (opts.variants) q.set('variants', opts.variants);
    if (opts.assembly != null) q.set('assembly', String(opts.assembly));
    if (opts.open) q.set('open', opts.open);
    { // the viewer prefers <id>.min.glb; if it is older than the build, render the fresh full GLB instead of a stale model
      const b = path.join(ROOT, 'models', id, 'build'), full = path.join(b, `${id}.glb`), min = path.join(b, `${id}.min.glb`);
      if (fs.existsSync(full) && fs.existsSync(min) && fs.statSync(min).mtimeMs < fs.statSync(full).mtimeMs) { q.set('full', '1'); console.warn('render: .min.glb is older than the build - rendering the full GLB (run `cli export` to refresh it)'); }
    }
    await page.goto(`${srv.url}/viewer/index.html?${q}`);
    await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 180000 });
    const err = await page.evaluate(() => window.__error);
    if (err) throw new Error(`viewer failed: ${err}`);

    const shoot = async (spec, file) => {
      await page.evaluate((s) => window.__capture(s), spec);
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
      await page.locator('#stage canvas').screenshot({ path: file, timeout: 180000 }); // SwiftShader can take a while per frame
      results.push({ ...spec, file });
      console.log(`  ${path.relative(ROOT, file)}`);
    };

    if (opts.matrix) {
      const color = opts.paintColor || (opts.paint && opts.paint.includes(':') ? opts.paint.split(':')[0] : null);
      for (const finish of FINISHES) {
        const paint = color ? `${color}:${finish}` : finish;
        await shoot({ view: opts.paintView || 'front-3q', paint }, path.join(out, `paint-${finish}.png`));
      }
    } else {
      for (const view of views) await shoot({ view }, path.join(out, `${view}.png`));
    }
    if (errors.length) console.warn(`[render] console errors:\n  ${errors.join('\n  ')}`);
  } finally {
    await browser.close();
    await srv.close();
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (o.help || !o.id) {
    console.log('usage: node tools/render.mjs <id> [--views a,b] [--paint color:finish|preset-id] [--paint2 color:finish|preset-id|none] [--glow] [--out dir] [--paint-matrix] [--paint-view v] [--size WxH] [--registry url] [--gpu] [--lights on|off] [--scene day|night] [--bloom] [--materials slot:id,...] [--brake] [--reverse] [--fog] [--signal left|right|hazard] [--variants slot:choice,...] [--assembly 0..1]');
    process.exit(o.help ? 0 : 2);
  }
  console.log(`Rendering ${o.id}${o.matrix ? ' (paint matrix)' : ''}`);
  render(o).then((r) => console.log(`Done: ${r.length} image(s)`)).catch((e) => { console.error(e.message); process.exit(1); });
}
