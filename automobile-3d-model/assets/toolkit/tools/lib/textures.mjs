// Deterministic, tileable procedural material textures (Node only, no canvas).
//
// Every generator works in "tile space": u (columns) and v (rows) in [0,1), with every noise
// lattice periodic over the tile so the maps wrap seamlessly. A generator fills physical fields:
//   h      height in mm (relief, before the per-kind exaggeration `relief`)
//   alb    linear-RGB albedo MULTIPLIER (<= 1). It is detail only; the hue comes from the material's
//          pbr.baseColor, applied as baseColorFactor = linear(baseColor) / mean(alb), so palette swaps work.
//   rough  roughness multiplier (<= 1), used as roughnessFactor = pbr.roughness / mean(rough)
//   metal  metalness multiplier (<= 1), used as metallicFactor = pbr.metalness / mean(metal)
//   ao     optional cavity occlusion (otherwise derived from h)
// and the common back end turns them into 8-bit RGBA buffers:
//   baseColor (sRGB), normal (glTF / OpenGL +Y convention), orm (R = occlusion, G = roughness, B = metalness).
//
// Units: tile_mm = [u, v] millimetres covered by one texture tile. UVs are produced by
// tools/lib/postprocess.mjs in world millimetres / uv_unit_mm, and KHR_texture_transform scales them per material.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export const TEXTURE_GENERATOR_VERSION = 9;
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEXTURE_CACHE_DIR = path.resolve(HERE, '../textures/cache');

// ------------------------------------------------------------------ hashing / noise
const TAU = Math.PI * 2;
const mod = (a, n) => ((a % n) + n) % n;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function hash3(x, y, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const GX = new Float32Array(16), GY = new Float32Array(16);
for (let i = 0; i < 16; i++) { GX[i] = Math.cos((i / 16) * TAU); GY[i] = Math.sin((i / 16) * TAU); }

/** Periodic 2D gradient noise; x in [0,px), y in [0,py) wrap. Range about [-0.7, 0.7]. */
function pnoise(x, y, px, py, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const x0 = mod(xi, px), x1 = mod(xi + 1, px), y0 = mod(yi, py), y1 = mod(yi + 1, py);
  const g00 = (hash3(x0, y0, s) * 16) | 0, g10 = (hash3(x1, y0, s) * 16) | 0;
  const g01 = (hash3(x0, y1, s) * 16) | 0, g11 = (hash3(x1, y1, s) * 16) | 0;
  const n00 = GX[g00] * fx + GY[g00] * fy, n10 = GX[g10] * (fx - 1) + GY[g10] * fy;
  const n01 = GX[g01] * fx + GY[g01] * (fy - 1), n11 = GX[g11] * (fx - 1) + GY[g11] * (fy - 1);
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return lerp(lerp(n00, n10, ux), lerp(n01, n11, ux), uy);
}
/** Periodic fBm over the tile. fx, fy = integer base frequencies (cycles per tile). Range about [-0.5, 0.5]. */
function fbm(u, v, fx, fy, oct, s, gain = 0.5) {
  let a = 1, sum = 0, n = 0;
  for (let o = 0; o < oct; o++) { sum += a * pnoise(u * fx, v * fy, fx, fy, s + o * 101); n += a; a *= gain; fx *= 2; fy *= 2; }
  return sum / n;
}
/**
 * Periodic Worley noise on a cu x cv cell grid (integers) with cell size sx, sy (mm).
 * Returns distances in mm in out[0]=F1, out[1]=F2, out[2]=cell hash of F1.
 */
function worley(u, v, cu, cv, sx, sy, s, out, jitter = 0.9) {
  const x = u * cu, y = v * cv, xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 1e9, f2 = 1e9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = mod(cx, cu), wy = mod(cy, cv);
    const px = cx + 0.5 + (hash3(wx, wy, s) - 0.5) * jitter, py = cy + 0.5 + (hash3(wx, wy, s + 7) - 0.5) * jitter;
    const dx = (px - x) * sx, dy = (py - y) * sy, d = Math.sqrt(dx * dx + dy * dy);
    if (d < f1) { f2 = f1; f1 = d; id = hash3(wx, wy, s + 13); } else if (d < f2) f2 = d;
  }
  out[0] = f1; out[1] = f2; out[2] = id;
  return out;
}

// ------------------------------------------------------------------ colour helpers
export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
export function hexToLinear(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0x888888;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => srgbToLinear(c / 255));
}

// ------------------------------------------------------------------ reusable surface functions
const W3 = new Float64Array(3), W3b = new Float64Array(3);

