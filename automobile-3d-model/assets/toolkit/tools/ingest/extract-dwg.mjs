#!/usr/bin/env node
// Extract a multi-view vehicle dimension drawing (DWG or DXF) into a blueprint JSON.
//
// Usage: node tools/ingest/extract-dwg.mjs <file.dwg|file.dxf> <out-dir> [--views views.json]
//
// DWG is read with libredwg (WASM); DXF (ASCII) is read with the small parser in dxf-read.mjs, which
// normalises entities to the same shape. Every LINE / ARC / CIRCLE / LWPOLYLINE / POLYLINE / SPLINE /
// ELLIPSE is sampled into a polyline and assigned to an orthographic view by bounding box. HATCH
// boundaries and SOLIDs (badge fills, hand-drawn arrowheads) are kept per view as `fills`, not as body
// lines. Each view is converted to millimetres from its OWN labelled dimensions, per axis
// (illustrative blueprints are rarely drawn at one consistent scale).
//
// views.json (raw drawing units):
//   { "side":  { "box": [x0,y0,x1,y1], "ground": 7471, "front": "left" },
//     "front": { "box": [...], "ground": 7469 },
//     "top":   { "box": [...], "front": "left" },
//     "rear":  { "box": [...], "ground": 4577, "mirrored": true,
//                "label_overrides": { "*D36": { "value": 1544, "reason": "label text 1479 is wrong" } },
//                "extra_dims": [ { "axis": "v", "value": 1755, "p1": [x,y], "p2": [x,y], "note": "hand-drawn" } ] } }
// A view missing from the drawing may come from another source: { "top": { "external": "plan-trace.json" } }
// (path relative to views.json; produced by tools/ingest/trace-raster.mjs, already in mm).
// `label_overrides` replaces a DIMENSION's labelled value (keyed by block name or handle);
// `extra_dims` adds dimensions drawn by hand (MTEXT + LINE/SOLID arrows) that are not DIMENSION entities.
// `dim_axes` may pin which dimension scales which axis: { "u": "*D21", "v": "*D22" }.
// When views.json is omitted, the 2x2 layout of a standard blueprint is detected automatically.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDxf } from './dxf-read.mjs';

const STEP = 8; // raw units between curve samples

// ---- reading ------------------------------------------------------------------------------------
export async function readDrawing(file) {
  const buf = fs.readFileSync(file);
  const head = buf.subarray(0, 6).toString('latin1');
  if (/^AC\d{4}/.test(head)) {
    const { Dwg_File_Type, LibreDwg } = await import('@mlightcad/libredwg-web');
    const wasmDir = path.join(path.dirname(fileURLToPath(import.meta.resolve('@mlightcad/libredwg-web'))), '..', 'wasm') + '/';
    const lib = await LibreDwg.create(wasmDir);
    const dwg = lib.dwg_read_data(buf, Dwg_File_Type.DWG);
    const db = lib.convert(dwg);
    lib.dwg_free(dwg);
    return { format: `DWG ${head}`, header: { insunits: db.header?.INSUNITS ?? db.header?.insUnits ?? null }, entities: db.entities };
  }
  const text = buf.toString('utf8');
  if (/^\s*0\s*\r?\n\s*SECTION/.test(text) || /\n\s*0\s*\r?\nSECTION/.test(text)) return readDxf(text);
  throw new Error(`${path.basename(file)}: neither a DWG (ACxxxx header) nor an ASCII DXF`);
}

