#!/usr/bin/env python3
"""Reverse-engineering step 2: derive the master-skin loft tables from the reference cross-sections
(ingest/ref-sections.json, gen/ref_slice.py) -> ingest/ref-tables.json, consumed by gen/body.py:
  sections   [{u, rows: [[y, half_width]]}]  absolute outer half-width per height below the shoulder (body side)
  crest      [[u, y]]   highest point of the lower body outboard of z 250 (fender / haunch crest)
  roof       [[u, y]]   centreline top inside the greenhouse range (windshield, roof, rear glass, deck)
  roof_half  [[u, z]]   roof edge: where the top falls 50 mm below the centreline
  belt_half  [[u, z]]   outline half-width at the belt height (gen/body.py belt table)
    .venv/bin/python models/porsche-911-gt3/gen/ref_tables.py"""
import json, os
import numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
secs = json.load(open(os.path.join(D, 'ingest/ref-sections.json')))
spec = json.load(open(os.path.join(D, 'spec.json')))
bs = spec['body_shell']
belt_tbl = bs['greenhouse']['belt']; GH = bs['greenhouse']['u']
beltv = lambda u: float(np.interp(u, [p[0] for p in belt_tbl], [p[1] for p in belt_tbl]))
def outline(s):
    P = np.array(s['outline']); return P[np.argsort(np.arctan2(P[:, 1] - 0.42 * P[:, 1].max(), P[:, 0]))]
def half_at(P, y, upper=False):
    """outer half-width where the envelope crosses height y (side part; upper=True: the crossing nearest the top)"""
    zs = []
    for a, b in zip(P[:-1], P[1:]):
        if (a[1] - y) * (b[1] - y) <= 0 and a[1] != b[1]:
            zs.append(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]))
    if not zs: return None
    return min(zs) if upper else max(zs)
out = {"sections": [], "crest": [], "roof": [], "roof_half": [], "belt_half": [], "source": "sources/reference-glb (aligned x1.106, gen/ref_slice.py)"}
for s in secs:
    u = s['u']; P = outline(s)
    if len(P) < 30: continue
    ymax = P[:, 1].max()
    inside_gh = GH[0] + 40 < u < GH[1] - 40
    top_body = beltv(u) if inside_gh else ymax
    out_crest = P[P[:, 0] > 250]
    if len(out_crest): out['crest'].append([u, round(float(out_crest[:, 1].max() if not inside_gh else top_body), 1)])
    rows = []
    for y in range(100, int(min(top_body, ymax)) - 10, 20):
        h = half_at(P, y)
        if h is not None and h > 150: rows.append([y, round(float(h), 1)])
    if len(rows) > 5: out['sections'].append({"u": u, "rows": rows})
    if GH[0] - 20 <= u <= GH[1] + 20:
        cen = P[P[:, 0] < 120]
        if len(cen):
            ry = float(cen[:, 1].max()); out['roof'].append([u, round(ry, 1)])
            rh = half_at(P, ry - 50, upper=True)
            if rh: out['roof_half'].append([u, round(float(rh), 1)])
        bh = half_at(P, beltv(u))
        if bh: out['belt_half'].append([u, round(float(bh), 1)])
# ---- cleaned outlines for the outline loft (body_shell.outline_sections)
# Stations sliced independently disagree by a few mm (the angular envelope lands on different triangles), which showed
# as vertical striations along the car. Treat the sections as ONE surface: radius r(theta, u) on a common angular grid
# around a smoothly varying centre, gaussian-smoothed along u (~60 mm) and theta (~1 deg), then converted back.
from scipy.ndimage import median_filter, gaussian_filter, gaussian_filter1d
TH = np.radians(np.arange(-60, 90.01, 0.5))
stations = []
for s in secs:
    P = outline(s); u = s['u']
    if u > 3880: P = P[(P[:, 1] < (1040 if u < 4150 else 1035)) & ~((P[:, 1] > 985) & (P[:, 0] > 380))]   # wing, endplates, pylons
    if len(P) < 30: continue
    stations.append((u, P))
