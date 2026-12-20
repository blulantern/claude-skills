#!/usr/bin/env node
// Scrape an OEM parts catalog hosted on RevolutionParts (e.g. mbparts.mbusa.com) into models/<id>/sources/catalog.
// Many of these sites sit behind Cloudflare: headless sessions are challenged after the first page. Probe access in
// Phase 0 and ask the user how to proceed (their own browser via the Chrome extension, saved pages, or a licensed
// export); never work around the bot protection.
//
// Phases (each resumable; re-run to continue):
//   categories  -> raw/<slug>.json for every category page (skips cached)
//   diagrams    -> diagrams/<slug>__<index>.<ext> (skips existing files)
//   details     -> raw/_details/<partnum>.json for parts with a product photo (optional)
//   build       -> catalog.json, catalog.csv, README stats (pure, no network)
//
// Usage: node tools/catalog/scrape.mjs [categories|diagrams|details|build|all] --url <vehicle url> --model <id> [--name text] [--limit N] [--only slug]
//
// Read-only: never clicks add-to-cart, never logs in, never submits forms. The only
// interaction is expanding collapsed diagram panels (if any) so the site lazy-loads them.

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argOf = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
// --url <vehicle page of a RevolutionParts-hosted OEM catalog> --model <model id>; the defaults are the first project's
const ROOT_URL = argOf('url', 'https://mbparts.mbusa.com/v-2026-mercedes-benz-amg-gt-43--4matic--3-0l-l6-electric-gas');
const ORIGIN = new URL(ROOT_URL).origin;
const MODEL_ID = argOf('model', 'amg-gt43-x290');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.join(REPO, 'models', MODEL_ID, 'sources/catalog');
const RAW = path.join(OUT, 'raw');
const DETAILS = path.join(RAW, '_details');
const DIAG = path.join(OUT, 'diagrams');
const SKIP = new Set(['auto-parts', 'accessories']);
const MAX_DETAILS = 3000;

const args = process.argv.slice(2);
const phase = args.find(a => !a.startsWith('--')) || 'all';
const limit = args.includes('--limit') ? +args[args.indexOf('--limit') + 1] : Infinity;
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;

for (const d of [RAW, DETAILS, DIAG]) fs.mkdirSync(d, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const politeDelay = () => sleep(1000 + Math.random() * 1000);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const readJSON = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJSON = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 1)); fs.renameSync(f + '.tmp', f); };
const absUrl = u => (!u ? null : u.startsWith('//') ? 'https:' + u : u.startsWith('/') ? ORIGIN + u : u);

