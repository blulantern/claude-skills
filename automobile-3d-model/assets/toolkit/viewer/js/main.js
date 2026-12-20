// Viewer page bootstrap: URL params, hash state, capture mode.
import { VehicleViewer, ORTHO_VIEWS } from './viewer.js';
import { FINISH_ORDER } from './paint.js';
import { buildUI } from './ui.js';
import { buildPartsBrowser } from './parts-ui.js';
import { createOutlineLoader } from './outline-loader.js';

const q = new URLSearchParams(location.search);
const capture = q.get('capture') === '1';
const registryUrl = q.get('registry') || '/models/registry.json';
const stage = document.getElementById('stage');
const loading = document.getElementById('loading');
const errorBox = document.getElementById('error');
document.body.classList.toggle('capture', capture);

function showError(err) {
  const msg = err?.message || String(err);
  errorBox.querySelector('.msg').textContent = msg;
  errorBox.hidden = false;
  if (!capture) clearTimeout(showError.t), (showError.t = setTimeout(() => { errorBox.hidden = true; }, 6000));
}
errorBox.querySelector('button').addEventListener('click', () => { errorBox.hidden = true; });

/**
 * "color:finish", "#hex", "finish" or a preset id (single or two-tone) -> setPaint options. `finishes` are the finish ids
 * of the loaded model; anything else that is not a colour is taken as a preset id (setPaint validates it). For the
 * split (lower) zone, "none" / "same" clears it: { color: null }.
 */
export function parsePaintParam(str, finishes = FINISH_ORDER, { zone } = {}) {
  if (!str) return null;
  const s = decodeURIComponent(str).trim();
  const z = zone ? { zone } : {};
  if (zone && (s === 'none' || s === 'same')) return { ...z, color: null };
  const [a, b] = s.split(':');
  const isColor = (x) => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(x || '');
  if (b !== undefined) return { ...z, color: a.startsWith('#') ? a : `#${a}`, finish: b };
  if (isColor(a)) return { ...z, color: a.startsWith('#') ? a : `#${a}` };
  return finishes.includes(a) ? { ...z, finish: a } : { ...z, preset: a };
}
/** paint= then paint2= (the split zone, e.g. lower body for two-tone). */
function applyPaintParams(viewer, paint, paint2) {
  const finishes = viewer.getModelInfo().finishes.map((f) => f.id);
  if (paint) viewer.setPaint(typeof paint === 'string' ? parsePaintParam(paint, finishes) : paint);
  if (paint2) {
    const zone = viewer.getModelInfo().paintZoneInfo.find((z) => z.split && z.base === 'body')?.id;
    if (!zone) throw new Error('paint2: this model has no two-tone (split) paint zone');
    viewer.setPaint(typeof paint2 === 'string' ? parsePaintParam(paint2, finishes, { zone }) : { zone, ...paint2 });
  }
}

