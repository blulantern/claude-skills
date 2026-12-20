// Generic part builders. Each builder(part, ctx) returns a THREE.Object3D in the spec frame (mm).
// Geometry is positioned absolutely unless the part's `transform` says otherwise.
// Builders read only part.construction.params and spec-derived context; no vehicle numbers here.
import { THREE, toCreasedNormals, solidifyPanel, finalizeGeometry, mergeGeometries, sweep, rect, ribbon, capConcave, capPolygon, gridToZones, pointInPolygon, interp, smoothPolyline, boxUV } from './geom.mjs';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { surfaceHit, shellNormalField, refineSoups } from './body-shell.mjs';
import { runScad } from './scad.mjs';
import { buildBadgeLocal, badgeAxes, mapBadge, heightGrid, badgeHalfExtent, badgeMeshes } from './badges.mjs';

const deg = Math.PI / 180;
const V = (a) => new THREE.Vector3(...a);

// A mesh whose material is resolved later by assembly (slot = material id).
export function meshOf(geometry, materialId, name) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: materialId }));
  m.userData.materialId = materialId;
  if (name) m.name = name;
  return m;
}

// ----------------------------------------------------------------------------------------------
// view coordinate helpers: convert a 2D view point to a ray (origin, dir) in the spec frame
function viewRay(ctx, view, [a, b], side = 1) {
  const s = ctx.spec.body_shell.seams;
  if (view === 'side') return { o: [ctx.bpx.mapU(a), b, 4000 * side], d: [0, 0, -side] };
  if (view === 'top') return { o: [ctx.bpx.mapU(ctx.bpx.topU(a)), 4000, b * side], d: [0, -1, 0] };
  if (view === 'front') return { o: [4000, b * (s.front_v_scale ?? 1), a * side], d: [-1, 0, 0] };
  if (view === 'rear') return { o: [-9000, b * (s.rear_v_scale ?? 1), a * side], d: [1, 0, 0] };
  throw new Error(`unknown view ${view}`);
}

function outlineFromParams(p) {
  if (p.outline) return p.smooth ? smoothPolyline(p.outline, p.smooth, true).slice(0, -1) : p.outline;
  const [cx, cy] = p.center, [w, h] = p.size, n = p.segments ?? 32;
  if (p.shape === 'rect') return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
  if (p.shape === 'stadium') { // rounded rectangle with full radius on the short side
    const r = Math.min(w, h) / 2, pts = [];
    const vertical = h > w;
    const c1 = vertical ? [cx, cy + h / 2 - r] : [cx + w / 2 - r, cy], c2 = vertical ? [cx, cy - h / 2 + r] : [cx - w / 2 + r, cy];
    const a0 = vertical ? 0 : -Math.PI / 2;
    for (let k = 0; k <= n / 2; k++) { const a = a0 + (k / (n / 2)) * Math.PI; pts.push([c1[0] + r * Math.cos(a), c1[1] + r * Math.sin(a)]); }
    for (let k = 0; k <= n / 2; k++) { const a = a0 + Math.PI + (k / (n / 2)) * Math.PI; pts.push([c2[0] + r * Math.cos(a), c2[1] + r * Math.sin(a)]); }
    return pts;
  }
  // ellipse / circle
  return Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return [cx + (w / 2) * Math.cos(a), cy + (h / 2) * Math.sin(a)]; });
}

// Project a closed 2D outline from a view onto the body and build a raised (or recessed) solid that
// follows the surface. Returns positions array; layers allow lens + emitter + housing stacks.
function projectedSolid(ctx, view, outline, { depth = 5, sink = 3, side = 1, inset = 0, maxDepth: md, hole = null, offsetView = false, strip = 0 } = {}) {
  // offsetView: depth/sink are measured along the view axis (outward) instead of the surface normal, so stacked
  // layers stay parallel to the projected outline (lamp internals seen through a lens, pockets with walls along X)
  const vdir = offsetView ? V(viewRay(ctx, view, [0, 0], side).d).multiplyScalar(-1) : null;
  const nOf = (h) => (vdir ? vdir.clone() : V(h.normal));
  // optional inset: shrink outline towards centroid
  const c = outline.reduce((a, p) => [a[0] + p[0] / outline.length, a[1] + p[1] / outline.length], [0, 0]);
  const ol = inset ? outline.map(([x, y]) => { const dx = x - c[0], dy = y - c[1], l = Math.hypot(dx, dy) || 1; return [x - (dx / l) * inset, y - (dy / l) * inset]; }) : outline;
  // strip (mm, ring layers only): the ring face is a band of quads between the outer outline and the hole, both
  // resampled every `strip` mm, instead of a grid snapped onto the outlines. Thin rings along curved or diagonal
  // outlines (kidney frames, light guides, lamp surrounds) then have smooth edges instead of a sawtooth.
  const useStrip = !!(hole && strip > 0);
  let ringO = null, ringH = null;
  if (useStrip) {
    ringO = resampleClosed(ol, Math.max(12, Math.ceil(perimeter(ol) / strip)));
    let hh = hole.slice(); if (Math.sign(signedArea(hh)) !== Math.sign(signedArea(ol))) hh.reverse();
    ringH = resampleClosed(hh, ringO.length);
    // align the hole's start with the outer start (nearest point), so the quads run straight across the band
    let k0 = 0, bd = Infinity;
    ringH.forEach((q, k) => { const d = Math.hypot(q[0] - ringO[0][0], q[1] - ringO[0][1]); if (d < bd) { bd = d; k0 = k; } });
    ringH = ringH.slice(k0).concat(ringH.slice(0, k0));
  }
  // densify edges so the base follows curvature
  const dense = [];
  if (useStrip) for (const q of ringO) dense.push(q);
  else for (let i = 0; i < ol.length; i++) {
    const a = ol[i], b = ol[(i + 1) % ol.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20));
    for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  // ignore hits on surfaces far behind the view's outermost surface (e.g. a rear-view ray that passes
  // under the bumper and lands on a wheel well); such a feature is outside the modelled skin
  const ext = ctx.shellExtent;
  const depthOf = (pt) => view === 'front' ? ext.max.x - pt[0] : view === 'rear' ? pt[0] - ext.min.x : view === 'top' ? ext.max.y - pt[1] : ext.max.z - Math.abs(pt[2]);
  const maxDepth = md ?? ctx.featureMaxDepth ?? 450;
  const hitAt = (p) => { const r = viewRay(ctx, view, p, side); const h = surfaceHit(ctx, r.o, r.d); return h && depthOf(h.point) <= maxDepth ? h : null; };
  const hits = dense.map(hitAt);
  if (hits.some((h) => !h)) {
    // fall back to the nearest valid hit for misses (outline overhanging the silhouette)
    const valid = hits.filter(Boolean);
    if (!valid.length) { ctx.log?.(`  warning: feature outline in ${view} view does not land on the body; skipped`); return []; }
    for (let i = 0; i < hits.length; i++) if (!hits[i]) hits[i] = valid[0];
  }
  // average normal for extrusion direction
  const N = hits.reduce((a, h) => a.add(nOf(h)), new THREE.Vector3()).normalize();
  const top = hits.map((h) => V(h.point).addScaledVector(nOf(h), depth));
  const base = hits.map((h) => V(h.point).addScaledVector(nOf(h), -sink));
  // front face: a grid over the outline (vertices outside snapped onto the outline), every vertex
  // raycast onto the body so the face follows surface curvature instead of spanning it flat
  const pos = [];
  const xs = ol.map((p) => p[0]), ys = ol.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let step = Math.min(16, Math.max(3, Math.min(x1 - x0, y1 - y0) / 9));
  if (hole) { // thin rings need a fine grid or their edges stair-step
    const hx = hole.map((p) => p[0]), hy = hole.map((p) => p[1]);
    const ring = Math.min(Math.min(...hx) - x0, x1 - Math.max(...hx), Math.min(...hy) - y0, y1 - Math.max(...hy));
    step = Math.max(1.2, Math.min(step, ring / 3));
  }
  const nx = Math.ceil((x1 - x0) / step), ny = Math.ceil((y1 - y0) / step);
  const inFace = (p) => pointInPolygon(p, ol) && !(hole && pointInPolygon(p, hole));
  const snap = (p) => {
    if (inFace(p)) return p;
    let best = null, bd = Infinity;
    for (const poly of hole ? [ol, hole] : [ol]) for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
      const q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  };
  const vcache = new Map();
  const lift = (i, j) => {
    const k = i * (ny + 1) + j;
    if (!vcache.has(k)) {
      const p2 = snap([x0 + ((x1 - x0) * i) / nx, y0 + ((y1 - y0) * j) / ny]);
      const h = hitAt(p2);
      vcache.set(k, h ? V(h.point).addScaledVector(nOf(h), depth) : null);
    }
    return vcache.get(k);
  };
  // depth-discontinuity rejection: a grid cell whose corner rays land on different surfaces (a lamp outline crossing a lip or
  // a wrap-around corner) spans the gap with long slivers - the crumpled shards at the light-strip ends (sweep 64)
  const maxEdge = step * 4 + 25;
  const pushTri = (p, q, r) => {
    if (p.distanceTo(q) > maxEdge || q.distanceTo(r) > maxEdge || r.distanceTo(p) > maxEdge) return;
    const n = q.clone().sub(p).cross(r.clone().sub(p));
    if (n.dot(N) >= 0) pos.push(...p.toArray(), ...q.toArray(), ...r.toArray());
    else pos.push(...p.toArray(), ...r.toArray(), ...q.toArray());
  };
  // boundary cells are clipped exactly against the outline (no stair-stepped edges); ring layers (hole)
  // keep the snapped grid, which is already fine for thin rings
  const liftPt = (q) => { const h = hitAt(q); return h ? V(h.point).addScaledVector(nOf(h), depth) : null; };
  if (useStrip) { // band of quads across the ring: outer (t 0) -> hole (t 1), 3 rows so the face follows the surface
    const T = [0, 0.5, 1], n = ringO.length;
    const rows = T.map((t) => ringO.map((o, k) => liftPt([o[0] + (ringH[k][0] - o[0]) * t, o[1] + (ringH[k][1] - o[1]) * t])));
    for (let r = 0; r < T.length - 1; r++) for (let k = 0; k < n; k++) {
      const a = rows[r][k], b = rows[r][(k + 1) % n], cc = rows[r + 1][(k + 1) % n], d = rows[r + 1][k];
      if (!a || !b || !cc || !d) continue;
      pushTri(a, b, cc); pushTri(a, cc, d);
    }
  }
  for (let i = 0; i < (useStrip ? 0 : nx); i++) for (let j = 0; j < ny; j++) {
    const cx0 = x0 + ((x1 - x0) * i) / nx, cx1 = x0 + ((x1 - x0) * (i + 1)) / nx, cy0 = y0 + ((y1 - y0) * j) / ny, cy1 = y0 + ((y1 - y0) * (j + 1)) / ny;
    const corners = [[cx0, cy0], [cx1, cy0], [cx1, cy1], [cx0, cy1]];
    const full = corners.every((q) => inFace(q)) && !ol.some(([x, y]) => x > cx0 && x < cx1 && y > cy0 && y < cy1);
    if (full || hole) {
      if (!full && !inFace([(cx0 + cx1) / 2, (cy0 + cy1) / 2])) continue;
      const a = lift(i, j), b = lift(i + 1, j), cc = lift(i + 1, j + 1), d = lift(i, j + 1);
      if (!a || !b || !cc || !d) continue;
      pushTri(a, b, cc); pushTri(a, cc, d);
      continue;
    }
    const piece = clipConvex(ol, corners);
    if (piece.length < 3) continue;
    const pc = piece.reduce((acc, q) => [acc[0] + q[0] / piece.length, acc[1] + q[1] / piece.length], [0, 0]);
    const C = liftPt(pc); if (!C) continue;
    const L = piece.map(liftPt);
    for (let k = 0; k < L.length; k++) { const A = L[k], B = L[(k + 1) % L.length]; if (A && B && (piece[k][0] !== piece[(k + 1) % L.length][0] || piece[k][1] !== piece[(k + 1) % L.length][1])) pushTri(C, A, B); }
  }
  // side walls
  const walls = [];
  for (let i = 0; i < dense.length; i++) {
    const j = (i + 1) % dense.length;
    if (top[i].distanceTo(top[j]) > 80 + 4 * Math.hypot(dense[j][0] - dense[i][0], dense[j][1] - dense[i][1])) continue;   // same rejection for walls
    walls.push(...base[i].toArray(), ...base[j].toArray(), ...top[j].toArray(), ...base[i].toArray(), ...top[j].toArray(), ...top[i].toArray());
  }
  // orient walls outward (away from centroid)
  const cen = top.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / top.length);
  for (let t = 0; t < walls.length; t += 9) {
    const a = V(walls.slice(t, t + 3)), b = V(walls.slice(t + 3, t + 6)), cc = V(walls.slice(t + 6, t + 9));
    const n = b.clone().sub(a).cross(cc.clone().sub(a));
    if (n.dot(a.clone().sub(cen)) < 0) for (let k = 0; k < 3; k++) { const s = walls[t + 3 + k]; walls[t + 3 + k] = walls[t + 6 + k]; walls[t + 6 + k] = s; }
  }
  if (hole) {
    // inner wall of a ring (bezels): from the surface up to `depth`, facing the hole centre
    const hd = [];
    if (useStrip) for (const q of ringH) hd.push(q);
    else for (let i = 0; i < hole.length; i++) { const a = hole[i], b = hole[(i + 1) % hole.length]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10)); for (let k = 0; k < n; k++) hd.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
    const hh = hd.map(hitAt);
    if (hh.every(Boolean)) {
      const ht = hh.map((h) => V(h.point).addScaledVector(nOf(h), depth)), hb = hh.map((h) => V(h.point).addScaledVector(nOf(h), -sink));
      const hc = ht.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / ht.length);
      for (let i = 0; i < hd.length; i++) {
        const j = (i + 1) % hd.length;
        for (const [p, q, r] of [[hb[i], hb[j], ht[j]], [hb[i], ht[j], ht[i]]]) {
          const n = q.clone().sub(p).cross(r.clone().sub(p));
          if (n.dot(hc.clone().sub(p)) >= 0) walls.push(...p.toArray(), ...q.toArray(), ...r.toArray());
          else walls.push(...p.toArray(), ...r.toArray(), ...q.toArray());
        }
      }
    }
  }
  for (let i = 0; i < walls.length; i++) pos.push(walls[i]);
  return pos;
}


