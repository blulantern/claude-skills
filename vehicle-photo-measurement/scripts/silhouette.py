#!/usr/bin/env python3
"""Whole-car silhouette masks from the three aligned colour renders.
paint  = |white - black| luminance difference (painted panels only)
dark   = pixels dark in ALL three renders (glass, tyres, black trim, wing pylons, intakes) - wall grid lines
         are removed with a morphological opening, then only dark blobs touching the paint survive.
Writes ingest/photo/<view>-car.png and <view>-overlay.png."""
import os, sys, numpy as np, cv2
from PIL import Image
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
P = os.path.join(D, 'sources/photos'); OUT = os.path.join(D, 'ingest/photo')
def load(c, v): return cv2.cvtColor(cv2.imread(f'{P}/{c}/{v}.jpeg'), cv2.COLOR_BGR2RGB).astype(np.float32)
def lum(a): return a.mean(axis=2)


def remove_wall_lines(dark, min_border_run=120, pad=4):
    """Erase the wall/floor grid lines: bands of rows (cols) that carry a dark run touching the image border.
    Inside such a band a pixel is kept only where its perpendicular dark run is much thicker than the band
    (i.e. it belongs to a real object crossing the line: wing, pillar, tyre)."""
    out = dark.copy()
    for axis in (0, 1):
        a = out if axis == 0 else out.T
        h, w = a.shape
        line = np.array([a[y, :min_border_run].all() or a[y, -min_border_run:].all() for y in range(h)])
        y = 0
        while y < h:
            if not line[y]: y += 1; continue
            y0 = y
            while y < h and line[y]: y += 1
            t = y - y0
            lo, hi = max(0, y0 - pad - 2 * t), min(h, y + pad + 2 * t)
            thick = a[lo:hi].sum(axis=0)
            erase = thick <= t + 2 * pad
            a[max(0, y0 - pad):min(h, y + pad), erase] = 0
    return out

def car_mask(v, ground_y=None, open_px=7, dark_thr=75, paint_thr=28):
    w, s, b = load('white', v), load('silver', v), load('black', v)
    paint = (np.abs(lum(w) - lum(b)) > paint_thr).astype(np.uint8)
    paint = cv2.morphologyEx(paint, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    # keep the largest paint blob family (drop reflections of the car in the floor below ground_y)
    if ground_y: paint[ground_y:, :] = 0
    dark = ((lum(w) < dark_thr) & (lum(s) < dark_thr) & (lum(b) < dark_thr)).astype(np.uint8)
    if ground_y: dark[ground_y:, :] = 0
    dark = remove_wall_lines(dark)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (open_px, open_px))
    dark_o = cv2.morphologyEx(dark, cv2.MORPH_OPEN, k)
    m = cv2.morphologyEx(paint | dark_o, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    m = (lab == big).astype(np.uint8)
    # fill holes (windows show the background through the glass)
    pad = np.pad(m, 1); ff = pad.copy(); msk = np.zeros((pad.shape[0] + 2, pad.shape[1] + 2), np.uint8)
    cv2.floodFill(ff, msk, (0, 0), 1); m = m | (1 - ff[1:-1, 1:-1])
    return m, paint, dark

if __name__ == '__main__':
    cfg = {'side': 774, 'front': 900, 'rear': 915}
    for v in (sys.argv[1:] or cfg):
        m, paint, dark = car_mask(v, cfg.get(v))
        Image.fromarray(m * 255).save(f'{OUT}/{v}-car.png')
        base = load('white', v).astype(np.uint8)
        ov = base.copy(); cnt, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        cv2.drawContours(ov, cnt, -1, (255, 0, 0), 2)
        Image.fromarray(ov).save(f'{OUT}/{v}-overlay.png')
        ys, xs = np.nonzero(m); print(v, 'bbox x', xs.min(), xs.max(), 'y', ys.min(), ys.max())
