// Section-loft vehicle body shell, generated from orthographic blueprint envelopes.
//
// The lower body is lofted from cross-section rings at stations along the side-view u axis.
// Each half-ring (z >= 0) runs bottom-centre -> wheel well -> arch -> side -> shoulder -> top ->
// cavity wall -> cavity floor -> top-centre, with a fixed point count per segment so stations
// correspond. Wheel arches, the cabin opening and the bed are expressed as segments that
// collapse to zero size where they do not apply (degenerate triangles are dropped).
// The greenhouse (cabin top) is a second loft between belt line and roof.
// Every quad is classified into a named zone by declarative rules (spec.body_shell.zones),
// zones become parts. DWG view polylines are projected onto the shell as panel-seam ribbons.
import { THREE, interp, smoothTable, pointInPolygon, gridToZones, mirrorPositionsZ, ribbon, capConcave, toCreasedNormals } from './geom.mjs';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

// Ring point counts per segment. body_shell.fairing.rows overrides them (denser rows resolve sculpted creases and the
// bonnet/deck top; the defaults are the original counts).
const DEFAULT_ROWS = { bottom: 5, well: 3, arch: 3, side: 32, shoulder: 8, top: 5, cavity_wall: 4, cavity_floor: 6, g_side: 30, g_edge: 7, g_roof: 9 };

function segNames(spec) {
  const names = [];
  spec.forEach(([n, c]) => { for (let k = 0; k < c; k++) names.push(n); });
  return names; // name of the quad strip starting at point j
}


// ---- surface sculpting from blueprint character lines -------------------------------------------
// Returns d(u, v) in mm (+ = outward along the section normal). Arch flares: the plan envelope
// already contains the flare bulge, so everything outside the flare band is pulled in by
// `amount`; inside the band (opening -> flare edge) the surface stays proud, blending to flush at
// the outer sculpt line. Regions: the surface below a traced line is offset (insets/tucks).
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function radialTable(curve, cu, cv, bins = 180, smoothDeg = 0) {
  // radius of `curve` along rays from (cu, cv), indexed by angle 0..180deg (upper half-plane)
  const r = new Array(bins + 1).fill(null);
  for (let i = 0; i < curve.length - 1; i++) {
    const [u0, v0] = curve[i], [u1, v1] = curve[i + 1];
    const n = Math.max(2, Math.ceil(Math.hypot(u1 - u0, v1 - v0) / 4));
    for (let k = 0; k <= n; k++) {
      const u = u0 + ((u1 - u0) * k) / n, v = v0 + ((v1 - v0) * k) / n;
      let a = (Math.atan2(v - cv, u - cu) * 180) / Math.PI;
      if (a < -30) a += 360;
      const b = Math.round(Math.max(0, Math.min(180, a)) * (bins / 180));
      const rr = Math.hypot(u - cu, v - cv);
      if (r[b] === null || rr < r[b]) r[b] = rr;
    }
  }
  // fill gaps from neighbours
  for (let i = 0; i <= bins; i++) if (r[i] === null) { let a = i, b = i; while (a > 0 && r[a] === null) a--; while (b < bins && r[b] === null) b++; r[i] = r[a] ?? r[b]; }
  if (smoothDeg > 0) { // faired arch curves: Gaussian over angle + linear interpolation between bins (no 1-degree steps)
    const sb = (smoothDeg * bins) / 180, R = Math.ceil(3 * sb), src = r.slice();
    for (let i = 0; i <= bins; i++) { let a = 0, w = 0; for (let k = -R; k <= R; k++) { const j = i + k; if (j < 0 || j > bins) continue; const ww = Math.exp(-0.5 * (k / sb) ** 2); a += src[j] * ww; w += ww; } r[i] = a / w; }
    return (ang) => { const x = Math.max(0, Math.min(180, ang)) * (bins / 180), i = Math.min(bins - 1, Math.floor(x)), f = x - i; return r[i] * (1 - f) + r[i + 1] * f; };
  }
  return (ang) => r[Math.round(Math.max(0, Math.min(180, ang)) * (bins / 180))];
}
export function makeSculpt(sc, bpx) {
  if (!sc) return null;
  const arches = (sc.arches ?? []).map((a) => {
    const [cu, cv] = a.center_uv;
    const sd = a.smooth_deg ?? sc.arch_smooth_deg ?? 0;
    // `profile` [[dr, d], ...]: offset (mm, + outward) by radial distance from the flare edge (dr > 0 outside it), C1;
    // replaces amount/lip_proud. A slope break at dr = 0 makes a defined flare lip; the last value applies beyond.
    const __pf = a.profile ? smoothTable(a.profile, { step: 1 }) : null;
    return { ...a, __pf, cu, cv, rEdge: radialTable(a.flare_edge, cu, cv, 180, sd), rOuter: radialTable(a.outer, cu, cv, 180, sd), uMin: Math.min(...a.outer.map((p) => p[0])), uMax: Math.max(...a.outer.map((p) => p[0])) };
  });
  const lineAt = (line, u) => interp(line, u);
  const regions = (sc.regions ?? []).map((r) => {
    const line = [...r.below_line].sort((a, b) => a[0] - b[0]);
    // `profile` [[dv, d], ...]: offset d (mm, + outward) as a function of the distance below the line (dv < 0 above it),
    // C1 cubic between samples; a slope break at dv = 0 is a crisp character line when a ring row sits on the line (`pin`)
    const prof = r.profile ? smoothTable(r.profile, { step: 2 }) : null;
    return { ...r, line, lineFn: r.line_smooth_mm != null ? smoothTable(line, { smooth: r.line_smooth_mm, step: 8 }) : (u) => interp(line, u), prof, pr: r.profile ? [r.profile[0][0], r.profile.at(-1)[0]] : null };
  });
  return (u, v) => {
    let d = 0;
    for (const a of arches) {
      const wu = smoothstep(a.uMin - a.u_ramp, a.uMin, u) * (1 - smoothstep(a.uMax, a.uMax + a.u_ramp, u));
      if (wu <= 0 && !(a.__pf && !a.u_window)) continue;
      let ang = (Math.atan2(v - a.cv, u - a.cu) * 180) / Math.PI;
      if (ang < -30) ang += 360;
      const r = Math.hypot(u - a.cu, v - a.cv);
      const re = a.rEdge(ang), ro = a.rOuter(ang);
      // profile arches are bounded radially by the profile itself (no u window, which cut its tail along a vertical line)
      if (a.__pf) { d += a.__pf(r - re) * (a.u_window ? wu : 1) * (a.scale_by_angle ? interp(a.scale_by_angle, ang) : 1); continue; }
      const m = r <= re ? 1 : 1 - smoothstep(re, Math.max(ro, re + 1), r);
      d -= a.amount * wu * (1 - m);
      if (a.lip_proud && r <= re + 4) d += a.lip_proud * wu * (1 - smoothstep(re - 4, re + 4, r)); // arch lip stands proud of the flare
    }
    for (const g of regions) {
      if (u < g.u[0] - g.u_ramp || u > g.u[1] + g.u_ramp) continue;
      const wu = smoothstep(g.u[0] - g.u_ramp, g.u[0], u) * (1 - smoothstep(g.u[1], g.u[1] + g.u_ramp, u));
      const below = g.lineFn(u) - v; // > 0 when the point is below the line
      if (g.prof) { if (below >= g.pr[0] && below <= g.pr[1]) d += g.prof(below) * wu * (g.scale ?? 1); else if (below > g.pr[1] && g.hold) d += g.prof(g.pr[1]) * wu * (g.scale ?? 1); continue; }
      // `ramp`: crease at the line, surface tucks in progressively to `offset` over `ramp` mm below it
      const t = g.ramp ? smoothstep(0, g.blend, below) * Math.min(1, Math.max(0, below / g.ramp)) : smoothstep(-g.blend / 2, g.blend / 2, below);
      d += g.offset * wu * t;
    }
    return d;
  };
}

// Lines that pin a ring row (crisp sculpted creases): regions with `pin: true`, as [u => v] functions with their mean v.
function pinnedLines(sc) {
  return (sc?.regions ?? []).filter((r) => r.pin).map((r) => {
    const line = [...r.below_line].sort((a, b) => a[0] - b[0]);
    const fn = r.line_smooth_mm != null ? smoothTable(line, { smooth: r.line_smooth_mm, step: 8 }) : (u) => interp(line, u);
    return { fn, u: r.u ?? [line[0][0], line.at(-1)[0]], ramp: r.u_ramp ?? 100, mean: line.reduce((a, p) => a + p[1], 0) / line.length };
  });
}

// Curves consumed by sculpting are real geometry now; return them so seams can skip them.
export function sculptCurves(sc) {
  if (!sc) return [];
  return [...(sc.arches ?? []).flatMap((a) => [a.flare_edge, a.outer, ...(a.opening ? [a.opening] : [])]), ...(sc.regions ?? []).map((r) => r.below_line)];
}

