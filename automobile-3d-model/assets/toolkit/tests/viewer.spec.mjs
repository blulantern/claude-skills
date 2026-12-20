// Viewer API tests (node:test + Playwright). Run with `npm test`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setup, throwsIn } from './helpers.mjs';

let env, page;

// Page-side helpers injected once per page.
const HELPERS = () => {
  window.__t = {
    meshes: () => { const out = []; window.vehicleViewer.scene.traverse((o) => { if (o.isMesh && o.userData.partId) out.push(o); }); return out; },
    meshesOf: (pid) => window.__t.meshes().filter((m) => m.userData.partId === pid),
    matByName: (name) => window.__t.meshes().map((m) => m.material).filter((m) => m.name === name),
    node: (name) => window.vehicleViewer.scene.getObjectByName(name),
    snap: (m) => ({ name: m.name, color: m.color.getHexString(), roughness: m.roughness, metalness: m.metalness, clearcoat: m.clearcoat, transmission: m.transmission, opacity: m.opacity }),
  };
};

before(async () => {
  env = await setup();
  page = await env.open();
  await page.evaluate(HELPERS);
});
after(async () => { await env?.close(); });

describe('loading', () => {
  test('window.vehicleViewer exists and the fixture model is indexed', async () => {
    const info = await page.evaluate(() => {
      const i = window.vehicleViewer.getModelInfo();
      return { id: i.id, parts: i.parts.length, asm: i.assemblies.map((a) => a.id), closures: i.closures.map((c) => c.id), zones: i.paintZones, finishes: i.finishes.map((f) => f.id), presets: i.presets.length };
    });
    assert.equal(info.id, 'test-vehicle');
    assert.equal(info.parts, 82);
    assert.deepEqual(info.asm, ['frame', 'body_in_white', 'interior', 'closures', 'exterior_body', 'exterior_trim', 'glass_and_lighting', 'wheels_tires']);
    assert.deepEqual(info.closures.sort(), ['door-front-left', 'door-front-right', 'hood', 'tailgate', 'tonneau-cover']);
    assert.deepEqual(info.zones, ['body', 'accent', 'caliper', 'lower']);
    assert.deepEqual(info.finishes, ['matte', 'satin', 'gloss', 'metallic', 'pearlescent', 'candy', 'iridescent']);
    assert.ok(info.presets >= 12);
  });

  test('paint materials are consolidated: one shared instance per slot', async () => {
    const r = await page.evaluate(() => {
      const t = window.__t;
      const uniq = (name) => new Set(t.matByName(name).map((m) => m.uuid)).size;
      const paintable = t.meshes().filter((m) => m.userData.paintZone === 'body');
      return { body: uniq('PAINT_BODY'), accent: uniq('PAINT_ACCENT'), caliper: uniq('PAINT_CALIPER'), bodyMeshes: paintable.length,
        allShared: paintable.every((m) => m.material === paintable[0].material), type: paintable[0].material.type };
    });
    assert.equal(r.body, 1); assert.equal(r.accent, 1); assert.equal(r.caliper, 1);
    assert.ok(r.bodyMeshes >= 6); assert.ok(r.allShared);
    assert.equal(r.type, 'MeshPhysicalMaterial');
  });

  test('car faces +Z (front bumper has the largest world Z)', async () => {
    const z = await page.evaluate(() => {
      const THREE_Box = window.vehicleViewer.model.bounds.constructor;
      const f = new THREE_Box().setFromObject(window.__t.node('bumper-front'));
      const r = new THREE_Box().setFromObject(window.__t.node('bumper-rear'));
      return { f: f.max.z, r: r.max.z };
    });
    assert.ok(z.f > z.r + 4, JSON.stringify(z));
  });

  test('loadModel validates ids and emits loaded', async () => {
    assert.match(await throwsIn(page, (v) => v.loadModel('Bad Id!')), /invalid model id/);
    assert.match(await throwsIn(page, (v) => v.loadModel('no-such-model')), /Unknown model "no-such-model"/);
    const loaded = await page.evaluate(async () => {
      let got = null;
      const off = window.vehicleViewer.on('loaded', (e) => { got = e; });
      await window.vehicleViewer.loadModel('test-vehicle');
      off();
      return got;
    });
    assert.equal(loaded.id, 'test-vehicle');
    assert.equal(loaded.parts, 82);
    const models = await page.evaluate(() => window.vehicleViewer.listModels());
    assert.equal(models[0].id, 'test-vehicle');
  });
});

describe('paint', () => {
  test('setPaint matte -> PAINT_BODY roughness >= 0.8 and clearcoat 0', async () => {
    const m = await page.evaluate(() => { window.vehicleViewer.setPaint({ finish: 'matte' }); return window.__t.snap(window.__t.matByName('PAINT_BODY')[0]); });
    assert.ok(m.roughness >= 0.8, `roughness ${m.roughness}`);
    assert.equal(m.clearcoat, 0);
  });

  test('every finish is applied with its distinguishing parameters', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, out = {};
      for (const finish of ['matte', 'satin', 'gloss', 'metallic', 'pearlescent', 'candy', 'iridescent']) {
        v.setPaint({ color: '#9b0a14', finish });
        const m = window.__t.matByName('PAINT_BODY')[0];
        out[finish] = { roughness: m.roughness, metalness: m.metalness, clearcoat: m.clearcoat, sheen: m.sheen, iridescence: m.iridescence,
          flake: !!m.normalMap, flakeName: m.normalMap?.name, color: m.color.getHSL({}) };
      }
      return out;
    });
    assert.ok(r.gloss.clearcoat === 1 && r.gloss.roughness < 0.4 && !r.gloss.flake);
    assert.ok(r.satin.clearcoat > 0 && r.satin.clearcoat < 1);
    assert.ok(r.metallic.metalness >= 0.7 && r.metallic.flake && r.metallic.flakeName === 'procedural-flake');
    assert.ok(r.pearlescent.sheen > 0 && r.pearlescent.iridescence > 0 && r.pearlescent.flake);
    assert.ok(r.candy.flake && r.candy.metalness >= 0.8);
    assert.ok(r.candy.color.l < r.gloss.color.l && r.candy.color.s >= r.gloss.color.s, 'candy is darker and at least as saturated');
    assert.equal(r.iridescent.iridescence, 1);
    assert.ok(!r.matte.flake && r.matte.clearcoat === 0);
  });

  test('glass, trim and lamps are unaffected by paint', async () => {
    const [before, afterSnap] = await page.evaluate(() => {
      const ids = ['windshield', 'door-front-left-glass', 'bumper-front', 'light-bar-front', 'seat-front-left'];
      const snap = () => ids.map((id) => window.__t.snap(window.__t.meshesOf(id)[0].material));
      const b = snap();
      window.vehicleViewer.setPaint({ color: '#00ff00', finish: 'iridescent' });
      window.vehicleViewer.setPaint({ zone: 'accent', color: '#ff00ff', finish: 'metallic' });
      return [b, snap()];
    });
    assert.deepEqual(afterSnap, before);
    assert.equal(before[0].name, 'mat-glass-windshield');
    assert.ok(before[0].transmission > 0.5);
  });

  test('accent and caliper zones are independent of body', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer;
      v.setPaint({ color: '#112233', finish: 'gloss' });
      v.setPaint({ zone: 'accent', color: '#ffffff', finish: 'satin' });
      v.setPaint({ zone: 'caliper', color: '#ff0000', finish: 'gloss' });
      const t = window.__t;
      return { body: t.matByName('PAINT_BODY')[0].color.getHexString(), accent: t.matByName('PAINT_ACCENT')[0].color.getHexString(),
        caliper: t.matByName('PAINT_CALIPER')[0].color.getHexString(), paint: v.getPaint() };
    });
    assert.notEqual(r.body, r.accent);
    assert.equal(r.paint.body.color, '#112233');
    assert.equal(r.paint.accent.color, '#ffffff');
    assert.equal(r.paint.accent.finish, 'satin');
    assert.equal(r.paint.caliper.color, '#ff0000');
    assert.equal(r.accent, 'ffffff');
    assert.ok('roughness' in r.paint.body.params);
  });

  test('presets, advanced params and paintChange event', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer; const events = [];
      const off = v.on('paintChange', (e) => events.push(e));
      v.setPaint({ preset: 'paint-candy-red' });
      v.setPaint({ params: { roughness: 0.6, clearcoat: 0.2 } });
      const m = window.__t.matByName('PAINT_BODY')[0];
      const tuned = { roughness: m.roughness, clearcoat: m.clearcoat };
      v.setPaint({ params: { roughness: null } });
      off();
      return { events, tuned, after: m.roughness, paint: v.getPaint().body };
    });
    assert.equal(r.events.length, 3);
    assert.equal(r.events[0].finish, 'candy');
    assert.equal(r.events[0].color, '#9b0a14');
    assert.deepEqual(r.tuned, { roughness: 0.6, clearcoat: 0.2 });
    assert.ok(Math.abs(r.after - 0.18) < 1e-6, 'null override restores the finish default');
    assert.deepEqual(r.paint.overrides, { clearcoat: 0.2 });
  });

  test('preset params tune the finish (valid keys in range only) and reset on the next preset', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, m = window.__t.matByName('PAINT_BODY')[0];
      v.setPaint({ preset: 'paint-fixture-frozen-tuned' });
      const tuned = { metalness: m.metalness, roughness: m.roughness, clearcoat: m.clearcoat, flake: !!m.normalMap, overrides: v.getPaint().body.overrides };
      v.setPaint({ preset: 'paint-candy-red' });
      return { tuned, after: v.getPaint().body.overrides, satinClearcoat: v.model.finishes.satin.clearcoat };
    });
    assert.ok(Math.abs(r.tuned.metalness - 0.45) < 1e-6 && Math.abs(r.tuned.roughness - 0.52) < 1e-6, JSON.stringify(r.tuned));
    assert.ok(Math.abs(r.tuned.clearcoat - r.satinClearcoat) < 1e-6, 'out-of-range clearcoat ignored: satin default kept');
    assert.equal(r.tuned.flake, true, 'flakeStrength from the preset turns on the flake normal map');
    assert.deepEqual(Object.keys(r.tuned.overrides).sort(), ['flakeStrength', 'metalness', 'roughness']);
    assert.deepEqual(r.after, {}, 'a preset without params clears the previous preset params');
  });

  test('setPaint rejects bad input', async () => {
    assert.match(await throwsIn(page, (v) => v.setPaint({ color: 'red' })), /Invalid colour/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ color: '#12' })), /Invalid colour/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ finish: 'glitter' })), /unknown finish "glitter"/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ zone: 'roof', color: '#fff' })), /unknown paint zone "roof"/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ preset: 'nope' })), /unknown preset/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ params: { roughness: 3 } })), /RangeError/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ params: { gloss: 1 } })), /unknown param/);
    assert.match(await throwsIn(page, (v) => v.setPaint({ colour: '#fff' })), /unknown option "colour"/);
    assert.match(await throwsIn(page, (v) => v.setPaint('red')), /expected an object/);
  });
});

