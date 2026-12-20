// Procedural badge toolkit (tools/lib/badges.mjs, badge-font.mjs, builders.badge): stroke geometry, layout,
// mirrored spec-frame handling and surface conforming. Pure node:test, no browser. Run with `npm test`.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../tools/lib/geom.mjs';
import { strokeRibbon, extrude2D, buildBadgeLocal, badgeAxes, mapBadge, heightGrid } from '../tools/lib/badges.mjs';
import { GLYPHS } from '../tools/lib/badge-font.mjs';
import { builders } from '../tools/lib/builders.mjs';

const triArea = ([a, b, c]) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
const centroidX = (pos) => { let s = 0, n = 0; for (let i = 0; i < pos.length; i += 3) { s += pos[i]; n++; } return s / n; };

const ROUNDEL = {
  size_ref_mm: 100,
  elements: [
    { type: 'lathe', name: 'rim', material: 'chrome', profile: [[46, -1], [46, 2], [50, 2], [50, -1]] },
    { type: 'sectors', name: 'ring', material: 'black', r_in: 29, r_out: 46, angles_deg: [[0, 360]], z: [-1, 1.2] },
    { type: 'text', name: 'letters', material: 'chrome', text: 'BMW', cap_height: 12, stroke: 2.6, z: [-1, 1.6], layout: { arc: { radius: 31, center_deg: 90, step_deg: 43 } } },
    { type: 'sectors', name: 'blue', material: 'blue', r_out: 27, angles_deg: [[90, 180], [270, 360]], gap: 1, z: [-1, 1.4] },
  ],
};

describe('stroke geometry', () => {
  test('a straight stroke covers length x width', () => {
    const area = strokeRibbon([[0, 0], [40, 0]], 2).reduce((a, t) => a + triArea(t), 0);
    assert.ok(Math.abs(area - 160) < 1e-6, `area ${area}`);
  });
  test('a closed square loop covers outer minus inner square (mitred corners)', () => {
    const area = strokeRibbon([[0, 0], [10, 0], [10, 10], [0, 10]], 1, true).reduce((a, t) => a + triArea(t), 0);
    assert.ok(Math.abs(area - (12 * 12 - 8 * 8)) < 1e-6, `area ${area}`);
  });
  test('extrusion has an upward top face and outward walls only', () => {
    const pos = extrude2D(strokeRibbon([[0, 0], [10, 0]], 1), 0, 2);
    const c = new THREE.Vector3(5, 0, 1);
    for (let t = 0; t < pos.length; t += 9) {
      const a = new THREE.Vector3(...pos.slice(t, t + 3)), b = new THREE.Vector3(...pos.slice(t + 3, t + 6)), d = new THREE.Vector3(...pos.slice(t + 6, t + 9));
      const n = b.clone().sub(a).cross(d.clone().sub(a));
      const mid = a.clone().add(b).add(d).multiplyScalar(1 / 3);
      assert.ok(n.dot(mid.sub(c)) > 0, 'face points inward');
    }
  });
  test('every glyph used by the BMW designs exists', () => {
    for (const ch of 'BMWXDriv607|e') assert.ok(GLYPHS[ch], ch);
  });
});

