// Generic parametric wheels. Axis = local Z, outer face toward +Z, centred on the wheel centre.
// Every value is a neutral default overridden with -D from spec.json.

// ---------- swirl multi-spoke wheel (thin spokes swept tangentially), two layers for bicolour finishes ----------
// ms_layer 0 = cast body (barrel, hub, spokes with sides); 1 = machined face caps (spoke tops + outer lip face).
ms_r = 241.3;          // bead-seat radius (19 in)
ms_w = 241;            // rim width
ms_flange = 17;        // flange height above the bead seat
ms_n = 20;             // spoke count
ms_sweep = 17;         // tangential sweep of each spoke between hub and rim (deg)
ms_spoke_w = [13, 24]; // spoke width at hub, at rim (mm)
ms_thick = 26;         // spoke depth (axial)
ms_dish = 46;          // hub recess behind the face plane
ms_hub_r = 92;
ms_lugs = 5;
ms_pcd = 112;
ms_face_inset = 20;    // face plane below the outer lip
ms_cap = 1.4;          // machined cap thickness (layer 1)
ms_layer = 0;
ms_pairs = 0;          // 1 = spokes in V pairs: angular spread ms_pair_spread [at hub, at rim] (deg)
ms_pair_spread = [3, 13];

module ms_spoke(z0, z1, extra_w = 0, top = false, a_hub = 0, a_rim = 0) {
  // one spoke: hull of small boxes along a swept radial path from the hub (r0) to the rim (r1)
  r0 = ms_hub_r - 6; r1 = ms_r - 4; steps = 6;
  for (k = [0 : steps - 1]) {
    t0 = k / steps; t1 = (k + 1) / steps;
    hull() for (t = [t0, t1]) {
      r = r0 + (r1 - r0) * t;
      a = a_hub + (a_rim - a_hub) * t + ms_sweep * t * (1 - t) * 2;  // spread + gentle curve
      w = ms_spoke_w[0] + (ms_spoke_w[1] - ms_spoke_w[0]) * t + extra_w;
      // concave dish: the spoke rises from the hub (dish) to the face plane at the rim
      zf = z1 - ms_dish * (1 - t) * (1 - t);
      rotate([0, 0, a]) translate([r, 0, top ? zf - ms_cap : z0 + (zf - z0) * 0.0]) translate([0, -w / 2, 0])
        cube([0.5, w, top ? ms_cap : max(1, zf - z0)]);
    }
  }
}

module ms_spoke_i(i, z0, z1, ew, top) {
  if (ms_pairs == 1) {
    base = floor(i / 2) * 720 / ms_n; sgn = (i % 2 == 0) ? -1 : 1;
    rotate([0, 0, base]) ms_spoke(z0, z1, ew, top, sgn * ms_pair_spread[0] / 2, sgn * ms_pair_spread[1] / 2);
  } else rotate([0, 0, i * 360 / ms_n]) ms_spoke(z0, z1, ew, top, 0, 0);
}
module rim_multispoke() {
  face = ms_w / 2 - ms_face_inset;
  if (ms_layer == 0) {
    // barrel with flanges (bead seats)
    difference() {
      union() {
        translate([0, 0, -ms_w / 2]) cylinder(h = ms_w, r = ms_r + 3);
        translate([0, 0, ms_w / 2 - 14]) cylinder(h = 14, r = ms_r + ms_flange);
        translate([0, 0, -ms_w / 2]) cylinder(h = 14, r = ms_r + ms_flange - 2);
      }
      translate([0, 0, -ms_w / 2 - 1]) cylinder(h = ms_w + 2, r = ms_r - 9);
      // lip step on the outer face
      translate([0, 0, ms_w / 2 - 4]) difference() { cylinder(h = 6, r = ms_r + ms_flange - 4); cylinder(h = 6, r = ms_r + 2); }
    }
    // hub: boss with lug seats and centre bore
    difference() {
      translate([0, 0, face - ms_dish - 22]) cylinder(h = 26, r = ms_hub_r);
      translate([0, 0, face - ms_dish - 30]) cylinder(h = 40, r = 33.3);
      for (i = [0 : ms_lugs - 1]) rotate([0, 0, i * 360 / ms_lugs + 90]) translate([ms_pcd / 2, 0, face - ms_dish - 30]) cylinder(h = 40, r = 8.5, $fn = 24);
    }
    // spoke bodies (sides visible between the machined caps)
    for (i = [0 : ms_n - 1]) ms_spoke_i(i, face - ms_dish - ms_thick + 6, face - ms_cap, 0, false);
    // wheel-bolt heads (17 mm hex, ball seat)
    for (i = [0 : ms_lugs - 1]) rotate([0, 0, i * 360 / ms_lugs + 90]) translate([ms_pcd / 2, 0, face - ms_dish - 6]) cylinder(h = 12, r = 9.8, $fn = 6);
  } else {
    // machined faces: spoke tops and the outer lip ring
    for (i = [0 : ms_n - 1]) ms_spoke_i(i, 0, face, -1.5, true);
    translate([0, 0, ms_w / 2 - 2]) difference() { cylinder(h = 1.6, r = ms_r + ms_flange - 1); translate([0, 0, -1]) cylinder(h = 4, r = ms_r + 3); }
  }
}

