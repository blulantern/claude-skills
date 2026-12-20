// Model manager UI tests: served against tests/fixtures as the models directory, with a fake CLI.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../tools/serve.mjs';
import { launchBrowser } from '../tools/render.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let srv, browser, page, tmp;
const problems = [];

before(async () => {
  // copy the fixture so PUT/upload never touch the committed fixture
  tmp = fs.mkdtempSync(path.join(HERE, 'fixtures', 'tmp-models-'));
  fs.cpSync(path.join(HERE, 'fixtures', 'test-vehicle'), path.join(tmp, 'test-vehicle'), { recursive: true });
  fs.copyFileSync(path.join(HERE, 'fixtures', 'registry.json'), path.join(tmp, 'registry.json'));
  srv = await startServer({ port: 0, modelsDir: tmp, cliPath: path.join(HERE, 'fixtures', 'fake-cli.mjs'), managerTools: true });
  browser = await launchBrowser();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(`${srv.url}/viewer/manager.html`);
  await page.waitForSelector('.card');
});
after(async () => { await browser?.close(); await srv?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('model cards come from the registry with status', async () => {
  assert.equal(await page.locator('.card').count(), 1);
  assert.match(await page.locator('.card').innerText(), /Test Vehicle \(fixture\)[\s\S]*complete/);
  await page.waitForSelector('.detail-head');
  const href = await page.getAttribute('a:has-text("Open in viewer")', 'href');
  assert.match(href, /index\.html\?model=test-vehicle/);
  assert.match(decodeURIComponent(href), /registry=\/tests\/fixtures\/tmp-models-[^/]+\/registry\.json/);
});

test('pipeline buttons stream CLI output', async () => {
  await page.click('.steps button:has-text("Build")');
  await page.waitForFunction(() => /\[exit 0\]/.test(document.querySelector('.pane .log').textContent));
  const log = await page.locator('.pane .log').innerText();
  assert.match(log, /fake-cli build test-vehicle/);
  assert.match(log, /progress 50%/);
});

test('spec editor validates JSON and saves through the API', async () => {
  await page.click('.tab:has-text("Spec")');
  const ta = page.locator('textarea.json');
  const original = await ta.inputValue();
  await ta.fill('{ "broken": ');
  assert.match(await page.locator('.validity').innerText(), /JSON parse error/);
  assert.equal(await page.locator('button:has-text("Save spec.json")').isDisabled(), true);
  await ta.fill(original);
  assert.match(await page.locator('.validity').innerText(), /Valid JSON/);
  await page.fill('.dims label:has-text("wheelbase") input', '3500');
  assert.equal(JSON.parse(await ta.inputValue()).dimensions.wheelbase.value, 3500);
  await page.click('button:has-text("Save spec.json")');
  await page.waitForFunction(() => /Saved/.test(document.querySelector('.validity').textContent));
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'test-vehicle', 'spec.json'), 'utf8'));
  assert.equal(saved.dimensions.wheelbase.value, 3500);
});

test('part tree shows provenance + confidence badges and filters low confidence', async () => {
  await page.click('.tab:has-text("Parts")');
  // one row per spec part (the fixture has 82 since the grille-glow emitters kidney-glow-left/right were added)
  const n = JSON.parse(fs.readFileSync(path.join(tmp, 'test-vehicle', 'spec.json'), 'utf8')).parts.length;
  assert.equal(n, 82);
  const rows = page.locator('.parts-tree tr.part');
  assert.equal(await rows.count(), n);
  assert.ok(await page.locator('.parts-tree .prov').count() >= n);
  assert.ok(await page.locator('.parts-tree .badge').count() >= n);
  await page.check('label:has-text("Low-confidence only") input');
  // fixture parts are 0.5 except badge-front and display-center (0.3, for the viewer's parts browser filter)
  assert.equal(await page.locator('.parts-tree tr.part:visible').count(), 2);
});

test('no console errors or warnings', () => {
  assert.deepEqual(problems, []);
});
