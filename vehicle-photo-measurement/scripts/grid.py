#!/usr/bin/env python3
"""Crop + upscale + pixel grid for reading image coordinates.
   grid.py <image> <out.png> x0 y0 x1 y1 [scale] [step]"""
import sys
from PIL import Image, ImageDraw
f, out, x0, y0, x1, y1 = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7])
sc = float(sys.argv[7]) if len(sys.argv) > 7 else 2; st = int(sys.argv[8]) if len(sys.argv) > 8 else 20
im = Image.open(f).convert('RGB').crop((x0, y0, x1, y1)).resize((int((x1-x0)*sc), int((y1-y0)*sc)), Image.LANCZOS)
d = ImageDraw.Draw(im)
for x in range((x0 // st + 1) * st, x1, st):
    X = (x - x0) * sc; big = x % (st * 5) == 0
    d.line([(X, 0), (X, im.height)], fill=(255, 0, 0) if big else (0, 200, 255), width=1)
    if big: d.text((X + 2, 2), str(x), fill=(255, 40, 40))
for y in range((y0 // st + 1) * st, y1, st):
    Y = (y - y0) * sc; big = y % (st * 5) == 0
    d.line([(0, Y), (im.width, Y)], fill=(255, 0, 0) if big else (0, 200, 255), width=1)
    if big: d.text((2, Y + 2), str(y), fill=(255, 40, 40))
im.save(out)
