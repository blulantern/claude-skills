// Generic parametric suspension, steering, brake and cockpit-structure parts.
// Units: mm, spec frame (+X fwd, +Y up, +Z vehicle-left). Modules that take hard points (links,
// knuckles, bars) are authored in ABSOLUTE spec coordinates so a part needs no transform; wheel-local
// parts (rotor, caliper, hub) are authored round the wheel axis (local Z) and placed by transform.
// Every value is a neutral default overridden with -D from spec.json.

module sp_tube(a, b, r) { hull() { translate(a) sphere(r); translate(b) sphere(r); } }
module sp_cyl(a, b, r1, r2 = -1) {
  v = b - a; l = norm(v); rr2 = r2 < 0 ? r1 : r2;
  if (l > 0) translate(a) rotate([0, 0, atan2(v[1], v[0])]) rotate([0, acos(v[2] / l), 0]) cylinder(h = l, r1 = r1, r2 = rr2);
}
module sp_rbox(size, r) {
  r2 = min(r, min(size) / 2 - 0.01);
  hull() for (x = [-1, 1], y = [-1, 1], z = [-1, 1]) translate([x * (size[0] / 2 - r2), y * (size[1] / 2 - r2), z * (size[2] / 2 - r2)]) sphere(r2, $fn = 12);
}
// rubber bush: sleeve whose axis is `ax` (unit-ish vector) at point p
module sp_bush(p, ax, r, len) { sp_cyl(p - ax * len / 2, p + ax * len / 2, r); }

// =====================================================================================
// SUBFRAME (cradle): two side members + front/rear cross members + mounting towers.
// =====================================================================================
sf_x = [300, -350];     // front / rear cross-member X
sf_y = 300;             // height of the members
sf_half = 380;          // side member Z
sf_sect = [70, 80];     // member section (h, w)
sf_towers = 1;
sf_body_mounts = [[300, 380], [-350, 400]];   // [x, z] mounts to the body (both sides)
sf_mount_h = 90;
module subframe() {
  module beam(a, b) { hull() { translate(a) sp_rbox([sf_sect[1], sf_sect[0], sf_sect[1]], 10); translate(b) sp_rbox([sf_sect[1], sf_sect[0], sf_sect[1]], 10); } }
  for (s = [-1, 1]) beam([sf_x[0], sf_y, s * sf_half], [sf_x[1], sf_y, s * sf_half]);
  for (x = sf_x) beam([x, sf_y, -sf_half], [x, sf_y, sf_half]);
  // diagonal braces
  for (s = [-1, 1]) beam([sf_x[0], sf_y, s * sf_half * 0.3], [(sf_x[0] + sf_x[1]) / 2, sf_y, s * sf_half]);
  // body mounts (towers with bushes)
  if (sf_towers == 1) for (m = sf_body_mounts, s = [-1, 1]) {
    translate([m[0], sf_y + sf_mount_h / 2, s * m[1]]) cylinder(h = sf_mount_h, r = 34, center = true, $fn = 32);
    hull() { translate([m[0], sf_y, s * sf_half]) sp_rbox([60, 50, 60], 8); translate([m[0], sf_y + 10, s * m[1]]) cylinder(h = 30, r = 36, center = true); }
  }
}

// =====================================================================================
// LINK (single control link / tie rod / toe link) between two hard points, forged I-section look
// =====================================================================================
lk_a = [0, 300, 400];
lk_b = [0, 320, 700];
lk_r = 14;
lk_bush_r = 28;
lk_bush_len = 50;
lk_end_b = 1;            // 0 = bush, 1 = ball joint at b
lk_flat = 0.6;           // web flattening (I-section look)
module link() {
  v = lk_b - lk_a; l = norm(v); u = v / l;
  // web (flattened tube)
  hull() { translate(lk_a + u * lk_bush_r) sphere(lk_r); translate(lk_b - u * lk_bush_r * 0.8) sphere(lk_r); }
  // bush eye at a: axis roughly along X (fore-aft) for lateral links
  ax = abs(u[0]) > 0.8 ? [0, 0, 1] : [1, 0, 0];
  sp_bush(lk_a, ax, lk_bush_r, lk_bush_len);
  if (lk_end_b == 1) { translate(lk_b) sphere(lk_bush_r * 0.85); sp_cyl(lk_b, lk_b + [0, 40, 0], lk_r * 0.7); }
  else sp_bush(lk_b, ax, lk_bush_r * 0.9, lk_bush_len * 0.9);
}

