// Dev server + API tests (no browser).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, sanitizeFilename, readEnvFile, managerToolsEnabled } from '../tools/serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let srv, tmp;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-serve-'));
  fs.mkdirSync(path.join(tmp, 'demo-car', 'sources'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'demo-car', 'spec.json'), JSON.stringify({ vehicle: { id: 'demo-car' } }));
  fs.writeFileSync(path.join(tmp, 'registry.json'), JSON.stringify({ models: [{ id: 'demo-car', status: 'draft' }] }));
  srv = await startServer({ port: 0, modelsDir: tmp, cliPath: path.join(HERE, 'fixtures', 'fake-cli.mjs'), managerTools: true });
});
after(async () => { await srv?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const api = (p, init = {}) => fetch(`${srv.url}${p}`, init);
const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('binds to 127.0.0.1', () => {
  assert.equal(srv.server.address().address, '127.0.0.1');
});

test('serves static files, blocks traversal and dotfiles', async () => {
  const r = await api('/viewer/index.html');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal((await api('/node_modules/three/build/three.module.js')).status, 200);
  assert.equal((await api('/%2e%2e/%2e%2e/etc/passwd')).status, 404);
  assert.equal((await api('/.claude/agents/vehicle-3d-modeler.md')).status, 404);
  assert.equal((await api('/.env')).status, 404, '.env is never served');
  assert.equal((await api('/tests/fixtures/test-vehicle/build/test-vehicle.glb')).headers.get('content-type'), 'model/gltf-binary');
});

test('serves the app version from package.json', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'));
  const r = await api('/viewer/version.json');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { version: pkg.version });
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json carries a SemVer version');
});

test('GET registry and spec', async () => {
  const reg = await (await api('/api/registry')).json();
  assert.equal(reg.models[0].id, 'demo-car');
  assert.equal(reg.models[0]._files.thumbnail, null);
  assert.deepEqual(reg.models[0]._files.glbs['demo-car/build/demo-car.glb'], null);
  const cfg = await (await api('/api/config')).json();
  assert.deepEqual(cfg.commands, ['new', 'build', 'validate', 'render', 'export', 'list', 'doctor']);
  assert.deepEqual(await (await api('/api/models/demo-car/spec')).json(), { vehicle: { id: 'demo-car' } });
  assert.equal((await api('/api/models/Bad_ID/spec')).status, 400);
  assert.equal((await api('/api/models/nope/spec')).status, 404);
});

test('PUT spec only accepts valid JSON objects', async () => {
  const put = (body, type = 'application/json') => api('/api/models/demo-car/spec', { method: 'PUT', headers: { 'Content-Type': type }, body });
  assert.equal((await put('{"vehicle": ')).status, 400);
  assert.equal((await put('[1,2]')).status, 400);
  assert.equal((await put('{}', 'text/plain')).status, 415);
  const ok = await put(JSON.stringify({ vehicle: { id: 'demo-car', year: 2027 } }));
  assert.equal(ok.status, 200);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'demo-car', 'spec.json'), 'utf8')).vehicle.year, 2027);
  assert.equal((await api('/api/models/ghost/spec', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);
});

test('uploads go to sources/ with sanitised names, no overwrite', async () => {
  const up = (name, body = 'data', headers = { 'X-Requested-With': 'vehicle-manager' }) =>
    api(`/api/models/demo-car/sources?name=${encodeURIComponent(name)}`, { method: 'POST', headers, body });
  const r = await up('../../evil name;.dwg');
  assert.equal(r.status, 201);
  const { name } = await r.json();
  assert.equal(name, 'evil_name_.dwg');
  assert.ok(fs.existsSync(path.join(tmp, 'demo-car', 'sources', name)));
  assert.equal((await up('../../evil name;.dwg')).status, 409);
  assert.equal((await up('x.dwg', 'd', {})).status, 403);
  assert.equal((await up('...')).status, 400);
  const list = await (await api('/api/models/demo-car/sources')).json();
  assert.deepEqual(list.files.map((f) => f.name), ['evil_name_.dwg']);
  assert.equal(sanitizeFilename('..'), null);
  assert.equal(sanitizeFilename('a/b\\c.pdf'), 'c.pdf');
});

