#!/usr/bin/env node
// Trace the silhouette of one orthographic view in a raster drawing (e.g. a manufacturer press-kit
// dimension drawing rendered from a PDF) into a blueprint view, for use when the vector drawing lacks
// that view (the BMW XM DWG has no plan view).
//
// Usage:
//   node tools/ingest/trace-raster.mjs <image.png> <out.json> --view top --crop x0,y0,x1,y1
//        --length-mm 5110 [--width-mm 2005] [--front left|right] [--threshold 150] [--step 2]
//        [--exclude-u a-b,c-d] [--source "document name"]
//
// Per image column inside the crop the first and last dark pixel give the two silhouette edges. The u
// axis is scaled from --length-mm over the dark extent of the crop (labelled length, front-most to
// rear-most point); the across axis from --width-mm over the widest column outside --exclude-u (mm
// ranges, e.g. the mirrors), or from the u scale when --width-mm is omitted.
// Output (same shape as a view in ingest/blueprint.json): { axes, scale, extent, polylines: [edgeA,
// edgeB], circles: [], fills: [], texts: [], source }. Only the silhouette is traced; interior lines are
// not (use the image itself for feature reading). `extract-dwg.mjs` merges it into blueprint.json when
// views.json names it: { "top": { "external": "plan-trace.json" } }.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

export function traceSilhouette(img, { crop, lengthMm, widthMm = null, front = 'left', threshold = 150, step = 2, excludeU = [], view = 'top', source = null }) {
  const [x0, y0, x1, y1] = crop;
  const dark = (x, y) => { const i = (y * img.width + x) * 4; return (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3 < threshold; };
  const cols = [];
  for (let x = x0; x <= x1; x++) {
    let a = -1, b = -1;
    for (let y = y0; y <= y1; y++) if (dark(x, y)) { if (a < 0) a = y; b = y; }
    if (a >= 0) cols.push([x, a, b]);
  }
  if (cols.length < 10) throw new Error('trace-raster: no dark pixels inside the crop');
  const xmin = cols[0][0], xmax = cols.at(-1)[0];
  const su = lengthMm / (xmax - xmin);
  const uOf = (x) => (front === 'right' ? xmax - x : x - xmin) * su;
  const kept = cols.filter(([x]) => !excludeU.some(([a, b]) => uOf(x) >= a && uOf(x) <= b));
  const widest = kept.reduce((m, c) => (c[2] - c[1] > m[2] - m[1] ? c : m), kept[0]);
  const sw = widthMm ? widthMm / (widest[2] - widest[1]) : su;
  const cy = (widest[1] + widest[2]) / 2;
  // nose to sheet-left: vehicle left is toward the sheet bottom; image rows grow downward, so w = +(row - centre)
  const wOf = (y) => (front === 'right' ? -(y - cy) : (y - cy)) * sw;
  const r1 = (n) => Math.round(n * 10) / 10;
  const pick = cols.filter((c, i) => i % step === 0 || i === cols.length - 1);
  const edgeA = pick.map(([x, a]) => [r1(uOf(x)), r1(wOf(a))]);
  const edgeB = pick.map(([x, , b]) => [r1(uOf(x)), r1(wOf(b))]);
  const all = [...edgeA, ...edgeB];
  return {
    rawBox: crop, source: source ?? 'raster trace', traced: 'silhouette', axes: ['u', 'w'],
    scale: { u: su, w: sw },
    dimensionsUsed: [{ name: 'length', value_mm: lengthMm, raw: xmax - xmin, axis: 'u', source: 'raster' }, ...(widthMm ? [{ name: 'width', value_mm: widthMm, raw: widest[2] - widest[1], axis: 'w', source: 'raster' }] : [])],
    extent: { u: [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))], w: [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))] },
    circles: [], fills: [], texts: [],
    polylines: [edgeA, edgeB],
    view,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , file, out, ...rest] = process.argv;
  const opt = (k, d = null) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
  if (!file || !out || !opt('crop') || !opt('length-mm')) { console.error('usage: trace-raster.mjs <image.png> <out.json> --crop x0,y0,x1,y1 --length-mm L [--width-mm W] [--front left|right] [--threshold 150] [--exclude-u a-b,...] [--view top] [--source text]'); process.exit(1); }
  const img = PNG.sync.read(fs.readFileSync(file));
  const v = traceSilhouette(img, {
    crop: opt('crop').split(',').map(Number), lengthMm: +opt('length-mm'), widthMm: opt('width-mm') ? +opt('width-mm') : null,
    front: opt('front', 'left'), threshold: +opt('threshold', 150), step: +opt('step', 2), view: opt('view', 'top'),
    excludeU: (opt('exclude-u') ?? '').split(',').filter(Boolean).map((r) => r.split('-').map(Number)),
    source: opt('source', path.basename(file)),
  });
  fs.writeFileSync(out, JSON.stringify(v));
  console.log(JSON.stringify({ scale: v.scale, extent: v.extent, points: v.polylines[0].length }, null, 1));
}
