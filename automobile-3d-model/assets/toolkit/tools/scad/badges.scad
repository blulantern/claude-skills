// Lettered badges: the AMG wordmark (stripes + A M G), font text badges (model designation, TURBO),
// and badge backing plates. Units mm; every value is overridden with -D from spec.json.
//
// Local frame: the badge face points +Z (spec vehicle-left) and the lettering reads toward -X, which is
// how it reads on the car's left flank once the spec frame (left-handed) is written to glTF. Turn the
// part with transform.rotation_deg: left flank [0,0,0], right flank [0,180,0], rear [0,-90,0],
// front [0,90,0]; transform.snap.align_axis [0,0,1] then tilts the face onto the skin normal.
// The origin is on the badge's mounting face, centred; letters rise bd_t above it and sink bd_sink below
// it so a flat badge never shows a gap on a gently curved panel.

bd_kind = "amg";       // "amg" = AMG wordmark, "text" = font lettering
bd_text = "GT 43";
bd_font = "Montserrat:style=ExtraBold";
bd_len = 188;          // overall length of the lettering
bd_h = 16;             // cap height
bd_t = 2.5;            // relief above the mounting face
bd_sink = 1.5;         // embedded below the mounting face
bd_slant = 0;          // italic shear (deg, top leans toward the reading direction)
bd_stripes = 5;        // AMG wordmark: number of slanted stripes
bd_plate = [0, 0];     // backing plate size [length, height] (layer 1); 0 = none
bd_plate_r = 3;
bd_plate_t = 1.6;
bd_layer = 0;          // 0 = lettering, 1 = backing plate

module bd_shear(a) { multmatrix([[1, tan(a), 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]) children(); }

// ---------------------------------------------------------------- AMG wordmark, unit cap height 1
// stroke 0.24; letters on an upright grid, the whole word sheared by bd_slant
module amg_letters() {
  t = 0.24;
  // stripes: parallelograms leaning 48 deg, full cap height, each slightly longer toward the letters
  for (i = [0 : bd_stripes - 1]) translate([i * 0.36, 0]) polygon([[0, 0], [0.2, 0], [0.2 + 0.9, 1], [0.9, 1]]);
  x0 = bd_stripes * 0.36 + 0.75;
  // A: open, flat-topped chevron without a crossbar
  translate([x0, 0]) polygon([[0, 0], [0.62, 1], [1.02, 1], [1.30, 0], [1.30 - t * 1.15, 0], [0.92, 1 - t], [0.72, 1 - t], [t * 1.25, 0]]);
  // M: two posts and a shallow V between them
  translate([x0 + 1.45, 0]) {
    square([t, 1]);
    translate([1.32 - t, 0]) square([t, 1]);
    polygon([[0, 1], [t * 1.2, 1], [0.66, 0.42], [1.32 - t * 1.2, 1], [1.32, 1], [1.32, 1 - t * 0.6], [0.66, 0.42 - t * 1.1], [0, 1 - t * 0.6]]);
  }
  // G: top, left, bottom, right lower leg and the inner bar
  translate([x0 + 2.95, 0]) {
    W = 1.42;
    translate([0, 1 - t]) square([W, t]);
    square([t, 1]);
    square([W, t]);
    translate([W - t, 0]) square([t, 0.55]);
    translate([W * 0.5, 0.55 - t]) square([W * 0.5, t]);
  }
}
amg_unit_len = 5 * 0.36 + 0.75 + 2.95 + 1.42;   // stripes + gap + A M G at bd_stripes = 5 (unit cap height)

module bd_outline() {
  if (bd_kind == "amg")
    resize([bd_len, bd_h]) bd_shear(bd_slant) amg_letters();
  else
    resize([bd_len, bd_h]) bd_shear(bd_slant) text(bd_text, font = bd_font, size = 10, halign = "center", valign = "center");
}

module badge() {
  mirror([1, 0, 0]) {   // read toward -X (see the frame note above)
    if (bd_layer == 0)
      translate([0, 0, -bd_sink]) linear_extrude(height = bd_sink + bd_t) translate([0, 0]) center2d() bd_outline();
    else if (bd_plate[0] > 0)
      translate([0, 0, -bd_sink]) linear_extrude(height = bd_sink + bd_plate_t)
        offset(r = bd_plate_r) square([bd_plate[0] - 2 * bd_plate_r, bd_plate[1] - 2 * bd_plate_r], center = true);
  }
}

// centre the 2D lettering on the origin (resize() keeps the lower-left corner at the shape's minimum)
module center2d() {
  if (bd_kind == "amg") translate([-bd_len / 2, -bd_h / 2]) children();
  else children();
}
