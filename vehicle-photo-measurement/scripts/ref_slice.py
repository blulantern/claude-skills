#!/usr/bin/env python3
"""Reverse-engineering step: extract the exterior skin of the aligned reference GLB (sources/reference-glb/ref-aligned.glb,
tools/inspect/glb-align.mjs) as triangles in the SPEC frame (mm, +X fwd, +Y up, +Z left), slice it at stations along the
car and write ingest/ref-sections.json:
    [{u, X, outline: [[z, y], ...]}]   outer envelope of the cross-section (left half), from the bottom-outer corner up
                                       the side, over the shoulder and across the top to the centreline
plus ingest/ref-skin.npz (all exterior triangles) for surface-distance scoring.
Only exterior skin materials are used (paint, coloured, carbon, base/black trim, glass, lights, grilles, badges); wheels,
calipers and the interior are skipped, and the door mirrors are cut out of the envelope.
    .venv/bin/python models/porsche-911-gt3/gen/ref_slice.py [--step 20]"""
import json, os, sys, struct
import numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
GLB = os.path.join(D, 'sources/reference-glb/ref-aligned.glb')
SKIP = ('Wheel', 'Calliper', 'Interior', 'Material.002', 'Material.003', 'Material.004', 'Material.005', 'Material.006', 'Material.007')   # .002-.007 = tyre sidewall rings

def read_glb(path):
    b = open(path, 'rb').read()
    ln = struct.unpack_from('<I', b, 12)[0]
    js = json.loads(b[20:20 + ln]); off = 20 + ln
    bl = struct.unpack_from('<I', b, off)[0]; bin_ = b[off + 8: off + 8 + bl]
    return js, bin_

def accessor(js, bin_, i):
    a = js['accessors'][i]; bv = js['bufferViews'][a['bufferView']]
    comp = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', 0)
    if stride and stride != n * np.dtype(comp).itemsize:
        raw = np.frombuffer(bin_, np.uint8, count=stride * a['count'], offset=start).reshape(a['count'], stride)
        return raw[:, :n * np.dtype(comp).itemsize].copy().view(comp).reshape(a['count'], n)
    return np.frombuffer(bin_, comp, count=a['count'] * n, offset=start).reshape(a['count'], n) if n > 1 else np.frombuffer(bin_, comp, count=a['count'], offset=start)

def quat_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])

def node_matrix(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4, 4).T
    M = np.eye(4)
    if 'scale' in n: M = np.diag(list(n['scale']) + [1]) @ M
    if 'rotation' in n: R = np.eye(4); R[:3, :3] = quat_mat(n['rotation']); M = R @ M
    if 'translation' in n: T = np.eye(4); T[:3, 3] = n['translation']; M = T @ M
    return M

def skin_triangles():
    js, bin_ = read_glb(GLB)
    out = []
    def walk(i, M):
        n = js['nodes'][i]; M = M @ node_matrix(n)
        if 'mesh' in n:
            for pr in js['meshes'][n['mesh']]['primitives']:
                mat = js['materials'][pr['material']]['name'] if 'material' in pr else ''
                if any(s in mat for s in SKIP): continue
                P = accessor(js, bin_, pr['attributes']['POSITION']).astype(np.float64)
                P = (np.c_[P, np.ones(len(P))] @ M.T)[:, :3]
                idx = accessor(js, bin_, pr['indices']).astype(np.int64) if 'indices' in pr else np.arange(len(P))
                T = P[idx.reshape(-1, 3)]
                out.append((mat, T))
        for c in n.get('children', []): walk(c, M)
    sc = js['scenes'][js.get('scene', 0)]
    for r in sc['nodes']: walk(r, np.eye(4))
    return out