describe('materials (legacy zones, no material_slots)', () => {
  let legacy;
  before(async () => { legacy = await env.open({ registry: '/tests/fixtures/registry-noslots.json' }); await legacy.evaluate(HELPERS); });
  after(async () => { assert.deepEqual(legacy.consoleProblems, []); await legacy.close(); });

  test("setMaterial('seats', ...) swaps every seat material and only seats", async () => {
    const r = await legacy.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      const dashBefore = t.meshesOf('dash')[0].material.name;
      const count = v.setMaterial('seats', 'mat-leather-sand');
      const seats = ['seat-front-left', 'seat-front-right', 'seat-rear-bench'].flatMap((id) => t.meshesOf(id).map((m) => m.material.name));
      const knit = v.setMaterial('seats', 'mat-fabric-knit');
      const knitNames = t.meshesOf('seat-front-left').map((m) => m.material.name);
      const info = v.getModelInfo().materialZones.seats;
      return { count, seats, knit, knitNames, dashBefore, dashAfter: t.meshesOf('dash')[0].material.name, current: info.current, options: info.options.map((o) => o.id) };
    });
    assert.equal(r.count, 6);
    assert.ok(r.seats.every((n) => n === 'mat-leather-sand'));
    assert.ok(r.knitNames.every((n) => n === 'mat-fabric-knit'));
    assert.equal(r.dashAfter, r.dashBefore);
    assert.equal(r.current, 'mat-fabric-knit');
    assert.deepEqual(r.options, ['mat-leather-black', 'mat-leather-sand', 'mat-fabric-knit']);
  });

  test('setMaterial on a part, null restores, trim zone works', async () => {
    const r = await legacy.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setMaterial('dash-trim', 'mat-trim-brushed-aluminum');
      const a = t.meshesOf('dash-trim')[0].material.name;
      v.setMaterial('dash-trim', null);
      const b = t.meshesOf('dash-trim')[0].material.name;
      v.setMaterial('interior_trim', 'mat-trim-anodized-dark');
      const c = t.meshesOf('dash-trim')[0].material.name;
      v.setMaterial('interior_trim', null); v.setMaterial('seats', null);
      return { a, b, c, seat: t.meshesOf('seat-front-left')[0].material.name };
    });
    assert.deepEqual(r, { a: 'mat-trim-brushed-aluminum', b: 'mat-wood-open-pore', c: 'mat-trim-anodized-dark', seat: 'mat-leather-black' });
    const info = await legacy.evaluate(() => ({ slots: window.vehicleViewer.getModelInfo().materialSlots, mats: window.vehicleViewer.getMaterials(), ui: !!document.querySelector('.set-card') }));
    assert.deepEqual(info.slots, []);
    assert.deepEqual(info.mats, { seats: null, interior_trim: null });
    assert.ok(info.ui, 'legacy Interior picker is shown without slots');
  });
});

describe('material slots (spec.options.material_slots)', () => {
  test('slots are indexed from original material ids, scoped by group', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer;
      const slots = Object.fromEntries(v.listMaterialSlots().map((s) => [s.id, { group: s.group, current: s.current, parts: s.parts.sort(), choices: s.choices.map((c) => c.id) }]));
      return { slots, mats: v.getMaterials(), zones: v.getModelInfo().materialZones };
    });
    assert.deepEqual(Object.keys(r.slots), ['seats', 'interior_wood', 'wheels', 'cladding']);
    assert.deepEqual(r.slots.cladding.parts, ['bumper-front', 'bumper-rear'], 'exterior group excludes the interior dash/steering wheel; exclude_parts drops the tonneau cover');
    assert.deepEqual(r.slots.seats.parts, ['seat-front-left', 'seat-front-right', 'seat-rear-bench']);
    assert.deepEqual(r.slots.interior_wood.parts, ['dash-trim']);
    assert.equal(r.slots.wheels.parts.length, 4);
    assert.deepEqual(r.slots.cladding.choices, ['mat-plastic-textured-black', 'mat-plastic-gloss-black', 'PAINT_ACCENT']);
    assert.deepEqual(r.mats, { seats: 'mat-leather-black', interior_wood: 'mat-wood-open-pore', wheels: 'mat-wheel-alloy', cladding: 'mat-plastic-textured-black' });
    assert.deepEqual(r.zones, {}, 'slots supersede the legacy zones');
  });

  test('a swap affects only owned meshes; null and default restore', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      const all = () => new Map(t.meshes().map((m) => [m.uuid, m.material.name]));
      const before = all();
      const n = v.setMaterial('wheels', 'mat-chrome');
      const after = all();
      const changed = t.meshes().filter((m) => before.get(m.uuid) !== after.get(m.uuid)).map((m) => m.userData.partId);
      v.setMaterial('wheels', null);
      const restoredNull = t.meshes().every((m) => all().get(m.uuid) === before.get(m.uuid));
      v.setMaterial('seats', 'mat-leather-ocean'); v.setMaterial('seats', 'mat-leather-black');
      const restoredDefault = t.meshes().every((m) => all().get(m.uuid) === before.get(m.uuid));
      return { n, changed: [...new Set(changed)].sort(), restoredNull, restoredDefault, mats: v.getMaterials() };
    });
    assert.equal(r.n, 4 * 7, 'per wheel: barrel, 5 spokes, hub');
    assert.deepEqual(r.changed, ['wheel-front-left', 'wheel-front-right', 'wheel-rear-left', 'wheel-rear-right']);
    assert.ok(r.restoredNull && r.restoredDefault);
    assert.equal(r.mats.wheels, 'mat-wheel-alloy');
  });

  test('PAINT_ACCENT choice uses the live accent paint and follows setPaint', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      const dash0 = t.meshesOf('dash')[0].material.name;
      v.setMaterial('cladding', 'PAINT_ACCENT');
      const bumper = t.meshesOf('bumper-front')[0].material;
      const accent = t.meshesOf('mirror-cap-left')[0].material;
      v.setPaint({ zone: 'accent', color: '#c0ffee', finish: 'metallic' });
      const res = { same: bumper === accent, name: bumper.name, color: bumper.color.getHexString(), flake: !!bumper.normalMap, uv1: !!t.meshesOf('bumper-front')[0].geometry.attributes.uv1,
        dash: t.meshesOf('dash')[0].material.name, dash0, swatch: v.listMaterialSlots().find((s) => s.id === 'cladding').choices[2] };
      v.setPaint({ zone: 'accent', color: '#1b1c1e', finish: 'satin' });
      v.setMaterial('cladding', null);
      res.back = t.meshesOf('bumper-front')[0].material.name;
      return res;
    });
    assert.ok(r.same, 'bumper shares the PAINT_ACCENT instance');
    assert.equal(r.name, 'PAINT_ACCENT');
    assert.ok(r.flake && r.uv1, 'metallic flake works on the swapped mesh');
    assert.equal(r.dash, r.dash0, 'interior dash untouched');
    assert.equal(r.swatch.paint, 'accent'); assert.equal(r.swatch.color, '#c0ffee');
    assert.equal(r.back, 'mat-plastic-textured-black');
  });

  test('structure view and lights still work after swaps', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setMaterial('wheels', 'mat-trim-anodized-dark'); v.setMaterial('cladding', 'mat-plastic-gloss-black');
      v.setStructureView(true);
      const ghost = t.meshesOf('bumper-front')[0].material.name;
      v.setStructureView(false);
      const back = t.meshesOf('bumper-front')[0].material.name;
      v.setLights(true);
      const lamp = t.meshesOf('headlamp-left')[0].material.emissiveIntensity;
      v.setLights(false);
      v.setMaterial('wheels', null); v.setMaterial('cladding', null);
      return { ghost, back, lamp };
    });
    assert.equal(r.ghost, '__ghost');
    assert.equal(r.back, 'mat-plastic-gloss-black');
    assert.ok(r.lamp > 0);
  });

  test('state round-trip and validation', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      v.setMaterial('seats', 'mat-fabric-knit'); v.setMaterial('cladding', 'PAINT_ACCENT');
      const s = v.exportState();
      v.setMaterial('seats', null); v.setMaterial('cladding', null); v.setMaterial('wheels', 'mat-chrome');
      const back = await v.importState(JSON.stringify(s));
      const mats = v.getMaterials();
      v.setMaterial('seats', null); v.setMaterial('cladding', null);
      return { s: s.materials, back: back.materials, mats };
    });
    assert.deepEqual(r.s, { seats: 'mat-fabric-knit', cladding: 'PAINT_ACCENT' });
    assert.deepEqual(r.back, r.s);
    assert.equal(r.mats.wheels, 'mat-wheel-alloy', 'slots absent from the state return to default');
    assert.match(await throwsIn(page, (v) => v.setMaterial('roof_rack', 'mat-chrome')), /unknown part or zone "roof_rack"/);
    assert.match(await throwsIn(page, (v) => v.setMaterial('wheels', 'mat-leather-sand')), /not a choice for slot "wheels"/);
    assert.match(await throwsIn(page, (v) => v.setMaterial('wheels', 'PAINT_BODY')), /not a choice/);
    assert.match(await throwsIn(page, (v) => v.setMaterial('wheels', 5)), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setMaterial('interior_trim', 'mat-wood-open-pore')), /unknown part or zone/);
  });

  test('setMaterial rejects unknown parts, materials and paint slots', async () => {
    assert.match(await throwsIn(page, (v) => v.setMaterial('no-such-part', 'mat-leather-black')), /unknown part or zone "no-such-part"/);
    assert.match(await throwsIn(page, (v) => v.setMaterial('dash', 'mat-unobtainium')), /Unknown material "mat-unobtainium"/);
    assert.match(await throwsIn(page, (v) => v.setMaterial('dash', 'PAINT_BODY')), /use setPaint/);
    assert.match(await throwsIn(page, (v) => v.setMaterial('dash', 42)), /TypeError/);
  });
});