const encodeState = (s) => btoa(unescape(encodeURIComponent(JSON.stringify(s)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decodeState = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));

async function main() {
  const viewer = await VehicleViewer.create(stage, { registryUrl, capture, environment: q.get('env') || 'studio', glb: q.get('full') === '1' ? 'full' : 'min' });
  // per-model loading graphic: the side-view outline with a light running along it (js/outline-loader.js); the text
  // phase + bar stay as the fallback before the registry answers. Switching models later shows it over the stage.
  const outlineLoader = createOutlineLoader(loading);
  let booted = false;
  viewer.on('progress', (e) => {
    const { phase, progress } = e;
    loading.querySelector('.bar span').style.width = `${Math.round((progress || 0) * 100)}%`;
    loading.querySelector('.phase').textContent = phase === 'model' ? 'Loading model…' : phase === 'done' ? 'Ready' : 'Loading…';
    if (capture) return;
    outlineLoader.update(e);
    loading.classList.toggle('has-outline', phase === 'model');
    if (phase === 'model' && booted) { loading.hidden = false; loading.classList.add('switching'); }
    if (phase === 'done' && booted) { loading.hidden = true; loading.classList.remove('switching'); }
  });
  viewer.on('error', (e) => { outlineLoader.hide(); if (booted) loading.hidden = true; showError(e); });

  let state = null;
  const m = location.hash.match(/^#s=([\w-]+)/);
  if (m && !capture) { try { state = decodeState(m[1]); } catch { showError(new Error('Ignoring malformed share link')); } }

  let modelId = q.get('model') || state?.model;
  if (!modelId) modelId = (await viewer.listModels())[0]?.id;
  if (!modelId) throw new Error(`No models in registry ${registryUrl}`);
  await viewer.loadModel(modelId);
  loading.hidden = true;
  booted = true;

  if (capture) return setupCapture(viewer);

  // source data (provenance, source refs, confidence) only with the model-manager tools on (MODEL_MANAGER_TOOLS in .env);
  // static hosting has no /api/config, so it stays hidden there
  const sourceData = await fetch('/api/config').then((r) => (r.ok ? r.json() : {})).then((c) => c.managerTools === true).catch(() => false);
  const ui = buildUI(viewer, { panel: document.getElementById('panel'), infoCard: document.getElementById('info'), onError: showError, registryUrl, sourceData });
  const partsToggle = document.getElementById('parts-toggle');
  partsToggle.hidden = false;
  buildPartsBrowser(viewer, { toggle: partsToggle, onError: showError, sourceData });
  if (state) {
    try { await viewer.importState(state); ui.rebuild(); } catch (e) { showError(e); }
  } else {
    try {
      applyPaintParams(viewer, q.get('paint'), q.get('paint2'));
      applyLightParams(viewer, { lights: q.get('lights'), scene: q.get('scene'), bloom: q.get('bloom'), brake: q.get('brake'), reverse: q.get('reverse'), fog: q.get('fog'), glow: q.get('glow'), signal: q.get('signal') });
      for (const [slot, id] of Object.entries(parsePairsParam(q.get('variants'), 'variants'))) viewer.setVariant(slot, id);
      for (const [slot, id] of Object.entries(parseMaterialsParam(q.get('materials')))) viewer.setMaterial(slot, id);
    } catch (e) { showError(e); }
  }
  // #assembly=0.42 (alone or after #s=...&): open the assembly simulation at that progress.
  const asmHash = location.hash.match(/(?:^#|&)assembly=([0-9.]+)/);
  if (asmHash) {
    try { viewer.setAssemblyProgress(Math.min(1, Math.max(0, Number(asmHash[1])))); } catch (e) { showError(e); }
  }
  // URL hash keeps the shareable state current (plus &assembly=<progress> while the assembly simulation is open).
  let t;
  const writeHash = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const st = viewer.getAssemblyState();
      const asm = st.active ? `&assembly=${+st.progress.toFixed(4)}` : '';
      history.replaceState(null, '', `${location.pathname}${location.search}#s=${encodeState(viewer.exportState())}${asm}`);
    }, 250);
  };
  viewer.on('change', writeHash);
  viewer.on('assemblyChange', (st) => { if (!st.playing) writeHash(); });
  window.__ready = true;
}

const flag = (v) => v === true || v === '1' || v === 'on' || v === 'true';
/**
 * lights=on|off, scene=day|night, bloom=0|1|auto, brake=1, reverse=1, fog=1, glow=0|1 (grille glow), signal=left|right|hazard
 * (URL params or __capture options). A signal set here is held steady (lit) so stills are deterministic.
 */
function applyLightParams(viewer, { lights, scene, bloom, brake, reverse, fog, glow, signal }) {
  if (scene) viewer.setScene(scene);
  if (bloom !== undefined && bloom !== null) viewer.setBloom(bloom === 'auto' ? 'auto' : flag(bloom));
  if (lights !== undefined && lights !== null) {
    const on = lights === true || lights === 'on' || lights === '1';
    if (!on && !(lights === false || lights === 'off' || lights === '0')) throw new Error(`lights must be "on" or "off", got ${JSON.stringify(lights)}`);
    viewer.setLights(on);
  }
  if (brake !== undefined && brake !== null) viewer.setBrake(flag(brake));
  if (reverse !== undefined && reverse !== null) viewer.setReverse(flag(reverse));
  if (fog !== undefined && fog !== null) viewer.setLight('fog', flag(fog));
  if (glow !== undefined && glow !== null) viewer.setLight('grille_glow', flag(glow));
  if (signal !== undefined && signal !== null) viewer.setTurnSignal(signal, { steady: capture });
}

/** "slot:value,slot:value" (or an object) -> { slot: value } */
export function parsePairsParam(v, name = 'materials', what = name === 'variants' ? 'choiceId' : 'materialId') {
  if (!v) return {};
  if (typeof v === 'object') return v;
  return Object.fromEntries(decodeURIComponent(v).split(',').filter(Boolean).map((pair) => {
    const i = pair.indexOf(':');
    if (i < 1) throw new Error(`${name}: expected slot:${what}, got "${pair}"`);
    return [pair.slice(0, i), pair.slice(i + 1)];
  }));
}
/** "slot:materialId,..." -> { slot: materialId } */
export const parseMaterialsParam = (v) => parsePairsParam(v, 'materials');

function nextFrame() { return new Promise((r) => requestAnimationFrame(() => r())); }

async function setupCapture(viewer) {
  // window.__capture({ view, paint, paint2, structure, explode, open, environment, lights, scene, bloom, brake, reverse, fog,
  //   glow, signal, materials, variants, assembly })
  // re-renders deterministically.
  window.__capture = async (o = {}) => {
    window.__ready = false;
    if (o.environment && o.environment !== viewer.getEnvironment()) await viewer.setEnvironment(o.environment);
    applyPaintParams(viewer, o.paint, o.paint2);
    if (o.structure !== undefined) viewer.setStructureView(!!o.structure);
    if (o.explode !== undefined) viewer.setExplode(Number(o.explode));
    for (const id of o.open || []) await viewer.setOpen(id, 1, { animate: false });
    applyLightParams(viewer, o);
    for (const [slot, id] of Object.entries(parsePairsParam(o.variants, 'variants'))) viewer.setVariant(slot, id);
    for (const [slot, id] of Object.entries(parseMaterialsParam(o.materials))) viewer.setMaterial(slot, id);
    // assembly: 0..1 = build progress, 'off' = the finished car
    if (o.assembly !== undefined && o.assembly !== null) {
      if (o.assembly === 'off' || o.assembly === false) viewer.stopAssembly();
      else {
        const t = Number(o.assembly);
        if (!(t >= 0 && t <= 1)) throw new Error(`assembly must be a number in [0, 1] or "off", got ${JSON.stringify(o.assembly)}`);
        viewer.setAssemblyHighlight(false);
        viewer.setAssemblyProgress(t);
      }
    }
    const view = o.view || 'front-3q';
    viewer.setCamera(view, { projection: ORTHO_VIEWS.has(view) ? 'orthographic' : 'perspective', animate: false });
    await viewer.renderNow();
    await nextFrame(); await nextFrame();
    window.__ready = true;
    return viewer.getCamera();
  };
  await window.__capture({
    view: q.get('view') || 'front-3q',
    paint: q.get('paint') || undefined,
    paint2: q.get('paint2') || undefined,
    structure: q.get('structure') === '1' ? true : undefined,
    explode: q.get('explode') ?? undefined,
    open: q.get('open') ? q.get('open').split(',') : [],
    lights: q.get('lights') ?? undefined,
    scene: q.get('scene') ?? undefined,
    bloom: q.get('bloom') ?? undefined,
    brake: q.get('brake') ?? undefined,
    reverse: q.get('reverse') ?? undefined,
    fog: q.get('fog') ?? undefined,
    glow: q.get('glow') ?? undefined,
    signal: q.get('signal') ?? undefined,
    materials: q.get('materials') ?? undefined,
    variants: q.get('variants') ?? undefined,
    assembly: q.get('assembly') ?? undefined,
  });
}

main().catch((e) => {
  loading.hidden = true;
  showError(e);
  window.__error = e.message;
});
