#!/usr/bin/env node
// SVG orthographic drawing -> ingest/blueprint.json (same view shape as extract-dwg.mjs), for vehicles
// whose only usable drawing is vector line art (e.g. an Illustrator export of a dimension drawing).
//
// Usage: node tools/ingest/extract-svg.mjs <model-dir> <drawing.svg> <views.json>
// views.json: {
//   "scale": { "mm_per_unit": 8.516 } | { "from": "side", "axis": "u", "value_mm": 5054 },  // one scale for all views
//            | { "per_view": { "side": { "u": 5822, "v": 1974 }, "front": { "w": 2327, "v": 1974 } } },
//              // per view and axis: the outline extent in mm (illustrative drawings whose labelled dimensions
//              // disagree between axes); a view left out uses the first view's v scale for both axes
//   "fills": { "#31312c": "OUTLINE", "#eaeaea": "DETAILS" },   // optional: filled shapes to keep (line art exported
//              // as outlined strokes); maps the computed fill colour to a layer name. Default: fills are text, skipped
//   "skip_groups": ["N-DIMENSIONS", "FILL-BACKGROUND"],         // top-level group ids to ignore
//   "views": { "side":  { "box": [x0,y0,x1,y1], "nose": "right" },
//              "top":   { "box": [...], "nose": "right" },
//              "front": { "box": [...] }, "rear": { "box": [...] } },
//   "ground": { "side": y, "front": y, "rear": y },            // optional; default = lowest outline point
//   "centreline": { "top": y, "front": x, "rear": x }          // optional; default = box/outline centre
// }
// Paths are sampled in headless Chrome (getPointAtLength + getCTM), so curves and transforms are exact.
// Every polyline keeps the id of the top-level drawing layer it came from in `polyline_layers`
// (e.g. OUTLINE / DETAILS / DIAGRAM / TRANSPORT), which helps classify lines (gap vs character vs outline).
// Conventions (as extract-dwg): side u = mm rearward from the front-most point, v = mm above ground;
// top u rearward, w toward vehicle LEFT; front/rear w toward vehicle LEFT, v above ground.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [modelDir, svgFile, viewsFile] = process.argv.slice(2);
if (!modelDir || !svgFile || !viewsFile) { console.error('usage: extract-svg.mjs <model-dir> <drawing.svg> <views.json>'); process.exit(2); }
const cfg = JSON.parse(fs.readFileSync(viewsFile, 'utf8'));
const svgText = fs.readFileSync(svgFile, 'utf8');

