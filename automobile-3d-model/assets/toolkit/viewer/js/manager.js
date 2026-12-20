// Model manager: registry cards, pipeline runner with streamed logs, spec editor, part browser. With the tools off
// (MODEL_MANAGER_TOOLS, /api/config managerTools; the default) the detail pane is a slowly rotating model preview.
import { h } from './ui.js';

const $ = (s) => document.querySelector(s);
const ID_RE = /^[a-z0-9-]+$/;
const KEY_DIMS = ['overall_length', 'overall_width_excl_mirrors', 'overall_height', 'wheelbase', 'track_front', 'track_rear',
  'front_overhang', 'rear_overhang', 'ground_clearance', 'tire_outer_diameter', 'bed_length'];
const STEPS = [['build', 'Build'], ['validate', 'Validate'], ['render', 'Render'], ['export', 'Export']];
const PHASES = ['all', 'frame', 'interior', 'exterior', 'assembly'];

let config = { modelsUrl: '/models/', registryUrl: '/models/registry.json', cli: true, managerTools: false };
let registry = { models: [] };
let current = null;
let schema = null;
let tab = 'pipeline';

const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const asset = (rel) => (rel ? new URL(rel, location.origin + config.modelsUrl).pathname : null);

async function getJSON(url) {
  const r = await fetch(url);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
  return body;
}

