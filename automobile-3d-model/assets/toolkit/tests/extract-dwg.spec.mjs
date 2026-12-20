// Drawing extractor (tools/ingest/extract-dwg.mjs): DXF input, entity sampling (SPLINE, ELLIPSE, HATCH, SOLID,
// bulged LWPOLYLINE), explicit view boxes, label overrides, hand-drawn dimensions, per-view per-axis scales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extract, splinePts, sampleEntities } from '../tools/ingest/extract-dwg.mjs';
import { readDxf } from '../tools/ingest/dxf-read.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quiet = () => {};

// Minimal ASCII DXF writer for the fixture
const ent = (type, pairs) => ['0', type, '8', '0', ...pairs.flatMap(([c, v]) => [String(c), String(v)])];
function dxf(entities) {
  return ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...entities.flat(), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
}
// Side view: a 2000 x 600 raw box labelled 4000 x 1500 mm (u scale 2.0, v scale 2.5), ground at y=0.
// Front view: x 3000..3800, labelled width 1600 (scale 2.0); its height is only a hand-drawn dimension (extra_dims).
const fixture = dxf([
  ent('LINE', [[10, 0], [20, 0], [11, 2000], [21, 0]]),
  ent('LINE', [[10, 0], [20, 600], [11, 2000], [21, 600]]),
  ent('ARC', [[10, 500], [20, 100], [40, 100], [50, 0], [51, 180]]),
  ent('CIRCLE', [[10, 1500], [20, 100], [40, 100]]),
  ent('LWPOLYLINE', [[90, 3], [70, 0], [10, 200], [20, 300], [42, 0.5], [10, 400], [20, 300], [10, 400], [20, 500]]),
  ent('SPLINE', [[70, 8], [71, 3], [72, 8], [73, 4], [74, 0], [40, 0], [40, 0], [40, 0], [40, 0], [40, 1], [40, 1], [40, 1], [40, 1], [10, 1000], [20, 200], [10, 1200], [20, 400], [10, 1400], [20, 400], [10, 1600], [20, 200]]),
  ent('ELLIPSE', [[10, 1000], [20, 450], [11, 100], [21, 0], [40, 0.5], [41, 0], [42, 6.283185307]]),
  ent('HATCH', [[2, 'SOLID'], [70, 1], [91, 1], [92, 2], [72, 0], [73, 1], [93, 4], [10, 1700], [20, 400], [10, 1800], [20, 400], [10, 1800], [20, 500], [10, 1700], [20, 500], [97, 0]]),
  ent('SOLID', [[10, 1900], [20, 50], [11, 1950], [21, 50], [12, 1900], [22, 80], [13, 1950], [23, 80]]),
  ent('DIMENSION', [[2, '*D1'], [1, '4000 mm'], [42, 2000], [13, 0], [23, 300], [14, 2000], [24, 300]]),
  ent('DIMENSION', [[2, '*D2'], [1, '999 mm'], [42, 600], [13, 1000], [23, 0], [14, 1000], [24, 600]]),
  ent('MTEXT', [[10, 50], [20, 550], [1, 'TEST']]),
  ent('LINE', [[10, 3000], [20, 0], [11, 3800], [21, 0]]),
  ent('LINE', [[10, 3000], [20, 0], [11, 3000], [21, 700]]),
  ent('LINE', [[10, 3800], [20, 0], [11, 3800], [21, 700]]),
  ent('DIMENSION', [[2, '*D3'], [1, '1600 mm'], [42, 800], [13, 3000], [23, 350], [14, 3800], [24, 350]]),
]);
const views = {
  side: { box: [-10, -10, 2100, 700], ground: 0, front: 'left', label_overrides: { '*D2': { value: 1500, reason: 'fixture: wrong label text' } } },
  front: { box: [2900, -10, 3900, 800], ground: 0, extra_dims: [{ axis: 'v', value: 1400, p1: [3850, 0], p2: [3850, 700], note: 'hand-drawn MTEXT + arrows' }] },
};

test('DXF reader normalises entities (radians, bulges, splines, hatch boundaries, dimensions)', () => {
  const d = readDxf(fixture);
  assert.equal(d.header.insunits, 4);
  const types = d.entities.map((e) => e.type);
  for (const t of ['LINE', 'ARC', 'CIRCLE', 'LWPOLYLINE', 'SPLINE', 'ELLIPSE', 'HATCH', 'SOLID', 'DIMENSION', 'MTEXT']) assert.ok(types.includes(t), t);
  const arc = d.entities.find((e) => e.type === 'ARC');
  assert.ok(Math.abs(arc.endAngle - Math.PI) < 1e-9, 'ARC angles converted to radians');
  const lw = d.entities.find((e) => e.type === 'LWPOLYLINE');
  assert.equal(lw.vertices.length, 3); assert.equal(lw.vertices[0].bulge, 0.5);
  const dim = d.entities.find((e) => e.type === 'DIMENSION' && e.name === '*D1');
  assert.deepEqual([dim.subDefinitionPoint1.x, dim.subDefinitionPoint2.x], [0, 2000]);
  const h = d.entities.find((e) => e.type === 'HATCH');
  assert.equal(h.boundaryPaths[0].vertices.length, 4);
});