// ---------- centre cap (flat, neutral: no logo) ----------
cc_r = 33;
module centre_cap() { cylinder(h = 5, r = cc_r); translate([0, 0, 5]) cylinder(h = 2, r1 = cc_r, r2 = cc_r - 3); }

// =====================================================================================
// FORGED Y-SPOKE WHEEL (Porsche 992.2 GT3 style: ys_n Y-spokes, each a slotted stem that forks into
// two arms; centre-lock hub). Axis = local Z, outer face toward +Z, origin on the wheel centre plane.
// ys_layer 0 = barrel (rim well, bead seats, flanges, valve), 1 = spokes + centre-lock hub boss.
// =====================================================================================
ys_r = 254;             // bead-seat radius (20 in)
ys_w = 241.3;           // rim width between the flanges (9.5 J)
ys_flange = 17.5;       // flange height above the bead seat
ys_lip = 11;            // outboard flange lip beyond the bead-seat width (axial)
ys_wall = 6;            // barrel wall
ys_well = 10;           // drop-well depth (shallow: big-brake clearance)
ys_n = 5;               // Y-spokes
ys_et = 46;             // hub mounting face (offset ET) from the centre plane
ys_hub_r = 74;          // hub boss radius
ys_hub_len = 40;        // hub boss length outboard of the mounting face
ys_bore = 41;           // centre-lock spindle bore radius
ys_fork = 0.50;         // fork position (fraction hub -> rim)
ys_split = 16.5;        // arm half-angle at the rim (deg); 18 = ten evenly spaced arms
ys_stem_w = [46, 38];   // stem width at the hub, at the fork
ys_arm_w = [21, 23];    // arm width at the fork, at the rim
ys_depth = [44, 20];    // spoke depth (axial) at the hub, at the rim
ys_face = 112;          // spoke face height (z) at the rim
ys_slot = 1;            // through-slot window in each stem
ys_bow = 4;             // arms bow outward (deg at mid-span)
ys_layer = 0;

function ys_rf() = ys_r + ys_flange;
// spoke face z at radius r (concave: low at the hub, rising to ys_face at the rim)
function ys_zf(r) = let(t = max(0, min(1, (r - ys_hub_r) / (ys_r - ys_hub_r)))) ys_face - (ys_face - (ys_et + ys_hub_len - 4)) * pow(1 - t, 1.6);
function ys_dep(r) = let(t = max(0, min(1, (r - ys_hub_r) / (ys_r - ys_hub_r)))) ys_depth[0] + (ys_depth[1] - ys_depth[0]) * t;