us = np.array([u for u, _ in stations])
yc = gaussian_filter1d(np.array([0.42 * P[:, 1].max() for _, P in stations]), 3, mode='nearest')
Rg = np.full((len(stations), len(TH)), np.nan)
for i, (u, P) in enumerate(stations):
    ang = np.arctan2(P[:, 1] - yc[i], P[:, 0]); r = np.hypot(P[:, 0], P[:, 1] - yc[i])
    o = np.argsort(ang); ang, r = ang[o], r[o]
    rm = median_filter(r, size=7, mode='nearest'); r = np.where(np.abs(r - rm) > 12, rm, r)
    ok = (TH >= ang.min()) & (TH <= ang.max())
    Rg[i, ok] = np.interp(TH[ok], ang, r)
# fill gaps along theta (ends) with the nearest valid value, then smooth the surface
for i in range(len(Rg)):
    v = ~np.isnan(Rg[i])
    if v.any(): Rg[i] = np.interp(np.arange(len(TH)), np.nonzero(v)[0], Rg[i, v])
valid = ~np.isnan(Rg).any(1)
Rs = gaussian_filter(Rg, sigma=(3.0, 2.0), mode='nearest')
# edge-preserving: where the u-smoothing moved a point a lot, it was blurring a real step (the wheel-arch cut-out bled
# ~100 mm into the bumper corner ahead of the front arch, exposing the tyre in the front view); keep theta-only smoothing there
Rt = gaussian_filter1d(Rg, 2.0, axis=1, mode='nearest')
# only below the crest and only where the smoothing pulled the surface IN (a cut-out bleeding into solid body); a soft, smoothed
# weight - an unrestricted |difference| test re-introduced blotchy zebra on the hood / fenders (sweep 28)
_Y = yc[:, None] + Rt * np.sin(TH)[None, :]
# ...and the ducktail lip (u >= 4300, Y 780-960): a ~100 mm up-flick ending in a sharp edge, which the 60 mm u-blur flattened
# into a falling deck (sweep 50 check against the reference slices: lip top 907 at u 4440 became 822)
_lip = ((us >= 4220)[:, None] & (_Y > 780) & (_Y < 960)).astype(float)   # both directions here: the blur also lifted the deck ahead of the lip
# (sweep 56) over the wheel arches the flare's outer corner sits at Y 650-760 - above the 620 limit - and the u-blur of the round
# arch opening ate 20-90 mm of it (u 3300 Y 700: reference 918, table 845; the rear view showed the haunch ~35 mm narrow)
_arch = (((us > 650) & (us < 1500)) | ((us > 3000) & (us < 3950))).astype(float)[:, None]
_ylim = 620.0 + 160.0 * _arch
we = np.maximum(np.clip((Rt - Rs - 4.0) / 8.0, 0, 1) * np.clip((_ylim - _Y) / 60.0, 0, 1), np.clip((np.abs(Rt - Rs) - 2.0) / 4.0, 0, 1) * _lip)
we = np.maximum(we, gaussian_filter(we, sigma=(0.7, 3.0), mode="nearest"))
Rs = Rs + we * (Rt - Rs)
# ...and the theta smoothing alone rounds 6-16 mm off the flare corner (a sharp peak in r(theta)): over the arches, between
# Y 560 and 800, let the sliced radius win wherever the smoothed one lies inside it
_Yr = yc[:, None] + Rg * np.sin(TH)[None, :]
wf = _arch * np.clip((_Yr - 560.0) / 40.0, 0, 1) * np.clip((800.0 - _Yr) / 40.0, 0, 1) * np.clip((Rg - Rs - 2.0) / 6.0, 0, 1)
wf = gaussian_filter(wf, sigma=(1.0, 2.0), mode='nearest')
Rs = Rs + np.clip(wf, 0, 1) * np.maximum(0.0, Rg - Rs)
# de-noise by soft thresholding: the difference to a strongly smoothed surface is noise where it is small (1-2 mm ripples,
# zebra rings) and real shape where it is large (arches, crest, glass corners). Removing only the part within +-t flattens
# the ripples while no point moves by more than t. t is larger on the upper body (lids, crest, roof, haunches) and fades
# out at the nose / tail, where the sections change fast along u.
Rst = gaussian_filter(Rg, sigma=(8.0, 3.0), mode='nearest')
Yg = yc[:, None] + Rs * np.sin(TH)[None, :]
wy = np.clip((Yg - 650.0) / 100.0, 0, 1)
wu = np.clip((us[:, None] - 150.0) / 150.0, 0, 1) * np.clip((4350.0 - us[:, None]) / 150.0, 0, 1)
t_mm = (1.5 + 1.5 * wy) * wu
Rs = Rs - np.clip(Rs - Rst, -t_mm, t_mm)
def to_pts(i):
    Q = np.c_[Rs[i] * np.cos(TH), yc[i] + Rs[i] * np.sin(TH)]
    Q[-1, 0] = 0.0
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    t = np.linspace(0, L[-1], 200)
    return [[round(float(np.interp(x, L, Q[:, 0])), 1), round(float(np.interp(x, L, Q[:, 1])), 1)] for x in t]