export function buildBodyShell(cfg, bpx, dims) {
  const { mapU } = bpx;
  // fairing (opt-in, body_shell.fairing): C1 smoothed tables instead of piecewise-linear ones, denser rows, pinned
  // crease rows, cubic relief profiles. Without it the loft is built exactly as before.
  const F = cfg.fairing ?? null;
  const RC = { ...DEFAULT_ROWS, ...(F?.rows ?? {}) };
  const SEG_LOWER = [['bottom', RC.bottom], ['well', RC.well], ['arch', RC.arch], ['side', RC.side], ['shoulder', RC.shoulder], ['top', RC.top], ['cavity_wall', RC.cavity_wall], ['cavity_floor', RC.cavity_floor]];
  const SEG_GH = [['g_side', RC.g_side], ['g_edge', RC.g_edge], ['g_roof', RC.g_roof]];
  const SIDE_ROWS = RC.side;
  const tsm = (name) => { const t = F?.table_smooth_mm; return typeof t === 'number' ? t : t?.[name] ?? t?.default ?? 0; };
  const T = F ? (tbl, name) => smoothTable(tbl, { smooth: tsm(name), step: F.table_step_mm ?? 8 }) : (tbl) => (u) => interp(tbl, u);
  const bottom = T(cfg.bottom, 'bottom'), topC = T(cfg.top_center, 'top_center');
  const shoulderR = cfg.shoulder_radius_by_u ? T(cfg.shoulder_radius_by_u, 'shoulder_radius') : null;

  // plan half-width (smoothed) and normalised front section profile
  const planTbl = bpx.planHalfTable(220, cfg.plan_half.exclude_u || []);
  const planRaw = (u) => interp(planTbl, u);
  // plan smoothing: default 5-tap +-50 mm box; plan_half.smooth_mm sets a wider Gaussian (removes drawing noise)
  const pSm = cfg.plan_half.smooth_mm ?? 0;
  let plan = (u) => {
    let s = 0, n = 0;
    if (pSm) { for (let k = -12; k <= 12; k++) { const w = Math.exp(-0.5 * (k / 6) ** 2); s += planRaw(u + (k * pSm) / 6) * w; n += w; } }
    else for (let k = -2; k <= 2; k++) { s += planRaw(u + k * 25); n++; }
    // scale_by_u [[u, k], ...]: plan width multiplier varying along the car (silhouette fit, gen/fit_shell.py)
    const su = cfg.plan_half.scale_by_u ? smoothTable(cfg.plan_half.scale_by_u, { smooth: 150, step: 10 })(u) : 1;
    return Math.max(cfg.plan_half.min ?? 200, (s / n) * (cfg.plan_half.scale ?? 1) * su);
  };
  if (F) { // C1 plan: sample the smoothed plan densely and evaluate with cubic Hermite
    const [a, b] = cfg.u_range, st = F.table_step_mm ?? 8, tb = [];
    for (let u = a; u < b + st; u += st) tb.push([Math.min(u, b), plan(Math.min(u, b))]);
    const pf = smoothTable(tb, { smooth: tsm('plan'), step: st }); plan = pf;
  }
  let fp = bpx.frontProfile(cfg.section_profile.bins ?? 90).filter(([y]) => y >= cfg.section_profile.y_range[0] && y <= cfg.section_profile.y_range[1]);
  if (cfg.section_profile.smooth_mm) { // Gaussian smoothing of the half-width profile along the height
    const sm = cfg.section_profile.smooth_mm, src = fp.slice();
    fp = src.map(([y]) => { let s = 0, n = 0; for (const [y2, z2] of src) { const w = Math.exp(-0.5 * ((y2 - y) / sm) ** 2); s += z2 * w; n += w; } return [y, s / n]; });
  }
  const fpMax = Math.max(...fp.map((r) => r[1]));
  const fpFn = F ? smoothTable(fp, { step: 4 }) : (y) => interp(fp, y);
  // upper_fullness k: section half-width ratio r -> r^(1/k) (k > 1 = fuller, rounder shoulders and tumblehome)
  const fullK = cfg.section_profile.upper_fullness ?? 1;
  const prof = (y) => { const r = prof0(y); return fullK === 1 ? r : Math.pow(Math.max(0, r), 1 / fullK); };
  const prof0 = (y) => {
    const y0 = cfg.section_profile.y_range[0];
    if (F && y <= y0) { // eased into the `below` scale over below_ramp_mm (a hard step showed as a ledge on every door)
      const t = smoothstep(0, cfg.section_profile.below_ramp_mm ?? 60, y0 - y);
      return (fpFn(y0) / fpMax) * (1 - (1 - (cfg.section_profile.below ?? 1)) * t);
    }
    if (y <= y0) return (fpFn(y0) / fpMax) * (cfg.section_profile.below ?? 1);
    return fpFn(y) / fpMax;
  };

  // section_profile.by_u (opt-in): [{u, profile: [[y, half], ...]}, ...] - measured sections at chosen stations (e.g. lifted
  // from wireframe shut lines), each normalised by its own maximum and blended along u (smoothstep between neighbours);
  // replaces the single front-view profile, so a waisted body can swell over the wheels. Absent: the profile above.
  const byU = cfg.section_profile.by_u
    ? cfg.section_profile.by_u.map((s) => {
      // resampled every 5 mm and Gaussian-smoothed by section_profile.smooth_mm (raw piecewise tables banded in reflections)
      const raw = s.profile, sm = cfg.section_profile.smooth_mm ?? 0, ys = [];
      for (let y = raw[0][0]; y <= raw.at(-1)[0]; y += 5) ys.push(y);
      let t0 = ys.map((y) => [y, interp(raw, y)]);
      if (sm) t0 = t0.map(([y]) => { let a = 0, n = 0; for (const [y2, h2] of t0) { const w = Math.exp(-0.5 * ((y2 - y) / sm) ** 2); a += h2 * w; n += w; } return [y, a / n]; });
      const m = Math.max(...t0.map((r) => r[1])); const t = t0.map(([y, h]) => [y, h / m]); return { u: s.u, f: F ? smoothTable(t, { step: 4 }) : (y) => interp(t, y), y0: t[0][0], y1: t.at(-1)[0] }; }).sort((a, b) => a.u - b.u)
    : null;
  const profAt = (y, u) => {
    if (!byU) return prof(y);
    const ev = (s) => s.f(Math.min(Math.max(y, s.y0), s.y1)) * (y < s.y0 ? (cfg.section_profile.below ?? 1) : 1);
    if (u <= byU[0].u) return ev(byU[0]);
    if (u >= byU.at(-1).u) return ev(byU.at(-1));
    let i = 0; while (u > byU[i + 1].u) i++;
    const t = smoothstep(byU[i].u, byU[i + 1].u, u);
    return ev(byU[i]) * (1 - t) + ev(byU[i + 1]) * t;
  };
  // outline (measured-section) mode normally leaves the side sculpt off (the sections carry the form); sculpt.on_outline
  // (opt-in) applies the character lines (crease regions, arches) on top of the measured sections
  const sculpt = cfg.outline_sections && !cfg.sculpt?.on_outline ? null : makeSculpt(cfg.sculpt, bpx);
  if (!sculpt && cfg.outline_sections && (cfg.sculpt?.regions?.length || cfg.sculpt?.arches?.length))
    console.warn(`  warning: body_shell.sculpt has ${cfg.sculpt.regions?.length ?? 0} regions / ${cfg.sculpt.arches?.length ?? 0} arches but outline mode leaves them off (set sculpt.on_outline)`);
  // ---- outline loft (body_shell.outline_sections: [{u, pts: [[z, y], ...]}], left half, bottom-outer -> top-centre) ----
  // Measured cross-sections (e.g. sliced from a reference scan / model): each station is resampled to OL_N points by arc
  // length; a station between two measured ones blends them point-for-point. The lower ring's side/shoulder/top rows and
  // the greenhouse rings then follow the outline exactly (sculpt tables are not used in this mode).
  const OL_N = 240;
  const resampleArc = (pts, n) => {
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const out = []; let j = 0;
    for (let k = 0; k < n; k++) { const t = (L.at(-1) * k) / (n - 1); while (j < L.length - 2 && L[j + 1] < t) j++; const f = (t - L[j]) / Math.max(1e-9, L[j + 1] - L[j]); out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]); }
    return out;
  };
  // outline_presampled (opt-in): every station already carries OL_N points in corresponding order (e.g. uniform in angle
  // about a centreline point, DB12 gen/hull_sections.py); arc-length re-sampling slides the correspondence wherever one
  // station wiggles and showed as streaks along the doors
  const OLS = cfg.outline_sections ? cfg.outline_sections.map((s) => ({ u: s.u, p: cfg.outline_presampled && s.pts.length === OL_N ? s.pts.map((q) => [q[0], q[1]]) : resampleArc(s.pts, OL_N) })).sort((a, b) => a.u - b.u) : null;
  // optional: gaussian-smooth each resampled point's path along u (outline_smooth_stations = sigma in stations). Points are
  // matched between stations by arc-length fraction, which jitters by a few mm and shows as jagged reflection lines.
  if (OLS && cfg.outline_smooth_stations > 0) {
    const sg = cfg.outline_smooth_stations, R = Math.ceil(3 * sg), w = [];
    for (let d = -R; d <= R; d++) w.push(Math.exp(-0.5 * (d / sg) ** 2));
    const src = OLS.map((s) => s.p.map((q) => [q[0], q[1]]));
    // outline_smooth_hold: [[u0, u1], ...] stations kept as measured - a sharp edge that ends between two stations (a ducktail
    // lip: 907 mm at one station, 780 at the next) was smeared ~30 mm forward and its up-flick flattened by the u-smoothing
    const hold = (u) => (cfg.outline_smooth_hold || []).some(([a, b]) => u >= a && u <= b);
    // outline_smooth_extra: [[u0, u1, sigma], ...] stronger smoothing of the point paths over a range (a near-flat face whose
    // sections change outline topology - plate panel, diffuser - so arc-length matching slides points and twists the surface)
    const sigAt = (u) => { for (const [a, b, sgx] of cfg.outline_smooth_extra || []) if (u >= a && u <= b) return sgx; return sg; };
    for (let i = 0; i < OLS.length; i++) {
      if (hold(OLS[i].u)) continue;
      const si = sigAt(OLS[i].u), Ri = Math.ceil(3 * si);
      OLS[i].p = OLS[i].p.map((q, k) => {
        let sx = 0, sy = 0, sw = 0;
        for (let d = -Ri; d <= Ri; d++) { const j = Math.min(OLS.length - 1, Math.max(0, i + d)); if (hold(OLS[j].u) && j !== i) continue; const ww = Math.exp(-0.5 * (d / si) ** 2); sx += src[j][k][0] * ww; sy += src[j][k][1] * ww; sw += ww; }
        return [sx / sw, sy / sw];
      });
    }
  }
  // Catmull-Rom between measured stations (C1 along u; linear blending kinked the surface at every station)
  const outlineAt = (u) => {
    if (!OLS) return null;
    if (u <= OLS[0].u) return OLS[0].p; if (u >= OLS.at(-1).u) return OLS.at(-1).p;
    let i = 0; while (OLS[i + 1].u < u) i++;
    const P0 = OLS[Math.max(0, i - 1)], P1 = OLS[i], P2 = OLS[i + 1], P3 = OLS[Math.min(OLS.length - 1, i + 2)];
    const t = (u - P1.u) / (P2.u - P1.u), t2 = t * t, t3 = t2 * t;
    const c0 = -0.5 * t3 + t2 - 0.5 * t, c1 = 1.5 * t3 - 2.5 * t2 + 1, c2 = -1.5 * t3 + 2 * t2 + 0.5 * t, c3 = 0.5 * t3 - 0.5 * t2;
    return P1.p.map((q, k) => [P0.p[k][0] * c0 + q[0] * c1 + P2.p[k][0] * c2 + P3.p[k][0] * c3, P0.p[k][1] * c0 + q[1] * c1 + P2.p[k][1] * c2 + P3.p[k][1] * c3]);
  };
  // fractional index where the outline first reaches height y going up from its start (outer side)
  // param of the OUTERMOST crossing of height y (a measured outline may start on the underside near the centreline,
  // so the first crossing can be the floor, not the side); below every crossing -> nearest outer-half point
  const olParamAtY = (ol, y) => {
    let best = -1, bz = -Infinity, zm = 0, ym = -Infinity;
    for (const [z, yy] of ol) { zm = Math.max(zm, z); ym = Math.max(ym, yy); }
    if (y >= ym) return ol.length - 1;
    for (let i = 0; i < ol.length - 1; i++) {
      const a = ol[i][1], b = ol[i + 1][1];
      if ((a - y) * (b - y) <= 0 && a !== b) { const f = (y - a) / (b - a), z = ol[i][0] + (ol[i + 1][0] - ol[i][0]) * f; if (z > bz) { bz = z; best = i + f; } }
    }
    if (best >= 0) return best;
    let bi = 0, bd = Infinity;
    for (let i = 0; i < ol.length; i++) if (ol[i][0] > 0.5 * zm && Math.abs(ol[i][1] - y) < bd) { bd = Math.abs(ol[i][1] - y); bi = i; }
    return bi;
  };
  const olAt = (ol, t) => { const i = Math.min(ol.length - 2, Math.floor(t)), f = t - i; return [ol[i][0] + (ol[i + 1][0] - ol[i][0]) * f, ol[i][1] + (ol[i + 1][1] - ol[i][1]) * f]; };
  // n points evenly spaced by arc length on the outline between params ta (included) and tb (excluded), as [y, z]
  const olSpan = (ol, ta, tb, n) => {
    const P = [olAt(ol, ta)]; for (let i = Math.ceil(ta + 1e-9); i < tb; i++) P.push(ol[i]); P.push(olAt(ol, tb));
    const R = resampleArc(P, n + 1).slice(0, n); return R.map(([z, y]) => [y, z]);
  };
  const olSide = (ol, y) => olAt(ol, olParamAtY(ol, y))[0];
  // fixed row index per pinned height (side_breaks_v) / pinned crease line, allocated at mid-wheelbase
  const pinRefs = [];
  if (F) {
    const uRef = bpx.invX(-dims.wheelbase.value / 2);
    const yaRef = bottom(uRef), ysRef = topC(uRef) - Math.min(cfg.crown, (topC(uRef) - yaRef) * 0.1) - (shoulderR ? shoulderR(uRef) : cfg.shoulder_radius);
    const refs = [...(cfg.side_breaks_v ?? []).map((v) => ({ fn: () => v, mean: v })), ...pinnedLines(cfg.sculpt)];
    refs.sort((a, b) => a.mean - b.mean);
    let last = 0;
    for (const p of refs) {
      const k = Math.max(last + 1, Math.min(SIDE_ROWS - 1, Math.round((SIDE_ROWS * (p.mean - yaRef)) / (ysRef - yaRef))));
      if (k >= SIDE_ROWS) continue;
      pinRefs.push({ ...p, k }); last = k;
    }
  }
  // offset_x (opt-in): the arch circle's centre along X relative to its axle (an arch drawn slightly behind / ahead of the hub)
  const wheels = cfg.wheel_arches.map((w) => ({ ...w, X: (w.axle === 'front' ? 0 : -dims.wheelbase.value) + (w.offset_x ?? 0) }));
  const cavAt = (u) => cfg.cavities.find((c) => u >= c.u[0] && u <= c.u[1]);

  // ---- stations ------------------------------------------------------------------------
  const [u0, u1] = cfg.u_range;
  const st = new Set();
  for (let u = u0; u <= u1; u += cfg.station_step_u) st.add(+u.toFixed(2));
  st.add(u1);
  const addPair = (u) => { st.add(+(u - 0.5).toFixed(2)); st.add(+(u + 0.5).toFixed(2)); };
  cfg.cavities.forEach((c) => c.u.forEach(addPair));
  (cfg.extra_stations_u || []).forEach((u) => st.add(u));
  if (cfg.greenhouse_step_u) for (let u = cfg.greenhouse.u[0]; u <= cfg.greenhouse.u[1]; u += cfg.greenhouse_step_u) st.add(+u.toFixed(2));
  // dense stations through arches so the arch edge is smooth
  for (const w of wheels) {
    const ext = F?.arch_extra_mm ?? 0; // faired: keep the dense stations across the sculpted flare band too
    for (let a = -w.radius - ext; a <= w.radius + ext; a += cfg.arch_step_mm ?? 8) {
      // find u where mapU(u) = X + a
      const target = w.X + a;
      let lo = u0, hi = u1;
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (mapU(m) > target) lo = m; else hi = m; }
      st.add(+((lo + hi) / 2).toFixed(2));
    }
  }
  const stations = [...st].filter((u) => u >= u0 && u <= u1).sort((a, b) => a - b);

  // ---- lower body ring ---------------------------------------------------------------------
  const crownU = cfg.crown_by_u ? smoothTable(cfg.crown_by_u, { smooth: 120, step: 10 }) : null;
  function lowerRing(u) {
    const X = mapU(u);
    const yb = bottom(u), ytc = topC(u);
    const H = plan(u);
    // crown_by_u (opt-in): centre-to-shoulder top drop varying along the car (e.g. a strongly crowned rear deck)
    const crown = Math.min(crownU ? crownU(u) : cfg.crown, (ytc - yb) * (cfg.crown_max_frac ?? 0.1));   // crown_max_frac: opt-in cap (measured crowns up to ~20 % of the section)
    const yte = ytc - crown;
    const OL = outlineAt(u);
    const side = OL ? (y) => olSide(OL, y) : (y) => H * profAt(y, u);
    let r = Math.min(shoulderR ? shoulderR(u) : cfg.shoulder_radius, (yte - yb) * 0.35);
    const ys = yte - r;
    const zs = side(ys);
    const shoulderEndZ = Math.max(zs - r, 30);
    const crownY = (z) => yte + crown * (1 - Math.min(1, (z / shoulderEndZ) ** 2));
    // arch
    let ya = yb;
    for (const w of wheels) {
      const dx = X - w.X;
      // the opening stays arch_top_margin (default 40) below the shoulder start; a low wing crest over the wheel (DB12:
      // crest ~830 over a 773 arch top) needs less, or the cap pulls the opening down over the tyre (opt-in per model)
      if (Math.abs(dx) < w.radius) ya = Math.max(ya, Math.min(ys - (cfg.arch_top_margin ?? 40), w.center_y + Math.sqrt(w.radius ** 2 - dx * dx)));
    }
    let wellHalf = cfg.well_half;
    for (const w of wheels) if (Math.abs(X - w.X) < w.radius + 1 && w.well_half) wellHalf = w.well_half;
    const well = Math.min(wellHalf, side(yb) - 20);
    const cav = cavAt(u);
    // outside cavities the top runs shoulder -> innerZ on the `top` rows, then the (collapsed) cavity rows to the centre;
    // fairing.top_inner_frac moves innerZ inboard so the dense `top` rows carry the bonnet/deck creases and the cabin
    // floor-pan rows (same count, hidden) stay coarse
    const innerZ = cav ? Math.min(cav.inner_half, shoulderEndZ - 10) : shoulderEndZ * (F?.top_inner_frac ?? 0.6);
    const floorY = (z) => (cav ? cav.floor_v : crownY(z));
    const pts = [];
    const lerp = (a, b, t) => a + (b - a) * t;
    const seg = (n, f) => { for (let k = 0; k < n; k++) pts.push(f(k / n)); };
    seg(RC.bottom, (t) => [yb, well * t]);
    seg(RC.well, (t) => [lerp(yb, ya, t), well]);
    seg(RC.arch, (t) => [ya, lerp(well, side(ya), t)]);
    let rows;
    if (F) {
      // Pinned rows: each break height / pinned crease line keeps a fixed row index at every station, so the rows follow
      // the lines continuously along u instead of snapping (no stair-steps). Rows stay uniform between pins: hanging them
      // from the shoulder at a fixed pitch clamped them onto the arch top with slope breaks (sawtooth round the arches).
      const pins = [[0, ya], [SIDE_ROWS, ys]];
      for (const p of pinRefs) {
        // eased in/out over the region's u_ramp: a pin that switched on/off would make the rows jump between
        // neighbouring stations, and the quads between them would cut diagonally across the crease
        const wp = p.u ? smoothstep(p.u[0] - p.ramp, p.u[0], u) * (1 - smoothstep(p.u[1], p.u[1] + p.ramp, u)) : 1;
        if (wp <= 0) continue;
        const natural = ya + ((ys - ya) * p.k) / SIDE_ROWS;
        pins.push([p.k, Math.min(ys - 2, Math.max(ya, natural + (p.fn(u) - natural) * wp))]);
      }
      pins.sort((x, y) => x[0] - y[0]);
      for (let i = 1; i < pins.length; i++) pins[i][1] = Math.max(pins[i][1], pins[i - 1][1]); // monotone
      rows = Array.from({ length: SIDE_ROWS }, (_, k) => interp(pins, k));
    } else {
      // side rows: uniform, but the nearest row snaps to each break height so horizontal zone
      // boundaries (rocker, bumper line, gear-tunnel door bottom) are straight instead of stair-stepped
      rows = Array.from({ length: SIDE_ROWS }, (_, k) => lerp(ya, ys, k / SIDE_ROWS));
      for (const b of cfg.side_breaks_v ?? []) {
        if (b <= ya + 2 || b >= ys - 2) continue;
        const k = rows.reduce((best, y, i) => (i > 0 && Math.abs(y - b) < Math.abs(rows[best] - b) ? i : best), 1);
        if ((k === 1 || rows[k - 1] < b) && (k === SIDE_ROWS - 1 || b < rows[k + 1])) rows[k] = b;
      }
    }
    if (OL) {
      const ta = olParamAtY(OL, ya);
      if (cav) {   // side + shoulder up the outline to the belt, top rows level at the belt to the cavity, then cavity
        const yb2 = belt(u), tb = Math.max(ta + 1, olParamAtY(OL, yb2)), zb2 = olAt(OL, tb)[0];
        const ih = Math.min(cav.inner_half, zb2 - 40);   // cavity stays inside the measured side skin (tumblehome)
        for (const q of olSpan(OL, ta, tb, SIDE_ROWS + RC.shoulder)) pts.push(q);
        seg(RC.top, (t) => [yb2, lerp(zb2, ih, t)]);
        seg(RC.cavity_wall, (t) => [lerp(yb2, cav.floor_v, t), ih]);
        seg(RC.cavity_floor, (t) => [cav.floor_v, lerp(ih, 0, t)]);
        pts.push([cav.floor_v, 0]);
      } else if (u >= cfg.greenhouse.u[0] && u <= cfg.greenhouse.u[1]) {   // under the greenhouse: stop at the belt, level deck to the centre
        const yb2 = belt(u), tb = Math.max(ta + 1, olParamAtY(OL, yb2)), zb2 = olAt(OL, tb)[0];
        for (const q of olSpan(OL, ta, tb, SIDE_ROWS + RC.shoulder)) pts.push(q);
        seg(RC.top, (t) => [yb2 - 2, lerp(zb2, 0, t)]);
        seg(RC.cavity_wall + RC.cavity_floor, () => [yb2 - 2, 0]);
        pts.push([yb2 - 2, 0]);
      } else {     // side, shoulder, top and the (collapsed) cavity rows all follow the outline to the centreline
        for (const q of olSpan(OL, ta, OL.length - 1, SIDE_ROWS + RC.shoulder + RC.top + RC.cavity_wall + RC.cavity_floor)) pts.push(q);
        pts.push([OL.at(-1)[1], 0]);
      }
    } else rows.forEach((y) => pts.push([y, side(y)]));
    if (!OL) {
      seg(RC.shoulder, (t) => { const a = (t * Math.PI) / 2; return [ys + r * Math.sin(a), zs - r + r * Math.cos(a)]; });
      seg(RC.top, (t) => { const z = lerp(shoulderEndZ, innerZ, t); return [crownY(z), z]; });
      seg(RC.cavity_wall, (t) => [lerp(crownY(innerZ), floorY(innerZ), t), innerZ]);
      seg(RC.cavity_floor, (t) => { const z = lerp(innerZ, 0, t); return [floorY(z), z]; });
      pts.push([floorY(0), 0]);
    }
    if (cfg.front_relief && cfg.front_relief.wrap_u && u < u0 + cfg.front_relief.wrap_u && noseHalf) {
      // continue the nose relief round the corners with exactly the cap's offset function, fading rearward
      const R = cfg.front_relief, t = (u - u0) / R.wrap_u, w = 1 - t * t * (3 - 2 * t);
      const a = R.__soft ? smoothstep(0, R.wrap_soft_u ?? R.wrap_u * 0.5, u - u0) : 0;
      for (const q of pts) if (q[0] > (R.min_v ?? 0)) q.__dx = noseOffset(q[1], q[0], a) * w;
    }
    if (planMatch) for (const q of pts) { const d = planMatch(X, q[0], q[1]); if (d) q.__dx = (q.__dx ?? 0) + d; }
    if (cfg.rear_relief && cfg.rear_relief.wrap_u && u > u1 - cfg.rear_relief.wrap_u && tailHalf) {
      // same for the tail: the rear cap's offset (positive = rearward) carried round the rear corners
      const R = cfg.rear_relief, t = (u1 - u) / R.wrap_u, w = 1 - t * t * (3 - 2 * t);
      const a = R.__soft ? smoothstep(0, R.wrap_soft_u ?? R.wrap_u * 0.5, u1 - u) : 0;
      // faired: the window is built into the smoothed profile (zero outside min_v/max_v), so no hard cut here
      for (const q of pts) if (F || (q[0] > (R.min_v ?? 0) && q[0] < (R.max_v ?? 1e9))) q.__dx = (q.__dx ?? 0) - tailOffset(q[1], q[0], a) * w;
    }
    if (cfg.tail_field && u >= cfg.tail_field.u_min) {
      // rear face from a smooth height field (u at each (|z|, y), the smoothed depth map the tail stations were contoured from):
      // the per-index u-smoothing slides ring points off their own level, which left concentric ridges on the near-flat face
      const TF = cfg.tail_field;
      for (const q of pts) {
        const y = q[0], z = Math.abs(q[1]);
        const wy = smoothstep(TF.y[0], TF.y[0] + TF.ramp, y) * (1 - smoothstep(TF.y[1] - TF.ramp, TF.y[1], y));
        if (wy <= 0) continue;
        const H = tfSample(TF, z, y);
        if (H == null) continue;
        const e = TF.cell, gz = (tfSample(TF, z + e, y) - tfSample(TF, Math.max(0, z - e), y)) / (z + e - Math.max(0, z - e)), gy = (tfSample(TF, z, y + e) - tfSample(TF, z, y - e)) / (2 * e);
        if (!Number.isFinite(gz) || !Number.isFinite(gy)) continue;
        const w = wy * (1 - smoothstep(TF.grad[0], TF.grad[1], Math.hypot(gz, gy)));
        if (w > 0) q.__dx = (q.__dx ?? 0) + w * (mapU(H + TF.off) - X);
      }
    }
    if (sculpt) {
      // displace arch-roof outer end, side and shoulder rows along the in-section normal
      const n0 = RC.bottom + RC.well, nSideEnd = n0 + RC.arch + SIDE_ROWS + RC.shoulder; // index range [arch start, shoulder end)
      const disp = pts.map(([y, z], j) => {
        if (j < n0 || j >= nSideEnd) return 0;
        let w = 1;
        if (j < n0 + RC.arch) w = (z - well) / Math.max(1, side(ya) - well); // arch roof: only its outer end moves
        return w * sculpt(u, y);
      });
      const out = pts.map((p) => p.slice());
      for (let j = n0; j < nSideEnd; j++) {
        if (!disp[j]) continue;
        const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
        let ty = b[0] - a[0], tz = b[1] - a[1];
        const l = Math.hypot(ty, tz) || 1; ty /= l; tz /= l;
        let ny = -tz, nz = ty; // outward for the ring's bottom->top order
        if (j < n0 + RC.arch) { ny = 0; nz = 1; }
        out[j][0] += ny * disp[j]; out[j][1] += nz * disp[j];
      }
      applyTopSculpt(u, out);
      return out.map(([y, z], j) => [X + (pts[j].__dx ?? 0), y, z]);
    }
    return applyTopSculpt(u, pts).map((q) => [X + (q.__dx ?? 0), q[0], q[1]]);
  }
  // plan-view top sculpt (sculpt.top_regions): raise/lower the top surface inside a [u, |z|] polygon, blended
  // over `blend` mm from its outline (bonnet power dome between creases, roof channels, boot-lid ridges)
  function applyTopSculpt(u, pts) {
    const T = cfg.sculpt?.top_regions;
    if (!T?.length) return pts;
    const nTop0 = RC.bottom + RC.well + RC.arch + SIDE_ROWS + RC.shoulder, nTop1 = nTop0 + RC.top + (F ? RC.cavity_wall + RC.cavity_floor : 0); // top segment indices (after the shoulder)
    for (const r of T) {
      if (u < r.u[0] || u > r.u[1]) continue;
      for (let j = nTop0 - 4; j <= nTop1 && j < pts.length; j++) {
        const q = pts[j], p2 = [u, Math.abs(q[1])];
        if (r.line_top) { // ridge / groove along a plan-view polyline: offset = interp(profile, distance from the line)
          let d = Infinity;
          for (let i = 0; i < r.line_top.length - 1; i++) { const a = r.line_top[i], b = r.line_top[i + 1]; const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p2[0] - a[0]) * dx + (p2[1] - a[1]) * dy) / l)); d = Math.min(d, Math.hypot(p2[0] - a[0] - dx * t, p2[1] - a[1] - dy * t)); }
          const ru = r.u_ramp ?? 120, wu = smoothstep(r.u[0], r.u[0] + ru, u) * (1 - smoothstep(r.u[1] - ru, r.u[1], u));
          // scale_by_u [[u, k], ...]: section depth varying smoothly along the car (lid dish fading into nose and cowl)
          // faired: C1 cubic tables (piecewise-linear profiles left a slope break - a zebra kink - at every sample)
          r.__pf ??= F ? smoothTable(r.profile, { smooth: r.profile_smooth_mm ?? 45, step: 2 }) : (x) => interp(r.profile, x);
          r.__su ??= r.scale_by_u ? (F ? smoothTable(r.scale_by_u, { smooth: 90, step: 4 }) : (x) => interp(r.scale_by_u, x)) : () => 1;
          if (d < r.profile.at(-1)[0]) q[0] += r.__pf(d) * wu * r.__su(u);
          continue;
        }
        if (!pointInPolygon(p2, r.poly_top)) continue;
        let d = Infinity;
        for (let i = 0; i < r.poly_top.length; i++) { const a = r.poly_top[i], b = r.poly_top[(i + 1) % r.poly_top.length]; const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p2[0] - a[0]) * dx + (p2[1] - a[1]) * dy) / l)); d = Math.min(d, Math.hypot(p2[0] - a[0] - dx * t, p2[1] - a[1] - dy * t)); }
        // faired: eased in/out along u over u_ramp (a hard start at r.u[0] stepped the bonnet by the full offset)
        const ru = F ? (r.u_ramp ?? r.blend) : 0;
        const wu = ru ? smoothstep(r.u[0], r.u[0] + ru, u) * (1 - smoothstep(r.u[1] - ru, r.u[1], u)) : 1;
        // offset_by_u [[u, mm], ...]: offset varying along the car (e.g. a raised engine lid fading into the deck)
        r.__ou ??= r.offset_by_u ? (F ? smoothTable(r.offset_by_u, { smooth: 60, step: 4 }) : (x) => interp(r.offset_by_u, x)) : null;
        const off = r.__ou ? r.__ou(u) : r.offset;
        q[0] += off * smoothstep(0, r.blend, d) * wu;
      }
    }
    return pts;
  }

  // end relief helpers (nose and tail): outline half-width at height y of the un-relieved end station,
  // and one offset function shared by the cap and the wrapped corner rings
  const halfOf = (ring) => { const pl = ring.map((p) => [p[2], p[1]]); return (y) => { let m = 0; for (let i = 0; i < pl.length - 1; i++) { const a = pl[i], b = pl[i + 1]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) m = Math.max(m, Math.abs(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]))); } return m || 1; }; };
  // a (0..1): blend toward the softened profile (wrap_smooth_mm) as the relief wraps round the corner, so ledges die
  // out gently on the corner instead of denting it
  const endOffset = (R, half) => (z, y, a = 0) => {
    const t = Math.min(1, Math.abs(z) / Math.max(1, half(y)));
    const [b0, b1] = R.bulge_fade_v ?? [1080, 1180]; // plan curvature only on the fascia, not the hood
    const fy = y <= b0 ? 1 : y >= b1 ? 0 : 1 - ((y - b0) / (b1 - b0)) ** 2 * (3 - 2 * (y - b0) / (b1 - b0));
    const pv = R.__pf ? R.__pf(y) : interp(R.profile, y);
    return (a > 0 ? pv + (R.__soft(y) - pv) * a : pv) - (R.plan_bulge ?? 0) * t * t * fy;
  };
  // faired relief profiles (C1) so the nose/tail faces carry no horizontal slope breaks
  if (F) for (const R of [cfg.front_relief, cfg.rear_relief]) if (R) {
    // relief clipped to its [min_v, max_v] window before smoothing (zero outside), so smoothing cannot leave a step there
    const lo = R.min_v ?? -1e9, hi = R.max_v ?? 1e9, p0 = R.profile[0][0], p1 = R.profile.at(-1)[0], win = [];
    for (let y = p0 - 100; y <= p1 + 100; y += 2) win.push([y, y <= lo || y >= hi ? 0 : interp(R.profile, y)]);
    Object.defineProperty(R, '__pf', { value: smoothTable(win, { smooth: F.relief_smooth_mm ?? 0, step: 2 }), enumerable: false, configurable: true });
    Object.defineProperty(R, '__soft', { value: R.wrap_smooth_mm ? smoothTable(win, { smooth: R.wrap_smooth_mm, step: 2 }) : null, enumerable: false, configurable: true });
  }
  let noseHalf = null, tailHalf = null, noseOffset = null, tailOffset = null;
  // front_relief.plan_match {v_ref, u_end, v: [lo, hi], ramp_v, soft_mm, smooth_mm}: the nose below the bonnet follows the
  // bonnet's own plan curve (half-width at v_ref against setback, from the un-relieved stations up to u_end), scaled at
  // each height to that height's width at u_end, so the fascia and fender fronts round off like the bonnet edge instead
  // of a flat face turning a tight corner. Pull-back only (soft min of the station X and the target), a function of
  // position alone, so cap, rings and zones stay welded; the relief offsets are added on top.
  let planMatch = null;
  if (cfg.front_relief?.plan_match) {
    const PM = cfg.front_relief.plan_match, X0 = mapU(u0), tbl = [];
    let zPrev = 1;
    for (const u of [...stations.filter((s) => s < PM.u_end), PM.u_end]) {
      const z = halfOf(lowerRing(u))(PM.v_ref);
      if (z > zPrev + 0.5) { tbl.push([z, X0 - mapU(u)]); zPrev = z; }
    }
    const s0 = tbl[0][1]; // the v_ref contour starts behind the nose; the face keeps the nose at X0
    for (const r of tbl) r[1] -= s0;
    const S = PM.smooth_mm ? smoothTable(tbl, { smooth: PM.smooth_mm, step: 4 }) : (z) => interp(tbl, z);
    const endHalf = halfOf(lowerRing(PM.u_end)), zRef = endHalf(PM.v_ref), rv = PM.ramp_v ?? 60, k = PM.soft_mm ?? 40;
    // one-sided soft clamp: 0 on or behind the target, C1 into a full pull (ending k/2 ahead of it) over k mm
    const smin = (a, b) => { const d = b - a; return a + (d >= 0 ? 0 : d <= -k ? d + k / 2 : (-d * d) / (2 * k)); };
    // rearward X change of a point at station X, height y, half-width z (<= 0)
    planMatch = (X, y, z) => {
      const wv = smoothstep(PM.v[0], PM.v[0] + rv, y) * (1 - smoothstep(PM.v[1] - rv, PM.v[1], y));
      if (wv <= 0) return 0;
      const zs = Math.min(zRef, Math.abs(z) * (zRef / Math.max(1, endHalf(y))));
      return (smin(X, X0 - S(zs)) - X) * wv;
    };
  }
  if (cfg.front_relief) { noseHalf = halfOf(lowerRing(u0)); noseOffset = endOffset(cfg.front_relief, noseHalf); }
  if (cfg.rear_relief) { const h = halfOf(lowerRing(u1)); tailOffset = endOffset(cfg.rear_relief, h); tailHalf = h; }

  // ---- greenhouse ring -----------------------------------------------------------------------
  const gh = cfg.greenhouse;
  const belt = T(gh.belt, 'belt'), roof = T(gh.roof, 'roof');
  const beltHalf = T(gh.belt_half, 'belt_half'), roofHalf = T(gh.roof_half, 'roof_half');
  function ghRing(u) {
    const X = mapU(u);
    const OLg = outlineAt(u);
    if (OLg) {
      const tb = olParamAtY(OLg, belt(u));
      const pts = olSpan(OLg, tb, OLg.length - 1, RC.g_side + RC.g_edge + RC.g_roof);
      pts.push([OLg.at(-1)[1], 0]);
      return pts.map(([y, z]) => [X, y, z]);
    }
    const yb = belt(u), yr = roof(u);
    const h = Math.max(0, yr - yb);
    const crown = Math.min(gh.roof_crown, h * 0.15);
    const re = Math.min(gh.roof_edge_radius, h * 0.4);
    const zb = beltHalf(u), zr = roofHalf(u);
    const ye = yr - crown - re;
    const pts = [];
    const lerp = (a, b, t) => a + (b - a) * t;
    const seg = (n, f) => { for (let k = 0; k < n; k++) pts.push(f(k / n)); };
    seg(RC.g_side, (t) => [lerp(yb, ye, t), lerp(zb, zr, t)]);
    seg(RC.g_edge, (t) => { const a = (t * Math.PI) / 2; return [ye + re * Math.sin(a), zr - re + re * Math.cos(a)]; });
    seg(RC.g_roof, (t) => { const z = lerp(zr - re, 0, t); return [yr - crown * (z / (zr - re + 1e-6)) ** 2, z]; });
    pts.push([yr, 0]);
    return pts.map(([y, z]) => [X, y, z]);
  }

  // ---- zone classification ---------------------------------------------------------------------
  const rules = cfg.zones.map((z) => ({ ...z, polyArr: z.poly || null }));
  const inRange = (v, r) => !r || (v >= r[0] && v <= r[1]);
  const uOf = (X) => bpx.invX(X);
  function classify(surface, segName, [X, y, z], n = null) {
    const u = uOf(X);
    for (const r of rules) {
      if (r.surface !== surface) continue;
      if (r.segments && !r.segments.includes(segName)) continue;
      if (!inRange(u, r.u) || !inRange(y, r.v) || !inRange(Math.abs(z), r.abs_z)) continue;
      if (r.polyArr && !pointInPolygon([u, y], r.polyArr)) continue;
      if (r.poly_top && !pointInPolygon([u, Math.abs(z)], r.poly_top)) continue;
      if (r.poly_front && !pointInPolygon([Math.abs(z), y], r.poly_front)) continue; // front-view outline (openings, masks)
      if (r.poly_rear && !pointInPolygon([Math.abs(z), y], r.poly_rear)) continue;   // rear-view outline
      if (r.z_sign && Math.sign(z || 1) !== r.z_sign) continue;
      if (r.nx && n && !inRange(n[0], r.nx)) continue; // undisplaced surface normal X (relief path only): split a wrap-around corner by facing
      return r.id;
    }
    return cfg.default_zone?.[surface] ?? 'unassigned';
  }

  const refineMm = cfg.zone_refine_mm ?? 0;
  // Split one triangle list into zones: corners classified (cached per vertex); triangles with mixed
  // corners are bisected (longest edge) until their edges are <= refineMm, then classified by centroid.
  // perTri: call add() per triangle (caps need each triangle's side).
  function refineInto(pos, cls, addFn, perTri = false) {
    const cache = new Map();
    const cv = (x, y, z) => { const k = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`; let v = cache.get(k); if (v === undefined) { v = cls([x, y, z]); cache.set(k, v); } return v; };
    const buckets = new Map();
    const emit = (zone, tri) => { if (perTri) { addFn(zone, tri); return; } if (!buckets.has(zone)) buckets.set(zone, []); const b = buckets.get(zone); for (let i = 0; i < 9; i++) b.push(tri[i]); };
    const stack = [];
    for (let t = 0; t < pos.length; t += 9) {
      const tri = pos.slice(t, t + 9);
      const a = cv(tri[0], tri[1], tri[2]), b = cv(tri[3], tri[4], tri[5]), c = cv(tri[6], tri[7], tri[8]);
      if (a === b && b === c) { emit(a, tri); continue; }
      stack.push(tri);
      while (stack.length) {
        const T = stack.pop();
        const P = [T.slice(0, 3), T.slice(3, 6), T.slice(6, 9)];
        const d = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1], P[i][2] - P[j][2]);
        const e = [d(0, 1), d(1, 2), d(2, 0)], k = e.indexOf(Math.max(...e));
        const za = cv(...P[0]), zb = cv(...P[1]), zc = cv(...P[2]);
        if (za === zb && zb === zc) { emit(za, T); continue; }
        if (e[k] <= refineMm) { emit(cls([(P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3]), T); continue; }
        const A = P[k], B = P[(k + 1) % 3], C = P[(k + 2) % 3];
        const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
        stack.push([...A, ...M, ...C], [...M, ...B, ...C]);
      }
    }
    for (const [z, p2] of buckets) addFn(z, p2);
  }

  const zones = new Map();
  const add = (zone, pos) => { if (!zones.has(zone)) zones.set(zone, []); const a = zones.get(zone); for (let i = 0; i < pos.length; i++) a.push(pos[i]); };

  // lower loft
  const lowerNames = segNames(SEG_LOWER);
  const lowerRings = stations.map(lowerRing);
  const segOf = (c, j) => { const seg = lowerNames[j]; return seg.startsWith('cavity') && !cavAt(uOf(c[0])) ? 'top' : seg; };
  const RR = cfg.relief_regions?.length ? reliefRegions(cfg.relief_regions, bpx, refineMm || 3) : null;
  const deferred = []; // relief regions: soups are conformed, classified and displaced together after the caps
  if (RR) {
    for (const [seg, pos] of gridToZones(lowerRings, { classify: (c, i, j) => segOf(c, j), flip: !cfg.flip_winding })) deferred.push({ surface: 'lower', seg, pos });
  } else if (refineMm) {
    // classify per vertex; triangles whose corners fall in different zones are bisected down to
    // refineMm and their pieces classified by centroid, so diagonal shut lines and outlines are crisp
    for (const [seg, pos] of gridToZones(lowerRings, { classify: (c, i, j) => segOf(c, j), flip: !cfg.flip_winding })) refineInto(pos, (q) => classify('lower', seg, q), add);
  } else {
    for (const [zone, pos] of gridToZones(lowerRings, { classify: (c, i, j) => classify('lower', segOf(c, j), c), flip: !cfg.flip_winding })) add(zone, pos);
  }

  // greenhouse loft
  const ghStations = stations.filter((u) => u >= gh.u[0] && u <= gh.u[1]);
  if (ghStations[0] > gh.u[0]) ghStations.unshift(gh.u[0]);
  if (ghStations.at(-1) < gh.u[1]) ghStations.push(gh.u[1]);
  const ghNames = segNames(SEG_GH);
  const ghRings = ghStations.map(ghRing);
  if (refineMm) for (const [seg, pos] of gridToZones(ghRings, { classify: (c, i, j) => ghNames[j], flip: !cfg.flip_winding })) refineInto(pos, (q) => classify('greenhouse', seg, q), add);
  else for (const [zone, pos] of gridToZones(ghRings, { classify: (c, i, j) => classify('greenhouse', ghNames[j], c), flip: !cfg.flip_winding })) add(zone, pos);

  // caps: front & rear of lower body, rear of greenhouse (cab back wall)
  const capOf = (ring, surface, front) => {
    // base plane: the un-relieved station X (ring points may carry the nose relief offset)
    const R = surface === 'front_cap' ? cfg.front_relief : surface === 'rear_cap' ? cfg.rear_relief : null;
    const X = surface === 'front_cap' ? mapU(stations[0]) : surface === 'rear_cap' ? mapU(stations.at(-1)) : ring[0][0];
    const half = ring.map((p) => [p[2], p[1]]);
    const full = [...half, ...half.slice(1, -1).reverse().map(([z, y]) => [-z, y])];
    // dedupe consecutive coincident points (degenerate segments)
    const poly = full.filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5; });
    // clip the cap outline into cells at the zone break lines so zone boundaries are straight
    const brk = R?.cap_breaks ?? cfg.cap_breaks;
    // faired: a break at z = 0 and only the z >= 0 cells triangulated, then mirrored, so the cap (and its relief) is
    // exactly symmetric (independent triangulations of the two halves shaded differently on a curved relief)
    const zb = [-1e5, ...(brk?.abs_z ?? []).flatMap((z) => [-z, z]), ...(F ? [0] : [])].sort((a, b) => a - b);
    zb.push(1e5);
    const yb = [-1e5, ...(brk?.v ?? []).sort((a, b) => a - b), 1e5];
    let pos = [];
    for (let i = 0; i < zb.length - 1; i++) for (let k = 0; k < yb.length - 1; k++) {
      if (F && zb[i + 1] <= 0) continue;
      const piece = clipRect(poly, zb[i], zb[i + 1], yb[k], yb[k + 1]);
      if (piece.length >= 3) pos.push(...capConcave(piece, (z, y) => [X, y, z], false));
    }
    // orient so the cap faces outward (+X at the front, -X at the rear)
    let nx = 0;
    for (let t = 0; t < pos.length; t += 9) nx += (pos[t + 4] - pos[t + 1]) * (pos[t + 8] - pos[t + 2]) - (pos[t + 5] - pos[t + 2]) * (pos[t + 7] - pos[t + 1]);
    if ((nx > 0) !== front) for (let t = 0; t < pos.length; t += 9) for (let k = 0; k < 3; k++) { const a = pos[t + 3 + k]; pos[t + 3 + k] = pos[t + 6 + k]; pos[t + 6 + k] = a; }
    // subdivide the (planar) cap so per-triangle zone classification has fine resolution
    pos = subdivideTriangles(pos, R ? (R.max_edge ?? 10) : (cfg.cap_max_edge ?? 18));
    if (F) { const m = mirrorPositionsZ(pos); for (let i = 0; i < m.length; i++) pos.push(m[i]); }
    if (R) {
      // sculpt the nose: recess/protrude the cap along X by a vertical profile [[v, dx]], faded to
      // zero at the cap outline so it stays welded to the loft, plus a plan sweep at the corners
      const fade = R.edge_fade ?? 70, endOff = front ? noseOffset : tailOffset;
      const segD = (q, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l)); return Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t); };
      const zMax = Math.max(...poly.map((q) => Math.abs(q[0])));
      // plan curvature: the nose face curves back toward its edges (centre forward), reaching
      // -plan_bulge at the cap outline where the corner loft (offset by the same amount) takes over
      const capHalf = (y) => { let m = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) m = Math.max(m, Math.abs(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]))); } return m || zMax; };
      const planBulge = (z, y) => (R.plan_bulge ?? 0) * Math.min(1, (Math.abs(z) / capHalf(y)) ** 2);
      const cache = new Map();
      const off = (z, y) => {
        const key = `${z.toFixed(2)},${y.toFixed(2)}`;
        if (cache.has(key)) return cache.get(key);
        let d = Infinity;
        for (let i = 0; i < poly.length; i++) d = Math.min(d, segD([z, y], poly[i], poly[(i + 1) % poly.length]));
        const w = fade > 0 ? Math.min(1, d / fade) : 1, ww = w * w * (3 - 2 * w);
        const v = endOff(z, y) * ww;
        cache.set(key, v);
        return v;
      };
      for (let t = 0; t < pos.length; t += 3) pos[t] += off(pos[t + 2], pos[t + 1]) * (front ? 1 : -1);
      if (front && planMatch) for (let t = 0; t < pos.length; t += 3) pos[t] += planMatch(X, pos[t + 1], pos[t + 2]);
    }
    if (RR && surface !== 'gh_cap') { deferred.push({ surface, seg: null, pos }); return; }
    classifyCap(surface, pos);
  };
  const classifyCap = (surface, pos) => {
    // classify per triangle (refined at zone boundaries when zone_refine_mm is set)
    if (refineMm) refineInto(pos, (q) => classify(surface, null, q), (zone, tri) => add(zone + ((tri[2] + tri[5] + tri[8]) / 3 >= 0 ? '~L' : '~R'), tri), true);
    else for (let t = 0; t < pos.length; t += 9) {
      const c = [(pos[t] + pos[t + 3] + pos[t + 6]) / 3, (pos[t + 1] + pos[t + 4] + pos[t + 7]) / 3, (pos[t + 2] + pos[t + 5] + pos[t + 8]) / 3];
      add(classify(surface, null, c) + (c[2] >= 0 ? '~L' : '~R'), pos.slice(t, t + 9));
    }
  };
  capOf(lowerRings[0], 'front_cap', true);
  capOf(lowerRings.at(-1), 'rear_cap', false);
  // greenhouse.rear_cap: false (opt-in) leaves the greenhouse open at its rear end: a convertible's greenhouse is only
  // the windscreen and its frame, and a back wall at the header would close the cabin
  if (gh.rear_cap !== false) capOf(ghRings.at(-1), 'gh_cap', false);

  // ---- relief regions (body_shell.relief_regions) --------------------------------------------------
  // View-polygon depth regions (recessed masks, lamp pockets, air-curtain slots, proud panels): the lower-loft and cap
  // soups are first refined conformingly (edge-symmetric splits, no T-junctions) down to the zone-refine size in a band
  // round each outline, classified on the undisplaced surface, then every vertex is moved along the undisplaced normal
  // by a function of its position only, so all zones and both sides stay welded and the walls are crisp.
  if (RR) {
    const act = deferred.filter((d) => RR.applies(d.surface, d.seg));
    refineSoups(act.map((d) => d.pos), RR.split, RR.activeX).forEach((p, i) => { act[i].pos = p; });
    const nrm = positionNormals(deferred.map((d) => d.pos));
    const before = new Set(zones.keys()), sizes = new Map([...zones].map(([k, v]) => [k, v.length]));
    for (const d of deferred) {
      if (d.surface === 'lower') { if (refineMm) refineInto(d.pos, (q) => classify('lower', d.seg, q, nrm(...q)), add); else for (const [zone, p] of gridToZonesSoup(d.pos, (c) => classify('lower', d.seg, c, nrm(...c)))) add(zone, p); }
      else classifyCap(d.surface, d.pos);
    }
    // displace only what the deferred soups produced (greenhouse zones keep their positions)
    for (const [k, a] of zones) {
      const from = before.has(k) ? sizes.get(k) : 0;
      for (let i = from; i < a.length; i += 3) {
        const n = nrm(a[i], a[i + 1], a[i + 2]);
        if (!n) continue;
        const [dv, dn] = RR.depth(a[i], a[i + 1], a[i + 2], n);
        if (dv) a[i] += dv; // view-axis part (+X = toward the front view)
        if (dn) { a[i] += n[0] * dn; a[i + 1] += n[1] * dn; a[i + 2] += n[2] * dn; }
      }
    }
  }

  // ---- mirror to the right side ------------------------------------------------------------------
  const out = new Map();
  const put = (zone, pos) => { if (!out.has(zone)) out.set(zone, []); const a = out.get(zone); for (let i = 0; i < pos.length; i++) a.push(pos[i]); };
  const pairRule = (zone) => rules.find((r) => r.id === zone)?.mirror === 'pair';
  for (const [zone, pos] of zones) {
    if (zone.endsWith('~R') || zone.endsWith('~L')) { // cap triangles already cover both sides
      const base = zone.slice(0, -2);
      put(pairRule(base) ? `${base}-${zone.endsWith('~L') ? 'left' : 'right'}` : base, pos);
      continue;
    }
    if (pairRule(zone)) {
      put(`${zone}-left`, pos);
      put(`${zone}-right`, mirrorPositionsZ(pos));
    } else {
      put(zone, pos);
      put(zone, mirrorPositionsZ(pos));
    }
  }

  return { zones: out, stations, lowerRing, ghRing, plan, prof, bottom, topC };
}

// Sutherland-Hodgman clip of a 2D polygon [[z, y]...] to an axis-aligned rectangle.
function clipRect(poly, z0, z1, y0, y1) {
  const planes = [[(p) => p[0] >= z0, 0, z0], [(p) => p[0] <= z1, 0, z1], [(p) => p[1] >= y0, 1, y0], [(p) => p[1] <= y1, 1, y1]];
  let out = poly;
  for (const [inside, ax, v] of planes) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length];
      const ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) { const t = (v - a[ax]) / (b[ax] - a[ax]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    if (out.length < 3) return [];
  }
  return out.filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
}

// Longest-edge bisection until every edge is shorter than maxEdge (planar caps only; T-junctions are coplanar).
function subdivideTriangles(pos, maxEdge) {
  const out = [];
  const stack = [];
  for (let t = 0; t < pos.length; t += 9) stack.push(pos.slice(t, t + 9));
  while (stack.length) {
    const tr = stack.pop();
    const P = [tr.slice(0, 3), tr.slice(3, 6), tr.slice(6, 9)];
    const d = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1], P[i][2] - P[j][2]);
    const e = [d(0, 1), d(1, 2), d(2, 0)];
    const k = e.indexOf(Math.max(...e));
    if (e[k] <= maxEdge) { out.push(...tr); continue; }
    const a = P[k], b = P[(k + 1) % 3], c = P[(k + 2) % 3];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    stack.push([...a, ...m, ...c], [...m, ...b, ...c]);
  }
  return out;
}

// ---- seam projection ----------------------------------------------------------------------------
// Project blueprint polylines onto the shell and return ribbons grouped by the zone they land on.
export function projectSeams(shellZones, bpx, cfg, sculptCfg = null) {
  const skipCurves = sculptCurves(sculptCfg).map((c) => { const d = []; for (let i = 0; i < c.length - 1; i++) { const n = Math.max(1, Math.ceil(Math.hypot(c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1]) / 5)); for (let k = 0; k < n; k++) d.push([c[i][0] + ((c[i + 1][0] - c[i][0]) * k) / n, c[i][1] + ((c[i + 1][1] - c[i][1]) * k) / n]); } return d; }).flat();
  // keep_near: { view: [polyline, ...] } - a drawing line is kept as a panel gap only if most of it
  // lies within keep_tol mm of one of these reference curves (door cuts, shut lines, tailgate edges)
  const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
  const nearKeep = (view, pl) => {
    const refs = cfg.keep_near?.[view];
    if (!refs) return false;
    const tol = cfg.keep_tol ?? 18;
    let hit = 0;
    for (const p of pl) if (refs.some((r) => r.some((a, i) => i < r.length - 1 && segDist(p, a, r[i + 1]) < tol))) hit++;
    return hit / pl.length > 0.7;
  };
  const nearSculpt = (pl) => { if (!skipCurves.length) return false; let hit = 0; for (const p of pl) if (skipCurves.some((q) => Math.abs(q[0] - p[0]) < 8 && Math.abs(q[1] - p[1]) < 8)) hit++; return hit / pl.length > 0.6; };
  // merged raycast mesh with per-triangle zone ids
  const zoneNames = [...shellZones.keys()];
  // zone id per vertex: MeshBVH reorders triangles, so faceIndex cannot be used as a lookup key
  const all = [], vZone = [];
  zoneNames.forEach((z, zi) => { const p = shellZones.get(z); for (let i = 0; i < p.length; i++) all.push(p[i]); for (let v = 0; v < p.length / 3; v++) vZone.push(zi); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
  g.setAttribute('zone', new THREE.Float32BufferAttribute(vZone, 1));
  g.boundsTree = new MeshBVH(g);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const rc = new THREE.Raycaster();
  rc.firstHitOnly = true;

  const result = new Map();
  const views = bpx.views;
  const jobs = [];
  for (const [viewName, vcfg] of Object.entries(cfg.views)) {
    const v = views[viewName];
    if (!v) continue;
    for (const pl of v.polylines) {
      if (vcfg.skip_circles && v.circles && v.wheels) {
        const c0 = pl[0];
        if (v.wheels.centres.some((c) => Math.hypot(c0[0] - c[0], c0[1] - c[1]) < v.wheels.tyreRadius + 25)) continue;
      }
      // now modelled as surface shape, unless it is also a real panel gap (a door cut that runs along a flare edge)
      if (viewName === 'side' && nearSculpt(pl) && !(cfg.keep_near && nearKeep(viewName, pl))) continue;
      if (cfg.keep_near && !nearKeep(viewName, pl)) continue; // only real panel gaps stay visible
      jobs.push([viewName, vcfg, pl]);
    }
  }
  const dirs = {
    side: (p) => ({ origin: [bpx.mapU(p[0]), p[1], 4000], dir: [0, 0, -1], mirror: true, normalTest: (n) => n.z > 0.45 }),
    top: (p) => ({ origin: [bpx.mapU(bpx.topU(p[0])), 4000, p[1]], dir: [0, -1, 0], mirror: false, normalTest: (n) => n.y > 0.45 }),
    front: (p) => ({ origin: [4000, p[1] * (cfg.front_v_scale ?? 1), p[0]], dir: [-1, 0, 0], mirror: false, normalTest: (n) => n.x > 0.45 }),
    rear: (p) => ({ origin: [-8000, p[1] * (cfg.rear_v_scale ?? 1), p[0]], dir: [1, 0, 0], mirror: false, normalTest: (n) => n.x < -0.45 }),
  };
  const O = new THREE.Vector3(), D = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  for (const [viewName, vcfg, pl] of jobs) {
    // densify
    const dense = [];
    for (let i = 0; i < pl.length - 1; i++) {
      const a = pl[i], b = pl[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (vcfg.step ?? 15)));
      for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    dense.push(pl.at(-1));
    for (const side of dirs[viewName](dense[0]).mirror ? [1, -1] : [1]) {
      let run = { zone: null, pts: [], nrm: [] };
      const flush = () => {
        if (run.pts.length > 1) {
          const key = run.zone;
          if (!result.has(key)) result.set(key, []);
          const arr = result.get(key);
          const rb = ribbon(run.pts, run.nrm, vcfg.width ?? 5, vcfg.lift ?? 1.2);
          for (let i = 0; i < rb.length; i++) arr.push(rb[i]);
        }
        run = { zone: null, pts: [], nrm: [] };
      };
      for (const p of dense) {
        const d = dirs[viewName](p);
        O.set(d.origin[0], d.origin[1], d.origin[2] * side);
        D.set(d.dir[0], d.dir[1], d.dir[2] * side);
        rc.set(O, D);
        const hit = rc.intersectObject(mesh)[0];
        if (!hit) { flush(); continue; }
        nrm.copy(hit.face.normal);
        // ensure the normal faces the ray origin
        if (nrm.dot(D) > 0) nrm.negate();
        const testN = side === 1 ? nrm : new THREE.Vector3(nrm.x, nrm.y, -nrm.z);
        if (!d.normalTest(testN)) { flush(); continue; }
        const zone = zoneNames[g.getAttribute('zone').getX(hit.face.a)];
        const jump = run.pts.length && Math.hypot(hit.point.x - run.pts.at(-1)[0], hit.point.y - run.pts.at(-1)[1], hit.point.z - run.pts.at(-1)[2]) > (vcfg.max_gap ?? 60);
        if (jump) flush(); // the ray stepped onto a different surface (depth discontinuity)
        else if (run.zone && zone !== run.zone) { const last = [run.pts.at(-1), run.nrm.at(-1)]; flush(); run.pts.push(last[0]); run.nrm.push(last[1]); }
        run.zone = zone;
        run.pts.push(hit.point.toArray());
        run.nrm.push(nrm.toArray());
      }
      flush();
    }
  }
  return { seams: result, raycastMesh: mesh, raycaster: rc };
}

// Raycast helper for placing surface features: returns {point, normal} or null.
export function surfaceHit(ctx, origin, dir) {
  const rc = ctx.raycaster;
  rc.set(new THREE.Vector3(...origin), new THREE.Vector3(...dir).normalize());
  const h = rc.intersectObject(ctx.raycastMesh)[0];
  if (!h) return null;
  const n = h.face.normal.clone();
  if (n.dot(rc.ray.direction) > 0) n.negate();
  return { point: h.point.toArray(), normal: n.toArray() };
}

// Shell-wide normal field (body_shell.fairing.shell_normals): angle-weighted, crease-aware normals computed once over
// every shell zone together, so the panel splits (separate parts), the zone_refine_mm bisection slivers and the cap/loft
// joins shade as one continuous surface. Returns lookup(x, y, z, faceNormal) -> [nx, ny, nz] | null; where a vertex
// carries several normals (a real crease) the one closest to the face normal wins.
export function shellNormalField(zones, { creaseDeg = 32, exclude = [] } = {}) {
  const all = [];
  for (const [z, p] of zones) { if (exclude.includes(z)) continue; for (let i = 0; i < p.length; i++) all.push(p[i]); }
  const g0 = new THREE.BufferGeometry();
  // drop degenerate triangles (collapsed loft segments) before averaging
  const clean = [];
  for (let t = 0; t < all.length; t += 9) {
    const ux = all[t + 3] - all[t], uy = all[t + 4] - all[t + 1], uz = all[t + 5] - all[t + 2];
    const vx = all[t + 6] - all[t], vy = all[t + 7] - all[t + 1], vz = all[t + 8] - all[t + 2];
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 0.02) continue;
    for (let k = 0; k < 9; k++) clean.push(all[t + k]);
  }
  g0.setAttribute('position', new THREE.Float32BufferAttribute(clean, 3));
  const g = toCreasedNormals(g0, (creaseDeg * Math.PI) / 180);
  const P = g.getAttribute('position'), N = g.getAttribute('normal');
  const key = (x, y, z) => `${Math.round(x * 20)},${Math.round(y * 20)},${Math.round(z * 20)}`;
  const m = new Map();
  for (let i = 0; i < P.count; i++) {
    const k = key(P.getX(i), P.getY(i), P.getZ(i));
    const n = [N.getX(i), N.getY(i), N.getZ(i)];
    const l = m.get(k); if (l) l.push(n); else m.set(k, [n]);
  }
  return (x, y, z, fn) => {
    const l = m.get(key(x, y, z));
    if (!l) return null;
    let best = null, bd = -2;
    for (const n of l) { const d = n[0] * fn[0] + n[1] * fn[1] + n[2] * fn[2]; if (d > bd) { bd = d; best = n; } }
    return bd > 0.5 ? best : null;
  };
}


// ---- relief-region helpers ----------------------------------------------------------------------------
// classify an unindexed soup per triangle by centroid (relief regions without zone_refine_mm)
function gridToZonesSoup(pos, cls) {
  const m = new Map();
  for (let t = 0; t < pos.length; t += 9) {
    const z = cls([(pos[t] + pos[t + 3] + pos[t + 6]) / 3, (pos[t + 1] + pos[t + 4] + pos[t + 7]) / 3, (pos[t + 2] + pos[t + 5] + pos[t + 8]) / 3]);
    if (!m.has(z)) m.set(z, []);
    const a = m.get(z); for (let k = 0; k < 9; k++) a.push(pos[t + k]);
  }
  return m;
}

// bilinear sample of a tail height field {z0, y0, cell, nz, ny, h[]} (null outside)
function tfSample(TF, z, y) {
  const fz = (z - TF.z0) / TF.cell, fy = (y - TF.y0) / TF.cell;
  if (fz < 0 || fy < 0 || fz > TF.nz - 1 || fy > TF.ny - 1) return null;
  const i = Math.min(TF.ny - 2, Math.floor(fy)), j = Math.min(TF.nz - 2, Math.floor(fz)), a = fy - i, b = fz - j, H = TF.h, n = TF.nz;
  return (H[i * n + j] * (1 - b) + H[i * n + j + 1] * b) * (1 - a) + (H[(i + 1) * n + j] * (1 - b) + H[(i + 1) * n + j + 1] * b) * a;
}

// regions: [{ id, view: 'front'|'rear', poly: [[|w|, v], ...], depth (mm, + outward), blend (mm inside the outline), dir 'view'|'normal',
//   u_max / u_min (side-view u limits, eased over u_ramp), min_nx (only faces whose normal points at the view,
//   default 0.25; -1 = any), surfaces (default lower + the view's cap), segments (default side/shoulder/top),
//   fine_mm (edge size in the band, default zone_refine_mm), band_mm (band half-width, default blend + 8) }]
function reliefRegions(list, bpx, refineMm) {
  const segD = (q, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l)); return Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t); };
  const R = list.map((r) => {
    const poly = r.poly, xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const band = r.band_mm ?? (r.blend ?? 6) + 8;
    const view = r.view ?? 'front', front = view === 'front';
    // view coordinates: front/rear [|z|, y]; top (plan) [u, |z|]; side [u, y] - top/side regions move along the normal only
    const qc = view === 'top' ? (x, y, z) => [bpx.invX(x), Math.abs(z)] : view === 'side' ? (x, y, z) => [bpx.invX(x), y] : (x, y, z) => [Math.abs(z), y];
    const facingOf = view === 'top' ? (n) => n[1] : view === 'side' ? (n) => Math.abs(n[2]) : front ? (n) => n[0] : (n) => -n[0];
    // abs_z [lo, hi] (side / top views): only surfaces in that |z| window - a side-view band otherwise projects through the
    // whole car (roof, shoulder and rear-face triangles were refined to fine_mm along it)
    const zw = r.abs_z ?? [-1e9, 1e9];
    return { ...r, view, front, band, qc, facingOf, zw, planar: view === 'top' || view === 'side', fine: r.fine_mm ?? refineMm, box: [Math.min(...xs) - band, Math.max(...xs) + band, Math.min(...ys) - band, Math.max(...ys) + band],
      surfaces: r.surfaces ?? ['lower', front ? 'front_cap' : 'rear_cap'], segments: r.segments ?? ['side', 'shoulder', 'top'],
      dist: (q) => { let d = Infinity; for (let i = 0; i < poly.length; i++) d = Math.min(d, segD(q, poly[i], poly[(i + 1) % poly.length])); return d; } };
  });
  const uOk = (r, x, pad = 0) => { const u = bpx.invX(x); return (r.u_max == null || u <= r.u_max + pad) && (r.u_min == null || u >= r.u_min - pad); };
  const uW = (r, x) => { const u = bpx.invX(x), ru = r.u_ramp ?? 40; let w = 1; if (r.u_max != null) w *= 1 - smoothstep(r.u_max - ru, r.u_max, u); if (r.u_min != null) w *= smoothstep(r.u_min, r.u_min + ru, u); return w; };
  const inBox = (r, q) => q[0] >= r.box[0] && q[0] <= r.box[1] && q[1] >= r.box[2] && q[1] <= r.box[3];
  return {
    // triangles that may be refined: within 120 mm (side-view u) of the furthest region limit
    activeX: (x) => { const u = bpx.invX(x); return R.some((r) => (r.u_max == null || u <= r.u_max + 120) && (r.u_min == null || u >= r.u_min - 120)); },
    applies: (surface, seg) => R.some((r) => r.surfaces.includes(surface) && (surface !== 'lower' || r.segments.includes(seg))),
    // symmetric edge predicate (same answer for (a, b) and (b, a)): split long edges near any region outline
    split: (a, b) => {
      const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      for (const r of R) {
        if (l <= r.fine) continue;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        if (!uOk(r, m[0], l)) continue;
        if (Math.abs(m[2]) < r.zw[0] - l || Math.abs(m[2]) > r.zw[1] + l) continue;
        const q = r.qc(m[0], m[1], m[2]);
        if (!inBox(r, q) && !inBox(r, r.qc(a[0], a[1], a[2])) && !inBox(r, r.qc(b[0], b[1], b[2]))) continue;
        if (r.dist(q) < r.band + l / 2) return true;
      }
      return false;
    },
    // returns [dx along the view axis, d along the normal]: dir 'view' (default) moves points straight along X, a height
    // field over the view plane, so neighbouring normals can never fold the surface and the walls stay parallel to X;
    // dir 'normal' moves along the undisplaced surface normal (for regions on surfaces seen edge-on)
    depth: (x, y, z, n) => {
      let dv = 0, dn = 0;
      for (const r of R) {
        const q = r.qc(x, y, z);
        if (!inBox(r, q) || !uOk(r, x) || Math.abs(z) < r.zw[0] || Math.abs(z) > r.zw[1]) continue;
        if (!pointInPolygon(q, r.poly)) continue;
        const facing = r.facingOf(n);
        if (r.to_u != null) { // flatten onto the plane u = to_u (outward moves only): a slanted wrap-around corner becomes a face
          // square to the view, and the blend band at the outline becomes a wall parallel to X (e.g. an outlet with its fin);
          // min_nx keeps surfaces that do not face the view (arch lips, undersides) where they are
          const dX = bpx.mapU(r.to_u) - x, wf = smoothstep((r.min_nx ?? 0.1) - 0.1, (r.min_nx ?? 0.1) + 0.1, facing);
          dv += (r.front ? Math.max(0, dX) : Math.min(0, dX)) * smoothstep(0, r.blend ?? 6, r.dist(q)) * uW(r, x) * wf;
          continue;
        }
        const wn = (r.min_nx ?? 0.25) <= -1 ? 1 : smoothstep((r.min_nx ?? 0.25) - 0.15, (r.min_nx ?? 0.25) + 0.15, facing);
        if (wn <= 0) continue;
        // depth_by_u [[u, mm], ...]: height varying along the car (a duct sinking below the skin into a vent, rising proud behind it)
        const base = r.depth_by_u ? interp(r.depth_by_u, bpx.invX(x)) : r.depth;
        const d = base * smoothstep(0, r.blend ?? 6, r.dist(q)) * wn * uW(r, x);
        if ((r.dir ?? 'view') === 'normal' || r.planar) dn += d; else dv += r.front ? d : -d;
      }
      return [dv, dn];
    },
  };
}

// Conforming refinement of several soups together (they share edges along segment rows and the cap outline):
// rounds of longest-edge bisection (Rivara). Each round marks every edge that split(a, b) wants (symmetric predicate),
// closes the marks so each triangle with a marked edge also has its longest edge marked, then bisects: longest edge
// first, then the halves' marked edges. Marks are per edge, so neighbours always agree (no T-junctions), and
// longest-edge bisection keeps triangle shapes bounded, so it terminates. Only triangles with u <= activeU take part.
export function refineSoups(soups, split, activeX, maxRounds = 14) {
  const V = [], vkey = new Map();
  const vid = (x, y, z) => { const k = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`; let i = vkey.get(k); if (i === undefined) { i = V.length / 3; V.push(x, y, z); vkey.set(k, i); } return i; };
  const P = (i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]];
  const len2 = (i, j) => (V[i * 3] - V[j * 3]) ** 2 + (V[i * 3 + 1] - V[j * 3 + 1]) ** 2 + (V[i * 3 + 2] - V[j * 3 + 2]) ** 2;
  const ek = (i, j) => (i < j ? i * 67108864 + j : j * 67108864 + i);
  const res = soups.map((pos) => {
    const keep = [], act = [];
    for (let t = 0; t < pos.length; t += 9) {
      const on = activeX(Math.max(pos[t], pos[t + 3], pos[t + 6]));
      if (on) act.push([vid(pos[t], pos[t + 1], pos[t + 2]), vid(pos[t + 3], pos[t + 4], pos[t + 5]), vid(pos[t + 6], pos[t + 7], pos[t + 8])]);
      else for (let k = 0; k < 9; k++) keep.push(pos[t + k]);
    }
    return { keep, act };
  });
  const longest = (T) => { const l = [len2(T[0], T[1]), len2(T[1], T[2]), len2(T[2], T[0])]; return l.indexOf(Math.max(...l)); };
  for (let round = 0; round < maxRounds; round++) {
    const marks = new Set();
    for (const r of res) for (const T of r.act) for (let e = 0; e < 3; e++) { const i = T[e], j = T[(e + 1) % 3], k = ek(i, j); if (!marks.has(k) && split(P(i), P(j))) marks.add(k); }
    if (!marks.size) break;
    // closure: a triangle with any marked edge gets its longest edge marked (repeat until stable)
    for (let changed = true; changed;) {
      changed = false;
      for (const r of res) for (const T of r.act) {
        if (!marks.has(ek(T[0], T[1])) && !marks.has(ek(T[1], T[2])) && !marks.has(ek(T[2], T[0]))) continue;
        const L = longest(T), k = ek(T[L], T[(L + 1) % 3]);
        if (!marks.has(k)) { marks.add(k); changed = true; }
      }
    }
    const mids = new Map();
    const mid = (i, j) => { const k = ek(i, j); let m = mids.get(k); if (m === undefined) { m = vid((V[i * 3] + V[j * 3]) / 2, (V[i * 3 + 1] + V[j * 3 + 1]) / 2, (V[i * 3 + 2] + V[j * 3 + 2]) / 2); mids.set(k, m); } return m; };
    for (const r of res) {
      const next = [];
      for (const T of r.act) {
        if (!marks.has(ek(T[0], T[1])) && !marks.has(ek(T[1], T[2])) && !marks.has(ek(T[2], T[0]))) { next.push(T); continue; }
        const L = longest(T), a = T[L], b = T[(L + 1) % 3], c = T[(L + 2) % 3];
        const M = mid(a, b);
        if (marks.has(ek(c, a))) { const N = mid(c, a); next.push([a, M, N], [M, c, N]); } else next.push([a, M, c]);
        if (marks.has(ek(b, c))) { const Q = mid(b, c); next.push([M, b, Q], [M, Q, c]); } else next.push([M, b, c]);
      }
      r.act = next;
    }
  }
  return res.map((r) => { const out = r.keep; for (const T of r.act) for (const i of T) out.push(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]); return out; });
}

