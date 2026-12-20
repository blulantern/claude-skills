#!/usr/bin/env python3
"""Visual hull of the real car from the calibrated reference renders (space carving).

For each calibrated view (reports/match/cameras.json, with the measured image alignment from part-scores.json) a car
mask is built from the three aligned colour renders: paint (|white-black|) closed and hole-filled, plus black trim that
touches it (dark in all three renders, within a band of the paint). A voxel survives when every view sees it inside the
car mask (or outside that view's image). Output: ingest/hull.npz (occupancy, grid origin/step in spec mm) and per-station
section tables ingest/hull-sections.json: for each u, the half-width |Z| of the hull at each height Y (outer surface).
    .venv/bin/python models/<id>/gen/hull.py [--step 10]"""
import json, os, sys
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from silhouette import load, lum
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MD = os.path.join(D, 'reports/match')
STEP = float(sys.argv[sys.argv.index('--step') + 1]) if '--step' in sys.argv else 10.0
GROUND = {'side': 774, 'front': 905, 'rear': 930, '34-front': 900, '34-rear': 900}
VIEWS = ['side', 'front', 'rear', '34-front', '34-rear']

def car_mask(view):
    w, s, b = lum(load('white', view)), lum(load('silver', view)), lum(load('black', view))
    paint = (np.abs(w - b) > 35).astype(np.uint8)
    paint = cv2.morphologyEx(paint, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    dark = ((w < 70) & (s < 70) & (b < 70)).astype(np.uint8)
    near = cv2.dilate(paint, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))
    m = paint | (dark & near)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    m = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    pad = np.pad(m, 1); ff = pad.copy(); msk = np.zeros((pad.shape[0] + 2, pad.shape[1] + 2), np.uint8)
    cv2.floodFill(ff, msk, (0, 0), 1); m = m | (1 - ff[1:-1, 1:-1])
    gy = GROUND.get(view)
    if gy: m[gy:] = 0
    m = cv2.dilate(m, np.ones((5, 5), np.uint8))   # tolerance for residual camera error
    cv2.imwrite(os.path.join(MD, f'{view}-carmask.png'), m * 255)
    return m.astype(bool)

if __name__ == '__main__':
    cams = {c['name']: c for c in json.load(open(os.path.join(MD, 'cameras.json')))}
    al = json.load(open(os.path.join(MD, 'part-scores.json')))['alignment']
    xs = np.arange(-3600, 1100, STEP); ys = np.arange(60, 1340, STEP); zs = np.arange(-1060, 1060 + 1e-6, STEP)
    occ = np.ones((len(xs), len(ys), len(zs)), bool)
    Y, Z = np.meshgrid(ys, zs, indexing='ij')
    for v in VIEWS:
        c = cams[v]; m = car_mask(v); H, W = m.shape
        R = np.array(c['R']); t = np.array(c['t']); a = al.get(v, {'dx': 0, 'dy': 0, 'scale': 1})
        for i, x in enumerate(xs):
            P = np.stack([Z.ravel() / 1000, Y.ravel() / 1000, np.full(Y.size, x / 1000)], 1)   # glTF (x=left, y, z=fwd)
            q = P @ R.T + t
            u = c['fx'] * q[:, 0] / q[:, 2] + c['cx']; vv = c['fy'] * q[:, 1] / q[:, 2] + c['cy']
            s = a['scale']; u = s * u + (1 - s) * W / 2 + a['dx']; vv = s * vv + (1 - s) * H / 2 + a['dy']
            ui = np.round(u).astype(int); vi = np.round(vv).astype(int)
            inside = (ui >= 0) & (ui < W) & (vi >= 0) & (vi < H)
            keep = np.ones(Y.size, bool)
            keep[inside] = m[vi[inside], ui[inside]]
            occ[i] &= keep.reshape(Y.shape)
        print(v, 'occupied', int(occ.sum()))
    np.savez_compressed(os.path.join(D, 'ingest/hull.npz'), occ=occ, xs=xs, ys=ys, zs=zs)
    # sections: per X station, outer half-width per height (max |Z| of occupied voxels, symmetric average of both sides)
    anch = json.load(open(os.path.join(D, 'spec.json')))['blueprint']['x_anchors_side_u']
    inv = sorted([(-xx, uu) for uu, xx in anch])
    secs = []
    for i, x in enumerate(xs[::2]):
        sl = occ[2 * i]
        rows = []
        for j, y in enumerate(ys):
            zz = zs[sl[j]]
            if len(zz) < 3: continue
            rows.append([float(y), float(round((zz.max() - zz.min()) / 2, 1)), float(round((zz.max() + zz.min()) / 2, 1))])
        if rows: secs.append({"X": float(x), "u": round(float(np.interp(-x, [p for p, _ in inv], [q for _, q in inv])), 1), "rows": rows})
    json.dump(secs, open(os.path.join(D, 'ingest/hull-sections.json'), 'w'))
    print('sections', len(secs))
