// Detail-pass toolkit pieces (BMW i7 photo-sweep pass, 2026-10-12): ring outlines resampled as bands, Chaikin outline
// rounding, shut-line roll-off on shell zones, tyre rim guard. Pure node:test, no browser. Run with `npm test`.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { builders, resampleClosed, chaikinClosed } from '../tools/lib/builders.mjs';
import { ribbon } from '../tools/lib/geom.mjs';

const square = [[0, 0], [100, 0], [100, 100], [0, 100]];

describe('resampleClosed', () => {
  test('returns n points evenly spaced by arc length on the outline', () => {
    const r = resampleClosed(square, 40);
    assert.equal(r.length, 40);
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 10) < 1e-6, `spacing at ${i}`);
      assert.ok(a[0] === 0 || a[0] === 100 || a[1] === 0 || a[1] === 100 || Math.abs(a[0]) < 1e-9 || Math.abs(a[1]) < 1e-9, 'on the outline');
    }
  });
});

describe('chaikinClosed', () => {
  test('0 iterations is the identity; each round doubles the points and cuts the corners inward', () => {
    assert.deepEqual(chaikinClosed(square, 0), square);
    const c2 = chaikinClosed(square, 2);
    assert.equal(c2.length, 16);
    for (const [x, y] of c2) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, 'stays inside a convex outline');
    const nearCorner = Math.min(...c2.map(([x, y]) => Math.hypot(x, y)));
    assert.ok(nearCorner > 10, `corner rounded off (${nearCorner.toFixed(1)} mm from it)`);
  });
});

describe('shell_zone shut-line roll-off (body_shell.seams.roll)', () => {
  // a flat 200 x 200 mm panel in the x-y plane (normal +z) with a projected gap ribbon along x = 100
  const panel = [];
  const S = 20;
  for (let i = 0; i < 200 / S; i++) for (let j = 0; j < 200 / S; j++) {
    const x0 = i * S, y0 = j * S, x1 = x0 + S, y1 = y0 + S;
    panel.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
  }
  const line = Array.from({ length: 21 }, (_, k) => [100, k * 10, 0]);
  const rib = ribbon(line, line.map(() => [0, 0, 1]), 3.5, 0.6);
  const mk = (roll) => ({
    spec: { body_shell: { seams: roll ? { roll } : {} } },
    shell: { zones: new Map([['door', panel]]) },
    seams: new Map([['door', rib]]),
  });
  const part = { id: 'door-skin', material: 'PAINT_BODY', construction: { params: { zone: 'door' } } };
  const skin = (g) => g.children.find((m) => m.name === 'door-skin__door');
  const seam = (g) => g.children.find((m) => /__seams$/.test(m.name));

  test('without roll the panel stays flat (opt-in, backward compatible)', () => {
    const g = builders.shell_zone(part, mk(null));
    const p = skin(g).geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) assert.equal(p.getZ(i), 0);
  });

  test('with roll the skin is refined and pushed in along the gap only, and the ribbon follows it down', () => {
    const g = builders.shell_zone(part, mk({ width_mm: 6, depth_mm: 2, fine_mm: 2 }));
    const p = skin(g).geometry.getAttribute('position');
    let deepest = 0, farMoved = 0, n = 0;
    for (let i = 0; i < p.count; i++) {
      const d = Math.abs(p.getX(i) - 100), z = p.getZ(i);
      deepest = Math.min(deepest, z);
      if (d > 6.01) farMoved = Math.max(farMoved, Math.abs(z));
      if (d < 6) n++;
    }
    // distance is measured to the ribbon centre line, which sits `lift` (0.6 mm) above the skin: depth * (1 - 0.6 / 6)^2
    assert.ok(deepest < -1.55 && deepest >= -2.0001, `groove depth ${deepest}`);
    assert.equal(farMoved, 0, 'nothing outside the band moves');
    assert.ok(n > 50, `band refined (${n} vertices within 6 mm)`);
    const sp = seam(g).geometry.getAttribute('position');
    for (let i = 0; i < sp.count; i++) assert.ok(sp.getZ(i) < 0.6 - 0.5, 'seam ribbon sunk with the groove');
  });

  test('non-painted parts and params.seam_roll: false opt out', () => {
    for (const pp of [{ ...part, material: 'mat-chrome' }, { ...part, construction: { params: { zone: 'door', seam_roll: false } } }]) {
      const p = skin(builders.shell_zone(pp, mk({ width_mm: 6, depth_mm: 2 }))).geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) assert.equal(p.getZ(i), 0);
    }
  });
});