// ---- 2D outline helpers (view coordinates) --------------------------------------------------------
const signedArea = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; } return a / 2; };
const perimeter = (p) => { let l = 0; for (let i = 0; i < p.length; i++) l += Math.hypot(p[(i + 1) % p.length][0] - p[i][0], p[(i + 1) % p.length][1] - p[i][1]); return l; };
// n points evenly spaced by arc length round a closed outline (starting at its first vertex)
export function resampleClosed(p, n) {
  const L = perimeter(p), out = [];
  let i = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const s = (k / n) * L;
    for (;;) { const a = p[i % p.length], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc + l >= s || i > 4 * p.length) { const t = l ? (s - acc) / l : 0; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); break; } acc += l; i++; }
  }
  return out;
}
// Chaikin corner cutting (closed outline), `iterations` rounds: rounds polygon corners of traced outlines (kidney frames)
export function chaikinClosed(p, iterations = 0) {
  let q = p;
  for (let it = 0; it < iterations; it++) { const r = []; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; r.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); } q = r; }
  return q;
}
// grow (d > 0) or shrink (d < 0) a closed outline along its vertex normals (miter-limited)
export function offsetOutline(poly, d) {
  if (!d) return poly;
  const s = Math.sign(signedArea(poly)) || 1, n = poly.length;
  return poly.map((b, i) => {
    const a = poly[(i - 1 + n) % n], c = poly[(i + 1) % n];
    const e1 = [b[0] - a[0], b[1] - a[1]], e2 = [c[0] - b[0], c[1] - b[1]];
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    const n1 = [(e1[1] / l1) * s, (-e1[0] / l1) * s], n2 = [(e2[1] / l2) * s, (-e2[0] / l2) * s];
    const m = [n1[0] + n2[0], n1[1] + n2[1]], lm = Math.hypot(...m) || 1;
    const cos = (m[0] * n1[0] + m[1] * n1[1]) / lm;
    const k = d / Math.max(0.35, cos);
    return [b[0] + (m[0] / lm) * k, b[1] + (m[1] / lm) * k];
  });
}
// clip a polygon by a convex polygon (Sutherland-Hodgman)
export function clipConvex(subject, clip) {
  const s = Math.sign(signedArea(clip)) || 1;
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const side = (p) => s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const inp = out; out = [];
    for (let k = 0; k < inp.length; k++) {
      const p = inp[k], q = inp[(k + 1) % inp.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
  }
  return out;
}
// inside_skin { clearance (mm, default 15), side (default true), top (default true) }: hidden structure (body-in-white
// pillars, roof rails, bows) is kept that far inside the outer skin at build time, so it can never poke through the
// paint whatever the skin does. Skin = first shell hit from outside: along -/+z at the point's height (side) and
// straight down at its (X, z) (top). Pushes are smoothed along the path and re-checked, so the tube stays fair.
function keepInsideSkin(ctx, path, p) {
  const o = p.inside_skin === true ? {} : p.inside_skin;
  const m = Math.max(...p.section) / 2 + (o.clearance ?? 15);
  const hit = (origin, dir) => surfaceHit(ctx, origin, dir)?.point ?? null;
  let pts = path.map((q) => q.slice());
  for (let pass = 0; pass < 3; pass++) {
    const d = pts.map(([x, y, z]) => {
      let dz = 0, dy = 0;
      const sg = z < 0 ? -1 : 1;
      if (o.side !== false && Math.abs(z) > 60) { const h = hit([x, y, sg * 4000], [0, 0, -sg]); if (h) dz = Math.min(0, Math.abs(h[2]) - m - Math.abs(z)); }
      if (o.top !== false) { const h = hit([x, 4000, z], [0, -1, 0]); if (h) dy = Math.min(0, h[1] - m - y); }
      return [dy, dz];
    });
    if (d.every(([a, b]) => a > -0.05 && b > -0.05)) break;
    // conservative smoothing: most-inward push in a +-2 window, then a 5-tap average
    const er = d.map((_, i) => [0, 1].map((k) => Math.min(...d.slice(Math.max(0, i - 2), i + 3).map((q) => q[k]))));
    const sm = er.map((_, i) => [0, 1].map((k) => { const w = er.slice(Math.max(0, i - 2), i + 3); return w.reduce((a, q) => a + q[k], 0) / w.length; }));
    pts = pts.map(([x, y, z], i) => [x, y + sm[i][0] * 1.15, z === 0 ? 0 : Math.sign(z) * (Math.abs(z) + sm[i][1] * 1.15)]);
  }
  return pts;
}
const mirrorOutline = (o) => o.map(([w, v]) => [-w, v]).reverse();

// ----------------------------------------------------------------------------------------------
// Ray caster for badge placement: the body skin, or the meshes of already-built parts (ctx.objects).
function badgeHitter(ctx, targets) {
  if (!targets) return (o, d) => surfaceHit(ctx, o, d);
  const meshes = [];
  for (const id of targets) {
    const node = ctx.objects?.get(id);
    if (!node) throw new Error(`badge target '${id}' is not built yet (list badges after their targets)`);
    node.updateWorldMatrix(true, true);
    node.traverse((o) => { if (o.isMesh) meshes.push(o); });
  }
  const rc = new THREE.Raycaster();
  return (o, d) => {
    rc.set(new THREE.Vector3(...o), new THREE.Vector3(...d).normalize());
    const h = rc.intersectObjects(meshes, false)[0];
    if (!h) return null;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    if (n.dot(rc.ray.direction) > 0) n.negate();
    return { point: h.point.toArray(), normal: n.toArray() };
  };
}

// ----------------------------------------------------------------------------------------------
// Shut-line roll-off (spec body_shell.seams.roll = { width_mm, depth_mm, fine_mm }): real panel gaps are rolled
// hems, not ink. Painted skin within width_mm of a projected panel gap (the seam ribbons, i.e. only real gaps kept by
// keep_near) is first refined to fine_mm and then pushed in along its normal by depth * (1 - d / width)^2, so each gap
// becomes a soft groove that catches shadow and a highlight on both panel edges; the dark seam ribbon follows it down.
// Opt-in per spec; a part can opt out with params.seam_roll: false. Applies to PAINT_BODY parts only.
function seamRoll(ctx, part) {
  const R = ctx.spec.body_shell?.seams?.roll;
  if (!R || part.construction.params.seam_roll === false || !String(part.material ?? '').startsWith('PAINT_BODY')) return null;
  const W = R.width_mm ?? 6, DEPTH = R.depth_mm ?? 2, FINE = R.fine_mm ?? 2, CELL = 10;
  if (!ctx.__seamIndex) { // centre-line segments of every seam ribbon quad, hashed on a 10 mm grid
    const segs = [], grid = new Map();
    const P = (a, i) => [a[i], a[i + 1], a[i + 2]], mid = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2];
    const same = (u, v) => u[0] === v[0] && u[1] === v[1] && u[2] === v[2];
    for (const arr of ctx.seams.values()) for (let t = 0; t + 17 < arr.length; t += 18) {
      const t1 = [P(arr, t), P(arr, t + 3), P(arr, t + 6)], t2 = [P(arr, t + 9), P(arr, t + 12), P(arr, t + 15)];
      const a = t1[0], b = t1.find((q) => !t2.some((r) => same(q, r))), d = t2.find((q) => !t1.some((r) => same(q, r)));
      const c = t1.find((q) => q !== a && q !== b);
      if (!b || !c || !d) continue;
      const s0 = mid(a, b), s1 = mid(c, d), si = segs.length; segs.push([s0, s1]);
      const lo = [0, 1, 2].map((k) => Math.floor((Math.min(s0[k], s1[k]) - W) / CELL)), hi = [0, 1, 2].map((k) => Math.floor((Math.max(s0[k], s1[k]) + W) / CELL));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = `${x},${y},${z}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(si); }
    }
    const dist = (q) => {
      const cand = grid.get(`${Math.floor(q[0] / CELL)},${Math.floor(q[1] / CELL)},${Math.floor(q[2] / CELL)}`);
      if (!cand) return Infinity;
      let best = Infinity;
      for (const si of cand) {
        const [a, b] = segs[si], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1] + (q[2] - a[2]) * ab[2]) / l2));
        const d = Math.hypot(q[0] - a[0] - ab[0] * t, q[1] - a[1] - ab[1] * t, q[2] - a[2] - ab[2] * t);
        if (d < best) best = d;
      }
      return best;
    };
    ctx.__seamIndex = { dist, n: segs.length };
  }
  const { dist } = ctx.__seamIndex;
  const prof = (d) => (d >= W ? 0 : DEPTH * (1 - d / W) ** 2);
  return {
    refine(pos) {
      const split = (a, b) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (l <= FINE) return false; return dist([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]) < W + l / 2; };
      return refineSoups([pos], split, () => true, 10)[0];
    },
    // displace along the vertex normals; recompute the normals of moved vertices from the displaced faces (skin only)
    apply(geo, renormal = true) {
      const pa = geo.getAttribute('position'), na = geo.getAttribute('normal'), moved = new Uint8Array(pa.count);
      for (let i = 0; i < pa.count; i++) {
        const q = [pa.getX(i), pa.getY(i), pa.getZ(i)], d = prof(dist(q));
        if (d <= 0) continue;
        pa.setXYZ(i, q[0] - na.getX(i) * d, q[1] - na.getY(i) * d, q[2] - na.getZ(i) * d); moved[i] = 1;
      }
      if (!renormal) return;
      const key = (i) => `${Math.round(pa.getX(i) * 50)},${Math.round(pa.getY(i) * 50)},${Math.round(pa.getZ(i) * 50)}`;
      const acc = new Map(), fn = [];
      const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
      for (let f = 0; f < pa.count / 3; f++) {
        if (!moved[f * 3] && !moved[f * 3 + 1] && !moved[f * 3 + 2]) { fn.push(null); continue; }
        A.fromBufferAttribute(pa, f * 3); B.fromBufferAttribute(pa, f * 3 + 1); C.fromBufferAttribute(pa, f * 3 + 2);
        const e1 = B.clone().sub(A), e2 = C.clone().sub(A), n = e1.clone().cross(e2);
        if (n.lengthSq() < 1e-12) { fn.push(null); continue; }
        n.normalize(); fn.push(n);
        const ang = [e1.angleTo(e2), B.clone().sub(A).negate().angleTo(C.clone().sub(B))]; ang.push(Math.PI - ang[0] - ang[1]);
        for (let k = 0; k < 3; k++) { const kk = key(f * 3 + k); const v = acc.get(kk) ?? [0, 0, 0]; v[0] += n.x * ang[k]; v[1] += n.y * ang[k]; v[2] += n.z * ang[k]; acc.set(kk, v); }
      }
      for (let i = 0; i < pa.count; i++) {
        if (!moved[i]) continue;
        const v = acc.get(key(i)); if (!v) continue;
        const l = Math.hypot(...v); if (!l) continue;
        const o = [na.getX(i), na.getY(i), na.getZ(i)];
        if ((v[0] * o[0] + v[1] * o[1] + v[2] * o[2]) / l < 0.3) continue; // keep real creases (e.g. the panel's own return edge)
        na.setXYZ(i, v[0] / l, v[1] / l, v[2] / l);
      }
      na.needsUpdate = true; pa.needsUpdate = true;
    },
  };
}


export const builders = {
  // A zone of the procedural body shell (+ the panel seams that landed on it).
  shell_zone(part, ctx) {
    const p = part.construction.params;
    const g = new THREE.Group();
    const roll = seamRoll(ctx, part);
    for (const zone of [].concat(p.zone)) {
      let pos = ctx.shell.zones.get(zone);
      if (!pos && p.optional) continue; // filler zones (e.g. body-side) may legitimately be empty
      if (!pos) throw new Error(`${part.id}: shell zone '${zone}' not found`);
      if (roll) pos = roll.refine(pos);
      const geo = finalizeGeometry(pos, { creaseDeg: p.crease_deg ?? 32 });
      if (p.smooth_with) { // shade continuously across neighbouring panels (separate parts, shared normals)
        const key = p.smooth_with.slice().sort().join('|') + `@${p.crease_deg ?? 32}`;
        ctx.__normalMaps ??= new Map();
        if (!ctx.__normalMaps.has(key)) {
          const all = [];
          for (const zz of p.smooth_with) { const a = ctx.shell.zones.get(zz); if (a) for (let i = 0; i < a.length; i++) all.push(a[i]); }
          const ng = finalizeGeometry(all, { creaseDeg: p.crease_deg ?? 32 });
          const np = ng.getAttribute('position'), nn = ng.getAttribute('normal'), m = new Map();
          for (let i = 0; i < np.count; i++) m.set(`${Math.round(np.getX(i) * 20)},${Math.round(np.getY(i) * 20)},${Math.round(np.getZ(i) * 20)}`, [nn.getX(i), nn.getY(i), nn.getZ(i)]);
          ctx.__normalMaps.set(key, m);
        }
        const m = ctx.__normalMaps.get(key), gp = geo.getAttribute('position'), gn = geo.getAttribute('normal');
        for (let i = 0; i < gp.count; i++) {
          const n = m.get(`${Math.round(gp.getX(i) * 20)},${Math.round(gp.getY(i) * 20)},${Math.round(gp.getZ(i) * 20)}`);
          if (n && n[0] * gn.getX(i) + n[1] * gn.getY(i) + n[2] * gn.getZ(i) > 0.5) gn.setXYZ(i, ...n);
        }
      }
      const FR = ctx.spec.body_shell?.fairing;
      if (FR?.shell_normals && p.shell_normals !== false) { // one continuous normal field over the whole skin
        ctx.__shellNormals ??= shellNormalField(ctx.shell.zones, { creaseDeg: FR.crease_deg ?? 32, exclude: FR.normals_exclude ?? [] });
        const gp = geo.getAttribute('position'), gn = geo.getAttribute('normal');
        for (let i = 0; i < gp.count; i++) {
          const n = ctx.__shellNormals(gp.getX(i), gp.getY(i), gp.getZ(i), [gn.getX(i), gn.getY(i), gn.getZ(i)]);
          if (n) gn.setXYZ(i, n[0], n[1], n[2]);
        }
      }
      if (roll) roll.apply(geo);
      if (p.uv_scale_mm) boxUV(geo, p.uv_scale_mm);
      g.add(meshOf(geo, part.material, `${part.id}__${zone}`));
      if (p.solid) { // manufactured part: material thickness, hem/flange or shut-face wall, optional inner frame
        const s = p.solid, ext = ctx.shellExtent, sol = solidifyPanel(geo, { axis_y: ext ? (ext.min.y + ext.max.y) / 2 : null, ...s });
        const add = (pos, mat, nm, crease = 40) => { if (pos.length) g.add(meshOf(finalizeGeometry(pos, { creaseDeg: crease }), mat, `${part.id}__${zone}__${nm}`)); };
        add(sol.back, s.back_material ?? s.inner_material ?? part.material, 'back', p.crease_deg ?? 32);
        add(sol.wall, s.edge_material ?? part.material, 'edge', 60);
        add(sol.inner, s.inner_material ?? part.material, 'inner', p.crease_deg ?? 32);
      }
      const seams = ctx.seams.get(zone);
      if (seams && p.seams !== false) { const sg = finalizeGeometry(seams, { creaseDeg: 80 }); if (roll) roll.apply(sg, false); g.add(meshOf(sg, p.seam_material ?? 'mat-body-underlay', `${part.id}__${zone}__seams`)); }
    }
    return g;
  },

  // Feature projected from a blueprint view onto the body: lamps, handles, badges, plates, vents.
  surface_feature(part, ctx) {
    const p = part.construction.params;
    const g = new THREE.Group();
    const side = p.side === 'right' ? -1 : 1;
    for (const layer of p.layers ?? [{}]) {
      const lp = { ...p, ...layer };
      // outline_offset grows/shrinks the outline; hole_outline (+ hole_offset) or hole_size makes a ring layer;
      // mirror_w also builds the outline mirrored across the centreline (paired kidneys, centre parts)
      // smooth_outline: Chaikin rounds on the outline (and hole) before offsetting; ring_strip_mm: see projectedSolid strip
      let outlines = (lp.outlines ?? [outlineFromParams(lp)]).map((o) => offsetOutline(chaikinClosed(o, lp.smooth_outline ?? 0), lp.outline_offset ?? 0));
      let hole = lp.hole_outline ? offsetOutline(chaikinClosed(lp.hole_outline, lp.smooth_outline ?? 0), lp.hole_offset ?? 0) : lp.hole_size ? outlineFromParams({ ...lp, size: lp.hole_size }) : null; // ring layers (bezels, light guides)
      const jobs = outlines.map((o) => [o, hole]);
      if (lp.mirror_w) for (const o of outlines) jobs.push([mirrorOutline(o), hole ? mirrorOutline(hole) : null]);
      const pos = [];
      for (const [ol, h] of jobs) { const r = projectedSolid(ctx, lp.view, ol, { depth: lp.depth ?? 4, sink: lp.sink ?? 3, side, inset: lp.inset ?? 0, maxDepth: lp.max_depth, hole: h, offsetView: lp.offset === 'view', strip: lp.ring_strip_mm ?? 0 }); for (let i = 0; i < r.length; i++) pos.push(r[i]); }
      if (!pos.length) continue;
      const geo = finalizeGeometry(pos, { creaseDeg: lp.crease_deg ?? 40 });
      g.add(meshOf(geo, layer.material ?? part.material, `${part.id}__${layer.name ?? 'body'}`));
    }
    return g;
  },

  // Procedural badge (roundel, wordmark, model letters, stripes) from spec.badge_designs[params.design].
  // mount.type 'snap': ray onto the body skin (view + at, or ray {origin, dir}) or onto built trim parts (target: [ids]);
  //   the badge takes the averaged surface normal there and, with conform (default), follows the surface under it,
  //   floating offset_mm above it (seat: 'proud' + conform: false puts a rigid plate on the most forward hit, e.g. grille
  //   slat fronts; normal_blend_view blends the normal toward the view axis). mount.type 'frame': rigid, at position/normal/up.
  badge(part, ctx) {
    const p = part.construction.params;
    const design = ctx.spec.badge_designs?.[p.design];
    if (!design) throw new Error(`${part.id}: badge design '${p.design}' not in spec.badge_designs`);
    const local = buildBadgeLocal(design, p.size_mm);
    const m = p.mount ?? {};
    let frame, opts;
    if (m.type === 'frame') {
      frame = { P0: m.position, ...badgeAxes(m.normal, m.up ?? [0, 1, 0]) };
      opts = { offset: m.offset_mm ?? 0 };
    } else {
      const side = m.side === 'right' ? -1 : 1;
      const ray = m.ray ? { o: m.ray.origin, d: m.ray.dir } : viewRay(ctx, m.view, m.at, side);
      const hit = badgeHitter(ctx, m.target);
      const d = new THREE.Vector3(...ray.d).normalize();
      const h0 = hit(ray.o, d.toArray());
      if (!h0) throw new Error(`${part.id}: badge ray does not hit ${m.target ? m.target.join(',') : 'the body'}`);
      // averaged surface normal over the badge footprint (rays parallel to the placement ray)
      const half = badgeHalfExtent(local);
      const a1 = new THREE.Vector3(...(Math.abs(d.y) < 0.9 ? [0, 1, 0] : [1, 0, 0])).cross(d).normalize(), a2 = d.clone().cross(a1);
      const nAvg = new THREE.Vector3(), O = new THREE.Vector3(...ray.o);
      let proud = Infinity; // nearest footprint hit along the ray (seat: 'proud' sits a rigid plate on slat fronts)
      for (const i of [-1, -0.5, 0, 0.5, 1]) for (const j of [-1, -0.5, 0, 0.5, 1]) {
        const o = O.clone().addScaledVector(a1, i * half * 0.8).addScaledVector(a2, j * half * 0.8);
        const h = hit(o.toArray(), d.toArray());
        if (h) { nAvg.add(new THREE.Vector3(...h.normal)); proud = Math.min(proud, new THREE.Vector3(...h.point).sub(o).dot(d)); }
      }
      if (m.seat === 'proud' && Number.isFinite(proud)) { const t0 = new THREE.Vector3(...h0.point).sub(O).dot(d); h0.point = new THREE.Vector3(...h0.point).addScaledVector(d, proud - t0).toArray(); }
      if (m.normal_blend_view) nAvg.normalize().lerp(d.clone().negate(), m.normal_blend_view);
      const N = nAvg.lengthSq() > 0 ? nAvg.normalize().toArray() : h0.normal;
      frame = { P0: h0.point, ...badgeAxes(N, m.up ?? [0, 1, 0]) };
      const conform = m.conform !== false;
      const reach = m.reach_mm ?? 40;
      const P0 = new THREE.Vector3(...frame.P0), R = new THREE.Vector3(...frame.R), U = new THREE.Vector3(...frame.U), Nv = new THREE.Vector3(...frame.N);
      const height = conform ? heightGrid(half + 1, m.sample_mm ?? 2, (x, y) => {
        const o = P0.clone().addScaledVector(R, x).addScaledVector(U, y).addScaledVector(Nv, reach);
        const h = hit(o.toArray(), Nv.clone().negate().toArray());
        if (!h) return NaN;
        const dd = new THREE.Vector3(...h.point).sub(P0).dot(Nv);
        return Math.abs(dd) <= reach ? dd : NaN;
      }) : () => 0;
      opts = { offset: m.offset_mm ?? 0.8, height, maxEdge: conform ? (m.max_edge_mm ?? 6) : 0 }; // 6 mm chords sag < 0.01 mm on body curvature
    }
    const g = new THREE.Group();
    for (const mm of badgeMeshes(mapBadge(local, frame, opts), design.crease_deg ?? 30)) g.add(meshOf(mm.geometry, mm.material ?? part.material, `${part.id}__${mm.name}`));
    return g;
  },

  // Rectangular / rounded tube swept along a path given in side-view (u, v) coordinates with |z| per point,
  // or along explicit spec-frame points.
  sweep_tube(part, ctx) {
    const p = part.construction.params;
    let path;
    if (p.path_uvz) path = p.path_uvz.map(([u, v, z]) => [ctx.bpx.mapU(u), v, z]);
    else path = p.path;
    if (p.smooth) path = smooth3(path, p.smooth);
    if (p.inside_skin) path = keepInsideSkin(ctx, path, p);
    const sec = p.section_shape === 'circle'
      ? Array.from({ length: p.segments ?? 12 }, (_, k) => { const a = (k / (p.segments ?? 12)) * Math.PI * 2; return [(p.section[0] / 2) * Math.cos(a), (p.section[1] / 2) * Math.sin(a)]; })
      : rect(p.section[0], p.section[1], p.corner_radius ?? 0, 2);
    const geo = finalizeGeometry(sweep(path, sec, { up: p.up ?? [0, 1, 0] }), { creaseDeg: p.crease_deg ?? 45 });
    return meshOf(geo, part.material, part.id);
  },

  // Rounded boxes (one or many) - dash blocks, consoles, displays, pedals, bins.
  rounded_boxes(part) {
    const p = part.construction.params;
    const g = new THREE.Group();
    for (const b of p.boxes) {
      const geo = new RoundedBoxGeometry(b.size[0], b.size[1], b.size[2], b.segments ?? 3, b.radius ?? 10);
      const m = meshOf(geo, b.material ?? part.material, b.name ? `${part.id}__${b.name}` : undefined);
      m.position.set(...b.position);
      if (b.rotation_deg) m.rotation.set(...b.rotation_deg.map((d) => d * deg));
      g.add(m);
    }
    return g;
  },

  // Lathe-turned solid around an axis (tyres, knobs, lenses).
  lathe(part) {
    const p = part.construction.params;
    const pts = p.profile.map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(pts, p.segments ?? 48);
    const m = meshOf(geo, part.material, part.id);
    if (p.axis === 'z') m.rotation.x = Math.PI / 2;
    if (p.axis === 'x') m.rotation.z = -Math.PI / 2;
    m.position.set(...(p.position ?? [0, 0, 0]));
    return m;
  },

  // Tyre with sidewall bulge and tread blocks; axis along Z, centred at params.center.
  tire(part) {
    const p = part.construction.params;
    const R = p.outer_diameter / 2, r = p.bead_radius, w = p.section_width, n = p.tread_blocks ?? 64;
    const prof = [];
    // profile in (radius, axial) from inner bead (-w/2) around the crown to the outer bead (+w/2)
    // rim_guard_mm (optional): raised rim-protector ring just above the bead (s 0.04-0.2), as on performance tyres
    const guard = p.rim_guard_mm ?? 0, NS = guard ? 24 : 10;
    const side = (s, sign) => { // s 0..1 along sidewall
      const rr = r + (R - 18 - r) * s;
      const bulge = Math.sin(s * Math.PI) * 14 + (s > 0.85 ? -(s - 0.85) * 40 : 0);
      const g = guard ? guard * Math.exp(-(((s - 0.11) / 0.045) ** 2)) : 0;
      return [rr, sign * (w / 2 - 12 + bulge - 10 * (1 - s) + g)];
    };
    for (let k = 0; k <= NS; k++) prof.push(side(k / NS, -1));
    // tread_grooves (optional, road tyres): axial fractions of the crown half-width (-1..1) of circumferential grooves
    // (groove_mm [width, depth], default [10, 7]); the crown is then a smooth lathe at R with the grooves cut in and no
    // tread blocks, so the silhouette stays round like a summer tyre. Default (unset): the block tread below.
    const grooves = p.tread_grooves ?? null, [gw, gd] = p.groove_mm ?? [10, 7], ch = w / 2 - 22;
    if (grooves) {
      const zs = new Set();
      for (let k = 0; k <= 40; k++) zs.add(-ch + (2 * ch * k) / 40);
      for (const f of grooves) for (const e of [-gw / 2, -gw / 2 + 0.5, gw / 2 - 0.5, gw / 2]) { const z = f * ch + e; if (Math.abs(z) < ch) zs.add(z); }
      for (const z of [...zs].sort((a, b) => a - b)) {
        const a = Math.asin(Math.max(-1, Math.min(1, z / ch)));
        const cut = grooves.some((f) => Math.abs(z - f * ch) < gw / 2 - 0.25) ? gd : 0;
        prof.push([R - 10 + 10 * Math.cos(a) - cut, z]);
      }
    } else for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 + (k / 8) * Math.PI; prof.push([R - 18 + 10 * Math.cos(a) + 8, (w / 2 - 22) * Math.sin(a)]); }
    for (let k = NS; k >= 0; k--) prof.push(side(k / NS, 1));
    const lathe = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 96);
    lathe.rotateX(Math.PI / 2); // lathe axis Y -> Z
    const parts = [lathe];
    // tread blocks: two staggered rows + shoulder lugs
    for (let i = 0; i < (grooves ? 0 : n); i++) {
      const a = (i / n) * Math.PI * 2;
      for (const [z, len, off] of [[-w * 0.2, w * 0.36, 0], [w * 0.2, w * 0.36, 0.5]]) {
        const b = new THREE.BoxGeometry(len, 14, (2 * Math.PI * R) / n * 0.62);
        b.translate(0, 0, 0);
        b.rotateY(Math.PI / 2);
        const aa = a + (off * Math.PI * 2) / n;
        b.translate(0, R - 7, 0); // block (14 mm) tops out at R: the tyre measures exactly outer_diameter
        b.rotateZ(aa);
        b.translate(0, 0, z);
        parts.push(b);
      }
    }
    const geo = mergeGeometries(parts.map((x) => x.toNonIndexed()), false);
    geo.deleteAttribute('uv');
    const g2 = finalizeGeometry(Array.from(geo.getAttribute('position').array), { creaseDeg: 50 });
    const m = meshOf(g2, part.material, part.id);
    m.position.set(...p.center);
    if (p.side === 'right') m.rotation.y = Math.PI;
    return m;
  },

  // OpenSCAD-built part (parameters from spec), positioned absolutely by the scad module or by transform.
  scad_module(part, ctx) {
    const s = part.construction.scad;
    const { geometry } = runScad({ repoRoot: ctx.repoRoot, cacheDir: ctx.cacheDir, file: s.file, module: s.module, params: part.construction.params ?? {}, fn: s.fn ?? 48, log: ctx.log });
    const geometryIn = geometry;
    if (part.construction.params?.uv_scale_mm) boxUV(geometry, part.construction.params.uv_scale_mm);
    const pb = part.construction.post_bend; // plan bend for flat-authored parts (grilles, emblem plates): x -= bend * (z / half)^2
    if (pb) {
      const geometry = geometryIn.index ? geometryIn.toNonIndexed() : geometryIn.clone();
      geometry.deleteAttribute('normal');
      const a = geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) { const z = a.getZ(i) - (pb.z0 ?? 0); a.setX(i, a.getX(i) - pb.bend_mm * (z / pb.half_mm) ** 2); }
      a.needsUpdate = true;
      const g2 = toCreasedNormals(geometry, (40 * Math.PI) / 180); g2.computeBoundingBox();
      return meshOf(g2, part.material, part.id);
    }
    return meshOf(geometry, part.material, part.id);
  },

  // Seat: cushion + backrest + headrest with side bolsters and a stitched centre panel.
  seat(part) {
    const p = part.construction.params;
    const [W] = p.size;
    const g = new THREE.Group();
    const M = part.material;
    const stripeM = p.stripe_material ?? 'mat-seat-stripe', trimM = p.trim_material ?? 'mat-trim-dark-bronze';
    const box = (parent, size, pos, mat, name, r = 10, seg = 3) => { const m = meshOf(new RoundedBoxGeometry(size[0], size[1], size[2], seg, Math.min(r, Math.min(...size) / 2 - 0.01)), mat ?? M, `${part.id}__${name}`); m.position.set(...pos); parent.add(m); return m; };
    const cd = p.cushion_depth, ch = p.cushion_thickness, bh = p.back_height, bt = p.back_thickness;
    const recline = (p.recline_deg ?? 22) * deg;
    const pills = (parent, nx, rows, x0, y0, dy, face, zSpan, axis) => { // embossed pill pads on a cushion/back face
      for (const side of [-1, 1]) for (let r = 0; r < rows; r++) for (let c = 0; c < nx; c++) {
        const z = side * (32 + 46 + c * (zSpan / Math.max(1, nx))) ;
        if (axis === 'back') box(parent, [10, 34, 84], [face, y0 + r * dy, z * 0.9], M, 'pill', 9, 2);
        else box(parent, [34, 10, 84], [x0 + r * dy, face, z * 0.9], M, 'pill', 9, 2);
      }
    };
    // cushion: base, insert, bolsters, centre stripe, pills
    box(g, [cd, ch, W * 0.64], [0, ch / 2, 0], M, 'cushion', 26, 4);
    for (const sd of [-1, 1]) box(g, [cd * 0.96, ch * 1.32, W * 0.19], [0, ch * 0.62, sd * W * 0.405], M, 'cushion-bolster', 30, 4);
    box(g, [cd * 0.9, 6, 42], [0, ch + 1, 0], stripeM, 'cushion-stripe', 3, 2);
    pills(g, 1, 3, -cd * 0.25, 0, cd * 0.22, ch + 2, 0, 'cushion');
    // backrest pivots at the rear of the cushion
    const back = new THREE.Group(); back.position.set(-cd / 2 + bt * 0.3, ch * 0.7, 0); back.rotation.z = recline; g.add(back);
    box(back, [bt, bh, W * 0.66], [-bt / 2, bh / 2, 0], M, 'back', 28, 4);
    for (const sd of [-1, 1]) box(back, [bt * 1.45, bh * 0.8, W * 0.17], [-bt * 0.42, bh * 0.42, sd * W * 0.415], M, 'back-bolster', 30, 4);
    box(back, [8, bh * 0.72, 42], [1, bh * 0.43, 0], stripeM, 'back-stripe', 3, 2);
    pills(back, 1, p.pill_rows ?? 6, 0, bh * 0.14, (bh * 0.62) / (p.pill_rows ?? 6), 3, 0, 'back');
    // C-shaped shoulder wing across the top of the backrest + metal name plate (plain, no wordmark)
    box(back, [bt * 1.35, 110, W * 0.98], [-bt * 0.4, bh + 25, 0], M, 'shoulder-wing', 40, 4);
    box(back, [4, 20, 150], [bt * 0.3 + 2, bh + 30, 0], trimM, 'name-plate', 2, 2);
    if (p.headrest !== false) { // separate headrest block with a rear handle slot
      const hh = p.headrest_height ?? 210, hw = p.headrest_width ?? 270;
      box(back, [110, hh, hw], [-bt * 0.35, bh + 110 + hh / 2 + 20, 0], M, 'headrest', 34, 4);
      box(back, [4, 110, 45], [-bt * 0.35 - 56, bh + 110 + hh / 2 + 25, 0], 'mat-plastic-gloss-black', 'headrest-slot', 2, 2);
      for (const sd of [-1, 1]) { const post = meshOf(new THREE.CylinderGeometry(6, 6, 70, 10), 'mat-trim-satin-metal', `${part.id}__post`); post.position.set(-bt * 0.35, bh + 100, sd * 70); back.add(post); }
    }
    if (p.pedestal) {
      box(g, [cd * 0.8, p.pedestal, W * 0.75], [0, -p.pedestal / 2, 0], 'mat-plastic-textured-black', 'base', 10, 2);
      for (const sd of [-1, 1]) box(g, [cd * 0.85, 18, 40], [0, -p.pedestal + 9, sd * W * 0.3], 'mat-trim-satin-metal', 'rail', 4, 2);
    }
    g.position.set(...p.position);
    if (p.yaw_deg) g.rotation.y = p.yaw_deg * deg;
    return g;
  },

  // Steering wheel: squared-off rim, three spokes, hub with airbag cover, column shroud.
  steering_wheel(part, ctx) {
    const p = part.construction.params;
    const g = new THREE.Group();
    const Rw = p.width / 2, Rh = p.height / 2, n = p.squircle_exp ?? 3.2;
    const shape = [];
    for (let k = 0; k < 96; k++) { // superellipse ("squircle") rim centre-line in the Y/Z plane
      const a = (k / 96) * Math.PI * 2, c = Math.cos(a), s2 = Math.sin(a);
      shape.push(new THREE.Vector3(0, Rh * Math.sign(s2) * Math.abs(s2) ** (2 / n), Rw * Math.sign(c) * Math.abs(c) ** (2 / n)));
    }
    g.add(meshOf(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(shape, true), 192, p.grip_radius ?? 17, 14, true), part.material, `${part.id}__rim`));
    const add = (geo, pos, mat, name, rot) => { const m = meshOf(geo, mat, `${part.id}__${name}`); m.position.set(...pos); if (rot) m.rotation.set(...rot); g.add(m); return m; };
    const [hw, hh] = p.hub_size ?? [170, 150];
    const HUB_X = 12, HUB_DEPTH = 55; // hub block centre (local X) and depth; its -X face looks at the driver
    add(new RoundedBoxGeometry(HUB_DEPTH, hh, hw, 4, 30), [HUB_X, 0, 0], part.material, 'hub');
    if (p.hub_badge) { // procedural roundel on the driver-facing hub face (local -X), from spec.badge_designs
      const hb = p.hub_badge, design = ctx?.spec.badge_designs?.[hb.design];
      if (!design) throw new Error(`${part.id}: hub badge design '${hb.design}' not in spec.badge_designs`);
      const hubFace = HUB_X - HUB_DEPTH / 2;
      const mapped = mapBadge(buildBadgeLocal(design, hb.size_mm), { P0: [hubFace, hb.y_mm ?? 0, 0], ...badgeAxes([-1, 0, 0], [0, 1, 0]) }, { offset: hb.offset_mm ?? 0 });
      for (const mm of badgeMeshes(mapped, design.crease_deg ?? 30)) g.add(meshOf(mm.geometry, mm.material, `${part.id}__hub-badge-${mm.name}`));
    } else add(new THREE.CylinderGeometry(20, 20, 4, 24), [40, 0, 0], 'mat-trim-satin-metal', 'hub-badge', [0, 0, Math.PI / 2]); // neutral disc, no logo
    for (const sd of [-1, 1]) { // horizontal spokes with wood inlay, bronze outline and scroll wheel pocket
      const zc = sd * (hw / 2 + 60);
      add(new RoundedBoxGeometry(30, 65, 110, 3, 14), [6, -15, zc], p.spoke_trim_material ?? 'mat-trim-dark-bronze', 'spoke-frame');
      add(new RoundedBoxGeometry(32, 52, 95, 3, 10), [8, -15, zc], p.spoke_material ?? 'mat-wood-open-pore', 'spoke-inlay');
      add(new RoundedBoxGeometry(34, 24, 54, 2, 6), [9, -15, zc], 'mat-plastic-gloss-black', 'scroll-pocket');
      add(new THREE.CylinderGeometry(9, 9, 22, 16), [24, -15, zc], 'mat-trim-satin-metal', 'scroll-wheel', [0, 0, Math.PI / 2]);
      add(new RoundedBoxGeometry(22, 18, Rw - hw / 2 - 110), [4, -15, sd * (hw / 2 + 115 + (Rw - hw / 2 - 110) / 2)], p.spoke_trim_material ?? 'mat-trim-dark-bronze', 'spoke-link');
    }
    if (p.lower_spoke !== false) { // trapezoid lower spoke with a window under the hub
      for (const sd of [-1, 1]) add(new RoundedBoxGeometry(20, Rh - hh / 2 + 10, 18, 2, 6), [4, -(hh / 2 + (Rh - hh / 2) / 2) + 5, sd * 62], p.spoke_trim_material ?? 'mat-trim-dark-bronze', 'lower-spoke', [sd * 0.35, 0, 0]);
      add(new RoundedBoxGeometry(20, 18, 160, 2, 6), [4, -Rh + 14, 0], p.spoke_trim_material ?? 'mat-trim-dark-bronze', 'lower-spoke-base');
    }
    add(new THREE.CylinderGeometry(42, 55, p.column_length ?? 260, 20), [(p.column_length ?? 260) / 2 + 20, 0, 0], 'mat-plastic-textured-black', 'column', [0, 0, Math.PI / 2]);
    add(new RoundedBoxGeometry(70, 16, 16, 2, 6), [45, 10, -90], 'mat-plastic-gloss-black', 'drive-stalk', [0, 0.3, 0]);
    g.position.set(...p.position);
    g.rotation.z = -(p.tilt_deg ?? 22) * deg; // rake: rim top leans forward, column runs forward-down
    return g;
  },

  // Dashboard: lofted across the cabin width from a side-section polygon, with a wood strip insert,
  // vent slots and a centre display.
  dash(part, ctx) {
    // Each layer's side section is lofted across the cabin (not extruded): the ends round off
    // (`end_round` mm) and the whole layer wraps rearward toward the doors (`wrap` mm at the ends),
    // with a slight forward bow at the centre (`bow`), giving the floating, sculpted dash form.
    const p = part.construction.params;
    const g = new THREE.Group();
    for (const L of p.layers) {
      const sec0 = smoothPolyline(L.section_uv.map(([u, v]) => [ctx.bpx.mapU(u), v]), L.section_points ?? 40, true).slice(0, -1);
      const cx = sec0.reduce((a2, q) => a2 + q[0], 0) / sec0.length, cy = sec0.reduce((a2, q) => a2 + q[1], 0) / sec0.length;
      const hw = (L.half_width ?? p.half_width) , er = L.end_round ?? 40, wrap = L.wrap ?? p.wrap ?? 0, bow = L.bow ?? p.bow ?? 0;
      const N = L.stations ?? 48, rings = [];
      for (let i = 0; i <= N; i++) {
        const z = -hw + (2 * hw * i) / N, az = Math.abs(z), d = Math.max(0, hw - az); // clamp: rounding can put the end station past hw (sqrt of a negative -> NaN)
        const k = d >= er ? 1 : Math.max(0.15, Math.sqrt(1 - ((er - d) / er) ** 2));
        const dx = -wrap * (az / hw) ** 3 + bow * (1 - (az / hw) ** 2);
        rings.push(sec0.map(([x, y]) => [cx + (x - cx) * k + dx, cy + (y - cy) * k, z + (L.z_offset ?? 0)]));
      }
      const zones = gridToZones(rings, { closedRing: true, flip: !!L.flip });
      const pos = zones.get('default') || [];
      pos.push(...capPolygon(rings[0], !L.flip), ...capPolygon(rings.at(-1), !!L.flip));
      const geo = finalizeGeometry(pos, { creaseDeg: L.crease_deg ?? 45 });
      g.add(meshOf(geo, L.material ?? part.material, `${part.id}__${L.name}`));
    }
    return g;
  },

  // Extrude a closed side-view outline across Z (wings, spoilers, mirrors, bumpers).
  extrude_side_profile(part, ctx) {
    const p = part.construction.params;
    const pts = (p.smooth ? smoothPolyline(p.outline_uv, p.smooth, true) : p.outline_uv).map(([u, v]) => new THREE.Vector2(ctx.bpx.mapU(u), v));
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: p.z[1] - p.z[0], bevelEnabled: !!p.bevel, bevelThickness: p.bevel ?? 0, bevelSize: p.bevel ?? 0, bevelSegments: 3, curveSegments: 16 });
    geo.translate(0, 0, p.z[0]);
    if (p.taper) { // scale profile towards the outer end (mirror housings)
      const a = geo.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        const t = (a.getZ(i) - p.z[0]) / (p.z[1] - p.z[0]);
        const s = 1 - p.taper * t;
        const cx = p.taper_center ? ctx.bpx.mapU(p.taper_center[0]) : 0, cy = p.taper_center ? p.taper_center[1] : 0;
        a.setX(i, cx + (a.getX(i) - cx) * s); a.setY(i, cy + (a.getY(i) - cy) * s);
      }
    }
    const g = finalizeGeometry(Array.from(geo.toNonIndexed().getAttribute('position').array), { creaseDeg: p.crease_deg ?? 40 });
    return meshOf(g, part.material, part.id);
  },

  // Thin offset shell from shell zones (headliner under the roof, inner liners).
  shell_offset(part, ctx) {
    const p = part.construction.params;
    const pos = [];
    for (const z of [].concat(p.zones)) { const a = ctx.shell.zones.get(z) ?? []; for (let i = 0; i < a.length; i++) pos.push(a[i]); } // no spread: zones can exceed the call-stack argument limit
    const geo = finalizeGeometry(pos, { creaseDeg: 60 });
    geo.computeVertexNormals();
    const a = geo.getAttribute('position'), n = geo.getAttribute('normal');
    for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) - n.getX(i) * p.offset, a.getY(i) - n.getY(i) * p.offset, a.getZ(i) - n.getZ(i) * p.offset);
    // flip winding so the offset surface faces inward
    const idx = geo.index.array;
    for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
    geo.computeVertexNormals();
    return meshOf(geo, part.material, part.id);
  },

  // Repeated small primitives (bolts, cleats, buttons) given as a list of positions.
  instanced_array(part) {
    const p = part.construction.params;
    const proto = p.primitive === 'cylinder' ? new THREE.CylinderGeometry(p.size[0], p.size[0], p.size[1], p.segments ?? 12) : new RoundedBoxGeometry(...p.size, 2, p.radius ?? 2);
    if (p.rotation_deg) proto.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...p.rotation_deg.map((d) => d * deg))));
    const geos = p.positions.map((q) => proto.clone().translate(...q).toNonIndexed());
    const geo = mergeGeometries(geos, false);
    return meshOf(finalizeGeometry(Array.from(geo.getAttribute('position').array), { creaseDeg: 50 }), part.material, part.id);
  },

  // Honeycomb grille: recessed dark backing + hex-cell ribs + surround, all following the surface.
  // Every cell is raycast from the view onto the body so the mesh wraps the fascia curvature.
  grille(part, ctx) {
    const p = part.construction.params;
    const g = new THREE.Group();
    const [w0, w1] = p.w_range, [v0, v1] = p.v_range;
    const outline = [[w0, v0], [w1, v0], [w1, v1], [w0, v1]];
    const side = 1;
    // backing (recessed, dark) and surround frame
    const back = projectedSolid(ctx, p.view, outline, { depth: p.back_depth ?? -1, sink: 4, side });
    if (back.length) g.add(meshOf(finalizeGeometry(back, { creaseDeg: 40 }), p.backing_material ?? 'mat-grille-backing', `${part.id}__backing`));
    if (p.frame_width) {
      const fw = p.frame_width;
      const frame = projectedSolid(ctx, p.view, [[w0 - fw, v0 - fw], [w1 + fw, v0 - fw], [w1 + fw, v1 + fw], [w0 - fw, v1 + fw]], { depth: p.frame_depth ?? 6, sink: 3, side, hole: outline });
      if (frame.length) g.add(meshOf(finalizeGeometry(frame, { creaseDeg: 40 }), p.frame_material ?? 'mat-plastic-gloss-black', `${part.id}__frame`));
    }
    // hex cell ring geometry (pointy-top), extruded along +Z then oriented onto the surface normal
    const R = p.cell / 2, t = p.rib ?? 3, d = p.rib_depth ?? 10;
    const hex = (r) => Array.from({ length: 6 }, (_, k) => new THREE.Vector2(r * Math.cos((k * Math.PI) / 3 + Math.PI / 6), r * Math.sin((k * Math.PI) / 3 + Math.PI / 6)));
    const shape = new THREE.Shape(hex(R));
    shape.holes.push(new THREE.Path(hex(R - t).reverse()));
    const cellGeo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).toNonIndexed();
    const dx = Math.sqrt(3) * R - t * 0.5, dy = 1.5 * R - t * 0.43;
    const parts = [];
    const q = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);
    for (let row = 0, y = v0 + R; y <= v1 - R * 0.6; row++, y += dy) {
      for (let x = w0 + R + (row % 2 ? dx / 2 : 0); x <= w1 - R * 0.6; x += dx) {
        const r = viewRay(ctx, p.view, [x, y], side);
        const h = surfaceHit(ctx, r.o, r.d);
        if (!h) continue;
        const n = V(h.normal);
        const m = new THREE.Matrix4();
        q.setFromUnitVectors(zAxis, n);
        // keep cell "up" aligned with world up
        const upL = up.clone().applyQuaternion(q.clone().invert());
        const roll = Math.atan2(-upL.x, upL.y);
        const qr = new THREE.Quaternion().setFromAxisAngle(zAxis, roll);
        m.compose(V(h.point).addScaledVector(n, (p.back_depth ?? -1) - 1), q.clone().multiply(qr), new THREE.Vector3(1, 1, 1));
        parts.push(cellGeo.clone().applyMatrix4(m));
      }
    }
    if (parts.length) {
      const merged = mergeGeometries(parts, false);
      merged.deleteAttribute('uv');
      g.add(meshOf(finalizeGeometry(Array.from(merged.getAttribute('position').array), { creaseDeg: 50 }), part.material, `${part.id}__mesh`));
    }
    return g;
  },


  // Grille set into a shell opening (any outline): frame ring, recessed backing and slats clipped to
  // the opening, all projected from a view so they follow the fascia. Kidney grilles, intakes, vents.
  // params: view, outline (opening, view coords), mirror_w, frame: {outer | width, depth, sink, material},
  // backing: {recess, material}, slats: {dir: 'vertical'|'horizontal'|'angled', angle_deg, ref_v, positions | pitch,
  // width, recess, length, material, overlap_mm, notch: {from, to, recess}}, max_depth
  grille_opening(part, ctx) {
    const p = part.construction.params;
    const g = new THREE.Group();
    // frame.smooth: Chaikin rounds on the opening and frame outlines (traced polygons -> smooth kidney contour);
    // frame.ring_strip_mm: ring face as a resampled band (no snapped-grid sawtooth along the contour)
    const sm = p.frame?.smooth ?? 0;
    const inner = chaikinClosed(p.outline, sm), outer = p.frame?.outer ? chaikinClosed(p.frame.outer, sm) : (p.frame ? offsetOutline(inner, p.frame.width ?? 15) : null);
    const sets = [[inner, outer]];
    if (p.mirror_w) sets.push([mirrorOutline(inner), outer ? mirrorOutline(outer) : null]);
    const md = p.max_depth;
    const acc = new Map();
    const put = (mat, name, pos) => { if (!pos.length) return; const k = `${mat}|${name}`; if (!acc.has(k)) acc.set(k, []); const a = acc.get(k); for (let i = 0; i < pos.length; i++) a.push(pos[i]); };
    for (const [ol, fo] of sets) {
      if (fo) put(p.frame.material ?? 'mat-plastic-gloss-black', 'frame', projectedSolid(ctx, p.view, fo, { depth: p.frame.depth ?? 12, sink: p.frame.sink ?? 30, hole: ol, maxDepth: md, strip: p.frame.ring_strip_mm ?? 0 }));
      if (p.backing) put(p.backing.material ?? 'mat-grille-backing', 'backing', projectedSolid(ctx, p.view, offsetOutline(ol, 4), { depth: -(p.backing.recess ?? 60), sink: (p.backing.recess ?? 60) + 3, maxDepth: md }));
      const S = p.slats;
      if (S) {
        const xs = ol.map((q) => q[0]), ys = ol.map((q) => q[1]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        // dir 'angled': vanes tilted angle_deg from vertical (top toward +w), positions are w at v = S.ref_v
        // (default mid-height); the mirrored outline mirrors the tilt
        const angled = S.dir === 'angled';
        const vert = angled || (S.dir ?? 'vertical') === 'vertical';
        const lo = vert ? x0 : y0, hi = vert ? x1 : y1;
        // mirrored outline: vertical slat positions are w (negate), horizontal ones are v (unchanged)
        let centres = S.positions ? S.positions.map((c) => (ol === inner || !vert ? c : -c)) : [];
        if (!S.positions) for (let c = lo + (S.pitch ?? 50) / 2; c < hi; c += S.pitch ?? 50) centres.push(c);
        const hw = (S.width ?? 12) / 2;
        // overlap_mm: clip slats to the opening grown by this much, so their ends tuck under a proud frame
        // (clipping exactly at the opening leaves stepped slat ends visible along a curved frame)
        const clipOl = S.overlap_mm ? offsetOutline(ol, S.overlap_mm) : ol;
        const tan = angled ? Math.tan(((S.angle_deg ?? 0) * Math.PI) / 180) * (ol === inner ? 1 : -1) : 0;
        const vr = S.ref_v ?? (y0 + y1) / 2;
        for (const c of centres) {
          const ya = y0 - 50, yb = y1 + 50, xa = c + (ya - vr) * tan, xb = c + (yb - vr) * tan;
          const full = angled ? [[xa - hw, ya], [xa + hw, ya], [xb + hw, yb], [xb - hw, yb]]
            : vert ? [[c - hw, y0 - 50], [c + hw, y0 - 50], [c + hw, y1 + 50], [c - hw, y1 + 50]] : [[x0 - 50, c - hw], [x1 + 50, c - hw], [x1 + 50, c + hw], [x0 - 50, c + hw]];
          // notch (vertical slats): the slat part below notch.from sits notch.recess further back
          const pieces = S.notch && vert && !angled
            ? [[[c - hw, S.notch.to], [c + hw, S.notch.to], [c + hw, y1 + 50], [c - hw, y1 + 50]], 0, [[c - hw, y0 - 50], [c + hw, y0 - 50], [c + hw, S.notch.from], [c - hw, S.notch.from]], S.notch.recess ?? 15]
            : [full, 0];
          for (let k = 0; k < pieces.length; k += 2) {
            const r = clipConvex(pieces[k], clipOl);
            if (r.length < 3) continue;
            const rec = (S.recess ?? 4) + pieces[k + 1];
            put(S.material ?? part.material, 'slats', projectedSolid(ctx, p.view, r, { depth: -rec, sink: rec + (S.length ?? 40), maxDepth: md }));
          }
        }
      }
    }
    for (const [k, pos] of acc) { const [mat, name] = k.split('|'); g.add(meshOf(finalizeGeometry(pos, { creaseDeg: 40 }), mat, `${part.id}__${name}`)); }
    return g;
  },

  // Smooth loft through cross-sections (organic interior forms: dash, console, armrests, seat parts).
  // params: axis 'x'|'y'|'z' (loft direction), stations [{t, ...section}], samples (resample count),
  // section: superellipse {w, h, n, cu, cv} in the plane perpendicular to the axis, or points [[a,b],...].
  // Coordinates: t and section centres are in spec mm (for axis x, t may be given as side-view u with t_is_u).
  loft(part, ctx) {
    const p = part.construction.params;
    const pos = loftPositions(p, ctx);
    const geo = finalizeGeometry(pos, { creaseDeg: p.crease_deg ?? 50 });
    return meshOf(geo, part.material, part.id);
  },

  // Multi-layer loft (several loft surfaces in one part, each with its own material).
  loft_layers(part, ctx) {
    const g = new THREE.Group();
    for (const L of part.construction.params.layers) {
      const geo = finalizeGeometry(loftPositions(L, ctx), { creaseDeg: L.crease_deg ?? 50 });
      g.add(meshOf(geo, L.material ?? part.material, `${part.id}__${L.name}`));
    }
    return g;
  },

  // Sculpted seat: cushion and backrest are lofts of bolstered cross-sections (no boxes).
  seat_sculpted(part) {
    const p = part.construction.params;
    const g = new THREE.Group();
    const W = p.width, M = part.material;
    const ins = p.insert_material ?? M, stripeM = p.stripe_material ?? M, trimM = p.trim_material ?? 'mat-trim-dark-bronze';
    // bolstered section: across the width, base thickness `t`, bolsters rise by `b` over `bw` at each side
    const section = (w, t, b, bw, n = 28, round = 18) => {
      const top = [], bottom = [];
      for (let k = 0; k <= n; k++) {
        const z = -w / 2 + (w * k) / n, a = Math.abs(z);
        const edge = Math.max(0, a - (w / 2 - round));
        const bol = b * smoothstepJS(w / 2 - bw, w / 2 - bw * 0.35, a) * (1 - 0.35 * smoothstepJS(w / 2 - bw * 0.35, w / 2, a));
        top.push([z, t + bol - (edge > 0 ? round - Math.sqrt(Math.max(0, round * round - edge * edge)) : 0)]);
        bottom.push([z, edge > 0 ? round * 0.5 - Math.sqrt(Math.max(0, (round * 0.5) ** 2 - Math.min(edge, round * 0.5) ** 2)) : 0]);
      }
      return [...bottom, ...top.reverse()];
    };
    const ring = (sec, map) => sec.map(([a, b]) => map(a, b));
    const shell = (rings, mat, name) => {
      const zones = gridToZones(rings, { closedRing: true });
      const pos = zones.get('default') || [];
      pos.push(...capPolygon(rings[0], true), ...capPolygon(rings.at(-1), false));
      const geo = finalizeGeometry(pos, { creaseDeg: 60 });
      return meshOf(geo, mat, `${part.id}__${name}`);
    };
    const cd = p.cushion_depth, ct = p.cushion_thickness, bh = p.back_height, bt = p.back_thickness;
    // cushion: stations along depth (x: front = +cd/2), front edge rolls down, rear slightly lower
    const cr = [];
    const NS = 14;
    for (let i = 0; i <= NS; i++) {
      const f = i / NS, x = -cd / 2 + cd * f;
      const roll = f > 0.85 ? Math.sin(((f - 0.85) / 0.15) * Math.PI / 2) : 0;
      const t = ct * (1 - 0.35 * roll) - 8 * (1 - f);
      const w = W * (0.94 + 0.06 * Math.sin(f * Math.PI));
      cr.push(ring(section(w, t, p.cushion_bolster ?? 38, W * 0.2), (z, y) => [x, y * (1 - 0.15 * roll), z]));
    }
    // order rings so normals face outward (gridToZones winding) - reverse each ring if needed
    g.add(shell(cr, M, 'cushion'));
    // insert panel on the cushion (perforated/quilted material) + centre stripe
    const ir = [];
    for (let i = 0; i <= 8; i++) {
      const f = 0.12 + (0.7 * i) / 8, x = -cd / 2 + cd * f;
      const t = ct - 8 * (1 - f) + 2.5;
      ir.push(ring(section(W * 0.5, 3, 0, 1, 14, 6), (z, y) => [x, t + y - 1.5, z]));
    }
    g.add(shell(ir, ins, 'cushion-insert'));
    // backrest group: pivot at the rear of the cushion
    const back = new THREE.Group(); back.position.set(-cd / 2 + 18, ct * 0.75, 0); back.rotation.z = (p.recline_deg ?? 20) * deg; g.add(back);
    const br = [];
    const NB = 20;
    for (let i = 0; i <= NB; i++) {
      const f = i / NB, y = bh * f;
      const waist = 1 - 0.1 * Math.sin(Math.min(1, f / 0.7) * Math.PI);       // waisted at the lumbar
      const wing = f > 0.72 ? 0.06 * Math.sin(((f - 0.72) / 0.28) * Math.PI) : 0; // shoulder wing
      const topRound = f > 0.92 ? Math.sqrt(Math.max(0.05, 1 - ((f - 0.92) / 0.08) ** 2)) : 1;
      const w = W * (waist + wing) * (0.6 + 0.4 * topRound);
      const t = bt * (0.75 + 0.25 * Math.sin(f * Math.PI)) * topRound;
      br.push(ring(section(w, t, (p.back_bolster ?? 52) * (f < 0.85 ? 1 : 0.4), W * 0.2), (z, x) => [x - bt, y, z]));
    }
    back.add(shell(br, M, 'back'));
    const bi = [];
    for (let i = 0; i <= 10; i++) {
      const f = 0.1 + (0.62 * i) / 10, y = bh * f;
      const t = bt * (0.75 + 0.25 * Math.sin(f * Math.PI)) - bt + 2.5;
      bi.push(ring(section(W * 0.48, 3, 0, 1, 14, 6), (z, x) => [t + x - 1.5, y, z]));
    }
    back.add(shell(bi, ins, 'back-insert'));
    const stripe = meshOf(new RoundedBoxGeometry(4, bh * 0.62, 40, 2, 1.8), stripeM, `${part.id}__stripe`);
    stripe.position.set(bt * 0.0 + 4 + bt * 0.25 - bt * 0.25, bh * 0.41, 0); back.add(stripe);
    const plate = meshOf(new RoundedBoxGeometry(4, 20, 150, 2, 1.8), trimM, `${part.id}__name-plate`);
    plate.position.set(4, bh * 0.86, 0); back.add(plate);
    if (p.headrest !== false) {
      const hh = p.headrest_height ?? 210, hw = p.headrest_width ?? 270, hd = p.headrest_depth ?? 110;   // headrest_depth: opt-in (default 110)
      const hr = [];
      for (let i = 0; i <= 12; i++) {
        const f = i / 12, y = bh + 70 + hh * f;
        const k = Math.sqrt(Math.max(0.06, 1 - ((2 * f - 1) ** 6)));
        hr.push(ring(Array.from({ length: 24 }, (_, j) => { const a = (j / 24) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.4 * hw / 2 * k, Math.sign(sn) * Math.abs(sn) ** 0.4 * hd / 2 * k]; }), (z, x) => [x - bt * 0.45, y, z]));
      }
      back.add(shell(hr, M, 'headrest'));
      for (const sd of [-1, 1]) { const post = meshOf(new THREE.CylinderGeometry(6, 6, 90, 10), 'mat-trim-satin-metal', `${part.id}__post`); post.position.set(-bt * 0.45, bh + 40, sd * 70); back.add(post); }
    }
    if (p.pedestal) {
      const base = meshOf(new RoundedBoxGeometry(cd * 0.8, p.pedestal, W * 0.75, 3, 10), 'mat-plastic-textured-black', `${part.id}__base`);
      base.position.set(0, -p.pedestal / 2, 0); g.add(base);
    }
    g.position.set(...p.position);
    return g;
  },

  // Bent sheet-metal plate (skid plates, guards, brackets). The plate follows a side-view path
  // (u, v), spans +/-half_width across the vehicle with rounded plan corners and rolled edges, and
  // carries pressed ribs, bolts, slots, recovery hooks and holes - each its own mesh/material.
  bent_plate(part, ctx) {
    const p = part.construction.params;
    const g = new THREE.Group();
    const raw = p.path_uv.map(([u, v]) => [ctx.bpx.mapU(u), v]);
    const path = smoothPolyline(raw, p.samples ?? 60, false);
    // arc-length parameterisation
    const L = [0];
    for (let i = 1; i < path.length; i++) L.push(L[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const total = L.at(-1);
    const frame = (i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
      const t = [tx / l, ty / l];
      const n = [t[1], -t[0]]; // outward (front/down) side for a path running front -> rear
      return { t, n: p.flip_normal ? [-n[0], -n[1]] : n };
    };
    const at = (f) => { // point + frame at arc fraction f
      const d = f * total; let i = 1; while (i < L.length - 1 && L[i] < d) i++;
      const k = (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1);
      const P = [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * k, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * k];
      return { P, ...frame(i) };
    };
    const th = p.thickness ?? 6, zh = p.half_width, rc = p.corner_radius ?? 60, roll = p.edge_roll ?? 0;
    // half-width along the path: rounded plan corners at the rear end and optional taper
    const halfAt = (f) => {
      const d = (1 - f) * total; // distance from the rear edge
      const taper = 1 - (p.taper ?? 0) * f;
      return d < rc ? zh * taper - (rc - Math.sqrt(Math.max(0, rc * rc - (rc - d) ** 2))) : zh * taper;
    };
    const NZ = 24;
    const rings = [];
    for (let i = 0; i < path.length; i++) {
      const { n } = frame(i), P = path[i], f = L[i] / total, hw = halfAt(f);
      const ring = [];
      // bow (opt-in): plan / cross curvature, the plate's edges set back by bow.x and dropped by bow.y (mm at |z| = hw,
      // quadratic across, each [start, end] along the path) - a windscreen wrapping round in plan; absent = flat across
      const bw = p.bow, bx = bw ? (bw.x?.[0] ?? 0) + ((bw.x?.[1] ?? 0) - (bw.x?.[0] ?? 0)) * f : 0, by = bw ? (bw.y?.[0] ?? 0) + ((bw.y?.[1] ?? 0) - (bw.y?.[0] ?? 0)) * f : 0;
      const push = (o, z) => { const q = bw ? (z / (hw || 1)) ** 2 : 0; ring.push([P[0] + n[0] * o - bx * q, P[1] + n[1] * o - by * q, z]); };
      // outer face (+th/2), side edges rolled inward by `roll`, inner face (-th/2)
      for (let k = 0; k <= NZ; k++) { const z = -hw + (2 * hw * k) / NZ, e = Math.max(0, Math.abs(z) - (hw - roll)); push(th / 2 - (roll ? e * e / roll : 0), z); }
      for (let k = NZ; k >= 0; k--) { const z = -hw + (2 * hw * k) / NZ, e = Math.max(0, Math.abs(z) - (hw - roll)); push(-th / 2 - (roll ? e * e / roll : 0), z); }
      rings.push(ring);
    }
    const zones = gridToZones(rings, { closedRing: true, flip: !!p.flip });
    const pos = zones.get('default') || [];
    pos.push(...capPolygon(rings[0], !p.flip), ...capPolygon(rings.at(-1), !!p.flip));
    const geo = finalizeGeometry(pos, { creaseDeg: 38 });
    if (p.uv_scale_mm) boxUV(geo, p.uv_scale_mm);
    g.add(meshOf(geo, part.material, `${part.id}__plate`));
    // orient a primitive whose local +Y axis should point along the plate normal at fraction f, position z
    const place = (geom, f, z, lift, mat, name, spin = 0) => {
      const { P, n, t } = at(f);
      const m = meshOf(geom, mat, `${part.id}__${name}`);
      const Y = new THREE.Vector3(n[0], n[1], 0), X = new THREE.Vector3(t[0], t[1], 0), Z = new THREE.Vector3().crossVectors(X, Y);
      const basis = new THREE.Matrix4().makeBasis(X, Y, Z);
      m.quaternion.setFromRotationMatrix(basis);
      if (spin) m.rotateY(spin);
      m.position.set(P[0] + n[0] * (th / 2 + lift), P[1] + n[1] * (th / 2 + lift), z);
      g.add(m);
      return m;
    };
    // pressed ribs: raised beads following the path between f0..f1 at given z
    for (const r of p.ribs ?? []) {
      const pts = [], N = 40;
      for (let k = 0; k <= N; k++) { const f = r.f[0] + ((r.f[1] - r.f[0]) * k) / N, { P, n } = at(f); pts.push([P[0] + n[0] * (th / 2 - r.radius * 0.45), P[1] + n[1] * (th / 2 - r.radius * 0.45), r.z]); }
      const sec = Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return [r.radius * Math.cos(a), r.radius * Math.sin(a)]; });
      g.add(meshOf(finalizeGeometry(sweep(pts, sec, { up: [0, 0, 1] }), { creaseDeg: 60 }), part.material, `${part.id}__rib`));
    }
    // bolts: flanged hex heads
    for (const b of p.bolts ?? []) for (const z of b.z) {
      place(new THREE.CylinderGeometry(b.size * 0.9, b.size * 0.9, 2, 20), b.f, z, 1, p.washer_material ?? 'mat-trim-satin-metal', 'washer');
      place(new THREE.CylinderGeometry(b.size * 0.55, b.size * 0.55, b.size * 0.55, 6), b.f, z, 2 + b.size * 0.27, p.bolt_material ?? 'mat-trim-anodized-dark', 'bolt');
    }
    // slots / drain holes: dark recessed stadium inserts (read as openings)
    for (const h of p.holes ?? []) for (const z of h.z) {
      const w = h.size[0], d = h.size[1], r = Math.min(w, d) / 2;
      const shape = new THREE.Shape();
      shape.absarc(-w / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false); shape.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
      const hg = new THREE.ShapeGeometry(shape, 12); hg.rotateX(-Math.PI / 2); hg.rotateY(Math.PI / 2);
      place(hg, h.f, z, 0.6, p.hole_material ?? 'mat-grille-backing', 'hole');
      const rimShape = shape.clone(); const inner = new THREE.Path(); inner.absarc(-w / 2 + r, 0, r - 3, Math.PI / 2, Math.PI * 1.5, false); inner.absarc(w / 2 - r, 0, r - 3, -Math.PI / 2, Math.PI / 2, false); rimShape.holes.push(inner);
      const rg = new THREE.ExtrudeGeometry(rimShape, { depth: 2.5, bevelEnabled: false, curveSegments: 12 }); rg.rotateX(-Math.PI / 2); rg.rotateY(Math.PI / 2);
      place(rg, h.f, z, 0, part.material, 'hole-rim');
    }
    // recovery hooks: open hook (torus arc) with a base block, pointing forward through a slot
    for (const k of p.hooks ?? []) for (const z of k.z) {
      // loop in the plane of the plate normal (local +Y, forward) and path tangent: protrudes forward, open at the bottom
      const hook = new THREE.TorusGeometry(k.radius, k.tube, 14, 40, Math.PI * 1.4);
      hook.rotateZ(Math.PI * 0.3); hook.translate(0, k.radius + k.tube, 0);
      place(hook, k.f, z, 0, p.hook_material ?? 'mat-tow-hook', 'hook');
      place(new RoundedBoxGeometry(k.tube * 3.2, k.tube * 2, k.tube * 3.2, 2, 4), k.f, z, k.tube, p.hook_material ?? 'mat-tow-hook', 'hook-base');
    }
    if (p.plan_bulge) { // wrap the whole plate (and its fittings) back at the ends to follow the bumper plan
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry = o.geometry.clone(); o.geometry.applyMatrix4(o.matrix); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
        const a = o.geometry.getAttribute('position');
        for (let i = 0; i < a.count; i++) { const t = a.getZ(i) / zh; a.setX(i, a.getX(i) - p.plan_bulge * t * t); }
        o.geometry.computeVertexNormals();
      });
    }
    return g;
  },

  // Group-only node (closure pivots / assembly sub-roots); children are attached by assembly.
  // Flat or gently curved panel with 0..1 UVs for photo decals (screens, console tops, grilles). The panel is built
  // in its local Y (height) / Z (width) plane facing -X (rearward, into the cabin), curved round local Y by `bow_mm`
  // (centre forward), then rotated by rotation_deg and placed at center. flip_u mirrors the image across the width.
  image_panel(part) {
    const p = part.construction.params;
    const [w, h] = p.size, nu = p.segments ?? 24;
    const geo = new THREE.PlaneGeometry(w, h, nu, 1);
    const a = geo.getAttribute('position');
    const pos = [];
    for (let i = 0; i < a.count; i++) { // plane XY -> panel ZY facing -X
      const x = a.getX(i), y = a.getY(i);
      const t = x / (w / 2);
      pos.push(-(p.bow_mm ?? 0) * (1 - t * t), y, p.flip_u ? x : -x); // image u runs vehicle-left -> right as seen from the cabin
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    { const uv = geo.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); } // glTF: v = 0 at the image top
    if (!p.flip_u) { const ix = geo.index.array; for (let k = 0; k < ix.length; k += 3) { const t2 = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t2; } } // face -X
    geo.computeVertexNormals();
    const m = meshOf(geo, part.material, part.id);
    m.position.set(...p.center);
    if (p.rotation_deg) m.rotation.set(...p.rotation_deg.map((d) => d * deg));
    const g = new THREE.Group(); g.add(m); return g;
  },
  group() { return new THREE.Group(); },
};

function smooth3(path, n) {
  const c = new THREE.CatmullRomCurve3(path.map((p) => V(p)));
  return c.getSpacedPoints(n).map((p) => p.toArray());
}

function smoothstepJS(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// Superellipse section points (n: 2 = ellipse, higher = squarer), centred at (cu, cv)
function superellipse({ w, h, n = 4, cu = 0, cv = 0, top_flat = 0 }, count = 32) {
  return Array.from({ length: count }, (_, k) => {
    const a = (k / count) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    let v = (h / 2) * Math.sign(s) * Math.abs(s) ** (2 / n);
    if (top_flat && s > 0) v = Math.min(v, (h / 2) * (1 - top_flat) + (h / 2) * top_flat * Math.abs(s) ** (2 / (n * 2)));
    return [cu + (w / 2) * Math.sign(c) * Math.abs(c) ** (2 / n), cv + v];
  });
}

function loftPositions(p, ctx) {
  const axis = p.axis ?? 'x';
  const count = p.section_points ?? 36;
  // resolve stations; interpolate numeric section params smoothly between stations (Catmull-Rom on params)
  const st = p.stations.map((s0) => ({ ...s0, t: p.t_is_u ? ctx.bpx.mapU(s0.t) : s0.t }));
  const keys = ['w', 'h', 'n', 'cu', 'cv', 'top_flat'];
  const N = p.samples ?? Math.max(st.length * 6, 24);
  const lerpSt = (f) => {
    const x = f * (st.length - 1), i = Math.min(st.length - 2, Math.floor(x)), u = x - i;
    const a = st[Math.max(0, i - 1)], b = st[i], c = st[i + 1], d = st[Math.min(st.length - 1, i + 2)];
    const cr = (k) => { const p0 = a[k] ?? b[k], p1 = b[k], p2 = c[k], p3 = d[k] ?? c[k]; if (p1 === undefined) return undefined; return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u); };
    const o = { t: cr('t') };
    for (const k of keys) { const v = cr(k); if (v !== undefined) o[k] = v; }
    return o;
  };
  const rings = [];
  for (let i = 0; i <= N; i++) {
    const s1 = lerpSt(i / N);
    // end caps rounded: shrink the first/last few rings
    const ef = p.round_ends ? Math.min(1, Math.sqrt(Math.min(i, N - i) / Math.max(1, p.round_ends))) : 1;
    const sec = superellipse({ ...s1, w: s1.w * (0.35 + 0.65 * ef), h: s1.h * (0.35 + 0.65 * ef) }, count);
    rings.push(sec.map(([a, b]) => (axis === 'x' ? [s1.t, b, a] : axis === 'z' ? [a, b, s1.t] : [a, s1.t, b])));
  }
  // winding: make the ring orientation consistent with the loft direction so faces point outward
  const zones = gridToZones(rings, { closedRing: true, flip: (axis === 'x') !== (p.flip ?? false) });
  const pos = zones.get('default') || [];
  pos.push(...capPolygon(rings[0], axis !== 'x'), ...capPolygon(rings.at(-1), axis === 'x'));
  return pos;
}