/** Pebbled hide grain. Returns height (mm) and crevice amount (0 = top of a pebble, 1 = bottom of a fold). */
function leatherAt(u, v, tile, cellMm, s, out) {
  // periodic domain warp so pebbles are irregular, not a jittered grid
  const wu = u + 0.02 * fbm(u, v, 5, 5, 3, s + 500);
  const wv = v + 0.02 * fbm(u, v, 5, 5, 3, s + 600);
  const cu = Math.max(1, Math.round(tile[0] / cellMm)), cv = Math.max(1, Math.round(tile[1] / cellMm));
  worley(wu, wv, cu, cv, tile[0] / cu, tile[1] / cv, s, W3, 1);
  // rounded pebble: t = 0 at the pebble centre, 1 on the shared border (F1 == F2)
  const e = W3[1] - W3[0]; // distance-to-border proxy (0 on the border)
  const size = 0.7 + 0.6 * W3[2]; // pebbles vary in height
  const pebble = Math.pow(smooth(0, 0.7 * cellMm, e), 0.55);
  const crev = 1 - smooth(0, 0.2 * cellMm, e);
  // smaller secondary pebbles break up the pattern
  const c2u = Math.max(1, Math.round(tile[0] / (cellMm * 0.45))), c2v = Math.max(1, Math.round(tile[1] / (cellMm * 0.45)));
  worley(wu, wv, c2u, c2v, tile[0] / c2u, tile[1] / c2v, s + 31, W3b, 1);
  const peb2 = Math.pow(smooth(0, 0.6 * cellMm * 0.45, W3b[1] - W3b[0]), 0.6);
  const micro = fbm(u, v, Math.round(tile[0] / 0.5), Math.round(tile[1] / 0.5), 2, s + 77);
  const folds = fbm(u, v, Math.round(tile[0] / 6), Math.round(tile[1] / 6), 3, s + 88);
  out.h = 0.045 * pebble * size + 0.012 * peb2 + 0.004 * micro + 0.03 * folds;
  out.crev = crev;
  out.tone = W3[2];
  return out;
}

// ------------------------------------------------------------------ generators
// ctx: { W, H, tile:[u,v] mm, p: params, s: seed, set(i, h, r, g, b, rough, metal, ao?) }

const GEN = {};

GEN.leather_grain = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const cell = p.cell_mm ?? 1.1;
  const L = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    leatherAt(u, v, tile, cell, s, L);
    const mott = fbm(u, v, 3, 3, 4, s + 900) * 0.1 + (L.tone - 0.5) * 0.04;
    const a = 0.84 * (1 + mott) * (1 - 0.1 * L.crev);
    ctx.set(y * W + x, L.h, a, a, a, 0.88 + 0.12 * L.crev, 1);
  }
};

GEN.leather_perforated = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const cell = p.cell_mm ?? 1.0, pitch = p.pitch_mm ?? 3.5, holeR = (p.hole_mm ?? 0.9) / 2;
  const nu = Math.max(2, Math.round(tile[0] / pitch)), nv = Math.max(2, 2 * Math.round(tile[1] / pitch / 2));
  const pu = tile[0] / nu, pv = tile[1] / nv;
  const L = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    leatherAt(u, v, tile, cell, s, L);
    // staggered perforation lattice (every other row offset by half a pitch)
    const ym = v * tile[1], row = Math.round(ym / pv - 0.5);
    let best = 1e9;
    for (let r = row - 1; r <= row + 1; r++) {
      const off = mod(r, 2) ? 0.5 : 0;
      const cy = (r + 0.5) * pv;
      const xm = u * tile[0], col = Math.round(xm / pu - 0.5 - off);
      for (let c = col - 1; c <= col + 1; c++) {
        const cx = (c + 0.5 + off) * pu;
        const d = Math.hypot(xm - cx, ym - cy);
        if (d < best) best = d;
      }
    }
    const hole = 1 - smooth(holeR * 0.82, holeR * 1.08, best);
    const rim = smooth(holeR, holeR * 1.9, best) * (1 - smooth(holeR * 1.9, holeR * 2.6, best));
    const mott = fbm(u, v, 3, 3, 4, s + 900) * 0.1;
    const a = lerp(0.84 * (1 + mott) * (1 - 0.1 * L.crev), 0.05, hole);
    const h = L.h * (1 - hole) - 0.5 * hole - 0.02 * (1 - rim) * smooth(holeR * 2.6, holeR, best);
    ctx.set(y * W + x, h, a, a, a, lerp(0.86 + 0.14 * L.crev, 1, hole), 1, 1 - 0.85 * hole);
  }
};