out['outline_sections'] = [{"u": float(us[i]), "pts": to_pts(i)} for i in range(len(stations)) if valid[i]]
# ---- height-field fairing of the gentle top surfaces (front lid, roof, rear deck): zebra renders still showed 1-3 mm,
# 200-300 mm long ripples there. Top height Y(u, z) is smoothed as a height field (only y moves, so nothing slides
# sideways), blended out toward the fender crest / roof edge and at the region ends.
def _top(P, z):
    ys = [a[1] + (z - a[0]) * (c[1] - a[1]) / (c[0] - a[0]) for a, c in zip(P[:-1], P[1:]) if (a[0] - z) * (c[0] - z) <= 0 and a[0] != c[0]]
    return max(ys) if ys else np.nan
def fair_top(secs_out, u0, u1, zmax, su_mm, sz_mm, t_mm=2.5, ramp_u=80.0, ramp_z=90.0):
    idx = [k for k, s in enumerate(secs_out) if u0 <= s['u'] <= u1]
    if len(idx) < 8: return
    Z = np.arange(0.0, zmax + 0.1, 5.0)
    H = np.array([[_top(np.array(secs_out[k]['pts']), z) for z in Z] for k in idx])
    for row in H:                                   # fill gaps along z
        v = ~np.isnan(row)
        if v.any(): row[~v] = np.interp(np.nonzero(~v)[0], np.nonzero(v)[0], row[v])
    step = np.median(np.diff([secs_out[k]['u'] for k in idx]))
    Hs = gaussian_filter(H, sigma=(su_mm / step, sz_mm / 5.0), mode='nearest')
    for n, k in enumerate(idx):
        u = secs_out[k]['u']; wu_ = min(1.0, (u - u0) / ramp_u, (u1 - u) / ramp_u)
        if wu_ <= 0: continue
        P = secs_out[k]['pts']
        for q in P:
            z, y = q
            if z > zmax: continue
            ht = np.interp(z, Z, H[n])
            if abs(y - ht) > 4.0: continue          # only points on the top surface
            wz = min(1.0, (zmax - z) / ramp_z)
            dh = np.interp(z, Z, Hs[n]) - ht                 # soft threshold: ripples go, real curvature stays
            q[1] = round(float(y + wu_ * wz * np.clip(dh, -t_mm, t_mm)), 1)
