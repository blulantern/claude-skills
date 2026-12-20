// Spec -> scene graph -> GLB. Shared by every vehicle; builders come from builders.mjs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { THREE, triangleCount } from './geom.mjs';
import { loadBlueprint } from './blueprint.mjs';
import { buildBodyShell, projectSeams } from './body-shell.mjs';
import { builders } from './builders.mjs';
import { exportGLB } from './export-glb.mjs';
import { MeshBVH } from 'three-mesh-bvh';

export const ASSEMBLY_GROUPS = {
  frame: 'FRAME', body_in_white: 'BODY_IN_WHITE', interior: 'INTERIOR', closures: 'CLOSURES',
  exterior_body: 'EXTERIOR_BODY', exterior_trim: 'EXTERIOR_TRIM', glass_and_lighting: 'GLASS_LIGHTING', wheels_tires: 'WHEELS_TIRES',
};
export const PHASES = {
  frame: ['frame', 'body_in_white'],
  interior: ['interior'],
  exterior: ['closures', 'exterior_body', 'exterior_trim', 'glass_and_lighting', 'wheels_tires'],
};


// Hidden parts (body-in-white, interior, or any part with fit_inside_skin) must stay inside the painted skin
// (default on; spec.body_shell.fit_hidden_parts: false keeps only the per-part fit_inside_skin).
// Each vertex beyond the outer skin (cabin-side zones excluded) is pulled back along the ray from the vehicle
// centre axis (Y = mid-height, Z = 0, same X) to `margin` mm inside it. A safety net: placement errors are
// still reported by tools/inspect/clearance.mjs and fixed in the spec.
const FIT_EXCLUDE = /door-card|cabin-floor|wheel-liner/;
function fitInsideSkin(obj, ctx, margin) {
  if (!ctx.__fitMesh) {
    const pos = [];
    for (const [zone, a] of ctx.shell.zones) if (!FIT_EXCLUDE.test(zone)) for (let i = 0; i < a.length; i++) pos.push(a[i]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.boundsTree = new MeshBVH(g);
    ctx.__fitMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const e = ctx.shellExtent; ctx.__fitAxisY = (e.min.y + e.max.y) / 2;
  }
  const rc = new THREE.Raycaster(); rc.firstHitOnly = true;
  const o = new THREE.Vector3(), d = new THREE.Vector3(), p = new THREE.Vector3();
  let moved = 0;
  obj.updateMatrixWorld(true);
  obj.traverse((m) => {
    if (!m.isMesh) return;
    const M = m.matrixWorld, inv = M.clone().invert(), a = m.geometry.getAttribute('position');
    let touched = false;
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      o.set(p.x, ctx.__fitAxisY, 0); d.set(0, p.y - ctx.__fitAxisY, p.z);
      const dist = d.length(); if (dist < 1) continue; d.divideScalar(dist);
      rc.set(o, d); rc.far = dist + 2000;
      const h = rc.intersectObject(ctx.__fitMesh)[0];
      if (h && dist > h.distance - margin) {
        p.copy(o).addScaledVector(d, Math.max(0, h.distance - margin)).applyMatrix4(inv);
        a.setXYZ(i, p.x, p.y, p.z); touched = true; moved++;
      }
    }
    if (touched) { a.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere(); }
  });
  return moved;
}

export function loadModel(repoRoot, id) {
  const dir = path.join(repoRoot, 'models', id);
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const spec = read('spec.json');
  const materials = read(spec.materials_ref ?? 'materials.json');
  const paints = read(spec.paints_ref ?? 'paints.json');
  const specHash = crypto.createHash('sha1').update(fs.readFileSync(path.join(dir, 'spec.json'))).digest('hex').slice(0, 12);
  return { dir, spec, materials, paints, specHash };
}

function makeMaterial(def) {
  const p = def.pbr;
  const m = new THREE.MeshPhysicalMaterial({
    name: def.id,
    color: new THREE.Color(p.baseColor),
    metalness: p.metalness, roughness: p.roughness,
    clearcoat: p.clearcoat, clearcoatRoughness: p.clearcoatRoughness,
    sheen: p.sheen, sheenColor: new THREE.Color(p.sheenColor ?? '#ffffff'), sheenRoughness: p.sheenRoughness ?? 0.5,
    transmission: p.transmission, ior: p.ior, thickness: p.thickness ?? 0,
    iridescence: p.iridescence ?? 0, iridescenceIOR: p.iridescenceIOR ?? 1.3,
    emissive: new THREE.Color(p.emissive ?? '#000000'), emissiveIntensity: p.emissiveIntensity ?? 0,
    transparent: (p.opacity ?? 1) < 1, opacity: p.opacity ?? 1,
    side: p.side === 'double' ? THREE.DoubleSide : THREE.FrontSide,
  });
  return m;
}

