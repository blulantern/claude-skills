#!/usr/bin/env python3
"""Recover the camera of each reference render (OpenCV calibrateCamera on hand-read landmarks: focal length + pose,
principal point fixed at the image centre, no distortion) so the model can be rendered from exactly the photo's
viewpoint (tools/inspect/match.mjs) and composited over it (gen/compare_views.py).

3D landmarks are in the glTF frame (metres; x = vehicle-left, y = up, z = forward), read from the built GLB
(tools/inspect/landmarks.mjs) and the spec. 2D points are photo pixels read on gen/grid.py overlays.
Writes reports/match/cameras.json and prints the reprojection error per view.
    .venv/bin/python models/<id>/gen/camera_fit.py"""
import json, os
import numpy as np, cv2
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
W, H = 1920, 1080
# ---- 3D landmarks (glTF metres)
L = {
    'wheel_fl': (0.85, 0.337, 0.0), 'wheel_fr': (-0.85, 0.337, 0.0), 'wheel_rl': (0.84, 0.353, -2.457), 'wheel_rr': (-0.84, 0.353, -2.457),
    'contact_fl': (0.80, 0.0, 0.0), 'contact_fr': (-0.80, 0.0, 0.0),
    'lamp_l': (0.714, 0.716, 0.58), 'lamp_r': (-0.714, 0.716, 0.58), 'badge': (0.0, 0.593, 0.834),
    'vent_lo': (0.389, 0.591, 0.80), 'vent_li': (0.118, 0.591, 0.845), 'vent_ro': (-0.389, 0.591, 0.80), 'vent_ri': (-0.118, 0.591, 0.845),
    'mirror_l': (0.90, 0.935, -0.92), 'mirror_r': (-0.90, 0.935, -0.92),
    'strip_l': (0.84, 0.79, -3.21), 'strip_r': (-0.84, 0.79, -3.21), 'rlamp_l': (0.70, 0.562, -3.516), 'rlamp_r': (-0.70, 0.562, -3.516),
    'pipes': (0.0, 0.27, -3.52), 'plate': (0.0, 0.49, -3.53),
    'nose': (0.0, 0.484, 1.035), 'tail': (0.0, 0.643, -3.535),
}
# ---- 2D observations per photo (pixels)
OBS = {
    'side': {'ref': 'white/side.jpeg', 'pts': {'wheel_fl': (500, 651), 'wheel_rl': (1393, 645), 'mirror_l': (835, 445), 'nose': (164, 595), 'tail': (1744, 540), 'lamp_l': (330, 512), 'strip_l': (1700, 493)}},
    'front': {'ref': 'white/front.jpeg', 'pts': {'lamp_l': (1395, 505), 'lamp_r': (523, 505), 'badge': (957, 592), 'vent_lo': (1198, 579), 'vent_li': (1032, 579), 'vent_ro': (721, 579), 'vent_ri': (887, 579),
                                                 'mirror_l': (1458, 362), 'mirror_r': (461, 362), 'contact_fl': (1450, 938), 'contact_fr': (469, 938)}},
    'rear': {'ref': 'white/rear.jpeg', 'pts': {'strip_l': (446, 462), 'strip_r': (1473, 462), 'rlamp_l': (525, 611), 'rlamp_r': (1394, 611), 'pipes': (959, 793), 'plate': (959, 656), 'mirror_l': (483, 380), 'mirror_r': (1436, 380)}},
    '34-front': {'ref': 'white/34-front.jpeg', 'pts': {'lamp_l': (1048, 504), 'lamp_r': (361, 496), 'badge': (593, 557), 'vent_lo': (789, 573), 'vent_li': (645, 575), 'vent_ro': (419, 566), 'vent_ri': (530, 570),
                                                       'wheel_fl': (1261, 708), 'wheel_rl': (1639, 624), 'mirror_l': (1434, 380), 'mirror_r': (627, 376)}},
    '34-rear': {'ref': 'white/34-rear.jpeg', 'pts': {'wheel_rl': (675, 687), 'wheel_fl': (295, 645), 'mirror_l': (416, 392), 'strip_l': (810, 480), 'strip_r': (1612, 473), 'rlamp_l': (986, 596), 'rlamp_r': (1641, 578),
                                                     'pipes': (1373, 735), 'plate': (1361, 620)}},
    '34-rear-aerial': {'ref': 'white/34-rear-aerial.jpeg', 'pts': {'wheel_fr': (398, 524), 'wheel_rr': (1090, 789), 'mirror_r': (620, 464), 'strip_r': (1253, 711),
                                                              'strip_l': (1627, 566), 'rlamp_r': (1325, 819), 'lamp_r': (319, 355), 'lamp_l': (337, 289)},
                       'seed': ([-6.0, 7.0, -7.0], [0.0, 0.5, -1.2])},
}
out = []
for name, o in OBS.items():
    keys = list(o['pts'])
    X = np.array([L[k] for k in keys], np.float32); x = np.array([o['pts'][k] for k in keys], np.float32)
    best = None
    for f0 in (2500, 4000, 6000, 9000):
        K0 = np.array([[f0, 0, W / 2], [0, f0, H / 2], [0, 0, 1]], np.float64)
        flags = (cv2.CALIB_USE_INTRINSIC_GUESS | cv2.CALIB_FIX_PRINCIPAL_POINT | cv2.CALIB_FIX_ASPECT_RATIO | cv2.CALIB_ZERO_TANGENT_DIST |
                 cv2.CALIB_FIX_K1 | cv2.CALIB_FIX_K2 | cv2.CALIB_FIX_K3)
        try:
            err, K, dist, rv, tv = cv2.calibrateCamera([X], [x], (W, H), K0, np.zeros(5), flags=flags)
        except cv2.error:
            continue
        if best is None or err < best[0]: best = (err, K, rv[0], tv[0])
    err, K, rv, tv = best
    if o.get('seed'):   # high views: seeded PnP (calibrateCamera can converge to the mirror pose below the ground)
        def look(C, T):
            C, T = np.array(C, float), np.array(T, float); z = T - C; z /= np.linalg.norm(z)
            xx = np.cross(z, [0, 1, 0]); xx /= np.linalg.norm(xx); yy = np.cross(z, xx)   # upright: image x right, y down ([0,-1,0] gave an upside-down seed)
            Rm = np.array([xx, yy, z]); return cv2.Rodrigues(Rm)[0], (-Rm @ C).reshape(3, 1)
        best = None
        for f0 in range(1500, 6001, 100):
            K0 = np.array([[f0, 0, W / 2], [0, f0, H / 2], [0, 0, 1]], np.float64)
            r0, t0 = look(*o['seed'])
            ok, r1_, t1_ = cv2.solvePnP(X, x, K0, None, r0, t0, useExtrinsicGuess=True, flags=cv2.SOLVEPNP_ITERATIVE)
            pr, _ = cv2.projectPoints(X, r1_, t1_, K0, None)
            e = float(np.sqrt(((pr.reshape(-1, 2) - x) ** 2).sum(1).mean()))
            Cc = (-cv2.Rodrigues(r1_)[0].T @ t1_).ravel()
            if Cc[1] > 1 and (best is None or e < best[0]): best = (e, K0, r1_, t1_)
        err, K, rv, tv = best
    R, _ = cv2.Rodrigues(rv)
    C = (-R.T @ tv).ravel()
    out.append({"name": name, "ref": f"sources/photos/{o['ref']}", "R": R.tolist(), "t": tv.ravel().tolist(), "fx": K[0, 0], "fy": K[1, 1], "cx": W / 2, "cy": H / 2, "size": [W, H]})
    print(f"{name:9s} rms {err:5.2f}px  f {K[0,0]:7.0f}px  cam [{C[0]:6.2f} {C[1]:5.2f} {C[2]:6.2f}] m  ({len(keys)} pts)")
os.makedirs(os.path.join(D, 'reports/match'), exist_ok=True)
json.dump(out, open(os.path.join(D, 'reports/match/cameras.json'), 'w'), indent=1)
