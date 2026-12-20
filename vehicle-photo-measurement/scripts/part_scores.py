#!/usr/bin/env python3
"""Per-part photo agreement for every visible exterior part (comparative-sweep metric).

The three colour renders share each camera, so |white - black| per pixel is an exact PAINT map of the photo (painted
body = 1; glass, tyres, black trim, lamps, grilles, wheels, calipers = 0). The model is rendered from the same recovered
camera as a part-ID image (tools/inspect/match.mjs --mode id). For every exterior part and view:
    MA (material agreement) = fraction of the part's visible pixels whose photo class matches the model
                              (painted part -> paint, anything else -> not paint)
Residual camera-fit error is removed first: a small 2D shift/scale of the ID image (+-14 px, 0.985-1.015) that
maximises the overall agreement of the whole car. Pixels within 1 px of any model part boundary are ignored
(anti-aliasing of thin shut lines), and parts need >= 150 visible px in a view to count.
    score = pixel-weighted MA over views;  confidence = clip(0.30 + 0.60 * (MA - 0.60) / 0.15, 0.30, 0.95)
    (MA 0.75 -> 0.60, MA 0.85 -> 0.80, MA 0.875+ -> 0.85+)
Writes reports/match/part-scores.json, a per-view error image (red = model paint where the photo has none, blue = the
reverse) and prints the table worst-first.  --write-spec stores confidence + evidence in each part's provenance.
    .venv/bin/python models/<id>/gen/part_scores.py [--write-spec]"""
import json, os, sys
import numpy as np, cv2
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MD = os.path.join(D, 'reports/match')
MIN_PX = 150
ids = json.load(open(os.path.join(MD, 'part-ids.json')))
spec = json.load(open(os.path.join(D, 'spec.json')))
P = {p['id']: p for p in spec['parts']}
EXT_ASM = {'exterior_body', 'exterior_trim', 'glass_and_lighting', 'closures'}
def is_ext(p):
    if 'pccb' in p['id'] or p.get('category') == 'accessory': return False
    if p.get('assembly') in EXT_ASM and p.get('generated') in ('body', 'components'): return True
    return any(p['id'].startswith(k) for k in ('rim-', 'tire-', 'caliper-', 'centre-lock', 'exhaust-tailpipes'))
painted = lambda p: str(p.get('material', '')).startswith('PAINT_BODY')
cams = json.load(open(os.path.join(MD, 'cameras.json')))
acc, align = {}, {}
for c in cams:
    f = os.path.join(MD, f"{c['name']}-id.png")
    if not os.path.exists(f): continue
    im = cv2.imread(f, cv2.IMREAD_UNCHANGED)[:, :, :3].astype(np.int32)
    lab0 = (im[:, :, 2] << 16) | (im[:, :, 1] << 8) | im[:, :, 0]
    H, W = lab0.shape
    w = cv2.imread(os.path.join(D, c['ref'])).astype(np.float32).mean(axis=2)
    b = cv2.imread(os.path.join(D, c['ref'].replace('/white/', '/black/'))).astype(np.float32).mean(axis=2)
    paint = np.abs(w - b) > 40
    paint = cv2.morphologyEx(paint.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    # reflections: bright in BOTH renders (the gloss mirrors the studio lights, so paint reads as 'not paint') -> unknown
    known = ~((w > 120) & (b > 120))
    pid_paint = np.zeros(len(ids) + 1, bool)
    for i, pid in enumerate(ids):
        if pid in P and painted(P[pid]): pid_paint[i + 1] = True
    # alignment search on the whole car
    def warp(dx, dy, s):
        M = np.float32([[s, 0, (1 - s) * W / 2 + dx], [0, s, (1 - s) * H / 2 + dy]])
        return cv2.warpAffine(lab0.astype(np.float32), M, (W, H), flags=cv2.INTER_NEAREST).astype(np.int64)
    def agree(lab):
        m = lab > 0
        mp = pid_paint[np.clip(lab, 0, len(ids))]
        m &= known
        return float((mp[m] == paint[m]).mean()) if m.any() else 0
    best = (agree(lab0), 0, 0, 1.0)
    for s in (0.985, 1.0, 1.015):
        for dx in range(-30, 31, 2):
            for dy in range(-20, 21, 2):
                a = agree(warp(dx, dy, s))
                if a > best[0]: best = (a, dx, dy, s)
    _, dx, dy, s = best
    for ddx in (-1, 0, 1):
        for ddy in (-1, 0, 1):
            a = agree(warp(dx + ddx, dy + ddy, s))
            if a > best[0]: best = (a, dx + ddx, dy + ddy, s)
    align[c['name']] = {"agreement": round(best[0], 3), "dx": best[1], "dy": best[2], "scale": best[3]}
    lab = warp(best[1], best[2], best[3])
    bnd = np.zeros(lab.shape, bool)
    for oy, ox in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        bnd |= lab != np.roll(np.roll(lab, oy, 0), ox, 1)
    core = ~cv2.dilate(bnd.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    mp = pid_paint[np.clip(lab, 0, len(ids))]
    err = np.zeros((H, W, 3), np.uint8)
    err[(lab > 0) & mp & ~paint & known] = (0, 0, 255); err[(lab > 0) & ~mp & paint & known] = (255, 0, 0); err[(lab > 0) & ~known] = (0, 200, 0)
    ph = cv2.imread(os.path.join(D, c['ref']))
    cv2.imwrite(os.path.join(MD, f"{c['name']}-err.png"), cv2.addWeighted(ph, 0.6, err, 0.9, 0))
    for k in np.unique(lab):
        if k == 0 or k > len(ids): continue
        pid = ids[k - 1]
        if pid not in P or not is_ext(P[pid]): continue
        m = (lab == k) & core & known
        n = int(m.sum())
        if n < MIN_PX: continue
        ma = float((paint[m] == pid_paint[k]).mean())
        a = acc.setdefault(pid, {"views": {}, "n": 0, "w": 0.0})
        a['views'][c['name']] = {"px": n, "ma": round(ma, 3)}
        a['n'] += n; a['w'] += ma * n
conf = lambda ma: round(float(np.clip(0.30 + 0.60 * (ma - 0.60) / 0.15, 0.30, 0.95)), 2)
out = {pid: {"ma": round(a['w'] / a['n'], 3), "confidence": conf(a['w'] / a['n']), "views": a['views']} for pid, a in acc.items()}
ext_all = [p['id'] for p in spec['parts'] if is_ext(p)]
unseen = [p for p in ext_all if p not in out]
json.dump({"alignment": align, "parts": out, "unseen": unseen}, open(os.path.join(MD, 'part-scores.json'), 'w'), indent=1)
print('alignment', align)
for pid, r in sorted(out.items(), key=lambda kv: kv[1]['ma']):
    print(f"{r['confidence']:.2f}  MA {r['ma']:.3f}  {pid:30s} " + ' '.join(f"{v}:{d['ma']:.2f}/{d['px']}" for v, d in r['views'].items()))
print(f"\n{len(out)} visible exterior parts; below 0.6: {sum(1 for r in out.values() if r['confidence'] < 0.6)}; not visible in any photo ({len(unseen)}): {unseen}")
if '--write-spec' in sys.argv:
    for pid, r in out.items():
        pv = P[pid].setdefault('provenance', {})
        pv['photo_score'] = {"material_agreement": r['ma'], "views": {v: d['ma'] for v, d in r['views'].items()}, "method": "gen/part_scores.py"}
        pv['confidence'] = r['confidence']
    json.dump(spec, open(os.path.join(D, 'spec.json'), 'w'), indent=1)
    print('wrote confidences into spec.json')