// one spoke slice at radius r, angle a, width w: drafted (narrower at the back) with a chamfered face
module ys_slice(r, a, w) {
  zf = ys_zf(r); d = ys_dep(r); c = min(3, w / 5);
  rotate([0, 0, a]) translate([r, 0, 0]) hull() {
    translate([0, -w / 2, zf - c]) cube([0.6, w, c - 0.5]);
    translate([0, -(w - 2 * c) / 2, zf - 0.6]) cube([0.6, w - 2 * c, 0.6]);
    translate([0, -w * 0.36, zf - d]) cube([0.6, w * 0.72, 1]);
  }
}
module ys_chain(r0, r1, a0, a1, w0, w1, n, bow = 0) {
  for (k = [0 : n - 1]) hull() for (t = [k / n, (k + 1) / n])
    ys_slice(r0 + (r1 - r0) * t, a0 + (a1 - a0) * t + bow * sin(t * 180), w0 + (w1 - w0) * t);
}
module ys_spoke() {
  r0 = ys_hub_r - 10; r1 = ys_r - 7; rf = r0 + (r1 - r0) * ys_fork;
  if (ys_slot == 1) {
    // stem: solid root, two rails round the slot window, solid fork block
    ys_chain(r0, r0 + (rf - r0) * 0.25, 0, 0, ys_stem_w[0], ys_stem_w[0] * 0.9, 1);
    for (s = [-1, 1]) {
      rw = ys_stem_w[0] * 0.34;
      ra = r0 + (rf - r0) * 0.22; rb = r0 + (rf - r0) * 0.88;
      off0 = (ys_stem_w[0] * 0.9 / 2 - rw / 2) / ra * 180 / PI;
      off1 = (ys_stem_w[1] / 2 - rw / 2) / rb * 180 / PI;
      ys_chain(ra, rb, s * off0, s * off1, rw, rw * 0.95, 2);
    }
    ys_chain(r0 + (rf - r0) * 0.85, rf, 0, 0, ys_stem_w[1], ys_stem_w[1], 1);
  } else ys_chain(r0, rf, 0, 0, ys_stem_w[0], ys_stem_w[1], 3);
  // arms: from the stem edges at the fork out to the rim at +/- ys_split
  af = (ys_stem_w[1] / 2 - ys_arm_w[0] / 2) / rf * 180 / PI;
  for (s = [-1, 1]) ys_chain(rf - 4, r1, s * af, s * ys_split, ys_arm_w[0], ys_arm_w[1], 5, s * ys_bow);
}
function ys_profile() = let(h = ys_w / 2, r = ys_r, rf = ys_rf(), t = ys_wall, wl = ys_well) concat(
  // tyre-side contour, outboard flange -> inboard flange
  [[rf - 3, h + ys_lip], [rf + 1, h + ys_lip - 5], [rf, h + min(1, ys_lip - 6)], [r + 5, h - 1], [r, h - 7], [r - 1.5, h - 28], [r - 3, h - 32],
   [r - 3, -h + 70], [r - wl, -h + 62], [r - wl, -h + 42], [r - 1.5, -h + 34], [r - 1, -h + 28], [r, -h + 7], [r + 5, -h + 1],
   [rf, -h - 1], [rf + 1, -h - 6], [rf - 3, -h - 11]],
  // inner (brake-side) contour back to the start
  [[rf - 9, -h - 9], [rf - 8, -h - 3], [r - t + 4, -h + 3], [r - t, -h + 10], [r - wl - t, -h + 40], [r - wl - t, -h + 64], [r - 3 - t, -h + 72],
   [r - 3 - t, h - 34], [r - 6 - t, h - 22], [r - 8 - t, h - 10], [rf - 9, h + min(2, ys_lip - 7)], [rf - 9, h + ys_lip - 2]]);
