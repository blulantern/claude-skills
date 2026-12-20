#!/usr/bin/env node
// Vehicle model pipeline CLI.
//   node tools/cli.mjs new <id> [--from <id>] [--body pickup|suv|sedan|hatch|coupe|wagon|van] [--name "Make Model"]
//   node tools/cli.mjs ingest <id>
//   node tools/cli.mjs build <id> [--phase frame|interior|exterior|all]
//   node tools/cli.mjs validate <id>
//   node tools/cli.mjs render <id> [--views a,b] [--paint-matrix]
//   node tools/cli.mjs export <id> [--compress]
//   node tools/cli.mjs web <id> | --all        # lean web copy into site/models (what the Vercel site serves)
//   node tools/cli.mjs list
//   node tools/cli.mjs doctor
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REG = path.join(ROOT, 'models', 'registry.json');
const [, , cmd, ...argv] = process.argv;
const flag = (name, def = null) => { const i = argv.indexOf(`--${name}`); return i < 0 ? def : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true; };
const id = argv.find((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && argv[i - 1] !== '--compress' && argv[i - 1] !== '--paint-matrix'));
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

function readReg() { try { return JSON.parse(fs.readFileSync(REG, 'utf8')); } catch { return { models: [] }; } }
function writeReg(reg) { fs.writeFileSync(REG, JSON.stringify(reg, null, 1)); }
function updateReg(mid, patch) {
  const reg = readReg();
  let e = reg.models.find((m) => m.id === mid);
  if (!e) { e = { id: mid, name: mid, status: 'draft', spec: `${mid}/spec.json`, glb: `${mid}/build/${mid}.glb`, thumbnail: `${mid}/reports/screenshots/front-3q.png`, gates: {}, tri_count: 0 }; reg.models.push(e); }
  Object.assign(e, patch, { gates: { ...e.gates, ...(patch.gates ?? {}) }, updated: new Date().toISOString() });
  writeReg(reg);
  return e;
}
function requireId() {
  if (!id || !ID_RE.test(id)) { console.error('error: a model id matching ^[a-z0-9-]+$ is required'); process.exit(2); }
  return id;
}

