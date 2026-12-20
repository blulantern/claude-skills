// Procedural badges: roundels, wordmarks, model letters and stripes built from spec data (spec.badge_designs),
// with no image files. A design is a list of elements drawn in a flat badge-local frame:
//   x = reading direction, y = badge up, z = out of the surface (mm). Element xy values are drawn at the design's
//   `size_ref_mm` and scaled to the part's `size_mm`; z values (relief heights) are not scaled.
// Element types:
//   lathe    { profile: [[r, z], ...], segments }       revolved section (rims, bevels, discs). Walk the profile with the
//                                                       solid on the RIGHT (e.g. inner wall up, across the top, outer wall down).
//   sectors  { r_in, r_out, angles_deg: [[a0, a1], ...], gap, z: [z0, z1] }   pie/annulus sectors (roundel quarters)
//   polygon  { points: [[x, y], ...], z }               flat plate (simple polygon)
//   path     { points, closed, stroke, z }              stroked centre-line (rules, frames, etched outlines)
//   text     { text, cap_height, stroke, x_scale, z, tracking, layout: { arc: { radius, center_deg, step_deg } |
//              line: { center: [x, y], align, slant_deg } }, outline: { stroke_add, z, material } }
// Every element carries `name` and `material`. Badge geometry is returned per element in the local frame; the
// caller maps it onto a surface (conformBadge) or a rigid frame (frameBadge).
import { THREE, finalizeGeometry } from './geom.mjs';
import { GLYPHS } from './badge-font.mjs';

const DEG = Math.PI / 180;

// ---- 2D helpers ----------------------------------------------------------------------------------------------
const area2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const ccwTri = (a, b, c) => (area2(a, b, c) >= 0 ? [a, b, c] : [a, c, b]);

// Stroke a polyline into a ribbon of 2D triangles (mitred joins, bevelled beyond `miterLimit`, butt caps).
export function strokeRibbon(points, halfWidth, closed = false, miterLimit = 2.2) {
  const pts = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 1e-6);
  if (closed && pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1e-6) pts.pop();
  const n = pts.length;
  if (n < 2) return [];
  const segN = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [-dy / l, dx / l]; };
  const L = [], R = []; // per vertex: list of left / right offset points (1, or 2 at a bevel)
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const hasPrev = closed || i > 0, hasNext = closed || i < n - 1;
    const nPrev = hasPrev ? segN(pts[(i - 1 + n) % n], p) : null, nNext = hasNext ? segN(p, pts[(i + 1) % n]) : null;
    if (!nPrev || !nNext) { const m = nPrev ?? nNext; L.push([[p[0] + m[0] * halfWidth, p[1] + m[1] * halfWidth]]); R.push([[p[0] - m[0] * halfWidth, p[1] - m[1] * halfWidth]]); continue; }
    let mx = nPrev[0] + nNext[0], my = nPrev[1] + nNext[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) { mx = nPrev[0]; my = nPrev[1]; } else { mx /= ml; my /= ml; }
    const cosHalf = mx * nPrev[0] + my * nPrev[1];
    const len = halfWidth / Math.max(cosHalf, 1 / miterLimit);
    const turnLeft = nPrev[0] * nNext[1] - nPrev[1] * nNext[0] > 0; // > 0: the polyline turns left; the right side is outer
    const inner = (s) => [p[0] + s * mx * len, p[1] + s * my * len];
    if (1 / Math.max(cosHalf, 1e-6) <= miterLimit) { L.push([inner(1)]); R.push([inner(-1)]); continue; }
    const bev = (s) => [[p[0] + s * nPrev[0] * halfWidth, p[1] + s * nPrev[1] * halfWidth], [p[0] + s * nNext[0] * halfWidth, p[1] + s * nNext[1] * halfWidth]];
    if (turnLeft) { L.push([inner(1)]); R.push(bev(-1)); } else { L.push(bev(1)); R.push([inner(-1)]); }
  }
  const tris = [];
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % n;
    const a = L[i].at(-1), b = L[j][0], c = R[j][0], d = R[i].at(-1);
    tris.push(ccwTri(a, b, c), ccwTri(a, c, d));
  }
  for (let i = 0; i < n; i++) { // bevel wedges
    if (!closed && (i === 0 || i === n - 1)) continue;
    if (L[i].length === 2) tris.push(ccwTri(L[i][0], L[i][1], R[i][0]));
    if (R[i].length === 2) tris.push(ccwTri(R[i][0], R[i][1], L[i][0]));
  }
  return tris;
}

