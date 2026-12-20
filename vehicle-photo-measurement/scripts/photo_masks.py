#!/usr/bin/env python3
"""Paint masks from the three pixel-aligned colour renders (white / GT silver / jet black).
Same camera per view, so |white - black| per pixel isolates painted surfaces; background, glass, tyres,
black trim and the wing cancel. Writes ingest/photo/<view>-{paint,diff,dark}.png and prints alignment stats.
    .venv/bin/python models/<id>/gen/photo_masks.py"""
import os, numpy as np
from PIL import Image
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
P = os.path.join(D, 'sources/photos')
OUT = os.path.join(D, 'ingest/photo'); os.makedirs(OUT, exist_ok=True)
VIEWS = ['side', 'front', 'rear', '34-front', '34-rear', '34-rear-aerial', 'wheels']
def load(c, v): return np.asarray(Image.open(f'{P}/{c}/{v}.jpeg').convert('RGB')).astype(np.float32)
for v in VIEWS:
    w, s, b = load('white', v), load('silver', v), load('black', v)
    lum = lambda a: a.mean(axis=2)
    dwb = np.abs(lum(w) - lum(b)); dws = np.abs(lum(w) - lum(s))
    # background agreement: top-left 200x200 region (wall) should be ~0 diff if aligned
    bg = dwb[:200, 400:700].mean()
    paint = (dwb > 40).astype(np.uint8) * 255
    Image.fromarray(np.clip(dwb * 1.5, 0, 255).astype(np.uint8)).save(f'{OUT}/{v}-diff.png')
    Image.fromarray(paint).save(f'{OUT}/{v}-paint.png')
    print(f'{v:16s} bg-diff {bg:5.2f}  paint px {int((paint>0).sum()):7d}  ws-diff mean {dws[paint>0].mean():5.1f}')