const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) });
const page = await browser.newPage();
await page.setContent(`<!doctype html><html><body style="margin:0">${svgText}</body></html>`);
const raw = await page.evaluate(({ skip, step, fills }) => {
  const svg = document.querySelector('svg');
  const out = [];
  const layerOf = (el) => { // top-level <g> under the svg root
    let n = el, top = null;
    while (n && n !== svg) { if (n.tagName === 'g' && n.parentNode === svg) top = n; n = n.parentNode; }
    return top?.id ?? '';
  };
  const skipped = (el) => { let n = el; while (n && n !== svg) { if (n.id && skip.includes(n.id)) return true; n = n.parentNode; } return false; };
  // Compound paths (hundreds of subpaths, e.g. outlined line art) make getPointAtLength quadratic: every call re-walks
  // the whole path. Split them into one temporary <path> per subpath, its first moveto made absolute.
  const splitSubpaths = (d) => {
    const toks = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
    const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
    const subs = []; let cur = null, x = 0, y = 0, sx = 0, sy = 0, i = 0, cmd = null;
    while (i < toks.length) {
      if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
      const lc = cmd.toLowerCase(), rel = cmd !== cmd.toUpperCase(), n = ARGS[lc];
      if (lc === 'z') { cur?.push('Z'); x = sx; y = sy; cmd = null; continue; }
      const a = toks.slice(i, i + n).map(Number); i += n;
      if (lc === 'm') {
        x = rel ? x + a[0] : a[0]; y = rel ? y + a[1] : a[1]; sx = x; sy = y;
        cur = [`M${x} ${y}`]; subs.push(cur);
        cmd = rel ? 'l' : 'L'; continue; // implicit lineto after a moveto
      }
      cur.push(cmd + a.join(' '));
      if (lc === 'h') x = rel ? x + a[0] : a[0];
      else if (lc === 'v') y = rel ? y + a[0] : a[0];
      else { x = rel ? x + a[n - 2] : a[n - 2]; y = rel ? y + a[n - 1] : a[n - 1]; }
    }
    return subs.map((c) => c.join(''));
  };
  for (const el of [...svg.querySelectorAll('path')]) {
    const d = el.getAttribute('d') ?? '';
    if ((d.match(/[Mm]/g) ?? []).length < 2) continue;
    for (const sd of splitSubpaths(d)) { const c = el.cloneNode(false); c.setAttribute('d', sd); el.parentNode.insertBefore(c, el); }
    el.remove();
  }
  for (const el of svg.querySelectorAll('path, line, polyline, polygon, circle, ellipse')) {
    if (skipped(el)) continue;
    const fill = el.getAttribute('fill'); const stroke = el.getAttribute('stroke');
    let fillLayer = null;
    if (fills) { // keep filled shapes of the listed colours (computed, so inherited fills count)
      const rgb = getComputedStyle(el).fill.match(/\d+/g)?.slice(0, 3).map(Number);
      const hex = rgb && '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');
      fillLayer = fills[hex] ?? null;
    }
    if (!fillLayer && fill && fill !== 'none' && (!stroke || stroke === 'none')) continue; // filled glyphs (text)
    const L = el.getTotalLength();
    if (!(L > 0)) continue;
    const m = el.getCTM();
    const n = Math.max(2, Math.ceil(L / step));
    const pts = [];
    for (let k = 0; k <= n; k++) { const p = el.getPointAtLength((k / n) * L); pts.push([p.x * m.a + p.y * m.c + m.e, p.x * m.b + p.y * m.d + m.f]); }
    // split at jumps (subpaths joined by moveto)
    let cur = [pts[0]];
    for (let k = 1; k < pts.length; k++) {
      const d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (d > step * 3) { if (cur.length > 1) out.push({ layer: fillLayer ?? layerOf(el), tag: el.tagName, sw: +(el.getAttribute('stroke-width') || 0), pts: cur }); cur = []; }
      cur.push(pts[k]);
    }
    if (cur.length > 1) out.push({ layer: fillLayer ?? layerOf(el), tag: el.tagName, sw: +(el.getAttribute('stroke-width') || 0), pts: cur });
  }
  return out;
}, { skip: cfg.skip_groups ?? [], step: cfg.sample_step ?? 0.6, fills: cfg.fills ?? null });
await browser.close();

