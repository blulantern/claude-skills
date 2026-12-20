// VehicleViewer: three.js viewer for spec-driven vehicle GLBs.
// Public API documented in viewer/README.md. The UI (ui.js) uses only this API.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  DEFAULT_FINISHES, FINISH_ORDER, OVERRIDABLE, normalizeColor, makeFlakeNormalMap, makeSurfaceNormalMap,
  resolveFinish, applyPaint, ensureBoxUV1,
} from './paint.js';
import { ENVIRONMENTS, buildEnvironment } from './environments.js';
import { compileAssembly, locate, easeOutCubic, STAGE_GAP_S } from './assembly.js';

export const ASSEMBLY_GROUPS = {
  frame: 'FRAME', body_in_white: 'BODY_IN_WHITE', interior: 'INTERIOR', closures: 'CLOSURES',
  exterior_body: 'EXTERIOR_BODY', exterior_trim: 'EXTERIOR_TRIM', glass_and_lighting: 'GLASS_LIGHTING', wheels_tires: 'WHEELS_TIRES',
};
const GROUP_TO_ASSEMBLY = Object.fromEntries(Object.entries(ASSEMBLY_GROUPS).map(([k, v]) => [v, k]));
const ASSEMBLY_NAMES = {
  frame: 'Frame / chassis', body_in_white: 'Body in white', interior: 'Interior', closures: 'Closures',
  exterior_body: 'Exterior body', exterior_trim: 'Exterior trim', glass_and_lighting: 'Glass & lighting', wheels_tires: 'Wheels & tyres',
};
const STRUCTURAL_ASSEMBLIES = new Set(['frame', 'body_in_white']);
const XRAY_ASSEMBLIES = new Set(['exterior_body', 'closures']);
const DEFAULT_EXPLODE = {
  frame: [0, -700, 0], body_in_white: [0, 0, 0], interior: [0, 450, 0], closures: [0, 1200, 0],
  exterior_body: [0, 1200, 0], exterior_trim: [0, 1200, 0], glass_and_lighting: [0, 1200, 0], wheels_tires: [0, -250, 0],
};
export const MATERIAL_ZONES = {
  seats: { label: 'Seats', materials: ['mat-leather-black', 'mat-leather-sand', 'mat-fabric-knit'] },
  interior_trim: { label: 'Interior trim', materials: ['mat-trim-anodized-dark', 'mat-wood-open-pore', 'mat-trim-brushed-aluminum', 'mat-trim-satin-metal'], assembly: 'interior' },
};
export const CAMERA_VIEWS = ['front', 'rear', 'left', 'right', 'top', 'front-3q', 'rear-3q', 'interior-driver', 'interior-rear'];
const CAMERA_ALIASES = { side: 'left', 'three-quarter': 'front-3q', interior: 'interior-driver', 'front-three-quarter': 'front-3q', 'rear-three-quarter': 'rear-3q' };
export const ORTHO_VIEWS = new Set(['front', 'rear', 'left', 'right', 'top']);
export const EVENTS = ['loaded', 'partClick', 'paintChange', 'materialChange', 'visibilityChange', 'explodeChange', 'openChange',
  'structureViewChange', 'xrayChange', 'cameraChange', 'environmentChange', 'exposureChange', 'lightsChange', 'sceneChange', 'bloomChange', 'variantChange',
  'assemblyStep', 'assemblyComplete', 'assemblyChange', 'focusChange',
  'progress', 'error', 'change'];
// Not forwarded to 'change' (per-frame or non-state events).
const NO_CHANGE_EVENTS = ['change', 'progress', 'partClick', 'error', 'loaded', 'assemblyChange', 'focusChange'];
const ASSEMBLY_HIGHLIGHT = 0xf2b33d; // emissive pulse on parts in flight (theme accent)
const PLAY_SPEED_MAX = 16;
// Lamp functions (materials.json `lamp.function`, mesh extras `lampFunction`). Display names come from
// materials.json `lamp_functions`; these are the fallbacks.
export const LAMP_FUNCTIONS = {
  drl: 'Daytime running lights', grille_glow: 'Kidney grille glow', low_beam: 'Headlamps (low beam)', turn: 'Turn signals', fog: 'Auxiliary / fog lamps',
  tail: 'Tail / position lamps', brake: 'Brake lamps', reverse: 'Reverse lamps',
};
export const TURN_MODES = ['off', 'left', 'right', 'hazard'];
export const SCENES = ['day', 'night'];
const LAMP_SIDES = ['left', 'right', 'center'];
export const LIGHT_SEQUENCES = ['welcome'];
// Functions the master switch turns on (plus low_beam when headlights is true) and the welcome sequence plays.
// grille_glow is the illuminated grille contour (BMW "Iconic Glow"): it lights with the DRL / position lights.
const MASTER_FUNCTIONS = ['drl', 'grille_glow', 'tail'];
const WELCOME_FUNCTIONS = new Set(['drl', 'grille_glow', 'tail']);
// Lamp behaviour. Levels scale an emitter's full emissive intensity, min(lamp.on_intensity, cap).
const LAMP = {
  blinkHz: 1.5, rise: 0.04, hold: 0.55, fall: 0.2, // blink wave as fractions of the period: fast on, ~60/40 duty, slow off
  drlPosition: 0.35, // DRL ring + light bar while the headlamps are on ("position" level)
  drlSignalDim: 0.2, // DRL on the signalling side is scaled by this while the turn signal runs
  brakeOverTail: 2.75, // tail emitters are limited to brake / 2.75 so brake reads clearly brighter
  cap: { turn: 2, tail: 2, brake: 2.4, low_beam: 2.5 }, capDefault: 4, // keeps amber/red hue under ACES, limits bloom
  lensGlow: 0.1, // lens emissive = lit emitter emissive * lensGlow
  // m: sources sit this far BEHIND the emitting surface (inside the lamp). In front of it, the glossy lens catches a
  // pinpoint specular hotspot (three.js clamps attenuation at 0.1 m); behind it, lens and emitter face away from the light.
  inset: 0.015,
  maxSources: 24, minEmitter: 0.012, // m: emitters with a smaller bbox diagonal get no light source
  stripSpacing: 0.35, maxStripSamples: 5,
};
// Default source parameters per function (candela, m, deg). spec.lamp_sources entries with the same function (+side)
// override intensity, color, angle_deg, penumbra and distance_m. Position and aim always come from the emitter geometry.
const SOURCE_DEFAULTS = {
  low_beam: { role: 'beam', intensity: 180, distance: 45, angle: 24, penumbra: 0.55, color: '#fff4e2', aim: 'forward', down: 7 },
  fog: { role: 'beam', intensity: 50, distance: 16, angle: 55, penumbra: 0.9, color: '#ffffff', aim: 'forward-out', down: 10 },
  reverse: { role: 'beam', intensity: 40, distance: 12, angle: 60, penumbra: 0.85, color: '#ffffff', aim: 'back', down: 15 },
  drl: { role: 'glow', intensity: 0.6, color: '#eef4ff' },
  grille_glow: { role: 'glow', intensity: 0.5, color: '#f4f7ff' },
  tail: { role: 'glow', intensity: 1.5, color: '#ff1a1a' },
  brake: { role: 'glow', intensity: 4.2, color: '#ff2020' },
  turn: { role: 'glow', intensity: 2.5, color: '#ff8a10' },
};
// Glow sources: a wide spot (half-angle 65 deg) along the emitter's facing, so light only leaves the lamp's front
// hemisphere (no leak into the bed or through the body), dipped slightly toward the ground.
const GLOW = { angle: 65, penumbra: 0.7, distance: 2.2, down: 5, stripFactor: 0.7 };
// grilleSweep: the grille contour sweeps on first (centre outward across every grille emitter, all sides), before the DRL bar.
const WELCOME = { sweep: 800, grilleSweep: 500, sidesIn: [550, 850], hold: 1300, end: 1800 };
// Night scene: environment, background and key light are scaled down so lamps read; a matte ground receives lamp light.
const NIGHT = { environment: 0.1, background: '#05070a', backgroundIntensity: 0.05, keyLight: 0.03, ground: '#3a3c40' };
const BLOOM = { strength: 0.32, radius: 0.25, threshold: 1.1 };
const BLOOM_NIGHT = { strength: 0.45, radius: 0.3, threshold: 0.35 };
const ID_RE = /^[a-z0-9-]+$/;

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function assert(cond, msg, Err = Error) { if (!cond) throw new Err(msg); }
function checkUnit(v, name) {
  assert(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1, `${name} must be a number in [0, 1], got ${JSON.stringify(v)}`, RangeError);
}
function isAncestor(a, b) { for (let n = b; n; n = n.parent) if (n === a) return true; return false; }
/** spec part `catalog` -> { refs: [{ part_number, name, category, slug, diagram }], note } (always well-formed). */
function normCatalog(c) {
  const refs = (Array.isArray(c?.refs) ? c.refs : []).filter((r) => r && typeof r === 'object').map((r) => ({
    part_number: typeof r.part_number === 'string' ? r.part_number : r.part_number != null ? String(r.part_number) : null,
    name: r.name ?? null, category: r.category ?? null, slug: r.slug ?? null, diagram: Number.isFinite(r.diagram) ? r.diagram : null,
  }));
  return { refs, note: typeof c?.note === 'string' ? c.note : '' };
}
/** Strips separators so "190 421 12 00", "190-421-12-00" and "A1904211200" compare equal. */
export const normPartNumber = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^A(?=\d{9,})/, '');
function normProvenance(p) {
  if (!p) return { type: 'unknown', source_ref: null };
  if (typeof p === 'string') return { type: p, source_ref: null };
  return { type: p.geometry || p.type || 'unknown', source_ref: p.source_ref ?? null, confidence: p.confidence };
}

/**
 * Per-preset finish tuning from paints.json (`preset.params`, e.g. a matte metallic with flake): only OVERRIDABLE keys
 * inside their ranges are used, so a malformed entry can never break painting. Presets without params get {}.
 */
function presetParams(preset) {
  const out = {};
  for (const [k, v] of Object.entries(preset?.params ?? {})) {
    const r = OVERRIDABLE[k];
    if (r && typeof v === 'number' && Number.isFinite(v) && v >= r[0] && v <= r[1]) out[k] = v;
  }
  return out;
}

export class VehicleViewer {
  /**
   * @param {HTMLCanvasElement|HTMLElement} target canvas, or container to create one in
   * @param {object} opts { model, registryUrl, environment, capture, preserveDrawingBuffer }
   */
  static async create(target, opts = {}) {
    const v = new VehicleViewer(target, opts);
    await v._init();
    if (typeof window !== 'undefined') window.vehicleViewer = v;
    if (opts.model) await v.loadModel(opts.model);
    return v;
  }

  constructor(target, opts = {}) {
    assert(target && (target instanceof HTMLElement), 'VehicleViewer.create: first argument must be a canvas or container element', TypeError);
    if (target instanceof HTMLCanvasElement) { this.canvas = target; this.container = target.parentElement; }
    else {
      this.container = target;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'vv-canvas';
      target.appendChild(this.canvas);
    }
    this.opts = { registryUrl: '/models/registry.json', environment: 'studio', capture: false, ...opts };
    this.registryUrl = new URL(this.opts.registryUrl, location.href).href;
    this._listeners = new Map(EVENTS.map((e) => [e, new Set()]));
    this._anims = new Set();
    this._frameScheduled = false;
    this.model = null;
    // Lamp state lives on the viewer (not the model) so it survives loadModel().
    this._lights = { master: false, functions: Object.fromEntries(Object.keys(LAMP_FUNCTIONS).map((f) => [f, false])), turnSignal: 'off', headlights: true };
    this._blink = { start: 0, steady: false };
    this._welcome = null;
    this._lampTimer = null;
    this._sceneMode = 'day';
    this._bloom = false; // effective bloom
    this._bloomExplicit = null; // setBloom() value; null = automatic (on at night)
    this._composer = null;
  }

  // ------------------------------------------------------------------ setup
  async _init() {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.perspCamera = new THREE.PerspectiveCamera(35, 1, 0.02, 200);
    this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 200);
    this.camera = this.perspCamera;
    this.perspCamera.position.set(-6, 3, 7);

    this.controls = new OrbitControls(this.perspCamera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => { this._cameraView = null; this.scene.environmentRotation.set(0, 0, 0); this.requestRender(); });
    this.controls.addEventListener('end', () => this._emit('cameraChange', { view: null, user: true }));

    // Lights: environment does most of the work; a key light casts the ground shadow.
    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    this.keyLight.position.set(3, 8, 4);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.radius = 4;
    this.scene.add(this.keyLight, this.keyLight.target);

