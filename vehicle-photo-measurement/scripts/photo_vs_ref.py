#!/usr/bin/env python3
"""Photo-derived measurements vs the reverse-engineered reference GLB (ingest/ref-skin.npz, gen/ref_slice.py).
For each feature: the value the photo pipeline produced (and which method), the value measured on the reference, the
error, and the cause. Writes ingest/photo-vs-ref.json and ingest/photo-vs-ref.md (the evidence base for the
photo-measurement skill). All values spec frame mm: X fwd (u = 1035 - X), Y up, Z left.
    .venv/bin/python models/<id>/gen/photo_vs_ref.py"""
import json, os
import numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
d = np.load(os.path.join(D, 'ingest/ref-skin.npz')); names = list(d['names']); mat = d['mat']; T = d['tris']
P_all = T.reshape(-1, 3); M_all = np.repeat(mat, 3)
def pts(*keys, exclude=()):
    ks = [i for i, n in enumerate(names) if any(k in n for k in keys) and not any(e in n for e in exclude)]
    return P_all[np.isin(M_all, ks)]
OH = 1035.3
U = lambda X: OH - X
rows = []
def row(feature, photo, ref, method, cause, unit='mm'):
    err = None if photo is None or ref is None else round(float(photo - ref), 1)
    rows.append({"feature": feature, "photo": photo, "ref": None if ref is None else round(float(ref), 1), "error": err, "method": method, "cause": cause, "unit": unit})

body = pts('Paint', 'Coloured')
row('overall length', 4570, body[:, 0].max() - body[:, 0].min(), 'public spec; photo side trace 4573', 'calibration anchor')
row('overall height', 1279, body[:, 1].max(), 'public spec; photo roof 1300 x 0.9845', 'centre-plane perspective scale (+1.6 % raw)')
nm = body[~((np.abs(body[:, 2]) > 860) & (body[:, 1] > 800) & (body[:, 0] < -600) & (body[:, 0] > -1400))]
row('body width excl. mirrors', 1852, 2 * np.abs(nm[:, 2]).max(), 'public spec', 'calibration anchor')
row('front overhang', 1035, body[:, 0].max(), 'photo side, two-plane camera', 'nose tip at centre plane')
row('rear overhang', 1075, -(body[:, 0].min() + 2457), 'photo side, two-plane camera', '')
# windshield base on the centreline
win = pts('Window'); wc = win[(np.abs(win[:, 2]) < 120) & (win[:, 0] > -1200)]
row('windshield base (u, centreline)', 1600, U(wc[:, 0].max()), 'side silhouette: greenhouse start where the belt trace leaves the crest',
    'the windshield base is hidden behind the fender crest in a side view; the silhouette only shows the A-pillar foot. Needs a 3/4 or top view (or the cowl shut line in the front view).')
row('windshield base height (centreline)', 860, wc[np.argmax(wc[:, 0]), 1], 'set equal to the fender crest', 'same cause')
# roof
rc = body[np.abs(body[:, 2]) < 60]
RT = json.load(open(os.path.join(D, 'ingest/ref-tables.json')))
spec = json.load(open(os.path.join(D, 'spec.json')))
for u, ph in ((1800, 991.4), (2000, 1111.4), (2400, 1276.0), (3000, 1231.4), (3600, 1068.0), (4100, 938.2)):   # photo roofline spline values (sweep 7 spec)
    rr_ = RT['roof']; ref_ = float(np.interp(u, [q[0] for q in rr_], [q[1] for q in rr_]))
    row(f'roof centreline height at u {u}', ph, ref_, 'side silhouette spline (z = 0 plane)', 'silhouette top = centreline roof; accurate where the roof is the silhouette')
# headlamp
hl = pts('LightA'); hl = hl[(hl[:, 0] > 300) & (hl[:, 2] > 450) & (hl[:, 1] > 520)]
row('headlamp centre height', 715, (hl[:, 1].min() + hl[:, 1].max()) / 2, 'front ortho (1.667 mm/px)', 'front calibration: ground row fitted to side-view heights')
row('headlamp centre |w|', 711, (hl[:, 2].min() + hl[:, 2].max()) / 2, 'front ortho (1.632 mm/px)', '')
row('headlamp opening height', 247, hl[:, 1].max() - hl[:, 1].min(), 'front-view paint hole', '')
row('headlamp opening width', 268, hl[:, 2].max() - hl[:, 2].min(), 'front-view paint hole', '')
row('headlamp front-most X', None, hl[:, 0].max(), '-', '')
# tail light glass
tg = pts('RED_GLASS'); tg = tg[(tg[:, 0] < -3330) & (tg[:, 1] < 880)]; tc = tg[np.abs(tg[:, 2]) < 300]
row('tail strip band top (centre)', 797, tc[:, 1].max() if len(tc) else None, 'rear ortho (1.6 mm/px)', '')
row('tail strip band bottom (centre)', 712, tc[:, 1].min() if len(tc) else None, 'rear ortho', '')
row('tail lamp outer |w|', 845, np.abs(tg[:, 2]).max(), 'rear ortho (1.612 mm/px)', '')
# mirrors
mi = body[(np.abs(body[:, 2]) > 820) & (body[:, 1] > 800) & (body[:, 0] < -600) & (body[:, 0] > -1400)]
if len(mi):
    row('mirror outer |z|', 1004, np.abs(mi[:, 2]).max(), 'camera ray through front photo (pix2plane X=-990)', 'first estimate 912 from a fender-plane perspective guess was 92 mm short')
    row('mirror top height', 992, mi[:, 1].max(), 'camera ray (front)', '')
    row('mirror head rear face X', -1005, mi[:, 0].min(), 'camera ray (side)', '')
    row('mirror head front X', -765, mi[:, 0].max(), 'camera ray (side)', '')
