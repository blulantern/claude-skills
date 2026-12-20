#!/usr/bin/env node
// Render the standard visual-review pack for a model into models/<id>/reports/review/<stamp>/.
// Exterior ortho + 3/4, close-ups of nose / tail / arches, interior, night lights (on, brake+signal, reverse),
// and a paint matrix. Then OPEN EVERY IMAGE and compare with ingest/ references.
// Usage: node tools/review-pack.mjs <id> [--quick]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , id, ...flags] = process.argv;
if (!id) { console.error('usage: review-pack.mjs <id> [--quick]'); process.exit(2); }
const quick = flags.includes('--quick');
const out = path.join(root, 'models', id, 'reports', 'review', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
fs.mkdirSync(out, { recursive: true });
const glb = path.join(root, 'models', id, 'build', `${id}.glb`);
const run = (args) => { const r = spawnSync('node', args, { cwd: root, stdio: 'inherit' }); if (r.status) console.error('step failed:', args.join(' ')); };
const R = (sub, extra = []) => run(['tools/render.mjs', id, '--out', path.join(out, sub), ...extra]);
const I = (name, views, extra = []) => run(['tools/inspect/inspect.mjs', glb, path.join(out, name), views, ...extra]);
R('exterior', ['--views', quick ? 'front-3q,rear-3q,left' : 'front,rear,left,right,top,front-3q,rear-3q']);
I('nose', 'front-3q,front', ['--zoom', '3', '--target', '0,0.85,0.7']);
I('tail', 'rear-3q,rear', ['--zoom', '3', '--target', '0,0.9,-4.4']);
I('front-arch', 'side-low', ['--zoom', '3', '--target', '0.9,0.7,0.1']);
R('interior', ['--views', 'interior-driver']);
I('cabin', 'front-3q', ['--zoom', '3.2', '--target', '0.3,1.0,-1.4', '--hide', 'door-front-left,door-rear-left,roof,headliner,glass,windshield,a-pillar,b-pillar,c-pillar,door-frame,biw-,int-a-pillar,int-b-pillar,int-c-pillar,int-roof-rail,sun-visor,body-side-left,rocker-cladding-left,running-board']);
if (!quick) {
  R('night-on', ['--views', 'front-3q,rear-3q', '--lights', 'on', '--scene', 'night']);
  R('night-brake-signal', ['--views', 'rear-3q', '--lights', 'on', '--scene', 'night', '--brake', '--signal', 'left']);
  R('night-reverse', ['--views', 'rear-3q', '--lights', 'on', '--scene', 'night', '--reverse']);
  R('paint', ['--paint-matrix']);
}
console.log(`\nreview pack: ${path.relative(root, out)}\nOpen every PNG. Log findings in models/${id}/reports/visual-review.md.`);
