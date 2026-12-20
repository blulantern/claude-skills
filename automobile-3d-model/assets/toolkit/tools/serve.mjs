#!/usr/bin/env node
// Local static server + tiny dev API for the viewer and model manager.
// Bound to 127.0.0.1 by default. Usage: node tools/serve.mjs   (PORT env, default 5173)
// HOST=0.0.0.0 serves it on the local network too: the machine's own addresses and hostname are then accepted as Host
// headers, and requests from other machines are read-only (spec saves, uploads and CLI runs only from this machine).
//
// API (JSON unless noted):
//   GET  /api/registry                      models/registry.json ({models: []} if missing)
//   GET  /api/models/:id/spec               spec.json
//   PUT  /api/models/:id/spec               write spec.json (body must parse as JSON)
//   GET  /api/models/:id/sources            list files in sources/
//   POST /api/models/:id/sources?name=f.ext upload raw body into sources/ (sanitised name, size limit, no overwrite)
//   POST /api/run {cmd, args[]}             spawn `node tools/cli.mjs <cmd> ...args`; streams stdout/stderr as chunked
//                                           text/plain, ending with a line "[exit <code>]"
//   GET  /api/commands                      whitelisted commands
//   GET  /api/config                        { modelsUrl, registryUrl, commands, cli, managerTools }
//
// MODEL_MANAGER_TOOLS (environment, or .env at the repo root; default false): true shows the manager's Pipeline, Spec,
// Parts and Files & exports tools and allows the write endpoints (PUT spec, POST sources, POST /api/run). False shows
// a rotating preview of the selected model and refuses those endpoints with 403.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ID_RE = /^[a-z0-9-]+$/;
export const COMMANDS = ['new', 'build', 'validate', 'render', 'export', 'list', 'doctor'];
const ID_COMMANDS = new Set(['new', 'build', 'validate', 'render', 'export']);
const ARG_RE = /^[A-Za-z0-9_.,:=@#+\-/]*$/;
const MAX_SPEC_BYTES = 5 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
const RUN_TIMEOUT_MS = 30 * 60 * 1000;

/** KEY=VALUE pairs from a .env file ({} when absent); quotes stripped, # comments and blank lines ignored. */
export function readEnvFile(file) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return {}; }
  const out = {};
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}
const truthy = (v) => /^(1|true|yes|on)$/i.test(String(v ?? '').trim());
/** MODEL_MANAGER_TOOLS: the process environment wins over <root>/.env; unset = false (tools hidden). */
export function managerToolsEnabled(root = ROOT) {
  return truthy(process.env.MODEL_MANAGER_TOOLS ?? readEnvFile(path.join(root, '.env')).MODEL_MANAGER_TOOLS);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream',
  '.wasm': 'application/wasm', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
  '.pdf': 'application/pdf', '.stl': 'model/stl',
};

export function sanitizeFilename(name) {
  if (typeof name !== 'string') return null;
  let base = name.split(/[\\/]/).pop() || '';
  base = base.normalize('NFKD').replace(/[^\w.\-() ]+/g, '_').replace(/\s+/g, '_').replace(/^[.\-_]+/, '').slice(0, 128);
  if (!base || base === '.' || base === '..') return null;
  return base;
}

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

function sendJSON(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, `Body exceeds ${limit} bytes`);
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

/**
 * startServer({ port, host, root, modelsDir, cliPath, log, managerTools }) -> Promise<{ server, port, url, close() }>
 * managerTools: overrides MODEL_MANAGER_TOOLS (see the header).
 */