if __name__ == '__main__':
    step = float(sys.argv[sys.argv.index('--step') + 1]) if '--step' in sys.argv else 20
    parts = skin_triangles()
    T = np.concatenate([t for _, t in parts])                        # glTF metres (x = left, y up, z fwd)
    T = T[:, :, [2, 1, 0]] * 1000.0                                    # -> spec mm (X fwd, Y up, Z left)
    mats = np.concatenate([np.full(len(t), k) for k, (_, t) in enumerate(parts)])
    np.savez_compressed(os.path.join(D, 'ingest/ref-skin.npz'), tris=T.astype(np.float32), mat=mats, names=np.array([m for m, _ in parts]))
    print('skin triangles', len(T), 'X', T[:, :, 0].min().round(), T[:, :, 0].max().round(), 'Y', T[:, :, 1].max().round(), 'Z', np.abs(T[:, :, 2]).max().round())
    # drop the rear wing before slicing (ref-skin.npz above keeps it for the wing measurements): the 1-deg envelope keeps
    # only the outermost point per bin, so over the tail it kept the wing and lost the deck under it; ref_tables then
    # clipped Y > 1035 and the empty bins were interpolated into a ~140 mm hump (the "ducktail" stood at Y 1066 against
    # the reference lip at ~905). The wing shares the Paint/Coloured materials with the body, so remove it by mesh piece:
    # connected components entirely behind X -2850 whose lowest point is above Y 975 (main plane, endplates, fittings),
    # plus the swan-neck pylons (Grille7A) behind X -2800.
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    keep = np.ones(len(T), bool)
    for k, (name, _) in enumerate(parts):
        m = np.nonzero(mats == k)[0]
        if not len(m): continue
        t = T[m]
        V = np.round(t.reshape(-1, 3), 2); _, inv = np.unique(V, axis=0, return_inverse=True); inv = inv.reshape(-1, 3)
        G = coo_matrix((np.ones(3 * len(t)), (np.repeat(np.arange(len(t)), 3), inv.ravel())), shape=(len(t), inv.max() + 1)).tocsr()
        _, lab = connected_components(G @ G.T, directed=False)
        for c in np.unique(lab):
            q = t[lab == c]
            if (q[:, :, 0].max() < -2850 and q[:, :, 1].min() > 975) or ('Grille7A' in name and q[:, :, 0].max() < -2800):
                keep[m[lab == c]] = False
    print('wing triangles dropped before slicing', int((~keep).sum()))
    T = T[keep]
    spec = json.load(open(os.path.join(D, 'spec.json')))
    anch = spec['blueprint']['x_anchors_side_u']
    X_of = lambda u: float(np.interp(u, [a for a, _ in anch], [b for _, b in anch]))
    secs = []
    # extra fine stations at the very tail (u 4570 = rearmost point): the loft then closes with a small end cap
    for u in sorted(set(np.arange(0, 4571, step).tolist()) | {4564.0, 4567.0, 4569.0}):
        x0 = X_of(u)
        xs = T[:, :, 0]
        s = np.sign(xs - x0)
        hit = (s.min(1) < 0) & (s.max(1) > 0)
        pts = []
        for tri in T[hit]:
            d = tri[:, 0] - x0
            cut = []
            for a, b_ in ((0, 1), (1, 2), (2, 0)):
                if d[a] * d[b_] < 0:
                    t = d[a] / (d[a] - d[b_]); p = tri[a] + t * (tri[b_] - tri[a]); cut.append((p[2], p[1]))
            # sample the whole cut segment, not just its ends: large flat triangles (the windshield is a few big ones)
            # otherwise leave the 1-deg envelope bins empty and the envelope falls through to the dashboard
            if len(cut) == 2:
                (za, ya), (zb, yb) = cut; n = max(1, int(np.hypot(zb - za, yb - ya) / 4.0))
                pts.extend((za + (zb - za) * k / n, ya + (yb - ya) * k / n) for k in range(n + 1))
            else: pts.extend(cut)
        if len(pts) < 20: continue
        P = np.array(pts)
        P[:, 0] = np.abs(P[:, 0])                                    # fold to the left half (symmetric car)
        # cut the door mirrors (their heads stand outboard of the glass/shoulder)
        if 1650 < u < 2250: P = P[~((P[:, 0] > 820) & (P[:, 1] > 840) & (P[:, 1] < 1080))]
        # outer envelope in angular bins round a centre inside the section
        yc = 0.42 * P[:, 1].max(); ang = np.degrees(np.arctan2(P[:, 1] - yc, P[:, 0]))
        rad = np.hypot(P[:, 0], P[:, 1] - yc)
        env = []
        for a0 in np.arange(-60, 90.01, 1.0):
            m = np.abs(ang - a0) < 0.75
            if m.any():
                k = np.argmax(np.where(m, rad, -1)); env.append([round(float(P[k, 0]), 1), round(float(P[k, 1]), 1)])
        secs.append({"u": float(u), "X": round(x0, 1), "outline": env})
    json.dump(secs, open(os.path.join(D, 'ingest/ref-sections.json'), 'w'))
    print('stations', len(secs))
