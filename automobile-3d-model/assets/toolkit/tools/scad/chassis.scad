// Generic parametric chassis / hard-surface parts. Units: mm, spec frame (+X fwd, +Y up, +Z left).
// Every value below is a neutral default; the pipeline overrides each with -D from spec.json.

// ---------- helpers ----------
module tube(a, b, r) { hull() { translate(a) sphere(r); translate(b) sphere(r); } }
module tube_cyl(a, b, r) {
  v = b - a; l = norm(v);
  if (l > 0) translate(a) rotate([0, 0, atan2(v[1], v[0])]) rotate([0, acos(v[2] / l), 0]) cylinder(h = l, r = r);
}

// ---------- battery pack (skateboard enclosure) ----------
bp_min = [-3100, 385, -760];
bp_max = [-300, 520, 760];
bp_chamfer = 40;
bp_ribs = 9;
bp_rib_h = 8;
module battery_pack() {
  s = bp_max - bp_min;
  translate(bp_min) {
    hull() {
      translate([bp_chamfer, 0, bp_chamfer]) cube([s[0] - 2 * bp_chamfer, s[1], s[2] - 2 * bp_chamfer]);
      translate([0, bp_chamfer, 0]) cube([s[0], s[1] - bp_chamfer, s[2]]);
    }
    // stiffening ribs on the underside
    for (i = [1 : bp_ribs]) translate([i * s[0] / (bp_ribs + 1) - 15, -bp_rib_h, 60]) cube([30, bp_rib_h, s[2] - 120]);
    // perimeter mounting flange
    translate([-20, s[1] - 30, -20]) difference() {
      cube([s[0] + 40, 12, s[2] + 40]);
      translate([20, -1, 20]) cube([s[0], 14, s[2]]);
    }
  }
}

// ---------- box beam between two points ----------
bb_from = [0, 0, 0];
bb_to = [1000, 0, 0];
bb_w = 80;
bb_h = 120;
module box_beam() {
  v = bb_to - bb_from; l = norm(v);
  translate(bb_from) rotate([0, 0, atan2(v[1], v[0])]) rotate([0, -asin(v[2] / l), 0])
    translate([0, -bb_h / 2, -bb_w / 2]) hull() {
      translate([0, 6, 0]) cube([l, bb_h - 12, bb_w]);
      translate([0, 0, 6]) cube([l, bb_h, bb_w - 12]);
    }
}

// ---------- A-arm (wishbone) ----------
ca_in_f = [200, 330, 380];
ca_in_r = [-200, 330, 380];
ca_out = [0, 300, 760];
ca_r = 18;
module control_arm() {
  tube(ca_in_f, ca_out, ca_r);
  tube(ca_in_r, ca_out, ca_r);
  hull() { translate(ca_in_f) sphere(ca_r * 0.9); translate(ca_in_r) sphere(ca_r * 0.9); translate((ca_in_f + ca_in_r) / 2 + (ca_out - (ca_in_f + ca_in_r) / 2) * 0.35) sphere(ca_r * 0.9); }
  // bushings and ball joint
  for (p = [ca_in_f, ca_in_r]) translate(p) rotate([0, 90, 0]) cylinder(h = 70, r = ca_r * 1.6, center = true);
  translate(ca_out) sphere(ca_r * 1.5);
}

// ---------- damper with air spring ----------
dm_bottom = [0, 330, 650];
dm_top = [0, 900, 600];
dm_body_r = 32;
dm_bag_r = 75;
module damper() {
  v = dm_top - dm_bottom;
  tube_cyl(dm_bottom, dm_bottom + v * 0.55, dm_body_r);
  tube_cyl(dm_bottom + v * 0.5, dm_top, dm_body_r * 0.4);
  // rolling-lobe air spring
  hull() { translate(dm_bottom + v * 0.62) sphere(dm_bag_r); translate(dm_bottom + v * 0.82) sphere(dm_bag_r * 0.85); }
  translate(dm_top) sphere(dm_body_r * 1.2);
  translate(dm_bottom) sphere(dm_body_r * 1.1);
}

