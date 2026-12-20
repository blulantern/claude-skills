// Minimal ASCII DXF reader for vehicle dimension drawings. Returns entities in the same shape as
// libredwg-web's `convert()` output (angles in radians, points as {x, y, z}) so extract-dwg.mjs can
// treat DWG and DXF identically. Reads the HEADER ($INSUNITS) and the ENTITIES section (model space).
// Supported: LINE, ARC, CIRCLE, LWPOLYLINE, POLYLINE/VERTEX, SPLINE, ELLIPSE, SOLID/TRACE, HATCH
// (polyline and edge boundaries), DIMENSION, TEXT, MTEXT. Other entity types are counted only.

const D2R = Math.PI / 180;

function pairs(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) { i -= 1; continue; } // tolerate stray blank lines
    out.push([code, lines[i + 1].replace(/\s+$/, '')]);
  }
  return out;
}

const num = (v) => parseFloat(v);
const pt = (g, cx, cy, cz) => ({ x: num(g.get(cx)?.[0] ?? 0), y: num(g.get(cy)?.[0] ?? 0), z: num(g.get(cz)?.[0] ?? 0) });

// group an entity's pairs: Map code -> [values in order], plus the raw ordered list for repeated groups
function groupOf(list) {
  const g = new Map();
  for (const [c, v] of list) { if (!g.has(c)) g.set(c, []); g.get(c).push(v); }
  return g;
}

function vertexList(list, { bulge = 42 } = {}) {
  const v = [];
  for (const [c, val] of list) {
    if (c === 10) v.push({ x: num(val), y: 0, bulge: 0 });
    else if (c === 20 && v.length) v.at(-1).y = num(val);
    else if (c === bulge && v.length) v.at(-1).bulge = num(val);
  }
  return v;
}

function hatchBoundaries(list) {
  // walk the ordered pairs after the 91 (path count) group
  const paths = [];
  let i = list.findIndex(([c]) => c === 91);
  if (i < 0) return paths;
  const nPaths = parseInt(list[i][1], 10);
  i++;
  const next = (code) => { while (i < list.length && list[i][0] !== code) i++; return i < list.length ? list[i++][1] : null; };
  const read = () => list[i++];
  for (let p = 0; p < nPaths && i < list.length; p++) {
    const flag = parseInt(next(92), 10);
    if (flag & 2) { // polyline boundary
      const hasBulge = parseInt(next(72), 10), closed = parseInt(next(73), 10), n = parseInt(next(93), 10);
      const vertices = [];
      for (let k = 0; k < n; k++) {
        const x = num(next(10)), y = num(next(20));
        let bulge = 0;
        if (hasBulge && list[i]?.[0] === 42) bulge = num(read()[1]);
        vertices.push({ x, y, bulge });
      }
      paths.push({ boundaryPathTypeFlag: flag, isClosed: closed, vertices });
    } else {
      const n = parseInt(next(93), 10), edges = [];
      for (let k = 0; k < n; k++) {
        const t = parseInt(next(72), 10);
        if (t === 1) edges.push({ type: 'line', start: { x: num(next(10)), y: num(next(20)) }, end: { x: num(next(11)), y: num(next(21)) } });
        else if (t === 2) { const center = { x: num(next(10)), y: num(next(20)) }, radius = num(next(40)), a0 = num(next(50)), a1 = num(next(51)), ccw = parseInt(next(73), 10); edges.push({ type: 'arc', center, radius, startAngle: (ccw ? a0 : -a1) * D2R, endAngle: (ccw ? a1 : -a0) * D2R, isCCW: true }); }
        else if (t === 3) { const center = { x: num(next(10)), y: num(next(20)) }, majorAxisEndPoint = { x: num(next(11)), y: num(next(21)) }, axisRatio = num(next(40)), a0 = num(next(50)), a1 = num(next(51)); next(73); edges.push({ type: 'ellipse', center, majorAxisEndPoint, axisRatio, startAngle: a0 * D2R, endAngle: a1 * D2R }); }
        else if (t === 4) {
          const degree = parseInt(next(94), 10); next(73); next(74);
          const nk = parseInt(next(95), 10), nc = parseInt(next(96), 10);
          const knots = []; for (let q = 0; q < nk; q++) knots.push(num(next(40)));
          const controlPoints = []; for (let q = 0; q < nc; q++) controlPoints.push({ x: num(next(10)), y: num(next(20)) });
          edges.push({ type: 'spline', degree, knots, controlPoints });
        }
      }
      paths.push({ boundaryPathTypeFlag: flag, edges });
    }
    // skip source boundary object references
    if (list[i]?.[0] === 97) { const nRef = parseInt(read()[1], 10); for (let r = 0; r < nRef; r++) if (list[i]?.[0] === 330) i++; }
  }
  return paths;
}

