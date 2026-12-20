// GLB post-process: bake procedural material textures into an exported GLB.
//
//   import { applyTextures } from './lib/postprocess.mjs';
//   const report = await applyTextures('models/<id>/build/<id>.glb', 'models/<id>/materials.json',
//                                      { outPath: 'models/<id>/build/<id>.glb' });
//
// For every GLB material whose name is a materials.json id with texture.type === 'procedural':
//   - generates (or loads from tools/textures/cache) a tileable baseColor / normal / ORM set (tools/lib/textures.mjs)
//   - attaches baseColorTexture, normalTexture (scale = texture.normalStrength), metallicRoughnessTexture and
//     occlusionTexture (ORM packing), each with KHR_texture_transform scale = uv_unit_mm / tile_mm
//   - re-derives the factors so factor * mean(texture) == the material's pbr values (palette swaps still work)
//   - generates TEXCOORD_0 for every primitive using it by box projection in mesh-local millimetres: each triangle
//     takes the dominant axis of its face normal; vertices are split only where neighbouring triangles change axis.
//     The in-plane u axis follows the primitive's longest extent (wood grain / brushing follows the part).
//     1 UV unit = uv_unit_mm (default 100 mm) for every textured primitive, so a runtime material swap only needs
//     texture.repeat = uv_unit_mm / tile_mm.
// Optional texture.variants[] ({ id, match: <node-name regex>, kind, tile_mm, params, normalStrength }) clone the
// material as "<id>~<variant>" for matching nodes (node extras.materialId is untouched, so viewer slots still work).
// PNGs are also written to <outDir>/textures/<materialId>[~variant]_{basecolor,normal,orm}.png and the paths are
// recorded in materials.json texture.files (relative to the model directory) when materialsJson is a path.

import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureTransform } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { textureRecipe, getTextureSet, factorsFor, decodePNG, encodeJPEG } from './textures.mjs';

const MAPS = ['baseColor', 'normal', 'orm'];
const FILE_SUFFIX = { baseColor: 'basecolor', normal: 'normal', orm: 'orm' };

/**
 * @param {string} glbPath input GLB
 * @param {string|object} materialsJson path to materials.json (texture.files is written back) or the parsed object
 * @param {object} [opts]
 * @param {string} [opts.outPath=glbPath] output GLB
 * @param {string} [opts.texturesDir] where the per-material PNGs go (default <dirname(outPath)>/textures)
 * @param {'jpeg'|'png'} [opts.embed='jpeg'] image format embedded in the GLB (disk files are always full-res PNG)
 * @param {number} [opts.quality=85] JPEG quality for baseColor / ORM
 * @param {number} [opts.normalQuality=88] JPEG quality for normal maps
 * @param {number} [opts.ormScale=0.5] embedded ORM resolution factor (0.5 = half; only with embed 'jpeg')
 * @param {number} [opts.uvUnitMm=100] millimetres per UV unit
 * @param {boolean} [opts.writeFiles=true] write PNGs + update materials.json
 * @param {(msg:string)=>void} [opts.log]
 * @returns {Promise<{ outPath, materials: object[], textures: number, imageBytes: number, bytesIn: number, bytesOut: number, uvPrimitives: number, ms: number }>}
 */