GEN.quilt_stitch = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const pattern = p.pattern ?? 'diamond';
  const cell = p.cell_mm ?? 1.1, puff = p.puff_mm ?? 1.6;
  const n = Math.max(1, p.cells ?? 2); // quilt cells per tile (per axis)
  const stitchLen = p.stitch_mm ?? 3.2, stitchGap = p.stitch_gap_mm ?? 1.4, thread = (p.thread_mm ?? 0.55) / 2;
  const L = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    leatherAt(u, v, tile, cell, s, L);
    const xm = u * tile[0], ym = v * tile[1];
    let d, along;
    if (pattern === 'pill') {
      // brick-staggered horizontal pills (stadiums) of n_u x n_v per tile; seam = pill outline
      const nu = Math.max(1, p.cells_u ?? 2), nvv = Math.max(2, 2 * Math.round((p.cells_v ?? 4) / 2));
      const pu = tile[0] / nu, pv = tile[1] / nvv;
      const row = Math.floor(ym / pv), off = mod(row, 2) ? 0.5 : 0;
      const cx = (Math.floor(xm / pu - off) + 0.5 + off) * pu, cy = (row + 0.5) * pv;
      const gap = p.gap_mm ?? 0; const rad = pv / 2 - gap / 2, half = pu / 2 - gap / 2 - rad;
      const qx = Math.max(0, Math.abs(xm - cx) - half), qy = ym - cy;
      d = rad - Math.hypot(qx, qy); // signed: > 0 inside the pill
      along = Math.abs(xm - cx) <= half ? xm : Math.atan2(qy, qx) * rad;
    } else if (pattern === 'channel') {
      // horizontal pill channels: seams along u, every tile[1]/n
      const pv = tile[1] / n, t = mod(ym, pv);
      d = Math.min(t, pv - t); along = xm;
    } else {
      // diamonds: seams on lines u/pu +- v/pv = k
      const pu = tile[0] / n, pv = tile[1] / n;
      const a = xm / pu + ym / pv, b = xm / pu - ym / pv;
      const da = Math.abs(a - Math.round(a)), db = Math.abs(b - Math.round(b));
      const scale = 1 / Math.hypot(1 / pu, 1 / pv); // mm per unit of (a) across the seam
      if (da < db) { d = da * scale; along = (xm / pu - ym / pv) * Math.hypot(pu, pv) / 2; }
      else { d = db * scale; along = (xm / pu + ym / pv) * Math.hypot(pu, pv) / 2; }
    }
    const dIn = Math.max(0, d);
    const pillow = puff * (1 - Math.exp(-dIn / (puff * 2.2)));
    const groove = pattern === 'pill' ? 1 - smooth(-0.6, 1.2, d) : 1 - smooth(0, 1.2, d);
    const sd = pattern === 'pill' ? Math.abs(d - (p.stitch_inset_mm ?? 2.6)) : d; // distance to the stitch line
    // stitch dashes running in the groove
    const ph = mod(along, stitchLen + stitchGap);
    const dash = smooth(0, 0.35, ph) * (1 - smooth(stitchLen - 0.35, stitchLen, ph));
    const st = dash * (1 - smooth(thread * 0.6, thread * 1.15, sd));
    const mott = fbm(u, v, 3, 3, 4, s + 900) * 0.08;
    let a = 0.84 * (1 + mott) * (1 - 0.1 * L.crev) * (1 - 0.3 * groove);
    a = lerp(a, 0.97, st * (p.thread_contrast ?? 0.85));
    let h = pillow + L.h * 0.8 - 0.25 * groove + 0.22 * st, hole = 0;
    if (p.perforated) {
      // staggered perforations, kept clear of the seams
      const pp = p.perf_pitch_mm ?? 4, hr = (p.perf_mm ?? 1) / 2;
      const nu2 = Math.round(tile[0] / pp), nv2 = 2 * Math.round(tile[1] / pp / 2), qu = tile[0] / nu2, qv = tile[1] / nv2;
      const rw = Math.floor(ym / qv), o2 = mod(rw, 2) ? 0.5 : 0;
      const hx = (Math.floor(xm / qu - o2) + 0.5 + o2) * qu, hy = (rw + 0.5) * qv;
      hole = (1 - smooth(hr * 0.8, hr * 1.1, Math.hypot(xm - hx, ym - hy))) * smooth(4.5, 5.5, d);
      a = lerp(a, 0.05, hole); h -= 0.5 * hole;
    }
    ctx.set(y * W + x, h, a, a, a, lerp(lerp(0.86 + 0.14 * L.crev, 0.92, st), 1, hole), 1, 1 - 0.85 * hole);
  }
};

GEN.weave = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const style = p.style ?? 'knit';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    const xm = u * tile[0], ym = v * tile[1];
    let h = 0, a = 0.82, r = 1;
    const fuzz = fbm(u, v, Math.round(tile[0] / 0.35), Math.round(tile[1] / 0.35), 2, s + 5);
    if (style === 'suede') {
      const nap = fbm(u, v, Math.round(tile[0] / 3), Math.round(tile[1] / 0.8), 3, s + 9);
      const blot = fbm(u, v, 4, 4, 3, s + 19);
      h = 0.02 * fuzz + 0.01 * nap;
      a = 0.8 * (1 + 0.12 * nap + 0.08 * blot + 0.06 * fuzz);
      r = 0.97 + 0.03 * fuzz;
    } else if (style === 'twill') {
      // 2/2 twill: thread pitch t, warp over weft where (i + j) mod 4 < 2
      const t = p.thread_mm ?? 0.55;
      const nu = Math.max(4, 4 * Math.round(tile[0] / t / 4)), nv = Math.max(4, 4 * Math.round(tile[1] / t / 4));
      const fx = u * nu, fy = v * nv, i = Math.floor(fx), j = Math.floor(fy);
      const warpTop = mod(i + j, 4) < 2;
      const lx = fx - i - 0.5, ly = fy - j - 0.5;
      const prof = warpTop ? Math.cos(lx * Math.PI) * (0.6 + 0.4 * Math.cos(ly * Math.PI)) : Math.cos(ly * Math.PI) * (0.6 + 0.4 * Math.cos(lx * Math.PI));
      const fib = warpTop ? Math.sin(ly * TAU * 3 + hash3(i, 0, s) * 6) : Math.sin(lx * TAU * 3 + hash3(0, j, s) * 6);
      h = 0.08 * prof + 0.01 * fib + 0.01 * fuzz;
      a = 0.84 * (0.82 + 0.18 * prof) * (warpTop ? 1 : 0.94) * (1 + 0.05 * fuzz);
      r = 0.9 + 0.1 * (1 - prof);
    } else {
      // jersey knit: vertical wales of V-shaped loops; each leg spans ~1.5 courses so loops interlock
      const cw = p.loop_w_mm ?? 1.1, rh = p.loop_h_mm ?? 0.8;
      const nu = Math.max(2, Math.round(tile[0] / cw)), nv = Math.max(2, Math.round(tile[1] / rh));
      const fx = u * nu, fy = v * nv, i = Math.floor(fx), j = Math.floor(fy);
      const lx = fx - i - 0.5;
      const side = lx < 0 ? -1 : 1;
      let leg = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const ly = fy - (j + dj) - 0.5;
        const ex = lx - side * 0.22 - side * ly * 0.32, ey = ly; // legs lean outward going up -> V
        const e = (ex / 0.17) ** 2 + (ey / 0.78) ** 2;
        if (e < 1) leg = Math.max(leg, (1 - e) * (dj === 0 ? 1 : 0.85));
      }
      const jit = hash3(mod(i, nu), mod(j, nv), s) - 0.5;
      h = 0.12 * Math.sqrt(leg) + 0.012 * fuzz;
      a = 0.84 * (0.62 + 0.38 * Math.sqrt(leg)) * (1 + 0.05 * jit + 0.05 * fuzz);
      r = 0.9 + 0.1 * (1 - leg);
    }
    ctx.set(y * W + x, h, a, a, a, r, 1);
  }
};