function toEntity(type, list) {
  const g = groupOf(list);
  const base = { type, handle: g.get(5)?.[0] ?? null, layer: g.get(8)?.[0] ?? '0', isVisible: (g.get(60)?.[0] ?? '0').trim() !== '1', extrusionDirection: g.has(230) ? pt(g, 210, 220, 230) : { x: 0, y: 0, z: 1 } };
  switch (type) {
    case 'LINE': return { ...base, startPoint: pt(g, 10, 20, 30), endPoint: pt(g, 11, 21, 31) };
    case 'CIRCLE': return { ...base, center: pt(g, 10, 20, 30), radius: num(g.get(40)[0]) };
    case 'ARC': return { ...base, center: pt(g, 10, 20, 30), radius: num(g.get(40)[0]), startAngle: num(g.get(50)[0]) * D2R, endAngle: num(g.get(51)[0]) * D2R };
    case 'LWPOLYLINE': return { ...base, flag: parseInt(g.get(70)?.[0] ?? '0', 10), vertices: vertexList(list) };
    case 'ELLIPSE': return { ...base, center: pt(g, 10, 20, 30), majorAxisEndPoint: pt(g, 11, 21, 31), axisRatio: num(g.get(40)[0]), startAngle: num(g.get(41)?.[0] ?? 0), endAngle: num(g.get(42)?.[0] ?? 2 * Math.PI) };
    case 'SPLINE': {
      const ctrl = [], fit = [];
      for (const [c, v] of list) {
        if (c === 10) ctrl.push({ x: num(v), y: 0 }); else if (c === 20 && ctrl.length) ctrl.at(-1).y = num(v);
        else if (c === 11) fit.push({ x: num(v), y: 0 }); else if (c === 21 && fit.length) fit.at(-1).y = num(v);
      }
      return { ...base, flag: parseInt(g.get(70)?.[0] ?? '0', 10), degree: parseInt(g.get(71)?.[0] ?? '3', 10), knots: (g.get(40) ?? []).map(num), weights: (g.get(41) ?? []).map(num), controlPoints: ctrl, fitPoints: fit };
    }
    case 'SOLID': case 'TRACE': return { ...base, corner1: pt(g, 10, 20, 30), corner2: pt(g, 11, 21, 31), corner3: pt(g, 12, 22, 32), corner4: pt(g, 13, 23, 33) };
    case 'HATCH': return { ...base, patternName: g.get(2)?.[0], solidFill: parseInt(g.get(70)?.[0] ?? '0', 10), boundaryPaths: hatchBoundaries(list) };
    case 'DIMENSION': return { ...base, name: g.get(2)?.[0] ?? null, text: g.get(1)?.[0] ?? '', measurement: num(g.get(42)?.[0] ?? 'NaN'), definitionPoint: pt(g, 10, 20, 30), subDefinitionPoint1: pt(g, 13, 23, 33), subDefinitionPoint2: pt(g, 14, 24, 34), dimensionType: parseInt(g.get(70)?.[0] ?? '0', 10) };
    case 'TEXT': return { ...base, text: g.get(1)?.[0] ?? '', insertionPoint: pt(g, 10, 20, 30) };
    case 'MTEXT': return { ...base, text: [...(g.get(3) ?? []), ...(g.get(1) ?? [])].join(''), insertionPoint: pt(g, 10, 20, 30) };
    default: return { ...base };
  }
}

export function readDxf(text) {
  const P = pairs(text);
  const header = { insunits: null };
  const entities = [];
  let section = null;
  for (let i = 0; i < P.length; i++) {
    const [c, v] = P[i];
    if (c === 0 && v === 'SECTION') { section = P[i + 1]?.[1] ?? null; continue; }
    if (c === 0 && v === 'ENDSEC') { section = null; continue; }
    if (section === 'HEADER' && c === 9 && v === '$INSUNITS') header.insunits = parseInt(P[i + 1]?.[1], 10);
    if (section !== 'ENTITIES' || c !== 0) continue;
    // collect this entity's pairs up to the next 0-group
    let j = i + 1; const list = [];
    while (j < P.length && P[j][0] !== 0) list.push(P[j++]);
    if (v === 'POLYLINE') { // POLYLINE + VERTEX* + SEQEND
      const flag = parseInt(groupOf(list).get(70)?.[0] ?? '0', 10), vertices = [];
      while (j < P.length && P[j][0] === 0 && P[j][1] === 'VERTEX') {
        let k = j + 1; const vl = [];
        while (k < P.length && P[k][0] !== 0) vl.push(P[k++]);
        const vg = groupOf(vl);
        vertices.push({ x: num(vg.get(10)?.[0] ?? 0), y: num(vg.get(20)?.[0] ?? 0), bulge: num(vg.get(42)?.[0] ?? 0) });
        j = k;
      }
      if (P[j]?.[1] === 'SEQEND') { j++; while (j < P.length && P[j][0] !== 0) j++; }
      entities.push({ ...toEntity('POLYLINE', list), flag, vertices });
      i = j - 1;
      continue;
    }
    entities.push(toEntity(v, list));
    i = j - 1;
  }
  return { format: 'DXF (ASCII)', header, entities };
}
