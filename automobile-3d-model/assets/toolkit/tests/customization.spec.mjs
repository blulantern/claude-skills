// Grille glow lamp function, model-filtered paint presets and two-tone paint (node:test + Playwright). Run with `npm test`.
// Fixture: tests/fixtures/make-fixture.mjs (kidney-glow-left/right emitters, body-lower split along the coachline,
// paints.json presets for test-vehicle and test-vehicle-plain, two-tone presets). registry-plain.json loads the same
// vehicle as test-vehicle-plain: no grille glow, no split meshes.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setup, throwsIn } from './helpers.mjs';

let env, page;
const TWO_TONE = 'two-tone-midnight-black-over-candy-red';

const HELPERS = () => {
  const v = () => window.vehicleViewer;
  window.__c = {
    mesh: (name) => v().scene.getObjectByName(name),
    lamp: (pid) => {
      const m = v().scene.getObjectByName(pid).material;
      return { name: m.name, intensity: m.emissiveIntensity, color: '#' + m.color.getHexString(), emissive: '#' + m.emissive.getHexString(), full: m.userData.lamp?.full, sweep: m.userData.sweep?.uLampSweep.value };
    },
    sources: (fn) => v().getLampSources().filter((s) => s.functions.includes(fn)),
    mat: (m) => ({ name: m.name, color: m.color.getHexString(), metalness: m.metalness, roughness: m.roughness, clearcoat: m.clearcoat, sheen: m.sheen, iridescence: m.iridescence, flake: !!m.normalMap, transparent: m.transparent }),
    reset: () => { v().setLights(false); v().setPaint({ preset: 'paint-solid-gloss-default' }); v().setXray(false); v().setStructureView(false); },
  };
};

before(async () => {
  env = await setup();
  page = await env.open();
  await page.evaluate(HELPERS);
});
after(async () => { await env?.close(); });

