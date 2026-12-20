// Customisation panel. Uses only the public VehicleViewer API.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

const PARAM_SLIDERS = [
  ['roughness', 'Roughness', 0, 1, 0.01],
  ['metalness', 'Metalness', 0, 1, 0.01],
  ['clearcoat', 'Clear coat', 0, 1, 0.01],
  ['clearcoatRoughness', 'Clear coat roughness', 0, 1, 0.01],
  ['flakeStrength', 'Flake strength', 0, 1.5, 0.01],
];
const CAMERA_LABELS = { front: 'Front', rear: 'Rear', left: 'Side', right: 'Right', top: 'Top', 'front-3q': '¾ front', 'rear-3q': '¾ rear', 'interior-driver': 'Driver', 'interior-rear': 'Rear seat' };
const ZONE_LABELS = { body: 'Body', accent: 'Accent', caliper: 'Calipers', wheel: 'Wheels', lower: 'Lower body' };
const INTERIOR_SETS = [
  { id: 'black', label: 'Black leather', seats: 'mat-leather-black', trim: 'mat-trim-anodized-dark' },
  { id: 'sand', label: 'Sand leather', seats: 'mat-leather-sand', trim: 'mat-wood-open-pore' },
  { id: 'knit', label: 'Grey knit', seats: 'mat-fabric-knit', trim: 'mat-trim-brushed-aluminum' },
];

export function section(title, open, ...body) {
  return h('details', { class: 'section', open }, h('summary', {}, title), h('div', { class: 'section-body' }, ...body));
}
export function confBadge(c) {
  if (c === null || c === undefined) return h('span', { class: 'badge badge-unknown', title: 'confidence unknown' }, '?');
  const cls = c < 0.5 ? 'low' : c < 0.75 ? 'mid' : 'high';
  return h('span', { class: `badge badge-${cls}`, title: `confidence ${c}` }, c.toFixed(2));
}