module rim_ysplit() {
  if (ys_layer == 0) {
    rotate_extrude($fn = $fn * 2) polygon(ys_profile());
    // valve stem through the barrel, between two Y-spokes
    rotate([0, 0, 180 / ys_n]) translate([ys_r - 18, 0, ys_w / 2 - 34]) rotate([0, 35, 0]) { cylinder(h = 26, r = 5.5, $fn = 16); translate([0, 0, 26]) cylinder(h = 9, r = 4, $fn = 12); }
  } else {
    // hub boss: mounting pad, centre-lock flange and drive-pin bosses
    difference() {
      union() {
        translate([0, 0, ys_et]) cylinder(h = ys_hub_len, r = ys_hub_r);
        translate([0, 0, ys_et + ys_hub_len - 6]) cylinder(h = 6, r1 = ys_hub_r, r2 = ys_hub_r - 6);
      }
      translate([0, 0, ys_et - 1]) cylinder(h = ys_hub_len + 2, r = ys_bore);
      for (i = [0 : 5]) rotate([0, 0, i * 60 + 30]) translate([ys_bore + 14, 0, ys_et - 1]) cylinder(h = 14, r = 6, $fn = 12);
    }
    // spokes, with a short fillet web into the barrel under the outer flange
    for (i = [0 : ys_n - 1]) rotate([0, 0, i * 360 / ys_n]) ys_spoke();
    translate([0, 0, ys_face - ys_depth[1] + 2]) difference() { cylinder(h = ys_depth[1] - 2, r = ys_r - 1.5); translate([0, 0, -1]) cylinder(h = ys_depth[1], r = ys_r - 9); }
  }
}

// ---------- centre-lock nut (castellated, for the wheel-change socket) + flat neutral cap ----------
cl_nut_r = 40;
cl_nut_h = 34;
cl_ribs = 12;
module centrelock_nut() {
  cylinder(h = 6, r = cl_nut_r + 9);                      // thrust flange on the hub face
  translate([0, 0, 6]) cylinder(h = cl_nut_h - 10, r = cl_nut_r - 3);
  for (i = [0 : cl_ribs - 1]) rotate([0, 0, i * 360 / cl_ribs]) hull() {
    translate([cl_nut_r - 6, -5, 6]) cube([7, 10, cl_nut_h - 12]);
    translate([cl_nut_r - 7, -3.5, 6]) cube([7, 7, cl_nut_h - 8]);
  }
  translate([0, 0, cl_nut_h - 4]) cylinder(h = 4, r1 = cl_nut_r - 3, r2 = cl_nut_r - 6);
}

