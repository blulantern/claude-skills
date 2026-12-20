// Generic parametric powertrain, driveline, exhaust and cooling parts.
// Units: mm. Each module is authored in a LOCAL frame (+X forward, +Y up, +Z vehicle-left, same
// handedness as the spec frame) and placed by the part's `transform`. Every value below is a neutral
// default; the pipeline overrides each with -D from spec.json. No vehicle numbers live here.

// ---------- helpers ----------
module pt_tube(a, b, r) { hull() { translate(a) sphere(r); translate(b) sphere(r); } }
module pt_cyl(a, b, r1, r2 = -1) {
  v = b - a; l = norm(v); rr2 = r2 < 0 ? r1 : r2;
  if (l > 0) translate(a) rotate([0, 0, atan2(v[1], v[0])]) rotate([0, acos(v[2] / l), 0]) cylinder(h = l, r1 = r1, r2 = rr2);
}
// polyline tube through points (smooth joints)
module pt_path(pts, r) { for (i = [0 : len(pts) - 2]) pt_tube(pts[i], pts[i + 1], r); }
module rbox(size, r) { // rounded box centred at origin
  r2 = min(r, min(size) / 2 - 0.01);
  hull() for (x = [-1, 1], y = [-1, 1], z = [-1, 1]) translate([x * (size[0] / 2 - r2), y * (size[1] / 2 - r2), z * (size[2] / 2 - r2)]) sphere(r2, $fn = 12);
}
module chbox(size, c) { // chamfered box centred at origin (cheap)
  hull() { cube([size[0] - 2 * c, size[1], size[2] - 2 * c], center = true); cube([size[0], size[1] - 2 * c, size[2] - 2 * c], center = true); cube([size[0] - 2 * c, size[1] - 2 * c, size[2]], center = true); }
}

// =====================================================================================
// INLINE ENGINE (longitudinal). Local origin: crankshaft axis at the rear face of the block
// (flywheel flange), +X toward the front of the engine. Y = 0 on the crank axis.
// =====================================================================================
eng_n = 6;              // cylinders
eng_pitch = 99;         // bore spacing
eng_bore = 83;
eng_deck_h = 225;       // crank axis to deck
eng_skirt = 75;         // block skirt below crank axis
eng_w = 250;            // block width at deck
eng_skirt_w = 330;      // block width at skirt (main bearing girdle)
eng_end = 40;           // block end walls beyond first/last bore
eng_tilt = 0;           // block lean about X (deg, + leans toward +Z)
eng_mount_z = 200;      // engine mount boss offset from centreline
eng_mount_x = 0.35;     // engine mount position along block (fraction from rear)

function eng_len() = eng_n * eng_pitch + 2 * eng_end;

module engine_block() {
  L = eng_len();
  rotate([eng_tilt, 0, 0]) {
    // crankcase / skirt (tapers from deck to girdle)
    hull() {
      translate([L / 2, eng_deck_h - 20, 0]) cube([L, 40, eng_w], center = true);
      translate([L / 2, -eng_skirt + 15, 0]) cube([L - 20, 30, eng_skirt_w], center = true);
    }
    // cylinder barrels expressed on both flanks (siamesed bulges)
    for (i = [0 : eng_n - 1]) for (s = [-1, 1])
      translate([eng_end + eng_pitch * (i + 0.5), eng_deck_h * 0.58, s * (eng_w / 2 - 22)])
        scale([1, 1, 0.42]) rotate([90, 0, 0]) cylinder(h = eng_deck_h * 0.62, r = eng_bore / 2 + 14, center = true);
    // vertical stiffening ribs on the flanks
    for (i = [0 : eng_n]) for (s = [-1, 1])
      translate([eng_end + eng_pitch * i, eng_deck_h * 0.25, s * (eng_skirt_w / 2 - 12)]) cube([9, eng_deck_h * 0.7, 26], center = true);
    // main-bearing girdle bolts row
    for (i = [0 : eng_n]) for (s = [-1, 1])
      translate([eng_end + eng_pitch * i, -eng_skirt + 6, s * (eng_skirt_w / 2 - 28)]) rotate([90, 0, 0]) cylinder(h = 12, r = 9, $fn = 6, center = true);
    // rear flange to the transmission (bellhousing face)
    translate([4, eng_deck_h * 0.3, 0]) rotate([0, 90, 0]) cylinder(h = 8, r = eng_skirt_w * 0.62, center = true);
    // engine mount bosses
    for (s = [-1, 1]) translate([L * eng_mount_x, eng_deck_h * 0.35, s * eng_mount_z]) chbox([90, 80, 60], 10);
    // oil filter / cooler module on the left flank
    translate([L * 0.62, eng_deck_h * 0.5, eng_w / 2 + 40]) { rotate([0, 0, 0]) cylinder(h = 120, r = 38, center = true); translate([0, -30, -20]) rbox([110, 70, 50], 10); }
  }
}

// ---------- cylinder head (sits on the deck) ----------
hd_h = 150;
hd_w = 280;
hd_ports = 1;  // draw port flanges
module cylinder_head() {
  L = eng_len();
  translate([0, eng_deck_h, 0]) rotate([eng_tilt, 0, 0]) {
    hull() {
      translate([L / 2, 8, 0]) cube([L - 4, 16, hd_w], center = true);
      translate([L / 2, hd_h - 14, 0]) cube([L - 24, 28, hd_w - 46], center = true);
    }
    if (hd_ports == 1) for (i = [0 : eng_n - 1]) for (s = [-1, 1])
      translate([eng_end + eng_pitch * (i + 0.5), hd_h * 0.45, s * (hd_w / 2 + 6)]) chbox([eng_pitch * 0.62, 46, 16], 4);
    // cam-chain cover at the rear (MB inline engines drive cams at the flywheel end)
    translate([-6, hd_h * 0.4, 0]) chbox([14, hd_h * 0.9, hd_w * 0.85], 5);
  }
}

// ---------- cam cover with coil packs ----------
cc_h = 70;
cc_coils = 1;
module cam_cover() {
  L = eng_len();
  translate([0, eng_deck_h + hd_h, 0]) rotate([eng_tilt, 0, 0]) {
    hull() {
      translate([L / 2, 6, 0]) cube([L - 26, 12, hd_w - 50], center = true);
      translate([L / 2, cc_h - 12, 0]) scale([1, 1, 1]) cube([L - 70, 24, hd_w - 120], center = true);
    }
    // longitudinal ribs
    for (s = [-1, 1]) translate([L / 2, cc_h - 6, s * (hd_w / 2 - 75)]) cube([L - 90, 10, 8], center = true);
    // coil packs with connectors
    if (cc_coils == 1) for (i = [0 : eng_n - 1]) translate([eng_end + eng_pitch * (i + 0.5), cc_h, 0]) {
      rbox([44, 26, 70], 6);
      translate([0, 10, 32]) rbox([24, 18, 22], 4);
    }
    // oil filler cap
    translate([L * 0.82, cc_h + 6, -hd_w / 2 + 85]) cylinder(h = 24, r = 26);
  }
}

// ---------- engine top cover (styled plastic) ----------
ec_len = 520;
ec_w = 300;
ec_h = 45;
module engine_cover() {
  difference() {
    hull() {
      translate([0, 0, 0]) cube([ec_len, 6, ec_w], center = true);
      translate([0, ec_h - 10, 0]) scale([1, 1, 1]) rbox([ec_len - 60, 20, ec_w - 70], 9);
    }
    // two shallow fluted grooves
    for (s = [-1, 1]) translate([0, ec_h - 2, s * ec_w * 0.18]) cube([ec_len * 0.75, 10, 14], center = true);
  }
}

// ---------- oil sump (with a pass-through for the front axle shaft on 4MATIC) ----------
sp_len = 520;
sp_depth = 150;
sp_w = 300;
sp_shaft_x = 420;     // x of the front-axle shaft tunnel
sp_shaft_y = -60;
sp_shaft_r = 45;
module oil_sump() {
  translate([0, -eng_skirt, 0]) difference() {
    union() {
      // upper tray
      translate([sp_len / 2, -20, 0]) chbox([sp_len, 40, sp_w], 8);
      // deep well toward the rear (clear of the front axle drive)
      hull() {
        translate([sp_len * 0.32, -30, 0]) chbox([sp_len * 0.6, 20, sp_w - 20], 8);
        translate([sp_len * 0.3, -sp_depth + 10, 0]) chbox([sp_len * 0.5, 20, sp_w - 70], 8);
      }
      // cooling fins on the well
      for (i = [0 : 7]) translate([sp_len * 0.1 + i * sp_len * 0.055, -sp_depth * 0.6, 0]) cube([5, sp_depth * 0.6, sp_w - 60], center = true);
      // drain plug
      translate([sp_len * 0.3, -sp_depth, sp_w * 0.25]) rotate([90, 0, 0]) cylinder(h = 12, r = 12, $fn = 6);
    }
    translate([sp_shaft_x, sp_shaft_y, 0]) cylinder(h = sp_w + 40, r = sp_shaft_r, center = true);
  }
}