// ---------- wishbone (two inner bushes, one outer ball joint), cast aluminium ----------
wb_in_f = [150, 300, 380];
wb_in_r = [-200, 300, 400];
wb_out = [0, 280, 700];
wb_r = 16;
module wishbone() {
  sp_tube(wb_in_f, wb_out, wb_r);
  sp_tube(wb_in_r, wb_out, wb_r);
  // web between the arms
  hull() { translate(wb_out - (wb_out - wb_in_f) * 0.2) sphere(wb_r * 0.5); translate(wb_out - (wb_out - wb_in_r) * 0.2) sphere(wb_r * 0.5); translate((wb_in_f + wb_in_r) / 2 + (wb_out - (wb_in_f + wb_in_r) / 2) * 0.25) sphere(wb_r * 0.5); }
  for (p = [wb_in_f, wb_in_r]) sp_bush(p, [1, 0, 0], wb_r * 1.8, 60);
  translate(wb_out) sphere(wb_r * 1.6);
}

// =====================================================================================
// KNUCKLE / wheel carrier: hub bore at the wheel centre, arms out to the ball joints and the
// strut clamp. Hard points absolute.
// =====================================================================================
kn_hub = [0, 350, 760];        // hub centre (wheel axis along Z)
kn_pts = [[0, 200, 720], [20, 560, 700], [140, 330, 710]];   // ball joints / strut / steering arm
kn_hub_r = 70;
kn_arm_r = 20;
module knuckle() {
  // hub boss
  translate(kn_hub - [0, 0, 35]) cylinder(h = 50, r = kn_hub_r);
  translate(kn_hub - [0, 0, 40]) cylinder(h = 10, r = kn_hub_r + 22);   // bearing flange
  // arms
  for (p = kn_pts) hull() { translate(kn_hub - [0, 0, 20]) sphere(kn_arm_r * 1.4); translate(p) sphere(kn_arm_r); }
  for (p = kn_pts) translate(p) sphere(kn_arm_r * 1.3);
  // caliper mounting lugs (behind the axle, toward -X) — two bosses
  for (dy = [-1, 1]) translate(kn_hub + [-kn_hub_r * 1.6, dy * 60, -25]) rotate([0, 0, 0]) cylinder(h = 30, r = 16, center = true);
}

// ---------- wheel hub with studs (axis local Z, flange face at z = 0) ----------
hb_r = 75;
hb_pcd = 112;
hb_lugs = 5;
hb_pilot = 33.3;      // centre bore / pilot radius (66.6 mm bore)
module wheel_hub() {
  translate([0, 0, -12]) cylinder(h = 12, r = hb_r);
  translate([0, 0, -60]) cylinder(h = 50, r = hb_r * 0.7);
  cylinder(h = 10, r = hb_pilot - 0.5);
  for (i = [0 : hb_lugs - 1]) rotate([0, 0, i * 360 / hb_lugs + 90]) translate([hb_pcd / 2, 0, -12]) cylinder(h = 14, r = 10, $fn = 24);
}

