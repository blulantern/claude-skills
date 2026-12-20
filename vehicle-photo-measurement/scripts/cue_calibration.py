#!/usr/bin/env python3
"""Cue calibration: use a validated reference model as a STANDARD to learn what image cues mean geometrically, so later
vehicles can be measured from photos alone (vehicle-photo-measurement skill, references/cue-dictionary.md).

Inputs (per calibrated view, all in reports/match/ref/): <view>-normal.png (world normals, glTF frame), <view>-depth.png
(view-space distance, mm, RGB24) and <view>-model.png (reference colour render), rendered with tools/inspect/match.mjs
from the aligned reference through the photo cameras; the photos in three colours; the camera + alignment files.

Outputs: ingest/cue-calibration.json + reports/match/cue/*.png and a printed summary:
 A. silhouette origin   - for outline pixels: the 3D point that produced them (station u, height, |Z| from centreline)
 B. highlight map       - studio reflectance: photo luminance per paint colour as a function of the reflected view ray
                          R = reflect(view, n) (lat-long bins); leave-one-view-out R^2 shows whether highlights can be
                          read as surface orientation; also luminance vs normal elevation for diffuse white.
 C. line cues           - colour-difference ridges vs true geometric breaks (normal discontinuities / depth jumps)
 D. ortho bias          - true height of the surface under each image row vs the near-orthographic formula (front/rear)
    .venv/bin/python models/<id>/gen/cue_calibration.py"""
import json, os
import numpy as np, cv2
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MD = os.path.join(D, 'reports/match'); RD = os.path.join(MD, 'ref'); OD = os.path.join(MD, 'cue'); os.makedirs(OD, exist_ok=True)
VIEWS = ['side', 'front', 'rear', '34-front', '34-rear']
cams = {c['name']: c for c in json.load(open(os.path.join(MD, 'cameras.json')))}
al = json.load(open(os.path.join(MD, 'part-scores.json')))['alignment']
anch = json.load(open(os.path.join(D, 'spec.json')))['blueprint']['x_anchors_side_u']
inv = sorted([(-x, u) for u, x in anch]); U = lambda X: np.interp(-X, [a for a, _ in inv], [b for _, b in inv])
P_DIR = os.path.join(D, 'sources/photos')
lum = lambda im: im.astype(np.float32).mean(axis=2)

def warp(img, a, interp=cv2.INTER_NEAREST):
    H, W = img.shape[:2]
    M = np.float32([[a['scale'], 0, (1 - a['scale']) * W / 2 + a['dx']], [0, a['scale'], (1 - a['scale']) * H / 2 + a['dy']]])
    return cv2.warpAffine(img, M, (W, H), flags=interp)

def load_view(v):
    c = cams[v]; a = al[v]
    nimg = cv2.imread(os.path.join(RD, f'{v}-normal.png'), cv2.IMREAD_UNCHANGED)[:, :, :3][:, :, ::-1].astype(np.float32) / 255
    dimg = cv2.imread(os.path.join(RD, f'{v}-depth.png'), cv2.IMREAD_UNCHANGED)[:, :, :3][:, :, ::-1].astype(np.float64)
    depth = dimg[:, :, 0] * 65536 + dimg[:, :, 1] * 256 + dimg[:, :, 2]          # mm
    H, W = depth.shape
    mask = (depth > 100) & (depth < 40000)   # background renders as white (huge decoded depth)
    # pixel rays in the model camera (before the photo alignment), world (glTF) frame
    R = np.array(c['R']); t = np.array(c['t']); C = -R.T @ t
    yy, xx = np.mgrid[0:H, 0:W]
    dc = np.stack([(xx - c['cx']) / c['fx'], (yy - c['cy']) / c['fy'], np.ones_like(xx, float)], -1)
    dc /= np.linalg.norm(dc, axis=-1, keepdims=True)
    dw = dc @ R                                                                    # R^T applied per pixel
    P = C + dw * (depth[..., None] / 1000.0)                                       # glTF metres
    n = nimg * 2 - 1
    # move everything into photo pixel space (measured alignment)
    out = {}
    for k, arr in (('mask', mask.astype(np.uint8)), ):
        out[k] = warp(arr, a) > 0
    for k, arr in (('P', P.astype(np.float32)), ('n', n.astype(np.float32)), ('dw', dw.astype(np.float32))):
        out[k] = np.dstack([warp(arr[:, :, i], a) for i in range(3)])
    ph = {col: cv2.imread(os.path.join(P_DIR, col, os.path.basename(c['ref']))) for col in ('white', 'silver', 'black')}
    out['ph'] = ph
    return out