const commands = {
  async new() {
    const mid = requireId();
    const dir = path.join(ROOT, 'models', mid);
    if (fs.existsSync(dir)) { console.error(`error: models/${mid} already exists`); process.exit(1); }
    const from = flag('from');
    const body = flag('body', 'sedan');
    for (const d of ['sources', 'ingest', 'parts', 'cache', 'build', 'reports/screenshots']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    if (from) {
      // every vehicle gets its own base (CLAUDE.md, automobile-3d-model skill): never start from another model's spec
      console.error('error: --from is retired - every vehicle gets its own base (cli new <id> --body <style>), built from its own sources');
      process.exit(2);
      const src = path.join(ROOT, 'models', from);
      for (const f of ['materials.json', 'paints.json']) fs.copyFileSync(path.join(src, f), path.join(dir, f));
      const spec = JSON.parse(fs.readFileSync(path.join(src, 'spec.json'), 'utf8'));
      spec.vehicle = { ...spec.vehicle, id: mid };
      fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify(spec, null, 1));
    } else {
      const tdir = path.join(ROOT, 'tools', 'templates');
      const tpl = JSON.parse(fs.readFileSync(path.join(tdir, 'spec.template.json'), 'utf8'));
      const styles = JSON.parse(fs.readFileSync(path.join(tdir, 'body-styles.json'), 'utf8'));
      if (!styles[body]) { console.error(`error: unknown body style '${body}' (${Object.keys(styles).join(', ')})`); process.exit(2); }
      const [make, ...model] = String(flag('name', mid)).split(' ');
      tpl.vehicle = { ...tpl.vehicle, id: mid, make, model: model.join(' '), body_style: body, doors: styles[body].doors, seats: styles[body].seats };
      tpl.body_shell.cavities = styles[body].cavities;
      // NO template geometry: the body-style parts came from earlier builds (EV skateboard, R1T / BMW geometry) and, seeded
      // as placeholder parts, they showed through a new car's skin (DB12 Volante: SUV frame, pillars, roof rails, tyres).
      // The new spec gets only a checklist - required_parts: id, name, category, assembly - and validation fails until each
      // is authored from THIS vehicle's sources (or listed in coverage_omitted with a reason)
      tpl.parts = [];
      tpl.required_parts = styles[body].parts.map(({ id, name, category, assembly, parent }) => ({ id, name, category, assembly, ...(parent ? { parent } : {}) }));
      tpl.coverage_omitted = styles[body].omitted ?? [];
      fs.writeFileSync(path.join(dir, 'spec.json'), JSON.stringify(tpl, null, 1));
      for (const f of ['materials.json', 'paints.json']) fs.copyFileSync(path.join(tdir, f), path.join(dir, f));
    }
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${mid}\n\nStatus: draft. Put source drawings/PDFs/photos in \`sources/\`, then run:\n\n\`\`\`\nnode tools/cli.mjs ingest ${mid}\nnode tools/cli.mjs build ${mid}\nnode tools/cli.mjs validate ${mid}\nnode tools/cli.mjs render ${mid}\n\`\`\`\n`);
    updateReg(mid, { name: String(flag('name', mid)), status: 'draft', body_style: body });
    console.log(`created models/${mid} (${from ? `copied from ${from}` : `body style ${body}`})`);
  },

  async ingest() {
    const mid = requireId();
    const dir = path.join(ROOT, 'models', mid);
    const src = path.join(dir, 'sources');
    // walk sources/ recursively (photos/, drawings/ subfolders); never modify anything in it
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    const files = walk(src).map((p) => path.relative(src, p)).sort();
    const inventory = [];
    const log = [];
    // optional explicit view boxes / label overrides / hand-drawn dimensions for the drawing extractor
    const viewsCfg = ['ingest/views.json'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
    for (const f of files) {
      const p = path.join(src, f), st = fs.statSync(p);
      const hash = execFileSync('sha1sum', [p], { encoding: 'utf8' }).split(' ')[0];
      inventory.push({ file: f, bytes: st.size, sha1: hash, type: path.extname(f).slice(1).toLowerCase() });
      const ext = path.extname(f).toLowerCase();
      if (ext === '.dwg' || ext === '.dxf') {
        const args = [path.join(ROOT, 'tools/ingest/extract-dwg.mjs'), p, path.join(dir, 'ingest'), ...(viewsCfg ? ['--views', viewsCfg] : [])];
        const r = spawnSync('node', args, { encoding: 'utf8' });
        log.push(`## ${f}\n- extractor (${ext === '.dwg' ? 'libredwg-web WASM' : 'DXF reader'}): ${r.status === 0 ? 'OK' : 'FAILED'}${viewsCfg ? ` with ${path.relative(dir, viewsCfg)}` : ' (auto 2x2 layout)'}\n\n\`\`\`\n${(r.stdout + r.stderr).slice(0, 6000)}\n\`\`\`\n`);
        if (r.status === 0) for (const v of ['side', 'front', 'top', 'rear']) {
          const svg = path.join(dir, 'ingest', `view-${v}.svg`);
          if (fs.existsSync(svg)) spawnSync('magick', [svg, svg.replace('.svg', '.png')]);
        }
      } else if (ext === '.pdf') {
        const base = path.basename(f, ext);
        const pages = path.join(dir, 'ingest', 'pdf-pages');
        fs.mkdirSync(pages, { recursive: true });
        const r1 = spawnSync('pdftotext', ['-layout', p, path.join(dir, 'ingest', `${base}.txt`)]);
        const r2 = spawnSync('pdftoppm', ['-r', '150', '-png', p, path.join(pages, base.slice(0, 40))]);
        log.push(`## ${f}\n- pdftotext: ${r1.status === 0 ? 'OK' : 'FAILED'}\n- pdftoppm 150 dpi: ${r2.status === 0 ? 'OK' : 'FAILED'}\n- NEXT: view every page PNG\n`);
      } else if (!/\.(jpe?g|png|webp)$/i.test(ext) || true) {
        if (!/\.(jpe?g|png|webp)$/i.test(ext)) log.push(`## ${f}\n- no automatic extractor\n`);
      }
    }
    const photos = inventory.filter((x) => /^(jpe?g|png|webp)$/.test(x.type)).length;
    if (photos) log.push(`## photos\n- ${photos} reference image(s) inventoried (no extraction; see sources/photos/SOURCES.md and ingest/reference-brief.md)\n`);
    fs.writeFileSync(path.join(dir, 'ingest', 'inventory.json'), JSON.stringify(inventory, null, 1));
    fs.writeFileSync(path.join(dir, 'ingest', 'ingest-report.md'), `# Ingest report - ${mid}\n\n${new Date().toISOString()}\n\n${log.join('\n')}`);
    updateReg(mid, { status: 'ingested', gates: { 1: true } });
    console.log(`ingested ${files.length} source file(s); see models/${mid}/ingest/ingest-report.md`);
  },

  async build() {
    const mid = requireId();
    const { buildModel, exportPhases } = await import('./lib/assemble.mjs');
    const phase = flag('phase', 'all');
    const built = await buildModel(ROOT, mid, { phases: phase === 'all' ? null : [phase] });
    const dir = built.model.dir;
    const tris = built.report.reduce((a, r) => a + r.tris, 0);
    const sizes = phase === 'all' ? await exportPhases(ROOT, mid, built) : {};
    if (phase !== 'all') {
      const { exportGLB } = await import('./lib/export-glb.mjs');
      sizes[`${phase}.glb`] = await exportGLB(built.root, path.join(dir, 'build', `${phase}.glb`));
    }
    const heavy = [...built.report].sort((a, b) => b.tris - a.tris).slice(0, 10).map((r) => `${r.id}:${r.tris}`);
    const overBudget = built.report.filter((r) => r.budget && r.tris > r.budget).map((r) => `${r.id} ${r.tris}>${r.budget}`);
    fs.writeFileSync(path.join(dir, 'build', 'build-report.json'), JSON.stringify({ built: new Date().toISOString(), phase, ms: built.ms, nan_meshes: built.nan, triangles: tris, sizes, heaviest: heavy, over_budget: overBudget, parts: built.report }, null, 1));
    updateReg(mid, { tri_count: tris, spec_hash: built.model.specHash, name: `${built.model.spec.vehicle.make} ${built.model.spec.vehicle.model}`, status: phase === 'all' ? 'complete' : phase });
    console.log(`built ${built.report.length} parts, ${tris} triangles in ${built.ms} ms; NaN meshes: ${built.nan}`);
    console.log(`heaviest: ${heavy.join(', ')}`);
    if (overBudget.length) console.log(`over budget: ${overBudget.join('; ')}`);
  },

  async validate() {
    const mid = requireId();
    const { validateModel } = await import('./lib/validate.mjs');
    const res = await validateModel(ROOT, mid);
    updateReg(mid, { gates: res.gates, ...(res.pass ? { status: 'complete' } : {}) });
    console.log(res.summary);
    if (!res.pass) process.exitCode = 1;
  },

  async render() {
    const mid = requireId();
    const r = spawnSync('node', [path.join(ROOT, 'tools/render.mjs'), mid, ...argv.filter((a) => a !== mid)], { stdio: 'inherit' });
    process.exitCode = r.status ?? 1;
  },

  async export() {
    const mid = requireId();
    const { NodeIO } = await import('@gltf-transform/core');
    const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
    const fns = await import('@gltf-transform/functions');
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    const src = path.join(ROOT, 'models', mid, 'build', `${mid}.glb`);
    const doc = await io.read(src);
    await doc.transform(fns.dedup(), fns.weld(), fns.quantize({ quantizePosition: 14, quantizeNormal: 10 }));
    const out = src.replace('.glb', '.min.glb');
    await io.write(out, doc);
    updateReg(mid, { glb_min: `${mid}/build/${mid}.min.glb`, glb_min_bytes: fs.statSync(path.join(ROOT, 'models', mid, 'build', `${mid}.min.glb`)).size }); // the viewer loads this by default (?full=1 for the raw GLB)
    console.log(`wrote ${path.relative(ROOT, out)} (${(fs.statSync(out).size / 1e6).toFixed(2)} MB, from ${(fs.statSync(src).size / 1e6).toFixed(2)} MB)`);
  },

  async web() {
    const { webExport, writeSiteRegistry } = await import('./lib/web-export.mjs');
    const reg = readReg();
    const ids = flag('all') === true ? reg.models.map((m) => m.id) : [requireId()];
    const entries = [];
    for (const mid of ids) {
      const { entry, stats } = await webExport(ROOT, mid, reg.models.find((m) => m.id === mid));
      entries.push(entry);
      console.log(`${mid}: ${(stats.bytesIn / 1e6).toFixed(1)} MB -> ${(stats.bytes / 1e6).toFixed(1)} MB, ${stats.trisIn} -> ${stats.tris} triangles, ${stats.textures} textures -> site/models/${entry.glb}`);
    }
    writeSiteRegistry(ROOT, entries, reg.models.map((m) => m.id));
  },

  async list() {
    const reg = readReg();
    const rows = reg.models.map((m) => [m.id, m.status, Object.entries(m.gates ?? {}).filter(([, v]) => v).map(([k]) => k).join(',') || '-', String(m.tri_count ?? 0), m.updated ?? '-']);
    const head = ['id', 'status', 'gates passed', 'triangles', 'updated'];
    const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
    for (const r of [head, ...rows]) console.log(r.map((c, i) => c.padEnd(w[i])).join('  '));
  },

  async doctor() {
    const { openscadVersion } = await import('./lib/scad.mjs');
    const check = (name, fn) => { let v; try { v = fn(); } catch (e) { v = null; } console.log(`${v ? 'ok  ' : 'MISS'} ${name}${v ? `: ${String(v).split('\n')[0]}` : ''}`); return !!v; };
    const sh = (c, a) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    check('node', () => process.version);
    check('python3', () => sh('python3', ['--version']));
    check('openscad (2021.01+)', () => openscadVersion());
    check('libredwg-web (WASM)', () => fs.existsSync(path.join(ROOT, 'node_modules/@mlightcad/libredwg-web')) && 'installed');
    check('poppler pdftoppm', () => sh('pdftoppm', ['-v']) || 'installed');
    check('imagemagick', () => sh('magick', ['-version']));
    check('three', () => JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/three/package.json'))).version);
    check('gltf-validator', () => fs.existsSync(path.join(ROOT, 'node_modules/gltf-validator')) && 'installed');
    check('playwright', () => fs.existsSync(path.join(ROOT, 'node_modules/playwright')) && 'installed');
    check('chrome for rendering', () => (fs.existsSync('/usr/bin/google-chrome') && '/usr/bin/google-chrome') || null);
    // optional OpenSCAD libraries some opt-in modules use (tools/scad: dotSCAD sweeps; models list which they need)
    const libDirs = [process.env.OPENSCADPATH, path.join(os.homedir(), '.local/share/OpenSCAD/libraries'), path.join(os.homedir(), 'Documents/OpenSCAD/libraries'), '/usr/share/openscad/libraries'].filter(Boolean).flatMap((d) => d.split(':'));
    for (const lib of ['dotSCAD', 'Round-Anything', 'BOSL', 'NopSCADlib']) check(`openscad library ${lib} (optional)`, () => libDirs.map((d) => path.join(d, lib)).find((d) => fs.existsSync(d)) || null);
  },
};

if (!commands[cmd]) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 12).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(cmd ? 2 : 0);
}
await commands[cmd]();