GEN.carpet = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const tuft = p.tuft_mm ?? 0.9, rowMm = p.row_mm ?? 2.4;
  const cu = Math.round(tile[0] / tuft), cv = Math.round(tile[1] / tuft);
  const nr = Math.round(tile[1] / rowMm);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    worley(u, v, cu, cv, tile[0] / cu, tile[1] / cv, s, W3, 1);
    const tip = 1 - Math.min(1, W3[0] / (tuft * 0.7));
    const tH = 0.6 + 0.4 * W3[2];
    const rows = 0.5 + 0.5 * Math.cos(v * nr * TAU);
    const fib = fbm(u, v, Math.round(tile[0] / 0.25), Math.round(tile[1] / 0.25), 2, s + 3);
    const shade = fbm(u, v, 3, 3, 3, s + 8);
    const h = 0.35 * tip * tH + 0.1 * rows + 0.03 * fib;
    const a = 0.82 * (0.6 + 0.4 * tip * tH) * (0.92 + 0.08 * rows) * (1 + 0.1 * shade + 0.05 * fib);
    ctx.set(y * W + x, h, a, a, a, 1, 1, 0.55 + 0.45 * Math.max(tip * tH, rows * 0.5));
  }
};

GEN.brushed = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  // streaks run along u; across-grain frequencies are tied to the pixel grid (no aliasing)
  const f1 = Math.round(H / 2), f2 = Math.round(H / 5), f3 = Math.round(H / 24);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    const l1 = pnoise(u * 6, v * f1, 6, f1, s);
    const l2 = pnoise(u * 3, v * f2, 3, f2, s + 1);
    const l3 = pnoise(u * 1, v * f3, 1, f3, s + 2);
    const swirl = fbm(u, v, 2, 2, 3, s + 40);
    const line = 0.45 * l1 + 0.35 * l2 + 0.5 * l3;
    const h = 0.004 * line;
    const a = 0.86 * (1 + 0.1 * line + 0.03 * swirl);
    ctx.set(y * W + x, h, a, a, a, 0.84 + 0.16 * clamp01(0.5 + line), 1, 1);
  }
};

GEN.knurled = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const pitch = p.pitch_mm ?? 1.0;
  const nu = Math.max(2, Math.round(tile[0] / pitch)), nv = Math.max(2, Math.round(tile[1] / pitch));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    const a1 = u * nu + v * nv, b1 = u * nu - v * nv;
    const ta = Math.abs(a1 - Math.round(a1)) * 2, tb = Math.abs(b1 - Math.round(b1)) * 2; // 0 at groove, 1 at mid
    const pyr = Math.min(ta, tb);
    const flat = smooth(0.82, 0.95, pyr); // tops of the diamonds are slightly flattened
    const wear = fbm(u, v, 4, 4, 3, s);
    const h = 0.18 * Math.min(pyr, 0.9);
    const alb = 0.62 + 0.3 * smooth(0.15, 0.9, pyr) + 0.08 * flat + 0.03 * wear;
    ctx.set(y * W + x, h, alb, alb, alb, 0.8 + 0.2 * (1 - pyr) - 0.08 * flat, 1);
  }
};

GEN.speaker_perf = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const holeR = (p.hole_mm ?? 0.9) / 2;
  const nu = p.cols, nv = p.rows; // hex lattice cols/rows per tile (rows even)
  const pu = tile[0] / nu, pv = tile[1] / nv;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    const xm = u * tile[0], ym = v * tile[1];
    const row = Math.floor(ym / pv);
    let best = 1e9;
    for (let r = row - 1; r <= row + 1; r++) {
      const off = mod(r, 2) ? 0.5 : 0, cy = (r + 0.5) * pv, col = Math.floor(xm / pu - off);
      for (let c = col - 1; c <= col + 1; c++) { const d = Math.hypot(xm - (c + 0.5 + off) * pu, ym - cy); if (d < best) best = d; }
    }
    const hole = 1 - smooth(holeR * 0.85, holeR * 1.05, best);
    const bevel = smooth(holeR, holeR * 1.35, best);
    const grain = fbm(u, v, 8, 8, 3, s);
    const a = lerp(0.84 * (1 + 0.04 * grain), 0.02, hole);
    ctx.set(y * W + x, -0.4 * hole - 0.03 * (1 - bevel) + 0.002 * grain, a, a, a, lerp(0.9 + 0.05 * grain, 1, hole), 1 - hole, 1 - 0.9 * hole);
  }
};