fair_top(out['outline_sections'], 180, 1420, 560, 110, 45, t_mm=5.0, ramp_u=60.0)    # sweep 93: to 1420 (cowl streaks where the lid fairing faded out); sweep 87: t 2.5 -> 5 (blotchy lid reflections in the dark clay render); front lid (crest at |z| ~600-720)
fair_top(out['outline_sections'], 1400, 3350, 450, 110, 40, t_mm=4.0)   # sweep 92: from 1400 (windshield zig-zag reflections); sweep 87: t 2.5 -> 4; roof + rear glass top
fair_top(out['outline_sections'], 3350, 4330, 430, 90, 40, t_mm=2.0)    # engine lid / deck
# ---- end faces (nose, tail): a constant-u slice runs almost parallel to these faces, so the slices jump around and the
# faces looked crumpled. Rebuild them from a depth map instead: rasterise each section, record per (z, y) cell the station
# where the body ends (tail: largest u that still contains the cell; nose: smallest), smooth that depth map, and take each
# end station's outline as the contour of the smoothed map at its own u.
from skimage.draw import polygon as _poly_fill
from skimage.measure import find_contours
def rebuild_end(secs_out, u_lo, u_hi, weight, tail, cell=4.0, sig_mm=12.0, close_mm=0.0, close_y=1e9, keep_y=None, med_mm=0.0, med_y=1e9, skin_y=-1e9, close_ylo=-1e9):
    Zs = np.arange(0.0, 1040.0, cell); Ys = np.arange(-120.0, 1400.0, cell)
    idx = [k for k, s in enumerate(secs_out) if u_lo <= s['u'] <= u_hi]
    D = np.full((len(Ys), len(Zs)), (u_lo - 60.0) if tail else (u_hi + 60.0))
    for k in (idx if tail else idx[::-1]):
        P = np.array(secs_out[k]['pts']); P = np.vstack([P, [0.0, P[-1, 1]], [0.0, P[0, 1]]])
        rr, cc = _poly_fill((P[:, 1] - Ys[0]) / cell, P[:, 0] / cell, D.shape)
        D[rr, cc] = secs_out[k]['u']                  # later (more extreme) stations overwrite: nested sections
    if tail and skin_pts is not None:
        # exact depth beyond the last slice: rearmost reference-skin point per cell (the slices stop at u 4560, the body at ~4570)
        # (sweep 52) ...and everywhere in the tail range: D built from the stations alone holds only the 20 mm station values,
        # so on the near-flat rear face it is a set of wide terraces the 12 mm blur cannot round off - their contours bunched
        # into the blotchy zebra on the rear bumper. The rearmost skin point per cell is continuous; small sampling holes are
        # filled from the neighbouring cells, and the station map stays only as the fallback where the skin has no points.
        Q = skin_pts[(skin_pts[:, 3] > u_lo)]
        ci = np.clip(((Q[:, 1] - Ys[0]) / cell).astype(int), 0, len(Ys) - 1); cj = np.clip((Q[:, 0] / cell).astype(int), 0, len(Zs) - 1)
        Sk = np.full(D.shape, -1e9); np.maximum.at(Sk, (ci, cj), Q[:, 3])
        from scipy.ndimage import grey_dilation
        Sk = np.where(Sk > -1e8, Sk, grey_dilation(Sk, size=(5, 5)))
        D = np.maximum(D, Sk)
    if not tail and skin_pts is not None:
        # (sweep 81) the nose face had the same terraces as the tail (front bumper wavy / creased): frontmost reference-skin
        # point per cell (smallest u), only above skin_y - the intakes and the splitter below keep the station map (their
        # recesses / lip are modelled by the reliefs and the splitter part)
        Q = skin_pts[(skin_pts[:, 3] < u_hi)]
        ci = np.clip(((Q[:, 1] - Ys[0]) / cell).astype(int), 0, len(Ys) - 1); cj = np.clip((Q[:, 0] / cell).astype(int), 0, len(Zs) - 1)
        Sk = np.full(D.shape, 1e9); np.minimum.at(Sk, (ci, cj), Q[:, 3])
        from scipy.ndimage import grey_erosion
        Sk = np.where(Sk < 1e8, Sk, grey_erosion(Sk, size=(5, 5)))
        wy = np.clip((Ys - skin_y) / 40.0, 0, 1)[:, None]
        D = np.where(Sk < 1e8, D + (np.minimum(D, Sk) - D) * wy, D)
    if close_mm > 0:   # fill pits narrower than ~close_mm (the reference's slot above the plate recess); wide recesses stay
        from skimage.morphology import closing, disk
        r = int(close_mm / 2 / cell); nz = D.shape[1]
        Dm = np.hstack([D[:, ::-1], D])                                    # mirror across the centreline (axis 1 = z)
        # tail: the recess is a pit in D (smaller u) -> closing; nose: a recess is a bump in D (larger u) -> opening
        Dm = closing(Dm, disk(r)) if tail else -closing(-Dm, disk(r))
        # only the plate / slot area: the ducktail's undercut and the lid-grille gap above Y ~ 800 are real recesses
        wy = (np.clip((close_y - Ys) / 60.0, 0, 1) * np.clip((Ys - close_ylo) / 40.0, 0, 1))[:, None]   # (sweep 84) band only: the diffuser below keeps its pits
        if os.environ.get('DUMP_END'): np.savez(os.environ['DUMP_END'], D=D, Dc=Dm[:, nz:], Ys=Ys, Zs=Zs)
        D = D + (Dm[:, nz:] - D) * wy
    # extend the outermost depth outward before blurring: a constant background would drag the side walls inward
    # (sweep 26: front bumper corners and tail corners shrank, exposing the front tyre in the front view)
    # (lateral only: extending downward would carry the splitter / diffuser depth to the map border)
    bg = D == ((u_lo - 60.0) if tail else (u_hi + 60.0))
    last = np.maximum.accumulate(np.where(bg, 0, np.arange(D.shape[1])[None, :]), axis=1)
    D = np.take_along_axis(D, last, axis=1)
    if med_mm > 0:   # (sweep 62) small fittings in the skin depth (plate frame, sensors, screws, reflectors) became blobs after the blur;
        # a median removes features narrower than ~med_mm and keeps wide steps (plate panel, diffuser edge) crisp
        Dmed = median_filter(D, size=int(med_mm / cell) | 1, mode='nearest')
        wy = np.clip((med_y - Ys) / 40.0, 0, 1)[:, None]
        D = D + (Dmed - D) * wy
    Ds = gaussian_filter(D, sig_mm / cell, mode='nearest')
    us_all = [secs_out[k]['u'] for k in idx]
    for n, k in enumerate(idx):
        u = secs_out[k]['u']; wgt = weight(u)
        if wgt <= 0: continue
        # D holds the most extreme station containing each cell, so section u's boundary is halfway to the next station
        # outward (nose: next larger u, tail: next smaller u); level u itself traces the neighbour (side walls shrank 10-40 mm)
        nb = us_all[n - 1] if tail else (us_all[n + 1] if n + 1 < len(us_all) else u + 20.0)
        if tail and n == 0: nb = u - 20.0
        C = find_contours(Ds, 0.5 * (u + nb))
        if not C: continue
        c = max(C, key=len)
        if c[:, 1].max() >= D.shape[1] - 2: continue   # open contour through the extended margin: keep the slice
        pts = np.c_[Zs[0] + c[:, 1] * cell, Ys[0] + c[:, 0] * cell]
        # orient: end at the top on the centreline, start on the underside
        if pts[0, 1] > pts[-1, 1]: pts = pts[::-1]
        pts[:, 0] = np.maximum(pts[:, 0], 0.0); pts[-1, 0] = 0.0
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
        if L[-1] < 50: continue
        if keep_y is not None:
            # above keep_y keep the section as sliced: a depth map holds one depth per (z, y) cell, so a deck that dips and
            # rises again into the ducktail lip was filled flat at lip height (sweep 50: lip top at u 4320 instead of 4440)
            O = np.array(secs_out[k]['pts']); i = np.argmax(pts[:, 1] >= keep_y); j = np.argmax(O[:, 1] >= keep_y)
            if pts[i, 1] >= keep_y and O[j, 1] >= keep_y:
                pts = np.vstack([pts[:i], O[j:]])
                L = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
        t = np.linspace(0, L[-1], 200)
        new = np.c_[np.interp(t, L, pts[:, 0]), np.interp(t, L, pts[:, 1])]
        if wgt < 1:   # blend zone: move each original point toward the nearest point of the new contour
            O = np.array(secs_out[k]['pts']); dense = np.c_[np.interp(np.linspace(0, L[-1], 2000), L, pts[:, 0]), np.interp(np.linspace(0, L[-1], 2000), L, pts[:, 1])]
            nn = dense[np.argmin(np.hypot(O[:, None, 0] - dense[None, :, 0], O[:, None, 1] - dense[None, :, 1]), axis=1)]
            new = O + (nn - O) * wgt
        secs_out[k]['pts'] = [[round(float(x), 1), round(float(y), 1)] for x, y in new]