// =====================================================================================
// AIR STRUT: twin-tube damper + rolling-lobe air spring + top mount (absolute points)
// =====================================================================================
as_bottom = [0, 330, 650];
as_top = [0, 900, 600];
as_body_r = 30;
as_bag_r = 72;
as_bag = [0.55, 0.85];       // bag span as a fraction of the length
as_fork = 0;                 // 1 = clevis fork at the bottom
module air_strut() {
  v = as_top - as_bottom; l = norm(v); u = v / l;
  sp_cyl(as_bottom, as_bottom + v * 0.6, as_body_r);
  sp_cyl(as_bottom + v * 0.55, as_top, as_body_r * 0.42);
  // piston / outer guide tube under the bag
  sp_cyl(as_bottom + v * (as_bag[0] - 0.12), as_bottom + v * as_bag[0], as_body_r * 1.35);
  // rolling-lobe bag (barrel)
  hull() { translate(as_bottom + v * as_bag[0]) sphere(as_bag_r * 0.8); translate(as_bottom + v * ((as_bag[0] + as_bag[1]) / 2)) sphere(as_bag_r); translate(as_bottom + v * as_bag[1]) sphere(as_bag_r * 0.85); }
  // top mount plate
  sp_cyl(as_top - u * 12, as_top + u * 8, as_bag_r * 1.05);
  for (i = [0 : 2]) { a = i * 120; translate(as_top + [cos(a) * as_bag_r * 0.8, 10, sin(a) * as_bag_r * 0.8]) cylinder(h = 25, r = 6); }
  // bottom eye / fork
  if (as_fork == 1) for (s = [-1, 1]) translate(as_bottom + [0, -10, s * 22]) cylinder(h = 12, r = as_body_r * 0.9, center = true);
  else translate(as_bottom) rotate([0, 90, 0]) cylinder(h = 55, r = as_body_r * 0.85, center = true);
  // damping-valve unit (adaptive damper) on the body
  translate(as_bottom + v * 0.35 + [as_body_r, 0, 0]) sp_rbox([30, 50, 34], 6);
}

// =====================================================================================
// ANTI-ROLL BAR: U-bar through hard points (absolute), with drop links and D-bushes.
// =====================================================================================
arb_pts = [[-100, 260, 600], [0, 280, 420], [0, 280, -420], [-100, 260, -600]];
arb_r = 13;
arb_links = [[[-100, 260, 600], [-80, 420, 620]], [[-100, 260, -600], [-80, 420, -620]]];
module antiroll_bar() {
  for (i = [0 : len(arb_pts) - 2]) sp_tube(arb_pts[i], arb_pts[i + 1], arb_r);
  for (p = [arb_pts[1], arb_pts[2]]) { translate(p) rotate([0, 0, 0]) sp_rbox([50, arb_r * 3.4, 40], 6); translate(p + [0, arb_r * 1.7 + 3, 0]) cube([80, 6, 44], center = true); }
  for (lk = arb_links) { sp_tube(lk[0], lk[1], 7); translate(lk[0]) sphere(13); translate(lk[1]) sphere(13); }
}

// =====================================================================================
// BRAKES (wheel-local: axis along Z, outboard face toward +Z)
// =====================================================================================
br_r = 180;            // rotor radius
br_th = 36;            // rotor thickness
br_vane = 10;          // vent gap (visible in the rim of the disc)
br_hat_r = 95;
br_hat_h = 45;
br_holes = 1;          // perforated
br_hole_rows = 3;
br_hole_n = 24;
br_two_piece = 0;      // floating aluminium hat
module rotor() {
  difference() {
    union() {
      translate([0, 0, -br_th / 2]) cylinder(h = br_th, r = br_r);
      // hat (offset outboard)
      translate([0, 0, br_th / 2 - 4]) cylinder(h = br_hat_h, r = br_hat_r);
    }
    // vent channel round the periphery
    translate([0, 0, -br_vane / 2]) difference() { cylinder(h = br_vane, r = br_r + 1); cylinder(h = br_vane, r = br_r - 6); }
    // centre bore + lug holes
    translate([0, 0, br_th / 2]) cylinder(h = br_hat_h + 2, r = 34);
    for (i = [0 : 4]) rotate([0, 0, i * 72 + 90]) translate([56, 0, br_th / 2]) cylinder(h = br_hat_h + 2, r = 7.5, $fn = 16);
    // cross-drilling: staggered rows on the friction ring
    if (br_holes == 1) for (rw = [0 : br_hole_rows - 1], i = [0 : br_hole_n - 1])
      rotate([0, 0, i * 360 / br_hole_n + rw * (360 / br_hole_n / br_hole_rows) * 1.7])
        translate([br_hat_r + 22 + rw * (br_r - br_hat_r - 40) / max(1, br_hole_rows - 1), 0, 0]) cylinder(h = br_th + 2, r = 4.2, center = true, $fn = 12);
  }
  if (br_two_piece == 1) for (i = [0 : 9]) rotate([0, 0, i * 36]) translate([br_hat_r + 6, 0, br_th / 2]) cylinder(h = 4, r = 6, $fn = 12);
}

