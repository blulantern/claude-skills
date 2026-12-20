// Assembly simulation + parts catalog browser (node:test + Playwright). Run with `npm test`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setup, throwsIn, FIXTURE_ID, FIXTURE_REGISTRY } from './helpers.mjs';

let env, page;

// Page-side helpers: world matrices of every part node and mesh, visibility, materials.
const HELPERS = () => {
  window.__a = {
    v: () => window.vehicleViewer,
    matrices: () => {
      const m = window.vehicleViewer.model;
      m.root.updateMatrixWorld(true);
      const out = {};
      for (const [id, n] of m.partNodes) out[id] = [...n.matrixWorld.elements];
      m.meshes.forEach((x, i) => { out[`#${i}:${x.name}`] = [...x.matrixWorld.elements]; });
      return out;
    },
    shown: () => window.vehicleViewer.model.meshes.filter((x) => window.vehicleViewer._isShown(x)).map((x) => x.name).sort(),
    materials: () => window.vehicleViewer.model.meshes.map((x) => x.material.uuid),
    worldPos: (id) => { const n = window.vehicleViewer.model.partNodes.get(id); n.updateMatrixWorld(true); const e = n.matrixWorld.elements; return [e[12], e[13], e[14]]; },
  };
};
const maxDiff = (a, b) => {
  let d = 0;
  for (const k of Object.keys(a)) { assert.ok(b[k], `missing ${k}`); for (let i = 0; i < 16; i++) d = Math.max(d, Math.abs(a[k][i] - b[k][i])); }
  return d;
};

before(async () => {
  env = await setup();
  page = await env.open();
  await page.evaluate(HELPERS);
});
after(async () => { await env?.close(); });