describe('part variants (spec.options.part_variants)', () => {
  test('defaults at load: non-default choice parts hidden, default shown, bounds ignore hidden parts', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      const B = v.model.bounds.constructor;
      const guard = new B().setFromObject(t.node('front-skid-guard-offroad'));
      return { list: v.listVariants().map((x) => [x.id, x.default, x.current, x.choices.map((c) => c.id)]), cur: v.getVariants(),
        shown: ['running-board-left', 'running-board-right', 'front-skid-plate', 'front-skid-guard-offroad'].map((id) => v._isShown(t.node(id))),
        boundsFront: v.model.bounds.max.z, guardFront: guard.max.z, info: v.getModelInfo().variants.length };
    });
    assert.deepEqual(r.list, [['side_steps', 'none', 'none', ['none', 'boards']], ['front_protection', 'standard', 'standard', ['standard', 'offroad']]]);
    assert.deepEqual(r.cur, { side_steps: 'none', front_protection: 'standard' });
    assert.deepEqual(r.shown, [false, false, true, false]);
    assert.ok(r.guardFront > r.boundsFront + 0.05, `hidden off-road guard (${r.guardFront}) is outside the fitted bounds (${r.boundsFront})`);
    assert.equal(r.info, 2);
  });

  test('setVariant swaps parts, hidden parts are not drawn or pickable, emits variantChange; null restores', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      const events = [];
      const off = v.on('variantChange', (e) => events.push(e));
      v.setCamera('front', { animate: false, projection: 'orthographic' });
      v.scene.updateMatrixWorld(true);
      // aim at the skid plate's front face (both variants occupy this spot)
      const B = v.model.bounds.constructor, V = v.model.bounds.min.constructor;
      const plate = new B().setFromObject(t.node('front-skid-plate'));
      const ndc = plate.getCenter(new V()).project(v.camera);
      const pick0 = v.pickAt(ndc.x, ndc.y)?.id ?? null;
      const a = v.setVariant('front_protection', 'offroad');
      v.setVariant('side_steps', 'boards');
      const shown = ['running-board-left', 'front-skid-plate', 'front-skid-guard-offroad'].map((id) => v._isShown(t.node(id)));
      const pick1 = v.pickAt(ndc.x, ndc.y)?.id ?? null;
      const plateMeshVisible = t.meshesOf('front-skid-plate').some((mm) => v._isShown(mm));
      v.setVariant('front_protection', null); v.setVariant('side_steps', 'none');
      off(); v.select(null); v.setCamera('front-3q', { animate: false });
      return { a, shown, pick0, pick1, plateMeshVisible, events: events.map((e) => [e.slot, e.choice]), back: v.getVariants() };
    });
    assert.equal(r.a, 'offroad');
    assert.deepEqual(r.shown, [true, false, true]);
    assert.equal(r.pick0, 'front-skid-plate');
    assert.equal(r.pick1, 'front-skid-guard-offroad', 'the hidden plate is not pickable; the guard is');
    assert.equal(r.plateMeshVisible, false, 'hidden variant meshes are not drawn (so they cast/receive no light)');
    assert.deepEqual(r.events, [['front_protection', 'offroad'], ['side_steps', 'boards'], ['front_protection', 'standard'], ['side_steps', 'none']]);
    assert.deepEqual(r.back, { side_steps: 'none', front_protection: 'standard' });
  });

  test('validation, state round-trip and UI rows', async () => {
    assert.match(await throwsIn(page, (v) => v.setVariant('roof_rack', 'on')), /unknown variant slot "roof_rack"/);
    assert.match(await throwsIn(page, (v) => v.setVariant('side_steps', 'gold')), /"gold" is not a choice for "side_steps"/);
    assert.match(await throwsIn(page, (v) => v.setVariant('side_steps', 3)), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.importState({ variants: [] })), /variants must be an object/);
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      v.setVariant('side_steps', 'boards');
      const s = v.exportState();
      v.setVariant('side_steps', 'none'); v.setVariant('front_protection', 'offroad');
      const back = await v.importState(JSON.stringify(s));
      return { s: s.variants, back: back.variants, cur: v.getVariants() };
    });
    assert.deepEqual(r.s, { side_steps: 'boards' });
    assert.deepEqual(r.cur, { side_steps: 'boards', front_protection: 'standard' }, 'slots missing from the state return to default');
    await page.click('.section > summary:has-text("Trim & materials")');
    await page.click('.seg-btn[data-variant-slot="front_protection"][data-choice="offroad"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getVariants().front_protection), 'offroad');
    assert.equal(await page.getAttribute('.seg-btn[data-variant-slot="front_protection"][data-choice="offroad"]', 'aria-selected'), 'true');
    await page.evaluate(() => { window.vehicleViewer.setVariant('side_steps', null); window.vehicleViewer.setVariant('front_protection', null); });
    assert.equal(await page.getAttribute('.seg-btn[data-variant-slot="front_protection"][data-choice="standard"]', 'aria-selected'), 'true', 'API -> UI sync');
    // paint changes must not reset the variant buttons
    await page.evaluate(() => window.vehicleViewer.setPaint({ finish: 'satin' }));
    assert.equal(await page.getAttribute('.seg-btn[data-variant-slot="front_protection"][data-choice="standard"]', 'aria-selected'), 'true');
    await page.evaluate(() => window.vehicleViewer.setPaint({ preset: 'paint-solid-gloss-default' }));
    await page.click('.section > summary:has-text("Trim & materials")'); // close it again for the UI tests
  });

  test('capture param variants=slot:choice', async () => {
    const p = await env.open({ capture: '1', view: 'front-3q', variants: 'side_steps:boards,front_protection:offroad' });
    const r = await p.evaluate(() => window.vehicleViewer.getVariants());
    assert.deepEqual(r, { side_steps: 'boards', front_protection: 'offroad' });
    assert.deepEqual(p.consoleProblems, []);
    await p.close();
  });
});

describe('textured material swaps', () => {
  test('a library swap loads the baked texture set (sRGB base colour, linear normal/ORM, repeat, cached); paint stays untextured', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, t = window.__t;
      const def = v.model.matDefs.get('mat-wood-ash-light');
      if (!def.texture?.files) return { skipped: true };
      v.setMaterial('interior_wood', 'mat-wood-ash-light');
      const mats = [...new Set(v.model.slots.get('interior_wood').meshes.map((mm) => mm.material))];
      const m = mats[0];
      const wait = async (tex) => { for (let i = 0; i < 200 && !tex.image; i++) await new Promise((res) => setTimeout(res, 50)); return !!tex.image; };
      const loaded = await wait(m.map) && await wait(m.normalMap);
      const tex = (x) => ({ cs: x.colorSpace, wrap: x.wrapS === 1000 && x.wrapT === 1000, repeat: x.repeat.toArray(), channel: x.channel, img: x.image?.constructor?.name });
      const out = { name: m.name, mats: mats.length, loaded, map: tex(m.map), normal: tex(m.normalMap), orm: tex(m.roughnessMap), sameOrm: m.roughnessMap === m.metalnessMap && m.aoMap === m.roughnessMap,
        expectRepeat: def.texture.files.repeat.map((x) => x * 1000 / (def.texture.files.uv_unit_mm || 100)), factors: def.texture.files.gltf_factors, color: m.color.toArray(), roughness: m.roughness,
        uv1: v.model.slots.get('interior_wood').meshes.every((mm) => !!mm.geometry.attributes.uv1) };
      // second swap reuses the same images
      v.setMaterial('interior_wood', null);
      v.setMaterial('interior_wood', 'mat-wood-ash-light');
      out.cached = v.model.slots.get('interior_wood').meshes[0].material.map.source === m.map.source;
      v.setMaterial('interior_wood', null);
      out.restored = v.model.slots.get('interior_wood').meshes[0].material.name;
      // PAINT_* choices keep no textures; the body paint only ever carries the flake normal map
      v.setMaterial('cladding', 'PAINT_ACCENT');
      out.paintMap = !!v.model.slots.get('cladding').meshes[0].material.map;
      v.setMaterial('cladding', null);
      v.setPaint({ finish: 'metallic' });
      const body = t.matByName('PAINT_BODY')[0];
      out.bodyNormal = body.normalMap === body.userData.flake; out.bodyMap = !!body.map;
      v.setPaint({ preset: 'paint-solid-gloss-default' });
      return out;
    });
    if (r.skipped) return; // R1T textures not built: the fixture drops texture.files
    assert.equal(r.name, 'mat-wood-ash-light');
    assert.ok(r.loaded, 'images loaded');
    assert.equal(r.map.cs, 'srgb');
    assert.equal(r.normal.cs, ''); assert.equal(r.orm.cs, '');
    assert.ok(r.map.wrap && r.normal.wrap && r.orm.wrap, 'RepeatWrapping');
    assert.equal(r.map.channel, 1, 'fixture meshes have no pipeline UVs -> box-projected uv1 (metres)');
    assert.ok(r.uv1);
    for (const [i, x] of r.map.repeat.entries()) assert.ok(Math.abs(x - r.expectRepeat[i]) < 1e-9, `repeat ${r.map.repeat} vs ${r.expectRepeat}`);
    assert.ok(r.sameOrm, 'ORM drives ao/roughness/metalness');
    assert.ok(Math.abs(r.color[0] - r.factors.baseColor[0]) < 1e-6 && Math.abs(r.roughness - r.factors.roughness) < 1e-6, 'glTF factors used with the textures');
    assert.ok(r.cached, 'texture images cached per URL');
    assert.equal(r.restored, 'mat-wood-open-pore');
    assert.equal(r.paintMap, false);
    assert.ok(r.bodyNormal && !r.bodyMap, 'paint has only the flake normal map');
  });
});