const inBox = ([x, y], b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
const r1 = (v) => Math.round(v * 10) / 10;
const viewLines = {};
for (const [name, v] of Object.entries(cfg.views)) viewLines[name] = raw.filter((p) => p.pts.filter((q) => inBox(q, v.box)).length > p.pts.length * 0.8);

const bbox = (lines) => {
  const xs = lines.flatMap((l) => l.pts.map((p) => p[0])), ys = lines.flatMap((l) => l.pts.map((p) => p[1]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const outlineOf = (name) => { const o = viewLines[name].filter((l) => /OUTLINE/i.test(l.layer)); return o.length ? o : viewLines[name]; };

// one scale for every view, or per view and axis (scale.per_view: outline extent in mm)
const PV = cfg.scale.per_view;
let S = cfg.scale.mm_per_unit;
if (PV) S = null;
else if (!S) {
  const b = bbox(outlineOf(cfg.scale.from));
  S = cfg.scale.value_mm / (cfg.scale.axis === 'v' ? b[3] - b[1] : b[2] - b[0]);
}

const views = {};
for (const [name, v] of Object.entries(cfg.views)) {
  const lines = viewLines[name];
  const ob = bbox(outlineOf(name));
  const ground = cfg.ground?.[name] ?? ob[3];
  let Sh = S, Sv = S;
  if (PV) {
    const e = PV[name] ?? PV[Object.keys(PV)[0]], hk = name === 'side' || name === 'top' ? 'u' : 'w';
    Sv = (e.v ?? Object.values(e)[1]) / (ob[3] - ob[1]);
    Sh = e[hk] ? e[hk] / (ob[2] - ob[0]) : Sv;
  }
  let map, axes;
  if (name === 'side') {
    const front = v.nose === 'left' ? ob[0] : ob[2];
    map = ([x, y]) => [r1((v.nose === 'left' ? x - front : front - x) * Sh), r1((ground - y) * Sv)]; axes = ['u', 'v'];
  } else if (name === 'top') {
    const front = v.nose === 'left' ? ob[0] : ob[2];
    const cy = cfg.centreline?.top ?? (ob[1] + ob[3]) / 2;
    // looking down with the nose to the right, vehicle-left is up the sheet (and down with the nose left)
    map = ([x, y]) => [r1((v.nose === 'left' ? x - front : front - x) * Sh), r1((v.nose === 'left' ? y - cy : cy - y) * Sv)]; axes = ['u', 'w'];
  } else {
    const cx = cfg.centreline?.[name] ?? (ob[0] + ob[2]) / 2;
    // front view: sheet-right = vehicle-left; rear view: sheet-left = vehicle-left
    map = ([x, y]) => [r1((name === 'front' ? x - cx : cx - x) * Sh), r1((ground - y) * Sv)]; axes = ['w', 'v'];
  }
  const polylines = lines.map((l) => l.pts.map(map));
  const flat = polylines.flat();
  views[name] = {
    rawBox: v.box, source: path.basename(svgFile), traced: 'vector', axes,
    scale: { [axes[0]]: 1 / Sh, [axes[1]]: 1 / Sv },
    dimensionsUsed: PV ? [{ name: 'per_view', value_mm: PV[name] ?? null, raw: null, axis: axes.join(''), source: `outline ${name}` }]
      : [{ name: 'uniform', value_mm: cfg.scale.value_mm ?? null, raw: null, axis: cfg.scale.axis ?? null, source: cfg.scale.mm_per_unit ? 'config' : `outline ${cfg.scale.from}` }],
    extent: { [axes[0]]: [Math.min(...flat.map((p) => p[0])), Math.max(...flat.map((p) => p[0]))], [axes[1]]: [Math.min(...flat.map((p) => p[1])), Math.max(...flat.map((p) => p[1]))] },
    circles: [], fills: [], texts: [],
    polylines, polyline_layers: lines.map((l) => l.layer),
  };
}

const out = {
  source: path.basename(svgFile), format: 'SVG (vector line art)', layout: 'explicit', units: 'mm', extractedAt: new Date().toISOString(),
  entityCounts: raw.reduce((a, l) => ((a[l.layer] = (a[l.layer] ?? 0) + 1), a), {}),
  annotations: { dimensions: [], texts: [] },
  notes: [PV ? `Per-view, per-axis scale from the outline extents: ${Object.entries(views).map(([k, v]) => `${k} ${v.axes.map((a) => `${a} ${(1 / v.scale[a]).toFixed(4)}`).join(' ')}`).join('; ')} mm per SVG unit.` : `Uniform scale ${S.toFixed(4)} mm per SVG unit for all views.`,
    'side: u = mm rearward from the front-most point, v = mm above ground. top: u rearward, w toward vehicle LEFT. front/rear: w toward vehicle LEFT, v above ground.',
    'polyline_layers gives the drawing layer of each polyline (OUTLINE = silhouette/panel edges, DETAILS = features, TRANSPORT/DIAGRAM per the source file).'],
  warnings: [], views,
};
const dest = path.join(modelDir, 'ingest', 'blueprint.json');
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`wrote ${dest}: ${Object.entries(views).map(([k, v]) => `${k} ${v.polylines.length} lines, ${v.axes[0]} ${v.extent[v.axes[0]].map(Math.round).join('..')}, ${v.axes[1]} ${v.extent[v.axes[1]].map(Math.round).join('..')}`).join(' | ')}; scale ${PV ? Object.entries(views).map(([k, v]) => `${k} ${v.axes.map((a) => (1 / v.scale[a]).toFixed(3)).join('/')}`).join(', ') : S.toFixed(3)} mm/unit`);