// Mirror an object across Z=0 by baking world-space geometry (keeps glTF free of negative scales).
function mirrorObject(src) {
  src.updateWorldMatrix(true, true);
  const out = new THREE.Group();
  const M = new THREE.Matrix4().makeScale(1, 1, -1);
  src.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld); // parts are built in the absolute spec frame
    g.applyMatrix4(M);
    if (g.index) { const a = g.index.array; for (let t = 0; t < a.length; t += 3) { const s = a[t + 1]; a[t + 1] = a[t + 2]; a[t + 2] = s; } }
    else { const p = g.getAttribute('position'); for (let t = 0; t < p.count; t += 3) for (let k = 0; k < 3; k++) { const s = p.array[(t + 1) * 3 + k]; p.array[(t + 1) * 3 + k] = p.array[(t + 2) * 3 + k]; p.array[(t + 2) * 3 + k] = s; } }
    const m = new THREE.Mesh(g, o.material);
    m.userData = { ...o.userData };
    m.name = o.name.replace(/left/g, 'LEFT~').replace(/right/g, 'left').replace(/LEFT~/g, 'right');
    out.add(m);
  });
  return out;
}

const mirrorAxis = ([x, y, z]) => [-x, -y, z]; // rotation axes are pseudo-vectors

// Two-tone paint: split PAINT_BODY meshes along a side-view coachline (spec.body_shell.paint_split).
// The lower piece keeps PAINT_BODY in the GLB and is tagged userData.paintSplit = 'lower' (the viewer swaps it
// to PAINT_LOWER when a two-tone paint is active); the upper piece is tagged 'upper'. Triangles crossing the
// line are cut exactly (positions, normals and uvs interpolated), so shading is unchanged.
function splitPaint(obj, split, bpx, part) {
  if (!split || part.paint_zone !== 'body' || (split.exclude_parts ?? []).includes(part.id)) return;
  const line = split.coachline_uv.map(([u, v]) => [bpx.mapU(u), v]).sort((a, b) => a[0] - b[0]);
  const f = (x) => interpTable(line, x);
  obj.updateMatrixWorld(true);
  const targets = [];
  obj.traverse((o) => { if (o.isMesh && o.userData.materialId === 'PAINT_BODY' && !/__seams$/.test(o.name)) targets.push(o); });
  for (const o of targets) {
    const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const P = g0.getAttribute('position'), N = g0.getAttribute('normal'), UV = g0.getAttribute('uv');
    const M = o.matrixWorld, inv = M.clone().invert(), v3 = new THREE.Vector3();
    const out = { upper: { p: [], n: [], uv: [] }, lower: { p: [], n: [], uv: [] } };
    const vert = (i) => { v3.fromBufferAttribute(P, i).applyMatrix4(M); return { w: v3.clone(), p: [P.getX(i), P.getY(i), P.getZ(i)], n: N ? [N.getX(i), N.getY(i), N.getZ(i)] : null, uv: UV ? [UV.getX(i), UV.getY(i)] : null }; };
    const lerp = (a, b, t) => ({ p: a.p.map((x, k) => x + (b.p[k] - x) * t), n: a.n ? a.n.map((x, k) => x + (b.n[k] - x) * t) : null, uv: a.uv ? a.uv.map((x, k) => x + (b.uv[k] - x) * t) : null });
    const emit = (side, tri) => { const t = out[side]; for (const q of tri) { t.p.push(...q.p); if (q.n) { const l = Math.hypot(...q.n) || 1; t.n.push(q.n[0] / l, q.n[1] / l, q.n[2] / l); } if (q.uv) t.uv.push(...q.uv); } };
    for (let i = 0; i < P.count; i += 3) {
      const V3 = [vert(i), vert(i + 1), vert(i + 2)];
      const d = V3.map((q) => q.w.y - f(q.w.x));
      if (d.every((x) => x >= 0)) { emit('upper', V3); continue; }
      if (d.every((x) => x < 0)) { emit('lower', V3); continue; }
      // one vertex alone on one side: cut the two edges touching it
      const lone = d.findIndex((x, k) => (x >= 0) !== (d[(k + 1) % 3] >= 0) && (x >= 0) !== (d[(k + 2) % 3] >= 0));
      const a = V3[lone], b = V3[(lone + 1) % 3], c = V3[(lone + 2) % 3];
      const da = d[lone], db = d[(lone + 1) % 3], dc = d[(lone + 2) % 3];
      const ab = lerp(a, b, da / (da - db)), ac = lerp(a, c, da / (da - dc));
      const aSide = da >= 0 ? 'upper' : 'lower', other = da >= 0 ? 'lower' : 'upper';
      emit(aSide, [a, ab, ac]); emit(other, [ab, b, c]); emit(other, [ab, c, ac]);
    }
    const parent = o.parent;
    for (const side of ['upper', 'lower']) {
      const t = out[side];
      if (!t.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3));
      if (t.n.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(t.n, 3)); else g.computeVertexNormals();
      if (t.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
      const m = new THREE.Mesh(g, o.material);
      m.name = `${o.name}${side === 'lower' ? '__lower' : ''}`;
      m.userData = { ...o.userData, paintSplit: side };
      m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      parent.add(m);
    }
    parent.remove(o);
  }
}
function interpTable(t, x) { if (x <= t[0][0]) return t[0][1]; if (x >= t.at(-1)[0]) return t.at(-1)[1]; let i = 1; while (t[i][0] < x) i++; const [x0, y0] = t[i - 1], [x1, y1] = t[i]; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }


