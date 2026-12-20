#!/usr/bin/env python3
"""Photo pixel -> spec-frame point on a chosen plane (ray through the recovered camera, alignment-corrected).
   pix2plane.py <view> X=<mm>|Z=<mm>|Y=<mm> "x,y;x,y;..."   prints X Y Z (mm) and side-view u."""
import json, os, sys
import numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
view, plane, pts = sys.argv[1], sys.argv[2], [tuple(map(float, p.split(','))) for p in sys.argv[3].split(';')]
ax, val = plane.split('='); val = float(val)
cam = next(c for c in json.load(open(os.path.join(D, 'reports/match/cameras.json'))) if c['name'] == view)
al = json.load(open(os.path.join(D, 'reports/match/part-scores.json')))['alignment'].get(view, {"dx": 0, "dy": 0, "scale": 1})
R = np.array(cam['R']); t = np.array(cam['t']); W, H = cam['size']; C = -R.T @ t
anch = json.load(open(os.path.join(D, 'spec.json')))['blueprint']['x_anchors_side_u']
inv = sorted([(-x, u) for u, x in anch])
for x, y in pts:
    s = al['scale']; xm = (x - al['dx'] - (1 - s) * W / 2) / s; ym = (y - al['dy'] - (1 - s) * H / 2) / s
    d = R.T @ np.array([(xm - cam['cx']) / cam['fx'], (ym - cam['cy']) / cam['fy'], 1.0])
    o = np.array([C[2], C[1], C[0]]) * 1000; dd = np.array([d[2], d[1], d[0]])
    i = {'X': 0, 'Y': 1, 'Z': 2}[ax]; k = (val - o[i]) / dd[i]; P = o + k * dd
    u = float(np.interp(-P[0], [a for a, _ in inv], [b for _, b in inv]))
    print(f'{x:.0f},{y:.0f}  X {P[0]:7.0f} Y {P[1]:6.0f} Z {P[2]:6.0f}   u {u:6.0f}')