// ---- sampling -----------------------------------------------------------------------------------
function arcPts(c, r, a0, a1) {
  if (a1 < a0) a1 += Math.PI * 2;
  const n = Math.max(3, Math.ceil(((a1 - a0) * r) / STEP));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [c.x + r * Math.cos(a), c.y + r * Math.sin(a)];
  });
}
function bulgePts(p, q, bulge) {
  if (!bulge) return [[p.x, p.y]];
  const ang = 4 * Math.atan(bulge);
  const dx = q.x - p.x, dy = q.y - p.y, chord = Math.hypot(dx, dy);
  if (chord < 1e-9) return [[p.x, p.y]];
  const r = chord / (2 * Math.sin(ang / 2));
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const h = r * Math.cos(ang / 2);
  const nx = -dy / chord, ny = dx / chord;
  const c = { x: mid.x + nx * h, y: mid.y + ny * h };
  const a0 = Math.atan2(p.y - c.y, p.x - c.x);
  return ang < 0 ? arcPts(c, Math.abs(r), a0 + ang, a0).reverse().slice(0, -1) : arcPts(c, Math.abs(r), a0, a0 + ang).slice(0, -1);
}
function vertsPts(v, closed) {
  const pts = [];
  for (let i = 0; i < v.length - (closed ? 0 : 1); i++) pts.push(...bulgePts(v[i], v[(i + 1) % v.length], v[i].bulge));
  if (!closed) pts.push([v.at(-1).x, v.at(-1).y]);
  else if (pts.length) pts.push(pts[0]);
  return pts;
}
// B-spline / NURBS evaluation (de Boor) over the valid knot range.
export function splinePts(sp) {
  const P = sp.controlPoints ?? [];
  if (P.length < 2) return (sp.fitPoints ?? []).map((q) => [q.x, q.y]);
  const p = sp.degree ?? 3, U = sp.knots ?? [], W = sp.weights?.length === P.length ? sp.weights : null;
  if (U.length !== P.length + p + 1) return (sp.fitPoints?.length ? sp.fitPoints : P).map((q) => [q.x, q.y]);
  const t0 = U[p], t1 = U[P.length];
  let len = 0;
  for (let i = 1; i < P.length; i++) len += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
  const n = Math.max(8, Math.ceil(len / (STEP / 2)));
  const out = [];
  for (let s = 0; s <= n; s++) {
    const t = Math.min(t1 - 1e-12, t0 + ((t1 - t0) * s) / n);
    let k = p; while (k < P.length - 1 && U[k + 1] <= t) k++;
    const d = [];
    for (let j = 0; j <= p; j++) { const q = P[k - p + j], w = W ? W[k - p + j] : 1; d.push([q.x * w, q.y * w, w]); }
    for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
      const i = k - p + j, den = U[i + p - r + 1] - U[i], a = den ? (t - U[i]) / den : 0;
      for (let c = 0; c < 3; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
    }
    out.push([d[p][0] / d[p][2], d[p][1] / d[p][2]]);
  }
  return out;
}
function ellipsePts(e) {
  const c = e.center, M = e.majorAxisEndPoint, ratio = e.axisRatio ?? 1;
  const a = Math.hypot(M.x, M.y), rot = Math.atan2(M.y, M.x), b = a * ratio;
  let t0 = e.startAngle ?? 0, t1 = e.endAngle ?? Math.PI * 2;
  if (t1 <= t0) t1 += Math.PI * 2;
  const n = Math.max(12, Math.ceil(((t1 - t0) * a) / STEP));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / n, x = a * Math.cos(t), y = b * Math.sin(t);
    return [c.x + x * Math.cos(rot) - y * Math.sin(rot), c.y + x * Math.sin(rot) + y * Math.cos(rot)];
  });
}
function hatchPaths(h) {
  const out = [];
  for (const bp of h.boundaryPaths ?? []) {
    if (bp.vertices?.length) { out.push(vertsPts(bp.vertices, true)); continue; }
    const pts = [];
    for (const ed of bp.edges ?? []) {
      if (ed.type === 'line' || ed.type === 1) pts.push([ed.start.x, ed.start.y], [ed.end.x, ed.end.y]);
      else if (ed.type === 'arc' || ed.type === 2) { let a0 = ed.startAngle, a1 = ed.endAngle; const q = arcPts(ed.center, ed.radius, a0, a1); pts.push(...(ed.isCCW === false ? q.reverse() : q)); }
      else if (ed.type === 'ellipse' || ed.type === 3) pts.push(...ellipsePts({ center: ed.center, majorAxisEndPoint: ed.majorAxisEndPoint ?? ed.end, axisRatio: ed.axisRatio ?? ed.lengthOfMinorAxis, startAngle: ed.startAngle, endAngle: ed.endAngle }));
      else if (ed.type === 'spline' || ed.type === 4) pts.push(...splinePts(ed));
    }
    if (pts.length > 2) out.push([...pts, pts[0]]);
  }
  return out;
}