// ---------- electric drive unit ----------
du_center = [0, 433, 300];
du_len = 380;
du_r = 140;
module drive_unit() {
  translate(du_center) {
    // motor can (axis along Z)
    translate([0, 0, -du_len / 2]) cylinder(h = du_len * 0.62, r = du_r);
    // gearbox housing
    hull() {
      translate([0, 0, du_len * 0.1]) cylinder(h = du_len * 0.4, r = du_r * 0.75);
      translate([du_r * 0.6, -du_r * 0.4, du_len * 0.1]) cylinder(h = du_len * 0.4, r = du_r * 0.5);
    }
    // inverter box on top
    translate([-du_r * 0.9, du_r * 0.6, -du_len / 2]) cube([du_r * 1.5, du_r * 0.7, du_len * 0.6]);
    // cooling fins
    for (i = [0 : 7]) translate([0, 0, -du_len / 2 + 20 + i * du_len * 0.07]) cylinder(h = 6, r = du_r + 8);
  }
}

// ---------- vented brake rotor (axis Z, centred at origin) ----------
rt_r = 190;
rt_th = 32;
rt_hub_r = 95;
rt_slots = 6;
module brake_rotor() {
  difference() {
    union() {
      translate([0, 0, -rt_th / 2]) cylinder(h = rt_th, r = rt_r);
      translate([0, 0, -rt_th / 2 - 40]) cylinder(h = 40, r = rt_hub_r);
    }
    translate([0, 0, -rt_th / 2 - 41]) cylinder(h = 30, r = rt_hub_r * 0.55);
    for (i = [0 : rt_slots * 3 - 1]) rotate([0, 0, i * 360 / (rt_slots * 3)])
      translate([rt_r * 0.72, 0, rt_th / 2 - 1.5]) rotate([0, 0, 25]) cube([rt_r * 0.4, 3, 4], center = true);
  }
}

// ---------- caliper (fixed, multi-piston), sits at +Y top of rotor ----------
cp_r = 190;
cp_w = 140;
cp_th = 90;
module caliper() {
  difference() {
    rotate([0, 0, 90 - (cp_w / cp_r) * 180 / 3.14159 / 2])
      rotate_extrude(angle = (cp_w / cp_r) * 180 / 3.14159)
        translate([cp_r - 70, -cp_th / 2]) square([95, cp_th]);
    translate([0, 0, -16]) cylinder(h = 32, r = cp_r + 2);
  }
}

// ---------- multi-spoke wheel rim (axis Z, outer face at +Z) ----------
rim_r = 254;
rim_w = 230;
rim_spokes = 5;
rim_lugs = 6;
rim_lip = 12;
module rim() {
  // barrel
  difference() {
    union() {
      translate([0, 0, -rim_w / 2]) cylinder(h = rim_w, r = rim_r);
      translate([0, 0, rim_w / 2 - rim_lip]) cylinder(h = rim_lip, r = rim_r + 18);
      translate([0, 0, -rim_w / 2]) cylinder(h = rim_lip, r = rim_r + 14);
    }
    translate([0, 0, -rim_w / 2 - 1]) cylinder(h = rim_w + 2, r = rim_r - 14);
  }
  // face: split spokes with triangular windows, recessed hub
  face_z = rim_w / 2 - 40;
  translate([0, 0, face_z]) {
    difference() {
      cylinder(h = 26, r = rim_r - 10);
      // windows between spokes
      for (i = [0 : rim_spokes - 1]) rotate([0, 0, i * 360 / rim_spokes + 180 / rim_spokes])
        hull() {
          translate([rim_r * 0.42, 0, -1]) cylinder(h = 30, r = rim_r * 0.07);
          translate([rim_r * 0.82, rim_r * 0.24, -1]) cylinder(h = 30, r = rim_r * 0.07);
          translate([rim_r * 0.82, -rim_r * 0.24, -1]) cylinder(h = 30, r = rim_r * 0.07);
        }
      // split each spoke with a small slot
      for (i = [0 : rim_spokes - 1]) rotate([0, 0, i * 360 / rim_spokes])
        hull() { translate([rim_r * 0.55, 0, 14]) cylinder(h = 20, r = 7); translate([rim_r * 0.85, 0, 14]) cylinder(h = 20, r = 7); }
      // hub recess and lug holes
      translate([0, 0, 10]) cylinder(h = 30, r = rim_r * 0.28);
    }
    // hub with lugs
    cylinder(h = 14, r = rim_r * 0.3);
    for (i = [0 : rim_lugs - 1]) rotate([0, 0, i * 360 / rim_lugs]) translate([rim_r * 0.19, 0, 10]) cylinder(h = 14, r = 11, $fn = 6);
  }
}