// ---------- intake: plenum log + curved runners + throttle body (on the +Z side by default) ----------
in_side = 1;           // +1 = vehicle left, -1 = right
in_plenum_r = 55;
in_runner_r = 24;
in_plenum_off = 170;   // plenum offset from the head flank
in_plenum_y = 160;     // plenum height above the deck
module intake_manifold() {
  L = eng_len();
  s = in_side;
  py = eng_deck_h + in_plenum_y;
  pz = s * (hd_w / 2 + in_plenum_off);
  // plenum
  pt_cyl([eng_end - 10, py, pz], [L - eng_end + 30, py, pz], in_plenum_r);
  // runners: from the plenum, loop over and into the head port
  for (i = [0 : eng_n - 1]) {
    x = eng_end + eng_pitch * (i + 0.5);
    port = [x, eng_deck_h + hd_h * 0.45, s * (hd_w / 2 + 10)];
    mid = [x, py + in_plenum_r * 0.9, s * (hd_w / 2 + in_plenum_off * 0.45)];
    pt_path([[x, py, pz], mid, port], in_runner_r);
  }
  // throttle body + inlet elbow at the front
  translate([L - eng_end + 40, py, pz]) rotate([0, 90, 0]) { cylinder(h = 50, r = in_plenum_r * 0.85); translate([0, 0, 50]) cylinder(h = 20, r = in_plenum_r * 0.95); }
  // charge-air cooler box under the plenum (indirect intercooling)
  translate([L / 2, py - in_plenum_r - 45, pz - s * 10]) rbox([L * 0.55, 70, 110], 10);
}

// ---------- exhaust manifold + twin-scroll turbo (on the -Z side by default) ----------
ex_side = -1;
ex_primary_r = 21;
ex_turbo_x = 0.45;       // fraction of engine length (from rear)
ex_turbo_off = 190;
ex_turbo_y = 60;         // turbo centre height above the deck
ex_turbine_r = 85;
ex_comp_r = 70;
module exhaust_manifold_turbo() {
  L = eng_len();
  s = ex_side;
  tc = [L * ex_turbo_x, eng_deck_h + ex_turbo_y, s * (hd_w / 2 + ex_turbo_off)];
  for (i = [0 : eng_n - 1]) {
    x = eng_end + eng_pitch * (i + 0.5);
    port = [x, eng_deck_h + hd_h * 0.45, s * (hd_w / 2 + 8)];
    out = [x, port[1] - 10, s * (hd_w / 2 + 60)];
    pt_path([port, out, [tc[0] + (i < eng_n / 2 ? -1 : 1) * 30, tc[1] + 30, tc[2] - s * 60]], ex_primary_r);
  }
  translate(tc) {
    // turbine scroll (snail) axis along X
    rotate([0, 90, 0]) { rotate_extrude($fn = 40) translate([ex_turbine_r * 0.55, 0]) circle(r = ex_turbine_r * 0.45); cylinder(h = 60, r = ex_turbine_r * 0.5, center = true); }
    // centre housing + compressor
    translate([70, 0, 0]) rotate([0, 90, 0]) cylinder(h = 50, r = 40, center = true);
    translate([125, 0, 0]) rotate([0, 90, 0]) { rotate_extrude($fn = 40) translate([ex_comp_r * 0.6, 0]) circle(r = ex_comp_r * 0.4); translate([0, 0, 25]) cylinder(h = 50, r = ex_comp_r * 0.45); }
    // turbine outlet / downpipe flange (points down)
    translate([-40, -60, 0]) rotate([90, 0, 0]) cylinder(h = 40, r = 40);
  }
  // heat shield over the manifold
  translate([L / 2, eng_deck_h + hd_h * 0.8, s * (hd_w / 2 + 70)]) rotate([s * 20, 0, 0]) chbox([L * 0.75, 4, 120], 1.5);
}

// ---------- electric auxiliary compressor (cylinder with motor can) ----------
eac_r = 60;
eac_len = 200;
module e_aux_compressor() {
  rotate([0, 90, 0]) { cylinder(h = eac_len * 0.55, r = eac_r); translate([0, 0, eac_len * 0.55]) cylinder(h = eac_len * 0.45, r = eac_r * 0.8); translate([0, 0, -30]) cylinder(h = 30, r1 = eac_r * 0.5, r2 = eac_r * 0.8); }
  for (i = [0 : 9]) rotate([i * 36, 0, 0]) translate([eac_len * 0.3, eac_r, 0]) cube([eac_len * 0.4, 8, 4], center = true);
}

// =====================================================================================
// TRANSMISSION + 4WD TRANSFER (local origin: input flange centre, +X toward the engine, i.e. the
// case extends toward -X). Y = 0 on the input axis.
// =====================================================================================
tx_bell_r = 210;       // bellhousing radius at the engine face
tx_bell_len = 140;
tx_isg_len = 70;       // integrated starter-generator housing between engine and gearbox
tx_case_r = 135;
tx_case_len = 520;
tx_tail_r = 70;
tx_tail_len = 150;
tx_pan_h = 70;
module transmission() {
  rotate([0, -90, 0]) {
    // ISG ring (starter-generator) at the engine face
    translate([0, 0, 0]) cylinder(h = tx_isg_len, r = tx_bell_r);
    for (i = [0 : 15]) rotate([0, 0, i * 22.5]) translate([tx_bell_r - 2, 0, tx_isg_len / 2]) cube([8, 10, tx_isg_len - 10], center = true);
    // bellhousing cone
    translate([0, 0, tx_isg_len]) cylinder(h = tx_bell_len, r1 = tx_bell_r * 0.95, r2 = tx_case_r * 1.05);
    // main case with longitudinal ribs
    translate([0, 0, tx_isg_len + tx_bell_len]) {
      cylinder(h = tx_case_len, r1 = tx_case_r, r2 = tx_case_r * 0.78);
      for (a = [30, 150, 210, 330]) rotate([0, 0, a]) translate([tx_case_r * 0.92, 0, tx_case_len * 0.45]) cube([16, 12, tx_case_len * 0.85], center = true);
    }
    // tail housing and output flange
    translate([0, 0, tx_isg_len + tx_bell_len + tx_case_len]) { cylinder(h = tx_tail_len, r1 = tx_case_r * 0.62, r2 = tx_tail_r); translate([0, 0, tx_tail_len]) cylinder(h = 14, r = tx_tail_r * 1.15); }
  }
  // oil pan + valve body under the case
  translate([-(tx_isg_len + tx_bell_len + tx_case_len * 0.45), -tx_case_r - tx_pan_h / 2 + 18, 0]) chbox([tx_case_len * 0.7, tx_pan_h, tx_case_r * 1.5], 10);
  // gearbox mount pad on the tail
  translate([-(tx_isg_len + tx_bell_len + tx_case_len + tx_tail_len * 0.5), tx_tail_r * 0.6, 0]) chbox([90, 40, 200], 8);
}

// transfer case: side-mounted chain case bolted to the gearbox, front output forward (+X) on the
// right side (-Z) by default.
tc_len = 260;
tc_drop = 0;
tc_side = -1;
tc_off = 160;
tc_out_r = 45;
module transfer_case() {
  s = tc_side;
  hull() {
    translate([0, 0, 0]) rotate([0, 90, 0]) cylinder(h = tc_len * 0.5, r = 95, center = true);
    translate([0, tc_drop, s * tc_off]) rotate([0, 90, 0]) cylinder(h = tc_len * 0.7, r = 72, center = true);
  }
  // front output flange
  translate([tc_len * 0.35, tc_drop, s * tc_off]) rotate([0, 90, 0]) { cylinder(h = 50, r = tc_out_r); translate([0, 0, 50]) cylinder(h = 12, r = tc_out_r * 1.4); }
  // actuator motor
  translate([-tc_len * 0.1, -90, s * tc_off * 0.6]) rotate([90, 0, 0]) cylinder(h = 90, r = 32);
}