summary = {"silhouette": {}, "highlight": {}, "lines": {}, "ortho_bias": {}}
data = {v: load_view(v) for v in VIEWS if os.path.exists(os.path.join(RD, f'{v}-normal.png'))}

# ---------------- A. silhouette origin
for v, d in data.items():
    m = d['mask']; P = d['P']
    spec = lambda p: (p[..., 2] * 1000, p[..., 1] * 1000, p[..., 0] * 1000)        # spec X, Y, Z
    X, Y, Z = spec(P)
    rows = []
    if v == 'side':
        for x in range(0, m.shape[1], 8):
            ys = np.nonzero(m[:, x])[0]
            if len(ys): j = ys[0]; rows.append([float(U(X[j, x])), float(Y[j, x]), float(abs(Z[j, x]))])
        rows = np.array(rows)
        bands = []
        for u0 in range(0, 4600, 200):
            s = rows[(rows[:, 0] >= u0) & (rows[:, 0] < u0 + 200)]
            if len(s): bands.append({"u": [u0, u0 + 200], "top_edge_abs_z_mean": round(float(s[:, 2].mean())), "max": round(float(s[:, 2].max()))})
        summary['silhouette']['side_top_edge'] = bands
    else:
        for y in range(0, m.shape[0], 6):
            xs = np.nonzero(m[y])[0]
            if len(xs) > 2:
                for j in (xs[0], xs[-1]): rows.append([float(Y[y, j]), float(U(X[y, j])), float(abs(Z[y, j]))])
        rows = np.array(rows)
        bands = []
        for y0 in range(100, 1300, 100):
            s = rows[(rows[:, 0] >= y0) & (rows[:, 0] < y0 + 100)]
            if len(s): bands.append({"height": [y0, y0 + 100], "origin_u_mean": round(float(s[:, 1].mean())), "origin_u_sd": round(float(s[:, 1].std())), "half_width": round(float(s[:, 2].mean()))})
        summary['silhouette'][f'{v}_outline'] = bands

# ---------------- B. highlight / reflectance map
def latlong(Rv):
    lon = np.degrees(np.arctan2(Rv[..., 0], Rv[..., 2])); lat = np.degrees(np.arcsin(np.clip(Rv[..., 1], -1, 1)))
    return lon, lat