export function buildUI(viewer, { panel, infoCard, onError, registryUrl, sourceData = true }) {
  let zone = 'body';
  let info;
  const els = {};

  function rebuild() {
    info = viewer.getModelInfo();
    panel.replaceChildren(
      header(),
      h('div', { class: 'panel-scroll' },
        paintSection(),
        info.materialSlots?.length ? trimSection() : [interiorSection(), info.variants?.length ? trimSection() : null],
        viewSection(),
        lightsSection(),
        inspectSection(),
        closuresSection(),
        assemblySection(),
        shareSection(),
      ),
    );
    syncPaint();
    syncLights();
    syncAssembly(true);
  }

  // ---------------------------------------------------------------- header
  function header() {
    const select = h('select', { 'aria-label': 'Model', class: 'model-select', onchange: (e) => run(() => viewer.loadModel(e.target.value)) });
    viewer.listModels().then((list) => {
      for (const m of list) select.append(h('option', { value: m.id, selected: m.id === info.id }, m.name || m.id));
    }).catch(() => select.append(h('option', { value: info.id }, info.name)));
    return h('div', { class: 'panel-header' },
      h('button', { class: 'panel-toggle', 'aria-label': 'Toggle panel', 'aria-expanded': 'true', onclick: togglePanel }, h('span', { class: 'grip' }), h('span', { class: 'toggle-label' }, 'Customise')),
      h('div', { class: 'title-row' }, h('h1', {}, info.name), select),
    );
  }
  function togglePanel() {
    const collapsed = panel.classList.toggle('collapsed');
    panel.querySelector('.panel-toggle')?.setAttribute('aria-expanded', String(!collapsed));
  }

  // ---------------------------------------------------------------- paint
  // Preset tooltip: name (OEM code, finish). Two-tone presets: name (upper over lower).
  const presetTitle = (p) => `${p.name || p.id} (${[p.oem_code, p.finish].filter(Boolean).join(', ')})${p.years ? ` ${p.years}` : ''}`;
  const twoToneTitle = (p) => `${p.name || p.id} (${presetTitle(p.resolved.upper)} over ${presetTitle(p.resolved.lower)})`;
  function zoneInfo(z) { return (info.paintZoneInfo || []).find((x) => x.id === z) || { id: z }; }
  function paintSection() {
    const zones = h('div', { class: 'seg', role: 'tablist' }, info.paintZones.map((z) =>
      h('button', { role: 'tab', class: 'seg-btn', dataset: { zone: z }, title: zoneInfo(z).label || null, onclick: () => { zone = z; syncPaint(); } }, ZONE_LABELS[z] || zoneInfo(z).label || z)));
    els.color = h('input', { type: 'color', 'aria-label': 'Paint colour', oninput: (e) => run(() => viewer.setPaint({ zone, color: e.target.value })) });
    els.hex = h('input', { type: 'text', class: 'hex', maxlength: 7, 'aria-label': 'Hex colour', spellcheck: 'false',
      onchange: (e) => run(() => viewer.setPaint({ zone, color: e.target.value })) });
    // split zone (two-tone lower body): "Same as body" returns the car to one colour
    els.sameAs = h('button', { class: 'chip', dataset: { paintClear: '1' }, hidden: true, 'aria-pressed': 'false',
      onclick: () => run(() => viewer.clearPaintZone(zone)) }, 'Same as body');
    els.finishes = h('div', { class: 'chips' }, info.finishes.map((f) =>
      h('button', { class: 'chip', dataset: { finish: f.id }, onclick: () => run(() => viewer.setPaint({ zone, finish: f.id })) }, f.label)));
    els.swatches = h('div', { class: 'swatches' }, info.presets.map((p) =>
      h('button', { class: 'swatch', title: presetTitle(p), 'aria-label': p.oem_code ? `${p.name} (${p.oem_code})` : p.name, dataset: { preset: p.id, finish: p.finish },
        style: `--c:${p.color}`, onclick: () => run(() => viewer.setPaint({ zone, preset: p.id })) })));
    const twoTone = info.twoTonePresets || [];
    els.twoTone = twoTone.length ? h('div', { class: 'swatches two-tone' }, twoTone.map((p) =>
      h('button', { class: 'swatch swatch-two-tone', title: twoToneTitle(p), 'aria-label': p.name || p.id, dataset: { preset: p.id, twoTone: '1' },
        style: `--c:${p.resolved.upper.color};--c2:${p.resolved.lower.color}`, onclick: () => run(() => { zone = 'body'; return viewer.setPaint({ preset: p.id }); }) }))) : null;
    els.sliders = {};
    const adv = h('details', { class: 'advanced' }, h('summary', {}, 'Advanced'),
      PARAM_SLIDERS.map(([k, label, min, max, step]) => {
        const out = h('output', {});
        const input = h('input', { type: 'range', min, max, step, 'aria-label': label,
          oninput: (e) => run(() => viewer.setPaint({ zone, params: { [k]: Number(e.target.value) } })) });
        els.sliders[k] = { input, out };
        return h('label', { class: 'slider' }, h('span', {}, label), input, out);
      }),
      h('button', { class: 'link', onclick: () => run(() => viewer.setPaint({ zone, params: Object.fromEntries(PARAM_SLIDERS.map(([k]) => [k, null])) })) }, 'Reset to finish defaults'));
    return section('Paint', true, zones,
      h('div', { class: 'color-row' }, els.color, els.hex, els.finishName = h('span', { class: 'muted' })),
      els.sameAs,
      h('div', { class: 'label' }, 'Finish'), els.finishes,
      h('div', { class: 'label' }, 'Presets'), els.swatches,
      els.twoTone ? [h('div', { class: 'label' }, 'Two-tone'), els.twoTone] : null,
      adv);
  }
  function syncPaint() {
    if (!els.color) return;
    if (!info.paintZones.includes(zone)) zone = 'body';
    const all = viewer.getPaint();
    if (!(zone in all)) return;
    const split = zoneInfo(zone).split;
    const unset = all[zone] === null; // split zone "same as body"
    const p = all[zone] || all[zoneInfo(zone).base || 'body'];
    if (!p) return;
    els.color.value = p.color;
    if (document.activeElement !== els.hex) els.hex.value = p.color;
    panel.querySelectorAll('.seg-btn[data-zone]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.zone === zone)));
    els.sameAs.hidden = !split;
    els.sameAs.setAttribute('aria-pressed', String(unset));
    els.sameAs.classList.toggle('active', unset);
    els.finishes.querySelectorAll('.chip').forEach((b) => b.classList.toggle('active', !unset && b.dataset.finish === p.finish));
    els.swatches.querySelectorAll('.swatch').forEach((b) => {
      const pr = info.presets.find((x) => x.id === b.dataset.preset);
      b.classList.toggle('active', !unset && !!pr && pr.color.toLowerCase() === p.color && pr.finish === p.finish);
    });
    els.twoTone?.querySelectorAll('.swatch').forEach((b) => {
      const pr = (info.twoTonePresets || []).find((x) => x.id === b.dataset.preset);
      const lz = (info.paintZoneInfo || []).find((z) => z.split && z.base === 'body')?.id;
      const same = (a, r) => a && a.color === r.color.toLowerCase() && a.finish === r.finish;
      b.classList.toggle('active', !!pr && !!lz && same(all.body, pr.resolved.upper) && same(all[lz], pr.resolved.lower));
    });
    els.finishName.textContent = unset ? 'Same as body' : info.finishes.find((f) => f.id === p.finish)?.label || p.finish;
    for (const [k, { input, out }] of Object.entries(els.sliders)) {
      const v = p.params[k] ?? 0;
      input.value = v; out.textContent = Number(v).toFixed(2);
    }
  }

  // ---------------------------------------------------------------- trim & materials (spec.options.material_slots)
  const GROUP_LABELS = { exterior: 'Exterior', interior: 'Interior' };
  function trimSection() {
    const slots = info.materialSlots || [];
    const variants = info.variants || [];
    const groups = [...new Set([...variants.map((v) => v.group), ...slots.map((s) => s.group)])].sort((a, b) => (a === 'exterior' ? -1 : b === 'exterior' ? 1 : a.localeCompare(b)));
    // part variants (spec.options.part_variants): one segmented row per slot, above the material swatches of its group
    const variantRow = (v) => h('div', { class: 'variant-row', dataset: { variant: v.id } },
      h('div', { class: 'slot-head' }, h('span', {}, v.label)),
      h('div', { class: 'seg', role: 'group', 'aria-label': v.label }, v.choices.map((c) => h('button', {
        class: 'seg-btn', 'aria-selected': String(c.id === v.current), dataset: { variantSlot: v.id, choice: c.id },
        title: c.missing.length ? `${c.label} (missing parts: ${c.missing.join(', ')})` : c.label,
        onclick: () => run(() => viewer.setVariant(v.id, c.id)) }, c.label))));
    els.variants = variants.length;
    els.slots = h('div', { class: 'slots' }, groups.map((g) => [
      h('div', { class: 'label' }, GROUP_LABELS[g] || g),
      variants.filter((v) => v.group === g).map(variantRow),
      slots.filter((s) => s.group === g).map((s) => h('div', { class: 'slot', dataset: { slot: s.id } },
        h('div', { class: 'slot-head' }, h('span', {}, s.label), h('span', { class: 'muted slot-current' })),
        h('div', { class: 'swatches' }, s.choices.map((c) => h('button', {
          class: `swatch${c.paint ? ' swatch-paint' : ''}`, title: c.available ? c.name : `${c.name} (not in materials.json)`, 'aria-label': `${s.label}: ${c.name}`,
          disabled: !c.available || !s.meshes, dataset: { slot: s.id, choice: c.id }, style: `--c:${c.color || '#777'}`,
          onclick: () => run(() => viewer.setMaterial(s.id, c.id)) }))))),
    ]));
    queueMicrotask(syncSlots);
    return section('Trim & materials', false, els.slots);
  }
  function syncVariants() {
    if (!els.slots || !els.variants) return;
    const cur = viewer.getVariants();
    els.slots.querySelectorAll('.seg-btn[data-variant-slot]').forEach((b) => b.setAttribute('aria-selected', String(cur[b.dataset.variantSlot] === b.dataset.choice)));
  }
  function syncSlots() {
    if (!els.slots || !info.materialSlots?.length) return;
    const cur = viewer.getMaterials();
    const fresh = new Map(viewer.listMaterialSlots().map((s) => [s.id, s]));
    els.slots.querySelectorAll('.swatch').forEach((b) => {
      b.classList.toggle('active', cur[b.dataset.slot] === b.dataset.choice);
      const c = fresh.get(b.dataset.slot)?.choices.find((x) => x.id === b.dataset.choice);
      if (c?.paint) b.style.setProperty('--c', c.color);
    });
    els.slots.querySelectorAll('.slot[data-slot]').forEach((row) => {
      const s = fresh.get(row.dataset.slot);
      row.querySelector('.slot-current').textContent = s.choices.find((c) => c.id === s.current)?.name || s.current;
    });
  }

  // ---------------------------------------------------------------- interior
  function interiorSection() {
    const seats = info.materialZones.seats, trim = info.materialZones.interior_trim;
    const cards = h('div', { class: 'sets' }, INTERIOR_SETS.map((s) => {
      const opt = seats.options.find((o) => o.id === s.seats);
      return h('button', { class: 'set-card', dataset: { set: s.id }, disabled: !seats.parts.length,
        onclick: () => run(() => {
          viewer.setMaterial('seats', s.seats);
          if (trim.parts.length) viewer.setMaterial('interior_trim', s.trim);
          syncInterior();
        }) }, h('span', { class: 'dot', style: `--c:${opt?.color || '#555'}` }), s.label);
    }));
    els.interiorCards = cards;
    const seatSel = h('select', { 'aria-label': 'Seat material', disabled: !seats.parts.length, onchange: (e) => run(() => { viewer.setMaterial('seats', e.target.value); syncInterior(); }) },
      seats.options.map((o) => h('option', { value: o.id }, o.name)));
    const trimSel = h('select', { 'aria-label': 'Trim material', disabled: !trim.parts.length, onchange: (e) => run(() => { viewer.setMaterial('interior_trim', e.target.value); syncInterior(); }) },
      trim.options.map((o) => h('option', { value: o.id }, o.name)));
    els.seatSel = seatSel; els.trimSel = trimSel;
    queueMicrotask(syncInterior);
    return section('Interior', false,
      seats.parts.length ? null : h('p', { class: 'muted' }, 'No seat parts in this model.'),
      cards,
      h('label', { class: 'field' }, h('span', {}, 'Seats'), seatSel),
      h('label', { class: 'field' }, h('span', {}, 'Trim'), trimSel));
  }
  function syncInterior() {
    const z = viewer.getModelInfo().materialZones;
    const seat = z.seats.current || 'mat-leather-black';
    const trim = z.interior_trim.current;
    if (els.seatSel) els.seatSel.value = seat;
    if (els.trimSel && trim) els.trimSel.value = trim;
    els.interiorCards?.querySelectorAll('.set-card').forEach((b) => b.classList.toggle('active', INTERIOR_SETS.find((s) => s.id === b.dataset.set)?.seats === seat));
  }

  // ---------------------------------------------------------------- view
  function viewSection() {
    const cams = h('div', { class: 'chips' }, info.cameras.map((c) =>
      h('button', { class: 'chip', dataset: { camera: c }, onclick: () => run(() => viewer.setCamera(c)) }, CAMERA_LABELS[c] || c)));
    const env = h('select', { 'aria-label': 'Environment', onchange: (e) => run(() => viewer.setEnvironment(e.target.value)) },
      info.environments.map((e) => h('option', { value: e.id, selected: e.id === viewer.getEnvironment() }, e.label)));
    const hdr = h('input', { type: 'file', accept: '.hdr,.exr,.jpg,.jpeg,.png,.webp', class: 'file', 'aria-label': 'Upload environment',
      onchange: (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const ext = f.name.split('.').pop().toLowerCase();
        run(() => viewer.setEnvironment(`${URL.createObjectURL(f)}#.${ext}`));
      } });
    const expOut = h('output', {}, viewer.getExposure().toFixed(2));
    const exp = h('input', { type: 'range', min: 0.2, max: 2.5, step: 0.01, value: viewer.getExposure(), 'aria-label': 'Exposure',
      oninput: (e) => run(() => { viewer.setExposure(Number(e.target.value)); expOut.textContent = Number(e.target.value).toFixed(2); }) });
    return section('View & lighting', false,
      h('div', { class: 'label' }, 'Camera'), cams,
      h('label', { class: 'field' }, h('span', {}, 'Environment'), env),
      h('label', { class: 'field' }, h('span', {}, 'HDR / image'), hdr),
      h('label', { class: 'slider' }, h('span', {}, 'Exposure'), exp, expOut));
  }

  // ---------------------------------------------------------------- lights
  const TURN_LABELS = { left: '◀ Left', hazard: 'Hazard', right: 'Right ▶', off: 'Off' };
  function lightsSection() {
    const fns = info.lampFunctions || [];
    if (!fns.length) {
      els.lights = null;
      return section('Lights', false, h('p', { class: 'muted' }, 'No lamp emitters in this model.'),
        sceneControls());
    }
    const master = h('input', { type: 'checkbox', 'aria-label': 'Lights master switch', onchange: (e) => run(() => viewer.setLights(e.target.checked)) });
    const chips = h('div', { class: 'chips' }, fns.map((f) =>
      h('button', { class: 'chip', 'aria-pressed': 'false', dataset: { lamp: f.id }, title: `${f.count} emitter(s)${f.sources ? `, ${f.sources} light source(s)` : ''}`,
        onclick: (e) => run(() => viewer.setLight(f.id, e.currentTarget.getAttribute('aria-pressed') !== 'true')) }, f.label)));
    const hasTurn = fns.some((f) => f.id === 'turn');
    const turn = hasTurn ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Turn signal' }, ['left', 'hazard', 'right', 'off'].map((mode) =>
      h('button', { class: 'seg-btn', dataset: { turn: mode }, 'aria-selected': 'false', onclick: () => run(() => viewer.setTurnSignal(mode)) }, TURN_LABELS[mode]))) : null;
    // Momentary: held while the pointer (or key) is down.
    const momentary = (fn, label) => {
      if (!fns.some((f) => f.id === fn)) return null;
      const set = (on) => run(() => viewer.setLight(fn, on));
      return h('button', { class: 'btn secondary momentary', dataset: { momentary: fn },
        onpointerdown: (e) => { e.currentTarget.setPointerCapture?.(e.pointerId); set(true); },
        onpointerup: () => set(false), onpointercancel: () => set(false),
        onkeydown: (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); set(true); } },
        onkeyup: (e) => { if (e.key === ' ' || e.key === 'Enter') set(false); } }, label);
    };
    els.lights = { master, chips, turn };
    const glow = fns.some((f) => f.id === 'grille_glow');
    return section('Lights', false,
      h('label', { class: 'toggle' }, master, h('span', {}, `Lights on (DRL${glow ? ', grille glow' : ''}, tail, headlamps)`)),
      h('div', { class: 'label' }, 'Functions'), chips,
      turn ? [h('div', { class: 'label' }, 'Turn signal'), turn] : null,
      h('div', { class: 'row' }, momentary('brake', 'Hold: brake'), momentary('reverse', 'Hold: reverse')),
      (info.lightSequences || []).includes('welcome') && fns.some((f) => ['drl', 'grille_glow', 'tail'].includes(f.id))
        ? h('div', { class: 'row' }, h('button', { class: 'btn secondary', dataset: { sequence: 'welcome' }, onclick: () => run(() => viewer.playLightSequence('welcome')) }, 'Play welcome sequence'))
        : null,
      sceneControls());
  }
  function sceneControls() {
    const scene = h('div', { class: 'seg', role: 'group', 'aria-label': 'Scene' }, ['day', 'night'].map((mode) =>
      h('button', { class: 'seg-btn', dataset: { scene: mode }, 'aria-selected': String(viewer.getScene() === mode), onclick: () => run(() => viewer.setScene(mode)) },
        mode === 'day' ? 'Day' : 'Night')));
    const bloom = h('input', { type: 'checkbox', checked: viewer.getBloom(), 'aria-label': 'Bloom', onchange: (e) => run(() => viewer.setBloom(e.target.checked)) });
    els.scene = scene; els.bloom = bloom;
    return [h('div', { class: 'label' }, 'Scene'), scene, h('label', { class: 'toggle small' }, bloom, h('span', {}, 'Bloom (glow)'))];
  }
  function syncLights() {
    const L = viewer.getLights();
    if (els.lights) {
      els.lights.master.checked = L.master;
      els.lights.chips.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', String(!!L.functions[b.dataset.lamp])));
      els.lights.turn?.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.turn === L.turnSignal)));
    }
    els.scene?.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.scene === viewer.getScene())));
    if (els.bloom) els.bloom.checked = viewer.getBloom();
  }

  // ---------------------------------------------------------------- inspect / tree
  function inspectSection() {
    const legend = h('div', { class: 'legend', hidden: true });
    const structure = h('input', { type: 'checkbox', onchange: (e) => run(() => {
      viewer.setStructureView(e.target.checked);
      legend.hidden = !e.target.checked;
      legend.replaceChildren(...viewer.getStructuralLegend().map((l) => h('div', { class: 'legend-row' }, h('span', { class: 'dot', style: `--c:${l.color}` }), l.label)));
    }) });
    const xray = h('input', { type: 'checkbox', onchange: (e) => run(() => viewer.setXray(e.target.checked)) });
    const exOut = h('output', {}, '0%');
    const explode = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0, 'aria-label': 'Explode',
      oninput: (e) => run(() => { viewer.setExplode(Number(e.target.value)); exOut.textContent = `${Math.round(e.target.value * 100)}%`; }) });
    els.structure = structure; els.xray = xray; els.explode = explode; els.legend = legend;
    const isoBar = els.isoBar = h('div', { class: 'iso-bar', hidden: true }, h('span', {}), h('button', { class: 'link', onclick: () => run(() => { viewer.isolate(null); isoBar.hidden = true; }) }, 'Show all'));
    return section('Inspect', false,
      h('label', { class: 'toggle' }, structure, h('span', {}, 'Structure view (material layers)')), legend,
      h('label', { class: 'toggle' }, xray, h('span', {}, 'X-ray exterior')),
      h('label', { class: 'slider' }, h('span', {}, 'Explode'), explode, exOut),
      h('div', { class: 'label' }, 'Parts'),
      sourceData ? h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', onchange: (e) => tree.classList.toggle('low-only', e.target.checked) }), h('span', {}, 'Only low-confidence (< 0.5)')) : null,
      isoBar,
      buildTree());
  }
  let tree;
  function isolate(id, label) {
    run(() => { viewer.isolate(id); els.isoBar.hidden = false; els.isoBar.firstChild.textContent = `Isolated: ${label}`; });
  }
  function buildTree() {
    const partsById = new Map(info.parts.map((p) => [p.id, p]));
    tree = h('div', { class: 'tree' }, info.assemblies.map((a) => {
      const cb = h('input', { type: 'checkbox', checked: true, disabled: !a.inModel, 'aria-label': `Show ${a.name}`, onchange: (e) => run(() => viewer.setVisible(a.id, e.target.checked)) });
      return h('details', { class: 'tree-asm' },
        h('summary', {}, cb, h('span', { class: 'tree-name' }, a.name), h('span', { class: 'count' }, a.parts.length),
          h('button', { class: 'iso', title: 'Isolate', disabled: !a.inModel, onclick: (e) => { e.preventDefault(); isolate(a.id, a.name); } }, '◎')),
        h('ul', {}, a.parts.map((pid) => {
          const p = partsById.get(pid);
          const low = sourceData && p.confidence !== null && p.confidence < 0.5;
          return h('li', { class: `${low ? 'low' : ''} ${p.inModel ? '' : 'missing'}`, dataset: { part: pid } },
            h('input', { type: 'checkbox', checked: true, disabled: !p.inModel, 'aria-label': `Show ${pid}`, onchange: (e) => run(() => viewer.setVisible(pid, e.target.checked)) }),
            h('button', { class: 'tree-part', disabled: !p.inModel, onclick: () => run(() => showInfo(viewer.select(pid))) }, pid),
            sourceData ? confBadge(p.confidence) : null,
            h('button', { class: 'iso', title: 'Isolate', disabled: !p.inModel, onclick: () => isolate(pid, pid) }, '◎'));
        })));
    }));
    return tree;
  }

  // ---------------------------------------------------------------- closures
  function closuresSection() {
    if (!info.closures.length) return section('Closures', false, h('p', { class: 'muted' }, 'No articulated closures.'));
    els.closures = h('div', { class: 'chips' }, info.closures.map((c) =>
      h('button', { class: 'chip', 'aria-pressed': String(c.open > 0.5), dataset: { closure: c.id },
        onclick: (e) => {
          const btn = e.currentTarget;
          const open = btn.getAttribute('aria-pressed') !== 'true';
          btn.setAttribute('aria-pressed', String(open));
          run(() => viewer.setOpen(c.id, open ? 1 : 0));
        } }, c.name)));
    return section('Closures', false, els.closures,
      h('button', { class: 'link', onclick: () => run(async () => { await Promise.all(info.closures.map((c) => viewer.setOpen(c.id, 0))); els.closures.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', 'false')); }) }, 'Close all'));
  }

  // ---------------------------------------------------------------- assembly simulation
  const SPEEDS = [0.5, 1, 2, 4];
  let asmSpeed = 1, asmLoop = false, stages = [];
  const fmtDims = (d) => (d ? `${d.length} × ${d.width} × ${d.height} mm${d.source === 'bbox' ? ' (bbox)' : ''}` : null);
  function assemblySection() {
    stages = viewer.getAssemblySequence();
    const total = stages.reduce((n, s) => n + s.parts.length, 0);
    const play = h('button', { class: 'btn asm-play', dataset: { asm: 'play' }, 'aria-label': 'Play assembly', onclick: () => run(() => {
      if (viewer.getAssemblyState().playing) viewer.pauseAssembly();
      else viewer.playAssembly({ speed: asmSpeed, loop: asmLoop });
    }) }, '▶ Play');
    const prev = h('button', { class: 'btn secondary small', dataset: { asm: 'prev' }, title: 'Previous part', 'aria-label': 'Previous part', onclick: () => run(() => stepBy(-1)) }, '⏮');
    const next = h('button', { class: 'btn secondary small', dataset: { asm: 'next' }, title: 'Next part', 'aria-label': 'Next part', onclick: () => run(() => stepBy(1)) }, '⏭');
    const stop = h('button', { class: 'btn secondary small', dataset: { asm: 'stop' }, title: 'Show the finished car', onclick: () => run(() => viewer.stopAssembly()) }, 'Exit');
    const speed = h('div', { class: 'seg', role: 'group', 'aria-label': 'Assembly speed' }, SPEEDS.map((x) => h('button', {
      class: 'seg-btn', dataset: { speed: String(x) }, 'aria-selected': String(x === asmSpeed),
      onclick: () => run(() => {
        asmSpeed = x;
        els.asm.speed.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.speed) === x)));
        if (viewer.getAssemblyState().playing) viewer.playAssembly({ speed: asmSpeed, loop: asmLoop });
      }) }, `${x}×`)));
    const loop = h('input', { type: 'checkbox', 'aria-label': 'Loop assembly', onchange: (e) => run(() => {
      asmLoop = e.target.checked;
      if (viewer.getAssemblyState().playing) viewer.playAssembly({ speed: asmSpeed, loop: asmLoop });
    }) });
    const scrub = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 1, 'aria-label': 'Assembly timeline', dataset: { asm: 'scrub' },
      oninput: (e) => run(() => { if (viewer.getAssemblyState().playing) viewer.pauseAssembly(); viewer.setAssemblyProgress(Number(e.target.value)); }) });
    const ticks = h('div', { class: 'asm-ticks', 'aria-hidden': 'true' }, stages.map((s, i) => h('button', {
      class: 'asm-tick', tabindex: '-1', style: `left:${(s.start * 100).toFixed(3)}%`, title: `${s.stage}. ${s.name} (${s.parts.length} parts)`, dataset: { stage: String(i) },
      onclick: () => run(() => viewer.setAssemblyStep(i)) })));
    const readout = h('div', { class: 'asm-readout muted' });
    const stageName = h('div', { class: 'asm-stage-name' });
    const stageDesc = h('p', { class: 'asm-stage-desc muted' });
    els.asm = { play, scrub, readout, stageName, stageDesc, speed, loop };
    return section('Assembly', false,
      total ? null : h('p', { class: 'muted' }, 'No parts to assemble.'),
      h('div', { class: 'row asm-controls' }, play, prev, next, stop),
      h('div', { class: 'label' }, 'Speed'), speed,
      h('label', { class: 'toggle small' }, loop, h('span', {}, 'Loop')),
      h('div', { class: 'asm-timeline' }, ticks, scrub),
      readout,
      h('div', { class: 'asm-stage' }, stageName, stageDesc));
  }
  function stepBy(d) {
    const st = viewer.getAssemblyState();
    if (st.playing) viewer.pauseAssembly();
    const flat = stages.flatMap((s, si) => s.parts.map((_, pi) => [si, pi]));
    if (!flat.length) return;
    let i;
    if (!st.active) i = d > 0 ? 0 : flat.length - 1;
    else if (st.partIndex < 0) { // stage title hold: next = first part of the stage, prev = last part before it
      const first = flat.findIndex(([si]) => si >= st.stage);
      i = d > 0 ? (first < 0 ? flat.length - 1 : first) : Math.max(0, (first < 0 ? flat.length : first) - 1);
    } else i = Math.min(flat.length - 1, Math.max(0, st.partIndex + d));
    viewer.setAssemblyStep(flat[i][0], flat[i][1]);
  }
  // caption card for the part being installed (over the 3D view)
  const caption = h('div', { class: 'asm-caption', hidden: true, role: 'status', 'aria-live': 'polite' });
  document.body.append(caption);
  function syncCaption(st) {
    if (!st.active) { caption.hidden = true; return; }
    const stage = stages[st.stage];
    if (!st.partId) {
      caption.replaceChildren(...[
        h('div', { class: 'asm-cap-kicker' }, stage ? `Stage ${stage.stage} of ${stages.length}` : 'Assembly'),
        h('div', { class: 'asm-cap-name' }, stage?.name || ''),
        stage?.description ? h('div', { class: 'asm-cap-note' }, stage.description) : null].filter(Boolean));
      delete caption.dataset.part;
      caption.hidden = !stage;
      return;
    }
    const p = viewer.getPart(st.partId);
    const nums = p.catalog.refs.map((r) => r.part_number).filter(Boolean);
    caption.replaceChildren(...[
      h('div', { class: 'asm-cap-kicker' }, `${stage?.name || ''} · part ${st.partIndex + 1} of ${st.total}`),
      h('div', { class: 'asm-cap-name' }, p.name),
      h('div', { class: 'asm-cap-id' }, p.id),
      nums.length ? h('div', { class: 'asm-cap-nums' }, nums.map((n) => h('span', { class: 'pn' }, n))) : null,
      p.materialNote ? h('div', { class: 'asm-cap-note' }, p.materialNote) : null,
      p.dimensions ? h('div', { class: 'asm-cap-dims' }, fmtDims(p.dimensions)) : null].filter(Boolean));
    caption.dataset.part = p.id;
    caption.hidden = false;
  }
  function syncAssembly(step = false) {
    if (!els.asm) return;
    const st = viewer.getAssemblyState();
    const a = els.asm;
    a.play.textContent = st.playing ? '❚❚ Pause' : '▶ Play';
    a.play.setAttribute('aria-label', st.playing ? 'Pause assembly' : 'Play assembly');
    a.play.setAttribute('aria-pressed', String(st.playing));
    if (document.activeElement !== a.scrub) a.scrub.value = String(st.progress);
    const stage = stages[st.stage];
    a.readout.textContent = st.active
      ? `${Math.round(st.progress * 100)}% · ${st.installed}/${st.total} installed · ${st.time_s.toFixed(1)} / ${st.duration_s.toFixed(1)} s`
      : `${st.total} parts in ${stages.length} stages · ${st.duration_s.toFixed(0)} s at 1×`;
    a.stageName.textContent = stage ? `${stage.stage}. ${stage.name}` : '';
    a.stageDesc.textContent = stage?.description || '';
    a.stageDesc.hidden = !stage?.description;
    if (step || !st.active) syncCaption(st);
  }

  // ---------------------------------------------------------------- share
  function shareSection() {
    const transparent = h('input', { type: 'checkbox' });
    const status = h('span', { class: 'muted', role: 'status' });
    return section('Screenshot & share', false,
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => run(async () => {
          const blob = await viewer.screenshot({ transparent: transparent.checked, width: 1920, height: 1080 });
          const a = h('a', { href: URL.createObjectURL(blob), download: `${info.id}-${Date.now()}.png` });
          document.body.append(a); a.click(); a.remove();
          status.textContent = 'Saved PNG';
        }) }, 'Screenshot PNG'),
        h('label', { class: 'toggle small' }, transparent, h('span', {}, 'Transparent'))),
      h('div', { class: 'row' },
        h('button', { class: 'btn secondary', onclick: () => run(async () => {
          try { await navigator.clipboard.writeText(location.href); status.textContent = 'Link copied'; }
          catch { status.textContent = 'Copy the address bar URL'; }
        }) }, 'Copy share link'), status));
  }

  // ---------------------------------------------------------------- info card
  function showInfo(p) {
    if (!p) { infoCard.hidden = true; return; }
    const rows = [
      ['Part', p.id], ['Name', p.name], ['Assembly', p.assembly], ['Material', p.currentMaterial || p.materialId],
      ['Material class', p.materialClass], ['Paintable', p.paintable ? `yes (${p.paintZone})` : 'no'],
      ['Gauge', p.gauge ? `${p.gauge} mm` : null], ...(sourceData ? [['Provenance', p.provenance], ['Source', p.sourceRef]] : []),
    ];
    infoCard.replaceChildren(
      h('button', { class: 'close', 'aria-label': 'Close', onclick: () => { infoCard.hidden = true; viewer.select(null); } }, '×'),
      h('dl', {}, rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]),
        sourceData ? [h('dt', {}, 'Confidence'), h('dd', {}, confBadge(p.confidence))] : null),
    );
    infoCard.hidden = false;
  }

  async function run(fn) {
    try { await fn(); } catch (e) { onError(e); }
  }

  viewer.on('paintChange', () => { syncPaint(); syncSlots(); });
  viewer.on('materialChange', syncSlots);
  viewer.on('variantChange', syncVariants);
  viewer.on('lightsChange', syncLights);
  viewer.on('sceneChange', syncLights);
  viewer.on('bloomChange', syncLights);
  viewer.on('openChange', ({ id, open }) => {
    els.closures?.querySelector(`[data-closure="${CSS.escape(id)}"]`)?.setAttribute('aria-pressed', String(open > 0.5));
  });
  viewer.on('partClick', showInfo);
  viewer.on('assemblyChange', () => syncAssembly(false));
  viewer.on('assemblyStep', () => syncAssembly(true));
  viewer.on('variantChange', () => { if (els.asm) stages = viewer.getAssemblySequence(); });
  viewer.on('explodeChange', ({ explode }) => {
    if (!els.explode || document.activeElement === els.explode) return;
    els.explode.value = String(explode);
    els.explode.nextElementSibling.textContent = `${Math.round(explode * 100)}%`;
  });
  viewer.on('loaded', () => { infoCard.hidden = true; rebuild(); });
  if (window.matchMedia('(max-width: 700px)').matches) panel.classList.add('collapsed');
  rebuild();
  if (panel.classList.contains('collapsed')) panel.querySelector('.panel-toggle')?.setAttribute('aria-expanded', 'false');
  return { rebuild, showInfo };
}
