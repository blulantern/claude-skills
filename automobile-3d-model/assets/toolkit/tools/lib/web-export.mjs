// Web export: a lean, static copy of one model for the deployed viewer (site/models/<id>/), plus its site registry entry.
// GLB: dedup + weld, then attribute-aware simplification of every primitive except painted body panels (PAINT_*: their
// dense, photo-fitted skins and ~1 mm solid backs crossed when simplified and showed as blotches), quantize, meshopt
// compression. Baked material textures (build/textures/*.png, shared library materials repeated in every model) become
// content-addressed JPEGs in site/models/_tex/ (PNG kept when a texture uses alpha) and materials.json is rewritten to
// point at them. The thumbnail is the manager render downscaled to a JPEG.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, weld, quantize, meshopt, prune, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export const WEB_DEFAULTS = { error_m: 0.0005, normal_weight: 0.02, min_indices: 300, keep: /^PAINT_/, jpeg_quality: 88, thumb_width: 800 };

const hash = (buf, n = 10) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, n);
const countTris = (doc) => { let t = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); t += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3; } return t; };

/** Simplifies every indexed triangle primitive whose material is not kept, weighting normals so shading holds. */
function simplifyDoc(doc, o) {
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const idx = p.getIndices(), pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL');
    if (p.getMode() !== 4 || !idx || !nor || idx.getCount() < o.min_indices) continue;
    if (o.keep.test(p.getMaterial()?.getName() || '')) continue;
    const ia = new Uint32Array(idx.getArray()), w = o.normal_weight;
    const [res] = MeshoptSimplifier.simplifyWithAttributes(ia, new Float32Array(pos.getArray()), 3, new Float32Array(nor.getArray()), 3, [w, w, w], null, 0, o.error_m, ['LockBorder', 'ErrorAbsolute']);
    if (res.length >= ia.length) continue;
    idx.setArray(res);
    compactPrimitive(p);
  }
}

/** PNG -> JPEG unless it uses alpha; returns { buf, ext }. */
function webImage(pngBuf, quality) {
  const img = PNG.sync.read(pngBuf);
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 255) return { buf: pngBuf, ext: 'png' };
  return { buf: jpeg.encode({ data: img.data, width: img.width, height: img.height }, quality).data, ext: 'jpg' };
}

/** Box-downscaled JPEG of a PNG render. */
function thumbnail(pngBuf, width, quality) {
  const src = PNG.sync.read(pngBuf), f = Math.max(1, Math.round(src.width / width));
  const w = Math.floor(src.width / f), h = Math.floor(src.height / f), out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
    let s = 0;
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) s += src.data[((y * f + dy) * src.width + x * f + dx) * 4 + c];
    out[(y * w + x) * 4 + c] = Math.round(s / (f * f));
  }
  return jpeg.encode({ data: out, width: w, height: h }, quality).data;
}

/** Rewrites every "build/textures/*.png" string in a JSON value, converting each file once into siteModels/_tex. */
function rewriteTextures(value, modelDir, texDir, cache, quality) {
  if (typeof value === 'string') {
    if (!/^build\/textures\/[^/]+\.png$/.test(value)) return value;
    const src = path.join(modelDir, value);
    if (!fs.existsSync(src)) return value;
    if (!cache.has(src)) {
      const { buf, ext } = webImage(fs.readFileSync(src), quality);
      const name = `${hash(buf, 16)}.${ext}`;
      const dst = path.join(texDir, name);
      if (!fs.existsSync(dst)) fs.writeFileSync(dst, buf);
      cache.set(src, name);
    }
    return `../_tex/${cache.get(src)}`;
  }
  if (Array.isArray(value)) return value.map((v) => rewriteTextures(v, modelDir, texDir, cache, quality));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewriteTextures(v, modelDir, texDir, cache, quality)]));
  return value;
}

