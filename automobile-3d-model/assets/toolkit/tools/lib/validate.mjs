// Validation: spec schema + integrity, then checks against the built GLB artifact.
import fs from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { THREE } from './geom.mjs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel } from './assemble.mjs';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const toSpec = (v) => [v.z * 1000, v.y * 1000, v.x * 1000]; // glTF (Z,Y,X)/1000 -> spec mm

export function loadGLB(file) {
  const buf = fs.readFileSync(file);
  // geometry checks don't need images, and Node has no image decoder: drop textures from the JSON chunk
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  if (json.textures?.length) {
    for (const m of json.materials ?? []) { const pb = m.pbrMetallicRoughness ?? {}; delete pb.baseColorTexture; delete pb.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; for (const e of Object.values(m.extensions ?? {})) for (const k of Object.keys(e)) if (/Texture$/.test(k)) delete e[k]; }
    delete json.textures; delete json.images; delete json.samplers;
    let js = Buffer.from(JSON.stringify(json), 'utf8');
    const pad = (4 - (js.length % 4)) % 4; js = Buffer.concat([js, Buffer.alloc(pad, 0x20)]);
    const rest = buf.subarray(20 + jsonLen);
    const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + rest.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
    const nb = Buffer.concat([head, js, rest]);
    return new Promise((res, rej) => new GLTFLoader().parse(nb.buffer.slice(nb.byteOffset, nb.byteOffset + nb.byteLength), '', res, rej));
  }
  return new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
}

function specBox(objOrBox) {
  const b = objOrBox.isBox3 ? objOrBox : new THREE.Box3().setFromObject(objOrBox, true);
  if (b.isEmpty()) return null;
  const a = toSpec(b.min), c = toSpec(b.max);
  return { min: a.map((v, i) => Math.min(v, c[i])), max: a.map((v, i) => Math.max(v, c[i])) };
}