describe('assembly simulation API', () => {
  test('getAssemblySequence: stages in order, derived "Remaining parts", missing ids, first stage wins, timeline fractions', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer;
      return { seq: v.getAssemblySequence(), hidden: [...v.model.variantHidden], all: v.getModelInfo().parts.filter((p) => p.inModel).map((p) => p.id), active: v.isAssembling() };
    });
    const { seq } = r;
    assert.equal(r.active, false, 'reading the sequence does not enter assembly mode');
    assert.deepEqual(seq.map((s) => s.id), ['biw', 'marriage', 'closures', 'brakes', 'remaining']);
    assert.deepEqual(seq.map((s) => s.name), ['Body-in-white', 'Chassis marriage', 'Closures', 'Brakes', 'Remaining parts']);
    assert.equal(seq[4].derived, true);
    assert.equal(seq[0].derived, false);
    assert.deepEqual(seq[1].missing, ['no-such-part']);
    assert.equal(seq[1].per_part_s, 0.5);
    assert.equal(seq[2].per_part_s, 0.35, 'default per_part_s');
    assert.equal(seq[2].camera, 'side');
    assert.deepEqual(seq[1].from_mm, [0, -900, 0]);
    assert.equal(seq[0].parts[0], 'floor-pan');
    assert.ok(!seq[2].parts.includes('floor-pan'), 'a part listed twice is installed in its first stage only');
    const listed = seq.flatMap((s) => s.parts);
    assert.equal(new Set(listed).size, listed.length, 'no duplicates');
    const expected = r.all.filter((id) => !r.hidden.includes(id)).sort();
    assert.deepEqual([...listed].sort(), expected, 'every installable part exactly once (non-current variants excluded)');
    assert.ok(r.hidden.includes('front-skid-guard-offroad') && !listed.includes('front-skid-guard-offroad'));
    assert.equal(seq[0].start, 0);
    assert.equal(seq[4].end, 1);
    for (let i = 1; i < seq.length; i++) assert.ok(Math.abs(seq[i].start - seq[i - 1].end) < 1e-12 && seq[i].end > seq[i].start);
  });

  test('progress 0: nothing visible, explode reset to 0, assembly mode on', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer;
      v.setExplode(0.4);
      const st = v.setAssemblyProgress(0);
      return { st, shown: window.__a.shown(), explode: v.getExplode(), active: v.isAssembling() };
    });
    assert.equal(r.active, true);
    assert.equal(r.explode, 0);
    assert.deepEqual(r.shown, []);
    assert.equal(r.st.progress, 0);
    assert.equal(r.st.installed, 0);
    assert.equal(r.st.partId, null);
    assert.equal(r.st.stageName, 'Body-in-white');
    await page.evaluate(() => window.vehicleViewer.stopAssembly());
  });

  test('progress 1: every part at its original transform (1e-6), same parts shown, shared materials back', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, a = window.__a;
      await v.setOpen('hood', 0.5, { animate: false });
      const before = { m: a.matrices(), shown: a.shown(), mats: a.materials() };
      v.setAssemblyProgress(0.37);
      const mid = a.matrices();
      v.setAssemblyProgress(1);
      const after = { m: a.matrices(), shown: a.shown(), mats: a.materials(), st: v.getAssemblyState(), active: v.isAssembling() };
      v.stopAssembly();
      await v.setOpen('hood', 0, { animate: false });
      return { before, mid, after };
    });
    assert.ok(maxDiff(r.before.m, r.after.m) < 1e-6, `max matrix diff ${maxDiff(r.before.m, r.after.m)}`);
    assert.ok(maxDiff(r.before.m, r.mid) > 1e-3, 'mid-build state differs from the assembled one');
    assert.deepEqual(r.after.shown, r.before.shown);
    assert.deepEqual(r.after.mats, r.before.mats, 'no assembly fade material left on any mesh');
    assert.equal(r.after.st.progress, 1);
    assert.equal(r.after.st.installed, r.after.st.total);
    assert.equal(r.after.active, true, 'still in assembly mode at 1 until stopAssembly');
  });

  test('mid-stage: the current part is displaced toward from_mm (spec frame), fades in on a clone; earlier parts are home, later hidden', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, a = window.__a;
      const home = { cur: a.worldPos('frame-rail-right'), prev: a.worldPos('frame-rail-left') };
      const seq = v.getAssemblySequence();
      const s = seq[1]; // marriage: from_mm [0, -900, 0], per_part_s 0.5
      const dur = v.getAssemblyState().duration_s;
      const t = s.start_s + 0.6 + 1 * 0.5 + 0.25; // frame-rail-right (index 1) half way through its 0.5 s flight
      const st = v.setAssemblyProgress(t / dur);
      const mesh = v.model.partMeshes.get('frame-rail-right')[0];
      const shared = v.model.partMeshes.get('frame-rail-left')[0].material;
      const shown = a.shown();
      const out = {
        st, home, cur: a.worldPos('frame-rail-right'), prev: a.worldPos('frame-rail-left'),
        clone: { name: mesh.material.name, opacity: mesh.material.opacity, transparent: mesh.material.transparent, sharedIsBase: mesh.material.userData.asmBase === mesh.userData.__base },
        baseOpacity: mesh.userData.__base.opacity, sharedOpacity: shared.opacity, sharedTransparent: shared.transparent,
        nextShown: shown.includes('crossmember-front'), curShown: shown.includes('frame-rail-right'), biwShown: shown.includes('floor-pan'),
        brakesShown: shown.some((n) => n.startsWith('caliper')),
      };
      v.stopAssembly();
      return out;
    });
    assert.equal(r.st.partId, 'frame-rail-right');
    assert.equal(r.st.stageName, 'Chassis marriage');
    assert.equal(r.st.indexInStage, 1);
    assert.equal(r.st.partIndex, r.st.installed, 'parts before the current one are installed');
    const k = r.st.inFlight.find((f) => f.partId === 'frame-rail-right').k;
    assert.ok(Math.abs(k - 0.5) < 1e-6, `k ${k}`);
    // ease-out cubic at k = 0.5 leaves 1/8 of the offset: spec -900 mm in Y -> world Y (the root maps spec Y to glTF Y)
    const dy = r.cur[1] - r.home.cur[1];
    assert.ok(Math.abs(dy - (-0.9 * 0.125)) < 1e-4, `dy ${dy}`);
    assert.ok(Math.abs(r.cur[0] - r.home.cur[0]) < 1e-6 && Math.abs(r.cur[2] - r.home.cur[2]) < 1e-6);
    assert.deepEqual(r.prev, r.home.prev, 'the previous part sits exactly at home');
    assert.ok(r.curShown && r.biwShown && !r.nextShown && !r.brakesShown);
    assert.match(r.clone.name, /__assembly$/);
    assert.ok(r.clone.transparent && r.clone.opacity > 0 && r.clone.opacity < r.baseOpacity, JSON.stringify(r.clone));
    assert.ok(r.clone.sharedIsBase);
    assert.equal(r.sharedOpacity, 1, 'the shared material is untouched');
  });

  test('closures stage: parts under a hinge pivot fly in from the side; setAssemblyStep lands a part; the pivot keeps working', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, a = window.__a;
      const home = a.worldPos('door-front-left');
      const s = v.getAssemblySequence()[2];
      const dur = v.getAssemblyState().duration_s;
      v.setAssemblyProgress((s.start_s + 0.6 + 0.35 * 0.2) / dur); // door-front-left at k = 0.2
      const flying = a.worldPos('door-front-left');
      const st = v.setAssemblyStep(2, 0);
      const landed = a.worldPos('door-front-left');
      await v.setOpen('door-front-left', 1, { animate: false });
      const pivotQuat = v.model.pivots.get('door-front-left').node.quaternion.toArray();
      v.stopAssembly();
      const openAfter = v.getOpen('door-front-left');
      await v.setOpen('door-front-left', 0, { animate: false });
      return { home, flying, landed, st, pivotQuat, openAfter };
    });
    // from_mm [0, 300, 1400]: spec +Z (vehicle left) is world +X
    assert.ok(r.flying[0] - r.home[0] > 0.5, `x offset ${r.flying[0] - r.home[0]}`);
    assert.ok(r.flying[1] > r.home[1]);
    assert.deepEqual(r.landed, r.home);
    assert.equal(r.st.partId, 'door-front-left');
    assert.equal(r.st.stage, 2);
    assert.notDeepEqual(r.pivotQuat, [0, 0, 0, 1], 'setOpen works during assembly');
    assert.equal(r.openAfter, 1, 'stopAssembly leaves closures as they are');
  });

  test('stopAssembly restores transforms, materials and the previous visibility state (hidden parts, isolate)', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, a = window.__a;
      v.setVisible('hood', false);
      v.setVisible('interior', false);
      const before = { m: a.matrices(), shown: a.shown(), mats: a.materials() };
      v.playAssembly({ speed: 4 });
      for (let i = 0; i < 300 && !(v.getAssemblyState().progress > 0.01); i++) await new Promise((res) => setTimeout(res, 50));
      v.pauseAssembly();
      const during = { hoodVisible: v.isVisible('hood'), playing: v.getAssemblyState().playing, progress: v.getAssemblyState().progress };
      v.setAssemblyProgress(0.52);
      const stopped = v.stopAssembly();
      const after = { m: a.matrices(), shown: a.shown(), mats: a.materials(), hood: v.isVisible('hood'), interior: v.isVisible('interior'), active: v.isAssembling(), again: v.stopAssembly(),
        clones: v.model.meshes.filter((x) => x.material.userData?.asmFade).length };
      v.setVisible('hood', true); v.setVisible('interior', true);
      return { before, during, stopped, after };
    });
    assert.equal(r.during.hoodVisible, true, 'assembly mode shows everything while it builds');
    assert.equal(r.during.playing, false);
    assert.ok(r.during.progress > 0);
    assert.equal(r.stopped, true);
    assert.equal(r.after.again, false, 'stopAssembly when not assembling returns false');
    assert.equal(r.after.active, false);
    assert.equal(r.after.hood, false);
    assert.equal(r.after.interior, false);
    assert.ok(maxDiff(r.before.m, r.after.m) < 1e-6);
    assert.deepEqual(r.after.shown, r.before.shown);
    assert.deepEqual(r.after.mats, r.before.mats);
    assert.equal(r.after.clones, 0);
  });

  test('events: assemblyStep { stage, stageName, partId, partIndex, total } and assemblyComplete (scrub and play)', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      const steps = [], done = [];
      const off1 = v.on('assemblyStep', (e) => steps.push(e));
      const off2 = v.on('assemblyComplete', (e) => done.push(e));
      v.setAssemblyProgress(0);
      v.setAssemblyProgress(0.5);
      v.setAssemblyProgress(0.5); // no change, no event
      v.setAssemblyStep(3, 1);
      v.setAssemblyProgress(1);
      const scrubbed = { steps: steps.length, done: done.length };
      v.setAssemblyProgress(0.985);
      const completed = new Promise((res) => { const off = v.on('assemblyComplete', () => { off(); res(true); }); setTimeout(() => res(false), 15000); });
      v.playAssembly({ speed: 4 });
      const playing = v.getAssemblyState().playing;
      const ok = await completed;
      const end = v.getAssemblyState();
      off1(); off2();
      v.stopAssembly();
      return { steps, done, scrubbed, ok, playing, end };
    });
    assert.equal(r.scrubbed.steps, 4);
    assert.equal(r.scrubbed.done, 1);
    const s = r.steps[2];
    assert.deepEqual(Object.keys(s).filter((k) => ['stage', 'stageName', 'partId', 'partIndex', 'total'].includes(k)).sort(), ['partId', 'partIndex', 'stage', 'stageName', 'total']);
    assert.equal(s.stage, 3); assert.equal(s.stageName, 'Brakes'); assert.equal(s.partId, 'caliper-front-left'); assert.equal(s.indexInStage, 1);
    assert.equal(r.steps[0].partId, null);
    assert.equal(r.steps[0].total, s.total);
    assert.ok(r.playing);
    assert.ok(r.ok, 'assemblyComplete fired during playback');
    assert.equal(r.end.playing, false);
    assert.equal(r.end.progress, 1);
    assert.ok(r.steps.length > 4, 'playback emits steps');
  });

  test('invalid input throws clear errors', async () => {
    assert.match(await throwsIn(page, (v) => v.setAssemblyProgress(1.5)), /RangeError: setAssemblyProgress must be a number in \[0, 1\]/);
    assert.match(await throwsIn(page, (v) => v.setAssemblyProgress('0.5')), /RangeError/);
    assert.match(await throwsIn(page, (v) => v.setAssemblyProgress(NaN)), /RangeError/);
    assert.match(await throwsIn(page, (v) => v.setAssemblyStep(99)), /RangeError: setAssemblyStep: stageIndex must be an integer in \[0, 4\]/);
    assert.match(await throwsIn(page, (v) => v.setAssemblyStep(0.5)), /RangeError/);
    assert.match(await throwsIn(page, (v) => v.setAssemblyStep(1, 9)), /partIndex must be an integer in \[0, 3\] for stage "marriage"/);
    assert.match(await throwsIn(page, (v) => v.playAssembly({ speed: 0 })), /RangeError: playAssembly: speed/);
    assert.match(await throwsIn(page, (v) => v.playAssembly({ speed: 'fast' })), /RangeError/);
    assert.match(await throwsIn(page, (v) => v.playAssembly({ loop: 'yes' })), /TypeError: playAssembly: loop must be a boolean/);
    assert.match(await throwsIn(page, (v) => v.playAssembly({ sped: 2 })), /TypeError: playAssembly: unknown option "sped"/);
    assert.match(await throwsIn(page, (v) => v.playAssembly(null)), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setAssemblyHighlight(1)), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.focusPart('nope')), /focusPart: unknown part "nope"/);
    assert.match(await throwsIn(page, (v) => v.focusPart(42)), /TypeError/);
    assert.equal(await page.evaluate(() => window.vehicleViewer.isAssembling()), false, 'failed calls do not enter assembly mode');
  });

  test('coexists with paint, variants, lights and explode; leaving restores visibility', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, a = window.__a;
      const before = a.shown();
      v.setAssemblyProgress(0.8);
      v.setPaint({ color: '#224466', finish: 'satin' }); // rebuilds fade clones from the new paint
      v.setLights(true);
      v.setVariant('front_protection', 'offroad'); // the plan follows the variant
      const seq = v.getAssemblySequence().flatMap((s) => s.parts);
      v.setExplode(0.3);
      v.setAssemblyProgress(1);
      v.setExplode(0);
      const shownAt1 = a.shown();
      v.stopAssembly();
      v.setVariant('front_protection', null);
      v.setLights(false);
      v.setPaint({ preset: 'paint-solid-gloss-default' });
      return { before, after: a.shown(), seqHasOffroad: seq.includes('front-skid-guard-offroad'), seqHasStd: seq.includes('front-skid-plate'), offroadAt1: shownAt1.includes('front-skid-guard-offroad') };
    });
    assert.ok(r.seqHasOffroad && !r.seqHasStd);
    assert.ok(r.offroadAt1);
    assert.deepEqual(r.after, r.before);
  });

  test('getPart: catalog refs, material note, dimensions (spec dimensions_mm or bounding box in the spec frame)', async () => {
    const r = await page.evaluate(() => ({ hood: window.vehicleViewer.getPart('hood'), cal: window.vehicleViewer.getPart('caliper-front-left'), floor: window.vehicleViewer.getPart('floor-pan') }));
    assert.deepEqual(r.hood.dimensions, { length: 1670, width: 1900, height: 50, source: 'spec' });
    assert.equal(r.cal.materialNote, 'Cast aluminium, painted');
    assert.equal(r.cal.catalog.refs[0].part_number, '190-421-12-00');
    assert.equal(r.cal.catalog.refs[0].slug, 'brakes--front-wheel-brake');
    // floor-pan box(-4.2, 0.6, 0.5, 0.54, -0.92, 0.92) m
    assert.deepEqual(r.floor.dimensions, { length: 4800, width: 1840, height: 40, source: 'bbox' });
    assert.deepEqual(r.floor.catalog, { refs: [], note: '' });
  });

  test('focusPart frames the part (target at its centre, closer camera, perspective) and emits focusChange', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer;
      v.setCamera('front', { projection: 'orthographic', animate: false });
      let ev = null;
      const off = v.on('focusChange', (e) => { ev = e; });
      const d0 = v.perspCamera.position.distanceTo(v.controls.target);
      const p = v.focusPart('caliper-front-left', { animate: false });
      off();
      const box = new v.model.bounds.constructor().setFromObject(v.model.partNodes.get('caliper-front-left'));
      const c = box.getCenter(v.controls.target.clone());
      const out = { id: p.id, target: v.controls.target.toArray(), center: c.toArray(), dist: v.camera.position.distanceTo(v.controls.target), d0,
        persp: v.camera.isPerspectiveCamera, ev, view: v.getCamera().view };
      v.setCamera('front-3q', { animate: false });
      return out;
    });
    assert.equal(r.id, 'caliper-front-left');
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(r.target[i] - r.center[i]) < 1e-6);
    assert.ok(r.dist < 2 && r.dist > 0.1, `distance ${r.dist}`);
    assert.ok(r.persp);
    assert.equal(r.view, null);
    assert.equal(r.ev.id, 'caliper-front-left');
  });
});