// ---------- propeller shaft between two points (with flex discs / joints and optional centre bearing) ----------
ps_a = [0, 0, 0];
ps_b = [-1500, 0, 0];
ps_r = 38;
ps_centre = 0.5;       // centre bearing position (fraction), < 0 for none
ps_disc_r = 70;
module propshaft() {
  v = ps_b - ps_a;
  pt_cyl(ps_a + v * 0.03, ps_b - v * 0.03, ps_r);
  for (p = [ps_a, ps_b]) { pt_cyl(p - v / norm(v) * 9, p + v / norm(v) * 9, ps_disc_r); pt_cyl(p - v / norm(v) * 22, p + v / norm(v) * 22, ps_disc_r * 0.6); }
  if (ps_centre >= 0) {
    c = ps_a + v * ps_centre;
    pt_cyl(c - v / norm(v) * 25, c + v / norm(v) * 25, ps_r * 2.1);
    // carrier bracket
    translate(c + [0, ps_r * 2.2, 0]) cube([30, 30, ps_r * 6], center = true);
    // CV joint after the bearing
    pt_cyl(c + v / norm(v) * 40, c + v / norm(v) * 110, ps_r * 1.7, ps_r * 1.1);
  }
}

// ---------- differential (local origin: axle centre; pinion points +X by default) ----------
df_r = 115;            // ring-gear housing radius
df_w = 190;            // housing width along the axle (Z)
df_nose = 170;         // pinion nose length
df_nose_r = 55;
df_out_r = 40;
df_out_len = 70;
df_fins = 7;
df_dir = 1;            // +1 pinion toward +X (rear diff), -1 toward -X (front diff)
df_ears = 1;
module differential() {
  // ring-gear case
  scale([1, 1, df_w / (2 * df_r)]) sphere(df_r);
  cylinder(h = df_w * 0.95, r = df_r * 0.82, center = true);
  // finned rear cover
  for (i = [0 : df_fins - 1]) translate([-df_dir * df_r * 0.75, -df_r * 0.6 + i * df_r * 1.2 / (df_fins - 1), 0]) cube([30, 6, df_w * 0.7], center = true);
  // pinion nose with companion flange
  rotate([0, df_dir > 0 ? 90 : -90, 0]) { cylinder(h = df_nose, r1 = df_nose_r * 1.3, r2 = df_nose_r); translate([0, 0, df_nose]) cylinder(h = 14, r = df_nose_r * 1.4); }
  // output stubs (flanges for the half shafts)
  for (s = [-1, 1]) translate([0, 0, s * (df_w / 2)]) mirror([0, 0, s < 0 ? 1 : 0]) { cylinder(h = df_out_len, r = df_out_r); translate([0, 0, df_out_len]) cylinder(h = 12, r = df_out_r * 1.5); }
  // mounting ears (rear diff hangs from the subframe on bushes)
  if (df_ears == 1) {
    for (s = [-1, 1]) translate([df_dir * df_r * 0.4, df_r * 0.55, s * df_w * 0.45]) { chbox([60, 40, 50], 6); translate([0, 25, 0]) rotate([0, 0, 0]) cylinder(h = 40, r = 30, center = true); }
    translate([-df_dir * df_r * 0.95, df_r * 0.3, 0]) { chbox([70, 40, 60], 6); translate([-df_dir * 30, 0, 0]) rotate([0, 0, 0]) rotate([90, 0, 0]) cylinder(h = 60, r = 32, center = true); }
  }
}

// =====================================================================================
// EXHAUST components (axis along X unless stated). Pipes use the three.js sweep_tube builder.
// =====================================================================================
cat_len = 320;
cat_r = 70;
cat_neck_r = 32;
module catalyst() { // brick with cones and a heat shield band
  rotate([0, 90, 0]) {
    cylinder(h = cat_len, r = cat_r, center = true);
    for (s = [-1, 1]) translate([0, 0, s * cat_len / 2]) mirror([0, 0, s < 0 ? 1 : 0]) cylinder(h = 70, r1 = cat_r, r2 = cat_neck_r);
    for (s = [-1, 1]) translate([0, 0, s * cat_len * 0.3]) cylinder(h = 10, r = cat_r + 3, center = true);
  }
}

mf_len = 420;          // along X (or across the car if rotated by transform)
mf_w = 300;
mf_h = 150;
mf_seam = 4;
mf_inlets = [[0, 0, 0]];  // pipe stub positions on the -X face (local)
module muffler() {
  // flattened oval canister with rolled seam and end caps
  scale([1, mf_h / mf_w, 1]) rotate([0, 90, 0]) cylinder(h = mf_len, r = mf_w / 2, center = true);
  for (s = [-1, 1]) translate([s * (mf_len / 2 - 4), 0, 0]) scale([1, mf_h / mf_w, 1]) rotate([0, 90, 0]) cylinder(h = 8, r = mf_w / 2 + mf_seam, center = true);
  translate([0, mf_h / 2, 0]) cube([mf_len, mf_seam * 1.5, 10], center = true);
}

tp_r = 45;             // tip outer radius
tp_len = 120;
tp_pair = 0;           // spacing for a twin-tip pair (0 = single)
tp_angle = 0;          // tip cut angle
module tailpipe_tip() {
  for (k = tp_pair > 0 ? [-0.5, 0.5] : [0]) translate([0, 0, k * tp_pair]) rotate([0, -90, 0]) difference() {
    union() { cylinder(h = tp_len, r = tp_r); translate([0, 0, tp_len - 6]) cylinder(h = 6, r = tp_r + 2.5); }
    translate([0, 0, 15]) cylinder(h = tp_len, r = tp_r - 3);
    // inner baffle visible inside the tip
  }
  for (k = tp_pair > 0 ? [-0.5, 0.5] : [0]) translate([-tp_len + 40, 0, k * tp_pair]) rotate([0, -90, 0]) cylinder(h = 10, r = tp_r - 3);
}

