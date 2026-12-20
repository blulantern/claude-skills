// Surface fairing toolkit pieces (body_shell.fairing): C1 table smoothing and angle-weighted crease normals.
// Pure node:test, no browser. Run with `npm test`.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, smoothTable, toCreasedNormals, interp } from '../tools/lib/geom.mjs';

describe('smoothTable', () => {
  const tbl = [[0, 0], [100, 50], [200, 0], [300, 80]];

  test('without smoothing it passes through the resampled linear table', () => {
    const f = smoothTable(tbl, { step: 10 });
    for (const t of [0, 100, 200, 300]) assert.ok(Math.abs(f(t) - interp(tbl, t)) < 1e-9, `t=${t}`);
  });

  test('is C1: no slope break at the table vertices (linear interp has one)', () => {
    const f = smoothTable(tbl, { step: 5, smooth: 15 });
    const h = 0.01;
    for (const t of [100, 200]) {
      const left = (f(t) - f(t - h)) / h, right = (f(t + h) - f(t)) / h;
      assert.ok(Math.abs(left - right) < 0.01, `slope jump ${left} vs ${right} at ${t}`);
    }
  });

  test('keeps end values and clamps outside the table', () => {
    const f = smoothTable(tbl, { step: 5, smooth: 30 });
    assert.ok(Math.abs(f(0) - 0) < 1e-6);
    assert.ok(Math.abs(f(300) - 80) < 1e-6);
    assert.equal(f(-50), f(0));
    assert.equal(f(400), f(300));
  });

  test('a varying sigma smooths more where it is larger', () => {
    const bumpy = Array.from({ length: 61 }, (_, i) => [i * 10, i % 2 ? 4 : -4]);
    const f = smoothTable(bumpy, { step: 10, smooth: [[0, 5], [300, 5], [301, 60], [600, 60]] });
    const rough = Math.abs(f(100) - f(110)), smooth = Math.abs(f(450) - f(460));
    assert.ok(smooth < rough / 4, `rough ${rough}, smooth ${smooth}`);
  });
});

describe('toCreasedNormals (angle weighted)', () => {
  test('a vertex normal is not biased by how a face is split into slivers', () => {
    // face A (z = 0, normal +z) fanned into 12 slivers at the origin; face B (x = 0, normal -x) one triangle. Both have a
    // 90 degree corner at the origin, so the angle-weighted normal there is the bisector (-1, 0, 1)/sqrt2. Plain
    // averaging would let the 12 slivers pull it towards +z.
    const p = [];
    const n = 12;
    for (let k = 0; k < n; k++) { const a = (k / n) * (Math.PI / 2), b = ((k + 1) / n) * (Math.PI / 2); p.push(0, 0, 0, Math.cos(a), Math.sin(a), 0, Math.cos(b), Math.sin(b), 0); }
    p.push(0, 0, 0, 0, 1, 0, 0, 0, -1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const out = toCreasedNormals(g, (100 * Math.PI) / 180);
    const P = out.getAttribute('position'), N = out.getAttribute('normal');
    let checked = 0;
    for (let i = 0; i < P.count; i++) {
      if (P.getX(i) !== 0 || P.getY(i) !== 0 || P.getZ(i) !== 0) continue;
      assert.ok(Math.abs(N.getX(i) + Math.SQRT1_2) < 1e-3 && Math.abs(N.getZ(i) - Math.SQRT1_2) < 1e-3, `normal ${N.getX(i)}, ${N.getY(i)}, ${N.getZ(i)}`);
      checked++;
    }
    assert.ok(checked > 0);
  });

  test('a real crease (beyond the crease angle) keeps split normals', () => {
    const p = [0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0]; // floor (normal -y or +y) and wall (normal +-x) at 90 deg
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const out = toCreasedNormals(g, (30 * Math.PI) / 180);
    const N = out.getAttribute('normal');
    const dirs = new Set();
    for (let i = 0; i < N.count; i++) dirs.add([N.getX(i), N.getY(i), N.getZ(i)].map((x) => Math.round(Math.abs(x))).join());
    assert.ok(dirs.size >= 2, 'the two faces keep their own normals at the shared edge');
  });
});

describe('refineSoups (relief-region conforming refinement)', () => {
  test('refines near a line, terminates, and leaves no T-junctions', async () => {
    const { refineSoups } = await import('../tools/lib/body-shell.mjs');
    // 10 x 10 grid of skinny cells (80 x 9 mm, like loft quads), split into two soups that share edges
    const a = [], b = [];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
      const [x0, x1, y0, y1] = [i * 80, (i + 1) * 80, j * 9, (j + 1) * 9];
      const t = [x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0];
      (i < 5 ? a : b).push(...t);
    }
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 2.5 && Math.abs((p[0] + q[0]) / 2 - 400) < 6 + Math.hypot(p[0] - q[0], p[1] - q[1]) / 2;
    const out = refineSoups([a, b], near, () => true);
    const all = [...out[0], ...out[1]];
    assert.ok(all.length / 9 > 200 && all.length / 9 < 20000, `triangles ${all.length / 9}`);
    // area preserved (no gaps/overlaps)
    let area = 0; for (let t = 0; t < all.length; t += 9) area += Math.abs((all[t + 3] - all[t]) * (all[t + 7] - all[t + 1]) - (all[t + 6] - all[t]) * (all[t + 4] - all[t + 1])) / 2;
    assert.ok(Math.abs(area - 800 * 90) < 1e-3, `area ${area}`);
    // conforming (no T-junctions): every interior edge is shared by exactly two triangles
    const E = new Map(), k = (x, y) => `${x.toFixed(4)},${y.toFixed(4)}`;
    for (let t = 0; t < all.length; t += 9) for (let e = 0; e < 3; e++) {
      const p = k(all[t + e * 3], all[t + e * 3 + 1]), q = k(all[t + ((e + 1) % 3) * 3], all[t + ((e + 1) % 3) * 3 + 1]);
      const kk = p < q ? `${p}|${q}` : `${q}|${p}`; E.set(kk, (E.get(kk) ?? 0) + 1);
    }
    for (const [kk, n] of E) {
      const [p, q] = kk.split('|').map((s) => s.split(',').map(Number));
      const border = (p[0] === q[0] && (p[0] === 0 || p[0] === 800)) || (p[1] === q[1] && (p[1] === 0 || p[1] === 90));
      assert.equal(n, border ? 1 : 2, `edge ${kk} used ${n} times`);
    }
  });
});