// fixed caliper straddling the rotor at angle cl_angle (0 = top, + toward +X)
cl_r = 180;            // rotor radius it straddles
cl_arc = 150;          // caliper length along the rotor (mm of arc)
cl_body = 95;          // radial height of the body
cl_th = 110;           // overall axial thickness
cl_pistons = 3;        // per side
cl_bridge = 1;
cl_angle = -35;
module caliper_fixed() {
  a = cl_arc / cl_r * 180 / PI;
  rotate([0, 0, 90 - cl_angle - a / 2]) {
    difference() {
      union() {
        // two halves (inboard / outboard) with rounded outer profile
        for (s = [-1, 1]) translate([0, 0, s > 0 ? 4 : -cl_th / 2]) rotate_extrude(angle = a, $fn = 96) translate([cl_r - cl_body * 0.75, 0]) offset(r = 8) offset(delta = -8) square([cl_body, cl_th / 2 - 4]);
        // bridge over the rotor edge
        if (cl_bridge == 1) rotate_extrude(angle = a, $fn = 96) translate([cl_r + 6, -cl_th / 2 + 6]) offset(r = 6) offset(delta = -6) square([cl_body * 0.25 + 6, cl_th - 12]);
      }
      // rotor slot
      translate([0, 0, -26]) cylinder(h = 52, r = cl_r + 4, $fn = 96);
      // pad-change window in the bridge
      rotate([0, 0, a * 0.3]) rotate_extrude(angle = a * 0.4, $fn = 48) translate([cl_r + 3, -18]) square([cl_body * 0.4, 36]);
    }
    // piston bulges on the outboard face
    for (i = [0 : cl_pistons - 1]) rotate([0, 0, a * (i + 0.5) / cl_pistons]) translate([cl_r - cl_body * 0.25, 0, cl_th / 2 - 2]) cylinder(h = 6, r = min(22, cl_arc / cl_pistons / 2.4), $fn = 32);
    // bleed nipple + mounting bosses (inboard)
    rotate([0, 0, a * 0.85]) translate([cl_r + cl_body * 0.25, 0, -cl_th / 2 + 12]) rotate([0, 90, 0]) cylinder(h = 18, r = 5, $fn = 12);
    for (t = [0.08, 0.92]) rotate([0, 0, a * t]) translate([cl_r - cl_body * 0.55, 0, -cl_th / 2 - 4]) cylinder(h = 12, r = 15, $fn = 24);
  }
}

// single-piston floating caliper with carrier (rear)
fc_r = 180;
fc_arc = 120;
fc_body = 80;
fc_th = 90;
fc_angle = 30;
module caliper_floating() {
  a = fc_arc / fc_r * 180 / PI;
  rotate([0, 0, 90 - fc_angle - a / 2]) {
    difference() {
      union() {
        rotate_extrude(angle = a, $fn = 72) translate([fc_r - fc_body * 0.7, -fc_th / 2]) offset(r = 6) offset(delta = -6) square([fc_body, fc_th]);
      }
      translate([0, 0, -22]) cylinder(h = 44, r = fc_r + 3, $fn = 72);
    }
    // piston housing on the inboard side
    rotate([0, 0, a / 2]) translate([fc_r - fc_body * 0.25, 0, -fc_th / 2 - 20]) cylinder(h = 30, r = 32, $fn = 32);
    // guide pins
    for (t = [0.05, 0.95]) rotate([0, 0, a * t]) translate([fc_r - fc_body * 0.4, 0, -fc_th / 2 - 10]) cylinder(h = fc_th * 0.7, r = 9, $fn = 16);
  }
}

