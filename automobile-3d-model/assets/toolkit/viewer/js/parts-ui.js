// Parts catalog browser: a searchable drawer listing every spec part (grouped by assembly, then catalog category) with
// a detail card, plus a Catalog tab over models/<id>/catalog.json. Uses only the public VehicleViewer API.
import { h, confBadge } from './ui.js';
import { normPartNumber } from './viewer.js';

const fmtDims = (d) => (d ? `${d.length} × ${d.width} × ${d.height} mm${d.source === 'bbox' ? ' (bounding box)' : ''}` : null);
const fmtPrice = (v) => (typeof v === 'number' && Number.isFinite(v) ? `$${v.toFixed(2)}` : '');
const UNCATALOGUED = 'Uncatalogued';

export function buildPartsBrowser(viewer, { toggle, onError, sourceData = true }) {
  const run = async (fn) => { try { await fn(); } catch (e) { onError(e); } };
  const drawer = h('aside', { class: 'drawer', id: 'parts-drawer', hidden: true, 'aria-label': 'Parts catalog' });
  const lightbox = h('div', { class: 'lightbox', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Catalog diagram',
    onclick: (e) => { if (e.target === lightbox || e.target.closest('.lightbox-close')) closeLightbox(); } });
  document.body.append(drawer, lightbox);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!lightbox.hidden) closeLightbox();
    else if (!drawer.hidden) setOpen(false);
  });

  let info, parts, catalog = null, tab = 'parts', selected = null, lowOnly = false, query = '', catQuery = '';
  const els = {};

  function setOpen(open) {
    drawer.hidden = !open;
    document.body.classList.toggle('drawer-open', open);
    toggle?.setAttribute('aria-expanded', String(open));
    if (open) {
      if (selected) showDetail(selected, { scroll: true });
      els.search?.focus({ preventScroll: true });
    }
  }
  toggle?.addEventListener('click', () => setOpen(drawer.hidden));

  // modeled part numbers -> part ids (catalog refs)
  function modeledIndex() {
    const map = new Map();
    for (const p of parts) for (const r of p.catalog.refs) {
      const k = normPartNumber(r.part_number);
      if (!k) continue;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p.id);
    }
    return map;
  }

  function rebuild() {
    info = viewer.getModelInfo();
    parts = info.parts.map((p) => viewer.getPart(p.id));
    selected = selected && parts.some((p) => p.id === selected) ? selected : null;
    catalog = null;
    drawer.replaceChildren(
      h('div', { class: 'drawer-head' },
        h('div', { class: 'seg drawer-tabs', role: 'tablist' },
          h('button', { class: 'seg-btn', role: 'tab', dataset: { tab: 'parts' }, onclick: () => setTab('parts') }, `Parts (${parts.length})`),
          h('button', { class: 'seg-btn', role: 'tab', dataset: { tab: 'catalog' }, onclick: () => setTab('catalog') }, 'Catalog')),
        h('button', { class: 'drawer-close', 'aria-label': 'Close parts catalog', onclick: () => setOpen(false) }, '×')),
      els.partsPane = partsPane(),
      els.catalogPane = h('div', { class: 'drawer-pane catalog-pane', role: 'tabpanel', hidden: true }, h('p', { class: 'muted pad' }, 'Loading catalog…')));
    setTab(tab);
    viewer.loadCatalog().then((cat) => {
      catalog = cat;
      els.catalogPane.replaceChildren(...catalogPane());
      if (selected) showDetail(selected);
    }).catch(onError);
  }
  function setTab(t) {
    tab = t;
    drawer.querySelectorAll('.drawer-tabs .seg-btn').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    els.partsPane.hidden = t !== 'parts';
    els.catalogPane.hidden = t !== 'catalog';
  }

  // ---------------------------------------------------------------- parts tab
  function partsPane() {
    els.search = h('input', { type: 'search', class: 'parts-search', placeholder: 'Search name, id or part number', 'aria-label': 'Search parts', value: query,
      oninput: (e) => { query = e.target.value; filter(); } });
    els.count = h('span', { class: 'muted count' });
    els.detail = h('div', { class: 'part-detail', hidden: true });
    els.list = h('div', { class: 'parts-list' }, groups());
    const low = h('input', { type: 'checkbox', checked: lowOnly, 'aria-label': 'Only low-confidence parts', onchange: (e) => { lowOnly = e.target.checked; filter(); } });
    queueMicrotask(filter);
    if (selected) queueMicrotask(() => showDetail(selected));
    return h('div', { class: 'drawer-pane parts-pane', role: 'tabpanel' },
      h('div', { class: 'parts-tools' }, els.search,
        h('div', { class: 'row' }, sourceData ? h('label', { class: 'toggle small' }, low, h('span', {}, 'Low confidence (< 0.5)')) : null, els.count)),
      els.detail, els.list);
  }
  function groups() {
    const byId = new Map(parts.map((p) => [p.id, p]));
    return info.assemblies.filter((a) => a.parts.length).map((a) => {
      const cats = new Map();
      for (const pid of a.parts) {
        const p = byId.get(pid);
        const c = p.catalog.refs[0]?.category || UNCATALOGUED;
        if (!cats.has(c)) cats.set(c, []);
        cats.get(c).push(p);
      }
      const order = [...cats.keys()].sort((x, y) => (x === UNCATALOGUED) - (y === UNCATALOGUED) || x.localeCompare(y));
      return h('details', { class: 'parts-asm', open: true, dataset: { assembly: a.id } },
        h('summary', {}, h('span', { class: 'tree-name' }, a.name), h('span', { class: 'count' }, a.parts.length)),
        order.map((c) => h('div', { class: 'parts-cat', dataset: { category: c } },
          h('div', { class: 'parts-cat-name' }, c),
          cats.get(c).map(row))));
    });
  }
  function row(p) {
    const nums = p.catalog.refs.map((r) => r.part_number).filter(Boolean);
    const hay = [p.id, p.name, ...nums, ...nums.map(normPartNumber), ...p.catalog.refs.map((r) => r.name || '')].join(' ').toLowerCase();
    return h('button', { class: `part-row${p.inModel ? '' : ' missing'}`, dataset: { part: p.id, search: hay, low: String(p.confidence !== null && p.confidence < 0.5) },
      title: p.inModel ? p.id : `${p.id} (not in the model)`, onclick: () => run(() => pick(p.id)) },
    h('span', { class: 'part-row-main' }, h('span', { class: 'part-name' }, p.name), h('span', { class: 'part-id' }, p.id),
      nums.length ? h('span', { class: 'part-nums' }, nums.join(', ')) : null),
    sourceData ? confBadge(p.confidence) : null);
  }
  function filter() {
    if (!els.list) return;
    const q = query.trim().toLowerCase();
    const terms = q.split(/\s+/).filter(Boolean);
    const qn = normPartNumber(q);
    let n = 0;
    els.list.querySelectorAll('.part-row').forEach((r) => {
      const hay = r.dataset.search;
      const ok = (!terms.length || terms.every((t) => hay.includes(t)) || (qn.length >= 4 && hay.includes(qn.toLowerCase()))) && (!lowOnly || r.dataset.low === 'true');
      r.hidden = !ok;
      if (ok) n++;
    });
    els.list.querySelectorAll('.parts-cat').forEach((c) => { c.hidden = !c.querySelector('.part-row:not([hidden])'); });
    els.list.querySelectorAll('.parts-asm').forEach((a) => {
      a.hidden = !a.querySelector('.part-row:not([hidden])');
      if (terms.length || lowOnly) a.open = true;
    });
    els.count.textContent = `${n} of ${parts.length}`;
  }
  async function pick(id) {
    const p = parts.find((x) => x.id === id);
    selected = id;
    if (p.inModel) {
      viewer.select(id);
      viewer.focusPart(id);
    }
    showDetail(id);
  }
  function showDetail(id, { scroll = false } = {}) {
    const p = viewer.getPart(id);
    els.list?.querySelectorAll('.part-row').forEach((r) => r.toggleAttribute('aria-current', r.dataset.part === id));
    if (scroll) els.list?.querySelector(`.part-row[data-part="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
    const rows = [
      ['Part id', p.id], ['Assembly', info.assemblies.find((a) => a.id === p.assembly)?.name || p.assembly],
      ['Category', p.category], ['Material', p.currentMaterial || p.materialId], ['Material class', p.materialClass],
      ['Material note', p.materialNote], ['Dimensions', fmtDims(p.dimensions)], ...(sourceData ? [['Provenance', p.provenance], ['Source', p.sourceRef]] : []),
    ];
    const refs = p.catalog.refs;
    const diagrams = [];
    if (catalog) {
      const seen = new Set();
      for (const r of refs) {
        const d = viewer.catalogDiagramFor(r);
        if (!d || !d.diagram.image_url || seen.has(d.diagram.image_url)) continue;
        seen.add(d.diagram.image_url);
        diagrams.push(d);
      }
    }
    // on a phone the drawer covers the view: Focus / Isolate close it so the result is visible
    const reveal = () => { if (window.matchMedia('(max-width: 700px)').matches) setOpen(false); };
    els.detail.replaceChildren(...[
      h('div', { class: 'detail-head' }, h('div', { class: 'detail-title' }, p.name), sourceData ? confBadge(p.confidence) : null,
        h('button', { class: 'drawer-close small', 'aria-label': 'Close part details', onclick: () => { els.detail.hidden = true; selected = null; viewer.select(null);
          els.list.querySelectorAll('.part-row[aria-current]').forEach((r) => r.removeAttribute('aria-current')); } }, '×')),
      h('div', { class: 'row detail-actions' },
        h('button', { class: 'btn secondary small', disabled: !p.inModel, dataset: { action: 'focus' }, onclick: () => run(() => { viewer.focusPart(p.id); reveal(); }) }, 'Focus'),
        h('button', { class: 'btn secondary small', disabled: !p.inModel, dataset: { action: 'isolate' }, onclick: () => run(() => { viewer.isolate(p.id); viewer.focusPart(p.id); reveal(); }) }, 'Isolate'),
        h('button', { class: 'btn secondary small', dataset: { action: 'show-all' }, onclick: () => run(() => viewer.isolate(null)) }, 'Show all')),
      h('dl', {}, rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]),
        sourceData ? [h('dt', {}, 'Confidence'), h('dd', {}, p.confidence === null ? 'unknown' : p.confidence.toFixed(2))] : null),
      refs.length ? h('div', { class: 'detail-refs' }, h('div', { class: 'label' }, 'Catalog'),
        refs.map((r) => h('div', { class: 'ref' }, h('span', { class: 'pn' }, r.part_number || '—'), h('span', {}, [r.name, r.category].filter(Boolean).join(' · ')))),
        p.catalog.note ? h('div', { class: 'muted' }, p.catalog.note) : null) : h('div', { class: 'muted' }, 'No catalog reference.'),
      diagrams.length ? h('div', { class: 'thumbs' }, diagrams.map((d) => h('button', { class: 'thumb', title: `${d.category.category}: ${d.diagram.title || ''} (click to enlarge)`,
        onclick: () => openLightbox(d) }, h('img', { src: d.diagram.image_url, alt: `${d.category.category} diagram ${d.diagram.index}`, loading: 'lazy' })))) : null,
    ].filter(Boolean));
    els.detail.dataset.part = p.id;
    els.detail.hidden = false;
  }

  // ---------------------------------------------------------------- catalog tab
  function catalogPane() {
    if (!catalog) return [h('p', { class: 'muted pad' }, 'No catalog.json for this model.')];
    const modeled = modeledIndex();
    const total = catalog.categories.reduce((n, c) => n + c.diagrams.reduce((k, d) => k + d.parts.length, 0), 0);
    const nModeled = new Set(catalog.categories.flatMap((c) => c.diagrams.flatMap((d) => d.parts.map((x) => normPartNumber(x.part_number)))).filter((k) => modeled.has(k))).size;
    const search = h('input', { type: 'search', class: 'parts-search', placeholder: 'Search catalog part number or name', 'aria-label': 'Search catalog', value: catQuery,
      oninput: (e) => { catQuery = e.target.value; filterCatalog(); } });
    const groupsByName = new Map();
    for (const c of catalog.categories) {
      const g = c.group || 'Other';
      if (!groupsByName.has(g)) groupsByName.set(g, []);
      groupsByName.get(g).push(c);
    }
    els.catList = h('div', { class: 'parts-list catalog-list' }, [...groupsByName].map(([g, cats]) => h('div', { class: 'cat-group' },
      h('div', { class: 'parts-cat-name' }, g),
      cats.map((c) => {
        const keys = c.diagrams.flatMap((d) => d.parts.map((x) => normPartNumber(x.part_number)));
        const hay = [c.category, c.group, ...c.diagrams.flatMap((d) => d.parts.flatMap((x) => [x.part_number, normPartNumber(x.part_number), x.name, x.description]))].join(' ').toLowerCase();
        const det = h('details', { class: 'cat', dataset: { slug: c.slug || '', search: hay } },
          h('summary', {}, h('span', { class: 'tree-name' }, c.category), h('span', { class: 'count', title: 'modeled / catalog part numbers' }, `${keys.filter((k) => modeled.has(k)).length}/${keys.length}`)));
        det._render = () => { if (!det.dataset.rendered) { det.dataset.rendered = '1'; det.append(...c.diagrams.map((d) => diagramBlock(c, d, modeled))); } };
        det.addEventListener('toggle', () => { if (det.open) det._render(); });
        det.firstChild.addEventListener('click', () => det._render()); // before the (async) toggle event
        return det;
      }))));
    els.catCount = h('span', { class: 'muted count' });
    queueMicrotask(filterCatalog);
    return [h('div', { class: 'parts-tools' }, search, h('div', { class: 'row muted small-text' },
      `${catalog.categories.length} categories · ${total} catalog lines · ${nModeled} part numbers modeled`, els.catCount)), els.catList];
  }
  function diagramBlock(c, d, modeled) {
    return h('div', { class: 'diagram' },
      h('div', { class: 'diagram-head' }, d.image_url ? h('button', { class: 'thumb small', title: 'Enlarge diagram', onclick: () => openLightbox({ category: c, diagram: d }) },
        h('img', { src: d.image_url, alt: `${c.category} diagram ${d.index}`, loading: 'lazy' })) : null,
      h('div', {}, h('div', { class: 'diagram-title' }, `${d.index}. ${d.title || c.category}`), h('div', { class: 'muted' }, `${d.parts.length} part numbers`))),
      h('table', { class: 'cat-table' }, h('tbody', {}, d.parts.map((x) => {
        const ids = modeled.get(normPartNumber(x.part_number)) || [];
        return h('tr', { class: ids.length ? 'modeled' : '', dataset: { pn: x.part_number || '', search: [x.part_number, normPartNumber(x.part_number), x.name, x.description].join(' ').toLowerCase() } },
          h('td', { class: 'callout' }, x.callout ?? ''),
          h('td', {}, h('div', { class: 'pn' }, x.part_number || '—'), h('div', {}, [x.name, x.description, x.side].filter(Boolean).join(' · '))),
          h('td', { class: 'price' }, fmtPrice(x.price_usd)),
          h('td', {}, ids.length ? h('button', { class: 'chip modeled-chip', title: `Modeled as ${ids.join(', ')}`, dataset: { modeled: ids[0] },
            onclick: () => run(async () => { setTab('parts'); await pick(ids[0]); showDetail(ids[0], { scroll: true }); }) }, '✓ modeled') : null));
      }))));
  }
  function filterCatalog() {
    if (!els.catList) return;
    const q = catQuery.trim().toLowerCase(), qn = normPartNumber(q).toLowerCase();
    const match = (hay) => hay.includes(q) || (qn.length >= 4 && hay.includes(qn));
    let shown = 0;
    els.catList.querySelectorAll('details.cat').forEach((det) => {
      const ok = !q || match(det.dataset.search);
      det.hidden = !ok;
      if (ok) shown++;
      if (!q || !ok) return;
      det._render();
      det.open = true;
      // a category-name hit shows every line, otherwise only the matching lines
      const catHit = det.querySelector('summary .tree-name').textContent.toLowerCase().includes(q);
      det.querySelectorAll('tr').forEach((tr) => { tr.hidden = !catHit && !match(tr.dataset.search); });
    });
    if (!q) els.catList.querySelectorAll('tr[hidden]').forEach((tr) => { tr.hidden = false; });
    els.catList.querySelectorAll('.cat-group').forEach((g) => { g.hidden = !g.querySelector('details.cat:not([hidden])'); });
    els.catCount.textContent = q ? `${shown} matching categories` : '';
  }

  // ---------------------------------------------------------------- lightbox
  function openLightbox({ category, diagram }) {
    lightbox.replaceChildren(h('figure', {},
      h('button', { class: 'lightbox-close', 'aria-label': 'Close diagram' }, '×'),
      h('img', { src: diagram.image_url, alt: `${category.category} diagram ${diagram.index}` }),
      h('figcaption', {}, `${category.group ? `${category.group} › ` : ''}${category.category} · ${diagram.index}. ${diagram.title || ''}`)));
    lightbox.hidden = false;
  }
  function closeLightbox() { lightbox.hidden = true; lightbox.replaceChildren(); }

  viewer.on('loaded', () => { selected = null; rebuild(); });
  viewer.on('partClick', (p) => { if (!p) return; selected = p.id; if (!drawer.hidden) showDetail(p.id, { scroll: true }); });
  rebuild();
  return { open: () => setOpen(true), close: () => setOpen(false), rebuild, showDetail, setTab, element: drawer };
}