export async function buildModel(repoRoot, id, { phases = null, log = console.log } = {}) {
  const t0 = Date.now();
  const model = loadModel(repoRoot, id);
  const { spec, dir } = model;
  const bpx = loadBlueprint(dir, spec.blueprint);
  log(`[${id}] body shell...`);
  const shell = buildBodyShell(spec.body_shell, bpx, spec.dimensions);
  const { seams, raycastMesh, raycaster } = projectSeams(shell.zones, bpx, spec.body_shell.seams, spec.body_shell.sculpt);
  raycastMesh.geometry.computeBoundingBox();
  const shellExtent = raycastMesh.geometry.boundingBox;
  const ctx = { repoRoot, modelDir: dir, cacheDir: path.join(dir, 'cache'), spec, bpx, shell, seams, raycastMesh, raycaster, shellExtent, log };

  // materials
  const matDefs = new Map(model.materials.materials.map((m) => [m.id, m]));
  const matCache = new Map();
  const material = (mid) => {
    if (!matCache.has(mid)) {
      const def = matDefs.get(mid);
      if (!def) throw new Error(`unknown material '${mid}'`);
      matCache.set(mid, makeMaterial(def));
    }
    return matCache.get(mid);
  };

  // build every part
  const partById = new Map(spec.parts.map((p) => [p.id, p]));
  const objects = new Map();
  ctx.objects = objects; // built parts so far (badges snap onto trim parts such as grilles, strips and glass)
  const report = [];
  const wanted = phases ? new Set(phases.flatMap((ph) => PHASES[ph])) : null;
  const include = (p) => !wanted || wanted.has(p.assembly);

  for (const part of spec.parts) {
    // never build placeholder geometry: template parts came from earlier vehicles (R1T / BMW / EV skateboard) and showed
    // through the DB12 Volante's skin as an SUV frame, pillars, roof rails and the wrong tyres (2026-11-03)
    if (part.template_placeholder) { report.push({ id: part.id, skipped: 'template_placeholder' }); continue; }
    if (!include(part) && !spec.parts.some((c) => c.parent === part.id && include(c))) continue;
    const t = Date.now();
    let obj;
    if (part.mirror_of) {
      const srcObj = objects.get(part.mirror_of);
      if (!srcObj) throw new Error(`${part.id}: mirror source ${part.mirror_of} must be built first`);
      obj = mirrorObject(srcObj.userData.__content ?? srcObj);
    } else {
      const method = part.construction?.method ?? 'group';
      const fn = builders[method];
      if (!fn) throw new Error(`${part.id}: no builder for method '${method}'`);
      obj = await fn(part, ctx);
      splitPaint(obj, spec.body_shell.paint_split, bpx, part);
    }
    const tr = part.transform;
    if (tr?.snap && !part.mirror_of) { // place on the built skin: ray from outside along the view axis, offset_mm proud of the hit
      const sn = tr.snap, [a, b] = sn.at, far = 9000;
      const rays = { rear: [[-far, b, a], [1, 0, 0]], front: [[far, b, a], [-1, 0, 0]], left: [[a, b, far], [0, 0, -1]], right: [[a, b, -far], [0, 0, 1]], top: [[a, far, b], [0, -1, 0]] };
      const [o, d] = rays[sn.view] ?? (() => { throw new Error(`${part.id}: transform.snap.view must be rear|front|left|right|top`); })();
      ctx.raycaster.set(new THREE.Vector3(...o), new THREE.Vector3(...d)); ctx.raycaster.far = 2 * far;
      const hit = ctx.raycaster.intersectObject(ctx.raycastMesh)[0];
      if (!hit) throw new Error(`${part.id}: transform.snap found no skin along ${sn.view} at ${sn.at}`);
      const p0 = hit.point.clone().addScaledVector(new THREE.Vector3(...d), -(sn.offset_mm ?? 2));
      tr.position_mm = p0.toArray().map((v) => Math.round(v * 10) / 10);
      if (sn.align_axis) { // turn the part's local face axis (after rotation_deg) onto the outward skin normal at the hit
        const n = hit.face.normal.clone().transformDirection(ctx.raycastMesh.matrixWorld);
        if (n.dot(new THREE.Vector3(...d)) > 0) n.negate();
        sn.__normal = n;
      }
      log(`  snap ${part.id}: ${sn.view} ${sn.at} -> [${tr.position_mm}]`);
    }
    if (tr && !part.mirror_of) {
      if (tr.position_mm) obj.position.add(new THREE.Vector3(...tr.position_mm));
      if (tr.rotation_deg) obj.rotation.set(...tr.rotation_deg.map((d) => (d * Math.PI) / 180));
      if (tr.scale) obj.scale.set(...tr.scale);
      const n = tr.snap?.__normal;
      if (n) {
        const axis = new THREE.Vector3(...tr.snap.align_axis).normalize().applyQuaternion(obj.quaternion);
        obj.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis, n));
        delete tr.snap.__normal;
      }
    }
    // spec.body_shell.fit_hidden_parts: false turns the default pass off (models authored before it existed - an open
    // pickup bed pulls the cab's rear structure into the bed cavity); a part's own fit_inside_skin still applies
    const fitDefault = ctx.spec.body_shell?.fit_hidden_parts !== false;
    const fit = part.fit_inside_skin ?? (fitDefault && ['body_in_white', 'interior'].includes(part.assembly) && part.construction?.method !== 'shell_zone' ? { margin_mm: 6 } : null);
    if (fit && !part.mirror_of) {
      const n = fitInsideSkin(obj, ctx, fit.margin_mm ?? 6);
      if (n) log(`  fit-inside-skin ${part.id}: ${n} vertices pulled inside`);
    }
    obj.name = part.id;
    const ud = {
      partId: part.id, assembly: part.assembly, category: part.category ?? null, materialClass: part.material_class ?? null,
      paintable: !!part.paintable, paintZone: part.paint_zone ?? null,
      provenance: part.provenance?.geometry ?? null, confidence: part.provenance?.confidence ?? null,
    };
    obj.traverse((o) => {
      if (o.isMesh) {
        const mid = o.userData.materialId ?? part.material;
        o.material = material(mid);
        o.userData = { ...ud, materialId: mid, paintable: mid.startsWith('PAINT_'), ...(o.userData.paintSplit ? { paintSplit: o.userData.paintSplit } : {}) };
        const lampDef = matDefs.get(mid)?.lamp;
        if (lampDef) { // working-light emitter: the viewer toggles these by function and side
          o.userData.lampFunction = lampDef.function;
          o.userData.lampSide = /-left/.test(part.id) ? 'left' : /-right/.test(part.id) ? 'right' : 'center';
        }
        o.castShadow = true; o.receiveShadow = true;
        if (!o.name) o.name = part.id;
      }
    });
    obj.userData = { ...ud, materialId: part.material };

    // closure pivot
    let node = obj;
    const art = part.articulation ?? (part.mirror_of && partById.get(part.mirror_of)?.articulation
      ? (() => { const a = partById.get(part.mirror_of).articulation; return { ...a, axis: mirrorAxis(a.axis), pivot_mm: [a.pivot_mm[0], a.pivot_mm[1], -a.pivot_mm[2]] }; })()
      : null);
    if (art && art.type !== 'none') {
      const pivot = new THREE.Group();
      pivot.name = `${part.id}__pivot`;
      pivot.position.set(...art.pivot_mm);
      obj.position.sub(new THREE.Vector3(...art.pivot_mm));
      pivot.add(obj);
      pivot.userData = { partId: part.id, assembly: part.assembly, articulation: { type: art.type, axis: art.axis, limits_deg: art.limits_deg, limits_mm: art.limits_mm, ...(art.drive ? { drive: art.drive } : {}) } };
      node = pivot;
      obj.userData.__content = undefined;
    }
    node.userData.__content = obj;
    objects.set(part.id, node);

    const box = new THREE.Box3().setFromObject(obj);
    report.push({ id: part.id, assembly: part.assembly, method: part.mirror_of ? `mirror:${part.mirror_of}` : part.construction?.method, tris: triangleCount(obj), ms: Date.now() - t,
      bbox_mm: box.isEmpty() ? null : { min: box.min.toArray().map(Math.round), max: box.max.toArray().map(Math.round) }, budget: part.tri_budget ?? null });
  }

  // hierarchy
  const root = new THREE.Group(); root.name = 'VEHICLE_ROOT';
  const groups = {};
  for (const [aid, gname] of Object.entries(ASSEMBLY_GROUPS)) { const g = new THREE.Group(); g.name = gname; g.userData = { assembly: aid }; groups[aid] = g; root.add(g); }
  for (const part of spec.parts) {
    const node = objects.get(part.id);
    if (!node) continue;
    const parentNode = part.parent ? objects.get(part.parent) : null;
    if (parentNode) (parentNode.userData.__content ?? parentNode).add(node);
    else groups[part.assembly].add(node);
  }
  for (const g of Object.values(groups)) if (!g.children.length) root.remove(g);
  root.traverse((o) => { delete o.userData.__content; });

  // NaN check
  let nan = 0;
  root.traverse((o) => { if (o.isMesh) { const a = o.geometry.getAttribute("position").array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) { nan++; if (process.env.NAN_DEBUG) console.log(`  NaN mesh: ${o.name}`); break; } } });

  // mm -> m, then face glTF +Z
  root.traverse((o) => {
    if (o.isMesh) { o.geometry = o.geometry.clone(); o.geometry.scale(0.001, 0.001, 0.001); o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }
    if (o !== root) o.position.multiplyScalar(0.001);
  });
  // The spec frame (+X fwd, +Y up, +Z left) is left-handed. One deliberate reflection on the root
  // (scale z = -1) followed by -90deg about Y gives glTF (x, y, z) = spec (Z, Y, X) / 1000: the
  // vehicle faces glTF +Z with its left side on glTF +X, and spec-frame points/axes stay valid
  // inside VEHICLE_ROOT (viewer: root.localToWorld(specPoint_m)).
  root.scale.set(1, 1, -1);
  root.rotation.y = -Math.PI / 2;
  root.userData = { vehicleId: id, specHash: model.specHash, units: 'm', specFrame: 'x_fwd_y_up_z_left (left-handed); VEHICLE_ROOT = rotY(-90deg) * scale(1,1,-1) so glTF = (Z, Y, X)/1000, vehicle faces +Z, vehicle-left on +X' };

  return { root, report, nan, model, ms: Date.now() - t0 };
}

