#!/usr/bin/env node
// Generates a small, deterministic test vehicle that follows the GLB contract
// produced by the geometry pipeline (see viewer/README.md, "GLB contract").
//
//   node tests/fixtures/make-fixture.mjs
//
// Output: tests/fixtures/test-vehicle/{spec.json, materials.json, paints.json,
//         build/test-vehicle.glb} and tests/fixtures/registry.json
//
// materials.json and paints.json are copied from models/rivian-r1t when present, else from the pipeline templates
// (tools/templates); FIXTURE_SOURCE=<id> picks models/<id> explicitly.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PNG } from 'pngjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const ID = 'test-vehicle';
const OUT = path.join(HERE, ID);

// --- Node polyfill: GLTFExporter (binary) uses FileReader -------------------
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buf).toString('base64')}`;
        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      });
    }
  };
}

const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
// Source of the libraries: FIXTURE_SOURCE=<models/<id>> when set, else models/rivian-r1t (the toolkit's reference model,
// whose baked textures exercise texture loading) when present, else the pipeline templates (tools/templates). Models that
// are being built in this repo are never picked implicitly: the tests must not depend on a model under construction.
const SOURCE = (() => {
  const has = (dir) => ['materials.json', 'paints.json'].every((f) => fs.existsSync(path.join(dir, f)));
  const candidates = [process.env.FIXTURE_SOURCE && path.join(ROOT, 'models', process.env.FIXTURE_SOURCE), path.join(ROOT, 'models/rivian-r1t'), path.join(ROOT, 'tools/templates')];
  if (process.env.FIXTURE_SOURCE && !has(candidates[0])) throw new Error(`fixture: FIXTURE_SOURCE=${process.env.FIXTURE_SOURCE}: models/<id> needs materials.json and paints.json`);
  const dir = candidates.find((x) => x && has(x));
  if (!dir) throw new Error('fixture: no materials.json + paints.json to copy the libraries from (tools/templates is missing)');
  return dir;
})();
const SOURCE_ID = path.relative(ROOT, SOURCE);
const materialsLib = readJSON(path.join(SOURCE, 'materials.json'));
const paintsLib = readJSON(path.join(SOURCE, 'paints.json'));
// Baked texture sets (texture.files, relative to the source dir): point them at the source's built PNGs when they
// exist, so material swaps load real textures; otherwise drop the block (the viewer then falls back to a procedural normal).
{
  const rel = path.relative(OUT, SOURCE).split(path.sep).join('/');
  for (const mdef of materialsLib.materials) {
    const f = mdef.texture?.files;
    if (!f) continue;
    const all = [f, ...Object.values(f.variants || {})];
    const ok = all.every((x) => ['basecolor', 'normal', 'orm'].every((k) => !x[k] || fs.existsSync(path.join(SOURCE, x[k]))));
    if (!ok) { delete mdef.texture.files; continue; }
    for (const x of all) for (const k of ['basecolor', 'normal', 'orm']) if (x[k]) x[k] = `${rel}/${x[k]}`;
  }
}
// Lamp contract (mirrors the pipeline): emitter materials carry a `lamp` block, plus top-level `lamp_functions`.
// Fallback definitions keep the fixture valid if the copied library predates the contract.
const LAMP_FALLBACK = {
  'mat-lamp-drl': ['drl', '#f4f6f8', '#d9dde2', '#eef4ff', 4],
  'mat-lamp-low': ['low_beam', '#fbfbf6', '#c9ccd0', '#fff8ec', 6],
  'mat-lamp-turn': ['turn', '#ffb347', '#8a5a22', '#ff9a1f', 3.5],
  'mat-lamp-fog': ['fog', '#f4f6f8', '#c9ccd0', '#ffffff', 3],
  'mat-lamp-tail': ['tail', '#d0161b', '#4a0b0d', '#ff1a1a', 2.2],
  'mat-lamp-brake': ['brake', '#e0161b', '#4a0b0d', '#ff2a2a', 5],
  'mat-lamp-reverse': ['reverse', '#f4f6f8', '#9a9ea3', '#ffffff', 3],
  // illuminated kidney-grille contour (BMW "Iconic Glow"), cool white
  'mat-lamp-grille-glow': ['grille_glow', '#e8ecf2', '#2a2c2e', '#f4f7ff', 2.6],
};
const LAMP_PASSIVE_FALLBACK = {
  'mat-lamp-reflector': { baseColor: '#e9ecef', metalness: 1, roughness: 0.08 },
  'mat-lamp-lens-clear': { baseColor: '#ffffff', roughness: 0.04, clearcoat: 1, transmission: 1, ior: 1.49, thickness: 2 },
  'mat-lamp-lens-red': { baseColor: '#ff3b3b', roughness: 0.05, clearcoat: 1, transmission: 0.85, ior: 1.49, thickness: 2 },
};
for (const [id, [fn, base, off, em, k]] of Object.entries(LAMP_FALLBACK)) {
  if (materialsLib.materials.some((m) => m.id === id)) continue;
  materialsLib.materials.push({ id, name: id, material_class: 'light', category: 'light',
    pbr: { baseColor: base, metalness: 0, roughness: 0.3, emissive: em, emissiveIntensity: k },
    lamp: { function: fn, off_base_color: off, on_emissive: em, on_intensity: k } });
}
for (const [id, pbr] of Object.entries(LAMP_PASSIVE_FALLBACK)) {
  if (!materialsLib.materials.some((m) => m.id === id)) materialsLib.materials.push({ id, name: id, material_class: 'light', category: 'light', pbr });
}
materialsLib.lamp_functions ??= {
  drl: 'Daytime running lights', low_beam: 'Headlamps (low beam)', turn: 'Turn signals', fog: 'Auxiliary / fog lamps',
  tail: 'Tail / position lamps', brake: 'Brake lamps', reverse: 'Reverse lamps',
};
materialsLib.lamp_functions.grille_glow ??= 'Kidney grille glow';
// Slot choice materials (fallbacks if the copied library lacks them).
const SLOT_FALLBACK = {
  'mat-leather-ocean': { baseColor: '#2c4a5e', roughness: 0.55, sheen: 0.3 },
  'mat-wood-ash-light': { baseColor: '#c9b08a', roughness: 0.6 },
  'mat-plastic-gloss-black': { baseColor: '#0c0d0f', roughness: 0.12, clearcoat: 1 },
  'mat-chrome': { baseColor: '#f2f4f6', metalness: 1, roughness: 0.04 },
};
for (const [id, pbr] of Object.entries(SLOT_FALLBACK)) {
  if (!materialsLib.materials.some((m) => m.id === id)) materialsLib.materials.push({ id, name: id, material_class: 'plastic_composite', category: 'trim', pbr });
}
const matDefs = new Map(materialsLib.materials.map((m) => [m.id, m]));

// --- materials -----------------------------------------------------------------
const matCache = new Map();
function material(id) {
  if (matCache.has(id)) return matCache.get(id);
  const def = matDefs.get(id);
  if (!def) throw new Error(`fixture: unknown material ${id}`);
  const p = def.pbr || {};
  const m = new THREE.MeshPhysicalMaterial({
    name: id,
    color: new THREE.Color(p.baseColor || '#888888'),
    metalness: p.metalness ?? 0,
    roughness: p.roughness ?? 0.5,
    clearcoat: p.clearcoat ?? 0,
    clearcoatRoughness: p.clearcoatRoughness ?? 0,
    transmission: p.transmission ?? 0,
    ior: p.ior ?? 1.5,
    thickness: (p.thickness ?? 0) * 0.001,
    emissive: new THREE.Color(p.emissive || '#000000'),
    emissiveIntensity: p.emissiveIntensity ?? 0,
    opacity: p.opacity ?? 1,
    transparent: (p.opacity ?? 1) < 1,
  });
  matCache.set(id, m);
  return m;
}

// --- geometry helpers (spec frame, metres) -------------------------------------
const mm = (v) => v * 0.001;
function box(x0, x1, y0, y1, z0, z1, rounded = 0) {
  const sx = Math.abs(x1 - x0), sy = Math.abs(y1 - y0), sz = Math.abs(z1 - z0);
  const g = rounded > 0
    ? new RoundedBoxGeometry(sx, sy, sz, 3, Math.min(rounded, sx / 2.1, sy / 2.1, sz / 2.1))
    : new THREE.BoxGeometry(sx, sy, sz);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

const parts = [];
function partDef(id, assembly, materialId, extra = {}) {
  const def = matDefs.get(materialId);
  const paintZone = materialId === 'PAINT_BODY' ? 'body' : materialId === 'PAINT_ACCENT' ? 'accent' : materialId === 'PAINT_CALIPER' ? 'caliper' : null;
  const p = {
    id, name: extra.name || id.replace(/-/g, ' '), assembly, parent: extra.parent ?? null, children: [],
    category: extra.category || 'generic',
    paintable: !!paintZone, paint_zone: paintZone,
    material: materialId, material_class: extra.materialClass || def.material_class,
    provenance: { geometry: extra.provenance || 'estimated', source_ref: 'test fixture', confidence: extra.confidence ?? 0.5 },
    confidence: extra.confidence ?? 0.5,
  };
  if (extra.structural) p.structural = extra.structural;
  if (extra.articulation) p.articulation = extra.articulation;
  if (extra.lamp) p.lamp = { function: extra.lamp[0], side: extra.lamp[1] };
  parts.push(p);
  return p;
}
function userDataFor(p) {
  return {
    partId: p.id, assembly: p.assembly, materialId: p.material, materialClass: p.material_class,
    paintable: p.paintable, paintZone: p.paint_zone, provenance: p.provenance.geometry, confidence: p.confidence,
    ...(p.lamp ? { lampFunction: p.lamp.function, lampSide: p.lamp.side } : {}),
  };
}
function meshPart(parent, id, assembly, materialId, geom, extra = {}) {
  const p = partDef(id, assembly, materialId, extra);
  const mesh = new THREE.Mesh(geom, material(materialId));
  mesh.name = id;
  mesh.userData = userDataFor(p);
  parent.add(mesh);
  return mesh;
}
function groupPart(parent, id, assembly, materialId, geoms, extra = {}) {
  const p = partDef(id, assembly, materialId, extra);
  const g = new THREE.Group();
  g.name = id;
  g.userData = userDataFor(p);
  geoms.forEach(([suffix, geom]) => {
    const m = new THREE.Mesh(geom, material(materialId));
    m.name = `${id}_${suffix}`;
    m.userData = userDataFor(p);
    g.add(m);
  });
  parent.add(g);
  return g;
}
function pivot(parent, partId, posMm, articulation) {
  const pv = new THREE.Group();
  pv.name = `${partId}__pivot`;
  pv.position.set(mm(posMm[0]), mm(posMm[1]), mm(posMm[2]));
  pv.userData = { articulation };
  parent.add(pv);
  return pv;
}
// geometry authored in spec frame, re-expressed relative to a pivot position
const rel = (g, posMm) => g.translate(-mm(posMm[0]), -mm(posMm[1]), -mm(posMm[2]));

// --- scene --------------------------------------------------------------------------
const root = new THREE.Group();
root.name = 'VEHICLE_ROOT';
// Same root transform as the pipeline: +90 deg about Y plus an X mirror, so spec +X (front) -> glTF +Z and
// spec +Z (vehicle left) -> glTF +X, which is the vehicle's physical left when it faces +Z.
root.rotation.y = Math.PI / 2;
root.scale.x = -1;
const groups = {};
for (const [id, name] of [['frame', 'FRAME'], ['body_in_white', 'BODY_IN_WHITE'], ['interior', 'INTERIOR'], ['closures', 'CLOSURES'],
  ['exterior_body', 'EXTERIOR_BODY'], ['exterior_trim', 'EXTERIOR_TRIM'], ['glass_and_lighting', 'GLASS_LIGHTING'], ['wheels_tires', 'WHEELS_TIRES']]) {
  const g = new THREE.Group();
  g.name = name;
  root.add(g);
  groups[id] = g;
}

const WB = 3.45, R = 0.446, TRACK = 1.74;
const wheels = [['front-left', 0, 1], ['front-right', 0, -1], ['rear-left', -WB, 1], ['rear-right', -WB, -1]];

// FRAME
meshPart(groups.frame, 'frame-rail-left', 'frame', 'mat-press-hardened-steel', box(-4.0, 0.95, 0.36, 0.5, 0.42, 0.54), { structural: { gauge_mm: 2.5 } });
meshPart(groups.frame, 'frame-rail-right', 'frame', 'mat-press-hardened-steel', box(-4.0, 0.95, 0.36, 0.5, -0.54, -0.42), { structural: { gauge_mm: 2.5 } });
meshPart(groups.frame, 'battery-pack', 'frame', 'mat-battery-enclosure', box(-3.0, -0.4, 0.26, 0.42, -0.78, 0.78, 0.02));
meshPart(groups.frame, 'crossmember-front', 'frame', 'mat-aluminum-casting', box(0.55, 0.75, 0.36, 0.5, -0.6, 0.6));
for (const [w, x, s] of wheels) {
  const rotor = new THREE.CylinderGeometry(0.19, 0.19, 0.03, 32).rotateX(Math.PI / 2).translate(x, R, s * (TRACK / 2 - 0.12));
  meshPart(groups.frame, `brake-rotor-${w}`, 'frame', 'mat-brake-rotor', rotor);
  meshPart(groups.frame, `caliper-${w}`, 'frame', 'PAINT_CALIPER', box(x + 0.1, x + 0.22, R + 0.05, R + 0.17, s * (TRACK / 2 - 0.16), s * (TRACK / 2 - 0.08), 0.015), { materialClass: 'aluminum_casting' });
}

// BODY IN WHITE
meshPart(groups.body_in_white, 'floor-pan', 'body_in_white', 'mat-ahss', box(-4.2, 0.6, 0.5, 0.54, -0.92, 0.92));
for (const [side, s] of [['left', 1], ['right', -1]]) {
  const a = new THREE.BoxGeometry(0.07, 1.05, 0.07).rotateZ(0.76).translate(-1.14, 1.5, s * 0.86);
  meshPart(groups.body_in_white, `pillar-a-${side}`, 'body_in_white', 'mat-uhss', a);
  meshPart(groups.body_in_white, `pillar-b-${side}`, 'body_in_white', 'mat-press-hardened-steel', box(-1.95, -1.85, 1.1, 1.86, s * 0.84, s * 0.9));
  meshPart(groups.body_in_white, `roof-rail-${side}`, 'body_in_white', 'mat-uhss', box(-2.6, -1.5, 1.84, 1.9, s * 0.82, s * 0.9));
  meshPart(groups.body_in_white, `rocker-${side}`, 'body_in_white', 'mat-aluminum-sheet', box(-2.7, -0.75, 0.5, 0.62, s * 0.86, s * 0.96));
}
meshPart(groups.body_in_white, 'shock-tower-front', 'body_in_white', 'mat-aluminum-casting', box(-0.25, 0.25, 0.55, 0.95, -0.7, 0.7));

// INTERIOR
for (const [side, z] of [['left', 0.42], ['right', -0.42]]) {
  groupPart(groups.interior, `seat-front-${side}`, 'interior', 'mat-leather-black', [
    ['cushion', box(-2.05, -1.55, 0.62, 0.78, z - 0.25, z + 0.25, 0.05)],
    ['back', new RoundedBoxGeometry(0.14, 0.72, 0.5, 2, 0.05).rotateZ(-0.2).translate(-2.1, 1.12, z)],
  ], { category: 'seat' });
}
groupPart(groups.interior, 'seat-rear-bench', 'interior', 'mat-leather-black', [
  ['cushion', box(-2.6, -2.15, 0.62, 0.76, -0.75, 0.75, 0.05)],
  ['back', box(-2.62, -2.48, 0.76, 1.42, -0.75, 0.75, 0.05)],
], { category: 'seat' });
meshPart(groups.interior, 'dash', 'interior', 'mat-plastic-textured-black', box(-1.15, -0.8, 0.9, 1.15, -0.85, 0.85, 0.04));
meshPart(groups.interior, 'dash-trim', 'interior', 'mat-wood-open-pore', box(-1.17, -1.14, 0.98, 1.05, -0.8, 0.8));
meshPart(groups.interior, 'steering-wheel', 'interior', 'mat-plastic-textured-black',
  new THREE.TorusGeometry(0.18, 0.018, 12, 40).rotateY(Math.PI / 2).rotateZ(-0.35).translate(-1.4, 1.12, 0.42));
meshPart(groups.interior, 'display-center', 'interior', 'mat-display', box(-1.22, -1.18, 1.0, 1.24, -0.18, 0.18), { confidence: 0.3 });

// CLOSURES (pivots at hinge positions, children authored relative to the pivot)
for (const [side, s] of [['left', 1], ['right', -1]]) {
  const hinge = [-800, 1000, s * 1000];
  const pv = pivot(groups.closures, `door-front-${side}`, hinge, { type: 'hinge', axis: [0, s, 0], limits_deg: [0, 68] });
  meshPart(pv, `door-front-${side}`, 'closures', 'PAINT_BODY', rel(box(-1.9, -0.8, 0.58, 1.12, s * 0.985, s * 1.03, 0.012), hinge), { category: 'closure', articulation: { type: 'hinge', axis: [0, s, 0], limits_deg: [0, 68] } });
  meshPart(pv, `door-front-${side}-glass`, 'closures', 'mat-glass-clear', rel(box(-1.85, -1.55, 1.14, 1.8, s * 0.9, s * 0.91), hinge), { parent: `door-front-${side}` });
}
{
  const hinge = [-700, 1130, 0];
  const pv = pivot(groups.closures, 'hood', hinge, { type: 'hinge', axis: [0, 0, 1], limits_deg: [0, 55] });
  meshPart(pv, 'hood', 'closures', 'PAINT_BODY', rel(box(-0.72, 0.95, 1.1, 1.15, -0.95, 0.95, 0.02), hinge), { category: 'closure', articulation: { type: 'hinge', axis: [0, 0, 1], limits_deg: [0, 55] } });
}
{
  const hinge = [-4380, 640, 0];
  const pv = pivot(groups.closures, 'tailgate', hinge, { type: 'hinge', axis: [0, 0, 1], limits_deg: [0, 90] });
  meshPart(pv, 'tailgate', 'closures', 'PAINT_BODY', rel(box(-4.42, -4.36, 0.64, 1.12, -0.95, 0.95, 0.015), hinge), { category: 'closure', articulation: { type: 'hinge', axis: [0, 0, 1], limits_deg: [0, 90] } });
  // Full-width rear light strip on the tailgate (as on the R1T): tail + brake segments under one red lens. They hang
  // from the tailgate pivot, so lamp sources derived from them must follow the tailgate when it opens.
  const A = 'glass_and_lighting';
  meshPart(pv, 'light-bar-rear', A, 'mat-lamp-tail', rel(box(-4.44, -4.42, 1.02, 1.06, -0.92, 0.92), hinge), { lamp: ['tail', 'center'] });
  meshPart(pv, 'light-bar-rear-brake', A, 'mat-lamp-brake', rel(box(-4.44, -4.42, 0.97, 1.0, -0.92, 0.92), hinge), { lamp: ['brake', 'center'] });
  meshPart(pv, 'taillamp-lens', A, 'mat-lamp-lens-red', rel(box(-4.46, -4.455, 0.96, 1.08, -0.94, 0.94), hinge));
}
{
  const at = [-4300, 1135, 0];
  const pv = pivot(groups.closures, 'tonneau-cover', at, { type: 'slide', axis: [1, 0, 0], limits_mm: [0, 1350] });
  meshPart(pv, 'tonneau-cover', 'closures', 'mat-plastic-textured-black', rel(box(-4.32, -2.72, 1.12, 1.14, -0.9, 0.9), at), { category: 'closure', articulation: { type: 'slide', axis: [1, 0, 0], limits_mm: [0, 1350] } });
}

// EXTERIOR BODY (paintable)
// Two-tone contract: the painted body is pre-split along the coachline (y = 0.8 m here). Both halves keep PAINT_BODY;
// the lower one carries userData.paintSplit = 'lower'.
{
  const g = groupPart(groups.exterior_body, 'body-lower', 'exterior_body', 'PAINT_BODY', [
    ['upper', box(-4.38, 1.05, 0.8, 1.1, -0.98, 0.98, 0.08)],
    ['lower', box(-4.38, 1.05, 0.5, 0.8, -0.98, 0.98, 0.08)],
  ]);
  g.getObjectByName('body-lower_lower').userData.paintSplit = 'lower';
}
meshPart(groups.exterior_body, 'cab', 'exterior_body', 'PAINT_BODY', box(-2.68, -1.5, 1.08, 1.9, -0.9, 0.9, 0.08));
meshPart(groups.exterior_body, 'bed-side-left', 'exterior_body', 'PAINT_BODY', box(-4.38, -2.72, 1.08, 1.12, 0.9, 0.98));
meshPart(groups.exterior_body, 'bed-side-right', 'exterior_body', 'PAINT_BODY', box(-4.38, -2.72, 1.08, 1.12, -0.98, -0.9));
for (const [side, s] of [['left', 1], ['right', -1]]) {
  meshPart(groups.exterior_body, `mirror-cap-${side}`, 'exterior_body', 'PAINT_ACCENT', box(-0.98, -0.82, 1.18, 1.32, s * 0.98, s * 1.18, 0.03), { materialClass: 'plastic_composite' });
}

// EXTERIOR TRIM
meshPart(groups.exterior_trim, 'bumper-front', 'exterior_trim', 'mat-plastic-textured-black', box(0.95, 1.12, 0.4, 0.68, -0.96, 0.96, 0.05));
meshPart(groups.exterior_trim, 'bumper-rear', 'exterior_trim', 'mat-plastic-textured-black', box(-4.5, -4.34, 0.4, 0.66, -0.96, 0.96, 0.05));
meshPart(groups.exterior_trim, 'badge-front', 'exterior_trim', 'mat-badge-placeholder', box(1.05, 1.07, 0.78, 0.86, -0.12, 0.12), { confidence: 0.3 }); // low confidence (parts browser filter)

// GLASS & LIGHTING
{
  const ws = new THREE.BoxGeometry(0.01, 1.05, 1.66).rotateZ(0.76).translate(-1.14, 1.5, 0);
  meshPart(groups.glass_and_lighting, 'windshield', 'glass_and_lighting', 'mat-glass-windshield', ws);
  meshPart(groups.glass_and_lighting, 'rear-glass', 'glass_and_lighting', 'mat-glass-privacy', box(-2.7, -2.68, 1.25, 1.75, -0.7, 0.7));
  const gl = groups.glass_and_lighting, A = 'glass_and_lighting';
  for (const [side, s] of [['left', 1], ['right', -1]]) {
    // stadium DRL ring (emitter), low-beam projector, reflector and clear outer lens
    const hl = new THREE.CapsuleGeometry(0.05, 0.12, 4, 12).translate(1.06, 0.95, s * 0.78);
    meshPart(gl, `headlamp-${side}`, A, 'mat-lamp-drl', hl, { lamp: ['drl', side] });
    meshPart(gl, `low-beam-${side}`, A, 'mat-lamp-low', new THREE.CylinderGeometry(0.03, 0.03, 0.02, 20).rotateZ(Math.PI / 2).translate(1.1, 0.9, s * 0.66), { lamp: ['low_beam', side] });
    meshPart(gl, `headlamp-reflector-${side}`, A, 'mat-lamp-reflector', box(1.03, 1.05, 0.84, 1.06, s * 0.6, s * 0.86));
    meshPart(gl, `headlamp-lens-${side}`, A, 'mat-lamp-lens-clear', box(1.115, 1.125, 0.84, 1.06, s * 0.6, s * 0.86));
    meshPart(gl, `turn-front-${side}`, A, 'mat-lamp-turn', box(1.08, 1.11, 0.74, 0.79, s * 0.7, s * 0.9), { lamp: ['turn', side] });
    meshPart(gl, `turn-rear-${side}`, A, 'mat-lamp-turn', box(-4.45, -4.43, 0.9, 0.98, s * 0.72, s * 0.92), { lamp: ['turn', side] });
    meshPart(gl, `fog-lamp-${side}`, A, 'mat-lamp-fog', box(1.1, 1.13, 0.45, 0.5, s * 0.6, s * 0.75), { lamp: ['fog', side] });
    meshPart(gl, `reverse-lamp-${side}`, A, 'mat-lamp-reverse', box(-4.52, -4.5, 0.55, 0.6, s * 0.5, s * 0.68), { lamp: ['reverse', side] });
  }
  meshPart(gl, 'light-bar-front', A, 'mat-lamp-drl', box(1.05, 1.07, 0.93, 0.95, -0.72, 0.72), { lamp: ['drl', 'center'] });
  // illuminated kidney-grille contours (grille_glow), one per kidney: a thin ring facing forward (+X)
  for (const [side, s] of [['left', 1], ['right', -1]]) {
    const ring = new THREE.TorusGeometry(0.1, 0.006, 6, 40).scale(1, 1, 1).rotateY(Math.PI / 2).scale(1, 1, 0.9).translate(1.14, 0.8, s * 0.3);
    meshPart(gl, `kidney-glow-${side}`, A, 'mat-lamp-grille-glow', ring, { lamp: ['grille_glow', side] });
  }
  meshPart(gl, 'brake-lamp-center', A, 'mat-lamp-brake', box(-2.72, -2.7, 1.86, 1.89, -0.3, 0.3), { lamp: ['brake', 'center'] });
}

// PART VARIANTS (spec.options.part_variants): optional running boards, standard vs off-road front protection
for (const [side, s] of [['left', 1], ['right', -1]]) {
  meshPart(groups.exterior_trim, `running-board-${side}`, 'exterior_trim', 'mat-plastic-textured-black', box(-2.9, -0.95, 0.36, 0.42, s * 0.98, s * 1.12, 0.02));
}
meshPart(groups.exterior_trim, 'front-skid-plate', 'exterior_trim', 'mat-trim-satin-metal', box(0.95, 1.1, 0.36, 0.4, -0.5, 0.5, 0.01));
meshPart(groups.exterior_trim, 'front-skid-guard-offroad', 'exterior_trim', 'mat-trim-satin-metal', box(0.9, 1.22, 0.3, 0.4, -0.7, 0.7, 0.02));

// WHEELS & TYRES
for (const [w, x, s] of wheels) {
  const z = s * TRACK / 2;
  const tire = new THREE.TorusGeometry(0.36, 0.086, 16, 48).scale(1, 1, 1.45).translate(x, R, z);
  meshPart(groups.wheels_tires, `tire-${w}`, 'wheels_tires', 'mat-tire-rubber', tire);
  const geoms = [['barrel', new THREE.CylinderGeometry(0.29, 0.29, 0.2, 40, 1, true).rotateX(Math.PI / 2).translate(x, R, z)]];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    geoms.push([`spoke${i}`, new THREE.BoxGeometry(0.05, 0.26, 0.03).translate(0, 0.14, 0).rotateZ(a).translate(x, R, z + s * 0.09)]);
  }
  geoms.push(['hub', new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20).rotateX(Math.PI / 2).translate(x, R, z + s * 0.09)]);
  groupPart(groups.wheels_tires, `wheel-${w}`, 'wheels_tires', 'mat-wheel-alloy', geoms, { category: 'wheel' });
}

// --- spec / libraries / registry ----------------------------------------------------
const spec = {
  schema_version: '1.0.0',
  vehicle: { id: ID, make: 'Test', model: 'Vehicle', year: 2026, trim: 'fixture', body_style: 'pickup', doors: 2, seats: 4, drive: 'AWD', handedness: 'LHD' },
  units: 'mm',
  coordinate_system: 'x_fwd_y_up_z_left_origin_front_axle_ground',
  dimensions: {
    overall_length: { value: 5620, unit: 'mm', provenance: 'estimated', confidence: 0.5 },
    overall_width_excl_mirrors: { value: 1960, unit: 'mm', provenance: 'estimated', confidence: 0.5 },
    overall_height: { value: 1900, unit: 'mm', provenance: 'estimated', confidence: 0.5 },
    wheelbase: { value: 3450, unit: 'mm', provenance: 'public_spec', confidence: 0.9 },
    track_front: { value: 1740, unit: 'mm', provenance: 'estimated', confidence: 0.5 },
    track_rear: { value: 1740, unit: 'mm', provenance: 'estimated', confidence: 0.5 },
    tire_outer_diameter: { value: 892, unit: 'mm', provenance: 'source_file', confidence: 0.7 },
  },
  assumptions: [{ id: 'A1', text: 'Synthetic fixture for viewer tests', reason: 'tests' }],
  assemblies: [
    { id: 'frame', name: 'Frame / chassis' }, { id: 'body_in_white', name: 'Body in white' }, { id: 'interior', name: 'Interior' },
    { id: 'closures', name: 'Closures' }, { id: 'exterior_body', name: 'Exterior body' }, { id: 'exterior_trim', name: 'Exterior trim' },
    { id: 'glass_and_lighting', name: 'Glass & lighting' }, { id: 'wheels_tires', name: 'Wheels & tyres' },
  ],
  parts,
  explode: {
    frame: [0, -700, 0], body_in_white: [0, 0, 0], interior: [0, 500, 0], closures: [0, 1200, 0],
    exterior_body: [0, 1200, 0], exterior_trim: [0, 1200, 0], glass_and_lighting: [0, 1200, 0], wheels_tires: [0, -250, 0],
  },
  // Optional per-function overrides (intensity, color, angle_deg, penumbra, distance_m) for the light sources the viewer
  // derives from the emitter geometry; position_mm / direction are ignored by the viewer.
  lamp_sources: [
    ...[['left', 1], ['right', -1]].flatMap(([side, s]) => [
      { id: `low-beam-${side}`, function: 'low_beam', type: 'spot', position_mm: [1120, 900, s * 660], direction: [1, -0.16, s * 0.04], color: '#fff4e0', intensity: 120, distance_m: 45, angle_deg: 24, penumbra: 0.55, side },
      { id: `fog-${side}`, function: 'fog', type: 'spot', position_mm: [1140, 475, s * 680], direction: [1, -0.14, s * 0.15], color: '#ffffff', intensity: 40, distance_m: 18, angle_deg: 38, penumbra: 0.7, side },
      { id: `reverse-${side}`, function: 'reverse', type: 'spot', position_mm: [-4530, 575, s * 590], direction: [-1, -0.18, 0], color: '#ffffff', intensity: 30, distance_m: 14, angle_deg: 40, penumbra: 0.7, side },
    ]),
    { id: 'brake-glow', function: 'brake', type: 'point', position_mm: [-4600, 1000, 0], color: '#ff2020', intensity: 1.5, distance_m: 3, side: 'center' },
  ],
  materials_ref: 'materials.json',
  paints_ref: 'paints.json',
  defaults: { paint: 'paint-solid-gloss-default' },
  options: {
    // Mirrors spec.options.material_slots in models/<id>/spec.json. cladding is 'exterior', so the interior dash and
    // steering wheel (same default material) are not owned by it.
    material_slots: {
      seats: { label: 'Seat upholstery', group: 'interior', default: 'mat-leather-black', choices: ['mat-leather-black', 'mat-leather-sand', 'mat-fabric-knit', 'mat-leather-ocean'] },
      interior_wood: { label: 'Wood trim', group: 'interior', default: 'mat-wood-open-pore', choices: ['mat-wood-open-pore', 'mat-wood-ash-light'] },
      wheels: { label: 'Wheel finish', group: 'exterior', default: 'mat-wheel-alloy', choices: ['mat-wheel-alloy', 'mat-chrome', 'mat-trim-anodized-dark'] },
      cladding: { label: 'Cladding & arch lips', group: 'exterior', default: 'mat-plastic-textured-black', choices: ['mat-plastic-textured-black', 'mat-plastic-gloss-black', 'PAINT_ACCENT'], exclude_parts: ['tonneau-cover', 'running-board-left', 'running-board-right'] },
    },
    // Mirrors spec.options.part_variants in models/rivian-r1t/spec.json.
    part_variants: {
      side_steps: { label: 'Side steps', group: 'exterior', default: 'none', choices: { none: { label: 'None', parts: [] }, boards: { label: 'Running boards', parts: ['running-board-left', 'running-board-right'] } } },
      front_protection: { label: 'Front protection', group: 'exterior', default: 'standard', choices: { standard: { label: 'Standard skid strip', parts: ['front-skid-plate'] }, offroad: { label: 'Off-road skid guard', parts: ['front-skid-guard-offroad'] } } },
    },
  },
};

// --- assembly sequence + parts catalog (viewer assembly simulation and parts browser) ------------------------------
// Mirrors the model-side contract: spec.assembly_sequence (ordered plant stages), per-part catalog refs, dimensions_mm
// and material_note, plus models/<id>/catalog.json. Parts not in any stage go to the derived "Remaining parts" stage.
spec.assembly_sequence = [
  { id: 'biw', stage: 1, name: 'Body-in-white', description: 'Floor, pillars, roof rails and rockers are joined into the body shell.',
    parts: ['floor-pan', 'rocker-left', 'rocker-right', 'pillar-a-left', 'pillar-a-right', 'pillar-b-left', 'pillar-b-right', 'roof-rail-left', 'roof-rail-right', 'shock-tower-front'],
    from_mm: [0, 1500, 0], per_part_s: 0.35, camera: 'three-quarter' },
  { id: 'marriage', stage: 2, name: 'Chassis marriage', description: 'Frame rails, crossmember and the battery pack are raised into the body.',
    parts: ['frame-rail-left', 'frame-rail-right', 'crossmember-front', 'battery-pack', 'no-such-part'],
    from_mm: [0, -900, 0], per_part_s: 0.5 },
  { id: 'closures', stage: 3, name: 'Closures', description: 'Doors, hood and tailgate are hung on their hinges.',
    parts: ['door-front-left', 'door-front-left-glass', 'door-front-right', 'door-front-right-glass', 'hood', 'tailgate', 'floor-pan'],
    from_mm: [0, 300, 1400], camera: 'side' },
  { id: 'brakes', stage: 4, name: 'Brakes', description: 'Rotors and calipers are bolted to the hubs.',
    parts: ['brake-rotor-front-left', 'caliper-front-left', 'brake-rotor-front-right', 'caliper-front-right', 'brake-rotor-rear-left', 'caliper-rear-left', 'brake-rotor-rear-right', 'caliper-rear-right'],
    from_mm: [0, 0, 1000], per_part_s: 0.3 },
];
const CATALOG_PARTS = {
  'caliper-front-left': { refs: [{ part_number: '190-421-12-00', name: 'Fixed Caliper', category: 'Front Wheel Brake', slug: 'brakes--front-wheel-brake', diagram: 1 }], material_note: 'Cast aluminium, painted' },
  'caliper-front-right': { refs: [{ part_number: '190-421-13-00', name: 'Fixed Caliper', category: 'Front Wheel Brake', slug: 'brakes--front-wheel-brake', diagram: 1 }], material_note: 'Cast aluminium, painted' },
  'brake-rotor-front-left': { refs: [{ part_number: '000-421-56-12', name: 'Brake Disc', category: 'Front Wheel Brake', slug: 'brakes--front-wheel-brake', diagram: 1 }], material_note: 'Grey cast iron, ventilated' },
  'hood': { refs: [{ part_number: '290-880-01-57', name: 'Hood', category: 'Hood', slug: 'body--hood', diagram: 1 }], dimensions_mm: { length: 1670, width: 1900, height: 50 }, material_note: 'Aluminium sheet, painted' },
  'door-front-left': { refs: [{ part_number: '290-720-10-05', name: 'Door Shell', category: 'Front Door', slug: 'body--front-door', diagram: 1 }, { part_number: '290-720-12-00', name: 'Door Seal', category: 'Front Door', slug: 'body--front-door', diagram: 1 }] },
};
for (const p of parts) {
  const c = CATALOG_PARTS[p.id];
  if (!c) continue;
  p.catalog = { refs: c.refs, note: '' };
  if (c.dimensions_mm) p.dimensions_mm = c.dimensions_mm;
  if (c.material_note) p.material_note = c.material_note;
}

/** Small line-art "exploded diagram" PNG (deterministic). */
function diagramPng(w, h, seed) {
  const png = new PNG({ width: w, height: h });
  const set = (x, y, v) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; png.data[i] = png.data[i + 1] = png.data[i + 2] = v; png.data[i + 3] = 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, 250);
  const line = (x0, y0, x1, y1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) set(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 40); };
  const circle = (cx, cy, r) => { for (let a = 0; a < 720; a++) set(Math.round(cx + r * Math.cos((a * Math.PI) / 360)), Math.round(cy + r * Math.sin((a * Math.PI) / 360)), 40); };
  circle(w * 0.35, h * 0.5, h * 0.3); circle(w * 0.35, h * 0.5, h * 0.12);
  for (let i = 0; i < 4 + seed; i++) { const y = h * (0.2 + 0.15 * i); line(w * 0.62, y, w * 0.9, y); circle(w * 0.93, y, 6); }
  line(w * 0.55, h * 0.25, w * 0.7, h * 0.75); line(w * 0.7, h * 0.75, w * 0.8, h * 0.7);
  return PNG.sync.write(png);
}
const catalog = {
  source: 'test fixture (synthetic)',
  categories: [
    { group: 'Brakes', category: 'Front Wheel Brake', slug: 'brakes--front-wheel-brake', url: 'https://example.invalid/brakes/front-wheel-brake',
      diagrams: [{ index: 1, title: 'Front wheel brake', image: 'catalog/diagrams/brakes--front-wheel-brake-1.png', parts: [
        { callout: '1', name: 'Fixed Caliper', part_number: '190-421-12-00', description: 'Left, 6-piston', side: 'left', price_usd: 1420.5 },
        { callout: '1', name: 'Fixed Caliper', part_number: '190-421-13-00', description: 'Right, 6-piston', side: 'right', price_usd: 1420.5 },
        { callout: '2', name: 'Brake Disc', part_number: '000-421-56-12', description: '390 x 36 mm', side: null, price_usd: 389 },
        { callout: '3', name: 'Brake Pad Set', part_number: '000-420-71-04', description: '', side: null, price_usd: 212.75 },
      ] }] },
    { group: 'Body', category: 'Hood', slug: 'body--hood', url: 'https://example.invalid/body/hood',
      diagrams: [{ index: 1, title: 'Hood and hinges', image: 'catalog/diagrams/body--hood-1.png', parts: [
        { callout: '1', name: 'Hood', part_number: '290-880-01-57', description: 'Aluminium', side: null, price_usd: 2210 },
        { callout: '4', name: 'Hood Hinge', part_number: '290-880-02-00', description: '', side: 'left', price_usd: 96.4 },
      ] }] },
    { group: 'Body', category: 'Front Door', slug: 'body--front-door', url: 'https://example.invalid/body/front-door',
      diagrams: [{ index: 1, title: 'Front door shell', image: 'catalog/diagrams/body--front-door-1.png', parts: [
        { callout: '1', name: 'Door Shell', part_number: '290-720-10-05', description: '', side: 'left', price_usd: 1830 },
        { callout: '7', name: 'Door Seal', part_number: '290-720-12-00', description: '', side: 'left', price_usd: 74.1 },
      ] }, { index: 2, title: 'Door handle (no image)', image: null, parts: [
        { callout: '3', name: 'Door Handle', part_number: '290-760-01-00', description: 'Flush, electric', side: 'left', price_usd: 310 },
      ] }] },
  ],
};

const registry = {
  models: [{
    id: ID, name: 'Test Vehicle (fixture)', status: 'complete',
    spec: `${ID}/spec.json`, glb: `${ID}/build/${ID}.glb`, thumbnail: `${ID}/reports/screenshots/front-3q.png`,
    gates: { 0: true, 1: true, A: true }, tri_count: 0, updated: '2026-01-01T00:00:00.000Z', spec_hash: 'fixture',
  }],
};

// --- paints.json ------------------------------------------------------------------------
// Finishes and zones come from the source library. Its single presets are kept but made universal (any `models` filter
// is dropped, two-tone combinations are dropped) so the generic tests do not depend on which model the library came
// from; the presets the tests rely on are guaranteed. Then fixture presets exercise the model filter and two-tone.
const PRESET_FALLBACK = [
  ['paint-solid-gloss-default', 'Forest Green', '#2f5d4e', 'gloss'], ['paint-glacier-white', 'Glacier White', '#eef0ef', 'gloss'],
  ['paint-midnight-black', 'Midnight Black', '#0c0d0f', 'gloss'], ['paint-storm-grey-matte', 'Storm Grey Matte', '#5a5f63', 'matte'],
  ['paint-desert-satin', 'Desert Sand Satin', '#b9a27f', 'satin'], ['paint-ocean-blue-metallic', 'Ocean Blue Metallic', '#1d4f7a', 'metallic'],
  ['paint-silver-metallic', 'Silver Metallic', '#a8adb2', 'metallic'], ['paint-pearl-white', 'Pearl White', '#f2efe8', 'pearlescent'],
  ['paint-pearl-jade', 'Jade Pearl', '#3d7a68', 'pearlescent'], ['paint-candy-red', 'Candy Red', '#9b0a14', 'candy'],
  ['paint-candy-cobalt', 'Candy Cobalt', '#122f8c', 'candy'], ['paint-iridescent-violet', 'Chroma Violet', '#5b3a8c', 'iridescent'],
  ['paint-iridescent-teal', 'Chroma Teal', '#1f7f86', 'iridescent'], ['paint-rally-red', 'Rally Red', '#b3261e', 'gloss'],
].map(([id, name, color, finish]) => ({ id, name, color, finish }));
export const PLAIN_ID = `${ID}-plain`;
const FIXTURE_PRESETS = [
  // offered only on the fixture vehicle / only on the plain variant (model filter)
  { id: 'paint-fixture-blue-ridge', name: 'Blue Ridge Metallic', oem_code: 'C1X', years: '2026-', verified: true, color: '#2b4c7e', finish: 'metallic', models: [ID] },
  { id: 'paint-plain-only-green', name: 'Plain Green', oem_code: 'P01', verified: false, color: '#2e6b3a', finish: 'gloss', models: [PLAIN_ID] },
  // per-preset finish tuning (matte-clear metallic like BMW Individual Frozen paints); 'bogus' and the out-of-range
  // clearcoat must be ignored by the viewer
  { id: 'paint-fixture-frozen-tuned', name: 'Frozen Tuned Grey', color: '#3a3b3f', finish: 'satin', models: [ID],
    params: { metalness: 0.45, roughness: 0.52, flakeStrength: 0.07, clearcoat: 3, bogus: 1 } },
  // two-tone combinations of single presets (upper over lower)
  { id: 'two-tone-midnight-black-over-candy-red', kind: 'two_tone', name: 'Midnight Black over Candy Red', upper: 'paint-midnight-black', lower: 'paint-candy-red', models: [ID] },
  { id: 'two-tone-white-over-blue-ridge', kind: 'two_tone', name: 'Glacier White over Blue Ridge', upper: 'paint-glacier-white', lower: 'paint-fixture-blue-ridge', models: [ID, PLAIN_ID] },
  { id: 'two-tone-other-model', kind: 'two_tone', name: 'Other model only', upper: 'paint-glacier-white', lower: 'paint-midnight-black', models: ['some-other-model'] },
];
{
  const singles = (paintsLib.presets || []).filter((p) => (p.kind ?? 'single') === 'single').map(({ models: _m, ...p }) => p);
  for (const f of PRESET_FALLBACK) { const i = singles.findIndex((p) => p.id === f.id); if (i < 0) singles.push(f); else singles[i] = { ...singles[i], ...f }; }
  paintsLib.presets = [...singles, ...FIXTURE_PRESETS];
  paintsLib.zones = { ...(paintsLib.zones || {}) };
  paintsLib.zones.body = { ...(paintsLib.zones.body || { material: 'PAINT_BODY' }), default: 'paint-solid-gloss-default' };
  paintsLib.zones.accent ??= { material: 'PAINT_ACCENT', default: { color: '#1b1c1e', finish: 'satin' } };
  paintsLib.zones.caliper ??= { material: 'PAINT_CALIPER', default: { color: '#e6b422', finish: 'gloss' } };
  paintsLib.zones.lower = { material: 'PAINT_LOWER', label: 'Lower body (two-tone)', default: null, split: 'lower' };
}

const scene = new THREE.Scene();
scene.add(root);
root.updateMatrixWorld(true);
let tris = 0;
root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
registry.models[0].tri_count = Math.round(tris);

const glb = await new Promise((resolve, reject) => {
  new GLTFExporter().parse(root, resolve, reject, { binary: true, onlyVisible: false });
});

fs.mkdirSync(path.join(OUT, 'build'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'build', `${ID}.glb`), Buffer.from(glb));
fs.writeFileSync(path.join(OUT, 'spec.json'), JSON.stringify(spec, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
fs.mkdirSync(path.join(OUT, 'catalog', 'diagrams'), { recursive: true });
catalog.categories.forEach((c, i) => { for (const d of c.diagrams) if (d.image) fs.writeFileSync(path.join(OUT, d.image), diagramPng(480, 320, i)); });
// Legacy variant without material_slots (tests the seats / interior_trim zones) - same GLB and libraries.
const { options: _slots, ...legacySpec } = spec;
fs.writeFileSync(path.join(OUT, 'spec-noslots.json'), JSON.stringify(legacySpec, null, 2) + '\n');
fs.writeFileSync(path.join(HERE, 'registry-noslots.json'), JSON.stringify({ models: [{ ...registry.models[0], spec: `${ID}/spec-noslots.json` }] }, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, 'materials.json'), JSON.stringify(materialsLib, null, 1) + '\n');
fs.writeFileSync(path.join(OUT, 'paints.json'), JSON.stringify(paintsLib, null, 2) + '\n');
fs.writeFileSync(path.join(HERE, 'registry.json'), JSON.stringify(registry, null, 2) + '\n');

// Plain variant (registry-plain.json, id test-vehicle-plain): same vehicle and libraries without the grille glow and
// without the two-tone split, so the lower zone and two-tone presets must disappear and the preset filter changes.
{
  const drop = ['kidney-glow-left', 'kidney-glow-right'];
  for (const id of drop) root.getObjectByName(id).removeFromParent();
  delete root.getObjectByName('body-lower_lower').userData.paintSplit;
  const plainGlb = await new Promise((resolve, reject) => { new GLTFExporter().parse(root, resolve, reject, { binary: true, onlyVisible: false }); });
  fs.writeFileSync(path.join(OUT, 'build', `${PLAIN_ID}.glb`), Buffer.from(plainGlb));
  const plainSpec = { ...spec, vehicle: { ...spec.vehicle, id: PLAIN_ID }, parts: parts.filter((p) => !drop.includes(p.id)) };
  fs.writeFileSync(path.join(OUT, 'spec-plain.json'), JSON.stringify(plainSpec, null, 2) + '\n');
  fs.writeFileSync(path.join(HERE, 'registry-plain.json'), JSON.stringify({ models: [{ ...registry.models[0], id: PLAIN_ID, name: 'Test Vehicle plain (fixture)', spec: `${ID}/spec-plain.json`, glb: `${ID}/build/${PLAIN_ID}.glb` }] }, null, 2) + '\n');
}
console.log(`fixture: ${parts.length} parts, ${registry.models[0].tri_count} triangles, ${glb.byteLength} bytes -> ${path.relative(ROOT, OUT)} (libraries from ${SOURCE_ID})`);