// Angle-weighted normals keyed by position over several soups; lookup mirrors z so the two halves agree, and falls
// back to the nearest stored vertex (5 mm hash) for points created later by zone refinement.
function positionNormals(soups) {
  const key = (x, y, z) => `${Math.round(x * 20)},${Math.round(y * 20)},${Math.round(z * 20)}`;
  const acc = new Map();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), e3 = new THREE.Vector3(), fn = new THREE.Vector3();
  for (const pos of soups) for (let t = 0; t < pos.length; t += 9) {
    A.set(pos[t], pos[t + 1], Math.abs(pos[t + 2])); B.set(pos[t + 3], pos[t + 4], Math.abs(pos[t + 5])); C.set(pos[t + 6], pos[t + 7], Math.abs(pos[t + 8]));
    if (pos[t + 2] + pos[t + 5] + pos[t + 8] < -1e-6) { const tmp = B.clone(); B.copy(C); C.copy(tmp); } // mirrored triangle: keep orientation
    e1.subVectors(B, A); e2.subVectors(C, A); e3.subVectors(C, B);
    fn.crossVectors(e1, e2); if (fn.lengthSq() < 1e-10) continue; fn.normalize();
    const w = [e1.angleTo(e2), e1.clone().negate().angleTo(e3)]; w.push(Math.PI - w[0] - w[1]);
    [A, B, C].forEach((P, k) => { const kk = key(P.x, P.y, P.z); const v = acc.get(kk) ?? [0, 0, 0, P.x, P.y, P.z]; v[0] += fn.x * w[k]; v[1] += fn.y * w[k]; v[2] += fn.z * w[k]; acc.set(kk, v); });
  }
  const grid = new Map(), cell = (x, y, z) => `${Math.floor(x / 5)},${Math.floor(y / 5)},${Math.floor(z / 5)}`;
  for (const v of acc.values()) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; const c = cell(v[3], v[4], v[5]); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(v); }
  return (x, y, z) => {
    const s = z < 0 ? -1 : 1, az = Math.abs(z);
    let v = acc.get(key(x, y, az));
    if (!v) {
      let best = null, bd = 64;
      const [cx, cy, cz] = [Math.floor(x / 5), Math.floor(y / 5), Math.floor(az / 5)];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const q of grid.get(`${cx + i},${cy + j},${cz + k}`) ?? []) { const d = (q[3] - x) ** 2 + (q[4] - y) ** 2 + (q[5] - az) ** 2; if (d < bd) { bd = d; best = q; } }
      v = best;
    }
    return v ? [v[0], v[1], v[2] * s] : null;
  };
}