// =====================================================================================
// V ENGINE, opt-in (DB12: 4.0 twin-turbo 90 deg V8, hot-vee). Local origin: crank axis at the flywheel flange, +X toward
// the front of the engine, +Y up, +Z left. Banks lean ve_angle / 2 each side of vertical; the left bank is staggered
// ve_stagger forward. ve_layer: 0 block, sump and bellhousing flange; 1 cylinder heads; 2 cam covers; 3 turbochargers and
// exhaust manifolds inside the vee (hot-vee); 4 intake plenums and charge coolers outboard of the heads; 5 front cover,
// accessory drive (pulleys, alternator, belt). Each layer is its own part (material).
ve_n = 4;              // cylinders per bank
ve_pitch = 90;         // bore spacing
ve_bore = 83;
ve_angle = 90;
ve_stagger = 18;       // left bank forward offset (conrods side by side)
ve_deck = 215;         // crank axis to deck along the bank axis
ve_deck_w = 190;       // deck width
ve_skirt = 80;         // crankcase below the crank axis
ve_skirt_w = 400;
ve_end = 36;
ve_head_h = 130;
ve_cover_h = 60;
ve_turbo_r = 70;
ve_sump_depth = 150;
ve_layer = 0;
function ve_len() = ve_n * ve_pitch + ve_stagger + 2 * ve_end;
module ve_bank(s) {   // s = +1 left bank, -1 right; children drawn in a bank frame (x along crank, y along the bank axis)
  translate([s > 0 ? ve_stagger : 0, 0, 0]) rotate([s * ve_angle / 2, 0, 0]) children();
}
module v_engine() {
  L = ve_len();
  if (ve_layer == 0) {
    hull() {   // crankcase between the two decks and the skirt
      for (s = [-1, 1]) ve_bank(s) translate([L / 2 - (s > 0 ? ve_stagger : 0) + ve_stagger / 2, ve_deck - 14, 0]) cube([L - ve_stagger, 28, ve_deck_w], center = true);
      translate([L / 2, -ve_skirt + 15, 0]) cube([L - 10, 30, ve_skirt_w], center = true);
    }
    for (s = [-1, 1]) ve_bank(s) for (i = [0 : ve_n - 1])   // barrel bulges on the outer flanks
      translate([ve_end + ve_pitch * (i + 0.5), ve_deck * 0.55, -s * (ve_deck_w / 2 - 10)]) scale([1, 1, 0.35]) rotate([90, 0, 0]) cylinder(h = ve_deck * 0.6, r = ve_bore / 2 + 12, center = true);
    translate([L / 2, -ve_skirt - ve_sump_depth / 2 + 6, 0]) rbox([L * 0.92, ve_sump_depth, ve_skirt_w * 0.82], 22);   // wet sump
    for (k = [0 : 6]) translate([L * (0.1 + 0.13 * k), -ve_skirt - ve_sump_depth + 4, 0]) cube([8, 10, ve_skirt_w * 0.7], center = true);   // sump ribs
    translate([4, 0, 0]) rotate([0, 90, 0]) cylinder(h = 10, r = ve_skirt_w * 0.62, center = true);   // bellhousing flange
  }
  if (ve_layer == 1) for (s = [-1, 1]) ve_bank(s) translate([0, ve_deck, 0]) hull() {
    translate([L / 2 - ve_stagger / 2, 8, 0]) cube([L - ve_stagger - 6, 16, ve_deck_w + 16], center = true);
    translate([L / 2 - ve_stagger / 2, ve_head_h - 12, 0]) cube([L - ve_stagger - 26, 24, ve_deck_w - 20], center = true);
  }
  if (ve_layer == 2) for (s = [-1, 1]) ve_bank(s) translate([0, ve_deck + ve_head_h, 0]) {
    for (c = [-1, 1]) translate([L / 2 - ve_stagger / 2, ve_cover_h / 2 - 6, c * ve_deck_w * 0.22]) rbox([L - ve_stagger - 40, ve_cover_h, ve_deck_w * 0.4], 16);   // twin cam ridges
    for (i = [0 : ve_n - 1]) translate([ve_end + ve_pitch * (i + 0.5), ve_cover_h - 2, 0]) rbox([40, 24, 34], 6);   // coil packs between the ridges
  }
  if (ve_layer == 3) {   // hot-vee: exhaust manifolds from the inner port faces into two turbos sitting in the valley
    vy = ve_deck * cos(ve_angle / 2) + ve_head_h * 0.6;
    for (s = [-1, 1]) {
      translate([L * 0.55, vy + 40, s * 70]) rotate([0, 90, 0]) { cylinder(h = 90, r = ve_turbo_r, center = true); translate([0, 0, -80]) cylinder(h = 70, r = ve_turbo_r * 0.72, center = true); }   // turbine + compressor
      for (i = [0 : ve_n - 1]) ve_bank(s) pt_tube([ve_end + ve_pitch * (i + 0.5), ve_deck + ve_head_h * 0.5, s * (ve_deck_w / 2 - 4)], [ve_end + ve_pitch * (i + 0.5) + 10, ve_deck + ve_head_h * 0.5 + 30, s * (ve_deck_w / 2 + 34)], 20);
      pt_path([[ve_end + 20, vy + 10, s * 60], [L * 0.55, vy + 20, s * 70]], 24);   // collector into the turbine
      pt_path([[L * 0.45, vy + 30, s * 70], [-60, vy - 40, s * 130], [-160, vy - 160, s * 160]], 30);   // downpipes to the rear
    }
  }
  if (ve_layer == 4) for (s = [-1, 1]) ve_bank(s) translate([0, ve_deck + ve_head_h * 0.45, -s * (ve_deck_w / 2 + 70)]) {
    translate([L / 2, 0, 0]) rbox([L * 0.86, 120, 110], 26);   // plenum + integrated charge cooler
    for (i = [0 : ve_n - 1]) translate([ve_end + ve_pitch * (i + 0.5), -10, s * 50]) rotate([90, 0, 0]) cylinder(h = 70, r = 26, center = true);   // runners to the outer port faces
  }
  if (ve_layer == 5) translate([L, 0, 0]) {   // front cover and the accessory drive
    hull() { translate([4, 80, 0]) cube([12, 330, ve_skirt_w * 0.9], center = true); translate([4, -60, 0]) cube([12, 120, ve_skirt_w * 0.6], center = true); }
    translate([30, -20, 0]) rotate([0, 90, 0]) cylinder(h = 40, r = 95, center = true);                  // crank pulley / damper
    for (q = [[40, 180, 130], [40, 200, -130], [40, 70, 175]]) translate(q) rotate([0, 90, 0]) cylinder(h = 30, r = 48, center = true);   // alternator, AC, idler
    translate([40, 120, 0]) rotate([0, 90, 0]) cylinder(h = 26, r = 60, center = true);                  // water pump
  }
}

// Oval (stadium) tip, opt-in (DB12 quad tips): outer to_w (across, Z) x to_h (Y), face at x = 0, pipe running forward
// (+X) for to_len; a rolled lip at the face (to_lip deep, to_roll proud); to_layer 0 = the tip shell, 1 = the dark baffle
// to_baffle mm inside (seen through the opening).
to_w = 96; to_h = 64; to_wall = 3; to_len = 140; to_lip = 6; to_roll = 1.6; to_baffle = 55; to_layer = 0;
module to_stadium(w, h) { r = h / 2; hull() for (s = [-1, 1]) translate([s * max(0.01, w / 2 - r), 0]) circle(r = r); }
module tailpipe_tip_oval() {
  rotate([0, 90, 0]) { if (to_layer == 0) difference() {
    union() { linear_extrude(to_len) to_stadium(to_w, to_h); linear_extrude(to_lip) offset(r = to_roll) to_stadium(to_w, to_h); }
    translate([0, 0, -1]) linear_extrude(to_len + 2) offset(delta = -to_wall) to_stadium(to_w, to_h);
  } else translate([0, 0, to_baffle]) linear_extrude(4) offset(delta = -to_wall - 0.5) to_stadium(to_w, to_h); }
}

// =====================================================================================
// FUEL TANK (saddle over the driveline tunnel). Local origin: tank centre at the tunnel.
// =====================================================================================
ft_len = 520;          // along X
ft_w = 1150;           // across (Z)
ft_h = 260;
ft_tunnel_w = 220;
ft_tunnel_h = 170;
module fuel_tank() {
  difference() {
    union() {
      for (s = [-1, 1]) translate([0, 0, s * ft_w / 4]) rbox([ft_len, ft_h, ft_w / 2], 40);
      translate([0, ft_h / 2 - 40, 0]) rbox([ft_len * 0.8, 80, ft_w * 0.6], 30);
    }
    translate([0, -ft_h / 2 + ft_tunnel_h / 2 - 2, 0]) rbox([ft_len + 40, ft_tunnel_h, ft_tunnel_w], 30);
  }
  // pump / sender flange and straps
  translate([0, ft_h / 2, ft_w / 4]) cylinder(h = 20, r = 70);
  for (s = [-1, 1]) translate([s * ft_len * 0.25, 0, 0]) difference() { cube([30, ft_h + 8, ft_w + 8], center = true); cube([40, ft_h, ft_w], center = true); }
}

// =====================================================================================
// COOLING (local origin: core centre; core plane is Y-Z, air flows -X)
// =====================================================================================
rad_w = 680;   // across (Z)
rad_h = 420;
rad_d = 32;
rad_tank_w = 45;
rad_fin_pitch = 14;
module radiator_core() {
  // core with louvre lines on the front face
  cube([rad_d, rad_h, rad_w], center = true);
  for (y = [-rad_h / 2 + rad_fin_pitch : rad_fin_pitch : rad_h / 2 - rad_fin_pitch]) translate([rad_d / 2 + 0.6, y, 0]) cube([1.2, 2.2, rad_w - 10], center = true);
  // side tanks
  for (s = [-1, 1]) translate([0, 0, s * (rad_w / 2 + rad_tank_w / 2)]) rbox([rad_d + 18, rad_h + 20, rad_tank_w], 8);
  // hose necks
  translate([0, rad_h / 2 - 60, rad_w / 2 + rad_tank_w]) rotate([0, 0, 0]) cylinder(h = 40, r = 20);
  translate([0, -rad_h / 2 + 60, -rad_w / 2 - rad_tank_w]) mirror([0, 0, 1]) cylinder(h = 40, r = 20);
}

fan_r = 210;
fan_blades = 7;
fan_shroud_d = 60;
module fan_shroud() {
  difference() { rbox([fan_shroud_d, rad_h + 30, rad_w + 30], 10); rotate([0, 90, 0]) cylinder(h = fan_shroud_d + 2, r = fan_r + 8, center = true); }
  // hub + motor
  rotate([0, 90, 0]) { cylinder(h = 70, r = 55, center = true); translate([0, 0, -80]) cylinder(h = 60, r = 70); }
  // swept blades
  for (i = [0 : fan_blades - 1]) rotate([i * 360 / fan_blades, 0, 0]) hull() {
    translate([0, 55, 0]) rotate([0, 0, 0]) cube([8, 2, 60], center = true);
    translate([0, fan_r - 8, 25]) rotate([30, 0, 0]) cube([6, 2, 90], center = true);
  }
  // struts
  for (a = [0, 120, 240]) rotate([a, 0, 0]) translate([-25, fan_r / 2 + 30, 0]) cube([8, fan_r + 20, 10], center = true);
}

// =====================================================================================
// SMALL UNITS
// =====================================================================================
bt_size = [278, 190, 175];   // 12 V AGM battery (L x H x W)
module battery_12v() {
  translate([0, bt_size[1] / 2, 0]) rbox(bt_size, 6);
  for (s = [-1, 1]) translate([s * bt_size[0] * 0.38, bt_size[1] + 10, bt_size[2] * 0.3]) cylinder(h = 20, r = 10);
  translate([0, bt_size[1] + 2, 0]) cube([bt_size[0] * 0.8, 4, bt_size[2] * 0.4], center = true);
}