// ---------- steering rack ----------
rk_center = [150, 430, 0];
rk_len = 760;
rk_r = 28;
module steering_rack() {
  translate(rk_center) {
    translate([0, 0, -rk_len / 2]) cylinder(h = rk_len, r = rk_r);
    for (s = [-1, 1]) translate([0, 0, s * rk_len / 2 - (s > 0 ? 60 : 0)]) cylinder(h = 60, r = rk_r * 1.5);
    translate([0, 0, rk_len * 0.15]) rotate([-30, 0, 0]) cylinder(h = 180, r = rk_r * 1.3);
  }
}

// ---------- half shaft with CV joints ----------
hs_from = [0, 433, 380];
hs_to = [0, 433, 760];
hs_r = 16;
module halfshaft() {
  tube_cyl(hs_from, hs_to, hs_r);
  v = hs_to - hs_from;
  for (p = [hs_from + v * 0.08, hs_to - v * 0.1]) hull() { translate(p - v * 0.05) sphere(hs_r * 2.6); translate(p + v * 0.05) sphere(hs_r * 2); }
}

// ---------- double-spoke wheel (axis Z, outer face at +Z), two layers for bicolour finishes ----------
// rds_layer 0 = cast body (barrel, hub, spokes with sides), 1 = machined face caps (spoke tops + lip face).
// Spokes are grouped in pairs (rds_groups x 2), concave: the hub sits rds_dish below the face plane.
rds_r = 266.7;        // bead-seat radius
rds_w = 229;          // rim width
rds_flange = 16;      // flange height above the bead seat
rds_groups = 5;       // number of double spokes
rds_spoke_w = [30, 40];   // spoke width at hub, at rim
rds_gap = [9, 26];        // gap between the two spokes of a pair, at hub, at rim
rds_thick = 30;       // spoke depth (axial)
rds_dish = 48;        // hub recess behind the face plane
rds_hub_r = 82;       // hub boss radius
rds_lugs = 5;
rds_pcd = 112;
rds_face_inset = 22;  // face plane below the outer lip
rds_cap = 1.6;        // machined cap thickness (layer 1)
rds_layer = 0;
rds_face_split = [0, 0]; // dark groove down the middle of each spoke's machined face, at hub / rim (0 = plain face)
module rds_spoke(side, cap) {
  // one spoke of a pair, radial along +X, side = +1/-1 (which side of the pair centreline)
  r0 = rds_hub_r * 0.75; r1 = rds_r - 4;
  zf = rds_w / 2 - rds_face_inset;
  g0 = rds_gap[0] / 2; g1 = rds_gap[1] / 2;
  w0 = rds_spoke_w[0]; w1 = rds_spoke_w[1];
  h = cap ? rds_cap : rds_thick;
  z0 = cap ? zf - rds_dish : zf - rds_dish - rds_thick + 0.01;
  z1 = cap ? zf : zf - rds_thick + 0.01;
  if (cap && rds_face_split[1] > 0) {
    // two machined strips per spoke with a groove between them (M double-spoke 'twin face' look)
    s0 = rds_face_split[0]; s1 = rds_face_split[1];
    for (half = [0, 1]) hull() {
      translate([r0, (side > 0 ? g0 : -g0 - w0) + half * (w0 + s0) / 2, z0]) cube([1, (w0 - s0) / 2, h]);
      translate([r1 - 1, (side > 0 ? g1 : -g1 - w1) + half * (w1 + s1) / 2, z1]) cube([1, (w1 - s1) / 2, h]);
    }
  } else hull() {
    translate([r0, side > 0 ? g0 : -g0 - w0, z0]) cube([1, w0, h]);
    translate([r1 - 1, side > 0 ? g1 : -g1 - w1, z1]) cube([1, w1, h]);
  }
}
module rim_double_spoke() {
  zf = rds_w / 2 - rds_face_inset;
  if (rds_layer == 0) {
    // barrel with bead seats and flanges
    difference() {
      union() {
        translate([0, 0, -rds_w / 2]) cylinder(h = rds_w, r = rds_r);
        translate([0, 0, rds_w / 2 - 14]) cylinder(h = 14, r = rds_r + rds_flange);
        translate([0, 0, -rds_w / 2]) cylinder(h = 12, r = rds_r + rds_flange - 3);
      }
      translate([0, 0, -rds_w / 2 - 1]) cylinder(h = rds_w + 2, r = rds_r - 12);
      // lip face is a separate machined cap (layer 1)
      translate([0, 0, rds_w / 2 - rds_cap]) difference() { cylinder(h = rds_cap + 1, r = rds_r + rds_flange + 1); translate([0, 0, -1]) cylinder(h = rds_cap + 3, r = rds_r - 2); }
    }
    // spokes (body), each pair at i * 360 / groups
    for (i = [0 : rds_groups - 1]) rotate([0, 0, i * 360 / rds_groups]) for (s = [-1, 1]) rds_spoke(s, false);
    // hub boss with lug pockets and a centre-cap seat
    translate([0, 0, zf - rds_dish - rds_thick]) difference() {
      cylinder(h = rds_thick + 6, r = rds_hub_r);
      for (i = [0 : rds_lugs - 1]) rotate([0, 0, i * 360 / rds_lugs + 36]) translate([rds_pcd / 2, 0, rds_thick - 12]) cylinder(h = 20, r = 13);
      translate([0, 0, rds_thick - 4]) cylinder(h = 12, r = 34);
    }
    for (i = [0 : rds_lugs - 1]) rotate([0, 0, i * 360 / rds_lugs + 36]) translate([rds_pcd / 2, 0, zf - rds_dish - 8]) cylinder(h = 14, r = 9.5, $fn = 6);
  } else {
    // machined caps: spoke tops and the outer lip face
    for (i = [0 : rds_groups - 1]) rotate([0, 0, i * 360 / rds_groups]) for (s = [-1, 1]) rds_spoke(s, true);
    translate([0, 0, rds_w / 2 - rds_cap]) difference() { cylinder(h = rds_cap, r = rds_r + rds_flange); translate([0, 0, -1]) cylinder(h = rds_cap + 2, r = rds_r - 2); }
  }
}

