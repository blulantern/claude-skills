// Outline loader: lights running along a model's side-view silhouette (registry `outline`, written by
// tools/inspect/side-outline.mjs) while the model loads. The path itself is never drawn: only the travelling lights
// (a bright head with a fading tail, and smaller lights circling the wheels) reveal it as they pass. The label is the
// exact download share (bytes received / file size from the viewer's progress events), then "Preparing…" while the
// model is parsed and set up. Drive it from VehicleViewer 'progress' events ({ phase, stage, progress, loaded, total,
// id, name, outline }):  const ol = createOutlineLoader(container); viewer.on('progress', (e) => ol.update(e));
// update() shows the loader for phase 'model' and hides it on 'done'; hide() for errors. With prefers-reduced-motion
// there are no moving lights, so a dim static outline is shown instead.
const NS = 'http://www.w3.org/2000/svg';
const cache = new Map();
const fetchOutline = (url) => {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return cache.get(url);
};
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
// comet: a bright head with a fading tail, as stacked dashes (pathLength 1000) whose heads coincide
const COMET = [[340, 'ol-tail-4'], [220, 'ol-tail-3'], [120, 'ol-tail-2'], [50, 'ol-tail-1'], [16, 'ol-head']];
let uid = 0;

export function createOutlineLoader(container, { lapMs = 2600 } = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.createElement('div');
  root.className = 'outline-loader';
  root.hidden = true;
  root.setAttribute('aria-hidden', 'true');
  const svg = svgEl('svg', { class: 'ol-svg', preserveAspectRatio: 'xMidYMid meet' });
  const glowId = `ol-glow-${++uid}`;
  const defs = svgEl('defs');
  const f = svgEl('filter', { id: glowId, x: '-20%', y: '-50%', width: '140%', height: '200%' });
  f.append(svgEl('feGaussianBlur', { stdDeviation: '5', result: 'b' }));
  const merge = svgEl('feMerge'); merge.append(svgEl('feMergeNode', { in: 'b' }), svgEl('feMergeNode', { in: 'SourceGraphic' })); f.append(merge);
  defs.append(f); svg.append(defs);
  const label = document.createElement('div'); label.className = 'ol-label';
  root.append(svg, label);
  container.append(root);

  let current = null, anims = [], token = 0;
  const stop = () => { anims.forEach((a) => a.cancel()); anims = []; };
  const run = (el, len, ms, phase = 0) => {
    if (reduce) return;
    el.setAttribute('stroke-dasharray', `${len} ${1000 - len}`);
    anims.push(el.animate([{ strokeDashoffset: len - phase }, { strokeDashoffset: len - phase - 1000 }], { duration: ms, iterations: Infinity, easing: 'linear' }));
  };

  async function show(e) {
    root.hidden = false;
    if (current && current.url === e.outline) return;   // same model: keep drawing (progress events arrive quickly)
    const t = ++token;
    stop(); svg.replaceChildren(defs);
    current = { url: e.outline };
    const o = e.outline ? await fetchOutline(e.outline) : null;
    if (t !== token) return;
    if (!o) { root.classList.add('ol-none'); return; }   // no outline yet: label + spinner only
    root.classList.remove('ol-none');
    const [w, h] = o.view_box, pad = 24;
    svg.setAttribute('viewBox', `${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`);
    const path = (cls, extra = {}) => svgEl('path', { d: o.path, class: cls, pathLength: '1000', ...extra });
    const comets = svgEl('g', { class: 'ol-comet', filter: `url(#${glowId})` });
    if (reduce) svg.append(path('ol-static'));
    o.wheels.forEach(([cx, cy, r], i) => {
      const head = svgEl('circle', { cx, cy, r, class: 'ol-wheel-light', pathLength: '1000', transform: `rotate(-90 ${cx} ${cy})` });
      if (reduce) svg.append(svgEl('circle', { cx, cy, r, class: 'ol-static' }));
      else { comets.append(head); run(head, 220, lapMs * 0.75, i * 500); }
    });
    svg.append(comets);
    if (!reduce) for (const [len, cls] of COMET) { const p = path(cls); comets.append(p); run(p, len, lapMs); }
  }

  function update(e) {
    if (e.phase === 'done') return hide();
    if (e.phase !== 'model') return;
    show(e);
    const name = e.name || e.id || 'Model';
    if (e.stage === 'prepare') { label.textContent = `${name} · Preparing…`; return; }
    if (e.total) {   // exact: bytes received / file size (floor, so 100% only when every byte is in)
      label.textContent = `${name} · ${Math.min(100, Math.floor(((e.loaded ?? 0) / e.total) * 100))}%`;
    } else if (e.loaded != null) {   // size unknown: say what has arrived rather than guess a share
      label.textContent = `${name} · ${(e.loaded / 1e6).toFixed(1)} MB`;
    } else label.textContent = `${name} · ${Math.floor((e.progress || 0) * 100)}%`;
  }

  function hide() { token++; root.hidden = true; stop(); current = null; }
  return { update, hide, element: root };
}