describe('tire rim_guard_mm', () => {
  const params = { outer_diameter: 737, bead_radius: 267, section_width: 255, tread_blocks: 8, center: [0, 0, 0] };
  const maxAxialNearBead = (m) => {
    const p = m.geometry.getAttribute('position'); let z = 0;
    for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); if (r > 267 + 5 && r < 267 + 25) z = Math.max(z, Math.abs(p.getZ(i))); }
    return z;
  };
  test('adds a raised ring just above the bead; default unchanged', () => {
    const plain = builders.tire({ id: 't', material: 'mat-tire-rubber', construction: { params } });
    const guard = builders.tire({ id: 't', material: 'mat-tire-rubber', construction: { params: { ...params, rim_guard_mm: 4 } } });
    const d = maxAxialNearBead(guard) - maxAxialNearBead(plain);
    assert.ok(d > 2 && d < 4.5, `guard stands ${d.toFixed(2)} mm proud`);
  });
});

// XM photo-sweep pass (2026-10-12): road-tyre grooves and the open turbine wheel (brakes visible through the windows).
describe('tire tread_grooves', () => {
  const params = { outer_diameter: 776.7, bead_radius: 292, section_width: 275, tread_blocks: 76, center: [0, 0, 0] };
  const tyre = (extra) => builders.tire({ id: 't', material: 'mat-tire-rubber', construction: { params: { ...params, ...extra } } });
  const radiiAt = (m, z0, tol = 1.5) => { const p = m.geometry.getAttribute('position'); let r = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - z0) < tol) r = Math.max(r, Math.hypot(p.getX(i), p.getY(i))); return r; };
  test('cuts circumferential grooves into a smooth crown and drops the tread blocks; default unchanged', () => {
    const plain = tyre({}), grooved = tyre({ tread_grooves: [-0.6, 0.6], groove_mm: [10, 7] });
    const ch = 275 / 2 - 22, R = 776.7 / 2;
    // no blocks: every crown vertex lies on the surface of revolution (radius depends on z only)
    const spread = (m) => { const p = m.geometry.getAttribute('position'), by = new Map(); for (let i = 0; i < p.count; i++) { if (Math.hypot(p.getX(i), p.getY(i)) < R - 30) continue; const k = Math.round(p.getZ(i) * 4); const r = Math.hypot(p.getX(i), p.getY(i)); const b = by.get(k) ?? [r, r]; by.set(k, [Math.min(b[0], r), Math.max(b[1], r)]); } return Math.max(...[...by.values()].map(([a, b]) => b - a)); };
    assert.ok(spread(grooved) < 0.5, `grooved crown is a surface of revolution (spread ${spread(grooved).toFixed(2)})`);
    assert.ok(spread(plain) > 5, 'block tread is not');
    const inGroove = radiiAt(grooved, 0.6 * ch), onRib = radiiAt(grooved, 0);
    assert.ok(Math.abs(onRib - R) < 1, `rib at the outer radius (${onRib.toFixed(1)})`);
    assert.ok(onRib - inGroove > 7 && onRib - inGroove < 11, `groove depth (7 mm + crown drop) ${(onRib - inGroove).toFixed(1)} mm`);
    assert.ok(Math.abs(radiiAt(plain, 0, 3) - R) < 1, 'block tread still tops out at the outer radius');
  });
});

describe('chassis.scad rim_turbine tw_back_web', () => {
  test('tw_back_web = 0 removes the dark web behind the face panels (open wheel); default keeps it', async () => {
    const { spawnSync } = await import('node:child_process');
    if (spawnSync('openscad', ['--version']).status !== 0) return; // OpenSCAD not installed: covered by the build
    const { runScad } = await import('../tools/lib/scad.mjs');
    const os = await import('node:os'), path = await import('node:path');
    const cacheDir = path.join(os.tmpdir(), 'tw-back-web-test');
    const base = { tw_r: 292, tw_w: 254, tw_layer: 0 };
    const run = (params) => runScad({ repoRoot: path.resolve(import.meta.dirname, '..'), cacheDir, file: 'tools/scad/chassis.scad', module: 'rim_turbine', params, fn: 24 });
    const withWeb = run(base).geometry, open = run({ ...base, tw_back_web: 0 }).geometry;
    // the web is a flat annulus (r 0.45-0.97 tw_r): with it, some triangle has all three vertices in that band on one z plane
    const annulus = (g) => { const p = g.getAttribute('position'); let n = 0; for (let i = 0; i < p.count; i += 3) { const z = p.getZ(i); let ok = true; for (let k = 0; k < 3; k++) { const r = Math.hypot(p.getX(i + k), p.getY(i + k)); if (r < 292 * 0.44 || r > 292 * 0.97 || Math.abs(p.getZ(i + k) - z) > 0.01) ok = false; } if (ok) n++; } return n; };
    assert.ok(annulus(withWeb) > annulus(open) + 20, `flat annulus triangles ${annulus(withWeb)} -> ${annulus(open)}`);
  });
});
