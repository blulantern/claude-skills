// Aero parts authored in the spec frame (+X forward, +Y up, +Z vehicle-left), local origin at the main-plane
// leading edge on the centreline. Placed by transform.position_mm.

// =====================================================================================
// Swan-neck rear wing (992 GT3 style): inverted-airfoil main plane with a trailing-edge flick, flat endplates,
// two swan-neck pylons that grip the main plane from ABOVE and curve down to the deck.
// w_layer 0 = main plane, 1 = endplates, 2 = pylons, 3 = pylon deck feet
// =====================================================================================
w_span = 1395;        // outer width over the endplates
w_chord = 330;        // main plane chord
w_thick = 36;         // max thickness
w_aoa = 6;            // trailing edge up (deg)
w_flick = 14;         // trailing-edge flick height
w_sweep = 0;          // leading edge moves FORWARD by this much at the tips (quadratic in span)
w_chord_tip = -1;     // chord at the tips (-1 = constant chord)
w_droop = 0;          // tips lower than the centre by this much (quadratic in span; rear view: the plane bows down to the endplates)
w_nseg = 14;          // spanwise loft segments
ep_len = 415;         // endplate length
ep_h = 135;           // endplate height
ep_t = 6;             // endplate thickness
ep_drop = 70;         // endplate extends this far below the main plane leading edge
py_z = 440;           // pylon lateral position (+-)
py_t = 12;            // pylon thickness (z)
py_h = 46;            // pylon section height
py_path = [[-150, 40], [-90, 70], [-20, 70], [40, 40], [70, -20], [80, -110]];   // pylon centreline (x, y) from the wing top to the deck foot
w_layer = 0;

function foil(c, t, n = 24) = concat(
  // upper (flatter, pressure side of an inverted wing) from LE to TE
  [for (i = [0 : n]) let(x = i / n) [-c * x, t * 0.32 * sin(180 * pow(x, 0.75)) + (x > 0.85 ? w_flick * (x - 0.85) / 0.15 : 0)]],
  // lower (curved suction side) from TE back to LE
  [for (i = [n : -1 : 0]) let(x = i / n) [-c * x, -t * 0.68 * sin(180 * pow(x, 0.6)) + (x > 0.85 ? w_flick * (x - 0.85) / 0.15 : 0)]]
);

module wing_slice(z, span) {   // thin foil slice at span position z (swept forward and tapered toward the tips)
  t = abs(z) / (span / 2);
  c = w_chord_tip < 0 ? w_chord : w_chord + (w_chord_tip - w_chord) * t * t;
  translate([w_sweep * t * t, -w_droop * t * t, z - 0.05]) rotate([0, 0, -w_aoa]) linear_extrude(height = 0.1) polygon(foil(c, w_thick));
}
module wing_main() {
  span = w_span - 2 * ep_t;
  if (w_sweep == 0 && w_chord_tip < 0)
    rotate([0, 0, -w_aoa]) translate([0, 0, -span / 2]) linear_extrude(height = span) polygon(foil(w_chord, w_thick));
  else for (i = [0 : w_nseg - 1]) hull() { wing_slice(-span / 2 + span * i / w_nseg, span); wing_slice(-span / 2 + span * (i + 1) / w_nseg, span); }
}

ep_poly = [];        // endplate side outline (x forward, y up) relative to the main-plane LE; [] = default shape
ep_lean = 0;         // outward lean of the endplate per mm below its top edge (rear view: blades sweep outboard at the bottom)
module wing_endplate(zc) {
  y0 = len(ep_poly) > 2 ? max([for (p = ep_poly) p[1]]) : ep_h - ep_drop;
  k = -sign(zc) * ep_lean;   // z' = z + k (y - y0): below the top edge the blade moves outboard
  multmatrix([[1, 0, 0, 0], [0, 1, 0, 0], [0, k, 1, -k * y0], [0, 0, 0, 1]])
  translate([0, 0, zc - ep_t / 2]) linear_extrude(height = ep_t)
    if (len(ep_poly) > 2) offset(r = 6, $fn = 16) offset(delta = -6) polygon(ep_poly);
    else hull() {
      translate([20, -ep_drop + 30]) circle(r = 26, $fn = 32);
      translate([-ep_len + 60, ep_h - ep_drop - 32]) circle(r = 30, $fn = 32);
      translate([-ep_len + 70, -ep_drop + 30]) circle(r = 22, $fn = 32);
      translate([-40, 34]) circle(r = 20, $fn = 32);
    }
}

module wing_pylon(zc) {
  for (i = [0 : len(py_path) - 2])
    hull() {
      translate([py_path[i][0], py_path[i][1], zc - py_t / 2]) cylinder(h = py_t, r = py_h / 2 * (1 - 0.25 * i / len(py_path)), $fn = 24);
      translate([py_path[i + 1][0], py_path[i + 1][1], zc - py_t / 2]) cylinder(h = py_t, r = py_h / 2 * (1 - 0.25 * (i + 1) / len(py_path)), $fn = 24);
    }
}

module gt3_wing() {
  if (w_layer == 0) wing_main();
  else if (w_layer == 1) { wing_endplate(w_span / 2 - ep_t / 2); wing_endplate(-w_span / 2 + ep_t / 2); }
  else if (w_layer == 2) { wing_pylon(py_z); wing_pylon(-py_z); }
  else for (s = [-1, 1]) { f = py_path[len(py_path) - 1];
    translate([f[0], f[1] - 6, s * py_z]) scale([70, 10, 40]) sphere(1, $fn = 24); }
}