GEN.textured_plastic = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const cell = p.cell_mm ?? 0.28;
  const cu = Math.round(tile[0] / cell), cv = Math.round(tile[1] / cell);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    worley(u, v, cu, cv, tile[0] / cu, tile[1] / cv, s, W3);
    const dimple = Math.min(1, W3[0] / (cell * 0.6));
    const big = fbm(u, v, Math.round(tile[0] / 1.5), Math.round(tile[1] / 1.5), 2, s + 4);
    const h = 0.012 * dimple + 0.006 * big;
    const a = 0.85 * (1 + 0.04 * big + 0.02 * (W3[2] - 0.5));
    ctx.set(y * W + x, h, a, a, a, 0.9 + 0.1 * dimple, 1, 1);
  }
};

GEN.rubber_grain = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const cell = p.cell_mm ?? 0.45, ribs = p.rib_mm ?? 0;
  const cu = Math.round(tile[0] / cell), cv = Math.round(tile[1] / cell);
  const pu = Math.round(tile[0] / 2.5), pv = Math.round(tile[1] / 2.5);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    worley(u, v, cu, cv, tile[0] / cu, tile[1] / cv, s, W3);
    const grain = W3[1] - W3[0];
    const pit = (W3[2] > 0.93 ? 1 : 0) * (1 - smooth(0, cell * 0.35, W3[0]));
    worley(u, v, pu, pv, tile[0] / pu, tile[1] / pv, s + 3, W3b);
    const bloom = fbm(u, v, 3, 3, 3, s + 6);
    let h = 0.015 * smooth(0, cell * 0.5, grain) - 0.04 * pit + 0.004 * (W3b[2] - 0.5);
    if (ribs > 0) {
      const nr = Math.max(1, Math.round(tile[1] / ribs)), t = mod(v * nr, 1);
      h += 0.6 * smooth(0.25, 0.4, t) * (1 - smooth(0.6, 0.75, t));
    }
    const a = 0.84 * (1 + 0.08 * bloom) * (1 - 0.3 * pit);
    ctx.set(y * W + x, h, a, a, a, 0.92 + 0.08 * pit - 0.04 * bloom, 1);
  }
};