ab_size = [380, 180, 260];
module air_box() {
  translate([0, ab_size[1] / 2, 0]) {
    rbox(ab_size, 30);
    // clamp line between the two halves
    cube([ab_size[0] + 4, 6, ab_size[2] + 4], center = true);
    for (s = [-1, 1]) translate([s * ab_size[0] * 0.3, 0, ab_size[2] / 2 + 4]) cube([24, 30, 10], center = true);
    // outlet snout
    translate([-ab_size[0] / 2, 30, 0]) rotate([0, -90, 0]) cylinder(h = 90, r1 = 55, r2 = 42);
  }
}

hv_size = [360, 260, 700];   // HVAC module (behind the dash)
module hvac_unit() {
  translate([0, 0, 0]) rbox(hv_size, 30);
  translate([0, hv_size[1] * 0.4, hv_size[2] * 0.3]) rotate([0, 0, 0]) rotate([90, 0, 0]) cylinder(h = 80, r = 110, center = true);
  for (z = [-0.35, 0, 0.35]) translate([hv_size[0] / 2, hv_size[1] / 2 - 20, z * hv_size[2]]) cube([40, 40, 120], center = true);
}

// ---------- 48 V lithium battery (small box with cooling plate) ----------
b48_size = [320, 150, 240];
module battery_48v() {
  translate([0, b48_size[1] / 2, 0]) { rbox(b48_size, 12); translate([0, -b48_size[1] / 2 - 6, 0]) cube([b48_size[0] - 20, 12, b48_size[2] - 20], center = true); }
  translate([b48_size[0] / 2 - 40, b48_size[1] + 8, 0]) rbox([50, 20, 70], 5);
}