export async function applyTextures(glbPath, materialsJson, opts = {}) {
  const t0 = Date.now();
  const { outPath = glbPath, embed = 'jpeg', quality = 85, normalQuality = 88, ormScale = 0.5, uvUnitMm = 100, writeFiles = true, log = () => {} } = opts;
  const matsPath = typeof materialsJson === 'string' ? materialsJson : null;
  const mats = matsPath ? JSON.parse(fs.readFileSync(matsPath, 'utf8')) : materialsJson;
  const texturesDir = opts.texturesDir ?? path.join(path.dirname(outPath), 'textures');
  const modelDir = matsPath ? path.dirname(matsPath) : path.dirname(path.dirname(outPath));
  const defs = new Map((mats.materials || []).map((m) => [m.id, m]));

  await MeshoptDecoder.ready; await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const bytesIn = fs.statSync(glbPath).size;
  const doc = await io.read(glbPath);
  const root = doc.getRoot();
  const transformExt = doc.createExtension(KHRTextureTransform);

  // ---------- which materials (and variants) need textures
  const glbMats = new Map(root.listMaterials().map((m) => [m.getName(), m]));
  const meshUsers = new Map(); // mesh -> nodes
  for (const n of root.listNodes()) { const me = n.getMesh(); if (me) { if (!meshUsers.has(me)) meshUsers.set(me, []); meshUsers.get(me).push(n); } }

  const textureCache = new Map(); // recipe key -> { tex: {baseColor, normal, orm} gltf Texture, set }
  const report = [];
  let imageBytes = 0;
  const pngBytes = (set, map) => set.png[map];

  function texturesFor(recipe) {
    const set = getTextureSet(recipe);
    if (textureCache.has(set.key)) return textureCache.get(set.key);
    const tex = {};
    for (const map of MAPS) {
      let img = pngBytes(set, map), mime = 'image/png', ext = 'png';
      if (embed === 'jpeg') {
        let rgba = decodePNG(img).data, w = set.width, h = set.height;
        if (map === 'orm' && ormScale < 1) ({ rgba, w, h } = downsample2(rgba, w, h));
        img = encodeJPEG(rgba, w, h, map === 'baseColor' ? quality : map === 'normal' ? normalQuality : quality);
        mime = 'image/jpeg'; ext = 'jpg';
      }
      imageBytes += img.length;
      tex[map] = doc.createTexture(`${set.key}_${FILE_SUFFIX[map]}`).setImage(new Uint8Array(img)).setMimeType(mime).setURI(`${set.key}_${FILE_SUFFIX[map]}.${ext}`);
    }
    const entry = { tex, set };
    textureCache.set(set.key, entry);
    return entry;
  }

  function writePNGs(fileId, set) {
    if (!writeFiles) return null;
    fs.mkdirSync(texturesDir, { recursive: true });
    const files = {};
    for (const map of MAPS) {
      const f = path.join(texturesDir, `${fileId}_${FILE_SUFFIX[map]}.png`);
      const buf = set.png[map];
      if (!fs.existsSync(f) || !fs.readFileSync(f).equals(buf)) fs.writeFileSync(f, buf);
      files[FILE_SUFFIX[map]] = path.relative(modelDir, f).split(path.sep).join('/');
    }
    return files;
  }

  function texInfo(info, recipe) {
    info.setExtension('KHR_texture_transform', transformExt.createTransform().setScale([uvUnitMm / recipe.tile_mm[0], uvUnitMm / recipe.tile_mm[1]]));
  }

  function dress(material, def, tex, recipe) {
    const entry = texturesFor(recipe);
    const f = factorsFor(def.pbr, entry.set.stats);
    material.setBaseColorFactor(f.baseColorFactor).setRoughnessFactor(f.roughnessFactor).setMetallicFactor(f.metallicFactor);
    material.setBaseColorTexture(entry.tex.baseColor); texInfo(material.getBaseColorTextureInfo(), recipe);
    material.setNormalTexture(entry.tex.normal).setNormalScale(tex.normalStrength ?? 1); texInfo(material.getNormalTextureInfo(), recipe);
    material.setMetallicRoughnessTexture(entry.tex.orm); texInfo(material.getMetallicRoughnessTextureInfo(), recipe);
    material.setOcclusionTexture(entry.tex.orm).setOcclusionStrength(tex.occlusionStrength ?? 1); texInfo(material.getOcclusionTextureInfo(), recipe);
    return { entry, factors: f };
  }

  // ---------- all procedural definitions (also those not present in this GLB, so the viewer can swap to them)
  const textured = new Map(); // gltf material -> uv_orient (UVs needed)
  for (const def of defs.values()) {
    const tex = def.texture;
    if (!tex || tex.type !== 'procedural') continue;
    const recipe = textureRecipe(tex);
    if (!recipe) { report.push({ id: def.id, skipped: `unknown kind "${tex.kind}"` }); continue; }
    const set = getTextureSet(recipe);
    const files = writePNGs(def.id, set);
    const f = factorsFor(def.pbr, set.stats);
    const rec = { id: def.id, kind: recipe.kind, tile_mm: recipe.tile_mm, res: recipe.res, key: set.key, inGlb: false, factorsClamped: f.clamped, variants: [] };
    if (files) {
      tex.files = { ...files, uv_unit_mm: uvUnitMm, repeat: [uvUnitMm / recipe.tile_mm[0], uvUnitMm / recipe.tile_mm[1]], gltf_factors: { baseColor: f.baseColorFactor.slice(0, 3).map((x) => +x.toFixed(4)), roughness: +f.roughnessFactor.toFixed(4), metalness: +f.metallicFactor.toFixed(4) } };
    }
    const gm = glbMats.get(def.id);
    if (gm) { dress(gm, def, tex, recipe); textured.set(gm, recipe.uv_orient); rec.inGlb = true; }
    // variants: clone for matching nodes
    for (const v of tex.variants || []) {
      const vRecipe = textureRecipe({ ...tex, ...v, kind: v.kind ?? tex.kind, params: { ...(v.kind && v.kind !== tex.kind ? {} : tex.params), ...(v.params || {}) }, tile_mm: v.tile_mm ?? (v.kind && v.kind !== tex.kind ? undefined : tex.tile_mm) });
      if (!vRecipe) continue;
      const vId = `${def.id}~${v.id}`;
      const vset = getTextureSet(vRecipe);
      const vfiles = writePNGs(vId, vset);
      if (vfiles && tex.files) { tex.files.variants ??= {}; tex.files.variants[v.id] = { ...vfiles, repeat: [uvUnitMm / vRecipe.tile_mm[0], uvUnitMm / vRecipe.tile_mm[1]] }; }
      let count = 0;
      if (gm) {
        const re = new RegExp(v.match);
        let vm = null;
        for (const [mesh, nodes] of meshUsers) {
          if (!nodes.some((n) => re.test(n.getName()))) continue;
          for (const prim of mesh.listPrimitives()) {
            if (prim.getMaterial() !== gm) continue;
            if (!vm) { vm = gm.clone().setName(vId); dress(vm, def, { ...tex, ...v }, vRecipe); textured.set(vm, vRecipe.uv_orient); }
            prim.setMaterial(vm); count++;
          }
        }
      }
      rec.variants.push({ id: vId, kind: vRecipe.kind, primitives: count });
    }
    report.push(rec);
  }

  // ---------- photo-based image textures (materials.json texture.type 'image' | 'image_tile')
  //   image:      a decal on a part whose builder supplies UVs 0..1 (screens, console tops, speaker grilles); file is a
  //               JPEG/PNG relative to the model dir; emissive: true also drives the emissive map (lit displays)
  //   image_tile: a repeating photo swatch (carbon weave, perforation) box-projected like the procedural kinds,
  //               one tile = tile_mm [u, v]
  for (const def of defs.values()) {
    const tex = def.texture;
    if (!tex || (tex.type !== 'image' && tex.type !== 'image_tile')) continue;
    const gm = glbMats.get(def.id);
    if (!gm) { report.push({ id: def.id, image: tex.file, inGlb: false }); continue; }
    const file = path.join(modelDir, tex.file);
    const bytes = fs.readFileSync(file);
    const mime = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg';
    const t = doc.createTexture(def.id).setImage(new Uint8Array(bytes)).setMimeType(mime).setURI(`${def.id}${mime === 'image/png' ? '.png' : '.jpg'}`);
    imageBytes += bytes.length;
    gm.setBaseColorFactor([1, 1, 1, 1]).setBaseColorTexture(t);
    if (tex.emissive) gm.setEmissiveTexture(t).setEmissiveFactor([1, 1, 1]);
    if (tex.type === 'image_tile') {
      const tile = tex.tile_mm ?? [50, 50];
      gm.getBaseColorTextureInfo().setWrapS(10497).setWrapT(10497);
      texInfo(gm.getBaseColorTextureInfo(), { tile_mm: tile });
      textured.set(gm, null);
    }
    report.push({ id: def.id, image: tex.file, type: tex.type, inGlb: true });
  }

  // ---------- UVs
  let uvPrims = 0;
  const done = new Set();
  for (const [mesh, nodes] of meshUsers) {
    const node = nodes[0];
    const ws = node.getWorldMatrix();
    const scale = Math.cbrt(Math.abs(ws[0] * (ws[5] * ws[10] - ws[6] * ws[9]) - ws[1] * (ws[4] * ws[10] - ws[6] * ws[8]) + ws[2] * (ws[4] * ws[9] - ws[5] * ws[8]))) || 1;
    for (const prim of mesh.listPrimitives()) {
      if (done.has(prim) || !textured.has(prim.getMaterial()) || prim.getMode() !== 4) continue;
      done.add(prim);
      boxProjectPrimitive(doc, prim, scale * 1000 / uvUnitMm, textured.get(prim.getMaterial()));
      uvPrims++;
    }
  }
  // drop accessors orphaned by un-welding (only accessors; everything else is left as assembled)
  await doc.transform(prune({ propertyTypes: ['Accessor'], keepAttributes: true, keepIndices: true, keepLeaves: true }));

  root.getAsset().extras = { ...(root.getAsset().extras || {}), textures: { uv_unit_mm: uvUnitMm, generator: 'tools/lib/textures.mjs', projection: 'box (per-triangle dominant axis, mesh-local mm)' } };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await io.write(outPath, doc);
  if (matsPath && writeFiles) writeBackTextureBlocks(matsPath, mats);
  const out = { outPath, materials: report, textures: textureCache.size * 3, imageBytes, bytesIn, bytesOut: fs.statSync(outPath).size, uvPrimitives: uvPrims, ms: Date.now() - t0 };
  log(`applyTextures: ${report.filter((r) => r.inGlb).length} materials textured, ${out.textures} images (${(imageBytes / 1048576).toFixed(2)} MB), ${uvPrims} primitives re-UVed, ${(bytesIn / 1048576).toFixed(1)} -> ${(out.bytesOut / 1048576).toFixed(1)} MB in ${out.ms} ms`);
  return out;
}

