#!/usr/bin/env node
// Captures UI screenshots for visual review (not part of `npm test`):
//   node tests/screenshots.mjs  ->  tests/output/*.png  and fixture capture views in
//   tests/fixtures/test-vehicle/reports/screenshots/
//   node tests/screenshots.mjs --only assembly,parts   ->  just those groups (capture, ui, assembly, parts, manager)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../tools/serve.mjs';
import { launchBrowser, render } from '../tools/render.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'output');
fs.mkdirSync(OUT, { recursive: true });
const REG = '/tests/fixtures/registry.json';
const onlyArg = process.argv.indexOf('--only');
const ONLY = onlyArg > 0 ? new Set(process.argv[onlyArg + 1].split(',')) : null;
const want = (g) => !ONLY || ONLY.has(g);

// 1) capture-mode views of the fixture (also the fixture's registry thumbnail)
if (want('capture')) {
  await render({ id: 'test-vehicle', registry: REG, out: path.join(HERE, 'fixtures/test-vehicle/reports/screenshots'), size: '1280x800' });
  await render({ id: 'test-vehicle', registry: REG, out: path.join(OUT, 'paint'), matrix: true, paintColor: '#1d4f7a', size: '640x400' });
}

// 2) interactive UI
const srv = await startServer({ port: 0 });
const browser = await launchBrowser();
const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, `${name}.png`) }); console.log(`  tests/output/${name}.png`); };
const open = async (viewport, extra = '') => {
  const page = await browser.newPage({ viewport });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.warn(`  [console ${m.type()}] ${m.text()}`); });
  await page.goto(`${srv.url}/viewer/index.html?model=test-vehicle&registry=${REG}${extra}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(800);
  return page;
};
try {
  let p;
  if (want('assembly')) {
    // assembly simulation: panel, timeline, caption mid-flight (desktop and phone)
    p = await open({ width: 1280, height: 720 });
    await p.click('.section > summary:has-text("Paint")');
    await p.click('.section > summary:has-text("Assembly")');
    await p.evaluate(() => {
      const v = window.vehicleViewer;
      const s = v.getAssemblySequence()[3];
      const st = v.getAssemblyState();
      v.setAssemblyProgress((s.start_s + 0.6 + 0.3 * 1.55) / st.duration_s); // caliper-front-left mid-flight
      v.setCamera('front-3q', { animate: false });
    });
    await p.waitForTimeout(600);
    await shot(p, 'assembly-desktop-midflight');
    await p.evaluate(() => window.vehicleViewer.setAssemblyStep(1));
    await p.waitForTimeout(400);
    await shot(p, 'assembly-desktop-stage');
    await p.close();
    p = await open({ width: 390, height: 844 });
    await p.evaluate(() => window.vehicleViewer.setAssemblyStep(2, 0));
    await p.click('.panel-toggle');
    await p.click('.section > summary:has-text("Paint")');
    await p.click('.section > summary:has-text("Assembly")');
    await p.waitForTimeout(500);
    await shot(p, 'assembly-mobile');
    await p.close();
  }
  if (want('parts')) {
    // parts catalog browser: search + detail card, catalog tab, diagram lightbox, phone layout
    p = await open({ width: 1280, height: 720 });
    await p.click('#parts-toggle');
    await p.fill('.parts-pane .parts-search', '190-421');
    await p.click('.part-row[data-part="caliper-front-left"]');
    await p.waitForTimeout(900);
    await shot(p, 'parts-desktop-search');
    await p.click('.part-detail [data-action="isolate"]');
    await p.waitForTimeout(900);
    await shot(p, 'parts-desktop-isolate');
    await p.click('.part-detail [data-action="show-all"]');
    await p.fill('.parts-pane .parts-search', '');
    await p.waitForTimeout(200);
    await shot(p, 'parts-desktop-list');
    await p.click('.part-detail .thumb');
    await p.waitForTimeout(300);
    await shot(p, 'parts-desktop-lightbox');
    await p.keyboard.press('Escape');
    await p.click('.drawer-tabs .seg-btn[data-tab="catalog"]');
    await p.click('.catalog-pane details.cat[data-slug="brakes--front-wheel-brake"] > summary');
    await p.click('.catalog-pane details.cat[data-slug="body--front-door"] > summary');
    await p.waitForTimeout(300);
    await shot(p, 'parts-desktop-catalog');
    await p.close();
    p = await open({ width: 390, height: 844 });
    await p.click('#parts-toggle');
    await p.fill('.parts-pane .parts-search', 'hood');
    await p.click('.part-row[data-part="hood"]');
    await p.waitForTimeout(500);
    await shot(p, 'parts-mobile');
    await p.close();
  }
  if (want('ui')) {
  p = await open({ width: 1280, height: 720 });
  await shot(p, 'viewer-desktop');
  await p.click('.swatch[data-preset="paint-candy-red"]');
  await p.click('.section > summary:has-text("Inspect")');
  await p.check('label:has-text("Structure view") input');
  await p.locator('.tree-asm summary:has-text("Frame")').click();
  await p.evaluate(() => window.vehicleViewer.setCamera('rear-3q', { animate: false }));
  await p.waitForTimeout(500);
  const box = await p.locator('#stage canvas').boundingBox();
  await p.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.62);
  await p.waitForTimeout(600);
  await shot(p, 'viewer-desktop-structure');
  await p.uncheck('label:has-text("Structure view") input');
  await p.evaluate(async () => { const v = window.vehicleViewer; v.setCamera('front-3q', { animate: false }); await Promise.all([v.setOpen('door-front-left', 1, { animate: false }), v.setOpen('hood', 1, { animate: false })]); v.setExplode(0); });
  await p.click('.section > summary:has-text("Closures")');
  await p.waitForTimeout(500);
  await shot(p, 'viewer-desktop-closures');
  await p.evaluate(() => window.vehicleViewer.setExplode(0.6));
  await p.waitForTimeout(400);
  await shot(p, 'viewer-desktop-explode');
  await p.close();

  // trim & materials panel with non-default slots
  p = await open({ width: 1280, height: 720 });
  await p.click('.section > summary:has-text("Paint")');
  await p.click('.section > summary:has-text("Trim & materials")');
  await p.click('.swatch[data-slot="cladding"][data-choice="PAINT_ACCENT"]');
  await p.click('.swatch[data-slot="wheels"][data-choice="mat-chrome"]');
  await p.evaluate(() => window.vehicleViewer.setPaint({ zone: 'accent', color: '#b5502a', finish: 'satin' }));
  await p.waitForTimeout(600);
  await shot(p, 'viewer-desktop-trim');
  await p.close();

  // lights panel, night scene
  p = await open({ width: 1280, height: 720 });
  await p.click('.section > summary:has-text("Paint")');
  await p.click('.section > summary:has-text("Lights")');
  await p.check('label:has-text("Lights on") input');
  await p.click('.seg-btn[data-scene="night"]');
  await p.click('.seg-btn[data-turn="left"]');
  await p.waitForTimeout(600);
  await shot(p, 'viewer-desktop-lights');
  await p.close();

  p = await open({ width: 390, height: 844 });
  await shot(p, 'viewer-mobile-collapsed');
  await p.click('.panel-toggle');
  await p.waitForTimeout(500);
  await shot(p, 'viewer-mobile-expanded');
  await p.close();
  }

  // manager against the fixture models dir (read-only use here)
  if (want('manager')) {
  const srv2 = await startServer({ port: 0, modelsDir: path.join(HERE, 'fixtures') });
  p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await p.goto(`${srv2.url}/viewer/manager.html`);
  await p.waitForSelector('.detail-head');
  await p.waitForTimeout(500);
  await shot(p, 'manager-desktop');
  await p.click('.tab:has-text("Parts")');
  await shot(p, 'manager-parts');
  await p.close();
  await srv2.close();
  }
} finally {
  await browser.close();
  await srv.close();
}