export function startServer(opts = {}) {
  const root = path.resolve(opts.root || ROOT);
  const modelsDir = path.resolve(opts.modelsDir || path.join(root, 'models'));
  const cliPath = path.resolve(opts.cliPath || path.join(root, 'tools', 'cli.mjs'));
  const host = opts.host || '127.0.0.1';
  const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
  // names this server answers to: loopback always; the machine's interface addresses and hostname when bound beyond it
  const hostNames = () => ['127.0.0.1', 'localhost', '[::1]', ...(LOOPBACK.has(host) ? [] : [
    ...Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address),
    os.hostname().toLowerCase(), `${os.hostname().toLowerCase()}.local`])];
  const fromThisMachine = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const log = opts.log ?? (() => {});
  const managerTools = opts.managerTools ?? managerToolsEnabled(root);
  const requireTools = (req) => {
    if (!managerTools) throw new HttpError(403, 'Model manager tools are disabled (set MODEL_MANAGER_TOOLS=true in .env)');
    if (!fromThisMachine(req)) throw new HttpError(403, 'Write requests are only accepted from this machine');
  };
  const children = new Set();

  const modelDir = (id) => {
    if (!ID_RE.test(id)) throw new HttpError(400, `Invalid model id "${id}" (expected ${ID_RE})`);
    return path.join(modelsDir, id);
  };

  // Local-only guards: reject foreign Host headers (DNS rebinding) and cross-site requests.
  function checkLocal(req, port) {
    const hostHdr = (req.headers.host || '').toLowerCase();
    const ok = hostNames().map((h) => `${h}:${port}`);
    if (!ok.includes(hostHdr)) throw new HttpError(403, 'Forbidden host');
    const origin = req.headers.origin;
    if (origin && !ok.some((h) => origin === `http://${h}`)) throw new HttpError(403, 'Cross-origin request refused');
  }

  async function api(req, res, url, port) {
    checkLocal(req, port);
    const p = url.pathname;
    let m;
    if (req.method === 'GET' && p === '/api/registry') {
      let reg;
      try { reg = JSON.parse(await fsp.readFile(path.join(modelsDir, 'registry.json'), 'utf8')); }
      catch (e) { if (e.code === 'ENOENT') return sendJSON(res, 200, { models: [] }); throw e; }
      // Annotate with on-disk facts so the manager never requests files that do not exist.
      const size = (rel) => { try { const f = path.resolve(modelsDir, rel); return f.startsWith(modelsDir + path.sep) ? fs.statSync(f).size : null; } catch { return null; } };
      for (const m of reg.models || []) {
        if (!m || typeof m.id !== 'string' || !ID_RE.test(m.id)) continue;
        const thumb = m.thumbnail || `${m.id}/reports/screenshots/front-3q.png`;
        const glbs = [m.glb || `${m.id}/build/${m.id}.glb`, ...['frame', 'interior', 'exterior'].map((n) => `${m.id}/build/${n}.glb`)];
        m._files = { thumbnail: size(thumb) !== null ? thumb : null, glbs: Object.fromEntries(glbs.map((g) => [g, size(g)])) };
      }
      return sendJSON(res, 200, reg);
    }
    if (req.method === 'GET' && p === '/api/commands') return sendJSON(res, 200, { commands: COMMANDS });
    if (req.method === 'GET' && p === '/api/config') {
      const rel = path.relative(root, modelsDir).split(path.sep).join('/');
      const schemaRel = 'tools/schema/vehicle-spec.schema.json';
      return sendJSON(res, 200, { schemaUrl: fs.existsSync(path.join(root, schemaRel)) ? `/${schemaRel}` : null, commands: COMMANDS, modelsUrl: rel.startsWith('..') ? null : `/${rel}/`, registryUrl: rel.startsWith('..') ? null : `/${rel}/registry.json`, cli: fs.existsSync(cliPath), managerTools });
    }
    if ((m = p.match(/^\/api\/models\/([^/]+)\/spec$/))) {
      const dir = modelDir(decodeURIComponent(m[1]));
      const file = path.join(dir, 'spec.json');
      if (req.method === 'GET') {
        try { return sendJSON(res, 200, JSON.parse(await fsp.readFile(file, 'utf8'))); }
        catch (e) { if (e.code === 'ENOENT') throw new HttpError(404, 'spec.json not found'); throw new HttpError(500, `spec.json unreadable: ${e.message}`); }
      }
      if (req.method === 'PUT') {
        requireTools(req);
        if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'Content-Type must be application/json');
        if (!fs.existsSync(dir)) throw new HttpError(404, `Model "${m[1]}" does not exist`);
        const raw = (await readBody(req, MAX_SPEC_BYTES)).toString('utf8');
        let parsed;
        try { parsed = JSON.parse(raw); } catch (e) { throw new HttpError(400, `Invalid JSON: ${e.message}`); }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new HttpError(400, 'spec must be a JSON object');
        const tmp = `${file}.${process.pid}.tmp`;
        await fsp.writeFile(tmp, JSON.stringify(parsed, null, 2) + '\n');
        await fsp.rename(tmp, file);
        return sendJSON(res, 200, { ok: true, bytes: Buffer.byteLength(raw) });
      }
      throw new HttpError(405, 'Method not allowed');
    }
    if ((m = p.match(/^\/api\/models\/([^/]+)\/sources$/))) {
      const dir = modelDir(decodeURIComponent(m[1]));
      if (!fs.existsSync(dir)) throw new HttpError(404, `Model "${m[1]}" does not exist`);
      const src = path.join(dir, 'sources');
      if (req.method === 'GET') {
        const files = fs.existsSync(src) ? await fsp.readdir(src, { withFileTypes: true }) : [];
        const out = [];
        for (const f of files) if (f.isFile()) out.push({ name: f.name, size: (await fsp.stat(path.join(src, f.name))).size });
        return sendJSON(res, 200, { files: out });
      }
      if (req.method === 'POST') {
        requireTools(req);
        if (req.headers['x-requested-with'] !== 'vehicle-manager') throw new HttpError(403, 'Missing X-Requested-With: vehicle-manager');
        const name = sanitizeFilename(url.searchParams.get('name'));
        if (!name) throw new HttpError(400, 'Missing or invalid ?name=');
        const len = Number(req.headers['content-length'] || 0);
        if (len > MAX_UPLOAD_BYTES) throw new HttpError(413, `File exceeds ${MAX_UPLOAD_BYTES} bytes`);
        await fsp.mkdir(src, { recursive: true });
        const dest = path.join(src, name);
        if (fs.existsSync(dest)) throw new HttpError(409, `sources/${name} already exists (sources are never overwritten)`);
        const body = await readBody(req, MAX_UPLOAD_BYTES);
        await fsp.writeFile(dest, body, { flag: 'wx' });
        return sendJSON(res, 201, { ok: true, name, size: body.length });
      }
      throw new HttpError(405, 'Method not allowed');
    }
    if (p === '/api/run' && req.method === 'POST') {
      requireTools(req);
      if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'Content-Type must be application/json');
      let body;
      try { body = JSON.parse((await readBody(req, 64 * 1024)).toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON'); }
      const { cmd } = body || {};
      const args = body?.args ?? [];
      if (!COMMANDS.includes(cmd)) throw new HttpError(400, `Command not allowed: ${JSON.stringify(cmd)}. Allowed: ${COMMANDS.join(', ')}`);
      if (!Array.isArray(args) || args.length > 20) throw new HttpError(400, 'args must be an array (max 20)');
      for (const a of args) {
        if (typeof a !== 'string' || a.length > 200 || !ARG_RE.test(a) || a.includes('..')) throw new HttpError(400, `Invalid argument ${JSON.stringify(a)}`);
      }
      if (ID_COMMANDS.has(cmd) && !(args[0] && ID_RE.test(args[0]))) throw new HttpError(400, `"${cmd}" needs a model id matching ${ID_RE} as its first argument`);
      if (!fs.existsSync(cliPath)) throw new HttpError(503, `CLI not found at ${path.relative(root, cliPath)}`);
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.write(`$ node ${path.relative(root, cliPath)} ${[cmd, ...args].join(' ')}\n`);
      const child = spawn(process.execPath, [cliPath, cmd, ...args], { cwd: root, env: { ...process.env, FORCE_COLOR: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
      children.add(child);
      const timer = setTimeout(() => child.kill('SIGTERM'), RUN_TIMEOUT_MS);
      child.stdout.on('data', (d) => res.write(d));
      child.stderr.on('data', (d) => res.write(d));
      res.on('close', () => { if (child.exitCode === null) child.kill('SIGTERM'); });
      child.on('error', (e) => { res.write(`\n[error] ${e.message}\n`); });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        children.delete(child);
        res.end(`\n[exit ${code ?? signal}]\n`);
      });
      return;
    }
    throw new HttpError(404, 'Unknown API route');
  }

  async function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'Bad path'); }
    if (rel === '/') { res.writeHead(302, { Location: '/viewer/' }); return res.end(); }
    // app version: package.json is the single source (the static site build writes the same file into dist/viewer)
    if (rel === '/viewer/version.json') {
      let version = null;
      try { version = JSON.parse(await fsp.readFile(path.join(root, 'package.json'), 'utf8')).version ?? null; } catch { /* no package.json */ }
      return sendJSON(res, 200, { version });
    }
    if (rel.includes('\0') || rel.split('/').some((seg) => seg.startsWith('.') && seg !== '')) throw new HttpError(404, 'Not found');
    let file = path.resolve(root, '.' + rel);
    if (file !== root && !file.startsWith(root + path.sep)) throw new HttpError(403, 'Forbidden');
    let st;
    try { st = await fsp.stat(file); } catch { throw new HttpError(404, 'Not found'); }
    if (st.isDirectory()) {
      if (!rel.endsWith('/')) { res.writeHead(301, { Location: rel + '/' + url.search }); return res.end(); }
      file = path.join(file, 'index.html');
      try { st = await fsp.stat(file); } catch { throw new HttpError(404, 'Not found'); }
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  }

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const port = server.address().port;
      const url = new URL(req.url, `http://127.0.0.1:${port}`);
      try {
        if (url.pathname.startsWith('/api/')) await api(req, res, url, port);
        else await serveStatic(req, res, url);
      } catch (e) {
        const status = e.status || 500;
        if (status === 500) log(`[serve] ${req.method} ${url.pathname}: ${e.stack}`);
        if (!res.headersSent) sendJSON(res, status, { error: e.message });
        else res.end();
      }
    });
    server.on('error', reject);
    server.listen(opts.port ?? 5173, host, () => {
      const port = server.address().port;
      resolve({
        server, port, url: `http://${host}:${port}`,
        close: () => new Promise((r) => { for (const c of children) c.kill('SIGTERM'); server.closeAllConnections?.(); server.close(() => r()); }),
      });
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  // HOST / PORT: the process environment wins over <root>/.env (HOST=0.0.0.0 there makes `npm run serve` reachable on the LAN)
  const envFile = readEnvFile(path.join(ROOT, '.env'));
  const port = Number(process.env.PORT || envFile.PORT || 5173), host = process.env.HOST || envFile.HOST || '127.0.0.1';
  startServer({ port, host, log: console.error }).then(({ port: p }) => {
    console.log(`Serving ${ROOT}`);
    console.log(`  manager tools: ${managerToolsEnabled() ? 'shown' : 'hidden (MODEL_MANAGER_TOOLS=true in .env shows them)'}`);
    const lan = ['127.0.0.1', '::1', 'localhost'].includes(host) ? [] : Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
    for (const h of ['127.0.0.1', ...lan]) {
      console.log(`  viewer:  http://${h}:${p}/viewer/`);
      console.log(`  manager: http://${h}:${p}/viewer/manager.html`);
    }
    if (lan.length) console.log('  (other machines are read-only: spec saves, uploads and CLI runs only from this one)');
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
