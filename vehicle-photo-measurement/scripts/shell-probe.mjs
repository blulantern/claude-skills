#!/usr/bin/env node
// Probe the master skin (no full build): front/rear/side-view rays at view points -> spec-frame hit point + normal.
// Usage: node tools/inspect/shell-probe.mjs <id> <view front|rear|side|top> "a,b;a,b;..."   (view coords as in blueprint.json)
//        node tools/inspect/shell-probe.mjs <id> ray "ox,oy,oz,dx,dy,dz;..."   (spec-frame rays, mm)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THREE } from '../lib/geom.mjs';
import { loadModel } from '../lib/assemble.mjs';
import { loadBlueprint } from '../lib/blueprint.mjs';
import { buildBodyShell } from '../lib/body-shell.mjs';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
THREE.Mesh.prototype.raycast = acceleratedRaycast;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [, , id, view, ptsArg] = process.argv;
const { spec, dir } = loadModel(root, id);
const bpx = loadBlueprint(dir, spec.blueprint);
const shell = buildBodyShell(spec.body_shell, bpx, spec.dimensions);
const all = []; for (const [, p] of shell.zones) for (let i = 0; i < p.length; i++) all.push(p[i]);
const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
geo.boundsTree = new MeshBVH(geo);
const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
const rc = new THREE.Raycaster(); rc.firstHitOnly = true;
for (const s of ptsArg.split(';')) {
  const [a, b] = s.split(',').map(Number);
  let o, d;
  if (view === 'ray') { const v = s.split(',').map(Number); o = v.slice(0, 3); d = v.slice(3, 6); }
  else if (view === 'front') { o = [5000, b, a]; d = [-1, 0, 0]; }
  else if (view === 'rear') { o = [-9000, b, a]; d = [1, 0, 0]; }
  else if (view === 'top') { o = [bpx.mapU(a), 5000, b]; d = [0, -1, 0]; }
  else { o = [bpx.mapU(a), b, 5000]; d = [0, 0, -1]; }
  rc.set(new THREE.Vector3(...o), new THREE.Vector3(...d));
  const h = rc.intersectObject(mesh)[0];
  if (!h) { console.log(s, 'miss'); continue; }
  const n = h.face.normal.clone(); if (n.dot(rc.ray.direction) > 0) n.negate();
  console.log(s, 'P', h.point.toArray().map((v) => +v.toFixed(1)).join(','), 'N', n.toArray().map((v) => +v.toFixed(3)).join(','));
}