samples = {}
for v, d in data.items():
    ph = d['ph']; w, s_, b = lum(ph['white']), lum(ph['silver']), lum(ph['black'])
    paint = (np.abs(w - b) > 40) & d['mask']
    paint = cv2.erode(paint.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0                   # away from edges
    n = d['n']; vd = d['dw']; vd = vd / (np.linalg.norm(vd, axis=-1, keepdims=True) + 1e-9)
    Rv = vd - 2 * (vd * n).sum(-1, keepdims=True) * n
    lon, lat = latlong(Rv)
    idx = np.nonzero(paint)
    samples[v] = {"lon": lon[idx], "lat": lat[idx], "ny": n[..., 1][idx], "w": w[idx], "s": s_[idx], "b": b[idx]}
BL, BT = 10, 10
def fit_map(views, key):
    lon = np.concatenate([samples[v]['lon'] for v in views]); lat = np.concatenate([samples[v]['lat'] for v in views]); val = np.concatenate([samples[v][key] for v in views])
    i = np.clip(((lon + 180) / BL).astype(int), 0, 360 // BL - 1); j = np.clip(((lat + 90) / BT).astype(int), 0, 180 // BT - 1)
    S = np.zeros((360 // BL, 180 // BT)); N = np.zeros_like(S)
    np.add.at(S, (i, j), val); np.add.at(N, (i, j), 1)
    return np.where(N > 20, S / np.maximum(N, 1), np.nan)
def predict(M, v):
    i = np.clip(((samples[v]['lon'] + 180) / BL).astype(int), 0, M.shape[0] - 1); j = np.clip(((samples[v]['lat'] + 90) / BT).astype(int), 0, M.shape[1] - 1)
    return M[i, j]
for key, name in (('b', 'jet black'), ('s', 'gt silver'), ('w', 'white')):
    r2 = {}
    for v in samples:
        M = fit_map([x for x in samples if x != v], key); pr = predict(M, v); ok = ~np.isnan(pr); y = samples[v][key][ok]
        r2[v] = round(float(1 - ((y - pr[ok]) ** 2).sum() / max(1e-9, ((y - y.mean()) ** 2).sum())), 3) if ok.sum() > 100 else None
    summary['highlight'][name] = {"leave_one_view_out_R2": r2}
    Mall = fit_map(list(samples), key)
    vis = np.nan_to_num(Mall.T[::-1], nan=0); cv2.imwrite(os.path.join(OD, f'envmap-{key}.png'), cv2.resize(np.clip(vis, 0, 255).astype(np.uint8), (720, 360), interpolation=cv2.INTER_NEAREST))
# diffuse white: luminance vs normal elevation
ny = np.concatenate([samples[v]['ny'] for v in samples]); wl = np.concatenate([samples[v]['w'] for v in samples])
bins = np.linspace(-1, 1, 21); summary['highlight']['white_vs_ny'] = [[round(float((bins[k] + bins[k + 1]) / 2), 2), round(float(wl[(ny >= bins[k]) & (ny < bins[k + 1])].mean()), 1)] for k in range(20) if ((ny >= bins[k]) & (ny < bins[k + 1])).sum() > 50]

# ---------------- C. line cues: colour-difference ridges vs true breaks
for v, d in data.items():
    ph = d['ph']; dd = np.abs(lum(ph['white']) - lum(ph['black']))
    bh = cv2.morphologyEx(cv2.GaussianBlur(dd, (3, 3), 0), cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    paint = (dd > 40)
    ridge = (bh > 22) & cv2.dilate(paint.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool) & d['mask']
    n = d['n']; Pz = d['P'][..., 2]
    gx = np.zeros(n.shape[:2], np.float32)
    for k in range(3):
        gx += np.abs(cv2.Sobel(n[..., k], cv2.CV_32F, 1, 0, ksize=3)) + np.abs(cv2.Sobel(n[..., k], cv2.CV_32F, 0, 1, ksize=3))
    dep = np.linalg.norm(d['P'], axis=-1)
    dj = np.abs(cv2.Sobel(dep, cv2.CV_32F, 1, 0, ksize=3)) + np.abs(cv2.Sobel(dep, cv2.CV_32F, 0, 1, ksize=3))
    brk = ((gx > 1.2) | (dj > 0.03)) & d['mask']
    tol = cv2.dilate(brk.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
    tolr = cv2.dilate(ridge.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
    prec = float((ridge & tol).sum() / max(1, ridge.sum())); rec = float((brk & tolr & paint).sum() / max(1, (brk & paint).sum()))
    summary['lines'][v] = {"ridge_precision": round(prec, 3), "break_recall_on_paint": round(rec, 3)}
    o = d['ph']['white'].copy() // 2; o[brk] = (0, 200, 255); o[ridge] = (0, 0, 255); o[ridge & tol] = (0, 255, 0)
    cv2.imwrite(os.path.join(OD, f'lines-{v}.png'), o)

# ---------------- D. near-orthographic height bias (front / rear): true Y of the outline vs (y0 - row) * s
ORTHO = {'front': (934, 1.667), 'rear': (962, 1.600)}
for v, (y0, s) in ORTHO.items():
    if v not in data: continue
    d = data[v]; Y = d['P'][..., 1] * 1000; m = d['mask']
    rows = []
    for y in range(0, m.shape[0], 20):
        xs = np.nonzero(m[y])[0]
        if len(xs) > 10:
            yt = float(np.median(Y[y, xs])); rows.append([y, round((y0 - y) * s), round(yt), round((y0 - y) * s - yt)])
    summary['ortho_bias'][v] = rows

json.dump(summary, open(os.path.join(D, 'ingest/cue-calibration.json'), 'w'), indent=1)
print(json.dumps({k: summary[k] for k in ('highlight', 'lines')}, indent=1))
print('side top edge |Z| by u:', [(b['u'][0], b['top_edge_abs_z_mean']) for b in summary['silhouette'].get('side_top_edge', [])])
print('front outline origin u by height:', [(b['height'][0], b['origin_u_mean'], b['half_width']) for b in summary['silhouette'].get('front_outline', [])])
print('ortho bias front (row, ortho, true, err):', summary['ortho_bias'].get('front', [])[::3])