test('run: whitelist, id validation and streamed output', async () => {
  assert.equal((await api('/api/run', json({ cmd: 'rm', args: ['-rf'] }))).status, 400);
  assert.equal((await api('/api/run', json({ cmd: 'build', args: ['Bad Id'] }))).status, 400);
  assert.equal((await api('/api/run', json({ cmd: 'build', args: [] }))).status, 400);
  assert.equal((await api('/api/run', json({ cmd: 'build', args: ['demo-car', '--out', '../x'] }))).status, 400);
  assert.equal((await api('/api/run', json({ cmd: 'build', args: ['demo-car', '$(id)'] }))).status, 400);
  assert.equal((await api('/api/run', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"cmd":"list"}' })).status, 415);
  const res = await api('/api/run', json({ cmd: 'build', args: ['demo-car', '--phase', 'frame'] }));
  assert.equal(res.status, 200);
  const chunks = [];
  const reader = res.body.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(new TextDecoder().decode(value)); }
  const text = chunks.join('');
  assert.ok(chunks.length > 1, 'streamed in several chunks');
  assert.match(text, /fake-cli build demo-car --phase frame/);
  assert.match(text, /progress 50%/);
  assert.match(text, /\[exit 0\]\s*$/);
  const fail = await (await api('/api/run', json({ cmd: 'validate', args: ['demo-car', '--fail'] }))).text();
  assert.match(fail, /\[exit 3\]/);
  const list = await (await api('/api/run', json({ cmd: 'list' }))).text();
  assert.match(list, /fake-cli list/);
});

test('rejects cross-origin and foreign Host requests', async () => {
  const r = await api('/api/run', { ...json({ cmd: 'list' }), headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' } });
  assert.equal(r.status, 403);
  const http = await import('node:http');
  const status = await new Promise((res) => {
    http.get({ host: '127.0.0.1', port: srv.port, path: '/api/registry', headers: { Host: 'evil.example' } }, (x) => { x.resume(); res(x.statusCode); });
  });
  assert.equal(status, 403);
});

test('MODEL_MANAGER_TOOLS: .env parsing, environment precedence, default off', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-env-'));
  const saved = process.env.MODEL_MANAGER_TOOLS;
  try {
    delete process.env.MODEL_MANAGER_TOOLS;
    assert.equal(managerToolsEnabled(dir), false, 'no .env and no variable: tools hidden');
    fs.writeFileSync(path.join(dir, '.env'), '# comment\n\nexport OTHER="x y"\nMODEL_MANAGER_TOOLS="true"\n');
    assert.deepEqual(readEnvFile(path.join(dir, '.env')), { OTHER: 'x y', MODEL_MANAGER_TOOLS: 'true' });
    assert.equal(managerToolsEnabled(dir), true);
    process.env.MODEL_MANAGER_TOOLS = '0';
    assert.equal(managerToolsEnabled(dir), false, 'the process environment wins over .env');
  } finally {
    if (saved === undefined) delete process.env.MODEL_MANAGER_TOOLS; else process.env.MODEL_MANAGER_TOOLS = saved;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('tools off: config says so and the write endpoints are refused', async () => {
  const off = await startServer({ port: 0, modelsDir: tmp, cliPath: path.join(HERE, 'fixtures', 'fake-cli.mjs'), managerTools: false });
  try {
    const at = (p, init) => fetch(`${off.url}${p}`, init);
    assert.equal((await (await at('/api/config')).json()).managerTools, false);
    assert.equal((await at('/api/registry')).status, 200, 'reads stay available (the preview needs the registry)');
    assert.equal((await at('/api/models/demo-car/spec', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
    assert.equal((await at('/api/models/demo-car/sources?name=a.txt', { method: 'POST', headers: { 'X-Requested-With': 'vehicle-manager' }, body: 'x' })).status, 403);
    assert.equal((await at('/api/run', json({ cmd: 'list', args: [] }))).status, 403);
  } finally { await off.close(); }
  assert.equal((await (await api('/api/config')).json()).managerTools, true);
});

test('HOST=0.0.0.0: answers on the LAN address, which is read-only', async (t) => {
  const lanIp = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  if (!lanIp) return t.skip('no non-loopback IPv4 interface');
  const lan = await startServer({ port: 0, host: '0.0.0.0', modelsDir: tmp, cliPath: path.join(HERE, 'fixtures', 'fake-cli.mjs'), managerTools: true });
  try {
    const at = (h, p, init) => fetch(`http://${h}:${lan.port}${p}`, init);
    assert.equal((await at(lanIp, '/api/registry')).status, 200, 'LAN address accepted as Host');
    assert.equal((await at(lanIp, '/viewer/manager.html')).status, 200);
    assert.equal((await at(lanIp, '/api/run', json({ cmd: 'list', args: [] }))).status, 403, 'writes from another address refused');
    assert.equal((await at('127.0.0.1', '/api/run', json({ cmd: 'list', args: [] }))).status, 200, 'this machine can still write');
  } finally { await lan.close(); }
});
