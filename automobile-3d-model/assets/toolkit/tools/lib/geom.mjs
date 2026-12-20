// Generic geometry helpers (mm, spec frame: +X forward, +Y up, +Z left).
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { THREE, mergeGeometries };

// ---------- polygon / 2D utilities --------------------------------------------------
export function pointInPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Piecewise-linear interpolation through sorted [[t, value], ...]
export function interp(table, t) {
  if (t <= table[0][0]) return table[0][1];
  if (t >= table.at(-1)[0]) return table.at(-1)[1];
  let i = 1;
  while (table[i][0] < t) i++;
  const [t0, v0] = table[i - 1], [t1, v1] = table[i];
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

// Faired table: resample [[t, value], ...] every `step`, Gaussian-smooth with sigma `smooth` (0 = none; point-reflected
// at the ends so end values and slopes are kept), then evaluate with C1 cubic Hermite (Catmull-Rom tangents).
// Piecewise-linear tables put a slope break at every vertex, which shows as stepped reflection lines on a loft.
export function smoothTable(table, { smooth = 0, step = 8 } = {}) {
  const t0 = table[0][0], t1 = table.at(-1)[0];
  if (!(t1 > t0)) return () => table[0][1];
  const n = Math.max(2, Math.ceil((t1 - t0) / step));
  const h = (t1 - t0) / n;
  let s = Array.from({ length: n + 1 }, (_, i) => interp(table, t0 + i * h));
  // smooth: sigma in mm, or [[t, sigma], ...] for a sigma that varies along the table (e.g. heavier at the nose)
  const sig = Array.isArray(smooth) ? (t) => interp(smooth, t) : () => smooth;
  if (Array.isArray(smooth) || smooth > 0) {
    const src = s;
    s = src.map((_, i) => {
      const sg = sig(t0 + i * h);
      if (!(sg > 0)) return src[i];
      const rr = Math.ceil((3 * sg) / h);
      // point-reflected extension past the ends (f(t0 - x) = 2 f(t0) - f(t0 + x)): keeps end values and end slopes
      const at = (j) => (j < 0 ? 2 * src[0] - src[Math.min(n, -j)] : j > n ? 2 * src[n] - src[Math.max(0, 2 * n - j)] : src[j]);
      let a = 0, w = 0;
      for (let k = -rr; k <= rr; k++) { const ww = Math.exp(-0.5 * ((k * h) / sg) ** 2); a += at(i + k) * ww; w += ww; }
      return a / w;
    });
  }
  const m = s.map((_, i) => (s[Math.min(n, i + 1)] - s[Math.max(0, i - 1)]) / ((Math.min(n, i + 1) - Math.max(0, i - 1)) || 1));
  return (t) => {
    if (t <= t0) return s[0];
    if (t >= t1) return s[n];
    const x = (t - t0) / h, i = Math.min(n - 1, Math.floor(x)), f = x - i;
    const f2 = f * f, f3 = f2 * f;
    return (2 * f3 - 3 * f2 + 1) * s[i] + (f3 - 2 * f2 + f) * m[i] + (-2 * f3 + 3 * f2) * s[i + 1] + (f3 - f2) * m[i + 1];
  };
}

// Catmull-Rom resample of a 2D polyline into n points (smooth traced outlines).
export function smoothPolyline(pts, n, closed = false) {
  const v = pts.map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve(closed ? [...v, v[0]] : v);
  return curve.getSpacedPoints(n).map((p) => [p.x, p.y]);
}

// ---------- mesh construction ----------------------------------------------------------
// Build a triangle mesh from a grid of rings: rings[i][j] = [x,y,z]. Quads (i,j)-(i+1,j+1).
// classify(centroid, i, j) -> zone key; returns Map(zone -> {positions: []}).
export function gridToZones(rings, { closedRing = false, classify = () => 'default', flip = false } = {}) {
  const zones = new Map();
  const push = (zone, a, b, c) => {
    if (!zones.has(zone)) zones.set(zone, []);
    const arr = zones.get(zone);
    if (flip) arr.push(...a, ...c, ...b);
    else arr.push(...a, ...b, ...c);
  };
  const m = rings[0].length;
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let j = 0; j < (closedRing ? m : m - 1); j++) {
      const j1 = (j + 1) % m;
      const a = r0[j], b = r1[j], c = r1[j1], d = r0[j1];
      const cen = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
      const zone = classify(cen, i, j);
      if (!zone) continue;
      push(zone, a, b, c);
      push(zone, a, c, d);
    }
  }
  return zones;
}