    // Ground: shadow catcher + soft contact shadow.
    this.ground = new THREE.Group();
    this.ground.name = '__ground';
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.32 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.receiveShadow = true;
    catcher.name = '__shadowCatcher';
    const cc = document.createElement('canvas'); cc.width = cc.height = 128;
    const g = cc.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.55, 'rgba(0,0,0,0.3)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    const contactTex = new THREE.CanvasTexture(cc);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, toneMapped: false }));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.002;
    contact.name = '__contactShadow';
    contact.renderOrder = -1;
    // Night ground: a matte surface that receives lamp light (the shadow catcher is invisible except for shadows).
    const nightGround = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), new THREE.MeshStandardMaterial({ name: '__nightGround', color: new THREE.Color(NIGHT.ground), roughness: 0.92, metalness: 0 }));
    nightGround.rotation.x = -Math.PI / 2;
    nightGround.receiveShadow = true;
    nightGround.visible = false;
    nightGround.name = '__nightGround';
    this.ground.add(catcher, contact, nightGround);
    this._catcher = catcher; this._contact = contact; this._nightGround = nightGround;
    this.scene.add(this.ground);

    this.modelRoot = new THREE.Group();
    this.modelRoot.name = '__model';
    this.scene.add(this.modelRoot);

    // Selection highlight
    this._selectionBox = new THREE.Box3Helper(new THREE.Box3(), 0xffb020);
    this._selectionBox.visible = false;
    this._selectionBox.name = '__selection';
    this.scene.add(this._selectionBox);

    this._flakeTexture = makeFlakeNormalMap();
    this._ghostMaterial = new THREE.MeshStandardMaterial({ name: '__ghost', color: 0x9aa4b0, transparent: true, opacity: 0.07, depthWrite: false, roughness: 0.6 });

    const draco = new DRACOLoader().setDecoderPath('/node_modules/three/examples/jsm/libs/draco/gltf/');
    this.loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);

    this._exposure = 1;
    this._envName = null;
    await this.setEnvironment(this.opts.environment);

    this._resize = () => this._onResize();
    this._resizeObserver = new ResizeObserver(this._resize);
    this._resizeObserver.observe(this.container || this.canvas);
    window.addEventListener('resize', this._resize);
    this._onResize();
    this._installPicking();
  }

  // ------------------------------------------------------------------ events
  /** Subscribe to an event. Returns an unsubscribe function. */
  on(event, fn) {
    assert(this._listeners.has(event), `Unknown event "${event}". Expected one of: ${EVENTS.join(', ')}`);
    assert(typeof fn === 'function', 'on(event, fn): fn must be a function', TypeError);
    this._listeners.get(event).add(fn);
    return () => this.off(event, fn);
  }
  off(event, fn) { this._listeners.get(event)?.delete(fn); }
  _emit(event, payload) {
    for (const fn of this._listeners.get(event) || []) {
      try { fn(payload); } catch (e) { console.error(`vehicleViewer "${event}" listener failed:`, e); }
    }
    if (!NO_CHANGE_EVENTS.includes(event)) {
      for (const fn of this._listeners.get('change')) { try { fn({ type: event, ...payload }); } catch (e) { console.error(e); } }
    }
  }

  // ------------------------------------------------------------------ rendering
  /** Schedules a single frame (render-on-demand). */
  requestRender() {
    if (this._frameScheduled) return;
    this._frameScheduled = true;
    requestAnimationFrame((t) => this._frame(t));
  }
  _frame(now) {
    this._frameScheduled = false;
    let more = false;
    // autoRotate turns by a fixed angle per update unless given the frame time: pass it (capped) so the turntable speed
    // does not depend on the display refresh rate or on how slowly the machine renders
    const dt = this.controls.autoRotate && this._lastFrameT ? Math.min(0.1, (now - this._lastFrameT) / 1000) : null;
    this._lastFrameT = this.controls.autoRotate ? now : null;
    if (this.camera === this.perspCamera || this.controls.object === this.camera) more = this.controls.update(dt) || more;
    for (const a of [...this._anims]) {
      const k = Math.min(1, (now - a.start) / a.duration);
      a.step(easeInOut(Math.max(0, k)));
      if (k >= 1) { this._anims.delete(a); a.done(); } else more = true;
    }
    if (this._lampDynamic()) more = this._lampFrame(performance.now()) || more;
    if (this.model?.asm?.playing) more = this._assemblyFrame(performance.now()) || more;
    if (this.controls.autoRotate) more = true;
    this._draw();
    this._frames = (this._frames || 0) + 1;
    if (more) this.requestRender();
  }
  _animate(duration, step) {
    return new Promise((resolve) => {
      const a = { start: performance.now(), duration, step, done: resolve };
      this._anims.add(a);
      this.requestRender();
    });
  }
  /**
   * setAutoRotate(on, { speed = 0.5 }): slow turntable orbit round the car (OrbitControls autoRotate; speed 2 is one turn
   * per 30 s, so the default 0.5 is one turn per 2 minutes). Rendering stays continuous only while it is on.
   */
  setAutoRotate(on, { speed = 0.5 } = {}) {
    assert(typeof speed === 'number' && Number.isFinite(speed), 'setAutoRotate: speed must be a finite number', TypeError);
    this.controls.autoRotate = !!on;
    this.controls.autoRotateSpeed = speed;
    this.requestRender();
    return this.controls.autoRotate;
  }
  /** Compiles shaders and renders synchronously. Resolves when the frame is on the canvas. */
  async renderNow() {
    // compileAsync warns without KHR_parallel_shader_compile (e.g. SwiftShader); fall back to sync compile.
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) await this.renderer.compileAsync(this.scene, this.camera);
    else this.renderer.compile(this.scene, this.camera);
    this.controls.update();
    this._draw();
  }
  /** Draws one frame: through the bloom composer when bloom is on, otherwise straight to the canvas. */
  _draw() {
    if (this._bloom && this._composer) {
      this._renderPass.camera = this.camera;
      this._composer.render();
    } else this.renderer.render(this.scene, this.camera);
  }
  _onResize() {
    const el = this.container || this.canvas;
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    this.renderer.setSize(w, h, false);
    this._sizeComposer(w, h, this.renderer.getPixelRatio());
    this._updateProjection(w / h);
    this.requestRender();
  }
  _sizeComposer(w, h, pr) {
    if (!this._composer) return;
    this._composer.setPixelRatio(pr);
    this._composer.setSize(w, h);
  }
  _updateProjection(aspect) {
    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();
    const o = this.orthoCamera;
    const halfH = o.userData.halfH || 3;
    o.left = -halfH * aspect; o.right = halfH * aspect; o.top = halfH; o.bottom = -halfH;
    o.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ loading
  async _fetchJSON(url, optional = false) {
    const res = await fetch(url);
    if (!res.ok) {
      if (optional) return null;
      throw new Error(`Failed to load ${url}: HTTP ${res.status}`);
    }
    return res.json();
  }

  /** Lists registry models. */
  async listModels() {
    const reg = await this._fetchJSON(this.registryUrl);
    return (reg.models || []).map((m) => ({ id: m.id, name: m.name, status: m.status }));
  }

  /** Loads a model by registry id (replaces the current one). */
  async loadModel(id) {
    assert(typeof id === 'string' && ID_RE.test(id), `loadModel: invalid model id ${JSON.stringify(id)} (expected ${ID_RE})`, TypeError);
    try {
      this._emit('progress', { phase: 'registry', progress: 0 });
      const registry = await this._fetchJSON(this.registryUrl);
      const entry = (registry.models || []).find((m) => m.id === id);
      if (!entry) throw new Error(`Unknown model "${id}" (not in ${this.registryUrl})`);
      const base = new URL(this.registryUrl);
      // prefer the optimised .min.glb written by `cli export` (registry glb_min) unless opts.glb === 'full'
      const glbRel = (this.opts.glb !== 'full' && entry.glb_min) || entry.glb || `${id}/build/${id}.glb`;
      const glbUrl = new URL(glbRel, base).href;
      const specUrl = new URL(entry.spec || `${id}/spec.json`, base).href;
      const spec = await this._fetchJSON(specUrl, true);
      const materialsLib = await this._fetchJSON(new URL(spec?.materials_ref || 'materials.json', specUrl).href, true);
      const paintsLib = await this._fetchJSON(new URL(spec?.paints_ref || 'paints.json', specUrl).href, true);
      // id + outline (side-view silhouette, tools/inspect/side-outline.mjs) let pages draw a per-model loading graphic
      const ev = { id, name: entry.name || id, outline: entry.outline ? new URL(entry.outline, base).href : null };
      // download the GLB ourselves and count the bytes as they arrive, so progress = bytes received / file size exactly.
      // The size comes from Content-Length when the response is not content-encoded (a compressed transfer's length is
      // not the file size), else from the registry (glb_bytes / glb_min_bytes); unknown -> total null (pages show MB).
      // stage 'download' while bytes arrive, then 'prepare' (parse, decode, materials) until phase 'done'.
      const regBytes = (glbRel === entry.glb_min ? entry.glb_min_bytes : entry.glb_bytes) || null;
      performance.mark(`vv:${id}:start`);
      this._emit('progress', { phase: 'model', stage: 'download', progress: 0, loaded: 0, total: regBytes, ...ev });
      const res = await fetch(glbUrl);
      if (!res.ok) throw new Error(`Failed to load ${glbUrl}: HTTP ${res.status}`);
      const hdr = Number(res.headers.get('content-length')) || 0;
      const total = (!res.headers.get('content-encoding') && hdr) || regBytes;
      let buf;
      if (res.body?.getReader) {
        const reader = res.body.getReader(), chunks = []; let loaded = 0, lastEmit = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value); loaded += value.byteLength;
          const now = performance.now();
          if (now - lastEmit > 60) { lastEmit = now; this._emit('progress', { phase: 'model', stage: 'download', progress: total ? Math.min(1, loaded / total) : 0, loaded, total, ...ev }); }
        }
        const all = new Uint8Array(loaded); let o = 0; for (const c of chunks) { all.set(c, o); o += c.byteLength; }
        buf = all.buffer;
      } else buf = await res.arrayBuffer();
      this._emit('progress', { phase: 'model', stage: 'prepare', progress: 1, loaded: buf.byteLength, total: total || buf.byteLength, ...ev });
      // load timing (User Timing marks, readable with performance.getEntriesByType('measure')): download / parse / setup / first render
      const mark = (n) => performance.mark(`vv:${id}:${n}`);
      mark('downloaded');
      const gltf = await this.loader.parseAsync(buf, glbUrl.slice(0, glbUrl.lastIndexOf('/') + 1));
      mark('parsed');
      this._unload();
      this._setup(id, entry, gltf, spec, materialsLib, paintsLib, specUrl);
      this.setCamera('front-3q', { animate: false });
      mark('setup');
      await this.renderNow();
      mark('rendered');
      try {
        for (const [n, a, b] of [['parse', 'downloaded', 'parsed'], ['setup', 'parsed', 'setup'], ['first-render', 'setup', 'rendered']]) performance.measure(`vv:${id}:${n}`, `vv:${id}:${a}`, `vv:${id}:${b}`);
      } catch { /* marks cleared by the page */ }
      this._emit('progress', { phase: 'done', progress: 1, ...ev });
      const info = { id, name: this.model.name, parts: this.model.parts.size };
      this._emit('loaded', info);
      return info;
    } catch (err) {
      this._emit('error', { message: err.message, error: err });
      throw err;
    }
  }

  _unload() {
    if (!this.model) return;
    this.modelRoot.remove(this.model.scene);
    this.model.scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of this.model.materials.values()) m.dispose();
    for (const m of this.model.overlayCache.values()) m.dispose();
    for (const m of this.model.xrayCache.values()) m.dispose();
    for (const c of this.model.asm?.fade.values() || []) c.dispose();
    this._selectionBox.visible = false;
    for (const s of this.model.lampSources || []) { s.light.removeFromParent(); s.light.target.removeFromParent(); s.light.dispose(); }
    if (this._welcome) { const w = this._welcome; this._welcome = null; w.resolve(); }
    clearTimeout(this._lampTimer);
    this.model = null;
  }

  _setup(id, entry, gltf, spec, materialsLib, paintsLib, specUrl = location.href) {
    const scene = gltf.scene;
    const root = scene.getObjectByName('VEHICLE_ROOT') || scene;
    const matDefs = new Map((materialsLib?.materials || []).map((m) => [m.id, m]));
    const finishes = { ...DEFAULT_FINISHES, ...(paintsLib?.finishes || {}) };
    const zonesDef = Object.fromEntries(Object.entries(paintsLib?.zones || {
      body: { material: 'PAINT_BODY', default: { color: '#2f5d4e', finish: 'gloss' } },
      accent: { material: 'PAINT_ACCENT', default: { color: '#1b1c1e', finish: 'satin' } },
      caliper: { material: 'PAINT_CALIPER', default: { color: '#e6b422', finish: 'gloss' } },
    }).map(([k, z]) => [k, { ...z, material: z.material || `PAINT_${k.toUpperCase()}` }]));
    const m = this.model = {
      id, entry, spec, scene, root, matDefs, finishes, zonesDef, baseUrl: specUrl,
      name: entry.name || spec?.vehicle?.model || id,
      allPresets: (paintsLib?.presets || []).filter((p) => p && typeof p.id === 'string'),
      presets: [], // the presets available for this model (see _indexPresets)
      legend: materialsLib?.structural_legend || [],
      lampFunctionNames: materialsLib?.lamp_functions || {},
      meshes: [], partNodes: new Map(), partMeshes: new Map(), parts: new Map(),
      assemblies: new Map(), pivots: new Map(), materials: new Map(), paintMaterials: new Map(),
      overlayCache: new Map(), xrayCache: new Map(), libraryCache: new Map(),
      paint: {}, materialOverrides: {}, hidden: new Set(), isolated: null,
      explode: 0, structure: false, xray: false,
    };

    // Assemblies = direct children of the root with known group names.
    for (const child of root.children) {
      const asmId = GROUP_TO_ASSEMBLY[child.name] || (child.isMesh ? null : child.name.toLowerCase());
      if (asmId) m.assemblies.set(asmId, { id: asmId, node: child, basePos: child.position.clone() });
    }

    // Paint materials: one shared MeshPhysicalMaterial per paint slot.
    for (const [zone, z] of Object.entries(zonesDef)) {
      const mat = new THREE.MeshPhysicalMaterial({ name: z.material });
      mat.userData.paintZone = zone;
      m.paintMaterials.set(mat.name, mat);
      m.materials.set(mat.name, mat);
    }
    // Split zones (paints.json zone with `split`, e.g. lower: { material: 'PAINT_LOWER', split: 'lower' }): their meshes are
    // PAINT_BODY meshes flagged userData.paintSplit = split. A mesh that already uses the split material in the GLB is
    // treated the same way (flagged, original material PAINT_BODY).
    const bodyMatName = zonesDef.body?.material || 'PAINT_BODY';
    const splitByMaterial = new Map(Object.values(zonesDef).filter((z) => z.split && !z.base).map((z) => [z.material, z.split]));

    scene.traverse((o) => {
      // inherit partId for anonymous children of a part node
      if (!o.userData.partId && o.parent?.userData?.partId && !o.name.endsWith('__pivot')) {
        o.userData = { ...o.parent.userData, ...o.userData };
      }
      if (o.name.endsWith('__pivot') && o.userData.articulation) {
        const pid = o.name.slice(0, -'__pivot'.length);
        m.pivots.set(pid, { id: pid, node: o, art: o.userData.articulation, baseQuat: o.quaternion.clone(), basePos: o.position.clone(), t: 0 });
      }
      const pid = o.userData.partId;
      if (pid && !m.partNodes.has(pid)) m.partNodes.set(pid, o);
      if (o.isMesh) {
        m.meshes.push(o);
        o.castShadow = true;
        o.receiveShadow = true;
        if (pid) { if (!m.partMeshes.has(pid)) m.partMeshes.set(pid, []); m.partMeshes.get(pid).push(o); }
        // consolidate materials by name
        let name = o.material?.name || '';
        if (splitByMaterial.has(name) && m.paintMaterials.has(bodyMatName)) {
          o.userData.paintSplit ??= splitByMaterial.get(name);
          o.material.dispose();
          o.material = m.paintMaterials.get(bodyMatName);
          name = bodyMatName;
          if (o.userData.materialId === o.material.name || !o.userData.materialId || splitByMaterial.has(o.userData.materialId)) o.userData.materialId = bodyMatName;
        }
        let shared = m.materials.get(name);
        if (!shared) { shared = o.material; m.materials.set(name || o.material.uuid, shared); }
        else if (shared !== o.material) o.material.dispose();
        o.material = shared;
        o.userData.materialId ??= name;
        o.userData.__orig = shared;
        o.userData.__base = shared;
        if (m.paintMaterials.has(name)) ensureBoxUV1(o.geometry);
        // assembly from ancestor group if missing
        if (!o.userData.assembly) {
          for (const a of m.assemblies.values()) if (isAncestor(a.node, o)) o.userData.assembly = a.id;
        }
        // parts enclosed by the body (cabin, chassis, structure) never reach the ground shadow: skipping them
        // in the shadow pass removes roughly a third of the draw calls
        if (['interior', 'frame', 'body_in_white'].includes(o.userData.assembly)) o.castShadow = false;
      }
    });

    this._indexSplitZones();
    this._indexPresets();
    this._indexLamps();
    this._indexSlots();
    this._indexVariants();

    // Part table: spec first, then anything only present in the GLB.
    const specParts = new Map((spec?.parts || []).map((p) => [p.id, p]));
    const allIds = new Set([...specParts.keys(), ...m.partNodes.keys()]);
    for (const pid of allIds) {
      const sp = specParts.get(pid) || {};
      const ud = m.partNodes.get(pid)?.userData || {};
      const prov = normProvenance(ud.provenance ?? sp.provenance);
      m.parts.set(pid, {
        id: pid,
        name: sp.name || pid,
        assembly: ud.assembly || sp.assembly || null,
        parent: sp.parent ?? null,
        materialId: ud.materialId || sp.material || null,
        materialClass: ud.materialClass || sp.material_class || matDefs.get(ud.materialId || sp.material)?.material_class || null,
        paintable: !!(ud.paintable ?? sp.paintable),
        paintZone: ud.paintZone ?? sp.paint_zone ?? null,
        provenance: prov.type,
        sourceRef: prov.source_ref,
        confidence: ud.confidence ?? sp.confidence ?? sp.provenance?.confidence ?? prov.confidence ?? null,
        gauge: sp.structural?.gauge_mm ?? null,
        closure: m.pivots.has(pid),
        inModel: m.partNodes.has(pid),
        category: sp.category ?? ud.category ?? null,
        catalog: normCatalog(sp.catalog),
        materialNote: typeof sp.material_note === 'string' && sp.material_note ? sp.material_note : null,
      });
    }
    m.explodeVectors = { ...DEFAULT_EXPLODE, ...(spec?.explode || {}) };

    this.modelRoot.add(scene);
    this._applyVisibility(); // default variants: parts of non-default choices start hidden
    scene.updateMatrixWorld(true);
    m.bounds = this._visibleBounds(root);
    this._fitGround();

    // Default paint per zone (a preset id or { color, finish }). Defaults may name any preset in paints.json, even one
    // not offered for this model. A two-tone default for the body also sets the split zone. Split zones default to
    // null ("same as body").
    const twoToneDefault = [];
    const zoneOrder = [...Object.keys(zonesDef).filter((z) => !zonesDef[z].split), ...Object.keys(zonesDef).filter((z) => zonesDef[z].split)];
    for (const zone of zoneOrder) {
      const z = zonesDef[zone];
      let d = z.default;
      if (zone === 'body' && spec?.defaults?.paint) d = spec.defaults.paint;
      let preset = typeof d === 'string' ? m.allPresets.find((p) => p.id === d) : null;
      if (preset?.kind === 'two_tone') {
        const r = this._resolveTwoTone(preset);
        if (r && zone === 'body') twoToneDefault.push(r.lower);
        preset = r?.upper || null;
      }
      if (z.split && (d === null || d === undefined) && !twoToneDefault.length) {
        m.paint[zone] = null; // unset: the split meshes keep the base material; this material mirrors it
        continue;
      }
      if (z.split && twoToneDefault.length && (d === null || d === undefined)) preset = twoToneDefault[0];
      const color = preset?.color || d?.color || '#808080';
      const finish = preset?.finish || d?.finish || 'gloss';
      this._applyPaintZone(zone, normalizeColor(color), finish, presetParams(preset));
    }
    this._applySplitMaterials();
    this._applyVisibility();
    this._refreshMaterials();
    this._buildLampSources();
    this._applyLights();
  }

  _fitGround() {
    const b = this.model.bounds, size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.z);
    this._catcher.scale.set(span * 4, span * 4, 1);
    this._catcher.position.set(c.x, 0.0005, c.z);
    this._contact.scale.set(size.x * 1.35, size.z * 1.2, 1);
    this._contact.position.set(c.x, 0.002, c.z);
    this._nightGround.scale.set(span * 8, span * 8, 1);
    this._nightGround.position.set(c.x, 0, c.z);
    const s = this.keyLight.shadow.camera;
    const r = span * 0.75;
    s.left = -r; s.right = r; s.top = r; s.bottom = -r; s.near = 0.1; s.far = 40;
    s.updateProjectionMatrix();
    this.keyLight.target.position.copy(c);
    this.keyLight.position.copy(c).add(new THREE.Vector3(6, 7, 5));
    this.controls.maxDistance = span * 5;
    this.controls.minDistance = Math.max(0.5, span * 0.25);
  }

  _requireModel() { assert(this.model, 'No model loaded'); return this.model; }

  // ------------------------------------------------------------------ paint
  /**
   * setPaint({ color, finish, zone = 'body', preset, params })
   * params: optional fine-tuning overrides (metalness, roughness, clearcoat, clearcoatRoughness, sheen, iridescence, flakeStrength, flakeScale)
   * preset: an id from getPaintPresets() (presets not offered for the loaded model throw like unknown ones).
   *   - a single preset on a zone that has a split zone (body -> lower) also resets that split zone to "same as body";
   *   - a two-tone preset (kind 'two_tone') sets the body to its `upper` preset and the split zone to its `lower` preset,
   *     and returns { body, lower };
   * color: null on a split zone (e.g. 'lower') clears it ("same as body"), like clearPaintZone(zone).
   */
  setPaint(opts) {
    const m = this._requireModel();
    assert(opts && typeof opts === 'object', 'setPaint: expected an object like { color, finish, zone }', TypeError);
    const known = ['color', 'finish', 'zone', 'preset', 'params'];
    for (const k of Object.keys(opts)) assert(known.includes(k), `setPaint: unknown option "${k}" (allowed: ${known.join(', ')})`, TypeError);
    const zone = opts.zone ?? 'body';
    assert(m.zonesDef[zone], `setPaint: unknown paint zone "${zone}". Expected one of: ${Object.keys(m.zonesDef).join(', ')}`);
    const split = !!m.zonesDef[zone].split;
    if (opts.color === null) {
      assert(split, `setPaint: color null clears a split zone (${this._splitZones().join(', ') || 'none in this model'}); zone "${zone}" always has a colour`, TypeError);
      assert(opts.finish === undefined && opts.preset === undefined && opts.params === undefined, 'setPaint: color null (clear the zone) cannot be combined with finish, preset or params', TypeError);
      return this.clearPaintZone(zone);
    }
    let preset = null;
    if (opts.preset !== undefined) {
      preset = m.presets.find((x) => x.id === opts.preset) || null;
      const elsewhere = !preset && m.allPresets.some((x) => x.id === opts.preset);
      assert(preset, `setPaint: unknown preset "${opts.preset}"${elsewhere ? ` (not offered for model "${m.id}")` : ''}`);
    }
    if (preset?.kind === 'two_tone') {
      assert(zone === 'body', `setPaint: two-tone preset "${preset.id}" applies to the body, not zone "${zone}"`);
      assert(opts.color === undefined && opts.finish === undefined && opts.params === undefined, 'setPaint: a two-tone preset cannot be combined with color, finish or params', TypeError);
      const { upper, lower } = this._resolveTwoTone(preset);
      const lz = this._splitZoneFor('body');
      this._applyPaintZone('body', normalizeColor(upper.color), upper.finish, presetParams(upper));
      this._applyPaintZone(lz, normalizeColor(lower.color), lower.finish, presetParams(lower));
      this._afterPaint(['body', lz], preset.id);
      const all = this.getPaint();
      return { body: all.body, [lz]: all[lz] };
    }
    const cur = m.paint[zone] || m.paint[m.zonesDef[zone].base || 'body'];
    let color = cur.color, finish = cur.finish, overrides = { ...cur.overrides };
    if (preset) { color = normalizeColor(preset.color); finish = preset.finish; overrides = presetParams(preset); }
    if (opts.color !== undefined) color = normalizeColor(opts.color);
    if (opts.finish !== undefined) {
      assert(m.finishes[opts.finish], `setPaint: unknown finish "${opts.finish}". Expected one of: ${Object.keys(m.finishes).join(', ')}`);
      if (opts.finish !== finish) overrides = {};
      finish = opts.finish;
    }
    if (opts.params !== undefined) {
      assert(opts.params && typeof opts.params === 'object', 'setPaint: params must be an object', TypeError);
      for (const [k, v] of Object.entries(opts.params)) {
        assert(OVERRIDABLE[k], `setPaint: unknown param "${k}" (allowed: ${Object.keys(OVERRIDABLE).join(', ')})`, TypeError);
        if (v === null) { delete overrides[k]; continue; }
        const [lo, hi] = OVERRIDABLE[k];
        assert(typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi, `setPaint: param ${k} must be a number in [${lo}, ${hi}]`, RangeError);
        overrides[k] = v;
      }
    }
    this._applyPaintZone(zone, color, finish, overrides);
    const changed = [zone];
    // A single-colour preset on the body (any zone that has split zones) returns the car to one colour.
    if (preset && !split) {
      for (const z of this._splitZones()) {
        if ((m.zonesDef[z].base || 'body') !== zone || !m.paint[z]) continue;
        this._unsetSplitZone(z);
        changed.push(z);
      }
    }
    this._afterPaint(changed, preset?.id);
    return this.getPaint()[zone];
  }

  /**
   * clearPaintZone(zone): unsets a split zone (e.g. 'lower'): its meshes go back to the base zone's material (the car is
   * one colour again). Unknown or non-split zones throw. Emits paintChange { zone, color: null }. Returns null.
   */
  clearPaintZone(zone) {
    const m = this._requireModel();
    assert(typeof zone === 'string' && m.zonesDef[zone], `clearPaintZone: unknown paint zone ${JSON.stringify(zone)}. Expected one of: ${Object.keys(m.zonesDef).join(', ')}`);
    assert(m.zonesDef[zone].split, `clearPaintZone: zone "${zone}" is not a split zone (split zones: ${this._splitZones().join(', ') || 'none in this model'})`);
    this._unsetSplitZone(zone);
    this._afterPaint([zone]);
    return null;
  }

  _splitZones() { return Object.keys(this.model.zonesDef).filter((z) => this.model.zonesDef[z].split); }
  /** The split zone whose base is `base` (lower -> body), or null. */
  _splitZoneFor(base) { return this._splitZones().find((z) => (this.model.zonesDef[z].base || 'body') === base) || null; }
  _unsetSplitZone(zone) {
    const m = this.model;
    m.paint[zone] = null;
    const b = m.paint[m.zonesDef[zone].base || 'body'];
    if (b) this._paintMaterial(zone, b.color, b.params);
  }
  /** Material swaps for split zones, x-ray refresh, render and one paintChange per changed zone. */
  _afterPaint(zones, preset) {
    const m = this.model;
    if (m.xray) this._dropXrayCache();
    this._applySplitMaterials();
    this.requestRender();
    const all = this.getPaint();
    for (const z of zones) {
      this._emit('paintChange', { zone: z, ...(all[z] || { color: null, finish: null, params: null, overrides: null }), ...(preset ? { preset } : {}) });
    }
  }

  _applyPaintZone(zone, color, finish, overrides) {
    const m = this.model;
    const params = resolveFinish(m.finishes, finish, overrides);
    this._paintMaterial(zone, color, params);
    m.paint[zone] = { color, finish, overrides, params };
    // unset split zones based on this zone mirror it (their material is unused until they are set)
    for (const z of this._splitZones()) if ((m.zonesDef[z].base || 'body') === zone && !m.paint[z]) this._paintMaterial(z, color, params);
  }
  _paintMaterial(zone, color, params) {
    const mat = this.model.paintMaterials.get(this.model.zonesDef[zone].material);
    if (!mat.userData.flake) mat.userData.flake = this._flakeTexture.clone();
    applyPaint(mat, color, params, mat.userData.flake);
  }

  /**
   * Split zones: paints.json zones with `split` (e.g. lower: { material: 'PAINT_LOWER', split: 'lower' }) own the meshes of
   * their base zone (`base`, default 'body') flagged userData.paintSplit === split. A split zone without such meshes is
   * removed from this model (no UI, setPaint throws, no two-tone presets).
   */
  _indexSplitZones() {
    const m = this.model;
    m.splitMeshes = new Map();
    for (const [zone, z] of Object.entries(m.zonesDef)) {
      if (!z.split) continue;
      const baseMat = m.paintMaterials.get(m.zonesDef[z.base || 'body']?.material);
      const meshes = baseMat ? m.meshes.filter((x) => x.userData.paintSplit === z.split && x.userData.__orig === baseMat) : [];
      if (!meshes.length) {
        const mat = m.paintMaterials.get(z.material);
        m.paintMaterials.delete(z.material);
        m.materials.delete(z.material);
        mat?.dispose();
        delete m.zonesDef[zone];
        continue;
      }
      for (const x of meshes) x.userData.paintSplitZone = zone;
      m.splitMeshes.set(zone, meshes);
    }
  }
  /** Split meshes use their zone's material while the zone is set, their original (base) paint otherwise. */
  _applySplitMaterials() {
    const m = this.model;
    for (const [zone, meshes] of m.splitMeshes || []) {
      const mat = m.paintMaterials.get(m.zonesDef[zone].material);
      const on = !!m.paint[zone];
      for (const mesh of meshes) {
        const b = mesh.userData.__base;
        if (b === mesh.userData.__orig || b === mat) mesh.userData.__base = on ? mat : mesh.userData.__orig;
      }
    }
    this._refreshMaterials();
  }
  /** The material a mesh returns to on setMaterial(target, null): its original, or its split zone's paint when set. */
  _origFor(mesh) {
    const m = this.model, z = mesh.userData.paintSplitZone;
    return z && m.paint[z] ? m.paintMaterials.get(m.zonesDef[z].material) : mesh.userData.__orig;
  }

  /**
   * Presets offered for the loaded model: paints.json presets without `models`, or whose `models` includes the model id.
   * Two-tone presets (kind 'two_tone', `upper`/`lower` = single preset ids from the whole paints.json) need a split zone
   * for the body in this model and resolvable upper/lower presets.
   */
  _indexPresets() {
    const m = this.model;
    m.presets = [];
    for (const p of m.allPresets) {
      if (Array.isArray(p.models) && !p.models.includes(m.id)) continue;
      if (p.kind === 'two_tone') {
        if (!this._splitZoneFor('body')) continue;
        if (!this._resolveTwoTone(p)) { console.warn(`paints.json: two-tone preset "${p.id}" needs upper and lower single preset ids (got ${JSON.stringify([p.upper, p.lower])})`); continue; }
      } else if (p.kind !== undefined && p.kind !== 'single') { console.warn(`paints.json: preset "${p.id}" has unknown kind "${p.kind}"`); continue; }
      m.presets.push(p);
    }
  }
  _resolveTwoTone(p) {
    const find = (id) => this.model.allPresets.find((x) => x.id === id && (x.kind ?? 'single') === 'single');
    const upper = find(p.upper), lower = find(p.lower);
    return upper && lower ? { upper, lower } : null;
  }
  /**
   * getPaintPresets() -> presets offered for the loaded model: [{ id, kind: 'single'|'two_tone', name, color, finish,
   * oem_code, years, verified, models, upper, lower, resolved? }]. Two-tone entries carry resolved: { upper, lower } with
   * { id, name, color, finish, oem_code } of each single preset.
   */
  getPaintPresets() {
    this._requireModel();
    const pick = (x) => ({ id: x.id, name: x.name || x.id, color: x.color, finish: x.finish, oem_code: x.oem_code ?? null });
    return this.model.presets.map((p) => {
      const o = JSON.parse(JSON.stringify({ ...p, kind: p.kind || 'single' }));
      if (o.kind === 'two_tone') { const r = this._resolveTwoTone(p); o.resolved = { upper: pick(r.upper), lower: pick(r.lower) }; }
      return o;
    });
  }

  /** Returns { zone: { color, finish, params, overrides } } for every paint zone; an unset split zone is null. */
  getPaint() {
    const m = this._requireModel();
    const out = {};
    for (const [z, p] of Object.entries(m.paint)) out[z] = p ? { color: p.color, finish: p.finish, params: { ...p.params }, overrides: { ...p.overrides } } : null;
    return out;
  }

  // ------------------------------------------------------------------ materials
  /**
   * Library material for a swap. Lookup order: a material of that name already in the model (GLB, so baked textures
   * come along), then the cache, then a new MeshPhysicalMaterial from materials.json. When the material has baked
   * texture files (texture.files: basecolor / normal / orm, paths relative to the model directory) they are loaded
   * (cached per URL) with baseColor in sRGB and normal/ORM linear, RepeatWrapping, and texture.files.gltf_factors as
   * the factors (factor x mean(texture) = pbr). The procedural normal map is only a fallback without files, so a
   * material never gets two normal maps.
   *   variant: texture variant id (e.g. 'perforated' from a GLB material named 'mat-leather-black~perforated').
   *   uvSet: 0 = the pipeline UVs (1 unit = files.uv_unit_mm), 1 = viewer box-projected uv1 in metres.
   */
  _resolveLibraryMaterial(materialId, { variant = null, uvSet = 1 } = {}) {
    const m = this.model;
    const fullId = variant ? `${materialId}~${variant}` : materialId;
    const existing = m.materials.get(fullId);
    // a GLB material is reused as is, unless its baked textures need pipeline UVs the target mesh does not have
    if (existing && !m.paintMaterials.has(fullId) && !existing.userData.lamp && !(uvSet === 1 && existing.map && m.matDefs.has(materialId))) return existing;
    const def = m.matDefs.get(materialId);
    assert(def, `Unknown material "${materialId}" (not in materials.json or the model)`);
    const files = def.texture?.files;
    const vfiles = variant && files?.variants?.[variant] ? { ...files, ...files.variants[variant] } : files;
    const key = vfiles?.basecolor ? `${fullId}|uv${uvSet}` : materialId;
    if (m.libraryCache.has(key)) return m.libraryCache.get(key);
    const p = def.pbr || {};
    const mat = new THREE.MeshPhysicalMaterial({
      name: vfiles?.basecolor ? fullId : materialId,
      color: new THREE.Color(p.baseColor || '#888888'),
      metalness: p.metalness ?? 0, roughness: p.roughness ?? 0.5,
      clearcoat: p.clearcoat ?? 0, clearcoatRoughness: p.clearcoatRoughness ?? 0,
      sheen: p.sheen ?? 0, sheenColor: new THREE.Color(p.sheenColor || '#ffffff'), sheenRoughness: p.sheenRoughness ?? 0.5,
      transmission: p.transmission ?? 0, ior: p.ior ?? 1.5, thickness: (p.thickness ?? 0) * 0.001,
      emissive: new THREE.Color(p.emissive || '#000000'), emissiveIntensity: p.emissiveIntensity ?? 0,
      opacity: p.opacity ?? 1, transparent: (p.opacity ?? 1) < 1,
    });
    if (vfiles?.basecolor) {
      const f = files.gltf_factors || {};
      if (Array.isArray(f.baseColor)) mat.color.setRGB(f.baseColor[0], f.baseColor[1], f.baseColor[2]); // linear, like glTF
      if (Number.isFinite(f.roughness)) mat.roughness = f.roughness;
      if (Number.isFinite(f.metalness)) mat.metalness = f.metalness;
      const rep = Array.isArray(vfiles.repeat) ? vfiles.repeat : [1, 1];
      const k = uvSet === 1 ? 1000 / (files.uv_unit_mm || 100) : 1; // uv1 is in metres
      const tex = (file, srgb) => {
        // A new Texture sharing the loaded Source (clone() would flag an upload before the image exists).
        const base = this._loadTexture(new URL(file, m.baseUrl).href, srgb);
        const t = new THREE.Texture();
        t.source = base.source;
        t.colorSpace = base.colorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = base.anisotropy;
        t.channel = uvSet;
        t.repeat.set(rep[0] * k, rep[1] * k);
        if (t.image) t.needsUpdate = true; // otherwise flagged by the loader callback once the image arrives
        return t;
      };
      mat.map = tex(vfiles.basecolor, true);
      if (vfiles.normal) {
        mat.normalMap = tex(vfiles.normal, false);
        const ns = def.texture.normalStrength ?? 1;
        mat.normalScale.set(ns, ns);
      }
      if (vfiles.orm) {
        const orm = tex(vfiles.orm, false);
        mat.aoMap = orm; mat.roughnessMap = orm; mat.metalnessMap = orm;
      }
      mat.userData.textured = true;
      if (uvSet === 1) mat.userData.needsUV1 = true;
    } else if (def.texture?.type === 'procedural' && def.texture.kind) {
      const tex = makeSurfaceNormalMap(def.texture.kind);
      const tile = Math.max(0.005, (def.texture.scale_mm || 4) * 0.032);
      tex.repeat.set(1 / tile, 1 / tile);
      mat.normalMap = tex;
      const ns = def.texture.normalStrength ?? 0.3;
      mat.normalScale.set(ns, ns);
      mat.userData.needsUV1 = true;
    }
    m.libraryCache.set(key, mat);
    if (!m.materials.has(mat.name)) m.materials.set(mat.name, mat);
    return mat;
  }
  _checkLibraryMaterial(id) {
    const m = this.model;
    assert(m.matDefs.has(id) || (m.materials.has(id) && !m.paintMaterials.has(id)), `Unknown material "${id}" (not in materials.json or the model)`);
  }
  /** Cached TextureLoader (one image per URL); callers clone to set channel/repeat. */
  _loadTexture(url, srgb) {
    this._texCache ??= new Map();
    const key = `${url}|${srgb ? 's' : 'l'}`;
    if (!this._texCache.has(key)) {
      const t = new THREE.TextureLoader().load(url, (tx) => {
        // clones share the Source; flag every user for upload once the image arrives
        tx.needsUpdate = true;
        this.model?.libraryCache.forEach((mm) => { for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) if (mm[k]?.source === tx.source) mm[k].needsUpdate = true; });
        this.requestRender();
      }, undefined, () => this._emit('error', { message: `Texture failed to load: ${url}` }));
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this._texCache.set(key, t);
    }
    return this._texCache.get(key);
  }
  /** Material for one mesh when swapping to library material `id`: keeps the mesh's texture variant and UV set. */
  _libraryMaterialFor(id, mesh) {
    const orig = mesh.userData.__orig;
    const variant = orig?.name?.includes('~') ? orig.name.split('~')[1] : null;
    const uvSet = mesh.geometry.attributes.uv && (orig?.map || orig?.normalMap) ? 0 : 1; // pipeline UVs exist only on textured primitives
    return this._resolveLibraryMaterial(id, { variant, uvSet });
  }

  /**
   * spec.options.material_slots: { slotId: { label, group, default, choices[], assemblies? } }.
   * A slot owns every mesh whose ORIGINAL materialId equals its default (captured here, before any swap).
   * group 'interior' limits that to the interior assembly and 'exterior' to everything else; an explicit
   * `assemblies` array overrides the group. Optional `parts` (allow-list) and `exclude_parts` narrow it further.
   * Lamp emitters and paint slots are never owned.
   */
  _indexSlots() {
    const m = this.model;
    m.slots = new Map();
    const defs = m.spec?.options?.material_slots;
    if (!defs || typeof defs !== 'object') return;
    for (const [id, d] of Object.entries(defs)) {
      if (!d || typeof d.default !== 'string' || !Array.isArray(d.choices)) { console.warn(`material_slots.${id}: needs default and choices`); continue; }
      const asms = Array.isArray(d.assemblies) ? new Set(d.assemblies) : null;
      const only = Array.isArray(d.parts) ? new Set(d.parts) : null;
      const exclude = new Set(Array.isArray(d.exclude_parts) ? d.exclude_parts : []);
      const inScope = (mesh) => {
        const a = mesh.userData.assembly, pid = mesh.userData.partId;
        if (exclude.has(pid) || (only && !only.has(pid))) return false;
        if (asms) return asms.has(a);
        if (d.group === 'interior') return a === 'interior';
        if (d.group === 'exterior') return a !== 'interior';
        return true;
      };
      const meshes = m.meshes.filter((mesh) => mesh.userData.materialId === d.default && !mesh.userData.lampFunction
        && !m.paintMaterials.has(mesh.userData.materialId) && inScope(mesh));
      const choices = d.choices.includes(d.default) ? [...d.choices] : [d.default, ...d.choices];
      m.slots.set(id, { id, label: d.label || id, group: d.group || 'other', default: d.default, choices, meshes, current: d.default });
    }
  }
  _slotChoiceInfo(id) {
    const m = this.model;
    if (m.paintMaterials.has(id)) {
      const zone = m.paintMaterials.get(id).userData.paintZone;
      const p = m.paint[zone] || m.paint[m.zonesDef[zone]?.base || 'body'];
      return { id, name: `${zone[0].toUpperCase()}${zone.slice(1)} paint`, color: p?.color || '#808080', paint: zone, available: true };
    }
    const d = m.matDefs.get(id);
    return { id, name: d?.name || id, color: d?.pbr?.baseColor || null, available: !!d || (m.materials.has(id) && !m.paintMaterials.has(id)) };
  }
  /** [{ id, label, group, default, current, parts, meshes, choices: [{ id, name, color, paint?, available }] }] */
  listMaterialSlots() {
    const m = this._requireModel();
    return [...m.slots.values()].map((s) => ({
      id: s.id, label: s.label, group: s.group, default: s.default, current: s.current, meshes: s.meshes.length,
      parts: [...new Set(s.meshes.map((x) => x.userData.partId))],
      choices: s.choices.map((c) => this._slotChoiceInfo(c)),
    }));
  }
  /** Current choice per material slot ({ slotId: materialId }); without slots, the legacy zone overrides. */
  getMaterials() {
    const m = this._requireModel();
    if (m.slots.size) return Object.fromEntries([...m.slots.values()].map((s) => [s.id, s.current]));
    return Object.fromEntries(Object.keys(MATERIAL_ZONES).map((z) => [z, m.materialOverrides[z] || null]));
  }
  _setSlot(slot, materialId) {
    const m = this.model;
    const id = materialId === null ? slot.default : materialId;
    assert(typeof id === 'string', 'setMaterial: materialId must be a string or null', TypeError);
    assert(slot.choices.includes(id), `setMaterial: "${id}" is not a choice for slot "${slot.id}". Choices: ${slot.choices.join(', ')}`);
    let mat;
    if (m.paintMaterials.has(id)) mat = m.paintMaterials.get(id); // live shared paint: follows setPaint (no textures)
    else if (id === slot.default) mat = null;
    else this._checkLibraryMaterial(id);
    for (const mesh of slot.meshes) {
      const target = mat || (id === slot.default ? mesh.userData.__orig : this._libraryMaterialFor(id, mesh));
      if (target.userData.needsUV1 || m.paintMaterials.has(target.name)) ensureBoxUV1(mesh.geometry);
      mesh.userData.__base = target;
    }
    slot.current = id;
    if (id === slot.default) delete m.materialOverrides[slot.id]; else m.materialOverrides[slot.id] = id;
    return slot.meshes.length;
  }

  _meshesForTarget(target, fnName) {
    const m = this._requireModel();
    assert(typeof target === 'string' && target, `${fnName}: target must be a non-empty string`, TypeError);
    if (MATERIAL_ZONES[target] && !m.slots.size) {
      const z = MATERIAL_ZONES[target];
      return m.meshes.filter((mesh) => z.materials.includes(mesh.userData.materialId) && (!z.assembly || mesh.userData.assembly === z.assembly));
    }
    if (m.partNodes.has(target)) {
      const node = m.partNodes.get(target);
      const out = [];
      node.traverse((o) => { if (o.isMesh && o.userData.partId === target) out.push(o); });
      return out;
    }
    throw new Error(`${fnName}: unknown part or zone "${target}"${m.slots.size ? `. Slots: ${[...m.slots.keys()].join(', ')}` : ''}`);
  }

  /**
   * setMaterial(slotOrPartOrZone, materialId) — a spec.options.material_slots id (choices validated; PAINT_* choices
   * use the live paint material), a part id, or (only without slots) the legacy zones 'seats' / 'interior_trim'.
   * materialId null restores the original. Paint slots cannot be assigned to parts/zones (use setPaint).
   */
  setMaterial(target, materialId) {
    const m = this._requireModel();
    if (typeof target === 'string' && m.slots.has(target)) {
      const n = this._setSlot(m.slots.get(target), materialId);
      this._refreshMaterials();
      this.requestRender();
      this._emit('materialChange', { target, slot: true, materialId: m.slots.get(target).current, meshes: n });
      return n;
    }
    const meshes = this._meshesForTarget(target, 'setMaterial');
    if (materialId === null) {
      for (const mesh of meshes) mesh.userData.__base = this._origFor(mesh);
      delete m.materialOverrides[target];
    } else {
      assert(typeof materialId === 'string', 'setMaterial: materialId must be a string or null', TypeError);
      assert(!m.paintMaterials.has(materialId), `setMaterial: "${materialId}" is a paint slot; use setPaint() instead`);
      this._checkLibraryMaterial(materialId);
      for (const mesh of meshes) {
        const mat = this._libraryMaterialFor(materialId, mesh);
        if (mat.userData.needsUV1) ensureBoxUV1(mesh.geometry);
        mesh.userData.__base = mat;
      }
      m.materialOverrides[target] = materialId;
    }
    this._refreshMaterials();
    this.requestRender();
    this._emit('materialChange', { target, materialId, meshes: meshes.length });
    return meshes.length;
  }

  /** Effective material per mesh: structure view > x-ray > assigned. */
  _refreshMaterials() {
    const m = this.model;
    if (!m) return;
    for (const mesh of m.meshes) {
      const mat = this._effectiveMaterial(mesh);
      mesh.material = mat;
      mesh.castShadow = mat !== this._ghostMaterial && !mat.userData.xray;
    }
    // assembly fades are clones of the effective material: rebuild them from the new one
    if (m.asm) { for (const c of m.asm.fade.values()) c.dispose(); m.asm.fade.clear(); this._asmMaterials(); }
  }
  _effectiveMaterial(mesh) {
    const m = this.model, base = mesh.userData.__base, asm = mesh.userData.assembly;
    if (m.structure) return STRUCTURAL_ASSEMBLIES.has(asm) ? this._overlayMaterial(mesh.userData.materialClass, mesh.userData.materialId) : this._ghostMaterial;
    if (m.xray && XRAY_ASSEMBLIES.has(asm)) return this._xrayMaterial(base);
    return base;
  }
  _overlayColor(materialClass, materialId) {
    const m = this.model;
    const leg = m.legend.find((l) => l.material_class === materialClass);
    return leg?.color || m.matDefs.get(materialId)?.structural_overlay_color || '#888888';
  }
  _overlayMaterial(materialClass, materialId) {
    const m = this.model;
    const color = this._overlayColor(materialClass, materialId);
    const key = color.toLowerCase();
    if (!m.overlayCache.has(key)) {
      const mat = new THREE.MeshStandardMaterial({ name: `__overlay_${materialClass}`, color: new THREE.Color(color), roughness: 0.55, metalness: 0.05 });
      mat.userData.overlay = true;
      m.overlayCache.set(key, mat);
    }
    return m.overlayCache.get(key);
  }
  _xrayMaterial(base) {
    const m = this.model;
    if (!m.xrayCache.has(base)) {
      const mat = base.clone();
      mat.name = `${base.name}__xray`;
      mat.transparent = true; mat.opacity = 0.15; mat.depthWrite = false;
      if ('transmission' in mat) mat.transmission = 0;
      mat.userData = { xray: true };
      m.xrayCache.set(base, mat);
    }
    return m.xrayCache.get(base);
  }
  _dropXrayCache() { for (const mat of this.model.xrayCache.values()) mat.dispose(); this.model.xrayCache.clear(); }

  // ------------------------------------------------------------------ visibility
  _resolveVisTarget(target, fnName) {
    const m = this._requireModel();
    assert(typeof target === 'string' && target, `${fnName}: target must be a non-empty string`, TypeError);
    const asm = m.assemblies.has(target) ? target : GROUP_TO_ASSEMBLY[target];
    if (asm && m.assemblies.has(asm)) return { kind: 'asm', id: asm };
    if (m.partNodes.has(target)) return { kind: 'part', id: target };
    throw new Error(`${fnName}: unknown part or assembly "${target}"`);
  }
  // ------------------------------------------------------------------ part variants
  /**
   * spec.options.part_variants: { slotId: { label, group, default, choices: { choiceId: { label, parts: [partId] } } } }.
   * Exactly one choice per slot is current. A part listed in any other choice of the slot (and not in the current
   * one) is hidden: it is not drawn, casts and receives no light, carries no lamp sources and cannot be picked.
   */
  _indexVariants() {
    const m = this.model;
    m.variants = new Map();
    m.variantHidden = new Set();
    const defs = m.spec?.options?.part_variants;
    if (!defs || typeof defs !== 'object') return;
    for (const [id, d] of Object.entries(defs)) {
      if (!d || typeof d.choices !== 'object' || !d.choices || !Object.keys(d.choices).length) continue;
      const choices = Object.entries(d.choices).map(([cid, c]) => {
        const parts = Array.isArray(c?.parts) ? c.parts.filter((p) => typeof p === 'string') : [];
        return { id: cid, label: c?.label || cid, parts, missing: parts.filter((p) => !m.partNodes.has(p)) };
      });
      const def = d.default in d.choices ? d.default : choices[0].id;
      m.variants.set(id, { id, label: d.label || id, group: d.group || 'exterior', default: def, current: def, choices });
    }
    this._computeVariantHidden();
  }
  _computeVariantHidden() {
    const m = this.model;
    m.variantHidden = new Set();
    for (const v of m.variants.values()) {
      const shown = new Set(v.choices.find((c) => c.id === v.current).parts);
      for (const c of v.choices) for (const p of c.parts) if (!shown.has(p)) m.variantHidden.add(p);
    }
    // a part shown by one slot's current choice wins over another slot hiding it
    for (const v of m.variants.values()) for (const p of v.choices.find((c) => c.id === v.current).parts) m.variantHidden.delete(p);
  }
  /** listVariants() -> [{ id, label, group, default, current, choices: [{ id, label, parts, missing }] }] */
  listVariants() {
    const m = this._requireModel();
    return [...m.variants.values()].map((v) => ({ id: v.id, label: v.label, group: v.group, default: v.default, current: v.current,
      choices: v.choices.map((c) => ({ id: c.id, label: c.label, parts: [...c.parts], missing: [...c.missing] })) }));
  }
  /** getVariants() -> { slotId: choiceId } */
  getVariants() {
    const m = this._requireModel();
    return Object.fromEntries([...m.variants.values()].map((v) => [v.id, v.current]));
  }
  /** setVariant(slotId, choiceId | null): null restores the default. Returns the current choice id. */
  setVariant(slotId, choiceId) {
    const m = this._requireModel();
    assert(typeof slotId === 'string' && m.variants.has(slotId), `setVariant: unknown variant slot ${JSON.stringify(slotId)}. Slots: ${[...m.variants.keys()].join(', ') || '(none)'}`);
    const v = m.variants.get(slotId);
    const id = choiceId === null ? v.default : choiceId;
    assert(typeof id === 'string', 'setVariant: choiceId must be a string or null', TypeError);
    assert(v.choices.some((c) => c.id === id), `setVariant: "${id}" is not a choice for "${slotId}". Choices: ${v.choices.map((c) => c.id).join(', ')}`);
    if (v.current !== id) {
      v.current = id;
      this._computeVariantHidden();
      this._applyVisibility();
      if (m.asm) this._asmReplan(); // the build follows the current variant choice
    }
    this._emit('variantChange', { slot: slotId, choice: id, variants: this.getVariants() });
    return id;
  }
  /** World bounds of the visible meshes (variant-hidden parts excluded). */
  _visibleBounds(root) {
    const b = new THREE.Box3(), tmp = new THREE.Box3();
    root.updateMatrixWorld(true);
    root.traverseVisible((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      b.union(tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    });
    return b.isEmpty() ? new THREE.Box3().setFromObject(root) : b;
  }

  /** setVisible(partIdOrAssembly, bool) */
  setVisible(target, visible) {
    const t = this._resolveVisTarget(target, 'setVisible');
    assert(typeof visible === 'boolean', 'setVisible: visible must be a boolean', TypeError);
    const key = `${t.kind}:${t.id}`;
    if (visible) this.model.hidden.delete(key); else this.model.hidden.add(key);
    this._applyVisibility();
    this._emit('visibilityChange', { target: t.id, kind: t.kind, visible });
  }
  /** isVisible(partIdOrAssembly) -> user visibility flag (ignores isolate). */
  isVisible(target) {
    const t = this._resolveVisTarget(target, 'isVisible');
    return !this.model.hidden.has(`${t.kind}:${t.id}`);
  }
  /** isolate(partIdOrAssembly | null): show only the target (null clears). */
  isolate(target) {
    const m = this._requireModel();
    m.isolated = target === null || target === undefined ? null : this._resolveVisTarget(target, 'isolate');
    this._applyVisibility();
    this._emit('visibilityChange', { isolated: m.isolated?.id ?? null });
  }
  _applyVisibility() {
    const m = this.model;
    const iso = m.isolated;
    let isoNode = null, isoAsm = null;
    if (iso?.kind === 'part') { isoNode = m.partNodes.get(iso.id); isoAsm = m.parts.get(iso.id)?.assembly; }
    if (iso?.kind === 'asm') isoAsm = iso.id;
    for (const [id, a] of m.assemblies) {
      let vis = !m.hidden.has(`asm:${id}`);
      if (iso && isoNode) vis = vis && isAncestor(a.node, isoNode);
      else if (iso) vis = vis && id === isoAsm;
      a.node.visible = vis;
    }
    for (const [id, node] of m.partNodes) {
      let vis = !m.hidden.has(`part:${id}`) && !m.variantHidden?.has(id);
      if (isoNode) vis = vis && (isAncestor(node, isoNode) || isAncestor(isoNode, node));
      node.visible = vis;
    }
    // assembly: meshes of parts not installed yet are hidden (mesh level, so nested parts stay independent)
    if (m.asm) {
      for (const mesh of m.meshes) {
        const pid = mesh.userData.partId;
        if (pid && m.asm.pending.has(pid)) mesh.visible = false;
        else if (m.partNodes.get(pid) !== mesh) mesh.visible = m.asm.meshVis.get(mesh) ?? true;
      }
    }
    if (this._selected && !this._isShown(m.partNodes.get(this._selected))) this.select(null);
    this.requestRender();
  }
  _isShown(o) { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; }

  /** setXray(bool): exterior body + closures at 15% opacity. */
  setXray(on) {
    const m = this._requireModel();
    assert(typeof on === 'boolean', 'setXray: expected a boolean', TypeError);
    m.xray = on;
    this._refreshMaterials();
    this.requestRender();
    this._emit('xrayChange', { xray: on });
  }

  // ------------------------------------------------------------------ explode / closures
  /** setExplode(0..1): moves assemblies along spec.explode vectors (mm, spec frame). */
  setExplode(t) {
    const m = this._requireModel();
    checkUnit(t, 'setExplode');
    m.explode = t;
    for (const [id, a] of m.assemblies) {
      const v = m.explodeVectors[id] || [0, 0, 0];
      a.node.position.set(a.basePos.x + v[0] * 0.001 * t, a.basePos.y + v[1] * 0.001 * t, a.basePos.z + v[2] * 0.001 * t);
      a.node.updateMatrixWorld(true);
    }
    if (this._selected) this._updateSelectionBox();
    this.requestRender();
    this._emit('explodeChange', { explode: t });
  }
  getExplode() { return this._requireModel().explode; }

  _pivotFor(id, fnName) {
    const m = this._requireModel();
    assert(typeof id === 'string' && id, `${fnName}: closure id must be a non-empty string`, TypeError);
    // a driven pivot (articulation.drive, e.g. the segments of a folding roof) answers through its driver
    const drv = (pv) => (pv.art.drive && m.pivots.has(pv.art.drive.by) ? m.pivots.get(pv.art.drive.by) : pv);
    if (m.pivots.has(id)) return drv(m.pivots.get(id));
    const node = m.partNodes.get(id);
    if (node) for (const pv of m.pivots.values()) if (isAncestor(pv.node, node)) return drv(pv);
    throw new Error(`${fnName}: "${id}" is not a known closure. Closures: ${[...m.pivots.keys()].join(', ') || '(none)'}`);
  }
  _applyPivot(pv, t) {
    const a = pv.art;
    const axis = new THREE.Vector3().fromArray(a.axis || [0, 1, 0]).normalize();
    if (a.type === 'slide') {
      const lim = a.limits_mm || [0, 0];
      const d = lerp(lim[0], lim[1], t) * 0.001;
      pv.node.position.copy(pv.basePos).add(axis.applyQuaternion(pv.baseQuat).multiplyScalar(d));
    } else {
      const lim = a.limits_deg || [0, 0];
      const ang = THREE.MathUtils.degToRad(lerp(lim[0], lim[1], t));
      pv.node.quaternion.copy(pv.baseQuat).multiply(new THREE.Quaternion().setFromAxisAngle(axis, ang));
    }
    pv.t = t;
    pv.node.updateMatrixWorld(true);
    // articulation.drive {by, map: [[t_driver, t], ...]}: pivots driven by this one follow its opening (piecewise linear)
    const m = this.model;
    if (m) for (const q of m.pivots.values()) {
      const d = q.art.drive;
      if (!d || d.by !== pv.id || !d.map?.length) continue;
      const mp = d.map; let tq = mp[mp.length - 1][1];
      if (t <= mp[0][0]) tq = mp[0][1];
      else for (let i = 0; i < mp.length - 1; i++) if (t <= mp[i + 1][0]) { const f = (t - mp[i][0]) / ((mp[i + 1][0] - mp[i][0]) || 1); tq = mp[i][1] + (mp[i + 1][1] - mp[i][1]) * f; break; }
      this._applyPivot(q, tq);
    }
  }
  /**
   * setOpen(closureId, 0..1, { animate = true, duration = 600 }) -> Promise
   * Animated with ease-in-out; resolves when the motion completes.
   */
  setOpen(id, amount, { animate = !this.opts.capture, duration = 600 } = {}) {
    const pv = this._pivotFor(id, 'setOpen');
    checkUnit(amount, 'setOpen amount');
    const from = pv.t;
    pv.target = amount;
    const finish = () => { this._emit('openChange', { id: pv.id, open: amount }); };
    if (!animate || from === amount) {
      this._applyPivot(pv, amount);
      this.requestRender();
      finish();
      return Promise.resolve(amount);
    }
    const token = (pv.token = (pv.token || 0) + 1);
    return this._animate(duration, (k) => { if (pv.token === token) this._applyPivot(pv, lerp(from, amount, k)); })
      .then(() => { if (pv.token === token) finish(); return amount; });
  }
  getOpen(id) { return this._pivotFor(id, 'getOpen').t; }
  listClosures() {
    const m = this._requireModel();
    return [...m.pivots.values()].filter((p) => !p.art.drive).map((p) => ({ id: p.id, type: p.art.type || 'hinge', open: p.t, name: m.parts.get(p.id)?.name || p.id }));
  }

  // ------------------------------------------------------------------ structure view
  /** setStructureView(bool): frame + BIW coloured by material class, everything else ghosted. */
  setStructureView(on) {
    const m = this._requireModel();
    assert(typeof on === 'boolean', 'setStructureView: expected a boolean', TypeError);
    m.structure = on;
    this._refreshMaterials();
    this.requestRender();
    this._emit('structureViewChange', { structure: on, legend: on ? this.getStructuralLegend() : [] });
  }
  /** Legend entries for material classes present in frame/body_in_white. */
  getStructuralLegend() {
    const m = this._requireModel();
    const present = new Set(m.meshes.filter((x) => STRUCTURAL_ASSEMBLIES.has(x.userData.assembly)).map((x) => x.userData.materialClass));
    const out = m.legend.filter((l) => present.has(l.material_class)).map((l) => ({ ...l }));
    for (const cls of present) if (!out.some((l) => l.material_class === cls)) out.push({ material_class: cls, label: cls, color: this._overlayColor(cls) });
    return out;
  }

  // ------------------------------------------------------------------ camera
  /**
   * setCamera(view, { projection: 'perspective'|'orthographic', animate })
   * views: front, rear, left (alias side), right, top, front-3q (alias three-quarter), rear-3q, interior-driver (alias interior), interior-rear
   */
  setCamera(view, { projection = 'perspective', animate = !this.opts.capture, margin = 1.08 } = {}) {
    const m = this._requireModel();
    assert(typeof view === 'string', 'setCamera: view must be a string', TypeError);
    const name = CAMERA_ALIASES[view] || view;
    assert(CAMERA_VIEWS.includes(name), `setCamera: unknown view "${view}". Expected one of: ${[...CAMERA_VIEWS, ...Object.keys(CAMERA_ALIASES)].join(', ')}`);
    assert(projection === 'perspective' || projection === 'orthographic', 'setCamera: projection must be "perspective" or "orthographic"');
    const b = m.bounds, c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
    const aspect = this.perspCamera.aspect;
    // Top-down: every flat roof panel would mirror the studio's overhead lightbox and wash out to white,
    // so tilt the environment 90 deg (wall above) for this view only.
    this.scene.environmentRotation.set(name === 'top' ? Math.PI / 2 : 0, 0, 0);
    let pos, target = c.clone(), up = new THREE.Vector3(0, 1, 0), interior = false;
    // interior views use a wide lens (spec.camera.interior_fov_deg, default 62 deg); exterior views 35 deg.
    // Set before any distance fitting below, which depends on the field of view.
    const wantFov = name.startsWith('interior') ? (m.spec?.camera?.interior_fov_deg ?? 62) : 35;
    if (this.perspCamera.fov !== wantFov) { this.perspCamera.fov = wantFov; this.perspCamera.updateProjectionMatrix(); }
    // World frame (glTF): the vehicle faces +Z, up is +Y, so its LEFT is +X (spec +Z = vehicle left -> glTF +X; the
    // pipeline's root transform guarantees it). left/front-3q show the left (LHD driver) side, right/rear-3q the
    // right side.
    const dirs = {
      front: [0, 0, 1], rear: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, 0],
      'front-3q': [0.95, 0.42, 1.0], 'rear-3q': [-0.95, 0.42, -1.0],
    };
    if (name.startsWith('interior')) {
      interior = true;
      ({ pos, target } = this._interiorPose(name === 'interior-rear'));
      projection = 'perspective';
    } else if (projection === 'orthographic' && ORTHO_VIEWS.has(name)) {
      const d = new THREE.Vector3(...dirs[name]);
      let w, h;
      if (name === 'front' || name === 'rear') { w = size.x; h = size.y; }
      else if (name === 'left' || name === 'right') { w = size.z; h = size.y; }
      else { w = size.z; h = size.x; up = new THREE.Vector3(-1, 0, 0); } // top: front on the left, vehicle left at the bottom (unfolds from the left view)
      const o = this.orthoCamera;
      o.userData.halfH = Math.max(h / 2, w / 2 / aspect) * margin;
      this._updateProjection(aspect);
      o.zoom = 1;
      o.position.copy(c).addScaledVector(d, size.length() * 2);
      o.up.copy(up);
      o.lookAt(c);
      o.near = 0.01; o.far = size.length() * 5;
      o.updateProjectionMatrix();
      this.camera = o;
      this.controls.enabled = !this.opts.capture;
      this.controls.object = o;
      this.controls.target.copy(c);
      this._cameraView = name;
      this.requestRender();
      this._emit('cameraChange', { view: name, projection });
      return name;
    } else {
      const d = new THREE.Vector3(...dirs[name]).normalize();
      if (name === 'top') d.set(0, 1, 0.0001).normalize();
      else if (!name.endsWith('3q')) d.y += 0.12;
      d.normalize();
      const fov = THREE.MathUtils.degToRad(this.perspCamera.fov);
      const radius = size.length() / 2;
      let dist;
      if (name.endsWith('3q')) {
        const hfov = 2 * Math.atan(Math.tan(fov / 2) * aspect);
        dist = radius / Math.sin(Math.min(fov, hfov) / 2) * (aspect < 1 ? 0.95 : 0.82);
      }
      else {
        let w, h, depth;
        if (name === 'front' || name === 'rear') { w = size.x; h = size.y; depth = size.z; }
        else if (name === 'left' || name === 'right') { w = size.z; h = size.y; depth = size.x; }
        else { w = size.x; h = size.z; depth = size.y; }
        const tanV = Math.tan(fov / 2);
        dist = Math.max(h / 2 / tanV, w / 2 / (tanV * aspect)) * margin * 1.05 + depth / 2;
      }
      pos = c.clone().addScaledVector(d, dist);
      if (name.endsWith('3q')) target.y = c.y * 0.85;
    }
    this.camera = this.perspCamera;
    this.controls.object = this.perspCamera;
    this.controls.enabled = !this.opts.capture;
    this.controls.minDistance = interior ? 0.01 : Math.max(0.5, size.length() * 0.12);
    this.controls.maxPolarAngle = interior ? Math.PI : Math.PI * 0.495;
    const fromPos = this.perspCamera.position.clone(), fromTarget = this.controls.target.clone();
    this._cameraView = name;
    const place = (k) => {
      this.perspCamera.position.lerpVectors(fromPos, pos, k);
      this.controls.target.lerpVectors(fromTarget, target, k);
      this.perspCamera.lookAt(this.controls.target);
    };
    if (animate) this._animate(650, place);
    else { place(1); this.controls.update(); this.requestRender(); }
    this._emit('cameraChange', { view: name, projection: 'perspective' });
    return name;
  }
  getCamera() {
    return {
      view: this._cameraView || null,
      projection: this.camera.isOrthographicCamera ? 'orthographic' : 'perspective',
      position: this.camera.position.toArray().map((v) => +v.toFixed(4) || 0),
      target: this.controls.target.toArray().map((v) => +v.toFixed(4) || 0),
    };
  }
  _interiorPose(rear) {
    const m = this.model;
    const lhd = (m.spec?.vehicle?.handedness || 'LHD') !== 'RHD';
    const side = lhd ? 'left' : 'right';
    const ids = [...m.partNodes.keys()];
    const re = rear ? /seat.*rear/ : new RegExp(`seat.*(front.*${side}|driver)`);
    const seatId = ids.find((i) => re.test(i)) || ids.find((i) => /seat/.test(i));
    const fwd = new THREE.Vector3(0, 0, 1); // spec +X -> world +Z
    const leftW = new THREE.Vector3(0, 0, 1).transformDirection(m.root.matrixWorld); // spec +Z (vehicle left) in world
    const driverSide = leftW.clone().multiplyScalar(lhd ? 1 : -1);
    let eye;
    const eyeDim = m.spec?.dimensions?.[rear ? 'rear_eye_point' : 'driver_eye_point']?.value;
    if (Array.isArray(eyeDim)) eye = m.root.localToWorld(new THREE.Vector3(...eyeDim).multiplyScalar(0.001));
    else if (seatId) {
      const sb = new THREE.Box3().setFromObject(m.partNodes.get(seatId));
      eye = sb.getCenter(new THREE.Vector3());
      eye.y = sb.max.y - 0.04;
      // rear: sit behind the front passenger (opposite the driver), 0.35 m off the centreline
      if (rear) { const c = m.bounds.getCenter(new THREE.Vector3()); eye.x = c.x; eye.addScaledVector(driverSide, -0.35); }
    } else {
      const b = m.bounds, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
      eye = new THREE.Vector3(c.x, b.min.y + s.y * 0.72, c.z + s.z * (rear ? -0.05 : 0.08)).addScaledVector(driverSide, s.x * 0.18);
    }
    const tgtDim = m.spec?.dimensions?.[rear ? 'rear_eye_target' : 'driver_eye_target']?.value;
    const target = Array.isArray(tgtDim) ? m.root.localToWorld(new THREE.Vector3(...tgtDim).multiplyScalar(0.001)) : eye.clone().addScaledVector(fwd, 0.6).add(new THREE.Vector3(0, -0.08, 0));
    return { pos: eye, target };
  }

  // ------------------------------------------------------------------ environment / exposure
  /** setEnvironment('studio'|'outdoor'|'garage'|url) -> Promise */
  async setEnvironment(name) {
    assert(typeof name === 'string' && name, 'setEnvironment: expected a name or URL string', TypeError);
    const isUrl = /^(https?:|\/|\.\.?\/|blob:|data:)/.test(name) || /\.(hdr|exr|jpe?g|png|webp)($|[?#])/i.test(name);
    assert(ENVIRONMENTS[name] || isUrl, `setEnvironment: unknown environment "${name}". Expected one of: ${Object.keys(ENVIRONMENTS).join(', ')} or an image/HDR URL`);
    const env = await buildEnvironment(name, this.renderer);
    this._env?.dispose();
    this._env = env;
    this._envName = name;
    this.scene.environment = env.envMap;
    this.scene.background = env.background;
    this.scene.backgroundBlurriness = env.backgroundBlurriness || 0;
    this._keyLightBase = name === 'garage' ? 0.9 : name === 'outdoor' ? 2.2 : 1.4;
    this._applySceneMode();
    this.requestRender();
    this._emit('environmentChange', { environment: name });
    return name;
  }
  getEnvironment() { return this._envName; }
  setExposure(v) {
    assert(typeof v === 'number' && Number.isFinite(v) && v >= 0.05 && v <= 4, 'setExposure: expected a number in [0.05, 4]', RangeError);
    this._exposure = v;
    this.renderer.toneMappingExposure = v;
    this.requestRender();
    this._emit('exposureChange', { exposure: v });
  }
  getExposure() { return this._exposure; }

  // ------------------------------------------------------------------ lamps
  /**
   * Finds lamp emitter meshes (mesh extras `lampFunction`, or a materials.json `lamp` block on their material),
   * gives every (material, side) pair its own material instance so sides can blink and dim independently, and stores
   * the on/off appearance in material.userData.lamp. Emitter materials get a lateral sweep mask (welcome sequence).
   * Lens materials over emitters get one instance per lamp unit so they can pick up a faint glow; reflectors, bezels
   * and housings are never touched.
   */
  _indexLamps() {
    const m = this.model;
    m.lampMaterials = new Map(); // `${name}|${side}` -> material
    m.lampNames = { ...LAMP_FUNCTIONS };
    Object.assign(m.lampNames, m.lampFunctionNames || {});
    m.scene.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(m.root.matrixWorld).invert();
    const box = new THREE.Box3(), c = new THREE.Vector3();
    const meshesOf = new Map(); // material -> meshes
    for (const mesh of m.meshes) {
      const name = mesh.userData.materialId || mesh.material?.name;
      const def = m.matDefs.get(mesh.material?.name) || m.matDefs.get(name);
      const fn = mesh.userData.lampFunction || def?.lamp?.function;
      if (!fn || m.paintMaterials.has(mesh.material?.name)) continue;
      if (!m.lampNames[fn]) m.lampNames[fn] = fn;
      let side = mesh.userData.lampSide;
      if (!LAMP_SIDES.includes(side)) {
        // Infer from the spec-frame position: +Z is vehicle-left.
        box.setFromObject(mesh).getCenter(c).applyMatrix4(inv);
        side = c.z > 0.05 ? 'left' : c.z < -0.05 ? 'right' : 'center';
      }
      mesh.userData.lampFunction = fn;
      mesh.userData.lampSide = side;
      const base = mesh.userData.__orig;
      const key = `${base.name}|${side}`;
      let mat = m.lampMaterials.get(key);
      if (!mat) {
        mat = base.clone();
        mat.name = base.name;
        const L = def?.lamp || {};
        const onBase = base.color ? base.color.clone() : new THREE.Color('#ffffff');
        const onIntensity = Number.isFinite(L.on_intensity) ? L.on_intensity : (base.emissiveIntensity || def?.pbr?.emissiveIntensity || 1);
        mat.userData = {
          lamp: {
            function: fn, side,
            onEmissive: new THREE.Color(L.on_emissive || (base.emissive && base.emissive.getHex() ? `#${base.emissive.getHexString()}` : null) || def?.pbr?.emissive || '#ffffff'),
            onIntensity,
            full: Math.min(onIntensity, LAMP.cap[fn] ?? LAMP.capDefault),
            onBaseColor: onBase,
            offBaseColor: L.off_base_color ? new THREE.Color(L.off_base_color) : onBase.clone().multiplyScalar(0.35),
          },
        };
        m.lampMaterials.set(key, mat);
        m.materials.set(`${base.name}|${side}`, mat);
        meshesOf.set(mat, []);
      }
      meshesOf.get(mat).push(mesh);
      mesh.userData.__orig = mat;
      if (mesh.userData.__base === base) mesh.userData.__base = mat;
      mesh.material = mat;
      mesh.castShadow = false;
    }
    // Tail emitters are capped at brake / brakeOverTail so the brake step is always visible.
    const brakeFull = Math.max(0, ...[...m.lampMaterials.values()].filter((x) => x.userData.lamp.function === 'brake').map((x) => x.userData.lamp.full));
    // The grille glow sweeps across every grille emitter (both kidneys, every side) from the vehicle centre outward.
    const grille = [...m.lampMaterials.values()].filter((x) => x.userData.lamp.function === 'grille_glow').flatMap((x) => meshesOf.get(x));
    for (const mat of m.lampMaterials.values()) {
      const d = mat.userData.lamp;
      if (d.function === 'tail' && brakeFull > 0) d.full = Math.min(d.full, brakeFull / LAMP.brakeOverTail);
      this._installSweepMask(mat, meshesOf.get(mat), d.function === 'grille_glow' ? grille : undefined);
    }
    this._indexLenses();
  }

  /**
   * Adds a lateral reveal mask to an emitter material: emissive *= 1 - smoothstep(sweep - 0.12, sweep, |lat|), where lat
   * is the vehicle-lateral (spec Z) coordinate normalised to the emitters' extent (-1..1), or to the extent of
   * `extentMeshes` when given (grille glow: all grille emitters). sweep = 100 disables it.
   */
  _installSweepMask(mat, meshes, extentMeshes = meshes) {
    const zWorld = new THREE.Vector3(0, 0, 1).transformDirection(this.model.root.matrixWorld);
    let lo = Infinity, hi = -Infinity;
    const v = new THREE.Vector3();
    for (const mesh of extentMeshes) {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const s = v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).dot(zWorld);
        if (s < lo) lo = s; if (s > hi) hi = s;
      }
    }
    const half = Math.max(1e-4, (hi - lo) / 2), centre = (hi + lo) / 2;
    const mw = meshes[0].matrixWorld;
    // lat(p_local) = (dot(M p + t, z) - centre) / half = dot(p, M^T z) / half + (dot(t, z) - centre) / half
    const a = zWorld.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(mw).transpose()).multiplyScalar(1 / half);
    const t = new THREE.Vector3().setFromMatrixPosition(mw);
    const uniforms = { uLampLat: { value: new THREE.Vector4(a.x, a.y, a.z, (t.dot(zWorld) - centre) / half) }, uLampSweep: { value: 100 }, uLampDirect: { value: 1 } };
    mat.userData.sweep = uniforms;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uLampLat = uniforms.uLampLat;
      sh.uniforms.uLampSweep = uniforms.uLampSweep;
      sh.uniforms.uLampDirect = uniforms.uLampDirect;
      sh.vertexShader = `uniform vec4 uLampLat;\nvarying float vLampLat;\n${sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n\tvLampLat = dot(transformed, uLampLat.xyz) + uLampLat.w;')}`;
      // A lit emitter reads by its emission: it ignores punctual (direct) light, including its own lamp's source.
      sh.fragmentShader = `uniform float uLampSweep;\nuniform float uLampDirect;\nvarying float vLampLat;\n${sh.fragmentShader
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= 1.0 - smoothstep(uLampSweep - 0.12, uLampSweep, abs(vLampLat));')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directDiffuse *= uLampDirect;\n\treflectedLight.directSpecular *= uLampDirect;')}`;
    };
    mat.customProgramCacheKey = () => 'vv-lamp-sweep';
  }

  /** Lens meshes (`mat-lamp-lens*`) over emitters of the same part (else overlapping emitters) get a per-unit instance. */
  _indexLenses() {
    const m = this.model;
    m.lenses = [];
    const emitters = m.meshes.filter((x) => x.userData.lampFunction).map((mesh) => ({ mesh, box: new THREE.Box3().setFromObject(mesh) }));
    const byKey = new Map();
    for (const mesh of m.meshes) {
      const base = mesh.userData.__orig;
      if (!/^mat-lamp-lens/.test(base?.name || '') || mesh.userData.lampFunction) continue;
      let covered = emitters.filter((e) => e.mesh.userData.partId === mesh.userData.partId);
      if (!covered.length) {
        const lb = new THREE.Box3().setFromObject(mesh).expandByScalar(0.03);
        covered = emitters.filter((e) => lb.intersectsBox(e.box));
      }
      if (!covered.length) continue;
      const key = `${base.name}|${mesh.userData.partId}`;
      let entry = byKey.get(key);
      if (!entry) {
        const mat = base.clone();
        mat.name = base.name;
        mat.userData = { ...base.userData, lens: true };
        entry = { mat, baseEmissive: mat.emissive.clone(), baseIntensity: mat.emissiveIntensity, emitters: new Set(), meshes: [] };
        byKey.set(key, entry);
        m.lenses.push(entry);
        m.materials.set(key, mat);
      }
      for (const e of covered) entry.emitters.add(e.mesh.material);
      entry.meshes.push(mesh);
      mesh.userData.__orig = entry.mat;
      if (mesh.userData.__base === base) mesh.userData.__base = entry.mat;
      mesh.material = entry.mat;
    }
    // lenses follow their emitters' welcome sweep
    for (const lens of m.lenses) this._installSweepMask(lens.mat, lens.meshes);
  }

  /** The node a lamp unit's sources hang from: the topmost ancestor that still carries the mesh's partId. */
  _lampUnitNode(mesh) {
    let n = mesh;
    while (n.parent && n.parent.userData?.partId === mesh.userData.partId && !n.parent.name.endsWith('__pivot') && n.parent !== this.model.root) n = n.parent;
    return n;
  }

  /** spec.lamp_sources entry for a function (+side): optional intensity/color/angle/penumbra/distance overrides. */
  _sourceOverride(fn, side) {
    const list = Array.isArray(this.model.spec?.lamp_sources) ? this.model.spec.lamp_sources : [];
    return list.find((s) => s && s.function === fn && (s.side ?? 'center') === side) || list.find((s) => s && s.function === fn && !s.side) || null;
  }

  /**
   * Derives light sources from the emitter geometry. Per lamp unit (part node): one beam SpotLight per beam function
   * (low_beam, fog, reverse) and 1..5 wide "glow" SpotLights spread along the unit's lateral extent for drl, tail,
   * brake and turn (a glow source serves every glow function of its unit and mixes their colours). Each source sits
   * LAMP.inset behind the area-weighted centroid of the outward-facing emitter triangles, and is parented to the
   * unit's node, so it follows closures (tailgate), explode and visibility. Interior and tiny emitters get none.
   */
  _buildLampSources() {
    const m = this.model;
    m.lampSources = [];
    m.root.updateMatrixWorld(true);
    const F = new THREE.Vector3(1, 0, 0).transformDirection(m.root.matrixWorld);
    const Z = new THREE.Vector3(0, 0, 1).transformDirection(m.root.matrixWorld);
    const UP = new THREE.Vector3(0, 1, 0);
    const centre = m.bounds.getCenter(new THREE.Vector3());
    const units = new Map();
    const sz = new THREE.Vector3();
    for (const mesh of m.meshes) {
      const fn = mesh.userData.lampFunction;
      if (!fn || mesh.userData.assembly === 'interior') continue;
      if (new THREE.Box3().setFromObject(mesh).getSize(sz).length() < LAMP.minEmitter) continue;
      const node = this._lampUnitNode(mesh);
      if (!units.has(node)) units.set(node, { node, part: mesh.userData.partId, meshes: [], tris: [] });
      const u = units.get(node);
      u.meshes.push(mesh);
      // World-space triangles: centroid, normal scaled by 2 * area, function, side. The direction comes from the
      // averaged vertex normals (shading intent) when present; face winding is only a fallback.
      const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
      const n = idx ? idx.count : pos.count;
      const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), vn = new THREE.Vector3(), sumN = new THREE.Vector3();
      for (let i = 0; i + 2 < n; i += 3) {
        const ids = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
        a.fromBufferAttribute(pos, ids[0]).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(pos, ids[1]).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(pos, ids[2]).applyMatrix4(mesh.matrixWorld);
        const nn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
        const area2 = nn.length();
        if (area2 < 1e-7) continue;
        if (nor) {
          sumN.set(0, 0, 0);
          for (const k of ids) sumN.add(vn.fromBufferAttribute(nor, k));
          if (sumN.lengthSq() > 1e-12) nn.copy(sumN.applyMatrix3(nm).normalize()).multiplyScalar(area2);
        }
        const la = a.dot(Z), lb = b.dot(Z), lc = c.dot(Z);
        u.tris.push({ fn, side: mesh.userData.lampSide, mesh, c: a.clone().add(b).add(c).multiplyScalar(1 / 3), n: nn, lmin: Math.min(la, lb, lc), lmax: Math.max(la, lb, lc) });
      }
    }
    // Facing = area-weighted normal of the triangles that face away from the vehicle centre (horizontally).
    const facing = (tris, ref) => {
      const sum = new THREE.Vector3(), p = new THREE.Vector3();
      let w = 0;
      for (const t of tris) {
        const area = t.n.length();
        if (t.n.dot(ref) / area < 0.3) continue;
        sum.add(t.n); p.addScaledVector(t.c, area); w += area;
      }
      if (!w) { for (const t of tris) { const area = t.n.length(); p.addScaledVector(t.c, area); w += area; } sum.copy(ref); }
      return { dir: sum.normalize(), pos: p.multiplyScalar(1 / w), area: w / 2 };
    };
    const tilt = (dir, deg) => dir.clone().addScaledVector(UP, -Math.tan(THREE.MathUtils.degToRad(deg)) * Math.hypot(dir.x, dir.z)).normalize();
    // Lateral extent of every grille-glow emitter: the welcome sweep runs across the whole grille from its centre.
    const gTris = [...units.values()].flatMap((u) => u.tris.filter((t) => t.fn === 'grille_glow'));
    const gLo = gTris.length ? Math.min(...gTris.map((t) => t.lmin)) : 0, gHi = gTris.length ? Math.max(...gTris.map((t) => t.lmax)) : 0;
    const specs = [];
    for (const u of units.values()) {
      const uc = new THREE.Vector3();
      for (const t of u.tris) uc.add(t.c);
      uc.multiplyScalar(1 / Math.max(1, u.tris.length));
      const ref = uc.clone().sub(centre).setY(0);
      if (ref.lengthSq() < 1e-6) ref.copy(F); ref.normalize();
      const sides = (tris) => { const cnt = {}; for (const t of tris) cnt[t.side] = (cnt[t.side] || 0) + 1; return Object.entries(cnt).sort((x, y) => y[1] - x[1])[0][0]; };
      // beams: one per function
      for (const fn of [...new Set(u.tris.map((t) => t.fn))].filter((f) => SOURCE_DEFAULTS[f]?.role === 'beam')) {
        const tris = u.tris.filter((t) => t.fn === fn);
        const f = facing(tris, ref), d = SOURCE_DEFAULTS[fn], side = sides(tris);
        const out = Z.clone().multiplyScalar(Math.sign(f.pos.clone().sub(centre).dot(Z)) || 0);
        const aim = d.aim === 'back' ? F.clone().negate() : d.aim === 'forward-out' ? F.clone().addScaledVector(out, 0.15).normalize() : F.clone();
        specs.push({ unit: u, role: 'beam', fns: [fn], side, pos: f.pos.addScaledVector(f.dir, -LAMP.inset), dir: tilt(aim, d.down), facing: f.dir, meshes: [...new Set(tris.map((t) => t.mesh))], lat: 0, area: f.area });
      }
      // glows: samples along the lateral extent
      const gt = u.tris.filter((t) => SOURCE_DEFAULTS[t.fn]?.role === 'glow');
      if (!gt.length) continue;
      const lo = Math.min(...gt.map((t) => t.lmin)), hi = Math.max(...gt.map((t) => t.lmax));
      const want = Math.max(1, Math.min(LAMP.maxStripSamples, Math.round((hi - lo) / LAMP.stripSpacing)));
      specs.push({ unit: u, role: 'glow', tris: gt, lo, hi, want, n: want, ref, side: sides(gt), fns: [...new Set(gt.map((t) => t.fn))], area: facing(gt, ref).area });
    }
    // Budget: thin the densest strip first (smallest spacing per sample, so long strips such as the tail bar keep
    // their samples), then drop the smallest glow units.
    const count = () => specs.reduce((k, s) => k + (s.role === 'glow' ? s.n : 1), 0);
    while (count() > LAMP.maxSources) {
      const strip = specs.filter((s) => s.role === 'glow' && s.n > 1).sort((x, y) => (x.hi - x.lo) / x.n - (y.hi - y.lo) / y.n)[0];
      if (strip) { strip.n--; continue; }
      const small = specs.filter((s) => s.role === 'glow').sort((x, y) => x.area - y.area)[0] || specs.sort((x, y) => x.area - y.area)[0];
      specs.splice(specs.indexOf(small), 1);
    }
    const make = (s, i, pos, dir) => {
      const u = s.unit, fn0 = s.fns[0];
      const ov = s.role === 'beam' ? this._sourceOverride(fn0, s.side) : null;
      const d = SOURCE_DEFAULTS[fn0];
      const angle = s.role === 'beam' ? (Number.isFinite(ov?.angle_deg) ? ov.angle_deg : d.angle) : GLOW.angle;
      const light = new THREE.SpotLight(0xffffff, 0, s.role === 'beam' ? (Number.isFinite(ov?.distance_m) ? ov.distance_m : d.distance) : GLOW.distance,
        THREE.MathUtils.degToRad(Math.min(89, angle)), s.role === 'beam' ? (Number.isFinite(ov?.penumbra) ? ov.penumbra : d.penumbra) : GLOW.penumbra, 2);
      light.castShadow = false;
      light.name = `__lamp_${u.part}_${s.role === 'beam' ? fn0 : 'glow'}${s.n > 1 ? `_${i}` : ''}`;
      light.target.name = `${light.name}__target`;
      u.node.updateWorldMatrix(true, false);
      light.position.copy(u.node.worldToLocal(pos.clone()));
      light.target.position.copy(u.node.worldToLocal(pos.clone().add(dir)));
      // per-function base intensity/colour (spec.lamp_sources overrides by function + side)
      const base = {};
      for (const fn of s.fns) {
        const o = this._sourceOverride(fn, s.side), dd = SOURCE_DEFAULTS[fn];
        let intensity = Number.isFinite(o?.intensity) ? o.intensity : dd.intensity;
        if (fn === 'brake') { // keep the brake step visible whatever the overrides say
          const ot = this._sourceOverride('tail', s.side);
          intensity = Math.max(intensity, LAMP.brakeOverTail * (Number.isFinite(ot?.intensity) ? ot.intensity : SOURCE_DEFAULTS.tail.intensity));
        }
        if (s.role === 'glow' && s.n > 1) intensity *= GLOW.stripFactor;
        base[fn] = { intensity, color: new THREE.Color(o?.color || dd.color) };
      }
      const lat = s.role === 'glow' && s.hi > s.lo ? ((pos.dot(Z) - (s.hi + s.lo) / 2) / ((s.hi - s.lo) / 2)) : 0;
      const latGrille = gHi > gLo ? (pos.dot(Z) - (gHi + gLo) / 2) / ((gHi - gLo) / 2) : 0;
      const src = { light, node: u.node, part: u.part, role: s.role, functions: s.fns, side: s.side, base, lat: THREE.MathUtils.clamp(lat, -1, 1),
        latGrille: THREE.MathUtils.clamp(latGrille, -1, 1), meshes: s.meshes };
      m.lampSources.push(src);
      // every emitter material of the unit ignores direct light while one of the unit's sources is in the scene
      for (const mesh of u.meshes) (mesh.material.userData.unitSources ??= new Set()).add(src);
    };
    for (const s of specs) {
      if (s.role === 'beam') { make(s, 0, s.pos, s.dir); continue; }
      const w = (s.hi - s.lo) / s.n;
      for (let i = 0; i < s.n; i++) {
        // bin = triangles overlapping this lateral slice; the sample sits at the slice centre
        const a = s.lo + w * i, b = a + w;
        const bin = s.n === 1 ? s.tris : s.tris.filter((t) => t.lmax >= a - 1e-6 && t.lmin <= b + 1e-6);
        if (!bin.length) continue;
        const f = facing(bin, s.ref);
        if (s.n > 1) f.pos.addScaledVector(Z, a + w / 2 - f.pos.dot(Z));
        s.meshes = [...new Set(s.tris.map((t) => t.mesh))];
        // Glow axis: the facing blended with the unit's longitudinal direction (front or rear), so wrap-around
        // corner lamps light behind/ahead of the vehicle as well as to the side.
        const lon = F.clone().multiplyScalar(Math.sign(s.ref.dot(F)) || 1);
        const axis = f.dir.clone().setY(Math.max(-0.5, Math.min(0.5, f.dir.y))).add(lon).normalize();
        make(s, i, f.pos.clone().addScaledVector(f.dir, -LAMP.inset), tilt(axis, GLOW.down));
      }
    }
  }

  _checkLampFunction(fn, fnName) {
    assert(typeof fn === 'string' && fn, `${fnName}: function must be a non-empty string`, TypeError);
    const known = { ...LAMP_FUNCTIONS, ...(this.model?.lampNames || {}) };
    assert(known[fn], `${fnName}: unknown lamp function "${fn}". Expected one of: ${Object.keys(known).join(', ')}`);
  }

  _signalling(side) {
    const t = this._lights.turnSignal;
    return t !== 'off' && side !== 'center' && (t === 'hazard' || t === side);
  }
  /** Blink wave (0..1) at LAMP.blinkHz: fast rise, hold, slow fall, off. */
  _blinkPhase(now) { return ((((now - this._blink.start) * LAMP.blinkHz) / 1000) % 1 + 1) % 1; }
  _blinkLevel(now) {
    if (this._blink.steady) return 1;
    const p = this._blinkPhase(now), { rise, hold, fall } = LAMP;
    if (p < rise) return 1 - (1 - p / rise) ** 3;
    if (p < rise + hold) return 1;
    if (p < rise + hold + fall) return (1 - (p - rise - hold) / fall) ** 2;
    return 0;
  }
  /** Whether a function could light on that side right now (its sources are in the scene). */
  _lampEnabled(fn, side) {
    if (this._lights.functions[fn]) return true;
    if (fn === 'turn' && this._signalling(side)) return true;
    return !!this._welcome && WELCOME_FUNCTIONS.has(fn);
  }
  /** Level 0..1 of a function on a side (before the welcome sweep mask). */
  _lampLevel(fn, side, now) {
    const F = this._lights.functions;
    let k;
    if (fn === 'turn') k = this._signalling(side) ? this._blinkLevel(now) : F.turn ? 1 : 0;
    else if (fn === 'drl') {
      k = F.drl ? (F.low_beam ? LAMP.drlPosition : 1) : 0;
      if (k && this._signalling(side)) k *= LAMP.drlSignalDim;
    } else k = F[fn] ? 1 : 0;
    const w = this._welcome;
    if (w && WELCOME_FUNCTIONS.has(fn)) {
      const t = now - w.start;
      // centre strips and the whole grille contour light at once (revealed by the sweep); side lamps fade in after it
      const up = side === 'center' || fn === 'grille_glow' ? 1 : smoothstep(WELCOME.sidesIn[0], WELCOME.sidesIn[1], t);
      k = t < WELCOME.hold ? Math.max(k, up) : lerp(1, k, easeInOut(Math.min(1, (t - WELCOME.hold) / (WELCOME.end - WELCOME.hold))));
    }
    return k;
  }
  /**
   * Welcome sweep front (normalised lateral half-width) for centre strips and the grille glow (every side, across the
   * whole grille, faster so it leads the DRL), or 100 (no mask).
   */
  _sweepFront(fn, side, now) {
    const w = this._welcome;
    if (!w || !WELCOME_FUNCTIONS.has(fn) || (side !== 'center' && fn !== 'grille_glow')) return 100;
    const t = (now - w.start) / (fn === 'grille_glow' ? WELCOME.grilleSweep : WELCOME.sweep);
    return t >= 1 ? 100 : (1 - (1 - t) ** 2) * 1.12;
  }

  /** Applies the lamp state (sources in or out of the scene) and the current levels; schedules any animation. */
  _applyLights() {
    const m = this.model;
    if (!m) return;
    for (const s of m.lampSources || []) {
      const on = s.functions.some((fn) => this._lampEnabled(fn, s.side));
      if (on && !s.light.parent) s.node.add(s.light, s.light.target);
      else if (!on && s.light.parent) { s.node.remove(s.light, s.light.target); }
    }
    this._applyLampLevels(performance.now());
    clearTimeout(this._lampTimer);
    this._lampTimer = null;
    this.requestRender();
  }

  /** Per-frame lamp update: emitter emissive, sweep masks, lens glow and source intensity/colour. */
  _applyLampLevels(now) {
    const m = this.model;
    if (!m) return;
    for (const mat of m.lampMaterials.values()) {
      const d = mat.userData.lamp;
      const k = this._lampLevel(d.function, d.side, now);
      if (k > 0) {
        mat.emissive.copy(d.onEmissive);
        mat.emissiveIntensity = d.full * k;
        mat.color.copy(d.onBaseColor);
      } else {
        mat.emissiveIntensity = 0;
        mat.color.copy(d.offBaseColor);
      }
      if (mat.userData.sweep) {
        mat.userData.sweep.uLampSweep.value = this._sweepFront(d.function, d.side, now);
        mat.userData.sweep.uLampDirect.value = k > 0 || [...(mat.userData.unitSources || [])].some((x) => x.light.parent) ? 0 : 1;
      }
    }
    const col = new THREE.Color(), tmp = new THREE.Color();
    for (const lens of m.lenses || []) {
      col.setRGB(0, 0, 0);
      let n = 0;
      for (const e of lens.emitters) {
        if (!(e.emissiveIntensity > 0)) continue;
        col.add(tmp.copy(e.emissive).multiplyScalar(e.emissiveIntensity));
        n++;
      }
      if (n) { lens.mat.emissive.copy(col.multiplyScalar(LAMP.lensGlow / Math.sqrt(n))); lens.mat.emissiveIntensity = 1; }
      else { lens.mat.emissive.copy(lens.baseEmissive); lens.mat.emissiveIntensity = lens.baseIntensity; }
      let sweep = 100;
      for (const e of lens.emitters) if (e.emissiveIntensity > 0 && e.userData.sweep) sweep = Math.min(sweep, e.userData.sweep.uLampSweep.value);
      lens.mat.userData.sweep.uLampSweep.value = sweep;
    }
    for (const s of m.lampSources || []) {
      let I = 0;
      col.setRGB(0, 0, 0);
      for (const fn of s.functions) {
        let k = this._lampLevel(fn, s.side, now);
        const sw = this._sweepFront(fn, s.side, now);
        if (sw < 100) k *= 1 - smoothstep(sw - 0.12, sw, Math.abs(fn === 'grille_glow' ? s.latGrille : s.lat));
        if (!(k > 0)) continue;
        const b = s.base[fn];
        I += k * b.intensity;
        col.add(tmp.copy(b.color).multiplyScalar(k * b.intensity));
      }
      s.light.intensity = I;
      if (I > 0) s.light.color.copy(col.multiplyScalar(1 / I));
    }
  }

  _lampDynamic() { return !!this.model && (!!this._welcome || (this._lights.turnSignal !== 'off' && !this._blink.steady)); }
  /**
   * Called from the frame loop while a signal blinks or a sequence plays. Returns true when the next frame is needed
   * (blink edges, sequences); during the blink's steady on/off stretches it sets a timer for the next edge instead.
   */
  _lampFrame(now) {
    const w = this._welcome;
    if (w && now - w.start >= WELCOME.end) {
      this._welcome = null;
      this._applyLights();
      w.resolve();
      this._emitLights();
    }
    this._applyLampLevels(now);
    if (this._welcome) return true;
    if (this._lights.turnSignal === 'off' || this._blink.steady) return false;
    const p = this._blinkPhase(now), { rise, hold, fall } = LAMP;
    const edge = p < rise || (p >= rise + hold && p < rise + hold + fall);
    if (edge) return true;
    const next = p < rise + hold ? rise + hold : 1;
    clearTimeout(this._lampTimer);
    this._lampTimer = setTimeout(() => { this._lampTimer = null; this.requestRender(); }, Math.max(4, ((next - p) * 1000) / LAMP.blinkHz));
    return false;
  }

  _emitLights() { this._emit('lightsChange', this.getLights()); }

  /**
   * setLights(on, { headlights = true }): master switch. On = DRL + grille glow + tail (+ low beam when headlights is
   * true; the DRL then drops to its position level). Off = every function off and the turn signal cancelled.
   */
  setLights(on, { headlights = true } = {}) {
    assert(typeof on === 'boolean', 'setLights: expected a boolean', TypeError);
    assert(typeof headlights === 'boolean', 'setLights: headlights must be a boolean', TypeError);
    const L = this._lights;
    L.master = on;
    L.headlights = headlights;
    for (const fn of Object.keys(L.functions)) L.functions[fn] = false;
    if (on) { for (const fn of MASTER_FUNCTIONS) L.functions[fn] = true; if (headlights) L.functions.low_beam = true; }
    else this._setTurn('off');
    this._applyLights();
    this._emitLights();
    return this.getLights();
  }
  /** setLight(fn, on): one lamp function (drl, grille_glow, low_beam, turn, fog, tail, brake, reverse, or any function in the model). */
  setLight(fn, on) {
    this._checkLampFunction(fn, 'setLight');
    assert(typeof on === 'boolean', 'setLight: on must be a boolean', TypeError);
    this._lights.functions[fn] = on;
    this._applyLights();
    this._emitLights();
    return this.getLights();
  }
  /** getLights() -> { master, headlights, functions: { drl: bool, ... }, turnSignal, sequence, present: [functions in the model] } */
  getLights() {
    const L = this._lights;
    const present = this.model ? [...new Set([...this.model.lampMaterials.values()].map((x) => x.userData.lamp.function))] : [];
    return { master: L.master, headlights: L.headlights, functions: { ...L.functions }, turnSignal: L.turnSignal, sequence: this._welcome ? 'welcome' : null, present };
  }
  /**
   * setTurnSignal('left'|'right'|'hazard'|'off', { steady = false }): blinks the turn emitters of that side at 1.5 Hz
   * (fast on, slow off, ~60/40 duty; hazard blinks both sides in phase). The DRL on a signalling side dims to 20%.
   * steady: true keeps the signal lit without blinking (stills).
   */
  setTurnSignal(mode, { steady = false } = {}) {
    assert(TURN_MODES.includes(mode), `setTurnSignal: expected one of ${TURN_MODES.join(', ')}, got ${JSON.stringify(mode)}`);
    assert(typeof steady === 'boolean', 'setTurnSignal: steady must be a boolean', TypeError);
    this._setTurn(mode, steady);
    this._applyLights();
    this._emitLights();
    return mode;
  }
  _setTurn(mode, steady = false) {
    this._lights.turnSignal = mode;
    // Start just past the rise so the lamps are lit immediately.
    this._blink = { start: performance.now() - (LAMP.rise * 1000) / LAMP.blinkHz, steady: mode !== 'off' && steady };
  }
  setBrake(on) { assert(typeof on === 'boolean', 'setBrake: expected a boolean', TypeError); return this.setLight('brake', on); }
  setReverse(on) { assert(typeof on === 'boolean', 'setReverse: expected a boolean', TypeError); return this.setLight('reverse', on); }
  /**
   * playLightSequence('welcome'): the grille glow sweeps on first (~500 ms), the front light bar and rear tail strip
   * sweep on from the centre outward (~800 ms),
   * the side lamps fade in, then everything settles to the current light state (~1.8 s total). Resolves when done.
   * Frames are drawn only while it plays.
   */
  playLightSequence(name) {
    assert(LIGHT_SEQUENCES.includes(name), `playLightSequence: expected one of ${LIGHT_SEQUENCES.join(', ')}, got ${JSON.stringify(name)}`);
    this._requireModel();
    this._welcome?.resolve();
    return new Promise((resolve) => {
      this._welcome = { start: performance.now(), resolve };
      this._applyLights();
      this._emitLights();
    });
  }
  /** [{ id, label, count, sources }] for every lamp function with emitters in the loaded model. */
  listLampFunctions() {
    const m = this._requireModel();
    const counts = {};
    for (const mesh of m.meshes) if (mesh.userData.lampFunction) counts[mesh.userData.lampFunction] = (counts[mesh.userData.lampFunction] || 0) + 1;
    const order = [...Object.keys(LAMP_FUNCTIONS), ...Object.keys(counts).filter((f) => !LAMP_FUNCTIONS[f])];
    return order.filter((f) => counts[f]).map((f) => ({ id: f, label: m.lampNames[f] || f, count: counts[f], sources: (m.lampSources || []).filter((s) => s.functions.includes(f)).length }));
  }
  /**
   * getLampSources() -> [{ id, role: 'beam'|'glow', functions, side, part, active, intensity, color, position, direction,
   * emitterBox: { min, max } }] — world space (m). Sources are derived from the emitter geometry at load.
   */
  getLampSources() {
    const m = this._requireModel();
    m.scene.updateMatrixWorld(true);
    return (m.lampSources || []).map((s) => {
      const p = s.node.localToWorld(s.light.position.clone());
      const t = s.node.localToWorld(s.light.target.position.clone());
      const box = new THREE.Box3();
      for (const mesh of s.meshes) box.union(new THREE.Box3().setFromObject(mesh, true));
      return {
        id: s.light.name, role: s.role, functions: [...s.functions], side: s.side, part: s.part, active: !!s.light.parent,
        intensity: s.light.intensity, color: `#${s.light.color.getHexString()}`, angle: THREE.MathUtils.radToDeg(s.light.angle),
        position: p.toArray(), direction: t.sub(p).normalize().toArray(), emitterBox: { min: box.min.toArray(), max: box.max.toArray() },
      };
    });
  }

  /** setScene('day'|'night'): night dims environment, background and key light so the lamps read. Independent of the lights. */
  setScene(mode) {
    assert(SCENES.includes(mode), `setScene: expected one of ${SCENES.join(', ')}, got ${JSON.stringify(mode)}`);
    this._sceneMode = mode;
    this._applySceneMode();
    this._updateBloom();
    this.requestRender();
    this._emit('sceneChange', { scene: mode });
    return mode;
  }
  getScene() { return this._sceneMode; }
  /**
   * setBackground('#hex' | 'transparent' | null): overrides the environment background (the lighting is unchanged);
   * 'transparent' shows the page behind the canvas, null goes back to the environment's own background.
   */
  setBackground(color) {
    assert(color === null || typeof color === 'string', 'setBackground: expected a colour string, "transparent" or null', TypeError);
    this._bgOverride = color === null ? undefined : color === 'transparent' ? null : new THREE.Color(color);
    this._applySceneMode();
    this.requestRender();
  }
  _applySceneMode() {
    const night = this._sceneMode === 'night';
    const env = this._env;
    this.scene.environmentIntensity = night ? NIGHT.environment : 1;
    this.scene.backgroundIntensity = night ? NIGHT.backgroundIntensity : 1;
    if (env) this.scene.background = night && (!env.background || env.background.isColor) ? new THREE.Color(NIGHT.background) : env.background;
    if (this._bgOverride !== undefined) this.scene.background = this._bgOverride;
    this.keyLight.intensity = (this._keyLightBase ?? 1.4) * (night ? NIGHT.keyLight : 1);
    this._nightGround.visible = night;
    this._catcher.visible = !night;
  }

  /**
   * setBloom(true|false|'auto'): UnrealBloom on emissive lamps. 'auto' (the default) turns it on in the night scene
   * only; true/false override that until 'auto' is set again.
   */
  setBloom(on) {
    assert(typeof on === 'boolean' || on === 'auto', 'setBloom: expected a boolean or "auto"', TypeError);
    this._bloomExplicit = on === 'auto' ? null : on;
    this._updateBloom(true);
    return this._bloom;
  }
  _updateBloom(force = false) {
    const on = this._bloomExplicit ?? this._sceneMode === 'night';
    if (on && !this._composer) {
      const el = this.container || this.canvas;
      const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
      const c = this._composer = new EffectComposer(this.renderer);
      this._renderPass = new RenderPass(this.scene, this.camera);
      this._bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
      c.addPass(this._renderPass);
      c.addPass(this._bloomPass);
      c.addPass(new OutputPass());
      this._sizeComposer(w, h, this.renderer.getPixelRatio());
    }
    if (this._bloomPass) {
      const b = this._sceneMode === 'night' ? BLOOM_NIGHT : BLOOM;
      this._bloomPass.strength = b.strength; this._bloomPass.radius = b.radius; this._bloomPass.threshold = b.threshold;
    }
    const changed = on !== this._bloom;
    this._bloom = on;
    this.requestRender();
    if (changed || force) this._emit('bloomChange', { bloom: on, auto: this._bloomExplicit === null });
  }
  /** Effective bloom (boolean). getBloomMode() -> true | false | 'auto'. */
  getBloom() { return this._bloom; }
  getBloomMode() { return this._bloomExplicit ?? 'auto'; }

  // ------------------------------------------------------------------ assembly simulation
  // spec.assembly_sequence -> timeline (assembly.js). While assembly mode is active (m.asm), parts not installed yet are
  // hidden, parts in flight move from their stage's from_mm offset to home with ease-out and fade in (per-mesh clones
  // of the effective material, so shared materials are never touched), installed parts sit at their exact home
  // transform. stopAssembly() restores every transform, material and the previous visibility state.
  _asmPlan() {
    const m = this.model;
    return compileAssembly(m.spec?.assembly_sequence, {
      partIds: [...m.parts.keys()], present: new Set(m.partNodes.keys()), exclude: m.variantHidden || new Set(),
      cameraOk: (c) => CAMERA_VIEWS.includes(CAMERA_ALIASES[c] || c),
    });
  }
  /** The node moved for a part: its top node, or for a closure pivot that carries the part id, the part content inside it. */
  _asmNode(pid) {
    const node = this.model.partNodes.get(pid);
    if (node.name.endsWith('__pivot')) return node.children.find((c) => c.name === pid || c.userData.partId === pid) || node;
    return node;
  }
  /** Local position of `node` displaced by a spec-frame vector (mm), like setExplode's spec-frame vectors. */
  _specOffsetLocal(node, vecMm) {
    const root = this.model.root;
    const M = new THREE.Matrix4().copy(node.parent.matrixWorld).invert().multiply(root.matrixWorld); // root local (spec frame, m) -> parent local
    const a = new THREE.Vector3().applyMatrix4(M);
    const b = new THREE.Vector3(vecMm[0], vecMm[1], vecMm[2]).multiplyScalar(0.001).applyMatrix4(M);
    return node.position.clone().add(b.sub(a));
  }
  _asmEnter() {
    const m = this._requireModel();
    if (m.asm) return m.asm;
    if (m.explode !== 0) this.setExplode(0);
    const plan = this._asmPlan();
    for (const w of plan.warnings) console.info(`assembly_sequence: ${w}`);
    const asm = m.asm = {
      plan, time: 0, playing: false, speed: 1, loop: false, last: null, hold: 0, highlight: this._assemblyHighlight !== false,
      saved: { hidden: new Set(m.hidden), isolated: m.isolated },
      nodes: new Map(), pending: new Set(), flight: new Map(), fade: new Map(), meshVis: new Map(), key: null,
    };
    m.hidden.clear();
    m.isolated = null;
    for (const mesh of m.meshes) asm.meshVis.set(mesh, mesh.visible);
    this._asmCapture();
    return asm;
  }
  /** Records home transforms and fly-in positions for the plan's parts (the scene is at its assembled state). */
  _asmCapture() {
    const m = this.model, asm = m.asm;
    m.root.updateMatrixWorld(true);
    for (const it of asm.plan.items) {
      const node = this._asmNode(it.partId);
      asm.nodes.set(it.partId, { node, home: { pos: node.position.clone(), quat: node.quaternion.clone(), scale: node.scale.clone() }, from: this._specOffsetLocal(node, it.from_mm) });
    }
  }
  _asmRestoreTransforms() {
    for (const n of this.model.asm.nodes.values()) { n.node.position.copy(n.home.pos); n.node.quaternion.copy(n.home.quat); n.node.scale.copy(n.home.scale); }
    this.model.root.updateMatrixWorld(true);
  }
  /** Rebuilds the plan (variant change) keeping the progress. */
  _asmReplan() {
    const asm = this.model.asm, p = asm.time / asm.plan.duration;
    this._asmRestoreTransforms();
    asm.nodes.clear(); asm.pending.clear(); asm.flight.clear(); asm.key = null;
    asm.plan = this._asmPlan();
    this._asmCapture();
    this._asmSet(p * asm.plan.duration);
  }
  /** Applies the timeline at `time` seconds: transforms, visibility, fades, events. */
  _asmSet(time, { playing = false } = {}) {
    const m = this.model, asm = m.asm, plan = asm.plan;
    const wasDone = asm.time >= plan.duration && asm.key !== null;
    asm.time = Math.min(plan.duration, Math.max(0, time));
    let visChanged = false;
    asm.flight.clear();
    for (const it of plan.items) {
      const n = asm.nodes.get(it.partId);
      const pending = asm.time <= it.start;
      if (pending !== asm.pending.has(it.partId)) { visChanged = true; if (pending) asm.pending.add(it.partId); else asm.pending.delete(it.partId); }
      if (pending || asm.time >= it.end) n.node.position.copy(n.home.pos);
      else {
        const k = (asm.time - it.start) / (it.end - it.start);
        n.node.position.lerpVectors(n.from, n.home.pos, easeOutCubic(k));
        asm.flight.set(it.partId, k);
      }
    }
    m.root.updateMatrixWorld(true);
    if (visChanged) this._applyVisibility();
    this._asmMaterials();
    if (this._selected) this._updateSelectionBox();
    this.requestRender();
    // events
    const loc = locate(plan, asm.time);
    const prevStage = asm.stageIndex;
    asm.stageIndex = loc.stageIndex; asm.itemIndex = loc.itemIndex;
    const key = `${loc.stageIndex}|${loc.itemIndex}`;
    if (key !== asm.key) {
      asm.key = key;
      const info = this._asmStepInfo();
      if (playing && loc.stageIndex !== prevStage && plan.stages[loc.stageIndex]?.camera) this.setCamera(plan.stages[loc.stageIndex].camera);
      this._emit('assemblyStep', info);
    }
    this._emit('assemblyChange', this.getAssemblyState());
    if (asm.time >= plan.duration && !wasDone) this._emit('assemblyComplete', { total: plan.items.length, duration: plan.duration });
  }
  _asmStepInfo() {
    const asm = this.model.asm, plan = asm.plan, s = plan.stages[asm.stageIndex], it = plan.items[asm.itemIndex];
    return {
      stage: asm.stageIndex, stageId: s?.id ?? null, stageName: s?.name ?? null, stageDescription: s?.description ?? '',
      partId: it?.partId ?? null, partIndex: it ? it.index : -1, indexInStage: it ? it.indexInStage : -1, total: plan.items.length,
      installed: plan.items.filter((x) => asm.time >= x.end).length,
    };
  }
  /** Fade + highlight clones for parts in flight; meshes that landed get their effective material back. */
  _asmMaterials() {
    const m = this.model, asm = m.asm;
    for (const [mesh, c] of asm.fade) {
      if (asm.flight.has(mesh.userData.partId)) continue;
      mesh.material = this._effectiveMaterial(mesh);
      c.dispose();
      asm.fade.delete(mesh);
    }
    const hl = new THREE.Color(ASSEMBLY_HIGHLIGHT);
    for (const [pid, k] of asm.flight) {
      const alpha = smoothstep(0, 0.6, k), pulse = asm.highlight === false ? 0 : Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.45;
      for (const mesh of m.partMeshes.get(pid) || []) {
        const base = this._effectiveMaterial(mesh);
        let c = asm.fade.get(mesh);
        if (!c || c.userData.asmBase !== base) {
          c?.dispose();
          const ud = base.userData; base.userData = {}; // skip the JSON copy of userData (textures) in clone()
          try { c = base.clone(); } finally { base.userData = ud; }
          c.userData = { asmBase: base, asmFade: true };
          c.name = `${base.name}__assembly`;
          c.transparent = true;
          asm.fade.set(mesh, c);
        }
        c.opacity = base.opacity * alpha;
        c.depthWrite = alpha > 0.98 && base.depthWrite;
        if (c.emissive && base.emissive) {
          c.emissive.copy(base.emissive).multiplyScalar(base.emissiveIntensity ?? 1).lerp(hl, pulse);
          c.emissiveIntensity = 1;
        }
        mesh.material = c;
      }
    }
  }
  _assemblyFrame(now) {
    const asm = this.model.asm;
    if (asm.hold) { // looping: hold the finished car for a moment, then restart
      if (now < asm.hold) return true;
      asm.hold = 0; asm.last = now;
      this._asmSet(0, { playing: true });
      return true;
    }
    const dt = asm.last === null ? 0 : Math.min(0.1, Math.max(0, now - asm.last) / 1000);
    asm.last = now;
    const t = asm.time + dt * asm.speed;
    if (t >= asm.plan.duration) {
      if (asm.loop) { this._asmSet(asm.plan.duration, { playing: true }); asm.hold = now + 1500; return true; }
      asm.playing = false;
      this._asmSet(asm.plan.duration, { playing: true });
      return false;
    }
    this._asmSet(t, { playing: true });
    return true;
  }

  /**
   * getAssemblySequence() -> [{ index, id, stage, name, description, camera, from_mm, per_part_s, parts, missing, derived,
   * start, end, start_s, end_s }]. Parts not listed in any stage form a final derived "Remaining parts" stage. start/end
   * are fractions of the whole build (the timeline used by setAssemblyProgress), start_s/end_s seconds at 1x.
   */
  getAssemblySequence() {
    const m = this._requireModel();
    const plan = m.asm?.plan || this._asmPlan();
    return plan.stages.map((s) => ({
      index: s.index, id: s.id, stage: s.stage, name: s.name, description: s.description, camera: s.camera, from_mm: [...s.from_mm],
      per_part_s: s.per_part_s, parts: [...s.parts], missing: [...s.missing], derived: s.derived,
      start: s.start / plan.duration, end: s.end / plan.duration, start_s: s.start, end_s: s.end,
    }));
  }
  /** getAssemblyState() -> { active, playing, speed, loop, progress, time_s, duration_s, stage, stageId, stageName, partId, partIndex, total, installed, inFlight } */
  getAssemblyState() {
    const m = this._requireModel(), asm = m.asm;
    if (!asm) {
      const plan = this._asmPlan();
      return { active: false, playing: false, speed: 1, loop: false, progress: 1, time_s: plan.duration, duration_s: plan.duration,
        stage: -1, stageId: null, stageName: null, stageDescription: '', partId: null, partIndex: -1, indexInStage: -1, total: plan.items.length, installed: plan.items.length, inFlight: [] };
    }
    return { active: true, playing: asm.playing, speed: asm.speed, loop: asm.loop, progress: asm.time / asm.plan.duration, time_s: asm.time,
      duration_s: asm.plan.duration, ...this._asmStepInfo(), inFlight: [...asm.flight].map(([partId, k]) => ({ partId, k })) };
  }
  /** isAssembling() -> true while assembly mode is active (from the first assembly call until stopAssembly()). */
  isAssembling() { return !!this._requireModel().asm; }
  /**
   * setAssemblyProgress(0..1): deterministic, scrub-able position over the whole build. 0 = nothing installed,
   * 1 = every part installed at its exact home transform. Enters assembly mode (explode reset to 0) and keeps playing
   * if it was playing. Returns getAssemblyState().
   */
  setAssemblyProgress(t) {
    checkUnit(t, 'setAssemblyProgress');
    const asm = this._asmEnter();
    asm.last = null; asm.hold = 0;
    this._asmSet(t * asm.plan.duration);
    return this.getAssemblyState();
  }
  /**
   * setAssemblyStep(stageIndex, partIndex?): jumps to the start of a stage (its title hold: earlier stages installed,
   * nothing of this one yet) or, with partIndex, to the moment that part has just been installed (it stays the current part).
   */
  setAssemblyStep(stageIndex, partIndex) {
    const m = this._requireModel();
    const plan = m.asm?.plan || this._asmPlan();
    assert(Number.isInteger(stageIndex) && stageIndex >= 0 && stageIndex < plan.stages.length,
      `setAssemblyStep: stageIndex must be an integer in [0, ${plan.stages.length - 1}], got ${JSON.stringify(stageIndex)}`, RangeError);
    const s = plan.stages[stageIndex];
    if (partIndex !== undefined && partIndex !== null) {
      assert(Number.isInteger(partIndex) && partIndex >= 0 && partIndex < s.parts.length,
        `setAssemblyStep: partIndex must be an integer in [0, ${s.parts.length - 1}] for stage "${s.id}", got ${JSON.stringify(partIndex)}`, RangeError);
    }
    const asm = this._asmEnter();
    asm.last = null; asm.hold = 0;
    const p = asm.plan.stages[stageIndex];
    const time = partIndex === undefined || partIndex === null ? p.start + STAGE_GAP_S / 2 : asm.plan.items.find((it) => it.stageIndex === stageIndex && it.indexInStage === partIndex).end;
    this._asmSet(time);
    return this.getAssemblyState();
  }
  /** playAssembly({ speed = 1, loop = false }): plays from the current position (from the start when finished). */
  playAssembly(opts = {}) {
    assert(opts && typeof opts === 'object' && !Array.isArray(opts), 'playAssembly: expected an options object like { speed, loop }', TypeError);
    for (const k of Object.keys(opts)) assert(['speed', 'loop'].includes(k), `playAssembly: unknown option "${k}" (allowed: speed, loop)`, TypeError);
    const { speed = 1, loop = false } = opts;
    assert(typeof speed === 'number' && Number.isFinite(speed) && speed > 0 && speed <= PLAY_SPEED_MAX, `playAssembly: speed must be a number in (0, ${PLAY_SPEED_MAX}], got ${JSON.stringify(speed)}`, RangeError);
    assert(typeof loop === 'boolean', 'playAssembly: loop must be a boolean', TypeError);
    const asm = this._asmEnter();
    asm.speed = speed; asm.loop = loop; asm.last = null; asm.hold = 0;
    if (asm.time >= asm.plan.duration) this._asmSet(0, { playing: true });
    else if (asm.key === null) this._asmSet(asm.time, { playing: true });
    asm.playing = true;
    this._emit('assemblyChange', this.getAssemblyState());
    this.requestRender();
    return this.getAssemblyState();
  }
  /** pauseAssembly(): stops the playback clock (the scene stays where it is). Returns getAssemblyState(). */
  pauseAssembly() {
    const asm = this._requireModel().asm;
    if (asm && asm.playing) { asm.playing = false; asm.hold = 0; this._emit('assemblyChange', this.getAssemblyState()); }
    return this.getAssemblyState();
  }
  /** stopAssembly(): leaves assembly mode: every part back at its exact original transform and material, previous visibility restored. */
  stopAssembly() {
    const m = this._requireModel(), asm = m.asm;
    if (!asm) return false;
    asm.playing = false;
    this._asmRestoreTransforms();
    for (const [mesh, c] of asm.fade) { mesh.material = this._effectiveMaterial(mesh); c.dispose(); }
    for (const [mesh, vis] of asm.meshVis) mesh.visible = vis;
    m.hidden = new Set(asm.saved.hidden);
    m.isolated = asm.saved.isolated;
    m.asm = null;
    this._refreshMaterials();
    this._applyVisibility();
    if (this._selected) this._updateSelectionBox();
    this.requestRender();
    this._emit('assemblyChange', this.getAssemblyState());
    this._emit('visibilityChange', { assembly: false });
    return true;
  }
  /** setAssemblyHighlight(bool): emissive pulse on parts in flight (default on). */
  setAssemblyHighlight(on) {
    assert(typeof on === 'boolean', 'setAssemblyHighlight: expected a boolean', TypeError);
    this._assemblyHighlight = on;
    if (this.model?.asm) { this.model.asm.highlight = on; this._asmMaterials(); this.requestRender(); }
  }

  // ------------------------------------------------------------------ part focus, dimensions, catalog
  /** World box of a part's own meshes (child parts excluded); visible ones only unless none is shown. */
  _partBox(pid, space = null) {
    const m = this.model, b = new THREE.Box3(), tmp = new THREE.Box3(), M = new THREE.Matrix4();
    const meshes = m.partMeshes.get(pid) || [];
    m.root.updateMatrixWorld(true);
    const inv = space ? new THREE.Matrix4().copy(space.matrixWorld).invert() : null;
    for (const mesh of meshes) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      M.copy(mesh.matrixWorld);
      if (inv) M.premultiply(inv);
      b.union(tmp.copy(mesh.geometry.boundingBox).applyMatrix4(M));
    }
    if (b.isEmpty() && m.partNodes.has(pid)) b.setFromObject(m.partNodes.get(pid));
    return b;
  }
  /**
   * Part dimensions in mm: spec dimensions_mm when given, else the part's bounding box in the spec frame
   * (length = X fore-aft, width = Z, height = Y). -> { length, width, height, source: 'spec'|'bbox' } or null.
   */
  _partDimensions(pid) {
    const m = this.model;
    const sp = (m.spec?.parts || []).find((p) => p.id === pid);
    const d = sp?.dimensions_mm;
    if (d && ['length', 'width', 'height'].every((k) => Number.isFinite(d[k])) && (d.length > 0 || d.width > 0 || d.height > 0)) {
      return { length: d.length, width: d.width, height: d.height, source: 'spec' };
    }
    if (!m.partNodes.has(pid)) return null;
    const b = this._partBox(pid, m.root);
    if (b.isEmpty()) return null;
    const s = b.getSize(new THREE.Vector3()).multiplyScalar(1000);
    return { length: Math.round(s.x), width: Math.round(s.z), height: Math.round(s.y), source: 'bbox' };
  }
  /**
   * focusPart(id, { animate, margin = 1.6 }): frames the camera on a part (keeps the current viewing direction; switches
   * an orthographic view back to perspective). Throws for unknown parts or parts not in the model. Returns getPart(id).
   */
  focusPart(id, { animate = !this.opts.capture, margin = 1.6 } = {}) {
    const m = this._requireModel();
    assert(typeof id === 'string' && id, 'focusPart: id must be a non-empty string', TypeError);
    assert(m.parts.has(id), `focusPart: unknown part "${id}"`);
    assert(m.partNodes.has(id), `focusPart: part "${id}" is not in the model (spec only)`);
    assert(typeof margin === 'number' && Number.isFinite(margin) && margin >= 1 && margin <= 10, 'focusPart: margin must be a number in [1, 10]', RangeError);
    const box = this._partBox(id);
    const c = box.getCenter(new THREE.Vector3());
    const radius = Math.max(0.05, box.getSize(new THREE.Vector3()).length() / 2);
    if (this.camera !== this.perspCamera) {
      const pos = this.camera.position.clone();
      this.camera = this.perspCamera; this.controls.object = this.perspCamera;
      this.perspCamera.position.copy(pos);
    }
    if (this.perspCamera.fov !== 35) { this.perspCamera.fov = 35; this.perspCamera.updateProjectionMatrix(); }
    this.controls.enabled = !this.opts.capture;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    const dir = this.perspCamera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-8) dir.set(0.95, 0.42, 1);
    dir.normalize();
    const fov = THREE.MathUtils.degToRad(this.perspCamera.fov);
    const hfov = 2 * Math.atan(Math.tan(fov / 2) * this.perspCamera.aspect);
    // small parts keep some context around them (0.9 m minimum at the default margin)
    const dist = Math.max((radius / Math.sin(Math.min(fov, hfov) / 2)) * 1.15, 0.9) * (margin / 1.6);
    this.controls.minDistance = Math.min(this.controls.minDistance, dist * 0.5, 0.05 + dist * 0.5);
    const pos = c.clone().addScaledVector(dir, dist);
    if (pos.y < 0.05) pos.y = 0.05;
    const fromPos = this.perspCamera.position.clone(), fromTarget = this.controls.target.clone();
    this._cameraView = null;
    const place = (k) => {
      this.perspCamera.position.lerpVectors(fromPos, pos, k);
      this.controls.target.lerpVectors(fromTarget, c, k);
      this.perspCamera.lookAt(this.controls.target);
    };
    if (animate) this._animate(600, place);
    else { place(1); this.controls.update(); this.requestRender(); }
    this._emit('focusChange', { id, center: c.toArray(), distance: dist });
    this._emit('cameraChange', { view: null, projection: 'perspective', part: id });
    return this.getPart(id);
  }
  /**
   * loadCatalog() -> Promise<catalog | null>: models/<id>/catalog.json (spec.catalog_ref overrides the path), cached per
   * model. Diagram image paths are resolved to absolute URLs (image_url). Only fetched when spec.catalog_ref is set or a
   * part has catalog refs; a missing or malformed file resolves to null.
   */
  async loadCatalog() {
    const m = this._requireModel();
    if (m.catalog !== undefined) return m.catalog;
    if (!m.catalogPromise) {
      const wanted = typeof m.spec?.catalog_ref === 'string' || [...m.parts.values()].some((p) => p.catalog.refs.length);
      const url = new URL(m.spec?.catalog_ref || 'catalog.json', m.baseUrl).href;
      m.catalogPromise = (async () => {
        if (!wanted) return null;
        try {
          const cat = await this._fetchJSON(url, true);
          if (!cat || !Array.isArray(cat.categories)) return null;
          for (const c of cat.categories) {
            if (!Array.isArray(c.diagrams)) c.diagrams = [];
            for (const d of c.diagrams) {
              if (!Array.isArray(d.parts)) d.parts = [];
              d.image_url = typeof d.image === 'string' && d.image ? new URL(d.image, url).href : null;
            }
          }
          return cat;
        } catch { return null; }
      })().then((cat) => { if (this.model === m) m.catalog = cat; return cat; });
    }
    return m.catalogPromise;
  }
  /** Catalog diagram for a part's catalog ref ({ slug, diagram }) -> { category, diagram } or null (needs loadCatalog()). */
  catalogDiagramFor(ref) {
    const cat = this._requireModel().catalog;
    if (!cat || !ref) return null;
    const c = cat.categories.find((x) => x.slug === ref.slug) || cat.categories.find((x) => x.category === ref.category);
    const d = c?.diagrams.find((x) => x.index === ref.diagram) || (ref.diagram == null ? c?.diagrams[0] : null);
    return c && d ? { category: c, diagram: d } : null;
  }

  // ------------------------------------------------------------------ picking
  _installPicking() {
    const ray = new THREE.Raycaster();
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      down = null;
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.pickAt(ndc.x, ndc.y);
    });
    this._ray = ray;
  }
  /** pickAt(ndcX, ndcY): raycasts, selects and emits partClick. Returns part info or null. */
  pickAt(x, y) {
    const m = this.model;
    if (!m) return null;
    this._ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hits = this._ray.intersectObjects(m.meshes, false);
    const hit = hits.find((h) => this._isShown(h.object) && h.object.material !== this._ghostMaterial && !h.object.material.userData?.xray);
    if (!hit) { this.select(null); return null; }
    const info = this.select(hit.object.userData.partId);
    this._emit('partClick', { ...info, point: hit.point.toArray() });
    return info;
  }
  /** select(partId|null): highlights a part and returns its info. */
  select(partId) {
    if (partId === null) { this._selected = null; this._selectionBox.visible = false; this.requestRender(); return null; }
    const info = this.getPart(partId);
    this._selected = partId;
    this._updateSelectionBox();
    return info;
  }
  _updateSelectionBox() {
    const node = this.model.partNodes.get(this._selected);
    if (!node) { this._selectionBox.visible = false; return; }
    this._selectionBox.box.setFromObject(node);
    this._selectionBox.visible = true;
    this.requestRender();
  }
  /** getPart(id) -> { id, name, assembly, materialId, materialClass, paintable, paintZone, provenance, confidence, gauge, ... } */
  getPart(id) {
    const m = this._requireModel();
    assert(typeof id === 'string', 'getPart: id must be a string', TypeError);
    const p = m.parts.get(id);
    assert(p, `getPart: unknown part "${id}"`);
    const meshes = m.partMeshes.get(id) || [];
    return { ...p, catalog: { refs: p.catalog.refs.map((r) => ({ ...r })), note: p.catalog.note }, currentMaterial: meshes[0]?.userData.__base?.name ?? null, dimensions: this._partDimensions(id) };
  }

  /** Static description of the loaded model for building UIs. */
  getModelInfo() {
    const m = this._requireModel();
    const specAsm = m.spec?.assemblies?.length ? m.spec.assemblies : [...m.assemblies.keys()].map((id) => ({ id }));
    const assemblies = specAsm.map((a) => ({
      id: a.id, name: a.name || ASSEMBLY_NAMES[a.id] || a.id, inModel: m.assemblies.has(a.id),
      parts: [...m.parts.values()].filter((p) => p.assembly === a.id).map((p) => p.id),
    }));
    for (const id of m.assemblies.keys()) if (!assemblies.some((a) => a.id === id)) assemblies.push({ id, name: ASSEMBLY_NAMES[id] || id, inModel: true, parts: [] });
    const matOpt = (id) => { const d = m.matDefs.get(id); return d ? { id, name: d.name, color: d.pbr?.baseColor } : null; };
    return {
      id: m.id, name: m.name, vehicle: m.spec?.vehicle || null,
      assemblies,
      parts: [...m.parts.values()],
      closures: this.listClosures(),
      paintZones: Object.keys(m.zonesDef),
      paintZoneInfo: Object.entries(m.zonesDef).map(([id, z]) => ({ id, label: z.label || null, material: z.material, split: z.split || null, base: z.split ? (z.base || 'body') : null })),
      finishes: FINISH_ORDER.filter((f) => m.finishes[f]).concat(Object.keys(m.finishes).filter((f) => !FINISH_ORDER.includes(f)))
        .map((id) => ({ id, label: m.finishes[id].label || id })),
      presets: this.getPaintPresets().filter((p) => p.kind === 'single'),
      twoTonePresets: this.getPaintPresets().filter((p) => p.kind === 'two_tone'),
      materialSlots: this.listMaterialSlots(),
      variants: this.listVariants(),
      materialZones: m.slots.size ? {} : Object.fromEntries(Object.entries(MATERIAL_ZONES).map(([z, d]) => [z, {
        label: d.label,
        options: d.materials.map(matOpt).filter(Boolean),
        parts: [...new Set(this._meshesForTarget(z, 'getModelInfo').map((x) => x.userData.partId))],
        current: m.materialOverrides[z] || null,
      }])),
      structuralLegend: this.getStructuralLegend(),
      environments: Object.entries(ENVIRONMENTS).map(([id, e]) => ({ id, label: e.label })),
      cameras: [...CAMERA_VIEWS],
      lampFunctions: this.listLampFunctions(),
      turnModes: [...TURN_MODES],
      lightSequences: [...LIGHT_SEQUENCES],
      scenes: [...SCENES],
    };
  }

  // ------------------------------------------------------------------ screenshot / state
  /** screenshot({ width, height, transparent }) -> Promise<Blob> (PNG) */
  async screenshot({ width, height, transparent = false } = {}) {
    this._requireModel();
    const el = this.container || this.canvas;
    const w0 = Math.max(1, el.clientWidth), h0 = Math.max(1, el.clientHeight);
    width = width ?? w0; height = height ?? h0;
    for (const [k, v] of [['width', width], ['height', height]]) {
      assert(Number.isInteger(v) && v >= 16 && v <= 8192, `screenshot: ${k} must be an integer in [16, 8192]`, RangeError);
    }
    assert(typeof transparent === 'boolean', 'screenshot: transparent must be a boolean', TypeError);
    const pr = this.renderer.getPixelRatio();
    const bg = this.scene.background;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this._updateProjection(width / height);
    const catcherVis = this._catcher.visible, groundVis = this._nightGround.visible;
    if (transparent) { this.scene.background = null; this._catcher.visible = false; this._nightGround.visible = false; }
    // Bloom composites over an opaque background, so transparent shots skip it.
    if (this._bloom && this._composer && !transparent) { this._sizeComposer(width, height, 1); this._draw(); }
    else this.renderer.render(this.scene, this.camera);
    const blob = await new Promise((res, rej) => this.canvas.toBlob((b) => (b ? res(b) : rej(new Error('screenshot failed'))), 'image/png'));
    this.scene.background = bg;
    this._catcher.visible = catcherVis; this._nightGround.visible = groundVis;
    this.renderer.setPixelRatio(pr);
    this._onResize();
    this._draw();
    return blob;
  }

  /** Serialisable viewer state. */
  exportState() {
    const m = this._requireModel();
    const paint = {};
    for (const [z, p] of Object.entries(m.paint)) paint[z] = p ? { color: p.color, finish: p.finish, ...(Object.keys(p.overrides).length ? { params: { ...p.overrides } } : {}) } : null;
    const open = {};
    for (const pv of m.pivots.values()) if (pv.t > 0) open[pv.id] = +pv.t.toFixed(3);
    return {
      v: 1, model: m.id, paint,
      materials: { ...m.materialOverrides },
      variants: Object.fromEntries([...m.variants.values()].filter((v) => v.current !== v.default).map((v) => [v.id, v.current])),
      // during assembly the user's visibility state is parked and restored by stopAssembly()
      hidden: [...(m.asm ? m.asm.saved.hidden : m.hidden)],
      isolated: (m.asm ? m.asm.saved.isolated : m.isolated)?.id ?? null,
      xray: m.xray, structure: m.structure, explode: m.explode, open,
      environment: this._envName, exposure: this._exposure,
      camera: this.getCamera(),
      lights: { master: this._lights.master, headlights: this._lights.headlights, functions: { ...this._lights.functions }, turnSignal: this._lights.turnSignal },
      scene: this._sceneMode, bloom: this.getBloomMode(),
    };
  }

  /** Applies a state from exportState() (object or JSON string). Unknown keys are rejected. */
  async importState(state) {
    if (typeof state === 'string') {
      try { state = JSON.parse(state); } catch { throw new TypeError('importState: invalid JSON'); }
    }
    assert(state && typeof state === 'object' && !Array.isArray(state), 'importState: expected an object', TypeError);
    const allowed = ['v', 'model', 'paint', 'materials', 'hidden', 'isolated', 'xray', 'structure', 'explode', 'open', 'environment', 'exposure', 'camera', 'lights', 'scene', 'bloom', 'variants'];
    for (const k of Object.keys(state)) assert(allowed.includes(k), `importState: unknown key "${k}"`, TypeError);
    if (state.model && state.model !== this.model?.id) await this.loadModel(state.model);
    const m = this._requireModel();
    if (state.environment && state.environment !== this._envName) await this.setEnvironment(state.environment);
    if (state.exposure !== undefined) this.setExposure(state.exposure);
    if (state.scene !== undefined) this.setScene(state.scene);
    if (state.bloom !== undefined) this.setBloom(state.bloom);
    if (state.lights !== undefined) {
      const L = state.lights;
      assert(L && typeof L === 'object' && !Array.isArray(L), 'importState: lights must be an object', TypeError);
      for (const k of Object.keys(L)) assert(['master', 'headlights', 'functions', 'turnSignal'].includes(k), `importState: unknown lights key "${k}"`, TypeError);
      if (L.master !== undefined) this.setLights(L.master, { headlights: L.headlights ?? true });
      if (L.functions !== undefined) {
        assert(L.functions && typeof L.functions === 'object', 'importState: lights.functions must be an object', TypeError);
        for (const [fn, on] of Object.entries(L.functions)) this.setLight(fn, on);
      }
      if (L.turnSignal !== undefined) this.setTurnSignal(L.turnSignal);
    }
    for (const [zone, p] of Object.entries(state.paint || {})) {
      if (p === null) { // an unset split zone ("same as body"); ignored when this model has no such zone
        if (m.zonesDef[zone]) this.clearPaintZone(zone);
        continue;
      }
      assert(typeof p === 'object', `importState: paint.${zone} must be an object or null`, TypeError);
      this.setPaint({ zone, color: p.color, finish: p.finish });
      if (p.params) this.setPaint({ zone, params: p.params });
    }
    if (state.variants !== undefined) {
      assert(state.variants && typeof state.variants === 'object' && !Array.isArray(state.variants), 'importState: variants must be an object', TypeError);
      for (const v of m.variants.values()) if (!(v.id in state.variants) && v.current !== v.default) this.setVariant(v.id, null);
      for (const [slot, choice] of Object.entries(state.variants)) this.setVariant(slot, choice);
    }
    if (state.materials) {
      assert(typeof state.materials === 'object' && !Array.isArray(state.materials), 'importState: materials must be an object', TypeError);
      for (const id of m.slots.keys()) if (!(id in state.materials) && m.slots.get(id).current !== m.slots.get(id).default) this.setMaterial(id, null);
      for (const [t, id] of Object.entries(state.materials)) this.setMaterial(t, id);
    }
    if (state.hidden) {
      assert(Array.isArray(state.hidden), 'importState: hidden must be an array', TypeError);
      for (const key of [...m.hidden]) { const id = key.split(':')[1]; this.setVisible(id, true); }
      for (const key of state.hidden) this.setVisible(String(key).replace(/^(asm|part):/, ''), false);
    }
    if (state.isolated !== undefined) this.isolate(state.isolated);
    if (state.xray !== undefined) this.setXray(state.xray);
    if (state.structure !== undefined) this.setStructureView(state.structure);
    if (state.explode !== undefined) this.setExplode(state.explode);
    if (state.open) {
      for (const pv of m.pivots.values()) if (!(pv.id in state.open)) await this.setOpen(pv.id, 0, { animate: false });
      for (const [id, t] of Object.entries(state.open)) await this.setOpen(id, t, { animate: false });
    }
    if (state.camera) {
      const c = state.camera;
      if (c.view && !c.position) this.setCamera(c.view, { projection: c.projection || 'perspective', animate: false });
      else if (c.position && c.target) {
        assert(c.position.length === 3 && c.target.length === 3 && [...c.position, ...c.target].every(Number.isFinite), 'importState: camera position/target must be [x,y,z]', TypeError);
        if (c.view) this.setCamera(c.view, { projection: c.projection || 'perspective', animate: false });
        this.camera.position.fromArray(c.position);
        this.controls.target.fromArray(c.target);
        this.camera.lookAt(this.controls.target);
        this.controls.update();
      }
    }
    this.requestRender();
    return this.exportState();
  }

  dispose() {
    clearTimeout(this._lampTimer);
    this._composer?.dispose();
    this._unload();
    this._resizeObserver.disconnect();
    window.removeEventListener('resize', this._resize);
    this.controls.dispose();
    this._env?.dispose();
    this.renderer.dispose();
  }
}

export default VehicleViewer;