// Figured, open-pore wood. Grain (fibres) runs along u. Species presets: walnut (default) and ash.
GEN.wood_open_pore = (ctx) => {
  const { W, H, tile, p, s } = ctx;
  const ash = (p.species ?? 'walnut') === 'ash';
  const S = {
    rings: p.rings ?? (ash ? 20 : 26),          // growth rings across one tile (integer -> tileable)
    figure: p.figure ?? (ash ? 0.45 : 0.7),     // cathedral / flame strength (fraction of ring count)
    lateRGB: ash ? [0.74, 0.75, 0.77] : [0.66, 0.57, 0.5],
    poreRGB: ash ? [0.26, 0.27, 0.29] : [0.33, 0.26, 0.22],
    streakRGB: ash ? [0.9, 0.9, 0.92] : [0.8, 0.8, 0.86],
    hue: ash ? 0.015 : 0.07,
    poreCell: ash ? [3.2, 0.5] : [2.6, 0.42],   // pore cell (mm) along / across grain
    poreW: ash ? [0.09, 0.17] : [0.06, 0.11],   // pore half-width range (mm)
    earlyPores: ash ? 0.95 : 0.6, latePores: ash ? 0.12 : 0.3,
    earlyEnd: ash ? 0.26 : 0.38,
    ringContrast: ash ? 1.0 : 0.85,
  };
  const pxU = tile[0] / W, pxV = tile[1] / H;
  const N = S.rings, K = N * S.figure;
  const pcu = Math.round(tile[0] / S.poreCell[0]), pcv = Math.round(tile[1] / S.poreCell[1]);
  const pcx = tile[0] / pcu, pcy = tile[1] / pcv;
  const rcu = Math.round(tile[0] / 1.4), rcv = Math.round(tile[1] / 0.7), rcx = tile[0] / rcu, rcy = tile[1] / rcv;
  const minW = Math.max(pxV * 0.55, 0.03);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    // ring phase: integer N*v keeps it periodic; low-frequency periodic noise bends rings into cathedrals
    const P = fbm(u, v, 1, 1, 3, s) + 0.5 * fbm(u, v, 2, 1, 2, s + 10) + 0.25 * fbm(u, v, 1, 2, 2, s + 11);
    const jitter = 0.08 * fbm(u, v, 6, 20, 3, s + 20);
    // uneven ring widths: monotonic periodic warp of v (good and poor growth years)
    const vw = v + 0.035 * Math.sin(TAU * (v * 3 + 0.3)) * 0.5 + 0.02 * pnoise(v * 7, 0.5, 7, 1, s + 21);
    const phi = N * vw + K * P + jitter;
    const ringIdx = mod(Math.floor(phi), N), r = phi - Math.floor(phi);
    const rr = hash3(ringIdx, 0, s + 30);
    const lateStart = S.earlyEnd + 0.18 * rr;
    const late = smooth(lateStart - 0.06, lateStart + 0.22, r) * (1 - smooth(0.955, 1.0, r));
    const early = 1 - smooth(0.0, S.earlyEnd + 0.05, r);
    // pores: elongated streaks along the grain, denser in earlywood
    const xm = u * tile[0], ym = v * tile[1];
    const ci = Math.floor(xm / pcx), cj = Math.floor(ym / pcy);
    let pore = 0;
    const dens = lerp(S.latePores, S.earlyPores, early) * (0.85 + 0.3 * rr);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const wi = mod(ci + i, pcu), wj = mod(cj + j, pcv);
      if (hash3(wi, wj, s + 40) > dens) continue;
      const cx = (ci + i + hash3(wi, wj, s + 41)) * pcx, cy = (cj + j + hash3(wi, wj, s + 42)) * pcy;
      const hl = pcx * (0.35 + 0.65 * hash3(wi, wj, s + 43));
      let hw = lerp(S.poreW[0], S.poreW[1], hash3(wi, wj, s + 44)) * (ash ? lerp(0.6, 1.25, early) : lerp(0.75, 1.1, early));
      const dx = (xm - cx) / hl, dy0 = ym - cy;
      const wEff = Math.max(hw, minW), dy = dy0 / wEff;
      const d = dx * dx + dy * dy;
      if (d < 1) {
        const taper = 1 - dx * dx; // pores taper at their ends
        pore = Math.max(pore, (1 - smooth(0.25, 1, d)) * (hw / wEff) * (0.6 + 0.4 * taper));
      }
    }
    // medullary ray flecks: short, fine, slightly lighter and glossier
    let ray = 0;
    {
      const ri = Math.floor(xm / rcx), rj = Math.floor(ym / rcy);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const wi = mod(ri + i, rcu), wj = mod(rj + j, rcv);
        if (hash3(wi, wj, s + 50) > 0.22) continue;
        const cx = (ri + i + hash3(wi, wj, s + 51)) * rcx, cy = (rj + j + hash3(wi, wj, s + 52)) * rcy;
        const hl = 0.25 + 0.5 * hash3(wi, wj, s + 53), hw = Math.max(0.05, minW);
        const d = ((xm - cx) / hl) ** 2 + ((ym - cy) / hw) ** 2;
        if (d < 1) ray = Math.max(ray, 1 - d);
      }
    }
    // colour: ring tone, slow colour drift, mineral streaks, pores
    const drift = fbm(u, v, 2, 3, 4, s + 60);
    const warm = fbm(u, v, 1, 2, 3, s + 61);
    const streakN = fbm(u, v, 1, 9, 4, s + 62);
    const streak = smooth(0.12, 0.3, streakN) * 0.8;
    const ringTone = 1 - 0.1 * (rr - 0.5) * S.ringContrast;
    const fineFib = fbm(u, v, Math.round(tile[0] / 6), Math.round(tile[1] / 0.35), 2, s + 70);
    let cr = 0.86, cg = 0.86, cb = 0.86;
    const lt = late * S.ringContrast;
    cr *= lerp(1, S.lateRGB[0], lt); cg *= lerp(1, S.lateRGB[1], lt); cb *= lerp(1, S.lateRGB[2], lt);
    const band = fbm(u, v, 1, 2, 2, s + 63);
    const br = ringTone * (1 + 0.22 * drift + 0.18 * band + 0.05 * fineFib);
    cr *= br * (1 + S.hue * warm * 2); cg *= br * (1 + S.hue * warm * 0.6); cb *= br * (1 - S.hue * warm * 1.5);
    cr *= lerp(1, S.streakRGB[0], streak); cg *= lerp(1, S.streakRGB[1], streak); cb *= lerp(1, S.streakRGB[2], streak);
    const pz = Math.min(1, pore * 1.1);
    cr = lerp(cr, cr * S.poreRGB[0] / 0.86, pz); cg = lerp(cg, cg * S.poreRGB[1] / 0.86, pz); cb = lerp(cb, cb * S.poreRGB[2] / 0.86, pz);
    const rl = ray * 0.35;
    cr = lerp(cr, Math.min(1, cr * 1.18), rl); cg = lerp(cg, Math.min(1, cg * 1.16), rl); cb = lerp(cb, Math.min(1, cb * 1.12), rl);
    // relief: open pores are recessed, latewood stands very slightly proud after finishing
    const h = -0.05 * pz + 0.006 * late + 0.002 * fineFib + 0.003 * ray;
    const rough = lerp(0.82 + 0.04 * (1 - late) - 0.06 * ray, 1, pz);
    ctx.set(y * W + x, h, cr, cg, cb, rough, 1, 1 - 0.45 * pz);
  }
};