function downsample2(src, w, h) {
  const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
    const i = (2 * y * w + 2 * x) * 4 + c;
    out[(y * W + x) * 4 + c] = (src[i] + src[i + 4] + src[i + w * 4] + src[i + w * 4 + 4] + 2) >> 2;
  }
  return { rgba: out, w: W, h: H };
}

/** Rewrite only the texture blocks of materials.json (re-reads the file so concurrent edits elsewhere survive). */
function writeBackTextureBlocks(matsPath, mats) {
  const raw = fs.readFileSync(matsPath, 'utf8');
  const cur = JSON.parse(raw);
  const byId = new Map(mats.materials.map((m) => [m.id, m]));
  for (const m of cur.materials || []) if (byId.has(m.id) && byId.get(m.id).texture) m.texture = byId.get(m.id).texture;
  const indent = /\n( +|\t)"/.exec(raw)?.[1] ?? 2;
  const next = JSON.stringify(cur, null, indent) + (raw.endsWith('\n') ? '\n' : '');
  if (next !== raw) fs.writeFileSync(matsPath, next);
}

/**
 * Box-project TEXCOORD_0 (units: k = mm-per-local-unit / uv_unit_mm). Un-welds vertices where adjacent triangles
 * pick different projection axes; all other attributes are copied.
 */