// ---------- turbine multi-spoke wheel (axis Z, outer face at +Z), two layers for bicolour finishes ----------
// tw_layer 0 = cast body (barrel, flange, hub boss, tw_n radial spokes standing proud), 1 = face panels between
// the spokes over the outer annulus (tw_panel radius fractions), each with a hexagonal window (bicolour face).
// The face is concave: the hub sits tw_dish below the face plane.
tw_r = 292;
tw_w = 254;
tw_flange = 18;
tw_n = 10;
tw_spoke_w = [26, 40];
tw_thick = 30;
tw_dish = 44;
tw_hub_r = 98;
tw_lugs = 5;
tw_pcd = 112;
tw_face_inset = 20;
tw_panel = [0.5, 0.95];
tw_panel_gap = 6;
tw_win = [0.6, 0.86];
tw_win_w = 0.5;
tw_back_web = 1;     // 1 = dark web behind the face panels (default); 0 = open, brake disc/calliper visible through the windows
tw_layer = 0;
function tw_zf() = tw_w / 2 - tw_face_inset;
function tw_z(r) = tw_zf() - tw_dish * max(0, 1 - (r - tw_hub_r) / (tw_r - tw_hub_r));
function tw_sector(r0, r1, a) = concat([for (i = [0 : 8]) let(t = -a + 2 * a * i / 8) [r0 * cos(t), r0 * sin(t)]], [for (i = [8 : -1 : 0]) let(t = -a + 2 * a * i / 8) [r1 * cos(t), r1 * sin(t)]]);
module tw_spoke() {
  r0 = tw_hub_r * 0.8; r1 = tw_r - 4;
  hull() {
    translate([r0, -tw_spoke_w[0] / 2, tw_z(r0) - tw_thick + 4]) cube([2, tw_spoke_w[0], tw_thick]);
    translate([(r0 + r1) / 2, -(tw_spoke_w[0] + tw_spoke_w[1]) / 4, tw_z((r0 + r1) / 2) - tw_thick + 4]) cube([2, (tw_spoke_w[0] + tw_spoke_w[1]) / 2, tw_thick]);
    translate([r1 - 2, -tw_spoke_w[1] / 2, tw_z(r1) - tw_thick + 3]) cube([2, tw_spoke_w[1], tw_thick]);
  }
}
module tw_panel_piece() {
  r0 = tw_r * tw_panel[0]; r1 = tw_r * tw_panel[1];
  a1 = 180 / tw_n - asin((tw_spoke_w[1] / 2 + tw_panel_gap) / r1);
  a0 = 180 / tw_n - asin((tw_spoke_w[0] / 2 + tw_panel_gap) / r0);
  difference() {
    hull() {
      translate([0, 0, tw_z(r0) - 9]) linear_extrude(9) polygon(tw_sector(r0, r0 + 6, a0));
      translate([0, 0, tw_z(r1) - 9]) linear_extrude(9) polygon(tw_sector(r1 - 6, r1, a1));
    }
    rm = tw_r * (tw_win[0] + tw_win[1]) / 2;
    translate([rm, 0, -tw_w]) scale([tw_r * (tw_win[1] - tw_win[0]) / 2, tw_win_w * rm * sin(a1), 1]) cylinder(h = 2 * tw_w, r = 1, $fn = 6);
  }
}
module rim_turbine() {
  zf = tw_zf();
  if (tw_layer == 0) {
    difference() {
      union() {
        translate([0, 0, -tw_w / 2]) cylinder(h = tw_w, r = tw_r);
        translate([0, 0, tw_w / 2 - 16]) cylinder(h = 16, r = tw_r + tw_flange);
        translate([0, 0, -tw_w / 2]) cylinder(h = 12, r = tw_r + tw_flange - 3);
      }
      translate([0, 0, -tw_w / 2 - 1]) cylinder(h = tw_w + 2, r = tw_r - 12);
    }
    for (i = [0 : tw_n - 1]) rotate([0, 0, i * 360 / tw_n]) tw_spoke();
    // dark back web behind the panels (reads as depth through the windows)
    if (tw_back_web) translate([0, 0, tw_z(tw_r * 0.7) - tw_thick - 30]) difference() { cylinder(h = 6, r = tw_r - 10); translate([0, 0, -1]) cylinder(h = 8, r = tw_r * 0.45); }
    translate([0, 0, tw_z(tw_hub_r) - tw_thick]) difference() {
      cylinder(h = tw_thick + 6, r = tw_hub_r);
      for (i = [0 : tw_lugs - 1]) rotate([0, 0, i * 360 / tw_lugs + 36]) translate([tw_pcd / 2, 0, tw_thick - 12]) cylinder(h = 20, r = 13);
      translate([0, 0, tw_thick - 4]) cylinder(h = 12, r = 40);
    }
    for (i = [0 : tw_lugs - 1]) rotate([0, 0, i * 360 / tw_lugs + 36]) translate([tw_pcd / 2, 0, tw_z(tw_hub_r) - 10]) cylinder(h = 14, r = 9.5, $fn = 6);
  } else {
    for (i = [0 : tw_n - 1]) rotate([0, 0, (i + 0.5) * 360 / tw_n]) tw_panel_piece();
  }
}
