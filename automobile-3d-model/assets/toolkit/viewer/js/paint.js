// Paint finishes, colour validation and procedural textures (flake / grain).
import * as THREE from 'three';

export const FINISH_ORDER = ['matte', 'satin', 'gloss', 'metallic', 'pearlescent', 'candy', 'iridescent'];

// Fallback finish table (section 6). paints.json overrides these per model.
export const DEFAULT_FINISHES = {
  matte: { label: 'Matte', metalness: 0.0, roughness: 0.85, clearcoat: 0.0, clearcoatRoughness: 0.0, sheen: 0.0 },
  satin: { label: 'Satin', metalness: 0.0, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.35 },
  gloss: { label: 'Gloss', metalness: 0.0, roughness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.03 },
  metallic: { label: 'Metallic', metalness: 0.85, roughness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.03, flake: { scale: 0.6, strength: 0.4 } },
  pearlescent: { label: 'Pearlescent', metalness: 0.3, roughness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.03, sheen: 1.0, sheenRoughness: 0.3, sheenColorMode: 'tint_shift', iridescence: 0.25, iridescenceIOR: 1.3, iridescenceThicknessRange: [150, 400] },
  candy: { label: 'Candy', metalness: 0.9, roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.02, baseColorMode: 'saturate_dark' },
  iridescent: { label: 'Iridescent', metalness: 0.6, roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.03, iridescence: 1.0, iridescenceIOR: 1.6, iridescenceThicknessRange: [100, 800] },
};

// Fine-tuning parameters a caller may override through setPaint({params}).
export const OVERRIDABLE = {
  metalness: [0, 1], roughness: [0, 1], clearcoat: [0, 1], clearcoatRoughness: [0, 1],
  sheen: [0, 1], iridescence: [0, 1], flakeStrength: [0, 2], flakeScale: [0.05, 5],
};

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Validates a colour string and returns canonical '#rrggbb'. Throws on anything else. */
export function normalizeColor(value) {
  if (typeof value !== 'string' || !HEX.test(value.trim())) {
    throw new TypeError(`Invalid colour ${JSON.stringify(value)}: expected a hex colour like "#1f6f5c"`);
  }
  let h = value.trim().replace('#', '').toLowerCase();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return `#${h}`;
}

// Deterministic PRNG so captures are reproducible.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

/**
 * Metallic flake normal map: a grid of tiny facets, each tilted in a random
 * direction. Encoded as a tangent-space normal map (RGB = n * 0.5 + 0.5).
 * No mipmaps, so the facets alias into sparkle the way real flake does.
 */
export function makeFlakeNormalMap({ size = 256, cell = 2, seed = 1337 } = {}) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rnd = mulberry32(seed);
  const cells = size / cell;
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      // Most flakes lie nearly flat; a few are steep (they catch the light).
      const tilt = Math.pow(rnd(), 2.2) * 0.55;
      const ang = rnd() * Math.PI * 2;
      const nx = Math.cos(ang) * tilt;
      const ny = Math.sin(ang) * tilt;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const r = Math.round((nx * 0.5 + 0.5) * 255);
      const g = Math.round((ny * 0.5 + 0.5) * 255);
      const b = Math.round((nz * 0.5 + 0.5) * 255);
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const i = ((cy * cell + y) * size + (cx * cell + x)) * 4;
          img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.name = 'procedural-flake';
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.channel = 1; // uses the box-projected `uv1` the viewer generates (metres)
  tex.userData.cellsAcross = cells;
  return tex;
}