// Convert entities to raw polylines (body lines), fills (hatch/solid outlines) and circles.
export function sampleEntities(entities) {
  const polylines = [], fills = [], circles = [], counts = {}, skipped = {};
  for (const e of entities) {
    counts[e.type] = (counts[e.type] || 0) + 1;
    if (e.isVisible === false) continue;
    const flipX = e.extrusionDirection && e.extrusionDirection.z < 0; // OCS mirrored arcs/circles
    const fx = (pts) => (flipX ? pts.map(([x, y]) => [-x, y]) : pts);
    switch (e.type) {
      case 'LINE': polylines.push([[e.startPoint.x, e.startPoint.y], [e.endPoint.x, e.endPoint.y]]); break;
      case 'ARC': polylines.push(fx(arcPts(e.center, e.radius, e.startAngle, e.endAngle))); break;
      case 'CIRCLE': {
        const c = flipX ? { x: -e.center.x, y: e.center.y } : e.center;
        circles.push({ c: [c.x, c.y], r: e.radius });
        polylines.push(arcPts(c, e.radius, 0, Math.PI * 2));
        break;
      }
      case 'LWPOLYLINE': case 'POLYLINE': {
        const v = e.vertices ?? [];
        if (v.length >= 2) polylines.push(vertsPts(v, !!(e.flag & 1) || !!e.closed));
        break;
      }
      case 'SPLINE': { const q = splinePts(e); if (q.length > 1) polylines.push(q); break; }
      case 'ELLIPSE': polylines.push(fx(ellipsePts(e))); break;
      case 'HATCH': for (const q of hatchPaths(e)) fills.push({ type: 'hatch', pts: q }); break;
      case 'SOLID': case 'TRACE': {
        const c = ['corner1', 'corner2', 'corner4', 'corner3'].map((k) => e[k]).filter(Boolean);
        if (c.length >= 3) fills.push({ type: 'solid', pts: [...c.map((q) => [q.x, q.y]), [c[0].x, c[0].y]] });
        break;
      }
      case 'DIMENSION': case 'MTEXT': case 'TEXT': case 'INSERT': case 'POINT': break;
      default: skipped[e.type] = (skipped[e.type] || 0) + 1;
    }
  }
  return { polylines, fills, circles, counts, skipped };
}

const textOf = (t) => String(t ?? '').replace(/\\[A-Za-z][^;]*;/g, '').replace(/[{}]/g, '').replace(/\\P/g, ' ').trim();