describe('grille glow (lamp function grille_glow)', () => {
  test('listed with its display name, indexed per side, derived glow sources, off at load', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, c = window.__c;
      const f = v.listLampFunctions().find((x) => x.id === 'grille_glow');
      const light = (s) => v.model.lampSources.find((x) => x.light.name === s.id).light;
      return { f, info: v.getModelInfo().lampFunctions.some((x) => x.id === 'grille_glow'), present: v.getLights().present.includes('grille_glow'),
        sides: ['kidney-glow-left', 'kidney-glow-right'].map((id) => c.mesh(id).userData.lampSide),
        split: c.mesh('kidney-glow-left').material !== c.mesh('kidney-glow-right').material,
        off: c.lamp('kidney-glow-left'), def: v.model.matDefs.get('mat-lamp-grille-glow').lamp,
        src: c.sources('grille_glow').map((s) => ({ ...s, shadow: light(s).castShadow, type: light(s).type })),
        state: v.getLights().functions.grille_glow };
    });
    assert.deepEqual([r.f.id, r.f.label, r.f.count], ['grille_glow', 'Kidney grille glow', 2]);
    assert.ok(r.info && r.present);
    assert.deepEqual(r.sides, ['left', 'right']);
    assert.ok(r.split, 'left and right contours have their own material instance');
    assert.equal(r.state, false);
    assert.equal(r.off.intensity, 0);
    assert.equal(r.off.color, r.def.off_base_color);
    assert.equal(r.f.sources, 2);
    for (const s of r.src) {
      assert.equal(s.role, 'glow'); assert.equal(s.type, 'SpotLight'); assert.equal(s.shadow, false);
      assert.ok(Math.abs(s.angle - 65) < 1e-6, 'wide soft spot');
      assert.equal(s.active, false);
      assert.ok(s.direction[2] > 0.8, `faces forward: ${s.direction}`);
    }
  });

  test('setLight toggles it independently of the DRL (no alias), at full cool-white intensity', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, c = window.__c;
      v.setLight('drl', true);
      const drlOnly = { glow: c.lamp('kidney-glow-left').intensity, fn: v.getLights().functions.grille_glow, src: c.sources('grille_glow').filter((s) => s.active).length };
      v.setLight('drl', false);
      const st = v.setLight('grille_glow', true);
      const on = { L: c.lamp('kidney-glow-left'), R: c.lamp('kidney-glow-right'), drl: c.lamp('headlamp-left').intensity, bar: c.lamp('light-bar-front').intensity,
        src: c.sources('grille_glow').map((s) => [s.active, s.intensity, s.color]) };
      v.setLight('low_beam', true);
      const withLow = c.lamp('kidney-glow-left').intensity;
      v.setLight('low_beam', false);
      v.setLight('grille_glow', false);
      return { drlOnly, st: st.functions, on, withLow, off: c.lamp('kidney-glow-left'), offSrc: c.sources('grille_glow').filter((s) => s.active).length, def: v.model.matDefs.get('mat-lamp-grille-glow').lamp };
    });
    assert.deepEqual(r.drlOnly, { glow: 0, fn: false, src: 0 }, 'the DRL does not light the grille');
    assert.equal(r.st.grille_glow, true); assert.equal(r.st.drl, false);
    assert.equal(r.on.drl, 0); assert.equal(r.on.bar, 0);
    assert.equal(r.on.L.intensity, Math.min(r.def.on_intensity, 4));
    assert.equal(r.on.L.emissive, r.def.on_emissive);
    assert.equal(r.on.R.intensity, r.on.L.intensity);
    assert.ok(r.on.src.length === 2 && r.on.src.every(([a, i]) => a && i > 0), JSON.stringify(r.on.src));
    assert.equal(r.withLow, r.on.L.intensity, 'stays at full level with the headlamps (no position dimming)');
    assert.equal(r.off.intensity, 0); assert.equal(r.off.color, r.def.off_base_color); assert.equal(r.offSrc, 0);
  });

  test('master switch turns it on with the DRL and off with everything', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, c = window.__c;
      const on = v.setLights(true).functions;
      const lit = c.lamp('kidney-glow-left').intensity;
      const noHead = v.setLights(true, { headlights: false }).functions;
      const off = v.setLights(false).functions;
      return { on, lit, noHead, off, litOff: c.lamp('kidney-glow-right').intensity };
    });
    assert.equal(r.on.grille_glow, true); assert.equal(r.on.drl, true); assert.ok(r.lit > 0);
    assert.equal(r.noHead.grille_glow, true); assert.equal(r.noHead.low_beam, false);
    assert.ok(Object.values(r.off).every((x) => x === false));
    assert.equal(r.litOff, 0);
  });

  test('welcome: the grille lights first, sweeping from the centre outward across both kidneys, then settles', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, c = window.__c;
      const bar = v.model.lampMaterials.get('mat-lamp-drl|center');
      const p = v.playLightSequence('welcome');
      const active = c.sources('grille_glow').map((s) => s.active);
      const at = (ms) => { v._applyLampLevels(v._welcome.start + ms); return { L: c.lamp('kidney-glow-left'), R: c.lamp('kidney-glow-right'), bar: bar.userData.sweep.uLampSweep.value, side: c.lamp('headlamp-left').intensity, src: c.sources('grille_glow').map((s) => s.intensity) }; };
      const t0 = at(0), t250 = at(250), t600 = at(600);
      await p;
      return { active, t0, t250, t600, after: { L: c.lamp('kidney-glow-left'), act: c.sources('grille_glow').filter((s) => s.active).length, seq: v.getLights().sequence } };
    });
    assert.ok(r.active.every(Boolean), 'grille sources in the scene during the sequence');
    assert.equal(r.t0.L.sweep, 0, 'sweep starts at the centre');
    assert.ok(r.t250.L.sweep > r.t250.bar, `grille sweep leads the DRL bar (${r.t250.L.sweep} vs ${r.t250.bar})`);
    assert.ok(r.t250.L.sweep > 0.4 && r.t250.L.sweep === r.t250.R.sweep, 'both kidneys share one sweep across the grille');
    assert.ok(r.t250.L.intensity > 0 && r.t250.R.intensity > 0, 'lit while the side lamps still wait');
    assert.equal(r.t250.side, 0);
    assert.equal(r.t600.L.sweep, 100, 'grille fully revealed before the DRL bar finishes');
    assert.ok(r.t600.bar < 100);
    assert.ok(r.t600.src.every((i) => i > 0));
    assert.equal(r.after.seq, null); assert.equal(r.after.L.intensity, 0); assert.equal(r.after.L.sweep, 100); assert.equal(r.after.act, 0);
  });

  test('validation still throws on unknown functions; state round-trip; UI chip; glow= URL param', async () => {
    assert.match(await throwsIn(page, (v) => v.setLight('grille', true)), /unknown lamp function "grille"/);
    assert.match(await throwsIn(page, (v) => v.setLight('kidney_glow', true)), /unknown lamp function/);
    assert.match(await throwsIn(page, (v) => v.setLight('grille_glow', 'on')), /TypeError/);
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      v.setLight('grille_glow', true);
      const s = v.exportState();
      v.setLights(false);
      const back = await v.importState(JSON.stringify(s));
      const lit = window.__c.lamp('kidney-glow-left').intensity > 0;
      v.setLights(false);
      return { s: s.lights.functions, back: back.lights.functions, lit };
    });
    assert.equal(r.s.grille_glow, true); assert.equal(r.s.drl, false);
    assert.deepEqual(r.back, r.s); assert.ok(r.lit);
    await page.click('.section > summary:has-text("Lights")');
    assert.equal(await page.locator('.chip[data-lamp="grille_glow"]').innerText(), 'Kidney grille glow');
    assert.match(await page.locator('label:has-text("Lights on")').innerText(), /grille glow/);
    await page.click('.chip[data-lamp="grille_glow"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getLights().functions.grille_glow), true);
    assert.equal(await page.getAttribute('.chip[data-lamp="grille_glow"]', 'aria-pressed'), 'true');
    await page.evaluate(() => window.vehicleViewer.setLights(false));
    assert.equal(await page.getAttribute('.chip[data-lamp="grille_glow"]', 'aria-pressed'), 'false');
    const p = await env.open({ capture: '1', view: 'front', glow: '1' });
    const g = await p.evaluate(() => window.vehicleViewer.getLights().functions);
    assert.equal(g.grille_glow, true); assert.equal(g.drl, false);
    await p.evaluate(() => window.__capture({ view: 'front-3q', glow: '0' }));
    assert.equal(await p.evaluate(() => window.vehicleViewer.getLights().functions.grille_glow), false);
    await p.evaluate(() => window.__capture({ view: 'front-3q', lights: 'on' }));
    assert.equal(await p.evaluate(() => window.vehicleViewer.getLights().functions.grille_glow), true, 'lights=on lights the grille');
    await p.evaluate(() => window.__capture({ view: 'front-3q', lights: 'on', glow: '0' }));
    assert.deepEqual(await p.evaluate(() => { const f = window.vehicleViewer.getLights().functions; return [f.drl, f.grille_glow]; }), [true, false], 'glow=0 after lights=on');
    assert.deepEqual(p.consoleProblems, []);
    await p.close();
  });
});

