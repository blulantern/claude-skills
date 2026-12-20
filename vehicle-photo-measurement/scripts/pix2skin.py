#!/usr/bin/env python3
"""Project photo pixels through the recovered camera (reports/match/cameras.json) onto the master skin.
   pix2skin.py <view> "x,y;x,y;..."   -> spec-frame hit point (mm) + side-view u and front/rear w,v
Uses the per-view alignment shift from reports/match/part-scores.json (model image offset), so pixels are read
from the photo directly."""
import json, os, sys, subprocess
import numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MODEL_ID = os.environ.get('MODEL_ID') or os.path.basename(os.path.abspath(D))   # models/<id>
view, pts = sys.argv[1], [tuple(map(float, p.split(','))) for p in sys.argv[2].split(';')]
cam = next(c for c in json.load(open(os.path.join(D, 'reports/match/cameras.json'))) if c['name'] == view)
al = json.load(open(os.path.join(D, 'reports/match/part-scores.json')))['alignment'].get(view, {"dx": 0, "dy": 0, "scale": 1})
R = np.array(cam['R']); t = np.array(cam['t']); W, H = cam['size']
C = -R.T @ t
rays = []
for x, y in pts:
    # undo the image alignment (model image was shifted by dx,dy and scaled about the centre)
    s = al['scale']; xm = (x - al['dx'] - (1 - s) * W / 2) / s; ym = (y - al['dy'] - (1 - s) * H / 2) / s
    d = R.T @ np.array([(xm - cam['cx']) / cam['fx'], (ym - cam['cy']) / cam['fy'], 1.0])
    # glTF (x=left,y,z=fwd) m -> spec (X=z, Y=y, Z=x) mm
    o_s = [C[2] * 1000, C[1] * 1000, C[0] * 1000]; d_s = [d[2], d[1], d[0]]
    rays.append(','.join(f'{v:.4f}' for v in o_s + d_s))
out = subprocess.run(['node', 'tools/inspect/shell-probe.mjs', MODEL_ID, 'ray', ';'.join(rays)], capture_output=True, text=True, cwd=os.path.join(D, '../..')).stdout
anch = json.load(open(os.path.join(D, 'spec.json')))['blueprint']['x_anchors_side_u']
inv = sorted([(-x, u) for u, x in anch])
for (x, y), line in zip(pts, [l for l in out.splitlines() if l.strip()]):
    if 'miss' in line: print(f'{x:.0f},{y:.0f}  miss'); continue
    P = [float(v) for v in line.split(' P ')[1].split(' N ')[0].split(',')]
    u = float(np.interp(-P[0], [a for a, _ in inv], [b for _, b in inv]))
    print(f'{x:.0f},{y:.0f}  X {P[0]:7.0f} Y {P[1]:6.0f} Z {P[2]:6.0f}   u {u:6.0f}')