// ------------------------------------------------------------------ kind registry
// tile_mm: one texture tile in mm (u along the part's long axis, v across). res: [W, H] px.
// relief: normal-map exaggeration over physical slope. aoGain: cavity occlusion from height.
export const TEXTURE_KINDS = {
  wood_open_pore: { res: [2048, 1024], tile_mm: [480, 240], relief: 4, aoGain: 0, metal: false },
  leather_grain: { res: [512, 512], tile_mm: [40, 40], relief: 2.5, aoGain: 1.2 },
  leather_perforated: { res: [512, 512], tile_mm: [28, 28], relief: 1.6, aoGain: 2 },
  quilt_stitch: { res: [1024, 1024], tile_mm: [100, 100], relief: 1.2, aoGain: 0.6, uv_orient: 'horizontal' },
  weave: { res: [512, 512], tile_mm: [24, 24], relief: 1.5, aoGain: 3 },
  carpet: { res: [512, 512], tile_mm: [40, 40], relief: 1.2, aoGain: 1 },
  brushed: { res: [512, 512], tile_mm: [60, 60], relief: 2, aoGain: 0 },
  knurled: { res: [512, 512], tile_mm: [16, 16], relief: 1, aoGain: 2 },
  speaker_perf: { res: [512, 512], tile_mm: [25.6, 24.941], relief: 1, aoGain: 0, params: { cols: 16, rows: 18, hole_mm: 0.95 } },
  textured_plastic: { res: [512, 512], tile_mm: [24, 24], relief: 3, aoGain: 2 },
  rubber_grain: { res: [512, 512], tile_mm: [30, 30], relief: 3, aoGain: 2 },
};
export const KIND_ALIASES = { stitch: 'quilt_stitch', knit: 'weave', suede: 'weave', perforated_leather: 'leather_perforated', micro_perf: 'speaker_perf' };
export const resolveKind = (k) => KIND_ALIASES[k] ?? k;

/** Resolve a materials.json texture block (or variant) into a full, normalised recipe. */
export function textureRecipe(tex = {}) {
  const kind = resolveKind(tex.kind);
  const def = TEXTURE_KINDS[kind];
  if (!def) return null;
  const tile = Array.isArray(tex.tile_mm) ? tex.tile_mm.slice(0, 2) : typeof tex.tile_mm === 'number' ? [tex.tile_mm, tex.tile_mm] : def.tile_mm.slice();
  const res = Array.isArray(tex.resolution) ? tex.resolution.slice(0, 2) : typeof tex.resolution === 'number' ? [tex.resolution, tex.resolution] : def.res.slice();
  const params = { ...(def.params || {}), ...(tex.params || {}) };
  if (tex.kind === 'suede' && !params.style) params.style = 'suede';
  const seed = Number.isInteger(tex.seed) ? tex.seed : 1337;
  // uv_orient: 'long' = u follows the primitive's longest in-plane extent (grain, brushing); 'horizontal' = u is
  // the vehicle-horizontal axis of the projection plane (patterns that must stay level, e.g. quilting)
  const uv_orient = tex.uv_orient ?? def.uv_orient ?? 'long';
  return { kind, tile_mm: tile, res, params, seed, relief: tex.relief ?? def.relief, aoGain: def.aoGain, uv_orient };
}
export function recipeKey(r) {
  return createHash('sha1').update(JSON.stringify([TEXTURE_GENERATOR_VERSION, r.kind, r.tile_mm, r.res, r.params, r.seed, r.relief, r.aoGain])).digest('hex').slice(0, 16);
}

// ------------------------------------------------------------------ back end
function boxBlurWrap(src, W, H, r) {
  const tmp = new Float32Array(src.length), dst = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    let acc = 0; const row = y * W;
    for (let k = -r; k <= r; k++) acc += src[row + mod(k, W)];
    for (let x = 0; x < W; x++) { tmp[row + x] = acc / n; acc += src[row + mod(x + r + 1, W)] - src[row + mod(x - r, W)]; }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[mod(k, H) * W + x];
    for (let y = 0; y < H; y++) { dst[y * W + x] = acc / n; acc += tmp[mod(y + r + 1, H) * W + x] - tmp[mod(y - r, H) * W + x]; }
  }
  return dst;
}

/**
 * Generate a tileable texture set for a recipe (see textureRecipe).
 * @returns {{ width, height, baseColor: Uint8Array, normal: Uint8Array, orm: Uint8Array,
 *            stats: { albedoMean: number[3] (linear), roughMean, metalMean }, recipe }}
 */