async function withRetry(label, fn, tries = 4) {
  let err;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      err = e;
      const wait = (/HTTP 403/.test(e.message) ? 20000 : 3000) * 2 ** i + Math.random() * 2000;
      log(`  ! ${label} attempt ${i + 1} failed: ${String(e.message).split('\n')[0]}; retry in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    }
  }
  throw err;
}

let browser, ctx;
async function getPage() {
  if (!browser) {
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
    ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1440, height: 1000 }, locale: 'en-US' });
    // Note: do not block images/scripts; the site's bot protection (DataDome) 403s
    // sessions whose resource loading looks abnormal.
  }
  return ctx.newPage();
}

async function gotoOk(page, url) {
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const st = resp ? resp.status() : 0;
  if (st >= 400) throw new Error(`HTTP ${st} for ${url}`);
  return st;
}

// ---------------------------------------------------------------- category list
async function listCategories() {
  const cacheFile = path.join(RAW, '_root.json');
  if (fs.existsSync(cacheFile)) return readJSON(cacheFile).categories;
  const page = await getPage();
  const cats = await withRetry('root', async () => {
    await gotoOk(page, ROOT_URL);
    return page.evaluate(root => {
      const seen = new Map();
      for (const a of document.querySelectorAll('a[href]')) {
        const href = a.href.split('#')[0].split('?')[0];
        if (!href.startsWith(root + '/')) continue;
        const slug = href.slice(root.length + 1);
        if (!slug || slug.includes('/')) continue;
        const title = (a.getAttribute('title') || '').trim();
        const text = a.textContent.trim().replace(/\s+/g, ' ');
        const prev = seen.get(slug);
        if (!prev || (!prev.title && title)) seen.set(slug, { slug, url: href, title, text });
      }
      return [...seen.values()];
    }, ROOT_URL);
  });
  await page.close();
  const categories = cats.filter(c => !['auto-parts', 'accessories'].includes(c.slug)).map(c => {
    let group = null, category = c.text;
    const m = c.title.match(/^(.*?):\s*(.*)$/);
    if (m) { group = m[1].trim(); category = m[2].trim(); }
    if (c.slug.startsWith('accessories-')) group = 'Accessories';
    return { group, category, slug: c.slug, url: c.url };
  });
  writeJSON(cacheFile, { fetched_at: new Date().toISOString(), url: ROOT_URL, skipped: [...SKIP], categories });
  return categories;
}

// ---------------------------------------------------------------- category page extraction
function extractInPage() {
  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null);
  const panelsEl = document.querySelector('.oem-assemblies-panels');
  const out = {
    h1: txt(document.querySelector('h1')),
    lazy_template: panelsEl?.dataset.lazyAssemblyUrlTemplate || null,
    pagination: !!document.querySelector('.pagination, [rel="next"], .load-more, .show-more-parts'),
    panels: [],
  };
  const panels = [...document.querySelectorAll('.oem-assembly-panel')];
  panels.forEach((p, pi) => {
    const body = p.querySelector('.oem-assembly-panel-body');
    const img = p.querySelector('img.parts-diagram');
    const imgBox = p.querySelector('.pp-image');
    const hotspots = [...p.querySelectorAll('.hotspot[data-reference-code]')].map(h => ({
      callout: h.dataset.referenceCode,
      top: parseFloat(h.style.top), left: parseFloat(h.style.left),
      width: parseFloat(h.style.width), height: parseFloat(h.style.height),
      skus: [...h.querySelectorAll('[data-sku]')].map(b => b.dataset.sku),
    }));
    // price info from add-to-cart data attributes (rows without a button show no price)
    const priceBySku = {};
    for (const b of p.querySelectorAll('[data-sku][data-msrp]')) {
      if (!(b.dataset.sku in priceBySku) || priceBySku[b.dataset.sku] == null) priceBySku[b.dataset.sku] = b.dataset.msrp || null;
    }
    const rows = [...p.querySelectorAll('.part-row')].map(r => {
      const titleA = r.querySelector('.product-title a');
      const pnA = r.querySelector('.product-partnum a');
      const photo = r.querySelector('.product-image-col img');
      const sale = txt(r.querySelector('.product-pricing .sale-price'));
      const list = r.querySelector('.product-pricing .list-price');
      const btn = r.querySelector('button.add-to-cart[data-sku]');
      return {
        row_id: r.id,
        callout: r.dataset.referenceCode ?? txt(r.querySelector('.reference-code-col')),
        part_number: r.dataset.partNum || txt(pnA),
        name: txt(titleA),
        brand: txt(r.querySelector('.product-manufacturer strong')),
        sale_price_text: sale,
        list_price_text: list ? txt(list).replace(/^MSRP\s*/i, '') : null,
        btn_msrp: btn?.dataset.msrp ?? null,
        btn_sale: btn?.dataset.salePrice ?? null,
        hotspot_msrp: null,
        purchasable: !!btn,
        status_text: txt(r.querySelector('.marketplace-purchase-col'))?.replace(/Add to Cart|View Details|[-+]/g, '').trim() || null,
        description: txt(r.querySelector('.specific_description')),
        partnum_title: pnA?.getAttribute('title') || null,
        detail_url: titleA?.getAttribute('href') || pnA?.getAttribute('href') || null,
        photo_url: photo?.getAttribute('src') || photo?.dataset.src || null,
        extra_text: [...r.querySelectorAll('.product-more-info > *:not(.specific_description), .product-notes, .part-notes')].map(e => txt(e)).filter(Boolean),
      };
    });
    for (const r of rows) r.hotspot_msrp = priceBySku[r.part_number] ?? null;
    out.panels.push({
      index: pi,
      dom_index: p.querySelector('[data-assembly-index]')?.dataset.assemblyIndex ?? String(pi),
      title: txt(p.querySelector('.oem-assembly-panel-title')),
      site_count: txt(p.querySelector('.oem-assembly-panel-count')),
      loaded: body?.dataset.isLoaded ?? null,
      image_url: img?.getAttribute('src') || img?.dataset.src || null,
      image_display: imgBox ? { width: parseFloat(imgBox.style.width), height: parseFloat(imgBox.style.height) } : null,
      hotspots,
      rows,
    });
  });
  return out;
}

async function scrapeCategory(cat) {
  const page = await getPage();
  try {
    await gotoOk(page, cat.url);
    await page.waitForSelector('.oem-assemblies-module, .oem-assembly-panel, h1', { timeout: 30000 });
    // Expand any panel that has not been lazy-loaded yet (site JS fetches it on toggle).
    const n = await page.locator('.oem-assembly-panel').count();
    for (let i = 0; i < n; i++) {
      const body = page.locator('.oem-assembly-panel-body').nth(i);
      const loaded = await body.getAttribute('data-is-loaded');
      if (loaded === '1') continue;
      await page.locator('.oem-assembly-panel-toggle').nth(i).click();
      await page.waitForFunction(idx => {
        const b = document.querySelectorAll('.oem-assembly-panel-body')[idx];
        return b && (b.dataset.isLoaded === '1' || b.querySelector('.part-row'));
      }, i, { timeout: 30000 });
      await sleep(800);
    }
    const data = await page.evaluate(extractInPage);
    if (!data.panels.length) throw new Error('no diagram panels found');
    return { ...cat, fetched_at: new Date().toISOString(), ...data };
  } finally {
    await page.close();
  }
}

async function phaseCategories() {
  const cats = (await listCategories()).filter(c => !only || c.slug === only);
  log(`categories: ${cats.length}`);
  const failed = [];
  let done = 0;
  for (const cat of cats) {
    if (done >= limit) break;
    const f = path.join(RAW, `${cat.slug}.json`);
    if (fs.existsSync(f)) continue;
    try {
      const data = await withRetry(cat.slug, () => scrapeCategory(cat));
      writeJSON(f, data);
      const rows = data.panels.reduce((s, p) => s + p.rows.length, 0);
      log(`ok ${cat.slug}: ${data.panels.length} diagram(s), ${rows} parts`);
    } catch (e) {
      failed.push({ slug: cat.slug, error: String(e.message) });
      log(`FAIL ${cat.slug}: ${e.message}`);
    }
    done++;
    await politeDelay();
  }
  writeJSON(path.join(RAW, '_failed.json'), failed);
}

// ---------------------------------------------------------------- diagrams
function extFromUrl(u, ct) {
  const m = (u || '').match(/\.(png|jpe?g|gif|webp|svg)(?:$|\?)/i);
  if (m) return m[1].toLowerCase().replace('jpeg', 'jpg');
  if (ct?.includes('png')) return 'png';
  if (ct?.includes('jpeg')) return 'jpg';
  if (ct?.includes('webp')) return 'webp';
  if (ct?.includes('gif')) return 'gif';
  return 'bin';
}

async function phaseDiagrams() {
  await getPage().then(p => p.close());
  const req = ctx.request;
  const files = fs.readdirSync(RAW).filter(f => f.endsWith('.json') && !f.startsWith('_'));
  const failed = [];
  for (const f of files) {
    const cat = readJSON(path.join(RAW, f));
    for (const p of cat.panels) {
      const url = absUrl(p.image_url);
      if (!url) continue;
      const base = `${cat.slug}__${p.index + 1}`;
      if (fs.readdirSync(DIAG).some(x => x.startsWith(base + '.'))) continue;
      try {
        const body = await withRetry(base, async () => {
          const r = await req.get(url, { headers: { 'User-Agent': UA, Referer: cat.url }, timeout: 60000 });
          if (!r.ok()) throw new Error(`HTTP ${r.status()}`);
          return { buf: await r.body(), ct: r.headers()['content-type'] || '' };
        });
        if (!/^image\//.test(body.ct)) throw new Error(`unexpected content-type ${body.ct}`);
        const ext = extFromUrl(url, body.ct);
        fs.writeFileSync(path.join(DIAG, `${base}.${ext}`), body.buf);
        log(`img ${base}.${ext} ${body.buf.length}B`);
      } catch (e) { failed.push({ file: base, url, error: e.message }); log(`FAIL img ${base}: ${e.message}`); }
      await sleep(500 + Math.random() * 700);
    }
  }
  writeJSON(path.join(RAW, '_failed_diagrams.json'), failed);
}

// ---------------------------------------------------------------- details
function allRows() {
  const out = [];
  for (const f of fs.readdirSync(RAW).filter(f => f.endsWith('.json') && !f.startsWith('_'))) {
    const cat = readJSON(path.join(RAW, f));
    for (const p of cat.panels) for (const r of p.rows) out.push({ cat, p, r });
  }
  return out;
}
const isRealPhoto = u => !!u && /cdn-product-images|rp-part-images/.test(u) && !/no[-_]?image|placeholder|default/i.test(u);
const pnKey = pn => pn.replace(/[^0-9A-Za-z]/g, '');

async function phaseDetails() {
  const want = new Map();
  for (const { r } of allRows()) if (isRealPhoto(r.photo_url) && r.detail_url && !want.has(r.part_number)) want.set(r.part_number, r.detail_url);
  log(`parts with product photo: ${want.size}`);
  if (want.size > MAX_DETAILS) { log(`> ${MAX_DETAILS}; skipping detail pages`); writeJSON(path.join(DETAILS, '_skipped.json'), { reason: 'too many', count: want.size }); return; }
  const failed = [];
  let done = 0;
  for (const [pn, rel] of want) {
    if (done >= limit) break;
    const f = path.join(DETAILS, `${pnKey(pn)}.json`);
    if (fs.existsSync(f)) continue;
    const page = await getPage();
    try {
      const data = await withRetry(pn, async () => {
        await gotoOk(page, absUrl(rel));
        return page.evaluate(() => {
          const prods = [];
          for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
            try { const d = JSON.parse(s.textContent); for (const x of [].concat(d)) if (x['@type'] === 'Product') prods.push(x); } catch {}
          }
          return { product: prods[0] || null, h1: document.querySelector('h1')?.textContent.trim() || null };
        });
      });
      if (!data.product) throw new Error('no Product JSON-LD');
      writeJSON(f, { part_number: pn, url: absUrl(rel), fetched_at: new Date().toISOString(), ...data });
      done++;
      if (done % 50 === 0) log(`details ${done}/${want.size}`);
    } catch (e) { failed.push({ part_number: pn, error: e.message }); log(`FAIL detail ${pn}: ${e.message}`); }
    finally { await page.close(); }
    await politeDelay();
  }
  writeJSON(path.join(DETAILS, '_failed.json'), failed);
}

// ---------------------------------------------------------------- build
const NOT_GT43 = [
  [/eight[- ]cylinder|\bV8\b|8[- ]cyl/i, 'V8 / eight-cylinder'],
  [/\b63\b|E[- ]?PERFORMANCE|plug[- ]?in/i, 'AMG GT 63 / E PERFORMANCE variant'],
  [/hochvolt|high[- ]voltage/i, 'high-voltage (PHEV) system'],
  [/diesel/i, 'diesel'],
  [/four[- ]cylinder|4[- ]cyl/i, 'four-cylinder'],
  [/right[- ]hand drive|\bRHD\b/i, 'right-hand drive'],
];
function notGt43(title) {
  for (const [re, why] of NOT_GT43) if (re.test(title || '')) return why;
  return null;
}
function parseSide(...texts) {
  const t = texts.filter(Boolean).join(' ').toLowerCase()
    .replace(/(left|right)[- ]hand[- ]drive/g, '').replace(/\b(lhd|rhd)\b/g, '');
  const l = /\bleft\b|\blh\b/.test(t), r = /\bright\b|\brh\b/.test(t);
  return l && r ? 'LR' : l ? 'L' : r ? 'R' : null;
}
function money(...vals) {
  for (const v of vals) {
    if (v == null || v === '') continue;
    const n = parseFloat(String(v).replace(/[^0-9.]/g, ''));
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}
const csvCell = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

function phaseBuild() {
  const root = readJSON(path.join(RAW, '_root.json'));
  const failed = fs.existsSync(path.join(RAW, '_failed.json')) ? readJSON(path.join(RAW, '_failed.json')) : [];
  const failedImgs = fs.existsSync(path.join(RAW, '_failed_diagrams.json')) ? readJSON(path.join(RAW, '_failed_diagrams.json')) : [];
  const diagFiles = new Set(fs.readdirSync(DIAG));
  const details = {};
  for (const f of fs.readdirSync(DETAILS).filter(f => f.endsWith('.json') && !f.startsWith('_'))) {
    const d = readJSON(path.join(DETAILS, f)); details[d.part_number] = d;
  }
  const categories = [];
  const missing = [];
  let nParts = 0, nDiag = 0, countMismatch = 0;
  const csv = [['group', 'category', 'slug', 'diagram_index', 'diagram', 'callout', 'part_number', 'name', 'side', 'price_usd', 'description', 'likely_not_gt43'].join(',')];
  const unique = new Set();
  for (const c of root.categories) {
    const f = path.join(RAW, `${c.slug}.json`);
    if (!fs.existsSync(f)) { missing.push(c.slug); continue; }
    const raw = readJSON(f);
    const catWhy = notGt43(`${c.group} ${c.category}`);
    const cat = { group: c.group, category: c.category, slug: c.slug, url: c.url, likely_not_gt43: !!catWhy, not_gt43_reason: catWhy, diagrams: [] };
    for (const p of raw.panels) {
      const index = p.index + 1;
      const title = (p.title || '').replace(/^Diagram\s+\d+:\s*/i, '') || null;
      const base = `${c.slug}__${index}`;
      const imageFile = [...diagFiles].find(x => x.startsWith(base + '.')) || null;
      const dWhy = catWhy || notGt43(title);
      const diag = {
        index, title, site_label: p.title, site_count: p.site_count ? +p.site_count : null,
        image_url: absUrl(p.image_url), image_file: imageFile ? `diagrams/${imageFile}` : null,
        image_display_size: p.image_display, likely_not_gt43: !!dWhy, not_gt43_reason: dWhy,
        hotspots: p.hotspots.map(h => ({ callout: h.callout, x: h.left, y: h.top, w: h.width, h: h.height })),
        parts: [],
      };
      for (const r of p.rows) {
        const det = details[r.part_number];
        const props = Object.fromEntries((det?.product?.additionalProperty || []).map(x => [x.name, x.value]));
        const notes = [
          r.partnum_title && r.partnum_title !== r.description ? r.partnum_title : null,
          ...(r.extra_text || []),
          !r.purchasable && r.status_text ? `site status: ${r.status_text}` : null,
        ].filter(Boolean);
        const part = {
          callout: r.callout || null,
          name: r.name,
          part_number: r.part_number,
          brand: r.brand,
          price_usd: money(r.sale_price_text, r.btn_sale, r.list_price_text, r.btn_msrp, r.hotspot_msrp),
          price_shown_on_page: !!(r.sale_price_text || r.list_price_text),
          purchasable: r.purchasable,
          description: r.description,
          notes: notes.length ? notes.join(' | ') : null,
          side: parseSide(r.description, r.name, props.Positions),
          detail_url: absUrl(r.detail_url),
          photo_url: absUrl(r.photo_url),
        };
        if (det) {
          const imgs = [].concat(det.product.image || []).map(i => (typeof i === 'string' ? i : i.url));
          part.detail = {
            positions: props.Positions || null,
            fitment_notes: props['Fitment Notes'] || null,
            superseded: props['Superseded MPNs'] ? props['Superseded MPNs'].split(/,\s*/) : [],
            other_names: props['Other Names'] || null,
            fitment_models: props['Fitment Models'] || null,
            fitment_years: props['Fitment Years'] || null,
            images: imgs,
            properties: props,
          };
        }
        diag.parts.push(part);
        unique.add(part.part_number);
        nParts++;
        csv.push([c.group, c.category, c.slug, index, title, part.callout, part.part_number, part.name, part.side, part.price_usd, part.description, diag.likely_not_gt43].map(csvCell).join(','));
      }
      if (diag.site_count != null && diag.site_count !== diag.parts.length) countMismatch++;
      cat.diagrams.push(diag);
      nDiag++;
    }
    categories.push(cat);
  }
  const catalog = {
    source_url: ROOT_URL,
    scraped_at: new Date().toISOString(),
    vehicle: { model_id: MODEL_ID, name: argOf('name', MODEL_ID) },
    categories,
  };
  writeJSON(path.join(OUT, 'catalog.json'), catalog);
  fs.writeFileSync(path.join(OUT, 'catalog.csv'), csv.join('\n') + '\n');
  const stats = {
    categories_listed: root.categories.length, categories_scraped: categories.length, diagrams: nDiag,
    diagram_images: diagFiles.size, parts: nParts, unique_part_numbers: unique.size,
    details_fetched: Object.keys(details).length, missing_categories: missing, failed_categories: failed,
    failed_diagram_images: failedImgs, diagrams_with_count_mismatch: countMismatch,
    flagged_categories: categories.filter(c => c.likely_not_gt43).map(c => `${c.slug} (${c.not_gt43_reason})`),
    flagged_diagrams: categories.flatMap(c => c.diagrams.filter(d => d.likely_not_gt43 && !c.likely_not_gt43).map(d => `${c.slug}#${d.index} ${d.title} (${d.not_gt43_reason})`)),
    multi_diagram_categories: categories.filter(c => c.diagrams.length > 1).length,
    parts_without_price: categories.flatMap(c => c.diagrams.flatMap(d => d.parts)).filter(p => p.price_usd == null).length,
  };
  writeJSON(path.join(RAW, '_stats.json'), stats);
  console.log(JSON.stringify(stats, null, 1));
}

// ---------------------------------------------------------------- main
try {
  if (phase === 'categories' || phase === 'all') await phaseCategories();
  if (phase === 'diagrams' || phase === 'all') await phaseDiagrams();
  if (phase === 'details' || phase === 'all') await phaseDetails();
  if (phase === 'build' || phase === 'all') phaseBuild();
} finally {
  if (browser) await browser.close();
}