describe('assembly UI', () => {
  test('Assembly panel: play/pause, speed, scrubber with stage ticks, stage card and part caption with catalog numbers', async () => {
    await page.click('.section > summary:has-text("Assembly")');
    assert.equal(await page.locator('.asm-tick').count(), 5);
    await page.click('.seg-btn[data-speed="4"]');
    await page.click('[data-asm="play"]');
    await page.waitForFunction(() => window.vehicleViewer.getAssemblyState().playing && window.vehicleViewer.getAssemblyState().speed === 4);
    assert.match(await page.locator('[data-asm="play"]').innerText(), /Pause/);
    await page.waitForFunction(() => window.vehicleViewer.getAssemblyState().installed > 0, null, { timeout: 20000 });
    await page.click('[data-asm="play"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getAssemblyState().playing), false);
    await page.evaluate(() => window.vehicleViewer.setAssemblyStep(3, 1));
    const cap = page.locator('.asm-caption');
    await cap.waitFor({ state: 'visible' });
    const text = await cap.innerText();
    for (const s of ['caliper front left', 'caliper-front-left', '190-421-12-00', 'Cast aluminium, painted', 'mm (bbox)', 'brakes']) assert.ok(text.toLowerCase().includes(s.toLowerCase()), `caption lacks ${s}: ${text}`);
    assert.match(await page.locator('.asm-stage-name').innerText(), /4\. Brakes/);
    // scrubber drives setAssemblyProgress
    await page.locator('[data-asm="scrub"]').fill('0.25');
    assert.ok(Math.abs(await page.evaluate(() => window.vehicleViewer.getAssemblyState().progress) - 0.25) < 1e-9);
    // next / prev buttons step part by part
    const p0 = await page.evaluate(() => window.vehicleViewer.getAssemblyState().partIndex);
    await page.click('[data-asm="next"]');
    const p1 = await page.evaluate(() => window.vehicleViewer.getAssemblyState().partIndex);
    assert.equal(p1, p0 + 1);
    await page.click('[data-asm="prev"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getAssemblyState().partIndex), p0);
    // the share hash carries the progress
    await page.waitForFunction(() => /&assembly=0\.\d+/.test(location.hash));
    await page.click('[data-asm="stop"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.isAssembling()), false);
    await cap.waitFor({ state: 'hidden' });
  });

  test('#assembly=0.42 opens the simulation at that progress', async () => {
    const p = await env.browser.newPage({ viewport: { width: 1280, height: 720 } });
    const problems = [];
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
    await p.goto(`${env.srv.url}/viewer/index.html?model=${FIXTURE_ID}&registry=${FIXTURE_REGISTRY}#assembly=0.42`);
    await p.waitForFunction(() => window.__ready === true);
    const st = await p.evaluate(() => window.vehicleViewer.getAssemblyState());
    assert.equal(st.active, true);
    assert.ok(Math.abs(st.progress - 0.42) < 1e-9);
    assert.ok(await p.locator('.asm-caption').isVisible());
    assert.deepEqual(problems, []);
    await p.close();
  });
});

describe('parts catalog browser', () => {
  test('search by part number (with or without separators) finds the part; clicking selects, focuses and shows the detail card', async () => {
    await page.click('#parts-toggle');
    await page.locator('#parts-drawer').waitFor({ state: 'visible' });
    assert.equal(await page.getAttribute('#parts-toggle', 'aria-expanded'), 'true');
    const total = await page.locator('#parts-drawer .part-row').count();
    assert.equal(total, 82);
    const visibleRows = () => page.evaluate(() => [...document.querySelectorAll('#parts-drawer .part-row')].filter((r) => !r.hidden).map((r) => r.dataset.part));
    await page.fill('.parts-pane .parts-search', '190-421-13');
    assert.deepEqual(await visibleRows(), ['caliper-front-right']);
    await page.fill('.parts-pane .parts-search', '1904211300');
    assert.deepEqual(await visibleRows(), ['caliper-front-right']);
    await page.fill('.parts-pane .parts-search', 'caliper front');
    assert.deepEqual((await visibleRows()).sort(), ['caliper-front-left', 'caliper-front-right']);
    await page.fill('.parts-pane .parts-search', 'hood');
    assert.ok((await visibleRows()).includes('hood'));
    // grouped by assembly, then catalog category
    assert.equal(await page.locator('.parts-asm[data-assembly="frame"] .parts-cat[data-category="Front Wheel Brake"] .part-row').count(), 3);
    await page.fill('.parts-pane .parts-search', '190-421-12-00');
    const before = await page.evaluate(() => window.vehicleViewer.getCamera());
    await page.click('.part-row[data-part="caliper-front-left"]');
    await page.waitForFunction(() => window.vehicleViewer._selected === 'caliper-front-left');
    const detail = page.locator('.part-detail');
    await detail.waitFor({ state: 'visible' });
    const t = await detail.innerText();
    for (const s of ['caliper-front-left', 'Frame / chassis', 'PAINT_CALIPER', '190-421-12-00', 'Fixed Caliper', 'Cast aluminium, painted', 'mm', 'estimated']) assert.ok(t.includes(s), `detail lacks ${s}: ${t}`);
    assert.equal(await detail.locator('.badge').count(), 1);
    await page.waitForTimeout(800); // camera animation
    const after = await page.evaluate(() => window.vehicleViewer.getCamera());
    assert.notDeepEqual(after.target, before.target, 'focusPart moved the camera');
    // diagram thumbnail from catalog.json, opens larger
    const thumb = detail.locator('.thumb img');
    await thumb.waitFor();
    await page.waitForFunction(() => document.querySelector('.part-detail .thumb img').naturalWidth > 0);
    await detail.locator('.thumb').click();
    await page.locator('.lightbox img').waitFor({ state: 'visible' });
    assert.match(await page.locator('.lightbox figcaption').innerText(), /Front Wheel Brake/);
    await page.keyboard.press('Escape');
    await page.locator('.lightbox').waitFor({ state: 'hidden' });
    // isolate / show all
    await detail.locator('[data-action="isolate"]').click();
    assert.equal(await page.evaluate(() => window.vehicleViewer.exportState().isolated), 'caliper-front-left');
    await detail.locator('[data-action="show-all"]').click();
    assert.equal(await page.evaluate(() => window.vehicleViewer.exportState().isolated), null);
  });

  test('low-confidence filter', async () => {
    await page.fill('.parts-pane .parts-search', '');
    await page.check('.parts-pane label:has-text("Low confidence") input');
    const rows = await page.evaluate(() => [...document.querySelectorAll('#parts-drawer .part-row')].filter((r) => !r.hidden).map((r) => r.dataset.part).sort());
    assert.deepEqual(rows, ['badge-front', 'display-center']);
    await page.uncheck('.parts-pane label:has-text("Low confidence") input');
  });

  test('Catalog tab lists categories, diagrams and part numbers, marking the modeled ones', async () => {
    await page.click('.drawer-tabs .seg-btn[data-tab="catalog"]');
    await page.locator('.catalog-pane details.cat').first().waitFor();
    assert.equal(await page.locator('.catalog-pane details.cat').count(), 3);
    await page.click('.catalog-pane details.cat[data-slug="brakes--front-wheel-brake"] > summary');
    const rows = page.locator('.catalog-pane details.cat[data-slug="brakes--front-wheel-brake"] tr');
    assert.equal(await rows.count(), 4);
    const modeled = await page.evaluate(() => [...document.querySelectorAll('.catalog-pane tr')].map((r) => [r.dataset.pn, r.classList.contains('modeled')]));
    assert.deepEqual(Object.fromEntries(modeled), { '190-421-12-00': true, '190-421-13-00': true, '000-421-56-12': true, '000-420-71-04': false });
    assert.match(await page.locator('.catalog-pane details.cat[data-slug="brakes--front-wheel-brake"] summary .count').innerText(), /3\/4/);
    await page.fill('.catalog-pane .parts-search', '290-760');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.catalog-pane details.cat')].filter((d) => !d.hidden).map((d) => d.dataset.slug).join()), 'body--front-door');
    const lines = await page.evaluate(() => [...document.querySelectorAll('.catalog-pane details.cat[data-slug="body--front-door"] tr')].filter((r) => !r.hidden).map((r) => r.dataset.pn));
    assert.deepEqual(lines, ['290-760-01-00']);
    await page.fill('.catalog-pane .parts-search', '');
    // a modeled chip jumps to the part
    await page.click('.catalog-pane tr[data-pn="190-421-13-00"] .modeled-chip');
    await page.waitForFunction(() => window.vehicleViewer._selected === 'caliper-front-right');
    assert.ok(await page.locator('.parts-pane').isVisible());
    await page.click('.drawer-close');
    await page.locator('#parts-drawer').waitFor({ state: 'hidden' });
  });

  test('without catalog.json the browser degrades gracefully', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      const saved = v.model.catalog;
      v.model.catalog = undefined; v.model.catalogPromise = null;
      const realFetch = window.fetch;
      window.fetch = async (u, o) => (String(u).endsWith('catalog.json') ? new Response('nope', { status: 404 }) : realFetch(u, o));
      const cat = await v.loadCatalog();
      window.fetch = realFetch;
      const diag = v.catalogDiagramFor({ slug: 'brakes--front-wheel-brake', diagram: 1 });
      v.model.catalog = saved; v.model.catalogPromise = Promise.resolve(saved);
      return { cat, diag };
    });
    assert.equal(r.cat, null);
    assert.equal(r.diag, null);
  });

  test('390x844: drawer covers the screen, caption sits at the top, no console problems', async () => {
    const p = await env.open({}, { width: 390, height: 844 });
    await p.click('#parts-toggle');
    const box = await p.locator('#parts-drawer').boundingBox();
    assert.ok(box.width >= 389 && box.height >= 843, JSON.stringify(box));
    await p.fill('.parts-pane .parts-search', '000-421-56-12');
    await p.click('.part-row[data-part="brake-rotor-front-left"]');
    await p.locator('.part-detail').waitFor({ state: 'visible' });
    await p.click('.drawer-close');
    await p.evaluate(() => window.vehicleViewer.setAssemblyStep(0, 0));
    const cap = await p.locator('.asm-caption').boundingBox();
    assert.ok(cap.y < 120 && cap.width <= 390, JSON.stringify(cap));
    assert.doesNotMatch(await p.locator('.asm-caption').innerText(), /\b(null|undefined)\b/, 'optional caption fields are omitted');
    assert.deepEqual(p.consoleProblems, []);
    await p.close();
  });
});

test('zero console errors or warnings on the main page', () => {
  assert.deepEqual(page.consoleProblems, []);
});