// =====================================================================================
// TWO-PIECE BRAKE DISC: cross-drilled, internally vented cast-iron friction ring (wheel-local: axis Z,
// ring mid-plane at z = 0) and the aluminium bell (hat) joined by floating bobbins.
// =====================================================================================
bd_ro = 204;            // friction ring outer radius
bd_ri = 138;            // friction ring inner radius
bd_th = 36;             // disc thickness
bd_vent = 12;           // vent channel height (two cheeks of (th - vent) / 2)
bd_vanes = 40;
bd_arms = 20;           // drilled-hole spiral arms
bd_holes = 4;           // holes per arm
bd_hole_r = 3.6;
bd_bobbins = 12;
bd_hat_h = 52;          // bell height from the ring mid-plane to the hub face
bd_hat_r = 108;         // bell outer radius
bd_bore = 44;           // centre-lock hub bore
module disc_ring() {
  ch = (bd_th - bd_vent) / 2;
  difference() {
    union() {
      for (s = [-1, 1]) translate([0, 0, s > 0 ? bd_vent / 2 : -bd_th / 2]) difference() { cylinder(h = ch, r = bd_ro); translate([0, 0, -1]) cylinder(h = ch + 2, r = bd_ri); }
      // curved vanes between the cheeks
      for (i = [0 : bd_vanes - 1]) rotate([0, 0, i * 360 / bd_vanes]) hull() {
        translate([bd_ri + 2, -2.5, -bd_vent / 2 - 0.5]) cube([1, 5, bd_vent + 1]);
        rotate([0, 0, 9]) translate([bd_ro - 4, -2.5, -bd_vent / 2 - 0.5]) cube([1, 5, bd_vent + 1]);
      }
      // drive lugs to the bobbins
      for (i = [0 : bd_bobbins - 1]) rotate([0, 0, i * 360 / bd_bobbins]) translate([bd_ri - 7, 0, bd_vent / 2]) cylinder(h = ch, r = 10, $fn = 20);
    }
    // cross-drilling in curved rows (holes between the vanes)
    for (a = [0 : bd_arms - 1], k = [0 : bd_holes - 1]) {
      r = bd_ri + 12 + k * (bd_ro - bd_ri - 22) / max(1, bd_holes - 1);
      rotate([0, 0, a * 360 / bd_arms + k * 4.2 + 4.5]) translate([r, 0, 0]) cylinder(h = bd_th + 4, r = bd_hole_r, center = true, $fn = 10);
    }
  }
}
module disc_bell() {
  t = 5;
  // flange over the drive lugs, conical wall, hub face plate with the centre-lock bore and drive-pin holes
  difference() {
    union() {
      translate([0, 0, bd_vent / 2 + (bd_th - bd_vent) / 2]) cylinder(h = t, r = bd_ri + 4);
      translate([0, 0, bd_th / 2 + t - 1]) cylinder(h = bd_hat_h - bd_th / 2 - t - 4, r1 = bd_hat_r, r2 = bd_hat_r - 6);
      translate([0, 0, bd_hat_h - 6]) cylinder(h = 6, r = bd_hat_r - 6);
    }
    translate([0, 0, bd_th / 2 - 1]) cylinder(h = bd_hat_h - bd_th / 2 - 5, r1 = bd_hat_r - t, r2 = bd_hat_r - 6 - t);
    translate([0, 0, bd_vent / 2]) cylinder(h = bd_hat_h, r = bd_bore);
    for (i = [0 : 5]) rotate([0, 0, i * 60 + 30]) translate([bd_bore + 14, 0, bd_hat_h - 10]) cylinder(h = 14, r = 6, $fn = 12);
    for (i = [0 : 11]) rotate([0, 0, i * 30 + 15]) translate([(bd_ri + bd_hat_r) / 2 + 2, 0, bd_th / 2 - 2]) cylinder(h = 10, r = 7, $fn = 14);
  }
  // floating bobbins (stainless) on the ring lugs
  for (i = [0 : bd_bobbins - 1]) rotate([0, 0, i * 360 / bd_bobbins]) translate([bd_ri - 7, 0, bd_th / 2 - 1]) { cylinder(h = t + 3, r = 6.5, $fn = 16); translate([0, 0, t + 3]) cylinder(h = 2, r = 8, $fn = 16); }
}