/** POST /api/run and stream the chunked output into a <pre>. Resolves with the exit code. */
async function runCli(cmd, args, logEl) {
  logEl.hidden = false;
  logEl.textContent += (logEl.textContent ? '\n' : '');
  const res = await fetch('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd, args }) });
  if (!res.ok) {
    const e = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    logEl.textContent += `[refused] ${e.error}\n`;
    return null;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let all = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const t = dec.decode(value, { stream: true });
    all += t;
    logEl.textContent += t;
    logEl.scrollTop = logEl.scrollHeight;
  }
  const m = all.match(/\[exit (\S+)\]\s*$/);
  return m ? m[1] : null;
}

// ------------------------------------------------------------------ cards
/** Re-reads the registry and redraws the cards without touching the detail pane (keeps logs). */
// static hosting (no /api, e.g. the Vercel site) reads the plain registry file instead of the server's annotated one
const getRegistry = () => getJSON(config.static ? config.registryUrl : '/api/registry');
async function refreshCards() {
  try { registry = await getRegistry(); } catch { return; }
  if (current) current.entry = registry.models.find((m) => m.id === current.id) || current.entry;
  renderCards();
}
async function loadRegistry() {
  try { registry = await getRegistry(); } catch (e) { registry = { models: [] }; console.info('registry:', e.message); }
  renderCards();
  const fromSel = $('#new-form [name=from]');
  fromSel.replaceChildren(h('option', { value: '' }, '(template)'), ...registry.models.map((m) => h('option', { value: m.id }, m.name || m.id)));
  if (current && !registry.models.some((m) => m.id === current.id)) current = null;
  const want = new URLSearchParams(location.search).get('model') || current?.id || registry.models[0]?.id;
  if (want && registry.models.some((m) => m.id === want)) select(want);
}

function renderCards() {
  $('#empty').hidden = registry.models.length > 0;
  $('#cards').replaceChildren(...registry.models.map((m) => {
    const thumb = m._files ? m._files.thumbnail : (m.thumbnail || null);
    const img = thumb ? h('img', { src: asset(thumb), alt: '', loading: 'lazy', onerror: (e) => { e.target.replaceWith('no render'); } }) : 'no render yet';
    return h('button', { class: 'card', 'aria-current': String(current?.id === m.id), dataset: { id: m.id }, onclick: () => select(m.id) },
      h('div', { class: 'thumb' }, img),
      h('div', {},
        h('h3', {}, m.name || m.id),
        h('div', { class: 'meta' },
          h('span', {}, h('span', { class: `status status-${m.status || 'draft'}` }, m.status || 'draft')),
          h('span', { class: 'mono' }, m.id),
          m.tri_count ? h('span', {}, `${Number(m.tri_count).toLocaleString()} triangles`) : null,
          m.updated ? h('span', {}, `updated ${new Date(m.updated).toLocaleString()}`) : null)));
  }));
}

// ------------------------------------------------------------------ detail
async function select(id) {
  const entry = registry.models.find((m) => m.id === id);
  current = { id, entry, spec: null, specError: null };
  document.querySelectorAll('.card').forEach((c) => c.setAttribute('aria-current', String(c.dataset.id === id)));
  // narrow screens show the cards as a horizontal strip: keep the selected one in view
  document.querySelector(`.card[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (config.managerTools) { try { current.spec = await getJSON(`/api/models/${id}/spec`); } catch (e) { current.specError = e.message; } }
  renderDetail();
}

const viewerHref = (id) => `index.html?model=${encodeURIComponent(id)}${config.registryUrl && config.registryUrl !== '/models/registry.json' ? `&registry=${encodeURIComponent(config.registryUrl)}` : ''}`;

function renderDetail() {
  if (!config.managerTools) return renderPreview();
  const d = $('#detail');
  d.hidden = false;
  const { id, entry } = current;
  const viewerUrl = viewerHref(id);
  const tabs = [['pipeline', 'Pipeline'], ['spec', 'Spec'], ['parts', 'Parts'], ['files', 'Files & exports']];
  d.replaceChildren(
    h('div', { class: 'detail-head' },
      h('div', {}, h('h2', {}, entry?.name || id), h('span', { class: 'muted mono small' }, id)),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: viewerUrl, target: '_blank', rel: 'noopener' }, 'Open in viewer'),
        h('button', { class: 'btn secondary', onclick: () => openNew(id) }, 'Duplicate'))),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, label]) =>
      h('button', { class: 'tab', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; renderDetail(); } }, label))),
    ({ pipeline: pipelinePane, spec: specPane, parts: partsPane, files: filesPane })[tab]());
}

function pipelinePane() {
  const { id, entry } = current;
  const log = h('pre', { class: 'log', 'aria-live': 'polite' });
  const phase = h('select', { 'aria-label': 'Phase' }, PHASES.map((p) => h('option', { value: p }, p)));
  const busy = (on) => document.querySelectorAll('.steps button').forEach((b) => { b.disabled = on; });
  const gates = Object.entries(entry?.gates || {});
  return h('div', { class: 'pane' },
    h('div', {}, h('div', { class: 'label muted small' }, 'Phase gates'),
      gates.length ? h('div', { class: 'gates' }, gates.map(([g, ok]) => h('span', { class: `gate ${ok ? 'pass' : 'fail'}` }, `${g} ${ok ? '✓' : '✗'}`)))
        : h('p', { class: 'muted' }, 'No gate results yet.')),
    config.cli ? null : h('p', { class: 'muted' }, 'tools/cli.mjs is not available yet; pipeline buttons will be refused.'),
    h('div', { class: 'row' }, h('span', { class: 'muted small' }, 'Phase'), phase),
    h('div', { class: 'steps' }, STEPS.map(([cmd, label]) => h('button', { class: 'btn secondary', onclick: async () => {
      busy(true);
      const args = [id];
      if ((cmd === 'build' || cmd === 'validate') && phase.value !== 'all') args.push('--phase', phase.value);
      const code = await runCli(cmd, args, log);
      busy(false);
      if (code === '0') refreshCards();
    } }, label))),
    log);
}

// ------------------------------------------------------------------ preview (tools off)
// One viewer instance and stage element are reused across selections; `token` drops a load that a newer selection
// superseded. The viewer module (three.js) is only imported in this mode.
const preview = { stage: null, status: null, viewer: null, token: 0 };

function renderPreview() {
  const d = $('#detail');
  d.hidden = false;
  const { id, entry } = current;
  if (!preview.stage) {
    preview.status = h('div', { class: 'preview-status', role: 'status' });
    preview.loadingBox = h('div', { class: 'preview-loading', hidden: true });
    preview.stage = h('div', { class: 'preview', 'aria-label': '3D preview' }, preview.status, preview.loadingBox);
  }
  const facts = [entry?.body_style, entry?.tri_count ? `${Number(entry.tri_count).toLocaleString()} triangles` : null].filter(Boolean).join(' · ');
  d.replaceChildren(
    h('div', { class: 'detail-head' },
      h('div', {}, h('h2', {}, entry?.name || id), h('span', { class: 'muted small' }, facts)),
      h('a', { class: 'btn', href: viewerHref(id), target: '_blank', rel: 'noopener' }, 'Open in viewer')),
    preview.stage);
  loadPreview(id);
}

async function loadPreview(id) {
  const token = ++preview.token;
  const say = (t) => { preview.status.textContent = t; preview.status.hidden = !t; };
  // the selected model's side-view outline with a light running along it while it loads (js/outline-loader.js)
  preview.loadingBox.hidden = false;
  say('');
  try {
    if (!preview.viewer) {
      const [{ VehicleViewer }, { createOutlineLoader }] = await Promise.all([import('./viewer.js'), import('./outline-loader.js')]);
      preview.loader = createOutlineLoader(preview.loadingBox);
      preview.viewer = await VehicleViewer.create(preview.stage, { registryUrl: config.registryUrl || '/models/registry.json' });
      preview.viewer.setBackground('transparent');
      preview.viewer.on('progress', (e) => { if (e.id === current?.id || e.phase !== 'model') preview.loader.update(e); });
    }
    if (token !== preview.token) return;
    preview.viewer.setAutoRotate(false);
    await preview.viewer.loadModel(id);
    if (token !== preview.token) return;
    preview.viewer.setAutoRotate(true, { speed: 0.6 });
    preview.loadingBox.hidden = true;
  } catch (e) {
    if (token === preview.token) { preview.loader?.hide(); preview.loadingBox.hidden = true; say(`Preview unavailable: ${e.message}`); }
  }
}

// ------------------------------------------------------------------ spec editor
function validateSpec(spec) {
  const errs = [];
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return ['spec must be a JSON object'];
  for (const k of schema?.required || ['vehicle', 'dimensions', 'assemblies', 'parts']) if (!(k in spec)) errs.push(`missing required key "${k}"`);
  const partReq = schema?.properties?.parts?.items?.required || ['id', 'assembly'];
  const ids = new Set();
  const asm = new Set((spec.assemblies || []).map((a) => (typeof a === 'string' ? a : a.id)));
  (spec.parts || []).forEach((p, i) => {
    for (const k of partReq) if (!(k in p)) errs.push(`parts[${i}] missing "${k}"`);
    if (ids.has(p.id)) errs.push(`duplicate part id "${p.id}"`);
    ids.add(p.id);
    if (asm.size && p.assembly && !asm.has(p.assembly)) errs.push(`parts[${i}] unknown assembly "${p.assembly}"`);
    const c = p.confidence ?? p.provenance?.confidence;
    if (c !== undefined && (typeof c !== 'number' || c < 0 || c > 1)) errs.push(`parts[${i}] confidence out of range`);
  });
  for (const [k, v] of Object.entries(spec.dimensions || {})) if (v && typeof v === 'object' && 'value' in v && typeof v.value !== 'number' && !Array.isArray(v.value)) errs.push(`dimensions.${k}.value must be a number`);
  return errs.slice(0, 12);
}

function specPane() {
  const { id } = current;
  if (current.specError) return h('div', { class: 'pane' }, h('p', { class: 'muted' }, `spec.json: ${current.specError}`));
  const ta = h('textarea', { class: 'json', spellcheck: 'false', 'aria-label': 'spec.json' });
  ta.value = JSON.stringify(current.spec, null, 2);
  const status = h('div', { class: 'validity', role: 'status' });
  const save = h('button', { class: 'btn' }, 'Save spec.json');
  const dimInputs = {};
  const parse = () => {
    try {
      const spec = JSON.parse(ta.value);
      const errs = validateSpec(spec);
      status.className = `validity ${errs.length ? 'bad' : 'ok'}`;
      status.textContent = errs.length ? `Schema: ${errs.join('; ')}` : `Valid JSON${schema ? ' · schema checks pass' : ''}`;
      save.disabled = false;
      return spec;
    } catch (e) {
      status.className = 'validity bad'; status.textContent = `JSON parse error: ${e.message}`; save.disabled = true;
      return null;
    }
  };
  const syncForm = (spec) => { for (const [k, inp] of Object.entries(dimInputs)) { const v = spec?.dimensions?.[k]?.value; if (document.activeElement !== inp) inp.value = typeof v === 'number' ? v : ''; } };
  ta.addEventListener('input', () => syncForm(parse()));
  const form = h('div', { class: 'dims' }, KEY_DIMS.map((k) => {
    const inp = h('input', { type: 'number', step: '1', min: 0, inputmode: 'decimal', oninput: () => {
      const spec = parse();
      if (!spec) return;
      spec.dimensions ||= {};
      const val = inp.value === '' ? null : Number(inp.value);
      if (val === null) return;
      spec.dimensions[k] = { unit: 'mm', provenance: 'estimated', confidence: 0.5, ...(spec.dimensions[k] || {}), value: val };
      ta.value = JSON.stringify(spec, null, 2);
      parse();
    } });
    dimInputs[k] = inp;
    return h('label', {}, `${k.replace(/_/g, ' ')} (mm)`, inp);
  }));
  save.addEventListener('click', async () => {
    const spec = parse();
    if (!spec) return;
    const r = await fetch(`/api/models/${id}/spec`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(spec) });
    const b = await r.json().catch(() => ({}));
    status.className = `validity ${r.ok ? 'ok' : 'bad'}`;
    status.textContent = r.ok ? `Saved (${b.bytes} bytes). Rebuild to apply.` : `Save failed: ${b.error}`;
    if (r.ok) current.spec = spec;
  });
  queueMicrotask(() => syncForm(parse()));
  return h('div', { class: 'pane' },
    h('div', { class: 'label muted small' }, 'Key dimensions'), form,
    h('div', { class: 'row' }, save, h('button', { class: 'btn secondary', onclick: () => { ta.value = JSON.stringify(current.spec, null, 2); syncForm(parse()); } }, 'Revert')),
    status, ta);
}

// ------------------------------------------------------------------ parts
function confBadge(c) {
  if (typeof c !== 'number') return h('span', { class: 'badge badge-unknown' }, '?');
  return h('span', { class: `badge badge-${c < 0.5 ? 'low' : c < 0.75 ? 'mid' : 'high'}` }, c.toFixed(2));
}
function partsPane() {
  const spec = current.spec;
  if (!spec?.parts?.length) return h('div', { class: 'pane' }, h('p', { class: 'muted' }, current.specError || 'No parts in spec.json yet.'));
  const asms = (spec.assemblies || []).map((a) => (typeof a === 'string' ? { id: a } : a));
  for (const p of spec.parts) if (!asms.some((a) => a.id === p.assembly)) asms.push({ id: p.assembly });
  const low = spec.parts.filter((p) => (p.confidence ?? p.provenance?.confidence ?? 1) < 0.5).length;
  const tree = h('div', { class: 'parts-tree' }, asms.map((a) => {
    const parts = spec.parts.filter((p) => p.assembly === a.id);
    const byParent = new Map();
    for (const p of parts) { const k = parts.some((q) => q.id === p.parent) ? p.parent : null; if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(p); }
    const rows = [];
    const walk = (pid, depth) => (byParent.get(pid) || []).forEach((p) => {
      const conf = p.confidence ?? p.provenance?.confidence;
      const prov = p.provenance?.geometry || p.provenance || 'unknown';
      rows.push(h('tr', { class: `part ${typeof conf === 'number' && conf < 0.5 ? 'low' : ''}` },
        h('td', { class: 'mono', style: `padding-left:${6 + depth * 14}px` }, p.id),
        h('td', {}, p.material_class || p.material || ''),
        h('td', {}, h('span', { class: `prov prov-${prov}` }, prov)),
        h('td', {}, confBadge(conf))));
      walk(p.id, depth + 1);
    });
    walk(null, 0);
    return h('details', { open: true }, h('summary', {}, `${a.name || a.id} `, h('span', { class: 'muted' }, `(${parts.length})`)),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Part'), h('th', {}, 'Material class'), h('th', {}, 'Provenance'), h('th', {}, 'Confidence'))), h('tbody', {}, rows)));
  }));
  return h('div', { class: 'pane' },
    h('div', { class: 'row' },
      h('label', { class: 'row small' }, h('input', { type: 'checkbox', onchange: (e) => tree.classList.toggle('low-only', e.target.checked) }), `Low-confidence only (${low} < 0.5)`),
      h('span', { class: 'muted small' }, `${spec.parts.length} parts`)),
    tree);
}

// ------------------------------------------------------------------ files
function filesPane() {
  const { id, entry } = current;
  const list = h('div', { class: 'files' }, 'Loading…');
  fetch(`/api/models/${id}/sources`).then((r) => r.json()).then((b) => {
    list.replaceChildren(...(b.files?.length ? b.files.map((f) => h('div', {}, `${f.name}  ·  ${(f.size / 1024).toFixed(1)} KB`)) : [h('span', { class: 'muted' }, 'No source files.')]));
  }).catch((e) => { list.textContent = e.message; });
  const glbs = entry?._files?.glbs || { [entry?.glb || `${id}/build/${id}.glb`]: null };
  const dl = h('div', { class: 'files' }, Object.entries(glbs).map(([g, bytes]) => h('div', {},
    bytes === null ? h('span', {}, g.split('/').pop()) : h('a', { href: asset(g), download: '' }, g.split('/').pop()),
    h('span', { class: 'muted' }, bytes === null ? '  (not built)' : `  ${(bytes / 1048576).toFixed(2)} MB`))));
  const log = h('pre', { class: 'log', hidden: true });
  const upload = h('input', { type: 'file', multiple: true, 'aria-label': 'Upload source files' });
  return h('div', { class: 'pane' },
    h('div', { class: 'label muted small' }, 'Sources'), list,
    h('div', { class: 'row' }, upload, h('button', { class: 'btn secondary', onclick: async () => {
      log.hidden = false;
      for (const f of upload.files) log.textContent += `${await uploadFile(id, f)}\n`;
      renderDetail();
    } }, 'Upload')), log,
    h('div', { class: 'label muted small' }, 'GLB exports'), dl,
    h('div', { class: 'row' }, h('button', { class: 'btn secondary', onclick: async () => { const l = h('pre', { class: 'log' }); dl.after(l); await runCli('export', [id, '--compress'], l); } }, 'Export compressed')));
}

async function uploadFile(id, file) {
  const r = await fetch(`/api/models/${id}/sources?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'X-Requested-With': 'vehicle-manager' }, body: file });
  const b = await r.json().catch(() => ({}));
  return r.ok ? `uploaded ${b.name} (${b.size} bytes)` : `upload ${file.name} failed: ${b.error}`;
}