# wing
wg = P_all[(P_all[:, 1] > 1030) & (P_all[:, 0] < -2850) & (np.abs(P_all[:, 2]) > 560)]
if len(wg):
    row('wing span (outer)', 1440, 2 * np.abs(wg[:, 2]).max(), 'white-minus-black paint rows in the rear photo + rear camera', 'first estimate 1890 from endplate pixels (perspective); research said 1395')
    row('wing top height', 1110, wg[:, 1].max(), 'side photo two-plane + rear camera', '')
    row('wing leading edge X', -3020, wg[:, 0].max(), 'side photo (two-plane)', '')
    row('wing trailing edge X', -3360, wg[:, 0].min(), 'side photo + chord', '')
# badges
bd = pts('Badge')
fr = bd[bd[:, 0] > 600]; rr = bd[bd[:, 0] < -3300]
if len(fr):
    row('crest centre height', 590, (fr[:, 1].min() + fr[:, 1].max()) / 2, 'front photo (crest pixel)', '')
    row('crest width', 56, fr[:, 2].max() - fr[:, 2].min(), 'front photo', '')
    row('crest height (along the lid surface)', 68, float(np.hypot(fr[:, 0].max() - fr[:, 0].min(), fr[:, 1].max() - fr[:, 1].min())), 'front photo (projected size / lid slope)', 'front view foreshortens the crest on the sloping lid')
if len(rr):
    ys = np.sort(np.unique(np.round(rr[:, 1] / 10) * 10))
    row('rear badge rows (v)', None, None, 'rear photo', f'reference badge heights present at v {ys.min():.0f}..{ys.max():.0f}')
    up = rr[rr[:, 1] > 720]; lo = rr[(rr[:, 1] < 720) & (rr[:, 1] > 600)]
    if len(up): row('PORSCHE lettering centre v', 739, (up[:, 1].min() + up[:, 1].max()) / 2, 'rear photo', ''); row('PORSCHE lettering half-span', 290, np.abs(up[:, 2]).max(), 'rear photo', '')
    if len(lo): row('GT3 script centre v', 685, (lo[:, 1].min() + lo[:, 1].max()) / 2, 'rear photo', ''); row('GT3 script half-span', 73, np.abs(lo[:, 2]).max(), 'rear photo', '')
# wheels (computed from the reference wheel nodes in the alignment step)
row('front wheel centre height', 337, 0.313 * 1106, 'side photo tyre circle (near plane)', 'reference: wheel node bounds')
row('rear wheel centre height', 353, 0.330 * 1106, 'side photo tyre circle', '')
row('front track', 1601, 2 * 0.714 * 1106, 'public spec', 'reference wheel node centres (tyre face)')
row('rear track', 1553, 2 * 0.698 * 1106, 'public spec', '')
# section fullness: half-width at shoulder heights (photo silhouette fit vs reference)
SEC = {s_['u']: s_['rows'] for s_ in RT['sections']}
PH = {(1000, 750): None, (2500, 800): None, (3700, 900): None, (4300, 800): None, (1350, 820): None}   # loft comparison: see reports/match/refsec*.png (before / after outline loft)
for (u, y), ph in PH.items():
    rs = SEC[min(SEC, key=lambda k: abs(k - u))]; ref_ = float(np.interp(y, [q[0] for q in rs], [q[1] for q in rs]))
    row(f'half-width at u {u}, y {y}', ph, ref_, 'loft: plan x one front-view profile (photo)', 'a single shared section profile cannot express station-specific tumblehome / shoulder roll')
json.dump(rows, open(os.path.join(D, 'ingest/photo-vs-ref.json'), 'w'), indent=1)
with open(os.path.join(D, 'ingest/photo-vs-ref.md'), 'w') as f:
    f.write('# Photo measurements vs reverse-engineered reference (mm)\n\n| feature | photo | reference | error | photo method | cause / note |\n|---|---|---|---|---|---|\n')
    for r in rows: f.write(f"| {r['feature']} | {r['photo'] if r['photo'] is not None else '-'} | {r['ref'] if r['ref'] is not None else '-'} | {r['error'] if r['error'] is not None else '-'} | {r['method']} | {r['cause']} |\n")
for r in rows: print(f"{r['feature']:38s} photo {str(r['photo']):>7s} ref {str(r['ref']):>8s} err {str(r['error']):>7s}")