// =====================================================================================
// MONOBLOC FIXED CALIPER (radial mount) + pads. Wheel-local: rotor mid-plane z = 0, centred on the
// disc at angle cm_angle (0 = top, + toward +X). Outboard half toward +Z.
// =====================================================================================
cm_r = 204;             // disc radius it straddles
cm_arc = 236;           // body length along the disc (mm of arc at cm_r)
cm_in = 62;             // body radial extent inside the disc edge
cm_out = 24;            // body radial extent outside the disc edge (bridge)
cm_th = 132;            // overall axial thickness
cm_gap = 66;            // gap between the halves (disc + pads)
cm_pistons = [15, 17.5, 19];   // piston radii per side (leading -> trailing)
cm_angle = -95;
cm_disc_th = 36;        // disc thickness (pads sit on its faces)
module cm_body_half(s) {
  a = cm_arc / cm_r * 180 / PI; n = 8;
  z0 = s > 0 ? cm_gap / 2 : -cm_th / 2; h = (cm_th - cm_gap) / 2;
  for (k = [0 : n - 1]) hull() for (t = [k / n, (k + 1) / n]) {
    e = sin(t * 180);                      // fuller in the middle, rounded ends
    rotate([0, 0, -a / 2 + a * t]) translate([cm_r - cm_in * (0.55 + 0.45 * e), 0, z0 + (s > 0 ? 0 : h * (1 - (0.7 + 0.3 * e)))])
      cube([cm_in * (0.55 + 0.45 * e) + cm_out * (0.6 + 0.4 * e), 0.8, h * (0.7 + 0.3 * e)]);
  }
}
module caliper_mono() {
  a = cm_arc / cm_r * 180 / PI;
  rotate([0, 0, 90 - cm_angle]) {
    for (s = [-1, 1]) cm_body_half(s);
    // bridges over the disc edge: both ends + the centre bridge (pad windows between them)
    for (t = [0.06, 0.5, 0.94]) hull() for (dt = [-0.05, 0.05]) rotate([0, 0, -a / 2 + a * (t + dt * (t == 0.5 ? 0.6 : 1))])
      translate([cm_r + 4, -0.4, -cm_gap / 2 - 2]) cube([cm_out - 6, 0.8, cm_gap + 4]);
    // piston bulges on the outboard face and the inboard face
    np = len(cm_pistons);
    for (i = [0 : np - 1], s = [-1, 1]) rotate([0, 0, -a / 2 + a * (i + 0.5) / np]) translate([cm_r - cm_in * 0.42, 0, s * cm_th / 2]) scale([1, 1, 0.32]) sphere(cm_pistons[i] + 6, $fn = 28);
    // bleed screws (top of both halves) and the brake-line fitting
    for (s = [-1, 1]) rotate([0, 0, a * 0.42]) translate([cm_r + cm_out - 6, 0, s * (cm_th / 2 - 14)]) rotate([0, 90, 0]) { cylinder(h = 14, r = 5, $fn = 12); translate([0, 0, 14]) cylinder(h = 5, r = 6, $fn = 6); }
    rotate([0, 0, -a * 0.3]) translate([cm_r - 10, 0, -cm_th / 2 - 8]) cylinder(h = 10, r = 7, $fn = 6);
    // radial mounting lugs on the inboard half (bolts toward the upright)
    for (t = [-0.36, 0.36]) rotate([0, 0, a * t]) translate([cm_r - cm_in - 8, 0, -cm_th / 2 + 18]) {
      hull() { cube([20, 30, 30], center = true); translate([14, 0, 4]) cube([4, 34, 34], center = true); }
      rotate([0, 90, 0]) translate([0, 0, -24]) cylinder(h = 14, r = 8, $fn = 6);
    }
    // pad retaining pin + spring plate across the window
    rotate([0, 0, 0]) translate([cm_r + cm_out - 4, 0, 0]) rotate([0, 0, 0]) cube([3, 60, cm_gap + 8], center = true);
  }
}
module brake_pads() {
  a = (cm_arc - 30) / cm_r * 180 / PI;
  rotate([0, 0, 90 - cm_angle - a / 2]) for (s = [-1, 1]) {
    // friction material against the disc face, steel backing plate behind it (toward the pistons)
    translate([0, 0, s > 0 ? cm_disc_th / 2 : -cm_disc_th / 2 - 12]) rotate_extrude(angle = a, $fn = 96) translate([cm_r - cm_in + 6, 0]) square([cm_in - 8, 12]);
    translate([0, 0, s > 0 ? cm_disc_th / 2 + 12 : -cm_disc_th / 2 - 17]) rotate_extrude(angle = a + 3, $fn = 96) translate([cm_r - cm_in + 3, 0]) square([cm_in + 4, 5]);
  }
}