export function generateTextureSet(recipe) {
  const [W, H] = recipe.res, N = W * H;
  const gen = GEN[recipe.kind];
  if (!gen) throw new Error(`textures: no generator for kind "${recipe.kind}"`);
  const h = new Float32Array(N), alb = new Float32Array(N * 3), rough = new Float32Array(N), metal = new Float32Array(N), ao = new Float32Array(N).fill(-1);
  const ctx = {
    W, H, tile: recipe.tile_mm, p: recipe.params, s: recipe.seed,
    set(i, hh, r, g, b, ro, me, a) { h[i] = hh; alb[i * 3] = r; alb[i * 3 + 1] = g; alb[i * 3 + 2] = b; rough[i] = ro; metal[i] = me; if (a !== undefined) ao[i] = a; },
  };
  gen(ctx);
  const pxU = recipe.tile_mm[0] / W, pxV = recipe.tile_mm[1] / H;
  // cavity AO from height where the generator gave none
  if (recipe.aoGain > 0) {
    const r = Math.max(2, Math.round(1.2 / Math.min(pxU, pxV)) >> 1);
    const b = boxBlurWrap(boxBlurWrap(h, W, H, r), W, H, r);
    for (let i = 0; i < N; i++) { const cav = Math.max(0, b[i] - h[i]) * recipe.aoGain * 10; const a = clamp01(1 - cav); ao[i] = ao[i] < 0 ? a : Math.min(ao[i], a); }
  }
  const baseColor = new Uint8Array(N * 4), normal = new Uint8Array(N * 4), orm = new Uint8Array(N * 4);
  const mean = [0, 0, 0]; let rMean = 0, mMean = 0;
  const k = recipe.relief;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const dx = (h[y * W + mod(x + 1, W)] - h[y * W + mod(x - 1, W)]) / (2 * pxU);
    const dy = (h[mod(y + 1, H) * W + x] - h[mod(y - 1, H) * W + x]) / (2 * pxV);
    // glTF normal maps: +X right (+u), +Y up in the image (toward row 0), so ny = +dh/drow
    let nx = -k * dx, ny = k * dy, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    normal[i * 4] = Math.round((nx * 0.5 + 0.5) * 255); normal[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255); normal[i * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255); normal[i * 4 + 3] = 255;
    for (let c = 0; c < 3; c++) { const a = clamp01(alb[i * 3 + c]); mean[c] += a; baseColor[i * 4 + c] = Math.round(linearToSrgb(a) * 255); }
    baseColor[i * 4 + 3] = 255;
    const ro = clamp01(rough[i]), me = clamp01(metal[i]);
    rMean += ro; mMean += me;
    orm[i * 4] = Math.round(clamp01(ao[i] < 0 ? 1 : ao[i]) * 255); orm[i * 4 + 1] = Math.round(ro * 255); orm[i * 4 + 2] = Math.round(me * 255); orm[i * 4 + 3] = 255;
  }
  return { width: W, height: H, baseColor, normal, orm, stats: { albedoMean: mean.map((m) => m / N), roughMean: rMean / N, metalMean: mMean / N }, recipe };
}

// ------------------------------------------------------------------ encoding / cache
export function encodePNG(rgba, width, height) {
  return PNG.sync.write({ width, height, data: Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength) }, { colorType: 2 });
}
export function decodePNG(buf) {
  const p = PNG.sync.read(buf);
  return { width: p.width, height: p.height, data: new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.byteLength) };
}
export function encodeJPEG(rgba, width, height, quality = 90) {
  return jpeg.encode({ data: Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height }, quality).data;
}

/**
 * Cached generation: PNGs + stats under tools/textures/cache/<key>_*.png (deterministic, safe to delete).
 * @returns {{ key, width, height, png: {baseColor, normal, orm}: Buffer, rgba: {...} | null, stats, recipe }}
 */
export function getTextureSet(recipe, { cacheDir = TEXTURE_CACHE_DIR, wantRGBA = false } = {}) {
  const key = `${recipe.kind}-${recipeKey(recipe)}`;
  const f = (m) => path.join(cacheDir, `${key}_${m}.png`), meta = path.join(cacheDir, `${key}.json`);
  if (fs.existsSync(meta) && ['basecolor', 'normal', 'orm'].every((m) => fs.existsSync(f(m)))) {
    const j = JSON.parse(fs.readFileSync(meta, 'utf8'));
    const png = { baseColor: fs.readFileSync(f('basecolor')), normal: fs.readFileSync(f('normal')), orm: fs.readFileSync(f('orm')) };
    const rgba = wantRGBA ? Object.fromEntries(Object.entries(png).map(([k2, b]) => [k2, decodePNG(b).data])) : null;
    return { key, width: j.width, height: j.height, png, rgba, stats: j.stats, recipe };
  }
  const t = generateTextureSet(recipe);
  const png = { baseColor: encodePNG(t.baseColor, t.width, t.height), normal: encodePNG(t.normal, t.width, t.height), orm: encodePNG(t.orm, t.width, t.height) };
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(f('basecolor'), png.baseColor); fs.writeFileSync(f('normal'), png.normal); fs.writeFileSync(f('orm'), png.orm);
  fs.writeFileSync(meta, JSON.stringify({ key, width: t.width, height: t.height, stats: t.stats, recipe }, null, 1));
  return { key, width: t.width, height: t.height, png, rgba: { baseColor: t.baseColor, normal: t.normal, orm: t.orm }, stats: t.stats, recipe };
}

/**
 * glTF factors so that factor * mean(texture) reproduces the material's pbr values.
 * Returns { baseColorFactor: [r,g,b,a] linear, roughnessFactor, metallicFactor, clamped: bool }.
 */
export function factorsFor(pbr = {}, stats) {
  const lin = hexToLinear(pbr.baseColor || '#888888');
  let clamped = false;
  const bc = lin.map((c, i) => { const f = c / Math.max(1e-4, stats.albedoMean[i]); if (f > 1) clamped = true; return Math.min(1, f); });
  const rf = (pbr.roughness ?? 0.5) / Math.max(1e-4, stats.roughMean);
  const mf = (pbr.metalness ?? 0) / Math.max(1e-4, stats.metalMean);
  if (rf > 1 || mf > 1) clamped = true;
  return { baseColorFactor: [...bc, pbr.opacity ?? 1], roughnessFactor: Math.min(1, rf), metallicFactor: Math.min(1, mf), clamped };
}