// =====================================================================================
// HORIZONTALLY OPPOSED (BOXER) ENGINE, longitudinal. Local origin: crankshaft axis at the flywheel
// face; the engine extends toward -X (the gearbox is at +X). Cylinders lie along +/-Z (bx_side picks
// the bank: +1 = left/+Z, -1 = right). Y = 0 on the crank axis.
// =====================================================================================
bx_n = 3;               // cylinders per bank
bx_bore = 102;
bx_pitch = 118;         // bore spacing within a bank
bx_stagger = 34;        // right bank offset away from the flywheel (side-by-side con-rods)
bx_end = 52;            // crankcase end wall beyond the first bore
bx_deck = 214;          // crank axis to the cylinder deck (along Z)
bx_case_top = 150;      // crankcase above the crank axis
bx_case_bot = 118;      // crankcase below the crank axis (dry sump: shallow)
bx_case_w = 132;        // crankcase half width at the main bearings
bx_hd_h = 108;          // cylinder head height beyond the deck
bx_hd_y = [-100, 112];  // head extent in Y
bx_cc_h = 40;           // cam cover depth
bx_side = 1;
bx_flange_r = 150;      // flywheel-side flange (bellhousing face) radius
function bx_len() = 2 * bx_end + (bx_n - 1) * bx_pitch + bx_stagger + bx_bore;
function bx_cx(i, s) = -(bx_end + bx_bore / 2 + i * bx_pitch + (s > 0 ? 0 : bx_stagger));
function bx_bank_x0(s) = bx_cx(0, s) + bx_bore / 2 + 26;      // bank / head ends
function bx_bank_x1(s) = bx_cx(bx_n - 1, s) - bx_bore / 2 - 26;
// half disc in the Y-Z plane (side s), extruded along -X from x0 by h
module bx_half_disc(x0, h, r, s) {
  translate([x0, 0, 0]) rotate([0, -90, 0]) linear_extrude(height = h) polygon([for (k = [0 : 24]) let(t = k * 180 / 24) [s * r * sin(t), r * cos(t)]]);
}
module boxer_case_half() {
  s = bx_side; L = bx_len();
  hc = bx_case_top + bx_case_bot; yc = (bx_case_top - bx_case_bot) / 2;
  // main-bearing half (split on the crank plane z = 0), rounded
  hull() {
    translate([-L / 2, yc, s * bx_case_w * 0.45]) rbox([L, hc, bx_case_w * 0.9], 20);
    translate([-L / 2, yc, s * bx_case_w * 0.05]) rbox([L + 8, hc + 10, 10], 4);
  }
  // cylinder bank: closed-deck block (hull of the barrels) + barrel bulges
  x0 = bx_bank_x0(s); x1 = bx_bank_x1(s);
  hull() for (i = [0, bx_n - 1]) translate([bx_cx(i, s), 0, s > 0 ? bx_case_w * 0.6 : -bx_deck + 4]) cylinder(h = bx_deck - 4 - bx_case_w * 0.6, r = bx_bore / 2 + 12);
  for (i = [0 : bx_n - 1]) translate([bx_cx(i, s), 0, s > 0 ? bx_case_w * 0.75 : -bx_deck + 10]) scale([1, 1.08, 1]) cylinder(h = bx_deck - 10 - bx_case_w * 0.75, r = bx_bore / 2 + 15);
  // deck flange
  translate([(x0 + x1) / 2, 6, s * (bx_deck - 6)]) rbox([x0 - x1 + 12, bx_hd_y[1] - bx_hd_y[0] - 8, 12], 4);
  // horizontal ribs along the bank (top and bottom)
  for (y = [bx_bore / 2 + 10, -bx_bore / 2 - 10]) translate([(x0 + x1) / 2, y, s * (bx_case_w + bx_deck) / 2]) rbox([x0 - x1 - 10, 8, bx_deck - bx_case_w - 10], 3);
  // main-bearing through-bolt heads (top and bottom rows) and vertical ribs on the case side
  for (k = [0 : bx_n + 1], y = [bx_case_top - 26, -bx_case_bot + 24]) translate([-bx_end * 0.6 - k * (L - bx_end * 1.2) / (bx_n + 1), y, s * (bx_case_w * 0.9)]) rotate([0, 90 * 0, 0]) cylinder(h = 14, r = 10, center = true, $fn = 6);
  for (k = [0 : bx_n]) translate([-bx_end * 0.6 - k * (L - bx_end * 1.2) / bx_n, yc, s * bx_case_w * 0.86]) rbox([10, hc - 30, 16], 3);
  // flywheel-side flange (bellhousing face) and the timing-chain case at the pulley end
  bx_half_disc(0, 14, bx_flange_r, s);
  translate([-L - 10, (bx_case_top - 20 - bx_case_bot) / 2 + 8, s * (bx_deck + bx_hd_h * 0.85) / 2]) rbox([28, bx_case_top + bx_case_bot - 10, bx_deck + bx_hd_h * 0.85], 16);
  // dry-sump scavenge pump housing under the case (left half carries it), oil filter boss (right half)
  if (s > 0) {
    translate([-L * 0.5, -bx_case_bot - 16, 22]) rbox([L * 0.66, 36, 110], 12);
    for (k = [0 : 2]) translate([-L * 0.25 - k * L * 0.18, -bx_case_bot - 34, 22]) cylinder(h = 12, r = 13, center = true, $fn = 16);
  } else {
    translate([-L * 0.28, -bx_case_bot + 10, -bx_case_w - 6]) rotate([0, 0, 0]) rotate([90, 0, 0]) cylinder(h = 26, r = 46, $fn = 32);
  }
}
// cylinder head (one bank): DOHC block, intake ports on top, exhaust ports below
module boxer_head() {
  s = bx_side; x0 = bx_bank_x0(s); x1 = bx_bank_x1(s); hy = bx_hd_y[1] - bx_hd_y[0]; yc = (bx_hd_y[1] + bx_hd_y[0]) / 2;
  translate([(x0 + x1) / 2, yc, s * (bx_deck + bx_hd_h / 2)]) rbox([x0 - x1, hy, bx_hd_h], 14);
  // head gasket line / flange lip at the deck
  translate([(x0 + x1) / 2, yc, s * (bx_deck + 5)]) rbox([x0 - x1 + 8, hy + 8, 10], 3);
  for (i = [0 : bx_n - 1]) {
    // intake port flanges (top) and exhaust port flanges with studs (bottom)
    translate([bx_cx(i, s), bx_hd_y[1] + 6, s * (bx_deck + 52)]) rbox([66, 16, 56], 6);
    translate([bx_cx(i, s), bx_hd_y[0] - 6, s * (bx_deck + 48)]) rbox([60, 14, 50], 6);
    for (dx = [-24, 24]) translate([bx_cx(i, s) + dx, bx_hd_y[0] - 16, s * (bx_deck + 48)]) rotate([90, 0, 0]) cylinder(h = 10, r = 6, $fn = 6);
    // head-bolt bosses
    for (dx = [-bx_bore / 2 - 6, bx_bore / 2 + 6], dy = [bx_hd_y[0] + 12, bx_hd_y[1] - 12]) translate([bx_cx(i, s) + dx, dy, s * (bx_deck + bx_hd_h / 2)]) cylinder(h = bx_hd_h - 8, r = 9, center = true, $fn = 16);
  }
  // coolant outlet on top
  translate([(x0 + x1) / 2 - 40, bx_hd_y[1] + 2, s * (bx_deck + 20)]) rotate([-90, 0, 0]) cylinder(h = 30, r = 16, $fn = 20);
}
// cam cover: twin cam bulges, three coil packs, oil filler (left bank)
module boxer_cam_cover() {
  s = bx_side; x0 = bx_bank_x0(s); x1 = bx_bank_x1(s); z0 = bx_deck + bx_hd_h; yc = (bx_hd_y[1] + bx_hd_y[0]) / 2;
  translate([(x0 + x1) / 2, yc, s * (z0 + 7)]) rbox([x0 - x1 - 6, bx_hd_y[1] - bx_hd_y[0] - 10, 14], 5);
  for (y = [yc + 52, yc - 50]) hull() for (x = [x0 - 24, x1 + 24]) translate([x, y, s * (z0 + 6)]) scale([1, 1, (bx_cc_h - 2) / 34]) sphere(34, $fn = 32);
  // stiffening ribs between the cam bulges
  for (k = [0 : 4]) translate([x0 - 40 - k * (x0 - x1 - 80) / 4, yc, s * (z0 + bx_cc_h * 0.55)]) rbox([8, 46, bx_cc_h * 0.7], 3);
  for (i = [0 : bx_n - 1]) {
    translate([bx_cx(i, s), yc, s * (z0 + bx_cc_h + 6)]) rbox([44, 38, 26], 6);
    translate([bx_cx(i, s) + 16, yc + 22, s * (z0 + bx_cc_h + 10)]) rbox([16, 14, 18], 3);
  }
  if (s > 0) translate([x1 + 50, yc + 50, z0 + bx_cc_h]) cylinder(h = 26, r = 22, $fn = 24);
  // cam phaser covers at the chain end
  for (y = [yc + 52, yc - 50]) translate([x1 + 6, y, s * (z0 + 6)]) rotate([0, -90, 0]) cylinder(h = 20, r = 30, $fn = 28);
}
// intake: central resonance plenum, six runners each with an individual throttle body
in_y = 300;             // plenum centre height above the crank axis
in_len = 470;
in_size = [120, 300];   // plenum height, width
in_r = 26;              // runner radius
module boxer_intake() {
  L = bx_len(); xm = -L / 2;
  translate([xm, in_y, 0]) rbox([in_len, in_size[0], in_size[1]], 36);
  // resonance flap housing + the two inlet necks from the air boxes (top)
  translate([xm, in_y + in_size[0] / 2 - 6, 0]) rbox([in_len * 0.5, 26, 80], 10);
  for (s = [-1, 1]) translate([xm + 60, in_y + in_size[0] / 2 - 10, s * 95]) cylinder(h = 46, r = 48, $fn = 40);
  for (s = [-1, 1], i = [0 : bx_n - 1]) {
    x = bx_cx(i, s); py = bx_hd_y[1] + 14; pz = s * (bx_deck + 52);
    a = [x, py, pz]; b = [x, py + 70, pz]; c = [x, in_y - 40, s * (in_size[1] / 2 - 30)];
    pt_path([a, b, c], in_r);
    // individual throttle body (butterfly housing) and its flange
    translate(a + [0, 22, 0]) rotate([-90, 0, 0]) cylinder(h = 46, r = in_r + 9, $fn = 32);
    translate(a + [0, 18, 0]) rbox([70, 8, 70], 4);
  }
  // throttle shaft + actuator per bank
  for (s = [-1, 1]) {
    xa = bx_cx(0, s) + 30; xb = bx_cx(bx_n - 1, s) - 30; y = bx_hd_y[1] + 14 + 45; z = s * (bx_deck + 52 - in_r - 14);
    pt_cyl([xa, y, z], [xb, y, z], 6);
    translate([xb - 34, y, z]) rbox([60, 56, 56], 8);
  }
  // fuel rails with six injectors
  for (s = [-1, 1]) { y = bx_hd_y[1] + 40; z = s * (bx_deck + 96); pt_cyl([bx_cx(0, s) + 30, y, z], [bx_cx(bx_n - 1, s) - 30, y, z], 10);
    for (i = [0 : bx_n - 1]) pt_cyl([bx_cx(i, s), y, z], [bx_cx(i, s), y - 24, s * (bx_deck + 80)], 7); }
}
// air box (one side): moulded housing with a filter lid seam and an inlet snout rising to the lid grille
ab2_size = [380, 150, 230];
ab2_snout = [150, 70];  // snout opening (X, Z)
ab2_snout_h = 120;
module gt3_airbox() {
  translate([0, ab2_size[1] / 2, 0]) rbox(ab2_size, 34);
  translate([0, ab2_size[1] * 0.55, 0]) cube([ab2_size[0] + 6, 6, ab2_size[2] + 6], center = true);
  for (k = [-1, 0, 1]) translate([k * ab2_size[0] * 0.32, ab2_size[1] * 0.55, ab2_size[2] / 2 + 5]) cube([26, 24, 10], center = true);
  // snout (rearward end, rising)
  hull() {
    translate([-ab2_size[0] * 0.28, ab2_size[1] - 10, 0]) rbox([ab2_snout[0] * 0.9, 20, ab2_snout[1] * 1.6], 10);
    translate([-ab2_size[0] * 0.36, ab2_size[1] + ab2_snout_h, 0]) rbox([ab2_snout[0], 12, ab2_snout[1] * 1.8], 6);
  }
  translate([-ab2_size[0] * 0.36, ab2_size[1] + ab2_snout_h + 4, 0]) difference() { rbox([ab2_snout[0] + 16, 8, ab2_snout[1] * 1.8 + 16], 4); cube([ab2_snout[0] - 4, 20, ab2_snout[1] * 1.8 - 4], center = true); }
}
// ancillaries at the pulley end (X = -bx_len()): crank damper, alternator, water pump, A/C compressor,
// idler + tensioner, poly-V belt
an_alt = [60, 225, 120];     // alternator axis point (x from the pulley end inward, y, z)
an_ac = [70, -40, -175];
an_wp = [0, 20, 0];
module boxer_ancillaries() {
  L = bx_len(); xp = -L - 30;
  P = [[0, 0, 82], [an_alt[1], an_alt[2], 34], [an_wp[1] + 95, an_wp[2] - 120, 30], [an_ac[1], an_ac[2], 50], [130, -95, 28]];
  // pulleys
  for (p = P) translate([xp, p[0], p[1]]) rotate([0, 90, 0]) { cylinder(h = 26, r = p[2], center = true, $fn = 48); cylinder(h = 32, r = p[2] * 0.45, center = true, $fn = 24); }
  translate([xp + 18, 0, 0]) rotate([0, 90, 0]) cylinder(h = 16, r = 90, center = true, $fn = 56);    // torsional damper
  // belt: flat segments wrapping the pulleys (outer tangents approximated)
  B = [0, 1, 4, 2, 3, 0];
  for (k = [0 : len(B) - 2]) { p = P[B[k]]; q = P[B[k + 1]];
    d = [q[0] - p[0], q[1] - p[1]]; l = norm(d); nrm = [d[1] / l, -d[0] / l];
    hull() { translate([xp, p[0] + nrm[0] * p[2], p[1] + nrm[1] * p[2]]) cube([22, 4, 4], center = true); translate([xp, q[0] + nrm[0] * q[2], q[1] + nrm[1] * q[2]]) cube([22, 4, 4], center = true); } }
  // alternator body with vent slots and the A/C compressor
  translate([-L + an_alt[0] - 90, an_alt[1], an_alt[2]]) rotate([0, 90, 0]) { cylinder(h = 150, r = 66, $fn = 40); for (k = [0 : 11]) rotate([0, 0, k * 30]) translate([66, 0, 20]) cube([6, 8, 100]); }
  translate([-L + an_ac[0] - 100, an_ac[1], an_ac[2]]) rotate([0, 90, 0]) { cylinder(h = 170, r = 56, $fn = 40); translate([0, 0, 40]) rbox([60, 140, 50], 8); }
  // water pump housing
  translate([-L - 12, an_wp[1] + 95, an_wp[2] - 120]) rotate([0, 90, 0]) cylinder(h = 30, r = 52, center = true, $fn = 36);
  // oil filter (cartridge housing, right bank, low)
  translate([-L * 0.28, -bx_case_bot - 70, -bx_case_w - 30]) cylinder(h = 90, r = 40, $fn = 36);
}
// dry-sump oil reservoir: tall rounded tank with filler neck, cap, dipstick and lines
ot_size = [170, 330, 160];
module oil_tank() {
  translate([0, ot_size[1] / 2, 0]) rbox(ot_size, 40);
  translate([0, ot_size[1] - 10, 0]) cylinder(h = 70, r = 24, $fn = 28);
  translate([0, ot_size[1] + 60, 0]) cylinder(h = 16, r = 34, $fn = 32);
  for (k = [0 : 1]) translate([ot_size[0] / 2 - 4, 60 + k * 120, 0]) rotate([0, 90, 0]) cylinder(h = 40, r = 13, $fn = 18);
  for (y = [ot_size[1] * 0.3, ot_size[1] * 0.75]) translate([0, y, 0]) cube([ot_size[0] + 6, 14, ot_size[2] + 6], center = true);
}
// engine mount: hydraulic mount (rubber cylinder) on a bracket from the engine boss to the body carrier (absolute)
em_a = [-3100, 450, 300];   // engine-side boss
em_b = [-3150, 560, 520];   // body-side mount centre
module engine_mount() {
  hull() { translate(em_a) rbox([60, 60, 60], 10); translate(em_b - [0, 34, 0]) rbox([90, 16, 90], 6); }
  translate(em_b - [0, 30, 0]) cylinder(h = 60, r = 46, $fn = 36);
  translate(em_b + [0, 30, 0]) rbox([130, 12, 130], 5);
}