describe('paint presets filtered by model', () => {
  test('getPaintPresets/getModelInfo offer only presets for the loaded model (or without models); others throw like unknown ones', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, i = v.getModelInfo();
      return { ids: v.getPaintPresets().map((p) => p.id), singles: i.presets.map((p) => p.id), two: i.twoTonePresets.map((p) => p.id),
        ridge: v.getPaintPresets().find((p) => p.id === 'paint-fixture-blue-ridge'), all: v.model.allPresets.length };
    });
    assert.ok(r.ids.includes('paint-fixture-blue-ridge') && r.ids.includes('paint-candy-red'), 'model-specific and universal presets');
    assert.ok(!r.ids.includes('paint-plain-only-green'), 'a preset for another model is not offered');
    assert.ok(!r.ids.includes('two-tone-other-model'));
    assert.deepEqual(r.two, [TWO_TONE, 'two-tone-white-over-blue-ridge']);
    assert.ok(!r.singles.some((id) => r.two.includes(id)), 'getModelInfo().presets lists single-colour presets only');
    assert.deepEqual([r.ridge.kind, r.ridge.oem_code, r.ridge.years, r.ridge.verified, r.ridge.models], ['single', 'C1X', '2026-', true, ['test-vehicle']]);
    assert.match(await throwsIn(page, (v) => v.setPaint({ preset: 'paint-plain-only-green' })), /unknown preset "paint-plain-only-green" \(not offered for model "test-vehicle"\)/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ preset: 'two-tone-other-model' })), /unknown preset/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ preset: 'no-such-preset' })), /unknown preset "no-such-preset"$/);
    await page.evaluate(() => window.vehicleViewer.setPaint({ preset: 'paint-fixture-blue-ridge' }));
    assert.deepEqual(await page.evaluate(() => { const p = window.vehicleViewer.getPaint().body; return [p.color, p.finish]; }), ['#2b4c7e', 'metallic']);
  });

  test('UI: swatches follow the filter and show the OEM code', async () => {
    assert.equal(await page.locator('.swatch[data-preset="paint-plain-only-green"]').count(), 0);
    const title = await page.getAttribute('.swatch[data-preset="paint-fixture-blue-ridge"]', 'title');
    assert.match(title, /Blue Ridge Metallic \(C1X, metallic\)/);
    assert.match(await page.getAttribute('.swatch[data-preset="paint-fixture-blue-ridge"]', 'aria-label'), /C1X/);
    await page.click('.swatch[data-preset="paint-candy-red"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getPaint().body.color), '#9b0a14');
  });

  test('another model id sees its own presets; no split meshes -> no lower zone, no two-tone, no grille glow', async () => {
    const p = await env.open({ registry: '/tests/fixtures/registry-plain.json', model: 'test-vehicle-plain' });
    const r = await p.evaluate(() => {
      const v = window.vehicleViewer, i = v.getModelInfo();
      return { ids: v.getPaintPresets().map((x) => x.id), zones: i.paintZones, two: i.twoTonePresets.length, lower: 'lower' in v.getPaint(),
        state: Object.keys(v.exportState().paint), fns: v.listLampFunctions().map((f) => f.id),
        mats: [...new Set(v.model.meshes.map((m) => m.material.name))].filter((n) => n.startsWith('PAINT_')).sort() };
    });
    assert.ok(r.ids.includes('paint-plain-only-green') && !r.ids.includes('paint-fixture-blue-ridge'));
    assert.ok(!r.ids.some((id) => id.startsWith('two-tone-')), 'two-tone presets need a split zone');
    assert.deepEqual(r.zones, ['body', 'accent', 'caliper']);
    assert.equal(r.two, 0); assert.equal(r.lower, false);
    assert.deepEqual(r.state, ['body', 'accent', 'caliper']);
    assert.ok(!r.fns.includes('grille_glow'));
    assert.deepEqual(r.mats, ['PAINT_ACCENT', 'PAINT_BODY', 'PAINT_CALIPER']);
    assert.equal(await p.locator('.seg-btn[data-zone="lower"]').count(), 0, 'no lower-zone tab');
    assert.equal(await p.locator('.swatch-two-tone').count(), 0, 'no two-tone group');
    assert.equal(await p.locator('.swatch[data-preset="paint-plain-only-green"]').count(), 1);
    assert.match(await throwsIn(p, (v) => v.setPaint({ preset: 'paint-fixture-blue-ridge' })), /not offered for model "test-vehicle-plain"/);
    assert.match(await throwsIn(p, (v) => v.setPaint({ zone: 'lower', color: '#ff0000' })), /unknown paint zone "lower"/);
    assert.match(await throwsIn(p, (v) => v.clearPaintZone('lower')), /unknown paint zone/);
    // a state from a two-tone model with lower: null still imports
    await p.evaluate(() => window.vehicleViewer.importState({ paint: { body: { color: '#123456', finish: 'gloss' }, lower: null } }));
    assert.equal(await p.evaluate(() => window.vehicleViewer.getPaint().body.color), '#123456');
    assert.deepEqual(p.consoleProblems, []);
    await p.close();
  });
});