// Extrude a set of CCW 2D triangles between z0 and z1: top face (+z) and side walls on the boundary edges.
// No bottom face: badges sit on (or slightly inside) a surface. Returns a flat [x,y,z,...] triangle array.
export function extrude2D(tris, z0, z1) {
  const out = [];
  const key = (p) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`;
  const edges = new Map();
  for (const t of tris) {
    const [a, b, c] = area2(...t) >= 0 ? t : [t[0], t[2], t[1]];
    if (Math.abs(area2(a, b, c)) < 1e-10) continue;
    out.push(a[0], a[1], z1, b[0], b[1], z1, c[0], c[1], z1);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const kf = `${key(p)}|${key(q)}`, kr = `${key(q)}|${key(p)}`;
      if (edges.has(kr)) edges.delete(kr); else edges.set(kf, [p, q]);
    }
  }
  if (z1 - z0 > 1e-6) for (const [p, q] of edges.values()) out.push(p[0], p[1], z0, q[0], q[1], z0, q[0], q[1], z1, p[0], p[1], z0, q[0], q[1], z1, p[0], p[1], z1);
  return out;
}

function polygonTris(points) {
  const contour = points.map(([x, y]) => new THREE.Vector2(x, y));
  if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  return THREE.ShapeUtils.triangulateShape(contour, []).map(([a, b, c]) => [a, b, c].map((i) => [contour[i].x, contour[i].y]));
}

function sectorTris(rIn, rOut, a0, a1, gap) {
  // shrink the sector so that each straight edge sits gap/2 off its ray (constant-width divider lines)
  const off = (r) => (r > 1e-6 ? Math.asin(Math.min(1, gap / 2 / r)) / DEG : 0);
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 4));
  const ring = (r) => { const d = off(r); return Array.from({ length: n + 1 }, (_, k) => { const a = (a0 + d + ((a1 - a0 - 2 * d) * k) / n) * DEG; return [r * Math.cos(a), r * Math.sin(a)]; }); };
  const outer = ring(rOut);
  if (rIn <= 1e-6) {
    const mid = ((a0 + a1) / 2) * DEG, h = gap / 2 / Math.sin(((a1 - a0) / 2) * DEG);
    const apex = [h * Math.cos(mid), h * Math.sin(mid)];
    const tris = [];
    for (let k = 0; k < n; k++) tris.push(ccwTri(apex, outer[k], outer[k + 1]));
    return tris;
  }
  const inner = ring(rIn), tris = [];
  for (let k = 0; k < n; k++) tris.push(ccwTri(inner[k], outer[k], outer[k + 1]), ccwTri(inner[k], outer[k + 1], inner[k + 1]));
  return tris;
}

function latheTris(profile, segments) {
  const out = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, z0] = profile[i], [r1, z1] = profile[i + 1];
    const nr = -(z1 - z0), nz = r1 - r0; // outward = left of the walking direction (solid on the right)
    for (let k = 0; k < segments; k++) {
      const a = (k / segments) * Math.PI * 2, b = ((k + 1) / segments) * Math.PI * 2;
      const P = (r, z, t) => [r * Math.cos(t), r * Math.sin(t), z];
      const q = [P(r0, z0, a), P(r1, z1, a), P(r1, z1, b), P(r0, z0, b)];
      const mid = (a + b) / 2, want = [nr * Math.cos(mid), nr * Math.sin(mid), nz];
      for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
        const u = t[1].map((v, j) => v - t[0][j]), w = t[2].map((v, j) => v - t[0][j]);
        const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const tt = c[0] * want[0] + c[1] * want[1] + c[2] * want[2] >= 0 ? t : [t[0], t[2], t[1]];
        for (const p of tt) out.push(...p);
      }
    }
  }
  return out;
}

const extendEnd = (pts, i, j, d) => { const dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1], l = Math.hypot(dx, dy) || 1; pts[i] = [pts[i][0] + (dx / l) * d, pts[i][1] + (dy / l) * d]; };

// Stroked glyphs of a text element, as 2D triangles (badge frame, already scaled).
function textTris(el, s, extraHalfWidth = 0) {
  const H = el.cap_height * s, S = el.stroke * s, k = H - S, hw = S / 2 + extraHalfWidth * s, sx = el.x_scale ?? 1; // x_scale: extended letterforms
  const track = (el.tracking ?? 0.15) * H;
  const glyphs = [...el.text].map((ch) => { const g = GLYPHS[ch]; if (!g) throw new Error(`badge text: no glyph for '${ch}'`); return g; });
  const adv = glyphs.map((g) => g.w * k * sx + S);
  const tris = [];
  const put = (g, place) => {
    for (const st of g.strokes) {
      const pts = st.points.map(([x, y]) => [x * k * sx + S / 2, y * k + S / 2]);
      if (st.square || st.square_start) extendEnd(pts, 0, 1, S / 2); // square caps close the corners at stroke junctions
      if (st.square) extendEnd(pts, pts.length - 1, pts.length - 2, S / 2);
      for (const t of strokeRibbon(pts.map(place), hw, st.closed)) tris.push(t);
    }
  };
  if (el.layout?.arc) {
    const { radius, center_deg: c = 90, step_deg: step } = el.layout.arc;
    const R = radius * s; // baseline radius: the letters' feet sit on it, their tops point outward
    glyphs.forEach((g, i) => {
      const ang = (c - (i - (glyphs.length - 1) / 2) * step) * DEG;
      const up = [Math.cos(ang), Math.sin(ang)], right = [Math.sin(ang), -Math.cos(ang)];
      const x0 = -adv[i] / 2;
      put(g, ([x, y]) => [up[0] * R + right[0] * (x + x0) + up[0] * y, up[1] * R + right[1] * (x + x0) + up[1] * y]);
    });
  } else {
    const ln = el.layout?.line ?? {};
    const total = adv.reduce((a, b) => a + b, 0) + track * (glyphs.length - 1);
    const [cx, cy] = (ln.center ?? [0, 0]).map((v) => v * s);
    const align = ln.align ?? 'center';
    let x = cx - (align === 'center' ? total / 2 : align === 'right' ? total : 0);
    const sl = Math.tan((ln.slant_deg ?? 0) * DEG);
    glyphs.forEach((g, i) => { const x0 = x; put(g, ([gx, gy]) => [x0 + gx + (gy - H / 2) * sl, cy - H / 2 + gy]); x += adv[i] + track; });
  }
  return tris;
}

const zr = (el, def = [0, 1]) => el.z ?? def;

// Build every element of a design in the badge-local frame. Returns [{ name, material, positions }] (flat triangle
// arrays, outward-facing in a right-handed x/y/z frame).
export function buildBadgeLocal(design, sizeMm) {
  const s = sizeMm / (design.size_ref_mm ?? sizeMm);
  const out = [];
  for (const el of design.elements) {
    let pos;
    if (el.type === 'lathe') pos = latheTris(el.profile.map(([r, z]) => [r * s, z]), el.segments ?? design.segments ?? 96);
    else if (el.type === 'sectors') { const tris = []; for (const [a0, a1] of el.angles_deg) tris.push(...sectorTris((el.r_in ?? 0) * s, el.r_out * s, a0, a1, (el.gap ?? 0) * s)); const [z0, z1] = zr(el); pos = extrude2D(tris, z0, z1); }
    else if (el.type === 'polygon') { const [z0, z1] = zr(el); pos = extrude2D(polygonTris(el.points.map(([x, y]) => [x * s, y * s])), z0, z1); }
    else if (el.type === 'path') { const [z0, z1] = zr(el); pos = extrude2D(strokeRibbon(el.points.map(([x, y]) => [x * s, y * s]), (el.stroke * s) / 2, !!el.closed), z0, z1); }
    else if (el.type === 'text') {
      if (el.outline) { const [oz0, oz1] = el.outline.z ?? zr(el); out.push({ name: `${el.name}-outline`, material: el.outline.material, positions: extrude2D(textTris(el, s, el.outline.stroke_add / 2), oz0, oz1), crease: el.crease_deg }); }
      const [z0, z1] = zr(el); pos = extrude2D(textTris(el, s), z0, z1);
    } else throw new Error(`badge element type '${el.type}' unknown`);
    out.push({ name: el.name, material: el.material, positions: pos, crease: el.crease_deg });
  }
  if (design.dome_mm) { // gentle crown over the whole badge (cap and hub roundels)
    const R = ((design.size_ref_mm ?? sizeMm) * s) / 2;
    for (const o of out) for (let i = 0; i < o.positions.length; i += 3) { const r = Math.hypot(o.positions[i], o.positions[i + 1]); o.positions[i + 2] += design.dome_mm * Math.max(0, 1 - (r / R) ** 2); }
  }
  return out;
}

// Split triangles until no edge is longer than maxEdge (so a conformed badge follows the surface curvature).
export function subdivide(positions, maxEdge) {
  const out = [];
  const stack = [];
  for (let t = 0; t < positions.length; t += 9) stack.push(positions.slice(t, t + 9));
  while (stack.length) {
    const t = stack.pop();
    const P = [t.slice(0, 3), t.slice(3, 6), t.slice(6, 9)];
    const e = [0, 1, 2].map((i) => Math.hypot(...P[(i + 1) % 3].map((v, k) => v - P[i][k])));
    const i = e.indexOf(Math.max(...e));
    if (e[i] <= maxEdge) { out.push(...t); continue; }
    const a = P[i], b = P[(i + 1) % 3], c = P[(i + 2) % 3], m = a.map((v, k) => (v + b[k]) / 2);
    stack.push([...a, ...m, ...c], [...m, ...b, ...c]);
  }
  return out;
}

// The spec frame is mirrored (x fwd, y up, z LEFT; export swaps axes), so a badge that must read correctly in the
// GLB is laid out with right = N x U in spec coordinates, and its triangles are re-wound (local frame det = -1).
export const SPEC_FRAME_MIRRORED = true;

export function badgeAxes(N, upHint) {
  const n = new THREE.Vector3(...N).normalize();
  let u = new THREE.Vector3(...upHint);
  u.addScaledVector(n, -u.dot(n));
  if (u.lengthSq() < 1e-8) throw new Error('badge: up hint is parallel to the surface normal');
  u.normalize();
  const r = SPEC_FRAME_MIRRORED ? new THREE.Vector3().crossVectors(n, u) : new THREE.Vector3().crossVectors(u, n);
  return { R: r.toArray(), U: u.toArray(), N: n.toArray() };
}

// Map local badge triangles into the target frame: P = P0 + x R + y U + (h(x, y) + offset + z) N.
// `height(x, y)` is the surface's rise above the tangent plane (0 for a rigid mount).
export function mapBadge(local, { P0, R, U, N }, { offset = 0, height = () => 0, maxEdge = 0 } = {}) {
  const det = R[0] * (U[1] * N[2] - U[2] * N[1]) - R[1] * (U[0] * N[2] - U[2] * N[0]) + R[2] * (U[0] * N[1] - U[1] * N[0]);
  return local.map((o) => {
    const src = maxEdge > 0 ? subdivide(o.positions, maxEdge) : o.positions;
    const out = new Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      const x = src[i], y = src[i + 1], z = src[i + 2], d = height(x, y) + offset + z;
      for (let k = 0; k < 3; k++) out[i + k] = P0[k] + x * R[k] + y * U[k] + d * N[k];
    }
    if (det < 0) for (let t = 0; t < out.length; t += 9) for (let k = 0; k < 3; k++) { const s = out[t + 3 + k]; out[t + 3 + k] = out[t + 6 + k]; out[t + 6 + k] = s; }
    return { ...o, positions: out };
  });
}

// Bilinear height field sampled on a regular grid (NaN samples take the nearest valid value, or 0).
export function heightGrid(half, step, sample) {
  const n = Math.max(2, Math.ceil((2 * half) / step) + 1), st = (2 * half) / (n - 1);
  const h = new Float64Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = sample(-half + i * st, -half + j * st);
  const valid = []; for (let k = 0; k < h.length; k++) if (Number.isFinite(h[k])) valid.push(k);
  for (let k = 0; k < h.length; k++) if (!Number.isFinite(h[k])) {
    let best = 0, bd = Infinity; const ki = k % n, kj = Math.floor(k / n);
    for (const v of valid) { const d = (v % n - ki) ** 2 + (Math.floor(v / n) - kj) ** 2; if (d < bd) { bd = d; best = h[v]; } }
    h[k] = valid.length ? best : 0;
  }
  return (x, y) => {
    const fx = Math.min(n - 1.000001, Math.max(0, (x + half) / st)), fy = Math.min(n - 1.000001, Math.max(0, (y + half) / st));
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    const v = (a, b) => h[b * n + a];
    return (v(i, j) * (1 - tx) + v(i + 1, j) * tx) * (1 - ty) + (v(i, j + 1) * (1 - tx) + v(i + 1, j + 1) * tx) * ty;
  };
}

// Local extent (max |x|, |y|) of a built badge, for sampling the surface under it.
export function badgeHalfExtent(local) {
  let m = 0;
  for (const o of local) for (let i = 0; i < o.positions.length; i += 3) m = Math.max(m, Math.abs(o.positions[i]), Math.abs(o.positions[i + 1]));
  return m;
}

export function badgeMeshes(mapped, creaseDeg = 30) {
  return mapped.filter((o) => o.positions.length).map((o) => ({ name: o.name, material: o.material, geometry: finalizeGeometry(o.positions, { creaseDeg: o.crease ?? creaseDeg, minArea: 1e-4 }) }));
}
