#!/usr/bin/env python3
"""Fit the master-skin loft to the real car's silhouettes in all calibrated views.

Each evaluation: apply parameter multipliers to spec.body_shell (plan, shoulder radii, greenhouse widths, crowns ...),
build only the skin (tools/inspect/shell-dump.mjs), project every triangle through each recovered camera (+ measured
image alignment), rasterise the union and compare with the photo car mask. Pixels covered by non-skin parts in the full
model's ID render (wheels, tyres, mirrors, wing, exhaust, diffuser fins, splitter, plates) are ignored.
Score = mean over views of IoU. Coordinate descent over the parameters; best body_shell written to
ingest/fit/body_shell.best.json and the multipliers to ingest/fit/params.json (gen/body.py applies them).
    .venv/bin/python models/<id>/gen/fit_shell.py [--rounds 2] [--eval-only]"""
import json, os, sys, copy, subprocess, time
import numpy as np, cv2
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MODEL_ID = os.environ.get('MODEL_ID') or os.path.basename(os.path.abspath(D))   # models/<id>
ROOT = os.path.join(D, '../..')
MD = os.path.join(D, 'reports/match'); FD = os.path.join(D, 'ingest/fit'); os.makedirs(FD, exist_ok=True)
VIEWS = ['side', 'front', 'rear', '34-front', '34-rear']
SCALE = 0.5   # rasterise at half resolution
spec = json.load(open(os.path.join(D, 'spec.json')))
BASE = spec['body_shell']
cams = {c['name']: c for c in json.load(open(os.path.join(MD, 'cameras.json')))}
al = json.load(open(os.path.join(MD, 'part-scores.json')))['alignment']
ids = json.load(open(os.path.join(MD, 'part-ids.json')))
EXCL = ('rim-', 'tire-', 'mirror-', 'rear-wing', 'exhaust-', 'diffuser-fin', 'front-splitter', 'caliper', 'centre-lock', 'plate-', 'brake-', 'wiper', 'headlamp-left', 'headlamp-right', 'tail-light', 'tailpipe')
excl_idx = np.array([0] + [1 if any(i.startswith(e) for e in EXCL) else 0 for i in ids], bool)
REF = {}
for v in VIEWS:
    m = cv2.imread(os.path.join(MD, f'{v}-carmask.png'), 0) > 0
    m = cv2.erode(m.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    # each body row is one span: fill between the outer edges (the black apron / intakes merge with the dark studio)
    for yy in (range(m.shape[0]) if v != 'side' else []):
        xs_ = np.nonzero(m[yy])[0]
        if len(xs_) > 1: m[yy, xs_.min():xs_.max() + 1] = True
    im = cv2.imread(os.path.join(MD, f'{v}-id.png'), cv2.IMREAD_UNCHANGED)[:, :, :3].astype(np.int64)
    lab = (im[:, :, 2] << 16) | (im[:, :, 1] << 8) | im[:, :, 0]
    lab[(lab > len(ids))] = 0
    H, W = lab.shape; a = al[v]
    M = np.float32([[a['scale'], 0, (1 - a['scale']) * W / 2 + a['dx']], [0, a['scale'], (1 - a['scale']) * H / 2 + a['dy']]])
    ex = cv2.warpAffine(excl_idx[lab].astype(np.uint8), M, (W, H), flags=cv2.INTER_NEAREST) > 0
    ex = cv2.dilate(ex.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    sm = lambda x: cv2.resize(x.astype(np.uint8), (int(W * SCALE), int(H * SCALE)), interpolation=cv2.INTER_NEAREST) > 0
    REF[v] = (sm(m), sm(ex), (H, W))

def project(tris, v):
    c = cams[v]; R = np.array(c['R']); t = np.array(c['t']); a = al[v]; H, W = REF[v][2]
    P = tris[:, [2, 1, 0]] / 1000.0               # spec (X,Y,Z) mm -> glTF (x=Z, y=Y, z=X) m
    q = P @ R.T + t
    u = c['fx'] * q[:, 0] / q[:, 2] + c['cx']; w = c['fy'] * q[:, 1] / q[:, 2] + c['cy']
    s = a['scale']; u = s * u + (1 - s) * W / 2 + a['dx']; w = s * w + (1 - s) * H / 2 + a['dy']
    pts = (np.stack([u, w], 1) * SCALE * 4).round().astype(np.int32).reshape(-1, 3, 2)   # 2 fractional bits
    img = np.zeros((int(H * SCALE), int(W * SCALE)), np.uint8)
    cv2.fillPoly(img, list(pts), 1, lineType=cv2.LINE_8, shift=2) if False else None
    for k in range(0, len(pts), 200000): cv2.fillPoly(img, list(pts[k:k + 200000]), 1, cv2.LINE_8, 2)
    return img > 0

def coarse(bs):
    # preview loft for fitting: same surface, coarser sampling (silhouettes are insensitive to it)
    b = copy.deepcopy(bs)
    b['station_step_u'] = 30; b['greenhouse_step_u'] = 24; b['arch_step_mm'] = 15; b.pop('zone_refine_mm', None)
    b['relief_regions'] = []
    if b.get('fairing'): b['fairing']['rows'] = {k: max(4, v // 3) for k, v in b['fairing']['rows'].items()}
    return b
def evaluate(bs, tag='eval', save=False):
    f = os.path.join(FD, 'bs.json'); json.dump(coarse(bs), open(f, 'w'))
    b = os.path.join(FD, 'shell.bin')
    r = subprocess.run(['node', 'tools/inspect/shell-dump.mjs', MODEL_ID, b, f], cwd=ROOT, capture_output=True, text=True)
    if r.returncode: print(r.stderr[-2000:]); return -1, {}
    tris = np.fromfile(b, np.float32).reshape(-1, 3)
    per = {}
    for v in VIEWS:
        ref, ex, _ = REF[v]
        sil = project(tris, v)
        keep = ~ex
        inter = (sil & ref & keep).sum(); uni = ((sil | ref) & keep).sum()
        per[v] = round(float(inter / max(1, uni)), 4)
        if save:
            o = np.zeros(ref.shape + (3,), np.uint8); o[ref & keep] = (0, 160, 0); o[sil & keep] = (0, 0, 255); o[sil & ref & keep] = (200, 200, 200); o[ex] = (60, 60, 60)
            cv2.imwrite(os.path.join(FD, f'{tag}-{v}.png'), o)
    return float(np.mean(list(per.values()))), per

# ------------------------------------------------------------------ parameters (multipliers / offsets on BASE)
def interp(tbl, x):
    xs = [p[0] for p in tbl]; ys = [p[1] for p in tbl]; return float(np.interp(x, xs, ys))
def apply(p):
    bs = copy.deepcopy(BASE)
    # plan half-width scale by region (front fender / doors / haunch / tail), via plan_half.scale_by_u
    bs['plan_half']['scale_by_u'] = [[0, p['plan_nose']], [700, p['plan_front']], [1300, p['plan_front']], [2200, p['plan_mid']], [3200, p['plan_rear']], [4000, p['plan_rear']], [4570, p['plan_tail']]]
    bs['shoulder_radius_by_u'] = [[u, r * (p['sh_front'] if u < 1500 else p['sh_mid'] if u < 3000 else p['sh_rear'])] for u, r in BASE['shoulder_radius_by_u']]
    g = bs['greenhouse']
    g['belt_half'] = [[u, w * p['belt_half']] for u, w in BASE['greenhouse']['belt_half']]
    g['roof_half'] = [[u, w * p['roof_half']] for u, w in BASE['greenhouse']['roof_half']]
    g['roof_edge_radius'] = BASE['greenhouse']['roof_edge_radius'] * p['roof_edge']
    g['roof_crown'] = BASE['greenhouse']['roof_crown'] + p['roof_crown_add']
    bs['section_profile']['upper_fullness'] = p['fullness']
    return bs
P0 = {'plan_nose': 1.0, 'plan_front': 1.0, 'plan_mid': 1.0, 'plan_rear': 1.0, 'plan_tail': 1.0, 'sh_front': 1.0, 'sh_mid': 1.0, 'sh_rear': 1.0,
      'belt_half': 1.0, 'roof_half': 1.0, 'roof_edge': 1.0, 'roof_crown_add': 0.0, 'fullness': 1.0}
STEPS = {'plan_nose': 0.03, 'plan_front': 0.02, 'plan_mid': 0.02, 'plan_rear': 0.02, 'plan_tail': 0.03, 'sh_front': 0.25, 'sh_mid': 0.25, 'sh_rear': 0.25,
         'belt_half': 0.04, 'roof_half': 0.05, 'roof_edge': 0.4, 'roof_crown_add': 15, 'fullness': 0.25}
LIMITS = {'sh_front': (0.2, 2), 'sh_mid': (0.2, 2), 'sh_rear': (0.2, 2), 'roof_edge': (0.3, 4), 'fullness': (0.3, 3)}

if __name__ == '__main__':
    pf = os.path.join(FD, 'params.json')
    p = {**P0, **(json.load(open(pf)) if os.path.exists(pf) else {})}
    best, per = evaluate(apply(p), 'start', save=True)
    print('start', round(best, 4), per, flush=True)
    if '--eval-only' in sys.argv: sys.exit()
    rounds = int(sys.argv[sys.argv.index('--rounds') + 1]) if '--rounds' in sys.argv else 2
    for rd in range(rounds):
        for k in P0:
            for sgn in (1, -1):
                improved = True
                while improved:
                    q = dict(p); q[k] = round(q[k] + sgn * STEPS[k], 4)
                    lo, hi = LIMITS.get(k, (-1e9, 1e9))
                    if not lo <= q[k] <= hi: break
                    sc, pv = evaluate(apply(q))
                    improved = sc > best + 1e-4
                    print(f'r{rd} {k}={q[k]} -> {sc:.4f} {"*" if improved else ""}', flush=True)
                    if improved: best, p, per = sc, q, pv; json.dump(p, open(pf, 'w'), indent=1)
            STEPS[k] /= 1.0
        for k in STEPS: STEPS[k] /= 2
    json.dump(apply(p), open(os.path.join(FD, 'body_shell.best.json'), 'w'))
    evaluate(apply(p), 'best', save=True)
    print('best', round(best, 4), per, p)
