// Exhaust runs swept along smooth 3D curves (opt-in; needs the dotSCAD library on the OpenSCAD path - `cli doctor`
// lists it). Units mm, spec frame (+X forward, +Y up, +Z left); points are absolute, so parts need no transform.
//   ex_pts      control points of the run (catalyst outlet -> tunnel -> over the rear subframe -> silencer inlet)
//   ex_r        pipe outer radius; ex_wall: wall (0 = solid tube, cheaper)
//   ex_step     curve sampling step (0..1); the run is a Bezier curve through its first and last points
//   ex_flanges  indices of control points that carry a V-band clamp (0 and the last lie on the curve)
//   ex_hangers  [point, direction] pairs: rubber hanger rods to the body
// Neutral defaults; the generator overrides every value with -D.
use <dotSCAD/src/bezier_curve.scad>
use <dotSCAD/src/path_extrude.scad>
use <dotSCAD/src/shape_circle.scad>
ex_pts = [[0, 200, 0], [-500, 200, 0], [-1000, 220, 0]];
ex_r = 30;
ex_wall = 0;
ex_step = 0.02;
ex_flanges = [];
ex_hangers = [];
ex_fn = 24;
module exhaust_run() {
  pts = len(ex_pts) > 2 ? bezier_curve(ex_step, ex_pts) : ex_pts;
  difference() {
    path_extrude(shape_circle(radius = ex_r, $fn = ex_fn), pts);
    if (ex_wall > 0) path_extrude(shape_circle(radius = ex_r - ex_wall, $fn = ex_fn), pts);
  }
  for (i = ex_flanges) translate(ex_pts[i]) sphere(r = ex_r + 6, $fn = ex_fn);   // V-band clamp (approximated)
  for (h = ex_hangers) hull() { translate(h[0]) sphere(r = 6, $fn = 12); translate(h[0] + h[1]) sphere(r = 6, $fn = 12); }
}