describe('visibility, explode, closures', () => {
  test('setVisible on assemblies and parts; isolate', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setVisible('interior', false);
      const asmHidden = t.node('INTERIOR').visible;
      v.setVisible('interior', true);
      v.setVisible('hood', false);
      const hood = t.meshesOf('hood')[0].visible, hoodFlag = v.isVisible('hood');
      v.setVisible('hood', true);
      v.isolate('seat-front-left');
      const iso = { seat: t.node('seat-front-left').visible, dash: t.node('dash').visible, frame: t.node('FRAME').visible, interior: t.node('INTERIOR').visible };
      v.isolate('frame');
      const isoAsm = { frame: t.node('FRAME').visible, interior: t.node('INTERIOR').visible };
      v.isolate(null);
      return { asmHidden, hood, hoodFlag, iso, isoAsm, restored: t.node('dash').visible && t.node('INTERIOR').visible };
    });
    assert.equal(r.asmHidden, false);
    assert.equal(r.hood, false); assert.equal(r.hoodFlag, false);
    assert.deepEqual(r.iso, { seat: true, dash: false, frame: false, interior: true });
    assert.deepEqual(r.isoAsm, { frame: true, interior: false });
    assert.ok(r.restored);
    assert.match(await throwsIn(page, (v) => v.setVisible('spoiler', false)), /unknown part or assembly "spoiler"/);
    assert.match(await throwsIn(page, (v) => v.setVisible('hood', 'no')), /boolean/);
    assert.match(await throwsIn(page, (v) => v.isolate('nope')), /unknown part or assembly/);
  });

  test('setXray makes exterior body + closures translucent and restores', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setXray(true);
      const on = { cab: t.meshesOf('cab')[0].material.opacity, door: t.meshesOf('door-front-left')[0].material.opacity, seat: t.meshesOf('seat-front-left')[0].material.opacity };
      v.setXray(false);
      return { on, off: t.meshesOf('cab')[0].material.name };
    });
    assert.deepEqual(r.on, { cab: 0.15, door: 0.15, seat: 1 });
    assert.equal(r.off, 'PAINT_BODY');
  });

  test('setExplode moves assemblies along spec.explode vectors', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setExplode(0.5);
      const half = { frame: t.node('FRAME').position.y, interior: t.node('INTERIOR').position.y, value: v.getExplode() };
      v.setExplode(0);
      return { half, zero: t.node('FRAME').position.y };
    });
    assert.ok(Math.abs(r.half.frame - -0.35) < 1e-6);
    assert.ok(Math.abs(r.half.interior - 0.25) < 1e-6);
    assert.equal(r.half.value, 0.5);
    assert.equal(r.zero, 0);
    assert.match(await throwsIn(page, (v) => v.setExplode(1.5)), /RangeError/);
    assert.match(await throwsIn(page, (v) => v.setExplode('1')), /RangeError/);
  });

  test('setOpen rotates hinge pivots (animated) and translates slides', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, t = window.__t;
      const pv = t.node('door-front-left__pivot');
      const q0 = pv.quaternion.clone();
      const p = v.setOpen('door-front-left', 1);
      const mid = { angle: pv.quaternion.angleTo(q0), isPromise: p instanceof Promise };
      await p;
      const full = pv.quaternion.angleTo(q0) * 180 / Math.PI;
      const axisY = new pv.quaternion.constructor().multiplyQuaternions(q0.clone().invert(), pv.quaternion);
      const doorMeshZ = (() => { const b = new v.model.bounds.constructor().setFromObject(t.node('door-front-left')); return b; })();
      await v.setOpen('door-front-left', 0, { animate: false });
      const closed = pv.quaternion.angleTo(q0);
      const tp = t.node('tonneau-cover__pivot'); const x0 = tp.position.x;
      await v.setOpen('tonneau-cover', 1, { animate: false });
      const slid = tp.position.x - x0;
      await v.setOpen('hood', 0.5, { animate: false });
      const hood = v.getOpen('hood');
      const viaChild = await v.setOpen('door-front-left-glass', 0, { animate: false });
      await v.setOpen('tonneau-cover', 0, { animate: false }); await v.setOpen('hood', 0, { animate: false });
      return { mid, full, axisY: [axisY.x, axisY.y, axisY.z], closed, slid, hood, viaChild };
    });
    assert.deepEqual(r.mid, { angle: 0, isPromise: true }, 'animated: not applied synchronously');
    assert.ok(Math.abs(r.full - 68) < 0.01, `full ${r.full}`);
    assert.ok(Math.abs(r.axisY[0]) < 1e-6 && Math.abs(r.axisY[2]) < 1e-6 && r.axisY[1] > 0, 'rotation is about pivot +Y');
    assert.ok(r.closed < 1e-6);
    assert.ok(Math.abs(r.slid - 1.35) < 1e-6, `slide ${r.slid}`);
    assert.equal(r.hood, 0.5);
    assert.match(await throwsIn(page, (v) => v.setOpen('dash', 1)), /not a known closure/);
    assert.match(await throwsIn(page, (v) => v.setOpen('nope', 1)), /not a known closure/);
    assert.match(await throwsIn(page, (v) => v.setOpen('hood', 2)), /RangeError/);
  });

  test('left door sits at world +X (vehicle left) and opens outward', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, B = v.model.bounds.constructor, n = window.__t.node('door-front-left');
      const c = new B().setFromObject(n).max.x;
      await v.setOpen('door-front-left', 1, { animate: false });
      const o = new B().setFromObject(n).max.x;
      await v.setOpen('door-front-left', 0, { animate: false });
      return { c, o };
    });
    assert.ok(r.c > 0.9, `left door on +X: ${r.c}`);
    assert.ok(r.o > r.c + 0.5, JSON.stringify(r));
  });

  test('camera presets: left/front-3q on the vehicle left (+X), right/rear-3q on the right; interior-driver on the left seat', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, B = v.model.bounds.constructor;
      const at = (view, projection = 'perspective') => { v.setCamera(view, { animate: false, projection }); return v.camera.position.x - v.model.bounds.getCenter(new v.model.bounds.min.constructor()).x; };
      const seat = new B().setFromObject(window.__t.node('seat-front-left')).getCenter(new v.model.bounds.min.constructor());
      const out = { left: at('left', 'orthographic'), right: at('right', 'orthographic'), f3q: at('front-3q'), r3q: at('rear-3q') };
      v.setCamera('interior-driver', { animate: false });
      out.driver = [v.camera.position.x, seat.x];
      v.setCamera('interior-rear', { animate: false });
      out.rear = v.camera.position.x;
      v.setCamera('front-3q', { animate: false });
      return out;
    });
    assert.ok(r.left > 0 && r.f3q > 0, JSON.stringify(r));
    assert.ok(r.right < 0 && r.r3q < 0, JSON.stringify(r));
    assert.ok(Math.abs(r.driver[0] - r.driver[1]) < 0.05 && r.driver[0] > 0, `driver eye over the left seat: ${r.driver}`);
    assert.ok(r.rear < 0, `rear eye behind the front passenger (right): ${r.rear}`);
  });
});

describe('structure view', () => {
  test('swaps frame/BIW to overlay colours by material class, ghosts the rest, then restores', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      const orig = new Map(t.meshes().map((m) => [m.uuid, m.material]));
      let legendEvt = null;
      const off = v.on('structureViewChange', (e) => { legendEvt = e; });
      v.setStructureView(true);
      const rail = t.meshesOf('frame-rail-left')[0].material;
      const pillar = t.meshesOf('pillar-a-left')[0].material;
      const battery = t.meshesOf('battery-pack')[0].material;
      const cab = t.meshesOf('cab')[0].material;
      const res = {
        rail: '#' + rail.color.getHexString(), pillar: '#' + pillar.color.getHexString(), battery: '#' + battery.color.getHexString(),
        cabGhost: cab.transparent && cab.opacity < 0.2, legend: legendEvt.legend.map((l) => l.material_class).sort(),
      };
      v.setStructureView(false);
      off();
      res.restored = t.meshes().every((m) => m.material === orig.get(m.uuid));
      return res;
    });
    assert.equal(r.rail, '#4d0084');   // press_hardened_steel
    assert.equal(r.pillar, '#fe0002'); // uhss
    assert.equal(r.battery, '#ff8c1a');
    assert.ok(r.cabGhost);
    assert.ok(r.legend.includes('press_hardened_steel') && r.legend.includes('uhss') && r.legend.includes('aluminum_casting'));
    assert.ok(r.restored, 'all materials restored');
    assert.match(await throwsIn(page, (v) => v.setStructureView('yes')), /boolean/);
  });
});

describe('camera, environment, exposure', () => {
  test('setCamera accepts every preset and alias; orthographic option', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, out = {};
      for (const view of ['front', 'side', 'rear', 'top', 'three-quarter', 'interior', 'right', 'rear-3q', 'interior-rear']) {
        out[view] = v.setCamera(view, { animate: false });
      }
      v.setCamera('front', { projection: 'orthographic', animate: false });
      const ortho = v.getCamera();
      v.setCamera('front-3q', { animate: false });
      return { out, ortho, persp: v.getCamera() };
    });
    assert.equal(r.out.side, 'left');
    assert.equal(r.out['three-quarter'], 'front-3q');
    assert.equal(r.out.interior, 'interior-driver');
    assert.equal(r.ortho.projection, 'orthographic');
    assert.ok(r.ortho.position[2] > 5, 'front camera sits on +Z');
    assert.equal(r.persp.projection, 'perspective');
    assert.match(await throwsIn(page, (v) => v.setCamera('underneath')), /unknown view "underneath"/);
    assert.match(await throwsIn(page, (v) => v.setCamera('front', { projection: 'fisheye' })), /projection/);
  });

  test('setEnvironment: studio, outdoor, garage; rejects unknown', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, out = [];
      for (const e of ['outdoor', 'garage', 'studio']) { await v.setEnvironment(e); out.push([v.getEnvironment(), !!v.scene.environment]); }
      return out;
    });
    assert.deepEqual(r, [['outdoor', true], ['garage', true], ['studio', true]]);
    assert.match(await throwsIn(page, (v) => v.setEnvironment('moon')), /unknown environment "moon"/);
  });

  test('setExposure', async () => {
    const e = await page.evaluate(() => { const v = window.vehicleViewer; v.setExposure(1.3); const r = v.renderer.toneMappingExposure; v.setExposure(1); return r; });
    assert.equal(e, 1.3);
    assert.match(await throwsIn(page, (v) => v.setExposure(-1)), /RangeError/);
  });
});