describe('badge layout', () => {
  test('roundel elements stay inside the rim and the letters read left to right over the top', () => {
    const local = buildBadgeLocal(ROUNDEL, 56);
    for (const o of local) for (let i = 0; i < o.positions.length; i += 3) {
      assert.ok(Number.isFinite(o.positions[i]) && Number.isFinite(o.positions[i + 2]));
      assert.ok(Math.hypot(o.positions[i], o.positions[i + 1]) <= 28 + 1e-6, `${o.name} outside the 56 mm rim`);
    }
    // letters: lay out one at a time and compare their positions (B left of M left of W, all above the centre)
    const one = (ch, i) => buildBadgeLocal({ size_ref_mm: 100, elements: [{ ...ROUNDEL.elements[2], text: 'BMW'.replace(/./g, (c, k) => (k === i ? c : ' ')) }] }, 100)[0].positions;
    const xs = [0, 1, 2].map((i) => centroidX(one('BMW'[i], i)));
    assert.ok(xs[0] < xs[1] && xs[1] < xs[2], `x order ${xs}`);
  });
  test('line text is centred and slanted forward', () => {
    const pos = buildBadgeLocal({ size_ref_mm: 100, elements: [{ type: 'text', name: 't', material: 'm', text: 'X|||M', cap_height: 30, stroke: 5, x_scale: 1.9, layout: { line: { center: [0, 0], slant_deg: 18 } } }] }, 100)[0].positions;
    let minX = Infinity, maxX = -Infinity, topX = 0, botX = 0, nt = 0, nb = 0;
    for (let i = 0; i < pos.length; i += 3) { minX = Math.min(minX, pos[i]); maxX = Math.max(maxX, pos[i]); if (pos[i + 1] > 14) { topX += pos[i]; nt++; } if (pos[i + 1] < -14) { botX += pos[i]; nb++; } }
    assert.ok(Math.abs(minX + maxX) < 2, `not centred: ${minX}..${maxX}`);
    assert.ok(topX / nt > botX / nb, 'slant should lean the tops forward (to +x)');
  });
});

describe('spec-frame mapping', () => {
  test('a badge on the left flank reads left to right from outside after the glTF axis swap, and faces outward', () => {
    const axes = badgeAxes([0, 0, 1], [0, 1, 0]); // vehicle-left surface (+Z)
    const gl = (v) => [v[2], v[1], v[0]]; // glTF = (Z, Y, X)
    const camRight = new THREE.Vector3(-1, 0, 0).cross(new THREE.Vector3(0, 1, 0)); // camera at glTF +X looking -X
    assert.ok(new THREE.Vector3(...gl(axes.R)).dot(camRight) > 0.99, 'reading direction');
    const [m] = mapBadge([{ name: 'q', material: 'm', positions: [0, 0, 1, 10, 0, 1, 0, 10, 1] }], { P0: [0, 0, 900], ...axes });
    const p = m.positions, a = new THREE.Vector3(...p.slice(0, 3)), b = new THREE.Vector3(...p.slice(3, 6)), c = new THREE.Vector3(...p.slice(6, 9));
    assert.ok(b.sub(a).cross(c.sub(a)).z > 0, 'spec-frame winding must face +Z (outward)');
  });
  test('heightGrid reproduces a plane exactly', () => {
    const f = heightGrid(20, 2, (x, y) => 0.1 * x - 0.05 * y + 3);
    for (const [x, y] of [[0, 0], [7.3, -4.1], [19, 19]]) assert.ok(Math.abs(f(x, y) - (0.1 * x - 0.05 * y + 3)) < 1e-9);
  });
});

describe('badge builder', () => {
  test('a snapped badge conforms to a curved target part within its offset band', () => {
    const R = 300; // cylinder about the X axis: a crowned surface under the badge
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 400, 256, 1, true).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const objects = new Map([['panel', cyl]]);
    const part = { id: 'badge-test', material: 'chrome', construction: { method: 'badge', params: { design: 'r', size_mm: 120, mount: { type: 'snap', ray: { origin: [0, 1000, 0], dir: [0, -1, 0] }, target: ['panel'], up: [1, 0, 0], offset_mm: 0.8, max_edge_mm: 3 } } } };
    const g = builders.badge(part, { spec: { badge_designs: { r: ROUNDEL } }, objects });
    let lo = Infinity, hi = -Infinity;
    g.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getY(i), p.getZ(i)) - R; lo = Math.min(lo, d); hi = Math.max(hi, d); } });
    // flat badge on a R300 crown would sag ~6 mm at its 60 mm edge; conformed it stays within z0 + offset .. top + offset
    assert.ok(lo > -0.6, `sinks ${lo} mm into the surface`);
    assert.ok(hi < 2.0 + 0.8 + 0.3, `floats ${hi} mm above the surface`);
  });
});