test('sampling covers SPLINE (de Boor), ELLIPSE, bulges, HATCH and SOLID fills', () => {
  const d = readDxf(fixture);
  const sp = splinePts(d.entities.find((e) => e.type === 'SPLINE'));
  assert.ok(sp.length > 20, 'spline densely sampled');
  assert.deepEqual(sp[0].map(Math.round), [1000, 200]); // clamped B-spline starts at the first control point
  assert.deepEqual(sp.at(-1).map(Math.round), [1600, 200]);
  const mid = sp[Math.floor(sp.length / 2)];
  assert.ok(mid[1] > 300 && mid[1] < 400, `spline interior lies inside the control hull (${mid[1]})`);
  const s = sampleEntities(d.entities);
  assert.equal(s.fills.length, 2, 'one hatch boundary + one solid');
  assert.deepEqual(s.skipped, {}, 'every entity type handled');
  assert.equal(s.circles.length, 1);
});

test('explicit views: per-view per-axis scale, label override and hand-drawn dimension', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'extract-'));
  const file = path.join(dir, 'fixture.dxf');
  fs.writeFileSync(file, fixture);
  const bp = await extract(file, dir, { views, log: quiet });
  assert.equal(bp.format, 'DXF (ASCII)');
  assert.equal(bp.layout, 'explicit');
  const side = bp.views.side;
  assert.ok(Math.abs(side.scale.u - 2.0) < 1e-9, `side u scale ${side.scale.u}`);
  assert.ok(Math.abs(side.scale.v - 2.5) < 1e-9, `side v scale from the overridden label (${side.scale.v})`);
  assert.deepEqual(side.extent.u, [0, 4000]);
  assert.ok(bp.warnings.some((w) => /\*D2.*overridden with 1500/.test(w)), 'override is reported');
  assert.equal(side.fills.length, 2);
  assert.equal(side.texts[0].text, 'TEST');
  assert.ok(side.wheels && Math.abs(side.wheels.tyreRadius - 225) < 1e-6, 'wheel circle scaled with the mean of the view scales');
  const front = bp.views.front;
  assert.ok(Math.abs(front.scale.w - 2.0) < 1e-9);
  assert.ok(Math.abs(front.scale.v - 2.0) < 1e-9, `front v scale from extra_dims (${front.scale.v})`);
  assert.deepEqual(front.extent.w, [-800, 800]);
  assert.ok(fs.existsSync(path.join(dir, 'view-side.svg')) && fs.existsSync(path.join(dir, 'blueprint.json')));
});

const i7 = path.join(root, 'models/bmw-i7-g70/sources/bmw-i7-dimensions-mm.dwg');
const i7views = path.join(root, 'models/bmw-i7-g70/ingest/views.json');
test('real DWG (AC1021): all entity types sampled, front height label found, rear label override', { skip: !fs.existsSync(i7) || !fs.existsSync(i7views) }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'extract-i7-'));
  const bp = await extract(i7, dir, { views: JSON.parse(fs.readFileSync(i7views, 'utf8')), log: quiet });
  assert.match(bp.format, /AC1021/);
  assert.equal(Object.values(bp.entityCounts).reduce((a, b) => a + b, 0), 1066);
  assert.deepEqual(bp.entitiesNotSampled, {});
  assert.ok(Math.abs(bp.views.front.scale.v - 1.0113) < 1e-3, `front v scale ${bp.views.front.scale.v} (was missed by the old extractor)`);
  assert.ok(Math.abs(bp.views.rear.scale.v - 1544 / 1532.9) < 2e-3, 'rear height uses the 1544 override, not the 1479 label');
  const wb = bp.views.side.wheels.centres[1][0] - bp.views.side.wheels.centres[0][0];
  assert.ok(Math.abs(wb - 3217.2) < 1, `drawing wheelbase ${wb}`);
});

test('raster trace (trace-raster.mjs) gives a silhouette view that views.json can merge as "external"', async () => {
  const { PNG } = await import('pngjs');
  const { traceSilhouette } = await import('../tools/ingest/trace-raster.mjs');
  // 200 x 100 white image; a dark 1-px outline rectangle x 20..180, y 30..70 plus a "mirror" bump at x 60..70 (y 25..75)
  const img = new PNG({ width: 200, height: 100 });
  img.data.fill(255);
  const px = (x, y) => { const i = (y * 200 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 0; };
  for (let x = 20; x <= 180; x++) { px(x, 30); px(x, 70); }
  for (let y = 30; y <= 70; y++) { px(20, y); px(180, y); }
  for (let x = 60; x <= 70; x++) { px(x, 25); px(x, 75); }
  const v = traceSilhouette(img, { crop: [0, 0, 199, 99], lengthMm: 4000, widthMm: 1000, excludeU: [[900, 1300]], step: 1 });
  assert.ok(Math.abs(v.scale.u - 25) < 1e-9 && Math.abs(v.scale.w - 25) < 1e-9, `scales ${JSON.stringify(v.scale)}`);
  assert.deepEqual(v.extent.u, [0, 4000]);
  const at = (u) => v.polylines[1].find((p) => Math.abs(p[0] - u) < 13)[1];
  assert.equal(at(2000), 500, 'sheet-bottom edge is vehicle-left (+w) for a nose-left plan');
  assert.equal(at(1125), 625, 'mirror bump is traced but excluded from the width scale');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'extract-ext-'));
  fs.writeFileSync(path.join(dir, 'fixture.dxf'), fixture);
  fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify(v));
  const bp = await extract(path.join(dir, 'fixture.dxf'), dir, { views: { ...views, top: { external: 'plan.json' } }, viewsDir: dir, log: quiet });
  assert.deepEqual(bp.views.top.extent.u, [0, 4000]);
  assert.equal(bp.views.top.external, 'plan.json');
  assert.ok(bp.warnings.some((w) => /external view merged/.test(w)));
});