describe('two-tone paint (split zone "lower")', () => {
  test('unset: the split meshes render with PAINT_BODY (single colour)', async () => {
    await page.evaluate(() => window.__c.reset());
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, c = window.__c;
      return { lower: v.getPaint().lower, lowerMat: c.mesh('body-lower_lower').material === c.mesh('cab').material, upperMat: c.mesh('body-lower_upper').material.name,
        split: c.mesh('body-lower_lower').userData.paintSplit, zone: v.getModelInfo().paintZoneInfo.find((z) => z.id === 'lower'), exported: v.exportState().paint.lower };
    });
    assert.equal(r.lower, null);
    assert.ok(r.lowerMat, 'same shared PAINT_BODY instance as the rest of the body');
    assert.equal(r.upperMat, 'PAINT_BODY');
    assert.equal(r.split, 'lower');
    assert.deepEqual(r.zone, { id: 'lower', label: 'Lower body (two-tone)', material: 'PAINT_LOWER', split: 'lower', base: 'body' });
    assert.equal(r.exported, null);
  });

  test('a two-tone preset sets the body to its upper and the lower zone to its lower preset', async () => {
    const r = await page.evaluate((id) => {
      const v = window.vehicleViewer, c = window.__c, events = [];
      const off = v.on('paintChange', (e) => events.push([e.zone, e.color, e.finish, e.preset]));
      const ret = v.setPaint({ preset: id });
      off();
      return { ret: [ret.body.color, ret.lower.color], events, paint: v.getPaint(), lower: c.mat(c.mesh('body-lower_lower').material), upper: c.mat(c.mesh('body-lower_upper').material), cab: c.mesh('cab').material.name };
    }, TWO_TONE);
    assert.deepEqual(r.ret, ['#0c0d0f', '#9b0a14']);
    assert.deepEqual(r.events, [['body', '#0c0d0f', 'gloss', TWO_TONE], ['lower', '#9b0a14', 'candy', TWO_TONE]]);
    assert.deepEqual([r.paint.body.color, r.paint.body.finish, r.paint.lower.color, r.paint.lower.finish], ['#0c0d0f', 'gloss', '#9b0a14', 'candy']);
    assert.equal(r.lower.name, 'PAINT_LOWER');
    assert.ok(r.lower.metalness >= 0.8 && r.lower.flake, 'candy parameters on the lower body');
    assert.equal(r.upper.name, 'PAINT_BODY'); assert.equal(r.upper.color, '0c0d0f');
    assert.equal(r.cab, 'PAINT_BODY');
    // UI follows: two-tone swatch active
    assert.ok(await page.locator(`.swatch-two-tone[data-preset="${TWO_TONE}"]`).evaluate((b) => b.classList.contains('active')));
  });

  test('a single preset on the body resets the lower zone; colour/finish edits do not', async () => {
    const r = await page.evaluate((id) => {
      const v = window.vehicleViewer, c = window.__c;
      v.setPaint({ preset: id });
      v.setPaint({ color: '#334455' }); v.setPaint({ finish: 'satin' });
      const kept = v.getPaint().lower?.color;
      const events = [];
      const off = v.on('paintChange', (e) => events.push([e.zone, e.color]));
      v.setPaint({ preset: 'paint-ocean-blue-metallic' });
      off();
      return { kept, events, lower: v.getPaint().lower, mat: c.mesh('body-lower_lower').material === c.mesh('cab').material };
    }, TWO_TONE);
    assert.equal(r.kept, '#9b0a14');
    assert.deepEqual(r.events, [['body', '#1d4f7a'], ['lower', null]]);
    assert.equal(r.lower, null); assert.ok(r.mat, 'back on PAINT_BODY');
  });

  test('the lower zone takes all 7 finishes with the body mapping; clear via color: null or clearPaintZone', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, c = window.__c, out = {};
      v.setPaint({ preset: 'paint-midnight-black' });
      const first = v.setPaint({ zone: 'lower', finish: 'matte' }); // from "same as body": body colour, new finish
      for (const finish of ['matte', 'satin', 'gloss', 'metallic', 'pearlescent', 'candy', 'iridescent']) {
        v.setPaint({ zone: 'lower', color: '#9b0a14', finish });
        const lower = c.mat(c.mesh('body-lower_lower').material);
        v.setPaint({ color: '#9b0a14', finish });
        const body = c.mat(c.mesh('cab').material);
        out[finish] = { lower: { ...lower, name: 0 }, body: { ...body, name: 0 } };
      }
      v.setPaint({ preset: 'paint-midnight-black' });
      v.setPaint({ zone: 'lower', color: '#00ff00' });
      const viaNull = v.setPaint({ zone: 'lower', color: null });
      const nullState = v.getPaint().lower;
      v.setPaint({ zone: 'lower', color: '#00ff00' });
      const viaClear = v.clearPaintZone('lower');
      return { first: [first.color, first.finish], out, viaNull, nullState, viaClear, after: v.getPaint().lower, mat: c.mesh('body-lower_lower').material.name };
    });
    assert.deepEqual(r.first, ['#0c0d0f', 'matte']);
    for (const [f, x] of Object.entries(r.out)) assert.deepEqual(x.lower, x.body, `${f}: lower uses the body parameter mapping`);
    assert.equal(r.viaNull, null); assert.equal(r.nullState, null); assert.equal(r.viaClear, null); assert.equal(r.after, null);
    assert.equal(r.mat, 'PAINT_BODY');
  });

  test('validation', async () => {
    assert.match(await throwsIn(page, (v) => v.setPaint({ color: null })), /TypeError: setPaint: color null clears a split zone \(lower\)/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ zone: 'lower', color: null, finish: 'gloss' })), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.clearPaintZone('body')), /not a split zone/);
    assert.match(await throwsIn(page, (v) => v.clearPaintZone('roof')), /unknown paint zone "roof"/);
    assert.match(await throwsIn(page, (v, id) => v.setPaint({ zone: 'accent', preset: id }), TWO_TONE), /applies to the body/);
    assert.match(await throwsIn(page, (v, id) => v.setPaint({ preset: id, color: '#ffffff' }), TWO_TONE), /TypeError: setPaint: a two-tone preset cannot be combined/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ zone: 'lower', finish: 'glitter' })), /unknown finish/);
  });

  test('x-ray, structure view and part material restore treat PAINT_LOWER like the other paints', async () => {
    const r = await page.evaluate(async (id) => {
      const v = window.vehicleViewer, c = window.__c, m = () => c.mesh('body-lower_lower').material;
      v.setPaint({ preset: id });
      v.setXray(true);
      const xray = { name: m().name, transparent: m().transparent, opacity: m().opacity };
      v.setPaint({ zone: 'lower', color: '#00aa00', finish: 'gloss' });
      const xray2 = { name: m().name, color: m().color.getHexString() };
      v.setXray(false);
      v.setStructureView(true);
      const structure = m().name;
      v.setStructureView(false);
      const back = m().name;
      v.setMaterial('body-lower', 'mat-chrome');
      const swapped = [m().name, c.mesh('body-lower_upper').material.name];
      v.setMaterial('body-lower', null);
      const restored = [m().name, c.mesh('body-lower_upper').material.name];
      const part = v.getPart('body-lower');
      c.reset();
      return { xray, xray2, structure, back, swapped, restored, part: [part.paintable, part.paintZone] };
    }, TWO_TONE);
    assert.deepEqual(r.xray, { name: 'PAINT_LOWER__xray', transparent: true, opacity: 0.15 });
    assert.equal(r.xray2.name, 'PAINT_LOWER__xray'); assert.equal(r.xray2.color, '00aa00', 'x-ray follows lower paint changes');
    assert.equal(r.structure, '__ghost');
    assert.equal(r.back, 'PAINT_LOWER');
    assert.deepEqual(r.swapped, ['mat-chrome', 'mat-chrome']);
    assert.deepEqual(r.restored, ['PAINT_LOWER', 'PAINT_BODY'], 'null restores the split zone paint while it is set');
    assert.deepEqual(r.part, [true, 'body']);
  });

  test('exportState / importState and the share hash round-trip two-tone and single-colour states', async () => {
    const r = await page.evaluate(async (id) => {
      const v = window.vehicleViewer;
      v.setPaint({ preset: id });
      v.setPaint({ zone: 'lower', params: { roughness: 0.4 } });
      const s = v.exportState();
      v.setPaint({ preset: 'paint-glacier-white' });
      const single = v.exportState();
      await v.importState(JSON.stringify(s));
      const back = v.getPaint();
      const mat = window.__c.mesh('body-lower_lower').material.name;
      await v.importState(single);
      return { s: s.paint, single: single.paint.lower, back: [back.body.color, back.lower.color, back.lower.finish, back.lower.overrides], mat, after: v.getPaint().lower };
    }, TWO_TONE);
    assert.deepEqual(r.s.lower, { color: '#9b0a14', finish: 'candy', params: { roughness: 0.4 } });
    assert.equal(r.s.body.color, '#0c0d0f');
    assert.equal(r.single, null);
    assert.deepEqual(r.back, ['#0c0d0f', '#9b0a14', 'candy', { roughness: 0.4 }]);
    assert.equal(r.mat, 'PAINT_LOWER');
    assert.equal(r.after, null, 'importing a single-colour state clears the lower zone');
    // share hash
    await page.evaluate((id) => window.vehicleViewer.setPaint({ preset: id }), TWO_TONE);
    await page.waitForFunction(() => {
      const m = location.hash.match(/^#s=([\w-]+)/);
      return m && /"lower":\{"color":"#9b0a14"/.test(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    });
    const url = await page.evaluate(() => location.href);
    const p2 = await env.browser.newPage({ viewport: { width: 1280, height: 720 } });
    await p2.goto(url);
    await p2.waitForFunction(() => window.__ready === true && window.vehicleViewer.getPaint().lower?.color === '#9b0a14', null, { timeout: 120000 });
    assert.equal(await p2.evaluate(() => window.vehicleViewer.getPaint().body.color), '#0c0d0f');
    await p2.close();
    await page.evaluate(() => window.__c.reset());
  });

  test('URL paint=<two-tone preset id>, paint2=<color:finish>|none, capture mode', async () => {
    const a = await env.open({ paint: TWO_TONE });
    assert.deepEqual(await a.evaluate(() => { const p = window.vehicleViewer.getPaint(); return [p.body.color, p.lower?.color]; }), ['#0c0d0f', '#9b0a14']);
    assert.deepEqual(a.consoleProblems, []);
    await a.close();
    const b = await env.open({ paint: 'paint-glacier-white', paint2: '1d4f7a:metallic' });
    assert.deepEqual(await b.evaluate(() => { const p = window.vehicleViewer.getPaint(); return [p.body.color, p.lower?.color, p.lower?.finish]; }), ['#eef0ef', '#1d4f7a', 'metallic']);
    await b.close();
    const c = await env.open({ capture: '1', view: 'front-3q', paint: TWO_TONE });
    assert.equal(await c.evaluate(() => window.vehicleViewer.getPaint().lower?.color), '#9b0a14');
    await c.evaluate(() => window.__capture({ view: 'left', paint2: 'none' }));
    assert.equal(await c.evaluate(() => window.vehicleViewer.getPaint().lower), null);
    await c.evaluate(() => window.__capture({ view: 'left', paint: 'paint-candy-red', paint2: 'paint-pearl-white' }));
    assert.deepEqual(await c.evaluate(() => { const p = window.vehicleViewer.getPaint(); return [p.body.color, p.lower?.color, p.lower?.finish]; }), ['#9b0a14', '#f2efe8', 'pearlescent']);
    await c.evaluate(() => window.__capture({ view: 'left', paint: 'metallic' }));
    assert.equal(await c.evaluate(() => window.vehicleViewer.getPaint().body.finish), 'metallic', 'finish ids still parse as finishes');
    assert.deepEqual(c.consoleProblems, []);
    await c.close();
  });

  test('UI: lower-body tab with "Same as body", two-tone group', async () => {
    await page.evaluate(() => window.__c.reset());
    assert.equal(await page.locator('.swatch-two-tone').count(), 2);
    assert.match(await page.getAttribute(`.swatch-two-tone[data-preset="${TWO_TONE}"]`, 'title'), /Midnight Black over Candy Red \(Midnight Black \(gloss\) over Candy Red \(candy\)\)/);
    await page.click(`.swatch-two-tone[data-preset="${TWO_TONE}"]`);
    assert.equal(await page.evaluate(() => window.vehicleViewer.getPaint().lower?.color), '#9b0a14');
    await page.click('.seg-btn[data-zone="lower"]');
    assert.equal(await page.isVisible('[data-paint-clear]'), true);
    assert.equal(await page.getAttribute('[data-paint-clear]', 'aria-pressed'), 'false');
    assert.ok(await page.locator('.chip[data-finish="candy"]').evaluate((b) => b.classList.contains('active')));
    await page.click('.chip[data-finish="matte"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getPaint().lower.finish), 'matte');
    await page.click('[data-paint-clear]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getPaint().lower), null);
    assert.equal(await page.getAttribute('[data-paint-clear]', 'aria-pressed'), 'true');
    await page.click('.seg-btn[data-zone="body"]');
    assert.equal(await page.isVisible('[data-paint-clear]'), false);
  });
});

describe('tools/render.mjs', () => {
  test('renders a two-tone preset with --paint2, --lights on (grille glow) and --glow; rejects unknown presets', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { render } = await import('../tools/render.mjs');
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-render-'));
    try {
      const r = await render({ id: 'test-vehicle', registry: '/tests/fixtures/registry.json', views: ['front'], paint: TWO_TONE, paint2: '1d4f7a:metallic', lights: 'on', glow: true, size: '320x200', out });
      assert.equal(r.length, 1);
      const png = fs.readFileSync(r[0].file);
      assert.ok(png.length > 1000 && png.subarray(1, 4).toString() === 'PNG');
      await assert.rejects(render({ id: 'test-vehicle', registry: '/tests/fixtures/registry.json', views: ['front'], paint: 'no-such-preset', size: '160x100', out }), /unknown preset "no-such-preset"/);
    } finally { fs.rmSync(out, { recursive: true, force: true }); }
  });
});

test('zero console errors or warnings on the main page', () => {
  assert.deepEqual(page.consoleProblems, []);
});