describe('picking, screenshot, state, events', () => {
  test('clicking the car emits partClick and shows the info card', async () => {
    await page.evaluate(() => window.vehicleViewer.setCamera('left', { projection: 'orthographic', animate: false }));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const clicked = page.evaluate(() => new Promise((res) => { const off = window.vehicleViewer.on('partClick', (e) => { off(); res(e); }); }));
    const box = await page.locator('#stage canvas').boundingBox();
    // panel covers the left; aim at the rear body side
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.6);
    const e = await clicked;
    assert.ok(e.id, 'part id');
    for (const k of ['assembly', 'materialClass', 'provenance', 'confidence']) assert.ok(k in e, k);
    const card = await page.locator('#info').innerText();
    assert.match(card, new RegExp(e.id));
    assert.match(card, /Material class/);
    assert.match(card, /Provenance/);
    assert.match(card, /Confidence/);
    await page.evaluate(() => window.vehicleViewer.setCamera('front-3q', { animate: false }));
  });

  test('with the manager tools off the viewer hides source data (provenance, source, confidence)', async () => {
    const off = await setup({ managerTools: false });
    try {
      const pg = await off.open();
      await pg.evaluate(() => window.vehicleViewer.setCamera('left', { projection: 'orthographic', animate: false }));
      await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const clicked = pg.evaluate(() => new Promise((res) => { const un = window.vehicleViewer.on('partClick', (e) => { un(); res(e); }); }));
      const box = await pg.locator('#stage canvas').boundingBox();
      await pg.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.6);
      const e = await clicked;
      const card = await pg.locator('#info').innerText();
      assert.match(card, new RegExp(e.id), 'the info card still opens');
      assert.match(card, /Material class/);
      for (const k of [/Provenance/, /Source/, /Confidence/]) assert.doesNotMatch(card, k);
      assert.equal(await pg.locator('.tree .badge').count(), 0, 'no confidence badges in the Inspect tree');
      assert.equal(await pg.getByText('Only low-confidence (< 0.5)').count(), 0);
      await pg.locator('#parts-toggle').click();
      await pg.locator('.part-row').first().waitFor();
      assert.equal(await pg.locator('.part-row .badge').count(), 0, 'no confidence badges in the Parts drawer');
      assert.equal(await pg.getByText('Low confidence (< 0.5)').count(), 0);
      await pg.locator('.part-row').first().click();
      const detail = await pg.locator('.part-detail').innerText();
      for (const k of [/Provenance/, /Confidence/]) assert.doesNotMatch(detail, k);
    } finally { await off.close(); }
  });

  test('getPart / select validate ids', async () => {
    const p = await page.evaluate(() => window.vehicleViewer.getPart('frame-rail-left'));
    assert.equal(p.materialClass, 'press_hardened_steel');
    assert.equal(p.gauge, 2.5);
    assert.equal(p.provenance, 'estimated');
    assert.match(await throwsIn(page, (v) => v.getPart('nope')), /unknown part "nope"/);
  });

  test('screenshot returns a PNG of the requested size (opaque and transparent)', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      const b = await v.screenshot({ width: 320, height: 200 });
      const bm = await createImageBitmap(b);
      const bt = await v.screenshot({ width: 64, height: 64, transparent: true });
      const c = new OffscreenCanvas(64, 64).getContext('2d');
      c.drawImage(await createImageBitmap(bt), 0, 0);
      const corner = c.getImageData(0, 0, 1, 1).data[3];
      return { type: b.type, w: bm.width, h: bm.height, corner };
    });
    assert.deepEqual(r, { type: 'image/png', w: 320, h: 200, corner: 0 });
    assert.match(await throwsIn(page, (v) => v.screenshot({ width: 0, height: 10 })), /RangeError/);
  });

  test('exportState / importState round-trip', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      v.setPaint({ color: '#336699', finish: 'pearlescent', params: { roughness: 0.4 } });
      v.setMaterial('seats', 'mat-leather-sand');
      v.setVisible('wheels_tires', false);
      v.setExplode(0.25);
      await v.setOpen('tailgate', 1, { animate: false });
      v.setCamera('rear', { animate: false });
      const s = v.exportState();
      // scramble, then restore from JSON
      v.setPaint({ color: '#000000', finish: 'matte' }); v.setMaterial('seats', null); v.setVisible('wheels_tires', true);
      v.setExplode(0); await v.setOpen('tailgate', 0, { animate: false });
      const back = await v.importState(JSON.stringify(s));
      return { s, back };
    });
    assert.equal(r.s.paint.body.color, '#336699');
    assert.deepEqual(r.s.paint.body.params, { roughness: 0.4 });
    assert.deepEqual(r.back.paint, r.s.paint);
    assert.deepEqual(r.back.materials, { seats: 'mat-leather-sand' });
    assert.deepEqual(r.back.hidden, ['asm:wheels_tires']);
    assert.equal(r.back.explode, 0.25);
    assert.deepEqual(r.back.open, { tailgate: 1 });
    assert.deepEqual(r.back.camera.position, r.s.camera.position);
    assert.match(await throwsIn(page, (v) => v.importState({ bogus: 1 })), /unknown key "bogus"/);
    assert.match(await throwsIn(page, (v) => v.importState('{not json')), /invalid JSON/);
    await page.evaluate(async () => {
      const v = window.vehicleViewer;
      v.setVisible('wheels_tires', true); v.setExplode(0); await v.setOpen('tailgate', 0, { animate: false });
      v.setMaterial('seats', null); v.setPaint({ preset: 'paint-solid-gloss-default' }); v.setCamera('front-3q', { animate: false });
    });
  });

  test('URL hash carries shareable state', async () => {
    await page.evaluate(() => window.vehicleViewer.setPaint({ color: '#aa5500', finish: 'satin' }));
    await page.waitForFunction(() => {
      const m = location.hash.match(/^#s=([\w-]+)/);
      return m && atob(m[1].replace(/-/g, '+').replace(/_/g, '/')).includes('#aa5500');
    });
    const url = page.url();
    const p2 = await env.browser.newPage({ viewport: { width: 1280, height: 720 } });
    p2.consoleProblems = [];
    p2.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') p2.consoleProblems.push(m.text()); });
    await p2.goto(url);
    await p2.waitForFunction(() => window.__ready === true && window.vehicleViewer?.model);
    await p2.waitForFunction(() => window.vehicleViewer.getPaint().body.color === '#aa5500', null, { timeout: 20000 });
    const fin = await p2.evaluate(() => window.vehicleViewer.getPaint().body.finish);
    assert.equal(fin, 'satin');
    assert.deepEqual(p2.consoleProblems, []);
    await p2.close();
  });

  test('on() validates event names and returns an unsubscribe function', async () => {
    assert.match(await throwsIn(page, (v) => v.on('explode!', () => {})), /Unknown event/);
    assert.match(await throwsIn(page, (v) => v.on('loaded', 'nope')), /TypeError/);
    const n = await page.evaluate(() => {
      const v = window.vehicleViewer; let n = 0;
      const off = v.on('explodeChange', () => n++);
      v.setExplode(0.1); off(); v.setExplode(0);
      return n;
    });
    assert.equal(n, 1);
  });
});