export async function validateModel(repoRoot, id) {
  const { dir, spec, materials, specHash } = loadModel(repoRoot, id);
  const checks = [];
  const add = (gate, name, pass, detail = '') => checks.push({ gate, name, pass: !!pass, detail });

  // ---- Gate 0/1: intake + ingest artifacts
  const ing = (f) => fs.existsSync(path.join(dir, 'ingest', f));
  add('0', 'sources present', fs.readdirSync(path.join(dir, 'sources')).length > 0);
  add('1', 'blueprint extracted', ing('blueprint.json'));
  add('1', 'ingest report + gaps written', ing('ingest-report.md') && ing('gaps.md'));

  // ---- Gate 2: spec
  const schema = JSON.parse(fs.readFileSync(path.join(repoRoot, 'tools/schema/vehicle-spec.schema.json'), 'utf8'));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const ok = ajv.validate(schema, spec);
  add('2', 'schema valid', ok, ok ? '' : ajv.errors.slice(0, 5).map((e) => `${e.instancePath} ${e.message}`).join('; '));
  const ids = spec.parts.map((p) => p.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  add('2', 'unique part ids', !dup.length, dup.join(', '));
  const idset = new Set(ids);
  const matIds = new Set(materials.materials.map((m) => m.id));
  const badRef = spec.parts.flatMap((p) => [
    p.parent && !idset.has(p.parent) ? `${p.id}.parent=${p.parent}` : null,
    p.mirror_of && !idset.has(p.mirror_of) ? `${p.id}.mirror_of=${p.mirror_of}` : null,
    p.material && !matIds.has(p.material) ? `${p.id}.material=${p.material}` : null,
  ]).filter(Boolean);
  add('2', 'references resolve', !badRef.length, badRef.join(', '));
  const byId = new Map(spec.parts.map((p) => [p.id, p]));
  const cyc = spec.parts.filter((p) => { let q = p, n = 0; while (q?.parent && n < 50) { q = byId.get(q.parent); n++; } return n >= 50; });
  add('2', 'hierarchy acyclic', !cyc.length, cyc.map((p) => p.id).join(', '));
  const empty = spec.assemblies.filter((a) => !spec.parts.some((p) => p.assembly === a.id)).map((a) => a.id);
  add('2', 'every assembly non-empty', !empty.length, empty.join(', '));
  // zone / relief polygons must be simple: a self-intersecting polygon silently drops the area between its crossings
  // (AMG GT 43: the hood's poly_front crossed itself, so only two side strips of the hood were the hood part)
  const segX = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  const selfX = (poly) => { const n = poly.length; for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (segX(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return true; } return false; };
  const badPolys = [];
  for (const z of spec.body_shell?.zones ?? []) for (const k of ['poly', 'poly_top', 'poly_front', 'poly_rear']) if (Array.isArray(z[k]) && z[k].length > 3 && selfX(z[k])) badPolys.push(`${z.id}.${k}`);
  for (const r of spec.body_shell?.relief_regions ?? []) if (Array.isArray(r.poly) && selfX(r.poly)) badPolys.push(`relief ${r.id}`);
  add('2', 'zone and relief polygons are simple (no self-intersection)', !badPolys.length, badPolys.join(', '));
  const tplLeft = spec.parts.filter((p) => p.template_placeholder).map((p) => p.id);
  add('2', 'no unreplaced template placeholder parts', !tplLeft.length, `${tplLeft.length}: ${tplLeft.slice(0, 8).join(', ')}`);
  // required_parts (cli new checklist): each needs a part authored for this vehicle, or a coverage_omitted entry
  if (spec.required_parts) {
    const have = new Set(spec.parts.filter((p) => !p.template_placeholder).map((p) => p.id));
    const omitted = new Set((spec.coverage_omitted ?? []).map((o) => (typeof o === 'string' ? o : o.id)));
    const todo = spec.required_parts.filter((r) => !have.has(r.id) && !omitted.has(r.id) && !(r.covered_by && r.covered_by.every((c) => have.has(c)))).map((r) => r.id);
    add('2', 'required parts authored for this vehicle', !todo.length, `${todo.length} to build: ${todo.slice(0, 10).join(', ')}`);
  }
  const seats = spec.parts.filter((p) => p.category === 'seat').length;
  add('B', 'seat count == vehicle.seats', seats === spec.vehicle.seats, `${seats} vs ${spec.vehicle.seats}`);

  fs.mkdirSync(path.join(dir, 'reports'), { recursive: true });
  // ---- built artifact
  const glbPath = path.join(dir, 'build', `${id}.glb`);
  const dims = {};
  if (!fs.existsSync(glbPath)) { add('D', 'GLB exists', false, glbPath); }
  else {
    const gltf = await loadGLB(glbPath);
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const root = scene.getObjectByName('VEHICLE_ROOT');
    add('D', 'VEHICLE_ROOT present', !!root);
    add('D', 'spec hash matches build', root?.userData?.specHash === specHash, `${root?.userData?.specHash} vs ${specHash} (rebuild if different)`);
    const nodeNames = new Set(); scene.traverse((o) => nodeNames.add(o.name));
    const missing = ids.filter((i) => !nodeNames.has(i));
    add('D', 'every part is a node', !missing.length, missing.slice(0, 10).join(', '));
    // every non-group part carries geometry (a projected feature that misses the surface silently builds nothing)
    const meshCount = new Map(); scene.traverse((o) => { if (o.isMesh && o.userData.partId) meshCount.set(o.userData.partId, (meshCount.get(o.userData.partId) ?? 0) + 1); });
    const emptyParts = spec.parts.filter((p) => !p.mirror_of && (p.construction?.method ?? 'group') !== 'group' && !meshCount.get(p.id) && !p.construction?.params?.optional).map((p) => p.id);
    add('D', 'every part has geometry', !emptyParts.length, emptyParts.slice(0, 10).join(', '));

    // geometry hygiene + paint usage + triangle count
    let tris = 0, nan = 0, noNormals = 0; const paintWrong = [];
    const triBy = {};
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.getAttribute('position');
      const t = (o.geometry.index ? o.geometry.index.count : pos.count) / 3;
      tris += t; triBy[o.userData.assembly] = (triBy[o.userData.assembly] ?? 0) + t;
      for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) { nan++; break; }
      if (!o.geometry.getAttribute('normal')) noNormals++;
      const isPaint = /^PAINT_/.test(o.material.name);
      if (isPaint !== !!o.userData.paintable) paintWrong.push(o.name);
    });
    add('D', 'no NaN positions', nan === 0, `${nan} meshes`);
    add('D', 'normals present', noNormals === 0, `${noNormals} meshes without normals`);
    add('D', 'paint material only on paintable meshes', !paintWrong.length, paintWrong.slice(0, 8).join(', '));
    const glass = []; scene.traverse((o) => { if (o.isMesh && /glass/.test(o.material.name) && /^PAINT_/.test(o.material.name)) glass.push(o.name); });
    const budget = spec.triangle_budget ?? {};
    add('D', 'total triangles within budget', !budget.total || tris <= budget.total, `${Math.round(tris)} / ${budget.total}`);
    const phaseTris = { frame: (triBy.frame ?? 0) + (triBy.body_in_white ?? 0), interior: triBy.interior ?? 0, exterior: tris - (triBy.frame ?? 0) - (triBy.body_in_white ?? 0) - (triBy.interior ?? 0) };
    for (const [k, v] of Object.entries(phaseTris)) if (budget[k]) add(k === 'frame' ? 'A' : k === 'interior' ? 'B' : 'C', `${k} triangles within budget`, v <= budget[k], `${Math.round(v)} / ${budget[k]}`);

    // dimensions measured from the artifact
    const node = (n) => scene.getObjectByName(n);
    const boxOf = (names) => { const b = new THREE.Box3(); for (const n of names) { const o = node(n); if (o) b.union(new THREE.Box3().setFromObject(o, true)); } return b; };
    // stock dimensions: bolt-on accessories (part variants) may extend past the body
    const allParts = ids.filter((i) => !byId.get(i).parent && byId.get(i).category !== 'accessory');
    const noMirror = allParts.filter((i) => !/mirror-(housing|arm|glass|lower|band)/.test(i));
    const full = specBox(boxOf(allParts));
    // body width excludes mirrors wherever they sit in the hierarchy (e.g. parented to a door pivot)
    const isMirror = (o) => { for (let q = o; q; q = q.parent) if (/mirror-(housing|arm|glass|lower|band)/.test(q.name)) return true; return false; };
    const bodyBox = new THREE.Box3();
    for (const n of noMirror) node(n)?.traverse((o) => { if (o.isMesh && !isMirror(o)) bodyBox.union(new THREE.Box3().setFromObject(o, true)); });
    const body = specBox(bodyBox);
    const centre = (n) => { const o = node(n); if (!o) return null; const b = new THREE.Box3().setFromObject(o); return toSpec(b.getCenter(new THREE.Vector3())); };
    const wfl = centre('tire-front-left'), wfr = centre('tire-front-right'), wrl = centre('tire-rear-left'), wrr = centre('tire-rear-right');
    const tireBox = specBox(boxOf(['tire-front-left']));
    // dimensions.ground_clearance.measure_parts (opt-in): the parts the clearance is measured on (default the underbody
    // panel; a car whose lowest point is an aero part, such as a splitter plate, lists it)
    const under = specBox(boxOf(spec.dimensions?.ground_clearance?.measure_parts ?? ['underbody-panel']));
    dims.overall_length = body.max[0] - body.min[0];
    dims.overall_width_excl_mirrors = body.max[2] - body.min[2];
    dims.overall_width_incl_mirrors = full.max[2] - full.min[2];
    dims.overall_height = full.max[1] - full.min[1];
    if (wfl && wrl) dims.wheelbase = wfl[0] - wrl[0];
    if (wfl && wfr) dims.track_front = wfl[2] - wfr[2];
    if (wrl && wrr) dims.track_rear = wrl[2] - wrr[2];
    dims.front_overhang = body.max[0] - (wfl?.[0] ?? 0);
    dims.rear_overhang = (wrl?.[0] ?? 0) - body.min[0];
    if (under) dims.ground_clearance = under.min[1];
    if (tireBox) dims.tire_outer_diameter = tireBox.max[1] - tireBox.min[1];
    const rows = [];
    for (const [k, actual] of Object.entries(dims)) {
      const d = spec.dimensions[k];
      if (!d || typeof d.value !== 'number') continue;
      const tol = d.tolerance_mm ?? Math.max(5, d.value * 0.005);
      const delta = actual - d.value;
      rows.push({ key: k, expected: d.value, actual: Math.round(actual * 10) / 10, delta: Math.round(delta * 10) / 10, pct: Math.round((delta / d.value) * 1000) / 10, tol, pass: Math.abs(delta) <= tol, provenance: d.provenance });
      const gate = ['wheelbase', 'track_front', 'track_rear', 'tire_outer_diameter', 'ground_clearance'].includes(k) ? 'A' : 'C';
      add(gate, `dimension ${k}`, Math.abs(delta) <= tol, `expected ${d.value}, built ${Math.round(actual)}, delta ${Math.round(delta)} (tol ${tol})`);
    }
    if (wfl) add('A', 'front wheel centre at X=0, Y=tyre radius (or loaded wheel_center_height)', Math.abs(wfl[0]) < 1 && Math.abs(wfl[1] - (spec.dimensions.wheel_center_height?.value ?? spec.dimensions.tire_outer_diameter.value / 2)) < 2, `centre ${wfl.map(Math.round)}`);
    dims.__rows = rows;

    // symmetry of mirrored pairs
    const asym = [];
    for (const p of spec.parts.filter((q) => q.mirror_of)) {
      // geometry only: projected seam ribbons can differ by a few mm at zone borders
      const geoBox = (n) => { const b = new THREE.Box3(); node(n)?.traverse((o) => { if (o.isMesh && !/__seams/.test(o.name)) b.union(new THREE.Box3().setFromObject(o, true)); }); return b; };
      const a = specBox(geoBox(p.id)), b = specBox(geoBox(p.mirror_of));
      if (!a || !b) continue;
      // when closures are open nothing moves at rest; compare mirrored z extents
      const d = Math.max(Math.abs(a.min[0] - b.min[0]), Math.abs(a.max[0] - b.max[0]), Math.abs(a.min[1] - b.min[1]), Math.abs(a.max[1] - b.max[1]), Math.abs(a.min[2] + b.max[2]), Math.abs(a.max[2] + b.min[2]));
      if (d > 0.5) asym.push(`${p.id} (${d.toFixed(1)} mm)`);
    }
    add('D', 'mirrored pairs symmetric within 0.5 mm', !asym.length, asym.slice(0, 8).join(', '));

    // interior inside cabin envelope (interior parts not parented to doors)
    const cabin = specBox(boxOf(['roof-panel', 'cab-back-panel', 'windshield', 'body-side-left', 'body-side-right']));
    // fore-aft: nothing behind the cab back wall's inner face
    const cabBack = specBox(boxOf(['cab-back-panel']));
    const rearLimit = cabBack ? cabBack.max[0] : -Infinity;
    const out = spec.parts.filter((p) => p.assembly === 'interior' && !p.parent).map((p) => {
      const b = specBox(boxOf([p.id]));
      if (!b || !cabin) return null;
      if (b.min[2] < cabin.min[2] - 5 || b.max[2] > cabin.max[2] + 5 || b.max[1] > cabin.max[1] + 5) return `${p.id} (outside width/height)`;
      if (b.min[0] < rearLimit - 2) return `${p.id} (${Math.round(rearLimit - b.min[0])} mm behind cab back)`;
      return null;
    }).filter(Boolean);
    add('B', 'interior parts inside cabin envelope', !out.length, out.join(', '));

    // ---- fit and attachment gates (real-world defects that every dimension check passed)
    const SKIN_ASM = new Set(['exterior_body', 'closures', 'glass_and_lighting', 'exterior_trim']);
    const innerFace = /__(back|edge|inner|seams)$|__(bucket|housing|fin|grid|backing)/;
    const partOf = (o) => { for (let q = o; q; q = q.parent) if (idset.has(q.name)) return q.name; return null; };
    const skinTris = [], skinOwner = [];
    const mesh2tri = (o, out) => { const g = o.geometry, pa = g.getAttribute('position'), ix = g.index; const v = new THREE.Vector3(); const n = ix ? ix.count : pa.count;
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(pa, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld); out.push(v.x, v.y, v.z); } return n / 3; };
    scene.traverse((o) => { if (!o.isMesh || !SKIN_ASM.has(o.userData.assembly) || /^(rim|tire|center-cap)/.test(o.userData.partId ?? '') || innerFace.test(o.name)) return;
      const t = mesh2tri(o, skinTris); for (let k = 0; k < t; k++) skinOwner.push(partOf(o)); });
    const skinG = new THREE.BufferGeometry(); skinG.setAttribute('position', new THREE.Float32BufferAttribute(skinTris, 3)); skinG.boundsTree = new MeshBVH(skinG);
    // the hidden-structure gate tests against the OUTER shell only: wheel-arch liners and underbody panels are inner
    // surfaces (the rear wheelhouses legitimately intrude into the cabin), so they would flag carpet and door cards
    const shellTris = []; for (let t = 0; t < skinOwner.length; t++) if (!/^(wheel-liners|underbody)/.test(skinOwner[t] ?? '')) for (let k = 0; k < 9; k++) shellTris.push(skinTris[t * 9 + k]);
    const shellG = new THREE.BufferGeometry(); shellG.setAttribute('position', new THREE.Float32BufferAttribute(shellTris, 3)); shellG.boundsTree = new MeshBVH(shellG);
    const skinMesh = new THREE.Mesh(shellG, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const vb = new THREE.Box3().setFromObject(root, true), axisY = (vb.min.y + vb.max.y) / 2;
    // (a) hidden structure and interior stay inside the outer skin (centre-axis rays, like tools/inspect/clearance.mjs)
    const rc = new THREE.Raycaster(); rc.firstHitOnly = true;
    const pokes = [];
    for (const p of spec.parts.filter((q) => ['interior', 'body_in_white'].includes(q.assembly))) {
      const o = node(p.id); if (!o) continue;
      let n = 0, worst = 0, cnt = 0; const v = new THREE.Vector3(), O = new THREE.Vector3(), D = new THREE.Vector3();
      o.traverse((m) => { if (!m.isMesh || partOf(m) !== p.id) return; const pa = m.geometry.getAttribute('position'); const st = Math.max(1, Math.floor(pa.count / 1500));
        for (let i = 0; i < pa.count; i += st) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); O.set(0, axisY, v.z); D.set(v.x, v.y - axisY, 0); const d = D.length(); if (d < 0.05) continue; D.divideScalar(d); rc.set(O, D); rc.far = d + 0.5; cnt++;
          const h = rc.intersectObject(skinMesh)[0]; if (h && d - h.distance > 0.008) { n++; worst = Math.max(worst, d - h.distance); } } });
      if (n >= 10 && n > cnt * 0.002) pokes.push(`${p.id} (${n} vtx, ${Math.round(worst * 1000)} mm)`);
    }
    add('B', 'hidden structure and interior inside the skin', !pokes.length, pokes.slice(0, 8).join(', '));
    // (b) exterior trim, lamps and emblems touch the body (nothing floats)
    const floating = [];
    const target = { point: new THREE.Vector3(), distance: 0 };
    for (const p of spec.parts.filter((q) => ['exterior_trim', 'glass_and_lighting'].includes(q.assembly) && q.category !== 'accessory' && !q.allow_floating)) {
      const o = node(p.id); if (!o) continue;
      let best = Infinity; const v = new THREE.Vector3();
      o.traverse((m) => { if (!m.isMesh || partOf(m) !== p.id) return; const pa = m.geometry.getAttribute('position'); const st = Math.max(1, Math.floor(pa.count / 400));
        for (let i = 0; i < pa.count && best > 0.003; i += st) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld);
          const r = skinG.boundsTree.closestPointToPoint(v, target, 0, best); if (r && skinOwner[Math.floor(r.faceIndex)] !== p.id) best = Math.min(best, r.distance); } });
      if (best > 0.025) floating.push(`${p.id} (${Math.round(best * 1000)} mm from the body)`);
    }
    add('C', 'exterior trim, lamps and emblems attached to the body', !floating.length, floating.slice(0, 8).join(', '));
    // (c) closures carry everything inside their envelope (frames, glass, lamps, badges move with the door/hood/liftgate)
    const orphans = [];
    for (const cp of spec.parts.filter((q) => q.articulation && q.articulation.type !== 'none')) {
      const pv = scene.getObjectByName(`${cp.id}__pivot`) ?? node(cp.id); if (!pv) continue;
      const cb = new THREE.Box3(); node(cp.id)?.traverse((m) => { if (m.isMesh && partOf(m) === cp.id) cb.union(new THREE.Box3().setFromObject(m, true)); });
      if (cb.isEmpty()) continue;
      const under = (o) => { for (let q = o; q; q = q.parent) if (q === pv) return true; return false; };
      for (const p of spec.parts.filter((q) => SKIN_ASM.has(q.assembly) && q.id !== cp.id && !q.fixed_to_body && !q.mirror_of?.includes?.('__'))) {
        const o = node(p.id); if (!o || under(o)) continue;
        const b = new THREE.Box3().setFromObject(o, true); if (b.isEmpty()) continue;
        const i = b.clone().intersect(cb); if (i.isEmpty()) continue;
        const vol = (x) => { const s2 = x.getSize(new THREE.Vector3()); return Math.max(1e-9, s2.x * s2.y * s2.z); };
        if (vol(i) / vol(b) > 0.85 && cb.containsPoint(b.getCenter(new THREE.Vector3()))) orphans.push(`${p.id} inside ${cp.id}`);
      }
    }
    add('C', 'closures carry the parts inside their envelope (or parts are marked fixed_to_body)', !orphans.length, orphans.slice(0, 8).join(', '));

    // glTF validator
    try {
      const validator = (await import('gltf-validator')).default ?? (await import('gltf-validator'));
      const report = await validator.validateBytes(new Uint8Array(fs.readFileSync(glbPath)), { maxIssues: 50 });
      const e = report.issues.numErrors, w = report.issues.numWarnings;
      add('D', 'gltf-validator: zero errors', e === 0, `${e} errors, ${w} warnings${e ? ': ' + report.issues.messages.filter((m) => m.severity === 0).slice(0, 3).map((m) => m.code).join(', ') : ''}`);
      fs.writeFileSync(path.join(dir, 'reports', 'gltf-validator.json'), JSON.stringify(report, null, 1));
    } catch (err) { add('D', 'gltf-validator ran', false, String(err)); }
    dims.__tris = Math.round(tris);
    dims.__bytes = fs.statSync(glbPath).size;
  }

  // ---- summarise
  const gates = {};
  for (const c of checks) gates[c.gate] = (gates[c.gate] ?? true) && c.pass;
  const pass = Object.values(gates).every(Boolean);
  fs.mkdirSync(path.join(dir, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'reports', 'validation.json'), JSON.stringify({ when: new Date().toISOString(), specHash, pass, gates, checks, dimensions: dims.__rows ?? [], triangles: dims.__tris, glb_bytes: dims.__bytes }, null, 1));
  const md = [`# Validation - ${id}`, '', `${new Date().toISOString()} - spec ${specHash} - **${pass ? 'PASS' : 'FAIL'}**`, '',
    '## Gates', '', '| Gate | Result |', '|---|---|', ...Object.entries(gates).map(([g, v]) => `| ${g} | ${v ? 'pass' : 'FAIL'} |`), '',
    '## Dimensions (spec vs built GLB)', '', '| Key | Spec | Built | Delta | % | Tol | Provenance | Result |', '|---|---|---|---|---|---|---|---|',
    ...(dims.__rows ?? []).map((r) => `| ${r.key} | ${r.expected} | ${r.actual} | ${r.delta} | ${r.pct} | ${r.tol} | ${r.provenance} | ${r.pass ? 'pass' : 'FAIL'} |`), '',
    '## Checks', '', '| Gate | Check | Result | Detail |', '|---|---|---|---|', ...checks.map((c) => `| ${c.gate} | ${c.name} | ${c.pass ? 'pass' : 'FAIL'} | ${c.detail.replace(/\|/g, '/')} |`), '',
    `Triangles: ${dims.__tris ?? '-'}; GLB size: ${dims.__bytes ? (dims.__bytes / 1e6).toFixed(2) + ' MB' : '-'}`, ''];
  fs.writeFileSync(path.join(dir, 'reports', 'validation.md'), md.join('\n'));
  const summary = [`validation ${pass ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.pass).length}/${checks.length} checks)`, ...checks.filter((c) => !c.pass).map((c) => `  FAIL [${c.gate}] ${c.name}: ${c.detail}`)].join('\n');
  return { pass, gates, checks, summary };
}