// ---- main extraction ----------------------------------------------------------------------------
export async function extract(file, outDir, { views: viewsCfg = null, viewsDir = '.', log = console.log } = {}) {
  const drawing = await readDrawing(file);
  const { polylines, fills, circles, counts, skipped } = sampleEntities(drawing.entities);
  const dims = drawing.entities.filter((e) => e.type === 'DIMENSION').map((d) => ({
    name: d.name ?? d.blockName ?? null, handle: d.handle ?? null,
    text: textOf(d.text), valueMm: parseFloat(textOf(d.text)), measurement: d.measurement,
    p1: [d.subDefinitionPoint1.x, d.subDefinitionPoint1.y],
    p2: [d.subDefinitionPoint2.x, d.subDefinitionPoint2.y],
  })).map((d) => ({ ...d, valueMm: Number.isFinite(d.valueMm) ? d.valueMm : d.measurement }));
  const texts = drawing.entities.filter((e) => /TEXT/.test(e.type)).map((t) => ({ text: textOf(t.text), at: [t.insertionPoint?.x ?? t.startPoint?.x, t.insertionPoint?.y ?? t.startPoint?.y] }));

  const allPts = polylines.flat();
  const bx = [Math.min(...allPts.map((p) => p[0])), Math.max(...allPts.map((p) => p[0]))];
  const by = [Math.min(...allPts.map((p) => p[1])), Math.max(...allPts.map((p) => p[1]))];
  const isGround = (p) => p.length === 2 && Math.abs(p[0][1] - p[1][1]) < 1e-6 && Math.abs(p[0][0] - p[1][0]) > 0.6 * (bx[1] - bx[0]);

  let views = viewsCfg, layout = 'explicit';
  if (!views) {
    layout = 'auto-2x2';
    // Standard sheet: side (top-left), front (top-right), top/plan (bottom-left), rear (bottom-right).
    const grounds = polylines.filter(isGround).map((p) => p[0][1]).sort((a, b) => b - a);
    const xsSorted = [...new Set(allPts.filter((p) => !grounds.includes(p[1])).map((p) => Math.round(p[0])))].sort((a, b) => a - b);
    let gap = 0, splitX = 0;
    for (let i = 1; i < xsSorted.length; i++) if (xsSorted[i] - xsSorted[i - 1] > gap) { gap = xsSorted[i] - xsSorted[i - 1]; splitX = (xsSorted[i] + xsSorted[i - 1]) / 2; }
    const [gTop, gBot] = grounds;
    const pad = 20; // labelled dimension points may sit a few units below the drawn ground line
    views = {
      side: { box: [bx[0], gTop - pad, splitX, by[1]], ground: gTop, front: 'left' },
      front: { box: [splitX, gTop - pad, bx[1], by[1]], ground: gTop },
      top: { box: [bx[0], gBot + 5, splitX, gTop - pad - 1], front: 'left' },
      rear: { box: [splitX, gBot - pad, bx[1], gTop - pad - 1], ground: gBot, mirrored: true },
    };
  }

  const inBox = (p, b, tol = 1) => p[0] >= b[0] - tol && p[0] <= b[2] + tol && p[1] >= b[1] - tol && p[1] <= b[3] + tol;
  const out = {
    source: path.basename(file), format: drawing.format, header: drawing.header, layout,
    units: 'mm', extractedAt: new Date().toISOString(),
    entityCounts: counts, entitiesNotSampled: skipped,
    annotations: { dimensions: dims.map(({ name, text, measurement }) => ({ name, text, measurement })), texts },
    notes: [
      'Each view is scaled per axis from its own labelled dimensions; the drawing is illustrative and its views are not at one uniform scale.',
      'side: u = mm rearward from the front-most point, v = mm above ground. top: u = mm rearward, w = mm toward vehicle LEFT from centreline. front/rear: w = mm toward vehicle LEFT from centreline, v = mm above ground.',
      'fills = HATCH boundaries and SOLIDs (badge fills, arrowheads); they are annotation/decoration, not body lines.',
    ],
    warnings: [],
    views: {},
  };

  for (const [name, view] of Object.entries(views)) {
    if (view.external) {
      // a view traced from another source (tools/ingest/trace-raster.mjs), already in mm; merged as is
      const ext = JSON.parse(fs.readFileSync(path.resolve(viewsDir, view.external), 'utf8'));
      out.views[name] = { ...ext, external: view.external, ...(view.note ? { note: view.note } : {}) };
      out.warnings.push(`${name}: external view merged from ${view.external} (${ext.source ?? 'unknown source'})`);
      continue;
    }
    const b = view.box, tol = view.dim_tolerance ?? 3;
    const overrides = view.label_overrides ?? {};
    let vDims = dims.filter((d) => inBox(d.p1, b, tol) && inBox(d.p2, b, tol)).map((d) => {
      const o = overrides[d.name] ?? overrides[d.handle];
      if (!o) return { ...d, source: 'label' };
      const value = typeof o === 'number' ? o : o.value;
      out.warnings.push(`${name}: dimension ${d.name ?? d.handle} label "${d.text}" overridden with ${value} mm (${o.reason ?? 'views.json'})`);
      return { ...d, valueMm: value, source: 'override', labelText: d.text };
    });
    for (const x of view.extra_dims ?? []) vDims.push({ name: x.name ?? `extra-${x.axis}`, text: `${x.value} mm`, valueMm: x.value, measurement: Math.hypot(x.p2[0] - x.p1[0], x.p2[1] - x.p1[1]), p1: x.p1, p2: x.p2, source: 'extra', axisHint: x.axis, note: x.note });
    // horizontal = defining points share y (to 0.5% of the span), vertical = share x
    const span = (d) => Math.hypot(d.p2[0] - d.p1[0], d.p2[1] - d.p1[1]) || 1;
    const isH = (d) => d.axisHint ? ['u', 'w', 'x'].includes(d.axisHint) : Math.abs(d.p1[1] - d.p2[1]) < 0.005 * span(d);
    const isV = (d) => d.axisHint ? ['v', 'y'].includes(d.axisHint) : Math.abs(d.p1[0] - d.p2[0]) < 0.005 * span(d);
    const pick = (axisKey, pred) => { const want = view.dim_axes?.[axisKey]; return want ? vDims.find((d) => d.name === want) : vDims.find(pred); };
    const hk = name === 'side' || name === 'top' ? 'u' : 'w', vk = name === 'top' ? 'w' : 'v';
    const horiz = pick(hk, isH);
    const vert = pick(vk, (d) => d !== horiz && isV(d));
    const sx = horiz ? horiz.valueMm / Math.abs(horiz.p2[0] - horiz.p1[0]) : null;
    const sy = vert ? vert.valueMm / Math.abs(vert.p2[1] - vert.p1[1]) : null;
    if (!sx || !sy) out.warnings.push(`${name}: missing ${!sx ? 'horizontal' : ''}${!sx && !sy ? ' and ' : ''}${!sy ? 'vertical' : ''} labelled dimension; that axis falls back to the other axis scale or 1`);
    const SX = sx ?? sy ?? 1, SY = sy ?? sx ?? 1;

    const lines = polylines.filter((pl) => pl.every((p) => inBox(p, b)) && !isGround(pl));
    const vp = lines.flat();
    if (!vp.length) { out.warnings.push(`${name}: no geometry inside box ${JSON.stringify(b)}`); continue; }
    const minX = Math.min(...vp.map((p) => p[0])), maxX = Math.max(...vp.map((p) => p[0]));
    const minY = Math.min(...vp.map((p) => p[1])), maxY = Math.max(...vp.map((p) => p[1]));
    const r1 = (n) => Math.round(n * 10) / 10;

    let map, axes;
    if (name === 'side') {
      const x0 = view.front === 'right' ? maxX : minX, sgn = view.front === 'right' ? -1 : 1;
      map = ([x, y]) => [r1(sgn * (x - x0) * SX), r1((y - view.ground) * SY)];
      axes = ['u', 'v'];
    } else if (name === 'top') {
      const cy = view.centre_y ?? (vert ? (vert.p1[1] + vert.p2[1]) / 2 : (minY + maxY) / 2);
      // nose to sheet-left: vehicle left is toward the sheet bottom, so w = -(y - centre)
      map = ([x, y]) => [r1((x - minX) * SX), r1(-(y - cy) * SY)];
      axes = ['u', 'w'];
    } else {
      const cx = view.centre_x ?? (horiz ? (horiz.p1[0] + horiz.p2[0]) / 2 : (minX + maxX) / 2);
      const sign = view.mirrored ? -1 : 1; // rear view: sheet-left is vehicle-left (so w negates)
      map = ([x, y]) => [r1(sign * (x - cx) * SX), r1((y - view.ground) * SY)];
      axes = ['w', 'v'];
    }

    const vCircles = circles.filter((c) => inBox(c.c, b)).map((c) => ({ c: map(c.c), r: r1(c.r * (SX + SY) / 2) }));
    const m = vp.map(map);
    out.views[name] = {
      rawBox: b,
      scale: { [axes[0]]: sx, [axes[1]]: sy },
      dimensionsUsed: vDims.map((d) => ({ name: d.name, text: d.text, value_mm: d.valueMm, raw: +span(d).toFixed(1), source: d.source, axis: d === horiz ? axes[0] : d === vert ? axes[1] : null })),
      axes,
      extent: { [axes[0]]: [Math.min(...m.map((p) => p[0])), Math.max(...m.map((p) => p[0]))], [axes[1]]: [Math.min(...m.map((p) => p[1])), Math.max(...m.map((p) => p[1]))] },
      circles: vCircles,
      polylines: lines.map((pl) => pl.map(map)),
      fills: fills.filter((f) => f.pts.every((p) => inBox(p, b))).map((f) => ({ type: f.type, pts: f.pts.map(map) })),
      texts: texts.filter((t) => Number.isFinite(t.at[0]) && inBox(t.at, b)).map((t) => ({ text: t.text, at: map(t.at) })),
    };
  }

  // Wheels: concentric circle sets in the side view, largest = tyre.
  const side = out.views.side;
  if (side?.circles?.length) {
    const big = [...side.circles].sort((a, b) => b.r - a.r);
    const tyreR = big[0].r;
    const centres = big.filter((c) => Math.abs(c.r - tyreR) < 1).map((c) => c.c).sort((a, b) => a[0] - b[0]);
    side.wheels = { tyreRadius: tyreR, rimRadii: [...new Set(big.filter((c) => c.r < tyreR - 1).map((c) => c.r))].slice(0, 3), centres };
  }

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'blueprint.json'), JSON.stringify(out));

  // SVG preview of each view in mm, for visual checking (black = body lines, grey = fills, red = circles).
  for (const [name, v] of Object.entries(out.views)) {
    const [a, bb] = v.axes;
    const pad = 100, [x0, x1] = v.extent[a], [y0, y1] = v.extent[bb];
    const d = v.polylines.map((pl) => 'M' + pl.map((p) => `${p[0]},${-p[1]}`).join('L')).join('');
    const f = v.fills.map((pl) => 'M' + pl.pts.map((p) => `${p[0]},${-p[1]}`).join('L')).join('');
    fs.writeFileSync(path.join(outDir, `view-${name}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0 - pad} ${-y1 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" width="1600">` +
      `<rect x="${x0 - pad}" y="${-y1 - pad}" width="${x1 - x0 + 2 * pad}" height="${y1 - y0 + 2 * pad}" fill="#fff"/>` +
      `<path d="${f}" stroke="#999" stroke-width="3" fill="none"/>` +
      `<path d="${d}" stroke="#000" stroke-width="4" fill="none"/>` +
      v.circles.map((c) => `<circle cx="${c.c[0]}" cy="${-c.c[1]}" r="${c.r}" stroke="#d00" stroke-width="3" fill="none"/>`).join('') + '</svg>');
  }
  const summary = Object.fromEntries(Object.entries(out.views).map(([k, v]) => [k, { scale: v.scale, extent: v.extent, polylines: v.polylines.length, fills: v.fills.length }]));
  log(JSON.stringify({ format: out.format, layout, entityCounts: counts, entitiesNotSampled: skipped, views: summary, wheels: side?.wheels, warnings: out.warnings }, null, 1));
  return out;
}

// ---- CLI ----------------------------------------------------------------------------------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , file, outDir = '.', ...rest] = process.argv;
  if (!file) { console.error('usage: extract-dwg.mjs <file.dwg|file.dxf> <out-dir> [--views views.json]'); process.exit(1); }
  const vi = rest.indexOf('--views');
  const views = vi >= 0 ? JSON.parse(fs.readFileSync(rest[vi + 1], 'utf8')) : null;
  await extract(file, outDir, { views, viewsDir: vi >= 0 ? path.dirname(rest[vi + 1]) : '.' });
}