describe('lights', () => {
  // emissive state of the first mesh of a part
  const lampState = () => {
    window.__t.lamp = (pid) => {
      const m = window.__t.meshesOf(pid)[0].material;
      return { name: m.name, intensity: m.emissiveIntensity, color: '#' + m.color.getHexString(), emissive: '#' + m.emissive.getHexString(), full: m.userData.lamp?.full };
    };
    window.__t.def = (id) => window.vehicleViewer.model.matDefs.get(id);
    window.__t.sources = () => window.vehicleViewer.getLampSources();
    window.__t.activeSources = () => window.__t.sources().filter((s) => s.active);
    // distance (m) from a point to an axis-aligned box
    window.__t.boxDist = (p, b) => Math.hypot(...[0, 1, 2].map((i) => Math.max(b.min[i] - p[i], 0, p[i] - b.max[i])));
  };

  test('emitters are indexed by function and side; lights start off', async () => {
    await page.evaluate(lampState);
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer;
      const fns = v.listLampFunctions();
      return { fns: fns.map((f) => [f.id, f.count]), sources: fns.map((f) => f.sources), labels: fns.map((f) => f.label), lights: v.getLights(),
        sides: ['turn-front-left', 'turn-front-right', 'light-bar-rear'].map((id) => window.__t.meshesOf(id)[0].userData.lampSide),
        turnSplit: window.__t.meshesOf('turn-front-left')[0].material !== window.__t.meshesOf('turn-front-right')[0].material,
        turnShared: window.__t.meshesOf('turn-front-left')[0].material === window.__t.meshesOf('turn-rear-left')[0].material,
        active: window.__t.activeSources().length };
    });
    assert.deepEqual(r.fns, [['drl', 3], ['grille_glow', 2], ['low_beam', 2], ['turn', 4], ['fog', 2], ['tail', 1], ['brake', 2], ['reverse', 2]]);
    assert.ok(r.sources.every((n) => n > 0), `every function has light sources: ${r.sources}`);
    assert.equal(r.labels[0], 'Daytime running lights');
    assert.equal(r.lights.master, false);
    assert.ok(Object.values(r.lights.functions).every((x) => x === false));
    assert.equal(r.lights.turnSignal, 'off');
    assert.equal(r.lights.sequence, null);
    assert.deepEqual(r.sides, ['left', 'right', 'center']);
    assert.ok(r.turnSplit, 'left and right turn emitters have independent materials');
    assert.ok(r.turnShared, 'same side + same material stays shared');
    assert.equal(r.active, 0, 'no light source in the scene while every lamp is off');
  });

  test('off = off_base_color and no emission; on = on_emissive at min(on_intensity, cap); master on puts the DRL at position level', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      const ids = ['headlamp-left', 'low-beam-right', 'light-bar-rear', 'brake-lamp-center', 'reverse-lamp-left', 'fog-lamp-left'];
      const off0 = ids.map(t.lamp);
      const events = [];
      const unsub = v.on('lightsChange', (e) => events.push(e));
      const st = v.setLights(true);
      const masterOn = ids.map(t.lamp);
      v.setLight('low_beam', false); v.setLight('brake', true); v.setLight('reverse', true); v.setLight('fog', true);
      const noLow = ids.map(t.lamp);
      v.setLights(false);
      const off1 = ids.map(t.lamp);
      unsub();
      const defs = Object.fromEntries(off0.map((x) => [x.name, t.def(x.name)]));
      return { off0, masterOn, noLow, off1, defs, st, events: events.length };
    });
    for (const [i, s] of r.off0.entries()) {
      const d = r.defs[s.name];
      assert.equal(s.intensity, 0, `${s.name} off`);
      assert.equal(s.color, d.lamp.off_base_color.toLowerCase(), `${s.name} off colour`);
      assert.deepEqual(r.off1[i], s, 'switching off again returns to the same off state');
      assert.ok(s.full > 0 && s.full <= d.lamp.on_intensity && s.full <= 4, `${s.name} full ${s.full} capped`);
      if (i === 1) continue; // low beam is off in the noLow snapshot
      const on = r.noLow[i];
      assert.equal(on.intensity, s.full, `${s.name} on intensity`);
      assert.equal(on.emissive, d.lamp.on_emissive.toLowerCase(), `${s.name} on emissive`);
      assert.equal(on.color, d.pbr.baseColor.toLowerCase(), `${s.name} on base colour`);
    }
    // hue: red/amber stay at or below 2.4 under ACES
    assert.ok(r.noLow[2].intensity <= 2 && r.noLow[3].intensity <= 2.4);
    // master on = drl (position level) + grille glow + tail + low beam, not brake/reverse/fog
    const [hl, low, tail, brake, rev, fog] = r.masterOn;
    assert.ok(Math.abs(hl.intensity - 0.35 * hl.full) < 1e-9, `DRL at position level: ${hl.intensity}`);
    assert.ok(low.intensity > 0 && tail.intensity > 0);
    assert.equal(brake.intensity, 0); assert.equal(rev.intensity, 0); assert.equal(fog.intensity, 0);
    assert.deepEqual(r.st.functions, { drl: true, grille_glow: true, low_beam: true, turn: false, fog: false, tail: true, brake: false, reverse: false });
    assert.equal(r.events, 6);
    const noHead = await page.evaluate(() => { const s = window.vehicleViewer.setLights(true, { headlights: false }); window.vehicleViewer.setLights(false); return s.functions; });
    assert.equal(noHead.low_beam, false); assert.equal(noHead.drl, true);
  });

  test('lenses over lit emitters glow faintly in the emitter colour and restore exactly; reflectors and non-lamp materials untouched', async () => {
    const r = await page.evaluate(() => {
      const t = window.__t, v = window.vehicleViewer;
      const lens = () => { const m = t.meshesOf('taillamp-lens')[0].material; return { e: '#' + m.emissive.getHexString(), i: m.emissiveIntensity, rgb: m.emissive.toArray() }; };
      const ids = ['headlamp-reflector-right', 'windshield', 'cab'];
      const snap = () => ids.map((id) => { const m = t.meshesOf(id)[0].material; return { ...t.snap(m), e: m.emissiveIntensity, uuid: m.uuid }; });
      const before = snap(), lens0 = lens();
      v.setLights(true); v.setLight('fog', true); v.setBrake(true); v.setReverse(true); v.setTurnSignal('hazard');
      const during = snap(), lens1 = lens();
      v.setTurnSignal('off'); v.setLights(false);
      return { before, during, lens0, lens1, lens2: lens(), lensName: t.meshesOf('taillamp-lens')[0].material.name, refl: t.meshesOf('headlamp-reflector-right')[0].material.name };
    });
    assert.deepEqual(r.during, r.before);
    assert.equal(r.lensName, 'mat-lamp-lens-red');
    assert.equal(r.refl, 'mat-lamp-reflector');
    assert.equal(r.lens0.i * Math.max(...r.lens0.rgb), 0, 'lens dark while the lamps are off');
    assert.ok(r.lens1.i > 0 && r.lens1.rgb[0] > 0.02 && r.lens1.rgb[0] > 4 * r.lens1.rgb[1], `red lens glows red: ${JSON.stringify(r.lens1)}`);
    assert.deepEqual(r.lens2, r.lens0, 'lens restored exactly');
  });

  test('turn signal blinks the chosen side at 1.5 Hz (fast on, slow off), hazard in phase, idle when off', async (t) => {
    t.after(() => page.evaluate(() => window.vehicleViewer.setTurnSignal('off'))); // never leak a running signal into later tests
    // The wave is a function of time; sample it over two periods (frame-rate independent: SwiftShader frames are slow).
    const wave = (mode) => page.evaluate((m) => {
      const v = window.vehicleViewer;
      v.setTurnSignal(m);
      const t0 = v._blink.start, period = 1000 / 1.5, out = [];
      for (let i = 0; i < 80; i++) {
        const now = t0 + (i * 2 * period) / 80;
        out.push({ L: v._lampLevel('turn', 'left', now), R: v._lampLevel('turn', 'right', now) });
      }
      return { out };
    }, mode);
    const left = await wave('left');
    const L = left.out.map((x) => x.L);
    assert.ok(L.some((x) => x === 1) && L.some((x) => x === 0), 'left blinks fully on and off');
    const lit = L.filter((x) => x > 0.5).length / L.length;
    assert.ok(lit > 0.5 && lit < 0.7, `duty ~60/40 (lit fraction ${lit.toFixed(2)})`);
    // fast on, slow off: count intermediate samples on rising vs falling edges
    let rising = 0, falling = 0;
    for (let i = 1; i < L.length; i++) if (L[i] > 0 && L[i] < 1) (L[i] > L[i - 1] ? rising++ : falling++);
    assert.ok(falling > rising, `slower fall than rise (rise ${rising}, fall ${falling})`);
    assert.ok(left.out.every((x) => x.R === 0), 'right stays off');
    // the real emitters follow (lit right after the call: the wave starts on)
    const live = await page.evaluate(() => ({ L: window.__t.lamp('turn-front-left').intensity, LR: window.__t.lamp('turn-rear-left').intensity, R: window.__t.lamp('turn-front-right').intensity }));
    assert.ok(live.L > 0 && live.L === live.LR && live.R === 0, `front and rear left lit in phase: ${JSON.stringify(live)}`);
    const right = await wave('right');
    assert.ok(right.out.some((x) => x.R === 1) && right.out.every((x) => x.L === 0), 'right blinks, left off');
    const hazard = await wave('hazard');
    assert.ok(hazard.out.every((x) => x.L === x.R) && hazard.out.some((x) => x.L === 0) && hazard.out.some((x) => x.L === 1), 'hazard: both sides in phase');
    // frames keep coming while it blinks (edges), and stop when off. Waits are condition-based, not fixed sleeps: a
    // SwiftShader frame can take longer than a blink edge on a loaded machine.
    const f0 = await page.evaluate(() => window.vehicleViewer._frames);
    await page.waitForFunction((f) => window.vehicleViewer._frames >= f + 2, f0, { timeout: 15000 }).catch(() => {});
    const f1 = await page.evaluate(() => window.vehicleViewer._frames);
    assert.ok(f1 >= f0 + 2, `blinking draws frames (${f1 - f0})`);
    await page.evaluate(() => window.vehicleViewer.setTurnSignal('off'));
    // let the frame that applies "off" land (no frame queued, no blink timer pending), then count frames while idle
    await page.waitForFunction(() => !window.vehicleViewer._frameScheduled && !window.vehicleViewer._lampTimer, null, { timeout: 15000 });
    await page.waitForTimeout(100);
    const f2 = await page.evaluate(() => window.vehicleViewer._frames);
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => ({ f: window.vehicleViewer._frames, L: window.__t.lamp('turn-front-left').intensity, R: window.__t.lamp('turn-front-right').intensity, mode: window.vehicleViewer.getLights().turnSignal }));
    assert.equal(r.L + r.R, 0, 'all turn emitters off');
    assert.ok(r.f - f2 <= 1, `render-on-demand: no frames while idle (${r.f - f2})`);
    assert.equal(r.mode, 'off');
  });

  test('the DRL on the signalling side dims to 20% (both sides for hazard) and recovers', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setLights(false); // known baseline: no signal, no low beam
      v.setLight('drl', true);
      const lv = () => ({ L: t.lamp('headlamp-left').intensity, R: t.lamp('headlamp-right').intensity, C: t.lamp('light-bar-front').intensity });
      const base = lv();
      v.setTurnSignal('left', { steady: true });
      const left = lv();
      const turnSteady = t.lamp('turn-front-left').intensity;
      v.setTurnSignal('hazard', { steady: true });
      const hazard = lv();
      v.setTurnSignal('off');
      const after = lv();
      v.setLights(false);
      return { base, left, hazard, after, turnSteady, full: t.lamp('turn-front-left').full };
    });
    assert.ok(r.base.L > 0 && r.base.L === r.base.R);
    assert.ok(Math.abs(r.left.L - 0.2 * r.base.L) < 1e-9, `left DRL dimmed: ${r.left.L} vs ${r.base.L}`);
    assert.equal(r.left.R, r.base.R, 'right DRL unchanged');
    assert.equal(r.left.C, r.base.C, 'centre light bar unchanged');
    assert.equal(r.turnSteady, r.full, 'steady signal is fully lit');
    assert.ok(Math.abs(r.hazard.L - 0.2 * r.base.L) < 1e-9 && Math.abs(r.hazard.R - 0.2 * r.base.R) < 1e-9, 'hazard dims both');
    assert.deepEqual(r.after, r.base);
  });

  test('light sources are derived from the emitter geometry: at the lamp, facing outward, parented to the lamp, budgeted', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setLights(true); v.setLight('fog', true); v.setReverse(true); v.setBrake(true); v.setLight('turn', true);
      const c = v.model.bounds.getCenter(new v.model.bounds.min.constructor());
      const src = t.sources().map((s) => {
        const light = v.model.lampSources.find((x) => x.light.name === s.id).light;
        const out = [s.position[0] - c.x, 0, s.position[2] - c.z];
        const n = Math.hypot(...out);
        return { ...s, dist: t.boxDist(s.position, s.emitterBox), outward: (s.direction[0] * out[0] + s.direction[2] * out[2]) / n,
          parentPart: light.parent?.userData?.partId ?? null, shadow: light.castShadow, type: light.type };
      });
      const all = src.length;
      v.setLights(false); v.setLight('fog', false); v.setReverse(false); v.setBrake(false); v.setLight('turn', false);
      return { src, all, end: t.activeSources().length };
    });
    assert.ok(r.all > 0 && r.all <= 24, `budget: ${r.all} sources`);
    for (const s of r.src) {
      assert.ok(s.dist <= 0.06, `${s.id} within 60 mm of its emitter bbox (${(s.dist * 1000).toFixed(1)} mm)`);
      assert.ok(s.outward > 0.3, `${s.id} faces outward (${s.outward.toFixed(2)})`);
      assert.ok(s.active, `${s.id} in the scene while its function is on`);
      assert.equal(s.parentPart, s.part, `${s.id} parented to its lamp part`);
      assert.equal(s.shadow, false);
      assert.equal(s.type, 'SpotLight');
    }
    const by = (fn) => r.src.filter((s) => s.role === 'beam' && s.functions.includes(fn));
    assert.equal(by('low_beam').length, 2);
    for (const s of by('low_beam')) {
      assert.ok(s.direction[2] > 0.95 && s.direction[1] < -0.05, `low beam forward and ~7 deg down: ${s.direction}`);
      assert.ok(Math.abs(s.angle - 24) < 1e-6, 'spec.lamp_sources overrides the beam angle');
    }
    for (const s of by('reverse')) assert.ok(s.direction[2] < -0.9 && s.direction[1] < 0, `reverse aims back and down: ${s.direction}`);
    for (const s of by('fog')) assert.ok(s.direction[2] > 0.9 && s.direction[1] < 0, 'fog aims forward and down');
    const strip = r.src.filter((s) => s.part === 'light-bar-rear');
    assert.ok(strip.length >= 3, `several glow sources along the rear strip (${strip.length})`);
    const xs = strip.map((s) => s.position[0]).sort((a, b) => a - b);
    assert.ok(xs[xs.length - 1] - xs[0] > 1.0, 'spread along the strip width');
    assert.equal(r.end, 0, 'all sources removed when everything is off');
  });

  test('tailgate-mounted sources follow the tailgate when it opens', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, t = window.__t;
      v.setLight('tail', true);
      const pick = () => t.sources().filter((s) => s.part === 'light-bar-rear');
      const closed = pick();
      await v.setOpen('tailgate', 1, { animate: false });
      const open = pick();
      await v.setOpen('tailgate', 0, { animate: false });
      v.setLight('tail', false);
      return { closed, open, dOpen: open.map((s) => t.boxDist(s.position, s.emitterBox)) };
    });
    assert.ok(r.closed.length > 0 && r.closed.length === r.open.length);
    for (const [i, s] of r.open.entries()) {
      const moved = Math.hypot(...s.position.map((x, k) => x - r.closed[i].position[k]));
      assert.ok(moved > 0.2, `${s.id} moved with the tailgate (${moved.toFixed(3)} m)`);
      assert.ok(r.dOpen[i] <= 0.06, `${s.id} still at its emitter (${(r.dOpen[i] * 1000).toFixed(1)} mm)`);
      assert.ok(s.direction[1] < -0.8, `${s.id} now faces down with the open tailgate: ${s.direction.map((x) => x.toFixed(2))}`);
    }
  });

  test('brake: strip and CHMSL go 2.5-3x brighter than tail, sources scale up', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer, t = window.__t;
      v.setLights(true);
      const tailE = t.lamp('light-bar-rear').intensity;
      // the fixture's tail and brake strips are separate parts on the tailgate (the R1T has them in one unit)
      const stripI = () => t.sources().filter((s) => s.part.startsWith('light-bar-rear')).reduce((k, s) => k + s.intensity, 0);
      const i0 = stripI();
      const chmsl0 = t.lamp('brake-lamp-center').intensity;
      v.setBrake(true);
      const brakeE = t.lamp('light-bar-rear-brake').intensity, chmsl1 = t.lamp('brake-lamp-center').intensity, i1 = stripI();
      const chmslSrc = t.sources().filter((s) => s.part === 'brake-lamp-center').map((s) => s.active);
      v.setBrake(false);
      const i2 = stripI();
      v.setLights(false);
      return { tailE, brakeE, chmsl0, chmsl1, i0, i1, i2, chmslSrc };
    });
    assert.ok(r.tailE > 0 && r.brakeE / r.tailE >= 2.5 && r.brakeE / r.tailE <= 3.1, `brake/tail emissive ${r.brakeE}/${r.tailE}`);
    assert.equal(r.chmsl0, 0); assert.ok(r.chmsl1 > 0);
    assert.ok(r.i1 >= 2.5 * r.i0, `rear strip sources ${r.i0} -> ${r.i1}`);
    assert.ok(Math.abs(r.i2 - r.i0) < 1e-9, 'back to tail level');
    assert.ok(r.chmslSrc.length > 0 && r.chmslSrc.every(Boolean));
  });

  test('welcome sequence sweeps the bars from the centre, then settles and stops animating', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer, t = window.__t;
      const bar = v.model.lampMaterials.get('mat-lamp-drl|center');
      const barSrc = () => t.sources().filter((s) => s.part === 'light-bar-front').sort((a, b) => Math.abs(a.position[0]) - Math.abs(b.position[0]));
      const p = v.playLightSequence('welcome');
      const seq = v.getLights().sequence;
      const active = t.activeSources().map((s) => s.part);
      // evaluate the sequence at 300 ms (frame-rate independent), then let it run out
      v._applyLampLevels(v._welcome.start + 300);
      const mid = { sweep: bar.userData.sweep.uLampSweep.value, e: bar.emissiveIntensity, src: barSrc().map((s) => s.intensity), tail: t.lamp('light-bar-rear').intensity, side: t.lamp('headlamp-left').intensity };
      v._applyLampLevels(v._welcome.start + 1000);
      const full = { sweep: bar.userData.sweep.uLampSweep.value, side: t.lamp('headlamp-left').intensity };
      await p;
      const f0 = v._frames;
      await new Promise((res) => setTimeout(res, 600));
      return { seq, active, mid, full, after: { seq: v.getLights().sequence, sweep: bar.userData.sweep.uLampSweep.value, e: bar.emissiveIntensity, active: t.activeSources().length }, idle: v._frames - f0 };
    });
    assert.equal(r.seq, 'welcome');
    assert.ok(r.active.includes('light-bar-front') && r.active.includes('light-bar-rear'), 'bar sources in the scene during the sequence');
    assert.ok(r.mid.sweep > 0.3 && r.mid.sweep < 1, `sweep front mid-way: ${r.mid.sweep}`);
    assert.ok(r.mid.e > 0 && r.mid.tail > 0, 'front bar and rear strip lit during the sweep');
    assert.equal(r.mid.side, 0, 'side lamps wait for the sweep');
    assert.ok(r.mid.src[0] > 0 && r.mid.src[r.mid.src.length - 1] < 0.5 * r.mid.src[0], `centre sources lead the outer ones: ${r.mid.src}`);
    assert.equal(r.full.sweep, 100); assert.ok(r.full.side > 0, 'side lamps on after the sweep');
    assert.equal(r.after.seq, null);
    assert.equal(r.after.sweep, 100, 'mask off afterwards');
    assert.equal(r.after.e, 0, 'settles to the current state (lights off)');
    assert.equal(r.after.active, 0);
    assert.ok(r.idle <= 1, `no frames after the sequence (${r.idle})`);
    assert.match(await throwsIn(page, (v) => v.playLightSequence('disco')), /playLightSequence: expected one of welcome/);
  });

  test('bloom is automatic at night unless set explicitly', async () => {
    const r = await page.evaluate(() => {
      const v = window.vehicleViewer;
      const out = { day: [v.getBloom(), v.getBloomMode()] };
      v.setScene('night'); out.night = [v.getBloom(), v.getBloomMode()];
      v.setBloom(false); out.nightOff = [v.getBloom(), v.getBloomMode()];
      v.setScene('day'); v.setBloom(true); out.dayOn = [v.getBloom(), v.getBloomMode()];
      v.setBloom('auto'); out.back = [v.getBloom(), v.getBloomMode()];
      return out;
    });
    assert.deepEqual(r, { day: [false, 'auto'], night: [true, 'auto'], nightOff: [false, false], dayOn: [true, true], back: [false, 'auto'] });
  });

  test('setScene night dims the environment, day restores; bloom toggles and screenshots still work', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      const day = { env: v.scene.environmentIntensity, key: v.keyLight.intensity };
      v.setScene('night');
      const night = { env: v.scene.environmentIntensity, key: v.keyLight.intensity, bg: v.scene.background?.getHexString?.(), ground: v.scene.getObjectByName('__nightGround').visible };
      await v.setEnvironment('garage');
      const garageNight = v.scene.environmentIntensity;
      await v.setEnvironment('studio');
      v.setBloom(true);
      const b = await v.screenshot({ width: 200, height: 120 });
      const bm = await createImageBitmap(b);
      const bt = await v.screenshot({ width: 32, height: 32, transparent: true });
      const c = new OffscreenCanvas(32, 32).getContext('2d'); c.drawImage(await createImageBitmap(bt), 0, 0);
      const corner = c.getImageData(0, 0, 1, 1).data[3];
      const w0 = v.renderer.domElement.width;
      const composerW = v._composer.renderTarget1.width;
      v.setBloom('auto');
      v.setScene('day');
      return { day, night, garageNight, back: { env: v.scene.environmentIntensity, key: v.keyLight.intensity, ground: v.scene.getObjectByName('__nightGround').visible },
        shot: [bm.width, bm.height], corner, w0, composerW, scene: v.getScene(), bloom: v.getBloom() };
    });
    assert.ok(r.night.env < 0.2 && r.night.key < r.day.key * 0.2, JSON.stringify(r));
    assert.equal(r.night.ground, true);
    assert.equal(r.garageNight, r.night.env, 'night survives an environment change');
    assert.deepEqual(r.back, { env: 1, key: r.day.key, ground: false });
    assert.deepEqual(r.shot, [200, 120]);
    assert.equal(r.corner, 0);
    assert.equal(r.composerW, r.w0, 'composer resized back to the canvas after a screenshot');
    assert.equal(r.scene, 'day'); assert.equal(r.bloom, false);
  });

  test('validation: unknown function, bad booleans and modes throw', async () => {
    assert.match(await throwsIn(page, (v) => v.setLight('high_beam', true)), /unknown lamp function "high_beam"/);
    assert.match(await throwsIn(page, (v) => v.setLight('drl', 'on')), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setLight(3, true)), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setLights('on')), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setLights(true, { headlights: 1 })), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setTurnSignal('up')), /setTurnSignal: expected one of/);
    assert.match(await throwsIn(page, (v) => v.setBrake(1)), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setReverse()), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setScene('dusk')), /setScene: expected one of/);
    assert.match(await throwsIn(page, (v) => v.setBloom('yes')), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.setTurnSignal('left', { steady: 1 })), /TypeError/);
    assert.match(await throwsIn(page, (v) => v.importState({ lights: { master: true, strobe: 1 } })), /unknown lights key "strobe"/);
  });

  test('exportState / importState round-trip lights, scene and bloom', async () => {
    const r = await page.evaluate(async () => {
      const v = window.vehicleViewer;
      v.setLights(true); v.setLight('fog', true); v.setTurnSignal('left'); v.setScene('night'); v.setBloom(true);
      const s = v.exportState();
      v.setLights(false); v.setScene('day'); v.setBloom(false);
      const back = await v.importState(JSON.stringify(s));
      const lit = window.__t.lamp('fog-lamp-left').intensity > 0 && window.__t.activeSources().some((l) => l.functions.includes('fog'));
      v.setLights(false); v.setScene('day'); v.setBloom('auto');
      return { s, back, lit };
    });
    assert.deepEqual(r.s.lights, { master: true, headlights: true, functions: { drl: true, grille_glow: true, low_beam: true, turn: false, fog: true, tail: true, brake: false, reverse: false }, turnSignal: 'left' });
    assert.equal(r.s.scene, 'night'); assert.equal(r.s.bloom, true);
    assert.deepEqual(r.back.lights, r.s.lights);
    assert.equal(r.back.scene, 'night'); assert.equal(r.back.bloom, true);
    assert.ok(r.lit);
  });

  test('UI: Lights section drives the API and stays in sync', async () => {
    await page.click('.section > summary:has-text("Lights")');
    await page.check('label:has-text("Lights on") input');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getLights().master), true);
    assert.equal(await page.getAttribute('.chip[data-lamp="drl"]', 'aria-pressed'), 'true');
    assert.equal(await page.locator('.chip[data-lamp="drl"]').innerText(), 'Daytime running lights');
    await page.click('.chip[data-lamp="fog"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getLights().functions.fog), true);
    await page.click('.seg-btn[data-turn="hazard"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getLights().turnSignal), 'hazard');
    assert.equal(await page.getAttribute('.seg-btn[data-turn="hazard"]', 'aria-selected'), 'true');
    await page.click('.seg-btn[data-turn="off"]');
    // momentary brake: on while held
    const btn = page.locator('[data-momentary="brake"]');
    await btn.hover(); await page.mouse.down();
    assert.equal(await page.evaluate(() => window.vehicleViewer.getLights().functions.brake), true);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => window.vehicleViewer.getLights().functions.brake), false);
    await page.click('[data-sequence="welcome"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getLights().sequence), 'welcome');
    await page.waitForFunction(() => window.vehicleViewer.getLights().sequence === null, null, { timeout: 20000 });
    await page.click('.seg-btn[data-scene="night"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getScene()), 'night');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getBloom()), true, 'bloom turns on automatically at night');
    await page.check('label:has-text("Bloom") input');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getBloom()), true);
    // API -> UI sync
    await page.evaluate(() => window.vehicleViewer.setLights(false));
    assert.equal(await page.isChecked('label:has-text("Lights on") input'), false);
    assert.equal(await page.getAttribute('.chip[data-lamp="fog"]', 'aria-pressed'), 'false');
    await page.waitForFunction(() => {
      const m = location.hash.match(/^#s=([\w-]+)/);
      return m && /"scene":"night"/.test(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    });
    await page.uncheck('label:has-text("Bloom") input');
    await page.click('.seg-btn[data-scene="day"]');
  });

  test('capture mode: ?lights=on&scene=night and __capture({ lights, scene })', async () => {
    const p = await env.open({ capture: '1', view: 'front-3q', lights: 'on', scene: 'night' });
    const r = await p.evaluate(() => ({ L: window.vehicleViewer.getLights(), scene: window.vehicleViewer.getScene() }));
    assert.equal(r.L.master, true); assert.equal(r.L.functions.low_beam, true); assert.equal(r.scene, 'night');
    await p.evaluate(() => window.__capture({ view: 'rear-3q', lights: 'off', scene: 'day', bloom: '1' }));
    const r2 = await p.evaluate(() => ({ L: window.vehicleViewer.getLights(), scene: window.vehicleViewer.getScene(), bloom: window.vehicleViewer.getBloom() }));
    assert.equal(r2.L.master, false); assert.equal(r2.scene, 'day'); assert.equal(r2.bloom, true);
    assert.deepEqual(p.consoleProblems, []);
    await p.close();
  });
});