export async function exportPhases(repoRoot, id, built, { log = console.log } = {}) {
  const { root, model } = built;
  const out = path.join(model.dir, 'build');
  fs.mkdirSync(out, { recursive: true });
  const sizes = {};
  sizes[`${id}.glb`] = await exportGLB(root, path.join(out, `${id}.glb`));
  // bake procedural PBR textures (wood, leather, knit, metal...) and box-projected UVs into the GLB
  const { applyTextures } = await import('./postprocess.mjs');
  const matPath = path.join(model.dir, model.spec.materials_ref ?? 'materials.json');
  const texOut = async (f) => { const r = await applyTextures(f, matPath, { outPath: f, writeFiles: f.endsWith(`${id}.glb`) }); return r.bytesOut; };
  sizes[`${id}.glb`] = await texOut(path.join(out, `${id}.glb`));
  for (const [phase, asms] of Object.entries(PHASES)) {
    const clone = root.clone(false);
    clone.userData = { ...root.userData, phase };
    for (const child of root.children) if (asms.includes(child.userData.assembly)) clone.add(child.clone(true));
    // keep children of other assemblies that are parented into these (e.g. interior door cards) as-is
    await exportGLB(clone, path.join(out, `${phase}.glb`));
    sizes[`${phase}.glb`] = await texOut(path.join(out, `${phase}.glb`));
  }
  for (const [f, s] of Object.entries(sizes)) log(`  ${f}: ${(s / 1e6).toFixed(2)} MB`);
  return sizes;
}
