#!/usr/bin/env python3
"""Blueprint probe: inspect the drawing chains of ingest/blueprint.json while tracing tables and outlines.
  python3 tools/ingest/probe.py <model-dir> <view> list [minlen]        polylines with layer, length, extents
  python3 tools/ingest/probe.py <model-dir> <view> cross a1 a2 ...      vertical lines at axis-0 = a: all crossings (with chain ids)
  python3 tools/ingest/probe.py <model-dir> <view> hcross b1 b2 ...     horizontal lines at axis-1 = b
  python3 tools/ingest/probe.py <model-dir> <view> poly i [step_mm]     sampled points of chain i
"""
import json, sys, math, os
mdir, view, cmd, *args = sys.argv[1:]
bp = json.load(open(os.path.join(mdir, 'ingest', 'blueprint.json')))
v = bp['views'][view]; P = v['polylines']; L = v.get('polyline_layers', [''] * len(P))
lay = lambda i: L[i].split('-')[-1]
def length(p): return sum(math.dist(p[k], p[k + 1]) for k in range(len(p) - 1))
if cmd == 'list':
    mn = float(args[0]) if args else 0
    for i, p in enumerate(P):
        xs = [q[0] for q in p]; ys = [q[1] for q in p]; l = length(p)
        if l < mn: continue
        print(f"{i:4d} {lay(i):9s} len {l:7.0f}  a {min(xs):7.0f}..{max(xs):7.0f}  b {min(ys):6.0f}..{max(ys):6.0f}  start {p[0][0]:.0f},{p[0][1]:.0f} end {p[-1][0]:.0f},{p[-1][1]:.0f}")
elif cmd in ('cross', 'hcross'):
    ax = 0 if cmd == 'cross' else 1
    for a in map(float, args):
        hits = []
        for i, p in enumerate(P):
            for k in range(len(p) - 1):
                p0, p1 = p[k], p[k + 1]
                if (p0[ax] - a) * (p1[ax] - a) <= 0 and p0[ax] != p1[ax]:
                    t = (a - p0[ax]) / (p1[ax] - p0[ax]); hits.append((round(p0[1 - ax] + t * (p1[1 - ax] - p0[1 - ax])), i))
        hits.sort(); print(f"{a:6.0f}: " + ' '.join(f"{h}[{i}]" for h, i in hits))
elif cmd == 'poly':
    p = P[int(args[0])]; step = float(args[1]) if len(args) > 1 else 50
    out = [p[0]]; acc = 0
    for k in range(1, len(p)):
        acc += math.dist(p[k - 1], p[k])
        if acc >= step: out.append(p[k]); acc = 0
    if out[-1] != p[-1]: out.append(p[-1])
    print(json.dumps([[round(x), round(y)] for x, y in out]))
