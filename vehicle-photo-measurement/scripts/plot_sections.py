#!/usr/bin/env python3
"""Overlay reference cross-sections (ingest/ref-sections.json, red) on the current master skin (shell-probe rays, blue).
   plot_sections.py <out.png> [u1,u2,...]"""
import json, os, sys, subprocess
import numpy as np, cv2
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); ROOT = os.path.join(D, '../..')
MODEL_ID = os.environ.get('MODEL_ID') or os.path.basename(os.path.abspath(D))   # models/<id>
out = sys.argv[1]
US = [int(x) for x in sys.argv[2].split(',')] if len(sys.argv) > 2 else [200, 450, 700, 1000, 1350, 1700, 2100, 2500, 2900, 3300, 3700, 4000, 4250, 4450]
secs = json.load(open(os.path.join(D, 'ingest/ref-sections.json')))
anch = json.load(open(os.path.join(D, 'spec.json')))['blueprint']['x_anchors_side_u']
X = lambda u: float(np.interp(u, [a for a, _ in anch], [b for _, b in anch]))
rays, meta = [], []
for u in US:
    for y in range(60, 1320, 15): rays.append(f'{X(u)},{y},3000,0,0,-1'); meta.append((u, 'h', y))
    for z in range(0, 960, 20): rays.append(f'{X(u)},3000,{z},0,-1,0'); meta.append((u, 'v', z))
res = subprocess.run(['node', 'tools/inspect/shell-probe.mjs', MODEL_ID, 'ray', ';'.join(rays)], capture_output=True, text=True, cwd=ROOT).stdout.splitlines()
model = {}
for (u, k, c), l in zip(meta, [l for l in res if l.strip()]):
    if 'miss' in l: continue
    P = [float(v) for v in l.split(' P ')[1].split(' N ')[0].split(',')]
    model.setdefault(u, []).append((P[2], P[1]))
cols = 7; W, Hh, S = 300, 400, 0.27
img = np.full((Hh * ((len(US) + cols - 1) // cols), W * cols, 3), 255, np.uint8)
for k, u in enumerate(US):
    ox, oy = 20 + (k % cols) * W, Hh - 40 + (k // cols) * Hh
    sec = min(secs, key=lambda s: abs(s['u'] - u))
    for z, y in sec['outline']: cv2.circle(img, (int(ox + z * S), int(oy - y * S)), 2, (0, 0, 230), -1)
    for z, y in model.get(u, []): cv2.circle(img, (int(ox + z * S), int(oy - y * S)), 1, (210, 120, 0), -1)
    cv2.line(img, (ox, oy), (ox, oy - 360), (200, 200, 200), 1)
    cv2.putText(img, f'u{u}', (ox + 4, oy + 22), 0, 0.5, (0, 0, 0), 1)
cv2.imwrite(out, img)