// brake dust shield (wheel-local, inboard of the rotor)
ds_r = 175;
module dust_shield() {
  difference() {
    translate([0, 0, -30]) cylinder(h = 2, r = ds_r);
    translate([0, 0, -31]) cylinder(h = 4, r = 80);
    rotate([0, 0, 40]) translate([ds_r * 0.4, -ds_r, -32]) cube([ds_r, ds_r * 1.1, 6]);
  }
}

// =====================================================================================
// STEERING: rack (absolute centre), column, wheel armature
// =====================================================================================
rk_c = [150, 380, 0];
rk_len = 720;
rk_r = 27;
rk_motor = 1;         // electric power steering motor on the rack
rk_tie = [[60, 380, 360], [80, 360, 690]];   // inner joint -> outer ball joint (left; mirrored for right)
module rack() {
  translate(rk_c) translate([0, 0, -rk_len / 2]) cylinder(h = rk_len, r = rk_r);
  for (s = [-1, 1]) {
    // bellows boots
    for (k = [0 : 6]) translate(rk_c + [0, 0, s * (rk_len / 2 + 10 + k * 13)]) cylinder(h = 9, r = rk_r * (k % 2 == 0 ? 1.25 : 0.95), center = true);
    // tie rods
    a = [rk_tie[0][0], rk_tie[0][1], s * rk_tie[0][2]];
    b = [rk_tie[1][0], rk_tie[1][1], s * rk_tie[1][2]];
    sp_tube(a, b, 10); translate(b) sphere(18);
  }
  if (rk_motor == 1) translate(rk_c + [-60, -10, -rk_len * 0.15]) rotate([0, 0, 0]) cylinder(h = 160, r = 52, center = true);
  // pinion housing
  translate(rk_c + [0, 0, rk_len * 0.22]) rotate([-35, 0, 0]) cylinder(h = 110, r = rk_r * 1.35);
}

sc_a = [500, 560, 370];     // intermediate shaft lower end (pinion)
sc_b = [1250, 900, 370];    // column top (wheel centre)
sc_r = 22;
module steering_column() {
  v = sc_b - sc_a;
  sp_cyl(sc_a, sc_a + v * 0.45, 12);
  // universal joints
  for (t = [0.02, 0.45]) translate(sc_a + v * t) sphere(20);
  // jacket tube + adjustment motor + mounting bracket
  sp_cyl(sc_a + v * 0.5, sc_b - v / norm(v) * 60, sc_r * 1.6, sc_r * 1.3);
  translate(sc_a + v * 0.7 + [0, -50, 0]) sp_rbox([90, 50, 60], 8);
  translate(sc_a + v * 0.62 + [0, 45, 0]) cube([140, 14, 140], center = true);
}

// =====================================================================================
// COCKPIT STRUCTURE: cross-car beam (magnesium/steel tube with brackets)
// =====================================================================================
cb_x = 1450;
cb_y = 850;
cb_half = 690;
cb_r = 30;
module crosscar_beam() {
  for (s = [-1, 1]) { sp_cyl([cb_x, cb_y, s * cb_half], [cb_x, cb_y, 0], cb_r * (s > 0 ? 1.15 : 0.9)); translate([cb_x, cb_y, s * cb_half]) cube([120, 160, 10], center = true); }
  // centre stays down to the tunnel
  for (s = [-1, 1]) sp_tube([cb_x, cb_y, s * 130], [cb_x - 80, cb_y - 420, s * 110], 14);
  // steering column bracket
  translate([cb_x - 30, cb_y - 40, 370]) cube([140, 90, 150], center = true);
}