// =====================================================================================
// 6-SPEED MANUAL TRANSAXLE (gear case ahead of the rear axle, differential on the axle line).
// Local origin: input shaft axis at the engine face; the case extends toward +X.
// =====================================================================================
tx6_bell_r = 158;
tx6_bell_len = 120;
tx6_diff_x = 205;       // engine face -> differential axis
tx6_diff_y = -18;
tx6_diff_r = 112;
tx6_diff_w = 236;
tx6_case_len = 430;     // differential axis -> front of the gear case
tx6_case = [210, 190];  // gear case height, width
tx6_out_r = 46;
module transaxle_6mt() {
  // clutch bellhousing with ribs
  rotate([0, 90, 0]) cylinder(h = tx6_bell_len, r1 = tx6_bell_r, r2 = tx6_bell_r * 0.82, $fn = 64);
  translate([0, 0, 0]) rotate([0, 90, 0]) cylinder(h = 12, r = tx6_bell_r + 8, $fn = 64);
  for (a = [20 : 40 : 340]) rotate([a, 0, 0]) translate([tx6_bell_len / 2, tx6_bell_r * 0.84, 0]) rbox([tx6_bell_len - 10, 16, 8], 2);
  // differential housing (axis Z) with the output-flange bosses
  translate([tx6_diff_x, tx6_diff_y, 0]) {
    cylinder(h = tx6_diff_w, r = tx6_diff_r, center = true, $fn = 64);
    scale([1, 1, 0.55]) sphere(tx6_diff_r * 1.04, $fn = 48);
    for (s = [-1, 1]) translate([0, 0, s * tx6_diff_w / 2]) mirror([0, 0, s < 0 ? 1 : 0]) { cylinder(h = 26, r = tx6_diff_r * 0.62, $fn = 40); translate([0, 0, 26]) cylinder(h = 30, r = tx6_out_r, $fn = 36); translate([0, 0, 50]) cylinder(h = 12, r = tx6_out_r + 12, $fn = 36); }
    for (k = [0 : 5]) rotate([0, 0, k * 60]) translate([tx6_diff_r - 6, 0, 0]) rbox([14, 10, tx6_diff_w - 20], 2);
  }
  // gear case (tapering toward the shift end) with ribs and the shift tower
  hull() {
    translate([tx6_diff_x + 20, tx6_diff_y + 20, 0]) rbox([60, tx6_case[0], tx6_case[1]], 40);
    translate([tx6_diff_x + tx6_case_len - 30, tx6_diff_y + 30, 0]) rbox([60, tx6_case[0] * 0.82, tx6_case[1] * 0.8], 36);
  }
  for (k = [0 : 4]) translate([tx6_diff_x + 70 + k * (tx6_case_len - 120) / 4, tx6_diff_y + 25, 0]) rbox([10, tx6_case[0] + 8, tx6_case[1] + 8], 8);
  translate([tx6_diff_x + tx6_case_len - 10, tx6_diff_y + 30, 0]) rbox([30, tx6_case[0] * 0.86, tx6_case[1] * 0.84], 14);   // end cover
  translate([tx6_diff_x + tx6_case_len - 70, tx6_diff_y + 30 + tx6_case[0] * 0.41 + 30, 0]) {
    rbox([90, 60, 80], 12);
    translate([40, 20, 0]) rotate([0, 90, 0]) cylinder(h = 70, r = 13, $fn = 20);     // selector shaft
    translate([110, 20, 0]) rbox([18, 70, 18], 4);                                    // shift lever on the shaft
    translate([80, 10, 30]) rbox([50, 14, 14], 4);                                    // cable bracket
  }
  // starter motor (right, on the bellhousing) and clutch slave cylinder (left)
  translate([30, 70, -tx6_bell_r + 10]) rotate([0, 90, 0]) { cylinder(h = 170, r = 40, $fn = 32); translate([0, 0, 170]) cylinder(h = 30, r = 30, $fn = 24); }
  translate([tx6_bell_len - 10, 40, tx6_bell_r * 0.8]) rotate([0, 90, 0]) cylinder(h = 80, r = 18, $fn = 20);
  // transmission mounts (front, both sides)
  for (s = [-1, 1]) translate([tx6_diff_x + tx6_case_len - 90, tx6_diff_y + 50, s * (tx6_case[1] * 0.45 + 30)]) { rbox([70, 50, 60], 10); translate([0, 0, s * 30]) rotate([90, 0, 0]) cylinder(h = 50, r = 28, center = true, $fn = 28); }
  // breather + reverse-light switch
  translate([tx6_diff_x + 80, tx6_diff_y + 20 + tx6_case[0] / 2, 30]) cylinder(h = 30, r = 6, $fn = 12);
  translate([tx6_diff_x + 200, tx6_diff_y + 20, tx6_case[1] / 2 - 4]) cylinder(h = 24, r = 11, $fn = 6);
}

// constant-velocity drive shaft between absolute points: inner tripod housing, outer CV, boots
cv_a = [0, 350, 160];
cv_b = [0, 350, 720];
cv_r = 15;
cv_in_r = 48;
cv_out_r = 46;
module cv_shaft() {
  v = cv_b - cv_a; l = norm(v); u = v / l;
  pt_cyl(cv_a + u * 60, cv_b - u * 60, cv_r);
  pt_cyl(cv_a - u * 6, cv_a + u * 62, cv_in_r);                      // inner tripod joint housing
  pt_cyl(cv_a + u * 62, cv_a + u * 70, cv_in_r * 0.8);
  translate(cv_b - u * 40) sphere(cv_out_r, $fn = 36);                 // outer ball joint
  // rubber boots (bellows) at both ends
  for (e = [[cv_a + u * 70, 1, cv_in_r * 0.8], [cv_b - u * 74, -1, cv_out_r * 0.82]]) for (k = [0 : 5]) {
    p = e[0] + u * e[1] * k * 15; r = e[2] * (1 - k * 0.11) * (k % 2 == 0 ? 1 : 0.82);
    pt_cyl(p, p + u * e[1] * 15, max(cv_r + 3, r), max(cv_r + 3, e[2] * (1 - (k + 1) * 0.11) * ((k + 1) % 2 == 0 ? 1 : 0.82)));
  }
}

