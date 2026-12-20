// Emblems and molded grilles. Units mm. Local frame = spec frame (+X forward, +Y up, +Z vehicle-left);
// the part's transform places the local origin. Every value is overridden with -D from spec.json.

// =====================================================================================
// Three-pointed star in a ring (badge). Built facing local +Z, then turned to face +X (st_dir 1) or -X
// (st_dir -1) and tilted up by st_tilt degrees (hood badge lies back on the hood).
// =====================================================================================
st_r = 95;            // ring centreline radius
st_ring = 11;         // ring section width (radial)
st_ring_d = 9;        // ring section depth (axial)
st_arm_root = 15;     // half-width of each point at the hub
st_h = 13;            // ridge height at the hub
st_tip_h = 2;         // ridge height at the tip
st_with_ring = 1;
st_disc = 0;          // 1 = backing disc inside the ring (layer for a black/blue background part)
st_disc_t = 3;
st_dir = 1;
st_tilt = 0;
st_layer = 0;         // 0 = chrome star + ring, 1 = backing disc only

module star_arm(R) {
  // faceted point: two sloped facets meeting on a raised centre ridge, closed underneath
  L = [-st_arm_root, -st_arm_root * 0.6, 0]; Rr = [st_arm_root, -st_arm_root * 0.6, 0];
  T = [0, R, 0]; Tt = [0, R, st_tip_h]; C = [0, 0, st_h];
  polyhedron(points = [L, Rr, T, Tt, C],
             faces = [[0, 2, 1], [2, 0, 4], [2, 4, 3], [1, 2, 3], [1, 3, 4], [0, 1, 4]]);
}
module star_body() {
  R = st_r - st_ring / 2 + 1;
  for (i = [0 : 2]) rotate([0, 0, 90 + i * 120 - 90]) star_arm(R);
  cylinder(h = st_h * 0.9, r1 = st_arm_root * 1.25, r2 = 2, $fn = 24);
  if (st_with_ring == 1) rotate_extrude($fn = 96) translate([st_r, st_ring_d / 2]) scale([st_ring / st_ring_d, 1]) circle(d = st_ring_d, $fn = 24);
}
module mb_star() {
  rotate([0, 0, st_tilt * st_dir]) rotate([0, 90 * st_dir, 0]) {
    if (st_layer == 0) star_body();
    else translate([0, 0, -st_disc_t]) cylinder(h = st_disc_t, r = st_r + st_ring / 2, $fn = 96);
  }
}

// =====================================================================================
// Molded Panamericana grille. gr_outline: opening polygon in the front view [[w, v], ...] (full, both
// sides, w = vehicle-left), relative to the part origin. Face plane at local X = 0; parts extend rearward.
// =====================================================================================
gr_outline = [[-500, -120], [500, -120], [540, 0], [500, 120], [-500, 120], [-540, 0]];
gr_frame_w = 14;      // chrome surround width (inside the outline)
gr_frame_out = 5;     // surround overhang outside the outline
gr_frame_d = 26;      // surround depth
gr_bar_pitch = 68.5;
gr_bar_w = 11;
gr_bar_d = 40;
gr_bar_inset = 6;     // bar faces sit this far behind the surround face
gr_star_r = 112;      // bars stop round the star badge
gr_star_c = [0, 0];
gr_back_inset = 55;   // lattice backing depth behind the face
gr_louvre_pitch = 26;
gr_louvre_t = 3;
gr_web_pitch = 58;
gr_lean = 8;          // top leans forward (deg)
gr_layer = 0;         // 0 = chrome (surround + bars), 1 = black lattice backing