// ---------- centre-lock wheel hub: flange (face at z = 0), bearing body inboard, threaded spindle and six
// drive pins outboard (the bell and the wheel slide over the pins; the nut runs on the spindle) ----------
clh_r = 72;             // flange radius
clh_spindle_r = 39;
clh_spindle_len = 92;   // spindle length outboard of the flange face
clh_pin_r = 55;         // drive-pin circle radius
module centrelock_hub() {
  translate([0, 0, -12]) cylinder(h = 12, r = clh_r);
  translate([0, 0, -62]) cylinder(h = 50, r = clh_r * 0.72);
  cylinder(h = clh_spindle_len - 6, r = clh_spindle_r);
  translate([0, 0, clh_spindle_len - 6]) cylinder(h = 6, r1 = clh_spindle_r, r2 = clh_spindle_r - 4);
  // thread crests
  for (k = [0 : 7]) translate([0, 0, clh_spindle_len - 52 + k * 5.5]) cylinder(h = 2, r = clh_spindle_r + 1.2);
  for (i = [0 : 5]) rotate([0, 0, i * 60 + 30]) translate([clh_pin_r, 0, 0]) { cylinder(h = 54, r = 5.5, $fn = 16); translate([0, 0, 54]) cylinder(h = 3, r1 = 5.5, r2 = 4, $fn = 16); }
}

// =====================================================================================
// FORKED V-SPOKE WHEEL (opt-in; first used on the Aston Martin DB12 S "Evolution" 21 in wheel): vf_arms hub arms, each a
// solid web that forks into two tapered spokes, so 2 * vf_arms spokes reach the rim. Each spoke is wide at the rim and
// narrows to its root at the fork; its face is drafted and the edges carry machined (diamond-cut) chamfers.
// Axis = local Z, outer face toward +Z, origin on the wheel centre plane. The barrel is rim_ysplit's (ys_layer 0).
// vf_layer 1 = cast body (hub, arm webs, spokes, lug bolts), painted / gloss black;
// vf_layer 2 = machined faces: both edge chamfers of every spoke and the band where it meets the rim.
// =====================================================================================
vf_r = 266.7;           // bead-seat radius (21 in)
vf_arms = 5;            // hub arms (lug count)
vf_fork_deg = 18;       // spoke angle either side of its arm at the fork
vf_rim_deg = 10.5;      // spoke half-width at the rim (deg)
vf_root_w = 12;         // spoke width at the fork (mm): the machined edges nearly meet there
vf_fork = 0.44;         // fork radius / vf_r
vf_hub = 0.17;          // hub radius / vf_r
vf_web_w = [50, 96];    // arm web width at the hub, at the fork
vf_et = 40;             // mounting face from the centre plane (outboard +)
vf_hub_len = 34;        // hub boss outboard of the mounting face
vf_face = 108;          // spoke face z at the rim
vf_depth = [40, 22];    // spoke depth (axial) at the fork, at the rim
vf_lug_r = 0.30;        // lug circle radius / vf_r
vf_lug = [11, 18];      // lug bolt head radius, height
vf_cut = 12;            // machined chamfer width (mm)
vf_pocket = 14;         // closed pockets between the arm webs: back plate this far below the web faces
vf_layer = 1;

function vf_zf(r) = let(r0 = vf_hub * vf_r, t = max(0, min(1, (r - r0) / (vf_r - r0)))) vf_face - (vf_face - (vf_et + vf_hub_len)) * pow(1 - t, 1.5);
function vf_dep(r) = let(r0 = vf_fork * vf_r, t = max(0, min(1, (r - r0) / (vf_r - r0)))) vf_depth[0] + (vf_depth[1] - vf_depth[0]) * t;
// one radial slice at radius r, centre angle a (deg), width w (mm): drafted spoke section with face chamfers
module vf_slice(r, a, w, d) {
  zf = vf_zf(r); c = min(vf_cut, w / 3);
  rotate([0, 0, a]) translate([r, 0, 0]) hull() {
    translate([0, -w / 2 + c, zf - 0.6]) cube([0.6, w - 2 * c, 0.6]);
    translate([0, -w / 2, zf - c]) cube([0.6, w, 0.6]);
    translate([0, -w * 0.4, zf - d]) cube([0.6, w * 0.8, 0.6]);
  }
}
// machined chamfer strip on one edge (s = -1 / +1) of the slice, 0.4 mm proud of the cast chamfer
module vf_edge(r, a, w, s) {
  zf = vf_zf(r); c = min(vf_cut, w / 3);
  rotate([0, 0, a]) translate([r, 0, 0]) hull() {
    translate([0, s * (w / 2 - c) - (s > 0 ? 0.6 : 0), zf - 0.2]) cube([0.6, 0.6, 0.6]);
    translate([0, s * (w / 2 + 0.4) - (s > 0 ? 0.6 : 0), zf - c - 0.4]) cube([0.6, 0.6, 0.6]);
  }
}
function vf_spoke_at(t, s) = let(r0 = vf_fork * vf_r - 6, r1 = vf_r - 5, r = r0 + (r1 - r0) * t,
  w = vf_root_w + (2 * r1 * sin(vf_rim_deg) - vf_root_w) * pow(t, 1.15)) [r, s * vf_fork_deg, w];