// =====================================================================================
// Diffuser fin: vertical plate running fore-aft, rising toward the tail. Local origin = rear-bottom corner.
// =====================================================================================
df_len = 420;
df_h0 = 30;           // height at the front
df_h1 = 120;          // height at the tail
df_t = 7;
module diffuser_fin() {
  translate([0, 0, -df_t / 2]) linear_extrude(height = df_t) polygon([[0, 0], [df_len, 0], [df_len, df_h0], [0, df_h1]]);
}

// =====================================================================================
// 992 door mirror: teardrop head (front-view profile extruded fore-aft with a forward taper), body-colour upper shell,
// black lower shell, recessed glass on the rear face, single black arm to the door. Local frame: spec axes, origin at
// the glass centre-line on the inboard edge of the head (rear face X = 0, nose +X, outboard +Z, paint/black split Y = 0).
// mi_layer 0 = paint shell, 1 = black lower shell, 2 = glass, 3 = arm
// =====================================================================================
mi_up = [[0, 0], [176, 0], [181, 12], [177, 30], [162, 48], [132, 62], [100, 70], [20, 73], [5, 68], [0, 58]];   // upper (paint) profile [z out, y]
mi_lo = [[0, 0], [176, 0], [172, -24], [152, -44], [24, -50], [4, -36]];                                          // lower (black) profile
mi_d = 125;           // head depth (rear face -> nose)
mi_taper = 0.72;      // nose scale
mi_arm = [[30, -40, 60], [-55, -105, 95]];   // arm from the head underside to the door (x, y, z relative), section ~ 50 x 22
mi_layer = 0;
mi_band = 13;
mi_lo_paint = 0;      // rear fraction (from the rear face) of the lower shell that is body colour; the nose stays black
mi_glass_lo = 1;      // how far the glass reaches into the lower (black) shell, as a fraction of its depth
function mi_neg(p) = [for (q = p) [-q[0], q[1]]];
module mi_extrude(p, grow = 0) {   // 2D (a = -z_out, y) extruded along +X, tapered toward the nose about the profile centre
  c = [-90, 10];
  multmatrix([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0]])
    translate([c[0], c[1], 0]) linear_extrude(height = mi_d, scale = mi_taper, $fn = 32) translate([-c[0], -c[1]]) offset(r = 4 + grow, $fn = 12) offset(delta = -4) polygon(mi_neg(p));
}
module gt3_mirror() {
  if (mi_layer == 0) union() { mi_extrude(mi_up); if (mi_lo_paint > 0) intersection() { mi_extrude(mi_lo); translate([-50, -500, -500]) cube([50 + mi_d * mi_lo_paint, 1000, 1000]); } }
  else if (mi_layer == 1) { if (mi_lo_paint > 0) intersection() { mi_extrude(mi_lo); translate([mi_d * mi_lo_paint, -500, -500]) cube([1000, 1000, 1000]); } else mi_extrude(mi_lo); }
  else if (mi_layer == 4)   // black visor band at the paint split (proud 1.5 mm, mi_band mm tall)
    intersection() { union() { mi_extrude(mi_up, 1.5); mi_extrude(mi_lo, 1.5); } translate([-50, -mi_band, -400]) cube([600, mi_band, 800]); }
  else if (mi_layer == 2)
    multmatrix([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0]]) translate([0, 0, -1]) linear_extrude(height = 3)
      offset(delta = -9) polygon(mi_neg(concat([for (q = mi_up) q], [for (i = [len(mi_lo) - 1 : -1 : 0]) [mi_lo[i][0], mi_lo[i][1] * mi_glass_lo]])));
  else hull() {
    translate(mi_arm[0]) scale([50, 14, 26]) sphere(1, $fn = 20);
    translate(mi_arm[1]) scale([60, 14, 30]) sphere(1, $fn = 20);
  }
}

// =====================================================================================
// Plan-view blade (front splitter lip): a plan outline [[X, Z], ...] in the spec frame extruded up from pb_y0 to pb_y1,
// with a leaning upper band pb_y1 -> pb_y2 whose outline pb_top sits behind the front edge. Placed at the spec origin.
// =====================================================================================
pb_pts = [[0, 0], [10, 0], [10, 10]];
pb_top = [[0, 0], [10, 0], [10, 10]];
pb_y0 = 0; pb_y1 = 20; pb_y2 = 30;
module plan_blade() {
  multmatrix([[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]]) {
    translate([0, 0, pb_y0]) linear_extrude(height = pb_y1 - pb_y0) polygon(pb_pts);
    translate([0, 0, pb_y1 - 0.01]) linear_extrude(height = pb_y2 - pb_y1 + 0.01) polygon(pb_top);
  }
}

// =====================================================================================
// View-plane panel: a rear/front-view outline [[Z, Y], ...] (spec frame) extruded along X from vp_x0 to vp_x1.
// =====================================================================================
vp_pts = [[0, 0], [10, 0], [10, 10]];
vp_x0 = 0; vp_x1 = 10;
module view_panel() {
  multmatrix([[0, 0, 1, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1]])
    translate([0, 0, vp_x0]) linear_extrude(height = vp_x1 - vp_x0) polygon(vp_pts);
}

// several view-plane panels sharing one X range (louvre slats): vp_list = [[[Z, Y], ...], ...]
vp_list = [];
module view_panels() {
  multmatrix([[0, 0, 1, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1]])
    translate([0, 0, vp_x0]) linear_extrude(height = vp_x1 - vp_x0) for (p = vp_list) polygon(p);
}
