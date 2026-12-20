#!/usr/bin/env python3
"""Close-up of one part's photo disagreement in one view (diagnosis aid for part_scores.py).
    part_err.py <part-id> <view> <out.png> [--pad 40]
Panels: white photo | black photo | error map (red = model paint where the photo has none, blue = the reverse,
green = reflection / unknown) with the part's outline in yellow. Uses the alignment stored in part-scores.json."""
import json, os, sys
import numpy as np, cv2
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MD = os.path.join(D, 'reports/match')
pid, view, out = sys.argv[1:4]
pad = int(sys.argv[sys.argv.index('--pad') + 1]) if '--pad' in sys.argv else 40
ids = json.load(open(os.path.join(MD, 'part-ids.json')))
cam = next(c for c in json.load(open(os.path.join(MD, 'cameras.json'))) if c['name'] == view)
al = json.load(open(os.path.join(MD, 'part-scores.json')))['alignment'][view]
im = cv2.imread(os.path.join(MD, f'{view}-id.png'), cv2.IMREAD_UNCHANGED)[:, :, :3].astype(np.int32)
lab = (im[:, :, 2] << 16) | (im[:, :, 1] << 8) | im[:, :, 0]
H, W = lab.shape
s = al['scale']
M = np.float32([[s, 0, (1 - s) * W / 2 + al['dx']], [0, s, (1 - s) * H / 2 + al['dy']]])
lab = cv2.warpAffine(lab.astype(np.float32), M, (W, H), flags=cv2.INTER_NEAREST).astype(np.int64)
mask = (lab == ids.index(pid) + 1).astype(np.uint8)
if not mask.any(): sys.exit(f'{pid} not visible in {view}')
ys, xs = np.nonzero(mask)
x0, x1 = max(0, xs.min() - pad), min(W, xs.max() + pad); y0, y1 = max(0, ys.min() - pad), min(H, ys.max() + pad)
white = cv2.imread(os.path.join(D, cam['ref'])); black = cv2.imread(os.path.join(D, cam['ref'].replace('/white/', '/black/')))
err = cv2.imread(os.path.join(MD, f'{view}-err.png'))
cnt, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
panels = []
for img in (white, black, err):
    p = img.copy(); cv2.drawContours(p, cnt, -1, (0, 255, 255), 1); panels.append(p[y0:y1, x0:x1])
row = np.hstack(panels)
k = max(1.0, 600 / row.shape[0]); k = min(k, 1800 / row.shape[1]) if row.shape[1] * k > 1800 else k
row = cv2.resize(row, None, fx=k, fy=k, interpolation=cv2.INTER_NEAREST)
cv2.putText(row, f'{pid} @ {view}  crop x{x0}-{x1} y{y0}-{y1}', (6, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1)
cv2.imwrite(out, row)
print(out, 'crop', x0, y0, x1, y1, 'px', int(mask.sum()))