// Positions array -> cleaned, indexed BufferGeometry with crease-angle normals.
export function finalizeGeometry(positions, { creaseDeg = 35, minArea = 0.01 } = {}) {
  const p = [];
  for (let t = 0; t < positions.length; t += 9) {
    const ax = positions[t], ay = positions[t + 1], az = positions[t + 2];
    const ux = positions[t + 3] - ax, uy = positions[t + 4] - ay, uz = positions[t + 5] - az;
    const vx = positions[t + 6] - ax, vy = positions[t + 7] - ay, vz = positions[t + 8] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (0.5 * Math.hypot(cx, cy, cz) < minArea) continue; // drop degenerate triangles
    for (let k = 0; k < 9; k++) p.push(positions[t + k]);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g = toCreasedNormals(g, (creaseDeg * Math.PI) / 180);
  return g;
}

// Crease-aware normals: average face normals per shared vertex only within the crease angle.
export function toCreasedNormals(geometry, creaseAngle) {
  const pos = geometry.getAttribute('position');
  const n = pos.count / 3;
  const faceN = new Float32Array(n * 3);
  const cornerW = new Float32Array(n * 3); // corner angles: angle-weighted normals ignore triangle shape (skinny slivers)
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3();
  for (let f = 0; f < n; f++) {
    A.fromBufferAttribute(pos, f * 3); B.fromBufferAttribute(pos, f * 3 + 1); C.fromBufferAttribute(pos, f * 3 + 2);
    e1.subVectors(B, A); e2.subVectors(C, A); e3.subVectors(C, B);
    cornerW[f * 3] = e1.angleTo(e2) || 0; cornerW[f * 3 + 1] = e1.clone().negate().angleTo(e3) || 0; cornerW[f * 3 + 2] = Math.max(0, Math.PI - cornerW[f * 3] - cornerW[f * 3 + 1]);
    const nn = e1.clone().cross(e2).normalize();
    faceN.set([nn.x, nn.y, nn.z], f * 3);
  }
  const key = (i) => `${Math.round(pos.getX(i) * 20)},${Math.round(pos.getY(i) * 20)},${Math.round(pos.getZ(i) * 20)}`;
  const buckets = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(i);
  }
  const cos = Math.cos(creaseAngle);
  const normals = new Float32Array(pos.count * 3);
  for (const idx of buckets.values()) {
    for (const i of idx) {
      const fi = Math.floor(i / 3);
      let x = 0, y = 0, z = 0;
      for (const j of idx) {
        const fj = Math.floor(j / 3);
        const d = faceN[fi * 3] * faceN[fj * 3] + faceN[fi * 3 + 1] * faceN[fj * 3 + 1] + faceN[fi * 3 + 2] * faceN[fj * 3 + 2];
        if (d >= cos) { const w = cornerW[j] + 1e-6; x += faceN[fj * 3] * w; y += faceN[fj * 3 + 1] * w; z += faceN[fj * 3 + 2] * w; }
      }
      const l = Math.hypot(x, y, z) || 1;
      normals.set([x / l, y / l, z / l], i * 3);
    }
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return mergeVertices(geometry, 1e-3);
}

// Box-projected UVs (mm-scaled) for textured parts.
export function boxUV(geometry, scaleMm = 100) {
  const pos = geometry.getAttribute('position'), nor = geometry.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i) / scaleMm, y = pos.getY(i) / scaleMm, z = pos.getZ(i) / scaleMm;
    const [u, v] = nx >= ny && nx >= nz ? [z, y] : ny >= nz ? [x, z] : [x, y];
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

// Flat ribbon along a 3D polyline, offset along per-point normals (for seams/trim lines).
export function ribbon(points, normals, width = 4, lift = 1.5) {
  const pos = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = new THREE.Vector3(...points[i]), p1 = new THREE.Vector3(...points[i + 1]);
    const n0 = new THREE.Vector3(...normals[i]), n1 = new THREE.Vector3(...normals[i + 1]);
    const t = p1.clone().sub(p0);
    if (t.lengthSq() < 1e-6) continue;
    t.normalize();
    const s0 = t.clone().cross(n0).normalize().multiplyScalar(width / 2);
    const s1 = t.clone().cross(n1).normalize().multiplyScalar(width / 2);
    const a = p0.clone().addScaledVector(n0, lift).add(s0), b = p0.clone().addScaledVector(n0, lift).sub(s0);
    const c = p1.clone().addScaledVector(n1, lift).sub(s1), d = p1.clone().addScaledVector(n1, lift).add(s1);
    // wind so the ribbon faces along the surface normal (single-sided materials)
    const fn = b.clone().sub(a).cross(c.clone().sub(a));
    if (fn.dot(n0) >= 0) pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
    else pos.push(...a.toArray(), ...c.toArray(), ...b.toArray(), ...a.toArray(), ...d.toArray(), ...c.toArray());
  }
  return pos;
}