# dense reference-skin samples as (|z|, y, X, u) for the exact tail depth
_sk = np.load(os.path.join(D, 'ingest/ref-skin.npz'))['tris']
_sk = _sk[_sk[:, :, 0].max(1) < -3000]   # whole tail rebuild range (u > ~4035)
_bw = np.array([(a, b_) for a in np.linspace(0, 1, 7) for b_ in np.linspace(0, 1, 7) if a + b_ <= 1.0])
_sp = (_sk[:, None, 0] + (_sk[:, None, 1] - _sk[:, None, 0]) * _bw[None, :, :1] + (_sk[:, None, 2] - _sk[:, None, 0]) * _bw[None, :, 1:]).reshape(-1, 3)
_anch = json.load(open(os.path.join(D, 'spec.json')))['blueprint']['x_anchors_side_u']
_au = np.array([a for a, _ in _anch]); _ax = np.array([x for _, x in _anch]); o = np.argsort(_ax)
_su = np.interp(_sp[:, 0], _ax[o], _au[o])
skin_pts = np.c_[np.abs(_sp[:, 2]), _sp[:, 1], _sp[:, 0], _su]
skin_pts = skin_pts[~((skin_pts[:, 1] > 1052) & (skin_pts[:, 3] > 3900))]          # wing / endplates / pylons
skin_pts = skin_pts[~((skin_pts[:, 3] > 3880) & (((skin_pts[:, 1] > 975) & (skin_pts[:, 0] > 600)) | ((skin_pts[:, 1] > 860) & (skin_pts[:, 0] > 430) & (skin_pts[:, 0] < 500))))]   # endplate / pylon lower ends
# extra tail stations, filled by the contour step: the rear face is nearly square to u, so 20 mm stations gave only ~5 outlines
# across the whole face and the loft bridged them with pillows (sweep 64: every 5 mm over the face; 4564/4567 at the very end)
_extra = []
for _u in sorted(set(np.arange(4445.0, 4560.0, 5.0).tolist()) | {4564.0, 4567.0}):
    if not any(abs(s['u'] - _u) < 0.5 for s in out['outline_sections']):
        _src = max((s for s in out['outline_sections'] if s['u'] < _u), key=lambda s: s['u'])
        _e = {"u": _u, "pts": [list(q) for q in _src['pts']]}; out['outline_sections'].append(_e); _extra.append((_e, [list(q) for q in _src['pts']]))
