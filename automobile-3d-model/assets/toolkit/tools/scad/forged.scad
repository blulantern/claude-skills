// Forged / cast suspension arms with filleted outlines (opt-in; needs Round-Anything on the OpenSCAD path - `cli doctor`).
// Units mm, spec frame; hard points are absolute, so parts need no transform.
//   fw_in_f, fw_in_r  inner pivots (front / rear bushings), fw_out: outer ball joint
//   fw_web            plate thickness; fw_rim: flange width round the lightening pocket (0 = no pocket)
//   fw_fillet         corner radius of the outline; fw_bush_r / fw_bush_len: bushings along the inner axis
//   fw_ball_r         ball-joint housing radius
// The arm is a filleted triangular plate in the plane of its three hard points, with a pocketed web, two bushing
// eyes on the inner axis and a ball-joint boss at the outer point - the form of a forged aluminium wishbone.
use <Round-Anything/polyround.scad>
fw_in_f = [200, 200, 350];
fw_in_r = [-200, 200, 350];
fw_out = [0, 200, 750];
fw_web = 14;
fw_rim = 26;
fw_fillet = 28;
fw_bush_r = 30;
fw_bush_len = 60;
fw_ball_r = 32;
fw_fn = 32;
function fw_unit(v) = v / norm(v);
module forged_wishbone() {
  mid = (fw_in_f + fw_in_r) / 2;
  ex = fw_unit(fw_in_f - fw_in_r);                       // along the inner axis
  ey0 = fw_out - mid; ey = fw_unit(ey0 - (ey0 * ex) * ex);   // toward the ball joint, in the plane
  ez = cross(ex, ey);
  L = norm(fw_in_f - fw_in_r) / 2; H = norm(ey0 - (ey0 * ex) * ex); ox = (fw_out - mid) * ex;
  // A-arm outline: the two legs meet at the ball joint; the inner edge between the bushings is concave (open throat)
  outline = [[-L, 0, 3], [ox, H, fw_fillet * 0.6], [L, 0, 3], [L * 0.45, H * 0.22, fw_fillet * 1.4], [-L * 0.45, H * 0.22, fw_fillet * 1.4]];   // small radii at the acute leg tips (a big one eats the legs)
  M = [[ex[0], ey[0], ez[0], mid[0]], [ex[1], ey[1], ez[1], mid[1]], [ex[2], ey[2], ez[2], mid[2]], [0, 0, 0, 1]];
  multmatrix(M) {
    // I-section: a thin central web over the whole outline, full-thickness flanges round its edge
    translate([0, 0, -fw_web * 0.18]) linear_extrude(fw_web * 0.36) polygon(polyRound(outline, 10));
    if (fw_rim > 0) translate([0, 0, -fw_web / 2]) linear_extrude(fw_web) difference() {
      polygon(polyRound(outline, 10)); offset(delta = -fw_rim) polygon(polyRound(outline, 10));
    }
    for (x = [-L, L]) translate([x, 0, 0]) rotate([0, 90, 0]) cylinder(h = fw_bush_len, r = fw_bush_r, center = true, $fn = fw_fn);
    translate([ox, H, 0]) cylinder(h = fw_web * 2.2, r = fw_ball_r, center = true, $fn = fw_fn);
  }
}