// Sweep a 2D cross-section (in the path's local N/B plane) along a 3D path.
export function sweep(path, section, { closed = true, capEnds = true, up = [0, 1, 0] } = {}) {
  const P = path.map((p) => new THREE.Vector3(...p));
  const rings = [];
  let prevN = new THREE.Vector3(...up);
  for (let i = 0; i < P.length; i++) {
    const t = (i === 0 ? P[1].clone().sub(P[0]) : i === P.length - 1 ? P[i].clone().sub(P[i - 1]) : P[i + 1].clone().sub(P[i - 1])).normalize();
    let b = t.clone().cross(prevN);
    if (b.lengthSq() < 1e-8) b = t.clone().cross(new THREE.Vector3(1, 0, 0));
    b.normalize();
    const n = b.clone().cross(t).normalize();
    prevN = n;
    rings.push(section.map(([sx, sy]) => P[i].clone().addScaledVector(b, sx).addScaledVector(n, sy).toArray()));
  }
  const zones = gridToZones(rings, { closedRing: closed });
  const pos = zones.get('default') || [];
  if (capEnds && closed) {
    pos.push(...capPolygon(rings[0], true), ...capPolygon(rings.at(-1), false));
  }
  return pos;
}

// Triangulate a planar-ish 3D ring (fan from centroid; fine for convex/near-convex caps).
export function capPolygon(ring, reverse = false) {
  const c = ring.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map((v) => v / ring.length);
  const out = [];
  for (let j = 0; j < ring.length; j++) {
    const a = ring[j], b = ring[(j + 1) % ring.length];
    if (reverse) out.push(...c, ...b, ...a);
    else out.push(...c, ...a, ...b);
  }
  return out;
}

// Triangulate a possibly concave polygon given in 2D (u,v) and lifted into 3D via fn(u,v)->[x,y,z].
export function capConcave(poly2d, lift, reverse = false) {
  const contour = poly2d.map(([u, v]) => new THREE.Vector2(u, v));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const out = [];
  const clockwise = THREE.ShapeUtils.isClockWise(contour);
  for (const [a, b, c] of tris) {
    const o = (reverse !== clockwise) ? [a, c, b] : [a, b, c];
    for (const k of o) out.push(...lift(...poly2d[k]));
  }
  return out;
}