out['outline_sections'].sort(key=lambda s: s['u'])
rebuild_end(out['outline_sections'], 4100, 4600, lambda u: float(np.clip((u - 4220) / 100.0, 0, 1)), tail=True, close_mm=260.0, close_y=760.0, close_ylo=330.0, keep_y=870.0, sig_mm=24.0, med_mm=44.0, med_y=860.0)   # sweep 84: close 260 over Y 330-760 only - fill the whole ~200 mm bumper step so the base face is smooth (180 half-filled it: pillows). sweep 82 tried close 50 (lumpy: the loft cannot carry a 50 mm step parallel to its stations; sweep 83 cuts it as relief rear-bumper-step) - the 180 mm closing fills the full-width bumper step (upper bumper overhangs the plate panel by ~50 mm at Y 370-570; the reflectors sit on it); sweep 65: up through the light-strip band (reference lamp housing / lettering bumps)
_drop = [id(e) for e, orig in _extra if e['pts'] == orig]
out['outline_sections'] = [s for s in out['outline_sections'] if id(s) not in _drop]   # drop extras without a contour
print('tail extra stations kept', len(_extra) - len(_drop), 'of', len(_extra))
# nose: the same continuous skin depth + dense stations over the near-vertical bumper face (sweep 81)
_sk = np.load(os.path.join(D, 'ingest/ref-skin.npz'))['tris']
_sk = _sk[_sk[:, :, 0].min(1) > 560]   # nose rebuild range (u < ~470)
_sp = (_sk[:, None, 0] + (_sk[:, None, 1] - _sk[:, None, 0]) * _bw[None, :, :1] + (_sk[:, None, 2] - _sk[:, None, 0]) * _bw[None, :, 1:]).reshape(-1, 3)
skin_pts = np.c_[np.abs(_sp[:, 2]), _sp[:, 1], _sp[:, 0], np.interp(_sp[:, 0], _ax[o], _au[o])]
_extra = []
for _u in np.arange(5.0, 120.0, 5.0).tolist():
    if not any(abs(s['u'] - _u) < 0.5 for s in out['outline_sections']):
        _src = min((s for s in out['outline_sections'] if s['u'] > _u), key=lambda s: s['u'])
        _e = {"u": _u, "pts": [list(q) for q in _src['pts']]}; out['outline_sections'].append(_e); _extra.append((_e, [list(q) for q in _src['pts']]))
out['outline_sections'].sort(key=lambda s: s['u'])
rebuild_end(out['outline_sections'], 0, 460, lambda u: float(np.clip((360 - u) / 100.0, 0, 1)), tail=False, sig_mm=16.0, med_mm=28.0, med_y=1e9, skin_y=330.0)
_drop = [id(e) for e, orig in _extra if e['pts'] == orig]
out['outline_sections'] = [s for s in out['outline_sections'] if id(s) not in _drop]
print('nose extra stations kept', len(_extra) - len(_drop), 'of', len(_extra))
skin_pts = None
json.dump(out, open(os.path.join(D, 'ingest/ref-tables.json'), 'w'))
print({k: len(v) for k, v in out.items() if isinstance(v, list)})
print('roof', out['roof'][::8]); print('roof_half', out['roof_half'][::8]); print('belt_half', out['belt_half'][::8]); print('crest', out['crest'][::12])