module gr_shape(d) { offset(delta = d) polygon([for (p = gr_outline) [-p[0], p[1]]]); }
module gr_extrude(x0, x1) { translate([x0, 0, 0]) rotate([0, 90, 0]) mirror([0, 0, 0]) linear_extrude(height = x1 - x0) children(); }
// map: rotate([0,90,0]) sends scad z -> local X, y -> Y, x -> -Z (hence -w in gr_shape)
module panamericana_grille() {
  ys = [for (p = gr_outline) p[1]];
  ymin = min(ys); ymax = max(ys);
  rotate([0, 0, -gr_lean]) {
    if (gr_layer == 0) {
      // surround: rounded face, depth gr_frame_d
      translate([-gr_frame_d, 0, 0]) rotate([0, 90, 0]) linear_extrude(height = gr_frame_d - 3) difference() { gr_shape(gr_frame_out); gr_shape(-gr_frame_w); }
      translate([-3, 0, 0]) rotate([0, 90, 0]) linear_extrude(height = 3) difference() { gr_shape(gr_frame_out - 2); gr_shape(-gr_frame_w + 2); }
      // vertical bars, rounded front edge, interrupted round the star
      intersection() {
        translate([-gr_bar_d - gr_bar_inset, 0, 0]) rotate([0, 90, 0]) linear_extrude(height = gr_bar_d) gr_shape(-gr_frame_w + 1);
        difference() {
          union() for (k = [-8 : 8]) if (k != 0) translate([-gr_bar_inset - gr_bar_d / 2, (ymin + ymax) / 2, k * gr_bar_pitch])
            hull() { translate([gr_bar_d / 2 - gr_bar_w / 2, 0, 0]) rotate([90, 0, 0]) cylinder(h = ymax - ymin + 40, d = gr_bar_w, center = true, $fn = 20);
                     translate([-gr_bar_d / 2 + 2, 0, 0]) cube([4, ymax - ymin + 40, gr_bar_w * 0.7], center = true); }
          translate([-200, gr_star_c[1], gr_star_c[0]]) rotate([0, 90, 0]) cylinder(h = 400, r = gr_star_r, $fn = 64);
        }
      }
    } else {
      // black lattice: horizontal louvres + vertical webs + back plate, recessed behind the bars
      intersection() {
        translate([-gr_back_inset - 30, 0, 0]) rotate([0, 90, 0]) linear_extrude(height = 30) gr_shape(-gr_frame_w + 1);
        union() {
          for (y = [ymin : gr_louvre_pitch : ymax]) translate([-gr_back_inset - 12, y, 0]) rotate([0, 0, 25]) cube([26, gr_louvre_t, 1400], center = true);
          for (z = [-700 : gr_web_pitch : 700]) translate([-gr_back_inset - 15, (ymin + ymax) / 2, z]) cube([30, ymax - ymin + 20, 3], center = true);
          translate([-gr_back_inset - 28, (ymin + ymax) / 2, 0]) cube([4, ymax - ymin + 20, 1400], center = true);
        }
      }
    }
  }
}

// =====================================================================================
// Door mirror head (molded housing): local origin = glass centre, glass faces -X (rearward), +Z outboard
// for the left mirror (mirror_of builds the right). mr_layer 0 = housing shell, 1 = glass, 2 = arm/foot.
// =====================================================================================
mr_w = 190;           // across the car (Z)
mr_h = 112;           // glass height (Y)
mr_d = 120;           // depth of the head (X)
mr_r = 22;            // corner radius of the back outline
mr_inboard = 0.35;    // nose offset toward the car (fraction of half-width)
mr_arm_to = [70, -95, -95];   // arm foot position on the door relative to the glass centre
mr_layer = 0;
module mr_back(d, inset = 0) { // rounded-rect back outline in the Y-Z plane, extruded d along +X
  rotate([0, 90, 0]) linear_extrude(height = d) offset(r = mr_r - inset) offset(delta = -mr_r) square([mr_h + 14, mr_w + 12], center = true);
}
module mirror_head() {
  if (mr_layer == 0) difference() {
    hull() {
      translate([-2, 0, 0]) mr_back(6);
      translate([mr_d * 0.30, -2, -mr_w * 0.04]) scale([mr_d * 0.42, mr_h * 0.58, mr_w * 0.52]) sphere(1, $fn = 48);
      translate([mr_d - 26, -8, -mr_w * mr_inboard / 2]) scale([26, mr_h * 0.38, mr_w * 0.33]) sphere(1, $fn = 32);
    }
    translate([-10, 0, 0]) mr_back(16, 6);            // glass pocket (glass sits at x 1-4)
  }
  else if (mr_layer == 1) translate([1, 0, 0]) mr_back(3, 7);
  else hull() { translate([mr_d * 0.35, -mr_h * 0.35, -mr_w * 0.32]) scale([30, 14, 22]) sphere(1, $fn = 24); translate(mr_arm_to) scale([55, 12, 26]) sphere(1, $fn = 24); }
}

// =====================================================================================
// AMG turbine air vent: chrome bezel ring + recessed hub with radial vanes. Faces -X (into the cabin).
// tv_layer 0 = chrome bezel and vanes, 1 = black duct/backing.
// =====================================================================================
tv_r = 35;            // bezel outer radius
tv_ring = 6;          // bezel width
tv_vanes = 12;
tv_depth = 22;
tv_layer = 0;
module turbine_vent() {
  rotate([0, -90, 0]) {   // local +Z (face normal) -> -X
    if (tv_layer == 0) {
      difference() { cylinder(h = 6, r = tv_r, $fn = 64); translate([0, 0, -1]) cylinder(h = 8, r = tv_r - tv_ring, $fn = 64); }
      translate([0, 0, -tv_depth * 0.4]) { cylinder(h = 6, r1 = tv_r * 0.22, r2 = tv_r * 0.16, $fn = 32);
        for (i = [0 : tv_vanes - 1]) rotate([0, 0, i * 360 / tv_vanes]) rotate([18, 0, 0]) translate([tv_r * 0.2, -0.9, 0]) cube([tv_r - tv_ring - tv_r * 0.2 - 1, 1.8, 6]); }
    } else translate([0, 0, -tv_depth]) difference() { cylinder(h = tv_depth, r = tv_r - tv_ring + 0.5, $fn = 48); translate([0, 0, 2]) cylinder(h = tv_depth, r = tv_r - tv_ring - 1.5, $fn = 48); }
  }
}