describe('UI', () => {
  test('finish chips, swatches and closure toggles drive the API', async () => {
    await page.click('.chip[data-finish="matte"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getPaint().body.finish), 'matte');
    await page.click('.swatch[data-preset="paint-ocean-blue-metallic"]');
    assert.deepEqual(await page.evaluate(() => { const p = window.vehicleViewer.getPaint().body; return [p.color, p.finish]; }), ['#1d4f7a', 'metallic']);
    await page.click('.section > summary:has-text("Closures")');
    await page.click('.chip[data-closure="hood"]');
    await page.waitForFunction(() => window.vehicleViewer.getOpen('hood') === 1);
    await page.click('.chip[data-closure="hood"]');
    await page.waitForFunction(() => window.vehicleViewer.getOpen('hood') === 0);
    await page.click('.section > summary:has-text("Trim & materials")');
    await page.click('.swatch[data-slot="seats"][data-choice="mat-leather-sand"]');
    assert.equal(await page.evaluate(() => window.vehicleViewer.getMaterials().seats), 'mat-leather-sand');
    assert.ok(await page.locator('.swatch[data-slot="seats"][data-choice="mat-leather-sand"]').evaluate((b) => b.classList.contains('active')));
    await page.evaluate(() => window.vehicleViewer.setMaterial('cladding', 'PAINT_ACCENT'));
    assert.ok(await page.locator('.swatch[data-slot="cladding"][data-choice="PAINT_ACCENT"]').evaluate((b) => b.classList.contains('active')), 'API -> UI sync');
    await page.evaluate(() => window.vehicleViewer.setMaterial('cladding', null));
    await page.click('.section > summary:has-text("Inspect")');
    await page.check('label:has-text("Structure view") input');
    assert.ok(await page.locator('.legend').isVisible());
    await page.uncheck('label:has-text("Structure view") input');
  });

  test('390x844: panel collapses to a bottom sheet', async () => {
    const p = await env.open({}, { width: 390, height: 844 });
    const collapsed = await p.evaluate(() => document.getElementById('panel').classList.contains('collapsed'));
    assert.ok(collapsed);
    const top = (await p.locator('#panel').boundingBox()).y;
    assert.ok(top > 844 - 80, `collapsed panel top ${top}`);
    await p.click('.panel-toggle');
    await p.waitForFunction(() => document.getElementById('panel').getBoundingClientRect().top < 844 - 200, null, { timeout: 10000 });
    assert.equal(await p.getAttribute('.panel-toggle', 'aria-expanded'), 'true');
    assert.deepEqual(p.consoleProblems, []);
    await p.close();
  });

  test('capture mode hides the UI, uses an orthographic camera and sets __ready', async () => {
    const p = await env.open({ capture: '1', view: 'front' });
    const r = await p.evaluate(() => ({ ready: window.__ready, cam: window.vehicleViewer.getCamera(), panel: getComputedStyle(document.getElementById('panel')).display }));
    assert.equal(r.ready, true);
    assert.equal(r.cam.projection, 'orthographic');
    assert.equal(r.cam.view, 'front');
    assert.equal(r.panel, 'none');
    const r2 = await p.evaluate(() => window.__capture({ view: 'front-3q', paint: '9b0a14:candy' }));
    assert.equal(r2.projection, 'perspective');
    assert.equal(await p.evaluate(() => window.vehicleViewer.getPaint().body.finish), 'candy');
    assert.deepEqual(p.consoleProblems, []);
    await p.close();
  });
});

test('zero console errors or warnings on the main page', () => {
  assert.deepEqual(page.consoleProblems, []);
});