// pedal box: accelerator (floor hinged) + brake pedal on a bracket. Absolute.
pd_x = 1700;
pd_floor_y = 300;
pd_z = 370;
module pedals() {
  // brake pedal arm and pad
  sp_tube([pd_x + 60, pd_floor_y + 520, pd_z - 70], [pd_x - 140, pd_floor_y + 180, pd_z - 70], 9);
  translate([pd_x - 145, pd_floor_y + 175, pd_z - 70]) rotate([0, 0, 60]) sp_rbox([18, 70, 110], 6);
  // bracket
  translate([pd_x + 60, pd_floor_y + 540, pd_z - 70]) sp_rbox([140, 90, 130], 10);
  // accelerator (floor hinged)
  translate([pd_x - 120, pd_floor_y + 140, pd_z + 110]) rotate([0, 0, 62]) sp_rbox([16, 240, 70], 6);
  // dead pedal
  translate([pd_x - 170, pd_floor_y + 150, pd_z + 300]) rotate([0, 0, 55]) sp_rbox([12, 200, 80], 6);
}

// brake booster + master cylinder (electric brake booster style). Local: axis along X.
bb_r = 110;
bb_len = 160;
module brake_booster() {
  rotate([0, 90, 0]) { cylinder(h = bb_len, r = bb_r); translate([0, 0, bb_len]) cylinder(h = 130, r = 32); }
  translate([bb_len + 60, 50, 0]) sp_rbox([110, 50, 80], 10); // fluid reservoir
  translate([bb_len * 0.5, -bb_r - 30, 0]) sp_rbox([120, 60, 90], 8); // motor/control unit
}

// ESP hydraulic unit: block with motor and connector
hu_size = [130, 90, 110];
module hydraulic_unit() {
  sp_rbox(hu_size, 6);
  translate([0, 0, hu_size[2] / 2 + 30]) cylinder(h = 60, r = 38, center = true);
  translate([-hu_size[0] / 2 - 25, 0, 0]) sp_rbox([50, 70, 80], 6);
  for (i = [0 : 5]) translate([-40 + i * 16, hu_size[1] / 2 + 6, 0]) cylinder(h = 14, r = 5, center = true);
}

// =====================================================================================
// COIL SPRING between two absolute points (helix by twisted extrusion), plus seats
// =====================================================================================
cs_a = [0, 200, 600];
cs_b = [0, 450, 600];
cs_r = 60;            // coil mean radius
cs_wire = 7;          // wire radius
cs_turns = 5.5;
module coil_spring() {
  v = cs_b - cs_a; l = norm(v);
  translate(cs_a) rotate([0, 0, atan2(v[1], v[0])]) rotate([0, acos(v[2] / l), 0]) {
    linear_extrude(height = l, twist = -360 * cs_turns, slices = ceil(cs_turns * 24), convexity = 10) translate([cs_r, 0]) circle(r = cs_wire, $fn = 10);
    for (z = [0, l - 6]) translate([0, 0, z]) difference() { cylinder(h = 6, r = cs_r + cs_wire + 6); translate([0, 0, -1]) cylinder(h = 8, r = cs_r - cs_wire - 10); }
  }
}

// ---------- adaptive mono-tube damper between absolute points (with bump-stop boot) ----------
dp_bottom = [0, 250, 650];
dp_top = [0, 700, 620];
dp_r = 26;
dp_eye = 1;           // 1 = eye at bottom, 0 = clamp
module damper_unit() {
  v = dp_top - dp_bottom; u = v / norm(v);
  sp_cyl(dp_bottom, dp_bottom + v * 0.58, dp_r);
  sp_cyl(dp_bottom + v * 0.55, dp_top, dp_r * 0.4);
  // dust boot (bellows) over the rod
  for (k = [0 : 5]) translate(dp_bottom + v * (0.6 + k * 0.055)) sphere(dp_r * (k % 2 == 0 ? 0.95 : 0.8));
  // top mount
  sp_cyl(dp_top - u * 10, dp_top + u * 10, dp_r * 2);
  // adaptive valve
  translate(dp_bottom + v * 0.3 + [dp_r, 0, 0]) sp_rbox([26, 46, 30], 5);
  if (dp_eye == 1) translate(dp_bottom) rotate([0, 90, 0]) cylinder(h = 50, r = dp_r * 0.8, center = true);
}