// =====================================================================================
// 992 GT3 CHASSIS PARTS (absolute spec coordinates)
// =====================================================================================
// aero (teardrop-section) wishbone with spherical joints; the round leading edge faces +X
wt_in_f = [180, 200, 380];
wt_in_r = [-180, 210, 400];
wt_out = [0, 170, 720];
wt_r = 15;              // section half-thickness (Y) is wt_r * wt_flat
wt_flat = 0.6;
wt_tail = 26;           // trailing-edge length toward -X
module wt_arm(a, b) {
  hull() for (p = [a, b]) { translate(p) scale([1, wt_flat, 1]) sphere(wt_r, $fn = 24); translate(p - [wt_tail, 0, 0]) scale([1, wt_flat * 0.5, 1]) sphere(wt_r * 0.45, $fn = 12); }
}
module wishbone_teardrop() {
  wt_arm(wt_in_f, wt_out); wt_arm(wt_in_r, wt_out);
  // web near the ball joint
  hull() for (p = [wt_out, wt_out + (wt_in_f - wt_out) * 0.28, wt_out + (wt_in_r - wt_out) * 0.28]) translate(p) scale([1, wt_flat * 0.6, 1]) sphere(wt_r * 0.8, $fn = 16);
  // spherical bearing eyes (axis X) and the ball-joint housing (axis Y)
  for (p = [wt_in_f, wt_in_r]) { translate(p) rotate([0, 90, 0]) cylinder(h = 40, r = wt_r * 1.55, center = true, $fn = 28); translate(p) sphere(wt_r * 1.1, $fn = 20); }
  translate(wt_out) cylinder(h = 36, r = wt_r * 1.75, center = true, $fn = 28);
  translate(wt_out + [0, 22, 0]) cylinder(h = 14, r1 = wt_r * 1.1, r2 = wt_r * 0.7, center = true, $fn = 20);
}
// wheel carrier / upright: hub bearing boss, arms to the hard points, radial caliper lugs, ABS sensor
up_hub = [0, 337, 760];       // bearing-boss centre (outboard face), wheel axis along Z
up_hub_r = 66;
up_pts = [[0, 167, 720], [-20, 550, 700], [-150, 260, 705]];
up_cal = [[-200, 420, 740], [-200, 250, 740]];
up_arm_r = 19;
module upright_gt3() {
  translate(up_hub - [0, 0, 56]) cylinder(h = 56, r = up_hub_r, $fn = 48);
  translate(up_hub - [0, 0, 64]) cylinder(h = 10, r = up_hub_r + 20, $fn = 48);
  for (p = up_pts) hull() { translate(up_hub - [0, 0, 36]) scale([1, 1, 0.6]) sphere(up_arm_r * 1.7, $fn = 20); translate(p) sphere(up_arm_r, $fn = 20); }
  for (p = up_pts) translate(p) rotate([90, 0, 0]) cylinder(h = up_arm_r * 2.2, r = up_arm_r * 1.25, center = true, $fn = 24);
  for (p = up_cal) { hull() { translate(up_hub - [0, 0, 30]) sphere(up_arm_r * 1.2, $fn = 16); translate(p) sphere(up_arm_r * 0.9, $fn = 16); } translate(p) rotate([0, 90, 0]) cylinder(h = 30, r = 15, center = true, $fn = 20); }
  // ABS / wheel-speed sensor
  translate(up_hub + [30, up_hub_r * 0.7, -48]) rotate([-70, 0, 0]) cylinder(h = 46, r = 9, $fn = 16);
}
// rear-axle-steering actuator (electromechanical, replaces the toe link): housing + motor + boot + rod
ra_a = [-2620, 300, 330];
ra_b = [-2620, 300, 700];
module ras_actuator() {
  v = ra_b - ra_a; l = norm(v); u = v / l;
  pt_cyl(ra_a, ra_a + u * l * 0.45, 36);
  translate(ra_a + u * l * 0.18 + [0, 50, 0]) rotate([0, 0, 0]) pt_cyl([0, 0, 0] - u * 70, u * 70, 30);   // motor can, parallel above
  translate(ra_a + u * l * 0.18 + [0, 25, 0]) rbox([60, 40, 60], 8);
  for (k = [0 : 4]) { p = ra_a + u * (l * 0.45 + k * 14); pt_cyl(p, p + u * 14, k % 2 == 0 ? 26 : 20, k % 2 == 0 ? 20 : 26); }
  pt_cyl(ra_a + u * (l * 0.45 + 70), ra_b, 11);
  translate(ra_b) sphere(20, $fn = 20);
  translate(ra_a) rotate([0, 90, 0]) cylinder(h = 50, r = 24, center = true, $fn = 24);   // inner bush (axis X)
}
// front fuel tank (between the front wheels): main body + raised driver-side wing clear of the steering shaft
ftf_size = [470, 250, 820];    // X, Y, Z of the main body
ftf_wing = [300, 80, 260];     // driver-side upper extension (X, Y, Z), sits at +Z on the top
module fuel_tank_front() {
  hull() {
    translate([0, ftf_size[1] * 0.62, -ftf_size[2] * 0.18]) rbox([ftf_size[0], ftf_size[1] * 0.76, ftf_size[2] * 0.64], 40);
    translate([12, ftf_size[1] * 0.12, -ftf_size[2] * 0.18]) rbox([ftf_size[0] - 70, ftf_size[1] * 0.24, ftf_size[2] * 0.56], 30);
  }
  translate([30, ftf_size[1] - ftf_wing[1] / 2, ftf_size[2] * 0.14 + ftf_wing[2] / 2]) rbox([ftf_wing[0], ftf_wing[1], ftf_wing[2]], 24);
  // fuel-pump / sender flange, vent valves and the hold-down straps
  translate([0, ftf_size[1], -ftf_size[2] * 0.25]) cylinder(h = 16, r = 72, $fn = 40);
  for (z = [-ftf_size[2] * 0.05, -ftf_size[2] * 0.4]) translate([60, ftf_size[1], z]) cylinder(h = 22, r = 12, $fn = 16);
  for (x = [-ftf_size[0] * 0.28, ftf_size[0] * 0.28]) translate([x, ftf_size[1] + 2, -ftf_size[2] * 0.18]) cube([30, 6, ftf_size[2] * 0.66], center = true);
  // filler-neck stub toward the right front wing
  translate([-ftf_size[0] * 0.2, ftf_size[1] * 0.8, -ftf_size[2] * 0.5 + 10]) rotate([90, 0, 0]) rotate([0, 0, 0]) cylinder(h = 40, r = 30, center = true, $fn = 28);
}
// manual pedal box: clutch, brake (top-hinged), organ-type accelerator, footrest; clutch master cylinder
pm_x = -820;            // pedal pad X (brake)
pm_floor_y = 230;
pm_z = [470, 360, 250, 575];   // clutch, brake, accelerator, footrest Z
pm_pivot = [-700, 640];        // hanging-pedal pivot (X, Y)
module pedals_manual() {
  // bracket on the bulkhead with the pivot shaft
  translate([pm_pivot[0] + 10, pm_pivot[1] + 20, (pm_z[0] + pm_z[1]) / 2]) rbox([110, 120, 200], 10);
  pt_cyl([pm_pivot[0], pm_pivot[1], pm_z[1] - 50], [pm_pivot[0], pm_pivot[1], pm_z[0] + 50], 9);
  for (k = [0 : 1]) {
    z = pm_z[k];
    pt_tube([pm_pivot[0], pm_pivot[1], z], [pm_x + 10, pm_floor_y + 150, z], 9);
    translate([pm_x, pm_floor_y + 120, z]) rotate([0, 0, 62]) rbox([70, 14, k == 1 ? 90 : 70], 6);        // pad
    for (j = [-1, 0, 1]) translate([pm_x - 6, pm_floor_y + 120 + j * 20, z]) rotate([0, 0, 62]) cube([4, 8, (k == 1 ? 80 : 60)], center = true);
  }
  // organ accelerator (floor hinged) and footrest
  translate([pm_x - 40, pm_floor_y + 120, pm_z[2]]) rotate([0, 0, 64]) rbox([230, 14, 80], 6);
  translate([pm_x - 70, pm_floor_y + 50, pm_z[2]]) rotate([90, 0, 0]) cylinder(h = 24, r = 14, center = true, $fn = 16);
  translate([pm_x - 60, pm_floor_y + 120, pm_z[3]]) rotate([0, 0, 58]) rbox([240, 12, 85], 6);
  // master cylinders through the bulkhead (clutch small, brake push rod to the booster)
  translate([pm_pivot[0] + 80, pm_pivot[1] - 20, pm_z[0]]) rotate([0, 90, 0]) cylinder(h = 110, r = 16, $fn = 20);
  translate([pm_pivot[0] + 60, pm_pivot[1] - 40, pm_z[1]]) rotate([0, 90, 0]) cylinder(h = 70, r = 8, $fn = 12);
}
// shifter mechanism under the console (gate housing, lever base, cable exits toward -X)
sh_c = [-1290, 300, 0];
module shifter_mech() {
  translate(sh_c) { rbox([180, 70, 120], 12); translate([0, 50, 0]) cylinder(h = 40, r = 40, center = true, $fn = 32); translate([0, 70, 0]) rotate([-90, 0, 0]) cylinder(h = 60, r = 10, $fn = 16);
    for (s = [-1, 1]) translate([-90, -10, s * 30]) rotate([0, -90, 0]) cylinder(h = 30, r = 12, $fn = 16); }
}
