#!/usr/bin/env python3
"""Composite camera-matched model renders (reports/match/<name>-model.png from tools/inspect/match.mjs) over the
reference photos: red = model silhouette, cyan = model internal edges (shut lines, lamp and grille outlines), plus a
50 % blend, cropped to the car. Also reports silhouette IoU against the photo's car mask (gen/silhouette.py logic).
    .venv/bin/python models/<id>/gen/compare_views.py [name ...] [--crop x0,y0,x1,y1 --tag t]"""
import json, os, sys
import numpy as np, cv2
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MD = os.path.join(D, 'reports/match')
_av = sys.argv[1:]
args = [a for i, a in enumerate(_av) if not a.startswith('--') and not (i > 0 and _av[i - 1].startswith('--'))]
def opt(k):
    return sys.argv[sys.argv.index(f'--{k}') + 1] if f'--{k}' in sys.argv else None
cams = json.load(open(os.path.join(MD, 'cameras.json')))
for c in cams:
    if args and c['name'] not in args and not opt('crop'): continue
    if opt('crop') and args and c['name'] != args[0]: continue
    ph = cv2.imread(os.path.join(D, c['ref'].replace('/white/', f"/{opt('color') or 'white'}/")))
    mo = cv2.imread(os.path.join(MD, f"{c['name']}-{opt('model') or 'model'}.png"), cv2.IMREAD_UNCHANGED)
    if mo is None: continue
    a = mo[:, :, 3] > 10
    rgb = mo[:, :, :3]
    sil = cv2.morphologyEx(a.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
    ed = cv2.Canny(cv2.GaussianBlur(cv2.cvtColor(rgb, cv2.COLOR_BGR2GRAY), (3, 3), 0), 40, 110) > 0
    ed &= a & ~cv2.dilate(sil.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    ov = (ph * 0.85).astype(np.uint8)
    ov[ed] = (255, 230, 0); ov[sil] = (40, 40, 255)
    bl = ph.copy(); bl[a] = (0.5 * ph[a] + 0.5 * rgb[a]).astype(np.uint8)
    if opt('crop'):
        x0, y0, x1, y1 = map(int, opt('crop').split(','))
    else:
        ys, xs = np.nonzero(a); x0, x1, y0, y1 = max(0, xs.min() - 40), min(ph.shape[1], xs.max() + 40), max(0, ys.min() - 40), min(ph.shape[0], ys.max() + 40)
    panel = np.hstack([ov[y0:y1, x0:x1], bl[y0:y1, x0:x1]])
    s = min(1.0, 2400 / panel.shape[1]); panel = cv2.resize(panel, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    tag = opt('tag') or 'cmp'
    out = os.path.join(MD, f"{c['name']}-{tag}.png"); cv2.imwrite(out, panel)
    print(out)