// ------------------------------------------------------------------ create new
function openNew(fromId = '') {
  const dlg = $('#new-dialog');
  const f = $('#new-form');
  f.reset();
  f.from.value = fromId;
  $('#new-log').hidden = true; $('#new-log').textContent = '';
  dlg.showModal();
}
function wireNewForm() {
  const f = $('#new-form');
  const upd = () => { f.id.value = slug(`${f.make.value} ${f.model.value}`); };
  f.make.addEventListener('input', upd); f.model.addEventListener('input', upd);
  f.addEventListener('submit', async (e) => {
    if (e.submitter?.value !== 'create') return;
    e.preventDefault();
    const id = f.id.value;
    const log = $('#new-log');
    if (!ID_RE.test(id)) { log.hidden = false; log.textContent = 'Make and model must produce an id like "ford-f-150".'; return; }
    $('#create-btn').disabled = true;
    const args = [id, '--body', f.body.value];
    if (f.from.value) args.push('--from', f.from.value);
    const code = await runCli('new', args, log);
    if (code === '0') {
      try {
        const spec = await getJSON(`/api/models/${id}/spec`);
        spec.vehicle = { ...(spec.vehicle || {}), id, make: f.make.value, model: f.model.value, ...(f.year.value ? { year: Number(f.year.value) } : {}), body_style: f.body.value };
        await fetch(`/api/models/${id}/spec`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(spec) });
        log.textContent += 'spec.json vehicle brief updated\n';
      } catch (err) { log.textContent += `spec update skipped: ${err.message}\n`; }
      for (const file of f.files.files) log.textContent += `${await uploadFile(id, file)}\n`;
      await loadRegistry();
      select(id);
    }
    $('#create-btn').disabled = false;
  });
}

