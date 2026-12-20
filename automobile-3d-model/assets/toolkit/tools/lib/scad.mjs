// OpenSCAD stage: spec params -> `openscad -D` -> cached STL -> THREE.BufferGeometry.
// Parameters come only from the spec; .scad files contain no vehicle dimensions.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { THREE, toCreasedNormals } from './geom.mjs';

const scadValue = (v) => (Array.isArray(v) ? `[${v.map(scadValue).join(',')}]` : typeof v === 'string' ? JSON.stringify(v) : String(v));

export function openscadVersion() {
  try { const r = spawnSync('openscad', ['--version'], { encoding: 'utf8' }); return r.status === 0 ? ((r.stdout || '') + (r.stderr || '')).trim() || 'unknown' : null; }
  catch (e) { return (e.stderr || '').toString().trim() || null; }
}

export function runScad({ repoRoot, cacheDir, file, module: mod, params = {}, fn = 48, log = () => {} }) {
  const src = path.resolve(repoRoot, file);
  const all = { ...params, $fn: fn };
  const args = Object.entries(all).flatMap(([k, v]) => ['-D', `${k}=${scadValue(v)}`]);
  // the wrapper selects the module so one .scad file can hold several parts; its key uses the repo-relative path, not
  // the absolute one, so the cache survives moving or renaming the project directory
  const keyWrapper = `use <${path.relative(repoRoot, src)}>\n${mod}();\n`;
  const hash = crypto.createHash('sha1').update(fs.readFileSync(src)).update(keyWrapper).update(JSON.stringify(all)).digest('hex').slice(0, 16);
  fs.mkdirSync(cacheDir, { recursive: true });
  const out = path.join(cacheDir, `${mod}-${hash}.stl`);
  if (!fs.existsSync(out)) {
    const wrapPath = path.join(cacheDir, `${mod}-${hash}.scad`);
    // module parameters are read from top-level variables set with -D, so declare them in the wrapper
    fs.writeFileSync(wrapPath, `include <${src}>\n${mod}();\n`);
    const t = Date.now();
    try {
      execFileSync('openscad', ['-o', out, ...args, wrapPath], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      throw new Error(`openscad failed for ${mod}: ${(e.stderr || '').toString().split('\n').slice(-6).join(' | ')}`);
    }
    log(`  scad ${mod} ${Date.now() - t}ms`);
    if (!fs.existsSync(out) || fs.statSync(out).size < 100) throw new Error(`openscad produced empty output for ${mod}`);
  }
  const buf = fs.readFileSync(out);
  const geom = new STLLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  geom.deleteAttribute('normal');
  const g = toCreasedNormals(geom, (40 * Math.PI) / 180);
  g.computeBoundingBox();
  return { geometry: g, cacheFile: path.relative(repoRoot, out) };
}