/**
 * Exports one model into siteModels/<id>/ and returns its site registry entry.
 * @param {string} root repo root; @param {string} id model id; @param {object} entry its models/registry.json entry
 */
export async function webExport(root, id, entry, opts = {}) {
  const o = { ...WEB_DEFAULTS, ...opts };
  const modelDir = path.join(root, 'models', id), siteModels = path.join(root, 'site', 'models');
  const outDir = path.join(siteModels, id), texDir = path.join(siteModels, '_tex');
  const src = path.join(modelDir, 'build', `${id}.glb`);
  if (!fs.existsSync(src)) throw new Error(`${id}: ${path.relative(root, src)} missing - run \`node tools/cli.mjs build ${id}\` first`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(texDir, { recursive: true });

  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(src);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const trisIn = countTris(doc);
  await doc.transform(dedup(), weld());
  simplifyDoc(doc, o);
  const tris = countTris(doc);
  await doc.transform(prune(), quantize({ quantizePosition: 14, quantizeNormal: 10 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const glb = Buffer.from(await io.writeBinary(doc));
  const glbName = `${id}.${hash(glb)}.glb`; // content-addressed so the CDN can cache it forever
  for (const f of fs.readdirSync(outDir)) if (/\.glb$/.test(f) && f !== glbName) fs.rmSync(path.join(outDir, f));
  fs.writeFileSync(path.join(outDir, glbName), glb);

  const cache = new Map();
  for (const f of ['spec.json', 'paints.json', 'catalog.json', 'outline.json']) if (fs.existsSync(path.join(modelDir, f))) fs.copyFileSync(path.join(modelDir, f), path.join(outDir, f));
  const materials = JSON.parse(fs.readFileSync(path.join(modelDir, 'materials.json'), 'utf8'));
  fs.writeFileSync(path.join(outDir, 'materials.json'), JSON.stringify(rewriteTextures(materials, modelDir, texDir, cache, o.jpeg_quality)));
  fs.rmSync(path.join(outDir, 'textures'), { recursive: true, force: true });
  if (fs.existsSync(path.join(modelDir, 'textures'))) fs.cpSync(path.join(modelDir, 'textures'), path.join(outDir, 'textures'), { recursive: true });

  let thumb = null;
  const shot = path.join(modelDir, 'reports', 'screenshots', 'front-3q.png');
  if (fs.existsSync(shot)) { fs.writeFileSync(path.join(outDir, 'thumb.jpg'), thumbnail(fs.readFileSync(shot), o.thumb_width, 82)); thumb = `${id}/thumb.jpg`; }

  const keep = ['id', 'name', 'status', 'body_style', 'gates', 'updated'];
  const out = Object.fromEntries(keep.filter((k) => entry?.[k] !== undefined).map((k) => [k, entry[k]]));
  Object.assign(out, { id, spec: `${id}/spec.json`, glb: `${id}/${glbName}`, glb_min: `${id}/${glbName}`, glb_bytes: glb.length, glb_min_bytes: glb.length, thumbnail: thumb, tri_count: tris });   // sizes: exact load % behind compressing hosts
  if (fs.existsSync(path.join(modelDir, 'outline.json'))) out.outline = `${id}/outline.json`;   // loading graphic (tools/inspect/side-outline.mjs)
  return { entry: out, stats: { trisIn, tris, bytesIn: fs.statSync(src).size, bytes: glb.length, textures: cache.size } };
}

/** Merges entries into site/models/registry.json (keeping the models/registry.json order) and drops removed ids. */
export function writeSiteRegistry(root, entries, order) {
  const file = path.join(root, 'site', 'models', 'registry.json');
  let reg = { models: [] };
  try { reg = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first export */ }
  const by = new Map(reg.models.map((m) => [m.id, m]));
  for (const e of entries) by.set(e.id, e);
  reg.models = order.filter((id) => by.has(id)).map((id) => by.get(id));
  fs.writeFileSync(file, JSON.stringify(reg, null, 1));
  return reg;
}