// ------------------------------------------------------------------ init
async function init() {
  try { config = { ...config, ...(await getJSON('/api/config')) }; } catch { config.static = true; /* static hosting: defaults */ }
  if (config.schemaUrl && config.managerTools) { try { schema = await getJSON(config.schemaUrl); } catch { schema = null; } }
  document.querySelectorAll('[data-tool]').forEach((el) => { el.hidden = !config.managerTools; });
  document.body.classList.toggle('tools-off', !config.managerTools);
  $('#refresh').addEventListener('click', loadRegistry);
  $('#new-btn').addEventListener('click', () => openNew());
  document.querySelectorAll('[data-global]').forEach((b) => b.addEventListener('click', async () => {
    current = current || { id: null };
    const d = $('#detail'); d.hidden = false;
    const log = h('pre', { class: 'log' });
    d.replaceChildren(h('div', { class: 'detail-head' }, h('h2', {}, `cli ${b.dataset.global}`), current?.entry ? h('button', { class: 'btn secondary', onclick: renderDetail }, 'Back') : null), h('div', { class: 'pane' }, log));
    await runCli(b.dataset.global, [], log);
  }));
  wireNewForm();
  showVersion();
  await loadRegistry();
}
// app version beside the title (package.json via /viewer/version.json); silent when unavailable
async function showVersion() {
  try { const { version } = await getJSON('version.json'); if (version) $('#app-version').textContent = `v${version}`; } catch { /* no version file */ }
}
init();