function boxProjectPrimitive(doc, prim, k, orient = 'long') {
  const posA = prim.getAttribute('POSITION');
  const pos = posA.getArray();
  const idxA = prim.getIndices();
  const nTri = idxA ? idxA.getCount() / 3 : posA.getCount() / 3;
  const idx = (i) => (idxA ? idxA.getScalar(i) : i);
  const norA = prim.getAttribute('NORMAL');
  const nor = norA ? norA.getArray() : null;
  // primitive bbox -> in-plane long axis
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], pos[i + c]); mx[c] = Math.max(mx[c], pos[i + c]); }
  const ext = mx.map((m, c) => m - mn[c]);
  // plane axes per dominant axis: [uAxis, vAxis]; u = the longer of the two in-plane extents
  // mesh-local axes are the spec frame (+X forward, +Y up, +Z left): 'horizontal' keeps u on Z (or X on side faces)
  const planes = orient === 'horizontal' ? [[2, 1], [2, 0], [0, 1]] : [[2, 1], [0, 2], [0, 1]].map(([a, b]) => (ext[a] >= ext[b] ? [a, b] : [b, a]));
  // handedness so the image is not mirrored when viewed from outside
  const hand = planes.map(([a, b], d) => { const cross = [[1, 2], [2, 0], [0, 1]]; const [i, j] = cross[d]; return (a === i && b === j) ? 1 : -1; });

  const keyMap = new Map();
  const remap = [];
  const newIdx = new Uint32Array(nTri * 3);
  const uvs = [];
  for (let t = 0; t < nTri; t++) {
    const i0 = idx(t * 3), i1 = idx(t * 3 + 1), i2 = idx(t * 3 + 2);
    const ax = pos[i1 * 3] - pos[i0 * 3], ay = pos[i1 * 3 + 1] - pos[i0 * 3 + 1], az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
    const bx = pos[i2 * 3] - pos[i0 * 3], by = pos[i2 * 3 + 1] - pos[i0 * 3 + 1], bz = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
    let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    if (nor) { // orient by the shading normals (robust to winding)
      const s = [0, 1, 2].map((c) => nor[i0 * 3 + c] + nor[i1 * 3 + c] + nor[i2 * 3 + c]);
      const len = Math.hypot(...n);
      if (len < 1e-12) n = s; else if (n[0] * s[0] + n[1] * s[1] + n[2] * s[2] < 0) n = n.map((x) => -x);
    }
    const an = n.map(Math.abs);
    const d = an[0] >= an[1] && an[0] >= an[2] ? 0 : an[1] >= an[2] ? 1 : 2;
    const sign = n[d] >= 0 ? 1 : -1;
    const code = d * 2 + (sign > 0 ? 0 : 1);
    const [ua, va] = planes[d];
    const flip = hand[d] * sign < 0 ? -1 : 1;
    for (let c = 0; c < 3; c++) {
      const vi = c === 0 ? i0 : c === 1 ? i1 : i2;
      const key = vi * 6 + code;
      let ni = keyMap.get(key);
      if (ni === undefined) {
        ni = remap.length; keyMap.set(key, ni); remap.push(vi);
        uvs.push(flip * pos[vi * 3 + ua] * k, -pos[vi * 3 + va] * k);
      }
      newIdx[t * 3 + c] = ni;
    }
  }
  const nv = remap.length;
  for (const sem of prim.listSemantics()) {
    if (sem === 'TEXCOORD_0') continue;
    const a = prim.getAttribute(sem);
    const src = a.getArray(), es = a.getElementSize();
    const dst = new src.constructor(nv * es);
    for (let i = 0; i < nv; i++) for (let c = 0; c < es; c++) dst[i * es + c] = src[remap[i] * es + c];
    const na = doc.createAccessor().setType(a.getType()).setArray(dst).setNormalized(a.getNormalized()).setBuffer(a.getBuffer());
    prim.setAttribute(sem, na);
  }
  prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(posA.getBuffer()));
  const IndexArray = nv > 65535 ? Uint32Array : Uint16Array;
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(IndexArray.from(newIdx)).setBuffer(posA.getBuffer()));
}