module vf_spokes(machined) {
  n = 8;
  for (s = [-1, 1]) for (k = [0 : n - 1]) {
    p0 = vf_spoke_at(k / n, s); p1 = vf_spoke_at((k + 1) / n, s);
    if (!machined) hull() { vf_slice(p0[0], p0[1], p0[2], vf_dep(p0[0])); vf_slice(p1[0], p1[1], p1[2], vf_dep(p1[0])); }
    else for (e = [-1, 1]) hull() { vf_edge(p0[0], p0[1], p0[2], e); vf_edge(p1[0], p1[1], p1[2], e); }
  }
  // machined band across the spoke end, just inside the rim flange
  if (machined) for (s = [-1, 1]) { p = vf_spoke_at(1, s); q = vf_spoke_at(0.93, s);
    hull() { rotate([0, 0, p[1]]) translate([p[0] - 1, -p[2] / 2, vf_zf(p[0]) - 0.2]) cube([1, p[2], 0.8]);
             rotate([0, 0, q[1]]) translate([q[0], -q[2] / 2, vf_zf(q[0]) - 0.2]) cube([1, q[2], 0.8]); } }
}
// arm web: hub -> fork, trapezoid in plan, face following vf_zf, recessed 6 mm below the spoke faces
module vf_web() {
  r0 = vf_hub * vf_r - 8; r1 = vf_fork * vf_r + 4; n = 4;
  for (k = [0 : n - 1]) hull() for (t = [k / n, (k + 1) / n]) {
    r = r0 + (r1 - r0) * t; w = vf_web_w[0] + (vf_web_w[1] - vf_web_w[0]) * t;
    translate([r, -w / 2, vf_et]) cube([0.6, w, vf_zf(r) - 4 - vf_et]);
  }
}
module rim_vfork() {
  if (vf_layer == 1) {
    difference() {
      union() {
        translate([0, 0, vf_et]) cylinder(h = vf_hub_len, r = vf_hub * vf_r);
        // pocket floor between the arm webs (the pockets are closed, dark recesses, not windows)
        translate([0, 0, vf_et]) cylinder(h = max(2, vf_zf(vf_fork * vf_r) - 4 - vf_pocket - vf_et), r = vf_fork * vf_r + 6);
        for (i = [0 : vf_arms - 1]) rotate([0, 0, i * 360 / vf_arms]) { vf_web(); vf_spokes(false); }
        // ring web under the outer flange that ties the spoke ends into the barrel
        translate([0, 0, vf_face - vf_depth[1]]) difference() { cylinder(h = vf_depth[1] - 2, r = vf_r - 1.5); translate([0, 0, -1]) cylinder(h = vf_depth[1], r = vf_r - 9); }
      }
      translate([0, 0, vf_et - 1]) cylinder(h = vf_hub_len + 2, r = 33);          // centre bore (cap recess)
    }
    for (i = [0 : vf_arms - 1]) rotate([0, 0, i * 360 / vf_arms]) translate([vf_lug_r * vf_r, 0, vf_et + vf_hub_len - 6])
      cylinder(h = vf_lug[1], r = vf_lug[0], $fn = 6);                        // lug bolt heads on the arm roots
  } else {
    for (i = [0 : vf_arms - 1]) rotate([0, 0, i * 360 / vf_arms]) vf_spokes(true);
  }
}