export function rect(w, h, r = 0, seg = 3) {
  // centred rounded-rectangle section (CCW)
  if (!r) return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const pts = [];
  const corners = [[w / 2 - r, -h / 2 + r, -Math.PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, Math.PI / 2], [-w / 2 + r, -h / 2 + r, Math.PI]];
  for (const [cx, cy, a0] of corners) for (let s = 0; s <= seg; s++) {
    const a = a0 + (s / seg) * (Math.PI / 2);
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

export function geometryFromPositions(pos, opts) {
  return finalizeGeometry(pos, opts);
}

export function mirrorPositionsZ(pos) {
  const out = new Array(pos.length);
  for (let t = 0; t < pos.length; t += 9) {
    // mirror and swap winding (b<->c)
    out[t] = pos[t]; out[t + 1] = pos[t + 1]; out[t + 2] = -pos[t + 2];
    out[t + 3] = pos[t + 6]; out[t + 4] = pos[t + 7]; out[t + 5] = -pos[t + 8];
    out[t + 6] = pos[t + 3]; out[t + 7] = pos[t + 4]; out[t + 8] = -pos[t + 5];
  }
  return out;
}

export function triangleCount(object) {
  let n = 0;
  object.traverse((o) => {
    if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3 * (o.isInstancedMesh ? o.count : 1);
  });
  return Math.round(n);
}

// Turn a single-sided panel surface (non-indexed geometry with normals) into a manufactured part:
//   back:  the inner face, offset inward by `thickness` along the vertex normals (reversed winding);
//   wall:  the return wall round every open boundary, from the outer face to `edge_depth` (>= thickness):
//          a hem / flange on thin panels, the full shut-face depth on doors and closures;
//   inner: an optional inner reinforcement frame: the band of the panel within `inner_band` mm of its
//          boundary, offset to `edge_depth`, facing inward (door/hood/liftgate inner panel look).
// Vertices are welded by position (0.05 mm) so seams between triangles are not mistaken for boundaries.
export function solidifyPanel(geo, { thickness = 1.2, edge_depth = null, inner_band = 0, axis_y = null } = {}) {
  if (geo.index) geo = geo.toNonIndexed();
  const P = geo.getAttribute('position'), N = geo.getAttribute('normal');
  const key = (i) => `${Math.round(P.getX(i) * 20)},${Math.round(P.getY(i) * 20)},${Math.round(P.getZ(i) * 20)}`;
  const vid = new Map(), verts = [], idx = new Int32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    const k = key(i);
    let v = vid.get(k);
    if (v === undefined) { v = verts.length; vid.set(k, v); verts.push({ p: [P.getX(i), P.getY(i), P.getZ(i)], n: [0, 0, 0] }); }
    const n = verts[v].n; n[0] += N.getX(i); n[1] += N.getY(i); n[2] += N.getZ(i);
    idx[i] = v;
  }
  for (const v of verts) { const l = Math.hypot(...v.n) || 1; v.n = v.n.map((c) => c / l); }
  // boundary = edges used by exactly one triangle (directed as in that triangle)
  const edges = new Map();
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
    const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
    const e = edges.get(ek);
    if (e) e.count++; else edges.set(ek, { a, b, count: 1, t });
  }
  const boundary = [...edges.values()].filter((e) => e.count === 1);
  const depth = Math.max(thickness, edge_depth ?? thickness * 4);
  // a vertex normal tipped into the body (groove walls at a shut line) would push the back / inner faces out through the
  // skin (sweep 105: door inner frame 8 mm proud of the body side): fall back to the radial direction from the centre axis
  const nOf = (v) => {
    if (axis_y === null) return v.n;
    const r = [0, v.p[1] - axis_y, v.p[2]], rl = Math.hypot(...r) || 1;
    return (v.n[0] * r[0] + v.n[1] * r[1] + v.n[2] * r[2]) / rl < -0.1 ? r.map((c) => c / rl) : v.n;
  };
  const off = (v, d) => { const n = nOf(v); return [v.p[0] - n[0] * d, v.p[1] - n[1] * d, v.p[2] - n[2] * d]; };
  const back = [], wall = [], inner = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = verts[idx[t]], b = verts[idx[t + 1]], c = verts[idx[t + 2]];
    back.push(...off(a, thickness), ...off(c, thickness), ...off(b, thickness));
  }
  for (const e of boundary) { // outer edge a->b keeps the outer face on its left: wall faces outward across the gap
    const a = verts[e.a], b = verts[e.b];
    // the wall follows the boundary triangle's own face normal: blended vertex normals at a lip (e.g. a wheel
    // arch) can point inward and would push the return wall outside the body
    const [p0, p1, p2] = [idx[e.t], idx[e.t + 1], idx[e.t + 2]].map((i) => verts[i].p);
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], w = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    let fn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const fl = Math.hypot(...fn) || 1; fn = fn.map((c) => c / fl);
    if (fn[0] * a.n[0] + fn[1] * a.n[1] + fn[2] * a.n[2] < 0) fn = fn.map((c) => -c);
    if (axis_y !== null) { // a return flange always heads into the body: toward the vehicle's centre axis (Y = axis_y, Z = 0)
      const tx = [0, axis_y - a.p[1], -a.p[2]], tl = Math.hypot(...tx) || 1;
      if (-(fn[0] * tx[0] + fn[1] * tx[1] + fn[2] * tx[2]) / tl < 0.05) fn = tx.map((c) => -c / tl);
    }
    const offF = (v) => [v.p[0] - fn[0] * depth, v.p[1] - fn[1] * depth, v.p[2] - fn[2] * depth];
    const a0 = a.p, b0 = b.p, a1 = offF(a), b1 = offF(b);
    wall.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
  }
  if (inner_band > 0 && boundary.length) {
    const bset = new Set(boundary.flatMap((e) => [e.a, e.b]));
    const bpts = [...bset].map((i) => verts[i].p);
    const dist = verts.map((v) => { let m = Infinity; for (const q of bpts) { const d = (v.p[0] - q[0]) ** 2 + (v.p[1] - q[1]) ** 2 + (v.p[2] - q[2]) ** 2; if (d < m) m = d; } return Math.sqrt(m); });
    for (let t = 0; t < idx.length; t += 3) {
      const ia = idx[t], ib = idx[t + 1], ic = idx[t + 2];
      if (Math.min(dist[ia], dist[ib], dist[ic]) > inner_band) continue;
      inner.push(...off(verts[ia], depth), ...off(verts[ic], depth), ...off(verts[ib], depth));
    }
  }
  return { back, wall, inner, boundaryEdges: boundary.length };
}