/** Small procedural normal maps for library materials (leather grain, knit weave, brushed). */
export function makeSurfaceNormalMap(kind, seed = 7) {
  const size = 128;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rnd = mulberry32(seed);
  const h = new Float32Array(size * size);
  if (kind === 'weave') {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = Math.sin((x / size) * Math.PI * 32), v = Math.sin((y / size) * Math.PI * 32);
      h[y * size + x] = ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? u : v) * 0.5 + 0.5;
    }
  } else if (kind === 'brushed') {
    for (let y = 0; y < size; y++) { const r = rnd(); for (let x = 0; x < size; x++) h[y * size + x] = r * 0.7 + rnd() * 0.3; }
  } else { // leather_grain / rubber_grain / default: cellular bumps
    const pts = Array.from({ length: 90 }, () => [rnd() * size, rnd() * size]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let d = 1e9;
      for (const [px, py] of pts) {
        let dx = Math.abs(x - px), dy = Math.abs(y - py);
        dx = Math.min(dx, size - dx); dy = Math.min(dy, size - dy);
        d = Math.min(d, dx * dx + dy * dy);
      }
      h[y * size + x] = Math.min(1, Math.sqrt(d) / 9);
    }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hx = h[y * size + ((x + 1) % size)] - h[y * size + ((x - 1 + size) % size)];
    const hy = h[((y + 1) % size) * size + x] - h[((y - 1 + size) % size) * size + x];
    const n = new THREE.Vector3(-hx * 2, -hy * 2, 1).normalize();
    const i = (y * size + x) * 4;
    img.data[i] = (n.x * 0.5 + 0.5) * 255; img.data[i + 1] = (n.y * 0.5 + 0.5) * 255; img.data[i + 2] = (n.z * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.name = `procedural-${kind}`;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.channel = 1;
  return tex;
}

// Visual gain applied to the physical flake size from paints.json so flakes
// read at typical viewing distance (0.6 mm flakes are sub-pixel otherwise).
export const FLAKE_VISUAL_GAIN = 2.5;

/** Resolves finish + overrides into the full parameter set used by applyPaint. */
export function resolveFinish(finishes, finish, overrides = {}) {
  const f = finishes[finish];
  if (!f) throw new Error(`Unknown finish "${finish}". Expected one of: ${Object.keys(finishes).join(', ')}`);
  const p = { ...f };
  if (f.flake) {
    p.flakeScale = f.flake.scale;
    p.flakeStrength = f.flake.strength;
  } else {
    p.flakeScale = 0.6;
    p.flakeStrength = 0;
  }
  delete p.flake;
  delete p.label;
  for (const [k, v] of Object.entries(overrides)) p[k] = v;
  return p;
}

/** Applies a colour + resolved finish to a MeshPhysicalMaterial (in place). */
export function applyPaint(mat, color, params, flakeTexture) {
  const c = new THREE.Color(color);
  if (params.baseColorMode === 'saturate_dark') {
    // Candy: deep, saturated base under a thick clear coat.
    const hsl = {}; c.getHSL(hsl);
    c.setHSL(hsl.h, Math.min(1, hsl.s * 1.25 + 0.2), Math.max(0.04, hsl.l * 0.6));
  }
  mat.color.copy(c);
  mat.metalness = params.metalness ?? 0;
  mat.roughness = params.roughness ?? 0.5;
  mat.clearcoat = params.clearcoat ?? 0;
  mat.clearcoatRoughness = params.clearcoatRoughness ?? 0;
  mat.sheen = params.sheen ?? 0;
  mat.sheenRoughness = params.sheenRoughness ?? 0.5;
  if (params.sheenColorMode === 'tint_shift') {
    // Pearl: sheen tinted towards a hue-shifted, lighter version of the base.
    const hsl = {}; new THREE.Color(color).getHSL(hsl);
    mat.sheenColor.setHSL((hsl.h + 0.94) % 1, Math.min(1, hsl.s * 0.55 + 0.15), Math.min(0.7, Math.max(0.4, hsl.l + 0.15)));
  } else {
    mat.sheenColor.set(0xffffff);
  }
  mat.iridescence = params.iridescence ?? 0;
  mat.iridescenceIOR = params.iridescenceIOR ?? 1.3;
  const range = params.iridescenceThicknessRange || [100, 400];
  mat.iridescenceThicknessRange = [range[0], range[1]];
  const wantFlake = (params.flakeStrength ?? 0) > 0 && flakeTexture;
  const hadMap = !!mat.normalMap;
  if (wantFlake) {
    mat.normalMap = flakeTexture;
    mat.normalScale.set(params.flakeStrength, params.flakeStrength);
    const cellM = (params.flakeScale * FLAKE_VISUAL_GAIN) / 1000;
    const tile = flakeTexture.userData.cellsAcross * cellM;
    flakeTexture.repeat.set(1 / tile, 1 / tile);
  } else {
    mat.normalMap = null;
  }
  if (hadMap !== !!mat.normalMap) mat.needsUpdate = true;
}

/** Box-projected UVs in metres, written to `uv1` (leaves pipeline `uv` alone). */
export function ensureBoxUV1(geometry) {
  if (geometry.attributes.uv1) return;
  const pos = geometry.attributes.position;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const nor = geometry.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ax >= ay && ax >= az) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
    else if (ay >= az) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
}
